# API documentation

Base URL: `http://localhost:8000` locally; the Railway URL in production.
Interactive documentation: `/docs` (Swagger UI, with an **Authorize** button),
`/redoc`, and the schema at `/openapi.json`. Swagger is generated from the code
and is the exact reference for every field; this page explains the rules.

## Conventions

### Authentication

Every `/api/...` endpoint needs the signed-in user's Supabase access token:

```text
Authorization: Bearer <access token from supabase.auth.getSession()>
```

The backend verifies the token itself with the project's public signing key
(ES256, fetched from `{SUPABASE_URL}/auth/v1/.well-known/jwks.json` and cached
for 10 minutes). It checks the signature, algorithm, key id, expiry, issuer
(`{SUPABASE_URL}/auth/v1`), audience and role (`authenticated`), and that the
user id is a UUID.

| Situation | Response |
| --- | --- |
| No header, or not `Bearer` | 401 `not_authenticated` "Missing bearer token" |
| Bad, expired, tampered or foreign token; the public anon key | 401 `not_authenticated` "Invalid or expired token" |
| Anonymous Supabase sign-in | 403 `forbidden` |
| Signing keys cannot be fetched (Supabase outage) | 503 `service_unavailable` |

401 responses carry `WWW-Authenticate: Bearer`. The user id always comes from
the token: any `id` or `user_id` in a request body is rejected (422).

**How the web app uses this (Phase 4).** The React app signs in with
`supabase-js`, which keeps the session and refreshes the access token before
it expires. `frontend/src/services/api.js` reads the current token for every
request. If the API still answers 401, the app refreshes the session once and
retries the request once; if that fails, it signs out of this browser and
shows the sign-in page with "Your session has ended". Error messages shown to
the user end with the response's `request_id` as "(Reference: …)", which
matches the API log line. The app never sends a `user_id`.

**How the profile pages use this (Phase 5).** The profile pages use only the
endpoints below: `GET/PUT /api/profile/me` and `/api/profile/preferences`
(sending only the fields that changed; `null` clears a field, `[]` clears a
list), `GET/POST /api/education|experience|skills` and
`PUT/DELETE /api/education|experience|skills/{id}` (an edit sends every
editable field, so the experience dates are always checked together), and
`GET /api/dashboard/stats` for the completion percentage. 422 errors are shown
under the field named in `loc`; checks across fields (`loc: ["body"]`) and
"A value breaks a data rule" above the form; a 409 for a duplicate skill under
the skill name; a 404 on edit or delete as "This entry no longer exists".

### Your data only

Every query runs **as the signed-in user** (their token is passed to Supabase,
so Row Level Security applies) and is also filtered by their user id. A record
that belongs to someone else is answered exactly like one that does not exist:
**404 `not_found`**. The server's secret key is never used to serve a request.

### Errors

Every error has the same body, and every response has an `X-Request-ID` header
with the same id:

```json
{ "detail": "Record not found", "code": "not_found", "request_id": "3f2a..." }
```

| Status | `code` | When |
| --- | --- | --- |
| 400 | `bad_request` | Malformed request (e.g. a non-numeric Content-Length) |
| 401 | `not_authenticated` | See Authentication |
| 403 | `forbidden` | Anonymous account, or the database refused the operation |
| 404 | `not_found` | No such record **for this user** |
| 409 | `conflict`, `resume_limit_reached` | Duplicate skill; more than 10 resumes |
| 411 | `length_required` | A body was sent without Content-Length |
| 413 | `payload_too_large`, `file_too_large` | Body over 1 MB (5 MB for uploads); PDF over 5 MB |
| 415 | `unsupported_file_type` | Upload is not a PDF |
| 422 | `validation_error` | Request fails validation; `detail` lists each field problem |
| 422 | `invalid_data`, `file_empty`, `pdf_empty`, `pdf_encrypted`, `pdf_too_many_pages`, `no_text_layer` | Valid request, but the data breaks a rule |
| 429 | `rate_limited`, `ai_quota` | Too many requests (see `Retry-After`); Gemini quota reached |
| 500 | `internal_error`, `database_error`, `storage_error` | Unexpected error; details are logged, never returned |
| 502 | `bad_upstream_response` | Gemini returned something unusable |
| 503 | `service_unavailable` | Supabase or Gemini unreachable or not configured |
| 504 | `upstream_timeout` | Gemini took longer than 45 s |

