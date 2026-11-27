import * as THREE from 'three';
import { Timeline } from '../core/timeline.js';

const INCENSE_LINES = ['第一炷，保平安。', '第二炷，保團圓。', '第三炷……保你返唔到去。'];

// Two close drops, then a pause before the third. The motif is shared across rooms.
const DRIP_OFFSETS_MS = [0, 220, 770];
const DRIP_CYCLE_MS = 1800;

const initialFlags = () => ({ shop: false, stairs: false, apt: false, incense: 0, incenseDone: false, bathroom: false, mirror: false, bedroom: false, ended: false });

export class Story {
  constructor({ world, ui, audio, player, camera, gentle = false }) {
    this.w = world; this.ui = ui; this.audio = audio; this.player = player; this.camera = camera;
    this.gentle = gentle;
    this.timeline = new Timeline();
    this.flag = initialFlags();
    this.busy = false; this.paused = true; this.started = false;
    this.photoInspected = false;
    this._radioCueId = 0;
    this._ledgerReadUntil = 0;
    this._tapCueId = 0;
    this._roomVisit = null;
    this._resetMirrorCue();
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
    this.stairGhost.position.set(0.85, 3.6, -1.65);
    this.stairGhost.rotation.y = Math.PI;
    this.w.root.add(this.stairGhost);

    this.bedGhost = mk(0.96);
    this.bedGhost.position.set(0.4, 3.6, 5.55);
    this.bedGhost.rotation.y = Math.PI;
    this.w.root.add(this.bedGhost);
  }


  reset() {
    this.timeline.clear(); this.flag = initialFlags();
    this._roomVisit = null;
    this.busy = false; this.started = false; this.photoInspected = false;
    this._resetMirrorCue();
    this._syncMirrorInteraction();
    this._syncFamilyPhotoInteraction();
    this._setRadio(false);
    this._ledgerReadUntil = 0;
    this.w.shopRoom?.ledger?.setPage(0);
    this._tapCueId++;
    this.w.aptRoom?.setBathDoorCue?.(false);
    this.w.aptRoom?.setFamilyPhotoChanged?.(false);
    this.w.aptRoom?.incense?.setLitCount(0);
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
    this.timeline.after(2600, () => this._ambientSubtitle('雨落咗成晚，條巷好似比平日更長。', 6200));
    this.timeline.after(11000, () => this._ambientSubtitle('「阿婆話，午夜之後，唔好望塊鏡。」', 5600));
  }

  onRoom(id) {
    if (this.paused || !this.started || this.flag.ended) return;
    if (this._roomVisit?.room !== id) this._roomVisit = { room: id };
    if (id !== 'stairs') this.stairGhost.visible = false;
    this._syncMirrorInteraction();
    this._syncFamilyPhotoInteraction();
    if (id !== 'bath') { this._resetMirrorCue(); this._tapCueId++; }
    if (id !== 'shop' && this.w.shopRoom?.radioOn) this._setRadio(false);
    if (id === 'shop' && !this.flag.shop) {
      this.flag.shop = true;
      this._afterRoom(1800, () => this._ambientSubtitle('藥材味，都蓋唔住牆身滲出嚟嘅霉味。', 5200));
      this._afterRoom(2600, () => this.audio.creak(0.25, 0.4));
    }
    if (id === 'stairs' && !this.flag.stairs) {
      this.flag.stairs = true;
      this._afterRoom(2200, () => this.ui.subtitle('樓梯好似比記憶中多咗幾級。', 4800));
      this._stairsBeat();
    }
    if (id === 'apt' && !this.flag.apt) {
      this.flag.apt = true;
      this._afterRoom(1400, () => this.ui.subtitle('阿婆，我返嚟喇。', 5200));
      this._afterRoom(800, () => this.audio.creak(0.35, 0.2));
    }
    if (id === 'bath') {
      if (!this.flag.bathroom) {
        this.flag.bathroom = true;
        this._afterRoom(1200, () => {
          if (this.w.currentRoom === 'bath' && !this.flag.mirror) this.ui.subtitle('水喉一直滴。屋企冇人，邊個開過？', 5200);
        });
      }
    }
    this._syncObjective(id);
    this._checkBedroom();
  }

  _syncObjective(room = this.w.currentRoom) {
    if (this.busy || this.flag.ended) { this.ui.objective(null); return; }
    const downstairs = { alley: '返到三樓。阿婆等緊你。', shop: '穿過藥行，行後樓梯。', stairs: '上三樓。' };
    if (downstairs[room]) { this.ui.objective(downstairs[room]); return; }
    if (room !== 'apt' && room !== 'bath') return;
    if (this.flag.bedroom) {
      this.ui.objective(room === 'bath' ? '返出廳，入睡房睇下。' : '入房睇下。');
    } else if (this.flag.mirror) {
      this.ui.objective('返出廳。');
    } else if (this.flag.incenseDone) {
      this.ui.objective(room === 'bath' ? '行到洗手盆前，對住塊鏡撳 E。' : '香已點晒（3/3）。去浴室望鏡。');
    } else {
      this.ui.objective(`${room === 'bath' ? '返出廳，' : ''}去神檯點香（${this.flag.incense}/${INCENSE_LINES.length}）。`);
    }
  }

