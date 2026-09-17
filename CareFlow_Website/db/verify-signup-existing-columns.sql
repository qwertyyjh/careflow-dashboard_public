-- DBeaver / careflow: isolated test. All inserted test data rolls back.
DO $check$
DECLARE
  test_email text := 'careflow-allowlist-check-20260915@example.invalid';
  saved public.staff%ROWTYPE;
BEGIN
  IF current_database()<>'careflow' THEN RAISE EXCEPTION 'Wrong database'; END IF;
  IF EXISTS(SELECT 1 FROM public.staff WHERE lower(email)=test_email) THEN
    RAISE EXCEPTION 'Test address already exists; do not overwrite';
  END IF;
  BEGIN
    INSERT INTO public.staff(name,email,role,active,signup_allowed,account_profile)
      VALUES('가입 대기',test_email,NULL,false,true,'{"signupAllowlistVisible":true}'::jsonb)
      ON CONFLICT(lower(email)) DO UPDATE SET signup_allowed=EXCLUDED.signup_allowed,
        account_profile=staff.account_profile||'{"signupAllowlistVisible":true}'::jsonb,updated_at=now()
      RETURNING * INTO saved;
    IF saved.signup_allowed IS DISTINCT FROM true OR saved.active IS DISTINCT FROM false OR saved.auth_subject IS NOT NULL OR saved.hospital_domain_id IS NOT NULL THEN
      RAISE EXCEPTION 'Approval unexpectedly granted account/hospital access';
    END IF;
    INSERT INTO public.staff(name,email,role,active,signup_allowed,account_profile)
      VALUES('must-not-replace-name',test_email,NULL,true,true,'{}'::jsonb)
      ON CONFLICT(lower(email)) DO UPDATE SET signup_allowed=true,
        account_profile=staff.account_profile||'{"signupAllowlistVisible":true}'::jsonb,updated_at=now()
      RETURNING * INTO saved;
    IF saved.name<>'가입 대기' OR saved.active IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Duplicate approval changed staff data';
    END IF;
    UPDATE public.staff SET signup_allowed=false,
      account_profile=(account_profile-'allowlist')||'{"signupAllowlistVisible":false}'::jsonb
      WHERE id=saved.id RETURNING * INTO saved;
    IF saved.signup_allowed OR saved.account_profile->>'signupAllowlistVisible'<>'false' THEN
      RAISE EXCEPTION 'Permission removal failed';
    END IF;
    RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Intentional rollback of isolated test';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
  END;
  IF EXISTS(SELECT 1 FROM public.staff WHERE lower(email)=test_email) THEN
    RAISE EXCEPTION 'Test row remains';
  END IF;
  RAISE NOTICE 'PASS: add, duplicate, remove, no hospital access, test data rolled back';
END $check$;
