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
