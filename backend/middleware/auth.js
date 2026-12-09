/**
 * PM-JAY Secure Platform — JWT Authentication Middleware
 *
 * Verifies the signed token, active session, and current account role.
 */
'use strict';

require('dotenv').config();
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;

/**
 * Middleware: verify session via HttpOnly cookie (pmjay_session) or Bearer header.
 */
async function accessSession(token) {
  if (!token) {
    return { status: 401, code: 'AUTH_REQUIRED', error: 'Authentication required. No active session.' };
  }

  let payload;
  try {
    payload = jwt.verify(token, ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: 'pmjay-platform',
      audience: 'pmjay-platform-api',
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return { status: 401, code: 'TOKEN_EXPIRED', error: 'Session expired. Please sign in again.' };
    }
    return { status: 401, code: 'AUTH_INVALID', error: 'Invalid session token.' };
  }
  let session;
  if (typeof payload.sid === 'string' && typeof payload.sub === 'string') {
    [[session]] = await db.execute(
      `SELECT u.role, u.status FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
       WHERE rt.id = ? AND rt.user_id = ? AND rt.revoked_at IS NULL AND rt.expires_at > NOW()`,
      [payload.sid, payload.sub]
    );
  }
  if (!session || session.role !== payload.role) {
    return { status: 401, code: 'SESSION_REVOKED', error: 'Session expired. Please sign in again.' };
  }
  if (session.status !== 'active') {
    return { status: 403, code: 'ACCOUNT_INACTIVE', error: 'This account is inactive.' };
  }
  return { user: payload };
}

async function verifySession(req, res, next) {
  const token = req.cookies?.pmjay_session ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  try {
    const { user, status, code, error } = await accessSession(token);
    if (!user) return res.status(status).json({ error, code });
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }

}

// requireAuth is an alias for verifySession to ensure full backwards compatibility
const requireAuth = verifySession;

/**
 * Middleware factory: require one of the specified roles.
 * Call AFTER requireAuth.
 *
 * @param {...string} roles - Allowed role names
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'You do not have permission to access this resource.',
        code: 'FORBIDDEN',
      });
    }
    return next();
  };
}

module.exports = { requireAuth, verifySession, requireRole, accessSession };
