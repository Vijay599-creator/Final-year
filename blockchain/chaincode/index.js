'use strict';

const { ChaincodeBase } = require('fabric-contract-api');
const { SHA256 } = require('crypto-js');
const uuid = require('uuid');

/**
 * SecureTrust Assets Chaincode
 * 
 * Manages:
 * - Digital asset registration (documents, verification events)
 * - Identity references with access control
 * - Document hash verification
 * - Ownership transfers
 * - Immutable audit events
 * - Versioned document states
 */

class SecureTrustAssets extends ChaincodeBase {

  /**
   * Initialize chaincode state
   */
  async InitLedger(ctx) {
    const assetsKey = 'assets';
    const auditKey = 'audit_events';
    const identitiesKey = 'identities';
    const versionKey = 'version';

    // Initialize empty arrays if not already present
    await ctx.stub.putState(assetsKey, Buffer.from('[]'));
    await ctx.stub.putState(auditKey, Buffer.from('[]'));
    await ctx.stub.putState(identitiesKey, Buffer.from('[]'));
    await ctx.stub.putState(versionKey, Buffer.from('1.0'));

    // Create genesis audit event
    const genesisEvent = {
      id: uuid.v4(),
      eventType: 'system_init',
      timestamp: new Date().toISOString(),
      actor: 'system',
      details: 'SecureTrust Assets chaincode initialized',
      previousHash: '0'.repeat(64),
    };

    const eventHash = SHA256(JSON.stringify(genesisEvent)).toString();
    await ctx.stub.putState('genesis_event', Buffer.from(eventHash));

    console.log('SecureTrust Assets chaincode initialized');
  }

  /**
   * Register a document with encryption metadata and hash
   */
  async RegisterDocument(ctx, documentId, ownerId, documentCategory, encryptedHash, originalHash, storageReference, encryptionAlgorithm, encryptionVersion, wrappedKeyReference) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    // Validate access control
    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    // Create asset record
    const asset = {
      documentId,
      ownerId,
      documentCategory,
      encryptedHash,
      originalHash,
      storageReference,
      encryptionAlgorithm,
      encryptionVersion,
      wrappedKeyReference,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
      previousHash: '0'.repeat(64), // Will be set during verification
    };

    // Calculate initial hash
    const assetJson = JSON.stringify(asset);
    const currentHash = SHA256(assetJson).toString();
    asset.previousHash = currentHash;
    asset.currentHash = currentHash;

    // Store asset
    await ctx.stub.putState(documentId, Buffer.from(assetJson));

    // Emit audit event
    await this.EmitAuditEvent(ctx, 'document_register', {
      documentId,
      ownerId,
      category: documentCategory,
      actor: mspId,
    });

