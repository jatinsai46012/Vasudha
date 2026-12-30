"""Configuration loading and startup validation for the VASUDHA backend.

All settings come from environment variables (or a .env file).
No database credentials or API keys are hardcoded.
"""
from __future__ import annotations

import os
import re
import secrets
from dataclasses import dataclass, field, fields
from datetime import timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BACKEND_DIR.parent


class ConfigError(RuntimeError):
    """Raised when the configuration is missing or invalid."""


def _load_env_files() -> None:
    """Load .env from the backend folder first, then the project root (no override)."""
    load_dotenv(BACKEND_DIR / ".env", override=False)
    load_dotenv(PROJECT_DIR / ".env", override=False)


def _raw(key: str, default: str = "") -> str:
    value = os.environ.get(key)
    if value is None:
        return default.strip()
    return str(value).strip()


def _raw_int(key: str, default: int) -> int:
    text = _raw(key)
    if text == "":
        return default
    try:
        return int(text)
    except ValueError as exc:
        raise ConfigError(f"{key} must be an integer.") from exc


def _raw_float(key: str, default: float) -> float:
    text = _raw(key)
    if text == "":
        return default
    try:
        return float(text)
    except ValueError as exc:
        raise ConfigError(f"{key} must be a number.") from exc


def _raw_bool(key: str, default: bool) -> bool:
    text = _raw(key).lower()
    if text == "":
        return default
    if text in ("1", "true", "yes", "on"):
        return True
    if text in ("0", "false", "no", "off"):
        return False
    raise ConfigError(f"{key} must be true or false.")


def _raw_list(key: str) -> List[str]:
    return [item.strip() for item in _raw(key).split(",") if item.strip()]


def _resolve_path(value: str, fallback: str) -> Path:
    path = Path(value or fallback)
    if not path.is_absolute():
        path = BACKEND_DIR / path
    return path.resolve()


