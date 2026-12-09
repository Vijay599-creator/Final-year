-- Fresh PostgreSQL 17 target only. Run as the schema owner in the rehearsal database.
BEGIN;
CREATE SCHEMA securetrust;
SET LOCAL search_path = securetrust, pg_catalog;

CREATE TABLE users (
  id uuid PRIMARY KEY,
  role varchar(24) NOT NULL CHECK (role IN ('beneficiary','hospital_operator','admin','auditor')),
  email varchar(255),
  phone varchar(15) UNIQUE,
  abha_id varchar(20) UNIQUE,
  username varchar(100),
  password_hash varchar(255),
  full_name varchar(255) NOT NULL,
  state_code varchar(5),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','pending')),
  failed_login_count integer NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX uq_users_email_ci ON users (lower(email));
CREATE UNIQUE INDEX uq_users_username_ci ON users (lower(username));
CREATE INDEX idx_users_role ON users (role);
CREATE INDEX idx_users_status ON users (status);

CREATE FUNCTION touch_user_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER users_touch_updated_at BEFORE UPDATE ON users
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION touch_user_updated_at();

CREATE TABLE otp_challenges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  otp_hash varchar(255) NOT NULL,
  purpose varchar(16) NOT NULL DEFAULT 'login' CHECK (purpose IN ('login','registration')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 255)
);
CREATE INDEX idx_otp_user ON otp_challenges (user_id);
CREATE INDEX idx_otp_expires ON otp_challenges (expires_at);

CREATE TABLE webauthn_credentials (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id varchar(1024) COLLATE "C" NOT NULL UNIQUE,
  public_key text NOT NULL,
  sign_count bigint NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
  transports json,
  credential_name varchar(100) NOT NULL DEFAULT 'My Passkey',
  backed_up boolean NOT NULL DEFAULT false,
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  last_used_at timestamptz
);
CREATE INDEX idx_webauthn_user ON webauthn_credentials (user_id);
CREATE INDEX idx_webauthn_status ON webauthn_credentials (status);

CREATE TABLE webauthn_challenges (
  id uuid PRIMARY KEY,
  session_key varchar(255) COLLATE "C" NOT NULL UNIQUE,
  challenge varchar(512) COLLATE "C" NOT NULL,
  type varchar(16) NOT NULL CHECK (type IN ('registration','authentication')),
  user_id uuid,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX idx_challenge_expires ON webauthn_challenges (expires_at);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(255) COLLATE "C" NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  ip_address varchar(45),
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX idx_rt_user ON refresh_tokens (user_id);
CREATE INDEX idx_rt_expires ON refresh_tokens (expires_at);

CREATE TABLE qr_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_id varchar(64) COLLATE "C" NOT NULL UNIQUE,
  token_hash varchar(255) COLLATE "C" NOT NULL,
  purpose varchar(50) NOT NULL DEFAULT 'card_verification',
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX idx_qr_user ON qr_tokens (user_id);

CREATE TABLE qr_verifications (
  id uuid PRIMARY KEY,
  qr_token_id uuid NOT NULL UNIQUE REFERENCES qr_tokens(id) ON DELETE RESTRICT,
  operator_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  verified_at timestamptz(6) NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX idx_qr_verification_operator ON qr_verifications (operator_id, verified_at);

CREATE TABLE emergency_recovery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','completed','failed')),
  shares_used integer NOT NULL DEFAULT 0 CHECK (shares_used >= 0),
  ip_address varchar(45),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE recovery_enrollments (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  commitment bytea NOT NULL CHECK (octet_length(commitment) = 32),
  expires_at timestamptz(6) NOT NULL,
  consumed_at timestamptz(6),
  revoked_at timestamptz(6),
  PRIMARY KEY (user_id, commitment)
);
CREATE INDEX idx_recovery_current ON recovery_enrollments (user_id, revoked_at, consumed_at, expires_at);

CREATE TABLE recovery_files (
  user_id uuid NOT NULL,
  commitment bytea NOT NULL,
  envelope bytea NOT NULL,
  PRIMARY KEY (user_id, commitment),
  CONSTRAINT fk_recovery_file_enrollment FOREIGN KEY (user_id, commitment)
    REFERENCES recovery_enrollments(user_id, commitment) ON DELETE CASCADE
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY,
  user_id uuid,
  event_type varchar(100) NOT NULL,
  auth_method varchar(50),
  ip_address varchar(45),
  user_agent text,
  -- json preserves the input text; jsonb would normalize historical digest inputs.
  details json,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX idx_audit_user ON audit_log (user_id);
CREATE INDEX idx_audit_event ON audit_log (event_type);
CREATE INDEX idx_audit_time ON audit_log (created_at);

CREATE TABLE audit_blocks (
  block_index bigint PRIMARY KEY CHECK (block_index > 0),
  event_id uuid NOT NULL UNIQUE REFERENCES audit_log(id) ON DELETE RESTRICT,
  previous_hash varchar(64) NOT NULL CHECK (previous_hash ~ '^[0-9a-f]{64}$'),
  event_hash varchar(64) NOT NULL CHECK (event_hash ~ '^[0-9a-f]{64}$'),
  block_hash varchar(64) NOT NULL UNIQUE CHECK (block_hash ~ '^[0-9a-f]{64}$'),
  nonce bigint NOT NULL DEFAULT 0,
  digest_version smallint NOT NULL CHECK (digest_version BETWEEN 1 AND 255),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE audit_chain_head (
  id smallint PRIMARY KEY CHECK (id = 1),
  last_block_index bigint NOT NULL CHECK (last_block_index >= 0),
  last_block_hash char(64) NOT NULL CHECK (last_block_hash ~ '^[0-9a-f]{64}$')
);
INSERT INTO audit_chain_head VALUES (1, 0, repeat('0', 64));
COMMIT;
