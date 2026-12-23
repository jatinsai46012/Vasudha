"""Email alert subscriptions, preferences, notification history and scheduler."""
from __future__ import annotations

import pytest

import db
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


def test_subscribe_saves_up_to_three_emails(client, make_user, app):
    make_user()
    response = client.post("/api/alerts/subscribe", json=_subscribe_body())
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is True
    data = body["data"]
    assert data["email_count"] == 3
    assert data["auto_alerts"] is True
    assert data["subscription"]["emails"] == [
        "one@example.com",
        "two@example.com",
        "three@example.com",
    ]
    assert data["subscription"]["is_active"] is True

    with app.app_context():
        subs = list(db.collection("alert_subscriptions").find({}))
        assert len(subs) == 1
        assert subs[0]["emails"] == [
            "one@example.com",
            "two@example.com",
            "three@example.com",
        ]
        assert subs[0]["latitude"] == 16.31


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
    assert duplicate.get_json()["data"]["subscription"]["emails"] == ["one@example.com"]


def test_preferences_get_and_update_upsert(client, make_user):
    make_user()
    default_prefs = client.get("/api/notifications/preferences").get_json()["data"]["preferences"]
    assert default_prefs["has_subscription"] is False
    assert default_prefs["enabled"] is False
    assert default_prefs["emails"] == ["ravi@example.com"]
    assert default_prefs["max_emails"] == 3

    no_village = client.put(
        "/api/notifications/preferences", json={"emails": ["a@example.com", "b@example.com"]}
    )
    # The account village/district fill the missing fields.
    assert no_village.status_code == 200
    prefs = no_village.get_json()["data"]["preferences"]
    assert prefs["has_subscription"] is True
    assert prefs["enabled"] is True
    assert prefs["emails"] == ["a@example.com", "b@example.com"]

    updated = client.put(
        "/api/notifications/preferences",
        json={
            "alert_levels": ["severe", "warning"],
            "preferred_language": "te",
            "village": "Tenali",
            "emails": ["one@example.com", "two@example.com", "three@example.com"],
            "enabled": True,
        },
    )
    assert updated.status_code == 200
    new_prefs = updated.get_json()["data"]["preferences"]
    assert new_prefs["alert_levels"] == ["severe", "warning"]
    assert new_prefs["preferred_language"] == "te"
    assert new_prefs["village"] == "Tenali"
    assert new_prefs["emails"] == [
        "one@example.com",
        "two@example.com",
        "three@example.com",
    ]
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


def test_unsubscribe_and_user_isolation(client, new_client, make_user):
    make_user()
    no_sub = client.post("/api/alerts/unsubscribe", json={})
    assert no_sub.status_code == 404

    assert client.post("/api/alerts/subscribe", json=_subscribe_body()).status_code == 200
    other = new_client()
    make_user(
        client_obj=other,
        email="other@example.com",
        phone_number="9876543211",
        full_name="Other Farmer",
    )
    other_subs = other.get("/api/alerts/subscription").get_json()["data"]
    assert other_subs["subscription"] is None

    unsubscribed = client.post("/api/alerts/unsubscribe", json={})
    assert unsubscribed.status_code == 200
    data = client.get("/api/alerts/subscription").get_json()["data"]
    assert data["subscription"]["is_active"] is False
    assert data["preferences"]["enabled"] is False


def test_alert_cycle_emails_three_addresses_once_per_day(
    client, make_user, sent_emails, monkeypatch, app
):
    make_user()
    assert client.post("/api/alerts/subscribe", json=_subscribe_body()).status_code == 200
    sent_emails.clear()

    monkeypatch.setattr(weather, "fetch_forecast", lambda lat, lon, days=3: _storm_forecast())
    result = notifications.run_alert_cycle(app)
    assert result["skipped"] is False
    assert result["checked"] == 1
    assert result["sent"] == 3
    assert result["failed"] == 0
    assert len(sent_emails) == 3
    recipients = sorted(payload["to"][0] for payload in sent_emails)
    assert recipients == ["one@example.com", "three@example.com", "two@example.com"]
    for payload in sent_emails:
        assert "Guntur" in payload["subject"]
        assert "Bhoomi alert for Guntur" in payload["html"]
        assert "Thunderstorm" in payload["html"]

    second = notifications.run_alert_cycle(app)
    assert second["checked"] == 0
    assert second["sent"] == 0

    history = client.get("/api/notifications")
    assert history.status_code == 200
    items = history.get_json()["data"]["notifications"]
    assert len(items) == 3
    assert all(item["notification_type"] == "email" for item in items)
    assert all(item["status"] == "sent" for item in items)
    assert all(item["message_type"] == "weather_alert" for item in items)
    assert all("***@" in item["recipient"] for item in items)
    assert all(item["recipient"].startswith(("on", "tw", "th")) for item in items)

    # Weather outage: no email sent, no crash, failure counted.
    with app.app_context():
        db.collection("alert_subscriptions").update_many({}, {"$set": {"last_alert_at": None}})
    sent_emails.clear()

    def boom(lat, lon, days=3):
        raise weather.WeatherError("Weather service is unavailable.")

    monkeypatch.setattr(weather, "fetch_forecast", boom)
    failed = notifications.run_alert_cycle(app)
    assert failed["checked"] == 1
    assert failed["sent"] == 0
    assert failed["failed"] == 1
    assert len(sent_emails) == 0

    with app.app_context():
        log = db.collection("notification_logs").find_one({"message_type": "weather_alert"})
        assert log is not None and log["status"] == "sent"


def test_alert_cycle_reports_email_provider_failure(
    client, make_user, sent_emails, monkeypatch, settings, app
):
    make_user()
    assert client.post("/api/alerts/subscribe", json=_subscribe_body()).status_code == 200
    sent_emails.clear()
    monkeypatch.setattr(settings, "resend_api_key", "")
    monkeypatch.setattr(settings, "resend_from_email", "")
    monkeypatch.setattr(weather, "fetch_forecast", lambda lat, lon, days=3: _storm_forecast())

    result = notifications.run_alert_cycle(app)
    assert result["checked"] == 1
    assert result["sent"] == 0
    assert result["failed"] == 3
    assert len(sent_emails) == 0

    with app.app_context():
        sub = db.collection("alert_subscriptions").find_one({})
        assert sub["last_alert_at"] is None
        logs = list(db.collection("notification_logs").find({"message_type": "weather_alert"}))
        assert len(logs) == 3
        assert all(log["status"] == "failed" for log in logs)
        assert all(log["provider"] == "none" for log in logs)
        assert all("not configured" in (log["failure_reason"] or "").lower() for log in logs)
