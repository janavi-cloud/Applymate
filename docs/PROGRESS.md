# Progress

| # | Phase | Status |
| --- | --- | --- |
| 1 | Project initialization | **Complete and verified** (GitHub push blocked by account access, see below) |
| 2 | Supabase database design | Not started |
| 3 | FastAPI backend | Not started |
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

### Open item (user action)

- **GitHub push failed (403):** Git on this computer is signed in as GitHub user
  `Janavit-24`, which has no write access to `janavi-cloud/Applymate`. Commits
  are safe locally. Fix by either adding `Janavit-24` as a collaborator on the
  repository, or signing Git in as `janavi-cloud`. Then push.

### Next phase

Phase 2 — Supabase database design: SQL migrations, RLS policies, Storage
policies, verification with two test users.
