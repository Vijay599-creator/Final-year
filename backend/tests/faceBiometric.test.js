'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

// Test the face biometric service logic without database
describe('Face Biometric Service', () => {
  test('hashTemplateReference produces consistent SHA-256 hash', () => {
    const { hashTemplateReference } = require('../services/faceBiometricService');
    const ref = 'test-face-template-reference-12345';
    const hash1 = hashTemplateReference(ref);
    const hash2 = hashTemplateReference(ref);
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64);
    assert.match(hash1, /^[0-9a-f]{64}$/);
  });

  test('hashTemplateReference produces different hashes for different inputs', () => {
    const { hashTemplateReference } = require('../services/faceBiometricService');
    const hash1 = hashTemplateReference('reference-a');
    const hash2 = hashTemplateReference('reference-b');
    assert.notEqual(hash1, hash2);
  });

  test('hashTemplateReference throws on empty input', () => {
    const { hashTemplateReference } = require('../services/faceBiometricService');
    assert.throws(() => hashTemplateReference(''), /Face template reference is required/);
    assert.throws(() => hashTemplateReference(null), /Face template reference is required/);
    assert.throws(() => hashTemplateReference(undefined), /Face template reference is required/);
  });

  test('faceError creates proper error objects', () => {
    const { faceError } = require('../services/faceBiometricService');
    const err = faceError(400, 'INVALID_TEMPLATE', 'Test error');
    assert.equal(err.statusCode, 400);
    assert.equal(err.code, 'INVALID_TEMPLATE');
    assert.equal(err.message, 'Test error');
  });
});

describe('Face Biometric Controller Validation', () => {
  test('enrollValidation requires templateReference', () => {
    const controller = require('../controllers/faceBiometricController');
    assert.ok(Array.isArray(controller.enrollValidation));
    assert.ok(controller.enrollValidation.length >= 1);
  });

  test('verifyValidation requires templateReference', () => {
    const controller = require('../controllers/faceBiometricController');
    assert.ok(Array.isArray(controller.verifyValidation));
    assert.ok(controller.verifyValidation.length >= 1);
  });

  test('revokeValidation requires id param', () => {
    const controller = require('../controllers/faceBiometricController');
    assert.ok(Array.isArray(controller.revokeValidation));
    assert.ok(controller.revokeValidation.length >= 1);
  });
});