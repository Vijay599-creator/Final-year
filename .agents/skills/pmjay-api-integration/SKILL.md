---
name: pmjay-api-integration
description: Extend and review the PM-JAY Express API and its React integrations.
---

# PM-JAY API integration

Read the existing route, middleware, service and frontend API call before changing an endpoint. Follow the project's routing conventions.

Validate inputs at the API boundary. Enforce role and account scope on protected operations and rate-limit sensitive routes. Use generic authentication and recovery errors to avoid exposing account existence. Keep private keys, secrets, OTPs and trustee shares out of API responses and logs.

For single-use operations, test the authorization and state transition together. Cover retries and concurrent requests with an isolated database when available.
