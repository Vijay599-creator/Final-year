CREATE TABLE workflow_audit_outbox (
    id CHAR(36) PRIMARY KEY,
    request_ref CHAR(36) NOT NULL,
    event_type VARCHAR(80) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    anchored_at TIMESTAMP(6),
    FOREIGN KEY (request_ref) REFERENCES requests (reference),
    INDEX idx_workflow_pending (anchored_at, created_at, id),
    INDEX idx_workflow_history (request_ref, created_at)
);

CREATE TABLE workflow_security_signals (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    actor_id BIGINT NOT NULL,
    kind VARCHAR(30) NOT NULL,
    occurred_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (actor_id) REFERENCES accounts (id),
    INDEX idx_workflow_signal_window (actor_id, occurred_at, kind)
);

