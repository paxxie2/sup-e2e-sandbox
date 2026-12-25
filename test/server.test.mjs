import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Duplex } from 'node:stream';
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
      resolve(server.address().port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((err) => (err ? reject(err) : resolve()));
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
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

async function probeLoopbackCapabilities() {
  const probe = net.createServer();
  let canListen = false;
  let canConnect = false;
  try {
    const port = await new Promise((resolve, reject) => {
      probe.once('error', reject);
      probe.listen(0, '127.0.0.1', () => {
        probe.removeListener('error', reject);
        resolve(probe.address().port);
      });
    });
    canListen = true;
    canConnect = await canConnectTcp('127.0.0.1', port);
  } catch (err) {
    if (err?.code !== 'EPERM' && err?.code !== 'EACCES') {
      throw err;
    }
  } finally {
    await closeServer(probe);
  }
  return { canListen, canConnect };
}

const loopbackCapsPromise = probeLoopbackCapabilities();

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

function parseRawHttpResponse(raw) {
  const sepIndex = raw.indexOf('\r\n\r\n');
  if (sepIndex === -1) {
    throw new Error(`Malformed HTTP response: ${raw}`);
  }
  const headerLines = raw.slice(0, sepIndex).split('\r\n');
  const statusMatch = /^HTTP\/1\.\d (\d{3})\b/.exec(headerLines[0]);
  if (!statusMatch) {
    throw new Error(`Missing status line: ${headerLines[0]}`);
  }
  const headers = {};
  for (const line of headerLines.slice(1)) {
    const colon = line.indexOf(':');
    if (colon !== -1) {
      headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
  }
  return {
    statusCode: Number.parseInt(statusMatch[1], 10),
    headers,
    body: raw.slice(sepIndex + 4),
  };
}

function makeDuplexPair() {
  let clientEnded = false;
  let serverEnded = false;

  const endClient = () => {
    if (!clientEnded) {
      clientEnded = true;
      client.push(null);
    }
  };
  const endServer = () => {
    if (!serverEnded) {
      serverEnded = true;
      serverSock.push(null);
    }
  };

  const client = new Duplex({
    read() {},
    write(chunk, _enc, cb) {
      if (!serverEnded && !serverSock.destroyed) {
        serverSock.push(chunk);
      }
      cb();
    },
    final(cb) {
      endServer();
      cb();
    },
    destroy(err, cb) {
      endServer();
      cb(err);
    },
  });

  const serverSock = new Duplex({
    read() {},
    write(chunk, _enc, cb) {
      if (!clientEnded && !client.destroyed) {
        client.push(chunk);
      }
      cb();
    },
    final(cb) {
      endClient();
      cb();
    },
    destroy(err, cb) {
      endClient();
      cb(err);
    },
  });

  for (const sock of [client, serverSock]) {
    sock.remoteAddress = '127.0.0.1';
    sock.setTimeout = () => sock;
    sock.setNoDelay = () => sock;
    sock.ref = () => sock;
    sock.unref = () => sock;
  }

  return [client, serverSock];
}

function sendInMemoryRawHttp(server, requestLine, { hostHeader = '127.0.0.1:8080', body } = {}) {
  return new Promise((resolve, reject) => {
    const [client, serverSock] = makeDuplexPair();
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        client.destroy();
        serverSock.destroy();
        reject(new Error(`Timed out waiting for in-memory HTTP response: ${requestLine}`));
      }
    }, CHILD_TIMEOUT_MS);

    client.on('data', (chunk) => chunks.push(chunk));
    client.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    client.on('end', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        try {
          resolve(parseRawHttpResponse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      }
    });

    server.emit('connection', serverSock);

    let wire = `${requestLine}\r\nHost: ${hostHeader}\r\nConnection: close\r\n`;
    if (body) {
      wire += `Content-Length: ${Buffer.byteLength(body)}\r\n`;
    }
    wire += '\r\n';
    if (body) {
      wire += body;
    }
    client.end(wire);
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

function sendTcpRawHttp(port, requestLine, hostHeader = `127.0.0.1:${port}`) {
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
      try {
        resolve(parseRawHttpResponse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        reject(err);
      }
    });
  });
}

