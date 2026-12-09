CREATE TABLE card_share_links (
    card_ref CHAR(36) NOT NULL,
    actor_id BIGINT NOT NULL,
    token_digest BINARY(32) NOT NULL UNIQUE,
    expires_at TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (card_ref, actor_id),
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (actor_id) REFERENCES accounts (id)
);

CREATE INDEX idx_card_download_actor_history
    ON card_downloads (card_ref, actor_id, occurred_at DESC, id DESC);
