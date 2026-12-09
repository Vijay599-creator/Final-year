package lab.bis;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class CardFulfillmentService {
    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final String AGENCY_SCOPE = """
        EXISTS (SELECT 1 FROM agency_state_access a WHERE a.account_id = :account AND a.state_name = f.state_name)
        """;
    private static final String CARD_QUERY = """
        SELECT c.reference, c.issued_at, m.display_name, COALESCE(m.linked_identity_ref, m.identity_ref) AS receiver_ref,
               f.family_ref, f.scheme, f.state_name, f.district, p.reference AS print_ref, p.printed_on,
               h.reference AS handover_ref, h.handed_over_on, a.name AS agent_name, a.contact_reference,
               d.delivered_at,
               CASE WHEN c.status = 'DEACTIVATED' THEN 'DEACTIVATED'
                    WHEN d.card_ref IS NOT NULL THEN 'DELIVERED'
                    WHEN h.reference IS NOT NULL THEN 'HANDED_OVER'
                    WHEN p.printed_on IS NOT NULL THEN 'PRINTED'
                    WHEN p.reference IS NOT NULL THEN 'QUEUED'
                    ELSE 'READY' END AS fulfillment_status
        FROM cards c
        JOIN family_members m ON m.id = c.member_id
        JOIN families f ON f.id = m.family_id
        LEFT JOIN card_production pcard ON pcard.card_ref = c.reference
        LEFT JOIN printing_batches p ON p.reference = pcard.print_batch_ref
        LEFT JOIN handover_batches h ON h.reference = pcard.handover_batch_ref
        LEFT JOIN delivery_agents a ON a.reference = h.agent_ref
        LEFT JOIN card_deliveries d ON d.card_ref = c.reference
        WHERE
        """;
    private final JdbcClient database;
    private final FamilyAccess families;

    CardFulfillmentService(JdbcClient database, FamilyAccess families) {
        this.database = database;
        this.families = families;
    }

    @Transactional(readOnly = true)
    public Queue workspace(AuthenticationController.SessionUser user, String district, String familyReference) {
        List<Card> cards = database.sql(CARD_QUERY + " c.status = 'ACTIVE' AND " + AGENCY_SCOPE + """
                 AND (:district = '' OR f.district = :district)
                 AND (:family = '' OR f.family_ref = :family)
                ORDER BY c.issued_at DESC, c.reference LIMIT 100
                """).param("account", user.accountId()).param("district", district.strip())
            .param("family", familyReference.strip()).query(CardFulfillmentService::mapCard).list();
        List<PrintBatch> batches = database.sql("""
            SELECT b.reference, b.district, b.created_at, b.printed_on,
                   (SELECT COUNT(*) FROM card_production p WHERE p.print_batch_ref = b.reference) AS card_count,
                   (SELECT COUNT(*) FROM card_production p JOIN cards c ON c.reference = p.card_ref
                     WHERE p.print_batch_ref = b.reference AND c.status = 'ACTIVE') AS active_count
            FROM printing_batches b
            WHERE EXISTS (SELECT 1 FROM agency_state_access a
                          WHERE a.account_id = :actor AND a.state_name = b.state_name)
              AND (:district = '' OR b.district = :district)
            ORDER BY b.created_at DESC, b.reference LIMIT 100
            """).param("actor", user.accountId()).param("district", district.strip())
            .query((row, index) -> new PrintBatch(row.getString("reference"), row.getString("district"),
                instant(row, "created_at"), row.getObject("printed_on", LocalDate.class), row.getInt("card_count"),
                row.getInt("active_count"))).list();
        List<Agent> agents = database.sql("SELECT reference, name, contact_reference FROM delivery_agents ORDER BY reference")
            .query((row, index) -> new Agent(row.getString("reference"), row.getString("name"), row.getString("contact_reference"))).list();
        return new Queue(cards, batches, agents);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public String queueForPrint(AuthenticationController.SessionUser user, List<UUID> references) {
        List<Card> cards = lockSelection(user, references);
        Card region = sameRegion(cards);
        requireStatus(cards, Status.READY, "Select active cards that are ready for printing.");
        String batch = UUID.randomUUID().toString();
        database.sql("""
            INSERT INTO printing_batches (reference, state_name, scheme, district, created_by)
            VALUES (:ref, :state, :scheme, :district, :actor)
            """).param("ref", batch).param("state", region.state()).param("scheme", region.scheme())
            .param("district", region.district()).param("actor", user.accountId()).update();
        for (Card card : cards) {
            database.sql("INSERT INTO card_production (card_ref, print_batch_ref) VALUES (:card, :batch)")
                .param("card", card.reference()).param("batch", batch).update();
            event(card.reference(), user.accountId(), "PRINT_QUEUED");
        }
        return batch;
    }

    @Transactional(readOnly = true)
    public String exportBatch(AuthenticationController.SessionUser user, String batch) {
        BatchInfo info = batch(user, batch);
        List<Card> cards = database.sql(CARD_QUERY + " c.status = 'ACTIVE' AND " + AGENCY_SCOPE
                + " AND p.reference = :batch ORDER BY m.display_name, c.reference")
            .param("account", user.accountId()).param("batch", batch).query(CardFulfillmentService::mapCard).list();
        if (cards.isEmpty()) throw conflict("This print batch has no active cards.");
        StringBuilder csv = new StringBuilder("\uFEFFbatch_reference,card_reference,demo_member,family_reference,scheme,state,district,issued_on\r\n");
        for (Card card : cards) {
            List<String> values = List.of(info.reference(), card.reference(), card.memberName(), card.familyReference(),
                card.scheme(), card.state(), card.district(), card.issuedAt().atZone(INDIA).toLocalDate().toString());
            csv.append(String.join(",", values.stream().map(CardFulfillmentService::csvField).toList())).append("\r\n");
        }
        return csv.toString();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void markPrinted(AuthenticationController.SessionUser user, String batch, LocalDate printedOn) {
        BatchInfo info = batch(user, batch);
        requireDate(printedOn, info.createdAt().atZone(INDIA).toLocalDate(), "Print date");
        List<UUID> references = database.sql("SELECT card_ref FROM card_production WHERE print_batch_ref = :batch ORDER BY card_ref")
            .param("batch", batch).query(String.class).list().stream().map(UUID::fromString).toList();
        List<Card> cards = lockSelection(user, references).stream()
            .filter(card -> card.status() != Status.DEACTIVATED).toList();
        if (cards.isEmpty()) throw conflict("This print batch has no active cards.");
        requireStatus(cards, Status.QUEUED, "This batch has moved. Refresh its printing status.");
        int updated = database.sql("""
            UPDATE printing_batches SET printed_on = :date, printed_by = :actor
            WHERE reference = :batch AND printed_on IS NULL
            """).param("date", printedOn).param("actor", user.accountId()).param("batch", batch).update();
        if (updated != 1) throw conflict("This batch has already been marked printed.");
        for (Card card : cards) event(card.reference(), user.accountId(), "PRINTED");
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public String handover(AuthenticationController.SessionUser user, List<UUID> references, String agent, LocalDate handedOverOn) {
        List<Card> cards = lockSelection(user, references);
        sameRegion(cards);
        requireStatus(cards, Status.PRINTED, "Select printed cards ready for handover.");
        LocalDate mostRecentPrint = cards.stream().map(Card::printedOn).max(LocalDate::compareTo).orElseThrow();
        requireDate(handedOverOn, mostRecentPrint, "Handover date");
        if (database.sql("SELECT reference FROM delivery_agents WHERE reference = :agent")
                .param("agent", agent).query(String.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose an available demo delivery agent.");
        }
        String batch = UUID.randomUUID().toString();
        database.sql("""
            INSERT INTO handover_batches (reference, agent_ref, handed_over_on, handed_over_by)
            VALUES (:ref, :agent, :date, :actor)
            """).param("ref", batch).param("agent", agent).param("date", handedOverOn).param("actor", user.accountId()).update();
        for (Card card : cards) {
            database.sql("UPDATE card_production SET handover_batch_ref = :batch WHERE card_ref = :card")
                .param("batch", batch).param("card", card.reference()).update();
            event(card.reference(), user.accountId(), "HANDED_OVER");
        }
        return batch;
    }

    @Transactional(readOnly = true)
    public DeliveryView deliveryView(AuthenticationController.SessionUser user, String reference) {
        Card card = card(user, reference, false);
        List<Event> history = database.sql("""
            SELECT e.event_type, e.occurred_at, a.display_name
            FROM card_fulfillment_events e JOIN accounts a ON a.id = e.actor_id
            WHERE e.card_ref = :card ORDER BY e.id
            """).param("card", reference).query((row, index) -> new Event(
                row.getString("event_type"), instant(row, "occurred_at"), row.getString("display_name"))).list();
        return new DeliveryView(card, canDeliver(user, card), history);
    }

    Card deliveryCandidate(AuthenticationController.SessionUser user, String reference) {
        Card card = card(user, reference, false);
        requireDeliveryState(user, card);
        return card;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void deliver(AuthenticationController.SessionUser user, String reference, String receiver, String method) {
        Card card = card(user, reference, true);
        requireDeliveryState(user, card);
        if (!card.receiverReference().equals(receiver)) throw conflict("The receiver record changed. Start verification again.");
        database.sql("""
            INSERT INTO card_deliveries (card_ref, receiver_ref, actor_id, proof_method, channel)
            VALUES (:ref, :receiver, :actor, :method, :channel)
            """).param("ref", reference).param("receiver", receiver).param("actor", user.accountId())
            .param("method", method).param("channel", user.role() == Account.Role.AGENCY ? "AGENCY" : "OPERATOR_DESK").update();
        event(reference, user.accountId(), "DELIVERED");
    }

    private List<Card> lockSelection(AuthenticationController.SessionUser user, List<UUID> references) {
        List<String> sorted = references.stream().map(UUID::toString).distinct().sorted().toList();
        if (sorted.isEmpty() || sorted.size() != references.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select unique cards for this batch.");
        }
        List<Card> cards = new ArrayList<>(sorted.size());
        for (String reference : sorted) cards.add(card(user, reference, true));
        return cards;
    }

    private Card card(AuthenticationController.SessionUser user, String reference, boolean lock) {
        boolean agency = user.role() == Account.Role.AGENCY;
        String scope = agency ? AGENCY_SCOPE : families.predicate(user);
        String match = scope + " AND c.reference = :ref";
        if (lock) {
            // Lock before reading optional fulfillment rows, so a waiting writer sees the prior transition.
            database.sql("""
                SELECT c.reference FROM cards c JOIN family_members m ON m.id = c.member_id
                    JOIN families f ON f.id = m.family_id WHERE
                """ + match + " FOR UPDATE OF c")
                .param("account", user.accountId()).param("ref", reference).query(String.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Demo card unavailable."));
        }
        return database.sql(CARD_QUERY + match)
            .param("account", user.accountId()).param("ref", reference).query(CardFulfillmentService::mapCard).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Demo card unavailable."));
    }

    private BatchInfo batch(AuthenticationController.SessionUser user, String reference) {
        return database.sql("""
            SELECT b.reference, b.created_at FROM printing_batches b
            WHERE b.reference = :ref AND EXISTS (SELECT 1 FROM agency_state_access a
                            WHERE a.account_id = :actor AND a.state_name = b.state_name)
            """).param("ref", reference).param("actor", user.accountId())
            .query((row, index) -> new BatchInfo(row.getString("reference"), instant(row, "created_at")))
            .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Print batch unavailable."));
    }

    private static Card sameRegion(List<Card> cards) {
        Card first = cards.getFirst();
        if (cards.stream().anyMatch(card -> !card.state().equals(first.state()) || !card.scheme().equals(first.scheme())
                || !card.district().equals(first.district()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select cards from one scheme and district.");
        }
        return first;
    }

    private static void requireStatus(List<Card> cards, Status status, String message) {
        if (cards.stream().anyMatch(card -> card.status() != status)) throw conflict(message);
    }

    private static void requireDate(LocalDate date, LocalDate earliest, String label) {
        if (date.isBefore(earliest) || date.isAfter(LocalDate.now(INDIA))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + " must fall between the previous step and today.");
        }
    }

    private static boolean canDeliver(AuthenticationController.SessionUser user, Card card) {
        return card.status() == (user.role() == Account.Role.AGENCY ? Status.HANDED_OVER : Status.READY);
    }

    private static void requireDeliveryState(AuthenticationController.SessionUser user, Card card) {
        if (!canDeliver(user, card)) throw conflict("This card is unavailable for delivery in the current workspace.");
    }

    void event(String reference, long actor, String type) {
        database.sql("INSERT INTO card_fulfillment_events (card_ref, actor_id, event_type) VALUES (:card, :actor, :type)")
            .param("card", reference).param("actor", actor).param("type", type).update();
        WorkflowEvents.cardAudit(database, reference, "bis_card_" + type.toLowerCase(java.util.Locale.ROOT));
    }

    private static Card mapCard(ResultSet row, int index) throws SQLException {
        return new Card(row.getString("reference"), row.getString("display_name"), row.getString("receiver_ref"),
            row.getString("family_ref"), row.getString("scheme"), row.getString("state_name"),
            row.getString("district"), instant(row, "issued_at"), Status.valueOf(row.getString("fulfillment_status")),
            row.getString("print_ref"), row.getObject("printed_on", LocalDate.class), row.getString("handover_ref"),
            row.getObject("handed_over_on", LocalDate.class), row.getString("agent_name"), row.getString("contact_reference"),
            instant(row, "delivered_at"));
    }

    private static Instant instant(ResultSet row, String column) throws SQLException {
        var value = row.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private static String csvField(String value) {
        String trimmed = value.stripLeading();
        if (!trimmed.isEmpty() && "=+-@".indexOf(trimmed.charAt(0)) >= 0) value = "'" + value;
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    enum Status { READY, QUEUED, PRINTED, HANDED_OVER, DELIVERED, DEACTIVATED }
    record Card(String reference, String memberName, String receiverReference, String familyReference,
                String scheme, String state, String district, Instant issuedAt, Status status, String printBatch,
                LocalDate printedOn, String handoverBatch, LocalDate handedOverOn, String agentName,
                String agentContact, Instant deliveredAt) {}
    record PrintBatch(String reference, String district, Instant createdAt, LocalDate printedOn, int cardCount,
                      int activeCardCount) {}
    record Agent(String reference, String name, String contactReference) {}
    record Queue(List<Card> cards, List<PrintBatch> printBatches, List<Agent> agents) {}
    record Event(String type, Instant occurredAt, String actor) {}
    record DeliveryView(Card card, boolean canDeliver, List<Event> history) {}
    private record BatchInfo(String reference, Instant createdAt) {}
}
