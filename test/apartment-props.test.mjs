import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { buildApartment } from '../src/world/apartment.js';
import { World } from '../src/world/world.js';

for (const key of ART) T.art[key] = new THREE.Texture();
buildMaterials();

function makeApt(t) {
  const oldDoc = globalThis.document;
  const oldWin = globalThis.window;
  const ctxStub = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    },
    { get: (target, k) => (k in target ? target[k] : () => {}) },
  );
  globalThis.window = { innerWidth: 800, innerHeight: 600 };
  globalThis.document = { createElement: () => ({ getContext: () => ctxStub }) };
  const world = new World(new THREE.Scene(), { renderer: {} });
  t.after(() => {
    world.groundMirror.rt.dispose();
    world.upperMirror.rt.dispose();
    if (oldDoc === undefined) delete globalThis.document; else globalThis.document = oldDoc;
    if (oldWin === undefined) delete globalThis.window; else globalThis.window = oldWin;
  });
  const apt = buildApartment(world);
  world.root.updateMatrixWorld(true);
  return { world, apt };
}

test('altar offerings, books and newspapers sit cleanly on the altar without overlapping', t => {
  const { world } = makeApt(t);
  let altar = null;
  world.root.traverse((o) => {
    if (o.isGroup && Math.abs(o.position.x - (-3.58)) < 1e-4 && Math.abs(o.position.z - 0.12) < 1e-4) {
      altar = o;
    }
  });
  assert.ok(altar, 'altar group stays at west living room wall');

  // Measure tabletop in altar-local coordinates (x in [-0.975, 0.975], z in [-0.31, 0.31], yTop = 0.83).
  const toLocalBox = (obj) => {
    const b = new THREE.Box3();
    obj.updateMatrixWorld(true);
    const wb = new THREE.Box3().setFromObject(obj);
    const pts = [
      new THREE.Vector3(wb.min.x, wb.min.y, wb.min.z),
      new THREE.Vector3(wb.max.x, wb.max.y, wb.max.z),
    ];
    for (const p of pts) b.expandByPoint(altar.worldToLocal(p));
    return b;
  };

  // Book stacks + newspapers + clock + loose oranges must all fit strictly inside front ledge z <= 0.315 and not overlap.
  const books = altar.children.filter(c => c.isGroup && Math.abs(c.position.y - 0.83) < 1e-4 && c.children.length >= 3 && c.children.every(m => m.geometry?.type === 'BoxGeometry'));
  const papers = altar.children.find(c => c.isGroup && Math.abs(c.position.y - 0.83) < 1e-4 && c.children.length >= 5 && c.children.every(m => m.geometry?.type === 'PlaneGeometry'));
  assert.equal(books.length, 2, 'left 3-book stack and right 5-book stack exist on altar top');
  assert.ok(papers, 'newspapers stack exists on altar top');

  const box3 = toLocalBox(books[0]);
  const box5 = toLocalBox(books[1]);
  const paperBox = toLocalBox(papers);
  for (const [label, b] of [['stack3', box3], ['stack5', box5], ['papers', paperBox]]) {
    assert.ok(b.max.z <= 0.315 && b.min.z >= -0.315, `${label} z [${b.min.z.toFixed(3)}, ${b.max.z.toFixed(3)}] stays inside altar ledge`);
    assert.ok(b.min.y >= 0.828, `${label} rests cleanly on 0.83 altar surface`);
  }
  const paperXClear = box5.min.x > paperBox.max.x + 0.02 || paperBox.min.x > box5.max.x + 0.02;
  assert.ok(paperXClear, 'right book stack and newspapers no longer occupy the same footprint');

  // Plate oranges must all stay inside the porcelain plate disk around (-0.54, 0.16) radius 0.12.
  const plateOranges = altar.children.filter(c => c.isMesh && c.geometry?.type === 'SphereGeometry' && c.position.x < -0.3);
  assert.equal(plateOranges.length, 4, 'four offerings form a stacked pyramid on the plate');
  for (const o of plateOranges) {
    const r = Math.hypot(o.position.x - (-0.54), o.position.z - 0.16);
    assert.ok(r + 0.036 <= 0.12, `orange at (${o.position.x.toFixed(3)}, ${o.position.z.toFixed(3)}) must fit inside 0.12m plate (dist+r=${(r + 0.036).toFixed(4)})`);
  }

  // Hollow porcelain cups sit flush on altar (0.83 -> world 4.43) and coffee table (y0 + 0.385 -> world 3.985).
  const altarCup = altar.children.find(c => c.isMesh && c.geometry?.type === 'LatheGeometry' && c.material === M.porcelain);
  assert.ok(altarCup, 'altar uses recessed porcelainCup rather than sunken solid cylinder');
  const altarCupBox = new THREE.Box3().setFromObject(altarCup);
  assert.ok(Math.abs(altarCupBox.min.y - 4.43) < 0.002, 'altar cup base rests flush at 4.43m');
  const altarCupCenter = altarCupBox.getCenter(new THREE.Vector3());
  const altarCupDown = new THREE.Raycaster(new THREE.Vector3(altarCupCenter.x, 4.7, altarCupCenter.z), new THREE.Vector3(0, -1, 0)).intersectObject(altarCup, false)[0];
  assert.ok(altarCupDown && altarCupDown.point.y < 4.455, 'altar cup opens into its recessed inner floor');

  let coffeeCup = null;
  world.root.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'LatheGeometry' && o.material === M.porcelain && Math.abs(o.position.x - 1.1) < 1e-4) coffeeCup = o;
  });
  assert.ok(coffeeCup, 'coffee table uses recessed porcelainCup');
  const coffeeCupBox = new THREE.Box3().setFromObject(coffeeCup);
  assert.ok(Math.abs(coffeeCupBox.min.y - 3.985) < 0.002, 'coffee table cup rests flush on tabletop at 3.985m');
  const coffeeCupDown = new THREE.Raycaster(new THREE.Vector3(1.1, 4.3, 1.45), new THREE.Vector3(0, -1, 0)).intersectObject(coffeeCup, false)[0];
  assert.ok(coffeeCupDown && coffeeCupDown.point.y < 4.01, 'coffee cup opens into its recessed inner floor');
});

