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

test('stairwell flight handrails align vertically with all five support posts without bowing', t => {
  const world = makeWorld(t);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  const { room: { x0, x1 }, flights: [lower, upper], well } = StairSpec;

  const rails = [];
  world.root.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'TubeGeometry' && o.material === M.metalDark) {
      rails.push(o);
    }
  });
  assert.equal(rails.length, 4, 'four sloped stairwell handrail tubes cover both flights');

  for (const [flight, sx, idx] of [
    [lower, x0 + 0.09, 0],
    [lower, lower.sideBounds.x1 - 0.02, 1],
    [upper, well.x, 2],
    [upper, x1 - 0.09, 3],
  ]) {
    const rail = rails[idx];
    const railStartY = flight.bottom.y + 0.95;
    const railEndY = flight.top.y + 0.95;
    const railStartZ = flight.bottom.z + flight.dir * 0.15;
    const railEndZ = flight.top.z - flight.dir * 0.05;
    for (let i = 0; i < 5; i++) {
      const f = i / 4;
      const z = railStartZ + f * (railEndZ - railStartZ);
      const y = railStartY + f * (railEndY - railStartY);
      const hit = new THREE.Raycaster(new THREE.Vector3(sx, y + 0.15, z), new THREE.Vector3(0, -1, 0)).intersectObject(rail, false)[0];
      assert.ok(hit, `${flight.id} post ${i} at x=${sx.toFixed(2)}, z=${z.toFixed(2)} sits directly beneath the rail`);
      assert.ok(Math.abs((hit.point.y - 0.02) - y) < 0.015, `${flight.id} rail axis at post ${i} (${(hit.point.y - 0.02).toFixed(4)}) tracks post top (${y.toFixed(4)}) without parabolic gap`);
    }
  }
});

test('shop west-shelf shrine seats cleanly between shelf levels and back crates avoid mutual overlap', t => {
  const world = makeWorld(t);
  buildShop(world);
  world.root.updateMatrixWorld(true);

  let westShrine = null;
  const candles = [];
  const shelfBoxes = [];
  const crates = [];
  world.root.traverse((o) => {
    if (o.isGroup && o.position.x < -3.7 && Math.abs(o.position.z - 1.0) < 0.05 && o.children.some(c => c.material === M.shrineRed)) {
      westShrine = o;
      for (const c of o.children) {
        if (c.material === M.candleWax) candles.push(new THREE.Box3().setFromObject(c));
      }
    }
    if (o.isGroup && o.position.x < -2.0 && o.position.z > 0.4 && o.position.z < 0.9 && o.children.length === 5 && o.children.every(c => c.geometry?.type === 'BoxGeometry')) {
      crates.push({ group: o, box: new THREE.Box3().setFromObject(o) });
    }
    if (o.isMesh && o.material === M.woodDark && o.geometry?.type === 'BoxGeometry' && o.geometry.parameters.depth > 3.0) {
      shelfBoxes.push(new THREE.Box3().setFromObject(o));
    }
  });

  assert.ok(westShrine, 'west-shelf shrine group exists');
  shelfBoxes.sort((a, b) => a.min.y - b.min.y);
  const shelf1Top = shelfBoxes[1].max.y;
  const shelf2Bottom = shelfBoxes[2].min.y;
  const shrineBox = new THREE.Box3().setFromObject(westShrine);
  assert.ok(Math.abs(shrineBox.min.y - shelf1Top) < 0.002, `shrine sits flush on shelf 1 top (${shrineBox.min.y.toFixed(4)} vs ${shelf1Top.toFixed(4)})`);
  assert.ok(shrineBox.max.y < shelf2Bottom - 0.05, `shrine roof clears shelf 2 underside (${shrineBox.max.y.toFixed(4)} < ${shelf2Bottom.toFixed(4)})`);
  assert.equal(candles.length, 2, 'two wax candles sit on shrine base');
  for (const c of candles) {
    assert.ok(Math.abs(c.min.y - shelf1Top) < 0.002 && c.max.y < shelf2Bottom - 0.1, 'shrine candles rest on shrine and clear shelf 2');
  }

  assert.equal(crates.length, 4, 'four back-area crates exist');
  const floorCrates = crates.filter(c => c.box.min.y < 0.05);
  const topCrate = crates.find(c => c.box.min.y >= 0.05);
  assert.equal(floorCrates.length, 3, 'three floor crates sit grounded in back corner');
  assert.ok(topCrate, 'one stacked crate rests on base crate');
  const under = floorCrates.reduce((best, c) => (Math.abs(c.box.max.y - topCrate.box.min.y) < 0.005 ? c : best), null);
  assert.ok(under, 'stacked crate bottom touches its base crate top cleanly');
  for (let i = 0; i < floorCrates.length; i++) {
    for (let j = i + 1; j < floorCrates.length; j++) {
      const overlapX = Math.min(floorCrates[i].box.max.x, floorCrates[j].box.max.x) - Math.max(floorCrates[i].box.min.x, floorCrates[j].box.min.x);
      const overlapZ = Math.min(floorCrates[i].box.max.z, floorCrates[j].box.max.z) - Math.max(floorCrates[i].box.min.z, floorCrates[j].box.min.z);
      assert.ok(overlapX <= 0 || overlapZ <= 0, 'floor crates remain disjoint in X/Z');
    }
  }
});

