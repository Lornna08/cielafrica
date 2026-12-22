/* ============================================================
   CIEL AFRICA — /api/ledger  (Vercel Serverless Function)
   Shared storage for the CL–LG Savings Ledger at /ledger.
   Data lives in the private Vercel Blob store (BLOB_READ_WRITE_TOKEN):
     ledger/cl-lg/data.json     members, settings, transactions, rev
     ledger/cl-lg/access.json   PIN hashes, session secret, lockout state
     ledger/cl-lg/daily/<date>.json   one snapshot per day (safety copy)
   Nothing here is public. Every read and write needs a session token
   from a PIN sign-in. Owner PIN = full access, viewer PIN = read only.
   ============================================================ */
const crypto = require('crypto');
const BS = require('../lib/photobooks/blobstore');

const DATA = 'ledger/cl-lg/data.json';
const ACCESS = 'ledger/cl-lg/access.json';
const DAILY = d => 'ledger/cl-lg/daily/' + d + '.json';
const SESSION_H = 12; // hours
const FNV_SALT = 'cl-lg-ledger:'; // the PIN scheme of the original ledger page

const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const isPin = p => typeof p === 'string' && /^[0-9]{4}$/.test(p);
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); }
function scryptHash(pin, salt) { salt = salt || crypto.randomBytes(16).toString('hex'); return { salt, hash: crypto.scryptSync(pin, salt, 32).toString('hex') }; }
function scryptOk(pin, rec) { if (!rec || !rec.salt || !rec.hash) return false; const h = crypto.scryptSync(pin, rec.salt, 32); const want = Buffer.from(rec.hash, 'hex'); return want.length === h.length && crypto.timingSafeEqual(h, want); }
function safeEq(a, b) { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); }

function sign(secret, role) {
  const exp = Date.now() + SESSION_H * 3600e3;
  const body = role + '.' + exp;
  return body + '.' + crypto.createHmac('sha256', secret).update(body).digest('base64url');
}
function verify(secret, token) {
  const p = String(token || '').split('.');
  if (p.length !== 3 || !secret) return null;
  const body = p[0] + '.' + p[1];
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEq(mac, p[2]) || !(+p[1] > Date.now()) || (p[0] !== 'owner' && p[0] !== 'viewer')) return null;
  return p[0];
}

/* Personal names and long numbers (phone, account) never reach the viewer. */
function maskText(t) {
  return String(t || '').replace(/[A-Za-z]{3,}(?:[ \t]+[A-Za-z]{3,})+/g, '•••').replace(/\d{7,}/g, m => '•••' + m.slice(-3));
}
function forRole(doc, role) {
  const out = { members: doc.members, settings: doc.settings, transactions: doc.transactions, withdrawals: doc.withdrawals || [], rev: doc.rev, updatedAt: doc.updatedAt };
  if (role === 'viewer') out.transactions = doc.transactions.map(t => Object.assign({}, t, { details: t.maskNames === false ? maskText(t.details) : maskText(t.details), note: t.note || '' }));
  return out;
}

