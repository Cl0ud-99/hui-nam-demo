import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Player } from '../src/core/player.js';
import { World } from '../src/world/world.js';

// Keep Player, camera transforms, lights and raycasts real; only browser events and
// the flat world's collision/audio boundaries are substituted.
class Events {
  listeners = new Map();
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  emit(type, event = {}) {
    for (const listener of this.listeners.get(type) || []) listener(event);
  }
}

function fixture(t) {
  const events = new Events();
  const document = Object.assign(new Events(), {
    pointerLockElement: null, hidden: false, visibilityState: 'visible',
  });
  let now = 1000;
  for (const [name, value] of Object.entries({
    addEventListener: events.addEventListener.bind(events), document,
    performance: { now: () => now },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  const clicks = [], steps = [], matches = [];
  const world = {
    root: new THREE.Group(), interactables: [], currentRoom: 'test',
    blocked: () => false, groundAt: () => 0,
  };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const player = new Player(camera, world, {
    click: volume => clicks.push(volume),
    step: (...args) => steps.push(args),
    matchStrike: () => matches.push(true),
  });
  player.enabled = true;
  player.pos.set(0, 0, 0);
  player.setView(0, 0);
  player.applyCamera(0);
  const surface = { tagName: 'CANVAS' };
  return {
    player, camera, world, events, document, clicks, steps, matches, surface,
    key(code, fields = {}, type = 'keydown') { events.emit(type, { code, target: surface, ...fields }); },
    mouse(x, y) { events.emit('mousemove', { movementX: x, movementY: y }); },
    advance(ms) { now += ms; },
    lock(element = surface) { document.pointerLockElement = element; document.emit('pointerlockchange'); },
    hotspot(x = 0, z = -1.2, parent = world.root) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.2), new THREE.MeshBasicMaterial({ visible: false }));
      mesh.position.set(x, player.eye, z);
      parent.add(mesh);
      const it = { mesh, enabled: true, range: 2.5, uses: 0, use() { this.uses++; } };
      mesh.userData.interact = it;
      world.interactables.push(it);
      t.after(() => { mesh.geometry.dispose(); mesh.material.dispose(); });
      return it;
    },
  };
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' differs from ' + expected);
}

test('setFlash resets the player light without producing a toggle click', t => {
  const g=fixture(t);
  g.player.reduceFlashes=false;
  assert.equal(g.player.setFlash(true),true);assert.equal(g.player.flash.intensity,22);
  assert.deepEqual(g.clicks,[]);
  g.player.reduceFlashes=true;
  assert.equal(g.player.setFlash(true),true);assert.equal(g.player.flash.intensity,20);
  assert.equal(g.player.setFlash(false),false);assert.equal(g.player.flash.intensity,0);
  g.player.setFlash(false);assert.deepEqual(g.clicks,[]);
});

test('E and F fire once per non-repeat press, including before the next update', t => {
  const g = fixture(t), it = g.hotspot();
  g.key('KeyE', { repeat: true }); g.key('KeyF', { repeat: true });
  assert.equal(it.uses, 0); assert.equal(g.player.flashOn, false);
  g.key('KeyE'); g.key('KeyF');
  for (let i = 0; i < 8; i++) {
    g.key('KeyE', { repeat: true }); g.key('KeyF', { repeat: true });
  }
  assert.equal(it.uses, 1);
  assert.equal(g.player.flashOn, true);
  assert.deepEqual(g.clicks, [0.35, 0.5]);
  g.key('KeyE', {}, 'keyup'); g.key('KeyF', {}, 'keyup');
  g.key('KeyE'); g.key('KeyF');
  assert.equal(it.uses, 2); assert.equal(g.player.flashOn, false);
});

