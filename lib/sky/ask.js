/* ============================================================
   SKY — what she finds out, and the brief she writes from it.
   The kinds of project, their categories and must-haves come from
   assets/js/scopes.js, the same list the Start a project page uses,
   so the brief she sends reads like the one from the page.
   ============================================================ */
const fs = require('fs'), path = require('path'), vm = require('vm');
const S = (() => { const w = {}; w.window = w; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'assets/js/scopes.js'), 'utf8'), w, { timeout: 500 }); return w.CielScopes; })();
const { TYPES, G } = S, NAMES = TYPES.map(t => t.name);
const id = b => (TYPES.find(t => t.name === b.type) || {}).id || '';
const groups = b => (id(b) ? [...S.groupsFor(id(b), b.category)] : []);
const has = (b, ...g) => groups(b).some(x => g.includes(x));
const is = (b, ...t) => t.includes(id(b));
const sells = b => has(b, 'store', 'food', 'market') || /\b(shop|store|sell|orders?)\b/i.test(b.type + ' ' + b.category + ' ' + b.about);
const shop = b => has(b, 'store') || /shop|store|duka/i.test(b.category);
const books = b => has(b, 'booking', 'hotel', 'travel', 'health', 'events') || /\b(book|reserv|appointment)/i.test(b.about + ' ' + b.features);

/* the questions that belong to one kind of project only: [when, what Sky must learn, her own words if the AI can't answer] */
const DETAIL = [
  [b => is(b, 'web', 'app') && has(b, 'property'), 'how many properties, whether to sell, rent or both, and who adds the listings', 'How many properties would go on it, and are they for sale, for rent, or both?'],
  [b => is(b, 'web', 'app') && has(b, 'hotel'), 'how many rooms or units, and how guests book today', 'How many rooms or units do you have, and how do guests book today?'],
  [b => is(b, 'web', 'dash') && has(b, 'school'), 'the level of the school, roughly how many learners, and whether parents or teachers sign in', 'Roughly how many learners do you have, and should parents or teachers be able to sign in?'],
  [b => is(b, 'web', 'app') && sells(b), 'roughly how many products they will start with, and how stock works (many of each, or one-off pieces)', 'Roughly how many products will you start with? And is it many of each, or one-off pieces?'],
  [b => is(b, 'web', 'app') && books(b), 'what people book, how many can be booked at once (staff, tables, rooms), and whether a deposit is paid', 'What will people be booking, and should they pay a deposit?'],
  [b => is(b, 'app'), 'Android, iPhone or both, and whether people sign in', 'Android, iPhone or both? And will people need to sign in?'],
  [b => is(b, 'dash', 'saas', 'soft'), 'how many people will use it, who they are (roles, branches), and what they use today (Excel, paper, WhatsApp, another system)', 'How many people will use it, and what are you using today: Excel, paper, something else?'],
  [b => is(b, 'ai'), 'where it should live (website, WhatsApp, inside a system), what it must know or do, and which languages', 'Where should it live: your website, WhatsApp, both? And what do people ask you most?'],
  [b => is(b, 'api'), 'which systems must talk to each other, and whether they already have accounts for them (never ask for keys or passwords)', 'Which systems should talk to each other?'],
  [b => is(b, 'plugin'), 'which platform it is for and what it should do there', 'Which platform is it for, and what should it do there?'],
  [b => is(b, 'trade'), 'the platform (MT4, MT5, TradingView, Deriv), the markets, and the rules for getting in and out of a trade', 'Which platform and market is it for, and what are your rules for getting in and out?'],
  [b => is(b, 'design'), 'which pieces they need (a whole brand, or just some of it), whether they already have a name or want help with one, and where the brand will be seen most', 'Is it the whole brand, or just some pieces? And do you have a name yet, or want help with one?'],
  [b => is(b, 'digital'), 'what it is, who will buy it, and in which format', 'What format should it come in, and who’s going to use it?'],
  [b => is(b, 'care'), 'what is going wrong or needs looking after, and what the site or system is built with', 'What’s going wrong with it, and do you know what it’s built with?'],
];
const detail = b => DETAIL.find(d => d[0](b));
const NEW = b => is(b, 'web', 'dash', 'saas', 'app', 'soft'), LOOK = b => is(b, 'web', 'saas', 'app', 'design', 'digital', 'dash', 'other');

