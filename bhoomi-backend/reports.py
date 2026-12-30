"""Agricultural report generation, storage and secure downloads.

Endpoints (authenticated users only):
  POST   /api/reports/generate
  POST   /api/reports/email
  GET    /api/reports
  GET    /api/reports/<id>
  GET    /api/reports/<id>/download
  GET    /api/reports/schedule
  PUT    /api/reports/schedule
  DELETE /api/reports/schedule

Reports are built only from validated user records and, when available, live
Open-Meteo data. No agricultural recommendation is invented. PDF files are
written with a small built-in PDF writer (no extra dependency) into
UPLOAD_FOLDER/reports/<user_id>/<report_id>.pdf.
"""
from __future__ import annotations

import logging
import os
import socket
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, current_app, g, request, send_file
from pydantic import ValidationError

import ai_service
import db
import email_service
import weather
from auth import auth_required, client_ip, iso
from extensions import api_error, api_ok, limiter
from models import ReportEmailPayload, ReportGeneratePayload, ReportSchedulePayload, utcnow
from store import ObjectId
from validators import pydantic_error_dict, validate_object_id

reports_bp = Blueprint("reports", __name__, url_prefix="/api/reports")
logger = logging.getLogger("bhoomi.reports")

REPORT_SCHEDULE_LOCK_KEY = "report-schedule-cycle"
REPORT_SCHEDULE_HOUR_IST = 1  # 01:00 Indian Standard Time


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


# ------------------------------------------------------------- PDF writer
def _pdf_escape(text: Any) -> str:
    clean = str(text).encode("latin-1", "replace").decode("latin-1")
    return clean.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _wrap_line(line: str, width: int = 95) -> List[str]:
    text = str(line)
    if len(text) <= width:
        return [text]
    out: List[str] = []
    while len(text) > width:
        cut = text.rfind(" ", 0, width)
        if cut <= 30:
            cut = width
        out.append(text[:cut].rstrip())
        text = text[cut:].lstrip()
    if text:
        out.append(text)
    return out


def build_pdf(title: str, lines: List[str]) -> bytes:
    """Create a small, valid PDF document with Helvetica text."""
    wrapped: List[str] = []
    for line in lines:
        wrapped.extend(_wrap_line(str(line)))

    chunks: List[List[str]] = []
    index = 0
    first = True
    while index < len(wrapped) or first:
        capacity = 46 if first else 54
        chunks.append(wrapped[index : index + capacity])
        index += capacity
        first = False
        if index >= len(wrapped) and not first:
            break
    if not chunks:
        chunks = [[]]

    page_count = len(chunks)
    kids = " ".join(f"{5 + 2 * i} 0 R" for i in range(page_count))
    objects: List[bytes] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {page_count} >>".encode("ascii"),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    ]
    for page_index, chunk in enumerate(chunks):
        content_obj = 5 + 2 * page_index + 1
        objects.append(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
                f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
                f"/Contents {content_obj} 0 R >>"
            ).encode("ascii")
        )
        ops: List[str] = []
        y = 800
        if page_index == 0:
            ops.append(f"BT /F2 16 Tf 50 {y} Td ({_pdf_escape(title)}) Tj ET")
            y -= 30
        ops.append(f"BT /F1 10 Tf 50 {y} Td 14 TL")
        for line in chunk:
            ops.append(f"({_pdf_escape(line)}) Tj T*")
        ops.append("ET")
        stream = "\n".join(ops).encode("latin-1", "replace")
        objects.append(
            f"<< /Length {len(stream)} >>\nstream\n".encode("ascii") + stream + b"\nendstream"
        )

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: List[int] = [0]
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode("ascii") + body + b"\nendobj\n"
    xref_pos = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode("ascii")
    out += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        out += f"{offset:010d} 00000 n \n".encode("ascii")
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n"
    ).encode("ascii")
    return bytes(out)


def _flatten(prefix: str, value: Any, out: List[str], depth: int = 0) -> None:
    if depth > 6:
        out.append(f"{prefix}: ...")
        return
    if isinstance(value, dict):
        if not value:
            out.append(f"{prefix}: (none)")
            return
        for key, child in value.items():
            _flatten(f"{prefix}.{key}" if prefix else str(key), child, out, depth + 1)
    elif isinstance(value, list):
        if not value:
            out.append(f"{prefix}: (none)")
            return
        for i, child in enumerate(value):
            _flatten(f"{prefix}[{i}]", child, out, depth + 1)
    else:
        out.append(f"{prefix}: {'N/A' if value is None else value}")


