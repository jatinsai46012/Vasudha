"""Email delivery through SMTP (Gmail by default).

Email is used for exactly two purposes:
1. OTP verification codes (new account verification and password reset codes).
2. Weather alert messages for saved alert email addresses.

The SMTP username and password are read from the server environment and are
never sent to clients or written to logs. The default sender is
``TeamVasudha <jatinsai46012@gmail.com>``. When SMTP is not configured,
delivery is reported as failed (never as successful). In non-production
environments the message is also written to logs/email_outbox.log for local
debugging, and a code that could not be emailed is shown in the server window
so an account can still be made without internet.
"""
from __future__ import annotations

import logging
import smtplib
import ssl
from dataclasses import dataclass
from datetime import datetime, timezone
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from typing import Any, Dict, Optional, Tuple
from urllib.parse import quote

from flask import current_app, render_template

from clock import ist_iso, istnow
from config import Settings

logger = logging.getLogger("bhoomi.email")

BRAND_NAME = "VASUDHA"


@dataclass
class EmailResult:
    ok: bool
    detail: str
    message_id: Optional[str] = None


def email_configured(settings: Optional[Settings] = None) -> bool:
    settings = settings or current_app.config["SETTINGS"]
    return bool(
        str(settings.smtp_host or "").strip()
        and str(settings.smtp_username or "").strip()
        and str(settings.smtp_password or "").strip()
        and str(settings.smtp_from_email or "").strip()
    )


def sender_header(settings: Optional[Settings] = None) -> str:
    """Return the visible From header, for example ``TeamVasudha <a@b.com>``."""
    settings = settings or current_app.config["SETTINGS"]
    address = str(settings.smtp_from_email or "").strip()
    name = str(settings.smtp_from_name or "").strip()
    return f"{name} <{address}>" if name else address


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    return (local[:2] + "***@" + domain) if local else "***@" + domain


def _write_outbox(to: str, subject: str, html: str, status: str) -> None:
    """Dev helper: write the preview to logs/email_outbox.log (never in production)."""
    settings: Settings = current_app.config["SETTINGS"]
    if settings.flask_env == "production" or settings.testing:
        return
    try:
        settings.log_folder.mkdir(parents=True, exist_ok=True)
        path = settings.log_folder / "email_outbox.log"
        stamp = ist_iso(istnow())
        with path.open("a", encoding="utf-8") as handle:
            handle.write(f"===== {stamp} | to={to} | status={status} =====\n")
            handle.write(f"Subject: {subject}\n\n{html}\n\n")
    except OSError:
        logger.warning("Could not write the development email outbox.")


def _show_code_in_window(to: str, code: str, purpose: str) -> None:
    """Local runs only: print a code that could not be emailed."""
    settings: Settings = current_app.config["SETTINGS"]
    if settings.flask_env != "development" or settings.testing:
        return
    label = "Password reset code" if purpose == "reset" else "Sign-up code"
    print(
        f"\n  The email could not be sent, so here is the code.\n"
        f"  {label} for {to}: {code}\n",
        flush=True,
    )


def _build_message(
    settings: Settings,
    to: str,
    subject: str,
    html: str,
    headers: Optional[Dict[str, str]] = None,
) -> EmailMessage:
    from_email = str(settings.smtp_from_email or "").strip()
    from_name = str(settings.smtp_from_name or "").strip()
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = Address(display_name=from_name, addr_spec=from_email)
    message["To"] = to
    message["Date"] = formatdate(localtime=True)
    domain = from_email.split("@", 1)[1] if "@" in from_email else None
    message["Message-ID"] = make_msgid(domain=domain)
    for key, value in (headers or {}).items():
        message[str(key)] = str(value)
    message.set_content(html, subtype="html")
    return message


def _send_smtp(
    settings: Settings,
    to: str,
    subject: str,
    html: str,
    headers: Optional[Dict[str, str]] = None,
) -> Tuple[bool, str, Optional[str]]:
    """Send one message through SMTP. Returns (ok, detail, message_id)."""
    host = str(settings.smtp_host or "").strip()
    username = str(settings.smtp_username or "").strip()
    password = str(settings.smtp_password or "").strip()
    from_email = str(settings.smtp_from_email or "").strip()
    timeout = float(settings.email_timeout_seconds or 15.0)
    try:
        port = int(settings.smtp_port or 587)
    except (TypeError, ValueError):
        return False, "SMTP_PORT must be a number.", None

    if any(ch in str(subject) for ch in ("\r", "\n")):
        return False, "Email subject is invalid.", None
    for key, value in (headers or {}).items():
        if any(ch in str(key) or ch in str(value) for ch in ("\r", "\n")):
            return False, "Email header is invalid.", None

    try:
        message = _build_message(settings, to, subject, html, headers=headers)
    except Exception as exc:
        return False, f"Could not build the email ({type(exc).__name__}).", None

    server: Any = None
    try:
        context = ssl.create_default_context()
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=timeout, context=context)
        else:
            server = smtplib.SMTP(host, port, timeout=timeout)
        server.ehlo()
        if port != 465:
            if not server.has_extn("starttls"):
                return False, "SMTP server does not support STARTTLS.", None
            server.starttls(context=context)
            server.ehlo()
        if username and password:
            server.login(username, password)
        server.send_message(message, from_addr=from_email, to_addrs=[to])
        return True, "sent", str(message["Message-ID"])
    except smtplib.SMTPAuthenticationError:
        return (
            False,
            "SMTP login failed. Check SMTP_USERNAME and SMTP_PASSWORD "
            "(use a Gmail App Password).",
            None,
        )
    except smtplib.SMTPSenderRefused:
        return False, "SMTP server refused the sender address. Check SMTP_FROM_EMAIL.", None
    except smtplib.SMTPRecipientsRefused:
        return False, "SMTP server refused the recipient address.", None
    except smtplib.SMTPException as exc:
        return False, f"SMTP server error ({type(exc).__name__}).", None
    except (OSError, TimeoutError) as exc:
        return False, f"Could not connect to the SMTP server ({type(exc).__name__}).", None
    except Exception as exc:  # defensive: email delivery must never crash a request
        return False, f"Unexpected email error ({type(exc).__name__}).", None
    finally:
        if server is not None:
            try:
                server.quit()
            except Exception:
                pass