/* in the order she asks: [key, label in the brief, when it applies, what to learn, her own words if the AI can't answer] */
const ASK = [
  ['name', 'Name', () => true, 'their first name', () => 'Before we go on, what’s your name?'],
  ['type', 'Looking for', () => true, 'what they want made', () => 'What are we making?'],
  ['about', 'Project description', () => true, b => (shop(b) ? 'what they sell, precisely enough to picture the shop (never ask who buys it)' : is(b, 'app', 'saas', 'other') ? 'the idea: what it does and who would use it' : is(b, 'web') ? 'what the website is for. It may be a business, but just as well a portfolio, a wedding, a church, a blog, a school, a cause or something personal, so never assume. If it turns out to be a business, what the business does' : 'what it is for and the problem it should solve'),
    b => (shop(b) ? 'What do you sell?' : is(b, 'app', 'saas', 'other') || !b.type ? 'Tell me the idea. What does it do, and who would use it?' : is(b, 'web') ? 'What’s the website for?' : 'What should it sort out for you?')],
  // never asked: someone who wants a website doesn't have one. It goes in the brief when they say so themselves
  ['stage', 'Project stage', b => NEW(b) && !!b.stage, 'whether it is new or a redesign', () => 'What’s the link to the one you have now?'],
  ['features', 'Must-haves', b => !is(b, 'care'), b => (sells(b) ? 'any extras they want, such as order tracking, discount codes or a size guide. Browsing, buying, paying and customer accounts are understood, never ask about those' : 'what it must do beyond what every project like it has'),
    b => (sells(b) ? 'Anything extra you want on it, like order tracking, discount codes or a size guide?' : is(b, 'web') ? 'Besides the usual pages, is there anything special it should do?' : 'What are the main things it has to do?')],
  ['detail', 'Details', b => !!detail(b), b => detail(b)[1] + ', plus the one thing a sharp developer would ask about exactly this idea (what could go wrong, who checks it, how it makes money)', b => detail(b)[2]],
  ['payments', 'Payments', b => is(b, 'web', 'app', 'saas') && (sells(b) || books(b) || is(b, 'saas') || has(b, 'member', 'course', 'ngo', 'church', 'jobs', 'school')), 'whether people pay on it, and how (M-Pesa, card, cash)', () => 'How would you like people to pay: M-Pesa, card, cash?'],
  ['delivery', 'Delivery', b => is(b, 'web', 'app') && sells(b), 'how orders reach customers: which areas, pickup or delivery', () => 'And how do orders get to people: delivery, pickup, or both? Which areas?'],
  ['pages', 'Pages', b => is(b, 'web'), 'how many pages they picture and which ones (suggest a few that suit them)', () => 'How many pages do you picture, and which ones? Home, About and Contact are the usual start.'],
  ['style', 'Colours and style', LOOK, 'their brand colours and the feeling they want', () => 'Which colours do you have in mind, and how should it feel: calm, bold, playful, elegant?'],
  ['inspo', 'Sites they admire', LOOK, 'any website, app or brand whose look they love', () => 'Is there a website or app whose look you love?'],
  ['content', 'Content ready', b => is(b, 'web', 'app', 'saas', 'digital', 'other'), 'whether they have a logo, photos and the words ready', () => 'Do you have a logo, photos and the words ready, or would you like help with those?'],
  ['domain', 'Domain', b => is(b, 'web', 'saas'), 'the web address they would like, such as yourname.co.ke', () => 'What web address would you like, something like yourname.co.ke?'],
  ['when', 'Launch', () => true, 'when they need it, and why if there is an event behind it', () => 'When would you like it ready?'],
  ['budget', 'Budget', () => true, 'whether they have a budget in mind or would like our advice', () => 'Do you have a budget in mind, or would you like our advice on that?'],
  ['note', 'Anything else', () => true, 'anything you haven’t asked that the team should know', () => 'Is there anything I haven’t asked that the team should know?'],
];
const EXTRA = ['category', 'company', 'site'], KEYS = ASK.map(a => a[0]).concat(EXTRA);
const BY = Object.fromEntries(ASK.map(a => [a[0], a]));
const str = (v, n) => String(v == null ? '' : Array.isArray(v) ? v.join(', ') : v).replace(/[ \t\r\n]+/g, ' ').trim().slice(0, n);
const CAP = { about: 1600, features: 900, detail: 700, note: 700, type: 60, category: 90, name: 60, company: 90 };
const EMPTY = /^(none|n\/?a|null|unknown|not (given|said|mentioned|provided|specified|yet known|yet)|unspecified|tbd|-+|\?+)\.?$/i;

