-- CareFlow Google Identity Platform + campus PostgreSQL account profile schema.
-- Idempotent and non-destructive: existing account mappings are preserved.

create table if not exists public.profiles (
  id text primary key,
  display_name text not null,
  username text not null,
  role text not null default 'member'
    check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_unique
  on public.profiles (lower(username));

alter table public.auth_usernames
  alter column username_normalized set not null;
