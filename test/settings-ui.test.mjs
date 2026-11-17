import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, SETTINGS_KEY, Settings } from '../src/core/settings.js';
import { UI } from '../src/ui/ui.js';

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

class Element {
  constructor(dataset = {}, type = '') {
    this.dataset = dataset;
    this.type = type;
    this.value = '';
    this.checked = false;
    this.hidden = false;
    this.open = false;
    this.isConnected = true;
    this.textContent = '';
    this.innerHTML = '';
    this.style = { setProperty(name, value) { this[name] = value; } };
    this.attributes = {};
    this.listeners = new Map();
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, force = !this.classes.has(name)) => {
        if (force) this.classes.add(name); else this.classes.delete(name);
        return force;
      },
    };
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
  dispatch(type, event = {}) {
    const dispatched = { stopPropagation() {}, stopImmediatePropagation() {}, ...event };
    for (const listener of this.listeners.get(type) || []) listener(dispatched);
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus(options) { this.focusOptions = options; this.focusCount = (this.focusCount || 0) + 1; }
  prepend(element) { this.children = [element, ...(this.children || [])]; }
  scrollIntoView(options) { this.scrollOptions = options; }
  click() { this.dispatch('click'); }
}

function uiHarness(t) {
  const originalDocument = globalThis.document;
  const nodes = new Map();
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector);
  };
  const controls = [
    ['volume', 'range'], ['sensitivity', 'range'], ['invertY', 'checkbox'],
    ['subtitleScale', 'select-one'], ['subtitles', 'checkbox'],
    ['reduceMotion', 'checkbox'], ['reduceFlashes', 'checkbox'], ['gentle', 'checkbox'],
  ].map(([name, type]) => new Element({ setting: name }, type));
  const outputs = ['volume', 'sensitivity'].map((name) => new Element({ settingOutput: name }));
  const buttons = ['settings', 'help'].map((act) => new Element({ act }));
  const dialog = node('#settings');
  const scroll = node('.settings-scroll');
  const controlsHelp = node('#settings-controls');
  dialog.querySelectorAll = (selector) => selector === '[data-setting]' ? controls
    : selector === '[data-setting-output]' ? outputs : [];
  dialog.querySelector = (selector) => selector === '.settings-scroll' ? scroll
    : selector === '#settings-controls' ? controlsHelp : null;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatch('close'); };
  const document = {
    querySelector: node,
    querySelectorAll: (selector) => selector === '[data-act="settings"], [data-act="help"]' ? buttons : [],
    createElement: () => new Element(),
    documentElement: node('html'),
  };
  globalThis.document = document;
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });
  return { ui: new UI(), controls, outputs, buttons, dialog, scroll, controlsHelp, document };
}

test('settings defaults, persists changes, reloads, and notifies only on change', () => {
  const storage = memoryStorage();
  const settings = new Settings(storage);
  assert.deepEqual({ ...settings.value }, DEFAULT_SETTINGS);
  const seen = [];
  const unsubscribe = settings.subscribe((value) => seen.push(value));
  settings.update({ volume: 0.4, invertY: true, subtitleScale: 1.25 });
  settings.update({ volume: 0.4 });
  assert.equal(seen.length, 1);
  assert.deepEqual(JSON.parse(storage.values.get(SETTINGS_KEY)), settings.value);
  assert.deepEqual({ ...new Settings(storage).value }, settings.value);
  unsubscribe();
  settings.update({ gentle: true });
  assert.equal(seen.length, 1);
});

test('settings reject malformed values and ignore unknown or prototype keys', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ volume: 4, sensitivity: 0, subtitleScale: 2, subtitles: 'no', __proto__: { gentle: true } }) });
  const settings = new Settings(storage);
  assert.equal(settings.value.volume, 1);
  assert.equal(settings.value.sensitivity, 0.25);
  assert.equal(settings.value.subtitleScale, 1);
  assert.equal(settings.value.subtitles, true);
  assert.equal(settings.value.gentle, false);
  const previous = settings.value;
  settings.update({ volume: NaN, sensitivity: Infinity, gentle: 'yes', constructor: true });
  assert.deepEqual({ ...settings.value }, { ...previous });
  settings.update(JSON.parse('{"__proto__":{"gentle":true},"unknown":true,"volume":0.6}'));
  assert.equal(settings.value.volume, 0.6);
  assert.equal(settings.value.gentle, false);
  assert.equal(Object.getPrototypeOf(settings.value), Object.prototype);
});