test('stairwell landing shrine offerings, red fire pipes and east mailboxes seat cleanly without floating or intersection', t => {
  const world = makeWorld(t);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  const { room: { x0, x1 }, landing } = StairSpec;
  let shrine = null;
  let mailbox = null;
  const pipeVerts = [];
  const pipeHoriz = [];
  const elbows = [];
  world.root.traverse((o) => {
    if (o.isGroup && Math.abs(o.position.x - (-1.35)) < 1e-4 && Math.abs(o.position.y - landing.y) < 1e-4) shrine = o;
    if (o.isGroup && Math.abs(o.position.z - (-1.85)) < 1e-4 && o.position.x > 1.6) mailbox = o;
    if (o.isMesh && o.material === M.pipeRed) {
      if (o.geometry?.type === 'CylinderGeometry' && o.rotation.x === 0) pipeVerts.push(new THREE.Box3().setFromObject(o));
      if (o.geometry?.type === 'CylinderGeometry' && Math.abs(o.rotation.x) > 1.0) pipeHoriz.push(new THREE.Box3().setFromObject(o));
      if (o.geometry?.type === 'SphereGeometry') elbows.push(o);
    }
  });

  assert.ok(shrine, 'landing shrine exists');
  const body = shrine.children.find(c => c.material === M.shrineRed);
  const ledge = shrine.children.find(c => c.material === M.shrineDark && c.geometry?.parameters?.width > 0.3);
  const corbels = shrine.children.filter(c => c.material === M.shrineDark && c.geometry?.parameters?.width < 0.05);
  const bowl = shrine.children.find(c => c.material === M.brass);
  const oranges = shrine.children.filter(c => c.geometry?.type === 'SphereGeometry');
  const bodyBox = new THREE.Box3().setFromObject(body);
  const ledgeBox = new THREE.Box3().setFromObject(ledge);
  const bowlBox = new THREE.Box3().setFromObject(bowl);
  assert.ok(Math.abs(bodyBox.min.y - landing.y) < 0.002, 'shrine body sits flush on landing slab');
  assert.ok(Math.abs(ledgeBox.max.y - bodyBox.max.y) < 0.002, 'offering ledge sits flush with shrine top instead of hovering');
  assert.equal(corbels.length, 2, 'two side corbels support the overhanging offering ledge');
  for (const corbel of corbels) {
    const cb = new THREE.Box3().setFromObject(corbel);
    assert.ok(cb.max.y >= ledgeBox.min.y - 0.002, 'corbel meets underside of offering ledge');
  }
  assert.ok(Math.abs(bowlBox.min.y - bodyBox.max.y) < 0.002, `brass bowl rests directly on shrine top (${bowlBox.min.y.toFixed(4)} vs ${bodyBox.max.y.toFixed(4)})`);
  assert.equal(oranges.length, 2);
  for (const orange of oranges) {
    const ob = new THREE.Box3().setFromObject(orange);
    assert.ok(Math.abs(ob.min.y - ledgeBox.max.y) < 0.002, `orange sits flush atop offering ledge (${ob.min.y.toFixed(4)} vs ${ledgeBox.max.y.toFixed(4)})`);
  }

  assert.equal(elbows.length, 2, 'both horizontal fire pipes terminate into vertical elbow fittings');
  assert.equal(pipeVerts.length, 2, 'two separate vertical risers descend to floor');
  assert.equal(pipeHoriz.length, 2, 'two horizontal fire pipe branches run along west wall');
  for (const hp of pipeHoriz) {
    assert.ok(hp.min.y > landing.y + 0.95 + 0.15, `horizontal fire pipe (${hp.min.y.toFixed(3)}) clears west landing handrail`);
  }
  assert.ok(pipeVerts[0].max.z < pipeVerts[1].min.z - 0.08 || pipeVerts[1].max.z < pipeVerts[0].min.z - 0.08, 'vertical fire risers are cleanly separated along Z');
  for (const vp of pipeVerts) {
    assert.ok(vp.min.y <= 0.01 && vp.min.x > x0 + 0.01, 'vertical fire riser bottoms at floor inside west wall');
  }

  assert.ok(mailbox, 'east wall mailbox bank exists');
  const mbBox = new THREE.Box3().setFromObject(mailbox);
  assert.ok(Math.abs(mbBox.max.x - x1) < 0.01, `mailbox bank mounts flush against east wall (${mbBox.max.x.toFixed(4)} vs ${x1})`);
  assert.ok(mbBox.min.y >= 1.4, `mailbox bank (${mbBox.min.y.toFixed(4)}) stands at reachable wall height`);
  assert.ok(mbBox.max.y < 3.0, `mailbox bank (${mbBox.max.y.toFixed(4)}) clears upper stair / topLanding soffit`);
});

