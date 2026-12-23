"""Authentication, session management and user profile endpoints.

Endpoints (all under /api):
  POST /api/auth/register
  POST /api/auth/login            (existing frontend sign-in / first-time sign-up form)
  POST /api/auth/logout
  POST /api/auth/logout-all
  POST /api/auth/refresh
  GET  /api/auth/me
  GET  /api/auth/sessions
  DELETE /api/auth/sessions/<id>
  POST /api/auth/verify-email
  POST /api/auth/resend-verification
  POST /api/auth/forgot-password
  POST /api/auth/reset-password
  GET  /api/user/profile
  PUT  /api/user/profile
  POST /api/user/change-password
  POST /api/user/avatar
  GET  /api/user/avatar
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta
from functools import wraps
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from flask import Blueprint, current_app, g, make_response, request, send_file
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_jwt,
    get_jwt_identity,
    jwt_required,
    set_access_cookies,
    set_refresh_cookies,
    unset_jwt_cookies,
    verify_jwt_in_request,
)
from pydantic import ValidationError

from config import Settings
import db
import email_service
from extensions import api_error, api_ok, jwt, limiter
from models import (
    ChangePasswordPayload,
    ForgotPasswordPayload,
    ProfileUpdatePayload,
    RegisterPayload,
    ResetPasswordPayload,
    ResendVerificationPayload,
    VerifyEmailCodePayload,
    VerifyEmailPayload,
    user_document,
    utcnow,
)
from security import (
    constant_time_equals,
    describe_device,
    generate_otp,
    generate_token,
    hash_email_verification_code,
    hash_password,
    hash_token_sha256,
    sanitize_user_agent,
    verify_password,
)
from validators import (
    normalize_email,
    normalize_phone,
    pydantic_error_dict,
    sanitize_text,
    username_candidate,
    validate_full_name,
    validate_image_upload,
    validate_object_id,
    validate_password_strength,
    validate_place,
    validate_username,
)

logger = logging.getLogger("bhoomi.auth")

auth_bp = Blueprint("auth", __name__, url_prefix="/api")

CSRF_COOKIE_NAME = "bhoomi_csrf"


# --------------------------------------------------------------- helpers
def iso(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def client_ip() -> str:
    return sanitize_text(request.remote_addr or "", 64)


def public_user(user: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Safe user profile. Never includes password_hash or token data."""
    if not user:
        return None
    user_id = str(user.get("_id"))
    village = user.get("village") or ""
    district = user.get("district") or ""
    return {
        "_id": user_id,
        "id": user_id,
        "full_name": user.get("full_name"),
        "name": user.get("full_name"),
        "username": user.get("username"),
        "email": user.get("email"),
        "phone_number": user.get("phone_number"),
        "phone": user.get("phone_number"),
        "village": village,
        "district": district,
        "place": village or district,
        "preferred_language": user.get("preferred_language") or "en",
        "role": user.get("role") or "user",
        "is_email_verified": bool(user.get("is_email_verified")),
        "is_phone_verified": bool(user.get("is_phone_verified")),
        "is_active": bool(user.get("is_active")),
        "account_status": user.get("account_status"),
        "created_at": iso(user.get("created_at")),
        "updated_at": iso(user.get("updated_at")),
        "last_login_at": iso(user.get("last_login_at")),
        "email_verified_at": iso(user.get("email_verified_at")),
        "phone_verified_at": iso(user.get("phone_verified_at")),
        "has_avatar": bool(user.get("avatar_path")),
    }


def _json_body() -> Optional[Dict[str, Any]]:
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def _validation_failed(exc: ValidationError):
    errors = pydantic_error_dict(exc)
    first = next(iter(errors.values()), "Validation failed.")
    return api_error(first, errors=errors, status=422, ok=False, error=first)


def _device() -> Tuple[Dict[str, Any], str]:
    raw_agent = request.headers.get("User-Agent")
    return describe_device(raw_agent), sanitize_user_agent(raw_agent)


# ------------------------------------------------------ JWT configuration
@jwt.token_in_blocklist_loader
def _token_revoked(_jwt_header: Dict[str, Any], payload: Dict[str, Any]) -> bool:
    """Every access and refresh token must map to an active session."""
    sid = payload.get("sid")
    if not sid:
        return True
    session = db.get_session(sid)
    if not session or session.get("revoked_at") is not None:
        # A revoked/unknown refresh token means possible token reuse: revoke all sessions.
        if payload.get("type") == "refresh" and payload.get("sub"):
            db.revoke_all_sessions(payload.get("sub"))
        return True
    expires = session.get("expires_at")
    if expires is None or expires <= utcnow():
        if payload.get("type") == "refresh" and payload.get("sub"):
            db.revoke_all_sessions(payload.get("sub"))
        return True
    user = db.find_user_by_id(payload.get("sub"))
    if not user or not user.get("is_active") or user.get("account_status") != "active":
        return True
    if payload.get("type") == "access" and not user.get("is_email_verified"):
        return True
    return False


