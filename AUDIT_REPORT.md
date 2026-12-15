# PM-JAY SecureTrust — Independent requirements and security audit

**Audit date:** 2026-12-13 (queried from PostgreSQL).  
**Source baseline:** a80892aef66d6963f8c18a67cc696bf05f715bef (conversation provenance).  
**Final acceptance decision: C. NON-COMPLIANT — NOT READY against the mandatory requirements supplied.**

> This report supersedes the earlier unsupported “production-ready / all pass” report. That original is preserved verbatim at `audit/original/AUDIT_REPORT.unsupported-original.md` and must not be used for deployment approval. This audit did NOT execute the entire website or all tests: the current session has no browser automation, HTTP test runner, shell, build runner, Docker or `run_tests` capability. Only the database checks identified below were executed. All other results distinguish source-confirmed defects from unexecuted tests.

## 1. Executive summary

### Traceability totals

The [requirements matrix](audit/REQUIREMENTS_MATRIX.md) contains **150 audit items**, with related sub-requirements explicitly listed. These are mapped compliance items, **not 150 executed tests**.

| Status | Items |
|---|---:|
| PASS | 14 |
| FAIL | 29 |
| PARTIAL | 33 |
| NOT TESTED | 73 |
| NOT APPLICABLE | 1 |
| Total | 150 |

PASS applies only to narrow observed checks, including database properties, database assertions and preservation/hardening actions. It does not imply that a whole page, role, service or workflow passes.

### Principal conclusions

- **Mandatory biometrics are missing.** The active face interface explicitly runs a synthetic pass/fail scenario. There is no landmark engine, EAR calculation, temporal blink state machine, backend randomized challenge validation, actual face matcher or PAD pipeline in that flow.
- **Document lifecycle is incomplete.** Authenticated integrity-checked download and vault controls were added; verify rejects revoked records and compares storage/original hashes with database and fetched Fabric commitments. Magic-byte checks and production KMS safeguards were added. Preview and replacement/version history remain absent, and source changes were not runtime tested.
- **Column-scoped grants were restored for existing RLS-scoped workflows.** Claims/grievances can insert only submission fields; referrals can insert submission fields and update status only. Catalog checks confirmed protected approval/status/creator fields are not writable. UI writes and real-user RLS behavior remain NOT TESTED.
- **Express staff-role enforcement was aligned to the portal session gate in source.** The Supabase bridge now requires a current staff-session row, matching Auth session/access version and expiry. A fail-closed unit test was added but not executed; live API behavior remains NOT TESTED.
- **Fabric source defects were corrected, not runtime-certified.** Endorsed timestamps use proposal time, asset updates exclude the previous hash from the new digest, transaction IDs come from the transaction object, and integrity verification submits its audit write. Added tests were not executed; no network commit was observed.
- **ABHA write escalation was mitigated in source and live grants.** OTP is consumed server-side, beneficiary ownership is checked, and records are stored pending/unverified; direct authenticated INSERT/UPDATE was revoked. The UI now labels records unverified. This is not authorized ABHA identity verification.
- **Camera stream handling was corrected in source.** The video element is mounted before access, active tracks are stopped on errors/stop/unmount, and pending permission requests are cancelled. Browser permission behavior was not tested.
- **Optimization is not demonstrated.** No genetic/evolutionary implementation was found in the searched source languages. No classification evaluation dataset or valid Kappa result exists for the synthetic scenario flow.
- **One database hardening issue was fixed and retested.** Unnecessary TRUNCATE/TRIGGER/REFERENCES grants on six tables were revoked from authenticated without changing rows or existing CRUD policies.

**Critical findings:** no Critical exploit was demonstrated in this limited session. Several High-severity control defects remain. “No demonstrated Critical” is not a clean security bill or a completed penetration test.

### Observed execution

The database query connection worked against PostgreSQL 17.12. There are **34 public tables, all RLS-enabled**, and one private document bucket. Anonymous malformed/forged QR checks were rejected; correctly signed nonexistent-card tokens returned unknown. No-identity authenticated callers saw no protected rows in the three tables tested. The four-event PostgreSQL ledger recomputed correctly, while modified/deleted query copies failed verification. Exact assertions and caveats: [database evidence](audit/DATABASE_EVIDENCE.md).

