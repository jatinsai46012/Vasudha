"""Registration, email OTP verification, duplicate accounts and input validation."""
from __future__ import annotations

from datetime import timedelta

import db
from models import utcnow
from tests.conftest import extract_code


def test_register_success_saves_hashed_password_and_sends_otp(
    client, sent_emails, app, register_payload
):
    response = client.post("/api/auth/register", json=register_payload)
    assert response.status_code == 201
    body = response.get_json()
    assert body["success"] is True
    assert body["ok"] is True
    # The response is intentionally identical whether the email is new or not.
    assert body["data"] == {"pending": True}
    assert "verification" in body["message"].lower() or "6-digit" in body["message"]
    assert "ravi@example.com" not in response.get_data(as_text=True)

    code = extract_code(sent_emails[-1])
    assert code not in response.get_data(as_text=True)

    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        assert user is not None
        assert user["password_hash"].startswith("$argon2id$")
        assert "StrongPass123!" not in user["password_hash"]
        assert user["is_email_verified"] is False
        assert user["email_verified_at"] is None
        assert user["created_at"] is not None
        assert user["role"] == "user"
        assert user["account_status"] == "active"

        code_doc = db.collection("email_codes").find_one({"user_id": user["_id"]})
        assert code_doc is not None
        assert code_doc["code_hash"] != code
        assert code not in code_doc.values()
        assert code_doc["attempts"] == 0
        assert code_doc["expires_at"] > utcnow()
        assert db.collection("email_tokens").count({"user_id": user["_id"]}) == 0

        activity = db.collection("activity_logs").find_one(
            {"user_id": user["_id"], "activity_type": "account_created"}
        )
        assert activity is not None
        assert activity["metadata"]["verification_email_sent"] is True

    assert len(sent_emails) == 1
    email = sent_emails[0]
    assert email["to"] == ["ravi@example.com"]
    assert email["subject"] == "Verify your VASUDHA account"
    html = email["html"]
    assert "VASUDHA" in html
    assert "Ravi Kumar" in html
    assert "10 minutes" in html
    assert "jatinsai46012@gmail.com" in html
    assert "<svg" in html  # inline logo
    assert "verify-email?token=" not in html


def test_verify_email_code_flow(client, sent_emails, register_payload, app):
    created = client.post("/api/auth/register", json=register_payload)
    assert created.status_code == 201
    email = sent_emails[-1]
    code = extract_code(email)
    assert code.isdigit() and len(code) == 6
    assert code not in created.get_data(as_text=True)

    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        code_doc = db.collection("email_codes").find_one({"user_id": user["_id"]})
        assert code_doc is not None
        assert code_doc["code_hash"] != code
        assert code not in code_doc.values()
        assert code_doc["attempts"] == 0

    wrong = "000000" if code != "000000" else "111111"
    bad = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": wrong})
    assert bad.status_code == 400

    bad_format = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": "12ab"})
    assert bad_format.status_code == 422

    unknown = client.post(
        "/api/auth/verify-email-code", json={"email": "ghost@example.com", "code": "123456"}
    )
    assert unknown.status_code == 400

    ok = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": code})
    assert ok.status_code == 200
    assert ok.get_json()["data"]["verified"] is True

    again = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": code})
    assert again.status_code == 200  # already verified; no extra effect

    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        assert user["is_email_verified"] is True
        assert user["email_verified_at"] is not None
        assert db.collection("email_codes").count({"user_id": user["_id"]}) == 0
        activity = db.collection("activity_logs").find_one(
            {"user_id": user["_id"], "activity_type": "email_verified"}
        )
        assert activity is not None

    signed_in = client.post("/api/auth/login", json={"email": "ravi@example.com", "password": "StrongPass123!"})
    assert signed_in.status_code == 200


