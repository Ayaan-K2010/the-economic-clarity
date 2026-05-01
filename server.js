'use strict';

require('dotenv').config();

const express = require('express');
const { createClient } = require('@libsql/client');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

// ──────────────────────────────────────────────────────────────
// Config
// ──────────────────────────────────────────────────────────────
const PORT            = Number(process.env.PORT || 3000);
const ADMIN_USERNAME  = process.env.ADMIN_USERNAME  || 'admin';
const ADMIN_PASSWORD  = process.env.ADMIN_PASSWORD  || '';
const ADMIN_EMAIL     = process.env.ADMIN_EMAIL     || 'ayaankhandelwal123@gmail.com';
const SESSION_SECRET  = process.env.SESSION_SECRET  || crypto.randomBytes(32).toString('hex');
const SMTP_HOST       = process.env.SMTP_HOST       || 'smtp.gmail.com';
const SMTP_PORT       = Number(process.env.SMTP_PORT || 465);
const SMTP_USER       = process.env.SMTP_USER       || '';
const SMTP_PASS       = process.env.SMTP_PASS       || '';
const NODE_ENV        = process.env.NODE_ENV        || 'development';

if (!ADMIN_PASSWORD) {
	console.warn('⚠️  ADMIN_PASSWORD is not set in .env — admin login is disabled.');
}
const ADMIN_PASSWORD_HASH = ADMIN_PASSWORD ? bcrypt.hashSync(ADMIN_PASSWORD, 10) : null;

// ──────────────────────────────────────────────────────────────
// Database (Turso / libsql; falls back to a local file in dev)
// ──────────────────────────────────────────────────────────────
const DB_DIR  = path.join(__dirname, 'db');
const DB_PATH = path.join(DB_DIR, 'clarity.db');
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

// Trim because env-var paste often includes trailing whitespace or newlines.
const TURSO_URL   = (process.env.TURSO_DATABASE_URL || '').trim();
const TURSO_TOKEN = (process.env.TURSO_AUTH_TOKEN   || '').trim();
const dbUrl       = TURSO_URL || `file:${DB_PATH}`;
if (TURSO_URL) {
	console.log(`🗄️  Using Turso DB at ${TURSO_URL.replace(/\/\/[^@]+@/, '//***@')}`);
	console.log(`   (token length: ${TURSO_TOKEN.length} chars — Turso tokens are ~200+ chars; if much shorter, your token was truncated)`);
} else {
	console.log(`🗄️  Using local SQLite file at ${DB_PATH}`);
}

const db = createClient({
	url: dbUrl,
	authToken: TURSO_TOKEN || undefined,
});

// Convert a libsql ResultSet into an array of plain JSON-friendly objects.
function rows(result) {
	const cols = result.columns;
	return result.rows.map(r => {
		const o = {};
		for (const c of cols) o[c] = r[c];
		return o;
	});
}

async function initSchema() {
	await db.batch([
		`CREATE TABLE IF NOT EXISTS articles (
			id         TEXT PRIMARY KEY,
			title      TEXT NOT NULL,
			author     TEXT NOT NULL,
			excerpt    TEXT NOT NULL,
			category   TEXT NOT NULL,
			readtime   TEXT NOT NULL,
			content    TEXT NOT NULL,
			image_url  TEXT,
			created_at TEXT NOT NULL DEFAULT (datetime('now'))
		)`,
		`CREATE TABLE IF NOT EXISTS submissions (
			id            TEXT PRIMARY KEY,
			name          TEXT NOT NULL,
			email         TEXT NOT NULL,
			school        TEXT,
			article_title TEXT NOT NULL,
			topic         TEXT,
			abstract      TEXT,
			created_at    TEXT NOT NULL DEFAULT (datetime('now'))
		)`,
		`CREATE TABLE IF NOT EXISTS subscribers (
			email      TEXT PRIMARY KEY,
			name       TEXT,
			created_at TEXT NOT NULL DEFAULT (datetime('now'))
		)`,
	], 'write');

	// Migration: add `name` column to subscriber tables created before it existed.
	const cols = rows(await db.execute(`PRAGMA table_info(subscribers)`)).map(c => c.name);
	if (!cols.includes('name')) {
		await db.execute(`ALTER TABLE subscribers ADD COLUMN name TEXT`);
	}
}

// ──────────────────────────────────────────────────────────────
// Mail transporter (falls back to console-log if SMTP unset)
// ──────────────────────────────────────────────────────────────
let mailer;
let mailConfigured = false;
if (SMTP_USER && SMTP_PASS) {
	mailer = nodemailer.createTransport({
		host: SMTP_HOST,
		port: SMTP_PORT,
		secure: SMTP_PORT === 465,
		auth: { user: SMTP_USER, pass: SMTP_PASS },
		// Fail fast if Gmail rejects creds or the network is slow,
		// instead of letting requests hang for 60+ seconds.
		connectionTimeout: 10_000,
		greetingTimeout:   10_000,
		socketTimeout:     15_000,
	});
	mailConfigured = true;
	console.log(`📧 SMTP configured via ${SMTP_HOST}:${SMTP_PORT}`);
} else {
	mailer = nodemailer.createTransport({ jsonTransport: true });
	console.warn('⚠️  SMTP_USER/SMTP_PASS not set — emails are logged to stdout, not delivered.');
}

