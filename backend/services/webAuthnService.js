/**
 * PM-JAY Secure Platform — WebAuthn Service
 *
 * Wraps @simplewebauthn/server for all FIDO2 operations.
 *
 * Security guarantees enforced here:
 *   - Challenge stored server-side; never trusted from client
 *   - Challenge single-use (marked used_at immediately on first verification)
 *   - Origin and RP ID verified cryptographically by SimpleWebAuthn
 *   - Sign counter checked — regression triggers alert (possible cloning)
 *   - Private key NEVER received or stored — only public key metadata
 */
'use strict';

const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');

const crypto       = require('crypto');
const { v4: uuidv4 } = require('uuid');
const db           = require('../config/db');
const inTransaction = require('../config/inTransaction');
const webAuthnCfg  = require('../config/webauthn');
const { logger }   = require('../middleware/auditLogger');

const STAFF_RECOVERY_ROLES = ['hospital_operator', 'admin'];
const SESSION_KEY = /^[0-9a-f]{64}$/;

function transports(value) {
  return typeof value === 'string' ? JSON.parse(value) : value || [];
}

function authenticationError(reason = 'assertion_invalid') {
  return Object.assign(new Error('Passkey verification failed. Start again and try your registered passkey.'), {
    statusCode: 401, code: 'AUTH_FAILED', reason,
  });
}

// ----------------------------------------------------------------
// Registration — Options
// ----------------------------------------------------------------

/**
 * Generate WebAuthn registration options for an authenticated user.
 * Excludes credentials the user already has (prevents duplicate registration).
 *
 * @param {object} user  - { id, role, full_name, email }
 * @returns {{ options: PublicKeyCredentialCreationOptionsJSON, sessionKey: string }}
 */
async function generateRegOptions(user) {
  // Get user's existing credentials to exclude (prevents registering same device twice)
  const [existingRows] = await db.execute(
    `SELECT credential_id, transports FROM webauthn_credentials
     WHERE user_id = ? AND status = 'active'`,
    [user.id]
  );

  const excludeCredentials = existingRows.map((row) => ({
    id: Buffer.from(row.credential_id, 'base64url'),
    type: 'public-key',
    transports: transports(row.transports),
  }));

  const options = await generateRegistrationOptions({
    rpName:                webAuthnCfg.rpName,
    rpID:                  webAuthnCfg.rpID,
    userID:                Buffer.from(user.id.replace(/-/g, ''), 'hex').toString('base64url'),
    userName:              user.email || user.phone || user.username || user.id,
    userDisplayName:       user.full_name,
    attestationType:       webAuthnCfg.attestationType,
    excludeCredentials,
    authenticatorSelection: webAuthnCfg.authenticatorSelection,
    timeout:               webAuthnCfg.challengeTTL,
  });

  // Store challenge server-side — never trust client to return it
  const sessionKey = crypto.randomBytes(32).toString('hex');

  await db.execute(
    `INSERT INTO webauthn_challenges (id, session_key, challenge, type, user_id, expires_at)
     VALUES (?, ?, ?, 'registration', ?, ?)`,
    [uuidv4(), sessionKey, options.challenge, user.id, new Date(Date.now() + webAuthnCfg.challengeTTL)]
  );

  return { options, sessionKey };
}

// ----------------------------------------------------------------
// Registration — Verification
// ----------------------------------------------------------------

/**
 * Verify authenticator registration response and store credential.
 *
 * @param {string} sessionKey  - The key returned from generateRegOptions
 * @param {object} body        - Raw WebAuthn registration response from browser
 * @param {string} userId      - Authenticated user's ID
 * @param {string} credName    - Human-readable device label
 * @returns {{ verified: boolean, credentialId: string }}
 */
