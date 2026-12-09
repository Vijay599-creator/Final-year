# BIS Workflow Lab — Task 2

An independent PM-JAY Beneficiary Identification System prototype for synthetic records. Task 2 has its own application and deployment boundary inside the repository.

## Run the current slice

Use Java 21 with Maven, Node.js and Docker Compose. From `task-2-bis/`, provide two local database passwords and start the separate demo database. Retain the generated passwords securely if you want to reuse that database volume.

```bash
export BIS_DB_PASSWORD="$(openssl rand -hex 24)"
export BIS_DB_ROOT_PASSWORD="$(openssl rand -hex 24)"
docker compose up -d mysql
export BIS_DB_URL='jdbc:mysql://127.0.0.1:3311/bis_lab?allowPublicKeyRetrieval=true&sslMode=DISABLED'
export BIS_DB_USER=bis_lab
(cd backend && mvn spring-boot:run)
```

In another terminal, start the Vite application.

```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5174/` on the same machine. The sign-in form provides a sample beneficiary and staff accounts. Under **Operator**, choose **CSC sign-in** and use the sample username and password shown in the form. Complete the password and CAPTCHA step, then the separate demo OTP and CAPTCHA. PMAM and CSC users complete the linked-identity e-KYC once before searching their assigned families. Beneficiaries can search their own sample family. The FAQ summarizes the manual.

In family search, choose **Start e-KYC** beside an identified member. Verify the synthetic identity, review the source and sample details, and submit with consent, the bundled sample portrait, and a demo PIN. Asha Demo reaches 100% and receives a demonstration card. Deepak Demo reaches exactly 80% and is sent to ISA review with the default configuration. An active card uses a separate OTP to download a marked PDF. To change the strict cutoff, set `BIS_AUTO_APPROVAL_THRESHOLD` to an integer between 0 and 100 before starting the backend.

From an active card, select **Create share link**, then copy it or use your browser's share menu when available. Anyone who can reach the lab and has the link can open the synthetic preview for 10 minutes. Replacing the link or deactivating the card ends access through the previous link. **Your download history** shows the last 20 successful OTP-protected downloads from your account for that card, including after deactivation.

In operator family search, a member with an active demo card can start **Link demo identity**. A family with an active demo card can start **Add family member**. Choose a catalog identity, complete both demo proofs, and submit for ISA review. For additions, use **Get sample supporting document** and attach that file. New members become eligible for separate e-KYC after their addition is approved.

Under **Operator**, select a demo ISA or SHA reviewer to open the review workspace. ISA can approve a pending request or refer it for rejection. SHA can approve or reject a referred case. The checklist, remarks, case history and any sample supporting document appear on the case page. **Card status** looks up state-scoped requests by scheme and reference, family or synthetic identity ID. Approved cards are available to the beneficiary or authorized operator from the family record.

Verified PMAM and CSC staff can open **Card delivery** from an active, unbatched family card. Confirm the simulated receiver and staff verification to record receipt. Under **Operator**, choose the **Agency operator** account to queue approved cards, export a print batch as CSV, enter the print date, and hand over one or more printed cards to a demo agent. Agency receipt verification opens after handover.

Sign in as **SHA reviewer** and open **Card actions** to find cards by family ID, synthetic identity or demo card ID. Select active cards, choose a reason, enter remarks and confirm. The card action retains the audit history and closes active-card download and fulfillment actions. Other active cards in a print batch can continue.

Under **Operator**, select **Multi-role operator** to sign in as a PMAM operator. Open **Switch role** in the header, choose **ISA reviewer** or **Agency operator**, and select **Proceed**. The account stays the same and the selected role determines which workspace and records you can access. Use the same control to return to the PMAM workspace.

With both services running against a fresh disposable schema and the default scoring configuration, use `npm run test:e2e` inside `frontend/`. The Playwright projects run core workflows, family changes, card fulfillment and SHA deactivation in that order. Install Chromium with `npx playwright install chromium` or set `BIS_CHROMIUM_PATH` to an existing executable. Compile the frontend with `npm run build` and package the Java app with `mvn package` inside `backend/`.

## Phase 1 deliverables

| Document | Purpose |
| --- | --- |
| [Reconnaissance report](docs/RECONNAISSANCE_REPORT.md) | Repository audit, source access and results |
| [Page inventory](docs/PAGE_INVENTORY.md) | Candidate screens, fields, actions and evidence |
| [Functionality matrix](docs/FUNCTIONALITY_MATRIX.md) | All 18 brief modules and their acceptance conditions |
| [Architecture](docs/ARCHITECTURE.md) | Application boundaries, data model and module order |
| [Unknown features](docs/UNKNOWN_FEATURES.md) | Reference and manual details still to confirm |
| [UI comparison](docs/UI_PARITY_REPORT.md) | Evidence and planned comparison |
| [API test report](docs/API_TEST_REPORT.md) | Preflight results and planned integration cases |
| [Security test report](docs/SECURITY_TEST_REPORT.md) | Test plan and current security evidence |
| [Known limitations](docs/KNOWN_LIMITATIONS.md) | Open dependencies and project boundaries |

The implemented workflows include simulated sign-in, CSC handoff, operator e-KYC, family search, beneficiary e-KYC, synthetic identity linking, family additions, ISA and SHA review, card status, OTP-protected PDF downloads and history, demo card sharing, desk delivery, agency fulfillment, SHA deactivation, assigned-role switching and FAQ.

The unified build serves this lab at the website root. Linked accounts can use SecureTrust authentication and security controls throughout their BIS workflows. The commands above are for standalone use. [Unified setup](../docs/DEPLOYMENT.md#combined-website)
