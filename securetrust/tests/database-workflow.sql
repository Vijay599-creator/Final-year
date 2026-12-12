-- Run only on an isolated synthetic staging project as the database owner.
-- Success deliberately rolls back all fixtures, including the simulated tamper.
DO $test$
DECLARE a uuid[]:=ARRAY[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()]; r text[]:=ARRAY['beneficiary','beneficiary','hospital','csc','agency','isa','sha','admin','auditor']; k int; household uuid; card uuid; token text; expired text; unknown_token text; result jsonb;
BEGIN
 BEGIN
  FOR k IN 1..9 LOOP
   INSERT INTO auth.users(id,email) VALUES(a[k],a[k]||'@securetrust-fixture.invalid');
   UPDATE public.st_profiles SET role=r[k], mobile='91900000000'||k WHERE id=a[k];
   IF k>2 THEN
    INSERT INTO auth.sessions(id,user_id) VALUES(a[k],a[k]);
    INSERT INTO public.st_staff_sessions(session_id,actor,version) SELECT id,id,access_version FROM public.st_profiles WHERE id=a[k];
   END IF;
  END LOOP;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub',a[8]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',gen_random_uuid())::text,true);
  IF public.st_role() IS NOT NULL THEN RAISE EXCEPTION 'Unverified staff session authorized'; END IF;
  PERFORM set_config('request.jwt.claim.sub',a[1]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[1])::text,true);
  household:=public.st_act('sample');
  IF household<>public.st_act('sample') OR (SELECT count(*) FROM public.st_members WHERE beneficiary_id=household)<>2 THEN RAISE EXCEPTION 'fixture not persisted or sample not idempotent'; END IF;
  BEGIN PERFORM public.st_act('role',a[1],'admin'); RAISE EXCEPTION 'role elevation unexpectedly worked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.st_act('submit',household);
  PERFORM public.st_act('support',NULL,'Synthetic support fixture');
  PERFORM set_config('request.jwt.claim.sub',a[2]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[2])::text,true);
  IF EXISTS(SELECT FROM public.st_beneficiaries WHERE id=household) OR EXISTS(SELECT FROM public.st_support WHERE owner_id=a[1]) THEN RAISE EXCEPTION 'cross-account read'; END IF;
  BEGIN PERFORM public.st_act('submit',household); RAISE EXCEPTION 'cross-account mutation unexpectedly worked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub',a[8]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[8])::text,true);
  FOR k IN 3..7 LOOP PERFORM public.st_act('assign',household,a[k]::text); END LOOP;
  FOR k IN 3..5 LOOP
   PERFORM set_config('request.jwt.claim.sub',a[k]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[k])::text,true);
   IF NOT EXISTS(SELECT FROM public.st_beneficiaries WHERE id=household) THEN RAISE EXCEPTION 'missing operator access'; END IF;
   BEGIN PERFORM public.st_act('approve',household); RAISE EXCEPTION 'operator approval unexpectedly worked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub',a[7]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[7])::text,true);
  BEGIN PERFORM public.st_act('approve',household); RAISE EXCEPTION 'SHA bypass unexpectedly worked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub',a[6]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[6])::text,true);
  PERFORM public.st_act('approve',household);
  PERFORM set_config('request.jwt.claim.sub',a[7]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[7])::text,true);
  PERFORM public.st_act('approve',household);
  PERFORM set_config('request.jwt.claim.sub',a[1]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[1])::text,true);
  PERFORM public.st_act('issue',household);
  SELECT id INTO STRICT card FROM public.st_cards WHERE beneficiary_id=household;
  token:=public.st_card_token(card);
  PERFORM set_config('request.jwt.claim.sub',a[2]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[2])::text,true);
  BEGIN PERFORM public.st_card_token(card); RAISE EXCEPTION 'foreign token signing unexpectedly worked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claim.sub','',true);
  IF public.st_verify_card(token)<>'valid_test' OR public.st_verify_card(left(token,-1)||CASE WHEN right(token,1)='1' THEN '0' ELSE '1' END)<>'invalid' THEN RAISE EXCEPTION 'QR signature validation failed'; END IF;
  BEGIN PERFORM 1 FROM public.st_beneficiaries; RAISE EXCEPTION 'anonymous read unexpectedly worked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  UPDATE public.st_cards SET expires_at=now()-interval '1 day' WHERE id=card RETURNING 'st1.'||id||'.'||floor(extract(epoch FROM expires_at))::bigint INTO expired;
  expired:=expired||'.'||public.st_sign(expired);
  unknown_token:='st1.'||gen_random_uuid()||'.'||floor(extract(epoch FROM now()))::bigint;
  unknown_token:=unknown_token||'.'||public.st_sign(unknown_token);
  IF public.st_verify_card(expired)<>'expired' OR public.st_verify_card(unknown_token)<>'unknown' THEN RAISE EXCEPTION 'QR status error'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub',a[8]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[8])::text,true);
  PERFORM public.st_act('revoke',household);
  IF public.st_verify_card(expired)<>'revoked' THEN RAISE EXCEPTION 'revocation failed'; END IF;
  PERFORM set_config('request.jwt.claim.sub',a[9]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[9])::text,true);
  result:=public.st_check_ledger();
  IF NOT (result->>'valid')::boolean OR (result->>'events')::integer<10 OR EXISTS(SELECT FROM public.st_beneficiaries WHERE id=household) THEN RAISE EXCEPTION 'auditor visibility or ledger integrity failed'; END IF;
  RESET ROLE;
  UPDATE public.st_ledger SET event=jsonb_set(event,'{action}','"corrupt-test"') WHERE position=(SELECT max(position) FROM public.st_ledger);
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub',a[9]::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('session_id',a[9])::text,true);
  IF (public.st_check_ledger()->>'valid')::boolean THEN RAISE EXCEPTION 'tampering was not detected'; END IF;
  RESET ROLE;
  UPDATE public.st_profiles SET active_role='auditor' WHERE id=a[9];
  UPDATE public.st_profiles SET role='beneficiary' WHERE id=a[9];
  IF public.st_role() IS DISTINCT FROM 'beneficiary' OR EXISTS(SELECT FROM public.st_staff_sessions WHERE actor=a[9]) THEN RAISE EXCEPTION 'Demotion retained staff privileges'; END IF;
  RAISE EXCEPTION 'Rollback fixture' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;
