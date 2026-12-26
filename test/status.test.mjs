import assert from 'node:assert/strict';
import http from 'node:http';
import { Duplex } from 'node:stream';
import test from 'node:test';
import { createApp } from '../src/server.mjs';

const STATUS = '{"id":"sandbox-status","state":"running"}';
const NOT_FOUND = '{"id":"sandbox","status":"not_found"}';
let [canListen, useMem] = [true, false];
const portOf = (s) => s.address()?.port ?? 8080;

const listenOpen = (s, port) => new Promise((res, rej) => s.once('error', rej)
  .listen(port, '127.0.0.1', () => (s.removeListener('error', rej), res(s))));
async function openServer(s, port = 0) {
  if (!canListen) return s;
  try { return await listenOpen(s, port); } catch (err) {
    if (err.code !== 'EPERM' && err.code !== 'EACCES') throw err;
    return ((canListen = false), (useMem = true), s);
  }
}
const closeServer = (s) => (!s.listening ? Promise.resolve() : new Promise((res, rej) => {
  s.close((err) => (err ? rej(err) : res()));
  s.closeAllConnections?.();
}));
async function withServers(openers, fn) {
  const opened = [];
  let failed = false;
  try { for (const open of openers) opened.push(await open()); return await fn(opened); }
  catch (err) { failed = true; throw err; } finally {
    const res = await Promise.allSettled([...opened].reverse().map(closeServer));
    if (!failed) { const r = res.find((x) => x.status === 'rejected'); if (r) throw r.reason; }
  }
}
function makePair(server) {
  let a, b;
  const id = function () { return this; };
  const mk = (o) => Object.assign(new Duplex({ read() {}, write(c, _, cb) { if (!o().destroyed) o().push(c); cb(); },
    final(cb) { if (!o().readableEnded) o().push(null); cb(); }, destroy(e, cb) { if (o() && !o().readableEnded) o().push(null); cb(e); },
  }), { remoteAddress: '127.0.0.1', setTimeout: id, setNoDelay: id, setKeepAlive: id, ref: id, unref: id });
  return ([a, b] = [mk(() => b), mk(() => a)], server.emit('connection', b), a);
}
async function send(server, method, reqPath, { body, agent } = {}) {
  const run = () => new Promise((resolve, reject) => {
    const opts = { host: '127.0.0.1', port: portOf(server), method, path: reqPath };
    if (useMem && agent) { agent.createConnection = () => makePair(server); opts.agent = agent; }
    else if (useMem) opts.createConnection = () => makePair(server);
    else opts.agent = agent ?? false;
    http.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c))
        .on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    }).once('error', reject).end(body);
  });
  try { return await run(); } catch (err) {
    if (useMem || (err.code !== 'EPERM' && err.code !== 'EACCES')) throw err;
    return ((useMem = true), run());
  }
}
function check(res, status, body, { allow, head } = {}) {
  assert.deepEqual([res.status, res.headers['content-type'], res.headers['content-length']],
    [status, 'application/json', String(Buffer.byteLength(body))]);
  assert.deepEqual([res.headers.allow, res.body], [allow, head ? '' : body]);
}

test('GET /status returns 200 JSON while non-GET, near-miss, and existing routes keep exact responses', async () => {
  await withServers([() => openServer(createApp())], async ([server]) => {
    const port = portOf(server);
    for (const p of ['/status', '/status?', '/status?a=1', `/status?${'a'.repeat(4096)}`, `http://127.0.0.1:${port}/status`]) {
      const res = await send(server, 'GET', p);
      check(res, 200, STATUS);
      assert.deepEqual(JSON.parse(res.body), { id: 'sandbox-status', state: 'running' });
    }
    for (const r of await Promise.all(Array.from({ length: 5 }, () => send(server, 'GET', '/status')))) check(r, 200, STATUS);
    const agent = new http.Agent({ keepAlive: true });
    try {
      for (const [m, s, b] of [['GET', 200, STATUS], ['POST', 404, NOT_FOUND], ['GET', 200, STATUS]])
        check(await send(server, m, '/status', { agent }), s, b);
    } finally { agent.destroy(); }
    for (const [m, p, s, b, o] of [
      ...['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((x) => [x, '/status', 404, NOT_FOUND]),
      ['POST', '/status', 404, NOT_FOUND, { body: '{"x":1}' }], ['HEAD', '/status', 404, NOT_FOUND, { head: true }],
      ...['/', '/status/', '/STATUS', '//status', '/%73tatus', `/status/${'a'.repeat(4096)}`, `http://127.0.0.1:${port}/status#f`,
        `http://127.0.0.1:${port}/status\\x`, 'ftp://127.0.0.1/status'].map((x) => ['GET', x, 404, NOT_FOUND]),
      ['GET', '/health', 200, '{"id":"sandbox","status":"ok"}'],
      ['POST', '/health', 405, '{"id":"sandbox","status":"method_not_allowed"}', { allow: 'GET' }],
      ['GET', '/ready', 200, '{"id":"sandbox-ready","ready":"yes"}'], ['POST', '/ready', 404, NOT_FOUND],
      ['GET', '/info', 200, '{"id":"sandbox-info","name":"sup-e2e-sandbox"}'], ['POST', '/info', 404, NOT_FOUND],
      ['GET', '/about', 200, '{"id":"sandbox-about","kind":"practice"}'], ['POST', '/about', 404, NOT_FOUND],
      ['GET', '/unknown', 404, NOT_FOUND],
    ]) check(await send(server, m, p, o), s, b, o);
  });
});

test('withServers closes every opened server on exit, partial-open failure, throw, and close error', async () => {
  assert.equal(await withServers([], (s) => (assert.deepEqual(s, []), 'ok')), 'ok');
  const [s1, s2, s3, t1, t2, real] = Array.from({ length: 6 }, createApp);
  let [p1, p2, called, pair, closed] = [0, 0, false, [], []];
  await withServers([() => openServer(createApp()), () => openServer(createApp())], async ([a, b]) => {
    pair = [a, b];
    check(await send(a, 'GET', '/status'), 200, STATUS); check(await send(b, 'POST', '/status'), 404, NOT_FOUND);
  });
  const mk = (n) => ({ listening: true, close: (cb) => (closed.push(n), cb()) });
  await assert.rejects(() => withServers([() => mk(1), () => mk(2), () => { throw new Error('open_fail'); }],
    () => { called = true; }), /open_fail/);
  assert.deepEqual([called, closed, ...pair.map((s) => s.listening)], [false, [2, 1], false, false]);
  if (canListen) {
    await assert.rejects(() => withServers([async () => ((p1 = portOf(await openServer(s1))), s1),
      async () => ((p2 = portOf(await openServer(s2))), s2), () => openServer(s3, p1)],
    () => { called = true; }), { code: 'EADDRINUSE' });
    assert.deepEqual([called, s1.listening, s2.listening, s3.listening], [false, false, false, false]);
    await withServers([() => openServer(createApp(), p1), () => openServer(createApp(), p2)], () => {});
  }
  await assert.rejects(() => withServers([() => openServer(t1), () => openServer(t2)], () => { throw new Error('boom'); }), /boom/);
  const bad = { listening: true, close: (cb) => cb(new Error('close_failed')) };
  await assert.rejects(() => withServers([() => openServer(real), () => bad], () => {}), /close_failed/);
  assert.deepEqual([t1.listening, t2.listening, real.listening], [false, false, false]);
});
