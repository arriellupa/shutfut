/* =========================================================
   שותפות רשומה | אליעז דנוס, משרד עורכי דין
   Cloudflare Worker: דפים סטטיים מ-public/, טופס פנייה, ממשק ניהול והכנה לשיווק בגוגל.

   GET  /robots.txt, /sitemap.xml   נוצרים לפי הדומיין
   POST /api/lead                   פנייה מהטופס: נשמרת ב-D1 ונשלחת במייל ל-LEAD_TO
   POST /api/admin/login            התחברות בדוא״ל וסיסמה: רק הכתובת שב-ADMIN_USER, עם הסיסמה שב-ADMIN_PASSWORD
   POST /api/admin/logout
   GET  /api/admin/messages         כל הפניות, מהחדשה לישנה
   POST /api/admin/messages/:id     עדכון סטטוס (new / handled) והערה
   DELETE /api/admin/messages/:id   מחיקת פנייה
   GET  /api/admin/export.csv       ייצוא לאקסל
   POST /api/admin/mail-test        שליחת מייל בדיקה ל-LEAD_TO
   GET/POST /api/admin/settings     מזהי גוגל (Ads, Analytics, Tag Manager, Search Console)

   מזהי גוגל שנשמרים בממשק הניהול מוזרקים לכל דף באתר, בלי לשנות קוד.
   ========================================================= */

const COOKIE = 'sht_admin';

/* נושאי הפנייה בטופס (חייבים להתאים לרשימה ב-public/index.html) */
const TOPICS = ['קיבלנו מכתב מרשות התאגידים', 'בדיקה אם חלה עלינו חובת רישום', 'רישום שותפות חדשה', 'עדכון מע״מ או שינוי פרטים', 'אחר'];
const SESSION_HOURS = 12;

/* הדפים שגוגל צריך להכיר */
const PAGES = ['/'];

/* מזהי גוגל שאפשר להגדיר בממשק הניהול, עם בדיקת תבנית */
const SETTINGS = {
  google_ads_id: /^AW-\d{6,14}$/,
  google_ads_lead_label: /^[\w-]{4,60}$/,
  google_ads_call_label: /^[\w-]{4,60}$/,
  ga4_id: /^G-[A-Z0-9]{4,16}$/,
  gtm_id: /^GTM-[A-Z0-9]{4,12}$/,
  google_site_verification: /^[\w-]{10,100}$/
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // כתובת ראשית אחת (למשל www → בלי www)
    if (env.CANONICAL_HOST && url.hostname !== env.CANONICAL_HOST && !url.hostname.endsWith('.workers.dev') && url.hostname !== 'localhost') {
      url.hostname = env.CANONICAL_HOST;
      return Response.redirect(url.toString(), 301);
    }

    try {
      if (url.pathname === '/robots.txt') return robots(env, url);
      if (url.pathname === '/sitemap.xml') return sitemap(env, url);
      if (url.pathname === '/api/lead') return await handleLead(request, env);
      if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(request, env, url);
      if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not_found' }, 404);
    } catch (err) {
      console.error('api error', err && err.stack || err);
      return json({ ok: false, error: 'server_error' }, 500);
    }

    let res = await env.ASSETS.fetch(request);
    const isHtml = (res.headers.get('Content-Type') || '').includes('text/html');
    if (isHtml && !url.pathname.startsWith('/admin')) res = await rewriteHtml(res, env, url);
    return withHeaders(res, url.pathname);
  }
};

/* ---------- כלי עזר ---------- */

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const clean = (v, max = 500) =>
  v === undefined || v === null ? '' : String(v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = s => b64url(new TextEncoder().encode(s));
const fromB64urlText = s => {
  try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))); } catch { return ''; }
};

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
}

async function sha256(s) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function getCookie(request, name) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

const whenIL = iso => new Date(iso).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });
const baseUrl = (env, url) => env.CANONICAL_HOST ? `https://${env.CANONICAL_HOST}` : url.origin;

