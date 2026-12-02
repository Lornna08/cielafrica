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

async function load() { const d = BS.on() ? await BS.getJSON(STORE).catch(() => null) : null; return d && Array.isArray(d.accounts) ? d : { accounts: [] }; }
async function save(d) { await BS.putJSON(STORE, d); }
const pub = a => ({ id: a.id, email: a.email, name: a.name || '', label: a.label || a.email.split('@')[0], color: a.color || '#2F5BEA', kind: a.kind, provider: a.provider || '', imapHost: a.imap.host, smtpHost: a.smtp.host, added: a.added, error: a.error || '' });
async function accounts() { return (await load()).accounts.map(pub); }
async function get(id) { const a = (await load()).accounts.find(x => x.id === id); if (!a) throw err(404, 'acct', 'That account isn’t in All Mail.'); return a; }

function imapOpts(a, pass) { return { host: a.imap.host, port: +a.imap.port || 993, secure: (+a.imap.port || 993) === 993, auth: { user: a.user || a.email, pass }, logger: false, socketTimeout: 20000, greetingTimeout: 10000, connectionTimeout: 10000 }; }
async function withImap(a, fn) {
  const { ImapFlow } = require('imapflow'), c = new ImapFlow(imapOpts(a, dec(a.pass)));
  try { await c.connect(); }
  catch (e) { throw err(502, 'imap', 'Couldn’t sign in to ' + a.email + (e && e.authenticationFailed ? ': the password was refused.' + (a.kind === 'gmail' ? ' Use a Google app password, not your normal Google password.' : '') : ': ' + ((e && (e.responseText || e.message)) || 'connection failed') + '.')); }
  try { return await fn(c); } finally { try { await c.logout(); } catch (e) { } }
}
async function folders(c) {
  const f = await MAILH.folders(c);
  if (!f.archive) { const l = await c.list(); const all = l.find(x => x.specialUse === '\\All'); if (all) f.archive = all.path; }
  return f;
}
function smtp(a, pass) {
  const port = +a.smtp.port || 465;
  return require('nodemailer').createTransport({ host: a.smtp.host, port, secure: port === 465, requireTLS: port !== 465, auth: { user: a.user || a.email, pass }, connectionTimeout: 10000 });
}

/** add (or update the password of) an account: test the sign-in for reading and sending before anything is stored */
async function add(b) {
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
  a.pass = enc(pw);
  if (old) Object.assign(old, a); else d.accounts.push(a);
  await save(d);
  return pub(a);
}
async function edit(b) { const d = await load(), a = d.accounts.find(x => x.id === b.id); if (!a) throw err(404, 'acct', 'Not found.'); if (b.name !== undefined) a.name = String(b.name).slice(0, 60); if (b.label !== undefined) a.label = String(b.label).slice(0, 30) || a.email.split('@')[0]; if (/^#[0-9a-f]{6}$/i.test(b.color || '')) a.color = b.color; await save(d); return pub(a); }
async function remove(id) { const d = await load(); d.accounts = d.accounts.filter(x => x.id !== id); await save(d); return true; }

async function list(id, folder, page, q) {
  const a = await get(id); folder = folder || 'INBOX'; page = Math.max(0, +page || 0);
  return withImap(a, async c => {
    const lock = await c.getMailboxLock(folder);
    try {
      const st = c.mailbox, out = []; let total, uids = null;
      if (q) { uids = ((await c.search({ or: [{ subject: q }, { from: q }, { to: q }, { body: q }] }, { uid: true })) || []).sort((x, y) => y - x); total = uids.length; uids = uids.slice(page * 30, page * 30 + 30); }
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
async function listAll(q) {
  const L = (await load()).accounts;
  const res = await Promise.all(L.map(a => list(a.id, 'INBOX', 0, q).then(r => Object.assign(r, { id: a.id }), e => ({ items: [], error: a.email + ': ' + e.message, id: a.id }))));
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
    const f = await folders(c), lock = await c.getMailboxLock(folder || 'INBOX'), set = uids.map(String).join(',');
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
async function folderList(id) { const a = await get(id); return withImap(a, folders); }
async function send(m) {
  const a = await get(m.acct), pass = dec(a.pass);
  const msg = { from: { name: a.name || '', address: a.email }, to: m.to, cc: m.cc || undefined, bcc: m.bcc || undefined, subject: m.subject || '', text: m.text || undefined, html: m.html || undefined, inReplyTo: m.inReplyTo || undefined, references: m.references && m.references.length ? m.references : undefined,
    attachments: (m.attachments || []).map(x => ({ filename: x.name, contentType: x.type, content: Buffer.from(x.data, 'base64') })) };
  let info; try { info = await smtp(a, pass).sendMail(msg); } catch (e) { throw err(502, 'smtp', 'Sending failed: ' + ((e && (e.response || e.message)) || 'unknown error')); }
  /* Gmail files sent mail by itself; other servers get a copy in Sent, like a normal mail app */
  let saved = !!a.sentAuto;
  if (!saved) try {
    const MailComposer = require('nodemailer/lib/mail-composer'), raw = await new MailComposer(Object.assign({}, msg, { messageId: info.messageId, date: new Date() })).compile().build();
    await withImap(a, async c => { const f = await folders(c); if (f.sent) { await c.append(f.sent, raw, ['\\Seen']); saved = true; } });
  } catch (e) { console.error('[allmail] sent copy', e && e.message); }
  return { ok: true, savedToSent: saved };
}
async function unread() {
  const L = (await load()).accounts, out = {};
  await Promise.all(L.map(a => withImap(a, c => c.status('INBOX', { unseen: true, messages: true, uidNext: true })).then(s => { out[a.id] = s; }, e => { out[a.id] = { error: e.message }; })));
  return out;
}
/** from the scheduler: a phone notification when new mail arrives in any account */
async function watch() {
  if (!BS.on()) return 0; const L = (await load()).accounts; if (!L.length) return 0;
  const seen = (await BS.getJSON(SEEN).catch(() => null)) || {}, st = await unread(); let changed = false, news = [];
  L.forEach(a => {
    const s = st[a.id]; if (!s || s.error || !s.uidNext) return;
    const prev = seen[a.id];
    if (prev && s.uidNext > prev.uidNext && s.unseen > 0) news.push({ a, n: Math.min(s.uidNext - prev.uidNext, s.unseen) });
    if (!prev || prev.uidNext !== s.uidNext) { seen[a.id] = { uidNext: s.uidNext }; changed = true; }
  });
  if (changed) await BS.putJSON(SEEN, seen);
  if (news.length) {
    const n = news.reduce((t, x) => t + x.n, 0);
    try { await require('./notify').event({ kind: 'allmail', title: n === 1 ? 'New email' : n + ' new emails', body: news.map(x => (x.a.label || x.a.email) + (x.n > 1 ? ' (' + x.n + ')' : '')).join(' · '), url: '/admin#allmail' }); } catch (e) { }
  }
  return news.length;
}
module.exports = { accounts, add, edit, remove, list, listAll, read, attachment, act, folderList, send, unread, watch };
