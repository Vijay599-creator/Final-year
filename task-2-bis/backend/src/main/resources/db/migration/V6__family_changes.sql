ALTER TABLE requests ADD COLUMN family_id BIGINT NULL;
UPDATE requests r JOIN family_members m ON m.id = r.member_id SET r.family_id = m.family_id;
ALTER TABLE requests
    MODIFY family_id BIGINT NOT NULL,
    MODIFY member_id BIGINT NULL,
    ADD CONSTRAINT fk_requests_family FOREIGN KEY (family_id) REFERENCES families (id),
    ADD CONSTRAINT ck_requests_member CHECK (kind = 'FAMILY_ADDITION' OR member_id IS NOT NULL);

CREATE TABLE demo_identity_catalog (
    reference VARCHAR(32) PRIMARY KEY,
    family_id BIGINT NOT NULL,
    member_id BIGINT NULL,
    display_name VARCHAR(80) NOT NULL,
    gender VARCHAR(16) NOT NULL,
    birth_date DATE NOT NULL,
    FOREIGN KEY (family_id) REFERENCES families (id),
    FOREIGN KEY (member_id) REFERENCES family_members (id)
);

INSERT INTO demo_identity_catalog VALUES
    ('SYN-LINK-001', 1, 1, 'Asha Demo', 'Female', '1988-05-20'),
    ('SYN-LINK-002', 1, 2, 'Deepak Demo', 'Male', '1985-09-14'),
    ('SYN-LINK-004', 1, 4, 'Nisha Demo', 'Female', '1983-03-09'),
    ('SYN-LINK-005', 1, 5, 'Ravi Demo', 'Male', '1988-02-17'),
    ('SYN-ADD-001', 1, NULL, 'Tara Demo', 'Female', '2015-06-20'),
    ('SYN-ADD-002', 1, NULL, 'Arjun Demo', 'Male', '2012-04-13'),
    ('SYN-ADD-003', 1, NULL, 'Anaya Demo', 'Female', '2009-11-03'),
    ('SYN-ADD-004', 2, NULL, 'Ira Demo', 'Female', '2014-10-12');

ALTER TABLE family_members ADD COLUMN linked_identity_ref VARCHAR(32) NULL UNIQUE,
    ADD CONSTRAINT fk_linked_demo_identity FOREIGN KEY (linked_identity_ref) REFERENCES demo_identity_catalog (reference);

CREATE TABLE family_change_details (
    request_ref CHAR(36) PRIMARY KEY,
    identity_ref VARCHAR(32) NOT NULL UNIQUE,
    verified_name VARCHAR(80) NOT NULL,
    verified_gender VARCHAR(16) NOT NULL,
    verified_birth_date DATE NOT NULL,
    proof_method VARCHAR(24) NOT NULL,
    match_score SMALLINT NULL,
    relationship VARCHAR(24) NULL,
    document_type VARCHAR(32) NULL,
    document_ref VARCHAR(32) NULL,
    document_sha256 CHAR(64) NULL,
    FOREIGN KEY (request_ref) REFERENCES requests (reference),
    FOREIGN KEY (identity_ref) REFERENCES demo_identity_catalog (reference),
    CHECK (match_score BETWEEN 0 AND 100)
);

CREATE TABLE family_member_sequence (
    slot TINYINT PRIMARY KEY,
    next_id BIGINT NOT NULL
);
INSERT INTO family_member_sequence SELECT 1, GREATEST(1000, MAX(id) + 1) FROM family_members;
