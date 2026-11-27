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
 const waitFor=async(expr,label,timeout)=>{
  const deadline=Date.now()+timeout;
  while(Date.now()<deadline){if(await cdp.evaluate(sid,expr))return;await new Promise(resolve=>setTimeout(resolve,50));}
  throw Error('timeout: '+label);
 };
 await waitFor('Boolean(window.__W)&&document.getElementById("boot").style.display==="none"','game boot',120000);
 const point=await cdp.evaluate(sid,"(()=>{window.__manual=true;const r=document.querySelector('#menu [data-act=play]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
 for(const type of ['mouseMoved','mousePressed','mouseReleased'])await cdp.send('Input.dispatchMouseEvent',{type,...point,...(type==='mouseMoved'?{}:{button:'left',clickCount:1})},sid);
 await waitFor('__W.session.state==="play"&&__W.audio.ctx?.state==="running"','trusted click starts game and audio',10000);
 const options={pauseEnding:args.includes('--pause-ending'),radioClue:args.includes('--radio-clue'),inspectPhoto:args.includes('--inspect-photo'),readLedger:args.includes('--read-ledger')};
 const probe=await cdp.evaluate(sid, '('+walkInPage.toString()+')('+JSON.stringify(options)+')',120000);
 report.walk=probe;
 const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sid);
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output.replace(/\.json$/,'.png'),Buffer.from(shot.data,'base64'));
 console.log(JSON.stringify({output,mode:report.gentle?'gentle':'normal',ended:probe.ended,endcard:probe.endcard,checkpoints:probe.checkpoints.length,interactions:probe.interactions.length,failures:probe.failures,errors:report.errors,consoleErrors:report.consoleErrors}));
 if(!probe.ended||!probe.endcard||probe.failures.length||report.errors.length||report.consoleErrors.length)process.exitCode=1;
 await cdp.send('Target.closeTarget',{targetId});
}catch(e){report.fatal=e.stack;process.exitCode=1;console.error(e)}finally{
 try { await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)); }
 catch(e){process.exitCode=1;console.error('Could not save walkthrough: '+e.message)}
 if(browser){try{await browser.cdp.send('Browser.close',{},undefined,5000)}catch{}browser.cdp.close();await browser.cleanup()}
 await new Promise(r=>server.server.close(r));
}

