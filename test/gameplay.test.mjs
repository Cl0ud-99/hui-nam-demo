import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/world/world.js';
import { Story } from '../src/world/story.js';
import { GameSession } from '../src/core/session.js';

function game(gentle = false) {
  const events = [];
  const record = new Proxy({}, { get: (_, name) => (...args) => events.push({ name, args }) });
  const world = new World(new THREE.Scene(), { renderer: { shadowMap: {} } });
  let tapOn = false;
  const water = { visible: false };
  const mirrorMesh = new THREE.Object3D(); mirrorMesh.userData.interact = { enabled: false };
  world.bathRoom = {
    ghost: { visible: false }, water,
    mirror: { mesh: mirrorMesh },
    get tapOn() { return tapOn; },
    setTapOn(on) { tapOn = on; water.visible = on; record.water(on); },
  };
  let doorOpen = false, radioOn = false, bathDoorCue = false;
  const bedDoor = { setOpen(v) { doorOpen = v; } };
  const bathDoor = { root: new THREE.Object3D(), isOpen: () => false };
  bathDoor.root.position.set(2, 0, 0);
  const familyPhoto = new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.31), new THREE.MeshBasicMaterial());
  familyPhoto.userData.interact = { enabled: false };
  world.aptRoom = { bedDoor, bathDoor, familyPhoto, incense: { setLitCount: count => record.incenseModel(count) }, setBathDoorCue(on) { bathDoorCue = on; },
    setFamilyPhotoChanged(on) { record.familyPhoto(on); } };
  const ledger = { page: 0, setPage(page) { this.page = page; } };
  world.shopRoom = { ledger, get radioOn() { return radioOn; }, setRadioOn(on) { radioOn = on; } };
  world.doors = [bedDoor];
  const player = { enabled: false, keys: {}, pos: new THREE.Vector3(0, 0, 0), yaw: 0, shake: 0 };
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 0, 2); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const story = new Story({ world, ui: record, audio: record, player, camera, gentle });
  const session = new GameSession({ world, story, player, audio: record, ui: record });
  world.story = story;
  world.setRoom('alley');
  return { world, story, session, player, camera, events, mirrorInteraction: mirrorMesh.userData.interact,
    get doorOpen() { return doorOpen; }, get bathDoorCue() { return bathDoorCue; } };
}

function reachMirror(g) {
  g.session.start();
  for (const id of ['shop', 'stairs', 'apt']) g.world.setRoom(id);
  for (let i = 0; i < 3; i++) g.story.lightIncense();
  g.world.setRoom('bath');
  g.story.useTap();
  assert.equal(g.world.bathRoom.water.visible, true);
  assert.equal(g.story.lookMirror(), true);
}

test('room ambience expires when its visit ends, even after returning before the delay',()=>{
 for(const gentle of [false,true])for(const room of ['shop','stairs','apt','bath'])for(const outcome of ['leave','return','end']){
  const g=game(gentle);g.session.start();g.session.update(12);g.world.setRoom(room);g.session.update(.25);
  if(outcome==='end')g.story.flag.ended=true;else{g.world.setRoom('alley');if(outcome==='return')g.world.setRoom(room);}
  const start=g.events.length;g.session.update(8);
  const later=g.events.slice(start).filter(e=>['subtitle','creak','drip','sting','buzzBurst'].includes(e.name));
  assert.deepEqual(later,[],room+' '+outcome+' cannot revive old room cues');assert.equal(g.story.stairGhost.visible,false);
 }
});

