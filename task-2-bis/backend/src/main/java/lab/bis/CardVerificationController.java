package lab.bis;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class CardVerificationController {
    private final CardVerification cards;
    private final JdbcClient database;

    CardVerificationController(CardVerification cards, JdbcClient database) {
        this.cards = cards;
        this.database = database;
    }

    @PostMapping("/api/ekyc/members/{memberId}/card/qr")
    ResponseEntity<CardVerification.Issued> issue(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                                  @PathVariable long memberId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(cards.issue(user, memberId));
    }

    @PostMapping("/api/operator/verify-card-qr")
    ResponseEntity<CardVerification.Verified> verify(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                                      @Valid @RequestBody Scan scan) {
        try {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(cards.verify(user, scan.payload()));
        } catch (ResponseStatusException rejected) {
            if (rejected.getStatusCode().is4xxClientError()) {
                WorkflowEvents.signal(database, user.accountId(), "CARD_QR_REJECTED");
            }
            throw rejected;
        }
    }

    record Scan(@NotBlank @Size(max = 512) String payload) {}
}
