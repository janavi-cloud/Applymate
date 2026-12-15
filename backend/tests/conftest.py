import time
import uuid

import httpx
import httpx2
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from app.services.token_verifier import JwksCache, TokenVerifier
from tests.fakes import FakeGemini, FakeStore

# Fake values only. Tests never read backend/.env or call real services.
COMPLETE_ENV = {
    "APP_ENV": "development",
    "SUPABASE_URL": "https://example-project.supabase.co",
    "SUPABASE_ANON_KEY": "test-anon-key",
    "SUPABASE_SERVICE_ROLE_KEY": "test-service-role-key",
    "GEMINI_API_KEY": "test-gemini-key",
    "GEMINI_MODEL": "test-model",
    "FRONTEND_URL": "http://localhost:5173",
}
TEST_ISSUER = "https://example-project.supabase.co/auth/v1"
TEST_KID = "test-key-1"


@pytest.fixture(autouse=True)
def no_real_network(monkeypatch):
    """Any attempt to open a real HTTP connection fails the test.

    Covers httpx (Supabase SDK, JWKS, health checks) and its fork httpx2
    (google-genai). httpx.MockTransport (used for fakes) is a different class
    and still works; FastAPI's TestClient talks to the app in-process through
    its own transport.
    """

    def refuse(*args, **kwargs):
        raise AssertionError("A test tried to make a real network request")

    for module in (httpx, httpx2):
        monkeypatch.setattr(module.HTTPTransport, "handle_request", refuse)
        monkeypatch.setattr(module.AsyncHTTPTransport, "handle_async_request", refuse)


@pytest.fixture
def make_client():
    """Build a TestClient for an app configured with the given variables."""

    def _make(env: dict[str, str]) -> TestClient:
        return TestClient(create_app(load_settings(env)))

    return _make


# -- test signing keys and tokens ----------------------------------------------


class Signer:
    """Signs Supabase-like access tokens with a locally generated ES256 key."""

    def __init__(self) -> None:
        self.private_key = ec.generate_private_key(ec.SECP256R1())
        public_jwk = jwt.algorithms.ECAlgorithm.to_jwk(self.private_key.public_key(), as_dict=True)
        self.jwks = {"keys": [{**public_jwk, "kid": TEST_KID, "alg": "ES256", "use": "sig"}]}

    def token(self, sub=None, *, email="user@example.com", expires_in=3600, drop=(), headers=None,
              key=None, algorithm="ES256", **overrides) -> str:
        now = int(time.time())
        claims = {
            "sub": str(sub or uuid.uuid4()),
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "role": "authenticated",
            "email": email,
            "iat": now,
            "exp": now + expires_in,
            "is_anonymous": False,
            **overrides,
        }
        for name in drop:
            claims.pop(name, None)
        return jwt.encode(claims, key or self.private_key, algorithm=algorithm,
                          headers={"kid": TEST_KID, **(headers or {})})

    def jwks_client(self, counter: dict | None = None) -> httpx.Client:
        def handler(request):
            if counter is not None:
                counter["fetches"] = counter.get("fetches", 0) + 1
            return httpx.Response(200, json=self.jwks)

        return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture(scope="session")
def signer() -> Signer:
    return Signer()


# -- full API harness ------------------------------------------------------------


class ApiHarness:
    """The real app with fake data, fake Gemini and locally signed tokens."""

    def __init__(self, signer: Signer) -> None:
        self.signer = signer
        self.app = create_app(load_settings(COMPLETE_ENV))
        settings = self.app.state.settings
        self.app.state.token_verifier = TokenVerifier(
            JwksCache(settings.supabase_jwks_url, signer.jwks_client()), issuer=settings.supabase_jwt_issuer
        )
        self.store = FakeStore()
        self.app.state.repository_factory = self.store.repository_for
        self.gemini = FakeGemini()
        self.app.state.gemini = self.gemini
        self.client = TestClient(self.app)

    def new_user(self, email: str = "user@example.com"):
        return self.store.add_user(email)

    def auth(self, user) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.signer.token(user.id, email=user.email)}"}

    def repo(self, user):
        return self.store.repository_for(user)


@pytest.fixture
def api(signer) -> ApiHarness:
    return ApiHarness(signer)


@pytest.fixture
def alice(api):
    return api.new_user("alice@example.com")


@pytest.fixture
def bob(api):
    return api.new_user("bob@example.com")