**Not performed:** starting/running the web app; clicking forms; REST calls; eight-role sessions; FIDO2; Shamir; SMS; real upload/download; Fabric deployment; Java/Express tests; build; performance/accessibility/visual comparison; backup restoration. These remain NOT TESTED.

## 2. Actual architecture found

### Active portal

Root package scripts target `vite securetrust` and `vite build securetrust`. The active application is **React 18 / JSX / Vite**, starting at `securetrust/src/main.jsx`, with custom history routing. It is not the TypeScript BIS UI described as the primary UI in older project guidance. Both frontends remain in the repository; source inventory is not proof both are deployed together.

The active portal uses Supabase Auth and public PostgreSQL tables/RPCs. The client exports a publishable key, not a service-role key. Its custom storage adapter stores access/refresh session state in a module-level memory Map; only the PKCE verifier goes to sessionStorage. **The portal's tokens are not HttpOnly cookies.** Page reload intentionally requires sign-in again. Token exposure, deployed bundle contents and XSS resilience were not comprehensively tested.

### Server surfaces

- `supabase/functions/securetrust-security/index.ts`: OTP, password+OTP staff ceremonies, SimpleWebAuthn registration/authentication, Shamir recovery, mobile/Aadhaar account links, card download authorization, synthetic face trials. Uses a server service-role client and caller-scoped Supabase client. Repository revision was reviewed; deployed edge function equivalence, secrets and configuration were not independently verified.
- `backend/`: Express server, a legacy session system, Supabase-token bridge, document encryption/storage, Fabric gateway, QR/recovery/audit and role routes. Supports separate PostgreSQL `securetrust` schema and legacy MySQL. Pool connection to the same live instance as the public portal was not validated.
- `task-2-bis/`: separate TypeScript UI and Java Spring Boot workflow implementation. Controller/test file inventory exists; this module was not started, built or fully source-audited in this turn.
- `blockchain/`: Fabric contract, compose/network scripts and gateway source. **No running Fabric network or committed transaction has been verified.**

### Persistent architecture

Public schema has `st_*`, legacy/parallel `digitrust_*` and `demo_card_status` tables. Their presence does not establish that all are in the active user path. Document blobs are intended to be encrypted by Express and uploaded with a server credential to private Supabase Storage. The active workflow audit ledger is a **PostgreSQL SHA-256 hash chain**, not a decentralized or permissioned blockchain.

## 3. Requirements compliance matrix

See [150-item traceability matrix](audit/REQUIREMENTS_MATRIX.md) for IDs, implementation evidence, tests actually performed, status and remaining gaps across:

- UI-01–15: reconstruction, controls, search, cards, accessibility and visual parity.
- ROLE-01–15: eight roles, isolation and approval enforcement.
- DB-01–15: PostgreSQL, grants/RLS/storage, constraints, persistence and restore.
- AUTH-01–15: FIDO2, challenge security, OTP, Aadhaar, sessions and Shamir.
- BIO-01–15: consent, camera, landmarks, EAR, challenges, PAD/matching/privacy.
- DOC-01–15: upload, cryptography, commitments, lifecycle and failure handling.
- BCQR-01–15: database ledger, Fabric and QR cryptography/status/replay.
- HEALTH-01–15: user/beneficiary/hospital/claims/grievance/ABHA/notification adapters.
- QA-01–15: optimization, evaluation, tests, reliability/performance and deployment.
- SECWF-01–15: vulnerabilities, workflows A–E, backup, fix/retest and safety.

Related sub-requirements are enumerated in the matrix rather than hidden inside a vague “service passes.” This remains a bounded audit: exhaustive interactive button/endpoint evidence and all real-user isolation permutations are unavailable. That incompleteness is explicitly recorded as NOT TESTED.

## 4. Functional testing results

### Public and authenticated route inventory

