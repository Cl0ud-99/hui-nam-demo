import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start } from '../server.js';

const TOKEN = 'server-test-token';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function request(baseUrl, { method = 'GET', pathname = '/', headers = {}, body } = {}) {
  const target = new URL(pathname, baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: target.hostname,
      port: target.port,
      method,
      path: target.pathname + target.search,
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.setTimeout(3000, () => req.destroy(new Error('request timeout')));
    req.on('error', reject);
    if (body !== undefined) req.end(body);
    else req.end();
  });
}

async function close(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function withServer(options, callback) {
  const running = await start({ port: 0, open: false, ...options });
  try {
    return await callback(running);
  } finally {
    await close(running.server);
  }
}

async function makeRecordingRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hui-nam-server-'));
  const directory = path.join(root, 'shots', 'video');
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(root, 'index.html'), '<!doctype html><title>test</title>');
  return { root, output: path.join(directory, 'walkthrough.webm') };
}

async function removeRoot(root) {
  await fs.rm(root, { recursive: true, force: true });
}

test('serves the repository root and keeps recording disabled by default', async () => {
  await withServer({ recordingEnabled: false }, async ({ url }) => {
    const page = await request(url, { pathname: '/' });
    assert.equal(page.statusCode, 200);
    assert.match(String(page.headers['content-type']), /^text\/html/);
    assert.match(page.body.toString('utf8'), /<title>回南/);

    const save = await request(url, { method: 'POST', pathname: '/__save', body: Buffer.from('blocked') });
    assert.equal(save.statusCode, 404);

    const nearMiss = await request(url, { method: 'POST', pathname: '/__save/extra', body: Buffer.from('blocked') });
    assert.equal(nearMiss.statusCode, 405);
  });
});

test('returns 400 for malformed URL encoding and stays alive', async () => {
  await withServer({ recordingEnabled: false }, async ({ url }) => {
    const malformed = await request(url, { pathname: '/%E0%A4%A' });
    assert.equal(malformed.statusCode, 400);

    const afterError = await request(url, { pathname: '/' });
    assert.equal(afterError.statusCode, 200);
  });
});

test('requires the recording token and atomically accepts an exact upload route', async () => {
  const { root, output } = await makeRecordingRoot();
  const original = Buffer.from('existing-video');
  await fs.writeFile(output, original);
  try {
    await withServer({ root, recordingEnabled: true, recordingToken: TOKEN, maxBodyBytes: 64 }, async ({ url }) => {
      const unauthorized = await request(url, {
        method: 'POST',
        pathname: '/__save',
        body: Buffer.from('unauthorized'),
      });
      assert.equal(unauthorized.statusCode, 401);
      assert.deepEqual(await fs.readFile(output), original);

      const wrongToken = await request(url, {
        method: 'POST',
        pathname: '/__save?audio=0',
        headers: { Authorization: 'Bearer wrong-token' },
        body: Buffer.from('unauthorized'),
      });
      assert.equal(wrongToken.statusCode, 401);
      assert.deepEqual(await fs.readFile(output), original);

      const nearMiss = await request(url, {
        method: 'POST',
        pathname: '/__save/extra',
        headers: { Authorization: 'Bearer ' + TOKEN },
        body: Buffer.from('near miss'),
      });
      assert.equal(nearMiss.statusCode, 405);
      assert.deepEqual(await fs.readFile(output), original);

      const uploaded = Buffer.from('new-video');
      const accepted = await request(url, {
        method: 'POST',
        pathname: '/__save',
        headers: { Authorization: 'Bearer ' + TOKEN },
        body: uploaded,
      });
      assert.equal(accepted.statusCode, 200);
      assert.equal(accepted.body.toString('utf8'), 'ok ' + uploaded.length);
      assert.deepEqual(await fs.readFile(output), uploaded);

      const blockedAudio = path.join(root, 'shots', 'video', 'walkthrough.m4a.webm');
      await fs.mkdir(blockedAudio);
      const writeError = await request(url, {
        method: 'POST',
        pathname: '/__save?audio',
        headers: { Authorization: 'Bearer ' + TOKEN },
        body: Buffer.from('audio'),
      });
      assert.equal(writeError.statusCode, 500);
      assert.deepEqual(await fs.readFile(output), uploaded);
      assert.equal((await request(url)).statusCode, 200);
    });
  } finally {
    await removeRoot(root);
  }
});

test('rejects oversized and aborted uploads without replacing existing video', async () => {
  const { root, output } = await makeRecordingRoot();
  const original = Buffer.from('keep-this-video');
  await fs.writeFile(output, original);
  try {
    await withServer({ root, recordingEnabled: true, recordingToken: TOKEN, maxBodyBytes: 4 }, async ({ url }) => {
      const oversized = await request(url, {
        method: 'POST',
        pathname: '/__save',
        headers: { Authorization: 'Bearer ' + TOKEN },
        body: Buffer.from('too-large'),
      });
      assert.equal(oversized.statusCode, 413);
      assert.deepEqual(await fs.readFile(output), original);

      const chunked = await request(url, {
        method: 'POST',
        pathname: '/__save',
        headers: { Authorization: 'Bearer ' + TOKEN, 'Transfer-Encoding': 'chunked' },
        body: Buffer.from('too-large'),
      });
      assert.equal(chunked.statusCode, 413);
      assert.deepEqual(await fs.readFile(output), original);

      await new Promise((resolve) => {
        const target = new URL('/__save', url);
        const req = http.request({
          hostname: target.hostname,
          port: target.port,
          method: 'POST',
          path: target.pathname,
          headers: {
            Authorization: 'Bearer ' + TOKEN,
            'Content-Length': '3',
          },
        });
        const finish = () => resolve();
        req.once('error', finish);
        req.once('close', finish);
        req.write('pa');
        setTimeout(() => req.destroy(), 20);
      });
      await wait(120);
      assert.deepEqual(await fs.readFile(output), original);

      const afterAbort = await request(url, { pathname: '/' });
      assert.equal(afterAbort.statusCode, 200);
      const temporaryFiles = (await fs.readdir(path.dirname(output))).filter((name) => name.startsWith('.'));
      assert.deepEqual(temporaryFiles, []);
    });
  } finally {
    await removeRoot(root);
  }
});
