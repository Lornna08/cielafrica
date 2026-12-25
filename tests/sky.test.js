/* Sky's saved answers and honesty checks — run with: node --test tests/sky.test.js */
const test = require('node:test'), assert = require('node:assert/strict');
const { facts } = require('../lib/sky/facts'), { saved, A } = require('../lib/sky/answers'), B = require('../lib/sky/brain'), Q = require('../lib/sky/ask');
const f = facts();
const CASES = `hi>hi|habari>hi|good evening>hi|I want an online shop>shop|I want to sell sneakers online>shop|I sell clothes on instagram and want a website>shop|I need a website>website|I need an app or a system>software|I’d like to make a photo book>photobook|wedding photo album>photobook|how much is a website>price|bei ngapi>price|what does an app cost>price|how long does it take>time|can you do it in 2 weeks? how fast>time|do you do m-pesa>mpesa|stk push integration>mpesa|etims invoicing>etims|kra integration>etims|I have a restaurant>restaurant|cafe menu with online orders>restaurant|school management system>school|clinic website>clinic|real estate website>realestate|I manage rentals>realestate|salon booking>booking|pos for my duka>pos|accounting software>accounting|crm for my sales team>crm|I'm a photographer>portfolio|website for our ngo>ngo|church website>ngo|sacco system>sacco|chama app>sacco|whatsapp bot for orders>whatsappbot|mt5 expert advisor>trading|can you build a chatbot>ai|I need a mobile app for android>mobile|I have an app idea>mobile|redesign my website>redesign|wordpress plugin>wordpress|buy a domain>domain|.co.ke domain>domain|can I talk to a person>person|what's your phone number>person|talk to lorna>person|how do I contact you>person|I want a refund>refund|where is my order>order|I haven't received my book>order|do I own the website>own|how do I pay>pay|do you offer support after launch>support|do you do hosting>hosting|show me your work>work|who are your clients>work|templates>template|who owns ciel>team|where are you located>team|are you a bot>bot|can you build me an assistant like you>likesky|I want a chatbot for my website>likesky|what can you do>services|thanks>thanks|just looking>looking|bold>style|blue elephants dance>none`.split('|').map(x => x.split('>'));
test('saved answers', () => { const wrong = CASES.filter(([q, id]) => saved(q, f).id !== id).map(([q, id]) => `${q}: ${saved(q, f).id}, not ${id}`); assert.deepEqual(wrong, []); });
test('cards are real and no saved answer has a price', () => { A.forEach(a => { a[3].forEach(id => assert.ok(f.cards[id], a[0] + ' ' + id)); const t = typeof a[2] === 'function' ? a[2](f) : a[2]; assert.equal(B.honest(t, ''), t.trim(), a[0]); assert.doesNotMatch(t, /undefined|\*|—|KES|start(s|ing) from/); }); });
test('Sky is never given a price', () => { assert.doesNotMatch(f.text, /KES|\d,\d{3}/); Object.values(f.cards).forEach(c => { assert.equal(c.price, undefined); assert.doesNotMatch(c.sub || '', /KES/); }); });
test('prices are taken out, their own budget may stay', () => { for (const t of ['It starts from KES 45,000.', 'About 25k should do it.', 'Yours would be 30,000 bob.', 'Sites cost 45,000 here.', 'From $300.']) assert.equal(B.honest(t + ' What do you sell?', ''), 'What do you sell?', t); assert.match(B.honest('The team will plan around your 80k.', 'my budget is 80,000'), /80k/); assert.match(B.honest('The team will plan around KES 80,000.', 'i have 80k'), /80,000/); assert.match(B.honest('We reply in 24 to 48 hours.', ''), /48/); });
test('no hinting at secret clients', () => { assert.match(B.clients('We start from KES 45,000. We don\'t share client names, but look at the Templates page. Shall we?'), /^We start from KES 45,000\. I don’t have client names.*yourself\. Shall we\?$/); });
test('nor when it says it cannot see them', () => { assert.doesNotMatch(B.clients("I can't make calls or see client names. WhatsApp us."), /see client/); });
test('mends line breaks in the AI reply', () => { assert.deepEqual(B.parse('```json\n{"reply":"One.\n\nTwo \\"ok\\".",\n"cards":["work",],}\n```'), { reply: 'One.\n\nTwo "ok".', cards: ['work'] }); });
test('her voice examples: no prices, real topics', () => { const { V } = require('../lib/sky/voice'); V.forEach(v => { assert.equal(B.honest(v[1], ''), v[1], v[0]); v[3].split(', ').filter(Boolean).forEach(k => assert.ok(Q.BY[k], k)); }); });
test('knows when they want a human', () => { ['Can I talk to a person?', 'what is your phone number', 'can I talk to a developer', 'I want to speak with your developer', 'how can i reach you'].forEach(t => assert.match(t, B.PERSON)); ['On WhatsApp', 'whatsapp. come on, a rough range', 'are you a real person?', 'they call'].forEach(t => assert.doesNotMatch(t, B.PERSON)); });
test('remembers a number or email exactly as typed, and spots a short one', () => {
  for (const [t, want] of [['Wambui, 0712 345 678', '0712 345 678'], ['call +254712345678 please', '+254712345678'], ['254 112 345 678', '254 112 345 678'], ['712345678', '712345678'], ['+44 7700 900123', '+44 7700 900123'], ['jo@mail.co.ke', 'jo@mail.co.ke'], ['071234567', ''], ['my budget is 150000', ''], ['order 20261222', ''], ['since 2019-2024', ''], ['80 pieces, 3 branches', '']]) assert.equal(B.contactIn(t).contact, want, t);
  for (const t of ['071234567', '0712 345', '25471234567']) assert.ok(B.tooShort(t), t);
  for (const t of ['0712 345 678', 'budget 150000', '80 pieces', '2am']) assert.ok(!B.tooShort(t), t);
  assert.equal(B.nameIn('Wambui', 'hi\nwambui here'), 'Wambui'); assert.equal(B.nameIn('Amina', 'wambui'), '');
});
const real = global.fetch, ask = async (ai, req) => { global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ reply: '', question: '', asking: [], next: [], learned: [], cards: [], wrap: false, ...ai }) } }] }) }); try { return await B.reply({ token: 't', page: '/', ...req, lines: req.say.map(x => ({ me: true, text: x })) }); } finally { global.fetch = real; } };
const L = o => Object.entries(o).map(([key, value]) => ({ key, value }));
const SHOP = { type: 'A website', category: 'Online store (e-commerce)', about: 'Boutique in Westlands.', name: 'Achieng', stage: 'New', features: 'Cart, Order tracking', detail: '60 products in sizes', payments: 'M-Pesa', delivery: 'Nairobi', pages: '5', style: 'Green, calm', inspo: 'Zara', content: 'Has photos', domain: 'Wants achieng.co.ke', when: 'March', budget: 'Wants advice' };
test('every kind of project gets its own questions', () => {
  const keys = (type, category = '') => Q.applies(Q.clean({ type, category })).map(a => a[0]);
  assert.deepEqual(keys('A website', 'Online store (e-commerce)'), ['name', 'type', 'about', 'features', 'detail', 'payments', 'delivery', 'pages', 'style', 'inspo', 'content', 'domain', 'when', 'budget', 'note']);
  assert.ok(!keys('A trading system').includes('pages') && keys('A trading system').includes('detail')); assert.ok(keys('A mobile app (Android and iPhone)').includes('style')); assert.ok(!keys('Hosting, fixes and support').includes('style'));
  Q.NAMES.forEach(n => Q.applies(Q.clean({ type: n })).forEach(a => { assert.match(Q.own(a, Q.clean({ type: n })), /[?.]$/); assert.ok(Q.what(a, Q.clean({ type: n }))); }));
});
test('asks what is missing, keeps what she learns, sends only when it is all there', async () => {
  let r = await ask({ reply: 'Love it.', question: 'What’s your name?', asking: ['name'], learned: L({ type: 'A website', category: 'Online store (e-commerce)', about: 'Boutique in Westlands.', budget: 'unknown' }) }, { say: ['online shop for my boutique in Westlands'] });
  assert.equal(r.brief.type, 'A website'); assert.equal(r.brief.budget, ''); assert.equal(r.lead, null); assert.match(r.text, /name\?$/); assert.deepEqual(r.brief.last, ['name']);
  r = await ask({ reply: 'The team has it. Nice colours.', question: 'Best number?', asking: ['contact'] }, { say: ['boutique', 'Achieng', 'green'], brief: { ...SHOP, style: '' , asked: { style: 1 } } });
  assert.doesNotMatch(r.text, /team has/); assert.match(r.text, /haven’t asked/, 'asks the last question before the number'); assert.equal(r.lead, null);
  r = await ask({ reply: 'Okay.' }, { say: ['boutique', 'Achieng', 'nothing else'], brief: { ...SHOP, asked: { note: 1 }, last: ['note'] } });
  assert.match(r.text, /That’s everything I need, Achieng\..*number or email/s); assert.equal(r.lead, null);
  r = await ask({ reply: 'Thanks.' }, { say: ['boutique', 'Achieng', '071234567'], brief: { ...SHOP, asked: { note: 1 } } }); assert.match(r.text, /short/); assert.equal(r.lead, null);
  r = await ask({ reply: 'Thanks.' }, { say: ['boutique', 'Achieng', '0712 345 678'], brief: { ...SHOP, asked: { note: 1 } } });
  assert.match(r.text, /^All done, Achieng!/); assert.equal(r.lead.contact, '0712 345 678');
  const m = Object.fromEntries(r.lead.rows); assert.equal(m['Looking for'], 'Website — Online store (e-commerce)'); assert.equal(m['Must-haves'], 'Cart, Order tracking'); assert.equal(m['Colours and style'], 'Green, calm'); assert.equal(m['Not answered yet'], undefined);
  r = await ask({ reply: 'Sure.', learned: L({ about: 'x' }) }, { say: ['boutique', 'Achieng 0712345678', 'thanks'], brief: SHOP, sent: true }); assert.equal(r.lead, null); assert.equal(r.brief.about, SHOP.about);
});
test('comes back once to a question they skipped', async () => {
  const say = ['an app', 'deposit by mpesa'], start = { type: 'A mobile app (Android and iPhone)', about: 'Tool sharing', name: '', asked: { name: 1, style: 1 }, last: ['style'] };
  let r = await ask({ reply: 'Good call.', question: 'What’s new here?', asking: ['stage'], learned: L({ payments: 'M-Pesa deposit' }) }, { say, brief: start });
  assert.ok(Q.open(r.brief).some(a => a[0] === 'style'));
  r = await ask({ reply: 'Good call.', question: 'What’s new here?', asking: ['stage'], learned: L({ payments: 'M-Pesa' }) }, { say, brief: { ...r.brief, asked: { ...r.brief.asked, style: r.brief.asked.style + 1 }, last: ['style'] } });
  assert.ok(!Q.open(r.brief).some(a => a[0] === 'style'));
});
test('in a hurry: straight to the number, and the brief says what is missing', async () => {
  const r = await ask({ reply: 'No problem.', wrap: true }, { say: ['shop for my boutique', 'Achieng', 'just call me 0712 345 678'], brief: { type: 'A website', category: 'Online store (e-commerce)', about: 'Boutique.', name: 'Achieng' } });
  assert.ok(r.lead); assert.match(Object.fromEntries(r.lead.rows)['Not answered yet'], /Colours and style/);
});
test('an order problem is not a project; Swahili gets Swahili', async () => {
  for (const t of ["my photo book hasn't arrived, I'm Mercy, 0700 000 002", 'where is my order', 'I paid but it did not come', 'I want a refund for my order', 'the book came damaged, wrong cover, book is damaged']) assert.match(t, B.TROUBLE, t);
  for (const t of ['people should order online and pay with M-Pesa', 'I sell books and want an online shop', 'customers order on WhatsApp', 'I’d like to make a photo book', 'they should book a table and pay a deposit']) assert.doesNotMatch(t, B.TROUBLE, t);
  let r = await ask({ reply: 'I’m so sorry. Send the team your order reference.', learned: L({ about: 'Photo book has not arrived.' }) }, { say: ["my photo book hasn't arrived, I'm Mercy, 0700 000 002"] });
  assert.equal(r.lead, null); assert.match(r.text, /sorry/); assert.deepEqual(r.cards.map(c => c.id), ['whatsapp', 'email']); assert.equal(r.brief.about, '');
  r = await ask({ reply: 'Asante.' }, { say: ['nataka duka la nguo', 'naitwa Achieng', 'nambari yangu 0700 000 001'], brief: { ...SHOP, asked: { note: 1 } } }); assert.match(r.text, /^Tayari, Achieng!/);
});
test('never asks what they are making twice', async () => {
  const start = { name: 'Zuri', asked: { name: 1, type: 1 }, last: ['type'] };
  let r = await ask({ reply: 'Vintage jackets never miss.', question: 'What kind of website are you thinking of?', asking: ['type'] }, { say: ['Zuri', 'a website for my thrift store, I sell vintage jackets'], brief: start });
  assert.equal(r.brief.type, 'A website'); assert.equal(r.brief.category, 'Online store (e-commerce)'); assert.doesNotMatch(r.text, /What kind of website/); assert.ok(!r.next.includes('A mobile app'));
  for (const [t, n] of [['A website', 'A website'], ['An online shop', 'A website'], ['A mobile app', 'A mobile app (Android and iPhone)'], ['A business system', 'A web app or work dashboard'], ['An AI assistant', 'AI or automation'], ['Something else', 'Something else'], ['Duka la mtandaoni', 'A website'], ['App ya simu', 'A mobile app (Android and iPhone)'], ['Mfumo wa biashara', 'A web app or work dashboard']]) { r = await ask({ reply: 'Okay.', question: 'What are we making?', asking: ['type'] }, { say: ['Zuri', t], brief: start }); assert.equal(r.brief.type, n, t); assert.doesNotMatch(r.text, /What are we making/); }
});
test('after the name: the same question with the choices, whatever the AI wrote', async () => {
  const r = await ask({ reply: 'Hey Zuri!', question: 'What can I help you make today?', asking: [] }, { say: ['Zuri'], brief: { asked: { name: 1 }, last: ['name'] } });
  assert.equal(r.text, 'Nice to meet you, Zuri.\n\nSo, what are we making?'); assert.equal(r.next.length, 6);
});
test('no cheering, no repeating: Lorna’s own chat', () => {
  for (const [said, reply] of [['An online shop', 'Love it.'], ['Clothes', 'Clothes! Always a good one.'], ['Female clothes mostly… selling to customers of course', 'Got it, female clothing. Always a good market for something fresh.'], ['Need a brand new site', "Okay, a brand new site it is! That's always exciting."], ['yes, and mpesa. black and cream, very 90s', 'M-Pesa, nice. Black and cream with a 90s vibe sounds super cool for vintage jackets.'], ['a website for my thrift store', 'Okay, I love this! Vintage jackets are always a win.'], ['about 50', 'Got it.'], ['Kilimani', "That's a great idea!"]]) assert.equal(B.plainly(reply, said, false), '', reply);
  assert.equal(B.plainly('Great! Add a size guide from day one, it cuts most of the “will this fit me?” messages.', 'about 50 pieces', false), 'Add a size guide from day one, it cuts most of the “will this fit me?” messages.');
  assert.equal(B.plainly('Great question! Yes, each jacket is listed once and goes when it’s bought.', 'can two people buy the same jacket?', true), 'Yes, each jacket is listed once and goes when it’s bought.');
  assert.equal(B.plainly('Yes, absolutely!', 'can you?', true), 'Yes, absolutely.');
});
test('nothing obvious: a shop is never asked who it sells to, or whether people should buy', () => {
  const b = Q.clean({ type: 'A website', category: 'Online store (e-commerce)' }), of = k => Q.ASK.find(a => a[0] === k);
  assert.equal(Q.own(of('about'), b), 'What do you sell?'); assert.match(Q.what(of('about'), b), /never ask who buys/); assert.match(Q.what(of('features'), b), /never ask about those/); assert.doesNotMatch(Q.own(of('features'), b), /browse|pay/);
});
test('a website is not always a business', () => {
  const b = Q.clean({ type: 'A website' }), of = Q.ASK.find(a => a[0] === 'about'); assert.equal(Q.own(of, b), 'What’s the website for?'); assert.match(Q.what(of, b), /never assume/);
  for (const t of ['My business', 'a business', 'an event', 'Something personal', 'for my company']) { assert.match(t, Q.VAGUE); assert.equal(Q.learn(Q.clean({}), [{ key: 'about', value: t }], x => x).about, '', t); }
  for (const t of ['a salon in Thika', 'my wedding in April', 'church']) assert.doesNotMatch(t, Q.VAGUE);
});
test('she never asks if they already have what they came to ask for', async () => {
  const b = Q.clean({ type: 'A website', about: 'A wedding.' }); assert.ok(!Q.open(b).some(a => a[0] === 'stage'));
  for (const q of ['Do you have a website already, or are we starting from zero?', 'Is there something running already?', 'Do you already have a site?', 'Is this a new website or a redesign?', 'Are we starting from scratch?', 'Do you currently have an app, or is this new? Do you have one already?']) assert.ok(Q.obvious(q, b), q);
  for (const q of ['Do you have a logo, photos and the words ready?', 'What would you like guests to do on the site?', 'When would you like it ready?', 'Which colours do you have in mind?']) assert.ok(!Q.obvious(q, b), q);
  assert.ok(!Q.obvious('What’s wrong with the site you have now?', Q.clean({ ...b, stage: 'A redesign' })));
  for (const t of ['It’s not a business', 'not a business', 'just a website']) assert.match(t, Q.VAGUE);
  const r = await ask({ reply: 'Okay.', question: 'Do you have a website already, or are we starting from zero?', asking: ['stage'], learned: [] }, { say: ['Lorna', 'A website', 'It’s not a business'], brief: { type: 'A website', name: 'Lorna', asked: { about: 1 }, last: ['about'] } });
  assert.match(r.text, /What’s the website for\?$/); assert.equal(r.brief.about, '');
});
test('obvious questions are swapped, clear ones stay', async () => {
  const b = Q.clean({ type: 'A website', category: 'Online store (e-commerce)', about: 'Women’s clothes.' });
  for (const q of ['Who are you selling to, and what kind of clothes are they?', 'What do you sell, and who are your customers?', 'What should customers be able to do on it? Like, browse clothes, create an account, pay right away?', 'Like, can they just browse, or should they be able to add things to a cart and pay?', 'What do you sell, and who is it for?']) assert.ok(Q.obvious(q, b), q);
  for (const q of ['Roughly how many pieces would you start with?', 'M-Pesa only, or cards too?', 'Where do you deliver, and can people pick up?', 'How would you like people to pay: M-Pesa, card, cash?', 'What web address would you like, something like yourname.co.ke?', 'Anything extra you want on it, like order tracking, discount codes or a size guide?']) assert.ok(!Q.obvious(q, b), q);
  assert.ok(!Q.obvious('What does it do, and who is it for?', Q.clean({ type: 'A mobile app (Android and iPhone)' })));
  const start = { type: 'A website', category: 'Online store (e-commerce)', about: 'Women’s clothes.', name: 'Lorna', stage: 'New', asked: { stage: 1 }, last: ['stage'] };
  const r = await ask({ reply: '', question: 'What should customers be able to do on it? Like, browse clothes, create an account, pay right away?', asking: ['features'], next: ['Browse and buy', 'Create account'] }, { say: ['Lorna', 'Need a brand new site'], brief: start });
  assert.equal(r.text, 'Anything extra you want on it, like order tracking, discount codes or a size guide?'); assert.ok(!r.next.includes('Create account'));
  assert.ok(!Q.ideas(b).some(x => /accounts|M-Pesa/.test(x)));
});
test('most replies are just the next question', async () => {
  const start = { type: 'A website', category: 'Online store (e-commerce)', about: 'Women’s clothes.', name: 'Lorna', asked: { stage: 1 }, last: ['stage'] };
  let r = await ask({ reply: "Okay, a brand new site it is! That's always exciting.", question: 'Awesome! Roughly how many pieces would you start with?', asking: ['detail'], learned: L({ stage: 'New' }) }, { say: ['Lorna', 'Need a brand new site'], brief: start });
  assert.equal(r.text, 'Roughly how many pieces would you start with?');
  r = await ask({ reply: 'Nice.', question: 'Is there a site whose look you love?', asking: ['inspo'], next: ['A fashion brand', 'A magazine'] }, { say: ['Lorna', 'pink'], brief: start }); assert.deepEqual(r.next, []);
});
test('the name comes first, and a request is never taken for a name', async () => {
  for (const [t, n] of [['Wanjiku', 'Wanjiku'], ["I'm Brian", 'Brian'], ['i am Lorna Matu', 'Lorna Matu'], ['Hi, my name is Amina.', 'Amina'], ['naitwa Achieng', 'Achieng'], ['hi', ''], ['I want a website', ''], ['I’d like an app', ''], ['a website', ''], ['why?', ''], ['0712 345 678', '']]) assert.equal(Q.looksName(t), n, t);
  const start = { asked: { name: 1 }, last: ['name'] };
  let r = await B.reply({ lines: [{ me: true, text: 'Wanjiku' }], brief: start, page: '/' }); assert.equal(r.brief.name, 'Wanjiku'); assert.match(r.text, /Nice to meet you, Wanjiku\.\n\nSo, what are we making\?$/); assert.ok(r.next.includes('A mobile app'));
  r = await B.reply({ lines: [{ me: true, text: 'I want a website for my salon in Thika' }], brief: start, page: '/' }); assert.equal(r.brief.name, ''); assert.match(r.text, /your name\?$/);
  r = await ask({ reply: 'Lovely to meet you!', question: 'What are we making?', asking: ['type'] }, { say: ['Wanjiku'], brief: start }); assert.equal(r.brief.name, 'Wanjiku'); assert.equal(r.next.length, 6);
});
test('without the AI she still asks everything and writes the brief', async () => {
  const lines = []; let brief = { asked: { name: 1 }, last: ['name'] }, r;
  for (const t of ['Wanjiku', 'A website', 'a salon in Thika for busy women', 'booking and a gallery', '4 stylists, with a deposit', 'mpesa', 'home, services, gallery', 'pink and gold', 'no idea', 'I have photos', 'glow.co.ke', 'March', 'your advice', 'that is all', '0712 345 678']) { lines.push({ me: true, text: t }); r = await B.reply({ lines, brief, page: '/' }); brief = JSON.parse(JSON.stringify(r.brief)); lines.push({ text: r.text }); }
  assert.ok(r.lead, r.text); const m = Object.fromEntries(r.lead.rows); assert.equal(r.lead.name, 'Wanjiku'); assert.equal(m['Colours and style'], 'pink and gold'); assert.equal(m.Launch, 'March'); assert.equal(m['Not answered yet'], undefined);
});
test('meetings, payments, NDAs, partners, jobs, trust, files, existing projects', () => {
  const C = [['Can we meet?', 'meet'], ['where is your office', 'meet'], ['do you sign NDAs', 'nda'], ['are you hiring?', 'jobs'], ['I want to partner with you', 'partner'], ['is this legit?', 'legit'], ['can I send you my logo', 'files'], ['how far is my website?', 'status'], ['can I pay from the UK by bank transfer', 'pay'], ['why not use wix', 'wix'], ['can I edit it myself', 'edit'], ['is hosting monthly?', 'hosting']];
  assert.deepEqual(C.filter(([q, id]) => saved(q, f).id !== id).map(([q, id]) => `${q}: ${saved(q, f).id}, not ${id}`), []);
  A.forEach(a => { const t = typeof a[2] === 'function' ? a[2](f) : a[2]; assert.doesNotMatch(t, /\boffice\b|no office/i, a[0]); });
  ['how far is my website?', 'what is the status of our project', 'is my site ready?', 'any update on my app'].forEach(t => assert.match(t, B.STATUS));
  ['my shop is still on Instagram', 'I want my website ready when school opens', 'my website should be done by March'].forEach(t => assert.doesNotMatch(t, B.STATUS));
  ['can I send you my logo', 'where do I upload the photos?'].forEach(t => assert.match(t, B.FILES));
  ['customers should upload photos', 'I want to show photos of my products'].forEach(t => assert.doesNotMatch(t, B.FILES));
});
