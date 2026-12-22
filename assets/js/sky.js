/* ============================================================
   SKY — Ciel Africa's AI guide (the part you see).
   Talks to /api/sky. The conversation and the brief stay in this
   tab until the visitor sends the brief to the studio.
   ============================================================ */
(function () {
  'use strict';
  if (window.__sky) return; window.__sky = 1;
  var V = '20261222a', KEY = 'ciel:sky', D = document, WA = '254117959105';
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = matchMedia('(max-width:640px)');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var st = { x: [], brief: {}, sent: false };
  try { var old = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (old && old.x) st = old; } catch (e) { }
  var keep = function () { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };

  // her mark: the Ciel bracket with a sun behind it
  var MARK = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="29.5" cy="17.5" r="6.5" fill="#FFF3DC"/><path d="M27 7.5 12.5 20 27 32.5" fill="none" stroke="#FF5A1F" stroke-width="6" stroke-linejoin="miter"/></svg>';
  var MARK2 = MARK.replace('#FF5A1F', '#fff').replace('#FFF3DC', '#FF5A1F');
  var X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  var FRESH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M4 20h16M6 16 16.5 5.5l3 3L9 19l-4 1z" /></svg>';
  var UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  var THINK = '<svg class="sky-think" viewBox="0 0 112 74" role="img" aria-label="Sky is thinking"><rect pathLength="1" x="2" y="2" width="108" height="70" rx="2"/><path pathLength="1" d="M2 14h108"/><path pathLength="1" class="o" d="M12 26h44"/><path pathLength="1" d="M12 35h30"/><rect pathLength="1" class="o" x="66" y="23" width="34" height="22"/><path pathLength="1" d="M12 56h24M44 56h24M76 56h24"/><path pathLength="1" d="M12 63h16M44 63h16M76 63h16"/></svg>';
  var STARTS = [
    ['An online shop', 'I want an online shop', '<path pathLength="1" d="M12 17h50l-4 27H16z"/><path pathLength="1" class="o" d="M26 17c0-9 4-13 11-13s11 4 11 13"/>'],
    ['A website', 'I need a website', '<rect pathLength="1" x="3" y="4" width="68" height="40"/><path pathLength="1" d="M3 13h68"/><path pathLength="1" class="o" d="M12 23h24M12 30h16"/><rect class="f" x="46" y="21" width="16" height="14"/>'],
    ['An app or system', 'I need an app or a system', '<rect pathLength="1" x="25" y="2" width="25" height="44" rx="3"/><path pathLength="1" class="o" d="M31 34v-6M37.500 34V20M44 34V14"/><path pathLength="1" d="M34 41h7"/>'],
    ['A photo book', 'I’d like to make a photo book', '<path pathLength="1" d="M37 10C30 5 18 5 6 8v34c12-3 24-3 31 2 7-5 19-5 31-2V8C56 5 44 5 37 10z"/><path pathLength="1" d="M37 10v34"/><path pathLength="1" class="o" d="m13 32 6-9 5 6 3-3 4 6"/>'],
  ];

  /* ---------- the bar ---------- */
  var css = D.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/sky.css?v=' + V; D.head.appendChild(css);
  var bar = D.createElement('button'); bar.type = 'button'; bar.className = 'sky-bar'; bar.setAttribute('aria-label', 'Ask Sky, Ciel’s AI guide');
  bar.innerHTML = '<span class="sky-bar__m">' + MARK + '</span><span class="sky-bar__t" aria-hidden="true"><span></span><i class="sky-cur"></i></span>';
  css.onload = function () { D.body.appendChild(bar); };
  var barT = bar.querySelector('.sky-bar__t span');
  var SAY = st.x.length ? ['Carry on with Sky'] : ['What are you building?', 'Half an idea is enough.', 'A shop? An app?'];
  (function type(n) {
    var s = SAY[n % SAY.length], i = 0;
    if (still || SAY.length < 2) { barT.textContent = s; return; }
    (function on() { if (D.hidden) return setTimeout(on, 1200); barT.textContent = s.slice(0, ++i); if (i < s.length) return setTimeout(on, 46);
      setTimeout(function off() { barT.textContent = s.slice(0, --i); if (i > 0) return setTimeout(off, 18); setTimeout(function () { type(n + 1); }, 350); }, n % SAY.length ? 2600 : 5200); })();
  })(0);
  // the bar folds to its mark while someone reads down the page, and opens again when they scroll back up
  var lastY = scrollY, quiet = /^\/(quote|contact|domains)/.test(location.pathname);
  if (quiet) bar.classList.add('small');
  addEventListener('scroll', function () { var y = scrollY; if (Math.abs(y - lastY) < 12) return; bar.classList.toggle('small', quiet || (y > lastY && y > 240)); lastY = y; }, { passive: true });
  bar.addEventListener('click', function () { open(); });

  /* ---------- the drawer ---------- */
  var box, dim, el = {}, busy = false, shut = null;
  function skyNow() {
    var h; try { h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' })); } catch (e) { h = new Date().getHours(); }
    var t = h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night';
    var k = t === 'night' ? ((h + 24 - 19) % 24) / 10 : (h - 5) / 14; // how far across the sky the sun (or moon) is
    return { t: t, hi: h < 5 ? 'Up late?' : h < 12 ? 'Good morning.' : h < 17 ? 'Good afternoon.' : 'Good evening.', x: 64 + k * 24, y: 70 - Math.sin(Math.PI * Math.min(1, Math.max(0, k))) * 20 };
  }
  function build() {
    var s = skyNow(), stars = '';
    if (s.t === 'night') for (var i = 0; i < 26; i++) stars += '<circle cx="' + (i * 97 % 480) + '" cy="' + (i * 53 % 120 + 6) + '" r="' + (i % 4 ? .8 : 1.4) + '" fill="#fff" opacity="' + (i % 3 ? .5 : .9) + '"/>';
    dim = D.createElement('div'); dim.className = 'sky-dim'; dim.addEventListener('click', close);
    box = D.createElement('section'); box.className = 'sky'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Sky, Ciel’s AI guide');
    box.innerHTML = '<header class="sky-top" data-t="' + s.t + '"><svg class="sky-air" viewBox="0 0 480 168" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' + stars +
      '<path class="cirrus" stroke-width="1.6" d="M250 96c40-9 70 4 112-6s60-8 96-4"/><path class="cirrus" stroke-width="1.1" d="M40 82c50-8 90 5 150-3"/><path class="cirrus" stroke-width="1.2" d="M300 126c44-6 84 3 150-5"/></svg>' +
      '<span class="sky-orb" style="left:' + s.x + '%;top:' + s.y + '%"></span><div class="sky-id">' + MARK2 + '<span>Sky<small>Ciel’s AI guide</small></span></div>' +
      '<div class="sky-act"><button type="button" data-fresh aria-label="Start a new page">' + FRESH + '</button><button type="button" data-shut aria-label="Close">' + X + '</button></div><p class="sky-hi">' + s.hi + '</p></header>' +
      '<div class="sky-body" role="log" aria-live="polite" tabindex="-1"></div>' +
      '<button type="button" class="sky-tab" hidden>Your brief<i aria-hidden="true"></i><span>Open</span></button>' +
      '<form class="sky-in"><textarea rows="1" maxlength="800" aria-label="Message to Sky" placeholder="Tell me the idea"></textarea><button type="submit" aria-label="Send" disabled>' + UP + '</button></form>' +
      '<div class="sky-brief" aria-label="Your brief"></div>';
    D.body.appendChild(dim); D.body.appendChild(box);
    ['body:.sky-body', 'tab:.sky-tab', 'form:.sky-in', 'msg:.sky-in textarea', 'go:.sky-in button', 'brief:.sky-brief'].forEach(function (k) { k = k.split(':'); el[k[0]] = box.querySelector(k[1]); });
    box.querySelector('[data-shut]').addEventListener('click', close);
    box.querySelector('[data-fresh]').addEventListener('click', function () { if (busy) return; st = { x: [], brief: {}, sent: false }; keep(); closeBrief(); paint(); });
    el.msg.addEventListener('input', grow);
    el.msg.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !phone.matches && !e.isComposing) { e.preventDefault(); submit(); } });
    el.form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    el.body.addEventListener('click', function (e) { var b = e.target.closest('[data-say]'); if (b) say(b.getAttribute('data-say')); });
    el.tab.addEventListener('click', openBrief);
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('on')) { if (el.brief.classList.contains('on')) closeBrief(); else close(); } });
    if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
    paint();
  }
  function open() {
    if (!box) build();
    clearTimeout(shut); void box.offsetWidth;
    box.classList.add('on'); dim.classList.add('on'); bar.classList.add('off');
    if (phone.matches) D.documentElement.style.overflow = 'hidden'; else setTimeout(function () { el.msg.focus(); }, 350);
    fit(); end();
  }
  function close() {
    box.classList.remove('on'); dim.classList.remove('on'); bar.classList.remove('off'); D.documentElement.style.overflow = '';
    el.msg.blur(); if (st.x.length) { SAY = ['Carry on with Sky']; }
    bar.focus({ preventScroll: true });
  }
  // phones: the sheet always ends exactly where the keyboard starts
  function fit() {
    if (!box || !phone.matches || !window.visualViewport) { if (box) box.style.height = box.style.bottom = ''; return; }
    var v = visualViewport, under = Math.max(0, innerHeight - v.offsetTop - v.height), kb = under > 90;
    box.style.bottom = kb ? under + 'px' : ''; box.style.height = kb ? Math.max(260, v.height - 10) + 'px' : '';
    if (kb) end();
  }
  function grow() { el.msg.style.height = '46px'; el.msg.style.height = Math.min(124, el.msg.scrollHeight) + 'px'; el.go.disabled = busy || !el.msg.value.trim(); }
  function submit() { var t = el.msg.value.trim(); if (!t || busy) return; el.msg.value = ''; grow(); say(t); }

  /* ---------- the conversation ---------- */
  var link = function (t) { return esc(t).replace(/([\w.+-]+@[\w-]+\.[a-z.]*[a-z])/gi, '<a href="mailto:$1">$1</a>').replace(/(\+254 ?\d{3} ?\d{3} ?\d{3})/g, function (n) { return '<a href="tel:' + n.replace(/ /g, '') + '">' + n + '</a>'; }); };
  function words(t, live) {
    var n = 0;
    return t.split(/\n{2,}/).map(function (p) { return '<p>' + (live && !still ? link(p).split(/( )(?![^<]*>)/).map(function (w) { return w === ' ' || !w ? w : /[<>]/.test(w) ? w : '<span class="w" style="display:inline-block;animation-delay:' + Math.min(1500, n++ * 26) + 'ms">' + w + '</span>'; }).join('') : link(p)) + '</p>'; }).join('');
  }
  function cards(cs) {
    if (!cs || !cs.length) return '';
    var out = function (c) { return /^https?:/.test(c.href) || c.cta === 'Try it live' ? ' target="_blank" rel="noopener"' : ''; };
    var pics = cs.filter(function (c) { return c.img; }), rows = cs.filter(function (c) { return !c.img; });
    return (pics.length ? '<div class="sky-shots">' + pics.map(function (c) { return '<a class="sky-shot" href="' + esc(c.href) + '"' + out(c) + '><i><img src="' + esc(c.img) + '" alt="" loading="lazy" decoding="async"></i><b>' + esc(c.title) + '</b><span>' + esc(c.price || c.sub) + '<em>' + esc(c.cta) + '</em></span></a>'; }).join('') + '</div>' : '') +
      (rows.length ? '<div class="sky-rows">' + rows.map(function (c) { return '<a class="sky-row" href="' + esc(c.href) + '"' + out(c) + '><b>' + esc(c.title) + '</b><span>' + esc([c.kind === 'service' || c.kind === 'product' ? '' : c.sub, c.price].filter(Boolean).join(', ')) + '</span><em>' + esc(c.cta) + '</em></a>'; }).join('') + '</div>' : '');
  }
  function next(ns) { return ns && ns.length ? '<div class="sky-next">' + ns.map(function (n, i) { return (i ? '<s>/</s>' : '') + '<button type="button" data-say="' + esc(n) + '"><u>' + esc(n) + '</u></button>'; }).join('') + '</div>' : ''; }
  function entry(x, lastOne, live) {
    return '<article class="sky-x">' + (x.q ? '<div class="sky-q">' + esc(x.q) + '</div>' : '') + '<div class="sky-a">' + (x.a ? words(x.a, live) + cards(x.cards) + (lastOne ? next(x.next) : '') : THINK) + '</div></article>';
  }
  function paint(live) {
    box.classList.toggle('talk', st.x.length > 0);
    el.body.innerHTML = st.x.length ? st.x.map(function (x, i) { return entry(x, i === st.x.length - 1, live && i === st.x.length - 1); }).join('') :
      '<p class="sky-lead">Tell me the idea, even if it’s only half of one. I’ll help you shape it and show you what it could look like.</p><div class="sky-starts">' +
      STARTS.map(function (s) { return '<button type="button" data-say="' + esc(s[1]) + '"><svg viewBox="0 0 74 48" aria-hidden="true">' + s[2] + '</svg>' + esc(s[0]) + '</button>'; }).join('') + '</div>';
    var b = st.brief, on = ['what', 'features', 'style', 'timing', 'contact'].map(function (k) { return b[k] ? 1 : 0; });
    el.tab.hidden = !b.what || !st.x.length;
    el.tab.innerHTML = (st.sent ? 'Brief sent' : 'Your brief') + '<i aria-hidden="true">' + on.map(function (o) { return '<u' + (o ? ' class="y"' : '') + '></u>'; }).join('') + '</i><span>' + (st.sent ? 'View' : 'Open') + '</span>';
  }
  // bring the newest question to the top of the page, so the reply reads from its first line
  function end() { var a = el.body && el.body.querySelectorAll('.sky-x'); if (a && a.length) el.body.scrollTop = a[a.length - 1].offsetTop - el.body.offsetTop - 14; }
  function say(text) {
    if (busy || !text) return;
    busy = true; st.x.push({ q: text }); paint(); end(); el.go.disabled = true;
    var t0 = Date.now(), lines = [];
    st.x.forEach(function (x) { lines.push({ me: true, text: x.q }); if (x.a && !x.bad) lines.push({ text: x.a }); });
    var ctl = window.AbortController ? new AbortController() : null, late = setTimeout(function () { if (ctl) ctl.abort(); }, 24000);
    fetch('/api/sky', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl ? ctl.signal : undefined, body: JSON.stringify({ lines: lines.slice(-16), brief: st.brief, page: location.pathname, seen: [].concat.apply([], st.x.map(function (x) { return (x.cards || []).map(function (c) { return c.id; }); })).filter(Boolean) }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); return j; }); })
      .then(function (j) { return new Promise(function (ok) { setTimeout(function () { ok(j); }, Math.max(0, 1100 - (Date.now() - t0))); }); })
      .then(function (j) { var x = st.x[st.x.length - 1]; x.a = j.text; x.cards = j.cards; x.next = j.next; if (!st.sent) st.brief = j.brief || st.brief; })
      .catch(function (e) { var x = st.x[st.x.length - 1]; x.bad = 1; x.a = e && e.message && !/fetch|abort|json|token|load|network/i.test(e.message) ? e.message : 'I lost the connection for a moment. Try that again, or WhatsApp the studio.'; x.cards = [{ kind: 'contact', title: 'WhatsApp the studio', sub: '+254 117 959 105', href: 'https://wa.me/' + WA, cta: 'Open WhatsApp' }]; x.next = [x.q.slice(0, 60)]; })
      .then(function () { clearTimeout(late); busy = false; keep(); paint(true); end(); el.go.disabled = !el.msg.value.trim(); });
  }

  /* ---------- the brief ---------- */
  var F = [['what', 'What you’re building', 2], ['features', 'Must-haves', 2], ['style', 'Look and feel'], ['timing', 'When you need it'], ['budget', 'Budget, if you have one in mind'], ['name', 'Your name', 0, 'name'], ['contact', 'Phone or email', 0, 'on']];
  function openBrief() {
    var b = st.brief;
    el.brief.innerHTML = '<div class="sky-bh">' + (st.sent ? 'Your brief' : 'Your brief so far') + '<button type="button" data-back aria-label="Back to Sky">' + X + '</button></div><form class="sky-bf" novalidate>' +
      F.map(function (f) { return '<label>' + f[1] + (f[2] ? '<textarea rows="' + f[2] + '" name="' + f[0] + '">' + esc(b[f[0]]) + '</textarea>' : '<input name="' + f[0] + '" value="' + esc(b[f[0]]) + '" autocomplete="' + (f[3] || 'off') + '">') + '</label>'; }).join('') +
      '<p class="sky-er" role="alert" hidden></p>' + (st.sent ? '<p style="padding-top:18px">It’s with the studio. We’ll get back to you within a day.</p>' : '<div class="sky-go"><button type="submit" class="sky-send1">Send to the studio</button><a class="sky-wa" target="_blank" rel="noopener">WhatsApp</a></div>') + '</form>';
    var fm = el.brief.querySelector('form'), er = el.brief.querySelector('.sky-er');
    var bad = function (t) { er.textContent = t; er.hidden = !t; if (t) er.scrollIntoView({ block: 'nearest' }); };
    el.brief.querySelector('[data-back]').onclick = closeBrief;
    fm.addEventListener('input', function () { if (st.sent) return; F.forEach(function (f) { st.brief[f[0]] = fm.elements[f[0]].value; }); keep(); setWa(); bad(''); });
    var wa = el.brief.querySelector('.sky-wa');
    var setWa = function () { if (wa) wa.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Ciel Africa! Here’s my project, put together with Sky:\n\n' + F.filter(function (f) { return (st.brief[f[0]] || '').trim(); }).map(function (f) { return f[1].replace(/, if.*/, '') + ': ' + st.brief[f[0]].trim(); }).join('\n')); };
    setWa();
    fm.addEventListener('submit', function (e) {
      e.preventDefault(); if (st.sent) return;
      var g = function (k) { return String(st.brief[k] || '').trim(); }, c = g('contact'), mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c), tel = c.replace(/\D/g, '').length >= 9;
      if (!g('what')) return bad('Tell us what you’re building.');
      if (!g('name')) return bad('Add your name so we know who to ask for.');
      if (!mail && !tel) return bad('Add a phone number or an email so we can reach you.');
      var bt = fm.querySelector('.sky-send1'); bt.disabled = true; bt.textContent = 'Sending'; bad('');
      var d = { _form: 'brief', _ref: 'Sky', Name: g('name'), 'Looking for': g('what').slice(0, 80), 'Project description': g('what'), 'Must-haves': g('features'), 'Look and feel': g('style'), Timing: g('timing'), Budget: g('budget'),
        'Chat with Sky': st.x.filter(function (x) { return !x.bad; }).map(function (x) { return 'Visitor: ' + x.q + '\nSky: ' + (x.a || ''); }).join('\n\n').slice(-2900) };
      d[mail ? 'Email' : 'Phone / WhatsApp'] = c;
      fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.ok === false) throw new Error(j.error || ''); }); })
        .then(function () {
          st.sent = true; st.x.push({ q: 'Send my brief to the studio', a: 'It’s on its way, ' + g('name').split(' ')[0] + '. A real person at the studio will read it and get back to you within a day.\n\nUntil then, have a wander through the work. If something catches your eye, tell them when they call.', cards: [{ kind: 'page', title: 'Our work', sub: 'Designs and concept systems', href: '/work', cta: 'Have a look' }], next: [] });
          keep(); closeBrief(); paint(true); end();
          try { if (window.CielPixel) window.CielPixel.track('Lead', { content_name: 'Sky brief', content_category: 'Quote request' }); } catch (x) { }
        })
        .catch(function (x) { bt.disabled = false; bt.textContent = 'Send to the studio'; bad((x && x.message && !/fetch|load|network/i.test(x.message) ? x.message : 'That didn’t go through.') + ' You can also send it on WhatsApp.'); });
    });
    box.classList.add('talk'); el.brief.classList.add('on');
  }
  function closeBrief() { if (el.brief) el.brief.classList.remove('on'); if (box) paint(); }
})();
