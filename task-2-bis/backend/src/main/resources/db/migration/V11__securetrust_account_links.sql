CREATE TABLE securetrust_account_links (
    account_id BIGINT PRIMARY KEY,
    securetrust_id CHAR(36) NOT NULL UNIQUE,
    securetrust_role VARCHAR(24) NOT NULL,
    FOREIGN KEY (account_id) REFERENCES accounts (id),
    CHECK (securetrust_role IN ('beneficiary', 'hospital_operator', 'admin', 'auditor'))
);
