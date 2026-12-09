'use strict';

const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

async function seed() {
  const url = new URL(process.env.SECURETRUST_POSTGRES_URL);
  if (process.env.SECURETRUST_DB_ENGINE !== 'postgres' || url.protocol !== 'postgresql:' ||
    url.hostname !== '127.0.0.1' || url.pathname !== '/pmjay_unified_ci') {
    throw new Error('Linked fixtures require the dedicated loopback unified CI database.');
  }
  const password = process.env.BIS_TEST_LINKED_PASSWORD;
  if (!password || password.length < 16 || Buffer.byteLength(password) > 72) {
    throw new Error('Set a disposable linked-account password of at least 16 characters and at most 72 bytes.');
  }
  const hash = await bcrypt.hash(password, 12);
  const db = require('../../config/db');
  const inTransaction = require('../../config/inTransaction');
  try {
    await inTransaction(async (connection) => {
      for (const [accountId, bisName, role, username, phone, name] of [
        [1, 'demo-beneficiary', 'beneficiary', null, '6999999981', 'Asha Demo'],
        [7, 'demo-multi', 'hospital_operator', 'integration-operator', null, 'Multi-role Demo'],
      ]) {
        const id = randomUUID();
        await connection.execute(`INSERT INTO securetrust.users (id, role, username, phone, full_name, password_hash)
          VALUES (?, ?, ?, ?, ?, ?)`, [id, role, username, phone, name, hash]);
        const [link] = await connection.execute(`INSERT INTO bis.securetrust_account_links (account_id, securetrust_id, securetrust_role)
          SELECT id, ?, ? FROM bis.accounts WHERE id = ? AND username = ?`, [id, role, accountId, bisName]);
        if (link.affectedRows !== 1) throw new Error('Expected BIS synthetic fixture is missing.');
      }
    });
  } finally {
    await db.end();
  }
}

seed().catch(() => {
  console.error('Could not seed linked accounts. Check the disposable database, demo fixtures and fixture password.');
  process.exitCode = 1;
});