function cleanTx(t) {
  if (!t || typeof t !== 'object') return null;
  const a = t.allocation && typeof t.allocation === 'object' ? t.allocation : { method: 'auto' };
  const method = ['auto', 'manual', 'hold'].indexOf(a.method) >= 0 ? a.method : 'auto';
  const alloc = method === 'manual' ? { method, from: isDate(a.from) ? a.from : '', to: isDate(a.to) ? a.to : '', amount: +a.amount > 0 ? +a.amount : null } : { method };
  const amount = Math.round(+t.amount * 100) / 100;
  if (!t.id || !isDate(t.date) || !(amount > 0) || !t.memberId) return null;
  return {
    id: String(t.id).slice(0, 60), date: t.date, memberId: String(t.memberId).slice(0, 40), amount,
    reference: String(t.reference || '').slice(0, 80), details: String(t.details || '').slice(0, 400), note: String(t.note || '').slice(0, 300),
    maskNames: t.maskNames !== false, source: t.source === 'import' ? 'import' : 'manual', allocation: alloc,
    createdAt: String(t.createdAt || new Date().toISOString()).slice(0, 40),
    ...(t.repays ? { repays: String(t.repays).slice(0, 60) } : {}) /* pays back this withdrawal */
  };
}
/* Money taken out of the account: when, how much, what it was for. */
function cleanWd(w) {
  if (!w || typeof w !== 'object') return null;
  const amount = Math.round(+w.amount * 100) / 100;
  const reason = String(w.reason || '').trim().slice(0, 140);
  if (!w.id || !isDate(w.date) || !(amount > 0) || !reason) return null;
  /* by: 'both' = shared, nobody pays it back; a member id = that member took it and pays it back */
  return { id: String(w.id).slice(0, 60), date: w.date, amount, by: w.by && w.by !== 'both' ? String(w.by).slice(0, 40) : 'both', reason, reference: String(w.reference || '').trim().slice(0, 80),
    createdAt: String(w.createdAt || new Date().toISOString()).slice(0, 40) };
}
function cleanMember(m) {
  if (!m || !m.id || !m.code) return null;
  return { id: String(m.id).slice(0, 40), code: String(m.code).slice(0, 6).toUpperCase(), shareName: String(m.shareName || '').slice(0, 24), order: +m.order || 0,
    dailyAmount: m.dailyAmount == null || m.dailyAmount === '' ? null : +m.dailyAmount || 0, active: m.active !== false, startDate: isDate(m.startDate) ? m.startDate : null };
}
function cleanSettings(s) { return s && typeof s === 'object' ? JSON.parse(JSON.stringify(s)) : {}; }
function cleanAll(d) {
  const members = (Array.isArray(d && d.members) ? d.members : []).map(cleanMember).filter(Boolean);
  const ids = new Set(members.map(m => m.id));
  const transactions = (Array.isArray(d && d.transactions) ? d.transactions : []).map(cleanTx).filter(t => t && ids.has(t.memberId));
  const withdrawals = (Array.isArray(d && d.withdrawals) ? d.withdrawals : []).map(w => cleanWd(Object.assign({ reason: 'Withdrawal' }, w))).filter(Boolean)
    .map(w => (w.by === 'both' || ids.has(w.by) ? w : Object.assign(w, { by: 'both' })));
  if (!members.length) return null;
  return { members, transactions, withdrawals, settings: cleanSettings(d.settings) };
}

async function saveDoc(doc) {
  doc.rev = (doc.rev || 0) + 1;
  doc.updatedAt = new Date().toISOString();
  await BS.putJSON(DATA, doc);
  BS.putJSON(DAILY(doc.updatedAt.slice(0, 10)), doc).catch(() => {});
  return doc;
}

