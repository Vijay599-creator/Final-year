'use strict';

const express = require('express');
const { body, param, validationResult } = require('express-validator');
const fabricGateway = require('../services/fabricGatewayService');
const kmsService = require('../services/kmsService');
const { requireAuth } = require('../middleware/auth');
const crypto = require('node:crypto');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();

/**
 * Blockchain Asset Registration API
 * 
 * Endpoints for registering documents and verification events on Hyperledger Fabric.
 * All operations require authentication and are recorded on-chain only after
 * successful Fabric transaction commit.
 */

// Helper: validate request
function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
}

/**
 * POST /api/blockchain/documents/register
 * Register a document on the blockchain
 */
router.post(
  '/documents/register',
  requireAuth,
  [
    body('documentId').isUUID().withMessage('documentId must be a valid UUID'),
    body('ownerId').isUUID().withMessage('ownerId must be a valid UUID'),
    body('documentCategory').isString().isIn([
      'identity_document',
      'beneficiary_card',
      'family_verification',
      'healthcare_document',
      'medical_record',
      'claim_document',
      'supporting_document',
      'verification_evidence',
      'other',
    ]).withMessage('Invalid document category'),
    body('encryptedHash').isString().matches(/^[a-f0-9]{64}$/).withMessage('encryptedHash must be SHA-256 hex'),
    body('originalHash').isString().matches(/^[a-f0-9]{64}$/).withMessage('originalHash must be SHA-256 hex'),
    body('storageReference').isString().notEmpty().withMessage('storageReference required'),
    body('encryptionAlgorithm').isString().notEmpty().withMessage('encryptionAlgorithm required'),
    body('encryptionVersion').isInt({ min: 1 }).withMessage('encryptionVersion must be positive integer'),
    body('wrappedKeyReference').isString().notEmpty().withMessage('wrappedKeyReference required'),
  ],
  validateRequest,
  async (req, res) => {
    try {
      const {
        documentId,
        ownerId,
        documentCategory,
        encryptedHash,
        originalHash,
        storageReference,
        encryptionAlgorithm,
        encryptionVersion,
        wrappedKeyReference,
      } = req.body;

      // A caller may only register assets under their own identity.
      if (ownerId !== req.user.sub) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only register documents owned by your own account.',
        });
      }

      // Check Fabric availability
      const fabricAvailable = await fabricGateway.isAvailable();
      if (!fabricAvailable) {
        return res.status(503).json({
          error: 'Blockchain service unavailable',
          message: 'Hyperledger Fabric network is not accessible. Document registration cannot be confirmed.',
        });
      }

      // Submit transaction to Fabric
      const result = await fabricGateway.registerDocument({
        documentId,
        ownerId,
        documentCategory,
        encryptedHash,
        originalHash,
        storageReference,
        encryptionAlgorithm,
        encryptionVersion,
        wrappedKeyReference,
      });

      if (!result.success || !result.committed) {
        return res.status(500).json({
          error: 'Blockchain registration failed',
          message: 'Transaction was not committed to the Fabric ledger.',
        });
      }

      res.json({
        success: true,
        documentId,
        transactionId: result.transactionId,
        committed: true,
        result: result.result,
      });
    } catch (error) {
      console.error('[Blockchain API] Document registration failed:', error.message);
      res.status(500).json({
        error: 'Blockchain registration failed',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/blockchain/documents/:documentId/verify
 * Verify document integrity on blockchain
 */
router.post(
  '/documents/:documentId/verify',
  requireAuth,
  [param('documentId').isUUID().withMessage('documentId must be a valid UUID')],
  validateRequest,
  async (req, res) => {
    try {
      const { documentId } = req.params;

      const fabricAvailable = await fabricGateway.isAvailable();
      if (!fabricAvailable) {
        return res.status(503).json({
          error: 'Blockchain service unavailable',
          message: 'Cannot verify document integrity without Fabric network access.',
        });
      }

      const result = await fabricGateway.verifyDocumentIntegrity(documentId);

      res.json({
        success: true,
        documentId,
        integrityVerified: result.result.integrityVerified,
        storedHash: result.result.storedHash,
        calculatedHash: result.result.calculatedHash,
        version: result.result.version,
      });
    } catch (error) {
      console.error('[Blockchain API] Document verification failed:', error.message);
      res.status(500).json({
        error: 'Document verification failed',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/blockchain/documents/:documentId/transfer
 * Transfer document ownership
 */
router.post(
  '/documents/:documentId/transfer',
  requireAuth,
  [
    param('documentId').isUUID().withMessage('documentId must be a valid UUID'),
    body('newOwnerId').isUUID().withMessage('newOwnerId must be a valid UUID'),
    body('transferReason').optional().isString(),
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { documentId } = req.params;
      const { newOwnerId, transferReason } = req.body;

      const fabricAvailable = await fabricGateway.isAvailable();
      if (!fabricAvailable) {
        return res.status(503).json({
          error: 'Blockchain service unavailable',
          message: 'Ownership transfer cannot be confirmed without Fabric network.',
        });
      }

      const result = await fabricGateway.transferOwnership(documentId, newOwnerId, transferReason);

      if (!result.success || !result.committed) {
        return res.status(500).json({
          error: 'Ownership transfer failed',
          message: 'Transaction was not committed.',
        });
      }

      res.json({
        success: true,
        documentId,
        newOwnerId,
        transactionId: result.transactionId,
        committed: true,
      });
    } catch (error) {
      console.error('[Blockchain API] Ownership transfer failed:', error.message);
      res.status(500).json({
        error: 'Ownership transfer failed',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/blockchain/verification/register
 * Register a biometric verification event
 */
router.post(
  '/verification/register',
  requireAuth,
  [
    body('eventId').isUUID().withMessage('eventId must be a valid UUID'),
    body('userId').isUUID().withMessage('userId must be a valid UUID'),
    body('eventType').isString().isIn([
      'face_liveness',
      'face_match',
      'document_verification',
      'identity_verification',
    ]).withMessage('Invalid event type'),
    body('providerReference').isString().notEmpty().withMessage('providerReference required'),
    body('verificationOutcome').isString().isIn([
      'verified',
      'liveness_failed',
      'face_match_failed',
      'presentation_attack_suspected',
      'insufficient_quality',
      'manual_review_required',
    ]).withMessage('Invalid verification outcome'),
    body('consentRecordRef').isString().notEmpty().withMessage('consentRecordRef required'),
  ],
  validateRequest,
  async (req, res) => {
    try {
      const {
        eventId,
        userId,
        eventType,
        providerReference,
        verificationOutcome,
        consentRecordRef,
      } = req.body;

      // Verification events must describe the caller, not another user.
      if (userId !== req.user.sub) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only register verification events for your own account.',
        });
      }

      const fabricAvailable = await fabricGateway.isAvailable();
      if (!fabricAvailable) {
        return res.status(503).json({
          error: 'Blockchain service unavailable',
          message: 'Verification event cannot be registered without Fabric network.',
        });
      }

      const result = await fabricGateway.registerVerificationEvent({
        eventId,
        userId,
        eventType,
        providerReference,
        verificationOutcome,
        consentRecordRef,
      });

      if (!result.success || !result.committed) {
        return res.status(500).json({
          error: 'Verification registration failed',
          message: 'Transaction was not committed.',
        });
      }

      res.json({
        success: true,
        eventId,
        transactionId: result.transactionId,
        committed: true,
        result: result.result,
      });
    } catch (error) {
      console.error('[Blockchain API] Verification registration failed:', error.message);
      res.status(500).json({
        error: 'Verification registration failed',
        message: error.message,
      });
    }
  }
);

/**
 * GET /api/blockchain/documents/:documentId
 * Get document from blockchain
 */
router.get(
  '/documents/:documentId',
  requireAuth,
  [param('documentId').isUUID().withMessage('documentId must be a valid UUID')],
  validateRequest,
  async (req, res) => {
    try {
      const { documentId } = req.params;

      const fabricAvailable = await fabricGateway.isAvailable();
      if (!fabricAvailable) {
        return res.status(503).json({
          error: 'Blockchain service unavailable',
        });
      }

      const result = await fabricGateway.getDocument(documentId);

      res.json({
        success: true,
        document: result.result,
      });
    } catch (error) {
      console.error('[Blockchain API] Get document failed:', error.message);
      res.status(500).json({
        error: 'Failed to retrieve document',
        message: error.message,
      });
    }
  }
);

/**
 * GET /api/blockchain/status
 * Check Fabric network status
 */
router.get('/status', async (req, res) => {
  try {
    const available = await fabricGateway.isAvailable();
    let version = null;
    if (available) {
      try {
        const versionResult = await fabricGateway.getVersion();
        version = versionResult.result;
      } catch {
        // Version check failed but network is available
      }
    }

    res.json({
      fabricAvailable: available,
      chaincodeVersion: version,
      kmsProvider: kmsService.getProviderInfo(),
    });
  } catch (error) {
    res.status(500).json({
      error: 'Status check failed',
      message: error.message,
    });
  }
});

module.exports = router;
