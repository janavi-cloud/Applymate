# Phase 4 plan — Authentication

**Status:** approved by the user on 2026-12-15 with these decisions (§17):

| # | Decision |
| --- | --- |
| 1 | **A**: token-hash email links. How they work is documented in §19 |
| 2 | The user applies the Supabase dashboard settings (§8) by hand; Claude never changes them |
| 3 | Test packages approved after a compatibility check |
| 4 | Live checks 1 and 2: show the exact operations, then wait for separate approval for each. The inbox walkthrough waits until the user is asked separately |
| 5 | **A**: `/` redirects; `/setup` in development builds only |
| 6 | **A**: sign out of this browser only |

**Implementation:** done and checked offline on 2026-12-15 (see §20 "As
built"). Live check 1 ran twice with approval (28/30, then 30/30 after the
password settings were saved) and live check 2 once (45/45); results in
[TESTING_REPORT.md](TESTING_REPORT.md#phase-4--live-checks--2026-12-15). The
inbox walkthrough waits for the user. Nothing is committed yet.

Implementation conditions:

- No schema changes or migrations.
- No backend application code changes without explaining why and getting
  approval.
- No `.env` or credential changes.
- No Gemini calls or configuration changes.
- No Docker.
- No live Supabase checks, commits or pushes without separate approval.
- Stop and report on any unexpected issue.

Source of truth: the master prompt's Phase 4 section (features, backend rules,
acceptance criteria), the UI/UX rules (§7), the development rules (§8) and the
security rules that apply to every phase.

> Master prompt, Phase 4: *Use Supabase Auth. Implement: registration, login,
> logout, email verification, forgot password, password reset, session
> persistence, protected routes, authentication state management. The React
> application should use the Supabase client for user authentication. The
> FastAPI backend must verify Supabase-issued access tokens before returning
> private data. Use the authenticated user's ID for database operations. Never
> trust a user_id supplied by the browser as authorization. Do not store
> plain-text passwords.*
>
> *Acceptance criteria: a newly registered user must be able to log in, access
> their own dashboard, log out and log in again without losing their profile.*

---

## 1. Why Phase 4 is the next phase

- The roadmap in [PROJECT_PLAN.md](PROJECT_PLAN.md) and the master prompt
  require the phases in order. Phases 1–3 are complete: Phase 3 was pushed to
  `main` as `6f8f737`. Phase 4 is "Not started" in [PROGRESS.md](PROGRESS.md).
- Every later user-facing phase depends on a signed-in user:
  - Phase 5 (profile forms), 6 (resume) and 7–8 (AI, voice) call private
    `/api` routes that need a Supabase access token.
  - Phase 9 builds the remaining pages inside the protected area.
  - Phase 10's extension connects to an existing account.
- The backend half of authentication is already done (Phase 3 verifies tokens
  on every `/api` route). The missing half is the web app's sign-in, so no one
  can use the 32 endpoints from the browser yet.
- Known Issue #18 (real Gemini answers unverified) does not block Phase 4:
  authentication makes no Gemini calls.

---

## 2. Starting point (reviewed 2026-12-15, read-only)

