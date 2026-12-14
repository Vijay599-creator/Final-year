# Requirements traceability matrix — 2026-12-13

**Decision: C. NON-COMPLIANT — NOT READY against the supplied mandatory scope.** This is a bounded independent review, not a completed browser acceptance campaign. 150 audit items below explicitly identify related sub-requirements; a row with multiple related sub-requirements does NOT imply each was executed. No PASS is awarded for source existence.

## Evidence and result conventions

- **D1:** live PostgreSQL 17.12 catalog inspection: 34 public tables, all RLS enabled; constraints, indexes, privileges, policies and function definitions inspected.
- **D2:** live storage catalog: private `secure-documents` bucket; zero storage policies; no bucket size/MIME restrictions.
- **T1:** executed SQL role-switch assertions: anon malformed QR inputs return `invalid`; anon beneficiary SELECT raises insufficient_privilege.
- **T2:** executed authenticated/no-JWT SQL role assertions: zero visible profile, beneficiary and document rows; `st_role()` null. This is NOT two-user JWT isolation testing.
- **T3:** before remediation, claims/grievances/referrals lacked INSERT; after scoped grants, claims/grievances INSERT and referral INSERT/UPDATE privileges were rechecked as true. No rows were written; caller-specific RLS behavior remains untested.
- **T4:** executed SQL recomputation: four current ledger events consistent; modifying event copies and deleting the first event in a CTE both fail integrity. Actual ledger unchanged.
- **T5:** executed anon SQL QR assertions: internally minted signed nonexistent ID returns `unknown`; one signature digit changed returns `invalid`. Signing secret/token not exported; no records created.
- **T6:** six-table ACL hardening executed; effective TRUNCATE/TRIGGER/REFERENCES rights across public tables are zero afterwards. T8 revoked authenticated ABHA INSERT/UPDATE; server-role writes retained.
- **S1:** `securetrust/src/main.jsx`, `portal-login.jsx`, `account-security.jsx`, `workspace.jsx`, client.ts, session.jsx.
- **S2:** `supabase/functions/securetrust-security/index.ts` (repository source; deployed revision NOT independently established).
- **S3:** `face-verification.jsx`: explicitly synthetic camera/scenario interface, no landmarks/EAR engine; repository search found no landmark/MediaPipe/eye-aspect/GA/Kappa implementation in JS/JSX/TS/TSX/Java.
- **S4:** `document-vault.jsx`, `backend/routes/documents.js`, `kmsService.js`.
- **S5:** `blockchain/chaincode/index.js`, `backend/services/fabricGatewayService.js`.
- **S6:** `backend/middleware/auth.js`, `backend/server.js`, bridge helper tests.
- **S7:** `claim-submit.jsx`, `grievance.jsx`, `abha.jsx`; live grants/policies compared with calls.
- **H1:** earlier conversation reported one Playwright spec passed. Current spec inspected, NOT rerun; not counted as current PASS. It bypasses enrollment/e-KYC form interactions through in-page RPCs and uses password test sign-in, not real OTP/FIDO2.
- **X:** no browser, shell, HTTP client runner, test runner, screenshot comparison, hardware or load-testing tool available in this session. Cannot execute affected checks.

Only PASS, FAIL, PARTIAL, NOT TESTED, NOT APPLICABLE are used. PARTIAL requires an identified implementation gap; NOT TESTED means no independent runtime conclusion. FAIL may be established by explicit missing implementation or executed negative evidence. No missing requirement is replaced with simulated success.

