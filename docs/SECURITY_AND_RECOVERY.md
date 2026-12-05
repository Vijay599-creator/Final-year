# PM-JAY SecureTrust project report

## Abstract

PM-JAY SecureTrust is a final-year CSE application for identity assurance, short-lived beneficiary verification, and emergency recovery. It combines WebAuthn passkeys, an operator password flow, optional OTP delivery, account-bound 3-of-5 Shamir recovery, browser-encrypted file recovery, and a MySQL hash chain for security-event integrity.

## Scope and objectives

Beneficiaries manage a profile, passkeys, and one-time verification codes. Active operators and administrators can verify a presented QR and review accounts they verified that day. Operators and administrators can enroll their own recovery details after fresh passkey user verification. Administrators synchronize unanchored audit events. Auditors and administrators verify the recorded chain.

The academic environment uses synthetic data. Authoritative eligibility, identity matching, benefits, and claims require approved service integrations.

## Architecture

```mermaid
flowchart LR
  A[Beneficiary or staff browser] <-->|HTTPS and HttpOnly session cookies| B[Express API]
  A <-->|WebAuthn| C[Device authenticator]
  B <--> D[(MySQL 8)]
  B -. Optional OTP delivery .-> E[MSG91]
```

The browser handles QR image decoding, Shamir reconstruction, and file encryption. Express validates sessions, roles, recovery authorization, and signed QR payloads. MySQL stores transactional state and audit rows. The authenticator retains its private keys and handles user verification on the device.

```mermaid
erDiagram
  USERS ||--o{ REFRESH_TOKENS : has
  USERS ||--o{ WEBAUTHN_CREDENTIALS : registers
  USERS ||--o{ RECOVERY_ENROLLMENTS : enrolls
  RECOVERY_ENROLLMENTS ||--o| RECOVERY_FILES : attaches
  USERS ||--o{ QR_TOKENS : issues
  QR_TOKENS ||--o| QR_VERIFICATIONS : consumes
  AUDIT_LOG ||--o| AUDIT_BLOCKS : anchors
```

## Recovery workflow

1. An active hospital operator or administrator generates a random recovery secret and five trustee shares in the browser. Three distinct shares reconstruct the secret.
2. When a file is attached, the browser encrypts its bytes and filename with a random AES-256-GCM data key. HKDF derives an AES-256-KW wrapping key from the recovery secret and a random salt. The server receives the encrypted envelope. The associated data binds the file to the account and commitment.
3. A separate derivation from the recovery secret produces the protected enrollment's login proof. The server stores its SHA-256 commitment. The two-minute WebAuthn challenge binds the signed-in account, session, commitment, and optional encrypted file digest. The server requires signed user verification.
4. Recovery validates the proof for the account and consumes the enrollment. Prior sessions are revoked in the same transaction as new session creation, the completion record, and the audit block. The browser opens the returned ciphertext and offers an explicit download. An authenticated owner may reopen the file using the same shares while the consumed enrollment is current and unexpired.

Account-only enrollments retain their earlier share format. Protected enrollments use tagged shares and support one file up to 256 KiB. Protect a separate original copy of each file. Superseding an enrollment removes access through the old enrollment. Trust the delivered application code and HTTPS origin. A copy of ciphertext and sufficient shares can still be used offline.

## API overview

| Operation | Route | Authorization |
| --- | --- | --- |
| Current session, refresh, logout | `/api/auth/session`, `/api/auth/refresh`, `/api/auth/logout` | Session cookie, opaque refresh cookie, or active session for logout |
| Passkey registration and sign-in | `/api/webauthn/register/*`, `/api/webauthn/authenticate/*` | Authenticated enrollment, staff password confirmation, or verified authenticator assertion |
| Issue, verify, or revoke a QR | `/api/qr/issue`, `/api/qr/verify`, `/api/qr/revoke/:tokenId` | Beneficiary issuer, active verifier, or revocation owner or administrator |
| Recovery enrollment and use | `/api/recovery/enroll/options`, `/api/recovery/enroll`, `/api/recovery/recover` | Account-scoped passkey confirmation or valid single-use recovery proof |
| Reopen protected ciphertext | `/api/recovery/protected-file` | Signed-in owner of the current consumed enrollment |
| Verify or synchronize audit | `/api/audit/verify-chain`, `/api/audit/sync-ledger` | Active auditor or administrator for verification, administrator for sync |

## Security and validation

Session refresh rotates the opaque token under a MySQL lock. Logout revokes the linked session row. Browser responses use cookie mode, with Secure, HttpOnly, and SameSite=Strict cookies in production. The QR path checks a dedicated HMAC key, expiry, revocation, and single-use state. New audit blocks cover each stored event field. Legacy audit blocks retain their original digest coverage. The ledger's MySQL chain head operates within the database's trust boundary.

The completion run passed 27 backend checks on disposable MySQL 8.0.46 and a production Vite build. Tests covered concurrent refresh and OTP consumption, logout, account-bound recovery, ciphertext tampering, and audit rollback and verification. Chromium used a virtual authenticator for staff passkey enrollment. It uploaded and downloaded a synthetic recovery file and compared its contents byte-for-byte. The earlier Chromium camera run used simulated video.

## Open acceptance items

- Physical QR scanning and passkey user verification on the intended devices. WebAuthn's signed user-verification flag can be satisfied by biometrics, PIN, or another approved authenticator method.
- Production MySQL migration and HTTPS acceptance at the intended private or public deployment target. Multi-instance deployments need a shared rate-limit design and operational validation.
- Live MSG91 delivery and template compatibility, and authorized integration for eligibility, identity ownership, benefits, and claims.
- Independent ledger anchoring or distributed consensus if required by the academic rubric. The current system verifies a local MySQL hash chain.

## References

- [W3C Web Authentication](https://www.w3.org/TR/webauthn-3/)
- [NIST SP 800-38D, GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final)
- [NIST SP 800-38F, key wrapping](https://csrc.nist.gov/pubs/sp/800/38/f/final)
- [RFC 5869, HKDF](https://www.rfc-editor.org/rfc/rfc5869)
- [MySQL 8.0 locking reads](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html)
