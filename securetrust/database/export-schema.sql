-- Catalog-only export. This query does not modify its source database.
-- Feed the unaligned, tuples-only query result to the external migration system.
SET search_path = pg_catalog;
DO $$ BEGIN
 IF has_any_column_privilege('anon','public.st_beneficiaries','SELECT') THEN
   RAISE EXCEPTION 'Release blocked: anonymous beneficiary access';
 END IF;
END $$;
WITH tables AS (
 SELECT c.oid, c.relname, c.relacl, c.relowner, c.relrowsecurity, c.relforcerowsecurity
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'st\_%'
), funcs AS (
 SELECT p.oid,p.proname,p.proacl,p.proowner,format('public.%I(%s)',p.proname,oidvectortypes(p.proargtypes)) AS name
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.prokind='f' AND p.proname LIKE 'st\_%'
), statements AS (
 SELECT 0 AS phase,'000' AS key,'BEGIN;' AS ddl
 UNION ALL SELECT 1,'001','SET LOCAL check_function_bodies = off;'
 UNION ALL SELECT 1,'002','CREATE SCHEMA IF NOT EXISTS extensions;'
 UNION ALL SELECT 1,'003','CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;'
 UNION ALL
 SELECT 10,t.relname,format('CREATE TABLE public.%I (%s);',t.relname,string_agg(format('%I %s%s%s',a.attname,format_type(a.atttypid,a.atttypmod),CASE WHEN a.atthasdef THEN ' DEFAULT '||pg_get_expr(d.adbin,d.adrelid) ELSE '' END,CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END),', ' ORDER BY a.attnum))
 FROM tables t JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum GROUP BY t.relname
 UNION ALL
 SELECT CASE WHEN c.contype='f' THEN 21 ELSE 20 END,t.relname||'.'||c.conname,format('ALTER TABLE public.%I ADD CONSTRAINT %I %s;',t.relname,c.conname,pg_get_constraintdef(c.oid))
 FROM tables t JOIN pg_constraint c ON c.conrelid=t.oid
 UNION ALL
 SELECT 22,i.indexrelid::regclass::text,pg_get_indexdef(i.indexrelid)||';' FROM tables t JOIN pg_index i ON i.indrelid=t.oid WHERE NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conindid=i.indexrelid)
 UNION ALL
 SELECT 30,f.name,pg_get_functiondef(f.oid)||';' FROM funcs f
 UNION ALL
 SELECT 35,t.relname,format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;',t.relname) FROM tables t WHERE t.relrowsecurity
 UNION ALL
 SELECT 36,t.relname,format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;',t.relname) FROM tables t WHERE t.relforcerowsecurity
 UNION ALL
 SELECT 40,t.relname,format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role;',t.relname) FROM tables t
 UNION ALL
 SELECT 41,f.name,format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role;',f.name) FROM funcs f
 UNION ALL
 SELECT 42,t.relname||r.rolname||a.privilege_type,format('GRANT %s ON TABLE public.%I TO %I;',a.privilege_type,t.relname,r.rolname)
 FROM tables t CROSS JOIN LATERAL aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) a JOIN pg_roles r ON r.oid=a.grantee WHERE r.rolname IN ('anon','authenticated','service_role')
 UNION ALL
 SELECT 43,f.name||r.rolname,format('GRANT EXECUTE ON FUNCTION %s TO %I;',f.name,r.rolname)
 FROM funcs f CROSS JOIN LATERAL aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a JOIN pg_roles r ON r.oid=a.grantee WHERE r.rolname IN ('anon','authenticated','service_role') AND a.privilege_type='EXECUTE'
 UNION ALL
 SELECT 44,t.relname||col.attname||r.rolname||a.privilege_type,
 format('GRANT %s (%I) ON TABLE public.%I TO %I;',a.privilege_type,col.attname,t.relname,r.rolname)
 FROM tables t JOIN pg_attribute col ON col.attrelid=t.oid
 CROSS JOIN LATERAL aclexplode(col.attacl) a JOIN pg_roles r ON r.oid=a.grantee
 WHERE col.attnum>0 AND NOT col.attisdropped AND r.rolname IN ('authenticated','service_role')
 UNION ALL
 SELECT 45,p.polname,format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s%s%s;',p.polname,t.relname,CASE WHEN p.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END,CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' ELSE 'ALL' END,(SELECT string_agg(CASE WHEN oid=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(oid)) END,', ' ORDER BY oid) FROM unnest(p.polroles) AS role_list(oid)),coalesce(' USING ('||pg_get_expr(p.polqual,p.polrelid)||')',''),coalesce(' WITH CHECK ('||pg_get_expr(p.polwithcheck,p.polrelid)||')',''))
 FROM tables t JOIN pg_policy p ON p.polrelid=t.oid
 UNION ALL
 SELECT 50,tr.tgname,pg_get_triggerdef(tr.oid)||';' FROM pg_trigger tr JOIN funcs f ON f.oid=tr.tgfoid WHERE NOT tr.tgisinternal AND (tr.tgrelid='auth.users'::regclass OR tr.tgrelid IN (SELECT oid FROM tables))
 UNION ALL SELECT 55,'key','INSERT INTO public.st_signing(singleton,secret) VALUES (true,extensions.gen_random_bytes(32));'
 UNION ALL SELECT 55,'profiles','INSERT INTO public.st_profiles(id) SELECT id FROM auth.users ON CONFLICT DO NOTHING;'
 UNION ALL SELECT 60,'commit','COMMIT;'
)
SELECT ddl FROM statements ORDER BY phase,key;
