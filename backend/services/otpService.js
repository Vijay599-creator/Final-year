'use strict';

const bcrypt = require('bcryptjs');
const { randomInt, randomUUID } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');

const OTP_LENGTH = 6;
const OTP_TTL_MINUTES = Number(process.env.OTP_TTL_MINUTES || '5');
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;

if (!Number.isInteger(OTP_TTL_MINUTES) || OTP_TTL_MINUTES < 1 || OTP_TTL_MINUTES > 15) {
  throw new Error('OTP_TTL_MINUTES must be an integer between 1 and 15.');
}

async function lockEligibleBeneficiary(connection, userId) {
  const [[user]] = await connection.execute(
    `SELECT id FROM users WHERE id = ? AND role = 'beneficiary' AND status = 'active'
     AND (locked_until IS NULL OR locked_until <= NOW()) FOR UPDATE`,
    [userId]
  );
  return Boolean(user);
}

async function createOtp(userId, purpose = 'login') {
  return inTransaction(async (connection) => {
    if (!await lockEligibleBeneficiary(connection, userId)) return null;
    const [[recent]] = await connection.execute(
      `SELECT 1 FROM otp_challenges
       WHERE user_id = ? AND purpose = ? AND created_at > ? LIMIT 1`,
      [userId, purpose, new Date(Date.now() - RESEND_SECONDS * 1000)]
    );
    if (recent) return null;
    const code = String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
    const hash = await bcrypt.hash(code, 10);
    const id = randomUUID();
    await connection.execute(
      'UPDATE otp_challenges SET used_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL',
      [userId, purpose]
    );
    await connection.execute(
      `INSERT INTO otp_challenges (id, user_id, otp_hash, purpose, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, userId, hash, purpose, new Date(Date.now() + OTP_TTL_MINUTES * 60_000)]
    );
    return { id, code };
  });
}

async function invalidateOtp(id, connection = db) {
  const [result] = await connection.execute(
    'UPDATE otp_challenges SET used_at = NOW() WHERE id = ? AND used_at IS NULL AND expires_at > NOW()',
    [id]
  );
  return result.affectedRows === 1;
}

async function verifyOtp(userId, candidate, purpose = 'login') {
  const invalid = { valid: false, reason: 'invalid_or_expired' };
  return inTransaction(async (connection) => {
    if (!await lockEligibleBeneficiary(connection, userId)) return invalid;
    const [[record]] = await connection.execute(
      `SELECT id, otp_hash, failed_attempts FROM otp_challenges
       WHERE user_id = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()
         AND failed_attempts < ? ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
      [userId, purpose, MAX_ATTEMPTS]
    );
    if (!record) return invalid;
    if (await bcrypt.compare(candidate, record.otp_hash)) {
      return await invalidateOtp(record.id, connection) ? { valid: true } : invalid;
    }

    const attempts = record.failed_attempts + 1;
    await connection.execute(
      `UPDATE otp_challenges SET failed_attempts = ?, used_at = CASE WHEN ? THEN NOW() ELSE used_at END
       WHERE id = ? AND expires_at > NOW()`,
      [attempts, attempts >= MAX_ATTEMPTS, record.id]
    );
    return invalid;
  });
}

function configured(value) {
  return typeof value === 'string' && value.trim() && !/^(your_|replace_with_|placeholder)/i.test(value);
}

function deliveryConfiguration() {
  const authKey = process.env.MSG91_AUTH_KEY?.trim();
  const template = process.env.MSG91_TEMPLATE_ID?.trim();
  if (!configured(authKey) || !configured(template)) {
    throw Object.assign(new Error('OTP delivery configuration is missing.'), {
      statusCode: 503, code: 'OTP_UNAVAILABLE',
    });
  }
  return { authKey, template };
}

async function deliverOtp(phone, code) {
  const { authKey, template } = deliveryConfiguration();
  const url = new URL('https://control.msg91.com/api/v5/otp');
  url.searchParams.set('template_id', template);
  url.searchParams.set('mobile', '91' + phone);
  url.searchParams.set('otp', code);

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { authkey: authKey, 'Content-Type': 'application/json' },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    throw providerError(err.name === 'TimeoutError' ? 'provider_timeout' : 'provider_unreachable');
  }
  if (!response.ok) throw providerError('provider_rejected');
  const payload = await response.json().catch(() => null);
  if (!payload) throw providerError('provider_invalid_response');
  if (payload.type !== 'success') throw providerError('provider_rejected');
}

function providerError(reason) {
  return Object.assign(new Error('OTP delivery failed.'), { reason });
}

module.exports = { RESEND_SECONDS, createOtp, verifyOtp, invalidateOtp, deliverOtp, deliveryConfiguration };
