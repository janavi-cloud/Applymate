# Phase 5 plan — User profile management

| Item | State |
| --- | --- |
| Plan | Written 2026-12-15; approved with the recommended decisions D1–D11 and 11 conditions |
| Implementation | Built 2026-12-17; verified offline (369/369 frontend tests, all gates in §6.4 pass). See §12 for what differs from this plan |
| Base commit | `0124333` on `main` (Phase 4, pushed) |
| Backend changes | None (all endpoints exist since Phase 3) |
| Database / migration changes | None (all tables and rules exist since Phase 2) |
| New dependencies | None |
| Live checks | Browser check (§6.5) run once on 2026-12-17, with approval: **304 passed, 1 failed** (browser traffic check: 32 background reads without a recorded response; suspected cause slow completion reads, not proven; Known Issue #27). Not re-run. See §12.5 |
| Commit and push | Not done: wait for separate approval |

Phase 5 builds the screens where a signed-in user manages their own profile:
personal information, education, work experience, technical skills, salary,
notice period, job preferences and links. It also shows a profile completion
percentage on the dashboard and the profile pages. Everything is saved to
Supabase through the existing FastAPI endpoints with the user's own token. The
browser never reads or writes database tables directly.

Contents

1. Existing implementation analysis
2. Exact files to create or modify
3. Feature-by-feature implementation steps
4. API and database mapping
5. Validation and security considerations
6. Test cases and expected results
7. Risks and dependencies
8. Acceptance criteria
9. Operations requiring separate approval
10. Decisions requested at review
11. Not in Phase 5
12. As built

---

## 1. Existing implementation analysis

Reviewed read-only on 2026-12-15 at commit `0124333`. Sources: the master prompt
(Phases 2, 3, 5 and 9, UI/UX rules §7, development rules §8), `backend/app`,
`supabase/migrations`, `frontend/src`, `backend/scripts` and `docs/`.

### 1.1 What Phase 5 asks for

The master prompt's Phase 5 ("User profile dashboard") lists eight sections.
The six features in the request cover all eight:

| Requested feature | Master prompt sections | Where it is saved |
| --- | --- | --- |
| 1. Personal information | 1 Personal information, 8 Social and professional links | `profiles` row |
| 2. Education (add, edit, delete) | 2 Education | `education` rows |
| 3. Work experience (add, edit, delete) | 3 Work experience | `experience` rows |
| 4. Technical skills | 4 Technical skills | `skills` rows |
| 5. Job preferences | 5 Salary information, 6 Notice period, 7 Job preferences | `profiles` (salary, notice period) and `user_preferences` |
| 6. Profile completion and dashboard | "Profile completion percentage" | Computed by `GET /api/dashboard/stats` |

Required behaviour: add, edit, delete, save, form validation, loading
indicators, success and error messages, and profile completion. "All
information must be saved to Supabase through FastAPI. Do not use hardcoded
profile information."

Acceptance criterion (master prompt): *the user must be able to create and
update their profile and retrieve the same information after refreshing the
page or logging in again.*

Later phases that touch the same screens:

- **Phase 6** owns resume upload and parsing. Phase 5 does not change resumes.
- **Phase 9** owns the full app shell: sidebar, modal dialogs, toast
  notifications and 16 pages, including "My Profile", "Education",
  "Experience", "Skills" and "Settings". Phase 5 builds those four pages with
  the final routes, so Phase 9 only has to restyle them and add the sidebar.

### 1.2 Backend APIs (Phase 3): all needed endpoints exist

All endpoints need `Authorization: Bearer <Supabase access token>`. The backend
verifies the token (ES256, locally), scopes every query by the token's user id
and calls Supabase with the user's token, so Row Level Security applies too.

| Endpoint | Behaviour that matters for the UI |
| --- | --- |
| `GET /api/profile/me` | The caller's profile. Created at sign-up by a trigger; re-created if missing |
| `PUT /api/profile/me` | Partial update: omitted fields stay unchanged, `null` clears a field. `salary_currency` cannot be null |
| `GET /api/profile/preferences` | Returns defaults (empty lists, null salary) if the user has no row yet |
| `PUT /api/profile/preferences` | Partial upsert (creates the row the first time). An empty list clears a list field; lists cannot be null |
| `GET /api/education` | Sorted by `graduation_year` desc, then `created_at` desc |
| `POST /api/education` → 201, `PUT`/`DELETE /api/education/{id}` → 200 / 204 | Unknown or other user's id → 404 |
| `GET /api/experience` | Sorted by `start_date` desc, then `created_at` desc |
| `POST /api/experience` → 201, `PUT`/`DELETE /api/experience/{id}` → 200 / 204 | Setting `is_current: true` clears `end_date`, unless `end_date` is sent in the same request (that is a 422) |
| `GET /api/skills` | Sorted by `created_at` asc |
| `POST /api/skills` → 201, `PUT`/`DELETE /api/skills/{id}` → 200 / 204 | Duplicate name (ignoring case and outer spaces) → 409 with "You already have the skill '…'" |
| `GET /api/dashboard/stats` | Includes `profile_completion: {percent, completed, total, missing[]}` |

Request bodies use `extra="forbid"`, so a body that contains `user_id` (or any
unknown field) is refused with 422. Whitespace is stripped; a blank optional
text becomes `null`.

Errors always have the shape `{"detail", "code", "request_id"}`:

- 422 from request validation: `detail` is a list of
  `{type, loc: ["body", field, (index)], msg, …}` (the submitted value is removed).
  Checks across fields (for example end date before start date) have
  `loc: ["body"]` only.
- 422 from a database CHECK rule (Postgres 23514): `detail` is
  "A value breaks a data rule" (a string, no field).
- 409 Conflict (duplicate skill), 404 Not found, 401 (handled by the API client),
  403 (anonymous sign-in), 5xx with a request id.

CORS already allows `GET, POST, PUT, DELETE` and the `Authorization` and
`Content-Type` headers. The browser has only used `GET` so far (Phase 4 live
check 2), so `PUT`/`DELETE` from the browser is first exercised live in this
phase (§6.5).

**Missing APIs: none.** Every Phase 5 operation maps to an existing endpoint
(§4). One optional, additive backend change is listed as decision D3 (stable
keys for missing completion items); it is not needed for the recommended design.

### 1.3 Database (Phase 2): all needed tables and rules exist

| Table | Columns used in Phase 5 | Rules (CHECK / index) |
| --- | --- | --- |
| `profiles` (one row per user, `id` = auth user id) | full_name, email, phone, date_of_birth, location, linkedin_url, github_url, portfolio_url, current_ctc, expected_ctc, salary_currency, total_experience, notice_period, professional_summary | Length limits; email `^[^@\s]+@[^@\s]+$`; URLs `^https?://`; money `numeric(14,2) ≥ 0`; `salary_currency ~ '^[A-Z]{3}$'`, not null, default INR; `total_experience numeric(4,1)` 0–60; `notice_period smallint` 0–365; DOB ≥ 1900-01-01 |
| `education` | degree, specialization, institution, graduation_year, cgpa | degree 1–200, institution 1–300 (after trim); year 1950–2100; `cgpa numeric(5,2)` 0–100 |
| `experience` | company_name, designation, employment_type, start_date, end_date, description, is_current | `start_date` not null; end ≥ start; a current job has no end date; employment type enum |
| `skills` | skill_name, proficiency_level, category | name 1–100 after trim; proficiency enum; category ≤ 50; unique `(user_id, lower(btrim(skill_name)))` |
| `user_preferences` (one row per user) | preferred_roles, preferred_locations, preferred_work_mode, preferred_salary, preferred_employment_type | Lists not null, default `{}`; ≤ 20 roles / locations; work mode and employment type limited to their enums |

Row Level Security: owner-only `select/insert/update/delete` policies on every
table (`auth.uid() = user_id`, or `= id` for `profiles`). Verified live in
Phase 2 (`verify_database.py`) and through the API in Phase 3
(`verify_api.py`: user B cannot read, change or delete user A's records; 404).

**Missing database capabilities: none.** No schema or migration change is
planned.

### 1.4 Profile completion (already computed by the backend)

`dashboard_service.profile_completion` counts 15 items:

| # | Item (exact label returned in `missing`) | Done when |
| --- | --- | --- |
| 1–10 | "Full name", "E-mail", "Phone number", "Location", "Professional summary", "Total experience", "Current CTC", "Expected CTC", "Notice period", "LinkedIn profile" | The profile field is not empty |
| 11 | "At least one education entry" | ≥ 1 education row |
| 12 | "At least one work experience entry (or total experience 0 for freshers)" | ≥ 1 experience row, or `total_experience` is 0 |
| 13 | "At least one skill" | ≥ 1 skill row |
| 14 | "Preferred roles" | `preferred_roles` not empty |
| 15 | "An uploaded resume" | An active resume (Phase 6) |

`percent = round(completed × 100 / 15)`. Because resume upload belongs to
Phase 6, **the highest value a user can reach in Phase 5 is 14/15 = 93%.**
The response has labels only, not stable keys (see D3).

Phase 5 does not recalculate completion in the browser: it shows the backend's
numbers so that the dashboard, the profile pages and (later) the extension agree.

### 1.5 Frontend today (Phase 4)

| Area | What exists | Reuse in Phase 5 |
| --- | --- | --- |
| Routing | `routes.jsx` with `createBrowserRouter`; `ProtectedRoute` → `AppLayout` → `/dashboard` | Add `/profile/*` routes inside the same protected layout |
| Layout | `AppLayout`: header with logo, user email and Sign out. Phase 9 replaces it | Add two header links (Dashboard, Profile) |
| API client | `services/api.js`: Axios, attaches the access token, refreshes once and retries once on 401, then signs out; `describeApiError` turns errors into a sentence with the request id | Reuse as is. Add a field-error reader for 422/409 (`describeApiError` shows "Request failed (HTTP 422)" for list details) |
| Data loading | `useApiResource(path)` → `{status, data, error, reload}` | Reuse; add `refresh()` that reloads without hiding the current data |
| Forms | `useForm(initialValues, validate)`: string values only, focus on first invalid field on submit, `clear()` | Extend additively: checkboxes, list values, reset to server values, changed-field diff, server errors |
| Form controls | `FormField` (label, hint, error, `aria-describedby`; renders `<input>` only), `PasswordField`, `SubmitButton` (full width, spinner), `Alert` (error / success / info) | Extend `FormField` with `as="textarea"` and `as="select"`; add checkbox, checkbox group, list ("tag") input and inline confirm components |
| Validation | `utils/validation.js` (name, email, password) | Reuse `validateFullName`, `validateEmail`; add `utils/profileValidation.js` |
| Dashboard | `DashboardPage`: profile card (name, email, member since) and completion card (percent, progress bar, "Still to add" list); local `Card` with loading / error / Try again | Move the completion card and the loading/error block into shared components; add links to the sections |
| Tests | Vitest + Testing Library; `renderApp` (real routes, StrictMode, fake Supabase); `installFakeBackend(routes)` (Axios adapter, exact `METHOD /path` keys); 235 tests in 19 files | Add a stateful fake of the profile endpoints; let `installFakeBackend` match paths with ids |
| Supabase in the browser | Auth only (`supabase.auth.*`); no `supabase.from(…)` anywhere | Keep it that way: all data through FastAPI (security test, §6.3) |

### 1.6 Gaps and findings

1. **No backend or database gaps** (§1.2, §1.3).
2. **Frontend gaps:** profile pages and routes; select, textarea, checkbox,
   checkbox-group and list inputs; reading 422/409 errors into field messages;
   partial updates that send only changed fields; formatting of money (INR
   lakh grouping) and dates; delete confirmation; completion links.
3. **API detail to respect:** `PUT /api/experience/{id}` checks the date rules
   only against fields sent in the same request. If only `start_date` is sent
   and it is after the stored `end_date`, the request passes validation and
   the database CHECK refuses it ("A value breaks a data rule"). The UI always
   sends `start_date`, `end_date` and `is_current` together, so the API's own
   validation catches it and names the problem.
4. **Rounding detail:** the database stores `total_experience` with one
   decimal and `cgpa` with two, and rounds longer input silently. The UI
   accepts at most one and two decimals so the saved value is what the user typed.
5. **Contact email vs sign-in email:** `profiles.email` starts as the sign-up
   email (database trigger) but is a separate value. Changing it changes the
   contact email used later for applications, not the sign-in email (see D6).
6. **Completion labels** are display text, not keys. Links from missing items
   to sections need a label map in the frontend (D3).
7. **Test fixture:** `fakeBackend.js` `STATS` says `total: 13`; the real API
   returns 15. New tests use realistic values. The existing fixture stays
   (changing it is not needed).

---

## 2. Exact files to create or modify

Paths are relative to the repository root. No file outside this list changes.

### 2.1 Created

**Services and utilities** (`frontend/src/`)

| File | Purpose |
| --- | --- |
| `services/profileService.js` | The only module that calls the profile endpoints: `getProfile`, `updateProfile(changes)`, `getPreferences`, `updatePreferences(changes)`, `listRecords(kind)`, `createRecord(kind, body)`, `updateRecord(kind, id, body)`, `deleteRecord(kind, id)`, `getCompletion()`. `kind` is checked against `education`, `experience`, `skills`; ids are URL-encoded |
| `services/profileService.test.js` | Method, path and body for every call; unknown `kind` refused; no `user_id` in any body |
| `services/apiErrors.js` | `readApiError(error)` → `{ status, message, fieldErrors }`: maps 422 `loc` to field names, 409 to the skill name field, model-level and database-rule 422s to a form message; reuses `describeApiError` for the message and request id |
| `services/apiErrors.test.js` | All error shapes in §3.0.4 |
| `utils/profileOptions.js` | Option lists and labels (employment types, work modes, proficiency levels, currencies, skill category suggestions), field limits, and the completion label → link map |
| `utils/profileValidation.js` | Validation rules for every form (§5.1); limits match the API and database |
| `utils/profileValidation.test.js` | Each rule at and around its limits |
| `utils/profileFormat.js` | Money formatting (`Intl.NumberFormat('en-IN')`, "4.5 LPA" hint), date and date-range display, enum labels, conversion between API values and form values, and the changed-field diff |
| `utils/profileFormat.test.js` | Formatting, conversions and diff |

**Hooks**

| File | Purpose |
| --- | --- |
| `hooks/useRecordList.js` | List + add + update + delete for one record kind; reloads the list from the server after each change; tracks which item is busy |
| `hooks/useHashFocus.js` | After a page has loaded, focuses the field named in the URL hash (for completion links such as `/profile#phone`). Only ids from the known field list are used |
| `hooks/useForm.test.jsx` | Existing behaviour (unchanged) plus the new functions (§3.0.3) |

**Components**

| File | Purpose |
| --- | --- |
| `components/CheckboxField.jsx` | A labelled checkbox ("I currently work here") |
| `components/CheckboxGroup.jsx` | `fieldset` + `legend` + checkboxes for a list value (work modes, employment types) |
| `components/TagListField.jsx` | A list of short texts (preferred roles, locations): text box + Add button, Enter adds, removable chips, counter "3 of 20", duplicate and length checks |
| `components/ConfirmInline.jsx` | Inline "Delete this entry? Delete / Cancel" (modal dialogs are Phase 9) |
| `components/ResourceStatus.jsx` | The loading / error + "Try again" block, moved out of `DashboardPage` so every page uses the same one |
| `components/ProfileCompletion.jsx` | Completion percent, progress bar and missing items with links; a full and a compact version. Moved out of `DashboardPage` |
| `components/RecordList.jsx` | Shared list behaviour for education, experience and skills: empty state, Add form, inline Edit, Delete with confirm, messages |
| `components/formControls.test.jsx` | `FormField` as textarea/select, `CheckboxField`, `CheckboxGroup`, `TagListField`, `ConfirmInline` |
| `components/ProfileCompletion.test.jsx` | Links for every known label, plain text for unknown labels, resume item without a link, 100% state, progress bar values |

**Layout and pages**

| File | Purpose |
| --- | --- |
| `layouts/ProfileLayout.jsx` | Heading "My profile", section navigation (My profile, Education, Experience, Skills, Preferences), compact completion meter; gives pages a `refreshCompletion()` function through the outlet context |
| `pages/profile/ProfilePage.jsx` | Route `/profile`: three cards, each with its own form and Save button: Personal information, Salary and notice period, Social and professional links |
| `pages/profile/PersonalInfoForm.jsx` | Card 1 form |
| `pages/profile/SalaryForm.jsx` | Card 2 form |
| `pages/profile/LinksForm.jsx` | Card 3 form |
| `pages/profile/ProfilePage.test.jsx` | §6.1 P-* cases |
| `pages/profile/EducationPage.jsx`, `EducationForm.jsx`, `EducationPage.test.jsx` | Route `/profile/education`; §6.1 E-* cases |
| `pages/profile/ExperiencePage.jsx`, `ExperienceForm.jsx`, `ExperiencePage.test.jsx` | Route `/profile/experience`; §6.1 X-* cases |
| `pages/profile/SkillsPage.jsx`, `SkillForm.jsx`, `SkillsPage.test.jsx` | Route `/profile/skills`; §6.1 S-* cases |
| `pages/profile/PreferencesPage.jsx`, `PreferencesPage.test.jsx` | Route `/profile/preferences`; §6.1 R-* cases |

**Tests and test helpers** (`frontend/src/test/`)

| File | Purpose |
| --- | --- |
| `test/fakeProfileApi.js` | Stateful, in-memory fake of the profile, preferences, record and stats endpoints, separated by user (by access token). Mirrors the API's rules that the UI depends on: partial updates, 201/204, 404 for unknown ids, 409 duplicate skill, 422 shapes, list order and the completion calculation |
| `test/profileJourney.test.jsx` | Fill every section → "refresh" (new app render) → same data; sign out → sign in → same data; second user sees none of the first user's data |
| `test/profileSecurity.test.js` | Static and request checks (§6.3) |

### 2.2 Modified

| File | Change |
| --- | --- |
| `frontend/src/routes.jsx` | Add `/profile` (index), `/profile/education`, `/profile/experience`, `/profile/skills`, `/profile/preferences` under `ProtectedRoute` → `AppLayout` → `ProfileLayout` |
| `frontend/src/layouts/AppLayout.jsx` | Add header links "Dashboard" and "Profile" (`NavLink`, `aria-current`). Sign out unchanged |
| `frontend/src/hooks/useForm.js` | Additive only: checkbox values, `setValue`, `reset(values)`, `changes()`, `isDirty`, server field errors, focus on first field with a server error. Existing callers (sign-in pages) keep working unchanged |
| `frontend/src/hooks/useApiResource.js` | Additive: `refresh()` reloads while keeping the current data visible |
| `frontend/src/components/FormField.jsx` | Additive: `as="textarea"` and `as="select"` (with `children` options); default stays `<input>` |
| `frontend/src/components/SubmitButton.jsx` | Additive: `fullWidth` prop (default `true`, so existing pages look the same) for inline Save buttons |
| `frontend/src/pages/DashboardPage.jsx` | Use `ResourceStatus` and `ProfileCompletion`; add "Edit profile" link on the profile card |
| `frontend/src/pages/DashboardPage.test.jsx` | Existing assertions kept; add link checks |
| `frontend/src/test/fakeBackend.js` | Additive: optional fallback handler so routes with ids (`PUT /api/education/<id>`) can be answered; existing exact-key routes unchanged |

**Documentation** (updated at the end of implementation, as in Phase 4)

| File | Change |
| --- | --- |
| `docs/PROGRESS.md` | Phase 5 row and section |
| `docs/TESTING_REPORT.md` | Phase 5 offline results; live results after the approved live check |
| `docs/ARCHITECTURE.md` | Routes table and frontend layout (profile pages, shared form controls) |
| `docs/API_DOCUMENTATION.md` | How the web app uses the profile endpoints; note that completion labels are used by the web app to link to sections |
| `docs/KNOWN_ISSUES.md` | 93% maximum until Phase 6; completion links depend on label text; experience date rule note |
| `docs/PROJECT_PLAN.md` | Link to this plan; Phase 5 decisions |
| `README.md` | Status block: Phase 5 |
| `docs/PHASE_5_PLAN.md` | "As built" section at the end |

### 2.3 Not changed

- `backend/**` (no endpoint, schema or service change; see D3 for the only optional exception)
- `supabase/**` (no migration, no `config.jsonc` change, no `config push`)
- Any `.env` file
- `frontend/package.json`, `frontend/package-lock.json` (no new dependency), `frontend/vite.config.js`, ESLint config, `index.html`
- `extension/**`
- Live-check driver scripts stay in the session scratchpad, as in Phase 4, and are not committed

---

## 3. Feature-by-feature implementation steps

### 3.0 Shared foundations

#### 3.0.1 Routes and navigation

| Route | Page | Phase 9 page it becomes |
| --- | --- | --- |
| `/profile` | My profile: personal information, salary and notice period, links | 6 My Profile |
| `/profile/education` | Education list | 7 Education |
| `/profile/experience` | Work experience list | 8 Experience |
| `/profile/skills` | Skills | 9 Skills |
| `/profile/preferences` | Job preferences | Part of My Profile or Settings (Phase 9 decides) |

All five routes sit inside `ProtectedRoute`, so a signed-out visitor goes to
`/login?next=/profile/...` and comes back after signing in (Phase 4 behaviour,
`safeNextPath`). `ProfileLayout` shows the section navigation and a compact
completion meter. Phase 9 adds the sidebar; the routes stay the same.

#### 3.0.2 Loading and saving pattern

1. A page loads its data with `useApiResource` (or `useRecordList`) and shows
   `ResourceStatus` while loading or after an error (with "Try again").
2. The form is mounted **after** the data has loaded, with the server values as
   its initial values. Nothing is pre-filled from fixed data.
3. On Save: validate in the browser → build the payload from an explicit list
   of the form's fields (never by copying objects) → for the profile and
   preferences, send only fields whose normalized value differs from the
   server value → on success, `reset()` the form to the returned server values,
   show a success message (`role="status"`) and call `refreshCompletion()`.
4. If nothing changed, no request is sent and the form says "No changes to save."
5. While saving, the Save button shows a spinner and is disabled (no double submit).
6. On failure the typed values stay in the form; the error appears on the field
   or above the form (§3.0.4).
7. Lists (education, experience, skills) are reloaded from the server after
   each add, edit or delete, so the order always matches the server's sort.

React StrictMode runs effects twice in development, so each page loads its
data twice in development (production builds load once). This is expected and
was already observed in Phase 4.

#### 3.0.3 Form infrastructure (additive changes)

`useForm` keeps its current behaviour and gains:

| Addition | Use |
| --- | --- |
| Checkbox support in `field(name)` (`checked` for `type="checkbox"`) | "I currently work here" |
| `setValue(name, value)` | List and checkbox-group values |
| `reset(values)` | New baseline after load or save; clears touched, submitted and server errors |
| `changes(normalize)` / `isDirty` | Changed-field diff for partial updates; "Unsaved changes" note |
| `setServerErrors({field: message})` | Show 422/409 messages on fields; a field's server error clears when the user edits it; focus moves to the first such field |

`FormField` gains `as="textarea"` (with a character counter in the hint for
long text) and `as="select"`. New components: `CheckboxField`,
`CheckboxGroup`, `TagListField`, `ConfirmInline`, `ResourceStatus`,
`ProfileCompletion`, `RecordList`. All follow the existing pattern: visible
label, hint and error linked with `aria-describedby`, `aria-invalid` on errors.

No form or validation library is added (development rule: no unnecessary dependencies).

#### 3.0.4 Error handling

`readApiError(error)` turns every failure into what the form shows:

| Situation | Response | What the user sees |
| --- | --- | --- |
| Field validation | 422, `detail` list with `loc: ["body", field, …]` | Message under that field; focus moves there. List items (`["body","preferred_roles",3]`) map to the list field |
| Cross-field validation | 422, `loc: ["body"]` | Message above the form, for example "End date can't be before the start date." (known API messages get friendly text; others are shown as sent, without the "Value error," prefix) |
| Database rule | 422, `detail` "A value breaks a data rule" | Message above the form: "A value breaks a data rule. Check the dates and numbers and try again." |
| Duplicate skill | 409 | Message under the skill name: the server's text ("You already have the skill 'Python'") |
| Record gone (deleted in another tab) | 404 on PUT/DELETE | Info message "This entry no longer exists." and the list reloads |
| Session refused | 401 | Existing client: refresh once, retry once, then sign out and go to sign-in |
| Anonymous account | 403 | Error message with the server's detail |
| Backend down / timeout | no response / `ECONNABORTED` | "Cannot reach the backend…" / "The backend took too long to respond"; typed values stay |
| Server error | 5xx | Server detail with "(Reference: request id)" |

The completion meter loads separately: if it fails it shows its own error and
"Try again", and editing still works.

#### 3.0.5 States every page handles (UI/UX rule §7)

Loading (spinner + "Loading…", `role="status"`), empty ("No education added
yet" + Add button), error (alert + "Try again"), success ("Saved" message), and
validation errors. No placeholder links: every link and button works.

### 3.1 Feature 1 — Personal information (and links)

Page `/profile`, cards 1 and 3. One `GET /api/profile/me`; each card has its own
form and Save button, and each Save sends `PUT /api/profile/me` with only that
card's changed fields.

**Card 1 — Personal information** (`id="personal"`)

| Field | Control | Notes |
| --- | --- | --- |
| Full name | text, required | Reuses `validateFullName` (registration already requires it) |
| Contact email | email | Reuses `validateEmail`. Hint: "Used in your job applications. Your sign-in email (…) doesn't change here." (D6) |
| Phone number | tel | Light format check (D8) |
| Date of birth | date, optional | 1900-01-01 to today. Not part of completion |
| Location | text | "City, Country" hint |
| Total experience | number (years, step 0.1) | 0–60, at most one decimal. Hint: "Enter 0 if you're a fresher." |
| Professional summary | textarea | ≤ 5000 characters with counter |

**Card 3 — Social and professional links** (`id="links"`)

LinkedIn, GitHub, portfolio: `type="url"`, must start with `http://` or
`https://`, no spaces, ≤ 500 characters. Saved links are shown as links that
open in a new tab with `rel="noopener noreferrer"`, and only if they start with
`http(s)://`.

Steps:

1. `PersonalInfoForm` and `LinksForm` with `useForm`, initial values from the profile.
2. Normalize (trim; empty → `null`; numbers parsed) and diff against the
   profile; send the changed fields. Clearing an optional field and saving
   removes it (sent as `null`). This covers "delete information" for single values.
3. On success: `reset()` with the returned profile, success message, `refreshCompletion()`.
4. `useHashFocus` focuses the field from completion links (`/profile#phone`).
5. "Unsaved changes" note when a card is dirty, and a `beforeunload` warning
   while any card has unsaved changes (D9).

### 3.2 Feature 2 — Education (add, edit, delete)

Page `/profile/education`, using `RecordList` with `EducationForm`.

| Field | Control | Rule |
| --- | --- | --- |
| Degree | text, required | 1–200 |
| Institution | text, required | 1–300 |
| Specialization | text | ≤ 200 |
| Graduation year | number | Whole number 1950–2100 |
| CGPA or percentage | text (`inputMode="decimal"`) | 0–100, at most two decimals. Hint: "As on your marksheet, e.g. 8.6 or 78.5" |

Steps:

1. List: "B.Tech in Computer Science · IIT Madras · 2024 · CGPA 8.6"; empty state with "Add education".
2. Add: form opens inline; `POST /api/education` with the form's fields (empty optional fields left out); 201 → list reload, success message, focus on the new entry.
3. Edit: the entry turns into the form with its values; `PUT /api/education/{id}` with all editable fields (cleared optional fields as `null`); 404 → "no longer exists" + reload.
4. Delete: `ConfirmInline` ("Delete B.Tech at IIT Madras?"); `DELETE /api/education/{id}`; 204 → reload; 404 → treat as already deleted (info + reload).
5. Only one form open at a time; opening another asks to discard unsaved changes inline.
6. `refreshCompletion()` after each change.

### 3.3 Feature 3 — Work experience (add, edit, delete)

Page `/profile/experience`, using `RecordList` with `ExperienceForm`.

| Field | Control | Rule |
| --- | --- | --- |
| Company | text, required | 1–200 |
| Designation | text, required | 1–200 |
| Employment type | select, optional | Full-time, Part-time, Internship, Contract, Freelance, Temporary |
| Start date | date, required | Valid date |
| I currently work here | checkbox | When checked, End date is cleared and hidden |
| End date | date | Not before start date; required when not current (D7) |
| Description | textarea | ≤ 5000 with counter |

Steps:

1. List newest first (server order): "Software Engineer · Acme · Full-time · Jan 2022 – Present".
2. Add: `POST /api/experience`.
3. Edit: `PUT /api/experience/{id}` always with `start_date`, `end_date` and
   `is_current` together (and the other editable fields), so the API checks
   the dates itself (§1.6 item 3). Checking "current" sends `end_date: null`.
4. Delete with inline confirm, same as education.
5. Empty state for freshers: "No work experience yet. If you're a fresher, set
   Total experience to 0 in My profile; that counts as complete." with a link
   to `/profile#total_experience`.
6. `refreshCompletion()` after each change.

### 3.4 Feature 4 — Technical skills

Page `/profile/skills`, using `RecordList` with `SkillForm`.

| Field | Control | Rule |
| --- | --- | --- |
| Skill | text, required | 1–100; not a duplicate of an existing skill (ignoring case and outer spaces) |
| Proficiency | select, optional | Beginner, Intermediate, Advanced, Expert |
| Category | text with suggestions (`datalist`), optional | ≤ 50. Suggestions: Programming languages, Frameworks and libraries, Databases, Cloud and DevOps, Tools, Soft skills |

Steps:

1. Skills grouped by category (no category → "Other"), each with proficiency; order within a group follows the server (oldest first).
2. Add: a compact inline form; Enter submits. The browser checks for a
   duplicate first for a quick message; the server's 409 is still handled and
   shown on the Skill field.
3. Edit inline: `PUT /api/skills/{id}` with all editable fields; 409 shown the same way.
4. Delete with inline confirm.
5. `refreshCompletion()` after each change.

### 3.5 Feature 5 — Job preferences, salary and notice period

**Card 2 on `/profile` — Salary and notice period** (`id="salary"`), saved
with `PUT /api/profile/me` (changed fields only):

| Field | Control | Rule |
| --- | --- | --- |
| Currency | select | INR (default) and the list in D5; an existing code not in the list is kept as an option. Hint: "Changing the currency doesn't convert the amounts." |
| Current CTC (per year) | text (`inputMode="decimal"`) | ≥ 0, up to 12 digits and 2 decimals; commas and spaces allowed while typing. Live hint: "₹4,50,000 a year (4.5 LPA)" for INR |
| Expected CTC (per year) | same | same |
| Notice period (days) | number | Whole number 0–365. Hint: "0 = can join immediately" |

**Page `/profile/preferences`** — one form, `GET` and `PUT
/api/profile/preferences` (changed fields only; also loads the profile for the
currency):

| Field | Control | Rule |
| --- | --- | --- |
| Preferred roles | `TagListField` | ≤ 20 items, each 1–100 characters, no duplicates (ignoring case) |
| Preferred locations | `TagListField` | same |
| Work mode | `CheckboxGroup` | On-site, Remote, Hybrid |
| Employment type | `CheckboxGroup` | Full-time, Part-time, Internship, Contract, Freelance, Temporary |
| Preferred salary (per year) | money text | Same money rule; shown in the profile's currency |

Steps:

1. The first save creates the preferences row (the API upserts).
2. Removing every role and saving sends `preferred_roles: []` (an empty list clears; lists are never sent as `null`).
3. In `TagListField`, Enter adds the typed item and does not submit the form.
4. `refreshCompletion()` after saving ("Preferred roles" is a completion item).

### 3.6 Feature 6 — Profile completion and dashboard

1. Move the completion card from `DashboardPage` into `ProfileCompletion`
   (same text, percent, progress bar, "Still to add" list) and use it on the
   dashboard. The dashboard's existing tests keep passing.
2. Each missing item links to where it is fixed, using the label map in
   `profileOptions.js`:

| Missing item label | Link |
| --- | --- |
| Full name, E-mail, Phone number, Location, Professional summary, Total experience | `/profile#full_name`, `#email`, `#phone`, `#location`, `#professional_summary`, `#total_experience` |
| Current CTC, Expected CTC, Notice period | `/profile#current_ctc`, `#expected_ctc`, `#notice_period` |
| LinkedIn profile | `/profile#linkedin_url` |
| At least one education entry | `/profile/education` |
| At least one work experience entry (or total experience 0 for freshers) | `/profile/experience` |
| At least one skill | `/profile/skills` |
| Preferred roles | `/profile/preferences` |
| An uploaded resume | No link: "Resume upload isn't available yet." (D4) |
| Any other label | Shown as plain text (so a backend change can't break the page) |

3. `ProfileLayout` shows a compact meter ("Profile 64% complete") that
   refreshes after every successful save without flickering (`refresh()` keeps
   the old value until the new one arrives).
4. The dashboard profile card gets an "Edit profile" link to `/profile`.
5. Completion is never calculated in the browser; it always comes from `GET /api/dashboard/stats`.

### 3.7 Implementation sequence

Each step ends with `npm test` and `npm run lint` passing (offline).

1. Foundations: `apiErrors`, `profileService`, `profileOptions`, `profileValidation`, `profileFormat` and their tests.
2. `useForm`, `useApiResource`, `FormField`, `SubmitButton` additions; new form controls; their tests. All Phase 4 tests still pass.
3. Routes, header links, `ProfileLayout`, `ResourceStatus`, `ProfileCompletion`; dashboard switched to the shared components.
4. Feature 1 and the salary card (`/profile`).
5. Feature 2 (education) with `RecordList` and `useRecordList`.
6. Feature 3 (experience).
7. Feature 4 (skills).
8. Feature 5 (preferences page).
9. Feature 6 polish: links, hash focus, refresh after saves.
10. `fakeProfileApi`, journey test, security tests.
11. Offline gates (§6.4) and secret scans.
12. Documentation updates (§2.2).
13. **Stop and report.** Ask for approval of the live check (§9).
14. After approval: live check, record results, then ask separately for commit approval and, after that, push approval.

---

## 4. API and database mapping

### 4.1 Profile (`PUT /api/profile/me`, table `profiles`)

| UI field (card) | API field | Column | Sent as |
| --- | --- | --- | --- |
| Full name (1) | `full_name` | `full_name text` | trimmed string |
| Contact email (1) | `email` | `email text` | trimmed string or `null` |
| Phone number (1) | `phone` | `phone text` | trimmed string or `null` |
| Date of birth (1) | `date_of_birth` | `date_of_birth date` | `"YYYY-MM-DD"` or `null` |
| Location (1) | `location` | `location text` | string or `null` |
| Total experience (1) | `total_experience` | `total_experience numeric(4,1)` | number or `null` |
| Professional summary (1) | `professional_summary` | `professional_summary text` | string or `null` |
| Currency (2) | `salary_currency` | `salary_currency text not null` | 3 capital letters (never `null`) |
| Current CTC (2) | `current_ctc` | `current_ctc numeric(14,2)` | number or `null` |
| Expected CTC (2) | `expected_ctc` | `expected_ctc numeric(14,2)` | number or `null` |
| Notice period (2) | `notice_period` | `notice_period smallint` | integer or `null` |
| LinkedIn (3) | `linkedin_url` | `linkedin_url text` | string or `null` |
| GitHub (3) | `github_url` | `github_url text` | string or `null` |
| Portfolio (3) | `portfolio_url` | `portfolio_url text` | string or `null` |

Never sent: `id`, `user_id`, `created_at`, `updated_at`. Money is sent as a JSON
number; with at most 12 digits before and 2 after the point it is exact in a
JavaScript number, and the API returns it as a number.

### 4.2 Preferences (`PUT /api/profile/preferences`, table `user_preferences`)

| UI field | API field | Column | Sent as |
| --- | --- | --- | --- |
| Preferred roles | `preferred_roles` | `text[] not null` | list of strings (`[]` clears) |
| Preferred locations | `preferred_locations` | `text[] not null` | list of strings |
| Work mode | `preferred_work_mode` | `text[]` ⊆ onsite, remote, hybrid | list |
| Employment type | `preferred_employment_type` | `text[]` ⊆ 6 types | list |
| Preferred salary | `preferred_salary` | `numeric(14,2)` | number or `null` |

### 4.3 Records

| Kind | Create / update fields | Table | Read-only fields shown |
| --- | --- | --- | --- |
| Education | `degree`, `institution`, `specialization`, `graduation_year`, `cgpa` | `education` | — |
| Experience | `company_name`, `designation`, `employment_type`, `start_date`, `end_date`, `is_current`, `description` | `experience` | — |
| Skills | `skill_name`, `proficiency_level`, `category` | `skills` | — |

Create sends the filled fields (empty optional fields left out). Update sends
every editable field (cleared optional fields as `null`), which keeps the
experience date checks in one request. `id` appears only in the URL, comes only
from the server's list response, and is URL-encoded.

### 4.4 Endpoint use per page

| Page | On load | On save |
| --- | --- | --- |
| `ProfileLayout` | `GET /api/dashboard/stats` | refresh after any save |
| `/profile` | `GET /api/profile/me` | `PUT /api/profile/me` per card |
| `/profile/education` | `GET /api/education` | `POST`, `PUT /{id}`, `DELETE /{id}`, then `GET` |
| `/profile/experience` | `GET /api/experience` | same pattern |
| `/profile/skills` | `GET /api/skills` | same pattern |
| `/profile/preferences` | `GET /api/profile/preferences`, `GET /api/profile/me` (currency) | `PUT /api/profile/preferences` |
| `/dashboard` | `GET /api/profile/me`, `GET /api/dashboard/stats` (unchanged) | — |

---

## 5. Validation and security considerations

### 5.1 Validation rules

The browser checks the same limits as the API and the database, so most
mistakes are caught before a request. The API and the database stay the final
safeguard. "Stricter" marks the few rules the browser adds on top (D7, D8).

| Field | Browser rule and message | API / DB rule |
| --- | --- | --- |
| Full name | Required, ≤ 200 ("Enter your full name.") | ≤ 200 (optional in the API) — stricter |
| Contact email | Valid address, ≤ 254 (Phase 4 rule) | one `@`, ≤ 320 |
| Phone | 7–15 digits; only digits, spaces, `+`, `-`, `(`, `)` ; ≤ 30 (D8) | ≤ 30 — stricter |
| Date of birth | 1900-01-01 to today | same |
| Location | ≤ 200 | ≤ 200 |
| Total experience | 0–60, at most one decimal | 0–60, stored with one decimal |
| Professional summary, descriptions | ≤ 5000 (counter) | ≤ 5000 |
| URLs | Starts with `http://` or `https://`, no spaces, ≤ 500 | same |
| Money (3 fields) | Number ≥ 0, ≤ 12 digits before and ≤ 2 after the point | `numeric(14,2) ≥ 0` |
| Currency | One of the listed codes (or the saved code) | `^[A-Z]{3}$` |
| Notice period | Whole number 0–365 | same |
| Degree / institution / specialization | Required ≤ 200 / required ≤ 300 / ≤ 200 | same |
| Graduation year | Whole number 1950–2100 | same |
| CGPA | 0–100, at most two decimals | 0–100, `numeric(5,2)` |
| Company / designation | Required, ≤ 200 | same |
| Start / end date | Start required; end ≥ start; no end when current; end required when not current (D7) | same, except end optional — stricter |
| Skill name | Required, ≤ 100, not a duplicate (case and outer spaces ignored) | same (unique index, 409) |
| Category | ≤ 50 | same |
| Roles / locations | ≤ 20 items, each 1–100, no duplicates (case ignored) | same (the API also removes duplicates) |
| Work mode / employment type | Only the listed options | enum subset |

All text is trimmed before it is checked and sent. Messages say what to do
("Use at most 200 characters.", "Enter a year between 1950 and 2100.").

### 5.2 Data isolation and access

1. **All data goes through FastAPI.** The browser uses Supabase only for
   sign-in. A test fails if any source file outside tests calls
   `supabase.from(`, `supabase.rpc(` or `supabase.storage` (§6.3).
2. **The user is never chosen by the browser.** The API takes the user from
   the verified token. Payloads are built from explicit field lists, so
   `user_id`, `id` and timestamps are never sent; the API would refuse
   `user_id` anyway (`extra="forbid"`). Tests check every request body.
3. **Two layers of isolation on the server:** the repository adds
   `user_id = <token user>` to every query, and RLS allows only the owner's
   rows. Another user's record id returns 404 (it does not reveal that the
   record exists). Already verified live in Phases 2 and 3; the Phase 5 live
   check confirms it again through the browser (§6.5).
4. **Every request carries the bearer token**; the existing client refreshes
   once on 401 and then signs out. No new token handling is added.
5. **No data left behind between users.** Pages load their data when they
   mount; there is no module-level cache. After sign-out and sign-in as
   another user, nothing from the first user is shown (journey test J-3).
6. **Ids** come only from server responses, are URL-encoded, and are checked
   by the API (malformed id → 422).

### 5.3 Safe display and privacy

- React escapes all text; no `dangerouslySetInnerHTML` (checked by a test).
- Links are rendered only for `http(s)://` values, with
  `rel="noopener noreferrer"` and `target="_blank"`, so `javascript:` links can't appear.
- Phone, date of birth and salary are personal data: they are never logged to
  the console, put in URLs or query strings, or saved in `localStorage` or
  `sessionStorage` (no form drafts). Hash links contain field names only.
- Date of birth stays optional and is not part of completion.
- No profile data is sent to Gemini or any third party in this phase.
- No secrets are added; no `.env` changes; secret scans of the working tree,
  build output and staged files before any commit.

### 5.4 Abuse and robustness

- Save buttons are disabled while saving (no duplicate records from double clicks).
- Length limits in the browser match the API; the API's body size limit stays the backstop.
- The profile endpoints have no rate limit (the AI and parse endpoints do).
  Phase 5 adds no automatic or repeated saving, so this does not change.

---

## 6. Test cases and expected results

All tests in §6.1–§6.4 are offline: Vitest with the fake Supabase client and
the fake API (`fakeProfileApi`). No request leaves the test process.

### 6.1 Page and component tests

**My profile (`ProfilePage.test.jsx`)**

| ID | Case | Expected result |
| --- | --- | --- |
| P-1 | Open `/profile` | "Loading…" shown, then the three cards filled with the user's saved values |
| P-2 | Load fails (500 with request id) | Error alert with the reference id and "Try again"; Try again loads the data |
| P-3 | Change phone only and Save | Exactly one `PUT /api/profile/me` with body `{"phone": "…"}`; success message; form shows the saved value |
| P-4 | Save without changes | No request; "No changes to save." |
| P-5 | Clear location and Save | Body `{"location": null}`; field empty after save |
| P-6 | Invalid values (empty name, bad email, `ftp://` link, 61 years, 2.55 years, 366 days, 13-digit salary, DOB in the future) | Field messages; no request; focus on the first invalid field |
| P-7 | Server 422 `loc: ["body","linkedin_url"]` | Message under LinkedIn; focus moves there; message clears when the field is edited |
| P-8 | Currency USD, then salary hint | Hint uses `$`; for INR it shows "₹4,50,000 a year (4.5 LPA)" for 450000 |
| P-9 | Saved currency `JPY` (not in the list) | Shown and kept as an option; saving other fields doesn't send currency |
| P-10 | Open `/profile#phone` | The Phone field has focus after loading |
| P-11 | Unknown hash (`/profile#x"y`) | Nothing focused, no error |
| P-12 | Save succeeds | Completion meter refreshes (a new `GET /api/dashboard/stats`) |
| P-13 | Saving | Button shows "Saving…", is disabled; a second click sends nothing |
| P-14 | Saved LinkedIn link | Rendered as a link with `rel="noopener noreferrer"` |

**Education (`EducationPage.test.jsx`)**

| ID | Case | Expected result |
| --- | --- | --- |
| E-1 | No entries | Empty state and "Add education" |
| E-2 | Add with degree and institution only | `POST /api/education` with those two fields; 201; list reloaded and shows the entry; success message |
| E-3 | Missing degree, year 1949, CGPA 100.5, CGPA 8.555 | Field messages; no request |
| E-4 | Edit an entry | `PUT /api/education/{id}` with all editable fields; list shows the change |
| E-5 | Delete → Cancel | No request; entry stays |
| E-6 | Delete → Delete | `DELETE /api/education/{id}`; entry gone; focus on the list heading |
| E-7 | Delete returns 404 | "This entry no longer exists." and the list reloads |
| E-8 | Two entries | Shown in server order (latest graduation year first) |

**Experience (`ExperiencePage.test.jsx`)**

| ID | Case | Expected result |
| --- | --- | --- |
| X-1 | Add a current job | Body has `is_current: true` and no `end_date`; list shows "– Present" |
| X-2 | End date before start date | Field message; no request |
| X-3 | Not current and no end date | "Enter the end date, or tick I currently work here." (D7) |
| X-4 | Edit: change start date only | Body still contains `start_date`, `end_date` and `is_current` |
| X-5 | Tick "I currently work here" on a past job | End date hidden; body has `end_date: null`, `is_current: true` |
| X-6 | Server 422 `loc: ["body"]` "end_date cannot be before start_date" | Friendly message above the form |
| X-7 | Server 422 "A value breaks a data rule" | Message above the form; values kept |
| X-8 | No entries | Fresher hint with a link to `/profile#total_experience` |

**Skills (`SkillsPage.test.jsx`)**

| ID | Case | Expected result |
| --- | --- | --- |
| S-1 | Add "Python" (Advanced, Programming languages) | `POST /api/skills`; shown under its category |
| S-2 | Add " python " when "Python" exists | Browser message under Skill; no request |
| S-3 | Server answers 409 | Server message under Skill |
| S-4 | Edit proficiency | `PUT /api/skills/{id}`; change shown |
| S-5 | Delete with confirm | `DELETE`; skill gone |
| S-6 | Skill without category | Shown under "Other" |

**Preferences (`PreferencesPage.test.jsx`)**

| ID | Case | Expected result |
| --- | --- | --- |
| R-1 | New user (no row) | Empty lists and no salary shown; first Save sends `PUT` and succeeds |
| R-2 | Add role with Enter | Role added as a chip; form not submitted |
| R-3 | Add "data analyst" when "Data Analyst" exists | "Already in the list"; not added |
| R-4 | 21st role | "You can add up to 20." |
| R-5 | Remove all roles and Save | Body `{"preferred_roles": []}` |
| R-6 | Tick Remote and Hybrid | Body `{"preferred_work_mode": ["remote","hybrid"]}` |
| R-7 | Profile currency USD | Preferred salary labelled in USD |

**Components and helpers**

| ID | Case | Expected result |
| --- | --- | --- |
| C-1 | `ProfileCompletion` with all 15 labels missing | 14 links to the right paths; the resume item has no link and says it isn't available yet |
| C-2 | Unknown label | Plain text, no link, no error |
| C-3 | Nothing missing | "Your profile is complete." |
| C-4 | Progress bar | `aria-valuenow` = percent, width clamped 0–100 |
| C-5 | Dashboard | Existing assertions pass; "Edit profile" links to `/profile`; missing items are links |
| C-6 | `TagListField`, `CheckboxGroup`, `CheckboxField`, `FormField` select/textarea | Labels, `aria-describedby`, `aria-invalid`, keyboard use |
| C-7 | `useForm` | Phase 4 behaviour unchanged; checkbox, `setValue`, `reset`, `changes`, server errors work |
| C-8 | `readApiError` | Every row of §3.0.4 |
| C-9 | `profileValidation` | Each rule at, below and above its limits |
| C-10 | `profileFormat` | INR grouping (4,50,000), LPA hint, other currencies, date ranges, diff ignores unchanged and whitespace-only changes |
| C-11 | `profileService` | Correct method, path and body for every call; unknown kind refused; id URL-encoded |

### 6.2 Journey tests (`profileJourney.test.jsx`)

| ID | Case | Expected result |
| --- | --- | --- |
| J-1 | Sign in → fill all sections → render the app again at `/profile` (a "refresh") | Every saved value is shown again from the fake API store |
| J-2 | Sign out → sign in again | Same values; completion 93% (14 of 15) with only the resume item missing |
| J-3 | Sign out → sign in as a second user | Second user sees an empty profile and empty lists; none of the first user's values appear anywhere |
| J-4 | Second user tries the first user's record id (fake API answers 404, as the real API does) | "This entry no longer exists."; nothing changes for the first user |

### 6.3 Security tests (`profileSecurity.test.js` and checks inside page tests)

| ID | Check | Expected result |
| --- | --- | --- |
| SEC-1 | Scan `frontend/src` (not tests) for `supabase.from(`, `.rpc(`, `.storage` | None found |
| SEC-2 | Scan for `dangerouslySetInnerHTML`, `eval(`, `innerHTML =` | None found |
| SEC-3 | Every request made during the journey test | Has `Authorization: Bearer <token>`; goes to `/api/...` on the API base URL |
| SEC-4 | Every request body during the journey test | No `user_id`, `id`, `created_at` or `updated_at` keys; only the fields listed in §4 |
| SEC-5 | `localStorage` / `sessionStorage` after the journey test | Only the Supabase session keys from Phase 4; no profile values |
| SEC-6 | A saved URL of `javascript:alert(1)` (injected into the fake API) | Not rendered as a link |
| SEC-7 | Signed-out visit to `/profile/skills` | Redirect to `/login?next=%2Fprofile%2Fskills`, no API request |
| SEC-8 | Console during the journey test | No profile values logged |

### 6.4 Offline regression gates (before reporting)

| Gate | Expected |
| --- | --- |
| `frontend`: `npm test` | All pass: the existing 235 plus the new tests |
| `frontend`: `npm run lint` | Clean |
| `frontend`: `npm run build` | Succeeds; bundle size recorded (Known Issue #4: currently 631.89 kB) |
| `backend`: `pytest` | 406 passed (backend unchanged) |
| `supabase/tests`: `npm test` | 106 passed (migrations unchanged) |
| `git diff --check` | Clean |
| Secret scans (working tree, `dist`, staged files) | Clean; no `.env` changes |

### 6.5 Live checks (identified here; each needs separate approval)

**Live check 1 — browser check of the profile pages (recommended, the only one needed).**
Same approach as Phase 4 live check 2: the local API (`uvicorn`, port 8000)
and Vite dev server (port 5173) against the live Supabase project, driven by a
headless Edge script kept in the session scratchpad.

1. Snapshot before: count of auth users with the test prefix and their rows in
   `profiles`, `education`, `experience`, `skills`, `user_preferences`.
   Expected: 0.
2. Create two temporary, pre-confirmed users (`applymate-profile-test-…@example.com`)
   with the server-only key, as `verify_auth.py` does. No email is sent.
3. As user A, in the browser: fill every card and page, add 2 education, 2
   experience and 3 skill entries, save preferences; check messages and
   completion (expected 93%, 14 of 15).
4. Reload the page → all values the same. Sign out → sign in → all values the same.
5. Edit one entry of each kind and delete one; check the lists.
6. Duplicate skill → 409 message shown (the only intended non-2xx besides any intended 422).
7. Sign in as user B → empty profile and lists; none of A's values on any page.
8. Network log: Supabase calls are only `/auth/v1/…`; no `/rest/v1/` or
   `/storage/v1/` request from the browser. API log: methods, paths and
   status codes only (no bodies, no tokens).
9. Always: delete both users (their rows go with them) and confirm the after
   snapshot is 0, even if a step fails. Stop on an unexpected error without retrying.
10. Screenshots of each page saved in the scratchpad.

No Gemini call, no email, no schema change, no Register / Forgot password /
Resend form submission.

**Optional — rerun `backend/scripts/verify_api.py`.** Not needed because the
backend does not change (it passed in Phase 3). It creates two temporary users
and uploads a synthetic PDF to storage. Only if you want an extra API regression run (D10).

**Still pending from Phase 4 (unchanged):** the walkthrough with a real inbox
stays optional and is not part of Phase 5 unless you ask for it.

### 6.6 Acceptance criteria → evidence

| Criterion | Evidence |
| --- | --- |
| Create and update the profile | P-3, P-5, E-2, E-4, X-1, S-1, R-1; live check steps 3 and 5 |
| Same information after refresh | J-1; live check step 4 |
| Same information after signing in again | J-2; live check step 4 |
| Add / edit / delete for education, experience, skills | E-2…E-7, X-1…X-5, S-1…S-5 |
| Validation, loading, success and error messages | P-1, P-2, P-6, P-7, P-13, E-3, X-2, X-6, X-7, S-3 |
| Completion percent and dashboard | C-1…C-5, P-12, J-2; live check step 3 |
| Data isolated per user | J-3, J-4, SEC-1…SEC-5; live check steps 7 and 8 |

---

## 7. Risks and dependencies

### 7.1 Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Completion links depend on the label text from the backend | A label change breaks a link | Unknown labels show as plain text (no breakage); C-1 pins all 15 labels; noted in `API_DOCUMENTATION.md`. Stable keys are D3 |
| Resume item cannot be completed until Phase 6 | Users see at most 93% | Item shown without a link and with a clear note; Known Issue entry |
| Experience update checks dates only within one request | Confusing database-rule error | UI always sends all three date fields together (X-4); database CHECK stays the backstop |
| Database rounds extra decimals | Saved value differs from typed value | Browser limits decimals (one for experience, two for CGPA and money) |
| Session ends while editing (refresh fails) | Unsaved input is lost at sign-out | Existing refresh-and-retry covers short expiry; no drafts are stored (privacy); noted as a known limitation |
| Two tabs edit the same profile | Last save wins for the same field | Partial updates send only changed fields, so different fields don't overwrite each other |
| Phase 9 restyles pages and adds a sidebar and modals | Rework | Final routes now; shared components; inline confirm and messages are easy to swap for modals and toasts |
| Frontend rules stricter than the API (name, phone, end date) | An old value saved through the API must be fixed before that card saves | Only three rules; each message says what to change; D7 and D8 |
| Bundle grows past 631.89 kB | Larger build warning (Known Issue #4) | Recorded; lazy-loading routes can be done later (D11) |
| StrictMode double requests in development | Logs show each GET twice | Expected; production loads once |
| Date of birth "today" near midnight | Browser (local date) and server (server date) can differ by a day | Server's 422 is shown on the field; harmless edge case |

### 7.2 Dependencies

- Phase 3 API and Phase 2 schema as committed (`0124333`); no changes.
- Phase 4 auth, API client and guards.
- For the live check only: the live Supabase project, the backend's local
  `.env` as configured in Phase 4 (CORS already allows `http://localhost:5173`;
  no `.env` edit), the local API on port 8000 and Vite on port 5173, and
  Microsoft Edge for the headless driver.
- Node 22.19 keeps jsdom pinned at 29.1.1 (Known Issue #22); no test
  dependency changes are planned.
- Vite 8 allows one dev server per project; the live check uses one (Known Issue #6 for stopping it).

---

## 8. Acceptance criteria

Phase 5 is done when all of the following are true and verified:

1. A signed-in user can view, add, edit and save personal information,
   salary, notice period and links; clearing an optional field removes it.
2. A user can add, edit and delete education, work experience and skills;
   duplicate skills are refused with a clear message.
3. A user can save job preferences (roles, locations, work modes, employment
   types, preferred salary) and clear lists.
4. Every value is saved to Supabase through FastAPI and is shown again after a
   page refresh and after signing out and in again (master prompt criterion).
5. No profile value in the app is hardcoded; test data exists only in tests.
6. Every form validates before sending, shows server errors on the right
   field, and every page has loading, empty, error and success states.
7. The dashboard and the profile pages show the completion percentage from the
   API; it updates after a save; each missing item (except the resume) links to
   where it is fixed.
8. Each user sees and changes only their own data: offline tests J-3, J-4 and
   SEC-1…SEC-5 pass, and the live check shows the same through the browser.
9. No direct table access from the browser; no `user_id` in any request body;
   no new dependencies; no backend, schema, migration, config or `.env` changes.
10. Offline gates in §6.4 all pass; secret scans are clean.
11. The approved live check passes with before and after snapshots at 0, and
    the results are recorded in `TESTING_REPORT.md`.
12. Documentation in §2.2 is updated.

---

## 9. Operations requiring separate approval

Nothing below happens without your explicit approval for that operation.

| # | Operation | Status in this plan |
| --- | --- | --- |
| 1 | Start implementing Phase 5 (approval of this plan and the decisions in §10) | Approved with D1–D11 and 11 conditions; built 2026-12-17 |
| 2 | Live check 1: start the local API and Vite against the live Supabase project, create two temporary users, write and delete their rows, take before/after snapshots | Approved and run once on 2026-12-17: 304 passed, 1 failed (§12.5) |
| 3 | Optional: rerun `verify_api.py` against the live project (creates two users and a synthetic PDF in storage) | Not chosen (D10: browser check only); not run |
| 4 | Any backend change, for example the optional completion keys in D3 | Not planned |
| 5 | Any database schema or migration change | Not planned |
| 6 | Any Supabase dashboard or project setting change, or `supabase config push` (never run) | Not needed |
| 7 | Any change to `.env` files or configuration files | Not planned |
| 8 | Installing or upgrading any dependency | Not planned |
| 9 | Commit of the Phase 5 changes | Live check done; waits for separate approval |
| 10 | Push to `main` on `janavi-cloud/Applymate` (normal push, never force) | After the commit, ask separately |
| 11 | The optional walkthrough with a real inbox (left over from Phase 4) | Only when you ask |
| 12 | Gemini calls, sending emails, Docker, deployment | Not part of Phase 5 |

Offline work during implementation (editing files in §2, running Vitest,
ESLint, the build, `pytest` and the migration tests) needs no live access and
sends no data anywhere.

---

## 10. Decisions requested at review

| # | Decision | Recommended | Alternative |
| --- | --- | --- | --- |
| D1 | Route layout | Nested `/profile`, `/profile/education`, `/profile/experience`, `/profile/skills`, `/profile/preferences` with section navigation | Top-level `/education`, `/experience`, `/skills` |
| D2 | My profile page | Three cards (Personal information; Salary and notice period; Links), each with its own Save | One long form with one Save |
| D3 | Completion links | Label map in the frontend with plain-text fallback; no backend change | Additive backend field `missing_items: [{key, label}]` (backend change, new tests, its own approval) |
| D4 | Resume item | Shown without a link: "Resume upload isn't available yet." | Same, but hidden behind a "more" toggle |
| D5 | Currency list | INR (default), USD, EUR, GBP, AED, SGD, CAD, AUD; a saved code not in the list is kept | INR only |
| D6 | Profile email | Editable as the contact email; sign-in email unchanged and shown in the hint | Read-only copy of the sign-in email |
| D7 | End date for a past job | Required in the browser when "I currently work here" is not ticked | Optional, as in the API |
| D8 | Phone number check | 7–15 digits; digits, spaces, `+`, `-`, `(`, `)` only | Length only (≤ 30), as in the API |
| D9 | Unsaved changes | "Unsaved changes" note per form and a browser `beforeunload` warning; in-app navigation prompts come with Phase 9 modals | Block in-app navigation now with an inline prompt |
| D10 | Live checks | Browser check only (backend unchanged) | Also rerun `verify_api.py` |
| D11 | Bundle size | Keep one bundle for now (Known Issue #4) | Lazy-load the profile pages now |

---

## 11. Not in Phase 5

- Resume upload, parsing and filling the profile from a resume (Phase 6).
- Gemini answers and any use of profile data with Gemini (Phase 7).
- Voice input (Phase 8).
- Sidebar, modal dialogs, toast notifications, Settings page and final visual design (Phase 9).
- Chrome extension access to the profile (Phase 10).
- Changing the sign-in email or password from the profile (password reset exists from Phase 4).
- Profile photos, file attachments, import/export.
- Any backend, schema or migration change.

---

## 12. As built

Added after implementation (2026-12-17). Everything in §1–§11 above is the
plan as reviewed; this section records where the result differs and why.

### 12.1 Approval conditions that changed the plan

| Condition | Plan | As built |
| --- | --- | --- |
| D6: the contact email stays separate from the sign-in email | As planned | The hint shows the sign-in email; no profile file calls Supabase's `updateUser` (checked by a source test and by a page test) |
| D9: unsaved-change warnings for browser **and** in-app navigation | "Unsaved changes" note and `beforeunload` only; in-app prompts left for Phase 9 | Also asks before in-app links, Back/Forward and Sign out ("Stay on this page" / "Leave without saving"), using React Router's `useBlocker`. Links to a field on the same page are not held. Needed four files not in §2 (below) and a change to `AppLayout`'s Sign out, which the plan had left unchanged |

### 12.2 Files not listed in §2

| File | Why |
| --- | --- |
| `context/unsavedChanges.js` | Context and `useUnsavedChanges(key, dirty)`: each form reports whether it has unsaved changes (D9) |
| `hooks/useUnsavedChangesGuard.js` | One guard per app (React Router allows one blocker): holds navigation, the browser warning and Sign out while any form has changes (D9) |
| `components/UnsavedChangesPrompt.jsx` | The "You have unsaved changes" prompt, inline above the page (modal dialogs stay in Phase 9) (D9) |
| `test/unsavedChanges.test.jsx` | 7 tests for the cases above (D9) |
| `pages/profile/ProfileSectionCard.jsx` | The three My profile cards share one card component (load, validate, save changed fields, messages) instead of repeating it three times |

All other files are the ones in §2.1 and §2.2; no file in §2.3 changed.

### 12.3 Smaller differences

- **Changed-field diff:** `useForm` has no `changes()`; the diff is
  `changedFields()` in `utils/profileFormat.js`, next to the value
  conversions it depends on. `useForm` gained `baseline`, `isDirty`,
  `checkbox`, `setValue`, `register`, `reset`, `errorFor` and
  `setServerErrors` (all additive).
- **Allowed fields instead of refused fields:** `profileService.js` sends only
  the fields allowed for each endpoint and refuses anything else before a
  request. (A first version listed refused fields, including `user_id`, and
  failed the Phase 4 source scan.)
- **Unsaved state in a ref, reported in layout effects:** without this, a save
  was followed by one render in which the guard still thought the form had
  changes, so leaving the page right after saving asked anyway (found by a
  test).
- **Number fields** are text boxes with a numeric keyboard (`inputMode`), so
  the form shows its own messages instead of the browser's.
- **Record forms:** `hooks/useRecordList.js` also exports `useRecordForm`
  (form state, save and server errors for one entry).
- **Safe links:** the `http(s)`-only check (`safeHref`) is in
  `utils/profileFormat.js`.
- **Focus:** cancelling a delete returns focus to that entry's Delete button.
- **Journey test J-2:** after signing in again the user returns to the page
  they were on (`?next=`, Phase 4 behaviour), not the dashboard; the test
  checks that. J-3 then checks that the second user sees an empty list on
  that same page.

### 12.4 Result against §8

| # | Criterion | Status |
| --- | --- | --- |
| 1–7 | Profile, records, preferences, saving, validation, states, completion | Met in offline tests (§6.1, §6.2); the matching live steps also passed (§12.5) |
| 8 | Data isolated per user | Met: offline tests J-3, J-4, SEC-1…SEC-5 pass; in the live check user B saw none of user A's data, and all 8 attempts from user B's session to change or delete user A's entries by id returned 404 |
| 9 | No direct table access, no `user_id`, no new dependencies or backend, schema, config or `.env` changes | Met (source tests and `git status`; in the live check the browser called Supabase only under `/auth/v1/`) |
| 10 | Offline gates and secret scans | Met (TESTING_REPORT, Phase 5) |
| 11 | Live check | **Not fully met**: run once, 304 passed, 1 failed (the browser traffic check; §12.5). Snapshots before and after identical and at 0; results recorded in TESTING_REPORT. Not re-run |
| 12 | Documentation | Updated (PROGRESS, TESTING_REPORT, ARCHITECTURE, API_DOCUMENTATION, KNOWN_ISSUES #4 and #23–#29, PROJECT_PLAN, README, this section) |

### 12.5 Live check (2026-12-17)

Run once, with approval, as described in §6.5. Details in
[TESTING_REPORT.md](TESTING_REPORT.md#phase-5--live-browser-check--2026-12-17).

- **Result: 304 passed, 1 failed.** The test was not re-run.
- **Failed:** the browser traffic check "Every API and Supabase request got a
  response". 32 background reads had no recorded response (31 ×
  `GET /api/dashboard/stats`, 1 × `GET /api/profile/me`); no save is among
  them. By the API log, 11 never reached the API, 16 completed with HTTP 200
  after the browser had closed the connection, and 5 were sent back but not
  recorded by the browser.
- **Cause: not proven.** Suspected: slow background completion reads
  (1189–1832 ms per call on the server, median 1253 ms) still in progress
  when the test moved on. Not a server failure: no 5xx responses and no
  error lines in the API log. Known Issue #27 stays open.
- **Passed:** every other check, including saving, editing and deleting in
  all five sections; values kept after reloading and after signing in again;
  user isolation; the contact email kept separate from the sign-in email
  (D6); the unsaved-changes prompt; and completion 13% → 93% with working
  links on the dashboard.
- **Snapshots and clean-up:** before and after identical and empty; both
  temporary users and all their data deleted.
- Also found: Known Issue #28 (after a sign-out, the next sign-in on the same
  browser lands on the page the previous user was on) and #29 (scroll arrows
  on the profile section tabs in Edge). Both stay open.
