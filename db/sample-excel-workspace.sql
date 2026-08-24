-- CareFlow SAMPLE/MOCKUP Excel workspace
-- This schema is intentionally limited to sample data only.

begin;

create table if not exists public.sample_therapy_schedule_entries (
  id uuid primary key default gen_random_uuid(),
  data_origin text not null default 'SAMPLE' check (data_origin = 'SAMPLE'),
  patient_id uuid not null references public.patients(id) on delete restrict,
  schedule_date date not null,
  time_slot time not null,
  bed_number smallint not null check (bed_number between 1 and 6),
  therapy_type text not null default 'SAMPLE 물리치료' check (therapy_type like 'SAMPLE%'),
  status text not null default 'SAMPLE 예정' check (status like 'SAMPLE%'),
  note text not null default 'SAMPLE MOCKUP 치료 일정',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists sample_therapy_schedule_slot_unique
  on public.sample_therapy_schedule_entries (schedule_date, time_slot, bed_number)
  where data_origin = 'SAMPLE';

create index if not exists sample_therapy_schedule_patient_id_idx
  on public.sample_therapy_schedule_entries (patient_id);

create table if not exists public.sample_billing_records (
  id uuid primary key default gen_random_uuid(),
  data_origin text not null default 'SAMPLE' check (data_origin = 'SAMPLE'),
  patient_id uuid not null references public.patients(id) on delete restrict,
  billing_date date not null,
  item_name text not null check (item_name like 'SAMPLE%'),
  amount_won numeric(12, 0) not null check (amount_won >= 0),
  payment_status text not null default 'SAMPLE 미수납' check (payment_status like 'SAMPLE%'),
  note text not null default 'SAMPLE MOCKUP 수납 기록',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sample_billing_records_patient_id_idx
  on public.sample_billing_records (patient_id);

create table if not exists public.sample_export_files (
  id uuid primary key default gen_random_uuid(),
  data_origin text not null default 'SAMPLE' check (data_origin = 'SAMPLE'),
  file_name text not null unique check (file_name like 'SAMPLE%'),
  export_type text not null check (export_type in ('physical_therapy', 'billing', 'patient_status', 'medication_infusion', 'shift_handoff')),
  storage_bucket text not null default 'sample-exports' check (storage_bucket = 'sample-exports'),
  storage_path text not null unique check (storage_path like 'SAMPLE/%'),
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default 'SAMPLE CareFlow 엑셀 작업공간' check (created_by like 'SAMPLE%'),
  last_edited_by text not null default 'SAMPLE CareFlow 엑셀 작업공간' check (last_edited_by like 'SAMPLE%'),
  note text not null default 'SAMPLE MOCKUP 엑셀 파일',
  workbook_metadata jsonb not null default '{}'::jsonb
);

alter table public.sample_therapy_schedule_entries enable row level security;
alter table public.sample_billing_records enable row level security;
alter table public.sample_export_files enable row level security;

grant select, insert on public.sample_therapy_schedule_entries to anon;
grant select, insert on public.sample_billing_records to anon;
grant select, insert on public.sample_export_files to anon;

drop policy if exists "sample therapy schedule read" on public.sample_therapy_schedule_entries;
drop policy if exists "sample therapy schedule insert" on public.sample_therapy_schedule_entries;
create policy "sample therapy schedule read" on public.sample_therapy_schedule_entries
  for select to anon using (data_origin = 'SAMPLE');
create policy "sample therapy schedule insert" on public.sample_therapy_schedule_entries
  for insert to anon with check (
    data_origin = 'SAMPLE'
    and therapy_type like 'SAMPLE%'
    and status like 'SAMPLE%'
    and note like 'SAMPLE%'
  );

drop policy if exists "sample billing read" on public.sample_billing_records;
drop policy if exists "sample billing insert" on public.sample_billing_records;
create policy "sample billing read" on public.sample_billing_records
  for select to anon using (data_origin = 'SAMPLE');
create policy "sample billing insert" on public.sample_billing_records
  for insert to anon with check (
    data_origin = 'SAMPLE'
    and item_name like 'SAMPLE%'
    and payment_status like 'SAMPLE%'
    and note like 'SAMPLE%'
  );

drop policy if exists "sample export files read" on public.sample_export_files;
drop policy if exists "sample export files insert" on public.sample_export_files;
create policy "sample export files read" on public.sample_export_files
  for select to anon using (data_origin = 'SAMPLE');
create policy "sample export files insert" on public.sample_export_files
  for insert to anon with check (
    data_origin = 'SAMPLE'
    and file_name like 'SAMPLE%'
    and storage_bucket = 'sample-exports'
    and storage_path like 'SAMPLE/%'
    and created_by like 'SAMPLE%'
    and last_edited_by like 'SAMPLE%'
    and note like 'SAMPLE%'
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sample-exports',
  'sample-exports',
  false,
  5242880,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

drop policy if exists "sample export objects read" on storage.objects;
drop policy if exists "sample export objects insert" on storage.objects;
create policy "sample export objects read" on storage.objects
  for select to anon using (
    bucket_id = 'sample-exports' and name like 'SAMPLE/%'
  );
create policy "sample export objects insert" on storage.objects
  for insert to anon with check (
    bucket_id = 'sample-exports' and name like 'SAMPLE/%'
  );

-- 웹 화면에서 SAMPLE 입력·엑셀 보관함 변경을 즉시 다시 읽기 위한 구독 대상
alter publication supabase_realtime add table
  public.sample_therapy_schedule_entries,
  public.sample_billing_records,
  public.sample_export_files;

comment on table public.sample_therapy_schedule_entries is 'SAMPLE/MOCKUP physical therapy schedule entries only';
comment on table public.sample_billing_records is 'SAMPLE/MOCKUP billing records only';
comment on table public.sample_export_files is 'SAMPLE/MOCKUP Excel file catalogue only';

commit;
