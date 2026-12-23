"""Email delivery through the Resend API.

API keys are only read from the server environment and never sent to clients.
When Resend is not configured, delivery is reported as failed (not successful).
In non-production environments the message is written to logs/email_outbox.log
so developers can open the verification or reset link.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from urllib.parse import quote

import requests
from flask import current_app, render_template

from config import Settings

logger = logging.getLogger("bhoomi.email")

RESEND_ENDPOINT = "https://api.resend.com/emails"
BRAND_NAME = "Bhoomi"


@dataclass
class EmailResult:
    ok: bool
    detail: str
    message_id: Optional[str] = None


def email_configured(settings: Optional[Settings] = None) -> bool:
    settings = settings or current_app.config["SETTINGS"]
    return bool(settings.resend_api_key and settings.resend_from_email)


def _write_outbox(to: str, subject: str, html: str, status: str) -> None:
    """Dev helper: write the preview to logs/email_outbox.log (never in production)."""
    settings: Settings = current_app.config["SETTINGS"]
    if settings.flask_env == "production" or settings.testing:
        return
    try:
        settings.log_folder.mkdir(parents=True, exist_ok=True)
        path = settings.log_folder / "email_outbox.log"
        stamp = datetime.now(timezone.utc).isoformat()
        with path.open("a", encoding="utf-8") as handle:
            handle.write(f"===== {stamp} | to={to} | status={status} =====\n")
            handle.write(f"Subject: {subject}\n\n{html}\n\n")
    except OSError:
        logger.warning("Could not write the development email outbox.")


def _post_resend(api_key: str, payload: Dict[str, Any]) -> tuple[bool, str, Optional[str]]:
    """Call the Resend API. Returns (ok, detail, message_id). Never raises."""
    try:
        response = requests.post(
            RESEND_ENDPOINT,
            json=payload,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            timeout=15,
        )
    except requests.RequestException as exc:
        return False, f"Network error while sending email ({type(exc).__name__}).", None
    if response.status_code in (200, 201):
        try:
            data = response.json()
        except ValueError:
            data = {}
        return True, "sent", data.get("id")
    return False, f"Resend returned HTTP {response.status_code}.", None


def _deliver_email(to: str, subject: str, html: str) -> EmailResult:
    settings: Settings = current_app.config["SETTINGS"]
    if not email_configured(settings):
        _write_outbox(to, subject, html, "provider_not_configured")
        logger.warning("Email not sent: RESEND_API_KEY or RESEND_FROM_EMAIL is not configured.")
        return EmailResult(False, "Email provider is not configured.")

    payload = {
        "from": settings.resend_from_email,
        "to": [to],
        "subject": subject,
        "html": html,
    }
    ok, detail, message_id = _post_resend(settings.resend_api_key, payload)
    if not ok:
        _write_outbox(to, subject, html, "delivery_failed")
        logger.warning("Email delivery failed for %s: %s", _mask_email(to), detail)
        return EmailResult(False, detail, None)
    return EmailResult(True, "sent", message_id)


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    return (local[:2] + "***@" + domain) if local else "***@" + domain


def build_verification_url(token: str) -> str:
    settings: Settings = current_app.config["SETTINGS"]
    return f"{settings.frontend_url.rstrip('/')}/verify-email?token={quote(token)}"


def build_reset_url(token: str) -> str:
    settings: Settings = current_app.config["SETTINGS"]
    return f"{settings.frontend_url.rstrip('/')}/reset-password?token={quote(token)}"


def send_verification_email(
    user: Dict[str, Any], token: str, code: Optional[str] = None
) -> EmailResult:
    settings: Settings = current_app.config["SETTINGS"]
    html = render_template(
        "emails/verify_email.html",
        brand=BRAND_NAME,
        name=user.get("full_name") or "Farmer",
        verification_url=build_verification_url(token),
        verification_code=code or "",
        code_expires_minutes=settings.otp_ttl_minutes,
        expires_hours=settings.verification_token_hours,
        support_email=settings.support_email,
        year=datetime.now(timezone.utc).year,
    )
    return _deliver_email(
        user["normalized_email"],
        "Verify your Bhoomi account",
        html,
    )


def send_password_reset_email(user: Dict[str, Any], token: str) -> EmailResult:
    settings: Settings = current_app.config["SETTINGS"]
    html = render_template(
        "emails/reset_password.html",
        brand=BRAND_NAME,
        name=user.get("full_name") or "Farmer",
        reset_url=build_reset_url(token),
        expires_minutes=settings.reset_token_minutes,
        support_email=settings.support_email,
        year=datetime.now(timezone.utc).year,
    )
    return _deliver_email(
        user["normalized_email"],
        "Reset your Bhoomi password",
        html,
    )


def send_alert_email(
    to: str,
    subject: str,
    message: str,
    *,
    village: str = "",
    language: str = "en",
) -> EmailResult:
    """Send a weather alert email to one recipient. Never raises."""
    settings: Settings = current_app.config["SETTINGS"]
    lines = [line.strip() for line in str(message).splitlines() if line.strip()]
    html = render_template(
        "emails/weather_alert.html",
        brand=BRAND_NAME,
        village=village,
        language=language,
        lines=lines,
        year=datetime.now(timezone.utc).year,
    )
    return _deliver_email(to, subject, html)


def send_account_notification(
    user: Dict[str, Any], title: str, message: str, action_url: Optional[str] = None
) -> EmailResult:
    settings: Settings = current_app.config["SETTINGS"]
    html = render_template(
        "emails/account_notification.html",
        brand=BRAND_NAME,
        name=user.get("full_name") or "Farmer",
        title=title,
        message=message,
        action_url=action_url,
        support_email=settings.support_email,
        year=datetime.now(timezone.utc).year,
    )
    return _deliver_email(user["normalized_email"], f"{BRAND_NAME}: {title}", html)
