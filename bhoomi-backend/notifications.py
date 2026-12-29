"""Email alert subscriptions, notification history and the alert cycle.

Endpoints (all under /api):
  GET  /api/alerts/subscription
  POST /api/alerts/subscribe
  POST /api/alerts/send                     (send an alert email from teamVasudha)
  POST /api/alerts/unsubscribe
  GET  /api/alerts/unsubscribe?token=...       (public one-click link)
  GET  /api/notifications
  GET  /api/notifications/preferences
  PUT  /api/notifications/preferences

Each user can add up to 3 email addresses for weather alerts. Alerts are sent
through SMTP email to every saved address. The alert cycle is executed by the
standalone ``scheduler.py`` process (cron/systemd timer with ``--once`` or loop
mode) and uses a saved lease so that only one worker sends alerts at a time.
It checks every ~3 hours and normally sends at most one alert per user per UTC
day, with an exception for severe warnings so a severe alert later the same
day is never skipped.
"""
from __future__ import annotations

import logging
import os
import socket
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, current_app, g, redirect, request
from pydantic import ValidationError

import db
import email_service
import email_tokens
import weather
from auth import auth_required, client_ip, iso
from extensions import api_error, api_ok, limiter
from models import (
    MAX_ALERT_EMAILS,
    AlertSubscribePayload,
    NotificationPreferencesPayload,
    SendAlertPayload,
    utcnow,
)
from validators import pydantic_error_dict

logger = logging.getLogger("bhoomi.notifications")


def _resolve_coords(lat, lon, village, district):
    """Return (lat, lon). When the client sends no coordinates, geocode the
    village server-side so automatic weather alerts actually trigger.
    Best-effort: any failure returns (None, None) and the subscription is
    still saved (manual alerts via the app keep working)."""
    if lat is not None and lon is not None:
        return lat, lon
    query = ", ".join(p for p in [village, district] if p)
    if not query:
        return None, None
    try:
        results = weather.fetch_village_geocode(query, count=5)
    except Exception:
        return None, None
    if not results:
        try:
            results = weather.fetch_village_geocode(village, count=5)
        except Exception:
            return None, None
    for item in results or []:
        try:
            return float(item["latitude"]), float(item["longitude"])
        except (KeyError, TypeError, ValueError):
            continue
    return None, None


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
    return [str(email).strip().lower()] if email else []


def _clean_emails(values: Any) -> List[str]:
    out: List[str] = []
    for item in values or []:
        if not isinstance(item, str) or not item.strip():
            continue
        email = item.strip().lower()
        if email not in out:
            out.append(email)
    return out[:MAX_ALERT_EMAILS]


def _start_of_utc_day(now: datetime) -> datetime:
    return datetime(now.year, now.month, now.day, tzinfo=timezone.utc)


def _is_due(timestamp: Any, start_of_day: datetime) -> bool:
    if timestamp is None:
        return True
    if isinstance(timestamp, datetime) and timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=timezone.utc)
    return timestamp < start_of_day


