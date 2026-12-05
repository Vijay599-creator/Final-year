# Reconnaissance report

## Repository audit

The existing `Final-year` checkout contains Task 1's React/Vite frontend, Express API, MySQL migrations, test suites and deployment documentation. Its beneficiary and staff portals already cover passkeys, SMS OTP configuration, one-time QR verification, account-bound recovery and a local audit chain. The BIS review roles, card approval, production and distribution workflows belong to Task 2. A separate `task-2-bis/` directory gives the new application its own source tree and database boundary. [Task 1 checkpoint](../../docs/TASK_1_CHECKPOINT.md)

## Reference and tool access

| Source or check | Observed result |
| --- | --- |
| Public BIS URL with curl | Cloud's egress proxy denied the HTTPS tunnel with HTTP 403 before site content loaded. The policy's package-manager allowlist did not include the BIS host. |
| Same URL with Playwright and Chromium | Navigation through the configured proxy returned `net::ERR_TUNNEL_CONNECTION_FAILED`. No public page content rendered. |
| Supplied files | Reviewed the 18-module brief, the 46-page BIS 2.0 User Manual v7.0 and the five-page BIS Card Generation Workflow (`BIS.pdf`). |
| Apper, Firecrawl and Composio | No callable tools for these plugins were available in this session. |
| Build prerequisites | Java 21, Node.js, Playwright, Chromium, Docker Compose and a cached MySQL 8 image were present. Maven Central and the npm registry returned HTTP 200. Maven 3.9.11 was downloaded from Maven Central, checked against its SHA-512 and launched with Java 21. |

The supplied URL is the only confirmed public reference entry point. The PDFs document the protected workspaces and show historical screenshots. Current HTML, public links, network requests and responsive behavior still require live access. [Reference portal](https://beneficiary.nha.gov.in/) · [Page inventory](PAGE_INVENTORY.md) · [Unknown features](UNKNOWN_FEATURES.md)

## Confirmed from the documents

- Manual pp. 9–15 shows two login entries, verification before authentication, six-digit beneficiary OTP and CAPTCHA, the configured operator mode list, two-stage CSC login and operator e-KYC with a linked-number OTP.
- Manual pp. 16–28 covers scheme and sub-scheme search, rural and urban criteria, dual verification, conditional photo and profile fields, identity linking, member addition, card download and receiver delivery. Workflow PDF pp. 2–5 adds Haryana Family ID or PPP ID and the NHM and HKRN sub-schemes.
- Manual pp. 29–35 confirms that ISA approval permits download, ISA recommendations for rejection reach SHA, and the approver Card Status page is for ISA and SHA. Manual pp. 36–45 shows agency print and distribution batches, SHA-only deactivation and assigned-role switching.
- Manual p. 46 restricts family addition to operators in one answer and includes it in a general beneficiary feature list in another. The prototype follows the explicit operator restriction. The same page lists free card issuance, one card per eligible member, and state-specific supporting documents.

## Phase result

Prepared the assessment under `task-2-bis/`, including the architecture, page and module inventories, and API, security and UI test plans. Confirmed the documented sign-in and role transitions before beginning the first implementation slice.
