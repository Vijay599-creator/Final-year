'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

async function main() {
  const mode = process.argv[2];
  const expectedPort = { seed: '33061', source: '33061', restored: '33062' }[mode];
  if (process.env.GITHUB_ACTIONS !== 'true' || !expectedPort || process.env.DB_PORT !== expectedPort ||
    process.env.SECURETRUST_DB_ENGINE !== 'mysql' || process.env.DB_HOST !== '127.0.0.1' ||
    process.env.DB_NAME !== 'pmjay_platform' || process.env.DB_USER !== 'backup_ci') {
    throw new Error('Backup rehearsal fixtures require the disposable CI databases.');
  }
  const db = require('../../config/db');
  const inTransaction = require('../../config/inTransaction');
  const { appendAuditEvent, verifyAuditChain } = require('../../services/blockchainAuditService');
  try {
    if (mode === 'seed') {
      const user = randomUUID();
      const request = randomUUID();
      const card = randomUUID();
      const anchored = randomUUID();
      await inTransaction(async (conn) => {
        await conn.execute("INSERT INTO users (id, role, username, full_name) VALUES (?, 'beneficiary', 'backup-demo', 'Backup Demo')", [user]);
        await conn.execute("INSERT INTO bis_lab.securetrust_account_links VALUES (1, ?, 'beneficiary')", [user]);
        await conn.execute(`INSERT INTO bis_lab.requests (reference, member_id, family_id, submitted_by, kind, status)
          VALUES (?, 1, 1, 1, 'BENEFICIARY_EKYC', 'APPROVED')`, [request]);
        await conn.execute("INSERT INTO bis_lab.cards (reference, request_ref, member_id, status) VALUES (?, ?, 1, 'ACTIVE')", [card, request]);
        await conn.execute('INSERT INTO bis_lab.card_downloads (card_ref, actor_id) VALUES (?, 1)', [card]);
        await appendAuditEvent(conn, { userId: user, eventType: 'synthetic_login', details: { label: 'Restore – नमस्ते' } });
        await appendAuditEvent(conn, { id: anchored, eventType: 'synthetic_case_approved', details: { workflowReference: request } });
        await conn.execute(`INSERT INTO bis_lab.workflow_audit_outbox (id, request_ref, event_type, anchored_at)
          VALUES (?, ?, 'synthetic_case_approved', CURRENT_TIMESTAMP(6)), (?, ?, 'synthetic_workflow_pending', NULL)`,
        [anchored, request, randomUUID(), request]);
      });
      return;
    }

    const [[{ total }]] = await db.execute(`SELECT COUNT(*) AS total FROM users u
      JOIN bis_lab.securetrust_account_links l ON BINARY l.securetrust_id = BINARY u.id AND BINARY l.securetrust_role = BINARY u.role
      JOIN bis_lab.requests r ON r.submitted_by = l.account_id
      JOIN bis_lab.family_members m ON r.member_id = m.id AND r.family_id = m.family_id
      JOIN bis_lab.cards c ON c.request_ref = r.reference AND c.member_id = m.id
      JOIN bis_lab.card_downloads d ON d.card_ref = c.reference AND d.actor_id = l.account_id
      JOIN bis_lab.workflow_audit_outbox q ON q.request_ref = r.reference AND q.anchored_at IS NOT NULL
      JOIN audit_log e ON BINARY e.id = BINARY q.id AND BINARY e.event_type = BINARY q.event_type
      JOIN audit_blocks b ON b.event_id = e.id
      WHERE u.username = 'backup-demo' AND c.status = 'ACTIVE'`);
    assert.equal(Number(total), 1, 'Expected linked identity, issued card, download and anchored event.');
    const [[{ pending }]] = await db.execute('SELECT COUNT(*) AS pending FROM bis_lab.workflow_audit_outbox WHERE anchored_at IS NULL');
    assert.equal(Number(pending), 1, 'Expected exactly one pending BIS event.');
    const result = await verifyAuditChain();
    assert.equal(result.status, 'CHAIN_INTEGRITY_VERIFIED');
    assert.equal(result.totalBlocks, 2);
    assert.match(result.latestBlockHash, /^[0-9a-f]{64}$/);
    console.log(`${result.totalBlocks} ${result.latestBlockHash}`);
  } finally {
    await db.end();
  }
}

main().catch(() => {
  console.error('Synthetic MySQL backup rehearsal did not match its expected relationships or ledger state.');
  process.exitCode = 1;
});
