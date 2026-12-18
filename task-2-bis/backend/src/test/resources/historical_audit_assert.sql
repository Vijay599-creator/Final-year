DO $$
BEGIN
  IF (SELECT COUNT(*) FROM workflow_audit_outbox
      WHERE request_ref = '45b94e20-39ab-4fcc-97e5-225d6aad236e') <> 4 THEN
      RAISE EXCEPTION 'Backfill missing rows or duplicated source records';
  END IF;
  IF (SELECT COUNT(*) FROM workflow_audit_outbox
      WHERE request_ref = '45b94e20-39ab-4fcc-97e5-225d6aad236e'
      AND event_type LIKE 'bis_history_%' AND anchored_at IS NULL
      AND created_at IN ('2020-01-01T00:00:00Z','2020-01-02T00:00:00Z','2020-01-03T00:00:00Z')) <> 3 THEN
      RAISE EXCEPTION 'Backfill changed historical recorded time or fabricated anchor';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM workflow_audit_outbox
      WHERE id = 'eaa47e7f-5882-4c45-bd59-96ef00cc36a4'
      AND anchored_at = '2020-01-04T00:00:00Z') THEN
      RAISE EXCEPTION 'Existing anchor modified';
  END IF;
END $$;
ROLLBACK;