test('staying in a room preserves its first-visit ambience and pause does not consume it',()=>{
 const lines={shop:/藥材味/,stairs:/樓上有人/,apt:/阿婆，我返嚟喇/,bath:/水喉一直滴/};
 for(const gentle of [false,true])for(const room of Object.keys(lines)){
  const g=game(gentle);g.session.start();g.session.update(12);g.world.setRoom(room);g.session.update(.25);
  const time=g.story.timeline.time;g.session.setState('paused');g.session.update(40);assert.equal(g.story.timeline.time,time);
  const start=g.events.length;g.session.setState('play');g.session.update(8);
  assert.ok(g.events.slice(start).some(e=>e.name==='subtitle'&&lines[room].test(e.args[0])),room+' still plays during the original visit');
  if(room==='stairs')assert.equal(g.events.slice(start).filter(e=>e.name==='drip').length,1);
  g.story.flag.ended=true;g.session.start();const restart=g.events.length;g.session.update(8);
  assert.ok(g.events.slice(restart).some(e=>e.name==='subtitle'&&lines[room].test(e.args[0])),room+' schedules a fresh visit after restart');
 }
});

test('leaving after the stairs apparition always clears it without sending stair cues into the home',()=>{
 for(const gentle of [false,true])for(const reenter of [false,true]){
  const g=game(gentle);g.session.start();g.session.update(12);g.world.setRoom('stairs');g.session.update(4.21);
  assert.equal(g.story.stairGhost.visible,!gentle);g.world.setRoom('apt');
  assert.equal(g.story.stairGhost.visible,false,'leaving clears the visual immediately');
  const start=g.events.length;g.session.update(.2);if(reenter)g.world.setRoom('stairs');g.session.update(3);
  const later=g.events.slice(start);assert.equal(later.filter(e=>e.name==='drip').length,0);
  assert.equal(later.some(e=>e.name==='subtitle'&&e.args[0]==='樓上有人。'),false);
  assert.equal(g.story.stairGhost.visible,false);
 }
});

test('scene events reach the story only during play and synchronize on start', () => {
  const g = game();
  g.world.setRoom('shop');
  assert.equal(g.story.flag.shop, false);
  g.session.start();
  assert.equal(g.story.flag.shop, true);
  g.session.setState('pv'); g.world.setRoom('stairs');
  assert.equal(g.story.flag.stairs, false);
  g.session.setState('play'); g.world.setRoom('apt');
  assert.equal(g.story.flag.apt, true);
});

test('returning through rooms refreshes the current route without replaying first-visit events',()=>{
 for(const gentle of [false,true]){
  const g=game(gentle),objective=()=>g.events.filter(e=>e.name==='objective').at(-1)?.args[0];g.session.start();
  g.world.setRoom('shop');g.world.setRoom('stairs');g.world.setRoom('shop');assert.match(objective(),/穿過藥行/);
  g.world.setRoom('alley');assert.match(objective(),/返到三樓/);
  g.world.setRoom('apt');g.story.lightIncense();g.story.lightIncense();g.world.setRoom('bath');assert.match(objective(),/返出廳.*2\/3/);
  const jobs=g.story.timeline.jobs.length;g.world.setRoom('apt');assert.match(objective(),/點香.*2\/3/);assert.equal(g.story.timeline.jobs.length,jobs);
  g.story.lightIncense();g.world.setRoom('bath');assert.match(objective(),/洗手盆.*撳 E/);g.world.setRoom('apt');assert.match(objective(),/去浴室/);
  g.world.setRoom('bath');g.story.lookMirror();g.world.setRoom('shop');assert.equal(objective(),null,'an active mirror sequence keeps its objective hidden');
  g.session.update(5.21);assert.match(objective(),/穿過藥行/,'the end of the sequence respects the room reached while it played');
  g.player.pos.z=2.5;g.world.setRoom('apt');assert.equal(objective(),'入房睇下。');
  g.world.setRoom('bath');assert.match(objective(),/入睡房/);g.world.setRoom('apt');assert.equal(objective(),'入房睇下。');
  assert.equal(g.story.flag.incense,3);assert.equal(g.story.flag.mirror,true);assert.equal(g.doorOpen,true);
 }
});

