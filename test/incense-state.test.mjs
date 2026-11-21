import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M } from '../src/core/materials.js';
import { incenseBurner } from '../src/core/props.js';
import { World } from '../src/world/world.js';

for (const key of ['brass', 'dirt', 'incense', 'bulbRed']) M[key] = new THREE.MeshStandardMaterial();

test('the three-stick burner changes only its glowing tips and survives scene merging', t => {
  const world = new World(new THREE.Scene(), { renderer: {} });
  t.after(() => {world.groundMirror.rt.dispose(); world.upperMirror.rt.dispose();});
  const burner = incenseBurner(.1, { sticks: 3, lit: 0 });
  world.root.add(burner);
  const state = burner.userData.incense, embers = state.embers;
  const shafts = burner.children.filter(mesh => mesh.name.startsWith('incense-stick-'));
  assert.equal(shafts.length, 3);
  assert.equal(state.litCount, 0);
  assert.ok(embers.boundingSphere.radius > 0, 'unlit instances retain their full culling envelope');
  const matrices = Array.from(embers.instanceMatrix.array);
  const geometry = embers.geometry, material = embers.material;
  world.optimizeStatic();
  assert.equal(embers.parent, burner, 'the mutable tips are retained after static batching');
  for (const count of [1,2,3,3,0]) {
    state.setLitCount(count);
    assert.equal(state.litCount, count);
    assert.equal(embers.count, count);
    assert.equal(embers.geometry, geometry);
    assert.equal(embers.material, material);
    assert.deepEqual(Array.from(embers.instanceMatrix.array), matrices);
  }
  state.setLitCount(12); assert.equal(state.litCount, 3);
  state.setLitCount(-1); assert.equal(state.litCount, 0);
});
