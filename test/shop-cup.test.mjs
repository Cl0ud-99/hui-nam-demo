import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {M,buildMaterials} from '../src/core/materials.js';
import {T,ART} from '../src/core/textures.js';
import {World} from '../src/world/world.js';
import {buildShop} from '../src/world/shop.js';
for(const key of ART)T.art[key]=new THREE.Texture();buildMaterials();
function scene(t){
 const oldDocument=globalThis.document,oldWindow=globalThis.window,noop=()=>{};
 globalThis.window={innerWidth:800,innerHeight:600};
 globalThis.document={createElement:()=>({getContext:()=>({fillRect:noop,createRadialGradient:()=>({addColorStop:noop}),beginPath:noop,arc:noop,fill:noop})})};
 const world=new World(new THREE.Scene(),{renderer:{}});
 t.after(()=>{world.groundMirror.rt.dispose();world.upperMirror.rt.dispose();if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;});
 buildShop(world);world.root.updateMatrixWorld(true);
 const matches=[];world.root.traverse(o=>{if(o.isMesh&&o.material===M.porcelain&&o.position.x===.58&&o.position.z===2.62)matches.push(o)});
 assert.equal(matches.length,1,'one porcelain cup stays at its existing counter position');
 return {world,cup:matches[0]};
}
function down(target,x=.581,z=2.62){return new THREE.Raycaster(new THREE.Vector3(x,1.3,z),new THREE.Vector3(0,-1,0)).intersectObject(target,true)[0];}

test('looking into the counter cup reaches its recessed floor instead of a sealed top',t=>{
 const{cup}=scene(t);const hit=down(cup);assert.ok(hit);
 assert.ok(hit.point.y>1.04&&hit.point.y<1.055,'the visible floor sits deep below the 1.11m lip');
});

test('the cup retains its counter contact height, porcelain rim and closed underside',t=>{
 const{cup}=scene(t),bounds=new THREE.Box3().setFromObject(cup);
 assert.ok(Math.abs(bounds.min.y-1.04)<1e-6&&Math.abs(bounds.max.y-1.11)<1e-6);
 assert.ok(Math.abs(bounds.getSize(new THREE.Vector3()).x-.07)<1e-6);
 const rim=down(cup,.6125,2.621);assert.ok(rim&&rim.point.y>1.108,'the mouth has a physical raised rim');
 const bottom=new THREE.Raycaster(new THREE.Vector3(.581,1.02,2.62),new THREE.Vector3(0,1,0)).intersectObject(cup)[0];
 assert.ok(bottom&&Math.abs(bottom.point.y-1.04)<1e-6,'the cup remains closed underneath');
 assert.equal(cup.material,M.porcelain);assert.equal(cup.castShadow,true);assert.equal(cup.receiveShadow,true);
});

test('static merging preserves the cup cavity as one bounded mesh without new materials',t=>{
 const{cup}=scene(t),before=down(cup).point.clone();
 assert.ok((cup.geometry.index?.count||cup.geometry.attributes.position.count)/3<=480,'keep the near prop geometry bounded');
 const root=new THREE.Group();root.add(cup);
 const neighbor=new THREE.Mesh(new THREE.BoxGeometry(.01,.01,.01),M.porcelain);neighbor.castShadow=true;neighbor.position.x=3;root.add(neighbor);
 World.prototype.optimizeStatic.call({root});root.updateMatrixWorld(true);const after=down(root);
 assert.equal(root.children.length,1,'the cup shares the existing porcelain batch');
 assert.ok(after&&after.point.distanceTo(before)<2e-6,'scene batching preserves the visible inner floor');
 assert.equal(cup.parent,null,'the static shell stays eligible for the existing material batches');
});
