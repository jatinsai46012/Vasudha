"""Soil report scanning, soil photo fallback and Kisan Bot chat."""
from __future__ import annotations

import io
from pathlib import Path

import pytest

import ai_service
import db

PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c6360000000020001e221bc330000000049454e44ae426082"
)

REPORT_RESULT = {
    "is_soil_report": True,
    "soil_type": "black cotton (regur)",
    "readings": {
        "ph": 7.4,
        "ec": "0.42 dS/m",
        "organic_carbon": 0.62,
        "nitrogen": "280 kg/ha",
        "phosphorus": 22,
        "potassium": 310,
        "zinc": None,
        "iron": "not printed",
        "moisture": 140,  # above the allowed maximum -> dropped
        "mercury": 4.2,  # unsupported key -> dropped
    },
    "summary": "Fertile black soil with adequate N and K.",
    "confidence": "high",
}

PHOTO_RESULT = {
    "is_soil_photo": True,
    "soil_type": "Red Loamy",
    "colour": "reddish brown",
    "texture": "crumbly with some gravel",
    "moisture_appearance": "slightly moist",
    "organic_matter_appearance": "little residue visible",
    "observations": ["Dark top layer in patches", "Some stones on the surface"],
    "summary": "Looks like red loamy soil. Add compost to improve water holding.",
    "confidence": "medium",
}


def _record_payload(**overrides):
    payload = {
        "record_name": "North plot",
        "field_name": "North Field",
        "soil_type": "Red Loamy",
        "village": "Guntur",
        "district": "Guntur",
        "soil_data": {"ph": 6.5, "moisture": 30},
    }
    payload.update(overrides)
    return payload


def _post_scan(client, kind="report", data=PNG, filename="report.png", field="file"):
    form = {}
    if kind is not None:
        form["kind"] = kind
    if data is not None:
        form[field] = (io.BytesIO(data), filename)
    return client.post("/api/soil/scans", data=form, content_type="multipart/form-data")


def test_scan_requires_auth_and_ai_key(client, make_user, settings, monkeypatch):
    guest = _post_scan(client)
    assert guest.status_code == 401

    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "")
    off = _post_scan(client)
    assert off.status_code == 503
    assert "GOOGLE_API_KEY" in off.get_json()["message"]

    health = client.get("/api/health").get_json()["data"]
    assert health["ai_configured"] is False

    monkeypatch.setattr(settings, "google_api_key", "test-key")
    assert client.get("/api/health").get_json()["data"]["ai_configured"] is True


