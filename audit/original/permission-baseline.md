# Pre-hardening database permission baseline

Captured during the 2026-12-13 audit using information_schema.role_table_grants and has_table_privilege. No table contents exported.

`authenticated` had SELECT, REFERENCES, TRIGGER and TRUNCATE on:
- public.st_card_shares
- public.st_document_access_events
- public.st_hospitals
- public.st_requests
- public.st_secure_documents

`authenticated` had SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER and TRUNCATE on public.st_abha_links.

The hardening operation revokes only REFERENCES, TRIGGER and TRUNCATE on these six tables from authenticated. Existing SELECT/INSERT/UPDATE/DELETE grants and all policies remain unchanged. No rows, constraints, or objects are deleted. service_role grants are unchanged.

A privileged database administrator could recover the previous ACL by regranting exactly these three privileges to authenticated on these six tables; doing so would reintroduce the finding and is not recommended. This is a recoverable permission snapshot, NOT a database backup or a tested restore procedure.

Source baseline: repository commit a80892aef66d6963f8c18a67cc696bf05f715bef supplied in the conversation. No application source was edited during this audit. Prior unsupported report is preserved verbatim in audit/original/AUDIT_REPORT.unsupported-original.md.

The preliminary chat estimate of 35 tables/seven over-granted tables was a manual counting error. Executed aggregate query established 34 public tables and the effective privilege query established six affected tables. Those measured values are authoritative.
