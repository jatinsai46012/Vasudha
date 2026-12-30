"""Session endpoints, token rotation, profile management, admin access and frontend protection."""
from __future__ import annotations

import db
from models import user_document
from security import hash_password


def test_me_requires_authentication(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 401
    assert response.get_json()["ok"] is False


def test_frontend_pages_protect_the_app(client, make_user):
    anonymous_root = client.get("/")
    assert anonymous_root.status_code == 200
    assert b"Read the ground and the sky" in anonymous_root.data
    assert b'id="pre"' in anonymous_root.data
    assert b'id="pgApp"' not in anonymous_root.data
    assert b'assets/css/landing/story.css' in anonymous_root.data
    assert b"data:font/ttf;base64," not in anonymous_root.data

    login_page = client.get("/login.html")
    assert login_page.status_code == 200
    assert b"authForm" in login_page.data
    assert b'id="pgApp"' not in login_page.data
    assert b"__BH_AUTH_MODE__" not in login_page.data

    signup_page = client.get("/signup.html")
    assert signup_page.status_code == 200
    assert b"authForm" in signup_page.data
    assert b"__BH_AUTH_MODE__ = 'signup'" in signup_page.data

    # The old single-page download/embedded routes are gone.
    for gone in ("/download", "/download.html", "/bhoomi-project.zip", "/bhoomi-single.html"):
        assert client.get(gone).status_code == 404, gone

    anonymous_app = client.get("/bhoomi.html")
    assert anonymous_app.status_code == 302
    assert "/login.html" in anonymous_app.headers["Location"]

    # Static assets are served normally and path traversal is refused.
    css = client.get("/assets/css/app/base.css")
    assert css.status_code == 200
    assert len(css.data) > 1000
    assert css.mimetype == "text/css"
    font = client.get("/assets/fonts/anek-latin.woff2")
    assert font.status_code == 200
    assert font.data[:4] == b"wOF2"
    assert client.get("/assets/../server.py").status_code == 404
    assert client.get("/assets/%2e%2e/server.py").status_code == 404

    make_user()
    authed_root = client.get("/")
    assert authed_root.status_code == 200
    assert authed_root.data == anonymous_root.data

    authed_app = client.get("/bhoomi.html")
    assert authed_app.status_code == 200
    assert b"bhNav" in authed_app.data
    assert b"assets/js/app/boot.js" in authed_app.data
    assert len(authed_app.data) < 400_000  # no Base64-embedded payloads left


def test_refresh_token_rotation_and_reuse_detection(client, new_client, make_user):
    info = make_user()
    old_access = info["tokens"]["access_token"]
    old_refresh = client.get_cookie("bhoomi_refresh").value

    rotated = client.post("/api/auth/refresh")
    assert rotated.status_code == 200
    body = rotated.get_json()
    assert body["ok"] is True
    new_access = body["data"]["access_token"]
    new_refresh = client.get_cookie("bhoomi_refresh").value
    assert new_refresh != old_refresh
    assert new_access != old_access

    # New token works
    assert client.get("/api/auth/me").status_code == 200

    # Old access token is tied to the revoked session
    old_client = new_client(origin=None)
    old_me = old_client.get("/api/auth/me", headers={"Authorization": f"Bearer {old_access}"})
    assert old_me.status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {new_access}"}).status_code == 200

    # Reusing the old refresh token fails and revokes the token family
    replay_client = new_client()
    replay_client.set_cookie("bhoomi_refresh", old_refresh)
    replay = replay_client.post("/api/auth/refresh")
    assert replay.status_code == 401
    assert client.get("/api/auth/me").status_code == 401


def test_sessions_listing_and_revocation(client, new_client, make_user):
    info = make_user()
    second = new_client()
    assert second.post("/api/auth/login", json={"email": info["email"], "password": info["password"]}).status_code == 200

    listing = client.get("/api/auth/sessions")
    assert listing.status_code == 200
    sessions = listing.get_json()["data"]["sessions"]
    assert len(sessions) == 2
    assert sum(1 for s in sessions if s["current"]) == 1
    assert all("token_hash" not in s and "token_jti" not in s for s in sessions)

    other = next(s for s in sessions if not s["current"])
    revoked = client.delete(f"/api/auth/sessions/{other['id']}")
    assert revoked.status_code == 200
    assert second.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me").status_code == 200

    bad_id = client.delete("/api/auth/sessions/not-an-object-id")
    assert bad_id.status_code == 400


def test_profile_update_and_forbidden_fields(client, make_user, app):
    info = make_user()
    updated = client.put(
        "/api/user/profile",
        json={
            "full_name": "Ravi K Farmer",
            "village": "Tenali",
            "district": "Guntur",
            "preferred_language": "te",
        },
    )
    assert updated.status_code == 200
    user = updated.get_json()["data"]["user"]
    assert user["full_name"] == "Ravi K Farmer"
    assert user["village"] == "Tenali"
    assert user["preferred_language"] == "te"

    # Users cannot change role or verification flags (mass assignment blocked)
    for body in (
        {"role": "admin"},
        {"is_email_verified": True},
        {"account_status": "active"},
        {"email": "new@example.com"},
    ):
        forbidden = client.put("/api/user/profile", json=body)
        assert forbidden.status_code == 422, body

    # Phone change requires re-verification
    phone_change = client.put("/api/user/profile", json={"phone_number": "9876543299"})
    assert phone_change.status_code == 200
    assert phone_change.get_json()["data"]["user"]["phone_number"] == "+919876543299"
    assert phone_change.get_json()["data"]["user"]["is_phone_verified"] is False

    with app.app_context():
        doc = db.find_user_by_email(info["email"])
        assert doc["role"] == "user"
        activity = db.collection("activity_logs").find_one(
            {"user_id": doc["_id"], "activity_type": "profile_updated"}
        )
        assert activity is not None


def test_change_password_requires_current_and_revokes_sessions(client, make_user):
    info = make_user()
    wrong = client.post(
        "/api/user/change-password",
        json={
            "current_password": "WrongPass123!",
            "new_password": "NewStrongPass456!",
            "confirm_password": "NewStrongPass456!",
        },
    )
    assert wrong.status_code == 400

    weak = client.post(
        "/api/user/change-password",
        json={
            "current_password": info["password"],
            "new_password": "weak",
            "confirm_password": "weak",
        },
    )
    assert weak.status_code == 422

    changed = client.post(
        "/api/user/change-password",
        json={
            "current_password": info["password"],
            "new_password": "NewStrongPass456!",
            "confirm_password": "NewStrongPass456!",
        },
    )
    assert changed.status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    old_login = client.post("/api/auth/login", json={"email": info["email"], "password": info["password"]})
    assert old_login.status_code == 401
    new_login = client.post(
        "/api/auth/login", json={"email": info["email"], "password": "NewStrongPass456!"}
    )
    assert new_login.status_code == 200


def test_admin_login_and_role_based_access(client, new_client, make_user, app):
    with app.app_context():
        db.create_user(
            user_document(
                full_name="VASUDHA Administrator",
                username="vasudha_admin",
                email="admin@example.com",
                phone_number=None,
                village="Guntur",
                district=None,
                password_hash=hash_password("AdminStrongPass123!"),
                role="admin",
                is_email_verified=True,
            )
        )

    ordinary = make_user()
    ordinary_headers = {"Authorization": f"Bearer {ordinary['tokens']['access_token']}"}

    # Ordinary users are forbidden from admin endpoints
    assert client.get("/api/admin/users", headers=ordinary_headers).status_code == 403
    assert new_client(origin=None).get("/api/admin/users").status_code == 401

    admin_client = new_client()
    admin_login = admin_client.post(
        "/api/admin/login", json={"email": "admin@example.com", "password": "AdminStrongPass123!"}
    )
    assert admin_login.status_code == 200
    admin_data = admin_login.get_json()["data"]
    admin_headers = {"Authorization": f"Bearer {admin_data['access_token']}"}
    assert admin_data["user"]["role"] == "admin"

    users = admin_client.get("/api/admin/users", headers=admin_headers)
    assert users.status_code == 200
    emails = [u["email"] for u in users.get_json()["data"]["users"]]
    assert "ravi@example.com" in emails
    assert all("password_hash" not in u for u in users.get_json()["data"]["users"])

    # Admin tokens are never read from URL query parameters
    query_token = admin_client.get(f"/api/admin/users?token={admin_data['access_token']}")
    assert query_token.status_code == 401

    suspend = admin_client.put(
        f"/api/admin/users/{ordinary['id']}/status",
        json={"account_status": "suspended"},
        headers=admin_headers,
    )
    assert suspend.status_code == 200
    assert suspend.get_json()["data"]["user"]["is_active"] is False

    blocked_login = client.post(
        "/api/auth/login", json={"email": ordinary["email"], "password": ordinary["password"]}
    )
    assert blocked_login.status_code == 403

    for endpoint in (
        "/api/admin/login-history",
        "/api/admin/failed-logins",
        "/api/admin/activity",
        "/api/admin/alert-subscriptions",
        "/api/admin/notifications",
        "/api/admin/search-logs",
        "/api/admin/agriculture-records",
        "/api/admin/reports",
    ):
        response = admin_client.get(endpoint, headers=admin_headers)
        assert response.status_code == 200, endpoint
        assert response.get_json()["success"] is True

    with app.app_context():
        logs = list(
            db.collection("activity_logs").find({"activity_type": "admin_user_status_changed"})
        )
        assert len(logs) == 1
        assert logs[0]["metadata"]["target_user_id"] == ordinary["id"]