def test_report_scan_extracts_values_and_saves_record(client, make_user, settings, monkeypatch, app):
    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-flash")
    captured = {}

    def fake_read(settings_obj, image_bytes, mime_type):
        captured["mime"] = mime_type
        captured["bytes"] = image_bytes
        return dict(REPORT_RESULT)

    monkeypatch.setattr(ai_service, "read_soil_report", fake_read)

    resp = _post_scan(client)
    assert resp.status_code == 201, resp.get_json()
    assert captured == {"mime": "image/png", "bytes": PNG}
    scan = resp.get_json()["data"]["scan"]
    assert scan["kind"] == "report"
    assert scan["soil_type"] == "Black Cotton (Regur)"
    assert scan["readings"] == {
        "ph": 7.4,
        "ec": 0.42,
        "organic_carbon": 0.62,
        "nitrogen": 280.0,
        "phosphorus": 22.0,
        "potassium": 310.0,
    }
    assert scan["summary"].startswith("Fertile black soil")
    assert scan["confidence"] == "high"
    assert scan["model"] == "gemini-test-flash"
    assert scan["image_url"] == f"/api/soil/scans/{scan['id']}/image"

    image = client.get(scan["image_url"])
    assert image.status_code == 200
    assert image.data == PNG
    assert image.mimetype == "image/png"
    assert "no-store" in image.headers["Cache-Control"]

    listing = client.get("/api/soil/scans").get_json()["data"]
    assert listing["ai_configured"] is True
    assert len(listing["scans"]) == 1
    assert listing["scans"][0]["id"] == scan["id"]

    updated = client.put(
        f"/api/soil/scans/{scan['id']}",
        json={"readings": {"ph": 7.1, "zinc": 0.8}, "soil_type": "Black Cotton (Regur)"},
    )
    assert updated.status_code == 200
    assert updated.get_json()["data"]["scan"]["readings"] == {"ph": 7.1, "zinc": 0.8}

    bad = client.put(f"/api/soil/scans/{scan['id']}", json={"readings": {"ph": 22}})
    assert bad.status_code == 422
    unknown = client.put(f"/api/soil/scans/{scan['id']}", json={"readings": {"mercury": 1}})
    assert unknown.status_code == 422
    empty = client.put(f"/api/soil/scans/{scan['id']}", json={})
    assert empty.status_code == 422

    # Save as a new field record built from the user's profile.
    applied = client.post(f"/api/soil/scans/{scan['id']}/apply", json={})
    assert applied.status_code == 201, applied.get_json()
    data = applied.get_json()["data"]
    record = data["record"]
    assert record["soil_type"] == "Black Cotton (Regur)"
    assert record["village"] == "Guntur"
    assert record["district"] == "Guntur"
    assert record["soil_data"] == {"ph": 7.1, "zinc": 0.8}
    assert data["scan"]["record_id"] == record["id"]

    # Save into an existing field record: scan values merge with existing soil data.
    created = client.post("/api/agriculture/records", json=_record_payload())
    assert created.status_code == 201
    rid = created.get_json()["data"]["record"]["id"]
    merged = client.post(f"/api/soil/scans/{scan['id']}/apply", json={"record_id": rid})
    assert merged.status_code == 200, merged.get_json()
    merged_record = merged.get_json()["data"]["record"]
    assert merged_record["soil_data"] == {"ph": 7.1, "moisture": 30.0, "zinc": 0.8}
    assert merged_record["soil_type"] == "Black Cotton (Regur)"

    with app.app_context():
        doc = db.find_user_by_email("ravi@example.com")
        types = {
            log["activity_type"]
            for log in db.collection("activity_logs").find({"user_id": doc["_id"]})
        }
        assert {"soil_report_scanned", "soil_scan_updated", "soil_data_submitted"} <= types


def test_soil_photo_flow_when_report_is_missing(client, make_user, settings, monkeypatch):
    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    result = dict(PHOTO_RESULT)

    def fake_photo(settings_obj, image_bytes, mime_type):
        return result

    monkeypatch.setattr(ai_service, "analyze_soil_photo", fake_photo)

    resp = _post_scan(client, kind="soil", filename="soil.png")
    assert resp.status_code == 201, resp.get_json()
    assert "visual estimate" in resp.get_json()["message"]
    scan = resp.get_json()["data"]["scan"]
    assert scan["kind"] == "soil"
    assert scan["readings"] == {}
    assert scan["soil_type"] == "Red Loamy"
    assert scan["details"]["colour"] == "reddish brown"
    assert scan["details"]["observations"] == [
        "Dark top layer in patches",
        "Some stones on the surface",
    ]

    # Without a soil type the scan cannot become a field record.
    result["soil_type"] = ""
    no_type = _post_scan(client, kind="soil", filename="soil2.png").get_json()["data"]["scan"]
    assert no_type["soil_type"] == ""
    failed = client.post(f"/api/soil/scans/{no_type['id']}/apply", json={})
    assert failed.status_code == 422
    assert "soil type" in failed.get_json()["message"].lower()

    # Edits add the soil type, then the record is created.
    patched = client.put(f"/api/soil/scans/{no_type['id']}", json={"soil_type": "Red Loamy"})
    assert patched.status_code == 200
    applied = client.post(f"/api/soil/scans/{no_type['id']}/apply", json={})
    assert applied.status_code == 201, applied.get_json()
    record = applied.get_json()["data"]["record"]
    assert record["soil_type"] == "Red Loamy"
    assert record["soil_data"] == {}


