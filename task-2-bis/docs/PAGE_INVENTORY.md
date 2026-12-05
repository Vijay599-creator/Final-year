# Page inventory

Only `/` has a confirmed public reference URL. The screens below reflect the brief and manual v7.0. Paths identify proposed Task 2 routes. Current production navigation and responsive behavior remain unobserved.

| Proposed path | Access | Controls and actions from the brief |
| --- | --- | --- |
| `/` | Public | Beneficiary and operator entry, identity input, verify action, authentication mode, challenge answer, CAPTCHA, sign-in and footer links |
| `/sign-in/csc` | Public | CSC username, password, CAPTCHA and simulated OTP before workspace entry |
| `/faq` | Public | Eligibility, free issuance, family records, required documents and login or search questions |
| `/beneficiary/search` | Beneficiary | Scheme, state, sub-scheme, district, search criterion and query. Results and authorized family details. |
| `/beneficiary/requests` | Beneficiary | Enrollment and verification progress, reference ID and request history |
| `/ekyc/members/:memberId` | Beneficiary, verified PMAM and CSC | Member-level identity proof, profile review, request outcome, OTP-protected PDF download, demo share link and account download history. Family access applies. |
| `/shared-card` | Recipients with a valid link | Show a marked preview for an active demo card for the duration of the link. |
| `/operator` | PMAM, CSC | Verification status, operator e-KYC initiation, simulated OTP and search entry |
| `/operator/families` | PMAM, CSC | Search synthetic family records, view members, then start the applicable workflow |
| `/operator/family-changes/:kind/:targetId` | Verified PMAM, CSC | Implemented catalog identity, dual verification, supporting fixture for additions, submission, score for identity linking, and review status. Family access applies. |
| `/operator/delivery/:reference` | Verified PMAM, CSC | Open a card from family search, simulate dual verification, record desk receipt and view fulfillment history |
| `/review` | ISA, SHA | Implemented stage-specific and state-scoped worklists with reference, family or synthetic identity filters |
| `/review/cases/:reference` | ISA, SHA | Implemented source comparison, checklist, remarks, case history, and decisions allowed for the current stage |
| `/review/status` | ISA, SHA | Implemented scheme and synthetic identity, family ID or reference ID lookup, including pending or final decision and card status |
| `/agency` | Agency | State-scoped cards, district and family filters, printing batches, CSV export, print date, and single or multiple card handover to a demo agent |
| `/agency/delivery/:reference` | Agency | State-scoped card and fulfillment history, agent details, and receipt verification after handover |
| `/review/card-actions` | SHA | State-scoped search by scheme, family, synthetic identity or demo card ID. Single or bulk selection, five deactivation reasons, remarks, confirmation and historical actions. |
| Role selection dialog in the workspace header | Staff with multiple assignments | Implemented selection from current grants, cancellation or confirmation, and navigation to the selected workspace. The server applies the active role. |

Use fixtures to exercise loading, no result, invalid and expired challenge, denied access, successful submission and retry states. Compare desktop and narrow layouts once public reference screenshots are available. [Unknown features](UNKNOWN_FEATURES.md) · [UI comparison](UI_PARITY_REPORT.md)
