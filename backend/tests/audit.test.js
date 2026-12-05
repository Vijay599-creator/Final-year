'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { startMysqlTestApp } = require('./helpers/mysqlApp');

test('audit verification, authorization, and serialized ledger writes through MySQL', {
  skip: process.env.PMJAY_TEST_MYSQL !== '1',
}, async (t) => {
  const { account, db, post, request } = await startMysqlTestApp(t);
  const ledger = require('../services/blockchainAuditService');
  const inTransaction = require('../config/inTransaction');
  const admin = await account('admin');
  const auditor = await account('auditor');
  const operator = await account('hospital_operator');
  const verify = (actor) => request('GET', '/audit/verify-chain', undefined, actor?.token);
  const sync = (actor) => post('/audit/sync-ledger', undefined, actor.token);

  await t.test('only active administrators and auditors can verify the chain', async () => {
    assert.equal((await verify()).status, 401);
    assert.equal((await verify(operator)).status, 403);
    assert.equal((await sync(auditor)).status, 403);
    const suspended = await account('auditor');
    await db.execute("UPDATE users SET status = 'suspended' WHERE id = ?", [suspended.id]);
    assert.equal((await verify(suspended)).status, 403);
    assert.equal((await verify(auditor)).headers.get('cache-control'), 'no-store');
  });

  await t.test('verification leaves pending records untouched and sync anchors each record once', async () => {
    const eventId = randomUUID();
    await db.execute("INSERT INTO audit_log (id, event_type) VALUES (?, 'synthetic_pending_audit')", [eventId]);
    const result = await (await verify(auditor)).json();
    assert.equal(result.status, 'AUDIT_EVENTS_UNANCHORED');
    assert.ok(result.unanchoredEvents >= 1);
    assert.equal(result.isValid, false);
    const [[before]] = await db.execute('SELECT COUNT(*) AS total FROM audit_blocks WHERE event_id = ?', [eventId]);
    assert.equal(before.total, 0);

    const responses = await Promise.all([sync(admin), sync(admin)]);
    for (const response of responses) assert.equal(response.status, 200);
    const [[after]] = await db.execute('SELECT COUNT(*) AS total FROM audit_blocks WHERE event_id = ?', [eventId]);
    assert.equal(after.total, 1);
    const anchored = await (await verify(auditor)).json();
    assert.equal(anchored.isValid, true);
    assert.equal(anchored.unanchoredEvents, 0);
  });

  await t.test('concurrent snapshots verify while separate events are committed', async () => {
    const writes = Promise.all(Array.from({ length: 12 }, (_, index) => inTransaction(
      (connection) => ledger.appendAuditEvent(connection, {
        eventType: 'synthetic_audit_concurrency',
        userId: operator.id,
        details: { index },
      })
    )));
    const checks = Promise.all(Array.from({ length: 4 }, async () => (await verify(auditor)).json()));
    const [, snapshots] = await Promise.all([writes, checks]);
    assert.ok(snapshots.every((snapshot) => snapshot.isValid));
    const verified = await (await verify(auditor)).json();
    assert.equal(verified.status, 'CHAIN_INTEGRITY_VERIFIED');
    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total FROM audit_blocks b JOIN audit_log e ON e.id = b.event_id
       WHERE e.user_id = ? AND e.event_type = 'synthetic_audit_concurrency' AND b.digest_version = 2`,
      [operator.id]
    );
    assert.equal(total, 12);
  });

  await t.test('v2 verification detects changed event details and foreign keys protect events', async () => {
    await inTransaction((connection) => ledger.appendAuditEvent(connection, {
      eventType: 'synthetic_audit_integrity',
      userId: auditor.id,
      details: { marker: 'original' },
    }));
    const [[fixture]] = await db.execute(
      `SELECT e.id, b.block_index FROM audit_log e JOIN audit_blocks b ON b.event_id = e.id
       WHERE e.user_id = ? AND e.event_type = 'synthetic_audit_integrity'`,
      [auditor.id]
    );
    await assert.rejects(db.execute('DELETE FROM audit_log WHERE id = ?', [fixture.id]), {
      code: 'ER_ROW_IS_REFERENCED_2',
    });

    await db.execute("UPDATE audit_log SET details = JSON_OBJECT('marker','changed') WHERE id = ?", [fixture.id]);
    try {
      const invalid = await (await verify(auditor)).json();
      assert.equal(invalid.isValid, false);
      assert.equal(invalid.status, 'TAMPER_DETECTED_EVENT_MUTATED');
      assert.equal(invalid.brokenAtBlock, fixture.block_index);
      assert.equal((await sync(admin)).status, 409);
    } finally {
      await db.execute("UPDATE audit_log SET details = JSON_OBJECT('marker','original') WHERE id = ?", [fixture.id]);
    }
    assert.equal((await (await verify(auditor)).json()).isValid, true);
  });
});