| Surface | Implementation | Actual execution this audit | Result |
|---|---|---|---|
| `/` | Landing, role selection, login, service grid | None | NOT TESTED |
| `/verify` | Camera/pasted token + st_verify_card | SQL malformed/forged/unknown branches only | PARTIAL |
| `/shared-card` | Public expiring card preview | None | NOT TESTED |
| `/demo-card` | Synthetic tracking status | None | NOT TESTED |
| `/help` | FAQ, notices, privacy | None | NOT TESTED |
| `/auth/callback`, `/reset-password`, `/recover` | Supabase callback/recovery components | None | NOT TESTED |
| `/eligibility`, `/claims` | Session-gated synthetic records | None | NOT TESTED |
| `/claim-submit` | Direct table insert | Permission blocker established | FAIL |
| `/grievance` | Direct table insert | Permission blocker established | FAIL |
| `/grievance-track` | Session-gated tracking | None | NOT TESTED |
| `/abha`, `/abha-create` | Synthetic links/creation | Source proof bypass identified; no UI run | FAIL for server proof requirement |
| `/enroll` | Household creation through st_act | None this audit | NOT TESTED |
| Workspace records/cards/security/support | Role-specific navigation and operations | Source reviewed, no interactive execution | NOT TESTED |
| Workspace vault/face | Express-backed vault; synthetic face | Source-confirmed missing mandatory paths | FAIL for full required workflows |

Scheme/sub-scheme controls in Records are not connected to the query. The search-state selector only lists Maharashtra while enrollment includes other states. AccountSecurity advances mobile binding to the code step even when sendOtp catches an error. Aadhaar resend refreshes its CAPTCHA to an empty answer but does not render a CAPTCHA field in the OTP step. These are source findings, not reproduced UI recordings.

### Source-derived role-permission matrix

“Own” means caller-owned household; “assigned” means st_assignments + valid portal staff session; “audit” refers to the PostgreSQL ledger. Every role's actual login/session/isolation test remains NOT TESTED.

| Role | Record visibility | Workflow authority intended by inspected source | Restricted authority | Important gap |
|---|---|---|---|---|
| Beneficiary | Own | Enroll, own synthetic e-KYC, own cards/claims/grievance/links/vault | Others' records, review/admin | Claims/grievance grants now exist; actual owner-scoped submissions untested; e-KYC only completeness scoring |
| Hospital / PMAM | Assigned | Operator verification, submit, QR, hospital referrals | ISA/SHA final decisions, admin | Bridge source now checks portal session; referral grant configuration restored; runtime role tests remain untested |
| CSC | Assigned | Operator verification, submit, QR | Final decisions/admin | Operator passkey flow rejects staff |
| Agency | Assigned | Printing/handover/delivery and some submission paths | Admin/final review | Full fulfillment not executed |
| ISA | Assigned | Review pending ISA; recommend rejection/approve to SHA; direct reject path also exists | Admin/SHA-only final approval | Business approval authority requires project clarification |
| SHA | Assigned | Final approve/reject, deactivate cards, monitoring | Admin role provisioning | Mandatory reasons not enforced by SQL |
| Administrator | All via st_can_read | Assign records, change non-admin roles, revoke, inspect audit | Protected admin changes | No actual privileged-session test |
| Auditor | No ordinary beneficiary visibility via st_can_read; audit ledger allowed | Read/verify/export audit; self-profile/support | Record mutation and role administration | Real auditor denial tests unexecuted |

A direct session-authenticated route can render healthcare components regardless of role before database controls decide access. Frontend visibility is not treated as authorization evidence. “Auditor read-only” applies to protected business records; the source still exposes self-service/support actions, so a blanket no-writes auditor requirement needs explicit scoping.

### API inventory and coverage limits

Edge actions reviewed: captcha_issue; mobile_otp_send/verify; aadhaar_otp_send/verify; csc_start/password/otp; operator_password/otp; authenticate_options/finish; recovery_finish; abha_send/verify; card_send/download; face_run/clear; status; mobile_bind_send/bind/unbind; aadhaar_link_send/link; register_options/finish; passkey_revoke; recovery_create/revoke. No edge HTTP action was executed here.

Express route families found: auth, webauthn, beneficiary, operator, QR, roles, audit, recovery, blockchain, documents; health/ready and optional BIS gateway. Documents and authentication bridge were inspected in depth. **Every Express endpoint remains runtime NOT TESTED**, including health. Other route families and all Java controllers were not exhaustively reviewed/executed; no blanket API approval is awarded.

