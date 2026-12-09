package lab.bis;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class RoleSwitchController {
    private final RoleAssignments roles;
    private final PortalSession sessions;

    RoleSwitchController(RoleAssignments roles, PortalSession sessions) {
        this.roles = roles;
        this.sessions = sessions;
    }

    @PostMapping("/api/session/role")
    ResponseEntity<Void> switchRole(@AuthenticationPrincipal AuthenticationController.SessionUser current,
        @Valid @RequestBody Selection choice, HttpServletRequest request, HttpServletResponse response) {
        HttpSession previous = request.getSession(false);
        if (previous == null) throw expired();
        synchronized (previous) {
            verifyCurrent(previous, current);
            roles.authorizeSwitch(current, choice.role());
            // Workflows store their short-lived proofs in the session. A fresh session clears every prior proof.
            previous.invalidate();
            sessions.authenticate(request, response,
                new AuthenticationController.SessionUser(current.accountId(), current.name(), choice.role(), current.secureSession()));
        }
        return ResponseEntity.noContent().build();
    }

    private static void verifyCurrent(HttpSession session, AuthenticationController.SessionUser expected) {
        Object stored;
        try {
            stored = session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
        } catch (IllegalStateException alreadyInvalidated) {
            throw expired();
        }
        if (!(stored instanceof SecurityContext context) || context.getAuthentication() == null
            || !expected.equals(context.getAuthentication().getPrincipal())) {
            throw expired();
        }
    }

    private static ResponseStatusException expired() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Your staff session changed. Sign in again.");
    }

    record Selection(@NotNull Account.Role role) {}
}
