# Progress

| # | Phase | Status |
| --- | --- | --- |
| 1 | Project initialization | **Complete and verified** (pushed to GitHub) |
| 2 | Supabase database design | **Complete and verified** (applied via Supabase CLI; 106/106 offline, 57/57 live; pushed to GitHub) |
| 3 | FastAPI backend | **Implemented and verified** (406/406 offline, 75/75 live API security test); committed locally, push awaiting approval. **Open:** real Gemini answer generation not verified (first real call timed out, HTTP 504) ([PHASE_3_PLAN.md](PHASE_3_PLAN.md)) |
| 4 | Authentication | Not started |
| 5 | Profile dashboard | Not started |
| 6 | Resume parser | Not started |
| 7 | Gemini integration | Not started |
| 8 | Voice assistant | Not started |
| 9 | React frontend | Not started |
| 10 | Chrome extension | Not started |
| 11 | Form detection and autofill | Not started |
| 12 | Website compatibility | Not started |
| 13 | Application tracker | Not started |
| 14 | Testing and bug fixing | Not started |
| 15 | Deployment and documentation | Not started |

---

## Phase 1 — Project initialization (2026-12-14)

### Starting point

- Local folder was a fresh clone of `github.com/janavi-cloud/Applymate`:
  `origin` set, branch `main`, no commits. The remote repository is empty.
  No existing code to preserve.
- Supabase project `bmaclttadutadjsmdcgd` is live (Auth health answers 401
  without a key).
- Tools: Python 3.11.5 and 3.13.7 (`py` launcher), Node.js 22.19.0,
  npm 10.8.1, Git 2.49.0. GitHub CLI is not installed (not needed).

### Completed

- **Frontend** (`frontend/`): Vite 8 + React 19 (JavaScript), Tailwind CSS 4,
  React Router 8, Supabase JS, Axios, Lucide icons, ESLint. Folders
  `components/ pages/ layouts/ services/ hooks/ context/ assets/`.
  - `services/supabaseClient.js`: Supabase client from env; `null` with a clear
    message when not configured.
  - `services/api.js`: Axios client for the backend; attaches the signed-in
    user's access token; readable error messages.
  - Setup-check page at `/` showing frontend config, backend `/health` and
    `/ready`, and Supabase reachability from the browser; 404 page.
- **Backend** (`backend/`): Python 3.11 venv; FastAPI app factory with CORS;
  settings loaded and validated from env (fails fast in production, warns in
  development; secrets hidden from repr); `GET /health`, `GET /ready` with a
  real Supabase connectivity check; pinned `requirements.txt` and
  `requirements-dev.txt`; `pytest.ini`; `.python-version` (3.11).
  Folders `routes/ services/ schemas/ database/ middleware/ utils/`.
- **Extension** (`chrome-extension/`): valid Manifest V3 `manifest.json` with
  no permissions, and a README describing the Phase 10 files.
- **Root**: `.gitignore` (ignores `.env`, venv, node_modules, builds,
  extension keys), `.gitattributes`, `.env.example`, `README.md`.
- **Local env files** (ignored by Git): `backend/.env` and `frontend/.env`
  created with the Supabase URL and local URLs filled in; keys left blank.
- **Docs**: PROJECT_PLAN, PROGRESS, ARCHITECTURE, DATABASE_SCHEMA (stub),
  API_DOCUMENTATION, TESTING_REPORT, KNOWN_ISSUES.

### Tests executed

