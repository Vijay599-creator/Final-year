'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { verifySnapshot } = require('../database/postgres/verify_ledger');

const hash = (input) => createHash('sha256').update(input).digest('hex');
const genesis = '0'.repeat(64);
const stamp = '2025-01-01T00:00:00.000Z';
const id1 = '01234567-89ab-4def-8123-000000000001';
const id2 = '01234567-89ab-4def-8123-000000000002';

function fixture() {
  // Construct the source hashes without using the verifier's digest helpers.
  const event1 = hash(`{"eventId":"${id1}","userId":"anonymous","eventType":"legacy","authMethod":"none","timestamp":"${stamp}"}`);
  const tip1 = hash(`1:${genesis}:${event1}:${stamp}`);
  const event2 = hash(`[2,"${id2}",null,"newer",null,null,null,"{\\"z\\": 1, \\"a\\": 2}","1735689600"]`);
  const tip2 = hash(`[2,"2","${tip1}","${event2}","1735689600","0"]`);
  return {
    head: { last_block_index: '2', last_block_hash: tip2 },
    pending: '0',
    blocks: [{
      block_index: '1', digest_version: 1, previous_hash: genesis, event_hash: event1, block_hash: tip1,
      created_at: stamp, event_created_at: stamp, event_id: id1, user_id: null, event_type: 'legacy', auth_method: null,
    }, {
      block_index: '2', digest_version: 2, previous_hash: tip1, event_hash: event2, block_hash: tip2,
      block_epoch: '1735689600', event_epoch: '1735689600', nonce: '0', event_id: id2,
      user_id: null, event_type: 'newer', auth_method: null, ip_address: null, user_agent: null, event_details: '{"z": 1, "a": 2}',
    }],
  };
}

function verify(snapshot, expectedHash = snapshot.head.last_block_hash) {
  return verifySnapshot(snapshot, '2', expectedHash);
}

test('source checkpoint validates a mixed v1 and v2 snapshot', () => {
  assert.deepEqual(verify(fixture()), { isValid: true, status: 'SOURCE_CHECKPOINT_VERIFIED', blocks: 2 });
});

test('normalizing historical JSON breaks v2 verification', () => {
  const snapshot = fixture();
  snapshot.blocks[1].event_details = '{"a":2,"z":1}';
  assert.equal(verify(snapshot).status, 'TAMPER_DETECTED_EVENT_MUTATED');
});

test('rejects pending events, reordered blocks, and a different source tip', () => {
  const pending = fixture();
  pending.pending = '1';
  assert.equal(verify(pending).status, 'AUDIT_EVENTS_UNANCHORED');
  const reordered = fixture();
  reordered.blocks.reverse();
  assert.equal(verify(reordered).status, 'TAMPER_DETECTED_CHAIN_BROKEN');
  assert.equal(verify(fixture(), genesis).status, 'SOURCE_CHECKPOINT_MISMATCH');
});
