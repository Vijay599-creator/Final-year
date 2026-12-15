# Vercel and Railway deployment

The prepared deployment topology uses Vercel for the SecureTrust and BIS frontends plus the Express API, and Railway for the external Java Spring Boot API and MySQL. Public route order and service names are in the root `vercel.json`. The legacy `frontend` service is internal and is not mapped to a public route.

Follow [`VERCEL_RAILWAY.md`](VERCEL_RAILWAY.md) for service setup, environment variables, Java/MySQL configuration, route checks, and the explicit production-readiness blockers. Keep all actual URLs and credentials in the hosting providers' environment/secret settings; the checked-in `.example` files contain placeholders only.

The deployment is **not production-ready** until the Railway services exist, their real URLs are configured on both sides, and cross-service auth, workflow, audit delivery, migrations, backups, and restore are exercised on the deployed topology. The current audit polling bridge is not a durable Vercel serverless worker, so audit event delivery needs topology-specific verification or redesign before production use.

Localhost defaults remain supported. Use the local startup instructions for local database setup and synthetic-data testing.
