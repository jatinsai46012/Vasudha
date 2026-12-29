"""Report generation, ownership checks, PDF output and secure downloads."""
from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import db
import reports as reports_module
import weather
from models import utcnow
from store import ObjectId


def _create_record(client):
    response = client.post(
        "/api/agriculture/records",
        json={
            "field_name": "Report Field",
            "soil_type": "Red Sandy Loam",
            "village": "Guntur",
            "district": "Guntur",
            "latitude": 16.31,
            "longitude": 80.44,
            "soil_data": {"ph": 6.9, "moisture": 35},
            "crop_information": {"crop_name": "Chilli", "season": "rabi"},
        },
    )
    assert response.status_code == 201
    return response.get_json()["data"]["record"]["id"]


def test_generate_list_get_and_download_report(client, make_user, app, settings):
    make_user()
    record_id = _create_record(client)

    generated = client.post(
        "/api/reports/generate", json={"report_type": "field_summary", "record_id": record_id}
    )
    assert generated.status_code == 201
    report = generated.get_json()["data"]["report"]
    report_id = report["id"]
    assert report["report_type"] == "field_summary"
    assert report["status"] == "completed"
    assert report["has_file"] is True
    assert report["report_data"]["record"]["field_name"] == "Report Field"
    assert report["report_data"]["analysis"]["available"] is False

    # File is stored safely inside UPLOAD_FOLDER/reports
    with app.app_context():
        doc = db.find_report_any(report_id)
        assert doc is not None
        stored_path = Path(settings.upload_folder) / doc["file_path"]
        assert stored_path.is_file()
        assert stored_path.read_bytes().startswith(b"%PDF-1.4")
        assert str(report_id) in stored_path.name
        assert ".." not in doc["file_path"]

    listing = client.get("/api/reports")
    assert listing.status_code == 200
    items = listing.get_json()["data"]["reports"]
    assert len(items) == 1
    assert items[0]["id"] == report_id
    assert "report_data" not in items[0]
    assert items[0]["analysis"]["available"] is False

    detail = client.get(f"/api/reports/{report_id}")
    assert detail.status_code == 200
    assert detail.get_json()["data"]["report"]["report_data"]["user"]["name"] == "Ravi Kumar"

    download = client.get(f"/api/reports/{report_id}/download")
    assert download.status_code == 200
    assert download.mimetype == "application/pdf"
    assert download.data.startswith(b"%PDF-1.4")
    assert "attachment" in download.headers["Content-Disposition"]
    assert "no-store" in download.headers["Cache-Control"]

    with app.app_context():
        doc = db.find_user_by_email("ravi@example.com")
        activity = db.collection("activity_logs").find_one(
            {"user_id": doc["_id"], "activity_type": "report_generated"}
        )
        assert activity is not None


def test_soil_weather_report_uses_live_weather_or_reports_unavailable(
    client, make_user, monkeypatch
):
    make_user()
    record_id = _create_record(client)

    monkeypatch.setattr(
        weather,
        "fetch_forecast",
        lambda lat, lon, days=3: {
            "current": {"temperature_2m": 41.0, "weather_code": 95},
            "daily": {
                "time": ["2026-12-23"],
                "weather_code": [95],
                "temperature_2m_max": [41.0],
                "precipitation_sum": [60.0],
                "wind_gusts_10m_max": [55.0],
            },
        },
    )
    with_weather = client.post(
        "/api/reports/generate", json={"report_type": "soil_weather", "record_id": record_id}
    )
    assert with_weather.status_code == 201
    data = with_weather.get_json()["data"]["report"]["report_data"]
    assert data["weather"]["available"] is True
    assert data["weather"]["source"] == "Open-Meteo"
    risk_keys = {risk["key"] for risk in data["weather"]["risks"]}
    assert {"storm_now", "rain", "wind", "heat"} <= risk_keys
    assert data["analysis"]["available"] is False  # no fabricated recommendation

    def failing(lat, lon, days=3):
        raise weather.WeatherError("Weather service is unavailable.")

    monkeypatch.setattr(weather, "fetch_forecast", failing)
    without_weather = client.post(
        "/api/reports/generate", json={"report_type": "soil_weather", "record_id": record_id}
    )
    assert without_weather.status_code == 201
    data2 = without_weather.get_json()["data"]["report"]["report_data"]
    assert data2["weather"]["available"] is False
    assert "unavailable" in data2["weather"]["reason"].lower()


def test_account_overview_report(client, make_user):
    make_user()
    _create_record(client)
    client.post(
        "/api/planner/tasks",
        json={"title": "Prepare nursery", "task_date": "2026-05-01"},
    )
    generated = client.post("/api/reports/generate", json={"report_type": "account_overview"})
    assert generated.status_code == 201
    summary = generated.get_json()["data"]["report"]["report_data"]["summary"]
    assert summary["field_records"] == 1
    assert summary["planner_tasks"] == 1


