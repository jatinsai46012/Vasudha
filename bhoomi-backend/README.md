# VASUDHA Backend (Flask)

Secure Python/Flask backend for the VASUDHA agricultural web application.
The frontend is plain HTML/CSS/JS in `../frontend/` (`landing.html`, `login.html`,
`signup.html`, `bhoomi.html` + `assets/css`, `assets/js`, `assets/fonts`,
`assets/media`). There is no Base64 embedding and no Node build. This backend
replaces the old standard-library HTTP server and SQLite database.

- Framework: Flask
- Data: MongoDB when `MONGODB_URI` is set (for example MongoDB Atlas); otherwise plain JSON files in `data/` (`store.py`)
- Auth: Flask-JWT-Extended + Argon2id
- Email: SMTP, Gmail by default (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`; sender **TeamVasudha <jatinsai46012@gmail.com>**) for OTP verification codes and weather alerts only
- Weather: Open-Meteo (current, forecast, historical, seasonal, district map)
- Validation: Pydantic, email-validator, phonenumbers
- Rate limiting: Flask-Limiter (honors `RATE_LIMIT_STORAGE_URI`), CORS: Flask-CORS

See [API_DOCUMENTATION.md](API_DOCUMENTATION.md) and
[DATA_STORAGE.md](DATA_STORAGE.md).

## 1. Project layout

```
bhoomi-backend/
├── server.py            Flask app factory, middleware, pages, assets, health, /log
├── scheduler.py         Standalone alert scheduler (--once / loop / --interval-minutes)
├── config.py            Environment loading + startup validation
├── extensions.py        Limiter, JWT, CORS, ProxyFix, response helpers
├── db.py                Everything that is saved and looked up (users, sessions, records...)
├── store.py             The JSON files behind db.py: reading, writing, locking
├── models.py            Collection names, Pydantic schemas, document builders
├── auth.py              Register/login/logout, email verification, reset, profile
├── security.py          Argon2id, tokens, OTP hashing, CSRF/origin checks
├── email_tokens.py      Signed alert unsubscribe tokens
├── validators.py        Email/phone/password/coordinates/ObjectId/file validation
├── email_service.py     SMTP integration (OTP verification, reset code, alerts) + errors
├── agricultural.py      Field records + planner tasks
├── weather.py           Open-Meteo proxy, caching, alert risk analysis
├── notifications.py     Alert subscriptions (up to 3 emails), history, alert cycle
├── reports.py           Report generation (PDF) + secure download
├── admin.py             Admin login, user management, monitoring
├── templates/emails/    otp_verification.html, weather_alert.html
├── uploads/             Avatars and generated report PDFs (runtime)
├── logs/                Rotating log file + dev email outbox (runtime)
├── tests/               pytest suite (tests)
├── requirements.txt
├── .env.example
└── .gitignore
```

The frontend lives in `../frontend/`. By default the backend reads it from there
(`FRONTEND_DIR` can change it) and serves the HTML pages and `/assets/<path>`.

## 2. Prerequisites

- Python 3.12 or newer
- A Gmail account for SMTP (`jatinsai46012@gmail.com`) with 2-Step Verification on and a 16-character App Password from https://myaccount.google.com/apppasswords. Set `SMTP_PASSWORD` in `.env`. The default sender is `TeamVasudha <jatinsai46012@gmail.com>`.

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
| `DATA_FOLDER` | Where the JSON data files are kept (default `data/`). |
| `MONGODB_URI`, `MONGODB_DATABASE` | MongoDB connection string and database name (default `mydb`). Leave `MONGODB_URI` empty to keep the JSON files in `DATA_FOLDER`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`, `EMAIL_TIMEOUT_SECONDS` | SMTP delivery. Defaults: `smtp.gmail.com`, port `587` (STARTTLS; port `465` uses SSL), user `jatinsai46012@gmail.com`, from `TeamVasudha <jatinsai46012@gmail.com>`. `SMTP_PASSWORD` (Google App Password) is required to send OTP verification codes and weather alert emails. |
| `GOOGLE_API_KEY`, `GEMINI_MODEL`, `AI_TIMEOUT_SECONDS` | Google AI Studio (Gemini) for soil report scanning and Kisan Bot chat. Default model `gemini-3.8-flash`, timeout 45 s. Leave `GOOGLE_API_KEY` empty to turn scanning off (Kisan Bot then uses basic rules). Free key: https://aistudio.google.com/apikey |
| `FRONTEND_URL`, `CORS_ORIGINS` | Public URL of the app (`http://localhost:8787` locally, your https URL in production). |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional admin bootstrap (password 12+ chars). |
| `ALERT_EVERY_HOURS` | Alert cycle interval used by `scheduler.py` (default 3 hours). |
| `RATE_LIMIT_STORAGE_URI` | Limiter backend. `memory://` locally; e.g. `redis://localhost:6379` when using multiple workers. |
| `TRUST_PROXY_HEADERS` | Set `true` only behind a trusted reverse proxy so `X-Forwarded-For/Proto` set the client IP and scheme. |

`ENABLE_SCHEDULER` is gone: alerts are never started inside the web server process.

Generate secrets:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

The configuration is validated at startup. Invalid values stop the server with a clear message.

**Saved data:** the `data/` folder is created on first start. Each file can be
opened in any text editor; stop the server before changing one by hand.

## 5. Run locally

From `bhoomi-backend/`:

```bash
python server.py
```

Or from the project root (compatibility launcher, or `run.bat` on Windows):

```bash
python bhoomi_server.py
```

Open http://localhost:8787. The landing page goes to the credential page, which
has two tabs:

- **Sign in**: email and password for an existing verified account.
- **Sign up**: name, village/town, email, phone, password, then an **Email
  verification code** bar. **Create account** creates the unverified account
  and emails a 6-digit code + verification link. Enter the code and click
  **Verify email & continue**. **Resend code** sends a new code after the
  cooldown. The registration API always returns the same generic `201`, so it
  never reveals whether an email or phone already exists; existing owners get a
  notice email instead.

`/login.html` opens the Sign in tab. `/signup.html` opens the Sign up tab directly.
`/bhoomi.html` redirects to `/login.html` unless a valid session cookie is present.

### Automatic weather alerts (separate process)

```bash
python scheduler.py                 # loop forever every ALERT_EVERY_HOURS
python scheduler.py --once          # one cycle then exit (cron / systemd timer)
python scheduler.py --interval-minutes 30
```

- Uses a saved lease (`scheduler_locks`) so only one process sends a cycle at a time.
- Checks active subscriptions with coordinates, fetches Open-Meteo forecasts and emails
  every saved address (up to 3 per user).
- Sends at most one normal alert per user per UTC day, but a **severe** alert is still
  delivered later the same day even if a normal alert already went out.
- Logs every attempt in `notification_logs`; the Notifications panel shows history.
- Every alert email has an unsubscribe link (`GET /api/alerts/unsubscribe?token=...`)
  and a `List-Unsubscribe` header. Alert addresses are used directly; no separate
  confirmation email is sent.

### Email verification and SMTP setup

Email delivery uses SMTP (Gmail) for exactly two purposes: 6-digit OTP verification
codes (new account verification and password reset) and weather alert messages.

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=jatinsai46012@gmail.com
SMTP_PASSWORD=
SMTP_FROM_EMAIL=jatinsai46012@gmail.com
SMTP_FROM_NAME=TeamVasudha
EMAIL_TIMEOUT_SECONDS=15
```

1. Turn on 2-Step Verification for `jatinsai46012@gmail.com`.
2. Create a 16-character App Password at https://myaccount.google.com/apppasswords
   and put it in `bhoomi-backend/.env` as `SMTP_PASSWORD`. Gmail rejects the
   normal account password for SMTP.
3. Emails are sent from `TeamVasudha <jatinsai46012@gmail.com>`. Port `587` uses
   STARTTLS; port `465` uses SSL.

Until `SMTP_PASSWORD` is set, `POST /api/auth/register` still returns the same
generic `201` response, but the account activity log records
`verification_email_sent: false`. In non-production environments the message
(including the 6-digit OTP code) is written to `logs/email_outbox.log` so you
can test locally. Never use the outbox in production. In development a code that
could not be emailed is also printed in the server window.

**Alert unsubscribe links** (`/api/alerts/unsubscribe`) use `FRONTEND_URL` to
build the URL the recipient's browser is sent to after the token is checked.
Set it to your public https origin in production.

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
| Sign in tab | `POST /api/auth/login` | `{email, password}`. HttpOnly cookies `bhoomi_access` + `bhoomi_refresh` (and `bhoomi_csrf`) are set. Unverified accounts move to the Sign up tab's code step. |
| Sign up tab | `POST /api/auth/register`, `POST /api/auth/verify-email-code`, `POST /api/auth/resend-verification` | Generic `201` (no account enumeration); 6-digit OTP email; verifies then signs in. |
| App session / sign-out | `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/refresh` | App retries once after a silent refresh on 401 and sends `X-CSRF-Token` from the `bhoomi_csrf` cookie. |
| Field records | `POST/GET/PUT/DELETE /api/agriculture/records` | Results section "Save field record" saves the current reading; saved records can be updated with the latest reading or deleted. |
| PDF reports | `POST /api/reports/generate`, `GET /api/reports`, `GET /api/reports/<id>/download` | Account overview, field summary and soil & weather PDFs; download uses the session cookie. |
| Kisan Bot: soil scan + chat | `POST /api/soil/scans`, `PUT /api/soil/scans/<id>`, `POST /api/soil/scans/<id>/apply`, `GET /api/soil/scans`, `GET /api/soil/scans/<id>/image`, `DELETE /api/soil/scans/<id>`, `GET /api/kisan/chat/history`, `POST /api/kisan/chat` | Kisan Bot page: upload a soil report photo (Groq reads the values), or add a soil photo when there is no report (visual estimate only), save the values to a field record, and chat with Kisan Bot. |
| Planner tasks | `POST/GET/PUT/DELETE /api/planner/tasks` | "Save this weather plan as a task" from the weather planner; mark done, reopen, cancel, delete. |
| Email alerts / Notifications | `POST /api/alerts/subscribe`, `PUT /api/notifications/preferences`, `GET /api/notifications`, `GET /api/notifications/preferences` | Up to 3 emails; alerts are emailed to every saved address. |
| Alert email links | `GET /api/alerts/unsubscribe?token=` | Public signed-token link; redirects to `/bhoomi.html?alerts=unsubscribed\|invalid` (or `/login.html?alerts=...` when signed out). |
| Search / select logging | `POST /log` | Accepts the existing `text/plain` JSON batch; stores validated events in `search_logs`. |
| District heat map, village weather, 25-year history, seasonal outlook | Open-Meteo directly from the browser | Preserved unchanged. Also available through `/api/weather/*` with validation and caching. |

CSP allows the browser to reach only `open-meteo.com` hosts.

## 7. Tests

```bash
cd bhoomi-backend
python -m pytest
```

- Uses temporary data, upload and log folders, never your own `data/`.
- Email is captured in memory. No real messages are sent; `.env` is not used.
- Tests cover registration privacy, duplicates, email validation, Argon2id, login, lockout, OTP verification codes (expiry, attempts, resend), password reset codes, SMTP message/login/SSL/error handling, logout, session revocation, refresh-token rotation, authorization, IDOR, operator injection, CSRF, rate limiting, alert subscribe/unsubscribe, severe-alert scheduling, weather failures, agricultural validation, planner tasks, reports (PDF + traversal), upload security, page routes (removed zip/download routes), ProxyFix, the file store and scheduler lease.

## 8. Production deployment

```bash
export FLASK_ENV=production
export COOKIE_SECURE=true
export TRUST_PROXY_HEADERS=true       # only behind your own reverse proxy
export SECRET_KEY=...                 # 32+ chars
export JWT_SECRET_KEY=...             # 32+ chars, different from SECRET_KEY
export DATA_FOLDER=/srv/bhoomi/data
export RATE_LIMIT_STORAGE_URI=redis://127.0.0.1:6379
export FRONTEND_URL=https://your-domain.example
export CORS_ORIGINS=https://your-domain.example
gunicorn "server:create_app()" -w 1 -k gthread --threads 4 -b 127.0.0.1:8787
```

Run the alert scheduler in its own process, separately from Gunicorn:

```bash
# Option A: long-running process (e.g. systemd service / supervisor)
python scheduler.py --interval-minutes 180

# Option B: one-shot from cron every 15 minutes (lease prevents overlap)
*/15 * * * * cd /srv/bhoomi/bhoomi-backend && python scheduler.py --once
```

- Put Nginx or another TLS proxy in front and serve only HTTPS. Forward
  `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`. Set `TRUST_PROXY_HEADERS=true`
  only when the proxy is trusted and overwrites those headers; on Windows or
  shared hosts without a proxy leave it `false`.
- Keep `FLASK_ENV=production`. Flask debug mode is never enabled by this code.
- `RATE_LIMIT_STORAGE_URI` is honored by Flask-Limiter. With more than one
  worker use a shared backend (`redis://...`); `memory://`
  keeps separate counters per worker. `run.bat` / local dev use `memory://`.
- The standalone scheduler uses a saved lease (`scheduler_locks`), so only one
  process sends alerts at a time. The lease expires automatically if a process dies.
- The JSON files suit one computer and a small number of users. For a busy public
  site, put a database server behind `store.py` first.
- Keep `data/` private and back it up. It holds password hashes and phone numbers.
- Logs: `logs/bhoomi.log` rotates at 5 MB (5 files). The log files in
  `data/` drop entries older than `LOG_RETENTION_DAYS` (default 180) and keep the newest 5,000.
- Passwords and tokens are never logged.
- Static hosts alone (Cloudflare Pages, Netlify, GitHub Pages) cannot run Flask:
  there is no `/api/*`, no auth gate on `/bhoomi.html`, and no email link handling.

## 9. Honest limitations / notes

- **SMTP email**: delivery is only real when `SMTP_PASSWORD` (Google App Password)
  is set and Gmail accepts the message. Sender is
  `TeamVasudha <jatinsai46012@gmail.com>`. The integration reports failures
  clearly; test to your own address first.
- **Weather alert emails**: sent through SMTP to every saved email address
  (up to 3 per user). When SMTP is not configured or the send fails, the API
  and Notifications tab report the failure and no email is claimed as sent.
- **PDF reports**: generated with a built-in minimal PDF writer (Helvetica,
  Latin-1). Non-Latin text (for example Telugu) is replaced with `?` in the PDF.
- **Soil/crop recommendations**: no ML model is configured. The backend does not
  invent analysis; `analysis` is `null`/`available: false`.
- **Open-Meteo**: free tier is for non-commercial use; the frontend still calls it
  directly from the browser to preserve existing behaviour.
