# Architecture

```text
                  USER
                    |
          ----------------------
          |                    |
          v                    v
    REACT DASHBOARD      CHROME EXTENSION
      (Vercel)           (Manifest V3)
          |                    |
          v                    v
             FASTAPI BACKEND
                (Railway)
                    |
       ----------------------------
       |             |            |
       v             v            v
   SUPABASE       GEMINI API   SPEECH
   Auth, Postgres,             (browser Web
   Storage                     Speech API)
```

## Components

| Component | Responsibility | Status |
| --- | --- | --- |
| React web app (`frontend/`) | Sign-in, profile, resume review, AI answers, voice, tracker | Setup check page only |
| FastAPI (`backend/`) | Verifies Supabase tokens, owns all private data access, calls Gemini | `/health`, `/ready` |
| Supabase | Postgres with RLS, Auth, resume Storage | Schema migrations in `supabase/migrations/` (Phase 2) |
| Gemini | Question analysis and answer drafting from verified profile data | Phase 7 |
| Chrome extension (`chrome-extension/`) | Detects fields, shows mappings, fills approved values | Manifest only |

## Request flow (from Phase 3 on)

1. The web app signs the user in with Supabase Auth and receives an access token.
2. `frontend/src/services/api.js` sends it as `Authorization: Bearer <token>`.
3. FastAPI verifies the token and takes the user id from it. A `user_id` sent by
   the browser is never trusted.
4. FastAPI reads and writes Supabase on that user's behalf; RLS is a second
   line of defence.
5. The extension never receives Supabase or Gemini keys. It gets a short-lived
   extension session from the backend after the user approves it (Phase 10).

## Where each secret lives

| Value | Backend | Frontend | Extension |
| --- | --- | --- | --- |
| Supabase URL | yes | yes | no |
| Supabase anon / publishable key | yes | yes (public by design) | no |
| Supabase service-role / secret key | **yes, only here** | never | never |
| Gemini API key | **yes, only here** | never | never |

## Configuration

`backend/app/config.py` loads settings from the environment (or
`backend/.env` locally). With `APP_ENV=production` the API refuses to start if
a required variable is missing; in development it starts and logs a warning,
and `/ready` lists what is missing.
