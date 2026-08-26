-- Dashboard2 관리자·가입 허용 목록 보안 구성
-- Supabase 프로젝트: radwgghzhfumkxlsgpvu

alter table public.profiles
  add column if not exists role text not null default 'member';

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('member', 'admin'));

create table if not exists public.signup_allowlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint signup_allowlist_email_format check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$')
);

create unique index if not exists signup_allowlist_email_lower_unique
  on public.signup_allowlist (lower(email));

insert into public.signup_allowlist (email, active)
values ('yangjeehoo0925@gmail.com', true)
on conflict ((lower(email))) do update set active = true;

create schema if not exists private;

create or replace function private.is_admin()
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

create or replace function public.is_email_allowed(candidate_email text)
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select lower(btrim(coalesce(candidate_email, ''))) = 'yangjeehoo0925@gmail.com'
    or exists (
      select 1 from public.signup_allowlist
      where active and lower(email) = lower(btrim(coalesce(candidate_email, '')))
    );
$$;

revoke all on function public.is_email_allowed(text) from public;
grant execute on function public.is_email_allowed(text) to anon, authenticated;

alter table public.signup_allowlist enable row level security;
revoke all on public.signup_allowlist from anon, authenticated;
grant select, insert, update, delete on public.signup_allowlist to authenticated;

drop policy if exists "admin manage signup allowlist" on public.signup_allowlist;
create policy "admin manage signup allowlist" on public.signup_allowlist
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create or replace function private.enforce_signup_allowlist()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_catalog
as $$
begin
  if not public.is_email_allowed(new.email) then
    raise exception 'SIGNUP_EMAIL_NOT_ALLOWED';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_signup_allowlist on auth.users;
create trigger enforce_signup_allowlist
  before insert on auth.users
  for each row execute function private.enforce_signup_allowlist();

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.profiles (id, display_name, username, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1), 'CareFlow 사용자'),
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    case when lower(new.email) = 'yangjeehoo0925@gmail.com' then 'admin' else 'member' end
  )
  on conflict (id) do update
    set display_name = excluded.display_name,
        username = excluded.username,
        role = case when lower(new.email) = 'yangjeehoo0925@gmail.com' then 'admin' else public.profiles.role end,
        updated_at = now();
  return new;
end;
$$;

create or replace function private.prevent_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_catalog
as $$
begin
  if old.role is distinct from new.role and not private.is_admin() then
    raise exception 'PROFILE_ROLE_CHANGE_NOT_ALLOWED';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_profile_role_change on public.profiles;
create trigger prevent_profile_role_change
  before update on public.profiles
  for each row execute function private.prevent_profile_role_change();

comment on table public.signup_allowlist is 'Dashboard2 가입 허용 이메일 목록. 관리자만 RLS로 관리.';

-- Defense in depth: regular users may edit their own profile metadata, but
-- cannot insert or promote a profile to the admin role. The trigger above
-- remains the authoritative protection for role changes.
drop policy if exists "dashboard2 profiles insert own" on public.profiles;
create policy "dashboard2 profiles insert own" on public.profiles
  for insert to authenticated
  with check (
    (select auth.uid()) = id
    and ((select private.is_admin()) or role = 'member')
  );

drop policy if exists "dashboard2 profiles update own" on public.profiles;
create policy "dashboard2 profiles update own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check (
    (select auth.uid()) = id
    and ((select private.is_admin()) or role = 'member')
  );
