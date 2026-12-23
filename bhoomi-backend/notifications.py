"""Email alert subscriptions, notification history and the alert scheduler.

Endpoints (all under /api):
  GET  /api/alerts/subscription
  POST /api/alerts/subscribe
  POST /api/alerts/unsubscribe
  GET  /api/notifications
  GET  /api/notifications/preferences
  PUT  /api/notifications/preferences

Each user can add up to 3 email addresses for weather alerts. The automatic
alert cycle runs in a background thread and uses a MongoDB lease so that only
one worker sends alerts, even with many Gunicorn workers. It checks every
~3 hours and sends at most one alert per user per day.
"""
from __future__ import annotations

import logging
import os
import socket
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, current_app, g, request
from pydantic import ValidationError

import db
import email_service
import weather
from auth import auth_required, client_ip, iso
from extensions import api_error, api_ok, limiter
from models import (
    MAX_ALERT_EMAILS,
    AlertSubscribePayload,
    NotificationPreferencesPayload,
    utcnow,
)
from validators import pydantic_error_dict

logger = logging.getLogger("bhoomi.notifications")

notifications_bp = Blueprint("notifications", __name__, url_prefix="/api")

ALERT_LOCK_KEY = "alert_cycle"


def _json_body() -> Optional[Dict[str, Any]]:
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def _validation_failed(exc: ValidationError):
    errors = pydantic_error_dict(exc)
    first = next(iter(errors.values()), "Validation failed.")
    return api_error(first, errors=errors, status=422, ok=False, error=first)


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    return (local[:2] + "***@" + domain) if local else "***@" + domain


def _default_emails(user: Dict[str, Any]) -> List[str]:
    email = user.get("normalized_email") or user.get("email")
    return [email] if email else []


def serialize_subscription(sub: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(sub["_id"]),
        "emails": list(sub.get("emails") or [])[:MAX_ALERT_EMAILS],
        "village": sub.get("village"),
        "district": sub.get("district"),
        "latitude": sub.get("latitude"),
        "longitude": sub.get("longitude"),
        "alert_levels": sub.get("alert_levels") or [],
        "preferred_language": sub.get("preferred_language") or "en",
        "is_active": bool(sub.get("is_active")),
        "created_at": iso(sub.get("created_at")),
        "last_alert_at": iso(sub.get("last_alert_at")),
    }


# ------------------------------------------------------ alert subscription
@notifications_bp.get("/alerts/subscription")
@auth_required
def get_my_alert_subscription():
    user = g.current_user
    sub = db.get_alert_subscription(user["_id"])
    return api_ok(
        {
            "subscription": serialize_subscription(sub) if sub else None,
            "preferences": _preferences_response(user, sub),
        },
        message="Alert subscription retrieved.",
        ok=True,
    )


@notifications_bp.post("/alerts/subscribe")
@limiter.limit("20 per hour")
@auth_required
def alert_subscribe():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = AlertSubscribePayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    fields = {
        "emails": payload.emails[:MAX_ALERT_EMAILS],
        "village": payload.village,
        "district": payload.district,
        "latitude": payload.lat,
        "longitude": payload.lon,
        "alert_levels": payload.alert_levels,
        "preferred_language": payload.language,
    }
    updated = db.save_alert_subscription(user["_id"], fields, active=True)
    db.add_activity(
        user["_id"],
        "alert_subscription_updated",
        "Email alert settings updated",
        client_ip(),
        {"village": payload.village, "district": payload.district, "email_count": len(payload.emails)},
    )
    return api_ok(
        {
            "subscription": serialize_subscription(updated) if updated else None,
            "email_count": len(payload.emails),
            "auto_alerts": payload.lat is not None,
        },
        message="Email alerts are on.",
        ok=True,
    )


@notifications_bp.post("/alerts/unsubscribe")
@limiter.limit("20 per hour")
@auth_required
def alert_unsubscribe():
    user = g.current_user
    sub = db.get_alert_subscription(user["_id"])
    if not sub:
        message = "No alert subscription was found."
        return api_error(message, status=404, ok=False, error=message)
    db.deactivate_alert_subscription(user["_id"])
    db.add_activity(user["_id"], "alert_subscription_cancelled", "Email alerts turned off", client_ip())
    return api_ok({"unsubscribed": True}, message="Email alerts turned off.", ok=True)


# ---------------------------------------------------------- notifications
def serialize_notification(log: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(log["_id"]),
        "notification_type": log.get("notification_type"),
        "provider": log.get("provider"),
        "message_type": log.get("message_type"),
        "status": log.get("status"),
        "recipient": _mask_email(log.get("recipient") or ""),
        "provider_message_id": log.get("provider_message_id"),
        "created_at": iso(log.get("created_at")),
        "delivered_at": iso(log.get("delivered_at")),
        "failure_reason": log.get("failure_reason"),
    }


