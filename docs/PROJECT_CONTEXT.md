# PMJAY SecureTrust project context

This final-year CSE project extends a React 18 and Vite 5 frontend with an Express API and a MySQL 8.0 database named `pmjay_platform`. Its scope includes WebAuthn passkeys, device-native user verification, Shamir emergency recovery, and tamper evidence for security events. The stored roles are `beneficiary`, `hospital_operator`, `admin`, and `auditor`.

The unified website serves the BIS React application at `/`. The SecureTrust API authenticates explicitly linked accounts, and Spring applies their current BIS grants. Critical BIS workflow events are copied into the local SecureTrust hash chain through a transactional queue on the same MySQL instance. [Unified setup](DEPLOYMENT.md#combined-website)

The cloud implementation baseline is the uploaded 68-entry `pmjay-securetrust-source.zip`, SHA-256 `da2cfdcd1c54b7a9301a7b17ff3c713fd9a08a1bc0da912cc3ee1756845520f9`. The Windows source described in the handover and the newer snapshot described in the historical audit have yet to be compared with this implementation.

The [development log](DEVELOPMENT_LOG.md) records the current changes and validation. The Phase 17 plan and initial audit at the repository root record historical work.

Releases use separate process-liveness and database-backed readiness endpoints. The QR migration and camera workflow have a [deployment guide](DEPLOYMENT.md) and [test report](QR_VERIFICATION_TEST_REPORT.md). Production acceptance includes an approved database target, a stable HTTPS origin, and a physical camera run.

Staff recovery enrollment requires a fresh WebAuthn assertion with authenticator user verification. Hardware acceptance should record whether the operating system used a PIN, biometric, or other authenticator mechanism. The application receives the signed user-verification flag.

Beneficiary password and virtual-passkey sign-in passed at the Vite development origin. The mobile acceptance run needs a reachable HTTPS origin, live MSG91 configuration for SMS, and a physical phone. See the [mobile OTP report](MOBILE_OTP_TEST_REPORT.md) and [passkey report](PASSKEY_MOBILE_TEST_REPORT.md).

The MySQL audit chain records recovery operations with their state changes. V2 hashes cover all stored audit event fields. V1 blocks retain their historical digest coverage. Administrators can anchor pending records and auditors can verify the chain from a read-only snapshot.

Staff recovery can include one browser-encrypted file. The browser wraps the file key using a key derived from trustee shares and sends a separate authentication proof. Recovery artifacts, genuine claims and external identity verification have different trust boundaries. The academic portal displays recorded account fields and requires an approved provider for real benefits or claims.
