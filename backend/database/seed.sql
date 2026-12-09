-- ============================================================
-- PM-JAY Secure Platform — Seed Data (Demo / Testing)
-- Run AFTER schema.sql
-- ============================================================

USE pmjay_platform;

-- Demo beneficiary (OTP login, phone: 9876543210)
-- No password_hash — uses OTP only
INSERT INTO users (id, role, email, phone, abha_id, full_name, state_code, status)
VALUES (
  'b1000000-0000-0000-0000-000000000001',
  'beneficiary',
  'ravi.kumar@example.com',
  '9876543210',
  'AB-1234-5678-9012',
  'Ravi Kumar',
  'MH',
  'active'
);

-- Demo beneficiary 2
INSERT INTO users (id, role, email, phone, abha_id, full_name, state_code, status)
VALUES (
  'b1000000-0000-0000-0000-000000000002',
  'beneficiary',
  'priya.sharma@example.com',
  '9876543211',
  'AB-2345-6789-0123',
  'Priya Sharma',
  'UP',
  'active'
);

-- Synthetic hospital operator fixture (replace password_hash before use or register via /api/auth/register)
INSERT INTO users (id, role, username, email, password_hash, full_name, state_code, status)
VALUES (
  'o2000000-0000-0000-0000-000000000001',
  'hospital_operator',
  'hosp_op_mh01',
  'operator.mh01@pmjay.gov.in',
  '$2a$12$REPLACE_WITH_BCRYPT_HASH_FOR_TEST_OPERATOR',
  'Sanjay Mehta',
  'MH',
  'active'
);

-- Synthetic admin operator fixture (replace password_hash before use or register via /api/auth/register)
INSERT INTO users (id, role, username, email, password_hash, full_name, status)
VALUES (
  'a3000000-0000-0000-0000-000000000001',
  'admin',
  'pmjay_admin',
  'admin@pmjay.gov.in',
  '$2b$12$REPLACE_WITH_BCRYPT_HASH_FOR_TEST_ADMIN',
  'PM-JAY System Administrator',
  'active'
);