@jwt.unauthorized_loader
def _jwt_missing(_reason: str):
    return api_error("Authentication required.", status=401, ok=False, error="Authentication required.")


@jwt.invalid_token_loader
def _jwt_invalid(_reason: str):
    return api_error("Invalid authentication token.", status=401, ok=False, error="Invalid authentication token.")


@jwt.expired_token_loader
def _jwt_expired(_header: Dict[str, Any], _payload: Dict[str, Any]):
    return api_error(
        "Your session has expired. Sign in again.",
        status=401,
        ok=False,
        error="Your session has expired. Sign in again.",
    )


@jwt.revoked_token_loader
def _jwt_revoked(_header: Dict[str, Any], _payload: Dict[str, Any]):
    return api_error(
        "Session has been revoked. Sign in again.",
        status=401,
        ok=False,
        error="Session has been revoked. Sign in again.",
    )


@jwt.needs_fresh_token_loader
def _jwt_fresh(_header: Dict[str, Any], _payload: Dict[str, Any]):
    return api_error("Please sign in again.", status=401, ok=False)


# ---------------------------------------------------------- access control
def get_current_user(require_access: bool = True) -> Optional[Dict[str, Any]]:
    """Return the signed-in user, or None. Never raises for bad/missing tokens."""
    try:
        verify_jwt_in_request(optional=True, verify_type=require_access)
        identity = get_jwt_identity()
        claims = get_jwt()
    except Exception:
        return None
    if not identity:
        return None
    if require_access and claims.get("type") != "access":
        return None
    user = db.find_user_by_id(identity)
    if not user or not user.get("is_active") or user.get("account_status") != "active":
        return None
    if require_access and not user.get("is_email_verified"):
        return None
    return user


def try_current_user() -> Optional[Dict[str, Any]]:
    """Best-effort user lookup for pages or endpoints that work anonymously too."""
    try:
        return get_current_user(require_access=True)
    except Exception:
        return None


def auth_required(fn):
    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any):
        try:
            verify_jwt_in_request()
            claims = get_jwt()
            identity = get_jwt_identity()
        except Exception:
            return api_error(
                "Authentication required.", status=401, ok=False, error="Authentication required."
            )
        if not identity or claims.get("type") != "access":
            return api_error(
                "Authentication required.", status=401, ok=False, error="Authentication required."
            )
        user = db.find_user_by_id(identity)
        if not user or not user.get("is_active") or user.get("account_status") != "active":
            return api_error(
                "Authentication required.", status=401, ok=False, error="Authentication required."
            )
        if not user.get("is_email_verified"):
            return api_error(
                "Please verify your email first.",
                status=403,
                ok=False,
                error="Please verify your email first.",
            )
        g.current_user = user
        g.jwt_claims = claims
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any):
        try:
            verify_jwt_in_request()
            claims = get_jwt()
            identity = get_jwt_identity()
        except Exception:
            return api_error(
                "Authentication required.", status=401, ok=False, error="Authentication required."
            )
        if not identity or claims.get("type") != "access" or claims.get("role") != "admin":
            return api_error("Access forbidden.", status=403, ok=False, error="Access forbidden.")
        user = db.find_user_by_id(identity)
        if (
            not user
            or user.get("role") != "admin"
            or not user.get("is_active")
            or user.get("account_status") != "active"
        ):
            return api_error("Access forbidden.", status=403, ok=False, error="Access forbidden.")
        g.current_user = user
        g.jwt_claims = claims
        return fn(*args, **kwargs)

    return wrapper


# ---------------------------------------------------------- cookie helpers
def _set_auth_cookies(response, access_token: str, refresh_token: str):
    settings: Settings = current_app.config["SETTINGS"]
    set_access_cookies(response, access_token)
    set_refresh_cookies(response, refresh_token)
    response.set_cookie(
        CSRF_COOKIE_NAME,
        generate_token(24),
        max_age=settings.refresh_token_expires_days * 86400,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="Lax",
        path="/",
    )
    return response


def _clear_auth_cookies(response):
    settings: Settings = current_app.config["SETTINGS"]
    unset_jwt_cookies(response)
    response.delete_cookie(
        CSRF_COOKIE_NAME,
        path="/",
        secure=settings.cookie_secure,
        samesite="Lax",
        httponly=False,
    )
    return response


