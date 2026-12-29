# Bhoomi — Fixes Report (2026-12-23)

All problems from the audit/critique are fixed in the working tree. The test suite is
green (77 passed, 0 failed), the repo is ~12.5 MB (under the 100 MB target), and the
changes are left **uncommitted** for you to review and commit.

## SMTP email delivery (replaces Resend)

Email delivery now uses SMTP instead of Resend. The defaults are Gmail with sender
**TeamBhoomi <jatinsai46012@gmail.com>**:

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=jatinsai46012@gmail.com
SMTP_PASSWORD=          # paste a 16-character Google App Password here
SMTP_FROM_EMAIL=jatinsai46012@gmail.com
SMTP_FROM_NAME=TeamBhoomi
SUPPORT_EMAIL=jatinsai46012@gmail.com
```

**One action is required from you:** Gmail rejects normal account passwords for SMTP.
Enable 2-Step Verification on `jatinsai46012@gmail.com`, create a 16-character App
Password at https://myaccount.google.com/apppasswords, and paste it into
`SMTP_PASSWORD` in `bhoomi-backend/.env` (then restart the server / `run.bat`).
`bhoomi-backend/.env` is already updated with the SMTP settings; `SMTP_PASSWORD` is
intentionally blank so no fake secret is stored. Until you add it, sign-up still
returns the same generic response, no email is sent, and in development the email
(with the 6-digit OTP and verification link) is written to
`bhoomi-backend/logs/email_outbox.log`. `run.bat` prints a warning when
`SMTP_PASSWORD` is empty.

`email_service.py` now uses Python's `smtplib` (STARTTLS on 587, SSL on 465) and
returns clear diagnostics for authentication failures, rejected senders/recipients
and connection errors. The `resend` package and Resend settings were removed.

---

## 1. Priority fixes

### 1.1 Removed unauthenticated source download
- Deleted the public `/download` and `/bhoomi-project.zip` routes and the
  `bhoomi-project.zip` archive itself.
- Removed the old `frontend/bhoomi-single.html` (single-file Base64 shell) and the
  "Download zip" link in the login page.
- `frontend/ArchivoBlack-OFL.txt` removed from `frontend/`; the license copy stays in
  `frontend/assets/fonts/ArchivoBlack-OFL.txt` next to the font.
- Regression tests assert `/download`, `/download.html`, `/bhoomi-project.zip` and
  `/bhoomi-single.html` return `404`.

### 1.2 375 px mobile overlap of `#mo` and the top bar / language pill
- At `≤620px`, `#mo` now sits at `top:calc(66px + env(safe-area-inset-top,0px))`,
  clear of `#bhLangPill`, the nav toggle and the top nav.

### 1.3 Alert emails only to verified addresses (with verification + unsubscribe)
- New `bhoomi-backend/email_tokens.py`: signed tokens (`SECRET_KEY`, separate salts)
  for alert-email verification and one-click unsubscribe.
- `alert_subscriptions` stores `verified_emails`; every new address is pending until
  its confirmation link is opened. Only verified addresses are ever emailed.
- New endpoints:
  - `POST /api/alerts/resend-verification` (limit 5/hr) — resend one or all pending.
  - `GET /api/alerts/verify-email?token=...` — public link, marks that address verified.
  - `GET /api/alerts/unsubscribe?token=...` — public one-click link; removes the
    address and deactivates the subscription when none remain.
- Every alert email carries a `List-Unsubscribe` header and a footer unsubscribe link
  (new template `alert_verify_email.html`, updated `weather_alert.html`).
- Subscription/preferences APIs expose `verified_emails`, `pending_emails` and
  `email_statuses`.
- Alert / Notifications modals now show per-address status (Verified / Pending
  verification), a "Resend link" button per pending address and a "Resend verification
  email" button, with clear success messages. `GET /api/notifications` now uses the
  authenticated CSRF/refresh helper.
- `?alerts=verified|unsubscribed|invalid` shows a dismissible banner in `bhoomi.html`
  and strips the query string. If the visitor is signed out, `/bhoomi.html` redirects
  to `/login.html?alerts=...` and the login page shows the message instead of dropping
  it.

### 1.4 Alert scheduler runs as its own process (no thread inside `server.py`)
- New standalone `bhoomi-backend/scheduler.py`:
  - `python scheduler.py` — loop every `ALERT_EVERY_HOURS` (default 3h)
  - `python scheduler.py --once` — one cycle (cron / systemd timer / Task Scheduler)
  - `python scheduler.py --interval-minutes N`
