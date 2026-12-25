/* ============================================================
   CIEL ADMIN — wrong-password guard, shared by every place the admin password can be typed
   (/admin, Photo Book orders, Ciel Domains and the publish endpoint /api/save).
   After 5 wrong tries from one connection, or 30 from everywhere, sign-in stops for 15 minutes.
   The count is kept in the private Blob store (hq/signin-guard.json), so it holds on every server;
   only wrong tries write to it. Connections are stored as a short hash, never the address itself.
   ============================================================ */
const sec = require('../domains/security');
const { getStore } = require('../domains/store');
const BS = require('../photobooks/blobstore');
const PATH = 'hq/signin-guard.json', WIN = 15 * 60e3, PER = 5, ALL = 30;

const idOf = req => sec.sha('guard|' + sec.clientIp(req)).slice(0, 16);
async function read() {
  const now = Date.now(), d = (BS.on() && await BS.getJSON(PATH).catch(() => null)) || {}, by = {};
  Object.entries(d.by || {}).forEach(([k, l]) => { const x = (Array.isArray(l) ? l : []).filter(t => now - t < WIN); if (x.length) by[k] = x; });
  return by;
}
/** true = stop here. Also counts the try in this server's memory, so many tries sent at once are stopped too. */
async function blocked(req) {
  const id = idOf(req);
  if (!(await sec.rateLimit(getStore(), 'pw-burst', id, 10, 900))) return true;
  const by = await read();
  return (by[id] || []).length >= PER || Object.values(by).reduce((n, l) => n + l.length, 0) >= ALL;
}
async function wrong(req) {
  if (!BS.on()) return;
  try { const by = await read(), id = idOf(req); by[id] = (by[id] || []).concat([Date.now()]).slice(-PER * 2); await BS.putJSON(PATH, { by }); } catch (e) { console.error('[guard]', e && e.message); }
}
async function right(req) {
  if (!BS.on()) return;
  try { const by = await read(), id = idOf(req); if (by[id]) { delete by[id]; await BS.putJSON(PATH, { by }); } } catch (e) { console.error('[guard]', e && e.message); }
}
const MSG = 'Too many attempts. Wait 15 minutes and try again.';
module.exports = { blocked, wrong, right, MSG };
