/**
 * PM-JAY Secure Platform — Rate Limiters
 *
 * Per-route rate limiting to prevent brute force, credential stuffing,
 * OTP abuse, and WebAuthn challenge abuse.
 */
'use strict';

const rateLimit = require('express-rate-limit');

const WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10);

/**
 * Generic error response for rate-limited requests.
 * Use a generic message — do not reveal what triggered limiting.
 */
function rateLimitHandler(req, res) {
  return res.status(429).json({
    error: 'Too many requests. Please wait a moment and try again.',
    code: 'RATE_LIMITED',
  });
}

/**
 * Auth login rate limiter: 5 attempts per minute per IP
 */
const authLoginLimiter = rateLimit({
  windowMs:         WINDOW_MS,
  max:              parseInt(process.env.RATE_LIMIT_MAX_AUTH || '5', 10),
  standardHeaders:  'draft-7',
  legacyHeaders:    false,
  handler:          rateLimitHandler,
  keyGenerator:     (req) => req.ip,
});

/**
 * OTP request rate limiter: 3 OTP requests per 10 minutes per IP
 * More restrictive because OTPs could be used for phone enumeration
 */
const otpRequestLimiter = rateLimit({
  windowMs:         10 * 60 * 1000, // 10 minutes
  max:              parseInt(process.env.RATE_LIMIT_MAX_OTP || '3', 10),
  standardHeaders:  'draft-7',
  legacyHeaders:    false,
  handler:          rateLimitHandler,
  keyGenerator:     (req) => req.ip,
});

/**
 * WebAuthn rate limiter: 10 attempts per minute per IP
 */
const webAuthnLimiter = rateLimit({
  windowMs:         WINDOW_MS,
  max:              parseInt(process.env.RATE_LIMIT_MAX_WEBAUTHN || '10', 10),
  standardHeaders:  'draft-7',
  legacyHeaders:    false,
  handler:          rateLimitHandler,
  keyGenerator:     (req) => req.ip,
});

/**
 * Global API limiter: 200 requests per minute per IP
 */
const globalLimiter = rateLimit({
  windowMs:         WINDOW_MS,
  max:              200,
  standardHeaders:  'draft-7',
  legacyHeaders:    false,
  handler:          rateLimitHandler,
});

module.exports = {
  authLoginLimiter,
  otpRequestLimiter,
  webAuthnLimiter,
  globalLimiter,
};
