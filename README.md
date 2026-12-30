# VASUDHA: how to run

VASUDHA is an agricultural web app: a landing story, a sign-in/sign-up page with Kisan Bot, and the VASUDHA dashboard (Home, Story, Field, Results, Planner, Notifications and Send Alert).
The frontend is plain HTML/CSS/JS in `frontend/` (no build step, no Node required). The backend is **Python + Flask** in `bhoomi-backend/`. By default everything is saved in plain files in `bhoomi-backend/data/`. To use MongoDB Atlas, set `MONGODB_URI` in `bhoomi-backend/.env`.

```
frontend/
  landing.html  login.html  signup.html  bhoomi.html  kisan-bot.html  notifications.html   short page outlines
  sections/     the parts of each page: story/, sign-in/, app/, kisan/, notifications/
  assets/css/   app/  auth/  greeting/  kisan/  landing/  notifications/  shared/
  assets/js/    app/  planner/  features/  map/  story/  data/  auth/  landing/
                welcome/  greeting/  notifications/  guide/  bot/  kisan/  effects/  background/  footer/  shared/
  assets/fonts/  assets/media/
bhoomi-backend/        Flask API, saved data, email, PDF reports, scheduler
run.bat                Windows one-click local start (checks Python and packages, opens the browser)
run-on-phone.bat       The same, and phones on the same Wi-Fi can open it too
```

## Quick start (Windows)

Unzip the folder and double-click `run.bat`. It checks Python 3.12+, installs the packages the first time (needs internet once), starts VASUDHA and opens http://127.0.0.1:8787 in your browser. Keep the window open while you use it.

**Your data.** Accounts, fields, plans, soil reports and chats are saved in `bhoomi-backend/data/` as readable JSON files; soil photos and PDFs are in `bhoomi-backend/uploads/`. Copy both folders to back up or move to another computer. Delete `data` to start again from empty. Do not share it: it holds people's account details.

**Signing up without email.** The sign-up code is sent by email. If the email cannot be sent, for example without internet, the code is shown in the `run.bat` window.

Or manually:

1. Install Python 3.12 or newer.
2. Install the backend packages:
   ```bash
   cd bhoomi-backend
   pip install -r requirements.txt
   ```
3. Copy `bhoomi-backend/.env.example` to `bhoomi-backend/.env` and fill in what you need:
   - `SECRET_KEY` and `JWT_SECRET_KEY`: long random strings (required in production).
   - `DATA_FOLDER`: where data is saved (default `bhoomi-backend/data`).
   - `MONGODB_URI`, `MONGODB_DATABASE`, `MONGODB_MAX_POOL_SIZE`: optional MongoDB connection text, database name (default `mydb`) and connection pool size (default 50). When `MONGODB_URI` is set, data is saved in MongoDB (for example MongoDB Atlas) instead of `DATA_FOLDER`. Query indexes are created at startup.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`: Gmail SMTP email delivery, used only for 6-digit OTP verification codes (sign-up and password reset) and weather alert emails. Default sender is `TeamVasudha <jatinsai46012@gmail.com>`. Set `SMTP_PASSWORD` to a 16-character Google App Password for `jatinsai46012@gmail.com` (create one at https://myaccount.google.com/apppasswords with 2-Step Verification on).
   - `FRONTEND_URL` and `CORS_ORIGINS`: your public https URL in production.
   - `COOKIE_SECURE=true`, `FLASK_ENV=production`, `TRUST_PROXY_HEADERS=true` when running behind a TLS reverse proxy.
4. Start the server from the project root:
   ```bash
   python bhoomi_server.py
   ```
   or from `bhoomi-backend/`: `python server.py`
5. Open http://localhost:8787. You get the landing page; **Open the app** goes to `/login.html` (or `/signup.html`). Pages:
   - `/` and `/landing.html`: landing story.
   - `/login`, `/login.html`, `/credential`: sign in / sign up tabs.
   - `/signup`, `/signup.html`: opens the Sign up tab.
   - `/bhoomi.html`: dashboard; the server redirects to `/login.html` when you are not signed in.
   - `/kisan-bot.html`: Kisan Bot chat and soil scan, opened in its own tab from the dashboard. Same sign-in rule; signed-out visitors go to `/login.html?next=kisan` and come back after signing in.
   - `/notifications.html`: the alerts sent from your account, opened in its own tab from the bell in the menu. Signed-out visitors go to `/login.html?next=notifications`.
   - `/api/...`: JSON API. `/assets/...`: CSS, JS, fonts, media.

## Open it on a phone, tablet or another laptop

1. Connect the phone and this computer to the same Wi-Fi.
2. Double-click `run-on-phone.bat`. If Windows asks about the firewall, choose **Allow** on private networks.
3. The window shows an address such as `http://192.168.1.5:8787`. Type it in the phone's browser.

