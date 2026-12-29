"""Soil report scanning and Kisan Bot chat.

Routes (all require a signed-in, email-verified user):
  GET    /api/soil/scans
  POST   /api/soil/scans                multipart: kind=report|soil, file=image
  PUT    /api/soil/scans/<id>
  POST   /api/soil/scans/<id>/apply     optional JSON body: {"record_id": "..."}
  GET    /api/soil/scans/<id>/image
  DELETE /api/soil/scans/<id>
  GET    /api/kisan/chat/history
  POST   /api/kisan/chat                JSON: message, conversation_id, regenerate
  GET    /api/kisan/conversations
  POST   /api/kisan/conversations
  GET    /api/kisan/conversations/<id>
  PATCH  /api/kisan/conversations/<id>  JSON: {"title": "..."}
  DELETE /api/kisan/conversations/<id>
  DELETE /api/kisan/conversations       (clear all chats)

Images are read by Groq when GROQ_API_KEY is set (GROQ_VISION_MODEL), or by
Google AI Studio (Gemini) when only GOOGLE_API_KEY is set. Without a key, image
scanning is off and Kisan Bot answers from built-in rules
that quote only the farmer's saved soil data. No soil value is invented.
"""
from __future__ import annotations

import logging
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, current_app, g, request, send_file
from pydantic import ValidationError

import ai_service
import db
from auth import auth_required, client_ip, iso
from extensions import api_error, api_ok, limiter
from models import (
    KisanChatPayload,
    KisanConversationPayload,
    SOIL_KEYS,
    SOIL_TYPES,
    SOIL_UNITS,
    SoilScanUpdatePayload,
    _clean_soil_type,
    agricultural_record_document,
    clean_soil_data,
    kisan_message_document,
    soil_scan_document,
    utcnow,
)
from validators import pydantic_error_dict, sanitize_text, validate_image_upload, validate_object_id

logger = logging.getLogger("bhoomi.kisan")

kisan_bp = Blueprint("kisan", __name__, url_prefix="/api")

MAX_SCAN_BYTES = 5 * 1024 * 1024
MIME_BY_EXT = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}
SCAN_KINDS = ("report", "soil")


# --------------------------------------------------------------------- helpers
def _upload_root() -> Path:
    return Path(current_app.config["SETTINGS"].upload_folder).resolve()


def _scans_root() -> Path:
    return (_upload_root() / "soil_scans").resolve()


def _scan_file(image_path: Any) -> Optional[Path]:
    if not isinstance(image_path, str) or not image_path.startswith("soil_scans/"):
        return None
    root = _scans_root()
    candidate = (_upload_root() / image_path).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        return None
    return candidate


def _json_body() -> Optional[Dict[str, Any]]:
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def _validation_failed(exc: ValidationError):
    errors = pydantic_error_dict(exc)
    first = next(iter(errors.values()), "Validation failed.")
    return api_error(first, errors=errors, status=422, ok=False, error=first)


def _settings():
    return current_app.config["SETTINGS"]


def serialize_scan(scan: Dict[str, Any]) -> Dict[str, Any]:
    scan_id = str(scan["_id"])
    return {
        "id": scan_id,
        "kind": scan.get("kind"),
        "image_url": f"/api/soil/scans/{scan_id}/image",
        "readings": scan.get("readings") or {},
        "soil_type": scan.get("soil_type") or "",
        "summary": scan.get("summary") or "",
        "details": scan.get("details") or {},
        "confidence": scan.get("confidence") or "medium",
        "model": scan.get("model") or "",
        "record_id": str(scan["record_id"]) if scan.get("record_id") else None,
        "created_at": iso(scan.get("created_at")),
        "updated_at": iso(scan.get("updated_at")),
    }


