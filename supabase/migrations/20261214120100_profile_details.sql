-- ApplyMate AI - migration 2 of 4: education, experience, skills, preferences.
--
-- Creates new objects only. Every table is owned by one auth user through
-- user_id, has Row Level Security, and is invisible to the "anon" role.

-- ---------------------------------------------------------------------------
-- education
-- ---------------------------------------------------------------------------
create table public.education (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  degree          text not null check (char_length(btrim(degree)) between 1 and 200),
  specialization  text check (char_length(specialization) <= 200),
  institution     text not null check (char_length(btrim(institution)) between 1 and 300),
  graduation_year smallint check (graduation_year between 1950 and 2100),
  cgpa            numeric(5, 2) check (cgpa between 0 and 100),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on column public.education.cgpa is 'Grade as the user states it: CGPA on a 10 or 4 point scale, or a percentage.';

create index education_user_id_idx on public.education (user_id);

-- ---------------------------------------------------------------------------
-- experience
-- ---------------------------------------------------------------------------
create table public.experience (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  company_name    text not null check (char_length(btrim(company_name)) between 1 and 200),
  designation     text not null check (char_length(btrim(designation)) between 1 and 200),
  employment_type text check (employment_type in
                    ('full_time', 'part_time', 'internship', 'contract', 'freelance', 'temporary')),
  start_date      date not null,
  end_date        date,
  description     text check (char_length(description) <= 5000),
  is_current      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint experience_end_after_start_check check (end_date is null or end_date >= start_date),
  constraint experience_current_has_no_end_check check (not (is_current and end_date is not null))
);

create index experience_user_id_start_date_idx on public.experience (user_id, start_date desc);

-- ---------------------------------------------------------------------------
-- skills
-- ---------------------------------------------------------------------------
create table public.skills (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  skill_name        text not null check (char_length(btrim(skill_name)) between 1 and 100),
  proficiency_level text check (proficiency_level in ('beginner', 'intermediate', 'advanced', 'expert')),
  category          text check (char_length(category) <= 50),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- One entry per skill per user, ignoring case and surrounding spaces.
create unique index skills_user_id_skill_name_key on public.skills (user_id, lower(btrim(skill_name)));

-- ---------------------------------------------------------------------------
-- user_preferences: at most one row per user.
-- ---------------------------------------------------------------------------
create table public.user_preferences (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null unique references auth.users (id) on delete cascade,
  preferred_roles           text[] not null default '{}' check (cardinality(preferred_roles) <= 20),
  preferred_locations       text[] not null default '{}' check (cardinality(preferred_locations) <= 20),
  preferred_work_mode       text[] not null default '{}'
                              check (preferred_work_mode <@ array['onsite', 'remote', 'hybrid']::text[]),
  preferred_salary          numeric(14, 2) check (preferred_salary >= 0),
  preferred_employment_type text[] not null default '{}'
                              check (preferred_employment_type <@ array['full_time', 'part_time', 'internship',
                                                                         'contract', 'freelance', 'temporary']::text[]),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

comment on column public.user_preferences.preferred_salary is 'Preferred annual salary, in profiles.salary_currency.';

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger set_updated_at before update on public.education
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.experience
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.skills
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security: owners only.
-- ---------------------------------------------------------------------------
alter table public.education enable row level security;
alter table public.experience enable row level security;
alter table public.skills enable row level security;
alter table public.user_preferences enable row level security;

create policy "education: owners read" on public.education
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "education: owners insert" on public.education
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "education: owners update" on public.education
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "education: owners delete" on public.education
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "experience: owners read" on public.experience
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "experience: owners insert" on public.experience
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "experience: owners update" on public.experience
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "experience: owners delete" on public.experience
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "skills: owners read" on public.skills
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "skills: owners insert" on public.skills
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "skills: owners update" on public.skills
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "skills: owners delete" on public.skills
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "user_preferences: owners read" on public.user_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_preferences: owners insert" on public.user_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_preferences: owners update" on public.user_preferences
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "user_preferences: owners delete" on public.user_preferences
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Privileges: nothing for anon, CRUD for signed-in users (RLS filters rows).
-- ---------------------------------------------------------------------------
revoke all on table public.education, public.experience, public.skills, public.user_preferences
  from anon, authenticated;
grant select, insert, update, delete
  on table public.education, public.experience, public.skills, public.user_preferences
  to authenticated;
grant all on table public.education, public.experience, public.skills, public.user_preferences
  to service_role;
