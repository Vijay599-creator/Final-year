package lab.bis;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
class CardIssuer {
    private final JdbcClient database;

    CardIssuer(JdbcClient database) {
        this.database = database;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public String issue(String requestReference, long memberId) {
        String cardReference = UUID.randomUUID().toString();
        database.sql("""
            INSERT INTO cards (reference, request_ref, member_id, status)
            VALUES (:card, :request, :member, 'ACTIVE')
            """).param("card", cardReference).param("request", requestReference).param("member", memberId).update();
        WorkflowEvents.audit(database, requestReference, "bis_card_issued");
        return cardReference;
    }
}
