package lab.bis;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class SecureTrustSessions {
    private final byte[] secret;
    private final JdbcClient database;
    private final AccountRepository accounts;
    private final RoleAssignments roles;
    private final PortalSession sessions;

    SecureTrustSessions(@Value("${bis.gateway.secret:}") String secret, JdbcClient database,
                       AccountRepository accounts, RoleAssignments roles, PortalSession sessions) {
        if (!secret.isEmpty() && !secret.matches("[0-9a-fA-F]{64}")) {
            throw new IllegalArgumentException("BIS_GATEWAY_SECRET must be a dedicated 32-byte hexadecimal key.");
        }
        this.secret = secret.getBytes(StandardCharsets.US_ASCII);
        this.database = database;
        this.accounts = accounts;
        this.roles = roles;
        this.sessions = sessions;
    }

    boolean requiresLinkedSignIn(long accountId) {
        return secret.length > 0 && database.sql("SELECT account_id FROM securetrust_account_links WHERE account_id = :id")
            .param("id", accountId).query(Long.class).optional().isPresent();
    }

    boolean current(HttpServletRequest request, AuthenticationController.SessionUser user) {
        if (!user.secureTrust()) return !requiresLinkedSignIn(user.accountId());
        return gatewayIdentity(request).filter(identity -> identity.session().equals(user.secureSession()))
            .flatMap(this::mappedAccount).filter(id -> id == user.accountId()).isPresent();
    }

    void exchange(HttpServletRequest request, HttpServletResponse response) {
        Identity identity = gatewayIdentity(request)
            .orElseThrow(() -> problem(HttpStatus.UNAUTHORIZED));
        Account account = mappedAccount(identity).flatMap(accounts::findById)
            .filter(candidate -> roles.includes(candidate.id(), candidate.role()))
            .filter(candidate -> (candidate.role() == Account.Role.BENEFICIARY) == identity.role().equals("beneficiary"))
            .orElseThrow(() -> problem(HttpStatus.FORBIDDEN));
        var previous = request.getSession(false);
        if (previous != null) {
            synchronized (previous) {
                try {
                    previous.invalidate();
                } catch (IllegalStateException expired) {
                    throw problem(HttpStatus.UNAUTHORIZED);
                }
            }
        }
        sessions.authenticate(request, response, new AuthenticationController.SessionUser(
            account.id(), account.displayName(), account.role(), identity.session()));
    }

    private Optional<Identity> gatewayIdentity(HttpServletRequest request) {
        String provided = request.getHeader("X-Bis-Gateway-Secret");
        if (secret.length == 0 || provided == null
            || !MessageDigest.isEqual(secret, provided.getBytes(StandardCharsets.US_ASCII))) return Optional.empty();
        try {
            UUID subject = UUID.fromString(request.getHeader("X-Bis-Secure-Subject"));
            UUID session = UUID.fromString(request.getHeader("X-Bis-Secure-Session"));
            String role = request.getHeader("X-Bis-Secure-Role");
            return role == null ? Optional.empty() : Optional.of(new Identity(subject, session, role));
        } catch (IllegalArgumentException | NullPointerException invalidIdentity) {
            return Optional.empty();
        }
    }

    private Optional<Long> mappedAccount(Identity identity) {
        return database.sql("""
            SELECT account_id FROM securetrust_account_links WHERE securetrust_id = :id AND securetrust_role = :role
            """).param("id", identity.subject().toString()).param("role", identity.role())
            .query(Long.class).optional();
    }

    private static ResponseStatusException problem(HttpStatus status) {
        return new ResponseStatusException(status, "A current SecureTrust sign-in and linked workflow account are required.");
    }

    private record Identity(UUID subject, UUID session, String role) {}
}
