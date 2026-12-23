"""Agricultural report generation, storage and secure downloads.

Endpoints (authenticated users only):
  POST /api/reports/generate
  GET  /api/reports
  GET  /api/reports/<id>
  GET  /api/reports/<id>/download

Reports are built only from validated user records and, when available, live
Open-Meteo data. No agricultural recommendation is invented. PDF files are
written with a small built-in PDF writer (no extra dependency) into
UPLOAD_FOLDER/reports/<user_id>/<report_id>.pdf.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from bson import ObjectId
from flask import Blueprint, current_app, g, request, send_file
from pydantic import ValidationError

import db
import weather
from auth import auth_required, client_ip, iso
from extensions import api_error, api_ok, limiter
from models import ReportGeneratePayload, utcnow
from validators import pydantic_error_dict, validate_object_id

reports_bp = Blueprint("reports", __name__, url_prefix="/api/reports")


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
    if include_data:
        data["report_data"] = report.get("report_data") or {}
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


def _build_report_data(report_type: str, user: Dict[str, Any], record: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    now = utcnow().isoformat()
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
        data["analysis"] = {
            "available": False,
            "note": "No soil-analysis model is configured in this deployment.",
        }
    elif report_type == "soil_weather" and record:
        data["record"] = _record_summary(record)
        data["weather"] = _weather_section(record)
        data["analysis"] = {
            "available": False,
            "note": "No soil-analysis model is configured in this deployment.",
        }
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
        f"Generated: {generated_at.isoformat()}",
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
