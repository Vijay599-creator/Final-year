# Backend integration report

Express serves the primary BIS bundle and keeps the existing SecureTrust APIs at `/api/`. It routes `/bis/api/` to Spring and strips browser-supplied identity headers before forwarding. With a valid SecureTrust cookie, the gateway supplies verified account and session metadata over loopback. Spring accepts that metadata only with the configured gateway key. The browser cannot select the identity or role in the exchange body.

Keyed account links in V11 map existing identities without copying credentials or profiles. Linked workflows reject demo login after provisioning. Each workflow request checks the bridged session, account mapping and active BIS role. SecureTrust refresh keeps the stable session identifier. Logout, recovery or account revocation ends its authority, and role switching preserves the linked session while rotating the BIS session and CSRF token. Workspaces continue to check state, family and operator verification grants.

V12 stores five-minute QR tokens for individual BIS cards. The signed payload carries a scheme, opaque token reference, and HMAC. Card scope and active status apply at issuance and verification. A transaction locks the card and atomically consumes the token. Existing SecureTrust account tokens continue to use the original service and format.

V13 queues workflow events in the same transaction as their originating state change. Express reads the queue and, on the same MySQL instance, appends a block to the existing ledger and marks the event anchored in one transaction. Only opaque case references and event codes go into workflow blocks. Reviewer case authorization applies before the app fetches case proofs and the chain's verification status. The local chain covers newly emitted workflow events.

Monitoring uses thresholds for three rejected sign-in checks or card scans and five card issuances within one hour. An operator sees their own signals. SHA sees counts for staff and cards associated with its assigned states plus its own activity. These review signals do not change eligibility or card decisions. [Configuration](docs/DEPLOYMENT.md#combined-website) · [Remaining issues](REMAINING_ISSUES.md)
