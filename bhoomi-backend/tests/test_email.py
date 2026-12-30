"""SMTP email integration: OTP verification codes, reset codes and alerts."""
from __future__ import annotations

import smtplib
from datetime import timedelta

import db
import email_service
from config import Settings
from models import utcnow
from tests.conftest import extract_code


def test_settings_default_to_gmail_smtp_and_only_two_email_purposes():
    defaults = Settings()
    assert defaults.smtp_host == "smtp.gmail.com"
    assert defaults.smtp_port == 587
    assert defaults.smtp_username == "jatinsai46012@gmail.com"
    assert defaults.smtp_password == ""
    assert defaults.smtp_from_email == "jatinsai46012@gmail.com"
    assert defaults.smtp_from_name == "TeamVasudha"
    assert defaults.email_timeout_seconds == 15.0
    assert defaults.support_email == "jatinsai46012@gmail.com"
    for removed in (
        "send_verification_email",
        "send_password_reset_email",
        "send_account_notification",
        "send_account_exists_email",
        "send_account_creation_blocked_email",
        "send_alert_verify_email",
    ):
        assert not hasattr(email_service, removed), removed
    assert hasattr(email_service, "send_otp_email")
    assert hasattr(email_service, "send_alert_email")


def test_smtp_configuration_requires_password(app):
    settings = app.config["SETTINGS"]
    original = settings.smtp_password
    try:
        settings.smtp_password = ""
        assert email_service.email_configured(settings) is False
        settings.smtp_password = "app_password_test"
        assert email_service.email_configured(settings) is True
    finally:
        settings.smtp_password = original


def test_smtp_sender_header_uses_from_name_and_address(settings):
    assert email_service.sender_header(settings) == "TeamVasudha <jatinsai46012@gmail.com>"


def test_send_smtp_logs_in_with_starttls_and_sets_headers(settings, monkeypatch):
    captured = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            captured.update({"host": host, "port": port, "timeout": timeout})
            self.calls = []

        def ehlo(self):
            self.calls.append("ehlo")

        def has_extn(self, name):
            return name.lower() == "starttls"

        def starttls(self, context=None):
            self.calls.append("starttls")

        def login(self, username, password):
            self.calls.append(("login", username, password))

        def send_message(self, message, from_addr=None, to_addrs=None):
            captured.update(
                {
                    "message": message,
                    "from_addr": from_addr,
                    "to_addrs": to_addrs,
                    "calls": list(self.calls),
                }
            )

        def quit(self):
            self.calls.append("quit")

    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(settings, "smtp_password", "app_password_secret")
    ok, detail, message_id = email_service._send_smtp(
        settings,
        "farmer@example.com",
        "Verify your VASUDHA account",
        "<p>Hello</p>",
        headers={"List-Unsubscribe": "<http://localhost/api/alerts/unsubscribe?token=abc>"},
    )
    assert ok is True
    assert detail == "sent"
    assert message_id and message_id.endswith(">")
    assert captured["host"] == "smtp.test.local"
    assert captured["port"] == 587
    assert captured["timeout"] == settings.email_timeout_seconds
    assert captured["from_addr"] == "jatinsai46012@gmail.com"
    assert captured["to_addrs"] == ["farmer@example.com"]
    assert ("login", "jatinsai46012@gmail.com", "app_password_secret") in captured["calls"]
    assert "starttls" in captured["calls"]
    message = captured["message"]
    assert "TeamVasudha" in str(message["From"])
    assert "jatinsai46012@gmail.com" in str(message["From"])
    assert message["To"] == "farmer@example.com"
    assert message["Subject"] == "Verify your VASUDHA account"
    assert message["List-Unsubscribe"].startswith("<http://localhost/api/alerts/unsubscribe?token=")
    assert message.get_content_type() == "text/html"
    assert "Hello" in message.get_content()
    assert "app_password_secret" not in str(detail)