test('main story completes once after returning to living room and entering bedroom', () => {
  const g = game(); let ends = 0; g.story.onEnd = () => ends++;
  reachMirror(g);
  g.session.update(5.3);
  assert.equal(g.world.bathRoom.tapOn, false);
  assert.equal(g.world.bathRoom.water.visible, false);
  g.player.pos.z = 4.2; g.world.setRoom('apt');
  assert.equal(g.story.flag.ended, false, 'bath corridor must not immediately end the game');
  g.player.pos.z = 2.5; g.session.update(0.016);
  assert.equal(g.story.flag.bedroom, true);
  assert.equal(g.doorOpen, true);
  g.player.pos.z = 4; g.session.update(0.016);
  assert.equal(g.story.flag.ended, true);
  assert.equal(g.player.enabled, false);
  g.session.update(4.1); g.session.update(20);
  assert.equal(ends, 1);
});

test('the family print changes only after the mirror beat and the living-room return, once per run', () => {
  for (const gentle of [false, true]) {
    const g = game(gentle);
    const changes = () => g.events.filter(e => e.name === 'familyPhoto').map(e => e.args[0]);
    reachMirror(g);
    assert.deepEqual(changes(), [], 'pressing E at the mirror does not change the picture yet');
    g.player.pos.z = 2.5; g.world.setRoom('apt'); g.session.update(3);
    assert.deepEqual(changes(), [], 'an early return while the mirror sequence is running does not change it');
    g.player.pos.z = 4.15; g.session.update(2.3);
    assert.deepEqual(changes(), [], 'the bathroom corridor is not the living room');
    g.player.pos.z = 2.55; g.session.update(0.02);
    assert.deepEqual(changes(), [true]);
    assert.equal(g.doorOpen, true, 'no new interaction or photo check is required to advance');
    g.session.update(0.3);
    assert.deepEqual(changes(), [true]);
    g.story.reset();
    assert.deepEqual(changes(), [true, false], 'restart restores the full group photo');
  }
});

test('the changed family photo is optional to inspect and never blocks the bedroom route', () => {
  for (const gentle of [false, true]) {
    const g=game(gentle);
    const photo=g.world.aptRoom.familyPhoto.userData.interact;
    g.session.start();
    for (const room of ['shop','stairs','apt','bath']) g.world.setRoom(room);
    for (let i=0;i<3;i++) g.story.lightIncense();
    assert.equal(photo.enabled,false,'family photo is not interactive before the scene changes');
    assert.equal(g.story.inspectFamilyPhoto(),false);
    assert.equal(g.story.lookMirror(),true);
    g.session.update(5.21);
    g.player.pos.z=2.5;g.world.setRoom('apt');g.session.update(0.016);
    assert.equal(g.story.flag.bedroom,true);
    assert.equal(photo.enabled,true,'the changed photo can be inspected after the return');
    const objective=g.events.filter(e=>e.name==='objective').at(-1).args[0];
    g.session.setState('paused');
    assert.equal(g.story.inspectFamilyPhoto(),false,'paused input does not consume the optional observation');
    g.session.setState('play');
    g.world.setRoom('bath');assert.equal(photo.enabled,false);
    g.world.setRoom('apt');assert.equal(photo.enabled,true);
    assert.equal(g.story.inspectFamilyPhoto(),true);
    assert.equal(g.story.photoInspected,true);
    assert.equal(photo.enabled,false,'inspection is a one-shot optional interaction');
    assert.match(g.events.filter(e=>e.name==='subtitle').at(-1).args[0],/阿婆/);
    assert.equal(g.events.filter(e=>e.name==='objective').at(-1).args[0],objective,'inspection does not change or delay the route objective');
    assert.equal(g.story.flag.ended,false,'inspection never auto-ends the game');
    g.player.pos.z=4;g.session.update(0.016);
    assert.equal(g.story.flag.ended,true,'the normal ending gate is unchanged');
    g.session.start();
    assert.equal(g.story.photoInspected,false,'new game restores the optional observation');
    assert.equal(photo.enabled,false);
  }
});

