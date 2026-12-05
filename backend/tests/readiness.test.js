'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { startMysqlTestApp } = require('./helpers/mysqlApp');

test('production startup rejects absent and non-dedicated QR keys', () => {
  const accessKey = 'a'.repeat(64);
  for (const qrKey of ['', 'invalid', accessKey]) {
    const result = spawnSync(process.execPath, [require.resolve('../server')], {
      encoding: 'utf8',
      timeout: 4000,
      env: { ...process.env, NODE_ENV: 'production', JWT_ACCESS_SECRET: accessKey, QR_HMAC_SECRET: qrKey, PORT: '0' },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /QR_HMAC_SECRET must be a dedicated/);
    assert.ok(!result.stderr.includes(accessKey));
    assert.doesNotMatch(result.stdout, /Backend running/);
  }
});

test('readiness checks database and signing keys separately from liveness', {
  skip: process.env.PMJAY_TEST_MYSQL !== '1',
}, async (t) => {
  const { origin } = await startMysqlTestApp(t);
  const ready = await fetch(origin + '/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ready.json(), { status: 'ready' });

  const key = process.env.QR_HMAC_SECRET;
  delete process.env.QR_HMAC_SECRET;
  try {
    const unavailable = await fetch(origin + '/ready');
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { status: 'not_ready' });
    assert.equal((await fetch(origin + '/health')).status, 200);
  } finally {
    process.env.QR_HMAC_SECRET = key;
  }
});
