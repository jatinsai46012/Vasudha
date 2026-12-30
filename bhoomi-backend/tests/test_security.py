"""Password hashing, tokens, injection attempts, CSRF, IDOR, rate limiting and uploads."""
from __future__ import annotations

import io
import json

import pytest

import db
import security
from security import generate_otp, generate_token, hash_otp, hash_password, hash_token_sha256, verify_password


def test_argon2id_hashing_and_verification(app):
    with app.app_context():
        hashed = hash_password("StrongPass123!")
        assert hashed.startswith("$argon2id$")
        assert "StrongPass123!" not in hashed
        assert hash_password("StrongPass123!") != hashed  # unique salt
        ok, needs_rehash = verify_password("StrongPass123!", hashed)
        assert ok is True and needs_rehash is False
        bad, _ = verify_password("WrongPass123!", hashed)
        assert bad is False
        assert verify_password("StrongPass123!", "not-a-hash") == (False, False)
        assert verify_password("", "") == (False, False)


def test_secure_tokens_and_otp_hashing(app):
    token_a = generate_token(32)
    token_b = generate_token(32)
    assert token_a != token_b
    assert len(token_a) >= 40
    assert hash_token_sha256(token_a) != hash_token_sha256(token_b)
    assert len(hash_token_sha256(token_a)) == 64

    otp = generate_otp(6)
    assert len(otp) == 6 and otp.isdigit()
    with app.app_context():
        hash_a = hash_otp(otp, "+919876543210", "alert")
        hash_b = hash_otp(otp, "+919876543211", "alert")
        assert hash_a != hash_b
        assert otp not in hash_a
        assert security.constant_time_equals(hash_a, hash_otp(otp, "+919876543210", "alert"))


def test_nosql_injection_attempts_are_rejected(client, make_user, app):
    # Login with a "$" operator instead of a string email
    injected_login = client.post(
        "/api/auth/login", json={"email": {"$ne": None}, "password": {"$gt": ""}}
    )
    assert injected_login.status_code in (400, 401)
    assert injected_login.get_json()["success"] is False

    # Registration with operator keys / mass assignment
    injected_register = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ravi Kumar",
            "village": "Guntur",
            "email": "ravi@example.com",
            "phone_number": "9876543210",
            "password": "StrongPass123!",
            "confirm_password": "StrongPass123!",
            "$where": "this.password_hash != ''",
        },
    )
    assert injected_register.status_code == 422

    info = make_user()

    # Profile update with operator key
    injected_profile = client.put("/api/user/profile", json={"full_name": {"$set": "Admin"}})
    assert injected_profile.status_code == 422

    # Agricultural record with a "$" operator inside soil_data
    injected_record = client.post(
        "/api/agriculture/records",
        json={
            "field_name": "North Field",
            "soil_type": "Black Cotton",
            "village": "Guntur",
            "district": "Guntur",
            "soil_data": {"$gt": 5},
        },
    )
    assert injected_record.status_code == 422

    # Search logging drops events that contain operator keys
    events = [
        {"type": "search", "sid": "abc", "q": "Guntur", "$where": "1==1"},
        {"type": "search", "sid": "abc", "q": "Tenali", "place": "Tenali"},
    ]
    logged = client.post("/log", data=json.dumps(events), content_type="text/plain")
    assert logged.status_code == 200
    with app.app_context():
        docs = list(db.collection("search_logs").find({}))
        assert len(docs) == 1
        assert docs[0]["search_query"] == "Tenali"
        assert docs[0]["user_id"] is not None
        assert "where" not in docs[0]["metadata"]


def test_csrf_protection_for_cookie_auth(client, new_client, make_user):
    # Login using an explicit trusted Origin header (as a browser does)
    csrf_client = new_client(origin=None)
    info = make_user(login=False)
    login = csrf_client.post(
        "/api/auth/login",
        json={"email": info["email"], "password": info["password"]},
        headers={"Origin": "http://localhost"},
    )
    assert login.status_code == 200
    assert csrf_client.get("/api/auth/me").status_code == 200

    # Cookie-authenticated POST without CSRF header or trusted Origin -> blocked
    blocked = csrf_client.post("/api/auth/logout", json={})
    assert blocked.status_code == 403
    assert csrf_client.get("/api/auth/me").status_code == 200

    # Cross-site Origin -> blocked
    evil = csrf_client.post("/api/auth/logout", json={}, headers={"Origin": "https://evil.example"})
    assert evil.status_code == 403

    # Double-submit token works
    csrf_cookie = csrf_client.get_cookie("bhoomi_csrf")
    assert csrf_cookie is not None and csrf_cookie.value
    good = csrf_client.post(
        "/api/auth/logout", json={}, headers={"X-CSRF-Token": csrf_cookie.value}
    )
    assert good.status_code == 200
    assert csrf_client.get("/api/auth/me").status_code == 401


def test_unauthorized_access_is_blocked(client):
    for method, path in (
        ("get", "/api/user/profile"),
        ("put", "/api/user/profile"),
        ("get", "/api/auth/sessions"),
        ("get", "/api/agriculture/records"),
        ("get", "/api/planner/tasks"),
        ("get", "/api/notifications"),
        ("get", "/api/notifications/preferences"),
        ("get", "/api/reports"),
        ("post", "/api/reports/email"),
        ("get", "/api/reports/schedule"),
        ("put", "/api/reports/schedule"),
        ("delete", "/api/reports/schedule"),
        ("get", "/api/planner/tasks/export.ics"),
        ("get", "/api/admin/users"),
        ("post", "/api/alerts/subscribe"),
        ("post", "/api/alerts/unsubscribe"),
        ("get", "/api/alerts/subscription"),
    ):
        response = getattr(client, method)(path, json={} if method != "get" else None)
        assert response.status_code == 401, (method, path)


