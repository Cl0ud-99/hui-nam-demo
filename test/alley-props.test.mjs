import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { ALLEY, buildAlley } from '../src/world/alley.js';
import { World } from '../src/world/world.js';

for (const key of ART) T.art[key] = new THREE.Texture();
buildMaterials();

function makeWorld(t) {
  const oldDoc = globalThis.document;
  const oldWin = globalThis.window;
  const ctxStub = new Proxy(
    { createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (obj, k) => (k in obj ? obj[k] : () => {}) },
  );
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
  globalThis.document = { createElement: () => ({ getContext: () => ctxStub }) };
  const world = new World(new THREE.Scene(), { renderer: {} });
  t.after(() => {
    world.groundMirror.rt.dispose();
    world.upperMirror.rt.dispose();
    if (oldDoc === undefined) delete globalThis.document; else globalThis.document = oldDoc;
    if (oldWin === undefined) delete globalThis.window; else globalThis.window = oldWin;
  });
  return world;
}

test('alley fixtures stay inside scene bounds with suspended balcony rods, bracketed neighbour sign and grounded props', t => {
  const world = makeWorld(t);
  buildAlley(world);
  world.root.updateMatrixWorld(true);

  const outOfBounds = [];
  const rods = [];
  const cloths = [];
  const windows = [];
  const crates = [];
  let pallet = null;
  let chair = null;
  let sign2 = null;

  world.root.traverse((o) => {
    if (o.name === 'alley-neighbour-sign') sign2 = o;
    if (o.isGroup && o.children.length === 9 && o.children.every(c => c.material === M.woodSeat) && Math.abs(o.position.x - 4.55) < 1e-4) {
      chair = o;
    }
    if (o.isGroup && o.children.length === 5 && o.children.every(c => c.geometry?.type === 'BoxGeometry') && o.position.x > 5.0 && o.position.z > 11.0) {
      crates.push(new THREE.Box3().setFromObject(o));
    }
    if (!o.isMesh || !o.geometry) return;
    if (o.material === M.cratePine && o.geometry.type === 'BoxGeometry' && Math.abs(o.position.x - 6.2) < 1e-4) {
      pallet = new THREE.Box3().setFromObject(o);
    }
    if (o.material === M.metalRust && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.radiusTop === 0.012 && Math.abs(o.rotation.z - Math.PI / 2) < 1e-4) {
      rods.push(new THREE.Box3().setFromObject(o));
    }
    if (o.geometry.type === 'PlaneGeometry' && (o.material === M.fabricCream || o.material === M.fabricBlue) && o.position.y > 2.8 && o.position.y < 3.6) {
      cloths.push(new THREE.Box3().setFromObject(o));
    }
    if (
      o.geometry.type === 'PlaneGeometry' &&
      Math.abs(o.position.z - (ALLEY.z0 + 0.02)) < 0.01 &&
      Math.abs(o.geometry.parameters.height - 1.25) < 1e-4 &&
      o.material?.isMeshStandardMaterial &&
      o.material.color.getHex() === 0x080a0c
    ) {
      windows.push(new THREE.Box3().setFromObject(o));
    }
    const b = new THREE.Box3().setFromObject(o);
    if (o.geometry.type === 'TubeGeometry' && b.min.y > 5.0) return;
    if (!b.isEmpty() && (b.min.x < ALLEY.x0 - 0.5 || b.max.x > ALLEY.x1 + 0.5)) {
      outOfBounds.push({ name: o.name || o.geometry.type, minX: b.min.x, maxX: b.max.x });
    }
  });

  assert.deepEqual(outOfBounds, [], 'no alley mesh lingers behind closed east/west boundary walls');

  // buildAlley alone registers 10 managed lights (shopfront adds 7 more, capped at 14 after normalizeLights).
  assert.ok((world.lights.alley?.length || 0) >= 10, 'alley preserves active lighting coverage');

  // Balcony laundry rods + clothes.
  assert.equal(rods.length, 2, 'both left balconies carry horizontal laundry rods');
  assert.equal(cloths.length, 4, 'four balcony cloths hang from rods');
  for (const cloth of cloths) {
    const center = cloth.getCenter(new THREE.Vector3());
    const rod = rods.find(r => center.x >= r.min.x && center.x <= r.max.x);
    assert.ok(rod, 'balcony cloth sits horizontally within its drying rod span');
    assert.ok(Math.abs(cloth.max.y - rod.min.y) < 0.015, `balcony cloth top (${cloth.max.y.toFixed(3)}) meets rod (${rod.min.y.toFixed(3)}) instead of floating`);
  }

  // Neighbour sign bracketed cleanly below balcony.
  assert.ok(sign2, 'alley-neighbour-sign exists');
  const signBox = new THREE.Box3().setFromObject(sign2);
  assert.ok(signBox.max.y < 3.5, `neighbour sign clears -7.0 balcony soffit (${signBox.max.y.toFixed(3)})`);
  assert.ok(signBox.min.z <= ALLEY.z0 + 0.01, `neighbour sign wall brackets extend into wall z=${ALLEY.z0} (min.z=${signBox.min.z.toFixed(3)})`);

  // Ground facade windows stay clear above 0.94m concrete skirt rail.
  assert.equal(windows.length, 2, 'two ground-level facade windows remain');
  for (const win of windows) {
    assert.ok(win.min.y >= 0.98, `ground facade window (${win.min.y.toFixed(3)}) sits cleanly above skirt rail`);
  }

  // East crates, pallet and wooden chair sit flush and non-overlapping.
  assert.ok(pallet && crates.length === 4, 'east pallet and four crates exist');
  const palletCrates = crates.filter(c => Math.abs(c.min.y - pallet.max.y) < 0.003);
  assert.equal(palletCrates.length, 2, 'two crates rest directly on top of the pallet');
  for (const c of palletCrates) {
    assert.ok(c.min.x >= pallet.min.x - 0.05 && c.max.x <= pallet.max.x + 0.05 && c.min.z >= pallet.min.z - 0.05 && c.max.z <= pallet.max.z + 0.05, 'pallet crates sit on pallet footprint');
  }

  assert.ok(chair, 'east alley wooden chair exists');
  assert.equal(chair.rotation.z, 0, 'chair stands level rather than tilting legs into asphalt');
  const chairBox = new THREE.Box3().setFromObject(chair);
  assert.ok(Math.abs(chairBox.min.y) < 0.002, 'chair legs stand flush on ground');
});
