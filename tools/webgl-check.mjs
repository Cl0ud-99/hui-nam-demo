import fs from 'node:fs/promises';
import path from 'node:path';
import { start } from '../server.js';
import { launchBrowser, fixedSeed } from './browser-session.mjs';
const args=process.argv.slice(2);const arg=(key,def)=>{const i=args.indexOf('--'+key);return i<0?def:args[i+1]};
const output=path.resolve(arg('out','../hui-nam-round2-evidence/baseline-high.json'));
const root=path.resolve(arg('root','.'));const quality=arg('quality','high');
const samples=Number(arg('frames','120'));
const failAsset=arg('fail-asset',null);
const visual=args.includes('--visual');
const report={root,quality,samples,visual,viewport:[1280,720],errors:[],consoleErrors:[],failedRequests:[],rooms:[]};
const server=await start({root,port:0,open:false});let browser;
try {
 browser=await launchBrowser();const {cdp}=browser;
 report.browser=await cdp.send('Browser.getVersion');
 const info=await cdp.send('SystemInfo.getInfo');report.gpu={devices:info.gpu.devices,auxAttributes:info.gpu.auxAttributes};
 const {targetId}=await cdp.send('Target.createTarget',{url:'about:blank'});
 const {sessionId:sid}=await cdp.send('Target.attachToTarget',{targetId,flatten:true});
 for(const method of ['Page.enable','Runtime.enable','Network.enable'])await cdp.send(method,{},sid);
 cdp.on('Runtime.exceptionThrown',(p,s)=>{if(s===sid)report.errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text)});
 cdp.on('Runtime.consoleAPICalled',(p,s)=>{if(s===sid&&p.type==='error')report.consoleErrors.push(p.args.map(a=>a.value||a.description).join(' '))});
 cdp.on('Network.responseReceived',(p,s)=>{if(s===sid&&p.response.status>=400)report.failedRequests.push({url:p.response.url,status:p.response.status})});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false},sid);
 await cdp.send('Network.setCacheDisabled',{cacheDisabled:true},sid);
 if(failAsset)await cdp.send('Network.setBlockedURLs',{urls:['*'+failAsset]},sid);
 if(visual){
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/dist/bundle.js',requestStage:'Response'}]},sid);
  cdp.on('Fetch.requestPaused',async(p,s)=>{
   if(s!==sid)return;
   try{
    const r=await cdp.send('Fetch.getResponseBody',{requestId:p.requestId},sid);
    let source=r.base64Encoded?Buffer.from(r.body,'base64').toString('utf8'):r.body;
    const marker='const world = new World(scene, engine);';
    if(!source.includes(marker))throw Error('visual seed marker missing');
    const u0=source.indexOf('function generateUUID() {');
    const u1=source.indexOf('\n  }',u0);
    const uuid=source.slice(u0,u1);
    if((uuid.match(/Math[.]random[(][)]/g)||[]).length!==4)throw Error('UUID random boundary mismatch');
    source=source.slice(0,u0)+uuid.replaceAll('Math.random()','globalThis.__uuidRandom()')+source.slice(u1);
    const uuidSeed=fixedSeed.replace('Math.random=','globalThis.__uuidRandom=');
    source=uuidSeed+'\n'+source.replace(marker,fixedSeed+'\n'+marker);
    await cdp.send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/javascript'}],body:Buffer.from(source).toString('base64')},sid);
   }catch(e){report.errors.push(e.message);await cdp.send('Fetch.failRequest',{requestId:p.requestId,errorReason:'Failed'},sid).catch(()=>{});}
  });
 }
 await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:fixedSeed+(visual?'window.__manual=true;':'')+  "window.__bench={longTasks:[],uploads:{}};for(const C of [WebGLRenderingContext,WebGL2RenderingContext])for(const name of ['texImage2D','texSubImage2D','texStorage2D']){const fn=C.prototype[name];C.prototype[name]=function(...args){__bench.uploads[name]=(__bench.uploads[name]||0)+1;return fn.apply(this,args)}};new PerformanceObserver(l=>{for(const e of l.getEntries())__bench.longTasks.push({start:e.startTime,duration:e.duration})}).observe({type:'longtask',buffered:true});"},sid);
 console.log('Loading '+quality+' at '+server.url);
 await cdp.send('Page.navigate',{url:server.url+'?quality='+quality+'&story=1&shot=-3.4,1.62,11.25,1.2,2.5,6.2'},sid);
 const deadline=Date.now()+120000;let ready=false;
 while(Date.now()<deadline){
  const status=await cdp.evaluate(sid,"({ready:Boolean(window.__W),error:document.getElementById('boot')?.textContent})",120000);
  if(status.ready){ready=true;break}
  if(status.error?.includes('載入失敗'))throw Error(status.error);
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 if(!ready)throw Error('Game boot timeout');
 report.boot=await cdp.evaluate(sid,  "(() => { window.__manual=true;const W=__W;const gl=W.engine.renderer.getContext();const dbg=gl.getExtension('WEBGL_debug_renderer_info');return {readyMs:performance.getEntriesByName('huinam:ready')[0]?.startTime||performance.now(),marks:performance.getEntriesByType('mark').filter(e=>e.name.startsWith('huinam:')).map(e=>({name:e.name,ms:e.startTime})),webgl:gl.getParameter(gl.VERSION),renderer:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),resources:performance.getEntriesByType('resource').map(e=>({name:new URL(e.name).pathname,bytes:e.transferSize,encoded:e.encodedBodySize,duration:e.duration})),heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null,longTasks:__bench.longTasks,uploadCounts:window.__bench.uploads,programs:W.engine.renderer.info.programs.length,programDetails:W.engine.renderer.info.programs.map(p=>({name:p.name,cacheKey:String(p.cacheKey),usedTimes:p.usedTimes})),textures:W.engine.renderer.info.memory.textures,geometries:W.engine.renderer.info.memory.geometries,contextLost:gl.isContextLost()};})()");
 await fs.mkdir(path.dirname(output),{recursive:true});
 const views=[['alley',[-3.4,1.62,11.25],[1.2,2.5,6.2]],['shop',[0,1.62,5.2],[0,1.35,-0.4]],['counter',[-0.55,1.65,4.0],[-0.55,0.72,2.75],'shop'],['drawers',[-0.65,2.05,1.8],[-2.55,1.45,5.2],'shop'],['stairs',[0,1.6,-1.4],[0,2.6,-6.2]],['apt',[-0.2,5.2,2.4],[-3.6,5,0.2]],['bath',[2.6,5.2,4.6],[2.45,4.95,3.2]],['bath-detail',[1.78,4.95,3.85],[2.5,4.55,3.45],'bath'],['heater-detail',[2.75,5.25,3.95],[3.9,5.18,3.45],'bath'],['mirror-shadow',[2.45,5.15,4.8],[2.45,4.92,3.095],'bath']];
 for(const [name,pos,look,roomOverride] of views){
  const room=roomOverride||name;
  console.log('Measure '+room);
  const result=await cdp.evaluate(sid,   '(async()=>{const {world,engine,camera}=__W;window.__manual=true;camera.position.set('+pos.join(',')+');camera.lookAt('+look.join(',')+');camera.updateMatrixWorld();world.setRoom('+JSON.stringify(room)+');const p0=engine.renderer.info.programs.length;const frames=[],renderMs=[],calls=[],tris=[];let prev=performance.now();for(let i=0;i<'+(samples+24)+';i++){await new Promise(requestAnimationFrame);const a=performance.now();world.update(1/60,11,camera);engine.render(0);const b=performance.now();frames.push(b-prev);renderMs.push(b-a);calls.push(engine.renderer.info.render.calls);tris.push(engine.renderer.info.render.triangles);prev=b;}return {room:world.currentRoom,programsBefore:p0,programsAfter:engine.renderer.info.programs.length,transitionMs:frames[0],frames:frames.slice(24),renderMs:renderMs.slice(24),calls:Math.max(...calls),triangles:Math.max(...tris),textures:engine.renderer.info.memory.textures,geometries:engine.renderer.info.memory.geometries,contextLost:engine.renderer.getContext().isContextLost()};})()',60000);
  const stats=a=>{a=[...a].sort((x,y)=>x-y);const q=p=>a[Math.min(a.length-1,Math.floor(p*a.length))];return {p50:q(.5),p95:q(.95),p99:q(.99),max:a[a.length-1],over33:a.filter(v=>v>33.34).length}};
  report.rooms.push({...result,frameStats:stats(result.frames),cpuStats:stats(result.renderMs)});
  const mirrorView = name === 'mirror-shadow';
  if(visual){const proxySetup=name==='mirror-shadow' ? "__W.world.playerProxy.visible=true;__W.world.playerProxy.position.set(2.45,3.6,4.25);__W.world.playerProxy.rotation.y=0;" : "__W.world.playerProxy.visible=false;";await cdp.evaluate(sid,"for(const id of ['menu','boot','hud','paused','endcard','fade','grain']){const el=document.getElementById(id);if(el)el.style.display='none'};Math.random=()=>0.5;__W.engine.grade.uniforms.uGrain.value=0;"+proxySetup+"__W.world._reflTick=5;for(const m of __W.world.mirrors){m.refl.enabled=true;m.refl.update(__W.camera)}");}
  await cdp.evaluate(sid,'__W.ui.fadeInstant(0);__W.ui.menuShow(false);__W.ui.hudOn(false);__W.camera.updateMatrixWorld();__W.world.update(0,11,__W.camera);'+(mirrorView?'__W.world.playerProxy.visible=true;__W.world.playerProxy.position.set(2.45,3.6,4.25);__W.world.playerProxy.rotation.y=0.15;__W.world._reflTick=5;for(const m of __W.world.mirrors){m.refl.enabled=true;m.refl.update(__W.camera);}':'')+'__W.engine.grade.uniforms.uTime.value=11;__W.engine.render(0)');
  const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sid);
  await fs.writeFile(path.join(path.dirname(output),path.basename(output,'.json')+'-'+name+'.png'),Buffer.from(shot.data,'base64'));
  await fs.writeFile(output,JSON.stringify(report,null,2));
 }
 await cdp.send('Target.closeTarget',{targetId});
 if(report.errors.length||report.consoleErrors.length||report.failedRequests.length||report.rooms.some(r=>r.contextLost))process.exitCode=1;
 console.log(JSON.stringify({output,bootMs:report.boot.readyMs,renderer:report.boot.renderer,errors:report.errors,failedRequests:report.failedRequests,rooms:report.rooms.map(r=>({room:r.room,frame:r.frameStats,cpu:r.cpuStats,programs:[r.programsBefore,r.programsAfter],calls:r.calls}))}));
} catch(e){report.fatal=e.stack;process.exitCode=1;console.error(e)}finally{
 try { await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)); }
 catch(e){process.exitCode=1;console.error('Could not save measurement: '+e.message)}
 if(browser){try{await browser.cdp.send('Browser.close',{},undefined,5000)}catch{}browser.cdp.close();await browser.cleanup()}
 await new Promise(resolve=>server.server.close(resolve));
}
