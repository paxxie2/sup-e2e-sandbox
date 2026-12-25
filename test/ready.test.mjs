import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { Duplex } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_PATH = path.join(REPO_ROOT, 'src', 'server.mjs');
const HEALTH_BODY = '{"id":"sandbox","status":"ok"}';
const READY_BODY = '{"id":"sandbox-ready","ready":"yes"}';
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

function tryParseSingleHttpResponse(raw, method) {
  const sepIndex = raw.indexOf('\r\n\r\n');
  if (sepIndex === -1) {
    return null;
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
  const bodyStart = sepIndex + 4;
  const contentLength = Number.parseInt(headers['content-length'] ?? '0', 10);
  const wireBodyLen = method === 'HEAD' ? 0 : contentLength;
  const bodyEnd = bodyStart + wireBodyLen;
  if (Buffer.byteLength(raw.slice(bodyStart)) < wireBodyLen) {
    return null;
  }
  return {
    response: {
      statusCode: Number.parseInt(statusMatch[1], 10),
      headers,
      body: raw.slice(bodyStart, bodyEnd),
    },
    remaining: raw.slice(bodyEnd),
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

function sendInMemoryKeepAliveSequence(server, requests, hostHeader = '127.0.0.1:8080') {
  return new Promise((resolve, reject) => {
    const [client, serverSock] = makeDuplexPair();
    const responses = [];
    let buffer = '';
    let index = 0;
    let settled = false;

    const finish = (err, result) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        client.destroy();
        serverSock.destroy();
        if (err) {
          reject(err);
        } else {
          resolve(result);
        }
      }
    };

    const timer = setTimeout(() => {
      finish(new Error('Timed out waiting for in-memory keep-alive HTTP responses'));
    }, CHILD_TIMEOUT_MS);

    const writeNext = () => {
      const { method = 'GET', path: reqPath = '/', body } = requests[index];
      const connectionHeader = index === requests.length - 1 ? 'close' : 'keep-alive';
      let wire = `${method} ${reqPath} HTTP/1.1\r\nHost: ${hostHeader}\r\nConnection: ${connectionHeader}\r\n`;
      if (body) {
        wire += `Content-Length: ${Buffer.byteLength(body)}\r\n`;
      }
      wire += '\r\n';
      if (body) {
        wire += body;
      }
      client.write(wire);
    };

    client.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      try {
        while (index < requests.length) {
          const parsed = tryParseSingleHttpResponse(buffer, requests[index].method ?? 'GET');
          if (!parsed) {
            break;
          }
          responses.push(parsed.response);
          buffer = parsed.remaining;
          index += 1;
          if (index < requests.length) {
            writeNext();
          } else {
            finish(null, responses);
            return;
          }
        }
      } catch (err) {
        finish(err);
      }
    });

    client.on('error', (err) => finish(err));
    client.on('end', () => {
      if (index < requests.length) {
        finish(new Error(`Connection closed early after ${index}/${requests.length} keep-alive responses`));
      }
    });

    server.emit('connection', serverSock);
    writeNext();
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
      isLoopback: true,
      request: ({ method = 'GET', path: reqPath = '/', body, agent = false }) =>
        httpRequest({ port, method, path: reqPath, body, agent }),
      raw: (requestLine, hostHeader = `127.0.0.1:${port}`) =>
        sendTcpRawHttp(port, requestLine, hostHeader),
      keepAliveSequence: async (requests) => {
        const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
        try {
          const results = [];
          for (const req of requests) {
            results.push(await httpRequest({ port, ...req, agent }));
          }
          return results;
        } finally {
          agent.destroy();
        }
      },
      close: () => closeServer(server),
    };
  }
  const virtualPort = 8080;
  return {
    port: virtualPort,
    isLoopback: false,
    request: ({ method = 'GET', path: reqPath = '/', body }) =>
      sendInMemoryRawHttp(server, `${method} ${reqPath} HTTP/1.1`, {
        hostHeader: `127.0.0.1:${virtualPort}`,
        body,
      }),
    raw: (requestLine, hostHeader = `127.0.0.1:${virtualPort}`) =>
      sendInMemoryRawHttp(server, requestLine, { hostHeader }),
    keepAliveSequence: (requests) =>
      sendInMemoryKeepAliveSequence(server, requests, `127.0.0.1:${virtualPort}`),
    close: () => closeServer(server),
  };
}

function startCliServer(portEnv) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    env.PORT = portEnv;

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

