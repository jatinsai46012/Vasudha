"""VASUDHA Flask application entry point.

Run locally:
    python server.py                     (reads .env / environment variables)
Production:
    gunicorn "server:create_app()" -w 2 -b 127.0.0.1:8787

The module keeps only application configuration, middleware, frontend serving,
health checks and the legacy /log endpoint. All business logic lives in the
feature modules (auth.py, agricultural.py, weather.py, notifications.py,
reports.py, admin.py). Everything that is saved goes through db.py, which keeps
it in plain files in the data folder.
"""
from __future__ import annotations

import gzip
import json
import logging
import os
import socket
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Any, Dict, List, Optional

import time

from flask import Flask, Response, redirect, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from config import BACKEND_DIR, ConfigError, Settings, load_settings
import ai_service
import db
import email_service
from extensions import HTTP_MESSAGES, api_error, api_ok, cors, jwt, limiter
from models import (
    activity_document,
    user_document,
    utcnow,
)
from pages import build_page
from security import (
    SAFE_METHODS,
    csrf_protected_request_ok,
    hash_password,
    sanitize_user_agent,
)
from store import StoreError
from validators import assert_plain_keys, sanitize_text

APP_VERSION = "2.0.0"


# ------------------------------------------------------------------ logging
def configure_logging(app: Flask, settings: Settings) -> None:
    settings.log_folder.mkdir(parents=True, exist_ok=True)
    log_path = (settings.log_folder / "bhoomi.log").resolve()
    level = logging.INFO

    def _has_file_handler(logger_obj: logging.Logger) -> bool:
        for handler in logger_obj.handlers:
            if isinstance(handler, logging.FileHandler):
                try:
                    if Path(handler.baseFilename).resolve() == log_path:
                        return True
                except OSError:
                    continue
        return False

    formatter = logging.Formatter(
        "%(asctime)s %(levelname)s [%(name)s] %(message)s", "%Y-%m-%dT%H:%M:%S%z"
    )
    bhoomi_logger = logging.getLogger("bhoomi")
    bhoomi_logger.setLevel(level)
    if not _has_file_handler(bhoomi_logger):
        file_handler = logging.FileHandler(log_path, encoding="utf-8")
        file_handler.setFormatter(formatter)
        file_handler.setLevel(level)
        bhoomi_logger.addHandler(file_handler)
    if not settings.testing and not any(
        isinstance(h, logging.StreamHandler) and not isinstance(h, logging.FileHandler)
        for h in bhoomi_logger.handlers
    ):
        stream_handler = logging.StreamHandler()
        stream_handler.setFormatter(formatter)
        bhoomi_logger.addHandler(stream_handler)
    bhoomi_logger.propagate = False

    app.logger.setLevel(level)
    if not _has_file_handler(app.logger):
        app_logger_file = logging.FileHandler(log_path, encoding="utf-8")
        app_logger_file.setFormatter(formatter)
        app.logger.addHandler(app_logger_file)


# ------------------------------------------------------------- frontend files
def current_app_settings() -> Settings:
    from flask import current_app

    return current_app.config["SETTINGS"]


def _frontend_file(filename: str) -> Optional[bytes]:
    settings = current_app_settings()
    path = settings.frontend_dir / filename
    if path.is_file():
        try:
            return build_page(settings.frontend_dir, filename).encode("utf-8")
        except (OSError, ValueError):
            logging.getLogger("bhoomi").exception("Could not build page %s", filename)
            return None
    return None


