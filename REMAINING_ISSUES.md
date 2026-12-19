# Remaining issues

The portal is a final-year demonstration using synthetic data. The following
distinguishes source changes from checks which require external services or users.

| Area | Current status and remaining check |
| --- | --- |
| Official visual verification | The supplied manual remains the reference for documented workflow behavior. The live official reference previously returned HTTP 403 and was inaccessible during the latest check. Access to authorized government workspaces and live responses has not been established. |
| Fabric | Fabric chaincode and the Gateway client exist. Corrected development bootstrap commands, crypto paths, admin MSP selection, channel capabilities, wallet identity and live health query. All eight chaincode tests passed locally. Docker/Fabric are not installed in the development workspace; a full network start, commit/readback and deployed gateway check remain pending. |
| Fraud detection | Added a synthetic logistic regression activity model plus the existing deterministic signals; the workspace refreshes every 15 seconds while open. Held-out synthetic check: TN 188, FP 12, FN 44, TP 156 (400 rows). This is demonstration validation only. Representative data validation and out-of-session push notification infrastructure remain pending. No automated eligibility decisions use these signals. |
| Identity provisioning | Added an explicit mapping provisioner with dry-run by default, verified account/role categories, conflict detection and transactional target writes. Two provisioning tests passed. Actual mappings and authorized database access must be supplied; no accounts have been linked by this change. |
| Device checks | The live production WebAuthn challenge was verified. Corrected an existing staff passkey recovery query parameter mismatch exposed by the database integration checks. A user must still enroll and authenticate using a physical device; camera and biometric checks cannot be inferred from a browser test. |
| Live OTP | Passkey is the main SecureTrust beneficiary login in production. SMS-dependent card, operator and other flows require the existing approved MSG91 configuration and delivery check. BIS OTP is synthetic. |
| Historical audit | Added MySQL/PostgreSQL V14 source migrations to enqueue historical request, issue and fulfillment records without modifying existing anchors. Updated the bridge to retain original event time. The PostgreSQL backfill regression passed with source records, an existing anchor, and repeat execution. Applying migrations and verifying actual historical anchor delivery require a backed-up database and configured Express/Railway services. |
| Deployment | Vercel production is live with the passkey release. The proposed release passed all five hosted workflows and the Vercel preview at commit `5b28d9edf7b77bf95d54fd7047b42746109f97d1`. Database integration passed on disposable MySQL and PostgreSQL; the BIS browser suite and unified portal journey passed. The MySQL restore rehearsal passed with exact effective column metadata, normalized ordered SQL comparison and ledger checks. The new changes have not been deployed to production. Coordinated Express/Railway deployment, backed-up production migration and service verification remain pending. |

## Hosted verification — 19 December 2026

All five checks succeeded on the tested code revision:

- [Backend tests (MySQL integration)](https://github.com/Vijay599-creator/Final-year/actions/runs/50440200424)
- [SecureTrust PostgreSQL runtime](https://github.com/Vijay599-creator/Final-year/actions/runs/50440200436)
- [BIS PostgreSQL regression](https://github.com/Vijay599-creator/Final-year/actions/runs/50440200400)
- [Unified portal PostgreSQL rehearsal](https://github.com/Vijay599-creator/Final-year/actions/runs/50440200466)
- [MySQL backup and restore rehearsal](https://github.com/Vijay599-creator/Final-year/actions/runs/50440200452)

The verification covers synthetic data and disposable environments. Live Fabric, approved SMS delivery, physical authenticator and camera acceptance, official protected portal access, authorized account links, representative fraud-model validation, push notifications and production migration remain dependent on the corresponding services, hardware, authorized datasets and approvals.
