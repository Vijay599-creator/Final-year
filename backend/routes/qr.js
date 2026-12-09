/**
 * PM-JAY Secure Platform — QR Verification Routes
 */
'use strict';

const express = require('express');
const qrController = require('../controllers/qrController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Beneficiary issues their own short-lived dynamic QR
router.post(
  '/issue',
  requireRole('beneficiary'),
  qrController.issueDynamicQr
);

// Hospital Operator verifies scanned QR
router.post(
  '/verify',
  requireRole('hospital_operator', 'csc_operator', 'agency_operator', 'admin'),
  qrController.verifyScannedQr
);

// Beneficiary revokes their QR, or an administrator revokes it on their behalf.
router.delete(
  '/revoke/:tokenId',
  requireRole('beneficiary', 'admin'),
  qrController.revokeDynamicQr
);

module.exports = router;
