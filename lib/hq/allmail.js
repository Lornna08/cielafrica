/* ============================================================
   CIEL ADMIN — All Mail: Lorna's own email accounts (Gmail and business
   mailboxes from her other projects) in one place, apart from the Ciel inbox.
   Owner only. Each account is reached live over IMAP (read) and SMTP (send);
   nothing is copied out of the mailbox. Passwords (Gmail app passwords or
   mailbox passwords) are stored encrypted (AES-256-GCM) in the private Blob
   store and never sent back to the browser.
   ============================================================ */
const crypto = require('crypto');
const BS = require('../photobooks/blobstore');
const sec = require('../domains/security');
const MAILH = require('./mail')._h;

const STORE = 'hq/allmail/accounts.json', SEEN = 'hq/allmail/seen.json';
const err = (status, code, message) => Object.assign(new Error(message), { status, code });
const key = () => { const s = sec.secret(); if (!s) throw err(503, 'secret', 'Ciel Admin’s secret key isn’t set, so passwords can’t be stored safely.'); return crypto.createHash('sha256').update('allmail|' + s).digest(); };
function enc(t) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv), d = Buffer.concat([c.update(String(t), 'utf8'), c.final()]); return [iv, c.getAuthTag(), d].map(b => b.toString('base64')).join('.'); }
function dec0(s) { const [iv, tag, d] = String(s).split('.').map(x => Buffer.from(x, 'base64')), c = crypto.createDecipheriv('aes-256-gcm', key(), iv); c.setAuthTag(tag); return Buffer.concat([c.update(d), c.final()]).toString('utf8'); }

function dec(s) { try { return dec0(s); } catch (e) { throw err(409, 'reconnect', 'This account needs its password again: open Manage accounts → Change password.'); } }
/* known providers; anything else is found from the domain's mail (MX) records, or typed in by hand */
const PRESETS = {
  gmail: { label: 'Gmail', imap: { host: 'imap.gmail.com', port: 993 }, smtp: { host: 'smtp.gmail.com', port: 465 }, sentAuto: true },
  yahoo: { label: 'Yahoo', imap: { host: 'imap.mail.yahoo.com', port: 993 }, smtp: { host: 'smtp.mail.yahoo.com', port: 465 } },
  icloud: { label: 'iCloud', imap: { host: 'imap.mail.me.com', port: 993 }, smtp: { host: 'smtp.mail.me.com', port: 587 } },
  zoho: { label: 'Zoho', imap: { host: 'imap.zoho.com', port: 993 }, smtp: { host: 'smtp.zoho.com', port: 465 } }
};
async function detect(email) {
  const d = String(email).split('@')[1] || '';
  if (/^(gmail|googlemail)\.com$/i.test(d)) return Object.assign({ kind: 'gmail' }, PRESETS.gmail);
  if (/^(yahoo|ymail)\./i.test(d)) return Object.assign({ kind: 'yahoo' }, PRESETS.yahoo);
  if (/^(icloud|me|mac)\.com$/i.test(d)) return Object.assign({ kind: 'icloud' }, PRESETS.icloud);
  if (/^(outlook|hotmail|live|msn)\./i.test(d)) throw err(400, 'outlook', 'Outlook and Hotmail addresses need Microsoft sign-in, which All Mail doesn’t support yet.');
  let mx = [];
  try { mx = (await require('dns').promises.resolveMx(d)).sort((a, b) => a.priority - b.priority).map(x => x.exchange.toLowerCase()); } catch (e) { }
  if (mx.some(h => /google(mail)?\.com$/.test(h))) return Object.assign({ kind: 'gmail', workspace: true }, PRESETS.gmail);
  if (mx.some(h => /zoho\./.test(h))) return Object.assign({ kind: 'zoho' }, PRESETS.zoho);
  if (mx.some(h => /outlook\.com$|protection\.outlook/.test(h))) throw err(400, 'outlook', 'This address is on Microsoft 365, which needs Microsoft sign-in. All Mail doesn’t support that yet.');
  /* cPanel / Truehost style hosting: mail.<domain> answers IMAP and SMTP */
  return { kind: 'custom', label: 'Business email', imap: { host: 'mail.' + d, port: 993 }, smtp: { host: 'mail.' + d, port: 465 } };
}