test('kitchenette kettle rests centered on the stove burner ring with connected spout and handle', t => {
  const { world } = makeApt(t);
  let kettleG = null;
  world.root.traverse((o) => {
    if (o.isGroup && o.children.length === 4 && Math.abs(o.position.x - (-0.37)) < 1e-4 && Math.abs(o.position.y - 0.955) < 1e-4) {
      kettleG = o;
    }
  });
  assert.ok(kettleG, 'kettle group aligns centered on left stove burner at x=-0.37');
  const spout = kettleG.children.find(c => c.geometry?.type === 'CylinderGeometry' && c.rotation.x > 0.5);
  const body = kettleG.children.find(c => c.geometry?.type === 'SphereGeometry');
  assert.ok(spout && body, 'kettle body and angled spout exist inside kettle group');
  assert.equal(spout.material, M.metalGalv);
  assert.ok(Math.abs(spout.position.x) < 0.01 && spout.position.z < 0.11, 'spout remains attached cleanly to kettle body');
});

test('bedroom nightstand props stay grounded within the tabletop and clear each other', t => {
  const { world } = makeApt(t);
  const items = { night: null, lamp: null, photo: null, books: null };
  world.root.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'BoxGeometry' && Math.abs(o.position.x - (-2.25)) < 1e-4 && Math.abs(o.position.z - 4.3) < 1e-4) items.night = o;
    if (o.isGroup && Math.abs(o.position.x - (-2.34)) < 1e-4 && Math.abs(o.position.z - 4.21) < 1e-4) items.lamp = o;
    if (o.isGroup && Math.abs(o.position.x - (-2.13)) < 1e-4 && Math.abs(o.position.z - 4.2) < 1e-4) items.photo = o;
    if (o.isGroup && Math.abs(o.position.x - (-2.18)) < 1e-4 && Math.abs(o.position.z - 4.4) < 1e-4) items.books = o;
  });
  assert.ok(items.night && items.lamp && items.photo && items.books, 'nightstand and its three props exist');
  const topBox = new THREE.Box3().setFromObject(items.night);
  const lampBox = new THREE.Box3().setFromObject(items.lamp);
  const photoBox = new THREE.Box3().setFromObject(items.photo);
  const booksBox = new THREE.Box3().setFromObject(items.books);
  assert.ok(items.lamp.children.some(c => c.material === M.bulb), 'bedside lamp houses an emissive bulb');
  for (const [label, b] of [['lamp', lampBox], ['photo', photoBox], ['books', booksBox]]) {
    assert.ok(Math.abs(b.min.y - topBox.max.y) < 0.003, `${label} rests cleanly on nightstand top (${b.min.y.toFixed(4)} vs ${topBox.max.y.toFixed(4)})`);
    assert.ok(b.min.x >= topBox.min.x - 0.008 && b.max.x <= topBox.max.x + 0.008, `${label} stays within nightstand X bounds`);
    assert.ok(b.min.z >= topBox.min.z - 0.008 && b.max.z <= topBox.max.z + 0.008, `${label} stays within nightstand Z bounds`);
  }
  assert.ok(photoBox.min.x > lampBox.max.x + 0.005, 'framed photo clears bedside shade without clipping');
  assert.ok(booksBox.min.z > photoBox.max.z + 0.02, 'book stack stays in front of photo frame');
});

