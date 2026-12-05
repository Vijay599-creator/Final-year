package lab.bis;

import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ekyc/members/{memberId}")
class BeneficiaryEkycController {
    private static final String IDENTITY = BeneficiaryEkycController.class.getName() + ".identity";
    private static final String DOWNLOAD = BeneficiaryEkycController.class.getName() + ".download";
    private final BeneficiaryEkycService ekyc;

    BeneficiaryEkycController(BeneficiaryEkycService ekyc) {
        this.ekyc = ekyc;
    }

    @GetMapping
    BeneficiaryEkycService.MemberView view(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                          @PathVariable long memberId) {
        return ekyc.view(user, memberId);
    }

    @PostMapping("/challenge")
    IdentityChallengeView issue(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                @PathVariable long memberId, @Valid @RequestBody Issue input, HttpSession session) {
        synchronized (session) {
            ekyc.requireCandidate(user, memberId);
            DemoProof proof = new DemoProof(input.method() == Method.OTP, false);
            String operatorCode = user.role() == Account.Role.BENEFICIARY ? null : new DemoProof(true, false).code;
            session.setAttribute(IDENTITY, new IdentityChallenge(user.accountId(), memberId, input.method(),
                proof, operatorCode, false));
            return new IdentityChallengeView(proof.id, proof.expiresAt, proof.code, operatorCode);
        }
    }

    @PostMapping("/verify")
    ResponseEntity<Void> verify(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                @PathVariable long memberId, @Valid @RequestBody Confirm input, HttpSession session) {
        synchronized (session) {
            ekyc.requireCandidate(user, memberId);
            IdentityChallenge challenge = identityChallenge(session, user.accountId(), memberId, input.challengeId());
            if (challenge.verified()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "This identity challenge is already verified.");
            }
            boolean memberMatches = challenge.method() == Method.OTP
                ? challenge.proof().code.equals(input.code()) : input.confirmSample();
            boolean operatorMatches = challenge.operatorCode() == null || challenge.operatorCode().equals(input.operatorCode());
            challenge.proof().check(memberMatches && operatorMatches, null);
            session.setAttribute(IDENTITY, new IdentityChallenge(challenge.accountId(), challenge.memberId(),
                challenge.method(), challenge.proof(), challenge.operatorCode(), true));
            return ResponseEntity.noContent().build();
        }
    }

    @PostMapping("/submit")
    ResponseEntity<BeneficiaryEkycService.CaseDetails> submit(
        @AuthenticationPrincipal AuthenticationController.SessionUser user, @PathVariable long memberId,
        @Valid @RequestBody Submission input, HttpSession session
    ) {
        synchronized (session) {
            IdentityChallenge challenge = identityChallenge(session, user.accountId(), memberId, input.challengeId());
            if (!challenge.verified()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Verify the demo identity before submitting e-KYC.");
            }
            var result = ekyc.submit(user, memberId, challenge.method().name(), input.pinCode());
            session.removeAttribute(IDENTITY);
            return ResponseEntity.status(HttpStatus.CREATED).body(result);
        }
    }

    @PostMapping("/card/challenge")
    CardChallengeView issueDownload(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @PathVariable long memberId, HttpSession session) {
        synchronized (session) {
            String card = ekyc.activeCard(user, memberId);
            DemoProof proof = new DemoProof(true, false);
            session.setAttribute(DOWNLOAD, new CardChallenge(user.accountId(), memberId, card, proof));
            return new CardChallengeView(proof.id, proof.expiresAt, proof.code);
        }
    }

    @GetMapping("/card/downloads")
    List<BeneficiaryEkycService.DownloadEvent> downloadHistory(
        @AuthenticationPrincipal AuthenticationController.SessionUser user, @PathVariable long memberId
    ) {
        return ekyc.downloadHistory(user, memberId);
    }

    @PostMapping("/card/share")
    ResponseEntity<BeneficiaryEkycService.ShareLink> issueShare(
        @AuthenticationPrincipal AuthenticationController.SessionUser user, @PathVariable long memberId
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
            .body(ekyc.issueShare(user, memberId));
    }

    @PostMapping("/card/download")
    ResponseEntity<byte[]> download(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @PathVariable long memberId, @Valid @RequestBody Download input, HttpSession session) {
        synchronized (session) {
            CardChallenge challenge = (CardChallenge) session.getAttribute(DOWNLOAD);
            if (challenge == null || challenge.accountId() != user.accountId() || challenge.memberId() != memberId
                || !challenge.proof().id.equals(input.challengeId())) {
                throw challengeRequired();
            }
            DemoProof proof = challenge.proof();
            proof.requireCurrent();
            proof.check(proof.code.equals(input.code()), null);
            byte[] pdf = ekyc.download(user, memberId, challenge.cardReference());
            session.removeAttribute(DOWNLOAD);
            return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                    .filename("bis-demo-card.pdf").build().toString())
                .body(pdf);
        }
    }

    private static IdentityChallenge identityChallenge(HttpSession session, long accountId, long memberId, UUID proofId) {
        IdentityChallenge challenge = (IdentityChallenge) session.getAttribute(IDENTITY);
        if (challenge == null || challenge.accountId() != accountId || challenge.memberId() != memberId
            || !challenge.proof().id.equals(proofId)) {
            throw challengeRequired();
        }
        challenge.proof().requireCurrent();
        return challenge;
    }

    private static ResponseStatusException challengeRequired() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Start a new verification challenge for this member.");
    }

    enum Method { OTP, FINGERPRINT, IRIS, FACE }
    record Issue(@NotNull Method method) {}
    record Confirm(@NotNull UUID challengeId, @Pattern(regexp = "[0-9]{6}") String code,
                   @Pattern(regexp = "[0-9]{6}") String operatorCode, boolean confirmSample) {}
    record Submission(@NotNull UUID challengeId, @NotNull @Pattern(regexp = "[0-9]{6}") String pinCode,
                      @AssertTrue boolean consent, @AssertTrue boolean useSamplePortrait) {}
    record Download(@NotNull UUID challengeId, @NotNull @Pattern(regexp = "[0-9]{6}") String code) {}
    record IdentityChallengeView(UUID challengeId, Instant expiresAt, String demoCode, String operatorCode) {}
    record CardChallengeView(UUID challengeId, Instant expiresAt, String demoCode) {}
    private record IdentityChallenge(long accountId, long memberId, Method method, DemoProof proof,
                                     String operatorCode, boolean verified) {}
    private record CardChallenge(long accountId, long memberId, String cardReference, DemoProof proof) {}
}
