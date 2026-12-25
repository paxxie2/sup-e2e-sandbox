import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_PATH = path.join(REPO_ROOT, 'src', 'server.mjs');
const HEALTH_BODY = '{"id":"sandbox","status":"ok"}';
const NOT_FOUND_BODY = '{"id":"sandbox","status":"not_found"}';
const METHOD_NOT_ALLOWED_BODY = '{"id":"sandbox","status":"method_not_allowed"}';
const CHILD_TIMEOUT_MS = 5000;

function listenApp(server, port = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      const addr = server.address();
      resolve(addr.port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function httpRequest({ port, method = 'GET', path: reqPath = '/', body, agent = false }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path: reqPath,
        agent,
        headers: body ? { 'content-length': Buffer.byteLength(body) } : undefined,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.setTimeout(CHILD_TIMEOUT_MS, () => {
      req.destroy(new Error(`HTTP request timed out: ${method} ${reqPath}`));
    });
    req.on('error', reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

function sendRawHttp(port, requestLine, hostHeader = `127.0.0.1:${port}`) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const chunks = [];
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Timed out waiting for raw HTTP response: ${requestLine}`));
    }, CHILD_TIMEOUT_MS);

    socket.on('connect', () => {
      socket.write(`${requestLine}\r\nHost: ${hostHeader}\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.on('end', () => {
      clearTimeout(timer);
      const raw = Buffer.concat(chunks).toString('utf8');
      const sepIndex = raw.indexOf('\r\n\r\n');
      if (sepIndex === -1) {
        reject(new Error(`Malformed HTTP response: ${raw}`));
        return;
      }
      const headerLines = raw.slice(0, sepIndex).split('\r\n');
      const statusMatch = /^HTTP\/1\.\d (\d{3})\b/.exec(headerLines[0]);
      if (!statusMatch) {
        reject(new Error(`Missing status line: ${headerLines[0]}`));
        return;
      }
      const headers = {};
      for (const line of headerLines.slice(1)) {
        const colon = line.indexOf(':');
        if (colon !== -1) {
          headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
        }
      }
      resolve({
        statusCode: Number.parseInt(statusMatch[1], 10),
        headers,
        body: raw.slice(sepIndex + 4),
      });
    });
  });
}

function runChildToExit(args, envOverrides = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.PORT;
    for (const [key, value] of Object.entries(envOverrides)) {
      if (value === undefined) {
        delete env[key];
      } else {
        env[key] = value;
      }
    }

    const child = spawn(process.execPath, args, {
      cwd: REPO_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Child timed out: node ${args.join(' ')}\nstdout: ${stdout}\nstderr: ${stderr}`));
      }
    }, CHILD_TIMEOUT_MS);

    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    child.on('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code, signal, stdout, stderr });
      }
    });
  });
}

function startCliServer(portEnv) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    if (portEnv === undefined) {
      delete env.PORT;
    } else {
      env.PORT = portEnv;
    }

    const child = spawn(process.execPath, [SERVER_PATH], {
      cwd: REPO_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Timed out waiting for server startup\nstdout: ${stdout}\nstderr: ${stderr}`));
      }
    }, CHILD_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      const match = /Listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(stdout);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          child,
          port: Number.parseInt(match[1], 10),
          getOutput: () => ({ stdout, stderr }),
        });
      }
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(
          new Error(
            `Server exited before listening (code=${code}, signal=${signal})\nstdout: ${stdout}\nstderr: ${stderr}`,
          ),
        );
      }
    });
  });
}

