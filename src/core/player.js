import * as THREE from 'three';
import { clamp, damp, rand } from './util.js';
import { createHeldCandle } from './held-candle.js';

// Crosshair center first, then tight diagonal-seam offsets (~0.3%) and gentle edge tolerance (~0.7%).
const PROBE_OFFSETS = [
  [0, 0],
  [0.004, 0.002],
  [-0.004, -0.002],
  [0.004, -0.002],
  [-0.004, 0.002],
  [0.014, 0],
  [-0.014, 0],
  [0, 0.014],
  [0, -0.014],
];

export class Player {
  constructor(camera, world, audio) {
    this.camera = camera;
    this.world = world;
    this.audio = audio;
    this.pos = new THREE.Vector3(6.2, 0, 10.6);
    this.vel = new THREE.Vector3();
    this.yaw = -0.25;
    this.pitch = 0.02;
    this.eye = 1.62;
    this.radius = 0.3;
    this.speed = 2.5;
    this.runSpeed = 3.9;
    this.enabled = false;
    this.sensitivity = 1;
    this.invertY = false;
    this.reduceMotion = false;
    this.reduceFlashes = false;
    this.pointerElement = null;
    this.keys = {};
    this.hover = null;
    this.bob = 0;
    this.stepDist = 0;
    this.groundY = 0;
    this.eyeOffset = 0;
    this.shake = 0;
    this.flashOn = false;
    this.ray = new THREE.Raycaster();
    this.ray.far = 2.6;
    this._ndc = new THREE.Vector2();
    this._centerRay = new THREE.Ray();
    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._lastInteract = 0;

    this.flash = new THREE.SpotLight(0xfff0d8, 0, 14, 0.42, 0.55, 1.2);
    this.flash.castShadow = false;
    this.flash.position.set(0.18, -0.1, 0);
    this.flash.target.position.set(0, -0.05, -1);
    camera.add(this.flash);
    camera.add(this.flash.target);

    this.candleOn = false;
    this.candleLight = new THREE.PointLight(0xff943c, 0, 4.8, 1.5);
    this.candleLight.castShadow = false;
    this.candleLight.position.set(0.06, -0.01, -0.28);
    camera.add(this.candleLight);
    this.candleView = createHeldCandle();
    camera.add(this.candleView);

    this._bind();
    this.applyCamera(0);
  }

