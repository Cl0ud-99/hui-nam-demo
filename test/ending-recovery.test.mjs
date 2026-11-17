import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Story } from '../src/world/story.js';
import { GameSession } from '../src/core/session.js';
import { PointerControls } from '../src/core/pointer-controls.js';

function fixture(){
 const events=[];const sink=new Proxy({}, {get:(_t,name)=>(...args)=>events.push([name,...args])});
 const world={root:new THREE.Group(),currentRoom:'apt',aptRoom:{bedDoor:{setOpen(){}}},bathRoom:{ghost:{visible:false},setTapOn(){}}};
 const player={enabled:true,keys:{},shake:0,pos:new THREE.Vector3(0,3.6,4),yaw:0};
 const camera=new THREE.PerspectiveCamera();camera.position.set(0,5,4);camera.lookAt(0,5,3);
 const story=new Story({world,ui:sink,audio:sink,player,camera,gentle:true});story.started=true;story.flag.bedroom=true;world.currentRoom='apt';story.onEnd=()=>events.push(['onEnd']);
 const document={hidden:false,pointerLockElement:null,addEventListener(){},exitPointerLock(){this.pointerLockElement=null}};
 const canvas={addEventListener(){},focus(){},requestPointerLock(){throw Error('ending should not request lock')}};
 const session=new GameSession({world,story,player,audio:sink,ui:sink});session.setState('play');story._ending();
 const ui={pauseHint(){},prompt(){},clickHint(){}};const controls=new PointerControls({canvas,session,ui,document,window:{addEventListener(){}}});
 return{story,session,player,events,controls};
}
test('Escape/blur pause during ending can resume the ending clock without enabling movement',async()=>{
 const g=fixture();assert.equal(g.story.flag.ended,true);assert.equal(g.player.enabled,false);
 g.controls.pause();assert.equal(g.session.state,'paused');g.session.update(20);assert.equal(g.story.timeline.time,0);
 assert.equal(await g.controls.resume(),true);assert.equal(g.session.state,'play');assert.equal(g.player.enabled,false);
 g.session.update(3);assert.equal(g.events.filter(e=>e[0]==='screech').length,0);
 g.session.update(1.1);assert.ok(g.events.some(e=>e[0]==='onEnd'));
});