async function openAppTarget(server) {
  const { canListen, canConnect } = await loopbackCapsPromise;
  if (canListen && canConnect) {
    const port = await listenApp(server);
    return {
      port,
      request: ({ method = 'GET', path: reqPath = '/', body }) =>
        httpRequest({ port, method, path: reqPath, body }),
      raw: (requestLine, hostHeader = `127.0.0.1:${port}`) =>
        sendTcpRawHttp(port, requestLine, hostHeader),
      close: () => closeServer(server),
    };
  }
  const virtualPort = 8080;
  return {
    port: virtualPort,
    request: ({ method = 'GET', path: reqPath = '/', body }) =>
      sendInMemoryRawHttp(server, `${method} ${reqPath} HTTP/1.1`, {
        hostHeader: `127.0.0.1:${virtualPort}`,
        body,
      }),
    raw: (requestLine, hostHeader = `127.0.0.1:${virtualPort}`) =>
      sendInMemoryRawHttp(server, requestLine, { hostHeader }),
    close: () => closeServer(server),
  };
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

test('importing src/server.mjs does not start listening even with PORT set and module path in argv[1]', async () => {
  const { canListen, canConnect } = await loopbackCapsPromise;

  const resUnset = await runChildToExit(['-e', "import('./src/server.mjs')"]);
  assert.equal(resUnset.code, 0);
  assert.equal(resUnset.stdout, '');
  assert.equal(resUnset.stderr, '');

  const testPort = canListen ? await getFreePort() : 45678;
  const resArgv = await runChildToExit(
    ['-e', 'await import(process.argv[1])', './src/server.mjs'],
    { PORT: String(testPort) },
  );
  assert.equal(resArgv.code, 0);
  assert.equal(resArgv.stdout, '');
  assert.equal(resArgv.stderr, '');
  if (canConnect) {
    assert.equal(await canConnectTcp('127.0.0.1', testPort), false);
  }
});

test('createApp() returns distinct unstarted http.Server instances that handle requests independently', async () => {
  const s1 = createApp();
  const s2 = createApp('ignored-arg');
  assert.ok(s1 instanceof http.Server);
  assert.ok(s2 instanceof http.Server);
  assert.notEqual(s1, s2);
  assert.equal(s1.listening, false);
  assert.equal(s2.listening, false);

  const [t1, t2] = await Promise.all([openAppTarget(s1), openAppTarget(s2)]);
  try {
    const [r1, r2] = await Promise.all([
      t1.request({ path: '/health' }),
      t2.request({ path: '/other' }),
    ]);
    assert.equal(r1.statusCode, 200);
    assert.equal(r1.headers['content-type'], 'application/json');
    assert.equal(r1.body, HEALTH_BODY);
    assert.equal(r2.statusCode, 404);
    assert.equal(r2.headers['content-type'], 'application/json');
    assert.equal(r2.body, NOT_FOUND_BODY);
  } finally {
    await Promise.all([t1.close(), t2.close()]);
  }
});

test('GET /health returns 200 application/json with exact payload for origin-form and absolute-form requests', async () => {
  const target = await openAppTarget(createApp());
  try {
    for (const reqPath of ['/health', '/health?', '/health?foo=bar&x=1']) {
      const res = await target.request({ method: 'GET', path: reqPath });
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, HEALTH_BODY);
      assert.deepEqual(JSON.parse(res.body), { id: 'sandbox', status: 'ok' });
    }

    const absoluteTargets = [
      `GET http://127.0.0.1:${target.port}/health HTTP/1.1`,
      `GET HTTP://127.0.0.1:${target.port}/health?a=1 HTTP/1.1`,
      `GET https://127.0.0.1:${target.port}/health HTTP/1.1`,
      `GET http://[::1]:${target.port}/health HTTP/1.1`,
    ];
    for (const requestLine of absoluteTargets) {
      const res = await target.raw(requestLine);
      assert.equal(res.statusCode, 200, `Expected 200 for ${requestLine}`);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, HEALTH_BODY);
    }

    const concurrent = await Promise.all(
      Array.from({ length: 10 }, () => target.request({ method: 'GET', path: '/health' })),
    );
    for (const res of concurrent) {
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, HEALTH_BODY);
    }
  } finally {
    await target.close();
  }
});

test('non-GET methods on /health return 405 with Allow: GET', async () => {
  const target = await openAppTarget(createApp());
  try {
    const postRes = await target.request({ method: 'POST', path: '/health', body: 'payload' });
    assert.equal(postRes.statusCode, 405);
    assert.equal(postRes.headers.allow, 'GET');
    assert.equal(postRes.headers['content-type'], 'application/json');
    assert.equal(postRes.body, METHOD_NOT_ALLOWED_BODY);

    for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const res = await target.request({ method, path: '/health' });
      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.allow, 'GET');
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, METHOD_NOT_ALLOWED_BODY);
    }

    const headRes = await target.raw('HEAD /health HTTP/1.1');
    assert.equal(headRes.statusCode, 405);
    assert.equal(headRes.headers.allow, 'GET');
    assert.equal(headRes.headers['content-type'], 'application/json');
    assert.equal(headRes.body, '');

    const absPostRes = await target.raw(`POST http://127.0.0.1:${target.port}/health HTTP/1.1`);
    assert.equal(absPostRes.statusCode, 405);
    assert.equal(absPostRes.headers.allow, 'GET');
    assert.equal(absPostRes.headers['content-type'], 'application/json');
    assert.equal(absPostRes.body, METHOD_NOT_ALLOWED_BODY);
  } finally {
    await target.close();
  }
});

