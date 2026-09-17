-- CareFlow SAMPLE/MOCKUP 교대 인수인계 V2 확장
-- 기존 CareFlow Supabase 프로젝트에만 적용한다. 실환자 데이터는 입력하지 않는다.

begin;

alter table public.sample_export_files drop constraint if exists sample_export_files_export_type_check;
alter table public.sample_export_files add constraint sample_export_files_export_type_check
  check (export_type in ('physical_therapy', 'billing', 'patient_status', 'medication_infusion', 'shift_handoff'));

create table if not exists public.sample_handoff_drafts (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  shift_name text not null check (shift_name in ('SAMPLE Day', 'SAMPLE Evening', 'SAMPLE Night')),
  content text not null check (content like 'SAMPLE%'),
  updated_at timestamptz not null default now(),
  data_origin text not null default 'SAMPLE' check (data_origin = 'SAMPLE'),
  unique (patient_id, shift_name)
);

create table if not exists public.sample_handoff_shift_states (
  id uuid primary key default gen_random_uuid(),
  shift_date date not null default current_date,
  shift_name text not null check (shift_name in ('SAMPLE Day', 'SAMPLE Evening', 'SAMPLE Night')),
  status text not null default 'SAMPLE 작성중' check (status in ('SAMPLE 작성중', 'SAMPLE 잠금')),
  approved_at timestamptz,
  approved_by text check (approved_by is null or approved_by like 'SAMPLE%'),
  approval_signature text check (approval_signature is null or approval_signature like 'SAMPLE%'),
  data_origin text not null default 'SAMPLE' check (data_origin = 'SAMPLE'),
  unique (shift_date, shift_name)
);

alter table public.sample_handoff_drafts enable row level security;
alter table public.sample_handoff_shift_states enable row level security;

grant select, insert, update on public.sample_handoff_drafts, public.sample_handoff_shift_states to anon;

drop policy if exists "sample handoff drafts read" on public.sample_handoff_drafts;
create policy "sample handoff drafts read" on public.sample_handoff_drafts for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample handoff drafts write" on public.sample_handoff_drafts;
create policy "sample handoff drafts write" on public.sample_handoff_drafts for insert to anon with check (data_origin = 'SAMPLE' and shift_name like 'SAMPLE%' and content like 'SAMPLE%');
drop policy if exists "sample handoff drafts update" on public.sample_handoff_drafts;
create policy "sample handoff drafts update" on public.sample_handoff_drafts for update to anon using (data_origin = 'SAMPLE') with check (data_origin = 'SAMPLE' and shift_name like 'SAMPLE%' and content like 'SAMPLE%');

drop policy if exists "sample handoff states read" on public.sample_handoff_shift_states;
create policy "sample handoff states read" on public.sample_handoff_shift_states for select to anon using (data_origin = 'SAMPLE');
drop policy if exists "sample handoff states write" on public.sample_handoff_shift_states;
create policy "sample handoff states write" on public.sample_handoff_shift_states for insert to anon with check (data_origin = 'SAMPLE' and shift_name like 'SAMPLE%' and status like 'SAMPLE%');
drop policy if exists "sample handoff states update" on public.sample_handoff_shift_states;
create policy "sample handoff states update" on public.sample_handoff_shift_states for update to anon using (data_origin = 'SAMPLE') with check (data_origin = 'SAMPLE' and shift_name like 'SAMPLE%' and status like 'SAMPLE%');

alter publication supabase_realtime add table public.sample_handoff_drafts, public.sample_handoff_shift_states;

comment on table public.sample_handoff_drafts is 'SAMPLE/MOCKUP 교대별 환자 인수인계 임시 저장';
comment on table public.sample_handoff_shift_states is 'SAMPLE/MOCKUP 교대 인수인계 승인·잠금 상태';

commit;
