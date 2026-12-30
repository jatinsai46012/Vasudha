# VASUDHA API Documentation

Base URL: `http://localhost:8787` (or your deployment URL).

## Response format

Success:

```json
{
  "success": true,
  "message": "Operation completed successfully.",
  "data": {},
  "errors": null
}
```

Error:

```json
{
  "success": false,
  "message": "Request failed.",
  "data": null,
  "errors": {}
}
```

Legacy frontend compatibility fields are added where the existing UI needs
them: `ok` (boolean), `error` (message), and `user` for `/api/auth/me` and login.

Status codes: `200` OK, `201` created, `400` invalid request, `401` authentication
required, `403` forbidden, `404` not found, `409` conflict, `413` too large,
`415` unsupported media type, `422` validation failure, `429` rate limit/lockout,
`500` internal error, `503` service/database/weather unavailable.

## Authentication

- `POST /api/auth/login` (and `/api/auth/refresh`) set HttpOnly cookies
  `bhoomi_access` (15 min) and `bhoomi_refresh` (7 days), plus a readable
  `bhoomi_csrf` cookie. Cookies are `SameSite=Lax`; `Secure` is on when
  `COOKIE_SECURE=true` (required in production).
- API clients may send `Authorization: Bearer <access_token>` instead of cookies.
- **CSRF**: state-changing requests authenticated by cookies must send either
  `X-CSRF-Token: <bhoomi_csrf cookie value>` or a trusted `Origin`/`Referer`.
  Cross-site `Origin` headers are always rejected. Bearer-token requests are
  exempt because browsers do not attach them automatically.
- Refresh tokens rotate on every `POST /api/auth/refresh`. Reuse of an old
  refresh token revokes the whole token family (all sessions of the user).
- Unverified accounts cannot sign in or call protected endpoints.

## Auth endpoints

### POST /api/auth/register
Rate limit: 10/hour. Body (`application/json`, unknown fields rejected):

```json
{
  "full_name": "Ravi Kumar",
  "village": "Guntur",
  "district": "Guntur",
  "email": "ravi@example.com",
  "phone_number": "9876543210",
  "password": "StrongPass123!",
  "confirm_password": "StrongPass123!"
}
```

- Email is normalized, phone becomes E.164 (`+91...`), password needs 8+ chars
  with a letter and a number/symbol, not common, not containing name/email.
- Creates an unverified user, stores a hashed 6-digit OTP code (expires in 10 min,
  max 5 attempts), sends it by email through SMTP, and logs activity.
- **Always** returns the same generic `201` with `data: {pending: true}` — the API
  never reveals whether an email or phone is already registered. If the email or
  phone belongs to an existing account, no account is changed and no email is sent.

### POST /api/auth/login
Rate limit: 20/minute. Body: `{email, password}`.

- `200`: `data: {user, access_token, refresh_token, token_type, expires_in, refresh_expires_at}`; cookies set; `last_login_at`, login log and activity saved.
- `401`: generic "Invalid email or password." (same for unknown email and wrong password).
- `403`: unverified or inactive account. `429`: temporary lockout after 5 failed
  attempts (15 minutes).

Legacy signup payloads sent to `/api/auth/login` (containing any of `name`, `place`,
`phone`) never enumerate accounts either: a new email creates an unverified account
and sends a verification email; an existing email (verified, wrong password, locked
or suspended) returns the same generic `403` `requires_verification` response; a
duplicate phone returns the same generic `403`. No session is issued and no email
is sent to an existing account.

### POST /api/auth/logout
Revokes the current session, records `logout_time`, clears cookies. Works with
cookies, bearer token, or already-expired tokens. `200 {logged_out: true}`.

### POST /api/auth/logout-all  (auth)
Revokes all active sessions and clears cookies.

### POST /api/auth/refresh
Uses the refresh cookie or bearer refresh token. Rotates the refresh token and
issues a new access token. Reuse or mismatch returns `401` and revokes all sessions.

### GET /api/auth/me
Returns the signed-in user's safe profile or `401` (legacy `error: "not signed in"`).

### GET /api/auth/sessions  (auth)
Lists active sessions: `{id, created_at, expires_at, device_information, current}`.

### DELETE /api/auth/sessions/<id>  (auth)
Revokes one of your own sessions. `404` for other users' sessions.

