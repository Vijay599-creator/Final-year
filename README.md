# PM-JAY SecureTrust Platform

This final-year CSE project uses a PM-JAY application to study FIDO2/WebAuthn passkeys, OTP and operator login, beneficiary registration, QR verification, a MySQL-backed SHA-256 audit chain, and 3-of-5 Shamir emergency account recovery.

## Directory Structure

- `backend/` — Node.js + Express REST API, MySQL 8.0 persistence, WebAuthn (`@simplewebauthn/server`), JWT/HttpOnly cookies, MSG91 OTP gateway, dynamic QR, blockchain audit service, Shamir secret sharing.
- `frontend/` — React 18 + Vite 5 SPA (`@simplewebauthn/browser`, Axios, Lucide icons).
- `task-2-bis/` — BIS Workflow Lab with synthetic beneficiary identification, review, and card fulfillment.

## Combined website

The unified build opens the BIS workflows at `/` with SecureTrust passkey sign-in, account security, recovery, card scanning, case audit and monitoring embedded in the same React application. Linked accounts have one sign-in and use their assigned BIS roles. The standalone setup below is available for Task 1 maintenance. [Root preview and local startup](docs/LOCAL_STARTUP.md) · [Unified setup](docs/DEPLOYMENT.md#combined-website) · [Integration reports](INTEGRATION_COMPLETION_REPORT.md)

[Unified PostgreSQL mode](docs/LOCAL_STARTUP.md#unified-postgresql-mode-opt-in) is available for rehearsal. Existing installations continue using MySQL by default, and enabling PostgreSQL does not import any existing data. See the [standalone role expansion and disposable database checks](docs/PHASE_18_STATUS.md) for the roles-only migrations and verification limits.

## Quick Start

1. **Database Setup**:
   - For a fresh MySQL 8.0 database, apply `backend/database/schema.sql`, `backend/database/schema_phase17.sql`, `backend/database/migration_recovery_enrollment.sql`, `backend/database/migration_qr_verification.sql`, `backend/database/migration_audit_chain_integrity.sql`, `backend/database/migration_recovery_files.sql`, and `backend/database/migration_otp_attempt_limits.sql` in that order. Then apply `backend/database/migration_staff_roles.sql` for the expanded standalone roles.
   - For an existing `pmjay_platform` database, verify which SQL files have already been applied, back up the database, and apply the outstanding additive migrations before starting the updated backend.
2. **Backend Configuration**:
   - Copy `backend/.env.example` (or `backend/.env.production.example`) to `backend/.env` and set strong random secrets and MySQL credentials.
   - Configure a dedicated `QR_HMAC_SECRET` and a separate `JWT_ACCESS_SECRET` in the deployment environment. See the [deployment guide](docs/DEPLOYMENT.md) for secure key generation and startup checks.
   - Install & start:
     ```bash
     cd backend
     npm ci
     npm start
     ```
3. **Frontend Configuration**:
   - Install & run dev server (or build production bundle):
     ```bash
     cd frontend
     npm ci
     npm run dev
     ```
   - For production: `npm run build` (served automatically by Express when `NODE_ENV=production`).

Open `http://localhost:5173/` in a browser on the machine running Vite. For a separate phone, use a reachable HTTPS address with matching WebAuthn settings. See the [mobile sign-in checks](docs/DEPLOYMENT.md#mobile-sign-in-checks).

`GET /health` checks process liveness. `GET /ready` returns HTTP 200 when the signing configuration and required MySQL schema are available, or HTTP 503 when they are unavailable.

Beneficiaries can sign in with their registered passkey, their registration password, or an SMS code when MSG91 is configured. See the [mobile sign-in checks](docs/DEPLOYMENT.md#mobile-sign-in-checks).

## Emergency account recovery

An active hospital operator or administrator can enroll their own account from the operator dashboard on HTTPS or localhost. Add a passkey in **Passkey settings** first. Creating a staff passkey requires the current staff account password. Accounts without a provisioned staff password should contact their administrator for credential provisioning.

The browser creates five trustee shares and sends the SHA-256 commitment of the 256-bit recovery key to the API. A registered passkey must complete a fresh WebAuthn assertion with authenticator user verification. The server binds the two-minute, single-use challenge to the account, current session, and commitment. Enrollment replaces the previous set and expires after 90 days. Each trustee should receive one share using a secure channel.

The login page reconstructs the recovery secret from three distinct shares. The API checks recovery authentication against the selected account and commits consumption, session creation, and the recovery record in one MySQL transaction. Successful recovery sets HttpOnly cookies. Previously enrolled account-only shares remain compatible.

Staff can also attach one file of up to 256 KiB when creating shares. The browser encrypts the file and name before enrollment and sends a separate authentication proof during recovery. Use the complete tagged shares from one enrollment to decrypt the download. The protected file can be opened again after recovery from the same signed-in account, using those shares while that enrollment remains current and unexpired. See the [security and recovery report](docs/SECURITY_AND_RECOVERY.md).

## Beneficiary verification QR

The beneficiary portal issues a five-minute code that can be used once. Beneficiaries can revoke their own QR, and active administrators can revoke a QR on their behalf. Codes issued before the signed V2 format require replacement.

The staff portal accepts a live camera scan, an uploaded image, or a pasted QR payload. Camera access requires HTTPS or localhost and browser permission. The scanner decodes images locally and submits the payload when the operator confirms. Active hospital operators and administrators can verify the presented QR and see the account name, state if available, and active status. Each successful verification creates a MySQL record. Staff can look up accounts that they verified that day.

## Tests

`npm test` in `backend/` checks Shamir reconstruction, file encryption, and production signing-key validation. To include the HTTP and database integration tests, initialize a disposable loopback MySQL 8 instance with the seven SQL files above and run the same command with `PMJAY_TEST_MYSQL=1` and its `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` settings. The audit integrity test needs permission to update and attempt deletion of synthetic audit events in that disposable database. The suites use synthetic accounts and generate separate signing keys for the run. See the [QR test report](docs/QR_VERIFICATION_TEST_REPORT.md) for staging results and the physical-camera procedure.

## Recovery audit

Recovery enrollment and consumption commit the recovery records and their audit blocks in the same transaction. Administrators and auditors can verify the MySQL hash chain. An administrator can explicitly anchor pending historical events. New blocks cover all stored audit event fields, while legacy blocks retain their original digest coverage. See the [deployment guide](docs/DEPLOYMENT.md#audit-chain-migration) for migration and verification details.
