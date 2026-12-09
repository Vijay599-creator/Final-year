'use strict';

const { createHash, randomBytes } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');
const ledger = require('./blockchainAuditService');

const MAX_TEMPLATE_REFERENCE = 64;

function faceError(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code });
}

/**
 * Enroll a face biometric template reference for a user.
 * The template_hash is a SHA-256 of the on-device face template reference
 * — never the raw face image or biometric data.
 */
async function enrollTemplate(userId, { templateHash, deviceId }, auditMeta) {
  if (!templateHash || typeof templateHash !== 'string' || !/^[0-9a-f]{64}$/i.test(templateHash)) {
    throw faceError(400, 'INVALID_TEMPLATE', 'Face template reference must be a valid SHA-256 hash.');
  }

  return inTransaction(async (connection) => {
    const [[user]] = await connection.execute(
      'SELECT id, role, status FROM users WHERE id = ? AND status = \'active\' FOR UPDATE',
      [userId]
    );
    if (!user) throw faceError(404, 'USER_NOT_FOUND', 'Active account not found.');

    const existing = await connection.execute(
      'SELECT id FROM face_biometric_templates WHERE user_id = ? AND device_id = ? AND status = \'active\'',
      [userId, deviceId || null]
    );
    if (existing.length > 0) {
      throw faceError(409, 'TEMPLATE_EXISTS', 'A face template is already enrolled for this device.');
    }

    await connection.execute(
      `INSERT INTO face_biometric_templates (id, user_id, template_hash, device_id, status)
       VALUES (?, ?, ?, ?, 'active')`,
      [randomBytes(16).toString('hex'), userId, templateHash.toLowerCase(), deviceId || null]
    );

    await ledger.appendAuditEvent(connection, {
      eventType: 'face_biometric_enrolled',
      authMethod: 'face_biometric',
      userId,
      ipAddress: auditMeta?.ipAddress ?? null,
      userAgent: auditMeta?.userAgent ?? null,
      details: { deviceId: deviceId || null },
    });
  });
}

/**
 * Verify a face biometric template reference.
 * Returns true if a matching active template exists for the user and device.
 */
async function verifyTemplate(userId, { templateHash, deviceId }) {
  if (!templateHash || typeof templateHash !== 'string' || !/^[0-9a-f]{64}$/i.test(templateHash)) {
    throw faceError(400, 'INVALID_TEMPLATE', 'Face template reference must be a valid SHA-256 hash.');
  }

  const [rows] = await db.execute(
    `SELECT id FROM face_biometric_templates
     WHERE user_id = ? AND template_hash = ? AND device_id = ? AND status = 'active'
     LIMIT 1`,
    [userId, templateHash.toLowerCase(), deviceId || null]
  );
  return rows.length > 0;
}

/**
 * List enrolled face biometric templates for a user (metadata only, no template data).
 */
async function listTemplates(userId) {
  const [rows] = await db.execute(
    `SELECT id, device_id, status, created_at, updated_at
     FROM face_biometric_templates
     WHERE user_id = ?
     ORDER BY created_at DESC`,
    [userId]
  );
  return rows;
}

/**
 * Revoke a face biometric template.
 */
async function revokeTemplate(templateId, userId) {
  const [result] = await db.execute(
    `UPDATE face_biometric_templates
     SET status = 'revoked', updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ? AND status = 'active'`,
    [templateId, userId]
  );
  if (result.affectedRows === 0) {
    throw faceError(404, 'TEMPLATE_NOT_FOUND', 'Face template not found or already revoked.');
  }
}

/**
 * Hash a face template reference for storage.
 * The input should be a device-generated template reference, never raw image data.
 */
function hashTemplateReference(reference) {
  if (!reference || typeof reference !== 'string') {
    throw faceError(400, 'INVALID_REFERENCE', 'Face template reference is required.');
  }
  return createHash('sha256').update(reference).digest('hex');
}

module.exports = {
  enrollTemplate,
  verifyTemplate,
  listTemplates,
  revokeTemplate,
  hashTemplateReference,
  faceError,
};