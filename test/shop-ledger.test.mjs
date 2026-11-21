import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { M } from '../src/core/materials.js';
import { T } from '../src/core/textures.js';
import { World } from '../src/world/world.js';
import { createShopLedger } from '../src/world/shop-ledger.js';

test('both ledger spreads use one preloaded texture and remain switchable after scene batching', t=>{
  M.woodDark=new THREE.MeshStandardMaterial();T.art.shop_ledger=new THREE.Texture();
  const world=new World(new THREE.Scene(),{renderer:{}});
  t.after(()=>{world.groundMirror.rt.dispose();world.upperMirror.rt.dispose();});
  const book=createShopLedger();world.root.add(book.root);
  const atlas=book.print.material.map,geometry=book.print.geometry;
  assert.equal(book.page,0);assert.equal(book.root.children.length,3);
  assert.ok(book.print.position.y>.02,'the print sits above the page block');
  assert.ok(book.print.userData.dynamic);
  const block=book.root.children[1], positions=book.print.geometry.getAttribute('position');
  book.root.updateMatrixWorld(true);
  for(let i=0;i<positions.count;i++){
    const corner=block.worldToLocal(book.print.localToWorld(new THREE.Vector3().fromBufferAttribute(positions,i)));
    assert.ok(Math.abs(corner.x)<=block.geometry.parameters.width/2+1e-6,'printed corners stay within the page width');
    assert.ok(Math.abs(corner.z)<=block.geometry.parameters.depth/2+1e-6,'printed corners stay within the page depth');
    assert.ok(corner.y>block.geometry.parameters.height/2,'ink stays above the paper without z-fighting');
  }
  world.optimizeStatic();assert.equal(book.print.parent,book.root);
  const first=Array.from(geometry.getAttribute('uv').array);
  book.setPage(1);assert.equal(book.page,1);
  const last=Array.from(geometry.getAttribute('uv').array);
  assert.ok(Math.abs(last[0]-first[0]-.5)<1e-6);
  assert.equal(book.print.material.map,atlas);assert.equal(book.print.material.toneMapped,false);
  assert.equal(book.print.geometry,geometry);
  book.setPage(0);assert.deepEqual(Array.from(geometry.getAttribute('uv').array),first);
});
