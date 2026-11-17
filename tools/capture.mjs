// tools/capture.mjs — 零依赖 CDP 截图工具（headless Chrome）
//
// 用法:
//   node tools/capture.mjs --out shots/alley.png --url "http://localhost:8777/?shot=-3.4,1.95,11.6,1.2,2.5,6.2"
//   node tools/capture.mjs --out shots/x.png --url "http://localhost:8777/" --eval "__manual=true" \
//        --eval "__W.camera.position.set(...)" --wait 2500
//   node tools/capture.mjs --batch tools/shots.json        # [{name,url,camera,look,room,wait}]
//
// 关键参数:
//   --seed N     固定 Math.random；逐像素对比还需固定模拟时间和浏览器环境
//   --w/--h      视口尺寸，默认 1600x900
//   --settle ms  等待渲染完成，默认 4000
//   --chrome path 指定浏览器
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const argv = process.argv.slice(2);
const arg = (k, d = null) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d;
};
const many = (k) => argv.flatMap((a, i) => (a === '--' + k ? [argv[i + 1]] : []));
const flag = (k) => argv.includes('--' + k);

const CHROME = arg('chrome') || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('找不到 Chrome/Edge，请用 --chrome 指定');

const W = Number(arg('w', 1600));
const H = Number(arg('h', 900));
const SEED = arg('seed', null);
const SETTLE = Number(arg('settle', arg('wait', 4000)));
const READY_TIMEOUT = Math.max(1000, Number(arg('ready-timeout', 30000)) || 30000);

// ---------------------------------------------------------------- CDP client
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    this.ready = new Promise((res, rej) => {
      let settled = false;
      let timer = null;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (timer !== null) clearTimeout(timer);
        fn(value);
      };
      timer = setTimeout(() => finish(rej, new Error('CDP ready timeout')), READY_TIMEOUT);
      this.ws.onopen = () => finish(res);
      this.ws.onerror = () => finish(rej, new Error('CDP connection error'));
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej, timer } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else if (msg.method) {
        (this.events.get(msg.method) || []).forEach((f) => f(msg.params, msg.sessionId));
      }
    };
  }
  send(method, params = {}, sessionId = undefined, timeout = 180000) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error(`CDP timeout: ${method}`));
      }, timeout);
      this.pending.set(id, { res, rej, timer });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  post(method, params = {}, sessionId = undefined) {
    this.ws.send(JSON.stringify({ id: ++this.id, method, params, ...(sessionId ? { sessionId } : {}) }));
  }
  close() {
    for (const { rej, timer } of this.pending.values()) {
      clearTimeout(timer);
      rej(new Error('CDP connection closed'));
    }
    this.pending.clear();
    this.events.clear();
    this.ws.close();
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    const listeners = this.events.get(method);
    listeners.push(fn);
    return () => {
      const current = this.events.get(method);
      if (!current) return;
      const i = current.indexOf(fn);
      if (i >= 0) current.splice(i, 1);
      if (!current.length) this.events.delete(method);
    };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cleanupBrowser({ proc, dir }) {
  if (proc?.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
    await new Promise((resolve) => {
      let timer = null;
      const done = () => { if (timer !== null) clearTimeout(timer); resolve(); };
      proc.once('exit', done);
      timer = setTimeout(done, 2000);
      try { proc.kill(); } catch { done(); }
    });
  }
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch {}
}

async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'huinam-shot-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${dir}`,
    `--window-size=${W},${H}`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--force-device-scale-factor=1',
    '--use-angle=d3d11',
    'about:blank',
  ];
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let spawnError = null;
  proc.once('error', (err) => { spawnError = err; });
  const portFile = path.join(dir, 'DevToolsActivePort');
  try {
    for (let i = 0; i < 200; i++) {
      if (spawnError) throw spawnError;
      if (proc.exitCode !== null) throw new Error('Chrome exited: ' + proc.exitCode);
      if (fs.existsSync(portFile)) {
        const txt = fs.readFileSync(portFile, 'utf8').split('\n');
        if (txt[0] && txt[1]) return { proc, dir, ws: `ws://127.0.0.1:${txt[0]}${txt[1]}` };
      }
      await sleep(100);
    }
    throw new Error('Chrome 未启动');
  } catch (err) {
    await cleanupBrowser({ proc, dir });
    throw err;
  }
}

