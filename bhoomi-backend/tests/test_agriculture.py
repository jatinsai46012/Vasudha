"""Agricultural records, planner tasks and search logging."""
from __future__ import annotations

import json

import db


def test_planner_tasks_export_as_calendar(client, make_user):
    make_user()
    created = client.post(
        "/api/planner/tasks",
        json={
            "title": "Prepare nursery, paddy",
            "crop_name": "Paddy",
            "task_date": "2026-05-01",
            "notes": "Keep soil wet",
        },
    )
    assert created.status_code == 201
    task_id = created.get_json()["data"]["task"]["id"]
    cancelled = client.post(
        "/api/planner/tasks", json={"title": "Old task", "task_date": "2026-05-02"}
    )
    cancelled_id = cancelled.get_json()["data"]["task"]["id"]
    assert client.put(f"/api/planner/tasks/{cancelled_id}", json={"status": "cancelled"}).status_code == 200

    res = client.get("/api/planner/tasks/export.ics")
    assert res.status_code == 200
    assert res.mimetype == "text/calendar"
    assert "attachment" in res.headers["Content-Disposition"]
    assert res.headers["Cache-Control"] == "no-store"
    text = res.get_data(as_text=True)
    assert text.startswith("BEGIN:VCALENDAR")
    assert text.rstrip().endswith("END:VCALENDAR")
    assert "DTSTART;VALUE=DATE:20260501" in text
    assert f"UID:{task_id}@vasudha" in text
    assert "SUMMARY:Prepare nursery\\, paddy" in text
    assert "DESCRIPTION:Crop: Paddy\\nKeep soil wet\\nStatus: planned" in text
    assert "Old task" not in text


def _record_payload(**overrides):
    payload = {
        "record_name": "North plot 2026",
        "field_name": "North Field",
        "soil_type": "Black Cotton (Regur)",
        "village": "Guntur",
        "district": "Guntur",
        "latitude": 16.31,
        "longitude": 80.44,
        "soil_data": {"ph": 7.4, "nitrogen": 280, "phosphorus": 22, "potassium": 310, "moisture": 38},
        "crop_information": {
            "crop_name": "Cotton",
            "season": "kharif",
            "sowing_date": "2026-06-15",
            "irrigation_source": "borewell",
            "fertilizer_use": "both",
        },
    }
    payload.update(overrides)
    return payload


def test_agricultural_record_crud(client, make_user, app):
    info = make_user()
    created = client.post("/api/agriculture/records", json=_record_payload())
    assert created.status_code == 201
    record = created.get_json()["data"]["record"]
    record_id = record["id"]
    assert record["field_name"] == "North Field"
    assert record["soil_data"]["ph"] == 7.4
    assert record["crop_information"]["crop_name"] == "Cotton"
    assert record["analysis"] is None  # no model configured, nothing invented

    listing = client.get("/api/agriculture/records")
    assert listing.status_code == 200
    assert listing.get_json()["data"]["pagination"]["total"] == 1
    assert listing.get_json()["data"]["records"][0]["id"] == record_id

    detail = client.get(f"/api/agriculture/records/{record_id}")
    assert detail.status_code == 200
    assert detail.get_json()["data"]["record"]["submitted_at"] is not None

    updated = client.put(
        f"/api/agriculture/records/{record_id}",
        json={"soil_data": {"ph": 6.8, "moisture": 42}, "crop_information": {"crop_name": "Chilli"}},
    )
    assert updated.status_code == 200
    assert updated.get_json()["data"]["record"]["soil_data"] == {"ph": 6.8, "moisture": 42.0}
    assert updated.get_json()["data"]["record"]["crop_information"]["crop_name"] == "Chilli"

    with app.app_context():
        doc = db.find_user_by_email(info["email"])
        types = {
            log["activity_type"]
            for log in db.collection("activity_logs").find({"user_id": doc["_id"]})
        }
        assert {"field_created", "soil_data_submitted"} <= types

    deleted = client.delete(f"/api/agriculture/records/{record_id}")
    assert deleted.status_code == 200
    assert client.get(f"/api/agriculture/records/{record_id}").status_code == 404