test('non-/health paths return 404 application/json with exact not_found payload', async () => {
  const target = await openAppTarget(createApp());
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
      const res = await target.request({ method: 'GET', path: reqPath });
      assert.equal(res.statusCode, 404, `Expected 404 for ${reqPath}`);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, NOT_FOUND_BODY);
      assert.deepEqual(JSON.parse(res.body), { id: 'sandbox', status: 'not_found' });
    }

    for (const method of ['POST', 'DELETE']) {
      const res = await target.request({ method, path: '/unknown' });
      assert.equal(res.statusCode, 404);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, NOT_FOUND_BODY);
    }

    const headMissing = await target.raw('HEAD /unknown HTTP/1.1');
    assert.equal(headMissing.statusCode, 404);
    assert.equal(headMissing.headers['content-type'], 'application/json');
    assert.equal(headMissing.body, '');

    const absoluteNonHealth = [
      `GET http://127.0.0.1:${target.port}/other HTTP/1.1`,
      `GET http://127.0.0.1:${target.port} HTTP/1.1`,
      `GET http://127.0.0.1:${target.port}//health HTTP/1.1`,
      `GET http://127.0.0.1:${target.port}/a/../health HTTP/1.1`,
      `GET http://127.0.0.1:${target.port}?x=/health HTTP/1.1`,
      'GET http:///health HTTP/1.1',
      'GET ftp://127.0.0.1/health HTTP/1.1',
      'OPTIONS * HTTP/1.1',
    ];
    for (const requestLine of absoluteNonHealth) {
      const res = await target.raw(requestLine);
      assert.equal(res.statusCode, 404, `Expected 404 for ${requestLine}`);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, NOT_FOUND_BODY);
    }
  } finally {
    await target.close();
  }
});

test('node src/server.mjs binds exclusively to 127.0.0.1:$PORT, stays running across requests, and exits cleanly on SIGTERM', async () => {
  const { canListen, canConnect } = await loopbackCapsPromise;
  if (!canListen) {
    const res = await runChildToExit([SERVER_PATH], { PORT: '45678' });
    assert.notEqual(res.code, 0);
    assert.match(res.stderr, /Failed to listen on 127\.0\.0\.1:45678:/);
    return;
  }

  const freePort = await getFreePort();
  const running = await startCliServer(String(freePort));
  const keepAliveAgent = new http.Agent({ keepAlive: true });

  try {
    assert.equal(running.port, freePort);

    if (canConnect) {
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
    }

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
  const { canListen, canConnect } = await loopbackCapsPromise;
  if (!canListen) {
    const leadingZeroRes = await runChildToExit([SERVER_PATH], { PORT: '045678' });
    assert.notEqual(leadingZeroRes.code, 0);
    assert.match(leadingZeroRes.stderr, /Failed to listen on 127\.0\.0\.1:45678:/);

    for (const ephemeralPort of ['0', '00']) {
      const res = await runChildToExit([SERVER_PATH], { PORT: ephemeralPort });
      assert.notEqual(res.code, 0);
      assert.match(res.stderr, /Failed to listen on 127\.0\.0\.1:0:/);
    }
    return;
  }

  const freePort = await getFreePort();
  const leadingZeroServer = await startCliServer(`0${freePort}`);
  try {
    assert.equal(leadingZeroServer.port, freePort);
    if (canConnect) {
      const res = await httpRequest({ port: freePort, path: '/health' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body, HEALTH_BODY);
    }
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
      if (canConnect) {
        const res = await httpRequest({ port: ephemeral.port, path: '/health' });
        assert.equal(res.statusCode, 200);
        assert.equal(res.body, HEALTH_BODY);
      }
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
  const { canListen } = await loopbackCapsPromise;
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

  if (canListen) {
    const blocker = createApp();
    const busyPort = await listenApp(blocker);
    try {
      const res = await runChildToExit([SERVER_PATH], { PORT: String(busyPort) });
      assert.notEqual(res.code, 0);
      assert.ok(res.stderr.length > 0);
    } finally {
      await closeServer(blocker);
    }
  }
});
