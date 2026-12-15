# ApplyMate AI

**Voice-Powered Intelligent Job Application Automation System**

ApplyMate AI stores your professional profile once and helps you reuse it on
supported job application forms. A Chrome extension detects form fields, maps
them to your saved profile, and fills only the values you approve. Gemini
drafts answers to custom questions from your verified information, and you can
dictate answers by voice. You always review the form and submit it yourself.

> **Status:** Phases 1–2 of 15 (project setup, database) are complete. Phase 3
> (FastAPI backend, 32 endpoints) is built and verified offline and against the
> live project; real Gemini answer generation is not yet verified (the first
> real call timed out). See [docs/PROGRESS.md](docs/PROGRESS.md).

## Repository layout

```text
Applymate/
├── frontend/          React 19 + Vite 8 + Tailwind CSS 4 web app (JavaScript)
├── backend/           FastAPI backend (Python 3.11)
├── chrome-extension/  Manifest V3 browser extension
├── supabase/
│   ├── migrations/    SQL migrations (tables, RLS, storage), applied in order
│   └── tests/         Offline migration tests on PostgreSQL (PGlite, no Docker)
├── docs/              Plan, progress, architecture, API and test reports
├── .env.example       Reference list of every environment variable
└── README.md
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Web app | React, Vite, JavaScript, Tailwind CSS, React Router, Axios, Lucide icons |
| Backend | Python 3.11, FastAPI, Uvicorn, Pydantic, python-dotenv, PyJWT (token verification) |
| Data and auth | Supabase PostgreSQL, Supabase Auth, Supabase Storage, Row Level Security |
| AI | Google Gemini API (`google-genai` SDK), model set by `GEMINI_MODEL` |
| Resume parsing | PyMuPDF |
| Voice | Browser Web Speech API |
| Extension | Chrome Manifest V3 (content script, service worker, popup) |
| Hosting | Railway (backend), Vercel (frontend), Supabase, GitHub |

## Prerequisites

- Python **3.11** (the backend's virtual environment is created with it)
- Node.js **20.19+ or 22.12+** and npm (required by Vite 8)
- Git

## Local setup

### 1. Backend

```powershell
cd backend
py -3.11 -m venv .venv                # create the virtual environment (once)
.venv\Scripts\Activate.ps1            # activate it (every new terminal)
pip install -r requirements-dev.txt   # install packages (once, or after changes)
copy .env.example .env                # then fill in backend\.env
uvicorn app.main:app --reload --port 8000
```

- API: http://localhost:8000
- Interactive docs (Swagger): http://localhost:8000/docs
- Readiness check: http://localhost:8000/ready

If PowerShell blocks `Activate.ps1`, run
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

### 2. Frontend

```powershell
cd frontend
npm install
copy .env.example .env                # then fill in frontend\.env
npm run dev
```

Open http://localhost:5173. Until the dashboard is built, the home page is a
setup check that shows whether the web app, backend and Supabase are connected.

### 3. Chrome extension

See [chrome-extension/README.md](chrome-extension/README.md).

## Environment variables

| File | Variable | Where to find it |
| --- | --- | --- |
| `backend/.env` | `SUPABASE_URL` | Supabase -> Project Settings -> API |
| `backend/.env` | `SUPABASE_ANON_KEY` | Same page: anon or publishable key |
| `backend/.env` | `SUPABASE_SERVICE_ROLE_KEY` | Same page: service_role or secret key (server only) |
| `backend/.env` | `GEMINI_API_KEY` | Google AI Studio -> Get API key (server only) |
| `backend/.env` | `GEMINI_MODEL` | A Gemini model id your key can use |
| `frontend/.env` | `VITE_SUPABASE_URL` | Same as `SUPABASE_URL` |
| `frontend/.env` | `VITE_SUPABASE_ANON_KEY` | Same as `SUPABASE_ANON_KEY` |
| `frontend/.env` | `VITE_API_BASE_URL` | `http://localhost:8000` locally |

`.env` files are ignored by Git. Never put the service-role key or the Gemini
key in the frontend or the extension.

## Tests

```powershell
cd backend;  .venv\Scripts\python -m pytest
cd frontend; npm run lint; npm run build
cd supabase\tests; npm install; npm test                  # migrations, offline
cd backend;  .venv\Scripts\python -m scripts.verify_database  # live RLS check
cd backend;  .venv\Scripts\python -m scripts.verify_api       # live API check (API must be running)
```

The backend tests run fully offline (network blocked, Gemini mocked). The two
`verify_*` scripts create temporary test users on the live Supabase project and
delete them afterwards; run them only when you mean to.

## Using the API

Swagger at http://localhost:8000/docs lists every endpoint. Click
**Authorize** and paste a Supabase access token (from the signed-in web app's
`supabase.auth.getSession()`) to try the private `/api/...` endpoints. See
[docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

Results are recorded in [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md).

## Documentation

- [Project plan](docs/PROJECT_PLAN.md)
- [Progress](docs/PROGRESS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database schema](docs/DATABASE_SCHEMA.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Testing report](docs/TESTING_REPORT.md)
- [Known issues](docs/KNOWN_ISSUES.md)