Validation `detail` is a list like
`[{"type": "less_than_equal", "loc": ["body", "notice_period"], "msg": "Input should be less than or equal to 365"}]`
(the submitted value is never echoed back).

### Request rules

- JSON bodies; unknown fields are rejected (422). Text is trimmed; blank
  optional text becomes `null`.
- `PUT` updates only the fields sent. Sending `null` clears an optional field;
  required fields (e.g. `degree`) cannot be cleared.
- Dates are `YYYY-MM-DD`; timestamps are ISO 8601. Money is a number in the
  profile's currency per year (INR by default), e.g. `450000` = 4.5 LPA.
- Body size: 1 MB, except resume upload (5 MB file).
- Rate limits per user: AI endpoints 15 / minute, resume parsing 10 / minute
  (in memory; see KNOWN_ISSUES).
- `POST` creating a record returns **201** with the record; `DELETE` returns
  **204** with no body.

## Health (no token)

### `GET /health`

Liveness check for Railway. Does not call Supabase.

```json
200 { "status": "ok", "service": "applymate-backend", "version": "0.1.0", "environment": "development" }
```

### `GET /ready`

Readiness: configuration present, Supabase Auth accepts the configured key, and
the token signing keys can be fetched. Reports variable **names**, never values.

```json
200 {
  "status": "ready",
  "checks": {
    "configuration": { "ok": true, "detail": "All required variables are set" },
    "supabase": { "ok": true, "detail": "Connected to Supabase" },
    "auth_keys": { "ok": true, "detail": "1 token signing key(s) available" }
  }
}
```

Any failing check gives **503** with `"status": "not_ready"` and the failing
check's `detail` (e.g. `"Missing: GEMINI_API_KEY"`).

## Profile

| Method and path | Purpose |
| --- | --- |
| `GET /api/profile/me` | My profile (created at sign-up; recreated if missing) |
| `PUT /api/profile/me` | Update any profile fields |
| `GET /api/profile/preferences` | My job preferences (defaults if never saved) |
| `PUT /api/profile/preferences` | Create or update job preferences |

Profile fields: `full_name` (≤200), `email` (contact e-mail, ≤320),
`phone` (≤30), `date_of_birth` (past date), `location` (≤200),
`linkedin_url` / `github_url` / `portfolio_url` (`http(s)://`, ≤500),
`current_ctc`, `expected_ctc` (≥0, per year), `salary_currency` (3 letters,
default `INR`, cannot be null), `total_experience` (years, 0–60, e.g. `2.5`),
`notice_period` (days, 0–365), `professional_summary` (≤5000).
The response adds `id`, `created_at`, `updated_at`.

Preference fields: `preferred_roles`, `preferred_locations` (≤20 items of
≤100 characters, duplicates removed), `preferred_work_mode` (`onsite`,
`remote`, `hybrid`), `preferred_employment_type` (`full_time`, `part_time`,
`internship`, `contract`, `freelance`, `temporary`), `preferred_salary` (≥0).

## Education, experience, skills

