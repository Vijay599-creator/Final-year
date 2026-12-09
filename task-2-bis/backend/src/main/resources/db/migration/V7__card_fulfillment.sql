CREATE TABLE agency_state_access (
    account_id BIGINT NOT NULL,
    state_name VARCHAR(48) NOT NULL,
    PRIMARY KEY (account_id, state_name),
    FOREIGN KEY (account_id) REFERENCES accounts (id)
);

INSERT INTO agency_state_access
SELECT id, 'Haryana' FROM accounts WHERE username = 'demo-agency' AND role = 'AGENCY';

CREATE TABLE delivery_agents (
    reference VARCHAR(32) PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    contact_reference VARCHAR(32) NOT NULL
);
INSERT INTO delivery_agents VALUES
    ('DEMO-AGENT-01', 'Nila Demo', 'DEMO-CONTACT-01'),
    ('DEMO-AGENT-02', 'Dev Demo', 'DEMO-CONTACT-02');

CREATE TABLE printing_batches (
    reference CHAR(36) PRIMARY KEY,
    state_name VARCHAR(48) NOT NULL,
    scheme VARCHAR(40) NOT NULL,
    district VARCHAR(48) NOT NULL,
    created_by BIGINT NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    printed_on DATE NULL,
    printed_by BIGINT NULL,
    FOREIGN KEY (created_by) REFERENCES accounts (id),
    FOREIGN KEY (printed_by) REFERENCES accounts (id)
);

CREATE TABLE handover_batches (
    reference CHAR(36) PRIMARY KEY,
    agent_ref VARCHAR(32) NOT NULL,
    handed_over_on DATE NOT NULL,
    handed_over_by BIGINT NOT NULL,
    FOREIGN KEY (agent_ref) REFERENCES delivery_agents (reference),
    FOREIGN KEY (handed_over_by) REFERENCES accounts (id)
);

CREATE TABLE card_production (
    card_ref CHAR(36) PRIMARY KEY,
    print_batch_ref CHAR(36) NOT NULL,
    handover_batch_ref CHAR(36) NULL,
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (print_batch_ref) REFERENCES printing_batches (reference),
    FOREIGN KEY (handover_batch_ref) REFERENCES handover_batches (reference)
);

CREATE TABLE card_deliveries (
    card_ref CHAR(36) PRIMARY KEY,
    receiver_ref VARCHAR(32) NOT NULL,
    actor_id BIGINT NOT NULL,
    proof_method VARCHAR(16) NOT NULL,
    channel VARCHAR(16) NOT NULL,
    delivered_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (actor_id) REFERENCES accounts (id),
    CHECK (channel IN ('OPERATOR_DESK', 'AGENCY'))
);

CREATE TABLE card_fulfillment_events (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    card_ref CHAR(36) NOT NULL,
    actor_id BIGINT NOT NULL,
    event_type VARCHAR(24) NOT NULL,
    occurred_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (card_ref) REFERENCES cards (reference),
    FOREIGN KEY (actor_id) REFERENCES accounts (id)
);
