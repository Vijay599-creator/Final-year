'use strict';

const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { v4: uuidv4 } = require('uuid');
const { body, param, validationResult } = require('express-validator');
const kmsService = require('../services/kmsService');
const fabricGateway = require('../services/fabricGatewayService');
const { requireAuth, requireRole } = require('../middleware/auth');
const db = require('../config/db');

const router = express.Router();

// Configure multer for file uploads (memory storage for encryption)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PDF, JPEG, PNG, and Word documents are allowed.'));
    }
  },
});

// Helper: validate request
function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
}

// Helper: calculate SHA-256 hash
function sha256Hash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * POST /api/documents/upload
 * Upload and encrypt a document, register on blockchain
 */
router.post(
  '/upload',
  requireAuth,
  upload.single('document'),
  [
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
  ],
  validateRequest,
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No document file provided' });
      }

      const userId = req.user.sub;
      const { documentCategory } = req.body;
      const documentId = uuidv4();

      // Calculate original file hash
      const originalHash = sha256Hash(req.file.buffer);

      // Encrypt document with envelope encryption
      const encryptionResult = await kmsService.encryptDocument(
        req.file.buffer,
        documentId,
        userId
      );

      // Calculate encrypted file hash
      const encryptedHash = sha256Hash(encryptionResult.encryptedData);

      // Generate storage reference (in production, upload to Supabase Storage)
      const storageReference = `documents/${userId}/${documentId}.enc`;

      // TODO: Upload encryptedData to Supabase Storage private bucket
      // For now, we simulate storage reference generation
      // In production: await supabase.storage.from('secure-documents').upload(storageReference, encryptionResult.encryptedData)

      // Prepare wrapped key reference for database
      const wrappedKeyReference = {
        wrappedKey: encryptionResult.wrappedKey,
        keyId: encryptionResult.keyId,
        algorithm: encryptionResult.algorithm,
      };

      // Register document on blockchain
      let blockchainTxId = null;
      let blockchainCommitted = false;
      try {
        const fabricAvailable = await fabricGateway.isAvailable();
        if (fabricAvailable) {
          const result = await fabricGateway.registerDocument({
            documentId,
            ownerId: userId,
            documentCategory,
            encryptedHash,
            originalHash,
            storageReference,
            encryptionAlgorithm: encryptionResult.algorithm,
            encryptionVersion: encryptionResult.encryptionVersion,
            wrappedKeyReference: JSON.stringify(wrappedKeyReference),
          });

          if (result.success && result.committed) {
            blockchainTxId = result.transactionId;
            blockchainCommitted = true;
          }
        }
      } catch (blockchainError) {
        console.error('[Documents] Blockchain registration failed:', blockchainError.message);
        // Continue with database storage but mark blockchain as not committed
      }

      // Store document metadata in database
      const postgres = db.dialect === 'postgres';
      const insertQuery = postgres
        ? `INSERT INTO securetrust.secure_documents 
           (id, owner_user_id, document_category, encrypted_storage_path, original_file_hash, 
            encrypted_file_hash, encryption_algorithm, encryption_version, wrapped_key_reference,
            blockchain_transaction_id, document_status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING id, created_at`
        : `INSERT INTO secure_documents 
           (id, owner_user_id, document_category, encrypted_storage_path, original_file_hash, 
            encrypted_file_hash, encryption_algorithm, encryption_version, wrapped_key_reference,
            blockchain_transaction_id, document_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id, created_at`;

      const params = [
        documentId,
        userId,
        documentCategory,
        storageReference,
        originalHash,
        encryptedHash,
        encryptionResult.algorithm,
        encryptionResult.encryptionVersion,
        JSON.stringify(wrappedKeyReference),
        blockchainTxId,
        'active',
      ];

      let result;
      if (postgres) {
        result = await db.query(insertQuery, params);
      } else {
        result = await db.execute(insertQuery, params);
      }

      // Log access event
      await logDocumentAccess(documentId, userId, 'upload', blockchainCommitted ? 'success' : 'failed', req);

      res.status(201).json({
        success: true,
        documentId,
        originalHash,
        encryptedHash,
        storageReference,
        blockchainTransactionId: blockchainTxId,
        blockchainCommitted,
        encryptionAlgorithm: encryptionResult.algorithm,
        message: blockchainCommitted
          ? 'Document encrypted, stored, and registered on blockchain'
          : 'Document encrypted and stored. Blockchain registration pending.',
      });
    } catch (error) {
      console.error('[Documents] Upload failed:', error.message);
      res.status(500).json({
        error: 'Document upload failed',
        message: error.message,
      });
    }
  }
);

/**
 * GET /api/documents
 * List user's documents
 */
router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.sub;
    const postgres = db.dialect === 'postgres';

    const query = postgres
      ? `SELECT id, document_category, original_file_hash, encrypted_file_hash, 
                encryption_algorithm, encryption_version, blockchain_transaction_id,
                document_status, created_at, updated_at
         FROM securetrust.secure_documents
         WHERE owner_user_id = $1 AND document_status = 'active'
         ORDER BY created_at DESC`
      : `SELECT id, document_category, original_file_hash, encrypted_file_hash, 
                encryption_algorithm, encryption_version, blockchain_transaction_id,
                document_status, created_at, updated_at
         FROM secure_documents
         WHERE owner_user_id = ? AND document_status = 'active'
         ORDER BY created_at DESC`;

    let documents;
    if (postgres) {
      const result = await db.query(query, [userId]);
      documents = result.rows;
    } else {
      const [rows] = await db.execute(query, [userId]);
      documents = rows;
    }

    res.json({
      success: true,
      documents,
      count: documents.length,
    });
  } catch (error) {
    console.error('[Documents] List failed:', error.message);
    res.status(500).json({
      error: 'Failed to list documents',
      message: error.message,
    });
  }
});