## A. Portal reconstruction and user interface (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| UI-01 | Landing page; header; navigation; announcements | S1 portal components | Source inventory only | NOT TESTED | No render or click evidence |
| UI-02 | Beneficiary/operator selection; login forms | S1 role controls | Source review only | NOT TESTED | No browser interaction |
| UI-03 | Mobile verification; OTP send/verify; CAPTCHA refresh | S1/S2 | Source review only | NOT TESTED | No SMS or CAPTCHA execution |
| UI-04 | Search interface; search-by; results; pagination | workspace Records | Source review only | NOT TESTED | No UI query execution |
| UI-05 | Scheme and sub-scheme selection affect search | Records uses uncontrolled selects without query filters | Source data-flow review | FAIL | Selections do not filter scheme/sub-scheme |
| UI-06 | State and district selection; available regions | Records state list only Maharashtra; district text filter | Source review | PARTIAL | Enrollment supports more states; search UI limited |
| UI-07 | Beneficiary details; family view; add/edit/remove forms | workspace Detail | Source review only | NOT TESTED | Persistence/permissions not exercised as users |
| UI-08 | e-KYC and authorized Aadhaar identity verification | S2; live st_act; synthetic self-linked hash | Source and deployed function review | PARTIAL | Profile completeness is not identity match; no UIDAI proof |
| UI-09 | Card generation; preview; download; QR generation | S1; CardDownload; H1 | Historical test inspected, no rerun | NOT TESTED | OTP PDF and actual QR image not exercised |
| UI-10 | Card status; delivery status | Workspace/fulfillment components | Source inventory only | NOT TESTED | No live fulfillment cycle |
| UI-11 | Help; FAQ; support submission; feedback | Help; Support form | Source inventory only | NOT TESTED | No dedicated feedback journey validated |
| UI-12 | Every button/form/modal/dropdown and navigation target | Route inventory S1 | No browser available | NOT TESTED | Exhaustive interaction inventory not executed |
| UI-13 | Original portal visual comparison: layout/position/colors/type/spacing/images/proportions | Reference URL supplied | No external website fetched | NOT TESTED | No matched screenshots; no parity claim |
| UI-14 | Desktop/mobile responsive layouts and usability | Styles exist | No viewport execution | NOT TESTED | No mobile or cross-browser evidence |
| UI-15 | Accessibility: keyboard/labels/focus/contrast/form errors/alternative biometrics | Labels, skip link, text-size control exist | Source review only | NOT TESTED | No axe, keyboard or screen-reader execution |

## B. Eight roles and approval controls (15 items)

All per-role login/dashboard/navigation/record/API/RLS/session/history tests below require real isolated sessions. The separate role matrix in AUDIT_REPORT.md is a **source-derived permission model**, not a passed isolation test.

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| ROLE-01 | Beneficiary: login/dashboard/navigation/allowed-denied actions/visibility/history | S1; st_role/st_can_read | Source review; T2 no-JWT only | NOT TESTED | No beneficiary JWT journey |
| ROLE-02 | Hospital PMAM: same per-role checks | workspace hospital tabs; st_staff_sessions | Source review | NOT TESTED | No verified hospital session |
| ROLE-03 | CSC: same per-role checks | CSC three-step login; role guards | Source review | NOT TESTED | No verified CSC session |
| ROLE-04 | Agency: same per-role checks | AgencyWorkspace; st_act fulfillment | Source inventory | NOT TESTED | No print/handover/delivery execution |
| ROLE-05 | ISA: same per-role checks | ReviewWorklist; live review_decision | Source/deployed SQL review | NOT TESTED | No ISA session |
| ROLE-06 | SHA: same per-role checks | Final review and deactivation | Source/deployed SQL review | NOT TESTED | No SHA session |
| ROLE-07 | Admin: same per-role checks including settings | Admin assignments and role form | Source review | NOT TESTED | Settings and authorized admin session not validated |
| ROLE-08 | Auditor: audit visibility and forbidden modifications | st_ledger read policy | Source and catalog review | NOT TESTED | No auditor JWT write attempts |
| ROLE-09 | Cross-user IDOR through URL/ID/body/API parameters | Owner/assignment predicates exist | T2 is not cross-user test | NOT TESTED | Need two beneficiaries plus unassigned staff |
| ROLE-10 | Public registration must not create privileged roles | Live st_enroll inserts default beneficiary | Trigger/constraint review only | NOT TESTED | No signup metadata escalation request executed |
| ROLE-11 | Backend session enforcement matches RLS; privilege escalation prevention | Express Supabase bridge now checks auth.sessions + st_staff_sessions actor/session/access_version/expiry before assigning a staff role | Source review; fail-closed role helper unit test added but not executed | PARTIAL | Live portal staff-session/API tests remain unexecuted; fresh package test run unavailable |
| ROLE-12 | Approval submission/assignment/pending/approver authorization | Live st_act and assignments | Deployed definition review | NOT TESTED | No complete request-to-review run |
| ROLE-13 | Approval/rejection/status transitions/history/audit/duplicate prevention | review_decision uses row lock and allowed statuses | Definition review | NOT TESTED | Concurrency and repeated decisions unexecuted |
| ROLE-14 | Rejection reason mandatory and server-validated | Live review_decision accepts null/blank remarks | Definition review | FAIL | UI reasons cannot substitute for backend validation |
| ROLE-15 | Operator/beneficiary verification must be a backend proof, not client booleans | st_act e-KYC scores name/gender/year; consent and portrait booleans accepted | Definition review | FAIL | Synthetic demo does not satisfy authorized verification |

