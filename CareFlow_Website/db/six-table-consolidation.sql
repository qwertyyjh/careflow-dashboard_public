-- Run only after backup and explicit deletion approval. The executor must hold
-- locks and compare the seven source tables with the reviewed backup first.
DO $migration$
DECLARE item record;
BEGIN
  IF current_database()<>'careflow' THEN RAISE EXCEPTION 'Expected careflow'; END IF;
  IF EXISTS(SELECT 1 FROM public.staff) OR EXISTS(SELECT 1 FROM public.hospital_domains)
    OR EXISTS(SELECT 1 FROM public.alarm_events) OR EXISTS(SELECT 1 FROM public.audit_events)
  THEN RAISE EXCEPTION 'Source data changed: migration must be reviewed again'; END IF;
  IF EXISTS(SELECT 1 FROM public.profiles p WHERE NOT EXISTS
    (SELECT 1 FROM public.auth_usernames a WHERE a.user_id=p.id))
  THEN RAISE EXCEPTION 'Unmapped profile'; END IF;

  ALTER TABLE public.staff ALTER COLUMN role DROP NOT NULL;
  ALTER TABLE public.staff ADD COLUMN username text;
  ALTER TABLE public.staff ADD COLUMN username_normalized text
    GENERATED ALWAYS AS (lower(btrim(username))) STORED;
  ALTER TABLE public.staff ADD COLUMN email text;
  ALTER TABLE public.staff ADD COLUMN signup_allowed boolean NOT NULL DEFAULT false;
  ALTER TABLE public.staff ADD COLUMN account_profile jsonb NOT NULL DEFAULT '{}'::jsonb;
  ALTER TABLE public.staff ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  ALTER TABLE public.staff ADD CONSTRAINT staff_username_unique UNIQUE(username_normalized);
  CREATE UNIQUE INDEX staff_email_unique ON public.staff(lower(email));
  ALTER TABLE public.fall_detection_events ADD COLUMN acknowledged_at timestamptz;
  ALTER TABLE public.fall_detection_events ADD COLUMN acknowledged_by text;
  ALTER TABLE public.staff ADD CONSTRAINT staff_account_profile_object
    CHECK(jsonb_typeof(account_profile)='object');
  INSERT INTO public.staff(auth_subject,display_name,role,email,username,
    signup_allowed,account_profile,created_at,updated_at)
  SELECT a.user_id,coalesce(p.display_name,a.username),NULL,a.email,a.username,
    coalesce(l.active,false),jsonb_build_object('profile',to_jsonb(p),'username_mapping',to_jsonb(a),'allowlist',to_jsonb(l)),
    coalesce(p.created_at,a.created_at),coalesce(p.updated_at,a.created_at)
  FROM public.auth_usernames a LEFT JOIN public.profiles p ON p.id=a.user_id
  LEFT JOIN public.signup_allowlist l ON lower(l.email)=lower(a.email);
  INSERT INTO public.staff(display_name,email,signup_allowed,account_profile,role)
  SELECT l.email,l.email,l.active,jsonb_build_object('allowlist',to_jsonb(l)),NULL
  FROM public.signup_allowlist l WHERE NOT EXISTS
    (SELECT 1 FROM public.staff s WHERE lower(s.email)=lower(l.email));

  IF EXISTS(SELECT 1 FROM public.jetson_pair_codes WHERE state ? 'camera')
  THEN RAISE EXCEPTION 'Camera state collision'; END IF;
  INSERT INTO public.jetson_pair_codes(owner_uid,state,hospital_domain_id)
  SELECT owner_uid,jsonb_build_object('camera',to_jsonb(c)-'owner_uid'-'hospital_domain_id'),hospital_domain_id
  FROM public.camera_pair_sessions c
  ON CONFLICT(owner_uid) DO UPDATE SET state=public.jetson_pair_codes.state || EXCLUDED.state;

  FOR item IN SELECT t.relname,c.conname FROM pg_constraint c
    JOIN pg_class t ON t.oid=c.conrelid
    WHERE c.confrelid='public.hospital_domains'::regclass
  LOOP EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I',item.relname,item.conname); END LOOP;

  DROP TABLE public.alarm_events;
  DROP TABLE public.audit_events;
  DROP TABLE public.camera_pair_sessions;
  DROP TABLE public.auth_usernames;
  DROP TABLE public.profiles;
  DROP TABLE public.signup_allowlist;
  DROP TABLE public.hospital_domains;
END $migration$;
