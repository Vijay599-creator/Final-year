package lab.bis;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/sha/card-actions")
class CardDeactivationController {
    private final CardDeactivationService cards;

    CardDeactivationController(CardDeactivationService cards) {
        this.cards = cards;
    }

    @GetMapping
    List<CardDeactivationService.Card> search(@AuthenticationPrincipal AuthenticationController.SessionUser user,
        @RequestParam @NotBlank @Size(max = 40) String scheme, @RequestParam CardDeactivationService.Lookup by,
        @RequestParam @NotBlank @Size(max = 80) String query) {
        return cards.search(user, scheme, by, query);
    }

    @PostMapping("/deactivate")
    List<CardDeactivationService.Card> deactivate(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                                   @Valid @RequestBody Input input) {
        return cards.deactivate(user, input.cards(), input.reason(), input.remarks());
    }

    record Input(@NotEmpty @Size(max = 50) List<@NotNull UUID> cards, @NotNull CardDeactivationService.Reason reason,
                 @NotBlank @Size(max = 500) String remarks, @AssertTrue boolean confirmed) {}
}