- Removed the in-process background thread and `ENABLE_SCHEDULER`; `server.py` never
  starts the alert cycle under Gunicorn or dev.
- A MongoDB lease (`scheduler_locks`) keeps only one scheduler sending a cycle.
- **Severe alerts are no longer skipped after a normal alert on the same UTC day:**
  subscription docs track `last_alert_at` and `last_severe_alert_at`; a non-severe
  alert sends at most once per UTC day, while a severe alert is allowed later the same
  UTC day after a non-severe alert. Timestamps are only updated when a send succeeds.

### 1.5 Rate limits honour `RATE_LIMIT_STORAGE_URI`; proxy headers supported
- `Flask-Limiter` is created with `key_func=get_remote_address` and no hardcoded
  storage; `RATELIMIT_STORAGE_URI` is populated from `RATE_LIMIT_STORAGE_URI`
  (`memory://` locally, e.g. `redis://...` across workers).
- `TRUST_PROXY_HEADERS=true` enables `ProxyFix(app.wsgi_app, x_for=1, x_proto=1,
  x_host=1, x_port=1)` so rate limits/lockouts see the real client IP and scheme
  behind Nginx/Render/etc. Default `false`.

---

## 2. Account privacy (no sign-up enumeration)

- `POST /api/auth/register` now **always** returns the same generic
  `201 {"pending": true}`. If the email or phone already exists, no account is changed
  and the existing owner receives an `account_exists` / `account_blocked` notice email
  (new templates) instead.
- Legacy signup-form payloads sent to `POST /api/auth/login` no longer enumerate
  either: existing email (verified, wrong password, locked, suspended) gets the same
  generic `403 requires_verification` response plus a notice email where appropriate;
  duplicate phone gets the same generic response plus a notice. Plain
  `{email, password}` login still returns normal generic `401`/`403`/`429`.

## 3. Frontend split (no Base64 single-file shell)

- The 6.6 MB `frontend/bhoomi-single.html` was split into real files:
  `frontend/landing.html` (43 KB), `login.html` (21 KB), `signup.html` (21 KB),
  `bhoomi.html` (~194 KB), plus `frontend/assets/{css,js,fonts,media}/`.
- Removed the stale browser-saved meta CSP from `bhoomi.html` that blocked external
  JS/CSS/fonts/video; the correct CSP is sent as a response header by Flask.
- Flask routes now serve the split pages:
  - `/`, `/landing.html` → `landing.html`
  - `/login`, `/login.html`, `/credential` → `login.html`
  - `/signup`, `/signup.html` → `signup.html` (real file with
    `window.__BH_AUTH_MODE__ = 'signup'`)
  - `/bhoomi.html` → `bhoomi.html` (auth-gated; anonymous → `/login.html`)
  - `/assets/<path>` → `frontend/assets/` (404 on traversal)
- Login page handles `?verified=1|0` and `?alerts=verified|unsubscribed|invalid`.

## 4. Dashboard wired to backend features that previously had no UI

All new UI uses `bhFetch` (CSRF header + refresh retry) and `textContent` for
DOM safety; `node --check` passes for all JS.

- **Field records** (Results + Field section): after the field reading you can
  **Save field record** (`POST /api/agriculture/records`). Saved records are listed
  with village, district, soil, crop, season, water source and timestamp; each can be
  updated with the latest reading (`PUT`), turned into a field report, or deleted.
  The save/update buttons stay disabled until a reading exists.
- **PDF reports** (Results): **Account overview PDF**, **Field summary PDF** and
  **Soil & weather PDF** (`POST /api/reports/generate`), with a saved-record selector
  fed by your records. Report history lists **Download PDF** links to
  `/api/reports/<id>/download` (cookie-authenticated).
- **Planner tasks** (Weather Planner): after a weather calculation,
  **Save this weather plan as a task** creates a task from the crop, sowing date and
  place (`POST /api/planner/tasks`). Saved tasks list date, crop and notes, with
  **Mark done**, **Reopen**, **Cancel** (`PUT` status) and **Delete**.
- **Alerts / Notifications**: verified/pending status per address, per-address resend,
  resend-all, and history. Preferences save reports verification emails sent.
- `app.js` emits `bh:analysis` from results rendering and `bh:planner-result` from the
  weather planner; `features.js` consumes them and handles all the above.

## 5. Repo hygiene, deployment files and size

- `.gitignore` now excludes `node_modules/`, `_work/`, backup folders, zip files,
  `*.bak` and stray Node manifests; `.env` was already ignored and remains untracked.
