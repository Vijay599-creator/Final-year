USE pmjay_platform;

CREATE TABLE IF NOT EXISTS recovery_files (
  user_id      CHAR(36)   NOT NULL,
  commitment   BINARY(32) NOT NULL,
  envelope     MEDIUMBLOB NOT NULL,
  PRIMARY KEY (user_id, commitment),
  CONSTRAINT fk_recovery_file_enrollment
    FOREIGN KEY (user_id, commitment) REFERENCES recovery_enrollments(user_id, commitment) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
