"""Agricultural records and planner endpoints.

Endpoints (all require an authenticated, email-verified user):
  POST   /api/agriculture/records
  GET    /api/agriculture/records
  GET    /api/agriculture/records/<id>
  PUT    /api/agriculture/records/<id>
  DELETE /api/agriculture/records/<id>

  POST   /api/planner/tasks
  GET    /api/planner/tasks
  GET    /api/planner/tasks/export.ics
  PUT    /api/planner/tasks/<id>
  DELETE /api/planner/tasks/<id>

Every record is owned by its user. No soil-analysis or crop recommendation is
invented: the API only stores and returns validated user data. The structure is
ready for a future soil-analysis model.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, current_app, g, request
from pydantic import ValidationError

import db
from auth import auth_required, client_ip, iso
from extensions import api_error, api_ok, limiter
from models import (
    AgriculturalRecordCreate,
    AgriculturalRecordUpdate,
    PlannerTaskCreate,
    PlannerTaskUpdate,
    agricultural_record_document,
    planner_task_document,
    utcnow,
)
from validators import pydantic_error_dict, validate_iso_date, validate_object_id

agricultural_bp = Blueprint("agricultural", __name__, url_prefix="/api")


def _json_body() -> Optional[Dict[str, Any]]:
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def _validation_failed(exc: ValidationError):
    errors = pydantic_error_dict(exc)
    first = next(iter(errors.values()), "Validation failed.")
    return api_error(first, errors=errors, status=422, ok=False, error=first)


def _page_args() -> Tuple[int, int]:
    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 20))
    except (TypeError, ValueError) as exc:
        raise ValueError("page and per_page must be integers.") from exc
    if page < 1 or per_page < 1 or per_page > 100:
        raise ValueError("page must be >= 1 and per_page must be between 1 and 100.")
    return page, per_page


def serialize_record(record: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(record["_id"]),
        "record_name": record.get("record_name"),
        "field_name": record.get("field_name"),
        "soil_type": record.get("soil_type"),
        "village": record.get("village"),
        "district": record.get("district"),
        "latitude": record.get("latitude"),
        "longitude": record.get("longitude"),
        "soil_data": record.get("soil_data") or {},
        "crop_information": record.get("crop_information") or {},
        "submitted_at": iso(record.get("submitted_at")),
        "updated_at": iso(record.get("updated_at")),
        # A soil analysis model is not configured in this deployment, so no
        # recommendation is generated or shown.
        "analysis": None,
    }


def serialize_task(task: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(task["_id"]),
        "title": task.get("title"),
        "crop_name": task.get("crop_name"),
        "task_date": task.get("task_date"),
        "notes": task.get("notes"),
        "status": task.get("status"),
        "created_at": iso(task.get("created_at")),
        "updated_at": iso(task.get("updated_at")),
    }


# ------------------------------------------------------------ record CRUD
@agricultural_bp.post("/agriculture/records")
@limiter.limit("60 per hour")
@auth_required
def create_record():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = AgriculturalRecordCreate.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    document = agricultural_record_document(
        user_id=user["_id"],
        field_name=payload.field_name,
        record_name=payload.record_name,
        soil_type=payload.soil_type,
        village=payload.village,
        district=payload.district,
        latitude=payload.latitude,
        longitude=payload.longitude,
        soil_data=payload.soil_data,
        crop_information=payload.crop_information,
    )
    record_id = db.create_agricultural_record(document)
    db.add_activity(
        user["_id"],
        "field_created",
        "Field record created",
        client_ip(),
        {"record_id": str(record_id), "field_name": payload.field_name},
    )
    if payload.soil_data:
        db.add_activity(
            user["_id"],
            "soil_data_submitted",
            "Soil data submitted",
            client_ip(),
            {"record_id": str(record_id), "measurements": sorted(payload.soil_data.keys())},
        )
    record = db.find_agricultural_record(record_id, user["_id"])
    return api_ok({"record": serialize_record(record)}, message="Field record created.", status=201, ok=True)


@agricultural_bp.get("/agriculture/records")
@auth_required
def list_records():
    user = g.current_user
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    records, total = db.list_agricultural_records(user_id=user["_id"], page=page, per_page=per_page)
    return api_ok(
        {
            "records": [serialize_record(r) for r in records],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        },
        message="Field records retrieved.",
        ok=True,
    )


@agricultural_bp.get("/agriculture/records/<record_id>")
@auth_required
def get_record(record_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(record_id, "record id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    record = db.find_agricultural_record(oid, user["_id"])
    if not record:
        return api_error("Record not found.", status=404, ok=False, error="Record not found.")
    return api_ok({"record": serialize_record(record)}, message="Field record retrieved.", ok=True)


@agricultural_bp.put("/agriculture/records/<record_id>")
@limiter.limit("120 per hour")
@auth_required
def update_record(record_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(record_id, "record id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    existing = db.find_agricultural_record(oid, user["_id"])
    if not existing:
        return api_error("Record not found.", status=404, ok=False, error="Record not found.")
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = AgriculturalRecordUpdate.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    provided = payload.model_fields_set
    fields: Dict[str, Any] = {}
    for key in ("field_name", "record_name", "soil_type", "village", "district"):
        if key in provided:
            value = getattr(payload, key)
            if key != "record_name" and value is None:
                message = f"{key} cannot be empty."
                return api_error(message, errors={key: message}, status=422, ok=False, error=message)
            fields[key] = value
    if "latitude" in provided or "longitude" in provided:
        fields["latitude"] = payload.latitude
        fields["longitude"] = payload.longitude
    if "soil_data" in provided:
        fields["soil_data"] = payload.soil_data or {}
    if "crop_information" in provided:
        fields["crop_information"] = payload.crop_information or {}
    if "record_name" in fields and fields["record_name"] is None:
        fields["record_name"] = fields.get("field_name") or existing.get("field_name")

    updated = db.update_agricultural_record(oid, user["_id"], fields)
    if not updated:
        return api_error("Record not found.", status=404, ok=False, error="Record not found.")
    db.add_activity(
        user["_id"],
        "soil_data_submitted" if "soil_data" in fields else "record_updated",
        "Field record updated",
        client_ip(),
        {"record_id": str(oid), "fields": sorted(fields.keys())},
    )
    return api_ok({"record": serialize_record(updated)}, message="Field record updated.", ok=True)


@agricultural_bp.delete("/agriculture/records/<record_id>")
@auth_required
def delete_record(record_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(record_id, "record id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    if not db.delete_agricultural_record(oid, user["_id"]):
        return api_error("Record not found.", status=404, ok=False, error="Record not found.")
    db.add_activity(
        user["_id"], "record_deleted", "Field record deleted", client_ip(), {"record_id": str(oid)}
    )
    return api_ok({"deleted": True}, message="Field record deleted.", ok=True)


# ------------------------------------------------------------ planner CRUD
@agricultural_bp.post("/planner/tasks")
@limiter.limit("120 per hour")
@auth_required
def create_task():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = PlannerTaskCreate.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    user = g.current_user
    document = planner_task_document(
        user_id=user["_id"],
        title=payload.title,
        crop_name=payload.crop_name,
        task_date=payload.task_date,
        notes=payload.notes,
        status=payload.status,
    )
    task_id = db.create_planner_task(document)
    db.add_activity(
        user["_id"], "planner_updated", "Planner task created", client_ip(), {"task_id": str(task_id)}
    )
    task = db.find_planner_task(task_id, user["_id"])
    return api_ok({"task": serialize_task(task)}, message="Planner task created.", status=201, ok=True)


@agricultural_bp.get("/planner/tasks")
@auth_required
def list_tasks():
    user = g.current_user
    try:
        date_from = request.args.get("from_date")
        date_to = request.args.get("to_date")
        if date_from:
            date_from = validate_iso_date(date_from, "from_date")
        if date_to:
            date_to = validate_iso_date(date_to, "to_date")
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    tasks = db.list_planner_tasks(user["_id"], date_from=date_from, date_to=date_to)
    return api_ok({"tasks": [serialize_task(t) for t in tasks]}, message="Planner tasks retrieved.", ok=True)


def _ics_escape(value: Any) -> str:
    """Escape text for an iCalendar field (RFC 5545)."""
    text = str(value or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    return text.replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")


def _ics_line(line: str) -> str:
    """Fold one iCalendar line at 74 characters (the next line starts with a space)."""
    parts: List[str] = []
    while len(line) > 74:
        parts.append(line[:74])
        line = " " + line[74:]
    parts.append(line)
    return "\r\n".join(parts)


@agricultural_bp.get("/planner/tasks/export.ics")
@auth_required
def export_tasks_ics():
    """Download the saved crop calendar as an iCalendar (.ics) file."""
    user = g.current_user
    tasks = db.list_planner_tasks(user["_id"])
    # DTSTAMP must be the real UTC time (RFC 5545), not the Indian wall clock.
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines: List[str] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//VASUDHA//Crop Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:VASUDHA crop calendar",
    ]
    for task in tasks:
        if task.get("status") == "cancelled":
            continue
        raw_date = str(task.get("task_date") or "").replace("-", "")
        if len(raw_date) != 8 or not raw_date.isdigit():
            continue
        details: List[str] = []
        if task.get("crop_name"):
            details.append("Crop: " + str(task.get("crop_name")))
        if task.get("notes"):
            details.append(str(task.get("notes")))
        details.append("Status: " + str(task.get("status") or "planned"))
        lines += [
            "BEGIN:VEVENT",
            f"UID:{task.get('_id')}@vasudha",
            f"DTSTAMP:{stamp}",
            f"DTSTART;VALUE=DATE:{raw_date}",
            f"SUMMARY:{_ics_escape(task.get('title') or 'Field task')}",
            f"DESCRIPTION:{_ics_escape(chr(10).join(details))}",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    body = "\r\n".join(_ics_line(line) for line in lines) + "\r\n"
    response = current_app.response_class(body, mimetype="text/calendar; charset=utf-8")
    response.headers["Content-Disposition"] = 'attachment; filename="vasudha_crop_calendar.ics"'
    response.headers["Cache-Control"] = "no-store"
    return response


@agricultural_bp.put("/planner/tasks/<task_id>")
@limiter.limit("120 per hour")
@auth_required
def update_task(task_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(task_id, "task id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    if not db.find_planner_task(oid, user["_id"]):
        return api_error("Task not found.", status=404, ok=False, error="Task not found.")
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = PlannerTaskUpdate.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    fields = {key: getattr(payload, key) for key in payload.model_fields_set}
    if "title" in fields and fields["title"] is None:
        message = "Title cannot be empty."
        return api_error(message, status=422, ok=False, error=message)
    if "status" in fields and fields["status"] is None:
        message = "Status cannot be empty."
        return api_error(message, status=422, ok=False, error=message)
    updated = db.update_planner_task(oid, user["_id"], fields)
    if not updated:
        return api_error("Task not found.", status=404, ok=False, error="Task not found.")
    db.add_activity(
        user["_id"], "planner_updated", "Planner task updated", client_ip(), {"task_id": str(oid)}
    )
    return api_ok({"task": serialize_task(updated)}, message="Planner task updated.", ok=True)


@agricultural_bp.delete("/planner/tasks/<task_id>")
@auth_required
def delete_task(task_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(task_id, "task id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    if not db.delete_planner_task(oid, user["_id"]):
        return api_error("Task not found.", status=404, ok=False, error="Task not found.")
    db.add_activity(
        user["_id"], "planner_updated", "Planner task deleted", client_ip(), {"task_id": str(oid)}
    )
    return api_ok({"deleted": True}, message="Planner task deleted.", ok=True)
