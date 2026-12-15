# Phase 3 plan — FastAPI backend APIs

**Status:** approved by the user on 2026-12-14 (all four decisions in §14,
with conditions) and implemented. The plan below is kept as approved;
differences in the build are listed in §16. Live API verification passed
75/75 on 2026-12-14. The approved real Gemini test timed out on its first call
(HTTP 504), so real answer generation is not verified (Known Issue #18).

Source of truth: the master prompt's Phase 3 section (modules, the 27 required
endpoints, acceptance criteria) plus the security rules that apply to every
phase.

---

## 1. Starting point (reviewed 2026-12-14)

| Area | What exists | Relevance to Phase 3 |
| --- | --- | --- |
| Backend | App factory `create_app()`, CORS (Bearer tokens, no cookies), settings validated at start-up, `GET /health`, `GET /ready`, 24 tests | Routers, auth and error handling plug into this factory |
| Empty folders | `routes/ services/ schemas/ database/ middleware/ utils/` | Phase 3 fills them |
| Database | 8 tables, 31 owner-only RLS policies, private `resumes` bucket with per-user folder policies, sign-up trigger creates each profile; verified live (57/57) | **No schema changes are needed for Phase 3** |
| Frontend | `services/api.js` already sends `Authorization: Bearer <Supabase access token>` | No frontend changes in Phase 3 |
| Supabase Auth | Project signs access tokens with an **asymmetric ES256 key** (one P-256 key published at `/auth/v1/.well-known/jwks.json`); e-mail confirmation is required for sign-up | Tokens can be verified locally with the public key; no JWT secret is needed anywhere |
| Installed SDKs | `supabase` 2.34.1 (PostgREST, Storage, Auth clients), `google-genai` 3.9.0 (supports `thinking_level=LOW`), `pymupdf` 2.2, `python-multipart`; `PyJWT[crypto]` 2.15.1 is already installed as a required dependency of `supabase-auth` | Everything Phase 3 needs is already installed |

Checked in the installed SDK source:

- Each per-request Supabase client can carry the user's token in its own
  `Authorization` header, and the PostgREST, Storage and Auth sub-clients pass
  headers **per request** rather than setting them on a shared HTTP client. One
  shared connection pool is therefore safe for all users.
- `supabase_auth.get_claims()` verifies the signature and expiry but **not** the
  audience, issuer or role. Phase 3 therefore verifies tokens with PyJWT, which
  checks all of them in one call.

---

## 2. Scope: what each endpoint does in Phase 3

The master prompt requires all 27 endpoints to work in Phase 3. Some of them
belong to features that later phases complete (resume parser in Phase 6, Gemini
in 7, voice in 8, autofill in 11). The rules also forbid placeholder or fake
endpoints. Each endpoint therefore ships a **real, tested first version**, and
the later phase deepens it without changing its URL.

