'use strict';

const { createHash } = require('node:crypto');
const GENESIS_HASH = '0'.repeat(64);
const CURRENT_VERSION = 2;

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function eventHash(event, version) {
  if (version === 1) {
    return hash(JSON.stringify({
      eventId: event.event_id,
      userId: event.user_id ? hash(event.user_id) : 'anonymous',
      eventType: event.event_type,
      authMethod: event.auth_method || 'none',
      timestamp: new Date(event.event_created_at).toISOString(),
    }));
  }

  return hash(JSON.stringify([
    version, event.event_id, event.user_id, event.event_type, event.auth_method,
    event.ip_address, event.user_agent, event.event_details, String(event.event_epoch),
  ]));
}

function blockHash(block) {
  if (block.digest_version === 1) {
    return hash(`${block.block_index}:${block.previous_hash}:${block.event_hash}:${new Date(block.created_at).toISOString()}`);
  }
  return hash(JSON.stringify([
    block.digest_version, block.block_index, block.previous_hash, block.event_hash,
    String(block.block_epoch), block.nonce,
  ]));
}

module.exports = { GENESIS_HASH, CURRENT_VERSION, eventHash, blockHash };
