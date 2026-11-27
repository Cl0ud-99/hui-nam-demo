import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

// Exercise the real boot code and UI/session wiring without requiring a GPU or art assets.
// Renderer, textures, audio output and room decoration are the only substituted boundaries.
const quality = "export const QUALITY={high:{label:'高',ao:true,refl:1},medium:{label:'中',ao:false,refl:0.55},low:{label:'低',ao:false,refl:0}};";
const modules = {
  engine:     "import * as THREE from 'three';" + quality +     "export class Engine { constructor(){this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera();this.quality='high';this.applied=[];this.grade={uniforms:{uGrain:{value:0.026}}};this.composer={render(){}};this.renderer={domElement:document.getElementById('canvas'),shadowMap:{},initTexture(){},compile(){},render(){},getPixelRatio(){return 1},info:{render:{calls:1,triangles:3},programs:[],reset(){}}};} setQuality(q){this.quality=QUALITY[q]?q:'high';this.applied.push(this.quality);return QUALITY[this.quality]} render(){} }",
  textures: "export const T={sets:{},art:{},env:null}; export async function loadTextures(tick){tick(1)};",
  materials: "export const M={};export function buildMaterials(){};",
  audio: "export class AudioEngine {constructor(){return new Proxy(this,{get:(t,k)=>k in t?t[k]:()=>{}})}setGentle(v){this.gentle=v}}",
  reflector: "import * as THREE from 'three'; export const WET_MATERIALS=[];export function wetify(){} export class PlanarReflector {constructor(){this.rt={texture:new THREE.Texture()};this.textureMatrix=new THREE.Matrix4()}setSize(){}update(){}}",
};
const rooms = {alley:['buildAlley',-8.4,8.4,6,14,0],shop:['buildShop',-4,4,-1,6,0],stairs:['buildStairs',-1.8,1.8,-6.6,-1,0],apartment:['buildApartment',-4,4,-1,6,3.6],bathroom:['buildBathroom',1.75,4,3.05,5.3,3.6]};
const bundle = await build({entryPoints:['src/main.js'],bundle:true,write:false,format:'iife',platform:'browser',logLevel:'silent',plugins:[{
  name:'game-boundaries', setup(api){
    api.onResolve({filter:/(?:engine|textures|materials|audio|reflector|alley|shop|stairs|apartment|bathroom)[.]js$/},args=>{
      const name=args.path.split('/').pop().replace('.js','');
      return {path:name,namespace:'game-boundary'};
    });
    api.onLoad({filter:/.*/,namespace:'game-boundary'},args=>{
      let contents=modules[args.path];
      if(!contents){
        const [name,x0,x1,z0,z1,y0]=rooms[args.path];
        const id=args.path==='apartment'?'apt':args.path==='bathroom'?'bath':args.path;
        contents="import * as THREE from 'three';export function "+name+"(W){W.room('"+id+"',"+JSON.stringify({x0,x1,z0,z1,y0})+");";
        if(id==='bath') contents+="let on=false;return {ghost:{visible:false},mirror:{mesh:new THREE.Object3D()},get tapOn(){return on},setTapOn(v){on=v}};";
        else if(id==='apt') contents+="const familyPhoto=new THREE.Mesh(new THREE.PlaneGeometry(.49,.31),new THREE.MeshBasicMaterial());W.root.add(familyPhoto);return {bedDoor:{setOpen(){}},familyPhoto};";
        else contents+="return {bedDoor:{setOpen(){}}};";
        contents+='}';
      }
      return {contents,loader:'js',resolveDir:process.cwd()};
    });
  }
}]});

