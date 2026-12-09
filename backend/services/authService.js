/**
 * PM-JAY Secure Platform — Authentication Service
 *
 * Handles:
 *   - User lookup by identifier
 *   - Password verification (timing-safe bcrypt)
 *   - JWT access + refresh token issuance
 *   - Refresh token rotation
 *   - Account lockout logic
 */
'use strict';

require('dotenv').config();
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const crypto  = require('crypto');
const { v4: uuidv4 } = require('uuid');
const db      = require('../config/db');
const inTransaction = require('../config/inTransaction');

const ACCESS_SECRET  = process.env.JWT_ACCESS_SECRET;
const ACCESS_EXP     = process.env.JWT_ACCESS_EXPIRES  || '15m';

const MAX_FAILED_ATTEMPTS = 10;
const LOCKOUT_DURATION_MINUTES = 15;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60_000;

// ----------------------------------------------------------------
// User lookup
// ----------------------------------------------------------------

/**
 * Find user by any operator identifier (username or email).
 */
async function findOperatorByIdentifier(identifier) {
  const [rows] = await db.execute(
    `SELECT id, role, username, email, password_hash, full_name, status,
            failed_login_count, locked_until
     FROM users
     WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?))
       AND role IN ('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin', 'auditor')
     LIMIT 1`,
    [identifier, identifier]
  );
  return rows[0] || null;
}

/**
 * Find a beneficiary by mobile number, including legacy stored formats.
 */
async function findBeneficiaryByPhone(phone) {
  const [rows] = await db.execute(
    `SELECT id, role, phone, abha_id, email, full_name, status, password_hash,
            failed_login_count, locked_until
     FROM users
     WHERE phone IN (?, ?, ?, ?) AND role = 'beneficiary'
     LIMIT 2`,
    phoneVariants(phone)
  );
  return rows.length === 1 ? rows[0] : null;
}

function phoneVariants(phone) {
  return [phone, '+91' + phone, '91' + phone, '0' + phone];
}

/**
 * Find any user by ID.
 */
async function findUserById(userId) {
  const [rows] = await db.execute(
    `SELECT id, role, email, phone, abha_id, username, full_name, status
     FROM users WHERE id = ? LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

// ----------------------------------------------------------------
// Registration
// ----------------------------------------------------------------

/**
 * Register a new user with a hashed password.
 * Returns the newly created user record.
 */
async function registerUser({ fullName, role, phone, email, abhaId, username, passwordHash, stateCode }) {
  const id = uuidv4();
  if (phone) {
    const [[existing]] = await db.execute('SELECT id FROM users WHERE phone IN (?, ?, ?, ?) LIMIT 1', phoneVariants(phone));
    if (existing) throw Object.assign(new Error('This mobile number is already in use.'), { code: 'ER_DUP_ENTRY' });
  }

  await db.execute(
    `INSERT INTO users
       (id, role, full_name, phone, email, abha_id, username, password_hash, state_code, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      id,
      role,
      fullName,
      phone      || null,
      email      || null,
      abhaId     || null,
      username   || null,
      passwordHash || null,
      stateCode  || null,
    ]
  );

  return findUserById(id);
}

// ----------------------------------------------------------------
// Password verification
// ----------------------------------------------------------------

/**
 * Verify password against stored bcrypt hash.
 * Always runs bcrypt.compare even if user not found (timing-safe).
 *
 * @returns {boolean}
 */
async function verifyPassword(candidate, hash) {
  if (!hash) {
    // Run a dummy compare to maintain consistent timing
    await bcrypt.compare(candidate, '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxwX3q4n3cl8F1ozA1s8/RfE4Ku');
    return false;
  }
  return bcrypt.compare(candidate, hash);
}

// ----------------------------------------------------------------
// Account lockout
// ----------------------------------------------------------------

