"""Everything VASUDHA saves and looks up.

When MONGODB_URI is set, the data lives in MongoDB (for example MongoDB Atlas).
When it is empty, the data lives in plain JSON files on this computer (see
store.py). Callers pass validated values, never raw user dictionaries.
"""
from __future__ import annotations

import hmac
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple

from models import COLLECTIONS, activity_document, login_log_document, utcnow
from store import (
    ASCENDING,
    DESCENDING,
    Collection,
    DuplicateValueError,
    LocalStore,
    MongoStore,
    ObjectId,
    StoreError,
)
from validators import parse_object_id

_store: Optional[LocalStore] = None

SAFE_USER_PROJECTION: Dict[str, int] = {"password_hash": 0}
SESSION_PUBLIC_PROJECTION: Dict[str, int] = {"token_hash": 0, "token_jti": 0}

# Logs keep only their newest entries so the files stay small.
LOG_LIMIT = 5000


class DuplicateResourceError(Exception):
    """Raised when a value that must be unique is already taken."""

    def __init__(self, field: str):
        super().__init__(field)
        self.field = field


# ---------------------------------------------------------------- opening
def init_db(settings: Any) -> None:
    """Open MongoDB when MONGODB_URI is set, else the data folder. Safe to call again."""
    global _store
    at_once = timedelta(0)
    # Codes and sessions stay a little longer so people are told "expired".
    later = timedelta(hours=1)
    old = timedelta(days=settings.log_retention_days)
    rules: Dict[str, Dict[str, Any]] = {
        "users": {"unique": ("normalized_email", "username", "phone_number")},
        "sessions": {"unique": ("token_jti",), "expires": ("expires_at", at_once), "indexes": (("user_id",),)},
        "email_tokens": {"unique": ("token_hash",), "expires": ("expires_at", later), "indexes": (("user_id",),)},
        "email_codes": {"unique": ("user_id",), "expires": ("expires_at", later)},
        "reset_tokens": {"unique": ("user_id",), "expires": ("expires_at", later)},
        "alert_subscriptions": {"unique": ("user_id",)},
        "scheduler_locks": {"unique": ("key",)},
        "login_logs": {"expires": ("login_time", old), "keep": LOG_LIMIT},
        "activity_logs": {"expires": ("timestamp", old), "keep": LOG_LIMIT, "indexes": (("user_id", "timestamp"),)},
        "notification_logs": {"expires": ("created_at", old), "keep": LOG_LIMIT, "indexes": (("user_id", "created_at"),)},
        "search_logs": {"expires": ("timestamp", old), "keep": LOG_LIMIT, "indexes": (("user_id", "timestamp"),)},
        "agricultural_records": {"indexes": (("user_id", "submitted_at"),)},
        "planner_tasks": {"indexes": (("user_id", "task_date"),)},
        "reports": {"indexes": (("user_id", "generated_at"),)},
        "soil_scans": {"indexes": (("user_id", "created_at"),)},
        "kisan_chats": {"indexes": (("user_id", "created_at"), ("user_id", "conversation_id", "created_at"))},
        "kisan_conversations": {"indexes": (("user_id", "updated_at"),)},
        "report_schedules": {"unique": ("user_id",), "indexes": (("is_active", "next_run_at"),)},
    }
    use_mongodb = bool(str(getattr(settings, "mongodb_uri", "") or "").strip()) and not settings.testing
    if use_mongodb:
        mongo = MongoStore(
            settings.mongodb_uri,
            settings.mongodb_database or "mydb",
            max_pool_size=getattr(settings, "mongodb_max_pool_size", 50),
        )
        for name, file_name in COLLECTIONS.items():
            mongo.add(file_name, **rules.get(name, {}))
        _store = mongo
        try:
            mongo.check()
        except StoreError as exc:
            # The app still starts. /api/health reports the database as unavailable.
            logging.getLogger("bhoomi.db").error("MongoDB is not reachable at startup: %s", exc)
        return

    store = LocalStore(settings.data_folder)
    for name, file_name in COLLECTIONS.items():
        store.add(file_name, **rules.get(name, {}))
    store.check()
    _store = store


def close_db() -> None:
    global _store
    store, _store = _store, None
    close = getattr(store, "close", None)
    if callable(close):
        close()


def get_store() -> Any:
    if _store is None:
        raise StoreError("The data store has not been opened yet.")
    return _store


def ping_db() -> bool:
    """True when the database or data folder can be read and written."""
    try:
        get_store().check()
        return True
    except StoreError:
        return False


def collection(name: str) -> Collection:
    return get_store()[COLLECTIONS.get(name, name)]


def clear_collections() -> None:
    """Delete every document (used by tests)."""
    for item in get_store():
        item.delete_all({})


def _page(page: int, per_page: int) -> Tuple[int, int]:
    page = max(1, int(page or 1))
    per_page = max(1, min(100, int(per_page or 20)))
    return (page - 1) * per_page, per_page