| Method and path | Purpose |
| --- | --- |
| `GET /api/education` | My education, latest graduation first |
| `POST /api/education` | Add: `degree`\*, `institution`\*, `specialization`, `graduation_year` (1950–2100), `cgpa` (0–100) |
| `PUT /api/education/{record_id}` | Update any fields |
| `DELETE /api/education/{record_id}` | Delete |
| `GET /api/experience` | My experience, newest start date first |
| `POST /api/experience` | Add: `company_name`\*, `designation`\*, `start_date`\*, `end_date`, `is_current`, `employment_type`, `description` (≤5000) |
| `PUT /api/experience/{record_id}` | Update any fields |
| `DELETE /api/experience/{record_id}` | Delete |
| `GET /api/skills` | My skills, in the order added |
| `POST /api/skills` | Add: `skill_name`\* (≤100), `proficiency_level` (`beginner`, `intermediate`, `advanced`, `expert`), `category` (≤50) |
| `PUT /api/skills/{record_id}` | Update any fields |
| `DELETE /api/skills/{record_id}` | Delete |

\* required. Rules: `end_date` cannot be before `start_date`; a current job
has no `end_date` (setting `is_current: true` clears it); skill names are
unique per user ignoring case and spaces (409 "You already have the skill
'Python'").

## Resume

| Method and path | Purpose |
| --- | --- |
| `POST /api/resume/upload` | Upload a PDF (multipart field `file`, ≤5 MB). It becomes the active resume. 201 |
| `GET /api/resume` | My resumes (newest first), `active_resume_id`, and a download link for each |
| `POST /api/resume/parse` | Extract text and details; body `{"resume_id": "..."}` or `{}` for the active one |
| `DELETE /api/resume/{resume_id}` | Delete the file and the record; the newest remaining resume becomes active. 204 |

- Upload checks the file really is a PDF (header and structure), refuses
  encrypted, empty or >30-page files, and allows 10 resumes per user. Files are
  stored in the private `resumes` bucket under `{user_id}/{random id}.pdf`.
- `download_url` is a signed link valid for **5 minutes**.
- Parse returns `page_count`, `characters`, `text_truncated`, `contact`
  (`name_guess`, `email`, `phone`, `linkedin_url`, `github_url`,
  `other_urls`), `sections` (summary, experience, education, skills, projects,
  certifications as text), `skills_found`, `warnings`, `method`
  (`pymupdf+rules`) and `parsed_at`. The result is saved on the resume record;
  **the profile is never changed** (the user reviews the result first). A
  scanned PDF without text gives 422 `no_text_layer`.

## Applications and dashboard

| Method and path | Purpose |
| --- | --- |
| `GET /api/applications` | List, newest first. Query: `status`, `platform`, `search` (company or title, ≤100), `limit` (1–100, default 50), `offset` (default 0) |
| `POST /api/applications` | Add: `company_name`\*, `job_title`\*, `job_description` (≤50000), `job_url`, `application_platform`, `application_status` (default `saved`), `application_date`, `location`, `interview_date`, `notes`, `follow_up_date` |
| `PUT /api/applications/{record_id}` | Update any fields |
| `DELETE /api/applications/{record_id}` | Delete (saved answers stay, unlinked) |
| `GET /api/dashboard/stats` | Statistics for my dashboard |

Platforms: `linkedin`, `naukri`, `company_website`, `ats`, `job_board`,
`referral`, `other`. Statuses: `saved`, `in_progress`, `applied`, `interview`,
`selected`, `rejected`, `withdrawn`. The submitted statuses `applied`,
`interview`, `selected` and `rejected` need an `application_date`.

The list returns `{ "items": [...], "total": 12, "limit": 50, "offset": 0 }`.

Dashboard stats return `applications` (`total`, `submitted`, `by_status`,
`by_platform`, `monthly` for the last 6 months by application date,
`interview_conversion` = % of submitted applications that reached interview or
selection), `recent_applications` (5), `upcoming_follow_ups` (5, open
applications only) and `profile_completion` (`percent`, `completed`, `total`,
`missing` field names).

The `missing` labels are part of the contract with the web app: since Phase 5
each label links to the page where it is fixed (the map is
`COMPLETION_LINKS` in `frontend/src/utils/profileOptions.js`). Changing a
label's text means updating that map; an unknown label is shown as plain text.

## Autofill (used by the extension in Phase 10–11)

| Method and path | Purpose |
| --- | --- |
| `POST /api/autofill/detect` | Classify form fields |
| `POST /api/autofill/map-fields` | Classify fields and return my value for each |

Body: `{"page_url": "optional, not stored", "fields": [...]}` with 1–200
fields. Each field: `field_id`\* plus whatever the page shows: `tag`
(`input`, `textarea`, `select`), `input_type`, `name`, `element_id`, `label`,
`placeholder`, `aria_label`, `nearby_text`, `options` (≤100) and `required`.
Field **values are never sent**.

`detect` returns each field's `kind` (`profile`, `custom_question`,
`unsupported`, `unknown`), the matched `profile_field` and a `confidence`, plus
a summary. Passwords, file inputs, check boxes, CAPTCHA, OTP and government or
bank ID fields are always `unsupported`.

