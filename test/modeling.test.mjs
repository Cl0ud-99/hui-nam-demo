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
import { makeDoor } from '../src/world/fixtures.js';
const tex=new THREE.Texture();
for(const k of ['shop_ledger','drawer_labels','soft_dot','stain','mold','rust_streak','shop_sign','neon_fuan','newspaper','meridian','poster_buddha','calendar','price_board','talisman','notice'])T.art[k]=tex;
buildMaterials();const close=(a,b,e=1e-4)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
test('mirror player proxy is empty and stays absent after player updates',()=>{const w=Object.create(World.prototype);w.root=new THREE.Group();const p=w.makePlayerProxy();let n=0;p.traverse(o=>{if(o.isMesh)n++});assert.equal(p.userData.mirrorPersonHidden,true);assert.equal(p.visible,false);assert.equal(n,0);w.updatePlayerProxy({pos:new THREE.Vector3(2,3.6,4),yaw:1});assert.equal(p.visible,false);assert.equal(p.children.length,0);const main=new THREE.PerspectiveCamera(),reflect=new THREE.PerspectiveCamera();reflect.layers.mask=main.layers.mask;reflect.layers.enable(2);assert.equal(main.layers.test(p.layers),false);assert.equal(reflect.layers.test(p.layers),true)});
test('beveledBox keeps outer dimensions',()=>{const o=beveledBox(.4,.2,.06,M.metalGalv,{bevel:.01,bevelSegments:2});o.geometry.computeBoundingBox();const s=o.geometry.boundingBox.getSize(new THREE.Vector3());close(s.x,.4);close(s.y,.2);close(s.z,.06);assert.equal(o.castShadow,true);assert.equal(o.receiveShadow,true);o.geometry.dispose()});
test('apothecary pulls keep local placement and shadows in an instance batch',()=>{const w=2.5,h=2.15,d=.34,cab=apothecary(w,h,d,5,5),pulls=cab.children.find(c=>c.isInstancedMesh&&c.geometry.type==='CylinderGeometry'),acc=cab.children.find(c=>c.isInstancedMesh&&c.geometry.type==='BoxGeometry');assert.ok(pulls);assert.equal(pulls.count,25);assert.equal(pulls.material,M.brass);assert.equal(pulls.castShadow,false);assert.equal(pulls.receiveShadow,false);assert.equal(acc.count,125);const m=new THREE.Matrix4(),pos=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();pulls.getMatrixAt(0,m);m.decompose(pos,q,s);close(pos.x,-w/2+w/10);close(pos.y,h/10-.055);close(pos.z,d/2+.035);const expected=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,Math.PI/2));close(Math.abs(q.dot(expected)),1)});
test('shop counter keeps target height',()=>{const c=shopCounter(2.35,.68,1.04),top=c.children.find(x=>x.geometry?.type==='ExtrudeGeometry');assert.ok(top);top.geometry.computeBoundingBox();const s=top.geometry.boundingBox.getSize(new THREE.Vector3());close(s.x,2.45);close(s.y,.1);close(s.z,.76);close(top.position.y+s.y/2,1.04)});
test('bathroom keeps tap and live planar mirror contract',(t)=>{const w=new World(new THREE.Scene(),{renderer:{}}),{mirror,ghost,tap,water,setTapOn}=buildBathroom(w);t.after(()=>{mirror.refl.rt.dispose();w.groundMirror.rt.dispose();w.upperMirror.rt.dispose()});const [hot]=w.interactables;assert.deepEqual(hot.mesh.position.toArray(),[2.47,3.6+.93,3.05+.3]);assert.equal(hot.range,1.9);assert.equal(w.colliders.length,8);assert.equal(ghost.visible,false);assert.equal(water.parent,tap);assert.equal(hot.prompt(),'開水喉');setTapOn(true);assert.equal(water.visible,true);assert.equal(hot.prompt(),'關水喉');assert.ok(mirror.refl instanceof PlanarReflector);assert.equal(w.mirrors[0].mesh,mirror.mesh);assert.equal(w.mirrors[0].refl,mirror.refl);assert.ok(mirror.refl.hide.includes(mirror.mesh))});
test('the mixer lever follows the latest water state after batching and resets immediately',t=>{
 const w=new World(new THREE.Scene(),{renderer:{}}),bath=buildBathroom(w);
 t.after(()=>{bath.mirror.refl.rt.dispose();w.groundMirror.rt.dispose();w.upperMirror.rt.dispose()});
 const pivot=bath.tapLever;const closed=pivot.rotation.z;
 w.optimizeStatic();assert.equal(pivot.children.length,2,'both moving handle pieces survive static batching');
 assert.equal(pivot.parent,bath.tap);
 w.story={started:true};bath.setTapOn(true);
 assert.equal(pivot.rotation.z,closed,'normal opening is a short physical movement');
 for(let i=0;i<20;i++)for(const animate of w.animators)animate(1,1/60);
 assert.ok(pivot.rotation.z>.37);assert.equal(bath.water.visible,true);
 bath.setTapOn(false);for(const animate of w.animators)animate(1,1/60);
 const partial=pivot.rotation.z;assert.ok(partial>0&&partial<.38);
 bath.setTapOn(true);for(const animate of w.animators)animate(1,1/60);assert.ok(pivot.rotation.z>partial,'reopening changes the target immediately without queued animation');
 w.reduceMotion=true;bath.setTapOn(false);assert.equal(pivot.rotation.z,0);bath.setTapOn(true);assert.equal(pivot.rotation.z,.38);
 w.reduceMotion=false;w.story.started=false;bath.setTapOn(false);assert.equal(pivot.rotation.z,0);assert.equal(bath.water.visible,false);
});

