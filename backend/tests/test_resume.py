"""Resume upload, listing, deletion and parsing through the API (fake storage)."""

import uuid

import pymupdf
import pytest

from app.services import resume_service

RESUME_TEXT = """Test Candidate
test.candidate@example.com | +91 90000 00000
linkedin.com/in/test-candidate | https://github.com/test-candidate

Professional Summary
Backend developer who builds APIs.

Skills
Languages: Python, Java
Frameworks: FastAPI, React

Education
B.E Computer Science, Example University, 2022
"""


def make_pdf(text: str = RESUME_TEXT, pages: int = 1, password: str | None = None) -> bytes:
    doc = pymupdf.open()
    for _ in range(pages):
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text, fontsize=10)
    if password:
        data = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw=password, user_pw=password)
    else:
        data = doc.tobytes()
    doc.close()
    return data


def upload(api, user, data=None, name="My CV.pdf"):
    return api.client.post(
        "/api/resume/upload",
        files={"file": (name, data if data is not None else make_pdf(), "application/pdf")},
        headers=api.auth(user),
    )


def test_upload_stores_file_in_the_users_folder_and_activates_it(api, alice):
    response = upload(api, alice)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["file_name"] == "My CV.pdf" and body["is_active"] is True and body["parsed_at"] is None
    assert body["download_url"].startswith("https://example-project.supabase.co/storage/v1/object/sign/resumes/")
    [path] = api.store.files
    assert path.startswith(f"{alice.id}/") and path.endswith(".pdf")
    assert "My CV" not in path  # the server picks the path, not the client
    row = api.store.rows("resumes")[body["id"]]
    assert row["user_id"] == str(alice.id) and row["storage_path"] == path


def test_new_upload_becomes_the_only_active_resume(api, alice):
    first = upload(api, alice).json()
    second = upload(api, alice).json()
    listing = api.client.get("/api/resume", headers=api.auth(alice)).json()
    assert listing["active_resume_id"] == second["id"]
    assert [item["id"] for item in listing["items"] if item["is_active"]] == [second["id"]]
    assert {item["id"] for item in listing["items"]} == {first["id"], second["id"]}


@pytest.mark.parametrize(
    "name, data, status, code",
    [
        ("cv.docx", None, 415, "unsupported_file_type"),
        ("cv.pdf", b"hello, not a pdf", 415, "unsupported_file_type"),
        ("cv.pdf", b"%PDF-1.4 but broken", 415, "unsupported_file_type"),
        ("cv.pdf", b"", 422, "file_empty"),
    ],
)
def test_bad_files_are_rejected(api, alice, name, data, status, code):
    response = upload(api, alice, data=data, name=name)
    assert response.status_code == status
    assert response.json()["code"] == code
    assert api.store.files == {} and api.store.rows("resumes") == {}


def test_password_protected_and_huge_pdfs_are_rejected(api, alice):
    assert upload(api, alice, data=make_pdf(password="secret")).json()["code"] == "pdf_encrypted"
    assert upload(api, alice, data=make_pdf(pages=31)).json()["code"] == "pdf_too_many_pages"


def test_file_over_5_mb_is_rejected_even_with_small_overhead(api, alice):
    data = make_pdf() + b"0" * (resume_service.MAX_FILE_BYTES)
    response = upload(api, alice, data=data)
    assert response.status_code == 413


def test_resume_limit(api, alice, monkeypatch):
    monkeypatch.setattr(resume_service, "MAX_RESUMES", 2)
    upload(api, alice)
    upload(api, alice)
    response = upload(api, alice)
    assert response.status_code == 409 and response.json()["code"] == "resume_limit_reached"


def test_failed_database_insert_removes_the_uploaded_file(api, alice):
    api.store.fail_on.add(("insert", "resumes"))
    response = upload(api, alice)
    assert response.status_code == 500
    assert api.store.files == {}  # no orphan file left behind


