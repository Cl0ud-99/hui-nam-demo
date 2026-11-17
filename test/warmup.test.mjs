import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { initSceneTextures } from '../src/core/warmup.js';

test('prewarm visits used material arrays, shader and wet uniforms once and excludes render targets', () => {
  const scene=new THREE.Scene(), map=new THREE.Texture(), normal=new THREE.Texture(), wet=new THREE.Texture(), dust=new THREE.Texture();
  const target=new THREE.WebGLRenderTarget(8,8);
  const a=new THREE.MeshStandardMaterial({map,normalMap:normal});
  a.userData.wet={puddleMap:{value:wet},reflection:{value:target.texture}};
  const b=new THREE.ShaderMaterial({uniforms:{uTex:{value:dust},uArray:{value:[map,normal]}}});
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(),[a,b]),new THREE.Mesh(new THREE.PlaneGeometry(),a));
  scene.environment=target.texture;
  const uploaded=[];const count=initSceneTextures({initTexture(t){uploaded.push(t)}},scene);
  assert.equal(count,4);assert.equal(new Set(uploaded).size,4);
  for(const t of [map,normal,wet,dust])assert.ok(uploaded.includes(t));
  assert.equal(uploaded.includes(target.texture),false);
  target.dispose();
});