def _raw_refresh_token() -> Optional[str]:
    header = request.headers.get("Authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip() or None
    cookie_name = current_app.config.get("JWT_REFRESH_COOKIE_NAME", "bhoomi_refresh")
    return request.cookies.get(cookie_name)


def _create_session_tokens(user: Dict[str, Any]) -> Dict[str, Any]:
    settings: Settings = current_app.config["SETTINGS"]
    device, _ = _device()
    expires_at = utcnow() + timedelta(days=settings.refresh_token_expires_days)
    session_id = db.create_session(user["_id"], expires_at, device)
    claims = {"role": user.get("role") or "user", "sid": str(session_id)}
    access_token = create_access_token(identity=str(user["_id"]), additional_claims=claims)
    refresh_token = create_refresh_token(
        identity=str(user["_id"]), additional_claims={"role": user.get("role") or "user", "sid": str(session_id)}
    )
    try:
        jti = decode_token(refresh_token).get("jti")
    except Exception:  # pragma: no cover - defensive
        jti = None
    if jti:
        db.set_session_token(session_id, jti, hash_token_sha256(refresh_token))
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "session_id": str(session_id),
        "token_type": "Bearer",
        "expires_in": settings.access_token_expires_minutes * 60,
        "refresh_expires_at": expires_at.isoformat(),
    }


def _unique_username(full_name: str, email: str) -> str:
    base = username_candidate(full_name, email)
    candidate = base
    suffix = 2
    while db.username_exists(candidate) and suffix < 1000:
        tail = f"_{suffix}"
        candidate = (base[: 30 - len(tail)] + tail).strip("._-")
        suffix += 1
    return candidate


def _create_account(
    *,
    full_name: str,
    village: str,
    district: Optional[str],
    email: str,
    phone_number: Optional[str],
    password: str,
) -> Tuple[Optional[Dict[str, Any]], Optional[email_service.EmailResult], Optional[str]]:
    """Create an unverified account and send the verification email."""
    settings: Settings = current_app.config["SETTINGS"]
    username = _unique_username(full_name, email)
    document = user_document(
        full_name=full_name,
        username=username,
        email=email,
        phone_number=phone_number,
        village=village,
        district=district,
        password_hash=hash_password(password),
        role="user",
        is_email_verified=False,
    )
    token = generate_token(32)
    token_hash = hash_token_sha256(token)
    expires_at = utcnow() + timedelta(hours=settings.verification_token_hours)
    code = generate_otp(6)
    code_hash = hash_email_verification_code(email, code)
    code_expires_at = utcnow() + timedelta(minutes=settings.otp_ttl_minutes)

    def _persist(session: Any = None) -> Any:
        # Runs inside a MongoDB transaction when the server is a replica set;
        # otherwise unique indexes keep the standalone database consistent.
        new_id = db.create_user(document, session=session)
        db.save_email_verification_token(new_id, token_hash, expires_at, session=session)
        db.save_email_verification_code(new_id, code_hash, code_expires_at, session=session)
        return new_id

    try:
        user_id = db.run_in_transaction(_persist)
    except db.DuplicateResourceError as exc:
        return None, None, exc.field
    user = db.find_user_by_id(user_id)
    email_result = email_service.send_verification_email(user, token, code)
    db.add_activity(
        user_id,
        "account_created",
        "Account created",
        client_ip(),
        {"verification_email_sent": bool(email_result.ok)},
    )
    return user, email_result, None


# --------------------------------------------------------------- register
@auth_bp.post("/auth/register")
@limiter.limit("10 per hour")
def register():
    body = _json_body()
    if body is None:
        return api_error("Request body must be valid JSON.", status=400, ok=False, error="Request body must be valid JSON.")
    try:
        payload = RegisterPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    errors: Dict[str, str] = {}
    if payload.password != payload.confirm_password:
        errors["confirm_password"] = "Passwords do not match."
    password_errors = validate_password_strength(payload.password, payload.email, payload.full_name)
    if password_errors:
        errors["password"] = password_errors[0]
    if errors:
        first = next(iter(errors.values()))
        return api_error(first, errors=errors, status=422, ok=False, error=first)

    if db.email_exists(payload.email):
        message = "An account with this email already exists. Try signing in or resetting your password."
        return api_error(message, errors={"email": message}, status=409, ok=False, error=message)
    if payload.phone_number and db.phone_exists(payload.phone_number):
        message = "This phone number is already registered."
        return api_error(message, errors={"phone_number": message}, status=409, ok=False, error=message)

    user, email_result, duplicate = _create_account(
        full_name=payload.full_name,
        village=payload.village,
        district=payload.district,
        email=payload.email,
        phone_number=payload.phone_number,
        password=payload.password,
    )
    if duplicate or user is None:
        message = "An account with these details already exists. Try signing in."
        return api_error(message, status=409, ok=False, error=message)

    sent = bool(email_result and email_result.ok)
    message = (
        "Account created. Check your email for the 6-digit verification code, then enter it on the Sign up page."
        if sent
        else "Account created, but the verification email could not be sent. Try resending it later."
    )
    return api_ok(
        {
            "user": public_user(user),
            "verification_email_sent": sent,
        },
        message=message,
        status=201,
        ok=True,
    )


