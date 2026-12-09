# API test report

Java 21 and Maven 3.9.11 packaged the Spring Boot app, and Vite built the production frontend. A fresh MySQL 8.0.46 schema initialized through V10 with a database-scoped account. A separate V9 demo database was backed up and upgraded to V10. A before-and-after comparison confirmed all its existing card and download records matched.

Twenty-two Playwright checks passed on the fresh schema. The core suite covered beneficiary OTP, CSC two-stage sign-in, staff password sign-in, session restoration, operator e-KYC, scoped family search, assigned-role switching, FAQ and CSRF. The beneficiary e-KYC checks covered scoped access, incorrect identity OTP, consent, proof binding, operator dual verification, and rejection before identity verification.

The 100% case produced one active card. The 80% case and the gender-mismatch case at 0% entered `PENDING_ISA`. A concurrent submission for the 80% case produced one created request and one conflict. MySQL recorded three request events, one card, and one download. The browser downloaded the PDF after a separate OTP, and replaying that OTP failed. Text extracted from the PDF confirmed the demonstration and eligibility markings.

The review scenarios verified direct ISA approval and PDF download by the beneficiary, ISA referral, SHA approval, and final SHA rejection. Two SHA sessions submitted approval for the same case. One received HTTP 200 and the other HTTP 409. MySQL showed five decisions, eleven case events, three issued cards including one automatic approval, and two downloads. The rejected case had no card.

Moving the demo ISA reviewer to a different assigned state removed a known case from both search views and blocked its detail and decision endpoints. Restoring the state grant made the pending case visible again in the same session.

Family-change tests verified that a pending identity link leaves the approved card intact and an ISA approval applies the link. A sample-document addition was referred by ISA and approved by SHA, which created one identified member. A second addition received one accepted request and one conflict under concurrent submission, then reached rejection without creating a member. The tests also covered wrong document content, out-of-scope family access, synthetic identity validation, and review-scope evidence download. MySQL recorded zero cards issued by the three family-change requests and a 64-character SHA-256 for each submitted addition.

Fulfillment checks verified desk receipt with two demo OTPs, a two-card print batch, CSV download, a valid print date, agent handover and agency receipt. The API rejected duplicate selection, early handover, a future print date, desk delivery for a batched card and cross-session receipt verification. Concurrent agency confirmations returned one success and one conflict. MySQL recorded one print batch, one handover batch, two receipts and eight fulfillment events. The delivered cards retained active status. Changing the agency's assigned state blocked the existing batch export, card detail and receipt challenge.

SHA card-action tests verified cancellation and confirmation on a phone, ISA denial, outstanding PDF and delivery proof rejection, and atomic bulk validation. Concurrent SHA requests produced one deactivation and one conflict for the same card. A mixed batch exported and marked printed its active card and rejected the inactive card at handover. MySQL recorded four deactivations and one matching event per card, with both earlier receipts and downloads preserved. Removing the SHA state grant for a card blocked its search and deactivation.

Role switching tests covered cancellation, switching from PMAM to ISA and agency and back to PMAM, restoring the active role on reload, denying an unassigned role, and denying beneficiary access to the switch endpoint. One of two concurrent requests from the same session switched successfully. MySQL recorded four successful switches during the suite. A separate check removed the demo agency assignment in MySQL and confirmed that the next protected request returned HTTP 401. Restoring the assignment left the invalidated session signed out.

Card sharing checks verified link creation, clipboard copying in Chromium, recipient preview in a separate browser context, the limited preview fields, link replacement, and SHA deactivation. The browser confirmed that a successful download appeared in history after reload. The API still returned the same history after deactivation. A separate MySQL-backed check confirmed the ten-minute expiry, the stored token digest, and HTTP 404 when the stored expiry passed while the card was still active.

| Planned test | Required result |
| --- | --- |
| Additional sign-in cases | Wall-clock expiration and deployment HTTPS cookie behavior |
| Additional browser coverage | Confirm device-native share menus on supported devices and run the acceptance suite in a second browser engine. |
