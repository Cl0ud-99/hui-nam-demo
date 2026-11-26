import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { World } from '../src/world/world.js';
import { buildStairs, StairSpec } from '../src/world/stairs.js';
import { buildAlley } from '../src/world/alley.js';
import { buildBathroom } from '../src/world/bathroom.js';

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

test('no source module chains .rotate[XYZ] before .translate[XYZ]', async () => {
  const srcRoot = path.resolve('src');
  const queue = [srcRoot];
  const violations = [];
  while (queue.length) {
    const dir = queue.pop();
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) queue.push(full);
      else if (entry.name.endsWith('.js')) {
        const text = await fs.readFile(full, 'utf8');
        if (/\.rotate[XYZ]\([^)]+\)[\s\r\n]*\.translate[XYZ]\(/.test(text)) {
          violations.push(path.relative(srcRoot, full));
        }
      }
    }
  }
  assert.deepEqual(violations, [], 'rotate before translate corrupts world placement');
});

test('stairs geometry stays north inside the stairwell and caps the upper well posts', t => {
  const world = makeWorld(t);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  const trespassers = [];
  world.root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const b = new THREE.Box3().setFromObject(o);
    if (!b.isEmpty() && b.max.z > -0.5) {
      trespassers.push({ geom: o.geometry.type, min: b.min.toArray(), max: b.max.toArray() });
    }
  });
  assert.deepEqual(trespassers, [], 'no stairwell mesh may protrude south into the pharmacy');

  // Verify the well guardrail sits atop the vertical posts at y = top + 1 within StairSpec well bounds.
  const railY = StairSpec.top + 1;
  const hit = new THREE.Raycaster(
    new THREE.Vector3(StairSpec.well.x, railY + 0.5, (StairSpec.well.z0 + StairSpec.well.z1) / 2),
    new THREE.Vector3(0, -1, 0),
  ).intersectObject(world.root, true)[0];
  assert.ok(hit && Math.abs(hit.point.y - (railY + 0.02)) < 0.005, 'top handrail rests across stairwell posts');
});

test('alley laundry bamboo poles and wall-washer arms stay attached at their fixtures', t => {
  const world = makeWorld(t);
  buildAlley(world);
  world.root.updateMatrixWorld(true);

  const poles = [];
  world.root.traverse((o) => {
    if (o.isMesh && o.material === M.woodRaw && o.geometry?.type === 'CylinderGeometry' && o.geometry.parameters.radiusTop === 0.018 && o.geometry.parameters.height >= 1.7) {
      poles.push(o);
    }
  });
  assert.equal(poles.length, 2);
  for (const [pole, expected] of [[poles[0], [-0.5, 7.3, 6.3]], [poles[1], [2.3, 8.95, 6.3]]]) {
    const p = pole.getWorldPosition(new THREE.Vector3());
    assert.ok(p.distanceTo(new THREE.Vector3(...expected)) < 0.02, `bamboo pole at ${p.toArray()} matches fixture ${expected}`);
  }

  const washers = [];
  world.root.traverse((o) => { if (o.name === 'alley-wall-washer') washers.push(o); });
  assert.equal(washers.length, 2);
  for (const wg of washers) {
    const arm = wg.children.find(c => c.geometry?.type === 'CylinderGeometry' && c.material === M.metalGalv);
    assert.ok(arm, 'mounting arm exists');
    const b = new THREE.Box3().setFromObject(arm);
    assert.ok(b.getSize(new THREE.Vector3()).z > 0.2, 'mounting arm extends horizontally along Z into hood');
  }
});

test('bathroom shower horizontal arm, wall flange and mixer knobs assemble cleanly on the wall riser', t => {
  const world = makeWorld(t);
  const bath = buildBathroom(world);
  t.after(() => bath.mirror.refl.rt.dispose());
  world.root.updateMatrixWorld(true);

  const shower = world.root.getObjectByName('bath-shower');
  assert.ok(shower);
  for (const child of shower.children) {
    if (!child.isMesh) continue;
    const b = new THREE.Box3().setFromObject(child);
    assert.ok(b.min.y >= 3.6 + 1.0, `every shower part stays mounted above 1m (got min.y=${b.min.y.toFixed(3)})`);
  }
  const topArm = shower.children.find(c => c.geometry?.type === 'CylinderGeometry' && Math.abs(c.position.y - 2.15) < 1e-4 && c.geometry.parameters.height > 0.2);
  assert.ok(topArm, 'horizontal top shower arm connects riser at y=2.15 to showerhead');
});
