# Database schema

Supabase project ref `bmaclttadutadjsmdcgd` (PostgreSQL 17.12). The schema is
defined only by the SQL files in [`supabase/migrations/`](../supabase/migrations),
applied in filename order with the Supabase CLI, which records each version in
the project's migration history.

**Status:** all four migrations applied to the live project on 2026-12-14
(`npx supabase@3.6.0 migration list --remote=bmaclttadutadjsmdcgd` shows them).
New schema changes go in new migration files; never edit an applied one.

| Migration | Creates |
| --- | --- |
| `20261214120000_profiles_and_shared_functions.sql` | `set_updated_at()` trigger helper, `profiles`, sign-up trigger `on_auth_user_created` |
| `20261214120100_profile_details.sql` | `education`, `experience`, `skills`, `user_preferences` |
| `20261214120200_resumes_and_storage.sql` | `resumes`, private Storage bucket `resumes`, 4 Storage policies |
| `20261214120300_job_applications_and_answers.sql` | `job_applications`, `application_answers` |

Migrations only create objects. None contains `DROP`, `TRUNCATE`, `DELETE FROM`
or `ALTER` of an existing table; re-running one fails instead of overwriting.

## Access model

| Who | How they connect | What they can do |
| --- | --- | --- |
| Visitor, not signed in | role `anon` (publishable key, no session) | Nothing: all table privileges revoked |
| Signed-in user | role `authenticated` (publishable key + their access token) | Read/write **only rows where the owner is `auth.uid()`** (RLS) |
| ApplyMate backend admin tasks | role `service_role` (secret key, server-only) | Everything (bypasses RLS). Never sent to a browser or the extension |
| Supabase Auth | `supabase_auth_admin` | Inserting into `auth.users` fires the profile trigger |

Every table has Row Level Security enabled with owner-only policies, written
as `(select auth.uid()) = user_id` (Supabase's recommended, cached form).
`profiles` has no DELETE policy: a profile disappears only when its auth user
is deleted.

## Relationships

```text
auth.users (Supabase Auth)
  │ 1:1  profiles.id              (cascade delete)
  │ 1:N  education.user_id        (cascade delete)
  │ 1:N  experience.user_id       (cascade delete)
  │ 1:N  skills.user_id           (cascade delete)
  │ 1:1  user_preferences.user_id (cascade delete, unique)
  │ 1:N  resumes.user_id          (cascade delete) ── file in storage: resumes/<user_id>/...
  │ 1:N  job_applications.user_id (cascade delete)
  │ 1:N  application_answers.user_id (cascade delete)
  │
job_applications (id, user_id) ──< application_answers (application_id, user_id)
      deleting an application keeps its answers and sets application_id to NULL;
      the two-column key means an answer can only point at its OWN user's application.
```

## Tables

All tables have `created_at` and `updated_at` (`timestamptz`, default `now()`;
`updated_at` maintained by the `set_updated_at` trigger), except `resumes`,
which uses `upload_date` in place of `created_at`. Primary keys are UUIDs.

### profiles (one per user)

| Column | Type | Rules |
| --- | --- | --- |
| `id` | uuid PK | = `auth.users.id` |
| `full_name` | text | ≤ 200 |
| `email` | text | ≤ 320, contains `@`. Copied from sign-in email at registration; editable contact email |
| `phone` | text | ≤ 30 |
| `date_of_birth` | date | optional, ≥ 1900-01-01 |
| `location` | text | ≤ 200 |
| `linkedin_url`, `github_url`, `portfolio_url` | text | must start with `http://` or `https://`, ≤ 500 |
| `current_ctc`, `expected_ctc` | numeric(14,2) | ≥ 0. **Annual amount** in `salary_currency` (450000 = 4.5 LPA) |
| `salary_currency` | text | ISO code, default `INR` |
| `total_experience` | numeric(4,1) | **years**, 0–60 |
| `notice_period` | smallint | **days**, 0–365 (0 = immediate joiner) |
| `professional_summary` | text | ≤ 5000 |

Created automatically by `public.handle_new_user()` when a user signs up
(SECURITY DEFINER, `search_path` pinned, not callable through the API).

### education

`degree` (required), `specialization`, `institution` (required),
`graduation_year` (1950–2100), `cgpa` numeric(5,2) 0–100 (CGPA or percentage as
the user states it). Index: `user_id`.

### experience

`company_name`, `designation`, `start_date` required; `employment_type` one of
`full_time, part_time, internship, contract, freelance, temporary`;
`end_date`, `description` (≤ 5000), `is_current`. Rules: `end_date ≥ start_date`;
a current job has no `end_date`. Index: `(user_id, start_date desc)`.

### skills

`skill_name` (required, ≤ 100), `proficiency_level` one of
`beginner, intermediate, advanced, expert`, `category` (≤ 50, free text).
Unique per user ignoring case and surrounding spaces.

### user_preferences (at most one per user)

`preferred_roles`, `preferred_locations` (text arrays, ≤ 20 each),
`preferred_work_mode` ⊆ `{onsite, remote, hybrid}`,
`preferred_employment_type` ⊆ the employment types above,
`preferred_salary` (annual, in `profiles.salary_currency`).

### resumes

`file_name`, `storage_path` (unique, must be `<user_id>/...`), `extracted_text`
(≤ 200,000 chars), `parsed_data` (JSON object), `upload_date`, `is_active`.
At most one active resume per user. Index: `(user_id, upload_date desc)`.

### job_applications

`company_name`, `job_title` required; `job_description`, `job_url`
(http/https), `application_platform` one of
`linkedin, naukri, company_website, ats, job_board, referral, other`,
`application_status` (default `saved`) one of
`saved, in_progress, applied, interview, selected, rejected, withdrawn`,
`application_date`, `location`, `interview_date`, `notes`, `follow_up_date`.

Rule: statuses `applied, interview, selected, rejected` require
`application_date` — an application is "Applied" only once the user confirms
when they submitted it.

Indexes: `(user_id, created_at desc)`, `(user_id, application_status)`,
`(user_id, follow_up_date)` where set.

### application_answers

`question` (required), `generated_answer`, `approved_answer`, `approved_at`,
`source_type` one of `profile` (copied from profile), `ai` (Gemini draft),
`voice` (dictated), `manual` (typed); optional `application_id`.
Rule: `approved_answer` and `approved_at` are set together (NULL = not approved).

## Storage

| Bucket | Public | Max size | Types | Path |
| --- | --- | --- | --- | --- |
| `resumes` | no | 5 MB | `application/pdf` | `<user_id>/<file>` |

Policies on `storage.objects` allow a signed-in user to read, upload, replace
and delete only inside the folder named after their own user id.

## Deleting an account

Deleting the auth user removes every row the user owns in all 8 tables
(`on delete cascade`). Two things sit outside that cascade:

- **Resume files in Storage.** Supabase refuses to delete a user who still
  owns Storage objects, so the account-deletion flow must first remove the
  user's files through the Storage API, then delete the auth user.
- **Answers whose application is deleted** (while the account remains) are
  kept and unlinked (`application_id` set to NULL), so approved answers stay
  reusable.

## Testing

- **Offline** (no Docker, never touches the live project):
  `cd supabase/tests; npm install; npm test` — applies the migrations to
  PostgreSQL (PGlite) with a stand-in for Supabase's roles, `auth` and
  `storage`, then runs 106 checks.
- **Live** (after the migrations are applied):
  `cd backend; .venv\Scripts\python -m scripts.verify_database` — creates two
  temporary users, checks isolation through the real APIs, and deletes them.
