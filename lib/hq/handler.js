/* ============================================================
   CIEL AFRICA HQ — server for /admin (behind /api/hq?route=…)
   Sign-in: the same ADMIN_PASSWORD session as Photo Book orders and
   Ciel Domains (HttpOnly cookie). Data lives in the private Vercel Blob
   store (hq/*.json, shop/orders/*.json); nothing here is public.
   ============================================================ */
const sec = require('../domains/security');
const { getStore } = require('../domains/store');
const BS = require('../photobooks/blobstore');
const NT = require('./notify');
const TEAM = require('./team');
const { AsyncLocalStorage } = require('async_hooks');
const ALS = new AsyncLocalStorage();
const GH = require('./github');
const MAIL = require('./mail');
const CMS = require('../../assets/hq/sitecms.js');
const POL = require('../../assets/hq/policies.js');

const COLLECTIONS = { tasks: 'hq/tasks.json', events: 'hq/events.json', notes: 'hq/notes.json', projects: 'hq/projects.json', invoices: 'hq/invoices.json', expenses: 'hq/expenses.json' };
const SHOP_STATUSES = ['paid', 'processing', 'fulfilled', 'delivered', 'cancelled', 'refunded'];

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const cleanML = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').slice(0, n || 4000);
const err = (status, code, message) => Object.assign(new Error(message), { status, code });

/* fields kept for each kind of record (everything else is dropped) */
const SHAPE = {
  /* src: where an automatic task came from (lead, order, whatsapp, message, pages); steps: a checklist, one per line, [x] when done;
     remind: '' | 1h | 3h | 1d — Ciel Admin nudges the phone while it waits */
  tasks: { title: 120, notes: 2000, status: 20, priority: 10, due: 10, tag: 40, ref: 40, assignee: 60, src: 20, link: 200, contact: 160, phone: 30, email: 190, steps: 4000, remind: 4, reminded: -1, nrem: -1, doneAt: -1, resumedAt: -1, key: 80 },
  events: { title: 120, notes: 2000, type: 20, date: 10, end: 10, start: 5, finish: 5, allDay: 0, location: 160, client: 120, ref: 40 },
  notes: { key: 200, text: 4000 },
  projects: { name: 120, client: 120, email: 190, phone: 30, desc: 4000, scope: 4000, start: 10, deadline: 10, status: 20, priority: 10, budget: 40, lead: 40, milestones: 4000, type: 60, category: 120, company: 120 },
  /* -1 = an amount in KES, -2 = invoice lines */
  invoices: { number: 30, kind: 10, client: 120, email: 190, phone: 30, address: 300, date: 10, due: 10, status: 20, notes: 1000, ref: 40, paidAt: 10, method: 40, code: 40, items: -2, discount: -1, delivery: -1, sentAt: -1, sentTo: 190, sentVia: 20, projTitle: 160, projDomain: 120, projDesc: 600, eta: 60, etaNote: 300, assumptions: 4000, schedule: -3, recurring: -4, preparedBy: 80, preparedRole: 80 },
  expenses: { date: 10, amount: -1, category: 30, note: 300, ref: 40 }
};
const MULTI = ['notes', 'text', 'desc', 'scope', 'milestones', 'assumptions', 'projDesc', 'steps'];
function shape(c, item) {
  const o = { id: /^[a-z0-9]{6,32}$/i.test(item.id || '') ? item.id : sec.randomId(9).replace(/[^a-z0-9]/gi, '').slice(0, 12) };
  Object.entries(SHAPE[c]).forEach(([k, n]) => {
    if (item[k] == null) return;
    if (n === 0) o[k] = !!item[k];
    else if (n === -1) o[k] = Math.max(0, Math.round((Number(item[k]) || 0) * 100) / 100);
    else if (n === -2) o[k] = (Array.isArray(item[k]) ? item[k] : []).slice(0, 60).map(l => ({ desc: clean(l.desc, 200), qty: Math.max(0, Math.round((Number(l.qty) || 0) * 100) / 100), price: Math.max(0, Math.round((Number(l.price) || 0) * 100) / 100) })).filter(l => l.desc || l.price);
    /* invoice payment schedule: [{ label, pct (share of the total), note }] */
    else if (n === -3) o[k] = (Array.isArray(item[k]) ? item[k] : []).slice(0, 8).map(l => ({ label: clean(l.label, 80), pct: Math.max(0, Math.min(100, Math.round((Number(l.pct) || 0) * 100) / 100)), note: clean(l.note, 160) })).filter(l => l.label || l.pct);
    /* recurring services, not in the one-time total: [{ service, monthly, annual, billing, about }] */
    else if (n === -4) o[k] = (Array.isArray(item[k]) ? item[k] : []).slice(0, 10).map(l => ({ service: clean(l.service, 80), monthly: Math.max(0, Math.round((Number(l.monthly) || 0) * 100) / 100), annual: Math.max(0, Math.round((Number(l.annual) || 0) * 100) / 100), billing: clean(l.billing, 80), about: clean(l.about, 240) })).filter(l => l.service);
    else if (MULTI.includes(k)) o[k] = cleanML(item[k], n);
    else o[k] = clean(item[k], n);
  });
  if (o.date && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) delete o.date;
  if (o.end && !/^\d{4}-\d{2}-\d{2}$/.test(o.end)) delete o.end;
  if (o.due && !/^\d{4}-\d{2}-\d{2}$/.test(o.due)) delete o.due;
  ['start', 'deadline', 'paidAt'].forEach(k => { if (o[k] && !/^\d{4}-\d{2}-\d{2}$/.test(o[k])) delete o[k]; });
  if (c === 'invoices') o.total = Math.max(0, Math.round(((o.items || []).reduce((n, l) => n + l.qty * l.price, 0) + (o.delivery || 0) - (o.discount || 0)) * 100) / 100);
  return o;
}