def _page_args() -> Tuple[int, int]:
    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 20))
    except (TypeError, ValueError) as exc:
        raise ValueError("page and per_page must be integers.") from exc
    if page < 1 or per_page < 1 or per_page > 100:
        raise ValueError("page must be >= 1 and per_page must be between 1 and 100.")
    return page, per_page


@notifications_bp.get("/notifications")
@auth_required
def list_notifications():
    user = g.current_user
    try:
        page, per_page = _page_args()
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))
    logs, total = db.list_notification_logs(user_id=user["_id"], page=page, per_page=per_page)
    return api_ok(
        {
            "notifications": [serialize_notification(log) for log in logs],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        },
        message="Notifications retrieved.",
        ok=True,
    )


def _preferences_response(user: Dict[str, Any], sub: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not sub:
        return {
            "enabled": False,
            "has_subscription": False,
            "emails": _default_emails(user),
            "village": user.get("village"),
            "district": user.get("district"),
            "latitude": None,
            "longitude": None,
            "alert_levels": ["severe", "warning"],
            "preferred_language": user.get("preferred_language") or "en",
            "max_emails": MAX_ALERT_EMAILS,
        }
    return {
        "enabled": bool(sub.get("is_active")),
        "has_subscription": True,
        "emails": list(sub.get("emails") or [])[:MAX_ALERT_EMAILS],
        "village": sub.get("village"),
        "district": sub.get("district"),
        "latitude": sub.get("latitude"),
        "longitude": sub.get("longitude"),
        "alert_levels": sub.get("alert_levels") or ["severe", "warning"],
        "preferred_language": sub.get("preferred_language") or "en",
        "max_emails": MAX_ALERT_EMAILS,
    }


@notifications_bp.get("/notifications/preferences")
@auth_required
def get_notification_preferences():
    user = g.current_user
    sub = db.get_alert_subscription(user["_id"])
    return api_ok(
        {"preferences": _preferences_response(user, sub)},
        message="Notification preferences retrieved.",
        ok=True,
    )


@notifications_bp.put("/notifications/preferences")
@limiter.limit("30 per hour")
@auth_required
def update_notification_preferences():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = NotificationPreferencesPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    sub = db.get_alert_subscription(user["_id"])
    provided = payload.model_fields_set
    fields: Dict[str, Any] = {}
    if "emails" in provided and payload.emails is not None:
        fields["emails"] = payload.emails[:MAX_ALERT_EMAILS]
    if "village" in provided and payload.village is not None:
        fields["village"] = payload.village
    if "district" in provided and payload.district is not None:
        fields["district"] = payload.district
    if "latitude" in provided or "longitude" in provided:
        fields["latitude"] = payload.latitude
        fields["longitude"] = payload.longitude
    if "alert_levels" in provided and payload.alert_levels is not None:
        fields["alert_levels"] = payload.alert_levels
    if "preferred_language" in provided and payload.preferred_language is not None:
        fields["preferred_language"] = payload.preferred_language

    enabled = payload.enabled if "enabled" in provided else None
    if not sub:
        merged_emails = fields.get("emails") or _default_emails(user)
        if not merged_emails:
            message = "Add at least one email address."
            return api_error(message, status=400, ok=False, error=message)
        create_fields: Dict[str, Any] = {
            "emails": merged_emails,
            "village": fields.get("village") or user.get("village") or "",
            "district": fields.get("district") or user.get("district") or "",
            "latitude": fields.get("latitude"),
            "longitude": fields.get("longitude"),
            "alert_levels": fields.get("alert_levels") or ["severe", "warning"],
            "preferred_language": fields.get(
                "preferred_language", user.get("preferred_language") or "en"
            ),
        }
        if not create_fields["village"] or not create_fields["district"]:
            message = "Add your village and district."
            return api_error(message, status=400, ok=False, error=message)
        updated = db.save_alert_subscription(
            user["_id"], create_fields, active=False if enabled is False else True
        )
    else:
        if enabled is True and not (fields.get("emails") or sub.get("emails")):
            message = "Add at least one email address before turning alerts on."
            return api_error(message, status=400, ok=False, error=message)
        if enabled is not None:
            fields["is_active"] = bool(enabled)
        updated = db.update_alert_subscription(user["_id"], fields)

    db.add_activity(
        user["_id"],
        "alert_preferences_updated",
        "Notification preferences updated",
        client_ip(),
        {"fields": sorted(fields.keys()) + (["enabled"] if enabled is not None else [])},
    )
    return api_ok(
        {"preferences": _preferences_response(user, updated)},
        message="Notification preferences updated.",
        ok=True,
    )


# -------------------------------------------------------- alert scheduling
def _log_email_result(
    sub: Dict[str, Any],
    recipient: str,
    result: email_service.EmailResult,
    provider: str,
) -> None:
    now = utcnow()
    try:
        db.add_notification_log(
            {
                "user_id": sub.get("user_id"),
                "recipient": recipient,
                "notification_type": "email",
                "provider": provider,
                "message_type": "weather_alert",
                "status": "sent" if result.ok else "failed",
                "provider_message_id": result.message_id,
                "created_at": now,
                "delivered_at": now if result.ok else None,
                "failure_reason": None if result.ok else str(result.detail)[:300],
            }
        )
    except Exception:  # logging must never break a send path
        logger.warning("Could not write notification log.")


def run_alert_cycle(app: Any = None) -> Dict[str, Any]:
    """Check the weather for every active subscription and email due alerts.

    Uses a MongoDB lease so only one worker runs the cycle at a time.
    Sends to each of the up to 3 subscribed email addresses and records at
    most one alert run per user per UTC day.
    """
    owns_context = False
    if app is None:
        app = current_app._get_current_object()
    else:
        owns_context = True
    with app.app_context() if owns_context else _null_context():
        settings = app.config["SETTINGS"]
        owner = f"{socket.gethostname()}:{os.getpid()}:{threading.get_ident()}"
        lease_seconds = max(300, int(settings.alert_every_hours * 3600))
        if not db.acquire_lock(ALERT_LOCK_KEY, owner, lease_seconds):
            return {"skipped": True, "checked": 0, "sent": 0, "failed": 0}
        checked = sent = failed = 0
        try:
            subs = db.subscriptions_for_alerts()
            for sub in subs:
                checked += 1
                try:
                    lat = round(float(sub["latitude"]), 2)
                    lon = round(float(sub["longitude"]), 2)
                except (TypeError, ValueError, KeyError):
                    continue
                try:
                    data = weather.fetch_forecast(lat, lon, days=3)
                except weather.WeatherError as exc:
                    app.logger.warning("Forecast failed for %s: %s", sub.get("village"), exc)
                    failed += 1
                    continue
                risks = weather.risks_from_forecast(data)
                wanted = set(sub.get("alert_levels") or []) | {"severe"}
                risks = [risk for risk in risks if risk.get("level") in wanted]
                if not risks:
                    continue
                language = sub.get("preferred_language") or "en"
                village = sub.get("village") or ""
                message = weather.compose_alert_message(village, risks, language)
                subject = f"Bhoomi weather alert for {village}" if village else "Bhoomi weather alert"
                configured = email_service.email_configured(settings)
                provider = "resend" if configured else "none"
                any_ok = False
                for recipient in list(sub.get("emails") or [])[:MAX_ALERT_EMAILS]:
                    try:
                        result = email_service.send_alert_email(
                            recipient,
                            subject,
                            message,
                            village=village,
                            language=language,
                        )
                    except Exception as exc:  # defensive: provider code must never raise
                        logger.warning("Alert email error: %s", type(exc).__name__)
                        result = email_service.EmailResult(False, "Email sending failed.")
                    _log_email_result(sub, recipient, result, provider)
                    if result.ok:
                        any_ok = True
                        sent += 1
                    else:
                        failed += 1
                if any_ok:
                    db.update_last_alert(sub.get("user_id"))
        finally:
            db.release_lock(ALERT_LOCK_KEY, owner)
        return {"skipped": False, "checked": checked, "sent": sent, "failed": failed}


class _null_context:
    def __enter__(self):
        return None

    def __exit__(self, *exc: Any) -> bool:
        return False


def start_scheduler(app: Any) -> Optional[threading.Thread]:
    """Start the background alert thread once per process (guarded by DB lease)."""
    settings = app.config["SETTINGS"]
    if not settings.enable_scheduler or settings.testing:
        return None

    def _loop() -> None:
        interval = max(60.0, float(settings.alert_every_hours) * 3600.0)
        time.sleep(10)
        while True:
            try:
                result = run_alert_cycle(app)
                if not result.get("skipped"):
                    app.logger.info(
                        "Alert cycle done: checked=%s sent=%s failed=%s",
                        result.get("checked"),
                        result.get("sent"),
                        result.get("failed"),
                    )
            except Exception:  # pragma: no cover - loop must survive errors
                app.logger.exception("Alert cycle failed")
            time.sleep(interval)

    thread = threading.Thread(target=_loop, daemon=True, name="bhoomi-alert-scheduler")
    thread.start()
    return thread
