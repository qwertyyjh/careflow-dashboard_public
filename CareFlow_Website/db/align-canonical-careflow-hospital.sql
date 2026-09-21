-- Align SAMPLE dashboard records with the single canonical CareFlow hospital.
-- The preflight guards refuse to move records that already belong to another hospital.
BEGIN;

DO $$
DECLARE
  sample_patient_count integer;
  conflicting_patient_count integer;
BEGIN
  SELECT count(*)
  INTO sample_patient_count
  FROM public.patients
  WHERE data_origin = 'SAMPLE';

  SELECT count(*)
  INTO conflicting_patient_count
  FROM public.patients
  WHERE data_origin = 'SAMPLE'
    AND hospital_domain_id IS NOT NULL
    AND hospital_domain_id <> 'sample-careflow-20260914';

  IF sample_patient_count <> 30 THEN
    RAISE EXCEPTION 'Expected 30 SAMPLE patients, found %', sample_patient_count;
  END IF;

  IF conflicting_patient_count <> 0 THEN
    RAISE EXCEPTION 'Found % SAMPLE patients assigned to another hospital', conflicting_patient_count;
  END IF;
END $$;

UPDATE public.patients
SET hospital_domain_id = 'sample-careflow-20260914'
WHERE data_origin = 'SAMPLE'
  AND hospital_domain_id IS NULL;

UPDATE public.staff
SET hospital_name = '가상 CareFlow 요양병원'
WHERE hospital_domain_id = 'sample-careflow-20260914'
  AND hospital_name IS DISTINCT FROM '가상 CareFlow 요양병원';

-- Login accounts remain available, but they are not counted as fictional clinical staff.
UPDATE public.staff
SET role = '관리자'
WHERE hospital_domain_id = 'sample-careflow-20260914'
  AND auth_subject IS NOT NULL
  AND role IN ('간호사', '의사');

DO $$
DECLARE
  canonical_patient_count integer;
  mismatched_patient_count integer;
  sample_nurse_count integer;
  sample_doctor_count integer;
BEGIN
  SELECT count(*)
  INTO canonical_patient_count
  FROM public.patients
  WHERE data_origin = 'SAMPLE'
    AND hospital_domain_id = 'sample-careflow-20260914';

  SELECT count(*)
  INTO mismatched_patient_count
  FROM public.patients
  WHERE data_origin = 'SAMPLE'
    AND hospital_domain_id IS DISTINCT FROM 'sample-careflow-20260914';

  SELECT count(*) FILTER (WHERE role = '간호사'),
         count(*) FILTER (WHERE role = '의사')
  INTO sample_nurse_count, sample_doctor_count
  FROM public.staff
  WHERE hospital_domain_id = 'sample-careflow-20260914';

  IF canonical_patient_count <> 30 OR mismatched_patient_count <> 0 THEN
    RAISE EXCEPTION
      'Canonical hospital verification failed: canonical=%, mismatched=%',
      canonical_patient_count,
      mismatched_patient_count;
  END IF;

  IF sample_nurse_count <> 6 OR sample_doctor_count <> 3 THEN
    RAISE EXCEPTION
      'Clinical staff verification failed: nurses=%, doctors=%',
      sample_nurse_count,
      sample_doctor_count;
  END IF;
END $$;

COMMIT;
