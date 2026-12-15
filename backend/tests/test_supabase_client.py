"""The real Supabase repository, checked against a mock HTTP transport.

These tests prove what is actually sent to Supabase: the caller's own token,
the owner filters on every query, and that one shared connection pool never
mixes up two users' credentials.
"""

import threading
import uuid
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from app.config import load_settings
from app.database.repository import SupabaseRepository, clean_search_term
from app.database.supabase_client import build_shared_http_client, create_user_client
from app.errors import (
    AuthenticationError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ServiceUnavailableError,
    UnprocessableError,
)
from app.services.token_verifier import CurrentUser
from tests.conftest import COMPLETE_ENV

SETTINGS = load_settings(COMPLETE_ENV)


class Recorder:
    def __init__(self, respond=None) -> None:
        self.requests: list[httpx.Request] = []
        self.respond = respond or (lambda request: httpx.Response(200, json=[{"id": "row-1"}]))
        self.lock = threading.Lock()

    def __call__(self, request: httpx.Request) -> httpx.Response:
        with self.lock:
            self.requests.append(request)
        return self.respond(request)


def make_repo(recorder, user=None, http_client=None):
    user = user or CurrentUser(id=uuid.uuid4(), email="a@example.com", access_token=f"tok-{uuid.uuid4().hex}")
    http_client = http_client or httpx.Client(transport=httpx.MockTransport(recorder))
    return SupabaseRepository(create_user_client(SETTINGS, user.access_token, http_client), user)


def query(request: httpx.Request) -> dict[str, list[str]]:
    return parse_qs(urlsplit(str(request.url)).query)


def test_requests_carry_the_publishable_key_and_the_callers_token():
    recorder = Recorder()
    repo = make_repo(recorder)
    repo.list_rows("education")
    request = recorder.requests[0]
    assert request.headers["apikey"] == "test-anon-key"
    assert request.headers["authorization"] == f"Bearer {repo.user.access_token}"
    assert "test-service-role-key" not in str(request.headers)


def test_shared_pool_never_mixes_users_tokens():
    recorder = Recorder()
    shared = httpx.Client(transport=httpx.MockTransport(recorder))
    users = [CurrentUser(id=uuid.uuid4(), email=None, access_token=f"token-{i}") for i in range(8)]
    repos = [make_repo(recorder, user, shared) for user in users]

    def work(repo):
        for _ in range(10):
            repo.list_rows("skills")

    threads = [threading.Thread(target=work, args=(repo,)) for repo in repos]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len(recorder.requests) == 80
    for request in recorder.requests:
        owner = query(request)["user_id"][0].removeprefix("eq.")
        token = request.headers["authorization"].removeprefix("Bearer ")
        assert token == next(u.access_token for u in users if str(u.id) == owner)
    assert "authorization" not in {k.lower() for k in shared.headers}


def test_shared_client_has_no_credentials():
    client = build_shared_http_client()
    try:
        assert "authorization" not in {k.lower() for k in client.headers}
        assert "apikey" not in {k.lower() for k in client.headers}
    finally:
        client.close()


def test_reads_filter_on_owner():
    recorder = Recorder()
    repo = make_repo(recorder)
    row_id = uuid.uuid4()
    repo.get_row("experience", row_id)
    params = query(recorder.requests[0])
    assert params["id"] == [f"eq.{row_id}"]
    assert params["user_id"] == [f"eq.{repo.user_id}"]


def test_update_and_delete_filter_on_id_and_owner():
    recorder = Recorder()
    repo = make_repo(recorder)
    row_id = uuid.uuid4()
    repo.update_row("skills", row_id, {"skill_name": "Go"})
    repo.delete_row("skills", row_id)
    for request in recorder.requests:
        params = query(request)
        assert params["id"] == [f"eq.{row_id}"]
        assert params["user_id"] == [f"eq.{repo.user_id}"]
    assert [r.method for r in recorder.requests] == ["PATCH", "DELETE"]


def test_insert_always_sets_owner_and_ignores_protected_columns():
    recorder = Recorder()
    repo = make_repo(recorder)
    repo.insert_row("skills", {"skill_name": "Go", "user_id": str(uuid.uuid4()), "id": "x", "created_at": "y"})
    body = recorder.requests[0].read().decode()
    assert f'"user_id":"{repo.user_id}"' in body.replace(" ", "")
    assert '"id"' not in body.replace('"user_id"', "") and '"created_at"' not in body