/* the brief so far comes back from the visitor's browser, so nothing in it is trusted as it is */
function clean(x) {
  const b = { asked: {}, wrap: false }; x = x && typeof x === 'object' ? x : {};
  KEYS.forEach(k => { b[k] = str(x[k], CAP[k] || 300); });
  if (!NAMES.includes(b.type)) b.type = '';
  if (x.asked && typeof x.asked === 'object') KEYS.forEach(k => { const n = Number(x.asked[k]) || 0; if (n > 0) b.asked[k] = Math.min(9, n); });
  b.last = (Array.isArray(x.last) ? x.last : []).map(String).filter(k => BY[k] || k === 'contact').slice(0, 3);
  b.wrap = x.wrap === true; return b;
}
const typeName = v => { const k = str(v, 80).toLowerCase().replace(/^an? /, ''); return k ? NAMES.find(n => n.toLowerCase().replace(/^an? /, '') === k) || (TYPES.find(t => t.id === k) || {}).name || '' : ''; };
function learn(b, list, keepHonest) {
  (Array.isArray(list) ? list : []).slice(0, 20).forEach(o => {
    const k = o && String(o.key || ''); let v = o && str(o.value, CAP[k] || 300);
    if (!KEYS.includes(k) || k === 'name' || !v || EMPTY.test(v)) return;
    if (k === 'type') { v = typeName(v); if (!v) return; if (b.type && b.type !== v) b.category = ''; }
    else if (k !== 'budget') v = keepHonest(v);
    if (k === 'note' && /^(no(thing|ne|pe)?\b.{0,24}|that.?s (all|it).{0,12}|hapana.{0,12})$/i.test(v)) { b.asked.note = Math.max(1, b.asked.note || 0); return; }
    if (k === 'about' && VAGUE.test(v)) return;
    if (v) b[k] = v;
  });
  if (b.category && id(b)) { const c = b.category.toLowerCase(), t = TYPES.find(x => x.id === id(b)), m = t.cats.find(x => x.toLowerCase() === c); if (m) b.category = m === 'Something else' ? '' : m; }
  return b;
}
const applies = b => ASK.filter(a => a[2](b));
/* a question she has asked is behind her, answered or not: she never asks the same thing over and over */
const VAGUE = /^\W*(?:it.?s |its |it is |for |not |just )*(?:a|an|my|our|the|some)?\s*(?:small |new |personal )?(?:business|company|brand|organi[sz]ation|event|website|site|app|system|shop|project|idea|work|something else|something personal|personal|other)\W*$/i;
const open = (b, talkingBack) => (b.type ? applies(b) : ASK.slice(0, 3)).filter(a => !b[a[0]] && (a[0] === 'type' ? (b.asked.type || 0) < 3 : a[0] === 'about' ? (b.asked.about || 0) < 3 : (b.asked[a[0]] || 0) < (talkingBack && b.last.includes(a[0]) ? 2 : 1)));
const started = b => !!(b.type || b.about);
const own = (a, b) => a[4](b);
const what = (a, b) => (typeof a[3] === 'function' ? a[3](b) : a[3]);
const BASIC = /^(M-Pesa|Card payment|Customer accounts|Products with options|Cash on delivery|Contact form|Online menu|Sign up and login)/;
const ideas = b => [...new Set(groups(b).filter(g => g !== 'site').flatMap(g => [...G[g][1]]).concat(has(b, 'site') ? ['Contact form', 'WhatsApp chat button', 'Google Maps and directions', 'Blog or news', 'Several languages', 'I can edit it myself'] : []))].filter(x => !BASIC.test(x)).slice(0, 20);

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
/* the finished brief, line by line, with the same names as the Start a project page */
function rows(b) {
  const type = b.type ? cap(b.type.replace(/^An? /, '')) : 'New project';
  const v = { ...b, type: type + (b.category ? ' — ' + b.category : ''), features: b.features.split(/\s*[,;•]\s*/).filter(Boolean).map(cap).join(', ') };
  const out = applies(b).filter(a => a[0] !== 'name').map(a => [a[1], v[a[0]]]);
  out.splice(2, 0, ['Current website', b.site], ['Company', b.company]);
  const left = applies(b).filter(a => a[0] !== 'name' && a[0] !== 'note' && !b[a[0]]).map(a => a[1]);
  if (left.length) out.push(['Not answered yet', left.join(', ')]);
  return out.filter(x => x[1]);
}
/* when the AI can't be reached: work out the kind of project from their own words */
function guess(t) {
  const R = [[/\b(mt4|mt5|expert advisor|tradingview|pine ?script|trading (bot|system)|deriv)\b/i, 'trade'], [/\b(logo|re-?brand\w*|brand(ing)?|flyer|pitch deck|packaging|business cards?)\b/i, 'design'], [/\b(chat ?bot|ai|assistant|automat\w+|whats ?app bot)\b/i, 'ai'], [/\b(mobile app|android|iphone|ios|\bapp\b)/i, 'app'],
    [/\b(plugin|extension)\b/i, 'plugin'], [/\b(api|integrat\w+|daraja|etims)\b/i, 'api'], [/\b(saas|platform)\b/i, 'saas'], [/\b(fix|slow|hosting|maintenance|hacked|down)\b.*\b(site|website|system|app)\b/i, 'care'], [/\b(system|mfumo|dashboard|crm|pos|erp|inventory|payroll|software|portal)\b/i, 'dash'], [/\b(web ?-?site|site|web ?page|landing|shop|duka|store|portfolio|blog|sell|online)\b/i, 'web']];
  const h = R.find(r => r[0].test(t)); if (!h) return null;
  const c = h[1] === 'web' ? (/\b(shop|duka|store|sell|boutique|clothes|shoes)\b/i.test(t) ? 'Online store (e-commerce)' : /\b(restaurant|caf[eé]|food|bakery|cakes?)\b/i.test(t) ? 'Restaurant, café or food business' : /\b(salon|spa|barber)\b/i.test(t) ? 'Salon, spa or beauty business' : /\bschool\b/i.test(t) ? 'School, college or training centre' : '') : '';
  return { type: TYPES.find(x => x.id === h[1]).name, category: c };
}
/* "Wanjiku", "I'm Brian", "naitwa Achieng": a name, and not a greeting or the start of a request */
const NOTNAME = /^(hi+|hey+|hello+|yo|sasa|niaje|mambo|habari|jambo|good|i|im|i[’']?[md]|we|my|me|you|the|an?|yes|yeah|no|nope|ok(ay)?|sure|why|what|how|who|when|where|can|could|do|does|is|are|want|need|website|site|app|shop|store|system|just|please|help|looking|nataka|nina|niko|nauza|thanks?)$/i;
const looksName = t => { const w = String(t || '').trim().replace(/^\W*(?:(?:hi+|hey+|hello+)\W+)?(?:(?:i\s?[’']?\s?a?m|my name(?: is|[’']s)|it[’']?s|this is|call me|naitwa|jina langu ni|mimi ni)\s+)?/i, '').replace(/[.!,]+$/, '').split(/\s+/); return w.length <= 3 && w.every(x => /^[\p{L}][\p{L}’'.-]*$/u.test(x)) && !NOTNAME.test(w[0]) ? w.join(' ') : ''; };
/* questions with an obvious answer: caught here even when the AI writes one */
const HAVE = /\b(?:have|got|own|run|running|is there|exist\w*)\b.{0,30}\b(?:web ?site|site|app|shop|store|system|something|anything|one)\b.{0,30}\b(?:already|now|currently|running|yet|in place)\b|\balready (?:have|got|own|run)\b.{0,20}\b(?:web ?site|site|app|shop|store|system|something|one|existing)\b|\b(?:start\w*|build\w*) (?:from|fresh|it from) ?(?:zero|scratch|nothing|new)?\b|\b(?:brand )?new (?:site |website |app |one )?or (?:a |an )?(?:redesign|existing|upgrade|update|one you)|\bredesign\b.{0,30}\bor\b/i;
const obvious = (q, b) => (!b.stage && !b.site && !is(b, 'care') && HAVE.test(q) && !/address|domain|logo|photos|brand/i.test(q)) || sells(b) && (/\bwho (?:are|is|do|would|will|you)\b.{0,40}\b(sell\w*|customers?|buy\w*|for|audience)\b|\b(your|target|ideal) (?:customers?|audience|buyers?)\b.{0,12}\?|\bwho.{0,10}(it.?s|is it|is this) for\b/i.test(q) || /\b(should|can|able to|want)\b.{0,60}\b(browse|add (?:things |items )?to (?:a |the )?cart|buy|check ?out|pay (?:right|online|for)|create an? account|sign up)\b/i.test(q));
module.exports = { VAGUE, looksName, obvious, S, TYPES, NAMES, ASK, BY, KEYS, clean, learn, open, started, own, what, ideas, rows, guess, applies };