### Automated suites

Ten backend top-level `.test.js` files were inventoried. Separate BIS Playwright specs cover sign-in, operator verification, e-KYC, case review, family changes, role switch, deactivation and fulfillment. One portal spec exists: `e2e-tests/card-verification.spec.ts`.

The earlier conversation reports the portal spec passed, but it was not rerun now. It uses password test sign-in and in-page RPC setup for enrollment/e-KYC, not full form interaction, actual SMS, passkey, face or document acceptance. It is not evidence every role or every workflow works. No current backend/unit/integration/browser/build/scanner results are available.

### Required complete journeys

| Journey | Result | Blocking evidence / missing execution |
|---|---|---|
| A Beneficiary, all 18 steps | NOT TESTED | No current UI run; FIDO2, recovery, documents and ledger round trip unexecuted |
| B Face, all 13 steps | FAIL | Mandatory landmarks/EAR/random challenge/PAD/matching/backend proof absent |
| C Vault, all 14 steps | FAIL | Download/preview/versions/on-chain revoke absent; no file tamper round trip |
| D Operator/approver, all 9 steps | NOT TESTED | No isolated operator/ISA/SHA sessions or unauthorized API attempts |
| E Admin/auditor, all 9 steps | NOT TESTED | No real admin/auditor login/settings/forbidden modification run |

## 5. Supabase and database audit

Detailed table list, executed assertions and preserved permissions: [database evidence](audit/DATABASE_EVIDENCE.md).

- All **34** public tables have RLS enabled. This is a verified configuration property, not proof all policies meet business rules.
- `anon` public table SELECT is restricted to the empanelled hospital directory in the inspected grants. Anonymous SELECT on beneficiaries actually raised insufficient_privilege under SQL role execution.
- `authenticated` is **not SELECT-only everywhere**. It has ABHA INSERT/UPDATE/DELETE rights. ABHA owner-only policies do not require a verified OTP receipt, so the direct verified-status write bypass remains open.
- Column-level claims/grievance INSERT and referral INSERT/status UPDATE rights now match existing owner/assignment RLS policies. Approval/status/creator columns are denied to authenticated. Actual requests were not attempted. Claims/grievance business validation remains incomplete; referrals rely on the existing transition trigger/policies.
- Profile uniqueness indexes exist for mobile, username and Aadhaar hash; members have a beneficiary_id index. Cards are uniquely associated with **one household**, not one card per family member. This differs from per-member PM-JAY semantics. st_claims member_id and beneficiary_id FKs do not jointly enforce membership; future write fixes need cross-record validation.
- Claims/grievance tables lack comprehensive database-side amount/date/business-field controls in inspected constraints. Column-limited INSERT grants allow only submitted fields while status and approval values remain inaccessible; no real form submission or clinical status validation was tested.
- Staff access in st_role() depends on st_staff_sessions, matching access_version, Auth session and permitted active-role transitions. Express source now checks the corresponding staff session/version/expiry; live behavior remains untested.
- Storage bucket is private; no client storage policies exist. This is compatible with service-only ciphertext upload, but signed URL expiry and unauthorized object HTTP access remain NOT TESTED. Bucket-level MIME/size limits are null; Express currently enforces only claimed MIME/10MB.
- Persistence after refresh, after logout/login, pool/schema alignment, migration replay, backup/PITR configuration and restore rehearsal remain NOT TESTED.
- Effective destructive/DDL grants were removed and retested. This is **not evidence of a public REST truncate exploit**: standard PostgREST does not expose arbitrary TRUNCATE. It is still an unnecessary dangerous SQL privilege because RLS does not govern TRUNCATE.

## 6. SecureTrust security audit

### FIDO2

Actual SimpleWebAuthn library verification exists in source, with expected challenge/origin/RP ID and required user verification; database challenge deletion checks expiry/actor. Credential counter comparison and revocation are implemented. None of registration/authentication/replay/expired/wrong-origin/wrong-RP/wrong-account/multiple-device cases was executed.

A confirmed control-flow defect is that operator passkey login calls authenticate_finish, which calls eligible(owner) in its default beneficiary-only mode. Staff key registration is also rejected by beneficiary-only management gates. The operator passkey interface cannot establish the required staff session in the inspected source.

