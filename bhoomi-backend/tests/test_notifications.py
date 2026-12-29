"""Email alert subscriptions, alert delivery, severe alerts and scheduler."""
from __future__ import annotations

import db
import email_tokens
import notifications
import weather


def _subscribe_body(**overrides):
    body = {
        "emails": ["one@example.com", "two@example.com", "three@example.com"],
        "village": "Guntur",
        "district": "Guntur",
        "alert_levels": ["warning", "watch"],
        "language": "en",
        "lat": 16.31,
        "lon": 80.44,
    }
    body.update(overrides)
    return body


def _storm_forecast():
    return {
        "current": {"temperature_2m": 30.5, "weather_code": 95},
        "daily": {
            "time": ["2026-12-23", "2026-12-24"],
            "weather_code": [95, 3],
            "temperature_2m_max": [33.0, 34.0],
            "precipitation_sum": [60.0, 2.0],
            "wind_gusts_10m_max": [55.0, 20.0],
        },
    }


def _warning_forecast():
    return {
        "current": {"temperature_2m": 30.5, "weather_code": 3},
        "daily": {
            "time": ["2026-12-23", "2026-12-24"],
            "weather_code": [3, 3],
            "temperature_2m_max": [33.0, 34.0],
            "precipitation_sum": [60.0, 2.0],
            "wind_gusts_10m_max": [55.0, 20.0],
        },
    }


def _visit(client, absolute_url):
    return client.get(absolute_url[len("http://localhost") :])


def test_subscribe_saves_up_to_three_emails_without_sending_verification(
    client, make_user, sent_emails, app
):
    make_user()
    sent_emails.clear()
    response = client.post("/api/alerts/subscribe", json=_subscribe_body())
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is True
    assert body["message"] == "Email alerts are on."
    data = body["data"]
    assert data["email_count"] == 3
    assert data["auto_alerts"] is True
    assert "verification_emails_sent" not in data
    sub = data["subscription"]
    assert sub["emails"] == ["one@example.com", "two@example.com", "three@example.com"]
    assert "verified_emails" not in sub
    assert "pending_emails" not in sub
    assert "email_statuses" not in sub
    assert sub["is_active"] is True
    assert sent_emails == []

    with app.app_context():
        subs = list(db.collection("alert_subscriptions").find({}))
        assert len(subs) == 1
        assert subs[0]["emails"] == ["one@example.com", "two@example.com", "three@example.com"]
        assert subs[0]["latitude"] == 16.31
        assert "verified_emails" not in subs[0]

    again = client.post("/api/alerts/subscribe", json=_subscribe_body())
    assert again.status_code == 200
    assert again.get_json()["data"]["subscription"]["emails"] == [
        "one@example.com",
        "two@example.com",
        "three@example.com",
    ]
    assert sent_emails == []


def test_subscribe_rejects_more_than_three_or_invalid_emails(client, make_user):
    make_user()
    too_many = client.post(
        "/api/alerts/subscribe",
        json=_subscribe_body(
            emails=["a@example.com", "b@example.com", "c@example.com", "d@example.com"]
        ),
    )
    assert too_many.status_code == 422
    empty = client.post("/api/alerts/subscribe", json=_subscribe_body(emails=[]))
    assert empty.status_code == 422
    invalid = client.post("/api/alerts/subscribe", json=_subscribe_body(emails=["not-an-email"]))
    assert invalid.status_code == 422
    duplicate = client.post(
        "/api/alerts/subscribe",
        json=_subscribe_body(emails=["one@example.com", "ONE@example.com"]),
    )
    assert duplicate.status_code == 200
    data = duplicate.get_json()["data"]
    assert data["subscription"]["emails"] == ["one@example.com"]


