"""Bhoomi Flask application entry point.

Run locally:
    python server.py                     (reads .env / environment variables)
Production:
    gunicorn "server:create_app()" -w 2 -b 127.0.0.1:8787

The module keeps only application configuration, middleware, frontend serving,
health checks and the legacy /log endpoint. All business logic lives in the
feature modules (auth.py, agricultural.py, weather.py, notifications.py,
reports.py, admin.py) and all database access lives in db.py.
"""
from __future__ import annotations

import base64
import html
import io
import json
import logging
import os
import re
import sys
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from flask import Flask, Response, redirect, request
from pymongo.errors import PyMongoError
from werkzeug.exceptions import HTTPException

from config import BACKEND_DIR, PROJECT_DIR, ConfigError, Settings, load_settings
import db
import email_service
from extensions import HTTP_MESSAGES, api_error, api_ok, cors, jwt, limiter
from models import (
    activity_document,
    user_document,
    utcnow,
)
from security import (
    SAFE_METHODS,
    csrf_protected_request_ok,
    hash_password,
    sanitize_user_agent,
)
from validators import assert_no_mongo_operators, sanitize_text

APP_VERSION = "2.0.0"

SINGLE_PAGE_FILE = "bhoomi-single.html"
APP_MARK = b'<script type="application/octet-stream" id="pgApp">'
PAGE_MARKERS = {
    "landing": b'<script type="application/octet-stream" id="pgLanding">',
    "login": b'<script type="application/octet-stream" id="pgLogin">',
    "app": APP_MARK,
}

_page_cache: Dict[str, bytes] = {}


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
def _single_page_bytes(frontend_dir: Path) -> Optional[bytes]:
    path = frontend_dir / SINGLE_PAGE_FILE
    if not path.is_file():
        return None
    try:
        return path.read_bytes()
    except OSError:
        return None


def _single_page_for(authed: bool) -> Optional[bytes]:
    settings: Settings = current_app_settings()
    data = _single_page_bytes(settings.frontend_dir)
    if data is None:
        return None
    if not authed:
        start = data.find(APP_MARK)
        if start != -1:
            end = data.find(b"</script>", start + len(APP_MARK))
            if end != -1:
                data = data[: start + len(APP_MARK)] + data[end:]
    return data


def _embedded_page(name: str) -> Optional[bytes]:
    """Decode one of the base64 pages embedded in bhoomi-single.html."""
    if name in _page_cache:
        return _page_cache[name]
    settings: Settings = current_app_settings()
    data = _single_page_bytes(settings.frontend_dir)
    marker = PAGE_MARKERS.get(name)
    if data is None or marker is None:
        return None
    start = data.find(marker)
    if start == -1:
        return None
    start += len(marker)
    end = data.find(b"</script>", start)
    if end == -1:
        return None
    try:
        decoded = base64.b64decode(re.sub(rb"\s+", b"", data[start:end]), validate=False)
    except Exception:
        return None
    _page_cache[name] = decoded
    return decoded


def current_app_settings() -> Settings:
    from flask import current_app

    return current_app.config["SETTINGS"]


def _frontend_file(filename: str) -> Optional[bytes]:
    settings = current_app_settings()
    path = settings.frontend_dir / filename
    if path.is_file():
        try:
            return path.read_bytes()
        except OSError:
            return None
    return None


def _project_zip(settings: Settings) -> bytes:
    """Build a download zip with the frontend and backend sources (no secrets)."""
    buffer = io.BytesIO()
    allowed_front = {".html", ".md", ".txt", ".css", ".js", ".svg", ".png", ".ico", ".example"}
    skip_names = {".env", "bhoomi-project.zip", "bhoomi.db"}
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        front_dir = settings.frontend_dir.resolve()
        if front_dir.is_dir():
            for item in sorted(front_dir.iterdir()):
                if not item.is_file() or item.name in skip_names:
                    continue
                if item.suffix.lower() not in allowed_front:
                    continue
                if item.stat().st_size > 12 * 1024 * 1024:
                    continue
                archive.write(item, f"bhoomi/frontend/{item.name}")
        backend = BACKEND_DIR.resolve()
        excluded_dirs = {"__pycache__", ".pytest_cache", "logs", "uploads", ".git", "venv", ".venv"}
        for root, dirs, files in os.walk(backend):
            dirs[:] = sorted(d for d in dirs if d not in excluded_dirs)
            for filename in sorted(files):
                if filename in skip_names or filename.endswith((".pyc", ".pyo", ".log", ".db")):
                    continue
                full = Path(root) / filename
                try:
                    relative = full.resolve().relative_to(PROJECT_DIR.resolve())
                except ValueError:
                    relative = Path("bhoomi-backend") / full.resolve().relative_to(backend)
                    archive.write(full, "bhoomi/" + relative.as_posix())
                    continue
                archive.write(full, "bhoomi/" + relative.as_posix())
    return buffer.getvalue()


