import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { buildShop, SHOP } from '../src/world/shop.js';
import { buildStairs, StairSpec } from '../src/world/stairs.js';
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

test('shop dried herb cords reach the ceiling and west price board clears shelving planks', t => {
  const world = makeWorld(t);
  buildShop(world);
  world.root.updateMatrixWorld(true);

  const cords = [];
  const herbs = [];
  let priceBoard = null;
  let shelfBox = new THREE.Box3();
  world.root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material === M.fabricGreen && o.geometry?.type === 'CylinderGeometry' && o.position.z > 5.3) {
      herbs.push(new THREE.Box3().setFromObject(o));
    }
    if (o.material === M.rubber && o.geometry?.type === 'CylinderGeometry' && o.geometry.parameters.radiusTop === 0.002 && o.position.z > 5.3) {
      cords.push(new THREE.Box3().setFromObject(o));
    }
    if (o.material?.map === T.art.price_board && o.position.x < -3.9) {
      priceBoard = new THREE.Box3().setFromObject(o);
    }
    if (o.material === M.woodDark && o.geometry?.type === 'BoxGeometry' && o.geometry.parameters.depth > 3.0) {
      shelfBox.union(new THREE.Box3().setFromObject(o));
    }
  });

  assert.equal(herbs.length, 3, 'three hanging dried herb bundles exist');
  assert.equal(cords.length, 3, 'three suspension cords exist for the herb bundles');
  for (let i = 0; i < 3; i++) {
    assert.ok(cords[i].max.y >= SHOP.h - 0.005, `herb cord ${i} anchors cleanly to shop ceiling (${cords[i].max.y.toFixed(3)})`);
    assert.ok(cords[i].min.y <= herbs[i].max.y + 0.005, `herb cord ${i} meets herb bundle (${cords[i].min.y.toFixed(3)} vs ${herbs[i].max.y.toFixed(3)})`);
  }
  assert.ok(priceBoard, 'west wall price board exists');
  assert.ok(priceBoard.min.z > shelfBox.max.z + 0.02, `price board (${priceBoard.min.z.toFixed(3)}) sits south of shelving planks (${shelfBox.max.z.toFixed(3)})`);
});

test('stairwell lower handrails align vertically with all five support posts without bowing', t => {
  const world = makeWorld(t);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  const { room: { x0, x1 }, landing, flights: [lower] } = StairSpec;
  const railStartY = lower.bottom.y + 0.95;
  const railEndY = landing.y + 0.95;
  const railStartZ = lower.bottom.z - 0.15;
  const railEndZ = lower.top.z + 0.05;

  const rails = [];
  world.root.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'TubeGeometry' && o.material === M.metalDark) {
      rails.push(o);
    }
  });
  assert.equal(rails.length, 2, 'two lower-flight stairwell handrail tubes exist');

  for (const [idx, sx] of [x0 + 0.09, x1 - 0.09].entries()) {
    const rail = rails[idx];
    for (let i = 0; i < 5; i++) {
      const f = i / 4;
      const z = railStartZ + f * (railEndZ - railStartZ);
      const y = railStartY + f * (railEndY - railStartY);
      const hit = new THREE.Raycaster(new THREE.Vector3(sx, y + 0.15, z), new THREE.Vector3(0, -1, 0)).intersectObject(rail, false)[0];
      assert.ok(hit, `post ${i} at x=${sx.toFixed(2)}, z=${z.toFixed(2)} sits directly beneath the rail`);
      assert.ok(Math.abs((hit.point.y - 0.02) - y) < 0.015, `rail axis at post ${i} (${(hit.point.y - 0.02).toFixed(4)}) tracks post top (${y.toFixed(4)}) without parabolic gap`);
    }
  }
});
