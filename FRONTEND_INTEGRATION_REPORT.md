# Frontend integration report

The unified build has one React root in the BIS frontend. The landing screen opens beneficiary and operator sign-in, with existing demo methods and CSC entry. Passkey and linked-password sign-in appear in the same role panel. Staff recovery opens from operator sign-in. The workspace header brings linked accounts to **Account security**, which reuses SecureTrust passkey management and the existing recovery dialogs.

Card generation displays a signed verification QR on the active card page beside OTP PDF download and sharing. A verified operator can open the existing camera, image upload or paste scanner from the operator workspace. Case reviewers see **Audit integrity** alongside their case history. Operators can refresh their own monitoring signals and SHA can open its assigned-state view from the review navigation.

The BIS routes, role switch and appearance carry forward the supplied manual's workflow without official government marks. The scanner and QR renderer load on demand. The archived Task 1 source and standalone entry remain available for maintenance. [Visual verification](UI_PARITY_REPORT.md) · [Page and feature mapping](INTEGRATION_MAPPING.md)
