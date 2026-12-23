# Bhoomi API Documentation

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
- Creates an unverified user, stores a SHA-256 hash of a single-use verification
  link token (expires in 24h) and a hashed 6-digit code (expires in 10 min, max
  5 attempts), sends one Resend verification email with both, logs activity.
- `201` with `data: {user, verification_email_sent}`. `409` duplicate email/phone.

### POST /api/auth/login
Rate limit: 20/minute. Body: `{email, password}`. The existing sign-in page also
sends `name, place, phone, password`; if the email is new, an unverified account
is created and a verification email is sent, and the API returns `403` with
`data.requires_verification = true` (the user must verify before entering).

- `200`: `data: {user, access_token, refresh_token, token_type, expires_in, refresh_expires_at}`; cookies set; `last_login_at`, login log and activity saved.
- `401`: generic "Invalid email or password." (same for unknown email and wrong password).
- `403`: unverified or inactive account. `429`: temporary lockout after 5 failed
  attempts (15 minutes).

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

### POST /api/auth/verify-email
Body: `{token}`. Single-use, expiring, hash-only token. Marks
`is_email_verified = true`, sets `email_verified_at`, logs `email_verified`.
`GET /verify-email?token=...` also works (from the email link) and redirects to
`FRONTEND_URL/?go=login&verified=1|0`.

### POST /api/auth/verify-email-code
Rate limit: 20/min. Body: `{email, code}` where `code` is the 6-digit code from
the verification email (used by the Sign up page). Codes are stored as keyed
HMAC-SHA256 hashes, expire after 10 minutes, allow 5 wrong attempts, and are
deleted on success. `200 {verified: true, email}`; `400` invalid/expired/missing
code; `429` too many wrong attempts; `422` malformed code. Unknown emails get the
same `400` message as a wrong code. When both link and code exist, using one
invalidates the other.

### POST /api/auth/resend-verification
Rate limit: 5/15 min. Body: `{email}`. Generic `200 {requested: true}` regardless
of whether the account exists. Sends a fresh link token and a fresh 6-digit code
if the account is unverified. 60-second cooldown per account.

### POST /api/auth/forgot-password
Rate limit: 5/hour. Body: `{email}`. Generic `200 {requested: true}`. Sends a
single-use reset link (30 min, SHA-256 hash stored) if the account exists.

### POST /api/auth/reset-password
Body: `{token, new_password, confirm_password}`. Validates strength, consumes
token once, updates Argon2id hash, revokes all sessions, logs `password_reset`.
The email link opens a small built-in reset page at `GET /reset-password?token=...`.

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

SMS and WhatsApp delivery are not part of Bhoomi. Weather alerts are sent by
email through Resend to the user's chosen addresses (maximum 3).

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
- Response `data`: `{subscription, email_count, auto_alerts}`.
- Emails are only reported as sent when Resend accepts the message.

### POST /api/alerts/unsubscribe  (auth)
Turns the signed-in user's email alerts off (`404` when there is no subscription).

### GET /api/notifications  (auth)
Pagination `page`, `per_page`. Returns notification logs with masked email
recipient (`on***@example.com`), type, provider, message_type, status,
provider_message_id, created_at, delivered_at, failure_reason.

### GET /api/notifications/preferences  (auth)
Current alert preferences (or defaults with `has_subscription: false`, the
account email and `max_emails: 3`).

### PUT /api/notifications/preferences  (auth)
Update `emails` (1 to 3), `village`, `district`, `latitude`+`longitude`,
`alert_levels`, `preferred_language`, `enabled`. Creates the subscription when
it does not exist yet.

### Alert scheduler
Runs every `ALERT_EVERY_HOURS` (default 3) in a background thread, guarded by a
MongoDB lease so only one worker sends alerts. Checks active subscriptions with
coordinates, fetches Open-Meteo forecasts, emails each of the up to 3 addresses,
sends at most one alert per user per UTC day, and logs every attempt in
`notification_logs`.

## Report endpoints (auth)

### POST /api/reports/generate
Rate limit: 20/hour. Body: `{report_type, record_id?}` where `report_type` is
`field_summary` (`record_id` required), `soil_weather` (`record_id` required,
adds live forecast + risks when available, otherwise `weather.available: false`),
or `account_overview`.
- Builds a PDF under `uploads/reports/<user_id>/<report_id>.pdf` (path is
  generated, never user-supplied), stores the document in `reports`, logs
  `report_generated`. `201` with the report and `report_data`.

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

`GET /api/health` → `{status, database, email_configured, version, environment}`;
`200` when MongoDB responds, `503` with `success: false` when degraded.

## Pages served by Flask

- `GET /`, `/index.html`, `/single`, `/bhoomi-single.html` — single-file shell; the app payload is stripped for anonymous visitors.
- `GET /login`, `/login.html`, `/credential` — sign-in page (the page also has a Sign up tab).
- `GET /signup`, `/signup.html` — the same page opened directly on the Sign up tab.
- `GET /landing.html` — landing page.
- `GET /bhoomi.html` — app page; redirects to `/login.html` when not signed in.
- `GET /verify-email?token=` — verifies email and redirects to the login page.
- `GET /reset-password?token=` — minimal password reset form (posts to `/api/auth/reset-password`).
- `GET /bhoomi-project.zip`, `/download` — source zip (never includes `.env` or runtime data).
