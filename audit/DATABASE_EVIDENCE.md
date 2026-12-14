# Executed database evidence — 2026-12-13

Collected through the connected database query interface, not through browser HTTP. Baseline repository commit: a80892aef66d6963f8c18a67cc696bf05f715bef. Database date used; no machine clock guessed.

## Environment and configuration queries

- `current_date`: 2026-12-13.
- `server_version`: 17.12.
- `pg_tables` public count: **34**.
- Public tables with rowsecurity=false: **0**.
- Storage policies in pg_policies: **0**.
- Bucket `secure-documents`: public=false; file_size_limit=null; allowed_mime_types=null.
- No object paths, account records, secrets, recovery shares, phone numbers or signing keys exported.

## Public table inventory

`demo_card_status`; `digitrust_audit`; `digitrust_audit_head`; `digitrust_profiles`; `digitrust_qr_key`; `digitrust_qr_token`; `digitrust_requests`; `st_abha_links`; `st_assignments`; `st_beneficiaries`; `st_card_downloads`; `st_card_shares`; `st_cards`; `st_cases`; `st_claims`; `st_document_access_events`; `st_face_trials`; `st_grievances`; `st_hospitals`; `st_ledger`; `st_members`; `st_mobile_otps`; `st_passkeys`; `st_profiles`; `st_qr_checks`; `st_recovery_kits`; `st_referrals`; `st_requests`; `st_secure_documents`; `st_security_challenges`; `st_security_limits`; `st_signing`; `st_staff_sessions`; `st_support`.

All public/storage policies were read. Public primary keys, foreign keys, unique/check constraints and selected query indexes were read. These are catalog inspections, not complete functional tests.

## T1 — Anonymous malformed QR and protected read

Executed a DO block with `SET LOCAL ROLE anon` inside the transaction:

1. Assert `st_verify_card('not-a-token') = 'invalid'`.
2. Assert `st_verify_card('st1.malformed') = 'invalid'`.
3. Attempt beneficiary SELECT and require `insufficient_privilege`.
4. Reset role. Any unexpected result raises an exception.

**Observed:** query succeeded; all assertions passed. No row mutation. This is SQL-role evidence only, not a browser/API response test.

## T2 — Authenticated role without JWT claims

Executed a DO block as authenticated, asserting auth.uid() is null, visible row counts on st_profiles/st_beneficiaries/st_secure_documents are all zero, and st_role() is null.

**Observed:** query succeeded; all assertions passed. It does NOT establish isolation between real signed-in users; an empty table can also satisfy a zero-count assertion. No fixtures were inserted to make that inference.

## T3 — Write-path grant mismatch (before remediation)

Queried has_table_privilege for all public tables and executed no-row claims SELECT FOR UPDATE requiring insufficient_privilege under authenticated.

**Observed before remediation:** authenticated INSERT=false for st_claims, st_grievances, st_referrals; protected claims locking/update permission denied. Related UI uses direct insert on claims and grievances. Referral INSERT/UPDATE policies exist, but operation grants did not. This proves a permission blocker before an owned-row check. No INSERT/UPDATE on actual data was attempted.

## T4 — Actual PostgreSQL hash-chain recomputation

Recomputed the exact `st_check_ledger` predicate (position, prior link and digest over position:prior:event::text) as privileged read-only SQL, without exporting event contents:

| Scenario | Events | Integrity valid |
|---|---:|---|
| Current actual chain | 4 | true |
| Event payloads changed in CTE copies | 4 | false |
| First event removed in CTE copy | 3 | false |

No historical record was actually updated/deleted. No concurrent writers tested. This does not prove detection of a removed suffix or a fully recomputed chain; no external trusted head was verified. The admin/auditor st_check_ledger HTTP/RPC permission path was not executed as an actual role account.

## T5 — Cryptographic QR rejection under anon

A DO block first checked a fixed synthetic UUID was absent. It constructed a token inside the database with the existing st_sign helper, without returning the key or token. Under anon it asserted:

- Correctly signed nonexistent synthetic card -> `unknown`.
- Last signature hex digit changed -> `invalid`.

**Observed:** succeeded. Neither branch writes qr_checks because it returns before finding a real card. No card fixtures created and no real records inspected. No valid/expired/revoked/unavailable cases were tested.

## T6 — Applied least-privilege hardening and regression checks

