# Testing report

Only results that were actually executed are recorded here.

## Phase 1 — 2026-12-14

Environment: Windows 11, Python 3.11.5 (venv), Node.js 22.19.0, npm 10.8.1.

| Check | Command | Result |
| --- | --- | --- |
| Backend unit and API tests | `cd backend; .venv\Scripts\python -m pytest` | **24 passed** |
| Backend package imports | import fastapi, uvicorn, supabase, dotenv, pymupdf, google.genai, multipart, pydantic, httpx | OK |
| Frontend lint | `cd frontend; npm run lint` | **0 problems** |
| Frontend production build | `cd frontend; npm run build` | **Built** (394.8 kB JS / 128.0 kB gzip, 12.4 kB CSS) |
| Frontend dependency audit | `npm audit` | **0 vulnerabilities** |
| Backend server start | `uvicorn app.main:app --port 8000` | Started; warns about missing keys as designed |
| `GET /health` (live server) | curl | 200 `{"status":"ok",...}` |
| `GET /ready` (live server, no keys) | curl | 503, lists missing variable names, no values |
| `GET /docs` (live server) | curl | 200 |
| CORS preflight from `http://localhost:5173` | curl `OPTIONS /health` | 200, origin allowed |
| Frontend dev server | `npm run dev` | Started, serves `ApplyMate AI` page |
| Browser end-to-end | Headless Microsoft Edge loading `http://localhost:5173/` | Page rendered; browser called backend `/health` and `/ready` successfully across origins; checks needing keys shown as failing |
| Supabase project reachable | `GET https://<ref>.supabase.co/auth/v1/health` without key | 401 (project exists, key required) |
| Extension manifest | Node script: JSON parse, MV3, name/version/description limits, no permissions | Valid |
| Git ignores secrets | `git check-ignore backend/.env frontend/.env` | Both ignored; `.env.example` files tracked |

### What the backend tests cover

- Settings: required-variable detection by name, `APP_ENV` validation, production
  refuses to start with missing variables, development starts and warns.
- CORS origin parsing, local Vite origins in development, none by default in production.
- Secrets never appear in `repr(settings)` or in `/ready` responses.
- `/health` body, Swagger `/docs` and `/openapi.json` served.
- `/ready`: 503 when config missing, 200 when config and Supabase are OK, 503 when Supabase fails.
- Supabase connectivity check (mocked HTTP transport): correct URL and `apikey`
  header, 401 rejected key, 500 unexpected response, network failure.
- CORS: allowed origin gets the header, unknown origin does not.

## Phase 1 verification with real credentials — 2026-12-14

Keys were read from `backend/.env` and `frontend/.env` by local scripts that
redact every secret value before printing. No key was displayed or logged.

### Environment files

| Check | Result |
| --- | --- |
| `SUPABASE_URL` / `VITE_SUPABASE_URL` point at `bmaclttadutadjsmdcgd` and match | OK |
| `SUPABASE_ANON_KEY` type | publishable (public) — OK |
| `SUPABASE_SERVICE_ROLE_KEY` type | secret (server-only) — OK |
| `VITE_SUPABASE_ANON_KEY` is public and equals the backend public key | OK |
| `frontend/.env` holds only `VITE_` variables and no server secret | OK |
| `GEMINI_API_KEY` set without quotes or spaces | OK |

### Supabase

| Check | Result |
| --- | --- |
| Backend public key -> `/auth/v1/health` | 200, connected |
| Frontend public key -> `/auth/v1/health` | 200, connected |
| Python SDK (`supabase` 2.34.1) creates clients with publishable and secret keys | OK |
| Secret key -> Auth admin API (list users, read-only) | Allowed (0 users) |
| Publishable key -> Auth admin API | Refused (`AuthApiError`), as expected |

### Gemini

The key is accepted; 29 models are visible. Candidate text models were tested
with one structured-JSON call each (fake test profile, three tasks: normalise
"four point five lakhs per annum" to `4.5 LPA`; refuse to invent a missing
certification; classify "Why are you looking for a job change?" as HR).

| Model | Thinking | Checks passed | Time |
| --- | --- | --- | --- |
| gemini-3.8-flash | default | 3/3 | 52.0 s |
| gemini-3.7-flash | default | 3/3 | 63.1 s |
| gemini-3.5-flash | default | 3/3 | 27.5 s |
| gemini-3.5-flash-lite | default (none used) | 2/3 (HR misclassified) | 1.4 s |
| gemini-2.5-flash | — | 404: no longer available to new users | — |
| gemini-3.8-flash | LOW (3 runs) | 3/3, 3/3, 3/3 | 2.4 s, 27.7 s, 43.4 s |
| gemini-3.5-flash | LOW (3 runs) | 3/3, 3/3, 2/3 | 4.7 s, 10.5 s, 1.6 s |
| gemini-3.7-flash | LOW | 3/3 | 35.8 s |
| gemini-3.8-flash | MINIMAL | 400: level not supported | — |

No model invented a certification in any run. **Chosen: `gemini-3.5-flash`**
— same accuracy class as 3.8 Flash with far more consistent latency (1.6–10.5 s
vs 2.4–43.4 s at `LOW`). The slow 3.8 Flash runs used zero thinking tokens, so
the delay was server-side queueing, which may change; switching is a one-line
`GEMINI_MODEL` change. Default thinking made every Flash model 27–63 s, so
interactive calls must set a low thinking level (Phase 7).

### Servers, tests and secrets after configuration

| Check | Result |
| --- | --- |
| `GET /health` | 200 `ok` |
| `GET /ready` | **200 `ready`** — configuration complete, Supabase connected |
| `GET /docs` | 200 |
| Browser (headless Edge) setup page | **"Everything is connected."** 7/7 checks |
| `pytest` | 24 passed |
| `npm run lint` | 0 problems |
| `npm run build` | Built; JS 589.7 kB (warning: chunk > 500 kB, see KNOWN_ISSUES) |
| `npm audit` | 0 vulnerabilities |
| Manifest validation | Valid |
| `git check-ignore backend/.env frontend/.env` | Both ignored; no `.env` tracked |
| Commit `5f0fb40` scanned for the 4 real key values and key patterns | None found |
| `frontend/dist` contains Supabase secret key / Gemini key | Absent / absent |
| `frontend/dist` contains publishable key | Present (public by design) |

