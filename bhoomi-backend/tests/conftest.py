"""Shared pytest fixtures.

Tests use a separate MongoDB database (bhoomi_db_test) and temporary
upload/log folders. They never touch production data.
"""
from __future__ import annotations

import os
import re
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import unquote

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB = "bhoomi_db_test"
ORIGIN = "http://localhost"


def extract_token(email_payload: Dict[str, Any]) -> str:
    html = email_payload.get("html", "")
    match = re.search(r"token=([A-Za-z0-9_\-%]+)", html)
    assert match, "Token link was not found in the email HTML."
    return unquote(match.group(1))


def extract_code(email_payload: Dict[str, Any]) -> str:
    html = email_payload.get("html", "")
    match = re.search(r'id="bh-code"[^>]*>\s*(\d{6})\s*<', html)
    assert match, "Verification code was not found in the email HTML."
    return match.group(1)


@pytest.fixture(scope="session")
def app():
    import db
    import email_service  # noqa: F401
    from server import create_app
    import weather

    upload_dir = tempfile.mkdtemp(prefix="bhoomi_test_uploads_")
    log_dir = tempfile.mkdtemp(prefix="bhoomi_test_logs_")
    application = create_app(
        {
            "testing": True,
            "flask_env": "testing",
            "secret_key": "unit-test-secret-key-0123456789abcdef0123456789",
            "jwt_secret_key": "unit-test-jwt-key-0123456789abcdef0123456789",
            "mongodb_uri": os.environ.get("TEST_MONGODB_URI", "mongodb://localhost:27017/"),
            "mongodb_database": TEST_DB,
            "frontend_url": ORIGIN,
            "cors_origins": [ORIGIN],
            "resend_api_key": "",
            "resend_from_email": "",
            "admin_email": "",
            "admin_password": "",
            "upload_folder": upload_dir,
            "log_folder": log_dir,
            "enable_scheduler": False,
            "alert_every_hours": 3.0,
            "rate_limit_enabled": True,
            "rate_limit_storage_uri": "memory://",
            "port": 8787,
            "argon2_time_cost": 1,
            "argon2_memory_cost": 8192,
            "argon2_parallelism": 1,
            "max_content_length": 10 * 1024 * 1024,
        }
    )
    with application.app_context():
        if not db.ping_db():
            pytest.skip("MongoDB is not available for tests.")
    yield application
    with application.app_context():
        db.drop_test_database(TEST_DB)
        db.close_db()
    shutil.rmtree(upload_dir, ignore_errors=True)
    shutil.rmtree(log_dir, ignore_errors=True)


@pytest.fixture(autouse=True)
def clean_state(app):
    import db
    import weather
    from extensions import limiter

    with app.app_context():
        db.clear_collections()
    weather.clear_cache()
    limiter.reset()
    yield
    with app.app_context():
        db.clear_collections()
    limiter.reset()


@pytest.fixture
def settings(app):
    return app.config["SETTINGS"]


@pytest.fixture
def client(app):
    c = app.test_client()
    c.environ_base["HTTP_ORIGIN"] = ORIGIN
    c.environ_base["HTTP_USER_AGENT"] = "pytest-browser/1.0 (Windows)"
    return c


@pytest.fixture
def new_client(app):
    def _make(origin: str | None = ORIGIN):
        c = app.test_client()
        if origin:
            c.environ_base["HTTP_ORIGIN"] = origin
        c.environ_base["HTTP_USER_AGENT"] = "pytest-browser/1.0 (Windows)"
        return c

    return _make


@pytest.fixture
def sent_emails(monkeypatch, settings):
    """Capture outgoing Resend payloads instead of calling the real API."""
    import email_service

    captured: List[Dict[str, Any]] = []

    def fake_post(api_key: str, payload: Dict[str, Any]):
        captured.append({"api_key": api_key, **payload})
        return True, "sent", f"email-{len(captured)}"

    monkeypatch.setattr(email_service, "_post_resend", fake_post)
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "resend_from_email", "Bhoomi <no-reply@bhoomi.test>")
    return captured


def _register_payload(**overrides: Any) -> Dict[str, Any]:
    payload = {
        "full_name": "Ravi Kumar",
        "village": "Guntur",
        "district": "Guntur",
        "email": "ravi@example.com",
        "phone_number": "9876543210",
        "password": "StrongPass123!",
        "confirm_password": "StrongPass123!",
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def register_payload():
    return _register_payload()


@pytest.fixture
def make_user(client, sent_emails, register_payload):
    """Register, verify by email token and sign in. Returns user info + tokens."""

    def _make(
        *,
        email: str = "ravi@example.com",
        password: str = "StrongPass123!",
        full_name: str = "Ravi Kumar",
        phone_number: str = "9876543210",
        village: str = "Guntur",
        district: str = "Guntur",
        verify: bool = True,
        login: bool = True,
        client_obj: Any = None,
    ) -> Dict[str, Any]:
        target = client_obj or client
        state = {"email": email, "password": password, "full_name": full_name}
        register_resp = target.post(
            "/api/auth/register",
            json=_register_payload(
                full_name=full_name,
                email=email,
                phone_number=phone_number,
                village=village,
                district=district,
                password=password,
                confirm_password=password,
            ),
        )
        assert register_resp.status_code == 201, register_resp.get_json()
        token = extract_token(sent_emails[-1])
        state["verification_token"] = token
        if verify:
            verify_resp = target.post("/api/auth/verify-email", json={"token": token})
            assert verify_resp.status_code == 200, verify_resp.get_json()
        if login:
            login_resp = target.post("/api/auth/login", json={"email": email, "password": password})
            assert login_resp.status_code == 200, login_resp.get_json()
            data = login_resp.get_json()["data"]
            state["tokens"] = {
                "access_token": data["access_token"],
                "refresh_token": data["refresh_token"],
            }
            state["user"] = data["user"]
            state["id"] = data["user"]["id"]
        return state

    return _make


@pytest.fixture
def bearer_headers():
    def _headers(token: str) -> Dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    return _headers
