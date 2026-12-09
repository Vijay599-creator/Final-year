USE pmjay_platform;

CREATE TABLE IF NOT EXISTS qr_verifications (
  id           CHAR(36)     NOT NULL PRIMARY KEY,
  qr_token_id  CHAR(36)     NOT NULL,
  operator_id  CHAR(36)     NOT NULL,
  verified_at  TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_qr_verification_token (qr_token_id),
  INDEX idx_qr_verification_operator (operator_id, verified_at),
  CONSTRAINT fk_qr_verification_token FOREIGN KEY (qr_token_id) REFERENCES qr_tokens(id),
  CONSTRAINT fk_qr_verification_operator FOREIGN KEY (operator_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
