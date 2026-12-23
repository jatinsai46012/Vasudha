# Bhoomi: how to run

Bhoomi is an agricultural web app: a landing story, a sign-in page with Kisan Bot, and the Bhoomi dashboard (Home, Story, Field, Results, Planner, Alerts).
The frontend files are in the `frontend/` folder (`bhoomi-single.html`, `ArchivoBlack-OFL.txt`). The backend is **Python + Flask + MongoDB** in the `bhoomi-backend/` folder.
The old standard-library HTTP server and SQLite database were replaced.

## Quick start

1. Install Python 3.12 or newer and MongoDB (local server, or use MongoDB Atlas).
2. Install the backend packages:
   ```bash
   cd bhoomi-backend
   pip install -r requirements.txt
   ```
3. Copy `bhoomi-backend/.env.example` to `bhoomi-backend/.env` and fill in what you need:
   - `SECRET_KEY` and `JWT_SECRET_KEY`: long random strings.
   - `MONGODB_URI` (default `mongodb://localhost:27017/`) and `MONGODB_DATABASE` (default `bhoomi_db`).
   - `RESEND_API_KEY` and `RESEND_FROM_EMAIL` to send verification, reset and weather alert emails (up to 3 alert emails per user).
4. Start the server from the project root:
   ```bash
   python bhoomi_server.py
   ```
   or from `bhoomi-backend/`: `python server.py`
5. Open http://localhost:8787 in Chrome. This opens `frontend/bhoomi-single.html`, which has all three pages inside: the landing page, the credentials page and the Bhoomi app.
   The landing page plays first. When the story finishes it goes to the sign-in page. Sign in or create an account there, and only then the app opens.
   The server sends the app part of the one file only to signed-in users. A visitor who is not signed in gets the page without the app part. Every protected API checks the session on the server.
   The separate links `/landing.html`, `/login.html`, `/bhoomi.html` also work. `/bhoomi.html` needs a signed-in user.

## How sign-in works now

- On the sign-in page, enter name, village or town, email, phone number and password.
- A **new email** creates an account and sends a verification email (Resend).
  The account must verify its email before it can enter the app.
  If Resend is not configured yet, no email is sent; in development the message and link are written to `bhoomi-backend/logs/email_outbox.log`.
- An **existing email** signs in with its password. Sessions use secure HttpOnly cookies.
- Repeated wrong passwords temporarily lock the account.
- Accounts are stored in MongoDB (`bhoomi_db`), not SQLite. Passwords are hashed with Argon2id.

See `bhoomi-backend/README.md`, `bhoomi-backend/API_DOCUMENTATION.md` and `bhoomi-backend/DATABASE_DOCUMENTATION.md` for full setup, endpoints, deployment and database details.

## What the frontend uses

| Feature | Call | Key needed |
|---|---|---|
| Village weather, district heat map | api.open-meteo.com (from the browser, unchanged) | No |
| 25-year history / seasonal outlook | archive-api / seasonal-api.open-meteo.com (from the browser, unchanged) | No |
| Backend weather proxy | `/api/weather/*` (Flask) | No |
| Search log | `POST /log` (Flask) | No |
| Sign in / sign up / sign out / session | `/api/auth/login`, `/api/auth/me`, `/api/auth/logout` (Flask) | No |
| Email verification / password reset | Resend API (Flask) | Yes (`RESEND_API_KEY`) |
| Email alert settings (up to 3 emails) | `POST /api/alerts/subscribe`, `PUT /api/notifications/preferences` (Flask) | No |
| Notification history | `GET /api/notifications` (Flask) | No |
| Automatic alert emails | Resend API (Flask, every 3 hours) | Yes (`RESEND_API_KEY`) |
| Voice alerts and voice search | Built into the browser | No |

Inside the app, the glass tab rail on the left opens Home, Story, Field, Results, Planner, Notifications and Alerts. It shows the signed-in user and has a sign-out button.
Kisan Bot, the landing page and the dashboard design are unchanged.

## Tests

```bash
cd bhoomi-backend
python -m pytest
```

Tests use a separate MongoDB database (`bhoomi_db_test`) and temporary folders. They never touch real data and never send real email.

## Before putting it on the internet

- Use HTTPS and set `FLASK_ENV=production`, `COOKIE_SECURE=true`, and long random `SECRET_KEY` / `JWT_SECRET_KEY`.
- Run behind Gunicorn and a TLS proxy (commands in `bhoomi-backend/README.md`).
- Configure Resend and test verification and alert email delivery to your own address first.
- Open-Meteo's free service is for non-commercial use.
- Keep `.env` private. Never upload `.env`, `logs/` or `uploads/` to GitHub.