/* the Ciel Africa mailbox (lorna@, with hello@ and the other addresses delivered into it) is already signed in
   through Ciel Admin's own mail settings in Vercel: All Mail uses those, so no password is stored here */
const CIEL_ID = 'mc1e1af0000', CIEL_EMAIL = 'lorna@cielafrica.com';
const cielOn = () => !!(process.env.MAIL_IMAP_HOST && process.env.MAIL_SMTP_HOST && process.env.MAIL_LORNA_PASSWORD);
function cielHosts(a) { a.imap = { host: process.env.MAIL_IMAP_HOST, port: +(process.env.MAIL_IMAP_PORT || 993) }; a.smtp = { host: process.env.MAIL_SMTP_HOST, port: +(process.env.MAIL_SMTP_PORT || 465) }; return a; }
function withCiel(d) {
  let add = false;
  if (cielOn() && !d.cielOff && !d.accounts.some(a => a.ciel)) { d.accounts.unshift({ id: CIEL_ID, ciel: true, email: CIEL_EMAIL, user: CIEL_EMAIL, name: 'Lorna · Ciel Africa', label: 'Ciel Africa', color: '#FF5A1F', kind: 'custom', provider: 'Ciel Africa', added: Date.now(), notify: true }); add = true; }
  d.accounts.forEach(a => { if (a.ciel) cielHosts(a); });
  return add;
}
const passOf = a => a.ciel ? process.env.MAIL_LORNA_PASSWORD : dec(a.pass);
const canUse = a => !a.signedOut && (a.ciel ? cielOn() : !!a.pass);
/* the account list is read from storage once and kept while this server instance is warm */
let memo = null, memoAt = 0;
async function load() {
  if (memo && Date.now() - memoAt < 300000) { const m = JSON.parse(memo); withCiel(m); return m; }
  const d = BS.on() ? await BS.getJSON(STORE).catch(() => null) : null, v = d && Array.isArray(d.accounts) ? d : { accounts: [] };
  if (withCiel(v) && BS.on()) await BS.putJSON(STORE, v).catch(() => null);
  memo = JSON.stringify(v); memoAt = Date.now(); return v;
}
async function save(d) { await BS.putJSON(STORE, d); memo = JSON.stringify(d); memoAt = Date.now(); }
const pub = a => ({ id: a.id, email: a.email, name: a.name || '', label: a.label || a.email.split('@')[0], color: a.color || '#2F5BEA', kind: a.kind, provider: a.provider || '', imapHost: a.imap.host, smtpHost: a.smtp.host, added: a.added, notify: a.notify !== false, signedOut: !!a.signedOut, ciel: !!a.ciel });
/** the addresses an account can send as: its own, and for Ciel Africa hello@ and the addresses added in the Ciel inbox */
async function sendAs(a) {
  const own = [{ email: a.email, name: a.name || '' }]; if (!a.ciel) return own;
  let extra = []; try { extra = ((await require('./settings').get('mail')) || {}).aliases || []; } catch (e) { }
  return own.concat([{ email: 'hello@cielafrica.com', name: 'Ciel Africa' }], extra.map(x => ({ email: String(x.email || '').toLowerCase(), name: x.name || 'Ciel Africa' })).filter(x => x.email && x.email !== 'hello@cielafrica.com' && x.email !== a.email));
}
async function accounts() { const L = (await load()).accounts; return Promise.all(L.map(async a => Object.assign(pub(a), { sendAs: await sendAs(a) }))); }
/** which mailbox All Mail opens on: 'all' or an account id */
async function home() { const d = await load(); return d.accounts.some(a => a.id === d.home) ? d.home : 'all'; }
async function setHome(id) { const d = await load(); if (id !== 'all' && !d.accounts.some(a => a.id === id)) throw err(404, 'acct', 'Not found.'); d.home = id; await save(d); return id; }
async function get(id) { const a = (await load()).accounts.find(x => x.id === id); if (!a) throw err(404, 'acct', 'That account isn’t in All Mail.'); if (!canUse(a)) throw err(409, 'signedout', a.email + ' is signed out.'); return a; }
const live = async () => (await load()).accounts.filter(canUse);