## C. Supabase PostgreSQL and storage (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| DB-01 | Reachable Supabase PostgreSQL primary persistence | D1 project connection; client Supabase calls | Live SQL catalog query on PostgreSQL 17.12 | PASS | Does not prove every backend targets same DB |
| DB-02 | RLS enabled on every public application table | D1 | Count 34 public tables; zero without RLS | PASS | Enabled flag is not policy correctness |
| DB-03 | Anonymous beneficiary records blocked | T1 | SET LOCAL ROLE anon; SELECT denied | PASS | Tested at SQL role layer, not HTTP |
| DB-04 | No-JWT caller cannot see protected profile/beneficiary/document rows | T2 | SET LOCAL ROLE authenticated; all three counts zero | PASS | Real two-user authorization remains untested |
| DB-05 | Private document bucket | D2 | Live storage.buckets public=false | PASS | Object URL denial/decryption not exercised |
| DB-06 | Least-privilege browser destructive/DDL grants | D1/T6 | Before six TRUNCATE grants; after zero TRUNCATE/TRIGGER/REFERENCES | PASS | Fixed in this audit; no destructive request executed |
| DB-07 | Keys, relationships, unique IDs and index coverage | D1 constraints and pg_indexes | Live metadata inspected | PARTIAL | Basic keys exist; claims/grievance business checks and FK query indexes need work |
| DB-08 | UI writes have matching grants and policies | T3/T7; column-only claim/grievance submission, referral submission/status grants; existing RLS policies retained | Effective column privileges confirm allowed fields and deny status/approval/creator writes | PARTIAL | No UI submissions or authenticated RLS workflow executed; schema constraints still need business validation |
| DB-09 | Migrations and reproducible schema/bootstrap | backend SQL paths; multiple schema families | File inventory only | NOT TESTED | Fresh disposable migration/rebuild not executed |
| DB-10 | Transactions and concurrent writes | st_log advisory lock; review FOR UPDATE | Definition review | NOT TESTED | No parallel transaction execution |
| DB-11 | Persistence after refresh/logout/login and DB-to-UI propagation | Supabase calls; in-memory client auth | No browser execution | NOT TESTED | Reauthentication required after reload by design |
| DB-12 | Storage policy authorization and signed URL expiry | D2; no storage policies; server-key fetch | Catalog and S4 review | PARTIAL | Client access denied by default; signed document download not implemented |
| DB-13 | No frontend service-role/key leakage; deployed env protection | S1 publishable client; S2 server key | Reviewed selected source, no bundle scan | NOT TESTED | Cannot certify bundles/history/logs/secrets exposure |
| DB-14 | Backups, PITR and restore readiness | No management/restore execution tool | No restore performed | NOT TESTED | Permission snapshot is not a database backup |
| DB-15 | RLS cannot be bypassed by changing real user JWT or resource ID | D1 predicates | No HTTP/two-user tests | NOT TESTED | T2 covers missing identity only |