### POST /api/auth/verify-email-code
Rate limit: 20/min. Body: `{email, code}` where `code` is the 6-digit code from
the verification email (used by the Sign up page). Codes are stored as keyed
HMAC-SHA256 hashes, expire after 10 minutes, allow 5 wrong attempts, and are
deleted on success. `200 {verified: true, email}`; `400` invalid/expired/missing
code; `429` too many wrong attempts; `422` malformed code. Unknown emails get the
same `400` message as a wrong code. No link-based verification is sent.

### POST /api/auth/resend-verification
Rate limit: 5/15 min. Body: `{email}`. Generic `200 {requested: true}` regardless
of whether the account exists. Sends a fresh 6-digit OTP code if the account is
unverified. 60-second cooldown per account.

### POST /api/auth/forgot-password
Rate limit: 5/hour. Body: `{email}`. Generic `200 {requested: true}`. Sends a
single-use 6-digit reset code (30 min, HMAC hash stored) if the account exists.

### POST /api/auth/reset-password
Body: `{email, code, new_password, confirm_password}`. Validates strength, checks
the 6-digit reset code (single use, max 5 attempts), updates the Argon2id hash,
revokes all sessions, and logs `password_reset`.

## User profile endpoints

### GET /api/user/profile  (auth)
Returns `data.user` (no password hash): id, full_name/name, username, email,
phone_number/phone, village, district/place, preferred_language, role,
verification flags, account status, timestamps.

### PUT /api/user/profile  (auth)
Allowed fields: `full_name`, `username`, `phone_number`, `village`, `district`,
`preferred_language` (`en`, `te`, `both`). Any other field (for example `role`,
`email`, `is_email_verified`, `account_status`) returns `422` (mass assignment
blocked). Changing the phone number resets `is_phone_verified`. Logs `profile_updated`.

### POST /api/user/change-password  (auth)
Body: `{current_password, new_password, confirm_password}`. Verifies the current
password, validates strength, updates hash, revokes all sessions, clears cookies.

### POST /api/user/avatar  (auth, multipart `avatar` or `file`)
PNG/JPEG/WEBP only, checked by extension, magic bytes and size (max 2 MB).
Stored under `uploads/avatars/` with a generated filename.
`GET /api/user/avatar` returns your own image.

## Agricultural endpoints (all require auth + verified email)

### POST /api/agriculture/records
```json
{
  "record_name": "North plot 2026",
  "field_name": "North Field",
  "soil_type": "Black Cotton (Regur)",
  "village": "Guntur",
  "district": "Guntur",
  "latitude": 16.31,
  "longitude": 80.44,
  "soil_data": {"ph": 7.4, "nitrogen": 280, "moisture": 38},
  "crop_information": {"crop_name": "Cotton", "season": "kharif", "sowing_date": "2026-06-15", "irrigation_source": "borewell", "fertilizer_use": "both"}
}
```
- Allowed `soil_data` keys with ranges: `ph` 0-14, `nitrogen` 0-1500,
  `phosphorus` 0-1000, `potassium` 0-1000, `organic_carbon` 0-30, `moisture`
  0-100, `ec` 0-50, `temperature` -10..70, `zinc` 0-200, `iron` 0-2000.
- Allowed `crop_information` keys: `crop_name`, `season`, `sowing_date`,
  `irrigation_source`, `previous_crop`, `fertilizer_use`, `variety`, `notes`.
- Coordinates must be supplied together. Unknown keys/operators are rejected.
- `analysis` is always `null` (no soil model configured; nothing fabricated).

### GET /api/agriculture/records?page=1&per_page=20
Own records only, paginated.

### GET /api/agriculture/records/<id>
`400` invalid ObjectId, `404` missing or not owned.

### PUT /api/agriculture/records/<id>
Partial update with the same validation. Logs `soil_data_submitted` when soil
data changes, otherwise `record_updated`.

### DELETE /api/agriculture/records/<id>
Deletes only your own record; logs `record_deleted`.

## Planner endpoints (auth)

- `POST /api/planner/tasks` — `{title, crop_name?, task_date: "YYYY-MM-DD", notes?, status?}` (`planned`, `done`, `cancelled`)
- `GET /api/planner/tasks?from_date=&to_date=`
- `PUT /api/planner/tasks/<id>` — partial update
- `DELETE /api/planner/tasks/<id>`

## Soil scan and Kisan Bot endpoints (auth)

