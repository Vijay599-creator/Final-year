-- Run as the database owner on a disposable Supabase environment.
DO $test$
DECLARE actor uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); good uuid:=gen_random_uuid(); locked uuid:=gen_random_uuid(); expired uuid:=gen_random_uuid(); revoked uuid:=gen_random_uuid(); lane text:=gen_random_uuid()::text; test_proof text:=repeat('f',64); idx integer;
BEGIN
 BEGIN
 INSERT INTO auth.users(id,email) VALUES(actor,actor||'@securetrust-test.invalid'),(outsider,outsider||'@securetrust-test.invalid');
 IF has_any_column_privilege('anon','public.st_beneficiaries','SELECT') OR has_function_privilege('anon','public.st_track_grievance(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Private records exposed'; END IF;
 IF EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('st_mobile_otp_take','st_card_download') AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Server-only execution exposed'; END IF;
 IF has_column_privilege('authenticated','public.st_claims','amount_approved','INSERT,UPDATE') OR has_column_privilege('authenticated','public.st_claims','status','INSERT') OR has_column_privilege('authenticated','public.st_grievances','resolution','INSERT,UPDATE') OR has_column_privilege('authenticated','public.st_grievances','status','INSERT') OR has_column_privilege('authenticated','public.st_referrals','created_by','INSERT,UPDATE') OR has_column_privilege('authenticated','public.st_referrals','status','INSERT') OR has_table_privilege('authenticated','public.st_abha_links','INSERT') OR has_table_privilege('authenticated','public.st_abha_links','UPDATE') THEN RAISE EXCEPTION 'Reserved writes exposed'; END IF;
 IF NOT has_column_privilege('authenticated','public.st_claims','beneficiary_id','INSERT') OR NOT has_column_privilege('authenticated','public.st_grievances','subject','INSERT') OR NOT has_column_privilege('authenticated','public.st_referrals','reason','INSERT') OR NOT has_column_privilege('authenticated','public.st_referrals','status','UPDATE') THEN RAISE EXCEPTION 'Required workflow grants missing'; END IF;
 INSERT INTO public.st_mobile_otps(mobile,code_hash) VALUES('919000000000',test_proof);
 IF public.st_mobile_otp_take('919000000000',NULL,'sign_in') IS NOT NULL OR public.st_mobile_otp_take('919000000000','invalid','sign_in') IS NOT NULL OR EXISTS(SELECT FROM public.st_mobile_otps WHERE mobile='919000000000' AND (attempts<>0 OR consumed_at IS NOT NULL)) THEN RAISE EXCEPTION 'Malformed proof mutated state'; END IF;
 INSERT INTO public.st_security_challenges(id,kind,owner_id,challenge,expires_at) VALUES(t,'register',actor,'test-live',now()+interval '1 min'),(e,'authenticate',NULL,'test-expired',now()-interval '1 min');
 INSERT INTO public.st_recovery_kits(id,owner_id,proof,threshold,share_count) VALUES(good,actor,test_proof,2,3);
 INSERT INTO public.st_face_trials(owner_id,consent_version,outcome) VALUES(actor,'no-upload-v1','synthetic_fail');
 BEGIN INSERT INTO public.st_face_trials(owner_id,consent_version,outcome) VALUES(actor,'absent','synthetic_pass'); RAISE EXCEPTION 'Consent constraint not enforced'; EXCEPTION WHEN check_violation THEN NULL; END;
 SET LOCAL ROLE authenticated;
 PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
 IF EXISTS(SELECT 1 FROM public.st_face_trials WHERE owner_id=actor) THEN RAISE EXCEPTION 'Face history isolation failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 IF NOT EXISTS(SELECT 1 FROM public.st_face_trials WHERE owner_id=actor AND outcome='synthetic_fail') THEN RAISE EXCEPTION 'Owner cannot read trial'; END IF;
 BEGIN PERFORM public.st_security_take(t,'register',actor); RAISE EXCEPTION 'Public challenge mutation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.st_recover(good,test_proof); RAISE EXCEPTION 'Public recovery mutation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.st_recovery_kits; RAISE EXCEPTION 'Recovery proofs public'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RESET ROLE;
 SET LOCAL ROLE service_role;
 IF public.st_security_take(t,'register',outsider) IS NOT NULL OR public.st_security_take(t,'authenticate',actor) IS NOT NULL OR public.st_security_take(e,'authenticate') IS NOT NULL THEN RAISE EXCEPTION 'Invalid challenge accepted'; END IF;
 IF public.st_security_take(t,'register',actor) IS DISTINCT FROM 'test-live' OR public.st_security_take(t,'register',actor) IS NOT NULL THEN RAISE EXCEPTION 'Challenge single-use check failed'; END IF;
 IF NOT public.st_security_limit(lane,2,60) OR NOT public.st_security_limit(lane,2,60) OR public.st_security_limit(lane,2,60) THEN RAISE EXCEPTION 'Fixed-window throttling did not work'; END IF;
 IF public.st_recover(good,repeat('0',64)) IS NOT NULL OR public.st_recover(good,test_proof) IS DISTINCT FROM actor OR public.st_recover(good,test_proof) IS NOT NULL THEN RAISE EXCEPTION 'Proof or single use check failed'; END IF;
 UPDATE public.st_recovery_kits SET id=locked,attempts=0,consumed_at=NULL WHERE owner_id=actor;
 FOR idx IN 1..5 LOOP IF public.st_recover(locked,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Empty proof accepted'; END IF; END LOOP;
 IF public.st_recover(locked,test_proof) IS NOT NULL THEN RAISE EXCEPTION 'Attempt cap failed'; END IF;
 UPDATE public.st_recovery_kits SET id=expired,attempts=0,expires_at=now()-interval '1 day' WHERE owner_id=actor;
 IF public.st_recover(expired,test_proof) IS NOT NULL THEN RAISE EXCEPTION 'Expired kit accepted'; END IF;
 UPDATE public.st_recovery_kits SET id=revoked,expires_at=now()+interval '1 day',revoked_at=now() WHERE owner_id=actor;
 IF public.st_recover(revoked,test_proof) IS NOT NULL THEN RAISE EXCEPTION 'Revoked kit accepted'; END IF;
 RESET ROLE;
 IF NOT EXISTS(SELECT 1 FROM public.st_ledger WHERE event->>'actor'=actor::text AND event->>'action'='recovery_consumed') THEN RAISE EXCEPTION 'Missing recovery audit'; END IF;
 RAISE EXCEPTION 'Rollback fixture' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;
