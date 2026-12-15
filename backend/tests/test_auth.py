"""Access-token verification: every rule from the Phase 3 plan, plus the rule
that every /api route refuses requests without a valid token."""

import uuid

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.services.token_verifier import (
    AnonymousUserError,
    InvalidTokenError,
    JwksCache,
    SigningKeysUnavailableError,
    TokenVerifier,
)
from tests.conftest import TEST_ISSUER, TEST_KID

JWKS_URL = "https://example-project.supabase.co/auth/v1/.well-known/jwks.json"


def make_verifier(signer, counter=None, clock=None):
    cache = JwksCache(JWKS_URL, signer.jwks_client(counter), **({"clock": clock} if clock else {}))
    return TokenVerifier(cache, issuer=TEST_ISSUER)


def test_valid_token_gives_user_id_and_email(signer):
    user_id = uuid.uuid4()
    token = signer.token(user_id, email="asha@example.com")
    user = make_verifier(signer).verify(token)
    assert user.id == user_id
    assert user.email == "asha@example.com"
    assert user.access_token == token
    assert token not in repr(user)  # kept out of logs and error messages


@pytest.mark.parametrize(
    "case, kwargs",
    [
        ("expired", {"expires_in": -60}),
        ("wrong audience", {"aud": "anon"}),
        ("wrong issuer", {"iss": "https://other-project.supabase.co/auth/v1"}),
        ("anon role", {"role": "anon"}),
        ("service role", {"role": "service_role"}),
        ("sub is not a uuid", {"sub": "not-a-uuid"}),
        ("missing sub", {"drop": ("sub",)}),
        ("missing exp", {"drop": ("exp",)}),
        ("missing iat", {"drop": ("iat",)}),
        ("missing aud", {"drop": ("aud",)}),
        ("missing iss", {"drop": ("iss",)}),
        ("missing role", {"drop": ("role",)}),
        ("issued in the future", {"iat": 4_000_000_000}),
    ],
)
def test_tokens_with_bad_claims_are_refused(signer, case, kwargs):
    with pytest.raises(InvalidTokenError):
        make_verifier(signer).verify(signer.token(**kwargs))


def test_small_clock_skew_is_tolerated(signer):
    # expired 5 seconds ago: inside the 10-second leeway
    assert make_verifier(signer).verify(signer.token(expires_in=-5))


def test_token_signed_with_another_key_is_refused(signer):
    other_key = ec.generate_private_key(ec.SECP256R1())
    with pytest.raises(InvalidTokenError):
        make_verifier(signer).verify(signer.token(key=other_key))


def test_tampered_payload_is_refused(signer):
    token = signer.token(uuid.uuid4())
    header, payload, signature = token.split(".")
    forged_payload = jwt.utils.base64url_encode(
        jwt.utils.base64url_decode(payload).replace(b'"authenticated"', b'"service_role"', 1)
    ).decode()
    with pytest.raises(InvalidTokenError):
        make_verifier(signer).verify(f"{header}.{forged_payload}.{signature}")


def test_alg_none_is_refused(signer):
    token = jwt.encode({"sub": str(uuid.uuid4())}, None, algorithm="none", headers={"kid": TEST_KID})
    with pytest.raises(InvalidTokenError, match="not allowed"):
        make_verifier(signer).verify(token)


def test_hs256_token_using_the_public_key_as_secret_is_refused(signer):
    # Classic key-confusion attack: sign with HS256 using public key bytes.
    public_jwk_json = jwt.utils.base64url_encode(str(signer.jwks).encode())
    token = jwt.encode({"sub": str(uuid.uuid4())}, public_jwk_json, algorithm="HS256", headers={"kid": TEST_KID})
    with pytest.raises(InvalidTokenError, match="not allowed"):
        make_verifier(signer).verify(token)


def test_algorithm_must_match_the_published_key(signer):
    # RS256 is allowed in general, but the published key is an ES256 key.
    rsa_like = jwt.encode({"sub": "x"}, "s" * 32, algorithm="HS256").split(".")
    header = jwt.utils.base64url_encode(b'{"alg":"RS256","kid":"test-key-1","typ":"JWT"}').decode()
    with pytest.raises(InvalidTokenError, match="does not match"):
        make_verifier(signer).verify(f"{header}.{rsa_like[1]}.{rsa_like[2]}")


@pytest.mark.parametrize("token", ["", "abc", "a.b", "a.b.c", "Bearer x.y.z"])
def test_malformed_tokens_are_refused(signer, token):
    with pytest.raises(InvalidTokenError):
        make_verifier(signer).verify(token)


def test_missing_or_unknown_key_id_is_refused(signer):
    with pytest.raises(InvalidTokenError):
        make_verifier(signer).verify(signer.token(headers={"kid": "someone-elses-key"}))
    no_kid = jwt.encode({"sub": "x"}, signer.private_key, algorithm="ES256")
    with pytest.raises(InvalidTokenError, match="key id"):
        make_verifier(signer).verify(no_kid)


def test_anonymous_users_are_refused(signer):
    with pytest.raises(AnonymousUserError):
        make_verifier(signer).verify(signer.token(is_anonymous=True))


