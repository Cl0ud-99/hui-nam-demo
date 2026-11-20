import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from '../src/core/audio.js';

class Param {
  constructor() { this.value = 0; }
  setValueAtTime(v) { this.value = v; }
  linearRampToValueAtTime(v) { this.value = v; }
  exponentialRampToValueAtTime(v) { this.value = v; }
  setTargetAtTime(v) { this.value = v; }
  cancelScheduledValues() {}
}
class Node {
  constructor(ctx, kind) {
    this.kind = kind; this.outputs = new Set(); this.normalize = true;
    for (const p of ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param();
    ctx.nodes.push(this);
    if (['oscillator', 'source'].includes(kind)) ctx.sources.push(this);
  }
  connect(node) { this.outputs.add(node); return node; }
  disconnect() { this.outputs.clear(); }
  start(...args) { this.started = args; }
  stop(...args) { this.stopped = args; }
}
class Context {
  constructor() {
    this.nodes = []; this.sources = []; this.currentTime = 10; this.state = 'running'; this.sampleRate = 1000;
    this.destination = new Node(this, 'destination');
  }
  createGain() { return new Node(this, 'gain'); }
  createConvolver() { return new Node(this, 'convolver'); }
  createOscillator() { return new Node(this, 'oscillator'); }
  createBufferSource() { return new Node(this, 'source'); }
  createStereoPanner() { return new Node(this, 'panner'); }
  createBiquadFilter() { return new Node(this, 'filter'); }
  createDynamicsCompressor() { return new Node(this, 'compressor'); }
  createBuffer(channels, length) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: ch => data[ch] };
  }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}
function reaches(node, target, seen = new Set()) {
  if (node === target) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  return [...node.outputs].some(next => reaches(next, target, seen));
}
function engine() {
  const audio = new AudioEngine(); const ctx = new Context();
  audio.ctx = ctx; audio.master = ctx.createGain(); audio.master.connect(ctx.destination);
  audio.reverb = ctx.createConvolver(); audio.reverb.buffer = ctx.createBuffer(2, 40);
  audio.wet = ctx.createGain(); audio.wet.gain.value = .35;
  audio.reverb.connect(audio.wet); audio.wet.connect(audio.master);
  audio.noise = ctx.createBuffer(2, 30); audio.ready = true;
  return audio;
}
function scareSounds(audio) {
  audio.heartbeat(3); audio.screech(); audio.sting(); audio.buzzBurst(); audio.whisper({ scare: true });
}

test('gentle preference survives audio initialization and blocks all new scare sources', t => {
  const previous = globalThis.window;
  globalThis.window = { AudioContext: Context };
  const audio = new AudioEngine();
  t.after(() => { clearTimeout(audio._randomTimer); if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
  audio.setGentle(true); audio.init();
  const existing = audio.ctx.sources.length;
  scareSounds(audio);
  assert.equal(audio.ctx.sources.length, existing, 'muted scares never allocate or start sources');
  assert.equal(audio._scareBus, null);
  audio.clueDrip(0);
  assert.ok(audio.ctx.sources.length > existing, 'water cues remain available');
});

test('switching to gentle disconnects every scare dry path, queued note and reverb tail', () => {
  const audio = engine(), ctx = audio.ctx;
  scareSounds(audio);
  const scares = [...ctx.sources];
  const oldBus = audio._scareBus;
  assert.ok(scares.length > 10);
  assert.ok(scares.every(src => reaches(src, audio.master)));
  assert.ok(reaches(oldBus.reverb, audio.master), 'reverb has an audible output before retiring');
  assert.equal(oldBus.reverb.buffer, audio.reverb.buffer, 'the impulse buffer is reused');
  const count = ctx.sources.length;
  audio.water(true); audio.radioStatic(true); audio.clueDrip(0); audio.whisper();
  const ordinary = ctx.sources.slice(count);
  assert.ok(ordinary.every(src => reaches(src, audio.master)));
  const water = audio._water, radio = audio._radio;
  audio.setPaused(true); audio.setGentle(true);
  assert.equal(ctx.state, 'suspended', 'changing comfort mode never resumes audio');
  assert.equal(audio._scareBus, null);
  assert.equal(oldBus.dry.gain.value, 0);
  assert.ok(scares.every(src => !reaches(src, audio.master)));
  assert.equal(reaches(oldBus.reverb, audio.master), false, 'already convolved tails are also cut');
  assert.ok(ordinary.every(src => reaches(src, audio.master)));
  assert.equal(audio._water, water); assert.equal(audio._radio, radio);
  audio.setGentle(false); audio.setPaused(false);
  assert.ok(scares.every(src => !reaches(src, audio.master)), 'quick normal-mode return cannot revive old notes');
  const last = ctx.sources.length;
  audio.heartbeat(1);
  assert.notEqual(audio._scareBus, oldBus);
  assert.ok(ctx.sources.slice(last).every(src => reaches(src, audio.master)), 'fresh normal-mode scares work');
});

test('ordinary pause, volume and unchanged mode preserve the current scare generation', () => {
  const audio = engine();
  audio.heartbeat(1); const bus = audio._scareBus;
  audio.setPaused(true); audio.setVolume(.25); audio.setGentle(false); audio.setPaused(false);
  assert.equal(audio._scareBus, bus);
  assert.equal(audio.master.gain.value, .25);
  assert.ok(audio.ctx.sources.every(src => reaches(src, audio.master)), 'a normal pause does not drop scheduled beats');
  audio.setGentle(true);
  const count = audio.ctx.nodes.length;
  audio.setGentle(true); scareSounds(audio);
  assert.equal(audio.ctx.nodes.length, count, 'repeated gentle updates stay silent without new effects');
});
