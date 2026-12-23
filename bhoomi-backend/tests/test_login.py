"""Login, failed attempts, lockout, logout and session records."""
from __future__ import annotations

from datetime import timedelta

import db
from models import utcnow


def test_successful_login_sets_cookies_and_records_history(client, make_user, app):
    info = make_user(login=False)
    response = client.post(
        "/api/auth/login", json={"email": info["email"], "password": info["password"]}
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is True
    assert body["success"] is True
    assert body["user"]["email"] == info["email"]
    assert "password_hash" not in body["user"]

    cookies = response.headers.getlist("Set-Cookie")
    access_cookie = next(c for c in cookies if c.startswith("bhoomi_access="))
    refresh_cookie = next(c for c in cookies if c.startswith("bhoomi_refresh="))
    assert "HttpOnly" in access_cookie and "SameSite=Lax" in access_cookie
    assert "HttpOnly" in refresh_cookie

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["user"]["name"] == info["full_name"]

    with app.app_context():
        user = db.find_user_by_email(info["email"])
        assert user["last_login_at"] is not None
        assert user["failed_login_attempts"] == 0
        login_log = db.collection("login_logs").find_one(
            {"user_id": user["_id"], "login_status": "success"}
        )
        assert login_log is not None
        assert login_log["logout_time"] is None
        assert login_log["session_id"] is not None
        assert login_log["ip_address"]
        assert login_log["device_information"]["browser"] == "Unknown" or login_log["device_information"]
        activity = db.collection("activity_logs").find_one(
            {"user_id": user["_id"], "activity_type": "login"}
        )
        assert activity is not None
        # Never store passwords or tokens in logs
        for log in list(db.collection("login_logs").find({})) + list(db.collection("activity_logs").find({})):
            serialized = str(log)
            assert info["password"] not in serialized
            assert "bhoomi_access" not in serialized


def test_failed_login_is_generic_and_counted(client, make_user, app):
    info = make_user(login=False)
    wrong = client.post("/api/auth/login", json={"email": info["email"], "password": "WrongPass999!"})
    assert wrong.status_code == 401
    wrong_message = wrong.get_json()["message"]

    unknown = client.post("/api/auth/login", json={"email": "ghost@example.com", "password": "WrongPass999!"})
    assert unknown.status_code == 401
    assert unknown.get_json()["message"] == wrong_message  # no account enumeration

    with app.app_context():
        user = db.find_user_by_email(info["email"])
        assert user["failed_login_attempts"] == 1
        failed_log = db.collection("login_logs").find_one(
            {"user_id": user["_id"], "login_status": "failed"}
        )
        assert failed_log["failure_reason"] == "invalid_credentials"


def test_account_lockout_after_repeated_failures(client, make_user, app, settings):
    info = make_user(login=False)
    for _ in range(settings.login_max_attempts):
        response = client.post(
            "/api/auth/login", json={"email": info["email"], "password": "WrongPass999!"}
        )
        assert response.status_code == 401

    locked = client.post(
        "/api/auth/login", json={"email": info["email"], "password": info["password"]}
    )
    assert locked.status_code == 429
    assert "too many failed attempts" in locked.get_json()["message"].lower()

    # Expire the lockout window; the correct password works again.
    with app.app_context():
        user = db.find_user_by_email(info["email"])
        assert user["locked_until"] is not None
        db.collection("users").update_one(
            {"_id": user["_id"]},
            {"$set": {"locked_until": utcnow() - timedelta(minutes=1)}},
        )
    unlocked = client.post(
        "/api/auth/login", json={"email": info["email"], "password": info["password"]}
    )
    assert unlocked.status_code == 200
    with app.app_context():
        user = db.find_user_by_email(info["email"])
        assert user["failed_login_attempts"] == 0
        assert user["locked_until"] is None


def test_unverified_and_inactive_accounts_cannot_sign_in(client, make_user, app, settings):
    unverified = make_user(email="unverified@example.com", phone_number="9876543211", verify=False, login=False)
    blocked = client.post(
        "/api/auth/login", json={"email": unverified["email"], "password": unverified["password"]}
    )
    assert blocked.status_code == 403
    assert "verify" in blocked.get_json()["message"].lower()

    active = make_user(email="inactive@example.com", phone_number="9876543212", login=False)
    with app.app_context():
        doc = db.find_user_by_email(active["email"])
        db.set_user_status(doc["_id"], "suspended", False)
    suspended = client.post(
        "/api/auth/login", json={"email": active["email"], "password": active["password"]}
    )
    assert suspended.status_code == 403
    assert "not active" in suspended.get_json()["message"].lower()


def test_logout_revokes_session_and_sets_logout_time(client, make_user, app):
    info = make_user()
    access_token = info["tokens"]["access_token"]
    assert client.get("/api/auth/me").status_code == 200

    response = client.post("/api/auth/logout", json={})
    assert response.status_code == 200
    assert response.get_json()["ok"] is True
    assert client.get("/api/auth/me").status_code == 401

    # The old access token is also rejected (session revoked).
    bearer = client.get("/api/auth/me", headers={"Authorization": f"Bearer {access_token}"})
    assert bearer.status_code == 401

    with app.app_context():
        doc = db.find_user_by_email(info["email"])
        login_log = db.collection("login_logs").find_one(
            {"user_id": doc["_id"], "login_status": "success"}
        )
        assert login_log["logout_time"] is not None
        session = db.collection("sessions").find_one({"user_id": doc["_id"]})
        assert session["revoked_at"] is not None


def test_logout_all_revokes_every_session(client, new_client, make_user):
    info = make_user()
    second = new_client()
    login = second.post("/api/auth/login", json={"email": info["email"], "password": info["password"]})
    assert login.status_code == 200

    assert second.get("/api/auth/me").status_code == 200
    response = second.post("/api/auth/logout-all", json={})
    assert response.status_code == 200
    assert response.get_json()["data"]["revoked_sessions"] >= 2
    assert second.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
