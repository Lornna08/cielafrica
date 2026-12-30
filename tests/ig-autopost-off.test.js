/* Auto-post switched off = nothing goes out. Run: node tests/ig-autopost-off.test.js (no network, storage is faked) */
process.env.IG_APP_SECRET = 'x'.repeat(32); process.env.BLOB_READ_WRITE_TOKEN = 'test';
const assert = require('assert'), BS = require('../lib/photobooks/blobstore'), store = {};
let hook = null;
BS.on = () => true; BS.getJSON = async k => k in store ? JSON.parse(JSON.stringify(store[k])) : null;
BS.putJSON = async (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); }; BS.del = async ks => ks.forEach(k => delete store[k]);
const NT = require.resolve('../lib/hq/notify'); require.cache[NT] = { id: NT, filename: NT, loaded: true, exports: { event: async () => { } } };
const IG = require(process.env.IG_LIB || '../lib/hq/instagram');
let live = 0, n = 0;
IG.setFetch(async (u, o) => {
  const s = String(u), j = x => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => x, text: async () => JSON.stringify(x) });
  if (hook) await hook(s);
  if (/media_publish/.test(s)) { live++; return j({ id: 'ig' + (++n) }); }
  if (/status_code/.test(s)) return j({ status_code: 'FINISHED' });
  return j({ id: 'c' + (++n), permalink: 'https://x' });
});
const A = 'hq/ig/auto.json', P = 'hq/ig/posts.json';
const reset = async auto => { Object.keys(store).forEach(k => delete store[k]); live = 0; hook = null; store['hq/ig/account.json'] = { token: 't', userId: '1', username: 'x', at: Date.now(), type: 'system' }; store[A] = Object.assign({ on: false, stories: false, reels: false, times: ['00:00'], storyTimes: ['00:00'] }, auto); };
const src = require('../data/ig-designs.json').items.find(z => z.kind === 'post' && z.src && z.src.length === 1).src[0];
const wait = o => { const p = IG.shapePost(Object.assign({ type: 'photo', caption: 'hi', media: [{ src, kind: 'image' }], at: Date.now() - 1000 }, o)); p.setAt = p.createdAt = Date.now() - 6e4; if (o && o.auto) p.auto = true; return p; };
const real = Date.now;
(async () => {
  Date.now = () => real() - (real() + 3 * 3600e3) % 864e5 + 12 * 3600e3;   /* midday in Nairobi, so today's slot is due */
  const t = async (name, f) => { await f(); console.log('ok  ' + name); };
  await t('on: the next design goes out', async () => { await reset({ on: true }); await IG.runDue(30000); assert.equal(live, 1); });
  await t('all off: nothing goes out', async () => { await reset({}); await IG.runDue(30000); assert.equal(live, 0); });
  await t('off: a post auto-post had already lined up goes back to the queue', async () => { await reset({}); store[P] = { items: [wait({ auto: true, planId: 'b-p-nx-kite' })] }; assert.equal(store[P].items[0].media.length, 1); await IG.runDue(30000); assert.equal(live, 0); assert.equal(store[P].items.length, 0); });
  await t('switched off while a post is being sent: it stops', async () => { await reset({ on: true }); hook = async s => { if (/status_code/.test(s)) await IG.autoSet({ on: false }); }; await IG.runDue(30000); assert.equal(live, 0); assert.equal(store[P].items.length, 0); hook = null; await IG.runDue(30000); assert.equal(live, 0); assert.equal(store[A].on, false); });
  await t('the scheduler cannot switch it back on', async () => { await reset({ on: true }); const g = BS.putJSON; BS.putJSON = async (k, v) => { if (k === P && store[A].on) store[A] = Object.assign({}, store[A], { on: false }); return g(k, v); }; await IG.runDue(30000); BS.putJSON = g; assert.equal(store[A].on, false); assert.equal(live, 0); });
  await t('switching off pauses what was scheduled by hand', async () => { await reset({ on: true }); store[P] = { items: [wait({ at: Date.now() + 5 * 3600e3 })] }; await IG.autoSet({ on: false }); assert.equal(await IG.holdNow(), 1); assert.equal(store[P].items[0].status, 'paused'); });
  await t('a post scheduled by hand after that still goes out', async () => { await reset({ on: false, offFeed: Date.now() - 1e6 }); store[P] = { items: [wait({})] }; await IG.runDue(30000); assert.equal(live, 1); });
  await t('grid off leaves stories alone; stories off stops them', async () => { await reset({ stories: true }); store[P] = { items: [wait({ type: 'story', auto: true })] }; await IG.runDue(30000); assert.ok(live >= 1); await reset({ on: true, feedDay: IG.nboDay(), feedN: 1 }); store[P] = { items: [wait({ type: 'story', auto: true })] }; await IG.runDue(30000); assert.equal(live, 0); });
  await t('used-up slots are remembered, so one slot sends one post', async () => { await reset({ on: true }); await IG.runDue(30000); await IG.runDue(30000); assert.equal(live, 1); });
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
