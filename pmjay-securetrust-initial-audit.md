# PMJAY SecureTrust · Initial security and architecture audit

**Final-year CSE project**  
**Project title:** Blockchain-Assisted Secure Data Recovery Framework Using FIDO2, Passkeys, Face Biometric Authentication, and Shamir Secret Sharing  
**Date:** 2 December 2026  
**Status:** Reference audit completed. Authoritative source and live database verification pending.

## Evidence and scope

The handover identifies `D:\data\public\pmjay-platform` as the authoritative project. The current executor is Linux, and that Windows folder is unavailable. The uploaded handover defines the requirements. The previous Phase 17 plan, original report, setup guide, and SQL export describe historical state.

The code findings below come from `pmjay-securetrust-tested.zip` and the matching local `phase17-work` source and test tree. The tested ZIP has 83 entries and SHA-256 `d317cbe29c1d0b628e407bddca8a787005da925b0467371bcf855daa627e9821`. The newer archive has identical hashes for all 83 files and adds one walkthrough document. Its archive integrity check passed. Neither establishes the state of the Windows project or the migrations applied to its MySQL instance. The previously published browser site has synthetic records and is outside the evidence for the database-backed application.

No project source, active database, hosting configuration or deployment was modified. Build output went to a separate audit directory.

## Verified architecture in the reference snapshot

| Area | Evidence and current implementation |
|---|---|
| Frontend | `frontend/package.json`, `frontend/src/App.jsx` and `frontend/src/services/api.js` show React 18, Vite 5, existing view-state/history routing and a credentialed REST client. |
| Backend | `backend/server.js` mounts Express routes for auth, WebAuthn, beneficiary, operator, QR, audit and emergency recovery. In production, Express can serve the built SPA. |
| Database | `backend/config/db.js`, `compose.yaml` and `backend/database/` use mysql2 and InnoDB on MySQL 8.0. The schema defines users, OTP and WebAuthn challenges, credentials, refresh sessions, QR tokens, recovery enrollments/events, audit events/blocks/head, and operator–beneficiary assignments. The four stored roles match the handover. |
| Migration order for a clean reference database | `schema.sql`, `schema_phase17.sql`, `migration_phase17_recovery.sql`, `migration_audit_integrity.sql`, then `migration_facts_access.sql`. The Compose grant script follows. Existing databases require an applied-schema inventory before any migration. |
| Deployment | `Dockerfile` and `compose.yaml` define an app service and a persistent MySQL service. The app binds to loopback on the host in this setup. Public HTTPS and a correct WebAuthn RP ID/origin require deployment configuration. |

## Recheck of the previous findings