### Shamir

Source generates a random secret, splits with configurable threshold, stores a proof hash rather than full recovery secret/shares, rejects duplicate share strings and uses a locked recovery function with expiration/attempt/consumed fields. Successful source path issues an Auth session. No share generation/reconstruction/insufficient/invalid/reused/expired/revoked/lockout test executed. Plaintext shares necessarily appear in the intended user's UI response; no deployed log/bundle scan was performed.

### OTP/Aadhaar

MSG91 delivery code exists and reports unavailable when unconfigured. No SMS was sent, no receipt received and no configuration secrets inspected. CAPTCHA answers are returned as readable JSON, so they are a demo interaction check rather than strong automation resistance. Global rate lanes can be exhausted by another client; no per-client-IP policy was established in this function. Aadhaar responses distinguish nonexistent/no-mobile accounts; review enumeration risk.

Aadhaar checksum and peppered hash do not prove identity. Link verification uses the application's linked phone, not an authorized UIDAI assertion. The pepper falls back to the service-role credential; rotating that credential changes hashes. Dedicated versioned secrets and an authenticated provider binding are needed before real identity use. OTP binding is reused between Aadhaar sign-in and linking, so purpose separation also needs review.

### Biometric privacy and liveness

No frame upload is used in the synthetic flow; this avoids raw image storage there, but does not validate a real biometric retention/privacy system. Camera startup requests a stream before the conditionally rendered video exists; the stream can be lost from component references and not reliably stopped. Consent rejection/withdrawal is not a complete workflow. No photo/video/replay/PAD attack resistance or matching accuracy is claimed.

### Sessions and password confirmation

Portal tokens are JavaScript memory sessions, not HttpOnly. The profile password change collects a current password but never sends/verifies it before updateUser. This fails the advertised reconfirmation UX; an actual Auth secure-password-change policy could mitigate backend behavior but was not inspected. Express cookie settings are a separate legacy subsystem and cannot be generalized to this portal.

## 7. Blockchain and document vault audit

### Architecture classification

1. **Observed current workflow ledger:** PostgreSQL hash-chained tamper-evident event table.
2. **Implemented source integration:** Hyperledger Fabric contract/gateway/network scripts.
3. **Observed real Fabric network/committed transaction:** NOT TESTED; no transaction proof obtained.
4. **Face verification:** synthetic scenario records, not identity-provider evidence and not automatically registered in Fabric.

The PostgreSQL four-event chain passed recomputation; copied event edits/deletion failed. A privileged attacker could truncate a suffix or recompute a database-only chain unless an independently trusted head/anchor exists. Such protection was not verified. Concurrent append guarantees are source-derived from advisory locking, not load-tested.

### Source-confirmed Fabric defects

- Endorsed chaincode state and audit timestamps now use the proposal transaction timestamp. This addresses the wall-clock nondeterminism in source; multi-peer endorsement remains untested.
- Gateway submission now creates a Transaction and obtains `getTransactionId()` before `submit()`. The source API usage is corrected, but no SDK integration or committed network transaction was executed.
- Updated/transfer/verification records now omit the prior currentHash before calculating a replacement. A version-update integrity test was added but not run; deployed chaincode behavior and historical-version proof remain NOT TESTED.
- Gateway integrity verification now submits the chaincode transaction so its audit write can be committed. This source change needs network verification; no ledger commit was executed.
- MSP authorization is organization-wide rather than owner/resource-specific inside chaincode. Gateway ownership and direct network-member rights need additional threat modeling and tests.

### Vault

Source uses AES-256-GCM with random DEKs/nonces, GCM tags, document/owner AAD, local authenticated key wrapping or optional AWS KMS. These are implementation choices, not passed crypto tests. If the local master key is absent an ephemeral key is generated, making previously wrapped DEKs unusable after process restart. No demonstrated secure key rotation/revocation workflow exists.

Upload sequence is storage→possible Fabric write→database insert, without a transactional outbox/compensation. Failed insert may orphan ciphertext or committed assets. Pending blockchain upload is honestly indicated, but no demonstrated reconciliation completes the proof later.

