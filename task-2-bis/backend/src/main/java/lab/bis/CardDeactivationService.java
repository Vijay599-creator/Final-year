package lab.bis;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class CardDeactivationService {
    private static final String SCOPED_CARDS = """
        SELECT c.reference, c.status, m.display_name, f.family_ref, f.state_name, f.scheme, f.district,
               COALESCE(m.linked_identity_ref, m.identity_ref) AS identity_ref,
               d.reason, d.remarks, d.identity_disposition, d.deactivated_at, a.display_name AS reviewer_name
        FROM cards c JOIN family_members m ON m.id = c.member_id
        JOIN families f ON f.id = m.family_id
        LEFT JOIN card_deactivations d ON d.card_ref = c.reference
        LEFT JOIN accounts a ON a.id = d.reviewer_id
        WHERE EXISTS (SELECT 1 FROM reviewer_state_access g
                       WHERE g.account_id = :reviewer AND g.state_name = f.state_name)
        """;

    private final JdbcClient database;
    private final CardFulfillmentService fulfillment;

    CardDeactivationService(JdbcClient database, CardFulfillmentService fulfillment) {
        this.database = database;
        this.fulfillment = fulfillment;
    }

    List<Card> search(AuthenticationController.SessionUser user, String scheme, Lookup by, String query) {
        String match = switch (by) {
            case IDENTITY -> "(m.identity_ref = :query OR m.linked_identity_ref = :query)";
            case FAMILY_ID -> "f.family_ref = :query";
            case CARD_REFERENCE -> "c.reference = :query";
        };
        return database.sql(SCOPED_CARDS + " AND f.scheme = :scheme AND " + match + " ORDER BY m.display_name, c.reference LIMIT 100")
            .param("reviewer", user.accountId()).param("scheme", scheme.strip()).param("query", query.strip())
            .query(CardDeactivationService::mapCard).list();
    }

    @Transactional
    public List<Card> deactivate(AuthenticationController.SessionUser user, List<UUID> references, Reason reason, String remarks) {
        List<String> ordered = references.stream().map(UUID::toString).distinct().sorted().toList();
        if (ordered.isEmpty() || ordered.size() != references.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select unique demo cards.");
        }
        List<Card> cards = new ArrayList<>(ordered.size());
        for (String reference : ordered) {
            Card candidate = card(user.accountId(), reference, true);
            if (!"ACTIVE".equals(candidate.status())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "A selected card has changed status. Refresh the search.");
            }
            cards.add(candidate);
        }

        for (Card card : cards) {
            database.sql("UPDATE cards SET status = 'DEACTIVATED' WHERE reference = :reference")
                .param("reference", card.reference()).update();
            database.sql("""
                INSERT INTO card_deactivations (card_ref, reviewer_id, reason, remarks, identity_ref, identity_disposition)
                VALUES (:card, :reviewer, :reason, :remarks, :identity, :disposition)
                """).param("card", card.reference()).param("reviewer", user.accountId()).param("reason", reason.name())
                .param("remarks", remarks.strip()).param("identity", card.identityReference())
                .param("disposition", reason.identityDisposition).update();
            fulfillment.event(card.reference(), user.accountId(), "DEACTIVATED");
        }
        return ordered.stream().map(reference -> card(user.accountId(), reference, false)).toList();
    }

    private Card card(long reviewer, String reference, boolean lock) {
        return database.sql(SCOPED_CARDS + " AND c.reference = :ref" + (lock ? " FOR UPDATE OF c" : ""))
            .param("reviewer", reviewer).param("ref", reference).query(CardDeactivationService::mapCard).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Card unavailable."));
    }

    private static Card mapCard(ResultSet row, int index) throws SQLException {
        var timestamp = row.getTimestamp("deactivated_at");
        Action action = timestamp == null ? null : new Action(Reason.valueOf(row.getString("reason")),
            row.getString("remarks"), row.getString("identity_disposition"), row.getString("reviewer_name"), timestamp.toInstant());
        return new Card(row.getString("reference"), row.getString("status"), row.getString("display_name"),
            row.getString("identity_ref"), row.getString("family_ref"), row.getString("scheme"),
            row.getString("state_name"), row.getString("district"), action);
    }

    enum Lookup { IDENTITY, FAMILY_ID, CARD_REFERENCE }
    enum Reason {
        DECEASED("LOCKED"),
        DUPLICATE_RECORD(null),
        ELIGIBILITY_EXPIRED("RETAINED"),
        OTHER_SCHEME(null),
        IMPERSONATION("RETAINED");

        private final String identityDisposition;
        Reason(String identityDisposition) { this.identityDisposition = identityDisposition; }
    }
    record Action(Reason reason, String remarks, String identityDisposition, String reviewer, Instant occurredAt) {}
    record Card(String reference, String status, String memberName, String identityReference,
                String familyReference, String scheme, String state, String district, Action deactivation) {}
}
