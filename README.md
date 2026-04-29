# The Economic Clarity

Student-run economics journal. A small Node/Express backend with a SQLite database, an admin dashboard, and real email notifications — wrapping the existing static site.

## What's included

- **Public site** (`/`, `/articles.html`, `/article.html?id=…`) — reads articles from the database
- **Article submission form** — validated server-side, saved to DB, emailed to the admin
- **Subscribe form** — saves emails to DB, pings the admin
- **Admin dashboard** (`/admin`) — password-protected; publish, list, and delete articles; view submissions
- **SQLite database** at `db/clarity.db` — persists across restarts
- **Rate limiting** on submit (5/min) and login (10 per 15 min)

## Setup (one-time)

1. **Install Node.js 18+** (check with `node -v`).
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Copy the env template and edit it:**
   ```bash
   cp .env.example .env
   ```
   Then open `.env` and set:
   - `ADMIN_USERNAME` + `ADMIN_PASSWORD` — your login for `/admin`.
   - `SESSION_SECRET` — any long random string. Generate one with:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - `ADMIN_EMAIL` — where submission / subscriber notifications go.
   - `SMTP_USER` + `SMTP_PASS` — see the "Email" section below.

4. **Run the server:**
   ```bash
   npm start
   ```
   Open <http://localhost:3000>. Admin panel: <http://localhost:3000/admin>.

## Email (Gmail, recommended)

Nodemailer is wired to use Gmail SMTP by default. To turn on real delivery:

1. Enable **2-Step Verification** on your Google account.
2. Go to <https://myaccount.google.com/apppasswords> and create a new app password (16 characters).
3. Put it in `.env`:
   ```
   SMTP_USER=ayaankhandelwal123@gmail.com
   SMTP_PASS=your-16-char-app-password
   ```
4. Restart the server.

**Until you set `SMTP_PASS`, emails are logged to the terminal instead of sent.** The server still works — submissions and subscribers are saved to the database regardless.

Want a different provider? Change `SMTP_HOST` / `SMTP_PORT` in `.env` — the code works with any SMTP server (SendGrid, Mailgun, Postmark, Resend over SMTP, etc.).

## How the admin works

- Go to `/admin`.
- Log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD` from `.env`.
- A signed session cookie keeps you logged in for 7 days.
- **Publish** tab → writes a new article to the DB, appears instantly on `/articles.html`.
- **Articles** tab → list + delete.
- **Submissions** tab → all form submissions (also mirrored to your email).

Your password is hashed with bcrypt in memory at startup — it's never stored in the DB. Only the hash is compared against, using a timing-safe check.

## File layout

```
.
├── server.js              ← Express app (API + auth + mail + static)
├── package.json
├── .env.example           ← template; copy to .env
├── .gitignore
├── public/                ← served publicly
│   ├── index.html         ← homepage + submit + subscribe
│   ├── articles.html      ← archive (fetches /api/articles)
│   ├── article.html       ← detail view
│   └── admin.html         ← login + dashboard
└── db/
    └── clarity.db         ← SQLite (created on first run; gitignored)
```

Anything outside `public/` — including `server.js`, `.env`, and the database — is **not** reachable over HTTP.

## API reference

Public:
- `GET  /api/articles`           → list articles
- `GET  /api/articles/:id`       → single article (full content)
- `POST /api/submit`             → create a submission (rate-limited)
- `POST /api/subscribe`          → add a subscriber (rate-limited)

Admin (session cookie required):
- `POST   /api/admin/login`           → sets session cookie
- `POST   /api/admin/logout`          → clears cookie
- `GET    /api/admin/me`              → `{ authenticated: bool }`
- `POST   /api/admin/articles`        → create article
- `DELETE /api/admin/articles/:id`    → delete
- `GET    /api/admin/submissions`     → list submissions

## Production notes

- Set `NODE_ENV=production` in your environment — this flips the session cookie to `Secure` (HTTPS-only).
- Put the server behind a reverse proxy (nginx, Caddy) that terminates TLS.
- Back up `db/clarity.db` (it's just a file; `cp` works).
- `better-sqlite3` requires native compilation. If you redeploy on a different OS/arch, run `npm rebuild better-sqlite3` or reinstall.

## Development

```bash
npm run dev     # node --watch server.js — restarts on file save
```

## Pre-deployment checklist

Run through this before going live:

1. **Set a strong `ADMIN_PASSWORD`** in `.env`. The current value is a placeholder.
2. **Confirm `SESSION_SECRET`** is the long random string (already regenerated).
3. **Set `SMTP_PASS`** to a Gmail app password (16 chars, no spaces) so submissions
   actually arrive in your inbox. Without it, the server still saves submissions to
   the DB and shows them in `/admin → Submissions`, but no email is sent.
4. **Set `NODE_ENV=production`** in the host's environment so the session cookie
   becomes `Secure` (HTTPS-only).
5. **Run behind HTTPS** (Caddy/nginx/Cloudflare). Forward `X-Forwarded-*` headers —
   `app.set('trust proxy', 1)` is already on.
6. **Keep `db/clarity.db` outside any reset/redeploy step.** It's just a file;
   back it up with `cp` or rsync.
7. After redeploying on a new OS/arch, run `npm rebuild better-sqlite3`.

Smoke test once live:

- `GET /` loads, hero card shows latest article (or fallback copy if DB is empty)
- `GET /articles.html` renders cards from `/api/articles`
- `GET /admin` → log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`
- Publish an article → it appears immediately on `/articles.html`
- Delete an article → it disappears from `/articles.html`
- Submit the homepage form → row in `/admin → Submissions` AND email arrives
- Subscribe with an email → email arrives
