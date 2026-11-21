import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { World } from '../src/world/world.js';
import { buildStairs, StairSpec } from '../src/world/stairs.js';
import { createLandingLeak } from '../src/world/landing-leak.js';
for(const key of ART)T.art[key]=new THREE.Texture();
buildMaterials();

test('the landing bucket clears the upper treads and the existing walking route',t=>{
 const oldWindow=globalThis.window;globalThis.window={innerWidth:1280,innerHeight:720};
 t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow});
 const W=new World(new THREE.Scene(),{renderer:{}});
 t.after(()=>{W.groundMirror.rt.dispose();W.upperMirror.rt.dispose()});
 const before=W.interactables.length, {leak}=buildStairs(W), position=leak.root.position;
 W.stairs.active=true;
 assert.ok(position.x+.16<StairSpec.flights[1].sideBounds.x0);
 assert.ok(Math.abs(position.x)>.3+.16,'player radius clears the bucket on the landing route at x=0');
 assert.ok(Math.abs(position.y-W.groundAt(position.x,position.z,3.6)-.001)<1e-9);
 assert.equal(W.interactables.length,before);assert.equal(W.colliders.length,StairSpec.colliders.length);
 W.optimizeStatic();assert.equal(leak.drop.parent,leak.root);assert.equal(leak.ripple.parent,leak.root);
});

test('one drop falls into the bucket before the bounded impact ripple, reusing its resources',()=>{
 const W={reduceMotion:false,animate(){}},leak=createLandingLeak(W,{x:0,y:1.82,z:0,ceilingY:6.6});
 const geometry=leak.drop.geometry,material=leak.drop.material;let last=leak.drop.position.y;
 for(let i=0;i<30;i++){leak.update(100,leak.fallSeconds/31);assert.ok(leak.drop.position.y<last);assert.equal(leak.drop.visible,true);last=leak.drop.position.y;}
 leak.update(0,leak.fallSeconds/31+.04);assert.equal(leak.drop.visible,false);assert.equal(leak.ripple.visible,true);
 assert.ok(.018*leak.ripple.scale.x<.132);assert.ok(leak.water.position.y<.26);
 for(let i=0;i<1000;i++){leak.update(0,1/60);assert.ok(leak.drop.position.y>=leak.water.position.y+.025);assert.ok(.018*leak.ripple.scale.x<=.108+1e-9);}
 assert.equal(leak.drop.geometry,geometry);assert.equal(leak.drop.material,material);assert.equal(leak.root.children.length,4);
});

test('zero dt and reduced motion freeze the leak without a resumed time jump',()=>{
 const W={reduceMotion:false,animate(){}},leak=createLandingLeak(W,{x:0,y:1.82,z:0,ceilingY:6.6});
 leak.update(0,.7);const phase=leak.phase,y=leak.drop.position.y;
 leak.update(200,0);assert.equal(leak.phase,phase);assert.equal(leak.drop.position.y,y);
 W.reduceMotion=true;leak.update(300,10);assert.equal(leak.phase,phase);assert.equal(leak.drop.visible,false);assert.equal(leak.ripple.visible,false);assert.equal(leak.water.visible,true);
 W.reduceMotion=false;leak.update(400,1/60);assert.ok(Math.abs(leak.phase-phase-1/60)<1e-9);assert.equal(leak.drop.visible,true);
});