| Finding from handover | Status in the reference snapshot | Evidence and remaining validation |
|---|---|---|
| Critical · Privileged public registration | Mitigation present | `backend/controllers/authController.js:36–57` rejects privileged roles and always stores `beneficiary`. The role regression test passed. Confirm the live source and run with MySQL. Separately, public registration marks the account active and auto-logs in before verifying control of its supplied phone or any claimed external identity. Restrict association with protected data until ownership is verified. |
| Critical · Recovery account binding and single use | Mitigation present, hardening pending | `backend/controllers/recoveryController.js:22–55,82–115` scopes enrollment to the signed-in account and consumes its matching verifier, creates a session and writes a completion event in one transaction. The mock-backed regression passed. Recovery enrollment uses an ordinary privileged session, has no expiry in the reference schema and can overwrite prior enrollment. Check fresh verification, expiry, concurrent enrollment/recovery, old-session handling and attributable failure logging. |
| Critical · QR signature prefix and hardcoded key | Original weaknesses mitigated, replay open | `backend/services/qrService.js:25–34,63–69,104–109,156–165` requires a dedicated key and compares the exact 32-character hexadecimal tag in constant time. This is a deliberately truncated 128-bit HMAC-SHA256 tag. Arbitrary shorter signatures are rejected. Expiry and revocation tests passed. Verification leaves the token reusable until expiry or revocation, and issuing a replacement uses separate revoke/insert database calls. Define replay policy and enforce it atomically. |
| High · OTP or recipient data in logs | Mitigation present, operational check pending | `backend/services/otpService.js:119–143` rejects missing or placeholder provider configuration, returns generic delivery errors and does not log the OTP or recipient directly. The missing-config test passed. The provider call places phone and OTP in URL query parameters. Verify the supported provider request format and redaction in tracing, provider and proxy logs before live use. |
| High · Bearer token storage in localStorage | Browser mitigation present, compatibility open | `frontend/src/services/api.js:3–29` uses credentials and requests cookie mode. `frontend/src/hooks/useAuth.jsx` removes legacy storage keys. `backend/config/sessionCookies.js` sets HttpOnly, Strict SameSite and production Secure flags. `backend/middleware/auth.js:20–30` still accepts Authorization headers and some controllers return an access token outside cookie mode. Confirm intended API callers, review the cookie request/CSRF boundary and remove unnecessary token claims before narrowing compatibility. |
| High · Non-atomic refresh rotation and WebAuthn challenge consumption | Single-winner updates present | `backend/services/authService.js:206–234` and `backend/services/webAuthnService.js:365–391` check whether a conditional update affected exactly one row. The refresh regression passed with a database stub. Real MySQL race testing is pending for both operations. WebAuthn challenge consumption happens before signature verification and before session creation. Test failure/retry behavior and the revocation boundary as separate cases. |
| High · Unclear RBAC resource scope | Partial coverage | `backend/routes/operator.js` and `backend/services/qrService.js:119–129` scope operator lookup and verification to assignments. Admin and auditor audit routes have explicit gates. The scope regressions passed with configured test doubles. A route advertises admin QR revocation while `backend/controllers/qrController.js:46–57` still requires an ownership match in the service. Define the intended permission and test the API/UI consistently. |
| High · Audit digest omits details and concurrent writes conflict | Mitigation present for new blocks, durability open | `backend/services/blockchainAuditService.js:40–75,87–128` serializes appends through a locked head, hashes the complete event for v2, preserves v1 verification and verifies against a consistent snapshot. The migration adds one block per event and restricts deleting a referenced event. Mock-backed tests passed. v1 details remain outside their original digest, and both the blocks and head share the database's trust boundary. |
| Missing · ABAC and FACTS | Present with limited coverage | `backend/middleware/accessPolicy.js`, `backend/services/factsService.js` and `backend/routes/operator.js` implement assigned-resource checks, role/risk gates and a staff audit view. Ledger sync also checks authentication method and can check a configured peer network. This is rule-based scoring with threshold explanations. Confirm signal attribution and proxy behavior and map permissions for every route. |

## Remaining work ordered by risk

### P0 · Establish source and migration state

- Obtain the current Windows project as an authorized repository or sanitized ZIP. Record the branch/commit or ZIP hash. Inventory each table, unique key, foreign key, index, cleanup event and runtime database grant against the actual applied schema.
- The historical standalone schema export contains no top-level data INSERT/REPLACE/LOAD statements in the checked text. It is a prior-stage export and does not establish the current schema. The ledger migration includes a required chain-head initialization statement. Keep migration bootstrap operations separate from a schema-only backup.
- Compose initialization applies only to a fresh MySQL volume. Establish the current migration state before using a one-time migration on an existing database. Plan against an isolated MySQL 8 database and preserve the current data and legacy audit history.

### P1 · Identity, biometric verification and recovery

