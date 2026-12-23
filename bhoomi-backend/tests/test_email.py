"""Email templates, Resend integration behaviour, password reset flow."""
from __future__ import annotations

from datetime import timedelta

import db
import email_service
from models import utcnow
from tests.conftest import extract_token


def test_account_notification_email_template(client, sent_emails, make_user, app):
    user = make_user()
    with app.app_context():
        result = email_service.send_account_notification(
            {"full_name": user["full_name"], "normalized_email": user["email"]},
            "Account security notice",
            "Your password was changed.",
            action_url="http://localhost/login.html",
        )
    assert result.ok is True
    payload = sent_emails[-1]
    assert payload["to"] == [user["email"]]
    html = payload["html"]
    assert "Bhoomi" in html
    assert "Ravi Kumar" in html
    assert "Account security notice" in html
    assert "Your password was changed." in html
    assert "http://localhost/login.html" in html
    assert "support@" in html


def test_email_reports_failure_when_resend_fails(client, sent_emails, register_payload, monkeypatch, settings):
    import email_service as service

    monkeypatch.setattr(
        service, "_post_resend", lambda api_key, payload: (False, "Resend returned HTTP 500.", None)
    )
    response = client.post("/api/auth/register", json=register_payload)
    assert response.status_code == 201
    body = response.get_json()
    assert body["data"]["verification_email_sent"] is False
    assert "verification email could not be sent" in body["message"].lower()


def test_email_not_configured_is_not_reported_as_success(app, client, register_payload):
    # No sent_emails fixture: Resend keys are empty in test settings.
    response = client.post("/api/auth/register", json=register_payload)
    assert response.status_code == 201
    body = response.get_json()
    assert body["data"]["verification_email_sent"] is False
    assert "could not be sent" in body["message"].lower()

    with app.app_context():
        result = email_service.send_password_reset_email(
            {"full_name": "Ravi", "normalized_email": "ravi@example.com"}, "token-value"
        )
        assert result.ok is False
        assert "not configured" in result.detail.lower()


def test_forgot_password_generic_and_reset_email(client, sent_emails, make_user):
    user = make_user()
    unknown = client.post("/api/auth/forgot-password", json={"email": "missing@example.com"})
    assert unknown.status_code == 200
    assert unknown.get_json()["data"] == {"requested": True}
    assert len(sent_emails) == 1  # only the verification email so far

    requested = client.post("/api/auth/forgot-password", json={"email": user["email"]})
    assert requested.status_code == 200
    assert requested.get_json()["data"] == {"requested": True}
    assert len(sent_emails) == 2
    reset_email = sent_emails[-1]
    assert reset_email["to"] == [user["email"]]
    assert "Reset your Bhoomi password" == reset_email["subject"]
    assert "reset-password?token=" in reset_email["html"]
    assert "30 minutes" in reset_email["html"]
    assert "Ravi Kumar" in reset_email["html"]


def test_password_reset_flow_revokes_sessions_and_blocks_reuse(client, sent_emails, make_user, app):
    user = make_user()
    assert client.get("/api/auth/me").status_code == 200

    client.post("/api/auth/forgot-password", json={"email": user["email"]})
    token = extract_token(sent_emails[-1])

    weak = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "weak", "confirm_password": "weak"},
    )
    assert weak.status_code == 422

    mismatch = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "NewStrongPass456!", "confirm_password": "OtherPass789!"},
    )
    assert mismatch.status_code == 422

    reset = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "NewStrongPass456!", "confirm_password": "NewStrongPass456!"},
    )
    assert reset.status_code == 200
    assert reset.get_json()["ok"] is True

    # Sessions were revoked
    assert client.get("/api/auth/me").status_code == 401

    old_login = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/auth/login", json={"email": user["email"], "password": "NewStrongPass456!"}
    )
    assert new_login.status_code == 200

    reused = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "AnotherPass789!", "confirm_password": "AnotherPass789!"},
    )
    assert reused.status_code == 400
    assert "invalid or expired" in reused.get_json()["message"].lower()

    with app.app_context():
        user_doc = db.find_user_by_email(user["email"])
        assert user_doc["password_hash"].startswith("$argon2id$")
        activity = db.collection("activity_logs").find_one(
            {"user_id": user_doc["_id"], "activity_type": "password_reset"}
        )
        assert activity is not None


def test_expired_password_reset_token_is_rejected(client, sent_emails, make_user, app):
    user = make_user()
    client.post("/api/auth/forgot-password", json={"email": user["email"]})
    token = extract_token(sent_emails[-1])
    with app.app_context():
        doc = db.find_user_by_email(user["email"])
        db.collection("reset_tokens").update_many(
            {"user_id": doc["_id"]},
            {"$set": {"expires_at": utcnow() - timedelta(minutes=1)}},
        )
    expired = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "NewStrongPass456!", "confirm_password": "NewStrongPass456!"},
    )
    assert expired.status_code == 400
