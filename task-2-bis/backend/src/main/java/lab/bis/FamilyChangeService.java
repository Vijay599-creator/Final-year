package lab.bis;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class FamilyChangeService {
    private static final String CANDIDATES = """
        SELECT i.reference, i.display_name, i.gender, i.birth_date
        FROM demo_identity_catalog i
        LEFT JOIN family_change_details submitted ON submitted.identity_ref = i.reference
        WHERE i.family_id = :family AND (i.member_id = :member OR (i.member_id IS NULL AND :member IS NULL))
          AND submitted.request_ref IS NULL
        """;
    private final JdbcClient database;
    private final FamilyAccess access;

    FamilyChangeService(JdbcClient database, FamilyAccess access) {
        this.database = database;
        this.access = access;
    }

    TargetView view(AuthenticationController.SessionUser user, CaseKind kind, long id) {
        Target target = target(user, kind, id, false);
        List<Candidate> candidates = target.eligible() && target.linkedIdentityReference() == null
            ? candidates(target).list() : List.of();
        List<Progress> requests = database.sql("""
            SELECT r.reference, r.status, ch.verified_name, ch.identity_ref, ch.match_score
              FROM requests r JOIN family_change_details ch ON ch.request_ref = r.reference
             WHERE r.family_id = :family AND r.kind = :kind
               AND (:member IS NULL OR r.member_id = :member)
             ORDER BY r.submitted_at DESC, r.reference LIMIT 100
            """).param("family", target.familyId()).param("kind", kind.name())
            .param("member", target.memberId(), java.sql.Types.BIGINT)
            .query((row, index) -> new Progress(row.getString("reference"), row.getString("status"),
                row.getString("verified_name"), row.getString("identity_ref"), row.getObject("match_score", Integer.class))).list();
        return new TargetView(target, candidates, requests);
    }

    Candidate requireCandidate(AuthenticationController.SessionUser user, CaseKind kind, long id, String identityReference) {
        return requireCandidate(target(user, kind, id, false), identityReference, false);
    }

    @Transactional
    public Progress submit(AuthenticationController.SessionUser user, CaseKind kind, long id, String reference,
                           String proofMethod, SupportingDocument document) {
        Target target = target(user, kind, id, true);
        requireActiveCard(target.familyId(), target.memberId());
        Candidate candidate = requireCandidate(target, reference, true);
        Integer score = kind == CaseKind.IDENTITY_LINK ? match(target.memberId(), candidate) : null;
        String request = UUID.randomUUID().toString();
        database.sql("""
            INSERT INTO requests (reference, family_id, member_id, submitted_by, kind, status)
            VALUES (:ref, :family, :member, :actor, :kind, 'PENDING_ISA')
            """).param("ref", request).param("family", target.familyId()).param("member", target.memberId())
            .param("actor", user.accountId()).param("kind", kind.name()).update();
        database.sql("""
            INSERT INTO family_change_details
              (request_ref, identity_ref, verified_name, verified_gender, verified_birth_date, proof_method,
               match_score, relationship, document_type, document_ref, document_sha256)
            VALUES (:ref, :identity, :name, :gender, :birthDate, :method, :score, :relationship, :docType, :docRef, :digest)
            """).param("ref", request).param("identity", candidate.identityReference())
            .param("name", candidate.name()).param("gender", candidate.gender()).param("birthDate", candidate.birthDate())
            .param("method", proofMethod).param("score", score)
            .param("relationship", document == null ? null : document.relationship())
            .param("docType", document == null ? null : document.type())
            .param("docRef", document == null ? null : document.reference())
            .param("digest", document == null ? null : document.digest()).update();
        String event = kind == CaseKind.IDENTITY_LINK ? "LINK_SUBMITTED" : "MEMBER_ADD_SUBMITTED";
        database.sql("""
            INSERT INTO request_events (request_ref, actor_id, event_type, status)
            VALUES (:ref, :actor, :event, 'PENDING_ISA')
            """).param("ref", request).param("actor", user.accountId())
            .param("event", event).update();
        WorkflowEvents.audit(database, request, "bis_" + event.toLowerCase(java.util.Locale.ROOT));
        return new Progress(request, "PENDING_ISA", candidate.name(), candidate.identityReference(), score);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void approve(String request, CaseKind kind, long familyId, Long memberId) {
        Change change = database.sql("""
            SELECT identity_ref, verified_name, verified_gender, verified_birth_date, relationship
              FROM family_change_details WHERE request_ref = :ref
            """).param("ref", request).query((row, index) -> new Change(
                row.getString("identity_ref"), row.getString("verified_name"), row.getString("verified_gender"),
                row.getObject("verified_birth_date", LocalDate.class), row.getString("relationship")
            )).single();
        requireActiveCard(familyId, memberId);
        if (kind == CaseKind.IDENTITY_LINK) {
            int updated = database.sql("""
                UPDATE family_members SET linked_identity_ref = :identity
                WHERE id = :member AND family_id = :family AND linked_identity_ref IS NULL
                """).param("identity", change.identityReference()).param("member", memberId)
                .param("family", familyId).update();
            if (updated != 1) throw conflict("This member already has a linked identity.");
        } else {
            addMember(request, familyId, change);
        }
    }

    private void requireActiveCard(long familyId, Long memberId) {
        var card = database.sql("""
            SELECT c.reference FROM cards c JOIN family_members m ON m.id = c.member_id
             WHERE m.family_id = :family AND (:member IS NULL OR m.id = :member) AND c.status = 'ACTIVE'
             ORDER BY c.reference LIMIT 1 FOR UPDATE
            """).param("family", familyId).param("member", memberId, java.sql.Types.BIGINT).query(String.class).optional();
        if (card.isEmpty()) throw conflict("This request requires an active demo card in the applicable record.");
    }

    private void addMember(String request, long familyId, Change change) {
        long id = database.sql("SELECT next_id FROM family_member_sequence WHERE slot = 1 FOR UPDATE").query(Long.class).single();
        database.sql("UPDATE family_member_sequence SET next_id = next_id + 1 WHERE slot = 1").update();
        database.sql("""
            INSERT INTO family_members
              (id, family_id, display_name, relationship, identity_ref, state_ref, verification_status, linked_identity_ref)
            VALUES (:id, :family, :name, :relationship, :identity, :state, 'Identified', :linked)
            """).param("id", id).param("family", familyId).param("name", change.name())
            .param("relationship", change.relationship()).param("identity", "DEMO-ID-" + id)
            .param("state", "DEMO-STATE-" + id).param("linked", change.identityReference()).update();
        database.sql("""
            INSERT INTO beneficiary_identity_fixtures
              (member_id, source_gender, source_birth_year, identity_name, identity_gender, identity_birth_year)
            VALUES (:id, :gender, :year, :name, :gender, :year)
            """).param("id", id).param("gender", change.gender()).param("year", change.birthDate().getYear())
            .param("name", change.name()).update();
        database.sql("UPDATE requests SET member_id = :member WHERE reference = :ref")
            .param("member", id).param("ref", request).update();
    }

    private Candidate requireCandidate(Target target, String reference, boolean locking) {
        if (!target.eligible()) throw conflict("This request requires an active demo card in the applicable record.");
        if (target.linkedIdentityReference() != null) throw conflict("This member already has a linked identity.");
        return candidates(target, " AND i.reference = :ref" + (locking ? " FOR UPDATE OF i" : "")).param("ref", reference)
            .query(FamilyChangeService::candidate).optional().orElseThrow(() -> conflict("Choose an unused demo identity for this record."));
    }

    private JdbcClient.MappedQuerySpec<Candidate> candidates(Target target) {
        return candidates(target, " ORDER BY i.reference").query(FamilyChangeService::candidate);
    }

    private JdbcClient.StatementSpec candidates(Target target, String condition) {
        return database.sql(CANDIDATES + condition).param("family", target.familyId())
            .param("member", target.memberId(), java.sql.Types.BIGINT);
    }

    private static Candidate candidate(java.sql.ResultSet row, int index) throws java.sql.SQLException {
        return new Candidate(row.getString("reference"), row.getString("display_name"), row.getString("gender"),
            row.getObject("birth_date", LocalDate.class));
    }

    private Target target(AuthenticationController.SessionUser user, CaseKind kind, long id, boolean locking) {
        if (kind == CaseKind.BENEFICIARY_EKYC) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a family change request type.");
        }
        boolean link = kind == CaseKind.IDENTITY_LINK;
        return database.sql("""
            SELECT f.id AS family_id, f.family_ref, m.id AS member_id, m.display_name, m.linked_identity_ref,
                   EXISTS (SELECT 1 FROM cards c JOIN family_members holder ON holder.id = c.member_id
                           WHERE holder.family_id = f.id AND (m.id IS NULL OR c.member_id = m.id)
                             AND c.status = 'ACTIVE') AS eligible
              FROM families f
            """ + (link ? " JOIN " : " LEFT JOIN ") + """
                family_members m ON m.family_id = f.id AND m.id = :target AND :isLink = TRUE
             WHERE
            """ + (link ? " m.id = :target " : " f.id = :target ") + " AND " + access.predicate(user)
                + (locking ? (link ? " FOR UPDATE OF f, m" : " FOR UPDATE OF f") : ""))
            .param("target", id).param("isLink", link).param("account", user.accountId())
            .query((row, index) -> new Target(row.getLong("family_id"), row.getString("family_ref"),
                row.getObject("member_id", Long.class), row.getString("display_name"), row.getString("linked_identity_ref"),
                row.getBoolean("eligible"))).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Record unavailable."));
    }

    private int match(long memberId, Candidate candidate) {
        return database.sql("""
            SELECT m.display_name, d.source_gender, d.source_birth_year FROM family_members m
             JOIN beneficiary_identity_fixtures d ON d.member_id = m.id WHERE m.id = :id
            """).param("id", memberId).query((row, index) -> DemoIdentityMatch.score(
                row.getString("display_name"), row.getString("source_gender"), row.getInt("source_birth_year"),
                candidate.name(), candidate.gender(), candidate.birthDate().getYear()
            )).single();
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    record Candidate(String identityReference, String name, String gender, LocalDate birthDate) {}
    record Target(long familyId, String familyReference, Long memberId, String memberName, String linkedIdentityReference, boolean eligible) {}
    record TargetView(Target target, List<Candidate> candidates, List<Progress> requests) {}
    record Progress(String reference, String status, String name, String identityReference, Integer score) {}
    record SupportingDocument(String relationship, String type, String reference, String digest) {}
    private record Change(String identityReference, String name, String gender, LocalDate birthDate, String relationship) {}
}