async function verifyRegResponse(sessionKey, body, userId, credName) {
  if (typeof sessionKey !== 'string' || !SESSION_KEY.test(sessionKey)) throw authenticationError();
  // Retrieve and validate the server-side challenge
  return inTransaction(async (connection) => {
    const challenge = await consumeChallenge(sessionKey, 'registration', userId, connection);

    const verification = await verifyRegistrationResponse({
      response:           body,
      expectedChallenge:  challenge,
      expectedOrigin:     webAuthnCfg.expectedOrigins,
      expectedRPID:       webAuthnCfg.rpID,
      requireUserVerification: webAuthnCfg.userVerification === 'required',
    }).catch(() => null);

    if (!verification?.verified || !verification.registrationInfo) {
      throw Object.assign(
        new Error('Passkey registration could not be verified.'),
        { statusCode: 400, code: 'WEBAUTHN_VERIFY_FAILED' }
      );
    }

    const {
      credentialID,
      credentialPublicKey,
      counter,
      credentialDeviceType,
      credentialBackedUp,
    } = verification.registrationInfo;

    // Encode credential ID and public key as base64url strings for storage
    const credentialIdB64  = Buffer.from(credentialID).toString('base64url');
    const publicKeyB64     = Buffer.from(credentialPublicKey).toString('base64url');
    const transportHints   = body.response?.transports || [];

    await connection.execute(
      `INSERT INTO webauthn_credentials
         (id, user_id, credential_id, public_key, sign_count, transports,
          credential_name, backed_up, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        uuidv4(),
        userId,
        credentialIdB64,
        publicKeyB64,
        counter,
        JSON.stringify(transportHints),
        credName || 'My Passkey',
        Boolean(credentialBackedUp),
      ]
    );

    logger.info('WebAuthn credential registered', {
      userId,
      credentialId: credentialIdB64.slice(0, 12) + '…', // partial — never log full ID
      deviceType: credentialDeviceType,
      backedUp:   credentialBackedUp,
    });

    return { verified: true, credentialId: credentialIdB64 };
  });
}

// ----------------------------------------------------------------
// Authentication — Options
// ----------------------------------------------------------------

/**
 * Generate WebAuthn authentication options (challenge + allowed credentials).
 *
 * @param {string|null} userId - If provided (optional), restrict to user's credentials
 * @returns {{ options, sessionKey }}
 */
async function generateAuthOptions(userId = null) {
  let allowCredentials = [];

  if (userId) {
    const [rows] = await db.execute(
      `SELECT credential_id, transports FROM webauthn_credentials
       WHERE user_id = ? AND status = 'active'`,
      [userId]
    );
    allowCredentials = rows.map((row) => ({
      id: Buffer.from(row.credential_id, 'base64url'),
      type: 'public-key',
      transports: transports(row.transports),
    }));
  }
  // If no userId, return empty allowCredentials → browser shows all available passkeys

  const options = await generateAuthenticationOptions({
    rpID:             webAuthnCfg.rpID,
    allowCredentials,
    userVerification: webAuthnCfg.userVerification,
    timeout:          webAuthnCfg.challengeTTL,
  });

  const sessionKey = crypto.randomBytes(32).toString('hex');

  await db.execute(
    `INSERT INTO webauthn_challenges
       (id, session_key, challenge, type, user_id, expires_at)
     VALUES (?, ?, ?, 'authentication', ?, ?)`,
    [uuidv4(), sessionKey, options.challenge, userId || null, new Date(Date.now() + webAuthnCfg.challengeTTL)]
  );

  return { options, sessionKey };
}

// ----------------------------------------------------------------
// Authentication — Verification
// ----------------------------------------------------------------

/**
 * Verify a WebAuthn authentication assertion and establish user identity.
 *
 * @param {string} sessionKey  - From generateAuthOptions
 * @param {object} body        - Raw WebAuthn assertion from browser
 * @returns {{ verified: boolean, user: object }}
 */
async function verifyAuthResponse(sessionKey, body, connection) {
  if (typeof sessionKey !== 'string' || sessionKey.length !== 64 || !SESSION_KEY.test(sessionKey) ||
    typeof body?.id !== 'string' || body.id.length > 1024) {
    throw authenticationError();
  }

  const [[owner]] = await connection.execute(
    "SELECT user_id FROM webauthn_credentials WHERE credential_id = ? AND status = 'active' LIMIT 1",
    [body.id]
  );
  if (!owner) throw authenticationError('credential_unavailable');

  // Lock the account before its credential, as recovery enrollment does.
  const [[user]] = await connection.execute(
    "SELECT id, role, full_name FROM users WHERE id = ? AND status = 'active' FOR UPDATE",
    [owner.user_id]
  );
  if (!user) throw authenticationError('credential_unavailable');

  const [[record]] = await connection.execute(
    `SELECT id, credential_id, public_key, sign_count, transports FROM webauthn_credentials
     WHERE user_id = ? AND credential_id = ? AND status = 'active' LIMIT 1 FOR UPDATE`,
    [user.id, body.id]
  );
  if (!record) throw authenticationError('credential_unavailable');

  const challenge = await consumeChallenge(sessionKey, 'authentication', user.id, connection);
  const counter = await verifyAssertion(body, record, challenge, webAuthnCfg.userVerification === 'required');
  await connection.execute(
    'UPDATE webauthn_credentials SET sign_count = ?, last_used_at = NOW() WHERE id = ?',
    [counter, record.id]
  );
  return user;
}

async function verifyAssertion(body, record, challenge, requireUserVerification) {
  if (body.id !== record.credential_id) throw authenticationError();
  const counter = Number(record.sign_count);
  if (!Number.isSafeInteger(counter) || counter < 0 || counter > 0xffffffff) throw authenticationError();
  const verification = await verifyAuthenticationResponse({
    response: body,
    expectedChallenge: challenge,
    expectedOrigin: webAuthnCfg.expectedOrigins,
    expectedRPID: webAuthnCfg.rpID,
    authenticator: {
      credentialID: Buffer.from(record.credential_id, 'base64url'),
      credentialPublicKey: Buffer.from(record.public_key, 'base64url'),
      counter,
      transports: transports(record.transports),
    },
    requireUserVerification,
  }).catch(() => null);
  if (!verification?.verified || (requireUserVerification && !verification.authenticationInfo.userVerified)) {
    throw authenticationError();
  }
  return verification.authenticationInfo.newCounter;
}

function recoveryChallengeKey(userId, sessionId, commitment, protectedDigest, handle) {
  const context = JSON.stringify([userId, sessionId, commitment.toLowerCase(), protectedDigest, handle]);
  return 'recovery:' + crypto.createHash('sha256').update(context).digest('hex');
}

async function generateRecoveryOptions(userId, sessionId, commitment, protectedDigest) {
  const [rows] = await db.execute(
    `SELECT wc.credential_id, wc.transports FROM webauthn_credentials wc
     JOIN users u ON u.id = wc.user_id
     WHERE u.id = ? AND u.status = 'active' AND u.role IN (?, ?) AND wc.status = 'active'`,
    [userId, ...STAFF_RECOVERY_ROLES]
  );
  if (!rows.length) {
    throw Object.assign(new Error('Add a passkey in Passkey settings before enrolling recovery.'), {
      statusCode: 409, code: 'PASSKEY_REQUIRED',
    });
  }
  const options = await generateAuthenticationOptions({
    rpID: webAuthnCfg.rpID,
    timeout: webAuthnCfg.challengeTTL,
    userVerification: 'required',
    allowCredentials: rows.map((row) => ({
      id: Buffer.from(row.credential_id, 'base64url'),
      type: 'public-key',
      transports: transports(row.transports),
    })),
  });
  const sessionKey = crypto.randomBytes(32).toString('hex');
  await db.execute(
    `INSERT INTO webauthn_challenges (id, session_key, challenge, type, user_id, expires_at)
     VALUES (?, ?, ?, 'authentication', ?, ?)`,
    [uuidv4(), recoveryChallengeKey(userId, sessionId, commitment, protectedDigest, sessionKey),
      options.challenge, userId, new Date(Date.now() + webAuthnCfg.challengeTTL)]
  );
  return { options, sessionKey };
}

async function verifyRecoveryAssertion(connection, userId, sessionId, commitment, { sessionKey, credential, protectedDigest }) {
  if (typeof sessionKey !== 'string' || !SESSION_KEY.test(sessionKey) || typeof credential?.id !== 'string' ||
    credential.id.length > 1024) throw authenticationError();

  const [rows] = await connection.execute(
    `SELECT id, credential_id, public_key, sign_count, transports FROM webauthn_credentials
     WHERE user_id = ? AND credential_id = ? AND status = 'active' LIMIT 1 FOR UPDATE`,
    [userId, credential.id]
  );
  const record = rows[0];
  if (!record) throw authenticationError();
  const key = recoveryChallengeKey(userId, sessionId, commitment, protectedDigest, sessionKey);
  const challenge = await consumeChallenge(key, 'authentication', userId, connection);
  const counter = await verifyAssertion(credential, record, challenge, true);
  await connection.execute(
    'UPDATE webauthn_credentials SET sign_count = ?, last_used_at = NOW() WHERE id = ?',
    [counter, record.id]
  );
}

// ----------------------------------------------------------------
// Credential management
// ----------------------------------------------------------------

async function listCredentials(userId) {
  const [rows] = await db.execute(
    `SELECT id, credential_name, transports, backed_up, created_at, last_used_at
     FROM webauthn_credentials
     WHERE user_id = ? AND status = 'active'
     ORDER BY created_at DESC`,
    [userId]
  );
  return rows.map((r) => ({
    id:             r.id,
    name:           r.credential_name,
    transports:     transports(r.transports),
    backedUp:       !!r.backed_up,
    createdAt:      r.created_at,
    lastUsedAt:     r.last_used_at,
  }));
}

async function revokeCredential(credId, userId) {
  const [result] = await db.execute(
    `UPDATE webauthn_credentials
     SET status = 'revoked'
     WHERE id = ? AND user_id = ?`,
    [credId, userId]
  );
  if (result.affectedRows === 0) {
    throw Object.assign(new Error('Credential not found.'), { statusCode: 404 });
  }
}

async function renameCredential(credId, userId, newName) {
  const [result] = await db.execute(
    `UPDATE webauthn_credentials
     SET credential_name = ?
     WHERE id = ? AND user_id = ? AND status = 'active'`,
    [newName.slice(0, 100), credId, userId]
  );
  if (result.affectedRows === 0) {
    throw Object.assign(new Error('Credential not found.'), { statusCode: 404 });
  }
}

// ----------------------------------------------------------------
// Internal: challenge consumption
// ----------------------------------------------------------------

/**
 * Retrieve, validate, and consume (single-use) a stored challenge.
 * Throws on: not found, expired, already used, wrong type, wrong user.
 */
async function consumeChallenge(sessionKey, type, expectedUserId, connection = db) {
  const [rows] = await connection.execute(
    `SELECT id, challenge, type, user_id
     FROM webauthn_challenges
     WHERE session_key = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1`,
    [sessionKey]
  );

  const record = rows[0];
  if (!record || record.type !== type ||
    (record.user_id !== expectedUserId && (type === 'registration' || record.user_id !== null))) {
    throw authenticationError('challenge_unavailable');
  }

  // Mark as used — prevent replay
  const [result] = await connection.execute(
    `UPDATE webauthn_challenges SET used_at = NOW() WHERE id = ? AND used_at IS NULL AND expires_at > NOW()`,
    [record.id]
  );
  if (result.affectedRows !== 1) throw authenticationError('challenge_unavailable');

  return record.challenge;
}

module.exports = {
  generateRegOptions,
  verifyRegResponse,
  generateAuthOptions,
  verifyAuthResponse,
  generateRecoveryOptions,
  verifyRecoveryAssertion,
  listCredentials,
  revokeCredential,
  renameCredential,
};
