-- ============================================================
-- PM-JAY Secure Platform — Database Schema
-- MySQL 8.0+
-- ============================================================

CREATE DATABASE IF NOT EXISTS pmjay_platform
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE pmjay_platform;

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id            CHAR(36)       NOT NULL,
  role          ENUM('beneficiary','hospital_operator','admin','auditor') NOT NULL,
  email         VARCHAR(255)   NULL,
  phone         VARCHAR(15)    NULL,
  abha_id       VARCHAR(20)    NULL COMMENT 'Ayushman Bharat Health Account ID',
  username      VARCHAR(100)   NULL COMMENT 'Operator login identifier',
  password_hash VARCHAR(255)   NULL COMMENT 'bcrypt hash; NULL for OTP-only beneficiaries',
  full_name     VARCHAR(255)   NOT NULL,
  state_code    VARCHAR(5)     NULL COMMENT 'ISO 3166-2:IN state code',
  status        ENUM('active','suspended','pending') NOT NULL DEFAULT 'active',
  failed_login_count INT       NOT NULL DEFAULT 0,
  locked_until  TIMESTAMP      NULL,
  created_at    TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email    (email),
  UNIQUE KEY uq_users_phone    (phone),
  UNIQUE KEY uq_users_abha_id  (abha_id),
  UNIQUE KEY uq_users_username (username),
  INDEX idx_users_role         (role),
  INDEX idx_users_status       (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- OTP CHALLENGES
-- ============================================================
CREATE TABLE IF NOT EXISTS otp_challenges (
  id          CHAR(36)     NOT NULL,
  user_id     CHAR(36)     NOT NULL,
  otp_hash    VARCHAR(255) NOT NULL COMMENT 'bcrypt hash of OTP — never store plaintext',
  purpose     ENUM('login','registration') NOT NULL DEFAULT 'login',
  expires_at  TIMESTAMP    NOT NULL,
  used_at     TIMESTAMP    NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_otp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_otp_user    (user_id),
  INDEX idx_otp_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- WEBAUTHN CREDENTIALS (public key credential metadata only)
-- Private keys NEVER stored — they remain on user's device
-- ============================================================
CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id              CHAR(36)       NOT NULL,
  user_id         CHAR(36)       NOT NULL,
  credential_id   VARCHAR(1024)  NOT NULL COMMENT 'base64url-encoded credential ID from authenticator',
  public_key      TEXT           NOT NULL COMMENT 'COSE public key, base64url-encoded',
  sign_count      BIGINT         NOT NULL DEFAULT 0 COMMENT 'Authenticator sign counter for replay detection',
  transports      JSON           NULL     COMMENT 'Array of transport hints: usb, nfc, ble, internal, hybrid',
  credential_name VARCHAR(100)   NOT NULL DEFAULT 'My Passkey',
  backed_up       TINYINT(1)     NOT NULL DEFAULT 0 COMMENT 'BE flag: credential is backed up by authenticator platform',
  status          ENUM('active','revoked') NOT NULL DEFAULT 'active',
  created_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at    TIMESTAMP      NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_credential_id (credential_id(255)),
  CONSTRAINT fk_webauthn_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_webauthn_user   (user_id),
  INDEX idx_webauthn_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- WEBAUTHN CHALLENGES (server-side challenge state)
-- Short-lived (2 min TTL); never reusable
-- ============================================================
CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id          CHAR(36)     NOT NULL,
  session_key VARCHAR(255) NOT NULL COMMENT 'Random key binding browser session to server challenge',
  challenge   VARCHAR(512) NOT NULL COMMENT 'base64url-encoded 32-byte random challenge',
  type        ENUM('registration','authentication') NOT NULL,
  user_id     CHAR(36)     NULL COMMENT 'NULL during authentication (unknown until credential matched)',
  expires_at  TIMESTAMP    NOT NULL,
  used_at     TIMESTAMP    NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_challenge_session (session_key),
  INDEX idx_challenge_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- REFRESH TOKEN STORE (JWT refresh token rotation)
-- ============================================================
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          CHAR(36)     NOT NULL,
  user_id     CHAR(36)     NOT NULL,
  token_hash  VARCHAR(255) NOT NULL COMMENT 'SHA-256 hash of the opaque refresh token',
  expires_at  TIMESTAMP    NOT NULL,
  revoked_at  TIMESTAMP    NULL,
  ip_address  VARCHAR(45)  NULL,
  user_agent  TEXT         NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_token_hash (token_hash),
  CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_rt_user    (user_id),
  INDEX idx_rt_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- AUDIT LOG
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_log (
  id          CHAR(36)     NOT NULL,
  user_id     CHAR(36)     NULL COMMENT 'NULL for unauthenticated events (e.g. failed login attempt)',
  event_type  VARCHAR(100) NOT NULL COMMENT 'login_success, passkey_registered, passkey_revoked, etc.',
  auth_method VARCHAR(50)  NULL     COMMENT 'password, otp, passkey',
  ip_address  VARCHAR(45)  NULL,
  user_agent  TEXT         NULL,
  details     JSON         NULL     COMMENT 'Non-sensitive context only',
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_audit_user   (user_id),
  INDEX idx_audit_event  (event_type),
  INDEX idx_audit_time   (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- CLEANUP EVENT: Expire old challenges automatically
-- ============================================================
DELIMITER $$
CREATE EVENT IF NOT EXISTS cleanup_expired_challenges
  ON SCHEDULE EVERY 10 MINUTE
  DO
  BEGIN
    DELETE FROM webauthn_challenges WHERE expires_at < NOW() - INTERVAL 1 HOUR;
    DELETE FROM otp_challenges WHERE expires_at < NOW() - INTERVAL 1 HOUR;
    DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL 1 DAY;
  END$$
DELIMITER ;