RESET_PASSWORD_PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bhoomi · Reset password</title>
<style>
html,body{margin:0;min-height:100%;background:#060b1c;color:#e9edf7;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:440px;margin:0 auto;padding:56px 20px}
.card{background:#0d1530;border:1px solid #24304f;border-radius:18px;padding:28px}
h1{font-size:21px;margin:0 0 8px;color:#ffc46b}
p{font-size:13.5px;line-height:1.6;color:#9aa7c7;margin:0 0 18px}
label{display:block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8b97b8;margin:14px 0 6px}
input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid #2a3758;background:#080f24;color:#fff;font-size:15px}
button{width:100%;margin-top:20px;padding:13px;border:0;border-radius:999px;background:#ffc46b;color:#10162b;font-weight:700;font-size:15px;cursor:pointer}
button:disabled{opacity:.6;cursor:wait}
.msg{margin-top:16px;font-size:13.5px;line-height:1.5}
.msg.ok{color:#8fb056}.msg.err{color:#ff8f73}
a{color:#ffc46b}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Reset your Bhoomi password</h1>
    <p>Enter a new password (8+ characters, with a letter and a number or symbol).</p>
    <form id="f" novalidate>
      <label for="p1">New password</label>
      <input id="p1" type="password" autocomplete="new-password" required>
      <label for="p2">Confirm new password</label>
      <input id="p2" type="password" autocomplete="new-password" required>
      <button id="b" type="submit">Reset password</button>
    </form>
    <p class="msg" id="m" role="status"></p>
    <p style="margin-top:20px"><a href="/login.html">Back to sign in</a></p>
  </div>
</div>
<script>
(function(){
  var TOKEN = __TOKEN__;
  var f = document.getElementById('f'), b = document.getElementById('b'), m = document.getElementById('m');
  f.addEventListener('submit', function(e){
    e.preventDefault();
    var p1 = document.getElementById('p1').value, p2 = document.getElementById('p2').value;
    m.className = 'msg'; m.textContent = '';
    if(p1.length < 8){ m.className = 'msg err'; m.textContent = 'Password must be at least 8 characters.'; return; }
    if(p1 !== p2){ m.className = 'msg err'; m.textContent = 'Passwords do not match.'; return; }
    b.disabled = true;
    fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({token: TOKEN, new_password: p1, confirm_password: p2})
    }).then(function(r){ return r.json().then(function(j){ return {ok: r.ok, j: j || {}}; }); })
      .then(function(res){
        b.disabled = false;
        if(res.ok && res.j.success){
          m.className = 'msg ok';
          m.textContent = res.j.message || 'Password reset. You can sign in now.';
          f.style.display = 'none';
        } else {
          m.className = 'msg err';
          m.textContent = (res.j && res.j.message) || 'Could not reset the password.';
        }
      }).catch(function(){
        b.disabled = false;
        m.className = 'msg err';
        m.textContent = 'Cannot reach the server. Try again.';
      });
  });
})();
</script>
</body>
</html>
"""


def reset_password_page(token: str) -> str:
    token_js = json.dumps(token).replace("</", "<\\/")
    return RESET_PASSWORD_PAGE.replace("__TOKEN__", token_js)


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
    username = "bhoomi_admin"
    suffix = 2
    while db.username_exists(username):
        username = f"bhoomi_admin_{suffix}"
        suffix += 1
    document = user_document(
        full_name="Bhoomi Administrator",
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

    _page_cache.clear()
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
    from auth import auth_bp, try_current_user, verify_email_with_token
    from notifications import notifications_bp
    from reports import reports_bp
    from weather import weather_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(agricultural_bp)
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
            if path.startswith("/api/") and path != "/api/user/avatar" and content_length > 256 * 1024:
                return api_error("Request is too large.", status=413, ok=False)
            if path.startswith("/api/") and path != "/api/user/avatar":
                if request.content_length and not (
                    request.is_json or (request.mimetype or "").startswith("application/json")
                ):
                    if path not in ("/api/user/avatar",):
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

    @app.errorhandler(db.DatabaseUnavailable)
    def _db_unavailable(_exc):
        app.logger.error("Database unavailable while handling a request.")
        message = "Service unavailable. Try again later."
        return api_error(message, status=503, ok=False, error=message)

    @app.errorhandler(PyMongoError)
    def _mongo_error(_exc):
        app.logger.error("MongoDB error while handling a request.")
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
        db_ok = db.ping_db()
        data = {
            "status": "ok" if db_ok else "degraded",
            "database": "connected" if db_ok else "unavailable",
            "email_configured": email_service.email_configured(settings),
            "version": APP_VERSION,
            "environment": settings.flask_env,
        }
        if db_ok:
            return api_ok(data, message="Service is healthy.", ok=True)
        return api_error("Service is degraded.", status=503, ok=False, error="Service is degraded.", data=data)

    # ------------------------------------------------------- frontend pages
    def _html(data: bytes, status: int = 200) -> Response:
        return Response(data, status=status, mimetype="text/html")

    def serve_single():
        authed = bool(try_current_user())
        data = _single_page_for(authed)
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = _html(data)
        response.headers["Cache-Control"] = "no-store"
        return response

    for rule in ("/", "/index.html", "/single", "/bhoomi-single.html"):
        app.add_url_rule(rule, "serve_single_" + rule.strip("/").replace(".", "_") or "root", serve_single, methods=["GET"])

    def serve_landing():
        data = _frontend_file("landing.html") or _embedded_page("landing") or _single_page_for(False)
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        return _html(data)

    app.add_url_rule("/landing.html", "serve_landing", serve_landing, methods=["GET"])

    def _auth_page(mode: str = "login") -> Optional[bytes]:
        data = _frontend_file("login.html") or _embedded_page("login") or _single_page_for(False)
        if data is None:
            return None
        inject = b"<script>window.__BH_AUTH_MODE__='signup';</script>"
        if mode == "signup" and inject not in data and b"</head>" in data:
            data = data.replace(b"</head>", inject + b"</head>", 1)
        return data

    def serve_login():
        data = _auth_page("login")
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = _html(data)
        response.headers["Cache-Control"] = "no-store"
        return response

    for rule in ("/login", "/login.html", "/credential"):
        app.add_url_rule(rule, "serve_login_" + rule.strip("/").replace(".", "_"), serve_login, methods=["GET"])

    def serve_signup():
        data = _auth_page("signup")
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = _html(data)
        response.headers["Cache-Control"] = "no-store"
        return response

    for rule in ("/signup", "/signup.html"):
        app.add_url_rule(rule, "serve_signup_" + rule.strip("/").replace(".", "_"), serve_signup, methods=["GET"])

    def serve_app_page():
        if not try_current_user():
            return redirect("/login.html", code=302)
        data = _frontend_file("bhoomi.html") or _embedded_page("app")
        if data is None:
            message = "Page not found."
            return api_error(message, status=404, ok=False, error=message)
        response = _html(data)
        response.headers["Cache-Control"] = "no-store"
        return response

    app.add_url_rule("/bhoomi.html", "serve_app_page", serve_app_page, methods=["GET"])

    def serve_project_zip():
        data = _project_zip(settings)
        if not data:
            message = "No project files found."
            return api_error(message, status=404, ok=False, error=message)
        response = Response(data, mimetype="application/zip")
        response.headers["Content-Disposition"] = 'attachment; filename="bhoomi-project.zip"'
        response.headers["Cache-Control"] = "no-store"
        return response

    app.add_url_rule("/bhoomi-project.zip", "serve_project_zip", serve_project_zip, methods=["GET"])
    app.add_url_rule("/download", "serve_project_zip_alias", serve_project_zip, methods=["GET"])

    @app.get("/verify-email")
    def verify_email_page():
        token = request.args.get("token", "")
        frontend = settings.frontend_url.rstrip("/")
        if not token or len(token) > 512:
            return redirect(f"{frontend}/?go=login&verified=0", code=302)
        ok, _message = verify_email_with_token(token)
        return redirect(f"{frontend}/?go=login&verified={'1' if ok else '0'}", code=302)

    @app.get("/reset-password")
    def reset_password_route():
        token = request.args.get("token", "")
        if not token or len(token) > 512:
            return redirect(f"{settings.frontend_url.rstrip('/')}/?go=login", code=302)
        response = _html(reset_password_page(html.escape(token, quote=True)).encode("utf-8"))
        response.headers["Cache-Control"] = "no-store"
        return response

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
                assert_no_mongo_operators(item)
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
        except (PyMongoError, db.DatabaseUnavailable):
            message = "Service unavailable. Try again later."
            return api_error(message, status=503, ok=False, error=message)
        return api_ok({"logged": count}, message="Events logged.", ok=True)

    # -------------------------------------------------- startup bootstrap
    if not settings.testing:
        ensure_admin_account(app)
    if settings.flask_env == "development" and not settings.testing:
        if settings.secret_key and settings.jwt_secret_key:
            app.logger.info("Bhoomi %s started in development mode.", APP_VERSION)
        if not email_service.email_configured(settings):
            app.logger.warning(
                "Resend is not configured. Verification and reset emails will not be delivered."
            )

    return app


# ----------------------------------------------------------------------- CLI
def main(argv: Optional[List[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        if argv and argv[0] == "create-admin":
            if len(argv) < 3:
                print("Usage: python server.py create-admin <email> <password>")
                return 2
            settings = load_settings()
            app = create_app({"testing": False, "enable_scheduler": False, "admin_email": ""})
            with app.app_context():
                ensure_admin_account(app, email=argv[1], password=argv[2])
            print("Admin account is ready.")
            return 0
    except ConfigError as exc:
        print(f"Configuration error: {exc}")
        return 2

    try:
        settings = load_settings()
        app = create_app()
    except ConfigError as exc:
        print(f"Configuration error: {exc}")
        return 2

    from notifications import start_scheduler

    scheduler = start_scheduler(app)
    print(f"Bhoomi backend running at http://{settings.host}:{settings.port}")
    print(f"Environment: {settings.flask_env} | Database: {settings.mongodb_database}")
    print(
        "Email: configured" if email_service.email_configured(settings) else "Email: not configured (Resend)"
    )
    print(f"Alert scheduler: {'started' if scheduler else 'disabled'}")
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
