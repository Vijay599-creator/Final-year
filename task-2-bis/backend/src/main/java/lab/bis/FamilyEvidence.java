package lab.bis;

import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

final class FamilyEvidence {
    private static final byte[] SAMPLE = load();

    private FamilyEvidence() {}

    static String validate(MultipartFile evidence) throws IOException {
        if (evidence.getSize() != SAMPLE.length || !MessageDigest.isEqual(evidence.getBytes(), SAMPLE)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Attach the provided synthetic supporting document.");
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(SAMPLE));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable.", error);
        }
    }

    static ResponseEntity<byte[]> download() {
        return ResponseEntity.ok()
            .header("Content-Type", "text/plain; charset=UTF-8")
            .header("Content-Disposition", "attachment; filename=\"family-evidence.txt\"")
            .header("X-Content-Type-Options", "nosniff")
            .body(SAMPLE.clone());
    }

    private static byte[] load() {
        try (InputStream stream = FamilyEvidence.class.getResourceAsStream("/demo/family-evidence.txt")) {
            if (stream == null) throw new IllegalStateException("Demo supporting document is missing.");
            return stream.readAllBytes();
        } catch (IOException error) {
            throw new IllegalStateException("Unable to load the demo supporting document.", error);
        }
    }
}