| Module | Phase 3 delivers (working, tested) | Later phase adds |
| --- | --- | --- |
| Authentication verification | Bearer-token verification on every `/api` route; user id taken only from the token | Phase 4: register/login/logout/reset UI in React; Phase 10: extension session |
| Profile, education, experience, skills, preferences | Full CRUD with validation that mirrors the database rules | Phase 5: the dashboard forms |
| Resume upload / list / delete | PDF validation, upload to Storage **as the user**, metadata row, one active resume, short-lived download links | Phase 6: the Resume Management page |
| Resume parsing | PyMuPDF text extraction, rule-based contact details (e-mail, phone, links), section split (summary, education, experience, skills, projects, certifications), saved to `extracted_text`/`parsed_data`; **never touches the profile** | Phase 6: Gemini structuring into entries, review-and-approve UI, OCR for scanned PDFs |
| AI answers | `analyze-question` (rules first, Gemini when unclear) and `generate-answer` (Gemini, grounded only in the user's saved data, JSON output, lists missing information instead of inventing it). Returns a **draft**; nothing is saved | Phase 7: grammar/tone tools, job-description analysis, saving approved answers |
| Voice processing | `POST /api/voice/normalize`: turns a transcript into a structured value ("four point five lakhs per annum" → 450000 INR, "4.5 LPA") | Phase 8: microphone UI, Tamil-English handling, AI refinement |
| Autofill services | `detect` classifies form fields sent by a client using deterministic rules; `map-fields` returns the user's own values formatted for each field. Nothing is filled server-side | Phase 11: DOM extraction in the extension, Gemini for ambiguous fields, filling approved values |
| Application tracking | CRUD with filters and paging; "applied" and later statuses require `application_date` | Phase 13: tracker UI, confirmation dialog |
| Dashboard | Totals, status and platform breakdown, monthly activity, interview conversion, recent applications, profile completion | Phase 9/13: charts |
| Health | `/health` unchanged; `/ready` also checks that the token-signing keys can be fetched | — |

---

## 3. Endpoints

All `/api/*` routes require `Authorization: Bearer <Supabase access token>`.
The requirement is attached at router level, so no route can forget it. A test
lists every `/api` route from the OpenAPI schema and checks that each one
returns 401 without a token.

Endpoints marked **(+)** are additions beyond the master prompt's list. Section 10
explains why each one is proposed.

| Method | Path | Success | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | 200 | Liveness (public, unchanged) |
| GET | `/ready` | 200 / 503 | Config + Supabase + signing-key check (public) |
| GET | `/api/profile/me` | 200 | The caller's profile (re-created if missing) |
| PUT | `/api/profile/me` | 200 | Update any subset of profile fields |
| GET | `/api/profile/preferences` **(+)** | 200 | Job preferences (empty defaults if never saved) |
| PUT | `/api/profile/preferences` **(+)** | 200 | Create or update preferences |
| GET | `/api/education` | 200 | List, latest graduation first |
| POST | `/api/education` | 201 | Add |
| PUT | `/api/education/{id}` | 200 | Update any subset of fields |
| DELETE | `/api/education/{id}` | 204 | Delete |
| GET | `/api/experience` | 200 | List, newest start date first |
| POST | `/api/experience` | 201 | Add |
| PUT | `/api/experience/{id}` | 200 | Update |
| DELETE | `/api/experience/{id}` | 204 | Delete |
| GET | `/api/skills` | 200 | List |
| POST | `/api/skills` | 201 | Add (409 if the name already exists, ignoring case) |
| PUT | `/api/skills/{id}` **(+)** | 200 | Change name, proficiency or category |
| DELETE | `/api/skills/{id}` | 204 | Delete |
| POST | `/api/resume/upload` | 201 | Upload a PDF (multipart field `file`); becomes the active resume |
| GET | `/api/resume` | 200 | The caller's resumes, with 5-minute download links |
| POST | `/api/resume/parse` | 200 | Extract text and details from a resume (`resume_id`, default: active) |
| DELETE | `/api/resume/{id}` **(+)** | 204 | Delete the file from Storage, then its row |
| POST | `/api/ai/analyze-question` | 200 | Classify a question; say which profile data answers it |
| POST | `/api/ai/generate-answer` | 200 | Draft an answer from the user's saved data |
| POST | `/api/autofill/detect` | 200 | Classify form-field descriptions |
| POST | `/api/autofill/map-fields` | 200 | Return the user's values for detected fields |
| POST | `/api/voice/normalize` **(+)** | 200 | Interpret a dictated value |
| GET | `/api/applications` | 200 | List with `status`, `platform`, `search`, `limit` (≤100), `offset` |
| POST | `/api/applications` | 201 | Add |
| PUT | `/api/applications/{id}` | 200 | Update |
| DELETE | `/api/applications/{id}` | 204 | Delete (linked answers are kept and unlinked by the database) |
| GET | `/api/dashboard/stats` | 200 | Dashboard numbers |

### Conventions

- **IDs** are UUIDs in the path; a malformed ID returns 422.
- **PUT is a partial update.** Fields that are left out stay unchanged, and
  `null` clears an optional field. Required fields such as `degree` cannot be
  cleared.
- **Request bodies never contain `user_id`, `id` or timestamps.** Every schema
  rejects unknown fields, so a browser that sends `user_id` gets a 422, which
  enforces the master prompt's "never trust a user_id supplied by the browser".
- **Responses** contain the row's `id`, its fields, `created_at` and `updated_at`.
  `user_id` is omitted because it is always the caller's own.
- Money values (`current_ctc`, `expected_ctc`, `preferred_salary`) are annual
  amounts in `salary_currency`, accept at most 2 decimal places and are returned
  as JSON numbers. `total_experience` is in years and `notice_period` in days,
  matching the database.

### Request and response schemas (summary)

Validation mirrors the database `CHECK` rules exactly, so the user gets a clear
422 before the database is called. The database rules stay in place as the
backstop.

| Schema | Fields and rules |
| --- | --- |
| `ProfileUpdate` | `full_name` ≤200; `email` ≤320 with one `@`; `phone` ≤30; `date_of_birth` ≥ 1900-01-01 and not in the future; `location` ≤200; `linkedin_url`/`github_url`/`portfolio_url` start with http(s):// and are ≤500; `current_ctc`/`expected_ctc` ≥0; `salary_currency` is a 3-letter code; `total_experience` 0–60; `notice_period` 0–365; `professional_summary` ≤5000 |
| `Preferences` | `preferred_roles`, `preferred_locations`: ≤20 items each, each item 1–100 characters; `preferred_work_mode` ⊆ {onsite, remote, hybrid}; `preferred_employment_type` ⊆ the 6 employment types; `preferred_salary` ≥0 |
| `EducationCreate/Update` | `degree` 1–200 (required); `institution` 1–300 (required); `specialization` ≤200; `graduation_year` 1950–2100; `cgpa` 0–100 |
| `ExperienceCreate/Update` | `company_name`, `designation` 1–200 (required); `start_date` (required); `end_date` ≥ `start_date`; `is_current` true means `end_date` must be empty; `employment_type` is one of 6; `description` ≤5000 |
| `SkillCreate/Update` | `skill_name` 1–100 (required); `proficiency_level` is one of 4; `category` ≤50 |
| `ApplicationCreate/Update` | `company_name`, `job_title` 1–200 (required); `job_url` http(s), ≤2000; `application_platform` is one of 7; `application_status` is one of 7 (default `saved`); `applied`/`interview`/`selected`/`rejected` require `application_date`; `job_description` ≤50000; `notes` ≤10000; `location` ≤200; `interview_date` (date and time); `follow_up_date` |
| `ResumeOut` | `id`, `file_name`, `upload_date`, `is_active`, `has_extracted_text`, `parsed_at`, `download_url` (signed, 5 minutes) |
| `ParseResult` | `resume_id`, `page_count`, `characters`, `text_truncated`, `contact` {`name_guess`, `email`, `phone`, `linkedin_url`, `github_url`, `other_urls`}, `sections` {summary, education, experience, skills, projects, certifications: raw text}, `skills_found` [list], `warnings`, `method: "pymupdf+rules"` |
| `AnalyzeQuestionRequest` | `question` 1–2000; optional `application_id` (job context from the user's own application), or `job_title`, `company_name`, `job_description` (≤20000) |
| `AnalyzeQuestionResult` | `category` (one of about 16 values: contact, salary_expected, notice_period, motivation, behavioral, …), `answer_format` (short_text / long_text / number / date / yes_no / choice), `profile_fields` [keys], `can_answer_from_profile`, `needs_user_input`, `missing_information` [text], `method` (rules / ai) |
| `GenerateAnswerRequest` | the same context fields, plus `length` (short / detailed) and optional `user_notes` ≤2000 (facts the user adds, e.g. dictated) |
| `GenerateAnswerResult` | `answer` (or `null`), `length`, `used_facts` [text], `missing_information` [text], `needs_user_input`, `requires_approval: true`, `model` |
| `DetectRequest` | `page_url` (optional; not stored or logged), `fields` ≤200 × {`field_id`, `tag`, `input_type`, `name`, `element_id`, `label`, `placeholder`, `aria_label`, `nearby_text`, `options` ≤200, `required`}. **Typed values are never sent** |
| `DetectResult` | per field: `field_id`, `profile_field` or `null`, `kind` (profile / custom_question / unsupported / unknown), `confidence`, `matched_rule`; plus a summary |
| `MapFieldsResult` | per field: `field_id`, `profile_field`, `value`, `display_value`, `status` (ready / missing_profile_value / needs_answer / no_matching_option / unsupported / unmapped) |
| `VoiceNormalizeRequest/Result` | `transcript` 1–2000, optional `field` hint → `cleaned_text`, `field`, `value`, `display_value`, `confidence`, `notes` |
| `DashboardStats` | `applications` {`total`, `by_status`, `by_platform`, `monthly` (last 6 months), `interview_conversion`}, `recent_applications` (5), `upcoming_follow_ups` (5), `profile_completion` {`percent`, `missing` [items]} |

**Shared field vocabulary.** Autofill, question analysis and voice all use one
list of profile keys: `full_name, first_name, last_name, email, phone,
date_of_birth, location, linkedin_url, github_url, portfolio_url, current_ctc,
expected_ctc, total_experience, notice_period, professional_summary, skills,
current_company, current_designation, highest_qualification, institution,
graduation_year, cgpa, preferred_locations, preferred_roles`.

**Profile completion** is a published checklist of 15 items. Each counts
equally, and the response lists the ones still missing:
- profile fields: name, e-mail, phone, location, summary, total experience,
  current CTC, expected CTC, notice period, LinkedIn;
- at least one education entry;
- at least one experience entry, or total experience = 0 (a fresher);
- at least one skill;
- preferred roles set;
- an active resume.

---

## 4. Authentication: verifying Supabase access tokens

The `get_current_user` dependency runs on every `/api` request:

1. It reads `Authorization: Bearer <token>`. A missing header or a different
   scheme returns **401** with `WWW-Authenticate: Bearer`. Tokens in query
   strings or cookies are never accepted.
2. It takes the token's `kid` and looks it up in the project's public signing
   keys (JWKS), fetched from `SUPABASE_URL/auth/v1/.well-known/jwks.json`:
   - The keys are cached for 10 minutes.
   - An unknown `kid` triggers at most one refetch per minute, which handles
     Supabase key rotation without letting random tokens hammer Supabase.
3. It verifies the token with PyJWT:
   - **Algorithm allow-list:** ES256 or RS256, and it must match the key, so
     `none`/HS256 algorithm-confusion attacks fail.
   - The signature must be valid.
   - `exp`, `iat`, `sub`, `aud` and `iss` are all required.
   - `aud` must be `authenticated` and `iss` must be `SUPABASE_URL/auth/v1`
     (confirmed against a real token in the live test).
   - Clock-skew leeway is 10 seconds.
4. It checks the claims:
   - `role` must be `authenticated`, which rejects anon and service-role tokens.
   - `sub` must be a UUID.
   - Tokens with `is_anonymous = true` are rejected (403). ApplyMate requires a
     registered account.
5. It returns `CurrentUser(id, email, access_token)`. The token field is hidden
   from `repr` and is never logged.

Errors: all token problems return the same 401 "Invalid or expired token", so
the response does not hint at which check failed; the reason is logged without
the token. If the signing keys cannot be fetched, the API returns **503** rather
than 401, because that is an outage, not a bad token.

**Known trade-off:** a token stays valid until it expires (1 hour by default),
even after the user logs out. Supabase's own Data API behaves the same way.
Sensitive actions in later phases (account deletion, creating an extension
session) will call Supabase Auth to confirm the session is still live.

---

## 5. Authorization and data isolation (three layers)

1. **Identity comes only from the verified token.** Inserts set `user_id` from
   the token; request schemas cannot carry one.
2. **Owner scoping in code.** Every read, update and delete filters on
   `user_id = <token user>` as well as `id`. A row that is missing, or that
   belongs to someone else, returns **404** in both cases, so the API never
   reveals whether another user's ID exists.
3. **Row Level Security in the database.** Queries run *as the user* (the
   publishable key plus the user's own token), so Postgres applies the Phase 2
   owner-only policies even if the code had a bug. The secret key is **not used
   on any request path** in Phase 3.

Storage works the same way:
- The server generates the storage path as `<user_id>/<random uuid>.pdf`;
  the client's file name is never part of the path.
- Uploads, downloads and deletes run as the user, so the Phase 2 folder
  policies apply and Supabase records the user as the file's owner (Known
  issue #11).

---

## 6. How the backend talks to Supabase securely

| Aspect | Design |
| --- | --- |
| Transport | HTTPS to `https://<ref>.supabase.co` only, with certificate verification on. There is no direct Postgres connection and no database password in the backend |
| Services used | Auth (public signing keys only), PostgREST `/rest/v1` (tables), Storage `/storage/v1` (resume files) |
| Credentials per request | `apikey: <publishable key>` + `Authorization: Bearer <the user's access token>`. PostgREST verifies the token itself and runs the query as role `authenticated`, with `auth.uid()` set to the user, so RLS applies |
| Secret (service-role) key | Loaded and validated at start-up; **unused by any Phase 3 endpoint**; never logged or returned. Reserved for admin jobs in later phases (account deletion) and for the verification scripts |
| Connection reuse | One shared `httpx.Client` (keep-alive pool, timeouts) holds **no credentials**; a lightweight per-request Supabase client carries the user's token. A test proves that two users' requests never share an `Authorization` header |
| Timeouts | Database 10 s; Storage 30 s; signing keys 5 s. A timeout or network error returns 503 "temporarily unavailable" |
| Errors | Supabase error codes are translated into clear API errors (see §7); raw database messages, SQL and stack traces never reach the client |

---

## 7. Error handling

Every error has the same JSON shape (the frontend's `describeApiError` already
reads `detail`):

```json
{ "detail": "Skill 'Python' already exists", "code": "conflict", "request_id": "3f2c9a…" }
```

Validation errors (422) keep FastAPI's per-field `detail` list and add `code`
and `request_id`.

| Status | When |
| --- | --- |
| 400 | Malformed request (e.g. upload not sent as multipart) |
| 401 | Missing, invalid or expired token (also when Supabase rejects an expired token mid-request) |
| 403 | Anonymous Supabase user; or an RLS refusal (should never happen; logged as a bug) |
| 404 | Record not found **or not owned by the caller** |
| 409 | Duplicate skill; second active resume (race); resume limit (10) reached |
| 413 | File over 5 MB (checked from `Content-Length` before reading, then on the bytes read) |
| 415 | File is not a PDF (extension, `%PDF-` signature and PyMuPDF must all agree) |
| 422 | Validation failure; database rule violation (e.g. "Set application_date when marking an application as applied"); scanned PDF with no text layer |
| 429 | Per-user AI or parse rate limit; Gemini quota exhausted |
| 500 | Unexpected error: a generic message plus `request_id`; details go to the server log only |
| 502 | Gemini returned output that is not valid JSON or does not match the schema |
| 503 | Supabase, Gemini or the signing keys are unreachable |
| 504 | Gemini timed out |

Database error mapping:

| Postgres / PostgREST code | Response |
| --- | --- |
| `23505` unique violation | 409 |
| `23514` check violation | 422, with a friendly message per constraint name |
| `23503` foreign-key violation | 404 for `application_id` (it isn't the caller's) |
| `22P02`, `22007`, `22008` (bad input) | 422 |
| `42501` RLS refusal | 403 |
| `PGRST116` (expected one row) | 404 |
| `PGRST301`/`PGRST303` (JWT rejected) | 401 |

A small middleware adds an `X-Request-ID` to every response (exposed to the
browser through CORS) and `X-Content-Type-Options: nosniff`. It logs one line
per request: method, path (no query string), status and duration. **It never
logs headers, tokens, request bodies, file contents, prompts or answers.**

---

## 8. Gemini use in Phase 3

- One reusable `GeminiService`, built on the `google-genai` SDK:
  - The model comes from `GEMINI_MODEL`.
  - `thinking_level=LOW`, because default thinking took 27–63 s per call
    (Known issue #2).
  - Structured JSON output is validated against a Pydantic schema.
  - Timeout is 45 s; there are no automatic retries.
- The key stays on the server. SDK errors are logged by type and status only.
- **Data minimisation:** only the facts a question needs are sent. Date of
  birth, phone, e-mail and links are never sent, and salary only for salary
  questions.
- **No fabrication:** the system instruction forbids inventing jobs, skills,
  achievements, salaries or certifications. If the user's data is
  insufficient, the model must return `needs_user_input` and
  `missing_information` instead of an answer.
- **Prompt-injection containment:** question text and job descriptions are
  marked as untrusted data in the prompt. The model has no tools, its output
  is schema-constrained, it sees only the caller's own data, and every answer
  is a draft that needs the user's approval.
- **Cost control:**
  - per-user limit of 15 AI calls per minute (in-memory; see §11);
  - input size limits (question 2000 characters, job description 20000);
  - `analyze-question` tries the free deterministic rules before calling Gemini.

---

## 9. Files

### Created

```text
backend/app/
  dependencies.py               get_settings, get_current_user, get_repository, AI rate limit
  errors.py                     AppError types, JSON error handlers
  middleware/request_context.py request id, access log (no bodies/tokens), nosniff
  database/supabase_client.py   shared HTTP pool; per-request user-scoped Supabase client
  database/repository.py        all table and Storage operations for one user (owner filters)
  database/errors.py            Supabase/PostgREST/Storage errors -> AppError
  services/token_verifier.py    signing-key cache + JWT verification
  services/field_rules.py       shared field vocabulary + deterministic classifier
  services/autofill_service.py  detect and map-fields, value formatting (LPA, days, options)
  services/voice_service.py     spoken numbers, amounts, durations, e-mail, phone
  services/resume_parser.py     PyMuPDF extraction + rule-based details (serialized: PyMuPDF is not thread-safe)
  services/resume_service.py    upload / list / delete / parse workflow
  services/gemini_service.py    Gemini client wrapper (timeout, JSON schema, error mapping)
  services/answer_service.py    context building, prompts, analyze/generate
  services/dashboard_service.py stats and profile completion
  utils/rate_limit.py           in-memory per-user sliding-window limiter
  utils/text.py                 text normalisation helpers
  routes/profile.py  education.py  experience.py  skills.py  resume.py
         ai.py  autofill.py  voice.py  applications.py  dashboard.py
  schemas/common.py  profile.py  education.py  experience.py  skills.py  resume.py
          ai.py  autofill.py  voice.py  applications.py  dashboard.py
backend/tests/
  fakes.py                      in-memory repository that enforces ownership like RLS
  test_auth.py  test_supabase_client.py  test_errors.py  test_openapi.py
  test_profile.py  test_education.py  test_experience.py  test_skills.py
  test_applications.py  test_dashboard.py  test_resume.py  test_resume_parser.py
  test_autofill.py  test_voice.py  test_ai.py
backend/scripts/verify_api.py   live end-to-end check (temporary users, cleaned up)
docs/PHASE_3_PLAN.md            this plan
```

### Modified

| File | Change |
| --- | --- |
| `backend/app/main.py` | Register routers, error handlers, middleware, lifespan (shared HTTP pool), Bearer scheme in Swagger, `expose_headers` for `X-Request-ID` |
| `backend/app/config.py` | Derived properties only (signing-key URL, token issuer). **No new environment variables** |
| `backend/app/routes/health.py`, `database/supabase_health.py` | `/ready` also checks the signing keys |
| `backend/requirements.txt` | Add the pin `PyJWT[crypto]==2.15.1`: **already installed** (same version, required by `supabase-auth`); pinned because the code imports it directly |
| `backend/tests/conftest.py`, `test_health.py` | Shared fixtures (test signing key, fake user, dependency overrides); readiness check update |
| `docs/API_DOCUMENTATION.md`, `ARCHITECTURE.md`, `PROGRESS.md`, `TESTING_REPORT.md`, `KNOWN_ISSUES.md`, `PROJECT_PLAN.md`, `README.md` | Document what was built and tested |

### Not changed

`frontend/`, `chrome-extension/`, `supabase/` (no migrations), both `.env`
files and `.env.example` files.

---

## 10. Dependencies

**Nothing to install.** Phase 3 uses only packages already in `requirements.txt`:
`fastapi`, `pydantic`, `httpx`, `supabase` (PostgREST, Storage, Auth),
`google-genai`, `pymupdf`, `python-multipart`, and `PyJWT[crypto]` (already
present, gaining an explicit pin). `email-validator` is not added; e-mail
values are checked with the same rule the database uses.

Why the **(+)** endpoints are proposed:

| Endpoint | Reason |
| --- | --- |
| `GET/PUT /api/profile/preferences` | `user_preferences` exists and Phase 5 must save job preferences "through FastAPI", but the master list has no endpoint for it |
| `PUT /api/skills/{id}` | Phase 5 requires editing every section; skills is the only one without an update endpoint |
| `DELETE /api/resume/{id}` | Lets users remove files, supports the 10-resume storage cap, and is the building block for account deletion (Known issue #11) |
| `POST /api/voice/normalize` | "Voice processing" is a required Phase 3 module, but the list has no endpoint for it |

Observation for Phase 15: `pymupdf 2.2` pulls in `onnxruntime`, `numpy` and
layout packages (about 200 MB installed). It works, but it will make the Railway
image larger. This plan doesn't change it.

---

## 11. Security risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Reading or changing another user's records by changing IDs (IDOR) | Owner filter in every query + RLS as the user + 404 for others' IDs; live test swaps IDs between two real users |
| Trusting a `user_id` from the browser | Schemas reject `user_id`; inserts take it from the token |
| Forged or confused tokens (`alg: none`, HS256 with a public key, anon/service-role tokens, other projects' tokens) | Algorithm allow-list tied to the key; required `aud`, `iss`, `exp`, `sub`; `role` must be `authenticated`; offline tests for each case |
| Token still valid after logout (≤1 h) | Documented; later sensitive actions re-check the session with Supabase Auth |
| Secret-key leak | Not used on request paths; hidden from `repr`; never logged; secret scan before every commit |
| Gemini key leak | Backend only; SDK errors logged without request details |
| Prompt injection from job descriptions or questions | Untrusted-data framing, no tools, schema-constrained output, only the caller's data in context, approval required |
| Personal data sent to Google | Data minimisation (§8). **Note:** Google's terms for unpaid (free-tier) Gemini API use allow submitted content to be used to improve Google's products; check the current terms and use a billing-enabled key before real users' data is sent |
| AI cost or quota abuse | Per-user rate limit, input size limits, rules before Gemini |
| Malicious or oversized PDFs | 5 MB limit checked before reading; `%PDF-` signature + PyMuPDF open check; page cap (30); bucket also enforces PDF-only and 5 MB; server-generated paths; file name cleaned; PDFs are only read, never executed |
| Storage filling up | At most 10 stored resumes per user (409 with "delete an old resume") |
| Large request bodies | Length limits on every string and list (e.g. ≤200 autofill fields) |
| Download-link leakage | Signed URLs expire after 5 minutes and are created per request as the user |
| Error messages leaking internals | Generic 500 with `request_id`; database errors translated |
| Personal data in logs | Logs hold method, path, status, duration and request id; never bodies, tokens, prompts, answers or file contents |
| In-memory rate limits reset on restart and aren't shared across replicas | Acceptable for one Railway instance; documented in Known issues |
| Swagger publicly lists the API | Required by the master prompt; every private route still requires a valid token |

---

## 12. Testing

**Offline (pytest; no network, no real keys):**

- **Tokens:** a locally generated ES256 key pair signs test tokens. Cases:
  - valid token;
  - expired; wrong audience; wrong issuer;
  - `alg: none`; HS256; unknown `kid`; tampered signature;
  - missing `sub`; `role` anon or service_role; anonymous user;
  - missing or malformed header.
- **Every `/api` route without a token → 401**, listed automatically from the
  OpenAPI schema.
- **Routes** against an in-memory repository that enforces ownership like RLS:
  - success codes;
  - 422 for each validation rule;
  - 422 when `user_id` is sent;
  - 404 for unknown or others' IDs;
  - 409 duplicates;
  - partial-update semantics.
- **Supabase client layer** with a mock HTTP transport:
  - requests carry `apikey` plus the *caller's* token;
  - update/delete send both `id` and `user_id` filters;
  - two users' requests never share an `Authorization` header;
  - Supabase error codes map to the right status.
- **Resume:** PDFs generated in the test with PyMuPDF; covers size and type
  rejections, text and contact extraction, section split, the scanned (no-text)
  PDF case and truncation.
- **Autofill, voice and dashboard:** rule tables, unit conversions (LPA,
  days/months, years/months), select-option matching, completion formula and
  stats on fixture data.
- **AI:** a fake Gemini client, so no network or cost. Covers:
  - prompt contains only allowed facts;
  - schema-invalid output → 502;
  - timeout → 504;
  - quota → 429;
  - rate limit → 429.
- **Error format and `request_id`; OpenAPI** lists all endpoints and the Bearer
  scheme.

**Live (`python -m scripts.verify_api`, like Phase 2's script):**

1. Create two temporary confirmed users with the secret key and sign each in
   to get real tokens.
2. Call the real app in-process against the live project:
   - every endpoint as user A, including uploading and parsing a generated PDF;
   - about 3 real Gemini calls.
3. As user B, use A's IDs on every GET/PUT/DELETE and on the resume `parse`
   and `delete` endpoints; expect 404 with A's data unchanged.
4. Send no token, a tampered token and an expired-shape token; expect 401.
5. Always delete the files first, then both users, then check that nothing is
   left over.

**Regression:** the existing 24 backend tests, the 106 offline database
checks, frontend lint and build.

**Manual:** open `/docs`; every endpoint is listed with schemas and an
"Authorize" (Bearer) button.

### Acceptance criteria → evidence

| Master prompt criterion | Evidence |
| --- | --- |
| All required endpoints work | Offline route tests + live script calling every endpoint |
| Swagger documentation is available | `test_openapi.py` + manual `/docs` check |
| API validation works | 422 tests for every rule |
| Authentication and authorization are tested | Token tests, all-routes-need-auth test, live ID-swapping between two real users |

---

## 13. Implementation order

Each step ends with its tests passing before the next starts.

1. Foundations: errors, request-id middleware, shared HTTP pool, dependencies.
2. Token verification + tests.
3. Repository layer + header-isolation and filter tests.
4. Profile and preferences.
5. Education, experience, skills.
6. Applications and dashboard stats.
7. Resume upload / list / delete / parse.
8. Field rules, autofill, voice.
9. Gemini service and AI routes, rate limiting.
10. Live verification run (temporary users and about 3 Gemini calls; announced before running).
11. Swagger review, full regression, docs, secret scan, local commit; push only after approval.

---

## 14. Decisions requested at review

1. **Depth of resume-parse, AI and autofill endpoints:** real first versions
   now, deepened in Phases 6/7/11 (recommended), as described in §2.
2. **The four additions** in §10 (recommended: all four).
3. **Token verification:** locally with Supabase's published ES256 key via PyJWT
   (recommended; fast, no secret needed). The alternative, calling Supabase
   Auth on every request, adds a network round trip to each API call.
4. **Live verification run** against project `bmaclttadutadjsmdcgd` at step 10:
   two temporary users, deleted afterwards, plus about 3 Gemini calls.

## 15. Not in Phase 3

React pages (Phases 4, 5, 9) · extension code (10, 11) · database migrations ·
admin or service-key operations such as account deletion · OCR · saving or
approving AI answers (7) · Gemini for ambiguous autofill fields (11) ·
deployment (15).

## 16. As built (differences from this plan)

| Plan | As built | Why |
| --- | --- | --- |
| Timeouts: database 10 s, Storage 30 s | One client timeout for database and Storage: 30 s (5 s to connect). Signing keys 5 s, Gemini 45 s as planned | The shared connection pool is passed to the Supabase SDK, which uses that one client (and its timeout) for both database and Storage requests; 30 s covers a 5 MB upload |
| Services listed in §9 | Also `services/profile_service.py` (profile, preferences and the generic record create/update/delete with the "not found" and duplicate-skill rules) | Keeps routes thin; the plan implied it |
| Tests `test_education.py`, `test_experience.py`, `test_skills.py` | One `test_records.py` for the three record types, plus `test_text_utils.py` (formatting, rate limiter) | Same checks, less duplication |
| Gemini errors: catch `httpx` timeouts and network errors | Also catch `httpx2` errors; the test network block covers `httpx2`; its request log is silenced | `google-genai` 3.9 sends requests with `httpx2`, a separate fork of `httpx` (found during testing) |
| Error responses in Swagger | 401, 403, 422 and 503 documented on every `/api` route; 429 on resume parsing | 403 (anonymous account) and 503 (signing keys or database unavailable) can occur on any private route |
| Live run (§14 decision 4) "plus about 3 Gemini calls" | `scripts/verify_api.py` makes **no** Gemini calls: it never calls `generate-answer`, and it refuses to send any `analyze-question` question that the built-in rules do not answer | The approval conditions require separate approval, with data, cost and privacy explained, before any real Gemini call |