test('form fields, nested button content and editable ancestors do not drive gameplay', t => {
  const g = fixture(t), it = g.hotspot();
  const button = { tagName: 'BUTTON' }, editable = { tagName: 'DIV', isContentEditable: true };
  const targets = [
    ...['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].map(tagName => ({ tagName })),
    { tagName: 'SPAN', parentElement: button }, editable,
    { tagName: 'SPAN', parentElement: editable },
  ];
  for (const target of targets) {
    for (const code of ['KeyW', 'ArrowUp', 'ShiftLeft', 'KeyE', 'KeyF', 'KeyC']) g.key(code, { target });
    g.player.update(1 / 60);
    assert.deepEqual(g.player.pos.toArray(), [0, 0, 0]);
    assert.deepEqual(g.player.keys, {});
  }
  assert.equal(it.uses, 0); assert.equal(g.player.flashOn, false); assert.equal(g.player.candleOn, false); assert.deepEqual(g.clicks, []); assert.deepEqual(g.matches, []);
});

test('disabled keydowns cannot leave movement or actions queued for resume', t => {
  const g = fixture(t), it = g.hotspot();
  g.player.enabled = false;
  for (const code of ['KeyW', 'ArrowLeft', 'ShiftRight', 'KeyE', 'KeyF', 'KeyC']) g.key(code);
  g.player.enabled = true; g.player.update(0.1);
  assert.deepEqual(g.player.keys, {});
  assert.deepEqual(g.player.pos.toArray(), [0, 0, 0]);
  assert.equal(it.uses, 0); assert.equal(g.player.flashOn, false); assert.equal(g.player.candleOn, false); assert.deepEqual(g.clicks, []);
});

test('modifier shortcuts and IME keydowns are ignored while Shift still enables running', t => {
  const g = fixture(t), it = g.hotspot();
  for (const fields of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }]) {
    for (const code of ['KeyW', 'ArrowRight', 'ShiftLeft', 'KeyE', 'KeyF', 'KeyC']) g.key(code, fields);
  }
  assert.deepEqual(g.player.keys, {}); assert.equal(it.uses, 0); assert.equal(g.player.flashOn, false); assert.equal(g.player.candleOn, false);
  g.key('ShiftLeft'); g.key('KeyW');
  for (let i = 0; i < 60; i++) g.player.update(1 / 60);
  assert.ok(-g.player.vel.z > 3.8, 'normal Shift+W must retain the existing run speed');
  assert.ok(g.steps.some(([, run]) => run === 1));
});

test('keyup releases every key even while disabled, composing or focused on a form', t => {
  const g = fixture(t);
  for (const code of ['KeyW', 'ArrowLeft', 'ShiftLeft']) g.key(code);
  g.player.enabled = false;
  for (const code of ['KeyW', 'ArrowLeft', 'ShiftLeft']) {
    g.key(code, { target: { tagName: 'INPUT' }, ctrlKey: true, isComposing: true, keyCode: 229 }, 'keyup');
    assert.equal(g.player.keys[code], false);
  }
  g.player.enabled = true; g.player.update(0.1);
  assert.deepEqual(g.player.pos.toArray(), [0, 0, 0]);
});

test('blur, hidden visibility and public clearInput clear keys, velocity and hover', t => {
  const g = fixture(t); g.hotspot();
  for (const clear of [
    () => g.events.emit('blur'),
    () => { g.document.hidden = true; g.document.visibilityState = 'hidden'; g.document.emit('visibilitychange'); },
    () => g.player.clearInput(),
  ]) {
    g.document.hidden = false; g.document.visibilityState = 'visible';
    g.key('KeyW'); g.key('ShiftLeft'); g.player.update(0.05); g.player.probe();
    assert.ok(g.player.vel.length() > 0); assert.ok(g.player.hover);
    clear();
    assert.deepEqual(g.player.keys, {}); assert.deepEqual(g.player.vel.toArray(), [0, 0, 0]);
    assert.equal(g.player.hover, null);
    g.document.hidden = false; g.document.visibilityState = 'visible';
    const stopped = g.player.pos.clone(); g.player.update(1 / 60);
    assert.ok(g.player.pos.equals(stopped), 'resuming without another press must stay still');
  }
  g.key('KeyW'); g.document.emit('visibilitychange');
  assert.equal(g.player.keys.KeyW, true, 'a visible visibilitychange must not drop active input');
});

test('F3 and Escape are left for the main controller', t => {
  const g = fixture(t), it = g.hotspot();
  for (const code of ['F3', 'Escape']) g.key(code);
  assert.deepEqual(g.player.keys, {}); assert.equal(it.uses, 0); assert.deepEqual(g.clicks, []);
});

