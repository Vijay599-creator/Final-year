package lab.bis;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class CaseReviewService {
    private static final String SUMMARY = """
        r.reference, r.status, r.kind, r.submitted_at, COALESCE(m.display_name, ch.verified_name) AS member_name,
        f.family_ref, f.scheme, f.state_name, f.district, COALESCE(d.match_score, ch.match_score) AS match_score
        """;
    private static final String FROM_CASES = """
        FROM requests r
        LEFT JOIN ekyc_submissions d ON d.request_ref = r.reference
        LEFT JOIN family_change_details ch ON ch.request_ref = r.reference
        LEFT JOIN family_members m ON m.id = r.member_id
        JOIN families f ON f.id = r.family_id
        """;
    private static final String CASE_SCOPE = """
        WHERE EXISTS (SELECT 1 FROM reviewer_state_access a
                      WHERE a.account_id = :actor AND a.state_name = f.state_name)
        """;

    private final JdbcClient database;
    private final CardIssuer cards;
    private final FamilyChangeService familyChanges;

    CaseReviewService(JdbcClient database, CardIssuer cards, FamilyChangeService familyChanges) {
        this.database = database;
        this.cards = cards;
        this.familyChanges = familyChanges;
    }

    List<Summary> worklist(AuthenticationController.SessionUser user, Lookup by, String query) {
        Stage stage = stage(user);
        return database.sql("SELECT " + SUMMARY + FROM_CASES + CASE_SCOPE + " AND r.status = :status"
                + lookupFilter(by) + " ORDER BY r.submitted_at, r.reference LIMIT 100")
            .param("actor", user.accountId()).param("status", stage.pendingStatus()).param("query", query.strip())
            .query(CaseReviewService::summary).list();
    }

    List<Summary> status(AuthenticationController.SessionUser user, String scheme, Lookup by, String query) {
        stage(user);
        if (query.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a case search value.");
        return database.sql("SELECT " + SUMMARY + FROM_CASES + CASE_SCOPE + " AND f.scheme = :scheme"
                + lookupFilter(by) + " ORDER BY r.submitted_at DESC, r.reference LIMIT 100")
            .param("actor", user.accountId()).param("scheme", scheme.strip()).param("query", query.strip())
            .query(CaseReviewService::summary).list();
    }

    @Transactional(readOnly = true)
    public Review detail(AuthenticationController.SessionUser user, String reference) {
        Stage stage = stage(user);
        return database.sql("SELECT " + SUMMARY + """
                , m.display_name, x.source_gender, x.source_birth_year,
                COALESCE(d.identity_name, ch.verified_name) AS verified_name,
                COALESCE(d.identity_gender, ch.verified_gender) AS verified_gender,
                COALESCE(d.identity_birth_year, EXTRACT(YEAR FROM ch.verified_birth_date)) AS verified_year,
                COALESCE(d.proof_method, ch.proof_method) AS proof_method, d.pin_code, d.auto_approval_threshold,
                d.consent_to_demo, d.uses_sample_portrait, c.reference AS card_ref, c.status AS card_status,
                ch.identity_ref, ch.verified_birth_date, ch.relationship, ch.document_type, ch.document_ref, ch.document_sha256
                """ + FROM_CASES + """
                LEFT JOIN beneficiary_identity_fixtures x ON x.member_id = m.id
                LEFT JOIN cards c ON c.request_ref = r.reference
                """ + CASE_SCOPE + " AND r.reference = :reference")
            .param("actor", user.accountId()).param("reference", reference)
            .query((row, index) -> new CaseDetails(
                summary(row, index),
                row.getString("source_gender") == null ? null
                    : new Identity(row.getString("display_name"), row.getString("source_gender"), row.getInt("source_birth_year")),
                new Identity(row.getString("verified_name"), row.getString("verified_gender"), row.getInt("verified_year")),
                row.getString("proof_method"), row.getString("pin_code"), row.getObject("auto_approval_threshold", Integer.class),
                row.getBoolean("consent_to_demo"), row.getBoolean("uses_sample_portrait"),
                row.getString("card_ref"), row.getString("card_status"),
                row.getString("identity_ref") == null ? null : new FamilyChange(
                    row.getString("identity_ref"), row.getObject("verified_birth_date", LocalDate.class),
                    row.getString("relationship"), row.getString("document_type"), row.getString("document_ref"),
                    row.getString("document_sha256"))
            )).optional().map(current -> new Review(current,
                stage.pendingStatus().equals(current.summary().status()) ? stage.choices : List.of(), history(reference)
            )).orElseThrow(CaseReviewService::unavailable);
    }

    @Transactional
    public Review decide(AuthenticationController.SessionUser user, String reference, Decision action, String remarks) {
        Stage stage = stage(user);
        if (!stage.choices.contains(action)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This decision is unavailable for your review role.");
        }
        LockedCase current = database.sql("SELECT r.member_id, r.family_id, r.status, r.kind " + FROM_CASES + CASE_SCOPE
                + " AND r.reference = :reference FOR UPDATE OF r")
            .param("actor", user.accountId()).param("reference", reference)
            .query((row, index) -> new LockedCase(row.getObject("member_id", Long.class), row.getLong("family_id"),
                row.getString("status"), CaseKind.valueOf(row.getString("kind")))).optional()
            .orElseThrow(CaseReviewService::unavailable);
        if (!stage.pendingStatus().equals(current.status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This case has moved. Refresh its details to see the current status.");
        }

        Transition outcome = switch (action) {
            case APPROVE -> new Transition(stage.name() + "_APPROVED", "Approved", stage.name() + "_APPROVED");
            case RECOMMEND_REJECTION -> new Transition("PENDING_SHA", "Pending SHA", "ISA_REFERRED");
            case REJECT -> new Transition("REJECTED", "Rejected", "SHA_REJECTED");
        };
        database.sql("""
            INSERT INTO case_decisions (request_ref, stage, reviewer_id, decision, compared_records, checked_verification, remarks)
            VALUES (:reference, :stage, :actor, :decision, TRUE, TRUE, :remarks)
            """).param("reference", reference).param("stage", stage.name()).param("actor", user.accountId())
            .param("decision", action.name()).param("remarks", remarks.strip()).update();
        database.sql("UPDATE requests SET status = :status WHERE reference = :reference")
            .param("status", outcome.status()).param("reference", reference).update();
        if (current.kind() == CaseKind.BENEFICIARY_EKYC) {
            database.sql("UPDATE family_members SET verification_status = :status WHERE id = :member")
                .param("status", outcome.memberStatus()).param("member", current.memberId()).update();
            if (action == Decision.APPROVE) cards.issue(reference, current.memberId());
        } else if (action == Decision.APPROVE) {
            familyChanges.approve(reference, current.kind(), current.familyId(), current.memberId());
        }
        database.sql("""
            INSERT INTO request_events (request_ref, actor_id, event_type, status)
            VALUES (:reference, :actor, :event, :status)
            """).param("reference", reference).param("actor", user.accountId())
            .param("event", outcome.event()).param("status", outcome.status()).update();
        WorkflowEvents.audit(database, reference, "bis_" + outcome.event().toLowerCase(java.util.Locale.ROOT));
        return detail(user, reference);
    }

    private List<Event> history(String reference) {
        return database.sql("""
            SELECT e.event_type, e.status, e.occurred_at, a.display_name, v.remarks
            FROM request_events e
            JOIN accounts a ON a.id = e.actor_id
            LEFT JOIN case_decisions v ON v.request_ref = e.request_ref AND v.reviewer_id = e.actor_id
                AND v.stage = LEFT(e.event_type, 3)
            WHERE e.request_ref = :reference
            ORDER BY e.id
            """).param("reference", reference).query((row, index) -> new Event(
                row.getString("event_type"), row.getString("status"), row.getTimestamp("occurred_at").toInstant(),
                row.getString("display_name"), row.getString("remarks")
            )).list();
    }

    private static String lookupFilter(Lookup by) {
        String match = switch (by) {
            case REFERENCE_ID -> "r.reference = :query";
            case FAMILY_ID -> "f.family_ref = :query";
            case IDENTITY -> "m.identity_ref = :query OR m.linked_identity_ref = :query OR ch.identity_ref = :query";
        };
        return " AND (:query = '' OR " + match + ")";
    }

    private static Summary summary(ResultSet row, int index) throws SQLException {
        return new Summary(row.getString("reference"), row.getString("status"), CaseKind.valueOf(row.getString("kind")),
            row.getString("member_name"),
            row.getString("family_ref"), row.getString("scheme"), row.getString("state_name"), row.getString("district"),
            row.getObject("match_score", Integer.class), row.getTimestamp("submitted_at").toInstant());
    }

    private static Stage stage(AuthenticationController.SessionUser user) {
        return switch (user.role()) {
            case ISA -> Stage.ISA;
            case SHA -> Stage.SHA;
            default -> throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Reviewer sign-in required.");
        };
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Case unavailable.");
    }

    enum Lookup { REFERENCE_ID, FAMILY_ID, IDENTITY }
    enum Decision { APPROVE, RECOMMEND_REJECTION, REJECT }
    private enum Stage {
        ISA(List.of(Decision.APPROVE, Decision.RECOMMEND_REJECTION)),
        SHA(List.of(Decision.APPROVE, Decision.REJECT));

        private final List<Decision> choices;
        Stage(List<Decision> choices) { this.choices = choices; }
        String pendingStatus() { return "PENDING_" + name(); }
    }

    record Summary(String reference, String status, CaseKind kind, String memberName, String familyReference,
                   String scheme, String state, String district, Integer score, Instant submittedAt) {}
    record Identity(String name, String gender, int birthYear) {}
    record CaseDetails(Summary summary, Identity source, Identity verified, String proofMethod,
                       String pinCode, Integer autoApprovalThreshold, boolean consent, boolean samplePortrait,
                       String cardReference, String cardStatus, FamilyChange familyChange) {}
    record FamilyChange(String identityReference, LocalDate birthDate, String relationship, String documentType,
                        String documentReference, String documentDigest) {}
    record Event(String type, String status, Instant occurredAt, String actor, String remarks) {}
    record Review(CaseDetails details, List<Decision> availableDecisions, List<Event> history) {}
    private record LockedCase(Long memberId, long familyId, String status, CaseKind kind) {}
    private record Transition(String status, String memberStatus, String event) {}
}