test('the water heater indicator tracks flow without changing shared red lamp materials', t=>{
 const w=new World(new THREE.Scene(),{renderer:{}}),bath=buildBathroom(w);
 t.after(()=>{bath.mirror.refl.rt.dispose();w.groundMirror.rt.dispose();w.upperMirror.rt.dispose()});
 const lamp=bath.heaterIndicator,globalColor=M.bulbRed.color.getHex(),globalGlow=M.bulbRed.emissiveIntensity;
 assert.equal(lamp.material.emissiveIntensity,0);assert.notEqual(lamp.material,M.bulbRed);
 const parent=lamp.parent;w.optimizeStatic();assert.equal(lamp.parent,parent,'the one moving-state lamp survives batching');
 for(const on of [true,false,true,false]){
  bath.setTapOn(on);assert.equal(bath.tapOn,on);assert.equal(bath.water.visible,on);assert.equal(lamp.material.emissiveIntensity,on?4.5:0);
  assert.equal(M.bulbRed.color.getHex(),globalColor);assert.equal(M.bulbRed.emissiveIntensity,globalGlow);
 }
});

test('shared hinges can restrict a single door to its owning room',()=>{
 const w=new World(new THREE.Scene(),{renderer:{}});
 const part=w.interact(new THREE.Mesh(new THREE.BoxGeometry(3.4,2.95,.12),new THREE.MeshBasicMaterial()),{prompt:'wall'});
 const doorInteract=w.interact(new THREE.Mesh(new THREE.BoxGeometry(.9,2.12,.05),new THREE.MeshBasicMaterial()),{prompt:'bedroom',room:'apt'});
 assert.equal(doorInteract.room,'apt');assert.equal(part.room,null);
 assert.equal(w.interactables.filter(i=>i.room==='apt').length,1);
});
test('a door cannot close its collider over the standing player',t=>{
 const oldWindow=globalThis.window;globalThis.window={innerWidth:800,innerHeight:600};t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow});
 const w=new World(new THREE.Scene(),{renderer:{shadowMap:{}}}),hints=[];let creaks=0;w.audio={doorCreak:()=>creaks++};w.hud={subtitle:(...args)=>hints.push(args)};
 const door=makeDoor(w,{x:0,z:0,width:.9,height:2.08,label:'睡房'});door.setOpen(true,true);
 w.player={pos:new THREE.Vector3(0,0,0),radius:.3,eye:1.62};
 assert.equal(door.setOpen(false),false);assert.equal(door.isOpen(),true);assert.equal(door.collider.enabled,false);assert.equal(creaks,0);assert.match(hints.at(-1)[0],/退開/);
 w.player.pos.x=1;assert.equal(door.setOpen(false),true);assert.equal(door.isOpen(),false);assert.equal(door.collider.enabled,true);assert.equal(creaks,1);
 door.setOpen(true,true);w.player.pos.x=0;assert.equal(door.setOpen(false,true),true,'scripted reset bypasses the player-space guard');assert.equal(door.isOpen(),false);
});

test('shop trim preserves entrance and rear-door collider handoff',(t)=>{const noop=()=>{},od=globalThis.document,ow=globalThis.window;globalThis.window={innerWidth:800,innerHeight:600};globalThis.document={createElement:()=>({getContext:()=>({fillRect:noop,createRadialGradient:()=>({addColorStop:noop}),beginPath:noop,arc:noop,fill:noop})})};t.after(()=>{if(od===undefined)delete globalThis.document;else globalThis.document=od;if(ow===undefined)delete globalThis.window;else globalThis.window=ow});const w=new World(new THREE.Scene(),{renderer:{}});t.after(()=>{w.groundMirror.rt.dispose();w.upperMirror.rt.dispose()});const {door,backDoor,ledger}=buildShop(w);w.root.updateMatrixWorld(true);const cover=new THREE.Box3().setFromObject(ledger.root.children[0]);assert.ok(cover.max.z<3.124,'the book clears the counter brass nosing');assert.ok(cover.min.y>=1.04&&cover.min.y<1.043,'the book rests just above the counter top');assert.equal(typeof door.setOpen,'function');assert.deepEqual(w.colliders.filter(c=>c.minZ===5.88&&c.maxZ===6.12).map(c=>[c.minX,c.maxX]),[[-4,.72],[1.92,4]]);assert.equal(backDoor.isOpen(),true);assert.equal(backDoor.collider.enabled,false);backDoor.setOpen(false,true);assert.equal(backDoor.collider.enabled,true);assert.deepEqual(w.interactables.find(it=>it.prompt()==='開收音機').mesh.position.toArray(),[-1.35,1.16,2.6])});
