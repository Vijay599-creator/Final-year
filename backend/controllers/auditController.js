/**
 * PM-JAY Secure Platform — Blockchain Audit Ledger Controller
 */
'use strict';

const blockchainAuditService = require('../services/blockchainAuditService');

async function verifyLedger(req, res, next) {
  try {
    const result = await blockchainAuditService.verifyAuditChain();
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function syncLedger(req, res, next) {
  try {
    const result = await blockchainAuditService.syncUnanchoredLogs();
    return res.json({ message: 'Audit sync batch completed.', ...result });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  verifyLedger,
  syncLedger,
};
