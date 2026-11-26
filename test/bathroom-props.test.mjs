import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { buildBathroom } from '../src/world/bathroom.js';
import { World } from '../src/world/world.js';

for (const key of ART) T.art[key] = new THREE.Texture();
buildMaterials();

function makeBath(t) {
  const oldDoc = globalThis.document;
  const oldWin = globalThis.window;
  const noop = () => {};
  globalThis.window = { innerWidth: 800, innerHeight: 600 };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        fillRect: noop,
        createRadialGradient: () => ({ addColorStop: noop }),
        beginPath: noop,
        arc: noop,
        fill: noop,
      }),
    }),
  };
  const world = new World(new THREE.Scene(), { renderer: {} });
  t.after(() => {
    world.groundMirror.rt.dispose();
    world.upperMirror.rt.dispose();
    if (oldDoc === undefined) delete globalThis.document; else globalThis.document = oldDoc;
    if (oldWin === undefined) delete globalThis.window; else globalThis.window = oldWin;
  });
  const bath = buildBathroom(world);
  t.after(() => bath.mirror.refl.rt.dispose());
  world.root.updateMatrixWorld(true);
  return { world, bath };
}

test('toilet seat elongates along the oval rim and opens into a recessed porcelain bowl without bridge clipping', t => {
  const { world } = makeBath(t);
  let toilet = null;
  world.root.traverse((o) => {
    if (o.isGroup && Math.abs(o.position.x - 3.55) < 1e-4 && Math.abs(o.position.z - 4.85) < 1e-4) {
      toilet = o;
    }
  });
  assert.ok(toilet, 'toilet group stays at its corner placement');

  const meshes = toilet.children.filter(c => c.isMesh);
  const bowl = meshes.find(m => m.geometry.type === 'LatheGeometry');
  const seat = meshes.find(m => m.geometry.type === 'TorusGeometry');
  const lid = meshes.find(m => m.geometry.type === 'CylinderGeometry' && m.rotation.x < -1);
  assert.ok(bowl, 'bowl+rim uses one recessed lathe cavity');
  assert.ok(seat, 'toilet seat torus exists');
  assert.ok(lid, 'standing toilet lid exists');

  const bowlBox = new THREE.Box3().setFromObject(bowl);
  const seatBox = new THREE.Box3().setFromObject(seat);
  const bowlSize = bowlBox.getSize(new THREE.Vector3());
  const seatSize = seatBox.getSize(new THREE.Vector3());

  // Toilet local +Z points along world -X; verify seat matches elongated rim length rather than inflating vertically.
  assert.ok(seatSize.x >= bowlSize.x - 0.015, `seat length (${seatSize.x.toFixed(4)}) must track rim length (${bowlSize.x.toFixed(4)})`);
  assert.ok(seatSize.y < 0.06, `seat vertical thickness (${seatSize.y.toFixed(4)}) must stay compact`);
  assert.ok(Math.abs(bowlBox.max.y - 4.026) < 0.002, 'rim height remains aligned at 3.6 + 0.426m');

  // Downward ray inside the seat opening must reach the deep inner bowl well (> 14cm below rim), not a flat plug.
  const centerHit = new THREE.Raycaster(new THREE.Vector3(3.38, 4.4, 4.85), new THREE.Vector3(0, -1, 0)).intersectObject(toilet, true)[0];
  assert.ok(centerHit, 'downward ray inside seat ring hits inner porcelain bowl');
  assert.ok(centerHit.point.y < 3.6 + 0.285 && centerHit.point.y >= 3.6 + 0.26, `bowl well sits at ~0.264m above floor, got ${(centerHit.point.y - 3.6).toFixed(4)}`);

  // No mesh other than cistern/lid/hinge may stand above the rim inside the open lid sweep.
  const cistern = meshes.find(m => m.geometry.type === 'BoxGeometry' && Math.abs(m.position.y - 0.725) < 0.01);
  const bridge = meshes.find(m => m.geometry.type === 'BoxGeometry' && m !== cistern && m.position.y < 0.5);
  assert.ok(bridge, 'rear bridge connects pan and cistern below rim height');
  const bridgeBox = new THREE.Box3().setFromObject(bridge);
  const lidBox = new THREE.Box3().setFromObject(lid);
  const cisternBox = new THREE.Box3().setFromObject(cistern);
  assert.ok(bridgeBox.max.y <= bowlBox.max.y + 1e-4, 'rear bridge stays at or below bowl rim so it never pierces lid');
  assert.ok(lidBox.min.x > cisternBox.max.x + 0.005 || lidBox.max.x < cisternBox.min.x - 0.005, 'open lid stays clear in front of cistern');
});