test('the optional changed-photo hint waits, pauses and cancels after inspection or leaving',()=>{
  for (const gentle of [false,true]) for (const outcome of ['wait','inspect','leave','end','restart']) {
    const g=game(gentle);reachMirror(g);g.session.update(5.21);
    g.player.pos.z=2.5;g.world.setRoom('apt');
    const hints=()=>g.events.filter(e=>e.name==='subtitle'&&e.args[0].includes('神檯邊'));
    assert.equal(g.doorOpen,true);assert.equal(g.story.flag.bedroom,true);assert.equal(hints().length,0);
    if(outcome==='wait'){
      g.session.setState('paused');g.session.update(10);assert.equal(hints().length,0);
      g.session.setState('play');g.session.update(4.39);assert.equal(hints().length,0);
      g.session.update(.02);assert.equal(hints().length,1);
      g.session.update(5);assert.equal(hints().length,1);
    }else{
      if(outcome==='inspect')g.story.inspectFamilyPhoto();
      if(outcome==='leave')g.world.setRoom('bath');
      if(outcome==='end'){g.player.pos.z=4;g.session.update(.016);}
      if(outcome==='restart'){g.story.flag.ended=true;g.session.start();}
      g.session.update(4.5);assert.equal(hints().length,0,outcome+' cancels the optional reminder');
    }
  }
});

test('photo inspection before the mirror scene or before returning to the living room is rejected',()=>{
 const g=game();g.session.start();
 assert.equal(g.story.inspectFamilyPhoto(),false);
 for(const room of ['shop','stairs','apt','bath'])g.world.setRoom(room);
 for(let i=0;i<3;i++)g.story.lightIncense();
 assert.equal(g.story.inspectFamilyPhoto(),false);
 assert.equal(g.story.lookMirror(),true);
 assert.equal(g.story.inspectFamilyPhoto(),false,'bathroom visit is not the return-to-living-room moment');
 g.session.update(5.21);g.player.pos.z=2.5;g.world.setRoom('apt');g.session.update(.016);
 assert.equal(g.story.inspectFamilyPhoto(),true);
 assert.equal(g.story.inspectFamilyPhoto(),false);
});

test('lighting incense keeps the physical count in step and restarting extinguishes all sticks', () => {
  for (const gentle of [false,true]) {
    const g = game(gentle), counts = () => g.events.filter(e=>e.name==='incenseModel').map(e=>e.args[0]);
    g.session.start(); g.world.setRoom('apt');
    g.story.lightIncense(); g.story.lightIncense(); g.story.lightIncense();
    assert.deepEqual(counts(),[1,2,3]);
    g.story.lightIncense(); assert.deepEqual(counts(),[1,2,3], 'a fourth action does not create a fourth lit stick');
    g.session.setState('paused'); g.story.lightIncense(); assert.deepEqual(counts(),[1,2,3]);
    g.story.reset(); assert.deepEqual(counts(),[1,2,3,0]);
  }
});

test('pause freezes the mirror sound buildup and the scare scheduled after interacting', () => {
  const g = game(); g.session.start();
  for (let i = 0; i < 3; i++) g.story.lightIncense();
  g.world.setRoom('bath'); g.player.hover = g.mirrorInteraction;
  g.session.update(0.18);
  g.session.setState('paused'); g.session.update(20); g.story.update(20);
  assert.equal(g.events.filter(e => e.name === 'clueDrip').length, 0);
  g.session.setState('play'); g.session.update(0.08);
  assert.equal(g.events.filter(e => e.name === 'clueDrip').length, 0);
  g.session.update(0.04);
  assert.equal(g.events.filter(e => e.name === 'clueDrip').length, 1);
  assert.equal(g.story.flag.mirror, false);
  assert.equal(g.story.lookMirror(), true);
  g.session.update(2);
  g.player.keys.KeyW = true;
  g.session.setState('paused'); g.session.update(30); g.story.update(30);
  assert.deepEqual(g.player.keys, {});
  assert.equal(g.events.filter(e => e.name === 'screech').length, 0);
  g.session.setState('play'); g.session.update(0.7);
  assert.equal(g.events.filter(e => e.name === 'screech').length, 1);
});

