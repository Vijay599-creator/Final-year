'use strict';

const db = require('./db');

async function inTransaction(work, { readOnly = false } = {}) {
  const connection = await db.getConnection();
  try {
    if (readOnly) {
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    } else {
      await connection.beginTransaction();
    }
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = inTransaction;