Everyone on that Wi-Fi can open the address while the window is open, so use it at home or in class, not on public Wi-Fi. `run.bat` keeps VASUDHA on this computer only. Browsers allow the microphone and "add to home screen" only on `https` sites, so on a phone these need real hosting (see "Before putting it on the internet").

## The Speed option

Every page has a **Speed** button (the lightning sign on phones). The choice is saved on each device.

| Choice | What it does |
|---|---|
| **Auto** (default) | Starts from what the browser says about the device, then watches the real frame rate and steps down when the device cannot keep up. It remembers the result for a week. |
| **Light** | No moving backgrounds, no blur, no video. Every feature works. For basic phones and old laptops. |
| **Full** | Every animation. |

A link that ends in `?speed=light` opens the site in Light. Between Light and Full, Auto also uses **Balanced**: Kisan Bot and the page scenes move, the endless small decorations rest.

For developers: `shared/speed.js` runs first in `<body>`. Scripts ask `Speed.calm.matches` (true in Light and for the system setting "reduce motion") and listen for `speed:change` on `window`. Styles use `html[data-speed="light"]` or `"balanced"` and `body.perf`.

## Speed and offline use

- **Late village list.** `assets/js/data/villages.js` (about 1 MB) is not in the page. `boot.js` loads it in the background just after the app starts, then fills the search list. The page shows and the form works sooner.
- **gzip and long cache.** The server compresses text responses (HTML, JS, CSS, JSON) when the browser accepts gzip. Pages link assets as `assets/...?v=<stamp>`; the stamp changes when the file changes, and versioned files are cached by the browser for a year. Unversioned files are rechecked every time.
- **Deferred scripts.** All page scripts use `defer`, so the browser parses the HTML first.
- **Light login page.** The sign-in video loads after the page (`preload="none"`, small re-encode), and the poster shows first.
- **MongoDB indexes and pool.** Non-unique indexes for the common user and date queries are created at startup, and `MONGODB_MAX_POOL_SIZE` (default 50) sets the Atlas connection pool.
- **Offline shell.** `frontend/sw.js` (service worker) and `frontend/assets/manifest.webmanifest` let the app open again without a network. The last visited page and static files are kept in the browser cache; live data still needs a connection. Signing out clears these caches.

## Time in the database

VASUDHA saves every timestamp in India Standard Time (UTC + 5:30). For example, 21:30 IST is saved as 21:30 in MongoDB, and the API returns it as `2026-12-27T21:30:00+05:30`. The clock is in `bhoomi-backend/clock.py`.

Records saved before this change hold UTC. Run the one-time update to move them to Indian time (it does nothing on a second run):

```bash
cd bhoomi-backend
python migrate_ist.py            # dry run: shows how many documents would change
python migrate_ist.py --apply    # writes the change
```

## Automatic weather alert emails and scheduled reports

By default the app now starts a small background thread that runs the alert cycle and the scheduled-report cycle every `ALERT_EVERY_HOURS` hours (`ALERT_SCHEDULER_IN_APP=true`). A saved lease keeps one worker in charge of each cycle. To run the scheduler as its own process instead, set `ALERT_SCHEDULER_IN_APP=false` in `.env` and run:

```bash
cd bhoomi-backend
python scheduler.py                  # loop forever, every ALERT_EVERY_HOURS (default 3)
python scheduler.py --once           # run one alert cycle and exit (good for cron)
python scheduler.py --interval-minutes 30
```

