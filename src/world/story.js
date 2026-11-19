import * as THREE from 'three';
import { Timeline } from '../core/timeline.js';

const INCENSE_LINES = ['第一炷，保平安。', '第二炷，保團圓。', '第三炷……保你返唔到去。'];

const initialFlags = () => ({ shop: false, stairs: false, apt: false, incense: 0, incenseDone: false, bathroom: false, mirror: false, bedroom: false, ended: false });

export class Story {
  constructor({ world, ui, audio, player, camera, gentle = false }) {
    this.w = world; this.ui = ui; this.audio = audio; this.player = player; this.camera = camera;
    this.gentle = gentle;
    this.timeline = new Timeline();
    this.flag = initialFlags();
    this.busy = false; this.paused = true; this.started = false;
    this._mirrorTimer = 0;
    this._makeGhosts();
  }

  _makeGhosts() {
    const mk = (op = 0.95) => {
      const g = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ color: 0x040507, transparent: true, opacity: op });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.0, 6, 12), m);
      body.position.y = 1.02; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), m);
      head.position.y = 1.79; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), m);
      hair.scale.set(1.0, 1.4, 0.9); hair.position.y = 1.78; g.add(hair);
      const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.7, 4, 8), m);
      armL.position.set(-0.24, 1.05, 0); armL.rotation.z = 0.08; g.add(armL);
      const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.7, 4, 8), m);
      armR.position.set(0.24, 1.05, 0); armR.rotation.z = -0.08; g.add(armR);
      g.visible = false;
      return g;
    };
    this.stairGhost = mk(0.92);
    this.stairGhost.position.set(0.4, 3.6, -2.4);
    this.stairGhost.rotation.y = Math.PI;
    this.w.root.add(this.stairGhost);

    this.bedGhost = mk(0.96);
    this.bedGhost.position.set(0.4, 3.6, 5.55);
    this.bedGhost.rotation.y = Math.PI;
    this.w.root.add(this.bedGhost);
  }


  reset() {
    this.timeline.clear(); this.flag = initialFlags();
    this.busy = false; this.started = false; this._mirrorTimer = 0;
    this.stairGhost.visible = false; this.bedGhost.visible = false;
    this.bedGhost.position.set(0.4, 3.6, 5.55);
    if (this.w.bathRoom?.ghost) this.w.bathRoom.ghost.visible = false;
    this.w.bathRoom?.setTapOn(false);
    this.player.shake = 0;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.ui.objective('返到三樓。阿婆等緊你。');
    this.timeline.after(2600, () => this.ui.subtitle('雨落咗成晚，條巷好似比平日更長。', 6200));
    this.timeline.after(11000, () => this.ui.subtitle('「阿婆話，午夜之後，唔好望塊鏡。」', 5600));
  }

  onRoom(id) {
    if (this.paused || !this.started || this.flag.ended) return;
    const mirrorInteraction = this.w.bathRoom?.mirror?.mesh?.userData.interact;
    if (mirrorInteraction) mirrorInteraction.enabled = id === 'bath' && !this.flag.mirror;
    if (id === 'shop' && !this.flag.shop) {
      this.flag.shop = true;
      this.ui.objective('穿過藥行，行後樓梯。');
      this.timeline.after(1800, () => this.ui.subtitle('藥材味，都蓋唔住牆身滲出嚟嘅霉味。', 5200));
      this.timeline.after(2600, () => this.audio.creak(0.25, 0.4));
    }
    if (id === 'stairs' && !this.flag.stairs) {
      this.flag.stairs = true;
      this.ui.objective('上三樓。');
      this.timeline.after(2200, () => this.ui.subtitle('樓梯好似比記憶中多咗幾級。', 4800));
      this._stairsBeat();
    }
    if (id === 'apt' && !this.flag.apt) {
      this.flag.apt = true;
      if (!this.flag.incenseDone) this.ui.objective(`去神檯點香（${this.flag.incense}/${INCENSE_LINES.length}）。`);
      this.timeline.after(1400, () => this.ui.subtitle('阿婆，我返嚟喇。', 5200));
      this.timeline.after(800, () => this.audio.creak(0.35, 0.2));
    }
    if (id === 'bath') {
      if (this.flag.incenseDone && !this.flag.mirror) this.ui.objective('行到洗手盆前，對住塊鏡撳 E。');
      if (!this.flag.bathroom) {
        this.flag.bathroom = true;
        this.timeline.after(1200, () => {
          if (this.w.currentRoom === 'bath' && !this.flag.mirror) this.ui.subtitle('水喉一直滴。屋企冇人，邊個開過？', 5200);
        });
      }
    }
    this._checkBedroom();
  }

  _stairsBeat() {
    this.timeline.after(4200, () => {
      if (this.w.currentRoom !== 'stairs' || this.flag.ended) return;
      if (!this.gentle) {
        this.stairGhost.visible = true;
        this.audio.buzzBurst(1.2); this.audio.sting(); this.player.shake = 0.02;
      }
      this.timeline.after(420, () => {
        this.stairGhost.visible = false; this.audio.drip(0.8);
      });
      this.timeline.after(3020, () => this.ui.subtitle('樓上有人。', 3600));
    });
  }

  lightIncense() {
    if (this.paused || !this.started || this.flag.ended) return;
    if (this.flag.incenseDone) { this.ui.subtitle('香已經點晒。', 2200); return; }
    const count = ++this.flag.incense;
    const progress = `${count}/${INCENSE_LINES.length}`;
    this.flag.incenseDone = count === INCENSE_LINES.length;
    this.ui.objective(this.flag.incenseDone ? `香已點晒（${progress}）。去浴室望鏡。` : `點香（${progress}）。`);
    this.audio.matchStrike();
    this.ui.subtitle(INCENSE_LINES[count - 1], 3600);
    if (this.flag.incenseDone) {
      this.timeline.after(2200, () => {
        if (this.flag.mirror) return;
        this.audio.whisper();
        this.ui.subtitle('廳嘅燈，忽然暗咗一半。', 4200);
        if (!this.gentle) this.player.shake = 0.006;
      });
      this.timeline.after(4800, () => {
        if (!this.flag.mirror) this.ui.subtitle('「唔好望塊鏡。」', 4200);
      });
    }
  }

  useTap() {
    if (this.paused || !this.started || this.flag.ended) return;
    const bath = this.w.bathRoom;
    const on = !bath.tapOn;
    bath.setTapOn(on);
    this.ui.subtitle(on ? '水係暖嘅。' : '水喉關咗。', 2600);
    if (on) this.timeline.after(2400, () => {
      if (bath.tapOn && this.w.currentRoom === 'bath' && !this.flag.mirror) this.audio.whisper();
    });
  }

  lookMirror() {
    if (this.paused || !this.started || this.flag.ended || this.flag.mirror || this.busy || this.w.currentRoom !== 'bath') return false;
    if (!this.flag.incenseDone) { this.ui.subtitle('先去神檯，同阿婆講聲。', 2600); return false; }
    this.flag.mirror = true; this.busy = true;
    const bath = this.w.bathRoom;
    const interaction = bath.mirror?.mesh?.userData.interact;
    if (interaction) interaction.enabled = false;
    this.ui.objective(null);
    bath.ghost.visible = !this.gentle;
    if (!this.gentle) { this.audio.heartbeat(3); this.player.shake = 0.01; }
    this.ui.subtitle(this.gentle ? '我個倒影呢？' : '鏡裡面……企咗個人。', 4200);
    this.timeline.after(2600, () => {
      if (!this.gentle) { this.audio.screech(); this.player.shake = 0.05; }
    });
    this.timeline.after(5200, () => {
      bath.ghost.visible = false; this.busy = false;
      bath.setTapOn(false);
      this.ui.objective('返出廳。'); this.ui.subtitle('水聲停咗。', 2600);
      this._checkBedroom();
    });
    return true;
  }

  _checkBedroom() {
    const p = this.player.pos;
    if (this.w.currentRoom !== 'apt' || this.busy || this.flag.ended) return;
    // The bath opens onto the bedroom corridor: first return to the living room.
    if (this.flag.mirror && !this.flag.bedroom && p.z < 3.0) this._toBedroom();
    if (this.flag.bedroom && p.z > 3.55) this._ending();
  }

  _toBedroom() {
    this.flag.bedroom = true;
    this.w.aptRoom?.bedDoor?.setOpen(true, true);
    this.ui.objective('入房睇下。'); this.ui.subtitle('睡房門，自己開咗。', 4200);
    this.audio.creak(0.6, 0.3);
    this.timeline.after(600, () => { if (!this.gentle) this.audio.heartbeat(2); });
  }

  _ending() {
    if (this.flag.ended) return;
    this.flag.ended = true; this.player.enabled = false;
    this.ui.prompt(null);
    this.bedGhost.visible = !this.gentle;
    if (!this.gentle) { this.audio.screech(); this.player.shake = 0.06; }
    else this.w.aptRoom?.bedDoor?.setOpen(false, true);
    this.timeline.after(900, () => {
      if (!this.gentle) {
        this.bedGhost.position.set(this.camera.position.x - Math.sin(this.player.yaw) * 0.8, 3.6, this.camera.position.z - Math.cos(this.player.yaw) * 0.8);
        this.bedGhost.rotation.y = this.player.yaw + Math.PI;
        this.audio.whisper(); this.player.shake = 0.03;
      }
    });
    this.timeline.after(2400, () => {
      this.bedGhost.visible = false;
      if (!this.gentle) this.audio.sting();
      this.ui.fade(1, 900);
    });
    this.timeline.after(4000, () => {
      this.ui.hudOn(false); this.ui.endcardOn(true);
      this.audio.setAmbience('bath', 3); this.onEnd?.();
    });
  }

  update(dt) {
    if (this.paused || !this.started) return;
    this.timeline.update(dt);
    if (this.w.currentRoom === 'bath' && this.flag.incenseDone && !this.flag.mirror) {
      const mesh = this.w.bathRoom?.mirror?.mesh;
      if (mesh) {
        const wp = new THREE.Vector3(); mesh.getWorldPosition(wp);
        const to = wp.clone().sub(this.camera.position);
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        if (to.length() < 2.7 && fwd.dot(to.normalize()) > 0.955) {
          this._mirrorTimer += dt;
          if (this._mirrorTimer > 1.0) this.lookMirror();
        } else this._mirrorTimer = Math.max(0, this._mirrorTimer - dt * 0.6);
      }
    }
    this._checkBedroom();
  }
}
