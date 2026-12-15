'use strict';

const { timingSafeEqual } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');
const ledger = require('./blockchainAuditService');

function mountBisAuditIntegrity(app, secret) {
  const expected = Buffer.from(secret);
  app.get('/api/audit/workflow-integrity', async (req, res, next) => {
    const received = Buffer.from(req.get('X-Bis-Gateway-Secret') || '');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      return res.sendStatus(403);
    }
    try {
      const { isValid, status } = await ledger.verifyAuditChain();
      return res.set('Cache-Control', 'no-store').json({ isValid, status });
    } catch (error) {
      return next(error);
    }
  });
}

function startBisAuditBridge(app, secret, schema) {
  const postgres = db.dialect === 'postgres';
  const valid = postgres ? /^[A-Za-z0-9_]{1,63}$/ : /^[A-Za-z0-9_]{1,64}$/;
  if (!valid.test(schema || '')) {
    throw new Error('BIS_AUDIT_SCHEMA must identify the local BIS workflow schema.');
  }
  const quote = postgres ? '"' : '`';
  const outbox = `${quote}${schema}${quote}.workflow_audit_outbox`;
  mountBisAuditIntegrity(app, secret);

  let working = false;
  let failed = false;
  const timer = setInterval(async () => {
    if (working) return;
    working = true;
    try {
      await inTransaction(async connection => {
        const [events] = await connection.execute(
          `SELECT id, request_ref, event_type FROM ${outbox}
           WHERE anchored_at IS NULL ORDER BY created_at, id LIMIT 20 FOR UPDATE SKIP LOCKED`
        );
        for (const event of events) {
          await ledger.appendAuditEvent(connection, {
            id: event.id, eventType: event.event_type, details: { workflowReference: event.request_ref },
          });
          await connection.execute(`UPDATE ${outbox} SET anchored_at = ? WHERE id = ?`, [new Date(), event.id]);
        }
      });
      failed = false;
    } catch {
      if (!failed) process.stderr.write('BIS audit anchoring is unavailable. Pending workflow events are retained.\n');
      failed = true;
    } finally {
      working = false;
    }
  }, 2000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { startBisAuditBridge, mountBisAuditIntegrity };
