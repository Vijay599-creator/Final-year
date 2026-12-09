'use strict';

const { validationResult } = require('express-validator');
const faceBiometricService = require('../services/faceBiometricService');
const { body, param } = require('express-validator');

async function enrollTemplate(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: 'Invalid request.',
        code: 'VALIDATION_ERROR',
        fields: errors.array().map(({ path, msg }) => ({ path, msg })),
      });
    }

    const { templateReference, deviceId } = req.body;
    const templateHash = faceBiometricService.hashTemplateReference(templateReference);

    await faceBiometricService.enrollTemplate(req.user.sub, { templateHash, deviceId }, req.auditMeta);

    await req.audit('face_biometric_enrolled', {
      userId: req.user.sub,
      authMethod: 'face_biometric',
      details: { deviceId: deviceId || null },
    });

    return res.json({
      message: 'Face biometric template enrolled successfully.',
      enrolled: true,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyTemplate(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: 'Invalid request.',
        code: 'VALIDATION_ERROR',
        fields: errors.array().map(({ path, msg }) => ({ path, msg })),
      });
    }

    const { templateReference, deviceId } = req.body;
    const templateHash = faceBiometricService.hashTemplateReference(templateReference);

    const verified = await faceBiometricService.verifyTemplate(req.user.sub, { templateHash, deviceId });

    await req.audit('face_biometric_verified', {
      userId: req.user.sub,
      authMethod: 'face_biometric',
      details: { verified, deviceId: deviceId || null },
    });

    return res.json({ verified });
  } catch (err) {
    return next(err);
  }
}

async function listTemplates(req, res, next) {
  try {
    const templates = await faceBiometricService.listTemplates(req.user.sub);
    return res.json({ templates });
  } catch (err) {
    return next(err);
  }
}

async function revokeTemplate(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: 'Invalid request.',
        code: 'VALIDATION_ERROR',
        fields: errors.array().map(({ path, msg }) => ({ path, msg })),
      });
    }

    const { id } = req.params;
    await faceBiometricService.revokeTemplate(id, req.user.sub);

    await req.audit('face_biometric_revoked', {
      userId: req.user.sub,
      authMethod: 'face_biometric',
      details: { templateId: id },
    });

    return res.json({ message: 'Face biometric template revoked.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  enrollTemplate,
  verifyTemplate,
  listTemplates,
  revokeTemplate,
};

// Validation schemas
module.exports.enrollValidation = [
  body('templateReference').trim().notEmpty().withMessage('Face template reference is required.'),
  body('deviceId').optional().trim().isLength({ max: 100 }).withMessage('Device ID must be at most 100 characters.'),
];

module.exports.verifyValidation = [
  body('templateReference').trim().notEmpty().withMessage('Face template reference is required.'),
  body('deviceId').optional().trim().isLength({ max: 100 }).withMessage('Device ID must be at most 100 characters.'),
];

module.exports.revokeValidation = [
  param('id').trim().notEmpty().withMessage('Template ID is required.'),
];