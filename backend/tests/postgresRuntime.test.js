'use strict';

const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { postgresStatement } = require('../config/postgresPool');

test('translates bound parameters and uses a fresh clock without changing literals', () => {
  assert.equal(postgresStatement("SELECT '?', NOW(), ?, 'NOW()' -- ?", ['value']),
    "SELECT '?', clock_timestamp(), $1, 'NOW()' -- ?");
  assert.throws(() => postgresStatement('SELECT ?', []), /parameter count/);
});

test('PostgreSQL readiness, registration, serialized ledger writes and BIS anchoring', {
  skip: process.env.PMJAY_TEST_POSTGRES !== '1',
  timeout: 30_000,
}, async (t) => {
  const url = new URL(process.env.SECURETRUST_POSTGRES_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/securetrust_ci');
  Object.assign(process.env, {
    NODE_ENV: 'test', PORT: '0', BIND_HOST: '127.0.0.1', SECURETRUST_DB_ENGINE: 'postgres',
    WEBAUTHN_RP_ID: 'localhost', WEBAUTHN_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), QR_HMAC_SECRET: randomBytes(32).toString('hex'),
  });
  const db = require('../config/db');
  const inTransaction = require('../config/inTransaction');
  const ledger = require('../services/blockchainAuditService');
  const { server } = require('../server');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  });
  if (!server.listening) await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${origin}/ready`)).status, 200);

  await t.test('expanded staff roles persist and dashboard activity stays account-scoped', async () => {
    const { issueTokens } = require('../services/authService');
    const reviewer = { id: randomUUID(), role: 'isa_approver' };
    const otherId = randomUUID();
    await db.execute('INSERT INTO users (id, role, full_name) VALUES (?, ?, ?), (?, ?, ?)',
      [reviewer.id, reviewer.role, 'Synthetic ISA', otherId, 'sha_approver', 'Synthetic SHA']);
    await inTransaction(async (connection) => {
      await ledger.appendAuditEvent(connection, { userId: reviewer.id, eventType: 'synthetic_isa_activity' });
      await ledger.appendAuditEvent(connection, { userId: otherId, eventType: 'synthetic_sha_activity' });
    });
    const { accessToken } = await issueTokens(reviewer);
    const response = await fetch(`${origin}/api/roles/dashboard?userId=${otherId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.roleTitle, 'ISA Approver');
    assert.deepEqual(body.recentActivity.map(({ event_type }) => event_type), ['synthetic_isa_activity']);
  });

  const registration = await fetch(`${origin}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: 'Synthetic Account', username: `test-${randomUUID()}` }),
  });
  assert.equal(registration.status, 201);
  await registration.json();

  await t.test('passkey options and signed authentication use the stored credential ID', async () => {
    const webauthn = require('../services/webAuthnService');
    const testPasskey = require('./helpers/testPasskey');
    const user = { id: randomUUID(), full_name: 'Synthetic Staff', username: `test-${randomUUID()}` };
    await db.execute("INSERT INTO users (id, role, full_name, username) VALUES (?, 'hospital_operator', ?, ?)",
      [user.id, user.full_name, user.username]);
    const signAssertion = await testPasskey(db, user.id);
    const { options, sessionKey } = await webauthn.generateAuthOptions(user.id);
    const assertion = signAssertion(options);
    assert.deepEqual(options.allowCredentials.map(({ id }) => id), [assertion.id]);
    const creation = await webauthn.generateRegOptions(user);
    assert.equal(creation.options.user.id, Buffer.from(user.id.replace(/-/g, ''), 'hex').toString('base64url'));
    assert.deepEqual(creation.options.excludeCredentials.map(({ id }) => id), [assertion.id]);
    const authenticated = await inTransaction((conn) => webauthn.verifyAuthResponse(sessionKey, assertion, conn));
    assert.equal(authenticated.id, user.id);

    const session = randomUUID();
    const commitment = randomBytes(32).toString('hex');
    const protectedDigest = randomBytes(32).toString('hex');
    const recovery = await webauthn.generateRecoveryOptions(user.id, session, commitment, protectedDigest);
    assert.deepEqual(recovery.options.allowCredentials.map(({ id }) => id), [assertion.id]);
    await inTransaction((conn) => webauthn.verifyRecoveryAssertion(conn, user.id, session, commitment, {
      sessionKey: recovery.sessionKey, credential: signAssertion(recovery.options), protectedDigest,
    }));
  });

  await Promise.all(Array.from({ length: 6 }, (_, index) => inTransaction((conn) =>
    ledger.appendAuditEvent(conn, { eventType: 'synthetic_concurrent_event', details: { index } }))));
  assert.equal((await ledger.verifyAuditChain()).isValid, true);

  const requestId = randomUUID();
  const eventId = randomUUID();
  await db.execute(`INSERT INTO bis.requests (reference, member_id, family_id, submitted_by, kind, status)
    VALUES (?, 1, 1, 1, 'BENEFICIARY_EKYC', 'PENDING_ISA')`, [requestId]);
  await db.execute('INSERT INTO bis.workflow_audit_outbox (id, request_ref, event_type) VALUES (?, ?, ?)',
    [eventId, requestId, 'synthetic_bis_event']);
  const stop = require('../services/bisAuditBridge').startBisAuditBridge(require('express')(),
    randomBytes(32).toString('hex'), 'bis');
  try {
    let anchored = false;
    for (let i = 0; i < 50 && !anchored; i++) {
      await delay(100);
      const [[row]] = await db.execute('SELECT anchored_at FROM bis.workflow_audit_outbox WHERE id = ?', [eventId]);
      anchored = Boolean(row.anchored_at);
    }
    assert.equal(anchored, true);
    const [[row]] = await db.execute('SELECT event_id FROM audit_blocks WHERE event_id = ?', [eventId]);
    assert.equal(row?.event_id, eventId);
    assert.equal((await ledger.verifyAuditChain()).isValid, true);
  } finally {
    stop();
  }
});