  _stairsBeat() {
    this._afterRoom(4200, () => {
      if (this.w.currentRoom !== 'stairs' || this.flag.ended) return;
      if (!this.gentle) {
        this.stairGhost.visible = true;
        this.audio.buzzBurst(1.2); this.audio.sting(); this.player.shake = 0.02;
      }
      // Visual cleanup must run even if this visit has expired.
      this.timeline.after(420, () => { this.stairGhost.visible = false; });
      this._afterRoom(420, () => this.audio.drip(0.8));
      this._afterRoom(3020, () => this.ui.subtitle('樓上有人。', 3600));
    });
  }

  _afterRoom(ms, run) {
    const visit = this._roomVisit;
    return this.timeline.after(ms, () => {
      if (visit === this._roomVisit && visit?.room === this.w.currentRoom &&
          this.started && !this.flag.ended) run();
    });
  }

  _setRadio(on) {
    this._radioCueId++;
    this.w.shopRoom?.setRadioOn?.(on);
  }

  _ambientSubtitle(text, ms) {
    if (this.w.currentRoom === 'shop' && this.timeline.time < this._ledgerReadUntil) return;
    this.ui.subtitle(text, ms);
  }

  readLedger() {
    const ledger=this.w.shopRoom?.ledger;
    if(this.paused||!this.started||this.flag.ended||this.w.currentRoom!=='shop'||!ledger)return false;
    ledger.setPage(ledger.page===0?1:0);
    this._ledgerReadUntil = this.timeline.time + 4600;
    this.audio.pageTurn();
    this.ui.subtitle(ledger.page===1?'最後一頁：十月廿三，晴。欠陳太 三百六十元。':'十月廿二，夜雨。陳太嘅數，明日記。',4600);
    return true;
  }

  useRadio() {
    const shop = this.w.shopRoom;
    if (this.paused || !this.started || this.flag.ended || this.w.currentRoom !== 'shop' || !shop) return;
    this._setRadio(!shop.radioOn);
    if (!shop.radioOn) {
      this.ui.subtitle('收音機熄咗。', 2600);
      return;
    }
    this.ui.subtitle('沙沙……滴、滴……滴。似係水聲。', 3600);
    const cueId = this._radioCueId;
    this._playDripCue('radio', 300, () => this.w.currentRoom === 'shop' && this._radioCueId === cueId);
  }

  _playDripCue(source, delay, isCurrent) {
    DRIP_OFFSETS_MS.forEach((offset, beat) => this.timeline.after(delay + offset, () => {
      if (!isCurrent()) return;
      const hall = source === 'hall';
      this.audio.clueDrip(beat, { source, level: hall ? 0.62 : 0.77, pan: hall ? this._bathDoorPan() : 0 });
    }));
  }

  _bathDoorPan() {
    const door = this.w.aptRoom?.bathDoor?.root;
    if (!door) return 0;
    const toward = door.getWorldPosition(new THREE.Vector3()).sub(this.camera.position);
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    toward.y = 0;
    const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize();
    return toward.normalize().dot(right) * 0.8;
  }

  lightIncense() {
    if (this.paused || !this.started || this.flag.ended) return;
    if (this.flag.incenseDone) { this.ui.subtitle('香已經點晒。', 2200); return; }
    const count = ++this.flag.incense;
    this.w.aptRoom?.incense?.setLitCount(count);
    const progress = `${count}/${INCENSE_LINES.length}`;
    this.flag.incenseDone = count === INCENSE_LINES.length;
    this.ui.objective(this.flag.incenseDone ? `香已點晒（${progress}）。去浴室望鏡。` : `點香（${progress}）。`);
    this.audio.matchStrike();
    this.ui.subtitle(INCENSE_LINES[count - 1], 3600);
    if (count === 2) {
      const inHall = () => this.w.currentRoom === 'apt' && !this.flag.mirror;
      this._playDripCue('hall', 560, inHall);
      this.timeline.after(1350, () => {
        if (inHall() && this.flag.incense === 2) this.ui.subtitle('走廊嗰邊……滴、滴……滴。', 2700);
      });
    }
    if (this.flag.incenseDone) {
      this.w.aptRoom?.setBathDoorCue?.(true);
      this._syncMirrorInteraction();
      this.timeline.after(2200, () => {
        if (this.flag.mirror || this.w.currentRoom !== 'apt') return;
        const open = this.w.aptRoom?.bathDoor?.isOpen();
        this.audio.whisper();
        this.ui.subtitle(open ? '浴室入面有光。' : '浴室門罅透咗道光。', 4200);
        if (!this.gentle) this.player.shake = 0.006;
      });
      this.timeline.after(4800, () => {
        if (!this.flag.mirror && !this.flag.ended && (this.w.currentRoom === 'apt' || this.w.currentRoom === 'bath')) {
          this.ui.subtitle('「唔好望塊鏡。」', 4200);
        }
      });
    }
  }