def test_send_smtp_uses_ssl_on_port_465(settings, monkeypatch):
    captured = {}

    class FakeSMTPSSL:
        def __init__(self, host, port, timeout=None, context=None):
            captured.update({"host": host, "port": port, "ssl": True})

        def ehlo(self):
            pass

        def login(self, username, password):
            pass

        def send_message(self, message, from_addr=None, to_addrs=None):
            captured["sent"] = True

        def quit(self):
            pass

    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", FakeSMTPSSL)
    monkeypatch.setattr(settings, "smtp_port", 465)
    monkeypatch.setattr(settings, "smtp_password", "app_password_secret")
    ok, detail, _message_id = email_service._send_smtp(
        settings, "farmer@example.com", "Subject", "<p>Hi</p>"
    )
    assert ok is True
    assert detail == "sent"
    assert captured == {"host": "smtp.test.local", "port": 465, "ssl": True, "sent": True}


def test_send_smtp_reports_errors_without_leaking_password(settings, monkeypatch):
    class FailingAuthSMTP:
        def __init__(self, host, port, timeout=None):
            pass

        def ehlo(self):
            pass

        def has_extn(self, name):
            return True

        def starttls(self, context=None):
            pass

        def login(self, username, password):
            raise smtplib.SMTPAuthenticationError(535, b"bad credentials")

        def quit(self):
            pass

    monkeypatch.setattr(email_service, "smtplib", email_service.smtplib)
    monkeypatch.setattr(email_service.smtplib, "SMTP", FailingAuthSMTP)
    monkeypatch.setattr(settings, "smtp_password", "very_secret_wrong_password")
    ok, detail, message_id = email_service._send_smtp(
        settings, "farmer@example.com", "Subject", "<p>Hi</p>"
    )
    assert ok is False
    assert message_id is None
    assert "SMTP login failed" in detail
    assert "very_secret_wrong_password" not in detail

    class FailingConnectSMTP:
        def __init__(self, host, port, timeout=None):
            raise OSError("connection refused")

    monkeypatch.setattr(email_service.smtplib, "SMTP", FailingConnectSMTP)
    ok2, detail2, message_id2 = email_service._send_smtp(
        settings, "farmer@example.com", "Subject", "<p>Hi</p>"
    )
    assert ok2 is False and message_id2 is None
    assert "Could not connect to the SMTP server" in detail2
    assert "very_secret_wrong_password" not in detail2


def test_email_not_configured_is_not_reported_as_success(client, register_payload, app, settings):
    # No sent_emails fixture here, so SMTP_PASSWORD is empty in test settings.
    assert settings.smtp_password == ""
    response = client.post("/api/auth/register", json=register_payload)
    assert response.status_code == 201
    assert response.get_json()["data"] == {"pending": True}
    with app.app_context():
        log = db.collection("activity_logs").find_one({"activity_type": "account_created"})
        assert log is not None
        assert log["metadata"]["verification_email_sent"] is False
        result = email_service.send_otp_email("ravi@example.com", "123456")
        assert result.ok is False
        assert "not configured" in result.detail.lower()


def test_email_reports_failure_when_smtp_fails(client, register_payload, monkeypatch, app, sent_emails):
    monkeypatch.setattr(
        email_service,
        "_send_smtp",
        lambda *args, **kwargs: (False, "SMTP unavailable.", None),
    )
    response = client.post("/api/auth/register", json=register_payload)
    assert response.status_code == 201
    body = response.get_json()
    assert body["data"] == {"pending": True}
    assert body["ok"] is True
    with app.app_context():
        log = db.collection("activity_logs").find_one({"activity_type": "account_created"})
        assert log is not None
        assert log["metadata"]["verification_email_sent"] is False


def test_registration_otp_email_has_code_and_no_link(client, sent_emails, register_payload):
    response = client.post("/api/auth/register", json=register_payload)
    assert response.status_code == 201
    assert len(sent_emails) == 1
    payload = sent_emails[-1]
    assert payload["from"] == "TeamVasudha <jatinsai46012@gmail.com>"
    assert payload["to"] == ["ravi@example.com"]
    assert payload["subject"] == "Verify your VASUDHA account"
    html = payload["html"]
    code = extract_code(payload)
    assert code.isdigit() and len(code) == 6
    assert "VASUDHA" in html
    assert "Ravi Kumar" in html
    assert "Verify your email address" in html
    assert "10 minutes" in html
    assert "verify-email?token=" not in html
    assert "reset-password" not in html