# ------------------------------------------------------------------ login
def _legacy_login_create(body: Dict[str, Any], email: str, password: str):
    """The existing frontend uses one form: a new email creates an account.

    The account is created unverified and a verification email is sent. The
    user cannot enter the app until the email is verified.
    """
    raw_name = body.get("name")
    raw_place = body.get("place")
    raw_phone = body.get("phone")
    errors: Dict[str, str] = {}
    name = place = phone = None
    try:
        name = validate_full_name(raw_name)
    except ValueError as exc:
        errors["name"] = str(exc)
    try:
        place = validate_place(raw_place, "Village or town")
    except ValueError as exc:
        errors["place"] = str(exc)
    try:
        phone = normalize_phone(raw_phone)
    except ValueError as exc:
        errors["phone"] = str(exc)
    password_errors = validate_password_strength(password, email, name if isinstance(name, str) else None)
    if password_errors:
        errors["password"] = password_errors[0]

    if errors:
        first = next(iter(errors.values()))
        return api_error(first, errors=errors, status=400, ok=False, error=first)

    if db.email_exists(email):
        # A concurrent registration created it; fall through as a normal sign-in.
        return None

    user, email_result, duplicate = _create_account(
        full_name=name,
        village=place,
        district=None,
        email=email,
        phone_number=phone,
        password=password,
    )
    if user is None:
        if duplicate == "email":
            return None
        message = "An account with these details already exists."
        return api_error(message, status=409, ok=False, error=message)

    device, agent = _device()
    db.add_login_log(
        user_id=user["_id"],
        login_status="failed",
        ip_address=client_ip(),
        user_agent=agent,
        device_information=device,
        failure_reason="email_not_verified",
    )
    sent = bool(email_result and email_result.ok)
    message = (
        "Account created. Check your email for the verification link and 6-digit code, then verify and sign in."
        if sent
        else "Account created, but the verification email could not be sent. Contact support or try resending later."
    )
    return api_error(
        message,
        status=403,
        ok=False,
        error=message,
        data={
            "requires_verification": True,
            "account_created": True,
            "verification_email_sent": sent,
        },
    )


@auth_bp.post("/auth/login")
@limiter.limit("20 per minute")
def login():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    settings: Settings = current_app.config["SETTINGS"]
    raw_email = body.get("email")
    raw_password = body.get("password")
    if not isinstance(raw_email, str) or not isinstance(raw_password, str) or not raw_password:
        return api_error(
            "Invalid email or password.", status=401, ok=False, error="Invalid email or password."
        )
    try:
        email = normalize_email(raw_email)
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    if len(raw_password) > 256:
        return api_error(
            "Invalid email or password.", status=401, ok=False, error="Invalid email or password."
        )

    device, agent = _device()
    ip = client_ip()
    user = db.find_user_by_email(email)

    if user is None:
        # Existing frontend experience: first-time sign-in creates the account.
        if any(key in body for key in ("name", "place", "phone")):
            outcome = _legacy_login_create(body, email, raw_password)
            if outcome is not None:
                return outcome
            user = db.find_user_by_email(email)
        if user is None:
            db.add_login_log(
                user_id=None,
                login_status="failed",
                ip_address=ip,
                user_agent=agent,
                device_information=device,
                failure_reason="invalid_credentials",
            )
            return api_error(
                "Invalid email or password.", status=401, ok=False, error="Invalid email or password."
            )

    # Account lockout check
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

    valid, needs_rehash = verify_password(raw_password, user.get("password_hash"))
    if not valid:
        db.record_failed_login(user["_id"], settings.login_max_attempts, settings.lockout_minutes)
        db.add_login_log(
            user_id=user["_id"],
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="invalid_credentials",
        )
        return api_error(
            "Invalid email or password.", status=401, ok=False, error="Invalid email or password."
        )

    if not user.get("is_active") or user.get("account_status") != "active":
        db.add_login_log(
            user_id=user["_id"],
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="account_inactive",
        )
        message = "This account is not active. Contact support."
        return api_error(message, status=403, ok=False, error=message)

    if not user.get("is_email_verified"):
        db.add_login_log(
            user_id=user["_id"],
            login_status="failed",
            ip_address=ip,
            user_agent=agent,
            device_information=device,
            failure_reason="email_not_verified",
        )
        message = "Please verify your email before signing in."
        return api_error(
            message,
            status=403,
            ok=False,
            error=message,
            data={"requires_verification": True},
        )

    if needs_rehash:
        try:
            db.update_password_hash(user["_id"], hash_password(raw_password))
        except Exception:  # pragma: no cover - rehash is best effort
            logger.warning("Password rehash failed.")

    db.set_last_login(user["_id"])
    tokens = _create_session_tokens(user)
    db.add_login_log(
        user_id=user["_id"],
        login_status="success",
        ip_address=ip,
        user_agent=agent,
        device_information=device,
        session_id=tokens["session_id"],
    )
    db.add_activity(user["_id"], "login", "User signed in", ip)
    refreshed = db.find_user_by_id(user["_id"]) or user
    safe = public_user(refreshed)
    response = make_response(
        api_ok(
            {
                "user": safe,
                "access_token": tokens["access_token"],
                "refresh_token": tokens["refresh_token"],
                "token_type": "Bearer",
                "expires_in": tokens["expires_in"],
                "refresh_expires_at": tokens["refresh_expires_at"],
            },
            message="Signed in.",
            ok=True,
            user=safe,
        )
    )
    _set_auth_cookies(response, tokens["access_token"], tokens["refresh_token"])
    return response


