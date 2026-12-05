package lab.bis;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;

@Configuration
class SecurityConfig {
    @Bean
    SecurityContextRepository contextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http, SecurityContextRepository repository, RoleAssignments roles,
                                 SecureTrustSessions secureTrust) throws Exception {
        return http
            .authorizeHttpRequests(rules -> rules
                .requestMatchers(HttpMethod.GET, "/api/session", "/api/shared-card").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/challenges", "/api/auth/verify", "/api/auth/csc/continue").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/securetrust").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/session/role").hasAnyRole("OPERATOR", "CSC", "ISA", "SHA", "AGENCY")
                .requestMatchers(HttpMethod.GET, "/api/beneficiary/families").hasRole("BENEFICIARY")
                .requestMatchers("/api/operator/**").hasAnyRole("OPERATOR", "CSC")
                .requestMatchers("/api/agency/**").hasRole("AGENCY")
                .requestMatchers("/api/ekyc/**").hasAnyRole("BENEFICIARY", "OPERATOR", "CSC")
                .requestMatchers("/api/review/**").hasAnyRole("ISA", "SHA")
                .requestMatchers("/api/sha/**").hasRole("SHA")
                .anyRequest().denyAll())
            .securityContext(context -> context.securityContextRepository(repository))
            .addFilterAfter(new AssignedRoleFilter(roles, secureTrust), SecurityContextHolderFilter.class)
            .requestCache(cache -> cache.disable())
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((req, res, ex) -> res.setStatus(401))
                .accessDeniedHandler((req, res, ex) -> res.setStatus(403)))
            .logout(logout -> logout.logoutUrl("/api/auth/logout")
                .deleteCookies("BIS_SESSION")
                .logoutSuccessHandler((req, res, auth) -> res.setStatus(204)))
            .build();
    }
}
