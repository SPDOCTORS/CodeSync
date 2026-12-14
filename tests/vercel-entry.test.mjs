import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vercelHandler from '../api/index.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('api/index.js exports a callable default serverless handler function', () => {
  assert.equal(typeof vercelHandler, 'function');
});

test('vercelHandler serves /healthz directly', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '/healthz',
    headers: {},
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 200);
  assert.deepEqual(JSON.parse(responseBody), { ok: true, store: 'memory' });
});

test('vercelHandler recovers target path from x-matched-path when rewritten by Vercel', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '/api',
    headers: {
      'x-matched-path': '/healthz',
    },
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 200);
  assert.deepEqual(JSON.parse(responseBody), { ok: true, store: 'memory' });
  assert.equal(req.url, '/healthz');
});

test('vercelHandler preserves query parameters when recovering path from x-matched-path', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '/api?state=test_state&code=test_code',
    headers: {
      'x-matched-path': '/v1/oauth/github/callback',
    },
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  // /v1/oauth/github/callback will reject with 400 Expired OAuth response because state is unknown
  assert.equal(statusCode, 400);
  assert.deepEqual(JSON.parse(responseBody), { error: 'Expired OAuth response.' });
  assert.equal(req.url, '/v1/oauth/github/callback?state=test_state&code=test_code');
});

test('vercelHandler preserves 401 rejection for unauthenticated /v1/github/session', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '/api',
    headers: {
      'x-matched-path': '/v1/github/session',
    },
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 401);
  assert.deepEqual(JSON.parse(responseBody), { error: 'Sign in again.' });
});

test('vercelHandler handles Vercel edge request headers (x-forwarded-proto and x-forwarded-host)', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '/healthz',
    headers: {
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'codesync-backend.vercel.app',
      host: 'codesync-backend.vercel.app',
    },
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 200);
  assert.deepEqual(JSON.parse(responseBody), { ok: true, store: 'memory' });
});

test('vercelHandler safely sanitizes double-slash or missing-slash URLs without throwing Invalid URL', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '//healthz',
    headers: {
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'codesync-backend.vercel.app',
    },
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 200);
  assert.deepEqual(JSON.parse(responseBody), { ok: true, store: 'memory' });

  // Test missing leading slash
  statusCode = null;
  responseBody = '';
  const reqNoSlash = {
    method: 'GET',
    url: 'healthz',
    headers: {},
  };
  await vercelHandler(reqNoSlash, res);
  assert.equal(statusCode, 200);
  assert.deepEqual(JSON.parse(responseBody), { ok: true, store: 'memory' });
});

test('vercelHandler handles x-matched-path with embedded query without duplicating query params', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: '/api?state=test_state',
    headers: {
      'x-matched-path': '/v1/oauth/github/callback?state=test_state',
    },
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 400);
  assert.equal(req.url, '/v1/oauth/github/callback?state=test_state');
});

test('createSessionStore fails closed when REDIS_URL is malformed with safe diagnostic', async () => {
  const { createSessionStore } = await import('../server/session-store.mjs');
  // Pass a Redis URL with special characters in password that breaks ioredis new URL()
  assert.throws(
    () => createSessionStore({ redisUrl: 'redis://default:pass#word?@host:6379' }),
    err => {
      assert.ok(err.message.includes('[REDIS_URL configuration error]'));
      // Verify no password/credentials are leaked in error message
      assert.ok(!err.message.includes('pass#word'));
      return true;
    }
  );
});

test('serverless entry stays alive and reports 503 when REDIS_URL is malformed', () => {
  const secretFragment = 'private-password-fragment';
  const script = `
    import handler from './api/index.js';
    let statusCode;
    let responseBody = '';
    await handler(
      { method: 'GET', url: '/healthz', headers: {} },
      { writeHead(status) { statusCode = status; }, end(data) { responseBody = data; } },
    );
    process.stdout.write(JSON.stringify({ statusCode, responseBody }));
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
    env: {
      ...process.env,
      PUBLIC_BASE_URL: 'https://codesync.example.com',
      REDIS_URL: `redis://default:${secretFragment}#broken@host:6379`,
    },
  });

  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes(secretFragment));
  assert.ok(!result.stderr.includes(secretFragment));
  const response = JSON.parse(result.stdout);
  assert.equal(response.statusCode, 503);
  assert.deepEqual(JSON.parse(response.responseBody), {
    ok: false,
    store: 'unavailable',
    error: 'Session store unavailable.',
  });
});

