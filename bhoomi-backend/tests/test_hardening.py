"""Configuration hardening: rate-limit storage, ProxyFix and standalone scheduler."""
from __future__ import annotations

from dataclasses import fields

import pytest
from werkzeug.middleware.proxy_fix import ProxyFix

import extensions
from config import ConfigError, Settings


def test_settings_read_rate_limit_storage_and_proxy_headers(monkeypatch):
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    monkeypatch.setenv("RATE_LIMIT_STORAGE_URI", "redis://127.0.0.1:6379/2")
    settings = Settings.from_env()
    assert settings.trust_proxy_headers is True
    assert settings.rate_limit_storage_uri == "redis://127.0.0.1:6379/2"
    flask_config = settings.to_flask_config()
    assert flask_config["RATELIMIT_STORAGE_URI"] == "redis://127.0.0.1:6379/2"

    monkeypatch.setenv("TRUST_PROXY_HEADERS", "maybe")
    with pytest.raises(ConfigError):
        Settings.from_env()


def test_limiter_has_no_hardcoded_memory_storage(app, settings):
    # The global Limiter must not pin storage_uri="memory://"; it reads
    # RATELIMIT_STORAGE_URI from Flask config on init_app().
    assert extensions.limiter._storage_uri is None
    assert app.config["RATELIMIT_STORAGE_URI"] == settings.rate_limit_storage_uri == "memory://"


def test_create_app_wraps_proxy_fix_only_when_trusted(app, settings):
    import server

    assert not isinstance(app.wsgi_app, ProxyFix)

    overrides = {f.name: getattr(settings, f.name) for f in fields(settings)}
    overrides["trust_proxy_headers"] = True
    proxied = server.create_app(overrides)
    assert isinstance(proxied.wsgi_app, ProxyFix)
    # Exactly one trusted proxy hop is honored.
    assert proxied.wsgi_app.x_for == 1
    assert proxied.wsgi_app.x_proto == 1
    assert proxied.wsgi_app.x_host == 1
    assert proxied.wsgi_app.x_port == 1
    assert proxied.config["RATELIMIT_STORAGE_URI"] == "memory://"


def test_clock_saves_indian_time_and_api_returns_ist_offset():
    from datetime import datetime, timezone

    from auth import iso
    from models import utcnow

    real = datetime.now(timezone.utc)
    stored = utcnow()
    seconds = (stored - real).total_seconds()
    assert 5 * 3600 + 30 * 60 - 20 < seconds < 5 * 3600 + 30 * 60 + 20
    text = iso(stored)
    assert text.endswith("+05:30")
    parsed = datetime.fromisoformat(text)
    assert abs((parsed - real).total_seconds()) < 60


def test_in_app_scheduler_and_mongo_pool_settings(monkeypatch):
    from config import load_settings

    monkeypatch.setenv("ALERT_SCHEDULER_IN_APP", "false")
    monkeypatch.setenv("MONGODB_MAX_POOL_SIZE", "25")
    settings = Settings.from_env()
    assert settings.alert_scheduler_in_app is False
    assert settings.mongodb_max_pool_size == 25

    monkeypatch.setenv("MONGODB_MAX_POOL_SIZE", "0")
    with pytest.raises(ConfigError):
        load_settings()


def test_scheduler_runs_separately_and_parses_flags():
    import notifications
    import scheduler
    import server

    assert not hasattr(notifications, "start_scheduler")
    assert not hasattr(server, "start_scheduler")
    assert scheduler._parse_args([]).once is False
    assert scheduler._parse_args(["--once"]).once is True
    assert scheduler._parse_args(["--interval-minutes", "90"]).interval_minutes == 90.0
    assert "run separately" in open(server.__file__, encoding="utf-8").read()