def test_preferences_get_and_update(client, make_user, sent_emails):
    make_user()
    sent_emails.clear()
    default_prefs = client.get("/api/notifications/preferences").get_json()["data"]["preferences"]
    assert default_prefs["has_subscription"] is False
    assert default_prefs["enabled"] is False
    assert default_prefs["emails"] == ["ravi@example.com"]
    assert default_prefs["max_emails"] == 3
    assert "verified_emails" not in default_prefs

    no_village = client.put(
        "/api/notifications/preferences", json={"emails": ["a@example.com", "b@example.com"]}
    )
    assert no_village.status_code == 200
    prefs = no_village.get_json()["data"]["preferences"]
    assert prefs["has_subscription"] is True
    assert prefs["enabled"] is True
    assert prefs["emails"] == ["a@example.com", "b@example.com"]
    assert sent_emails == []

    updated = client.put(
        "/api/notifications/preferences",
        json={
            "alert_levels": ["severe", "warning"],
            "preferred_language": "te",
            "village": "Tenali",
            "emails": ["a@example.com", "b@example.com"],
            "enabled": True,
        },
    )
    assert updated.status_code == 200
    new_prefs = updated.get_json()["data"]["preferences"]
    assert new_prefs["alert_levels"] == ["severe", "warning"]
    assert new_prefs["preferred_language"] == "te"
    assert new_prefs["village"] == "Tenali"
    assert new_prefs["emails"] == ["a@example.com", "b@example.com"]
    assert new_prefs["enabled"] is True

    invalid = client.put("/api/notifications/preferences", json={"latitude": 16.3})
    assert invalid.status_code == 422
    too_many = client.put(
        "/api/notifications/preferences",
        json={"emails": ["a@example.com", "b@example.com", "c@example.com", "d@example.com"]},
    )
    assert too_many.status_code == 422

    turned_off = client.put("/api/notifications/preferences", json={"enabled": False})
    assert turned_off.status_code == 200
    assert turned_off.get_json()["data"]["preferences"]["enabled"] is False


def test_unsubscribe_and_user_isolation(client, new_client, make_user, sent_emails, app):
    make_user()
    sent_emails.clear()
    no_sub = client.post("/api/alerts/unsubscribe", json={})
    assert no_sub.status_code == 404

    assert (
        client.post(
            "/api/alerts/subscribe", json=_subscribe_body(emails=["one@example.com", "two@example.com"])
        ).status_code
        == 200
    )

    other = new_client()
    make_user(
        client_obj=other,
        email="other@example.com",
        phone_number="9876543211",
        full_name="Other Farmer",
    )
    other_subs = other.get("/api/alerts/subscription").get_json()["data"]
    assert other_subs["subscription"] is None

    # Removed verification/resend endpoints are gone.
    assert client.post("/api/alerts/resend-verification", json={}).status_code == 404
    assert client.get("/api/alerts/verify-email?token=not-a-token").status_code == 404

    with app.app_context():
        uid = db.find_user_by_email("ravi@example.com")["_id"]
        other_user_id = db.find_user_by_email("other@example.com")["_id"]
        token = email_tokens.make_alert_unsubscribe_token(uid, "one@example.com")
        second_token = email_tokens.make_alert_unsubscribe_token(uid, "two@example.com")
        cross_token = email_tokens.make_alert_unsubscribe_token(other_user_id, "other@example.com")

    assert (
        client.get("/api/alerts/unsubscribe?token=not-a-token").headers["Location"]
        == "http://localhost/bhoomi.html?alerts=invalid"
    )
    cross = client.get(f"/api/alerts/unsubscribe?token={cross_token}")
    assert cross.headers["Location"] == "http://localhost/bhoomi.html?alerts=invalid"

    res = client.get(f"/api/alerts/unsubscribe?token={token}")
    assert res.status_code == 302
    assert res.headers["Location"] == "http://localhost/bhoomi.html?alerts=unsubscribed"
    sub = client.get("/api/alerts/subscription").get_json()["data"]["subscription"]
    assert sub["emails"] == ["two@example.com"]
    assert sub["is_active"] is True
    assert client.get(f"/api/alerts/unsubscribe?token={token}").headers[
        "Location"
    ].endswith("alerts=invalid")

    # Unsubscribing the last address deactivates the subscription.
    res2 = client.get(f"/api/alerts/unsubscribe?token={second_token}")
    assert res2.headers["Location"] == "http://localhost/bhoomi.html?alerts=unsubscribed"
    sub2 = client.get("/api/alerts/subscription").get_json()["data"]["subscription"]
    assert sub2["emails"] == []
    assert sub2["is_active"] is False

    with app.app_context():
        parsed = email_tokens.parse_alert_unsubscribe_token(token)
        assert parsed is not None


