import fs from 'node:fs/promises';
import path from 'node:path';
import { start } from '../server.js';
import { launchBrowser, fixedSeed } from './browser-session.mjs';
const args=process.argv.slice(2);const arg=(k,d)=>args.includes('--'+k)?args[args.indexOf('--'+k)+1]:d;
const output=path.resolve(arg('out','../hui-nam-round2-evidence/walk-baseline.json'));
const report={quality:arg('quality','medium'),gentle:arg('story','1')==='1',errors:[],consoleErrors:[]};const server=await start({root:path.resolve(arg('root','.')),port:0,open:false});let browser;
try{
 browser=await launchBrowser();const {cdp}=browser;
 const {targetId}=await cdp.send('Target.createTarget',{url:'about:blank'});const {sessionId:sid}=await cdp.send('Target.attachToTarget',{targetId,flatten:true});
 await cdp.send('Runtime.enable',{},sid);await cdp.send('Page.enable',{},sid);
 cdp.on('Runtime.exceptionThrown',(p,s)=>{if(s===sid)report.errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text)});
 cdp.on('Runtime.consoleAPICalled',(p,s)=>{if(s===sid&&p.type==='error')report.consoleErrors.push(p.args.map(a=>a.value||a.description).join(' '))});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false},sid);
 await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:fixedSeed},sid);
 await cdp.send('Page.navigate',{url:server.url+'?quality='+report.quality+'&story='+(report.gentle?'1':'0')},sid);
 for(let i=0;i<240;i++){const ready=await cdp.evaluate(sid,'Boolean(window.__W)',120000);if(ready)break;await new Promise(r=>setTimeout(r,250));if(i===239)throw Error('boot timeout')}
 await cdp.evaluate(sid, "window.__manual=true;document.querySelector('[data-act=play]').click();window.__manual=true;__W.setState('play')");
 const probe=await cdp.evaluate(sid, '('+walkInPage.toString()+')('+JSON.stringify(args.includes('--pause-ending'))+')',120000);
 report.walk=probe;
 const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sid);
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output.replace(/\.json$/,'.png'),Buffer.from(shot.data,'base64'));
 console.log(JSON.stringify({output,mode:report.gentle?'gentle':'normal',ended:probe.ended,endcard:probe.endcard,checkpoints:probe.checkpoints.length,interactions:probe.interactions.length,failures:probe.failures,errors:report.errors,consoleErrors:report.consoleErrors}));
 if(!probe.ended||probe.failures.length||report.errors.length||report.consoleErrors.length)process.exitCode=1;
 await cdp.send('Target.closeTarget',{targetId});
}catch(e){report.fatal=e.stack;process.exitCode=1;console.error(e)}finally{
 try { await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)); }
 catch(e){process.exitCode=1;console.error('Could not save walkthrough: '+e.message)}
 if(browser){try{await browser.cdp.send('Browser.close',{},undefined,5000)}catch{}browser.cdp.close();await browser.cleanup()}
 await new Promise(r=>server.server.close(r));
}

