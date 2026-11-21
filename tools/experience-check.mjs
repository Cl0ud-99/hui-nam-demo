import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {start} from '../server.js';
import {launchBrowser,fixedSeed} from './browser-session.mjs';
const args=process.argv.slice(2),ix=args.indexOf('--out');
const out=path.resolve(ix<0?'../hui-nam-round3-evidence/experience.json':args[ix+1]);
const report={checks:[],errors:[],consoleErrors:[]};
const run=await start({port:0,open:false});let browser;
try{
 browser=await launchBrowser({hideScrollbars:false});const {cdp}=browser;
 report.browser=await cdp.send('Browser.getVersion');
 const {targetId}=await cdp.send('Target.createTarget',{url:'about:blank'});
 const {sessionId:sid}=await cdp.send('Target.attachToTarget',{targetId,flatten:true});
 await cdp.send('Page.enable',{},sid);await cdp.send('Runtime.enable',{},sid);
 cdp.on('Runtime.exceptionThrown',(p,s)=>{if(s===sid)report.errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text)});
 cdp.on('Runtime.consoleAPICalled',(p,s)=>{if(s===sid&&p.type==='error')report.consoleErrors.push(p.args.map(a=>a.value||a.description).join(' '))});
 const evaluate=s=>cdp.evaluate(sid,s,120000);
 const waitFor=async(expr,label,ms=10000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(expr))return;await new Promise(r=>setTimeout(r,50))}throw Error('timeout: '+label)};
 const click=async(selector)=>{const p=await evaluate('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)throw Error("missing control");const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y},sid);
  await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1},sid);
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1},sid);
 };
 const key=async(code,keyName=code)=>{await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',code,key:keyName,windowsVirtualKeyCode:({Escape:27,KeyW:87,KeyF:70,Tab:9,ArrowRight:39,Enter:13})[code]||0},sid);await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',code,key:keyName,windowsVirtualKeyCode:({Escape:27,KeyW:87,KeyF:70,Tab:9,ArrowRight:39,Enter:13})[code]||0},sid)};
 const screenshot=async(name)=>{await fs.mkdir(path.dirname(out),{recursive:true});const r=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sid);await fs.writeFile(path.join(path.dirname(out),name+'.png'),Buffer.from(r.data,'base64'))};
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false},sid);
 await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:fixedSeed},sid);
 await cdp.send('Page.navigate',{url:run.url+'?quality=medium'},sid);
 await waitFor('Boolean(window.__W)&&document.getElementById("boot").style.display==="none"','game boot',120000);
 const readHomeLayout=()=>evaluate(`(() => {
  const panel = document.querySelector('#menu .left');
  return {
   viewport: [innerWidth, innerHeight],
   documentWidth: document.documentElement.scrollWidth,
   bodyWidth: document.body.scrollWidth,
   menuWidth: panel.clientWidth,
   menuScrollWidth: panel.scrollWidth,
   menuScrollTop: panel.scrollTop,
   scrollbarHeight: panel.offsetHeight - panel.clientHeight,
  };
 })()`);
 const assertHomeFits=(layout,label)=>{
  assert.equal(layout.documentWidth,layout.viewport[0],label+' document width');
  assert.equal(layout.bodyWidth,layout.viewport[0],label+' body width');
  assert.equal(layout.menuScrollWidth,layout.menuWidth,label+' menu width');
  assert.equal(layout.scrollbarHeight,0,label+' horizontal scrollbar height');
 };
 const homeViews=[];
 for(const [width,height] of [[1280,720],[960,540],[600,800],[901,102]]){
  await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false},sid);
  const layout=await readHomeLayout();
  assert.deepEqual(layout.viewport,[width,height]);
  assertHomeFits(layout,width+'x'+height);
  homeViews.push(layout);
 }
 const hoverPoint=await evaluate(`(() => {
  const button = document.querySelector('#menu [data-act=settings]');
  button.scrollIntoView({ block: 'center', inline: 'nearest' });
  const rect = button.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
 })()`);
 await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...hoverPoint},sid);
 await waitFor(`(() => {
  const button = document.querySelector('#menu [data-act=settings]');
  return button.matches(':hover') && button.getAnimations().length === 0;
 })()`,'hover the last home menu button');
 const hoveredHome=await readHomeLayout();
 assertHomeFits(hoveredHome,'901x102 hovered menu');
 assert.ok(hoveredHome.menuScrollTop>0,'short home menu can scroll down to Settings');
 report.checks.push({name:'home fits four viewports and keeps vertical scrolling on hover',homeViews,hoveredHome});
 await screenshot('home-901px-no-horizontal-scroll');
 await evaluate('document.querySelector("#menu .left").scrollTop=0');
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false},sid);
 await click('#menu [data-act=settings]');await waitFor('document.getElementById("settings").open','settings opens');
 const bounds=async()=>evaluate('(()=>{const d=document.getElementById("settings"),r=d.getBoundingClientRect(),b=d.querySelector(".settings-actions button").getBoundingClientRect();return {viewport:[innerWidth,innerHeight],dialog:[r.x,r.y,r.width,r.height],done:[b.x,b.y,b.width,b.height],scroll:d.querySelector(".settings-scroll").scrollHeight}})()');
 for(const [w,h] of [[1280,720],[960,540]]){
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false},sid);
  const b=await bounds();assert.ok(b.dialog[1]>=0&&b.dialog[1]+b.dialog[3]<=h+1,'dialog fits');assert.ok(b.done[1]>=0&&b.done[1]+b.done[3]<=h,'done remains visible');
  report.checks.push({name:'settings fits '+w+'x'+h,bounds:b});await screenshot('settings-'+w+'x'+h);
 }
 await evaluate('document.querySelector("[data-setting=sensitivity]").focus()');
 await key('ArrowRight','ArrowRight');assert.equal(await evaluate('__W.settings.value.sensitivity'),1.05);
 for(let i=0;i<16;i++){await key('Tab','Tab');assert.equal(await evaluate('document.getElementById("settings").contains(document.activeElement)'),true)}
 report.checks.push({name:'native range arrow keys apply preferences and Tab stays in modal'});
 const change=await evaluate('(()=>{const W=__W;for(const [name,value] of Object.entries({volume:0.25,sensitivity:1.8,invertY:true,subtitleScale:1.5,subtitles:false,reduceMotion:true,reduceFlashes:true,gentle:true})){const e=document.querySelector("[data-setting="+name+"]");if(e.type==="checkbox")e.checked=value;else e.value=String(value);e.dispatchEvent(new Event("input",{bubbles:true}));}return {settings:W.settings.value,volume:W.audio.volume,sensitivity:W.player.sensitivity,invertY:W.player.invertY,reduceFlashes:W.world.reduceFlashes,subtitleHidden:document.getElementById("subtitle").hidden}})()');
 assert.equal(change.volume,.25);assert.equal(change.sensitivity,1.8);assert.equal(change.invertY,true);assert.equal(change.reduceFlashes,true);assert.equal(change.subtitleHidden,true);report.checks.push({name:'settings apply live',result:change});
 await evaluate('const sc=document.querySelector(".settings-scroll");sc.scrollTop=sc.scrollHeight');await screenshot('settings-comfort-options');
 await key('Escape','Escape');await waitFor('!document.getElementById("settings").open','Esc only closes settings');
 assert.equal(await evaluate('__W.session.state'),'menu');report.checks.push({name:'Escape closes dialog without entering gameplay',focus:await evaluate('document.activeElement.dataset.act')});
 await cdp.send('Page.reload',{},sid);await waitFor('Boolean(window.__W)&&document.getElementById("boot").style.display==="none"','reload',120000);
 const restored=await evaluate('__W.settings.value');assert.equal(restored.volume,.25);assert.equal(restored.sensitivity,1.8);assert.equal(restored.reduceFlashes,true);assert.equal(restored.gentle,true);
 assert.equal(await evaluate('__W.world.playerProxy.visible'),false,'no player is reflected in gentle mode');
 await evaluate('__W.settings.update({gentle:false})');assert.equal(await evaluate('__W.world.playerProxy.visible'),false,'no player is reflected in normal mode either');
 await evaluate('__W.settings.update({gentle:true})');assert.equal(await evaluate('__W.world.playerProxy.visible'),false);
 report.checks.push({name:'mirror remains empty regardless of gentle-mode setting',settings:restored});
 report.checks.push({name:'settings persist on reload',settings:restored});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false},sid);
 await click('#menu [data-act=pv]');await waitFor('__W.session.state==="pv"','trailer starts');
 await evaluate('__W.settings.update({gentle:false});__W.pv.shot=6;__W.pv.t=7;__W.pv.update(.1)');
 assert.equal(await evaluate('__W.world.bathRoom.ghost.visible'),true);
 await key('Escape','Escape');await waitFor('__W.session.state==="menu"','leave the ghost shot');
 assert.equal(await evaluate('__W.world.bathRoom.ghost.visible'),false);
 report.checks.push({name:'leaving the trailer immediately removes its bathroom ghost'});
 await click('#menu [data-act=pv]');await waitFor('__W.session.state==="pv"','trailer restarts');
 await evaluate('__W.pv.shot=8;__W.pv.t=6;__W.pv.update(.1)');
 await key('Escape','Escape');await waitFor('__W.session.state==="menu"','cancel final trailer fade');
 await evaluate('__W.settings.update({gentle:true})');
 await click('#menu [data-act=play]');await waitFor('__W.session.state==="play"&&document.pointerLockElement===__W.engine.renderer.domElement','native pointer lock');
 await new Promise(r=>setTimeout(r,1750));
 assert.equal(await evaluate('__W.session.state'),'play');
 assert.equal(await evaluate('document.getElementById("menu").classList.contains("hide")'),true,'old trailer cannot reopen the menu over active gameplay');
 report.checks.push({name:'cancelled trailer finish cannot bring its menu back over the next game'});
 report.checks.push({name:'trusted start acquires native canvas pointer lock',audio:await evaluate('__W.audio.ctx?.state')});
 await key('KeyW','w');
 await evaluate('window.dispatchEvent(new Event("blur"))');await waitFor('__W.session.state==="paused"&&!document.pointerLockElement','blur pauses');
 const paused=await evaluate('({t:__W.story.timeline.time,pos:__W.player.pos.toArray(),keys:__W.player.keys,vel:__W.player.vel.toArray()})');
 await new Promise(r=>setTimeout(r,250));const frozen=await evaluate('__W.story.timeline.time');assert.equal(frozen,paused.t);assert.deepEqual(paused.vel,[0,0,0]);report.checks.push({name:'blur freezes simulation and clears input',paused});
 await click('#paused [data-act=settings]');await waitFor('document.getElementById("settings").open','pause settings');
 const modeSwitch=await evaluate(`(() => {
  const checkbox = document.querySelector('[data-setting=gentle]');
  const set = value => { checkbox.checked=value;checkbox.dispatchEvent(new Event('input',{bubbles:true})); };
  set(false);__W.audio.heartbeat(3);__W.audio.screech();
  const old=__W.audio._scareBus;
  set(true);set(false);
  const result={context:__W.audio.ctx.state,state:__W.session.state,retired:__W.audio._scareBus===null,oldGenerationDisconnected:__W.audio._scareBus!==old};
  set(true);return result;
 })()`);
 assert.equal(modeSwitch.context,'suspended');assert.equal(modeSwitch.state,'paused');assert.equal(modeSwitch.oldGenerationDisconnected,true);assert.equal(modeSwitch.retired,true);
 report.checks.push({name:'comfort checkbox retires queued scare audio while the game stays paused',modeSwitch});
 await evaluate('document.querySelector("[data-setting=sensitivity]").focus()');await key('KeyF','f');await key('KeyW','w');await key('Escape','Escape');
 assert.equal(await evaluate('__W.session.state'),'paused');assert.equal(await evaluate('__W.player.flashOn'),false);report.checks.push({name:'settings keyboard events never drive game or resume'});
 await new Promise(r=>setTimeout(r,250));await key('Escape','Escape');await waitFor('__W.session.state==="play"&&Boolean(document.pointerLockElement)','Esc from focused pause-settings button re-locks');
 report.checks.push({name:'Escape after closing settings works from restored button focus'});
 await key('Escape','Escape');await waitFor('__W.session.state==="paused"&&!document.pointerLockElement','Escape pauses');await new Promise(r=>setTimeout(r,250));assert.equal(await evaluate('__W.session.state'),'paused');
 report.checks.push({name:'Escape releases lock and stays paused'});
 await click('#paused [data-act=resume]');await waitFor('__W.session.state==="play"&&Boolean(document.pointerLockElement)','resume before tab switch');
 const {targetId:otherTab}=await cdp.send('Target.createTarget',{url:'about:blank'});
 await cdp.send('Target.activateTarget',{targetId:otherTab});
 await waitFor('__W.session.state==="paused"&&!document.pointerLockElement','real tab switch pauses');
 const away=await evaluate('({hidden:document.hidden,state:__W.session.state,time:__W.story.timeline.time})');
 await cdp.send('Target.activateTarget',{targetId});await cdp.send('Target.closeTarget',{targetId:otherTab});
 await new Promise(r=>setTimeout(r,250));assert.equal(await evaluate('__W.session.state'),'paused');
 report.checks.push({name:'switching away from the real tab pauses and returning does not resume',away});
 await evaluate('window.__nativeLock=__W.engine.renderer.domElement.requestPointerLock;__W.engine.renderer.domElement.requestPointerLock=()=>Promise.reject(new DOMException("denied by fixture","NotAllowedError"))');
 await click('#paused [data-act=resume]');await waitFor('!__W.controls.pending','denial settles');assert.equal(await evaluate('__W.session.state'),'paused');assert.match(await evaluate('document.getElementById("pausehint").textContent'),/未能鎖定/);report.checks.push({name:'denied pointer lock remains paused with retry hint'});
 await evaluate('__W.engine.renderer.domElement.requestPointerLock=window.__nativeLock');
 await evaluate('__W.settings.update({gentle:false})');
 await click('#paused [data-act=resume]');await waitFor('__W.session.state==="play"&&Boolean(document.pointerLockElement)','resume for flashlight return test');
 await key('KeyF','f');assert.equal(await evaluate('__W.player.flashOn'),true);
 await evaluate('__W.story.onEnd()');await waitFor('__W.session.state==="end"','story end starts');await new Promise(r=>setTimeout(r,250));
 assert.equal(await evaluate('__W.player.flashOn'),true,'flashlight remains part of the ending shot until returning to menu');
 await new Promise(r=>setTimeout(r,6550));await waitFor('__W.session.state==="menu"','ending returns to menu');
 const menuFlash=await evaluate('({on:__W.player.flashOn,intensity:__W.player.flash.intensity})');
 assert.equal(menuFlash.on,false);assert.equal(menuFlash.intensity,0);
 await click('#menu [data-act=pv]');await waitFor('__W.session.state==="pv"','trailer starts after ending');assert.equal(await evaluate('__W.player.flashOn'),false);await key('Escape','Escape');await waitFor('__W.session.state==="menu"','exit the preview after ending');
 await click('#menu [data-act=play]');await waitFor('__W.session.state==="play"&&Boolean(document.pointerLockElement)','new game starts after ending');assert.equal(await evaluate('__W.player.flashOn'),false);
 report.checks.push({name:'ending does not carry flashlight illumination into menu, PV or a new game',menuFlash});
 await key('Escape','Escape');await waitFor('__W.session.state==="paused"&&!document.pointerLockElement','pause the new game after verifying the flashlight reset');
 await screenshot('pause-settings-result');
 await click('#paused [data-act=settings]');await waitFor('document.getElementById("settings").open','settings preview');
 await evaluate('const e=document.querySelector("[data-setting=subtitles]");e.checked=true;e.dispatchEvent(new Event("input",{bubbles:true}));');await key('Escape','Escape');
 await evaluate('__W.ui.subtitle("雨落咗成晚，條巷好似比平日更長。",10000);__W.ui.pausedOn(false);__W.ui.hudOn(true)');await screenshot('subtitle-large');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.consoleErrors,[]);
 const comfortPCM=await evaluate('('+comfortAudioProbe.toString()+')()');
 report.checks.push({name:'gentle switch cuts retired scare reverb and queued beats in rendered PCM',audio:comfortPCM});
 await cdp.send('Target.closeTarget',{targetId});console.log(JSON.stringify({out,checks:report.checks.length,errors:report.errors}));
}catch(e){report.failure=e.stack;process.exitCode=1;console.error(e)}finally{
 try{await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2))}catch(e){process.exitCode=1;console.error(e.message)}
 if(browser){try{await browser.cdp.send('Browser.close',{},undefined,5000)}catch{}browser.cdp.close();await browser.cleanup()}
 await new Promise(r=>run.server.close(r));
}

