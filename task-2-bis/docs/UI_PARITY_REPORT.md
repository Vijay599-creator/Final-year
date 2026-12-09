# UI comparison report

Reviewed reference screenshots from the supplied manual pp. 9–12, 16, 18, 30 and 36, including the two-role landing screen, operator mode selector, family search, e-KYC, ISA worklist and agency workspace. The manual's landing page places a role-aware form next to a photo banner. Live capture remains pending because Playwright could not establish the connection through the Cloud proxy. [Reconnaissance report](RECONNAISSANCE_REPORT.md)

For each verified public route, capture the reference and prototype at 1440×900 and 390×844. Record route, viewport, state and observed differences. Compare controls, reading order, field coverage, actions, validation and responsive access. For protected workflows, use manual screenshots supplied by the user and the written procedures as evidence. Keep real user data out of screenshots.

The prototype will use its own visual identity. The comparison will measure workflow and responsive usability, including keyboard focus, readable error and success feedback, and access to tables and dialogs at narrow widths.

The prototype captures show the manual's documented two-entry sign-in sequence in the lab's own layout and identity. Chromium confirmed that the challenge form had no horizontal overflow at either viewport. [Desktop capture](screenshots/sign-in-desktop.png) · [Phone capture](screenshots/sign-in-phone.png)

The CSC handoff follows the password, CAPTCHA, then OTP and CAPTCHA sequence from manual pp. 13–14. The operator workspace follows the individual verification and proceed sequence on p. 15. Chromium showed the stored verified status in a new CSC session and found no horizontal overflow at the captured viewports. [CSC verification on phone](screenshots/csc-verification-phone.png) · [Verified operator workspace](screenshots/operator-ekyc-desktop.png)

The beneficiary e-KYC screens cover the proof, comparison, submission outcome, and OTP-protected download sequence from manual pp. 18–20 and 26–27. The prototype uses a bundled sample portrait and clearly marked local proof simulations. Chromium showed the issued card after a mobile reload and the ISA referral after reopening its case. [Approved card on phone](screenshots/beneficiary-card-phone.png) · [Pending ISA case](screenshots/beneficiary-pending-review.png)

The reviewer workspace implements the stage worklists, source comparison, checklist, remarks and card-status lookup from manual pp. 29–35. Decision history displays in India Standard Time. Chromium verified case lookup and final rejection at a 390-pixel viewport without horizontal overflow. [ISA case review](screenshots/isa-case-review.png) · [SHA decision on phone](screenshots/sha-rejection-phone.png)

Identity linking and family addition follow the dual verification, details and review-request sequence described in manual pp. 21–25. The prototype uses selectable sample profiles and a fixed synthetic document. Chromium captured the pending identity link on desktop and the submitted family addition at 390 pixels. [Identity link request](screenshots/identity-link-review.png) · [Family addition on phone](screenshots/family-addition-review.png)

The fulfillment screens follow manual pp. 27–28 and 36–42. Verified staff can record receiver and staff confirmation, while the agency workspace shows print and handover batches, CSV download, dates, and demo agent assignments. Chromium captured the recorded desk receipt at 390 pixels and the agency handover on desktop. [Desk delivery on phone](screenshots/desk-delivery-phone.png) · [Agency handover](screenshots/agency-handover.png)

The SHA card-action screen follows manual pp. 43–44 for scheme and ID search, bulk selection, reason, remarks and confirmation. The phone flow demonstrated cancellation and completed deactivation, with stored reasons visible after the action. [SHA confirmation on phone](screenshots/sha-card-confirmation-phone.png) · [SHA card action history](screenshots/sha-card-deactivation-phone.png)

The role switch dialog follows manual p. 45. Staff select a role assigned to their account and choose **Proceed** to open its workspace. Chromium verified cancellation, successful navigation and session restoration after reload at a 390-pixel viewport. [Role selection on phone](screenshots/role-switch-phone.png) · [ISA workspace after switching](screenshots/switched-isa-phone.png)

The beneficiary and operator card actions cover the manual's share-to-app workflow on p. 7 through a temporary demo link. Chromium verified the recipient preview at 390 pixels and that replacing the link closed the previous preview on reload. Download history displays in India Standard Time. [Shared card on phone](screenshots/shared-card-phone.png)
