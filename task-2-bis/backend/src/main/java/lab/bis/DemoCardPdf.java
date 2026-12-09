package lab.bis;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

final class DemoCardPdf {
    private DemoCardPdf() {}

    static byte[] render(String reference, String name, int birthYear, String family, Instant issuedAt) {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            document.getDocumentInformation().setTitle("BIS Workflow Lab demonstration card");
            PDPage page = new PDPage(new PDRectangle(430, 260));
            document.addPage(page);
            PDFont bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDFont regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            try (PDPageContentStream stream = new PDPageContentStream(document, page)) {
                stream.setNonStrokingColor(0.04f, 0.29f, 0.26f);
                stream.addRect(0, 173, 430, 87);
                stream.fill();
                stream.setNonStrokingColor(1f, 1f, 1f);
                line(stream, regular, 12, 224, "BIS WORKFLOW LAB");
                line(stream, bold, 25, 192, "DEMONSTRATION CARD");
                stream.setNonStrokingColor(0.07f, 0.15f, 0.20f);
                line(stream, bold, 19, 143, name);
                line(stream, regular, 12, 119, "Sample family " + family + "   |   Birth year " + birthYear);
                line(stream, regular, 10, 93, "Demo card reference " + reference);
                line(stream, regular, 10, 73, "Issued " + DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneOffset.UTC).format(issuedAt));
                line(stream, bold, 11, 31, "SYNTHETIC RECORD  /  NO HEALTH BENEFIT ENTITLEMENT");
            }
            document.save(bytes);
            return bytes.toByteArray();
        } catch (IOException error) {
            throw new UncheckedIOException("Unable to generate the demonstration card.", error);
        }
    }

    private static void line(PDPageContentStream stream, PDFont font, float size, float y, String text) throws IOException {
        stream.beginText();
        stream.setFont(font, size);
        stream.newLineAtOffset(25, y);
        stream.showText(text);
        stream.endText();
    }
}