async function recordFailedLogin(userId) {
  const lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MINUTES * 60_000);
  // MySQL evaluates assignments left-to-right; test the old counter before incrementing it.
  await db.execute(
    `UPDATE users
     SET locked_until = CASE WHEN failed_login_count + 1 >= ? THEN ? ELSE locked_until END,
         failed_login_count = failed_login_count + 1
     WHERE id = ?`,
    [MAX_FAILED_ATTEMPTS, lockUntil, userId]
  );
}

async function resetFailedLogin(userId) {
  await db.execute(
    `UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?`,
    [userId]
  );
}

function isAccountLocked(user) {
  if (!user.locked_until) return false;
  return new Date(user.locked_until) > new Date();
}

async function verifyStaffPassword(userId, password) {
  if (typeof password !== 'string' || !password || password.length > 1024) return false;
  const [[user]] = await db.execute(
    `SELECT password_hash, locked_until FROM users WHERE id = ? AND status = 'active'
     AND role IN ('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin', 'auditor')`,
    [userId]
  );
  return Boolean(user && !isAccountLocked(user) && await verifyPassword(password, user.password_hash));
}

// ----------------------------------------------------------------
// JWT issuance
// ----------------------------------------------------------------


function newTokens(user, sessionId) {
  const accessToken = jwt.sign(
    { sub: user.id, role: user.role, sid: sessionId, jti: uuidv4() },
    ACCESS_SECRET,
    { algorithm: 'HS256', expiresIn: ACCESS_EXP, issuer: 'pmjay-platform', audience: 'pmjay-platform-api' }
  );
  return { accessToken, refreshToken: crypto.randomBytes(48).toString('hex') };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function issueTokens(user, ipAddress, userAgent, connection = db) {
  const sessionId = uuidv4();
  const tokens = newTokens(user, sessionId);
  await connection.execute(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, user.id, hashToken(tokens.refreshToken), new Date(Date.now() + REFRESH_TTL_MS),
      ipAddress || null, userAgent || null]
  );
  return tokens;
}

function invalidSession() {
  return Object.assign(new Error('Session expired. Please sign in again.'), { statusCode: 401 });
}

async function rotateRefreshToken(rawToken, ipAddress, userAgent) {
  if (typeof rawToken !== 'string' || rawToken.length !== 96 || !/^[0-9a-f]+$/.test(rawToken)) {
    throw invalidSession();
  }
  const hash = hashToken(rawToken);
  const [[candidate]] = await db.execute('SELECT user_id FROM refresh_tokens WHERE token_hash = ?', [hash]);
  if (!candidate) throw invalidSession();

  return inTransaction(async (connection) => {
    const [[user]] = await connection.execute(
      "SELECT id, role FROM users WHERE id = ? AND status = 'active' FOR UPDATE",
      [candidate.user_id]
    );
    if (!user) throw invalidSession();
    const [[record]] = await connection.execute(
      `SELECT id FROM refresh_tokens
       WHERE token_hash = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > NOW() FOR UPDATE`,
      [hash, user.id]
    );
    if (!record) throw invalidSession();

    const tokens = newTokens(user, record.id);
    const [updated] = await connection.execute(
      `UPDATE refresh_tokens SET token_hash = ?, expires_at = ?,
         ip_address = ?, user_agent = ? WHERE id = ? AND token_hash = ?
         AND revoked_at IS NULL AND expires_at > NOW()`,
      [hashToken(tokens.refreshToken), new Date(Date.now() + REFRESH_TTL_MS),
        ipAddress || null, userAgent || null, record.id, hash]
    );
    if (updated.affectedRows !== 1) throw invalidSession();
    return tokens;
  });
}

async function revokeSession(userId, sessionId) {
  await db.execute(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
    [sessionId, userId]
  );
}

module.exports = {
  findOperatorByIdentifier,
  findBeneficiaryByPhone,
  findUserById,
  registerUser,
  verifyPassword,
  verifyStaffPassword,
  recordFailedLogin,
  resetFailedLogin,
  isAccountLocked,
  issueTokens,
  rotateRefreshToken,
  revokeSession,
};
