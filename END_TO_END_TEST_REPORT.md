# End-to-end test report

Acceptance used disposable MySQL 8, Java 21, production Express and the unified Vite build at `http://localhost:3001/`. Existing suites ran against synthetic schemas. The combined build and Java package succeeded. A backup preceded the V10-to-V13 upgrade of an existing disposable BIS schema. Its existing accounts, cards and download rows matched their pre-upgrade snapshots.

| Test | Result |
| --- | --- |
| SecureTrust Node integration and unit suite | **32 passed.** Covers password and OTP, virtual WebAuthn assertions and origin checks, Shamir recovery, encrypted files, single-use account QR, audit integrity and readiness. The provider path uses test configuration. |
| BIS Playwright regression suite | **22 passed.** Covers beneficiary and operator sign-in, CSC, family scope, simulated e-KYC, identity link, family addition, ISA approval and referral, SHA approval and rejection, PDF with OTP, sharing, desk/agency fulfillment, deactivation and role switch. |
| Unified Chromium journey | **Passed.** Linked beneficiary and operator password sign-in, enrollment and virtual passkey sign-in from the common landing page, one linked role switch, card issuance and image scan, replay detection and a visible monitoring flag, an ISA case decision with verified audit integrity, and 3-of-5 staff recovery that invalidated the old BIS session. |
| Unified card QR API | **Passed.** Unauthorized role, altered signature, expired token, replacement and card deactivation were rejected. Two concurrent checks had one winner. The expiry test used a correctly signed expired fixture with no verification recorded. |
| Unified responsive layout and SHA monitoring | **Passed** for the Chromium landing page at 390 and 1440 pixels, and the scanner and audit workflow at 390 pixels. A SHA session opened its monitoring view and saw the recorded rejected-scan signal. |
| Physical devices and enterprise services | Physical camera, physical biometric verification, live SMS and Fabric deployment remain unverified. |

The unified browser journey is available as a separate smoke script. On a disposable unified workspace, provision the two synthetic identities in the script and explicitly link the beneficiary to BIS account 1 and the staff account to BIS account 7. Set their shared fixture password through `BIS_TEST_LINKED_PASSWORD` and run `node tests/unified-portal.cjs` in `task-2-bis/frontend`. Use `BIS_CHROMIUM_PATH` for a system Chromium executable. Use a fresh BIS workspace for the case transition checks. [Browser smoke script](task-2-bis/frontend/tests/unified-portal.cjs) · [Pending acceptance](REMAINING_ISSUES.md)
