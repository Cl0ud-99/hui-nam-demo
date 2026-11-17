import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, QUALITY } from '../src/core/engine.js';
import { UI } from '../src/ui/ui.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { WebGLRenderTarget } from 'three';

function uiDocument() {
  const elements = new Map();
  return {
    querySelector(selector) {
      if (!elements.has(selector)) {
        const classes = new Set();
        elements.set(selector, {
          textContent: '',
          classList: {
            add: (value) => classes.add(value),
            remove: (value) => classes.delete(value),
            contains: (value) => classes.has(value),
            toggle(value, enabled = !classes.has(value)) {
              if (enabled) classes.add(value); else classes.delete(value);
              return enabled;
            },
          },
        });
      }
      return elements.get(selector);
    },
  };
}

function withDocument(t) {
  const original = globalThis.document;
  globalThis.document = uiDocument();
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  return new UI();
}

test('UI perf remains callable and updates the perf element', (t) => {
  const ui = withDocument(t);
  assert.equal(typeof ui.perf, 'function');
  ui.perfOn(true);
  ui.perf('60 fps');
  assert.equal(ui.perfEl.textContent, '60 fps');
  assert.equal(ui.perfEl.classList.contains('on'), true);
  ui.perfOn(false);
  assert.equal(ui.perfEl.classList.contains('on'), false);
});

test('UI pause keeps subtitle, objective and room time remaining', (t) => {
  const ui = withDocument(t);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  ui.subtitle('字幕', 1000);
  ui.objective('目標', 1500);
  ui.room('房間');
  t.mock.timers.tick(400);
  ui.setPaused(true);
  ui.setPaused(true);
  t.mock.timers.tick(10000);
  for (const element of [ui.subtitleEl, ui.objectiveEl, ui.roomEl]) {
    assert.equal(element.classList.contains('on'), true);
  }
  assert.equal(ui.paused.classList.contains('on'), true);
  ui.setPaused(false);
  t.mock.timers.tick(599);
  assert.equal(ui.subtitleEl.classList.contains('on'), true);
  t.mock.timers.tick(1);
  assert.equal(ui.subtitleEl.classList.contains('on'), false);
  assert.equal(ui.objectiveEl.classList.contains('on'), true);
  t.mock.timers.tick(500);
  assert.equal(ui.objectiveEl.classList.contains('on'), false);
  t.mock.timers.tick(2700);
  assert.equal(ui.roomEl.classList.contains('on'), false);
  ui.setPaused(true);
  ui.subtitle('暫停中更新', 200);
  ui.objective('短目標', 200);
  ui.objective('長目標');
  t.mock.timers.tick(1000);
  assert.equal(ui.subtitleEl.classList.contains('on'), true);
  ui.setPaused(false);
  t.mock.timers.tick(200);
  assert.equal(ui.subtitleEl.classList.contains('on'), false);
  assert.equal(ui.objectiveEl.classList.contains('on'), true);
});

test('Engine quality normalizes aliases and keeps composer targets at renderer resolution', (t) => {
  const originalWindow = globalThis.window;
  globalThis.window = { innerWidth: 1000, innerHeight: 600, devicePixelRatio: 2 };
  t.after(() => {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  });
  let pixelRatio = 1.5;
  const renderer = {
    setPixelRatio(value) { pixelRatio = value; },
    getPixelRatio: () => pixelRatio,
    setSize() {},
  };
  const target = new WebGLRenderTarget(1000, 600);
  const composer = new EffectComposer(renderer, target);
  t.after(() => composer.dispose());
  const engine = Object.assign(Object.create(Engine.prototype), {
    renderer, composer,
    camera: { updateProjectionMatrix() {} },
    _size: { set() {} },
    gtao: {}, smaa: {}, bloom: {},
    grade: { uniforms: { uRes: { value: null } } },
  });
  for (const [input, expected] of [['medium', 'medium'], ['med', 'medium'], ['low', 'low'], ['nope', 'high'], ['__proto__', 'high']]) {
    assert.equal(engine.setQuality(input), QUALITY[expected]);
    assert.equal(engine.quality, expected);
    assert.equal(engine.gtao.enabled, QUALITY[expected].ao);
    assert.equal(engine.smaa.enabled, QUALITY[expected].smaa);
    assert.equal(renderer.getPixelRatio(), QUALITY[expected].pixelRatio);
    assert.equal(composer.renderTarget1.width, 1000 * renderer.getPixelRatio());
    assert.equal(composer.renderTarget1.height, 600 * renderer.getPixelRatio());
    assert.deepEqual(engine.grade.uniforms.uRes.value, [1000 * renderer.getPixelRatio(), 600 * renderer.getPixelRatio()]);
  }
  renderer.setPixelRatio(0.8);
  window.innerWidth = 800;
  window.innerHeight = 500;
  engine.resize();
  assert.equal(composer.renderTarget1.width, 640);
  assert.equal(composer.renderTarget1.height, 400);
});