def _deliver_email(
    to: str,
    subject: str,
    html: str,
    *,
    headers: Optional[Dict[str, str]] = None,
) -> EmailResult:
    settings: Settings = current_app.config["SETTINGS"]
    if not email_configured(settings):
        _write_outbox(to, subject, html, "provider_not_configured")
        logger.warning(
            "Email not sent: SMTP is not configured "
            "(SMTP_USERNAME, SMTP_PASSWORD and SMTP_FROM_EMAIL are required)."
        )
        return EmailResult(False, "Email provider is not configured.")

    ok, detail, message_id = _send_smtp(settings, to, subject, html, headers=headers)
    if not ok:
        _write_outbox(to, subject, html, "delivery_failed")
        logger.warning(
            "Email delivery failed for %s via SMTP: %s",
            _mask_email(to),
            detail,
        )
        return EmailResult(False, detail, None)
    _write_outbox(to, subject, html, "sent_via_smtp")
    logger.info("Email sent via SMTP to %s", _mask_email(to))
    return EmailResult(True, "sent", message_id)


def build_alert_unsubscribe_url(token: str) -> str:
    settings: Settings = current_app.config["SETTINGS"]
    return f"{settings.frontend_url.rstrip('/')}/api/alerts/unsubscribe?token={quote(token, safe='')}"


def send_otp_email(
    to: str,
    code: str,
    *,
    name: str = "Farmer",
    purpose: str = "verify",
    expires_minutes: Optional[int] = None,
) -> EmailResult:
    """Send a 6-digit OTP verification code. Never raises.

    purpose="verify" verifies a new account email address.
    purpose="reset" verifies a password reset request.
    """
    settings: Settings = current_app.config["SETTINGS"]
    if purpose == "reset":
        subject = "Reset your VASUDHA password"
        purpose_title = "Reset your password"
        purpose_text = (
            "Enter this code on the VASUDHA Sign in page to choose a new password. "
            "If you did not ask to reset your password, you can ignore this email."
        )
        ttl = expires_minutes or settings.reset_code_ttl_minutes
    else:
        subject = "Verify your VASUDHA account"
        purpose_title = "Verify your email address"
        purpose_text = (
            "Enter this code on the VASUDHA Sign up page to verify your email address "
            "and activate your account."
        )
        ttl = expires_minutes or settings.otp_ttl_minutes
    html = render_template(
        "emails/otp_verification.html",
        brand=BRAND_NAME,
        name=name or "Farmer",
        verification_code=code,
        purpose_title=purpose_title,
        purpose_text=purpose_text,
        expires_minutes=ttl,
        support_email=settings.support_email,
        year=istnow().year,
    )
    result = _deliver_email(to, subject, html)
    if not result.ok:
        _show_code_in_window(to, code, purpose)
    return result


def send_report_email(
    to: str,
    subject: str,
    message: str,
    *,
    name: str = "Farmer",
    village: str = "",
    district: str = "",
    reply_to: Optional[str] = None,
) -> EmailResult:
    """Send a report message or account report. Never raises.

    With ``reply_to`` set, this is a user report message sent to TeamVasudha;
    the Reply-To header lets the team answer the user. Without it, this is a
    scheduled account report sent to the user's own inbox.
    """
    settings: Settings = current_app.config["SETTINGS"]
    lines = [line.strip() for line in str(message).splitlines() if line.strip()]
    place = ", ".join(part for part in (village, district) if part)
    headers = {"Reply-To": reply_to} if reply_to else None
    html = render_template(
        "emails/report_email.html",
        brand=BRAND_NAME,
        name=name or "Farmer",
        lines=lines,
        place=place,
        from_user=bool(reply_to),
        reply_to=reply_to or "",
        sender_name=str(settings.smtp_from_name or "").strip() or "TeamVasudha",
        support_email=settings.support_email,
        year=istnow().year,
    )
    return _deliver_email(to, subject, html, headers=headers)


def send_alert_email(
    to: str,
    subject: str,
    message: str,
    *,
    village: str = "",
    language: str = "en",
    unsubscribe_url: Optional[str] = None,
    alert_type: str = "weather",
    heading: Optional[str] = None,
) -> EmailResult:
    """Send an alert email to one recipient from TeamVasudha. Never raises."""
    settings: Settings = current_app.config["SETTINGS"]
    lines = [line.strip() for line in str(message).splitlines() if line.strip()]
    is_weather = str(alert_type or "weather").lower() == "weather"
    if not heading:
        heading = "Weather warning" if is_weather else "Alert message"
    html = render_template(
        "emails/weather_alert.html",
        brand=BRAND_NAME,
        village=village,
        language=language,
        lines=lines,
        unsubscribe_url=unsubscribe_url,
        heading=heading,
        is_weather=is_weather,
        sender_name=str(settings.smtp_from_name or "").strip() or "TeamVasudha",
        year=istnow().year,
    )
    headers: Optional[Dict[str, str]] = None
    if unsubscribe_url:
        headers = {"List-Unsubscribe": f"<{unsubscribe_url}>"}
    return _deliver_email(to, subject, html, headers=headers)
