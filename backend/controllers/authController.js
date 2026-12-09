/**
 * PM-JAY Secure Platform — Auth Controller
 *
 * Handles: registration, operator password login, beneficiary OTP request/verify,
 *          token refresh, logout.
 *
 * Security principles:
 *   - Generic error messages — never reveal whether account exists
 *   - Timing-safe password comparison (delegated to authService)
 *   - Account lockout enforced before password check
 *   - Browser sessions use HttpOnly cookies.
 */
'use strict';

const bcrypt = require('bcryptjs');
const { validationResult } = require('express-validator');
const authService = require('../services/authService');
const otpService  = require('../services/otpService');
const { EVENTS }  = require('../middleware/auditLogger');
const { setSessionCookies, clearSessionCookies, accessTokenResponse } = require('../config/sessionCookies');

const GENERIC_AUTH_ERROR = 'Unable to complete sign-in. Please try again or use another available authentication method.';
const OTP_REQUEST_ACCEPTED = {
  message: 'Request received. If this number is eligible for SMS sign-in, a code will be sent.',
  resendAfterSeconds: otpService.RESEND_SECONDS,
};

// ----------------------------------------------------------------
// Registration
// ----------------------------------------------------------------
async function register(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const fields = errors.array().map(({ path, msg }) => ({ path, msg }));
      return res.status(422).json({ error: 'Invalid request.', code: 'VALIDATION_ERROR', fields });
    }

    const { fullName, phone, email, abhaId, username, password, stateCode } = req.body;
    const dbRole = 'beneficiary';

    // Hash password (salt rounds = 12 per specification)
    let passwordHash = null;
    if (password) {
      passwordHash = await bcrypt.hash(password, 12);
    }

    // Derive username from phone or email if not provided
    const resolvedUsername = username || phone || email || null;

    let newUser;
    try {
      newUser = await authService.registerUser({
        fullName,
        role: dbRole,
        phone:        phone || null,
        email:        email || null,
        abhaId:       abhaId || null,
        username:     resolvedUsername,
        passwordHash,
        stateCode:    stateCode || null,
      });
    } catch (dbErr) {
      // Duplicate entry (unique constraint on phone/username/email)
      if (dbErr.code === 'ER_DUP_ENTRY' || dbErr.code === '23505') {
        return res.status(409).json({
          error: 'An account with these details already exists. Please sign in instead.',
          code: 'DUPLICATE_ACCOUNT',
        });
      }
      throw dbErr;
    }

    // Auto-login: issue tokens immediately after registration
    const { accessToken, refreshToken } = await authService.issueTokens(
      newUser,
      req.auditMeta?.ipAddress,
      req.auditMeta?.userAgent
    );

    await req.audit('user_registered', { userId: newUser.id, details: { role: dbRole } });

    setSessionCookies(res, { accessToken, refreshToken });
    return res.status(201).json({
      ...accessTokenResponse(req, accessToken),
      user: { id: newUser.id, role: newUser.role, name: newUser.full_name },
    });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Account password login
// ----------------------------------------------------------------
function operatorLogin(req, res, next) {
  return passwordLogin(req, res, next, () => authService.findOperatorByIdentifier(req.body.identifier));
}

function beneficiaryPasswordLogin(req, res, next) {
  return passwordLogin(req, res, next, () => authService.findBeneficiaryByPhone(req.body.phone));
}

