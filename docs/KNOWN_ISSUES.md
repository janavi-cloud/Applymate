# Known issues and limitations

| # | Area | Issue | Plan |
| --- | --- | --- | --- |
| 1 | Setup | Supabase and Gemini keys are not yet in `backend/.env` / `frontend/.env`, so `/ready` reports `not_ready` and the live Supabase check has not passed with a real key. | User adds keys; re-run the setup check to close Phase 1 verification. |
| 2 | Setup | `GEMINI_MODEL` is not chosen. | Pick from the models the key can access (listed through the API) once `GEMINI_API_KEY` is set. |
| 3 | Environment | The default `python` on the development machine is 3.13; the backend needs 3.11. | Always run the backend through `backend/.venv` (created with `py -3.11`). |
| 4 | Extension | `chrome-extension/` only has a manifest with no permissions. It loads in Chrome but does nothing yet. | Phase 10. |
| 5 | Deployment | Deep links (e.g. `/dashboard`) will 404 on Vercel without an SPA rewrite. | Add `vercel.json` rewrite in Phase 15. |