# ------------------------------------------------------------- file paths
def _upload_root() -> Path:
    return Path(current_app.config["SETTINGS"].upload_folder).resolve()


def _reports_root() -> Path:
    root = (_upload_root() / "reports").resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _resolve_report_path(file_path: str) -> Optional[Path]:
    """Resolve a stored report path and guarantee it stays inside reports root."""
    if not isinstance(file_path, str) or not file_path:
        return None
    root = _reports_root()
    upload_root = _upload_root()
    try:
        candidate = (upload_root / file_path).resolve()
    except (OSError, ValueError):
        return None
    if not candidate.is_relative_to(root):
        return None
    return candidate


def serialize_report(report: Dict[str, Any], include_data: bool = False) -> Dict[str, Any]:
    report_id = str(report["_id"])
    data: Dict[str, Any] = {
        "id": report_id,
        "report_type": report.get("report_type"),
        "status": report.get("status"),
        "generated_at": iso(report.get("generated_at")),
        "has_file": bool(report.get("file_path")),
        "download_url": f"/api/reports/{report_id}/download",
    }
    report_data = report.get("report_data") or {}
    analysis = report_data.get("analysis") if isinstance(report_data, dict) else None
    if isinstance(analysis, dict) and analysis:
        # Small AI analysis block so the Reports tab can show it without the full PDF data.
        data["analysis"] = analysis
    if include_data:
        data["report_data"] = report_data
    return data


# -------------------------------------------------------------- generation
def _record_summary(record: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "record_id": str(record["_id"]),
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
    }


def _weather_section(record: Dict[str, Any]) -> Dict[str, Any]:
    lat, lon = record.get("latitude"), record.get("longitude")
    if lat is None or lon is None:
        return {"available": False, "reason": "Coordinates are not saved for this field."}
    try:
        data = weather.fetch_forecast(float(lat), float(lon), days=3)
    except weather.WeatherError as exc:
        return {"available": False, "reason": str(exc)}
    return {
        "available": True,
        "source": "Open-Meteo",
        "current": data.get("current") or {},
        "daily": data.get("daily") or {},
        "risks": weather.risks_from_forecast(data),
    }


def _report_analysis(report_type: str, data: Dict[str, Any]) -> Dict[str, Any]:
    """Add a short AI analysis to a report. Never fails the report itself."""
    settings = current_app.config["SETTINGS"]
    if not ai_service.ai_configured(settings):
        return {"available": False, "note": "No soil-analysis model is configured in this deployment."}
    try:
        result = ai_service.analyze_report(settings, report_type, data)
        return {"available": True, **result}
    except ai_service.AIServiceError as exc:
        logger.warning("Report AI analysis failed: %s", str(exc)[:200])
        return {"available": False, "note": "AI analysis is not available right now."}
    except Exception as exc:  # defensive: AI must never break report generation
        logger.warning("Report AI analysis error: %s", type(exc).__name__)
        return {"available": False, "note": "AI analysis is not available right now."}


