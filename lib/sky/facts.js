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
  return Object.assign({ designs: w.CIEL_DESIGNS }, w.CIEL || {});
}
const clean = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const slug = s => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const abs = u => (!u ? '' : /^https?:|^\//.test(u) ? u : '/' + u);

let memo = null;
function facts() {
  if (memo) return memo;
  const T = (data('data/templates.js').templates || []).filter(t => t && t.name);
  const P = (data('data/products.js').products || []).filter(p => p && p.name && p.id !== 'prd-test' && !p.expires && !/\btest\b/i.test(p.name));
  const W = data('data/work.js'), D = (data('data/designs.js').designs || []).filter(d => d && d.name);
  const { TYPES } = require('./ask');
  const kinds = {}; D.forEach(d => { (kinds[d.cat] = kinds[d.cat] || new Set()).add(clean(d.line || d.name).toLowerCase()); });
  const how = []; read('about.html').replace(/<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g, (m, h, t) => { if (!/Lorna|Tariq|Naya|Zawadi/.test(h + t)) how.push(clean(h) + ' ' + clean(t)); return m; });
  const S = [];
  read('services.html').replace(/<span class="svc__n">([\s\S]*?)<\/span><span class="svc__d">([\s\S]*?)<\/span>/g, (m, n, d) => {
    const price = clean((d.match(/<strong[^>]*>([\s\S]*?)<\/strong>/) || [])[1]);
    S.push({ id: 'svc-' + slug(n), name: clean(n), desc: clean(d.replace(/<strong[\s\S]*$/, '')), price });
    return m;
  });
  const CLIP = { 'tpl-mokara': 'mokara', 'tpl-creme': 'creme', 'tpl-abali': 'abali', 'tpl-orbit': 'orbit', 'tpl-apex': 'apex', 'tpl-njia': 'njia', 'tpl-ember': 'ember', 'tpl-cielshop': 'cielshop', 'tpl-reside': 'reside', 'tpl-cledger': 'cledger' };
  const FILM = { reside: '/assets/img/home/reside-live-m.mp4', cledger: '/assets/img/home/cledger-live-m.mp4' };
  const cards = {};
  T.forEach(t => {
    const live = t.demo || t.link;
    cards[t.id] = { id: t.id, kind: 'template', title: t.name, sub: t.category, img: CLIP[t.id] ? '/assets/img/sky/' + CLIP[t.id] + '.webp' : abs(t.image), film: CLIP[t.id] ? FILM[CLIP[t.id]] || '/assets/img/sky/' + CLIP[t.id] + '.mp4' : '',
      href: live ? abs(live) : '/quote?template=' + encodeURIComponent(t.name), cta: live ? 'Open it' : 'I like this one' };
  });
  P.forEach(p => { cards[p.id] = { id: p.id, kind: 'product', title: p.name, sub: p.category, href: '/products', cta: 'See it' }; });
  S.forEach(s => { cards[s.id] = { id: s.id, kind: 'service', title: s.name, sub: 'Service', href: '/services', cta: 'See services' }; });
  Object.assign(cards, {
    photobooks: { id: 'photobooks', kind: 'page', title: 'Ciel Photo Books', sub: 'A4 hardcover, printed in Kenya', href: '/photobooks', cta: 'Start a book' },
    domains: { id: 'domains', kind: 'page', title: 'Find your domain', sub: '.com, .co.ke, .ke, .africa', href: '/domains', cta: 'Search names' },
    templates: { id: 'templates', kind: 'page', title: 'All templates', sub: T.length + ' designs to start from', href: '/templates', cta: 'Browse' },
    products: { id: 'products', kind: 'page', title: 'Ready-made products', sub: 'M-Pesa, eTIMS, POS and more', href: '/products', cta: 'Browse' },
    branding: { id: 'branding', kind: 'page', title: 'Branding', sub: 'Name, logo, socials and everything else', href: '/branding', cta: 'See the brands' },
    work: { id: 'work', kind: 'page', title: 'Our work', sub: 'Designs and concept systems', href: '/work', cta: 'Have a look' },
    services: { id: 'services', kind: 'page', title: 'Our services', sub: 'Everything we build', href: '/services', cta: 'Have a look' },
    quote: { id: 'quote', kind: 'page', title: 'Start a project', sub: 'The full project form', href: '/quote', cta: 'Open the form' },
    whatsapp: { id: 'whatsapp', kind: 'contact', title: 'WhatsApp us', sub: PHONE, href: 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Ciel Africa, I was chatting with Sky and I have a question.'), cta: 'Open WhatsApp' },
    email: { id: 'email', kind: 'contact', title: 'Email us', sub: EMAIL, href: 'mailto:' + EMAIL, cta: 'Send an email' },
  });

  const text = [
    'THE STUDIO\nCiel Africa is a software engineering and digital product studio in Nairobi, Kenya, founded and led by Lorna Matu (Founder, Lead Developer, Creative Director). Team: Tariq Mbugua (software development), Naya O (3D, motion and visual design), Zawadi J (data engineering and systems integration: M-Pesa/Daraja, SMS, KRA eTIMS). One team from first sketch to launch and support. Seven years of design experience.' + (how.length ? '\nHow we work: ' + how.join(' ') : ''),
    'CUSTOM WORK IS WHAT WE DO\nCiel can create anything people ask for. Almost everything is designed and built from scratch around the person’s own idea. This list is what people ask for most, not a limit:\n' + TYPES.filter(t => t.cats.length).map(t => t.name.replace(/^An? /, '') + ': ' + t.cats.filter(c => c !== 'Something else').join('; ')).join('\n'),
    'SERVICES\n' + S.map(s => `[${s.id}] ${s.name}: ${s.desc}`).join('\n'),
    'HOW A BUILD GOES\n1 Discover (week 1-2): we map how the work and money move, then send a written plan, timeline and fixed quote. 2 Design (week 2-4): a clickable prototype you try before production code. 3 Build: working software on a private staging link, with a demo every Friday. 4 Launch and support: we deploy, train your team, monitor and back up. These are typical stages, not a promise for every project: the exact timeline is in the proposal.',
    'WORK [work]\nThe Work page shows designs and concepts that show the range, not client projects. Never call them clients, and never give results or numbers for them. Concept systems: ' + (W.work || []).map(w => `${w.name} (${clean(w.short || w.category)})`).join('; ') + '.\nDesigns by kind: ' + Object.entries(kinds).map(([k, v]) => k + ': ' + [...v].slice(0, 9).join(', ')).join('. ') + '.',
    'TEMPLATES [templates]: ONE SHORTCUT, NOT WHAT WE’RE LIMITED TO\nReady designs for people who want something quicker. We still customise them to the brand, content and features, then launch and support them. Only bring them up if someone asks for examples, templates, something ready-made or something quick.\n' + T.map(t => `[${t.id}] ${t.name} (${t.category}; ${t.idealFor || ''})${t.demo || t.link ? ' can be tried live' : ''}`).join('\n'),
    'READY-MADE PRODUCTS (delivered by email after payment)\n' + P.map(p => `[${p.id}] ${p.name}`).join('\n'),
    'BRANDING [branding]\nCiel builds whole brands from the ground up, as well as single pieces: naming and tagline, logo and mark, colours and fonts, brand voice, social media (profile, post and story templates, launch posts), stationery (cards, letterheads, invoices, email signatures, company profiles), packaging and labels, signage and vehicle branding, uniforms and merch, pitch decks, brand guidelines, and the website or app in the same look. Steps: get to know the business, name options and two or three creative directions to choose from, design the identity with them, then roll it out with print-ready files they own. The Branding page shows four concept brands made to show the range (a bakery, a savings app, a skincare line and a delivery company), not clients.',
    'PHOTO BOOKS [photobooks]\nPersonalised A4 hardcover photo books (21 x 29.7 cm), designed on your phone in about ten minutes, more than a hundred covers (travel, Kenya, weddings, couples, baby, family, pets). 24 to 100 pages. The price by number of pages shows in the book designer before you order. Printed and dispatched 24 to 48 hours after your pages reach us (longer in busy periods). Delivery options and charges show at checkout. Cancel free until printing starts; damaged or faulty books are reprinted or refunded if you tell us within 7 days.',
    'DOMAINS [domains]\n.com, .co.ke, .ke, .africa and more, paid by M-Pesa, registered in your name. Prices show next to each name on the Domains page. We can point it to a website and set up business email.',
    'PAYING, OWNING, REFUNDS\nM-Pesa on the website; we never see or ask for your PIN. Project payment stages are agreed in the proposal. On full payment you own the work (third-party parts keep their own licences). Digital products cannot be returned once delivered unless faulty and unfixable. A domain that cannot be registered is refunded in full. If a project is cancelled you pay for work done so far. Full policies: Terms and Refunds pages.',
    'MEETING US\nMeetings can be arranged. Video calls (Google Meet, Zoom or WhatsApp) work for anyone, anywhere. In person: Nairobi, or elsewhere in Kenya; a place far from Nairobi may take a little planning, or start on video. The team sets the day and time with them [whatsapp].',
    'PAYING FOR A PROJECT\nM-Pesa, bank transfer, and international payments for clients outside Kenya. The payment stages are agreed in the proposal and the details are on the official invoice. For bank or international payments they talk to the team [whatsapp]. Ciel only takes payment through its official invoice or the checkout on this website, never to a personal number or to details someone sends in a message: if anyone asks for that, they should tell the team.',
    'NDAS AND CONTRACTS\nYes. We sign an NDA before they share the details if they would like one, and every project runs on a written proposal and agreement.',
    'AFTER IT GOES LIVE\nHosting, domain renewals and any running costs are set out in the proposal, so nothing comes as a surprise. We can build in a simple dashboard so they change words, photos and products themselves. Design changes are made on the clickable prototype, before the build; how many rounds, and how long fixes are free after launch, are agreed in the proposal. Ongoing support and updates are available [svc-maintenance-support].',
    'PARTNERSHIPS AND JOBS\nCiel is open to partnerships: agencies, resellers and businesses that want to work together. Ask what they have in mind, then give the cards whatsapp and email so they can talk to the founder. Ciel is not hiring at the moment, internships included.',
    'YOU, SKY\nYou were designed and built by Ciel Africa. Businesses can have an assistant like you on their own website: in their brand, with its own name and character, trained on their products and policies, answering at any hour, showing their products, and passing enquiries to their team. It comes under [svc-ai-automation].',
    'ARTICLES\nThe Insights page has short reads: ' + (W.insights || []).map(x => clean(x.title)).filter(Boolean).join('; ') + '.',
    'BESIDE THE BUILDING\nWe make the software and the design. For filming, photo shoots, or running someone’s social pages and adverts for them, say the team can confirm how they’d help.',
    `REACHING A PERSON\nWhatsApp or call ${PHONE} [whatsapp], also ${PHONE2}. Email ${EMAIL} [email]. We reply within a day.`,
  ].join('\n\n');

  memo = { T, P, S, cards, text, WA, PHONE, EMAIL };
  return memo;
}
module.exports = { facts };
