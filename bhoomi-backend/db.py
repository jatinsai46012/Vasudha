"""MongoDB access layer for Bhoomi.

Every database operation lives in this module. Callers pass validated values,
never raw user dictionaries. Queries are built from concrete, validated fields.
"""
from __future__ import annotations

import hmac
import logging
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

from bson import ObjectId
from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError, OperationFailure, PyMongoError

from models import COLLECTIONS, activity_document, login_log_document, utcnow
from validators import parse_object_id

logger = logging.getLogger("bhoomi.db")

_lock = threading.Lock()
_client: Optional[MongoClient] = None
_db = None
_settings = None

SAFE_USER_PROJECTION: Dict[str, int] = {"password_hash": 0}
SESSION_PUBLIC_PROJECTION: Dict[str, int] = {"token_hash": 0, "token_jti": 0}


class DuplicateResourceError(Exception):
    """Raised when a unique index rejects a document."""

    def __init__(self, field: str):
        super().__init__(field)
        self.field = field


class DatabaseUnavailable(RuntimeError):
    """Raised when MongoDB cannot be reached."""


# ------------------------------------------------------------- connection
def init_db(settings: Any) -> None:
    """Create the MongoClient and prepare indexes. Safe to call again in tests."""
    global _client, _db, _settings
    with _lock:
        if _client is not None:
            try:
                _client.close()
            except Exception:
                pass
        _settings = settings
        _client = MongoClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
            socketTimeoutMS=15000,
            tz_aware=True,
            tzinfo=timezone.utc,
            retryWrites=True,
        )
        _db = _client[settings.mongodb_database]
    try:
        _client.admin.command("ping")
        ensure_indexes()
    except PyMongoError as exc:
        # The app still starts; requests will report the database as unavailable.
        logger.error("MongoDB is not reachable at startup: %s", type(exc).__name__)


def close_db() -> None:
    global _client, _db
    with _lock:
        if _client is not None:
            try:
                _client.close()
            except Exception:
                pass
        _client = None
        _db = None


def get_db():
    if _db is None:
        raise DatabaseUnavailable("Database is not initialised.")
    return _db


def get_settings() -> Any:
    return _settings


def ping_db() -> bool:
    if _client is None:
        return False
    try:
        _client.admin.command("ping")
        return True
    except PyMongoError:
        return False


def collection(name: str):
    return get_db()[COLLECTIONS.get(name, name)]


