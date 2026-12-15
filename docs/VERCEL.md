# Vercel and Railway deployment

The prepared deployment topology uses Vercel for the SecureTrust and BIS frontends plus the Express API, and Railway for the external Java Spring Boot API and MySQL. Public route order and service names are in the root `vercel.json`. The legacy `frontend` service is internal and is not mapped to a public route.

Follow [`VERCEL_RAILWAY.md`](VERCEL_RAILWAY.md) for service setup, environment variables, Java/MySQL configuration, route checks, and production-readiness blockers. Keep all actual URLs and credentials in hosting-provider environment/secret settings; checked-in `.example` files contain placeholders only.

BIS audit events now remain in the Java transactional outbox and are retried by the persistent Java service until Express accepts them through an idempotent endpoint. No Vercel background worker is required. The deployment is still **not production-ready** until Railway services exist, real URLs are configured, and cross-service authentication, workflow, audit delivery/retries, migrations, backups, and restore are tested on the deployed topology.

Localhost defaults remain supported. Use the local startup instructions for local database setup and synthetic-data testing.
