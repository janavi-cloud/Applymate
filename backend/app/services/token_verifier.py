"""Verifies Supabase access tokens locally.

Supabase signs this project's access tokens with an asymmetric key (ES256).
The matching *public* keys are published at
`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, so the backend can check a
token's signature without any secret and without calling Supabase for every
request.

A token is accepted only if ALL of these hold:
  * its algorithm is ES256 or RS256 AND matches the published key it names
    (blocks "alg: none" and HS256 key-confusion tricks);
  * the signature is valid for that key;
  * `exp`, `iat`, `sub`, `aud`, `iss` and `role` are present;
  * it has not expired (10 s clock-skew allowance);
  * `aud` is "authenticated" and `iss` is this project's Auth URL;
  * `role` is "authenticated" (rejects anon and service-role tokens);
  * `sub` is a UUID, which becomes the user id for every database query;
  * it is not an anonymous sign-in (`is_anonymous`).
"""

import logging
import threading
import time
import uuid
from dataclasses import dataclass, field

import httpx
import jwt

logger = logging.getLogger("applymate.auth")

ALLOWED_ALGORITHMS = ("ES256", "RS256")
AUDIENCE = "authenticated"
REQUIRED_CLAIMS = ["exp", "iat", "sub", "aud", "iss", "role"]
LEEWAY_SECONDS = 10
JWKS_TTL_SECONDS = 600  # reuse fetched keys for 10 minutes
JWKS_MIN_REFRESH_SECONDS = 60  # an unknown key id triggers at most one refetch a minute
JWKS_TIMEOUT_SECONDS = 5.0


@dataclass(frozen=True)
class CurrentUser:
    """The verified caller. `access_token` is kept out of repr and logs."""

    id: uuid.UUID
    email: str | None
    access_token: str = field(repr=False)


class InvalidTokenError(Exception):
    """The token must be refused. `reason` is for server logs only."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class AnonymousUserError(Exception):
    """Valid token, but for an anonymous (not registered) Supabase user."""


class SigningKeysUnavailableError(Exception):
    """The public keys could not be fetched; this is an outage, not a bad token."""


class JwksCache:
    """Fetches and caches the project's public signing keys."""

    def __init__(self, jwks_url: str, http_client: httpx.Client, clock=time.monotonic) -> None:
        self._url = jwks_url
        self._http = http_client
        self._clock = clock
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at: float | None = None
        self._lock = threading.Lock()

    def _fetch(self) -> None:
        try:
            response = self._http.get(self._url, timeout=JWKS_TIMEOUT_SECONDS)
            response.raise_for_status()
            jwk_set = jwt.PyJWKSet.from_dict(response.json())
        except (httpx.HTTPError, ValueError, jwt.PyJWTError) as exc:
            raise SigningKeysUnavailableError(type(exc).__name__) from None
        self._keys = {key.key_id: key for key in jwk_set.keys if key.key_id}
        self._fetched_at = self._clock()

    def get_key(self, kid: str) -> jwt.PyJWK:
        with self._lock:
            now = self._clock()
            age = None if self._fetched_at is None else now - self._fetched_at
            if age is None:
                self._fetch()
            elif age > JWKS_TTL_SECONDS or (kid not in self._keys and age > JWKS_MIN_REFRESH_SECONDS):
                try:
                    self._fetch()
                except SigningKeysUnavailableError:
                    # Keep using the keys we already have; retry after the
                    # minimum interval instead of on every request.
                    if not self._keys:
                        raise
                    logger.warning("Could not refresh signing keys; using cached keys")
                    self._fetched_at = now - JWKS_TTL_SECONDS + JWKS_MIN_REFRESH_SECONDS
            key = self._keys.get(kid)
        if key is None:
            raise InvalidTokenError("unknown signing key id")
        return key


class TokenVerifier:
    def __init__(self, jwks: JwksCache, issuer: str) -> None:
        self._jwks = jwks
        self._issuer = issuer

    def verify(self, token: str) -> CurrentUser:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError:
            raise InvalidTokenError("malformed token") from None

        algorithm = header.get("alg")
        kid = header.get("kid")
        if algorithm not in ALLOWED_ALGORITHMS:
            raise InvalidTokenError(f"algorithm {algorithm!r} not allowed")
        if not kid or not isinstance(kid, str):
            raise InvalidTokenError("missing key id")

        key = self._jwks.get_key(kid)
        if key.algorithm_name != algorithm:
            raise InvalidTokenError("algorithm does not match the signing key")

        try:
            claims = jwt.decode(
                token,
                key.key,
                algorithms=[algorithm],
                audience=AUDIENCE,
                issuer=self._issuer,
                leeway=LEEWAY_SECONDS,
                options={"require": REQUIRED_CLAIMS},
            )
        except jwt.ExpiredSignatureError:
            raise InvalidTokenError("expired") from None
        except jwt.PyJWTError as exc:
            raise InvalidTokenError(type(exc).__name__) from None

        if claims.get("role") != "authenticated":
            raise InvalidTokenError("role is not 'authenticated'")
        try:
            user_id = uuid.UUID(str(claims["sub"]))
        except ValueError:
            raise InvalidTokenError("sub is not a UUID") from None
        if claims.get("is_anonymous") is True:
            raise AnonymousUserError()

        email = claims.get("email")
        return CurrentUser(
            id=user_id,
            email=email if isinstance(email, str) and email else None,
            access_token=token,
        )