def test_alert_cycle_sends_to_all_saved_emails_and_late_severe(
    client, make_user, sent_emails, monkeypatch, app
):
    make_user()
    sent_emails.clear()
    assert client.post("/api/alerts/subscribe", json=_subscribe_body()).status_code == 200
    assert sent_emails == []

    mode = {"value": "warning"}

    def fake_forecast(lat, lon, days=3):
        return _storm_forecast() if mode["value"] == "severe" else _warning_forecast()

    monkeypatch.setattr(weather, "fetch_forecast", fake_forecast)

    result = notifications.run_alert_cycle(app)
    assert result == {"skipped": False, "checked": 1, "sent": 3, "failed": 0}
    assert len(sent_emails) == 3
    assert sorted(p["to"][0] for p in sent_emails) == [
        "one@example.com",
        "three@example.com",
        "two@example.com",
    ]
    payload = sent_emails[0]
    assert "Guntur" in payload["subject"]
    assert "VASUDHA alert for Guntur" in payload["html"]
    assert "Heavy rain" in payload["html"]
    assert "Strong wind" in payload["html"]
    assert "Thunderstorm" not in payload["html"]
    header = payload["headers"]["List-Unsubscribe"]
    assert header.startswith("<http://localhost/api/alerts/unsubscribe?token=")
    assert header.endswith(">")
    assert header[1:-1] in payload["html"]

    with app.app_context():
        sub = db.collection("alert_subscriptions").find_one({})
        assert sub["last_alert_at"] is not None
        assert sub["last_severe_alert_at"] is None
        logs = list(db.collection("notification_logs").find({"message_type": "weather_alert"}))
        assert len(logs) == 3
        assert all(log["status"] == "sent" for log in logs)
        assert all(log["provider"] == "smtp" for log in logs)

    # Another non-severe warning the same UTC day is not emailed again.
    second = notifications.run_alert_cycle(app)
    assert second["checked"] == 1
    assert second["sent"] == 0
    assert len(sent_emails) == 3

    # A severe warning later the same day is still delivered once to every address.
    mode["value"] = "severe"
    sent_emails.clear()
    third = notifications.run_alert_cycle(app)
    assert third == {"skipped": False, "checked": 1, "sent": 3, "failed": 0}
    assert len(sent_emails) == 3
    assert all("Thunderstorm" in p["html"] for p in sent_emails)

    with app.app_context():
        sub = db.collection("alert_subscriptions").find_one({})
        assert sub["last_severe_alert_at"] is not None
        logs = list(db.collection("notification_logs").find({"message_type": "weather_alert"}))
        assert len(logs) == 6

    fourth = notifications.run_alert_cycle(app)
    assert fourth["checked"] == 0
    assert fourth["sent"] == 0

    history = client.get("/api/notifications")
    assert history.status_code == 200
    items = history.get_json()["data"]["notifications"]
    assert len(items) == 6
    assert all(item["notification_type"] == "email" for item in items)
    assert all(item["status"] == "sent" for item in items)
    assert all(item["message_type"] == "weather_alert" for item in items)
    assert all(item["recipient"].startswith(("on", "tw", "th")) and "***@" in item["recipient"] for item in items)

    # Unsubscribing through the emailed one-click link removes only that address.
    unsubscribe_url = header[1:-1]
    result = _visit(client, unsubscribe_url)
    assert result.status_code == 302
    assert result.headers["Location"] == "http://localhost/bhoomi.html?alerts=unsubscribed"
    sub = client.get("/api/alerts/subscription").get_json()["data"]["subscription"]
    assert sub["emails"] == ["two@example.com", "three@example.com"]
    assert sub["is_active"] is True
    assert _visit(client, unsubscribe_url).headers["Location"].endswith("alerts=invalid")


