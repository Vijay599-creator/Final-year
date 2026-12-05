# PM-JAY Secure Platform — Phase 17 Implementation Plan
## Dynamic QR Verification, Immutable Audit Ledger & Shamir Emergency Recovery

## Overview

Having established production-grade FIDO2/WebAuthn Passkey authentication, the next phases of the PM-JAY Secure Platform introduce **advanced verification, audit integrity, and emergency account recovery** capabilities as specified in the PM-JAY Secure Platform specification.

---

## Technical Scope for Next Phase

### 1. Dynamic QR Verification & Revocable Health Tokens (`qr-token-verification`)
- **Server-Side Token Generation**: Issue short-lived (5-minute TTL), cryptographically signed (`HMAC-SHA256`) verification tokens for Ayushman Cards.
- **Privacy Enforcement**: Zero PII (Aadhaar, name, address) stored directly in the QR code string. The QR contains only `token_id` and `signature`.
- **Operator Verification API**: Hospital operators scan QR code via camera or scanner -> `POST /api/qr/verify` validates signature, TTL, and revocation status -> fetches live verified benefit status.
- **Instant Revocation**: Ability for beneficiaries or admins to revoke compromised QR tokens instantly.

### 2. Immutable Audit Ledger & Cryptographic Integrity (`blockchain-audit`)
- **Tamper-Evident Hashing**: Generate SHA-256 Merkle hashes for all security events (Passkey registration, login failures, claim pre-authorizations).
- **Permissioned Audit Chain Simulation**: Internal block ledger chaining each log entry to the previous block hash (`previous_hash` + `block_hash`).
- **Auditor Verification Endpoint**: `GET /api/audit/verify-chain` allows auditors to cryptographically verify that audit logs have not been tampered with or modified in the database.

### 3. Emergency Account Recovery via 3-of-5 Shamir Secret Sharing (`recovery-shamir`)
- **Threshold Cryptography**: Generate 5 cryptographic key shares for emergency operator account recovery.
- **3-of-5 Reconstitution**: Any 3 valid shares combine to reconstruct the emergency operator access key; <3 shares reveal 0 bits of information.
- **Share Distribution Role Model**:
  1. Share 1: State Health Agency (SHA) Director
  2. Share 2: Hospital Superintendent
  3. Share 3: District Health Officer (DHO)
  4. Share 4: NHA Central Admin
  5. Share 5: Security Audit Lead

---

## Files to Create & Modify

### Backend Additions
- `backend/services/qrService.js` — Dynamic QR generation, HMAC signature, revocation tracking
- `backend/services/blockchainAuditService.js` — Block generation, SHA-256 chain validation, Merkle proof
- `backend/services/shamirService.js` — Galois Field GF($2^8$) 3-of-5 Shamir threshold secret sharing & reconstruction
- `backend/controllers/qrController.js` — QR issue & verify endpoints
- `backend/controllers/auditController.js` — Blockchain ledger inspection & chain integrity verification
- `backend/controllers/recoveryController.js` — Emergency share submission & threshold recovery
- `backend/routes/qr.js`
- `backend/routes/audit.js`
- `backend/routes/recovery.js`

### Frontend Additions
- `frontend/src/components/beneficiary/AyushmanQrCard.jsx` — Live auto-refreshing dynamic QR display with countdown timer
- `frontend/src/components/operator/QrScannerModal.jsx` — Camera/manual QR verification tool for hospital kiosks
- `frontend/src/components/security/ShamirRecoveryModal.jsx` — 3-of-5 share entry interface for emergency access
- `frontend/src/components/operator/AuditIntegrityViewer.jsx` — Cryptographic proof verifier for audit logs

---

## Proposed Database Schema Additions

```sql
-- Dynamic QR Tokens Table
CREATE TABLE IF NOT EXISTS qr_tokens (
  id           CHAR(36)     PRIMARY KEY DEFAULT (UUID()),
  user_id      CHAR(36)     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_id     VARCHAR(64)  NOT NULL UNIQUE,
  token_hash   VARCHAR(255) NOT NULL,
  purpose      VARCHAR(50)  DEFAULT 'card_verification',
  expires_at   TIMESTAMP    NOT NULL,
  revoked_at   TIMESTAMP    NULL,
  created_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_qr_user (user_id),
  INDEX idx_qr_token (token_id)
);

-- Tamper-Evident Audit Ledger (Blockchain Simulation)
CREATE TABLE IF NOT EXISTS audit_blocks (
  block_index  BIGINT       PRIMARY KEY AUTO_INCREMENT,
  event_id     CHAR(36)     NOT NULL REFERENCES audit_log(id),
  previous_hash VARCHAR(64) NOT NULL,
  block_hash   VARCHAR(64)  NOT NULL UNIQUE,
  nonce        BIGINT       DEFAULT 0,
  created_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
);
```

---

## Verification Plan

### Automated Tests
1. **Dynamic QR Test**: Issue QR token -> verify validity -> wait for expiry (or simulate time pass) -> verify rejection.
2. **QR Revocation Test**: Revoke token -> verify `POST /api/qr/verify` returns `TOKEN_REVOKED`.
3. **Audit Chain Integrity Test**: Insert 5 audit events -> verify chain valid -> alter 1 record -> verify `verify-chain` flags tamper detection at exact block index.
4. **Shamir Threshold Test**: Generate 5 shares -> verify 3 correct shares reconstruct secret -> verify 2 shares fail to reconstruct -> verify 3 invalid shares fail.

---

## Request for User Confirmation

> [!NOTE]
> Please review this implementation plan for **Phase 17: Dynamic QR Verification, Tamper-Evident Audit Ledger & Shamir Emergency Recovery**. Click **Proceed** or approve to begin building these next security modules.
