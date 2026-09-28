-- Apply only after reviewing against the live Cloud SQL fall_events schema.
ALTER TABLE public.fall_events
  ADD COLUMN IF NOT EXISTS evidence_gif bytea,
  ADD COLUMN IF NOT EXISTS evidence_mp4 bytea;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.fall_events'::regclass AND conname='fall_events_evidence_gif_size') THEN
    ALTER TABLE public.fall_events ADD CONSTRAINT fall_events_evidence_gif_size
      CHECK (evidence_gif IS NULL OR octet_length(evidence_gif) <= 3145728);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.fall_events'::regclass AND conname='fall_events_evidence_mp4_size') THEN
    ALTER TABLE public.fall_events ADD CONSTRAINT fall_events_evidence_mp4_size
      CHECK (evidence_mp4 IS NULL OR octet_length(evidence_mp4) <= 5242880);
  END IF;
END $$;

COMMENT ON COLUMN public.fall_events.evidence_gif IS '낙상 전후 10초 무음 GIF, 최대 3 MiB';
COMMENT ON COLUMN public.fall_events.evidence_mp4 IS '낙상 전후 10초 영상, 최대 5 MiB. 현재 무음이며 향후 오디오 트랙 허용 가능';
