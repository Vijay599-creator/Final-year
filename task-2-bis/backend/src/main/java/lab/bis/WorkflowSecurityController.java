package lab.bis;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class WorkflowSecurityController {
    private final JdbcClient database;
    private final CaseReviewService cases;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final HttpRequest integrityRequest;

    WorkflowSecurityController(JdbcClient database, CaseReviewService cases, ObjectMapper json,
        @Value("${bis.gateway.secret:}") String secret, @Value("${bis.audit.integrity-url:}") String auditUrl,
        @Value("${bis.audit.port:3001}") int port) {
        this.database = database;
        this.cases = cases;
        this.json = json;
        var target = auditUrl.isBlank() ? "http://127.0.0.1:" + port + "/api/audit/workflow-integrity" : auditUrl;
        var uri = URI.create(target);
        if (!List.of("http", "https").contains(uri.getScheme()) || uri.getUserInfo() != null) {
            throw new IllegalArgumentException("BIS audit URL must be HTTP(S) and must not contain credentials.");
        }
        this.integrityRequest = secret.isEmpty() ? null : HttpRequest.newBuilder(uri)
            .timeout(Duration.ofSeconds(3)).header("X-Bis-Gateway-Secret", secret).build();
    }

    @GetMapping("/api/review/cases/{reference}/audit")
    ResponseEntity<AuditView> audit(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @PathVariable UUID reference) {
        cases.detail(user, reference.toString());
        List<Proof> events = database.sql("""
            SELECT event_type, created_at, anchored_at FROM workflow_audit_outbox
             WHERE request_ref = :reference ORDER BY created_at DESC, id LIMIT 30
            """).param("reference", reference.toString()).query((row, index) ->
                new Proof(row.getString("event_type"), row.getTimestamp("created_at").toInstant(),
                    row.getTimestamp("anchored_at") != null)).list();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new AuditView(events, integrity()));
    }

    @GetMapping({"/api/operator/security-alerts", "/api/sha/security-alerts"})
    ResponseEntity<List<Signal>> signals(@AuthenticationPrincipal AuthenticationController.SessionUser user) {
        var cutoff = java.sql.Timestamp.from(Instant.now().minusSeconds(3600));
        var activity = database.sql("""
            SELECT s.kind, COUNT(*) AS event_count FROM workflow_security_signals s
             WHERE s.occurred_at > :cutoff
               AND (s.actor_id = :actor OR (:reviewer AND EXISTS (
                    SELECT 1 FROM operator_family_access a JOIN families f ON f.id = a.family_id
                      JOIN reviewer_state_access r ON r.state_name = f.state_name AND r.account_id = :actor
                     WHERE a.account_id = s.actor_id
               )))
             GROUP BY s.kind
             ORDER BY s.kind
            """).param("cutoff", cutoff).param("actor", user.accountId()).param("reviewer", user.role() == Account.Role.SHA)
            .query((row, index) -> new Signal(row.getString("kind"), row.getLong("event_count"))).list();
        var signals = new java.util.ArrayList<>(activity.stream().filter(signal -> signal.count() >= 3).toList());
        long volume = database.sql("""
            SELECT COUNT(*) FROM cards c JOIN requests q ON q.reference = c.request_ref
              JOIN families f ON f.id = q.family_id
             WHERE c.issued_at > :cutoff
               AND (q.submitted_by = :actor OR (:reviewer AND EXISTS (
                    SELECT 1 FROM reviewer_state_access r
                     WHERE r.state_name = f.state_name AND r.account_id = :actor
               )))
            """).param("cutoff", cutoff).param("actor", user.accountId())
            .param("reviewer", user.role() == Account.Role.SHA).query(Long.class).single();
        if (volume >= 5) signals.add(new Signal("CARD_VOLUME", volume));
        long failures = count(activity, "SIGN_IN_REJECTED");
        long scans = count(activity, "CARD_QR_REJECTED");
        if (ActivityRiskModel.review(failures, scans, volume)) {
            signals.add(new Signal("MODEL_REVIEW", failures + scans + volume,
                (int) Math.round(ActivityRiskModel.score(failures, scans, volume) * 100),
                ActivityRiskModel.VERSION));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(signals);
    }

    private static long count(List<Signal> activity, String kind) {
        return activity.stream().filter(signal -> kind.equals(signal.kind())).mapToLong(Signal::count).sum();
    }

    private Integrity integrity() {
        if (integrityRequest != null) {
            try {
                var response = http.send(integrityRequest, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() == 200) return json.readValue(response.body(), Integrity.class);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } catch (IOException unavailable) {
                // Return the stored scope-specific events even when the verifier is offline.
            }
        }
        return new Integrity(false, "UNAVAILABLE");
    }

    record Proof(String event, Instant occurredAt, boolean anchored) {}
    record Integrity(boolean isValid, String status) {}
    record AuditView(List<Proof> events, Integrity integrity) {}
    record Signal(String kind, long count, Integer score, String modelVersion) {
        Signal(String kind, long count) { this(kind, count, null, null); }
    }
}
