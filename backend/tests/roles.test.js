'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startMysqlTestApp } = require('./helpers/mysqlApp');

test('role dashboard uses only the active session account and retired APIs are unavailable', {
  skip: process.env.PMJAY_TEST_MYSQL !== '1',
}, async (t) => {
  const { account, db, request, post } = await startMysqlTestApp(t);
  const { appendAuditEvent } = require('../services/blockchainAuditService');
  const inTransaction = require('../config/inTransaction');
  const reviewer = await account('isa_approver');
  const other = await account('sha_approver');
  await inTransaction(async (connection) => {
    await appendAuditEvent(connection, { userId: reviewer.id, eventType: 'synthetic_isa_activity' });
    await appendAuditEvent(connection, { userId: other.id, eventType: 'synthetic_sha_activity' });
  });

  const dashboard = '/roles/dashboard';
  assert.equal((await request('GET', dashboard)).status, 401);
  const result = await request('GET', `${dashboard}?userId=${other.id}`, undefined, reviewer.token);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const body = await result.json();
  assert.equal(body.roleTitle, 'ISA Approver');
  assert.deepEqual(body.recentActivity.map(({ event_type }) => event_type), ['synthetic_isa_activity']);
  assert.equal((await request('GET', '/roles/users', undefined, reviewer.token)).status, 404);
  for (const path of ['/face-biometric/enroll', '/face-biometric/verify', '/aadhaar-ekyc/initiate',
    '/aadhaar-ekyc/complete', '/integration/sms/otp']) {
    assert.equal((await post(path, {}, reviewer.token)).status, 404);
  }
  await db.execute("UPDATE users SET status = 'suspended' WHERE id = ?", [reviewer.id]);
  assert.equal((await request('GET', dashboard, undefined, reviewer.token)).status, 403);
});