test('mouse requires pointer lock, honors the configured canvas and retains legacy fallback', t => {
  const g = fixture(t);
  g.mouse(20, 10); near(g.player.yaw, 0); near(g.player.pitch, 0);
  const other = { tagName: 'CANVAS' };
  g.player.pointerElement = g.surface; g.lock(other); g.advance(200); g.mouse(20, 10);
  near(g.player.yaw, 0); near(g.player.pitch, 0);
  g.lock(); g.advance(140); g.mouse(20, 10);
  assert.ok(g.player.yaw < 0 && g.player.pitch < 0);
  g.player.setView(0, 0); g.player.enabled = false; g.mouse(20, 10);
  near(g.player.yaw, 0); near(g.player.pitch, 0);
  g.player.enabled = true; g.player.pointerElement = null; g.lock(other); g.advance(140); g.mouse(20, 10);
  assert.ok(g.player.yaw < 0 && g.player.pitch < 0);
});

test('mouse retains the 140ms lock guard, spike rejection, delta clamp and pitch bounds', t => {
  const g = fixture(t); g.lock();
  g.mouse(20, 10); g.advance(139); g.mouse(20, 10);
  near(g.player.yaw, 0); near(g.player.pitch, 0);
  g.advance(1); g.mouse(20, 10);
  near(g.player.yaw, -0.034); near(g.player.pitch, -0.015);
  g.player.setView(0, 0); g.mouse(241, 1); g.mouse(1, -241);
  near(g.player.yaw, 0); near(g.player.pitch, 0);
  g.mouse(200, -200); near(g.player.yaw, -0.187); near(g.player.pitch, 0.165);
  for (let i = 0; i < 20; i++) g.mouse(0, -200);
  near(g.player.pitch, 1.25);
  for (let i = 0; i < 30; i++) g.mouse(0, 200);
  near(g.player.pitch, -1.25);
});

test('sensitivity scales both axes and invertY reverses only the vertical direction', t => {
  const g = fixture(t); g.lock(); g.advance(140);
  assert.equal(g.player.sensitivity, 1); assert.equal(g.player.invertY, false);
  g.mouse(40, 20); const yaw = g.player.yaw, pitch = g.player.pitch;
  g.player.setView(0, 0); g.player.sensitivity = 2; g.mouse(40, 20);
  near(g.player.yaw, yaw * 2); near(g.player.pitch, pitch * 2);
  g.player.setView(0, 0); g.player.invertY = true; g.mouse(40, 20);
  near(g.player.yaw, yaw * 2); near(g.player.pitch, -pitch * 2);
});

test('reduceMotion removes bob, roll and shake while retaining normal defaults and locomotion', t => {
  const g = fixture(t), p = g.player, c = g.camera;
  assert.equal(p.reduceMotion, false);
  p.bob = 0.6; p.applyCamera(1 / 60, 2.5, 1);
  assert.notEqual(c.position.x, p.pos.x); assert.notEqual(c.position.y, p.pos.y + p.eye);
  assert.notEqual(c.rotation.z, 0);
  t.mock.method(Math, 'random', () => 0.75);
  p.shake = 0.4; p.applyCamera(1 / 60, 2.5);
  assert.notEqual(c.rotation.x, p.pitch); assert.notEqual(c.rotation.y, p.yaw);
  p.reduceMotion = true; p.shake = 0.4; p.eyeOffset = -0.1;
  p.applyCamera(1 / 60, 3.9, 1);
  assert.deepEqual(c.position.toArray(), [p.pos.x, p.pos.y + p.eye + p.eyeOffset, p.pos.z]);
  near(c.rotation.x, p.pitch); near(c.rotation.y, p.yaw); near(c.rotation.z, 0);
  assert.ok(p.shake < 0.4, 'shake must still decay while reduced motion hides it');
  g.key('KeyW'); for (let i = 0; i < 60; i++) p.update(1 / 60);
  assert.ok(p.pos.z < -2); assert.ok(g.steps.length > 0);
  near(c.position.x, p.pos.x); near(c.position.y, p.pos.y + p.eye + p.eyeOffset);
  near(c.rotation.x, p.pitch); near(c.rotation.y, p.yaw); near(c.rotation.z, 0);
  p.reduceMotion = false; p.shake = 0; p.bob = 0.6; p.applyCamera(1 / 60, 2.5);
  assert.notEqual(c.rotation.z, 0);
});