test('settings migrate legacy gentle preference without replacing other saved values', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ volume: 0.3 }), huinam_gentle: '1' });
  const settings = new Settings(storage);
  assert.equal(settings.value.gentle, true);
  assert.equal(settings.value.volume, 0.3);
  assert.equal(JSON.parse(storage.values.get(SETTINGS_KEY)).gentle, true);
  const explicit = new Settings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ gentle: false }), huinam_gentle: '1' }));
  assert.equal(explicit.value.gentle, false);
});

test('settings remain usable when storage access fails', () => {
  const unavailable = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const settings = new Settings(unavailable);
  assert.equal(settings.value.volume, 0.85);
  assert.equal(settings.update({ volume: 0.2 }).volume, 0.2);
});

test('settings UI synchronizes controls and applies subtitle preferences immediately', (t) => {
  const { ui, controls, outputs, document } = uiHarness(t);
  const settings = new Settings(memoryStorage());
  ui.bindSettings(settings);
  const control = (name) => controls.find((item) => item.dataset.setting === name);
  assert.equal(control('volume').value, '0.85');
  assert.equal(control('invertY').checked, false);
  assert.equal(outputs.find((item) => item.dataset.settingOutput === 'volume').textContent, '85%');

  control('volume').value = '0.42';
  control('volume').dispatch('input');
  assert.equal(settings.value.volume, 0.42);
  assert.equal(outputs.find((item) => item.dataset.settingOutput === 'volume').textContent, '42%');
  control('gentle').checked = true;
  control('gentle').dispatch('change');
  assert.equal(settings.value.gentle, true);
  assert.equal(document.querySelector('#modelabel').textContent, '溫和');

  control('subtitleScale').value = '1.5';
  control('subtitleScale').dispatch('change');
  assert.equal(settings.value.subtitleScale, 1.5);
  assert.equal(document.documentElement.style['--subtitlesize'], '1.5');
  assert.equal(ui.subtitleEl.hidden, false);
  control('subtitles').checked = false;
  control('subtitles').dispatch('change');
  assert.equal(ui.subtitleEl.hidden, true);

  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  ui.subtitle('限時字幕', 1000);
  assert.equal(ui._timers.sub.active, true);
  control('subtitles').checked = true;
  control('subtitles').dispatch('change');
  assert.equal(ui.subtitleEl.hidden, false);
  t.mock.timers.tick(1000);
  assert.equal(ui._timers.sub.active, false);
  assert.equal(ui.subtitleEl.classList.contains('on'), false);
});

test('settings dialog opens from its controls and returns focus on close', (t) => {
  const { ui, buttons, dialog, scroll, controlsHelp } = uiHarness(t);
  ui.bindSettings(new Settings(memoryStorage()));
  const settingsButton = buttons.find((button) => button.dataset.act === 'settings');
  settingsButton.click();
  assert.equal(dialog.open, true);
  dialog.close();
  assert.equal(settingsButton.focusCount, 1);
  assert.deepEqual(settingsButton.focusOptions, { preventScroll: true });

  const helpButton = buttons.find((button) => button.dataset.act === 'help');
  helpButton.click();
  assert.equal(dialog.open, true);
  assert.equal(controlsHelp.focusCount, 1);
  assert.equal(scroll.scrollTop, 0);
  dialog.close();
  assert.equal(helpButton.focusCount, 1);
});

test('interaction prompts treat copy as text rather than HTML', (t) => {
  const { ui } = uiHarness(t);
  ui.prompt('<img src=x onerror=alert(1)>');
  assert.equal(ui.promptEl.textContent, '<img src=x onerror=alert(1)>');
  assert.equal(ui.promptEl.innerHTML, '');
  assert.equal(ui.promptEl.children[0].textContent, 'E');
});
