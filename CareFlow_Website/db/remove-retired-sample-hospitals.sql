-- Retire the two old SAMPLE hospitals while preserving the canonical CareFlow hospital.
-- Run only after reviewing the preview query in the same Cloud SQL Studio session.
BEGIN;

WITH target AS (
  SELECT unnest(ARRAY['sample-green-hospital','sample-haneul-hospital']::text[]) AS hospital_domain_id
)
SELECT 'staff' AS table_name, count(*) AS rows_to_delete
FROM public.staff s JOIN target t USING (hospital_domain_id)
UNION ALL
SELECT 'patients', count(*)
FROM public.patients p JOIN target t USING (hospital_domain_id)
UNION ALL
SELECT 'fall_events', count(*)
FROM public.fall_events e JOIN target t USING (hospital_domain_id);

-- Execute the following statements only after the preview counts are expected.
-- DELETE FROM public.fall_events WHERE hospital_domain_id IN ('sample-green-hospital','sample-haneul-hospital');
-- DELETE FROM public.patients WHERE hospital_domain_id IN ('sample-green-hospital','sample-haneul-hospital');
-- DELETE FROM public.staff WHERE hospital_domain_id IN ('sample-green-hospital','sample-haneul-hospital');

ROLLBACK;
