CREATE TABLE beneficiary_identity_fixtures (
    member_id BIGINT PRIMARY KEY,
    source_gender VARCHAR(16) NOT NULL,
    source_birth_year SMALLINT NOT NULL,
    identity_name VARCHAR(80) NOT NULL,
    identity_gender VARCHAR(16) NOT NULL,
    identity_birth_year SMALLINT NOT NULL,
    FOREIGN KEY (member_id) REFERENCES family_members (id)
);

INSERT INTO beneficiary_identity_fixtures VALUES
    (1, 'Female', 1988, 'Asha Demo', 'Female', 1988),
    (2, 'Male', 1985, 'Deepak Demo', 'Male', 1986),
    (3, 'Female', 1990, 'Kiran Demo', 'Male', 1990);

CREATE TABLE requests (
    reference CHAR(36) PRIMARY KEY,
    member_id BIGINT NOT NULL,
    submitted_by BIGINT NOT NULL,
    kind VARCHAR(24) NOT NULL,
    status VARCHAR(24) NOT NULL,
    submitted_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY uq_request_member_kind (member_id, kind),
    KEY ix_request_worklist (kind, status, submitted_at),
    FOREIGN KEY (member_id) REFERENCES family_members (id),
    FOREIGN KEY (submitted_by) REFERENCES accounts (id)
);

CREATE TABLE ekyc_submissions (
    request_ref CHAR(36) PRIMARY KEY,
    proof_method VARCHAR(24) NOT NULL,
    identity_name VARCHAR(80) NOT NULL,
    identity_gender VARCHAR(16) NOT NULL,
    identity_birth_year SMALLINT NOT NULL,
    pin_code CHAR(6) NOT NULL,
    match_score SMALLINT NOT NULL,
    auto_approval_threshold SMALLINT NOT NULL,
    consent_to_demo BOOLEAN NOT NULL,
    uses_sample_portrait BOOLEAN NOT NULL,
    FOREIGN KEY (request_ref) REFERENCES requests (reference),
    CHECK (match_score BETWEEN 0 AND 100),
    CHECK (auto_approval_threshold BETWEEN 0 AND 100)
);

CREATE TABLE request_events (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    request_ref CHAR(36) NOT NULL,
    actor_id BIGINT NOT NULL,
    event_type VARCHAR(24) NOT NULL,
    status VARCHAR(24) NOT NULL,
    occurred_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (request_ref) REFERENCES requests (reference),
    FOREIGN KEY (actor_id) REFERENCES accounts (id)
);

CREATE TABLE cards (
    reference CHAR(36) PRIMARY KEY,
    request_ref CHAR(36) NOT NULL UNIQUE,
    member_id BIGINT NOT NULL UNIQUE,
    status VARCHAR(24) NOT NULL,
    issued_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (request_ref) REFERENCES requests (reference),
    FOREIGN KEY (member_id) REFERENCES family_members (id)
);

CREATE TABLE card_downloads (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    card_ref CHAR(36) NOT NULL,
    actor_id BIGINT NOT NULL,
    occurred_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (actor_id) REFERENCES accounts (id)
);
