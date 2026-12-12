-- Secure Document Vault and Blockchain Integration
-- Run after 001_securetrust_schema.sql
BEGIN;
SET LOCAL search_path = securetrust, pg_catalog;

-- Document categories enum
CREATE TYPE document_category AS ENUM (
  'identity_document',
  'beneficiary_card',
  'family_verification',
  'healthcare_document',
  'medical_record',
  'claim_document',
  'supporting_document',
  'verification_evidence',
  'other'
);

-- Document status enum
CREATE TYPE document_status AS ENUM (
  'active',
  'revoked',
  'expired',
  'transferred',
  'archived'
);

-- Verification event types
CREATE TYPE verification_event_type AS ENUM (
  'face_liveness',
  'face_match',
  'document_verification',
  'identity_verification'
);

-- Verification outcomes
CREATE TYPE verification_outcome AS ENUM (
  'verified',
  'liveness_failed',
  'face_match_failed',
  'presentation_attack_suspected',
  'insufficient_quality',
  'manual_review_required'
);

-- Secure documents table
CREATE TABLE secure_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_category document_category NOT NULL,
  encrypted_storage_path text NOT NULL,
  original_file_hash char(64) NOT NULL CHECK (original_file_hash ~ '^[0-9a-f]{64}$'),
  encrypted_file_hash char(64) NOT NULL CHECK (encrypted_file_hash ~ '^[0-9a-f]{64}$'),
  encryption_algorithm varchar(50) NOT NULL DEFAULT 'AES-256-GCM',
  encryption_version smallint NOT NULL DEFAULT 1 CHECK (encryption_version > 0),
  wrapped_key_reference jsonb NOT NULL,
  blockchain_transaction_id varchar(255),
  ledger_event_id uuid,
  document_status document_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_secure_documents_owner ON secure_documents (owner_user_id);
CREATE INDEX idx_secure_documents_category ON secure_documents (document_category);
CREATE INDEX idx_secure_documents_status ON secure_documents (document_status);
CREATE INDEX idx_secure_documents_blockchain_tx ON secure_documents (blockchain_transaction_id);
CREATE INDEX idx_secure_documents_created ON secure_documents (created_at);

-- Document versions table
CREATE TABLE secure_document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES secure_documents(id) ON DELETE CASCADE,
  version_number smallint NOT NULL CHECK (version_number > 0),
  original_file_hash char(64) NOT NULL CHECK (original_file_hash ~ '^[0-9a-f]{64}$'),
  encrypted_file_hash char(64) NOT NULL CHECK (encrypted_file_hash ~ '^[0-9a-f]{64}$'),
  storage_path text NOT NULL,
  ledger_transaction_id varchar(255),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE UNIQUE INDEX uq_document_version ON secure_document_versions (document_id, version_number);
CREATE INDEX idx_document_versions_doc ON secure_document_versions (document_id);

-- Document access events
CREATE TABLE document_access_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES secure_documents(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_action varchar(50) NOT NULL CHECK (access_action IN (
    'upload', 'download', 'decrypt', 'verify', 'revoke', 'transfer', 'replace', 'delete'
  )),
  access_result varchar(20) NOT NULL CHECK (access_result IN ('success', 'denied', 'failed')),
  ip_address varchar(45),
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_doc_access_document ON document_access_events (document_id);
CREATE INDEX idx_doc_access_actor ON document_access_events (actor_user_id);
CREATE INDEX idx_doc_access_created ON document_access_events (created_at);

-- Document integrity checks
CREATE TABLE document_integrity_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES secure_documents(id) ON DELETE CASCADE,
  version_id uuid REFERENCES secure_document_versions(id) ON DELETE SET NULL,
  calculated_hash char(64) NOT NULL CHECK (calculated_hash ~ '^[0-9a-f]{64}$'),
  registered_hash char(64) NOT NULL CHECK (registered_hash ~ '^[0-9a-f]{64}$'),
  integrity_status varchar(20) NOT NULL CHECK (integrity_status IN ('verified', 'modified', 'corrupted', 'unavailable')),
  verified_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_integrity_document ON document_integrity_checks (document_id);
CREATE INDEX idx_integrity_verified ON document_integrity_checks (verified_at);

-- Biometric verification events
CREATE TABLE biometric_verification_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type verification_event_type NOT NULL,
  provider_reference varchar(255) NOT NULL,
  verification_outcome verification_outcome NOT NULL,
  consent_record_ref varchar(255) NOT NULL,
  blockchain_transaction_id varchar(255),
  ledger_event_id uuid,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_biometric_user ON biometric_verification_events (user_id);
CREATE INDEX idx_biometric_type ON biometric_verification_events (event_type);
CREATE INDEX idx_biometric_outcome ON biometric_verification_events (verification_outcome);
CREATE INDEX idx_biometric_blockchain_tx ON biometric_verification_events (blockchain_transaction_id);
CREATE INDEX idx_biometric_created ON biometric_verification_events (created_at);

-- Biometric consents
CREATE TABLE biometric_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  consent_purpose varchar(100) NOT NULL,
  consent_version varchar(20) NOT NULL,
  consent_status varchar(20) NOT NULL DEFAULT 'active' CHECK (consent_status IN ('active', 'withdrawn', 'expired')),
  consented_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  withdrawn_at timestamptz
);

