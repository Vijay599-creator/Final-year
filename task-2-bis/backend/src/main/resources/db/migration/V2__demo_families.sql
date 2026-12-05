CREATE TABLE families (
    id BIGINT PRIMARY KEY,
    family_ref VARCHAR(32) NOT NULL UNIQUE,
    beneficiary_account_id BIGINT UNIQUE,
    scheme VARCHAR(40) NOT NULL,
    state_name VARCHAR(48) NOT NULL,
    sub_scheme VARCHAR(60) NOT NULL,
    district VARCHAR(48) NOT NULL,
    location_type VARCHAR(12) NOT NULL,
    locality VARCHAR(48) NOT NULL,
    FOREIGN KEY (beneficiary_account_id) REFERENCES accounts (id)
);

CREATE TABLE family_members (
    id BIGINT PRIMARY KEY,
    family_id BIGINT NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    relationship VARCHAR(24) NOT NULL,
    identity_ref VARCHAR(32) NOT NULL UNIQUE,
    state_ref VARCHAR(32) NOT NULL UNIQUE,
    verification_status VARCHAR(24) NOT NULL,
    FOREIGN KEY (family_id) REFERENCES families (id)
);

INSERT INTO families
    (id, family_ref, beneficiary_account_id, scheme, state_name, sub_scheme, district, location_type, locality)
VALUES
    (1, 'DEMO-FAM-001', 1, 'PMJAY', 'Haryana', 'PMJAY CHIRAYU EXT (NHM)', 'Gurugram', 'Urban', 'Demo Ward 7'),
    (2, 'DEMO-FAM-002', NULL, 'PMJAY', 'Haryana', 'PMJAY CHIRAYU EXT (NHM)', 'Gurugram', 'Rural', 'Demo Village');

INSERT INTO family_members
    (id, family_id, display_name, relationship, identity_ref, state_ref, verification_status)
VALUES
    (1, 1, 'Asha Demo', 'Self', 'DEMO-ID-001', 'DEMO-HR-001', 'Identified'),
    (2, 1, 'Deepak Demo', 'Spouse', 'DEMO-ID-002', 'DEMO-HR-002', 'Identified'),
    (3, 2, 'Kiran Demo', 'Self', 'DEMO-ID-003', 'DEMO-HR-003', 'Identified');