## Phase 2 — offline migration tests — 2026-12-14

Command: `cd supabase/tests; npm install; npm test`.
Engine: PGlite 0.6.3 (reports PostgreSQL 19.0) with a stand-in for Supabase's
`anon` / `authenticated` / `service_role` / `supabase_auth_admin` roles,
`auth.users`, `auth.uid()`, `storage.buckets`, `storage.objects`,
`storage.foldername()` and Supabase's default grants on new public tables.

**Result: 106 passed, 0 failed.**

| Group | Checks | Result |
| --- | --- | --- |
| Each migration applies; no DROP/TRUNCATE/DELETE/ALTER of existing tables; re-run is refused | 9 | Pass |
| 8 tables, RLS on all, 3 policies on `profiles` and 4 on each other table; bucket private/5 MB/PDF; 4 storage policies | 11 | Pass |
| Sign-up trigger (fired by the Auth role with EXECUTE revoked): profile per user, email copied, name trimmed, NULL when missing, phone-only user | 4 | Pass |
| anon cannot SELECT any of the 8 tables | 8 | Pass |
| User A writes all tables + a file and reads each back | 10 | Pass |
| User B: sees only own profile; cannot read/update A's profile or read/update/delete A's rows in 7 tables (23); cannot insert rows owned by A (8); cannot reassign own row to A; cannot link an answer to A's application | 34 | Pass |
| Storage: B cannot list or upload into A's folder or the bucket root; B can upload to own folder; anon sees no files; B can create own rows | 6 | Pass |
| Data rules: 16 invalid inputs rejected with the right error, valid "applied + date" accepted | 17 | Pass |
| Trigger functions not callable by users; `updated_at` advances | 3 | Pass |
| Deleting an application unlinks its answer; service_role sees all; deleting a user removes all their rows and nothing of others | 4 | Pass |

First run: 104 passed, 1 failed. The failure was a test bug (a single
`WITH ... INSERT ... UPDATE` cannot see its own inserted row, so nothing was
updated); after splitting it into two statements, RLS refused the change.

## Phase 2 — live database verification — 2026-12-14

Project `bmaclttadutadjsmdcgd` (PostgreSQL 17.12), after applying the four
migrations with `npx supabase@3.6.0 db push --remote=bmaclttadutadjsmdcgd --skip-vault --yes`.

| Check | Result |
| --- | --- |
| `migration list --remote` | All 4 versions present locally and remotely |
| Dry run after push | `upToDate: true`, nothing pending |
| Data API tables | Exactly the 8 ApplyMate tables |
| Storage buckets | Exactly `resumes` |

Command: `cd backend; .venv\Scripts\python -m scripts.verify_database`.
Two temporary users signed in with the publishable key (as the web app will);
every request went through the real Data API and Storage API.

**Result: 57 passed, 0 failed.**

| Group | Checks | Result |
| --- | --- | --- |
| Bucket `resumes` private, 5 MB, PDF only | 3 | Pass |
| Test users created and signed in | 1 | Pass |
| Profile created automatically at sign-up | 1 | Pass |
| anon refused on all 8 tables | 8 | Pass |
| A writes all 8 tables + uploads a PDF, then reads each table back | 9 | Pass |
| B: cannot read/update A's profile; cannot read/update/delete A's rows in 7 tables | 23 | Pass |
| B: cannot create rows owned by A (2), link an answer to A's application, or reassign own row to A | 4 | Pass |
| Storage: B cannot download, upload into, or list A's folder; non-PDF rejected; anon cannot download | 5 | Pass |
| Data rules: "applied" needs a date; duplicate skill refused | 2 | Pass |
| Clean-up: both users deleted, no rows left | 1 | Pass |

Independent check after the run: 0 auth users, 0 rows in all 8 tables,
`resumes` bucket empty.

## Phase 3 — offline API tests — 2026-12-14

Command: `cd backend; .venv\Scripts\python -m pytest`.
Every test runs offline: real HTTP from `httpx` and `httpx2` (the library
`google-genai` uses) is blocked by an autouse fixture, tokens are signed with a
locally generated ES256 key, Supabase is replaced by an in-memory store that
applies the same ownership and data rules, and Gemini by a fake that records
exactly what would be sent. No real profile or resume data is used.

**Result: 406 passed, 0 failed, no warnings** (64 s).

| File | Tests | Covers |
| --- | --- | --- |
| `test_auth.py` | 43 | Token verification: algorithm (HS256/none refused), key id, signature, expiry, issuer, audience, role, `sub`, anonymous users; JWKS cache, key rotation, outages; every `/api` route refuses missing and invalid tokens |
| `test_supabase_client.py` | 24 | Per-user client sends the user's token; shared pool never mixes tokens; repository scopes every query; storage paths limited to the user's folder; error translation |
| `test_errors.py` | 11 | Error body and `X-Request-ID`; validation errors never echo input; unexpected errors become a generic 500; body size limits (411/413) |
| `test_profile.py` | 30 | Profile and preferences: partial updates, validation, defaults, isolation |
| `test_records.py` | 15 | Education, experience, skills CRUD; date rules; duplicate skills; B cannot read, change or delete A's records by id |
| `test_applications.py` | 17 | Filters, search, paging, submitted-status date rule, isolation |
| `test_dashboard.py` | 5 | Counts, monthly figures, conversion, follow-ups, profile completion |
| `test_resume.py`, `test_resume_parser.py` | 19 + 8 | PDF checks (type, size, encrypted, empty, pages, scanned), upload rollback, active resume, signed links, delete, parsing, isolation |
| `test_autofill.py` | 84 | Field classification (29 labels), sensitive fields never mapped, value formatting, dropdown option matching, statuses, isolation |
| `test_voice.py` | 29 | Number words, salaries (lakh/crore/monthly), notice period, experience, e-mail, phone, endpoint |
| `test_ai.py` | 54 | Rules before Gemini; fallback sends only question and job title; prompts never contain name, date of birth, phone, e-mail or links; salary/location/grades only when the question needs them; empty profile makes no call; drafts never saved; another user's application → 404; Gemini error mapping (including `httpx2` errors); rate limit; the real SDK client is blocked from the network |
| `test_openapi.py` | 12 | Exactly the 27 required + 5 approved endpoints; bearer security, 401/403/422/503 documented on every `/api` route; one error schema; unknown fields rejected; `/docs` and `/redoc` served |
| `test_text_utils.py` | 25 | Number formatting, Indian digit grouping, text normalising, rate limiter window |
| `test_health.py`, `test_config.py` | 18 + 12 | `/health`; `/ready` with the new signing-key check; CORS; settings |