Images are read by Groq when `GROQ_API_KEY` is set (chat/report model `GROQ_MODEL`,
default `openai/gpt-oss-120b`; image model `GROQ_VISION_MODEL`, default
`qwen/qwen3.8-27b`; `AI_TIMEOUT_SECONDS`, default 45). Create a key at
https://console.groq.com/keys. When `GROQ_API_KEY` is empty and `GOOGLE_API_KEY`
is set, Google AI Studio (Gemini, `GEMINI_MODEL`, default `gemini-3.5-flash`) is the
fallback. When both keys are empty, image scanning returns `503` and Kisan Bot chat answers
from built-in rules using saved soil data (`ai: false`, `mode: "basic"`). No soil value
is invented: readings come from the uploaded report or from the farmer's own edits.

### GET /api/soil/scans
Your soil scans (newest first, `limit` 1..50, default 20):
`{scans: [{id, kind: "report"|"soil", image_url, readings, soil_type, summary, details, confidence, model, record_id, created_at, updated_at}], ai_configured, model, soil_types, soil_units}`.

### POST /api/soil/scans  (multipart: `kind`=`report`|`soil`, `file`=image)
Rate limit: 20/hour. PNG/JPEG/WEBP, checked by extension, magic bytes and size
(max 5 MB). Stored under `uploads/soil_scans/<user_id>/<uuid>.<ext>`.
- `kind=report`: the AI model reads the Soil Health Card or lab report. It extracts only the
  printed values (`ph`, `ec`, `organic_carbon`, `nitrogen`, `phosphorus`, `potassium`,
  `zinc`, `iron`, `moisture`, `temperature`), converts EC uS/cm to dS/m and organic
  carbon g/kg to %, and drops missing or out-of-range values. Returns `422` when the
  image is not a soil report or no value is readable.
- `kind=soil` (when the farmer has no soil report): the AI model describes the visible
  colour, texture, moisture, organic matter and a likely soil type. No lab numbers are
  produced; the UI labels this a visual estimate only.
Returns `201 {scan, ai_configured, model}`.

### PUT /api/soil/scans/<id>
Rate limit: 120/hour. Body `{readings?, soil_type?}` with the same validation as field
records (`422` on unknown keys or out-of-range values). Lets the farmer correct or add
values before saving.

### POST /api/soil/scans/<id>/apply
Rate limit: 60/hour. Body `{record_id?}`. Saves the scan into a field record:
- with `record_id`: merges the scan readings into that record's `soil_data` and sets
  `soil_type` when the scan has one;
- without `record_id`: creates a new field record (`Soil scan field`) from the scan
  using the user's village and district. A soil type is required (`422` otherwise).
Returns `{scan, record}` (`201` when a record is created). Logs `soil_data_submitted`.

### GET /api/soil/scans/<id>/image
Owner only. Returns the stored image with `Cache-Control: private, no-store`.

### DELETE /api/soil/scans/<id>
Owner only. Deletes the scan document and its image file.

### GET /api/kisan/chat/history?limit=30
Returns `{messages: [{id, role: "user"|"model", text, created_at}], ai_configured, model, context: {scan_id, kind, soil_type, created_at, has_readings} | null}` in oldest-first order.

### POST /api/kisan/chat
Rate limit: 60/hour. Body `{message}` (1..1000 characters, unknown fields rejected).
Kisan Bot replies using the user's latest soil scan and latest field record. With
`GROQ_API_KEY` or `GOOGLE_API_KEY` set it calls the AI model (`ai: true`, `mode: "ai"`); without a key it uses
built-in rules (`ai: false`, `mode: "basic"`). Messages are stored in `kisan_chats`.
Returns `{reply, ai, mode, scan_id}`.

## Weather endpoints (public, rate limited, cached)

All accept `latitude`/`lat` and `longitude`/`lon` (`-90..90`, `-180..180`).
Errors return `422` for bad input and `503` when Open-Meteo is unreachable. No
values are fabricated.

- `GET /api/weather/current?latitude=&longitude=`
- `GET /api/weather/forecast?latitude=&longitude=&days=1..16`
- `GET /api/weather/historical?latitude=&longitude=&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` (archive, max 5 years, not in the future)
- `GET /api/weather/seasonal?latitude=&longitude=`
- `GET /api/weather/alerts?latitude=&longitude=` — risk list (`storm_now`, `storm`, `rain`, `wind`, `heat`) from live forecast data
- `GET /api/weather/districts` — heat status for the 28 Andhra Pradesh districts (cached 10 min)

