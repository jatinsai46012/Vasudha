# How VASUDHA saves its data

There is no database server. Each collection below is one JSON file in
`bhoomi-backend/data/` (change the place with `DATA_FOLDER`), for example
`data/users.json`. A file appears the first time something is saved in it.

- `db.py` holds every save and search. `store.py` reads and writes the files.
- A change is written to a new file that then replaces the old one, so a power
  cut cannot leave half a file.
- `store.lock` lets the server and `scheduler.py` share the folder safely.
- Dates are saved as `{"$date": "..."}` in UTC and record ids as `{"$id": "..."}`.

## Backing up, moving, starting again

1. Stop the server.
2. Copy `data/` and `uploads/` to keep them, or to another computer to move.
3. Delete `data/` to start from empty.

If a file is damaged, the server stops with a message that names it and leaves
the file as it is. Restore that file from a backup, or delete it.

## Files

### users
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | |
| `full_name` | string | validated, sanitized |
| `username` | string | unique, generated from email/name, editable |
| `email` | string | normalized lowercase email |
| `normalized_email` | string | may not repeat; login lookup |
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

May not repeat: `normalized_email`, `username`, `phone_number`.

### login_logs
`_id, user_id, login_time, logout_time, login_status (success|failed),
ip_address, user_agent, device_information, session_id, failure_reason`.
Records successful logins, failed attempts, lockouts, unverified/inactive
attempts and logout times.

### user_activity_logs
`_id, user_id, activity_type, activity_description, timestamp, ip_address, metadata`.
Tracked types include `account_created`, `login`, `logout`, `logout_all`,
`email_verified`, `verification_resent`, `password_reset_requested`,
`password_reset`, `password_changed`, `profile_updated`, `field_created`,
`soil_data_submitted`, `record_updated`, `record_deleted`, `planner_updated`,
`report_generated`, `alert_subscription_*`, `alert_preferences_updated`,
`token_refreshed`, `session_revoked`, `admin_login`,
`admin_user_status_changed`, `admin_run_alerts`, `admin_account_created`.
Never stores passwords, OTPs, JWTs or raw tokens.

### email_verification_codes
`_id, user_id, code_hash, created_at, expires_at, attempts, updated_at` (max one
document per user). Stores the keyed HMAC-SHA256 hash of the 6-digit code shown
in the verification email; the plain code is never stored. Deleted after
successful verification, after 5 wrong attempts, or once expired (10 minutes).

### password_reset_tokens
`_id, user_id, code_hash, created_at, expires_at, attempts, updated_at` (max
one document per user). Stores the keyed HMAC-SHA256 hash of the 6-digit password
reset code; the plain code is never stored. Deleted after a successful reset,
after 5 wrong attempts, or once expired (30 minutes default).

### sessions
`_id, user_id, token_jti, token_hash, created_at, expires_at, revoked_at, device_information`.
One document per login/refresh family. `token_jti` is the refresh-token JTI,
`token_hash` is the SHA-256 of the refresh token.
Every access and refresh token must map to a session that is not revoked and
not expired.

### agricultural_records
`_id, user_id, record_name, field_name, soil_type, village, district, latitude,
longitude, soil_data, crop_information, submitted_at, updated_at`.
All reads and updates filter by `user_id`.

### planner_tasks
`_id, user_id, title, crop_name, task_date (YYYY-MM-DD), notes, status,
created_at, updated_at`.

### alert_subscriptions
`_id, user_id, emails (1 to 3), village, district, latitude, longitude,
alert_levels, preferred_language, is_active, created_at, last_alert_at,
last_severe_alert_at, updated_at`.
One document per user. Alerts are sent by email through SMTP to every saved
address on active, coordinate-bearing subscriptions, normally at most once per
UTC day (`last_alert_at`). A severe alert is still allowed later the same UTC
day when `last_severe_alert_at` is older than the day's start. Unsubscribe links
remove that address and deactivate the subscription when no address remains.

### notification_logs
`_id, user_id, recipient, notification_type, provider, message_type, status,
provider_message_id, created_at, delivered_at, failure_reason`.
Used for notification history shown in the Notifications tab and admin view.

### reports
`_id, user_id, report_type, report_data, generated_at, file_path, status`.
`file_path` is generated by the server as `reports/<user_id>/<report_id>.pdf`
and validated to stay inside `uploads/reports` on download.

### search_logs
`_id, user_id, session_id, search_query, location, timestamp, event_type, metadata`.
`user_id` is null for anonymous sessions. `metadata` keeps only the allowed
short text fields (`q`, `n`, `f`, `place`, `kind`, `district`, `division`).

### scheduler_locks
`_id, key, owner, lease_expires_at, updated_at`, unique `key`. One lease
(`alert_cycle`) prevents duplicate alert cycles across Gunicorn workers.

## What is kept, and for how long

- Verification codes, reset codes and sessions are removed after they expire.
- `login_logs`, `user_activity_logs`, `notification_logs` and `search_logs` drop
  entries older than `LOG_RETENTION_DAYS` (default 180) and keep the newest 5,000.
- Everything else stays until it is deleted in the app.

Values that may not repeat are checked on every save. A new account and its
email code are saved together, or not at all.

## Security notes

- `data/` holds names, phone numbers, email addresses and password hashes. It is
  listed in `.gitignore`; do not share it.
- Raw request dictionaries are never used for a search. Pydantic rejects unknown
  fields; `assert_plain_keys` blocks `$` keys and dotted keys.
- `password_hash` is left out of lists and profile details.
- A person's own documents are always found by both `_id` and `user_id`.
- Passwords and keys live only in `.env`, never in code or Git.
