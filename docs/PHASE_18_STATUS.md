# SecureTrust role expansion and verification boundaries

The standalone Express portal can provision `csc_operator`, `agency_operator`, `isa_approver`, and `sha_approver` in addition to the original four roles. For a fresh staging database, apply `backend/database/migration_staff_roles.sql` after the baseline MySQL migrations, or `backend/database/postgres/003_staff_roles.sql` after `001_securetrust_schema.sql`. The role migrations do not create identity-data tables. Back up and rehearse on a disposable restore before changing an existing database.

Do not apply `migration_new_roles_and_integrations.sql` or `002_new_roles_and_integrations.sql` to a new environment. Those draft files are retained for installations that may have already applied them. If draft tables exist, the app no longer reads or writes them. Restrict access and review any previously collected data with the owner before taking approved retention or deletion action. Do not trust past draft biometric or e-KYC success records for identity decisions.

The standalone ISA/SHA pages show only the signed-in account’s SecureTrust security activity. Synthetic case queues and decisions live in the BIS Workflow Lab; the new standalone roles are not yet provisionable as linked workflow roles. Existing BIS role grants and account links are unchanged.

WebAuthn verifies a signed authenticator assertion. A device may use a PIN, fingerprint, or face unlock; the portal does not know which one was used. It does not use webcam images to verify identity or accept a browser-supplied e-KYC outcome. Existing SMS delivery still requires MSG91 configuration. No live Aadhaar/government adapter or external blockchain anchoring is provided by this change.

## Disposable database checks

In GitHub Actions, use **Run workflow** for [Backend Tests](../.github/workflows/backend-tests.yml) and [SecureTrust PostgreSQL runtime](../.github/workflows/securetrust-postgres.yml) on the revision under review. Each job starts its own disposable database; neither requires a production connection or live identity provider.

- **MySQL 8.0:** The integration job applies migrations in order and stops on any SQL error. It checks HTTP authorization and isolation of each account’s activity, alongside the existing session, QR, recovery, readiness, and ledger suites.
- **PostgreSQL 17:** The runtime job applies the roles-only constraint change and checks that expanded roles persist and that a reviewer sees only their own activity. It also checks readiness, passkey assertions, and BIS audit anchoring.

Review the workflow logs before declaring either database path verified. These checks do not constitute production or hardware acceptance.
