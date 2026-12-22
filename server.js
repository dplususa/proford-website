'use strict';
/*
 * Proford Enterprise LLC website + content manager.
 * Public site:  GET /            (rendered from data/content.json)
 * Admin panel:  GET /admin       (login required)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const ejs = require('ejs');
const multer = require('multer');
const bcrypt = require('bcryptjs');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const CONTENT_FILE = path.join(DATA_DIR, 'content.json');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const SESSION_HOURS = 12;

for (const d of [DATA_DIR, UPLOAD_DIR, BACKUP_DIR]) fs.mkdirSync(d, { recursive: true });

// ---------- small JSON store helpers ----------
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJSON(file, data) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

if (!fs.existsSync(CONTENT_FILE)) {
  fs.copyFileSync(path.join(__dirname, 'data-default', 'content.json'), CONTENT_FILE);
  console.log('Created', CONTENT_FILE, 'from the default content.');
}
if (!fs.existsSync(LEADS_FILE)) writeJSON(LEADS_FILE, []);

let content = readJSON(CONTENT_FILE, null);
if (!content) throw new Error('data/content.json is not valid JSON');
let version = Date.now().toString(36);

// ---------- admin account ----------
let admin = readJSON(ADMIN_FILE, null);
if (!admin) {
  const user = process.env.ADMIN_USER || 'admin';
  let pass = process.env.ADMIN_PASSWORD;
  if (!pass) {
    pass = crypto.randomBytes(9).toString('base64url');
    console.log('\n  No ADMIN_PASSWORD set. Generated admin login ->  user: ' + user + '   password: ' + pass + '\n');
  }
  admin = { user, hash: bcrypt.hashSync(pass, 12) };
  writeJSON(ADMIN_FILE, admin);
}

// ---------- sessions & rate limits (in memory) ----------
const sessions = new Map();
function newSession() {
  const id = crypto.randomBytes(32).toString('hex');
  sessions.set(id, Date.now() + SESSION_HOURS * 3600e3);
  return id;
}
function getCookie(req, name) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}
function isAuthed(req) {
  const id = getCookie(req, 'pf_sid');
  const exp = id && sessions.get(id);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(id); return false; }
  return true;
}
function limiter(max, windowMs) {
  const hits = new Map();
  return function (key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter(t => now - t < windowMs);
    list.push(now);
    hits.set(key, list);
    if (hits.size > 5000) hits.clear();
    return list.length > max;
  };
}
const loginLimited = limiter(8, 15 * 60e3);
const contactLimited = limiter(10, 60 * 60e3);

// ---------- app ----------
const app = express();
app.set('trust proxy', 'loopback, uniquelocal'); // Nginx on the host, via Docker's bridge
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const template = path.join(__dirname, 'views', 'index.ejs');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
let cachedHtml = null;
async function renderSite() {
  if (!cachedHtml) cachedHtml = await ejs.renderFile(template, { content, version, esc }, { cache: true });
  return cachedHtml;
}

app.get(['/', '/index.html'], async (req, res, next) => {
  try { res.type('html').send(await renderSite()); } catch (e) { next(e); }
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d', index: false }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));

// ---------- public contact endpoint ----------
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
app.post('/api/contact', express.json({ limit: '20kb' }), (req, res) => {
  const b = req.body || {};
  if (b._honey) return res.json({ ok: true });
  if (contactLimited(req.ip)) return res.status(429).json({ ok: false, error: 'Too many requests' });
  const lead = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    name: clean(b.name, 120),
    phone: clean(b.phone, 40),
    email: clean(b.email, 160),
    service: clean(b.service, 120),
    message: clean(b.message, 5000),
    status: 'new'
  };
  if (!lead.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email) || !lead.message) {
    return res.status(400).json({ ok: false, error: 'Missing fields' });
  }
  const leads = readJSON(LEADS_FILE, []);
  leads.unshift(lead);
  writeJSON(LEADS_FILE, leads.slice(0, 5000));
  res.json({ ok: true });
});

// ---------- admin ----------
app.get('/admin', (req, res, next) => (req.path === '/admin' ? res.redirect('/admin/') : next()));
app.use('/admin', (req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Frame-Options', 'DENY'); next(); });
app.use('/admin', express.static(path.join(__dirname, 'admin'), { index: 'index.html' }));

const api = express.Router();
api.use(express.json({ limit: '2mb' }));
// CSRF guard: every admin API call must come from our own admin script.
api.use((req, res, next) => {
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'proford-admin') return res.status(403).json({ error: 'Forbidden' });
  next();
});

function cookie(res, value, maxAgeSec, req) {
  const parts = ['pf_sid=' + value, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=' + maxAgeSec];
  if (req.secure) parts.push('Secure');
  res.set('Set-Cookie', parts.join('; '));
}

api.post('/login', (req, res) => {
  if (loginLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const { user, password } = req.body || {};
  const ok = typeof user === 'string' && typeof password === 'string' &&
    user.trim().toLowerCase() === admin.user.toLowerCase() && bcrypt.compareSync(password, admin.hash);
  if (!ok) return res.status(401).json({ error: 'Wrong username or password.' });
  cookie(res, newSession(), SESSION_HOURS * 3600, req);
  res.json({ ok: true });
});
api.post('/logout', (req, res) => {
  const id = getCookie(req, 'pf_sid');
  if (id) sessions.delete(id);
  cookie(res, '', 0, req);
  res.json({ ok: true });
});
api.get('/session', (req, res) => res.json({ authed: isAuthed(req), user: isAuthed(req) ? admin.user : null }));

api.use((req, res, next) => (isAuthed(req) ? next() : res.status(401).json({ error: 'Please log in again.' })));

api.get('/content', (req, res) => res.json(content));

function validContent(c) {
  const need = ['seo', 'company', 'hero', 'about', 'band', 'services', 'process', 'offer', 'contact', 'footer'];
  return c && typeof c === 'object' && need.every(k => c[k] && typeof c[k] === 'object') &&
    Array.isArray(c.services.items) && Array.isArray(c.company.phones) && Array.isArray(c.company.addressLines);
}
api.put('/content', async (req, res) => {
  const next = req.body;
  if (!validContent(next)) return res.status(400).json({ error: 'Content is incomplete.' });
  if (next.footer.creditUrl && !/^https?:\/\//i.test(next.footer.creditUrl)) next.footer.creditUrl = 'https://' + next.footer.creditUrl;
  const previous = content;
  try {
    content = next; cachedHtml = null; version = Date.now().toString(36);
    ejs.clearCache();
    await renderSite(); // make sure the page still renders before saving
  } catch (e) {
    content = previous; cachedHtml = null;
    return res.status(400).json({ error: 'The page could not be built with these changes: ' + e.message });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(CONTENT_FILE, path.join(BACKUP_DIR, 'content-' + stamp + '.json'));
  const backups = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('content-')).sort();
  backups.slice(0, Math.max(0, backups.length - 30)).forEach(f => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  writeJSON(CONTENT_FILE, content);
  res.json({ ok: true });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[file.mimetype];
      const base = path.parse(file.originalname).name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';
      cb(null, base + '-' + crypto.randomBytes(4).toString('hex') + ext);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype))
});
api.post('/upload', (req, res) => {
  upload.single('image')(req, res, err => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Image is larger than 8 MB.' : 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'Please choose a JPG, PNG, WebP or GIF image.' });
    res.json({ url: '/uploads/' + req.file.filename });
  });
});

api.get('/leads', (req, res) => res.json(readJSON(LEADS_FILE, [])));
api.patch('/leads/:id', (req, res) => {
  const leads = readJSON(LEADS_FILE, []);
  const lead = leads.find(l => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: 'Not found' });
  if (['new', 'contacted', 'done'].includes(req.body.status)) lead.status = req.body.status;
  if (typeof req.body.notes === 'string') lead.notes = req.body.notes.slice(0, 2000);
  writeJSON(LEADS_FILE, leads);
  res.json(lead);
});
api.delete('/leads/:id', (req, res) => {
  writeJSON(LEADS_FILE, readJSON(LEADS_FILE, []).filter(l => l.id !== req.params.id));
  res.json({ ok: true });
});
api.get('/leads.csv', (req, res) => {
  const cols = ['date', 'name', 'phone', 'email', 'service', 'message', 'status', 'notes'];
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = readJSON(LEADS_FILE, []).map(l => cols.map(k => q(l[k])).join(','));
  res.type('text/csv').attachment('proford-leads.csv').send([cols.join(',')].concat(rows).join('\r\n'));
});

api.post('/password', (req, res) => {
  const { current, next, user } = req.body || {};
  if (typeof current !== 'string' || !bcrypt.compareSync(current, admin.hash)) return res.status(400).json({ error: 'Current password is wrong.' });
  if (typeof next !== 'string' || next.length < 10) return res.status(400).json({ error: 'New password must be at least 10 characters.' });
  admin = { user: (typeof user === 'string' && user.trim()) ? user.trim().slice(0, 60) : admin.user, hash: bcrypt.hashSync(next, 12) };
  writeJSON(ADMIN_FILE, admin);
  sessions.clear();
  res.json({ ok: true });
});

app.use('/admin/api', api);

app.use((req, res) => res.status(404).type('text').send('Not found'));
app.use((err, req, res, next) => { console.error(err); res.status(500).type('text').send('Server error'); });

app.listen(PORT, () => console.log('Proford site running on port ' + PORT));
