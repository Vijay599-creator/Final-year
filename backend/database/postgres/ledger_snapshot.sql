-- Pipe this directly to the verifier; the snapshot contains private audit fields.
-- One statement gives the rows, head and pending count the same MVCC snapshot.
SELECT json_build_object(
  'head', (SELECT json_build_object('last_block_index', last_block_index::text,
    'last_block_hash', last_block_hash) FROM securetrust.audit_chain_head WHERE id = 1),
  'pending', (SELECT count(*)::text FROM securetrust.audit_log e
    WHERE NOT EXISTS (SELECT 1 FROM securetrust.audit_blocks b WHERE b.event_id = e.id)),
  'blocks', COALESCE((
    SELECT json_agg(snapshot ORDER BY sort_index) FROM (
      SELECT b.block_index AS sort_index, b.block_index::text AS block_index,
        b.digest_version, b.previous_hash, b.event_hash, b.block_hash, b.nonce::text,
        to_char(b.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
        trim_scale(extract(epoch FROM b.created_at))::text AS block_epoch,
        e.id::text AS event_id, e.user_id::text, e.event_type, e.auth_method,
        e.ip_address, e.user_agent, e.details::text AS event_details,
        to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS event_created_at,
        trim_scale(extract(epoch FROM e.created_at))::text AS event_epoch
      FROM securetrust.audit_blocks b LEFT JOIN securetrust.audit_log e ON e.id = b.event_id
    ) AS snapshot
  ), '[]'::json)
);
