'use strict';

const { validationResult } = require('express-validator');
const { body } = require('express-validator');
const aadhaarEkycService = require('../services/aadhaarEkycService');
const integrationAdapterService = require('../services/integrationAdapterService');

async function initiateEkyc(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: 'Invalid request.',
        code: 'VALIDATION_ERROR',
        fields: errors.array().map(({ path, msg }) => ({ path, msg })),
      });
    }

    const { aadhaarNumber, provider } = req.body;
    const result = await aadhaarEkycService.initiateEkyc(req.user.sub, { aadhaarNumber, provider });

    await req.audit('aadhaar_ekyc_initiated', {
      userId: req.user.sub,
      authMethod: 'aadhaar_ekyc',
      details: { provider: result.provider },
    });

    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function completeEkyc(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: 'Invalid request.',
        code: 'VALIDATION_ERROR',
        fields: errors.array().map(({ path, msg }) => ({ path, msg })),
      });
    }

    const { referenceId, provider, verified } = req.body;
    const result = await aadhaarEkycService.completeEkyc(req.user.sub, { referenceId, provider, verified });

    await req.audit(`aadhaar_ekyc_${result.status}`, {
      userId: req.user.sub,
      authMethod: 'aadhaar_ekyc',
      details: { provider, referenceId, verified },
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function getEkycStatus(req, res, next) {
  try {
    const status = await aadhaarEkycService.getEkycStatus(req.user.sub);
    return res.json({ ekyc: status });
  } catch (err) {
    return next(err);
  }
}

async function verifyAadhaarAdapter(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: 'Invalid request.',
        code: 'VALIDATION_ERROR',
        fields: errors.array().map(({ path, msg }) => ({ path, msg })),
      });
    }

    const { aadhaarNumber, provider } = req.body;
    const result = await integrationAdapterService.verifyAadhaar(aadhaarNumber, { provider });

    await req.audit('aadhaar_adapter_verified', {
      userId: req.user.sub,
      authMethod: 'aadhaar_ekyc',
      details: { provider: result.provider, mock: result.mock },
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  initiateEkyc,
  completeEkyc,
  getEkycStatus,
  verifyAadhaarAdapter,
};

module.exports.initiateValidation = [
  body('aadhaarNumber').trim().matches(/^\d{12}$/).withMessage('Aadhaar number must be a 12-digit number.'),
  body('provider').optional().trim().isIn(['uidai', 'mock']).withMessage('Invalid e-KYC provider.'),
];

module.exports.completeValidation = [
  body('referenceId').optional().trim().isLength({ max: 100 }).withMessage('Reference ID must be at most 100 characters.'),
  body('provider').optional().trim().isIn(['uidai', 'mock']).withMessage('Invalid e-KYC provider.'),
  body('verified').isBoolean().withMessage('verified must be a boolean.'),
];

module.exports.verifyAdapterValidation = [
  body('aadhaarNumber').trim().matches(/^\d{12}$/).withMessage('Aadhaar number must be a 12-digit number.'),
  body('provider').optional().trim().isIn(['uidai', 'mock']).withMessage('Invalid e-KYC provider.'),
];