    return {
      success: true,
      documentId,
      assetHash: currentHash,
      version: 1,
    };
  }

  /**
   * Update document version (replacement)
   */
  async UpdateDocumentVersion(ctx, documentId, newEncryptedHash, newOriginalHash, newStorageReference, newWrappedKeyReference) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    // Read existing asset
    const existingBytes = await ctx.stub.getState(documentId);
    if (!existingBytes || existingBytes.length === 0) {
      throw new Error(`Document ${documentId} not found`);
    }

    const existing = JSON.parse(existingBytes.toString());

    // Create new version
    const newVersion = existing.version + 1;
    const newAsset = {
      documentId,
      ownerId: existing.ownerId,
      documentCategory: existing.documentCategory,
      encryptedHash: newEncryptedHash || existing.encryptedHash,
      originalHash: newOriginalHash || existing.originalHash,
      storageReference: newStorageReference || existing.storageReference,
      encryptionAlgorithm: existing.encryptionAlgorithm,
      encryptionVersion: newEncryptedHash ? (existing.encryptionVersion || 1) + 1 : existing.encryptionVersion,
      wrappedKeyReference: newWrappedKeyReference || existing.wrappedKeyReference,
      status: existing.status,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
      version: newVersion,
      previousHash: existing.currentHash,
    };

    // Calculate new hash
    const newAssetJson = JSON.stringify(newAsset);
    const newHash = SHA256(newAssetJson).toString();
    newAsset.currentHash = newHash;

    // Store new version
    await ctx.stub.putState(documentId, Buffer.from(newAssetJson));

    // Emit audit event
    await this.EmitAuditEvent(ctx, 'document_update', {
      documentId,
      version: newVersion,
      actor: mspId,
    });

    return {
      success: true,
      documentId,
      newVersion,
      previousHash: existing.currentHash,
      newHash,
    };
  }

  /**
   * Transfer document ownership
   */
  async TransferOwnership(ctx, documentId, newOwnerId, transferReason) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    // Read existing asset
    const existingBytes = await ctx.stub.getState(documentId);
    if (!existingBytes || existingBytes.length === 0) {
      throw new Error(`Document ${documentId} not found`);
    }

    const existing = JSON.parse(existingBytes.toString());

    // Update ownership
    existing.ownerId = newOwnerId;
    existing.updatedAt = new Date().toISOString();
    existing.version++;
    existing.previousHash = existing.currentHash;

    // Calculate new hash
    const updatedJson = JSON.stringify(existing);
    const newHash = SHA256(updatedJson).toString();
    existing.currentHash = newHash;
    existing.status = 'transferred';

    // Store updated asset
    await ctx.stub.putState(documentId, Buffer.from(updatedJson));

    // Emit audit event
    await this.EmitAuditEvent(ctx, 'ownership_transfer', {
      documentId,
      fromOwner: existing.ownerId,
      toOwner: newOwnerId,
      reason: transferReason,
      actor: mspId,
    });

    return {
      success: true,
      documentId,
      newOwnerId,
      newVersion: existing.version,
    };
  }

  /**
   * Verify document integrity
   */
  async VerifyDocumentIntegrity(ctx, documentId) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    // Read existing asset
    const existingBytes = await ctx.stub.getState(documentId);
    if (!existingBytes || existingBytes.length === 0) {
      throw new Error(`Document ${documentId} not found`);
    }

    const existing = JSON.parse(existingBytes.toString());

    // Recalculate hash
    const currentJson = JSON.stringify(existing);
    const currentHash = SHA256(currentJson).toString();

    // Compare with stored hash
    const integrityVerified = existing.currentHash === currentHash;

    // Emit audit event
    await this.EmitAuditEvent(ctx, 'integrity_verification', {
      documentId,
      verified: integrityVerified,
      actor: mspId,
    });

    return {
      success: true,
      documentId,
      integrityVerified,
      storedHash: existing.currentHash,
      calculatedHash: currentHash,
      version: existing.version,
    };
  }

  /**
   * Register a biometric verification event
   */
  async RegisterVerificationEvent(ctx, eventId, userId, eventType, providerReference, verificationOutcome, consentRecordRef) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    const event = {
      eventId,
      userId,
      eventType,
      timestamp: new Date().toISOString(),
      providerReference,
      verificationOutcome,
      consentRecordRef,
      actor: mspId,
      previousHash: '0'.repeat(64),
    };

    const eventJson = JSON.stringify(event);
    const eventHash = SHA256(eventJson).toString();
    event.previousHash = eventHash;
    event.currentHash = eventHash;

    // Store event
    await ctx.stub.putState(eventId, Buffer.from(eventJson));

    // Emit audit event
    await this.EmitAuditEvent(ctx, 'verification_register', {
      eventId,
      eventType,
      userId,
      actor: mspId,
    });

    return {
      success: true,
      eventId,
      eventHash,
    };
  }

  /**
   * Update verification event status
   */
  async UpdateVerificationEvent(ctx, eventId, newOutcome, newProviderReference) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    // Read existing event
    const existingBytes = await ctx.stub.getState(eventId);
    if (!existingBytes || existingBytes.length === 0) {
      throw new Error(`Event ${eventId} not found`);
    }

    const existing = JSON.parse(existingBytes.toString());

    existing.verificationOutcome = newOutcome;
    if (newProviderReference) existing.providerReference = newProviderReference;
    existing.updatedAt = new Date().toISOString();
    existing.version++;
    existing.previousHash = existing.currentHash;

    // Recalculate hash
    const updatedJson = JSON.stringify(existing);
    const newHash = SHA256(updatedJson).toString();
    existing.currentHash = newHash;

    // Store updated event
    await ctx.stub.putState(eventId, Buffer.from(updatedJson));

    // Emit audit event
    await this.EmitAuditEvent(ctx, 'verification_update', {
      eventId,
      newOutcome,
      actor: mspId,
    });

    return {
      success: true,
      eventId,
      newOutcome,
      newVersion: existing.version,
    };
  }

  /**
   * Get document by ID
   */
  async GetDocument(ctx, documentId) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    const bytes = await ctx.stub.getState(documentId);
    if (!bytes || bytes.length === 0) {
      throw new Error(`Document ${documentId} not found`);
    }

    return JSON.parse(bytes.toString());
  }

  /**
   * Get verification event by ID
   */
  async GetVerificationEvent(ctx, eventId) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    const bytes = await ctx.stub.getState(eventId);
    if (!bytes || bytes.length === 0) {
      throw new Error(`Event ${eventId} not found`);
    }

    return JSON.parse(bytes.toString());
  }

  /**
   * List all documents for an owner
   */
  async ListDocumentsByOwner(ctx, ownerId) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    const allKeys = await ctx.stub.getStateIndexer().getStateByPartialCompositeKey('document', [ownerId]);
    const documents = [];

    for (const { key, value } of allKeys) {
      const doc = JSON.parse(value.toString());
      documents.push({
        documentId: doc.documentId,
        documentCategory: doc.documentCategory,
        status: doc.status,
        version: doc.version,
        createdAt: doc.createdAt,
      });
    }

    return {
      success: true,
      documents,
      count: documents.length,
    };
  }

  /**
   * List all verification events for a user
   */
  async ListVerificationEventsByUser(ctx, userId) {
    const { clientIdentity } = ctx;
    const mspId = clientIdentity.getMSPID();

    if (mspId !== 'StOrgMSP') {
      throw new Error(`Access denied: MSP ${mspId} not authorized`);
    }

    const allKeys = await ctx.stub.getStateIndexer().getStateByPartialCompositeKey('verification', [userId]);
    const events = [];

    for (const { key, value } of allKeys) {
      const event = JSON.parse(value.toString());
      events.push({
        eventId: event.eventId,
        eventType: event.eventType,
        verificationOutcome: event.verificationOutcome,
        timestamp: event.timestamp,
      });
    }

    return {
      success: true,
      events,
      count: events.length,
    };
  }

  /**
   * Get chaincode version
   */
  async GetVersion(ctx) {
    const version = await ctx.stub.getState('version');
    return version.toString();
  }

  /**
   * Helper: Get state by composite key
   */
  async GetStateByPartialCompositeKey(ctx, type, ownerId) {
    return ctx.stub.getStateIndexer().getStateByPartialCompositeKey(type, [ownerId]);
  }
}

module.exports = SecureTrustAssets;
