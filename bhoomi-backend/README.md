# Bhoomi Backend (Flask + MongoDB)

Secure Python/Flask backend for the Bhoomi agricultural web application.
The existing frontend (`frontend/bhoomi-single.html` + base64 pages, CSS, animations and
Open-Meteo calls) is preserved unchanged. This backend replaces the old
standard-library HTTP server and SQLite database.

- Framework: Flask
- Database: MongoDB only (PyMongo)
- Auth: Flask-JWT-Extended + Argon2id
- Email: Resend API
- Weather: Open-Meteo (current, forecast, historical, seasonal, district map)
- Validation: Pydantic, email-validator, phonenumbers
- Rate limiting: Flask-Limiter, CORS: Flask-CORS

See [API_DOCUMENTATION.md](API_DOCUMENTATION.md) and
[DATABASE_DOCUMENTATION.md](DATABASE_DOCUMENTATION.md).

## 1. Project layout

```
bhoomi-backend/
├── server.py            Flask app factory, middleware, pages, health, /log
├── config.py            Environment loading + startup validation
├── extensions.py        Limiter, JWT, CORS, response helpers
├── db.py                All MongoDB access (users, sessions, logs, records...)
├── models.py            Collection names, Pydantic schemas, document builders
├── auth.py              Register/login/logout, email verification, reset, profile
├── security.py          Argon2id, tokens, OTP hashing, CSRF/origin checks
├── validators.py        Email/phone/password/coordinates/ObjectId/file validation
├── email_service.py     Resend integration (verification, reset, alert emails) + HTML templates
├── agricultural.py      Field records + planner tasks
├── weather.py           Open-Meteo proxy, caching, alert risk analysis
├── notifications.py     Email alert subscriptions (up to 3 emails), history, scheduler
├── reports.py           Report generation (PDF) + secure download
├── admin.py             Admin login, user management, monitoring
├── templates/emails/    verify_email.html, reset_password.html, account_notification.html, weather_alert.html
├── uploads/             Avatars and generated report PDFs (runtime)
├── logs/                Rotating log file + dev email outbox (runtime)
├── tests/               pytest suite (62 tests)
├── requirements.txt
├── .env.example
└── .gitignore
```

The frontend files are in the `frontend/` folder at the project root (`bhoomi-single.html`, `ArchivoBlack-OFL.txt`).
By default the backend reads the frontend from `../frontend` (`FRONTEND_DIR` can change it).

## 2. Prerequisites

- Python 3.12 or newer
- MongoDB 6/7 (local server, MongoDB Compass to inspect it, or MongoDB Atlas)
- A Resend account and API key (for verification / reset emails and weather alert emails)

## 3. Install

```bash
cd bhoomi-backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
```

## 4. Configure

```bash
cp .env.example .env
```

Edit `.env`. Important values:

| Variable | Purpose |
|---|---|
| `SECRET_KEY`, `JWT_SECRET_KEY` | Long random strings (32+ chars). Required in production. |
| `MONGODB_URI`, `MONGODB_DATABASE` | `mongodb://localhost:27017/` and `bhoomi_db` locally, or an Atlas URI. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Resend API key and verified sender address. |
| `FRONTEND_URL`, `CORS_ORIGINS` | Public URL of the app (`http://localhost:8787` locally). |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional admin bootstrap (password 12+ chars). |
| `ALERT_EVERY_HOURS` | Alert cycle interval (default 3 hours). |
| `ENABLE_SCHEDULER` | Turn the background alert thread on/off. |

Generate secrets:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

The configuration is validated at startup. Invalid values stop the server with a clear message.

**MongoDB with Compass:** connect Compass to `mongodb://localhost:27017/` and open
`bhoomi_db`. Collections and indexes are created automatically on first start.

**MongoDB Atlas:** use a URI like
`mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/`. Restrict access by IP
and use a dedicated database user with read/write on `bhoomi_db` only.

## 5. Run locally

From `bhoomi-backend/`:

```bash
python server.py
```

Or from the project root (compatibility launcher for the old command):

```bash
python bhoomi_server.py
```

Open http://localhost:8787 in Chrome. The landing page plays first, then goes
to the credential page. That page has two separate tabs:

- **Sign in**: email and password for an existing verified account.
- **Sign up**: name, village/town, email, phone, password, and an **Email
  verification code** bar. Click **Create account** (or **Send code**) to
  create the unverified account and email a 6-digit code. Enter the code in the
  bar and click **Verify email & continue** to verify and sign in. **Resend
  code** sends a new code after the 60-second cooldown.

`/login.html` opens the Sign in tab. `/signup.html` opens the Sign up tab directly.
The app part is served only to signed-in users, and every protected API checks
the session on the server.

### Email verification without a Resend key