/* Lockout after wrong PINs: 5 tries, then 30 s, doubling every round, up to 1 hour. */
function lockedFor(acc) { const g = acc.guard || {}; return g.until && g.until > Date.now() ? Math.ceil((g.until - Date.now()) / 1000) : 0; }
async function failed(acc) {
  const g = acc.guard || { fails: 0, level: 0 };
  g.fails = (g.fails || 0) + 1;
  if (g.fails >= 5) { g.level = Math.min((g.level || 0) + 1, 8); g.until = Date.now() + Math.min(30e3 * Math.pow(2, g.level - 1), 3600e3); g.fails = 0; }
  acc.guard = g; await BS.putJSON(ACCESS, acc);
  return lockedFor(acc);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!BS.on()) return res.status(500).json({ ok: false, error: 'Storage is not connected.' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  try {
    const acc = await BS.getJSON(ACCESS);

    if (!acc) return res.status(503).json({ ok: false, error: 'The ledger is not set up yet.' });

    /* PIN sign-in */
    if (req.method === 'POST' && body.op === 'login') {
      const wait = lockedFor(acc);
      if (wait) return res.status(429).json({ ok: false, error: 'locked', wait });
      const pin = String(body.pin || '');
      let role = null;
      if (isPin(pin)) {
        if (acc.owner && acc.owner.hash ? scryptOk(pin, acc.owner) : acc.owner && acc.owner.fnv && safeEq(fnv(FNV_SALT + pin), acc.owner.fnv)) role = 'owner';
        else if (scryptOk(pin, acc.viewer)) role = 'viewer';
      }
      if (!role) { const w = await failed(acc); return res.status(401).json({ ok: false, error: 'wrong', wait: w }); }
      let dirty = false;
      if (role === 'owner' && acc.owner && !acc.owner.hash) { acc.owner = scryptHash(pin); dirty = true; } // upgrade the old page's hash
      if (acc.guard && (acc.guard.fails || acc.guard.level)) { acc.guard = { fails: 0, level: 0 }; dirty = true; }
      if (dirty) await BS.putJSON(ACCESS, acc);
      return res.status(200).json({ ok: true, role, token: sign(acc.secret, role), hours: SESSION_H });
    }

    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const role = verify(acc.secret, auth);
    if (!role) return res.status(401).json({ ok: false, error: 'signin' });

    if (req.method === 'GET') {
      const doc = await BS.getJSON(DATA);
      if (!doc) return res.status(404).json({ ok: false, error: 'No ledger data.' });
      if (req.query && req.query.rev && String(doc.rev) === String(req.query.rev)) return res.status(200).json({ ok: true, role, same: true, rev: doc.rev });
      return res.status(200).json(Object.assign({ ok: true, role }, forRole(doc, role)));
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
    if (role !== 'owner') return res.status(403).json({ ok: false, error: 'readonly' });

    if (body.op === 'access') {
      if (body.ownerPin != null) { if (!isPin(body.ownerPin)) return res.status(400).json({ ok: false, error: 'Your PIN must be 4 digits.' }); acc.owner = scryptHash(body.ownerPin); }
      if (body.viewerPin != null) { if (!isPin(body.viewerPin)) return res.status(400).json({ ok: false, error: 'The viewer PIN must be 4 digits.' }); acc.viewer = scryptHash(body.viewerPin); }
      if (body.ownerPin != null && body.viewerPin != null && body.ownerPin === body.viewerPin) return res.status(400).json({ ok: false, error: 'Use two different PINs.' });
      if (body.ownerPin != null && scryptOk(body.ownerPin, acc.viewer)) return res.status(400).json({ ok: false, error: 'That PIN is already the viewer PIN.' });
      if (body.viewerPin != null && scryptOk(body.viewerPin, acc.owner)) return res.status(400).json({ ok: false, error: 'That PIN is already your PIN.' });
      if (body.signOutAll) acc.secret = crypto.randomBytes(32).toString('hex');
      await BS.putJSON(ACCESS, acc);
      return res.status(200).json({ ok: true, token: body.signOutAll ? sign(acc.secret, 'owner') : undefined });
    }

    const doc = await BS.getJSON(DATA);
    if (!doc) return res.status(404).json({ ok: false, error: 'No ledger data.' });
    if (body.op === 'saveTx') {
      const t = cleanTx(body.tx);
      if (!t || !doc.members.some(m => m.id === t.memberId)) return res.status(400).json({ ok: false, error: 'That transaction is incomplete.' });
      const i = doc.transactions.findIndex(x => x.id === t.id);
      if (i >= 0) doc.transactions[i] = t; else doc.transactions.push(t);
    } else if (body.op === 'deleteTx') {
      doc.transactions = doc.transactions.filter(x => x.id !== String(body.id));
    } else if (body.op === 'saveWd') {
      const w = cleanWd(body.wd);
      if (!w) return res.status(400).json({ ok: false, error: 'That withdrawal needs a date, an amount and what it was for.' });
      if (w.by !== 'both' && !doc.members.some(m => m.id === w.by)) return res.status(400).json({ ok: false, error: 'Choose who made the withdrawal.' });
      doc.withdrawals = Array.isArray(doc.withdrawals) ? doc.withdrawals : [];
      const i = doc.withdrawals.findIndex(x => x.id === w.id);
      if (i >= 0) doc.withdrawals[i] = w; else doc.withdrawals.push(w);
    } else if (body.op === 'deleteWd') {
      doc.withdrawals = (doc.withdrawals || []).filter(x => x.id !== String(body.id));
    } else if (body.op === 'saveSettings') {
      doc.settings = cleanSettings(body.settings);
    } else if (body.op === 'saveMembers') {
      const ms = (Array.isArray(body.members) ? body.members : []).map(cleanMember).filter(Boolean);
      if (!ms.length) return res.status(400).json({ ok: false, error: 'No members.' });
      doc.members = ms;
    } else if (body.op === 'saveSettingsMembers') {
      const ms = (Array.isArray(body.members) ? body.members : []).map(cleanMember).filter(Boolean);
      if (!ms.length) return res.status(400).json({ ok: false, error: 'No members.' });
      doc.members = ms; doc.settings = cleanSettings(body.settings);
    } else if (body.op === 'replaceAll') {
      const clean = cleanAll(body.data);
      if (!clean) return res.status(400).json({ ok: false, error: 'That backup has no members.' });
      Object.assign(doc, clean);
    } else return res.status(400).json({ ok: false, error: 'Unknown action.' });
    await saveDoc(doc);
    return res.status(200).json(Object.assign({ ok: true, role }, forRole(doc, role)));
  } catch (e) {
    console.error('ledger', e && e.message);
    return res.status(500).json({ ok: false, error: 'The ledger could not be reached. Try again.' });
  }
};
