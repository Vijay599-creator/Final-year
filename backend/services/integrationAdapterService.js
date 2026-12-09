'use strict';

const { createHash } = require('node:crypto');
const db = require('../config/db');

function adapterError(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code });
}

/**
 * List all integration adapters with their configuration status.
 * Never returns secrets — only masked config hashes and mock flags.
 */
async function listAdapters() {
  const [rows] = await db.execute(
    `SELECT id, name, provider, is_configured, is_mock, config_hash, created_at, updated_at
     FROM integration_adapters
     ORDER BY name, provider`
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    provider: row.provider,
    isConfigured: Boolean(row.is_configured),
    isMock: Boolean(row.is_mock),
    hasConfig: Boolean(row.config_hash),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/**
 * Get a specific adapter by name and provider.
 */
async function getAdapter(name, provider) {
  const [rows] = await db.execute(
    `SELECT id, name, provider, is_configured, is_mock, config_hash, created_at, updated_at
     FROM integration_adapters
     WHERE name = ? AND provider = ?`,
    [name, provider]
  );
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Check if an adapter is configured (has real credentials).
 */
async function isConfigured(name, provider) {
  const adapter = await getAdapter(name, provider);
  return Boolean(adapter && adapter.is_configured);
}

/**
 * Send an OTP via the SMS adapter.
 * In mock mode, returns success without actually sending.
 * In production mode, requires MSG91_AUTH_KEY and MSG91_TEMPLATE_ID.
 */
async function sendSmsOtp(phone, code, { provider = 'msg91' } = {}) {
  const adapter = await getAdapter('sms', provider);
  if (!adapter) {
    throw adapterError(404, 'ADAPTER_NOT_FOUND', 'SMS adapter not found.');
  }

  if (adapter.is_mock || !adapter.is_configured) {
    // Mock/dev mode: log but do not actually send
    console.log(`[MOCK SMS] OTP for ${phone}: ${code} (provider: ${provider})`);
    return { sent: true, mock: true, provider, messageId: 'mock-' + Date.now() };
  }

  // Production mode: use the configured provider
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_TEMPLATE_ID;
  if (!authKey || !templateId) {
    throw adapterError(503, 'SMS_UNAVAILABLE', 'SMS delivery is not configured.');
  }

  try {
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', templateId);
    url.searchParams.set('mobile', '91' + phone);
    url.searchParams.set('otp', code);

    const response = await fetch(url, {
      method: 'POST',
      headers: { authkey: authKey, 'Content-Type': 'application/json' },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      throw adapterError(502, 'SMS_PROVIDER_ERROR', 'SMS provider rejected the request.');
    }

    const payload = await response.json().catch(() => null);
    if (!payload || payload.type !== 'success') {
      throw adapterError(502, 'SMS_PROVIDER_ERROR', 'SMS provider returned an invalid response.');
    }

    return { sent: true, mock: false, provider, messageId: payload.messageId || null };
  } catch (err) {
    if (err.statusCode) throw err;
    throw adapterError(503, 'SMS_PROVIDER_UNREACHABLE', 'SMS provider is unreachable.');
  }
}

/**
 * Send an email via the email adapter.
 * In mock mode, returns success without actually sending.
 */
async function sendEmail(to, subject, body, { provider = 'smtp' } = {}) {
  const adapter = await getAdapter('email', provider);
  if (!adapter) {
    throw adapterError(404, 'ADAPTER_NOT_FOUND', 'Email adapter not found.');
  }

  if (adapter.is_mock || !adapter.is_configured) {
    console.log(`[MOCK EMAIL] To: ${to}, Subject: ${subject}`);
    return { sent: true, mock: true, provider, messageId: 'mock-' + Date.now() };
  }

  throw adapterError(503, 'EMAIL_UNAVAILABLE', 'Email delivery is not configured.');
}

/**
 * Verify Aadhaar/e-KYC via the Aadhaar adapter.
 * In mock mode, simulates verification.
 */
async function verifyAadhaar(aadhaarNumber, { provider = 'uidai' } = {}) {
  const adapter = await getAdapter('aadhaar', provider);
  if (!adapter) {
    throw adapterError(404, 'ADAPTER_NOT_FOUND', 'Aadhaar adapter not found.');
  }

  if (adapter.is_mock || !adapter.is_configured) {
    // Mock/dev mode: accept any 12-digit number as "verified"
    return { verified: true, mock: true, provider, referenceId: 'mock-aadhaar-' + Date.now() };
  }

  throw adapterError(503, 'AADHAAR_UNAVAILABLE', 'Aadhaar e-KYC is not configured.');
}

/**
 * Call a government API adapter.
 * In mock mode, returns simulated data.
 */
async function callGovernmentApi(endpoint, params = {}, { provider = 'nhapi' } = {}) {
  const adapter = await getAdapter('government_api', provider);
  if (!adapter) {
    throw adapterError(404, 'ADAPTER_NOT_FOUND', 'Government API adapter not found.');
  }

  if (adapter.is_mock || !adapter.is_configured) {
    return { mock: true, provider, endpoint, data: { status: 'simulated', timestamp: new Date().toISOString() } };
  }

  throw adapterError(503, 'GOVERNMENT_API_UNAVAILABLE', 'Government API is not configured.');
}

/**
 * Anchor an event to the blockchain adapter.
 * In mock mode, returns a simulated transaction hash.
 */
async function anchorToBlockchain(eventData, { provider = 'mock' } = {}) {
  const adapter = await getAdapter('blockchain', provider);
  if (!adapter) {
    throw adapterError(404, 'ADAPTER_NOT_FOUND', 'Blockchain adapter not found.');
  }

  if (adapter.is_mock || !adapter.is_configured) {
    const txHash = createHash('sha256').update(JSON.stringify(eventData) + Date.now()).digest('hex');
    return { anchored: true, mock: true, provider, transactionHash: '0x' + txHash };
  }

  throw adapterError(503, 'BLOCKCHAIN_UNAVAILABLE', 'Blockchain anchoring is not configured.');
}

module.exports = {
  listAdapters,
  getAdapter,
  isConfigured,
  sendSmsOtp,
  sendEmail,
  verifyAadhaar,
  callGovernmentApi,
  anchorToBlockchain,
  adapterError,
};