See [TESTING_REPORT.md](TESTING_REPORT.md#phase-1--2026-12-14). Summary:
24/24 backend tests pass; lint clean; production build succeeds; both
servers start; browser end-to-end check passes for everything that does not
need a key.

### Fixed during the phase

- CORS: with `FRONTEND_URL=http://localhost:5173` set, opening the app at
  `http://127.0.0.1:5173` would have been blocked. Development now always allows
  both local Vite origins. Test added.

### Verification with real credentials (2026-12-14)

The user added keys to both `.env` files. All checks below were run locally
by scripts that never print key values. Details are in
[TESTING_REPORT.md](TESTING_REPORT.md#phase-1-verification-with-real-credentials--2026-12-14).

- **Env files:** backend has a Supabase *publishable* key as
  `SUPABASE_ANON_KEY` and a *secret* key as `SUPABASE_SERVICE_ROLE_KEY`;
  frontend has the same publishable key and nothing else secret.
- **Supabase:** Auth health OK with both the backend and frontend key; the
  Python SDK accepts the new key formats; the secret key can use the Auth admin
  API; the publishable key is refused admin access, so the keys are not swapped.
  The project currently has 0 users.
- **Gemini:** the key is accepted and can see 29 models. **`GEMINI_MODEL` set
  to `gemini-3.5-flash`** after real structured-JSON test calls (see the
  Gemini section of the testing report). `gemini-2.5-flash` is listed but
  refused for new users.
- **Servers:** `/health` 200; **`/ready` 200 `ready`** (configuration complete,
  Supabase connected); the setup page in a real browser shows
  **"Everything is connected."** (7 of 7 checks).
- **Tests:** 24/24 pytest, lint clean, build OK, npm audit 0, manifest valid.
- **Secrets:** `.env` files ignored by Git; the Phase 1 commit contains none of
  the real key values; the production frontend bundle contains the publishable
  key (expected) but not the secret key or the Gemini key.

### Fixed during verification

- A Vite dev server started earlier kept running after its task was stopped
  (Windows left the child `node` process alive), and Vite 8 refuses to start a
  second server for the same project. The orphaned process was identified by its
  command line and stopped; the restart then worked.

### GitHub

- First push failed (403): Git was signed in as `Janavit-24` without write
  access. After the user granted collaborator access, both Phase 1 commits
  (`5f0fb40`, `4a698f8`) were scanned again for secrets and pushed to `main`
  without force. GitHub's API shows both commits and all 55 files; the only
  env files on GitHub are the three `.env.example` templates.

---

## Phase 2 — Supabase database design (2026-12-14)

### Starting point (inspected, read-only)

Live project: no tables in `public`, no Storage buckets, 0 auth users.

### Done so far

- Four migrations in `supabase/migrations/` creating 8 tables, RLS (31 table
  policies), the private `resumes` bucket and 4 Storage policies, a sign-up
  trigger that creates each user's profile, and data rules (checks, unique
  indexes, owner-safe foreign key). Design in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
- Offline test harness `supabase/tests/` (PGlite, no Docker): **106/106 pass**.
- Live verification script `backend/scripts/verify_database.py` written and
  checked against the installed SDK (run after the migrations were applied;
  see "Live verification" below).

### Fixed during the phase

- Offline test "B hands own row to A" passed wrongly at first because the test
  used one `WITH ... INSERT ... UPDATE` statement, whose UPDATE cannot see the
  CTE's new row. Rewritten as two statements; RLS correctly refuses it.
- Live script: `expect_rows` did not execute its query, and an `updated_at`
  value was the text `now()`. Both fixed before any live run.

### Applying with the Supabase CLI (user chose option B for migration history)

- Supabase CLI **3.6.0** run as `npx supabase@3.6.0`. v3 differs from older
  guides: `db push` targets a *local* database unless `--remote` is given, and
  `init` writes `supabase/config.jsonc`.
- `supabase init` run locally (creates `supabase/config.jsonc`, `README.md`,
  `.gitignore`; `.temp/` is ignored). Migration files unchanged.
- Plan: user runs `login` and `link` in their own terminal; then read-only
  `migration list` and `db push --dry-run`; then, only after explicit approval,
  `db push --remote=bmaclttadutadjsmdcgd --skip-vault --yes`.

### Read-only pre-push checks (2026-12-14, user-approved)

- User logged in and linked; link points at `bmaclttadutadjsmdcgd`
  ("Applymate", PostgreSQL 17.12). The account also has a second project, so
  every command pins `--remote=bmaclttadutadjsmdcgd`.
- `migration list --remote`: 4 local versions, none recorded remotely, no
  remote-only versions. Connected via the CLI's temporary login role (no
  database password needed).
- `db push --remote=bmaclttadutadjsmdcgd --skip-vault --dry-run`: would push
  exactly the 4 migrations; seeds `[]`, roles `[]`.
- Live project still empty (no ApplyMate tables, no buckets, 0 users).

### Applied to the live project (2026-12-14, user-approved)

- Files re-checked against the approved fingerprints immediately before the
  push (`819cc0c88240`, `96dabb221783`, `50786d813dda`, `8a92b0a40135`).
- Ran exactly `npx supabase@3.6.0 db push --remote=bmaclttadutadjsmdcgd --skip-vault --yes`:
  all 4 migrations applied in order, exit 0, run once.
- `migration list --remote`: all 4 versions recorded remotely; a follow-up
  dry run reports `upToDate: true`, nothing pending.
- Data API now exposes exactly the 8 ApplyMate tables; Storage has exactly
  the `resumes` bucket.

### Live verification

- `python -m scripts.verify_database`: **57 passed, 0 failed** (bucket config,
  sign-up trigger, anon refused on all 8 tables, A reads own rows, B cannot
  read/update/delete/forge/reassign A's data, storage isolation, non-PDF
  rejected, data rules).
- Clean-up confirmed independently afterwards: 0 auth users, 0 rows in all 8
  tables, `resumes` bucket empty.

### Phase 2 result

**Complete and verified.** Committed as `7483f7e` and pushed to `main` on
GitHub with the user's approval (2026-12-14): the commit was scanned for secrets
first, the push was a fast-forward without force, and GitHub's API shows
`main` at `7483f7e`.

---

## Phase 3 — FastAPI backend (2026-12-14)

### Planning

- Reviewed the Phase 1–2 code, schema, RLS, auth setup and installed SDKs
  (read-only). The project signs tokens with an ES256 key, so the backend
  can verify them locally with the public key.
- Plan: [PHASE_3_PLAN.md](PHASE_3_PLAN.md). Approved by the user with all four
  decisions and these conditions: offline implementation and tests first;
  validate issuer, audience, expiry, algorithm and authenticated status; never
  expose keys or credentials; no real resume or profile data to Gemini; mocked
  Gemini offline; explain data, cost and privacy and get approval before any
  real Gemini call; show the exact live Supabase test operations and get
  approval before running them; no schema, frontend or extension changes.