def test_alert_email_template_has_red_theme_and_unsubscribe(client, sent_emails, make_user, app):
    make_user()
    sent_emails.clear()
    with app.app_context():
        result = email_service.send_alert_email(
            "ravi@example.com",
            "VASUDHA weather alert for Guntur",
            "Heavy rain is likely.",
            village="Guntur",
            language="en",
            unsubscribe_url="http://localhost/api/alerts/unsubscribe?token=abc",
        )
    assert result.ok is True
    payload = sent_emails[-1]
    assert payload["to"] == ["ravi@example.com"]
    assert payload["from"] == "TeamVasudha <jatinsai46012@gmail.com>"
    assert "Guntur" in payload["subject"]
    assert "VASUDHA alert" in payload["html"]
    assert "TeamVasudha" in payload["html"]
    assert "Heavy rain is likely." in payload["html"]
    assert "#b91c1c" in payload["html"]
    assert payload["headers"]["List-Unsubscribe"].startswith(
        "<http://localhost/api/alerts/unsubscribe?token="
    )


def test_forgot_password_sends_reset_code_not_link(client, sent_emails, make_user):
    user = make_user()
    sent_emails.clear()
    unknown = client.post("/api/auth/forgot-password", json={"email": "missing@example.com"})
    assert unknown.status_code == 200
    assert unknown.get_json()["data"] == {"requested": True}
    assert sent_emails == []

    requested = client.post("/api/auth/forgot-password", json={"email": user["email"]})
    assert requested.status_code == 200
    assert requested.get_json()["data"] == {"requested": True}
    assert len(sent_emails) == 1
    reset_email = sent_emails[-1]
    assert reset_email["to"] == [user["email"]]
    assert reset_email["subject"] == "Reset your VASUDHA password"
    assert "choose a new password" in reset_email["html"]
    assert "reset-password?token=" not in reset_email["html"]
    code = extract_code(reset_email)
    assert code.isdigit() and len(code) == 6


def test_password_reset_code_flow_revokes_sessions_and_blocks_reuse(client, sent_emails, make_user, app):
    user = make_user()
    assert client.get("/api/auth/me").status_code == 200

    client.post("/api/auth/forgot-password", json={"email": user["email"]})
    code = extract_code(sent_emails[-1])
    wrong = "000000" if code != "000000" else "111111"

    bad = client.post(
        "/api/auth/reset-password",
        json={
            "email": user["email"],
            "code": wrong,
            "new_password": "NewStrongPass456!",
            "confirm_password": "NewStrongPass456!",
        },
    )
    assert bad.status_code == 400

    weak = client.post(
        "/api/auth/reset-password",
        json={
            "email": user["email"],
            "code": code,
            "new_password": "weak",
            "confirm_password": "weak",
        },
    )
    assert weak.status_code == 422

    mismatch = client.post(
        "/api/auth/reset-password",
        json={
            "email": user["email"],
            "code": code,
            "new_password": "NewStrongPass456!",
            "confirm_password": "OtherPass789!",
        },
    )
    assert mismatch.status_code == 422

    reset = client.post(
        "/api/auth/reset-password",
        json={
            "email": user["email"],
            "code": code,
            "new_password": "NewStrongPass456!",
            "confirm_password": "NewStrongPass456!",
        },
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
        json={
            "email": user["email"],
            "code": code,
            "new_password": "AnotherPass789!",
            "confirm_password": "AnotherPass789!",
        },
    )
    assert reused.status_code == 400

    with app.app_context():
        user_doc = db.find_user_by_email(user["email"])
        assert user_doc["password_hash"].startswith("$argon2id$")
        activity = db.collection("activity_logs").find_one(
            {"user_id": user_doc["_id"], "activity_type": "password_reset"}
        )
        assert activity is not None


def test_expired_password_reset_code_is_rejected(client, sent_emails, make_user, app):
    user = make_user()
    client.post("/api/auth/forgot-password", json={"email": user["email"]})
    code = extract_code(sent_emails[-1])
    with app.app_context():
        doc = db.find_user_by_email(user["email"])
        db.collection("reset_tokens").update_all(
            {"user_id": doc["_id"]},
            {"$set": {"expires_at": utcnow() - timedelta(minutes=1)}},
        )
    expired = client.post(
        "/api/auth/reset-password",
        json={
            "email": user["email"],
            "code": code,
            "new_password": "NewStrongPass456!",
            "confirm_password": "NewStrongPass456!",
        },
    )
    assert expired.status_code == 400
    assert "expired" in expired.get_json()["error"].lower()
