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
| FastAPI (`backend/`) | Verifies Supabase tokens, owns all private data access, calls Gemini | 32 endpoints (Phase 3), see [API_DOCUMENTATION.md](API_DOCUMENTATION.md) |
| Supabase | Postgres with RLS, Auth, resume Storage | Schema migrations in `supabase/migrations/` (Phase 2) |
| Gemini | Question analysis and answer drafting from verified profile data | First version behind `/api/ai/*` (Phase 3, tested offline with a mocked Gemini; real-call verification open, Known Issue #18); refined in Phase 7 |
| Chrome extension (`chrome-extension/`) | Detects fields, shows mappings, fills approved values | Manifest only |

## Request flow

1. The web app signs the user in with Supabase Auth and receives an access token.
2. `frontend/src/services/api.js` sends it as `Authorization: Bearer <token>`.
3. FastAPI verifies the token **locally** with the project's public ES256 key
   (JWKS, cached 10 minutes): signature, algorithm, key id, expiry, issuer,
   audience and role. The user id comes only from the token; an `id` or
   `user_id` in a request body is rejected.
4. FastAPI talks to Supabase **as that user**: it creates a Supabase client
   carrying the user's token, so Row Level Security applies to every query.
   Every query is also filtered by the user's id (three layers: the API's own
   filters, RLS, and Storage policies on `{user_id}/` folders). The secret
   service-role key is never used to serve a request.
5. The extension never receives Supabase or Gemini keys. It gets a short-lived
   extension session from the backend after the user approves it (Phase 10).

## Backend layout (`backend/app/`)

```text
main.py             app factory: routers, middleware, shared services on app.state
config.py           settings from the environment (.env locally)
errors.py           AppError types and handlers -> {"detail", "code", "request_id"}
dependencies.py     get_current_user (token check), get_repository, rate limits
middleware/         request id + log line + safe 500; body size limit (1 MB, 5 MB uploads)
routes/             one module per area; thin: validate, call a service, return
schemas/            Pydantic request/response models (unknown fields rejected)
services/           token_verifier, profile, resume (PyMuPDF), autofill and
                    field_rules, voice, answer (prompts) and gemini_service
database/           supabase_client (per-user client, shared connection pool),
                    repository (every query scoped to the user), error translation
utils/              text helpers, in-memory per-user rate limiter
```

- Routes are plain `def` functions, so FastAPI runs them in a thread pool and
  the blocking Supabase/Gemini SDK calls do not stall other requests.
- One `httpx` connection pool is shared by all per-user Supabase clients
  (headers are per request, so tokens never mix). Timeout 30 s (5 s connect).
- Gemini is called with one attempt, a 45 s timeout, `thinking_level=LOW`, and
  output constrained to a JSON schema that is validated again on arrival.
- Tests swap the services on `app.state` (token verifier keys, repository,
  Gemini) for in-memory fakes, so the whole suite runs offline.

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
