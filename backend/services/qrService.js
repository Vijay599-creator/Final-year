'use strict';

const { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const QRCode = require('qrcode');
const inTransaction = require('../config/inTransaction');
const { signingKey } = require('../config/signingKeys');

const SCHEME = 'PMJAY-V2';
const TTL_SECONDS = 300;
const STAFF_ROLES = ['hospital_operator', 'admin'];

function qrError(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code });
}

function tokenIdIsValid(tokenId) {
  return typeof tokenId === 'string' && tokenId.length === 48 && /^[a-f0-9]+$/.test(tokenId);
}

function signToken(key, tokenId, userId, expiry) {
  return createHmac('sha256', key).update(`${SCHEME}:${tokenId}:${userId}:${expiry}`).digest();
}

function storedSignatureHash(signature) {
  return createHash('sha256').update(signature).digest('hex');
}

function readPayload(value) {
  let parsed = value;
  if (typeof value === 'string' && value.length <= 512) {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = null;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
    Object.keys(parsed).length !== 4 || parsed.scheme !== SCHEME ||
    !tokenIdIsValid(parsed.t) || !Number.isSafeInteger(parsed.exp) || parsed.exp <= 0 ||
    typeof parsed.sig !== 'string' || parsed.sig.length !== 64 || !/^[a-f0-9]+$/.test(parsed.sig)) {
    throw qrError(400, 'INVALID_QR_FORMAT', 'Use a current QR from the beneficiary portal.');
  }
  return parsed;
}

async function lockAccount(connection, userId, roles) {
  const [accounts] = await connection.execute(
    "SELECT id, role, full_name, state_code FROM users WHERE id = ? AND status = 'active' FOR UPDATE",
    [userId]
  );
  const account = accounts[0];
  if (!account || !roles.includes(account.role)) {
    throw qrError(403, 'QR_FORBIDDEN', 'This account is ineligible for this QR operation.');
  }
  return account;
}

async function generateBeneficiaryQr(userId) {
  const key = signingKey();
  const tokenId = randomBytes(24).toString('hex');
  const expiry = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const signature = signToken(key, tokenId, userId, expiry);
  const qrPayload = JSON.stringify({ scheme: SCHEME, t: tokenId, exp: expiry * 1000, sig: signature.toString('hex') });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    color: { dark: '#0D47A1', light: '#FFFFFF' },
    width: 256,
  });

  await inTransaction(async (connection) => {
    await lockAccount(connection, userId, ['beneficiary']);
    await connection.execute(
      `UPDATE qr_tokens qt
       LEFT JOIN qr_verifications qv ON qv.qr_token_id = qt.id
       SET qt.revoked_at = CURRENT_TIMESTAMP
       WHERE qt.user_id = ? AND qt.purpose = 'card_verification'
         AND qt.revoked_at IS NULL AND qt.expires_at > CURRENT_TIMESTAMP AND qv.id IS NULL`,
      [userId]
    );
    await connection.execute(
      `INSERT INTO qr_tokens (id, user_id, token_id, token_hash, purpose, expires_at)
       VALUES (?, ?, ?, ?, 'card_verification', FROM_UNIXTIME(?))`,
      [randomUUID(), userId, tokenId, storedSignatureHash(signature), expiry]
    );
  });

  return {
    tokenId,
    expiresAt: new Date(expiry * 1000).toISOString(),
    ttlSeconds: TTL_SECONDS,
    qrDataUrl,
    rawPayload: qrPayload,
  };
}

async function verifyQrToken(value, actorId) {
  const { t: tokenId, exp, sig } = readPayload(value);
  const key = signingKey();

  return inTransaction(async (connection) => {
    await lockAccount(connection, actorId, STAFF_ROLES);
    const [owners] = await connection.execute(
      "SELECT user_id FROM qr_tokens WHERE token_id = ? AND purpose = 'card_verification'",
      [tokenId]
    );
    if (!owners.length) throw qrError(404, 'TOKEN_NOT_FOUND', 'This QR is unavailable.');

    // Lock the beneficiary before the token, as issuance does.
    const beneficiary = await lockAccount(connection, owners[0].user_id, ['beneficiary']);
    const [tokens] = await connection.execute(
      `SELECT id, user_id, token_hash, revoked_at, UNIX_TIMESTAMP(expires_at) AS expiry,
              expires_at <= CURRENT_TIMESTAMP AS expired
       FROM qr_tokens WHERE token_id = ? AND purpose = 'card_verification' FOR UPDATE`,
      [tokenId]
    );
    const token = tokens[0];
    if (!token || token.user_id !== beneficiary.id) throw qrError(404, 'TOKEN_NOT_FOUND', 'This QR is unavailable.');

    const expiry = Number(token.expiry);
    const signature = signToken(key, tokenId, beneficiary.id, expiry);
    if (exp !== expiry * 1000 || !timingSafeEqual(Buffer.from(sig, 'hex'), signature) ||
      token.token_hash !== storedSignatureHash(signature)) {
      throw qrError(400, 'SIGNATURE_MISMATCH', 'QR signature verification failed.');
    }
    if (token.revoked_at) throw qrError(403, 'TOKEN_REVOKED', 'This QR was revoked. Ask for a new code.');
    if (token.expired) throw qrError(410, 'QR_EXPIRED', 'This QR expired. Ask for a new code.');

    const [existing] = await connection.execute(
      'SELECT id FROM qr_verifications WHERE qr_token_id = ? FOR UPDATE',
      [token.id]
    );
    if (existing.length) throw qrError(409, 'QR_ALREADY_USED', 'This QR was already used. Ask for a new code.');

    const verificationId = randomUUID();
    await connection.execute(
      'INSERT INTO qr_verifications (id, qr_token_id, operator_id) VALUES (?, ?, ?)',
      [verificationId, token.id, actorId]
    );

    return {
      verified: true,
      verificationId,
      verifiedAt: new Date().toISOString(),
      beneficiary: { fullName: beneficiary.full_name, state: beneficiary.state_code, status: 'active' },
    };
  });
}

async function revokeToken(tokenId, actorId) {
  if (!tokenIdIsValid(tokenId)) throw qrError(400, 'INVALID_QR_FORMAT', 'Invalid QR reference.');

  await inTransaction(async (connection) => {
    const actor = await lockAccount(connection, actorId, ['beneficiary', 'admin']);
    const [rows] = await connection.execute(
      `SELECT id, user_id FROM qr_tokens
       WHERE token_id = ? AND purpose = 'card_verification' FOR UPDATE`,
      [tokenId]
    );
    const token = rows[0];
    if (!token || (actor.role !== 'admin' && token.user_id !== actor.id)) {
      throw qrError(404, 'TOKEN_NOT_FOUND', 'This QR is unavailable.');
    }
    await connection.execute(
      'UPDATE qr_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL',
      [token.id]
    );
  });
}

module.exports = { generateBeneficiaryQr, verifyQrToken, revokeToken };
