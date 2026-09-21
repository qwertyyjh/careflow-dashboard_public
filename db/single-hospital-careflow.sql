-- CareFlow 단일 병원 컨셉 전환
-- 실행 전 백업과 현재 병원별 행 수를 확인하세요. 행을 삭제하지 않고
-- 모든 병원 소속을 하나의 canonical hospital_domain_id로 통합합니다.
BEGIN;

DO $$
DECLARE
  target_id constant text := 'careflow-virtual-hospital';
  target_name constant text := 'CareFlow 가상 요양병원';
  rel_name text;
BEGIN
  FOREACH rel_name IN ARRAY ARRAY[
    'staff','patients','devices','fall_events','browser_fall_alerts',
    'jetson_pair_codes','jetson_registrations'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name=rel_name
        AND column_name='hospital_domain_id'
    ) THEN
      EXECUTE format('UPDATE public.%I SET hospital_domain_id=$1', rel_name)
        USING target_id;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name=rel_name
        AND column_name='hospital_name'
    ) THEN
      EXECUTE format('UPDATE public.%I SET hospital_name=$1', rel_name)
        USING target_name;
    END IF;
  END LOOP;
END $$;

-- 새 데이터가 다른 병원 이름으로 생성되지 않도록 staff 이름을 고정합니다.
UPDATE public.staff
SET hospital_domain_id='careflow-virtual-hospital',
    hospital_name='CareFlow 가상 요양병원'
WHERE hospital_domain_id IS NOT NULL;

COMMIT;