test('incense prompts expose count and the bathroom objective gives the mirror action', () => {
  const g=game();g.session.start();
  for(const room of ['shop','stairs','apt'])g.world.setRoom(room);
  const objective=()=>g.events.filter(e=>e.name==='objective').at(-1)?.args[0];
  assert.match(objective(),/0\/3/);
  assert.equal(g.world.bathRoom.mirror.mesh.userData.interact.enabled,false);
  g.story.lightIncense();assert.match(objective(),/1\/3/);
  g.story.lightIncense();assert.match(objective(),/2\/3/);
  assert.equal(g.bathDoorCue, false);
  g.story.lightIncense();assert.match(objective(),/3\/3/);
  assert.equal(g.bathDoorCue, true);
  g.world.setRoom('bath');assert.match(objective(),/洗手盆/);
  assert.match(objective(),/撳 E/);
  assert.equal(g.world.bathRoom.mirror.mesh.userData.interact.enabled,true);
  assert.equal(g.story.lookMirror(),true);
  assert.equal(g.world.bathRoom.mirror.mesh.userData.interact.enabled,false);
  g.session.update(5.3);
  assert.equal(g.bathDoorCue, false);
  assert.equal(objective(), '返出廳。');
});

test('gentle mirror encounter describes the empty reflection without changing scare behavior', () => {
  const g=game(true);reachMirror(g);
  const mirrorLine=g.events.filter(e=>e.name==='subtitle').at(-1)?.args[0];
  assert.equal(mirrorLine,'我個倒影呢？');
  assert.equal(g.world.bathRoom.ghost.visible,false);
});

test('only interacting with the mirror advances the story; holding aim only raises the water cue', () => {
  for (const gentle of [false, true]) {
    const g = game(gentle);
    const drops = () => g.events.filter(e => e.name === 'clueDrip' && e.args[1].source === 'bath');
    g.session.start(); g.world.setRoom('bath');
    g.player.hover = g.mirrorInteraction;
    assert.equal(g.mirrorInteraction.enabled, false);
    assert.equal(g.story.lookMirror(), false);
    g.session.update(3);
    assert.equal(drops().length, 0);
    for (let i = 0; i < 3; i++) g.story.lightIncense();
    assert.equal(g.mirrorInteraction.enabled, true);
    for (let i = 0; i < 240; i++) g.session.update(1 / 60);
    const motif = drops();
    assert.equal(g.story.flag.mirror, false);
    assert.equal(g.world.bathRoom.ghost.visible, false);
    assert.deepEqual(motif.slice(0, 3).map(e => e.args[0]), [0, 1, 2]);
    assert.ok(motif.at(-1).args[1].level > motif[0].args[1].level);
    g.player.hover = null;
    g.session.update(1);
    assert.equal(drops().length, motif.length, 'looking away stops new drops');
    g.player.hover = g.mirrorInteraction;
    g.session.update(0.3);
    assert.equal(drops().at(-1).args[0], 0, 'focus restarts the motif at the soft end');
    assert.ok(drops().at(-1).args[1].level < motif.at(-1).args[1].level);
    assert.equal(g.story.lookMirror(), true);
    assert.equal(g.story.lookMirror(), false, 'mirror beat is single use');
    assert.equal(g.mirrorInteraction.enabled, false);
  }
});

test('the optional ledger flips its visible page and reading never changes the route', () => {
  for (const gentle of [false, true]) {
    const g=game(gentle), ledger=g.world.shopRoom.ledger;
    assert.equal(g.story.readLedger(),false);
    g.session.start();g.world.setRoom('shop');
    const flags={...g.story.flag};
    const objective=g.events.filter(e=>e.name==='objective').at(-1).args[0];
    assert.equal(g.story.readLedger(),true);assert.equal(ledger.page,1);
    assert.match(g.events.filter(e=>e.name==='subtitle').at(-1).args[0],/三百六十元/);
    g.session.setState('paused');assert.equal(g.story.readLedger(),false);assert.equal(ledger.page,1);
    g.session.setState('play');assert.equal(g.story.readLedger(),true);assert.equal(ledger.page,0);
    assert.equal(g.events.filter(e=>e.name==='pageTurn').length,2);
    assert.deepEqual(g.story.flag,flags);
    assert.equal(g.events.filter(e=>e.name==='objective').at(-1).args[0],objective);
    g.world.setRoom('apt');assert.equal(g.story.readLedger(),false);
    g.world.setRoom('shop');g.story.readLedger();g.story.reset();assert.equal(ledger.page,0);
  }
});

