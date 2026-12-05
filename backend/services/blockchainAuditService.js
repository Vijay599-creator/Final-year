'use strict';

const { createHash, randomUUID } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');

const GENESIS_HASH = '0'.repeat(64);
const CURRENT_VERSION = 2;
const SYNC_BATCH_SIZE = 200;
const EVENT_FIELDS = `e.id AS event_id, e.user_id, e.event_type, e.auth_method, e.ip_address, e.user_agent,
  CAST(e.details AS CHAR CHARACTER SET utf8mb4) AS event_details,
  e.created_at AS event_created_at, UNIX_TIMESTAMP(e.created_at) AS event_epoch`;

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
      timestamp: event.event_created_at.toISOString(),
    }));
  }

  return hash(JSON.stringify([
    version, event.event_id, event.user_id, event.event_type, event.auth_method,
    event.ip_address, event.user_agent, event.event_details, String(event.event_epoch),
  ]));
}

function blockHash(block) {
  if (block.digest_version === 1) {
    return hash(`${block.block_index}:${block.previous_hash}:${block.event_hash}:${block.created_at.toISOString()}`);
  }
  return hash(JSON.stringify([
    block.digest_version, block.block_index, block.previous_hash, block.event_hash,
    String(block.block_epoch), block.nonce,
  ]));
}

function chainUnavailable() {
  return Object.assign(new Error('Audit ledger head is missing or inconsistent.'), { statusCode: 503 });
}

async function readHead(connection, lock = false) {
  const [[head]] = await connection.execute(
    `SELECT CAST(last_block_index AS CHAR) AS last_block_index, last_block_hash, UNIX_TIMESTAMP() AS block_epoch
     FROM audit_chain_head WHERE id = 1${lock ? ' FOR UPDATE' : ''}`
  );
  if (!head) throw chainUnavailable();
  return head;
}

async function appendBlock(connection, eventId) {
  const head = await readHead(connection, true);
  const [[tip]] = await connection.execute(
    `SELECT CAST(b.block_index AS CHAR) AS block_index, b.block_hash
     FROM audit_blocks b ORDER BY b.block_index DESC LIMIT 1 FOR SHARE`
  );
  if ((tip?.block_index ?? '0') !== head.last_block_index ||
    (tip?.block_hash ?? GENESIS_HASH) !== head.last_block_hash) {
    throw chainUnavailable();
  }

  const [[existing]] = await connection.execute(
    'SELECT block_index FROM audit_blocks WHERE event_id = ? FOR SHARE',
    [eventId]
  );
  if (existing) return false;

  const [[event]] = await connection.execute(
    `SELECT ${EVENT_FIELDS} FROM audit_log e WHERE e.id = ? FOR SHARE`,
    [eventId]
  );
  if (!event) throw chainUnavailable();

  const block = {
    digest_version: CURRENT_VERSION,
    block_index: (BigInt(head.last_block_index) + 1n).toString(),
    previous_hash: head.last_block_hash,
    event_hash: eventHash(event, CURRENT_VERSION),
    block_epoch: head.block_epoch,
    nonce: '0',
  };
  const digest = blockHash(block);
  await connection.execute(
    `INSERT INTO audit_blocks
       (block_index, event_id, previous_hash, event_hash, block_hash, digest_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))`,
    [block.block_index, eventId, block.previous_hash, block.event_hash, digest,
      block.digest_version, block.block_epoch]
  );
  await connection.execute(
    'UPDATE audit_chain_head SET last_block_index = ?, last_block_hash = ? WHERE id = 1',
    [block.block_index, digest]
  );
  return true;
}