function imapOpts(a, pass) { return { host: a.imap.host, port: +a.imap.port || 993, secure: (+a.imap.port || 993) === 993, auth: { user: a.user || a.email, pass }, logger: false, socketTimeout: 45000, greetingTimeout: 10000, connectionTimeout: 10000 }; }
/* signed-in connections are kept open for a few minutes and reused, so opening emails and switching
   folders doesn't sign in again each time (signing in is most of the wait) */
const pool = {}, POOL_MS = 4 * 60000;
const within = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
function drop(id, c) { const p = pool[id]; if (p && (!c || p.c === c)) { delete pool[id]; try { p.c.close(); } catch (e) { } } }
async function conn(a) {
  const p = pool[a.id];
  if (p && p.sig === (a.pass || 'ciel') && p.c.usable && Date.now() - p.at < POOL_MS) {
    try { await within(p.c.noop(), 2500); p.at = Date.now(); return p.c; } catch (e) { drop(a.id, p.c); }
  } else if (p) drop(a.id);
  const { ImapFlow } = require('imapflow'), c = new ImapFlow(imapOpts(a, passOf(a)));
  c.on('error', () => drop(a.id, c)); c.on('close', () => { if (pool[a.id] && pool[a.id].c === c) delete pool[a.id]; });
  try { await c.connect(); }
  catch (e) { throw err(502, 'imap', 'Couldn’t sign in to ' + a.email + (e && e.authenticationFailed ? ': the password was refused.' + (a.kind === 'gmail' ? ' Use a Google app password, not your normal Google password.' : '') : ': ' + ((e && (e.responseText || e.message)) || 'connection failed') + '.')); }
  pool[a.id] = { c, at: Date.now(), sig: a.pass || 'ciel' };
  return c;
}
/* one slow mailbox never holds up the rest: each account gets a time limit when several are asked at once */
const capped = (a, p, ms) => within(p, ms).catch(e => { if (e && e.message === 'timeout') { drop(a.id); throw err(504, 'slow', a.email + ' is taking too long to answer.'); } throw e; });
async function withImap(a, fn) {
  const c = await conn(a);
  try { const r = await fn(c); if (pool[a.id] && pool[a.id].c === c) pool[a.id].at = Date.now(); return r; }
  catch (e) { if (!c.usable || /timeout|closed|ECONN|EPIPE/i.test(String(e && (e.code || e.message)))) drop(a.id, c); throw e; }
}
const fcache = {};
async function folders(c, id) {
  if (id && fcache[id] && Date.now() - fcache[id].at < 3600000) return fcache[id].f;
  const f = await MAILH.folders(c);
  if (!f.archive) { const l = await c.list(); const all = l.find(x => x.specialUse === '\\All'); if (all) f.archive = all.path; }
  if (id) fcache[id] = { f, at: Date.now() };
  return f;
}
/* Gmail's inbox tabs: Primary, Promotions, Social, Updates, Forums (other mailboxes have no tabs: all of it is Primary) */
const CATS = ['primary', 'promotions', 'social', 'updates', 'forums'];
function smtp(a, pass) {
  const port = +a.smtp.port || 465;
  return require('nodemailer').createTransport({ host: a.smtp.host, port, secure: port === 465, requireTLS: port !== 465, auth: { user: a.user || a.email, pass }, connectionTimeout: 10000 });
}

