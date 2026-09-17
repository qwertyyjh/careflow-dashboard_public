-- CareFlow SAMPLE / MOCKUP 입력 화면용 RLS 정책 기록
-- 브라우저에서는 SAMPLE 접두어와 data_origin='SAMPLE'을 충족하는 데모 데이터만 입력할 수 있다.

begin;

grant insert on public.patients, public.vital_signs, public.infusion_records,
  public.medication_orders, public.alarm_events, public.handoff_notes to anon;

drop policy if exists "sample mockup anon insert patients" on public.patients;
create policy "sample mockup anon insert patients" on public.patients for insert to anon
  with check (data_origin = 'SAMPLE' and patient_code like 'SAMPLE%' and display_name like 'SAMPLE%' and ward like 'SAMPLE%' and room like 'SAMPLE%' and bed like 'SAMPLE%');

drop policy if exists "sample mockup anon insert vitals" on public.vital_signs;
create policy "sample mockup anon insert vitals" on public.vital_signs for insert to anon
  with check (data_origin = 'SAMPLE' and note like 'SAMPLE%');

drop policy if exists "sample mockup anon insert infusion" on public.infusion_records;
create policy "sample mockup anon insert infusion" on public.infusion_records for insert to anon
  with check (data_origin = 'SAMPLE' and fluid_name like 'SAMPLE%' and note like 'SAMPLE%');

drop policy if exists "sample mockup anon insert medication" on public.medication_orders;
create policy "sample mockup anon insert medications" on public.medication_orders for insert to anon
  with check (data_origin = 'SAMPLE' and medication_name like 'SAMPLE%' and dose like 'SAMPLE%' and schedule_text like 'SAMPLE%' and note like 'SAMPLE%');

drop policy if exists "sample mockup anon insert handoff" on public.handoff_notes;
create policy "sample mockup anon insert handoff" on public.handoff_notes for insert to anon
  with check (data_origin = 'SAMPLE' and shift_name like 'SAMPLE%' and content like 'SAMPLE%');

drop policy if exists "sample mockup anon insert alarms" on public.alarm_events;
create policy "sample mockup anon insert alarms" on public.alarm_events for insert to anon
  with check (data_origin = 'SAMPLE' and alarm_type like 'SAMPLE%' and message like 'SAMPLE%');

alter publication supabase_realtime add table public.vital_signs, public.infusion_records,
  public.medication_orders, public.handoff_notes;

-- 발표 시나리오: 4인실 3개(101~103호), 6인실 2개(201~202호), 총 24병상
update public.patients
set room = case room
  when 'SAMPLE 205' then 'SAMPLE 101'
  when 'SAMPLE 301' then 'SAMPLE 102'
  when 'SAMPLE 302' then 'SAMPLE 201'
  else room
end
where data_origin = 'SAMPLE'
  and room in ('SAMPLE 205', 'SAMPLE 301', 'SAMPLE 302');

commit;
