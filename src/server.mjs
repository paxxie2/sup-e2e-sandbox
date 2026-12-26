import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HEALTH_BODY = '{"id":"sandbox","status":"ok"}';
const READY_BODY = '{"id":"sandbox-ready","ready":"yes"}';
const INFO_BODY = '{"id":"sandbox-info","name":"sup-e2e-sandbox"}';
const ABOUT_BODY = '{"id":"sandbox-about","kind":"practice"}';
const STATUS_BODY = '{"id":"sandbox-status","state":"running"}';
const NOT_FOUND_BODY = '{"id":"sandbox","status":"not_found"}';
const METHOD_NOT_ALLOWED_BODY = '{"id":"sandbox","status":"method_not_allowed"}';
const BIND_HOST = '127.0.0.1';

function extractPathname(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) {
    return '';
  }

  if (rawUrl.startsWith('/')) {
    const queryIndex = rawUrl.indexOf('?');
    return queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
  }

  if (/^https?:\/\//i.test(rawUrl)) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return '';
    }
    if (!parsed.host || parsed.hash !== '') {
      return '';
    }

    const authorityStart = rawUrl.indexOf('://') + 3;
    const queryIndex = rawUrl.indexOf('?', authorityStart);
    const beforeQuery =
      queryIndex === -1
        ? rawUrl.slice(authorityStart)
        : rawUrl.slice(authorityStart, queryIndex);

    if (beforeQuery.includes('\\') || beforeQuery.includes('#')) {
      return '';
    }

    const slashIndex = beforeQuery.indexOf('/');
    if (slashIndex === 0) {
      return '';
    }
    if (slashIndex === -1) {
      return '/';
    }
    return beforeQuery.slice(slashIndex);
  }

  return '';
}

function sendJson(res, statusCode, body, extraHeaders) {
  const headers = {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
    ...extraHeaders,
  };
  res.writeHead(statusCode, headers);
  res.end(body);
}

function handleRequest(req, res) {
  const pathname = extractPathname(req.url);

  if (pathname === '/ready' && req.method === 'GET') {
    sendJson(res, 200, READY_BODY);
    return;
  }

  if (pathname === '/info' && req.method === 'GET') {
    sendJson(res, 200, INFO_BODY);
    return;
  }

  if (pathname === '/about' && req.method === 'GET') {
    sendJson(res, 200, ABOUT_BODY);
    return;
  }

  if (pathname === '/status' && req.method === 'GET') {
    sendJson(res, 200, STATUS_BODY);
    return;
  }

  if (pathname !== '/health') {
    sendJson(res, 404, NOT_FOUND_BODY);
    return;
  }

  if (req.method === 'GET') {
    sendJson(res, 200, HEALTH_BODY);
    return;
  }

  sendJson(res, 405, METHOD_NOT_ALLOWED_BODY, { allow: 'GET' });
}

export function createApp() {
  return http.createServer(handleRequest);
}

function hasNonScriptExecArg(execArgv) {
  for (const arg of execArgv) {
    if (
      arg === '-e' ||
      arg === '--eval' ||
      arg.startsWith('--eval=') ||
      arg === '-p' ||
      arg === '--print' ||
      arg.startsWith('--print=') ||
      arg === '-c' ||
      arg === '--check' ||
      arg === '-i' ||
      arg === '--interactive' ||
      arg === '--test' ||
      /^-[a-zA-Z]*[epci][a-zA-Z]*$/.test(arg)
    ) {
      return true;
    }
  }
  return false;
}

function isDirectRun() {
  if (typeof import.meta.main === 'boolean') {
    return import.meta.main;
  }
  if (hasNonScriptExecArg(process.execArgv) || !process.argv[1]) {
    return false;
  }
  try {
    const currentFile = fs.realpathSync(fileURLToPath(import.meta.url));
    const entryFile = fs.realpathSync(path.resolve(process.argv[1]));
    return currentFile === entryFile;
  } catch {
    return false;
  }
}

function parsePort(rawPort) {
  if (typeof rawPort !== 'string' || !/^\d+$/.test(rawPort)) {
    return null;
  }
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
    return null;
  }
  return port;
}

function startCli() {
  const port = parsePort(process.env.PORT);
  if (port === null) {
    process.stderr.write(
      `Invalid or missing PORT environment variable: ${JSON.stringify(process.env.PORT ?? '')}. Expected an integer in 0..65535.\n`,
    );
    process.exit(1);
    return;
  }

  const server = createApp();

  server.on('error', (err) => {
    process.stderr.write(`Failed to listen on ${BIND_HOST}:${port}: ${err.message}\n`);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    server.close(() => {
      process.exit(0);
    });
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(port, BIND_HOST, () => {
    const address = server.address();
    const boundPort = address && typeof address === 'object' ? address.port : port;
    process.stdout.write(`Listening on http://${BIND_HOST}:${boundPort}\n`);
  });
}

if (isDirectRun()) {
  startCli();
}
