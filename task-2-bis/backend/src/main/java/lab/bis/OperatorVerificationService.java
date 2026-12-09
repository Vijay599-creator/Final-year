package lab.bis;

import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class OperatorVerificationService {
    private final JdbcClient database;

    OperatorVerificationService(JdbcClient database) {
        this.database = database;
    }

    Status status(long accountId) {
        return database.sql("""
            SELECT identity_ref, verified_at FROM operator_verifications WHERE account_id = :account
            """).param("account", accountId).query((row, index) -> {
                Timestamp verified = row.getTimestamp("verified_at");
                return new Status(row.getString("identity_ref"), verified == null ? null : verified.toInstant());
            }).optional().orElseThrow(() -> new ResponseStatusException(
                HttpStatus.FORBIDDEN, "Operator verification is unavailable for this account."));
    }

    void requireVerified(long accountId) {
        if (status(accountId).verifiedAt() == null) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Complete operator e-KYC before accessing family records.");
        }
    }

    @Transactional
    public Status markVerified(long accountId) {
        int updated = database.sql("""
            UPDATE operator_verifications SET verified_at = CURRENT_TIMESTAMP(6)
            WHERE account_id = :account AND verified_at IS NULL
            """).param("account", accountId).update();
        if (updated != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Operator e-KYC is already complete.");
        }
        database.sql("INSERT INTO operator_verification_events (account_id) VALUES (:account)")
            .param("account", accountId).update();
        return status(accountId);
    }

    record Status(String identityReference, Instant verifiedAt) {}
}