async function sendAdminMail({ subject, text, replyTo }) {
	const from = SMTP_USER
		? `"The Economic Clarity" <${SMTP_USER}>`
		: `"The Economic Clarity" <no-reply@localhost>`;
	const info = await mailer.sendMail({ from, to: ADMIN_EMAIL, replyTo, subject, text });
	if (!mailConfigured) {
		console.log('─── FAKE MAIL (SMTP not configured) ───');
		console.log('to:', ADMIN_EMAIL);
		console.log('subject:', subject);
		console.log(text);
		console.log('───────────────────────────────────────');
	}
	return info;
}

// ──────────────────────────────────────────────────────────────
// Signed-cookie session (single flag: is-admin)
// ──────────────────────────────────────────────────────────────
function sign(value) {
	const mac = crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
	return `${value}.${mac}`;
}
function verify(signed) {
	if (!signed || typeof signed !== 'string') return null;
	const idx = signed.lastIndexOf('.');
	if (idx <= 0) return null;
	const value = signed.slice(0, idx);
	const mac   = signed.slice(idx + 1);
	const expected = crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
	const a = Buffer.from(mac, 'hex');
	const b = Buffer.from(expected, 'hex');
	if (a.length !== b.length) return null;
	return crypto.timingSafeEqual(a, b) ? value : null;
}

// ──────────────────────────────────────────────────────────────
// App
// ──────────────────────────────────────────────────────────────
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Static site (public/ only — server.js, .env, db/ stay private)
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

// Rate limits
const submitLimiter = rateLimit({ windowMs: 60 * 1000,      max: 5,  standardHeaders: true, legacyHeaders: false });
const loginLimiter  = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false });

