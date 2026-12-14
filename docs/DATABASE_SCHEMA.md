# Database schema

**Status:** not started. The schema is designed and migrated in Phase 2.

Supabase project ref: `bmaclttadutadjsmdcgd`. All tables live in Supabase
PostgreSQL and will be created by SQL migration files kept in this repository.

Planned tables: `profiles`, `education`, `experience`, `skills`, `resumes`,
`job_applications`, `application_answers`, `user_preferences`. Every table
gets UUID primary keys, a link to the owning `auth.users` id, and Row Level
Security so each user can read and change only their own rows. Resume files go
in a private Supabase Storage bucket with per-user folder policies.