def test_alert_cycle_survives_weather_outage_and_provider_failure(
    client, make_user, sent_emails, monkeypatch, settings, app
):
    make_user()
    sent_emails.clear()
    assert (
        client.post(
            "/api/alerts/subscribe", json=_subscribe_body(emails=["one@example.com"])
        ).status_code
        == 200
    )

    def boom(lat, lon, days=3):
        raise weather.WeatherError("Weather service is unavailable.")

    monkeypatch.setattr(weather, "fetch_forecast", boom)
    failed = notifications.run_alert_cycle(app)
    assert failed == {"skipped": False, "checked": 1, "sent": 0, "failed": 1}
    assert sent_emails == []
    with app.app_context():
        sub = db.collection("alert_subscriptions").find_one({})
        assert sub["last_alert_at"] is None

    monkeypatch.setattr(weather, "fetch_forecast", lambda lat, lon, days=3: _warning_forecast())
    monkeypatch.setattr(settings, "smtp_password", "")
    result = notifications.run_alert_cycle(app)
    assert result == {"skipped": False, "checked": 1, "sent": 0, "failed": 1}
    assert sent_emails == []
    with app.app_context():
        sub = db.collection("alert_subscriptions").find_one({})
        assert sub["last_alert_at"] is None
        assert sub["last_severe_alert_at"] is None
        logs = list(db.collection("notification_logs").find({"message_type": "weather_alert"}))
        assert len(logs) == 1
        assert logs[0]["status"] == "failed"
        assert logs[0]["provider"] == "none"
        assert "not configured" in (logs[0]["failure_reason"] or "").lower()


def test_send_alert_email_to_three_addresses_logs_notifications(client, make_user, sent_emails, app):
    make_user()
    sent_emails.clear()
    response = client.post(
        "/api/alerts/send",
        json={
            "emails": ["one@example.com", "two@example.com", "three@example.com"],
            "alert_type": "weather",
            "subject": "Heavy rain warning",
            "message": "Heavy rain is likely tonight. Move to a safe place.",
            "village": "Guntur",
        },
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is True
    assert body["data"]["sent"] == 3
    assert body["data"]["failed"] == 0
    assert len(sent_emails) == 3
    assert sorted(payload["to"][0] for payload in sent_emails) == [
        "one@example.com",
        "three@example.com",
        "two@example.com",
    ]
    for payload in sent_emails:
        assert payload["from"] == "TeamVasudha <jatinsai46012@gmail.com>"
        assert payload["subject"] == "Heavy rain warning"
        assert "Heavy rain is likely tonight" in payload["html"]
        assert "TeamVasudha" in payload["html"]
        assert "VASUDHA alert" in payload["html"]

    with app.app_context():
        logs = list(db.collection("notification_logs").find({"alert_type": "weather"}))
        assert len(logs) == 3
        assert all(log["status"] == "sent" for log in logs)
        assert all(log["title"] == "Weather warning" for log in logs)
        assert all(log["message"].startswith("Heavy rain is likely") for log in logs)
        assert all(log["created_at"] is not None for log in logs)

    history = client.get("/api/notifications")
    assert history.status_code == 200
    items = history.get_json()["data"]["notifications"]
    assert len(items) == 3
    assert all(item["title"] == "Weather warning" for item in items)
    assert all(item["subject"] == "Heavy rain warning" for item in items)
    assert all(item["created_at"] for item in items)
    assert all("***@" in item["recipient"] for item in items)


def test_send_alert_validation_and_provider_failure(client, make_user, monkeypatch, sent_emails, app):
    make_user()
    sent_emails.clear()
    assert client.post("/api/alerts/send", json={"emails": ["a@example.com"], "message": "hi"}).status_code == 422
    too_many = client.post(
        "/api/alerts/send",
        json={
            "emails": ["a@example.com", "b@example.com", "c@example.com", "d@example.com"],
            "message": "Heavy rain warning message.",
        },
    )
    assert too_many.status_code == 422
    other = client.post(
        "/api/alerts/send",
        json={
            "emails": ["a@example.com"],
            "alert_type": "other",
            "message": "Market closed tomorrow morning.",
        },
    )
    assert other.status_code == 200
    assert other.get_json()["data"]["sent"] == 1
    assert "Alert message" in sent_emails[-1]["html"]
    assert "Market closed tomorrow" in sent_emails[-1]["html"]

    sent_emails.clear()
    monkeypatch.setattr(
        "email_service._send_smtp",
        lambda *args, **kwargs: (False, "SMTP rejected the message.", None),
    )
    failed = client.post(
        "/api/alerts/send",
        json={"emails": ["a@example.com"], "message": "Heavy rain warning message."},
    )
    assert failed.status_code == 200
    body = failed.get_json()
    assert body["ok"] is False
    assert body["data"]["sent"] == 0
    assert body["data"]["failed"] == 1
    with app.app_context():
        log = db.collection("notification_logs").find_one({"status": "failed"})
        assert log is not None
        assert log["failure_reason"]
