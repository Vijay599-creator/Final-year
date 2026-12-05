'use strict';

function signingKey() {
  const secret = process.env.QR_HMAC_SECRET;
  if (
    !secret || ![64, 128].includes(secret.length) || !/^[0-9a-f]+$/i.test(secret) ||
    secret === process.env.JWT_ACCESS_SECRET || secret === process.env.JWT_REFRESH_SECRET
  ) {
    throw Object.assign(new Error('QR_HMAC_SECRET must be a dedicated 32- or 64-byte hexadecimal key.'), {
      statusCode: 503,
      code: 'QR_UNAVAILABLE',
    });
  }
  return Buffer.from(secret, 'hex');
}

function validateSigningConfiguration() {
  signingKey();
  const accessSecret = process.env.JWT_ACCESS_SECRET;
  if (!accessSecret || accessSecret.trim().length < 32 || /^REPLACE_WITH_/i.test(accessSecret)) {
    throw new Error('JWT_ACCESS_SECRET must be configured with a separate strong signing key.');
  }
}

module.exports = { signingKey, validateSigningConfiguration };
