-- Additive migration. Existing unassigned records remain visible only to the
-- verified global administrator. Never infer ownership from a display name.
DO $migration$
DECLARE tab text;
BEGIN
  IF current_database() <> 'careflow' THEN
    RAISE EXCEPTION 'Expected careflow database';
  END IF;
  PERFORM set_config('lock_timeout','5s',true);
  CREATE TABLE public.hospital_domains (
    id varchar(50) PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,49}$'),
    name varchar(100) NOT NULL CHECK (length(btrim(name)) > 0),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  -- Existing staff must be reviewed before this initial migration is applied.
  IF EXISTS (SELECT 1 FROM public.staff) THEN
    RAISE EXCEPTION 'Review existing staff hospital assignments first';
  END IF;
  ALTER TABLE public.staff ADD COLUMN display_order integer;
  ALTER TABLE public.staff ADD CONSTRAINT staff_hospital_domain_fkey
    FOREIGN KEY (hospital_domain_id) REFERENCES public.hospital_domains(id);
  CREATE INDEX staff_hospital_domain_idx ON public.staff(hospital_domain_id);
  FOREACH tab IN ARRAY ARRAY['patients','devices','fall_detection_events',
    'alarm_events','browser_fall_alerts','audit_events',
    'camera_pair_sessions','jetson_pair_codes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN hospital_domain_id varchar(50) REFERENCES public.hospital_domains(id)',tab);
    EXECUTE format('CREATE INDEX %I ON public.%I(hospital_domain_id)',tab || '_hospital_domain_idx',tab);
  END LOOP;
END $migration$;
