# Vercel and Railway deployment preparation

This repository contains deployment configuration, not a completed or tested production deployment. The Railway Java service and database still need to be provisioned, and every real endpoint must be configured and verified before production readiness can be assessed. Use synthetic records until security, privacy, backups, and operational acceptance have been reviewed.

## Public Vercel routing

`vercel.json` declares the services `app`, `backend`, `frontend`, and `frontend-2`. The ordered routes send `/api/*` and `/bis/api/*` to Express first, `/bis` and `/bis/*` to BIS (`frontend-2`), and all remaining paths to SecureTrust (`app`). `frontend` is retained as an internal legacy service and is not exposed by any rewrite. There is no `/legacy/*` route. No Vercel service bindings are used.

Configure the Express service with the variables in [`backend/.env.vercel.example`](../backend/.env.vercel.example), plus the existing SecureTrust production secrets and database configuration. `BIS_BACKEND_URL` must be the real public HTTPS base URL of the Railway Java API, and `BIS_GATEWAY_SECRET` must be a randomly generated 32-byte hex value shared only with the Java service. Do not configure production until both are available. Vercel's origin must be included in the existing CORS and WebAuthn origin settings. Keep `TRUST_PROXY` aligned with the deployment's trusted proxy topology.

## Provision Railway Java and MySQL

1. Create a Railway project and provision a MySQL 8 service. Keep MySQL private; use its private hostname from the Java service. Create distinct migration and runtime database users with least privilege. Do not expose database credentials in source control or a public URL.
2. Create a Railway service from this repository with root directory `task-2-bis/backend`. Railway will build its `Dockerfile` and use `railway.toml`. Attach a persistent volume only if your selected Railway MySQL deployment requires one; use Railway's managed database guidance for backups and recovery.
3. Add Java service variables using [`task-2-bis/backend/.env.railway.example`](../task-2-bis/backend/.env.railway.example). Set `BIS_DB_URL` to the private MySQL JDBC address with TLS appropriate to the selected Railway MySQL endpoint, and set the database credentials in Railway's secret variable UI. `BIS_GATEWAY_SECRET` must match Express. Generate a separate `BIS_CARD_QR_SECRET`; do not reuse the gateway or SecureTrust signing key.
4. Set `BIS_AUDIT_URL` to the final Vercel domain plus `/api/audit/workflow-events` and `BIS_AUDIT_INTEGRITY_URL` to `/api/audit/workflow-integrity`. Set `BIS_CONTEXT_PATH=/bis`: Express preserves the `/bis/api/*` path when proxying, and Spring strips its `/bis` context before dispatching to the existing `/api/*` controllers.
5. Deploy the service, apply/verify the existing Flyway migrations against an approved disposable/staging database first, and confirm the app listens on Railway's `PORT` and `0.0.0.0`. The current application has no dedicated unauthenticated health route; do not configure a guessed health-check path.
6. Copy the actual HTTPS Java service URL into Vercel's `BIS_BACKEND_URL`. Copy the actual Vercel API URL into Railway's `BIS_AUDIT_URL`. Configure the same gateway secret in both services using the secret store only.

## Local development

The existing localhost behavior remains the default. Express uses `BIS_BACKEND_PORT` when `BIS_BACKEND_URL` is absent. Java's audit worker and integrity check use `BIS_AUDIT_PORT` when their respective URLs are absent. The BIS Vite proxy accepts `PMJAY_GATEWAY_URL` and falls back to the prior local gateway port. See the local startup documentation for database and signing-key setup.

## Required verification before production

After the real URLs are set, test from the deployed services—not just from a developer machine:

- Confirm HTTPS reachability and correct route handling for Vercel `/api/*`, `/bis/api/*`, and `/bis/*`; confirm no `/legacy/*` public route exists.
- Verify SecureTrust readiness, login/session restoration/logout, cookies, WebAuthn origin/RP settings, rate limits, and database persistence with synthetic users.
- Verify the Java API through `/bis/api/session` and a complete BIS workflow through the Vercel origin. Confirm role checks and gateway-secret rejection behavior.
- Verify Java can reach the Vercel workflow-integrity audit endpoint and that its response reflects the expected audit chain. Check event persistence and audit visibility after representative BIS actions.
- Rehearse migrations, backups, restore, database permissions, TLS, and rollback before any real data is used.

BIS workflow events remain in Java/MySQL's transactional outbox until a persistent Spring Boot scheduled worker delivers them to Express via `BIS_AUDIT_URL`. Express verifies the shared gateway secret, appends the event to its own audit ledger, and responds idempotently; Java marks the outbox row anchored only after a successful response. Failed deliveries remain pending and retry after service recovery. This removes the Vercel-side polling worker and makes delivery at-least-once with idempotent ingestion. The implementation is not yet validated against provisioned Railway/Vercel services or real database schemas, so cross-service delivery, audit verification, restart/retry behavior, and concurrent deliveries must still be tested before production readiness can be assessed.

## Readiness status

**Not production-ready.** The Railway service and database are not yet hosted, real service URLs are not configured, and cross-service authentication, BIS workflows, audit delivery, and restore procedures have not been tested in the deployed topology. Keep this status until the above checks are completed and recorded.
