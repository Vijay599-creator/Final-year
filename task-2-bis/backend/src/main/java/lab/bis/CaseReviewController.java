package lab.bis;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/review")
class CaseReviewController {
    private final CaseReviewService cases;

    CaseReviewController(CaseReviewService cases) {
        this.cases = cases;
    }

    @GetMapping("/worklist")
    List<CaseReviewService.Summary> worklist(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @RequestParam(defaultValue = "REFERENCE_ID") CaseReviewService.Lookup by,
        @RequestParam(defaultValue = "") @Size(max = 80) String query) {
        return cases.worklist(user, by, query);
    }

    @GetMapping("/status")
    List<CaseReviewService.Summary> status(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @RequestParam @NotBlank @Size(max = 40) String scheme,
        @RequestParam CaseReviewService.Lookup by, @RequestParam @Size(max = 80) String query) {
        return cases.status(user, scheme, by, query);
    }

    @GetMapping("/cases/{reference}")
    CaseReviewService.Review detail(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                   @PathVariable UUID reference) {
        return cases.detail(user, reference.toString());
    }

    @GetMapping("/cases/{reference}/evidence")
    ResponseEntity<byte[]> evidence(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @PathVariable UUID reference) {
        var change = cases.detail(user, reference.toString()).details().familyChange();
        if (change == null || change.documentDigest() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Supporting document unavailable.");
        }
        return FamilyEvidence.download();
    }

    @PostMapping("/cases/{reference}/decision")
    CaseReviewService.Review decide(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @PathVariable UUID reference, @Valid @RequestBody DecisionInput input) {
        return cases.decide(user, reference.toString(), input.decision(), input.remarks());
    }

    record DecisionInput(@NotNull CaseReviewService.Decision decision, @AssertTrue boolean comparedRecords,
                         @AssertTrue boolean checkedVerification, @NotBlank @Size(max = 500) String remarks) {}
}
