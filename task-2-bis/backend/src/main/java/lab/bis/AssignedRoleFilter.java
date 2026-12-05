package lab.bis;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

final class AssignedRoleFilter extends OncePerRequestFilter {
    private final RoleAssignments roles;
    private final SecureTrustSessions secureTrust;

    AssignedRoleFilter(RoleAssignments roles, SecureTrustSessions secureTrust) {
        this.roles = roles;
        this.secureTrust = secureTrust;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
        throws ServletException, IOException {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthenticationController.SessionUser user
            && (!roles.includes(user.accountId(), user.role()) || !secureTrust.current(request, user))) {
            var session = request.getSession(false);
            if (session != null) {
                synchronized (session) {
                    try {
                        session.invalidate();
                    } catch (IllegalStateException alreadyInvalidated) {
                        // Another request already ended this session.
                    }
                }
            }
            SecurityContextHolder.clearContext();
        }
        chain.doFilter(request, response);
    }
}