## D. Authentication, FIDO2 and Shamir (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| AUTH-01 | Passkey registration challenge/attestation/credential persistence | S2 SimpleWebAuthn server | Source review only | NOT TESTED | No actual or virtual authenticator |
| AUTH-02 | Passkey auth signature/user verification/credential ownership/session | S2 verifyAuthenticationResponse | Source review only | NOT TESTED | No ceremony executed |
| AUTH-03 | Challenge expiry and single-use; replay rejection | st_security_take DELETE with expiry/actor filter | Live definition review | NOT TESTED | No replay/expired ceremony request |
| AUTH-04 | Reject invalid origin and RP ID | S2 expectedOrigin/expectedRPID | Source review only | NOT TESTED | Need signed assertions for wrong origin/RP |
| AUTH-05 | Reject invalid/other-user credential; counters; multiple passkeys/removal | S2 ownership, counter update, revoke | Source review only | NOT TESTED | No credential isolation tests |
| AUTH-06 | Staff/operator passkey login and registration | S2 eligible defaults beneficiary; non-beneficiary management denied | Trace eligibility calls | FAIL | Operator passkey UI invokes beneficiary-only finish path |
| AUTH-07 | Mobile OTP/password/CSC send-verify/cooldown/attempt limits | S1/S2/st_mobile_otp_take | Source/deployed definition only | NOT TESTED | No real SMS, password or OTP requests |
| AUTH-08 | Aadhaar resend works with renewed CAPTCHA | BeneficiaryAadhaar send refreshes answer to empty; OTP screen has no CaptchaField | Source state-flow review | FAIL | Resend sends empty answer; user cannot enter new CAPTCHA there |
| AUTH-09 | Aadhaar ownership verified; pepper separate and rotation safe | S2 uses account-mobile OTP and fallback service-role pepper | Source review | PARTIAL | No UIDAI binding; service-key rotation changes derived lookup hashes |
| AUTH-10 | Session creation/refresh/logout/expiry/device-loss | S1 in-memory Supabase session; S2 issueSession | No runtime session tests | NOT TESTED | Refresh loses local session; cookie claim in old report false for portal |
| AUTH-11 | Shamir secret/share generation and configurable threshold/count | S2 split with secure random 32-byte secret | Source review only | NOT TESTED | No split/recombine executed |
| AUTH-12 | Shamir account binding/recovery restores session/no plaintext persistence | S2 proof hash + issueSession | Source/schema review only | NOT TESTED | No successful recovery or log scan |
| AUTH-13 | Insufficient/invalid/duplicate/reused shares rejected | S2 share parser, distinct set; st_recover | Source/deployed definition | NOT TESTED | No negative recovery requests |
| AUTH-14 | Shamir expiry/revocation/attempt limits/audit | st_recover lock/expiry/attempts/consumed | Definition review | NOT TESTED | No expired/revoked/locked kit execution |
| AUTH-15 | Password reconfirmation actually used before profile password change | Workspace Profile collects password but calls updateUser only | Source data-flow review | FAIL | Entered current password is ignored; backend Auth policy not tested |

## E. Mandatory face biometric/EAR/liveness (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| BIO-01 | Consent acceptance/rejection/withdrawal and record | S3 consent flag, retry; S2 consent version | Source review | PARTIAL | No explicit reject/withdraw action or verified camera privacy lifecycle |
| BIO-02 | Camera permissions/start/stop/unavailable/denied | S3 video node mounted before permission request; stream retained/stopped; pending requests cancelled on stop/unmount | Source review; no browser permission test | PARTIAL | Runtime denial/start/stop and camera-track shutdown remain untested; consent withdrawal not persisted |
| BIO-03 | Face detection and landmark engine | S3; repository search | Source absence inspection | FAIL | No engine in audited portal |
| BIO-04 | Left/right eye landmarks; positioning/confidence/quality/multiple faces | S3 static overlay | Source review | FAIL | Overlay is not landmark/quality detection |
| BIO-05 | Left-eye/right-eye/combined EAR mathematical calculation | S3 | Source review/search | FAIL | No EAR implementation |
| BIO-06 | Baseline calibration/threshold configuration/temporal smoothing | S3 | Source review | FAIL | No measurements/calibration pipeline |
| BIO-07 | OPEN→CLOSING→CLOSED→OPEN; closure duration | S3 | Source review | FAIL | No temporal blink state machine |
| BIO-08 | Random challenges; blink once/twice/close-and-reopen | S2 accepts scenario pass/fail | Source review | FAIL | Client chooses synthetic outcome |
| BIO-09 | Look left/right/straight head movement | S3 | Source review | FAIL | No head-pose challenge processing |
| BIO-10 | Backend challenge validation/expiry/replay/session binding | S2 face_run | Source review | FAIL | No evidence-bound face challenge service |
| BIO-11 | Separate real authorized face matching provider | S2/S3 explicitly synthetic | Source review | FAIL | No configured matching adapter in active flow |
| BIO-12 | Real PAD provider and attack handling | S2/S3 | No PAD attack tests | FAIL | Missing implementation; not a failed measured PAD accuracy test |
| BIO-13 | Static photo/screen/prerecorded/video/replayed evidence attack tests | No configured actual provider | No camera/attack execution | NOT TESTED | Never infer resistance from synthetic pass |
| BIO-14 | Raw/template retention/encryption/consent/deletion/access audit | No-upload synthetic trials only | Source/catalog review | PARTIAL | Genuine biometric lifecycle absent; synthetic history not biometric compliance |
| BIO-15 | Persist real result, register blockchain proof, failure/retry | st_face_trials stores synthetic_pass/fail; no Fabric call in face_run | Source/deployed schema review | FAIL | Synthetic result cannot satisfy real biometric proof |

