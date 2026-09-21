-- Target: careflow.public.patients. Synthetic data only. No updates/deletes.
-- Verified before execution: patients=0, matching codes=0, custom triggers=0.
WITH inserted AS (
 INSERT INTO public.patients
 (patient_code, display_name, birth_date, gender, ward, room, bed,
  status, emergency_note, data_origin, display_order)
 SELECT 'SAMPLE-CF-20260910-' || lpad(n::text,3,'0'),
        'SAMPLE 가상환자 ' || lpad(n::text,2,'0'),
        make_date(1936 + (n % 25), 1 + (n % 12), 1 + (n % 27)),
        CASE WHEN n <= 15 THEN '남성' ELSE '여성' END,
        'SAMPLE 1병동', (101 + ((n-1)/3))::text, (1 + ((n-1)%3))::text,
        '정상', '가상 시연 데이터 · 실제 환자 아님', 'SAMPLE', n
 FROM generate_series(1,30) AS n
 WHERE current_database()='careflow'
 ON CONFLICT (patient_code) DO NOTHING
 RETURNING patient_code
)
SELECT count(*) AS inserted_count FROM inserted;