test('widened entrances, straight-aligned 1F stairwell back door, and Tong Lau under-stair cubby & utility meters sit cleanly', t => {
  const world = makeWorld(t);
  const { door, backDoor } = buildShop(world);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  // Shopfront entrance widened to 1.20m clear width (x=0.72..1.92) with clean gap for player radius.
  const frontCols = world.colliders.filter(c => c.minZ === 5.88 && c.maxZ === 6.12);
  assert.deepEqual(frontCols.map(c => [c.minX, c.maxX]), [[-4, 0.72], [1.92, 4]]);
  assert.ok(1.92 - 0.72 >= 1.15, '1F storefront entrance clear width is >= 1.15m');
  assert.equal(typeof door.setOpen, 'function');

  // 1F back doorway aligned straight onto west lower stair flight (center x=-0.90).
  assert.ok(Math.abs(backDoor.root.position.x - (-0.90)) < 0.05, `backDoor at x=${backDoor.root.position.x.toFixed(2)} aligns with lower stairs`);

  const cubby = world.root.getObjectByName('stairs-understair-cubby');
  const meters = world.root.getObjectByName('stairs-utility-meters');
  assert.ok(cubby, 'named stairs-understair-cubby group exists');
  assert.ok(meters, 'named stairs-utility-meters group exists');

  const cubbyBox = new THREE.Box3().setFromObject(cubby);
  const meterBox = new THREE.Box3().setFromObject(meters);
  for (const [label, b] of [['cubby', cubbyBox], ['meters', meterBox]]) {
    assert.ok(b.min.x >= 0.14 && b.max.x <= StairSpec.room.x1 + 0.01, `${label} stays inside 1F east under-stair bay (x=${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)})`);
    assert.ok(b.min.z >= -3.50 && b.max.z <= -2.32, `${label} clears north bulkhead & east mailboxes (z=${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)})`);
  }
  assert.ok(Math.abs(cubbyBox.min.y) < 0.02, 'under-stair cubby meets floor cleanly');
  assert.ok(meterBox.max.y < 2.96, `utility conduits (${meterBox.max.y.toFixed(2)}) stay strictly beneath upper stair concrete soffit`);
});