def test_report_analysis_is_shown_in_list_when_ai_configured(client, make_user, monkeypatch):
    import ai_service

    make_user()
    monkeypatch.setattr(ai_service, "ai_configured", lambda settings: True)
    monkeypatch.setattr(
        ai_service,
        "analyze_report",
        lambda settings, report_type, data: {
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "summary": "Soil is good for cotton.",
            "actions": ["Add compost"],
            "watch": ["Low rain"],
        },
    )
    generated = client.post("/api/reports/generate", json={"report_type": "account_overview"})
    assert generated.status_code == 201
    report = generated.get_json()["data"]["report"]
    report_id = report["id"]
    data = report["report_data"]
    assert data["analysis"]["available"] is True
    assert data["analysis"]["summary"] == "Soil is good for cotton."

    listing = client.get("/api/reports")
    assert listing.status_code == 200
    item = next(r for r in listing.get_json()["data"]["reports"] if r["id"] == report_id)
    assert item["analysis"]["available"] is True
    assert item["analysis"]["actions"] == ["Add compost"]
    assert item["analysis"]["watch"] == ["Low rain"]
    assert "report_data" not in item


def test_report_validation_and_access_control(client, new_client, make_user, app, settings):
    make_user()
    record_id = _create_record(client)

    missing_record = client.post("/api/reports/generate", json={"report_type": "field_summary"})
    assert missing_record.status_code == 422

    bad_type = client.post("/api/reports/generate", json={"report_type": "crop_yield_magic"})
    assert bad_type.status_code == 422

    unknown_record = client.post(
        "/api/reports/generate",
        json={"report_type": "field_summary", "record_id": str(ObjectId())},
    )
    assert unknown_record.status_code == 404

    bad_id = client.post(
        "/api/reports/generate", json={"report_type": "field_summary", "record_id": "not-an-id"}
    )
    assert bad_id.status_code == 422

    assert client.get(f"/api/reports/{ObjectId()}/download").status_code == 404

    # Path traversal stored in the database is refused on download
    generated = client.post(
        "/api/reports/generate", json={"report_type": "field_summary", "record_id": record_id}
    )
    report_id = generated.get_json()["data"]["report"]["id"]
    with app.app_context():
        user = db.find_user_by_email("ravi@example.com")
        evil_id = db.collection("reports").insert(
            {
                "user_id": user["_id"],
                "report_type": "field_summary",
                "report_data": {},
                "generated_at": user["created_at"],
                "file_path": "reports/../../outside.txt",
                "status": "completed",
            }
        )
    traversal = client.get(f"/api/reports/{evil_id}/download")
    assert traversal.status_code == 404

    # Another user cannot see or download the report
    other = new_client()
    make_user(
        client_obj=other,
        email="other@example.com",
        phone_number="9876543213",
        full_name="Other Farmer",
    )
    assert other.get("/api/reports").get_json()["data"]["reports"] == []
    assert other.get(f"/api/reports/{report_id}").status_code == 404
    assert other.get(f"/api/reports/{report_id}/download").status_code == 404


