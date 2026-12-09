-- ============================================================
-- PM-JAY Secure Platform — Phase 18 Schema Extension
-- New roles: CSC Operator, Agency Operator, ISA Approver, SHA Approver
-- Face biometric templates, Aadhaar/e-KYC records, integration adapters
-- ============================================================

USE pmjay_platform;

-- 1. Extend users.role ENUM to include the four new staff roles
ALTER TABLE users
  MODIFY COLUMN role ENUM(
    'beneficiary',
    'hospital_operator',
    'csc_operator',
    'agency_operator',
    'isa_approver',
    'sha_approver',
    'admin',
    'auditor'
  ) NOT NULL;

-- 2. Face biometric templates (stores only a hashed template reference,
--    never raw face images; biometric matching happens on-device)
CREATE TABLE IF NOT EXISTS face_biometric_templates (
  id            CHAR(36)     NOT NULL,
  user_id       CHAR(36)     NOT NULL,
  template_hash VARCHAR(64)  NOT NULL COMMENT 'SHA-256 of the on-device face template reference',
  device_id     VARCHAR(100) NULL COMMENT 'Device identifier where template was enrolled',
  status        ENUM('active','revoked') NOT NULL DEFAULT 'active',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_face_user_device (user_id, device_id),
  CONSTRAINT fk_face_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_face_user   (user_id),
  INDEX idx_face_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Aadhaar/e-KYC records (stores only a reference hash, never raw Aadhaar number)
CREATE TABLE IF NOT EXISTS aadhaar_ekyc_records (
  id              CHAR(36)     NOT NULL,
  user_id         CHAR(36)     NOT NULL,
  aadhaar_hash    VARCHAR(64)  NOT NULL COMMENT 'SHA-256 of Aadhaar number — never store plaintext',
  ekyc_status     ENUM('pending','verified','rejected','expired') NOT NULL DEFAULT 'pending',
  verified_at     TIMESTAMP    NULL,
  provider        VARCHAR(50)  NULL COMMENT 'Integration provider: uidai, mock, etc.',
  reference_id    VARCHAR(100) NULL COMMENT 'External provider reference',
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_aadhaar_user (user_id),
  CONSTRAINT fk_aadhaar_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_aadhaar_status (ekyc_status),
  INDEX idx_aadhaar_provider (provider)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Integration adapter configurations (dev/test providers identified)
CREATE TABLE IF NOT EXISTS integration_adapters (
  id             CHAR(36)      NOT NULL,
  name           VARCHAR(100)  NOT NULL COMMENT 'Adapter name: sms, email, aadhaar, government_api, blockchain',
  provider       VARCHAR(100)  NOT NULL COMMENT 'Provider: msg91, twilio, mock, uidai, nhapi, etc.',
  is_configured  TINYINT(1)    NOT NULL DEFAULT 0 COMMENT 'Whether real credentials are configured',
  is_mock        TINYINT(1)    NOT NULL DEFAULT 1 COMMENT 'Whether running in mock/dev mode',
  config_hash    VARCHAR(64)   NULL COMMENT 'SHA-256 of masked config — never store secrets',
  created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_adapter_name_provider (name, provider)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Insert default integration adapter records (mock/dev mode)
INSERT IGNORE INTO integration_adapters (id, name, provider, is_configured, is_mock, config_hash)
VALUES
  (UUID(), 'sms', 'msg91', 0, 1, SHA2('msg91:mock', 256)),
  (UUID(), 'sms', 'twilio', 0, 1, SHA2('twilio:mock', 256)),
  (UUID(), 'email', 'smtp', 0, 1, SHA2('smtp:mock', 256)),
  (UUID(), 'aadhaar', 'uidai', 0, 1, SHA2('uidai:mock', 256)),
  (UUID(), 'government_api', 'nhapi', 0, 1, SHA2('nhapi:mock', 256)),
  (UUID(), 'blockchain', 'mock', 0, 1, SHA2('blockchain:mock', 256));

-- 6. Update index on users.role for the expanded enum
DROP INDEX idx_users_role ON users;
CREATE INDEX idx_users_role ON users (role);