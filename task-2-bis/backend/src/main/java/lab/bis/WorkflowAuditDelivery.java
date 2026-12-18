package lab.bis;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import com.fasterxml.jackson.databind.ObjectMapper;

@Component
class WorkflowAuditDelivery {
    private static final Logger logger = LoggerFactory.getLogger(WorkflowAuditDelivery.class);
    private final JdbcClient database;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final ObjectMapper json;
    private final URI endpoint;
    private final String secret;

    WorkflowAuditDelivery(JdbcClient database, ObjectMapper json,
        @Value("${bis.audit.url:}") String auditUrl,
        @Value("${bis.audit.port:3001}") int port,
        @Value("${bis.gateway.secret:}") String secret) {
        this.database = database;
        this.json = json;
        this.secret = secret;
        this.endpoint = URI.create(auditUrl.isBlank()
            ? "http://127.0.0.1:" + port + "/api/audit/workflow-events" : auditUrl);
        if (endpoint != null && (!List.of("http", "https").contains(endpoint.getScheme()) || endpoint.getUserInfo() != null)) {
            throw new IllegalArgumentException("BIS audit URL must be HTTP(S) and must not contain credentials.");
        }
    }

    @Scheduled(fixedDelayString = "${bis.audit.delivery-interval-ms:2000}")
    void deliverPendingEvents() {
        if (endpoint == null || secret.isBlank()) return;
        List<PendingEvent> pending = database.sql("""
            SELECT id, request_ref, event_type, created_at FROM workflow_audit_outbox
             WHERE anchored_at IS NULL ORDER BY created_at, id LIMIT 20
            """).query((row, index) -> new PendingEvent(
                row.getString("id"), row.getString("request_ref"), row.getString("event_type"),
                row.getTimestamp("created_at").toInstant())).list();

        for (PendingEvent event : pending) {
            try {
                var payload = new java.util.HashMap<String, String>(Map.of(
                    "id", event.id(), "requestReference", event.requestReference(), "eventType", event.eventType()));
                if (event.eventType().startsWith("bis_history_")) {
                    payload.put("historicalOccurredAt", event.occurredAt().toString());
                }
                String body = json.writeValueAsString(payload);
                HttpRequest request = HttpRequest.newBuilder(endpoint)
                    .timeout(Duration.ofSeconds(5))
                    .header("Content-Type", "application/json")
                    .header("X-Bis-Gateway-Secret", secret)
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
                HttpResponse<Void> response = http.send(request, HttpResponse.BodyHandlers.discarding());
                if (response.statusCode() >= 200 && response.statusCode() < 300) {
                    database.sql("UPDATE workflow_audit_outbox SET anchored_at = CURRENT_TIMESTAMP WHERE id = :id AND anchored_at IS NULL")
                        .param("id", event.id()).update();
                } else {
                    logger.warn("Workflow audit event delivery was rejected with HTTP status {}", response.statusCode());
                    return;
                }
            } catch (Exception failure) {
                if (failure instanceof InterruptedException) Thread.currentThread().interrupt();
                logger.warn("Workflow audit event delivery failed; event remains pending for retry");
                return;
            }
        }
    }

    private record PendingEvent(String id, String requestReference, String eventType, java.time.Instant occurredAt) {}
}
