# UI parity report

The BIS 2.0 manual v7.0 and card-generation workflow supplied the reference controls and transitions. The live landing page check reached the Cloud proxy and received a CONNECT HTTP 403. Government production pages and live responsive behavior remain unverified.

| Manual area | Prototype evidence and differences |
| --- | --- |
| Sign-in, pp. 9–14 | The beneficiary/operator choice, role-specific input, authentication choice, CAPTCHA and CSC handoff follow the documented flow. The page uses a distinct project header and demo artwork. Passkey, linked-password and staff recovery actions appear in the sign-in panel. |
| Search and e-KYC, pp. 15–25 | Search filters, source/verified comparison, synthetic proofs, and identity-link and member-add forms use the existing BIS components. Actual identity and biometrics are out of scope. |
| Cards and delivery, pp. 26–28 | The card record shows synthetic labeling, OTP-protected PDF, expiring share and a signed QR. The operator scanner can open from the workspace. Its image workflow showed the active-card result. |
| ISA, SHA and agency, pp. 29–44 | Existing tables, case worklists, reviews, documented batch/deactivation actions and evidence downloads carry forward. Case history includes an audit-verification control. SHA navigation adds security monitoring. |
| Role switch, p. 45 | The assigned-role dialog and its navigation stay within the shared application. |

The captures below use synthetic records. Chromium verified that sign-in had no horizontal overflow at 390 or 1440 pixels. The phone-sized run completed a scanner image upload and displayed the verified audit chain for a reviewed case. [Desktop sign-in](task-2-bis/docs/screenshots/unified-sign-in-desktop.png) · [Phone sign-in](task-2-bis/docs/screenshots/unified-sign-in-phone.png) · [Verified card QR](task-2-bis/docs/screenshots/unified-card-verification-phone.png) · [Case audit](task-2-bis/docs/screenshots/unified-review-audit-phone.png)
