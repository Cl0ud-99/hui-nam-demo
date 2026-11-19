import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/world/world.js';
import { AudioEngine } from '../src/core/audio.js';

test('reduced flashes stabilizes all procedural light patterns without changing light counts', () => {
  const world=new World(new THREE.Scene(),{renderer:{shadowMap:{}}});
  const patterns=['tube','neon','flame','tv','bulb','soft'];
  const lights=patterns.map(pattern=>{const light=world.addLight('apt',new THREE.PointLight(0xffffff,8,7));world.flicker(light,{pattern,min:.1,max:1});return light});
  world.reduceFlashes=true;
  for(const t of [0,.1,.7,1.6,7,20]){world._updateLights(t);for(const light of lights)assert.equal(light.intensity,light.userData.base)}
  assert.equal(world.lights.apt.length,patterns.length);
  world.reduceFlashes=false;world._updateLights(.7);
  assert.ok(lights.some(light=>light.intensity!==light.userData.base));
});

test('reduced motion freezes particle and water shader time while world simulation remains active', () => {
  const oldWindow=globalThis.window;globalThis.window={innerWidth:800,innerHeight:450};
  try {
    const renderer={shadowMap:{},getPixelRatio:()=>1};
    const world=new World(new THREE.Scene(),{renderer});world.makeRain({});
    const normal=new THREE.Texture();normal.offset.set(.2,.3);
    world.puddles.push({mat:{normalMap:normal},phase:1});
    world.reduceMotion=true;const camera=new THREE.PerspectiveCamera();
    world.update(1/60,2,camera);world.update(1/60,5,camera);
    assert.equal(world.time,5);
    assert.equal(world.dust.material.uniforms.uTime.value,0);
    assert.equal(world.rain.userData.mat.uniforms.uTime.value,0);
    assert.deepEqual(normal.offset.toArray(),[.2,.3]);
    world.reduceMotion=false;world.update(1/60,6,camera);
    assert.equal(world.dust.material.uniforms.uTime.value,6);
    assert.equal(world.rain.userData.mat.uniforms.uTime.value,6);
    assert.notDeepEqual(normal.offset.toArray(),[.2,.3]);
  } finally {if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
});

test('volume changes are clamped, stored before audio init, and applied to the master gain', () => {
  const audio=new AudioEngine();assert.equal(audio.volume,.85);
  audio.setVolume(.25);assert.equal(audio.volume,.25);
  const values=[];audio.ctx={currentTime:10};audio.master={gain:{setTargetAtTime:(...args)=>values.push(args)}};
  audio.setVolume(0);audio.setVolume(3);audio.setVolume(NaN);
  assert.equal(audio.volume,1);assert.deepEqual(values,[[0,10,.03],[1,10,.03]]);
});

test('the shared water cue keeps its pitches in the mirror and radio but changes timbre', () => {
  const audio = new AudioEngine();
  const tones = [], bursts = [];
  audio._tone = (note) => tones.push(note);
  audio._burst = (note) => bursts.push(note);
  audio.clueDrip(0);
  assert.equal(tones.length, 0);
  audio.ready = true;
  audio.clueDrip(0, { source: 'radio', level: 0.3 });
  audio.clueDrip(0, { source: 'bath', level: 0.8 });
  audio.clueDrip(0, { source: 'hall', pan: 0.7 });
  assert.equal(tones[0].freq, tones[1].freq);
  assert.notEqual(tones[0].type, tones[1].type);
  assert.ok(tones[1].gain > tones[0].gain);
  assert.ok(tones[2].freq < tones[1].freq);
  assert.equal(tones[2].pan, 0.7);
  assert.equal(bursts[2].pan, 0.7);
  audio.setPaused(true);
  audio.clueDrip(0);
  assert.equal(tones.length, 3);
});
