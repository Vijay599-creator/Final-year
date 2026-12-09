'use strict';

// Only repository-owned SQL enters this adapter. User input stays in the values array.
const TOKENS = /'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\r\n]*|\/\*[\s\S]*?\*\/|\?|\bNOW\(\)/gi;

function postgresStatement(sql, values) {
  let parameters = 0;
  const text = sql.replace(TOKENS, (token) => {
    if (token === '?') return `$${++parameters}`;
    // PostgreSQL NOW() is frozen at BEGIN, unlike the MySQL expiry checks.
    return token.toUpperCase() === 'NOW()' ? 'clock_timestamp()' : token;
  });
  if (parameters !== values.length) throw new Error('SQL parameter count mismatch.');
  return text;
}

function wrap(target) {
  async function execute(input, values = []) {
    const { sql, timeout } = typeof input === 'string' ? { sql: input } : input;
    const result = await target.query({ text: postgresStatement(sql, values), values, query_timeout: timeout });
    if (Array.isArray(result)) throw new Error('Only one SQL statement per call is supported.');
    return [result.fields.length ? result.rows : { affectedRows: result.rowCount }, result.fields];
  }
  return { query: execute, execute };
}

function createPostgresPool(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) throw new Error();
  } catch {
    throw new Error('PostgreSQL requires a valid SECURETRUST_POSTGRES_URL.');
  }
  url.searchParams.set('options', '-c search_path=pg_catalog,securetrust -c timezone=UTC -c statement_timeout=15000');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url.toString(), max: 20, connectionTimeoutMillis: 3000 });
  pool.on('error', () => process.stderr.write('An idle PostgreSQL connection failed.\n'));

  return {
    ...wrap(pool),
    dialect: 'postgres',
    end: () => pool.end(),
    async getConnection() {
      const client = await pool.connect();
      return {
        ...wrap(client),
        beginTransaction: () => client.query('BEGIN ISOLATION LEVEL READ COMMITTED'),
        beginReadOnly: () => client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'),
        commit: () => client.query('COMMIT'),
        rollback: () => client.query('ROLLBACK'),
        release: (error) => client.release(error),
      };
    },
  };
}

module.exports = { createPostgresPool, postgresStatement };