test('ambient shop and opening lines never interrupt the active ledger reading', () => {
  for (const gentle of [false,true]) {
    const g=game(gentle);g.session.start();g.world.setRoom('shop');
    const text=()=>g.events.filter(e=>e.name==='subtitle').at(-1)?.args[0];
    g.session.update(.85);g.story.readLedger();g.session.update(1.8);
    assert.match(text(),/三百六十元/,'the 1.8s shop and 2.6s opening lines leave time to read');
    g.session.setState('paused');g.session.update(10);assert.match(text(),/三百六十元/);
    g.session.setState('play');g.session.update(8.25);g.story.readLedger();g.story.readLedger();g.session.update(.2);
    assert.match(text(),/三百六十元/,'the 11s opening line cannot replace a newly read page');
    g.story.useRadio();assert.match(text(),/沙沙/,'another deliberate interaction can still replace it');
    g.story.flag.ended=true;g.session.start();g.world.setRoom('shop');g.session.update(1.8);
    assert.match(text(),/藥材味/,'restart clears reading protection');
  }
});

test('optional radio and the second incense share the same drip rhythm', () => {
  const g = game();
  const beats = (source) => g.events.filter(e => e.name === 'clueDrip' && e.args[1].source === source);
  g.session.start(); g.world.setRoom('shop'); g.story.useRadio();
  assert.equal(g.world.shopRoom.radioOn, true);
  g.session.update(0.31); assert.deepEqual(beats('radio').map(e => e.args[0]), [0]);
  g.session.update(0.22); assert.deepEqual(beats('radio').map(e => e.args[0]), [0, 1]);
  g.session.update(0.55); assert.deepEqual(beats('radio').map(e => e.args[0]), [0, 1, 2]);

  g.story.useRadio(); g.story.useRadio(); g.story.useRadio(); // cancel pending notes by switching off
  g.session.update(1.2);
  assert.equal(beats('radio').length, 3);
  g.story.useRadio(); g.world.setRoom('apt');
  assert.equal(g.world.shopRoom.radioOn, false);
  g.story.lightIncense(); g.session.update(1.5);
  assert.equal(beats('hall').length, 0);
  g.story.lightIncense(); g.session.update(1.4);
  assert.equal(beats('radio').length, 3, 'no queued station notes after leaving the shop');
  assert.deepEqual(beats('hall').map(e => e.args[0]), [0, 1, 2]);
  assert.ok(beats('hall').every(e => e.args[1].pan > 0), 'bathroom is to the right of the camera');
  assert.match(g.events.filter(e => e.name === 'subtitle').at(-1).args[0], /走廊/);
});

test('turning the tap off and on discards the previous opening whisper', () => {
  for (const gentle of [false, true]) {
    const g=game(gentle); g.session.start(); g.world.setRoom('bath');
    const whispers=()=>g.events.filter(e=>e.name==='whisper').length;
    g.story.useTap(); g.session.update(1);
    g.story.useTap(); g.session.update(.1);
    g.story.useTap(); g.session.update(1.31);
    assert.equal(whispers(),0,'the old 2.4s callback cannot fire in the new opening');
    g.session.setState('paused'); g.session.update(10);
    assert.equal(whispers(),0);
    g.session.setState('play'); g.session.update(1.1);
    assert.equal(whispers(),1,'only the fresh opening reaches its own delay');
    g.session.update(1);
    assert.equal(whispers(),1);
  }
});

