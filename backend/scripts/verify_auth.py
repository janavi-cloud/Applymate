"""Verify the Phase 4 sign-in flows against the live Supabase project.

Run from the backend folder while the API is running locally
(.venv\\Scripts\\python -m uvicorn app.main:app --port 8000):
    .venv\\Scripts\\python -m scripts.verify_auth [--base-url http://127.0.0.1:8000]

It does what the web app does, without a browser and WITHOUT SENDING EMAIL:
the confirmation and reset links' one-time token hashes come from Supabase's
server-only admin API (generate_link), which returns them instead of mailing
them. One temporary user with an @example.com address, a random password and a
fabricated name is used. No Gemini call is made.

  1. Checks /health and /ready.
  2. Sign-up link: creates the unconfirmed user and its token hash; checks that
     Supabase accepts the app's redirect URL (it does not show whether the URL
     is listed under Redirect URLs, see the INFO line) and the profile made by
     the sign-up trigger; sign-in is refused until the email is confirmed; the
     token hash (type "email", as the app sends it) confirms the email and
     signs in once only.
  3. Backend: GET /api/profile/me and /api/dashboard/stats with that token
     return this user's own data.
  4. Sign-out (this browser only): the refresh token is revoked. The access
     token is still accepted until it expires (Known Issue #12; reported as
     INFO, not a failure).
  5. Sign-in again: same profile. Wrong password and unknown email get the
     same answer.
  6. Reset link: token hash (type "recovery") signs in once; the current
     password is refused as the new one; a new password works and the old one
     stops working; the profile is unchanged.
  7. Password settings: a 7-character password and one without a digit are
     refused (checks the dashboard's password settings).
  8. Always deletes the user (its rows go with it) and confirms that no user,
     row or file is left.

It never prints keys, tokens, token hashes or passwords.
"""

import argparse
import secrets
import sys
import uuid

import httpx
import jwt
from supabase import ClientOptions, create_client
from supabase_auth.errors import AuthError

from app.config import load_settings

TABLES = ["profiles", "education", "experience", "skills", "resumes",
          "job_applications", "application_answers", "user_preferences"]

results = {"passed": 0, "failed": 0}


def report(ok: bool, name: str, detail: str = "") -> bool:
    results["passed" if ok else "failed"] += 1
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  <-- {detail}" if not ok and detail else ""))
    return ok


def info(text: str) -> None:
    print(f"INFO  {text}")


def section(title: str) -> None:
    print(f"\n== {title}")


def error_code(action) -> str | None:
    """Runs an auth call; returns None on success, else Supabase's error code (never the message)."""
    try:
        action()
    except AuthError as exc:
        return getattr(exc, "code", None) or type(exc).__name__
    return None


class Browser:
    """One "browser": a public-key Supabase client with its own session, kept in memory."""

    def __init__(self, url: str, anon_key: str) -> None:
        self.client = create_client(url, anon_key, ClientOptions(auto_refresh_token=False, persist_session=False))

    def __repr__(self) -> str:
        return "Browser(<session hidden>)"

    @property
    def auth(self):
        return self.client.auth


