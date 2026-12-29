"""Shared Flask extension instances and API response helpers."""
from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

from flask import Response, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

# Rate limiter. The storage URI is read from RATELIMIT_STORAGE_URI in
# create_app(); deleting the default here means the configured Redis/Memcached
# URI is actually used instead of being silently overridden by "memory://".
limiter = Limiter(key_func=get_remote_address)

# JWT manager for access and refresh tokens.
jwt = JWTManager()

# CORS is limited to the configured allowlist in create_app().
cors = CORS()


def api_ok(
    data: Optional[Any] = None,
    message: str = "Operation completed successfully.",
    status: int = 200,
    **extra: Any,
) -> Tuple[Response, int]:
    """Return the standard success envelope: {success, message, data, errors}."""
    payload: Dict[str, Any] = {
        "success": True,
        "message": message,
        "data": data,
        "errors": None,
    }
    payload.update(extra)
    return jsonify(payload), status


def api_error(
    message: str = "Request failed.",
    errors: Optional[Dict[str, Any]] = None,
    status: int = 400,
    **extra: Any,
) -> Tuple[Response, int]:
    """Return the standard error envelope: {success, message, data, errors}."""
    payload: Dict[str, Any] = {
        "success": False,
        "message": message,
        "data": None,
        "errors": errors or {},
    }
    payload.update(extra)
    return jsonify(payload), status


# Friendly default messages for HTTP errors.
HTTP_MESSAGES = {
    400: "Invalid request.",
    401: "Authentication required.",
    403: "Access forbidden.",
    404: "Resource not found.",
    405: "Method not allowed.",
    409: "Resource conflict.",
    413: "Request is too large.",
    415: "Unsupported media type.",
    422: "Validation failed.",
    429: "Rate limit exceeded. Try again later.",
    500: "Internal server error.",
    503: "Service unavailable. Try again later.",
}