def test_file_names_are_cleaned():
    assert resume_service.clean_file_name("C:\\Users\\me\\cv\x00.pdf") == "cv.pdf"
    assert resume_service.clean_file_name("../../etc/passwd.pdf") == "passwd.pdf"
    assert resume_service.clean_file_name("") == "resume.pdf"


def test_delete_removes_file_and_row_and_reactivates_newest(api, alice):
    first = upload(api, alice).json()
    second = upload(api, alice).json()
    assert api.client.delete(f"/api/resume/{second['id']}", headers=api.auth(alice)).status_code == 204
    assert len(api.store.files) == 1
    listing = api.client.get("/api/resume", headers=api.auth(alice)).json()
    assert listing["active_resume_id"] == first["id"]


def test_parse_active_resume_and_store_result(api, alice):
    upload(api, alice)
    response = api.client.post("/api/resume/parse", headers=api.auth(alice))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["method"] == "pymupdf+rules" and body["page_count"] == 1
    assert body["contact"]["email"] == "test.candidate@example.com"
    assert body["contact"]["phone"] == "+91 90000 00000"
    assert body["contact"]["linkedin_url"] == "https://linkedin.com/in/test-candidate"
    assert body["contact"]["github_url"] == "https://github.com/test-candidate"
    assert body["contact"]["name_guess"] == "Test Candidate"
    assert body["sections"]["summary"] == "Backend developer who builds APIs."
    assert body["skills_found"] == ["Python", "Java", "FastAPI", "React"]
    row = api.store.rows("resumes")[body["resume_id"]]
    assert "Backend developer" in row["extracted_text"] and row["parsed_data"]["parsed_at"]
    # Parsing never touches the profile.
    assert api.client.get("/api/profile/me", headers=api.auth(alice)).json()["full_name"] is None
    listing = api.client.get("/api/resume", headers=api.auth(alice)).json()
    assert listing["items"][0]["parsed_at"] is not None


def test_parse_specific_resume_by_id(api, alice):
    first = upload(api, alice, data=make_pdf("Older Resume\nold@example.com")).json()
    upload(api, alice)
    body = api.client.post("/api/resume/parse", json={"resume_id": first["id"]}, headers=api.auth(alice)).json()
    assert body["contact"]["email"] == "old@example.com"


def test_parse_without_resume_is_404(api, alice):
    response = api.client.post("/api/resume/parse", headers=api.auth(alice))
    assert response.status_code == 404


def test_scanned_pdf_without_text_is_reported(api, alice):
    upload(api, alice, data=make_pdf(text=""))
    response = api.client.post("/api/resume/parse", headers=api.auth(alice))
    assert response.status_code == 422
    assert response.json()["code"] == "no_text_layer"


def test_other_users_cannot_list_parse_or_delete_resumes(api, alice, bob):
    resume = upload(api, alice).json()
    assert api.client.get("/api/resume", headers=api.auth(bob)).json() == {"items": [], "active_resume_id": None}
    parse = api.client.post("/api/resume/parse", json={"resume_id": resume["id"]}, headers=api.auth(bob))
    assert parse.status_code == 404
    assert api.client.delete(f"/api/resume/{resume['id']}", headers=api.auth(bob)).status_code == 404
    assert len(api.store.files) == 1


def test_parse_is_rate_limited(api, alice, monkeypatch):
    upload(api, alice)
    limiter = api.app.state.parse_rate_limiter
    limiter.limit = 2
    for _ in range(2):
        assert api.client.post("/api/resume/parse", headers=api.auth(alice)).status_code == 200
    response = api.client.post("/api/resume/parse", headers=api.auth(alice))
    assert response.status_code == 429 and int(response.headers["retry-after"]) >= 1


def test_unknown_resume_id_is_404(api, alice):
    assert api.client.delete(f"/api/resume/{uuid.uuid4()}", headers=api.auth(alice)).status_code == 404