test('living room red banner, altar talisman, wall corners and TV calendar avoid floating or clipping', t => {
  const { world } = makeApt(t);
  const byTex = {};
  let backCloth = null;
  let tvBox = null;
  world.root.traverse((o) => {
    if (o.isGroup && o.children.length > 10 && o.children.some(c => c.material?.emissiveMap)) {
      const b = new THREE.Box3().setFromObject(o);
      if (Math.abs(o.position.x - (-3.7)) < 0.05 && Math.abs(o.position.z - 2.55) < 0.05) tvBox = b;
    }
    if (!o.isMesh) return;
    if (o.material === M.fabricRed && o.geometry?.type === 'PlaneGeometry' && Math.abs(o.position.x - (-3.986)) < 1e-4) {
      backCloth = new THREE.Box3().setFromObject(o);
    }
    const map = o.material?.map;
    if (!map) return;
    for (const k of ['banner_red', 'talisman', 'calendar']) {
      if (map === T.art[k]) {
        byTex[k] ||= [];
        byTex[k].push({ obj: o, box: new THREE.Box3().setFromObject(o) });
      }
    }
  });
  assert.ok(byTex.banner_red?.length === 1, 'one red vertical banner exists');
  const bannerBox = byTex.banner_red[0].box;
  assert.ok(bannerBox.min.z >= -1.0 && bannerBox.max.z <= -0.92, `red banner sits flush on north wall instead of floating (z=${bannerBox.min.z.toFixed(3)}..${bannerBox.max.z.toFixed(3)})`);
  assert.ok(bannerBox.min.x > -3.20, 'red banner clears altar table right edge');

  assert.ok(byTex.talisman?.length === 1, 'altar talisman exists');
  const talBox = byTex.talisman[0].box;
  assert.ok(talBox.min.y >= 3.6 + 1.35 + 0.05, `talisman sits cleanly above shrine roof (min.y=${talBox.min.y.toFixed(3)})`);

  assert.ok(backCloth && backCloth.min.z >= -0.99, `altar backCloth clears north corner (min.z=${backCloth?.min?.z?.toFixed(3)})`);
  for (const c of byTex.calendar) {
    assert.ok(c.box.min.z >= -0.99, `calendar keeps inside north corner (min.z=${c.box.min.z.toFixed(3)})`);
  }
  const tvCal = byTex.calendar.find(c => c.box.max.z > 2.4);
  assert.ok(tvCal && tvBox, 'TV and TV-wall calendar exist');
  const tvCaseTopY = 3.6 + 0.55 + 0.355;
  assert.ok(tvCal.box.min.y > tvCaseTopY + 0.3, `TV wall calendar clears TV case top (cal=${tvCal.box.min.y.toFixed(3)}, tvCase=${tvCaseTopY.toFixed(3)})`);
  assert.ok(tvCal.box.max.z >= 2.85, 'TV wall calendar shifts clear past TV aerial base');
  assert.ok(tvCal.box.max.y < 3.6 + 1.69, 'TV wall calendar stays cleanly below notice above');
});

test('kitchenette hanging utensils connect to a wall-mounted horizontal rail', t => {
  const { world } = makeApt(t);
  let kt = null;
  world.root.traverse((o) => {
    if (o.isGroup && Math.abs(o.position.x - 3.7) < 1e-4 && Math.abs(o.position.z - (-0.35)) < 1e-4) {
      kt = o;
    }
  });
  assert.ok(kt, 'kitchenette group exists on east wall');

  const rail = kt.children.find(c => c.material === M.metalDark && c.geometry?.type === 'BoxGeometry' && c.geometry.parameters.width > 0.5 && Math.abs(c.position.y - 1.35) < 1e-4);
  const standoffs = kt.children.filter(c => c.material === M.metalDark && c.geometry?.type === 'BoxGeometry' && c.geometry.parameters.depth > 0.05 && Math.abs(c.position.y - 1.35) < 1e-4);
  const rods = kt.children.filter(c => c.material === M.metalDark && c.geometry?.type === 'CylinderGeometry' && Math.abs(c.geometry.parameters.height - 0.3) < 1e-4);
  assert.ok(rail, 'horizontal utensil rail exists');
  assert.equal(standoffs.length, 2, 'two wall brackets anchor the utensil rail to the east wall');
  assert.equal(rods.length, 4, 'four utensil rods hang from the rail');

  const railBox = new THREE.Box3().setFromObject(rail);
  for (const standoff of standoffs) {
    const sb = new THREE.Box3().setFromObject(standoff);
    assert.ok(sb.max.x >= 3.99, `rail bracket anchors into east wall (${sb.max.x.toFixed(4)})`);
  }
  for (const rod of rods) {
    const rb = new THREE.Box3().setFromObject(rod);
    assert.ok(rb.max.y >= railBox.min.y - 0.002 && rb.min.z >= railBox.min.z && rb.max.z <= railBox.max.z, 'utensil rod connects into horizontal rail');
  }
});

