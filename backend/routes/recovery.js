/**
 * PM-JAY Secure Platform — Emergency Shamir Recovery Routes
 */
'use strict';

const express = require('express');
const recoveryController = require('../controllers/recoveryController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { authLoginLimiter, webAuthnLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

function requireRecoveryJson(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Recovery requests require JSON.' });
  }
  return next();
}

const staffEnrollment = [
  requireRecoveryJson,
  requireAuth,
  requireRole('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin'),
  webAuthnLimiter,
];
router.post('/enroll/options', staffEnrollment, recoveryController.enrollmentOptions);
router.post('/enroll', staffEnrollment, recoveryController.enroll);
router.post('/protected-file', staffEnrollment, recoveryController.recoveredFile);

// Verify the recovery key reconstructed by the client.
router.post(
  '/recover',
  requireRecoveryJson,
  authLoginLimiter,
  recoveryController.recoverEmergencyAccess
);

module.exports = router;