| Area | What exists | Relevance to Phase 4 |
| --- | --- | --- |
| Frontend app | Vite 8, React 19 (JavaScript), Tailwind 4, React Router 8.5.4 (`createBrowserRouter`), `@supabase/supabase-js` 2.120.0, Axios 1.22, Lucide. Routes: `/` (setup check page) and `*` (404). Empty `context/`, `hooks/`, `layouts/` folders | Phase 4 adds the auth pages, auth state and route guards |
| `services/supabaseClient.js` | Creates the client from `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Returns `null` when these aren't set. Uses supabase-js defaults: session saved in `localStorage`, automatic refresh, `flowType: 'implicit'` | Phase 4 sets the auth options explicitly (§5.2) |
| `services/api.js` | Axios client. It attaches the current Supabase access token to every request and has a 15 s timeout. It has no 401 handling | Phase 4 adds "refresh once, then sign out" on 401 (§5.4) |
| Frontend tests | None. There is no test runner; `npm run lint` and `npm run build` are the only checks | Test tooling is decision 3 (§17) |
| Backend auth | Phase 3 verifies the ES256 signature locally against the cached JWKS. It checks issuer, audience, expiry, role `authenticated` and a UUID `sub`. Anonymous users get 403. The user id comes only from the token, and bodies that contain `user_id` are rejected. Every query runs as the user, so RLS applies. Invalid or expired tokens return 401 `not_authenticated` with a 10 s leeway. Covered by 406 offline tests and the 75/75 live test | **No backend code changes are needed** (§6) |
| Endpoints the dashboard can use | `GET /api/profile/me` returns the profile and recreates it if it is missing. `GET /api/dashboard/stats` includes `profile_completion {percent, completed, total, missing}` | Phase 4's dashboard uses these real endpoints. No new endpoints |
| Database | The sign-up trigger `on_auth_user_created` creates `profiles(id, email, full_name)`. `full_name` comes from `raw_user_meta_data.full_name`, trimmed and capped at 200 characters. Deleting an auth user cascades to the user's rows | **No migrations** (§7) |
| Supabase Auth (live) | Access tokens are signed with ES256. Email confirmation is required (`mailer_autoconfirm = false`). The live Site URL, Redirect URLs, email templates and password policy **have not been inspected**: that needs the dashboard | External configuration is needed (§8) |
| `supabase/config.jsonc` | The CLI's local file. It has `site_url` `127.0.0.1:3000`, email confirmations **off** and a 6-character minimum password | **Must never be pushed** with `supabase config push`: that would turn off email confirmation on the live project (§8, §15) |
| Supabase-js behaviour, checked in the installed source | `verifyOtp({ token_hash, type })` creates a session from an email link. `signOut({ scope: 'local' })` removes the local session before the network call, so it works offline, then revokes this session's refresh token. A sign-out is sent to the app's other tabs through `BroadcastChannel`. Both PKCE and implicit links emit `PASSWORD_RECOVERY` | The design in §5 relies on these |

---

## 3. Objective and scope

**Objective:** a person can create an ApplyMate account, confirm their email,
sign in, stay signed in across reloads, reach a private dashboard that shows
their own data from FastAPI, sign out, recover a forgotten password, and sign
in again with nothing lost.

### In scope

| Feature | Delivered in Phase 4 |
| --- | --- |
| Registration | Create-account form: full name, email, password and confirm password. Validated in the form, and the password policy is also enforced by Supabase |
| Email verification | "Check your email" page with a resend button. `/auth/confirm` checks the link from the email; expired or used links get a clear message |
| Login | Email and password. An unconfirmed email gets a "confirm your email" message and a resend button. Returns the user to the page they first asked for |
| Logout | Ends this browser's session, revokes its refresh token on Supabase, clears it from storage and returns to the login page. Other open tabs follow |
| Forgot password | Request a reset link. The reply is the same whether or not the email has an account |
| Password reset | Set a new password after opening the emailed link. The page is usable only from a reset link |
| Session persistence | The session survives reloads and browser restarts and refreshes itself automatically |
| Protected routes | Signed-out visitors to a private page go to `/login?next=…`. Signed-in users skip the auth pages |
| Auth state management | One `AuthProvider` (React context) is the single source of the session for the whole app |
| Minimal dashboard | `/dashboard` shows the signed-in user's own profile (name, email, member since) and profile completion, loaded from FastAPI. It has loading, error and retry states |
| Backend token handling | Already built in Phase 3 and re-verified here; the frontend sends the token, never a `user_id` |

### Out of scope (owned by later phases)

| Item | Phase |
| --- | --- |
| Profile, education, experience and skills forms | 5 |
| Landing page, sidebar layout, full Main Dashboard (application stats and recent applications), Settings, "change password while signed in", "sign out on all devices" | 9 |
| Extension account connection | 10 |
| Account deletion (Known Issue #11) | Later phase, with its own plan |
| Social or OAuth login, magic links, phone login, MFA | Not required by the master prompt; not planned |
| Custom SMTP for production email, production Site URL and Redirect URLs, security headers (CSP), Vercel SPA rewrite (#8) | 15 |

---

## 4. User flows, routes and pages

### 4.1 Routes

| Path | Access | Page | Purpose |
| --- | --- | --- | --- |
| `/` | Anyone | `HomeRedirect` | Goes to `/dashboard` when signed in, otherwise to `/login`. If the URL has a `token_hash`, it forwards to `/auth/confirm` with the same query (a safeguard for email links; see §15 risk 3). The landing page replaces this in Phase 9 |
| `/register` | Signed-out only | `RegisterPage` | Create an account |
| `/check-email` | Anyone | `CheckEmailPage` | "Check your inbox" after registering, with a resend button |
| `/login` | Signed-out only | `LoginPage` | Sign in. Honours a safe `?next=` |
| `/forgot-password` | Signed-out only | `ForgotPasswordPage` | Ask for a reset link |
| `/auth/confirm` | Anyone | `AuthConfirmPage` | Checks `token_hash` and `type` from the email link, then continues |
| `/reset-password` | Reset-link session only | `ResetPasswordPage` | Choose a new password |
| `/dashboard` | Signed-in only | `DashboardPage` (inside `AppLayout`) | The user's own data from FastAPI |
| `/setup` | Development builds only | `SetupStatusPage` (existing, unchanged) | The Phase 1 setup check, moved from `/` (decision 5) |
| `*` | Anyone | `NotFoundPage` (existing) | 404 |

### 4.2 Flows

**Register → verify → dashboard**

1. `/register` validates the form and calls
   `supabase.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: <origin>/auth/confirm } })`.
2. It always continues to `/check-email`, which says: "If *email* isn't
   already registered, a confirmation link is on its way."
   - Supabase answers the same way for an existing address (no error, empty
     `identities`), so the page reveals nothing about which emails are
     registered.
3. The email link opens `/auth/confirm?token_hash=…&type=email`.
   - The page removes the token from the address bar right away.
   - It calls `verifyOtp({ token_hash, type })`, which signs the user in.
   - It then goes to `/dashboard`.
4. The link works in any browser or device, because nothing has to be stored
   in the registering browser (decision 1).

**Login**

1. `/login` calls `signInWithPassword`.
2. On success it goes to the safe `next` path, or `/dashboard`.
3. Wrong email and wrong password give the same message.
4. `email_not_confirmed` shows "Please confirm your email first" and a resend
   button, with a 60-second cooldown.

**Logout**

1. The "Sign out" button in `AppLayout` calls `signOut({ scope: 'local' })`.
2. supabase-js removes the session first, so this works offline, then revokes
   this session's refresh token on Supabase.
3. The `SIGNED_OUT` event updates the context, and the route guard sends the
   user to `/login`.
4. Other open tabs receive the same event and also leave the protected pages.

**Forgot password → reset**

1. `/forgot-password` calls
   `resetPasswordForEmail(email, { redirectTo: <origin>/auth/confirm })`.
2. The page always shows: "If an account exists for *email*, we've sent a
   reset link."
3. The link opens `/auth/confirm?…&type=recovery`. `verifyOtp` creates a
   session and sets a short-lived "recovery" flag in `sessionStorage`; the page
   then goes to `/reset-password`.
4. The page calls `updateUser({ password })`. On success it clears the flag
   and goes to `/dashboard` with "Your password has been updated."
5. If someone opens `/reset-password` without the flag, the page explains how
   to request a reset link instead.

**Session persistence**

- supabase-js keeps the session in `localStorage` and refreshes the access
  token before it expires.
- On load, `AuthProvider` shows a full-page loader until the
  `INITIAL_SESSION` event. This stops a brief redirect to `/login` while the
  session is being read.

**Expired or reused links**

- `/auth/confirm` shows "This link has expired or has already been used."
- Signup links offer the resend form; recovery links link to
  `/forgot-password`.
- A missing or unknown `type` is refused before any network call. Only
  `email`, `signup` and `recovery` are accepted.

**Supabase not configured**

- If `frontend/.env` lacks the Supabase values, `supabase` is `null`.
- The auth pages then show "Sign-in isn't configured" instead of crashing,
  and in development they link to `/setup`.

### 4.3 States every page handles (UI/UX rule §7)

| State | Behaviour |
| --- | --- |
| Validation | Inline field errors when a field loses focus or the form is submitted. The first invalid field gets focus |
| Submitting | Button disabled with a spinner, so a double submit can't send two requests |
| Success | A clear message or redirect |
| Failure | An `Alert` (`role="alert"`) with a safe message (§5.6); the form keeps its values except passwords |
| Loading or empty | The dashboard shows a loader, then data. If data is missing it shows which profile sections are incomplete. Errors show a Retry button |

**Accessibility:**

- Every input has a label; errors are linked with `aria-describedby` and
  `aria-invalid`; focus rings are visible; everything works by keyboard.
- Inputs use the correct `autocomplete` values so password managers work:
  `name`, `email`, `current-password`, `new-password`.
- The show/hide password toggle works and is announced to screen readers.

**No dead links or fake UI:** Phase 4 adds no links to pages that don't exist
yet, and no placeholder numbers.

---

## 5. Frontend design

### 5.1 Auth state: `AuthProvider` and `useAuth`

- `context/authContext.js` holds the context object. It is kept separate from
  the components so React Fast Refresh and the ESLint `react-refresh` rule
  stay happy.
- `context/AuthProvider.jsx` wraps the router in `main.jsx`. It does three
  things:
  - It subscribes once to `supabase.auth.onAuthStateChange` and keeps
    `{ status, session, user }`. `status` is one of `loading`, `signedIn`,
    `signedOut` or `unconfigured`.
  - It records why the user was signed out (`expired`) so the login page can
    say "Your session has ended. Please sign in again."
  - It handles `PASSWORD_RECOVERY` by setting the recovery flag, which also
    covers links in Supabase's default format.
- Supabase calls are never awaited inside the `onAuthStateChange` callback,
  which can deadlock supabase-js's internal lock. Follow-up work is deferred
  with `setTimeout(…, 0)`.
- `hooks/useAuth.js` returns the context value and the `signOut` action.
- Nothing else in the app reads tokens directly, except `api.js` through
  `getSession()`.

### 5.2 Supabase client options (`services/supabaseClient.js`)

```js
createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})
```

- The last three options are the current defaults, written out so the
  behaviour is explicit.
- `flowType: 'pkce'` makes supabase-js refuse links that carry access tokens
  in the URL fragment. It also lets the default Supabase link format still
  work in the same browser (decision 1).

### 5.3 `services/authService.js`

Thin wrappers around `supabase.auth`. Each one returns `{ ok, code, message }`
and never throws to a page.

| Function | Wraps |
| --- | --- |
| `register` | `signUp`, with `full_name` in metadata and `emailRedirectTo` |
| `signIn` | `signInWithPassword` |
| `signOut` | `signOut({ scope: 'local' })` |
| `resendConfirmation` | `resend({ type: 'signup', … })` |
| `requestPasswordReset` | `resetPasswordForEmail` |
| `verifyEmailLink` | `verifyOtp({ token_hash, type })` |
| `updatePassword` | `updateUser({ password })` |

- Redirect URLs are built from `window.location.origin`, so the same build
  works on localhost and, later, on Vercel. **No new environment variables.**
- Passwords are passed straight to supabase-js. They are never stored, logged,
  put in a URL, or kept in state after the request finishes.

### 5.4 `services/api.js` changes

- **Requests:** unchanged. `getSession()` already refreshes an expiring token
  before attaching it.
- **New response handling for 401 from FastAPI:**
  1. Refresh the session once with `refreshSession()` and retry the request
     once with the new token.
  2. If the retry still gets 401, or the refresh fails, sign out locally with
     reason `expired`. The route guard then shows the login page.
  3. A request is never retried more than once.
- **403, 422, 5xx and timeouts:** unchanged. `describeApiError` also adds the
  backend's `request_id` as "Reference: …" so a failure can be found in the
  server log.
- The browser never sends `user_id`. FastAPI already rejects it; the tests
  check that no request body contains it.

### 5.5 Route guards and safe redirects

**`ProtectedRoute`** is a layout route that renders `<Outlet/>`:

| Auth status | Result |
| --- | --- |
| `loading` | Full-page loader |
| `signedOut` | `<Navigate to="/login?next=<current path>" replace />` |
| `unconfigured` | Setup message |
| `signedIn` | The page |

**`PublicOnlyRoute`:** signed-in users who open `/login`, `/register` or
`/forgot-password` go to the safe `next` path, or `/dashboard`.

**`utils/redirect.js` `safeNextPath(next)`** accepts only internal paths. It
falls back to `/dashboard` for anything else, which prevents open redirects.
It refuses:

- paths that don't start with `/`, and anything starting with `//` or `/\`;
- schemes, control characters and values over 512 characters;
- auth pages (to avoid redirect loops).