### Fixed during testing

- `format_number(37500, 0)` returned `"375"`: trailing zeros were stripped
  from whole numbers, so a monthly-salary field would have been filled with
  375 instead of 37500. Now only zeros after a decimal point are removed.
- `google-genai` 3.9 sends requests with `httpx2` (a separate fork of
  `httpx`), so a real Gemini timeout would have become a generic 500 instead
  of 504/503. `GeminiService` now handles both libraries' errors, the test
  network block covers `httpx2` too, and its request logging is silenced like
  `httpx`'s.
- `/ready` tests reached the new signing-key check (blocked by the network
  guard); they now replace it with a fake, and the check itself is tested
  with mock HTTP responses.
- Voice salary values were returned as `450000.0`; whole amounts are now
  integers.
- OpenAPI now documents 403 and 503 on every private route and 429 on resume
  parsing.

### Other checks

| Check | Result |
| --- | --- |
| `supabase/tests` `npm test` (unchanged migrations) | 106 passed, 0 failed |
| `frontend` `npm run lint` / `npm run build` (frontend unchanged) | 0 problems / built (same >500 kB chunk notice, KNOWN_ISSUES #4) |
| `frontend/`, `chrome-extension/`, `supabase/` changed | No |
| Installed packages satisfy `requirements*.txt`; `pip check` | All satisfied; no broken requirements |
| Backend started with the real `backend/.env` | `/health` 200; `/ready` 200 (configuration, Supabase and signing keys OK); `/docs` 200; 32 operations; `/api/profile/me` without a token → 401 with `WWW-Authenticate: Bearer` and `X-Request-ID`; server log shows no keys, tokens or Supabase URLs |
| Rehearsal of `scripts/verify_api.py` against the real app with fakes (no network) | 75 passed, 0 failed; 0 Gemini calls; nothing left behind |
| Same rehearsal with a deliberately broken data layer that ignores ownership | 15 failures, all in the cross-user checks: the script detects the leak |

## Phase 3 — live API verification — 2026-12-14

Run once, with the user's approval, against project `bmaclttadutadjsmdcgd`
through the local API (`uvicorn` on port 8000, final code, real `backend/.env`).
Command: `cd backend; .venv\Scripts\python -m scripts.verify_api`.
Two temporary, pre-confirmed users with `@example.com` addresses and
fabricated data only. No Gemini calls.

**Result: 75 passed, 0 failed (exit code 0).**

| Group | Checks | Result |
| --- | --- | --- |
| API up: `/health`, `/ready` | 2 | Pass |
| Test users created and signed in with the publishable key | 1 | Pass |
| Real access token: ES256/RS256, `kid`, issuer, audience, role, subject, not anonymous | 7 | Pass |
| Authentication: no token, malformed, tampered signature, anon key → 401 (with `WWW-Authenticate`); valid token → 200 | 6 | Pass |
| User A through every endpoint (profile, preferences, education, experience, skills, applications, resume upload/list/parse, autofill, voice, rule-based AI analysis, dashboard) including 422/409/415 rule checks | 25 | Pass |
| User B against A's data: own profile only; 7 lists/search/dashboard show nothing of A's; update and delete of A's 4 record types by id → 404 (8); A's resume delete/parse → 404; A's application in AI analysis → 404; autofill uses B's own profile; `user_id`/`id` in body → 422; same skill name allowed per user | 23 | Pass |
| A's data unchanged after B's attempts | 5 | Pass |
| A deletes own resume (row and file) and skill; second delete → 404 | 4 | Pass |
| Clean-up: both users deleted, no rows, no files | 2 | Pass |

The live token confirmed the assumptions made offline: ES256 with a `kid`,
issuer `{SUPABASE_URL}/auth/v1`, audience and role `authenticated`.

### Independent clean-up check (read-only, counts only)

| | Before the run | After the run |
| --- | --- | --- |
| Auth users (total / matching the test-user patterns) | 0 / 0 | 0 / 0 |
| Rows in each of the 8 tables | 0 | 0 |
| `resumes` bucket folders / files | 0 / 0 | 0 / 0 |

### API server log of the run

66 requests: 35 × 200, 6 × 201, 2 × 204, 4 × 401, 12 × 404, 1 × 409,
1 × 415, 5 × 422, exactly as the script sent them. No 5xx responses, no
errors or tracebacks, no secret values or key patterns. `/api/ai/*` was called
twice (`analyze-question`: one rule-based 200, one cross-user 404);
`generate-answer` was never called and nothing was sent to Gemini.

## Phase 3 — real Gemini test — 2026-12-14

Approved: exactly 3 calls to `gemini-3.6-flash` (passed only to the test
script; configuration unchanged) with the three reviewed fabricated payloads,
run through the real API code with in-memory data (no Supabase). The script
blocked every other host, refused any body that differed from the reviewed
payload, allowed at most 3 requests, made one attempt per call and stopped at
the first problem.

| Call | Result |
| --- | --- |
| 1. `analyze-question` ("Which of our products have you used?" + job title) | Google returned **HTTP 504 `DEADLINE_EXCEEDED`** ("Deadline expired before operation could complete.") after **44.5 s**; no tokens reported. The API answered 504 `upstream_timeout` with a request id, as designed. |
| 2. `generate-answer` (motivation) | Not sent: the run stopped after call 1 (approval condition). |
| 3. `generate-answer` (missing facts) | Not sent. |

Gemini requests sent: **1 of 3**. The 45 s deadline is passed to Google by
the SDK (`x-server-timeout: 45`), so Google's server stopped the request at
the limit. No key value appears in the output or saved results.

**Status: unresolved.** Real Gemini answer generation has not passed; the
answer-drafting path is verified only offline with a mocked Gemini.

Follow-up (read-only, 2026-12-15): Google's official status page
(`https://aistudio.google.com/status`, rendered in a headless browser) showed
"All Systems Operational" in all tier views, and the API's Dec 14, 2026 bar
in the free-tier view reads "No issues recorded on this day". The latest
listed incident was on 2026-10-30. The page states that free-tier requests
use "sheddable" capacity while billed-tier requests have "critical priority".
No incident explains the 504.

## Phase 3 — pre-commit checks — 2026-12-15

| Check | Result |
| --- | --- |
| Backend `pytest` | 406 passed, 0 failed |
| Frontend `npm run lint` / `npm run build` | 0 problems / built (chunk > 500 kB notice, KNOWN_ISSUES #4) |
| `supabase/tests` `npm test` | 106 passed, 0 failed |
| Secret scan of every file in the commit | No real key values, no key patterns, no `.env` or key files |

## Phase 4 — offline tests — 2026-12-15

Nothing in this section touched the live Supabase project, Gemini or any
email address.

### Test packages (compatibility checked before installing)

| Package | Version | Check |
| --- | --- | --- |
| `vitest` | 5.1.2 | Peer `vite` ^6 \|\| ^7 \|\| ^8; Node ^22.12. Uses the project's `vite` 8.4.2 (no second copy installed) |
| `jsdom` | 29.1.1 | Newest that supports this machine's Node 22.19.0 (31.3.0 needs ≥ 22.22.2; Known Issue #22) |
| `@testing-library/react` | 16.3.3 | Supports React 19 |
| `@testing-library/dom` | 10.4.2 | Required peer of the above |

All four are dev dependencies with exact versions. `npm audit`: 0
vulnerabilities.

### Frontend tests

Command: `cd frontend; npm test` (`vitest run`). The test setup blocks
`fetch`, `XMLHttpRequest`, `WebSocket` and `EventSource`, replaces
`supabase.auth` with a scriptable fake, and answers API calls through an
in-memory Axios adapter. Pages render in React StrictMode with the real routes.

**Result: 235 passed, 0 failed** in 19 files, on four separate full runs, with
no warnings.

| File | Tests | Covers |
| --- | --- | --- |
| `utils/validation.test.js` | 33 | Name, email and password limits (8 characters, 72 bytes, letters and digits), confirmation, passwords never trimmed |
| `utils/redirect.test.js` | 30 | `next` only inside the app: refuses `//host`, `/\host`, other origins, `javascript:`, control characters, over-long values, auth pages |
| `services/authErrors.test.js` | 22 | Supabase codes to safe messages; network and rate-limit detection; raw Supabase text never shown |
| `services/authService.test.js` | 31 | Exact supabase-js calls (metadata, redirect URL, `scope: 'local'`); link checks before any call; neutral results; passwords never in storage or logs |
| `services/api.test.js` | 19 | Token attached; one refresh and one retry on 401, then sign-out; reference id in messages; no `user_id` anywhere in the source |
| `services/passwordRecovery.test.js` | 6 | Flag set, read, expires after 15 min, fails closed when storage breaks |
| `services/supabaseClient.test.js` | 1 | Client created with `flowType: 'pkce'`, session kept and refreshed |
| `context/AuthProvider.test.jsx` | 9 | Loading until the first event; sign-in, sign-out, refresh and other-tab events; recovery flag; sign-out reasons |
| `components/routeGuards.test.jsx` | 15 | Loader while checking; signed-out to `/login?next=…`; signed-in users kept off auth pages; unsafe `next` ignored; leaving protected pages when another tab signs out; `/` redirect and email-link forwarding; 404 page. (`/setup` being development-only is checked on the production bundle, below) |
| `pages/RegisterPage.test.jsx` | 10 | Field errors and focus; same screen for new and already-registered addresses; errors |
| `pages/LoginPage.test.jsx` | 8 | Success to `next`; wrong password; unconfirmed email with resend; session-ended and signed-out notices; password cleared |
| `pages/CheckEmailPage.test.jsx` | 6 | Neutral message; resend with 60 s cooldown |
| `pages/ForgotPasswordPage.test.jsx` | 8 | Neutral message for every outcome except network, not configured and Supabase's own rate limit |
| `pages/AuthConfirmPage.test.jsx` | 13 | Confirmation and reset links; token removed from the address before the check; used or expired links; bad links refused without a network call; StrictMode sends one check |
| `pages/ResetPasswordPage.test.jsx` | 7 | Form only after a reset link; validation; `same_password` and weak-password messages; success |
| `pages/DashboardPage.test.jsx` | 8 | Name, profile and completion from the API; loading, error and Try again per card; sign-out |
| `test/authJourney.test.jsx` | 2 | Register, confirm, dashboard, sign out, sign in again: same profile |
| `test/guards.test.js` | 4 | The test setup really blocks the network and uses the fake client |
| `test/unconfigured.test.jsx` | 3 | Without Supabase settings the pages explain what is missing |

### Regression gates

| Check | Result |
| --- | --- |
| `frontend` `npm run lint` | 0 problems |
| `frontend` `npm run build` | Built: 631.89 kB JS (188.01 kB gzip), 16.90 kB CSS; chunk > 500 kB notice (Known Issue #4; was 603.8 kB) |
| `/setup` page in the production bundle | Absent (0 matches for its heading) |
| Backend `pytest` (backend unchanged) | 406 passed, 0 failed |
| `supabase/tests` `npm test` (migrations unchanged) | 106 passed, 0 failed |
| Secret scan of `frontend/dist` | Publishable key and Supabase URL present (expected); secret key, Gemini key and key-shaped strings absent |
| Secret scan of every changed or untracked file | No real key values, no key patterns, no sensitive file names |

### Offline browser check

Headless Microsoft Edge on the local dev server, with every request to
Supabase and to the API **blocked** by the browser. 13 signed-out pages
opened (home, sign in, register with and without errors, register on a
390 px screen, forgot password, check email, three bad confirmation links,
reset password, dashboard while signed out, unknown page).

Result: 0 requests outside the dev server, 0 console errors or warnings,
nothing stored in the browser. `/` and `/dashboard` went to the sign-in page
(`/login?next=%2Fdashboard`). Bad links showed "This link isn't valid", with
the token removed from the address.

### Rehearsals of the live checks (fakes only)

| Script | Setup | Result |
| --- | --- | --- |
| `backend/scripts/verify_auth.py` (live check 1) | Real API in-process, fake Supabase Auth, fake database, network blocked | **30 passed, 0 failed**; 0 Gemini calls, 0 emails, 0 users and 0 rows left |
| Same, with the dashboard settings missing | Redirect URL not allowed; weak passwords accepted | 27 passed, **3 failed as intended**, each naming the setting to change; clean-up still complete |
| Live check 2 driver (headless Edge) | Second Vite server on port 5174 pointed at a local fake Supabase Auth and fake API; `*supabase.co*` blocked in the browser; the Python side limited to localhost | **45 passed, 0 failed** on two runs; 0 email-sending calls; 0 users left; browser profile deleted |

## Phase 4 — live checks — 2026-12-15

Each run was approved separately by the user and run once, against project
`bmaclttadutadjsmdcgd`, after the user had applied the Supabase dashboard
settings (PHASE_4_PLAN §8) by hand. Both local servers ran against the live
project. No email was sent (confirmation and reset links came from Supabase's
admin `generate_link`), no Gemini call was made, and the schema was not
changed. Every run was bracketed by an independent read-only snapshot
(counts only: auth users, rows in the 8 tables, Storage folders and files).

### Live check 1, first run: `backend/scripts/verify_auth.py`

**28 passed, 2 failed** (exit code 1). One temporary user,
`applymate-auth-test-<8 hex>@example.com`.

| Failed check | Output |
| --- | --- |
| 7-character password refused (minimum 8) | `accepted: set Minimum password length to 8 in the dashboard` |
| Password without a digit refused (letters and digits) | `accepted: set Password requirements to letters and digits in the dashboard` |

Supabase accepted `Abc1234` and `Abcdefghijk` as new passwords, so the
password settings were not in effect when the run started. Every other check
passed, and the clean-up checks passed. The temporary user had these weak
passwords briefly before it was deleted. Not retried: the user re-checked
the Email provider settings (minimum length 8, "Letters and digits"), saved
them, and approved one more run.

### Live check 1, second run

**30 passed, 0 failed** (exit code 0). One temporary user.

| Section | Checks | Result |
| --- | --- | --- |
| API is running (`/health`, `/ready`) | 2 | Pass |
| Sign-up link: user and token hash created; not confirmed yet; redirect URL accepted; trigger made the profile; sign-in refused before confirming (`email_not_confirmed`); `type=email` link confirms and signs in; link refused the second time; asymmetric signing key; token for this user, role and audience `authenticated` | 9 | Pass |
| Backend with the user's token: `/api/profile/me` is this user's own profile; `/api/dashboard/stats` has profile completion | 2 | Pass |
| Sign out (this browser only): no session left; refresh token refused | 2 | Pass. INFO: the signed-out access token still got 200 from the API (Known Issue #12, expected until it expires) |
| Sign in again: works; same profile (nothing lost); wrong password and unknown email both `invalid_credentials` | 3 | Pass |
| Reset link: token hash created; `type=recovery` signs in; link refused the second time; current password refused (`same_password`); new password saved; old password refused; new password works, profile unchanged | 7 | Pass |
| Password settings: 7-character and no-digit passwords refused (`weak_password`) | 2 | Pass |
| Clean-up: user deleted; no rows; no files | 3 | Pass |

**The redirect check, reworded afterwards.** In both runs this line read
"Redirect URL http://localhost:5173/auth/confirm is allowed (Supabase kept
it)". It shows that Supabase **accepted** the URL, not that the URL is
**listed** under Redirect URLs: Supabase Auth's public source accepts a URL on
the Site URL's scheme and host, or a loopback IP address, without consulting
the list (PHASE_4_PLAN §8). The script now says "Supabase accepted the
redirect URL …" and adds an INFO line saying the list itself is not checked.
That change was tested offline only (not run live again): rehearsal 30/30;
with the settings missing, 27 passed and the 3 intended checks failed.

### Live check 2: the web app in headless Microsoft Edge

**45 passed, 0 failed** (exit code 0). One temporary user,
`applymate-browser-test-<8 hex>@example.com`. The driver lives in the session
scratchpad and is not committed. The Register, Forgot password and Resend
forms were not submitted.

| Section | Checks | Result |
| --- | --- | --- |
| Before starting: frontend and backend on the same project; local API; dev server running; `/ready` 200 | 4 | Pass |
| Signed out: `/dashboard` goes to `/login?next=%2Fdashboard`; no session or dashboard content | 2 | Pass |
| Confirmation link: user created unconfirmed; redirect URL kept by Supabase (accepted, see above); lands on the dashboard; greets the registered name; "Your email is confirmed" notice; token hash gone from the address and history; profile card and completion card loaded from the API; session saved; Supabase shows the email confirmed | 10 | Pass |
| Reload: still signed in, same name; one-time notice not repeated | 2 | Pass |
| Second tab opens the dashboard with the same session | 1 | Pass |
| Sign out: "You've signed out."; saved session removed; second tab leaves the dashboard without a reload; Back does not show the dashboard; no API request after sign-out | 5 | Pass |
| Sign in with the form: wrong password gives "Email or password is incorrect." and clears the field; correct password gives the same name and email | 4 | Pass |
| Reset link: "Choose a new password" form; token hash gone; recovery flag set; new password saved with "Your password has been updated."; flag cleared; old password refused; new password works | 7 | Pass |
| Used links (signed out): "Reset link expired" and still signed out; token gone; "Confirmation link expired" | 3 | Pass |
| Traffic: only the app, Supabase and the API contacted; refusals only for the 2 wrong passwords and 2 used links; no exceptions, console errors or blocked requests | 3 | Pass |
| Clean-up: browser profile deleted; user deleted; no rows; no files | 4 | Pass |

Browser requests recorded by Edge's DevTools protocol (preflight requests not
counted): Supabase Auth `POST /verify` 4, `POST /token` 4, `POST /logout` 4,
`PUT /user` 1; API `GET /api/profile/me` 12, `GET /api/dashboard/stats` 12.
The 4 refusals were the expected ones: 400 on `/token` twice (wrong
password, old password) and 403 on `/verify` twice (the two used links). In
the development build each dashboard visit requests each resource twice
(React StrictMode runs effects twice in development).

Screenshots (kept in the session scratchpad, not committed): the dashboard
after confirming, the sign-in page after signing out, the new-password form,
and the two "link expired" pages.

### Snapshots

All six snapshots read: 0 auth users (0 matching the test address
patterns), 0 rows in each of the 8 tables, 0 Storage folders, 0 files. Each
run's before and after snapshots are identical.

| Run | Before | After |
| --- | --- | --- |
| Live check 1, first run | all 0 | all 0 |
| Live check 1, second run | all 0 | all 0 |
| Live check 2 | all 0 | all 0 |

### API server log

| Run | Requests | Statuses |
| --- | --- | --- |
| Live check 1, first run | 7: `/health`, `/ready`, `/api/dashboard/stats`, `/api/profile/me` ×4 | All 200 |
| Live check 1, second run | 7, same as above | All 200 |
| Live check 2 | 24: `/ready` 1, `/api/profile/me` 12, `/api/dashboard/stats` 11 | All 200 |

No 4xx or 5xx, no tokens, passwords or keys, and no Gemini requests in any of
the three runs' log lines.

### Observation: stats requests, browser 12 versus API log 11

In live check 2 the browser recorded 12 `GET /api/dashboard/stats` requests,
but the API log has 11 lines for that path (`/api/profile/me`: 12 and 12). No
request had an error status and no check failed. **The cause has not been
determined.** It was not investigated with further live runs.

## Phase 5 — offline tests — 2026-12-17

Nothing in this section touched the live Supabase project, Gemini or any
email address. No package was installed or upgraded. The live browser check
(PHASE_5_PLAN §6.5) was run afterwards, once, with approval: see
[Phase 5 — live browser check](#phase-5--live-browser-check--2026-12-17).

### Frontend tests

Command: `cd frontend; npm test` (`vitest run`), with the same offline setup as
Phase 4 (network blocked, fake `supabase.auth`, in-memory Axios adapter, real
routes in React StrictMode). The profile pages are tested against
`test/fakeProfileApi.js`, an in-memory fake of the profile, preferences,
record and stats endpoints that keeps each user's data apart by access token
and answers with the API's status codes and 422/409/404 shapes.

**Result: 369 passed, 0 failed** in 34 files (the 235 Phase 4 tests plus 134
new), on four full runs after the last source change, with no warnings
and no console output.

| File | Tests | Covers (plan §6 case ids) |
| --- | --- | --- |
| `utils/profileValidation.test.js` | 18 | Each rule at, below and above its limit: name, phone (7–15 digits), email, URLs, money (12+2 digits), years, notice period, currency, graduation year, CGPA, dates, duplicate skill, list items (C-9) |
| `utils/profileFormat.test.js` | 11 | Indian grouping (₹4,50,000), LPA hint, other currencies, month and date ranges ("– Present"), form ↔ API values, changed-field diff, record bodies, safe links only for http(s) (C-10) |
| `services/apiErrors.test.js` | 20 | Every 422 error type to a plain message on the right field; checks across fields and the database-rule 422 above the form; 409 on the skill name; reference id kept (C-8) |
| `services/profileService.test.js` | 3 | Method, path and body of every call with the token; only allowed fields can be sent; only the three record kinds; ids URL-encoded (C-11) |
| `hooks/useForm.test.jsx` | 4 | Phase 4 behaviour unchanged; checkboxes and lists; dirty state; `reset`; server errors with focus (C-7) |
| `components/formControls.test.jsx` | 10 | Select and textarea fields, required marker, checkbox, checkbox group, tag list (Enter, limits, duplicates, 20 items, remove), inline confirm (C-6) |
| `components/ProfileCompletion.test.jsx` | 6 | 14 links and the resume item without a link; unknown label as plain text; complete state; progress bar value and clamping; compact meter; loading and error (C-1…C-4) |
| `pages/DashboardPage.test.jsx` | 9 | Phase 4 tests unchanged, plus "Edit profile", missing items as links and the current page in the main navigation (C-5) |
| `pages/profile/ProfilePage.test.jsx` | 15 | P-1…P-14: loading and load error with Try again, only changed fields sent and completion refreshed, nothing sent when nothing changed, clearing a field sends `null`, browser checks with focus, API error under its field, rupee/LPA and other-currency hints, a saved currency not in the list, `#field` links (unknown hashes ignored), no double save, saved links opened safely and a `javascript:` address not linked (SEC-6); contact email changed without touching the sign-in email (D6) |
| `pages/profile/EducationPage.test.jsx` | 10 | E-1…E-8: empty state, add with only the filled fields, browser checks, edit sending every field, delete only after confirming (Cancel returns focus to Delete; after deleting, focus moves to the heading), an entry already deleted elsewhere (on delete and on edit), server order; discard prompt for an open form |
| `pages/profile/ExperiencePage.test.jsx` | 9 | X-1…X-8: current job without an end date, end date before the start date, end date needed for a past job (D7), dates sent together on edit, past job made current, cross-field and database-rule API errors in plain words (values kept), hint for freshers; summary line of each job |
| `pages/profile/SkillsPage.test.jsx` | 7 | S-1…S-6: add under its category, duplicate caught before sending, the API's 409 under the field, edit (also keeping its own name), delete after confirming, no category listed under "Other", last |
| `pages/profile/PreferencesPage.test.jsx` | 6 | R-1…R-7: empty for a new user and created on first save, duplicate and 21st role refused, clearing a list, work modes, employment types and salary, salary in the profile's currency; a role typed but not added stops the save with a message |
| `test/unsavedChanges.test.jsx` | 7 | Condition 2 (D9): in-app link, Back button, browser warning on reload or close, Sign out, same-page section link not blocked, no prompt when nothing changed, an open record form |
| `test/profileJourney.test.jsx` | 2 | J-1…J-4: fill every section, reload, sign out and in again (same data); a second user on the same browser sees none of it and gets 404 when changing the first user's entry by id; SEC-3 (each request with the signed-in user's token), SEC-4 (bodies hold only form fields), SEC-5 (nothing in browser storage), SEC-8 (no profile values in the console); SEC-7 (signed-out visitor sent to sign in, no API call) |
| `test/profileSecurity.test.js` | 5 | Source scans: no table or storage access from the browser (SEC-1), no raw HTML or `eval` (SEC-2), no `updateUser` in profile code (D6), no console or browser storage in profile code |

The existing Phase 4 test "no app source sends a `user_id`" also covers all
new files.

### Regression gates

| Check | Result |
| --- | --- |
| `frontend` `npm run lint` | 0 problems |
| `frontend` `npm run build` | Built: 682.11 kB JS (201.75 kB gzip), 20.45 kB CSS; chunk > 500 kB notice (Known Issue #4; was 631.89 kB) |
| Backend `pytest` (backend unchanged) | 406 passed, 0 failed |
| `supabase/tests` `npm test` (migrations unchanged) | 106 passed, 0 failed |
| `git diff --check` | Clean |
| Secret scan of `frontend/dist` | Publishable key and Supabase URL present (expected); secret key, Gemini key and key-shaped strings absent |
| Secret scan of every changed or untracked file (63 files, after the documentation updates) | No real key values, no key patterns, no sensitive file names |
| Files outside the plan | None changed under `backend/`, `supabase/`, `chrome-extension/`; `package.json`, the lock file and the Vite and ESLint config unchanged; both `.env` files last changed 2026-12-14 (before Phase 5) |

### Problems found by the tests and fixed

| Problem | Fix |
| --- | --- |
| The Phase 4 source scan failed: the first profile service listed `user_id` in a list of refused fields | Each endpoint now has a list of allowed fields instead (stronger) |
| After saving a work experience entry, leaving the page still asked about unsaved changes: the form reported "saved" one render too late | The navigation guard reads the current state from a ref, and forms report changes in layout effects |
| Focus on the first field with a server error failed in 1 of 3 runs (the form was still disabled) | Focus moves in a layout effect, after the form is enabled again |
| The tag list's text box and its list had the same accessible name | The list is named "… added" |

## Phase 5 — live browser check — 2026-12-17

Approved by the user to run exactly once (PHASE_5_PLAN §6.5) and run once.

**Result: 304 passed, 1 failed.** The one failure is the browser traffic
check "Every API and Supabase request got a response": 32 requests had no
recorded response (details below). Every other check passed. The test was not
re-run.

### Setup

- The local API (`uvicorn`, `127.0.0.1:8000`) and the Vite dev server
  (`localhost:5173`) against the live Supabase project. Both were started for
  this run and stopped afterwards.
- Headless Microsoft Edge driven over the DevTools protocol by a script in
  the session scratchpad (not committed), as in Phase 4. Gemini hosts were
  blocked in the browser.
- Two temporary users, `applymate-profile-test-<run>-a@example.com` and
  `…-b@example.com`, created already confirmed with the server-only admin API
  (`create_user` with `email_confirm`, as `verify_api.py` does). That call
  sends no email; the Register, Forgot password and Resend forms were never
  submitted.
- Synthetic data only: made-up names, institutions and companies,
  `example.com` addresses and a 555-01xx phone number.
- Any failed check would stop the browser steps; clean-up always runs.

### Rehearsals before the live run (fakes only)

The same script against a second Vite server (port 5174), the real FastAPI
app with the test fake database and locally signed tokens, and a fake
Supabase Auth. Nothing live was contacted.

| Rehearsal | Result |
| --- | --- |
| 1 | Stopped after 261 passed. The script expected user B to land on the dashboard, but the sign-in page keeps `?next=` of the page user A signed out from (Phase 4 behaviour; Known Issue #28). The script now accepts the landing page and then opens the dashboard |
| 2 | Stopped after 277 passed. The "no user A data" check matched user A's location "Bengaluru" in the page's own hint ("like Bengaluru or Remote (India)"), not in user A's data. User A's location is now a name unique to the run |
| 3 | **305 passed, 0 failed**; 0 email-sending calls, 0 Gemini calls, 0 users and 0 rows left |

The rehearsals changed only the test script, not the app.

### Results by section

| Section | Passed | Failed | Verified |
| --- | --- | --- | --- |
| Before starting | 4 | 0 | Web app and API use the same Supabase project; the web app calls the local API; API `/ready` 200 |
| Temporary users | 3 | 0 | Users A and B created already confirmed (no email); Edge started |
| Signed out | 4 | 0 | `/profile` and `/dashboard` send you to sign in (`?next=`); no API request while signed out |
| User A: new-user dashboard | 10 | 0 | 13% (2 of 15); the 13 missing items listed; each of the 12 profile items links to where it is fixed; the resume item has no link and says upload isn't available yet; "Edit profile" links to `/profile`; the "Phone number" link opens `/profile#phone` with that field focused |
| User A: My profile | 30 | 0 | Personal information, salary and links each saved with their message; one `PUT /api/profile/me` per save; "4.5 LPA" hint; saved link opens in a new tab with `rel="noopener noreferrer"`; completion 13% → 67%; contact email changed while the Supabase sign-in email stayed the same (read-only admin check) |
| User A: education | 22 | 0 | Empty state; two entries added; latest graduation first; 73% |
| User A: work experience | 24 | 0 | Current job without an end date and a past job added; "– Present" shown; 80% |
| User A: skills | 37 | 0 | Three skills added and grouped by category; 87%; a duplicate "Python" saved from a second tab that still showed the old list was refused by the API (409), sent once, with the message on the Skill field; Cancel asked before discarding |
| User A: job preferences | 18 | 0 | Roles, locations, work modes, employment type and salary (labelled INR) saved; 93% |
| User A: dashboard after filling | 4 | 0 | 14 of 15 complete, 93%; only "An uploaded resume" left, without a link |
| User A: unsaved changes | 17 | 0 | Leaving My profile with an edit showed the prompt; "Stay on this page" kept the typed value; "Leave without saving" left and saved nothing; the saved value was unchanged |
| User A: reload | 10 | 0 | After reloading, every value on all five pages was the same |
| User A: edit, delete and clear | 45 | 0 | One education, work experience and skill entry edited and one of each deleted (each delete asked first); the portfolio address and the location list cleared; still 93% |
| User A: sign out and in again | 21 | 0 | Sign out removed the saved session; the Back button showed no profile data; after signing in again every edited value was there and the deleted entries were gone |
| User B: sees none of user A's data | 22 | 0 | User B's own name and email, every other field empty; empty lists on all five pages; none of user A's values in the text or fields of any page |
| User B: cannot change user A's data | 11 | 0 | All 8 attempts from user B's session to change (`PUT`) or delete (`DELETE`) user A's education, experience and skill entries by id returned 404; user B's own lists stayed empty |
| Database check (read-only, before clean-up) | 9 | 0 | User A's saved and edited values in Supabase and unchanged by user B's attempts; contact email separate from the unchanged sign-in email; user B has only the sign-up profile row; no Storage files |
| Browser traffic and errors | 5 | **1** | Only the app, the local API and Supabase contacted; Supabase only under `/auth/v1/` (no `/rest/v1/` or `/storage/v1/` from the browser); the only refusals were the intended 1 × 409 and 8 × 404; no console errors or warnings, exceptions, dialogs or blocked requests. **Failed:** 32 requests without a recorded response |
| Clean-up | 8 | 0 | Both users deleted; no rows in the 8 tables and no Storage files for either; no user of the run left in Supabase Auth; Edge profile with the session deleted |

The full line-by-line output was kept in the session scratchpad (not committed).

### The failed check: 32 requests without a recorded response

The browser recorded 71 `GET /api/dashboard/stats` requests (40 with a
200 response, **31 without**) and 36 `GET /api/profile/me` (35 with a 200
response, **1 without**). It reported none of them as canceled or failed.
All 32 were background reads; no save is among them. For every other
endpoint the browser's request count matches the API log exactly.

The API log has 60 `GET /api/dashboard/stats -> 200` and 36
`GET /api/profile/me -> 200` lines from the app's request log, and 44 and 36
lines from uvicorn's access log. Uvicorn 0.56 writes its access line only if
the client connection is still open when the response starts (checked in its
source), so a request with an app log line but no access line finished after
the browser had closed the connection.

| Group | Requests | Evidence |
| --- | --- | --- |
| Never reached the API | 11 | 71 stats requests in the browser, 60 in the API log |
| Completed with HTTP 200 after the browser had closed the connection | 16 | 60 stats lines in the app log, 44 uvicorn access lines |
| Sent back by the server, but no response recorded by the browser | 5 | 4 stats (44 access lines, 40 recorded responses) and 1 profile (36 access lines, 35 recorded responses) |

**Suspected cause, not proven:** slow background completion reads. Each
`GET /api/dashboard/stats` took 1189–1832 ms on the server (median 1253 ms)
in this run, against about 5 ms in the rehearsals. These requests were
probably still in progress when the test moved on to the next page. The
browser did not report them as canceled, so this is not proven.

This was not a server failure: the API log has no 5xx responses and no error
lines. Every completion percentage the test checked on screen
(13 → 67 → 73 → 80 → 87 → 93%) was shown correctly. Follow-up: Known Issue #27.

### Browser requests

Hosts contacted: the Supabase project, `localhost:5173` and `localhost:8000`.
Supabase calls from the browser: 3 × `POST /auth/v1/token` (sign-in) and
2 × `POST /auth/v1/logout`, all successful.

### API server log

185 request lines: 166 × 200, 7 × 201, 3 × 204, 8 × 404 (user B on user
A's entries), 1 × 409 (the duplicate skill), 0 × 5xx; no error or traceback
lines. No key values from the `.env` files, no `Bearer` headers, no
JWT-shaped strings and no email addresses in the log. Passwords never reach
the API (sign-in goes from the browser to Supabase Auth).

### Snapshots (read-only, counts only)

| Item | Before | After |
| --- | --- | --- |
| Auth users (all) | 0 | 0 |
| Auth users matching test patterns | 0 | 0 |
| Rows in `profiles`, `education`, `experience`, `skills`, `resumes`, `job_applications`, `application_answers`, `user_preferences` | 0 each | 0 each |
| Storage folders / files | 0 / 0 | 0 / 0 |

The before and after snapshots are identical and empty.

### Clean-up and safety

- Both temporary users deleted; no rows, Storage files or users of the run
  left (checked by the script and by the after snapshot).
- No email was sent, no Gemini call was made, and no schema, migration or
  project setting was changed. Nothing was deployed.