Until `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are set, emails are **not**
delivered. The API truthfully reports `verification_email_sent: false`.
In non-production environments the message (including the 6-digit code and the
verification link) is written to `logs/email_outbox.log` so you can test
locally. Never use the outbox in production. You can also verify a user
manually in Compass by setting `is_email_verified: true` and
`email_verified_at`.

**Resend sender address:** without a verified domain, Resend only allows the
shared sender `onboarding@resend.dev` and only delivers to the Resend account
owner's own email address. To send codes to real users, add and verify a domain
at resend.com/domains, then set `RESEND_FROM_EMAIL` to an address on that domain
(for example `Bhoomi <no-reply@yourdomain.com>`) and restart the server.

### Create an administrator

Either set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ chars) before the first start,
or run:

```bash
python server.py create-admin admin@example.com "A-long-admin-password-123"
```

Then call `POST /api/admin/login` with the email and password. Admin APIs take
the returned access token in the `Authorization: Bearer <token>` header. Admin
tokens are never read from URL query parameters.

## 6. Frontend integration

| Frontend call | Backend endpoint | Notes |
|---|---|---|
| Sign in tab | `POST /api/auth/login` | Sends `{email, password}`. HttpOnly cookies `bhoomi_access` + `bhoomi_refresh` (and `bhoomi_csrf`) are set. Response keeps `ok` / `error` fields for the page. An unverified account is moved to the Sign up tab's code step. The API still accepts the old combined form payload for compatibility. |
| Sign up tab | `POST /api/auth/register`, `POST /api/auth/verify-email-code`, `POST /api/auth/resend-verification` | Creates an unverified account, emails a 6-digit code and link, verifies the code from the code bar, then signs in. |
| App session check | `GET /api/auth/me` | Returns `{ok, user:{name, email, place, phone, ...}}`. |
| Sign-out | `POST /api/auth/logout` | Revokes the session, records logout time, clears cookies. |
| Email alerts / Notifications tabs | `POST /api/alerts/subscribe`, `PUT /api/notifications/preferences`, `GET /api/notifications` | Requires sign-in. Saves up to 3 email addresses for weather alerts and shows notification history. Alerts are emailed through Resend. |
| Search / select logging | `POST /log` | Accepts the existing `text/plain` JSON batch; stores validated events in `search_logs`. |
| District heat map, village weather, 25-year history, seasonal outlook | Open-Meteo directly from the browser | Preserved unchanged. The same data is also available through `/api/weather/*` with validation and caching. |

CSP allows the browser to reach only `open-meteo.com` hosts. No frontend HTML,
CSS or JavaScript was redesigned.

## 7. Tests

```bash
cd bhoomi-backend
python -m pytest
```

- Uses a **separate** MongoDB database: `bhoomi_db_test` (dropped after the run).
- Uses temporary upload/log folders.
- Email is captured in memory. No real messages are sent.
- Covers registration, duplicates, email validation, Argon2id, login, lockout,
  verification tokens (expiry, reuse), password reset (expiry, reuse), logout,
  session revocation, refresh-token rotation/reuse, authorization, IDOR,
  NoSQL injection, CSRF, rate limiting, email alert subscribe/cycle, weather failures,
  agricultural validation, reports (PDF + path traversal), file-upload security,
  database indexes and scheduler lease.

If MongoDB is not reachable, the suite skips with a clear message.

## 8. Production deployment

```bash
export FLASK_ENV=production
export COOKIE_SECURE=true
export SECRET_KEY=...           # 32+ chars
export JWT_SECRET_KEY=...       # 32+ chars, different from SECRET_KEY
export MONGODB_URI=mongodb://127.0.0.1:27017/
gunicorn "server:create_app()" -w 2 -k gthread --threads 4 -b 127.0.0.1:8787
```

- Put Nginx or another TLS proxy in front and serve only HTTPS. Forward
  `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`.
- Keep `FLASK_ENV=production`. Flask debug mode is never enabled by this code.
- Use a shared rate-limit store (for example `RATE_LIMIT_STORAGE_URI=redis://...`)
  when running more than one worker; memory storage is per worker.
- The alert scheduler uses a MongoDB lease (`scheduler_locks`), so only one worker
  sends alerts at a time. The lease expires automatically if a worker dies.
- MongoDB should not be exposed publicly. Use authentication, bind to localhost
  or a private network, and restrict Atlas access by IP.
- Logs: `logs/bhoomi.log` rotates at 5 MB (5 files). Database log collections use
  TTL indexes controlled by `LOG_RETENTION_DAYS` (default 180 days).
- Passwords and tokens are never logged.

## 9. Honest limitations / notes

- **Resend email**: the integration is real but delivery is only confirmed when
  `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` are set and Resend accepts
  the message. Delivery has not been tested against a live Resend account here.
- **Weather alert emails**: sent through Resend to up to 3 email addresses per
  user. When Resend is not configured or the send fails, the API and the
  Notifications tab report the failure and no email is claimed as sent.
- **PDF reports**: generated with a built-in minimal PDF writer (Helvetica,
  Latin-1). Non-Latin text (for example Telugu) is replaced with `?` in the PDF.
- **Soil/crop recommendations**: no ML model is configured. The backend does not
  invent analysis; `analysis` is `null`/`available: false`.
- **Open-Meteo**: free tier is for non-commercial use; the frontend still calls it
  directly from the browser to preserve existing behaviour.