Integrity route hashes ciphertext, decrypts and hashes plaintext, then separately asks Fabric to verify the self-hash of its own stored asset. It does not fetch on-chain encryptedHash/originalHash and compare to the actual file. Its blockchain flag must not be treated as file-vs-chain integrity proof. The UI bases its message on that flag rather than independent storage/original/chain statuses.

Revocation changes only the database status; the verify route does not reject revoked records. No document download/decrypt/preview/replace/version/history/delete service has been completed in the inspected path. On-chain wrapped-key blobs are encrypted keys, not exposed plaintext, but are still unnecessary immutable key material; store opaque references instead. Correlatable Auth UUIDs and storage paths also need minimization.

## 8. Missing and broken features

Priority missing/partial requirements include:

- Actual EAR/landmark/temporal blink engine, server randomized challenges and head-pose checks.
- Authorized face matcher/PAD; real biometric retention/deletion controls.
- Working operator passkey enrollment/login and consistent staff sessions across Express/RLS.
- Server-authorized identity proofs rather than client booleans/profile completeness.
- Claims/grievance/referral validated write paths; real preauthorization/settlement/resolution.
- Real authorized ABHA/Aadhaar identity-provider adapters (ABHA OTP is now only phone-possession proof; link records remain unverified).
- Full secure document lifecycle including content download/decryption, preview, replacement/version history, and on-chain revocation; file-vs-chain comparisons were added but not exercised.
- Runtime-verified deterministic and committed Fabric gateway/contract flow; source corrections exist but no network was available.
- Accurate QR reuse/expiry wording. Current SQL token validity uses card expiry, not the displayed five-minute/one-verification promise.
- A genetic/evolutionary optimization module if mandatory project scope is retained.
- Complete UI-driven, eight-role, API/security/performance/accessibility/restore evidence.

No missing provider was replaced with fake success. No UI page existence was promoted to functional PASS.

## 9. Security vulnerabilities and recommended verification

All unexecuted findings below are clearly marked **source/catalog confirmed, exploit NOT TESTED**. Severity reflects potential production impact, not a claim of an observed compromise.