# ----------------------------------------------------------------- logout
@auth_bp.post("/auth/logout")
@limiter.limit("60 per minute")
def logout():
    claims: Dict[str, Any] = {}
    user = None
    try:
        verify_jwt_in_request(optional=True, verify_type=False)
        claims = get_jwt() or {}
        identity = get_jwt_identity()
        if identity:
            user = db.find_user_by_id(identity)
    except Exception:
        pass

    sid = claims.get("sid")
    if sid and user:
        db.revoke_session(sid)
        db.mark_logout_logs([sid])
        db.add_activity(user["_id"], "logout", "User signed out", client_ip())

    response = make_response(api_ok({"logged_out": True}, message="Signed out.", ok=True))
    _clear_auth_cookies(response)
    return response


@auth_bp.post("/auth/logout-all")
@limiter.limit("30 per minute")
@auth_required
def logout_all():
    user = g.current_user
    sessions = db.list_active_sessions(user["_id"])
    session_ids = [s["_id"] for s in sessions]
    revoked = db.revoke_all_sessions(user["_id"])
    db.mark_logout_logs(session_ids)
    db.add_activity(user["_id"], "logout_all", "All sessions signed out", client_ip(), {"sessions": revoked})
    response = make_response(
        api_ok({"revoked_sessions": revoked}, message="All sessions signed out.", ok=True)
    )
    _clear_auth_cookies(response)
    return response


@auth_bp.get("/auth/sessions")
@auth_required
def list_sessions():
    user = g.current_user
    current_sid = str(g.jwt_claims.get("sid") or "")
    sessions = db.list_active_sessions(user["_id"])
    data = [
        {
            "id": str(session["_id"]),
            "created_at": iso(session.get("created_at")),
            "expires_at": iso(session.get("expires_at")),
            "device_information": session.get("device_information") or {},
            "current": str(session["_id"]) == current_sid,
        }
        for session in sessions
    ]
    return api_ok({"sessions": data}, message="Active sessions retrieved.", ok=True)


@auth_bp.delete("/auth/sessions/<session_id>")
@auth_required
def revoke_session_endpoint(session_id: str):
    user = g.current_user
    try:
        oid = validate_object_id(session_id, "session id")
    except ValueError as exc:
        return api_error(str(exc), status=400, ok=False, error=str(exc))
    session = db.get_session(oid)
    if not session or session.get("user_id") != user["_id"]:
        return api_error("Session not found.", status=404, ok=False, error="Session not found.")
    db.revoke_session(oid)
    db.mark_logout_logs([oid])
    db.add_activity(user["_id"], "session_revoked", "Session revoked", client_ip(), {"session_id": str(oid)})
    response = make_response(api_ok({"revoked": True}, message="Session revoked.", ok=True))
    if str(oid) == str(g.jwt_claims.get("sid") or ""):
        _clear_auth_cookies(response)
    return response


