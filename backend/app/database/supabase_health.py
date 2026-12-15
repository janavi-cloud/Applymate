"""Connectivity check against the Supabase project.

Calls the Supabase Auth health endpoint with the project's anon (publishable)
key. A 200 response proves both that SUPABASE_URL points at a live project
and that the key is accepted. Key values are never included in the result.
"""

from dataclasses import dataclass

import httpx

TIMEOUT_SECONDS = 5.0


@dataclass(frozen=True)
class ConnectionResult:
    ok: bool
    detail: str


async def check_supabase_connection(
    supabase_url: str,
    anon_key: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> ConnectionResult:
    url = f"{supabase_url}/auth/v1/health"
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, transport=transport) as client:
            response = await client.get(url, headers={"apikey": anon_key})
    except httpx.HTTPError as exc:
        return ConnectionResult(False, f"Could not reach Supabase ({type(exc).__name__})")

    if response.status_code == 200:
        return ConnectionResult(True, "Connected to Supabase")
    if response.status_code in (401, 403):
        return ConnectionResult(
            False, f"Supabase rejected SUPABASE_ANON_KEY (HTTP {response.status_code})"
        )
    return ConnectionResult(False, f"Unexpected response from Supabase (HTTP {response.status_code})")


async def check_signing_keys(
    jwks_url: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> ConnectionResult:
    """Confirms the public keys used to verify access tokens can be fetched."""
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, transport=transport) as client:
            response = await client.get(jwks_url)
        keys = response.json().get("keys", []) if response.status_code == 200 else []
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        return ConnectionResult(False, f"Could not fetch token signing keys ({type(exc).__name__})")

    if response.status_code != 200:
        return ConnectionResult(False, f"Could not fetch token signing keys (HTTP {response.status_code})")
    if not keys:
        return ConnectionResult(False, "No token signing keys are published")
    return ConnectionResult(True, f"{len(keys)} token signing key(s) available")
