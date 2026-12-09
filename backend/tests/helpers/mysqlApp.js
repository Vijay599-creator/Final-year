'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes, randomUUID } = require('node:crypto');

async function startMysqlTestApp(t) {
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST), 'Use a disposable loopback database.');
  assert.equal(process.env.DB_NAME, 'pmjay_platform');
  assert.notEqual(process.env.DB_PORT, '3306', 'Use a separate test port.');
  assert.ok(Number(process.env.DB_PORT) > 0, 'Set the disposable instance port.');
  process.env.NODE_ENV = 'test';
  process.env.PORT = '0';
  process.env.RATE_LIMIT_MAX_AUTH = '100';
  process.env.RATE_LIMIT_MAX_OTP = '3';
  process.env.RATE_LIMIT_MAX_WEBAUTHN = '100';
  process.env.WEBAUTHN_RP_ID = 'localhost';
  process.env.WEBAUTHN_ORIGINS = 'http://localhost:5173';
  process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
  process.env.QR_HMAC_SECRET = randomBytes(32).toString('hex');

  const db = require('../../config/db');
  const authService = require('../../services/authService');
  const { server } = require('../../server');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  });

  if (!server.listening) await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;

  function request(method, path, payload, token, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(origin + '/api' + path, { method, headers, body: JSON.stringify(payload) });
  }

  async function account(role, fullName = 'Synthetic Test Account') {
    const id = randomUUID();
    const username = `test-${id}`;
    await db.execute(
      'INSERT INTO users (id, role, username, full_name, state_code) VALUES (?, ?, ?, ?, ?)',
      [id, role, username, fullName, 'MH']
    );
    return { id, username, token: await newSession(id, role) };
  }

  async function newSession(id, role) {
    return (await authService.issueTokens({ id, role })).accessToken;
  }

  return { account, db, origin, newSession, request, post: (path, payload, token) => request('POST', path, payload, token) };
}

module.exports = { startMysqlTestApp };
