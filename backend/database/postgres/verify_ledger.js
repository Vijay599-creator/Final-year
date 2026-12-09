'use strict';

const { readFileSync } = require('node:fs');
const { checkChain } = require('../../services/auditDigests');

function verifySnapshot({ head, pending, blocks }, expectedIndex, expectedHash) {
  if (!head || !Array.isArray(blocks) || !/^(0|[1-9]\d*)$/.test(pending) || typeof pending !== 'string') {
    throw new Error('Invalid snapshot');
  }
  const failure = checkChain(blocks, head);
  if (failure) return { isValid: false, status: failure.status };
  if (head.last_block_index !== expectedIndex || head.last_block_hash !== expectedHash) {
    return { isValid: false, status: 'SOURCE_CHECKPOINT_MISMATCH' };
  }
  if (pending !== '0') return { isValid: false, status: 'AUDIT_EVENTS_UNANCHORED' };
  return { isValid: true, status: 'SOURCE_CHECKPOINT_VERIFIED', blocks: blocks.length };
}

if (require.main === module) {
  const [expectedIndex, expectedHash, ...extra] = process.argv.slice(2);
  if (!/^(0|[1-9]\d*)$/.test(expectedIndex) || !/^[a-f0-9]{64}$/.test(expectedHash) || extra.length) {
    process.stderr.write('Expected the independently recorded source tip index and SHA-256 hash.\n');
    process.exitCode = 2;
  } else {
    try {
      const snapshot = JSON.parse(readFileSync(0, 'utf8'));
      const result = verifySnapshot(snapshot, expectedIndex, expectedHash);
      process.stdout.write(`${JSON.stringify(result)}\n`);
      if (!result.isValid) process.exitCode = 1;
    } catch {
      process.stderr.write('Unable to verify the ledger snapshot. No audit data was printed.\n');
      process.exitCode = 2;
    }
  }
}

module.exports = { verifySnapshot };
