# PMJAY SecureTrust development log

## 2 December 2026

Imported the verified source archive into the cloud checkout and added the supplied API integration guidance as a project-local Codex skill.

Public registration now creates beneficiary accounts. Emergency recovery now enrolls a browser-generated commitment for the signed-in hospital operator or administrator. Replacing an enrollment revokes the previous shares. Recovery consumes the active enrollment and records the associated session and recovery event in the same MySQL transaction. The application sets HttpOnly session cookies after recovery.

An isolated MySQL 8.0.46 instance was used for schema and HTTP integration checks with synthetic accounts. The production frontend build passed. Test commands and migration order are in the [README](../README.md).

Privileged passkey step-up at recovery enrollment, encrypted-data recovery, physical authenticator validation, and audit chain hardening remain open. The database-backed recovery event and asynchronous hash-chain append have separate persistence boundaries.

### Beneficiary QR verification

Added a dedicated signing key and a five-minute, single-use QR format with full HMAC-SHA256 signature verification. MySQL serializes replacement issuance and records each successful verification under a unique token reference. The beneficiary and administrator can revoke eligible codes. Staff lookup is limited to accounts verified by that staff member on the current database day.

The operator dashboard displays recorded QR activity. It can read a camera feed, an uploaded QR image, or a pasted payload. The verification result displays account fields from MySQL. The administrator and auditor dashboards expose the audit chain check, and ledger sync requires an administrator.

The production frontend build and twelve backend checks passed with disposable MySQL 8.0.46. A headless Chromium run against Express and the same database exercised beneficiary signup, QR issuance, operator image upload, replay feedback, staff history, revocation, and a simulated camera feed. A physical camera and a production deployment remain unverified. The QR migration and independent signing key are documented in the [README](../README.md).

### Deployment readiness and QR acceptance

Verified a backup restore before applying the QR migration to disposable MySQL 8.0.46. Confirmed its indexes, restrictive foreign keys, and retained fixture data. Production startup now checks the signing keys before listening. The new `/ready` endpoint checks the operational schema, while `/health` checks process liveness.

Fourteen backend checks and the production frontend build passed. Private HTTPS staging verified QR, browser authentication, staff authorization, and audit persistence. Chromium exercised permission denial and track cleanup with a simulated camera. A physical camera, the intended database, and the deployment's HTTPS origin remain pending. See the [deployment guide](DEPLOYMENT.md) and [QR test report](QR_VERIFICATION_TEST_REPORT.md).

### Passkey verification for recovery enrollment

Staff recovery enrollment now uses a separate two-minute WebAuthn challenge scoped to the account, session, and recovery commitment. The server requires signed authenticator user verification and consumes the challenge in the enrollment transaction. Creating a staff passkey requires password confirmation. The passkey service now uses the interfaces of the installed SimpleWebAuthn version.

All 15 backend checks passed on disposable MySQL 8.0.46. The suite checked user-verification enforcement, session and commitment binding, and concurrent replay rejection. A production frontend build passed. Chromium with a virtual authenticator verified staff password rejection, passkey registration, recovery enrollment, and passkey sign-in. Physical FIDO2 and biometric verification remain pending.

### Recovery audit integrity

Recovery enrollment and consumption now commit their audit events and blocks in the same transaction as the recovery state. A simulated error after an audit append rolled back the recovery and allowed a clean retry. A singleton MySQL row serializes appends and records the latest block. Audit verification reads a consistent snapshot, and administrators can explicitly anchor pending historical events.

Before the migration on disposable MySQL 8.0.46, a backup restore reproduced the legacy block and both fixture events. The migrated v1 block still verified, and a fresh schema initialized its first v2 block. Tests detected an edit to v2 event details and removal of the last block. All 21 backend checks and the frontend production build passed. Chromium verified the pending-to-verified flow for administrators and auditors using restricted audit-table grants.

