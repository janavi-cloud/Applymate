"""Verify the live Supabase schema, Row Level Security and Storage policies.

Run from the backend folder after the migrations are applied:
    .venv\\Scripts\\python -m scripts.verify_database

What it does:
  1. Creates two temporary, pre-confirmed test users (A and B) with the
     server-only secret key, then signs each in with the public key, exactly
     as the web app will.
  2. As A, writes a row to every table and uploads a small PDF.
  3. As B, tries to read, change, delete and forge A's data and files.
  4. Checks that a visitor who is not signed in can read nothing.
  5. Always deletes both test users (which removes their rows) and their files,
     even if a check fails.

It never prints keys, tokens or passwords.
"""

import secrets
import sys
import uuid
from datetime import datetime, timezone

from postgrest.exceptions import APIError
from supabase import Client, create_client

from app.config import load_settings

TABLES = ["profiles", "education", "experience", "skills", "resumes",
          "job_applications", "application_answers", "user_preferences"]
TINY_PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"

results = {"passed": 0, "failed": 0}


def report(ok: bool, name: str, detail: str = "") -> None:
    results["passed" if ok else "failed"] += 1
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  <-- {detail}" if not ok and detail else ""))


def section(title: str) -> None:
    print(f"\n== {title}")


def expect_api_error(name: str, action, code: str) -> None:
    try:
        action()
        report(False, name, f"succeeded, expected error {code}")
    except APIError as exc:
        report(exc.code == code, name, f"got {exc.code}: {exc.message}")


def expect_rows(name: str, action, count: int) -> None:
    """action returns an unexecuted query; it is executed here."""
    try:
        rows = action().execute().data
        report(len(rows) == count, name, f"got {len(rows)} rows, expected {count}")
    except APIError as exc:
        report(False, name, f"error {exc.code}: {exc.message}")


def expect_storage_failure(name: str, action) -> None:
    try:
        action()
        report(False, name, "succeeded, expected it to be refused")
    except Exception:  # storage3 raises StorageException subclasses
        report(True, name)


