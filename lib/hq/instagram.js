/* ============================================================
   CIEL ADMIN — Instagram (Instagram API with Unified Login)
   Meta no longer offers "Instagram login" to new apps, so this uses Unified
   login: Facebook Login for Business with a login configuration (config_id).
   · connect: /admin → Instagram → Connect opens Meta's sign-in (with
     Instagram or Facebook); Meta sends the browser back to /api/ig-callback
     with a code, which is swapped for a business (system-user) token that
     doesn't expire. If Meta returns a normal user token instead, it is made
     long-lived (60 days) and renewed automatically.
   · posts: photo, carousel (2–10), reel and story; publish now or
     schedule. Scheduled posts are published by /api/hq?route=ig-cron
     (called every ~15 minutes by .github/workflows/instagram.yml, and
     whenever Ciel Admin is open).
   · messages (DMs), comments (reply, hide, delete), profile and stats.
   Media sits in the private Blob store (hq/ig/media/…); Instagram reads it
   through a signed link (/api/hq?route=ig-file&k=…) that only works for
   that one file.
   Needs: IG_APP_SECRET = the App secret (Meta app → App settings → Basic).
   The Meta App ID (1787373005877426) is built in. Optional: IG_CONFIG_ID (the Unified
   login configuration ID; defaults to Ciel's), IG_API_VERSION (default v26.0).
   The token never leaves the server.
   ============================================================ */
const crypto = require('crypto');
const sec = require('../domains/security');
const BS = require('../photobooks/blobstore');

const ACC = 'hq/ig/account.json', POSTS = 'hq/ig/posts.json', LOCK = 'hq/ig/lock.json';
const SITE = 'https://cielafrica.com';
const REDIRECT = SITE + '/api/ig-callback';
/* the permissions come from the login configuration in the Meta app (Instagram → API setup with Unified login) */
const SCOPES = ['instagram_basic', 'instagram_content_publish', 'instagram_manage_messages', 'instagram_manage_comments', 'instagram_manage_insights'];
const CONFIG_ID = () => /^\d{6,25}$/.test(process.env.IG_CONFIG_ID || '') ? process.env.IG_CONFIG_ID : '1867663284432366';
const ver = () => /^v\d+\.\d+$/.test(process.env.IG_API_VERSION || '') ? process.env.IG_API_VERSION : 'v26.0';
const G = p => 'https://graph.facebook.com/' + ver() + p;
const err = (status, code, message) => Object.assign(new Error(message), { status, code });
/* Ciel's Meta App ID is public (it appears in every sign-in link), so it is built in; IG_APP_ID isn't
   used any more (an Instagram app ID or a stray space there broke sign-in). For another Meta app, set
   META_APP_ID. */
