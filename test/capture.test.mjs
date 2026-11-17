import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import vm from 'node:vm';

const source = readFileSync(new URL('../tools/capture.mjs', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '');

async function runCapture({ batch = null, fail = null, probe = '{"ok":true}', staleEvent = false, neverReady = false } = {}) {
  const commands = [];
  const output = [];
  const files = [];
  const processMock = { argv: ['node', 'capture.mjs', '--settle', '0', '--ready-timeout', '1000'], env: {}, exitCode: 0 };
  if (batch) processMock.argv.push('--batch', 'batch.json');
  const proc = new EventEmitter();
  Object.assign(proc, { pid: 1, exitCode: null, signalCode: null });
  let killed = false;
  let removed = false;
  let socketClosed = false;
  let now = 0;
  let targetCount = 0;
  let firstSid = null;
  const timers = new Set();
  const fakeSetTimeout = (fn, ms) => {
    const timer = { active: true };
    timers.add(timer);
    if (ms <= 700) queueMicrotask(() => {
      if (!timer.active) return;
      timers.delete(timer);
      now += ms;
      fn();
    });
    return timer;
  };
  const fakeClearTimeout = (timer) => { timer.active = false; timers.delete(timer); };
  proc.kill = () => { killed = true; proc.exitCode = 0; proc.emit('exit', 0); return true; };
  class Socket {
    constructor() { queueMicrotask(() => this.onopen?.()); }
    close() { socketClosed = true; }
    send(raw) {
      const msg = JSON.parse(raw);
      commands.push(msg);
      queueMicrotask(() => {
        const reply = (result = {}) => this.onmessage({ data: JSON.stringify({ id: msg.id, result }) });
        const error = (message) => this.onmessage({ data: JSON.stringify({ id: msg.id, error: { message } }) });
        if (msg.method === fail) { error('fixture command failure'); return; }
        if (msg.method === 'Target.createTarget') { reply({ targetId: 'target-' + (++targetCount) }); return; }
        if (msg.method === 'Target.attachToTarget') {
          const sid = 'sid-' + targetCount;
          firstSid ||= sid;
          reply({ sessionId: sid });
          return;
        }
        if (msg.method === 'Page.navigate' && staleEvent && targetCount > 1) {
          this.onmessage({ data: JSON.stringify({
            method: 'Runtime.exceptionThrown', sessionId: firstSid,
            params: { exceptionDetails: { text: 'stale previous task error' } },
          }) });
          this.onmessage({ data: JSON.stringify({
            method: 'Runtime.consoleAPICalled', sessionId: firstSid,
            params: { type: 'error', args: [{ value: 'PROBE ERR stale' }] },
          }) });
        }
        if (msg.method === 'Runtime.evaluate') {
          const expression = msg.params.expression;
          if (expression.includes('Boolean(window.__W')) { reply({ result: { value: vm.runInNewContext(expression, { window: { __W: neverReady ? null : {} } }) } }); return; }
          if (expression === 'throwFixture()') { reply({ exceptionDetails: { text: 'Uncaught fixture exception' } }); return; }
          if (expression.includes('JSON.stringify(window.__probe')) { reply({ result: { value: probe } }); return; }
          if (expression.includes('r.info.render.calls')) { reply({ result: { value: '{"calls":1}' } }); return; }
          reply({ result: { value: 'ok' } });
          return;
        }
        if (msg.method === 'Page.captureScreenshot') { reply({ data: 'cG5n' }); return; }
        reply();
      });
    }
  }
  const fs = {
    existsSync: () => true,
    mkdtempSync: () => '/tmp/huinam-fixture',
    readFileSync(filename) { return filename === 'batch.json' ? JSON.stringify(batch) : '1234\n/devtools/browser/fixture'; },
    mkdirSync() {},
    writeFileSync(filename) { files.push(filename); },
    rmSync() { removed = true; },
  };
  const context = {
    fs, os: { tmpdir: () => '/tmp' }, path,
    spawn: () => proc, WebSocket: Socket,
    process: processMock,
    console: { log: (...args) => output.push(args.join(' ')), error: (...args) => output.push(args.join(' ')) },
    Buffer, setTimeout: fakeSetTimeout, clearTimeout: fakeClearTimeout,
    Date: { now: () => now },
  };
  const result = vm.runInNewContext('(async () => {\n' + source + '\n})()', context, { filename: 'capture.mjs' });
  await result;
  assert.equal(timers.size, 0, 'capture must clear CDP and cleanup timers');
  return { commands, output, files, exitCode: processMock.exitCode, killed, removed, socketClosed };
}

test('capture defaults to 8777, reads probe before closing target, and cleans browser', async () => {
  const result = await runCapture();
  assert.equal(result.exitCode, 0);
  assert.equal(result.commands.find((c) => c.method === 'Page.navigate').params.url, 'http://localhost:8777/');
  const probeIndex = result.commands.findIndex((c) => c.method === 'Runtime.evaluate' && c.params.expression.includes('JSON.stringify(window.__probe'));
  const closeIndex = result.commands.findIndex((c) => c.method === 'Target.closeTarget');
  assert.ok(probeIndex >= 0 && probeIndex < closeIndex);
  assert.equal(result.commands.slice(closeIndex + 1).some((c) => c.sessionId), false, 'closed target must not be evaluated again');
  assert.equal(result.output.filter((line) => line.startsWith('✔')).length, 1);
  assert.equal(result.killed && result.removed && result.socketClosed, true);
});

test('capture command and eval failures are not reported as success and always clean targets', async () => {
  for (const options of [
    { fail: 'Page.captureScreenshot' },
    { batch: [{ name: 'eval-error', before: 'throwFixture()' }] },
  ]) {
    const result = await runCapture(options);
    assert.equal(result.exitCode, 1);
    assert.equal(result.output.some((line) => line.startsWith('✔')), false);
    assert.equal(result.output.some((line) => line.startsWith('✘')), true);
    assert.ok(result.commands.some((c) => c.method === 'Target.closeTarget'));
    assert.equal(result.killed && result.removed && result.socketClosed, true);
  }
});

test('capture ERR probes fail with nonzero exit status even when JSON encoded', async () => {
  for (const probe of ['ERR probe failed', '"ERR probe failed"', '{"details":["ERR probe failed"]}']) {
    const result = await runCapture({ probe });
    assert.equal(result.exitCode, 1);
    assert.equal(result.output.some((line) => line.startsWith('✔')), false);
    assert.match(result.output.join('\n'), /probe:.*ERR/);
    assert.ok(result.commands.some((c) => c.method === 'Target.closeTarget'));
  }
});

test('capture ignores old session errors in later batch tasks and uses batch default 8777', async () => {
  const result = await runCapture({ batch: [{ name: 'one' }, { name: 'two' }], staleEvent: true });
  assert.equal(result.exitCode, 0);
  assert.equal(result.output.filter((line) => line.startsWith('✔')).length, 2);
  assert.equal(result.output.join('\n').includes('stale'), false);
  for (const cmd of result.commands.filter((c) => c.method === 'Page.navigate')) {
    assert.match(cmd.params.url, /^http:\/\/localhost:8777\//);
  }
});

test('capture ready deadline fails instead of continuing with an unready page', async () => {
  const result = await runCapture({ neverReady: true });
  assert.equal(result.exitCode, 1);
  assert.match(result.output.join('\n'), /ready.*超时/);
  assert.equal(result.commands.some((c) => c.method === 'Page.captureScreenshot'), false);
  assert.ok(result.commands.some((c) => c.method === 'Target.closeTarget'));
  assert.equal(result.killed && result.removed && result.socketClosed, true);
});