test('stairwell upper continuation flight, locked iron gate and floor plaques stay clear of lower headroom, north window and fire pipes', t => {
  const world = makeWorld(t);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  const upperCont = world.root.getObjectByName('stairs-upper-continuation');
  const upperGate = world.root.getObjectByName('stairs-upper-gate');
  const plaques = world.root.getObjectByName('stairs-floor-plaques');
  assert.ok(upperCont && upperGate && plaques, 'upper continuation, iron gate and floor plaques exist');

  const contBox = new THREE.Box3().setFromObject(upperCont);
  assert.ok(contBox.min.z >= StairSpec.room.z0 - 0.02 && contBox.max.z <= -0.95, `upper continuation stays inside stairwell bounds (${contBox.min.z.toFixed(2)}..${contBox.max.z.toFixed(2)})`);
  assert.ok(contBox.min.y >= 3.38, `upper continuation soffit (${contBox.min.y.toFixed(2)}) clears raised west fire pipes and wall lamp`);

  const northLandingSlab = upperCont.children.find(c => c.isMesh && c.geometry?.parameters?.depth === 1.70 && c.position.y > 5.0);
  assert.ok(northLandingSlab, 'upper north landing slab exists');
  const northBox = new THREE.Box3().setFromObject(northLandingSlab);
  assert.ok(northBox.min.y >= 4.90 + 0.20, `upper landing underside (${northBox.min.y.toFixed(2)}) clears north barred window top (4.90m)`);

  const gateBox = new THREE.Box3().setFromObject(upperGate);
  assert.ok(gateBox.min.x <= -1.65 && gateBox.max.x >= -0.15 && gateBox.min.y >= 3.58, 'locked iron gate closes off west upper continuation entrance');
});

test('shop and stairwell perimeter walls use solid 3D wall thickness rather than zero-thickness paper planes', t => {
  const world = makeWorld(t);
  buildShop(world);
  buildStairs(world);
  world.root.updateMatrixWorld(true);

  const shopWest = [];
  const shopEast = [];
  const stairsWest = [];
  const stairsEast = [];
  const stairsNorth = [];
  const sharedNorthSouth = [];

  world.root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const b = new THREE.Box3().setFromObject(o);
    const sz = b.getSize(new THREE.Vector3());
    if (o.material === M.wallPeelGreen && o.geometry.type === 'BoxGeometry' && b.min.x < -3.99 && b.max.y > 3.0 && sz.z > 5.0) {
      shopWest.push(b);
    }
    if (o.material === M.wallPeel && o.geometry.type === 'BoxGeometry' && b.min.x >= 3.99 && b.max.y > 3.0 && sz.z > 5.0) {
      shopEast.push(b);
    }
    if (o.material === M.concreteDark && o.geometry.type === 'BoxGeometry' && b.max.x <= -1.79 && b.max.y > 6.0 && sz.z > 5.0) {
      stairsWest.push(b);
    }
    if (o.material === M.concrete && o.geometry.type === 'BoxGeometry' && b.min.x >= 1.79 && b.max.y > 6.0 && sz.z > 5.0) {
      stairsEast.push(b);
    }
    if (o.material === M.concreteDark && o.geometry.type === 'BoxGeometry' && b.max.z <= -6.59 && b.min.z >= -6.75 && sz.y >= 1.6) {
      stairsNorth.push(b);
    }
    if ((o.material === M.wallPeelGreen || o.material === M.concrete) && o.geometry.type === 'BoxGeometry' && b.min.z >= -1.12 && b.max.z <= -0.99 && sz.y >= 1.0 && sz.x >= 0.9) {
      sharedNorthSouth.push(b);
    }
  });

  for (const [label, arr] of [
    ['shop west', shopWest], ['shop east', shopEast],
    ['stairs west', stairsWest], ['stairs east', stairsEast],
  ]) {
    assert.ok(arr.length >= 1, `${label} wall exists as solid BoxGeometry`);
    for (const b of arr) assert.ok(b.max.x - b.min.x >= 0.11, `${label} wall has >= 11 cm solid thickness`);
  }
  assert.ok(stairsNorth.length >= 1, 'stairs north exterior wall uses solid BoxGeometry quads');
  for (const b of stairsNorth) assert.ok(b.max.z - b.min.z >= 0.11, 'stairs north wall has >= 11 cm solid thickness');
  assert.ok(sharedNorthSouth.length >= 2, 'shared back/south partition walls use non-zero solid BoxGeometry quads');
  for (const b of sharedNorthSouth) assert.ok(b.max.z - b.min.z >= 0.018, 'shared partition quad has >= 1.8 cm thickness');
});