test('reduceFlashes keeps an enabled torch at static 20 and normal defaults still fluctuate', t => {
  const g = fixture(t), p = g.player;
  assert.equal(p.reduceFlashes, false);
  g.key('KeyF'); p.applyCamera(1 / 60); const first = p.flash.intensity;
  g.advance(31); p.applyCamera(1 / 60); assert.notEqual(p.flash.intensity, first);
  p.reduceFlashes = true;
  for (const ms of [0, 31, 200]) { g.advance(ms); p.applyCamera(1 / 60); assert.equal(p.flash.intensity, 20); }
  g.key('KeyF'); assert.equal(p.flash.intensity, 0);
  g.key('KeyF'); assert.equal(p.flash.intensity, 20);
  p.reduceFlashes = false; g.advance(31); p.applyCamera(1 / 60); assert.notEqual(p.flash.intensity, 20);
});

test('E refreshes stale hover and camera/mesh matrices before choosing a target', t => {
  const g = fixture(t), old = g.hotspot(), next = g.hotspot(1.2);
  g.player.probe(); assert.equal(g.player.hover, old);
  g.player.pos.x = 1.2; g.player.applyCamera(0);
  g.key('KeyE');
  assert.equal(old.uses, 0); assert.equal(next.uses, 1); assert.equal(g.player.hover, next);
  next.mesh.position.x = 8;
  g.key('KeyE');
  assert.equal(next.uses, 1); assert.equal(g.player.hover, null);
});

test('E cannot target through solid walls but remains usable through door openings', t => {
  const g=fixture(t), target=g.hotspot(0,-2);
  Object.assign(g.world,{colliders:[],interactionOccluders:[],_interactionBlockerBox:new THREE.Box3(),_interactionBlockerPoint:new THREE.Vector3(),interactionRayBlocked:World.prototype.interactionRayBlocked});
  const wall={minX:-1,maxX:1,minY:0,maxY:3,minZ:-1.2,maxZ:-1.1,enabled:true,blocksInteractionSight:true};
  g.world.colliders.push(wall);g.player.probe();assert.equal(g.player.hover,null);
  g.player.tryInteract();assert.equal(target.uses,0);assert.deepEqual(g.clicks,[]);
  wall.enabled=false;g.player.tryInteract();assert.equal(target.uses,1);
  wall.enabled=true;wall.maxX=-.5;g.player.tryInteract();assert.equal(target.uses,2,'opening beside the wall admits the same E ray');
  g.world.colliders.push({...wall,minX:-1,maxX:1,minZ:-3,maxZ:-2.9});
  g.player.tryInteract();assert.equal(target.uses,3,'a wall beyond the target must not prevent interaction');
});

test('a sight-only ceiling blocks the reachable bottom of an upstairs entrance', () => {
  const world=Object.create(World.prototype);
  Object.assign(world,{colliders:[],interactionOccluders:[],_interactionBlockerBox:new THREE.Box3(),_interactionBlockerPoint:new THREE.Vector3()});
  const origin=new THREE.Vector3(1.05,1.62,-.2),target=new THREE.Vector3(1.05,3.63,-.9375);
  const ray=new THREE.Ray(origin,target.clone().sub(origin).normalize());
  assert.ok(origin.distanceTo(target)<2.2);
  assert.equal(world.interactionRayBlocked(ray,origin.distanceTo(target)),false);
  world.interactionOccluders.push({minX:-4,maxX:4,minY:3.445,maxY:3.455,minZ:-1,maxZ:6,blocksInteractionSight:true});
  assert.equal(world.interactionRayBlocked(ray,origin.distanceTo(target)),true);
  assert.equal(world.colliders.length,0,'the ceiling marker never changes walking collision');
});

test('room-specific props cannot show or consume E from the corridor, while doors remain usable', t => {
  const g=fixture(t), tap=g.hotspot(), door=g.hotspot(0,-1.9);
  tap.room='bath';g.world.currentRoom='apt';
  g.player.probe();assert.equal(g.player.hover,door);
  g.player.tryInteract();assert.equal(tap.uses,0);assert.equal(door.uses,1);
  g.world.currentRoom='bath';g.player.probe();assert.equal(g.player.hover,tap);
  g.player.tryInteract();assert.equal(tap.uses,1);
  g.world.currentRoom='apt';g.player.tryInteract();
  assert.equal(tap.uses,1);assert.equal(door.uses,2);
});

