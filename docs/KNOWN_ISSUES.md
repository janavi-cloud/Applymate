# Known issues and limitations

## Open

| # | Area | Issue | Plan |
| --- | --- | --- | --- |
| 1 | Git | Push to `janavi-cloud/Applymate` fails with 403: Git on the development machine is signed in as `Janavit-24`, which has no write access. | User adds `Janavit-24` as a collaborator, or signs Git in as `janavi-cloud`; then push. |
| 2 | Gemini | Default "thinking" made Flash models take 27–63 s per call. `gemini-3.8-flash` latency varied 2.4–43 s even at `LOW`. | Phase 7: set `thinking_level=LOW` for interactive calls, add timeouts and a clear "still working" state. Re-check model choice then. |
| 3 | Gemini | Google retires models: `gemini-2.5-flash` is listed but refused for new keys. | Model stays configurable via `GEMINI_MODEL`; verify with a real call before switching. |
| 4 | Frontend | Production JS bundle is 589.7 kB (Vite warns above 500 kB), mostly `supabase-js`. | Phase 9: lazy-load routes to split the bundle. |
| 5 | Environment | The default `python` on the development machine is 3.13; the backend needs 3.11. | Always run the backend through `backend/.venv` (created with `py -3.11`). |
| 6 | Environment | On Windows, stopping `npm run dev` from a wrapper can leave the `vite` node process running, and Vite 8 then refuses to start a second server ("Found another Vite dev process"). | Stop the dev server with Ctrl+C in its own terminal; if it lingers, end the `node ... vite.js` process. |
| 7 | Extension | `chrome-extension/` only has a manifest with no permissions. It loads in Chrome but does nothing yet. | Phase 10. |
| 8 | Deployment | Deep links (e.g. `/dashboard`) will 404 on Vercel without an SPA rewrite. | Add `vercel.json` rewrite in Phase 15. |

## Resolved

| Issue | Resolution |
| --- | --- |
| Supabase and Gemini keys missing; `/ready` not_ready | Keys added by the user on 2026-12-14; `/ready` returns 200 `ready`. |
| `GEMINI_MODEL` not chosen | Set to `gemini-3.5-flash` after test calls (see TESTING_REPORT). |
| CORS blocked `http://127.0.0.1:5173` when `FRONTEND_URL` was `localhost` | Development always allows both local Vite origins. |
