'use strict';

const { createHash, timingSafeEqual } = require('node:crypto');
const { v4: uuidv4 } = require('uuid');
const inTransaction = require('../config/inTransaction');
const db = require('../config/db');
const { issueTokens } = require('./authService');
const { verifyRecoveryAssertion } = require('./webAuthnService');
const ledger = require('./blockchainAuditService');

const ENROLLMENT_DAYS = 90;

async function recordEvent(connection, userId, status, { ipAddress, userAgent }, protectedDigest) {
  const recoveryEventId = uuidv4();
  const completed = status === 'completed';
  const sharesUsed = completed ? 3 : 0;
  await connection.execute(
    `INSERT INTO emergency_recovery_events (id, operator_id, status, shares_used, ip_address)
     VALUES (?, ?, ?, ?, ?)`,
    [recoveryEventId, userId, status, sharesUsed, ipAddress || null]
  );
  await ledger.appendAuditEvent(connection, {
    eventType: completed ? 'shamir_recovery_completed' : 'shamir_recovery_enrolled',
    authMethod: completed ? 'shamir_3_of_5' : 'passkey',
    userId, ipAddress, userAgent,
    details: { recoveryEventId, status, sharesUsed, ...(protectedDigest && { protectedFileSha256: protectedDigest }) },
  });
}

async function enroll(userId, commitment, auditMeta, sessionId, assertion, envelope) {
  return inTransaction(async (connection) => {
    const [users] = await connection.execute(
      `SELECT id FROM users WHERE id = ? AND status = 'active'
       AND role IN ('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin') FOR UPDATE`,
      [userId]
    );
    if (!users.length) return 'forbidden';
    await verifyRecoveryAssertion(connection, userId, sessionId, commitment, assertion);

    const digest = Buffer.from(commitment, 'hex');
    const [previous] = await connection.execute(
      'SELECT 1 FROM recovery_enrollments WHERE user_id = ? AND commitment = ?',
      [userId, digest]
    );
    if (previous.length) return 'duplicate';

    const now = new Date(Date.now());
    if (!envelope) {
      const [[protectedEnrollment]] = await connection.execute(
        `SELECT 1 FROM recovery_files f JOIN recovery_enrollments e
           ON e.user_id = f.user_id AND e.commitment = f.commitment
         WHERE f.user_id = ? AND e.revoked_at IS NULL AND e.consumed_at IS NULL
           AND e.expires_at > ? LIMIT 1`,
        [userId, now]
      );
      if (protectedEnrollment) return 'protected_file_required';
    }

    const expiresAt = new Date(now.getTime() + ENROLLMENT_DAYS * 86_400_000);
    await connection.execute(
      'UPDATE recovery_enrollments SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
      [now, userId]
    );
    await connection.execute(
      `INSERT INTO recovery_enrollments (user_id, commitment, expires_at) VALUES (?, ?, ?)`,
      [userId, digest, expiresAt]
    );
    if (envelope) {
      await connection.execute(
        'INSERT INTO recovery_files (user_id, commitment, envelope) VALUES (?, ?, ?)',
        [userId, digest, envelope]
      );
    }
    await recordEvent(connection, userId, 'initiated', auditMeta, assertion.protectedDigest);
    return 'enrolled';
  });
}

async function recover(identifier, proof, { ipAddress, userAgent }) {
  const digest = createHash('sha256').update(Buffer.from(proof, 'hex')).digest();

  return inTransaction(async (connection) => {
    const [accounts] = await connection.execute(
      `SELECT id, role, full_name FROM users
       WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)) AND status = 'active'
         AND role IN ('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin')
       LIMIT 2 FOR UPDATE`,
      [identifier, identifier]
    );
    if (accounts.length !== 1) return null;
    const [user] = accounts;

    const [enrollments] = await connection.execute(
      `SELECT commitment FROM recovery_enrollments
       WHERE user_id = ? AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at > ?
       FOR UPDATE`,
      [user.id, new Date(Date.now())]
    );
    if (enrollments.length !== 1 || !timingSafeEqual(digest, enrollments[0].commitment)) return null;

    const consumedAt = new Date(Date.now());
    const [result] = await connection.execute(
      `UPDATE recovery_enrollments SET consumed_at = ?
       WHERE user_id = ? AND commitment = ? AND revoked_at IS NULL
         AND consumed_at IS NULL AND expires_at > ?`,
      [consumedAt, user.id, digest, consumedAt]
    );
    if (result.affectedRows !== 1) return null;

    const [[file]] = await connection.execute(
      'SELECT envelope FROM recovery_files WHERE user_id = ? AND commitment = ?',
      [user.id, digest]
    );
    const protectedFile = file?.envelope.toString('base64url');
    await connection.execute(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
      [user.id]
    );
    const tokens = await issueTokens(user, ipAddress, userAgent, connection);
    await recordEvent(connection, user.id, 'completed', { ipAddress, userAgent },
      protectedFile && createHash('sha256').update(protectedFile).digest('hex'));
    return { user, protectedFile, ...tokens };
  });
}

async function findRecoveredFile(userId, commitment) {
  const [[file]] = await db.execute(
    `SELECT f.envelope FROM recovery_files f
     JOIN recovery_enrollments e ON e.user_id = f.user_id AND e.commitment = f.commitment
     WHERE f.user_id = ? AND f.commitment = ? AND e.consumed_at IS NOT NULL
       AND e.revoked_at IS NULL AND e.expires_at > ?`,
    [userId, Buffer.from(commitment, 'hex'), new Date(Date.now())]
  );
  return file?.envelope.toString('base64url');
}

async function auditRejectedRecovery({ ipAddress, userAgent }) {
  await inTransaction((connection) => ledger.appendAuditEvent(connection, {
    eventType: 'shamir_recovery_failed',
    authMethod: 'shamir_3_of_5',
    ipAddress, userAgent,
  }));
}

module.exports = { ENROLLMENT_DAYS, enroll, recover, findRecoveredFile, auditRejectedRecovery };
