-- Approved target: public.patients, public.staff, public.fall_events.
-- Run ONLY through the reviewed migration runner after backup verification.
-- The inspected database has no legacy fall rows. Abort if that has changed.
-- Transaction, exclusive locks and snapshot comparison are owned by the runner.
DO $guard$
BEGIN
  IF current_database() <> 'careflow' THEN
    RAISE EXCEPTION 'Unexpected database';
  END IF;
  IF EXISTS (SELECT 1 FROM public.fall_detection_events)
     OR EXISTS (SELECT 1 FROM public.browser_fall_alerts)
     OR EXISTS (SELECT 1 FROM public.devices) THEN
    RAISE EXCEPTION 'Legacy event/device data changed; migration must be reviewed again';
  END IF;
END $guard$;

ALTER TABLE public.patients RENAME COLUMN display_name TO name;
ALTER TABLE public.staff RENAME COLUMN display_name TO name;
ALTER TABLE public.patients ADD CONSTRAINT patients_id_hospital_key UNIQUE (id, hospital_domain_id);
ALTER TABLE public.staff ADD CONSTRAINT staff_id_hospital_key UNIQUE (id, hospital_domain_id);
CREATE INDEX IF NOT EXISTS patients_staff_id_idx ON public.patients(staff_id);

CREATE TABLE public.fall_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_domain_id varchar(50) NOT NULL CHECK (btrim(hospital_domain_id) <> ''),
  patient_id uuid,
  staff_id uuid,
  source_id varchar(80) NOT NULL CHECK (source_id ~ '^[A-Za-z0-9:_-]{1,80}$'),
  detection_method varchar(10) NOT NULL CHECK (detection_method IN ('JETSON', 'BROWSER')),
  ward text,
  room text,
  bed text,
  started_at timestamptz,
  detected_at timestamptz NOT NULL,
  rule_version varchar(80) NOT NULL CHECK (btrim(rule_version) <> ''),
  confidence numeric CHECK (confidence BETWEEN 0 AND 1),
  evidence_path text,
  fall_status varchar(20) NOT NULL DEFAULT 'FALL_SUSPECTED'
    CHECK (fall_status IN ('FALL_SUSPECTED', 'CONFIRMED', 'FALSE_ALARM', 'RESOLVED')),
  notification_status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (notification_status IN ('PENDING', 'SENT', 'ACKNOWLEDGED', 'FAILED')),
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  handled_by uuid,
  processed_at timestamptz,
  handling_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  data_origin varchar(10) NOT NULL DEFAULT 'LIVE'
    CHECK (data_origin IN ('SAMPLE', 'MOCKUP', 'LIVE')),
  CONSTRAINT fall_events_patient_hospital_fk FOREIGN KEY (patient_id, hospital_domain_id)
    REFERENCES public.patients(id, hospital_domain_id) ON DELETE RESTRICT,
  CONSTRAINT fall_events_staff_hospital_fk FOREIGN KEY (staff_id, hospital_domain_id)
    REFERENCES public.staff(id, hospital_domain_id) ON DELETE RESTRICT,
  CONSTRAINT fall_events_ack_staff_hospital_fk FOREIGN KEY (acknowledged_by, hospital_domain_id)
    REFERENCES public.staff(id, hospital_domain_id) ON DELETE RESTRICT,
  CONSTRAINT fall_events_handler_hospital_fk FOREIGN KEY (handled_by, hospital_domain_id)
    REFERENCES public.staff(id, hospital_domain_id) ON DELETE RESTRICT,
  CONSTRAINT fall_events_time_order CHECK (started_at IS NULL OR detected_at >= started_at),
  CONSTRAINT fall_events_browser_duration CHECK (
    detection_method <> 'BROWSER' OR
    (started_at IS NOT NULL AND detected_at >= started_at + interval '3 seconds')),
  CONSTRAINT fall_events_browser_staff CHECK (detection_method <> 'BROWSER' OR staff_id IS NOT NULL),
  CONSTRAINT fall_events_ack_pair CHECK ((acknowledged_at IS NULL) = (acknowledged_by IS NULL)),
  CONSTRAINT fall_events_processing_pair CHECK ((processed_at IS NULL) = (handled_by IS NULL)),
  CONSTRAINT fall_events_processed_time CHECK (processed_at IS NULL OR processed_at >= detected_at)
);
REVOKE ALL ON public.fall_events FROM PUBLIC;
CREATE INDEX fall_events_hospital_time_idx ON public.fall_events(hospital_domain_id, detected_at DESC);
CREATE INDEX fall_events_patient_time_idx ON public.fall_events(patient_id, detected_at DESC);
CREATE INDEX fall_events_staff_time_idx ON public.fall_events(staff_id, detected_at DESC);
CREATE INDEX fall_events_ack_staff_idx ON public.fall_events(acknowledged_by);
CREATE INDEX fall_events_handler_idx ON public.fall_events(handled_by);
CREATE INDEX fall_events_created_idx ON public.fall_events(created_at);
CREATE INDEX fall_events_pending_idx ON public.fall_events(hospital_domain_id, detected_at DESC)
  WHERE acknowledged_at IS NULL;
COMMENT ON TABLE public.fall_events IS '낙상 사건: Jetson·브라우저 감지, 근거 영상 경로, 담당자 확인·처리 기록';
COMMENT ON COLUMN public.fall_events.id IS '사건 고유번호 및 재전송 중복 방지 키. 같은 사건은 같은 UUID를 보낸다.';
COMMENT ON COLUMN public.fall_events.patient_id IS '대상 환자. 공용구역 또는 환자 미확정 사건은 NULL이며 임의 환자에게 연결하지 않는다.';
COMMENT ON COLUMN public.fall_events.staff_id IS '사건을 등록한 로그인 담당자. 무인 Jetson 감지는 NULL 가능.';
COMMENT ON COLUMN public.fall_events.hospital_domain_id IS '사건 발생 당시 병원. 서버의 검증된 권한에서 결정한다.';
COMMENT ON COLUMN public.fall_events.source_id IS '카메라·분석 소스 식별값. 장치 비밀키나 RTSP 주소를 저장하지 않는다.';
COMMENT ON COLUMN public.fall_events.detection_method IS '실제로 분석한 주체: JETSON 또는 BROWSER. 영상 제공 장치와 구분한다.';
COMMENT ON COLUMN public.fall_events.ward IS '사건 당시 병동';
COMMENT ON COLUMN public.fall_events.room IS '사건 당시 호실';
COMMENT ON COLUMN public.fall_events.bed IS '사건 당시 침상 또는 분석 구역';
COMMENT ON COLUMN public.fall_events.evidence_path IS '접근 권한을 확인하는 영상 저장소의 파일 경로. 영상 파일 자체나 비밀키는 저장하지 않는다.';
COMMENT ON COLUMN public.fall_events.acknowledged_at IS '담당자가 알림을 확인한 시각';
COMMENT ON COLUMN public.fall_events.processed_at IS '현장 확인·조치를 기록한 시각';

-- No CASCADE: unknown dependencies must cause rollback, never silent removal.
DROP TABLE public.browser_fall_alerts;
DROP TABLE public.fall_detection_events;
DROP TABLE public.devices;
DROP TABLE public.jetson_pair_codes;
