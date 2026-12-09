# SecureTrust role expansion and verification boundaries

The standalone Express portal can provision `csc_operator`, `agency_operator`, `isa_approver`, and `sha_approver` in addition to the original four roles. For a fresh staging database, apply `backend/database/migration_staff_roles.sql` after the baseline MySQL migrations, or `backend/database/postgres/003_staff_roles.sql` after `001_securetrust_schema.sql`. The role migrations do not create identity-data tables. Back up and rehearse on a disposable restore before changing an existing database.

Do not apply `migration_new_roles_and_integrations.sql` or `002_new_roles_and_integrations.sql` to a new environment. Those draft files are retained for installations that may have already applied them. If draft tables exist, the app no longer reads or writes them. Restrict access and review any previously collected data with the owner before taking approved retention or deletion action. Do not trust past draft biometric or e-KYC success records for identity decisions.

The standalone ISA/SHA pages show only the signed-in account’s SecureTrust security activity. Real synthetic case queues and decisions live in the BIS Workflow Lab; the new standalone roles are not yet provisionable as linked workflow roles. Existing BIS role grants and account links are unchanged.

WebAuthn verifies a signed authenticator assertion. A device may use a PIN, fingerprint, or face unlock; the portal does not know which one was used. It does not use webcam images to verify identity or accept a browser-supplied e-KYC outcome. Existing SMS delivery still requires MSG91 configuration. No live Aadhaar/government adapter or external blockchain anchoring is provided by this change.

The MySQL CI job checks the role migration and HTTP authorization with synthetic data. The PostgreSQL job applies the roles-only constraint change before its existing schema and runtime tests. These checks do not constitute production or hardware acceptance.