async function comfortAudioProbe() {
  const { AudioEngine } = await import(new URL('src/core/audio.js', location.href).href);
  const peak = (buffer, start, end) => {
    let value = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = Math.floor(start * buffer.sampleRate); i < Math.min(data.length, end * buffer.sampleRate); i++) value = Math.max(value, Math.abs(data[i]));
    }
    return value;
  };
  const render = async ({ heartbeat = false, toggle = false, scare = true, fresh = false } = {}) => {
    const sampleRate = 48000;
    const ctx = new OfflineAudioContext(2, sampleRate * (heartbeat ? 3 : 1.6), sampleRate);
    const audio = new AudioEngine();
    audio.ctx = ctx; audio.ready = true;
    audio.master = ctx.createGain(); audio.master.connect(ctx.destination);
    audio.reverb = ctx.createConvolver(); audio.reverb.normalize = false;
    // The source ends at .1s but its echo does not arrive until .75s.
    const impulse = ctx.createBuffer(2, sampleRate, sampleRate);
    for (let ch = 0; ch < 2; ch++) impulse.getChannelData(ch)[Math.floor(sampleRate * .75)] = 1;
    audio.reverb.buffer = impulse;
    audio.wet = ctx.createGain(); audio.wet.gain.value = .35;
    audio.reverb.connect(audio.wet); audio.wet.connect(audio.master);
    if (heartbeat) audio.heartbeat(3);
    else audio._tone({ freq: 880, dur: .05, gain: .3, send: 1, scare });
    const suspended = ctx.suspend(.2);
    const rendering = ctx.startRendering();
    await suspended;
    if (toggle) { audio.setGentle(true); audio.setGentle(false); }
    if (fresh) audio._tone({ freq: 880, dur: .05, gain: .3, send: 1, scare: true, delay: .1 });
    await ctx.resume();
    const buffer = await rendering;
    return { oldTail: peak(buffer, .7, 1.0), freshTail: peak(buffer, 1.0, 1.4), laterBeats: peak(buffer, .6, 2.8) };
  };
  const normal = await render();
  const retired = await render({ toggle: true });
  const ordinary = await render({ toggle: true, scare: false });
  const fresh = await render({ toggle: true, fresh: true });
  const beats = await render({ heartbeat: true });
  const canceledBeats = await render({ heartbeat: true, toggle: true });
  if (!(normal.oldTail > .001 && ordinary.oldTail > .001 && fresh.freshTail > .001 && beats.laterBeats > .001)) throw Error('Comfort audio probe has no audible control signal');
  if (!(retired.oldTail < 1e-7 && fresh.oldTail < 1e-7 && canceledBeats.laterBeats < 1e-7)) throw Error('Retired scare or reverb reached the rendered PCM');
  return { sampleRate: 48000, normal, retired, ordinary, fresh, beats, canceledBeats };
}
