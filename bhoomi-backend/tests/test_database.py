"""Database connection, collections, indexes and document safety."""
from __future__ import annotations

from datetime import timedelta

import pytest

import db
from models import COLLECTIONS, user_document, utcnow
from security import hash_password


def test_database_connection(app):
    with app.app_context():
        assert db.ping_db() is True
        assert db.get_db().name == "bhoomi_db_test"
        assert db.get_db().command("ping")["ok"] == 1


def test_collections_and_indexes_exist(app):
    with app.app_context():
        db.ensure_indexes()
        db_names = set(db.get_db().list_collection_names())
        for name in COLLECTIONS.values():
            assert name in db_names, f"Collection {name} is missing"

        user_indexes = db.collection("users").index_information()
        assert user_indexes["uniq_normalized_email"]["unique"] is True
        assert user_indexes["uniq_username"]["unique"] is True
        assert user_indexes["uniq_phone_number"]["unique"] is True
        assert "partialFilterExpression" in user_indexes["uniq_phone_number"]

        session_indexes = db.collection("sessions").index_information()
        assert session_indexes["uniq_token_jti"]["unique"] is True
        assert session_indexes["ttl_expires"]["expireAfterSeconds"] == 0

        token_indexes = db.collection("email_tokens").index_information()
        assert token_indexes["uniq_token_hash"]["unique"] is True
        assert token_indexes["ttl_expires"]["expireAfterSeconds"] == 0

        reset_indexes = db.collection("reset_tokens").index_information()
        assert reset_indexes["ttl_expires"]["expireAfterSeconds"] == 0

        search_indexes = db.collection("search_logs").index_information()
        assert search_indexes["ttl_search_logs"]["expireAfterSeconds"] > 0

        alert_indexes = db.collection("alert_subscriptions").index_information()
        assert alert_indexes["uniq_user_id"]["unique"] is True


def test_unique_constraints_and_safe_user_projection(app):
    with app.app_context():
        now = utcnow()
        document = user_document(
            full_name="Ravi Kumar",
            username="ravi",
            email="ravi@example.com",
            phone_number="+919876543210",
            village="Guntur",
            district="Guntur",
            password_hash=hash_password("StrongPass123!"),
            now=now,
        )
        user_id = db.create_user(document)
        assert user_id is not None

        with pytest.raises(db.DuplicateResourceError) as exc:
            db.create_user({**document, "username": "ravi2", "phone_number": "+919876543211"})
        assert exc.value.field == "email"

        with pytest.raises(db.DuplicateResourceError):
            db.create_user(
                {
                    **document,
                    "normalized_email": "other@example.com",
                    "email": "other@example.com",
                }
            )

        # Internal lookup includes the hash; list/detail projections never do.
        assert db.find_user_by_email("ravi@example.com")["password_hash"].startswith("$argon2id$")
        safe = db.find_safe_user_by_id(user_id)
        assert "password_hash" not in safe
        users, total = db.list_users()
        assert total == 1 and "password_hash" not in users[0]


def test_failed_login_and_session_helpers(app):
    with app.app_context():
        document = user_document(
            full_name="Ravi Kumar",
            username="ravi",
            email="ravi@example.com",
            phone_number=None,
            village="Guntur",
            district=None,
            password_hash=hash_password("StrongPass123!"),
        )
        user_id = db.create_user(document)
        for _ in range(3):
            updated = db.record_failed_login(user_id, max_attempts=3, lockout_minutes=15)
        assert updated["failed_login_attempts"] == 3
        assert updated["locked_until"] is not None
        db.clear_login_failures(user_id)
        assert db.find_user_by_id(user_id)["locked_until"] is None

        session_id = db.create_session(user_id, utcnow() + timedelta(days=1), {"browser": "pytest"})
        assert db.set_session_token(session_id, "jti-1", "hash-1") is True
        assert len(db.list_active_sessions(user_id)) == 1
        assert db.revoke_session(session_id) is True
        assert len(db.list_active_sessions(user_id)) == 0


def test_scheduler_lease_prevents_duplicate_runs(app):
    with app.app_context():
        assert db.acquire_lock("alert_cycle", "worker-a", 60) is True
        assert db.acquire_lock("alert_cycle", "worker-b", 60) is False
        db.release_lock("alert_cycle", "worker-a")
        assert db.acquire_lock("alert_cycle", "worker-b", 60) is True
        db.release_lock("alert_cycle", "worker-b")
