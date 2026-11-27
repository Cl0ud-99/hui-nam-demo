import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import { M } from '../src/core/materials.js';
import { T } from '../src/core/textures.js';
import { hangFamilyPhotos } from '../src/world/family-photos.js';

const uvs = print => Array.from(print.geometry.getAttribute('uv').array);

test('the family wall uses one atlas and swaps only the reunion print without replacing the mesh', () => {
  const atlas = new THREE.Texture();
  T.art.family_album = atlas;
  M.framePaint = new THREE.MeshStandardMaterial();
  M.woodDark = new THREE.MeshStandardMaterial();
  M.shrineDark = new THREE.MeshStandardMaterial();
  const wall = new THREE.Group();
  const {familyPhoto, setFamilyPhotoChanged} = hangFamilyPhotos(wall, 3.6);
  const frames = wall.children;
  const prints = frames.map(frame => frame.getObjectByName('photo-print'));
  assert.deepEqual(frames.map(frame => frame.name), ['chen-wedding-1961', 'chen-landing-1974', 'chen-reunion-1986']);
  assert.deepEqual(frames.map(frame => frame.children[0].material), [M.framePaint, M.woodDark, M.shrineDark]);
  assert.equal(new Set(prints.map(mesh => mesh.geometry.parameters.width / mesh.geometry.parameters.height)).size, 3);
  assert.equal(familyPhoto, prints[2]);
  assert.ok(familyPhoto.userData.dynamic, 'the mutable print must survive static scene merging');
  for (const print of prints) {
    assert.equal(print.material.map, atlas);
    assert.equal(print.material.emissiveMap, atlas);
  }
  const original = prints.map(uvs);
  const material = familyPhoto.material;
  const surface = familyPhoto.geometry;
  const framePose = frames[2].position.clone();
  setFamilyPhotoChanged(true);
  assert.deepEqual(prints.slice(0, 2).map(uvs), original.slice(0, 2));
  assert.equal(familyPhoto.material, material);
  assert.equal(familyPhoto.geometry, surface);
  assert.deepEqual(frames[2].position.toArray(), framePose.toArray());
  assert.ok(Math.abs(uvs(familyPhoto)[0] - original[2][0] - 520 / 1056) < 1e-6);
  assert.deepEqual(uvs(familyPhoto).filter((_, i) => i % 2), original[2].filter((_, i) => i % 2));
  const version = surface.getAttribute('uv').version;
  setFamilyPhotoChanged(true);
  assert.equal(surface.getAttribute('uv').version, version, 'no repeat UV upload');
  setFamilyPhotoChanged(false);
  assert.deepEqual(prints.map(uvs), original);
});

test('family album SVG omits facial features across all portraits while retaining silhouettes', async () => {
  const svg = await fs.readFile(new URL('../src/art/family-album.svg', import.meta.url), 'utf8');
  assert.match(svg, /width="1056" height="720"/);
  assert.match(svg, /<radialGradient id="face-blur"/);
  for (const id of ['studio-print', 'landing-print', 'reunion-grandmother', 'reunion-others']) {
    assert.ok(svg.includes(`id="${id}"`), `atlas panel ${id} remains defined`);
  }
  assert.equal(svg.includes('fill="#e8e0bd"'), false, 'eyeglasses overlay removed from faceless portrait');
  // Every <circle> in the SVG must belong only to clothing buttons, earrings, cuffs or fabric floral dots (no eye pupils).
  const allowedCircleCx = new Set(['14', '100', '148', '190', '264', '263', '355', '398', '113.5', '161.6', '142', '141']);
  for (const match of svg.matchAll(/<circle\b[^>]*cx="([^"]+)"/g)) {
    assert.ok(allowedCircleCx.has(match[1]), `unexpected circle cx="${match[1]}" (possible pupil dot)`);
  }
});
