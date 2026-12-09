package lab.bis;

import org.springframework.jdbc.core.simple.JdbcClient;

final class WorkflowEvents {
    private WorkflowEvents() {}

    static void audit(JdbcClient database, String reference, String type) {
        database.sql("""
            INSERT INTO workflow_audit_outbox (id, request_ref, event_type) VALUES (UUID(), :reference, :type)
            """).param("reference", reference).param("type", type).update();
    }

    static void cardAudit(JdbcClient database, String card, String type) {
        database.sql("""
            INSERT INTO workflow_audit_outbox (id, request_ref, event_type)
            SELECT UUID(), request_ref, :type FROM cards WHERE reference = :card
            """).param("card", card).param("type", type).update();
    }

    static void signal(JdbcClient database, long actor, String type) {
        database.sql("INSERT INTO workflow_security_signals (actor_id, kind) VALUES (:actor, :type)")
            .param("actor", actor).param("type", type).update();
    }
}