# --------------------------------------------------------------- admin seed
def ensure_admin_account(app: Flask, email: Optional[str] = None, password: Optional[str] = None) -> None:
    settings: Settings = app.config["SETTINGS"]
    target_email = (email or settings.admin_email or "").strip().lower()
    target_password = password or settings.admin_password
    if not target_email:
        return
    from validators import normalize_email

    try:
        target_email = normalize_email(target_email)
    except ValueError:
        app.logger.warning("ADMIN_EMAIL is not a valid email address; admin bootstrap skipped.")
        return
    existing = db.find_user_by_email(target_email)
    if existing:
        if existing.get("role") != "admin":
            app.logger.warning(
                "ADMIN_EMAIL belongs to an existing non-admin account; it was not promoted automatically."
            )
        return
    if not target_password:
        app.logger.warning("ADMIN_EMAIL is set but ADMIN_PASSWORD is empty; admin bootstrap skipped.")
        return
    if len(target_password) < 12:
        app.logger.warning("ADMIN_PASSWORD is too short (needs 12+ characters); admin bootstrap skipped.")
        return
    username = "vasudha_admin"
    suffix = 2
    while db.username_exists(username):
        username = f"vasudha_admin_{suffix}"
        suffix += 1
    document = user_document(
        full_name="VASUDHA Administrator",
        username=username,
        email=target_email,
        phone_number=None,
        village="",
        district=None,
        password_hash=hash_password(target_password),
        role="admin",
        is_email_verified=True,
    )
    try:
        user_id = db.create_user(document)
    except db.DuplicateResourceError:
        return
    db.add_activity(user_id, "admin_account_created", "Administrator account created", None)
    app.logger.info("Administrator account created for %s", target_email)


# ---------------------------------------------------- background scheduler
def start_background_scheduler(app: Flask) -> threading.Thread:
    """Run the alert and scheduled-report cycles in a daemon thread inside the app.

    A saved lease keeps one worker in charge of each cycle, so this is safe when
    more than one worker runs. Set ALERT_SCHEDULER_IN_APP=false and run
    scheduler.py as its own process if you prefer.
    """
    settings: Settings = app.config["SETTINGS"]
    interval = max(60.0, float(settings.alert_every_hours) * 3600.0)

    def _loop() -> None:
        from notifications import run_alert_cycle
        from reports import run_report_cycle

        while True:
            started = time.monotonic()
            for label, job in (("alert", run_alert_cycle), ("report", run_report_cycle)):
                try:
                    job(app)
                except Exception:
                    app.logger.exception("Background %s cycle failed", label)
            time.sleep(max(0.0, interval - (time.monotonic() - started)))

    thread = threading.Thread(target=_loop, name="vasudha-scheduler", daemon=True)
    thread.start()
    app.logger.info("Background scheduler started inside the app (every %.0f minutes).", interval / 60)
    return thread


