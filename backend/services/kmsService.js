'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

/**
 * Key Management Service
 * 
 * Modular KMS integration supporting:
 * - AWS KMS (production)
 * - Local development mode (secure configuration without hardcoded secrets)
 * 
 * Implements envelope encryption:
 * - Data Encryption Keys (DEKs) encrypt documents
 * - Key Encryption Keys (KEKs) wrap DEKs
 * - Wrapped DEKs stored in database, never plaintext
 */

class KMSService {
  constructor() {
    this.provider = process.env.KMS_PROVIDER || 'local'; // 'aws' or 'local'
    this.awsKmsClient = null;
    this.localMasterKey = null;
    this.keyCache = new Map();
    this.initialize();
  }

  async initialize() {
    if (this.provider === 'aws') {
      await this.initializeAWS();
    } else {
      this.initializeLocal();
    }
  }

  async initializeAWS() {
    try {
      const { KMSClient } = require('@aws-sdk/client-kms');
      this.awsKmsClient = new KMSClient({
        region: process.env.AWS_REGION || 'us-east-1',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        },
      });
      console.log('[KMS] AWS KMS client initialized');
    } catch (error) {
      console.error('[KMS] AWS KMS initialization failed:', error.message);
      throw error;
    }
  }

  initializeLocal() {
    // For local development: derive master key from environment or generate ephemeral
    const masterKeyHex = process.env.KMS_LOCAL_MASTER_KEY;
    if (masterKeyHex) {
      this.localMasterKey = Buffer.from(masterKeyHex, 'hex');
      if (this.localMasterKey.length !== 32) {
        throw new Error('KMS_LOCAL_MASTER_KEY must be 32 bytes (64 hex characters)');
      }
    } else {
      // Generate ephemeral key for development (not for production)
      this.localMasterKey = crypto.randomBytes(32);
      console.warn('[KMS] Using ephemeral local master key. Set KMS_LOCAL_MASTER_KEY for persistent development keys.');
    }
    console.log('[KMS] Local KMS initialized');
  }

  /**
   * Generate a new Data Encryption Key (DEK)
   */
  async generateDataKey() {
    const dek = crypto.randomBytes(32); // 256-bit key
    return dek;
  }

  /**
   * Wrap (encrypt) a DEK with the KEK
   */
  async wrapDataKey(dek) {
    if (this.provider === 'aws') {
      return this.wrapDataKeyAWS(dek);
    } else {
      return this.wrapDataKeyLocal(dek);
    }
  }

  /**
   * Unwrap (decrypt) a DEK with the KEK
   */
  async unwrapDataKey(wrappedDek) {
    if (this.provider === 'aws') {
      return this.unwrapDataKeyAWS(wrappedDek);
    } else {
      return this.unwrapDataKeyLocal(wrappedDek);
    }
  }

  async wrapDataKeyAWS(dek) {
    const { EncryptCommand } = require('@aws-sdk/client-kms');
    const keyId = process.env.AWS_KMS_KEY_ID;
    if (!keyId) throw new Error('AWS_KMS_KEY_ID not configured');

    const command = new EncryptCommand({
      KeyId: keyId,
      Plaintext: dek,
    });

    const response = await this.awsKmsClient.send(command);
    return {
      wrappedKey: Buffer.from(response.CiphertextBlob).toString('base64'),
      keyId: response.KeyId,
      algorithm: 'AWS-KMS',
    };
  }

  async unwrapDataKeyAWS(wrappedDek) {
    const { DecryptCommand } = require('@aws-sdk/client-kms');
    const command = new DecryptCommand({
      CiphertextBlob: Buffer.from(wrappedDek.wrappedKey, 'base64'),
    });

    const response = await this.awsKmsClient.send(command);
    return Buffer.from(response.Plaintext);
  }

  wrapDataKeyLocal(dek) {
    // AES-256-GCM encryption of DEK with master key
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.localMasterKey, iv);
    cipher.setAAD(Buffer.from('securetrust-dek-wrap-v1'));

    let encrypted = cipher.update(dek);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();

    const wrapped = Buffer.concat([iv, authTag, encrypted]);
    return {
      wrappedKey: wrapped.toString('base64'),
      keyId: 'local-dev-key',
      algorithm: 'AES-256-GCM-LOCAL',
    };
  }

  unwrapDataKeyLocal(wrappedDek) {
    const wrapped = Buffer.from(wrappedDek.wrappedKey, 'base64');
    const iv = wrapped.subarray(0, 12);
    const authTag = wrapped.subarray(12, 28);
    const encrypted = wrapped.subarray(28);

    const decipher = crypto.createDecipheriv('aes-256-gcm', this.localMasterKey, iv);
    decipher.setAAD(Buffer.from('securetrust-dek-wrap-v1'));
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted;
  }

  /**
   * Encrypt data with a DEK using AES-256-GCM
   */
  encryptWithDEK(data, dek, associatedData = null) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    if (associatedData) {
      cipher.setAAD(Buffer.from(associatedData));
    }

    let encrypted = cipher.update(data);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      ciphertext: Buffer.concat([iv, authTag, encrypted]),
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
    };
  }

  /**
   * Decrypt data with a DEK using AES-256-GCM
   */
  decryptWithDEK(encryptedData, dek, associatedData = null) {
    const iv = encryptedData.subarray(0, 12);
    const authTag = encryptedData.subarray(12, 28);
    const ciphertext = encryptedData.subarray(28);

    const decipher = crypto.createDecipheriv('aes-256-gcm', dek, iv);
    if (associatedData) {
      decipher.setAAD(Buffer.from(associatedData));
    }
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted;
  }

  /**
   * Encrypt a document with envelope encryption
   * Returns encrypted data and wrapped DEK metadata
   */
  async encryptDocument(documentBuffer, documentId, ownerId) {
    // Generate DEK
    const dek = await this.generateDataKey();

    // Encrypt document with DEK
    const associatedData = `securetrust-doc:${documentId}:${ownerId}`;
    const { ciphertext } = this.encryptWithDEK(documentBuffer, dek, associatedData);

    // Wrap DEK with KEK
    const wrappedKeyInfo = await this.wrapDataKey(dek);

    // Clear DEK from memory (best effort)
    dek.fill(0);

    return {
      encryptedData: ciphertext,
      wrappedKey: wrappedKeyInfo.wrappedKey,
      keyId: wrappedKeyInfo.keyId,
      algorithm: wrappedKeyInfo.algorithm,
      encryptionVersion: 1,
    };
  }

  /**
   * Decrypt a document using wrapped DEK
   */
  async decryptDocument(encryptedData, wrappedKeyInfo, documentId, ownerId) {
    // Unwrap DEK
    const dek = await this.unwrapDataKey(wrappedKeyInfo);

    // Decrypt document
    const associatedData = `securetrust-doc:${documentId}:${ownerId}`;
    const decrypted = this.decryptWithDEK(encryptedData, dek, associatedData);

    // Clear DEK from memory
    dek.fill(0);

    return decrypted;
  }

  /**
   * Rotate a wrapped DEK (re-wrap with new KEK version)
   */
  async rotateWrappedKey(wrappedKeyInfo) {
    const dek = await this.unwrapDataKey(wrappedKeyInfo);
    const newWrapped = await this.wrapDataKey(dek);
    dek.fill(0);
    return newWrapped;
  }

  /**
   * Get KMS provider info
   */
  getProviderInfo() {
    return {
      provider: this.provider,
      algorithm: this.provider === 'aws' ? 'AWS-KMS' : 'AES-256-GCM-LOCAL',
      keyId: this.provider === 'aws' ? process.env.AWS_KMS_KEY_ID : 'local-dev-key',
    };
  }
}

// Singleton instance
const kmsService = new KMSService();

module.exports = kmsService;