The migration was exercised on disposable MySQL. Deployment instructions and legacy digest coverage are recorded in the [deployment guide](DEPLOYMENT.md#audit-chain-migration).

### Protected recovery files and session hardening

Staff can attach an encrypted file to recovery enrollment. The browser wraps the file key using a key derived from the trustee secret and sends a separate authentication proof. The server binds the encrypted envelope to the passkey ceremony and the recovery account. Browser authentication uses HttpOnly cookies, refresh rotation has a single winner, and logout revokes the linked session. Successful recovery revokes prior account sessions before creating one. The beneficiary portal displays recorded profile fields and exposes the availability of live claims. OTP issuance fails closed without provider configuration and verification consumes each challenge once.

A pre-change backup and restored copy were verified before applying the recovery-file migration in staging. The restored baseline without the migration returned readiness HTTP 503 while liveness remained HTTP 200. All 27 backend checks passed on disposable MySQL 8.0.46, and the production build passed. Chromium verified the encrypted enrollment and download with byte-for-byte comparison, staff logout, and beneficiary registration and QR display. Live OTP delivery and external service integrations remain pending. See the [project report](SECURITY_AND_RECOVERY.md) and [deployment guide](DEPLOYMENT.md).

### Mobile sign-in fixes

Beneficiary sign-in now accepts the registered number with a country prefix, offers the existing account password as an alternative, and explains passkey address and portal failures. The SMS form supports mobile code autofill and resending. The mobile header wraps its controls so sign-out and passkey settings stay reachable.

All 30 backend checks and the frontend production build passed. Chromium at a 390-pixel mobile viewport verified password sign-in, a virtual passkey enrollment and sign-in, the rejected-passkey message, and sign-in with a code passed to a stubbed MSG91 provider. Live SMS remains unverified. This environment had no MSG91 credentials and the egress proxy denied the provider connection. The [mobile sign-in checks](DEPLOYMENT.md#mobile-sign-in-checks) describe the deployment settings.

### Mobile login investigation and acceptance run

Verified the source backup and restored a disposable MySQL backup before applying the OTP-attempt migration in staging. MySQL now enforces the per-account resend interval and the five-attempt challenge limit. New passkeys require discoverability and signed user verification. Passkey sign-in commits challenge consumption, the credential counter, and the new session together.

All 32 backend checks passed against MySQL 8.0.46. The production build and loopback HTTPS browser run passed. The browser exercised password login, session reload and refresh, virtual passkey registration and login, mocked SMS login, and logout. Verification on the exact mobile site still requires the deployment URL, approved migration target, live MSG91 configuration, and the physical device. See the [investigation](LOGIN_ISSUE_ROOT_CAUSE.md), [OTP report](MOBILE_OTP_TEST_REPORT.md), and [passkey report](PASSKEY_MOBILE_TEST_REPORT.md).

### Localhost sign-in verification

Started Vite and Express on the cloud machine with disposable MySQL 8.0.46. At `http://localhost:5173/`, Vite forwarded API calls, database-backed readiness passed, and Chromium at 390 pixels verified beneficiary password sign-in, virtual passkey enrollment and sign-in, and session restoration after reload. The SMS form displayed the API's provider-unavailable message. All 32 backend checks and the production frontend build passed again. The cloud environment exposed SSH access and had no HTTP preview configured for the phone. Live SMS, physical-device passkey and biometric testing, and physical QR camera testing remain pending.

### User-reported local acceptance

On 2 December 2026, developer-mode logs supplied by the user showed an established MySQL connection, successful verification of a console-generated OTP, passkey registration and two successful passkey sign-ins after logout, and QR token issuance. The `[DEV OTP]` output differs from the current workspace backend, which requires MSG91 configuration and keeps OTP values out of its logs. Live SMS delivery, the device verification method, and a physical QR scan remain pending.

## 3 December 2026

Integrated SecureTrust and BIS Workflow Lab on the same website. The header links switch between the portals. Express routes `/bis/api/` to the Java backend on loopback and forwards the BIS session cookie. Each portal keeps its own accounts, authorization and MySQL schema.

Both production frontend builds and the Java package passed. All 32 SecureTrust backend checks passed against disposable MySQL. Chromium verified navigation in both directions, independent sessions and logout, QR issuance, virtual passkey enrollment and sign-in, BIS role switching and a shared card opened in a separate browser context. Live SMS delivery, physical QR camera testing and physical biometric verification remain pending. [Combined setup](DEPLOYMENT.md#combined-website)

## 4 December 2026

Replaced the two-portal build with a unified BIS application with shared sign-in for explicitly linked SecureTrust accounts. Integrated passkey management, staff recovery, signed card QR scanning, review audit proofs, and refreshable security monitoring in the existing workflows. Disposable MySQL preserved existing accounts, cards and download records through V13. The SecureTrust suite passed 32 checks and the BIS Playwright suite passed 22. The unified browser run verified passkey enrollment and sign-in, image QR verification, anchored decision audit, recovery and old session revocation. [Acceptance report](../END_TO_END_TEST_REPORT.md)
