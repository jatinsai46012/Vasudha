# Bhoomi Database Documentation (MongoDB)

- Database name: `bhoomi_db` (`MONGODB_DATABASE`)
- Connection: `MONGODB_URI` (local `mongodb://localhost:27017/`, Compass, or Atlas)
- Driver: PyMongo, timezone-aware UTC datetimes everywhere
- All access is inside `db.py`; queries are built from validated fields only.
- Collections and indexes are created automatically on startup; existing data is never deleted or recreated.

## Inspecting with MongoDB Compass

1. Start MongoDB locally (or use Atlas).
2. Open Compass → **New Connection** → `mongodb://localhost:27017/` → Connect.
3. Open database `bhoomi_db`. Collections appear after the first server start.
4. Useful indexes are visible under each collection's **Indexes** tab.

## Collections

### users
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | |
| `full_name` | string | validated, sanitized |
| `username` | string | unique, generated from email/name, editable |
| `email` | string | normalized lowercase email |
| `normalized_email` | string | unique index; login lookup |
| `phone_number` | string or null | E.164 (`+91...`), unique when present |
| `village`, `district` | string / null | |
| `password_hash` | string | Argon2id; never returned by APIs or projections |
| `role` | string | `user` or `admin` |
| `preferred_language` | string | `en`, `te` or `both` |
| `is_email_verified`, `is_phone_verified` | bool | |
| `is_active`, `account_status` | bool, string | `active`, `suspended`, `disabled` |
| `created_at`, `updated_at` | UTC date | |
| `last_login_at`, `email_verified_at`, `phone_verified_at` | UTC date / null | |
| `failed_login_attempts` | int | reset on success |
| `locked_until` | UTC date / null | temporary lockout |
| `avatar_path` | string / null | relative path under `uploads/` |

Indexes: unique `normalized_email`, unique `username`, unique partial
`phone_number` (string only), `role`, `created_at`.

### login_logs
`_id, user_id, login_time, logout_time, login_status (success|failed),
ip_address, user_agent, device_information, session_id, failure_reason`.
Records successful logins, failed attempts, lockouts, unverified/inactive
attempts and logout times. Indexes: `(user_id, login_time)`, `(login_status,
login_time)`, `session_id`, TTL on `login_time`.

### user_activity_logs
`_id, user_id, activity_type, activity_description, timestamp, ip_address, metadata`.
Tracked types include `account_created`, `login`, `logout`, `logout_all`,
`email_verified`, `verification_resent`, `password_reset_requested`,
`password_reset`, `password_changed`, `profile_updated`, `field_created`,
`soil_data_submitted`, `record_updated`, `record_deleted`, `planner_updated`,
`report_generated`, `alert_subscription_*`, `alert_preferences_updated`,
`token_refreshed`, `session_revoked`, `admin_login`,
`admin_user_status_changed`, `admin_run_alerts`, `admin_account_created`.
Never stores passwords, OTPs, JWTs or raw tokens. Indexes: `(user_id,
timestamp)`, `activity_type`, TTL on `timestamp`.

### email_verification_tokens
`_id, user_id, token_hash, created_at, expires_at, used_at`.
Only SHA-256 hashes are stored. Single-use (atomic `used_at` update). Indexes:
unique `token_hash`, `(user_id, created_at)`, TTL on `expires_at` (0 seconds).

### email_verification_codes
`_id, user_id, code_hash, created_at, expires_at, attempts, updated_at` (max one
document per user). Stores the keyed HMAC-SHA256 hash of the 6-digit code shown
in the verification email; the plain code is never stored. Deleted after
successful verification, after 5 wrong attempts, or by the TTL index on
`expires_at` (10 minutes). Indexes: unique `user_id`, TTL `expires_at`.

### password_reset_tokens
Same structure as email tokens with a 30-minute default expiry. TTL on
`expires_at`, unique `token_hash`.

### sessions
`_id, user_id, token_jti, token_hash, created_at, expires_at, revoked_at, device_information`.
One document per login/refresh family. `token_jti` is the refresh-token JTI,
`token_hash` is the SHA-256 of the refresh token. Indexes: `(user_id,
revoked_at)`, unique partial `token_jti`, TTL on `expires_at`.
Every access and refresh token must map to a session that is not revoked and
not expired.

### agricultural_records
`_id, user_id, record_name, field_name, soil_type, village, district, latitude,
longitude, soil_data, crop_information, submitted_at, updated_at`.
Indexes: `(user_id, updated_at)`, `(user_id, district)`. All reads/updates filter
by `user_id`.

### planner_tasks
`_id, user_id, title, crop_name, task_date (YYYY-MM-DD), notes, status,
created_at, updated_at`. Index: `(user_id, task_date)`.

### alert_subscriptions
`_id, user_id, emails (1 to 3), village, district, latitude, longitude,
alert_levels, preferred_language, is_active, created_at, last_alert_at,
updated_at`. Indexes: unique `user_id`, `is_active`.
One document per user. Alerts are sent by email through Resend only to active,
email-bearing, coordinate-bearing subscriptions, at most once per UTC day.

### notification_logs
`_id, user_id, recipient, notification_type, provider, message_type, status,
provider_message_id, created_at, delivered_at, failure_reason`.
Used for notification history shown in the Notifications tab and admin view.
Indexes: `(user_id, created_at)`, `created_at`, TTL.

### reports
`_id, user_id, report_type, report_data, generated_at, file_path, status`.
`file_path` is generated by the server as `reports/<user_id>/<report_id>.pdf`
and validated to stay inside `uploads/reports` on download. Index:
`(user_id, generated_at)`.

### search_logs
`_id, user_id, session_id, search_query, location, timestamp, event_type, metadata`.
`user_id` is null for anonymous sessions. `metadata` keeps only the allowed
short text fields (`q`, `n`, `f`, `place`, `kind`, `district`, `division`).
Indexes: `timestamp`, `event_type`, TTL on `timestamp`.

### scheduler_locks
`_id, key, owner, lease_expires_at, updated_at`, unique `key`. One lease
(`alert_cycle`) prevents duplicate alert cycles across Gunicorn workers.

## Index and retention summary

- Unique indexes: user email/username/phone, token hashes, refresh `token_jti`,
  alert subscription `user_id`, lock key.
- TTL indexes: verification/reset tokens expire at `expires_at`;
  sessions expire at `expires_at`; `login_logs`, `user_activity_logs`,
  `notification_logs` and `search_logs` follow `LOG_RETENTION_DAYS` (default 180).
- Compound indexes support user-scoped listings without collection scans.
- MongoDB stores datetimes with millisecond precision; all are UTC (`tz_aware`).

## Transactions

`db.run_in_transaction()` runs registration inserts inside a MongoDB transaction
when the deployment is a replica set (including Atlas). On a standalone local
server it falls back to sequential writes, with unique indexes providing
atomicity for duplicates. Account creation, token rotation and OTP consumption
use conditional atomic updates.

## Security notes

- Never pass raw request dictionaries into queries. Pydantic rejects unknown
  fields; `assert_no_mongo_operators` blocks `$` keys and dotted keys.
- `password_hash` is excluded from list/detail projections.
- User-owned documents always filter by both `_id` and `user_id`.
- ObjectIds are validated before use.
- Credentials live only in `.env` / environment variables, never in code or Git.
