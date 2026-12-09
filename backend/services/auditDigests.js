'use strict';

const { createHash } = require('node:crypto');

const GENESIS_HASH = '0'.repeat(64);
const CURRENT_VERSION = 2;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const iso = (value) => new Date(value).toISOString();

function eventHash(event, version) {
  if (version === 1) {
    return hash(JSON.stringify({
      eventId: event.event_id,
      userId: event.user_id ? hash(event.user_id) : 'anonymous',
      eventType: event.event_type,
      authMethod: event.auth_method || 'none',
      timestamp: iso(event.event_created_at),
    }));
  }
  return hash(JSON.stringify([
    version, event.event_id, event.user_id, event.event_type, event.auth_method,
    event.ip_address, event.user_agent, event.event_details, String(event.event_epoch),
  ]));
}

function blockHash(block) {
  if (block.digest_version === 1) {
    return hash(`${block.block_index}:${block.previous_hash}:${block.event_hash}:${iso(block.created_at)}`);
  }
  return hash(JSON.stringify([
    block.digest_version, block.block_index, block.previous_hash, block.event_hash,
    String(block.block_epoch), block.nonce,
  ]));
}

function checkChain(blocks, head) {
  let previousHash = GENESIS_HASH;
  let previousIndex = '0';
  for (const block of blocks) {
    const index = block.block_index;
    if (block.previous_hash !== previousHash || BigInt(index) <= BigInt(previousIndex) ||
        (block.digest_version === CURRENT_VERSION && BigInt(index) !== BigInt(previousIndex) + 1n)) {
      return { status: 'TAMPER_DETECTED_CHAIN_BROKEN', reason: 'A block does not follow the previous block.', index };
    }
    if (block.digest_version !== 1 && block.digest_version !== CURRENT_VERSION) {
      return { status: 'UNSUPPORTED_DIGEST_VERSION', reason: 'The block digest version is unsupported.', index };
    }
    if (!block.event_id || eventHash(block, block.digest_version) !== block.event_hash) {
      return { status: 'TAMPER_DETECTED_EVENT_MUTATED', reason: 'An audit event is missing or has changed.', index };
    }
    if (blockHash(block) !== block.block_hash) {
      return { status: 'TAMPER_DETECTED_BLOCK_HASH_INVALID', reason: 'A block hash is inconsistent.', index };
    }
    previousHash = block.block_hash;
    previousIndex = index;
  }
  if (previousIndex !== head.last_block_index || previousHash !== head.last_block_hash) {
    return { status: 'TAMPER_DETECTED_HEAD_MISMATCH', reason: 'The recorded chain tip does not match the saved head.' };
  }
  return null;
}

module.exports = { GENESIS_HASH, CURRENT_VERSION, eventHash, blockHash, checkChain };
