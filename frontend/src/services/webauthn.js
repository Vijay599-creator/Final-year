import {
  startRegistration,
  startAuthentication,
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
} from '@simplewebauthn/browser';
import api from './api';
import { toHex } from './protectedFile';

/**
 * Check if the current browser environment supports FIDO2 / WebAuthn
 */
export function isWebAuthnSupported() {
  return browserSupportsWebAuthn();
}

/**
 * Check if browser supports WebAuthn Conditional UI (Autofill)
 */
export async function isAutofillSupported() {
  return await browserSupportsWebAuthnAutofill();
}

/**
 * Execute Passkey Authentication Flow (Login)
 * 1. Fetch random challenge from server
 * 2. Invoke browser WebAuthn API (biometrics / PIN / key)
 * 3. Send signed assertion to server for cryptographic verification
 * 4. Receive established session
 */
export async function authenticateWithPasskey(userId = null, accountType) {
  if (!window.isSecureContext) {
    throw new Error('Open the SecureTrust HTTPS address to use your passkey.');
  }
  if (!isWebAuthnSupported()) {
    throw new Error('Passkey authentication is not supported by your browser or device.');
  }

  // 1. Get challenge from server
  const optRes = await api.post('/webauthn/authenticate/options', { userId });
  const { options, sessionKey } = optRes.data;

  // 2. Prompt browser authenticator (Fingerprint/Face/PIN/Security Key)
  let asseResp;
  try {
    asseResp = await startAuthentication(options);
  } catch (err) {
    if (err.name === 'NotAllowedError' || err.message?.includes('cancelled')) {
      throw new Error('No passkey was used. Choose a passkey saved for this address or sign in with your password.');
    }
    if (err.name === 'SecurityError') {
      throw new Error('This address cannot use the configured passkey. Open SecureTrust at its configured HTTPS address.');
    }
    throw new Error('Unable to complete passkey verification. Try signing in with your password.');
  }

  // 3. Send response to server for cryptographic verification
  const verifyRes = await api.post('/webauthn/authenticate/verify', {
    sessionKey,
    credential: asseResp,
    accountType,
  });

  return verifyRes.data;
}

/**
 * Execute Passkey Registration Flow (Add Passkey in Security Settings)
 * Must be called when user is already authenticated with existing methods.
 */
export async function registerPasskey(credentialName = 'My Device Passkey', password) {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkey registration is not supported on this device.');
  }

  // 1. Get registration options & challenge
  const optRes = await api.post('/webauthn/register/options');
  const { options, sessionKey } = optRes.data;

  // 2. Invoke authenticator to generate key pair
  let attResp;
  try {
    attResp = await startRegistration(options);
  } catch (err) {
    if (err.name === 'NotAllowedError' || err.message?.includes('cancelled')) {
      throw new Error('Passkey registration was cancelled.');
    }
    throw new Error(err.message || 'Passkey creation failed.');
  }

  // 3. Send public key attestation to server for storage
  const verifyRes = await api.post('/webauthn/register/verify', {
    sessionKey,
    credential: attResp,
    credentialName,
    password,
  });

  return verifyRes.data;
}

export async function enrollRecoveryWithPasskey(commitment, protectedFile) {
  if (!isWebAuthnSupported()) {
    throw new Error('Recovery enrollment requires a WebAuthn-capable browser and registered passkey.');
  }
  const protectedDigest = protectedFile && toHex(new Uint8Array(await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(protectedFile)
  )));
  const { data: { options, sessionKey } } = await api.post('/recovery/enroll/options', { commitment, protectedDigest });
  let credential;
  try {
    credential = await startAuthentication(options);
  } catch {
    throw new Error('Passkey verification did not complete. Try again with your registered passkey.');
  }
  const { data } = await api.post('/recovery/enroll', { commitment, sessionKey, credential, protectedFile });
  return data;
}

/**
 * Fetch all registered passkeys for current user
 */
export async function getRegisteredPasskeys() {
  const res = await api.get('/webauthn/credentials');
  return res.data.credentials;
}

/**
 * Revoke a passkey
 */
export async function revokePasskey(credentialId) {
  const res = await api.delete(`/webauthn/credentials/${credentialId}`);
  return res.data;
}

/**
 * Rename a passkey
 */
export async function renamePasskey(credentialId, newName) {
  const res = await api.patch(`/webauthn/credentials/${credentialId}`, { name: newName });
  return res.data;
}