def test_update_cannot_change_owner():
    recorder = Recorder()
    repo = make_repo(recorder)
    repo.update_row("education", uuid.uuid4(), {"degree": "B.E", "user_id": str(uuid.uuid4())})
    assert "user_id" not in recorder.requests[0].read().decode()


def test_profile_queries_use_the_callers_id():
    recorder = Recorder()
    repo = make_repo(recorder)
    repo.get_profile()
    repo.update_profile({"full_name": "A", "id": str(uuid.uuid4())})
    for request in recorder.requests:
        assert query(request)["id"] == [f"eq.{repo.user_id}"]
    assert '"id"' not in recorder.requests[1].read().decode()


def test_update_of_missing_row_returns_none():
    repo = make_repo(Recorder(lambda request: httpx.Response(200, json=[])))
    assert repo.update_row("education", uuid.uuid4(), {"degree": "x"}) is None
    assert repo.delete_row("education", uuid.uuid4()) is False


def test_search_terms_are_cleaned():
    assert clean_search_term('Acme, (Inc)"; drop') == "Acme Inc drop"
    assert clean_search_term("C++ / Node.js") == "C++ Node.js"


def test_application_search_uses_quoted_ilike_filter():
    recorder = Recorder(lambda request: httpx.Response(200, json=[], headers={"content-range": "0-0/0"}))
    repo = make_repo(recorder)
    repo.list_applications(status="applied", platform=None, search="Acme,(x)", limit=10, offset=20)
    params = query(recorder.requests[0])
    assert params["application_status"] == ["eq.applied"]
    assert params["or"] == ['(company_name.ilike."%Acme x%",job_title.ilike."%Acme x%")']
    assert params["offset"] == ["20"] or recorder.requests[0].headers.get("range") == "20-29"


@pytest.mark.parametrize(
    "code, error",
    [
        ("23505", ConflictError),
        ("23514", UnprocessableError),
        ("23503", NotFoundError),
        ("22P02", UnprocessableError),
        ("42501", PermissionDeniedError),
        ("PGRST116", NotFoundError),
        ("PGRST301", AuthenticationError),
        ("PGRST303", AuthenticationError),
    ],
)
def test_database_errors_are_translated(code, error):
    repo = make_repo(Recorder(lambda request: httpx.Response(400, json={"code": code, "message": "m"})))
    with pytest.raises(error):
        repo.list_rows("skills")


def test_constraint_names_become_friendly_messages():
    message = 'new row violates check constraint "job_applications_submitted_has_date_check"'
    repo = make_repo(Recorder(lambda request: httpx.Response(400, json={"code": "23514", "message": message})))
    with pytest.raises(UnprocessableError, match="Set application_date"):
        repo.insert_row("job_applications", {"company_name": "A", "job_title": "B"})


def test_unknown_database_error_is_generic():
    repo = make_repo(Recorder(lambda request: httpx.Response(400, json={"code": "XX000", "message": "secret internals"})))
    with pytest.raises(Exception) as info:
        repo.list_rows("skills")
    assert "secret internals" not in str(info.value.detail)


def test_network_failures_become_503():
    def broken(request):
        raise httpx.ConnectError("boom", request=request)

    repo = make_repo(Recorder(broken))
    with pytest.raises(ServiceUnavailableError):
        repo.insert_row("skills", {"skill_name": "Go"})


def test_storage_uses_the_callers_folder_and_token():
    recorder = Recorder(lambda request: httpx.Response(200, json={"Key": "resumes/x", "Id": "1"}))
    repo = make_repo(recorder)
    path = f"{repo.user_id}/{uuid.uuid4().hex}.pdf"
    repo.upload_file(path, b"%PDF-1.4", "application/pdf")
    request = recorder.requests[0]
    assert request.url.path.endswith(f"/storage/v1/object/resumes/{path}")
    assert request.headers["authorization"] == f"Bearer {repo.user.access_token}"


def test_storage_refuses_paths_outside_the_callers_folder():
    repo = make_repo(Recorder())
    other = f"{uuid.uuid4()}/file.pdf"
    for action in (
        lambda: repo.upload_file(other, b"%PDF", "application/pdf"),
        lambda: repo.download_file(other),
        lambda: repo.remove_file(other),
        lambda: repo.signed_urls([other], 60),
    ):
        with pytest.raises(ValueError):
            action()