## F. Encrypted document vault (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| DOC-01 | Authenticated authorized upload/encrypt/store/metadata path | S4 owner filters/multipart/server encryption | Source review only | NOT TESTED | No upload or external backend invocation |
| DOC-02 | File type/size validation before storage | S4 Multer 10MB/MIME allowlist plus server-side PDF/image/Word signature checks | Source review; no upload abuse test | PARTIAL | OOXML archive inspection and malicious-file scanning are absent; deployed route not exercised |
| DOC-03 | AES-256-GCM/secure DEK/unique nonce/auth tag/AAD | S4 crypto.randomBytes/createCipheriv | Source review only | NOT TESTED | No actual encrypt/decrypt/tampered-tag test |
| DOC-04 | Envelope wrapping/key references/no plaintext keys | S4 local/AWS implementations | Source review only | NOT TESTED | No KMS request or key-exposure test |
| DOC-05 | Persistent KEK, rotation, revocation, secure error cleanup | S4 production now rejects local provider without a valid persistent key; DEKs wiped in finally; AWS uses provider credential chain | Source review; crypto tests not executed | PARTIAL | KMS rotation/revocation and restart recovery remain unverified; local provider still permitted with configured secret |
| DOC-06 | Private Supabase ciphertext storage and unauthorized object denial | D2; server storage calls | Catalog privacy only; no HTTP object test | NOT TESTED | Bucket property alone not URL access evidence |
| DOC-07 | Original and encrypted SHA-256 recalc/compare | S4 verify downloads/decrypts/hashes | Source review only | NOT TESTED | No stored object or modified copy test |
| DOC-08 | File-vs-blockchain commitment equality | S4 now fetches on-chain document and compares owner, storage ref, encrypted/original hashes against database and self-hash verification | Source review; no Fabric/file tamper test | PARTIAL | No network commit or substituted-file test executed |
| DOC-09 | Every successful upload gets committed blockchain registration | S4 returns active document with committed=false | Source trace | PARTIAL | Pending accepted; no visible retry/outbox guaranteeing registration |
| DOC-10 | Pseudonymous owner and protected storage reference on chain | S4/S5 passes auth UUID/path/raw digest and wrapped-key blob | Source review | PARTIAL | Correlatable metadata; wrapped key material on immutable chain |
| DOC-11 | User download/decrypt/preview | Owner-authenticated download endpoint fetches ciphertext privately, checks encrypted and original hashes, decrypts server-side, returns attachment; vault download action added | Source review only; no API/storage round trip | PARTIAL | Preview absent; runtime authorization, hash-tamper, download and browser behavior not tested |
| DOC-12 | Replace creates new version; view immutable history | S5 chaincode update only, no vault replace UI/route | Source trace | FAIL | End-user version lifecycle absent |
| DOC-13 | Revoke denies access and updates blockchain; expiry/deletion | S4 verify now rejects non-active records before content checks; revoke remains DB-only | Source review; no revoked-document API test | PARTIAL | On-chain revocation, download authorization and expiry/deletion flow remain missing |
| DOC-14 | View proofs/versions/access history and accurate separate indicators | Vault has upload/details/download/verify/revoke; result now requires full integrityStatus | Source review only | PARTIAL | Proof history/version UI missing; no browser test |
| DOC-15 | Atomic upload/storage/DB/chain failure recovery and audit | S4 storage→chain→DB; access log exceptions swallowed | Source failure-path review | PARTIAL | Orphaned objects/chain records possible; no compensation demonstrated |