- Deleted root `node_modules` (~202 MB), `bhoomi-backend/node_modules` (~204 MB),
  `backup_before_fixes_2026-12-23/` (12.6 MB), `_work/` (9.6 MB, empty folder husk
  remains locked by an external process and can be removed anytime), plus
  `frontend/bhoomi-single.html` and the duplicate license file.
- Repo size after cleanup: **~12.4 MB total** (including `.git` 7 MB; frontend 3.8 MB,
  backend 1.6 MB). Well under 100 MB. No `.env`, keys, logs, uploads or zips tracked.
- `run.bat` rewritten (CRLF, plain ASCII status labels): no Mailtrap mention; checks
  Python ≥3.12, project files, creates `.env` from the example, installs packages,
  **pings MongoDB** and fails with a clear message if unreachable, prints the URLs,
  and reminds you to run `python scheduler.py` separately. Starts `python server.py`.
- `_redirects` fixed: removed the broken `/* /index.html 200` catch-all (the app is not
  a static SPA) and documented that Cloudflare Pages/Netlify cannot run Flask.
- `_headers` fixed: valid CSP matching `server.py` (old one had an unterminated
  `'self`), removed the misleading `/api/*` CORS block, applies to static previews only.
- `.env.example` and `bhoomi-backend/.env.example` (identical): added
  `RATE_LIMIT_STORAGE_URI` and `TRUST_PROXY_HEADERS`, removed `ENABLE_SCHEDULER`,
  documented `ALERT_EVERY_HOURS` for standalone `scheduler.py`, and switched email
  settings from Resend to SMTP/Gmail (`SMTP_*`, `SUPPORT_EMAIL=jatinsai46012@gmail.com`).
- Docs updated: root `README.md`, `bhoomi-backend/README.md`,
  `bhoomi-backend/API_DOCUMENTATION.md`, `bhoomi-backend/DATABASE_DOCUMENTATION.md`.

## 6. Verification

- `python -m pytest -q` (from `bhoomi-backend/`): **77 passed, 0 failed**.
  Suite covers registration privacy, auth, verification tokens, lockout, CSRF,
  rate-limit storage config, ProxyFix, SMTP message/transport/auth errors, alert
  verification/unsubscribe/resend, severe alert scheduling, scheduler lease, records,
  planner tasks, reports/PDF download, removed download routes, split-page serving,
  CSP headers and MongoDB indexes.
- All touched Python files compile; `node --check` passes for `features.js`, `app.js`,
  `login.js` and the other frontend scripts; all HTML asset references resolve.
- `python scheduler.py --help` works; MongoDB ping command from `run.bat` verified.
- Changes remain **uncommitted** (`git status`).

---

## Deployment checklist

1. `bhoomi-backend/.env`: set `FLASK_ENV=production`, `COOKIE_SECURE=true`,
   32+ char `SECRET_KEY` and `JWT_SECRET_KEY`, `MONGODB_URI`, `FRONTEND_URL` and
   `CORS_ORIGINS` (your https origin), and `SMTP_PASSWORD` (16-character Gmail App
   Password for `jatinsai46012@gmail.com`; the `SMTP_*` sender defaults already target
   TeamBhoomi <jatinsai46012@gmail.com>). Behind a TLS proxy set
   `TRUST_PROXY_HEADERS=true` and a shared `RATE_LIMIT_STORAGE_URI` if running multiple
   workers.
2. Web process:
   `gunicorn "server:create_app()" -w 2 -k gthread --threads 4 -b 127.0.0.1:8787`
   behind Nginx (HTTPS only).
3. Alert process (separate):
   `python scheduler.py --interval-minutes 180` as a service, or
   `*/15 * * * * cd /path/bhoomi-backend && python scheduler.py --once` from cron.
4. Test: sign up (new email → code + link), sign in, save a field record, generate and
   download a PDF report, save a planner task, enable alerts and confirm the
   verification email, then `python scheduler.py --once` and check Notifications.

## Notes / possible next steps

- Commit the uncommitted changes once you're happy; `.env` is ignored and untracked.
  The old Resend key was removed from `.env`; if it was ever committed or shared
  earlier, revoke/rotate it in the Resend dashboard.
- PDF reports use the built-in minimal writer (Latin-1; Telugu becomes `?`) — a Unicode
  font/PDF library would be needed for Telugu PDFs.
- SMTP delivery logs whether the server accepted the message; there is no delivery
  webhook, so bounces/spam placement are not tracked automatically.
- Static-only hosting (Cloudflare Pages/Netlify/GitHub Pages) cannot run Flask; deploy
  the full app with Gunicorn.