CREATE INDEX idx_biometric_consent_user ON biometric_consents (user_id);
CREATE INDEX idx_biometric_consent_status ON biometric_consents (consent_status);

-- Biometric verification sessions
CREATE TABLE biometric_verification_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_status varchar(20) NOT NULL DEFAULT 'pending' CHECK (session_status IN ('pending', 'in_progress', 'completed', 'failed', 'expired')),
  challenge_id uuid,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  completed_at timestamptz
);

CREATE INDEX idx_biometric_session_user ON biometric_verification_sessions (user_id);
CREATE INDEX idx_biometric_session_status ON biometric_verification_sessions (session_status);

-- Biometric liveness challenges
CREATE TABLE biometric_liveness_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES biometric_verification_sessions(id) ON DELETE CASCADE,
  challenge_sequence jsonb NOT NULL,
  challenge_status varchar(20) NOT NULL DEFAULT 'pending' CHECK (challenge_status IN ('pending', 'active', 'completed', 'failed', 'expired')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE INDEX idx_biometric_challenge_session ON biometric_liveness_challenges (session_id);
CREATE INDEX idx_biometric_challenge_status ON biometric_liveness_challenges (challenge_status);

-- Biometric verification results
CREATE TABLE biometric_verification_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES biometric_verification_sessions(id) ON DELETE CASCADE,
  liveness_status varchar(20) NOT NULL,
  face_match_status varchar(20),
  pad_status varchar(20),
  verification_status varchar(20) NOT NULL,
  provider_reference varchar(255),
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_biometric_result_session ON biometric_verification_results (session_id);

-- Biometric audit references
CREATE TABLE biometric_audit_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id uuid NOT NULL REFERENCES biometric_verification_results(id) ON DELETE CASCADE,
  ledger_event_id uuid,
  event_hash char(64) NOT NULL CHECK (event_hash ~ '^[0-9a-f]{64}$'),
  previous_hash char(64) NOT NULL CHECK (previous_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_biometric_audit_verification ON biometric_audit_references (verification_id);

-- Shared ledger events (for both documents and biometric)
CREATE TABLE ledger_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type varchar(50) NOT NULL,
  pseudonymous_actor_reference varchar(255) NOT NULL,
  related_record_reference varchar(255),
  canonical_event_hash char(64) NOT NULL CHECK (canonical_event_hash ~ '^[0-9a-f]{64}$'),
  previous_event_hash char(64) NOT NULL CHECK (previous_event_hash ~ '^[0-9a-f]{64}$'),
  current_event_hash char(64) NOT NULL CHECK (current_event_hash ~ '^[0-9a-f]{64}$'),
  blockchain_transaction_id varchar(255),
  network_reference varchar(100),
  event_status varchar(20) NOT NULL DEFAULT 'committed' CHECK (event_status IN ('pending', 'committed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX idx_ledger_actor ON ledger_events (pseudonymous_actor_reference);
CREATE INDEX idx_ledger_type ON ledger_events (event_type);
CREATE INDEX idx_ledger_blockchain_tx ON ledger_events (blockchain_transaction_id);
CREATE INDEX idx_ledger_created ON ledger_events (created_at);

-- Updated_at trigger for secure_documents
CREATE FUNCTION touch_secure_documents_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER secure_documents_touch_updated_at BEFORE UPDATE ON secure_documents
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION touch_secure_documents_updated_at();

COMMIT;