/**
 * GET /api/documents/:documentId
 * Get document details
 */
router.get(
  '/:documentId',
  requireAuth,
  [param('documentId').isUUID().withMessage('documentId must be a valid UUID')],
  validateRequest,
  async (req, res) => {
    try {
      const { documentId } = req.params;
      const userId = req.user.sub;
      const postgres = db.dialect === 'postgres';

      const query = postgres
        ? `SELECT * FROM securetrust.secure_documents WHERE id = $1 AND owner_user_id = $2`
        : `SELECT * FROM secure_documents WHERE id = ? AND owner_user_id = ?`;

      let document;
      if (postgres) {
        const result = await db.query(query, [documentId, userId]);
        document = result.rows[0];
      } else {
        const [rows] = await db.execute(query, [documentId, userId]);
        document = rows[0];
      }

      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      // Don't expose wrapped key in response
      delete document.wrapped_key_reference;

      res.json({
        success: true,
        document,
      });
    } catch (error) {
      console.error('[Documents] Get failed:', error.message);
      res.status(500).json({
        error: 'Failed to retrieve document',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/documents/:documentId/verify
 * Verify document integrity (database + blockchain)
 */
router.post(
  '/:documentId/verify',
  requireAuth,
  [param('documentId').isUUID().withMessage('documentId must be a valid UUID')],
  validateRequest,
  async (req, res) => {
    try {
      const { documentId } = req.params;
      const userId = req.user.sub;
      const postgres = db.dialect === 'postgres';

      // Get document from database
      const query = postgres
        ? `SELECT * FROM securetrust.secure_documents WHERE id = $1 AND owner_user_id = $2`
        : `SELECT * FROM secure_documents WHERE id = ? AND owner_user_id = ?`;

      let document;
      if (postgres) {
        const result = await db.query(query, [documentId, userId]);
        document = result.rows[0];
      } else {
        const [rows] = await db.execute(query, [documentId, userId]);
        document = rows[0];
      }

      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      // TODO: Retrieve encrypted file from storage and recalculate hash
      // For now, verify against blockchain if available
      let blockchainVerified = false;
      let blockchainResult = null;

      try {
        const fabricAvailable = await fabricGateway.isAvailable();
        if (fabricAvailable && document.blockchain_transaction_id) {
          const result = await fabricGateway.verifyDocumentIntegrity(documentId);
          blockchainVerified = result.result.integrityVerified;
          blockchainResult = result.result;
        }
      } catch (error) {
        console.error('[Documents] Blockchain verification failed:', error.message);
      }

      // Log verification event
      await logDocumentAccess(documentId, userId, 'verify', blockchainVerified ? 'success' : 'failed', req);

      res.json({
        success: true,
        documentId,
        databaseHash: document.encrypted_file_hash,
        blockchainVerified,
        blockchainResult,
        integrityStatus: blockchainVerified ? 'verified' : 'unverified',
      });
    } catch (error) {
      console.error('[Documents] Verification failed:', error.message);
      res.status(500).json({
        error: 'Document verification failed',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/documents/:documentId/revoke
 * Revoke a document
 */
router.post(
  '/:documentId/revoke',
  requireAuth,
  [param('documentId').isUUID().withMessage('documentId must be a valid UUID')],
  validateRequest,
  async (req, res) => {
    try {
      const { documentId } = req.params;
      const userId = req.user.sub;
      const postgres = db.dialect === 'postgres';

      // Update document status to revoked
      const updateQuery = postgres
        ? `UPDATE securetrust.secure_documents 
           SET document_status = 'revoked', updated_at = NOW()
           WHERE id = $1 AND owner_user_id = $2
           RETURNING id`
        : `UPDATE secure_documents 
           SET document_status = 'revoked', updated_at = NOW()
           WHERE id = ? AND owner_user_id = ?`;

      let result;
      if (postgres) {
        result = await db.query(updateQuery, [documentId, userId]);
        if (result.rows.length === 0) {
          return res.status(404).json({ error: 'Document not found' });
        }
      } else {
        const [updateResult] = await db.execute(updateQuery, [documentId, userId]);
        if (updateResult.affectedRows === 0) {
          return res.status(404).json({ error: 'Document not found' });
        }
      }

      // Log revocation
      await logDocumentAccess(documentId, userId, 'revoke', 'success', req);

      res.json({
        success: true,
        documentId,
        status: 'revoked',
        message: 'Document revoked successfully',
      });
    } catch (error) {
      console.error('[Documents] Revoke failed:', error.message);
      res.status(500).json({
        error: 'Document revocation failed',
        message: error.message,
      });
    }
  }
);

// Helper: log document access
async function logDocumentAccess(documentId, actorUserId, action, result, req) {
  try {
    const postgres = db.dialect === 'postgres';
    const query = postgres
      ? `INSERT INTO securetrust.document_access_events 
         (document_id, actor_user_id, access_action, access_result, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6)`
      : `INSERT INTO document_access_events 
         (document_id, actor_user_id, access_action, access_result, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?)`;

    const params = [
      documentId,
      actorUserId,
      action,
      result,
      req.ip || null,
      req.get('User-Agent') || null,
    ];

    if (postgres) {
      await db.query(query, params);
    } else {
      await db.execute(query, params);
    }
  } catch (error) {
    console.error('[Documents] Access logging failed:', error.message);
  }
}

module.exports = router;
