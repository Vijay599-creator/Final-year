'use strict';

const { createHash, randomBytes } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');
const ledger = require('./blockchainAuditService');

function ekycError(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code });
}

/**
 * Initiate Aadhaar/e-KYC verification for a user.
 * Stores only a SHA-256 hash of the Aadhaar number — never plaintext.
 */
async function initiateEkyc(userId, { aadhaarNumber, provider = 'mock' }) {
  if (!aadhaarNumber || typeof aadhaarNumber !== 'string' || !/^\d{12}$/.test(aadhaarNumber)) {
    throw ekycError(400, 'INVALID_AADHAAR', 'Aadhaar number must be a 12-digit number.');
  }

  const aadhaarHash = createHash('sha256').update(aadhaarNumber).digest('hex');

  return inTransaction(async (connection) => {
    const [[user]] = await connection.execute(
      'SELECT id, status FROM users WHERE id = ? AND status = \'active\' FOR UPDATE',
      [userId]
    );
    if (!user) throw ekycError(404, 'USER_NOT_FOUND', 'Active account not found.');

    const existing = await connection.execute(
      'SELECT id, ekyc_status FROM aadhaar_ekyc_records WHERE user_id = ?',
      [userId]
    );
    if (existing.length > 0) {
      const record = existing[0];
      if (record.ekyc_status === 'verified') {
        throw ekycError(409, 'E KYC_ALREADY_VERIFIED', 'Aadhaar e-KYC is already verified for this account.');
      }
      if (record.ekyc_status === 'pending') {
        throw ekycError(409, 'E KYC_PENDING', 'An e-KYC verification is already pending for this account.');
      }
    }

    const id = randomBytes(16).toString('hex');
    await connection.execute(
      `INSERT INTO aadhaar_ekyc_records (id, user_id, aadhaar_hash, ekyc_status, provider, reference_id)
       VALUES (?, ?, ?, 'pending', ?, NULL)`,
      [id, userId, aadhaarHash, provider]
    );

    await ledger.appendAuditEvent(connection, {
      eventType: 'aadhaar_ekyc_initiated',
      authMethod: 'aadhaar_ekyc',
      userId,
      details: { provider, aadhaarHash: aadhaarHash.slice(0, 12) + '…' },
    });

    return { id, status: 'pending', provider };
  });
}

/**
 * Complete Aadhaar/e-KYC verification (called by integration adapter callback).
 */
async function completeEkyc(userId, { referenceId, provider, verified }) {
  return inTransaction(async (connection) => {
    const [[record]] = await connection.execute(
      'SELECT id, ekyc_status FROM aadhaar_ekyc_records WHERE user_id = ? FOR UPDATE',
      [userId]
    );
    if (!record) throw ekycError(404, 'E KYC_NOT_FOUND', 'No e-KYC record found for this account.');
    if (record.ekyc_status !== 'pending') {
      throw ekycError(409, 'E KYC_NOT_PENDING', 'e-KYC is not in a pending state.');
    }

    const status = verified ? 'verified' : 'rejected';
    await connection.execute(
      `UPDATE aadhaar_ekyc_records
       SET ekyc_status = ?, verified_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE verified_at END,
           reference_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status, verified, referenceId || null, record.id]
    );

    await ledger.appendAuditEvent(connection, {
      eventType: `aadhaar_ekyc_${status}`,
      authMethod: 'aadhaar_ekyc',
      userId,
      details: { provider, referenceId, verified },
    });

    return { status, verifiedAt: verified ? new Date().toISOString() : null };
  });
}

/**
 * Get e-KYC status for a user.
 */
async function getEkycStatus(userId) {
  const [rows] = await db.execute(
    `SELECT id, ekyc_status, provider, reference_id, verified_at, created_at, updated_at
     FROM aadhaar_ekyc_records
     WHERE user_id = ?
     ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Check if a user has verified e-KYC.
 */
async function isEkycVerified(userId) {
  const status = await getEkycStatus(userId);
  return Boolean(status && status.ekyc_status === 'verified');
}

module.exports = {
  initiateEkyc,
  completeEkyc,
  getEkycStatus,
  isEkycVerified,
  ekycError,
};