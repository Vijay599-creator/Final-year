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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/operator/verification")
class OperatorVerificationController {
    private static final String CHALLENGE = OperatorVerificationController.class.getName() + ".challenge";
    private final OperatorVerificationService verification;

    OperatorVerificationController(OperatorVerificationService verification) {
        this.verification = verification;
    }

    @GetMapping
    OperatorVerificationService.Status status(@AuthenticationPrincipal AuthenticationController.SessionUser user) {
        return verification.status(user.accountId());
    }

    @PostMapping("/challenge")
    ChallengeView issue(@AuthenticationPrincipal AuthenticationController.SessionUser user, HttpSession session) {
        synchronized (session) {
            if (verification.status(user.accountId()).verifiedAt() != null) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Operator e-KYC is already complete.");
            }
            DemoProof proof = new DemoProof(true, false);
            session.setAttribute(CHALLENGE, new OperatorChallenge(user.accountId(), proof));
            return new ChallengeView(proof.id, proof.code, proof.expiresAt);
        }
    }

    @PostMapping("/verify")
    OperatorVerificationService.Status verify(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                                @Valid @RequestBody Verification input, HttpSession session) {
        synchronized (session) {
            OperatorChallenge challenge = (OperatorChallenge) session.getAttribute(CHALLENGE);
            if (challenge == null || challenge.accountId() != user.accountId()
                || !challenge.proof().id.equals(input.challengeId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request a new operator e-KYC code.");
            }
            DemoProof proof = challenge.proof();
            proof.requireCurrent();
            proof.check(proof.code.equals(input.code()), null);
            var result = verification.markVerified(user.accountId());
            session.removeAttribute(CHALLENGE);
            return result;
        }
    }

    record ChallengeView(UUID challengeId, String demoCode, Instant expiresAt) {}
    record Verification(@NotNull UUID challengeId, @NotNull @Pattern(regexp = "[0-9]{6}") String code) {}
    private record OperatorChallenge(long accountId, DemoProof proof) {}
}
