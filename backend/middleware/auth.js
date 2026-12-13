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

// --- Supabase portal bridge -------------------------------------------------
// The unified portal (securetrust/) signs users in through Supabase Auth and
// sends the Supabase access token as a Bearer token. Those tokens are signed
// with the project's ES256 key, not our HS256 secret, so they can never pass
// jwt.verify() above. When a Bearer token is not one of ours, verify it with
// Supabase Auth (GET /auth/v1/user) and resolve the role from st_profiles.
// The bridge is fail-closed: without SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
// configured, foreign tokens are rejected.
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SUPABASE_BRIDGE_ENABLED = Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);

async function supabaseUserFromToken(token) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_SERVICE_KEY,
    },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && typeof user.id === 'string' ? user : null;
}

// Mirror st_role(): staff may switch between assigned roles; beneficiaries
// always act as themselves.
function resolveSupabaseRole(row) {
  if (!row) return null;
  if (row.role === 'beneficiary') return 'beneficiary';
  if (row.staff_session_valid === false) return null;
  const assigned = Array.isArray(row.assigned_roles) ? row.assigned_roles : [];
  if (row.active_role && row.active_role !== row.role && assigned.includes(row.active_role)) {
    return row.active_role;
  }
  return row.role;
}

async function supabaseProfileRole(userId, sessionId) {
  // Staff role elevation requires the same live portal session enforced by st_role().
  const [[row]] = await db.execute(
    `SELECT p.role, p.active_role, p.assigned_roles,
       CASE WHEN p.role = 'beneficiary' THEN true ELSE EXISTS (
         SELECT 1 FROM public.st_staff_sessions s
         JOIN auth.sessions a ON a.id = s.session_id AND a.user_id = s.actor
         WHERE s.actor = p.id AND s.version = p.access_version
           AND s.session_id = ?::uuid AND s.expires_at > NOW()
           AND (a.not_after IS NULL OR a.not_after > NOW())
           AND p.mobile IS NOT NULL
       ) END AS staff_session_valid
     FROM public.st_profiles p WHERE p.id = ?`,
    [sessionId || null, userId]
  );
  if (!row || (row.role !== 'beneficiary' && !row.staff_session_valid)) return null;
  return resolveSupabaseRole(row);
}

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
    // Not one of our HS256 tokens — try the Supabase portal bridge before
    // rejecting. Only Bearer tokens reach here (cookies are always ours).
    if (SUPABASE_BRIDGE_ENABLED && db.dialect === 'postgres') {
      const user = await supabaseUserFromToken(token).catch(() => null);
      if (user) {
        const claims = jwt.decode(token);
        const role = await supabaseProfileRole(user.id, claims?.session_id).catch(() => null);
        if (role) {
          return { user: { sub: user.id, role, via: 'supabase' } };
        }
        return { status: 403, code: 'PORTAL_SESSION_REQUIRED', error: 'A valid portal staff session is required.' };
      }
    }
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

module.exports = {
  requireAuth, verifySession, requireRole, accessSession,
  resolveSupabaseRole, supabaseBridgeEnabled: SUPABASE_BRIDGE_ENABLED,
};