# ----------------------------------------------------------------- create app
def create_app(config_overrides: Optional[Dict[str, Any]] = None) -> Flask:
    settings = load_settings(config_overrides)

    app = Flask(
        __name__,
        template_folder=str(BACKEND_DIR / "templates"),
        static_folder=None,
    )
    app.config.update(settings.to_flask_config())
    app.config["SETTINGS"] = settings
    app.config["TESTING"] = bool(settings.testing)
    if settings.testing:
        app.config["PROPAGATE_EXCEPTIONS"] = True
    app.json.sort_keys = False
    app.json.ensure_ascii = False

    settings.upload_folder.mkdir(parents=True, exist_ok=True)
    settings.log_folder.mkdir(parents=True, exist_ok=True)
    configure_logging(app, settings)

    if settings.trust_proxy_headers:
        # Only enable behind a reverse proxy you control: one hop of
        # X-Forwarded-For / Proto / Host / Port is trusted so client IPs,
        # rate limits and redirect URLs use the real external values.
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_port=1)

    db.init_db(settings)

    limiter.init_app(app)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={
            r"/api/*": {"origins": settings.cors_origins},
            r"/log": {"origins": settings.cors_origins},
        },
        supports_credentials=True,
        allow_headers=["Content-Type", "Authorization", "X-CSRF-Token"],
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        max_age=600,
    )

    # Import blueprints after extensions are ready so JWT callbacks register.
    from admin import admin_bp
    from agricultural import agricultural_bp
    from auth import auth_bp, try_current_user
    from kisan import kisan_bp
    from notifications import notifications_bp
    from reports import reports_bp
    from weather import weather_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(agricultural_bp)
    app.register_blueprint(kisan_bp)
    app.register_blueprint(weather_bp)
    app.register_blueprint(notifications_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(admin_bp)

    # ------------------------------------------------------- global protection
    @app.before_request
    def _security_gate():
        path = request.path or "/"
        if request.method.upper() not in SAFE_METHODS:
            if not csrf_protected_request_ok():
                message = "Request blocked for security reasons."
                return api_error(message, status=403, ok=False, error=message)
            content_length = request.content_length or 0
            if path == "/log" and content_length > 64 * 1024:
                return api_error("Request is too large.", status=413, ok=False)
            # Multipart image uploads: avatars (size checked in the route, max 2 MB) and
            # soil scan images (route max 5 MB, plus form overhead).
            multipart_limits = {"/api/user/avatar": 10 * 1024 * 1024, "/api/soil/scans": 6 * 1024 * 1024}
            if path.startswith("/api/") and content_length > multipart_limits.get(path, 256 * 1024):
                return api_error("Request is too large.", status=413, ok=False)
            if path.startswith("/api/") and path not in multipart_limits:
                if request.content_length and not (
                    request.is_json or (request.mimetype or "").startswith("application/json")
                ):
                    return api_error("Unsupported media type.", status=415, ok=False)
        return None

    @app.after_request
    def _security_headers(response: Response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "geolocation=(self), microphone=(self), camera=()")
        response.headers.setdefault("X-XSS-Protection", "0")
        if settings.flask_env == "production":
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
        content_type = response.headers.get("Content-Type", "")
        if content_type.startswith("text/html"):
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; "
                "script-src 'self' 'unsafe-inline'; "
                "style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob:; "
                "font-src 'self' data:; "
                "media-src 'self' data: blob:; "
                "connect-src 'self' https://api.open-meteo.com https://archive-api.open-meteo.com "
                "https://seasonal-api.open-meteo.com https://geocoding-api.open-meteo.com; "
                "frame-src 'self' about:; "
                "worker-src 'self' blob:; "
                "base-uri 'self'; form-action 'self'",
            )
        if request.path.startswith("/api/") or request.path == "/log" or content_type.startswith("application/json"):
            response.headers["Cache-Control"] = "no-store"
        # Compress text responses (HTML, JS, CSS, JSON, SVG) when the browser accepts gzip.
        compressible = (
            content_type.startswith("text/")
            or content_type.startswith("application/javascript")
            or content_type.startswith("application/json")
            or content_type.startswith("application/manifest+json")
            or content_type.startswith("image/svg+xml")
        )
        if compressible:
            vary = response.headers.get("Vary", "")
            if "accept-encoding" not in vary.lower():
                response.headers["Vary"] = f"{vary}, Accept-Encoding".strip(", ")
            accepts_gzip = "gzip" in (request.headers.get("Accept-Encoding") or "").lower()
            if accepts_gzip and response.status_code == 200 and not response.headers.get("Content-Encoding"):
                if response.direct_passthrough:
                    response.direct_passthrough = False
                try:
                    raw = response.get_data()
                except RuntimeError:
                    raw = b""
                if len(raw) >= 1024:
                    packed = gzip.compress(raw, compresslevel=6)
                    if len(packed) < len(raw):
                        response.set_data(packed)
                        response.headers["Content-Encoding"] = "gzip"
                        response.headers["Content-Length"] = str(len(packed))
        return response

    # ----------------------------------------------------------- error handling
    @app.errorhandler(429)
    def _rate_limited(_exc):
        message = "Rate limit exceeded. Try again later."
        return api_error(message, status=429, ok=False, error=message)

    @app.errorhandler(HTTPException)
    def _http_error(exc: HTTPException):
        code = exc.code or 500
        message = HTTP_MESSAGES.get(code, "Request failed.")
        return api_error(message, status=code, ok=False, error=message)

    @app.errorhandler(StoreError)
    def _store_error(exc: StoreError):
        app.logger.error("Data folder problem: %s", exc)
        message = "Service unavailable. Try again later."
        return api_error(message, status=503, ok=False, error=message)

    @app.errorhandler(Exception)
    def _unhandled(exc: Exception):
        app.logger.exception("Unhandled server error: %s", type(exc).__name__)
        message = "Internal server error."
        return api_error(message, status=500, ok=False, error=message)

    # -------------------------------------------------------------- health
    @app.get("/api/health")
    def health():
        data_ok = db.ping_db()
        use_mongodb = bool(settings.mongodb_uri) and not settings.testing
        data = {
            "status": "ok" if data_ok else "degraded",
            "storage": "ready" if data_ok else "unavailable",
            "database": "mongodb" if use_mongodb else "files",
            "email_configured": email_service.email_configured(settings),
            "ai_configured": ai_service.ai_configured(settings),
            "version": APP_VERSION,
            "environment": settings.flask_env,
        }
        if data_ok:
            return api_ok(data, message="Service is healthy.", ok=True)
        return api_error("Service is degraded.", status=503, ok=False, error="Service is degraded.", data=data)

    # ------------------------------------------------------- frontend pages
    def _html(data: bytes, status: int = 200) -> Response:
        return Response(data, status=status, mimetype="text/html")

    def _frontend_page(filename: str):
        data = _frontend_file(filename)
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = _html(data)
        response.headers["Cache-Control"] = "no-store"
        return response

    def serve_landing():
        return _frontend_page("landing.html")

    for rule in ("/", "/landing.html"):
        app.add_url_rule(
            rule,
            "serve_landing_" + (rule.strip("/").replace(".", "_") or "root"),
            serve_landing,
            methods=["GET"],
        )

    def serve_login():
        return _frontend_page("login.html")

    for rule in ("/login", "/login.html", "/credential"):
        app.add_url_rule(
            rule,
            "serve_login_" + rule.strip("/").replace(".", "_"),
            serve_login,
            methods=["GET"],
        )

    def serve_signup():
        return _frontend_page("signup.html")

    for rule in ("/signup", "/signup.html"):
        app.add_url_rule(
            rule,
            "serve_signup_" + rule.strip("/").replace(".", "_"),
            serve_signup,
            methods=["GET"],
        )

    def serve_app_page():
        if not try_current_user():
            state = request.args.get("alerts", "")
            if state in ("verified", "unsubscribed", "invalid"):
                return redirect(f"/login.html?alerts={state}", code=302)
            return redirect("/login.html", code=302)
        return _frontend_page("bhoomi.html")

    app.add_url_rule("/bhoomi.html", "serve_app_page", serve_app_page, methods=["GET"])

    def serve_kisan_page():
        """Kisan Bot chat + soil scan, opened in its own tab. Same sign-in rule as the app."""
        if not try_current_user():
            return redirect("/login.html?next=kisan", code=302)
        return _frontend_page("kisan-bot.html")

    for rule in ("/kisan-bot.html", "/kisan-bot"):
        app.add_url_rule(
            rule,
            "serve_kisan_" + rule.strip("/").replace(".", "_").replace("-", "_"),
            serve_kisan_page,
            methods=["GET"],
        )

    def serve_notifications_page():
        """Notifications, opened in their own tab. Same sign-in rule as the app."""
        if not try_current_user():
            return redirect("/login.html?next=notifications", code=302)
        return _frontend_page("notifications.html")

    app.add_url_rule(
        "/notifications.html", "serve_notifications_page", serve_notifications_page, methods=["GET"]
    )

    @app.get("/assets/<path:filename>")
    def serve_frontend_asset(filename: str):
        assets_dir = settings.frontend_dir / "assets"
        if not assets_dir.is_dir():
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        # Pages link assets as assets/x.css?v=<stamp>. A versioned file never changes,
        # so the browser can keep it for a year. Unversioned files are checked every time.
        versioned = bool(request.args.get("v"))
        response = send_from_directory(
            assets_dir, filename, max_age=31536000 if versioned else 0
        )
        if versioned:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache, must-revalidate"
        return response

    @app.get("/sw.js")
    def serve_service_worker():
        """Service worker for offline use. It must sit at the site root to control every page."""
        path = settings.frontend_dir / "sw.js"
        if not path.is_file():
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = Response(path.read_text(encoding="utf-8"), mimetype="application/javascript")
        response.headers["Cache-Control"] = "no-cache"
        response.headers["Service-Worker-Allowed"] = "/"
        return response

    def serve_offline_page():
        data = _frontend_file("offline.html")
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = _html(data)
        response.headers["Cache-Control"] = "no-cache"
        return response

    app.add_url_rule("/offline.html", "serve_offline_page", serve_offline_page, methods=["GET"])

    # ------------------------------------------------------- search logging
    @app.post("/log")
    @limiter.limit("120 per minute")
    def log_events():
        if (request.content_length or 0) > 64 * 1024:
            return api_error("Request is too large.", status=413, ok=False)
        raw = request.get_data(cache=False, as_text=True) or ""
        if len(raw) > 64 * 1024:
            return api_error("Request is too large.", status=413, ok=False)
        try:
            body = json.loads(raw) if raw.strip() else None
        except ValueError:
            return api_error("Invalid request.", status=400, ok=False)
        if not isinstance(body, list):
            return api_error("Invalid request.", status=400, ok=False)
        if len(body) > 200:
            message = "Too many events in one request."
            return api_error(message, status=400, ok=False, error=message)

        user = None
        try:
            user = try_current_user()
        except Exception:
            user = None
        user_id = user["_id"] if user else None

        events: List[Dict[str, Any]] = []
        for item in body:
            if not isinstance(item, dict):
                continue
            event_type = item.get("type")
            if event_type not in ("search", "select"):
                continue
            try:
                assert_plain_keys(item)
            except ValueError:
                continue
            fields: Dict[str, str] = {}
            for key in ("q", "n", "f", "place", "kind", "district", "division"):
                value = item.get(key)
                if isinstance(value, str):
                    fields[key] = sanitize_text(value, 100)
            session_id = sanitize_text(item.get("sid"), 64) if isinstance(item.get("sid"), str) else ""
            query = fields.get("q") or fields.get("place") or fields.get("n") or ""
            location = fields.get("district") or fields.get("place") or fields.get("f") or ""
            events.append(
                {
                    "user_id": user_id,
                    "session_id": session_id or None,
                    "search_query": query[:100],
                    "location": location[:100],
                    "timestamp": utcnow(),
                    "event_type": event_type,
                    "metadata": fields,
                }
            )
        try:
            count = db.insert_search_logs(events)
        except StoreError:
            message = "Service unavailable. Try again later."
            return api_error(message, status=503, ok=False, error=message)
        return api_ok({"logged": count}, message="Events logged.", ok=True)

    # -------------------------------------------------- startup bootstrap
    if not settings.testing:
        ensure_admin_account(app)
        if settings.alert_scheduler_in_app:
            start_background_scheduler(app)
    if settings.flask_env == "development" and not settings.testing:
        if settings.secret_key and settings.jwt_secret_key:
            app.logger.info("VASUDHA %s started in development mode.", APP_VERSION)
        if not email_service.email_configured(settings):
            app.logger.warning(
                "SMTP is not configured (set SMTP_USERNAME and SMTP_PASSWORD in bhoomi-backend/.env). "
                "OTP verification and alert emails will not be delivered."
            )
        if ai_service.ai_configured(settings):
            app.logger.info(
                "AI: %s configured (%s; vision %s).",
                ai_service.provider_label(settings),
                ai_service.model_name(settings, "chat"),
                ai_service.model_name(settings, "vision"),
            )
        else:
            app.logger.warning(
                "AI is not configured (set GROQ_API_KEY or GOOGLE_API_KEY in bhoomi-backend/.env). "
                "Soil report scanning is off; Kisan Bot uses basic answers."
            )

    return app


