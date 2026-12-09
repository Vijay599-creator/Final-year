-- psql: quiet, tuples-only, unaligned, stop on error. Redirect only to restricted storage.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT json_build_object(
  'format', 'securetrust-ledger-v1',
  'index', h.last_block_index::text,
  'hash', h.last_block_hash::text,
  'unanchored', (SELECT count(*)::text FROM securetrust.audit_log e
                 WHERE NOT EXISTS (SELECT 1 FROM securetrust.audit_blocks b WHERE b.event_id = e.id))
)::text
FROM securetrust.audit_chain_head h WHERE h.id = 1;

SELECT json_build_object(
  'block_index', b.block_index::text, 'previous_hash', b.previous_hash,
  'event_hash', b.event_hash, 'block_hash', b.block_hash, 'digest_version', b.digest_version,
  'created_at', to_char(b.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'block_epoch', trim_scale(extract(epoch FROM b.created_at))::text, 'nonce', b.nonce::text,
  'event_id', e.id::text, 'user_id', e.user_id::text, 'event_type', e.event_type,
  'auth_method', e.auth_method, 'ip_address', e.ip_address, 'user_agent', e.user_agent,
  'event_details', e.details::text,
  'event_created_at', to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'event_epoch', trim_scale(extract(epoch FROM e.created_at))::text
)::text
FROM securetrust.audit_blocks b
LEFT JOIN securetrust.audit_log e ON e.id = b.event_id
ORDER BY b.block_index;
COMMIT;
