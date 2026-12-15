"""Supabase clients that act *as the signed-in user*.

Every request from the API to Supabase carries two headers:

    apikey:        the project's publishable (anon) key
    Authorization: Bearer <the caller's own access token>

PostgREST and Storage verify that token themselves and run the query as the
role `authenticated` with `auth.uid()` = the caller, so the Row Level Security
policies from Phase 2 apply to everything the API does. The secret
(service-role) key is never used here.

One shared `httpx.Client` provides connection reuse. It carries NO credentials:
the Supabase SDK sends the per-user headers with each request (checked in
`tests/test_supabase_client.py`), so one user's token can never be attached to
another user's request.
"""

import httpx
from supabase import Client, create_client
from supabase.lib.client_options import SyncClientOptions

from app.config import Settings

# Database and Storage calls: 5 s to connect, 30 s for a response (a 5 MB
# resume upload needs more than a database query).
SUPABASE_TIMEOUT = httpx.Timeout(30.0, connect=5.0)


def build_shared_http_client() -> httpx.Client:
    return httpx.Client(
        timeout=SUPABASE_TIMEOUT,
        limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
        follow_redirects=True,
    )


def create_user_client(settings: Settings, access_token: str, http_client: httpx.Client) -> Client:
    """A Supabase client whose database and storage calls run as this user."""
    options = SyncClientOptions(
        headers={"Authorization": f"Bearer {access_token}"},
        auto_refresh_token=False,
        persist_session=False,
        httpx_client=http_client,
    )
    return create_client(settings.supabase_url, settings.supabase_anon_key, options=options)
