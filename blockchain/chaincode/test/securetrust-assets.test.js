'use strict';

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

// Minimal in-memory stub implementing the subset of the Fabric shim API the
// contract uses. This keeps the test dependency-free (no fabric-shim-mock).
class MemoryStub {
  constructor() {
    this.state = new Map();
    this.events = [];
    this.creatorMsp = 'StOrgMSP';
  }

  async getState(key) {
    return this.state.get(key) || Buffer.alloc(0);
  }

  async putState(key, value) {
    this.state.set(key, Buffer.from(value));
  }

  async deleteState(key) {
    this.state.delete(key);
  }

  createCompositeKey(objectType, attributes) {
    return [objectType, ...attributes].join('\u0000') + '\u0000';
  }

  async getStateByPartialCompositeKey(objectType, attributes) {
    const prefix = [objectType, ...attributes].join('\u0000');
    const entries = [...this.state.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ key, value }));
    let index = 0;
    return {
      async next() {
        if (index >= entries.length) return { done: true, value: undefined };
        return { done: false, value: entries[index++] };
      },
      async close() {},
    };
  }

  async setEvent(name, payload) {
    this.events.push({ name, payload: payload.toString() });
  }

  getTxTimestamp() {
    return { seconds: 1765584000, nanos: 0 };
  }
}

function makeContext(stub) {
  return {
    stub,
    clientIdentity: { getMSPID: () => stub.creatorMsp },
  };
}

const SecureTrustAssets = require('../index');

describe('SecureTrustAssets chaincode', () => {
  let stub;
  let contract;
  let ctx;

  beforeEach(async () => {
    stub = new MemoryStub();
    contract = new SecureTrustAssets();
    ctx = makeContext(stub);
    await contract.InitLedger(ctx);
  });

  test('registers a document and verifies its integrity', async () => {
    const result = JSON.parse(await contract.RegisterDocument(
      ctx, 'doc-123', 'user-456', 'identity_document',
      'a'.repeat(64), 'b'.repeat(64), 'user-456/doc-123.enc',
      'AES-256-GCM-LOCAL', '1', 'wrapped-key-ref'
    ));
    assert.equal(result.success, true);
    assert.equal(result.documentId, 'doc-123');
    assert.equal(result.version, 1);

    const verify = JSON.parse(await contract.VerifyDocumentIntegrity(ctx, 'doc-123'));
    assert.equal(verify.integrityVerified, true);
    assert.equal(verify.storedHash, verify.calculatedHash);
  });

  test('rejects registration from an unauthorized MSP', async () => {
    stub.creatorMsp = 'UnauthorizedMSP';
    await assert.rejects(
      contract.RegisterDocument(
        ctx, 'doc-123', 'user-456', 'identity_document',
        'a'.repeat(64), 'b'.repeat(64), 'storage/path',
        'AES-256-GCM', '1', 'key-ref'
      ),
      /Access denied/
    );
  });

  test('rejects duplicate document registration', async () => {
    const args = ['doc-123', 'user-456', 'identity_document', 'a'.repeat(64), 'b'.repeat(64), 'p', 'AES-256-GCM', '1', 'k'];
    await contract.RegisterDocument(ctx, ...args);
    await assert.rejects(contract.RegisterDocument(ctx, ...args), /already exists/);
  });

  test('transfers ownership and updates the owner index', async () => {
    await contract.RegisterDocument(
      ctx, 'doc-123', 'user-456', 'identity_document',
      'a'.repeat(64), 'b'.repeat(64), 'p', 'AES-256-GCM', '1', 'k'
    );
    const result = JSON.parse(await contract.TransferOwnership(ctx, 'doc-123', 'user-789', 'requested'));
    assert.equal(result.newOwnerId, 'user-789');

    const doc = JSON.parse(await contract.GetDocument(ctx, 'doc-123'));
    assert.equal(doc.ownerId, 'user-789');
    assert.equal(doc.status, 'transferred');

    const mine = JSON.parse(await contract.ListDocumentsByOwner(ctx, 'user-789'));
    assert.equal(mine.count, 1);
    const theirs = JSON.parse(await contract.ListDocumentsByOwner(ctx, 'user-456'));
    assert.equal(theirs.count, 0);
  });

  test('registers and updates verification events', async () => {
    const result = JSON.parse(await contract.RegisterVerificationEvent(
      ctx, 'event-123', 'user-456', 'face_liveness', 'provider-ref', 'verified', 'consent-789'
    ));
    assert.equal(result.success, true);

    const updated = JSON.parse(await contract.UpdateVerificationEvent(ctx, 'event-123', 'manual_review_required', ''));
    assert.equal(updated.newOutcome, 'manual_review_required');

    const list = JSON.parse(await contract.ListVerificationEventsByUser(ctx, 'user-456'));
    assert.equal(list.count, 1);
    assert.equal(list.events[0].verificationOutcome, 'manual_review_required');
  });

  test('reports chaincode version', async () => {
    assert.equal(await contract.GetVersion(ctx), '1.0');
  });

  test('document versions retain a verifiable current hash', async () => {
    await contract.RegisterDocument(
      ctx, 'doc-versioned', 'user-456', 'identity_document',
      'a'.repeat(64), 'b'.repeat(64), 'p', 'AES-256-GCM', '1', 'k'
    );
    await contract.UpdateDocumentVersion(ctx, 'doc-versioned', 'c'.repeat(64), 'd'.repeat(64), 'p2', 'k2');
    const verified = JSON.parse(await contract.VerifyDocumentIntegrity(ctx, 'doc-versioned'));
    assert.equal(verified.integrityVerified, true);
    assert.equal(verified.version, 2);
  });

  test('audit events form a hash chain', async () => {
    await contract.RegisterDocument(
      ctx, 'doc-123', 'user-456', 'identity_document',
      'a'.repeat(64), 'b'.repeat(64), 'p', 'AES-256-GCM', '1', 'k'
    );
    const head = (await stub.getState('audit~head')).toString();
    assert.match(head, /^[a-f0-9]{64}$/);
    const first = JSON.parse((await stub.getState('audit~0000000001')).toString());
    const second = JSON.parse((await stub.getState('audit~0000000002')).toString());
    assert.equal(second.previousHash, first.hash);
  });
});
