# Integration completion report

The previous two-site layout was replaced as the active build by one BIS React application at the website root. SecureTrust features live in the sign-in, account, card, operator and reviewer workflows. This release was verified against disposable MySQL and local Chromium. [Setup](docs/DEPLOYMENT.md#combined-website) · [Acceptance results](END_TO_END_TEST_REPORT.md)

| Feature | Task 1 starting point | Task 2 starting point | Unified frontend, backend and data | Verification and limits |
| --- | --- | --- | --- | --- |
| PM-JAY workflows | Beneficiary and staff security dashboards | All 18 core modules implemented as synthetic slices | Existing BIS pages and APIs are the primary workflow system. | 22 regression checks passed. Reference behavior uses supplied documentation. |
| Authentication and role scope | Password, OTP, WebAuthn, revocable sessions | Simulated sign-in, scoped sessions and selectable role grants | Linked sign-in reuses the SecureTrust session. A unique mapping points into BIS role grants. | Beneficiary and staff password and virtual passkey journeys passed. Physical checks and approved identity provisioning remain. |
| Passkey management and Shamir | Existing enroll, restore and file protection | No integration | Passkey and recovery components reuse established APIs and credentials. Recovered access exchanges into the linked workflow account. | Virtual enrollment and linked recovery passed. Prior BIS access ended. Encrypted file service has existing API test coverage. |
| Card verification | Five-minute signed account QR and reusable scanner | Issued cards, OTP downloads and deactivation | Signed BIS card QR hangs off the card record. Spring validates role, family scope, expiry and card status. SecureTrust account QR remains available in account security. | Image scan, one-use concurrency and failure cases passed. Real camera pending. |
| Audit | Local SHA-256 chain in MySQL | Workflow events and case history | The case view reads scoped proof status. Workflow changes enqueue opaque events that the existing ledger anchors. | Anchored ISA approval verified in the browser. Fabric and historical backfill remain open. |
| Security monitoring | Audited security events | Verification and authorization records | Operator and SHA views use scoped, refreshable thresholds. Events are stored without OTPs or card codes. | Replayed scan triggered a visible flag. Model-driven anomaly detection remains open. |

The active integration is usable with the tested synthetic setup. Overall completion depends on the remaining items in the brief, including visual discrepancies, live systems and physical-device acceptance. [Remaining issues](REMAINING_ISSUES.md)