async function passwordLogin(req, res, next, findUser) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({ error: 'Invalid request.', code: 'VALIDATION_ERROR', fields: errors.array().map(({ path, msg }) => ({ path, msg })) });
    }

    const { password } = req.body;
    const user = await findUser();

    const valid = await authService.verifyPassword(password, user?.password_hash || null);

    if (user && authService.isAccountLocked(user)) {
      await req.audit(EVENTS.LOGIN_FAILURE, { details: { reason: 'account_locked' } });
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    if (!valid || !user || user.status !== 'active') {
      if (user) await authService.recordFailedLogin(user.id);
      await req.audit(EVENTS.LOGIN_FAILURE, { userId: user?.id || null, details: { reason: 'invalid_credentials' } });
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    await authService.resetFailedLogin(user.id);
    const { accessToken, refreshToken } = await authService.issueTokens(user, req.auditMeta.ipAddress, req.auditMeta.userAgent);

    await req.audit(EVENTS.LOGIN_SUCCESS, { userId: user.id, authMethod: 'password' });

    setSessionCookies(res, { accessToken, refreshToken });
    return res.json({
      ...accessTokenResponse(req, accessToken),
      user: { id: user.id, role: user.role, name: user.full_name },
    });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Beneficiary: request OTP
// ----------------------------------------------------------------
async function requestOtp(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({ error: 'Invalid request.', code: 'VALIDATION_ERROR' });
    }

    otpService.deliveryConfiguration();
    const { phone } = req.body;
    const user = await authService.findBeneficiaryByPhone(phone);

    // Always return success — never reveal whether phone is registered
    if (!user || user.status !== 'active') {
      await req.audit(EVENTS.OTP_REQUESTED, { details: { reason: 'user_not_found' } });
      return res.json(OTP_REQUEST_ACCEPTED);
    }

    if (authService.isAccountLocked(user)) {
      await req.audit(EVENTS.OTP_REQUESTED, { userId: user.id, details: { reason: 'account_locked' } });
      return res.json(OTP_REQUEST_ACCEPTED);
    }

    const challenge = await otpService.createOtp(user.id, 'login');
    if (!challenge) return res.json(OTP_REQUEST_ACCEPTED);
    try {
      await otpService.deliverOtp(phone, challenge.code);
    } catch (err) {
      await otpService.invalidateOtp(challenge.id);
      await req.audit(EVENTS.OTP_REQUESTED, {
        details: { reason: 'delivery_failed', providerStatus: err.reason ?? 'provider_unavailable' },
      });
      return res.json(OTP_REQUEST_ACCEPTED);
    }

    await req.audit(EVENTS.OTP_REQUESTED, { userId: user.id });
    return res.json(OTP_REQUEST_ACCEPTED);
  } catch (err) {
    if (err.code === 'OTP_UNAVAILABLE') {
      return res.status(503).json({
        code: err.code,
        error: 'SMS sign-in is unavailable here. Use your registered passkey or account password.',
      });
    }
    return next(err);
  }
}

// ----------------------------------------------------------------
// Beneficiary: verify OTP
// ----------------------------------------------------------------
async function verifyOtp(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({ error: 'Invalid request.', code: 'VALIDATION_ERROR' });
    }

    const { phone, otp } = req.body;
    const user = await authService.findBeneficiaryByPhone(phone);

    if (!user || user.status !== 'active' || authService.isAccountLocked(user)) {
      await req.audit(EVENTS.OTP_FAILED, { details: { reason: 'user_not_found' } });
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    const result = await otpService.verifyOtp(user.id, otp, 'login');

    if (!result.valid) {
      await authService.recordFailedLogin(user.id);
      await req.audit(EVENTS.OTP_FAILED, { userId: user.id, details: { reason: result.reason } });
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    await authService.resetFailedLogin(user.id);
    const { accessToken, refreshToken } = await authService.issueTokens(user, req.auditMeta.ipAddress, req.auditMeta.userAgent);

    await req.audit(EVENTS.OTP_VERIFIED, { userId: user.id, authMethod: 'otp' });

    setSessionCookies(res, { accessToken, refreshToken });
    return res.json({
      ...accessTokenResponse(req, accessToken),
      user: { id: user.id, role: user.role, name: user.full_name },
    });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Token refresh
// ----------------------------------------------------------------
async function refreshToken(req, res, next) {
  try {
    const raw = req.cookies?.refreshToken;
    if (!raw) return res.status(401).json({ error: 'Session expired.', code: 'NO_REFRESH_TOKEN' });

    const { accessToken, refreshToken: newRaw } = await authService.rotateRefreshToken(
      raw, req.auditMeta.ipAddress, req.auditMeta.userAgent
    );

    await req.audit(EVENTS.TOKEN_REFRESHED);

    setSessionCookies(res, { accessToken, refreshToken: newRaw });
    return res.json(accessTokenResponse(req, accessToken));
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Logout
// ----------------------------------------------------------------
async function logout(req, res, next) {
  try {
    await authService.revokeSession(req.user.sub, req.user.sid);
    await req.audit(EVENTS.LOGOUT, { userId: req.user.sub });
    clearSessionCookies(res);
    return res.json({ message: 'Signed out successfully.' });
  } catch (err) {
    return next(err);
  }
}

// ----------------------------------------------------------------
// Session Check (Persistence)
// ----------------------------------------------------------------
async function getSession(req, res, next) {
  try {
    const user = await authService.findUserById(req.user.sub || req.user.userId);
    if (!user || user.status !== 'active') {
      return res.status(401).json({ error: 'Session invalid or user inactive.', code: 'AUTH_INVALID' });
    }
    return res.set('Cache-Control', 'no-store').json({
      user: {
        id: user.id,
        role: user.role,
        name: user.full_name,
        abhaId: user.abha_id,
        email: user.email,
        phone: user.phone,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { register, operatorLogin, beneficiaryPasswordLogin, requestOtp, verifyOtp, refreshToken, logout, getSession };