def test_verify_email_code_attempt_limit_expiry_and_resend(client, sent_emails, register_payload, app, settings):
    client.post("/api/auth/register", json=register_payload)
    code = extract_code(sent_emails[-1])
    wrong = "000000" if code != "000000" else "111111"

    for _ in range(settings.otp_max_attempts - 1):
        res = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": wrong})
        assert res.status_code == 400
    last = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": wrong})
    assert last.status_code == 429

    # The code is deleted after too many wrong attempts.
    blocked = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": code})
    assert blocked.status_code == 400

    # Resend issues a new code after the cooldown.
    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        db.collection("email_codes").update_all(
            {"user_id": user["_id"]},
            {"$set": {"created_at": utcnow() - timedelta(seconds=settings.resend_cooldown_seconds + 5)}},
        )
    resent = client.post("/api/auth/resend-verification", json={"email": "ravi@example.com"})
    assert resent.status_code == 200
    assert len(sent_emails) == 2
    fresh_code = extract_code(sent_emails[-1])

    # Expired codes are rejected.
    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        db.collection("email_codes").update(
            {"user_id": user["_id"]}, {"$set": {"expires_at": utcnow() - timedelta(seconds=1)}}
        )
    expired = client.post("/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": fresh_code})
    assert expired.status_code == 400
    assert "expired" in expired.get_json()["error"].lower()


def test_login_and_signup_pages_are_separate(client):
    login_page = client.get("/login.html")
    assert login_page.status_code == 200
    assert b'id="tabLogin"' in login_page.data and b'id="tabSignup"' in login_page.data
    assert b'id="fCode"' in login_page.data
    assert b"__BH_AUTH_MODE__='signup'" not in login_page.data

    signup_page = client.get("/signup.html")
    assert signup_page.status_code == 200
    assert b"__BH_AUTH_MODE__ = 'signup'" in signup_page.data
    assert b'id="fCode"' in signup_page.data
    assert client.get("/signup").status_code == 200


def test_duplicate_email_and_phone_get_identical_generic_response(client, sent_emails, register_payload, app):
    first = client.post("/api/auth/register", json=register_payload)
    assert first.status_code == 201
    assert first.get_json()["data"] == {"pending": True}
    assert len(sent_emails) == 1

    duplicate_email = client.post(
        "/api/auth/register",
        json={**register_payload, "phone_number": "9876543211"},
    )
    # Same status and body as a fresh sign-up: no account enumeration.
    assert duplicate_email.status_code == 201
    assert duplicate_email.get_json()["data"] == first.get_json()["data"]
    assert duplicate_email.get_json()["message"] == first.get_json()["message"]
    # No extra email is sent for an existing account.
    assert len(sent_emails) == 1

    duplicate_phone = client.post(
        "/api/auth/register",
        json={**register_payload, "email": "other@example.com"},
    )
    assert duplicate_phone.status_code == 201
    assert duplicate_phone.get_json()["data"] == {"pending": True}
    assert len(sent_emails) == 1

    with app.app_context():
        assert db.collection("users").count({}) == 1
        assert db.find_user_by_email("other@example.com") is None


def test_register_validation_errors(client, register_payload):
    invalid_email = client.post(
        "/api/auth/register", json={**register_payload, "email": "not-an-email"}
    )
    assert invalid_email.status_code == 422
    assert invalid_email.get_json()["errors"]

    for bad_phone in ("12345", "abcdefghij"):
        bad = client.post(
            "/api/auth/register", json={**register_payload, "phone_number": bad_phone}
        )
        assert bad.status_code == 422, bad_phone

    mismatch = client.post(
        "/api/auth/register", json={**register_payload, "confirm_password": "Different123!"}
    )
    assert mismatch.status_code == 422
    assert "match" in mismatch.get_json()["message"].lower()

    for weak in ("short1A", "alllettersonly", "password"):
        weak_resp = client.post(
            "/api/auth/register", json={**register_payload, "password": weak, "confirm_password": weak}
        )
        assert weak_resp.status_code == 422, weak

    too_long_name = client.post(
        "/api/auth/register", json={**register_payload, "full_name": "A" * 130}
    )
    assert too_long_name.status_code == 422

    empty_name = client.post("/api/auth/register", json={**register_payload, "full_name": " "})
    assert empty_name.status_code == 422


