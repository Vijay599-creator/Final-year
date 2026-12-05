package lab.bis;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "accounts")
class Account {
    @Id
    private Long id;
    private String username;
    private String mobile;
    private String displayName;
    @Enumerated(EnumType.STRING)
    private Role role;
    private String passwordHash;

    protected Account() {}

    Long id() { return id; }
    String displayName() { return displayName; }
    Role role() { return role; }
    String passwordHash() { return passwordHash; }

    enum Role { BENEFICIARY, OPERATOR, CSC, ISA, SHA, AGENCY }
}
