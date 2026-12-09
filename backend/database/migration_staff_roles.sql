-- Select the target SecureTrust database before applying this migration.
-- Append the new values after the original four; keep the existing role index.
ALTER TABLE users MODIFY COLUMN role ENUM(
  'beneficiary', 'hospital_operator', 'admin', 'auditor',
  'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver'
) NOT NULL;