def ensure_indexes() -> None:
    """Create unique, compound and TTL indexes. Never drops existing data."""
    db = get_db()
    settings = _settings
    retention = int(getattr(settings, "log_retention_days", 180)) * 86400

    def _index(col_name: str, keys: List[Tuple[str, int]], **kwargs: Any) -> None:
        try:
            db[COLLECTIONS.get(col_name, col_name)].create_index(keys, **kwargs)
        except OperationFailure as exc:
            logger.warning("Index warning on %s: %s", col_name, exc)

    # users
    _index("users", [("normalized_email", ASCENDING)], unique=True, name="uniq_normalized_email")
    _index("users", [("username", ASCENDING)], unique=True, name="uniq_username")
    _index(
        "users",
        [("phone_number", ASCENDING)],
        unique=True,
        name="uniq_phone_number",
        partialFilterExpression={"phone_number": {"$type": "string"}},
    )
    _index("users", [("role", ASCENDING)], name="idx_role")
    _index("users", [("created_at", DESCENDING)], name="idx_created_at")

    # login_logs
    _index("login_logs", [("user_id", ASCENDING), ("login_time", DESCENDING)], name="idx_user_time")
    _index("login_logs", [("login_status", ASCENDING), ("login_time", DESCENDING)], name="idx_status_time")
    _index("login_logs", [("session_id", ASCENDING)], name="idx_session")
    _index("login_logs", [("login_time", ASCENDING)], expireAfterSeconds=retention, name="ttl_login_logs")

    # user_activity_logs
    _index("activity_logs", [("user_id", ASCENDING), ("timestamp", DESCENDING)], name="idx_user_time")
    _index("activity_logs", [("activity_type", ASCENDING)], name="idx_activity_type")
    _index("activity_logs", [("timestamp", ASCENDING)], expireAfterSeconds=retention, name="ttl_activity_logs")

    # email_verification_tokens / password_reset_tokens
    for col in ("email_tokens", "reset_tokens"):
        _index(col, [("token_hash", ASCENDING)], unique=True, name="uniq_token_hash")
        _index(col, [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_user_created")
        _index(col, [("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_expires")

    # email_verification_codes (6-digit code shown in the sign-up page)
    _index("email_codes", [("user_id", ASCENDING)], unique=True, name="uniq_user")
    _index("email_codes", [("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_expires")

    # sessions
    _index("sessions", [("user_id", ASCENDING), ("revoked_at", ASCENDING)], name="idx_user_revoked")
    _index(
        "sessions",
        [("token_jti", ASCENDING)],
        unique=True,
        name="uniq_token_jti",
        partialFilterExpression={"token_jti": {"$type": "string"}},
    )
    _index("sessions", [("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_expires")

    # agricultural_records
    _index("agricultural_records", [("user_id", ASCENDING), ("updated_at", DESCENDING)], name="idx_user_updated")
    _index("agricultural_records", [("user_id", ASCENDING), ("district", ASCENDING)], name="idx_user_district")

    # planner_tasks
    _index("planner_tasks", [("user_id", ASCENDING), ("task_date", ASCENDING)], name="idx_user_date")

    # alert_subscriptions (one email alert subscription per user, up to 3 emails)
    _index("alert_subscriptions", [("user_id", ASCENDING)], unique=True, name="uniq_user_id")
    _index("alert_subscriptions", [("is_active", ASCENDING)], name="idx_active")

    # notification_logs (the TTL index on created_at also serves date sorting/counting)
    # Migrate an older non-TTL index with the same key if it exists.
    try:
        existing_notif = db[COLLECTIONS["notification_logs"]].index_information()
        if "idx_created" in existing_notif and "ttl_notifications" not in existing_notif:
            db[COLLECTIONS["notification_logs"]].drop_index("idx_created")
    except OperationFailure:
        pass
    _index("notification_logs", [("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_user_created")
    _index("notification_logs", [("created_at", ASCENDING)], expireAfterSeconds=retention, name="ttl_notifications")

    # reports
    _index("reports", [("user_id", ASCENDING), ("generated_at", DESCENDING)], name="idx_user_generated")

    # search_logs
    _index("search_logs", [("timestamp", DESCENDING)], name="idx_timestamp")
    _index("search_logs", [("event_type", ASCENDING)], name="idx_event_type")
    _index("search_logs", [("timestamp", ASCENDING)], expireAfterSeconds=retention, name="ttl_search_logs")

    # scheduler_locks
    _index("scheduler_locks", [("key", ASCENDING)], unique=True, name="uniq_lock_key")


def clear_collections() -> None:
    """Delete all documents but keep collections and indexes (used by tests)."""
    db = get_db()
    for name in COLLECTIONS.values():
        db[name].delete_many({})


def drop_test_database(database_name: str) -> None:
    """Drop a test database. Refuses to touch anything that is not clearly a test DB."""
    if _client is None:
        return
    if "test" not in database_name.lower():
        raise RuntimeError("Refusing to drop a non-test database.")
    _client.drop_database(database_name)


def supports_transactions() -> bool:
    if _client is None:
        return False
    try:
        hello = _client.admin.command("hello")
        return bool(hello.get("setName"))
    except PyMongoError:
        return False


def run_in_transaction(callback: Callable[[Any], Any]) -> Any:
    """Run callback(session) inside a transaction when the server supports it."""
    if supports_transactions():
        with _client.start_session() as session:
            return session.with_transaction(callback)
    return callback(None)


def _now_filter() -> datetime:
    return utcnow()


def _page(page: int, per_page: int) -> Tuple[int, int]:
    page = max(1, int(page or 1))
    per_page = max(1, min(100, int(per_page or 20)))
    return (page - 1) * per_page, per_page


# ------------------------------------------------------------------ users
def create_user(document: Dict[str, Any], session: Any = None) -> ObjectId:
    try:
        result = collection("users").insert_one(document, session=session)
        return result.inserted_id
    except DuplicateKeyError as exc:
        message = str(exc)
        if "phone" in message:
            raise DuplicateResourceError("phone_number") from exc
        if "username" in message:
            raise DuplicateResourceError("username") from exc
        raise DuplicateResourceError("email") from exc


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
    return collection("users").count_documents({"username": username}, limit=1) > 0


def email_exists(normalized_email: str) -> bool:
    return collection("users").count_documents({"normalized_email": normalized_email}, limit=1) > 0


def phone_exists(phone_number: str, exclude_user_id: Any = None) -> bool:
    query: Dict[str, Any] = {"phone_number": phone_number}
    oid = parse_object_id(exclude_user_id)
    if oid is not None:
        query["_id"] = {"$ne": oid}
    return collection("users").count_documents(query, limit=1) > 0


def update_user(user_id: Any, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None or not fields:
        return None
    update: Dict[str, Any] = dict(fields)
    update["updated_at"] = utcnow()
    try:
        return collection("users").find_one_and_update(
            {"_id": oid}, {"$set": update}, return_document=ReturnDocument.AFTER
        )
    except DuplicateKeyError as exc:
        message = str(exc)
        if "phone" in message:
            raise DuplicateResourceError("phone_number") from exc
        if "username" in message:
            raise DuplicateResourceError("username") from exc
        raise DuplicateResourceError("email") from exc


def set_last_login(user_id: Any, when: Optional[datetime] = None) -> None:
    oid = parse_object_id(user_id)
    if oid is None:
        return
    now = when or utcnow()
    collection("users").update_one(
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
    user = collection("users").find_one_and_update(
        {"_id": oid},
        {"$inc": {"failed_login_attempts": 1}, "$set": {"updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    if user and int(user.get("failed_login_attempts", 0)) >= int(max_attempts):
        locked_until = now + timedelta(minutes=int(lockout_minutes))
        user = collection("users").find_one_and_update(
            {"_id": oid},
            {"$set": {"locked_until": locked_until, "updated_at": now}},
            return_document=ReturnDocument.AFTER,
        )
    return user


def clear_login_failures(user_id: Any) -> None:
    oid = parse_object_id(user_id)
    if oid is None:
        return
    collection("users").update_one(
        {"_id": oid},
        {"$set": {"failed_login_attempts": 0, "locked_until": None, "updated_at": utcnow()}},
    )


def mark_email_verified(user_id: Any, when: Optional[datetime] = None) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    now = when or utcnow()
    return collection("users").find_one_and_update(
        {"_id": oid},
        {
            "$set": {
                "is_email_verified": True,
                "email_verified_at": now,
                "updated_at": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )


def mark_phone_verified(user_id: Any, when: Optional[datetime] = None) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    now = when or utcnow()
    return collection("users").find_one_and_update(
        {"_id": oid},
        {"$set": {"is_phone_verified": True, "phone_verified_at": now, "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )


def update_password_hash(user_id: Any, password_hash: str) -> bool:
    oid = parse_object_id(user_id)
    if oid is None:
        return False
    result = collection("users").update_one(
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
    return result.modified_count == 1


def set_user_status(user_id: Any, account_status: str, is_active: bool) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(user_id)
    if oid is None:
        return None
    return collection("users").find_one_and_update(
        {"_id": oid},
        {"$set": {"account_status": account_status, "is_active": bool(is_active), "updated_at": utcnow()}},
        return_document=ReturnDocument.AFTER,
        projection=SAFE_USER_PROJECTION,
    )


def list_users(
    page: int = 1, per_page: int = 20, account_status: Optional[str] = None, role: Optional[str] = None
) -> Tuple[List[Dict[str, Any]], int]:
    query: Dict[str, Any] = {}
    if account_status:
        query["account_status"] = account_status
    if role:
        query["role"] = role
    skip, limit = _page(page, per_page)
    total = collection("users").count_documents(query)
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
    return collection("users").count_documents(query)


# --------------------------------------------------------- tokens (email/reset)
def save_email_verification_token(
    user_id: ObjectId, token_hash: str, expires_at: datetime, session: Any = None
) -> ObjectId:
    now = utcnow()
    col = collection("email_tokens")
    col.delete_many({"user_id": user_id, "used_at": None}, session=session)
    result = col.insert_one(
        {
            "user_id": user_id,
            "token_hash": token_hash,
            "created_at": now,
            "expires_at": expires_at,
            "used_at": None,
        },
        session=session,
    )
    return result.inserted_id


def _consume_token(col_name: str, token_hash: str) -> Tuple[Optional[Dict[str, Any]], str]:
    now = utcnow()
    col = collection(col_name)
    doc = col.find_one({"token_hash": token_hash})
    if not doc:
        return None, "invalid"
    if doc.get("used_at") is not None:
        return doc, "used"
    result = col.update_one(
        {"_id": doc["_id"], "used_at": None, "expires_at": {"$gt": now}},
        {"$set": {"used_at": now}},
    )
    if result.modified_count == 1:
        return doc, "ok"
    refreshed = col.find_one({"_id": doc["_id"]})
    if refreshed and refreshed.get("used_at") is not None:
        return refreshed, "used"
    return doc, "expired"


def consume_email_verification_token(token_hash: str) -> Tuple[Optional[Dict[str, Any]], str]:
    return _consume_token("email_tokens", token_hash)


def latest_email_token_created_at(user_id: ObjectId) -> Optional[datetime]:
    doc = (
        collection("email_tokens")
        .find_one({"user_id": user_id}, {"created_at": 1})
    )
    return doc.get("created_at") if doc else None


def save_email_verification_code(
    user_id: ObjectId, code_hash: str, expires_at: datetime, session: Any = None
) -> ObjectId:
    """Store one hashed 6-digit email code per user. Older codes are replaced."""
    now = utcnow()
    col = collection("email_codes")
    col.delete_many({"user_id": user_id}, session=session)
    result = col.insert_one(
        {
            "user_id": user_id,
            "code_hash": code_hash,
            "created_at": now,
            "expires_at": expires_at,
            "attempts": 0,
        },
        session=session,
    )
    return result.inserted_id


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
        col.delete_one({"_id": doc["_id"]})
        return "expired", 0
    attempts = int(doc.get("attempts") or 0)
    stored = str(doc.get("code_hash") or "")
    if not hmac.compare_digest(stored, str(code_hash)):
        attempts += 1
        if attempts >= max_attempts:
            col.delete_one({"_id": doc["_id"]})
            return "too_many", 0
        col.update_one({"_id": doc["_id"]}, {"$inc": {"attempts": 1}})
        return "invalid", max(0, max_attempts - attempts)
    result = col.delete_one({"_id": doc["_id"], "code_hash": stored})
    if result.deleted_count == 1:
        return "ok", 0
    return "invalid", 0


def delete_email_verification_code(user_id: ObjectId) -> None:
    collection("email_codes").delete_many({"user_id": user_id})


def delete_email_verification_tokens(user_id: ObjectId) -> None:
    collection("email_tokens").delete_many({"user_id": user_id})


def save_password_reset_token(
    user_id: ObjectId, token_hash: str, expires_at: datetime
) -> ObjectId:
    now = utcnow()
    col = collection("reset_tokens")
    col.delete_many({"user_id": user_id, "used_at": None})
    result = col.insert_one(
        {
            "user_id": user_id,
            "token_hash": token_hash,
            "created_at": now,
            "expires_at": expires_at,
            "used_at": None,
        }
    )
    return result.inserted_id


def consume_password_reset_token(token_hash: str) -> Tuple[Optional[Dict[str, Any]], str]:
    return _consume_token("reset_tokens", token_hash)


# --------------------------------------------------------------- sessions
def create_session(
    user_id: ObjectId, expires_at: datetime, device_information: Optional[Dict[str, Any]] = None
) -> ObjectId:
    now = utcnow()
    session_id = ObjectId()
    collection("sessions").insert_one(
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
    result = collection("sessions").update_one(
        {"_id": session_id},
        {"$set": {"token_jti": token_jti, "token_hash": token_hash}},
    )
    return result.modified_count == 1


def get_session(session_id: Any) -> Optional[Dict[str, Any]]:
    oid = parse_object_id(session_id)
    if oid is None:
        return None
    return collection("sessions").find_one({"_id": oid})


def delete_session(session_id: Any) -> None:
    oid = parse_object_id(session_id)
    if oid is not None:
        collection("sessions").delete_one({"_id": oid})


def revoke_session(session_id: Any) -> bool:
    oid = parse_object_id(session_id)
    if oid is None:
        return False
    now = utcnow()
    result = collection("sessions").update_many(
        {"_id": oid, "revoked_at": None}, {"$set": {"revoked_at": now}}
    )
    return result.modified_count > 0


def revoke_all_sessions(user_id: Any, except_session_id: Any = None) -> int:
    oid = parse_object_id(user_id)
    if oid is None:
        return 0
    query: Dict[str, Any] = {"user_id": oid, "revoked_at": None}
    except_oid = parse_object_id(except_session_id)
    if except_oid is not None:
        query["_id"] = {"$ne": except_oid}
    result = collection("sessions").update_many(query, {"$set": {"revoked_at": utcnow()}})
    return result.modified_count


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
    return collection("login_logs").insert_one(doc).inserted_id


def mark_logout_logs(session_ids: Iterable[Any], when: Optional[datetime] = None) -> int:
    oids = [parse_object_id(sid) for sid in session_ids]
    oids = [oid for oid in oids if oid is not None]
    if not oids:
        return 0
    result = collection("login_logs").update_many(
        {"session_id": {"$in": oids}, "logout_time": None},
        {"$set": {"logout_time": when or utcnow()}},
    )
    return result.modified_count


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
    total = collection("login_logs").count_documents(query)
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
    return collection("activity_logs").insert_one(doc).inserted_id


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
    total = collection("activity_logs").count_documents(query)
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
    return collection("agricultural_records").insert_one(document).inserted_id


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
    total = collection("agricultural_records").count_documents(query)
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
    return collection("agricultural_records").find_one_and_update(
        {"_id": rid, "user_id": uid},
        {"$set": update},
        return_document=ReturnDocument.AFTER,
    )


def delete_agricultural_record(record_id: Any, user_id: Any) -> bool:
    rid = parse_object_id(record_id)
    uid = parse_object_id(user_id)
    if rid is None or uid is None:
        return False
    result = collection("agricultural_records").delete_one({"_id": rid, "user_id": uid})
    return result.deleted_count == 1


# ----------------------------------------------------------- planner tasks
def create_planner_task(document: Dict[str, Any]) -> ObjectId:
    return collection("planner_tasks").insert_one(document).inserted_id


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
    return collection("planner_tasks").find_one_and_update(
        {"_id": tid, "user_id": uid},
        {"$set": update},
        return_document=ReturnDocument.AFTER,
    )


def delete_planner_task(task_id: Any, user_id: Any) -> bool:
    tid = parse_object_id(task_id)
    uid = parse_object_id(user_id)
    if tid is None or uid is None:
        return False
    result = collection("planner_tasks").delete_one({"_id": tid, "user_id": uid})
    return result.deleted_count == 1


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
        },
    }
    return collection("alert_subscriptions").find_one_and_update(
        {"user_id": uid},
        update,
        upsert=True,
        return_document=ReturnDocument.AFTER,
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
    return collection("alert_subscriptions").find_one_and_update(
        {"user_id": uid},
        {"$set": update},
        return_document=ReturnDocument.AFTER,
    )


def deactivate_alert_subscription(user_id: Any) -> bool:
    uid = parse_object_id(user_id)
    if uid is None:
        return False
    result = collection("alert_subscriptions").update_one(
        {"user_id": uid}, {"$set": {"is_active": False, "updated_at": utcnow()}}
    )
    return result.modified_count == 1


def list_alert_subscriptions(
    page: int = 1, per_page: int = 20
) -> Tuple[List[Dict[str, Any]], int]:
    skip, limit = _page(page, per_page)
    total = collection("alert_subscriptions").count_documents({})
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
        ],
    }
    return list(collection("alert_subscriptions").find(query))


def update_last_alert(user_id: Any, when: Optional[datetime] = None) -> None:
    uid = parse_object_id(user_id)
    if uid is None:
        return
    collection("alert_subscriptions").update_one(
        {"user_id": uid},
        {"$set": {"last_alert_at": when or utcnow(), "updated_at": utcnow()}},
    )


# ------------------------------------------------------ notification logs
def add_notification_log(document: Dict[str, Any]) -> ObjectId:
    return collection("notification_logs").insert_one(document).inserted_id


def update_notification_log(log_id: Any, fields: Dict[str, Any]) -> None:
    oid = parse_object_id(log_id)
    if oid is None or not fields:
        return
    collection("notification_logs").update_one({"_id": oid}, {"$set": fields})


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
    total = collection("notification_logs").count_documents(query)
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
    return collection("reports").insert_one(document).inserted_id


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
    total = collection("reports").count_documents(query)
    docs = (
        collection("reports")
        .find(query)
        .sort("generated_at", DESCENDING)
        .skip(skip)
        .limit(limit)
    )
    return list(docs), total


# ------------------------------------------------------------- search logs
def insert_search_logs(documents: List[Dict[str, Any]]) -> int:
    if not documents:
        return 0
    result = collection("search_logs").insert_many(documents, ordered=True)
    return len(result.inserted_ids)


def list_search_logs(page: int = 1, per_page: int = 20) -> Tuple[List[Dict[str, Any]], int]:
    skip, limit = _page(page, per_page)
    total = collection("search_logs").count_documents({})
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
        doc = collection("scheduler_locks").find_one_and_update(
            {
                "key": key,
                "$or": [
                    {"lease_expires_at": {"$lte": now}},
                    {"owner": owner},
                ],
            },
            {"$set": {"owner": owner, "lease_expires_at": expires, "updated_at": now}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        return False
    return bool(doc and doc.get("owner") == owner)


def release_lock(key: str, owner: str) -> None:
    collection("scheduler_locks").delete_one({"key": key, "owner": owner})
