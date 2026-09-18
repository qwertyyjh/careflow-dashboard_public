-- CareFlow SAMPLE/MOCKUP 의사·간호사 입력 및 표시 순서 관리
-- 실직원 데이터에는 적용하지 않는다.

begin;

alter table public.staff
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists display_order integer not null default 1000;

with ranked as (
  select
    id,
    row_number() over (order by display_order, display_name, created_at, id)::integer as next_display_order
  from public.staff
  where data_origin = 'SAMPLE'
)
update public.staff person
set display_order = ranked.next_display_order
from ranked
where person.id = ranked.id
  and person.display_order = 1000;

create index if not exists staff_sample_display_order_idx
  on public.staff (data_origin, display_order, display_name);

grant insert, update on public.staff to authenticated;

drop policy if exists "sample mockup anon insert staff" on public.staff;
create policy "sample mockup authenticated insert staff" on public.staff
  for insert to authenticated
  with check (
    (select private.is_admin())
    and
    data_origin = 'SAMPLE'
    and display_name like 'SAMPLE%'
    and role in ('의사', '간호사')
    and display_order between 1 and 9999
  );

drop policy if exists "sample mockup authenticated update staff" on public.staff;
create policy "sample mockup authenticated update staff" on public.staff
  for update to authenticated
  using (data_origin = 'SAMPLE')
  with check (
    (select private.is_admin())
    and
    data_origin = 'SAMPLE'
    and display_name like 'SAMPLE%'
    and role in ('의사', '간호사')
    and display_order between 1 and 9999
  );

comment on column public.staff.display_order is
  'SAMPLE/MOCKUP staff list ordering only';

commit;
