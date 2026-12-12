package lab.bis;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class AuthenticationController {
    private static final String CHALLENGE = AuthenticationController.class.getName() + ".challenge";
    private static final String WINDOW = AuthenticationController.class.getName() + ".window";
    private final AccountRepository accounts;
    private final PasswordEncoder passwords;
    private final PortalSession sessions;
    private final RoleAssignments roles;
    private final JdbcClient database;
    private final SecureTrustSessions secureTrust;

    AuthenticationController(AccountRepository accounts, PasswordEncoder passwords,
                             PortalSession sessions, RoleAssignments roles, JdbcClient database, SecureTrustSessions secureTrust) {
        this.accounts = accounts;
        this.passwords = passwords;
        this.sessions = sessions;
        this.roles = roles;
        this.database = database;
        this.secureTrust = secureTrust;
    }

    @PostMapping("/api/auth/securetrust")
    ResponseEntity<Void> exchange(HttpServletRequest request, HttpServletResponse response) {
        secureTrust.exchange(request, response);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/session")
    SessionInfo session(CsrfToken token, Authentication authentication) {
        SessionUser user = authentication != null && authentication.getPrincipal() instanceof SessionUser active
            ? active : null;
        return new SessionInfo(token.getToken(), user, user == null ? List.of() : roles.assigned(user.accountId()));
    }

    @PostMapping("/api/auth/challenges")
    ChallengeView create(@Valid @RequestBody ChallengeInput input, HttpSession session) {
        synchronized (session) {
            Instant now = Instant.now();
            Window window = (Window) session.getAttribute(WINDOW);
            if (window == null || now.isAfter(window.expiresAt())) {
                window = new Window(0, now.plusSeconds(60));
            }
            if (window.count() >= 10) {
                throw problem(HttpStatus.TOO_MANY_REQUESTS, "Too many verification requests. Try again in a minute.");
            }
            session.setAttribute(WINDOW, new Window(window.count() + 1, window.expiresAt()));

            String identifier = input.identifier().trim().toLowerCase(Locale.ROOT);
            Account account = accounts.findByUsernameOrMobile(identifier, identifier).orElse(null);
            if (account != null) requireDemoAccount(account);
            List<Method> methods = signInMethods(input.portal(), identifier, account);
            Method method = input.method() == null ? methods.getFirst() : input.method();
            if (!methods.contains(method)) {
                throw problem(HttpStatus.BAD_REQUEST, "This authentication method is unavailable for the account.");
            }
            return issue(session, account, method, methods);
        }
    }

    @PostMapping("/api/auth/csc/continue")
    ChallengeView continueCsc(@Valid @RequestBody Verification input, HttpSession session) {
        synchronized (session) {
            Challenge challenge = currentChallenge(input, session);
            if (challenge.method() != Method.CSC_PASSWORD) {
                throw problem(HttpStatus.BAD_REQUEST, "Start CSC sign-in with your demo username.");
            }
            Account account = checkAnswer(input, challenge);
            return issue(session, account, Method.CSC_OTP, List.of(Method.CSC_OTP));
        }
    }

    @PostMapping("/api/auth/verify")
    SessionInfo verify(@Valid @RequestBody Verification input, HttpServletRequest request,
                       HttpServletResponse response, HttpSession session) {
        synchronized (session) {
            Challenge challenge = currentChallenge(input, session);
            if (challenge.method() == Method.CSC_PASSWORD) {
                throw problem(HttpStatus.BAD_REQUEST, "Complete both steps of CSC sign-in.");
            }
            Account account = checkAnswer(input, challenge);
            List<Account.Role> assigned = roles.assigned(account.id());
            if (!assigned.contains(account.role())) {
                throw problem(HttpStatus.FORBIDDEN, "The sign-in role is unavailable for this account.");
            }
            database.sql("INSERT INTO authentication_events (account_id, method) VALUES (:id, :method)")
                .param("id", account.id()).param("method", challenge.method().name()).update();
            session.removeAttribute(CHALLENGE);
            request.changeSessionId();
            SessionUser user = new SessionUser(account.id(), account.displayName(), account.role());
            sessions.authenticate(request, response, user);
            return new SessionInfo(null, user, assigned);
        }
    }

    private static List<Method> signInMethods(Portal portal, String identifier, Account account) {
        if (account != null) {
            Account.Role role = account.role();
            if (portal == Portal.BENEFICIARY && role == Account.Role.BENEFICIARY && identifier.matches("[6-9][0-9]{9}")) {
                return List.of(Method.MOBILE_OTP);
            }
            if (portal == Portal.CSC && role == Account.Role.CSC) {
                return List.of(Method.CSC_PASSWORD);
            }
            if (portal == Portal.OPERATOR && role != Account.Role.CSC && role != Account.Role.BENEFICIARY) {
                return List.of(Method.PASSWORD, Method.MOBILE_OTP, Method.IDENTITY_OTP);
            }
        }
        throw problem(HttpStatus.BAD_REQUEST, "Choose a demo account for this sign-in portal.");
    }

    private static ChallengeView issue(HttpSession session, Account account, Method method, List<Method> methods) {
        DemoProof proof = new DemoProof(!method.usesPassword(), true);
        session.setAttribute(CHALLENGE, new Challenge(account.id(), method, proof));
        return new ChallengeView(proof.id, methods, method, proof.captcha, proof.code, proof.expiresAt);
    }

    private static Challenge currentChallenge(Verification input, HttpSession session) {
        Challenge challenge = (Challenge) session.getAttribute(CHALLENGE);
        if (challenge == null || !challenge.proof().id.equals(input.challengeId())) {
            throw problem(HttpStatus.BAD_REQUEST, "Start a new verification challenge.");
        }
        challenge.proof().requireCurrent();
        return challenge;
    }

    private Account checkAnswer(Verification input, Challenge challenge) {
        Account account = accounts.findById(challenge.accountId()).orElseThrow();
        requireDemoAccount(account);
        boolean authenticated = challenge.method().usesPassword()
            ? passwords.matches(input.answer(), account.passwordHash()) : challenge.proof().code.equals(input.answer());
        try {
            challenge.proof().check(authenticated, input.captcha());
        } catch (ResponseStatusException rejected) {
            WorkflowEvents.signal(database, account.id(), "SIGN_IN_REJECTED");
            throw rejected;
        }
        return account;
    }

    private void requireDemoAccount(Account account) {
        if (secureTrust.requiresLinkedSignIn(account.id())) {
            throw problem(HttpStatus.FORBIDDEN, "Use the linked account sign-in for this workflow account.");
        }
    }

    private static ResponseStatusException problem(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }

    enum Portal { BENEFICIARY, OPERATOR, CSC }
    enum Method {
        PASSWORD, MOBILE_OTP, IDENTITY_OTP, CSC_PASSWORD, CSC_OTP;

        boolean usesPassword() { return this == PASSWORD || this == CSC_PASSWORD; }
    }
    record ChallengeInput(@NotNull Portal portal, @NotBlank @Size(max = 48) String identifier, Method method) {}
    record Verification(@NotNull UUID challengeId, @NotBlank @Size(max = 72) String answer,
                        @NotBlank @Pattern(regexp = "[A-Za-z0-9]{5}") String captcha) {}
    record ChallengeView(UUID challengeId, List<Method> methods, Method method, String captcha,
                         String demoCode, Instant expiresAt) {}
    record SessionUser(long accountId, String name, Account.Role role, @JsonIgnore UUID secureSession) {
        SessionUser(long accountId, String name, Account.Role role) { this(accountId, name, role, null); }
        @JsonProperty @JsonInclude(JsonInclude.Include.NON_DEFAULT)
        boolean secureTrust() { return secureSession != null; }
    }
    record SessionInfo(String csrfToken, SessionUser user, List<Account.Role> assignedRoles) {}
    private record Window(int count, Instant expiresAt) {}

    private record Challenge(long accountId, Method method, DemoProof proof) {}
}
