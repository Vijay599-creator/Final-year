package lab.bis;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class DemoProof {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Duration LIFETIME = Duration.ofMinutes(2);
    private static final int MAX_ATTEMPTS = 5;

    final UUID id = UUID.randomUUID();
    final Instant expiresAt = Instant.now().plus(LIFETIME);
    final String code;
    final String captcha;
    private int attempts;

    DemoProof(boolean withCode, boolean withCaptcha) {
        code = withCode ? String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000)) : null;
        captcha = withCaptcha ? String.format(Locale.ROOT, "%05d", RANDOM.nextInt(100_000)) : null;
    }

    void requireCurrent() {
        if (!expiresAt.isAfter(Instant.now()) || attempts >= MAX_ATTEMPTS) {
            throw new ResponseStatusException(HttpStatus.GONE, "Verification expired. Start a new challenge.");
        }
    }

    void check(boolean answerMatches, String captchaAnswer) {
        if (!answerMatches || (captcha != null && !captcha.equals(captchaAnswer))) {
            attempts++;
            String message = captcha == null ? "The demo OTP is incorrect." : "Authentication answer or CAPTCHA is incorrect.";
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, message);
        }
    }
}
