-- Run against a fresh schema; all synthetic test writes are rolled back.
BEGIN;
SET LOCAL search_path = securetrust, pg_catalog;
DO $$
DECLARE
  beneficiary uuid := gen_random_uuid();
  operator_id uuid := gen_random_uuid();
  qr_id uuid;
  event_id uuid := gen_random_uuid();
  commitment bytea := decode(repeat('ab', 32), 'hex');
  legacy_json text := '{"z": 1, "a": [true, null]}';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM audit_chain_head WHERE id = 1 AND last_block_index = 0
    AND last_block_hash = repeat('0', 64)) THEN
    RAISE EXCEPTION 'Missing initial ledger head';
  END IF;
  INSERT INTO users (id, role, full_name, username, updated_at) VALUES
    (beneficiary, 'beneficiary', 'Synthetic Beneficiary', 'test-beneficiary', '2000-01-01T00:00:00Z'),
    (operator_id, 'hospital_operator', 'Synthetic Operator', 'test-operator', '2000-01-01T00:00:00Z');
  UPDATE users SET failed_login_count = 1 WHERE id = beneficiary;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = beneficiary AND updated_at > '2000-01-01T00:00:00Z') THEN
    RAISE EXCEPTION 'User timestamp was not updated';
  END IF;
  BEGIN
    INSERT INTO users (id, role, full_name, username)
    VALUES (gen_random_uuid(), 'beneficiary', 'Synthetic Duplicate', 'TEST-BENEFICIARY');
    RAISE EXCEPTION 'Case-insensitive username uniqueness failed';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  INSERT INTO otp_challenges (id, user_id, otp_hash, expires_at)
    VALUES (gen_random_uuid(), beneficiary, 'synthetic-placeholder', statement_timestamp() + interval '5 minutes');
  IF NOT EXISTS (SELECT 1 FROM otp_challenges WHERE user_id = beneficiary AND failed_attempts = 0) THEN
    RAISE EXCEPTION 'Missing OTP attempt counter default';
  END IF;
  INSERT INTO qr_tokens (user_id, token_id, token_hash, expires_at)
    VALUES (beneficiary, 'synthetic-qr', 'synthetic-placeholder', statement_timestamp() + interval '5 minutes')
    RETURNING id INTO qr_id;
  INSERT INTO qr_verifications (id, qr_token_id, operator_id) VALUES (gen_random_uuid(), qr_id, operator_id);
  BEGIN
    INSERT INTO qr_verifications (id, qr_token_id, operator_id) VALUES (gen_random_uuid(), qr_id, operator_id);
    RAISE EXCEPTION 'Duplicate QR verification accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO recovery_files VALUES (operator_id, commitment, decode('abcd', 'hex'));
    RAISE EXCEPTION 'Orphan recovery file accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  INSERT INTO recovery_enrollments (user_id, commitment, expires_at)
    VALUES (operator_id, commitment, statement_timestamp() + interval '1 day');
  INSERT INTO recovery_files VALUES (operator_id, commitment, decode('abcd', 'hex'));

  INSERT INTO audit_log (id, user_id, event_type, details) VALUES (event_id, operator_id, 'schema_check', legacy_json::json);
  IF (SELECT details::text FROM audit_log WHERE id = event_id) IS DISTINCT FROM legacy_json THEN
    RAISE EXCEPTION 'Audit JSON input was normalized';
  END IF;
  INSERT INTO audit_blocks (block_index, event_id, previous_hash, event_hash, block_hash, digest_version)
    VALUES (1, event_id, repeat('0', 64), repeat('a', 64), repeat('b', 64), 2);
  BEGIN
    DELETE FROM audit_log WHERE id = event_id;
    RAISE EXCEPTION 'An anchored audit event could be deleted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END;
$$;
ROLLBACK;
