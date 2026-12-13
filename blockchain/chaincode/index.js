'use strict';

const { Contract } = require('fabric-contract-api');
const crypto = require('node:crypto');

/**
 * SecureTrust Assets Chaincode (Hyperledger Fabric 2.5, contract API)
 *
 * Stores ONLY hashes, references, and audit metadata on-chain. Encrypted
 * document contents live off-chain in private storage; wrapped keys are
 * KMS references, never plaintext keys. No raw documents, private keys,
 * face images, templates, or embeddings are ever written to the ledger.
 *
 * State layout (composite keys):
 *   document~<documentId>            -> document asset JSON
 *   owner~<ownerId>~<documentId>     -> empty marker (owner index)
 *   verification~<eventId>           -> verification event JSON
 *   user~<userId>~<eventId>          -> empty marker (user index)
 *   audit~<seq>                      -> audit event JSON (hash-chained)
 *   meta~version                     -> chaincode version string
 */

const AUTHORIZED_MSP = 'StOrgMSP';
const CHAINCODE_VERSION = '1.0';

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function proposalTimestamp(ctx) {
  const timestamp = ctx.stub.getTxTimestamp();
  return new Date(Number(timestamp.seconds) * 1000 + Math.floor(Number(timestamp.nanos || 0) / 1e6)).toISOString();
}

function requireAuthorized(ctx) {
  const mspId = ctx.clientIdentity.getMSPID();
  if (mspId !== AUTHORIZED_MSP) {
    throw new Error(`Access denied: MSP ${mspId} not authorized`);
  }
  return mspId;
}

async function readJson(ctx, key) {
  const bytes = await ctx.stub.getState(key);
  if (!bytes || bytes.length === 0) return null;
  return JSON.parse(bytes.toString());
}

async function writeJson(ctx, key, value) {
  await ctx.stub.putState(key, Buffer.from(JSON.stringify(value)));
}

/**
 * Append a hash-chained audit event. The chain head lives at audit~head;
 * each event embeds the previous event's hash so tampering is detectable.
 */
async function emitAuditEvent(ctx, eventType, details) {
  const headBytes = await ctx.stub.getState('audit~head');
  const previousHash = headBytes && headBytes.length ? headBytes.toString() : '0'.repeat(64);
  const seqBytes = await ctx.stub.getState('audit~seq');
  const seq = seqBytes && seqBytes.length ? parseInt(seqBytes.toString(), 10) + 1 : 1;

  const event = {
    seq,
    eventType,
    timestamp: proposalTimestamp(ctx),
    previousHash,
    details,
  };
  event.hash = sha256(JSON.stringify(event));

  await writeJson(ctx, `audit~${String(seq).padStart(10, '0')}`, event);
  await ctx.stub.putState('audit~head', Buffer.from(event.hash));
  await ctx.stub.putState('audit~seq', Buffer.from(String(seq)));
  await ctx.stub.setEvent(eventType, Buffer.from(JSON.stringify({ seq, hash: event.hash })));
  return event;
}

class SecureTrustAssets extends Contract {

  async InitLedger(ctx) {
    requireAuthorized(ctx);
    const existing = await ctx.stub.getState('meta~version');
    if (existing && existing.length) return CHAINCODE_VERSION;
    await ctx.stub.putState('meta~version', Buffer.from(CHAINCODE_VERSION));
    await emitAuditEvent(ctx, 'system_init', { details: 'SecureTrust Assets chaincode initialized' });
    return CHAINCODE_VERSION;
  }

