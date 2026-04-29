# The Economic Clarity — Admin Manual

Everything you can do as the site owner, in one place. Read top-to-bottom once;
after that, use the table of contents.

- [1. Starting and stopping the site](#1-starting-and-stopping-the-site)
- [2. Logging in](#2-logging-in)
- [3. The dashboard at a glance](#3-the-dashboard-at-a-glance)
- [4. Publishing an article](#4-publishing-an-article)
- [5. Categories — what's valid and where they show up](#5-categories--whats-valid-and-where-they-show-up)
- [6. Editing or replacing an article](#6-editing-or-replacing-an-article)
- [7. Deleting an article](#7-deleting-an-article)
- [8. Reading submissions (people pitching articles)](#8-reading-submissions-people-pitching-articles)
- [9. Reading subscribers (newsletter signups)](#9-reading-subscribers-newsletter-signups)
- [10. Email notifications](#10-email-notifications)
- [11. Backing up the database](#11-backing-up-the-database)
- [12. Changing your password / username](#12-changing-your-password--username)
- [13. Common problems and fixes](#13-common-problems-and-fixes)
- [14. The full tour: what every file is for](#14-the-full-tour-what-every-file-is-for)

---

## 1. Starting and stopping the site

The whole site is one Node process. From the project folder
(`the-economic-clarity-real`):

**Start it:**
```bash
npm start
```
You'll see:
```
✓ The Economic Clarity running at http://localhost:3000
  admin panel → http://localhost:3000/admin
```

**Stop it:** Ctrl-C in the same terminal. Stopping the server takes the public
site down too — but only for the moment. The database and all your articles are
safe; they're stored in a file (`db/clarity.db`), not in memory.

**Auto-restart while editing code:**
```bash
npm run dev
```
Restarts on every file save. Use this only when changing the code itself, not
for normal day-to-day publishing.

---

## 2. Logging in

1. Open <http://localhost:3000/admin> in any browser.
2. Username: `admin`
3. Password: `clarity123` (whatever is set as `ADMIN_PASSWORD` in `.env`)

A signed cookie keeps you logged in for **7 days**. If you clear cookies, sign
in again. Click **Logout** in the top-right to end the session early.

**Lockout protection.** 10 failed login attempts in 15 minutes locks you out
from your IP for the rest of the window. Just wait it out.

---

## 3. The dashboard at a glance

Four tabs across the top:

| Tab | What it shows | What you do here |
|---|---|---|
| **Publish** | Empty form | Write a new article and put it live |
| **Articles** | Every article in the archive | Review and **delete** |
| **Submissions** | Every pitch sent through the public submit form | Read and reply (via your email client) |
| **Subscribers** | Every email signed up for the newsletter | Read and export |

The data on every tab is loaded fresh each time you click it, so what you see
is always current.

---

## 4. Publishing an article

Click the **Publish** tab. Fill in every field except *Image URL* (optional),
then click **Publish to Archive →**.

| Field | What it's for | Limits | Example |
|---|---|---|---|
| **Article Title** | Big headline on the article page and on the archive card | up to 500 chars | `The Real Cost of Student Debt` |
| **Author Name** | Byline shown under the title | up to 200 chars | `A. Khandelwal` |
| **Short Excerpt** | The 1–2-sentence preview shown on the archive grid | up to 1,000 chars | `Why compounding interest reshapes a generation's balance sheet.` |
| **Category** | One of 6 fixed options — see [section 5](#5-categories--whats-valid-and-where-they-show-up) | must be one from the list | `Personal Finance` |
| **Read Time** | Free-form label shown under the title | up to 50 chars | `7 min read` |
| **Image URL** | *(optional)* Header image for the article | valid URL, up to 1,000 chars | `https://images.example.com/cover.jpg` |
| **Full Article Content** | The body copy. **Separate paragraphs with one blank line.** | up to 200,000 chars | (see below) |

**How paragraphs work.** The article page treats your content like Markdown's
double-newline rule: every blank line starts a new `<p>`. Single newlines inside
a paragraph become `<br>`. So this input:

```
Student debt has crossed $1.7 trillion.

This article unpacks how compounding interest, deferment policies, and an
opaque servicing industry transform a moderate borrowing decision at 18 into
a defining financial weight at 28.

The takeaway: most of the damage is structural, not behavioral.
```

renders as three properly spaced paragraphs, with a drop-cap on the first one.

**After clicking Publish:**
- Success: green confirmation banner, form resets, the article is live at
  `/articles.html` and visible in the **Articles** tab.
- Validation error: a red banner tells you which fields failed (`fields:
  category, readtime`).
- Lost session: you'll be bounced to the login screen — sign back in and
  re-publish.

---

## 5. Categories — what's valid and where they show up

There are exactly six categories. The dropdown enforces them, and the server
re-validates server-side, so nothing else can sneak in.

1. Personal Finance
2. Markets & Analysis
3. Economic Policy
4. Behavioral Economics
5. International Economics
6. Other

**Where each category appears:**
- On `/articles.html`, the filter bar at the top lets readers click any
  category and only see articles in it. ("All" shows everything.)
- The *Other* category is intentionally not in the filter bar — articles
  marked *Other* still appear under "All", just not under their own button.
  Use it for one-offs that don't fit the five main pillars.
- The category is also shown as a small tag on every article card and at the
  top of every article page.

**Want to change the list?** Edit `CATEGORIES` in `server.js` (around line
150) and the dropdowns in both `public/admin.html` and `public/index.html`,
then restart. Existing articles in a removed category will still display,
just won't filter.

---

## 6. Editing or replacing an article

There's no in-place edit button. The clean way to fix an article is:

1. Open the **Articles** tab.
2. Find the row, copy the body text out of the article's public page if you
   don't have the original.
3. Click **Delete** on the row.
4. Switch to **Publish**, paste the corrected version, click **Publish to
   Archive**.

The new article gets a new ID and a fresh `created_at` timestamp, so it'll
appear at the top of the archive. (If preserving the timestamp matters, you
can edit the row directly in SQLite — see [section 11](#11-backing-up-the-database)
for the command — but for normal use, just republish.)

---

## 7. Deleting an article

In the **Articles** tab, click **Delete** on any row. A browser confirm
prompt asks you to confirm. After confirmation:

- The row disappears from the admin list.
- It disappears from `/articles.html` immediately.
- The detail URL (`/article.html?id=…`) returns "Article not found."
- The `articles` row in `db/clarity.db` is removed for real.

**This cannot be undone.** If you delete by mistake, restore from your most
recent DB backup ([section 11](#11-backing-up-the-database)).

The site stays online during all of this — deletes are a single SQL statement
against the local DB file, no restart needed, no other readers are affected.

---

## 8. Reading submissions (people pitching articles)

When someone fills out the homepage submission form, three things happen:

1. A row goes into the `submissions` table in `db/clarity.db`.
2. An email goes to `ADMIN_EMAIL` (the address in `.env`) with all the details
   — *only* if `SMTP_PASS` is configured. Otherwise the email is just logged
   to the terminal.
3. The pitch shows up in the **Submissions** tab on the admin dashboard.

Each row shows:
- Article title (the proposed headline)
- Submitter's name and email
- School (optional)
- Topic / category they picked (optional)
- The full abstract
- Date received

To reply, copy the email address and write to them from your normal mail
client. The site doesn't have a "reply" feature — keep the conversation in
your inbox.

To delete spam submissions, open SQLite directly:
```bash
sqlite3 db/clarity.db "DELETE FROM submissions WHERE id = 's_xxxxxxxxxxxx';"
```

---

## 9. Reading subscribers (newsletter signups)

The **Subscribers** tab shows everyone who's submitted the bottom-of-homepage
subscribe form, newest first. Each row shows their name (if they gave one),
email, and signup date.

**Export the list** to a file (e.g. for sending a newsletter from another
tool):
```bash
sqlite3 -header -csv db/clarity.db \
  "SELECT name, email, created_at FROM subscribers ORDER BY created_at DESC;" \
  > subscribers.csv
```

Open that CSV in any spreadsheet or paste it into Mailchimp / Buttondown /
Substack / etc.

**Remove a subscriber** (an unsubscribe request, say):
```bash
sqlite3 db/clarity.db "DELETE FROM subscribers WHERE email = 'them@example.com';"
```

---

## 10. Email notifications

Two things send mail:
- A new article submission → "New submission: \<title\>" with full details, the
  submitter's email as `Reply-To`.
- A new newsletter subscriber → "New subscriber" with name + email.

Both go to `ADMIN_EMAIL` from `.env`. By default that's
`ayaankhandelwal123@gmail.com`.

**Without an SMTP password, no real mail is sent — but submissions are still
saved to the DB.** To actually receive emails:

1. Turn on 2-Step Verification on your Google account.
2. Go to <https://myaccount.google.com/apppasswords>, pick "Mail / Other", get
   a 16-character app password.
3. In `.env`:
   ```
   SMTP_USER=ayaankhandelwal123@gmail.com
   SMTP_PASS=that16characterpassword
   ```
4. Restart the server (Ctrl-C, then `npm start`).

You'll see `📧 SMTP configured via smtp.gmail.com:465` on startup if it
worked.

To test it without filling out the form, while logged in:
```bash
curl -X POST -H 'Content-Type: application/json' \
  -d '{"name":"Test","email":"you@example.com","article_title":"Test"}' \
  http://localhost:3000/api/submit
```
Check your inbox.

---

## 11. Backing up the database

The whole site's data is one file: `db/clarity.db`. Two transient files
(`.db-shm`, `.db-wal`) sit beside it — those are SQLite's write-ahead log;
they get folded back into the main file on a clean shutdown.

**Quick local backup:**
```bash
cp db/clarity.db db/clarity.backup.$(date +%Y%m%d).db
```

You can run that while the server is up — SQLite handles concurrent reads
fine.

**Inspect data directly** (read-only, won't damage anything):
```bash
sqlite3 db/clarity.db
```
At the prompt:
```
.tables                     -- list tables
.schema articles            -- show columns
SELECT * FROM articles;
SELECT * FROM submissions ORDER BY created_at DESC LIMIT 10;
SELECT * FROM subscribers;
.quit
```

**Edit data directly** (powerful, easy to break things — back up first):
```sql
UPDATE articles SET title = 'New Title' WHERE id = 'a_xxxxxxxx';
DELETE FROM submissions WHERE created_at < '2025-01-01';
```

**Restore from a backup:**
1. Stop the server.
2. `cp db/clarity.backup.20260101.db db/clarity.db`
3. Start the server.

---

## 12. Changing your password / username

Open `.env` in the project root and edit:
```
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your-new-password-here
```
Save, then restart the server. Old sessions are invalidated on next request.

The password is **never stored on disk** — at startup it's hashed with bcrypt
into memory, and only the hash is compared (with a timing-safe check) on each
login.

**If you lock yourself out**, you have full filesystem access — just edit
`.env` and restart.

---

## 13. Common problems and fixes

**"I published an article but it's not showing on `/articles.html`."**
Hard-refresh the page (Cmd-Shift-R / Ctrl-F5). The browser may be caching the
old API response. If a category filter is active, the article only shows
under its own category and "All".

**"The Submit form on the homepage said it was rate-limited."**
The public site limits anyone to 5 submissions per minute per IP. Wait a
minute. (You're never affected by this on the admin side.)

**"I can't log in even with the right password."**
- Check that you're using the exact password from `.env` (no trailing
  spaces).
- If you see *"Admin password not configured on the server"*, it means
  `ADMIN_PASSWORD` is empty — set it.
- If it says *"Too many login attempts"*, wait 15 minutes.

**"The site is down."**
Run `npm start` from the project folder. If the server complains the port is
in use, find what's holding it: `lsof -i :3000`, then kill the process. If
it complains about `better-sqlite3`, run `npm rebuild better-sqlite3`.

**"Submissions aren't arriving in my email."**
You haven't set `SMTP_PASS`. See [section 10](#10-email-notifications). The
submissions are still in the DB — open the **Submissions** tab to read them.

**"I changed something in `server.js` and now the site won't start."**
The error in the terminal will tell you the exact line. Revert the change
or fix it. There's no auto-recovery — it's just a Node process.

**"`npm start` says EADDRINUSE: address already in use :::3000".**
Another copy of the server is already running. Either use it, or:
```bash
lsof -iTCP:3000 -sTCP:LISTEN -n -P
kill <pid-from-above>
```

---

## 14. The full tour: what every file is for

```
the-economic-clarity-real/
├── server.js          ← the entire backend: routes, DB, auth, email
├── package.json       ← Node dependencies (don't edit by hand)
├── .env               ← your settings: password, secret, SMTP creds
├── .env.example       ← template for whoever else clones this
├── README.md          ← high-level overview + deploy checklist
├── ADMIN_GUIDE.md     ← (this file)
├── public/            ← every page the public can see
│   ├── index.html     ← homepage (mission, submit, subscribe, hero)
│   ├── articles.html  ← /articles — the archive grid + filters
│   ├── article.html   ← /article.html?id=… — single article view
│   └── admin.html     ← /admin — the dashboard you're using
└── db/
    └── clarity.db     ← all articles, submissions, subscribers
```

You only ever need to touch:
- **`.env`** — to change your password, secret, or email setup.
- **`db/clarity.db`** — only via the admin UI or the `sqlite3` CLI; never edit
  by hand in a text editor.

Everything else changes only when you (or a developer) update the codebase.

---

*Last updated: 2026. Keep this file in the project so you (or anyone helping
you maintain the site) can find it.*
