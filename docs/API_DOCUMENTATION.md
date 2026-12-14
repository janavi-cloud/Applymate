# API documentation

Base URL: `http://localhost:8000` locally; the Railway URL in production.
Interactive documentation is served at `/docs` (Swagger UI) and the schema at
`/openapi.json`.

Private endpoints (from Phase 3) require `Authorization: Bearer <Supabase access token>`.

## Health

### `GET /health`

Liveness check. Use this for Railway's health check. Does not call Supabase.

```json
200 OK
{ "status": "ok", "service": "applymate-backend", "version": "0.1.0", "environment": "development" }
```

### `GET /ready`

Readiness check. Confirms required configuration is present and Supabase Auth
answers with the configured key. Reports variable **names** only, never values.

```json
200 OK
{
  "status": "ready",
  "checks": {
    "configuration": { "ok": true, "detail": "All required variables are set" },
    "supabase": { "ok": true, "detail": "Connected to Supabase" }
  }
}
```

```json
503 Service Unavailable
{
  "status": "not_ready",
  "checks": {
    "configuration": { "ok": false, "detail": "Missing: GEMINI_API_KEY, GEMINI_MODEL" },
    "supabase": { "ok": false, "detail": "Supabase rejected SUPABASE_ANON_KEY (HTTP 401)" }
  }
}
```

## Planned endpoints

Profile, education, experience, skills, resume, AI, autofill, applications and
dashboard endpoints are added in Phase 3 and documented here as they are built.