| ID / Severity | Component and evidence | Impact | Correction | Verification needed | State |
|---|---|---|---|---|---|
| F-01 High | Six authenticated TRUNCATE/DDL grants, actual catalog/effective privilege evidence | SQL-level cross-owner deletion capability if execution surface exists; RLS cannot prevent TRUNCATE | Revoke unnecessary table-wide privileges | has_table_privilege across all public tables | Fixed; retest PASS |
| F-02 High | Express Supabase bridge had omitted the staff session/version required by live st_role; source fix now requires both | Prior behavior could give staff API authority without portal OTP session; fix not runtime verified | Require matching current Auth session, staff-session actor/version/expiry and fail closed | Added unit test expects invalid staff sessions to resolve no role; execute staff token before/after OTP and expiry | Source fix applied; verification pending |
| F-03 High | st_act e-KYC scores self-entered completeness; no cryptographic provider receipt | Unverified synthetic records can be treated as approved if used beyond demo | Isolate demo workflows; consume provider/session-bound verification receipts in server transaction | Direct submission without proof denied; valid one-use proof succeeds | Open |
| F-04 High | ABHA owner CRUD previously permitted verified status; client INSERT/UPDATE grants are now revoked and Edge persists pending only after consuming OTP and checking ownership | Prior direct verified-status forgery is blocked at the grant layer; no live API test | Keep verified status inaccessible without authorized provider proof | Direct PostgREST write denied; pending OTP-bound server write succeeds once | Source/privilege mitigation applied; Edge behavior not tested |
| F-05 High | File integrity route previously trusted a chain self-hash without comparing file commitments; comparison added in source | Incorrect integrity assurance under metadata/storage substitution if source fix fails | Compare on-chain owner/storage/encrypted/original hashes and file hashes | Substitute ciphertext or DB hashes and require explicit failure | Source fix applied; tests pending |
| F-06 High | Production now rejects local KMS without a valid configured key; AWS uses the SDK credential chain; rotation/revocation remain incomplete | Missing configured key fails startup instead of silently destroying decryptability; persistence/rotation not runtime tested | Use managed KMS and versioned persistent key references; rehearse restart/rotation/revocation | Restart/decrypt, rotate/decrypt, revoke/deny and cleanup tests | Source mitigation applied; lifecycle tests pending |
| F-07 Medium | Camera now mounts video before getUserMedia, retains tracks, stops on stop/error/unmount and cancels pending permission | Fixes the identified lifecycle issue in source; browser/device behavior is not verified | Preserve explicit stream cleanup on every transition | Permission denied/start/stop/unmount-during-request with tracks ended | Source fix applied; browser tests pending |
| F-08 Medium | CAPTCHA JSON exposes answer; rate lanes shared globally; differing lookup errors | Script automation, enumeration, shared-limit denial of service | Real bot protection + per-client/account limits and generic errors | Automated extraction/send abuse and multi-client quota isolation | Open |
| F-09 Medium | Aadhaar pepper falls back to rotating service key | Broken login after key rotation; unnecessary secret coupling | Dedicated versioned identity pepper, provider-bound synthetic-only labeling | Rotation without account lookup loss | Open |
| F-10 Medium | SQL approval remarks optional; client flags trusted | Missing accountable rejection reasons and weak proof semantics | Server validation for reasons/verification receipts | Direct blank-reason rejection must fail | Open |
| F-11 Medium | Document upload now checks signatures for allowed types; detailed API errors are hidden; access-log failures are still swallowed | Reduces simple MIME spoofing and error disclosure; archive/polyglot malware and missing audit events remain possible | Add robust file inspection and make audit persistence failures explicit with safe compensation | Spoofed MIME, malicious archive, storage failure and audit failure tests | Partial source mitigation; tests pending |
| F-12 Medium | Revoked-state verification and download now deny inactive records; DB revoke is still not anchored | Inconsistent lifecycle/access guarantees remain for other content routes and ledger evidence | Enforce active-state checks on every content route and commit revocation evidence | Revoke synthetic document, then attempt every read/download/verify API | Source guard applied; tests pending; chain revocation absent |
| F-13 Medium | st_check_ledger compares internal chain only | Suffix deletion/recomputation may escape verification | Trusted external head/checkpoint with retained sequence | Delete suffix in disposable DB and require checkpoint mismatch | Open |
| F-14 Medium | Profile current-password field ignored | Claimed step-up protection absent | Real recent-password proof or remove misleading gate and enforce server Auth policy | Wrong current password rejected; right one verified | Open |
| F-15 Low | QR UI claims five-minute/single-use while token lasts to card expiry | Users overestimate replay resistance | Implement actual short-lived one-use tokens or correct wording | Repeat token scan and expiry boundary tests | Open |

SQL injection, XSS, CSRF, deployed CORS, dependency vulnerabilities and full secret leakage checks are NOT TESTED. Selected parameterized queries and Helmet settings are not proof of global immunity. No government systems were attacked.

## 10. Visual comparison

**NOT TESTED.** No external reference page or local screenshot was obtained at matching viewport sizes. No assertion is made about pixel parity, mobile proportions, typography, positions, colors, spacing, images or original portal navigation. Required follow-up is an authorized public read-only reference capture and local desktop/mobile screenshots with image comparison and interactive keyboard testing. Source CSS alone cannot establish parity.

## 11. Optimization and evaluation

Repository search over JS/JSX/TS/TSX/Java found no genetic/crossover/mutation/Kappa/landmark/EAR engine implementation for the requested modules. The absence finding is bounded by that search and the active UI source reviewed; it is not an assertion about unknown external services.

Evolutionary computation, feasible/optimal solutions, constraint handling, min/max objectives, single/multi-objective fitness, population initialization, selection/crossover/mutation/convergence and healthcare optimization results are **FAIL for the supplied mandatory optimization scope**. A requirement owner could explicitly remove that scope, but this audit does not silently do so.

**Kappa: NOT APPLICABLE to the current synthetic scenario function or ordinary login/encryption.** There is no independently labeled classification dataset, confusion matrix, observed/expected agreement, precision/recall/F1 or Kappa measurement. When a genuine classifier is introduced, evaluation on an authorized held-out dataset becomes required; no metrics are invented here.