  useTap() {
    if (this.paused || !this.started || this.flag.ended || this.w.currentRoom !== 'bath') return;
    const bath = this.w.bathRoom;
    const on = !bath.tapOn;
    const cueId = ++this._tapCueId;
    bath.setTapOn(on);
    this.ui.subtitle(on ? '水係暖嘅。' : '水喉關咗。', 2600);
    if (on) this.timeline.after(2400, () => {
      if (cueId === this._tapCueId && bath.tapOn && this.w.currentRoom === 'bath' && !this.flag.mirror) this.audio.whisper();
    });
  }

  lookMirror() {
    if (this.paused || !this.started || this.flag.ended || this.flag.mirror || this.busy || this.w.currentRoom !== 'bath') return false;
    if (!this.flag.incenseDone) { this.ui.subtitle('先去神檯，同阿婆講聲。', 2600); return false; }
    this.flag.mirror = true; this.busy = true;
    const bath = this.w.bathRoom;
    this._syncMirrorInteraction();
    this._resetMirrorCue();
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
      this.w.aptRoom?.setBathDoorCue?.(false);
      this._syncObjective(); this.ui.subtitle('水聲停咗。', 2600);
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
    // Only the completed mirror visit and return to the living room changes the print.
    this.w.aptRoom?.setFamilyPhotoChanged?.(true);
    this._syncFamilyPhotoInteraction();
    this.w.aptRoom?.bedDoor?.setOpen(true, true);
    this.ui.objective('入房睇下。'); this.ui.subtitle('睡房門，自己開咗。', 4200);
    this.audio.creak(0.6, 0.3);
    this.timeline.after(600, () => { if (!this.gentle) this.audio.heartbeat(2); });
    this.timeline.after(4400, () => {
      if (this.w.currentRoom === 'apt' && !this.flag.ended && !this.photoInspected) {
        this.ui.subtitle('神檯邊嗰張相……好似唔同咗。', 4200);
      }
    });
  }

  inspectFamilyPhoto() {
    if (this.paused || !this.started || this.flag.ended || this.photoInspected ||
        this.w.currentRoom !== 'apt' || !this.flag.mirror || !this.flag.bedroom) return false;
    this.photoInspected = true;
    this._syncFamilyPhotoInteraction();
    this.ui.subtitle(this.gentle ? '阿婆以前坐喺相中左邊。依家個位空咗。' : '呢張相……阿婆一直坐喺左邊。', 4600);
    return true;
  }

  _syncFamilyPhotoInteraction() {
    const interaction = this.w.aptRoom?.familyPhoto?.userData?.interact;
    if (interaction) interaction.enabled = this.w.currentRoom === 'apt' &&
      this.flag.mirror && this.flag.bedroom && !this.flag.ended && !this.photoInspected;
  }

  _ending() {
    if (this.flag.ended) return;
    this.flag.ended = true; this.player.enabled = false;
    this._syncFamilyPhotoInteraction();
    this.ui.prompt(null);
    this.bedGhost.visible = !this.gentle;
    if (!this.gentle) { this.audio.screech(); this.player.shake = 0.06; }
    else this.w.aptRoom?.bedDoor?.setOpen(false, true);
    this.timeline.after(900, () => {
      if (!this.gentle) {
        this.bedGhost.position.set(this.camera.position.x - Math.sin(this.player.yaw) * 0.8, 3.6, this.camera.position.z - Math.cos(this.player.yaw) * 0.8);
        this.bedGhost.rotation.y = this.player.yaw + Math.PI;
        this.audio.whisper({ scare: true }); this.player.shake = 0.03;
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

  _syncMirrorInteraction() {
    const interaction = this.w.bathRoom?.mirror?.mesh?.userData.interact;
    if (interaction) interaction.enabled = this.w.currentRoom === 'bath' && this.flag.incenseDone && !this.flag.mirror;
  }

  _resetMirrorCue() {
    this._mirrorHeld = 0;
    this._mirrorBeat = 0;
    this._nextMirrorDrop = 0.28;
  }

  _updateMirrorCue(dt) {
    const interaction = this.w.bathRoom?.mirror?.mesh?.userData.interact;
    // Use the same range and hit test as the E prompt. Looking only changes sound.
    if (this.w.currentRoom !== 'bath' || !interaction?.enabled || this.player.hover !== interaction) {
      this._resetMirrorCue();
      return;
    }
    this._mirrorHeld += dt;
    if (this._mirrorHeld < this._nextMirrorDrop) return;
    const beat = this._mirrorBeat;
    const level = (0.27 + 0.60 * Math.min(1, this._mirrorHeld / 2.35)) * (this.gentle ? 0.75 : 1);
    this.audio.clueDrip(beat, { level, source: 'bath' });
    const next = (beat + 1) % DRIP_OFFSETS_MS.length;
    const nextOffset = next === 0 ? DRIP_CYCLE_MS : DRIP_OFFSETS_MS[next];
    this._nextMirrorDrop = this._mirrorHeld + (nextOffset - DRIP_OFFSETS_MS[beat]) / 1000;
    this._mirrorBeat = next;
  }

  update(dt) {
    if (this.paused || !this.started) return;
    this.timeline.update(dt);
    this._updateMirrorCue(dt);
    this._checkBedroom();
  }
}
