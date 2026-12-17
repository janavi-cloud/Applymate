# Progress

| # | Phase | Status |
| --- | --- | --- |
| 1 | Project initialization | **Complete and verified** (pushed to GitHub) |
| 2 | Supabase database design | **Complete and verified** (applied via Supabase CLI; 106/106 offline, 57/57 live; pushed to GitHub) |
| 3 | FastAPI backend | **Implemented and verified** (406/406 offline, 75/75 live API security test); pushed to GitHub (`6f8f737`). **Open:** real Gemini answer generation not verified (first real call timed out, HTTP 504) ([PHASE_3_PLAN.md](PHASE_3_PLAN.md)) |
| 4 | Authentication | **Implemented and verified** (235/235 frontend tests offline; live: `verify_auth.py` 30/30 on its second run, browser check 45/45); pushed to GitHub (`0124333`). Inbox walkthrough pending (optional) ([PHASE_4_PLAN.md](PHASE_4_PLAN.md)) |
| 5 | Profile dashboard | **Implemented, verified offline** (369/369 frontend tests, lint, build, backend 406/406, migrations 106/106, secret scans clean). **Live browser check run once: 304 passed, 1 failed** (browser traffic check: 32 background reads without a recorded response; suspected cause slow completion reads, not proven). Not committed ([PHASE_5_PLAN.md](PHASE_5_PLAN.md)) |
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

