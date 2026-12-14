-- ApplyMate AI - migration 4 of 4: application tracker and saved answers.
--
-- Creates new objects only.

-- ---------------------------------------------------------------------------
-- job_applications
-- ---------------------------------------------------------------------------
create table public.job_applications (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  company_name         text not null check (char_length(btrim(company_name)) between 1 and 200),
  job_title            text not null check (char_length(btrim(job_title)) between 1 and 200),
  job_description      text check (char_length(job_description) <= 50000),
  job_url              text check (job_url ~* '^https?://' and char_length(job_url) <= 2000),
  application_platform text check (application_platform in
                         ('linkedin', 'naukri', 'company_website', 'ats', 'job_board', 'referral', 'other')),
  application_date     date,
  application_status   text not null default 'saved' check (application_status in
                         ('saved', 'in_progress', 'applied', 'interview', 'selected', 'rejected', 'withdrawn')),
  location             text check (char_length(location) <= 200),
  interview_date       timestamptz,
  notes                text check (char_length(notes) <= 10000),
  follow_up_date       date,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- Lets application_answers prove an application belongs to the same user.
  constraint job_applications_id_user_id_key unique (id, user_id),
  -- "Applied" (and later stages) only once the user has confirmed a date.
  constraint job_applications_submitted_has_date_check check (
    application_status not in ('applied', 'interview', 'selected', 'rejected')
    or application_date is not null
  )
);

comment on column public.job_applications.application_date is 'Date the user confirmed they submitted the application. Required from status "applied" on.';

create index job_applications_user_id_created_at_idx on public.job_applications (user_id, created_at desc);
create index job_applications_user_id_status_idx on public.job_applications (user_id, application_status);
create index job_applications_user_id_follow_up_idx on public.job_applications (user_id, follow_up_date)
  where follow_up_date is not null;

-- ---------------------------------------------------------------------------
-- application_answers: questions met on forms and the answers given.
-- An answer may stand alone (reusable) or belong to one of the SAME user's
-- applications; deleting that application keeps the answer and unlinks it.
-- ---------------------------------------------------------------------------
create table public.application_answers (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  application_id   uuid,
  question         text not null check (char_length(btrim(question)) between 1 and 2000),
  generated_answer text check (char_length(generated_answer) <= 10000),
  approved_answer  text check (char_length(approved_answer) <= 10000),
  approved_at      timestamptz,
  source_type      text not null check (source_type in ('profile', 'ai', 'voice', 'manual')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint application_answers_application_same_user_fkey
    foreign key (application_id, user_id)
    references public.job_applications (id, user_id)
    on delete set null (application_id),
  constraint application_answers_approval_check
    check ((approved_answer is null) = (approved_at is null))
);

comment on column public.application_answers.source_type is
  'profile = copied from saved profile; ai = drafted by Gemini; voice = dictated by the user; manual = typed by the user.';
comment on column public.application_answers.approved_answer is 'Text the user approved for filling. NULL until approved.';

create index application_answers_user_id_created_at_idx on public.application_answers (user_id, created_at desc);
create index application_answers_application_id_idx on public.application_answers (application_id)
  where application_id is not null;

-- ---------------------------------------------------------------------------
-- updated_at triggers, Row Level Security and privileges
-- ---------------------------------------------------------------------------
create trigger set_updated_at before update on public.job_applications
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.application_answers
  for each row execute function public.set_updated_at();

alter table public.job_applications enable row level security;
alter table public.application_answers enable row level security;

create policy "job_applications: owners read" on public.job_applications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "job_applications: owners insert" on public.job_applications
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "job_applications: owners update" on public.job_applications
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "job_applications: owners delete" on public.job_applications
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "application_answers: owners read" on public.application_answers
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "application_answers: owners insert" on public.application_answers
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "application_answers: owners update" on public.application_answers
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "application_answers: owners delete" on public.application_answers
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on table public.job_applications, public.application_answers from anon, authenticated;
grant select, insert, update, delete on table public.job_applications, public.application_answers to authenticated;
grant all on table public.job_applications, public.application_answers to service_role;