# ------------------------------------------------------------------ users
def _taken(exc: DuplicateValueError) -> DuplicateResourceError:
    return DuplicateResourceError("email" if exc.field == "normalized_email" else exc.field)


def create_user(document: Dict[str, Any]) -> ObjectId:
    try:
        return collection("users").insert(document)
    except DuplicateValueError as exc:
        raise _taken(exc) from exc


def find_user_by_id(user_id: Any) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    return collection("users").find_one({"_id": oid})


def find_safe_user_by_id(user_id: Any) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    return collection("users").find_one({"_id": oid}, SAFE_USER_PROJECTION)


def find_user_by_email(normalized_email: str) -> Optional[Dict[str, Any]]:
    return collection("users").find_one({"normalized_email": normalized_email})


def find_user_by_username(username: str) -> Optional[Dict[str, Any]]:
    return collection("users").find_one({"username": username}, SAFE_USER_PROJECTION)


def find_user_by_phone(phone_number: str) -> Optional[Dict[str, Any]]:
    return collection("users").find_one({"phone_number": phone_number}, SAFE_USER_PROJECTION)


def username_exists(username: str) -> bool:
    return collection("users").count({"username": username}) > 0


def email_exists(normalized_email: str) -> bool:
    return collection("users").count({"normalized_email": normalized_email}) > 0


def phone_exists(phone_number: str, exclude_user_id: Any = None) -> bool:
    query: Dict[str, Any] = {"phone_number": phone_number}
    oid = parse_object_id(exclude_user_id)
    if oid is not None:
        query["_id"] = {"$ne": oid}
    return collection("users").count(query) > 0


