# Known limitations

- Cloud egress blocked the public BIS portal. The page inventory uses the uploaded manual and workflow. Live screenshots and network behavior remain unverified.
- The fulfillment workflow uses simulated receipt checks, a synthetic agent roster and CSV export. Physical QR and biometric checks, live SMS, a trained anomaly model and Fabric anchoring remain pending.
- Card links open synthetic previews for recipients who can reach the lab. Chromium verified the preview and replacement flow. Device-native share menus remain unverified.
- One synthetic account, `demo-multi`, demonstrates switching among PMAM, ISA and agency roles. Its workspaces use the existing Haryana fixtures.
- SHA card actions use the demo state's grants and record disposition for synthetic identities. The module affects only the lab's card lifecycle.
- Family changes use fixed catalog identities. Each candidate can be submitted once, and additions accept the supplied synthetic text fixture as supporting evidence.
- Review assignments are state-based. The current demo reviewers are assigned to Haryana.
- Beneficiary verification uses fixed synthetic source and identity details and a sample portrait. The fingerprint, iris, and face options simulate the interaction without device capture.
- The one-state search fixture represents a single documented Haryana sub-scheme. It contains synthetic demonstration records.
- Session and challenge state are local to one Java instance. The request throttle is per browser session in this slice. Multi-instance state, service-wide rate limiting and HTTPS acceptance are pending.
- The prototype uses a distinct design, synthetic records and simulated identity proofs. External production systems and government credentials are outside its scope.
- The unified website uses linked sign-in for explicitly mapped accounts. Unlinked synthetic BIS accounts continue to use demo sign-in. [Unified setup](../../docs/DEPLOYMENT.md#combined-website)
