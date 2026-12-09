'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

describe('Integration Adapter Service', () => {
  test('adapterError creates proper error objects', () => {
    const { adapterError } = require('../services/integrationAdapterService');
    const err = adapterError(404, 'ADAPTER_NOT_FOUND', 'Adapter not found');
    assert.equal(err.statusCode, 404);
    assert.equal(err.code, 'ADAPTER_NOT_FOUND');
    assert.equal(err.message, 'Adapter not found');
  });

  test('service exports all expected functions', () => {
    const service = require('../services/integrationAdapterService');
    assert.equal(typeof service.listAdapters, 'function');
    assert.equal(typeof service.getAdapter, 'function');
    assert.equal(typeof service.isConfigured, 'function');
    assert.equal(typeof service.sendSmsOtp, 'function');
    assert.equal(typeof service.sendEmail, 'function');
    assert.equal(typeof service.verifyAadhaar, 'function');
    assert.equal(typeof service.callGovernmentApi, 'function');
    assert.equal(typeof service.anchorToBlockchain, 'function');
  });
});

describe('Integration Adapter Controller', () => {
  test('controller exports all expected functions', () => {
    const controller = require('../controllers/integrationAdapterController');
    assert.equal(typeof controller.listAdapters, 'function');
    assert.equal(typeof controller.sendSmsOtp, 'function');
    assert.equal(typeof controller.sendEmail, 'function');
    assert.equal(typeof controller.callGovernmentApi, 'function');
    assert.equal(typeof controller.anchorToBlockchain, 'function');
  });
});