async function appendAuditEvent(connection, event) {
  const eventId = event.id ?? randomUUID();
  await connection.execute(
    `INSERT INTO audit_log (id, user_id, event_type, auth_method, ip_address, user_agent, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [eventId, event.userId ?? null, event.eventType, event.authMethod ?? null,
      event.ipAddress ?? null, event.userAgent ?? null, event.details ? JSON.stringify(event.details) : null]
  );
  await appendBlock(connection, eventId);
}

const UNANCHORED = `FROM audit_log e LEFT JOIN audit_blocks b ON b.event_id = e.id
  WHERE b.event_id IS NULL`;

async function countUnanchored(connection) {
  const [[{ total }]] = await connection.execute(`SELECT COUNT(*) AS total ${UNANCHORED}`);
  return total;
}

async function syncUnanchoredLogs() {
  const verification = await verifyAuditChain();
  if (!verification.isValid && verification.status !== 'AUDIT_EVENTS_UNANCHORED') {
    throw Object.assign(new Error('Investigate audit chain integrity before synchronizing events.'), { statusCode: 409 });
  }
  const [events] = await db.execute(
    `SELECT e.id ${UNANCHORED} ORDER BY e.created_at, e.id LIMIT ${SYNC_BATCH_SIZE}`
  );
  let anchored = 0;
  for (const { id } of events) {
    if (await inTransaction((connection) => appendBlock(connection, id))) anchored++;
  }
  return { anchored, remaining: await countUnanchored(db) };
}

function displayIndex(index) {
  return Number.isSafeInteger(Number(index)) ? Number(index) : index;
}

async function verifyAuditChain() {
  return inTransaction(async (connection) => {
    const head = await readHead(connection);
    const [blocks] = await connection.execute(
      `SELECT CAST(b.block_index AS CHAR) AS block_index,
         b.previous_hash, b.event_hash, b.block_hash, b.digest_version, b.created_at,
         UNIX_TIMESTAMP(b.created_at) AS block_epoch, CAST(b.nonce AS CHAR) AS nonce, ${EVENT_FIELDS}
       FROM audit_blocks b LEFT JOIN audit_log e ON e.id = b.event_id
       ORDER BY b.block_index`
    );
    const summary = {
      totalBlocks: blocks.length,
      legacyBlocks: blocks.filter((block) => block.digest_version === 1).length,
      unanchoredEvents: await countUnanchored(connection),
      verifiedAt: new Date().toISOString(),
    };

    const failure = (status, reason, index) => ({
      ...summary, isValid: false, status, reason, brokenAtBlock: index ? displayIndex(index) : undefined,
    });

    let previousHash = GENESIS_HASH;
    let previousIndex = '0';
    for (const block of blocks) {
      const index = block.block_index;
      if (block.previous_hash !== previousHash ||
        (block.digest_version === CURRENT_VERSION && BigInt(index) !== BigInt(previousIndex) + 1n)) {
        return failure('TAMPER_DETECTED_CHAIN_BROKEN', 'A block does not follow the previous block.', index);
      }
      if (block.digest_version !== 1 && block.digest_version !== CURRENT_VERSION) {
        return failure('UNSUPPORTED_DIGEST_VERSION', 'The block digest version is unsupported.', index);
      }
      if (!block.event_id || eventHash(block, block.digest_version) !== block.event_hash) {
        return failure('TAMPER_DETECTED_EVENT_MUTATED', 'An audit event is missing or has changed.', index);
      }
      if (blockHash(block) !== block.block_hash) {
        return failure('TAMPER_DETECTED_BLOCK_HASH_INVALID', 'A block hash is inconsistent.', index);
      }
      previousHash = block.block_hash;
      previousIndex = index;
    }

    if (previousIndex !== head.last_block_index || previousHash !== head.last_block_hash) {
      return failure('TAMPER_DETECTED_HEAD_MISMATCH', 'The recorded chain tip does not match the saved head.');
    }

    const chain = blocks.slice(-15).map((block) => ({
      blockIndex: displayIndex(block.block_index),
      eventType: block.event_type,
      eventHash: block.event_hash,
      blockHash: block.block_hash,
      previousHash: block.previous_hash,
      timestamp: block.created_at,
      digestVersion: block.digest_version,
      status: 'VERIFIED',
    }));

    return {
      ...summary,
      isValid: summary.unanchoredEvents === 0,
      status: summary.unanchoredEvents ? 'AUDIT_EVENTS_UNANCHORED'
        : blocks.length ? 'CHAIN_INTEGRITY_VERIFIED' : 'LEDGER_EMPTY',
      latestBlockHash: previousHash,
      chain,
    };
  }, { readOnly: true });
}

module.exports = { appendAuditEvent, syncUnanchoredLogs, verifyAuditChain };
