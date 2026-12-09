package lab.bis;

import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.io.IOException;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/operator/family-changes")
class FamilyChangeController {
    private static final String PROOF = FamilyChangeController.class.getName() + ".proof";
    private final FamilyChangeService familyChanges;
    private final OperatorVerificationService operators;

    FamilyChangeController(FamilyChangeService familyChanges, OperatorVerificationService operators) {
        this.familyChanges = familyChanges;
        this.operators = operators;
    }

    @GetMapping("/evidence")
    ResponseEntity<byte[]> evidence(@AuthenticationPrincipal AuthenticationController.SessionUser user) {
        operators.requireVerified(user.accountId());
        return FamilyEvidence.download();
    }

    @GetMapping("/{kind}/{targetId}")
    FamilyChangeService.TargetView view(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                        @PathVariable CaseKind kind, @PathVariable long targetId) {
        return familyChanges.view(user, kind, targetId);
    }

    @PostMapping("/{kind}/{targetId}/challenge")
    ProofView issue(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                    @PathVariable CaseKind kind, @PathVariable long targetId,
                    @Valid @RequestBody Issue input, HttpSession session) {
        synchronized (session) {
            familyChanges.requireCandidate(user, kind, targetId, input.identityReference());
            DemoProof proof = new DemoProof(input.method() == Method.OTP, false);
            String operatorCode = new DemoProof(true, false).code;
            session.setAttribute(PROOF, new FamilyProof(user.accountId(), kind, targetId, input.identityReference(),
                input.method(), proof, operatorCode, false));
            return new ProofView(proof.id, proof.expiresAt, proof.code, operatorCode);
        }
    }

    @PostMapping("/{kind}/{targetId}/verify")
    ResponseEntity<Void> verify(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                @PathVariable CaseKind kind, @PathVariable long targetId,
                                @Valid @RequestBody Verify input, HttpSession session) {
        synchronized (session) {
            FamilyProof challenge = proof(session, user.accountId(), kind, targetId, input.challengeId());
            familyChanges.requireCandidate(user, kind, targetId, challenge.identityReference());
            if (challenge.verified()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "This family change proof is already verified.");
            }
            boolean identityMatches = challenge.method() == Method.OTP
                ? challenge.proof().code.equals(input.identityCode()) : input.confirmSample();
            challenge.proof().check(identityMatches && challenge.operatorCode().equals(input.operatorCode()), null);
            session.setAttribute(PROOF, new FamilyProof(challenge.accountId(), kind, targetId, challenge.identityReference(),
                challenge.method(), challenge.proof(), challenge.operatorCode(), true));
            return ResponseEntity.noContent().build();
        }
    }

    @PostMapping("/IDENTITY_LINK/{targetId}/submit")
    ResponseEntity<FamilyChangeService.Progress> link(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @PathVariable long targetId, @Valid @RequestBody Link input, HttpSession session) {
        return submit(user, CaseKind.IDENTITY_LINK, targetId, input.challengeId(), session, null);
    }

    @PostMapping(path = "/FAMILY_ADDITION/{targetId}/submit", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<FamilyChangeService.Progress> add(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @PathVariable long targetId, @Valid @RequestPart("submission") Addition input,
        @RequestPart("evidence") MultipartFile evidence, HttpSession session) throws IOException {
        var document = new FamilyChangeService.SupportingDocument(input.relationship().label, input.documentType().name(),
            input.documentReference(), FamilyEvidence.validate(evidence));
        return submit(user, CaseKind.FAMILY_ADDITION, targetId, input.challengeId(), session, document);
    }

    private ResponseEntity<FamilyChangeService.Progress> submit(AuthenticationController.SessionUser user,
        CaseKind kind, long targetId, UUID proofId, HttpSession session, FamilyChangeService.SupportingDocument document) {
        synchronized (session) {
            FamilyProof challenge = proof(session, user.accountId(), kind, targetId, proofId);
            if (!challenge.verified()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Complete dual verification before submitting.");
            }
            var result = familyChanges.submit(user, kind, targetId, challenge.identityReference(), challenge.method().name(), document);
            session.removeAttribute(PROOF);
            return ResponseEntity.status(HttpStatus.CREATED).body(result);
        }
    }

    private static FamilyProof proof(HttpSession session, long accountId, CaseKind kind, long targetId, UUID id) {
        FamilyProof challenge = (FamilyProof) session.getAttribute(PROOF);
        if (challenge == null || challenge.accountId() != accountId || challenge.kind() != kind
            || challenge.targetId() != targetId || !challenge.proof().id.equals(id)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Start a new verification for this family change.");
        }
        challenge.proof().requireCurrent();
        return challenge;
    }

    enum Method { OTP, FINGERPRINT, IRIS }
    enum DocumentType { BIRTH_RECORD, RELATIONSHIP_RECORD }
    enum Relationship {
        CHILD("Child"), SPOUSE("Spouse"), SIBLING("Sibling"), PARENT("Parent"), OTHER("Other");
        private final String label;
        Relationship(String label) { this.label = label; }
    }
    record Issue(@NotNull @Pattern(regexp = "SYN-(LINK|ADD)-[0-9]{3}") String identityReference, @NotNull Method method) {}
    record Verify(@NotNull UUID challengeId, @Pattern(regexp = "[0-9]{6}") String identityCode,
                  @NotNull @Pattern(regexp = "[0-9]{6}") String operatorCode, boolean confirmSample) {}
    record Link(@NotNull UUID challengeId, @AssertTrue boolean consent) {}
    record Addition(@NotNull UUID challengeId, @NotNull Relationship relationship, @NotNull DocumentType documentType,
                    @NotNull @Pattern(regexp = "DEMO-DOC-[A-Z0-9]{1,16}") String documentReference, @AssertTrue boolean consent) {}
    record ProofView(UUID challengeId, Instant expiresAt, String demoCode, String operatorCode) {}
    private record FamilyProof(long accountId, CaseKind kind, long targetId, String identityReference, Method method,
                               DemoProof proof, String operatorCode, boolean verified) {}
}