test('probe skips disabled interactables and hidden ancestry, preserves invisible-material hotspots', t => {
  const g = fixture(t), parent = new THREE.Group(), ancestor = new THREE.Group();
  g.world.root.add(ancestor); ancestor.add(parent);
  const it = g.hotspot(0, -1.2, parent);
  g.player.probe(); assert.equal(g.player.hover, it, 'invisible hotspot material must remain interactable');
  for (const object of [it.mesh, parent, ancestor]) {
    object.visible = false; g.key('KeyE');
    assert.equal(it.uses, 0); assert.equal(g.player.hover, null);
    object.visible = true; g.player.probe(); assert.equal(g.player.hover, it);
  }
  it.enabled = false; g.key('KeyE'); assert.equal(it.uses, 0); assert.equal(g.player.hover, null);
  it.enabled = true; g.player.probe(); assert.equal(g.player.hover, it);
  parent.position.x = 3; g.key('KeyE'); assert.equal(it.uses, 0); assert.equal(g.player.hover, null);
  parent.position.x = 0; g.player.probe(); assert.equal(g.player.hover, it);
  g.player.enabled = false; g.player.tryInteract(); assert.equal(it.uses, 0);
  g.player.probe(); assert.equal(g.player.hover, null);
});

test('probe recovers from two-triangle quad seams and tight edge grazes without bypassing walls', t => {
  const g = fixture(t);
  Object.assign(g.world, {
    colliders: [],
    interactionOccluders: [],
    _interactionBlockerBox: new THREE.Box3(),
    _interactionBlockerPoint: new THREE.Vector3(),
    interactionRayBlocked: World.prototype.interactionRayBlocked,
  });

  // Search for a genuine Three.js PlaneGeometry diagonal-seam miss angle at realistic ledger size/tilt.
  const ledgerMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.515, 0.375), ledgerMat);
  plane.position.set(-0.75, 1.0615, 2.89);
  plane.rotation.set(-Math.PI / 2, 0.16, 0, 'YXZ');
  g.world.root.add(plane);
  const ledgerIt = { mesh: plane, enabled: true, range: 2.0, uses: 0, use() { this.uses++; } };
  plane.userData.interact = ledgerIt;
  g.world.interactables.push(ledgerIt);
  t.after(() => { plane.geometry.dispose(); ledgerMat.dispose(); });

  const probeTarget = new THREE.Vector3();
  plane.updateWorldMatrix(true, false);
  plane.getWorldPosition(probeTarget);
  const rawRay = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);
  let missedAtCenter = null;
  for (let dx = -0.35; dx <= 0.35 && !missedAtCenter; dx += 0.05) {
    for (let dy = 0.52; dy <= 0.72 && !missedAtCenter; dy += 0.02) {
      for (let dz = 0.72; dz <= 1.05 && !missedAtCenter; dz += 0.03) {
        const camPos = new THREE.Vector3(probeTarget.x + dx, probeTarget.y + dy, probeTarget.z + dz);
        g.player.pos.set(camPos.x, camPos.y - g.player.eye, camPos.z);
        g.camera.position.copy(camPos);
        g.camera.lookAt(probeTarget);
        g.camera.updateMatrixWorld(true);
        rawRay.setFromCamera(centerNdc, g.camera);
        if (rawRay.intersectObject(plane, false).length === 0) {
          missedAtCenter = camPos;
        }
      }
    }
  }
  assert.ok(missedAtCenter, 'test fixture must reproduce an exact center-ray quad seam miss');
  g.player.probe();
  assert.equal(g.player.hover, ledgerIt, 'probe recovers the ledger across a diagonal seam miss');
  g.player.tryInteract();
  assert.equal(ledgerIt.uses, 1);

  // Narrow target slightly off-center (within inner reticle ring) latches, while larger aim error misses,
  // and an occluding wall in front of the crosshair still blocks interaction.
  g.world.interactables.length = 0;
  g.player.pos.set(0, 0, 0);
  g.player.setView(0, 0);
  g.player.applyCamera(0);
  const stripMat = new THREE.MeshBasicMaterial({ visible: false });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.02), stripMat);
  strip.position.set(0.018, g.player.eye, -1.2);
  g.world.root.add(strip);
  const stripIt = { mesh: strip, enabled: true, range: 2.5, uses: 0, use() { this.uses++; } };
  strip.userData.interact = stripIt;
  g.world.interactables.push(stripIt);
  t.after(() => { strip.geometry.dispose(); stripMat.dispose(); });

  g.player.probe();
  assert.equal(g.player.hover, stripIt, 'slight aim offset within 0.014 NDC latches onto narrow target');
  g.world.colliders.push({ minX: -0.005, maxX: 0.005, minY: 0, maxY: 3, minZ: -0.9, maxZ: -0.8, enabled: true, blocksInteractionSight: true });
  g.player.probe();
  assert.equal(g.player.hover, null, 'offset grace must not peek past a wall obstructing center crosshair');
  g.world.colliders.length = 0;
  strip.position.x = 0.08;
  g.player.probe();
  assert.equal(g.player.hover, null, 'targets clearly outside the reticle grace radius must not latch');
});

