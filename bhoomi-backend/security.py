"""Password hashing, token generation, OTP hashing and request security helpers."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from flask import current_app, request

from config import Settings

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


# ------------------------------------------------------------------ Argon2id
@lru_cache(maxsize=8)
def _hasher(time_cost: int, memory_cost: int, parallelism: int) -> PasswordHasher:
    return PasswordHasher(
        time_cost=time_cost,
        memory_cost=memory_cost,
        parallelism=parallelism,
        hash_len=32,
        salt_len=16,
        type=Type.ID,  # Argon2id
    )


def _current_hasher() -> PasswordHasher:
    settings: Settings = current_app.config["SETTINGS"]
    return _hasher(
        settings.argon2_time_cost,
        settings.argon2_memory_cost,
        settings.argon2_parallelism,
    )


def hash_password(password: str) -> str:
    """Hash a password with Argon2id. Plaintext passwords are never stored."""
    if not isinstance(password, str) or not password:
        raise ValueError("Password is required.")
    return _current_hasher().hash(password)


def verify_password(password: Any, stored_hash: Any) -> Tuple[bool, bool]:
    """Verify a password against an Argon2id hash.

    Returns (is_valid, needs_rehash). Never raises on malformed hashes.
    """
    if not isinstance(password, str) or not isinstance(stored_hash, str) or not stored_hash:
        return False, False
    hasher = _current_hasher()
    try:
        hasher.verify(stored_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False, False
    except Exception:  # pragma: no cover - defensive
        return False, False
    try:
        return True, hasher.check_needs_rehash(stored_hash)
    except Exception:  # pragma: no cover - defensive
        return True, False


# --------------------------------------------------------------- tokens
def generate_token(nbytes: int = 32) -> str:
    """Cryptographically secure URL-safe token."""
    return secrets.token_urlsafe(nbytes)


def hash_token_sha256(token: str) -> str:
    """SHA-256 hash used for verification and reset tokens (never for passwords)."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def constant_time_equals(left: str, right: str) -> bool:
    if not isinstance(left, str) or not isinstance(right, str):
        return False
    return hmac.compare_digest(left.encode("utf-8"), right.encode("utf-8"))


def generate_otp(digits: int = 6) -> str:
    """Cryptographically secure numeric OTP."""
    upper = 10 ** digits
    return f"{secrets.randbelow(upper):0{digits}d}"


def hash_otp(otp: str, phone: str, purpose: str) -> str:
    """Keyed HMAC-SHA256 hash of an OTP bound to phone and purpose."""
    settings: Settings = current_app.config["SETTINGS"]
    message = f"{phone}:{purpose}:{otp}".encode("utf-8")
    return hmac.new(settings.secret_key.encode("utf-8"), message, hashlib.sha256).hexdigest()


def hash_email_verification_code(email: str, code: str) -> str:
    """Keyed HMAC-SHA256 hash of an email verification code bound to the address."""
    settings: Settings = current_app.config["SETTINGS"]
    message = f"{email}:email_verification:{code}".encode("utf-8")
    return hmac.new(settings.secret_key.encode("utf-8"), message, hashlib.sha256).hexdigest()


# --------------------------------------------------------------- CSRF / origin
def _normalize_origin(origin: str) -> Optional[str]:
    if not origin or origin in ("null", "about:srcdoc"):
        return None
    try:
        parsed = urlparse(origin)
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}".lower()


def allowed_origins() -> List[str]:
    settings: Settings = current_app.config["SETTINGS"]
    origins = {o.rstrip("/").lower() for o in settings.cors_origins}
    frontend = _normalize_origin(settings.frontend_url)
    if frontend:
        origins.add(frontend)
    host = request.host.lower()
    origins.add(f"http://{host}")
    origins.add(f"https://{host}")
    return sorted(origins)


def request_origin() -> Optional[str]:
    origin = request.headers.get("Origin")
    if origin:
        return _normalize_origin(origin) or "null"
    referer = request.headers.get("Referer")
    if referer:
        try:
            parsed = urlparse(referer)
            if parsed.scheme in ("http", "https") and parsed.netloc:
                return f"{parsed.scheme}://{parsed.netloc}".lower()
        except ValueError:
            return None
    return None


def origin_is_trusted() -> bool:
    """True when the request carries an Origin/Referer from our own site."""
    origin = request_origin()
    if origin is None or origin == "null":
        return False
    return origin in allowed_origins()


def has_bearer_token() -> bool:
    header = request.headers.get("Authorization", "")
    return header.lower().startswith("bearer ")


def has_auth_cookie() -> bool:
    settings: Settings = current_app.config["SETTINGS"]
    return bool(
        request.cookies.get("bhoomi_access") or request.cookies.get("bhoomi_refresh")
    )


def csrf_header_valid() -> bool:
    """Double-submit check: X-CSRF-Token must match the bhoomi_csrf cookie."""
    cookie = request.cookies.get("bhoomi_csrf")
    header = request.headers.get("X-CSRF-Token")
    if not cookie or not header:
        return False
    return constant_time_equals(cookie, header)


def csrf_protected_request_ok() -> bool:
    """Validate a state-changing request.

    Rules:
    - If an Origin/Referer is present, it must be a trusted origin.
    - Cookie-authenticated unsafe requests must also pass either the
      double-submit CSRF header or a trusted Origin/Referer.
    """
    if request.method.upper() in SAFE_METHODS:
        return True

    raw_origin = request.headers.get("Origin")
    if raw_origin is not None:
        normalized = _normalize_origin(raw_origin)
        if normalized is None or normalized not in allowed_origins():
            return False

    if has_bearer_token():
        # Explicit bearer tokens are not sent automatically by browsers.
        return True

    if not has_auth_cookie():
        return True

    if csrf_header_valid():
        return True
    return origin_is_trusted()


CSRF_EXEMPT_PATHS = {
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/refresh",
    "/api/auth/logout",
    "/api/auth/verify-email",
    "/api/auth/verify-email-code",
    "/api/auth/resend-verification",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/admin/login",
}


def sanitize_user_agent(user_agent: Optional[str]) -> str:
    if not user_agent:
        return ""
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", str(user_agent))
    return text.strip()[:400]


def describe_device(user_agent: Optional[str]) -> Dict[str, str]:
    """Small, dependency-free device summary stored with sessions and login logs."""
    ua = sanitize_user_agent(user_agent)
    lowered = ua.lower()
    browser = "Unknown"
    for name, token in (
        ("Edge", "edg/"),
        ("Opera", "opr/"),
        ("Chrome", "chrome/"),
        ("Firefox", "firefox/"),
        ("Safari", "safari/"),
    ):
        if token in lowered:
            browser = name
            break
    os_name = "Unknown"
    for name, token in (
        ("Windows", "windows"),
        ("Android", "android"),
        ("iOS", "iphone"),
        ("iPad", "ipad"),
        ("macOS", "mac os"),
        ("Linux", "linux"),
    ):
        if token in lowered:
            os_name = name
            break
    if "ipad" in lowered or "tablet" in lowered:
        device = "Tablet"
    elif "mobi" in lowered or "android" in lowered or "iphone" in lowered:
        device = "Mobile"
    else:
        device = "Desktop"
    return {
        "browser": browser,
        "os": os_name,
        "device": device,
        "user_agent": ua[:250],
    }
