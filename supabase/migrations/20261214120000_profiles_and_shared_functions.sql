-- ApplyMate AI - migration 1 of 4: shared helper and the profiles table.
--
-- Creates new objects only. No DROP, TRUNCATE, DELETE or ALTER of existing
-- objects. Safe to review line by line.
--
-- Access model used by every ApplyMate table:
--   * Row Level Security is on; a signed-in user (role "authenticated") can
--     only see and change rows whose owner is auth.uid().
--   * The "anon" role (not signed in) gets no table privileges at all.
--   * "service_role" (backend secret key, server-side only) keeps full access.

-- ---------------------------------------------------------------------------
-- Helper: keep updated_at current on every UPDATE.
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Only ever called by triggers; not callable through the API.
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles: one row per user, keyed by the Supabase Auth user id.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  full_name            text check (char_length(full_name) <= 200),
  email                text check (char_length(email) <= 320 and email ~ '^[^@\s]+@[^@\s]+$'),
  phone                text check (char_length(phone) <= 30),
  date_of_birth        date check (date_of_birth >= date '1900-01-01'),
  location             text check (char_length(location) <= 200),
  linkedin_url         text check (linkedin_url ~* '^https?://' and char_length(linkedin_url) <= 500),
  github_url           text check (github_url ~* '^https?://' and char_length(github_url) <= 500),
  portfolio_url        text check (portfolio_url ~* '^https?://' and char_length(portfolio_url) <= 500),
  current_ctc          numeric(14, 2) check (current_ctc >= 0),
  expected_ctc         numeric(14, 2) check (expected_ctc >= 0),
  salary_currency      text not null default 'INR' check (salary_currency ~ '^[A-Z]{3}$'),
  total_experience     numeric(4, 1) check (total_experience between 0 and 60),
  notice_period        smallint check (notice_period between 0 and 365),
  professional_summary text check (char_length(professional_summary) <= 5000),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.profiles is 'Personal and professional details used to fill application forms. One row per auth user.';
comment on column public.profiles.email is 'Contact email for applications. Copied from the sign-in email at registration; the user may change it.';
comment on column public.profiles.current_ctc is 'Current annual cost to company in salary_currency, e.g. 450000 = 4.5 LPA.';
comment on column public.profiles.expected_ctc is 'Expected annual cost to company in salary_currency, e.g. 450000 = 4.5 LPA.';
comment on column public.profiles.salary_currency is 'ISO 4217 currency code for current_ctc, expected_ctc and preferred_salary.';
comment on column public.profiles.total_experience is 'Total professional experience in years, e.g. 2.5.';
comment on column public.profiles.notice_period is 'Notice period in days. 0 means the user can join immediately.';

create trigger set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy "profiles: users read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: users create their own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles: users update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No delete policy: a profile is removed only when its auth user is deleted.

revoke all on table public.profiles from anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

-- ---------------------------------------------------------------------------
-- Create a profile automatically when a user registers.
-- SECURITY DEFINER so it can insert past RLS; search_path is pinned so it
-- cannot be hijacked by objects in other schemas.
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    case when new.email ~ '^[^@\s]+@[^@\s]+$' and char_length(new.email) <= 320 then new.email end,
    left(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 200)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles for anyone who registered before this migration (adds rows only).
insert into public.profiles (id, email)
select u.id,
       case when u.email ~ '^[^@\s]+@[^@\s]+$' and char_length(u.email) <= 320 then u.email end
from auth.users as u
on conflict (id) do nothing;