function stopCliServer(child, signal = 'SIGTERM') {
  return new Promise((resolve, reject) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode });
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Timed out waiting for server exit after ${signal}`));
      }
    }, CHILD_TIMEOUT_MS);

    child.once('exit', (code, exitSignal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code, signal: exitSignal });
      }
    });
    child.kill(signal);
  });
}

function canConnectTcp(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (connected) => {
      socket.destroy();
      resolve(connected);
    };
    socket.setTimeout(500, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

test('importing src/server.mjs does not start listening even with PORT set and module path in argv[1]', async () => {
  const resUnset = await runChildToExit(['-e', "import('./src/server.mjs')"]);
  assert.equal(resUnset.code, 0);
  assert.equal(resUnset.stdout, '');
  assert.equal(resUnset.stderr, '');

  const freePort = await getFreePort();
  const resArgv = await runChildToExit(
    ['-e', 'await import(process.argv[1])', './src/server.mjs'],
    { PORT: String(freePort) },
  );
  assert.equal(resArgv.code, 0);
  assert.equal(resArgv.stdout, '');
  assert.equal(resArgv.stderr, '');
  assert.equal(await canConnectTcp('127.0.0.1', freePort), false);
});

test('createApp() returns distinct unstarted http.Server instances that can listen concurrently', async () => {
  const s1 = createApp();
  const s2 = createApp('ignored-arg');
  assert.ok(s1 instanceof http.Server);
  assert.ok(s2 instanceof http.Server);
  assert.notEqual(s1, s2);
  assert.equal(s1.listening, false);
  assert.equal(s2.listening, false);

  try {
    const [p1, p2] = await Promise.all([listenApp(s1), listenApp(s2)]);
    assert.notEqual(p1, p2);
    const [r1, r2] = await Promise.all([
      httpRequest({ port: p1, path: '/health' }),
      httpRequest({ port: p2, path: '/other' }),
    ]);
    assert.equal(r1.statusCode, 200);
    assert.equal(r1.body, HEALTH_BODY);
    assert.equal(r2.statusCode, 404);
    assert.equal(r2.body, NOT_FOUND_BODY);
  } finally {
    await Promise.all([closeServer(s1), closeServer(s2)]);
  }
});

test('GET /health returns 200 application/json with exact payload for origin-form and absolute-form requests', async () => {
  const server = createApp();
  const port = await listenApp(server);
  try {
    for (const reqPath of ['/health', '/health?', '/health?foo=bar&x=1']) {
      const res = await httpRequest({ port, method: 'GET', path: reqPath });
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, HEALTH_BODY);
      assert.deepEqual(JSON.parse(res.body), { id: 'sandbox', status: 'ok' });
    }

    const absoluteTargets = [
      `GET http://127.0.0.1:${port}/health HTTP/1.1`,
      `GET HTTP://127.0.0.1:${port}/health?a=1 HTTP/1.1`,
      `GET https://127.0.0.1:${port}/health HTTP/1.1`,
      `GET http://[::1]:${port}/health HTTP/1.1`,
    ];
    for (const requestLine of absoluteTargets) {
      const res = await sendRawHttp(port, requestLine);
      assert.equal(res.statusCode, 200, `Expected 200 for ${requestLine}`);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, HEALTH_BODY);
    }

    const concurrent = await Promise.all(
      Array.from({ length: 10 }, () => httpRequest({ port, method: 'GET', path: '/health' })),
    );
    for (const res of concurrent) {
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, HEALTH_BODY);
    }
  } finally {
    await closeServer(server);
  }
});

test('non-GET methods on /health return 405 with Allow: GET', async () => {
  const server = createApp();
  const port = await listenApp(server);
  try {
    const postRes = await httpRequest({ port, method: 'POST', path: '/health', body: 'payload' });
    assert.equal(postRes.statusCode, 405);
    assert.equal(postRes.headers.allow, 'GET');
    assert.equal(postRes.headers['content-type'], 'application/json');
    assert.equal(postRes.body, METHOD_NOT_ALLOWED_BODY);

    for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const res = await httpRequest({ port, method, path: '/health' });
      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.allow, 'GET');
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, METHOD_NOT_ALLOWED_BODY);
    }

    const headRes = await sendRawHttp(port, 'HEAD /health HTTP/1.1');
    assert.equal(headRes.statusCode, 405);
    assert.equal(headRes.headers.allow, 'GET');
    assert.equal(headRes.headers['content-type'], 'application/json');
    assert.equal(headRes.body, '');

    const absPostRes = await sendRawHttp(port, `POST http://127.0.0.1:${port}/health HTTP/1.1`);
    assert.equal(absPostRes.statusCode, 405);
    assert.equal(absPostRes.headers.allow, 'GET');
    assert.equal(absPostRes.headers['content-type'], 'application/json');
    assert.equal(absPostRes.body, METHOD_NOT_ALLOWED_BODY);
  } finally {
    await closeServer(server);
  }
});

test('non-/health paths return 404 application/json with exact not_found payload', async () => {
  const server = createApp();
  const port = await listenApp(server);
  try {
    const originPaths = [
      '/',
      '/unknown',
      '/health/',
      '/HEALTH',
      '//health',
      '//127.0.0.1/health',
      '/health/extra',
      '/%68ealth',
      '/a/../health',
      '/%E0%A4%A',
      `/${'a'.repeat(4096)}`,
      '/missing?a=1',
    ];
    for (const reqPath of originPaths) {
      const res = await httpRequest({ port, method: 'GET', path: reqPath });
      assert.equal(res.statusCode, 404, `Expected 404 for ${reqPath}`);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, NOT_FOUND_BODY);
      assert.deepEqual(JSON.parse(res.body), { id: 'sandbox', status: 'not_found' });
    }

    for (const method of ['POST', 'DELETE']) {
      const res = await httpRequest({ port, method, path: '/unknown' });
      assert.equal(res.statusCode, 404);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, NOT_FOUND_BODY);
    }

    const headMissing = await sendRawHttp(port, 'HEAD /unknown HTTP/1.1');
    assert.equal(headMissing.statusCode, 404);
    assert.equal(headMissing.headers['content-type'], 'application/json');
    assert.equal(headMissing.body, '');

    const absoluteNonHealth = [
      `GET http://127.0.0.1:${port}/other HTTP/1.1`,
      `GET http://127.0.0.1:${port} HTTP/1.1`,
      `GET http://127.0.0.1:${port}//health HTTP/1.1`,
      `GET http://127.0.0.1:${port}/a/../health HTTP/1.1`,
      `GET http://127.0.0.1:${port}?x=/health HTTP/1.1`,
      'GET http:///health HTTP/1.1',
      'GET ftp://127.0.0.1/health HTTP/1.1',
      'OPTIONS * HTTP/1.1',
    ];
    for (const requestLine of absoluteNonHealth) {
      const res = await sendRawHttp(port, requestLine);
      assert.equal(res.statusCode, 404, `Expected 404 for ${requestLine}`);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, NOT_FOUND_BODY);
    }
  } finally {
    await closeServer(server);
  }
});

