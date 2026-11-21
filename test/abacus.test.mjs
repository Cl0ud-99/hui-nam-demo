import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildMaterials} from '../src/core/materials.js';
import {T,ART} from '../src/core/textures.js';
import {abacus} from '../src/core/props.js';
for(const key of ART)T.art[key]=new THREE.Texture();buildMaterials();

test('each abacus rod has separate bead decks with clearance from the divider and frame',()=>{
 const a=abacus();a.updateMatrixWorld(true);const beads=a.children.filter(o=>o.geometry?.type==='SphereGeometry'),rods=a.children.filter(o=>o.geometry?.type==='CylinderGeometry');
 assert.equal(beads.length,48);assert.equal(rods.length,8);
 const divider=a.children.find(o=>o.geometry?.parameters.width===.32),bar=new THREE.Box3().setFromObject(divider);
 const back=a.children.filter(o=>o.geometry?.type==='BoxGeometry'&&o.geometry.parameters.width===.34&&o.position.z<0).map(o=>new THREE.Box3().setFromObject(o))[0];
 const front=a.children.filter(o=>o.geometry?.type==='BoxGeometry'&&o.geometry.parameters.width===.34&&o.position.z>0).map(o=>new THREE.Box3().setFromObject(o))[0];
 for(const rod of rods){
  const row=beads.filter(b=>Math.abs(b.position.x-rod.position.x)<1e-8).sort((a,b)=>a.position.z-b.position.z);assert.equal(row.length,6);
  assert.equal(row.filter(b=>b.position.z<bar.min.z).length,4);assert.equal(row.filter(b=>b.position.z>bar.max.z).length,2);
  for(let i=0;i<row.length;i++){const bead=row[i],box=new THREE.Box3().setFromObject(bead);assert.ok(!box.intersectsBox(bar),'beads cannot pass through the solid dividing bar');assert.ok(box.min.z>back.max.z&&box.max.z<front.min.z,'beads stay inside the frame');assert.equal(bead.position.y,rod.position.y,'the rod passes through bead centers');if(i)assert.ok(bead.position.distanceTo(row[i-1].position)>.025,'adjacent beads do not overlap');}
 }
});

test('the enlarged abacus stays on the counter clear of the brass front trim',()=>{
 const a=abacus();a.position.set(.3,1.04,2.95);a.rotation.y=-.15;a.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(a);
 assert.ok(box.min.x> -1.775 && box.max.x<.675);assert.ok(box.min.z>2.37&&box.max.z<3.124);assert.ok(box.min.y>=1.04);assert.ok(box.max.y<1.10);
});
