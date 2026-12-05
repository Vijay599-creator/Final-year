/**
 * PM-JAY Secure Platform — WebAuthn / FIDO2 Routes
 */
'use strict';

const express = require('express');
const { body, param } = require('express-validator');
const webAuthnController = require('../controllers/webAuthnController');
const { webAuthnLimiter } = require('../middleware/rateLimiter');
const { requireAuth } = require('../middleware/auth');
const { expectedOrigins } = require('../config/webauthn');

const router = express.Router();

function requirePasskeyOrigin(req, res, next) {
  const origin = req.get('Origin');
  res.set('Cache-Control', 'no-store');
  if (expectedOrigins.length === 0 || (origin && !expectedOrigins.includes(origin))) {
    return res.status(503).json({
      code: 'PASSKEY_ORIGIN_UNAVAILABLE',
      error: 'Passkeys are unavailable on this address. Open the configured SecureTrust HTTPS address or use your password.',
    });
  }
  return next();
}

// --- Unauthenticated Authentication Flow ---
router.post(
  '/authenticate/options',
  requirePasskeyOrigin,
  webAuthnLimiter,
  webAuthnController.authenticationOptions
);

router.post(
  '/authenticate/verify',
  requirePasskeyOrigin,
  webAuthnLimiter,
  [
    body('sessionKey').trim().notEmpty().withMessage('Session key is required'),
    body('credential').notEmpty().withMessage('Credential assertion is required'),
  ],
  webAuthnController.authenticationVerify
);

// --- Authenticated Passkey Registration Flow ---
router.post(
  '/register/options',
  requirePasskeyOrigin,
  requireAuth,
  webAuthnLimiter,
  webAuthnController.registrationOptions
);

router.post(
  '/register/verify',
  requirePasskeyOrigin,
  requireAuth,
  webAuthnLimiter,
  [
    body('sessionKey').trim().notEmpty().withMessage('Session key is required'),
    body('credential').notEmpty().withMessage('Credential registration is required'),
    body('credentialName').optional().trim().isLength({ max: 100 }),
  ],
  webAuthnController.registrationVerify
);

// --- Passkey Management Routes ---
router.get(
  '/credentials',
  requireAuth,
  webAuthnController.listCredentials
);

router.patch(
  '/credentials/:id',
  requireAuth,
  [
    param('id').trim().notEmpty(),
    body('name').trim().notEmpty().isLength({ min: 1, max: 100 }),
  ],
  webAuthnController.renameCredential
);

router.delete(
  '/credentials/:id',
  requireAuth,
  [
    param('id').trim().notEmpty(),
  ],
  webAuthnController.revokeCredential
);

module.exports = router;
