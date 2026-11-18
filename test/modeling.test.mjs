import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M, buildMaterials } from '../src/core/materials.js';
import { T } from '../src/core/textures.js';
import { beveledBox } from '../src/core/geometry.js';
import { apothecary, shopCounter } from '../src/core/props.js';
import { PlanarReflector } from '../src/core/reflector.js';
import { buildBathroom } from '../src/world/bathroom.js';
import { buildShop } from '../src/world/shop.js';
import { World } from '../src/world/world.js';

const testTexture = new THREE.Texture();
for (const key of [
  'drawer_labels', 'soft_dot', 'stain', 'mold', 'rust_streak', 'shop_sign', 'neon_fuan',
  'newspaper', 'meridian', 'poster_buddha', 'calendar', 'price_board', 'talisman', 'notice',
]) T.art[key] = testTexture;
buildMaterials();

const closeTo = (actual, expected, epsilon = 1e-4) => assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);

test('player reflection proxy is a single matte layer-two silhouette', () => {
  const world = Object.create(World.prototype); world.root = new THREE.Group();
  const proxy = world.makePlayerProxy(); const meshes = [];
  proxy.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(proxy.userData.mirrorSilhouette, true); assert.equal(proxy.layers.mask, 4);
  assert.equal(meshes.length, 1); assert.ok(meshes.every(m => m.layers.mask === 4));
  assert.equal(meshes[0].material.type, 'ShaderMaterial');
  assert.match(meshes[0].material.fragmentShader, /edgeFade/);
  assert.match(meshes[0].material.fragmentShader, /footFade/);
  assert.equal(meshes[0].material.toneMapped, false);
  assert.equal(meshes[0].geometry.attributes.aShadowHeight.count, meshes[0].geometry.attributes.position.count);
  const playerCamera = new THREE.PerspectiveCamera();
  const mirrorCamera = new THREE.PerspectiveCamera(); mirrorCamera.layers.mask = playerCamera.layers.mask; mirrorCamera.layers.enable(2);
  assert.equal(playerCamera.layers.test(proxy.layers), false);
  assert.equal(mirrorCamera.layers.test(proxy.layers), true);
  assert.equal(proxy.userData.animate, undefined, 'the reflection is static relative to the player');
});

test('beveledBox keeps its requested outer dimensions', () => {
  const hero = beveledBox(0.4, 0.2, 0.06, M.metalGalv, { bevel: 0.01, bevelSegments: 2 });
  hero.geometry.computeBoundingBox();
  const size = hero.geometry.boundingBox.getSize(new THREE.Vector3());
  closeTo(size.x, 0.4); closeTo(size.y, 0.2); closeTo(size.z, 0.06);
  assert.equal(hero.castShadow, true); assert.equal(hero.receiveShadow, true);
  hero.geometry.dispose();
});

test('apothecary pulls keep their local placement and shadow flags in one instance batch', () => {
  const w = 2.5, h = 2.15, d = 0.34, cols = 5, rows = 5;
  const cabinet = apothecary(w, h, d, cols, rows);
  const pulls = cabinet.children.find(child => child.isInstancedMesh && child.geometry.type === 'CylinderGeometry');
  const accents = cabinet.children.find(child => child.isInstancedMesh && child.geometry.type === 'BoxGeometry');
  assert.ok(pulls); assert.equal(pulls.count, cols * rows); assert.equal(pulls.material, M.brass);
  assert.equal(pulls.castShadow, false); assert.equal(pulls.receiveShadow, false);
  assert.ok(accents); assert.equal(accents.count, cols * rows * 5);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  pulls.getMatrixAt(0, matrix); matrix.decompose(position, rotation, scale);
  closeTo(position.x, -w / 2 + w / cols * 0.5);
  closeTo(position.y, h / rows * 0.5 - 0.055);
  closeTo(position.z, d / 2 + 0.035);
  const expected = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  closeTo(Math.abs(rotation.dot(expected)), 1);
  pulls.getMatrixAt(cols * rows - 1, matrix);
  position.setFromMatrixPosition(matrix);
  closeTo(position.x, w / 2 - w / cols * 0.5);
  closeTo(position.y, h - h / rows * 0.5 - 0.055);
  closeTo(position.z, d / 2 + 0.035);
});

test('shop counter keeps its top plane at nominal height', () => {
  const counter = shopCounter(2.35, 0.68, 1.04);
  const top = counter.children.find(child => child.geometry?.type === 'ExtrudeGeometry');
  assert.ok(top); top.geometry.computeBoundingBox();
  const size = top.geometry.boundingBox.getSize(new THREE.Vector3());
  closeTo(size.x, 2.45); closeTo(size.y, 0.1); closeTo(size.z, 0.76);
  closeTo(top.position.y + size.y / 2, 1.04);
});

test('bathroom keeps the tap hotspot and live planar mirror object', (t) => {
  const world = new World(new THREE.Scene(), { renderer: {} });
  const { mirror, ghost, tap, water, setTapOn } = buildBathroom(world);
  t.after(() => { mirror.refl.rt.dispose(); world.groundMirror.rt.dispose(); world.upperMirror.rt.dispose(); });
  const [hotspot] = world.interactables;
  assert.deepEqual(hotspot.mesh.position.toArray(), [2.47, 3.6 + 0.93, 3.05 + 0.3]);
  assert.equal(hotspot.range, 1.9);
  assert.equal(world.colliders.length, 8);
  assert.equal(ghost.visible, false);
  assert.equal(water.parent, tap);
  assert.equal(hotspot.prompt(), '開水喉');
  setTapOn(true);
  assert.equal(water.visible, true);
  assert.equal(hotspot.prompt(), '關水喉');
  assert.ok(mirror.refl instanceof PlanarReflector);
  assert.equal(world.mirrors[0].mesh, mirror.mesh);
  assert.equal(world.mirrors[0].refl, mirror.refl);
  assert.ok(mirror.refl.hide.includes(mirror.mesh));
});

test('shop trim does not change the entry or the back-door collider handoff', (t) => {
  const noop = () => {};
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.window = { innerWidth: 800, innerHeight: 600 };
  globalThis.document = {
    createElement: () => ({ getContext: () => ({
      fillRect: noop, createRadialGradient: () => ({ addColorStop: noop }), beginPath: noop, arc: noop, fill: noop,
    }) }),
  };
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  });
  const world = new World(new THREE.Scene(), { renderer: {} });
  t.after(() => { world.groundMirror.rt.dispose(); world.upperMirror.rt.dispose(); });
  const { door, backDoor } = buildShop(world);
  assert.equal(typeof door.setOpen, 'function');
  const facade = world.colliders.filter(c => c.minZ === 5.88 && c.maxZ === 6.12);
  assert.deepEqual(facade.map(c => [c.minX, c.maxX]), [[-4, 0.75], [1.5, 4]]);
  assert.equal(backDoor.isOpen(), true);
  assert.equal(backDoor.collider.enabled, false);
  backDoor.setOpen(false, true);
  assert.equal(backDoor.collider.enabled, true);
  const radio = world.interactables.find(it => it.prompt() === '開收音機');
  assert.deepEqual(radio.mesh.position.toArray(), [-1.35, 1.16, 2.6]);
});
