# Deploy the unified frontend to Vercel

Vercel serves the BIS React build. Keep the existing SecureTrust Express gateway, the Java 21 Spring Boot service and MySQL on persistent hosting. Only the Express gateway needs a public HTTPS endpoint for Vercel to reach it. The Java API and MySQL stay private. Use synthetic records for this demo. [Gateway setup](DEPLOYMENT.md#combined-website)

## Configure the gateway

Choose one stable Vercel or custom hostname. Set the gateway's `CORS_ORIGIN` and `WEBAUTHN_ORIGINS` to the exact Vercel-facing HTTPS origin. Set `WEBAUTHN_RP_ID` to that hostname or its approved parent domain when using a custom hostname. Passkeys are bound to their relying party, so users moving from localhost register a new passkey on the deployed hostname.

Keep the gateway's production cookie settings and configure BIS with `BIS_COOKIE_SECURE=true` and `BIS_CONTEXT_PATH=/bis`. The gateway must respond over HTTPS at `/ready` and `/bis/api/session` before deployment. The upstream URL is a separate address from the Vercel website.

## Build and deploy

Run from the repository root with Node.js installed and access to a Vercel project. Use the repository root as the Vercel project directory.

```bash
npm ci --prefix frontend
npm ci --prefix task-2-bis/frontend
npx vercel login
npx vercel link
PMJAY_BACKEND_ORIGIN='https://gateway.example.org' node scripts/build-vercel.mjs
npx vercel deploy --prebuilt
```

Replace the example gateway address with the actual HTTPS origin. On Windows Command Prompt, set it on its own line with `set "PMJAY_BACKEND_ORIGIN=https://gateway.example.org"` and then run `node scripts/build-vercel.mjs`.

The generated deployment forwards `/api/`, `/bis/api/`, `/health` and `/ready` to the gateway. Browser calls stay on the Vercel origin and keep the existing authentication cookies. App routes such as `/review` and `/shared-card` open through the React router.

Check the deployed `/ready` and `/bis/api/session`, then include the exact preview origin in the gateway's `CORS_ORIGIN` to test sign-in, reload, logout and protected workspace navigation with a synthetic account. Confirm that the cookies come from the Vercel-facing origin with Secure and HttpOnly attributes and that the BIS cookie is scoped to `/bis`. For passkeys and camera acceptance, use the stable HTTPS hostname configured for WebAuthn at the gateway. An individual preview URL needs its own compatible WebAuthn relying-party configuration if used for passkey testing. After accepting the preview, deploy to the stable production hostname with `npx vercel deploy --prebuilt --prod`.
