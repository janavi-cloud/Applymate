# Known issues and limitations

## Open

| # | Area | Issue | Plan |
| --- | --- | --- | --- |
| 2 | Gemini | Default "thinking" made Flash models take 27–63 s per call. `gemini-3.8-flash` latency varied 2.4–43 s even at `LOW`. | Phase 3 calls Gemini with `thinking_level=LOW`, one attempt and a 45 s timeout (504 after that). Phase 7: measure real latency, add a clear "still working" state, re-check the model. |
| 3 | Gemini | Google retires models: `gemini-2.5-flash` is listed but refused for new keys. | Model stays configurable via `GEMINI_MODEL`; verify with a real call before switching. |
| 4 | Frontend | Production JS bundle is 631.89 kB after Phase 4 (603.8 kB before; Vite warns above 500 kB), mostly `supabase-js`. | Phase 9: lazy-load routes to split the bundle. |
| 5 | Environment | The default `python` on the development machine is 3.13; the backend needs 3.11. | Always run the backend through `backend/.venv` (created with `py -3.11`). |
| 6 | Environment | On Windows, stopping `npm run dev` from a wrapper can leave the `vite` node process running, and Vite 8 then refuses to start a second server ("Found another Vite dev process"). | Stop the dev server with Ctrl+C in its own terminal; if it lingers, end the `node ... vite.js` process. |
| 7 | Extension | `chrome-extension/` only has a manifest with no permissions. It loads in Chrome but does nothing yet. | Phase 10. |
| 8 | Deployment | Deep links (e.g. `/dashboard`) will 404 on Vercel without an SPA rewrite. | Add `vercel.json` rewrite in Phase 15. |
| 11 | Database | Supabase cannot delete a user who still owns Storage files; the DB cascade does not cover files. | Account deletion (later phase) must delete the user's files first. Resumes are uploaded as the user (Phase 3 does this), so ownership is recorded, and `DELETE /api/resume/{id}` removes the file too. |
| 12 | Auth | Tokens are verified locally, so an access token stays valid until it expires (Supabase default: 1 hour) even after the user signs out. | Accepted trade-off (no Supabase round trip per request). Since Phase 4 the web app deletes the saved session on sign-out and Supabase revokes its refresh token, so the browser can't use or renew it; only a copy taken before sign-out would still work until it expires. Keep the JWT expiry short; revisit if instant revocation is needed. |
| 13 | API | Rate limits (AI 15/min, resume parsing 10/min per user) are kept in memory: they reset when the server restarts and are not shared between instances. | Fine for one Railway instance. Move to a shared store if the backend is ever scaled out. |
| 14 | Frontend | `frontend/src/services/api.js` times out after 15 s, but an AI call may take up to 45 s. | Phase 7/9: give AI requests a longer timeout and a progress state. |
| 15 | Gemini | Under Google's Gemini API terms at the time of writing, prompts sent with a free-tier (unpaid) key may be used by Google to improve its products and may be read by human reviewers. AI answers send minimised profile facts (never name, date of birth, phone, e-mail or links). | Decide before real users: use a paid-tier key for production, and say in the app what is sent. Real Gemini calls in testing only with approval and synthetic data. |
| 16 | Deployment | PyMuPDF 2.2 installs onnxruntime and numpy as well (about 220 MB together), which makes the Railway image larger and builds slower. | Phase 15: check the image size and build time; consider a slimmer PDF library version if it is a problem. |
| 17 | Logging | Uvicorn's own access log prints full URLs including query strings (e.g. an applications `search` term). The app's request log records only method, path, status and time. | Phase 15: start production with `--no-access-log`. |
| 18 | Gemini | Official docs: `gemini-3.5-flash` (our `GEMINI_MODEL`) is deprecated since 2026-10-08 and auto-routed to `gemini-3.6-flash` (Stable, Google's named replacement). The first real API call to `gemini-3.6-flash` (a ~85-character classification prompt, thinking LOW) hit Google's 45 s deadline (HTTP 504 `DEADLINE_EXCEEDED`); the other two approved calls were not sent. **Real Gemini answer generation is not verified.** Google's status page showed no incident on 2026-12-14; free-tier requests use "sheddable" capacity, which may explain it (key tier not yet confirmed). | Re-test in Phase 7 (or earlier with approval) at another time; confirm the key's tier (AI Studio, API keys, Plan column); decide whether to switch `GEMINI_MODEL` to `gemini-3.6-flash`. Config unchanged until approved. |
| 19 | Email | Supabase's built-in email service is for testing: it sends only a few emails per hour and may deliver only to the project team's own addresses. Registration, resend and password-reset emails depend on it. | Fine for Phase 4 testing (the scripted checks send no email). Phase 15: set up a custom SMTP provider before real users. |
| 20 | Auth config | Site URL, Redirect URLs and the two email templates are set by hand in the Supabase dashboard for `http://localhost:5173` (PHASE_4_PLAN §8). The local `supabase/config.jsonc` does not match the live settings (email confirmation off, Site URL `127.0.0.1:3000`). | Never run `supabase config push`. Phase 15: add the Vercel URL as Site URL and Redirect URL, and check the templates again. |
| 21 | Frontend security | The session (access and refresh token) is kept in `localStorage`, the supabase-js default, so any script running on the page could read it. React escapes output and the app never inserts raw HTML. | Phase 15: add a strict Content Security Policy on Vercel. |
| 22 | Environment | This machine has Node 22.19.0. The newest `jsdom` (31.x) needs Node ≥ 22.22.2, so `jsdom` is pinned at 29.1.1 (dev only). | Update Node later, then `jsdom`. No effect on the app itself. |

## Resolved

| Issue | Resolution |
| --- | --- |
| Phase 3 API verified only offline | `scripts/verify_api.py` run once on the live project on 2026-12-14 with approval: 75/75; independent check found 0 users, rows and files left. |
| #9 Phase 2 migrations not yet applied | Applied with the Supabase CLI on 2026-12-14 after user approval; recorded in the project's migration history. |
| #10 Migrations only tested offline (PGlite) | Verified on the live project (PostgreSQL 17.12): 57/57 live checks pass. |
| #1 GitHub push 403 (`Janavit-24` had no write access) | Collaborator access granted; Phase 1 commits pushed on 2026-12-14. |
| Supabase and Gemini keys missing; `/ready` not_ready | Keys added by the user on 2026-12-14; `/ready` returns 200 `ready`. |
| `GEMINI_MODEL` not chosen | Set to `gemini-3.5-flash` after test calls (see TESTING_REPORT). |
| CORS blocked `http://127.0.0.1:5173` when `FRONTEND_URL` was `localhost` | Development always allows both local Vite origins. |
