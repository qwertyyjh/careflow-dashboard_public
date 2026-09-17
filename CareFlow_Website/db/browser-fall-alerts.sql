-- Additive careflow-only migration. Apply through scripts/prepare-camera-db.mjs --apply.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'careflow' THEN
    RAISE EXCEPTION 'Only careflow database is allowed';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.browser_fall_alerts (
  event_id uuid PRIMARY KEY,
  owner_uid text NOT NULL,
  source_id varchar(80) NOT NULL,
  started_at timestamptz NOT NULL,
  detected_at timestamptz NOT NULL,
  rule_version varchar(30) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  acknowledged_by text,
  CHECK (detected_at >= started_at + interval '3 seconds')
);
CREATE INDEX IF NOT EXISTS browser_fall_alerts_detected ON public.browser_fall_alerts(detected_at DESC);
CREATE INDEX IF NOT EXISTS browser_fall_alerts_created ON public.browser_fall_alerts(created_at);
COMMIT;
-- Disable FALL_DEMO_ENABLED to stop API access. No deletion in rollback.

-- Same-account WebRTC signaling only; contains NO images or video.
BEGIN;
DO $$ BEGIN IF current_database()<>'careflow' THEN RAISE EXCEPTION 'Only careflow database is allowed'; END IF; END $$;
CREATE TABLE IF NOT EXISTS public.camera_pair_sessions (
 owner_uid text PRIMARY KEY,
 id uuid UNIQUE NOT NULL,
 offer text NOT NULL CHECK(length(offer)<=20000),
 answer text CHECK(length(answer)<=20000),
 expires_at timestamptz NOT NULL
);
COMMIT;
