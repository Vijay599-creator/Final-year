package lab.bis;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class FamilyController {
    private final JdbcClient database;
    private final FamilyAccess access;

    FamilyController(JdbcClient database, FamilyAccess access) {
        this.database = database;
        this.access = access;
    }

    @GetMapping("/api/beneficiary/families")
    List<FamilyView> search(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                            @RequestParam String scheme, @RequestParam String state,
                            @RequestParam String subScheme, @RequestParam String district,
                            @RequestParam Criterion criterion, @RequestParam String query) {
        return search(user.accountId(), access.predicate(user),
            scheme, state, subScheme, district, criterion, query);
    }

    @GetMapping("/api/operator/families")
    List<FamilyView> searchOperator(@AuthenticationPrincipal AuthenticationController.SessionUser user,
                                    @RequestParam String scheme, @RequestParam String state,
                                    @RequestParam String subScheme, @RequestParam String district,
                                    @RequestParam Criterion criterion, @RequestParam String query) {
        return search(user.accountId(), access.predicate(user), scheme, state, subScheme, district, criterion, query);
    }

    private List<FamilyView> search(long accountId, String scope, String scheme, String state,
                                    String subScheme, String district, Criterion criterion, String query) {
        String term = query.strip();
        if (term.isBlank() || term.length() > 80) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid demo search value.");
        }

        String predicate = switch (criterion) {
            case FAMILY_ID -> "f.family_ref = :query";
            case RURAL -> "f.location_type = 'Rural' AND f.locality = :query";
            case URBAN -> "f.location_type = 'Urban' AND f.locality = :query";
            case IDENTITY -> """
                EXISTS (SELECT 1 FROM family_members m WHERE m.family_id = f.id
                AND (m.identity_ref = :query OR m.linked_identity_ref = :query))
                """;
            case STATE_ID -> memberPredicate("state_ref");
            case NAME -> memberPredicate("display_name");
        };
        List<FamilyRow> found = database.sql("""
            SELECT f.id, f.family_ref, f.locality
              FROM families f
             WHERE
            """ + scope + """
               AND f.scheme = :scheme
               AND f.state_name = :state AND f.sub_scheme = :subScheme
               AND f.district = :district AND
            """ + predicate + " ORDER BY f.id LIMIT 40")
            .param("account", accountId)
            .param("scheme", scheme).param("state", state).param("subScheme", subScheme)
            .param("district", district).param("query", term)
            .query((row, index) -> new FamilyRow(
                row.getLong("id"), row.getString("family_ref"), row.getString("locality")
            )).list();
        return found.stream()
            .map(family -> new FamilyView(family.id(), family.reference(), family.locality(), members(family.id())))
            .toList();
    }

    private static String memberPredicate(String column) {
        return "EXISTS (SELECT 1 FROM family_members m WHERE m.family_id = f.id AND m." + column + " = :query)";
    }

    private List<Member> members(long familyId) {
        return database.sql("""
            SELECT m.id, m.display_name, m.relationship, m.verification_status, m.linked_identity_ref,
                   CASE WHEN c.status = 'ACTIVE' THEN c.reference END AS card_ref, c.status AS card_status
              FROM family_members m
              LEFT JOIN cards c ON c.member_id = m.id
             WHERE family_id = :family
             ORDER BY id
            """).param("family", familyId)
            .query((row, index) -> new Member(
                row.getLong("id"), row.getString("display_name"), row.getString("relationship"),
                row.getString("verification_status"), row.getString("linked_identity_ref"),
                row.getString("card_ref") != null, row.getString("card_ref"), row.getString("card_status")
            )).list();
    }

    enum Criterion { FAMILY_ID, IDENTITY, NAME, STATE_ID, RURAL, URBAN }
    private record FamilyRow(long id, String reference, String locality) {}
    record FamilyView(long id, String reference, String locality, List<Member> members) {}
    record Member(long id, String name, String relationship, String verificationStatus,
                  String linkedIdentityReference, boolean activeCard, String cardReference, String cardStatus) {}
}
