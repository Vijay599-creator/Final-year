# Task 2 architecture

## Application boundaries

| Layer | Design |
| --- | --- |
| Frontend | React and TypeScript with Vite, Tailwind and shadcn/ui building blocks. React Router defines accessible route layouts. React Hook Form and Zod validate form input before submission. |
| API | Java 21, Spring Boot, Spring Security, Bean Validation and OpenAPI. Resource controllers accept request DTOs and return response DTOs. Workflow services apply authorization and transitions. |
| Data | MySQL 8 with Flyway. JPA repositories, foreign keys, unique business identifiers and indexes for role worklists and scoped searches. |
| Runtime | Docker Compose for the app and its own MySQL schema. Nginx can route UI and API under a shared origin. GitHub Actions can build and test both projects independently. |
| Verification | JUnit 5 and Mockito for scoring, transitions and the service boundary. MySQL integration tests for writes and concurrency. Playwright for complete user journeys. |

Use scoped identifiers, a host-only HttpOnly session cookie, a CSRF token on writes, and session regeneration on authentication or role changes. Resolve role assignments and record scope in Spring Security and the service layer. Synthetic login and verification challenges have expiring state, attempt limits and one-time consumption. Local challenge delivery may show a clearly marked demo code in the simulator. Uploaded fixtures are size and type limited and served through authorized download endpoints.

CSC starts with `/api/auth/challenges` and `portal=CSC`. Only a valid password and CAPTCHA at `/api/auth/csc/continue` issue the second proof. The API opens a CSC session only after OTP and CAPTCHA verification at `/api/auth/verify`. Operator e-KYC binds a separate OTP to the authenticated account and session. The server guards the MySQL update against simultaneous verification, writes its event in the same transaction, and uses the stored status and `operator_family_access` to authorize family search.

Use a distinct identity, **BIS Workflow Lab**, with a persistent demonstration label and a neutral, high-contrast visual system. Reuse form fields, status badges, tables, dialogs and feedback states across workspaces. Create an original landing page with responsive entry cards and an aligned sign-in form. Use original visual assets and visibly mark all generated cards as demonstration cards.

## Relational model

| Domain | Tables and relations |
| --- | --- |
| Identity | `accounts` stores the primary sign-in role. `account_role_assignments` indexes each unique account and role grant. Spring stores sessions in memory. Passkey credentials are planned. |
| Families | `families`, `beneficiary_profiles`, `family_members` and authorized account access link eligibility fixtures and profiles to a family with indexed identifiers. |
| Verification | `verification_sessions` and `verification_events` bind a challenge to its purpose, account and target resource. |
| Cases | `requests` stores the common reference ID, state and versions. `ekyc_requests`, `identity_link_requests` and `family_addition_requests` store operation details. `approval_worklists`, `isa_decisions` and `sha_decisions` record assignments and decisions. A history table records state changes. |
| Cards | `cards` links approved cases to the cardholder and availability. `card_downloads`, `card_share_links` and `card_delivery` track access and delivery with time and actor. |
| Agency | `printing_batches`, `distribution_batches`, `delivery_agents` and batch item tables record individual and batch actions. |
| Security history | `role_switch_events` records the account, previous role, selected role and timestamp. General audit, notifications and recovery requests are planned enhancements. |

Create or update a case, append its state history and audit event, and issue any approved card in one transaction. Enforce unique issuance for the approved request. Use a guarded status update or row lock to reject stale review, deactivate and batch actions. Assign queue ownership and filter searches by the user's current authorization.

## Demonstration lifecycle

The session-bound beneficiary check uses an OTP or a fingerprint, iris, or face simulation with synthetic fixtures. A staff-assisted check requires a separate operator OTP. At submission the server scores the verified sample against the source record. A gender mismatch yields zero. With matching gender, exact name contributes 80 and birth year 20. A score strictly above `BIS_AUTO_APPROVAL_THRESHOLD` qualifies for automatic approval, and the default is 80. The scores and threshold are stored with the request.

