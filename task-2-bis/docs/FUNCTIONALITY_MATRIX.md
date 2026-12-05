# Functionality matrix

All 18 modules in the brief have a demonstration slice. Card download and sharing include OTP-protected PDFs, per-account history and expiring links. Current live reference behavior remains unverified. [API test report](API_TEST_REPORT.md)

| Module | Role | Acceptance check for the prototype |
| --- | --- | --- |
| 01 Landing and login | Public | Responsive independent landing page and clear entry points for all supported sign-in modes |
| 02 Beneficiary login | Beneficiary | Validate synthetic mobile input, CAPTCHA and OTP with expired and invalid challenge handling |
| 03 Operator login | PMAM and assigned staff | Validate identity and allow only provisioned password, demo OTP and documented simulated modes |
| 04 CSC login | CSC | Run a local simulated sign-in and open an authorized operator workspace |
| 05 Operator e-KYC | PMAM, CSC | Complete a separate demo proof and gate actions that require verified operator status |
| 06 Beneficiary search | Authorized users | Apply scheme and location filters and scoped family, synthetic identifier, name or state ID lookup |
| 07 e-KYC and card generation | Beneficiary, PMAM, CSC | Submit allowed profile data and demonstrate gender mismatch scoring, configurable auto-approval and manual review |
| 08 Link Aadhaar simulation | PMAM, CSC | Link a visibly synthetic identifier through dual verification and a reviewable request |
| 09 Add family member | PMAM, CSC | Submit synthetic member details and a fixture document, then promote the member only after approval |
| 10 Card download and share | Beneficiary, authorized staff | Verify OTP for marked PDF downloads, show the issuing account's download history, and create an expiring link for active-card previews |
| 11 Card delivery | PMAM, CSC | Complete a receiver simulation and record a valid delivery event |
| 12 ISA review | ISA | Review assigned cases and record approval or a reasoned recommendation for rejection |
| 13 SHA review | SHA | Resolve an assigned case and record a final decision and its history |
| 14 Card status | ISA, SHA | Find an in-scope case and display its review and card status |
| 15 Agency production | Agency | Queue print batches, export CSV, record the print date, assign agents and verify receipt |
| 16 SHA card action | SHA | Deactivate eligible selected cards with a reason and a confirmation |
| 17 Switch role | Users with assignments | Confirm the role exists in current assignments and apply its authorization on the next request |
| 18 FAQ | Public | Publish independently worded answers grounded in the official references when available |

Passkeys, QR verification, tamper-evident audit, Fabric anchoring, Shamir recovery, anomaly detection, zero-trust authorization, notifications and operator analytics are later acceptance tracks. Keep enhancement milestones independent of each core workflow and validate their own behavior before claiming completion.
