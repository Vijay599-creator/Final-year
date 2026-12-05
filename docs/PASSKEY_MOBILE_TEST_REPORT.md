# Mobile passkey test report

## Tests and status

| Check | Status | Evidence |
| --- | --- | --- |
| Discoverable passkey registration and sign-in | Integration tested | Chromium's virtual platform authenticator exercised the browser flow in a mobile-sized viewport. Registration and authentication used the same RP and origin. |
| Origin and ownership enforcement | Integration tested | The API rejected an unavailable origin, an assertion for another account's challenge, and a valid assertion submitted through the wrong portal. |
| Expired, invalid and reused challenges and revoked credentials | Integration tested | API and MySQL tests rejected each case. Concurrent verification of one signed assertion created one session. |
| Required authenticator user verification | Integration tested | The backend required the signed user-verification flag. A signed assertion without that flag was rejected. |
| Sessions | Integration tested | The backend verified atomic refresh rotation and logout revocation. Chromium at 390 pixels verified Secure, HttpOnly, SameSite=Strict cookies, the cookie scopes, reload, and refresh with the production build. The browser run reported no uncaught page errors. |
| Physical Android or iPhone passkey and biometric result | Implemented, not tested | This cloud workspace provides Chromium and a virtual authenticator. A fingerprint or face interaction has yet to be observed on a physical phone. |
| Intended deployment | Implemented, not tested | The phone's exact URL, its deployed build, and its WebAuthn configuration have yet to be identified. |

The staging browser loaded `/assets/index-DmEG5QqJ.js` on a loopback HTTPS origin. A TLS client verified the test certificate against its disposable CA. Chromium used an exception limited to the test certificate's public key.

At the supplied development URL, `http://localhost:5173/`, a 390-pixel Chromium viewport confirmed secure-context detection, passkey enrollment and sign-in with a virtual authenticator, and session restoration after a reload. Physical-device acceptance still requires a reachable HTTPS address and a phone.

User-supplied development logs from 2 December 2026 showed passkey registration and two successful passkey sign-ins after logout with RP ID `localhost`. The logs identify successful WebAuthn authentication. The device, browser, and verification method were unreported.

## Android or iPhone acceptance

1. Open the exact approved **HTTPS** address in Chrome on Android or Safari on iPhone. Compare the origin with `WEBAUTHN_ORIGINS` and the intended RP ID. Use the same address for enrollment and sign-in.
2. Sign in through the matching portal using the existing account password or verified SMS. Open **Passkey settings**, add a passkey, and follow the device prompt. For this acceptance test, record whether it used a fingerprint, face, PIN, or another method. The application sees signed user verification and cannot identify the biometric modality.
3. Sign out. Choose the matching portal and **Continue with Passkey**, then select the passkey for that address. Confirm successful sign-in, reload, and verify that the session restores.
4. Cancel the device prompt and confirm the page remains usable. Use a separate test credential for revocation, then confirm that it cannot sign in and that the recovery option remains available.
5. Check cookies using the authorized browser debugger without recording values. Expect HttpOnly, Secure and SameSite=Strict, with the refresh cookie scoped to `/api/auth`. Verify that refresh works and logout revokes the session.
6. Record model, OS version, browser, exact HTTPS URL, account portal, observed device verification method, and result. Use synthetic records or an explicitly authorized test account.