No page/API/search/file/ledger latency or concurrent-user benchmark was measured. Database assertion success is not a performance result.

## 12. Deployment readiness, fixes and acceptance decision

| Target | Decision | Reason |
|---|---|---|
| Local development | PARTIAL | Development entry points exist; this session did not start/build them; multiple API/database modes need alignment |
| Staging acceptance | FAIL | Mandatory biometrics/vault/authorization gaps plus missing current acceptance evidence |
| Authorized pilot | FAIL | High-severity controls and real identity/provider dependencies unresolved |
| Production | FAIL | No operational/security/restore/performance acceptance; incomplete mandatory functionality |

A root `vercel.json` now defines four Vercel services (SecureTrust Vite app, Express API, legacy Vite frontend, BIS Vite frontend) and routes `/api/*`, `/bis/api/*`, `/bis/*`, then the root SPA. The BIS frontend is built with `/bis/` as its base. The Java BIS API remains external and is addressed by runtime URL settings (`BIS_BACKEND_URL` for Express and `BIS_AUDIT_URL` for Java); there are no Vercel service bindings because no server-to-server calls target an internal Vercel service. This configuration and runtime adapter have not been validated by Vercel. It cannot fix Git repository import/history errors, and does not host Java, database, storage or Fabric.

### Preservation and applied fix

- Source code was modified for staff-session enforcement, ABHA proof handling, Fabric determinism/hash/transaction paths, document verification, file signatures, KMS startup safety, and sanitized document API errors. These changes have not been runtime tested or deployed.
- Prior report preserved verbatim; original ACL baseline remains at `audit/original/permission-baseline.md`; neither is a full database backup.
- Live SQL changes: removed authenticated TRUNCATE/TRIGGER/REFERENCES from six tables; granted narrow RLS-governed writes to claims/grievances/referrals; revoked authenticated INSERT/UPDATE on ABHA links so only the server can set linkage status. Privileges were rechecked. No rows were written/deleted, no reset/storage mutation/production deployment occurred.

### Remaining remediation order

1. Execute regression/API tests for the staff-session bridge, ABHA OTP-bound pending writes, restored RLS-limited claims/referral grants and document integrity/revocation checks.
2. Isolate synthetic e-KYC from real identity/eligibility claims; obtain authorized government identity-provider integrations before verified status is possible.
3. Implement and test server-bound biometrics with an authorized provider; do not promote EAR alone as PAD/identity proof.
4. Deploy isolated Fabric test network, execute the chaincode/gateway tests, observe genuine commits, and validate updated-document hashes against actual encrypted file bytes.
5. Complete authorized document download/decryption, preview, replacement/version history, on-chain revocation and failure compensation; validate persistent KMS recovery/rotation.
6. Run validated UI claims/grievance/referral submissions against synthetic accounts and test cross-user/unauthorized requests; operation grants alone are not workflow proof.
6. Fix camera ownership, operator passkey flow, Aadhaar resend, approval reasons, ignored password field, search controls and QR wording.
7. Provide disposable role accounts, browser/test execution, approved provider sandboxes, reference screenshots, restore environment and architecture diagram; execute the 73 NOT TESTED mapped items and all stated workflow sub-tests.
8. Re-run affected and regression suites, capture results/screenshots/commit IDs, update this matrix. Do not infer PASS from this document.

Confirmed source defects were not rewritten speculatively without a runtime/regression environment. The narrow database fix was feasible and retested; all other open fixes are identified rather than claimed complete. No fresh test suite was merely generated and passed off as execution.

### Final decision

**C. NON-COMPLIANT — NOT READY.** External government/biometric/SMS/Fabric infrastructure also requires authorization or configuration, but decision D alone would hide internal mandatory implementation defects. The application may be useful as a synthetic development demonstration; it has not met the supplied complete acceptance criteria and is not certified for staging, pilot or production.

**Artifacts:** [requirements matrix](audit/REQUIREMENTS_MATRIX.md), [executed database evidence](audit/DATABASE_EVIDENCE.md), [pre-hardening permission baseline](audit/original/permission-baseline.md), [preserved unsupported report](audit/original/AUDIT_REPORT.unsupported-original.md).