def update_user(user_id: Any, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None or not fields:
        return None
    update: Dict[str, Any] = dict(fields)
    update["updated_at"] = utcnow()
    try:
        return collection("users").update(
            {"_id": oid}, {"$set": update}
        )
    except DuplicateValueError as exc:
        raise _taken(exc) from exc


def set_last_login(user_id: Any, when: Optional[datetime] = None) -> None:
    oid = parse_object_id(user_id)
    if oid is None:
        return
    now = when or utcnow()
    collection("users").update(
        {"_id": oid},
        {
            "$set": {
                "last_login_at": now,
                "failed_login_attempts": 0,
                "locked_until": None,
                "updated_at": now,
            }
        },
    )


def record_failed_login(user_id: Any, max_attempts: int, lockout_minutes: int) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    now = utcnow()
    user = collection("users").update(
        {"_id": oid},
        {"$inc": {"failed_login_attempts": 1}, "$set": {"updated_at": now}},
    )
    if user and int(user.get("failed_login_attempts", 0)) >= int(max_attempts):
        locked_until = now + timedelta(minutes=int(lockout_minutes))
        user = collection("users").update(
            {"_id": oid},
            {"$set": {"locked_until": locked_until, "updated_at": now}},
        )
    return user


def clear_login_failures(user_id: Any) -> None:
    oid = parse_object_id(user_id)
    if oid is None:
        return
    collection("users").update(
        {"_id": oid},
        {"$set": {"failed_login_attempts": 0, "locked_until": None, "updated_at": utcnow()}},
    )


def mark_email_verified(user_id: Any, when: Optional[datetime] = None) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    now = when or utcnow()
    return collection("users").update(
        {"_id": oid},
        {
            "$set": {
                "is_email_verified": True,
                "email_verified_at": now,
                "updated_at": now,
            }
        },
    )


def mark_phone_verified(user_id: Any, when: Optional[datetime] = None) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    now = when or utcnow()
    return collection("users").update(
        {"_id": oid},
        {"$set": {"is_phone_verified": True, "phone_verified_at": now, "updated_at": now}},
    )


def update_password_hash(user_id: Any, password_hash: str) -> bool:
    oid = parse_object_id(user_id)
    if oid is None:
        return False
    result = collection("users").update(
        {"_id": oid},
        {
            "$set": {
                "password_hash": password_hash,
                "failed_login_attempts": 0,
                "locked_until": None,
                "updated_at": utcnow(),
            }
        },
    )
    return result is not None


def set_user_status(user_id: Any, account_status: str, is_active: bool) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    collection("users").update(
        {"_id": oid},
        {"$set": {"account_status": account_status, "is_active": bool(is_active), "updated_at": utcnow()}},
    )
    return find_safe_user_by_id(oid)


def list_users(
    page: int = 1, per_page: int = 20, account_status: Optional[str] = None, role: Optional[str] = None
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    if account_status:
        query["account_status"] = account_status
    if role:
        query["role"] = role
    skip, limit = _page(page, per_page)
    total = collection("users").count(query)
    docs = (
        collection("users")
        .find(query, SAFE_USER_PROJECTION)
        .sort("created_at", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


def count_users(role: Optional[str] = None) -> int:
    query: Dict[str, Any] = {}
    if role:
        query["role"] = role
    return collection("users").count(query)


# --------------------------------------------------------- tokens (email/reset)
def save_email_verification_token(
    user_id: ObjectId, token_hash: str, expires_at: datetime
) -> ObjectId:
    now = utcnow()
    col = collection("email_tokens")
    col.delete_all({"user_id": user_id, "used_at": None})
    return col.insert(
        {
            "user_id": user_id,
            "token_hash": token_hash,
            "created_at": now,
            "expires_at": expires_at,
            "used_at": None,
        },
    )


def _consume_token(col_name: str, token_hash: str) -> Tuple[Optional[Dict[str, Any]], str]:
    now = utcnow()
    col = collection(col_name)
    doc = col.find_one({"token_hash": token_hash})
    if not doc:
        return None, "invalid"
    if doc.get("used_at") is not None:
        return doc, "used"
    result = col.update(
        {"_id": doc["_id"], "used_at": None, "expires_at": {"$gt": now}},
        {"$set": {"used_at": now}},
    )
    if result is not None:
        return doc, "ok"
    refreshed = col.find_one({"_id": doc["_id"]})
    if refreshed and refreshed.get("used_at") is not None:
        return refreshed, "used"
    return doc, "expired"


def consume_email_verification_token(token_hash: str) -> Tuple[Optional[Dict[str, Any]], str]:
    return _consume_token("email_tokens", token_hash)


def create_user_with_code(
    document: Dict[str, Any], code_hash: str, expires_at: datetime
) -> ObjectId:
    """Save a new account and its email code, or neither of them."""
    user_id = create_user(document)
    try:
        save_email_verification_code(user_id, code_hash, expires_at)
    except Exception:
        collection("users").delete({"_id": user_id})
        raise
    return user_id


def latest_email_code_created_at(user_id: ObjectId) -> Optional[datetime]:
    doc = collection("email_codes").find_one({"user_id": user_id}, {"created_at": 1})
    return doc.get("created_at") if doc else None


def save_email_verification_code(
    user_id: ObjectId, code_hash: str, expires_at: datetime
) -> ObjectId:
    """Store one hashed 6-digit email code per user. Older codes are replaced."""
    now = utcnow()
    col = collection("email_codes")
    col.delete_all({"user_id": user_id})
    return col.insert(
        {
            "user_id": user_id,
            "code_hash": code_hash,
            "created_at": now,
            "expires_at": expires_at,
            "attempts": 0,
        },
    )


def verify_email_verification_code(
    user_id: ObjectId, code_hash: str, max_attempts: int = 5
) -> Tuple[str, int]:
    """Check a 6-digit email code.

    Returns (status, attempts_left) where status is one of:
    ok, invalid, expired, too_many, missing. A correct code is deleted (single use).
    """
    now = utcnow()
    col = collection("email_codes")
    doc = col.find_one({"user_id": user_id})
    if not doc:
        return "missing", 0
    expires_at = doc.get("expires_at")
    if not isinstance(expires_at, datetime) or expires_at <= now:
        col.delete({"_id": doc["_id"]})
        return "expired", 0
    attempts = int(doc.get("attempts") or 0)
    stored = str(doc.get("code_hash") or "")
    if not hmac.compare_digest(stored, str(code_hash)):
        attempts += 1
        if attempts >= max_attempts:
            col.delete({"_id": doc["_id"]})
            return "too_many", 0
        col.update({"_id": doc["_id"]}, {"$inc": {"attempts": 1}})
        return "invalid", max(0, max_attempts - attempts)
    result = col.delete({"_id": doc["_id"], "code_hash": stored})
    if result is not None:
        return "ok", 0
    return "invalid", 0


def delete_email_verification_code(user_id: ObjectId) -> None:
    collection("email_codes").delete_all({"user_id": user_id})


def delete_email_verification_tokens(user_id: ObjectId) -> None:
    collection("email_tokens").delete_all({"user_id": user_id})


def save_password_reset_code(
    user_id: ObjectId, code_hash: str, expires_at: datetime
) -> ObjectId:
    """Store one hashed 6-digit password reset code per user."""
    now = utcnow()
    col = collection("reset_tokens")
    col.delete_all({"user_id": user_id})
    return col.insert(
        {
            "user_id": user_id,
            "code_hash": code_hash,
            "created_at": now,
            "expires_at": expires_at,
            "attempts": 0,
        }
    )


def verify_password_reset_code(
    user_id: ObjectId, code_hash: str, max_attempts: int = 5
) -> Tuple[str, int]:
    """Check a 6-digit password reset code (single use).

    Returns (status, attempts_left) where status is one of:
    ok, invalid, expired, too_many, missing.
    """
    now = utcnow()
    col = collection("reset_tokens")
    doc = col.find_one({"user_id": user_id})
    if not doc:
        return "missing", 0
    expires_at = doc.get("expires_at")
    if not isinstance(expires_at, datetime) or expires_at <= now:
        col.delete({"_id": doc["_id"]})
        return "expired", 0
    attempts = int(doc.get("attempts") or 0)
    stored = str(doc.get("code_hash") or "")
    if not hmac.compare_digest(stored, str(code_hash)):
        attempts += 1
        if attempts >= max_attempts:
            col.delete({"_id": doc["_id"]})
            return "too_many", 0
        col.update({"_id": doc["_id"]}, {"$inc": {"attempts": 1}})
        return "invalid", max(0, max_attempts - attempts)
    result = col.delete({"_id": doc["_id"], "code_hash": stored})
    if result is not None:
        return "ok", 0
    return "invalid", 0


def delete_password_reset_code(user_id: ObjectId) -> None:
    collection("reset_tokens").delete_all({"user_id": user_id})


# --------------------------------------------------------------- sessions
def create_session(
    user_id: ObjectId, expires_at: datetime, device_information: Optional[Dict[str, Any]] = None
) -> ObjectId:
    now = utcnow()
    session_id = ObjectId()
    collection("sessions").insert(
        {
            "_id": session_id,
            "user_id": user_id,
            "token_jti": None,
            "token_hash": None,
            "created_at": now,
            "expires_at": expires_at,
            "revoked_at": None,
            "device_information": device_information or {},
        }
    )
    return session_id


def set_session_token(session_id: ObjectId, token_jti: str, token_hash: str) -> bool:
    result = collection("sessions").update(
        {"_id": session_id},
        {"$set": {"token_jti": token_jti, "token_hash": token_hash}},
    )
    return result is not None


def get_session(session_id: Any) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(session_id)
    if oid is None:
        return None
    return collection("sessions").find_one({"_id": oid})


def delete_session(session_id: Any) -> None:
    oid = parse_object_id(session_id)
    if oid is not None:
        collection("sessions").delete({"_id": oid})


def revoke_session(session_id: Any) -> bool:
    oid = parse_object_id(session_id)
    if oid is None:
        return False
    now = utcnow()
    result = collection("sessions").update_all(
        {"_id": oid, "revoked_at": None}, {"$set": {"revoked_at": now}}
    )
    return result > 0


def revoke_all_sessions(user_id: Any, except_session_id: Any = None) -> int:
    oid = parse_object_id(user_id)
    if oid is None:
        return 0
    query: Dict[str, Any] = {"user_id": oid, "revoked_at": None}
    except_oid = parse_object_id(except_session_id)
    if except_oid is not None:
        query["_id"] = {"$ne": except_oid}
    result = collection("sessions").update_all(query, {"$set": {"revoked_at": utcnow()}})
    return result


def list_active_sessions(user_id: Any) -> List[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return []
    cursor = (
        collection("sessions")
        .find(
            {"user_id": oid, "revoked_at": None, "expires_at": {"$gt": utcnow()}},
            SESSION_PUBLIC_PROJECTION,
        )
        .sort("created_at", DESCENDING)
    )
    return list(cursor)


# --------------------------------------------------------- logs & activity
def add_login_log(
    *,
    user_id: Any = None,
    login_status: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    device_information: Optional[Dict[str, Any]] = None,
    session_id: Any = None,
    failure_reason: Optional[str] = None,
) -> ObjectId:
    doc = login_log_document(
        user_id=parse_object_id(user_id) if user_id is not None else None,
        login_status=login_status,
        ip_address=ip_address,
        user_agent=user_agent,
        device_information=device_information,
        session_id=parse_object_id(session_id) if session_id is not None else None,
        failure_reason=failure_reason,
    )
    return collection("login_logs").insert(doc)


def mark_logout_logs(session_ids: Iterable[Any], when: Optional[datetime] = None) -> int:
    oids = [parse_object_id(sid) for sid in session_ids]
    oids = [oid for oid in oids if oid is not None]
    if not oids:
        return 0
    result = collection("login_logs").update_all(
        {"session_id": {"$in": oids}, "logout_time": None},
        {"$set": {"logout_time": when or utcnow()}},
    )
    return result


def list_login_logs(
    user_id: Any = None,
    login_status: Optional[str] = None,
    page: int = 1,
    per_page: int = 20,
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    oid = parse_object_id(user_id)
    if oid is not None:
        query["user_id"] = oid
    if login_status:
        query["login_status"] = login_status
    skip, limit = _page(page, per_page)
    total = collection("login_logs").count(query)
    docs = (
        collection("login_logs")
        .find(query)
        .sort("login_time", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


def add_activity(
    user_id: Any,
    activity_type: str,
    description: str,
    ip_address: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> ObjectId:
    doc = activity_document(
        user_id=parse_object_id(user_id),
        activity_type=activity_type,
        activity_description=description,
        ip_address=ip_address,
        metadata=metadata or {},
    )
    return collection("activity_logs").insert(doc)


def list_activity(
    user_id: Any = None,
    activity_type: Optional[str] = None,
    page: int = 1,
    per_page: int = 20,
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    oid = parse_object_id(user_id)
    if oid is not None:
        query["user_id"] = oid
    if activity_type:
        query["activity_type"] = activity_type
    skip, limit = _page(page, per_page)
    total = collection("activity_logs").count(query)
    docs = (
        collection("activity_logs")
        .find(query)
        .sort("timestamp", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


# ------------------------------------------------------ agricultural records
def create_agricultural_record(document: Dict[str, Any]) -> ObjectId:
    return collection("agricultural_records").insert(document)


def find_agricultural_record(record_id: Any, user_id: Any) -> Optional[Dict[str, Any]]:
    rid = parse_object_id(record_id)
    uid = parse_object_id(user_id)
    if rid is None or uid is None:
        return None
    return collection("agricultural_records").find_one({"_id": rid, "user_id": uid})


def find_agricultural_record_any(record_id: Any) -> Optional[Dict[str, Any]]:
    rid = parse_object_id(record_id)
    if rid is None:
        return None
    return collection("agricultural_records").find_one({"_id": rid})


def list_agricultural_records(
    user_id: Any = None, page: int = 1, per_page: int = 20
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    oid = parse_object_id(user_id)
    if oid is not None:
        query["user_id"] = oid
    skip, limit = _page(page, per_page)
    total = collection("agricultural_records").count(query)
    docs = (
        collection("agricultural_records")
        .find(query)
        .sort("updated_at", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


def update_agricultural_record(
    record_id: Any, user_id: Any, fields: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    rid = parse_object_id(record_id)
    uid = parse_object_id(user_id)
    if rid is None or uid is None or not fields:
        return None
    update = dict(fields)
    update["updated_at"] = utcnow()
    return collection("agricultural_records").update(
        {"_id": rid, "user_id": uid},
        {"$set": update},
    )


def delete_agricultural_record(record_id: Any, user_id: Any) -> bool:
    rid = parse_object_id(record_id)
    uid = parse_object_id(user_id)
    if rid is None or uid is None:
        return False
    result = collection("agricultural_records").delete({"_id": rid, "user_id": uid})
    return result is not None


# ----------------------------------------------------------- planner tasks
def create_planner_task(document: Dict[str, Any]) -> ObjectId:
    return collection("planner_tasks").insert(document)


def list_planner_tasks(
    user_id: Any, date_from: Optional[str] = None, date_to: Optional[str] = None
) -> List[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return []
    query: Dict[str, Any] = {"user_id": uid}
    if date_from or date_to:
        date_filter: Dict[str, Any] = {}
        if date_from:
            date_filter["$gte"] = date_from
        if date_to:
            date_filter["$lte"] = date_to
        query["task_date"] = date_filter
    return list(collection("planner_tasks").find(query).sort("task_date", ASCENDING))


def find_planner_task(task_id: Any, user_id: Any) -> Optional[Dict[str, Any]]:
    tid = parse_object_id(task_id)
    uid = parse_object_id(user_id)
    if tid is None or uid is None:
        return None
    return collection("planner_tasks").find_one({"_id": tid, "user_id": uid})


def update_planner_task(
    task_id: Any, user_id: Any, fields: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    tid = parse_object_id(task_id)
    uid = parse_object_id(user_id)
    if tid is None or uid is None or not fields:
        return None
    update = dict(fields)
    update["updated_at"] = utcnow()
    return collection("planner_tasks").update(
        {"_id": tid, "user_id": uid},
        {"$set": update},
    )


def delete_planner_task(task_id: Any, user_id: Any) -> bool:
    tid = parse_object_id(task_id)
    uid = parse_object_id(user_id)
    if tid is None or uid is None:
        return False
    result = collection("planner_tasks").delete({"_id": tid, "user_id": uid})
    return result is not None


# --------------------------------------------------------------- soil scans
def create_soil_scan(document: Dict[str, Any]) -> ObjectId:
    return collection("soil_scans").insert(document)


def find_soil_scan(scan_id: Any, user_id: Any) -> Optional[Dict[str, Any]]:
    sid = parse_object_id(scan_id)
    uid = parse_object_id(user_id)
    if sid is None or uid is None:
        return None
    return collection("soil_scans").find_one({"_id": sid, "user_id": uid})


def list_soil_scans(user_id: Any, limit: int = 20) -> List[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return []
    count = max(1, min(50, int(limit or 20)))
    return list(
        collection("soil_scans")
        .find({"user_id": uid})
        .sort([("created_at", DESCENDING), ("_id", DESCENDING)])
        .limit(count)
    )


def update_soil_scan(
    scan_id: Any, user_id: Any, fields: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    sid = parse_object_id(scan_id)
    uid = parse_object_id(user_id)
    if sid is None or uid is None or not fields:
        return None
    update = dict(fields)
    update["updated_at"] = utcnow()
    return collection("soil_scans").update(
        {"_id": sid, "user_id": uid},
        {"$set": update},
    )


def delete_soil_scan(scan_id: Any, user_id: Any) -> Optional[Dict[str, Any]]:
    sid = parse_object_id(scan_id)
    uid = parse_object_id(user_id)
    if sid is None or uid is None:
        return None
    return collection("soil_scans").delete({"_id": sid, "user_id": uid})


# -------------------------------------------------------------- kisan chats
def add_kisan_message(document: Dict[str, Any]) -> ObjectId:
    return collection("kisan_chats").insert(document)


def list_kisan_messages(
    user_id: Any, limit: int = 30, conversation_id: Any = None
) -> List[Dict[str, Any]]:
    """Newest messages in time order. Filter by conversation when an id is given."""
    uid = parse_object_id(user_id)
    if uid is None:
        return []
    count = max(1, min(200, int(limit or 30)))
    query: Dict[str, Any] = {"user_id": uid}
    cid = parse_object_id(conversation_id)
    if conversation_id is not None and cid is not None:
        query["conversation_id"] = cid
    docs = list(
        collection("kisan_chats")
        .find(query)
        .sort([("created_at", DESCENDING), ("_id", DESCENDING)])
        .limit(count)
    )
    docs.reverse()
    return docs


def delete_kisan_messages_after(user_id: Any, conversation_id: Any, after: datetime) -> int:
    """Remove the messages saved after the given time (used by regenerate)."""
    uid = parse_object_id(user_id)
    cid = parse_object_id(conversation_id)
    if uid is None or cid is None:
        return 0
    return collection("kisan_chats").delete_all(
        {"user_id": uid, "conversation_id": cid, "created_at": {"$gt": after}}
    )


def create_kisan_conversation(user_id: Any, title: str) -> ObjectId:
    from models import kisan_conversation_document

    uid = parse_object_id(user_id)
    if uid is None:
        raise StoreError("Could not save the chat.")
    return collection("kisan_conversations").insert(
        kisan_conversation_document(user_id=uid, title=title)
    )


def list_kisan_conversations(user_id: Any, limit: int = 50) -> List[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return []
    count = max(1, min(100, int(limit or 50)))
    return list(
        collection("kisan_conversations")
        .find({"user_id": uid})
        .sort([("updated_at", DESCENDING), ("_id", DESCENDING)])
        .limit(count)
    )


def find_kisan_conversation(conversation_id: Any, user_id: Any) -> Optional[Dict[str, Any]]:
    cid = parse_object_id(conversation_id)
    uid = parse_object_id(user_id)
    if cid is None or uid is None:
        return None
    return collection("kisan_conversations").find_one({"_id": cid, "user_id": uid})


def rename_kisan_conversation(
    conversation_id: Any, user_id: Any, title: str
) -> Optional[Dict[str, Any]]:
    cid = parse_object_id(conversation_id)
    uid = parse_object_id(user_id)
    if cid is None or uid is None:
        return None
    return collection("kisan_conversations").update(
        {"_id": cid, "user_id": uid},
        {"$set": {"title": title, "updated_at": utcnow()}},
    )


def touch_kisan_conversation(
    conversation_id: Any, user_id: Any, *, last_message: Optional[str] = None, added: int = 1
) -> None:
    cid = parse_object_id(conversation_id)
    uid = parse_object_id(user_id)
    if cid is None or uid is None:
        return
    update: Dict[str, Any] = {"$set": {"updated_at": utcnow()}, "$inc": {"message_count": int(added)}}
    if last_message is not None:
        update["$set"]["last_message"] = last_message[:160]
    collection("kisan_conversations").update({"_id": cid, "user_id": uid}, update)


def delete_kisan_conversation(conversation_id: Any, user_id: Any) -> bool:
    cid = parse_object_id(conversation_id)
    uid = parse_object_id(user_id)
    if cid is None or uid is None:
        return False
    gone = collection("kisan_conversations").delete({"_id": cid, "user_id": uid})
    if gone is None:
        return False
    collection("kisan_chats").delete_all({"user_id": uid, "conversation_id": cid})
    return True


def delete_all_kisan_conversations(user_id: Any) -> int:
    uid = parse_object_id(user_id)
    if uid is None:
        return 0
    count = collection("kisan_conversations").delete_all({"user_id": uid})
    collection("kisan_chats").delete_all({"user_id": uid})
    return count


def adopt_legacy_kisan_messages(user_id: Any) -> Optional[Dict[str, Any]]:
    """Put old chat messages (saved before chat history existed) in one chat."""
    uid = parse_object_id(user_id)
    if uid is None:
        return None
    col = collection("kisan_chats")
    old = list(
        col.find({"user_id": uid, "conversation_id": None}).sort([("created_at", ASCENDING), ("_id", ASCENDING)])
    )
    if not old:
        return None
    first_user = next((m for m in old if m.get("role") == "user"), old[0])
    title = str(first_user.get("text") or "Earlier chat").strip()[:60] or "Earlier chat"
    last = old[-1]
    now = utcnow()
    from models import kisan_conversation_document

    doc = kisan_conversation_document(user_id=uid, title=title, now=old[0].get("created_at") or now)
    doc["updated_at"] = last.get("created_at") or now
    doc["last_message"] = str(last.get("text") or "")[:160]
    doc["message_count"] = len(old)
    conversation_id = collection("kisan_conversations").insert(doc)
    col.update_all(
        {"user_id": uid, "conversation_id": None}, {"$set": {"conversation_id": conversation_id}}
    )
    return find_kisan_conversation(conversation_id, uid)


# ----------------------------------------------------- alert subscriptions
def get_alert_subscription(user_id: Any) -> Optional[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return None
    return collection("alert_subscriptions").find_one({"user_id": uid})


def save_alert_subscription(
    user_id: Any,
    fields: Dict[str, Any],
    *,
    active: bool = True,
) -> Optional[Dict[str, Any]]:
    """Create or update the signed-in user's email alert subscription."""
    uid = parse_object_id(user_id)
    if uid is None:
        return None
    now = utcnow()
    set_fields = {k: v for k, v in fields.items() if k != "is_active"}
    set_fields["is_active"] = bool(active)
    set_fields["updated_at"] = now
    update: Dict[str, Any] = {
        "$set": set_fields,
        "$setOnInsert": {
            "user_id": uid,
            "created_at": now,
            "last_alert_at": None,
            "last_severe_alert_at": None,
        },
    }
    return collection("alert_subscriptions").update(
        {"user_id": uid},
        update,
        upsert=True,
    )


def update_alert_subscription(
    user_id: Any, fields: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return None
    if not fields:
        return get_alert_subscription(uid)
    update = dict(fields)
    update["updated_at"] = utcnow()
    return collection("alert_subscriptions").update(
        {"user_id": uid},
        {"$set": update},
    )


def unsubscribe_alert_email(user_id: Any, email: str) -> Optional[Dict[str, Any]]:
    """Remove one address from a subscription via an unsubscribe link.

    When the last address is removed the subscription is also deactivated so
    no alert cycle picks it up again.
    """
    uid = parse_object_id(user_id)
    normalized = str(email or "").strip().lower()
    if uid is None or not normalized:
        return None
    now = utcnow()
    doc = collection("alert_subscriptions").update(
        {"user_id": uid, "emails": normalized},
        {
            "$pull": {"emails": normalized},
            "$set": {"updated_at": now},
        },
    )
    if doc is None:
        return None
    if not doc.get("emails"):
        doc = collection("alert_subscriptions").update(
            {"_id": doc["_id"]},
            {"$set": {"is_active": False, "updated_at": utcnow()}},
        )
    return doc


def deactivate_alert_subscription(user_id: Any) -> bool:
    uid = parse_object_id(user_id)
    if uid is None:
        return False
    result = collection("alert_subscriptions").update(
        {"user_id": uid}, {"$set": {"is_active": False, "updated_at": utcnow()}}
    )
    return result is not None


def list_alert_subscriptions(
    page: int = 1, per_page: int = 20
) -> Tuple[List[Dict[str, Any]], int]:
    skip, limit = _page(page, per_page)
    total = collection("alert_subscriptions").count({})
    docs = (
        collection("alert_subscriptions")
        .find({})
        .sort("created_at", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


def get_user_subscriptions(user_id: Any) -> List[Dict[str, Any]]:
    sub = get_alert_subscription(user_id)
    return [sub] if sub else []


def subscriptions_for_alerts() -> List[Dict[str, Any]]:
    """Return active subscriptions that can receive a new alert right now.

    A subscription is due when it has at least one saved email address and either
    no alert has been sent today (UTC) or no *severe* alert has been sent today,
    which lets a later severe warning bypass the once-per-day cap.
    """
    now = utcnow()
    start_of_day = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    query = {
        "is_active": True,
        "emails.0": {"$exists": True},
        "latitude": {"$type": "number"},
        "longitude": {"$type": "number"},
        "$or": [
            {"last_alert_at": {"$exists": False}},
            {"last_alert_at": None},
            {"last_alert_at": {"$lt": start_of_day}},
            {"last_severe_alert_at": {"$exists": False}},
            {"last_severe_alert_at": None},
            {"last_severe_alert_at": {"$lt": start_of_day}},
        ],
    }
    return list(collection("alert_subscriptions").find(query))


def update_last_alert(
    user_id: Any, *, severe: bool = False, when: Optional[datetime] = None
) -> None:
    uid = parse_object_id(user_id)
    if uid is None:
        return
    now = when or utcnow()
    fields: Dict[str, Any] = {"last_alert_at": now, "updated_at": now}
    if severe:
        fields["last_severe_alert_at"] = now
    collection("alert_subscriptions").update({"user_id": uid}, {"$set": fields})


# ------------------------------------------------------ notification logs
def add_notification_log(document: Dict[str, Any]) -> ObjectId:
    return collection("notification_logs").insert(document)


def update_notification_log(log_id: Any, fields: Dict[str, Any]) -> None:
    oid = parse_object_id(log_id)
    if oid is None or not fields:
        return
    collection("notification_logs").update({"_id": oid}, {"$set": fields})


def list_notification_logs(
    user_id: Any = None,
    page: int = 1,
    per_page: int = 20,
    notification_type: Optional[str] = None,
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    oid = parse_object_id(user_id)
    if oid is not None:
        query["user_id"] = oid
    if notification_type:
        query["notification_type"] = notification_type
    skip, limit = _page(page, per_page)
    total = collection("notification_logs").count(query)
    docs = (
        collection("notification_logs")
        .find(query)
        .sort("created_at", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


# ----------------------------------------------------------------- reports
def create_report(document: Dict[str, Any]) -> ObjectId:
    return collection("reports").insert(document)


def find_report(report_id: Any, user_id: Any) -> Optional[Dict[str, Any]]:
    rid = parse_object_id(report_id)
    uid = parse_object_id(user_id)
    if rid is None or uid is None:
        return None
    return collection("reports").find_one({"_id": rid, "user_id": uid})


def find_report_any(report_id: Any) -> Optional[Dict[str, Any]]:
    rid = parse_object_id(report_id)
    if rid is None:
        return None
    return collection("reports").find_one({"_id": rid})


def list_reports(
    user_id: Any = None, page: int = 1, per_page: int = 20
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    oid = parse_object_id(user_id)
    if oid is not None:
        query["user_id"] = oid
    skip, limit = _page(page, per_page)
    total = collection("reports").count(query)
    docs = (
        collection("reports")
        .find(query)
        .sort("generated_at", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


# ------------------------------------------------- scheduled reports
def upsert_report_schedule(user_id: Any, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return None
    now = utcnow()
    update = dict(fields)
    update["updated_at"] = now
    return collection("report_schedules").update(
        {"user_id": uid},
        {"$set": update, "$setOnInsert": {"user_id": uid, "created_at": now}},
        upsert=True,
    )


def get_report_schedule(user_id: Any) -> Optional[Dict[str, Any]]:
    uid = parse_object_id(user_id)
    if uid is None:
        return None
    return collection("report_schedules").find_one({"user_id": uid})


def delete_report_schedule(user_id: Any) -> bool:
    uid = parse_object_id(user_id)
    if uid is None:
        return False
    return collection("report_schedules").delete({"user_id": uid}) is not None


def due_report_schedules(now: datetime) -> List[Dict[str, Any]]:
    return list(
        collection("report_schedules")
        .find({"is_active": True, "next_run_at": {"$lte": now}})
        .sort("next_run_at", ASCENDING)
        .limit(50)
    )


def update_report_schedule(schedule_id: Any, fields: Dict[str, Any]) -> None:
    oid = parse_object_id(schedule_id)
    if oid is None or not fields:
        return
    update = dict(fields)
    update["updated_at"] = utcnow()
    collection("report_schedules").update({"_id": oid}, {"$set": update})


# ------------------------------------------------------------- search logs
def insert_search_logs(documents: List[Dict[str, Any]]) -> int:
    if not documents:
        return 0
    return len(collection("search_logs").insert_all(documents))


def list_search_logs(page: int = 1, per_page: int = 20) -> Tuple[List[Dict[str, Any]], int]:
    skip, limit = _page(page, per_page)
    total = collection("search_logs").count({})
    docs = (
        collection("search_logs")
        .find({})
        .sort("timestamp", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


# --------------------------------------------------------- scheduler locks
def acquire_lock(key: str, owner: str, ttl_seconds: int) -> bool:
    now = utcnow()
    expires = now + timedelta(seconds=max(5, int(ttl_seconds)))
    try:
        doc = collection("scheduler_locks").update(
            {
                "key": key,
                "$or": [
                    {"lease_expires_at": {"$lte": now}},
                    {"owner": owner},
                ],
            },
            {"$set": {"owner": owner, "lease_expires_at": expires, "updated_at": now}},
            upsert=True,
        )
    except DuplicateValueError:
        return False
    return bool(doc and doc.get("owner") == owner)


def release_lock(key: str, owner: str) -> None:
    collection("scheduler_locks").delete({"key": key, "owner": owner})