test('node src/server.mjs binds exclusively to 127.0.0.1:$PORT, stays running across requests, and exits cleanly on SIGTERM', async () => {
  const freePort = await getFreePort();
  const running = await startCliServer(String(freePort));
  const keepAliveAgent = new http.Agent({ keepAlive: true });

  try {
    assert.equal(running.port, freePort);
    assert.equal(await canConnectTcp('::1', freePort), false);

    const interfaces = os.networkInterfaces();
    let nonLoopbackIpv4 = null;
    for (const [ifName, addrs] of Object.entries(interfaces)) {
      if (/^(?:u?tun|tap)/i.test(ifName)) {
        continue;
      }
      for (const addr of addrs ?? []) {
        if (
          addr.family === 'IPv4' &&
          !addr.internal &&
          addr.address !== '127.0.0.1' &&
          addr.mac !== '00:00:00:00:00:00'
        ) {
          nonLoopbackIpv4 = addr.address;
          break;
        }
      }
      if (nonLoopbackIpv4) {
        break;
      }
    }
    if (nonLoopbackIpv4) {
      assert.equal(
        await canConnectTcp(nonLoopbackIpv4, freePort),
        false,
        `Expected server not to bind on non-loopback IPv4 ${nonLoopbackIpv4}`,
      );
    }

    const r1 = await httpRequest({ port: freePort, path: '/health', agent: keepAliveAgent });
    assert.equal(r1.statusCode, 200);
    assert.equal(r1.headers['content-type'], 'application/json');
    assert.equal(r1.body, HEALTH_BODY);

    const r2 = await httpRequest({ port: freePort, path: '/other', agent: keepAliveAgent });
    assert.equal(r2.statusCode, 404);
    assert.equal(r2.headers['content-type'], 'application/json');
    assert.equal(r2.body, NOT_FOUND_BODY);

    const r3 = await httpRequest({ port: freePort, path: '/health', agent: keepAliveAgent });
    assert.equal(r3.statusCode, 200);
    assert.equal(r3.body, HEALTH_BODY);

    assert.equal(running.child.exitCode, null);

    const exitResult = await stopCliServer(running.child, 'SIGTERM');
    assert.equal(exitResult.code, 0);
  } finally {
    keepAliveAgent.destroy();
    if (running.child.exitCode === null && running.child.signalCode === null) {
      running.child.kill('SIGKILL');
    }
  }
});

test('node src/server.mjs accepts leading-zero decimal PORT as well as PORT=0 and PORT=00', async () => {
  const freePort = await getFreePort();
  const leadingZeroServer = await startCliServer(`0${freePort}`);
  try {
    assert.equal(leadingZeroServer.port, freePort);
    const res = await httpRequest({ port: freePort, path: '/health' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body, HEALTH_BODY);
    const exitResult = await stopCliServer(leadingZeroServer.child, 'SIGTERM');
    assert.equal(exitResult.code, 0);
  } finally {
    if (leadingZeroServer.child.exitCode === null && leadingZeroServer.child.signalCode === null) {
      leadingZeroServer.child.kill('SIGKILL');
    }
  }

  for (const ephemeralPort of ['0', '00']) {
    const ephemeral = await startCliServer(ephemeralPort);
    try {
      assert.ok(ephemeral.port > 0 && ephemeral.port <= 65535);
      const res = await httpRequest({ port: ephemeral.port, path: '/health' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body, HEALTH_BODY);
      const exitResult = await stopCliServer(ephemeral.child, 'SIGTERM');
      assert.equal(exitResult.code, 0);
    } finally {
      if (ephemeral.child.exitCode === null && ephemeral.child.signalCode === null) {
        ephemeral.child.kill('SIGKILL');
      }
    }
  }
});

test('node src/server.mjs exits non-zero with diagnostic stderr for missing, invalid, or busy PORT', async () => {
  const invalidPorts = [
    undefined,
    '',
    '   ',
    'abc',
    '-1',
    '+8080',
    ' 8080',
    '3000.5',
    '0x1f90',
    '3000x',
    '65536',
    '065536',
  ];

  for (const badPort of invalidPorts) {
    const res = await runChildToExit([SERVER_PATH], { PORT: badPort });
    assert.notEqual(res.code, 0, `Expected non-zero exit for PORT=${JSON.stringify(badPort)}`);
    assert.match(res.stderr, /PORT/i);
  }

  const blocker = createApp();
  const busyPort = await listenApp(blocker);
  try {
    const res = await runChildToExit([SERVER_PATH], { PORT: String(busyPort) });
    assert.notEqual(res.code, 0);
    assert.ok(res.stderr.length > 0);
  } finally {
    await closeServer(blocker);
  }
});