function requireAdmin(req, res, next) {
	const v = verify(req.cookies.session);
	if (v !== 'admin') return res.status(401).json({ error: 'unauthorized' });
	next();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CATEGORIES = new Set([
	'Personal Finance',
	'Markets & Analysis',
	'Economic Policy',
	'Behavioral Economics',
	'International Economics',
	'Other',
]);

// ──────────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────────
app.get('/api/articles', async (_req, res) => {
	const result = await db.execute(`
		SELECT id, title, author, excerpt, category, readtime, image_url, created_at
		FROM articles ORDER BY created_at DESC
	`);
	res.json(rows(result));
});

app.get('/api/articles/:id', async (req, res) => {
	const result = await db.execute({
		sql: 'SELECT * FROM articles WHERE id = ?',
		args: [req.params.id],
	});
	const a = rows(result)[0];
	if (!a) return res.status(404).json({ error: 'not_found' });
	res.json(a);
});

app.post('/api/submit', submitLimiter, async (req, res) => {
	const body = req.body || {};
	const name          = String(body.name          || '').trim();
	const email         = String(body.email         || '').trim();
	const school        = String(body.school        || '').trim();
	const article_title = String(body.article_title || '').trim();
	const topic         = String(body.topic         || '').trim();
	const abstract      = String(body.abstract      || '').trim();

	const errs = [];
	if (!name  || name.length  > 200) errs.push('name');
	if (!email || email.length > 200 || !EMAIL_RE.test(email)) errs.push('email');
	if (school && school.length > 200) errs.push('school');
	if (!article_title || article_title.length > 500) errs.push('article_title');
	if (topic && topic.length > 100)   errs.push('topic');
	if (abstract && abstract.length > 5000) errs.push('abstract');
	if (errs.length) return res.status(400).json({ error: 'invalid', fields: errs });

	const id = 's_' + crypto.randomBytes(8).toString('hex');
	await db.execute({
		sql: `INSERT INTO submissions (id, name, email, school, article_title, topic, abstract)
		      VALUES (?, ?, ?, ?, ?, ?, ?)`,
		args: [id, name, email, school, article_title, topic, abstract],
	});

	const text = [
		'New article submission via the website.',
		'',
		`Name:    ${name}`,
		`Email:   ${email}`,
		`School:  ${school || '—'}`,
		`Title:   ${article_title}`,
		`Topic:   ${topic  || '—'}`,
		'',
		'— Abstract —',
		abstract || '(none)',
		'',
		`(submission id: ${id})`,
	].join('\n');

	// Save first, respond immediately, send mail in the background.
	// Mail failure does NOT fail the request — the row is already in the DB
	// and visible in /admin → Submissions.
	res.json({ ok: true, id });
	sendAdminMail({ subject: `[Clarity] Submission: ${article_title}`, replyTo: email, text })
		.catch(e => console.error('submit mail failed:', e.message));
});

app.post('/api/subscribe', submitLimiter, async (req, res) => {
	const body  = req.body || {};
	const email = String(body.email || '').trim().toLowerCase();
	const name  = String(body.name  || '').trim();
	if (!email || email.length > 200 || !EMAIL_RE.test(email)) {
		return res.status(400).json({ error: 'invalid_email' });
	}
	if (name.length > 200) {
		return res.status(400).json({ error: 'invalid_name' });
	}
	// Upsert: insert if new, update name if it changed for an existing email.
	await db.execute({
		sql: `INSERT INTO subscribers (email, name) VALUES (?, ?)
		      ON CONFLICT(email) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), subscribers.name)`,
		args: [email, name || null],
	});
	// Respond immediately; send mail in the background.
	res.json({ ok: true });
	sendAdminMail({
		subject: '[Clarity] New subscriber',
		text: `New subscriber:\nName:  ${name || '—'}\nEmail: ${email}`,
	}).catch(e => console.error('subscribe mail failed:', e.message));
});

// ──────────────────────────────────────────────────────────────
// Admin API
// ──────────────────────────────────────────────────────────────
app.post('/api/admin/login', loginLimiter, async (req, res) => {
	const { username, password } = req.body || {};
	if (!ADMIN_PASSWORD_HASH) return res.status(500).json({ error: 'admin_not_configured' });
	const userOk = String(username || '') === ADMIN_USERNAME;
	const passOk = await bcrypt.compare(String(password || ''), ADMIN_PASSWORD_HASH);
	if (!userOk || !passOk) return res.status(401).json({ error: 'invalid_credentials' });
	res.cookie('session', sign('admin'), {
		httpOnly: true,
		sameSite: 'lax',
		secure: NODE_ENV === 'production',
		maxAge: 7 * 24 * 60 * 60 * 1000,
	});
	res.json({ ok: true });
});

app.post('/api/admin/logout', (_req, res) => {
	res.clearCookie('session');
	res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
	res.json({ authenticated: verify(req.cookies.session) === 'admin' });
});

app.post('/api/admin/articles', requireAdmin, async (req, res) => {
	const body = req.body || {};
	const title     = String(body.title     || '').trim();
	const author    = String(body.author    || '').trim();
	const excerpt   = String(body.excerpt   || '').trim();
	const category  = String(body.category  || '').trim();
	const readtime  = String(body.readtime  || '').trim();
	const content   = String(body.content   || '').trim();
	const image_url = String(body.image_url || '').trim() || null;

	const errs = [];
	if (!title    || title.length    > 500)   errs.push('title');
	if (!author   || author.length   > 200)   errs.push('author');
	if (!excerpt  || excerpt.length  > 1000)  errs.push('excerpt');
	if (!category || !CATEGORIES.has(category)) errs.push('category');
	if (!readtime || readtime.length > 50)    errs.push('readtime');
	if (!content  || content.length  > 200000) errs.push('content');
	if (image_url && image_url.length > 1000) errs.push('image_url');
	if (errs.length) return res.status(400).json({ error: 'invalid', fields: errs });

	const id = 'a_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex');
	await db.execute({
		sql: `INSERT INTO articles (id, title, author, excerpt, category, readtime, content, image_url)
		      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		args: [id, title, author, excerpt, category, readtime, content, image_url],
	});
	const fetched = rows(await db.execute({
		sql: 'SELECT * FROM articles WHERE id = ?',
		args: [id],
	}))[0];
	res.json(fetched);
});

app.delete('/api/admin/articles/:id', requireAdmin, async (req, res) => {
	const info = await db.execute({
		sql: 'DELETE FROM articles WHERE id = ?',
		args: [req.params.id],
	});
	if (info.rowsAffected === 0) return res.status(404).json({ error: 'not_found' });
	res.json({ ok: true });
});

app.get('/api/admin/submissions', requireAdmin, async (_req, res) => {
	const result = await db.execute('SELECT * FROM submissions ORDER BY created_at DESC');
	res.json(rows(result));
});

app.get('/api/admin/subscribers', requireAdmin, async (_req, res) => {
	const result = await db.execute('SELECT email, name, created_at FROM subscribers ORDER BY created_at DESC');
	res.json(rows(result));
});

// ──────────────────────────────────────────────────────────────
// 404 JSON for unknown /api routes
// ──────────────────────────────────────────────────────────────
app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

(async () => {
	try {
		await initSchema();
	} catch (e) {
		console.error('❌ DB init failed:', e.message);
		process.exit(1);
	}
	app.listen(PORT, () => {
		console.log(`✓ The Economic Clarity running at http://localhost:${PORT}`);
		console.log(`  admin panel → http://localhost:${PORT}/admin`);
	});
})();
