CREATE TABLE account_role_assignments (
    account_id BIGINT NOT NULL,
    role VARCHAR(24) NOT NULL,
    PRIMARY KEY (account_id, role),
    FOREIGN KEY (account_id) REFERENCES accounts (id),
    CHECK (role IN ('BENEFICIARY', 'OPERATOR', 'CSC', 'ISA', 'SHA', 'AGENCY'))
);

INSERT INTO account_role_assignments (account_id, role) SELECT id, role FROM accounts;

CREATE TABLE role_switch_events (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    previous_role VARCHAR(24) NOT NULL,
    next_role VARCHAR(24) NOT NULL,
    switched_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (account_id) REFERENCES accounts (id),
    CHECK (previous_role <> next_role)
);

-- This synthetic staff fixture signs in as PMAM and has two additional workspace assignments.
INSERT INTO accounts (id, username, mobile, display_name, role, password_hash)
SELECT 7, 'demo-multi', '9000000007', 'Multi-role Demo', 'OPERATOR', password_hash
FROM accounts WHERE username = 'demo-operator';
INSERT INTO account_role_assignments VALUES (7, 'OPERATOR'), (7, 'ISA'), (7, 'AGENCY');
INSERT INTO operator_verifications (account_id, identity_ref) VALUES (7, 'DEMO-OP-007');
INSERT INTO operator_family_access (account_id, family_id) VALUES (7, 1);
INSERT INTO reviewer_state_access (account_id, state_name) VALUES (7, 'Haryana');
INSERT INTO agency_state_access (account_id, state_name) VALUES (7, 'Haryana');