const SEED_SRC = (seed) => `
(() => {
  let a = ${seed} >>> 0;
  Math.random = function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

const runtimeError = (label, response) => {
  const details = response?.exceptionDetails;
  if (details) {
    const message = details.exception?.description || details.text || 'JavaScript exception';
    throw new Error(label + ': ' + message);
  }
  const result = response?.result;
  if (result?.subtype === 'error' && result.description) throw new Error(label + ': ' + result.description);
  return response;
};

const probeError = (raw) => {
  const isError = (value) => typeof value === 'string' && /^ERR\b/i.test(value.trim());
  const findError = (value) => {
    if (isError(value)) return value.trim();
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findError(item);
        if (found) return found;
      }
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) {
        const found = findError(item);
        if (found) return found;
      }
    }
    return null;
  };
  const text = String(raw ?? '').trim();
  if (isError(text)) return text;
  try { return findError(JSON.parse(text)); } catch { return null; }
};

async function shoot(cdp, cfg, out) {
  let targetId = null;
  let sid = null;
  const off = [];
  let primaryError = null;

  try {
    const tgt = await cdp.send('Target.createTarget', { url: 'about:blank' });
    targetId = tgt?.targetId;
    if (!targetId) throw new Error('Target.createTarget returned no targetId');
    const att = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    sid = att?.sessionId;
    if (!sid) throw new Error('Target.attachToTarget returned no sessionId');

    await cdp.send('Page.enable', {}, sid);
    await cdp.send('Runtime.enable', {}, sid);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: W,
      height: H,
      deviceScaleFactor: 1,
      mobile: false,
    }, sid);
    if (cfg.seed !== undefined) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: SEED_SRC(cfg.seed) }, sid);
    }

    const logs = [];
    const errors = [];
    off.push(cdp.on('Runtime.consoleAPICalled', (p, eventSid) => {
      if (eventSid !== sid) return;
      const line = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (logs.length < 40) logs.push(line);
      if (/\bPROBE\b.*\bERR\b/i.test(line)) errors.push('probe: ' + line);
      if (p.type === 'error' || p.type === 'assert') errors.push('CONSOLE ' + p.type + ' ' + line);
    }));
    off.push(cdp.on('Runtime.exceptionThrown', (p, eventSid) => {
      if (eventSid !== sid) return;
      const line = 'EXC ' + (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'JavaScript exception');
      if (logs.length < 40) logs.push(line);
      errors.push(line);
    }));
    off.push(cdp.on('Page.javascriptDialogOpening', (_p, eventSid) => {
      if (eventSid !== sid) return;
    }));

    const nav = await cdp.send('Page.navigate', { url: cfg.url }, sid);
    if (nav?.errorText) throw new Error('Page.navigate: ' + nav.errorText);

    const deadline = Date.now() + READY_TIMEOUT;
    let ready = false;
    while (Date.now() < deadline) {
      try {
        const r = await cdp.send('Runtime.evaluate', {
          expression: "Boolean(window.__W && typeof window.__W === 'object')",
          returnByValue: true,
        }, sid, Math.max(1, Math.min(20000, deadline - Date.now())));
        if (!r.exceptionDetails && r.result?.value === true) {
          ready = true;
          break;
        }
      } catch {
        // The page may still be loading; the bounded deadline handles a stuck page.
      }
      await sleep(700);
    }
    if (!ready) throw new Error('页面 ready 超时: window.__W');

    const evals = cfg.eval || [];
    for (const e of evals) {
      const rr = runtimeError('eval', await cdp.send('Runtime.evaluate', {
        expression: e,
        returnByValue: true,
        awaitPromise: false,
      }, sid, 120000));
      if (process.env.SHOT_DEBUG) console.log('  eval ->', JSON.stringify(rr).slice(0, 300));
      await sleep(120);
    }

    await sleep(cfg.settle ?? SETTLE);
    runtimeError('render', await cdp.send('Runtime.evaluate', {
      expression: "(() => { const W = window.__W; if (!W) return 'no W'; if (W.world && W.engine) { W.engine.render(0.016); } return 'ok'; })()",
      returnByValue: true,
    }, sid, 120000));
    await sleep(400);

    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    }, sid);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));

    const stats = runtimeError('stats', await cdp.send('Runtime.evaluate', {
      expression: "(() => { const W=window.__W; if(!W) return '{}'; const r=W.engine.renderer; return JSON.stringify({calls:r.info.render.calls, tris:r.info.render.triangles, programs:r.info.programs.length, tex:r.info.memory.textures, geo:r.info.memory.geometries, ms: window.__lastMs||null}); })()",
      returnByValue: true,
    }, sid, 20000));

    await sleep(500);
    let probeRaw = 'null';
    let probeResponse = null;
    for (let i = 0; i < 3; i++) {
      try {
        probeResponse = runtimeError('probe', await cdp.send('Runtime.evaluate', {
          expression: 'JSON.stringify(window.__probe ?? null)',
          returnByValue: true,
        }, sid, 60000));
        probeRaw = String(probeResponse.result?.value ?? 'null');
        const err = probeError(probeRaw);
        if (err) throw new Error(err);
        break;
      } catch (err) {
        if (i === 2) throw new Error('probe: ' + err.message);
        await sleep(600);
      }
    }
    if (process.env.SHOT_DEBUG) console.log('  probe raw ->', JSON.stringify(probeResponse).slice(0, 400));

    const consoleProbe = logs.filter((l) => /\bPROBE\b/i.test(l)).join(' | ');
    const consoleProbeErr = logs.find((l) => /\bPROBE\b.*\bERR\b/i.test(l));
    if (consoleProbeErr) throw new Error('probe: ' + consoleProbeErr);
    if (errors.length) throw new Error('page error: ' + errors.slice(0, 5).join(' | '));
    const errs = logs.filter((l) => l.includes('EXC') || /error/i.test(l)).slice(0, 5);
    return { out, stats: stats.result?.value, probe: consoleProbe || probeRaw, logs: errs };
  } catch (err) {
    primaryError = err;
    throw err;
  } finally {
    for (const remove of off) {
      try { remove(); } catch {}
    }
    if (targetId) {
      try {
        await cdp.send('Target.closeTarget', { targetId }, undefined, 20000);
      } catch (err) {
        if (!primaryError) throw err;
      }
    }
  }
}

// ---------------------------------------------------------------- main
let browser = null;
let cdp = null;
try {
  browser = await launch();
  cdp = new CDP(browser.ws);
  await cdp.ready;

  const jobs = [];
  if (flag('batch')) {
    const list = JSON.parse(fs.readFileSync(arg('batch'), 'utf8'));
    for (const it of list) {
      const evals = [];
      if (it.manual !== false) evals.push('window.__manual = true');
      if (it.camera) evals.push(`window.__W.camera.position.set(${it.camera.join(',')})`);
      if (it.look) evals.push(`window.__W.camera.lookAt(${it.look.join(',')})`);
      if (it.room) evals.push(`window.__W.world.currentRoom = ${JSON.stringify(it.room)}; window.__W.world.updateRoomLights(window.__W.camera)`);
      if (it.before) evals.push(it.before);
      evals.push('window.__W.camera.updateMatrixWorld(); window.__W.engine.renderer.shadowMap.needsUpdate = true');
      evals.push('window.__W.world.update(0.016, ' + (it.t ?? 11) + ', window.__W.camera)');
      if (it.after) evals.push(it.after);
      jobs.push({
        out: path.join('shots', it.name + '.png'),
        cfg: { url: it.url || `http://localhost:${process.env.PORT || 8777}/?shot=-3.4,1.95,11.6,1.2,2.5,6.2`, eval: evals, seed: it.seed ?? Number(SEED ?? 1234), settle: it.settle },
      });
    }
  } else {
    const out = arg('out', 'shots/shot.png');
    const url = arg('url', `http://localhost:${process.env.PORT || 8777}/`);
    const evals = many('eval');
    jobs.push({ out, cfg: { url, eval: evals, seed: SEED !== null ? Number(SEED) : undefined } });
  }

  const results = [];
  for (const job of jobs) {
    try {
      const r = await shoot(cdp, job.cfg, job.out);
      results.push(r);
      console.log(`✔ ${r.out}  ${r.stats}${r.probe && r.probe !== 'null' ? '  PROBE ' + r.probe : ''}${r.logs?.length ? '  ' + r.logs.join(' | ') : ''}`);
    } catch (e) {
      process.exitCode = 1;
      console.log(`✘ ${job.out}  ${e.message}`);
    }
  }

} catch (e) {
  process.exitCode = 1;
  console.error('✘ capture  ' + e.message);
} finally {
  if (cdp) {
    try { await cdp.send('Browser.close', {}, undefined, 5000); } catch {}
    try { cdp.close(); } catch {}
  }
  if (browser) await cleanupBrowser(browser);
}
