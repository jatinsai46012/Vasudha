"""Report generation, ownership checks, PDF output and secure downloads."""
from __future__ import annotations

from pathlib import Path

from bson import ObjectId

import db
import weather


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
        evil_id = db.collection("reports").insert_one(
            {
                "user_id": user["_id"],
                "report_type": "field_summary",
                "report_data": {},
                "generated_at": user["created_at"],
                "file_path": "reports/../../outside.txt",
                "status": "completed",
            }
        ).inserted_id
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
