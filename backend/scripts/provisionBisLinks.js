'use strict';

const fs = require('node:fs');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const roles = new Set(['beneficiary', 'hospital_operator', 'admin', 'auditor']);

function validateMappings(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 500) {
    throw new Error('Provide 1–500 explicitly approved mappings.');
  }
  const accounts = new Set();
  const subjects = new Set();
  return input.map((row, index) => {
    if (!row || !Number.isSafeInteger(row.accountId) || row.accountId <= 0 ||
        typeof row.securetrustId !== 'string' || !uuid.test(row.securetrustId) ||
        !roles.has(row.securetrustRole)) throw new Error(`Invalid mapping at row ${index + 1}.`);
    const subject = row.securetrustId.toLowerCase();
    if (accounts.has(row.accountId) || subjects.has(subject)) throw new Error('Duplicate account or subject in input.');
    accounts.add(row.accountId);
    subjects.add(subject);
    return {accountId: row.accountId, securetrustId: subject, securetrustRole: row.securetrustRole};
  });
}

async function connect(url, schema) {
  const parsed = new URL(url);
  if (parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:') {
    const {Client} = require('pg');
    const client = new Client({connectionString: url});
    await client.connect();
    // Schema names are fixed by the caller, never accepted from a mapping file.
    await client.query(`SET search_path TO ${schema}, pg_catalog`);
    return {query: async (sql, args = []) => (await client.query(sql.replace(/\?/g, (_, offset) => '$' + ((sql.slice(0, offset).match(/\?/g) || []).length + 1)), args)).rows,
      close: () => client.end()};
  }
  if (parsed.protocol === 'mysql:') {
    const client = await require('mysql2/promise').createConnection(url);
    return {query: async (sql, args = []) => (await client.execute(sql, args))[0], close: () => client.end()};
  }
  throw new Error('Use a MySQL or PostgreSQL connection URL.');
}

async function provision(source, target, mappings, apply) {
  let created = 0;
  let existing = 0;
  await target.query('BEGIN');
  try {
    for (const row of mappings) {
      const users = await source.query('SELECT id, role FROM users WHERE id = ?', [row.securetrustId]);
      if (users.length !== 1 || users[0].role !== row.securetrustRole) {
        throw new Error('The SecureTrust account and role could not be verified.');
      }
      const accounts = await target.query('SELECT id, role FROM accounts WHERE id = ? FOR UPDATE', [row.accountId]);
      if (accounts.length !== 1 ||
          (accounts[0].role === 'BENEFICIARY') !== (row.securetrustRole === 'beneficiary')) {
        throw new Error('The BIS account or beneficiary/staff role category does not match.');
      }
      const matches = await target.query(
        'SELECT account_id, securetrust_id, securetrust_role FROM securetrust_account_links WHERE account_id = ? OR securetrust_id = ? FOR UPDATE',
        [row.accountId, row.securetrustId]);
      if (matches.length) {
        if (matches.length !== 1 || String(matches[0].account_id) !== String(row.accountId) ||
            matches[0].securetrust_id.toLowerCase() !== row.securetrustId || matches[0].securetrust_role !== row.securetrustRole) {
          throw new Error('A conflicting account link exists. No mappings were changed.');
        }
        existing++;
        continue;
      }
      if (apply) await target.query(
        'INSERT INTO securetrust_account_links (account_id, securetrust_id, securetrust_role) VALUES (?, ?, ?)',
        [row.accountId, row.securetrustId, row.securetrustRole]);
      created++;
    }
    await target.query(apply ? 'COMMIT' : 'ROLLBACK');
    return {mode: apply ? 'apply' : 'dry-run', created, existing};
  } catch (error) {
    await target.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const [file, flag, ...extra] = process.argv.slice(2);
  if (!file || extra.length || (flag && flag !== '--apply')) throw new Error('Usage: node scripts/provisionBisLinks.js approved-mappings.json [--apply]');
  const mappings = validateMappings(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!process.env.BIS_LINK_SOURCE_URL || !process.env.BIS_LINK_TARGET_URL) throw new Error('Set the two dedicated database connection URLs.');
  const source = await connect(process.env.BIS_LINK_SOURCE_URL, 'securetrust');
  try {
    const target = await connect(process.env.BIS_LINK_TARGET_URL, 'bis');
    try { console.log(JSON.stringify(await provision(source, target, mappings, flag === '--apply'))); }
    finally { await target.close(); }
  } finally { await source.close(); }
}

if (require.main === module) main().catch(error => {
  // Database driver failures can contain sensitive connection information.
  console.error('Provisioning failed. Check the approved input, account roles, database permissions and conflicts.');
  process.exitCode = 1;
});

module.exports = {validateMappings, provision};
