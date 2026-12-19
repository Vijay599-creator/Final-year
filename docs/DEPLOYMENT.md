# Private staging and deployment setup

## Database

Use MySQL 8.0 with a dedicated runtime account. Supply `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` through the deployment environment. Use a separate migration account for DDL.

For an existing database, record the version, MySQL target, SQL files previously applied, and actual schema definitions. Check `users.id` and `qr_tokens.id` for compatible `CHAR(36)` definitions, storage engines, collations, and indexed referenced keys. If `qr_verifications` already exists, compare its actual definition with the migration. A successful `CREATE TABLE IF NOT EXISTS` alone cannot detect schema drift.

Create a restricted, consistent backup of the target, including schema, data, triggers, routines, and events. Restore it to an isolated MySQL instance and compare table inventories and representative records. After approval, apply `backend/database/migration_qr_verification.sql`. Verify the primary key, unique `qr_token_id`, composite `(operator_id, verified_at)` index, both foreign keys, source-row counts, and the absence of orphan verification rows. The foreign keys restrict deletion of referenced rows. Keep the verified backup for the agreed rollback window. For fresh staging, use the [README migration order](../README.md#quick-start).

## Audit-chain migration

For existing databases, schedule a maintenance window and stop legacy app writers. Back up and restore the database into an isolated MySQL instance first. Check the restored ledger's links and digests and check for duplicate anchors using `SELECT event_id, COUNT(*) FROM audit_blocks GROUP BY event_id HAVING COUNT(*) > 1`. Investigate damaged history or duplicate anchors before migrating. Retain the original records and the backup.

Apply `backend/database/migration_audit_chain_integrity.sql` once after the earlier migrations. Confirm that historical block hashes are unchanged and have digest version 1, that `audit_chain_head` contains exactly one row matching the last block (or the genesis value for an empty ledger), and that `audit_blocks.event_id` is unique with a restrictive foreign key. DDL commits independently in MySQL. Inspect the actual schema before retrying after any migration error.

Grant the runtime account `SELECT, INSERT` on `audit_log` and `audit_blocks`, and `SELECT, UPDATE` on `audit_chain_head`. Use a separate account for the migration and avoid schema-wide write grants that override the audit permissions. Verify the chain using an active auditor or administrator. If historical events are awaiting anchors, use **Anchor pending events** as an administrator in batches of up to 200 and verify again. Verification reads a consistent snapshot. Each v2 block covers the entire stored event and verifies against the local chain head. For legacy v1 blocks, preserve the deployment's historical timestamp interpretation. Their original digest covers account, event type, authentication method, and event time, together with the event ID.

The MySQL ledger provides local tamper evidence under its database trust boundary. For verification across independently administered systems, retain checkpoints outside that boundary.

## Protected file and session upgrade

With the target backed up, apply `backend/database/migration_recovery_files.sql` after the earlier migrations. Verify the composite foreign key to `recovery_enrollments` and grant the runtime account `SELECT, INSERT` on `recovery_files`. Existing recovery rows remain compatible. Retain an original copy of enrolled files according to your approved retention policy.

Release the frontend and backend together. The frontend requests cookie-mode session responses and clears its previous browser storage keys. Existing refresh cookies can be rotated to the new session linkage. Existing bearer access tokens require refresh or a fresh sign-in. Logout revokes the database session row. Keep frontend and API on the same approved HTTPS origin.

## Mobile sign-in checks

For local development on the machine running the app, start Express on port 3001 and Vite on port 5173. Use `http://localhost:5173/` with RP ID `localhost` and allow that exact origin. A phone's `localhost` points to the phone itself. To test on a separate device, use an approved, reachable HTTPS address. Configure the exact HTTPS origin in `WEBAUTHN_ORIGINS` and `CORS_ORIGIN`, set `WEBAUTHN_RP_ID` for the hostname, and enroll the passkey at that address.

For an existing test database, inspect the installed schema and verify a backup restore before applying `backend/database/migration_otp_attempt_limits.sql` with approval. Confirm that `otp_challenges.failed_attempts` is present and existing rows were preserved. Release the backend and frontend together and check `/ready`.

1. **Password.** In the beneficiary portal, select **Password** and use the registered mobile number and the password set at registration. This route uses the existing session and account lockout controls. It accepts a national number or a number with the `+91` prefix.
2. **SMS.** Set `MSG91_AUTH_KEY` in the deployment secret manager and set `MSG91_TEMPLATE_ID` to the approved MSG91 OTP template ID. Allow HTTPS to `control.msg91.com` on the deployment network. Restart the application with those settings, then test on an approved registered number. The app sends its generated code to the provider and verifies that same code locally. Redact the mobile number and OTP query parameters in network and provider logs. HTTP 503 from the request endpoint means delivery configuration is missing. A generic response for a configured service confirms receipt of the request, and a `delivery_failed` audit reason indicates the provider request failed. Confirm handset delivery separately.
3. **Passkey.** Open the exact HTTPS address configured in `WEBAUTHN_ORIGINS` and `CORS_ORIGIN`. The `WEBAUTHN_RP_ID` must match its hostname or approved parent domain. Select the matching beneficiary or staff portal. The sign-in flow requires authenticator user verification. If the old credential belongs to another address, lacks a matching database entry, or cannot be discovered by the sign-in screen, use the account password and register a new passkey under **Passkey settings** on the intended address.

## Keys and HTTPS

Set `NODE_ENV=production`, `PORT`, and `BIND_HOST` for the chosen network layout. Use `BIND_HOST=127.0.0.1` and `TRUST_PROXY=loopback` behind a reverse proxy on the same host. For other layouts, trust only the actual proxy addresses and configure that proxy to overwrite client-supplied forwarding headers. Set `CORS_ORIGIN` and `WEBAUTHN_ORIGINS` to the exact approved HTTPS origin and set `WEBAUTHN_RP_ID` to the appropriate hostname. Keep the frontend API URL at same-origin `/api` for the shared Express deployment.

Generate an independent 32-byte QR key directly into a restricted file outside the checkout or into the deployment secret manager. For a file import workflow, run this in a private provisioning shell with `pmjay_key_file` set to a new path in a directory accessible only to that operator.

```sh
umask 077
(set -C; openssl rand -hex 32 > "$pmjay_key_file")
```

Import that file as `QR_HMAC_SECRET` through the secret manager's file or stdin interface. Use an independently generated `JWT_ACCESS_SECRET` with at least 32 characters. Avoid echoing these values or copying them into source, chat, or validation logs. Production startup rejects a missing, invalid, or reused QR key. Establish HTTPS with a certificate trusted by the client device. Open the camera flow in a top-level browser tab and allow camera access for that origin.

## Startup and acceptance

1. Run `npm ci` in both packages. Run `npm run build` in `frontend/` and `npm start` in `backend/` with the production configuration. Route the exact HTTPS origin to Express, including its `/api` and static assets.
2. Configure the service health check to use `GET /ready`. It checks signing configuration and the operational tables without returning database details. `GET /health` remains available for process liveness. Verify readiness during a staging database outage and after recovery.
3. Use synthetic accounts to confirm login, session restoration, logout and cookie attributes, QR issuance and scanning, replay, expiry and revocation, permissions, same-day lookup, persistent verification rows, and matching audit events. Complete the [physical-camera checklist](QR_VERIFICATION_TEST_REPORT.md#physical-camera-test-pending) on the intended hardware before release.

## Combined website

The unified local build serves the BIS frontend at `/` and uses the existing SecureTrust and BIS APIs. The Java transactional outbox now delivers workflow proofs to Express over the authenticated audit endpoint; the services no longer need direct access to the same database. Keep separate runtime database users and back up databases before approved migrations. BIS Flyway adds account links, card verification tokens, the audit outbox and security signals in V11–V13. [SecureTrust setup](../README.md#quick-start) · [BIS database setup](../task-2-bis/README.md#run-the-current-slice)

```bash
(cd frontend && npm ci)
(cd task-2-bis/frontend && npm ci && VITE_UNIFIED_PORTAL=true npm run build)
```

Generate independent 32-byte hexadecimal secrets and load them from a private source. Use `BIS_GATEWAY_SECRET` in both services. Supply `BIS_CARD_QR_SECRET` only to BIS; SecureTrust uses its own `QR_HMAC_SECRET`. Configure Java's `BIS_AUDIT_URL` to the Express `/api/audit/workflow-events` endpoint and `BIS_AUDIT_INTEGRITY_URL` to `/api/audit/workflow-integrity`. Java retries outbox events until Express accepts them.

With the BIS database and signing variables loaded and Java 21 selected, start Java on loopback.

```bash
cd task-2-bis/backend
BIS_CONTEXT_PATH=/bis BIS_PORT=8090 BIS_COOKIE_SECURE=true BIS_AUDIT_PORT=3001 mvn spring-boot:run
```

Load the SecureTrust environment and start Express. On localhost port 3001, set `WEBAUTHN_RP_ID=localhost`, `WEBAUTHN_ORIGINS=http://localhost:3001`, and `CORS_ORIGIN=http://localhost:3001`. For an existing deployment, keep its approved HTTPS origin and WebAuthn RP ID to preserve enrolled passkeys.

```bash
cd backend
npm ci
NODE_ENV=production BIND_HOST=127.0.0.1 BIS_UNIFIED=true BIS_BACKEND_PORT=8090 npm start
```

Provision links for approved synthetic records with `backend/scripts/provisionBisLinks.js`. Prepare an explicitly approved JSON array containing `accountId`, `securetrustId` and `securetrustRole`; set `BIS_LINK_SOURCE_URL` to the SecureTrust users database (read access) and `BIS_LINK_TARGET_URL` to the BIS database (migration access). Run `node backend/scripts/provisionBisLinks.js approved-mappings.json` first for a dry run. Add `--apply` only after reviewing the approved mappings. The tool verifies both accounts and role category, rejects conflicts, and rolls back the entire batch on failure. PostgreSQL uses the existing `securetrust` and `bis` schemas. MySQL uses the database named by each URL. Keep mapping files and connection URLs private. A linked workflow account uses SecureTrust credentials. Unlinked synthetic fixtures can continue to use the existing BIS demo sign-in. Keep Java and MySQL private and route the browser origin to Express.

Open `http://localhost:3001/` on the app host. SecureTrust uses `/api/` and BIS uses `/bis/api/`. The gateway validates the SecureTrust cookie and sends internal session metadata to Java. Java checks the mapping and current BIS grant. Signing out or recovering a linked account revokes the SecureTrust session that authorizes BIS operations. For a separate phone or real camera, use a private reachable HTTPS origin with the expected WebAuthn configuration.

Check `/ready` and `/bis/api/session` separately. After a synthetic case decision, open the case's audit section and confirm the event enters the MySQL chain. Verify the physical QR and passkey device separately. [QR report](QR_VERIFICATION_TEST_REPORT.md#physical-camera-test-pending) · [Passkey report](PASSKEY_MOBILE_TEST_REPORT.md)



### Historical workflow audit migration and delivery

Deploy the Express audit bridge update before enabling the new Railway Flyway migration. The MySQL and PostgreSQL V14 migrations enqueue historical request events, card issue records and card fulfillment events with a distinct `bis_history_` prefix. Existing outbox rows and their original anchor timestamps are preserved. The original recorded event time travels with each historical proof; the actual anchor occurs only when the Express ledger acknowledges receipt. Review the queued and anchored counts on a backed-up disposable copy before enabling production migrations, and maintain the Java scheduled delivery worker on Railway.

The BIS security panel refreshes while the authorized workspace is open. The synthetic logistic model is a demonstration signal for human review only; it must be validated using authorized, representative event data before operational use. It does not determine beneficiary eligibility or change case decisions.
