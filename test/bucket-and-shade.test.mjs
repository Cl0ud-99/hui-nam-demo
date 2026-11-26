import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { bucket } from '../src/core/props.js';
import { createLandingLeak } from '../src/world/landing-leak.js';
import { buildAlley } from '../src/world/alley.js';
import { World } from '../src/world/world.js';

for (const key of ART) T.art[key] = new THREE.Texture();
buildMaterials();

test('shared bucket uses a closed inner wall and solid base across sizes and static batching', t => {
  for (const [r, h, mat] of [[0.18, 0.32, M.plasticBlue], [0.16, 0.26, M.plasticRed]]) {
    const g = bucket(r, h, mat);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    assert.ok(Math.abs(box.min.y) < 1e-6, 'bucket sits cleanly on y=0');
    assert.ok(box.max.y >= h && box.max.y <= h + 0.01, 'bucket lip keeps expected height');

    const down = new THREE.Raycaster(new THREE.Vector3(0, h + 0.3, 0), new THREE.Vector3(0, -1, 0)).intersectObject(g, true)[0];
    assert.ok(down && down.point.y > 0.011 && down.point.y < 0.02, `interior floor sits solidly above base, got ${down?.point?.y}`);
    const innerWall = new THREE.Raycaster(new THREE.Vector3(0, h * 0.5, 0), new THREE.Vector3(1, 0, 0)).intersectObject(g, true)[0];
    assert.ok(innerWall && innerWall.point.x < r && innerWall.point.x > r * 0.72, 'outward-facing inner cavity wall intercepts rays from inside');

    const up = new THREE.Raycaster(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 1, 0)).intersectObject(g, true)[0];
    assert.ok(up && Math.abs(up.point.y) < 1e-6, 'bucket underside is closed');
  }

  // Verify the landing drip catcher retains its water disk inside the tapered solid interior wall.
  const leak = createLandingLeak({ reduceMotion: false, animate() {} }, { x: 0, y: 1.8, z: 0, ceilingY: 6.6 });
  leak.root.updateMatrixWorld(true);
  const waterWorldY = leak.root.position.y + leak.water.position.y;
  const wallAtWater = new THREE.Raycaster(new THREE.Vector3(0, waterWorldY, 0), new THREE.Vector3(1, 0, 0)).intersectObject(leak.bucket, true)[0];
  assert.ok(wallAtWater && wallAtWater.point.x > 0.132, `water disk r=0.132 fits cleanly inside bucket wall r=${wallAtWater?.point?.x?.toFixed(4)}`);

  const root = new THREE.Group();
  const b1 = bucket(0.18, 0.32, M.plasticBlue);
  root.add(b1);
  World.prototype.optimizeStatic.call({ root });
  root.updateMatrixWorld(true);
  const after = new THREE.Raycaster(new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0, -1, 0)).intersectObject(root, true)[0];
  assert.ok(after && after.point.y > 0.011 && after.object.material === M.plasticBlue, 'solid interior survives static batching');
});

test('alley wall washers flare downward with opaque hoods and clear the shop canopy neon', t => {
  const oldDoc = globalThis.document;
  const oldWin = globalThis.window;
  const ctxStub = new Proxy(
    { createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (t, k) => (k in t ? t[k] : () => {}) },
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
  buildAlley(world);
  world.root.updateMatrixWorld(true);

  const washers = [];
  world.root.traverse((o) => { if (o.name === 'alley-wall-washer') washers.push(o); });
  assert.equal(washers.length, 2, 'both facade wall washers exist');

  for (const w of washers) {
    const hood = w.children.find(c => c.geometry?.type === 'LatheGeometry');
    const bulb = w.children.find(c => c.geometry?.type === 'SphereGeometry');
    assert.ok(hood && bulb, 'each washer has a lathe hood and recessed bulb');
    const hoodPos = hood.getWorldPosition(new THREE.Vector3());
    // Upward probe slightly off bulb center must hit the opaque underside of the flared shade.
    const up = new THREE.Raycaster(new THREE.Vector3(hoodPos.x + 0.07, hoodPos.y - 0.3, hoodPos.z), new THREE.Vector3(0, 1, 0)).intersectObject(hood, false)[0];
    assert.ok(up, 'hood inner surface is solid when viewed from below');
  }

  // Shop canopy washer must remain strictly behind the red neon line at z0 + 0.46 (6.46).
  const lower = washers.find(w => w.position.y < 5);
  assert.ok(lower, 'lower canopy washer exists');
  const lowerBox = new THREE.Box3().setFromObject(lower);
  assert.ok(lowerBox.max.z < 6.44, `canopy washer max.z (${lowerBox.max.z.toFixed(4)}) must stay clear of neon tube at z=6.46`);
});
