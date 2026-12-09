'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { verifyLedger } = require('../scripts/verifyLedger');

const sha = (text) => createHash('sha256').update(text).digest('hex');
const zero = '0'.repeat(64);
const time = '2025-01-01T00:00:00.000Z';

function fixture() {
  const v1 = {
    block_index: '4', previous_hash: zero, event_id: 'one', user_id: null, event_type: 'synthetic', auth_method: null,
    event_created_at: time, created_at: time, digest_version: 1,
    event_hash: sha('{"eventId":"one","userId":"anonymous","eventType":"synthetic","authMethod":"none","timestamp":"2025-01-01T00:00:00.000Z"}'),
  };
  v1.block_hash = sha(`4:${zero}:${v1.event_hash}:${time}`);
  const v2 = {
    block_index: '5', previous_hash: v1.block_hash, event_id: 'two', user_id: null, event_type: 'synthetic', auth_method: null,
    ip_address: null, user_agent: null, event_details: '{"a": 1}', event_epoch: '1735689600',
    block_epoch: '1735689600', nonce: '0', digest_version: 2,
    event_hash: sha('[2,"two",null,"synthetic",null,null,null,"{\\"a\\": 1}","1735689600"]'),
  };
  v2.block_hash = sha(`[2,"5","${v1.block_hash}","${v2.event_hash}","1735689600","0"]`);
  const expected = { index: '5', hash: v2.block_hash };
  return { head: { format: 'securetrust-ledger-v1', ...expected, unanchored: '0' }, v1, v2, expected };
}

const encode = (...rows) => rows.map((row) => JSON.stringify(row));

test('verifies independently constructed v1 and v2 blocks against the source tip', async () => {
  const { head, v1, v2, expected } = fixture();
  assert.deepEqual(await verifyLedger(encode(head, v1, v2), expected), { blocks: 2, legacyBlocks: 1, ...expected });
});

test('fails on normalized JSON, block reordering, removed suffix, and missing anchors', async () => {
  const { head, v1, v2, expected } = fixture();
  await assert.rejects(verifyLedger(encode(head, v1, { ...v2, event_details: '{"a":1}' }), expected), /Event digest mismatch/);
  await assert.rejects(verifyLedger(encode(head, v2, v1), expected), /order or previous hash/);
  await assert.rejects(verifyLedger(encode(head, v1), expected), /exported ledger head/);
  const shortened = { ...head, index: v1.block_index, hash: v1.block_hash };
  await assert.rejects(verifyLedger(encode(shortened, v1), expected), /trusted source tip/);
  await assert.rejects(verifyLedger(encode({ ...head, unanchored: '1' }, v1, v2), expected), /Unanchored/);
});

test('rejects missing checkpoints and malformed evidence', async () => {
  const { expected } = fixture();
  await assert.rejects(verifyLedger([], {}), /trusted source tip/);
  await assert.rejects(verifyLedger(['not JSON'], expected), /Invalid ledger evidence JSON/);
  await assert.rejects(verifyLedger([], expected), /exported ledger head/);
});
