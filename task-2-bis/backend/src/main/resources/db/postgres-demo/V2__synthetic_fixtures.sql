-- Opt-in only, for an empty disposable BIS database.
INSERT INTO accounts (id, username, mobile, display_name, role, password_hash) VALUES
    (1, 'demo-beneficiary', '9000000001', 'Asha Demo', 'BENEFICIARY', NULL),
    (2, 'demo-operator', '9000000002', 'PMAM Demo', 'OPERATOR', '$2a$12$eFF4rjU7Wkx2UYN70GIzbeSeVh3WSOgSP1X4PA/RzzVnNfAM1q6NG'),
    (3, 'demo-isa', '9000000003', 'ISA Demo', 'ISA', NULL),
    (4, 'demo-sha', '9000000004', 'SHA Demo', 'SHA', NULL),
    (5, 'demo-agency', '9000000005', 'Agency Demo', 'AGENCY', NULL),
    (6, 'demo-csc', '9000000006', 'CSC Demo', 'CSC', NULL),
    (7, 'demo-multi', '9000000007', 'Multi-role Demo', 'OPERATOR', NULL);
UPDATE accounts SET password_hash = (SELECT password_hash FROM accounts WHERE id = 2) WHERE id BETWEEN 3 AND 7;
INSERT INTO account_role_assignments (account_id, role) SELECT id, role FROM accounts;
INSERT INTO account_role_assignments VALUES (7, 'ISA'), (7, 'AGENCY');

INSERT INTO families (id, family_ref, beneficiary_account_id, scheme, state_name, sub_scheme, district, location_type, locality) VALUES
    (1, 'DEMO-FAM-001', 1, 'PMJAY', 'Haryana', 'PMJAY CHIRAYU EXT (NHM)', 'Gurugram', 'Urban', 'Demo Ward 7'),
    (2, 'DEMO-FAM-002', NULL, 'PMJAY', 'Haryana', 'PMJAY CHIRAYU EXT (NHM)', 'Gurugram', 'Rural', 'Demo Village');
INSERT INTO family_members (id, family_id, display_name, relationship, identity_ref, state_ref, verification_status) VALUES
    (1, 1, 'Asha Demo', 'Self', 'DEMO-ID-001', 'DEMO-HR-001', 'Identified'),
    (2, 1, 'Deepak Demo', 'Spouse', 'DEMO-ID-002', 'DEMO-HR-002', 'Identified'),
    (3, 2, 'Kiran Demo', 'Self', 'DEMO-ID-003', 'DEMO-HR-003', 'Identified'),
    (4, 1, 'Nisha Demo', 'Sibling', 'DEMO-ID-004', 'DEMO-HR-004', 'Identified'),
    (5, 1, 'Ravi Demo', 'Sibling', 'DEMO-ID-005', 'DEMO-HR-005', 'Identified'),
    (6, 1, 'Meera Demo', 'Sibling', 'DEMO-ID-006', 'DEMO-HR-006', 'Identified'),
    (7, 1, 'Leela Demo', 'Sibling', 'DEMO-ID-007', 'DEMO-HR-007', 'Identified'),
    (8, 1, 'Kabir Demo', 'Sibling', 'DEMO-ID-008', 'DEMO-HR-008', 'Identified');
INSERT INTO operator_verifications (account_id, identity_ref) VALUES
    (2, 'DEMO-OP-002'), (6, 'DEMO-OP-006'), (7, 'DEMO-OP-007');
INSERT INTO operator_family_access VALUES (2, 1), (2, 2), (6, 1), (7, 1);
INSERT INTO reviewer_state_access VALUES (3, 'Haryana'), (4, 'Haryana'), (7, 'Haryana');
INSERT INTO agency_state_access VALUES (5, 'Haryana'), (7, 'Haryana');
INSERT INTO beneficiary_identity_fixtures VALUES
    (1, 'Female', 1988, 'Asha Demo', 'Female', 1988),
    (2, 'Male', 1985, 'Deepak Demo', 'Male', 1986),
    (3, 'Female', 1990, 'Kiran Demo', 'Male', 1990),
    (4, 'Female', 1982, 'Nisha Demo', 'Female', 1983),
    (5, 'Male', 1987, 'Ravi Demo', 'Male', 1988),
    (6, 'Female', 1991, 'Meera Demo', 'Female', 1992),
    (7, 'Female', 1994, 'Leela Demo', 'Female', 1994),
    (8, 'Male', 1993, 'Kabir Demo', 'Male', 1993);
INSERT INTO demo_identity_catalog VALUES
    ('SYN-LINK-001', 1, 1, 'Asha Demo', 'Female', '1988-05-20'),
    ('SYN-LINK-002', 1, 2, 'Deepak Demo', 'Male', '1985-09-14'),
    ('SYN-LINK-004', 1, 4, 'Nisha Demo', 'Female', '1983-03-09'),
    ('SYN-LINK-005', 1, 5, 'Ravi Demo', 'Male', '1988-02-17'),
    ('SYN-ADD-001', 1, NULL, 'Tara Demo', 'Female', '2015-06-20'),
    ('SYN-ADD-002', 1, NULL, 'Arjun Demo', 'Male', '2012-04-13'),
    ('SYN-ADD-003', 1, NULL, 'Anaya Demo', 'Female', '2009-11-03'),
    ('SYN-ADD-004', 2, NULL, 'Ira Demo', 'Female', '2014-10-12');
INSERT INTO delivery_agents VALUES
    ('DEMO-AGENT-01', 'Nila Demo', 'DEMO-CONTACT-01'),
    ('DEMO-AGENT-02', 'Dev Demo', 'DEMO-CONTACT-02');