async function walkInPage(pauseEnding=false){
 const W=window.__W,{world,player,camera,engine,session,story}=W;
 const checkpoints=[],failures=[],interactions=[];let t=0,steps=0,maxRise=0;
 const log=(name)=>checkpoints.push({name,pos:player.pos.toArray(),room:world.currentRoom,flags:{...story.flag}});
 const step=(n=1)=>{for(let i=0;i<n;i++){const y=player.pos.y;player.update(1/60);world.updatePlayerProxy(player);session.update(1/60);world.update(1/60,t+=1/60,camera);maxRise=Math.max(maxRise,player.pos.y-y);steps++;if(steps%8===0){camera.updateMatrixWorld();engine.render(0)}}};
 const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
 const interact=(it)=>{
  const pos=it.mesh.getWorldPosition(new W.THREE.Vector3());
  const d=pos.clone().sub(camera.position);player.yaw=Math.atan2(-d.x,-d.z);player.pitch=Math.asin(d.y/d.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
  const actual=player.hover;interactions.push({wanted:typeof it.prompt==='function'?it.prompt():it.prompt,actual:actual?(typeof actual.prompt==='function'?actual.prompt():actual.prompt):null,distance:camera.position.distanceTo(pos)});
  if(actual!==it)return false;
  key('KeyE',true);key('KeyE',false);step(15);return true;
 };
 const openNearDoors=()=>{for(const door of world.doors||[]){if(!door||door.isOpen())continue;const it=door.panel.userData.interact;if(camera.position.distanceTo(door.panel.getWorldPosition(new W.THREE.Vector3()))<1.9)interact(it)}};
 const move=async(x,z,label,max=1200)=>{
  let stuck=0,last=player.pos.clone();
  for(let i=0;i<max;i++){
   if(story.flag.ended&&label==='enter ending'){key('KeyW',false);log(label);return true}
   const dx=x-player.pos.x,dz=z-player.pos.z;if(Math.hypot(dx,dz)<.09){key('KeyW',false);player.vel.set(0,0,0);log(label);return true}
   player.yaw=Math.atan2(-dx,-dz);player.pitch=0;key('KeyW',true);step();
   if(i%20===0){openNearDoors();if(player.pos.distanceTo(last)<.015)stuck++;else stuck=0;last.copy(player.pos);if(stuck>4)break;await new Promise(requestAnimationFrame)}
  }
  key('KeyW',false);failures.push({label,target:[x,z],pos:player.pos.toArray()});log('stuck '+label);return false;
 };
 // The route uses the physical corridor and the full U-shaped staircase.
 const route=[[-1,9,'alley'],[1.17,7,'shop approach'],[1.17,5,'shop inside'],[1.3,4.2,'shop aisle'],[1.3,1.5,'past counter'],[0,1.5,'back aisle'],[0,-.4,'back door approach'],[0,-1.45,'stairs base'],[0,-4.6,'first landing'],[0,-6.1,'landing rear'],[1.05,-6.1,'upper start'],[.95,-3.2,'upper landing'],[1.05,-1.55,'apartment approach'],[1.05,0,'apartment inside'],[-1.7,1,'altar approach'],[-2.8,.25,'altar']];
 for(const [x,z,label] of route)if(!await move(x,z,label))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 const incense=world.interactables.find(i=>i.prompt==='上香');
 if(!incense)throw Error('incense hotspot missing');
 for(let i=0;i<3;i++)if(!interact(incense)){failures.push({label:'incense raycast'});break}
 key('KeyW',false);step(300);log('incense done');
 for(const [x,z,label] of [[0,1.5,'living'],[.5,2.5,'bedroom door'],[.5,4.15,'bedroom corridor'],[1.9,4.15,'bath doorway']])if(!await move(x,z,label))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 const mirror=world.interactables.find(i=>i.prompt==='望鏡');
 const checkMirrorPrompt=(label)=>{const pos=mirror.mesh.getWorldPosition(new W.THREE.Vector3()),d=pos.clone().sub(camera.position);player.yaw=Math.atan2(-d.x,-d.z);player.pitch=Math.asin(d.y/d.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();const hit=player.hover===mirror;checkpoints.push({name:label,pos:player.pos.toArray(),room:world.currentRoom,prompt:hit?'E 望鏡':null,hover:typeof player.hover?.prompt==='function'?player.hover.prompt():player.hover?.prompt||null,bathDoorOpen:world.aptRoom.bathDoor.isOpen()});if(!hit)failures.push({label:label+' cannot see mirror'});return hit;};
 const doorwayMirrorPrompt=checkMirrorPrompt('bath doorway line of sight to mirror');
 if(!await move(2.5,4.4,'bath sink approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 checkMirrorPrompt('sink approach line of sight to mirror');
 if(!interact(mirror)&&!story.flag.mirror)failures.push({label:'mirror raycast'});
 step(330);log('mirror done');
 for(const [x,z,label] of [[1.2,4.15,'leave bath'],[.5,4.15,'leave corridor'],[.5,2.5,'return living'],[.5,4,'enter ending']])if(!await move(x,z,label))break;
 if(pauseEnding){
  W.controls.pause('驗證結尾中斷');
  const pausedTime=story.timeline.time;session.update(8);
  if(story.timeline.time!==pausedTime)failures.push({label:'ending advanced while paused'});
  if(!await W.controls.resume())failures.push({label:'ending resume rejected'});
  if(player.enabled)failures.push({label:'ending resumed player movement'});
  log('ending resumed after pause');
 }
 key('KeyW',false);step(260);engine.render(0);log('ending');
 return {checkpoints,failures,interactions,ended:story.flag.ended,endcard:document.getElementById('endcard').classList.contains('on'),maxRise,steps};
}
