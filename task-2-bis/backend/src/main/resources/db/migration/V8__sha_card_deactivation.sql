CREATE TABLE card_deactivations (
    card_ref CHAR(36) PRIMARY KEY,
    reviewer_id BIGINT NOT NULL,
    reason VARCHAR(32) NOT NULL,
    remarks VARCHAR(500) NOT NULL,
    identity_ref VARCHAR(32) NOT NULL,
    identity_disposition VARCHAR(16) NULL,
    deactivated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (reviewer_id) REFERENCES accounts (id),
    CHECK (reason IN ('DECEASED', 'DUPLICATE_RECORD', 'ELIGIBILITY_EXPIRED', 'OTHER_SCHEME', 'IMPERSONATION')),
    CHECK (identity_disposition IN ('LOCKED', 'RETAINED'))
);

-- Additional synthetic profiles support independent card-action exercises.
INSERT INTO family_members
    (id, family_id, display_name, relationship, identity_ref, state_ref, verification_status)
VALUES
    (7, 1, 'Leela Demo', 'Sibling', 'DEMO-ID-007', 'DEMO-HR-007', 'Identified'),
    (8, 1, 'Kabir Demo', 'Sibling', 'DEMO-ID-008', 'DEMO-HR-008', 'Identified');
INSERT INTO beneficiary_identity_fixtures VALUES
    (7, 'Female', 1994, 'Leela Demo', 'Female', 1994),
    (8, 'Male', 1993, 'Kabir Demo', 'Male', 1993);
