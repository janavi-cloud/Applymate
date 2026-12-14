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

### Not yet verified

- `/ready` returning 200 with the real Supabase key (waiting for keys in `.env`).