def test_scan_rejects_bad_images_and_ai_errors(client, make_user, settings, monkeypatch):
    make_user()
    monkeypatch.setattr(settings, "google_api_key", "test-key")

    def run_report(_s, _b, _m):
        return {"is_soil_report": False, "readings": {}, "summary": "Not a report."}

    monkeypatch.setattr(ai_service, "read_soil_report", run_report)
    not_report = _post_scan(client)
    assert not_report.status_code == 422
    assert "soil photo" in not_report.get_json()["message"].lower()

    monkeypatch.setattr(
        ai_service,
        "read_soil_report",
        lambda _s, _b, _m: {"is_soil_report": True, "readings": {"ph": None}, "summary": ""},
    )
    no_values = _post_scan(client)
    assert no_values.status_code == 422

    monkeypatch.setattr(ai_service, "analyze_soil_photo", lambda _s, _b, _m: {"is_soil_photo": False})
    not_photo = _post_scan(client, kind="soil")
    assert not_photo.status_code == 422
    assert "soil report" in not_photo.get_json()["message"].lower()

    monkeypatch.setattr(
        ai_service,
        "read_soil_report",
        lambda _s, _b, _m: (_ for _ in ()).throw(ai_service.AIServiceError("The AI model is busy right now.", 503)),
    )
    busy = _post_scan(client)
    assert busy.status_code == 503

    # Upload validation happens before the model call.
    assert _post_scan(client, data=b"MZ\x90\x00", filename="malware.exe").status_code == 422
    assert _post_scan(client, data=b"not a real png", filename="fake.png").status_code == 422
    assert _post_scan(client, data=None, filename="missing.png").status_code == 400
    assert _post_scan(client, kind=None, data=PNG).status_code == 422
    big = b"\x89PNG\r\n\x1a\n" + b"\x00" * (5 * 1024 * 1024)
    assert _post_scan(client, data=big, filename="big.png").status_code == 422

    listing = client.get("/api/soil/scans").get_json()["data"]
    assert listing["scans"] == []


def test_scan_ownership_and_delete(client, make_user, settings, monkeypatch, new_client, app):
    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    monkeypatch.setattr(ai_service, "read_soil_report", lambda _s, _b, _m: dict(REPORT_RESULT))

    scan = _post_scan(client).get_json()["data"]["scan"]

    other = new_client()
    make_user(
        client_obj=other,
        email="sita@example.com",
        phone_number="9876543211",
        full_name="Sita Devi",
    )
    assert other.get(scan["image_url"]).status_code == 404
    assert other.put(f"/api/soil/scans/{scan['id']}", json={"soil_type": "Red Loamy"}).status_code == 404
    assert other.post(f"/api/soil/scans/{scan['id']}/apply", json={}).status_code == 404
    assert other.delete(f"/api/soil/scans/{scan['id']}").status_code == 404
    assert other.get("/api/soil/scans").get_json()["data"]["scans"] == []

    scans_root = Path(settings.upload_folder) / "soil_scans"
    before = set(scans_root.rglob("*.png"))
    assert len(before) >= 1

    deleted = client.delete(f"/api/soil/scans/{scan['id']}")
    assert deleted.status_code == 200
    assert client.get(scan["image_url"]).status_code == 404
    assert client.get("/api/soil/scans").get_json()["data"]["scans"] == []
    after = set(scans_root.rglob("*.png"))
    assert len(before - after) == 1

    with app.app_context():
        doc = db.find_user_by_email("sita@example.com")
        own_activity = list(db.collection("activity_logs").find({"user_id": doc["_id"]}))
        assert not any(a.get("activity_type", "").startswith("soil_scan") for a in own_activity)