A lease saved in the data folder guarantees only one scheduler sends a cycle even if several are running. Alerts are emailed to every saved address (up to 3 per user). Every alert email includes a one-click unsubscribe link (`List-Unsubscribe` header and footer link). Within a UTC day at most one normal alert is sent per user, but a **severe** alert later the same day is still delivered.

**Report tab and scheduled report emails.** In the Report tab a user writes a message about a problem in VASUDHA. `POST /api/reports/email` sends it to the TeamVasudha inbox (`SUPPORT_EMAIL`, with Reply-To set to the user's account email). The user can also choose Off, Every day or Every week (with a weekday). The cycle sends a short account report (saved fields, planner tasks, alert status) to the account email at 01:00 IST and moves the schedule to its next run. Endpoints: `GET`, `PUT` and `DELETE /api/reports/schedule`.

## How accounts work

- **Sign up** creates an account and emails a 6-digit OTP verification code. Unverified accounts cannot enter the app.
- `POST /api/auth/register` always answers with the same generic `201` response and never reveals whether the email or phone is already registered. No email is sent to an existing account.
- **Sign in** uses email and password. Sessions use HttpOnly cookies (`bhoomi_access`, `bhoomi_refresh`) plus a CSRF cookie/header. The app retries once after refreshing an expired token.
- Repeated wrong passwords temporarily lock the account. Passwords are hashed with Argon2id.
- Password reset also uses a 6-digit email OTP code, entered on the sign-in page with the new password.
- Alert unsubscribe links return to `/bhoomi.html?alerts=unsubscribed|invalid` (or `/login.html?alerts=...` if you are signed out) and show a banner.

## Inside the app

The dashboard is wired to the backend:

| Feature | Backend calls |
|---|---|
| Sign in / sign up / verify / sign out | `/api/auth/*` |
| Field reading, save/update/delete field records | `POST/GET/PUT/DELETE /api/agriculture/records` |
| PDF reports (account overview, field summary, soil & weather) + download | `POST /api/reports/generate`, `GET /api/reports`, `GET /api/reports/<id>/download` |
| Report tab: email a report message about the web app to TeamVasudha, or schedule a daily/weekly account report to the user's inbox | `POST /api/reports/email`, `GET/PUT/DELETE /api/reports/schedule` |
| Crop calendar as an `.ics` file (Google Calendar, Outlook, Apple Calendar) | `GET /api/planner/tasks/export.ics` |
| Kisan Bot: soil report scan, soil photo fallback, chat | `POST /api/soil/scans`, `PUT /api/soil/scans/<id>`, `POST /api/soil/scans/<id>/apply`, `GET /api/soil/scans`, `GET /api/kisan/chat/history`, `POST /api/kisan/chat` |
| AI model (Groq, with Gemini fallback) for soil scans, Kisan Bot chat and report analysis | `GROQ_API_KEY`, `GROQ_MODEL` (default `openai/gpt-oss-120b`), `GROQ_VISION_MODEL` (default `qwen/qwen3.8-27b`) — key at https://console.groq.com/keys. Fallback: `GOOGLE_API_KEY`, `GEMINI_MODEL` (default `gemini-3.5-flash`). `AI_TIMEOUT_SECONDS` (default 45). Leave both keys empty for basic chat-only mode |
| Weather planner + saved sowing tasks (mark done / reopen / cancel / delete) | `/api/planner/tasks` |
| Email alerts and notification history | `/api/alerts/*`, `/api/notifications/*` |
| Village weather, heat map, 25-year history, seasonal outlook | Open-Meteo from the browser (unchanged) + `/api/weather/*` proxy |
| Search log | `POST /log` |

## Tests

```bash
cd bhoomi-backend
python -m pytest
```

Tests use temporary folders, never your own data, and mock SMTP so they never send real email.

## Before putting it on the internet

- Use HTTPS and set `FLASK_ENV=production`, `COOKIE_SECURE=true`, and long random `SECRET_KEY` / `JWT_SECRET_KEY`.
- Run behind Gunicorn (Linux) and a TLS proxy; set `TRUST_PROXY_HEADERS=true` so Flask reads the real client IP/scheme from `X-Forwarded-*`. On Windows use `waitress` or a Linux host for production (Flask's built-in server is for local development).
- With more than one worker, set `RATE_LIMIT_STORAGE_URI` to a shared store (for example `redis://...`) — `memory://` keeps separate counters per worker. Flask-Limiter honors this variable.
- The file storage suits one computer. For a public site with many users, move `store.py` to a database server first, and run a single Gunicorn worker until then.
- The in-app scheduler thread is on by default (`ALERT_SCHEDULER_IN_APP=true`) and the saved lease prevents double sends. If you prefer a single scheduler process, set `ALERT_SCHEDULER_IN_APP=false` and run `python scheduler.py` (or `python scheduler.py --once` from cron).
- Configure Gmail SMTP (`SMTP_PASSWORD` with a Google App Password for `jatinsai46012@gmail.com`, sender `TeamVasudha <jatinsai46012@gmail.com>`) and test a sign-up first. Keep `.env`, `data/`, `logs/` and `uploads/` private — never commit them. `bhoomi-backend/.env` contains live secrets.
- `_redirects` / `_headers` at the repo root are only for static previews: Cloudflare Pages / Netlify cannot run Flask, so deploy the full app rather than only `frontend/`.

See `bhoomi-backend/README.md`, `bhoomi-backend/API_DOCUMENTATION.md` and `bhoomi-backend/DATA_STORAGE.md` for details.

## How the frontend is organised

Each page in `frontend/` is an outline. A line such as `<!-- @include sections/app/footer.html -->` is replaced by that file when Flask serves the page (`bhoomi-backend/pages.py`). `python bhoomi-backend/pages.py dist` writes the finished pages to a folder.

| Folder in `assets/js` | What is inside |
|---|---|
| `data/` | Villages, places, crops, soils and seasons. |
| `app/` | Village search, crop match, results, weather, menu and start-up. |
| `planner/` | The weather planner, from climate data to the solver. |
| `features/` | Alerts, voice, language, offline cache, district heat, field notebook. |
| `map/` | `districts.js`: the 28 districts with headquarters and borders. `map.js`: the map itself. |
| `story/` | The four scroll pictures of the Story page. |
| `welcome/`, `guide/` | Kisan Bot's welcome scene and the guided tours. |
| `bot/` | The robot: `face.js` (expressions), `robot.js` (body, flight, being lifted), and how it behaves on each page. |
| `kisan/` | The chat page: conversation, soil scan and the sky behind it. |
| `greeting/` | The greeting after sign-in, the goodbye when signing out, and the sky they share. |
| `notifications/` | The Notifications page: bell, lanterns, list, and how it opens in its own tab. |
| `auth/` | The sign-in form, the bot beside it and the walk through the soil below it. |
| `landing/` | The story page before sign-in. |
| `effects/` | `text.js` (headings), `flowers.js` (3D flowers), `cinema.js` (bars, titles, crop reveal), `page-films.js` (films between pages). |
| `background/`, `footer/` | Moving air behind the pages; the night field, the team and the garden around their names. |

- **Edit the tours:** the steps are plain lists in `guide/story-tour.js` and `guide/app-tour.js`.
- **Greeting times:** the hours and the words are at the top of `shared/daytime.js`. It uses the clock of the visitor's own device.
- **Text lock:** `shared/no-copy.css` and `shared/no-copy.js` stop text being selected or copied. Typing boxes still work. Remove both from a page to unlock it.
- **Add a team member:** copy one `<li>` in `sections/app/team.html`.
- **Motion:** everything stops for the system setting "reduce motion", for the **Motion** button and in **Light** (see "The Speed option").
- **Smoothness:** `shared/pace.js` rests animations that are off the screen, keeps the effects canvases small, and lowers only the drawing resolution when a computer cannot keep up.
- **Map data:** district borders are joined from mandal boundaries published at github.com/datta07/INDIAN-SHAPEFILES; rivers are from Natural Earth. District changes follow the notification of 31 December 2025.
- **Fonts:** Anek Latin, Anek Telugu, Hind Guntur and IBM Plex Mono, all under the Open Font License, stored in `assets/fonts`.
