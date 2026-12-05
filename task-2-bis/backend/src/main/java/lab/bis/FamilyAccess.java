package lab.bis;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
class FamilyAccess {
    private final OperatorVerificationService verification;

    FamilyAccess(OperatorVerificationService verification) {
        this.verification = verification;
    }

    String predicate(AuthenticationController.SessionUser user) {
        return switch (user.role()) {
            case BENEFICIARY -> "f.beneficiary_account_id = :account";
            case OPERATOR, CSC -> {
                verification.requireVerified(user.accountId());
                yield """
                    EXISTS (SELECT 1 FROM operator_family_access a
                             WHERE a.family_id = f.id AND a.account_id = :account)
                    """;
            }
            default -> throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Family access is unavailable for this role.");
        };
    }
}