def _build_report_data(report_type: str, user: Dict[str, Any], record: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    now = iso(utcnow())
    base_user = {
        "name": user.get("full_name"),
        "village": user.get("village"),
        "district": user.get("district"),
    }
    data: Dict[str, Any] = {
        "report_type": report_type,
        "generated_at": now,
        "user": base_user,
    }
    if report_type == "field_summary" and record:
        data["record"] = _record_summary(record)
    elif report_type == "soil_weather" and record:
        data["record"] = _record_summary(record)
        data["weather"] = _weather_section(record)
    elif report_type == "account_overview":
        records, total = db.list_agricultural_records(user_id=user["_id"], page=1, per_page=100)
        _, report_total = db.list_reports(user_id=user["_id"], page=1, per_page=1)
        subscriptions = db.get_user_subscriptions(user["_id"])
        tasks = db.list_planner_tasks(user["_id"])
        data["summary"] = {
            "field_records": total,
            "reports_generated": report_total,
            "planner_tasks": len(tasks),
            "alert_subscriptions": [
                {
                    "emails": list(sub.get("emails") or []),
                    "village": sub.get("village"),
                    "district": sub.get("district"),
                    "is_active": bool(sub.get("is_active")),
                }
                for sub in subscriptions
            ],
        }
        data["fields"] = [_record_summary(item) for item in records]
    data["analysis"] = _report_analysis(report_type, data)
    return data


@reports_bp.post("/generate")
@limiter.limit("20 per hour")
@auth_required
def generate_report():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ReportGeneratePayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    record: Optional[Dict[str, Any]] = None
    if payload.record_id:
        oid = validate_object_id(payload.record_id, "record_id")
        record = db.find_agricultural_record(oid, user["_id"])
        if not record:
            return api_error("Record not found.", status=404, ok=False, error="Record not found.")

    report_data = _build_report_data(payload.report_type, user, record)
    report_id = ObjectId()
    generated_at = utcnow()
    lines: List[str] = [
        f"Generated: {iso(generated_at)}",
        f"Report type: {payload.report_type}",
        "",
    ]
    flat: List[str] = []
    _flatten("", report_data, flat)
    lines.extend(flat)

    pdf_bytes = build_pdf("Bhoomi Agricultural Report", lines)
    reports_root = _reports_root()
    user_dir = (reports_root / str(user["_id"])).resolve()
    if not user_dir.is_relative_to(reports_root):
        return api_error("Report could not be saved.", status=500, ok=False)
    user_dir.mkdir(parents=True, exist_ok=True)
    target = (user_dir / f"{report_id}.pdf").resolve()
    if not target.is_relative_to(reports_root):
        return api_error("Report could not be saved.", status=500, ok=False)
    try:
        target.write_bytes(pdf_bytes)
        try:
            target.chmod(0o600)
        except OSError:
            pass
    except OSError:
        return api_error("Report file could not be written.", status=500, ok=False)

    relative_path = f"reports/{user['_id']}/{report_id}.pdf"
    document = {
        "_id": report_id,
        "user_id": user["_id"],
        "report_type": payload.report_type,
        "report_data": report_data,
        "generated_at": generated_at,
        "file_path": relative_path,
        "status": "completed",
    }
    db.create_report(document)
    db.add_activity(
        user["_id"],
        "report_generated",
        "Agricultural report generated",
        client_ip(),
        {"report_id": str(report_id), "report_type": payload.report_type},
    )
    return api_ok({"report": serialize_report(document, include_data=True)}, message="Report generated.", status=201, ok=True)


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    return (local[:2] + "***@" + domain) if local else "***@" + domain


@reports_bp.post("/email")
@limiter.limit("20 per hour")
@auth_required
def email_report():
    """Email a user-written report message about the web app to TeamVasudha."""
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ReportEmailPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    settings = current_app.config["SETTINGS"]
    recipient = (
        str(settings.support_email or "").strip()
        or str(settings.smtp_from_email or "").strip()
    ).lower()
    if not recipient:
        message = "The TeamVasudha inbox is not configured."
        return api_error(message, status=503, ok=False, error=message)
    user_email = str(user.get("normalized_email") or user.get("email") or "").strip().lower()
    name = str(user.get("full_name") or "Farmer").strip() or "Farmer"
    subject = payload.subject or f"VASUDHA report from {name}"
    provider = "smtp" if email_service.email_configured(settings) else "none"
    sender = email_service.sender_header(settings)
    try:
        result = email_service.send_report_email(
            recipient,
            subject,
            payload.message,
            name=name,
            village=user.get("village") or "",
            district=user.get("district") or "",
            reply_to=user_email or None,
        )
    except Exception as exc:  # defensive: provider code must never raise
        current_app.logger.warning("Report email error: %s", type(exc).__name__)
        result = email_service.EmailResult(False, "Email sending failed.")

    now = utcnow()
    try:
        db.add_notification_log(
            {
                "user_id": user["_id"],
                "recipient": recipient,
                "notification_type": "email",
                "provider": provider,
                "message_type": "report_email",
                "status": "sent" if result.ok else "failed",
                "title": "Report email",
                "subject": subject,
                "message": payload.message[:2000],
                "alert_type": "report",
                "village": user.get("village") or "",
                "sender": sender,
                "reply_to": user_email,
                "provider_message_id": result.message_id,
                "created_at": now,
                "delivered_at": now if result.ok else None,
                "failure_reason": None if result.ok else str(result.detail)[:300],
            }
        )
    except Exception:  # logging must never break a send path
        current_app.logger.warning("Could not write notification log.")

    db.add_activity(
        user["_id"],
        "report_email_sent" if result.ok else "report_email_failed",
        "Report email sent" if result.ok else "Report email failed",
        client_ip(),
        {"sent": bool(result.ok), "subject": subject[:120]},
    )
    if result.ok:
        message = "Report sent to TeamVasudha."
    else:
        message = "Report email could not be sent. " + str(result.detail)
    return api_ok(
        {
            "sent": bool(result.ok),
            "recipient": _mask_email(recipient),
            "subject": subject,
        },
        message=message[:320],
        ok=bool(result.ok),
    )


# ------------------------------------------------- scheduled report emails
def schedule_next_run(now: datetime, frequency: str, day_of_week: int = 0) -> datetime:
    """Next 01:00 IST that matches the schedule, always after ``now``."""
    base = now.astimezone(timezone.utc)
    target = base.replace(hour=REPORT_SCHEDULE_HOUR_IST, minute=0, second=0, microsecond=0)
    if frequency == "weekly":
        target += timedelta(days=(int(day_of_week) - base.weekday()) % 7)
        if target <= base:
            target += timedelta(days=7)
        return target
    if target <= base:
        target += timedelta(days=1)
    return target


def serialize_schedule(schedule: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not schedule:
        return None
    return {
        "frequency": schedule.get("frequency"),
        "day_of_week": schedule.get("day_of_week"),
        "is_active": bool(schedule.get("is_active")),
        "next_run_at": iso(schedule.get("next_run_at")),
        "last_sent_at": iso(schedule.get("last_sent_at")),
    }


@reports_bp.get("/schedule")
@auth_required
def get_report_schedule():
    schedule = db.get_report_schedule(g.current_user["_id"])
    return api_ok(
        {"schedule": serialize_schedule(schedule)}, message="Report schedule retrieved.", ok=True
    )


@reports_bp.put("/schedule")
@limiter.limit("30 per hour")
@auth_required
def set_report_schedule():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ReportSchedulePayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    user = g.current_user
    now = utcnow()
    frequency = payload.frequency
    day_of_week = payload.day_of_week if frequency == "weekly" else 0
    schedule = db.upsert_report_schedule(
        user["_id"],
        {
            "frequency": frequency,
            "day_of_week": day_of_week,
            "is_active": True,
            "next_run_at": schedule_next_run(now, frequency, day_of_week),
        },
    )
    db.add_activity(
        user["_id"],
        "report_schedule_updated",
        "Report schedule updated",
        client_ip(),
        {"frequency": frequency, "day_of_week": day_of_week},
    )
    return api_ok(
        {"schedule": serialize_schedule(schedule)}, message="Report schedule saved.", ok=True
    )


@reports_bp.delete("/schedule")
@auth_required
def clear_report_schedule():
    user = g.current_user
    removed = db.delete_report_schedule(user["_id"])
    if removed:
        db.add_activity(
            user["_id"], "report_schedule_removed", "Report schedule removed", client_ip(), None
        )
    message = "Report schedule stopped." if removed else "No report schedule was set."
    return api_ok({"removed": bool(removed)}, message=message, ok=True)


@reports_bp.get("")
@auth_required
def list_reports():
    user = g.current_user
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    reports, total = db.list_reports(user_id=user["_id"], page=page, per_page=per_page)
    return api_ok(
        {
            "reports": [serialize_report(r) for r in reports],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        },
        message="Reports retrieved.",
        ok=True,
    )


@reports_bp.get("/<report_id>")
@auth_required
def get_report(report_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(report_id, "report id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    report = db.find_report(oid, user["_id"])
    if not report:
        return api_error("Report not found.", status=404, ok=False, error="Report not found.")
    return api_ok({"report": serialize_report(report, include_data=True)}, message="Report retrieved.", ok=True)


@reports_bp.get("/<report_id>/download")
@auth_required
def download_report(report_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(report_id, "report id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    report = db.find_report(oid, user["_id"])
    if not report:
        return api_error("Report not found.", status=404, ok=False, error="Report not found.")
    target = _resolve_report_path(report.get("file_path") or "")
    if target is None or not target.is_file():
        return api_error("Report file not found.", status=404, ok=False, error="Report file not found.")
    response = send_file(
        target,
        mimetype="application/pdf",
        as_attachment=True,
        download_name=f"bhoomi_{report.get('report_type', 'report')}_{oid}.pdf",
        max_age=0,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


def _schedule_message(user: Dict[str, Any], frequency: str) -> str:
    """The short account summary sent by a scheduled report."""
    data = _build_report_data("account_overview", user, None)
    summary = data.get("summary") or {}
    tasks = db.list_planner_tasks(user["_id"])
    planned = sum(1 for task in tasks if task.get("status") == "planned")
    done = sum(1 for task in tasks if task.get("status") == "done")
    name = str(user.get("full_name") or "Farmer").strip() or "Farmer"
    lines = [
        f"Hello {name},",
        "",
        f"This is your {frequency} VASUDHA report.",
        "",
        f"Saved fields: {summary.get('field_records', 0)}",
        f"Reports generated: {summary.get('reports_generated', 0)}",
        f"Planner tasks: {len(tasks)} ({planned} planned, {done} done)",
    ]
    active = [sub for sub in summary.get("alert_subscriptions") or [] if sub.get("is_active")]
    if active:
        first = active[0]
        place = ", ".join(part for part in (first.get("village"), first.get("district")) if part)
        emails = first.get("emails") or []
        lines.append(
            f"Weather alerts: on for {place or 'your place'} "
            f"({len(emails)} email{'s' if len(emails) != 1 else ''})"
        )
    else:
        lines.append("Weather alerts: not set up yet")
    app_url = current_app.config["SETTINGS"].frontend_url.rstrip("/") + "/bhoomi.html"
    lines += ["", f"Open VASUDHA for the full reports: {app_url}"]
    return "\n".join(lines)


def run_report_cycle(app: Any = None) -> Dict[str, Any]:
    """Email every due report schedule and move it to its next run.

    A saved lease keeps one worker in charge of the cycle at a time.
    """
    if app is None:
        app = current_app._get_current_object()
    with app.app_context():
        settings = app.config["SETTINGS"]
        owner = f"{socket.gethostname()}:{os.getpid()}:{threading.get_ident()}"
        if not db.acquire_lock(REPORT_SCHEDULE_LOCK_KEY, owner, 600):
            return {"skipped": True, "sent": 0, "failed": 0}
        sent = failed = 0
        try:
            now = utcnow()
            for schedule in db.due_report_schedules(now):
                frequency = str(schedule.get("frequency") or "daily")
                day_of_week = int(schedule.get("day_of_week") or 0)
                fields: Dict[str, Any] = {
                    "next_run_at": schedule_next_run(now, frequency, day_of_week)
                }
                user = db.find_user_by_id(schedule.get("user_id"))
                recipient = (
                    str((user or {}).get("normalized_email") or (user or {}).get("email") or "")
                    .strip()
                    .lower()
                )
                if not user or not recipient:
                    db.update_report_schedule(schedule["_id"], {**fields, "is_active": False})
                    continue
                name = str(user.get("full_name") or "Farmer").strip() or "Farmer"
                subject = f"VASUDHA {frequency} report for {name}"
                message = _schedule_message(user, frequency)
                provider = "smtp" if email_service.email_configured(settings) else "none"
                sender = email_service.sender_header(settings)
                try:
                    result = email_service.send_report_email(
                        recipient,
                        subject,
                        message,
                        name=name,
                        village=user.get("village") or "",
                        district=user.get("district") or "",
                    )
                except Exception as exc:  # defensive: provider code must never raise
                    app.logger.warning("Scheduled report error: %s", type(exc).__name__)
                    result = email_service.EmailResult(False, "Email sending failed.")
                try:
                    db.add_notification_log(
                        {
                            "user_id": user["_id"],
                            "recipient": recipient,
                            "notification_type": "email",
                            "provider": provider,
                            "message_type": "report_scheduled",
                            "status": "sent" if result.ok else "failed",
                            "title": "Scheduled report",
                            "subject": subject,
                            "message": message[:2000],
                            "alert_type": "report",
                            "village": user.get("village") or "",
                            "sender": sender,
                            "provider_message_id": result.message_id,
                            "created_at": now,
                            "delivered_at": now if result.ok else None,
                            "failure_reason": None if result.ok else str(result.detail)[:300],
                        }
                    )
                except Exception:
                    app.logger.warning("Could not write scheduled report log.")
                if result.ok:
                    sent += 1
                    fields["last_sent_at"] = now
                else:
                    failed += 1
                db.add_activity(
                    user["_id"],
                    "report_schedule_sent" if result.ok else "report_schedule_failed",
                    "Scheduled report sent" if result.ok else "Scheduled report failed",
                    None,
                    {"frequency": frequency},
                )
                db.update_report_schedule(schedule["_id"], fields)
        finally:
            db.release_lock(REPORT_SCHEDULE_LOCK_KEY, owner)
        return {"skipped": False, "sent": sent, "failed": failed}
