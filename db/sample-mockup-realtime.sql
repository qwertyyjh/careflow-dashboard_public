-- CareFlow SAMPLE / MOCKUP 실시간 대시보드용 설정 기록
-- 실환자 정보는 이 정책의 대상이 아니다.

begin;

comment on table public.patients is 'SAMPLE MOCKUP 전용 테이블 — CareFlow 발표·연동 검증용. 실환자 데이터 입력 금지.';
comment on table public.staff is 'SAMPLE MOCKUP 전용 테이블 — CareFlow 발표·연동 검증용. 실직원 데이터 입력 금지.';
comment on table public.alarm_events is 'SAMPLE MOCKUP 전용 테이블 — CareFlow 발표·연동 검증용. 실알람 데이터 입력 금지.';
comment on table public.infusion_records is 'SAMPLE MOCKUP 전용 테이블 — CareFlow 발표·연동 검증용. 실투약 데이터 입력 금지.';
comment on table public.medication_orders is 'SAMPLE MOCKUP 전용 테이블 — CareFlow 발표·연동 검증용. 실처방 데이터 입력 금지.';
comment on table public.vital_signs is 'SAMPLE MOCKUP 전용 테이블 — CareFlow 발표·연동 검증용. 실활력징후 데이터 입력 금지.';

grant select on public.patients, public.staff, public.alarm_events, public.infusion_records, public.medication_orders, public.vital_signs, public.handoff_notes to anon;
grant update (acknowledged_at) on public.alarm_events to anon;

drop policy if exists "sample mockup anon read patients" on public.patients;
create policy "sample mockup anon read patients" on public.patients for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon read staff" on public.staff;
create policy "sample mockup anon read staff" on public.staff for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon read alarms" on public.alarm_events;
create policy "sample mockup anon read alarms" on public.alarm_events for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon acknowledge alarms" on public.alarm_events;
create policy "sample mockup anon acknowledge alarms" on public.alarm_events for update to anon using (data_origin = 'SAMPLE') with check (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon read infusion" on public.infusion_records;
create policy "sample mockup anon read infusion" on public.infusion_records for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon read medication" on public.medication_orders;
create policy "sample mockup anon read medication" on public.medication_orders for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon read vitals" on public.vital_signs;
create policy "sample mockup anon read vitals" on public.vital_signs for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample mockup anon read handoff" on public.handoff_notes;
create policy "sample mockup anon read handoff" on public.handoff_notes for select to anon using (data_origin = 'SAMPLE');

alter publication supabase_realtime add table public.patients, public.staff, public.alarm_events;
commit;
