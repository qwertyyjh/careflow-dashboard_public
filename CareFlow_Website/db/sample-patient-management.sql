-- CareFlow SAMPLE/MOCKUP patient management
-- Adds deterministic list ordering and a reversible, audit-friendly deletion marker.
-- This file intentionally permits only SAMPLE/MOCKUP rows through RLS.

begin;

alter table public.patients
  add column if not exists display_order integer not null default 1000
    check (display_order between 1 and 9999),
  add column if not exists deleted_at timestamptz;

with ranked as (
  select
    id,
    row_number() over (
      order by
        room,
        coalesce(nullif(regexp_replace(bed, '\\D', '', 'g'), '')::integer, 999),
        created_at,
        id
    )::integer as next_display_order
  from public.patients
  where data_origin = 'SAMPLE'
)
update public.patients patient
set display_order = ranked.next_display_order
from ranked
where patient.id = ranked.id
  and patient.display_order = 1000;

create index if not exists patients_sample_active_display_order_idx
  on public.patients (data_origin, deleted_at, display_order, room, bed);

grant update on public.patients to anon;

drop policy if exists "sample mockup anon update patients" on public.patients;
create policy "sample mockup anon update patients"
  on public.patients
  for update to anon
  using (data_origin = 'SAMPLE')
  with check (
    data_origin = 'SAMPLE'
    and patient_code like 'SAMPLE%'
    and display_name like 'SAMPLE%'
    and ward like 'SAMPLE%'
    and room like 'SAMPLE%'
    and bed like 'SAMPLE%'
    and (emergency_note is null or emergency_note like 'SAMPLE%')
    and display_order between 1 and 9999
  );

comment on column public.patients.display_order is
  'SAMPLE/MOCKUP patient list ordering only';
comment on column public.patients.deleted_at is
  'SAMPLE/MOCKUP soft deletion marker; source history remains retained';

commit;