test('closing, leaving or restarting cancels a queued tap whisper', () => {
  for (const action of ['close','leave','restart']) {
    const g=game();g.session.start();g.world.setRoom('bath');g.story.useTap();g.session.update(1);
    if(action==='close')g.story.useTap();
    if(action==='leave'){g.world.setRoom('apt');g.world.setRoom('bath');}
    if(action==='restart'){g.story.reset();g.session.start();g.world.setRoom('bath');}
    g.session.update(2);
    assert.equal(g.events.filter(e=>e.name==='whisper').length,0,action);
  }
});

test('gentle mode retains story and ending without ghost flashes, screech or shake', () => {
  const g = game(true); reachMirror(g);
  assert.equal(g.world.bathRoom.ghost.visible, false);
  g.session.update(5.3); g.player.pos.z = 2;
  g.world.setRoom('apt'); g.player.pos.z = 4; g.session.update(0.016);
  assert.equal(g.story.bedGhost.visible, false);
  g.session.update(5);
  assert.equal(g.story.flag.ended, true);
  assert.equal(g.player.shake, 0);
  assert.equal(g.events.some(e => ['screech', 'sting', 'buzzBurst'].includes(e.name)), false);
});

test('restarting clears flags and old timers without duplicating ghosts', () => {
  const g = game(); const ghosts = g.world.root.children.length;
  reachMirror(g); g.story.flag.ended = true; g.session.setState('menu');
  g.session.start();
  assert.equal(g.story.flag.incense, 0);
  assert.equal(g.story.flag.mirror, false);
  assert.equal(g.story.flag.ended, false);
  assert.equal(g.world.bathRoom.water.visible, false);
  assert.equal(g.bathDoorCue, false);
  assert.equal(g.mirrorInteraction.enabled, false);
  assert.equal(g.world.root.children.length, ghosts);
  g.world.setRoom('alley'); g.session.update(6);
  assert.equal(g.events.filter(e => e.name === 'screech').length, 0);
});

test('room lighting keeps global environment fill while maintaining point light budget', () => {
  const g = game();
  const hemi = new THREE.HemisphereLight(); const ambient = new THREE.AmbientLight();
  g.world.scene.add(hemi, ambient);
  g.world.addLight('alley', new THREE.PointLight());
  g.world.addLight('bath', new THREE.PointLight());
  g.world.normalizeLights();
  // Match main's pre-warm sequence, including restoration of the initial null room.
  for (const room of ['alley', 'bath', null, 'alley']) {
    g.world.setRoom(room); g.world.updateRoomLights(g.camera);
    assert.equal(hemi.visible, true); assert.equal(ambient.visible, true);
    assert.equal(g.world.scene.getObjectsByProperty('isPointLight', true).filter(l => l.visible).length, 14);
  }
});

test('delayed third-incense mirror warning never leaks downstairs when leaving apt', () => {
  for (const gentle of [false, true]) {
    const away = game(gentle);
    away.session.start();
    away.world.setRoom('apt');
    for (let i = 0; i < 3; i++) away.story.lightIncense();
    away.world.setRoom('shop');
    const fromMark = away.events.length;
    away.session.update(6);
    assert.equal(
      away.events.slice(fromMark).some(e => e.name === 'subtitle' && /唔好望塊鏡/.test(e.args[0])),
      false,
      'leaving downstairs suppresses the upstairs mirror warning',
    );

    const upstairs = game(gentle);
    upstairs.session.start();
    upstairs.world.setRoom('apt');
    for (let i = 0; i < 3; i++) upstairs.story.lightIncense();
    upstairs.world.setRoom('bath');
    const bathMark = upstairs.events.length;
    upstairs.session.update(5);
    assert.equal(
      upstairs.events.slice(bathMark).some(e => e.name === 'subtitle' && /唔好望塊鏡/.test(e.args[0])),
      true,
      'continuing from apt into bath before looking at the mirror still hears the warning',
    );
  }
});
