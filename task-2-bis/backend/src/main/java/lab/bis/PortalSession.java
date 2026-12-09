package lab.bis;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.stereotype.Component;

@Component
class PortalSession {
    private final SecurityContextRepository contexts;
    private final HttpSessionCsrfTokenRepository csrf = new HttpSessionCsrfTokenRepository();

    PortalSession(SecurityContextRepository contexts) {
        this.contexts = contexts;
    }

    void authenticate(HttpServletRequest request, HttpServletResponse response, AuthenticationController.SessionUser user) {
        var authority = new SimpleGrantedAuthority("ROLE_" + user.role().name());
        var authentication = UsernamePasswordAuthenticationToken.authenticated(user, null, List.of(authority));
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
        csrf.saveToken(csrf.generateToken(request), request, response);
    }
}