@dataclass
class Settings:
    flask_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8787

    secret_key: str = ""
    jwt_secret_key: str = ""

    # Accounts, planner tasks, soil reports and logs are saved here as JSON files.
    data_folder: Path = BACKEND_DIR / "data"

    # MongoDB (for example MongoDB Atlas). Leave MONGODB_URI empty to keep using
    # the JSON files in DATA_FOLDER. MONGODB_URI can include the database name,
    # for example mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/mydb
    mongodb_uri: str = ""
    mongodb_database: str = "mydb"
    mongodb_max_pool_size: int = 50

    # SMTP email delivery (Gmail by default). Email is used only for OTP
    # verification codes and weather alert messages. SMTP_PASSWORD is never
    # hardcoded; use a Google App Password.
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_username: str = "jatinsai46012@gmail.com"
    smtp_password: str = ""
    smtp_from_email: str = "jatinsai46012@gmail.com"
    smtp_from_name: str = "TeamVasudha"
    email_timeout_seconds: float = 15.0
    support_email: str = "jatinsai46012@gmail.com"

    # Groq (OpenAI-compatible) for Kisan Bot chat, soil scan images and report analysis.
    # When GROQ_API_KEY is set, Groq is used. Otherwise the app falls back to Gemini.
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_vision_model: str = "qwen/qwen3.8-27b"

    # Google AI Studio (Gemini) fallback for soil report scanning and Kisan Bot chat.
    # GOOGLE_API_KEY is never hardcoded; leave it empty to turn scanning off.
    google_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash"
    ai_timeout_seconds: float = 45.0

    frontend_url: str = "http://localhost:8787"
    frontend_dir: Path = PROJECT_DIR / "frontend"
    cors_origins: List[str] = field(default_factory=list)

    access_token_expires_minutes: int = 15
    refresh_token_expires_days: int = 7
    cookie_secure: bool = False

    admin_email: str = ""
    admin_password: str = ""

    upload_folder: Path = BACKEND_DIR / "uploads"
    log_folder: Path = BACKEND_DIR / "logs"
    max_content_length: int = 10 * 1024 * 1024

    argon2_time_cost: int = 3
    argon2_memory_cost: int = 65536
    argon2_parallelism: int = 4

    alert_every_hours: float = 3.0
    # Run the alert and report scheduler in a background thread inside the app.
    # Set ALERT_SCHEDULER_IN_APP=false when you run scheduler.py as its own process.
    alert_scheduler_in_app: bool = True
    # Trust X-Forwarded-* headers from one reverse proxy (nginx, Caddy, etc.).
    # Enable only when the app is not directly exposed to the internet.
    trust_proxy_headers: bool = False

    login_max_attempts: int = 5
    lockout_minutes: int = 15
    verification_token_hours: int = 24
    reset_token_minutes: int = 30
    resend_cooldown_seconds: int = 60
    otp_ttl_minutes: int = 10
    otp_max_attempts: int = 5
    otp_resend_cooldown_seconds: int = 60
    log_retention_days: int = 180

    weather_timeout_seconds: float = 10.0
    weather_cache_seconds: int = 600

    rate_limit_enabled: bool = True
    rate_limit_storage_uri: str = "memory://"

    testing: bool = False

    # ------------------------------------------------------------------ load
    @classmethod
    def from_env(cls) -> "Settings":
        _load_env_files()
        flask_env = _raw("FLASK_ENV", "development").lower()
        production = flask_env == "production"

        secret_key = _raw("SECRET_KEY")
        jwt_secret_key = _raw("JWT_SECRET_KEY")
        if not secret_key:
            secret_key = secrets.token_urlsafe(48)
        if not jwt_secret_key:
            jwt_secret_key = secrets.token_urlsafe(48)

        frontend_url = _raw("FRONTEND_URL", "http://localhost:8787").rstrip("/")
        cors_origins = _raw_list("CORS_ORIGINS") or [frontend_url]

        settings = cls(
            flask_env=flask_env,
            host=_raw("HOST", "127.0.0.1"),
            # PORT=0 is sometimes injected by tooling; treat it as "use the default".
            port=(_raw_int("PORT", 8787) or 8787),
            secret_key=secret_key,
            jwt_secret_key=jwt_secret_key,
            data_folder=_resolve_path(_raw("DATA_FOLDER"), "data"),
            mongodb_uri=_raw("MONGODB_URI"),
            mongodb_database=_raw("MONGODB_DATABASE", "mydb") or "mydb",
            mongodb_max_pool_size=_raw_int("MONGODB_MAX_POOL_SIZE", 50),
            smtp_host=_raw("SMTP_HOST", "smtp.gmail.com"),
            smtp_port=_raw_int("SMTP_PORT", 587),
            smtp_username=_raw("SMTP_USERNAME", "jatinsai46012@gmail.com"),
            smtp_password=_raw("SMTP_PASSWORD"),
            smtp_from_email=_raw("SMTP_FROM_EMAIL", "jatinsai46012@gmail.com"),
            smtp_from_name=_raw("SMTP_FROM_NAME", "TeamVasudha"),
            email_timeout_seconds=_raw_float("EMAIL_TIMEOUT_SECONDS", 15.0),
            support_email=_raw("SUPPORT_EMAIL", "jatinsai46012@gmail.com"),
            groq_api_key=_raw("GROQ_API_KEY"),
            groq_model=_raw("GROQ_MODEL", "openai/gpt-oss-120b") or "openai/gpt-oss-120b",
            groq_vision_model=_raw("GROQ_VISION_MODEL", "qwen/qwen3.8-27b") or "qwen/qwen3.8-27b",
            google_api_key=_raw("GOOGLE_API_KEY"),
            gemini_model=_raw("GEMINI_MODEL", "gemini-3.5-flash") or "gemini-3.5-flash",
            ai_timeout_seconds=_raw_float("AI_TIMEOUT_SECONDS", 45.0),
            frontend_url=frontend_url,
            frontend_dir=_resolve_path(_raw("FRONTEND_DIR"), "../frontend"),
            cors_origins=cors_origins,
            access_token_expires_minutes=_raw_int("ACCESS_TOKEN_EXPIRES_MINUTES", 15),
            refresh_token_expires_days=_raw_int("REFRESH_TOKEN_EXPIRES_DAYS", 7),
            cookie_secure=_raw_bool("COOKIE_SECURE", production),
            admin_email=_raw("ADMIN_EMAIL").lower(),
            admin_password=_raw("ADMIN_PASSWORD"),
            upload_folder=_resolve_path(_raw("UPLOAD_FOLDER"), "uploads"),
            log_folder=_resolve_path(_raw("LOG_FOLDER"), "logs"),
            max_content_length=_raw_int("MAX_CONTENT_LENGTH", 10 * 1024 * 1024),
            argon2_time_cost=_raw_int("ARGON2_TIME_COST", 3),
            argon2_memory_cost=_raw_int("ARGON2_MEMORY_COST", 65536),
            argon2_parallelism=_raw_int("ARGON2_PARALLELISM", 4),
            alert_every_hours=_raw_float("ALERT_EVERY_HOURS", 3.0),
            alert_scheduler_in_app=_raw_bool("ALERT_SCHEDULER_IN_APP", True),
            trust_proxy_headers=_raw_bool("TRUST_PROXY_HEADERS", False),
            login_max_attempts=_raw_int("LOGIN_MAX_ATTEMPTS", 5),
            lockout_minutes=_raw_int("LOCKOUT_MINUTES", 15),
            verification_token_hours=_raw_int("VERIFICATION_TOKEN_HOURS", 24),
            reset_token_minutes=_raw_int("RESET_TOKEN_MINUTES", 30),
            resend_cooldown_seconds=_raw_int("RESEND_COOLDOWN_SECONDS", 60),
            otp_ttl_minutes=_raw_int("OTP_TTL_MINUTES", 10),
            otp_max_attempts=_raw_int("OTP_MAX_ATTEMPTS", 5),
            otp_resend_cooldown_seconds=_raw_int("OTP_RESEND_COOLDOWN_SECONDS", 60),
            log_retention_days=_raw_int("LOG_RETENTION_DAYS", 180),
            weather_timeout_seconds=_raw_float("WEATHER_TIMEOUT_SECONDS", 10.0),
            weather_cache_seconds=_raw_int("WEATHER_CACHE_SECONDS", 600),
            rate_limit_enabled=_raw_bool("RATE_LIMIT_ENABLED", True),
            rate_limit_storage_uri=_raw("RATE_LIMIT_STORAGE_URI", "memory://"),
            testing=False,
        )
        return settings

    # -------------------------------------------------------------- validate
    def validate(self) -> None:
        production = self.flask_env == "production"
        if self.flask_env not in ("development", "production", "testing"):
            raise ConfigError("FLASK_ENV must be development, production or testing.")
        if not (1 <= self.port <= 65535):
            raise ConfigError("PORT must be between 1 and 65535.")
        if not self.frontend_url.startswith(("http://", "https://")):
            raise ConfigError("FRONTEND_URL must start with http:// or https://.")
        for origin in self.cors_origins:
            if not origin.startswith(("http://", "https://")):
                raise ConfigError("Every entry in CORS_ORIGINS must start with http:// or https://.")
        if self.mongodb_uri:
            if not self.mongodb_uri.startswith(("mongodb://", "mongodb+srv://")):
                raise ConfigError("MONGODB_URI must start with mongodb:// or mongodb+srv://.")
            if not self.mongodb_database or any(
                char in self.mongodb_database for char in "/\\. \"$*<>:|?"
            ):
                raise ConfigError("MONGODB_DATABASE contains invalid characters.")
        if self.max_content_length < 1024 or self.max_content_length > 50 * 1024 * 1024:
            raise ConfigError("MAX_CONTENT_LENGTH must be between 1024 and 52428800 bytes.")
        if self.access_token_expires_minutes < 1 or self.access_token_expires_minutes > 1440:
            raise ConfigError("ACCESS_TOKEN_EXPIRES_MINUTES must be between 1 and 1440.")
        if self.refresh_token_expires_days < 1 or self.refresh_token_expires_days > 90:
            raise ConfigError("REFRESH_TOKEN_EXPIRES_DAYS must be between 1 and 90.")
        if self.argon2_time_cost < 1 or self.argon2_time_cost > 20:
            raise ConfigError("ARGON2_TIME_COST must be between 1 and 20.")
        if self.argon2_memory_cost < 8192 or self.argon2_memory_cost > 1024 * 1024:
            raise ConfigError("ARGON2_MEMORY_COST must be between 8192 and 1048576 KiB.")
        if self.argon2_parallelism < 1 or self.argon2_parallelism > 16:
            raise ConfigError("ARGON2_PARALLELISM must be between 1 and 16.")
        if self.alert_every_hours <= 0:
            raise ConfigError("ALERT_EVERY_HOURS must be greater than zero.")
        if self.mongodb_max_pool_size < 1 or self.mongodb_max_pool_size > 500:
            raise ConfigError("MONGODB_MAX_POOL_SIZE must be between 1 and 500.")
        if self.smtp_port < 1 or self.smtp_port > 65535:
            raise ConfigError("SMTP_PORT must be between 1 and 65535.")
        if self.email_timeout_seconds <= 0:
            raise ConfigError("EMAIL_TIMEOUT_SECONDS must be positive.")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{1,63}", self.gemini_model):
            raise ConfigError("GEMINI_MODEL contains invalid characters.")
        for label, value in (("GROQ_MODEL", self.groq_model), ("GROQ_VISION_MODEL", self.groq_vision_model)):
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{1,79}", value or ""):
                raise ConfigError(f"{label} contains invalid characters.")
        if self.ai_timeout_seconds <= 0 or self.ai_timeout_seconds > 180:
            raise ConfigError("AI_TIMEOUT_SECONDS must be between 1 and 180.")
        if self.login_max_attempts < 1 or self.lockout_minutes < 1:
            raise ConfigError("Lockout settings must be positive.")
        if self.verification_token_hours < 1 or self.reset_token_minutes < 1:
            raise ConfigError("Token expiry settings must be positive.")
        if self.otp_ttl_minutes < 1 or self.otp_max_attempts < 1:
            raise ConfigError("OTP settings must be positive.")
        if self.log_retention_days < 1:
            raise ConfigError("LOG_RETENTION_DAYS must be positive.")
        if self.weather_timeout_seconds <= 0 or self.weather_cache_seconds < 0:
            raise ConfigError("Weather settings are invalid.")

        if production:
            if len(self.secret_key) < 32 or len(self.jwt_secret_key) < 32:
                raise ConfigError("Production needs SECRET_KEY and JWT_SECRET_KEY of at least 32 characters.")
            if self.secret_key == self.jwt_secret_key:
                raise ConfigError("SECRET_KEY and JWT_SECRET_KEY must be different.")
            if not self.cookie_secure:
                raise ConfigError("COOKIE_SECURE must be true in production.")
            if self.rate_limit_storage_uri.startswith("memory"):
                # Not fatal, but multi-worker limits are not shared. Documented in README.
                pass
        # Warn (never fail startup) when SMTP is not configured.
        if not self.testing:
            import logging as _logging
            _log = _logging.getLogger("bhoomi.config")
            if not str(self.smtp_host or "").strip():
                _log.warning(
                    "SMTP_HOST is empty; OTP verification and alert emails will not be sent."
                )
            elif not str(self.smtp_username or "").strip():
                _log.warning(
                    "SMTP_USERNAME is empty; OTP verification and alert emails will not be sent."
                )
            elif not str(self.smtp_password or "").strip():
                _log.warning(
                    "SMTP_PASSWORD is empty; OTP verification and alert emails will not be sent."
                )
            elif not str(self.smtp_from_email or "").strip():
                _log.warning(
                    "SMTP_FROM_EMAIL is empty; OTP verification and alert emails will not be sent."
                )
        if self.admin_email and self.admin_password and len(self.admin_password) < 12:
            raise ConfigError("ADMIN_PASSWORD must be at least 12 characters.")

    # ----------------------------------------------------------- flask config
    def to_flask_config(self) -> Dict[str, Any]:
        return {
            "SECRET_KEY": self.secret_key,
            "JWT_SECRET_KEY": self.jwt_secret_key,
            "JWT_TOKEN_LOCATION": ["headers", "cookies"],
            "JWT_ACCESS_COOKIE_NAME": "bhoomi_access",
            "JWT_REFRESH_COOKIE_NAME": "bhoomi_refresh",
            "JWT_COOKIE_CSRF_PROTECT": False,  # handled by our own origin/CSRF check
            "JWT_COOKIE_SECURE": self.cookie_secure,
            "JWT_COOKIE_SAMESITE": "Lax",
            "JWT_ACCESS_TOKEN_EXPIRES": timedelta(minutes=self.access_token_expires_minutes),
            "JWT_REFRESH_TOKEN_EXPIRES": timedelta(days=self.refresh_token_expires_days),
            "MAX_CONTENT_LENGTH": self.max_content_length,
            "RATELIMIT_ENABLED": self.rate_limit_enabled,
            "RATELIMIT_STORAGE_URI": self.rate_limit_storage_uri,
            "RATELIMIT_HEADERS_ENABLED": True,
            "SETTINGS": self,
        }

    def apply_overrides(self, overrides: Dict[str, Any]) -> None:
        known = {f.name for f in fields(self)}
        path_fields = {"data_folder", "upload_folder", "log_folder", "frontend_dir"}
        for key, value in overrides.items():
            if key not in known:
                raise ConfigError(f"Unknown configuration override: {key}")
            if key in path_fields and not isinstance(value, Path):
                value = Path(value).resolve()
            setattr(self, key, value)


def load_settings(overrides: Optional[Dict[str, Any]] = None) -> Settings:
    """Build and validate settings for a running application."""
    settings = Settings.from_env()
    if overrides:
        settings.apply_overrides(overrides)
    settings.validate()
    return settings
