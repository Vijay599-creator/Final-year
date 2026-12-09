package lab.bis;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class CardVerification {
    private static final HexFormat HEX = HexFormat.of();
    private static final String SCHEME = "BIS1";
    private final JdbcClient database;
    private final FamilyAccess access;
    private final byte[] key;

    CardVerification(JdbcClient database, FamilyAccess access, @Value("${bis.card-qr.secret:}") String secret) {
        if (!secret.isEmpty() && !secret.matches("[0-9a-fA-F]{64}")) {
            throw new IllegalArgumentException("BIS_CARD_QR_SECRET must be a dedicated 32-byte hexadecimal key.");
        }
        this.database = database;
        this.access = access;
        this.key = HEX.parseHex(secret);
    }

    @Transactional
    public Issued issue(AuthenticationController.SessionUser user, long memberId) {
        requireSigningKey();
        String reference = activeCard(user, "c.member_id", memberId);
        String id = UUID.randomUUID().toString();
        Instant expires = Instant.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(300);
        database.sql("""
            UPDATE card_verification_tokens SET revoked_at = CURRENT_TIMESTAMP(6)
             WHERE card_ref = :card AND issued_by = :actor AND revoked_at IS NULL AND used_at IS NULL
               AND expires_at > CURRENT_TIMESTAMP(6)
            """).param("card", reference).param("actor", user.accountId()).update();
        database.sql("""
            INSERT INTO card_verification_tokens (id, card_ref, issued_by, expires_at)
            VALUES (:id, :card, :actor, :expires)
            """).param("id", id).param("card", reference).param("actor", user.accountId())
            .param("expires", Timestamp.from(expires)).update();
        return new Issued(SCHEME + "." + id + "." + HEX.formatHex(sign(id, reference, expires)), expires);
    }

    @Transactional
    public Verified verify(AuthenticationController.SessionUser user, String payload) {
        requireSigningKey();
        if (!payload.matches("BIS1\\.[0-9a-f-]{36}\\.[0-9a-f]{64}")) {
            throw unavailable();
        }
        String[] parts = payload.split("\\.");
        String reference = database.sql("SELECT card_ref FROM card_verification_tokens WHERE id = :id")
            .param("id", parts[1]).query(String.class).optional().orElseThrow(CardVerification::unavailable);
        activeCard(user, "c.reference", reference);
        Instant expires = database.sql("""
            SELECT expires_at FROM card_verification_tokens WHERE id = :id FOR UPDATE
            """).param("id", parts[1]).query((row, index) -> row.getTimestamp("expires_at").toInstant())
            .optional().orElseThrow(CardVerification::unavailable);
        if (!MessageDigest.isEqual(sign(parts[1], reference, expires), HEX.parseHex(parts[2]))) throw unavailable();
        Timestamp verifiedAt = Timestamp.from(Instant.now());
        int used = database.sql("""
            UPDATE card_verification_tokens SET used_at = :verifiedAt, verified_by = :actor
             WHERE id = :id AND used_at IS NULL AND revoked_at IS NULL AND expires_at > :verifiedAt
            """).param("id", parts[1]).param("actor", user.accountId()).param("verifiedAt", verifiedAt).update();
        if (used != 1) throw unavailable();
        WorkflowEvents.cardAudit(database, reference, "bis_card_qr_verified");
        return new Verified(true, new VerifiedCard(reference, "ACTIVE"));
    }

    private String activeCard(AuthenticationController.SessionUser user, String column, Object value) {
        return database.sql("""
            SELECT c.reference FROM cards c JOIN family_members m ON m.id = c.member_id
              JOIN families f ON f.id = m.family_id
             WHERE c.status = 'ACTIVE' AND
            """ + column + " = :value AND " + access.predicate(user) + " FOR UPDATE OF c")
            .param("value", value).param("account", user.accountId()).query(String.class).optional()
            .orElseThrow(CardVerification::unavailable);
    }

    private void requireSigningKey() {
        if (key.length == 0) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Card QR signing is unavailable.");
    }

    private byte[] sign(String id, String reference, Instant expires) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal((SCHEME + ":" + id + ":" + reference + ":" + expires.getEpochSecond())
                .getBytes(StandardCharsets.US_ASCII));
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException("Card QR signing is unavailable.", error);
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "This card QR is unavailable. Request a current code.");
    }

    record Issued(String payload, Instant expiresAt) {}
    record Verified(boolean verified, VerifiedCard card) {}
    record VerifiedCard(String reference, String status) {}
}
