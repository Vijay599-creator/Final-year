package lab.bis;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SharedDemoCardController {
    private final BeneficiaryEkycService ekyc;

    SharedDemoCardController(BeneficiaryEkycService ekyc) {
        this.ekyc = ekyc;
    }

    @GetMapping("/api/shared-card")
    ResponseEntity<BeneficiaryEkycService.SharedCard> read(
        @RequestHeader(value = "X-Demo-Card-Share", required = false) String token
    ) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ekyc.sharedCard(token));
    }
}
