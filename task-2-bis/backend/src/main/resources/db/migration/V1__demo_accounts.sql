CREATE TABLE accounts (
    id BIGINT NOT NULL PRIMARY KEY,
    username VARCHAR(48) NOT NULL UNIQUE,
    mobile VARCHAR(10) NOT NULL UNIQUE,
    display_name VARCHAR(80) NOT NULL,
    role VARCHAR(24) NOT NULL,
    password_hash VARCHAR(60)
);

CREATE TABLE authentication_events (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    method VARCHAR(24) NOT NULL,
    occurred_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_auth_event_account FOREIGN KEY (account_id) REFERENCES accounts (id)
);

INSERT INTO accounts (id, username, mobile, display_name, role, password_hash) VALUES
    (1, 'demo-beneficiary', '9000000001', 'Asha Demo', 'BENEFICIARY', NULL),
    (2, 'demo-operator', '9000000002', 'PMAM Demo', 'OPERATOR', '$2a$12$eFF4rjU7Wkx2UYN70GIzbeSeVh3WSOgSP1X4PA/RzzVnNfAM1q6NG'),
    (3, 'demo-isa', '9000000003', 'ISA Demo', 'ISA', '$2a$12$eFF4rjU7Wkx2UYN70GIzbeSeVh3WSOgSP1X4PA/RzzVnNfAM1q6NG'),
    (4, 'demo-sha', '9000000004', 'SHA Demo', 'SHA', '$2a$12$eFF4rjU7Wkx2UYN70GIzbeSeVh3WSOgSP1X4PA/RzzVnNfAM1q6NG'),
    (5, 'demo-agency', '9000000005', 'Agency Demo', 'AGENCY', '$2a$12$eFF4rjU7Wkx2UYN70GIzbeSeVh3WSOgSP1X4PA/RzzVnNfAM1q6NG');