### Built

- **32 endpoints**: the 27 required plus the 5 approved additions
  (`GET/PUT /api/profile/preferences`, `PUT /api/skills/{id}`,
  `DELETE /api/resume/{id}`, `POST /api/voice/normalize`). Reference:
  [API_DOCUMENTATION.md](API_DOCUMENTATION.md); live Swagger at `/docs`.
- **Authentication**: local verification of Supabase access tokens with PyJWT
  and the project's published ES256 key (cached JWKS, rotation-aware). Checks
  signature, algorithm (asymmetric only, must match the key), key id, expiry,
  issuer, audience, role `authenticated`, UUID subject; anonymous sign-ins
  refused (403). `/ready` now also checks the signing keys.
- **Isolation (three layers)**: every request uses a Supabase client carrying
  the caller's own token (RLS applies), every query also filters on the
  caller's id, and Storage paths are confined to `{user_id}/`. Another user's
  record gives 404. The secret key is never used on request paths.
- **Modules**: profile and preferences; education, experience, skills;
  applications with filters/search/paging; dashboard statistics and profile
  completion; resume upload (PDF checks, 5 MB, 10 per user, signed links),
  delete and PyMuPDF parsing (never changes the profile); autofill field
  detection and value mapping (sensitive fields never mapped); voice value
  normalisation (lakh/LPA, notice period, experience, e-mail, phone);
  AI question analysis (rules first, Gemini fallback sees only the question
  and job title) and grounded answer drafts (minimised facts, no
  invention, never saved, approval required).
- **Errors and limits**: one error format with `request_id`; validation never
  echoes input; generic 500s; 1 MB body limit (5 MB uploads); per-user rate
  limits for AI (15/min) and parsing (10/min); Gemini one attempt, 45 s.
- `requirements.txt`: added the pin `PyJWT[crypto]==2.15.1` (already installed).
- Not changed: `frontend/`, `chrome-extension/`, `supabase/` (no migrations),
  `.env` files.

### Tests executed

See [TESTING_REPORT.md](TESTING_REPORT.md#phase-3--offline-api-tests--2026-12-14).
**406/406 backend tests pass offline** (no network, mocked Gemini, synthetic
data); Supabase migration tests 106/106; frontend lint clean and build OK;
the backend starts with the real `.env` and `/ready` is 200.

### Fixed during the phase

- Monthly salary values lost their trailing zeros (`37500` → `"375"`).
- `google-genai` uses `httpx2`, so Gemini timeouts would have been 500s;
  both libraries' errors are now handled and blocked in tests.
- Voice salary values are whole numbers (`450000`, not `450000.0`).
- Swagger now documents 403/503 on every private route and 429 on parsing.

### Live verification (2026-12-14, user-approved, run once)

- `backend/scripts/verify_api.py` against project `bmaclttadutadjsmdcgd`:
  **75 passed, 0 failed**. Two temporary `@example.com` users and fabricated
  data; no Gemini calls. Cross-user attempts on every id-based endpoint got
  404, and the other user's data was unchanged.
- Independent read-only check before and after: 0 auth users, 0 rows in all 8
  tables, 0 files in `resumes`, identical before and after. The API log shows
  66 requests, no 5xx, no secrets, and no `generate-answer` call.
  Details: [TESTING_REPORT.md](TESTING_REPORT.md#phase-3--live-api-verification--2026-12-14).

### Gemini model check (2026-12-14, read-only)

- Official docs: `gemini-3.5-flash` (our `GEMINI_MODEL`) was deprecated on
  2026-10-08 and is automatically routed to `gemini-3.6-flash` (Stable,
  Google's named replacement; no shutdown date). Configuration not changed.
- The exact request payloads were captured offline (mock transport, fake key,
  fabricated profile) and reviewed by the user before any real call.

### Real Gemini test (2026-12-14, user-approved) — unresolved

- Approved: exactly 3 calls to `gemini-3.6-flash` (model passed only to the
  test script) with the three reviewed fabricated payloads, no Supabase.
- **Call 1 (`analyze-question`) failed: Google returned HTTP 504
  `DEADLINE_EXCEEDED` after 44.5 s** (our 45 s deadline). The API answered
  504 `upstream_timeout` as designed, with no retry. Calls 2 and 3 were not
  sent (stop-on-error condition). No tokens were reported.
- **Real Gemini answer generation has therefore not been verified.** All AI
  behaviour is covered only by the offline tests with a mocked Gemini.
- Google's official status page (aistudio.google.com/status, read 2026-12-15)
  showed "All Systems Operational" and "No issues recorded on this day" for
  2026-12-14 in the free-tier view; the latest listed incident was on
  2026-10-30. The page notes that free-tier requests use "sheddable" capacity,
  which may explain a timeout without a declared incident (not proven; the
  key's tier is not yet confirmed).
- Carried forward as Known Issue #18 (re-test in Phase 7, or earlier with
  approval).

### Phase 3 result

Committed locally (not pushed). Push to GitHub only after the user's approval.
