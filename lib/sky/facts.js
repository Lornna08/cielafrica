/* ============================================================
   SKY — what she knows. Read from the site's own files, so a price
   or template changed in Ciel Admin is what Sky says next.
   ============================================================ */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const WA = '254117959105', PHONE = '+254 117 959 105', PHONE2 = '+254 706 549 703', EMAIL = 'hello@cielafrica.com';

const read = f => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } };
function data(f) {
  const w = {}; w.window = w;
  try { vm.runInNewContext(read(f), w, { timeout: 500 }); } catch (e) { console.error('sky facts', f, e.message); }
  return w.CIEL || {};
}
const money = n => 'KES ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const clean = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const slug = s => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const abs = u => (!u ? '' : /^https?:|^\//.test(u) ? u : '/' + u);

let memo = null;
function facts() {
  if (memo) return memo;
  const T = (data('data/templates.js').templates || []).filter(t => t && t.name);
  const P = (data('data/products.js').products || []).filter(p => p && p.name && p.id !== 'prd-test' && !p.expires && !/\btest\b/i.test(p.name));
  const S = [];
  read('services.html').replace(/<span class="svc__n">([\s\S]*?)<\/span><span class="svc__d">([\s\S]*?)<\/span>/g, (m, n, d) => {
    const price = clean((d.match(/<strong[^>]*>([\s\S]*?)<\/strong>/) || [])[1]);
    S.push({ id: 'svc-' + slug(n), name: clean(n), desc: clean(d.replace(/<strong[\s\S]*$/, '')), price });
    return m;
  });
  const cards = {};
  T.forEach(t => {
    const live = t.demo || t.link;
    cards[t.id] = { id: t.id, kind: 'template', title: t.name, sub: t.category, price: t.price ? 'from ' + money(t.price) : 'Price on request', img: abs(t.image),
      href: live ? abs(live) : '/quote?template=' + encodeURIComponent(t.name), cta: live ? 'Try it live' : 'Make it mine' };
  });
  P.forEach(p => { cards[p.id] = { id: p.id, kind: 'product', title: p.name, sub: p.category, price: p.price ? money(p.price) : '', href: '/products', cta: 'See it' }; });
  S.forEach(s => { cards[s.id] = { id: s.id, kind: 'service', title: s.name, sub: 'Service', price: s.price, href: '/services', cta: 'See services' }; });
  Object.assign(cards, {
    photobooks: { id: 'photobooks', kind: 'page', title: 'Ciel Photo Books', sub: 'A4 hardcover, printed in Kenya', href: '/photobooks', cta: 'Start a book' },
    domains: { id: 'domains', kind: 'page', title: 'Find your domain', sub: '.com, .co.ke, .ke, .africa', href: '/domains', cta: 'Search names' },
    templates: { id: 'templates', kind: 'page', title: 'All templates', sub: T.length + ' designs to start from', href: '/templates', cta: 'Browse' },
    products: { id: 'products', kind: 'page', title: 'Ready-made products', sub: 'M-Pesa, eTIMS, POS and more', href: '/products', cta: 'Browse' },
    work: { id: 'work', kind: 'page', title: 'Our work', sub: 'Designs and concept systems', href: '/work', cta: 'Have a look' },
    services: { id: 'services', kind: 'page', title: 'Services and prices', sub: 'Every starting price', href: '/services', cta: 'See prices' },
    quote: { id: 'quote', kind: 'page', title: 'Start a project', sub: 'The full project form', href: '/quote', cta: 'Open the form' },
    whatsapp: { id: 'whatsapp', kind: 'contact', title: 'WhatsApp us', sub: PHONE, href: 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Ciel Africa, I was chatting with Sky and I have a question.'), cta: 'Open WhatsApp' },
    email: { id: 'email', kind: 'contact', title: 'Email us', sub: EMAIL, href: 'mailto:' + EMAIL, cta: 'Send an email' },
  });

  // photo book prices, from the same file the checkout uses
  let pb = '';
  try {
    const m = { exports: {} }; new Function('module', 'exports', read('data/photobooks.js'))(m, m.exports);
    const b = (m.exports.book || (m.exports.PB || {}).book), t = b && b.price && b.price.tiers;
    if (t) pb = Object.keys(t).map(n => n + ' pages ' + money(t[n])).join(', ');
  } catch (e) { /* no prices: Sky points to the page */ }

  const prices = new Set();
  const addN = s => String(s || '').replace(/\d[\d,]*/g, n => { prices.add(Number(n.replace(/,/g, ''))); return n; });
  T.forEach(t => t.price && prices.add(t.price)); P.forEach(p => p.price && prices.add(p.price)); S.forEach(s => addN(s.price)); addN(pb);

  const text = [
    'THE STUDIO\nCiel Africa is a software engineering and digital product studio in Nairobi, Kenya, founded and led by Lorna Matu (Founder, Lead Developer, Creative Director). Team: Tariq Mbugua (software development), Naya O (3D, motion and visual design), Zawadi J (data engineering and systems integration: M-Pesa/Daraja, SMS, KRA eTIMS). One team from first sketch to launch and support. Seven years of design experience.',
    'HOW A BUILD GOES\n1 Discover (week 1-2): we map how the work and money move, then send a written plan, timeline and fixed quote. 2 Design (week 2-4): a clickable prototype you try before production code. 3 Build: working software on a private staging link, with a demo every Friday. 4 Launch and support: we deploy, train your team, monitor and back up. These are typical stages, not a promise for every project: the exact timeline is in the proposal. Templates are quicker, because the design exists already.',
    'SERVICES (starting prices; the final price is in the written proposal)\n' + S.map(s => `[${s.id}] ${s.name}: ${s.desc} ${s.price}`).join('\n'),
    'TEMPLATES (one-time setup, customised to your brand, content and features, then launched and supported)\n' + T.map(t => `[${t.id}] ${t.name} (${t.category}; ${t.idealFor || ''}) ${t.price ? 'from ' + money(t.price) : 'price on request'}${t.demo || t.link ? '; can be tried live' : ''}${t.points && t.points.length ? '; has: ' + t.points.map(clean).join('; ') : ''}`).join('\n'),
    'READY-MADE PRODUCTS (delivered by email after payment)\n' + P.map(p => `[${p.id}] ${p.name}: ${money(p.price)}`).join('\n'),
    'PHOTO BOOKS [photobooks]\nPersonalised A4 hardcover photo books (21 x 29.7 cm), designed on your phone in about ten minutes, more than a hundred covers (travel, Kenya, weddings, couples, baby, family, pets). 24 to 100 pages.' + (pb ? ' Prices: ' + pb + ', plus delivery.' : '') + ' Printed and dispatched 24 to 48 hours after your pages reach us (longer in busy periods). Delivery options and charges show at checkout. Cancel free until printing starts; damaged or faulty books are reprinted or refunded if you tell us within 7 days.',
    'DOMAINS [domains]\n.com, .co.ke, .ke, .africa and more, paid by M-Pesa, registered in your name. First-year and renewal prices are side by side on the Domains page (never quote a domain price yourself). We can point it to a website and set up business email.',
    'PAYING, OWNING, REFUNDS\nM-Pesa on the website; we never see or ask for your PIN. Project payment stages are agreed in the proposal. On full payment you own the work (third-party parts keep their own licences). Digital products cannot be returned once delivered unless faulty and unfixable. A domain that cannot be registered is refunded in full. If a project is cancelled you pay for work done so far. Full policies: Terms and Refunds pages.',
    'WORK [work]\nThe Work page shows designs and concept systems (Meridian, Transit, Sokoni, Cortex, Cadence, Jacaranda). They are CONCEPTS that show what we build, not client projects. Never call them clients, and never give results or numbers for them.',
    `REACHING A PERSON\nWhatsApp or call ${PHONE} [whatsapp], also ${PHONE2}. Email ${EMAIL} [email]. We reply within a day. The project form [quote].`,
  ].join('\n\n');

  memo = { T, P, S, cards, prices, text, pb, WA, PHONE, EMAIL };
  return memo;
}
module.exports = { facts, money };
