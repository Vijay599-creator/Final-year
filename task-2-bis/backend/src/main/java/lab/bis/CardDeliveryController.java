package lab.bis;

import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping({"/api/operator/delivery", "/api/agency/delivery"})
class CardDeliveryController {
    private static final String PROOF = CardDeliveryController.class.getName() + ".proof";
    private final CardFulfillmentService fulfillment;

    CardDeliveryController(CardFulfillmentService fulfillment) {
        this.fulfillment = fulfillment;
    }

    @GetMapping("/{reference}")
    CardFulfillmentService.DeliveryView view(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                             @PathVariable UUID reference) {
        return fulfillment.deliveryView(user, reference.toString());
    }

    @PostMapping("/{reference}/challenge")
    Issued challenge(@AuthenticationPrincipal AuthenticationController.SessionUser user, @PathVariable UUID reference,
                     @Valid @RequestBody Start input, HttpSession session) {
        synchronized (session) {
            var card = fulfillment.deliveryCandidate(user, reference.toString());
            DemoProof proof = new DemoProof(input.method() == Method.OTP, false);
            String staffCode = new DemoProof(true, false).code;
            session.setAttribute(PROOF, new DeliveryProof(user.accountId(), reference, card.receiverReference(),
                input.method(), proof, staffCode));
            return new Issued(proof.id, proof.code, staffCode, proof.expiresAt);
        }
    }

    @PostMapping("/{reference}/complete")
    CardFulfillmentService.DeliveryView complete(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @PathVariable UUID reference, @Valid @RequestBody Verify input, HttpSession session) {
        synchronized (session) {
            DeliveryProof current = (DeliveryProof) session.getAttribute(PROOF);
            if (current == null || current.actorId() != user.accountId() || !current.reference().equals(reference)
                || !current.proof().id.equals(input.challengeId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Start a new delivery verification for this card.");
            }
            current.proof().requireCurrent();
            boolean receiverMatches = current.method() == Method.OTP
                ? current.proof().code.equals(input.receiverCode()) : input.confirmSample();
            current.proof().check(receiverMatches && current.staffCode().equals(input.staffCode()), null);
            fulfillment.deliver(user, reference.toString(), current.receiver(), current.method().name());
            session.removeAttribute(PROOF);
            return fulfillment.deliveryView(user, reference.toString());
        }
    }

    enum Method { OTP, FINGERPRINT, IRIS }
    record Start(@NotNull Method method) {}
    record Verify(@NotNull UUID challengeId, @Pattern(regexp = "[0-9]{6}") String receiverCode,
                  @NotNull @Pattern(regexp = "[0-9]{6}") String staffCode, boolean confirmSample) {}
    record Issued(UUID challengeId, String demoCode, String staffCode, Instant expiresAt) {}
    private record DeliveryProof(long actorId, UUID reference, String receiver, Method method, DemoProof proof, String staffCode) {}
}
