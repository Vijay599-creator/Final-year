USE pmjay_platform;

CREATE TABLE IF NOT EXISTS recovery_enrollments (
  user_id     CHAR(36)    NOT NULL,
  commitment  BINARY(32)  NOT NULL,
  expires_at  DATETIME(6) NOT NULL,
  consumed_at DATETIME(6) NULL,
  revoked_at  DATETIME(6) NULL,
  PRIMARY KEY (user_id, commitment),
  INDEX idx_recovery_current (user_id, revoked_at, consumed_at, expires_at),
  CONSTRAINT fk_recovery_enrollment_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
