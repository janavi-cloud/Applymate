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
| React web app (`frontend/`) | Sign-in, profile, resume review, AI answers, voice, tracker | Sign-in pages and a first dashboard (Phase 4); setup check page in development |
| FastAPI (`backend/`) | Verifies Supabase tokens, owns all private data access, calls Gemini | 32 endpoints (Phase 3), see [API_DOCUMENTATION.md](API_DOCUMENTATION.md) |
| Supabase | Postgres with RLS, Auth, resume Storage | Schema migrations in `supabase/migrations/` (Phase 2) |
| Gemini | Question analysis and answer drafting from verified profile data | First version behind `/api/ai/*` (Phase 3, tested offline with a mocked Gemini; real-call verification open, Known Issue #18); refined in Phase 7 |
| Chrome extension (`chrome-extension/`) | Detects fields, shows mappings, fills approved values | Manifest only |

## Request flow

1. The web app signs the user in with Supabase Auth and receives an access token
   (see "Sign-in in the web app" below).
2. `frontend/src/services/api.js` sends it as `Authorization: Bearer <token>`.
   On a 401 it refreshes the session once and retries once; if that fails too,
   it signs out of this browser and shows the sign-in page.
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

## Sign-in in the web app (Phase 4)

- **Supabase Auth does the accounts.** The browser talks to Supabase through
  `supabase-js` (publishable key only). Passwords go straight to Supabase,
  which stores only hashes; the app never stores or logs them.
- **Email links** (registration and password reset) point to
  `/auth/confirm?token_hash=…&type=email|recovery`. That page first removes the
  token from the address bar and history, then asks Supabase to check it. A
  link works once, on any device. No access token is ever put in a URL;
  the client uses `flowType: 'pkce'`, which refuses tokens in URL fragments.
  Details: [PHASE_4_PLAN.md §19](PHASE_4_PLAN.md#19-email-links-in-detail-decision-1a).
- **Session:** saved by `supabase-js` in `localStorage` and refreshed
  automatically, so it survives reloads and is shared by the browser's tabs.
  Signing out (this browser only) deletes it, revokes its refresh token, and
  signs out the other tabs too.
- **State:** `AuthProvider` follows Supabase's auth events and exposes
  `useAuth()`: `loading`, `signedIn`, `signedOut` or `unconfigured`.
- **Routes:** `ProtectedRoute` sends signed-out visitors to
  `/login?next=<page>`; `PublicOnlyRoute` keeps signed-in users off the
  sign-in pages; `next` can only point inside the app.

| Route | Page | Who |
| --- | --- | --- |
| `/` | Redirect to `/dashboard` or `/login` | Everyone |
| `/login`, `/register`, `/forgot-password` | Sign in, register, ask for a reset link | Signed out |
| `/check-email` | "Check your email", resend | Everyone |
| `/auth/confirm` | Checks an email link | Everyone |
| `/reset-password` | Choose a new password (only right after a reset link) | Signed in by a reset link |
| `/dashboard` | Welcome, profile, profile completion | Signed in |
| `/profile` | My profile: personal information, salary and notice period, links | Signed in |
| `/profile/education`, `/profile/experience`, `/profile/skills` | Add, edit and delete records | Signed in |
| `/profile/preferences` | Job preferences | Signed in |
| `/setup` | Setup check | Development builds only |

## Profile pages in the web app (Phase 5)

- **All data through FastAPI.** The profile pages call only the Phase 3
  endpoints (`/api/profile/me`, `/api/profile/preferences`, `/api/education`,
  `/api/experience`, `/api/skills`, `/api/dashboard/stats`), through
  `services/profileService.js` and the API client, which adds the user's
  access token. The browser never reads or writes Supabase tables directly;
  the backend scopes every query to the token's user and RLS applies as well.
- **Nothing identifies the user in a request body.** Each endpoint accepts
  only the fields its form edits (an allow-list in `profileService.js`); the
  API refuses unknown fields too.
- **Partial updates.** Profile and preference forms send only the fields that
  changed; record edits send every editable field (so the experience dates
  are checked together). Lists reload from the API after every change.
- **Completion** comes from `GET /api/dashboard/stats` (never computed in the
  browser). Missing items link to where they are fixed, by their label.
- **Unsaved changes** (`hooks/useUnsavedChangesGuard.js` in `AppLayout`):
  forms report unsaved edits; in-app links, back/forward and Sign out then ask
  "Leave without saving?", and reloading or closing the tab shows the
  browser's own warning.
- **Contact email:** the profile's email is the contact address used in
  applications. It is separate from the sign-in email, which the profile
  pages never change.

## Frontend layout (`frontend/src/`)

```text
main.jsx, router.jsx, routes.jsx   app start; route table (shared with tests)
context/        AuthProvider and its context; unsavedChanges (forms report unsaved edits)
hooks/          useAuth, useForm, useApiResource, useRecordList (list + add/edit/delete),
                useUnsavedChangesGuard, useHashFocus
services/       supabaseClient, authService (all Supabase Auth calls), authErrors
                (safe messages), passwordRecovery (reset flag), api (Axios),
                systemStatus (setup page), profileService (all profile API calls),
                apiErrors (API errors to field messages)
utils/          validation (form rules), redirect (safe ?next=), profileValidation,
                profileFormat (money, dates, form <-> API values), profileOptions
components/     route guards, form fields (input, select, textarea, checkbox,
                checkbox group, list), alerts, buttons, loaders, RecordList,
                ProfileCompletion, confirm and unsaved-changes prompts
layouts/        AuthLayout (auth pages), AppLayout (signed-in shell, replaced in Phase 9),
                ProfileLayout (profile section navigation and completion meter)
pages/          one file per route; pages/profile/ for the profile pages and their forms
test/           test setup (network blocked), fake Supabase, fake API (stateful
                profile API per user), render helper
```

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
