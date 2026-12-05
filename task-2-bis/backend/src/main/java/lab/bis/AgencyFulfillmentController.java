package lab.bis;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/agency")
class AgencyFulfillmentController {
    private final CardFulfillmentService fulfillment;

    AgencyFulfillmentController(CardFulfillmentService fulfillment) {
        this.fulfillment = fulfillment;
    }

    @GetMapping("/workspace")
    CardFulfillmentService.Queue workspace(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @RequestParam(defaultValue = "") @Size(max = 48) String district,
        @RequestParam(defaultValue = "") @Size(max = 32) String familyReference) {
        return fulfillment.workspace(user, district, familyReference);
    }

    @PostMapping("/printing-batches")
    ResponseEntity<Reference> queue(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @Valid @RequestBody PrintSelection selection) {
        return ResponseEntity.status(HttpStatus.CREATED).body(new Reference(fulfillment.queueForPrint(user, selection.cards())));
    }

    @GetMapping("/printing-batches/{reference}/export")
    ResponseEntity<byte[]> export(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                  @PathVariable UUID reference) {
        String csv = fulfillment.exportBatch(user, reference.toString());
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                .filename("demo-print-" + reference + ".csv").build().toString())
            .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @PostMapping("/printing-batches/{reference}/printed")
    ResponseEntity<Void> print(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                @PathVariable UUID reference, @Valid @RequestBody PrintDate input) {
        fulfillment.markPrinted(user, reference.toString(), input.printedOn());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/handover-batches")
    ResponseEntity<Reference> handover(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                        @Valid @RequestBody Handover input) {
        String reference = fulfillment.handover(user, input.cards(), input.agentReference(), input.handedOverOn());
        return ResponseEntity.status(HttpStatus.CREATED).body(new Reference(reference));
    }

    record PrintSelection(@NotEmpty @Size(max = 50) List<@NotNull UUID> cards) {}
    record PrintDate(@NotNull LocalDate printedOn) {}
    record Handover(@NotEmpty @Size(max = 50) List<@NotNull UUID> cards,
                    @NotNull @Pattern(regexp = "DEMO-AGENT-[0-9]{2}") String agentReference,
                    @NotNull LocalDate handedOverOn) {}
    record Reference(String reference) {}
}
