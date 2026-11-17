import http from 'node:http';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = 8777;
const DEFAULT_MAX_BODY_BYTES = 64 * 1024 * 1024;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.hdr': 'application/octet-stream', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

function asPort(value, fallback = DEFAULT_PORT) {
  const port = Number(value);
  return Number.isInteger(port) && port >= 0 && port <= 65535 ? port : fallback;
}

function asMaxBodyBytes(value, fallback = DEFAULT_MAX_BODY_BYTES) {
  const limit = Number(value);
  return Number.isSafeInteger(limit) && limit >= 0 ? limit : fallback;
}

function asBoolean(value) {
  return value === true || /^(?:1|true|yes|on)$/i.test(String(value ?? ''));
}

function send(res, status, body = '', headers = {}) {
  if (res.headersSent || res.destroyed || res.writableEnded) return;
  res.writeHead(status, headers);
  res.end(body);
}

function drain(req) {
  req.resume();
}

function parseTarget(rawUrl) {
  const target = rawUrl || '/';
  const queryAt = target.indexOf('?');
  const rawPath = queryAt === -1 ? target : target.slice(0, queryAt);
  const rawQuery = queryAt === -1 ? '' : target.slice(queryAt + 1);

  let pathname;
  try {
    pathname = decodeURIComponent(rawPath || '/');
    // URLSearchParams is forgiving of bad '%' sequences, so validate the query first.
    decodeURIComponent(rawQuery);
  } catch {
    return null;
  }
  if (pathname.includes(String.fromCharCode(0))) return null;

  return { pathname: pathname || '/', query: new URLSearchParams(rawQuery) };
}

function isInside(root, file) {
  const relative = path.relative(root, file);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function requestIsAuthorized(req, token) {
  return typeof token === 'string' && token.length > 0 && req.headers.authorization === 'Bearer ' + token;
}

function upload(req, res, { root, audio, maxBodyBytes }) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength >= 0 && contentLength > maxBodyBytes) {
    drain(req);
    send(res, 413, 'payload too large');
    return;
  }

  const directory = path.join(root, 'shots', 'video');
  const name = audio ? 'walkthrough.m4a.webm' : 'walkthrough.webm';
  const output = path.join(directory, name);
  const temporary = path.join(directory, '.' + name + '.' + process.pid + '.' + Date.now() + '.' + Math.random().toString(16).slice(2) + '.tmp');
  let stream;
  let bytes = 0;
  let settled = false;
  let requestEnded = false;

  const removeTemporary = () => {
    void fsp.rm(temporary, { force: true }).catch(() => {});
  };
  const fail = (status, message) => {
    if (settled) return;
    settled = true;
    if (stream) {
      stream.once('close', removeTemporary);
      stream.destroy();
    } else {
      removeTemporary();
    }
    drain(req);
    send(res, status, message);
  };
  const finish = () => {
    if (settled || !requestEnded) return;
    settled = true;
    fsp.rename(temporary, output)
      .then(() => {
        if (!res.headersSent && !res.destroyed && !res.writableEnded) {
          send(res, 200, 'ok ' + bytes, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
      })
      .catch(() => {
        removeTemporary();
        send(res, 500, 'err');
      });
  };

  req.pause();
  req.on('aborted', () => fail(400, 'request aborted'));
  req.on('error', () => fail(400, 'request error'));
  req.on('end', () => {
    if (settled) return;
    requestEnded = true;
    if (stream) stream.end(finish);
  });
  if (req.aborted || (req.destroyed && !requestEnded)) {
    fail(400, 'request aborted');
    return;
  }

  fs.mkdir(directory, { recursive: true }, (mkdirError) => {
    if (mkdirError) {
      fail(500, 'err');
      return;
    }
    if (req.aborted || (req.destroyed && !requestEnded)) {
      fail(400, 'request aborted');
      return;
    }
    if (settled) return;
    stream = fs.createWriteStream(temporary, { flags: 'wx' });
    stream.on('error', () => fail(500, 'err'));
    stream.on('drain', () => req.resume());

    req.on('data', (chunk) => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBodyBytes) {
        fail(413, 'payload too large');
        return;
      }
      if (!stream.write(chunk)) req.pause();
    });
    req.resume();
    if (requestEnded) stream.end(finish);
  });
}

export function createServer(options = {}) {
  const root = path.resolve(options.root ?? ROOT);
  const recordingToken = options.recordingToken ?? process.env.RECORDING_TOKEN;
  const recordingEnabled = options.recordingEnabled ?? asBoolean(process.env.RECORDING_ENABLED);
  const maxBodyBytes = asMaxBodyBytes(options.maxBodyBytes ?? process.env.RECORDING_MAX_BYTES);
  const recording = Boolean(recordingEnabled) && typeof recordingToken === 'string' && recordingToken.length > 0;

  return http.createServer((req, res) => {
    const target = parseTarget(req.url);
    if (!target) {
      drain(req);
      send(res, 400, 'bad request');
      return;
    }

    if (req.method === 'POST' && target.pathname === '/__save') {
      if (!recording) {
        drain(req);
        send(res, 404, 'not found');
        return;
      }
      if (!requestIsAuthorized(req, recordingToken)) {
        drain(req);
        send(res, 401, 'unauthorized', { 'WWW-Authenticate': 'Bearer' });
        return;
      }
      upload(req, res, { root, audio: target.query.has('audio'), maxBodyBytes });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      drain(req);
      send(res, 405, 'method not allowed', { Allow: 'GET, HEAD' });
      return;
    }

    let pathname = target.pathname;
    if (pathname === '/') pathname = '/index.html';
    const backslash = String.fromCharCode(92);
    while (pathname.startsWith('/') || pathname.startsWith(backslash)) pathname = pathname.slice(1);
    const file = path.resolve(root, pathname);
    if (!isInside(root, file)) {
      send(res, 403, 'forbidden');
      return;
    }

    fs.readFile(file, (error, buffer) => {
      if (error) {
        send(res, 404, 'not found');
        return;
      }
      if (res.headersSent || res.destroyed || res.writableEnded) return;
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': buffer.length,
        'Cache-Control': 'no-cache',
        'Cross-Origin-Opener-Policy': 'same-origin',
      });
      if (req.method === 'HEAD') res.end();
      else res.end(buffer);
    });
  });
}

export function start(options = {}) {
  const port = asPort(options.port ?? process.env.PORT);
  const host = options.host ?? '127.0.0.1';
  const open = options.open ?? process.argv.includes('--open');
  const server = createServer(options);

  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      const address = server.address();
      const actualPort = address && typeof address === 'object' ? address.port : port;
      const url = 'http://' + host + ':' + actualPort + '/';
      console.log('');
      console.log('  回南 HUI NAM  ->  ' + url);
      console.log('');
      if (open) exec('start "" "' + url + '"');
      resolve({ server, host, port: actualPort, url });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ port, host });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  start().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
