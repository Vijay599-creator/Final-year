# QR verification test report

**Run date:** 2 December 2026  
**Scope:** Disposable MySQL 8.0.46 and loopback-only production-mode Express. Synthetic records were used.

## Database and application checks

| Check | Result |
| --- | --- |
| Pre-migration inspection and restore drill | Passed. The staging schema had ten tables before the QR migration. The restored backup matched the table inventory, cleanup event, and synthetic account. |
| QR migration | Passed. MySQL reported the primary key, unique token constraint, staff-and-time index, and both restrictive foreign keys. The preexisting fixture remained and the new table started empty. The post-test integrity check found zero orphan rows and zero duplicate token references. |
| Production signing keys | Passed. Startup rejected missing, invalid, and reused QR signing keys. Temporary staging credentials were generated with OpenSSL and kept outside the checkout. |
| Production frontend build | Passed. Vite built the portal and QR scanner assets. |
| Schema readiness | Passed. The pre-migration restore schema returned HTTP 503 from `/ready` and HTTP 200 from `/health`. |
| Backend suite | Passed. 14 checks, zero failures or skips, using the staging runtime database account. The suite covered expiry, rejection cases, concurrent consumption, and the staff and day boundaries for lookup. |
| Production startup and TLS | Passed on loopback. A TLS client validated the certificate and hostname against a disposable CA. Chromium used an exception scoped to the staging certificate's public key. The public deployment certificate and hostname remain untested. |
| Chromium integration | Passed. Signup, session restoration, Secure/HttpOnly/SameSite=Strict cookies, browser logout, QR image verification, replay, revocation, malformed input, staff authorization, and a matching audit event. The test run used a higher authentication rate limit for synthetic logins. |
| Chromium camera checks | Passed with simulated video. The scanner initialized, decoded a QR, handled a denied browser permission, and stopped the media track on modal close. |
| Database interruption and persistence | Passed. During a MySQL interruption, `/ready` returned 503 while `/health` returned 200. Readiness returned to 200 after recovery. The verification and audit record also survived a separate MySQL container restart. |

This QR run used the earlier browser session implementation. The [development log](DEVELOPMENT_LOG.md) records later cookie, revocation, and audit-chain tests.

User-supplied development logs from 2 December 2026 also showed QR token issuance after local OTP and passkey sign-in. Physical camera scanning and verification remain pending.

## Physical camera test (pending)

The cloud environment provided no camera device. Use a laptop with a webcam or a phone with a rear camera, an approved top-level HTTPS staging tab, and a second display for the QR codes. A localhost instance on the test device also works when available. Record the device, OS, browser and version, origin, date, result, and any error text. Use synthetic accounts. Keep signing keys, QR payloads and cookies out of screenshots and reports.

| Case | Steps and expected result |
| --- | --- |
| Permission and initialization | Reset the site's camera permission. Sign in as an operator. Open **Verify beneficiary QR**, choose **Scan with camera**, and allow access. Confirm the preview shows live movement. |
| Live scan and valid verification | Hold a freshly generated QR from the beneficiary account in view. Confirm the scanner detects it and stops capture. Select **Verify and use QR**. The matching beneficiary appears and exactly one verification is recorded. |
| Single-use replay | Scan the same QR again and submit. Expect the already-used message and an unchanged verification count for that token. |
| Expired QR | Generate a fresh QR and save its image on the second display. Leave that code unused and wait until more than five minutes after issuance. Scan the saved image with the camera and submit. Expect the expired message. |
| Revoked QR | Generate a fresh QR and save its image. Revoke it from the beneficiary portal, then scan the saved image and submit. Expect the revoked message. |
| Invalid payload | Scan a QR containing unrelated text, or paste malformed text and submit. Expect a format error and no successful verification row. |
| Denied permission | Block camera permission in the browser's site settings and reload. Choose **Scan with camera**. Expect an error and working image-upload and paste options. Reset permission afterward. |
| Camera unavailable or disconnected | Disable the camera and attempt to start capture. Then reenable it, start capture, and disconnect a USB webcam if available. Record whether capture stops, the video freezes, or fallback is offered. |
| Modal cleanup | Start the live preview, close the modal before any detection, and confirm the browser's camera-use indicator goes off. Reopen the scanner and confirm preview can start again. |
