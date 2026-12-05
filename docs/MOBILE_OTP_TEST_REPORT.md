# Mobile OTP test report

## Tests and status

| Check | Status | Evidence |
| --- | --- | --- |
| Mobile input and challenge creation | Integration tested | The API accepts a valid national number or a `+91` prefix, rejects malformed numbers, and resolves supported legacy database formats to an unambiguous beneficiary. The database stores a bcrypt hash. |
| Missing provider settings | Integration tested | The API returned HTTP 503 and created no challenge. The mobile-sized browser showed the password/passkey alternative. |
| Provider request and acceptance branch | Mock tested | A synthetic provider captured the normalized number and generated code from the configured MSG91 request. The app accepted the provider fixture and verified the same code locally. |
| Browser sign-in at a mobile viewport | Integration tested | Chromium at 390 pixels sent an SMS request to the local HTTPS app, entered the code captured by the provider stub, created a cookie session, and signed out. |
| Incorrect, expired, and reused codes | Integration tested | MySQL tests rejected invalid and expired codes. Five failed attempts invalidated a challenge even when a correct code followed. Concurrent verification created one session. |
| Resend and request limits | Integration tested | Concurrent generation for one account yielded one challenge within the 60-second cooldown. The HTTP request limiter rejected its next over-limit request. |
| Actual MSG91 request and handset receipt | Implemented, not tested | No provider credentials or outbound grant were available. Real provider acceptance and SMS receipt remain unverified. |

At `http://localhost:5173/`, Chromium sent the request through Vite and rendered the SMS-unavailable message from the backend's HTTP 503 response. The same browser signed in through the beneficiary password form.

User-supplied development logs from 2 December 2026 showed `otp_verified` after the running backend printed a development code to its console. This confirms local code verification. Live MSG91 delivery and handset receipt remain pending. The current workspace backend has no console-code fallback.

## Intended deployment and phone steps

1. In the intended deployment's secret manager, set `MSG91_AUTH_KEY`. Set `MSG91_TEMPLATE_ID` to the approved MSG91 OTP template used for SecureTrust. Confirm its sender configuration, template approval, and OTP variable with the MSG91 account owner. Allow HTTPS to `control.msg91.com`. Use secret configuration fields for values.
2. Confirm the updated backend and database migration are active. Use an approved test beneficiary with access to its registered phone. From the exact website, select **Beneficiary**, then **SMS code**. Enter the registered number with or without `+91` and request one code.
3. In the MSG91 dashboard, confirm provider acceptance and delivery for that authorized test recipient. Independently confirm the SMS appeared on the handset. Keep OTP digits, full phone numbers, and provider credentials out of screenshots and logs. Check the application audit reason if delivery fails.
4. On separate test runs, enter a correct code, an incorrect code, and an expired code. Retry a consumed code after sign-out and confirm rejection. For a fresh challenge, confirm that a rapid resend does not generate another SMS and that resend becomes available after the cooldown.
5. Record the exact HTTPS origin, device, date, and outcomes, including provider acceptance, handset receipt, and successful sign-in. Preserve redacted evidence only.