def test_email_report_sends_message_to_teamvasudha_inbox(client, make_user, sent_emails, app):
    make_user()
    sent_emails.clear()
    response = client.post(
        "/api/reports/email",
        json={
            "subject": "My field report",
            "message": "Soil is ready for sowing.\nRain is expected tomorrow.",
        },
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is True
    assert body["data"]["sent"] is True
    assert body["data"]["subject"] == "My field report"
    assert "***@" in body["data"]["recipient"]
    assert len(sent_emails) == 1
    payload = sent_emails[0]
    assert payload["to"] == ["jatinsai46012@gmail.com"]
    assert payload["from"] == "TeamVasudha <jatinsai46012@gmail.com>"
    assert payload["headers"]["Reply-To"] == "ravi@example.com"
    assert payload["subject"] == "My field report"
    assert "Soil is ready for sowing." in payload["html"]
    assert "Rain is expected tomorrow." in payload["html"]
    assert "TeamVasudha" in payload["html"]
    assert "ravi@example.com" in payload["html"]

    with app.app_context():
        log = db.collection("notification_logs").find_one({"message_type": "report_email"})
        assert log is not None
        assert log["status"] == "sent"
        assert log["recipient"] == "jatinsai46012@gmail.com"
        assert log["reply_to"] == "ravi@example.com"
        user = db.find_user_by_email("ravi@example.com")
        activity = db.collection("user_activity_logs").find_one(
            {"user_id": user["_id"], "activity_type": "report_email_sent"}
        )
        assert activity is not None

    history = client.get("/api/notifications").get_json()["data"]["notifications"]
    assert any(item["message_type"] == "report_email" for item in history)


def test_email_report_default_subject_and_validation(client, make_user, sent_emails):
    make_user()
    sent_emails.clear()
    response = client.post("/api/reports/email", json={"message": "Weekly field report."})
    assert response.status_code == 200
    assert sent_emails[0]["to"] == ["jatinsai46012@gmail.com"]
    assert sent_emails[0]["subject"] == "VASUDHA report from Ravi Kumar"

    too_short = client.post("/api/reports/email", json={"message": "hi"})
    assert too_short.status_code == 422

    # The recipient is always the TeamVasudha inbox; a supplied recipient is rejected.
    other_inbox = client.post(
        "/api/reports/email",
        json={"message": "Weekly field report.", "emails": ["other@example.com"]},
    )
    assert other_inbox.status_code == 422
    assert len(sent_emails) == 1


def test_email_report_provider_failure_reports_error(client, make_user, sent_emails, monkeypatch, app):
    make_user()
    sent_emails.clear()
    monkeypatch.setattr(
        "email_service._send_smtp",
        lambda *args, **kwargs: (False, "SMTP rejected the message.", None),
    )
    response = client.post("/api/reports/email", json={"message": "Weekly field report."})
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is False
    assert body["data"]["sent"] is False
    assert "could not be sent" in body["message"].lower()
    with app.app_context():
        log = db.collection("notification_logs").find_one({"status": "failed"})
        assert log is not None
        assert log["message_type"] == "report_email"
        assert log["failure_reason"]


def test_report_schedule_set_get_and_clear(client, make_user):
    make_user()
    empty = client.get("/api/reports/schedule")
    assert empty.status_code == 200
    assert empty.get_json()["data"]["schedule"] is None

    saved = client.put("/api/reports/schedule", json={"frequency": "weekly", "day_of_week": 2})
    assert saved.status_code == 200
    schedule = saved.get_json()["data"]["schedule"]
    assert schedule["frequency"] == "weekly"
    assert schedule["day_of_week"] == 2
    assert schedule["is_active"] is True
    assert schedule["next_run_at"] is not None

    daily = client.put("/api/reports/schedule", json={"frequency": "daily"})
    assert daily.status_code == 200
    assert daily.get_json()["data"]["schedule"]["frequency"] == "daily"
    assert daily.get_json()["data"]["schedule"]["day_of_week"] == 0

    fetched = client.get("/api/reports/schedule")
    assert fetched.get_json()["data"]["schedule"]["frequency"] == "daily"

    assert client.put("/api/reports/schedule", json={"frequency": "hourly"}).status_code == 422
    assert (
        client.put("/api/reports/schedule", json={"frequency": "weekly", "day_of_week": 9}).status_code
        == 422
    )
    other_inbox = client.put(
        "/api/reports/schedule", json={"frequency": "daily", "emails": ["other@example.com"]}
    )
    assert other_inbox.status_code == 422

    cleared = client.delete("/api/reports/schedule")
    assert cleared.status_code == 200
    assert cleared.get_json()["data"]["removed"] is True
    assert client.get("/api/reports/schedule").get_json()["data"]["schedule"] is None


def test_report_cycle_sends_due_schedule_and_moves_next_run(
    client, make_user, sent_emails, app
):
    make_user()
    assert client.put("/api/reports/schedule", json={"frequency": "daily"}).status_code == 200
    with app.app_context():
        db.collection("report_schedules").update(
            {}, {"$set": {"next_run_at": utcnow() - timedelta(minutes=1)}}
        )
    sent_emails.clear()
    with app.app_context():
        first = reports_module.run_report_cycle(app)
        second = reports_module.run_report_cycle(app)
    assert first == {"skipped": False, "sent": 1, "failed": 0}
    assert second == {"skipped": False, "sent": 0, "failed": 0}
    assert len(sent_emails) == 1
    payload = sent_emails[0]
    assert payload["to"] == ["ravi@example.com"]
    assert payload["from"] == "TeamVasudha <jatinsai46012@gmail.com>"
    assert "daily report" in payload["subject"].lower()
    assert "Saved fields" in payload["html"]
    with app.app_context():
        schedule = db.collection("report_schedules").find_one({})
        assert schedule["next_run_at"] > utcnow()
        assert schedule["last_sent_at"] is not None
        log = db.collection("notification_logs").find_one({"message_type": "report_scheduled"})
        assert log is not None
        assert log["status"] == "sent"
        assert log["recipient"] == "ravi@example.com"


def test_report_schedule_next_run_is_always_in_the_future():
    from datetime import datetime, timezone

    monday_early = datetime(2026, 12, 28, 0, 30, tzinfo=timezone.utc)  # Monday
    assert reports_module.schedule_next_run(monday_early, "daily") == datetime(
        2026, 12, 28, 1, 0, tzinfo=timezone.utc
    )
    monday_late = datetime(2026, 12, 28, 2, 0, tzinfo=timezone.utc)
    assert reports_module.schedule_next_run(monday_late, "daily") == datetime(
        2026, 12, 29, 1, 0, tzinfo=timezone.utc
    )
    assert reports_module.schedule_next_run(monday_late, "weekly", 0) == datetime(
        2027, 1, 4, 1, 0, tzinfo=timezone.utc
    )
    assert reports_module.schedule_next_run(monday_late, "weekly", 3) == datetime(
        2026, 12, 31, 1, 0, tzinfo=timezone.utc
    )
