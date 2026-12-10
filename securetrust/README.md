# PM-JAY SecureTrust

An independent, synthetic-data beneficiary portal. It is not an official PM-JAY, NHA or Government of India service. The interface is an original design; visual comparison to the official public portal and private workflow parity have not been verified.

## Application and environments

The new React/Vite application is entirely under `securetrust/`. The root package's `dev`, `build` and `start` scripts launch, build and preview it. Vite's output is `securetrust/dist`; serve that directory with SPA fallback to `index.html` for `/help`, `/verify`, `/auth/callback` and `/reset-password`. The repository's legacy app source is separate; `dev:legacy`, `build:legacy` and `start:legacy` retain the original entry points.

The linked Supabase project is for development and may contain other applications. The new objects are prefixed `st_`; the signup trigger and Auth project itself are shared. Existing Auth IDs receive only beneficiary profiles by default. Use separate Supabase projects for staging and production. Configure the two public values from `.env.example` in Vite's environment. No service-role key is needed in the browser. The development publishable key and URL are wired as preview defaults; always explicitly set both values on other deployments.

Auth uses email/password and PKCE. Register each host's exact `/auth/callback` and `/reset-password` URLs in Authentication > URL Configuration; do not change the Site URL to compensate for a missing callback. Configure email confirmation, SMTP, Auth rate limits, and a strong minimum password before exposing the app. Only the temporary PKCE verifier lives in session storage. The access and refresh tokens live in memory and refresh while the app is open; a hard reload signs the browser out locally. During email flows, open the link in the originating browser tab to retain the PKCE verifier.

## Synthetic workflow

1. Register or use an existing authorized test account. A new account is always a beneficiary regardless of the login tab.
2. Open Beneficiary records, create a test household, and submit a synthetic review.
3. A trusted database administrator bootstraps the first administrator by setting `public.st_profiles.role` to `admin` for an independently verified test account UUID. The public interface cannot create administrator accounts. Provision reviewer accounts separately; the administrator can set ISA/SHA roles and assign both to the household record ID.
4. ISA and SHA approve in order. The beneficiary can then issue a test card, view it, generate a signed QR and download a PDF. Generate the QR first to embed it in the PDF.
5. Scan the QR using a device camera app or paste the link in Verify QR. The public response is status only, never a person's name, reference, relationship or other private field.
6. Administrators and auditors can check the ledger and export individual audit pages. Administrators can also revoke cards and manage assignments. Staff roles are application test roles, not claims of official authority.

## Backend contract

The server-side backend is PostgreSQL RPC behind Supabase's Data API. Authenticated reads are scoped by RLS. Application callers have no direct write grants. Mutations resolve the current auth ID and stored role, independently of the UI.

| RPC | Access | Contract |
| --- | --- | --- |
| `st_act(action, target, value)` | Authenticated, then role/resource checked | `sample`, `support`, `submit`, `approve`, `reject`, `issue`, `revoke`, `role`, `assign`, `unassign`; returns affected UUID. A support ticket takes a message in `value`; a role assignment takes a profile UUID in `target`, role in `value`; record assignment takes a household UUID in `target`, staff UUID string in `value`. |
| `st_card_token(card)` | Authorized household readers | Returns a versioned HMAC token for an active test card. |
| `st_verify_card(token)` | Anonymous or authenticated | Returns `valid_test`, `invalid`, `expired`, `revoked`, `unknown`, or `unavailable`. Validly signed observations are counted per card, UTC hour, and status. |
| `st_check_ledger()` | Auditor and administrator only | Returns `{events, valid}` for the PostgreSQL hash chain. |

Database structure was applied directly to the linked environment and was not reset. [Security and release operations](SECURITY-RELEASE.md) documents passkeys, account recovery, consent-based testing, the catalog-driven migration export, and the staging release checks.

## Security and operational boundaries

- **Account takeover and insider access:** RLS isolates owners and staff assignments; approval-stage and mutation permissions are checked in PostgreSQL. Privileged accounts should be provisioned separately, with organizational MFA and access review before wider use. Role changes clear old assignments. Alternative sign-in is restricted to confirmed beneficiary accounts without enrolled, verified MFA.
- **Identity fraud and spoofing:** Synthetic workflows only. There is no Aadhaar/e-KYC, government eligibility, OTP/SMS or live face/liveness provider. The optional face-test camera preview is processed locally; no camera frames or biometric templates are uploaded or persisted. Do not submit real identity or medical information.
- **QR tampering and replay:** Tokens are HMAC-authenticated, expire, and check current revocation. They are intentionally reusable for passive verification and never authorize access to beneficiary records. The secret is generated in PostgreSQL and unavailable through the Data API. Production needs edge or gateway rate limiting, key rotation and an abuse-control policy. Receipt URLs place tokens in fragments rather than query strings.
- **Ledger compromise:** A transaction lock serializes hash-linked writes. Each event has a UUID, UTC timestamp, actor, action and target. The hash uses UTF-8 `sequence:prior:PostgreSQL jsonb text`. The chain detects local changes but a database owner can rewrite it; it is not a blockchain. A production audit design requires separately controlled checkpoint storage; no permissioned network adapter is deployed.
- **Files and retention:** The test PDF is rendered on demand in the authorized browser, not uploaded; there is no attachment storage. Define a retention schedule for records, logs and support before any expanded rollout. Store backups encrypted and limited to designated operators. Practice a restore to an isolated project, verify RLS and the audit chain there, and decide whether to restore (and protect) the old QR key or generate a new one and invalidate existing codes.
- **Release gates:** Require HTTPS, reviewed redirect URLs, restricted CSP and referrer policies, approved SMTP, monitoring of Auth/API errors and database locks, a reproducible schema export, dependency scanning, browser accessibility/E2E tests, and an approved rollback plan. Keep the last known-good frontend artifact for rollback; prefer compatible forward changes to database objects and verify snapshots before any restore. Do not use this build for real records or deploy it to production as-is.

## Verification record

`tests/database-workflow.sql` was executed on the linked PostgreSQL project and passed after fixing an ambiguous column name in the QR check counter. The transaction rolled back all fixtures. The test covered all eight roles, household/family persistence within the transaction, beneficiary isolation, anonymous denial, scoped operator access, forbidden privilege elevation and operator approval, ordered ISA/SHA review, issuance, QR signature tampering, expiry, unknown and revoked records, and deliberate ledger tamper detection. A separate catalog query verified that RLS is enabled on all ten `st_` tables, and neither anonymous reads nor direct authenticated updates are granted.

Browser navigation, build, visual parity, actual email delivery, accessibility automation, multi-session concurrency and production deployment were not executed in this development session. No success is claimed for those checks.
