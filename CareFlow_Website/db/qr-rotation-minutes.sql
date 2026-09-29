-- Only adds minute storage to databases that do not already have it.
-- Existing rotation_hours values remain available for older service revisions.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'qr_rotation_settings'
      AND column_name = 'rotation_minutes'
  ) THEN
    ALTER TABLE public.qr_rotation_settings ADD COLUMN rotation_minutes integer;
    UPDATE public.qr_rotation_settings SET rotation_minutes = rotation_hours * 60;
    ALTER TABLE public.qr_rotation_settings
      ALTER COLUMN rotation_minutes SET DEFAULT 43200,
      ALTER COLUMN rotation_minutes SET NOT NULL;
    ALTER TABLE public.qr_rotation_settings ADD CONSTRAINT qr_rotation_minutes_range
      CHECK (rotation_minutes BETWEEN 1 AND 525600);
  END IF;
END $$;
COMMIT;
