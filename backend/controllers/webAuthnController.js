/**
 * PM-JAY Secure Platform — WebAuthn Controller
 *
 * Handles: registration options/verify, authentication options/verify,
 *          credential list/rename/revoke.
 *
 * Registration requires a valid JWT (user must be authenticated first).
 * Authentication establishes identity — JWT issued afterwards.
 */
'use strict';

const { validationResult } = require('express-validator');
const webAuthnService = require('../services/webAuthnService');
const authService     = require('../services/authService');
const inTransaction   = require('../config/inTransaction');
const { EVENTS }      = require('../middleware/auditLogger');

const GENERIC_AUTH_ERROR = 'This passkey could not be verified. Use a passkey saved for this address, or sign in with your password and add a passkey in Passkey settings.';

const { setSessionCookies, accessTokenResponse } = require('../config/sessionCookies');

// ----------------------------------------------------------------
// Registration — GET OPTIONS (authenticated user)
// ----------------------------------------------------------------
async function registrationOptions(req, res, next) {
  try {
    const user = await authService.findUserById(req.user.sub);
    if (!user || user.status !== 'active') return res.status(403).json({ error: 'An active account is required.' });

    const { options, sessionKey } = await webAuthnService.generateRegOptions(user);
    return res.json({ options, sessionKey });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Registration — POST VERIFY (authenticated user)
// ----------------------------------------------------------------
async function registrationVerify(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({ error: 'Invalid request.' });
    }

    const { sessionKey, credential, credentialName, password } = req.body;
    const user = await authService.findUserById(req.user.sub);
    if (!user || user.status !== 'active') return res.status(403).json({ error: 'An active account is required.' });
    if (user.role !== 'beneficiary' && !await authService.verifyStaffPassword(user.id, password)) {
      return res.status(401).json({ error: 'Confirm your staff account password to add a passkey.' });
    }

    const result = await webAuthnService.verifyRegResponse(
      sessionKey,
      credential,
      req.user.sub,
      credentialName || 'My Passkey'
    );

    await req.audit(EVENTS.PASSKEY_REGISTERED, {
      userId:     req.user.sub,
      authMethod: 'passkey',
      details:    { credentialName: credentialName || 'My Passkey' },
    });

    return res.json({ verified: result.verified, message: 'Passkey registered successfully.' });
  } catch (err) {
    if (err.code === 'WEBAUTHN_VERIFY_FAILED') {
      await req.audit(EVENTS.PASSKEY_AUTH_FAILURE, { userId: req.user.sub });
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
}

// ----------------------------------------------------------------
// Authentication — POST OPTIONS (public — no JWT required)
// ----------------------------------------------------------------
async function authenticationOptions(req, res, next) {
  try {
    // userId is optional — if provided, restrict to that user's credentials
    const { userId } = req.body;
    const { options, sessionKey } = await webAuthnService.generateAuthOptions(userId || null);
    return res.json({ options, sessionKey });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Authentication — POST VERIFY (public — issues JWT on success)
// ----------------------------------------------------------------
async function authenticationVerify(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({ error: 'Invalid request.' });
    }

    const { sessionKey, credential, accountType } = req.body;
    if (accountType !== undefined && !['beneficiary', 'staff'].includes(accountType)) {
      return res.status(422).json({ error: 'Choose a valid sign-in portal.' });
    }

    const { user, accessToken, refreshToken } = await inTransaction(async (connection) => {
      const user = await webAuthnService.verifyAuthResponse(sessionKey, credential, connection);
      if (accountType && (user.role === 'beneficiary') !== (accountType === 'beneficiary')) {
        throw Object.assign(
          new Error('This passkey is registered to the other portal. Switch between Beneficiary and Operator / Hospital and try again.'),
          { code: 'PASSKEY_PORTAL_MISMATCH', userId: user.id }
        );
      }
      const tokens = await authService.issueTokens(user, req.auditMeta.ipAddress, req.auditMeta.userAgent, connection);
      return { user, ...tokens };
    });

    await req.audit(EVENTS.PASSKEY_AUTH_SUCCESS, {
      userId:     user.id,
      authMethod: 'passkey',
    });

    setSessionCookies(res, { accessToken, refreshToken });
    return res.json({
      ...accessTokenResponse(req, accessToken),
      user: { id: user.id, role: user.role, name: user.full_name },
    });
  } catch (err) {
    if (err.code === 'PASSKEY_PORTAL_MISMATCH') {
      await req.audit(EVENTS.PASSKEY_AUTH_FAILURE, { userId: err.userId, details: { code: err.code } });
      return res.status(401).json({ code: err.code, error: err.message });
    }
    if (err.code === 'AUTH_FAILED') {
      await req.audit(EVENTS.PASSKEY_AUTH_FAILURE, { details: { reason: err.reason } });
      return res.status(401).json({ code: 'PASSKEY_SIGN_IN_FAILED', error: GENERIC_AUTH_ERROR });
    }
    return next(err);
  }
}

// ----------------------------------------------------------------
// Credential list (authenticated)
// ----------------------------------------------------------------
async function listCredentials(req, res, next) {
  try {
    const credentials = await webAuthnService.listCredentials(req.user.sub);
    return res.json({ credentials });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Credential rename (authenticated)
// ----------------------------------------------------------------
async function renameCredential(req, res, next) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return res.status(422).json({ error: 'A valid name is required.' });
    }
    await webAuthnService.renameCredential(id, req.user.sub, name.trim());
    return res.json({ message: 'Passkey renamed.' });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Credential revoke (authenticated)
// ----------------------------------------------------------------
async function revokeCredential(req, res, next) {
  try {
    const { id } = req.params;
    await webAuthnService.revokeCredential(id, req.user.sub);

    await req.audit(EVENTS.PASSKEY_REVOKED, {
      userId:  req.user.sub,
      details: { credentialId: id },
    });

    return res.json({ message: 'Passkey revoked.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  registrationOptions,
  registrationVerify,
  authenticationOptions,
  authenticationVerify,
  listCredentials,
  renameCredential,
  revokeCredential,
};
