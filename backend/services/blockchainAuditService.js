'use strict';

const { randomUUID } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');
const { GENESIS_HASH, CURRENT_VERSION, eventHash, blockHash, checkChain } = require('./auditDigests');

const SYNC_BATCH_SIZE = 200;
const postgres = db.dialect === 'postgres';
const textType = postgres ? 'TEXT' : 'CHAR';
const epoch = (column) => postgres ? `trim_scale(extract(epoch FROM ${column}))::text` : `UNIX_TIMESTAMP(${column})`;
const details = postgres ? 'e.details::text' : 'CAST(e.details AS CHAR CHARACTER SET utf8mb4)';
const EVENT_FIELDS = `e.id AS event_id, e.user_id, e.event_type, e.auth_method, e.ip_address, e.user_agent,
  ${details} AS event_details, e.created_at AS event_created_at, ${epoch('e.created_at')} AS event_epoch`;
// PostgreSQL serializes appends on the head row; append-only tables need no row locks.
const shareLock = postgres ? '' : ' FOR SHARE';

function chainUnavailable() {
  return Object.assign(new Error('Audit ledger head is missing or inconsistent.'), { statusCode: 503 });
}

async function readHead(connection, lock = false) {
  const [[head]] = await connection.execute(
    `SELECT CAST(last_block_index AS ${textType}) AS last_block_index, last_block_hash
     FROM audit_chain_head WHERE id = 1${lock ? ' FOR UPDATE' : ''}`
  );
  if (!head) throw chainUnavailable();
  return head;
}

async function appendBlock(connection, eventId) {
  const head = await readHead(connection, true);
  const [[tip]] = await connection.execute(
    `SELECT CAST(b.block_index AS ${textType}) AS block_index, b.block_hash
     FROM audit_blocks b ORDER BY b.block_index DESC LIMIT 1${shareLock}`
  );
  if ((tip?.block_index ?? '0') !== head.last_block_index ||
    (tip?.block_hash ?? GENESIS_HASH) !== head.last_block_hash) {
    throw chainUnavailable();
  }

  const [[existing]] = await connection.execute(
    `SELECT block_index FROM audit_blocks WHERE event_id = ?${shareLock}`,
    [eventId]
  );
  if (existing) return false;

  const [[event]] = await connection.execute(
    `SELECT ${EVENT_FIELDS} FROM audit_log e WHERE e.id = ?${shareLock}`,
    [eventId]
  );
  if (!event) throw chainUnavailable();

  const blockEpoch = Math.floor(Date.now() / 1000);
  const block = {
    digest_version: CURRENT_VERSION,
    block_index: (BigInt(head.last_block_index) + 1n).toString(),
    previous_hash: head.last_block_hash,
    event_hash: eventHash(event, CURRENT_VERSION),
    block_epoch: blockEpoch,
    nonce: '0',
  };
  const digest = blockHash(block);
  await connection.execute(
    `INSERT INTO audit_blocks
       (block_index, event_id, previous_hash, event_hash, block_hash, digest_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [block.block_index, eventId, block.previous_hash, block.event_hash, digest,
      block.digest_version, new Date(blockEpoch * 1000)]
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
  return displayIndex(total);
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
      `SELECT CAST(b.block_index AS ${textType}) AS block_index,
         b.previous_hash, b.event_hash, b.block_hash, b.digest_version, b.created_at,
         ${epoch('b.created_at')} AS block_epoch, CAST(b.nonce AS ${textType}) AS nonce, ${EVENT_FIELDS}
       FROM audit_blocks b LEFT JOIN audit_log e ON e.id = b.event_id
       ORDER BY b.block_index`
    );
    const summary = {
      totalBlocks: blocks.length,
      legacyBlocks: blocks.filter((block) => block.digest_version === 1).length,
      unanchoredEvents: await countUnanchored(connection),
      verifiedAt: new Date().toISOString(),
    };

    const failure = checkChain(blocks, head);
    if (failure) {
      const { index, ...problem } = failure;
      return { ...summary, isValid: false, ...problem, brokenAtBlock: index ? displayIndex(index) : undefined };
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
      latestBlockHash: head.last_block_hash,
      chain,
    };
  }, { readOnly: true });
}

module.exports = { appendAuditEvent, syncUnanchoredLogs, verifyAuditChain };