V4 adds the fixtures, requests, e-KYC submissions, request events, cards and download history. A MySQL transaction locks the member and commits the request, details, audit event, updated member status and any issued card. A unique member-and-purpose key holds one e-KYC request per member. Pending cases are indexed by kind and status for ISA. An active card uses a separate, session-bound download OTP and a scoped PDF endpoint. The PDF is marked as a demonstration with synthetic data.

V5 adds the state grants and review decisions. Worklists use the authenticated stage and assigned states, while the status search can show completed or pending cases in that scope. ISA can approve a case or refer it to SHA. SHA approval completes a referred case and rejection closes it. A locking read ensures one decision per stage, with the decision, audit event and approved effect in one transaction. Manual e-KYC approval uses the same card issuer as automatic approval.

V6 adds a direct family reference to every request. Pending additions have a family reference and receive a member ID on approval. Operator dual proof binds the session, account, request type, target and catalog identity. Each synthetic identity can have one submitted family-change request. Linking records a match score and updates the member's linked identity after approval. An approved addition creates an identified member and the source fixture for later e-KYC. Family changes use the existing state-scoped review and status APIs. Only the bundled sample supporting document is accepted, and its SHA-256 is stored with the request evidence.

V7 separates card fulfillment from the card's active status. Agency state grants apply to worklists, exports, batch changes and receipt. An agency batch can include active cards from one scheme, state and district. The workflow queues the selected cards, records printing, assigns a synthetic agent at handover and verifies receipt. Verified operators can deliver active, unbatched cards in their assigned families. A receipt challenge binds the session, staff account, card and receiver reference. In OTP mode both demo codes are required. In fingerprint and iris modes the simulated receiver confirmation still requires the staff OTP. Sorted card locks, unique card records and transactional events protect each transition and receipt from duplication.

V8 adds a SHA-only, state-scoped card action. The service locks the entire selection before changing any card. It commits each card's deactivated status, the reviewer, reason, remarks, effective synthetic identity and fulfillment event together. Deceased records receive a synthetic lock marker, while eligibility expiry and impersonation receive a retention marker. Confirmation and bulk checks apply at the server. Downloads, receipt confirmation and family-change eligibility recheck active status. Existing receipts and print membership remain in history. CSV export and print completion use the active cards in a batch.

V9 backfills each account's primary role as an assignment. An authenticated staff account can switch to another current assignment through `POST /api/session/role`. The service checks both grants and records each successful switch in MySQL. A successful switch invalidates the old session and its pending proofs, opens a fresh session with one active authority, and issues a new CSRF token. Later requests recheck the active assignment and invalidate the session if the grant was removed. Each workspace continues to enforce its own state and record scopes.

V10 adds one share link per card and issuing account. CSRF, current role, family scope and active status apply at issuance. A card row lock serializes creation and replacement with card deactivation. MySQL stores a SHA-256 digest of a 256-bit random token with a ten-minute expiry. The share page passes the token from the URL fragment in a request header. The read endpoint applies current card status and expiry and returns a cache-disabled synthetic preview. The download history query uses the existing PDF event table and returns at most 20 records for the authenticated actor and scoped card.

Define each API and fixture at the start of its implementation slice. The first slice covers landing, role selection, challenge creation and verification, session checks and logout. Then build beneficiary lookup and family access, operator forms, ISA/SHA and agency workflows, and finally card status, role switching and FAQ. Add SecureTrust modules after core acceptance.

In the unified build, Express serves the BIS frontend at `/` and forwards `/bis/api/` to a Spring Boot context on loopback. Spring scopes its session cookie to `/bis`. Express checks linked SecureTrust sessions before forwarding trusted metadata, and Spring keeps the active role and scope checks. A workflow audit transaction links the BIS event queue to the existing SecureTrust hash chain across schemas. [Unified setup](../../docs/DEPLOYMENT.md#combined-website)