def get(http: httpx.Client, path: str, token: str | None) -> httpx.Response:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return http.get(path, headers=headers)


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
    frontend = (settings.frontend_url or "http://localhost:5173").rstrip("/")
    confirm_url = f"{frontend}/auth/confirm"

    http = httpx.Client(base_url=args.base_url, timeout=60)
    section("API is running")
    try:
        health = http.get("/health")
    except httpx.HTTPError as exc:
        print(f"The API is not reachable at {args.base_url} ({type(exc).__name__}). Start it first.")
        return 2
    report(health.status_code == 200, "GET /health -> 200", f"HTTP {health.status_code}")
    ready = http.get("/ready")
    if not report(ready.status_code == 200, "GET /ready -> 200", f"HTTP {ready.status_code}"):
        return 2

    admin = create_client(settings.supabase_url, settings.supabase_service_role_key,
                          ClientOptions(auto_refresh_token=False, persist_session=False))
    run = uuid.uuid4().hex[:8]
    email = f"applymate-auth-test-{run}@example.com"
    name = f"Auth Test {run}"
    password = "Aa1" + secrets.token_urlsafe(18)
    new_password = "Bb2" + secrets.token_urlsafe(18)
    user_id = None

    try:
        section("Sign-up confirmation link (no email sent)")
        link = admin.auth.admin.generate_link({
            "type": "signup", "email": email, "password": password,
            "options": {"data": {"full_name": name}, "redirect_to": confirm_url},
        })
        user_id = link.user.id
        signup_hash = link.properties.hashed_token
        report(bool(signup_hash), "Supabase created the user and a sign-up token hash")
        report(link.user.email_confirmed_at is None, "The new user is not confirmed yet")
        # Supabase keeps redirect_to only if it accepts the URL; otherwise it puts the Site URL there.
        # It accepts a URL on the Site URL's scheme and host, or a loopback IP address, WITHOUT looking
        # at the Redirect URLs list, so this shows the URL is accepted, not that it is listed.
        report(link.properties.redirect_to == confirm_url,
               f"Supabase accepted the redirect URL {confirm_url} (kept it in the link)",
               "Supabase replaced it with the Site URL: check the Site URL, or add this URL under "
               "Authentication -> URL Configuration -> Redirect URLs")
        info("Accepted is not the same as listed: Supabase also accepts URLs on the Site URL's host and "
             "loopback addresses, so the Redirect URLs list itself is not checked here (dashboard only)")
        rows = admin.table("profiles").select("id,email,full_name").eq("id", user_id).execute().data
        report(len(rows) == 1 and rows[0]["full_name"] == name and rows[0]["email"] == email,
               "Sign-up trigger created the profile with the registered name and email")

        browser = Browser(settings.supabase_url, settings.supabase_anon_key)
        code = error_code(lambda: browser.auth.sign_in_with_password({"email": email, "password": password}))
        report(code == "email_not_confirmed", "Sign-in before confirming -> email_not_confirmed", str(code))

        confirmed = browser.auth.verify_otp({"token_hash": signup_hash, "type": "email"})
        session = confirmed.session
        report(session is not None and confirmed.user.email_confirmed_at is not None,
               'Token hash with type "email" (as the app sends it) confirms the email and signs in')
        code = error_code(lambda: Browser(settings.supabase_url, settings.supabase_anon_key)
                          .auth.verify_otp({"token_hash": signup_hash, "type": "email"}))
        report(code is not None, "The same link cannot be used twice", "second use was accepted")

        claims = jwt.decode(session.access_token, options={"verify_signature": False})
        report(jwt.get_unverified_header(session.access_token).get("alg") in ("ES256", "RS256"),
               "Access token signed with the project's asymmetric key")
        report(claims.get("sub") == user_id and claims.get("role") == "authenticated"
               and claims.get("aud") == "authenticated", "Token is for this user, role and audience authenticated")

        section("Backend with this user's token")
        response = get(http, "/api/profile/me", session.access_token)
        body = response.json() if response.status_code == 200 else {}
        report(response.status_code == 200 and body.get("id") == user_id and body.get("full_name") == name
               and body.get("email") == email, "GET /api/profile/me -> this user's own profile",
               f"HTTP {response.status_code}")
        response = get(http, "/api/dashboard/stats", session.access_token)
        report(response.status_code == 200 and "profile_completion" in response.json(),
               "GET /api/dashboard/stats -> 200 with profile completion", f"HTTP {response.status_code}")

        section("Sign out of this browser only")
        old_access, old_refresh = session.access_token, session.refresh_token
        browser.auth.sign_out({"scope": "local"})
        report(browser.auth.get_session() is None, "The browser no longer has a session")
        code = error_code(lambda: Browser(settings.supabase_url, settings.supabase_anon_key)
                          .auth.refresh_session(old_refresh))
        report(code is not None, "The signed-out session's refresh token is refused", "refresh still worked")
        response = get(http, "/api/profile/me", old_access)
        info(f"Signed-out access token on the API: HTTP {response.status_code} "
             "(200 is expected until it expires: Known Issue #12)")

        section("Sign in again")
        browser = Browser(settings.supabase_url, settings.supabase_anon_key)
        session = browser.auth.sign_in_with_password({"email": email, "password": password}).session
        report(session is not None and session.refresh_token != old_refresh, "Sign-in with the password works")
        response = get(http, "/api/profile/me", session.access_token)
        body = response.json() if response.status_code == 200 else {}
        report(response.status_code == 200 and body.get("id") == user_id and body.get("full_name") == name,
               "Same profile after signing out and in again (nothing lost)", f"HTTP {response.status_code}")

        wrong = error_code(lambda: Browser(settings.supabase_url, settings.supabase_anon_key)
                           .auth.sign_in_with_password({"email": email, "password": new_password}))
        unknown = error_code(lambda: Browser(settings.supabase_url, settings.supabase_anon_key)
                             .auth.sign_in_with_password({"email": f"applymate-nobody-{run}@example.com",
                                                          "password": new_password}))
        report(wrong == unknown == "invalid_credentials",
               "Wrong password and unknown email get the same answer (invalid_credentials)", f"{wrong} / {unknown}")

        section("Password reset link (no email sent)")
        reset = admin.auth.admin.generate_link({"type": "recovery", "email": email,
                                                "options": {"redirect_to": confirm_url}})
        reset_hash = reset.properties.hashed_token
        report(bool(reset_hash), "Supabase created a reset token hash")
        reset_browser = Browser(settings.supabase_url, settings.supabase_anon_key)
        recovered = reset_browser.auth.verify_otp({"token_hash": reset_hash, "type": "recovery"})
        report(recovered.session is not None and recovered.user.id == user_id,
               'Token hash with type "recovery" signs this user in')
        code = error_code(lambda: Browser(settings.supabase_url, settings.supabase_anon_key)
                          .auth.verify_otp({"token_hash": reset_hash, "type": "recovery"}))
        report(code is not None, "The same reset link cannot be used twice", "second use was accepted")
        code = error_code(lambda: reset_browser.auth.update_user({"password": password}))
        report(code == "same_password", "The current password is refused as the new one", str(code))
        code = error_code(lambda: reset_browser.auth.update_user({"password": new_password}))
        report(code is None, "The new password is saved", str(code))
        reset_browser.auth.sign_out({"scope": "local"})

        old = error_code(lambda: Browser(settings.supabase_url, settings.supabase_anon_key)
                         .auth.sign_in_with_password({"email": email, "password": password}))
        report(old == "invalid_credentials", "The old password no longer works", str(old))
        browser = Browser(settings.supabase_url, settings.supabase_anon_key)
        session = browser.auth.sign_in_with_password({"email": email, "password": new_password}).session
        response = get(http, "/api/profile/me", session.access_token)
        body = response.json() if response.status_code == 200 else {}
        report(response.status_code == 200 and body.get("id") == user_id and body.get("full_name") == name,
               "The new password works and the profile is unchanged", f"HTTP {response.status_code}")

        # Last, so a missing dashboard setting cannot affect the checks above.
        section("Password settings (Supabase dashboard)")
        too_short = error_code(lambda: browser.auth.update_user({"password": "Abc1234"}))
        report(too_short == "weak_password", "7-character password refused (minimum 8)",
               str(too_short or "accepted: set Minimum password length to 8 in the dashboard"))
        no_digit = error_code(lambda: browser.auth.update_user({"password": "Abcdefghijk"}))
        report(no_digit == "weak_password", "Password without a digit refused (letters and digits)",
               str(no_digit or "accepted: set Password requirements to letters and digits in the dashboard"))
        browser.auth.sign_out({"scope": "local"})
    except AuthError as exc:
        report(False, "Unexpected Supabase Auth error", f"{type(exc).__name__} {getattr(exc, 'code', '')}")
    finally:
        section("Clean-up")
        if user_id:
            admin.auth.admin.delete_user(user_id)
            leftovers = 0
            for table in TABLES:
                column = "id" if table == "profiles" else "user_id"
                leftovers += len(admin.table(table).select("id").eq(column, user_id).execute().data)
            files = len(admin.storage.from_("resumes").list(user_id))
            gone = error_code(lambda: admin.auth.admin.get_user_by_id(user_id)) is not None
            report(gone, "Test user deleted")
            report(leftovers == 0, "No rows left behind", f"{leftovers} rows left")
            report(files == 0, "No files left behind", f"{files} files left")
        else:
            info("No test user was created")
        http.close()

    print(f"\n{results['passed']} passed, {results['failed']} failed")
    return 1 if results["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
