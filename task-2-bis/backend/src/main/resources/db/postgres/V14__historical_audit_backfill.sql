-- Backfill historical source records as newly queued proofs, preserving recorded timestamps.
-- Existing live proofs are retained. Historical proofs carry a distinct prefix.

INSERT INTO workflow_audit_outbox (id, request_ref, event_type, created_at)
SELECT gen_random_uuid()::text, e.request_ref, CONCAT('bis_history_request_', e.id, '_', LOWER(e.event_type)), e.occurred_at
FROM request_events e
WHERE NOT EXISTS (
    SELECT 1 FROM workflow_audit_outbox o
    WHERE o.request_ref = e.request_ref AND o.event_type = CONCAT('bis_history_request_', e.id, '_', LOWER(e.event_type))
);

INSERT INTO workflow_audit_outbox (id, request_ref, event_type, created_at)
SELECT gen_random_uuid()::text, c.request_ref, 'bis_history_card_issued', c.issued_at
FROM cards c
WHERE NOT EXISTS (
    SELECT 1 FROM workflow_audit_outbox o
    WHERE o.request_ref = c.request_ref AND o.event_type = 'bis_history_card_issued'
);

INSERT INTO workflow_audit_outbox (id, request_ref, event_type, created_at)
SELECT gen_random_uuid()::text, c.request_ref, CONCAT('bis_history_card_', e.id, '_', LOWER(e.event_type)), e.occurred_at
FROM card_fulfillment_events e JOIN cards c ON c.reference = e.card_ref
WHERE NOT EXISTS (
    SELECT 1 FROM workflow_audit_outbox o
    WHERE o.request_ref = c.request_ref AND o.event_type = CONCAT('bis_history_card_', e.id, '_', LOWER(e.event_type))
);