function assertReadyResponse(res, label = 'GET /ready') {
  assert.equal(res.statusCode, 200, `Expected 200 for ${label}`);
  assert.equal(res.headers['content-type'], 'application/json', `Expected application/json for ${label}`);
  assert.equal(res.headers['content-length'], '36', `Expected Content-Length 36 for ${label}`);
  assert.equal(res.headers.allow, undefined, `Expected no Allow header for ${label}`);
  assert.equal(res.body, READY_BODY, `Expected exact READY_BODY for ${label}`);
  const parsed = JSON.parse(res.body);
  assert.deepEqual(parsed, { id: 'sandbox-ready', ready: 'yes' });
  assert.deepEqual(Object.keys(parsed), ['id', 'ready']);
}

function assertNotFoundResponse(res, { label = '404 request', expectEmptyBody = false } = {}) {
  assert.equal(res.statusCode, 404, `Expected 404 for ${label}`);
  assert.equal(res.headers['content-type'], 'application/json', `Expected application/json for ${label}`);
  assert.equal(res.headers['content-length'], '37', `Expected Content-Length 37 for ${label}`);
  assert.equal(res.headers.allow, undefined, `Expected no Allow header for ${label}`);
  assert.equal(res.body, expectEmptyBody ? '' : NOT_FOUND_BODY, `Unexpected body for ${label}`);
}

test('GET /ready returns 200 application/json with exact payload for origin-form and absolute-form requests', async () => {
  const target = await openAppTarget(createApp());
  try {
    const originPaths = [
      '/ready',
      '/ready?',
      '/ready?foo=bar&x=1',
      `/ready?${'a'.repeat(4096)}`,
    ];
    for (const reqPath of originPaths) {
      const res = await target.request({ method: 'GET', path: reqPath });
      assertReadyResponse(res, `GET ${reqPath}`);
    }

    const absoluteTargets = [
      `GET http://127.0.0.1:${target.port}/ready HTTP/1.1`,
      `GET HTTP://127.0.0.1:${target.port}/ready?a=1 HTTP/1.1`,
      `GET https://127.0.0.1:${target.port}/ready HTTP/1.1`,
      `GET http://[::1]:${target.port}/ready HTTP/1.1`,
    ];
    for (const requestLine of absoluteTargets) {
      const res = await target.raw(requestLine);
      assertReadyResponse(res, requestLine);
    }
  } finally {
    await target.close();
  }
});

test('GET /ready handles repeated, concurrent, keep-alive interleaved, and multi-instance requests consistently', async () => {
  const target1 = await openAppTarget(createApp());
  try {
    const target2 = await openAppTarget(createApp());
    try {
      const concurrent = await Promise.all(
        Array.from({ length: 10 }, () => target1.request({ method: 'GET', path: '/ready' })),
      );
      for (const res of concurrent) {
        assertReadyResponse(res, 'concurrent GET /ready');
      }

      const sequence = await target1.keepAliveSequence([
        { method: 'GET', path: '/ready' },
        { method: 'GET', path: '/health' },
        { method: 'POST', path: '/ready' },
        { method: 'GET', path: '/ready' },
      ]);
      assertReadyResponse(sequence[0], 'keep-alive #1 GET /ready');
      assert.equal(sequence[1].statusCode, 200);
      assert.equal(sequence[1].headers['content-type'], 'application/json');
      assert.equal(sequence[1].body, HEALTH_BODY);
      assertNotFoundResponse(sequence[2], { label: 'keep-alive #3 POST /ready' });
      assertReadyResponse(sequence[3], 'keep-alive #4 GET /ready');

      const [r1, r2] = await Promise.all([
        target1.request({ method: 'GET', path: '/ready' }),
        target2.request({ method: 'POST', path: '/ready' }),
      ]);
      assertReadyResponse(r1, 'instance 1 GET /ready');
      assertNotFoundResponse(r2, { label: 'instance 2 POST /ready' });
    } finally {
      await target2.close();
    }
  } finally {
    await target1.close();
  }
});

test('non-GET methods on /ready preserve exact 404 not_found response with no Allow header', async () => {
  const target = await openAppTarget(createApp());
  try {
    const postEmpty = await target.request({ method: 'POST', path: '/ready' });
    assertNotFoundResponse(postEmpty, { label: 'POST /ready (empty body)' });

    const postJson = await target.request({ method: 'POST', path: '/ready', body: '{"x":1}' });
    assertNotFoundResponse(postJson, { label: 'POST /ready (JSON body)' });

    const postQuery = await target.request({ method: 'POST', path: '/ready?a=1' });
    assertNotFoundResponse(postQuery, { label: 'POST /ready?a=1' });

    const absPost = await target.raw(`POST http://127.0.0.1:${target.port}/ready HTTP/1.1`);
    assertNotFoundResponse(absPost, { label: 'POST absolute-form /ready' });

    for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const res = await target.request({ method, path: '/ready' });
      assertNotFoundResponse(res, { label: `${method} /ready` });
    }

    const headRes = await target.raw('HEAD /ready HTTP/1.1');
    assertNotFoundResponse(headRes, { label: 'HEAD /ready', expectEmptyBody: true });
  } finally {
    await target.close();
  }
});