def test_signing_keys_are_cached(signer):
    counter = {}
    verifier = make_verifier(signer, counter)
    for _ in range(5):
        verifier.verify(signer.token())
    assert counter["fetches"] == 1


def test_unknown_key_id_refetches_at_most_once_a_minute(signer):
    counter = {}
    now = [1000.0]
    verifier = make_verifier(signer, counter, clock=lambda: now[0])
    verifier.verify(signer.token())
    for _ in range(5):
        with pytest.raises(InvalidTokenError):
            verifier.verify(signer.token(headers={"kid": "rotated-key"}))
    assert counter["fetches"] == 1  # random key ids cannot make us hammer Supabase
    now[0] += 61
    with pytest.raises(InvalidTokenError):
        verifier.verify(signer.token(headers={"kid": "rotated-key"}))
    assert counter["fetches"] == 2


def test_signing_keys_unavailable_is_an_outage_not_a_bad_token(signer):
    def down(request):
        return httpx.Response(503)

    cache = JwksCache(JWKS_URL, httpx.Client(transport=httpx.MockTransport(down)))
    with pytest.raises(SigningKeysUnavailableError):
        TokenVerifier(cache, issuer=TEST_ISSUER).verify(signer.token())


def test_cached_keys_are_kept_when_a_refresh_fails(signer):
    calls = {"n": 0}

    def flaky(request):
        calls["n"] += 1
        return httpx.Response(200, json=signer.jwks) if calls["n"] == 1 else httpx.Response(503)

    now = [0.0]
    cache = JwksCache(JWKS_URL, httpx.Client(transport=httpx.MockTransport(flaky)), clock=lambda: now[0])
    verifier = TokenVerifier(cache, issuer=TEST_ISSUER)
    verifier.verify(signer.token())
    now[0] += 3600  # past the cache lifetime; the refresh fails
    assert verifier.verify(signer.token())


# -- through the API -------------------------------------------------------------


def private_operations(api):
    spec = api.client.get("/openapi.json").json()
    for path, operations in spec["paths"].items():
        if path.startswith("/api/"):
            for method in operations:
                yield method.upper(), path.replace("{record_id}", str(uuid.uuid4())).replace(
                    "{resume_id}", str(uuid.uuid4())
                )


def test_every_api_route_requires_a_token(api):
    operations = list(private_operations(api))
    assert len(operations) == 30
    for method, path in operations:
        response = api.client.request(method, path, json={})
        assert response.status_code == 401, (method, path)
        assert response.json()["code"] == "not_authenticated"
        assert response.headers["www-authenticate"] == "Bearer"


def test_every_api_route_refuses_an_invalid_token(api, signer):
    bad = {"Authorization": f"Bearer {signer.token(expires_in=-3600)}"}
    for method, path in private_operations(api):
        assert api.client.request(method, path, json={}, headers=bad).status_code == 401, (method, path)


@pytest.mark.parametrize("header", ["Basic dXNlcjpwYXNz", "Bearer", "Token abc", "bearer "])
def test_wrong_authorization_schemes_are_refused(api, header):
    response = api.client.get("/api/profile/me", headers={"Authorization": header})
    assert response.status_code == 401


def test_token_in_query_string_is_ignored(api, alice, signer):
    token = signer.token(alice.id)
    assert api.client.get(f"/api/profile/me?access_token={token}").status_code == 401


def test_401_message_does_not_reveal_which_check_failed(api, signer):
    expired = api.client.get("/api/profile/me", headers={"Authorization": f"Bearer {signer.token(expires_in=-3600)}"})
    wrong_aud = api.client.get("/api/profile/me", headers={"Authorization": f"Bearer {signer.token(aud='x')}"})
    assert expired.json()["detail"] == wrong_aud.json()["detail"] == "Invalid or expired token"


def test_anonymous_user_gets_403(api, signer):
    response = api.client.get(
        "/api/profile/me", headers={"Authorization": f"Bearer {signer.token(is_anonymous=True)}"}
    )
    assert response.status_code == 403
    assert response.json()["code"] == "forbidden"


def test_signing_key_outage_returns_503(api, signer):
    def down(request):
        raise httpx.ConnectError("down", request=request)

    settings = api.app.state.settings
    api.app.state.token_verifier = TokenVerifier(
        JwksCache(settings.supabase_jwks_url, httpx.Client(transport=httpx.MockTransport(down))),
        issuer=settings.supabase_jwt_issuer,
    )
    response = api.client.get("/api/profile/me", headers={"Authorization": f"Bearer {signer.token()}"})
    assert response.status_code == 503
    assert response.json()["code"] == "service_unavailable"


def test_valid_token_reaches_the_route_as_that_user(api, alice):
    response = api.client.get("/api/profile/me", headers=api.auth(alice))
    assert response.status_code == 200
    assert response.json()["id"] == str(alice.id)
    assert response.json()["email"] == "alice@example.com"


def test_tokens_are_never_logged(api, alice, signer, caplog):
    token = signer.token(alice.id)
    bad = signer.token(expires_in=-3600)
    with caplog.at_level("DEBUG"):
        api.client.get("/api/profile/me", headers={"Authorization": f"Bearer {token}"})
        api.client.get("/api/profile/me", headers={"Authorization": f"Bearer {bad}"})
    assert token not in caplog.text and bad not in caplog.text