def test_tampered_token_and_unsupported_media(client, make_user):
    info = make_user()
    token = info["tokens"]["access_token"]
    tampered = token[:-3] + ("abc" if not token.endswith("abc") else "xyz")
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tampered}"})
    assert response.status_code == 401

    bad_type = client.post(
        "/api/auth/login",
        data="email=ravi@example.com&password=StrongPass123!",
        content_type="application/x-www-form-urlencoded",
    )
    assert bad_type.status_code == 415


def test_cross_user_access_is_blocked(client, new_client, make_user, app):
    owner = make_user()
    created = client.post(
        "/api/agriculture/records",
        json={
            "field_name": "Owner Field",
            "soil_type": "Red Loamy",
            "village": "Guntur",
            "district": "Guntur",
            "latitude": 16.3,
            "longitude": 80.45,
        },
    )
    assert created.status_code == 201
    record_id = created.get_json()["data"]["record"]["id"]

    report = client.post(
        "/api/reports/generate", json={"report_type": "field_summary", "record_id": record_id}
    )
    assert report.status_code == 201
    report_id = report.get_json()["data"]["report"]["id"]

    intruder = new_client()
    intruder_info = make_user(
        client_obj=intruder,
        email="intruder@example.com",
        phone_number="9876543215",
        full_name="Second Farmer",
    )
    assert intruder_info["id"] != owner["id"]

    assert intruder.get(f"/api/agriculture/records/{record_id}").status_code == 404
    assert intruder.put(f"/api/agriculture/records/{record_id}", json={"field_name": "Hijack"}).status_code == 404
    assert intruder.delete(f"/api/agriculture/records/{record_id}").status_code == 404
    assert intruder.get(f"/api/reports/{report_id}").status_code == 404
    assert intruder.get(f"/api/reports/{report_id}/download").status_code == 404
    other_record_report = intruder.post(
        "/api/reports/generate", json={"report_type": "field_summary", "record_id": record_id}
    )
    assert other_record_report.status_code == 404

    # Owner still has access
    assert client.get(f"/api/agriculture/records/{record_id}").status_code == 200
    assert client.get(f"/api/reports/{report_id}/download").status_code == 200


def test_rate_limiting_on_password_reset_requests(client):
    for _ in range(5):
        response = client.post("/api/auth/forgot-password", json={"email": "someone@example.com"})
        assert response.status_code == 200
    limited = client.post("/api/auth/forgot-password", json={"email": "someone@example.com"})
    assert limited.status_code == 429
    assert limited.get_json()["success"] is False


def test_oversized_and_malformed_requests(client, make_user):
    make_user()
    huge = [{"type": "search", "sid": "abc", "q": "x" * 500} for _ in range(200)]
    payload = json.dumps(huge)
    assert len(payload) > 64 * 1024
    response = client.post("/log", data=payload, content_type="text/plain")
    assert response.status_code == 413

    malformed = client.post("/log", data="{not json", content_type="text/plain")
    assert malformed.status_code == 400

    too_many = [{"type": "search", "sid": "s", "q": "a"} for _ in range(201)]
    many = client.post("/log", data=json.dumps(too_many), content_type="text/plain")
    assert many.status_code == 400

    bad_id = client.get("/api/agriculture/records/not-an-id")
    assert bad_id.status_code == 400


def test_security_headers_and_cache_control(client):
    page = client.get("/login.html")
    assert page.headers["X-Content-Type-Options"] == "nosniff"
    assert page.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert "Content-Security-Policy" in page.headers
    assert "api.open-meteo.com" in page.headers["Content-Security-Policy"]

    api = client.get("/api/auth/me")
    assert api.headers["Cache-Control"] == "no-store"


def test_file_upload_security(client, make_user):
    make_user()
    valid_png = bytes.fromhex(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
        "0000000d49444154789c6360000000020001e221bc330000000049454e44ae426082"
    )

    fake = client.post(
        "/api/user/avatar",
        data={"avatar": (io.BytesIO(b"this is not an image"), "avatar.png")},
        content_type="multipart/form-data",
    )
    assert fake.status_code == 422

    exe = client.post(
        "/api/user/avatar",
        data={"avatar": (io.BytesIO(b"MZ\x90\x00"), "malware.exe")},
        content_type="multipart/form-data",
    )
    assert exe.status_code == 422

    oversized = client.post(
        "/api/user/avatar",
        data={"avatar": (io.BytesIO(valid_png + b"\x00" * (2 * 1024 * 1024 + 10)), "big.png")},
        content_type="multipart/form-data",
    )
    assert oversized.status_code == 422

    traversal = client.post(
        "/api/user/avatar",
        data={"avatar": (io.BytesIO(valid_png), "../../evil.png")},
        content_type="multipart/form-data",
    )
    assert traversal.status_code == 422

    good = client.post(
        "/api/user/avatar",
        data={"avatar": (io.BytesIO(valid_png), "photo.png")},
        content_type="multipart/form-data",
    )
    assert good.status_code == 200
    avatar_path = good.get_json()["data"]["avatar_path"]
    assert avatar_path.startswith("avatars/") and ".." not in avatar_path

    fetched = client.get("/api/user/avatar")
    assert fetched.status_code == 200
    assert fetched.data == valid_png