function createHandler(deps) {
  deps = deps || {};
  const now = () => (deps.now ? deps.now() : Date.now());
  const send = (res, code, obj, headers) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); Object.entries(headers || {}).forEach(([k, v]) => res.setHeader(k, v)); res.end(JSON.stringify(obj)); };
  async function body(req) {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    const parts = []; let n = 0;
    await new Promise((ok, no) => { req.on('data', c => { n += c.length; if (n > (req.__max || 512 * 1024)) { no(err(413, 'size', 'Too large.')); req.destroy(); } else parts.push(c); }); req.on('end', ok); req.on('error', no); });
    try { return parts.length ? JSON.parse(Buffer.concat(parts).toString()) : {}; } catch (e) { throw err(400, 'json', 'Invalid request.'); }
  }
  /* signed in as the owner, or as a team member who was given this part of Ciel Admin */
  const admin = req => {
    if (!sec.secret() || !process.env.ADMIN_PASSWORD) throw err(401, 'auth', 'Please sign in.');
    const w = req.__who;
    if (w && w.owner) return;
    if (w && w.member) { if (req.__route === 'save' ? TEAM.has(w.member, ['tasks', 'projects', 'leads', 'calendar', 'customers', 'invoices', 'reports']) : TEAM.allowed(w.member, req.__route, req.__q || {})) return; throw err(403, 'perm', 'Your account doesn’t have access to this. Ask Lorna to turn it on.'); }
    throw err(401, 'auth', 'Please sign in.');
  };
  const ownerOnly = req => { admin(req); if (!(req.__who && req.__who.owner)) throw err(403, 'perm', 'Only the main admin can do this.'); };
  const needBlob = () => { if (!BS.on()) throw err(503, 'storage', 'Connect the private Blob store to this project first.'); };
  async function read(c) { return (await BS.getJSON(COLLECTIONS[c]).catch(() => null)) || { items: [], v: 0 }; }

  const R = {};
  R.me = async req => {
    const w = await TEAM.who(req), d = w ? await TEAM.load() : null;
    const user = !w ? null : w.owner ? { role: 'owner', name: (d.owner && d.owner.name) || 'Lorna', title: (d.owner && d.owner.title) || 'Lead Developer & Creative Director', avatar: (d.owner && d.owner.avatar) || '', perms: TEAM.SECTIONS } : Object.assign({ role: 'member' }, TEAM.pub(w.member));
    return { ok: true, signedIn: !!w, user, setup: w ? { mail: MAIL.configured(), adminPassword: !!process.env.ADMIN_PASSWORD, storage: BS.on(), payments: !!(process.env.MPESA_CONSUMER_KEY && process.env.MPESA_PASSKEY), email: !!process.env.RESEND_API_KEY, publish: !!process.env.GITHUB_TOKEN, domainsDb: !!(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || BS.on()), mpesaEnv: process.env.MPESA_ENV || 'sandbox' } : { adminPassword: !!process.env.ADMIN_PASSWORD } };
  };
  R.login = async req => {
    const b = await body(req);
    if (!(await sec.rateLimit(getStore(), 'hq-login', sec.clientIp(req), 8, 900))) throw err(429, 'rate', 'Too many attempts. Wait 15 minutes and try again.');
    if (!sec.secret() || !process.env.ADMIN_PASSWORD) throw err(503, 'setup', 'Set ADMIN_PASSWORD in Vercel first (Project → Settings → Environment Variables), then redeploy.');
    const GUARD = require('./signin-guard');
    if (await GUARD.blocked(req)) throw err(429, 'rate', GUARD.MSG);
    const email = TEAM.cleanS(b.email, 160).toLowerCase();
    if (email) {
      /* a team member: their own email and password */
      const d = await TEAM.load(true), m = d.members.find(x => (x.email || '').toLowerCase() === email);
      if (!m || m.active === false || !TEAM.checkPw(m, String(b.password || ''))) { await GUARD.wrong(req); await new Promise(r => setTimeout(r, 400)); await log('Failed team sign-in', email); throw err(401, 'auth', m && m.active === false ? 'This account is switched off. Ask Lorna to turn it back on.' : 'Wrong email or password.'); }
      await GUARD.right(req);
      m.lastIn = now(); await TEAM.save(d).catch(() => { });
      await ALS.run({ who: { member: m } }, () => log('Signed in', m.name));
      return [{ ok: true }, { 'Set-Cookie': [TEAM.cookie(TEAM.cookieVal(m), TEAM.SESSION_H * 3600), sec.sessionCookie('', 0)] }];
    }
    if (!sec.checkPassword(b.password)) { await GUARD.wrong(req); await log('Failed sign-in', sec.clientIp(req)); throw err(401, 'auth', 'Wrong password.'); }
    await GUARD.right(req);
    await log('Signed in', '');
    return [{ ok: true }, { 'Set-Cookie': [sec.sessionCookie(sec.makeSession(), sec.SESSION_H * 3600), TEAM.cookie('', 0)] }];
  };
  R.logout = async () => [{ ok: true }, { 'Set-Cookie': [sec.sessionCookie('', 0), TEAM.cookie('', 0)] }];

  /* ---------- team accounts (the owner manages them) and everyone's own profile ---------- */
  R.team = async req => { ownerOnly(req); needBlob(); const d = await TEAM.load(true); return { ok: true, owner: { name: d.owner.name || 'Lorna', title: d.owner.title || 'Lead Developer & Creative Director', avatar: d.owner.avatar || '' }, members: d.members.map(TEAM.pub), sections: TEAM.SECTIONS }; };
  R['team-save'] = async req => {
    ownerOnly(req); needBlob(); req.__max = 256 * 1024; const b = await body(req), d = await TEAM.load(true);
    const name = TEAM.cleanS(b.name, 80), email = TEAM.cleanS(b.email, 160).toLowerCase();
    if (!name) throw err(400, 'name', 'Add their name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err(400, 'email', 'Add a valid email address.');
    if (d.members.some(x => x.email === email && x.id !== b.id)) throw err(400, 'email', 'Someone on the team already uses this email.');
    if (b.avatar !== undefined && !TEAM.okAvatar(b.avatar)) throw err(400, 'avatar', 'That picture couldn’t be used. Try a JPG or PNG.');
    let m = b.id ? d.members.find(x => x.id === b.id) : null, isNew = !m;
    if (b.id && !m) throw err(404, 'missing', 'That account no longer exists.');
    if (isNew) { if (String(b.password || '').length < 8) throw err(400, 'password', 'Give them a password of at least 8 characters.'); m = { id: 'u' + sec.randomId(6), createdAt: now(), ver: 1 }; d.members.push(m); }
    const was = m.active !== false;
    m.name = name; m.email = email; m.title = TEAM.cleanS(b.title, 60);
    m.perms = (Array.isArray(b.perms) ? b.perms : []).filter(p => TEAM.SECTIONS.indexOf(p) >= 0);
    m.active = b.active !== false;
    if (b.avatar !== undefined) m.avatar = b.avatar;
    if (b.password) { if (String(b.password).length < 8) throw err(400, 'password', 'Passwords need at least 8 characters.'); m.pass = TEAM.hash(String(b.password)); if (!isNew) m.ver = (m.ver || 1) + 1; }
    if (was && !m.active) m.ver = (m.ver || 1) + 1;
    await TEAM.save(d);
    await log(isNew ? 'Added a team member' : 'Updated a team member', name + ' · ' + (m.perms.length ? m.perms.join(', ') : 'no access'));
    return { ok: true, member: TEAM.pub(m) };
  };
  R['team-del'] = async req => { ownerOnly(req); needBlob(); const b = await body(req), d = await TEAM.load(true), m = d.members.find(x => x.id === b.id); if (!m) return { ok: true }; d.members = d.members.filter(x => x.id !== b.id); await TEAM.save(d); await log('Removed a team member', m.name); return { ok: true }; };
  R['profile-save'] = async req => {
    admin(req); needBlob(); req.__max = 256 * 1024; const b = await body(req), d = await TEAM.load(true), w = req.__who;
    if (b.avatar !== undefined && !TEAM.okAvatar(b.avatar)) throw err(400, 'avatar', 'That picture couldn’t be used. Try a JPG or PNG.');
    const name = b.name !== undefined ? TEAM.cleanS(b.name, 80) : null;
    if (w.owner) { d.owner = d.owner || {}; if (name) d.owner.name = name; if (b.title !== undefined) d.owner.title = TEAM.cleanS(b.title, 80); if (b.avatar !== undefined) d.owner.avatar = b.avatar; await TEAM.save(d); return { ok: true }; }
    const m = d.members.find(x => x.id === w.member.id); if (!m) throw err(401, 'auth', 'Please sign in.');
    if (name) m.name = name; if (b.avatar !== undefined) m.avatar = b.avatar;
    const head = {};
    if (b.newPassword) {
      if (!TEAM.checkPw(m, String(b.password || ''))) throw err(400, 'password', 'Your current password isn’t right.');
      if (String(b.newPassword).length < 8) throw err(400, 'password', 'Use at least 8 characters.');
      m.pass = TEAM.hash(String(b.newPassword)); m.ver = (m.ver || 1) + 1; head['Set-Cookie'] = TEAM.cookie(TEAM.cookieVal(m), TEAM.SESSION_H * 3600);
    }
    await TEAM.save(d); return [{ ok: true, user: Object.assign({ role: 'member' }, TEAM.pub(m)) }, head];
  };

  /* tasks, events and customer notes */
  R.list = async (req, q) => { admin(req); needBlob(); if (!COLLECTIONS[q.c]) throw err(400, 'c', 'Unknown list.'); const d = await read(q.c); return { ok: true, items: d.items, v: d.v }; };
  R.save = async req => {
    admin(req); needBlob(); const b = await body(req);
    if (!COLLECTIONS[b.c]) throw err(400, 'c', 'Unknown list.');
    if (req.__who && req.__who.member && !TEAM.allowed(req.__who.member, 'save', { c: b.c })) throw err(403, 'perm', 'Your account doesn’t have access to this. Ask Lorna to turn it on.');
    const d = await read(b.c);
    if (b.op === 'delete') d.items = d.items.filter(x => x.id !== b.id);
    else {
      const it = shape(b.c, b.item || {});
      if (b.c === 'tasks' && !it.title) throw err(400, 'title', 'Give the task a title.');
      if (b.c === 'events' && (!it.title || !it.date)) throw err(400, 'event', 'An event needs a title and a date.');
      if (b.c === 'projects' && !it.name) throw err(400, 'name', 'Give the project a name.');
      if (b.c === 'expenses' && (!it.amount || !it.date)) throw err(400, 'expense', 'A cost needs an amount and a date.');
      if (b.c === 'invoices') {
        if (!it.client || !(it.items || []).length) throw err(400, 'invoice', 'An invoice needs a client and at least one line.');
        const old = d.items.find(x => x.id === it.id);
        if (old) it.number = old.number;
        else { /* INV-2026-7363: the year and 4 random digits, never repeating one already used */
          const pre = (it.kind === 'receipt' ? 'RCT-' : 'INV-') + new Date(now()).getFullYear() + '-', used = new Set(d.items.map(x => String(x.number || '')));
          let no = ''; for (let t = 0; t < 60 && (!no || used.has(no)); t++) no = pre + String(1000 + require('crypto').randomInt(9000));
          it.number = no;
        }
      }
      const i = d.items.findIndex(x => x.id === it.id);
      if (b.c === 'tasks') {
        it.doneAt = it.status === 'done' ? ((i >= 0 && d.items[i].doneAt) || now()) : 0;
        /* back from waiting on the client: reminders count from now */
        if (i >= 0 && d.items[i].status === 'waiting' && it.status && it.status !== 'waiting') { it.resumedAt = now(); it.nrem = 0; }
      }
      if (i >= 0) d.items[i] = Object.assign({}, d.items[i], it, { updatedAt: now() });
      else { it.createdAt = now(); it.updatedAt = now(); d.items.push(it); }
      if (d.items.length > 3000) throw err(409, 'full', 'This list is full.');
      b.item = i >= 0 ? d.items[i] : it;
    }
    d.v = (d.v || 0) + 1; await BS.putJSON(COLLECTIONS[b.c], d);
    return { ok: true, item: b.item || null, v: d.v };
  };

  /* website shop orders (recorded by /api/stkquery when M-Pesa confirms a payment) */
  R['shop-orders'] = async req => {
    admin(req); if (!BS.on()) return { ok: true, storage: false, orders: [] };
    const files = await BS.listFiles('shop/orders/');
    /* records made only by the shared M-Pesa callback (a Photo Books or Domains payment) are not shop orders */
    const list = (await Promise.all(files.slice(0, 600).map(f => BS.getJSON(f.path).catch(() => null)))).filter(o => o && (o.history || []).some(h => h.status === 'awaiting_payment'));
    return { ok: true, storage: true, orders: list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) };
  };
  /* ---- digital products: files, the customer's download page, links ---- */
  const DL = require('./delivery');
  R['pf-list'] = async req => { admin(req); return { ok: true, storage: BS.on(), files: BS.on() ? await DL.files() : {} }; };
  /* the browser uploads straight to private Blob storage (large files); this only hands out a one-time token */
  R['pf-upload'] = async (req) => {
    const b = await body(req);
    if (b && b.type === 'blob.generate-client-token') admin(req);
    const { handleUpload } = require('@vercel/blob/client');
    return handleUpload({ body: b, request: req,
      onBeforeGenerateToken: async (pathname) => {
        const m = String(pathname).match(/^products\/([A-Za-z0-9_-]{1,60})\/[A-Za-z0-9_-]{6,20}\/[\w.\- ]{1,120}$/);
        if (!m || !DL.catalog()[m[1]]) throw err(400, 'path', 'Unknown product.');
        return { maximumSizeInBytes: 500 * 1024 * 1024, addRandomSuffix: false, allowOverwrite: false };
      },
      onUploadCompleted: async () => { } });
  };
  R['pf-key'] = async req => { admin(req); needBlob(); const b = await body(req); if (!DL.catalog()[b.id]) throw err(400, 'id', 'Unknown product. Publish it first, then add its file.'); return { ok: true, path: DL.fileKey(b.id, b.name) }; };
  R['pf-attach'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    if (!DL.catalog()[b.id]) throw err(400, 'id', 'Unknown product.');
    if (String(b.path || '').indexOf('products/' + b.id + '/') !== 0) throw err(400, 'path', 'Bad file.');
    const h = await require('@vercel/blob').head(b.path).catch(() => null); if (!h) throw err(404, 'missing', 'The upload didn’t finish. Try again.');
    const f = await DL.attach(b.id, { path: b.path, name: DL.safeName(b.name), size: h.size, type: h.contentType || 'application/octet-stream' });
    await log('Added a download file', b.id + ' · ' + f.name);
    return { ok: true, file: f };
  };
  R['pf-remove'] = async req => { admin(req); needBlob(); const b = await body(req); await DL.detach(String(b.id || '')); await log('Removed a download file', String(b.id || '')); return { ok: true }; };
  R['dl-info'] = async req => { const b = await body(req); return DL.summary(String(b.o || ''), String(b.k || '')); };
  R['dl'] = async (req, q) => { const f = await DL.fetchFile(String(q.o || ''), String(q.k || ''), String(q.f || '')); return { __stream: f }; };
  /** admin: the order's download link; make a new one (old link stops) or email it again */
  R['shop-link'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    const p = 'shop/orders/' + String(b.id || '').replace(/[^A-Za-z0-9_-]/g, '') + '.json', o = await BS.getJSON(p); if (!o) throw err(404, 'missing', 'Order not found.');
    if (!o.paid) throw err(409, 'unpaid', 'This order isn’t paid.');
    if (b.op === 'renew' || !o.dl) { if (!(o.lines || []).length) throw err(409, 'lines', 'This order was placed before downloads were set up, so it has no product list. Send the files by email instead.'); o.verified = true; if (o.dl) o.dlN = (o.dlN || 0) + 1; delete o.dl; DL.grant(o); o.history = (o.history || []).concat([{ status: 'download', at: now(), note: 'New download link made (30 days)' }]); await BS.putJSON(p, o); }
    let emailed = null; if (b.op === 'email') { emailed = await DL.emailLink(o); if (emailed) { o.history = (o.history || []).concat([{ status: 'download', at: now(), note: 'Download link emailed to ' + o.customer.email }]); await BS.putJSON(p, o); } }
    return { ok: true, url: DL.link(o), until: o.dl.until, emailed, order: o };
  };
  R['shop-status'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(b.id || '')) throw err(400, 'id', 'Bad order.');
    if (!SHOP_STATUSES.includes(b.status)) throw err(400, 'status', 'Unknown status.');
    const p = 'shop/orders/' + b.id + '.json', o = await BS.getJSON(p); if (!o) throw err(404, 'missing', 'Order not found.');
    o.status = b.status; o.history = (o.history || []).concat([{ status: b.status, at: now(), note: clean(b.note, 300) || undefined }]);
    await BS.putJSON(p, o); return { ok: true, order: o };
  };

  /* live updates: Ciel Admin polls this while open */
  /* the admin's phone check-up (admin.html): what was on screen when it locked up, written to the server log */
  R.diag = async req => { const w = req.__who; if (!w || !(w.owner || w.member)) throw err(401, 'auth', 'Please sign in.'); req.__max = 32 * 1024; const b = await body(req); console.log('[diag] ' + (w.owner ? 'owner' : 'member') + ' ' + JSON.stringify(b).slice(0, 15000)); return { ok: true }; };
  R.pulse = async req => { admin(req); const p = await NT.readPulse(), own = !!(req.__who && req.__who.owner); return { ok: true, v: p.v || 0, items: (p.items || []).filter(x => own || x.kind !== 'allmail').slice(0, 30) }; };
  /* phone / computer notifications */
  R['push-key'] = async req => { admin(req); const k = await NT.vapid(); if (!k) throw err(503, 'storage', 'Connect the private Blob store first.'); return { ok: true, key: k.publicKey }; };
  R['push-ack'] = async req => { admin(req); const b = await body(req); await NT.ack(String(b.id || '').slice(0, 20), +b.at || Date.now(), clean(b.device, 40) || 'phone').catch(() => { }); return { ok: true }; };
  R['push-sub'] = async req => { admin(req); const b = await body(req); if (b.op === 'remove') { await NT.removeSub(String(b.endpoint || '')); return { ok: true }; } return { ok: true, devices: await NT.addSub(b.sub, clean(b.label, 80), req.__who && req.__who.member ? req.__who.member.id : 'owner') }; };
  R['notify-prefs'] = async req => { admin(req); return { ok: true, prefs: await NT.prefs() }; };
  R['notify-prefs-save'] = async req => { admin(req); return { ok: true, prefs: await NT.savePrefs(await body(req)) }; };
  R['push-test'] = async req => { admin(req); const n = await NT.push({ title: 'Test alert · Ciel Admin', body: 'This is how new leads, orders and payments will reach you.', url: '/admin', tag: 'test', kind: 'test', urgent: true }); return { ok: true, sent: n }; };

  /* inbox: website form messages and WhatsApp orders (hq/inbox/*.json) */
  const INBOX_ST = ['new', 'pending', 'contacted', 'confirmed', 'paid', 'done', 'cancelled'];
  R.inbox = async req => {
    admin(req); if (!BS.on()) return { ok: true, storage: false, items: [] };
    const files = (await BS.listFiles('hq/inbox/')).sort((a, b) => (a.path < b.path ? 1 : -1)).slice(0, 400);
    const items = (await Promise.all(files.map(f => BS.getJSON(f.path).catch(() => null)))).filter(Boolean);
    /* pitches that came in before the filter (or slipped past it) are moved aside the first time they are seen */
    try {
      const PI = require('./pitch'), bl = await PI.blocklist(), moved = [];
      items.forEach(it => {
        if (it.kind === 'whatsapp' || it.junk || it.notJunk || it.project || /^(approved|in_progress|completed)$/.test(it.stage || '')) return;
        const why = PI.check(it, bl); if (!why) return;
        it.junk = why; it.stage = 'archived'; it.status = 'done'; it.priority = 'low'; it.history = (it.history || []).concat([{ status: 'filtered', at: now(), note: why }]); moved.push(it);
      });
      if (moved.length) { await Promise.all(moved.map(it => BS.putJSON('hq/inbox/' + it.id + '.json', it))); await PI.closeTasks(moved.map(it => it.id)); }
    } catch (e) { console.error('[hq] pitch sweep', e && e.message); }
    return { ok: true, storage: true, items: items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) };
  };
  R['inbox-status'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    if (!/^[A-Za-z0-9_-]{6,60}$/.test(b.id || '')) throw err(400, 'id', 'Bad item.');
    const p = 'hq/inbox/' + b.id + '.json';
    if (b.op === 'delete') { await BS.del([p]); return { ok: true }; }
    const o = await BS.getJSON(p); if (!o) throw err(404, 'missing', 'Not found.');
    if (b.status) { if (!INBOX_ST.includes(b.status)) throw err(400, 'status', 'Unknown status.'); o.status = b.status; o.history = (o.history || []).concat([{ status: b.status, at: now(), note: clean(b.note, 300) || undefined }]); }
    if (b.total != null) o.total = Math.max(0, Math.round(Number(b.total) || 0)) || null;
    if (b.read) o.read = true;
    /* "Not a lead" on a WhatsApp tap: close it and hide it from Orders and the inbox */
    if (b.junk === true) { o.junk = 'not a lead'; o.status = 'cancelled'; o.history = (o.history || []).concat([{ status: 'cancelled', at: now(), note: 'Not a lead' }]); }
    await BS.putJSON(p, o); return { ok: true, item: o };
  };
  /* leads: pipeline stage, priority, follow-up date and internal notes on a website inquiry */
  const STAGES = ['new', 'reviewing', 'awaiting', 'discovery', 'proposal_prep', 'proposal_sent', 'negotiation', 'approved', 'in_progress', 'completed', 'declined', 'archived'];
  /* Needs attention: items removed with a long press / right-click, kept for every device (pruned after 180 days) */
  R.attn = async req => { admin(req); needBlob(); const d = (await BS.getJSON('hq/attn.json').catch(() => null)) || { off: {} }; return { ok: true, off: d.off || {} }; };
  R['attn-set'] = async req => {
    admin(req); needBlob(); const b = await body(req), k = String(b.key || '').slice(0, 200);
    if (!k) throw err(400, 'key', 'Missing item.');
    const d = (await BS.getJSON('hq/attn.json').catch(() => null)) || { off: {} }; d.off = d.off || {};
    if (b.off) d.off[k] = now(); else delete d.off[k];
    const cut = now() - 180 * 864e5; Object.keys(d.off).forEach(x => { if (d.off[x] < cut) delete d.off[x]; });
    await BS.putJSON('hq/attn.json', d); return { ok: true, off: d.off };
  };

  R['lead-update'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    if (!/^[A-Za-z0-9_-]{6,60}$/.test(b.id || '')) throw err(400, 'id', 'Bad item.');
    const p = 'hq/inbox/' + b.id + '.json', o = await BS.getJSON(p); if (!o) throw err(404, 'missing', 'Not found.');
    if (b.stage) { if (!STAGES.includes(b.stage)) throw err(400, 'stage', 'Unknown stage.'); if (o.stage !== b.stage) o.history = (o.history || []).concat([{ status: 'stage:' + b.stage, at: now() }]); o.stage = b.stage; if (o.status === 'new') o.status = 'contacted'; }
    if (b.priority != null) o.priority = ['low', 'normal', 'high', 'urgent'].includes(b.priority) ? b.priority : 'normal';
    if (b.followUp !== undefined) o.followUp = /^\d{4}-\d{2}-\d{2}$/.test(b.followUp || '') ? b.followUp : null;
    if (b.project) o.project = clean(b.project, 40);
    if (b.note) o.notes = (o.notes || []).concat([{ at: now(), text: cleanML(b.note, 2000) }]).slice(-100);
    /* "Not a lead" moves it to Filtered and remembers the sender; "It's a real lead" brings it back */
    if (b.junk === true) { const PI = require('./pitch'); o.junk = 'marked as not a lead'; delete o.notJunk; o.stage = 'archived'; o.status = 'done'; o.priority = 'low'; o.history = (o.history || []).concat([{ status: 'filtered', at: now(), note: 'Not a lead' }]); await PI.remember(o); await PI.closeTasks([o.id]); }
    if (b.junk === false && o.junk) { const PI = require('./pitch'); delete o.junk; o.notJunk = true; o.stage = 'new'; o.status = 'new'; o.priority = 'high'; o.history = (o.history || []).concat([{ status: 'stage:new', at: now(), note: 'Back from Filtered' }]); await PI.remember(o, true); }
    await BS.putJSON(p, o); return { ok: true, item: o };
  };

  /* someone tapped a WhatsApp order link on the website: keep a quiet record (no phone alert, no bell, no task).
     A tap isn't an order; the real conversation happens in WhatsApp itself. */
  R.lead = async req => {
    req.__max = 16 * 1024; const b = await body(req);
    if (!(await sec.rateLimit(getStore(), 'hq-lead', sec.clientIp(req), 30, 3600))) return { ok: true };
    if (!BS.on()) return { ok: true };
    const text = cleanML(b.text, 2000).trim(); if (!text && !b.page) return { ok: true };
    const id = Date.now().toString(36) + sec.randomId(6).replace(/[^a-z0-9]/gi, '').slice(0, 6);
    const it = { id, kind: 'whatsapp', status: 'pending', createdAt: now(), source: clean(b.source, 40) || 'website', page: clean(b.page, 160), text,
      customer: { name: clean(b.name, 80), phone: clean(b.phone, 20).replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^0(\d{9})$/, '254$1'), email: clean(b.email, 190) }, total: Math.round(Number(b.total) || 0) || null,
      ref: 'WA-' + id.slice(-6).toUpperCase(), history: [{ status: 'pending', at: now(), note: 'Tapped “WhatsApp” on ' + (clean(b.page, 160) || 'the website') }] };
    await BS.putJSON('hq/inbox/' + id + '.json', it);
    return { ok: true };
  };

  /* ---------- email subscribers (website sign-up, double opt-in) and campaigns ---------- */
  const SUB = require('./subs');
  R.subscribe = async req => {
    req.__max = 8 * 1024; const b = await body(req);
    if (b.hp) return { ok: true, state: 'sent' };                                   // a bot filled the hidden field
    if (!(await sec.rateLimit(getStore(), 'hq-sub', sec.clientIp(req), 8, 3600))) throw err(429, 'rate', 'Too many tries from here. Please wait a little and try again.');
    return SUB.subscribe(b, deps.fetch);
  };
  R['sub-confirm'] = async req => {
    req.__max = 4 * 1024; const b = await body(req);
    if (!(await sec.rateLimit(getStore(), 'hq-subc', sec.clientIp(req), 40, 3600))) throw err(429, 'rate', 'Too many tries. Please wait a little.');
    const r = await SUB.confirm(b.k);
    if (r.fresh) {
      await NT.event({ kind: 'subscriber', title: 'New subscriber', body: r.sub.email + ' · ' + (SUB.SOURCES[r.sub.source] || 'Website'), url: '/admin#campaigns/subscribers' }); await log('New subscriber', r.email);
      if (!r.sub.welcomedAt) { try { await SUB.sendWelcome(r.sub, await SET.get('welcome'), deps.fetch); } catch (e) { console.error('[hq] welcome', e.message); } }
    }
    return { ok: true, email: r.email };
  };
  /* the unsubscribe page, and one-click unsubscribe from Gmail / Apple Mail (List-Unsubscribe-Post) */
  R['sub-unsub'] = async (req, q) => { let k = q.k; if (!k) { req.__max = 4 * 1024; k = (await body(req)).k; } return SUB.unsubscribe(k); };
  R.subs = async req => { admin(req); if (!BS.on()) return { ok: true, storage: false, items: [] }; return { ok: true, storage: true, email: !!process.env.RESEND_API_KEY, items: (await SUB.allSubs()).map(SUB.pub) }; };
  R['sub-admin'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    if (!/^[a-f0-9]{24}$/.test(b.id || '')) throw err(400, 'id', 'Bad subscriber.');
    const s = await SUB.getSub(b.id); if (!s) throw err(404, 'missing', 'Subscriber not found.');
    if (b.op === 'delete') { await BS.del(['hq/subs/' + b.id + '.json']); await log('Deleted a subscriber', s.email); return { ok: true }; }
    if (b.op === 'unsubscribe') { s.status = 'unsubscribed'; s.unsubscribedAt = now(); await SUB.putSub(s); await log('Unsubscribed', s.email); return { ok: true, item: SUB.pub(s) }; }
    throw err(400, 'op', 'Unknown action.');
  };
  R.camps = async req => { admin(req); if (!BS.on()) return { ok: true, storage: false, items: [] }; return { ok: true, storage: true, email: !!process.env.RESEND_API_KEY, from: process.env.MAIL_FROM || 'Ciel Africa <hello@cielafrica.com>', items: await SUB.listCamps() }; };
  R['camp-save'] = async req => {
    admin(req); needBlob(); req.__max = 64 * 1024; const b = await body(req);
    const old = b.id ? await SUB.getCamp(b.id) : null;
    if (old && !/^(draft|scheduled)$/.test(old.status)) throw err(409, 'sent', 'This campaign has already gone out. Duplicate it to send a new one.');
    const c = SUB.shapeCamp(b, old); await BS.putJSON(SUB.campPath(c.id), c); return { ok: true, item: c };
  };
  R['camp-del'] = async req => { admin(req); needBlob(); const b = await body(req); const c = await SUB.getCamp(b.id); if (c.status === 'sending') throw err(409, 'sending', 'Finish sending first.'); await BS.del([SUB.campPath(c.id)]); return { ok: true }; };
  R['camp-preview'] = async req => { admin(req); req.__max = 64 * 1024; const b = await body(req); const c = SUB.shapeCamp(b, null); return { ok: true, html: SUB.emailHtml(SUB.campEmail(c, null)) }; };
  R['camp-test'] = async req => { admin(req); needBlob(); const b = await body(req); const c = await SUB.getCamp(b.id); await SUB.sendTest(c, b.to, deps.fetch); await log('Sent a test campaign', c.subject + ' → ' + SUB.normEmail(b.to)); return { ok: true }; };
  R['camp-send'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    const r = await SUB.sendBatch(b.id, deps.fetch, 50);
    if (r.done && r.camp.sentAt && now() - r.camp.sentAt < 5000) await log('Sent a campaign', r.camp.subject + ' · ' + r.sent + ' people');
    r.camp = Object.assign({}, r.camp, { queue: undefined, done: undefined, failed: undefined }); return r;
  };

  R['camp-schedule'] = async req => {
    admin(req); needBlob(); const b = await body(req); const c = await SUB.getCamp(b.id);
    if (!/^(draft|scheduled)$/.test(c.status)) throw err(409, 'sent', 'This campaign is already going out.');
    if (b.at) { const t = Date.parse(b.at); if (!(t > now() - 60000)) throw err(400, 'at', 'Pick a time in the future.'); if (!c.subject || !c.title || !String(c.body || '').trim()) throw err(400, 'ready', 'Add a subject, headline and message first.'); c.status = 'scheduled'; c.sendAt = t; }
    else { c.status = 'draft'; delete c.sendAt; }
    c.updatedAt = now(); await BS.putJSON(SUB.campPath(c.id), c); return { ok: true, item: c };
  };
  /* while Ciel Admin is open it checks for scheduled campaigns that are due (the daily job catches the rest) */
  R['camp-due'] = async req => { admin(req); if (!BS.on()) return { ok: true }; return Object.assign({ ok: true }, await require('./daily').campaigns(deps.fetch, 25000)); };

  /* ---------- settings: business details, quick WhatsApp replies, welcome email, reviews ---------- */
  const SET = require('./settings');
  R['settings-get'] = async (req, q) => { admin(req); return { ok: true, key: q.k, value: await SET.get(String(q.k || '')) }; };
  R['settings-save'] = async req => { admin(req); needBlob(); req.__max = 64 * 1024; const b = await body(req); const v = await SET.save(String(b.k || ''), b.v); if (b.k === 'mail') aliasAt = 0; await log('Changed settings', String(b.k)); return { ok: true, value: v }; };

  /* ---------- receipts & invoices: the browser makes the PDF, this emails it ---------- */
  R['doc-email'] = async req => {
    admin(req); req.__max = 4 * 1024 * 1024; const b = await body(req);
    const to = SUB.normEmail(b.to); if (!SUB.okEmail(to)) throw err(400, 'to', 'Enter a valid email address.');
    if (!process.env.RESEND_API_KEY) throw err(503, 'email', 'Email sending isn’t set up (RESEND_API_KEY).');
    const pdf = String(b.pdf || ''); if (!/^[A-Za-z0-9+/=]+$/.test(pdf) || pdf.length > 3.5 * 1024 * 1024) throw err(400, 'pdf', 'The document is missing or too big.');
    const name = clean(b.filename, 80).replace(/[^\w.\- ]+/g, '_') || 'document.pdf', kind = b.kind === 'invoice' ? 'Invoice' : 'Receipt';
    const extra = (Array.isArray(b.extra) ? b.extra : []).slice(0, 6).map(a => ({ filename: clean(a.name, 120).replace(/[^\w.\- ()]+/g, '_') || 'file', content: String(a.data || ''), content_type: clean(a.type, 80) || 'application/octet-stream' })).filter(a => /^[A-Za-z0-9+/=]+$/.test(a.content));
    if ((pdf.length + extra.reduce((n, a) => n + a.content.length, 0)) * 0.75 > 3.3 * 1024 * 1024) throw err(413, 'size', 'The files are too big together (3 MB at most).');
    const m = { kicker: kind, title: clean(b.title, 140) || kind, body: cleanML(b.message, 3000) || ('Please find your ' + kind.toLowerCase() + ' attached.'), foot: '<p style="margin:0">Questions about this ' + kind.toLowerCase() + '? Just reply to this email.</p>' };
    const r = await (deps.fetch || fetch)('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Ciel Africa <hello@cielafrica.com>', to: [to], subject: clean(b.subject, 200) || kind + ' from Ciel Africa', html: SUB.emailHtml(m), reply_to: 'hello@cielafrica.com', attachments: [{ filename: name.replace(/(\.pdf)?$/i, '.pdf'), content: pdf, content_type: 'application/pdf' }].concat(extra) }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw err(502, 'resend', 'The email service said: ' + (j.message || 'HTTP ' + r.status)); }
    await log('Emailed ' + kind.toLowerCase(), clean(b.ref, 40) + ' → ' + to);
    return { ok: true };
  };

  /* ---------- reviews ---------- */
  const REV = require('./reviews');
  R['review-info'] = async req => { const b = await body(req); return REV.info(b.k); };
  R['review-submit'] = async req => {
    req.__max = 8 * 1024; const b = await body(req);
    if (!(await sec.rateLimit(getStore(), 'hq-rev', sec.clientIp(req), 10, 3600))) throw err(429, 'rate', 'Too many tries. Please wait a little.');
    const r = await REV.submit(b.k, b);
    await NT.event({ kind: 'review', title: 'New review · ' + '★'.repeat(r.stars), body: (r.name ? r.name + ': ' : '') + (r.text || '').slice(0, 100), url: '/admin#reviews' });
    return { ok: true };
  };
  R.reviews = async req => { admin(req); if (!BS.on()) return { ok: true, items: [] }; return { ok: true, items: await REV.all(), settings: await SET.get('reviews') }; };
  R['review-admin'] = async req => { admin(req); needBlob(); const b = await body(req); const r = await REV.admin(b); await log('Review ' + (b.op === 'save' ? (b.id ? 'edited' : 'added') : b.op), String((r && r.id) || b.id || '')); return { ok: true, item: r }; };
  R['reviews-public'] = async () => [{ ok: true, items: BS.on() ? await REV.publicList() : [] }, { 'Cache-Control': 'public, max-age=60, s-maxage=300' }];
  R['review-link'] = async req => { admin(req); const b = await body(req); if (!REV.okRef(b.ref)) throw err(400, 'ref', 'Bad order.'); if (!sec.secret()) throw err(503, 'setup', 'Missing signing secret.'); return { ok: true, url: REV.link(String(b.ref)) }; };
  R['review-ask'] = async req => {
    admin(req); const b = await body(req); const ref = String(b.ref || '');
    await REV.ask({ ref, email: SUB.normEmail(b.email), name: clean(b.name, 80) }, deps.fetch);
    if (/^PB-[0-9A-Z]{8}$/.test(ref)) { const o = await BS.getOrder(ref).catch(() => null); if (o) { o.reviewAsk = now(); await BS.saveOrder(o); } }
    await log('Asked for a review', ref); return { ok: true };
  };

  /* ---------- full backup of everything Ciel Admin keeps (no keys, no photos) ---------- */
  R.backup = async req => {
    ownerOnly(req); needBlob();
    const skip = /^hq\/(vapid|push-subs|team)\.json$|^hq\/site-versions\//;
    const files = (await BS.listFiles('hq/')).concat(await BS.listFiles('shop/orders/')).filter(f => /\.json$/.test(f.path) && !skip.test(f.path));
    const out = {};
    for (let i = 0; i < files.length; i += 40) await Promise.all(files.slice(i, i + 40).map(f => BS.getJSON(f.path).then(j => { out[f.path] = j; }, () => null)));
    const pb = await BS.listOrders(5000).catch(() => []);
    pb.forEach(o => { out['orders/' + o.ref + '/order.json'] = o; });
    await log('Downloaded a backup', Object.keys(out).length + ' records');
    return { ok: true, exportedAt: new Date(now()).toISOString(), note: 'Ciel Admin backup: orders, customers, messages, subscribers, campaigns, tasks, calendar, invoices, costs, reviews and settings. No passwords, keys or photos. Keep it private.', count: Object.keys(out).length, files: out };
  };

  /* ---------- activity log (hq/activity.json, newest first, last 500) ---------- */
  async function log(action, detail) {
    try { const d = (await BS.getJSON('hq/activity.json').catch(() => null)) || { items: [] }; const st = ALS.getStore(), by = st && st.who && st.who.member ? st.who.member.name : undefined; d.items.unshift({ at: now(), action: clean(action, 80), detail: clean(detail, 300), by }); d.items = d.items.slice(0, 500); await BS.putJSON('hq/activity.json', d); } catch (e) { console.error('[hq] log', e && e.message); }
  }
  R.activity = async req => { admin(req); return { ok: true, items: ((await BS.getJSON('hq/activity.json').catch(() => null)) || { items: [] }).items.slice(0, 200) }; };

  /* ---------- website: drafts, publishing and versions ---------- */
  R['site-status'] = async req => { admin(req); return { ok: true, github: GH.on(), repo: GH.REPO(), storage: BS.on() }; };
  R['site-draft'] = async req => { admin(req); return { ok: true, draft: BS.on() ? await BS.getJSON('hq/site-draft.json').catch(() => null) : null }; };
  R['site-draft-save'] = async req => {
    admin(req); needBlob(); req.__max = 4.4 * 1024 * 1024; const b = await body(req);
    if (b.clear) { await BS.del(['hq/site-draft.json']).catch(() => {}); return { ok: true }; }
    await BS.putJSON('hq/site-draft.json', { at: now(), model: b.model || null, items: b.items || null, photobooks: b.photobooks || null, uploads: b.uploads || null, order: b.order || null, services: Array.isArray(b.services) ? b.services.slice(0, 40) : null, pages: b.pages && typeof b.pages === 'object' ? b.pages : null, team: Array.isArray(b.team) ? b.team.slice(0, 40) : null });
    return { ok: true, at: now() };
  };
  R['site-publish'] = async req => {
    admin(req); req.__max = 4.4 * 1024 * 1024; const b = await body(req);
    if (!GH.on()) throw err(503, 'github', 'Publishing isn’t switched on yet: add GITHUB_TOKEN in Vercel (see Setup).');
    const files = [], summary = [];
    /* pages edited section by section in Ciel Admin (the browser lays the edits onto the newest page and sends it whole) */
    const pageHtml = {};
    if (b.pageHtml && typeof b.pageHtml === 'object') {
      const root = await GH.rootFiles();
      Object.keys(b.pageHtml).forEach(f => {
        const h = String(b.pageHtml[f] || '');
        if (!/^[a-z0-9-]+\.html$/.test(f) || /^(admin|admin-content|domains-admin)\.html$/.test(f) || root.indexOf(f) < 0) throw err(400, 'page', 'That page can’t be edited here: ' + f);
        if (h.length > 900000 || h.indexOf('<main id="main">') < 0 || !/<\/html>\s*$/.test(h)) throw err(400, 'page', 'The edited ' + f + ' looks incomplete. Nothing was published.');
        pageHtml[f] = h;
      });
      if (Object.keys(pageHtml).length) summary.push('pages: ' + Object.keys(pageHtml).join(', '));
    }
    if (b.model) {
      const m = b.model;
      if (!m.hero || !Array.isArray(m.sections) || !Array.isArray(m.nav) || !Array.isArray(m.footer)) throw err(400, 'model', 'The website content is incomplete.');
      const root = (await GH.rootFiles()).filter(p => /\.html$/.test(p) && !/^(admin|admin-content|domains-admin)\.html$/.test(p));
      const pages = await Promise.all(root.map(p => GH.read(p).then(c => ({ path: p, content: c }))));
      pages.forEach(p => { const base = pageHtml[p.path] || p.content; if (!/nav__links|<main id="main">/.test(base)) return; const out = CMS.apply(base, m, p.path); if (out !== p.content) files.push({ path: p.path, content: out }); delete pageHtml[p.path]; });
      files.push({ path: 'data/site.json', content: JSON.stringify(Object.assign({}, m, { publishedAt: now() }), null, 1) + '\n' });
      summary.push('website content');
    }
    Object.keys(pageHtml).forEach(f => files.push({ path: f, content: pageHtml[f] }));
    /* About page team: names, roles, words, photos and order */
    if (Array.isArray(b.team)) {
      const j = v => JSON.stringify(String(v == null ? '' : v));
      const list = b.team.filter(x => x && String(x.name || '').trim()).slice(0, 40).map((x, i) => ({ id: /^[a-z0-9-]{2,30}$/i.test(x.id || '') ? x.id : 'tm-' + String(i + 1).padStart(2, '0'), name: clean(x.name, 80), role: clean(x.role, 120), bio: clean(x.bio, 600), image: /^(assets\/img\/team\/[a-z0-9-]+\.(webp|jpg|png)|)$/i.test(String(x.image || '').split('?')[0]) ? String(x.image || '').split('?')[0] : '' }));
      const js = '/* ============================================================\n   CIEL AFRICA — Team (About page)\n   Edited in Ciel Admin → Website editor → Pages → About.\n   ============================================================ */\nwindow.CIEL = window.CIEL || {};\n\nwindow.CIEL.team = [\n' + list.map(m => '  { id:' + j(m.id) + ', name:' + j(m.name) + ', role:' + j(m.role) + ', bio:' + j(m.bio) + ', image:' + j(m.image) + ' }').join(',\n') + '\n];\n';
      const old = await GH.read('data/team.js').catch(() => '');
      if (js !== old) { files.push({ path: 'data/team.js', content: js }); summary.push('team'); }
    }
    /* Work page: the order of the case studies */
    if (b.order && Array.isArray(b.order.work) && b.order.work.length) {
      const js = await GH.read('data/work.js'), out = CMS.setOrder(js, 'work', b.order.work.filter(x => /^[a-z0-9-]{2,40}$/i.test(x)).slice(0, 200));
      if (out !== js) { files.push({ path: 'data/work.js', content: out }); summary.push('work order'); }
    }
    for (const [file, key] of [['data/products.js', 'products'], ['data/templates.js', 'templates']]) {
      const ch = b.items && b.items[key], ord = b.order && Array.isArray(b.order[key]) ? b.order[key].filter(x => /^[a-z0-9-]{2,40}$/i.test(x)).slice(0, 400) : null;
      if ((!ch || !Object.keys(ch).length) && !ord) continue;
      const js = await GH.read(file); let out = ch && Object.keys(ch).length ? CMS.setItems(js, ch, key) : js;
      if (ord) out = CMS.setOrder(out, key, ord);
      if (out !== js) { files.push({ path: file, content: out }); summary.push((ch && Object.keys(ch).length ? Object.keys(ch).length + ' ' + key : key + ' order')); }
    }
    /* the homepage's template cards are pre-rendered into index.html: rebuild them when templates change */
    const tf = files.find(f => f.path === 'data/templates.js');
    if (tf) try {
      const idx = await GH.read('index.html'), cards = await GH.read('assets/js/tplcards.js'), out = require('./homebuild')(tf.content, cards, idx);
      if (out && out !== idx) { files.push({ path: 'index.html', content: out }); summary.push('homepage'); }
    } catch (e) { console.error('[publish] homepage cards', e && e.message); }
    /* Services page: the cards, their order and prices */
    if (Array.isArray(b.services) && b.services.length) {
      const list = b.services.filter(x => x && String(x.name || '').trim()).map(x => ({ name: clean(x.name, 80), desc: clean(x.desc, 400), price: clean(x.price, 60) }));
      const html = await GH.read('services.html'), out = CMS.setServices(html, list);
      if (out !== html) { files.push({ path: 'services.html', content: out }); summary.push('services'); }
    }
    /* product and template pictures uploaded in Ciel Admin */
    const ups = b.uploads && typeof b.uploads === 'object' ? Object.keys(b.uploads) : [];
    ups.forEach(path => {
      if (!/^assets\/img\/(products|templates|site|team)\/[a-z0-9-]{2,60}\.(webp|jpg|png)$/.test(path)) throw err(400, 'upload', 'Bad image name.');
      const data = String(b.uploads[path] || ''); if (!data || data.length > 2.8 * 1024 * 1024) throw err(413, 'upload', 'An image is too big.');
      files.push({ path, base64: data });
    });
    if (ups.length) summary.push(ups.length + ' image' + (ups.length === 1 ? '' : 's'));
    if (b.photobooks) { const js = await GH.read('data/photobooks.js'), out = CMS.setPhotoBooks(js, b.photobooks); if (out !== js) { files.push({ path: 'data/photobooks.js', content: out }); summary.push('Photo Books prices'); } }
    /* the "from" price Google shows for /photobooks (structured data) follows the smallest book's price */
    if (b.photobooks && b.photobooks.tiers && typeof b.photobooks.tiers === 'object') {
      const t = b.photobooks.tiers, ks = Object.keys(t).map(Number).filter(k => Number(t[k]) > 0).sort((x, y) => x - y);
      if (ks.length) {
        const low = Math.round(Number(t[ks[0]])), html = await GH.read('photobooks/index.html').catch(() => null);
        const h2 = html && html.replace(/("priceCurrency":"KES","price":")\d+(")/, '$1' + low + '$2');
        if (h2 && h2 !== html) files.push({ path: 'photobooks/index.html', content: h2 });
      }
    }
    if (!files.length) return { ok: true, sha: null, message: 'Nothing changed.' };
    const msg = '[Ciel Admin] Publish ' + summary.join(', ') + (b.note ? ' — ' + clean(b.note, 120) : '');
    const sha = await GH.commit(files, msg + '\n\nPublished from Ciel Admin (cielafrica.com/admin).');
    const id = now().toString(36);
    if (BS.on()) {
      await BS.putJSON('hq/site-versions/' + id + '.json', { id, at: now(), sha, summary: summary.join(', '), note: clean(b.note, 120), model: b.model || null, items: b.items || null, photobooks: b.photobooks || null, order: b.order || null, services: b.services || null, team: b.team || null });
      await log('Catalogue', JSON.stringify(Object.keys((b.items && b.items.products) || {}).concat(Object.keys((b.items && b.items.templates) || {}))).slice(0, 280));
      await BS.del(['hq/site-draft.json']).catch(() => {});
    }
    await log('Published website', summary.join(', ') + ' · ' + files.length + ' files · ' + String(sha).slice(0, 7));
    return { ok: true, sha, files: files.map(f => f.path), stamp: b.model ? JSON.parse(files.find(f => f.path === 'data/site.json').content).publishedAt : null };
  };
  /* ---------- policy pages: edited in Ciel Admin, published as one commit (Vercel deploys it) ---------- */
  R['policy-publish'] = async req => {
    admin(req); req.__max = 1024 * 1024; const b = await body(req);
    const p = POL.LIST.find(x => x.id === b.id); if (!p) throw err(400, 'policy', 'Unknown policy.');
    if (!GH.on()) throw err(503, 'github', 'Publishing isn’t switched on yet: add GITHUB_TOKEN in Vercel (see Setup).');
    const m = POL.clean(Object.assign({}, b.model, { id: p.id, updated: new Date(now() + 3 * 3600e3).toISOString().slice(0, 10) }));
    if (!m.title || !m.sections.length) throw err(400, 'empty', 'A policy needs a title and at least one section.');
    const page = await GH.read(p.file), out = POL.apply(page, m);
    if (out === page) return { ok: true, sha: null, message: 'Nothing changed.' };
    const sha = await GH.commit([{ path: p.file, content: out }], '[Ciel Admin] Update ' + p.name + (b.note ? ' — ' + clean(b.note, 120) : '') + '\n\nPublished from Ciel Admin (cielafrica.com/admin).');
    await log('Published policy', p.name + ' · ' + String(sha).slice(0, 7));
    return { ok: true, sha, updated: m.updated };
  };
  R['policy-history'] = async (req, q) => {
    admin(req); const p = POL.LIST.find(x => x.id === q.id); if (!p) throw err(400, 'policy', 'Unknown policy.');
    if (!GH.on()) return { ok: true, items: [] };
    return { ok: true, items: await GH.history(p.file, 10).catch(() => []) };
  };
  R['site-versions'] = async req => {
    admin(req); if (!BS.on()) return { ok: true, items: [] };
    const fl = (await BS.listFiles('hq/site-versions/')).sort((a, b) => (a.path < b.path ? 1 : -1)).slice(0, 25);
    const items = (await Promise.all(fl.map(f => BS.getJSON(f.path).catch(() => null)))).filter(Boolean).map(v => ({ id: v.id, at: v.at, sha: v.sha, summary: v.summary, note: v.note, hasModel: !!v.model }));
    return { ok: true, items };
  };
  R['site-version'] = async (req, q) => { admin(req); if (!/^[a-z0-9]{4,20}$/.test(q.id || '')) throw err(400, 'id', 'Bad version.'); const v = await BS.getJSON('hq/site-versions/' + q.id + '.json'); if (!v) throw err(404, 'missing', 'Version not found.'); return { ok: true, version: v }; };

  /* ---------- website traffic from Vercel Web Analytics (needs VERCEL_TOKEN, read-only use) ---------- */
  R['web-analytics'] = async (req, q) => {
    admin(req);
    if (!process.env.VERCEL_TOKEN) return { ok: true, configured: false };
    const days = Math.min(365, Math.max(1, Math.round(+q.days || 30))), until = new Date(), since = new Date(Date.now() - days * 864e5);
    const base = 'https://api.vercel.com/v1/query/web-analytics/visits/aggregate?projectId=' + encodeURIComponent(process.env.VERCEL_PROJECT_ID || 'prj_c2CEPfvIOJc4VO4jRmnVOHId4xQq') + '&teamId=' + encodeURIComponent(process.env.VERCEL_TEAM_ID || 'team_vTRnveTUbWgrVG699Jx8OiP9') + '&since=' + since.toISOString() + '&until=' + until.toISOString();
    const get = async (by, limit) => {
      const r = await fetch(base + '&by=' + by + (limit ? '&limit=' + limit : ''), { headers: { Authorization: 'Bearer ' + process.env.VERCEL_TOKEN }, signal: AbortSignal.timeout(12000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const m = (j.error && (j.error.code || j.error.message)) || ('HTTP ' + r.status); throw err(r.status === 403 || r.status === 401 ? 503 : 502, 'vercel', /not_enabled/.test(m) ? 'Web Analytics is not switched on for this project yet (Vercel → cielafrica → Analytics → Enable).' : 'Vercel Analytics: ' + m); }
      return j;
    };
    const [day, pages, refs, countries, devices] = await Promise.all([get('day'), get('requestPath', 10), get('referrerHostname', 8), get('country', 8), get('deviceType', 4)]);
    return { ok: true, configured: true, days, day, pages, refs, countries, devices };
  };

  /* ---------- email: the real hello@ and lorna@ mailboxes (IMAP/SMTP) ---------- */
  const acct = v => (MAIL.ACCOUNTS[v] ? v : (() => { throw err(400, 'acct', 'Unknown mailbox.'); })());
  const folderName = v => { v = String(v || 'INBOX'); if (v.length > 120 || /[\r\n]/.test(v)) throw err(400, 'folder', 'Bad folder.'); return v; };
  /* the extra addresses are read from settings (kept for a minute) before any mail route */
  let aliasAt = 0;
  const aliases = async () => { if (Date.now() - aliasAt < 60000) return; try { const m = await SET.get('mail'); MAIL.setAliases(m.aliases); aliasAt = Date.now(); } catch (e) { } };
  R['mail-accounts'] = async req => { admin(req); aliasAt = 0; await aliases(); const st = await SET.get('mail').catch(() => null); return { ok: true, accounts: MAIL.configured(), mail: st }; };
  R['mail-settings'] = async req => { admin(req); needBlob(); req.__max = 64 * 1024; const b = await body(req); const v = await SET.save('mail', b.v); aliasAt = 0; return { ok: true, value: v }; };
  R['mail-unread'] = async req => { admin(req); return { ok: true, boxes: await MAIL.unread() }; };
  R['mail-folders'] = async (req, q) => { admin(req); return Object.assign({ ok: true }, await MAIL.folderList(acct(q.acct))); };
  R['mail-list'] = async (req, q) => {
    admin(req); await aliases(); const qs = clean(q.q, 80);
    if (q.acct === 'all') {
      const ids = MAIL.configured().filter(a => a.configured && !a.alias).map(a => a.id);
      const res = await Promise.all(ids.map(id => MAIL.list(id, 'INBOX', 0, qs).catch(e => ({ items: [], error: e.message, id }))));
      return { ok: true, items: [].concat.apply([], res.map(r => r.items)).sort((a, b) => b.date - a.date).slice(0, 40), errors: res.filter(r => r.error).map(r => r.error), unseen: res.reduce((n, r) => n + (r.unseen || 0), 0) };
    }
    const to = q.to && MAIL.ACCOUNTS[q.to] ? MAIL.ACCOUNTS[q.to].email : '';
    return Object.assign({ ok: true }, await MAIL.list(acct(q.acct), folderName(q.folder), q.page, qs, to));
  };
  R['mail-read'] = async (req, q) => { admin(req); return { ok: true, message: await MAIL.read(acct(q.acct), folderName(q.folder), Math.round(+q.uid)) }; };
  R['mail-att'] = async (req, q) => { admin(req); const a = await MAIL.attachment(acct(q.acct), folderName(q.folder), Math.round(+q.uid), Math.round(+q.i)); return { __binary: a.buf, type: a.type, name: a.name }; };
  R['mail-act'] = async req => {
    admin(req); const b = await body(req);
    if (!['read', 'unread', 'star', 'unstar', 'archive', 'trash', 'spam'].includes(b.op)) throw err(400, 'op', 'Unknown action.');
    const uids = (Array.isArray(b.uids) ? b.uids : [b.uids]).map(Number).filter(n => n > 0).slice(0, 200); if (!uids.length) throw err(400, 'uid', 'Nothing selected.');
    return MAIL.act(acct(b.acct), folderName(b.folder), uids, b.op);
  };
  R['mail-send'] = async req => {
    admin(req); await aliases(); req.__max = 4.4 * 1024 * 1024; const b = await body(req);
    const list = v => String(v || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
    const okAddr = x => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.replace(/^.*<([^>]+)>$/, '$1'));
    const to = list(b.to), cc = list(b.cc), bcc = list(b.bcc);
    if (!to.length) throw err(400, 'to', 'Add at least one recipient.');
    if (to.concat(cc, bcc).some(x => !okAddr(x))) throw err(400, 'to', 'One of the email addresses looks wrong.');
    const att = (Array.isArray(b.attachments) ? b.attachments : []).slice(0, 10).map(a => ({ name: clean(a.name, 120), type: clean(a.type, 80) || 'application/octet-stream', data: String(a.data || '') }));
    if (att.reduce((n, a) => n + a.data.length * 0.75, 0) > 3.2 * 1024 * 1024) throw err(413, 'size', 'Attachments are too big (3 MB in total).');
    const r = await MAIL.send({ acct: acct(b.acct), to, cc, bcc, subject: clean(b.subject, 300), html: typeof b.html === 'string' ? b.html.slice(0, 200000) : undefined, text: cleanML(b.text, 100000), inReplyTo: clean(b.inReplyTo, 300) || undefined, references: (Array.isArray(b.references) ? b.references : []).slice(-20).map(x => clean(x, 300)), attachments: att });
    await log('Sent email', MAIL.ACCOUNTS[b.acct].email + ' → ' + to.join(', ') + ' · ' + clean(b.subject, 80));
    return r;
  };

  /* ---------- All Mail: the owner's own accounts (Gmail and business mailboxes), apart from the Ciel inbox ---------- */
  const AM = require('./allmail');
  const amId = v => { v = String(v || ''); if (!/^m[0-9a-f]{10}$/.test(v)) throw err(400, 'acct', 'Unknown account.'); return v; };
  R['am-accounts'] = async req => { ownerOnly(req); needBlob(); return { ok: true, accounts: await AM.accounts(), home: await AM.home() }; };
  R['am-home'] = async req => { ownerOnly(req); needBlob(); const b = await body(req); return { ok: true, home: await AM.setHome(b.id === 'all' ? 'all' : amId(b.id)) }; };
  R['am-add'] = async req => { ownerOnly(req); needBlob(); req.__max = 16 * 1024; const b = await body(req); const a = await AM.add({ ciel: b.ciel === true, email: clean(b.email, 160), password: String(b.password || '').slice(0, 300), name: clean(b.name, 60), label: clean(b.label, 30), color: clean(b.color, 8), user: clean(b.user, 160), imapHost: clean(b.imapHost, 120), imapPort: +b.imapPort || 0, smtpHost: clean(b.smtpHost, 120), smtpPort: +b.smtpPort || 0 }); await log('All Mail: connected an account', a.email); return { ok: true, account: a }; };
  R['am-edit'] = async req => { ownerOnly(req); needBlob(); const b = await body(req); return { ok: true, account: await AM.edit({ id: amId(b.id), name: b.name === undefined ? undefined : clean(b.name, 60), label: b.label === undefined ? undefined : clean(b.label, 30), color: clean(b.color, 8), notify: typeof b.notify === 'boolean' ? b.notify : undefined }) }; };
  R['am-signout'] = async req => { ownerOnly(req); needBlob(); const b = await body(req); const a = await AM.signout(amId(b.id)); await log('All Mail: signed out', a.email); return { ok: true, account: a }; };
  R['am-order'] = async req => { ownerOnly(req); needBlob(); const b = await body(req); return { ok: true, accounts: await AM.order((Array.isArray(b.ids) ? b.ids : []).slice(0, 50).map(String)) }; };
  R['am-del'] = async req => { ownerOnly(req); needBlob(); const b = await body(req); await AM.remove(amId(b.id)); await log('All Mail: removed an account', ''); return { ok: true }; };
  R['am-unread'] = async req => { ownerOnly(req); return { ok: true, boxes: await AM.unread() }; };
  R['am-folders'] = async (req, q) => { ownerOnly(req); return Object.assign({ ok: true }, await AM.folderList(amId(q.acct))); };
  R['am-list'] = async (req, q) => { ownerOnly(req); const qs = clean(q.q, 80); const cat = clean(q.cat, 12); if (q.acct === 'all') return Object.assign({ ok: true }, await AM.listAll(qs, cat)); return Object.assign({ ok: true }, await AM.list(amId(q.acct), folderName(q.folder), q.page, qs, cat)); };
  R['am-read'] = async (req, q) => { ownerOnly(req); return { ok: true, message: await AM.read(amId(q.acct), folderName(q.folder), Math.round(+q.uid)) }; };
  R['am-att'] = async (req, q) => { ownerOnly(req); const a = await AM.attachment(amId(q.acct), folderName(q.folder), Math.round(+q.uid), Math.round(+q.i)); return { __binary: a.buf, type: a.type, name: a.name }; };
  R['am-act'] = async req => {
    ownerOnly(req); const b = await body(req);
    if (!['read', 'unread', 'star', 'unstar', 'archive', 'trash', 'spam'].includes(b.op)) throw err(400, 'op', 'Unknown action.');
    const uids = (Array.isArray(b.uids) ? b.uids : [b.uids]).map(Number).filter(n => n > 0).slice(0, 200); if (!uids.length) throw err(400, 'uid', 'Nothing selected.');
    return AM.act(amId(b.acct), folderName(b.folder), uids, b.op);
  };
  R['am-send'] = async req => {
    ownerOnly(req); req.__max = 4.4 * 1024 * 1024; const b = await body(req);
    const list = v => String(v || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
    const okAddr = x => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.replace(/^.*<([^>]+)>$/, '$1'));
    const to = list(b.to), cc = list(b.cc), bcc = list(b.bcc);
    if (!to.length) throw err(400, 'to', 'Add at least one recipient.');
    if (to.concat(cc, bcc).some(x => !okAddr(x))) throw err(400, 'to', 'One of the email addresses looks wrong.');
    const att = (Array.isArray(b.attachments) ? b.attachments : []).slice(0, 10).map(a => ({ name: clean(a.name, 120), type: clean(a.type, 80) || 'application/octet-stream', data: String(a.data || '') }));
    if (att.reduce((n, a) => n + a.data.length * 0.75, 0) > 3.2 * 1024 * 1024) throw err(413, 'size', 'Attachments are too big (3 MB in total).');
    return AM.send({ acct: amId(b.acct), from: clean(b.from, 160), to, cc, bcc, subject: clean(b.subject, 300), html: typeof b.html === 'string' ? b.html.slice(0, 200000) : undefined, text: cleanML(b.text, 100000), inReplyTo: clean(b.inReplyTo, 300) || undefined, references: (Array.isArray(b.references) ? b.references : []).slice(-20).map(x => clean(x, 300)), attachments: att });
  };

  /* ---------- Instagram (lib/hq/instagram.js) ---------- */
  const IG = require('./instagram');
  if (deps.fetch) IG.setFetch(deps.fetch);
  const igq = async (fn) => { try { return await fn(); } catch (e) { if (e.expired) e.message = 'Your Instagram connection has expired. Connect again from Ciel Admin → Instagram.'; throw e; } };
  R['ig-status'] = async req => { admin(req); return { ok: true, configured: IG.configured(), storage: BS.on(), redirect: IG.REDIRECT, account: IG.publicAccount(await IG.account()) }; };
  R['ig-connect'] = async req => { admin(req); needBlob(); return { ok: true, url: IG.connectUrl() }; };
  /* Instagram sends the browser here after sign-in (no admin cookie: the cookie is SameSite=Strict); the signed state proves it started in Ciel Admin */
  R['ig-callback'] = async (req, q) => {
    try { const a = await IG.callback(q); await log('Connected Instagram', '@' + a.username); return { __redirect: '/admin#instagram/connected' }; }
    catch (e) { console.error('[ig] callback', e.message); return { __redirect: '/admin#instagram/error/' + encodeURIComponent(String(e.message || 'Could not connect').slice(0, 160)) }; }
  };
  R['ig-token'] = async req => {
    admin(req); needBlob(); const b = await body(req);
    const a = await IG.connectToken(b.token);
    await log('Connected Instagram (access token)', '@' + a.username);
    return { ok: true, account: IG.publicAccount(a) };
  };
  R['ig-disconnect'] = async req => { admin(req); await IG.disconnect(); await log('Disconnected Instagram', ''); return { ok: true }; };
  R['ig-profile'] = async req => { admin(req); return Object.assign({ ok: true }, await igq(() => IG.profile())); };
  R['ig-insights'] = async (req, q) => { admin(req); return { ok: true, stats: await igq(() => IG.insights(Math.min(30, Math.max(1, +q.days || 7)))) }; };
  R['ig-media'] = async (req, q) => { admin(req); const r = await igq(() => IG.media(/^[\w=-]{1,400}$/.test(q.after || '') ? q.after : undefined)); return { ok: true, items: r.data || [], after: r.paging && r.paging.next && r.paging.cursors ? r.paging.cursors.after : null }; };
  R['ig-media-one'] = async (req, q) => { admin(req); if (!/^\d{5,30}$/.test(q.id || '')) throw err(400, 'id', 'Bad post.'); const [m, st] = await igq(() => Promise.all([IG.mediaOne(q.id), IG.mediaInsights(q.id, q.t)])); return { ok: true, item: m, stats: st }; };
  R['ig-media-comments'] = async req => { admin(req); const b = await body(req); if (!/^\d{5,30}$/.test(b.id || '')) throw err(400, 'id', 'Bad post.'); await igq(() => IG.setComments(b.id, !!b.on)); return { ok: true }; };
  R['ig-comments'] = async (req, q) => { admin(req); if (!/^\d{5,30}$/.test(q.id || '')) throw err(400, 'id', 'Bad post.'); const r = await igq(() => IG.comments(q.id)); return { ok: true, items: r.data || [] }; };
  R['ig-comment'] = async req => {
    admin(req); const b = await body(req); if (!/^\d{5,30}$/.test(b.id || '')) throw err(400, 'id', 'Bad comment.');
    if (b.op === 'reply') { if (!String(b.text || '').trim()) throw err(400, 'text', 'Write a reply.'); await igq(() => IG.reply(b.id, b.text)); }
    else if (b.op === 'hide' || b.op === 'unhide') await igq(() => IG.hide(b.id, b.op === 'hide'));
    else if (b.op === 'delete') await igq(() => IG.delComment(b.id));
    else if (b.op === 'comment') { if (!String(b.text || '').trim()) throw err(400, 'text', 'Write a comment.'); return { ok: true, item: await igq(() => IG.addComment(b.id, b.text)) }; }
    else throw err(400, 'op', 'Unknown action.');
    return { ok: true };
  };
  R['ig-like'] = async req => { admin(req); const b = await body(req); if (!/^\d{5,30}$/.test(String(b.id || ''))) throw err(400, 'id', 'Bad post.'); await igq(() => IG.like(b.kind === 'comment' ? 'comment' : 'media', String(b.id), b.on !== false)); return { ok: true }; };
  R['ig-media-del'] = async req => { admin(req); const b = await body(req); if (!/^\d{5,30}$/.test(String(b.id || ''))) throw err(400, 'id', 'Bad post.'); await igq(() => IG.deleteMedia(String(b.id))); await log('Deleted an Instagram post', String(b.id)); return { ok: true }; };
  R['ig-discover'] = async (req, q) => { admin(req); return Object.assign({ ok: true }, await igq(() => IG.discover(q.u, /^[\w=-]{1,400}$/.test(q.after || '') ? q.after : undefined))); };
  R['ig-feed'] = async (req, q) => { admin(req); return Object.assign({ ok: true }, await igq(() => IG.feed(q.force === '1', q.pull === '1'))); };
  R['ig-msgcheck'] = async req => { admin(req); return Object.assign({ ok: true }, await igq(() => IG.msgCheck())); };
  R['ig-follow-many'] = async req => { admin(req); needBlob(); const b = await body(req); return Object.assign({ ok: true }, await IG.followMany(b.usernames)); };
  /* designs: ready-made posts and stories waiting in the planner */
  R['ig-designs'] = async req => { admin(req); needBlob(); return { ok: true, items: (await IG.designs()).items.map(IG.designOut) }; };
  R['ig-design-save'] = async req => { admin(req); needBlob(); req.__max = 64 * 1024; const b = await body(req); const item = await IG.saveDesign(b); await log(b.id ? 'Edited an Instagram design' : 'Added an Instagram design', item.kind); return { ok: true, item }; };
  R['ig-tagsets'] = async req => { admin(req); return Object.assign({ ok: true }, await IG.tagSets()); };
  R['ig-tagsets-save'] = async req => { admin(req); needBlob(); const b = await body(req); return Object.assign({ ok: true }, await IG.saveTagSets(b.sets)); };
  R['ig-place'] = async req => { admin(req); const b = await body(req); return { ok: true, place: await igq(() => IG.place(b.q)) }; };
  R['ig-grid'] = async req => { admin(req); return { ok: true, items: await igq(() => IG.gridMedia()) }; };
  R['ig-sync'] = async req => { admin(req); needBlob(); const b = await body(req); const r = await igq(() => IG.syncPlan({ apply: !!b.apply, fix: !!b.fix, pairs: b.pairs && typeof b.pairs === 'object' ? b.pairs : {} })); if (b.apply) await log('Matched the planner with Instagram', r.newlyPosted.length + ' posted · ' + r.unmarked.length + ' back to ready'); return Object.assign({ ok: true }, r); };
  R['ig-design-order'] = async req => { admin(req); needBlob(); const b = await body(req); await IG.designOrder(b.ids); return { ok: true }; };
  R['ig-auto'] = async req => { admin(req); needBlob(); return { ok: true, auto: await IG.autoGet(), today: IG.nboDay() }; };
  R['ig-auto-save'] = async req => { admin(req); needBlob(); const b = await body(req); const a = await IG.autoSet(b), held = await IG.holdNow(); await log(a.on || a.stories ? 'Turned on Instagram auto-posting' : 'Turned off Instagram auto-posting', (a.on ? 'feed ' + a.time : '') + (a.stories ? ' stories ' + a.storyTime : '')); return { ok: true, auto: a, held, today: IG.nboDay() }; };
  R['ig-hook'] = async () => ({});   /* handled before the usual checks (Meta calls it) */
  R['ig-hook-setup'] = async req => { admin(req); return Object.assign({ ok: true }, await IG.hookSetup()); };
  R['ig-design-merge'] = async req => { admin(req); needBlob(); req.__max = 64 * 1024; const b = await body(req); const p = await IG.mergeDesigns(b); await log('Combined Instagram posts into a carousel', String((b.ids || []).length)); return { ok: true, design: p }; };
  R['ig-design-bulk'] = async req => { admin(req); needBlob(); req.__max = 128 * 1024; const b = await body(req); const n = await IG.bulkDesigns(b); await log(b.del ? 'Deleted Instagram designs' : 'Changed Instagram designs', String(n)); return { ok: true, n }; };
  R['ig-design-del'] = async req => { admin(req); needBlob(); const b = await body(req); await IG.delDesign(String(b.id || '')); await log('Deleted an Instagram design', ''); return { ok: true }; };
  R['ig-following'] = async req => { admin(req); return Object.assign({ ok: true }, await IG.following()); };
  R['ig-follow'] = async req => { admin(req); needBlob(); const b = await body(req); return Object.assign({ ok: true }, await IG.setFollow(b.username, b.on !== false, b)); };
  R['ig-tags'] = async (req, q) => { admin(req); const r = await igq(() => IG.tags(/^[\w=-]{1,400}$/.test(q.after || '') ? q.after : undefined)); return { ok: true, items: r.data || [], after: r.paging && r.paging.next && r.paging.cursors ? r.paging.cursors.after : null }; };
  R['ig-watch'] = async (req, q) => { admin(req); return await IG.watch(q.force === '1'); };
  R['ig-convos'] = async (req, q) => { admin(req); const r = await igq(() => IG.conversations(/^[\w=-]{1,400}$/.test(q.after || '') ? q.after : undefined)); const a = await IG.account(); return { ok: true, me: a && a.userId, items: r.data || [], after: r.paging && r.paging.next && r.paging.cursors ? r.paging.cursors.after : null }; };
  R['ig-thread'] = async (req, q) => { admin(req); if (!/^[\w=-]{5,200}$/.test(q.id || '')) throw err(400, 'id', 'Bad conversation.'); return Object.assign({ ok: true }, await igq(() => IG.thread(q.id))); };
  R['ig-send'] = async req => {
    admin(req); const b = await body(req);
    if (!/^\d{5,30}$/.test(String(b.to || ''))) throw err(400, 'to', 'Bad recipient.');
    if (!String(b.text || '').trim() && !b.image) throw err(400, 'text', 'Write a message.');
    if (b.image && !IG.okMediaPath(b.image)) throw err(400, 'image', 'Bad image.');
    await igq(() => IG.sendMessage(b.to, b.text, b.image));
    return { ok: true };
  };
  R['ig-posts'] = async req => { admin(req); needBlob(); const d = await IG.posts(); const u = m => m.src || (m.path ? IG.fileUrl(m.path, 2) : ''); return { ok: true, items: d.items.map(p => Object.assign({}, p, { media: p.media.map(m => Object.assign({}, m, { url: u(m) })), cover: p.cover ? Object.assign({}, p.cover, { url: u(p.cover) }) : undefined })) }; };
  R['ig-post-save'] = async req => {
    admin(req); needBlob(); req.__max = 64 * 1024; const b = await body(req), d = await IG.posts();
    const i = b.id ? d.items.findIndex(x => x.id === b.id) : -1, old = i >= 0 ? d.items[i] : null;
    if (old && (old.status === 'published' || old.status === 'processing')) throw err(409, 'locked', old.status === 'published' ? 'This post is already on Instagram. Instagram doesn’t let apps change a published caption.' : 'This post is being published right now.');
    const p = IG.shapePost(b, old);
    if (p.status === 'scheduled' || p.status === 'paused') { const bad = IG.check(p); if (bad) throw err(400, 'post', bad); if (p.status === 'scheduled' && p.at < Date.now() - 60e3) throw err(400, 'at', 'Pick a time in the future (or tap Post now).'); }
    if (i >= 0) d.items[i] = p; else d.items.push(p);
    await IG.savePosts(d); await log(p.status === 'scheduled' ? 'Scheduled an Instagram post' : p.status === 'paused' ? 'Paused an Instagram post' : 'Saved an Instagram draft', p.type + (p.at ? ' · ' + new Date(p.at).toISOString() : ''));
    return { ok: true, item: p };
  };
  R['ig-post-del'] = async req => {
    admin(req); needBlob(); const b = await body(req), d = await IG.posts(), p = d.items.find(x => x.id === b.id);
    if (!p) return { ok: true };
    if (p.status === 'processing') throw err(409, 'busy', 'This post is being published right now.');
    d.items = d.items.filter(x => x.id !== b.id); await IG.savePosts(d);
    const still = new Set(); d.items.forEach(x => x.media.forEach(m => still.add(m.path)));
    const des = await IG.designs().catch(() => ({ items: [] })); des.items.forEach(z => (z.paths || []).concat(z.videoPath || []).forEach(x => still.add(x)));   /* a design's own pictures stay */
    if (p.status !== 'published') await BS.del(p.media.map(m => m.path).filter(x => x && !still.has(x))).catch(() => { });
    await log('Deleted an Instagram ' + (p.status === 'published' ? 'post record' : p.status), p.type);
    return { ok: true };
  };
  R['ig-post-now'] = async req => { admin(req); needBlob(); const b = await body(req); const r = await igq(() => IG.publishNow(String(b.id || ''))); await log('Published to Instagram', r.post.type); return Object.assign({ ok: true }, r); };
  R['ig-key'] = async req => { admin(req); needBlob(); const b = await body(req); return { ok: true, path: IG.mediaKey(b.name) }; };
  R['ig-upload'] = async (req) => {
    const b = await body(req);
    if (b && b.type === 'blob.generate-client-token') admin(req);
    const { handleUpload } = require('@vercel/blob/client');
    return handleUpload({ body: b, request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!IG.okMediaPath(pathname)) throw err(400, 'path', 'Bad file.');
        return { maximumSizeInBytes: 300 * 1024 * 1024, addRandomSuffix: false, allowOverwrite: false, allowedContentTypes: ['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'] };
      },
      onUploadCompleted: async () => { } });
  };
  R['ig-file'] = async (req, q) => ({ __igfile: q.k, __dl: q.dl });
  R['ig-file-url'] = async req => { admin(req); const b = await body(req); if (!IG.okMediaPath(b.path)) throw err(400, 'path', 'Bad file.'); return { ok: true, url: IG.fileUrl(b.path, 2) }; };
  /* publishes scheduled posts; called every ~15 min by GitHub Actions and whenever Ciel Admin is open */
  /* the scheduler calls this every ~15 min; it also checks for new activity when asked (&watch=1, twice an hour) */
  R['ig-cron'] = async (req, q) => { try { await require('./autotask').remind(NT); } catch (e) { console.error('[hq] remind', e.message); } const r = await IG.runDue(30000); try { r.synced = await IG.syncQuiet(); } catch (e) { console.error('[ig] sync', e.message); } if (new Date().getUTCMinutes() % 30 < 10) { try { r.feed = await IG.warmFeed(); } catch (e) { console.error('[ig] feed', e.message); } }   /* the home feed refreshes every half hour (storage writes are limited) */ if (!q || q.watch !== '0') { try { r.watch = (await IG.watch(false, true)).new || 0; } catch (e) { console.error('[ig] watch', e.message); } } try { r.allmail = await Promise.race([AM.watch(), new Promise(res => setTimeout(() => res('slow'), 30000))]); } catch (e) { console.error('[allmail] watch', e.message); } return r; };

  return async function handler(req, res) {
    const u = new URL(req.url, 'http://x'), q = Object.fromEntries(u.searchParams.entries()), route = q.route || '';
    try {
      const fn = R[route]; if (!fn) throw err(404, 'route', 'Not found.');
      if (route === 'ig-hook') return await IG.hook(req, res, q);
      const isGet = ['team', 'policy-history', 'attn', 'me', 'list', 'shop-orders', 'pulse', 'push-key', 'inbox', 'activity', 'site-status', 'site-draft', 'site-versions', 'site-version', 'web-analytics', 'mail-accounts', 'mail-unread', 'mail-folders', 'mail-list', 'mail-read', 'mail-att', 'am-accounts', 'am-unread', 'am-folders', 'am-list', 'am-read', 'am-att', 'pf-list', 'dl', 'notify-prefs', 'subs', 'camps', 'settings-get', 'reviews', 'reviews-public', 'backup', 'ig-status', 'ig-connect', 'ig-callback', 'ig-profile', 'ig-insights', 'ig-media', 'ig-media-one', 'ig-comments', 'ig-convos', 'ig-thread', 'ig-posts', 'ig-file', 'ig-cron', 'ig-discover', 'ig-feed', 'ig-following', 'ig-tags', 'ig-watch', 'ig-designs', 'ig-msgcheck', 'ig-auto', 'ig-tagsets', 'ig-grid'].includes(route);
      if (isGet ? req.method !== 'GET' : req.method !== 'POST') throw err(405, 'method', 'Method not allowed.');
      if (!isGet && route !== 'pf-upload' && route !== 'ig-upload' && !(route === 'sub-unsub' && q.k) && !sec.sameOrigin(req)) throw err(403, 'origin', 'Blocked.');
      req.__route = route; req.__q = q; await TEAM.who(req);
      const out = await ALS.run({ who: req.__who }, () => fn(req, q));
      if (out && out.__stream) return DL.stream(res, out.__stream);
      if (out && out.__igfile !== undefined) return IG.streamFile(res, out.__igfile, out.__dl);
      if (out && out.__redirect) { res.statusCode = 302; res.setHeader('Location', out.__redirect); res.setHeader('Cache-Control', 'no-store'); return res.end(); }
      if (out && out.__binary) { res.statusCode = 200; res.setHeader('Content-Type', out.type || 'application/octet-stream'); res.setHeader('Content-Disposition', 'attachment; filename="' + String(out.name || 'file').replace(/[^\w.\- ]+/g, '_') + '"'); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); return res.end(out.__binary); }
      if (Array.isArray(out)) return send(res, 200, out[0], out[1]);
      return send(res, 200, out);
    } catch (e) {
      const code = e && e.status ? e.status : 500;
      if (!e.status) console.error('[hq]', route, e);
      if (route === 'dl') { res.statusCode = code; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Download</title><body style="font-family:system-ui;max-width:560px;margin:3rem auto;padding:0 1rem;line-height:1.5"><h2>We couldn’t start the download</h2><p>' + String(e.status ? e.message : 'Something went wrong. Please try again.').replace(/[<>&]/g, '') + '</p><p><a href="javascript:history.back()">Back to your downloads</a></p>'); }
      return send(res, code, { ok: false, code: e.code || 'error', error: e.status ? e.message : 'Something went wrong. Please try again.' });
    }
  };
}
module.exports = { createHandler, SHOP_STATUSES };