- Require recent, appropriately verified authentication for privileged passkey changes and recovery enrollment. In the reference, `backend/routes/webauthn.js` and `backend/routes/recovery.js` gate these actions with an active session. `backend/config/webauthn.js:26–41` sets user verification to `preferred`. The current `passkey` session label alone does not establish that the authenticator completed user verification for a privileged action. Verify signed UV at required assurance levels.
- Use device-native verification and test a platform authenticator with face recognition enabled. A standard WebAuthn assertion proves user verification when signed UV is set. The biometric stays on the device, and PIN or another configured method can also satisfy UV. The inspected code contains no separate face matcher or face-template storage. Record the device, OS, browser, ceremony and observed method before claiming face verification on a particular device. [W3C WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/#sctn-biometric-privacy)
- Recovery is fixed at 3-of-5 and limited to hospital operators and administrators. The system stores a high-entropy secret verifier and returns shares for offline trustees. Define configurable thresholds, share custody, enrollment expiry, authenticated re-enrollment, and how recovered sessions are constrained. Review the custom Shamir implementation and add threshold and compatibility cases before changing the share format.
- The current Shamir flow restores account access by issuing a session. There is no encrypted-data recovery workflow in the inspected source. Define the protected data to recover, ownership, and how a data-encryption key is wrapped and recovered before implementing this central project requirement.
- Align cookie lifetime, revocation, refresh and logout with the intended session model, including concurrent tabs and compromised credentials. Review SameSite alongside the application's state-changing request protections. [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet)

### P1 · QR, audit durability and permissions

- Make replacement QR issuance and the agreed verification-use transition atomic. Test simultaneous issuance, repeat scans, revoked and expired cards, assignment removal, transient failures and durable verification audit entries. The scanner currently accepts pasted decoded JSON. Camera decoding and its failure states are still needed if the interface is to advertise scanning.
- `backend/middleware/auditLogger.js:71–97` can let a request succeed if event insertion fails. Its append runs asynchronously. A stored unanchored event can be repaired by sync, while an event that never reached MySQL cannot be recovered by that sync. Establish a durable event boundary for critical state changes and review least-privilege grants, audit deletion, and independent checkpoint verification. The reference runtime grant permits UPDATE and DELETE across the schema. The local chain provides tamper evidence within its trust model. A distributed network is necessary only if the project requires independent multi-party consensus or verification that an external checkpoint alone cannot supply.
- Verify resource policy for each stored role, reflect those permissions in the portals, minimize beneficiary fields returned, and fix the admin QR revocation contract. Validate real locking and failure handling through MySQL integration tests. [MySQL 8.0 InnoDB locking reads](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html)

### P2 · Real data, deployment and submission

- Replace fixed claims, KYC/coverage displays and operator metrics with approved database-backed records, or remove fields whose source is outside the project scope. Current evidence is `backend/routes/beneficiary.js`, `backend/routes/operator.js` and `backend/services/qrService.js`. The live profile, lookup and QR APIs already have real code paths. Complete role-specific empty, permission, loading and retry states end to end.
- Centralize startup validation for database settings, JWT/QR keys, HTTPS/RP configuration and optional SMS. The reference pool defaults to localhost/root, and readiness currently covers a subset of schema prerequisites. Keep liveness independent of MySQL and test both healthy and failed readiness. Confirm trusted reverse proxy and rate-limit behavior.
- Deploy the existing Express/MySQL stack on compatible hosting with persistent storage, controlled migrations and HTTPS. Automate start, migration checks and health verification so the hosted app is usable without manually launching files. Require real browser-to-database acceptance tests and a controlled SMS/device test before documenting the live feature set.
- Complete academic documentation with architecture, ER and workflow diagrams, API and security analysis, actual test results, limitations and references. Treat AI review as an optional extension after the real recovery and audit workflows pass.

## Tests executed in this audit

| Check | Actual result |
|---|---|
| Existing Node tests | 16 passed, 0 failed, 1 skipped. Tests cover reference auth, mocked SQL state transitions, access policy, QR validation, audit integrity and an actual HTTP server with simulated database failure. |
| Live MySQL 8 integration | Skipped. The opt-in test was available, but the current workspace provided no disposable MySQL 8 server. Migration safety, concurrent MySQL behavior, healthy database readiness and restart persistence remain unverified. |
| Frontend production build | Passed using Vite 5.4.21 on the reference frontend. Output was written outside the source tree. |
| Browser and external integrations | No fresh browser E2E, physical passkey/face verification, MSG91 delivery, distributed blockchain or production deployment tests were run. The earlier browser harness used fixture API responses. |

## Approval and evidence needed

1. Provide the latest sanitized source ZIP from `D:\data\public\pmjay-platform`, or grant access to the repository containing that exact code. Include hidden configuration templates such as `.env.example`, package manifests/locks, migrations, and tests. Exclude actual `.env` files, credentials, dependencies, logs, generated output and live records.
2. Provide a MySQL 8 **schema-only** export from that project's database, including tables, constraints, indexes, triggers, routines and events where present. Include an applied-migration list if one exists and a redacted runtime grants listing if available. Do not send database dumps containing records, connection passwords or API keys.
3. After the authoritative review, approve an implementation phase. Before editing, produce and verify the four required backups from the confirmed baseline: `pmjay-securetrust-source.zip`, `pmjay-securetrust-database-schema.sql`, `pmjay-securetrust-project-report.md` and `pmjay-securetrust-setup-guide.md`. Inspect the archive manifest, test extraction, scan for secrets, record SHA-256 and confirm the export contains schema only. The older files with these names are historical copies.
4. Before live acceptance testing, identify the intended HTTPS hostname, a disposable MySQL 8 environment, a supported face-capable authenticator, and a test MSG91 configuration. Configure credentials through the deployment environment.
