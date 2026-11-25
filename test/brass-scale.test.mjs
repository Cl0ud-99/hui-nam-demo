import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildMaterials} from '../src/core/materials.js';
import {T,ART} from '../src/core/textures.js';
import {brassScale} from '../src/core/props.js';
import {World} from '../src/world/world.js';
for(const key of ART)T.art[key]=new THREE.Texture();buildMaterials();

test('all six scale suspension wires meet the beam and the pan top without floating ends',()=>{
 const scale=brassScale();scale.updateMatrixWorld(true);
 assert.equal(scale.children.length,11,'keep the original part count');
 const wires=scale.children.filter(o=>o.geometry?.parameters.radiusTop===.0015);
 assert.equal(wires.length,6);const counts=new Map([[-1,0],[1,0]]);
 for(const wire of wires){
  const h=wire.geometry.parameters.height;
  const upper=wire.localToWorld(new THREE.Vector3(0,h/2,0));
  const lower=wire.localToWorld(new THREE.Vector3(0,-h/2,0));
  const side=upper.x<0?-1:1;counts.set(side,counts.get(side)+1);
  assert.ok(upper.distanceTo(new THREE.Vector3(side*.16,.3,0))<1e-6,'the upper wire endpoint must meet the beam');
  assert.ok(Math.abs(lower.y-.174)<1e-6,'the lower endpoint meets the pan top surface');
  assert.ok(Math.abs(Math.hypot(lower.x-side*.16,lower.z)-.04)<1e-6,'three lower anchors remain spaced around each pan');
 }
 assert.deepEqual([...counts.values()],[3,3]);
});

test('the connected scale stays on the counter and keeps its bounds and triangles after static merging',()=>{
 const root=new THREE.Group(),scale=brassScale();scale.position.set(-.2,1.04,2.7);root.add(scale);root.updateMatrixWorld(true);
 const before=new THREE.Box3().setFromObject(root);
 assert.ok(before.min.x>-1.775&&before.max.x<.675&&before.min.z>2.37&&before.max.z<3.124);
 const collect=()=>{const meshes=[];root.traverse(o=>{if(o.isMesh)meshes.push(o)});return meshes};
 const triangles=meshes=>meshes.reduce((n,o)=>n+(o.geometry.index?.count||o.geometry.attributes.position.count)/3,0);
 const prior=collect(),count=triangles(prior),materials=new Set(prior.map(o=>o.material));
 World.prototype.optimizeStatic.call({root});const merged=collect(),after=new THREE.Box3().setFromObject(root);
 assert.equal(merged.length,3,'keep the base plus shadowed and unshadowed brass batches');
 assert.equal(triangles(merged),count);assert.deepEqual(new Set(merged.map(o=>o.material)),materials);
 for(const end of ['min','max'])assert.ok(before[end].distanceTo(after[end])<2e-6,'batching must preserve the world-space shape');
});