function withHeaders(res, path) {
  const h = new Headers(res.headers);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (path.startsWith('/admin')) {
    h.set('X-Robots-Tag', 'noindex, nofollow');
    h.set('Cache-Control', 'no-store');
    h.set('X-Frame-Options', 'DENY');
  } else if (path.startsWith('/assets/')) {
    h.set('Cache-Control', 'public, max-age=604800');
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/* ---------- גוגל: robots, sitemap, תגיות בדפים ---------- */

function robots(env, url) {
  const body = `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${baseUrl(env, url)}/sitemap.xml\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

function sitemap(env, url) {
  const b = baseUrl(env, url);
  const today = new Date().toISOString().slice(0, 10);
  const urls = PAGES.map(loc => `<url><loc>${b}${loc}</loc><lastmod>${today}</lastmod></url>`).join('');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

/* הגדרות גוגל מהמסד, עם מטמון של דקה */
let settingsCache = { at: 0, data: {} };
async function getSettings(env) {
  if (!env.DB) return {};
  if (Date.now() - settingsCache.at < 60000) return settingsCache.data;
  await ensureSchema(env);
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const data = {};
  for (const r of results) if (SETTINGS[r.key] && SETTINGS[r.key].test(r.value)) data[r.key] = r.value;
  settingsCache = { at: Date.now(), data };
  return data;
}

function headTags(s) {
  const out = [];
  if (s.google_site_verification) out.push(`<meta name="google-site-verification" content="${esc(s.google_site_verification)}">`);
  const cfg = {
    ads: s.google_ads_id || '',
    lead: s.google_ads_lead_label || '',
    call: s.google_ads_call_label || '',
    ga4: s.ga4_id || ''
  };
  out.push(`<script>window.YPK_CFG=${JSON.stringify(cfg)};</script>`);
  if (s.gtm_id) {
    out.push(`<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(s.gtm_id)});</script>`);
  }
  const first = s.google_ads_id || s.ga4_id;
  if (first) {
    const configs = [s.google_ads_id, s.ga4_id].filter(Boolean).map(id => `gtag('config',${JSON.stringify(id)});`).join('');
    out.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(first)}"></script>`);
    out.push(`<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());${configs}</script>`);
  }
  return out.join('\n');
}

async function rewriteHtml(res, env, url) {
  const base = baseUrl(env, url);
  let settings = {};
  try { settings = await getSettings(env); } catch (e) { console.error('settings', e); }
  const abs = attr => ({
    element(el) {
      const v = el.getAttribute(attr);
      if (v && v.startsWith('/')) el.setAttribute(attr, base + v);
    }
  });
  return new HTMLRewriter()
    .on('link[rel="canonical"]', abs('href'))
    .on('link[rel="alternate"]', abs('href'))
    .on('meta[property="og:url"]', abs('content'))
    .on('meta[property="og:image"]', abs('content'))
    .on('head', { element(el) { el.append(headTags(settings), { html: true }); } })
    .transform(res);
}