  _bind() {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.keyCode === 229) return;
      for (let target = e.target; target; target = target.parentElement) {
        if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/i.test(target.tagName || '')) return;
      }
      if (e.code === 'KeyE') {
        if (!e.repeat) this.tryInteract();
      } else if (e.code === 'KeyF') {
        if (!e.repeat) this.toggleFlash();
      } else if (e.code === 'KeyC') {
        if (!e.repeat) this.toggleCandle();
      } else if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) {
        this.keys[e.code] = true;
      }
    });
    // Releases must still clear held keys after focus or session state changes.
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => this.clearInput());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || document.visibilityState === 'hidden') this.clearInput();
    });
    let lockAt = 0;
    const hasPointerLock = () => document.pointerLockElement != null &&
      (this.pointerElement == null || document.pointerLockElement === this.pointerElement);
    document.addEventListener('pointerlockchange', () => {
      if (hasPointerLock()) lockAt = performance.now();
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled || !hasPointerLock()) return;
      // the first events right after acquiring the lock (and the odd OS-level spike)
      // carry huge movement deltas -> the view snaps around. ignore and clamp them.
      if (performance.now() - lockAt < 140) return;
      let dx = e.movementX || 0, dy = e.movementY || 0;
      if (Math.abs(dx) > 240 || Math.abs(dy) > 240) return;
      dx = clamp(dx, -110, 110);
      dy = clamp(dy, -110, 110);
      this.yaw -= dx * 0.0017 * this.sensitivity;
      this.pitch = clamp(this.pitch - dy * 0.0015 * this.sensitivity * (this.invertY ? -1 : 1), -1.25, 1.25);
    });
  }

  clearInput() {
    this.keys = {};
    this.vel.set(0, 0, 0);
    this.hover = null;
    this._lastInteract = 0;
  }

  setFlash(on) {
    this.flashOn = Boolean(on);
    if (this.flashOn && this.candleOn) this.setCandle(false);
    this.flash.intensity = this.flashOn ? (this.reduceFlashes ? 20 : 22) : 0;
    return this.flashOn;
  }

  toggleFlash() {
    this.setFlash(!this.flashOn);
    this.audio?.click(0.5);
  }

  setCandle(on) {
    this.candleOn = Boolean(on);
    if (this.candleOn && this.flashOn) this.setFlash(false);
    if (this.candleView) this.candleView.visible = this.candleOn;
    if (this.candleLight) {
      this.candleLight.intensity = this.candleOn ? (this.reduceFlashes ? 5.6 : 5.8) : 0;
    }
    return this.candleOn;
  }

  toggleCandle() {
    const on = this.setCandle(!this.candleOn);
    if (on) this.audio?.matchStrike?.();
    else this.audio?.click?.(0.35);
  }

  setView(yaw, pitch) { this.yaw = yaw; this.pitch = pitch; }

  update(dt) {
    if (!this.enabled) { this.applyCamera(dt); return; }
    const k = this.keys;
    let fx = 0, fz = 0;
    if (k.KeyW || k.ArrowUp) fz -= 1;
    if (k.KeyS || k.ArrowDown) fz += 1;
    if (k.KeyA || k.ArrowLeft) fx -= 1;
    if (k.KeyD || k.ArrowRight) fx += 1;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len; fz /= len;
    const run = (k.ShiftLeft || k.ShiftRight) ? 1 : 0;
    const targetSpeed = run ? this.runSpeed : this.speed;

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wx = (fx * cy + fz * sy);
    const wz = (fx * -sy + fz * cy);
    const movingInput = k.KeyW || k.KeyS || k.KeyA || k.KeyD || k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight;
    const accel = movingInput ? 10 : 14;
    this.vel.x = damp(this.vel.x, wx * targetSpeed, accel, dt);
    this.vel.z = damp(this.vel.z, wz * targetSpeed, accel, dt);

    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;
    const gy = this.groundY;
    if (!this.world.blocked(nx, this.pos.z, this.radius, gy + 0.2)) this.pos.x = nx; else this.vel.x *= 0.2;
    if (!this.world.blocked(this.pos.x, nz, this.radius, gy + 0.2)) this.pos.z = nz; else this.vel.z *= 0.2;

    const g = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y);
    this.groundY = damp(this.groundY, g, 18, dt);
    this.pos.y = this.groundY;

    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.bob += dt * moving * 2.2;
    this.stepDist += moving * dt;
    if (this.stepDist > (run ? 0.85 : 0.72)) {
      this.stepDist = 0;
      this.audio?.step(this.world.currentRoom, run);
    }
    this.applyCamera(dt, moving, run);

    // interaction probe
    this._lastInteract += dt;
    if (this._lastInteract > 0.09) {
      this._lastInteract = 0;
      this.probe();
    }
  }

  probe() {
    if (!this.enabled) { this.hover = null; return; }
    this.camera.updateWorldMatrix(true, false);
    const meshes = this.world.interactables.filter(i => i.enabled && (!i.room || i.room === this.world.currentRoom)).map(i => i.mesh).filter(mesh => {
      for (let object = mesh; object; object = object.parent) {
        if (!object.visible) return false;
      }
      mesh.updateWorldMatrix(true, false);
      return true;
    });
    let found = null;
    if (meshes.length) {
      let centerBlockedDirectly = false;
      for (let i = 0; i < PROBE_OFFSETS.length && !found; i++) {
        const [ox, oy] = PROBE_OFFSETS[i];
        this._ndc.set(ox, oy);
        this.ray.setFromCamera(this._ndc, this.camera);
        if (i === 0) this._centerRay.copy(this.ray.ray);
        const hits = this.ray.intersectObjects(meshes, false);
        for (const h of hits) {
          const it = h.object.userData.interact;
          if (!it || !it.enabled || h.distance >= it.range) continue;
          const blocked = this.world.interactionRayBlocked?.(this.ray.ray, h.distance)
            || (i > 0 && this.world.interactionRayBlocked?.(this._centerRay, h.distance));
          if (blocked) {
            if (i === 0) centerBlockedDirectly = true;
            break;
          }
          found = it;
          break;
        }
        if (centerBlockedDirectly) break;
      }
    }
    if (found !== this.hover) this.hover = found;
  }

  tryInteract() {
    if (!this.enabled) return;
    this.probe();
    const it = this.hover;
    if (this.enabled && it?.enabled) {
      this.audio?.click(0.35);
      it.use();
    }
  }

  applyCamera(dt, moving = 0, run = 0) {
    const bobAmp = this.reduceMotion ? 0 : Math.min(0.028, moving * 0.012);
    const bobY = Math.sin(this.bob * 2) * bobAmp * (run ? 1.25 : 1);
    const bobX = Math.cos(this.bob) * bobAmp * 0.6;
    const c = this.camera;
    c.position.set(
      this.pos.x + bobX * 0.4,
      this.pos.y + this.eye + bobY + this.eyeOffset,
      this.pos.z,
    );
    const shakeX = !this.reduceMotion && this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = !this.reduceMotion && this.shake ? (Math.random() - 0.5) * this.shake : 0;
    this.shake = damp(this.shake, 0, 8, dt || 0.016);
    c.rotation.set(this.pitch + shakeY, this.yaw + shakeX, Math.sin(this.bob) * 0.006 * (!this.reduceMotion && moving > 0.1 ? 1 : 0), 'YXZ');
    if (this.flash) {
      this.flash.intensity = this.flashOn ? 20 + (this.reduceFlashes ? 0 : Math.sin(performance.now() * 0.02) * 0.8) : 0;
    }
    if (this.candleLight) {
      const now = performance.now();
      this.candleLight.intensity = this.candleOn
        ? (this.reduceFlashes ? 5.6 : 5.8 + Math.sin(now * 0.013) * 0.55 + Math.sin(now * 0.031) * 0.30)
        : 0;
    }
    if (this.candleView) {
      this.candleView.visible = this.candleOn;
      if (this.candleOn) {
        this.candleView.userData.animate?.(performance.now(), {
          bob: this.bob,
          moving,
          run,
          reduceMotion: this.reduceMotion,
          reduceFlashes: this.reduceFlashes,
        });
      }
    }
  }
}