def test_kisan_chat_basic_mode_uses_soil_data(client, make_user, settings, monkeypatch, app):
    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "")

    hello = client.post("/api/kisan/chat", json={"message": "hello"})
    assert hello.status_code == 200
    hello_data = hello.get_json()["data"]
    assert hello_data["ai"] is False
    assert hello_data["mode"] == "basic"
    assert "Kisan Bot" in hello_data["reply"]

    empty_scan = client.post("/api/kisan/chat", json={"message": "What does my soil report say?"})
    assert "do not have a soil report" in empty_scan.get_json()["data"]["reply"].lower()

    # Add a report scan (AI mocked), then chat again in basic mode.
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    monkeypatch.setattr(ai_service, "read_soil_report", lambda _s, _b, _m: dict(REPORT_RESULT))
    scan = _post_scan(client).get_json()["data"]["scan"]
    monkeypatch.setattr(settings, "google_api_key", "")

    report_reply = client.post("/api/kisan/chat", json={"message": "What does my soil report say?"})
    text = report_reply.get_json()["data"]["reply"]
    assert "pH 7.4" in text
    assert "nitrogen 280" in text
    assert "Black Cotton (Regur)" in text

    ph_reply = client.post("/api/kisan/chat", json={"message": "Is my soil pH good?"})
    ph_text = ph_reply.get_json()["data"]["reply"]
    assert "7.4" in ph_text and "neutral" in ph_text

    fert_reply = client.post("/api/kisan/chat", json={"message": "Which fertiliser should I use?"})
    fert_text = fert_reply.get_json()["data"]["reply"].lower()
    assert "nitrogen" in fert_text or "fertiliser" in fert_text

    assert client.post("/api/kisan/chat", json={"message": "   "}).status_code == 422
    assert client.post("/api/kisan/chat", json={"message": "x" * 1201}).status_code == 422
    assert client.post("/api/kisan/chat", json={"extra": "x"}).status_code == 422

    history = client.get("/api/kisan/chat/history").get_json()["data"]
    assert history["ai_configured"] is False
    assert history["context"]["scan_id"] == scan["id"]
    msgs = history["messages"]
    assert len(msgs) == 10
    assert [m["role"] for m in msgs] == ["user", "model"] * 5
    assert msgs[0]["text"] == "hello"
    assert msgs[-1]["role"] == "model"

    with app.app_context():
        doc = db.find_user_by_email("ravi@example.com")
        stored = list(db.collection("kisan_chats").find({"user_id": doc["_id"]}))
        assert len(stored) == 10

    guest = client.application.test_client()
    guest.environ_base["HTTP_ORIGIN"] = "http://localhost"
    assert guest.post("/api/kisan/chat", json={"message": "hi"}).status_code == 401
    assert guest.get("/api/kisan/chat/history").status_code == 401


def test_kisan_chat_with_ai_uses_scan_and_record_context(client, make_user, settings, monkeypatch):
    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    monkeypatch.setattr(ai_service, "read_soil_report", lambda _s, _b, _m: dict(REPORT_RESULT))
    scan = _post_scan(client).get_json()["data"]["scan"]

    captured = {}

    def fake_generate(settings_obj, **kwargs):
        captured.update(kwargs)
        return "Use DAP at sowing.\nAsk your KVK for the exact dose for cotton."

    monkeypatch.setattr(ai_service, "generate_content", fake_generate)

    resp = client.post("/api/kisan/chat", json={"message": "What fertiliser should I use for cotton?"})
    assert resp.status_code == 200, resp.get_json()
    data = resp.get_json()["data"]
    assert data["ai"] is True and data["mode"] == "ai"
    assert data["scan_id"] == scan["id"]
    assert data["reply"].startswith("Use DAP at sowing.")
    assert "KVK" in data["reply"]

    system = captured["system_instruction"]
    assert "Kisan Bot" in system
    assert "Black Cotton (Regur)" in system
    assert "7.4" in system
    assert "Guntur" in system
    assert captured["contents"][-1] == {
        "role": "user",
        "parts": [{"text": "What fertiliser should I use for cotton?"}],
    }

    # Earlier turns are sent back as context, with the model role kept.
    second = client.post("/api/kisan/chat", json={"message": "And for the next crop?"})
    assert second.status_code == 200
    roles = [item["role"] for item in captured["contents"]]
    assert roles[0] == "user" and roles[1] == "model"
    assert len(captured["contents"]) == 3

    monkeypatch.setattr(
        ai_service,
        "generate_content",
        lambda _s, **k: (_ for _ in ()).throw(ai_service.AIServiceError("The AI model is busy right now.", 503)),
    )
    failed = client.post("/api/kisan/chat", json={"message": "Still there?"})
    assert failed.status_code == 503
    assert "busy" in failed.get_json()["message"].lower()


