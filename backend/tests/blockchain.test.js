'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const kmsService = require('../services/kmsService');

test('KMS service initializes in local mode', async () => {
  const info = kmsService.getProviderInfo();
  assert.strictEqual(info.provider, 'local');
  assert.strictEqual(info.algorithm, 'AES-256-GCM-LOCAL');
});

test('KMS encrypts and decrypts document correctly', async () => {
  const documentBuffer = Buffer.from('Test document content for encryption');
  const documentId = 'test-doc-123';
  const ownerId = 'test-user-456';

  // Encrypt
  const encryptionResult = await kmsService.encryptDocument(
    documentBuffer,
    documentId,
    ownerId
  );

  assert.ok(encryptionResult.encryptedData);
  assert.ok(encryptionResult.wrappedKey);
  assert.strictEqual(encryptionResult.algorithm, 'AES-256-GCM-LOCAL');
  assert.strictEqual(encryptionResult.encryptionVersion, 1);

  // Decrypt
  const decrypted = await kmsService.decryptDocument(
    encryptionResult.encryptedData,
    {
      wrappedKey: encryptionResult.wrappedKey,
      keyId: encryptionResult.keyId,
      algorithm: encryptionResult.algorithm,
    },
    documentId,
    ownerId
  );

  assert.deepStrictEqual(decrypted, documentBuffer);
});

test('KMS generates unique DEKs for each document', async () => {
  const doc1 = Buffer.from('Document 1');
  const doc2 = Buffer.from('Document 2');

  const enc1 = await kmsService.encryptDocument(doc1, 'doc1', 'user1');
  const enc2 = await kmsService.encryptDocument(doc2, 'doc2', 'user1');

  // Wrapped keys should be different (different DEKs)
  assert.notStrictEqual(enc1.wrappedKey, enc2.wrappedKey);
  
  // Encrypted data should be different
  assert.notDeepStrictEqual(enc1.encryptedData, enc2.encryptedData);
});

test('KMS decryption fails with wrong associated data', async () => {
  const documentBuffer = Buffer.from('Secret document');
  const documentId = 'doc-123';
  const ownerId = 'user-456';

  const encryptionResult = await kmsService.encryptDocument(
    documentBuffer,
    documentId,
    ownerId
  );

  // Try decrypt with wrong owner
  await assert.rejects(
    async () => {
      await kmsService.decryptDocument(
        encryptionResult.encryptedData,
        {
          wrappedKey: encryptionResult.wrappedKey,
          keyId: encryptionResult.keyId,
          algorithm: encryptionResult.algorithm,
        },
        documentId,
        'wrong-user'
      );
    },
    /unable to authenticate data|decrypt/i
  );
});

test('Fabric Gateway service is available (mock check)', async () => {
  const fabricGateway = require('../services/fabricGatewayService');
  
  // In test environment without Fabric network, isAvailable should return false
  // but not throw
  const available = await fabricGateway.isAvailable();
  assert.strictEqual(typeof available, 'boolean');
});