def test_mass_assignment_is_rejected(client, sent_emails, register_payload):
    response = client.post(
        "/api/auth/register",
        json={**register_payload, "role": "admin", "is_email_verified": True},
    )
    assert response.status_code == 422
    assert "role" in response.get_json()["errors"] or response.get_json()["errors"]
    assert len(sent_emails) == 0


def test_email_case_is_normalized(client, sent_emails, register_payload, app):
    response = client.post(
        "/api/auth/register", json={**register_payload, "email": "Ravi.Farmer@Example.COM"}
    )
    assert response.status_code == 201
    assert response.get_json()["data"] == {"pending": True}
    with app.app_context():
        user = db.find_user_by_email("ravi.farmer@example.com")
        assert user is not None
        assert user["email"] == "ravi.farmer@example.com"
    duplicate = client.post(
        "/api/auth/register",
        json={**register_payload, "email": "ravi.farmer@example.com", "phone_number": "9876543219"},
    )
    assert duplicate.status_code == 201
    assert duplicate.get_json()["data"] == {"pending": True}
    assert len(sent_emails) == 1
    with app.app_context():
        assert db.collection("users").count({}) == 1


def test_legacy_single_form_creates_unverified_account(client, sent_emails):
    payload = {
        "name": "Ravi Kumar",
        "place": "Guntur",
        "email": "new@example.com",
        "phone": "9876543210",
        "password": "StrongPass123!",
    }
    created = client.post("/api/auth/login", json=payload)
    assert created.status_code == 403
    body = created.get_json()
    assert body["ok"] is False
    assert "check your email" in body["error"].lower()
    assert "account_created" not in body["data"]
    assert body["data"]["requires_verification"] is True
    assert body["data"]["verification_email_sent"] is True
    code = extract_code(sent_emails[-1])

    blocked = client.post(
        "/api/auth/login", json={"email": "new@example.com", "password": "StrongPass123!"}
    )
    assert blocked.status_code == 403

    verified = client.post(
        "/api/auth/verify-email-code", json={"email": "new@example.com", "code": code}
    )
    assert verified.status_code == 200

    signed_in = client.post(
        "/api/auth/login", json={"email": "new@example.com", "password": "StrongPass123!"}
    )
    assert signed_in.status_code == 200
    assert signed_in.get_json()["ok"] is True


def test_legacy_single_form_validation(client, sent_emails):
    bad = client.post(
        "/api/auth/login",
        json={"name": "Ravi", "place": "Guntur", "email": "new@example.com", "phone": "123", "password": "StrongPass123!"},
    )
    assert bad.status_code == 400
    assert "mobile" in bad.get_json()["error"].lower() or "phone" in bad.get_json()["error"].lower()
    assert len(sent_emails) == 0


def test_link_based_verification_and_reset_routes_are_removed(client, sent_emails, register_payload):
    assert client.get("/verify-email?token=abc").status_code == 404
    assert client.get("/reset-password?token=abc").status_code == 404
    assert client.post("/api/auth/verify-email", json={"token": "x" * 40}).status_code == 404
    client.post("/api/auth/register", json=register_payload)
    assert "verify-email?token=" not in sent_emails[-1]["html"]
    assert "reset-password?token=" not in sent_emails[-1]["html"]


def test_resend_verification_cooldown_and_generic_response(client, sent_emails, register_payload, app, settings):
    client.post("/api/auth/register", json=register_payload)
    assert len(sent_emails) == 1

    first_resend = client.post("/api/auth/resend-verification", json={"email": "ravi@example.com"})
    assert first_resend.status_code == 200
    assert first_resend.get_json()["data"] == {"requested": True}
    assert len(sent_emails) == 1  # cooldown blocks a second email

    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        db.collection("email_codes").update_all(
            {"user_id": user["_id"]},
            {"$set": {"created_at": utcnow() - timedelta(seconds=settings.resend_cooldown_seconds + 5)}},
        )
    second_resend = client.post("/api/auth/resend-verification", json={"email": "ravi@example.com"})
    assert second_resend.status_code == 200
    assert len(sent_emails) == 2

    unknown = client.post("/api/auth/resend-verification", json={"email": "nobody@example.com"})
    assert unknown.status_code == 200
    assert unknown.get_json()["data"] == {"requested": True}
    assert len(sent_emails) == 2