async function walkInPage({pauseEnding=false,radioClue=false,inspectPhoto=false,readLedger=false}={}){
 const W=window.__W,{world,player,camera,engine,session,story,audio}=W;
 const checkpoints=[],failures=[],interactions=[],drips=[],whispers=[];let t=0,steps=0,maxRise=0;
 const synthesizeWhisper=audio.whisper.bind(audio);
 audio.whisper=(options)=>{whispers.push(story.timeline.time);synthesizeWhisper(options)};
 const synthesizeDrip=audio.clueDrip.bind(audio);
 audio.clueDrip=(beat,options)=>{drips.push({beat,...options,time:story.timeline.time,audioState:audio.ctx?.state});synthesizeDrip(beat,options)};
 const notes=source=>drips.filter(d=>d.source===source);
 const isMotif=source=>notes(source).slice(0,3).map(d=>d.beat).join() === '0,1,2';
 const check=(ok,label)=>{if(!ok)failures.push({label});};
 const log=(name)=>checkpoints.push({name,pos:player.pos.toArray(),room:world.currentRoom,flags:{...story.flag}});
 const step=(n=1)=>{for(let i=0;i<n;i++){const y=player.pos.y;player.update(1/60);world.updatePlayerProxy(player);session.update(1/60);world.update(1/60,t+=1/60,camera);maxRise=Math.max(maxRise,player.pos.y-y);steps++;if(steps%8===0){camera.updateMatrixWorld();engine.render(0)}}};
 const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
 const interact=(it,onUsed)=>{
  const pos=it.mesh.getWorldPosition(new W.THREE.Vector3());
   // Aim inside a quad, clear of its shared triangle edge where exact-center rays can round outside both faces.
   if(it.mesh.geometry?.type==='PlaneGeometry'){const {width,height}=it.mesh.geometry.parameters;it.mesh.localToWorld(pos.set(width*.08,height*.02,0));}
  const d=pos.clone().sub(camera.position);player.yaw=Math.atan2(-d.x,-d.z);player.pitch=Math.asin(d.y/d.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
  const actual=player.hover;interactions.push({wanted:typeof it.prompt==='function'?it.prompt():it.prompt,actual:actual?(typeof actual.prompt==='function'?actual.prompt():actual.prompt):null,distance:camera.position.distanceTo(pos)});
  if(actual!==it)return false;
  key('KeyE',true);key('KeyE',false);onUsed?.();step(15);return true;
 };
 let autoDoorOpening=true;
 const openNearDoors=(skipBedroomDoor=false)=>{if(!autoDoorOpening)return;for(const door of world.doors||[]){if(!door||door.isOpen()||(skipBedroomDoor&&door===world.aptRoom?.bedDoor))continue;const it=door.panel.userData.interact;if(camera.position.distanceTo(door.panel.getWorldPosition(new W.THREE.Vector3()))<1.9)interact(it)}};
 const move=async(x,z,label,max=1200,tolerance=.09,skipBedroomDoor=false)=>{
  let stuck=0,last=player.pos.clone();
  for(let i=0;i<max;i++){
   if(story.flag.ended&&label==='enter ending'){key('KeyW',false);log(label);return true}
   const dx=x-player.pos.x,dz=z-player.pos.z;if(Math.hypot(dx,dz)<tolerance){key('KeyW',false);player.vel.set(0,0,0);log(label);return true}
   player.yaw=Math.atan2(-dx,-dz);player.pitch=0;key('KeyW',true);step();
   if(i%20===0){openNearDoors(skipBedroomDoor);if(player.pos.distanceTo(last)<.015)stuck++;else stuck=0;last.copy(player.pos);if(stuck>4)break;await new Promise(requestAnimationFrame)}
  }
  key('KeyW',false);failures.push({label,target:[x,z],pos:player.pos.toArray()});log('stuck '+label);return false;
 };
 // The route uses the physical corridor and the full U-shaped staircase.
 const route=[[-1,9,'alley'],[1.17,7,'shop approach'],[1.17,5,'shop inside'],[1.3,4.2,'shop aisle'],[1.3,1.5,'past counter'],[0,1.5,'back aisle'],[0,-.4,'back door approach'],[0,-1.45,'stairs base'],[-.9,-1.45,'lower entry'],[-.9,-5.45,'first landing'],[.95,-5.45,'upper start'],[.95,-3.2,'upper mid'],[1.05,-1.55,'apartment approach'],[1.05,0,'apartment inside'],[-1.7,1,'altar approach'],[-2.8,.25,'altar']];
 for(const [x,z,label] of route){
  if(!await move(x,z,label))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
  if(label==='apartment inside'){
   autoDoorOpening=false;
   const bedroom=world.aptRoom.bedDoor,doorInteraction=bedroom.panel.userData.interact;
   if(!await move(.5,2.5,'move to bedroom doorway from living room'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   if(!bedroom.isOpen()&&!interact(doorInteraction))failures.push({label:'bedroom door opens normally from the living room'});
   if(!await move(.5,3.12,'stand in open bedroom doorway'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const stillInOpening=Math.abs(player.pos.x-0.495)<0.18&&Math.abs(player.pos.z-3.12)<0.18;
   let creaks=0;const originalCreak=audio.doorCreak;audio.doorCreak=(power)=>{creaks++;originalCreak.call(audio,power)};
   let heldOpen=false,thresholdHint='';
   const closed=interact(doorInteraction,()=>{thresholdHint=document.getElementById('subtitle').textContent;heldOpen=bedroom.isOpen()&&!bedroom.collider.enabled&&creaks===0&&thresholdHint.includes('退開');});
   check(closed&&stillInOpening&&heldOpen,'closing a door on the player leaves it open with a step-away message');
   checkpoints.push({name:'bedroom threshold cannot trap the player',pos:player.pos.toArray(),useHit:closed,doorOpen:bedroom.isOpen(),colliderEnabled:bedroom.collider.enabled,creaks,message:thresholdHint});
   if(!await move(.5,2.35,'step clear of bedroom door'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const closedClear=interact(doorInteraction);
   check(closedClear&&!bedroom.isOpen()&&bedroom.collider.enabled&&creaks===1,'stepping clear permits the ordinary door close');
   audio.doorCreak=originalCreak;
   if(!await move(1.85,2.35,'bathroom door seen across the living room wall',1200,.015))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const bathDoor=world.aptRoom.bathDoor,bathTarget=bathDoor.panel.getWorldPosition(new W.THREE.Vector3()),towardBath=bathTarget.clone().sub(camera.position);
   player.yaw=Math.atan2(-towardBath.x,-towardBath.z);player.pitch=Math.asin(towardBath.y/towardBath.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
   const originalSight=world.interactionRayBlocked;world.interactionRayBlocked=()=>false;player.probe();const bathReachableWithoutWall=player.hover===bathDoor.panel.userData.interact;world.interactionRayBlocked=originalSight;player.probe();
   check(bathReachableWithoutWall,'the closed bathroom door is in reach if its north wall is ignored');
   const bathWasOpen=bathDoor.isOpen();key('KeyE',true);key('KeyE',false);step(3);
   check(player.hover!==bathDoor.panel.userData.interact&&bathDoor.isOpen()===bathWasOpen,'living room E cannot operate the bathroom door through its north wall');
   checkpoints.push({name:'bathroom door hidden by north wall',room:world.currentRoom,pos:player.pos.toArray(),bathReachableWithoutWall,initial:bathWasOpen,open:bathDoor.isOpen()});
   if(!await move(-1.7,1,'back to altar approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   autoDoorOpening=true;
  }
  if(label==='back door approach'){
   if(!await move(-.9,-.4,'look at open back door through the shop wall',1200,.015))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const rear=world.shopRoom.backDoor,point=rear.panel.getWorldPosition(new W.THREE.Vector3()),rearDirection=point.clone().sub(camera.position);
   player.yaw=Math.atan2(-rearDirection.x,-rearDirection.z);player.pitch=Math.asin(rearDirection.y/rearDirection.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
   const actualSight=world.interactionRayBlocked;world.interactionRayBlocked=()=>false;player.probe();const rearReachableWithoutWall=player.hover===rear.panel.userData.interact;world.interactionRayBlocked=actualSight;player.probe();
   check(rearReachableWithoutWall,'the open back door would be in reach without the shop wall');
   const initialRear=rear.isOpen();key('KeyE',true);key('KeyE',false);step(3);
   check(player.hover!==rear.panel.userData.interact&&rear.isOpen()===initialRear,'cannot close the open back door through the adjacent shop wall');
   checkpoints.push({name:'open back door hidden by shop wall',room:world.currentRoom,pos:player.pos.toArray(),rearReachableWithoutWall,initial:initialRear,open:rear.isOpen()});
   if(!await move(1.05,-.2,'look up at the upstairs entrance from the shop',1200,.015))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const entry=world.aptRoom.entry,target=entry.panel.getWorldPosition(new W.THREE.Vector3());
   target.y=entry.root.position.y+.03; // Aim at the reachable bottom of the upstairs door, not its out-of-range center.
   const d=target.clone().sub(camera.position);
   player.yaw=Math.atan2(-d.x,-d.z);player.pitch=Math.asin(d.y/d.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
   const rayHits=player.ray.intersectObjects([world.root],true).slice(0,3).map(h=>({distance:h.distance,point:h.point.toArray()}));
   const sightBlock=world.interactionRayBlocked;world.interactionRayBlocked=()=>false;player.probe();const reachableWithoutCeiling=player.hover===entry.panel.userData.interact;world.interactionRayBlocked=sightBlock;player.probe();
   check(reachableWithoutCeiling,'the low upstairs door point is genuinely in E range when the ceiling is ignored');
   const initial=entry.isOpen();key('KeyE',true);key('KeyE',false);step(3);
   check(world.currentRoom==='shop'&&player.hover!==entry.panel.userData.interact&&entry.isOpen()===initial,'cannot open the upstairs entrance through the shop ceiling');
   checkpoints.push({name:'upstairs entrance hidden by shop ceiling',room:world.currentRoom,pos:player.pos.toArray(),reachableWithoutCeiling,initial,open:entry.isOpen(),firstHits:rayHits});
   if(!await move(x,z,'return to shop back door approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
  }
  if(label==='shop aisle'&&readLedger){
   if(!await move(-.62,3.72,'ledger approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const ledger=world.shopRoom.ledger,interaction=ledger.print.userData.interact;
   check(ledger.page===0,'the ledger begins on the earlier date');
   let ledgerCaption='';
   check(interact(interaction,()=>{ledgerCaption=document.querySelector('#subtitle').textContent})&&ledger.page===1,'E turns the physical book to its last spread');
   check(ledgerCaption.includes('三百六十元'),'the final page and caption share the debt clue');
   check(interact(interaction)&&ledger.page===0,'E can turn back to the preceding spread');
   check(!story.flag.incenseDone&&!story.flag.mirror,'reading the optional book does not advance the main quest');
   checkpoints.push({name:'optional shop ledger read both spreads',page:ledger.page,position:player.pos.toArray()});
   if(!await move(x,z,'return to shop aisle after ledger'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
  }
  if(label==='shop aisle'&&radioClue){
   if(!await move(-0.6,3.82,'radio approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
   const radios=world.interactables.filter(i=>(typeof i.prompt==='function'?i.prompt():i.prompt)==='開收音機');
   if(radios.length!==1)throw Error('expected one radio interaction');
   const radio=radios[0];
   check(interact(radio)&&world.shopRoom.radioOn,'E starts the optional radio');
   step(80);
   check(isMotif('radio'),'radio plays two close drips and one delayed drip');
   check(interact(radio)&&!world.shopRoom.radioOn,'E switches the radio off again');
   if(!await move(x,z,'return to shop aisle'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
  }
 }
 const incense=world.interactables.find(i=>i.prompt==='上香');
 if(!incense)throw Error('incense hotspot missing');
 const glow=world.aptRoom.bathDoorGlow.material;
 const familyPhoto=world.aptRoom.familyPhoto;
 const album=familyPhoto.material.map;
 const originalPrint=familyPhoto.geometry.getAttribute('uv').getX(0);
 const checkFamilyPhoto=(phase,changed)=>{
  const printX=familyPhoto.geometry.getAttribute('uv').getX(0);
  check(familyPhoto.material.map===album&&album.image.naturalWidth===1056&&
    Math.abs(printX-originalPrint-(changed?520/1056:0))<1e-6,'family photo '+phase);
  checkpoints.push({name:'family photo '+phase,printX,changed:printX!==originalPrint});
 };
 checkFamilyPhoto('before incense',false);
 check(world.aptRoom.incense.litCount===0,'all three physical sticks start unlit');
 check(interact(incense)&&story.flag.incense===1&&world.aptRoom.incense.litCount===1,'first incense action lights exactly one physical stick');
 check(!notes('hall').length&&glow.opacity===0,'no hallway cue after the first stick');
 check(interact(incense)&&story.flag.incense===2&&world.aptRoom.incense.litCount===2,'second incense action lights exactly two physical sticks');
 step(72);
 check(isMotif('hall')&&glow.opacity===0,'second incense plays the hallway motif but not the glow');
 check(interact(incense)&&story.flag.incense===3&&world.aptRoom.incense.litCount===3,'third incense action lights all three physical sticks');
 key('KeyW',false);step(300);log('incense done');
 check(glow.opacity>0.5&&!world.aptRoom.bathDoor.isOpen(),'third incense lights the closed bathroom threshold');
 checkpoints.push({name:'bath threshold cue before entry',opacity:glow.opacity});
 for(const [x,z,label] of [[0,1.5,'living'],[.5,2.5,'bedroom door'],[.5,4.15,'bedroom corridor']])if(!await move(x,z,label))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 const bed=world.aptRoom.bedDoor,bedInteraction=bed.panel.userData.interact;let openedFromCorridor=false;
 if(bed.isOpen()&&!interact(bedInteraction))failures.push({label:'close bedroom door from the apartment corridor'});
 if(!await move(1.9,4.15,'bath doorway',1200,.09,true))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 const wallDiagnostic=await (async()=>{
  const insideA=await move(2.35,4.15,'bathroom interior lane',1200,.015,true)&&await move(2.35,4.045,'bathroom wall side',1200,.015,true);
  const pos=player.pos.clone();const currentRoom=world.currentRoom;
  const panel=bed.panel.getWorldPosition(new W.THREE.Vector3()),ray=panel.clone().sub(camera.position);
  player.yaw=Math.atan2(-ray.x,-ray.z);player.pitch=-0.264;player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
  const wallHits=player.ray.intersectObjects([world.root],true).filter(h=>h.object.isMesh).slice(0,5).map(h=>({name:h.object.name,distance:h.distance,point:h.point.toArray()}));
  const first=wallHits[0];
  const fixture=world.interactables.find(i=>i.prompt==='開水喉');
  const initial=bed.isOpen(),collider=bed.collider.enabled,before=interactions.length;
  let clickCount=0,creakCount=0;const click=audio.click,creak=audio.doorCreak;audio.click=(...a)=>{clickCount++;click(...a)};audio.doorCreak=(...a)=>{creakCount++;creak(...a)};
  key('KeyE',true);key('KeyE',false);step(4);audio.click=click;audio.doorCreak=creak;
  check(insideA&&currentRoom==='bath'&&Math.abs(pos.x-2.35)<.03&&Math.abs(pos.z-4.045)<.03,'probe reaches the confirmed bathroom-side wall station');
  check(!bedInteraction.room||bedInteraction.room==='apt','bedroom door belongs to the apartment room');
  check(first?.point?.[2]<3.8&&first?.distance<bedInteraction.range,'ray physically hits the solid partition before the door');
  check(!player.hover&&!fixture?.enabled,'bathroom ray leaves no out-of-room target');
  check(bed.isOpen()===initial&&bed.collider.enabled===collider&&interactions.length===before,'E through the bathroom wall has no effect');
  check(clickCount===0&&creakCount===0,'wall-blocked E does not click or creak');
  checkpoints.push({name:'bedroom door hidden across the bathroom wall',room:currentRoom,pos:pos.toArray(),hover:player.hover?player.hover.prompt:null,doorRoom:bedInteraction.room,doorOpen:bed.isOpen(),doorCollider:bed.collider.enabled,clickCount,creakCount,rayHits:wallHits});
  return insideA;
 })();
 if(!wallDiagnostic){key('KeyW',false);}

 if(!await move(2.0,4.15,'back to bath doorway',1200,.09,true))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 const mirror=world.interactables.find(i=>i.prompt==='望鏡');
 const checkMirrorPrompt=(label)=>{const pos=mirror.mesh.getWorldPosition(new W.THREE.Vector3()),d=pos.clone().sub(camera.position);player.yaw=Math.atan2(-d.x,-d.z);player.pitch=Math.asin(d.y/d.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();const hit=player.hover===mirror;checkpoints.push({name:label,pos:player.pos.toArray(),room:world.currentRoom,prompt:hit?'E 望鏡':null,hover:typeof player.hover?.prompt==='function'?player.hover.prompt():player.hover?.prompt||null,bathDoorOpen:world.aptRoom.bathDoor.isOpen()});if(!hit)failures.push({label:label+' cannot see mirror'});return hit;};
 checkMirrorPrompt('bath doorway line of sight to mirror');
 if(!await move(2.5,4.4,'bath sink approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
 checkMirrorPrompt('sink approach line of sight to mirror');
 const tap=world.interactables.find(i=>typeof i.prompt==='function'&&i.prompt()==='開水喉');
 const whisperStart=whispers.length;
 check(Boolean(tap)&&interact(tap),'E opens the tap');step(45);
 check(world.bathRoom.tapLever.rotation.z>.37,'the physical handle reaches its raised open-water position');
 check(world.bathRoom.heaterIndicator.material.emissiveIntensity>0,'running warm water lights the heater pilot');
 check(interact(tap),'E closes the tap before its delayed sound');step(6);
 check(world.bathRoom.tapLever.rotation.z<.01,'the physical handle falls when water closes');
 check(world.bathRoom.heaterIndicator.material.emissiveIntensity===0,'stopped water returns the heater pilot to standby');
 check(interact(tap),'E opens a fresh tap cycle');step(60);
 check(world.bathRoom.tapLever.rotation.z>.37,'rapid reopening drives the same handle back to open');
 check(whispers.length===whisperStart,'rapid reopening does not play the previous tap whisper');
 step(100);
 check(whispers.length===whisperStart+1,'the fresh tap cycle plays one whisper');
 check(interact(tap)&&!world.bathRoom.tapOn,'E closes the tap after the test');
 checkpoints.push({name:'rapid tap reopen emits only its own whisper',newWhispers:whispers.slice(whisperStart)});
 checkMirrorPrompt('mirror after closing tap');
 step(240); // Longer than the old auto-trigger: the player has not pressed E yet.
 const held=notes('bath');
 check(!story.flag.mirror&&!world.bathRoom.ghost.visible,'aiming for four seconds does not trigger the mirror scene');
 check(isMotif('bath')&&held.at(-1).level>held[0].level,'aiming increases the shared water cue');
 checkpoints.push({name:'four seconds of mirror aim without E',mirrorTriggered:story.flag.mirror,dropLevels:held.map(d=>d.level)});
 player.yaw+=Math.PI;player.applyCamera(0);player.probe();step(90);
 check(notes('bath').length===held.length,'looking away stops the cue');
 check(interact(mirror)&&story.flag.mirror,'only the mirror E action advances the story');
 const line=document.getElementById('subtitle').textContent;
 check(line===(story.gentle?'我個倒影呢？':'鏡裡面……企咗個人。'),'mirror subtitle matches the selected mode');
 check(world.bathRoom.ghost.visible===!story.gentle&&!world.playerProxy.visible,'story apparition remains separate from the player reflection');
 checkFamilyPhoto('during mirror',false);
 step(410);log('mirror done');
 checkFamilyPhoto('before leaving bathroom',false);
 check(glow.opacity<0.01,'threshold cue fades after the mirror encounter');
 check(document.querySelector('#objective').textContent.includes('返出廳。'),'scene directs the player back to the living room');
 check(drips.every(d=>d.audioState==='running'),'all clue notes reached a running Web Audio context');
 if(!radioClue)check(notes('radio').length===0,'normal completion does not require the optional radio');
 for(const [x,z,label] of [[1.2,4.15,'leave bath'],[.5,4.15,'leave corridor'],[.5,2.5,'return living'],[.5,4,'enter ending']]){
  if(!await move(x,z,label))break;
  if(label==='leave corridor')checkFamilyPhoto('in the corridor',false);
  if(label==='return living'){
   checkFamilyPhoto('after returning to living room',true);
   const photo=world.interactables.find(i=>i.mesh===familyPhoto);
   check(Boolean(photo?.enabled),'changed photo E prompt is an optional extra interaction');
   if(photo&&inspectPhoto){
    const oldYaw=player.yaw,oldPitch=player.pitch;
    if(!await move(-2.65,1.5,'optional family photo approach'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
    const point=photo.mesh.getWorldPosition(new W.THREE.Vector3()),direction=point.clone().sub(camera.position);
    player.yaw=Math.atan2(-direction.x,-direction.z);player.pitch=Math.asin(direction.y/direction.length());player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);player.probe();
    check(player.hover===photo,'real Chrome ray selects changed portrait at living-room return');
    if(player.hover===photo){
     check(interact(photo),'pressing E inspects changed portrait');
     check(story.photoInspected&&photo.enabled===false,'portrait inspection is one-shot');
     check(document.querySelector('#objective').textContent.includes('入房睇下。'),'optional inspection preserves the bedroom objective');
     check(document.querySelector('#subtitle').textContent.includes('阿婆'),'photo memory refers to the grandmother');
    }
    if(!await move(0.5,2.5,'return from optional photo'))return {checkpoints,failures,interactions,ended:false,maxRise,steps};
    player.yaw=oldYaw;player.pitch=oldPitch;player.applyCamera(0);camera.updateMatrixWorld();world.root.updateMatrixWorld(true);
   }
  }
 }
 if(pauseEnding){
  W.controls.pause('驗證結尾中斷');
  const pausedTime=story.timeline.time;session.update(8);
  if(story.timeline.time!==pausedTime)failures.push({label:'ending advanced while paused'});
  if(!await W.controls.resume())failures.push({label:'ending resume rejected'});
  if(player.enabled)failures.push({label:'ending resumed player movement'});
  log('ending resumed after pause');
 }
 key('KeyW',false);step(260);engine.render(0);log('ending');
 return {checkpoints,failures,interactions,drips,ended:story.flag.ended,endcard:document.getElementById('endcard').classList.contains('on'),maxRise,steps};
}
