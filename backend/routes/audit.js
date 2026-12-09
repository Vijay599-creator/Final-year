/**
 * PM-JAY Secure Platform — Blockchain Audit Routes
 */
'use strict';

const express = require('express');
const auditController = require('../controllers/auditController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);
router.use(requireRole('admin', 'auditor'));
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Verify cryptographic integrity of entire audit ledger
router.get('/verify-chain', auditController.verifyLedger);

// Sync un-anchored audit logs into blocks
router.post('/sync-ledger', requireRole('admin'), auditController.syncLedger);

module.exports = router;
