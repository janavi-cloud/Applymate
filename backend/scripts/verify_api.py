"""Verify the Phase 3 API end to end against the live Supabase project.

Run from the backend folder while the API is running locally
(.venv\\Scripts\\python -m uvicorn app.main:app --port 8000):
    .venv\\Scripts\\python -m scripts.verify_api [--base-url http://127.0.0.1:8000]

What it does (all data is synthetic; nothing is sent to Gemini):
  1. Checks /health and /ready.
  2. Creates two temporary, pre-confirmed test users (A and B) with the
     server-only secret key, then signs each in with the public key, exactly as
     the web app does. Checks a real access token has the claims the API
     verifies (issuer, audience, role, signing algorithm, key id).
  3. Authentication: no token, a malformed token, a tampered token and the
     public anon key are all refused with 401.
  4. As A, uses every endpoint: profile, preferences, education, experience,
     skills, applications, resume upload / list / parse, autofill, voice,
     rule-based question analysis and dashboard statistics.
  5. As B, tries to change, delete and read A's records by ID through every
     endpoint that takes an ID, and checks that B's own lists and results hold
     none of A's data. Then checks A's data is unchanged.
  6. Always deletes both test users (their rows go with them) and their files,
     even if a check fails, and confirms nothing is left behind.

No Gemini request is made: /api/ai/generate-answer is never called, and every
question sent to /api/ai/analyze-question is first checked locally to be one the
built-in rules answer (the script stops if one is not).
It never prints keys, tokens or passwords.
"""

import argparse
import secrets
import sys
import uuid
from datetime import date

import httpx
import jwt
import pymupdf
from supabase import create_client

from app.config import load_settings
from app.services.field_rules import classify_question

TABLES = ["profiles", "education", "experience", "skills", "resumes",
          "job_applications", "application_answers", "user_preferences"]
RECORD_UPDATES = {  # a valid change for each record type, used for the cross-user attempts
    "education": {"institution": "Changed by another user"},
    "experience": {"designation": "Changed by another user"},
    "skills": {"proficiency_level": "beginner"},
    "applications": {"notes": "Changed by another user"},
}

results = {"passed": 0, "failed": 0}


def report(ok: bool, name: str, detail: str = "") -> bool:
    results["passed" if ok else "failed"] += 1
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  <-- {detail}" if not ok and detail else ""))
    return ok


def section(title: str) -> None:
    print(f"\n== {title}")


def describe(response: httpx.Response) -> str:
    """Status and error code only; response bodies may hold test data."""
    try:
        code = response.json().get("code") if response.status_code >= 400 else None
    except (ValueError, AttributeError):
        code = None
    return f"HTTP {response.status_code}" + (f" ({code})" if code else "")


