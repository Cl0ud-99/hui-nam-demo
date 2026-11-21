import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { wallFan } from '../src/core/props.js';
for(const key of ART)T.art[key]=new THREE.Texture();buildMaterials();

test('three broad fan blades stay behind the guard and within its rim',()=>{
 const fan=wallFan(),rotor=fan.getObjectByName('fan-blades')||fan.children.find(o=>o.isGroup&&o.children.length===3);assert.ok(rotor,'the actual moving rotor exists');
 assert.equal(rotor.children.length,3);fan.updateMatrixWorld(true);
 for(const blade of rotor.children){
  const size=new THREE.Box3().setFromObject(blade).getSize(new THREE.Vector3());assert.ok(size.x*size.y>.002,'each blade shows a real face, not an edge-on strip');
  const points=blade.geometry.attributes.position;
  for(let i=0;i<points.count;i++){const p=fan.worldToLocal(blade.localToWorld(new THREE.Vector3().fromBufferAttribute(points,i)));assert.ok(Math.hypot(p.x,p.y)<.155);assert.ok(p.z>-.23&&p.z<-.16);}
 }
});

test('fan guard spokes run radially from hub to rim and rotor time uses dt',()=>{
 const fan=wallFan(),rotor=fan.getObjectByName('fan-blades'),spokes=fan.getObjectByName('fan-guard-spokes');assert.ok(spokes?.isInstancedMesh);
 for(let i=0;i<spokes.count;i++){const m=new THREE.Matrix4();spokes.getMatrixAt(i,m);const a=new THREE.Vector3(0,-.08,0).applyMatrix4(m),b=new THREE.Vector3(0,.08,0).applyMatrix4(m);assert.ok(Math.hypot(a.x,a.y)<1e-6);assert.ok(Math.abs(Math.hypot(b.x,b.y)-.16)<1e-6);}
 fan.userData.animate(100,.1);const angle=rotor.rotation.z;fan.userData.animate(200,0);assert.equal(rotor.rotation.z,angle);fan.userData.animate(300,1/60);assert.ok(Math.abs(rotor.rotation.z-angle-5.2/60)<1e-8);
});