## Email alert and notification endpoints

Email delivery uses SMTP (Gmail by default). Configure:
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USERNAME=jatinsai46012@gmail.com`,
`SMTP_PASSWORD=<Google App Password>`, `SMTP_FROM_EMAIL=jatinsai46012@gmail.com`,
`SMTP_FROM_NAME=TeamVasudha`, `EMAIL_TIMEOUT_SECONDS=15`,
`SUPPORT_EMAIL=jatinsai46012@gmail.com`. When `SMTP_PASSWORD` (or another required
SMTP value) is empty, `email_configured` is `false` and no mail is sent
(in development, the message is written to `logs/email_outbox.log`).

Email is used for exactly two purposes:
1. **OTP verification codes** — the 6-digit code for new-account email verification
   and the 6-digit code for password reset.
2. **Weather alert messages** — sent to every saved alert email address.

Email is used only for OTP verification codes and alert messages. Send Alert emails are sent from TeamVasudha <jatinsai46012@gmail.com> via SMTP.

**Report tab email:** `POST /api/reports/email` sends a user-written message about a problem in VASUDHA to the TeamVasudha inbox (`SUPPORT_EMAIL`, fallback `SMTP_FROM_EMAIL`) with `Reply-To` set to the user's account email. Scheduled report emails (`GET/PUT/DELETE /api/reports/schedule`) go to the user's own account email.

### GET /api/alerts/subscription  (auth)
Returns `{subscription, preferences}` for the signed-in user. `subscription` is
`null` before the first subscribe request.

### POST /api/alerts/subscribe  (auth)
Rate limit: 20/hour. Body (extra keys like `created_at` from the frontend are ignored):

```json
{
  "emails": ["one@example.com", "two@example.com", "three@example.com"],
  "village": "Guntur",
  "district": "Guntur",
  "alert_levels": ["warning", "watch"],
  "language": "en",
  "lat": 16.31,
  "lon": 80.44
}
```

- Validates and de-duplicates 1 to 3 email addresses. More than 3 → `422`.
- Saves or updates the signed-in user's active subscription and logs activity.
- Response `data`: `{subscription, email_count, auto_alerts}`. `subscription`
  includes `emails`, `village`, `district`, coordinates, alert levels and status.
- No verification email is sent; alerts go to every saved address. Emails are only
  reported as sent when the SMTP server accepts the message.

### GET /api/alerts/unsubscribe?token=...  (public)
One-click unsubscribe link included in every alert email (also sent as the
`List-Unsubscribe` header). Removes that address and redirects to
`{FRONTEND_URL}/bhoomi.html?alerts=unsubscribed|invalid` (an invalid token returns
`alerts=invalid`).

### POST /api/alerts/unsubscribe  (auth)
Turns the signed-in user's email alerts off (`404` when there is no subscription).

### GET /api/notifications  (auth)
Pagination `page`, `per_page`. Returns notification logs with masked email
recipient (`on***@example.com`), type, provider (`smtp` or `none`),
message_type, status, provider_message_id, created_at, delivered_at,
failure_reason.

### GET /api/notifications/preferences  (auth)
Current alert preferences: `enabled`, `has_subscription`, `emails`, `village`,
`district`, `latitude`, `longitude`, `alert_levels`, `preferred_language`,
`max_emails` (or defaults with `has_subscription: false`, the account email and
`max_emails: 3`).

### PUT /api/notifications/preferences  (auth)
Rate limit: 30/hour. Update `emails` (1 to 3), `village`, `district`,
`latitude`+`longitude`, `alert_levels`, `preferred_language`, `enabled`.
Creates the subscription when it does not exist yet. Response `data`:
`{preferences}`.

### Alert scheduler (standalone process)
`server.py` does not start any alert thread. Run `python scheduler.py` (loop,
every `ALERT_EVERY_HOURS`, default 3), `python scheduler.py --once` (one cycle for
cron / Task Scheduler / systemd timer) or `python scheduler.py --interval-minutes N`.
A saved lease (`scheduler_locks`) ensures only one process sends a cycle at a
time. It checks active subscriptions with coordinates, fetches Open-Meteo
forecasts, emails every saved address (up to 3 per user) through SMTP, sends at
most one normal alert per user per UTC day, and still delivers a severe alert
later the same UTC day after a non-severe one (`last_alert_at` /
`last_severe_alert_at`). Every attempt is logged in `notification_logs`.

## Report endpoints (auth)

### POST /api/reports/generate
Rate limit: 20/hour. Body: `{report_type, record_id?}` where `report_type` is
`field_summary` (`record_id` required), `soil_weather` (`record_id` required,
adds live forecast + risks when available, otherwise `weather.available: false`),
or `account_overview`.
- Builds a PDF under `uploads/reports/<user_id>/<report_id>.pdf` (path is
  generated, never user-supplied), stores the document in `reports`, logs
  `report_generated`. `201` with the report and `report_data`.
- `report_data.analysis` holds a short AI analysis from Groq (`available: true`,
  `provider`, `model`, `summary`, `actions`, `watch`). When no AI key is set, or the
  AI call fails, `analysis.available` is `false` and the report still builds.

### GET /api/reports
Your report history (paginated, without full `report_data`).

### GET /api/reports/<id>
Your report with `report_data` (owner only, `404` otherwise).

### GET /api/reports/<id>/download
Owner only. Resolves and verifies the stored path stays inside
`UPLOAD_FOLDER/reports` (blocks traversal), returns `application/pdf` as an
attachment with `Cache-Control: no-store`.

## Search logging

### POST /log
Accepts the existing frontend format: `Content-Type: text/plain` with a JSON
array (max 200 events, body max 64 KB, rate limit 120/min):

```json
[{"type":"search","sid":"browser-id","ts":"2026-12-23T10:00:00Z","q":"Guntur","n":"Guntur","f":"9","place":"Guntur","district":"Guntur"}]
```

Only `type` in (`search`, `select`) is stored. Allowed fields: `q`, `n`, `f`,
`place`, `kind`, `district`, `division` (strings, max 100 chars). Event keys
starting with `$` or containing `.` are dropped. `user_id` is set when the
session is authenticated, otherwise `null` with the anonymous `session_id`.

## Admin endpoints

`POST /api/admin/login` (rate limit 10/min) with `{email, password}` for a user
with `role: "admin"`. Returns `{access_token, token_type, expires_in, user}`.
Send it as `Authorization: Bearer <token>` (never in a URL).

Admin-only (ordinary users get `403`, missing/invalid token `401`):

| Method & path | Purpose |
|---|---|
| `GET /api/admin/users?page=&per_page=&role=&status=` | Registered users, creation times, verification and lockout state |
| `GET /api/admin/users/<id>` | User detail + recent logins and activity |
| `PUT /api/admin/users/<id>/status` | `{account_status: active/suspended/disabled, is_active?}`; revokes sessions when disabled; cannot change own status or suspend admins |
| `GET /api/admin/login-history?user_id=&status=` | Login/logout history |
| `GET /api/admin/failed-logins` | Failed login attempts with reasons |
| `GET /api/admin/activity?user_id=&activity_type=` | Activity history |
| `GET /api/admin/alert-subscriptions` | All email alert subscriptions |
| `GET /api/admin/notifications` | All notification delivery logs |
| `GET /api/admin/search-logs` | Search/select logs |
| `GET /api/admin/agriculture-records?user_id=` | Agricultural submissions |
| `GET /api/admin/reports?user_id=` | Generated reports |
| `POST /api/admin/run-alerts` | Run one alert cycle now (lease-protected) |

All admin actions are written to `user_activity_logs`.

## Health

`GET /api/health` → `{status, storage, email_configured, ai_configured, version, environment}`;
`200` when the data folder can be read and written, `503` with `success: false` when degraded.

## Pages served by Flask

The frontend is split into real static files under `frontend/` (no Base64
embedding, no single-file bundle). The old unauthenticated `/download` and
`/bhoomi-project.zip` routes were removed.

- `GET /`, `/landing.html` — `frontend/landing.html`.
- `GET /login`, `/login.html`, `/credential` — `frontend/login.html` (sign in / sign up tabs).
- `GET /signup`, `/signup.html` — `frontend/signup.html` (opens the Sign up tab).
- `GET /bhoomi.html` — `frontend/bhoomi.html`; redirects to `/login.html` when not signed in (preserving `?alerts=` status as `/login.html?alerts=...`).
- `GET /assets/<path>` — CSS, JS, fonts and media from `frontend/assets/` (cached 1 hour).
- `GET /bhoomi.html?alerts=unsubscribed|invalid` — after opening an alert unsubscribe link, the app shows a banner and strips the query parameter.
