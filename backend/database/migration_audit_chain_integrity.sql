USE pmjay_platform;

-- Run once with the legacy application stopped and its audit history backed up.
-- The unique key rejects duplicate anchors without rewriting historical rows.
ALTER TABLE audit_blocks
  DROP FOREIGN KEY fk_block_event,
  ADD COLUMN digest_version TINYINT UNSIGNED NOT NULL DEFAULT 1,
  ADD UNIQUE KEY uq_audit_block_event (event_id),
  DROP INDEX idx_block_event,
  ADD CONSTRAINT fk_audit_block_event FOREIGN KEY (event_id) REFERENCES audit_log(id) ON DELETE RESTRICT;

CREATE TABLE audit_chain_head (
  id               TINYINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id = 1),
  last_block_index BIGINT           NOT NULL,
  last_block_hash  CHAR(64)         NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO audit_chain_head (id, last_block_index, last_block_hash)
VALUES (
  1,
  COALESCE((SELECT block_index FROM audit_blocks ORDER BY block_index DESC LIMIT 1), 0),
  COALESCE((SELECT block_hash FROM audit_blocks ORDER BY block_index DESC LIMIT 1), REPEAT('0', 64))
);