## G. Blockchain, ledger and QR (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| BCQR-01 | Actual PostgreSQL event hashing/sequence/prior links | st_log/st_check_ledger; T4 | Recompute four actual events | PASS | This is a PostgreSQL hash chain, not consensus blockchain |
| BCQR-02 | Detect modified historical event and deletion | T4 | Modify CTE copies; delete first copy; both false | PASS | No production tampering; suffix truncation/external anchoring not tested |
| BCQR-03 | Concurrent append integrity/canonical serialization/actor/time | st_log advisory lock and jsonb serialization | Source definition only | NOT TESTED | No concurrent append/independent serializer execution |
| BCQR-04 | Real permissioned Fabric network/consensus/committed transactions | S5 source and scripts | No network invocation | NOT TESTED | No observed peer/orderer/commit evidence |
| BCQR-05 | Fabric deterministic endorsement timestamps | Chaincode state/audit timestamps now use ctx.stub.getTxTimestamp() | Source review; chaincode tests not executed | PARTIAL | Determinism change requires test execution and Fabric endorsement validation |
| BCQR-06 | Fabric transaction identifier retrieval | Gateway now creates a Transaction and reads its ID before submit | Source review; no Fabric SDK integration test executed | PARTIAL | Commit status and returned ID require live SDK/network verification |
| BCQR-07 | Hash calculation stable over version updates/transfers | Document/version-transfer and verification-event updates now omit prior currentHash before hashing | Source review; added update integrity test not executed | PARTIAL | Test execution and full Fabric history/version validation remain pending |
| BCQR-08 | Full audit-history verification/revocation/no unnecessary personal data | S5 MSP-only checks; raw owner IDs/path/key refs | Source review | PARTIAL | No complete chain audit endpoint/revocation; privacy and ownership gaps |
| BCQR-09 | Malformed QR rejected server-side | T1 | anon st_verify_card invalid inputs | PASS | Database endpoint only |
| BCQR-10 | Cryptographic forged/modified QR rejected | T5 | anon modified HMAC digit returns invalid | PASS | No image scanner/browser test |
| BCQR-11 | Correctly signed unknown record safely classified | T5 | anon signed nonexistent synthetic ID returns unknown | PASS | No real beneficiary data exposed |
| BCQR-12 | Valid/expired/revoked QR; unavailable service | Live function branches; H1 | Source review; no fresh fixture tests | NOT TESTED | All four need isolated runtime fixtures |
| BCQR-13 | Unique IDs/expiry/revocation/privacy/history | Card UUID; status-only RPC result; qr_checks | Definition review | NOT TESTED | Real repeated scans/history not executed |
| BCQR-14 | Replay/single-use semantics accurately disclosed | st_card_token expires at card expiry; UI says five minutes/one verification | Definition and copy comparison | FAIL | Actual tokens reusable until card expiry; UI promises stronger protection |
| BCQR-15 | QR/face/workflow events anchored to real blockchain | st_log SQL; face_run no Fabric; QR SQL aggregate | Source trace | PARTIAL | Not all modules feed a common real blockchain |

