/**
 * PM-JAY Secure Platform — Integration Adapter Routes
 *
 * Handles external service adapters: SMS, email, Aadhaar, government APIs, blockchain.
 * All adapters run in mock/dev mode unless real credentials are configured.
 */
'use strict';

const express = require('express');
const integrationAdapterController = require('../controllers/integrationAdapterController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// List all integration adapters (any authenticated user)
router.get(
  '/',
  integrationAdapterController.listAdapters
);

// Send SMS OTP (staff roles only)
router.post(
  '/sms/otp',
  requireRole('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin'),
  integrationAdapterController.sendSmsOtp
);

// Send email (staff roles only)
router.post(
  '/email',
  requireRole('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin'),
  integrationAdapterController.sendEmail
);

// Call government API (staff roles only)
router.post(
  '/government-api',
  requireRole('hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin'),
  integrationAdapterController.callGovernmentApi
);

// Anchor to blockchain (admin only)
router.post(
  '/blockchain/anchor',
  requireRole('admin'),
  integrationAdapterController.anchorToBlockchain
);

module.exports = router;