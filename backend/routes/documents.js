'use strict';

const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { v4: uuidv4 } = require('uuid');
const { body, param, validationResult } = require('express-validator');
const kmsService = require('../services/kmsService');
const fabricGateway = require('../services/fabricGatewayService');
const { requireAuth } = require('../middleware/auth');
const db = require('../config/db');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (allowedMimes.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Invalid file type. Only PDF, JPEG, PNG, and Word documents are allowed.'));
  },
});

function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
}

function sha256Hash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function fileSignatureMatches(buffer, mimeType) {
  if (mimeType === 'application/pdf') return buffer.subarray(0, 5).toString() === '%PDF-';
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === 'application/msword') return buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  return false;
}

function table(name) {
  return db.dialect === 'postgres' ? `public.${name}` : name;
}

async function queryRows(sql, params) {
  if (db.dialect === 'postgres') {
    const result = await db.query(sql, params);
    return result.rows;
  }
  const [rows] = await db.execute(sql, params);
  return rows;
}

async function queryOne(sql, params) {
  const rows = await queryRows(sql, params);
  return rows[0] || null;
}

async function storeEncryptedBlob(storageReference, encryptedData) {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error('Private document storage is not configured.');
  const bucket = process.env.SECURE_DOCUMENTS_BUCKET || 'secure-documents';
  const endpoint = `${url.replace(/\/$/, '')}/storage/v1/object/${bucket}/${storageReference.split('/').map(encodeURIComponent).join('/')}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' },
    body: encryptedData,
  });
  if (!response.ok) throw new Error(`Encrypted storage upload failed (${response.status}).`);
}

async function retrieveEncryptedBlob(storageReference) {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error('Private document storage is not configured.');
  const bucket = process.env.SECURE_DOCUMENTS_BUCKET || 'secure-documents';
  const endpoint = `${url.replace(/\/$/, '')}/storage/v1/object/${bucket}/${storageReference.split('/').map(encodeURIComponent).join('/')}`;
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
  });
  if (!response.ok) throw new Error(`Encrypted storage download failed (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

async function logDocumentAccess(documentId, actorUserId, action, result, req) {
  try {
    const sql = db.dialect === 'postgres'
      ? `INSERT INTO ${table('st_document_access_events')} (document_id, actor_user_id, access_action, access_result, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)`
      : `INSERT INTO st_document_access_events (document_id, actor_user_id, access_action, access_result, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?)`;
    await queryRows(sql, [documentId, actorUserId, action, result, req.ip || null, req.get('User-Agent') || null]);
  } catch (error) {
    console.error('[Documents] Access logging failed:', error.message);
  }
}

router.post(
  '/upload',
  requireAuth,
  upload.single('document'),
  [body('documentCategory').isString().isIn([
    'identity_document', 'beneficiary_card', 'family_verification', 'healthcare_document',
    'medical_record', 'claim_document', 'supporting_document', 'verification_evidence', 'other',
  ]).withMessage('Invalid document category')],
  validateRequest,
  async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'No document file provided' });
      if (!fileSignatureMatches(req.file.buffer, req.file.mimetype)) {
        return res.status(400).json({ error: 'The file contents do not match the selected document type.' });
      }

      const userId = req.user.sub;
      const { documentCategory } = req.body;
      const documentId = uuidv4();
      const originalHash = sha256Hash(req.file.buffer);
      const encryptionResult = await kmsService.encryptDocument(req.file.buffer, documentId, userId);
      const encryptedHash = sha256Hash(encryptionResult.encryptedData);
      const storageReference = `${userId}/${documentId}.enc`;
      await storeEncryptedBlob(storageReference, encryptionResult.encryptedData);

      const wrappedKeyReference = {
        wrappedKey: encryptionResult.wrappedKey,
        keyId: encryptionResult.keyId,
        algorithm: encryptionResult.algorithm,
      };
      let blockchainTxId = null;
      let blockchainCommitted = false;
      try {
        if (await fabricGateway.isAvailable()) {
          const result = await fabricGateway.registerDocument({
            documentId, ownerId: userId, documentCategory, encryptedHash, originalHash,
            storageReference, encryptionAlgorithm: encryptionResult.algorithm,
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
      }

      const insertSql = db.dialect === 'postgres'
        ? `INSERT INTO ${table('st_secure_documents')} (id, owner_user_id, document_category, encrypted_storage_path, original_file_hash, encrypted_file_hash, encryption_algorithm, encryption_version, wrapped_key_reference, blockchain_transaction_id, document_status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, created_at`
        : `INSERT INTO st_secure_documents (id, owner_user_id, document_category, encrypted_storage_path, original_file_hash, encrypted_file_hash, encryption_algorithm, encryption_version, wrapped_key_reference, blockchain_transaction_id, document_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      await queryRows(insertSql, [documentId, userId, documentCategory, storageReference, originalHash, encryptedHash,
        encryptionResult.algorithm, encryptionResult.encryptionVersion, JSON.stringify(wrappedKeyReference), blockchainTxId, 'active']);

      await logDocumentAccess(documentId, userId, 'upload', 'success', req);
      return res.status(201).json({
        success: true, documentId, originalHash, encryptedHash, storageReference,
        blockchainTransactionId: blockchainTxId, blockchainCommitted,
        encryptionAlgorithm: encryptionResult.algorithm,
        message: blockchainCommitted ? 'Document encrypted, stored, and registered.' : 'Document encrypted and stored. Blockchain registration pending.',
      });
    } catch (error) {
      console.error('[Documents] Upload failed:', error.message);
      return res.status(500).json({ error: 'Document upload failed.' });
    }
  }
);

router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.sub;
    const sql = db.dialect === 'postgres'
      ? `SELECT id, document_category, original_file_hash, encrypted_file_hash, encryption_algorithm, encryption_version, blockchain_transaction_id, document_status, created_at, updated_at FROM ${table('st_secure_documents')} WHERE owner_user_id = $1 AND document_status = 'active' ORDER BY created_at DESC`
      : `SELECT id, document_category, original_file_hash, encrypted_file_hash, encryption_algorithm, encryption_version, blockchain_transaction_id, document_status, created_at, updated_at FROM st_secure_documents WHERE owner_user_id = ? AND document_status = 'active' ORDER BY created_at DESC`;
    const documents = await queryRows(sql, [userId]);
    return res.json({ success: true, documents, count: documents.length });
  } catch (error) {
    console.error('[Documents] List failed:', error.message);
    return res.status(500).json({ error: 'Failed to list documents.' });
  }
});

router.get('/:documentId/download', requireAuth, [param('documentId').isUUID()], validateRequest, async (req, res) => {
  const { documentId } = req.params;
  const userId = req.user.sub;
  try {
    const sql = db.dialect === 'postgres'
      ? `SELECT * FROM ${table('st_secure_documents')} WHERE id = $1 AND owner_user_id = $2 AND document_status = 'active'`
      : `SELECT * FROM st_secure_documents WHERE id = ? AND owner_user_id = ? AND document_status = 'active'`;
    const document = await queryOne(sql, [documentId, userId]);
    if (!document) return res.status(404).json({ error: 'Document not found.' });

    const encrypted = await retrieveEncryptedBlob(document.encrypted_storage_path);
    if (sha256Hash(encrypted) !== document.encrypted_file_hash) {
      await logDocumentAccess(documentId, userId, 'download', 'integrity_failed', req);
      return res.status(409).json({ error: 'Document integrity verification failed.' });
    }
    const wrapped = typeof document.wrapped_key_reference === 'string'
      ? JSON.parse(document.wrapped_key_reference)
      : document.wrapped_key_reference;
    const plaintext = await kmsService.decryptDocument(encrypted, wrapped, documentId, userId);
    if (sha256Hash(plaintext) !== document.original_file_hash) {
      plaintext.fill(0);
      await logDocumentAccess(documentId, userId, 'download', 'integrity_failed', req);
      return res.status(409).json({ error: 'Document integrity verification failed.' });
    }
    await logDocumentAccess(documentId, userId, 'download', 'success', req);
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="securetrust-${documentId}.bin"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(plaintext);
  } catch (error) {
    console.error('[Documents] Download failed:', error.message);
    await logDocumentAccess(documentId, userId, 'download', 'failed', req);
    return res.status(500).json({ error: 'Document download failed.' });
  }
});

router.get('/:documentId', requireAuth, [param('documentId').isUUID()], validateRequest, async (req, res) => {
  try {
    const document = await queryOne(db.dialect === 'postgres'
      ? `SELECT id, owner_user_id, document_category, encrypted_storage_path, original_file_hash, encrypted_file_hash, encryption_algorithm, encryption_version, blockchain_transaction_id, document_status, created_at, updated_at FROM ${table('st_secure_documents')} WHERE id = $1 AND owner_user_id = $2`
      : `SELECT id, owner_user_id, document_category, encrypted_storage_path, original_file_hash, encrypted_file_hash, encryption_algorithm, encryption_version, blockchain_transaction_id, document_status, created_at, updated_at FROM st_secure_documents WHERE id = ? AND owner_user_id = ?`,
    [req.params.documentId, req.user.sub]);
    if (!document) return res.status(404).json({ error: 'Document not found.' });
    return res.json({ success: true, document });
  } catch (error) {
    console.error('[Documents] Get failed:', error.message);
    return res.status(500).json({ error: 'Failed to retrieve document.' });
  }
});

router.post('/:documentId/verify', requireAuth, [param('documentId').isUUID()], validateRequest, async (req, res) => {
  const { documentId } = req.params;
  const userId = req.user.sub;
  try {
    const document = await queryOne(db.dialect === 'postgres'
      ? `SELECT * FROM ${table('st_secure_documents')} WHERE id = $1 AND owner_user_id = $2`
      : `SELECT * FROM st_secure_documents WHERE id = ? AND owner_user_id = ?`, [documentId, userId]);
    if (!document) return res.status(404).json({ error: 'Document not found.' });
    if (document.document_status !== 'active') {
      await logDocumentAccess(documentId, userId, 'verify', 'denied', req);
      return res.status(410).json({ error: 'Document is no longer active.' });
    }

    let storageHashMatches = false;
    let originalHashMatches = false;
    try {
      const encryptedData = await retrieveEncryptedBlob(document.encrypted_storage_path);
      storageHashMatches = sha256Hash(encryptedData) === document.encrypted_file_hash;
      if (storageHashMatches) {
        const wrapped = typeof document.wrapped_key_reference === 'string' ? JSON.parse(document.wrapped_key_reference) : document.wrapped_key_reference;
        const plaintext = await kmsService.decryptDocument(encryptedData, wrapped, documentId, userId);
        originalHashMatches = sha256Hash(plaintext) === document.original_file_hash;
        plaintext.fill(0);
      }
    } catch (storageError) {
      console.error('[Documents] Storage verification failed:', storageError.message);
    }

    let blockchainVerified = false;
    let blockchainAssetMatches = false;
    let blockchainResult = null;
    try {
      if (await fabricGateway.isAvailable() && document.blockchain_transaction_id) {
        const verification = await fabricGateway.verifyDocumentIntegrity(documentId);
        const assetResponse = await fabricGateway.getDocument(documentId);
        const asset = assetResponse.result;
        blockchainResult = verification.result;
        blockchainAssetMatches = Boolean(asset && asset.documentId === documentId && asset.ownerId === userId &&
          asset.encryptedHash === document.encrypted_file_hash && asset.originalHash === document.original_file_hash &&
          asset.storageReference === document.encrypted_storage_path);
        blockchainVerified = Boolean(blockchainResult?.integrityVerified && blockchainAssetMatches);
      }
    } catch (error) {
      console.error('[Documents] Blockchain verification failed:', error.message);
    }

    const verified = storageHashMatches && originalHashMatches && blockchainVerified;
    await logDocumentAccess(documentId, userId, 'verify', verified ? 'success' : 'failed', req);
    return res.json({
      success: true, documentId, databaseHash: document.encrypted_file_hash,
      storageHashMatches, originalHashMatches, blockchainAssetMatches, blockchainVerified,
      blockchainResult, integrityStatus: verified ? 'verified' : 'unverified',
    });
  } catch (error) {
    console.error('[Documents] Verification failed:', error.message);
    return res.status(500).json({ error: 'Document verification failed.' });
  }
});

router.post('/:documentId/revoke', requireAuth, [param('documentId').isUUID()], validateRequest, async (req, res) => {
  try {
    const sql = db.dialect === 'postgres'
      ? `UPDATE ${table('st_secure_documents')} SET document_status = 'revoked', updated_at = clock_timestamp() WHERE id = $1 AND owner_user_id = $2 RETURNING id`
      : `UPDATE st_secure_documents SET document_status = 'revoked', updated_at = NOW() WHERE id = ? AND owner_user_id = ?`;
    const rows = await queryRows(sql, [req.params.documentId, req.user.sub]);
    if (!rows.length) return res.status(404).json({ error: 'Document not found.' });
    await logDocumentAccess(req.params.documentId, req.user.sub, 'revoke', 'success', req);
    return res.json({ success: true, documentId: req.params.documentId, status: 'revoked' });
  } catch (error) {
    console.error('[Documents] Revoke failed:', error.message);
    return res.status(500).json({ error: 'Document revocation failed.' });
  }
});

module.exports = router;
