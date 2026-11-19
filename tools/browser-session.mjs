import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export class CDP {
  constructor(url) {
    this.socket = new WebSocket(url); this.id = 0; this.pending = new Map(); this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('CDP connection timeout')), 10000);
      this.socket.onopen = () => { clearTimeout(timer); resolve(); };
      this.socket.onerror = () => { clearTimeout(timer); reject(Error('CDP connection failed')); };
    });
    this.socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id); this.pending.delete(m.id); clearTimeout(p.timer);
        m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
      } else for (const f of this.listeners.get(m.method) || []) f(m.params, m.sessionId);
    };
    this.socket.onclose = () => this.cancel();
  }
  send(method, params = {}, sessionId, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => { this.pending.delete(id); reject(Error('CDP timeout: ' + method)); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  async evaluate(session, expression, timeout = 30000) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, session, timeout);
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
  cancel() { for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(Error('CDP closed')); } this.pending.clear(); }
  close() { this.cancel(); this.socket.close(); }
}

export async function launchBrowser({ hideScrollbars = true } = {}) {
  const choices = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
  let executable;
  for (const file of choices) { try { await fs.access(file); executable = file; break; } catch {} }
  if (!executable) throw Error('Chrome not found; set CHROME_PATH');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'huinam-webgl-'));
  const proc = spawn(executable, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--window-size=1280,720', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    ...(hideScrollbars ? ['--hide-scrollbars'] : []),
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--force-device-scale-factor=1', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' });
  let spawnError; proc.on('error', e => { spawnError = e; });
  const cleanup = async () => {
    if (proc.exitCode === null) {
      await new Promise(resolve => { const timer = setTimeout(resolve, 2000); proc.once('exit', () => { clearTimeout(timer); resolve(); }); proc.kill(); });
    }
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }).catch(() => {});
  };
  try {
    for (let i = 0; i < 200; i++) {
      if (spawnError) throw spawnError;
      if (proc.exitCode !== null) throw Error('Chrome exited during launch');
      try {
        const [port, suffix] = (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/);
        if (port && suffix) { const cdp = new CDP('ws://127.0.0.1:' + port + suffix); await cdp.ready; return { cdp, cleanup }; }
      } catch (e) { if (e.message?.startsWith('CDP')) throw e; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Chrome startup timeout');
  } catch (e) { await cleanup(); throw e; }
}

export const fixedSeed =   "(() => { let a=1234; Math.random=()=>{a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296}; })();";