test('all three upstairs doors (entry, bedDoor, bathDoor) open inward cleanly without obstructing stairwell, living room or mirror sightline', t => {
  const { world, apt } = makeApt(t);
  for (const door of [apt.entry, apt.bedDoor, apt.bathDoor]) {
    door.setOpen(true, true);
  }
  for (let i = 0; i < 120; i++) {
    for (const animate of world.animators) animate(i / 60, 1 / 60);
  }
  world.root.updateMatrixWorld(true);

  const entryPos = apt.entry.panel.getWorldPosition(new THREE.Vector3());
  assert.ok(entryPos.z > apt.entry.root.position.z + 0.35, `entry swings inward (+Z) into apartment (${entryPos.z.toFixed(3)} vs ${apt.entry.root.position.z})`);

  const bedPos = apt.bedDoor.panel.getWorldPosition(new THREE.Vector3());
  assert.ok(bedPos.z > apt.bedDoor.root.position.z + 0.35, `bedDoor swings inward (+Z) into bedroom (${bedPos.z.toFixed(3)} vs ${apt.bedDoor.root.position.z})`);

  const bathPos = apt.bathDoor.panel.getWorldPosition(new THREE.Vector3());
  const bathBox = new THREE.Box3().setFromObject(apt.bathDoor.panel);
  assert.ok(bathPos.x > apt.bathDoor.root.position.x + 0.35, `bathDoor swings inward (+X) into bathroom (${bathPos.x.toFixed(3)} vs ${apt.bathDoor.root.position.x})`);
  assert.ok(bathPos.z >= 4.65 && bathBox.max.x < 2.80, `opened bathDoor (${bathPos.z.toFixed(3)}, max.x=${bathBox.max.x.toFixed(3)}) clears sink/mirror sightline and toilet`);
});

test('apartment exterior walls have solid 3D thickness and bedroom windows carry translucent wet glass and interior sills', t => {
  const { world } = makeApt(t);

  const westBoxes = [];
  const northBoxes = [];
  const southBoxes = [];
  const wetGlassPanes = [];
  let bedBox = null;

  world.root.traverse((o) => {
    if (o.isGroup && Math.abs(o.position.x - (-3.15)) < 1e-4 && Math.abs(o.position.z - 4.85) < 1e-4) {
      bedBox = new THREE.Box3().setFromObject(o);
    }
    if (!o.isMesh || !o.geometry) return;
    if (o.name === 'apt-window-glass') wetGlassPanes.push(o);
    const b = new THREE.Box3().setFromObject(o);
    const sz = b.getSize(new THREE.Vector3());

    if (o.material === M.wallPeel && o.geometry.type === 'BoxGeometry' && b.max.x <= -3.99 && sz.z > 6.5) {
      westBoxes.push(b);
    }
    if (o.material === M.wallPeelWarm && o.geometry.type === 'BoxGeometry' && b.min.z >= -1.14 && b.max.z <= -0.99 && sz.y >= 0.6 && sz.x >= 0.9) {
      northBoxes.push(b);
    }
    if (o.material === M.wallPeelWarm && o.geometry.type === 'BoxGeometry' && b.min.z >= 5.87 && b.max.z <= 6.02 && sz.y >= 0.6 && sz.x >= 0.8) {
      southBoxes.push(b);
    }
  });

  assert.ok(westBoxes.length >= 1, 'apartment west wall uses solid BoxGeometry');
  for (const b of westBoxes) assert.ok(b.max.x - b.min.x >= 0.11, 'apartment west wall has >= 11 cm thickness');
  assert.ok(northBoxes.length >= 2, 'apartment north wall uses solid BoxGeometry segments');
  for (const b of northBoxes) assert.ok(b.max.z - b.min.z >= 0.055, 'apartment north wall segment has >= 5.5 cm thickness');
  assert.ok(southBoxes.length >= 2, 'apartment south window wall uses solid BoxGeometry segments');
  for (const b of southBoxes) {
    assert.ok(b.max.z - b.min.z >= 0.10, `apartment south wall has >= 10 cm thickness (${(b.max.z - b.min.z).toFixed(3)})`);
    assert.ok(bedBox && b.min.z > bedBox.max.z, `thickened south wall (${b.min.z.toFixed(3)}) stays south of bed (${bedBox?.max?.z?.toFixed(3)})`);
  }

  assert.ok(wetGlassPanes.length >= 2, 'both bedroom windows carry translucent wet glass panes');
  for (const pane of wetGlassPanes) {
    assert.equal(pane.material.transparent, true, 'window glass stays transparent');
    assert.ok(pane.material.opacity <= 0.15, `window glass opacity (${pane.material.opacity}) keeps alley visible`);
    assert.equal(pane.material.depthWrite, false, 'window glass disables depthWrite');
  }
});
