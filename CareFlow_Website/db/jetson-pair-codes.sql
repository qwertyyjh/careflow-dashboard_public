-- Additive only. Apply separately with explicit production DB approval.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'careflow' THEN RAISE EXCEPTION 'Only careflow database is allowed'; END IF;
END $$;
-- One row per allowed identity: hashed capabilities, short-lived signaling and
-- persistent rate counters. No images, video, raw numeric code or RTSP password.
CREATE TABLE IF NOT EXISTS public.jetson_pair_codes (
 owner_uid text PRIMARY KEY,
 state jsonb NOT NULL CHECK (jsonb_typeof(state)='object')
);
REVOKE ALL ON public.jetson_pair_codes FROM PUBLIC;
COMMIT;