def test_legacy_signup_fields_do_not_enumerate_accounts(client, sent_emails, register_payload, app):
    # A verified account exists.
    client.post("/api/auth/register", json=register_payload)
    code = extract_code(sent_emails[-1])
    assert client.post(
        "/api/auth/verify-email-code", json={"email": "ravi@example.com", "code": code}
    ).status_code == 200
    sent_emails.clear()

    signup_fields = {
        "name": "Someone Else",
        "place": "Guntur",
        "email": "ravi@example.com",
        "phone": "9876543210",
        "password": "WrongPass999!",
    }
    # Legacy form with a known email + wrong password must not return 401; it
    # returns the same generic verification response and sends no extra email.
    legacy_wrong = client.post("/api/auth/login", json=signup_fields)
    assert legacy_wrong.status_code == 403
    assert legacy_wrong.get_json()["data"]["requires_verification"] is True
    assert len(sent_emails) == 0

    fresh = client.post(
        "/api/auth/login",
        json={
            "name": "New Farmer",
            "place": "Guntur",
            "email": "fresh@example.com",
            "phone": "9876543215",
            "password": "StrongPass123!",
        },
    )
    assert fresh.status_code == 403
    assert fresh.get_json()["error"].lower().startswith("check your email")
    assert fresh.get_json()["data"]["requires_verification"] is True
    assert len(sent_emails) == 1
    assert sent_emails[-1]["to"] == ["fresh@example.com"]

    # Plain login (no sign-up fields) stays a generic 401.
    plain_wrong = client.post(
        "/api/auth/login", json={"email": "ravi@example.com", "password": "WrongPass999!"}
    )
    assert plain_wrong.status_code == 401
    assert plain_wrong.get_json()["message"] == "Invalid email or password."

    # Unknown email with sign-up fields creates an unverified account.
    with app.app_context():
        assert db.find_user_by_email("fresh@example.com") is not None
        # One failed attempt from the legacy-form guess and one from the plain login.
        assert db.find_user_by_email("ravi@example.com")["failed_login_attempts"] == 2


def test_legacy_signup_fields_generic_for_locked_and_suspended_accounts(
    client, sent_emails, make_user, app
):
    info = make_user()
    sent_emails.clear()
    with app.app_context():
        user = db.find_user_by_email(info["email"])
        db.collection("users").update(
            {"_id": user["_id"]},
            {"$set": {"locked_until": utcnow() + timedelta(minutes=10)}},
        )
    locked = client.post(
        "/api/auth/login",
        json={
            "name": "Ravi Kumar",
            "place": "Guntur",
            "email": info["email"],
            "phone": "9876543210",
            "password": info["password"],
        },
    )
    assert locked.status_code == 403
    assert locked.get_json()["data"]["requires_verification"] is True
    assert len(sent_emails) == 0

    with app.app_context():
        user = db.find_user_by_email(info["email"])
        db.collection("users").update({"_id": user["_id"]}, {"$set": {"locked_until": None}})
        db.set_user_status(user["_id"], "suspended", False)
    suspended = client.post(
        "/api/auth/login",
        json={
            "name": "Ravi Kumar",
            "place": "Guntur",
            "email": info["email"],
            "phone": "9876543210",
            "password": info["password"],
        },
    )
    assert suspended.status_code == 403
    assert suspended.get_json()["data"]["requires_verification"] is True
    assert len(sent_emails) == 0

    # Without the legacy sign-up fields, the same wrong/locked attempts keep
    # their distinct normal errors only for real account states.
    normal = client.post("/api/auth/login", json={"email": info["email"], "password": info["password"]})
    assert normal.status_code == 403
    assert "not active" in normal.get_json()["message"].lower()