def make_pdf(lines: list[str]) -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    for number, line in enumerate(lines):
        page.insert_text((72, 72 + 16 * number), line, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


def rule_question(text: str) -> str:
    """Refuse to send a question that would fall through to Gemini."""
    if classify_question(text) is None:
        raise SystemExit(f"Stopped: {text!r} is not answered by the rules and would call Gemini")
    return text


class Caller:
    def __init__(self, http: httpx.Client, token: str | None) -> None:
        self.http = http
        self._token = token

    def __repr__(self) -> str:
        return "Caller(<token hidden>)"

    def __call__(self, method: str, path: str, **kwargs) -> httpx.Response:
        headers = dict(kwargs.pop("headers", {}))
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        return self.http.request(method, path, headers=headers, **kwargs)


def expect(name: str, response: httpx.Response, status: int, check=None) -> dict | list | None:
    """Report the status (and an optional check on the JSON body); return the body."""
    body = None
    if response.content and response.headers.get("content-type", "").startswith("application/json"):
        body = response.json()
    ok = response.status_code == status
    if ok and check is not None:
        try:
            ok = bool(check(body))
        except (KeyError, IndexError, TypeError):
            ok = False
        report(ok, name, f"{describe(response)}, unexpected content")
    else:
        report(ok, name, f"{describe(response)}, expected HTTP {status}")
    return body


def id_of(body, what: str) -> str:
    """The new record's id, or stop (clean-up still runs) if it was not created."""
    if not isinstance(body, dict) or "id" not in body:
        raise RuntimeError(f"Stopped: could not create the test {what}; see the FAIL line above")
    return body["id"]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    settings = load_settings()
    missing = [n for n in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY")
               if n in settings.missing_required()]
    if missing:
        print("Missing in backend/.env: " + ", ".join(missing))
        return 2

    http = httpx.Client(base_url=args.base_url, timeout=60)
    section("API is running")
    try:
        health = http.get("/health")
    except httpx.HTTPError as exc:
        print(f"The API is not reachable at {args.base_url} ({type(exc).__name__}). Start it first.")
        return 2
    report(health.status_code == 200, "GET /health -> 200", describe(health))
    ready = http.get("/ready")
    failing = [name for name, check in ready.json().get("checks", {}).items() if not check.get("ok")]
    if not report(ready.status_code == 200, "GET /ready -> 200", f"failing checks: {failing}"):
        return 2

    admin = create_client(settings.supabase_url, settings.supabase_service_role_key)
    run = uuid.uuid4().hex[:8]
    users: dict[str, dict] = {}

    try:
        section("Temporary test users")
        for label in ("a", "b"):
            password = secrets.token_urlsafe(24)
            email = f"applymate-api-test-{run}-{label}@example.com"
            created = admin.auth.admin.create_user({
                "email": email, "password": password, "email_confirm": True,
                "user_metadata": {"full_name": f"API Test {label.upper()}"},
            })
            users[label] = {"id": created.user.id, "email": email}
            client = create_client(settings.supabase_url, settings.supabase_anon_key)
            session = client.auth.sign_in_with_password({"email": email, "password": password}).session
            users[label]["token"] = session.access_token
        report(True, "Created and signed in test users A and B")
        a_id, b_id = users["a"]["id"], users["b"]["id"]
        A = Caller(http, users["a"]["token"])
        B = Caller(http, users["b"]["token"])

        section("Access token claims (what the API verifies)")
        token = users["a"]["token"]
        header = jwt.get_unverified_header(token)
        claims = jwt.decode(token, options={"verify_signature": False})
        report(header.get("alg") in ("ES256", "RS256"), "Signed with an asymmetric key (ES256/RS256)",
               str(header.get("alg")))
        report(bool(header.get("kid")), "Token names its signing key (kid)")
        report(claims.get("iss") == settings.supabase_jwt_issuer, "Issuer is the project's Auth URL")
        report(claims.get("aud") == "authenticated", 'Audience is "authenticated"', str(claims.get("aud")))
        report(claims.get("role") == "authenticated", 'Role is "authenticated"', str(claims.get("role")))
        report(claims.get("sub") == a_id, "Subject is the user's id")
        report(claims.get("is_anonymous") in (False, None), "Not an anonymous sign-in")

        section("Authentication")
        nobody = Caller(http, None)
        response = nobody("GET", "/api/profile/me")
        expect("No token -> 401", response, 401, lambda b: b["code"] == "not_authenticated")
        report(response.headers.get("www-authenticate") == "Bearer", "401 carries WWW-Authenticate: Bearer")
        expect("Malformed token -> 401", Caller(http, "not-a-token")("GET", "/api/profile/me"), 401)
        tampered = token[:-4] + ("AAAA" if not token.endswith("AAAA") else "BBBB")
        expect("Token with a changed signature -> 401", Caller(http, tampered)("GET", "/api/profile/me"), 401)
        expect("Public anon key used as a user token -> 401",
               Caller(http, settings.supabase_anon_key)("GET", "/api/profile/me"), 401)
        expect("Valid token -> 200", A("GET", "/api/profile/me"), 200)

        section("User A uses every endpoint")
        expect("Profile created at sign-up", A("GET", "/api/profile/me"), 200,
               lambda b: b["id"] == a_id and b["full_name"] == "API Test A" and b["email"] == users["a"]["email"])
        expect("Update profile", A("PUT", "/api/profile/me", json={
            "phone": "+91 90000 00001", "location": "Test City", "current_ctc": 400000, "expected_ctc": 450000,
            "total_experience": 2.5, "notice_period": 30, "professional_summary": "Synthetic test profile."}), 200,
            lambda b: b["expected_ctc"] == 450000 and b["notice_period"] == 30)
        expect("Invalid profile value -> 422", A("PUT", "/api/profile/me", json={"notice_period": -5}), 422)
        expect("Update preferences", A("PUT", "/api/profile/preferences", json={
            "preferred_roles": ["Backend Developer"], "preferred_locations": ["Test City"],
            "preferred_work_mode": ["hybrid"]}), 200, lambda b: b["preferred_work_mode"] == ["hybrid"])
        expect("Read preferences", A("GET", "/api/profile/preferences"), 200,
               lambda b: b["preferred_roles"] == ["Backend Developer"])

        ids = {}
        ids["education"] = id_of(expect("Add education", A("POST", "/api/education", json={
            "degree": "B.E", "institution": "Test University", "graduation_year": 2022, "cgpa": 8.4}), 201), "education")
        ids["experience"] = id_of(expect("Add experience", A("POST", "/api/experience", json={
            "company_name": "Test Corp", "designation": "Developer", "start_date": "2022-07-01",
            "is_current": True}), 201), "experience")
        expect("End date before start date -> 422", A("POST", "/api/experience", json={
            "company_name": "x", "designation": "y", "start_date": "2022-07-01", "end_date": "2021-01-01"}), 422)
        ids["skills"] = id_of(expect("Add skill", A("POST", "/api/skills", json={
            "skill_name": "Python", "proficiency_level": "advanced"}), 201), "skill")
        expect("Duplicate skill (other case) -> 409", A("POST", "/api/skills", json={"skill_name": " python"}), 409)
        expect("Update skill", A("PUT", f"/api/skills/{ids['skills']}", json={"proficiency_level": "expert"}), 200,
               lambda b: b["proficiency_level"] == "expert")
        company = f"Verify Co {run}"
        ids["applications"] = id_of(expect("Add application", A("POST", "/api/applications", json={
            "company_name": company, "job_title": "Backend Developer", "application_platform": "linkedin",
            "application_status": "applied", "application_date": date.today().isoformat()}), 201), "application")
        expect('Status "applied" without a date -> 422', A("POST", "/api/applications", json={
            "company_name": "x", "job_title": "y", "application_status": "applied"}), 422)
        expect("Update application", A("PUT", f"/api/applications/{ids['applications']}",
                                       json={"application_status": "interview"}), 200,
               lambda b: b["application_status"] == "interview")
        expect("Search applications", A("GET", "/api/applications", params={"search": company}), 200,
               lambda b: b["total"] == 1)
        expect("Lists return own records", A("GET", "/api/education"), 200, lambda b: len(b) == 1)

        pdf = make_pdf(["API Test A", users["a"]["email"], "", "Summary",
                        "Synthetic resume used by an automated API check.", "", "Skills", "Python, FastAPI, SQL"])
        resume = expect("Upload resume (PDF)", A("POST", "/api/resume/upload",
                                                 files={"file": ("test-resume.pdf", pdf, "application/pdf")}), 201,
                        lambda b: b["is_active"] and b["download_url"].startswith(settings.supabase_url))
        ids["resume"] = id_of(resume, "resume")
        expect("Upload a non-PDF -> 415", A("POST", "/api/resume/upload",
                                            files={"file": ("notes.txt", b"hello", "text/plain")}), 415)
        expect("List resumes", A("GET", "/api/resume"), 200,
               lambda b: [r["id"] for r in b["items"]] == [ids["resume"]] and b["active_resume_id"] == ids["resume"])
        expect("Parse active resume", A("POST", "/api/resume/parse", json={}), 200,
               lambda b: "Python" in b["skills_found"] and b["contact"]["email"] == users["a"]["email"])

        expect("Autofill: detect fields", A("POST", "/api/autofill/detect", json={"fields": [
            {"field_id": "n", "label": "Full Name"}, {"field_id": "p", "label": "Password", "input_type": "password"}]}),
            200, lambda b: [f["kind"] for f in b["fields"]] == ["profile", "unsupported"])
        expect("Autofill: map fields to my values", A("POST", "/api/autofill/map-fields", json={"fields": [
            {"field_id": "n", "label": "Full Name"}, {"field_id": "c", "label": "Expected CTC (LPA)"}]}), 200,
            lambda b: [m["value"] for m in b["mappings"]] == ["API Test A", "4.5"])
        expect("Voice: normalise a dictated value", A("POST", "/api/voice/normalize", json={
            "transcript": "my notice period is thirty days"}), 200,
            lambda b: b["field"] == "notice_period" and b["value"] == 30)
        expect("AI: rule-based question analysis (no Gemini)", A("POST", "/api/ai/analyze-question", json={
            "question": rule_question("What is your expected CTC?")}), 200,
            lambda b: b["method"] == "rules" and b["can_answer_from_profile"] is True)
        expect("Dashboard statistics", A("GET", "/api/dashboard/stats"), 200,
               lambda b: b["applications"]["total"] == 1 and b["applications"]["by_status"].get("interview") == 1)

        section("User B cannot reach User A's data")
        expect("B: /profile/me is B's own profile", B("GET", "/api/profile/me"), 200,
               lambda b: b["id"] == b_id and b["full_name"] == "API Test B")
        for kind in ("education", "experience", "skills"):
            expect(f"B: list {kind} -> none of A's", B("GET", f"/api/{kind}"), 200, lambda b: b == [])
        expect("B: list applications -> none of A's", B("GET", "/api/applications"), 200, lambda b: b["total"] == 0)
        expect("B: search A's company -> nothing", B("GET", "/api/applications", params={"search": company}), 200,
               lambda b: b["total"] == 0)
        expect("B: list resumes -> none of A's", B("GET", "/api/resume"), 200, lambda b: b["items"] == [])
        expect("B: dashboard -> only B's data", B("GET", "/api/dashboard/stats"), 200,
               lambda b: b["applications"]["total"] == 0)
        for kind, change in RECORD_UPDATES.items():
            expect(f"B: update A's {kind} by id -> 404", B("PUT", f"/api/{kind}/{ids[kind]}", json=change), 404)
            expect(f"B: delete A's {kind} by id -> 404", B("DELETE", f"/api/{kind}/{ids[kind]}"), 404)
        expect("B: delete A's resume by id -> 404", B("DELETE", f"/api/resume/{ids['resume']}"), 404)
        expect("B: parse A's resume by id -> 404", B("POST", "/api/resume/parse", json={"resume_id": ids["resume"]}),
               404)
        expect("B: use A's application in AI analysis -> 404", B("POST", "/api/ai/analyze-question", json={
            "question": rule_question("What is your notice period?"), "application_id": ids["applications"]}), 404)
        expect("B: autofill uses only B's profile", B("POST", "/api/autofill/map-fields", json={"fields": [
            {"field_id": "n", "label": "Full Name"}, {"field_id": "c", "label": "Expected CTC"}]}), 200,
            lambda b: b["mappings"][0]["value"] == "API Test B" and b["mappings"][1]["value"] is None)
        expect("B: create a skill owned by A -> 422 (user_id not accepted)",
               B("POST", "/api/skills", json={"skill_name": "Go", "user_id": a_id}), 422)
        expect("B: set the profile id to A's -> 422 (id not accepted)",
               B("PUT", "/api/profile/me", json={"id": a_id}), 422)
        expect("B: may add the same skill name as A", B("POST", "/api/skills", json={"skill_name": "Python"}), 201)

        section("User A's data is unchanged")
        expect("A: education unchanged", A("GET", "/api/education"), 200,
               lambda b: len(b) == 1 and b[0]["institution"] == "Test University")
        expect("A: experience unchanged", A("GET", "/api/experience"), 200,
               lambda b: len(b) == 1 and b[0]["designation"] == "Developer")
        expect("A: skills unchanged", A("GET", "/api/skills"), 200,
               lambda b: len(b) == 1 and b[0]["proficiency_level"] == "expert")
        expect("A: application unchanged", A("GET", "/api/applications"), 200,
               lambda b: b["total"] == 1 and b["items"][0]["notes"] is None)
        expect("A: resume still there", A("GET", "/api/resume"), 200, lambda b: len(b["items"]) == 1)

        section("User A deletes own records")
        expect("A: delete resume (row and file)", A("DELETE", f"/api/resume/{ids['resume']}"), 204)
        expect("A: resume list is empty", A("GET", "/api/resume"), 200, lambda b: b["items"] == [])
        expect("A: delete skill", A("DELETE", f"/api/skills/{ids['skills']}"), 204)
        expect("A: delete it again -> 404", A("DELETE", f"/api/skills/{ids['skills']}"), 404)
    finally:
        section("Clean-up")
        leftover_files = 0
        bucket = admin.storage.from_("resumes")
        for user in users.values():
            names = [f"{user['id']}/{item['name']}" for item in bucket.list(user["id"])]
            if names:
                bucket.remove(names)
        for user in users.values():
            admin.auth.admin.delete_user(user["id"])
        leftovers = 0
        for user in users.values():
            for table in TABLES:
                column = "id" if table == "profiles" else "user_id"
                leftovers += len(admin.table(table).select("id").eq(column, user["id"]).execute().data)
            leftover_files += len(bucket.list(user["id"]))
        report(leftovers == 0, f"Deleted {len(users)} test user(s); no rows left behind", f"{leftovers} rows left")
        report(leftover_files == 0, "No test files left in Storage", f"{leftover_files} files left")
        http.close()

    print(f"\n{results['passed']} passed, {results['failed']} failed")
    return 1 if results["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
