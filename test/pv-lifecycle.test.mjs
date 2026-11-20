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
  const ghostShot=()=>{g.pv.shot=6;g.pv.t=7;g.pv.update(.1);};
  g.pv.start();ghostShot();assert.equal(g.ghost.visible,true);
  t.mock.timers.tick(1000);g.pv.stop();assert.equal(g.ghost.visible,false);
  t.mock.timers.tick(500);g.pv.start();ghostShot();
  t.mock.timers.tick(1600);
  assert.equal(g.ghost.visible,true,'old trailer timer must not hide the new ghost');
  t.mock.timers.tick(1400);assert.equal(g.ghost.visible,false);
});

test('canceling the final trailer fade cannot later put a menu over gameplay', t=>{
  const g=trailer(t);g.pv.start();g.pv.shot=8;g.pv.t=6;g.pv.update(.1);
  assert.equal(g.pv.active,false);
  g.pv.stop();g.player.enabled=true;
  const marker=g.calls.length;
  t.mock.timers.tick(3000);
  assert.equal(g.player.enabled,true);
  assert.equal(g.calls.slice(marker).some(e=>e.name==='menuShow'),false);
});