def main() -> int:
    settings = load_settings()
    missing = [n for n in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY")
               if n in settings.missing_required()]
    if missing:
        print("Missing in backend/.env: " + ", ".join(missing))
        return 2

    admin = create_client(settings.supabase_url, settings.supabase_service_role_key)
    run = uuid.uuid4().hex[:8]
    users: dict[str, dict] = {}
    uploaded: list[str] = []

    try:
        section("Storage bucket")
        bucket = admin.storage.get_bucket("resumes")
        report(bucket.public is False, 'Bucket "resumes" is private')
        report(bucket.file_size_limit == 5242880, "Bucket limit is 5 MB", str(bucket.file_size_limit))
        report(bucket.allowed_mime_types == ["application/pdf"], "Bucket accepts PDF only",
               str(bucket.allowed_mime_types))

        section("Temporary test users")
        for label in ("a", "b"):
            password = secrets.token_urlsafe(24)
            email = f"applymate-rls-test-{run}-{label}@example.com"
            created = admin.auth.admin.create_user({
                "email": email, "password": password, "email_confirm": True,
                "user_metadata": {"full_name": f"RLS Test {label.upper()}"},
            })
            client = create_client(settings.supabase_url, settings.supabase_anon_key)
            client.auth.sign_in_with_password({"email": email, "password": password})
            users[label] = {"id": created.user.id, "client": client}
        report(True, "Created and signed in test users A and B")
        a_id, b_id = users["a"]["id"], users["b"]["id"]
        a: Client = users["a"]["client"]
        b: Client = users["b"]["client"]

        section("Sign-up trigger")
        profile = a.table("profiles").select("id, email, full_name").execute().data
        report(len(profile) == 1 and profile[0]["full_name"] == "RLS Test A"
               and profile[0]["email"].endswith("-a@example.com"),
               "Profile was created automatically at sign-up")

        section("Not signed in (anon)")
        anon = create_client(settings.supabase_url, settings.supabase_anon_key)
        for table in TABLES:
            expect_api_error(f"anon: read {table} -> refused",
                             lambda t=table: anon.table(t).select("*").execute(), "42501")

        section("User A writes their own data")
        ids = {}
        ids["education"] = a.table("education").insert({
            "user_id": a_id, "degree": "B.E. Computer Science", "institution": "Test University",
            "graduation_year": 2023, "cgpa": 8.4}).execute().data[0]["id"]
        ids["experience"] = a.table("experience").insert({
            "user_id": a_id, "company_name": "Test Corp", "designation": "Software Engineer",
            "employment_type": "full_time", "start_date": "2023-07-01", "is_current": True}).execute().data[0]["id"]
        ids["skills"] = a.table("skills").insert({
            "user_id": a_id, "skill_name": "Python", "proficiency_level": "advanced"}).execute().data[0]["id"]
        ids["user_preferences"] = a.table("user_preferences").insert({
            "user_id": a_id, "preferred_roles": ["Backend Developer"],
            "preferred_work_mode": ["remote", "hybrid"]}).execute().data[0]["id"]
        a_path = f"{a_id}/test-{run}.pdf"
        a.storage.from_("resumes").upload(a_path, TINY_PDF, {"content-type": "application/pdf"})
        uploaded.append(a_path)
        ids["resumes"] = a.table("resumes").insert({
            "user_id": a_id, "file_name": "test.pdf", "storage_path": a_path, "is_active": True}).execute().data[0]["id"]
        ids["job_applications"] = a.table("job_applications").insert({
            "user_id": a_id, "company_name": "Acme", "job_title": "Backend Developer",
            "application_platform": "linkedin"}).execute().data[0]["id"]
        ids["application_answers"] = a.table("application_answers").insert({
            "user_id": a_id, "application_id": ids["job_applications"],
            "question": "Why are you looking for a change?", "generated_answer": "Draft",
            "source_type": "ai"}).execute().data[0]["id"]
        a.table("profiles").update({"expected_ctc": 450000, "notice_period": 30}).eq("id", a_id).execute()
        report(True, "A wrote to all 8 tables and uploaded a PDF")
        for table in TABLES:
            expect_rows(f"A reads own {table}", lambda t=table: a.table(t).select("*"), 1)

        section("User B cannot reach User A's data")
        now = datetime.now(timezone.utc).isoformat()
        expect_rows("B: read A's profile -> nothing",
                    lambda: b.table("profiles").select("*").eq("id", a_id), 0)
        expect_rows("B: update A's profile -> 0 rows",
                    lambda: b.table("profiles").update({"full_name": "hacked"}).eq("id", a_id), 0)
        for table, row_id in ids.items():
            expect_rows(f"B: read A's {table} -> nothing",
                        lambda t=table, i=row_id: b.table(t).select("*").eq("id", i), 0)
            expect_rows(f"B: update A's {table} -> 0 rows",
                        lambda t=table, i=row_id: b.table(t).update({"updated_at": now}).eq("id", i), 0)
            expect_rows(f"B: delete A's {table} -> 0 rows",
                        lambda t=table, i=row_id: b.table(t).delete().eq("id", i), 0)
        expect_api_error("B: create a skill owned by A -> refused",
                         lambda: b.table("skills").insert({"user_id": a_id, "skill_name": "Go"}).execute(), "42501")
        expect_api_error("B: create an application owned by A -> refused",
                         lambda: b.table("job_applications").insert(
                             {"user_id": a_id, "company_name": "x", "job_title": "y"}).execute(), "42501")
        expect_api_error("B: link own answer to A's application -> refused",
                         lambda: b.table("application_answers").insert({
                             "user_id": b_id, "application_id": ids["job_applications"],
                             "question": "q", "source_type": "manual"}).execute(), "23503")
        b_skill = b.table("skills").insert({"user_id": b_id, "skill_name": "Rust"}).execute().data[0]["id"]
        expect_api_error("B: hand own row over to A -> refused",
                         lambda: b.table("skills").update({"user_id": a_id}).eq("id", b_skill).execute(), "42501")

        section("Storage isolation")
        expect_storage_failure("B: download A's resume -> refused",
                               lambda: b.storage.from_("resumes").download(a_path))
        expect_storage_failure("B: upload into A's folder -> refused",
                               lambda: b.storage.from_("resumes").upload(
                                   f"{a_id}/evil-{run}.pdf", TINY_PDF, {"content-type": "application/pdf"}))
        listing = b.storage.from_("resumes").list(a_id)
        report(len(listing) == 0, "B: list A's folder -> empty", f"{len(listing)} entries")
        expect_storage_failure("Bucket rejects a non-PDF file",
                               lambda: a.storage.from_("resumes").upload(
                                   f"{a_id}/notes-{run}.txt", b"hello", {"content-type": "text/plain"}))
        expect_storage_failure("anon: download A's resume -> refused",
                               lambda: anon.storage.from_("resumes").download(a_path))

        section("Data rules")
        expect_api_error('Status "applied" without a date -> refused',
                         lambda: a.table("job_applications").insert({
                             "user_id": a_id, "company_name": "x", "job_title": "y",
                             "application_status": "applied"}).execute(), "23514")
        expect_api_error("Duplicate skill (different case) -> refused",
                         lambda: a.table("skills").insert({"user_id": a_id, "skill_name": " python"}).execute(), "23505")
    finally:
        section("Clean-up")
        if uploaded:
            admin.storage.from_("resumes").remove(uploaded)
        for label, user in users.items():
            admin.auth.admin.delete_user(user["id"])
        leftovers = 0
        for user in users.values():
            for table in TABLES:
                column = "id" if table == "profiles" else "user_id"
                leftovers += len(admin.table(table).select("id").eq(column, user["id"]).execute().data)
        report(leftovers == 0, f"Deleted {len(users)} test user(s); no rows left behind", f"{leftovers} rows left")

    print(f"\n{results['passed']} passed, {results['failed']} failed")
    return 1 if results["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
