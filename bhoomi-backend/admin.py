"""Administrator endpoints (role-based access, JWT bearer authentication).

  POST /api/admin/login
  GET  /api/admin/users
  GET  /api/admin/users/<id>
  PUT  /api/admin/users/<id>/status
  GET  /api/admin/login-history
  GET  /api/admin/failed-logins
  GET  /api/admin/activity
  GET  /api/admin/alert-subscriptions
  GET  /api/admin/notifications
  GET  /api/admin/search-logs
  GET  /api/admin/agriculture-records
  GET  /api/admin/reports
  POST /api/admin/run-alerts

No admin token is ever accepted from URL query parameters. Admin actions are
recorded in the activity log.
"""
from __future__ import annotations

from datetime import timedelta
from typing import Any, Dict, Optional, Tuple

from flask import Blueprint, current_app, g, request
from flask_jwt_extended import create_access_token, decode_token
from pydantic import ValidationError

import db
import notifications
from auth import admin_required, client_ip, iso, public_user
from extensions import api_error, api_ok, limiter
from models import AdminLoginPayload, AdminUserStatusPayload, utcnow
from security import (
    describe_device,
    hash_token_sha256,
    sanitize_user_agent,
    verify_password,
)
from validators import pydantic_error_dict, validate_object_id

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")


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


def _pagination(page: int, per_page: int, total: int) -> Dict[str, int]:
    return {
        "page": page,
        "per_page": per_page,
        "total": total,
        "pages": (total + per_page - 1) // per_page,
    }


def _serialize_login_log(log: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(log["_id"]),
        "user_id": str(log["user_id"]) if log.get("user_id") else None,
        "login_time": iso(log.get("login_time")),
        "logout_time": iso(log.get("logout_time")),
        "login_status": log.get("login_status"),
        "ip_address": log.get("ip_address"),
        "user_agent": log.get("user_agent"),
        "device_information": log.get("device_information") or {},
        "session_id": str(log["session_id"]) if log.get("session_id") else None,
        "failure_reason": log.get("failure_reason"),
    }


def _serialize_activity(log: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(log["_id"]),
        "user_id": str(log.get("user_id")) if log.get("user_id") else None,
        "activity_type": log.get("activity_type"),
        "activity_description": log.get("activity_description"),
        "timestamp": iso(log.get("timestamp")),
        "ip_address": log.get("ip_address"),
        "metadata": log.get("metadata") or {},
    }


def _serialize_search_log(log: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(log["_id"]),
        "user_id": str(log["user_id"]) if log.get("user_id") else None,
        "session_id": log.get("session_id"),
        "search_query": log.get("search_query"),
        "location": log.get("location"),
        "event_type": log.get("event_type"),
        "timestamp": iso(log.get("timestamp")),
        "metadata": log.get("metadata") or {},
    }


def _serialize_notification(log: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(log["_id"]),
        "user_id": str(log["user_id"]) if log.get("user_id") else None,
        "recipient": log.get("recipient"),
        "notification_type": log.get("notification_type"),
        "provider": log.get("provider"),
        "message_type": log.get("message_type"),
        "status": log.get("status"),
        "provider_message_id": log.get("provider_message_id"),
        "created_at": iso(log.get("created_at")),
        "delivered_at": iso(log.get("delivered_at")),
        "failure_reason": log.get("failure_reason"),
    }


def _serialize_subscription(sub: Dict[str, Any]) -> Dict[str, Any]:
    data = notifications.serialize_subscription(sub)
    data["user_id"] = str(sub.get("user_id")) if sub.get("user_id") else None
    return data