@auth_bp.post("/auth/refresh")
@limiter.limit("60 per minute")
@jwt_required(refresh=True)
def refresh():
    claims = get_jwt()
    identity = get_jwt_identity()
    sid = claims.get("sid")
    jti = claims.get("jti")
    raw_token = _raw_refresh_token()
    session = db.get_session(sid)

    valid_session = bool(
        session
        and session.get("revoked_at") is None
        and session.get("expires_at") is not None
        and session["expires_at"] > utcnow()
        and session.get("token_jti") == jti
        and raw_token
        and constant_time_equals(hash_token_sha256(raw_token), session.get("token_hash") or "")
    )
    if not valid_session:
        # Possible refresh-token reuse: revoke the whole family.
        if identity:
            db.revoke_all_sessions(identity)
        message = "Session is no longer valid. Sign in again."
        return api_error(message, status=401, ok=False, error=message)

    user = db.find_user_by_id(identity)
    if (
        not user
        or not user.get("is_active")
        or user.get("account_status") != "active"
        or not user.get("is_email_verified")
    ):
        db.revoke_session(sid)
        message = "Session is no longer valid. Sign in again."
        return api_error(message, status=401, ok=False, error=message)

    # Rotate: create the replacement session, then revoke the old one atomically.
    tokens = _create_session_tokens(user)
    if not db.revoke_session(sid):
        db.delete_session(tokens["session_id"])
        message = "Session is no longer valid. Sign in again."
        return api_error(message, status=401, ok=False, error=message)
    db.add_activity(user["_id"], "token_refreshed", "Session refreshed", client_ip())
    response = make_response(
        api_ok(
            {
                "access_token": tokens["access_token"],
                "refresh_token": tokens["refresh_token"],
                "token_type": "Bearer",
                "expires_in": tokens["expires_in"],
            },
            message="Session refreshed.",
            ok=True,
        )
    )
    _set_auth_cookies(response, tokens["access_token"], tokens["refresh_token"])
    return response


# -------------------------------------------------------------- me + email
@auth_bp.get("/auth/me")
def me():
    user = try_current_user()
    if not user:
        return api_error("Not signed in.", status=401, ok=False, error="not signed in")
    safe = public_user(user)
    return api_ok({"user": safe}, message="Authenticated.", ok=True, user=safe)


def verify_email_with_token(token: str) -> Tuple[bool, str]:
    """Shared by POST /api/auth/verify-email and GET /verify-email."""
    token_hash = hash_token_sha256(token)
    doc, status = db.consume_email_verification_token(token_hash)
    if status == "used":
        return False, "This verification link was already used."
    if status == "expired":
        return False, "This verification link has expired. Request a new one."
    if status != "ok" or not doc:
        return False, "Invalid verification link."
    user = db.find_user_by_id(doc.get("user_id"))
    if not user:
        return False, "Invalid verification link."
    if user.get("is_email_verified"):
        return True, "Email is already verified."
    db.mark_email_verified(user["_id"])
    db.delete_email_verification_code(user["_id"])
    db.add_activity(user["_id"], "email_verified", "Email address verified", client_ip())
    return True, "Email verified. You can now sign in."


@auth_bp.post("/auth/verify-email")
@limiter.limit("20 per minute")
def verify_email():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = VerifyEmailPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    ok, message = verify_email_with_token(payload.token)
    if ok:
        return api_ok({"verified": True}, message=message, ok=True)
    return api_error(message, status=400, ok=False, error=message)


@auth_bp.post("/auth/verify-email-code")
@limiter.limit("20 per minute")
def verify_email_code():
    """Verify an email with the 6-digit code from the verification email."""
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = VerifyEmailCodePayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    settings: Settings = current_app.config["SETTINGS"]
    generic_invalid = "Invalid or expired verification code. Request a new code."
    user = db.find_user_by_email(payload.email)
    if user is None:
        return api_error(generic_invalid, status=400, ok=False, error=generic_invalid)
    if not user.get("is_active") or user.get("account_status") != "active":
        message = "This account is not active. Contact support."
        return api_error(message, status=403, ok=False, error=message)
    if user.get("is_email_verified"):
        return api_ok(
            {"verified": True}, message="Email is already verified. You can sign in.", ok=True
        )

    status, attempts_left = db.verify_email_verification_code(
        user["_id"],
        hash_email_verification_code(payload.email, payload.code),
        settings.otp_max_attempts,
    )
    if status == "ok":
        db.mark_email_verified(user["_id"])
        db.delete_email_verification_tokens(user["_id"])
        db.delete_email_verification_code(user["_id"])
        db.add_activity(user["_id"], "email_verified", "Email address verified", client_ip())
        return api_ok(
            {"verified": True, "email": user.get("email")},
            message="Email verified. You can sign in now.",
            ok=True,
        )
    if status == "expired":
        message = "This verification code has expired. Request a new code."
        return api_error(message, status=400, ok=False, error=message)
    if status == "too_many":
        message = "Too many wrong attempts. Request a new code."
        return api_error(message, status=429, ok=False, error=message)
    if status == "missing":
        message = "No verification code is active for this email. Request a new code."
        return api_error(message, status=400, ok=False, error=message)
    message = "Invalid verification code. Check the email and try again."
    return api_error(
        message, status=400, ok=False, error=message, data={"attempts_left": attempts_left}
    )


