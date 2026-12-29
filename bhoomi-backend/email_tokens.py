"""Signed tokens for one-click alert unsubscribe links.

The tokens are signed with the application ``SECRET_KEY``. They carry only the
user id and the lower-cased email address; no secret account data is embedded.
"""
from __future__ import annotations

from typing import Any, Optional, Tuple

from flask import current_app
from itsdangerous import BadData, URLSafeTimedSerializer

ALERT_UNSUBSCRIBE_SALT = "bhoomi-alert-unsubscribe-v1"


def _serializer(salt: str) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt=salt)


def _normalize_email(email: Any) -> str:
    return str(email or "").strip().lower()


def _make_token(salt: str, user_id: Any, email: str) -> str:
    return _serializer(salt).dumps({"u": str(user_id), "e": _normalize_email(email)})


def _parse_token(salt: str, token: str, *, max_age: Optional[int]) -> Optional[Tuple[str, str]]:
    if not isinstance(token, str) or not token or len(token) > 512:
        return None
    try:
        data = _serializer(salt).loads(token, max_age=max_age)
    except BadData:
        return None
    if not isinstance(data, dict):
        return None
    user_id = data.get("u")
    email = _normalize_email(data.get("e"))
    if not isinstance(user_id, str) or not user_id or not email or "@" not in email:
        return None
    return user_id, email


def make_alert_unsubscribe_token(user_id: Any, email: str) -> str:
    return _make_token(ALERT_UNSUBSCRIBE_SALT, user_id, email)


def parse_alert_unsubscribe_token(token: str) -> Optional[Tuple[str, str]]:
    return _parse_token(ALERT_UNSUBSCRIBE_SALT, token, max_age=None)
