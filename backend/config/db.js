'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const dialect = process.env.SECURETRUST_DB_ENGINE || 'mysql';
if (!['mysql', 'postgres'].includes(dialect)) throw new Error('SECURETRUST_DB_ENGINE must be mysql or postgres.');

const pool = dialect === 'postgres'
  ? require('./postgresPool').createPostgresPool(process.env.SECURETRUST_POSTGRES_URL)
  : require('mysql2/promise').createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number.parseInt(process.env.DB_PORT || '3306', 10),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'pmjay_platform',
      charset: 'utf8mb4',
      timezone: 'Z',
      waitForConnections: true,
      connectionLimit: 20,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0,
    });
pool.dialect = dialect;
module.exports = pool;
