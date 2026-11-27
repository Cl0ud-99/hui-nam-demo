import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PV } from '../src/pv.js';

function trailer(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls=[];
  const ui=new Proxy({}, { get:(_,name)=>(...args)=>calls.push({name,args}) });
  const ghost={visible:false};
  const player={enabled:true};
  const world={bathRoom:{ghost},story:{gentle:false}};
  const audio=new Proxy({}, { get:()=>(()=>{}) });
  const pv=new PV({engine:{camera:new THREE.PerspectiveCamera()},world,ui,audio,player});
  return {pv,ghost,player,calls};
}

test('an abandoned trailer cannot hide the next playback title with its old timer', t=>{
  const g=trailer(t);g.pv.start();t.mock.timers.tick(1000);g.pv.stop();g.pv.start();
  const marker=g.calls.length;
  t.mock.timers.tick(3200);
  assert.equal(g.calls.slice(marker).some(e=>e.name==='pvTitleShow'),false);
  t.mock.timers.tick(1000);
  assert.equal(g.calls.at(-1).name,'pvTitleShow');
  assert.equal(g.calls.at(-1).args[0],null);
});

test('leaving the trailer hides its ghost immediately and cancels its old removal timer', t=>{
  const g=trailer(t);
  const ghostShot=()=>{g.pv.shot=5;g.pv.t=8;g.pv.update(.1);};
  g.pv.start();ghostShot();assert.equal(g.ghost.visible,true);
  t.mock.timers.tick(1000);g.pv.stop();assert.equal(g.ghost.visible,false);
  t.mock.timers.tick(500);g.pv.start();ghostShot();
  t.mock.timers.tick(1600);
  assert.equal(g.ghost.visible,true,'old trailer timer must not hide the new ghost');
  t.mock.timers.tick(1400);assert.equal(g.ghost.visible,false);
});

for (const gentle of [false, true]) {
  test(`trailer aligns mirror ghost with bathroom mirror shot, snaps camera on cut and switches ambience (${gentle ? 'gentle' : 'normal'})`, t => {
    const ambiences = [];
    const cam = new THREE.PerspectiveCamera();
    const g = trailer(t);
    const audio = new Proxy({}, {
      get: (_, name) => (...args) => { if (name === 'setAmbience') ambiences.push(args[0]); },
    });
    const pv = new PV({
      engine: { camera: cam },
      world: { bathRoom: { ghost: g.ghost }, story: { gentle } },
      ui: new Proxy({}, { get: () => () => {} }),
      audio,
      player: { enabled: true },
    });
    g.ghost.visible = false;
    pv.start();
    const durations = [9, 7, 8, 6, 7, 8, 7, 6.5];
    for (let i = 0; i < durations.length; i++) {
      pv.t = durations[i];
      pv.update(0.1);
      if (i === 5) {
        assert.equal(pv.shot, 6);
        assert.ok(cam.position.x >= 1.75 && cam.position.x <= 4.0 && cam.position.z >= 3.05 && cam.position.z <= 5.3,
          `shot 6 cut frame camera sits inside bathroom (${cam.position.toArray()})`);
        assert.equal(g.ghost.visible, !gentle, 'mirror ghost visibility tracks gentle mode on shot 6');
      }
      if (i === 6) {
        assert.equal(pv.shot, 7);
        assert.equal(g.ghost.visible, !gentle ? g.ghost.visible : false);
      }
    }
    assert.deepEqual(ambiences, ['alley', 'shop', 'stairs', 'apt', 'bath', 'apt', 'apt']);
    pv.stop();
  });
}

test('canceling the final trailer fade cannot later put a menu over gameplay', t=>{
  const g=trailer(t);g.pv.start();g.pv.shot=8;g.pv.t=6;g.pv.update(.1);
  assert.equal(g.pv.active,false);
  g.pv.stop();g.player.enabled=true;
  const marker=g.calls.length;
  t.mock.timers.tick(3000);
  assert.equal(g.player.enabled,true);
  assert.equal(g.calls.slice(marker).some(e=>e.name==='menuShow'),false);
});
