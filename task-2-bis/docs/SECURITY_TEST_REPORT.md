# Security test report

The tested slice rejected requests missing CSRF, regenerated the session ID on login, and used an HttpOnly, SameSite=Strict cookie on loopback. The operator request to the beneficiary endpoint returned HTTP 403. Searching the beneficiary endpoint for another family's reference returned no result. The API blocked the correct answer after five failed attempts. HTTPS cookie testing and the broader cases below remain pending.

CSC requires both authentication stages within the originating session. The tests verified that the password stage alone leaves the session unauthenticated and that a second browser cannot use the issued OTP proof. Operator search returns HTTP 403 before e-KYC and enforces family assignments afterward. A concurrent e-KYC test produced one database update and one audit event. The successful challenge could not be reused.

Beneficiary proof is bound to the session, account, and member. The server denied unverified staff and out-of-scope users, required the operator's additional code for staff-assisted verification, and rejected a proof from another session. Concurrent submissions yielded one case. A queued case could not open a card challenge, and reusing a completed PDF download challenge was rejected.

Review tests blocked beneficiary access, omitted CSRF, incomplete checklists, and a decision reserved for the other review role. The server evaluated the assigned state on each request. A SHA decision required an ISA referral, and duplicate concurrent approvals yielded one decision, one event and one card for the case.

Family-change proofs are bound to the session, operator, action, target and synthetic identity. The staff endpoints denied beneficiary and out-of-scope CSC access. A numeric identity and a document with different content were rejected. The sample upload has size limits, is checked byte-for-byte, and is served under a fixed attachment filename. A concurrent duplicate produced one case and one conflict.

Fulfillment tests denied operator access to agency worklists and CSV exports. The agency's current state grant applied to both list and direct card or batch access. Receipt proof could not be used in a different session or for a different card. The server rejected an incorrect staff OTP and a replayed proof. Concurrent confirmation left one delivery and one delivery event for the card.

SHA card actions required the role, assigned state, explicit confirmation, a documented reason and remarks. Bulk requests were validated before any card changed. The server rejected an existing download OTP and an existing receipt proof after deactivation. Earlier review, delivery and production records remained readable by their authorized roles.

Role switching uses one active authority at a time. The tests rejected the retired session cookie, the prior CSRF token, an unassigned role, and a pending operator proof from before the switch. The tests also verified that ISA endpoints became unavailable after switching to agency and that removing the active grant invalidated the session on its next protected request. Successful switches wrote previous and selected roles to MySQL.

Share creation requires CSRF and family scope. The tests rejected unauthorized creation or history reads outside the actor's scope. A recipient with a valid token received a cache-disabled preview with four fields. Missing, superseded, expired and deactivated links returned HTTP 404. The share path left download history unchanged, and deactivation retained existing PDF download events.

| Boundary | Required evidence |
| --- | --- |
| Authorization | Each role accesses only its pages and scoped API records. Direct requests for another user's family, card, proof or attachment fail. |
| Session and CSRF | Login regenerates session identity. All browser writes require CSRF protection. Logout and expired sessions lose access. Role switching requires a current assignment. |
| Synthetic challenges | Proofs expire, attempts are limited, and atomic consumption prevents replay. Logs omit codes and authentication secrets. |
| Upload and export | Limit size, verify accepted fixture types, prevent inline execution, authorize download and neutralize spreadsheet formulas in text fields. |
| Privacy and audit | Accept only synthetic fixtures in demo workflows. Confirm secrets and raw credentials are absent from logs, errors and exports. Check that the audit event commits with its state transition. |
| Abuse resistance | Test rate limits, malformed bodies, stale transitions and bulk selection permissions. |
| Deployment | Confirm configured secrets, minimal service exposure, same-origin routing and TLS. |
