/**
 * PM-JAY Secure Platform — Face Biometric Routes
 *
 * Handles enrollment and verification of face biometric template references.
 * Template hashes (SHA-256 of on-device references) are stored — never raw face images.
 */
'use strict';

const express = require('express');
const faceBiometricController = require('../controllers/faceBiometricController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Enroll a face biometric template (any authenticated user)
router.post(
  '/enroll',
  faceBiometricController.enrollValidation,
  faceBiometricController.enrollTemplate
);

// Verify a face biometric template (any authenticated user)
router.post(
  '/verify',
  faceBiometricController.verifyValidation,
  faceBiometricController.verifyTemplate
);

// List enrolled face biometric templates (metadata only)
router.get(
  '/templates',
  faceBiometricController.listTemplates
);

// Revoke a face biometric template
router.delete(
  '/templates/:id',
  faceBiometricController.revokeValidation,
  faceBiometricController.revokeTemplate
);

module.exports = router;