/**
 * PM-JAY Secure Platform — Aadhaar/e-KYC Routes
 *
 * Handles Aadhaar e-KYC initiation and verification through integration adapters.
 * Stores only SHA-256 hash of Aadhaar number — never plaintext.
 */
'use strict';

const express = require('express');
const aadhaarEkycController = require('../controllers/aadhaarEkycController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Initiate Aadhaar e-KYC (any authenticated user)
router.post(
  '/initiate',
  aadhaarEkycController.initiateValidation,
  aadhaarEkycController.initiateEkyc
);

// Complete Aadhaar e-KYC (adapter callback — any authenticated user)
router.post(
  '/complete',
  aadhaarEkycController.completeValidation,
  aadhaarEkycController.completeEkyc
);

// Get e-KYC status (any authenticated user)
router.get(
  '/status',
  aadhaarEkycController.getEkycStatus
);

// Verify Aadhaar via integration adapter (any authenticated user)
router.post(
  '/verify-adapter',
  aadhaarEkycController.verifyAdapterValidation,
  aadhaarEkycController.verifyAadhaarAdapter
);

module.exports = router;