def serialize_subscription(sub: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(sub["_id"]),
        "emails": _clean_emails(sub.get("emails")),
        "village": sub.get("village"),
        "district": sub.get("district"),
        "latitude": sub.get("latitude"),
        "longitude": sub.get("longitude"),
        "alert_levels": sub.get("alert_levels") or [],
        "preferred_language": sub.get("preferred_language") or "en",
        "is_active": bool(sub.get("is_active")),
        "created_at": iso(sub.get("created_at")),
        "last_alert_at": iso(sub.get("last_alert_at")),
        "last_severe_alert_at": iso(sub.get("last_severe_alert_at")),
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
    lat, lon = _resolve_coords(payload.lat, payload.lon, payload.village, payload.district)
    emails = _clean_emails(payload.emails)
    fields = {
        "emails": emails,
        "village": payload.village,
        "district": payload.district,
        "latitude": lat,
        "longitude": lon,
        "alert_levels": payload.alert_levels,
        "preferred_language": payload.language,
    }
    updated = db.save_alert_subscription(user["_id"], fields, active=True)
    db.add_activity(
        user["_id"],
        "alert_subscription_updated",
        "Email alert settings updated",
        client_ip(),
        {"village": payload.village, "district": payload.district, "email_count": len(emails)},
    )
    return api_ok(
        {
            "subscription": serialize_subscription(updated) if updated else None,
            "email_count": len(emails),
            "auto_alerts": lat is not None,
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


def _frontend_alerts_redirect(status: str):
    settings = current_app.config["SETTINGS"]
    base = settings.frontend_url.rstrip("/")
    return redirect(f"{base}/bhoomi.html?alerts={status}", code=302)


@notifications_bp.get("/alerts/unsubscribe")
def unsubscribe_alert_email_link():
    """Public one-click unsubscribe link included in every alert email."""
    parsed = email_tokens.parse_alert_unsubscribe_token(request.args.get("token", ""))
    if not parsed:
        return _frontend_alerts_redirect("invalid")
    user_id, email = parsed
    updated = db.unsubscribe_alert_email(user_id, email)
    return _frontend_alerts_redirect("unsubscribed" if updated else "invalid")


# ---------------------------------------------------------- notifications
def serialize_notification(log: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(log["_id"]),
        "notification_type": log.get("notification_type"),
        "provider": log.get("provider"),
        "message_type": log.get("message_type"),
        "status": log.get("status"),
        "title": log.get("title"),
        "subject": log.get("subject"),
        "message": log.get("message"),
        "alert_type": log.get("alert_type"),
        "village": log.get("village"),
        "sender": log.get("sender"),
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
        emails = _default_emails(user)
        return {
            "enabled": False,
            "has_subscription": False,
            "emails": emails,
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
        "emails": _clean_emails(sub.get("emails")),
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
        fields["emails"] = _clean_emails(payload.emails)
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
        _plat, _plon = _resolve_coords(
            fields.get("latitude"),
            fields.get("longitude"),
            fields.get("village") or user.get("village") or "",
            fields.get("district") or user.get("district") or "",
        )
        create_fields: Dict[str, Any] = {
            "emails": merged_emails,
            "village": fields.get("village") or user.get("village") or "",
            "district": fields.get("district") or user.get("district") or "",
            "latitude": _plat,
            "longitude": _plon,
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
    owner: Dict[str, Any],
    recipient: str,
    result: email_service.EmailResult,
    provider: str,
    *,
    subject: str = "",
    message: str = "",
    alert_type: str = "weather",
    village: str = "",
    title: str = "",
    sender: str = "",
) -> None:
    now = utcnow()
    try:
        db.add_notification_log(
            {
                "user_id": owner.get("user_id", owner.get("_id")),
                "recipient": recipient,
                "notification_type": "email",
                "provider": provider,
                "message_type": "weather_alert" if alert_type == "weather" else "general_alert",
                "status": "sent" if result.ok else "failed",
                "title": title or subject,
                "subject": subject,
                "message": str(message or "")[:2000],
                "alert_type": alert_type,
                "village": village or "",
                "sender": sender,
                "provider_message_id": result.message_id,
                "created_at": now,
                "delivered_at": now if result.ok else None,
                "failure_reason": None if result.ok else str(result.detail)[:300],
            }
        )
    except Exception:  # logging must never break a send path
        logger.warning("Could not write notification log.")


@notifications_bp.post("/alerts/send")
@limiter.limit("30 per hour")
@auth_required
def send_alert_message():
    """Send a user-composed alert message to up to 3 emails via SMTP.

    Emails are sent from the configured TeamVasudha sender. Every recipient
    result is stored in notification_logs so it appears in the in-app
    Notifications tab with its date and time.
    """
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = SendAlertPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    settings = current_app.config["SETTINGS"]
    village = payload.village or user.get("village") or ""
    alert_type = payload.alert_type
    is_weather = alert_type == "weather"
    if payload.subject:
        subject = payload.subject
    elif is_weather:
        subject = f"VASUDHA weather warning{' for ' + village if village else ''}"
    else:
        subject = f"VASUDHA alert{' for ' + village if village else ''}"
    heading = "Weather warning" if is_weather else "Alert message"
    title = heading
    language = user.get("preferred_language") or "en"
    configured = email_service.email_configured(settings)
    provider = "smtp" if configured else "none"
    sender = email_service.sender_header(settings)
    results: List[Dict[str, Any]] = []
    sent = failed = 0

    for recipient in _clean_emails(payload.emails):
        try:
            result = email_service.send_alert_email(
                recipient,
                subject,
                payload.message,
                village=village,
                language=language,
                alert_type=alert_type,
                heading=heading,
            )
        except Exception as exc:  # defensive: provider code must never raise
            logger.warning("Alert email error: %s", type(exc).__name__)
            result = email_service.EmailResult(False, "Email sending failed.")
        _log_email_result(
            user,
            recipient,
            result,
            provider,
            subject=subject,
            message=payload.message,
            alert_type=alert_type,
            village=village,
            title=title,
            sender=sender,
        )
        results.append(
            {
                "recipient": _mask_email(recipient),
                "ok": bool(result.ok),
                "detail": "sent" if result.ok else str(result.detail)[:220],
            }
        )
        if result.ok:
            sent += 1
        else:
            failed += 1

    db.add_activity(
        user["_id"],
        "alert_email_sent",
        "Alert email sent" if sent else "Alert email failed",
        client_ip(),
        {"alert_type": alert_type, "sent": sent, "failed": failed, "recipient_count": len(results)},
    )
    any_ok = sent > 0
    if any_ok and not failed:
        message = f"Alert email sent to {sent} address{'es' if sent != 1 else ''}."
    elif any_ok:
        message = f"Alert email sent to {sent} address{'es' if sent != 1 else ''}. {failed} failed."
    else:
        message = "Alert email could not be sent. " + (
            results[0]["detail"] if results else "Check the email settings."
        )
    return api_ok(
        {"sent": sent, "failed": failed, "results": results, "subject": subject},
        message=message[:320],
        ok=any_ok,
    )


def run_alert_cycle(app: Any = None) -> Dict[str, Any]:
    """Check the weather for every active subscription and email due alerts.

    Uses a saved lease so only one worker runs the cycle at a time. Sends to
    every saved email address, records at most one non-severe alert per user
    per UTC day, and always allows one severe alert per UTC day even when a
    lower-level alert was already sent earlier the same day.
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

                now = utcnow()
                start_of_day = _start_of_utc_day(now)
                daily_due = _is_due(sub.get("last_alert_at"), start_of_day)
                severe_due = _is_due(sub.get("last_severe_alert_at"), start_of_day)
                if not daily_due and not severe_due:
                    continue

                risks = weather.risks_from_forecast(data)
                wanted = set(sub.get("alert_levels") or []) | {"severe"}
                filtered = [risk for risk in risks if risk.get("level") in wanted]
                severe_risks = [risk for risk in filtered if risk.get("level") == "severe"]
                other_risks = [risk for risk in filtered if risk.get("level") != "severe"]

                send_risks: List[Dict[str, Any]] = []
                if severe_due:
                    send_risks.extend(severe_risks)
                if daily_due:
                    send_risks.extend(other_risks)
                if not send_risks:
                    continue
                includes_severe = bool(severe_risks) and severe_due

                recipients = _clean_emails(sub.get("emails"))
                if not recipients:
                    continue

                language = sub.get("preferred_language") or "en"
                village = sub.get("village") or ""
                message = weather.compose_alert_message(village, send_risks, language)
                subject = f"VASUDHA weather alert for {village}" if village else "VASUDHA weather alert"
                title = "Severe weather warning" if includes_severe else "Weather alert"
                configured = email_service.email_configured(settings)
                provider = "smtp" if configured else "none"
                sender = email_service.sender_header(settings)
                any_ok = False
                user_id = sub.get("user_id")
                for recipient in recipients:
                    try:
                        unsubscribe_url = email_service.build_alert_unsubscribe_url(
                            email_tokens.make_alert_unsubscribe_token(user_id, recipient)
                        )
                        result = email_service.send_alert_email(
                            recipient,
                            subject,
                            message,
                            village=village,
                            language=language,
                            unsubscribe_url=unsubscribe_url,
                            alert_type="weather",
                            heading="Severe weather warning" if includes_severe else "Weather alert",
                        )
                    except Exception as exc:  # defensive: provider code must never raise
                        logger.warning("Alert email error: %s", type(exc).__name__)
                        result = email_service.EmailResult(False, "Email sending failed.")
                    _log_email_result(
                        sub,
                        recipient,
                        result,
                        provider,
                        subject=subject,
                        message=message,
                        alert_type="weather",
                        village=village,
                        title=title,
                        sender=sender,
                    )
                    if result.ok:
                        any_ok = True
                        sent += 1
                    else:
                        failed += 1
                if any_ok:
                    db.update_last_alert(user_id, severe=includes_severe)
        finally:
            db.release_lock(ALERT_LOCK_KEY, owner)
        return {"skipped": False, "checked": checked, "sent": sent, "failed": failed}


class _null_context:
    def __enter__(self):
        return None

    def __exit__(self, *exc: Any) -> bool:
        return False
