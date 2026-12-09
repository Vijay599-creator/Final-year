CREATE TABLE reviewer_state_access (
    account_id BIGINT NOT NULL,
    state_name VARCHAR(48) NOT NULL,
    PRIMARY KEY (account_id, state_name),
    FOREIGN KEY (account_id) REFERENCES accounts (id)
);

INSERT INTO reviewer_state_access (account_id, state_name)
SELECT id, 'Haryana' FROM accounts
WHERE (username = 'demo-isa' AND role = 'ISA') OR (username = 'demo-sha' AND role = 'SHA');

CREATE TABLE case_decisions (
    request_ref CHAR(36) NOT NULL,
    stage VARCHAR(3) NOT NULL,
    reviewer_id BIGINT NOT NULL,
    decision VARCHAR(24) NOT NULL,
    compared_records BOOLEAN NOT NULL,
    checked_verification BOOLEAN NOT NULL,
    remarks VARCHAR(500) NOT NULL,
    decided_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (request_ref, stage),
    FOREIGN KEY (request_ref) REFERENCES requests (reference),
    FOREIGN KEY (reviewer_id) REFERENCES accounts (id),
    CHECK ((stage = 'ISA' AND decision IN ('APPROVE', 'RECOMMEND_REJECTION'))
        OR (stage = 'SHA' AND decision IN ('APPROVE', 'REJECT')))
);

-- Additional synthetic cases start with eligible sample members and go through the normal e-KYC flow.
INSERT INTO family_members
    (id, family_id, display_name, relationship, identity_ref, state_ref, verification_status)
VALUES
    (4, 1, 'Nisha Demo', 'Sibling', 'DEMO-ID-004', 'DEMO-HR-004', 'Identified'),
    (5, 1, 'Ravi Demo', 'Sibling', 'DEMO-ID-005', 'DEMO-HR-005', 'Identified'),
    (6, 1, 'Meera Demo', 'Sibling', 'DEMO-ID-006', 'DEMO-HR-006', 'Identified');

INSERT INTO beneficiary_identity_fixtures VALUES
    (4, 'Female', 1982, 'Nisha Demo', 'Female', 1983),
    (5, 'Male', 1987, 'Ravi Demo', 'Male', 1988),
    (6, 'Female', 1991, 'Meera Demo', 'Female', 1992);