### 5.6 Error messages (`services/authErrors.js`)

The messages are based on Supabase's `error.code`, never on its raw text.

| Supabase code or case | Message shown |
| --- | --- |
| `invalid_credentials` (wrong password or unknown email) | "Email or password is incorrect." |
| `email_not_confirmed` | "Please confirm your email first." plus a resend button |
| `weak_password` | "Choose a stronger password: …" with the reasons Supabase gives |
| `same_password` | "Choose a password different from your current one." |
| `otp_expired`, invalid token hash | "This link has expired or has already been used." |
| `over_email_send_rate_limit`, `over_request_rate_limit`, HTTP 429 | "Too many attempts. Please wait a few minutes and try again." |
| `signup_disabled` | "New sign-ups are currently closed." |
| Network failure (`AuthRetryableFetchError`, status 0) | "Can't reach the sign-in service. Check your connection and try again." |
| Anything else | "Something went wrong. Please try again." |

Registration and forgot-password always show their neutral message (§4.2) and
never "this email is already registered".

### 5.7 Validation rules (`utils/validation.js`)

| Field | Rule |
| --- | --- |
| Full name | Required, trimmed, 1–200 characters (same limit as `profiles.full_name`) |
| Email | Required, trimmed, at most 254 characters, simple `name@domain.tld` shape |
| Password (register and reset) | 8–72 characters (72 is Supabase's bcrypt limit), at least one letter and one digit, not trimmed. The same rule is set in Supabase so the server enforces it too (§8) |
| Confirm password | Must match |
| Login password | Required only, so a user's existing password is never rejected by the form |

### 5.8 Dashboard and layout

**`layouts/AppLayout.jsx`** is the protected-area shell: a top bar with the
ApplyMate mark, the user's email and a working "Sign out" button. Phase 9
replaces it with the sidebar layout.

**`pages/DashboardPage.jsx`** has two parts, loaded together, each with its
own loading, error and retry states:

- **Your profile:** name, email and "member since", from
  `GET /api/profile/me`. The name shown is the one saved by the sign-up
  trigger, which proves the profile survives sign-out and sign-in.
- **Profile completion:** the percent and the names of missing sections, from
  `GET /api/dashboard/stats` → `profile_completion`.

There are no application statistics (Phase 9/13) and no links to unbuilt
pages.

### 5.9 Files the user never sees change

- `index.html`, `index.css`, `.env.example`: no change.
- `NotFoundPage` keeps its "Go to the home page" link, which now redirects
  correctly.

---

## 6. Backend

**No backend code changes.** The master prompt's backend requirements for this
phase already hold:

| Requirement | Where it is met (Phase 3, tested) |
| --- | --- |
| Verify Supabase access tokens before returning private data | `services/token_verifier.py` and `dependencies.get_current_user` on every `/api` route; `test_auth.py`; an all-routes-need-a-token test; the 75/75 live run |
| Use the authenticated user's id for database operations | The repository filters every query by the token's `sub` and uses a per-user Supabase client (RLS) |
| Never trust a browser-supplied `user_id` | Request schemas reject `user_id` (422); inserts take it from the token |

- Phase 4 re-runs the full backend suite (406 tests) as a regression gate.
- The new live script (§12.3) checks that the profile id returned matches the
  token's user for users created through the real email-link flow.
- CORS: development already allows `http://localhost:5173` and
  `http://127.0.0.1:5173`. No change.

---

## 7. Database

**No migrations and no SQL.** The Phase 2 sign-up trigger already creates each
profile with the email and the `full_name` that the register form sends as
user metadata.

- Passwords are stored only by Supabase Auth, as bcrypt hashes in
  `auth.users`. ApplyMate tables never hold passwords.
- Deleting a test user cascades to their profile rows. Phase 4 uploads no
  files, so Known Issue #11 does not apply to its tests.

---

## 8. Supabase project configuration (external, dashboard only)

Phase 4 needs project settings that code can't set. The user applies them in
the Supabase dashboard for project `bmaclttadutadjsmdcgd` (decision 2).
**`supabase config push` must not be used**: it would copy the local
`config.jsonc` (email confirmation **off**, Site URL `127.0.0.1:3000`) over the
live settings.

| Dashboard location | Setting | Value for Phase 4 |
| --- | --- | --- |
| Authentication → Sign In / Providers → Email | Confirm email | **On** (already on: `mailer_autoconfirm = false`). Re-check only |
| Same page | Minimum password length; password requirements | `8`; "Letters and digits" |
| Authentication → URL Configuration | Site URL | `http://localhost:5173` (Phase 15 changes it to the Vercel URL) |
| Same page | Redirect URLs (exact, no wildcards) | `http://localhost:5173/auth/confirm` and `http://127.0.0.1:5173/auth/confirm` |
| Authentication → Emails → Templates → **Confirm signup** | Link | Template below (decision 1, option A) |
| Same page → **Reset password** | Link | Template below |
| Authentication → Rate Limits | — | Read only; note the current values for the test plan |
| Authentication → Emails (security notifications, if the project lists them) | "Password changed" and similar notices | Leave **off** for now. Live check 1 changes a test user's password, and a notice would try to email an `@example.com` address |

**Confirm signup** template (option A):

```html
<h2>Confirm your ApplyMate AI account</h2>
<p>Click the link below to confirm your email address.</p>
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Confirm my email</a></p>
<p>If you didn't create an ApplyMate AI account, you can ignore this email.</p>
```

**Reset password** template (option A):

```html
<h2>Reset your ApplyMate AI password</h2>
<p>Click the link below to choose a new password.</p>
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a></p>
<p>If you didn't ask for this, you can ignore this email. Your password stays the same.</p>
```

- `{{ .RedirectTo }}` is the `/auth/confirm` URL the app sends, if Supabase
  accepts it; otherwise Supabase puts the Site URL there instead.
- **Accepted is not the same as listed.** Supabase Auth's public source
  (`IsRedirectURLValid` in `internal/utilities/request.go`, read 2026-12-15)
  accepts a redirect URL **without** looking at the Redirect URLs list when it
  has the Site URL's scheme and host (any port if the host is localhost) or
  when its host is a loopback IP address such as `127.0.0.1`. Other URLs must
  match the list. So locally both `/auth/confirm` URLs work even without the
  list entries; the list matters for any other host (Phase 15).
- Fallback if it renders empty: `{{ .SiteURL }}/auth/confirm?…`. The real
  email in the walkthrough (§12.5) checks this.
- Other templates (magic link, invite, email change) are untouched; those
  features aren't used.

**Email delivery:**

- Supabase's built-in email service is meant for testing. It sends only a few
  emails per hour, and it may deliver only to addresses of the project's team
  members.
- Phase 4 testing therefore uses the user's own inbox for the two real emails
  (§12.5). The scripted checks send **no** email.
- Real users need a custom SMTP provider. That is a Phase 15 decision; a new
  Known Issue will track it.

---

## 9. Files

### Created

```text
frontend/src/
  context/authContext.js        React context object
  context/AuthProvider.jsx      session state, auth events, sign-out reason, recovery flag
  hooks/useAuth.js              read auth state and actions
  services/authService.js       register, signIn, signOut, resend, reset, verify link, update password
  services/authErrors.js        Supabase error codes -> safe messages
  utils/validation.js           name, email, password, confirm-password rules
  utils/redirect.js             safeNextPath for ?next=
  components/ProtectedRoute.jsx   signed-in only (layout route)
  components/PublicOnlyRoute.jsx  signed-out only (layout route)
  components/FormField.jsx      label, input, help and error text (accessible)
  components/PasswordField.jsx  password input with a working show/hide toggle
  components/Alert.jsx          success / error / info message
  components/SubmitButton.jsx   button with spinner and disabled state
  components/FullPageLoader.jsx loader while the session is read
  layouts/AuthLayout.jsx        centred card for the auth pages
  layouts/AppLayout.jsx         protected-area shell with Sign out (replaced in Phase 9)
  pages/HomeRedirect.jsx        "/" -> /dashboard or /login (forwards token_hash links)
  pages/RegisterPage.jsx
  pages/CheckEmailPage.jsx
  pages/LoginPage.jsx
  pages/ForgotPasswordPage.jsx
  pages/AuthConfirmPage.jsx
  pages/ResetPasswordPage.jsx
  pages/DashboardPage.jsx

frontend/src/test/              only with decision 3 = yes
  setup.js                      blocks real network calls (fetch), resets storage
  fakeSupabase.js               scriptable fake of supabase.auth for tests
frontend/src/**/*.test.js(x)    tests listed in §12.1

backend/scripts/verify_auth.py  live check of the Supabase Auth flows + backend
                                (temporary users, no emails sent, cleanup verified)
```

### Modified

| File | Change |
| --- | --- |
| `frontend/src/main.jsx` | Wrap the router in `AuthProvider` |
| `frontend/src/router.jsx` | Routes in §4.1; `/setup` only when `import.meta.env.DEV` |
| `frontend/src/services/supabaseClient.js` | Explicit auth options (§5.2) |
| `frontend/src/services/api.js` | 401 refresh-and-retry-once, then local sign-out; request id in error text |
| `frontend/package.json`, `package-lock.json` | Only with decision 3 = yes: four dev dependencies and a `"test": "vitest run"` script |
| `frontend/vite.config.js` | Only with decision 3 = yes: a `test` block (jsdom environment, setup file) |
| `docs/PROGRESS.md` | Phase 4 section. **Also records the Phase 3 push** (`6f8f737`, 2026-12-15), which isn't in the docs yet |
| `docs/ARCHITECTURE.md` | Frontend auth flow, routes, where the session is stored |
| `docs/TESTING_REPORT.md` | Phase 4 results |
| `docs/KNOWN_ISSUES.md` | Update #12 (the frontend now discards the session on sign-out). Add: built-in email limits / custom SMTP (Phase 15); production Site URL, Redirect URLs and templates (Phase 15); session in `localStorage` + CSP (Phase 15) |
| `docs/PROJECT_PLAN.md`, `README.md` | Link this plan; status; Supabase dashboard setup steps; frontend test command |
| `docs/API_DOCUMENTATION.md` | Short note: how the web app gets and refreshes the token, and 401 handling |
| `docs/PHASE_4_PLAN.md` | Status line and an "As built" section at the end |

### Not changed

- `backend/app/` (no code changes), `backend/requirements*.txt`.
- `supabase/` (no migrations; `config.jsonc` untouched and never pushed).
- `chrome-extension/`.
- Every `.env` and `.env.example` file (no new variables).
- `SetupStatusPage.jsx`, `NotFoundPage.jsx`, `StatusRow.jsx`,
  `systemStatus.js`, `index.html`, `index.css`, `eslint.config.js`.

---

## 10. Dependencies

**Runtime: nothing new.** Everything needed is already installed:
`@supabase/supabase-js` (auth), `react-router` (`Navigate`, `Outlet`,
`useLocation`, `useNavigate` and `useSearchParams` were checked in the
installed 8.5.4), `axios` and `lucide-react`.

**Testing: decision 3.** The frontend has no test runner. Proposed
development-only packages (not shipped in the bundle):

| Package | Why |
| --- | --- |
| `vitest` | Test runner built on Vite; reuses the existing Vite config and JSX setup |
| `jsdom` | Browser-like DOM for component tests |
| `@testing-library/react` | Renders components and queries them the way a user does (labels, roles) |
| `@testing-library/dom` | Required peer of `@testing-library/react` |

- Exact versions are chosen at install time after checking that they declare
  support for Vite 8. If they don't, I stop and report rather than force it.
- `npm audit` runs after installing.
- Not added: `@testing-library/user-event` and `jest-dom` (the built-in
  `fireEvent` and plain assertions are enough), and Playwright or Cypress.
  Browser checks use the installed Microsoft Edge in headless mode, as in
  Phase 1.

**Backend: nothing new.** `verify_auth.py` uses the installed `supabase` SDK
(`auth.admin.generate_link`, `verify_otp`, `sign_out`, `update_user`) and
`httpx` against the running API, as `verify_api.py` does.

---

## 11. API endpoints and database changes

- **New FastAPI endpoints: none.**
- **Database changes: none.**

| Caller | Endpoint | Purpose |
| --- | --- | --- |
| Browser → Supabase Auth (through supabase-js) | `POST /auth/v1/signup`, `/token?grant_type=password`, `/token?grant_type=refresh_token`, `/logout?scope=local`, `/recover`, `/verify` (token hash), `/resend`; `PUT /auth/v1/user` | Registration, sign-in, refresh, sign-out, reset request, link check, resend, new password |
| Browser → FastAPI | `GET /api/profile/me`, `GET /api/dashboard/stats` | Dashboard data (existing, token required) |
| Browser → FastAPI | `GET /health`, `GET /ready` | Setup page (existing; development only) |

---

## 12. Testing

### 12.1 Frontend unit and component tests (offline; decision 3)

- All tests use a fake `supabase.auth`. `fetch` is blocked, so a test can't
  reach Supabase or the backend.
- The Axios client is tested with an in-memory adapter.

| Area | Cases |
| --- | --- |
| `validation` | Each rule's limits (name 0, 1, 200 and 201 characters; email shapes; password 7, 8, 72 and 73 characters; letters-only; digits-only); passwords not trimmed |
| `redirect` | Allows `/dashboard?x=1`. Refuses `//evil.com`, `/\evil.com`, `https://…`, `javascript:…`, control characters, over-long values, `/login` |
| `authErrors` | Every code in §5.6. Unknown codes give the generic message. Raw Supabase text is never shown |
| `authService` | Correct supabase-js calls and options: `full_name` metadata, `emailRedirectTo` and `redirectTo` = `<origin>/auth/confirm`, `scope: 'local'`. Error → `{ ok: false, code }`. The password never appears in storage or logs |
| `AuthProvider` | `loading` until `INITIAL_SESSION`; `SIGNED_IN`, `SIGNED_OUT` and `TOKEN_REFRESHED` update state; a sign-out from another tab updates state; `PASSWORD_RECOVERY` sets the flag; `unconfigured` when the client is `null` |
| `api.js` | Token attached; no token when signed out; 401 → one refresh + one retry → success; 401 twice → local sign-out with reason `expired`; never more than one retry; `request_id` in the error text; no `user_id` in bodies |
| `ProtectedRoute` / `PublicOnlyRoute` | Loader while loading; signed-out → `/login?next=…`; signed-in → page; signed-in on `/login` → `next` or `/dashboard` |
| `RegisterPage` | Field errors; matching passwords; submit disabled while sending; success and "already registered" give the same screen; error alerts |
| `LoginPage` | Success → `next`; wrong credentials message; unconfirmed → resend with cooldown; "session ended" message |
| `CheckEmailPage` | Resend works; cooldown; rate-limit message |
| `ForgotPasswordPage` | Always the neutral message (also when Supabase errors for an unknown email); rate-limit message |
| `AuthConfirmPage` | Valid `email` link → dashboard; `recovery` → reset page with the flag set; expired or used → message and the right next step; missing or unknown `type` refused without a network call; token removed from the address bar |
| `ResetPasswordPage` | Without the flag → instructions; with it → validation, `updatePassword`, success → dashboard; `same_password` and `weak_password` messages |
| `DashboardPage` / `AppLayout` | Loading; profile and completion shown from API responses; error + Retry for each part; Sign out calls `signOut` |

### 12.2 Regression gates (offline)

- Backend `pytest`: 406 tests.
- Supabase migration tests: 106.
- Frontend `npm run lint` and `npm run build`.
- A secret scan of the production bundle: it must contain the publishable key
  (expected) but not the secret key or the Gemini key.

### 12.3 Live check 1: `backend/scripts/verify_auth.py`

Needs approval at the time it is run (decision 4a). It runs once against
`bmaclttadutadjsmdcgd`.

**Rules for the run:**

- It sends **no emails**: users are created with the admin `generate_link`,
  which returns the link's token hash instead of mailing it.
- It uses temporary `@example.com` users and fabricated names.
- It makes no Gemini calls.
- It calls the locally running API over HTTP (`--base-url`, default
  `http://127.0.0.1:8000`), like `verify_api.py`. (The first draft of this
  plan said "in-process"; corrected, see §20.)
- An independent read-only snapshot of users, rows and files is taken before
  and after the run.

**Checks:**

1. Admin `generate_link(type=signup)` creates an unconfirmed user and a token
   hash.
2. Signing in before confirming is refused with `email_not_confirmed`.
3. `verify_otp(token_hash, type=email)` returns a session; using the same
   token hash again is refused.
4. `GET /api/profile/me` with that token: the id equals the token's user, and
   `full_name` and `email` are the registered values (sign-up trigger).
5. Sign out (`local`): the old refresh token is refused afterwards.
   - The old access token is still accepted until it expires. This is Known
     Issue #12; the run records it and does not count it as a failure.
6. Sign in with the password again: same profile id, same `full_name`.
   **This covers the acceptance criterion: nothing is lost.**
7. Wrong password and an unknown email both get the same
   `invalid_credentials` answer.
8. Admin `generate_link(type=recovery)`: `verify_otp(type=recovery)` returns
   a session. `update_user(password)` works. Re-using the current password
   gives `same_password`. A password that breaks the policy is refused by
   Supabase, which also confirms the dashboard setting.
9. After the reset, the old password is refused and the new password works.
10. Cleanup: delete the temporary users. The script then confirms
    independently that 0 temporary users, 0 rows and 0 files are left.

### 12.4 Live check 2: browser check of the real app

Needs approval at the time it is run (decision 4a). It runs once.

**Setup:**

- Uses the installed Microsoft Edge in headless mode through its DevTools
  port, as in the Phase 1 browser check.
- The driver script lives in the session scratchpad and is **not committed**,
  because it depends on this machine's Edge path.
- Both local dev servers run against the live project.
- It uses a temporary `@example.com` user from `generate_link`, so **no
  emails** are sent.
- Screenshots are kept for the report.
- Cleanup is verified the same way as in §12.3.

**Steps:**

1. Open `/dashboard` while signed out: redirected to `/login?next=%2Fdashboard`.
2. Open the confirmation link `/auth/confirm?token_hash=…&type=email`: lands
   on `/dashboard` with the registered name and the completion percent. The
   token is gone from the address bar.
3. Reload: still signed in (session persistence).
4. Sign out: back on `/login`. The Back button doesn't show the dashboard.
5. Sign in: `/dashboard` with the same profile. Then a second tab: sign out in
   one, and the other leaves the dashboard.
6. Open a recovery link: `/reset-password`, set a new password, sign out, and
   sign in with the new password.
7. Reuse the same link: "expired or already used" message.

The register and forgot-password **forms** are not submitted in this run,
because that would send emails. Component tests and §12.5 cover them.

### 12.5 Live check 3: walkthrough with a real inbox

Done by the user, with approval (decision 4b). **Two real emails** are sent to
the user's own address.

1. Register on `http://localhost:5173/register`.
2. The confirmation email arrives. Check the sender, the wording and that the
   link points to `/auth/confirm`.
3. Optional: open the link on another device or browser.
4. Dashboard → sign out → sign in again.
5. Forgot password → the reset email arrives → set a new password → sign in
   with it.

I watch the server logs during the walkthrough and record the results.
Afterwards the account is kept or deleted, as the user chooses.

### 12.6 Acceptance criteria → evidence

| Criterion | Evidence |
| --- | --- |
| Registration | `RegisterPage` tests; walkthrough step 1–2 |
| Email verification | `AuthConfirmPage` tests; live check 1 steps 1–3; browser check 2; walkthrough (real email) |
| Login | `LoginPage` tests; live check 1 step 6; browser check 5 |
| Logout | `AppLayout` and `authService` tests; live check 1 step 5 (refresh token revoked); browser check 4 |
| Forgot password, password reset | Page tests; live check 1 steps 8–9; browser check 6; walkthrough (real email) |
| Session persistence | `AuthProvider` tests; browser check 3 |
| Protected routes | Guard tests; browser check 1 and 4 |
| Auth state management | `AuthProvider` tests; browser check 5 (multi-tab) |
| Backend verifies tokens and uses the token's user id; never trusts a browser `user_id` | Phase 3 suite re-run (406); live check 1 step 4 (profile id = token user); `api.js` test (no `user_id` sent) |
| No plain-text passwords | Supabase stores bcrypt hashes; tests check the password is never in storage or logs; code review |
| **A new user can log in, open their own dashboard, log out and log in again without losing their profile** | Live check 1 steps 3–6; browser check 2–5; walkthrough |

---

## 13. Security, authentication and privacy

| Risk | Mitigation |
| --- | --- |
| Account enumeration | Registration and forgot-password always give neutral messages. Login uses one message for a wrong email or a wrong password. **Accepted:** "please confirm your email" reveals that an unconfirmed account exists, which is standard and needed for the resend button |
| Open redirect through `?next=` | `safeNextPath` allows internal paths only (§5.5); tested |
| Email-link token leaks | The token hash is single-use and short-lived. The page removes it from the address bar at once and never logs it. Same-origin pages send no query string in the `Referer` header to other sites (browser default). Phase 15: Vercel request logs may contain it briefly; noted |
| Link "pre-fetching" by email security scanners | Token-hash links are used up only when the page's JavaScript calls `verifyOtp`, so a plain fetch of the link doesn't consume it (decision 1A) |
| Session tokens in `localStorage` readable by injected script (XSS) | React escapes output. No `dangerouslySetInnerHTML`, no third-party scripts, no tokens in URLs. A Content-Security-Policy is added with the Vercel headers in Phase 15 (new Known Issue). Cookies-only sessions would need a server-rendered app, which the stack excludes |
| Access token still valid ≤1 h after sign-out (#12) | Sign-out revokes the refresh token and clears the local session, so this browser can't continue. The remaining window is documented and unchanged |
| Brute force and email flooding | Supabase Auth rate limits. The UI shows the 429 message, the submit button is disabled while sending, and resend has a 60 s cooldown |
| Weak passwords | 8–72 characters with letters and digits, enforced by Supabase (§8) as well as the form |
| Plain-text passwords | Stored only as Supabase bcrypt hashes. The app never stores, logs or sends passwords anywhere but Supabase Auth over HTTPS |
| Recovery page used without a reset link | Usable only with the recovery flag. Even without it, the page would need a valid session for that same account |
| Trusting the browser for identity | The browser sends only the token. FastAPI takes the user id from the verified token (Phase 3) |
| Keys in the frontend | Only the publishable key and URL, as before. The bundle is scanned for the secret key and the Gemini key |
| Live settings overwritten from the local CLI config | Never run `supabase config push`; dashboard changes only, by the user (§8) |
| Personal data in test runs | Temporary `@example.com` users and fabricated names. The only real data is the user's own email in the walkthrough, with approval |
| Gemini | No Gemini calls in Phase 4. Known Issue #18 stays open and unchanged; no retry and no model change |

---

## 14. Implementation sequence

Each step ends with its tests passing before the next one starts.

0. **Approval.** The user approves the plan and decisions (§17) and applies
   the Supabase dashboard settings (§8). The settings are needed only before
   the live checks (step 9).
1. **Test tooling** (if decision 3 = yes): install the four dev packages at
   exact versions, run `npm audit`, add the `test` script and config. Confirm
   lint and build are unchanged.
2. **Pure modules and tests:** `validation`, `redirect`, `authErrors`,
   `authService`.
3. **Auth state:** `supabaseClient` options, `authContext`, `AuthProvider`,
   `useAuth`, and their tests.
4. **API client:** 401 refresh-and-retry and local sign-out in `api.js`, with
   tests.
5. **Building blocks:** route guards, `AuthLayout`, `AppLayout`, `FormField`,
   `PasswordField`, `Alert`, `SubmitButton`, `FullPageLoader`, with tests.
6. **Auth pages:** Login, Register, CheckEmail, ForgotPassword, AuthConfirm,
   ResetPassword, with tests.
7. **Dashboard and routing:** `DashboardPage`, `HomeRedirect`, the router
   (with `/setup` for development only), with tests.
8. **Offline gate:** all frontend tests, lint, build, backend 406, Supabase
   106, and the bundle secret scan.
9. **Live check 1:** write `verify_auth.py`, show you the exact operations,
   then run it once **after approval**.
10. **Live check 2:** the browser check, run once **after approval**.
11. **Live check 3:** the walkthrough with your inbox, **with approval**.
12. **Docs:** update the docs (§9), including recording the Phase 3 push, and
    run a worktree secret scan. Commit locally **after approval**; push only
    **after a separate approval**.

---

## 15. Risks, dependencies and possible blockers

| # | Risk or blocker | Impact | Mitigation |
| --- | --- | --- | --- |
| 1 | Dashboard settings not applied, or wrong. The live Site URL is probably Supabase's default `http://localhost:3000` (not inspected) | **Blocker for live checks:** email links go to the wrong address | §8 checklist. Live check 1 fails fast on a wrong policy. The walkthrough verifies real links |
| 2 | Built-in email service limits (few per hour; may deliver only to team members' addresses) | Confirmation or reset emails may not arrive; real users can't register reliably | Scripted checks send no email. The walkthrough uses your own inbox (check spam). Custom SMTP is a Phase 15 decision |
| 3 | `{{ .RedirectTo }}` rendering differs from what is expected | Email link lands on the wrong page | `HomeRedirect` forwards `token_hash` links to `/auth/confirm`. Fall back to `{{ .SiteURL }}/auth/confirm`. The walkthrough proves the real email |
| 4 | Test packages don't support Vite 8 yet | Can't add the planned unit tests | Check before installing. If unsupported, stop and report with options |
| 5 | Supabase Auth rate limits during testing | Temporary 429s | Few calls per run; space out runs; the UI already handles 429 |
| 6 | Orphaned Vite process on Windows (#6) | Dev server won't restart | Stop only the processes I start, by id |
| 7 | Bundle grows past 500 kB (#4) | Build warning only | Lazy-load routes in Phase 9 |
| 8 | Access token valid ≤1 h after sign-out (#12) | Small window if a token was copied | Documented, accepted trade-off |
| 9 | `supabase config push` run by mistake | Email confirmation turned off on the live project | Never used. Stated in the plan, README and Known Issues |
| 10 | Email scanners that run JavaScript | Could still use up a link | Rare. The user can resend or request a new reset link |

External services needed:

- Supabase Auth and email on project `bmaclttadutadjsmdcgd` (already in use).
- The user's own inbox for the walkthrough.

No Gemini, no Railway or Vercel, and no other third-party service.

---

## 16. Definition of Done

- All features in §3 "In scope" work in the browser against the live project.
  The acceptance criterion is shown by live check 1 and the browser check.
  The real-email parts are confirmed in the walkthrough, or recorded as open
  with the reason if approval isn't given.
- Frontend tests pass (if decision 3 = yes), lint is clean, the build
  succeeds, backend 406/406, Supabase 106/106.
- Every page handles validation, submitting, success and failure states. There
  are no dead links, placeholder numbers or controls that do nothing.
- Each live run leaves 0 temporary users, rows and files, verified
  independently.
- The frontend bundle has no secret key or Gemini key. No `.env` file or
  credential is in the commit.
- No backend code, migrations, `.env` files or extension changes. No Gemini
  calls. No `supabase config push`.
- Docs updated (§9), including the Phase 3 push record and an "As built"
  section here. No incomplete work is marked complete.
- Committed locally after approval. Pushed only after a separate approval.

---

## 17. Decisions requested at review

1. **Email-link method**
   - **A (recommended): token-hash links checked by `/auth/confirm`.**
     - Links work on any device or browser.
     - No tokens appear in URLs.
     - Scanners that merely fetch the link don't use it up.
     - Live checks can run without sending email.
     - Costs: editing two email templates (§8).
   - B: Supabase's default links with PKCE. No template change, but a link
     opened in a different browser confirms the email without signing in, and
     a password reset must be opened in the same browser that requested it.
   - C: default links with the implicit flow (supabase-js default). No
     template change; works across devices; but access tokens briefly appear
     in the URL fragment.
2. **Supabase dashboard settings (§8):** you apply them in the dashboard.
   They cover:
   - Site URL `http://localhost:5173`;
   - the two exact Redirect URLs;
   - minimum password 8 characters with letters and digits;
   - the two templates (if 1A).

   I don't change Supabase settings through the CLI or API.
3. **Frontend test tooling:** add the development-only packages `vitest`,
   `jsdom`, `@testing-library/react` and `@testing-library/dom`
   (recommended), or add nothing and rely on the live and browser checks.
4. **Live verification**
   - a. Run `verify_auth.py` once and the headless-Edge browser check once,
     with temporary `@example.com` users, no emails and cleanup verified. I
     will ask for approval again just before each run, with the exact
     operations.
   - b. A walkthrough with your own inbox (two real emails). Also choose
     whether to keep or delete that account afterwards.
5. **Home and setup pages:** `/` sends users to `/dashboard` or `/login`, and
   the setup check moves to `/setup` in **development builds only**
   (recommended). The alternative keeps `/setup` in production builds too.
6. **Sign-out scope:** "Sign out" ends this browser's session
   (`scope: 'local'`; its refresh token is revoked, and it works offline)
   (recommended). "Sign out on all devices" comes with Settings in Phase 9.

## 18. Not in Phase 4

- Profile editing forms (Phase 5).
- Landing page, sidebar layout, full dashboard and Settings (Phase 9).
- Extension connection (Phase 10).
- Account deletion.
- OAuth, magic link, phone sign-in and MFA.
- Custom SMTP, production URLs, security headers, Vercel rewrite and
  deployment (Phase 15).
- Any Gemini call, model change or retry of the Known Issue #18 test.
- Backend code changes and database migrations.

---

## 19. Email links in detail (decision 1A)

This section describes the confirmation and password-reset links exactly:
what they contain, how the app uses them, and why no access token ever
appears in a URL.

### 19.1 What a link contains

```text
<app origin>/auth/confirm?token_hash=<hash>&type=email      (confirm sign-up)
<app origin>/auth/confirm?token_hash=<hash>&type=recovery   (reset password)
```

**What `token_hash` is:**

- It is Supabase's hashed one-time verification token for that one user.
- It is **not** an access token, a refresh token or any kind of JWT.
- It can't call FastAPI or Supabase's data API. It can only be exchanged, once,
  at Supabase's `POST /auth/v1/verify`.

**How long it works:**

- Until the "Email OTP Expiration" set in the dashboard (Supabase's default is
  1 hour).
- It is single-use: Supabase deletes it when it is used.
- Asking for a new link (resend, or another reset request) replaces the old
  one.

**What `type`** is: it tells Supabase which kind of token to check. The page
accepts only `email`, `signup` and `recovery`.

### 19.2 Confirmation link, step by step

1. **Register form.** supabase-js sends `POST /auth/v1/signup` over HTTPS. The
   body has the email, password, `full_name` metadata,
   `redirect_to = <origin>/auth/confirm` and a PKCE code challenge (because
   `flowType: 'pkce'`).
2. **Supabase:**
   - stores only a bcrypt hash of the password;
   - creates the unconfirmed user (the Phase 2 trigger creates the profile);
   - emails the template link. `{{ .RedirectTo }}` is the `redirect_to`
     value; `{{ .TokenHash }}` is the token hash.
3. **The user clicks the link.** The browser downloads the app's static page.
   This request doesn't reach Supabase, so simply opening or pre-fetching the
   link doesn't use the token.
4. **`AuthConfirmPage` cleans the URL first.** It reads `token_hash` and `type`
   once, then replaces the address with `/auth/confirm`
   (`history.replaceState`). The token is no longer in the address bar, the
   history entry, or the `Referer` of any later request.
   - It then checks that `type` is allowed and that `token_hash` looks valid:
     not empty, at most 256 characters, URL-safe characters only. If either
     check fails, nothing is sent.
5. **It calls `supabase.auth.verifyOtp({ token_hash, type })`.**
   - This is `POST /auth/v1/verify`, with the token hash in the **JSON body**.
6. **Supabase confirms the email and deletes the token.** It returns the access
   token and refresh token **in the response body**. supabase-js saves them
   exactly as it does after a password sign-in.
7. **The page goes to `/dashboard`.**

### 19.3 Password-reset link, step by step

1. **Forgot-password form.** It sends `POST /auth/v1/recover` with the email
   and `redirect_to`. The page always shows the same neutral message.
2. **The email link** has `type=recovery`. Steps 3–6 of §19.2 are the same,
   and `verifyOtp` signs the user in.
3. **`AuthConfirmPage` sets a recovery flag.** It is stored in
   `sessionStorage`: only this tab, and gone when the tab closes. It holds only
   a timestamp and expires after 15 minutes.
   - The page then goes to `/reset-password`.
4. **`ResetPasswordPage` saves the new password.** It sends
   `PUT /auth/v1/user { password }`. The access token goes in the
   `Authorization` header.
   - On success it clears the flag and goes to `/dashboard`.
   - Without a valid flag, the page shows only instructions.

### 19.4 Why no access token appears in a URL

- **The templates link to the app with a token hash.** They don't use
  `{{ .ConfirmationURL }}`, so Supabase's `GET /auth/v1/verify` redirect is
  never used. In the implicit flow, that redirect would put tokens in the URL
  fragment.
- **`flowType: 'pkce'` blocks tokens in URLs.** supabase-js refuses to read
  tokens from a URL fragment.
  - Even with Supabase's default templates (for example before the dashboard
    change), Supabase sends a one-time `?code=` instead of tokens.
  - That code is useless without the verifier kept in the original browser.
- **Tokens only travel in headers and bodies.** The access and refresh tokens
  are sent only in HTTPS bodies and the `Authorization` header (FastAPI and
  Supabase), and they are stored only in this browser's `localStorage`.
- **`?next=` carries only an internal path** (§5.5).

### 19.5 Security properties and remaining risks

| Property | Detail |
| --- | --- |
| Single use and expiry | Supabase enforces both. A reused or expired link gets "expired or already used" and the right next step |
| Bound to one user | The hash identifies one pending verification; it can't be used for another account |
| Who can use it | Anyone who has the unused link. **The security of the email inbox is the root of trust**, as with any email link. Mitigations: HTTPS, expiry, single use, removed from the address bar at once, and never logged by the app |
| Scanners and link previews | A plain fetch loads only static files. A scanner that also runs JavaScript could use up the link; the user can then request a new one |
| Server logs | The Vite dev server doesn't log request URLs. Static hosting (Vercel, Phase 15) may log the first request's query string. The hash is single-use and short-lived, and is normally used within seconds. Noted for Phase 15 |
| Leftover PKCE verifier | Because `flowType` is `pkce`, sign-up and reset requests also store a random code verifier in `localStorage`. Token-hash links don't use it. On its own it is not a credential; it's useless without a matching one-time code |
| Verified by | Unit tests (URL cleaned before the call; type and hash checks; no call for bad links). Live checks 1–2 (Supabase's real `/verify` with token hashes from the admin API; reuse refused). The inbox walkthrough proves the real email template and the PKCE sign-up + token-hash combination end to end |

---

## 20. As built (2026-12-15)

Implementation followed this plan. Differences and additions:

| Topic | Plan | As built |
| --- | --- | --- |
| `jsdom` version | Newest that supports Vite 8 | **29.1.1**. The newest (31.3.0) needs Node ≥ 22.22.2; this machine has 22.19.0. 29.1.1 supports Node ^22.13.0. Recorded as Known Issue #22 |
| Other test packages | Checked at install | `vitest` 5.1.2 (peer `vite` ^6 \|\| ^7 \|\| ^8), `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2. All dev-only, exact versions, `npm audit` 0. `vitest` uses the project's own `vite` 8.4.2 (no second copy) |
| `verify_auth.py` | "in-process" (§12.3, §10) | Calls the running API over HTTP, like `verify_api.py`. Plan text corrected |
| `verify_auth.py` checks | §12.3 list | Same list, plus: Supabase **accepts** the app's redirect URL (keeps `redirect_to`), the sign-up trigger's profile, token algorithm and claims. Acceptance does not show that the URL is in the Redirect URLs list (see §8); an INFO line says so, and the list itself can only be checked in the dashboard. The password-setting checks run **last**, so a missing dashboard setting can't affect the others. 30 checks + 2 INFO lines (redirect note, Known Issue #12). The first version of the script called this check "Redirect URL … is allowed"; reworded on 2026-12-15 |
| Forgot password and Resend | Neutral message; rate-limit message | Neutral message for **every** failure except: no network, Supabase not configured, and Supabase's own `over_request_rate_limit`. Other errors (including per-address limits) could reveal whether an address is registered, so they are not shown |
| Test timing | — | `asyncUtilTimeout` raised to 5 s in `src/test/setup.js`. One full run under parallel load hit the 1 s default once; three full runs pass with 5 s |
| `supabase.auth` mocks | — | Tests set a mock before rendering when the page calls Supabase during its first render (for example `AuthConfirmPage`) |
| Live check 2 driver | Scratchpad, not committed | As planned. Rehearsed offline against a second Vite server (port 5174) with its own cache folder, a fake Supabase Auth and a fake API: 45/45, nothing sent anywhere else. Vite 8 allows one dev server per project, so the rehearsal used `--bypass-lock` with a scratchpad config; the real dev server and the project files were not touched |

**Files created in addition to §9:**

```text
frontend/src/routes.jsx                 route table shared by the app and the tests
frontend/src/hooks/useForm.js           form values, touched/submitted state, focus on first error
frontend/src/hooks/useApiResource.js    GET one API path with loading / error / reload
frontend/src/services/passwordRecovery.js  the recovery flag (sessionStorage, 15 min, fails closed)
frontend/src/components/ResendConfirmation.jsx  resend button with 60 s cooldown and neutral message
frontend/src/test/fakeBackend.js        in-memory FastAPI for Axios (no network)
frontend/src/test/renderApp.jsx         renders the real routes in StrictMode with AuthProvider
```

**Not changed (as planned):** `backend/app/`, `backend/requirements*.txt`,
`supabase/`, `chrome-extension/`, every `.env` and `.env.example`,
`SetupStatusPage.jsx`, `NotFoundPage.jsx`, `StatusRow.jsx`, `systemStatus.js`,
`index.html`, `index.css`, `eslint.config.js`.

**Offline results:** see
[TESTING_REPORT.md](TESTING_REPORT.md#phase-4--offline-tests--2026-12-15).