/* ---------- מסד הנתונים (נוצר אוטומטית בבקשה הראשונה) ---------- */

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady || !env.DB) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      business TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      lang TEXT NOT NULL DEFAULT 'he',
      source TEXT NOT NULL DEFAULT '',
      page TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new',
      note TEXT NOT NULL DEFAULT '',
      mailed INTEGER NOT NULL DEFAULT 0,
      ip_hash TEXT NOT NULL DEFAULT ''
    )`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS messages_created ON messages (created_at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT NOT NULL, ts INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)')
  ]);
  schemaReady = true;
}

/* ---------- מייל דרך Resend ---------- */

let lastMailError = '';
async function sendMail(env, payload) {
  if (env.DEV_MAIL_LOG) { console.log('DEV MAIL', payload.subject); return true; }
  if (!env.RESEND_API_KEY) { lastMailError = 'חסר המפתח RESEND_API_KEY בהגדרות ה-Worker ב-Cloudflare'; return false; }
  if (!env.LEAD_FROM) { lastMailError = 'חסרה כתובת השולח LEAD_FROM'; return false; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.LEAD_FROM, ...payload })
  });
  if (!res.ok) {
    const t = await res.text();
    let msg = t;
    try { msg = JSON.parse(t).message || t; } catch { /* טקסט רגיל */ }
    lastMailError = `Resend ${res.status}: ${msg}`;
    console.error('resend', res.status, t);
  }
  return res.ok;
}

const leadTo = env => (env.LEAD_TO || '').split(',').map(s => s.trim()).filter(Boolean);

function leadMailHtml(d, createdAt) {
  const row = (k, v) => v ? `<tr><th style="text-align:right;padding:8px 12px;background:#eef3f6;width:130px;vertical-align:top">${k}</th><td style="padding:8px 12px">${esc(v).replace(/\n/g, '<br>')}</td></tr>` : '';
  return `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#14263d">
    <h2 style="margin:0 0 12px">פנייה חדשה: שותפות רשומה</h2>
    <table style="border-collapse:collapse;border:1px solid #c9d3db">
      ${row('שם', d.name)}${row('טלפון', d.phone)}${row('דוא״ל', d.email)}${row('העסק / השותפות', d.business)}${row('נושא', d.topic)}${row('ההודעה', d.message)}
      ${row('מקור', d.source)}
    </table>
    <p style="color:#4a5866;font-size:12px;margin-top:16px">התקבל ב-${whenIL(createdAt)} מאתר שותפות רשומה. כל הפניות שמורות גם בממשק הניהול (/admin).</p>
  </div>`;
}

/* ---------- טופס הפנייה ---------- */

async function handleLead(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  let raw;
  try { raw = await request.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400); }

  // מלכודת בוטים: שדה נסתר ומילוי מהיר מדי
  if (raw.website || (Number(raw.elapsed_ms) > 0 && Number(raw.elapsed_ms) < 2500)) return json({ ok: true });

  const lang = raw.lang === 'en' ? 'en' : 'he';
  const he = lang === 'he';
  const d = {
    name: clean(raw.name, 120),
    phone: clean(raw.phone, 40),
    email: clean(raw.email, 160),
    business: clean(raw.business, 200),
    topic: TOPICS.includes(raw.topic) ? raw.topic : '',
    message: clean(raw.message, 3000),
    lang,
    page: clean(raw.page, 300)
  };

  // מקור הפנייה מהקמפיין: utm ו-gclid
  const src = raw.source && typeof raw.source === 'object' ? raw.source : {};
  d.source = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid']
    .map(k => src[k] ? `${k}=${clean(src[k], 160)}` : '')
    .filter(Boolean).join(' | ');

  const err = (h, e) => json({ ok: false, error: he ? h : e }, 422);
  if (raw.consent !== true) return err('יש לאשר את מדיניות הפרטיות', 'Please accept the privacy policy');
  if (d.name.length < 2) return err('יש למלא שם', 'Please enter your name');
  const phoneDigits = d.phone.replace(/[\s\-().]/g, '').replace(/^\+?972/, '0');
  const phoneOk = /^0\d{8,9}$/.test(phoneDigits) || /^\+\d{8,15}$/.test(d.phone.replace(/[\s\-().]/g, ''));
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email);
  if (!d.phone && !d.email) return err('יש להשאיר טלפון או דוא״ל', 'Please leave a phone number or email');
  if (d.phone && !phoneOk) return err('מספר הטלפון לא תקין', 'The phone number is not valid');
  if (d.email && !emailOk) return err('כתובת הדוא״ל לא תקינה', 'The email address is not valid');

  const ip = request.headers.get('CF-Connecting-IP') || '';
  const ipHash = ip ? (await sha256(ip + '::ypk')).slice(0, 16) : '';
  const createdAt = new Date().toISOString();

  let id = null;
  if (env.DB) {
    await ensureSchema(env);
    if (ipHash) {
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE ip_hash = ? AND created_at > ?').bind(ipHash, since).first();
      if (n >= 5) return json({ ok: false, error: he ? 'נשלחו כבר כמה פניות. אפשר גם להתקשר אלינו.' : 'Several messages were already sent. You can also call us.' }, 429);
    }
    const r = await env.DB.prepare(
      'INSERT INTO messages (created_at, name, phone, email, business, topic, message, lang, source, page, ip_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
    ).bind(createdAt, d.name, d.phone, d.email, d.business, d.topic, d.message, d.lang, d.source, d.page, ipHash).run();
    id = r.meta && r.meta.last_row_id;
  }

  const to = leadTo(env);
  let mailed = false;
  if (to.length) {
    mailed = await sendMail(env, {
      to,
      reply_to: emailOk ? d.email : undefined,
      subject: `פנייה חדשה מאתר שותפות רשומה: ${d.name}`,
      html: leadMailHtml(d, createdAt)
    });
    if (mailed && id && env.DB) await env.DB.prepare('UPDATE messages SET mailed = 1 WHERE id = ?').bind(id).run();
  }

  if (!id && !mailed) return json({ ok: false, error: 'not_configured' }, 500);
  return json({ ok: true });
}

/* ---------- ממשק הניהול ---------- */

/* משתמש יחיד: הדוא״ל שב-ADMIN_USER, עם הסיסמה שב-ADMIN_PASSWORD (Secret) */
function adminUsers(env) {
  const users = {};
  if (env.ADMIN_USER && env.ADMIN_PASSWORD) users[String(env.ADMIN_USER).trim().toLowerCase()] = String(env.ADMIN_PASSWORD);
  return users;
}

const sessionKey = env => `${JSON.stringify(adminUsers(env))}::ypk-admin-session`;

async function makeSession(env, user) {
  const exp = String(Date.now() + SESSION_HOURS * 3600 * 1000);
  const u = b64urlText(user);
  return `${u}.${exp}.${await hmac(sessionKey(env), `${u}.${exp}`)}`;
}

/* מחזיר את שם המשתמש המחובר, או מחרוזת ריקה */
async function sessionUser(request, env) {
  const users = adminUsers(env);
  if (!Object.keys(users).length) return '';
  const [u, exp, sig] = getCookie(request, COOKIE).split('.');
  if (!u || !exp || !sig || Number(exp) < Date.now()) return '';
  if (!safeEqual(sig, await hmac(sessionKey(env), `${u}.${exp}`))) return '';
  const user = fromB64urlText(u);
  return users[user] ? user : '';
}

const cookieHeader = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

async function handleAdmin(request, env, url) {
  const path = url.pathname.replace('/api/admin', '');
  const method = request.method;

  if (path === '/login' && method === 'POST') {
    const users = adminUsers(env);
    if (!Object.keys(users).length) return json({ ok: false, error: 'לא הוגדרו דוא״ל וסיסמה בשרת (ADMIN_USER ו-ADMIN_PASSWORD)' }, 500);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (env.DB) {
      await ensureSchema(env);
      const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND ts > ?').bind(ip, Date.now() - 15 * 60 * 1000).first();
      if (n >= 8) return json({ ok: false, error: 'יותר מדי ניסיונות. אפשר לנסות שוב בעוד רבע שעה.' }, 429);
    }
    let body = {};
    try { body = await request.json(); } catch { /* ריק */ }
    const user = String(body.username || '').trim().toLowerCase();
    const pass = String(body.password || '');
    const expected = users[user] || '';
    const passOk = safeEqual(await sha256(pass), await sha256(expected || '\u0000no-user'));
    if (!expected || !passOk) {
      if (env.DB) await env.DB.prepare('INSERT INTO login_attempts (ip, ts) VALUES (?, ?)').bind(ip, Date.now()).run();
      return json({ ok: false, error: 'הדוא״ל או הסיסמה שגויים' }, 401);
    }
    return json({ ok: true, user }, 200, { 'Set-Cookie': cookieHeader(await makeSession(env, user), SESSION_HOURS * 3600) });
  }

  if (path === '/logout') return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('', 0) });

  const user = await sessionUser(request, env);
  if (!user) return json({ ok: false, error: 'auth' }, 401);
  if (!env.DB) return json({ ok: false, error: 'מסד הנתונים (D1) לא מחובר' }, 500);
  await ensureSchema(env);

  if (path === '/messages' && method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT id, created_at, name, phone, email, business, topic, message, lang, source, page, status, note, mailed FROM messages ORDER BY id DESC LIMIT 2000'
    ).all();
    return json({ ok: true, user, messages: results, mailTo: leadTo(env).join(', '), siteUrl: baseUrl(env, url) });
  }

  const m = path.match(/^\/messages\/(\d+)$/);
  if (m && method === 'POST') {
    let body = {};
    try { body = await request.json(); } catch { /* ריק */ }
    const sets = [], vals = [];
    if (body.status === 'new' || body.status === 'handled') { sets.push('status = ?'); vals.push(body.status); }
    if (typeof body.note === 'string') { sets.push('note = ?'); vals.push(clean(body.note, 2000)); }
    if (!sets.length) return json({ ok: false, error: 'nothing_to_update' }, 400);
    await env.DB.prepare(`UPDATE messages SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, Number(m[1])).run();
    return json({ ok: true });
  }
  if (m && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(Number(m[1])).run();
    return json({ ok: true });
  }

  if (path === '/export.csv' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM messages ORDER BY id DESC').all();
    const cols = [['created_at', 'תאריך'], ['name', 'שם'], ['phone', 'טלפון'], ['email', 'דוא״ל'], ['business', 'העסק / השותפות'], ['topic', 'נושא'], ['message', 'ההודעה'], ['status', 'סטטוס'], ['note', 'הערה'], ['source', 'מקור']];
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [cols.map(c => cell(c[1])).join(',')].concat(results.map(r => cols.map(([k]) =>
      cell(k === 'created_at' ? whenIL(r[k]) : k === 'status' ? (r[k] === 'handled' ? 'טופל' : 'חדש') : r[k])).join(',')));
    return new Response('﻿' + lines.join('\r\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="shutfut-messages.csv"',
        'Cache-Control': 'no-store'
      }
    });
  }

  if (path === '/mail-test' && method === 'POST') {
    const to = leadTo(env);
    if (!to.length) return json({ ok: false, error: 'לא הוגדרה כתובת LEAD_TO' });
    const ok = await sendMail(env, {
      to,
      subject: 'בדיקת שליחת מייל: אתר שותפות רשומה',
      html: '<div dir="rtl" style="font-family:Arial,sans-serif">המייל הזה נשלח מממשק הניהול כדי לוודא שפניות מהאתר מגיעות אליך.</div>'
    });
    return json(ok ? { ok: true, to: to.join(', ') } : { ok: false, error: lastMailError });
  }

  if (path === '/settings' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
    const settings = Object.fromEntries(Object.keys(SETTINGS).map(k => [k, '']));
    for (const r of results) if (k_ok(r.key)) settings[r.key] = r.value;
    return json({ ok: true, settings, siteUrl: baseUrl(env, url) });
  }
  if (path === '/settings' && method === 'POST') {
    let body = {};
    try { body = await request.json(); } catch { /* ריק */ }
    const now = new Date().toISOString();
    const bad = [];
    const stmts = [];
    for (const key of Object.keys(SETTINGS)) {
      if (!(key in body)) continue;
      const value = clean(body[key], 120).replace(/\s+/g, '');
      if (!value) { stmts.push(env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(key)); continue; }
      if (!SETTINGS[key].test(value)) { bad.push(key); continue; }
      stmts.push(env.DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(key, value, now));
    }
    if (bad.length) return json({ ok: false, error: 'bad_format', fields: bad }, 422);
    if (stmts.length) await env.DB.batch(stmts);
    settingsCache.at = 0;
    return json({ ok: true });
  }

  return json({ ok: false, error: 'not_found' }, 404);
}

const k_ok = k => Object.prototype.hasOwnProperty.call(SETTINGS, k);