@auth_bp.post("/auth/resend-verification")
@limiter.limit("5 per 15 minutes")
def resend_verification():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ResendVerificationPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    settings: Settings = current_app.config["SETTINGS"]
    generic = "If that email is registered and not verified, a new verification email will arrive shortly."
    user = db.find_user_by_email(payload.email)
    if user and user.get("is_active") and not user.get("is_email_verified"):
        last = db.latest_email_token_created_at(user["_id"])
        if last is None or (utcnow() - last).total_seconds() >= settings.resend_cooldown_seconds:
            token = generate_token(32)
            code = generate_otp(6)
            db.save_email_verification_token(
                user["_id"],
                hash_token_sha256(token),
                utcnow() + timedelta(hours=settings.verification_token_hours),
            )
            db.save_email_verification_code(
                user["_id"],
                hash_email_verification_code(user["normalized_email"], code),
                utcnow() + timedelta(minutes=settings.otp_ttl_minutes),
            )
            email_service.send_verification_email(user, token, code)
            db.add_activity(
                user["_id"], "verification_resent", "Verification email requested", client_ip()
            )
    return api_ok({"requested": True}, message=generic, ok=True)


# ------------------------------------------------------------ password reset
@auth_bp.post("/auth/forgot-password")
@limiter.limit("5 per hour")
def forgot_password():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ForgotPasswordPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    settings: Settings = current_app.config["SETTINGS"]
    generic = "If that email is registered, a password reset link has been sent."
    user = db.find_user_by_email(payload.email)
    if user and user.get("is_active"):
        token = generate_token(32)
        db.save_password_reset_token(
            user["_id"],
            hash_token_sha256(token),
            utcnow() + timedelta(minutes=settings.reset_token_minutes),
        )
        email_service.send_password_reset_email(user, token)
        db.add_activity(user["_id"], "password_reset_requested", "Password reset requested", client_ip())
    return api_ok({"requested": True}, message=generic, ok=True)


@auth_bp.post("/auth/reset-password")
@limiter.limit("10 per hour")
def reset_password():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ResetPasswordPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    errors: Dict[str, str] = {}
    if payload.new_password != payload.confirm_password:
        errors["confirm_password"] = "Passwords do not match."
    password_errors = validate_password_strength(payload.new_password)
    if password_errors:
        errors["new_password"] = password_errors[0]
    if errors:
        first = next(iter(errors.values()))
        return api_error(first, errors=errors, status=422, ok=False, error=first)

    doc, status = db.consume_password_reset_token(hash_token_sha256(payload.token))
    if status != "ok" or not doc:
        message = "Invalid or expired reset link. Request a new one."
        return api_error(message, status=400, ok=False, error=message)
    user = db.find_user_by_id(doc.get("user_id"))
    if not user:
        message = "Invalid or expired reset link. Request a new one."
        return api_error(message, status=400, ok=False, error=message)

    db.update_password_hash(user["_id"], hash_password(payload.new_password))
    sessions = db.list_active_sessions(user["_id"])
    db.revoke_all_sessions(user["_id"])
    db.mark_logout_logs([s["_id"] for s in sessions])
    db.add_activity(user["_id"], "password_reset", "Password reset completed", client_ip())
    return api_ok({"reset": True}, message="Password reset. Sign in with your new password.", ok=True)


@auth_bp.post("/user/change-password")
@limiter.limit("20 per hour")
@auth_required
def change_password():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ChangePasswordPayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)
    user = g.current_user

    valid, _ = verify_password(payload.current_password, user.get("password_hash"))
    if not valid:
        message = "Current password is not correct."
        return api_error(message, errors={"current_password": message}, status=400, ok=False, error=message)

    errors: Dict[str, str] = {}
    if payload.new_password != payload.confirm_password:
        errors["confirm_password"] = "Passwords do not match."
    password_errors = validate_password_strength(
        payload.new_password, user.get("email"), user.get("full_name")
    )
    if password_errors:
        errors["new_password"] = password_errors[0]
    if errors:
        first = next(iter(errors.values()))
        return api_error(first, errors=errors, status=422, ok=False, error=first)

    db.update_password_hash(user["_id"], hash_password(payload.new_password))
    sessions = db.list_active_sessions(user["_id"])
    db.revoke_all_sessions(user["_id"])
    db.mark_logout_logs([s["_id"] for s in sessions])
    db.add_activity(user["_id"], "password_changed", "Password changed", client_ip())
    response = make_response(
        api_ok({"changed": True}, message="Password changed. Sign in again.", ok=True)
    )
    _clear_auth_cookies(response)
    return response