  async RegisterDocument(ctx, documentId, ownerId, documentCategory, encryptedHash, originalHash, storageReference, encryptionAlgorithm, encryptionVersion, wrappedKeyReference) {
    const mspId = requireAuthorized(ctx);
    const key = `document~${documentId}`;
    if (await readJson(ctx, key)) throw new Error(`Document ${documentId} already exists`);

    const asset = {
      documentId,
      ownerId,
      documentCategory,
      encryptedHash,
      originalHash,
      storageReference,
      encryptionAlgorithm,
      encryptionVersion: parseInt(encryptionVersion, 10) || 1,
      wrappedKeyReference,
      status: 'active',
      createdAt: proposalTimestamp(ctx),
      updatedAt: proposalTimestamp(ctx),
      version: 1,
      previousHash: '0'.repeat(64),
    };
    asset.currentHash = sha256(JSON.stringify(asset));

    await writeJson(ctx, key, asset);
    const ownerIndex = ctx.stub.createCompositeKey('owner', [ownerId, documentId]);
    await ctx.stub.putState(ownerIndex, Buffer.from('\u0000'));

    await emitAuditEvent(ctx, 'document_register', { documentId, ownerId, documentCategory, actor: mspId });

    return JSON.stringify({ success: true, documentId, assetHash: asset.currentHash, version: 1 });
  }

  async UpdateDocumentVersion(ctx, documentId, newEncryptedHash, newOriginalHash, newStorageReference, newWrappedKeyReference) {
    const mspId = requireAuthorized(ctx);
    const key = `document~${documentId}`;
    const existing = await readJson(ctx, key);
    if (!existing) throw new Error(`Document ${documentId} not found`);

    const updated = {
      ...Object.fromEntries(Object.entries(existing).filter(([field]) => field !== 'currentHash')),
      encryptedHash: newEncryptedHash || existing.encryptedHash,
      originalHash: newOriginalHash || existing.originalHash,
      storageReference: newStorageReference || existing.storageReference,
      encryptionVersion: newEncryptedHash ? (existing.encryptionVersion || 1) + 1 : existing.encryptionVersion,
      wrappedKeyReference: newWrappedKeyReference || existing.wrappedKeyReference,
      updatedAt: proposalTimestamp(ctx),
      version: existing.version + 1,
      previousHash: existing.currentHash,
    };
    updated.currentHash = sha256(JSON.stringify(updated));

    await writeJson(ctx, key, updated);
    await emitAuditEvent(ctx, 'document_update', { documentId, version: updated.version, actor: mspId });

    return JSON.stringify({
      success: true,
      documentId,
      newVersion: updated.version,
      previousHash: existing.currentHash,
      newHash: updated.currentHash,
    });
  }

  async TransferOwnership(ctx, documentId, newOwnerId, transferReason) {
    const mspId = requireAuthorized(ctx);
    const key = `document~${documentId}`;
    const existing = await readJson(ctx, key);
    if (!existing) throw new Error(`Document ${documentId} not found`);

    const previousOwner = existing.ownerId;
    const updated = {
      ...Object.fromEntries(Object.entries(existing).filter(([field]) => field !== 'currentHash')),
      ownerId: newOwnerId,
      updatedAt: proposalTimestamp(ctx),
      version: existing.version + 1,
      previousHash: existing.currentHash,
      status: 'transferred',
    };
    updated.currentHash = sha256(JSON.stringify(updated));

    await writeJson(ctx, key, updated);
    await ctx.stub.deleteState(ctx.stub.createCompositeKey('owner', [previousOwner, documentId]));
    await ctx.stub.putState(ctx.stub.createCompositeKey('owner', [newOwnerId, documentId]), Buffer.from('\u0000'));

    await emitAuditEvent(ctx, 'ownership_transfer', { documentId, fromOwner: previousOwner, toOwner: newOwnerId, reason: transferReason || '', actor: mspId });

    return JSON.stringify({ success: true, documentId, newOwnerId, newVersion: updated.version });
  }

  async VerifyDocumentIntegrity(ctx, documentId) {
    const mspId = requireAuthorized(ctx);
    const existing = await readJson(ctx, `document~${documentId}`);
    if (!existing) throw new Error(`Document ${documentId} not found`);

    const { currentHash, ...rest } = existing;
    const calculatedHash = sha256(JSON.stringify(rest));
    const integrityVerified = currentHash === calculatedHash;

    await emitAuditEvent(ctx, 'integrity_verification', { documentId, verified: integrityVerified, actor: mspId });

    return JSON.stringify({
      success: true,
      documentId,
      integrityVerified,
      storedHash: currentHash,
      calculatedHash,
      version: existing.version,
    });
  }

