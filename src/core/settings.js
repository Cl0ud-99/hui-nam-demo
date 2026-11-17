export const SETTINGS_KEY = 'huinam_settings';
const LEGACY_GENTLE_KEY = 'huinam_gentle';

export const DEFAULT_SETTINGS = Object.freeze({
  volume: 0.85,
  sensitivity: 1,
  invertY: false,
  subtitleScale: 1,
  subtitles: true,
  reduceMotion: false,
  reduceFlashes: false,
  gentle: false,
});

const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Copy only known own properties; malformed values retain the previous safe value.
export function normalizeSettings(input, previous = DEFAULT_SETTINGS) {
  const source = record(input) ? input : {};
  const result = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const value = owns(source, key) ? source[key] : undefined;
    const fallback = owns(previous, key) ? previous[key] : DEFAULT_SETTINGS[key];
    if (key === 'volume' || key === 'sensitivity') {
      const min = key === 'volume' ? 0 : 0.25;
      const max = key === 'volume' ? 1 : 3;
      result[key] = typeof value === 'number' && Number.isFinite(value)
        ? Math.min(max, Math.max(min, value)) : fallback;
    } else if (key === 'subtitleScale') {
      result[key] = [1, 1.25, 1.5].includes(value) ? value : fallback;
    } else {
      result[key] = typeof value === 'boolean' ? value : fallback;
    }
  }
  return Object.freeze(result);
}

function defaultStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

export class Settings {
  constructor(storageOrOptions) {
    this._storage = storageOrOptions === undefined ? defaultStorage()
      : record(storageOrOptions) && owns(storageOrOptions, 'storage')
        ? storageOrOptions.storage : storageOrOptions;
    this._listeners = new Set();
    this._value = DEFAULT_SETTINGS;
    this.load();
  }

  get value() { return this._value; }

  load() {
    let saved = null;
    let legacy = null;
    try { saved = JSON.parse(this._storage?.getItem(SETTINGS_KEY) ?? 'null'); } catch { /* Storage may be unavailable or corrupt. */ }
    try { legacy = this._storage?.getItem(LEGACY_GENTLE_KEY); } catch { /* Keep defaults when storage is blocked. */ }
    const value = normalizeSettings(saved);
    const migrate = (!record(saved) || !owns(saved, 'gentle') || typeof saved.gentle !== 'boolean')
      && ['1', '0', 'true', 'false'].includes(legacy);
    this._replace(migrate ? normalizeSettings({ gentle: legacy === '1' || legacy === 'true' }, value) : value);
    if (migrate) this.persist();
    return this._value;
  }

  persist() {
    try {
      if (!this._storage?.setItem) return false;
      this._storage.setItem(SETTINGS_KEY, JSON.stringify(this._value));
      return true;
    } catch { return false; }
  }

  update(partial) {
    const next = normalizeSettings(partial, this._value);
    if (Object.keys(DEFAULT_SETTINGS).every((key) => next[key] === this._value[key])) return this._value;
    this._value = next;
    this.persist();
    for (const listener of this._listeners) listener(this._value);
    return this._value;
  }

  _replace(next) {
    const changed = Object.keys(DEFAULT_SETTINGS).some((key) => next[key] !== this._value[key]);
    this._value = next;
    if (changed) for (const listener of this._listeners) listener(this._value);
  }

  subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('Settings subscriber must be a function');
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }
}
