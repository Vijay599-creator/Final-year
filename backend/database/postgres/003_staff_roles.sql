BEGIN;
ALTER TABLE securetrust.users
  DROP CONSTRAINT users_role_check,
  ADD CONSTRAINT users_role_check CHECK (role IN (
    'beneficiary', 'hospital_operator', 'admin', 'auditor',
    'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver'
  ));
COMMIT;