/** add (or update the password of) an account: test the sign-in for reading and sending before anything is stored */
async function add(b) {
  if (b.ciel) { const d = await load(), a = d.accounts.find(x => x.ciel); if (!a || !cielOn()) throw err(400, 'ciel', 'The Ciel Africa mailbox isn’t set up in Ciel Admin.'); delete a.signedOut; await save(d); return pub(a); }
  const email = String(b.email || '').trim().toLowerCase(), pass = String(b.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) throw err(400, 'email', 'Enter the full email address.');
  if (!pass) throw err(400, 'password', 'Enter the password (for Gmail, the 16-letter app password).');
  const d = await load(), old = d.accounts.find(x => x.email === email);
  let cfg = await detect(email);
  if (b.imapHost) cfg = Object.assign({}, cfg, { kind: 'custom', imap: { host: String(b.imapHost).trim(), port: +b.imapPort || 993 }, smtp: { host: String(b.smtpHost || b.imapHost).trim(), port: +b.smtpPort || 465 } });
  const a = { id: old ? old.id : 'm' + crypto.randomBytes(5).toString('hex'), email, user: String(b.user || '').trim() || email, name: String(b.name || (old && old.name) || '').slice(0, 60), label: String(b.label || (old && old.label) || '').slice(0, 30) || email.split('@')[0], color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : (old && old.color) || '#2F5BEA', kind: cfg.kind, provider: cfg.label, sentAuto: !!cfg.sentAuto, imap: cfg.imap, smtp: cfg.smtp, added: old ? old.added : Date.now() };
  /* Gmail app passwords are shown with spaces; Google accepts them either way */
  const pw = cfg.kind === 'gmail' ? pass.replace(/\s+/g, '') : String(b.password);
  const { ImapFlow } = require('imapflow'), c = new ImapFlow(imapOpts(a, pw));
  try { await c.connect(); await c.logout(); }
  catch (e) { const host = a.imap.host; throw err(400, 'imap', e && e.authenticationFailed ? (cfg.kind === 'gmail' ? 'Google refused that password. Use an app password from myaccount.google.com/apppasswords (2-Step Verification must be on).' : 'The mail server refused that password.') : 'Couldn’t reach ' + host + '. ' + (cfg.kind === 'custom' ? 'Check the incoming server under “Server settings”.' : '')); }
  try { await smtp(a, pw).verify(); }
  catch (e) { throw err(400, 'smtp', 'Reading works, but sending through ' + a.smtp.host + ' failed: ' + ((e && (e.response || e.message)) || 'unknown error') + (cfg.kind === 'custom' ? ' Check the outgoing server under “Server settings”.' : '')); }
  a.pass = enc(pw); a.notify = old ? old.notify !== false : true;
  if (old) { Object.assign(old, a); delete old.signedOut; drop(old.id); } else d.accounts.push(a);
  await save(d);
  return pub(a);
}
async function edit(b) { const d = await load(), a = d.accounts.find(x => x.id === b.id); if (!a) throw err(404, 'acct', 'Not found.'); if (b.name !== undefined) a.name = String(b.name).slice(0, 60); if (b.label !== undefined) a.label = String(b.label).slice(0, 30) || a.email.split('@')[0]; if (/^#[0-9a-f]{6}$/i.test(b.color || '')) a.color = b.color; if (typeof b.notify === 'boolean') a.notify = b.notify; await save(d); return pub(a); }
/** sign out: the password is forgotten (the account stays listed, ready to sign in again) */
async function signout(id) { drop(id); const d = await load(), a = d.accounts.find(x => x.id === id); if (!a) throw err(404, 'acct', 'Not found.'); delete a.pass; a.signedOut = true; await save(d); return pub(a); }
async function order(ids) { const d = await load(), pos = id => { const i = ids.indexOf(id); return i < 0 ? 1e9 : i; }; d.accounts.sort((x, y) => pos(x.id) - pos(y.id)); await save(d); return d.accounts.map(pub); }
async function remove(id) { drop(id); delete fcache[id]; const d = await load(); if (d.accounts.some(a => a.id === id && a.ciel)) d.cielOff = true; d.accounts = d.accounts.filter(x => x.id !== id); await save(d); return true; }

async function list(id, folder, page, q, cat) {
  const a = await get(id); folder = folder || 'INBOX'; page = Math.max(0, +page || 0);
  const gm = a.kind === 'gmail'; if (folder !== 'INBOX' || q || CATS.indexOf(cat) < 0) cat = '';
  if (cat && !gm && cat !== 'primary') return { items: [], total: 0, page };
  if (!gm) cat = '';
  return withImap(a, async c => {
    const lock = await c.getMailboxLock(folder);
    try {
      const st = c.mailbox, out = []; let total, uids = null;
      if (q || cat) {
        const crit = cat ? { gmraw: 'category:' + cat } : gm ? { gmraw: q } : { or: [{ subject: q }, { from: q }, { to: q }, { body: q }] };
        uids = ((await c.search(crit, { uid: true })) || []).sort((x, y) => y - x); total = uids.length; uids = uids.slice(page * 30, page * 30 + 30);
      }
      else total = st.exists || 0;
      const fields = { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true, source: { start: 0, maxLength: 6000 } };
      if (uids) { if (uids.length) for await (const m of c.fetch(uids, fields, { uid: true })) out.push(m); }
      else if (total) { const hi = total - page * 30, lo = Math.max(1, hi - 29); if (hi >= 1) for await (const m of c.fetch(lo + ':' + hi, fields)) out.push(m); }
      const items = out.map(m => { const x = MAILH.summary(m, id, folder); x.snippet = m.source ? MAILH.snippet(m.source) : ''; return x; }).sort((x, y) => y.date - x.date);
      return { items, total, page };
    } finally { lock.release(); }
  });
}
/** every inbox at once: the newest from each account, merged by date */
async function listAll(q, cat) {
  const L = await live();
  const res = await Promise.all(L.map(a => capped(a, list(a.id, 'INBOX', 0, q, cat), 20000).then(r => Object.assign(r, { id: a.id }), e => ({ items: [], error: a.email + ': ' + e.message, id: a.id }))));
  return { items: [].concat.apply([], res.map(r => r.items)).sort((x, y) => y.date - x.date).slice(0, 60), errors: res.filter(r => r.error).map(r => r.error), total: 0, page: 0 };
}
async function read(id, folder, uid) {
  const a = await get(id);
  return withImap(a, async c => {
    const lock = await c.getMailboxLock(folder || 'INBOX');
    try {
      const m = await c.fetchOne(String(uid), { source: true, envelope: true, flags: true, bodyStructure: true, uid: true }, { uid: true });
      if (!m) throw err(404, 'missing', 'That email no longer exists.');
      const p = await require('mailparser').simpleParser(m.source), addr = l => (l || []).map(x => ({ name: x.name || '', address: x.address || '' }));
      if (!m.flags.has('\\Seen')) await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
      return Object.assign(MAILH.summary(m, id, folder), { seen: true, cc: addr(p.cc && p.cc.value), replyTo: addr(p.replyTo && p.replyTo.value), html: p.html || null, text: p.text || '', references: p.references || [], attachments: (p.attachments || []).map((x, i) => ({ i, name: x.filename || 'attachment-' + (i + 1), type: x.contentType, size: x.size })) });
    } finally { lock.release(); }
  });
}
async function attachment(id, folder, uid, i) {
  const a = await get(id);
  return withImap(a, async c => {
    const lock = await c.getMailboxLock(folder || 'INBOX');
    try {
      const m = await c.fetchOne(String(uid), { source: true }, { uid: true }); if (!m) throw err(404, 'missing', 'Not found.');
      const p = await require('mailparser').simpleParser(m.source), x = (p.attachments || [])[+i]; if (!x) throw err(404, 'missing', 'Attachment not found.');
      return { buf: x.content, type: x.contentType || 'application/octet-stream', name: x.filename || 'attachment' };
    } finally { lock.release(); }
  });
}
async function act(id, folder, uids, op) {
  const a = await get(id);
  return withImap(a, async c => {
    const f = await folders(c, id), lock = await c.getMailboxLock(folder || 'INBOX'), set = uids.map(String).join(',');
    try {
      if (op === 'read') await c.messageFlagsAdd(set, ['\\Seen'], { uid: true });
      else if (op === 'unread') await c.messageFlagsRemove(set, ['\\Seen'], { uid: true });
      else if (op === 'star') await c.messageFlagsAdd(set, ['\\Flagged'], { uid: true });
      else if (op === 'unstar') await c.messageFlagsRemove(set, ['\\Flagged'], { uid: true });
      else {
        const to = op === 'archive' ? f.archive : op === 'spam' ? f.junk : f.trash;
        if (!to) throw err(409, 'folder', 'This mailbox has no ' + op + ' folder.');
        if ((folder || 'INBOX') === to && op === 'trash') { await c.messageFlagsAdd(set, ['\\Deleted'], { uid: true }); await c.messageDelete(set, { uid: true }); }
        else await c.messageMove(set, to, { uid: true });
      }
      return { ok: true };
    } finally { lock.release(); }
  });
}
async function folderList(id) { const a = await get(id); return withImap(a, c => folders(c, id)); }
async function send(m) {
  const a = await get(m.acct), pass = passOf(a);
  const as = (await sendAs(a)).find(x => x.email === String(m.from || '').toLowerCase()) || { email: a.email, name: a.name || '' };
  const msg = { from: { name: as.name || '', address: as.email }, to: m.to, cc: m.cc || undefined, bcc: m.bcc || undefined, subject: m.subject || '', text: m.text || undefined, html: m.html || undefined, inReplyTo: m.inReplyTo || undefined, references: m.references && m.references.length ? m.references : undefined,
    attachments: (m.attachments || []).map(x => ({ filename: x.name, contentType: x.type, content: Buffer.from(x.data, 'base64') })) };
  if (as.email !== a.email) msg.envelope = { from: a.email, to: [].concat(m.to, m.cc || [], m.bcc || []) };
  let info; try { info = await smtp(a, pass).sendMail(msg); } catch (e) { throw err(502, 'smtp', 'Sending failed: ' + ((e && (e.response || e.message)) || 'unknown error')); }
  /* Gmail files sent mail by itself; other servers get a copy in Sent, like a normal mail app */
  let saved = !!a.sentAuto;
  if (!saved) try {
    const MailComposer = require('nodemailer/lib/mail-composer'), raw = await new MailComposer(Object.assign({}, msg, { messageId: info.messageId, date: new Date() })).compile().build();
    await withImap(a, async c => { const f = await folders(c, a.id); if (f.sent) { await c.append(f.sent, raw, ['\\Seen']); saved = true; } });
  } catch (e) { console.error('[allmail] sent copy', e && e.message); }
  return { ok: true, savedToSent: saved };
}
async function status() {
  const L = await live(), out = {};
  await Promise.all(L.map(a => capped(a, withImap(a, c => c.status('INBOX', { unseen: true, messages: true, uidNext: true })), 15000).then(s => { out[a.id] = s; }, e => { out[a.id] = { error: e.message }; })));
  return out;
}
/** unread per account (for Gmail: Primary, with a count for each tab) */
async function unread() {
  const L = await live(), out = {};
  await Promise.all(L.map(a => capped(a, withImap(a, async c => {
    if (a.kind !== 'gmail') return { unseen: (await c.status('INBOX', { unseen: true })).unseen || 0 };
    const lock = await c.getMailboxLock('INBOX');
    try { const cats = {}; for (const k of CATS) cats[k] = ((await c.search({ gmraw: 'category:' + k + ' is:unread' }, { uid: true })) || []).length; return { unseen: cats.primary, cats }; }
    finally { lock.release(); }
  }), 20000).then(s => { out[a.id] = s; }, e => { out[a.id] = { error: e.message }; })));
  return out;
}
/** from the scheduler: a phone notification when new mail arrives in any account */
async function watch() {
  if (!BS.on()) return 0; const L = (await live()).filter(a => a.notify !== false); if (!L.length) return 0;
  const seen = (await BS.getJSON(SEEN).catch(() => null)) || {}, st = await status(); let changed = false, news = [];
  for (const a of L) {
    const s = st[a.id]; if (!s || s.error || !s.uidNext) continue;
    const prev = seen[a.id];
    if (prev && s.uidNext > prev.uidNext && s.unseen > 0) {
      let n = Math.min(s.uidNext - prev.uidNext, s.unseen);
      /* Gmail: only what lands in Primary (no alert for promotions and social) */
      if (a.kind === 'gmail') try { n = await capped(a, withImap(a, async c => { const lock = await c.getMailboxLock('INBOX'); try { return ((await c.search({ uid: prev.uidNext + ':*', seen: false, gmraw: 'category:primary' }, { uid: true })) || []).filter(u => u >= prev.uidNext).length; } finally { lock.release(); } }), 15000); } catch (e) { n = 0; }
      if (n > 0) news.push({ a, n });
    }
    if (!prev || prev.uidNext !== s.uidNext) { seen[a.id] = { uidNext: s.uidNext }; changed = true; }
  }
  if (changed) await BS.putJSON(SEEN, seen);
  if (news.length) {
    const n = news.reduce((t, x) => t + x.n, 0);
    try { await require('./notify').event({ kind: 'allmail', title: n === 1 ? 'New email' : n + ' new emails', body: news.map(x => (x.a.label || x.a.email) + (x.n > 1 ? ' (' + x.n + ')' : '')).join(' · '), url: '/admin#allmail' }); } catch (e) { }
  }
  return news.length;
}
module.exports = { accounts, home, setHome, add, edit, signout, order, remove, list, listAll, read, attachment, act, folderList, send, unread, watch };
