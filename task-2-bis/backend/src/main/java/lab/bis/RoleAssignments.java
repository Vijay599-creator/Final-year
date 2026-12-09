package lab.bis;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class RoleAssignments {
    private final JdbcClient database;

    RoleAssignments(JdbcClient database) {
        this.database = database;
    }

    boolean includes(long accountId, Account.Role role) {
        return database.sql("SELECT role FROM account_role_assignments WHERE account_id = :account AND role = :role")
            .param("account", accountId).param("role", role.name()).query(String.class).optional().isPresent();
    }

    List<Account.Role> assigned(long accountId) {
        return assigned(accountId, false);
    }

    @Transactional
    public void authorizeSwitch(AuthenticationController.SessionUser current, Account.Role target) {
        List<Account.Role> assigned = assigned(current.accountId(), true);
        if (!assigned.contains(current.role())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Your active role changed. Sign in again.");
        }
        if (target == Account.Role.BENEFICIARY || !assigned.contains(target)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Choose an assigned staff role.");
        }
        if (current.role() == target) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Choose a different assigned role.");
        }
        database.sql("""
            INSERT INTO role_switch_events (account_id, previous_role, next_role)
            VALUES (:account, :previous, :next)
            """).param("account", current.accountId()).param("previous", current.role().name())
            .param("next", target.name()).update();
    }

    private List<Account.Role> assigned(long accountId, boolean lock) {
        return database.sql("SELECT role FROM account_role_assignments WHERE account_id = :account ORDER BY role"
                + (lock ? " FOR SHARE" : ""))
            .param("account", accountId).query((row, index) -> Account.Role.valueOf(row.getString("role"))).list();
    }
}