def test_ai_service_helpers_and_errors(monkeypatch):
    assert ai_service.parse_json_object('```json\n{"a": 1, "b": [2]}\n```') == {"a": 1, "b": [2]}
    assert ai_service.parse_json_object('Here you go: {"x": "y"} done') == {"x": "y"}
    with pytest.raises(ai_service.AIServiceError):
        ai_service.parse_json_object("no json here")

    payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {"thought": True, "text": "thinking..."},
                        {"text": "Hello "},
                        {"text": "farmer"},
                    ]
                }
            }
        ]
    }
    assert ai_service._extract_text(payload) == "Hello \nfarmer"
    assert ai_service._extract_text({"candidates": []}) == ""

    class FakeSettings:
        google_api_key = "secret-test-key"
        gemini_model = "gemini-3.8-flash"
        ai_timeout_seconds = 5.0

    class FakeResponse:
        def __init__(self, status, body):
            self.status_code = status
            self.ok = 200 <= status < 300
            self._body = body

        def json(self):
            return self._body

    calls = []

    def fake_post(url, headers=None, json=None, timeout=None):
        calls.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return FakeResponse(200, payload)

    monkeypatch.setattr(ai_service.requests, "post", fake_post)
    out = ai_service.generate_content(
        FakeSettings(), contents=[{"role": "user", "parts": [{"text": "hi"}]}], system_instruction="Be brief."
    )
    assert out == "Hello \nfarmer"
    assert calls[0]["url"].endswith("/models/gemini-3.8-flash:generateContent")
    assert calls[0]["headers"]["x-goog-api-key"] == "secret-test-key"
    assert "secret-test-key" not in str(calls[0]["json"])
    assert calls[0]["json"]["system_instruction"] == {"parts": [{"text": "Be brief."}]}

    json_reply = {
        "candidates": [
            {"content": {"parts": [{"text": '{"is_soil_report": true, "readings": {"ph": 7.4}}'}]}}
        ]
    }
    def fake_post_json(url, headers=None, json=None, timeout=None):
        calls.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return FakeResponse(200, json_reply)

    monkeypatch.setattr(ai_service.requests, "post", fake_post_json)
    js = ai_service.generate_json(FakeSettings(), prompt="read this", image_bytes=PNG, mime_type="image/png")
    assert js == {"is_soil_report": True, "readings": {"ph": 7.4}}
    assert calls[-1]["json"]["generationConfig"]["responseMimeType"] == "application/json"
    image_part = calls[-1]["json"]["contents"][0]["parts"][1]["inline_data"]
    assert image_part["mime_type"] == "image/png" and image_part["data"]

    monkeypatch.setattr(ai_service.requests, "post", lambda *a, **k: FakeResponse(429, {}))
    busy = pytest.raises(ai_service.AIServiceError)
    with busy as exc:
        ai_service.generate_content(FakeSettings(), contents=[{"role": "user", "parts": [{"text": "hi"}]}])
    assert exc.value.status == 503

    monkeypatch.setattr(ai_service.requests, "post", lambda *a, **k: FakeResponse(403, {}))
    with pytest.raises(ai_service.AIServiceError) as exc2:
        ai_service.generate_content(FakeSettings(), contents=[{"role": "user", "parts": [{"text": "hi"}]}])
    assert exc2.value.status == 502
    assert "secret-test-key" not in str(exc2.value)

    monkeypatch.setattr(
        ai_service.requests, "post", lambda *a, **k: (_ for _ in ()).throw(ai_service.requests.ConnectionError())
    )
    with pytest.raises(ai_service.AIServiceError) as exc3:
        ai_service.generate_content(FakeSettings(), contents=[{"role": "user", "parts": [{"text": "hi"}]}])
    assert exc3.value.status == 503

    class NoKey:
        google_api_key = ""
        gemini_model = "gemini-3.8-flash"
        ai_timeout_seconds = 5.0

    assert ai_service.ai_configured(NoKey()) is False
    with pytest.raises(ai_service.AIServiceError) as exc4:
        ai_service.generate_content(NoKey(), contents=[])
    assert exc4.value.status == 503


