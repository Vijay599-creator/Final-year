-- Fresh PostgreSQL 17 target only. Run as the schema owner in the rehearsal database.
BEGIN;
SET LOCAL search_path = securetrust, pg_catalog;

-- 1. Extend users.role to include the four new staff roles
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN (
    'beneficiary',
    'hospital_operator',
    'csc_operator',
    'agency_operator',
    'isa_approver',
    'sha_approver',
    'admin',
    'auditor'
  ));

-- 2. Face biometric templates
CREATE TABLE IF NOT EXISTS face_biometric_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_hash varchar(64) NOT NULL,
  device_id varchar(100),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX uq_face_user_device ON face_biometric_templates (user_id, device_id);
CREATE INDEX idx_face_user ON face_biometric_templates (user_id);
CREATE INDEX idx_face_status ON face_biometric_templates (status);

CREATE FUNCTION touch_face_biometric_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER face_biometric_touch_updated_at BEFORE UPDATE ON face_biometric_templates
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION touch_face_biometric_updated_at();

-- 3. Aadhaar/e-KYC records
CREATE TABLE IF NOT EXISTS aadhaar_ekyc_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  aadhaar_hash varchar(64) NOT NULL,
  ekyc_status varchar(16) NOT NULL DEFAULT 'pending' CHECK (ekyc_status IN ('pending','verified','rejected','expired')),
  verified_at timestamptz,
  provider varchar(50),
  reference_id varchar(100),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX uq_aadhaar_user ON aadhaar_ekyc_records (user_id);
CREATE INDEX idx_aadhaar_status ON aadhaar_ekyc_records (ekyc_status);
CREATE INDEX idx_aadhaar_provider ON aadhaar_ekyc_records (provider);

CREATE FUNCTION touch_aadhaar_ekyc_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER aadhaar_ekyc_touch_updated_at BEFORE UPDATE ON aadhaar_ekyc_records
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION touch_aadhaar_ekyc_updated_at();

-- 4. Integration adapter configurations
CREATE TABLE IF NOT EXISTS integration_adapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(100) NOT NULL,
  provider varchar(100) NOT NULL,
  is_configured boolean NOT NULL DEFAULT false,
  is_mock boolean NOT NULL DEFAULT true,
  config_hash varchar(64),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX uq_adapter_name_provider ON integration_adapters (name, provider);

-- 5. Insert default integration adapter records (mock/dev mode)
INSERT INTO integration_adapters (id, name, provider, is_configured, is_mock, config_hash)
VALUES
  (gen_random_uuid(), 'sms', 'msg91', false, true, encode(digest('msg91:mock', 'sha256'), 'hex')),
  (gen_random_uuid(), 'sms', 'twilio', false, true, encode(digest('twilio:mock', 'sha256'), 'hex')),
  (gen_random_uuid(), 'email', 'smtp', false, true, encode(digest('smtp:mock', 'sha256'), 'hex')),
  (gen_random_uuid(), 'aadhaar', 'uidai', false, true, encode(digest('uidai:mock', 'sha256'), 'hex')),
  (gen_random_uuid(), 'government_api', 'nhapi', false, true, encode(digest('nhapi:mock', 'sha256'), 'hex')),
  (gen_random_uuid(), 'blockchain', 'mock', false, true, encode(digest('blockchain:mock', 'sha256'), 'hex'))
ON CONFLICT (name, provider) DO NOTHING;

COMMIT;