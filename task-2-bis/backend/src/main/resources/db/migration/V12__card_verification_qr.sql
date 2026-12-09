CREATE TABLE card_verification_tokens (
    id CHAR(36) PRIMARY KEY,
    card_ref CHAR(36) NOT NULL,
    issued_by BIGINT NOT NULL,
    expires_at TIMESTAMP(6) NOT NULL,
    revoked_at TIMESTAMP(6),
    used_at TIMESTAMP(6),
    verified_by BIGINT,
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (issued_by) REFERENCES accounts (id),
    FOREIGN KEY (verified_by) REFERENCES accounts (id),
    INDEX idx_verification_card (card_ref, expires_at)
);