const APP_ID = () => { const v = String(process.env.META_APP_ID || '').trim().replace(/^["']+|["']+$/g, '').trim(); return /^\d{10,20}$/.test(v) ? v : '1787373005877426'; };
const SECRET = () => String(process.env.IG_APP_SECRET || '').trim().replace(/^["']+|["']+$/g, '').trim();
const configured = () => !!SECRET();
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').slice(0, n || 2200);

/* ---------- small helpers ---------- */
let F = (...a) => fetch(...a);
function setFetch(f) { if (f) F = f; }
/* Instagram allows the app a limited number of calls an hour. When it says we're close (or over), looking at other
   accounts pauses for a while and the page shows what it already has; posting, messages and our own profile carry on. */
const RATE = [4, 17, 32, 613], COOLF = 'hq/ig/cool.json';
let COOL = 0, COOLREAD = 0;
async function cool(ms) { COOL = Math.max(COOL, Date.now() + ms); if (BS.on()) await BS.putJSON(COOLF, { until: COOL }).catch(() => { }); }
async function cooling() {
  if (COOL > Date.now()) return true;
  if (BS.on() && Date.now() - COOLREAD > 30e3) { COOLREAD = Date.now(); const d = await BS.getJSON(COOLF).catch(() => null); if (d && d.until) COOL = Math.max(COOL, d.until); }
  return COOL > Date.now();
}
async function call(url, opt) {
  const r = await F(url, Object.assign({ signal: AbortSignal.timeout(25000) }, opt || {}));
  let j = null; try { j = await r.json(); } catch (e) { }
  try {   /* Meta reports how much of the hour's allowance is used, in percent */
    const u = [r.headers.get('x-app-usage'), r.headers.get('x-business-use-case-usage')].filter(Boolean).join('');
    const pct = Math.max(0, ...(u.match(/"(call_count|total_time|total_cputime)":\s*(\d+)/g) || []).map(m => +m.split(':')[1]));
    if (pct >= 75) cool(pct >= 90 ? 40 * 60e3 : 15 * 60e3);
  } catch (e) { }
  if (!r.ok || (j && j.error)) {
    const e = (j && j.error) || {}, m = e.error_user_msg || e.message || ('Instagram error ' + r.status);
    if (RATE.includes(e.code)) { await cool(45 * 60e3); const x = err(429, 'ig-rate', 'Instagram needs a short break. This will show again in a few minutes.'); x.rate = true; x.ig = { code: e.code }; throw x; }
    const x = err(r.status === 401 || e.code === 190 ? 401 : 502, 'ig', m); x.ig = { code: e.code, sub: e.error_subcode, type: e.type }; if (e.code === 190) x.expired = true; throw x;
  }
  return j || {};
}
async function account() { return BS.on() ? await BS.getJSON(ACC).catch(() => null) : null; }
async function token() {
  const a = await account(); if (!a || !a.token) throw err(409, 'ig-connect', 'Connect your Instagram account first.');
  return a;
}
const q = o => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
async function get(path, params, a) {
  a = a || await token();
  try { return await call(G(path) + '?' + q(Object.assign({}, params, { access_token: a.token }))); }
  catch (e) {   /* the token works but can no longer see the account: it was unassigned in Business Settings */
    if (a.userId && path.indexOf('/' + a.userId) === 0 && e.ig && e.ig.code === 100 && e.ig.sub === 33) e.message = 'Meta no longer lets this connection see @' + (a.username || 'your account') + '. In Meta Business Settings → Users → System users → your system user → Assigned assets, add the Instagram account back with full control (and make sure the account is still in the business portfolio), then refresh.';
    throw e;
  }
}
async function post(path, params, a) { a = a || await token(); return call(G(path), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q(Object.assign({}, params, { access_token: a.token })) }); }
async function postJSON(path, obj, a) { a = a || await token(); return call(G(path), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.token }, body: JSON.stringify(obj) }); }
async function del(path, a) { a = a || await token(); return call(G(path) + '?access_token=' + encodeURIComponent(a.token), { method: 'DELETE' }); }

/* ---------- signed values (OAuth state, media links) ---------- */
function signed(obj, ttlSec) { const s = Buffer.from(JSON.stringify(Object.assign({ e: Math.floor(Date.now() / 1000) + ttlSec }, obj))).toString('base64url'); return s + '.' + sec.sign('ig|' + s); }
function unsign(t) {
  const [s, m] = String(t || '').split('.'); if (!s || !m || !sec.safeEq(m, sec.sign('ig|' + s))) return null;
  try { const o = JSON.parse(Buffer.from(s, 'base64url').toString()); return o.e > Date.now() / 1000 ? o : null; } catch (e) { return null; }
}
/** a public link to one private media file, for the admin preview (and as a fallback for Instagram) */
function fileUrl(path, days) { return SITE + '/api/hq?route=ig-file&k=' + signed({ p: path }, (days || 14) * 86400); }
/** what Instagram downloads: a file of the site itself (the ready-made designs in /assets/ig/), or a presigned link
    straight to the Blob store. Videos are often bigger than a function may send back (4.5 MB), which is why reels
    failed when Instagram read them through /api/hq; the presigned link has no such limit and supports ranges. */
const okSrc = s => /^\/assets\/ig\/[a-z]\/[\w.\-]+\.(jpg|mp4)$/.test(String(s || ''));
async function presigned(path, hours) {
  try {
    const B = require('@vercel/blob'), until = Date.now() + (hours || 6) * 3600e3;
    const t = await B.issueSignedToken({ pathname: path, operations: ['get'], validUntil: until });
    return (await B.presignUrl(t, { operation: 'get', pathname: path, access: 'private', validUntil: until })).presignedUrl;
  } catch (e) { console.error('[ig] presign', e.message); return fileUrl(path, 2); }
}
/* Instagram gets pictures at exactly 1080 px wide (its own shrinking of bigger ones is blurry): the site's
   designs have ready copies in assets/ig/q/ (tools/igq.py), uploads get one made the first time (igsize.js) */
const IQ = (() => { try { return new Set(require('../../data/ig-q.json')); } catch (e) { return new Set(); } })();
/* small grid thumbnails made by tools/igq.py (assets/ig/t/<folder>-<name>.jpg) */
const IT = (() => { try { return new Set(require('../../data/ig-t.json')); } catch (e) { return new Set(); } })();
const tOf = u => { const k = String(u || '').split('?')[0], m = /^\/assets\/ig\/([^/]+)\/([^/]+)$/.exec(k); return m && IT.has(k) ? '/assets/ig/t/' + m[1] + '-' + m[2].replace(/\.\w+$/, '.jpg') : ''; };
async function igUrl(m) {
  if (m && m.src && okSrc(m.src)) {
    const p = m.src.split('/');   // ['', 'assets', 'ig', '<folder>', '<name>']
    if (m.kind !== 'video' && IQ.has(m.src)) return SITE + '/assets/ig/q/' + p[3] + '/' + p[4].replace(/\.\w+$/, '.jpg');
    return SITE + m.src;
  }
  if (m && m.path && m.kind !== 'video') { const q = await require('./igsize').igPath(m.path); if (q) return presigned(q); }
  return presigned(m.path);
}

/* ---------- connect / disconnect ---------- */
function connectUrl() {
  if (!configured()) throw err(503, 'ig-setup', 'Add IG_APP_SECRET (your Meta App secret) in Vercel first, then redeploy.');
  if (!sec.secret()) throw err(503, 'setup', 'Missing signing secret.');
  return 'https://www.facebook.com/' + ver() + '/dialog/oauth?' + q({ client_id: APP_ID(), redirect_uri: REDIRECT, config_id: CONFIG_ID(), response_type: 'code', override_default_response_type: 'true', state: signed({ n: crypto.randomBytes(6).toString('hex') }, 900) });
}
const exchange = tok => call(G('/oauth/access_token') + '?' + q({ grant_type: 'fb_exchange_token', client_id: APP_ID(), client_secret: SECRET(), fb_exchange_token: tok }));
/** find the Instagram professional account the token can manage. Tries, in order: the accounts the
    token was granted (debug_token), /me/assigned_instagram_accounts, the business portfolio's accounts,
    and an account linked to a Facebook Page. Every step is logged (never the token). */
async function findAccount(a) {
  const F_ = 'id,username,name,profile_picture_url', notes = [], ids = [];
  const note = (step, e) => notes.push(step + ': ' + (e && e.message ? e.message.slice(0, 160) : e));
  const add = id => { id = String(id || ''); if (/^\d{5,25}$/.test(id) && !ids.includes(id)) ids.push(id); };
  /* 1 · what the token was granted, and on which accounts */
  let granted = [];
  try {
    const d = (await call(G('/debug_token') + '?' + q({ input_token: a.token, access_token: APP_ID() + '|' + SECRET() }))).data || {};
    granted = d.scopes || []; a.scopes = granted; a.tokenType = d.type || '';
    if (d.expires_at === 0) a.expiresAt = null; else if (d.expires_at > 0) a.expiresAt = d.expires_at * 1000;
    if (d.is_valid === false) throw err(400, 'ig-token', 'Meta says this access token isn’t valid' + (d.error && d.error.message ? ': ' + d.error.message : '.'));
    (d.granular_scopes || []).forEach(g => { if (/^instagram_/.test(g.scope)) (g.target_ids || []).forEach(add); });
    note('debug_token', 'type ' + (d.type || '?') + ', scopes ' + granted.join(' ') + ', ig targets ' + (ids.join(' ') || 'none'));
  } catch (e) { if (e.expired || e.code === 'ig-token') throw e; note('debug_token', e); }
  /* a user token (Facebook Login for Business, "User access token"): the Instagram account comes
     through the Facebook Page it is linked to; that also gives the Page token used for messages */
  const tryPages = async () => {
    try {
      const pages = ((await get('/me/accounts', { fields: 'id,name,access_token,instagram_business_account{' + F_ + '}', limit: 100 }, a)).data || []);
      note('pages', pages.length + ' pages, ' + pages.filter(p => p.instagram_business_account).length + ' with Instagram');
      const p = pages.find(x => x.instagram_business_account && (!ids.length || ids.includes(String(x.instagram_business_account.id)))) || pages.find(x => x.instagram_business_account);
      if (p) { const ig = p.instagram_business_account; return Object.assign(a, { userId: String(ig.id), username: ig.username, name: ig.name || '', picture: ig.profile_picture_url || '', via: 'page', pageId: String(p.id), pageName: p.name || '', pageToken: p.access_token || '' }); }
    } catch (e) { if (e.expired) throw e; note('pages', e); }
    return null;
  };
  if (a.tokenType && a.tokenType !== 'SYSTEM_USER') { const r = await tryPages(); if (r) { console.log('[ig] connect', notes.join(' | ')); return r; } }
  /* 2 · accounts assigned to the business token */
  if (!ids.length) { try { const r = await get('/me/assigned_instagram_accounts', { fields: 'id,username', limit: 50 }, a); (r.data || []).forEach(x => add(x.id)); note('assigned', (r.data || []).length + ' found'); } catch (e) { if (e.expired) throw e; note('assigned', e); } }
  /* 3 · the business portfolio's Instagram accounts */
  if (!ids.length) {
    try {
      const me = await get('/me', { fields: 'id,name,client_business_id' }, a); note('me', (me.name || '') + ' biz ' + (me.client_business_id || 'none'));
      if (me.client_business_id) for (const edge of ['instagram_accounts', 'owned_instagram_accounts', 'client_instagram_accounts']) {
        try { const r = await get('/' + me.client_business_id + '/' + edge, { fields: 'id,username', limit: 50 }, a); (r.data || []).forEach(x => add(x.id)); note(edge, (r.data || []).length + ' found'); if (ids.length) break; } catch (e) { note(edge, e); }
      }
    } catch (e) { if (e.expired) throw e; note('me', e); }
  }
  /* 4 · an Instagram account linked to a Facebook Page */
  if (!ids.length && (!a.tokenType || a.tokenType === 'SYSTEM_USER')) { const r = await tryPages(); if (r) { console.log('[ig] connect', notes.join(' | ')); return r; } }
  console.log('[ig] connect', notes.join(' | '));
  if (!ids.length) throw err(400, 'ig-none', 'No Instagram account was shared. Connect again and tick your Instagram account when Meta asks which accounts to share.');
  let ig = { id: ids[0] };
  try { ig = await get('/' + ids[0], { fields: F_ }, a); } catch (e) { if (e.expired) throw e; console.log('[ig] profile', e.message); }
  return Object.assign(a, { userId: String(ig.id || ids[0]), username: ig.username || '', name: ig.name || '', picture: ig.profile_picture_url || '', via: 'business' });
}
async function callback(qs) {
  if (qs.error) throw err(400, 'ig-denied', qs.error_description || qs.error_message || 'Sign-in was cancelled.');
  if (!unsign(qs.state)) throw err(400, 'ig-state', 'This sign-in link expired. Start again from Ciel Admin → Instagram.');
  const code = String(qs.code || '').replace(/#_$/, ''); if (!code) throw err(400, 'ig-code', 'Meta didn’t send a code.');
  const s = await call(G('/oauth/access_token') + '?' + q({ client_id: APP_ID(), client_secret: SECRET(), redirect_uri: REDIRECT, code }));
  let tok = s.access_token, expiresAt = null;
  if (s.expires_in) {   /* a normal (short-lived) user token: make it long-lived. Business tokens come without expires_in and never expire. */
    expiresAt = Date.now() + s.expires_in * 1000;
    if (s.expires_in < 7 * 86400) { try { const l = await exchange(tok); tok = l.access_token; expiresAt = Date.now() + (l.expires_in || 5184000) * 1000; } catch (e) { console.error('[ig] long-lived', e.message); } }
  }
  const a = { token: tok, expiresAt, refreshedAt: Date.now(), connectedAt: Date.now(), scopes: SCOPES };
  await findAccount(a);
  await BS.putJSON(ACC, a);
  return a;
}
/** connect with an access token made in Business Settings → System users → Generate token
    (or any token for this app that can manage the Instagram account) */
async function connectToken(tok) {
  tok = String(tok || '').trim();
  if (!/^[A-Za-z0-9_\-|.]{40,1000}$/.test(tok)) throw err(400, 'ig-token', 'That doesn’t look like an access token. Copy the whole token from Meta and paste it again.');
  const a = { token: tok, expiresAt: null, refreshedAt: Date.now(), connectedAt: Date.now(), scopes: SCOPES, how: 'token' };
  await findAccount(a);
  await BS.putJSON(ACC, a);
  return a;
}
async function disconnect() { await BS.del([ACC]).catch(() => { }); }
/** business tokens never expire; a long-lived user token is renewed when less than 20 days are left */
async function refreshToken(force) {
  const a = await account(); if (!a || !a.token) return null;
  if (!a.expiresAt || (!force && a.expiresAt - Date.now() > 20 * 864e5)) return a;
  const r = await exchange(a.token);
  a.token = r.access_token; a.expiresAt = Date.now() + (r.expires_in || 5184000) * 1000; a.refreshedAt = Date.now();
  if (a.pageId) { try { const p = await get('/' + a.pageId, { fields: 'access_token' }, a); if (p.access_token) a.pageToken = p.access_token; } catch (e) { } }
  await BS.putJSON(ACC, a); return a;
}
function publicAccount(a) { return a ? { userId: a.userId, username: a.username, name: a.name, picture: a.picture, expiresAt: a.expiresAt || null, connectedAt: a.connectedAt, via: a.via || '', pageName: a.pageName || '' } : null; }

/* ---------- profile, posts, stats ---------- */
async function profile() {
  const a = await token();
  const me = await get('/' + a.userId, { fields: 'id,username,name,biography,website,profile_picture_url,followers_count,follows_count,media_count' }, a);
  if (me.profile_picture_url && me.profile_picture_url !== a.picture) { a.picture = me.profile_picture_url; a.username = me.username; await BS.putJSON(ACC, a).catch(() => { }); }
  let limit = null; try { const l = await get('/' + a.userId + '/content_publishing_limit', { fields: 'quota_usage,config' }, a); limit = l.data && l.data[0]; } catch (e) { }
  return { profile: me, limit };
}
async function insights(days) {
  const a = await token(), until = Math.floor(Date.now() / 1000), since = until - (days || 7) * 86400, out = {};
  for (const m of ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'profile_links_taps', 'follows_and_unfollows']) {
    try { const r = await get('/' + a.userId + '/insights', { metric: m, period: 'day', metric_type: 'total_value', since, until }, a); const d = r.data && r.data[0]; if (d) out[m] = d.total_value ? (d.total_value.value != null ? d.total_value.value : (d.total_value.breakdowns || [])) : null; } catch (e) { }
  }
  try { const r = await get('/' + a.userId + '/insights', { metric: 'follower_count', period: 'day', since, until }, a); out.follower_count = ((r.data && r.data[0] && r.data[0].values) || []).map(v => ({ at: v.end_time, n: v.value })); } catch (e) { }
  return out;
}
const MEDIA_F = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,comment_enabled,children{media_type,media_url,thumbnail_url}';
async function media(after) { const a = await token(); return get('/' + a.userId + '/media', { fields: MEDIA_F, limit: 24, after }, a); }
async function mediaOne(id) { return get('/' + id, { fields: MEDIA_F }); }
async function mediaInsights(id, type) {
  const metrics = type === 'STORY' ? 'reach,views,replies,navigation' : 'reach,views,likes,comments,shares,saved,total_interactions';
  try { const r = await get('/' + id + '/insights', { metric: metrics }); const o = {}; (r.data || []).forEach(d => { o[d.name] = d.values && d.values[0] ? d.values[0].value : (d.total_value && d.total_value.value); }); return o; } catch (e) { return { error: e.message }; }
}
async function setComments(id, on) { return post('/' + id, { comment_enabled: on ? 'true' : 'false' }); }

/* ---------- comments ---------- */
async function comments(id) { return get('/' + id + '/comments', { fields: 'id,text,username,timestamp,like_count,hidden,from{id,username},replies{id,text,username,timestamp,hidden,from{id,username}}', limit: 50 }); }
async function reply(commentId, text) { return post('/' + commentId + '/replies', { message: clean(text, 2200) }); }
async function hide(commentId, on) { return post('/' + commentId, { hide: on ? 'true' : 'false' }); }
async function delComment(commentId) { return del('/' + commentId); }

/* ---------- messages ----------
   Business connection: the Instagram account's own conversations/messages.
   Connected through a Facebook Page: the Page's Instagram inbox, with the Page token. */
/* messages go through the Facebook Page linked to the account (the Page's Instagram inbox); found once and kept */
async function msgAcc() {
  let a = await token();
  if (!a.pageId && (!globalThis.__igPageTry || Date.now() - globalThis.__igPageTry > 600e3)) {
    globalThis.__igPageTry = Date.now();
    try {
      const pages = ((await get('/me/accounts', { fields: 'id,name,access_token,instagram_business_account{id}', limit: 100 }, a)).data || []);
      const p = pages.find(x => x.instagram_business_account && String(x.instagram_business_account.id) === String(a.userId));
      if (p) { a = Object.assign({}, a, { pageId: String(p.id), pageName: p.name || '', pageToken: p.access_token || '' }); await BS.putJSON(ACC, a); }
    } catch (e) { console.log('[ig] page', e.message); }
  }
  return a.pageId && a.pageToken ? { box: a.pageId, a: Object.assign({}, a, { token: a.pageToken }) } : { box: a.userId, a };
}
const MSGHELP = u => 'Instagram messages aren’t reaching the app yet. Three things switch them on: (1) in the Instagram app on your phone: Settings → Messages and story replies → Message controls → Connected tools → turn on “Allow access to messages”; (2) in Meta Business Settings, the Facebook Page linked to @' + u + ' is assigned to the system user with full control; (3) the token was generated with instagram_manage_messages, pages_manage_metadata, pages_show_list and pages_messaging ticked, then pasted in ⋯ → Reconnect.';
/** a step-by-step check of everything Instagram needs before it shares messages (Messages → Check messages) */
async function msgCheck() {
  const out = [], a = await token();
  let scopes = [];
  try { let r0 = null; if (APP_ID() && SECRET()) { try { r0 = await call(G('/debug_token') + '?' + q({ input_token: a.token, access_token: APP_ID() + '|' + SECRET() })); } catch (e) { r0 = null; } } if (!r0) r0 = await call(G('/debug_token') + '?' + q({ input_token: a.token, access_token: a.token })); scopes = (r0.data && r0.data.scopes) || []; } catch (e) { scopes = []; }
  const need = ['instagram_basic', 'instagram_manage_messages', 'pages_show_list', 'pages_manage_metadata'];
  const miss = need.filter(x => !scopes.includes(x));
  out.push({ ok: !miss.length, t: 'The token has the message permissions', d: miss.length ? 'Missing: ' + miss.join(', ') + '. In the Meta app, add them (Use cases → Customize → Permissions → Add), then generate a new token with them ticked and paste it (⋯ → Paste a new token).' : 'instagram_manage_messages, pages_show_list and pages_manage_metadata are all there.' });
  let page = null;
  try { const pages = ((await get('/me/accounts', { fields: 'id,name,access_token,instagram_business_account{id}', limit: 100 }, a)).data || []); page = pages.find(x => x.instagram_business_account && String(x.instagram_business_account.id) === String(a.userId)) || null;
    out.push({ ok: !!page, t: 'The Facebook Page linked to @' + a.username + ' is shared with the app', d: page ? 'Found the Page “' + page.name + '”.' : (pages.length ? 'The token can see ' + pages.length + ' Page' + (pages.length > 1 ? 's' : '') + ', but none is linked to @' + a.username + '. Link the Instagram account to its Facebook Page (Page settings → Linked accounts → Instagram).' : 'The token can’t see any Facebook Page. In Business Settings → Users → System users → your system user → Assign assets, add the Page linked to @' + a.username + ' with full control, then generate a new token.') });
  } catch (e) { out.push({ ok: false, t: 'The Facebook Page linked to @' + a.username + ' is shared with the app', d: 'Meta said: ' + e.message }); }
  const box = page && page.access_token ? page.id : a.userId, acc = page && page.access_token ? Object.assign({}, a, { token: page.access_token }) : a;
  try { const r = await get('/' + box + '/conversations', { platform: 'instagram', fields: 'id,updated_time', limit: 5 }, acc); const n = (r.data || []).length;
    out.push({ ok: true, t: 'Instagram shares the inbox', d: n ? n + ' recent conversation' + (n > 1 ? 's' : '') + ' found.' : 'The inbox is shared but empty. Send @' + a.username + ' a new message (from another account) and check again.' });
  } catch (e) {
    const off = /disabled access|connected tools|allow access/i.test(e.message);
    out.push({ ok: false, t: 'Instagram shares the inbox', d: off ? 'Instagram says the account owner hasn’t allowed access to messages. On a phone signed in as @' + a.username + ': Instagram → Settings → Messages and story replies → Message controls → Connected tools → turn on “Allow access to messages”. If it’s already on, turn it off and on again.' : 'Meta said: ' + e.message });
  }
  if (page && page.access_token && (!a.pageId || !a.pageToken)) { a.pageId = String(page.id); a.pageName = page.name || ''; a.pageToken = page.access_token; await BS.putJSON(ACC, a); }
  return { steps: out, ok: out.every(x => x.ok) };
}
async function conversations(after) {
  const { box, a } = await msgAcc();
  try { return await get('/' + box + '/conversations', { platform: 'instagram', fields: 'id,updated_time,participants,messages.limit(1){id,message,from,created_time,attachments}', limit: 25, after }, a); }
  catch (e) { if (e.rate || e.expired) throw e; console.log('[ig] messages', e.message); throw err(409, 'ig-msg', MSGHELP(a.username || 'the account')); }
}
async function thread(id) {
  const { a } = await msgAcc();
  const r = await get('/' + id, { fields: 'id,participants,messages.limit(40){id,message,from,to,created_time,attachments,story,shares,reactions}' }, a);
  return Object.assign(r, { me: a.userId, username: a.username });
}
async function sendMessage(to, text, imagePath) {
  const { box, a } = await msgAcc();
  if (imagePath) await postJSON('/' + box + '/messages', { recipient: { id: String(to) }, message: { attachment: { type: 'image', payload: { url: fileUrl(imagePath, 2) } } } }, a);
  if (text) return postJSON('/' + box + '/messages', { recipient: { id: String(to) }, message: { text: clean(text, 1000) } }, a);
  return { ok: true };
}

/* ---------- engagement: likes, comments, deleting posts ---------- */
/** like / unlike a post, reel or comment (Likes API; needs instagram_manage_engagement) */
async function like(kind, id, on) {
  const a = await token(), p = '/' + a.userId + '/likes', params = kind === 'comment' ? { comment_id: id } : { media_id: id };
  try { return on ? await post(p, params, a) : await call(G(p) + '?' + q(Object.assign({}, params, { access_token: a.token })), { method: 'DELETE' }); }
  catch (e) { if (/permission|\(#(10|200)\)/i.test(e.message)) e.message = 'Liking needs the instagram_manage_engagement permission. Generate a new token with it ticked, then connect again.'; throw e; }
}
async function addComment(mediaId, text) { return post('/' + mediaId + '/comments', { message: clean(text, 2200) }); }
async function deleteMedia(id) { return del('/' + id); }

/* ---------- other accounts (business discovery), your feed of them, posts you're tagged in ---------- */
const DM_F = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
const FOLLOW = 'hq/ig/follow.json';
function uname(u) { u = String(u || '').replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0].trim().toLowerCase(); if (!/^[a-z0-9._]{1,30}$/.test(u)) throw err(400, 'user', 'Type an Instagram username, like ciel.africa.'); return u; }
const slim = x => ({ id: x.id, caption: String(x.caption || '').slice(0, 600), media_type: x.media_type, media_product_type: x.media_product_type, media_url: x.media_url, thumbnail_url: x.thumbnail_url, permalink: x.permalink, timestamp: x.timestamp, like_count: x.like_count, comments_count: x.comments_count, owner: x.owner, children: x.children && x.children.data ? { data: x.children.data.slice(0, 10).map(k => ({ media_type: k.media_type, media_url: k.media_url, thumbnail_url: k.thumbnail_url })) } : undefined });
const UDOC = u => 'hq/ig/u/' + u + '.json';
const USLIM = r => ({ profile: r.profile, items: r.items.slice(0, 12).map(slim), after: r.after });
/** another account's profile and latest posts. Kept for 2 hours (one Instagram call per account per 2 hours at most);
    when Instagram asks for a break, the saved copy is shown however old it is. */
async function discover(username, after, limit, opt) {
  const u = uname(username), fresh = (opt && opt.fresh) || 2 * 3600e3;
  if (!after && BS.on()) {
    const c = await BS.getJSON(UDOC(u)).catch(() => null);
    if (c && c.v && (Date.now() - c.at < fresh || await cooling())) return c.v;
    if (await cooling()) throw Object.assign(err(429, 'ig-rate', 'Instagram needs a short break. @' + u + ' will show in a few minutes.'), { rate: true });
    const v = await discoverLive(u, null, Math.max(limit || 0, 12));
    await BS.putJSON(UDOC(u), { at: Date.now(), v: USLIM(v) }).catch(() => { });
    return v;
  }
  if (await cooling()) throw Object.assign(err(429, 'ig-rate', 'Instagram needs a short break. Try loading more in a few minutes.'), { rate: true });
  return discoverLive(u, after, limit);
}
async function discoverLive(username, after, limit) {
  const a = await token(), u = uname(username);
  const f = kids => 'business_discovery.username(' + u + '){id,username,name,biography,website,profile_picture_url,followers_count,follows_count,media_count,media' + (after ? '.after(' + after + ')' : '') + '.limit(' + (limit || 24) + '){' + DM_F + (kids ? ',children{media_type,media_url,thumbnail_url}' : '') + '}}';
  let r;
  try { r = await get('/' + a.userId, { fields: f(true) }, a); }
  catch (e) {
    if (e.expired || e.rate) throw e;
    if (/children/i.test(e.message)) r = await get('/' + a.userId, { fields: f(false) }, a);
    else { if (/cannot find|does not exist|not found|invalid user/i.test(e.message) || (e.ig && e.ig.code === 110)) e.message = '@' + u + ' wasn’t found. Only business and creator accounts can be viewed here (Instagram doesn’t share personal accounts with apps).'; throw e; }
  }
  const d = r.business_discovery || {}, m = d.media || {};
  return { profile: Object.assign({}, d, { media: undefined }), items: (m.data || []).map(x => Object.assign(x, { owner: { username: d.username, picture: d.profile_picture_url } })), after: m.paging && m.paging.cursors && m.paging.next ? m.paging.cursors.after : null };
}
/* the accounts in the feed: some to start with (design, tech, business, Kenyan creators and some fun), then two new
   ones join by themselves every few hours, never one someone took out */
const MAXF = 80;
const SEED = ['dribbble', 'behance', 'adobe', 'figma', 'canva', 'apple', 'google', 'spotify', 'netflix', 'mkbhd', 'techcrunch', 'ycombinator', 'theverge', 'wired',
  'nasa', 'natgeo', 'magicalkenya', 'safaricomplc', 'crazy_kennar', 'eddiebutita', 'abelmutua', 'mammito_eunice', 'zachking', 'khaby00', 'dudeperfect',
  'dogsofinstagram', 'catsofinstagram', 'goodnews_movement', 'tasty', '9gag'];
const POOL = ['awwwards', 'webflow', 'framer', 'notionhq', 'openai', 'microsoft', 'samsung', 'nike', 'adidas', 'redbull', 'gopro', 'disney', 'pixar', 'marvel',
  'houseofhighlights', 'espn', 'premierleague', 'nba', 'sautisol', 'nyashinski', 'gordongram', 'buzzfeedtasty', 'therock', 'kevinhart4real', 'trevornoah', 'nbcsnl',
  'unsplash', 'pentagram', 'ted', 'forbes', 'fastcompany', 'bloombergbusiness', 'nikonusa', 'canonusa', 'sony', 'lego', 'ikea', 'airbnb', 'tesla', 'polestar'];
async function following() {
  const f = (BS.on() && await BS.getJSON(FOLLOW).catch(() => null)) || { list: [] };
  if ((f.seeded || 0) < 1 && BS.on()) {
    const have = new Set(f.list.map(x => x.username));
    f.list = f.list.concat(SEED.filter(u => !have.has(u)).map(u => ({ username: u, name: '', picture: '', at: Date.now(), seed: true }))).slice(0, MAXF);
    f.seeded = 1; await BS.putJSON(FOLLOW, f).catch(() => { });
  }
  return f;
}
function addFromPool(f) {
  if (f.list.length >= MAXF || (f.poolAt && Date.now() - f.poolAt < 3 * 3600e3)) return false;
  const have = new Set(f.list.map(x => x.username).concat(f.removed || [], f.poolTried || []));
  const next = POOL.filter(u => !have.has(u)).slice(0, 2);
  f.poolAt = Date.now(); f.poolTried = (f.poolTried || []).concat(next).slice(-200);
  next.forEach(u => f.list.push({ username: u, name: '', picture: '', at: Date.now(), seed: true, added: Date.now() }));
  return next.length > 0;
}
const FEEDDOC = 'hq/ig/feed.json';
let FEED = null;
async function setFollow(username, on, info) {
  const u = uname(username), f = await following();
  f.list = f.list.filter(x => x.username !== u);
  if (on) f.list.unshift({ username: u, name: clean(info && info.name, 80), picture: String((info && info.picture) || '').slice(0, 1000), at: Date.now(), added: Date.now() });
  if (!on) f.removed = [u].concat((f.removed || []).filter(x => x !== u)).slice(0, 200);
  f.list = f.list.slice(0, MAXF); await BS.putJSON(FOLLOW, f);
  /* update the saved feed straight away: add (or take out) just this account's posts */
  try {
    const d = await BS.getJSON(FEEDDOC).catch(() => null);
    if (d && d.v) {
      let items = d.v.items.filter(x => !(x.owner && x.owner.username === u));
      if (on) { const r = await discover(u, null, 12); items = items.concat(r.items.map(m => slim(Object.assign({}, m, { owner: { username: u, picture: r.profile.profile_picture_url || '' } })))).sort((x, y) => new Date(y.timestamp) - new Date(x.timestamp)); }
      d.v = Object.assign({}, d.v, { items: items.slice(0, 300), following: f.list.map(x => ({ username: x.username, name: x.name, picture: x.picture, added: x.added || 0 })) });
      FEED = d; await BS.putJSON(FEEDDOC, d);
    }
  } catch (e) { FEED = null; }
  return f;
}
/** several accounts at once: added straight away, their posts arrive with the next refreshes */
async function followMany(names) {
  const f = await following(), have = new Set(f.list.map(x => x.username)), added = [];
  for (const n of (Array.isArray(names) ? names : String(names || '').split(/[\s,]+/))) {
    let u = ''; try { u = uname(String(n)); } catch (e) { continue; }
    if (!u || have.has(u)) continue; have.add(u); added.push(u);
    f.list.unshift({ username: u, name: '', picture: '', at: Date.now(), added: Date.now() });
  }
  f.removed = (f.removed || []).filter(x => !added.includes(x));
  f.list = f.list.slice(0, MAXF); await BS.putJSON(FOLLOW, f);
  return { list: f.list, added: added.length };
}
/** our own stories (Instagram only shares our own, for 24 hours) */
async function myStories(a) { try { return ((await get('/' + a.userId + '/stories', { fields: 'id,media_type,media_url,thumbnail_url,timestamp,permalink' }, a)).data || []).slice(0, 30); } catch (e) { return []; } }
/* the feed is put together from each account's saved copy. Each run refreshes only the few oldest accounts,
   so the whole list is renewed every couple of hours without ever coming near Instagram's hourly allowance. */
async function buildFeed(maxCalls) {
  const a = await token(), f = await following(); addFromPool(f); const list = f.list.slice(0, MAXF);
  const saved = await Promise.all(list.map(x => BS.getJSON(UDOC(x.username)).catch(() => null)));
  const prev = await BS.getJSON(FEEDDOC).catch(() => null), had = {};
  ((prev && prev.v && prev.v.items) || []).forEach(m => { const k = m.owner && !m.owner.me && m.owner.username; if (k) (had[k] = had[k] || []).push(m); });
  list.forEach((x, i) => { if (!saved[i] && had[x.username]) saved[i] = { at: 1, v: { profile: null, items: had[x.username] } }; });
  const busy = await cooling();
  const order = list.map((x, i) => ({ x, i, at: (saved[i] && saved[i].at) || 0 })).filter(o => Date.now() - o.at > 2 * 3600e3).sort((p, q2) => p.at - q2.at).slice(0, busy ? 0 : (maxCalls == null ? 6 : maxCalls));
  const gone = [];
  for (const o of order) {   /* one at a time, so a rate warning stops the rest */
    if (await cooling()) break;
    try { const v = await discoverLive(o.x.username, null, 12); saved[o.i] = { at: Date.now(), v: USLIM(v) }; await BS.putJSON(UDOC(o.x.username), saved[o.i]).catch(() => { }); }
    catch (e) { if (e.rate) break; if (o.x.seed && /wasn’t found|business and creator/i.test(e.message)) gone.push(o.x.username); else if (saved[o.i]) { saved[o.i].at = Date.now() - 1.5 * 3600e3; await BS.putJSON(UDOC(o.x.username), saved[o.i]).catch(() => { }); } }
  }
  list.forEach((x, i) => { const v = saved[i] && saved[i].v; if (v && v.profile) { x.picture = v.profile.profile_picture_url || x.picture; x.name = v.profile.name || x.name; } });
  if (gone.length) { const g = new Set(gone); f.list = f.list.filter(x => !g.has(x.username)); }
  await BS.putJSON(FOLLOW, f).catch(() => { });
  let mine = [];
  try { mine = (await get('/' + a.userId + '/media', { fields: DM_F + ',children{media_type,media_url,thumbnail_url}', limit: 6 }, a)).data || []; } catch (e) { mine = prev && prev.v ? prev.v.items.filter(x => x.owner && x.owner.me) : []; }
  mine.forEach(x => { x.owner = { username: a.username, picture: a.picture, me: true }; });
  const others = [].concat(...list.map((x, i) => ((saved[i] && saved[i].v && saved[i].v.items) || []).map(m => Object.assign(m, { owner: { username: x.username, picture: x.picture } }))));
  const items = mine.map(slim).concat(others).filter(x => x.media_url || x.thumbnail_url).sort((x, y) => new Date(y.timestamp) - new Date(x.timestamp)).slice(0, 300);
  const stories = await myStories(a);
  const v = { items, stories, me: { username: a.username, picture: a.picture }, following: f.list.map(x => ({ username: x.username, name: x.name, picture: x.picture, added: x.added || 0 })) };
  FEED = { at: Date.now(), v };
  await BS.putJSON(FEEDDOC, FEED).catch(() => { });
  return v;
}
/** the home feed: from the saved copy (the scheduler keeps it fresh); a pull-to-refresh renews two more accounts (at most once every 3 minutes) */
async function feed(force, pull) {
  if (pull && !(await cooling())) {
    const last = await BS.getJSON('hq/ig/pullat.json').catch(() => null);
    if (!last || Date.now() - last.at > 180e3) { await BS.putJSON('hq/ig/pullat.json', { at: Date.now() }).catch(() => { }); return buildFeed(2); }
  }
  if (!force && FEED && Date.now() - FEED.at < 120e3) return FEED.v;
  const d = await BS.getJSON(FEEDDOC).catch(() => null);
  if (d && d.v && !force) { FEED = d; return d.v; }
  return buildFeed(force ? 6 : 4);
}
/** the scheduler (every 15 minutes) refreshes a few accounts each time */
async function warmFeed() { if (!configured() || !BS.on()) return false; await buildFeed(5); return true; }
async function tags(after) { const a = await token(); return get('/' + a.userId + '/tags', { fields: DM_F + ',username,children{media_type,media_url,thumbnail_url}', limit: 24, after }, a); }

/* ---------- activity: new messages, comments, likes, followers and tags → notifications ----------
   Checked every ~15 minutes by the scheduler and every few minutes while Ciel Admin is open.
   The first check only takes a snapshot; later checks compare against it. */
const WATCH = 'hq/ig/watch.json';
async function activity() { return (BS.on() && await BS.getJSON(WATCH).catch(() => null)) || { items: [] }; }
const thumbOf = m => m ? (m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url) || '' : '';
async function watch(force, cron) {
  if (!BS.on() || !configured()) return { ok: true, skipped: true };
  /* at most one check every 90 s per server instance (several admin tabs, the scheduler) */
  if (!force && globalThis.__igWatchAt && Date.now() - globalThis.__igWatchAt < 90e3 && globalThis.__igWatchItems) return { ok: true, fresh: true, items: globalThis.__igWatchItems };
  if (!force && !cron) {   /* the scheduler's runs are already spaced; only open admin tabs share this throttle */
    const last = await BS.getJSON('hq/ig/watchat.json').catch(() => null);
    if ((last && Date.now() - last.at < 180e3) || await cooling()) { const w0 = await activity(); globalThis.__igWatchItems = w0.items || []; globalThis.__igWatchAt = Date.now(); return { ok: true, fresh: true, items: w0.items || [] }; }
    await BS.putJSON('hq/ig/watchat.json', { at: Date.now() }).catch(() => { });
  }
  globalThis.__igWatchAt = Date.now();
  const a = await account(); if (!a || !a.token || !a.userId) return { ok: true, idle: true };
  const w = await activity();
  const first = !w.at, since = w.at || Date.now(), news = [], before = JSON.stringify(w), me = String(a.userId), mine = x => x && (String(x.id) === me || (x.username && x.username === a.username));
  try {
    const p = await get('/' + me, { fields: 'followers_count,media_count' }, a);
    if (!first && p.followers_count > (w.followers || 0)) news.push({ k: 'follow', n: p.followers_count - (w.followers || 0) });
    w.followers = p.followers_count;
  } catch (e) { if (e.expired) return { ok: false, expired: true }; }
  try {
    const md = await get('/' + me + '/media', { fields: 'id,like_count,comments_count,media_type,media_url,thumbnail_url,permalink', limit: 12 }, a), old = w.media || {}, now = {};
    for (const m of md.data || []) {
      const o = old[m.id], th = thumbOf(m);
      if (o && !first) {
        if ((m.like_count || 0) > o[0]) news.push({ k: 'like', n: m.like_count - o[0], media: m.id, thumb: th });
        if ((m.comments_count || 0) > o[1]) {
          try {
            const c = await get('/' + m.id + '/comments', { fields: 'id,text,username,timestamp,from{id,username}', limit: 25 }, a);
            (c.data || []).filter(x => new Date(x.timestamp).getTime() > since - 90e3 && !mine(x.from || { username: x.username }) && !(w.hooked || []).includes('c:' + x.id)).slice(0, 5)
              .forEach(x => news.push({ k: 'comment', user: x.username || (x.from && x.from.username) || '', text: clean(x.text, 200), media: m.id, thumb: th, id: x.id }));
          } catch (e) { }
        }
      }
      now[m.id] = [m.like_count || 0, m.comments_count || 0];
    }
    w.media = now;
  } catch (e) { }
  try {
    const { box, a: ma } = await msgAcc();
    const cv = await get('/' + box + '/conversations', { platform: 'instagram', fields: 'id,updated_time,messages.limit(1){id,message,from,created_time,attachments}', limit: 20 }, ma), old = w.convos || {}, now = {};
    for (const c of cv.data || []) {
      const last = c.messages && c.messages.data && c.messages.data[0];
      if (!first && last && old[c.id] !== last.id && !mine(last.from) && new Date(last.created_time).getTime() > since - 5 * 6e4 && !(w.hooked || []).includes('m:' + last.id)) news.push({ k: 'message', user: (last.from && last.from.username) || '', text: clean(last.message, 200) || 'Sent an attachment', convo: c.id });
      now[c.id] = last ? last.id : c.updated_time;
    }
    w.convos = now;
  } catch (e) { }
  try {
    const tg = await get('/' + me + '/tags', { fields: 'id,username,media_type,media_url,thumbnail_url,permalink', limit: 10 }, a), seen = w.tags || [];
    for (const t of tg.data || []) if (!first && !seen.includes(t.id)) news.push({ k: 'tag', user: t.username || '', media: t.id, thumb: thumbOf(t), link: t.permalink || '' });
    w.tags = (tg.data || []).map(t => t.id).concat(seen.filter(id => !(tg.data || []).some(t => t.id === id))).slice(0, 60);
  } catch (e) { }
  /* saved only when something changed (storage writes are limited), so w.at = the last change */
  const at = Date.now();
  w.items = news.map((x, i) => Object.assign({ id: at.toString(36) + i, at }, x)).concat(w.items || []).slice(0, 100);
  const changed = JSON.stringify(Object.assign({}, w, { at: undefined })) !== JSON.stringify(Object.assign(JSON.parse(before), { at: undefined }));
  if (changed || first) { w.at = at; await BS.putJSON(WATCH, w).catch(e => console.error('[ig] watch save', e.message)); }
  globalThis.__igWatchItems = w.items;
  if (news.length) await tellNews(news, a);
  return { ok: true, at: w.at, items: w.items, new: news.length };
}
function newsText(x) {
  const u = x.user ? '@' + x.user : 'Someone';
  return ({
    message: [u + ' sent you a message', x.text, '/admin#instagram/messages'],
    comment: [u + ' commented', x.text, '/admin#instagram/activity'],
    like: [x.n + ' new like' + (x.n > 1 ? 's' : '') + ' on your post', '', '/admin#instagram/activity'],
    follow: [x.n + ' new follower' + (x.n > 1 ? 's' : ''), '', '/admin#instagram/activity'],
    tag: [u + ' tagged you in a post', '', '/admin#instagram/activity']
  })[x.k];
}
async function tellNews(news, a) {
  const N = require('./notify');
  const list = news.length <= 8 ? news : null;
  if (list) { for (const x of list) { const t = newsText(x); await N.event({ kind: 'instagram', title: 'Instagram · ' + t[0], body: t[1], url: t[2], tag: 'ig-' + x.k + '-' + (x.id || x.convo || x.media || '') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }); } return; }
  const c = k => news.filter(x => x.k === k).reduce((s, x) => s + (x.n || 1), 0), parts = [];
  if (c('message')) parts.push(c('message') + ' message' + (c('message') > 1 ? 's' : ''));
  if (c('comment')) parts.push(c('comment') + ' comment' + (c('comment') > 1 ? 's' : ''));
  if (c('like')) parts.push(c('like') + ' like' + (c('like') > 1 ? 's' : ''));
  if (c('follow')) parts.push(c('follow') + ' follower' + (c('follow') > 1 ? 's' : ''));
  if (c('tag')) parts.push(c('tag') + ' tag' + (c('tag') > 1 ? 's' : ''));
  await N.event({ kind: 'instagram', title: 'Instagram · ' + parts.join(', '), body: '@' + a.username, url: news.some(x => x.k === 'message') ? '/admin#instagram/messages' : '/admin#instagram/activity', tag: 'ig-sum-' + Date.now().toString(36) });
}

/* ---------- webhooks: Instagram calls /api/hq?route=ig-hook the moment a message, comment or mention arrives ----------
   Set up once in the Meta app (Webhooks → Instagram: callback URL and verify token from Ciel Admin, fields
   comments, messages, mentions). Each call is checked against the App secret (X-Hub-Signature-256). */
const hookToken = () => (sec.sign('ig-webhook-verify') || '').slice(0, 32);
const hookUrl = () => SITE + '/api/hq?route=ig-hook';
/* the exact bytes Meta sent (its signature covers them). req.body is never touched first: on Vercel that would
   parse the body; if the stream turns out to be empty, Meta's own way of writing JSON is rebuilt as a fallback. */
async function readRaw(req, max) {
  const parts = []; let n = 0;
  await Promise.race([new Promise((ok, no) => { req.on('data', c => { n += c.length; if (n > max) { no(err(413, 'size', 'Too large.')); req.destroy(); } else parts.push(c); }); req.on('end', ok); req.on('error', no); }), new Promise(ok => setTimeout(ok, 4000))]);
  return Buffer.concat(parts);
}
const metaJSON = o => JSON.stringify(o).replace(/\//g, '\\/').replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
async function hook(req, res, q) {
  const end = (code, t) => { res.statusCode = code; res.setHeader('Content-Type', 'text/plain'); res.setHeader('Cache-Control', 'no-store'); res.end(t || ''); };
  if (req.method === 'GET') return q['hub.mode'] === 'subscribe' && hookToken() && sec.safeEq(q['hub.verify_token'], hookToken()) ? end(200, String(q['hub.challenge'] || '').slice(0, 200)) : end(403, 'Forbidden');
  const sig = String(req.headers['x-hub-signature-256'] || ''), good = b => !!SECRET() && sec.safeEq(sig, 'sha256=' + crypto.createHmac('sha256', SECRET()).update(b).digest('hex'));
  let raw = await readRaw(req, 1024 * 1024);
  if (!good(raw)) { let alt = null; try { if (!raw.length && req.body && typeof req.body === 'object') alt = Buffer.from(metaJSON(req.body)); else if (!raw.length && typeof req.body === 'string') alt = Buffer.from(req.body); } catch (e) { } if (!alt || !good(alt)) return end(403, 'Bad signature'); raw = alt; }
  let j = {}; try { j = JSON.parse(raw.toString('utf8')); } catch (e) { return end(200, 'ok'); }
  try {
    const a = await account(); if (!a || !a.token) return end(200, 'ok');
    const news = [], keys = [], me = String(a.userId);
    for (const e of j.entry || []) {
      for (const m of e.messaging || []) {
        if (!m.message || m.message.is_echo || String(m.sender && m.sender.id) === me) continue;
        let user = ''; try { const { a: ma } = await msgAcc(); user = (await get('/' + m.sender.id, { fields: 'username' }, ma)).username || ''; } catch (er) { }
        news.push({ k: 'message', user, text: clean(m.message.text, 200) || 'Sent an attachment', id: m.message.mid }); keys.push('m:' + m.message.mid);
      }
      for (const c of e.changes || []) {
        const v = c.value || {};
        if ((c.field === 'comments' || c.field === 'live_comments') && !(v.from && (String(v.from.id) === me || v.from.username === a.username))) { news.push({ k: 'comment', user: (v.from && v.from.username) || '', text: clean(v.text, 200), media: v.media && v.media.id, id: v.id }); keys.push('c:' + v.id); }
        if (c.field === 'mentions') news.push({ k: 'tag', user: '', media: v.media_id || '', id: v.comment_id || v.media_id });
      }
    }
    if (news.length) {
      const w = await activity(), at = Date.now();
      w.items = news.map((x, i) => Object.assign({}, x, { id: 'h' + at.toString(36) + i, ref: x.id, at, hook: true })).concat(w.items || []).slice(0, 100);
      w.hooked = keys.concat(w.hooked || []).slice(0, 200);
      await BS.putJSON(WATCH, w).catch(() => { }); globalThis.__igWatchItems = w.items;
      await tellNews(news, a);
    }
  } catch (e) { console.error('[ig] hook', e.message); }
  return end(200, 'ok');
}
/** turns webhooks on for the Facebook Page linked to the account (Instagram sends its events through it) */
async function hookSetup() {
  const out = { url: hookUrl(), token: hookToken(), fields: ['comments', 'messages', 'mentions'], page: null };
  try {
    const { a } = await msgAcc();
    if (a.pageId && a.pageToken) { await call(G('/' + a.pageId + '/subscribed_apps'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q({ subscribed_fields: 'feed,messages', access_token: a.pageToken }) }); out.page = { ok: true, name: a.pageName || '' }; }
    else out.page = { ok: false, msg: 'No Facebook Page is linked yet (Messages → Check messages shows what is missing).' };
  } catch (e) { out.page = { ok: false, msg: e.message }; }
  return out;
}

/* ---------- saved hashtag sets (shared between everyone using Ciel Admin) ---------- */
const TAGSETS = 'hq/ig/tagsets.json';
async function tagSets() { return (BS.on() && await BS.getJSON(TAGSETS).catch(() => null)) || { sets: [] }; }
async function saveTagSets(sets) {
  const out = { sets: (Array.isArray(sets) ? sets : []).slice(0, 40).map(x => ({ name: clean(x.name, 40).trim(), tags: (String(x.tags || '').match(/#?[\p{L}\p{N}_]+/gu) || []).slice(0, 30).map(t => '#' + t.replace(/^#/, '')).join(' ') })).filter(x => x.name && x.tags) };
  await BS.putJSON(TAGSETS, out); return out;
}
/** a location for a post: Instagram takes the ID of a Facebook Page that has an address (a place) */
async function place(input) {
  const v = String(input || '').trim(), m = v.match(/facebook\.com\/(?:pages\/[^/]+\/)?(?:profile\.php\?id=)?([\w.\-]+)/i), key = /^\d{5,25}$/.test(v) ? v : m ? m[1] : '';
  if (!key) throw err(400, 'place', 'Paste the place’s Facebook Page link (facebook.com/…) or its Page ID.');
  const r = await get('/' + encodeURIComponent(key), { fields: 'id,name,location' });
  if (!r.location) throw err(400, 'place', '“' + (r.name || key) + '” has no address on Facebook, so Instagram can’t use it as a location. Try the Page of the place itself.');
  return { id: String(r.id), name: r.name || '', city: [r.location.city, r.location.country].filter(Boolean).join(', ') };
}

/* ---------- posts (drafts, scheduled, published) ---------- */
const TYPES = ['photo', 'carousel', 'reel', 'story'];
/* ---------- designs: ready-made posts, stories, reel covers and highlight covers waiting to be posted ---------- */
const DESIGNS = 'hq/ig/designs.json', DKINDS = ['post', 'carousel', 'story', 'reel', 'highlight'];
const okDesignId = id => /^(d[a-f0-9]{12}|b-[a-z0-9-]{2,40})(#story)?$/.test(String(id || ''));   /* <id>#story: a reel shared as a story */
const BUILTIN_DOC = (() => { try { return require('../../data/ig-designs.json'); } catch (e) { return { v: 0, items: [] }; } })();
const BUILTIN = BUILTIN_DOC.items || [], BUILTIN_V = BUILTIN_DOC.v || 1;
/* ready-made designs taken out of the set: dropped from the planner unless already posted */
const RETIRED = new Set(BUILTIN_DOC.retired || []);
/* designs this file pauses, by the version that paused them (applied once, so resuming one in the planner sticks) */
const PAUSES = BUILTIN_DOC.pause || {};
const firstLine = c => String(c || '').split('\n')[0].trim().toLowerCase().replace(/\s+/g, ' ');
/** captions already on the profile (so a ready-made design that was posted by hand joins as Posted) */
async function postedLines() {
  try { const a = await token(); const r = await get('/' + a.userId + '/media', { fields: 'caption', limit: 60 }, a); return new Set((r.data || []).map(x => firstLine(x.caption)).filter(Boolean)); } catch (e) { return new Set(); }
}
/* the planner list is never thrown away: a read that fails is retried and then reported (nothing is written over it),
   every save also keeps a backup copy, a missing list comes back from that backup, and ready-made designs are only
   ever added or refreshed, never removed (posted or not) */
const DESIGNS_BAK = 'hq/ig/designs.bak.json';
async function readDesigns() {
  if (!BS.on()) return { items: [] };
  let d, e1;
  for (let i = 0; i < 3; i++) { try { d = await BS.getJSON(DESIGNS); e1 = null; break; } catch (e) { e1 = e; await new Promise(r => setTimeout(r, 400 * (i + 1))); } }
  if (e1) { console.error('[ig] designs read', e1.message); throw err(503, 'designs_read', 'The planner couldn’t load just now. Nothing was lost: try again in a moment.'); }
  if (d && Array.isArray(d.items)) return d;
  const b = await BS.getJSON(DESIGNS_BAK).catch(() => null);
  if (b && Array.isArray(b.items) && b.items.length) { console.error('[ig] designs list missing, restored from the backup'); return b; }
  return { items: [] };
}
async function saveDesigns(d) {
  await BS.putJSON(DESIGNS, d);
  await BS.putJSON(DESIGNS_BAK, d).catch(e => console.error('[ig] designs backup', e.message));
}
async function designs() {
  const d = await readDesigns();
  const seen = new Set(d.seeded || []), add = BUILTIN.filter(b => !seen.has(b.id)), upgrade = (d.builtinV || 1) < BUILTIN_V;
  if ((add.length || upgrade) && BS.on()) {
    const done = await postedLines(), now = new Date().toISOString(), want = new Map(BUILTIN.map(b => [b.id, b]));
    if (upgrade) {
      /* a newer ready-made set: new order, pictures, notes and captions; anything edited here, paused or posted stays as it is */
      d.items.forEach(z => { const b = z.builtin && want.get(z.id); if (!b) return;
        ['seq', 'src', 'thumb', 'video', 'kind', 'note', 'sticker', 'dur', 'on', 'onTime'].forEach(k => { if (z.imgEdited && (k === 'src' || k === 'thumb')) return; if (z.vidEdited && (k === 'video' || k === 'dur')) return; if (b[k] === undefined) delete z[k]; else z[k] = b[k]; });
        if (!z.captionEdited) z.caption = b.caption; if (!z.titleEdited) z.title = b.title; if (!z.feedEdited && b.shareToFeed !== undefined) z.shareToFeed = b.shareToFeed; });
      d.items = d.items.filter(z => !(z.builtin && RETIRED.has(z.id) && z.status !== 'posted'));
      const from = d.builtinV || 1, stop = new Set(); Object.keys(PAUSES).forEach(v => { if (+v > from && +v <= BUILTIN_V) (PAUSES[v] || []).forEach(id => stop.add(id)); });
      d.items.forEach(z => { if (stop.has(z.id) && z.status !== 'posted') { z.paused = true; z.updated = now; } });
      d.builtinV = BUILTIN_V;
    }
    const have = new Set(d.items.map(z => z.id));
    add.forEach(b => { if (!have.has(b.id)) d.items.push(Object.assign({}, b, { builtin: true, status: b.caption && done.has(firstLine(b.caption)) ? 'posted' : 'ready', created: now })); seen.add(b.id); });
    d.seeded = [...seen]; if (!d.builtinV) d.builtinV = BUILTIN_V;
    await saveDesigns(d).catch(e => console.error('[ig] seed', e.message));
  }
  return d;
}
/* a combined carousel can hold ready-made pictures (site URLs) and uploads (stored paths) side by side: an upload
   sits in src as 'path:' + its stored path */
const srcUrl = u => /^path:/.test(u || '') ? fileUrl(u.slice(5), 14) : u;
function designOut(p) {
  const imgs = p.src && p.src.length ? p.src.map(srcUrl) : (p.paths || []).map(x => fileUrl(x, 14));
  /* what Download / Save hands over: the Instagram-ready copy (exactly 1080 px wide, sharpened, 4:4:4, quality 95), so the
     Instagram app doesn't shrink and re-squash a big picture itself */
  /* Download / Save hands over the full-quality original (the Instagram-ready 1080 px copies are only what auto-posting sends) */
  const dl = imgs.slice();
  /* grid tiles: the small thumbnail when there is one, never a full-size original */
  const raw = p.src && p.src.length ? p.src : [];
  const thumbs = imgs.map((u, i) => tOf(raw[i]) || (p.thumb && p.thumb[i] && !/^path:/.test(p.thumb[i]) && p.thumb[i] !== raw[i] ? p.thumb[i] : '') || u);
  return Object.assign({}, p, { images: imgs, dl, thumbs, videoUrl: p.video || (p.videoPath ? fileUrl(p.videoPath, 14) : '') });
}
/** the Instagram post a design becomes */
function designPost(z) {
  const img = i => (z.src && z.src[i]) ? (/^path:/.test(z.src[i]) ? { path: z.src[i].slice(5) } : { src: z.src[i] }) : (z.paths && z.paths[i]) ? { path: z.paths[i] } : null;
  const n = Math.max((z.src || []).length, (z.paths || []).length);
  if (z.kind === 'reel') { const v = z.video ? { src: z.video } : z.videoPath ? { path: z.videoPath } : null; if (!v) return null; return { type: 'reel', media: [Object.assign({ kind: 'video' }, v)], cover: img(0) || undefined, caption: z.caption || '', shareToFeed: z.shareToFeed !== false, audioName: z.audioName || '' }; }
  if (z.kind === 'story') {
    /* a video story: the video goes up, its first picture is only the planner's cover */
    const v = z.video ? { src: z.video } : z.videoPath ? { path: z.videoPath } : null;
    if (v) return { type: 'story', media: [Object.assign({ kind: 'video' }, v)], caption: '' };
    const m = img(0); return m && n === 1 ? { type: 'story', media: [Object.assign({ kind: 'image' }, m)], caption: '' } : null;
  }
  if (z.kind === 'post' || z.kind === 'carousel') { const ms = []; for (let i = 0; i < Math.min(n, 10); i++) { const m = img(i); if (m) ms.push(Object.assign({ kind: 'image' }, m)); } return ms.length ? { type: ms.length > 1 ? 'carousel' : 'photo', media: ms, caption: z.caption || '' } : null; }
  return null;
}
async function designOrder(ids) {
  const d = await designs(), at = {}; (Array.isArray(ids) ? ids : []).slice(0, 500).forEach((id, i) => { at[String(id)] = i + 1; });
  d.items.forEach(p => { if (at[p.id]) { p.seq = at[p.id]; p.updated = new Date().toISOString(); } });
  await saveDesigns(d); return d.items.length;
}
async function saveDesign(b) {
  const d = await designs(), old = b.id ? d.items.find(x => x.id === b.id) : null;
  const p = Object.assign({}, old || { id: 'd' + crypto.randomBytes(6).toString('hex'), created: new Date().toISOString() });
  if (b.kind !== undefined) p.kind = DKINDS.includes(b.kind) ? b.kind : 'post';
  if (b.caption !== undefined) { const c = clean(b.caption, 2200); if (p.builtin && c !== p.caption) p.captionEdited = true; p.caption = c; }
  if (b.title !== undefined) { const t = clean(b.title, 120); if (p.builtin && t !== p.title) p.titleEdited = true; p.title = t; }
  /* pictures and video: your own designs always; a ready-made design only when you replace them (b.replace), and from
     then on a new ready-made set never puts the original back */
  if (Array.isArray(b.paths) && (!p.builtin || b.replace)) {
    const ps = b.paths.map(String).filter(okMediaPath).slice(0, 10);
    if (!p.builtin || ps.length) { p.paths = ps; if (p.builtin) p.imgEdited = true; if (p.builtin || p.src) { delete p.src; delete p.thumb; } }
  }
  if (b.videoPath !== undefined && (!p.builtin || b.replace)) {
    const v = okMediaPath(b.videoPath) && /\.(mp4|mov)$/.test(b.videoPath) ? String(b.videoPath) : undefined;
    if (!p.builtin) p.videoPath = v; else if (v) { p.videoPath = v; delete p.video; delete p.dur; p.vidEdited = true; }
  }
  if (b.status !== undefined) { p.status = b.status === 'posted' ? 'posted' : 'ready'; delete p.remindedAt; }
  if (b.paused !== undefined) p.paused = !!b.paused || undefined;
  if (b.shareToFeed !== undefined) { p.shareToFeed = b.shareToFeed !== false; p.feedEdited = true; }
  if (b.audioName !== undefined) p.audioName = clean(b.audioName, 60).trim() || undefined;
  if (b.seq !== undefined) p.seq = Math.max(0, +b.seq || 0) || undefined;
  if (!p.kind) p.kind = 'post'; if (!p.status) p.status = 'ready'; if (!p.paths && !p.builtin) p.paths = [];
  p.updated = new Date().toISOString();
  if (old) Object.assign(old, p); else d.items.push(p);
  await saveDesigns(d);
  return designOut(p);
}
/** change many designs in one go: posted / not posted, paused / resumed, or delete */
async function bulkDesigns(b) {
  const d = await designs(), ids = new Set((Array.isArray(b.ids) ? b.ids : []).slice(0, 1000).map(String)), now = new Date().toISOString(); let n = 0;
  if (b.del) { const before = d.items.length; d.items = d.items.filter(p => !ids.has(p.id)); n = before - d.items.length; }
  else d.items.forEach(p => {
    if (!ids.has(p.id)) return; n++;
    if (b.status !== undefined) { p.status = b.status === 'posted' ? 'posted' : 'ready'; delete p.remindedAt; if (p.status === 'posted' && !p.postedAt) p.postedAt = now; }
    if (b.paused !== undefined) p.paused = !!b.paused || undefined;
    p.updated = now;
  });
  if (n) await saveDesigns(d);
  return n;
}
/** combine several feed posts into one carousel (up to 10 pictures, in the order given): it takes the first one's place
    in the queue and its caption, and the posts it was made from leave the planner */
async function mergeDesigns(b) {
  const d = await designs(), ids = (Array.isArray(b.ids) ? b.ids : []).map(String);
  const ps = ids.map(id => d.items.find(x => x.id === id)).filter(Boolean);
  if (ps.length < 2 || ps.length !== ids.length) throw err(400, 'merge', 'Pick at least two posts to combine.');
  if (ps.some(p => !(p.kind === 'post' || p.kind === 'carousel'))) throw err(400, 'merge', 'Only feed posts can be combined into a carousel (not reels or stories).');
  if (ps.some(p => p.status === 'posted')) throw err(400, 'merge', 'A post that’s already on Instagram can’t be combined.');
  const src = [], thumb = [];
  ps.forEach(p => {
    const s0 = p.src && p.src.length ? p.src.slice() : (p.paths || []).map(x => 'path:' + x);
    const t0 = p.thumb && p.thumb.length ? p.thumb.slice() : s0;
    s0.forEach((u, i) => { src.push(u); thumb.push(t0[i] || u); });
  });
  if (!src.length) throw err(400, 'merge', 'Those posts have no pictures.');
  if (src.length > 10) throw err(400, 'merge', 'Instagram allows 10 pictures in a carousel and these have ' + src.length + '. Pick fewer.');
  const now = new Date().toISOString(), first = ps[0];
  const seqs = ps.map(p => +p.seq || 0).filter(Boolean);
  const c = { id: 'd' + crypto.randomBytes(6).toString('hex'), kind: 'post', title: clean(b.title || (first.title || 'Carousel') + ' + ' + (ps.length - 1) + ' more', 120),
    caption: first.caption || '', src, thumb, status: 'ready', created: now, updated: now, merged: ps.map(p => p.id) };
  if (seqs.length) c.seq = Math.min(...seqs);
  if (first.paused) c.paused = true;
  const gone = new Set(ids), at = d.items.indexOf(first);
  d.items = d.items.filter(x => !gone.has(x.id)); d.items.splice(Math.min(at, d.items.length), 0, c);
  await saveDesigns(d);
  return designOut(c);
}
async function delDesign(id) { const d = await designs(); d.items = d.items.filter(x => x.id !== id); await saveDesigns(d); return true; }
async function markDesignPosted(id) { if (!id) return;
  if (/#story$/.test(id)) { try { const d = await designs(), p = d.items.find(x => x.id === id.replace(/#story$/, '')); if (p && !p.storyAt) { p.storyAt = new Date().toISOString(); await saveDesigns(d); } } catch (e) { } return; }
  try { const d = await designs(), p = d.items.find(x => x.id === id); if (p && p.status !== 'posted') { p.status = 'posted'; p.postedAt = new Date().toISOString(); await saveDesigns(d); } } catch (e) { } }
/* ---------- matching the planner with what is really on the profile ----------
   Reads every post on the account (newest first) and finds the design each one came from: first by the
   post Ciel Admin published (its planId), then by the caption's first line. Designs found there become
   Posted with Instagram's own date (so the planner grid sits exactly like the profile); with fix=true,
   designs marked Posted that are NOT on the profile go back to Ready. Paused designs stay paused. */
async function allMedia(maxPages) {
  const a = await token(), out = []; let after;
  for (let i = 0; i < (maxPages || 12); i++) {
    const r = await get('/' + a.userId + '/media', { fields: 'id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp,like_count,comments_count', limit: 50, after }, a);
    (r.data || []).forEach(x => out.push(x));
    if (!(r.paging && r.paging.next && r.paging.cursors && r.paging.cursors.after)) break; after = r.paging.cursors.after;
  }
  return out;
}
const PROFILE = (() => { try { return require('../../data/ig-profile.json'); } catch (e) { return { order: [], hints: {} }; } })();
const capKey = c => String(c || '').toLowerCase().replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').slice(0, 9).join(' ');
/* a picture's fingerprint (difference hash, 64 bits): the same picture gives nearly the same one, even resized */
const HASHF = 'hq/ig/hashes.json';
async function dhash(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(7000) }); if (!r.ok) throw new Error('img ' + r.status);
  const im = require('jpeg-js').decode(Buffer.from(await r.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 300, formatAsRGBA: true });
  const W = im.width, H = im.height, g = [];
  for (let cy = 0; cy < 8; cy++) for (let cx = 0; cx < 9; cx++) {
    const x0 = Math.floor(cx * W / 9), x1 = Math.floor((cx + 1) * W / 9), y0 = Math.floor(cy * H / 8), y1 = Math.floor((cy + 1) * H / 8);
    const sx = Math.max(1, Math.floor((x1 - x0) / 12)), sy = Math.max(1, Math.floor((y1 - y0) / 12)); let t = 0, n = 0;
    for (let y = y0; y < y1; y += sy) for (let x = x0; x < x1; x += sx) { const i = (y * W + x) * 4; t += im.data[i] * .299 + im.data[i + 1] * .587 + im.data[i + 2] * .114; n++; }
    g.push(n ? t / n : 0);
  }
  let h = ''; for (let y = 0; y < 8; y++) { let v = 0; for (let x = 0; x < 8; x++) v = v * 2 + (g[y * 9 + x] < g[y * 9 + x + 1] ? 1 : 0); h += v.toString(16).padStart(2, '0'); }
  return h;
}
const hamming = (a, b) => { let n = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
/* fingerprints are kept, so each picture is read once; a run stops reading when its time is up and the next run carries on */
async function hashMany(jobs, cache, until) {
  let i = 0; const work = async () => { while (i < jobs.length && Date.now() < until) { const j = jobs[i++]; try { cache[j.k] = await dhash(j.url); } catch (e) { cache[j.k] = cache[j.k] || ''; } } };
  await Promise.all(Array.from({ length: 10 }, work));
}
async function syncPlan(o) {
  o = o || {};
  const media = await allMedia(), d = await designs(), pd = await posts(), now = new Date().toISOString(); let imgLeft = 0;
  const byIg = new Map(media.map(m => [m.id, m])), used = new Set(), hit = new Map();
  /* 0. designs read off the profile by eye: the start of the caption they went out with */
  const low0 = c => String(c || '').toLowerCase().replace(/\s+/g, ' ').trim();
  Object.entries(PROFILE.hints || {}).forEach(([did, start]) => { const m = media.find(x => !used.has(x.id) && low0(x.caption).startsWith(start)); if (m && d.items.some(z => z.id === did)) { hit.set(did, m); used.add(m.id); } });
  /* 1. posts published from Ciel Admin know their design */
  pd.items.forEach(x => { if (x.status === 'published' && x.planId && x.igId && byIg.has(x.igId) && !hit.has(x.planId) && !used.has(x.igId)) { hit.set(x.planId, byIg.get(x.igId)); used.add(x.igId); } });
  /* 2. hand-picked pairs (design id → Instagram id) */
  Object.entries(o.pairs || {}).forEach(([did, mid]) => { if (byIg.has(String(mid))) { hit.set(did, byIg.get(String(mid))); used.add(String(mid)); } });
  /* 3. the caption */
  const keyOf = z => capKey(z.caption) || '';
  const want = new Map(); d.items.forEach(z => { if (hit.has(z.id) || z.kind === 'highlight') return; const k = keyOf(z); if (k.split(' ').length >= 3) { if (!want.has(k)) want.set(k, []); want.get(k).push(z); } });
  media.slice().reverse().forEach(m => { if (used.has(m.id)) return; const l = want.get(capKey(m.caption)); if (!l || !l.length) return; const z = l.shift(); hit.set(z.id, m); used.add(m.id); });
  /* 4. a caption edited a little before posting: the same first five words, or the design's title in the caption */
  const five = c => capKey(c).split(' ').slice(0, 5).join(' '), low = c => ' ' + String(c || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  d.items.forEach(z => {
    if (hit.has(z.id) || z.kind === 'highlight' || z.kind === 'story') return;
    const f = five(z.caption), t = low(z.title).trim();
    const m = media.slice().reverse().find(x => !used.has(x.id) && ((f.split(' ').length >= 5 && five(x.caption) === f) || (t.split(' ').length >= 2 && t.length >= 8 && low(x.caption).includes(' ' + t + ' '))));
    if (m) { hit.set(z.id, m); used.add(m.id); }
  });
  /* 5. the picture itself: a design posted by hand with a different caption */
  if (o.images !== false) {
    const cache = (await BS.getJSON(HASHF).catch(() => null)) || {}, until = Date.now() + (o.budget || 20000);
    const dKey = z => (z.thumb && z.thumb[0]) || (z.src && z.src[0]) || (z.paths && z.paths[0]) || '';
    const dUrl = z => { const k = dKey(z); return /^\//.test(k) ? SITE + k : z.paths && z.paths[0] === k ? fileUrl(k, 1) : ''; };
    const ds = d.items.filter(z => !hit.has(z.id) && z.kind !== 'story' && z.kind !== 'highlight' && dKey(z) && dUrl(z));
    const ms = media.filter(m => !used.has(m.id) && (m.thumbnail_url || m.media_url));
    const jobs = ds.filter(z => cache['d:' + dKey(z)] === undefined).map(z => ({ k: 'd:' + dKey(z), url: dUrl(z) }))
      .concat(ms.filter(m => cache['m:' + m.id] === undefined).map(m => ({ k: 'm:' + m.id, url: m.thumbnail_url || m.media_url })));
    if (jobs.length) { await hashMany(ms.filter(m => cache['m:' + m.id] === undefined).map(m => ({ k: 'm:' + m.id, url: m.thumbnail_url || m.media_url })), cache, until); await hashMany(jobs.filter(j => j.k[0] === 'd'), cache, until); await BS.putJSON(HASHF, cache).catch(() => { }); }
    const pairs = [];
    ds.forEach(z => { const a = cache['d:' + dKey(z)]; if (!a) return; ms.forEach(m => { const b = cache['m:' + m.id]; if (!b) return; const n = hamming(a, b); if (n <= (o.maxDist || 10)) pairs.push([n, z, m]); }); });
    pairs.sort((x, y) => x[0] - y[0]).forEach(([n, z, m]) => { if (hit.has(z.id) || used.has(m.id)) return; hit.set(z.id, m); used.add(m.id); });
    /* a reel's cover on Instagram is often a frame of the video: compare it with every frame of each reel */
    const FR = (() => { try { return require('../../data/ig-reel-frames.json'); } catch (e) { return {}; } })(), rp = [];
    d.items.forEach(z => { if (hit.has(z.id) || z.kind !== 'reel' || !FR[z.id]) return; media.forEach(m => { if (used.has(m.id) || !(m.media_product_type === 'REELS' || m.media_type === 'VIDEO')) return; const b = cache['m:' + m.id]; if (!b) return; let best = 64; FR[z.id].forEach(f => { const n = hamming(f, b); if (n < best) best = n; }); if (best <= 8) rp.push([best, z, m]); }); });
    rp.sort((x, y) => x[0] - y[0]).forEach(([n, z, m]) => { if (hit.has(z.id) || used.has(m.id)) return; hit.set(z.id, m); used.add(m.id); });
    imgLeft = jobs.filter(j => cache[j.k] === undefined).length;
  }
  const posted = [], unmarked = [], kept = []; let diff = 0;
  d.items.forEach(z => {
    const m = hit.get(z.id);
    if (m) {
      if (z.status !== 'posted' || z.igId !== m.id || z.postedAt !== m.timestamp) { diff++; if (z.status !== 'posted') posted.push(z.id); }
      z.status = 'posted'; z.postedAt = m.timestamp; z.igId = m.id; z.permalink = m.permalink; delete z.remindedAt;
      const gp = (PROFILE.order || []).indexOf(z.id) + 1; if (gp && z.gridPos !== gp) { z.gridPos = gp; diff++; }
    } else if (z.status === 'posted' && z.kind !== 'highlight' && z.kind !== 'story') {   /* stories disappear from Instagram after a day, so they can't be checked */
      if (o.fix) { z.status = 'ready'; delete z.postedAt; delete z.igId; delete z.permalink; z.updated = now; unmarked.push(z.id); } else kept.push(z.id);
    }
  });
  if (o.fix) { const n0 = d.items.length; d.items = d.items.filter(z => !(z.builtin && RETIRED.has(z.id) && z.status !== 'posted')); diff += n0 - d.items.length; }
  if (o.apply && (diff || unmarked.length)) { d.synced = now; await saveDesigns(d); }
  const lite = m => ({ id: m.id, type: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'photo', at: m.timestamp, thumb: m.thumbnail_url || m.media_url || '', link: m.permalink, cap: String(m.caption || '').split('\n')[0].slice(0, 80), design: [...hit.entries()].filter(e => e[1].id === m.id).map(e => e[0])[0] || null });
  return { applied: !!o.apply, imagesLeft: imgLeft, onInstagram: media.length, matched: hit.size, newlyPosted: posted, unmarked, markedButNotFound: kept, media: media.map(lite) };
}
/** the profile grid in the order Instagram shows it: posts made after the profile was read sit on top (newest first),
    then the profile as read, then anything older */
async function gridMedia() {
  const media = await allMedia(), d = await designs(), pos = new Map();
  d.items.forEach(z => { if (z.igId && z.gridPos) pos.set(z.igId, z.gridPos); });
  const at = Date.parse(PROFILE.at || 0) || 0, key = m => pos.has(m.id) ? pos.get(m.id) : Date.parse(m.timestamp) > at ? -Date.parse(m.timestamp) / 1e13 : 1e6 - Date.parse(m.timestamp) / 1e13;
  return media.sort((a, b) => key(a) - key(b));
}
/* every hour (from the scheduler): designs that turned up on the profile become Posted. Nothing is ever unmarked here. */
async function syncQuiet() {
  if (!BS.on() || !configured()) return null;
  const st = await BS.getJSON(SYNCF).catch(() => null); if (st && st.img === 4 && st.stories && st.fixed >= 3 && Date.now() - st.at < (st.left ? 8 : 55) * 6e4) return null;
  /* the first run also puts back to Ready the designs marked Posted that aren't on the profile (paused ones stay paused) */
  const first = !(st && st.fixed >= 3);
  /* stories were put back by mistake on the first run: they go back to Posted */
  if (!(st && st.stories)) { try { const rep = await BS.getJSON('hq/ig/sync-report.json').catch(() => null), back = new Set((rep && rep.backToReady) || []), d = await designs(); let n = 0; d.items.forEach(z => { if (z.kind === 'story' && z.status !== 'posted' && back.has(z.title)) { z.status = 'posted'; n++; } }); if (n) await saveDesigns(d); } catch (e) { } }
  await BS.putJSON(SYNCF, { at: Date.now(), fixed: first ? (st && st.fixed) || 0 : 3, img: 4, stories: 1 });
  const r = await syncPlan({ apply: true, fix: first, budget: 18000 });
  await BS.putJSON(SYNCF, { at: Date.now(), fixed: 3, img: 4, stories: 1, left: r.imagesLeft || 0 });
  console.log('[ig] sync state', JSON.stringify({ left: r.imagesLeft, onInstagram: r.onInstagram, matched: r.matched, notInPlanner: r.media.filter(m => !m.design).map(m => m.type + ' ' + m.at.slice(0, 10) + ' ' + m.cap.slice(0, 50)), onProfile: r.media.filter(m => m.design).map(m => m.at.slice(0, 10) + ' ' + m.design) }));
  if (!first && r.newlyPosted.length) console.log('[ig] sync found', r.newlyPosted.length, JSON.stringify(r.newlyPosted.map(id => (r.media.find(m => m.design === id) || {}).cap)));
  if (first) {
    const d = await designs(), nm = ids => ids.map(id => (d.items.find(z => z.id === id) || {}).title || id);
    const rep = { at: new Date().toISOString(), onInstagram: r.onInstagram, matched: r.matched, posted: nm(r.newlyPosted), backToReady: nm(r.unmarked) };
    await BS.putJSON('hq/ig/sync-report.json', rep).catch(() => { });
    console.log('[ig] sync first run', JSON.stringify(rep).slice(0, 3000));
    if (r.unmarked.length) try { await require('./notify').event({ kind: 'instagram', title: 'Planner matched with Instagram', body: r.matched + ' designs are on your profile · ' + r.unmarked.length + ' were marked posted but aren’t, so they’re back in the queue', url: '/admin#instagram/planner' }); } catch (e) { }
  }
  return r.newlyPosted.length;
}
const SYNCF = 'hq/ig/sync.json';
/* a reel's turn: Instagram reels need music added in the app, so a reel is never posted for you; you get a reminder */
async function remindReel(z, d) {
  try { await require('./notify').event({ kind: 'instagram', title: 'Time to post a reel', body: (z.title || 'Your next reel') + ' · the video and caption are ready in the planner', url: '/admin#instagram/planner' }); } catch (e) { }
  const p = d.items.find(x => x.id === z.id); if (p) { p.remindedAt = new Date().toISOString(); await saveDesigns(d); }
}
async function posts() { return (await BS.getJSON(POSTS).catch(() => null)) || { items: [] }; }
async function savePosts(d) { d.items = d.items.slice(-500); await BS.putJSON(POSTS, d); }
function shapePost(b, old) {
  const p = Object.assign({}, old || {});
  p.id = old ? old.id : 'p' + crypto.randomBytes(6).toString('hex');
  p.type = TYPES.includes(b.type) ? b.type : 'photo';
  p.caption = clean(b.caption, 2200);
  const okP = x => /^hq\/ig\/media\/[\w\-]+\/[\w.\-]+$/.test(String(x || ''));
  const tags = t => (Array.isArray(t) ? t : []).slice(0, 20).map(x => ({ username: String(x.username || '').replace(/^@/, '').trim().toLowerCase(), x: Math.min(1, Math.max(0, +x.x || 0)), y: Math.min(1, Math.max(0, +x.y || 0)) })).filter(x => /^[\w.]{1,30}$/.test(x.username));
  p.media = (Array.isArray(b.media) ? b.media : []).slice(0, 10).map(m => ({ path: okP(m.path) ? String(m.path) : '', src: okSrc(m.src) ? String(m.src) : '', kind: m.kind === 'video' ? 'video' : 'image', w: +m.w || 0, h: +m.h || 0, name: clean(m.name, 120), altText: clean(m.altText, 1000).trim() || undefined, userTags: tags(m.userTags).length ? tags(m.userTags) : undefined })).filter(m => m.path || m.src);
  p.firstComment = clean(b.firstComment, 2200).trim() || undefined;
  p.thumbOffset = +b.thumbOffset > 0 ? Math.round(+b.thumbOffset) : undefined;
  p.locationName = clean(b.locationName, 120).trim() || undefined;
  p.cover = b.cover && (okP(b.cover.path) || okSrc(b.cover.src)) ? { path: okP(b.cover.path) ? String(b.cover.path) : '', src: okSrc(b.cover.src) ? String(b.cover.src) : '' } : undefined;
  p.audioName = clean(b.audioName, 60).trim();
  p.altText = clean(b.altText, 1000);
  p.collaborators = String(b.collaborators || '').split(/[\s,]+/).map(x => x.replace(/^@/, '')).filter(x => /^[\w.]{1,30}$/.test(x)).slice(0, 3);
  p.location = /^\d{1,20}$/.test(String(b.location || '')) ? String(b.location) : '';
  p.shareToFeed = b.shareToFeed !== false;
  p.noComments = !!b.noComments && p.type !== 'story' || undefined;
  p.aiLabel = !!b.aiLabel && p.type !== 'story' || undefined;
  p.paidPartnership = !!b.paidPartnership && p.type !== 'story' || undefined;
  p.trial = p.type === 'reel' && /^(MANUAL|SS_PERFORMANCE)$/.test(String(b.trial || '')) ? String(b.trial) : undefined;
  p.at = b.at && !isNaN(+new Date(b.at)) ? +new Date(b.at) : null;
  p.status = b.status === 'draft' ? 'draft' : b.status === 'paused' && p.at ? 'paused' : (p.at ? 'scheduled' : 'draft');
  if (b.planId !== undefined) p.planId = okDesignId(b.planId) ? String(b.planId) : undefined;
  p.updatedAt = p.setAt = Date.now(); if (!old) p.createdAt = Date.now();
  delete p.auto;   /* saved by hand: it's no longer auto-post's */
  delete p.error; delete p.containers; delete p.containerAt;
  return p;
}
function check(p) {
  const n = p.media.length, vids = p.media.filter(m => m.kind === 'video').length;
  if (!n) return 'Add a photo or video.';
  if (p.type === 'photo' && (n !== 1 || vids)) return 'A photo post has exactly one photo.';
  if (p.type === 'reel' && (n !== 1 || vids !== 1)) return 'A reel has exactly one video.';
  if (p.type === 'story' && n !== 1) return 'A story has one photo or one video.';
  if (p.type === 'carousel' && (n < 2 || n > 10)) return 'A carousel has 2 to 10 photos or videos.';
  if (p.type !== 'story' && p.caption.length > 2200) return 'The caption is too long (2,200 characters at most).';
  if ((p.caption.match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) return 'Instagram allows 30 hashtags at most.';
  return '';
}
/** create Instagram's containers for a post (step 1 of publishing) */
async function makeContainers(p, a) {
  const uid = a.userId, extra = {}, urls = await Promise.all(p.media.map(igUrl)), url = m => urls[p.media.indexOf(m)];
  if (p.collaborators.length && p.type !== 'story') extra.collaborators = JSON.stringify(p.collaborators);
  if (p.location && p.type !== 'story') extra.location_id = p.location;
  if (p.aiLabel && p.type !== 'story') extra.is_ai_generated = 'true';
  if (p.paidPartnership && p.type !== 'story') extra.is_paid_partnership = 'true';
  if (p.trial && p.type === 'reel') extra.trial_params = JSON.stringify({ graduation_strategy: p.trial });
  const utags = m => m && m.userTags && m.userTags.length ? JSON.stringify(m.userTags) : undefined;
  if (p.type === 'photo') return { main: (await post('/' + uid + '/media', Object.assign({ image_url: url(p.media[0]), caption: p.caption, alt_text: p.media[0].altText || p.altText || undefined, user_tags: utags(p.media[0]) }, extra), a)).id, kids: [] };
  if (p.type === 'reel') {
    const cover = p.cover && (p.cover.src || p.cover.path) ? await igUrl(p.cover) : undefined;
    return { main: (await post('/' + uid + '/media', Object.assign({ media_type: 'REELS', video_url: url(p.media[0]), caption: p.caption, share_to_feed: p.shareToFeed ? 'true' : 'false', cover_url: cover, thumb_offset: !cover && p.thumbOffset ? String(p.thumbOffset) : undefined, audio_name: p.audioName || undefined, user_tags: p.media[0].userTags && p.media[0].userTags.length ? JSON.stringify(p.media[0].userTags.map(t => ({ username: t.username }))) : undefined }, extra), a)).id, kids: [] };
  }
  if (p.type === 'story') { const m = p.media[0]; return { main: (await post('/' + uid + '/media', Object.assign({ media_type: 'STORIES' }, m.kind === 'video' ? { video_url: url(m) } : { image_url: url(m) }), a)).id, kids: [] }; }
  const kids = [];
  for (const m of p.media) kids.push((await post('/' + uid + '/media', Object.assign({ is_carousel_item: 'true' }, m.kind === 'video' ? { media_type: 'VIDEO', video_url: url(m) } : { image_url: url(m), alt_text: m.altText || undefined, user_tags: utags(m) }), a)).id);
  return { main: null, kids, extra };
}
async function status(id, a) { const r = await get('/' + id, { fields: 'status_code,status' }, a); return r.status_code || 'IN_PROGRESS'; }
/** take a post as far as it can go within the time left: containers → wait for video → publish */
/* stopped (optional) is asked right before the post goes live: true = auto-post was switched off meanwhile, nothing is published */
async function advance(p, a, deadline, stopped) {
  if (!p.containers || Date.now() - (p.containerAt || 0) > 20 * 3600e3) { p.containers = await makeContainers(p, a); p.containerAt = Date.now(); p.status = 'processing'; }
  const c = p.containers, waitAll = async ids => {
    for (const id of ids) {
      for (;;) {
        const s = await status(id, a);
        if (s === 'FINISHED' || s === 'PUBLISHED') break;
        if (s === 'ERROR' || s === 'EXPIRED') { delete p.containers; throw err(502, 'ig-media', 'Instagram couldn’t process this ' + (p.media.some(m => m.kind === 'video') ? 'video' : 'photo') + ' (' + s.toLowerCase() + '). Check its size and shape, then try again.'); }
        if (Date.now() > deadline) return false;
        await new Promise(r => setTimeout(r, 3000));
      }
    }
    return true;
  };
  if (!(await waitAll(c.kids))) return false;
  if (!c.main && c.kids.length) { c.main = (await post('/' + a.userId + '/media', Object.assign({ media_type: 'CAROUSEL', children: c.kids.join(','), caption: p.caption }, c.extra || {}), a)).id; }
  if (!(await waitAll([c.main]))) return false;
  if (stopped && await stopped(p)) return 'stopped';
  const r = await post('/' + a.userId + '/media_publish', { creation_id: c.main }, a);
  p.status = 'published'; p.publishedAt = Date.now(); p.igId = r.id; delete p.containers; delete p.error;
  if (p.firstComment && p.type !== 'story') { try { const c = await post('/' + r.id + '/comments', { message: p.firstComment }, a); p.firstCommentId = c.id; } catch (e) { p.firstCommentError = e.message; } }
  /* after the first comment, so that one still goes up */
  if (p.noComments && p.type !== 'story') { try { await setComments(r.id, false); p.commentsOff = true; } catch (e) { p.commentsOffError = e.message; } }
  if (p.planId) await markDesignPosted(p.planId);
  try { const m = await get('/' + r.id, { fields: 'permalink' }, a); p.permalink = m.permalink; } catch (e) { }
  return true;
}
/* a safe pace: Instagram's spam checks flag accounts that post in bursts (many posts close together).
   Feed posts (photos, carousels, reels) go out at most one an hour and 4 a day; stories at most 10 a day.
   A scheduled post that would break this waits for the next run; Post now says when it can go. */
function paceWait(items, p, now) {
  const feed = (x) => x.type !== 'story';
  const mine = items.filter((x) => x.id !== p.id && x.status === 'published' && x.publishedAt && feed(x) === feed(p));
  const last = mine.reduce((m, x) => Math.max(m, x.publishedAt), 0);
  const day = mine.filter((x) => now - x.publishedAt < 864e5).sort((a, b) => a.publishedAt - b.publishedAt);
  if (feed(p)) { if (now - last < 3600e3) return last + 3600e3; if (day.length >= 4) return day[day.length - 4].publishedAt + 864e5; }
  else if (day.length >= 10) return day[day.length - 10].publishedAt + 864e5;
  return 0;
}
const paceMsg = (w) => 'To keep the account safe from Instagram’s spam checks, feed posts go out at most one an hour and 4 a day (stories 10 a day). This one can go out from ' + new Date(w).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ', so schedule it for then.';
/* ---------- auto-posting: one design a day, in the planner's order ----------
   Settings in hq/ig/auto.json. Each day, once the chosen time (Nairobi) has passed, the next design that is
   ready, not paused and not posted becomes a scheduled post and goes out with the normal publishing. Days that
   already have a feed post (published or scheduled) are skipped, so a hand-made post never doubles up. */
const AUTO = 'hq/ig/auto.json';
/* which slots are used up lives in its own file: the scheduler writes only this one, so it can never undo a switch saved in Ciel Admin */
const AUTO_STATE = 'hq/ig/auto-state.json', STATE_KEYS = ['feedDay', 'feedN', 'lastFeed', 'storyDay', 'storyN', 'lastStory', 'lastReel'];
const NBO = 3 * 3600e3;
const nboDay = t => new Date((t || Date.now()) + NBO).toISOString().slice(0, 10);
const slotAt = (day, hhmm) => { const [y, m, d] = day.split('-').map(Number), [h, mi] = String(hhmm || '19:00').split(':').map(Number); return Date.UTC(y, m - 1, d, h, mi) - NBO; };
/* throws if storage can't be read, so nothing is ever sent or saved on a guess */
async function autoGet() { const [a, st] = BS.on() ? await Promise.all([BS.getJSON(AUTO), BS.getJSON(AUTO_STATE)]) : [null, null]; return Object.assign({ on: false, time: '19:00', twice: false, time2: '12:00', stories: false, storyTime: '12:00', reels: false, reelTime: '18:00', reelEvery: 3, reelStory: true }, a || {}, st || {}); }
async function autoSet(b) {
  const a = await autoGet(), t = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : null;
  /* the moment a switch goes off: posts already waiting then don't go out */
  if (b.on === false && a.on) a.offFeed = Date.now(); if (b.stories === false && a.stories) a.offStory = Date.now();
  if (b.on !== undefined) a.on = !!b.on; if (b.twice !== undefined) a.twice = !!b.twice; if (b.stories !== undefined) a.stories = !!b.stories; if (b.reels !== undefined) a.reels = !!b.reels; if (b.reelStory !== undefined) a.reelStory = !!b.reelStory;
  a.time = t(b.time) || a.time; a.time2 = t(b.time2) || a.time2; a.storyTime = t(b.storyTime) || a.storyTime; a.reelTime = t(b.reelTime) || a.reelTime;
  /* any number of grid posts a day (up to 10), each at its own time */
  if (Array.isArray(b.times)) { const ts = [...new Set(b.times.map(t).filter(Boolean))].sort().slice(0, 10); if (ts.length) { a.times = ts; a.time = ts[0]; a.twice = ts.length > 1; if (ts[1]) a.time2 = ts[1]; } }
  else if (b.time !== undefined || b.twice !== undefined) delete a.times;
  /* stories too: any number a day (up to 10), each at its own time */
  if (Array.isArray(b.storyTimes)) { const ts = [...new Set(b.storyTimes.map(t).filter(Boolean))].sort().slice(0, 10); if (ts.length) { a.storyTimes = ts; a.storyTime = ts[0]; } }
  if ([1, 2, 3, 4, 7].includes(+b.reelEvery)) a.reelEvery = +b.reelEvery; a.updated = Date.now();
  await BS.putJSON(AUTO, a); return a;
}
/** must this waiting post stay back because its switch is off? Auto-post's own: whenever the switch is off.
    Scheduled by hand: if it was already waiting when the switch went off (one scheduled after that still goes out) */
function heldBack(p, au) {
  const story = p.type === 'story';
  if (p.auto) return /#story$/.test(p.planId || '') ? !(au.on || au.stories || au.reels) || au.reelStory === false : story ? !au.stories : !au.on;
  const off = story ? !au.stories && au.offStory : !au.on && au.offFeed;
  return !!off && (p.setAt || p.createdAt || 0) < off;
}
/** auto-post's own go back to the planner's queue, the ones scheduled by hand become Paused. Returns how many */
function holdBack(d, au) {
  const hit = d.items.filter(p => (p.status === 'scheduled' || p.status === 'processing') && heldBack(p, au)); if (!hit.length) return 0;
  hit.filter(p => !p.auto).forEach(p => { p.status = 'paused'; delete p.containers; delete p.containerAt; p.updatedAt = Date.now(); });
  d.items = d.items.filter(p => !(p.auto && hit.includes(p)));
  return hit.length;
}
async function holdNow() { const d = await posts(), n = holdBack(d, await autoGet()); if (n) await savePosts(d); return n; }
const designOrderKey = z => z.seq || (1e6 + (Date.parse(z.created || '') || 0) / 1e3);
/** the next designs auto-posting will use (feed or stories), in order */
/* three queues: 'grid' (posts, and reels shown in the grid), 'reel' (reels for the Reels tab only), 'story' */
const lane = z => z.kind === 'story' ? 'story' : z.kind === 'highlight' ? '' : z.kind === 'reel' ? (z.shareToFeed === false ? 'reel' : 'grid') : 'grid';
/* a design pinned to a date (on: 'YYYY-MM-DD', onTime: 'HH:MM') goes out that day at that time and takes one of that
   day's slots in its lane; until then it waits outside the queue, and if its day passes unposted it rejoins the queue */
function autoQueue(items, posts, which, day) {
  const open = new Set(posts.filter(x => x.planId && x.status !== 'published' && x.status !== 'failed').map(x => x.planId));
  day = day || nboDay(Date.now());
  return items.filter(z => z.status !== 'posted' && !z.paused && !z.remindedAt && !open.has(z.id) && lane(z) === which && !(which === 'story' && z.sticker) && !(z.on && z.on >= day) && designPost(z)).sort((x, y) => designOrderKey(x) - designOrderKey(y));
}
/* grid: as many times a day as set (photos and carousels are posted; a reel in the grid gets a reminder instead);
   reels kept off the grid: a reminder every few days; stories: daily */
const storyTimes = au => (Array.isArray(au.storyTimes) && au.storyTimes.length ? au.storyTimes.slice() : [au.storyTime || '12:00']).sort();
const gridTimes = au => (Array.isArray(au.times) && au.times.length ? au.times.slice() : [au.time || '19:00'].concat(au.twice && au.time2 ? [au.time2] : [])).sort();
async function autoPlan(d) {
  const au = await autoGet(); if (!au.on && !au.stories && !au.reels) return false;   /* all off: nothing goes out, reels shared to stories included */
  const now = Date.now(), day = nboDay(now); let made = false;
  const kindOf = x => x.type === 'story' ? 'story' : x.type === 'reel' ? (x.shareToFeed === false ? 'reel' : 'grid') : 'grid';
  const onDay = (x, which) => kindOf(x) === which && (x.status === 'published' ? nboDay(x.publishedAt) === day : (x.status === 'scheduled' || x.status === 'processing') && x.at && nboDay(x.at) === day);
  /* a slot is already taken only by a post set for about that time (within 90 minutes):
     posting early by hand (10am for a 6pm slot) doesn't use up the slot, the next design still goes at 6pm */
  const when = x => x.status === 'published' ? (typeof x.publishedAt === 'number' ? x.publishedAt : Date.parse(x.publishedAt) || 0) : x.at || 0;
  const takes = (x, at) => Math.abs(when(x) - at) <= 90 * 6e4;
  const schedule = z => { const p = shapePost(Object.assign(designPost(z), { planId: z.id, at: now, status: 'scheduled' })); p.auto = true; d.items.push(p); };
  /* designs pinned to today: each goes out at its own time (a reel gets its reminder then) */
  const des0 = await designs(), openP = new Set(d.items.filter(x => x.planId && x.status !== 'published' && x.status !== 'failed').map(x => x.planId));
  const pinsToday = des0.items.filter(z => z.on === day && !z.paused);
  const pinN = which => pinsToday.filter(z => lane(z) === which).length;
  for (const z of pinsToday) {
    const ln = lane(z), allowed = ln === 'story' ? au.stories : ln === 'reel' ? au.reels : au.on;
    if (!allowed || z.status === 'posted' || z.remindedAt || openP.has(z.id) || !designPost(z) || now < slotAt(day, z.onTime || '09:00')) continue;
    if (z.kind === 'reel') await remindReel(z, des0); else schedule(z);
    made = true;
  }
  if (au.on) {
    const times = gridTimes(au); let n = au.feedDay === day ? (au.feedN || 0) : (au.lastFeed === day ? 1 : 0);
    /* slots a pinned design already takes today are skipped */
    if (n < pinN('grid') && n < times.length && now >= slotAt(day, times[n])) { au.feedDay = day; au.feedN = n + 1; au.lastFeed = day; made = true; }
    else if (n < times.length && now >= slotAt(day, times[n])) {
      const at = slotAt(day, times[n]), have = d.items.filter(x => onDay(x, 'grid') && takes(x, at)).length >= 1 ? 1 : 0;
      au.feedDay = day; au.feedN = n + 1; au.lastFeed = day; made = true;
      if (!have) { const des = await designs(), z = autoQueue(des.items, d.items, 'grid', day)[0]; if (z) { if (z.kind === 'reel') await remindReel(z, des); else schedule(z); } }
    }
  }
  /* stories: as many a day as set, each at its own time (a design pinned to today takes one of the slots) */
  if (au.stories) {
    const times = storyTimes(au); let n = au.storyDay === day ? (au.storyN || 0) : (au.lastStory === day ? 1 : 0);
    if (n < times.length && now >= slotAt(day, times[n])) {
      const at = slotAt(day, times[n]); au.storyDay = day; au.storyN = n + 1; au.lastStory = day; made = true;
      const have = n < pinN('story') || d.items.some(x => onDay(x, 'story') && takes(x, at) && !(x.planId && /#story$/.test(x.planId)));
      if (!have) { const des = await designs(), z = autoQueue(des.items, d.items, 'story', day)[0]; if (z) schedule(z); }
    }
  }
  for (const which of ['reel']) {
    const [flag, key, tkey] = ['reels', 'lastReel', 'reelTime']; if (!au[flag]) continue;
    if (au[key] === day || now < slotAt(day, au[tkey])) continue;
    if (which === 'reel' && au[key] && (Date.parse(day) - Date.parse(au[key])) / 864e5 < (au.reelEvery || 3)) continue;
    const sat = slotAt(day, au[tkey]), sameDay = pinN(which) > 0 || d.items.some(x => onDay(x, which) && takes(x, sat) && !(x.planId && /#story$/.test(x.planId)));
    au[key] = day; made = true;
    if (sameDay) continue;
    const des = await designs(), z = autoQueue(des.items, d.items, which, day)[0]; if (!z) continue;
    if (which === 'reel') await remindReel(z, des); else schedule(z);
  }
  /* a reel that went up today is shared to stories too, about 45 minutes after it (once; the reel's video, no caption) */
  if (au.reelStory !== false && configured()) {
    const des = await designs(), queued = new Set(d.items.filter(x => x.planId && /#story$/.test(x.planId)).map(x => x.planId)); let ch = false;
    des.items.forEach(z => {
      const at = Date.parse(z.postedAt || ''), v = z.video ? { src: z.video } : z.videoPath ? { path: z.videoPath } : null;
      if (z.kind !== 'reel' || z.status !== 'posted' || !v || z.dur > 60 || z.storyAt || z.storyQueued || !at || nboDay(at) !== day || now - at > 20 * 3600e3 || queued.has(z.id + '#story')) return;
      const p = shapePost({ type: 'story', media: [Object.assign({ kind: 'video' }, v)], caption: '', planId: z.id + '#story', at: Math.max(now, at + 45 * 60e3), status: 'scheduled' }); p.auto = true; d.items.push(p);
      z.storyQueued = now; ch = true; made = true;
    });
    if (ch) await saveDesigns(des);
  }
  if (made) { await savePosts(d); const st = {}; STATE_KEYS.forEach(k => { if (au[k] !== undefined) st[k] = au[k]; }); await BS.putJSON(AUTO_STATE, st); }
  return made;
}
/** publish every post that is due (and finish ones still processing). Safe to call often. */
async function runDue(budgetMs) {
  if (!BS.on() || !configured()) return { ok: true, skipped: true };
  /* cheap check first (one read): nothing due → no writes at all */
  let d0 = await posts(); const isDue = p => (p.status === 'scheduled' && p.at && p.at <= Date.now()) || p.status === 'processing';
  try { if (await autoPlan(d0)) d0 = await posts(); } catch (e) { console.error('[ig] auto', e.message); }
  const a = d0.items.some(isDue) || Date.now() % 864e5 < 15 * 6e4 ? await account() : null;   /* the account is also read once a day, around midnight UTC, to renew the token */
  if (!a || !a.token) return { ok: true, idle: true };
  if (!d0.items.some(isDue)) { await refreshToken(false).catch(e => console.error('[ig] refresh', e.message)); return { ok: true, idle: true }; }
  const lock = await BS.getJSON(LOCK).catch(() => null); if (lock && Date.now() - lock.at < 90e3) return { ok: true, busy: true };
  await BS.putJSON(LOCK, { at: Date.now() });
  const deadline = Date.now() + (budgetMs || 40000), done = [], fail = [];
  try {
    const acc = (await refreshToken(false).catch(e => { console.error('[ig] refresh', e.message); return null; })) || a, d = await posts();
    const au = await autoGet().catch(e => { console.error('[ig] auto', e.message); return null; }); if (!au) return { ok: true, idle: true };
    if (holdBack(d, au)) await savePosts(d);
    const stopped = async p => heldBack(p, await autoGet());
    const due = d.items.filter(isDue).sort((x, y) => (x.at || 0) - (y.at || 0));
    for (const p of due) {
      if (Date.now() > deadline - 5000) break;
      if (p.status === 'scheduled' && paceWait(d.items, p, Date.now())) continue;   /* too soon after the last post: waits for a later run */
      try { const fin = await advance(p, acc, deadline - 3000, stopped); if (fin === 'stopped') holdBack(d, await autoGet()); else if (fin) done.push(p.id); }
      catch (e) { p.tries = (p.tries || 0) + 1; p.error = e.message; if (p.tries >= 3 || e.status === 400 || e.expired) { p.status = 'failed'; fail.push(p.id); } }
      p.updatedAt = Date.now(); await savePosts(d);
    }
    if (done.length || fail.length) {
      try { await require('./notify').event({ kind: 'instagram', title: done.length ? 'Instagram: ' + done.length + ' post' + (done.length > 1 ? 's' : '') + ' published' : 'Instagram post failed', body: fail.length ? 'Open Ciel Admin → Instagram to see why.' : '@' + acc.username, url: '/admin#instagram/posts' }); } catch (e) { }
    }
    return { ok: true, published: done.length, failed: fail.length };
  } finally { await BS.del([LOCK]).catch(() => { }); }
}
/** publish one post now (from the editor) */
async function publishNow(id) {
  const a = await token(), d = await posts(), p = d.items.find(x => x.id === id);
  if (!p) throw err(404, 'post', 'Post not found.');
  if (p.status === 'published') throw err(409, 'done', 'Already published.');
  const bad = check(p); if (bad) throw err(400, 'post', bad);
  const wait = paceWait(d.items, p, Date.now()); if (wait) throw err(429, 'pace', paceMsg(wait));
  p.status = 'scheduled'; p.at = p.setAt = Date.now(); delete p.auto;   /* sent by hand: goes out whatever the auto-post switches say */
  let fin = false;
  try { fin = await advance(p, a, Date.now() + 45000); }
  catch (e) { p.error = e.message; p.status = 'failed'; await savePosts(d); throw e; }
  p.updatedAt = Date.now(); await savePosts(d);
  return { post: p, finished: fin };
}

/* ---------- media files ---------- */
function mediaKey(name) {
  const ext = (String(name).match(/\.(jpe?g|png|mp4|mov)$/i) || [, 'jpg'])[1].toLowerCase().replace('jpeg', 'jpg');
  return 'hq/ig/media/' + new Date().toISOString().slice(0, 7) + '/' + crypto.randomBytes(8).toString('hex') + '.' + ext;
}
const okMediaPath = p => /^hq\/ig\/media\/[\w\-]+\/[a-f0-9]{16}\.(jpg|png|mp4|mov)$/.test(String(p || ''));
async function streamFile(res, k, dl) {
  const o = unsign(k); if (!o || !okMediaPath(o.p)) { res.statusCode = 404; return res.end('Not found'); }
  const r = await require('@vercel/blob').get(o.p, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) { res.statusCode = 404; return res.end('Not found'); }
  const ext = o.p.split('.').pop();
  res.statusCode = 200;
  res.setHeader('Content-Type', { jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', mov: 'video/quicktime' }[ext]);
  const size = r.blob && r.blob.size; if (size) res.setHeader('Content-Length', String(size));
  if (dl) { const n = String(dl).replace(/[^\w.\-]+/g, '-').slice(0, 80) || ('ciel.' + ext); res.setHeader('Content-Disposition', 'attachment; filename="' + n + '"'); }
  res.setHeader('Cache-Control', 'private, max-age=3600'); res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('X-Content-Type-Options', 'nosniff');
  const { Readable } = require('stream');
  const src = typeof r.stream.getReader === 'function' ? Readable.fromWeb(r.stream) : r.stream;
  await new Promise((ok, bad) => { src.on('error', bad); res.on('finish', ok); res.on('close', ok); src.pipe(res); });
}

module.exports = { storyTimes, gridMedia, syncPlan, syncQuiet, bulkDesigns, mergeDesigns, tagSets, saveTagSets, place, lane, hook, hookSetup, autoGet, autoSet, holdNow, autoQueue, designPost, designOrder, presigned, nboDay, msgCheck, designs, designOut, saveDesign, delDesign, followMany, warmFeed, cooling, like, addComment, deleteMedia, discover, following, setFollow, feed, tags, activity, watch, configured, account, publicAccount, connectUrl, callback, connectToken, disconnect, refreshToken, profile, insights, media, mediaOne, mediaInsights, setComments, comments, reply, hide, delComment, conversations, thread, sendMessage, posts, savePosts, shapePost, check, runDue, publishNow, mediaKey, okMediaPath, fileUrl, streamFile, setFetch, REDIRECT, SCOPES };
