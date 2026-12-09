# Mobile login investigation

## Confirmed findings

| Finding | Evidence | Scope |
| --- | --- | --- |
| SMS delivery has no provider access here | The selected cloud environment has no MSG91 secret or runtime bindings. Its outbound policy excludes `control.msg91.com`, and a read-only HTTPS connectivity probe received HTTP 403 from the egress proxy. The application returns HTTP 503 before generating a code when configuration is absent. | This explains the cloud environment's inability to send live SMS. The phone's deployment still needs to be identified. |
| The previous passkey error hid the cause | The screenshot showed a generic HTTP 401. Source inspection showed distinct failure paths for missing or revoked credentials, invalid assertions, and expired challenges. The current UI uses the backend's actionable message. | An HTTP 401 by itself cannot identify which condition occurred on the phone. |
| OTP restrictions depended partly on the browser | The previous resend timer was local to the page, and the challenge record had no failed-attempt count. A rate limit and an account lockout existed. | The backend now independently enforces a 60-second per-account resend interval and five failed attempts per challenge. |
| The passkey ceremony had separate persistence steps | The previous assertion flow marked a challenge used before validation, then updated the credential and created the session separately. New passkeys only preferred discovery and user verification. | Verification and session creation now commit together. Newly enrolled passkeys require discoverability, and sign-in requires signed user verification. |
| The supplied address is a development loopback origin | The initial cloud check found SSH access and no running app. Starting Vite and Express against disposable MySQL made the supplied `http://localhost:5173/` serve the app and API from the cloud machine. | A phone's loopback resolves on the phone. A reachable HTTPS origin is still needed for mobile sign-in acceptance. |

## Changes in this pass

- `backend/services/otpService.js`, `backend/controllers/authController.js`, and `backend/routes/auth.js` enforce the cooldown, per-code attempt limit, expiry, and safe provider outcomes. An invalid or rejected provider response invalidates that code. OTP values never appear in program logs or responses. An accepted request message preserves account privacy and does not certify handset delivery.
- `backend/config/webauthn.js`, `backend/routes/webauthn.js`, `backend/services/webAuthnService.js`, and `backend/controllers/webAuthnController.js` use the same compatible-origin list and transactional challenge handling. The server verifies the credential's registered owner and signed user-verification flag before issuing a session.
- `frontend/src/components/auth/BeneficiaryLogin.jsx` uses the server's resend interval. The existing password fallback, mobile SMS input, role-aware passkey messages, and cookie-based API client remain in the login flow.
- `backend/database/migration_otp_attempt_limits.sql` adds one unsigned column with a default of zero. `backend/config/readiness.js` checks that column before marking the backend ready. MySQL integration coverage is in `backend/tests/session.test.js`.

## Backup and deployment status

I verified the pre-change workspace archive and restored a disposable MySQL backup with beneficiary and expired challenge fixtures. The migration was applied only to that disposable MySQL 8.0.46 database, where it preserved the fixtures. With the new backend, the pre-migration restore returned HTTP 503 for readiness and HTTP 200 for liveness. The source archive SHA-256 is `1e0cf222585138c14da74b6c1b41a43b7d4571e444fcd68db0f876e6be75c5d7`. The matching schema-only backup contains no application rows.

To prepare the intended test deployment, identify the exact HTTPS URL, inspect its current frontend asset and backend route, and inventory the live database schema without writing. Back up and restore the intended database before requesting approval to apply the outstanding migration. Deploy the updated frontend and backend together. Compare the served JavaScript asset against the release bundle, confirm the browser uses the intended same-origin API, and check `/health` and `/ready`. Confirm the exact `CORS_ORIGIN`, `WEBAUTHN_ORIGINS` and `WEBAUTHN_RP_ID` against that URL. Check credentials and environment configuration by name and presence.

See the [OTP report](MOBILE_OTP_TEST_REPORT.md) and [passkey report](PASSKEY_MOBILE_TEST_REPORT.md) for test evidence and acceptance steps.