# ----------------------------------------------------------------- profile
@auth_bp.get("/user/profile")
@auth_required
def get_profile():
    return api_ok({"user": public_user(g.current_user)}, message="Profile retrieved.", ok=True)


@auth_bp.put("/user/profile")
@limiter.limit("30 per hour")
@auth_required
def update_profile():
    body = _json_body()
    if body is None:
        return api_error("Invalid request.", status=400, ok=False, error="Invalid request.")
    try:
        payload = ProfileUpdatePayload.model_validate(body)
    except ValidationError as exc:
        return _validation_failed(exc)

    user = g.current_user
    provided = payload.model_fields_set
    fields: Dict[str, Any] = {}

    if "full_name" in provided and payload.full_name is not None:
        fields["full_name"] = payload.full_name
    if "village" in provided and payload.village is not None:
        fields["village"] = payload.village
    if "district" in provided and payload.district is not None:
        fields["district"] = payload.district
    if "preferred_language" in provided and payload.preferred_language is not None:
        fields["preferred_language"] = payload.preferred_language
    if "username" in provided and payload.username is not None:
        if payload.username != user.get("username") and db.username_exists(payload.username):
            message = "That username is already taken."
            return api_error(message, errors={"username": message}, status=409, ok=False, error=message)
        fields["username"] = payload.username
    if "phone_number" in provided and payload.phone_number is not None:
        if payload.phone_number != user.get("phone_number"):
            if db.phone_exists(payload.phone_number, exclude_user_id=user["_id"]):
                message = "This phone number is already registered."
                return api_error(
                    message, errors={"phone_number": message}, status=409, ok=False, error=message
                )
            fields["phone_number"] = payload.phone_number
            fields["is_phone_verified"] = False
            fields["phone_verified_at"] = None

    if not fields:
        return api_ok({"user": public_user(user)}, message="No changes applied.", ok=True)

    try:
        updated = db.update_user(user["_id"], fields)
    except db.DuplicateResourceError:
        message = "These details are already used by another account."
        return api_error(message, status=409, ok=False, error=message)
    if not updated:
        return api_error("Profile could not be updated.", status=500, ok=False)

    db.add_activity(
        user["_id"],
        "profile_updated",
        "Profile updated",
        client_ip(),
        {"fields": sorted(fields.keys())},
    )
    return api_ok({"user": public_user(updated)}, message="Profile updated.", ok=True)


# ------------------------------------------------------------------ avatar
def _upload_root() -> Path:
    return Path(current_app.config["SETTINGS"].upload_folder).resolve()


def _avatar_path(filename: str) -> Path:
    root = (_upload_root() / "avatars").resolve()
    candidate = (root / filename).resolve()
    if root != candidate.parent:
        raise ValueError("Invalid file path.")
    return candidate


@auth_bp.post("/user/avatar")
@limiter.limit("20 per hour")
@auth_required
def upload_avatar():
    user = g.current_user
    file = request.files.get("avatar") or request.files.get("file")
    if file is None:
        return api_error("No file was uploaded.", status=400, ok=False, error="No file was uploaded.")
    try:
        extension = validate_image_upload(file, max_bytes=2 * 1024 * 1024)
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False, error=str(exc))

    avatar_dir = _upload_root() / "avatars"
    avatar_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{user['_id']}_{uuid.uuid4().hex}.{extension}"
    target = _avatar_path(filename)
    file.save(target)
    try:
        target.chmod(0o600)
    except OSError:
        pass

    previous = user.get("avatar_path")
    db.update_user(user["_id"], {"avatar_path": f"avatars/{filename}"})
    if isinstance(previous, str) and previous.startswith("avatars/"):
        try:
            old_file = _avatar_path(previous.split("/", 1)[1])
            if old_file.exists():
                old_file.unlink()
        except (ValueError, OSError):
            pass
    db.add_activity(user["_id"], "profile_updated", "Profile photo updated", client_ip(), {"fields": ["avatar"]})
    return api_ok(
        {"avatar_path": f"avatars/{filename}", "url": "/api/user/avatar"},
        message="Profile photo updated.",
        ok=True,
    )


@auth_bp.get("/user/avatar")
@auth_required
def get_avatar():
    user = g.current_user
    avatar_path = user.get("avatar_path")
    if not isinstance(avatar_path, str) or not avatar_path.startswith("avatars/"):
        return api_error("No profile photo found.", status=404, ok=False, error="No profile photo found.")
    try:
        target = _avatar_path(avatar_path.split("/", 1)[1])
    except ValueError:
        return api_error("No profile photo found.", status=404, ok=False)
    if not target.is_file():
        return api_error("No profile photo found.", status=404, ok=False)
    return send_file(target, mimetype="image/jpeg" if target.suffix == ".jpg" else f"image/{target.suffix[1:]}", max_age=0)
