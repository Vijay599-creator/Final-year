'use strict';

const db = require('./db');

async function inTransaction(work, { readOnly = false } = {}) {
  const connection = await db.getConnection();
  let releaseError;
  try {
    if (readOnly && db.dialect === 'postgres') {
      await connection.beginReadOnly();
    } else if (readOnly) {
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    } else {
      await connection.beginTransaction();
    }
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    if (releaseError && db.dialect === 'mysql') connection.destroy();
    else connection.release(releaseError);
  }
}

module.exports = inTransaction;