test('near-miss, extreme, and malformed paths around /ready preserve exact 404 not_found response', async () => {
  const target = await openAppTarget(createApp());
  try {
    const originPaths = [
      '/',
      '/unknown',
      '/ready/',
      '/READY',
      '/Ready',
      '//ready',
      '//127.0.0.1/ready',
      '/ready/extra',
      '/ready2',
      '/%72eady',
      '/a/../ready',
      '/%E0%A4%A',
      `/ready/${'a'.repeat(4096)}`,
    ];
    for (const reqPath of originPaths) {
      const res = await target.request({ method: 'GET', path: reqPath });
      assertNotFoundResponse(res, { label: `GET ${reqPath}` });
    }

    const rawRequests = [
      'OPTIONS * HTTP/1.1',
      `GET http://127.0.0.1:${target.port}//ready HTTP/1.1`,
      `GET http://127.0.0.1:${target.port}/a/../ready HTTP/1.1`,
      `GET http://127.0.0.1:${target.port}?x=/ready HTTP/1.1`,
      'GET http:///ready HTTP/1.1',
      'GET ftp://127.0.0.1/ready HTTP/1.1',
      `GET http://127.0.0.1:${target.port}/ready#frag HTTP/1.1`,
    ];
    for (const requestLine of rawRequests) {
      const res = await target.raw(requestLine);
      assertNotFoundResponse(res, { label: requestLine });
    }
  } finally {
    await target.close();
  }
});

test('existing /health endpoint responses (200 for GET and 405 with Allow: GET for non-GET) remain unchanged', async () => {
  const target = await openAppTarget(createApp());
  try {
    for (const reqPath of ['/health', '/health?foo=bar']) {
      const res = await target.request({ method: 'GET', path: reqPath });
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.headers['content-length'], String(Buffer.byteLength(HEALTH_BODY)));
      assert.equal(res.headers.allow, undefined);
      assert.equal(res.body, HEALTH_BODY);
    }

    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const res = await target.request({ method, path: '/health' });
      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.allow, 'GET');
      assert.equal(res.headers['content-type'], 'application/json');
      assert.equal(res.body, METHOD_NOT_ALLOWED_BODY);
    }

    const headHealth = await target.raw('HEAD /health HTTP/1.1');
    assert.equal(headHealth.statusCode, 405);
    assert.equal(headHealth.headers.allow, 'GET');
    assert.equal(headHealth.headers['content-type'], 'application/json');
    assert.equal(headHealth.body, '');
  } finally {
    await target.close();
  }
});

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

test('node src/server.mjs serves GET /ready end to end and preserves GET /health and POST /ready', async () => {
  const { canListen, canConnect } = await loopbackCapsPromise;
  if (!canListen) {
    const res = await runChildToExit([SERVER_PATH], { PORT: '45679' });
    assert.notEqual(res.code, 0);
    assert.match(res.stderr, /Failed to listen on 127\.0\.0\.1:45679:/);
    return;
  }

  const freePort = await getFreePort();
  const running = await startCliServer(String(freePort));

  try {
    assert.equal(running.port, freePort);

    if (canConnect) {
      const readyRes = await httpRequest({ port: freePort, method: 'GET', path: '/ready' });
      assertReadyResponse(readyRes, 'CLI GET /ready');
      assert.equal(JSON.parse(readyRes.body).ready, 'yes');

      const healthRes = await httpRequest({ port: freePort, method: 'GET', path: '/health' });
      assert.equal(healthRes.statusCode, 200);
      assert.equal(healthRes.headers['content-type'], 'application/json');
      assert.equal(healthRes.body, HEALTH_BODY);

      const postReadyRes = await httpRequest({ port: freePort, method: 'POST', path: '/ready' });
      assertNotFoundResponse(postReadyRes, { label: 'CLI POST /ready' });
    }

    assert.equal(running.child.exitCode, null);

    const exitResult = await stopCliServer(running.child, 'SIGTERM');
    assert.equal(exitResult.code, 0);
  } finally {
    if (running.child.exitCode === null && running.child.signalCode === null) {
      running.child.kill('SIGKILL');
    }
  }
});
