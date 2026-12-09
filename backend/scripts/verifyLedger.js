'use strict';

const { createInterface } = require('node:readline');
const { GENESIS_HASH, CURRENT_VERSION, eventHash, blockHash } = require('../services/auditDigests');

const uint = /^(?:0|[1-9][0-9]{0,18})$/;
const sha256 = /^[0-9a-f]{64}$/;
const epoch = /^-?[0-9]{1,19}(?:\.[0-9]{1,6})?$/;
const iso = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/;
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
const nullableText = (value) => value === null || typeof value === 'string';

async function verifyLedger(lines, expected) {
  if (!matches(uint, expected?.index) || !matches(sha256, expected?.hash)) {
    throw new Error('A trusted source tip index and hash are required.');
  }
  let head;
  let index = '0';
  let hash = GENESIS_HASH;
  let blocks = 0;
  let legacyBlocks = 0;

  for await (const line of lines) {
    let record;
    try { record = JSON.parse(line); } catch { throw new Error('Invalid ledger evidence JSON.'); }
    if (!head) {
      if (record?.format !== 'securetrust-ledger-v1' || !matches(uint, record.index) ||
        !matches(sha256, record.hash) || !matches(uint, record.unanchored)) {
        throw new Error('Invalid ledger evidence header.');
      }
      head = record;
      continue;
    }

    const block = record;
    if (!matches(uint, block?.block_index) || !matches(sha256, block.event_hash) || !matches(sha256, block.block_hash)) {
      throw new Error('Invalid ledger block metadata.');
    }
    const next = block.block_index;
    const version = block.digest_version;
    if (version !== 1 && version !== CURRENT_VERSION) throw new Error(`Unsupported digest version at block ${next}.`);
    if (block.previous_hash !== hash || BigInt(next) <= BigInt(index) ||
      (version === CURRENT_VERSION && BigInt(next) !== BigInt(index) + 1n)) {
      throw new Error(`Invalid ledger order or previous hash at block ${next}.`);
    }
    if (!block.event_id || typeof block.event_id !== 'string' || typeof block.event_type !== 'string' ||
      !nullableText(block.user_id) || !nullableText(block.auth_method) ||
      (version === 1 && (!matches(iso, block.event_created_at) || !matches(iso, block.created_at))) ||
      (version === CURRENT_VERSION && (!matches(epoch, block.event_epoch) || !matches(epoch, block.block_epoch) ||
        !matches(uint, block.nonce) || ![block.ip_address, block.user_agent, block.event_details].every(nullableText)))) {
      throw new Error(`Invalid ledger digest input at block ${next}.`);
    }
    if (eventHash(block, version) !== block.event_hash) throw new Error(`Event digest mismatch at block ${next}.`);
    if (blockHash(block) !== block.block_hash) throw new Error(`Block digest mismatch at block ${next}.`);
    if (version === 1) legacyBlocks++;
    blocks++;
    index = next;
    hash = block.block_hash;
  }

  if (!head || index !== head.index || hash !== head.hash) throw new Error('Evidence does not match the exported ledger head.');
  if (index !== expected.index || hash !== expected.hash) throw new Error('Ledger does not match the trusted source tip.');
  if (head.unanchored !== '0') throw new Error('Unanchored audit events remain; reconcile them before cutover.');
  return { blocks, legacyBlocks, index, hash };
}

if (require.main === module) {
  const [index, hash] = process.argv.slice(2);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  verifyLedger(lines, { index, hash }).then((result) => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
  }).catch((error) => {
    // Do not echo evidence rows or unexpected error details to the operator log.
    const message = error instanceof RangeError ? 'Invalid ledger timestamp.' : error.message;
    process.stderr.write(`Ledger verification failed: ${message}\n`);
    process.exitCode = 1;
    lines.close();
    process.stdin.destroy();
  });
}

module.exports = { verifyLedger };