def _context_summary(scan: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not scan:
        return None
    return {
        "scan_id": str(scan["_id"]),
        "kind": scan.get("kind"),
        "soil_type": scan.get("soil_type") or "",
        "created_at": iso(scan.get("created_at")),
        "has_readings": bool(scan.get("readings")),
    }


def _latest_context(user_id: Any) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    scans = db.list_soil_scans(user_id, limit=1)
    latest_scan = scans[0] if scans else None
    records, _total = db.list_agricultural_records(user_id=user_id, page=1, per_page=1)
    latest_record = records[0] if records else None
    return latest_scan, latest_record


# ------------------------------------------------------- AI result cleaning
def _coerce_number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        text = value.strip().lower()
        text = text.replace(",", ".")
        match = re.search(r"-?\d+(?:\.\d+)?", text)
        if match:
            try:
                return float(match.group(0))
            except ValueError:
                return None
    return None


def _clean_ai_readings(raw: Any) -> Dict[str, float]:
    """Keep only supported soil keys with in-range values; drop the rest."""
    if not isinstance(raw, dict):
        return {}
    out: Dict[str, float] = {}
    for key in SOIL_KEYS:
        value = _coerce_number(raw.get(key))
        if value is None:
            continue
        try:
            cleaned = clean_soil_data({key: value})
        except (ValueError, TypeError):
            continue
        if key in cleaned:
            out[key] = cleaned[key]
    return out


def _clean_soil_type_optional(raw: Any) -> str:
    if not isinstance(raw, str):
        return ""
    text = sanitize_text(raw, 80)
    if len(text) < 2:
        return ""
    lowered = text.lower()
    for known in SOIL_TYPES:
        if known.lower() == lowered:
            return known
    for known in SOIL_TYPES:
        if known.lower() in lowered or lowered in known.lower():
            return known
    try:
        return _clean_soil_type(text)
    except ValueError:
        return ""


def _clean_confidence(raw: Any) -> str:
    text = str(raw or "").strip().lower()
    return text if text in ("high", "medium", "low") else "medium"


def _clean_details(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    out: Dict[str, Any] = {}
    for key in ("colour", "texture", "moisture_appearance", "organic_matter_appearance"):
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            out[key] = sanitize_text(value, 200)
    observations = raw.get("observations")
    if isinstance(observations, list):
        items: List[str] = []
        for item in observations[:8]:
            if isinstance(item, str) and item.strip():
                clean = sanitize_text(item, 240)
                if clean:
                    items.append(clean)
        if items:
            out["observations"] = items
    return out


# ------------------------------------------------------------- scan routes
@kisan_bp.get("/soil/scans")
@auth_required
def list_soil_scans():
    settings = _settings()
    try:
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        limit = 20
    limit = max(1, min(50, limit))
    scans = db.list_soil_scans(g.current_user["_id"], limit=limit)
    configured = ai_service.ai_configured(settings)
    return api_ok(
        {
            "scans": [serialize_scan(s) for s in scans],
            "ai_configured": configured,
            "model": ai_service.model_name(settings, "vision") if configured else "",
            "soil_types": list(SOIL_TYPES),
            "soil_units": SOIL_UNITS,
        },
        message="Soil scans retrieved.",
        ok=True,
    )


@kisan_bp.post("/soil/scans")
@limiter.limit("20 per hour")
@auth_required
def create_soil_scan():
    settings = _settings()
    if not ai_service.ai_configured(settings):
        msg = "Soil scanning needs the AI model. Add GROQ_API_KEY or GOOGLE_API_KEY to bhoomi-backend/.env and restart the server."
        return api_error(msg, status=503, ok=False, error=msg)

    kind = (request.form.get("kind") or "").strip().lower()
    if kind not in SCAN_KINDS:
        msg = "Choose what you are uploading: a soil report or a soil photo."
        return api_error(msg, errors={"kind": msg}, status=422, ok=False, error=msg)

    file = request.files.get("file") or request.files.get("image")
    if file is None:
        msg = "No file was uploaded."
        return api_error(msg, status=400, ok=False, error=msg)
    try:
        extension = validate_image_upload(file, max_bytes=MAX_SCAN_BYTES)
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    image_bytes = file.read()
    if not image_bytes:
        msg = "The uploaded file is empty."
        return api_error(msg, status=422, ok=False, error=msg)
    mime_type = MIME_BY_EXT.get(extension, "image/jpeg")

    try:
        if kind == "report":
            raw = ai_service.read_soil_report(settings, image_bytes, mime_type)
        else:
            raw = ai_service.analyze_soil_photo(settings, image_bytes, mime_type)
    except ai_service.AIServiceError as exc:
        return api_error(str(exc), status=exc.status, ok=False, error=str(exc))

    if not isinstance(raw, dict):
        msg = "The AI model returned an unreadable answer. Try again."
        return api_error(msg, status=502, ok=False, error=msg)

    if kind == "report":
        if raw.get("is_soil_report") is False:
            msg = "This image does not look like a soil report. If it is a photo of your soil, upload it as a soil photo."
            return api_error(msg, status=422, ok=False, error=msg)
        readings = _clean_ai_readings(raw.get("readings"))
        if not readings:
            msg = (
                "No soil values could be read from this image. Take a closer, brighter photo of the "
                "values table, or add the values yourself in a field record."
            )
            return api_error(msg, status=422, ok=False, error=msg)
        details: Dict[str, Any] = {}
    else:
        if raw.get("is_soil_photo") is False:
            msg = "This image does not look like a soil photo. If it is a soil report or health card, upload it as a soil report."
            return api_error(msg, status=422, ok=False, error=msg)
        readings = {}
        details = _clean_details(raw)

    soil_type = _clean_soil_type_optional(raw.get("soil_type"))
    summary = sanitize_text(raw.get("summary") or "", 600)
    confidence = _clean_confidence(raw.get("confidence"))

    user = g.current_user
    user_id = user["_id"]
    filename = f"{uuid.uuid4().hex}.{extension}"
    relative = f"soil_scans/{user_id}/{filename}"
    target = _scan_file(relative)
    if target is None:
        msg = "Could not store the uploaded image."
        return api_error(msg, status=500, ok=False, error=msg)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(image_bytes)
        try:
            target.chmod(0o600)
        except OSError:
            pass
    except OSError:
        logger.exception("Could not save soil scan image.")
        msg = "Could not store the uploaded image."
        return api_error(msg, status=500, ok=False, error=msg)

    document = soil_scan_document(
        user_id=user_id,
        kind=kind,
        image_path=relative,
        mime_type=mime_type,
        readings=readings,
        soil_type=soil_type,
        summary=summary,
        details=details,
        confidence=confidence,
        model=ai_service.model_name(settings, "vision"),
    )
    try:
        scan_id = db.create_soil_scan(document)
    except Exception:
        try:
            target.unlink()
        except OSError:
            pass
        raise
    scan = db.find_soil_scan(scan_id, user_id)
    db.add_activity(
        user_id,
        "soil_report_scanned" if kind == "report" else "soil_photo_added",
        "Soil report scanned" if kind == "report" else "Soil photo added",
        client_ip(),
        {"scan_id": str(scan_id), "readings": sorted(readings.keys()), "soil_type": soil_type},
    )
    message = (
        "Soil report read. Check the values and save them to a field record."
        if kind == "report"
        else "Soil photo analysed. This is a visual estimate, not a lab test."
    )
    return api_ok(
        {"scan": serialize_scan(scan), "ai_configured": True, "model": ai_service.model_name(settings, "vision")},
        message=message,
        status=201,
        ok=True,
    )


@kisan_bp.put("/soil/scans/<scan_id>")
@limiter.limit("120 per hour")
@auth_required
def update_soil_scan(scan_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(scan_id, "scan id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    scan = db.find_soil_scan(oid, user["_id"])
    if not scan:
        msg = "Scan not found."
        return api_error(msg, status=404, ok=False, error=msg)
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = SoilScanUpdatePayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    fields: Dict[str, Any] = {}
    if "readings" in payload.model_fields_set and payload.readings is not None:
        fields["readings"] = payload.readings
    if "soil_type" in payload.model_fields_set:
        if not payload.soil_type:
            msg = "Choose a soil type."
            return api_error(msg, errors={"soil_type": msg}, status=422, ok=False, error=msg)
        fields["soil_type"] = payload.soil_type
    if not fields:
        msg = "Provide readings or a soil type to update."
        return api_error(msg, status=422, ok=False, error=msg)

    updated = db.update_soil_scan(oid, user["_id"], fields)
    if not updated:
        msg = "Scan not found."
        return api_error(msg, status=404, ok=False, error=msg)
    db.add_activity(
        user["_id"],
        "soil_scan_updated",
        "Soil scan updated",
        client_ip(),
        {"scan_id": str(oid), "fields": sorted(fields.keys())},
    )
    return api_ok({"scan": serialize_scan(updated)}, message="Soil scan updated.", ok=True)


@kisan_bp.post("/soil/scans/<scan_id>/apply")
@limiter.limit("60 per hour")
@auth_required
def apply_soil_scan(scan_id: str):
    """Save the scan values into a field record (new or existing)."""
    user = g.current_user
    try:
        oid = validate_object_id(scan_id, "scan id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    scan = db.find_soil_scan(oid, user["_id"])
    if not scan:
        msg = "Scan not found."
        return api_error(msg, status=404, ok=False, error=msg)
    body = _json_body() or {}
    record_id = body.get("record_id")
    readings = scan.get("readings") or {}
    soil_type = scan.get("soil_type") or ""

    from agricultural import serialize_record

    if record_id not in (None, ""):
        try:
            rid = validate_object_id(record_id, "record_id")
        except ValueError as exc:
            msg = str(exc)
            return api_error(msg, errors={"record_id": msg}, status=422, ok=False, error=msg)
        existing = db.find_agricultural_record(rid, user["_id"])
        if not existing:
            msg = "Field record not found."
            return api_error(msg, status=404, ok=False, error=msg)
        fields: Dict[str, Any] = {}
        if readings:
            merged = dict(existing.get("soil_data") or {})
            merged.update(readings)
            try:
                fields["soil_data"] = clean_soil_data(merged)
            except ValueError as exc:
                return api_error(str(exc), status=422, ok=False, error=str(exc))
        if soil_type:
            try:
                fields["soil_type"] = _clean_soil_type(soil_type)
            except ValueError as exc:
                return api_error(str(exc), status=422, ok=False, error=str(exc))
        if not fields:
            msg = "This scan has no soil values or soil type to save."
            return api_error(msg, status=422, ok=False, error=msg)
        updated_record = db.update_agricultural_record(rid, user["_id"], fields)
        if not updated_record:
            msg = "Field record not found."
            return api_error(msg, status=404, ok=False, error=msg)
        db.update_soil_scan(oid, user["_id"], {"record_id": rid})
        db.add_activity(
            user["_id"],
            "soil_data_submitted",
            "Soil scan saved to field record",
            client_ip(),
            {"record_id": str(rid), "scan_id": str(oid)},
        )
        scan = db.find_soil_scan(oid, user["_id"])
        return api_ok(
            {"scan": serialize_scan(scan), "record": serialize_record(updated_record)},
            message="Soil values saved to the field record.",
            ok=True,
        )

    # Create a new field record from the scan.
    if not soil_type:
        msg = "Add a soil type to the scan before saving it to a field record."
        return api_error(msg, errors={"soil_type": msg}, status=422, ok=False, error=msg)
    try:
        clean_type = _clean_soil_type(soil_type)
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    village = (user.get("village") or "").strip()
    district = (user.get("district") or "").strip() or village
    if len(village) < 2:
        msg = "Add your village in your profile before saving this scan as a field record."
        return api_error(msg, status=422, ok=False, error=msg)
    today = utcnow().date().isoformat()
    document = agricultural_record_document(
        user_id=user["_id"],
        field_name="Soil scan field",
        record_name=f"Soil scan {today}",
        soil_type=clean_type,
        village=village,
        district=district,
        latitude=None,
        longitude=None,
        soil_data=readings or None,
        crop_information=None,
    )
    new_id = db.create_agricultural_record(document)
    db.update_soil_scan(oid, user["_id"], {"record_id": new_id})
    db.add_activity(
        user["_id"],
        "soil_data_submitted",
        "Field record created from soil scan",
        client_ip(),
        {"record_id": str(new_id), "scan_id": str(oid), "measurements": sorted(readings.keys())},
    )
    record = db.find_agricultural_record(new_id, user["_id"])
    scan = db.find_soil_scan(oid, user["_id"])
    return api_ok(
        {"scan": serialize_scan(scan), "record": serialize_record(record)},
        message="New field record saved from the soil scan.",
        status=201,
        ok=True,
    )


@kisan_bp.get("/soil/scans/<scan_id>/image")
@auth_required
def soil_scan_image(scan_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(scan_id, "scan id")
    except ValueError:
        msg = "Scan not found."
        return api_error(msg, status=404, ok=False, error=msg)
    scan = db.find_soil_scan(oid, user["_id"])
    if not scan:
        msg = "Scan not found."
        return api_error(msg, status=404, ok=False, error=msg)
    path = _scan_file(scan.get("image_path"))
    if path is None or not path.is_file():
        msg = "Scan image not found."
        return api_error(msg, status=404, ok=False, error=msg)
    response = send_file(path, mimetype=scan.get("mime_type") or "image/jpeg", max_age=0)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@kisan_bp.delete("/soil/scans/<scan_id>")
@auth_required
def delete_soil_scan(scan_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(scan_id, "scan id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    scan = db.delete_soil_scan(oid, user["_id"])
    if not scan:
        msg = "Scan not found."
        return api_error(msg, status=404, ok=False, error=msg)
    path = _scan_file(scan.get("image_path"))
    if path is not None:
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass
    try:
        parent = path.parent if path is not None else None
        if parent is not None and parent.is_dir() and not any(parent.iterdir()):
            parent.rmdir()
    except OSError:
        pass
    db.add_activity(user["_id"], "soil_scan_deleted", "Soil scan deleted", client_ip(), {"scan_id": str(oid)})
    return api_ok({"deleted": True}, message="Soil scan deleted.", ok=True)


# ------------------------------------------------------------- chat routes
def serialize_message(message: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(message["_id"]),
        "role": message.get("role") or "model",
        "text": message.get("text") or "",
        "created_at": iso(message.get("created_at")),
    }


def serialize_conversation(conversation: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(conversation["_id"]),
        "title": conversation.get("title") or "New chat",
        "last_message": conversation.get("last_message") or "",
        "message_count": int(conversation.get("message_count") or 0),
        "created_at": iso(conversation.get("created_at")),
        "updated_at": iso(conversation.get("updated_at")),
    }


def _title_from_message(message: str) -> str:
    text = " ".join(str(message or "").split())
    if len(text) > 60:
        text = text[:57].rstrip() + "..."
    return text or "New chat"


def _chat_meta(user_id: Any, configured: bool, settings: Any, latest_scan: Any) -> Dict[str, Any]:
    return {
        "ai_configured": configured,
        "model": ai_service.model_name(settings) if configured else "",
        "context": _context_summary(latest_scan),
    }


@kisan_bp.get("/kisan/conversations")
@auth_required
def kisan_conversations():
    settings = _settings()
    user = g.current_user
    db.adopt_legacy_kisan_messages(user["_id"])
    conversations = db.list_kisan_conversations(user["_id"], limit=50)
    latest_scan, _latest_record = _latest_context(user["_id"])
    configured = ai_service.ai_configured(settings)
    payload = {
        "conversations": [serialize_conversation(c) for c in conversations],
        **_chat_meta(user["_id"], configured, settings, latest_scan),
    }
    return api_ok(payload, message="Chat history retrieved.", ok=True)


@kisan_bp.post("/kisan/conversations")
@limiter.limit("60 per hour")
@auth_required
def create_kisan_conversation():
    user = g.current_user
    body = _json_body() or {}
    title = body.get("title")
    if title is not None and not isinstance(title, str):
        msg = "Title must be text."
        return api_error(msg, errors={"title": msg}, status=422, ok=False, error=msg)
    clean_title = sanitize_text(title, 60) if isinstance(title, str) and title.strip() else "New chat"
    if not clean_title:
        clean_title = "New chat"
    conversation_id = db.create_kisan_conversation(user["_id"], clean_title)
    conversation = db.find_kisan_conversation(conversation_id, user["_id"])
    return api_ok(
        {"conversation": serialize_conversation(conversation)},
        message="New chat started.",
        status=201,
        ok=True,
    )


@kisan_bp.get("/kisan/conversations/<conversation_id>")
@auth_required
def get_kisan_conversation(conversation_id: str):
    settings = _settings()
    user = g.current_user
    conversation = db.find_kisan_conversation(conversation_id, user["_id"])
    if not conversation:
        msg = "Chat not found."
        return api_error(msg, status=404, ok=False, error=msg)
    messages = db.list_kisan_messages(user["_id"], limit=200, conversation_id=conversation["_id"])
    latest_scan, _latest_record = _latest_context(user["_id"])
    configured = ai_service.ai_configured(settings)
    payload = {
        "conversation": serialize_conversation(conversation),
        "messages": [serialize_message(m) for m in messages],
        **_chat_meta(user["_id"], configured, settings, latest_scan),
    }
    return api_ok(payload, message="Chat retrieved.", ok=True)


@kisan_bp.patch("/kisan/conversations/<conversation_id>")
@auth_required
def update_kisan_conversation(conversation_id: str):
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = KisanConversationPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    user = g.current_user
    updated = db.rename_kisan_conversation(conversation_id, user["_id"], payload.title)
    if not updated:
        msg = "Chat not found."
        return api_error(msg, status=404, ok=False, error=msg)
    return api_ok({"conversation": serialize_conversation(updated)}, message="Chat renamed.", ok=True)


@kisan_bp.delete("/kisan/conversations/<conversation_id>")
@auth_required
def remove_kisan_conversation(conversation_id: str):
    user = g.current_user
    if not db.delete_kisan_conversation(conversation_id, user["_id"]):
        msg = "Chat not found."
        return api_error(msg, status=404, ok=False, error=msg)
    return api_ok({"deleted": True}, message="Chat deleted.", ok=True)


@kisan_bp.delete("/kisan/conversations")
@auth_required
def clear_kisan_conversations():
    user = g.current_user
    db.adopt_legacy_kisan_messages(user["_id"])
    deleted = db.delete_all_kisan_conversations(user["_id"])
    return api_ok({"deleted": deleted}, message="Chat history cleared.", ok=True)


@kisan_bp.get("/kisan/chat/history")
@auth_required
def kisan_chat_history():
    settings = _settings()
    try:
        limit = int(request.args.get("limit", 30))
    except (TypeError, ValueError):
        limit = 30
    limit = max(1, min(100, limit))
    user = g.current_user
    db.adopt_legacy_kisan_messages(user["_id"])
    conversation_id = (request.args.get("conversation_id") or "").strip() or None
    if conversation_id:
        conversation = db.find_kisan_conversation(conversation_id, user["_id"])
        if not conversation:
            msg = "Chat not found."
            return api_error(msg, status=404, ok=False, error=msg)
        messages = db.list_kisan_messages(user["_id"], limit=limit, conversation_id=conversation["_id"])
    else:
        messages = db.list_kisan_messages(user["_id"], limit=limit)
    latest_scan, _latest_record = _latest_context(user["_id"])
    configured = ai_service.ai_configured(settings)
    payload = {
        "messages": [serialize_message(m) for m in messages],
        "conversation_id": conversation_id,
        **_chat_meta(user["_id"], configured, settings, latest_scan),
    }
    return api_ok(payload, message="Chat history retrieved.", ok=True)


@kisan_bp.post("/kisan/chat")
@limiter.limit("60 per hour")
@auth_required
def kisan_chat():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = KisanChatPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    settings = _settings()
    user = g.current_user
    user_id = user["_id"]
    regenerate = bool(payload.regenerate)

    if payload.conversation_id:
        conversation = db.find_kisan_conversation(payload.conversation_id, user_id)
        if not conversation:
            msg = "Chat not found."
            return api_error(msg, status=404, ok=False, error=msg)
    else:
        # No chat id: keep the newest chat, so older callers still share one history.
        latest = db.list_kisan_conversations(user_id, limit=1)
        if latest:
            conversation = latest[0]
        else:
            new_id = db.create_kisan_conversation(user_id, _title_from_message(payload.message or ""))
            conversation = db.find_kisan_conversation(new_id, user_id)
    conversation_id = conversation["_id"]

    history = db.list_kisan_messages(user_id, limit=50, conversation_id=conversation_id)
    removed = 0
    if regenerate:
        last_user_index = -1
        for index in range(len(history) - 1, -1, -1):
            if history[index].get("role") == "user":
                last_user_index = index
                break
        if last_user_index < 0:
            msg = "There is no question to answer again."
            return api_error(msg, status=422, ok=False, error=msg)
        message = str(history[last_user_index].get("text") or "")
        context_history = history[:last_user_index]
    else:
        message = payload.message or ""
        context_history = history
        if (conversation.get("title") or "New chat") == "New chat" and not conversation.get("message_count"):
            db.rename_kisan_conversation(conversation_id, user_id, _title_from_message(message))
        db.add_kisan_message(
            kisan_message_document(user_id=user_id, role="user", text=message, conversation_id=conversation_id)
        )

    latest_scan, latest_record = _latest_context(user_id)
    ai_used = False
    if ai_service.ai_configured(settings):
        try:
            reply = _ai_chat_reply(settings, user, message, context_history, latest_scan, latest_record)
            ai_used = True
        except ai_service.AIServiceError as exc:
            return api_error(str(exc), status=exc.status, ok=False, error=str(exc))
    else:
        reply = _fallback_reply(message, latest_scan, latest_record)

    if regenerate:
        last_user = history[last_user_index]
        removed = db.delete_kisan_messages_after(
            user_id, conversation_id, last_user.get("created_at") or utcnow()
        )
        db.touch_kisan_conversation(
            conversation_id, user_id, last_message=reply, added=1 - int(removed)
        )
    else:
        db.touch_kisan_conversation(conversation_id, user_id, last_message=reply, added=2)

    reply_time = utcnow()
    reply_id = db.add_kisan_message(
        kisan_message_document(
            user_id=user_id,
            role="model",
            text=reply,
            conversation_id=conversation_id,
            now=reply_time,
        )
    )
    return api_ok(
        {
            "reply": reply,
            "reply_id": str(reply_id),
            "reply_at": iso(reply_time),
            "conversation_id": str(conversation_id),
            "ai": ai_used,
            "mode": "ai" if ai_used else "basic",
            "scan_id": str(latest_scan["_id"]) if latest_scan else None,
        },
        message="Kisan Bot replied.",
        ok=True,
    )


# ------------------------------------------------------------- chat helpers
KISAN_SYSTEM = """You are Kisan Bot, a friendly and practical farm assistant for small farmers in Andhra Pradesh, India.

Rules:
- Use simple English. Use short sentences. Give steps the farmer can do today.
- Use the farmer's soil scan and field record data below when it is present. Quote only the values in that data. Never invent soil test numbers or lab results.
- A soil photo analysis is only a visual estimate. Do not treat it as a soil test.
- If there is no soil test data, say so and tell the farmer to upload a soil report photo, or a soil photo if there is no report, in Soil scan.
- For fertiliser quantities, give general guidance and tell the farmer to confirm the exact dose with the local Agriculture Officer or KVK.
- For pests, disease or pesticide use, tell the farmer to show the affected plant at the KVK or Rythu Bharosa Kendra.
- Stay on farming, soil, crops, water, weather and farm planning. If asked something else, politely say you can help with farming topics.
- Keep replies under 180 words. Use short lines or simple dashes. Do not use markdown headings or stars."""


def _ai_chat_reply(
    settings: Any,
    user: Dict[str, Any],
    message: str,
    history: List[Dict[str, Any]],
    scan: Optional[Dict[str, Any]],
    record: Optional[Dict[str, Any]],
) -> str:
    context: Dict[str, Any] = {
        "farmer": {
            "village": user.get("village") or "",
            "district": user.get("district") or "",
        }
    }
    if scan:
        context["soil_scan"] = {
            "kind": scan.get("kind"),
            "date": iso(scan.get("created_at")),
            "soil_type": scan.get("soil_type") or "",
            "readings": scan.get("readings") or {},
            "summary": scan.get("summary") or "",
            "details": scan.get("details") or {},
            "confidence": scan.get("confidence") or "",
        }
    if record:
        context["field_record"] = {
            "field_name": record.get("field_name") or "",
            "village": record.get("village") or "",
            "district": record.get("district") or "",
            "soil_type": record.get("soil_type") or "",
            "soil_data": record.get("soil_data") or {},
            "crop_information": record.get("crop_information") or {},
        }
    system = KISAN_SYSTEM + "\n\nFarmer data (JSON):\n" + _json_dumps(context)
    contents: List[Dict[str, Any]] = []
    for item in history[-10:]:
        role = "model" if item.get("role") == "model" else "user"
        text = sanitize_text(item.get("text") or "", 1500, allow_newlines=True)
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": message}]})
    reply = ai_service.generate_content(
        settings,
        contents=contents,
        system_instruction=system,
        temperature=0.4,
        max_output_tokens=2048,
    )
    return sanitize_text(reply, 4000, allow_newlines=True)


def _json_dumps(value: Any) -> str:
    import json

    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


READING_NAMES = {
    "ph": "pH",
    "ec": "EC",
    "organic_carbon": "organic carbon",
    "nitrogen": "nitrogen",
    "phosphorus": "phosphorus",
    "potassium": "potassium",
    "zinc": "zinc",
    "iron": "iron",
    "moisture": "moisture",
    "temperature": "soil temperature",
}


def _fmt(value: float) -> str:
    return f"{value:g}"


def _interpret_ph(value: float) -> str:
    if value < 5.5:
        return "strongly acidic"
    if value < 6.5:
        return "slightly acidic"
    if value <= 7.5:
        return "neutral (good for most crops)"
    if value <= 8.5:
        return "slightly alkaline"
    return "alkaline"


def _interpret_level(key: str, value: float) -> str:
    if key == "organic_carbon":
        if value < 0.5:
            return "low"
        if value < 0.75:
            return "medium"
        return "high"
    if key == "ec":
        if value < 1.0:
            return "safe (low salt)"
        if value < 2.0:
            return "slightly saline"
        return "high salt - check with your AO"
    if key == "nitrogen":
        if value < 280:
            return "low"
        if value < 560:
            return "medium"
        return "high"
    if key in ("phosphorus", "potassium"):
        if value < 11:
            return "low"
        if value < 25:
            return "medium"
        return "high"
    if key == "zinc":
        if value < 0.6:
            return "low"
        if value < 1.2:
            return "medium"
        return "high"
    if key == "iron":
        if value < 4.5:
            return "low"
        if value < 9.0:
            return "medium"
        return "high"
    if key == "moisture":
        return "dry" if value < 25 else ("moist" if value < 60 else "wet")
    return ""


def _readings_sentence(readings: Dict[str, Any]) -> str:
    parts: List[str] = []
    for key in SOIL_KEYS:
        if key in readings:
            unit = SOIL_UNITS.get(key, "")
            label = READING_NAMES.get(key, key)
            shown = f"{label} {_fmt(readings[key])}{(' ' + unit) if unit and key != 'ph' else ''}"
            interpretation = _interpret_ph(readings[key]) if key == "ph" else _interpret_level(key, readings[key])
            parts.append(f"{shown} ({interpretation})" if interpretation else shown)
    return "; ".join(parts)


def _scan_lines(scan: Optional[Dict[str, Any]]) -> str:
    if not scan:
        return (
            "I do not have a soil report or soil photo for your account yet. "
            "Upload a photo of your Soil Health Card or lab report in Soil scan. "
            "If you do not have a report, upload a soil photo instead and I will tell you what it shows."
        )
    soil_type = scan.get("soil_type") or ""
    readings = scan.get("readings") or {}
    summary = scan.get("summary") or ""
    if scan.get("kind") == "report":
        lines = ["Your latest soil report:"]
        if soil_type:
            lines.append(f"- Soil type: {soil_type}")
        if readings:
            lines.append("- Values: " + _readings_sentence(readings) + ".")
        if summary:
            lines.append("- Summary: " + summary)
        lines.append(
            "- Exact fertiliser doses depend on your crop and local recommendation. Confirm with your Agriculture Officer or KVK."
        )
        return "\n".join(lines)
    details = scan.get("details") or {}
    lines = ["Your latest soil photo (visual estimate only, not a lab test):"]
    if soil_type:
        lines.append(f"- Likely soil type: {soil_type}")
    for key, label in (
        ("colour", "Colour"),
        ("texture", "Texture"),
        ("moisture_appearance", "Moisture"),
        ("organic_matter_appearance", "Organic matter"),
    ):
        if details.get(key):
            lines.append(f"- {label}: {details[key]}")
    observations = details.get("observations") or []
    if observations:
        lines.append("- What I can see: " + " ".join(observations[:4]))
    if summary:
        lines.append("- Summary: " + summary)
    lines.append(
        "- A photo cannot measure pH, N, P or K. For exact values, send a soil sample to a Soil Health lab or upload a soil report photo."
    )
    return "\n".join(lines)


def _fallback_reply(
    message: str, scan: Optional[Dict[str, Any]], record: Optional[Dict[str, Any]]
) -> str:
    """Simple built-in answers used when GOOGLE_API_KEY is not configured."""
    text = (message or "").strip()
    low = text.lower()
    readings: Dict[str, Any] = {}
    if scan and scan.get("kind") == "report":
        readings = scan.get("readings") or {}
    if not readings and record:
        readings = record.get("soil_data") or {}

    if re.search(r"\b(hi|hello|hey|namaste|namaskar)\b", low) or low in ("hi", "hello"):
        return (
            "Namaste! I am Kisan Bot. I can help with your soil, crops, fertiliser and field work. "
            "Upload a soil report photo and I will read the values. No report? Add a soil photo instead."
        )
    if "thank" in low:
        return "You are welcome. Ask me any time about your soil or crops."
    if any(k in low for k in ("help", "what can you do", "how do you work", "what do you do")):
        return (
            "I can help you in these ways:\n"
            "- Read your soil report photo and explain the values.\n"
            "- Look at a soil photo when you have no soil report.\n"
            "- Answer questions about pH, organic carbon, N, P, K, zinc, iron, water and crops.\n"
            "Open Soil scan to upload your report or soil photo, then ask me a question."
        )

    wants_report = any(k in low for k in ("soil report", "health card", "my soil", "soil test", "report", "scan", "read my soil", "soil data", "soil value"))
    if wants_report:
        return _scan_lines(scan)

    if "ph" in low or "acid" in low or "alkaline" in low or "lime" in low:
        base = "pH shows how acidic or alkaline your soil is. Most crops do well between 6.0 and 7.5."
        if "ph" in readings:
            ph = readings["ph"]
            base = f"Your soil pH is {_fmt(ph)} ({_interpret_ph(ph)})."
            if ph < 6.0:
                base += "\n- Add agricultural lime as per local recommendation and mix farmyard manure or compost."
            elif ph > 7.5:
                base += "\n- Add organic matter, use gypsum only if your Agriculture Officer advises it, and avoid burning crop residue."
            else:
                base += "\n- Keep adding compost or green manure to hold this pH."
        base += "\nUse a soil report photo for exact advice. Confirm lime or gypsum dose with your AO or KVK."
        return base

    if any(k in low for k in ("nitrogen", "urea", "npk", "fertiliser", "fertilizer", "nutrient", "dose", "dap", "potash")):
        lines = ["General fertiliser guidance based on your soil data:"]
        if readings:
            lines.append("Your values: " + _readings_sentence(readings) + ".")
        else:
            lines.append("I do not have your soil values yet. Open Soil scan and upload a soil report photo for better advice.")
        if "nitrogen" in readings and readings["nitrogen"] < 280:
            lines.append("- Nitrogen is low: add farmyard manure or compost, and split the nitrogen dose into 2 or 3 parts with irrigation.")
        if "phosphorus" in readings and readings["phosphorus"] < 11:
            lines.append("- Phosphorus is low: apply it at sowing near the seed zone, along with organic manure.")
        if "potassium" in readings and readings["potassium"] < 11:
            lines.append("- Potassium is low: use crop residue or compost and a potash dose as per local recommendation.")
        if "organic_carbon" in readings and readings["organic_carbon"] < 0.5:
            lines.append("- Organic carbon is low: add 2 to 5 tonnes of farmyard manure or compost per acre each year and grow a green manure crop.")
        lines.append("Confirm the exact dose for your crop with your Agriculture Officer or KVK before buying fertiliser.")
        return "\n".join(lines)

    for key in ("organic_carbon", "organic", "carbon", "compost", "manure", "zinc", "iron", "potassium", "phosphorus"):
        if key in low:
            if key == "organic":
                pass
            if key == "organic_carbon" or (key == "organic" and any(w in low for w in ("carbon", "matter", "compost", "manure"))):
                if "organic_carbon" in readings:
                    oc = readings["organic_carbon"]
                    return (
                        f"Your soil organic carbon is {_fmt(oc)}% ({_interpret_level('organic_carbon', oc)}).\n"
                        "- Add farmyard manure or compost every season.\n"
                        "- Grow green manure (for example sunhemp or daincha) and mix it into the soil.\n"
                        "- Do not burn crop residue. Keep mulch on the field where possible."
                    )
                return (
                    "I do not have your organic carbon value yet. Upload a soil report photo.\n"
                    "- In general, add farmyard manure or compost every season, grow a green manure crop, and do not burn crop residue."
                )
            target_key = {"zinc": "zinc", "iron": "iron", "potassium": "potassium", "phosphorus": "phosphorus"}.get(key)
            if target_key:
                label = READING_NAMES.get(target_key, target_key)
                if target_key in readings:
                    return (
                        f"Your soil {label} is {_fmt(readings[target_key])} "
                        f"{SOIL_UNITS.get(target_key, '')} ({_interpret_level(target_key, readings[target_key])}).\n"
                        "Ask your AO or KVK for the right supplement and dose for your crop. Use organic manure to improve uptake."
                    )
                return (
                    f"I do not have your soil {label} value yet. Open Soil scan and upload a soil report photo.\n"
                    "Your AO or KVK can confirm the right supplement and dose for your crop."
                )

    if any(k in low for k in ("crop", "grow", "sow", "seed", "which plant", "suitable")):
        soil_type = (scan or {}).get("soil_type") or (record or {}).get("soil_type") or ""
        prefix = f"Your soil type is {soil_type}. " if soil_type else ""
        return (
            prefix
            + "Use the Field section to run a crop match. It ranks crops for your soil, season, water source and priority.\n"
            "You can also ask your KVK which short-duration varieties suit your village this season."
        )

    if any(k in low for k in ("water", "irrigat", "moisture", "rain")):
        lines = [
            "Water advice:",
            "- Irrigate in the morning or evening, not in peak afternoon heat.",
            "- Use light and frequent watering instead of one heavy flood.",
            "- Mulch the soil to hold moisture and control weeds.",
        ]
        if "moisture" in readings:
            lines.insert(0, f"Your soil moisture is {_fmt(readings['moisture'])}% ({_interpret_level('moisture', readings['moisture'])}).")
        lines.append("Check the live forecast and Weather Planner in this app before planning sowing or spraying.")
        return "\n".join(lines)

    if any(k in low for k in ("pest", "disease", "insect", "worm", "fungus", "yellow", "wilt")):
        return (
            "For pests or disease:\n"
            "- Open the Field section and use the crop problem solver for likely causes.\n"
            "- Take a photo of the affected leaf or plant to your KVK or Rythu Bharosa Kendra before spraying.\n"
            "- Use only the pesticide the Agriculture Officer recommends for your crop, and follow the label."
        )

    if any(k in low for k in ("weather", "forecast", "temperature")):
        return (
            "Check the live weather on Home and use the Weather Planner to plan sowing and spraying. "
            "You can also turn on weather alert emails from the Notifications section."
        )

    if scan or record:
        details = []
        if scan:
            details.append(f"your latest soil {('report' if scan.get('kind') == 'report' else 'photo')}")
        if record:
            details.append("your last field record")
        return (
            "I have " + " and ".join(details) + ". Ask me about your soil report values, pH, organic carbon, "
            "N, P and K, fertiliser, water or which crop to plan. For example: “What does my soil report say?”"
        )
    return (
        "I can help with soil, crops, fertiliser and field work. Open Soil scan and upload a soil report photo, "
        "or add a soil photo if you do not have a report. Then ask me a question, for example: “What does my soil need?”"
    )