# ----------------------------------------------------------------------- CLI
def _port_in_use(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(1)
        return probe.connect_ex((host, port)) == 0


def _wifi_addresses(port: int) -> List[str]:
    """Addresses that other devices on the same network can open."""
    found: List[str] = []
    try:
        # No data is sent: this only asks the system which network card it would use.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("10.255.255.255", 1))
            found.append(probe.getsockname()[0])
    except OSError:
        pass
    try:
        found.extend(info[4][0] for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET))
    except OSError:
        pass
    usable = [ip for ip in dict.fromkeys(found) if not ip.startswith(("127.", "169.254.", "0."))]
    return [f"http://{ip}:{port}" for ip in usable]


def main(argv: Optional[List[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        if argv and argv[0] == "create-admin":
            if len(argv) < 3:
                print("Usage: python server.py create-admin <email> <password>")
                return 2
            settings = load_settings()
            app = create_app({"testing": False, "admin_email": ""})
            with app.app_context():
                ensure_admin_account(app, email=argv[1], password=argv[2])
            print("Admin account is ready.")
            return 0
    except ConfigError as exc:
        print(f"Configuration error: {exc}")
        return 2
    except StoreError as exc:
        print(f"Data folder error: {exc}")
        return 2

    try:
        settings = load_settings()
        local_host = "127.0.0.1" if settings.host == "0.0.0.0" else settings.host
        address = f"http://{local_host}:{settings.port}"
        if _port_in_use(local_host, settings.port):
            print(f"Something is already running at {address}.")
            print("If it is VASUDHA, use that window. If not, change PORT in bhoomi-backend/.env.")
            return 3
        app = create_app()
    except ConfigError as exc:
        print(f"Configuration error: {exc}")
        return 2
    except StoreError as exc:
        print(f"Data folder error: {exc}")
        return 2

    print(f"VASUDHA backend running at {address}")
    if settings.host == "0.0.0.0":
        phones = _wifi_addresses(settings.port)
        print()
        print("  OPEN ON YOUR PHONE (same Wi-Fi as this computer):")
        for link in phones:
            print(f"      {link}")
        if not phones:
            print("      No Wi-Fi or network found. Connect this computer to Wi-Fi and start again.")
        print("  Basic phone? Add ?speed=light to the end of the address.")
        print("  If Windows asks about the firewall, choose Allow on private networks.")
        print()
    if settings.mongodb_uri:
        print(f"Your data is saved in MongoDB, database: {settings.mongodb_database}")
    else:
        print(f"Your data is saved in: {settings.data_folder}")
    print(
        "Email: SMTP configured"
        if email_service.email_configured(settings)
        else "Email: not configured (set SMTP_USERNAME and SMTP_PASSWORD in bhoomi-backend/.env)"
    )
    print(
        f"AI: {ai_service.provider_label(settings)} configured ({ai_service.model_name(settings, 'chat')}; vision {ai_service.model_name(settings, 'vision')})"
        if ai_service.ai_configured(settings)
        else "AI: not configured (set GROQ_API_KEY or GOOGLE_API_KEY in bhoomi-backend/.env for soil report scanning and AI chat)"
    )
    print("Alert scheduler: run separately with: python scheduler.py (or --once from cron/Task Scheduler)")
    if os.environ.get("VASUDHA_OPEN_BROWSER") == "1":
        opener = threading.Timer(1.5, webbrowser.open, args=(address,))
        opener.daemon = True
        opener.start()
    app.run(
        host=settings.host,
        port=settings.port,
        debug=False,
        use_reloader=False,
        threaded=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
