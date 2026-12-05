-- The CSC account and linked references are synthetic fixtures for the lab.
INSERT INTO accounts (id, username, mobile, display_name, role, password_hash)
SELECT 6, 'demo-csc', '9000000006', 'CSC Demo', 'CSC', password_hash
FROM accounts WHERE id = 2;

CREATE TABLE operator_verifications (
    account_id BIGINT NOT NULL PRIMARY KEY,
    identity_ref VARCHAR(32) NOT NULL UNIQUE,
    verified_at TIMESTAMP(6) NULL DEFAULT NULL,
    FOREIGN KEY (account_id) REFERENCES accounts (id)
);

CREATE TABLE operator_verification_events (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    occurred_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (account_id) REFERENCES operator_verifications (account_id)
);

CREATE TABLE operator_family_access (
    account_id BIGINT NOT NULL,
    family_id BIGINT NOT NULL,
    PRIMARY KEY (account_id, family_id),
    FOREIGN KEY (account_id) REFERENCES operator_verifications (account_id),
    FOREIGN KEY (family_id) REFERENCES families (id)
);

INSERT INTO operator_verifications (account_id, identity_ref) VALUES
    (2, 'DEMO-OP-002'), (6, 'DEMO-OP-006');

INSERT INTO operator_family_access (account_id, family_id) VALUES
    (2, 1), (2, 2), (6, 1);