def test_gemini_config_validation():
    from config import ConfigError, Settings

    ok = Settings()
    ok.validate()

    bad_model = Settings(gemini_model="bad model name!")
    with pytest.raises(ConfigError):
        bad_model.validate()

    bad_timeout = Settings(ai_timeout_seconds=0)
    with pytest.raises(ConfigError):
        bad_timeout.validate()


# ------------------------------------------------------------ chat page (own tab)
def test_kisan_page_needs_sign_in(new_client):
    anonymous = new_client()
    for url in ("/kisan-bot.html", "/kisan-bot"):
        response = anonymous.get(url)
        assert response.status_code == 302
        assert response.headers["Location"].endswith("/login.html?next=kisan")


def test_kisan_page_holds_chat_and_scan(client, make_user):
    make_user()
    page = client.get("/kisan-bot.html")
    assert page.status_code == 200
    for marker in (b'data-testid="kisan-chat-panel"', b'data-testid="soil-scan-panel"', b'data-testid="kisan-history"', b"assets/js/kisan/chat.js"):
        assert marker in page.data
    # the main app only keeps the launch pad, so ids are never duplicated
    app_page = client.get("/bhoomi.html")
    assert app_page.status_code == 200
    assert b'data-kisan-open="chat"' in app_page.data
    assert b'id="kChatLog"' not in app_page.data


