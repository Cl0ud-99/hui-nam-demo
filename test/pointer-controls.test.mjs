import test from 'node:test';
import assert from 'node:assert/strict';
import { PointerControls } from '../src/core/pointer-controls.js';

class Events {
  handlers = new Map();
  addEventListener(type, fn) { if (!this.handlers.has(type)) this.handlers.set(type, []); this.handlers.get(type).push(fn); }
  emit(type) { for (const fn of this.handlers.get(type) || []) fn(); }
}
function fixture() {
  const document = Object.assign(new Events(), { hidden: false, pointerLockElement: null });
  const window = new Events(), canvas = Object.assign(new Events(), { focus() {} });
  document.exitPointerLock = () => { document.pointerLockElement = null; document.emit('pointerlockchange'); };
  const session = { state: 'paused', story: { flag: { ended: false } }, player: { enabled: false }, setState(s) { this.state = s; this.player.enabled = s === 'play' && !this.story.flag.ended; } };
  const hints=[];const ui={pauseHint:s=>hints.push(s),clickHint(){},prompt(){}};
  let now=1000;
  const controls=new PointerControls({canvas,session,ui,document,window,now:()=>now});
  return {document,window,canvas,session,controls,hints,tick:ms=>now+=ms};
}

test('resume remains paused until the canvas owns pointer lock', async () => {
  const g=fixture();let finish;
  g.canvas.requestPointerLock=()=>new Promise(resolve=>{finish=resolve});
  const result=g.controls.resume();
  assert.equal(g.session.state,'paused');assert.equal(g.controls.pending,true);
  g.document.pointerLockElement=g.canvas;g.document.emit('pointerlockchange');finish();
  assert.equal(await result,true);assert.equal(g.session.state,'play');assert.equal(g.controls.pending,false);
});

test('raw input unsupported falls back once; denial stays paused with a retry message', async () => {
  const g=fixture();let calls=0;
  g.canvas.requestPointerLock=(options)=>{
    calls++;if(options)return Promise.reject(Object.assign(Error('raw unsupported'),{name:'NotSupportedError'}));
    g.document.pointerLockElement=g.canvas;return Promise.resolve();
  };
  assert.equal(await g.controls.resume(),true);assert.equal(calls,2);
  g.controls.pause();g.canvas.requestPointerLock=()=>Promise.reject(Object.assign(Error('denied'),{name:'NotAllowedError'}));
  assert.equal(await g.controls.resume(),false);assert.equal(g.session.state,'paused');
  assert.match(g.hints.at(-1),/未能鎖定滑鼠/);
});

test('Esc releasing lock pauses once without re-locking on that same key', async () => {
  const g=fixture();g.session.state='play';g.document.pointerLockElement=g.canvas;
  g.document.exitPointerLock();
  assert.equal(g.session.state,'paused');
  let calls=0;g.canvas.requestPointerLock=()=>{calls++;g.document.pointerLockElement=g.canvas;return Promise.resolve()};
  assert.equal(await g.controls.resume({fromEscape:true}),false);assert.equal(calls,0);
  g.tick(250);assert.equal(await g.controls.resume({fromEscape:true}),true);
});

test('focus loss and hidden tabs pause without auto-resuming on return', () => {
  const g=fixture();g.session.state='play';g.document.pointerLockElement=g.canvas;
  g.window.emit('blur');assert.equal(g.session.state,'paused');assert.equal(g.document.pointerLockElement,null);
  g.session.state='play';g.document.hidden=true;g.document.emit('visibilitychange');assert.equal(g.session.state,'paused');
  g.document.hidden=false;g.document.emit('visibilitychange');assert.equal(g.session.state,'paused');
});

test('resuming an interrupted ending advances its timeline without locking input', async () => {
  const g=fixture();g.session.story.flag.ended=true;let locks=0;
  g.canvas.requestPointerLock=()=>{locks++;return Promise.resolve()};
  assert.equal(await g.controls.resume(),true);assert.equal(g.session.state,'play');assert.equal(locks,0);
});

test('a late lock acquisition after a pause request cannot restart the game', async () => {
  const g=fixture();let finish;
  g.canvas.requestPointerLock=()=>new Promise(resolve=>{finish=resolve});
  const result=g.controls.resume();g.controls.pause();
  g.document.pointerLockElement=g.canvas;g.document.emit('pointerlockchange');finish();
  assert.equal(await result,false);assert.equal(g.session.state,'paused');assert.equal(g.document.pointerLockElement,null);
});
