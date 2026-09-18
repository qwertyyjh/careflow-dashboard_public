-- 2026-09-15 승인: 기존 세 테이블과 다중 카메라 source_id 유지.
-- 호출자가 BEGIN/COMMIT 또는 ROLLBACK을 관리한다. CASCADE 금지.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
LOCK TABLE public.patients, public.staff, public.fall_events IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.fall_events
 DROP CONSTRAINT IF EXISTS fall_events_ack_pair,
 DROP CONSTRAINT IF EXISTS fall_events_browser_duration,
 DROP CONSTRAINT IF EXISTS fall_events_ack_staff_hospital_fk;
ALTER TABLE public.patients DROP COLUMN display_order;
ALTER TABLE public.staff DROP COLUMN display_order;
ALTER TABLE public.fall_events
 DROP COLUMN started_at,
 DROP COLUMN confidence,
 DROP COLUMN notification_status,
 DROP COLUMN acknowledged_by;
