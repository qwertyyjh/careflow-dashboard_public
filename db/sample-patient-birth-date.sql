-- Dashboard2 SAMPLE/MOCKUP 전용 환자 생년월일 필드
-- 기존 birth_year 값과 기존 환자 기록은 보존합니다.
alter table public.patients
  add column if not exists birth_date date;

comment on column public.patients.birth_date is
  'SAMPLE/MOCKUP patient date of birth for age calculation';