## H. Healthcare services and external adapters (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| HEALTH-01 | User profiles/operators/role mgmt/identity references | S1/D1 | Source/catalog review | NOT TESTED | No CRUD or staff provisioning journey |
| HEALTH-02 | Authorization RBAC/resource ABAC/policy engine | st_role/st_can_read/assignments; S6 mismatch | Definition review | PARTIAL | Resource predicates exist, inconsistent Express session enforcement |
| HEALTH-03 | Beneficiary e-card/profile/eligibility/live BIS adapter | Synthetic workflows; separate Java module | Source inventory | PARTIAL | No authorized government eligibility/BIS transaction |
| HEALTH-04 | Hospital directory/search/filter/profile | HospitalSearch; st_hospitals | Source/catalog inventory | NOT TESTED | No search/filter/profile UI execution |
| HEALTH-05 | Hospital geo/location/maps integration | No verified geo service | No external calls | NOT TESTED | Cannot claim live geographic mapping |
| HEALTH-06 | Claims submission | S7/T3 | INSERT privilege false | FAIL | Current client insert blocked before policy evaluation |
| HEALTH-07 | Claim tracking/preauthorization/settlement/TMS adapter | Claims components and table | Inventory only | PARTIAL | Synthetic tracking; authorized TMS/preauth/settlement not established |
| HEALTH-08 | Grievance registration | S7/T3 | INSERT privilege false | FAIL | Current client insert blocked |
| HEALTH-09 | Grievance tracking/CGRMS/resolution/notifications | Tracking component/table | Inventory only | PARTIAL | No authorized CGRMS case lifecycle validated |
| HEALTH-10 | ABHA link/create/unlink server proof | Edge action now consumes caller-bound OTP, checks beneficiary ownership, and writes pending/unverified status; authenticated direct INSERT/UPDATE revoked | Live grants checked; source review only | PARTIAL | No authorized ABHA provider; no edge runtime test; direct owner unlink remains allowed |
| HEALTH-11 | Real authorized ABHA/Aadhaar identity providers | S2 synthetic hash link; synthetic ABHA wording | Source review | PARTIAL | No authorized identity binding demonstrated |
| HEALTH-12 | SMS provider/templates/delivery | MSG91 request S2 | Source review only | NOT TESTED | Secret presence/delivery receipts not inspected; no paid SMS sent |
| HEALTH-13 | Email/in-app notifications/alerts/templates | Supabase email forms; security alerts | Source inventory | NOT TESTED | No inbox or delivery/webhook evidence |
| HEALTH-14 | Referral creation/accept/reject/completion | S1 referral components; T3 | INSERT false; catalog UPDATE absent | FAIL | Permitted RLS policies lack required grants |
| HEALTH-15 | PPD/BIS/TMS/CGRMS/Maps live authorization; supplied architecture diagram parity | No architecture diagram attached; sources span demos | No external government requests | NOT TESTED | Need authorized sandbox credentials and diagram; never probe government systems |

## I. Optimization, testing, performance and evaluation (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| QA-01 | Evolutionary module/possible-feasible-optimal solutions | Repository search no algorithm match | Source search | FAIL | No demonstrated optimization module for declared requirement |
| QA-02 | Constraints/min/max/single and multi-objective fitness | No optimization implementation found | Source search | FAIL | No evaluator/constraint model |
| QA-03 | Population/selection/crossover/mutation/convergence/results | No optimization implementation found | Source search | FAIL | No algorithm execution or convergence evidence |
| QA-04 | Hospital/resource/wait-time/cost/efficiency optimization use cases | Not implemented in audited portal | Source search | FAIL | Ordinary hospital filters are not optimization |
| QA-05 | Kappa/confusion matrix/precision/recall/F1/dataset | Synthetic outcomes, no evaluated classifier | Applicability review | NOT APPLICABLE | No classifier dataset; not meaningful for login/encryption; reassess with real model |
| QA-06 | Existing unit/integration/API/DB/security/browser/E2E suites | 10 backend top-level test files; BIS specs; one portal E2E | File inventory + H1 inspection, not execution | NOT TESTED | No current runner results; prior report suite count wrong |
| QA-07 | Complete UI-driven acceptance vs RPC setup | H1 uses password helper + RPCs for enrollment/e-KYC | Test-source review | PARTIAL | Does not exercise actual OTP, FIDO2 or verification form |
| QA-08 | Page load/API/DB/search latency | No timing run | No execution | NOT TESTED | No environment or measured benchmark |
| QA-09 | Upload/download/ledger performance | No storage/network timing run | No execution | NOT TESTED | Four-event SQL integrity check is not performance benchmark |
| QA-10 | Concurrent users and DB writes | No load generator | No execution | NOT TESTED | No load/concurrency measurements |
| QA-11 | Network interruption/retry/failure recovery | Error branches exist | Source only | NOT TESTED | No disconnected/retry scenarios |
| QA-12 | Session expiration and recovery after failure | Supabase/session handlers | Source only | NOT TESTED | No expiry/refresh/failure execution |
| QA-13 | Accessibility keyboard/screen reader/contrast/focus/mobile | UI controls exist | No browser execution | NOT TESTED | No measurement or accessibility acceptance |
| QA-14 | Dependency vulnerabilities/build/typecheck/lockfile install | package declarations only | No package scanner/build execution | NOT TESTED | Cannot assert clean dependencies or successful compilation |
| QA-15 | Local/staging/pilot/production deployment configuration and restore rehearsal | Express serves frontend/dist; root builds securetrust/dist | Source review | PARTIAL | Multiple deployment modes; no boot/build/restore evidence |

