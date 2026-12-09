-- ============================================================
-- PM-JAY Secure Platform — Phase 17 Schema Extension
-- Dynamic QR Tokens, Blockchain Audit Blocks, Shamir Recovery
-- ============================================================

USE pmjay_platform;

-- 1. Dynamic QR Tokens Table (Revocable, zero PII in QR payload)
CREATE TABLE IF NOT EXISTS qr_tokens (
  id           CHAR(36)     PRIMARY KEY DEFAULT (UUID()),
  user_id      CHAR(36)     NOT NULL,
  token_id     VARCHAR(64)  NOT NULL UNIQUE,
  token_hash   VARCHAR(255) NOT NULL,
  purpose      VARCHAR(50)  NOT NULL DEFAULT 'card_verification',
  expires_at   TIMESTAMP    NOT NULL,
  revoked_at   TIMESTAMP    NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_qr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_qr_user  (user_id),
  INDEX idx_qr_token (token_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tamper-Evident Audit Ledger (Permissioned Blockchain Simulation)
CREATE TABLE IF NOT EXISTS audit_blocks (
  block_index   BIGINT       AUTO_INCREMENT PRIMARY KEY,
  event_id      CHAR(36)     NOT NULL,
  previous_hash VARCHAR(64)  NOT NULL,
  event_hash    VARCHAR(64)  NOT NULL,
  block_hash    VARCHAR(64)  NOT NULL UNIQUE,
  nonce         BIGINT       NOT NULL DEFAULT 0,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_block_event FOREIGN KEY (event_id) REFERENCES audit_log(id) ON DELETE CASCADE,
  INDEX idx_block_event (event_id),
  INDEX idx_block_hash  (block_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Shamir Emergency Recovery Configs & Audit
CREATE TABLE IF NOT EXISTS emergency_recovery_events (
  id            CHAR(36)     PRIMARY KEY DEFAULT (UUID()),
  operator_id   CHAR(36)     NOT NULL,
  status        ENUM('initiated','completed','failed') NOT NULL DEFAULT 'initiated',
  shares_used   INT          NOT NULL DEFAULT 0,
  ip_address    VARCHAR(45)  NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rec_op FOREIGN KEY (operator_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
