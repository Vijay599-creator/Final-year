/**
 * PM-JAY Secure Platform — WebAuthn / FIDO2 Configuration
 *
 * RP ID must match the effective domain of the frontend.
 * For localhost dev: 'localhost'
 * For production: 'pmjay.gov.in' (or the actual domain)
 *
 * Origins must be exact matches including protocol and port.
 */
'use strict';

require('dotenv').config();
const rpID    = process.env.WEBAUTHN_RP_ID   || 'localhost';
const rpName  = process.env.WEBAUTHN_RP_NAME || 'PM-JAY Ayushman Bharat Platform';

// Parse comma-separated origins from env
const expectedOrigins = (process.env.WEBAUTHN_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter((origin) => {
    try {
      const url = new URL(origin);
      const secure = url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost');
      const relyingParty = url.hostname === rpID || url.hostname.endsWith('.' + rpID);
      return origin === url.origin && secure && relyingParty;
    } catch {
      return false;
    }
  });

module.exports = {
  rpID,
  rpName,
  expectedOrigins,
  // Challenge TTL in milliseconds (2 minutes)
  challengeTTL: 2 * 60 * 1000,
  // Require signed verification by the device, such as a biometric or PIN.
  userVerification: 'required',
  // Attestation format
  // 'none' is correct for login use cases — we do not need attestation metadata
  attestationType: 'none',
  // Authenticator selection for registration
  authenticatorSelection: {
    // 'platform' = built-in (Face ID, Windows Hello, Android biometric)
    // 'cross-platform' = security key (YubiKey, etc.)
    // Omit to allow both (recommended for maximum compatibility)
    residentKey: 'required',      // The sign-in screen discovers credentials on the device.
    userVerification: 'required',
  },
};