# ------------------------------------------------------------------ login
@admin_bp.post("/login")
@limiter.limit("10 per minute")
def admin_login():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = AdminLoginPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    settings = current_app.config["SETTINGS"]
    raw_agent = request.headers.get("User-Agent")
    device = describe_device(raw_agent)
    agent = sanitize_user_agent(raw_agent)
    ip = client_ip()
    generic = "Invalid email or password."

    user = db.find_user_by_email(payload.email)
    if not user or user.get("role") != "admin":
        db.add_login_log(
            user_id=user["_id"] if user else None,
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="invalid_admin_credentials",
        )
        return api_error(generic, status=401, ok=False, error=generic)

    locked_until = user.get("locked_until")
    if locked_until and locked_until > utcnow():
        db.add_login_log(
            user_id=user["_id"],
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="account_locked",
        )
        message = "Too many failed attempts. Try again later."
        return api_error(message, status=429, ok=False, error=message)

    valid, _ = verify_password(payload.password, user.get("password_hash"))
    if not valid:
        db.record_failed_login(user["_id"], settings.login_max_attempts, settings.lockout_minutes)
        db.add_login_log(
            user_id=user["_id"],
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="invalid_admin_credentials",
        )
        return api_error(generic, status=401, ok=False, error=generic)

    if (
        not user.get("is_active")
        or user.get("account_status") != "active"
        or not user.get("is_email_verified")
    ):
        db.add_login_log(
            user_id=user["_id"],
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="admin_account_inactive",
        )
        message = "Administrator account is not active."
        return api_error(message, status=403, ok=False, error=message)

    db.set_last_login(user["_id"])
    expires_at = utcnow() + timedelta(minutes=settings.access_token_expires_minutes)
    session_id = db.create_session(user["_id"], expires_at, device)
    access_token = create_access_token(
        identity=str(user["_id"]),
        additional_claims={
            "role": "admin",
            "scope": "admin",
            "sid": str(session_id),
        },
        expires_delta=timedelta(minutes=settings.access_token_expires_minutes),
    )
    try:
        jti = decode_token(access_token).get("jti")
    except Exception:  # pragma: no cover - defensive
        jti = None
    if jti:
        db.set_session_token(session_id, jti, hash_token_sha256(access_token))
    db.add_login_log(
        user_id=user["_id"],
        login_status="success",
        ip_address=ip,
        user_agent=agent,
        device_information=device,
        session_id=session_id,
    )
    db.add_activity(user["_id"], "admin_login", "Administrator signed in", ip)
    refreshed = db.find_user_by_id(user["_id"]) or user
    return api_ok(
        {
            "access_token": access_token,
            "token_type": "Bearer",
            "expires_in": settings.access_token_expires_minutes * 60,
            "user": public_user(refreshed),
        },
        message="Administrator signed in.",
        ok=True,
    )


# ------------------------------------------------------------------ users
@admin_bp.get("/users")
@admin_required
def admin_list_users():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    role = request.args.get("role")
    if role and role not in ("user", "admin"):
        return api_error("Invalid role filter.", status=422, ok=False)
    status_filter = request.args.get("status")
    if status_filter and status_filter not in ("active", "suspended", "disabled"):
        return api_error("Invalid status filter.", status=422, ok=False)

    users, total = db.list_users(page=page, per_page=per_page, account_status=status_filter, role=role)
    items = []
    for user in users:
        safe = public_user(user) or {}
        safe["failed_login_attempts"] = user.get("failed_login_attempts", 0)
        safe["locked_until"] = iso(user.get("locked_until"))
        items.append(safe)
    return api_ok(
        {"users": items, "pagination": _pagination(page, per_page, total)},
        message="Users retrieved.",
        ok=True,
    )


