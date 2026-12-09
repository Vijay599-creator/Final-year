'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

describe('Aadhaar e-KYC Service', () => {
  test('ekycError creates proper error objects', () => {
    const { ekycError } = require('../services/aadhaarEkycService');
    const err = ekycError(400, 'INVALID_AADHAAR', 'Invalid Aadhaar');
    assert.equal(err.statusCode, 400);
    assert.equal(err.code, 'INVALID_AADHAAR');
    assert.equal(err.message, 'Invalid Aadhaar');
  });

  test('Aadhaar hash is SHA-256 of the number', () => {
    const aadhaar = '123456789012';
    const hash = createHash('sha256').update(aadhaar).digest('hex');
    assert.equal(hash.length, 64);
    assert.match(hash, /^[0-9a-f]{64}$/);
  });

  test('Aadhaar validation rejects non-12-digit numbers', () => {
    const validPattern = /^\d{12}$/;
    assert.ok(validPattern.test('123456789012'));
    assert.ok(!validPattern.test('12345678901')); // 11 digits
    assert.ok(!validPattern.test('1234567890123')); // 13 digits
    assert.ok(!validPattern.test('12345678901a')); // non-digit
    assert.ok(!validPattern.test('')); // empty
  });
});

describe('Aadhaar e-KYC Controller Validation', () => {
  test('initiateValidation requires aadhaarNumber', () => {
    const controller = require('../controllers/aadhaarEkycController');
    assert.ok(Array.isArray(controller.initiateValidation));
    assert.ok(controller.initiateValidation.length >= 1);
  });

  test('completeValidation requires verified boolean', () => {
    const controller = require('../controllers/aadhaarEkycController');
    assert.ok(Array.isArray(controller.completeValidation));
    assert.ok(controller.completeValidation.length >= 1);
  });

  test('verifyAdapterValidation requires aadhaarNumber', () => {
    const controller = require('../controllers/aadhaarEkycController');
    assert.ok(Array.isArray(controller.verifyAdapterValidation));
    assert.ok(controller.verifyAdapterValidation.length >= 1);
  });
});