Committed as `6f8f737` and pushed to `main` on GitHub with the user's approval
(2026-12-15), after the pre-commit checks and a secret scan of the commit
([TESTING_REPORT.md](TESTING_REPORT.md#phase-3--pre-commit-checks--2026-12-15)).
The real Gemini test stays open (Known Issue #18).

---

## Phase 4 — Authentication (2026-12-15)

### Planning

- Plan: [PHASE_4_PLAN.md](PHASE_4_PLAN.md). Approved by the user with six
  decisions: token-hash email links that work on any device (no access token
  in any URL); the user applies the Supabase dashboard settings by hand; test
  packages after a compatibility check; separate approval for each live
  check; `/` redirects and `/setup` only in development; sign out of this
  browser only.
- Conditions: no schema changes or migrations, no backend code changes, no
  `.env` changes, no Gemini calls, no Docker, no live checks, commits or
  pushes without separate approval.

### Built (frontend only)

- **Pages:** register, check your email, sign in, forgot password, email-link
  confirmation (`/auth/confirm`), choose a new password, and a first dashboard
  (welcome with the user's name, profile card, profile completion from the
  API). `/` sends the user to the dashboard or the sign-in page; `/setup` is
  in development builds only.
- **Auth state:** `AuthProvider` + `useAuth` (loading, signed in, signed out,
  not configured), following Supabase's auth events, including sign-out in
  another tab. Protected routes send signed-out users to
  `/login?next=…`; `next` is checked so it can only point inside the app.
- **Email links (decision 1A):** the emails link to
  `/auth/confirm?token_hash=…&type=email|recovery`. The page removes the token
  from the address bar and history first, then asks Supabase to check it
  (`verifyOtp`). Supabase client set to `flowType: 'pkce'`, which refuses
  tokens in URL fragments.
- **Password reset:** the reset form is shown only right after a reset link
  was opened in that tab (flag in `sessionStorage`, 15 minutes).
- **API client:** on a 401 it refreshes the session once and retries once;
  if that fails it signs out locally and shows "Your session has ended".
  Error messages include the API's reference id.
- **Privacy and safety:** forms never reveal whether an address is
  registered; passwords are never stored, logged or trimmed; the browser never
  sends a `user_id` (the backend takes it from the token, as in Phase 3).
- **Tests:** Vitest 5.1.2, jsdom 29.1.1, Testing Library (dev-only). 19 test
  files, 235 tests, all offline (network blocked in the test setup).
- **Live check scripts (not run):** `backend/scripts/verify_auth.py` (live
  check 1, committed with the phase) and a headless-Edge driver for live
  check 2 (scratchpad, not committed). Neither sends email: links come from
  Supabase's admin `generate_link`.
- Not changed: `backend/app/`, `supabase/`, `chrome-extension/`, `.env` files.

### Tests executed (offline)

See [TESTING_REPORT.md](TESTING_REPORT.md#phase-4--offline-tests--2026-12-15).
Frontend 235/235 (four full runs), lint clean, build OK (631.89 kB, Known
Issue #4), backend 406/406, Supabase migrations 106/106, bundle and working
tree secret scans clean, offline browser check of 13 pages clean. Both live
check scripts were rehearsed against fakes: 30/30 and 45/45, with nothing
sent to Supabase, Gemini or any email address.

### Fixed during the phase

- A test setup mock applied to every test file and could not be undone with
  `vi.unmock`; the client test now loads the real module with
  `vi.importActual`.
- Tests for pages that call Supabase during their first render set the mock
  before rendering.
- One full run under parallel load timed out once at Testing Library's 1 s
  default; the wait is now 5 s.
- `verify_auth.py`: failures caused by missing dashboard settings now say
  which setting to change.

### Live verification (2026-12-15, user-approved)

The user applied the Supabase dashboard settings (PHASE_4_PLAN §8) by hand.
Each run below was approved separately and run once; details in
[TESTING_REPORT.md](TESTING_REPORT.md#phase-4--live-checks--2026-12-15).

- **Live check 1, first run (`verify_auth.py`): 28 passed, 2 failed.** Supabase
  accepted a 7-character password and one without a digit, so the password
  settings were not in effect yet. Not retried; the user re-checked and saved
  the settings.
- **Live check 1, second run: 30 passed, 0 failed.** Sign-up link, email
  confirmation, the backend with the user's token, sign-out (refresh token
  revoked), sign-in again with the same profile, password reset, one-time
  links and the password rules all work on the live project.
- **Live check 2 (headless Edge, the real web app): 45 passed, 0 failed.**
  Confirmation link to the dashboard, reload, second tab, sign-out in both
  tabs, Back button, sign-in form, reset link and new password, used links.
  No email-sending form was submitted.
- **Clean-up:** each run used one temporary `@example.com` user and deleted
  it. All six read-only snapshots (before and after each run) show 0 auth
  users, 0 rows in all 8 tables and 0 Storage files.
- No email was sent, no Gemini call was made, and the schema was not changed.
  The API log shows only HTTP 200 responses and no tokens, passwords or keys.
- **Acceptance criterion met:** a newly registered user can sign in, open
  their own dashboard, sign out and sign in again without losing their profile
  (live check 1 against the API, live check 2 in the browser).

### Corrected afterwards (offline only)

- `verify_auth.py`'s redirect check said the redirect URL "is allowed". It
  only shows that Supabase **accepted** it: Supabase also accepts URLs on the
  Site URL's host and loopback addresses without looking at the Redirect URLs
  list. Reworded, with an INFO line; PHASE_4_PLAN §8 and §20 corrected.
  Offline rehearsals after the change: 30/30, and 27/3 with the settings
  missing (the 3 intended failures). Not run live again.

### Observation

- In live check 2 the browser recorded 12 `GET /api/dashboard/stats` requests;
  the API log has 11. No request failed and no check failed. The cause has not
  been determined.

### Afterwards

- The user reviewed the results; Phase 4 was committed and pushed to `main`
  as `0124333` with approval.
- Still optional, only when the user asks: the walkthrough with a real inbox.

---

## Phase 5 — User profile management (plan 2026-12-15, built 2026-12-17)

### Planning

- Plan: [PHASE_5_PLAN.md](PHASE_5_PLAN.md). Approved with the recommended
  decisions D1–D11 and these conditions: the contact email stays separate
  from the sign-in email (D6); unsaved-change warnings for both browser and
  in-app navigation (D9); no `user_id` from the browser; Phase 4 behaviour
  kept; reuse of existing APIs, tables and components; no backend, schema,
  migration, `.env`, dependency or configuration changes without separate
  approval; no Gemini, email, Docker or deployment; no live browser check,
  commit or push without separate approval.

### Built (frontend only)

- **Pages** (all signed-in only, under `/profile`): My profile with three
  cards saved separately (personal information, salary and notice period,
  links), education, work experience, technical skills and job preferences.
  A profile layout with the completion meter and section links; the header
  has Dashboard and Profile links.
- **Saving:** the profile and preferences send only the fields that changed
  (clearing a field sends `null`); education, experience and skills can be
  added, edited and deleted (delete asks first). Each save reloads the list
  and the completion percentage from the API.
- **Completion:** the dashboard and the profile pages show the API's
  percentage; each missing item links to where it is fixed (the resume item
  has no link until Phase 6, so the maximum today is 93%).
- **Validation:** the browser checks every form against the API's limits,
  plus three stricter rules (D7, D8: full name, phone 7–15 digits, end date
  for a past job). API errors (422, 409, 404) are shown on the right field
  in plain words, with the reference id where useful.
- **Contact email (D6):** the profile email is the contact email for
  applications; the page shows the sign-in email and never changes it (no
  call to Supabase's `updateUser`; a test checks the source).
- **Unsaved changes (D9, condition 2):** leaving a page with unsaved changes
  through an in-app link, Back/Forward or Sign out asks "Stay on this page" or
  "Leave without saving"; reloading or closing the tab shows the browser's
  own warning. Links to a field on the same page are not held.
- **Data isolation:** every request goes through the existing API client with
  the user's token; the profile service sends only the fields allowed for
  each endpoint (never a `user_id` or record id in a body); saved links are
  opened only if they start with `http(s)://`; no profile value is written to
  the console or to browser storage.
- **Reused:** the Phase 3 endpoints, the Phase 4 API client (token, one
  refresh and retry on 401), `useApiResource`, `useForm`, `FormField`,
  `SubmitButton`, `Alert` and the route guards. The Phase 4 additions are
  additive; Phase 4 tests pass unchanged.
- Not changed: `backend/`, `supabase/`, `chrome-extension/`, `.env` files,
  `package.json` and the lock file, Vite and ESLint config. No new dependency.

### Tests executed (offline)

See [TESTING_REPORT.md](TESTING_REPORT.md#phase-5--offline-tests--2026-12-17).
Frontend 369/369 in 34 files (235 from Phase 4 plus 134 new) on four full
runs after the last source change, with no warnings; lint clean; build OK (682.11 kB, Known
Issue #4); backend 406/406; Supabase migrations 106/106; `git diff --check`
clean; working tree and bundle secret scans clean.

### Fixed during the phase

- The Phase 4 source scan ("no app source sends a `user_id`") failed on the
  first profile service, which listed `user_id` among refused fields. It now
  uses a list of allowed fields per endpoint.
- A real bug found by the tests: after saving a work experience entry,
  leaving the page still asked about unsaved changes, because the form
  reported "saved" one render too late. The guard now reads a ref, and forms
  report changes in layout effects.
- Focus on the first field with a server error failed in 1 of 3 runs, because
  the form was still disabled; focus now moves after it is enabled again.
- Accessibility: the tag list's text box and its list had the same name;
  cancelling a delete now returns focus to that entry's Delete button.

### Differences from the plan

Listed in [PHASE_5_PLAN.md §12](PHASE_5_PLAN.md#12-as-built). The main one:
D9 now also asks before in-app navigation, Back/Forward and Sign out, as the
approval required (the plan had left in-app prompts for Phase 9).

### Live verification (2026-12-17, user-approved, run once)

Details in [TESTING_REPORT.md](TESTING_REPORT.md#phase-5--live-browser-check--2026-12-17).
The local API and Vite dev server ran against the live Supabase project, with
headless Edge and two temporary, pre-confirmed `@example.com` users. Three
rehearsals against fakes came first; the third passed 305/305.

- **Result: 304 passed, 1 failed.** The test was not re-run.
- **Passed:** add, edit, delete and save in all five sections (personal
  information, education, work experience, skills, job preferences),
  including clearing a field and a list; values kept after reloading and
  after signing out and in again; the duplicate skill refused by the API
  (409); the unsaved-changes prompt; completion 13% → 93% with working
  links on the dashboard.
- **Contact email (D6):** changing the contact email left the Supabase
  sign-in email unchanged (read-only admin check, twice).
- **Data isolation:** user B saw none of user A's data on any page, and all
  8 attempts from user B's session to change or delete user A's entries by
  id returned 404. A read-only database check confirmed user A's data
  unchanged and no rows for user B beyond the sign-up profile.
- **Failed:** the browser traffic check. 32 background reads (31 ×
  `GET /api/dashboard/stats`, 1 × `GET /api/profile/me`) had no recorded
  response. The API log shows 11 never reached the API, 16 completed with
  HTTP 200 after the browser had closed the connection, and 5 were sent back
  but not recorded by the browser. Suspected cause: slow background
  completion reads (median 1.25 s live) still in progress when the test
  moved on; **not proven**. Not a server failure: no 5xx or error lines in
  the API log.
- **Snapshots:** before and after identical and empty (0 auth users, 0 rows
  in all 8 tables, 0 Storage files).
- **Clean-up:** both users and all their data deleted; the Edge profile
  deleted; the local servers stopped.
- No email, Gemini call, schema, migration or project-setting change.
- New known issues: #27 slow completion reads, #28 sign-in returns to the
  previous user's last protected page, #29 cosmetic scroll arrows on the
  profile section tabs.

### Review (2026-12-17)

- The user reviewed the live results, including the failed traffic check.
  Its cause is still not proven.
- A read-only code review of Phase 5 found no critical or security issues.
- `README.md` and `PHASE_5_PLAN.md` now show the live result (304 passed,
  1 failed) instead of "not run yet".
- Optional follow-ups for Known Issues #27, #28 and #29 were not
  implemented; the three issues stay open. No application code changed.

### Waiting for the user

1. Approve the commit of Phase 5.
2. After the commit, approve the push.
