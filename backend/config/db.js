/**
 * PM-JAY Secure Platform — MySQL Connection Pool
 * Uses mysql2/promise for async/await support
 */
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mysql = require('mysql2/promise');
const { createLogger, format, transports } = require('winston');

const log = createLogger({
  level: 'info',
  format: format.combine(format.timestamp(), format.json()),
  transports: [new transports.Console()],
});

const pool = mysql.createPool({
  host:               process.env.DB_HOST     || 'localhost',
  port:        parseInt(process.env.DB_PORT   || '3306', 10),
  user:               process.env.DB_USER     || 'root',
  password:           process.env.DB_PASSWORD || '',
  database:           process.env.DB_NAME     || 'pmjay_platform',
  charset:            'utf8mb4',
  timezone:           'Z',
  waitForConnections: true,
  connectionLimit:    20,
  queueLimit:         0,
  enableKeepAlive:    true,
  keepAliveInitialDelay: 0,
});

// Verify connectivity at startup
pool.getConnection()
  .then((conn) => {
    log.info('MySQL connection pool established', {
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
    });
    conn.release();
  })
  .catch((err) => {
    log.error('MySQL connection failed', { error: err.message });
    // Don't crash — let the server start; individual queries will fail gracefully
  });

module.exports = pool;