test('bathroom red bucket has a solid base, inner wall and survives static batching', t => {
  const { world } = makeBath(t);
  const bucket = [];
  world.root.traverse((o) => {
    if (o.isMesh && o.material === M.plasticRed) bucket.push(o);
  });
  assert.equal(bucket.length, 1, 'one red plastic bucket exists at corner floor');
  const bk = bucket[0];
  const box = new THREE.Box3().setFromObject(bk);
  assert.ok(Math.abs(box.min.y - 3.616) < 0.002, 'bucket rests directly on bathroom tile surface (y0 + 0.016)');
  assert.ok(Math.abs(box.max.y - (3.616 + 0.304)) < 0.005, 'bucket keeps ~0.30m height above tile surface');

  const down = new THREE.Raycaster(new THREE.Vector3(2.0, 4.3, 3.55), new THREE.Vector3(0, -1, 0)).intersectObject(bk, false)[0];
  assert.ok(down, 'looking into the bucket hits an opaque solid interior floor');
  assert.ok(down.point.y > 3.625 && down.point.y < 3.64, `bucket inner floor sits cleanly above tiles, got ${down.point.y.toFixed(4)}`);

  const up = new THREE.Raycaster(new THREE.Vector3(2.0, 3.4, 3.55), new THREE.Vector3(0, 1, 0)).intersectObject(bk, false)[0];
  assert.ok(up && Math.abs(up.point.y - 3.616) < 0.002, 'bucket underside is closed on the tile plane');

  world.optimizeStatic();
  world.root.updateMatrixWorld(true);
  const after = new THREE.Raycaster(new THREE.Vector3(2.0, 4.3, 3.55), new THREE.Vector3(0, -1, 0)).intersectObject(world.root, true)[0];
  assert.ok(after && after.object.material === M.plasticRed && after.point.y > 3.625, 'bucket floor survives static batching cleanly above the tile plane');
});

test('bathroom shower has a wall mixer, stepped rose without frozen icicles, and an exposed floor drain', t => {
  const { world } = makeBath(t);
  const shower = world.root.getObjectByName('bath-shower');
  assert.ok(shower, 'named bath-shower group exists');
  assert.equal(shower.children.some(c => c.material === M.glass), false, 'frozen glass spikes under showerhead are removed');
  assert.ok(shower.children.some(c => c.geometry?.type === 'LatheGeometry' && c.material === M.metalGalv), 'shower uses a stepped lathe spray rose');
  assert.equal(shower.children.filter(c => c.material === M.chrome).length, 2, 'twin mixer knobs sit on the shower riser block');

  // Verify the floor drain plate sits proud above the 3.616m tile surface at (2.1, 4.9).
  const drainHit = new THREE.Raycaster(new THREE.Vector3(2.1, 4.2, 4.9), new THREE.Vector3(0, -1, 0)).intersectObject(world.root, true)[0];
  assert.ok(drainHit && drainHit.point.y > 3.619, `floor drain sits visible above 3.616m tiles, got ${drainHit?.point?.y}`);
  assert.ok(drainHit.object.material === M.metalRust || drainHit.object.material === M.blackMetal, 'drain grate/plate intercepts downward ray first');
});

test('mirror frame clears basin rim and water heater mounts flush on east wall', t => {
  const { world, bath } = makeBath(t);
  let basin = null;
  world.root.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'LatheGeometry' && Math.abs(o.scale.x - 1.18) < 1e-4) basin = o;
  });
  assert.ok(basin, 'lavatory basin exists');
  const basinBox = new THREE.Box3().setFromObject(basin);
  const mirrorBox = new THREE.Box3().setFromObject(bath.mirror.group);
  assert.ok(mirrorBox.min.y > basinBox.max.y + 0.01, `mirror assembly clears sink rim (${mirrorBox.min.y.toFixed(3)} vs ${basinBox.max.y.toFixed(3)})`);

  const indicator = world.root.getObjectByName('water-heater-indicator');
  assert.ok(indicator?.parent, 'water heater assembly exists');
  const wh = indicator.parent;
  const whBox = new THREE.Box3().setFromObject(wh);
  assert.ok(whBox.max.x <= 4.0 - 0.004, `water heater backplate does not sink deep into east wall (max.x=${whBox.max.x.toFixed(4)})`);
  const pipes = wh.children.filter(c => c.geometry?.type === 'CylinderGeometry' && c.geometry.parameters.height > 1.2);
  assert.equal(pipes.length, 2, 'two copper supply pipes descend from tank');
  for (const pipe of pipes) {
    const pb = new THREE.Box3().setFromObject(pipe);
    assert.ok(pb.min.y <= 3.617, `heater pipe reaches floor tiles (min.y=${pb.min.y.toFixed(4)})`);
  }
  const clips = wh.children.filter(c => c.geometry?.type === 'BoxGeometry' && c.material === M.metalRust);
  assert.equal(clips.length, 2, 'two pipe wall clips exist');
  for (const clip of clips) {
    const cb = new THREE.Box3().setFromObject(clip);
    assert.ok(cb.max.x >= 3.988, `pipe clip reaches east wall behind pipe (max.x=${cb.max.x.toFixed(4)})`);
  }
});
