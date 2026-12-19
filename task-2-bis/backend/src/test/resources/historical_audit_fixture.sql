-- Disposable demo schema only. The assertion file rolls this transaction back.
BEGIN;
INSERT INTO requests (reference, member_id, submitted_by, kind, status, family_id)
VALUES ('45b94e20-39ab-4fcc-97e5-225d6aad236e', 1, 2, 'EKYC', 'APPROVED', 1);
INSERT INTO request_events (request_ref, actor_id, event_type, status, occurred_at)
VALUES ('45b94e20-39ab-4fcc-97e5-225d6aad236e', 2, 'SUBMITTED', 'APPROVED', '2020-01-01T00:00:00Z');
INSERT INTO cards (reference, request_ref, member_id, status, issued_at)
VALUES ('0e7ba524-8270-4541-9ab1-980de8eb75ba', '45b94e20-39ab-4fcc-97e5-225d6aad236e', 1, 'ACTIVE', '2020-01-02T00:00:00Z');
INSERT INTO card_fulfillment_events (card_ref, actor_id, event_type, occurred_at)
VALUES ('0e7ba524-8270-4541-9ab1-980de8eb75ba', 2, 'PRINTED', '2020-01-03T00:00:00Z');
INSERT INTO workflow_audit_outbox (id, request_ref, event_type, created_at, anchored_at)
VALUES ('eaa47e7f-5882-4c45-bd59-96ef00cc36a4','45b94e20-39ab-4fcc-97e5-225d6aad236e','bis_card_issued','2020-01-02T00:00:00Z','2020-01-04T00:00:00Z');
