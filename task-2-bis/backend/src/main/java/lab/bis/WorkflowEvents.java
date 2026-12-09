package lab.bis;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

final class WorkflowEvents {
    private WorkflowEvents() {}

    static void audit(JdbcClient database, String reference, String type) {
        database.sql("""
            INSERT INTO workflow_audit_outbox (id, request_ref, event_type) VALUES (:id, :reference, :type)
            """).param("id", UUID.randomUUID().toString()).param("reference", reference).param("type", type).update();
    }

    static void cardAudit(JdbcClient database, String card, String type) {
        database.sql("""
            INSERT INTO workflow_audit_outbox (id, request_ref, event_type)
            SELECT :id, request_ref, :type FROM cards WHERE reference = :card
            """).param("id", UUID.randomUUID().toString()).param("card", card).param("type", type).update();
    }

    static void signal(JdbcClient database, long actor, String type) {
        database.sql("INSERT INTO workflow_security_signals (actor_id, kind) VALUES (:actor, :type)")
            .param("actor", actor).param("type", type).update();
    }
}