  async RegisterVerificationEvent(ctx, eventId, userId, eventType, providerReference, verificationOutcome, consentRecordRef) {
    const mspId = requireAuthorized(ctx);
    const key = `verification~${eventId}`;
    if (await readJson(ctx, key)) throw new Error(`Verification event ${eventId} already exists`);

    const event = {
      eventId,
      userId,
      eventType,
      timestamp: proposalTimestamp(ctx),
      providerReference,
      verificationOutcome,
      consentRecordRef,
      actor: mspId,
      version: 1,
      previousHash: '0'.repeat(64),
    };
    event.currentHash = sha256(JSON.stringify(event));

    await writeJson(ctx, key, event);
    await ctx.stub.putState(ctx.stub.createCompositeKey('user', [userId, eventId]), Buffer.from('\u0000'));

    await emitAuditEvent(ctx, 'verification_register', { eventId, eventType, userId, actor: mspId });

    return JSON.stringify({ success: true, eventId, eventHash: event.currentHash });
  }

  async UpdateVerificationEvent(ctx, eventId, newOutcome, newProviderReference) {
    const mspId = requireAuthorized(ctx);
    const key = `verification~${eventId}`;
    const existing = await readJson(ctx, key);
    if (!existing) throw new Error(`Event ${eventId} not found`);

    const updated = {
      ...Object.fromEntries(Object.entries(existing).filter(([field]) => field !== 'currentHash')),
      verificationOutcome: newOutcome,
      providerReference: newProviderReference || existing.providerReference,
      updatedAt: proposalTimestamp(ctx),
      version: (existing.version || 1) + 1,
      previousHash: existing.currentHash,
    };
    updated.currentHash = sha256(JSON.stringify(updated));

    await writeJson(ctx, key, updated);
    await emitAuditEvent(ctx, 'verification_update', { eventId, newOutcome, actor: mspId });

    return JSON.stringify({ success: true, eventId, newOutcome, newVersion: updated.version });
  }

  async GetDocument(ctx, documentId) {
    requireAuthorized(ctx);
    const doc = await readJson(ctx, `document~${documentId}`);
    if (!doc) throw new Error(`Document ${documentId} not found`);
    return JSON.stringify(doc);
  }

  async GetVerificationEvent(ctx, eventId) {
    requireAuthorized(ctx);
    const event = await readJson(ctx, `verification~${eventId}`);
    if (!event) throw new Error(`Event ${eventId} not found`);
    return JSON.stringify(event);
  }

  async ListDocumentsByOwner(ctx, ownerId) {
    requireAuthorized(ctx);
    const iterator = await ctx.stub.getStateByPartialCompositeKey('owner', [ownerId]);
    const documents = [];
    try {
      for (;;) {
        const { done, value } = await iterator.next();
        if (done) break;
        const doc = await readJson(ctx, `document~${value.key.split('\u0000')[2]}`);
        if (doc) {
          documents.push({
            documentId: doc.documentId,
            documentCategory: doc.documentCategory,
            status: doc.status,
            version: doc.version,
            createdAt: doc.createdAt,
          });
        }
      }
    } finally {
      await iterator.close();
    }
    return JSON.stringify({ success: true, documents, count: documents.length });
  }

  async ListVerificationEventsByUser(ctx, userId) {
    requireAuthorized(ctx);
    const iterator = await ctx.stub.getStateByPartialCompositeKey('user', [userId]);
    const events = [];
    try {
      for (;;) {
        const { done, value } = await iterator.next();
        if (done) break;
        const event = await readJson(ctx, `verification~${value.key.split('\u0000')[2]}`);
        if (event) {
          events.push({
            eventId: event.eventId,
            eventType: event.eventType,
            verificationOutcome: event.verificationOutcome,
            timestamp: event.timestamp,
          });
        }
      }
    } finally {
      await iterator.close();
    }
    return JSON.stringify({ success: true, events, count: events.length });
  }

  async GetVersion(ctx) {
    const version = await ctx.stub.getState('meta~version');
    return version && version.length ? version.toString() : CHAINCODE_VERSION;
  }
}

module.exports = SecureTrustAssets;
module.exports.SecureTrustAssets = SecureTrustAssets;