def test_agricultural_validation(client, make_user):
    make_user()
    bad_ph = client.post("/api/agriculture/records", json=_record_payload(soil_data={"ph": 22}))
    assert bad_ph.status_code == 422

    bad_key = client.post(
        "/api/agriculture/records", json=_record_payload(soil_data={"mercury": 1.2})
    )
    assert bad_key.status_code == 422

    bad_coords = client.post(
        "/api/agriculture/records", json=_record_payload(latitude=120, longitude=80)
    )
    assert bad_coords.status_code == 422

    half_coords = client.post(
        "/api/agriculture/records", json=_record_payload(latitude=16.3, longitude=None)
    )
    assert half_coords.status_code == 422

    bad_season = client.post(
        "/api/agriculture/records",
        json=_record_payload(crop_information={"crop_name": "Rice", "season": "monsoon"}),
    )
    assert bad_season.status_code == 422

    missing_field = client.post(
        "/api/agriculture/records",
        json={k: v for k, v in _record_payload().items() if k != "field_name"},
    )
    assert missing_field.status_code == 422

    extra = client.post("/api/agriculture/records", json=_record_payload(user_id="another"))
    assert extra.status_code == 422


def test_planner_task_crud(client, make_user):
    make_user()
    created = client.post(
        "/api/planner/tasks",
        json={
            "title": "Sow cotton",
            "crop_name": "Cotton",
            "task_date": "2026-06-15",
            "notes": "Use certified seed",
        },
    )
    assert created.status_code == 201
    task_id = created.get_json()["data"]["task"]["id"]

    listing = client.get("/api/planner/tasks?from_date=2026-06-01&to_date=2026-06-30")
    assert listing.status_code == 200
    assert len(listing.get_json()["data"]["tasks"]) == 1

    outside = client.get("/api/planner/tasks?from_date=2027-01-01")
    assert outside.get_json()["data"]["tasks"] == []

    update = client.put(f"/api/planner/tasks/{task_id}", json={"status": "done"})
    assert update.status_code == 200
    assert update.get_json()["data"]["task"]["status"] == "done"

    bad_date = client.post(
        "/api/planner/tasks", json={"title": "Irrigate", "task_date": "15-06-2026"}
    )
    assert bad_date.status_code == 422

    deleted = client.delete(f"/api/planner/tasks/{task_id}")
    assert deleted.status_code == 200
    assert client.get("/api/planner/tasks").get_json()["data"]["tasks"] == []


def test_search_logging_authenticated_and_anonymous(client, new_client, make_user, app):
    info = make_user()
    events = [
        {"type": "search", "sid": "browser-session-1", "ts": "2026-12-23T10:00:00Z", "q": "Guntur", "n": "Guntur", "f": "9", "place": "Guntur", "district": "Guntur"},
        {"type": "select", "sid": "browser-session-1", "ts": "2026-12-23T10:00:05Z", "n": "Tenali", "place": "Tenali", "district": "Guntur"},
        {"type": "unknown", "sid": "browser-session-1", "q": "ignored"},
    ]
    response = client.post("/log", data=json.dumps(events), content_type="text/plain")
    assert response.status_code == 200
    assert response.get_json()["data"]["logged"] == 2

    anonymous = new_client()
    anon_response = anonymous.post(
        "/log",
        data=json.dumps([{"type": "search", "sid": "anon-session", "q": "Vijayawada"}]),
        content_type="text/plain",
    )
    assert anon_response.status_code == 200

    with app.app_context():
        docs = list(db.collection("search_logs").find({}))
        assert len(docs) == 3
        authed = [d for d in docs if d["user_id"] is not None]
        anonymous_docs = [d for d in docs if d["user_id"] is None]
        assert len(authed) == 2 and len(anonymous_docs) == 1
        by_type = {d["event_type"]: d for d in authed}
        assert set(by_type) == {"search", "select"}
        assert str(by_type["search"]["user_id"]) == info["id"]
        assert by_type["search"]["session_id"] == "browser-session-1"
        assert by_type["search"]["search_query"] == "Guntur"
        assert by_type["search"]["location"] == "Guntur"
        assert anonymous_docs[0]["session_id"] == "anon-session"
        assert anonymous_docs[0]["search_query"] == "Vijayawada"