test('real boot connects controls, F3, adaptive presets and pause to the game session', async () => {
  let now=0, nextId=0;
  const timers=new Map(), frames=[], errors=[];
  const events=new Map(), nodes=new Map();
  const event=(name,fn)=>{if(!events.has(name))events.set(name,[]);events.get(name).push(fn)};
  const emit=(name,e={})=>{for(const fn of events.get(name)||[])fn(e)};
  const node=(key)=>{
    if(nodes.has(key))return nodes.get(key);
    const classes=new Set(), handlers=new Map();
    const n={style:{},textContent:'',innerHTML:'',dataset:{},
      classList:{add(c){classes.add(c)},remove(c){classes.delete(c)},contains(c){return classes.has(c)},toggle(c,on){if(on===undefined)on=!classes.has(c);on?classes.add(c):classes.delete(c)}},
      addEventListener(type,fn){handlers.set(type,fn)},click(){handlers.get('click')?.({})},
      querySelector(sel){return node(key+' '+sel)},appendChild(){},
    };
    nodes.set(key,n);return n;
  };
  const buttons=['play','pv','quality','mode','help','resume','menu'].map(act=>{const n=node('button-'+act);n.dataset.act=act;return n});
  const document={pointerLockElement:null,getElementById:id=>node('#'+id),querySelector:node,querySelectorAll:()=>buttons,addEventListener:event,exitPointerLock(){this.pointerLockElement=null}};
  node('#canvas').requestPointerLock=()=>{document.pointerLockElement=node('#canvas');return Promise.resolve()};
  const storage=new Map([['huinam_quality','high']]);
  const context={document,location:{search:'',href:'http://localhost:8777/',reload(){}},URL,URLSearchParams,performance:{now:()=>now},
    console:{log(){},warn(){},error(...args){errors.push(args.join(' '))}},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    setTimeout(fn,ms){const id=++nextId;if(ms===60){queueMicrotask(fn)}else timers.set(id,{at:now+ms,fn});return id},
    clearTimeout(id){timers.delete(id)},addEventListener:event,requestAnimationFrame(fn){frames.push(fn)},
    innerWidth:800,innerHeight:450,devicePixelRatio:1,
  };
  context.window=context;context.self=context;
  vm.runInNewContext(bundle.outputFiles[0].text,context,{timeout:10000});
  for(let i=0;i<30&&!context.__W;i++)await new Promise(setImmediate);
  assert.ok(context.__W,errors.join('\n')||'game failed to finish boot');
  const W=context.__W;
  const advance=(count,ms=16)=>{for(let i=0;i<count;i++){
    now+=ms;
    for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn()}
    frames.shift()?.();
  }};
  buttons.find(b=>b.dataset.act==='mode').click();
  assert.equal(W.story.gentle,true);assert.equal(W.audio.gentle,true);assert.equal(node('#modelabel').textContent,'溫和');
  assert.equal(W.world.playerProxy.visible,false,'mirror remains empty in gentle mode');
  W.settings.update({gentle:false});assert.equal(W.audio.gentle,false);assert.equal(W.world.playerProxy.visible,false,'mirror remains empty in normal mode');
  W.settings.update({gentle:true});assert.equal(W.world.playerProxy.visible,false);
  buttons.find(b=>b.dataset.act==='play').click();
  await new Promise(setImmediate);
  assert.equal(W.session.state,'play');
  const photo=W.world.aptRoom.familyPhoto.userData.interact;
  assert.equal(photo.prompt,'睇相');assert.equal(photo.range,2.1);assert.equal(photo.enabled,false);
  W.world.setRoom('shop');assert.equal(W.story.flag.shop,true);
  emit('keydown',{code:'F3'});advance(50);
  assert.match(node('#perf').textContent,/fps/);
  advance(45,50);
  assert.equal(W.engine.applied.includes('medium'),true);
  assert.equal(W.engine.applied.includes('med'),false);
  assert.equal(node('#qlabel').textContent,'中');
  emit('keydown',{code:'KeyC'});assert.equal(W.player.candleOn,true);assert.equal(W.player.candleView.visible,true);assert.ok(W.player.candleLight.intensity>0);
  emit('keydown',{code:'KeyF'});assert.equal(W.player.flashOn,true);assert.equal(W.player.candleOn,false);assert.equal(W.player.candleView.visible,false);
  document.pointerLockElement=null;emit('pointerlockchange');advance(3);
  assert.equal(W.player.flashOn,true,'pausing retains the player flashlight');
  assert.equal(W.session.state,'paused');
  const time=W.story.timeline.time;advance(100,50);
  assert.equal(W.story.timeline.time,time);
  assert.equal(node('#paused').classList.contains('on'),true);
  emit('keydown',{code:'Escape',target:{closest(selector){return selector.includes('button') ? buttons.find(b=>b.dataset.act==='resume') : null}}});
  await new Promise(setImmediate);
  assert.equal(W.session.state,'play');
  assert.equal(node('#paused').classList.contains('on'),false);
  assert.equal(W.player.flashOn,true);assert.ok(W.player.flash.intensity>0,'resuming retains the beam');
  emit('keydown',{code:'KeyC'});assert.equal(W.player.candleOn,true);assert.equal(W.player.flashOn,false);
  W.story.onEnd();assert.equal(W.session.state,'end');assert.equal(W.player.candleOn,true,'keep normal end scene until its transition ends');
  advance(6500);assert.equal(W.session.state,'menu');assert.equal(W.player.flashOn,false);assert.equal(W.player.flash.intensity,0);assert.equal(W.player.candleOn,false);assert.equal(W.player.candleLight.intensity,0);assert.equal(W.player.candleView.visible,false);
  buttons.find(b=>b.dataset.act==='pv').click();assert.equal(W.session.state,'pv');assert.equal(W.player.flashOn,false);assert.equal(W.player.candleOn,false);
  emit('keydown',{code:'Escape'});assert.equal(W.session.state,'menu');
  buttons.find(b=>b.dataset.act==='play').click();await new Promise(setImmediate);
  assert.equal(W.session.state,'play');assert.equal(W.player.flashOn,false);
  assert.deepEqual(errors,[]);
});