def test_kisan_chat_conversations_history_and_controls(client, make_user, settings, monkeypatch, new_client, app):
    make_user(village="Guntur", district="Guntur")
    monkeypatch.setattr(settings, "google_api_key", "")

    # First chat with no conversation id opens a chat and names it from the message.
    first = client.post("/api/kisan/chat", json={"message": "hello Kisan Bot"}).get_json()["data"]
    conv_a = first["conversation_id"]
    assert conv_a and first["reply_id"] and first["reply_at"].endswith("+05:30")

    # A second chat is separate.
    created = client.post("/api/kisan/conversations", json={})
    assert created.status_code == 201
    conv_b = created.get_json()["data"]["conversation"]["id"]
    assert created.get_json()["data"]["conversation"]["title"] == "New chat"
    second = client.post(
        "/api/kisan/chat", json={"message": "Is my soil pH good?", "conversation_id": conv_b}
    )
    assert second.status_code == 200, second.get_json()

    listing = client.get("/api/kisan/conversations").get_json()["data"]
    ids = [c["id"] for c in listing["conversations"]]
    assert ids == [conv_b, conv_a]
    assert listing["conversations"][0]["message_count"] == 2
    assert listing["conversations"][0]["title"] == "Is my soil pH good?"
    assert listing["conversations"][0]["last_message"] == second.get_json()["data"]["reply"][:160]

    detail = client.get(f"/api/kisan/conversations/{conv_a}").get_json()["data"]
    assert detail["conversation"]["id"] == conv_a
    assert detail["conversation"]["title"] == "hello Kisan Bot"
    assert [m["role"] for m in detail["messages"]] == ["user", "model"]

    # History endpoint still works, and accepts a conversation filter.
    all_history = client.get("/api/kisan/chat/history").get_json()["data"]
    assert len(all_history["messages"]) == 4
    one_history = client.get(f"/api/kisan/chat/history?conversation_id={conv_b}").get_json()["data"]
    assert [m["text"] for m in one_history["messages"]][0] == "Is my soil pH good?"

    # Rename and its checks.
    renamed = client.patch(f"/api/kisan/conversations/{conv_a}", json={"title": "Greeting"})
    assert renamed.status_code == 200
    assert renamed.get_json()["data"]["conversation"]["title"] == "Greeting"
    assert client.patch(f"/api/kisan/conversations/{conv_a}", json={"title": "  "}).status_code == 422
    assert client.patch(f"/api/kisan/conversations/{conv_a}", json={"extra": 1}).status_code == 422

    # Regenerate replaces the last answer in the same chat.
    regen = client.post("/api/kisan/chat", json={"conversation_id": conv_b, "regenerate": True})
    assert regen.status_code == 200, regen.get_json()
    regen_data = regen.get_json()["data"]
    assert regen_data["conversation_id"] == conv_b
    after = client.get(f"/api/kisan/conversations/{conv_b}").get_json()["data"]
    assert [m["role"] for m in after["messages"]] == ["user", "model"]
    assert after["messages"][-1]["text"] == regen_data["reply"]
    assert after["messages"][-1]["id"] == regen_data["reply_id"]
    assert client.post("/api/kisan/chat", json={"regenerate": True}).status_code == 422
    assert client.post("/api/kisan/chat", json={"conversation_id": conv_b}).status_code == 422
    assert client.post("/api/kisan/chat", json={"message": "hi", "conversation_id": "bad"}).status_code == 422
    assert client.post("/api/kisan/chat", json={"message": "hi", "conversation_id": "0" * 24}).status_code == 404

    # Another user cannot read, rename, delete or add to these chats.
    other = new_client()
    make_user(
        client_obj=other,
        email="sita@example.com",
        phone_number="9876543211",
        full_name="Sita Devi",
    )
    assert other.get("/api/kisan/conversations").get_json()["data"]["conversations"] == []
    assert other.get(f"/api/kisan/conversations/{conv_a}").status_code == 404
    assert other.patch(f"/api/kisan/conversations/{conv_a}", json={"title": "Mine"}).status_code == 404
    assert other.delete(f"/api/kisan/conversations/{conv_a}").status_code == 404
    assert other.post("/api/kisan/chat", json={"message": "hi", "conversation_id": conv_a}).status_code == 404
    assert other.get(f"/api/kisan/chat/history?conversation_id={conv_a}").status_code == 404

    # Delete one chat, then clear the rest.
    assert client.delete(f"/api/kisan/conversations/{conv_a}").status_code == 200
    assert client.delete(f"/api/kisan/conversations/{conv_a}").status_code == 404
    left = client.get("/api/kisan/conversations").get_json()["data"]["conversations"]
    assert [c["id"] for c in left] == [conv_b]
    cleared = client.delete("/api/kisan/conversations")
    assert cleared.status_code == 200
    assert cleared.get_json()["data"]["deleted"] == 1
    assert client.get("/api/kisan/conversations").get_json()["data"]["conversations"] == []
    assert client.get("/api/kisan/chat/history").get_json()["data"]["messages"] == []

    with app.app_context():
        doc = db.find_user_by_email("ravi@example.com")
        assert list(db.collection("kisan_chats").find({"user_id": doc["_id"]})) == []


def test_kisan_old_messages_move_into_one_chat(client, make_user, settings, monkeypatch, app):
    from models import kisan_message_document

    make_user()
    monkeypatch.setattr(settings, "google_api_key", "")
    with app.app_context():
        doc = db.find_user_by_email("ravi@example.com")
        db.add_kisan_message(kisan_message_document(user_id=doc["_id"], role="user", text="Old question"))
        db.add_kisan_message(kisan_message_document(user_id=doc["_id"], role="model", text="Old answer"))

    listing = client.get("/api/kisan/conversations").get_json()["data"]["conversations"]
    assert len(listing) == 1
    assert listing[0]["title"] == "Old question"
    assert listing[0]["message_count"] == 2
    detail = client.get(f"/api/kisan/conversations/{listing[0]['id']}").get_json()["data"]
    assert [m["text"] for m in detail["messages"]] == ["Old question", "Old answer"]
    # A second call does not make another chat.
    assert len(client.get("/api/kisan/conversations").get_json()["data"]["conversations"]) == 1
