package lab.bis;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class BeneficiaryEkycService {
    private static final SecureRandom SHARE_RANDOM = new SecureRandom();
    private final JdbcClient database;
    private final FamilyAccess access;
    private final CardIssuer cards;
    private final int autoApprovalThreshold;

    BeneficiaryEkycService(JdbcClient database, FamilyAccess access, CardIssuer cards,
                           @Value("${bis.ekyc.auto-approval-threshold}") int autoApprovalThreshold) {
        if (autoApprovalThreshold < 0 || autoApprovalThreshold > 100) {
            throw new IllegalArgumentException("BIS_AUTO_APPROVAL_THRESHOLD must be between 0 and 100.");
        }
        this.database = database;
        this.access = access;
        this.cards = cards;
        this.autoApprovalThreshold = autoApprovalThreshold;
    }

    MemberView view(AuthenticationController.SessionUser user, long memberId) {
        Member member = member(user, memberId, false);
        return new MemberView(member, existingRequest(memberId), autoApprovalThreshold);
    }

    void requireCandidate(AuthenticationController.SessionUser user, long memberId) {
        member(user, memberId, false);
        if (existingRequest(memberId) != null) throw existingSubmission();
    }

    @Transactional
    public CaseDetails submit(AuthenticationController.SessionUser user, long memberId, String method, String pinCode) {
        Member member = member(user, memberId, true);
        // The member lock serializes decisions from different sessions before any case or card is written.
        if (database.sql("""
            SELECT reference FROM requests WHERE member_id = :member AND kind = 'BENEFICIARY_EKYC' FOR UPDATE
            """).param("member", memberId).query(String.class).optional().isPresent()) {
            throw existingSubmission();
        }

        int score = matchScore(member);
        boolean approved = score > autoApprovalThreshold;
        String status = approved ? "AUTO_APPROVED" : "PENDING_ISA";
        String reference = UUID.randomUUID().toString();
        database.sql("""
            INSERT INTO requests (reference, member_id, family_id, submitted_by, kind, status)
            VALUES (:reference, :member, :family, :actor, 'BENEFICIARY_EKYC', :status)
            """).param("reference", reference).param("member", memberId).param("family", member.familyId())
            .param("actor", user.accountId())
            .param("status", status).update();
        database.sql("""
            INSERT INTO ekyc_submissions
                (request_ref, proof_method, identity_name, identity_gender, identity_birth_year, pin_code,
                 match_score, auto_approval_threshold, consent_to_demo, uses_sample_portrait)
            VALUES (:reference, :method, :name, :gender, :year, :pinCode, :score, :threshold, TRUE, TRUE)
            """).param("reference", reference).param("method", method).param("name", member.identity().name())
            .param("gender", member.identity().gender()).param("year", member.identity().birthYear())
            .param("pinCode", pinCode).param("score", score).param("threshold", autoApprovalThreshold).update();
        database.sql("""
            INSERT INTO request_events (request_ref, actor_id, event_type, status)
            VALUES (:reference, :actor, 'EKYC_SUBMITTED', :status)
            """).param("reference", reference).param("actor", user.accountId()).param("status", status).update();
        WorkflowEvents.audit(database, reference, "bis_ekyc_submitted");
        database.sql("UPDATE family_members SET verification_status = :status WHERE id = :member")
            .param("status", approved ? "Approved" : "Pending ISA").param("member", memberId).update();

        String cardReference = approved ? cards.issue(reference, memberId) : null;
        return new CaseDetails(reference, status, score, autoApprovalThreshold, cardReference, approved ? "ACTIVE" : null);
    }

    String activeCard(AuthenticationController.SessionUser user, long memberId) {
        member(user, memberId, false);
        return database.sql("""
            SELECT reference FROM cards WHERE member_id = :member AND status = 'ACTIVE'
            """).param("member", memberId).query(String.class).optional().orElseThrow(BeneficiaryEkycService::cardUnavailable);
    }

    @Transactional
    public byte[] download(AuthenticationController.SessionUser user, long memberId, String cardReference) {
        Member member = member(user, memberId, false);
        Card card = database.sql("""
            SELECT c.issued_at, d.identity_name, d.identity_birth_year
              FROM cards c JOIN ekyc_submissions d ON d.request_ref = c.request_ref
             WHERE c.reference = :card AND c.member_id = :member AND c.status = 'ACTIVE'
             FOR UPDATE
            """).param("member", memberId).param("card", cardReference).query((row, index) ->
                new Card(row.getTimestamp("issued_at").toInstant(), row.getString("identity_name"), row.getInt("identity_birth_year"))
            ).optional().orElseThrow(BeneficiaryEkycService::cardUnavailable);
        byte[] pdf = DemoCardPdf.render(cardReference, card.name(), card.birthYear(), member.familyReference(), card.issuedAt());
        database.sql("INSERT INTO card_downloads (card_ref, actor_id) VALUES (:card, :actor)")
            .param("card", cardReference).param("actor", user.accountId()).update();
        return pdf;
    }

    List<DownloadEvent> downloadHistory(AuthenticationController.SessionUser user, long memberId) {
        member(user, memberId, false);
        return database.sql("""
            SELECT d.id, d.occurred_at FROM cards c JOIN card_downloads d ON d.card_ref = c.reference
             WHERE c.member_id = :member AND d.actor_id = :actor
             ORDER BY d.occurred_at DESC, d.id DESC LIMIT 20
            """).param("member", memberId).param("actor", user.accountId()).query((row, index) ->
                new DownloadEvent(row.getLong("id"), row.getTimestamp("occurred_at").toInstant())
            ).list();
    }

    @Transactional
    public ShareLink issueShare(AuthenticationController.SessionUser user, long memberId) {
        member(user, memberId, false);
        String card = database.sql("""
            SELECT reference FROM cards WHERE member_id = :member AND status = 'ACTIVE' FOR UPDATE
            """).param("member", memberId).query(String.class).optional().orElseThrow(() ->
                new ResponseStatusException(HttpStatus.CONFLICT, "Sharing requires an active demo card."));
        byte[] random = new byte[32];
        SHARE_RANDOM.nextBytes(random);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
        Instant expiresAt = Instant.now().plus(10, ChronoUnit.MINUTES).truncatedTo(ChronoUnit.MICROS);
        byte[] digest = shareDigest(token);
        int updated = database.sql("""
            UPDATE card_share_links SET token_digest = :digest, expires_at = :expires
             WHERE card_ref = :card AND actor_id = :actor
            """).param("digest", digest).param("expires", Timestamp.from(expiresAt))
            .param("card", card).param("actor", user.accountId()).update();
        if (updated == 0) {
            database.sql("""
                INSERT INTO card_share_links (card_ref, actor_id, token_digest, expires_at)
                VALUES (:card, :actor, :digest, :expires)
                """).param("card", card).param("actor", user.accountId())
                .param("digest", digest).param("expires", Timestamp.from(expiresAt)).update();
        }
        return new ShareLink(token, expiresAt);
    }

    SharedCard sharedCard(String token) {
        if (token == null || !token.matches("[a-zA-Z0-9_-]{43}")) {
            throw shareUnavailable();
        }
        return database.sql("""
            SELECT c.reference, c.issued_at, d.identity_name, s.expires_at
              FROM card_share_links s JOIN cards c ON c.reference = s.card_ref
              JOIN ekyc_submissions d ON d.request_ref = c.request_ref
             WHERE s.token_digest = :digest AND s.expires_at > CURRENT_TIMESTAMP(6) AND c.status = 'ACTIVE'
            """).param("digest", shareDigest(token)).query((row, index) ->
                new SharedCard(row.getString("reference"), row.getString("identity_name"),
                    row.getTimestamp("issued_at").toInstant(), row.getTimestamp("expires_at").toInstant())
            ).optional().orElseThrow(BeneficiaryEkycService::shareUnavailable);
    }

    private static byte[] shareDigest(String token) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is unavailable.", ex);
        }
    }

    private static ResponseStatusException shareUnavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "This demo card link is unavailable.");
    }

    private Member member(AuthenticationController.SessionUser user, long memberId, boolean locking) {
        String predicate = access.predicate(user);
        return database.sql("""
            SELECT m.id, f.id AS family_id, m.display_name, m.relationship, f.family_ref, f.district, f.location_type, f.locality,
                   d.source_gender, d.source_birth_year, d.identity_name, d.identity_gender, d.identity_birth_year
              FROM family_members m
              JOIN families f ON f.id = m.family_id
              JOIN beneficiary_identity_fixtures d ON d.member_id = m.id
             WHERE m.id = :member AND
            """ + predicate + (locking ? " FOR UPDATE" : ""))
            .param("account", user.accountId()).param("member", memberId).query((row, index) -> new Member(
                row.getLong("id"), row.getLong("family_id"), row.getString("family_ref"), row.getString("relationship"),
                row.getString("district"), row.getString("location_type"), row.getString("locality"),
                new Identity(row.getString("display_name"), row.getString("source_gender"), row.getInt("source_birth_year")),
                new Identity(row.getString("identity_name"), row.getString("identity_gender"), row.getInt("identity_birth_year"))
            )).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Family member unavailable."));
    }

    private CaseDetails existingRequest(long memberId) {
        return database.sql("""
            SELECT r.reference, r.status, d.match_score, d.auto_approval_threshold,
                   CASE WHEN c.status = 'ACTIVE' THEN c.reference END AS card_ref, c.status AS card_status
              FROM requests r
              JOIN ekyc_submissions d ON d.request_ref = r.reference
              LEFT JOIN cards c ON c.request_ref = r.reference
             WHERE r.member_id = :member AND r.kind = 'BENEFICIARY_EKYC'
            """).param("member", memberId).query((row, index) -> new CaseDetails(
                row.getString("reference"), row.getString("status"), row.getInt("match_score"),
                row.getInt("auto_approval_threshold"), row.getString("card_ref"), row.getString("card_status")
            )).optional().orElse(null);
    }

    private static int matchScore(Member member) {
        Identity source = member.source();
        Identity verified = member.identity();
        return DemoIdentityMatch.score(source.name(), source.gender(), source.birthYear(),
            verified.name(), verified.gender(), verified.birthYear());
    }

    private static ResponseStatusException existingSubmission() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "An e-KYC request already exists for this member.");
    }

    private static ResponseStatusException cardUnavailable() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Card download requires an active demo card.");
    }

    record MemberView(Member member, CaseDetails request, int autoApprovalThreshold) {}
    record Member(long memberId, long familyId, String familyReference, String relationship, String district, String locationType,
                  String locality, Identity source, Identity identity) {}
    record Identity(String name, String gender, int birthYear) {}
    record CaseDetails(String reference, String status, int score, int autoApprovalThreshold, String cardReference,
                       String cardStatus) {}
    record DownloadEvent(long id, Instant occurredAt) {}
    record ShareLink(String token, Instant expiresAt) {}
    record SharedCard(String reference, String name, Instant issuedAt, Instant expiresAt) {}
    private record Card(Instant issuedAt, String name, int birthYear) {}
}
