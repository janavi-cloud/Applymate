# Project plan

ApplyMate AI is built in 15 phases. Each phase is implemented, tested and
committed before the next one starts. Progress is tracked in
[PROGRESS.md](PROGRESS.md).

| # | Phase | Outcome |
| --- | --- | --- |
| 1 | Project initialization | Frontend, backend and extension folders; dependencies; env templates; both servers start |
| 2 | Supabase database design | SQL migrations for 8 tables, RLS policies, storage bucket policies |
| 3 | FastAPI backend | All CRUD and service endpoints with auth, validation and per-user isolation (detailed plan: [PHASE_3_PLAN.md](PHASE_3_PLAN.md)) |
| 4 | Authentication | Register, login, logout, email verification, password reset, protected routes |
| 5 | Profile dashboard | Personal, education, experience, skills, salary, preferences, links, completion % |
| 6 | Resume parser | PDF upload to Storage, PyMuPDF extraction, review and approve before profile update |
| 7 | Gemini integration | Question analysis and grounded answer generation, no invented facts |
| 8 | Voice assistant | Speech-to-text, editable transcript, AI refinement, approval |
| 9 | React frontend | All 16 pages, sidebar layout, loading/empty/error states |
| 10 | Chrome extension | Connect-account flow, profile retrieval, popup UI |
| 11 | Form detection and autofill | DOM field detection, rule-based + AI mapping, approved-only filling |
| 12 | Website compatibility | Demo form, generic HTML forms, then tested sites only, documented honestly |
| 13 | Application tracker | Statuses, analytics, "Applied" only after user confirms submission |
| 14 | Testing and bug fixing | Backend, frontend, extension and security tests |
| 15 | Deployment and docs | Railway, Vercel, Supabase production config, final documentation |

## Decisions made in Phase 1

| Decision | Reason |
| --- | --- |
| Python 3.11 in `backend/.venv` | The spec requires 3.11 or 3.12; the machine's default `python` is 3.13 |
| `google-genai` SDK | Google's current Gemini SDK; the older `google-generativeai` package is deprecated |
| Separate `backend/.env` and `frontend/.env` | Keeps server secrets physically apart from values bundled into the browser |
| React Router 8 data router (`createBrowserRouter`) | Current React Router API; supports route-level protection in Phase 4 |
| Tailwind CSS 4 via `@tailwindcss/vite` | Current Tailwind setup for Vite; no PostCSS config needed |
| ESLint (not Oxlint) | Widely documented and beginner-friendly |
| Bearer tokens, CORS without credentials | The API reads `Authorization` headers, never cookies |
| `/health` for liveness, `/ready` for dependencies | Railway restarts on `/health` failures only, so a Supabase blip does not restart the API |

## Out of scope by design

- Clicking a form's final Submit button, or bypassing CAPTCHA, OTP, login
  checks or bot detection.
- Claiming support for a site that has not been tested.
- Docker, Redis, other databases, Next.js, Django, LangChain and vector stores
  (see the master prompt's technology restrictions).
