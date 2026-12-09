'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { verifySnapshot } = require('../../database/postgres/verify_ledger');
const { GENESIS_HASH } = require('../../services/auditDigests');

async function main() {
  const url = new URL(process.env.SECURETRUST_POSTGRES_URL);
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.SECURETRUST_DB_ENGINE !== 'postgres' ||
    url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' || url.port !== '55433' ||
    url.pathname !== '/ledger_import_ci' || url.username !== 'ledger_ci') {
    throw new Error('Ledger import is restricted to the disposable CI target.');
  }
  const [index, hash] = process.argv.slice(2);
  assert.match(index, /^[1-9]\d*$/);
  assert.match(hash, /^[a-f0-9]{64}$/);
  const source = JSON.parse(readFileSync(0, 'utf8'));
  assert.equal(verifySnapshot(source, index, hash).status, 'SOURCE_CHECKPOINT_VERIFIED');
  assert.deepEqual(source.blocks.map((block) => block.digest_version), [1, 2, 2]);

  const db = require('../../config/db');
  const inTransaction = require('../../config/inTransaction');
  const snapshotQuery = readFileSync(resolve(__dirname, '../../database/postgres/ledger_snapshot.sql'), 'utf8');
  const importLedger = (mutate = false) => inTransaction(async (conn) => {
    const [[head]] = await conn.execute(`SELECT last_block_index, last_block_hash
      FROM audit_chain_head WHERE id = 1 FOR UPDATE`);
    assert.equal(head.last_block_index, '0');
    assert.equal(head.last_block_hash, GENESIS_HASH);
    const [[{ empty }]] = await conn.execute('SELECT NOT EXISTS (SELECT 1 FROM audit_log) AS empty');
    assert.equal(empty, true);

    for (const block of source.blocks) {
      const details = mutate && block.block_index === index ? '{"changed": true}' : block.event_details;
      await conn.execute(`INSERT INTO audit_log (id, user_id, event_type, auth_method, ip_address, user_agent, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?::json, ?)`, [block.event_id, block.user_id, block.event_type,
        block.auth_method, block.ip_address, block.user_agent, details, block.event_created_at]);
      await conn.execute(`INSERT INTO audit_blocks (block_index, event_id, previous_hash, event_hash, block_hash, nonce, digest_version, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [block.block_index, block.event_id, block.previous_hash, block.event_hash,
        block.block_hash, block.nonce, block.digest_version, block.created_at]);
    }
    await conn.execute('UPDATE audit_chain_head SET last_block_index = ?, last_block_hash = ? WHERE id = 1', [index, hash]);
    const [[{ json_build_object: snapshot }]] = await conn.execute(snapshotQuery);
    const result = verifySnapshot(snapshot, index, hash);
    if (!result.isValid) throw new Error(result.status);
  });

  try {
    await assert.rejects(importLedger(true), { message: 'TAMPER_DETECTED_EVENT_MUTATED' });
    await importLedger();
    const [[{ json_build_object: committed }]] = await db.execute(snapshotQuery);
    assert.equal(verifySnapshot(committed, index, hash).status, 'SOURCE_CHECKPOINT_VERIFIED');
    console.log('PostgreSQL ledger import verified; the corrupted attempt rolled back.');
  } finally {
    await db.end();
  }
}

main().catch(() => {
  console.error('Synthetic PostgreSQL ledger import failed. No audit data was printed.');
  process.exitCode = 1;
});
