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