test('Arrow keys match WASD acceleration kinematics', t => {
  const runInput = (code) => {
    const g = fixture(t);
    g.key(code);
    for (let i = 0; i < 6; i++) g.player.update(1 / 60);
    return g.player.vel.z;
  };
  near(runInput('ArrowUp'), runInput('KeyW'));
  near(runInput('ArrowDown'), runInput('KeyS'));
});

test('KeyC toggles handheld candle silently with setCandle, mutually excludes flashlight, stays inside player radius and respects reduceFlashes', t => {
  const g = fixture(t), p = g.player;
  assert.equal(p.candleOn, false);
  assert.equal(p.candleView.visible, false);
  assert.equal(p.candleLight.intensity, 0);
  assert.ok(p.candleLight.distance <= 5.0, `candle radius stays compact (${p.candleLight.distance})`);

  // Silent scripted setter produces no matchStrike or click audio.
  assert.equal(p.setCandle(true), true);
  assert.equal(p.candleView.visible, true);
  assert.equal(p.candleLight.intensity, 5.8);
  assert.deepEqual(g.matches, []); assert.deepEqual(g.clicks, []);
  p.setCandle(false);
  assert.equal(p.candleView.visible, false);
  assert.equal(p.candleLight.intensity, 0);

  // Measure held candle geometry corners in camera space: every point stays strictly < player.radius (0.30 m).
  p.setCandle(true);
  g.camera.position.set(0, 0, 0); g.camera.rotation.set(0, 0, 0);
  g.camera.updateMatrixWorld(true);
  const candleBox = new THREE.Box3().setFromObject(p.candleView);
  for (const x of [candleBox.min.x, candleBox.max.x]) {
    for (const y of [candleBox.min.y, candleBox.max.y]) {
      for (const z of [candleBox.min.z, candleBox.max.z]) {
        const dist = Math.hypot(x, y, z);
        assert.ok(dist < p.radius, `candle corner (${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}) dist ${dist.toFixed(4)} < ${p.radius}`);
      }
    }
  }
  p.setCandle(false);

  // KeyC once per press + mutual exclusivity with KeyF.
  g.key('KeyC', { repeat: true });
  assert.equal(p.candleOn, false);
  g.key('KeyC');
  assert.equal(p.candleOn, true); assert.equal(g.matches.length, 1);
  p.applyCamera(1 / 60); const lit1 = p.candleLight.intensity;
  g.advance(31); p.applyCamera(1 / 60); assert.notEqual(p.candleLight.intensity, lit1);

  p.reduceFlashes = true;
  for (const ms of [0, 31, 200]) { g.advance(ms); p.applyCamera(1 / 60); assert.equal(p.candleLight.intensity, 5.6); }

  g.key('KeyF');
  assert.equal(p.flashOn, true); assert.equal(p.candleOn, false); assert.equal(p.candleView.visible, false); assert.equal(p.candleLight.intensity, 0);
  g.key('KeyC');
  assert.equal(p.candleOn, true); assert.equal(p.flashOn, false); assert.equal(p.flash.intensity, 0);
  g.key('KeyC', {}, 'keyup'); g.key('KeyC');
  assert.equal(p.candleOn, false); assert.equal(p.candleLight.intensity, 0); assert.equal(g.clicks.at(-1), 0.35);
});