## J. Security, complete workflows, fix and retest (15 items)

| ID | Requirement / explicit sub-requirements | Implementation evidence | Test performed | Result | Gap |
|---|---|---|---|---|---|
| SECWF-01 | SQL injection/input validation | Bound queries; server validators in inspected paths | Source review only | NOT TESTED | No injection testing across all endpoints |
| SECWF-02 | XSS/CSP/CSRF/CORS | Helmet/CORS; separate portal origin config | Source review only | NOT TESTED | No HTTP headers or browser exploit tests |
| SECWF-03 | Token exposure/session weaknesses/secret/log leakage | In-memory JS tokens; server service key | Selected source review | NOT TESTED | No deployed bundle/log/history scan; HttpOnly is not portal architecture |
| SECWF-04 | Rate limiting/CAPTCHA/OTP abuse/enumeration | S2 global lanes; CAPTCHA returned as JSON; differing Aadhaar errors | Source review | PARTIAL | Script can read CAPTCHA answer; no client-IP lane; enumeration/DoS concerns |
| SECWF-05 | Unsafe uploads/storage/encryption/key-management attacks | S4/D2 | Source/catalog review only | NOT TESTED | MIME spoof/revocation/ciphertext attack runtime tests absent |
| SECWF-06 | WebAuthn replay and Shamir abuse attack tests | S2 checks exist | No signed assertion/recovery execution | NOT TESTED | No hardware/virtual authenticator or isolated kits |
| SECWF-07 | Biometric privacy/spoof attacks and blockchain tampering | S3/S5/T4 | Only ledger CTE tamper executed | PARTIAL | No genuine biometric/PAD evidence; no Fabric tamper test |
| SECWF-08 | Workflow A complete beneficiary (18 steps) | H1 partial historical; S1–S4 | Not rerun | NOT TESTED | FIDO2/recovery/vault/download steps unexecuted or incomplete |
| SECWF-09 | Workflow B face (13 steps) | S2/S3 synthetic only | Source flow trace | FAIL | Landmark/EAR/random/backend/PAD/match/ledger pipeline absent |
| SECWF-10 | Workflow C vault (14 steps) | S4/S5 partial implementation | Source route trace | FAIL | No user download/preview/version lifecycle; no runtime tamper round trip |
| SECWF-11 | Workflow D operator/approver (9 steps) | st_act transitions; S6 | No isolated role sessions | NOT TESTED | Submit/approve/reject/forbidden requests not executed |
| SECWF-12 | Workflow E admin/auditor (9 steps) | S1 SQL audit and role controls | No isolated role sessions | NOT TESTED | Auditor read-only and admin settings not executed |
| SECWF-13 | Preserve original/recoverable baseline before modifications | Original report copied; source unchanged; ACL baseline saved | File preservation + baseline review | PASS | Not a full DB backup or tested Git restore |
| SECWF-14 | Safe fixes, data preservation, affected regression retest | T6 ACL changes only; no application row writes | Effective privilege + retained CRUD checks | PASS | Broader regression cannot run here; confirmed source defects remain open |
| SECWF-15 | No reset/destructive tests/production deploy/cost/real PII exposure | Audit queries + CTE copies; no SMS or deploy | Operation log reviewed | PASS | Evidence restricted to configuration/aggregate/synthetic inputs |

## Completeness limits

The 150 items cover the named requirement families and explicitly list related sub-requirements (for example all eight roles each require login/navigation/session/API/RLS/history tests). They are NOT 150 executed tests, nor an exhaustive observed inventory of every UI control or every endpoint. Uninspected Java/legacy modules, every page/button/modal and dependency/deployment configuration remain NOT TESTED. There is no supplied architecture diagram to validate. Execution limitations prevent a full acceptance audit; this document records that gap instead of certifying it.
