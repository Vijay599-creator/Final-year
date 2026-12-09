# Unified portal: local startup and PostgreSQL rehearsal

The repository root is the Dyad project. Use Node.js 22 or newer and npm. The root `dev` script serves the unified interface on localhost port 5173 and forwards `/api`, `/bis/api`, `/health`, and `/ready` to the existing Express gateway (port 3001 by default). It installs missing frontend dependencies from the checked-in nested lockfiles. The portal landing page and FAQ remain available when the API is offline; sign-in waits for a real session. This is not an offline sign-in mode.

## Running the full stack locally

| Step | Entry point | Prerequisites |
| --- | --- | --- |
| Install packages | Root npm script `setup:local` | Node.js 22+, npm; installs all three nested Node packages from their lockfiles. |
| Prepare the current databases and start Spring | [Combined website setup](DEPLOYMENT.md#combined-website) | Java 21, Maven, initialized disposable MySQL schemas, private gateway/signing configuration, and BIS context path `/bis`. Use synthetic data only. |
| Build the unified UI | Root npm script `build` | Type-checks BIS frontend and builds into `task-2-bis/frontend/dist`. |
| Start the gateway | Root npm script `start` | Build output, running Spring API, and the SecureTrust configuration from the combined setup. Sets unified mode. Use either the gateway-served UI or the same-origin development proxy. |

Use the exact browser origin in `WEBAUTHN_ORIGINS` and `CORS_ORIGIN`, and the corresponding host as the WebAuthn RP ID. For localhost development, use `http://localhost:5173` for the Vite preview or `http://localhost:3001` for the gateway-served build as applicable. Keep Java, MySQL, and the gateway on loopback for local use. Do not weaken production cookie, origin, or signing settings to accommodate a preview. Check `/health`, `/ready`, and `/bis/api/session` separately; liveness alone does not verify database access or BIS sessions.

## Standalone BIS PostgreSQL rehearsal

`compose.postgres.yaml` defines a PostgreSQL 17 instance at `127.0.0.1:55432` with database `pmjay_rehearsal`, separate from existing MySQL services. Set `PG_REHEARSAL_PASSWORD` privately. The `rehearsal_admin` account is an initialization account; use separate database roles for migrations and runtime outside a disposable rehearsal.

Start the Java BIS service in standalone mode (empty `BIS_CONTEXT_PATH`) with the following settings in its local environment:

| Setting | Value |
| --- | --- |
| `SPRING_PROFILES_ACTIVE` | `postgres` |
| `BIS_POSTGRES_URL` | `jdbc:postgresql://127.0.0.1:55432/pmjay_rehearsal` |
| `BIS_POSTGRES_USER`, `BIS_POSTGRES_PASSWORD` | Your local PostgreSQL migration-capable rehearsal account |
| `SPRING_FLYWAY_LOCATIONS` | `classpath:db/postgres,classpath:db/postgres-demo` **only** on an empty, disposable database to load sample sign-ins. Omit this setting for schema-only migration. |

Flyway creates the `bis` schema and Hibernate validates the account mapping on startup. Use the standalone BIS Vite app (port 5174) to try the synthetic workflows. The [BIS PostgreSQL regression workflow](../.github/workflows/bis-postgres.yml) builds Java and runs the existing BIS Playwright suite against a fresh PostgreSQL service. A healthy database alone does not prove these workflows pass.

## SecureTrust PostgreSQL schema rehearsal

[The SecureTrust baseline](../backend/database/postgres/001_securetrust_schema.sql) creates a separate `securetrust` schema in a fresh PostgreSQL rehearsal database. It runs as a single transaction, refuses to overwrite an existing schema, and seeds only the empty ledger head. The separate [schema check workflow](../.github/workflows/securetrust-postgres.yml) applies the baseline in a disposable database and rolls back its synthetic test writes.

### Unified PostgreSQL mode (opt-in)

Prepare both schemas in **the same** disposable PostgreSQL database. Apply the SecureTrust baseline as a schema owner and start BIS using the PostgreSQL profile above, with `BIS_CONTEXT_PATH=/bis`. Follow the [combined website setup](DEPLOYMENT.md#combined-website) for the gateway signing keys, frontend build and origin settings, but use these Express database settings instead of the MySQL connection settings:

| Setting | Value |
| --- | --- |
| `SECURETRUST_DB_ENGINE` | `postgres` |
| `SECURETRUST_POSTGRES_URL` | A private PostgreSQL connection URL for the same database used by BIS |
| `BIS_AUDIT_SCHEMA` | `bis` |

For non-disposable environments, use certificate-verified PostgreSQL connections and separate the migration and application roles. Grant the Express runtime access to the SecureTrust tables it uses, keeping `audit_log` and `audit_blocks` append-only. The bridge also needs schema usage, select access to `bis.workflow_audit_outbox`, and update access to its `anchored_at` column. Both services must share the dedicated BIS gateway secret. PostgreSQL connections use UTC; keep the system clocks synchronized. Use a separately scoped retention job before deployment because the MySQL scheduled cleanup event does not carry over.

Omit `SECURETRUST_DB_ENGINE` to keep the existing MySQL runtime. Do not mix PostgreSQL BIS with MySQL SecureTrust in unified mode. Schema initialization is not a data import.

### Unified Chromium rehearsal in CI

The [unified PostgreSQL workflow](../.github/workflows/unified-postgres.yml) provisions PostgreSQL 17 with both schemas and two explicitly linked synthetic accounts. It builds the unified frontend, serves it through Express, and runs Chromium against the Express and Spring APIs. The journey checks passkey enrollment and sign-in, scoped access, QR verification and replay rejection, an anchored ISA decision, and staff recovery that revokes the prior session. The fixture script is restricted to the dedicated loopback CI database and is not a production migration. Review the workflow result before relying on the PostgreSQL browser path; the browser run does not validate an existing-data import or authorize cutover.

### Historical ledger verification

Record a verified source tip index and hash independently while MySQL writes are paused. Import the exact database-rendered JSON, UTC instants, and identifier text used in the source digests. If UUID conversion changes historical text or the source used a different timestamp interpretation, verification can fail; investigate rather than rewriting historical hashes.

The read-only [`ledger_snapshot.sql`](../backend/database/postgres/ledger_snapshot.sql) selects anchored events, the ledger head, and a count of unanchored events in one consistent PostgreSQL statement. Its single JSON result is the input to [`verify_ledger.js`](../backend/database/postgres/verify_ledger.js), which also takes the separately recorded source tip index and hash as arguments. It verifies legacy v1 and v2 digests, rejects unanchored events and mismatched tips, and exits nonzero upon failure. V1 covers fewer event fields than v2. The input contains private audit fields and must stay in a restricted pipeline; the verifier reports status without printing event content. The snapshot is buffered in memory, so evaluate resource use against the rehearsal dataset. This check does not verify non-ledger data or authorize cutover.

## Backup and cutover boundary

- Startup-fix baseline: `699199a4e498e113fc29606a7ce26e1a4917a3ef`. Standalone BIS migration baseline: `9138c98957d88f9327076b7903a7f84439e07316`.
- No configured source database was available for backup/restore verification in this slice. Before any data migration, inventory migration versions and privileges, take a consistent restricted MySQL backup including both schemas, and restore it in isolation. Record row counts, key relationships, card states, pending outbox entries and independent ledger verification results. Do not point the rehearsal at live data.
- Keep both original schema histories. Implement PostgreSQL drivers and migrations, rehearse with synthetic or approved backups, preserve digest inputs for earlier audit records, and reconcile data and privileges before any cutover. If PostgreSQL has accepted writes, rollback must reconcile those changes before returning to MySQL. Running the rehearsal service is not authorization to migrate or deploy.
