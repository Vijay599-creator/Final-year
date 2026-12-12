'use strict';

const { ChaincodeMockStub } = require('fabric-shim-mock');
const SecureTrustAssets = require('../index');
const { expect } = require('chai');

describe('SecureTrustAssets Chaincode', () => {
  let stub;
  let contract;

  beforeEach(async () => {
    stub = new ChaincodeMockStub('securetrust-assets', new SecureTrustAssets());
    contract = new SecureTrustAssets();
    
    // Mock client identity
    stub.mockTransactionStart('tx1');
    stub.setCreator('StOrgMSP');
    
    // Initialize ledger
    await contract.InitLedger(stub);
  });

  describe('Document Registration', () => {
    it('should register a document successfully', async () => {
      const documentId = 'doc-123';
      const ownerId = 'user-456';
      const category = 'identity_document';
      const encryptedHash = 'a'.repeat(64);
      const originalHash = 'b'.repeat(64);
      const storageRef = 'documents/user/doc.enc';
      const algorithm = 'AES-256-GCM';
      const version = '1';
      const wrappedKey = 'wrapped-key-ref';

      const result = await contract.RegisterDocument(
        stub,
        documentId,
        ownerId,
        category,
        encryptedHash,
        originalHash,
        storageRef,
        algorithm,
        version,
        wrappedKey
      );

      expect(result.success).to.be.true;
      expect(result.documentId).to.equal(documentId);
      expect(result.version).to.equal(1);
    });

    it('should reject registration from unauthorized MSP', async () => {
      stub.setCreator('UnauthorizedMSP');
      
      try {
        await contract.RegisterDocument(
          stub,
          'doc-123',
          'user-456',
          'identity_document',
          'a'.repeat(64),
          'b'.repeat(64),
          'storage/path',
          'AES-256-GCM',
          '1',
          'key-ref'
        );
        expect.fail('Should have thrown error');
      } catch (error) {
        expect(error.message).to.include('Access denied');
      }
    });
  });

  describe('Document Verification', () => {
    it('should verify document integrity', async () => {
      // Register document first
      await contract.RegisterDocument(
        stub,
        'doc-123',
        'user-456',
        'identity_document',
        'a'.repeat(64),
        'b'.repeat(64),
        'storage/path',
        'AES-256-GCM',
        '1',
        'key-ref'
      );

      // Verify integrity
      const result = await contract.VerifyDocumentIntegrity(stub, 'doc-123');
      expect(result.success).to.be.true;
      expect(result.integrityVerified).to.be.true;
    });
  });

  describe('Ownership Transfer', () => {
    it('should transfer document ownership', async () => {
      // Register document
      await contract.RegisterDocument(
        stub,
        'doc-123',
        'user-456',
        'identity_document',
        'a'.repeat(64),
        'b'.repeat(64),
        'storage/path',
        'AES-256-GCM',
        '1',
        'key-ref'
      );

      // Transfer ownership
      const result = await contract.TransferOwnership(
        stub,
        'doc-123',
        'user-789',
        'User requested transfer'
      );

      expect(result.success).to.be.true;
      expect(result.newOwnerId).to.equal('user-789');
    });
  });

  describe('Verification Events', () => {
    it('should register verification event', async () => {
      const result = await contract.RegisterVerificationEvent(
        stub,
        'event-123',
        'user-456',
        'face_liveness',
        'aws-rekognition',
        'verified',
        'consent-789'
      );

      expect(result.success).to.be.true;
      expect(result.eventId).to.equal('event-123');
    });
  });

  describe('Version Management', () => {
    it('should get chaincode version', async () => {
      const version = await contract.GetVersion(stub);
      expect(version).to.equal('1.0');
    });
  });
});