@admin_bp.get("/users/<user_id>")
@admin_required
def admin_get_user(user_id: str):
    try:
        oid = validate_object_id(user_id, "user id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    user = db.find_safe_user_by_id(oid)
    if not user:
        return api_error("User not found.", status=404, ok=False, error="User not found.")
    safe = public_user(user) or {}
    safe["failed_login_attempts"] = user.get("failed_login_attempts", 0)
    safe["locked_until"] = iso(user.get("locked_until"))
    logins, login_total = db.list_login_logs(user_id=oid, page=1, per_page=10)
    activity, activity_total = db.list_activity(user_id=oid, page=1, per_page=10)
    return api_ok(
        {
            "user": safe,
            "recent_logins": [_serialize_login_log(log) for log in logins],
            "recent_activity": [_serialize_activity(log) for log in activity],
            "totals": {"logins": login_total, "activity": activity_total},
        },
        message="User retrieved.",
        ok=True,
    )


@admin_bp.put("/users/<user_id>/status")
@limiter.limit("60 per hour")
@admin_required
def admin_update_user_status(user_id: str):
    try:
        oid = validate_object_id(user_id, "user id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    admin = g.current_user
    if oid == admin["_id"]:
        message = "You cannot change your own account status."
        return api_error(message, status=400, ok=False, error=message)
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = AdminUserStatusPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    target = db.find_safe_user_by_id(oid)
    if not target:
        return api_error("User not found.", status=404, ok=False, error="User not found.")
    if target.get("role") == "admin" and payload.account_status != "active":
        message = "Administrator accounts cannot be suspended or disabled here."
        return api_error(message, status=403, ok=False, error=message)

    is_active = (
        bool(payload.is_active)
        if payload.is_active is not None
        else payload.account_status == "active"
    )
    updated = db.set_user_status(oid, payload.account_status, is_active)
    if not updated:
        return api_error("User not found.", status=404, ok=False, error="User not found.")
    if not is_active or payload.account_status != "active":
        sessions = db.list_active_sessions(oid)
        db.revoke_all_sessions(oid)
        db.mark_logout_logs([s["_id"] for s in sessions])
    db.add_activity(
        admin["_id"],
        "admin_user_status_changed",
        "Administrator changed an account status",
        client_ip(),
        {
            "target_user_id": str(oid),
            "account_status": payload.account_status,
            "is_active": is_active,
        },
    )
    return api_ok(
        {
            "user": {
                "id": str(oid),
                "account_status": updated.get("account_status"),
                "is_active": bool(updated.get("is_active")),
            }
        },
        message="Account status updated.",
        ok=True,
    )


# --------------------------------------------------------- monitoring
@admin_bp.get("/login-history")
@admin_required
def admin_login_history():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    logs, total = db.list_login_logs(
        user_id=request.args.get("user_id"),
        login_status=request.args.get("status"),
        page=page,
        per_page=per_page,
    )
    return api_ok(
        {
            "login_history": [_serialize_login_log(log) for log in logs],
            "pagination": _pagination(page, per_page, total),
        },
        message="Login history retrieved.",
        ok=True,
    )


@admin_bp.get("/failed-logins")
@admin_required
def admin_failed_logins():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    logs, total = db.list_login_logs(
        user_id=request.args.get("user_id"), login_status="failed", page=page, per_page=per_page
    )
    return api_ok(
        {
            "failed_logins": [_serialize_login_log(log) for log in logs],
            "pagination": _pagination(page, per_page, total),
        },
        message="Failed logins retrieved.",
        ok=True,
    )


@admin_bp.get("/activity")
@admin_required
def admin_activity():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    logs, total = db.list_activity(
        user_id=request.args.get("user_id"),
        activity_type=request.args.get("activity_type"),
        page=page,
        per_page=per_page,
    )
    return api_ok(
        {
            "activity": [_serialize_activity(log) for log in logs],
            "pagination": _pagination(page, per_page, total),
        },
        message="Activity history retrieved.",
        ok=True,
    )


@admin_bp.get("/alert-subscriptions")
@admin_required
def admin_alert_subscriptions():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    subs, total = db.list_alert_subscriptions(page=page, per_page=per_page)
    return api_ok(
        {
            "subscriptions": [_serialize_subscription(sub) for sub in subs],
            "pagination": _pagination(page, per_page, total),
        },
        message="Alert subscriptions retrieved.",
        ok=True,
    )


@admin_bp.get("/notifications")
@admin_required
def admin_notifications():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    logs, total = db.list_notification_logs(page=page, per_page=per_page)
    return api_ok(
        {
            "notifications": [_serialize_notification(log) for log in logs],
            "pagination": _pagination(page, per_page, total),
        },
        message="Notification history retrieved.",
        ok=True,
    )


@admin_bp.get("/search-logs")
@admin_required
def admin_search_logs():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    logs, total = db.list_search_logs(page=page, per_page=per_page)
    return api_ok(
        {
            "search_logs": [_serialize_search_log(log) for log in logs],
            "pagination": _pagination(page, per_page, total),
        },
        message="Search logs retrieved.",
        ok=True,
    )


@admin_bp.get("/agriculture-records")
@admin_required
def admin_agriculture_records():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    records, total = db.list_agricultural_records(user_id=request.args.get("user_id"), page=page, per_page=per_page)
    items = []
    for record in records:
        items.append(
            {
                "id": str(record["_id"]),
                "user_id": str(record.get("user_id")),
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
            }
        )
    return api_ok(
        {"agriculture_records": items, "pagination": _pagination(page, per_page, total)},
        message="Agricultural submissions retrieved.",
        ok=True,
    )


@admin_bp.get("/reports")
@admin_required
def admin_reports():
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    reports, total = db.list_reports(user_id=request.args.get("user_id"), page=page, per_page=per_page)
    items = [
        {
            "id": str(report["_id"]),
            "user_id": str(report.get("user_id")),
            "report_type": report.get("report_type"),
            "status": report.get("status"),
            "generated_at": iso(report.get("generated_at")),
            "has_file": bool(report.get("file_path")),
        }
        for report in reports
    ]
    return api_ok(
        {"reports": items, "pagination": _pagination(page, per_page, total)},
        message="Reports retrieved.",
        ok=True,
    )


@admin_bp.post("/run-alerts")
@limiter.limit("10 per hour")
@admin_required
def admin_run_alerts():
    result = notifications.run_alert_cycle(current_app._get_current_object())
    db.add_activity(
        g.current_user["_id"],
        "admin_run_alerts",
        "Administrator ran the weather alert cycle",
        client_ip(),
        {"sent": result.get("sent", 0), "checked": result.get("checked", 0)},
    )
    return api_ok(result, message="Alert cycle completed.", ok=True)