test('Vercel runtime disables in-memory fallback when REDIS_URL is missing and fails closed', () => {
  const script = `
    import handler from './api/index.js';
    const invoke = async (url) => {
      let statusCode;
      let responseBody = '';
      await handler(
        { method: 'GET', url, headers: {} },
        { writeHead(status) { statusCode = status; }, end(data) { responseBody = data; } },
      );
      return { statusCode, body: JSON.parse(responseBody) };
    };
    const health = await invoke('/healthz');
    const oauthStart = await invoke('/v1/oauth/github/start?redirect_uri=' + encodeURIComponent('https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.chromiumapp.org/github') + '&state=test');
    process.stdout.write(JSON.stringify({ health, oauthStart }));
  `;
  const env = { ...process.env, VERCEL: '1', VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://codesync.example.com' };
  delete env.REDIS_URL;

  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
    env,
  });

  assert.equal(result.status, 0, result.stderr);
  const { health, oauthStart } = JSON.parse(result.stdout);
  assert.equal(health.statusCode, 503);
  assert.deepEqual(health.body, {
    ok: false,
    store: 'unavailable',
    error: 'Session store unavailable.',
  });
  assert.equal(oauthStart.statusCode, 502);
  assert.deepEqual(oauthStart.body, { error: 'Session store unavailable.' });
});

test('createSessionStore configures lazyConnect, Upstash TLS upgrade, and serverless options', async () => {
  const { createSessionStore } = await import('../server/session-store.mjs');
  const store = createSessionStore({
    redisUrl: 'redis://default:secret@sample-db.upstash.io:6379',
  });
  const client = store.client;
  assert.equal(client.options.lazyConnect, true);
  assert.equal(client.options.enableOfflineQueue, false);
  assert.equal(client.options.connectTimeout, 5000);
  assert.equal(client.options.maxRetriesPerRequest, 3);
  // Verify that Upstash host was automatically upgraded to TLS
  assert.ok(Boolean(client.options.tls));
  assert.equal(client.status, 'wait');
});

test('createRequestHandler produces safe diagnostic when request URL is unparseable', async () => {
  const { createRequestHandler } = await import('../server/index.mjs');
  const handler = createRequestHandler();
  let statusCode = null;
  let responseBody = '';

  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  // Malformed URL that cannot be resolved against base
  const req = {
    method: 'GET',
    url: 'http://',
    headers: {},
  };

  await assert.rejects(
    async () => handler(req, res),
    err => {
      assert.ok(err.message.includes('[Request URL construction error]'));
      assert.equal(err.status, 400);
      return true;
    }
  );
});

test('vercelHandler returns safe diagnostic error without fake 200 masking on failure', async () => {
  let statusCode = null;
  let responseBody = '';

  const req = {
    method: 'GET',
    url: 'http://',
    headers: {},
  };
  const res = {
    writeHead(status) { statusCode = status; },
    end(data) { responseBody = data; },
  };

  await vercelHandler(req, res);
  assert.equal(statusCode, 400);
  const parsed = JSON.parse(responseBody);
  assert.ok(parsed.error?.includes('[Request URL construction error]'));
});

test('vercel.json is valid and contains wildcard rewrite to /api', async () => {
  const content = await read('vercel.json');
  const parsed = JSON.parse(content);

  assert.ok(Array.isArray(parsed.rewrites), 'vercel.json must define rewrites array');
  const wildcardRule = parsed.rewrites.find(rule => rule.source === '/(.*)');
  assert.ok(wildcardRule, 'vercel.json must have a wildcard rewrite rule for /(.*)');
  assert.equal(wildcardRule.destination, '/api', 'Wildcard rewrite must point to /api serverless entry point');
});