Before: authenticated had TRUNCATE/REFERENCES/TRIGGER on six tables. Preserved baseline: `original/permission-baseline.md`.

Executed one REVOKE removing those three privileges on st_abha_links, st_card_shares, st_document_access_events, st_hospitals, st_requests, st_secure_documents. No schema reset or row mutation.

After: effective authenticated TRUNCATE tables=0; TRIGGER tables=0; REFERENCES tables=0 across all public tables.

Retained operation grants:

| Table | authenticated | anon |
|---|---|---|
| st_abha_links | SELECT, INSERT, UPDATE, DELETE | none |
| st_card_shares | SELECT | none |
| st_document_access_events | SELECT | none |
| st_hospitals | SELECT | SELECT |
| st_requests | SELECT | none |
| st_secure_documents | SELECT | none |

RLS policies unchanged. service_role grants unchanged. No TRUNCATE statement was executed. TRUNCATE is not a standard PostgREST table CRUD operation, so the observed privilege is a database least-privilege defect, not a demonstrated public REST table-wipe exploit.

## T7 — Restored least-privilege grants for existing RLS-scoped workflows

Initially restored operations using table-level grants, then narrowed them immediately to column-level least privilege, preserving the existing RLS policies:

- Claims INSERT only on `beneficiary_id, member_id, claim_type, hospital_name, hospital_id, admission_date, discharge_date, amount_claimed, remarks, claim_reference`.
- Grievance INSERT only on `beneficiary_id, category, subject, description, priority`.
- Referral INSERT only on `beneficiary_id, from_hospital_id, to_hospital_id, reason`; UPDATE only on `status`.

The related policies restrict claims/grievances to beneficiary ownership. Referral policies constrain hospital role, assignment/record access, source/destination hospital and status transitions; the transition trigger remains in place. No sequence grants were needed because IDs use UUID defaults.

**Post-change column privilege assertion:** allowed claim beneficiary INSERT=true, claim amount_approved/status INSERT=false; allowed grievance subject INSERT=true, resolution/status INSERT=false; allowed referral reason INSERT=true and status UPDATE=true; referral creator INSERT/UPDATE=false. No application rows were written; no user-identity/RLS workflow was exercised. These catalog assertions prove reserved fields are not grantable through the client role, but do not prove the forms succeed.

## T8 — ABHA status-write protection

Revoked `INSERT` and `UPDATE` on `public.st_abha_links` from `authenticated`. Existing SELECT/DELETE access and RLS policies were left unchanged; the server-only `service_role` retains INSERT/UPDATE. A post-change privilege query observed client INSERT=false, UPDATE=false, SELECT=true, DELETE=true, and service-role INSERT=true. No real ABHA record was written or removed.

## Not executed

Browser interactions; public REST requests; real JWT identity isolation; signup; password/OTP/FIDO2/Shamir; real document objects; Fabric commits; Java/Express processes; build; unit/integration/E2E suites; dependency scanner; screenshot/axe/performance/load/restore tests. No available tool can execute those in this session. Historical conversational test output is not substituted for a current run.

## Additional source fixes after database checks

- Express Supabase staff-role resolution now requires a live `auth.sessions` + `st_staff_sessions` match, current profile access version, expiry and mobile verification, aligned to the portal's SQL role gate. The Supabase user endpoint validates the access token before the decoded `session_id` is used as a lookup value. No live staff session/API test was executed.
- ABHA link/create now consumes OTP server-side, checks caller ownership, and persists only pending/unverified metadata. Direct authenticated INSERT/UPDATE grants were revoked. This establishes phone possession, not ABHA identity; no authorized ABDM provider or Edge runtime test exists.
- Document verification rejects revoked records, compares file-derived hashes and database commitments to a fetched Fabric asset, and only reports verified if storage, original content, chain self-integrity, and on-chain commitments all match. An authenticated download endpoint decrypts only after matching encrypted and original hashes; the vault UI exposes a download action. File signature checks, sanitized API errors, and production local-KMS key requirements were added. None of these backend changes were executed against API/storage/Fabric tests.
- Fabric chaincode timestamps now use proposal timestamps; asset updates omit the previous `currentHash` from the object before calculating the new hash; gateway submission reads transaction ID from the created transaction object. A chaincode version-update integrity test and fail-closed bridge unit test were added but **not executed**. These source changes are not proof of successful Fabric endorsement or commit.

No destructive operation, reset, external government call or production deployment was performed.