`map-fields` returns for each field a `value` to enter (formatted for the
field: LPA or monthly salary, notice in days/weeks/months, the matching
dropdown option, the date format in the placeholder), a readable
`display_value` and a `status`:

| `status` | Meaning |
| --- | --- |
| `ready` | Value found; fill after the user approves |
| `missing_profile_value` | Field recognised, but my profile has no value |
| `no_matching_option` | I have a value but no dropdown option matches it (nothing is guessed) |
| `needs_answer` | Custom question: use the AI endpoints or voice |
| `unsupported` | Never filled automatically |
| `unmapped` | Not recognised |

Nothing is filled or submitted by the backend.

## Voice

`POST /api/voice/normalize` with `{"transcript": "...", "field": optional}`
turns dictated text into a value. `field` may be `expected_ctc`,
`current_ctc`, `notice_period`, `total_experience`, `email` or `phone`; without
it the field is guessed from the words.

```json
{ "transcript": "My expected salary is four point five lakhs per annum" }
→ { "cleaned_text": "My expected salary is four point five lakhs per annum", "field": "expected_ctc",
    "value": 450000, "unit": "per_year", "currency": "INR",
    "display_value": "4.5 LPA (₹4,50,000 per year)", "confidence": "high", "notes": [] }
```

Understands number words, lakh/crore/thousand, LPA, monthly amounts (converted
to yearly), "immediately", days/weeks/months, years and months of experience,
spoken e-mail addresses and phone numbers. Nothing is saved.

## AI (Gemini, server side only)

| Method and path | Purpose |
| --- | --- |
| `POST /api/ai/analyze-question` | Classify a question and say which profile values answer it and what is missing |
| `POST /api/ai/generate-answer` | Draft an answer from my saved data |

Body: `question`\* (≤2000) and optional job context: `application_id` (one of
my applications; another user's gives 404), `job_title`, `company_name`,
`job_description` (≤20000). `generate-answer` also takes `length` (`short`
≤80 words, or `detailed` 120–250) and `user_notes` (≤2000, extra facts typed or
dictated by the user).

- **analyze-question** uses built-in rules first (no Gemini call). Only when no
  rule matches is Gemini asked, and then it receives **only the question and
  the job title**. Returns `category`, `answer_format`, `profile_fields`,
  `can_answer_from_profile`, `needs_user_input`, `missing_information` and
  `method` (`rules` or `ai`).
- **generate-answer** sends Gemini the question, job context, user notes and
  only the profile facts the question needs: summary, experience, education,
  skills, preferred roles and work mode; salary only for salary questions;
  location only for location questions; grades only for education questions.
  **Name, date of birth, phone, e-mail and profile links are never sent.**
  With an empty profile and no notes, Gemini is not called. The model must not
  invent facts: when the data is not enough it returns `needs_user_input: true`
  with `missing_information` and no answer. Every result has
  `requires_approval: true` and **nothing is saved**.
- Gemini errors: quota → 429 `ai_quota`; timeout (45 s) → 504; unusable
  output → 502; unreachable or misconfigured → 503. No automatic retries.
