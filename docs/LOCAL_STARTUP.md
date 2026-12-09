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

The unified stack **still requires MySQL**. Authentication, signed QR, and Shamir recovery queries now bind absolute timestamps where they previously relied on MySQL date functions. Keep application and database clocks synchronized and use UTC database sessions. Before enabling PostgreSQL, port the Express pool, transaction and parameter binding, ledger writer and cross-schema audit bridge. Any remaining expiry checks after lock waits must use current time, not PostgreSQL's transaction-start `NOW()`. Replace the MySQL cleanup event with a separately scoped retention job and compare lookup behavior against the source collation before import. Do not point Express at the rehearsal database or mix the standalone PostgreSQL profile with the unified MySQL gateway. Schema initialization is not a data import.

### Historical ledger verification

Record a verified source tip index and hash independently while MySQL writes are paused. Import the exact database-rendered JSON, UTC instants, and identifier text used in the source digests. If UUID conversion changes historical text or the source used a different timestamp interpretation, verification can fail; investigate rather than rewriting historical hashes.

The read-only [`ledger_snapshot.sql`](../backend/database/postgres/ledger_snapshot.sql) selects anchored events, the ledger head, and a count of unanchored events in one consistent PostgreSQL statement. Its single JSON result is the input to [`verify_ledger.js`](../backend/database/postgres/verify_ledger.js), which also takes the separately recorded source tip index and hash as arguments. It verifies legacy v1 and v2 digests, rejects unanchored events and mismatched tips, and exits nonzero upon failure. V1 covers fewer event fields than v2. The input contains private audit fields and must stay in a restricted pipeline; the verifier reports status without printing event content. The snapshot is buffered in memory, so evaluate resource use against the rehearsal dataset. This check does not verify non-ledger data or authorize cutover.

## Backup and cutover boundary

- Startup-fix baseline: `699199a4e498e113fc29606a7ce26e1a4917a3ef`. Standalone BIS migration baseline: `9138c98957d88f9327076b7903a7f84439e07316`.
- No configured source database was available for backup/restore verification in this slice. Before any data migration, inventory migration versions and privileges, take a consistent restricted MySQL backup including both schemas, and restore it in isolation. Record row counts, key relationships, card states, pending outbox entries and independent ledger verification results. Do not point the rehearsal at live data.
- Keep both original schema histories. Implement PostgreSQL drivers and migrations, rehearse with synthetic or approved backups, preserve digest inputs for earlier audit records, and reconcile data and privileges before any cutover. If PostgreSQL has accepted writes, rollback must reconcile those changes before returning to MySQL. Running the rehearsal service is not authorization to migrate or deploy.
