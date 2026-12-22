/* ============================================================
   SKY — Ciel Africa's assistant (the part you see).
   Talks to /api/sky. The conversation stays in this tab until
   the visitor sends their project to the team.
   ============================================================ */
(function () {
  'use strict';
  if (window.__sky) return; window.__sky = 1;
  var V = '20261222e', KEY = 'ciel:sky3', D = document, WA = '254117959105';
  var phone = matchMedia('(max-width:640px)'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var light = !!(navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || '')));
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var st = { x: [], about: '', sent: '', name: '', contact: '' };
  try { var old = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (old && Array.isArray(old.x)) { st = old; st.x = st.x.filter(function (m) { return m && m.a; }); } } catch (e) { }
  var keep = function () { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };

  // Sky: a swift folded from the same ribbon as the Ciel mark
  var BIRD = '<svg class="sky-bird" viewBox="0 0 64 64" aria-hidden="true"><g stroke-linejoin="round" stroke-width="2.4"><path class="w w2" d="M36 39 40 6l10 25z"/><path class="w w1" d="M33 38 17 9l25 20z"/><path class="b" d="M8 42l27-3 15-9 8 3-9 4c-3 10-12 16-22 16-2 0-4 0-6-1l7-5z"/></g></svg>';
  var I = function (p, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var X = I('<path d="M6 6l12 12M18 6 6 18"/>'), UP = I('<path d="M12 19V5M6 11l6-6 6 6"/>', 2.2), NEW = I('<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/>'), GO = I('<path d="M9 6l6 6-6 6"/>'), OK = I('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 2.2);

  var film = function (n) { return '/assets/img/sky/' + n; };
  var TILES = [['Online shop', 'I need an online shop', 'mokara'], ['Business website', 'I need a website for my business', 'abali'], ['Restaurant or bakery', 'I need a website for my restaurant', 'creme'], ['Business system', 'I need a system to run my business', 'orbit']];
  var ROWS = [['Make a photo book', 'I’d like to make a photo book'], ['Ask about an order', 'I have a question about my order'], ['Talk to a person', 'Can I talk to a person?']];

  var css = D.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/sky.css?v=' + V; D.head.appendChild(css);
  var btn = D.createElement('button'); btn.type = 'button'; btn.className = 'sky-btn'; btn.setAttribute('aria-label', 'Ask Sky'); btn.innerHTML = '<span class="sky-btn__t" aria-hidden="true">Ask Sky</span><span class="sky-disc">' + BIRD + '</span>';
  btn.addEventListener('click', open);
  css.onload = function () {
    D.body.appendChild(btn);
    // the first time in a visit, she says her name, then folds away
    var met; try { met = sessionStorage.getItem('ciel:sky-met'); sessionStorage.setItem('ciel:sky-met', '1'); } catch (e) { }
    if (!met) { setTimeout(function () { btn.classList.add('hello'); }, 1400); setTimeout(function () { btn.classList.remove('hello'); }, 7000); }
  };

  var box, body, form, msg, go, busy = false, see = null;
  function build() {
    box = D.createElement('section'); box.className = 'sky'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Sky, Ciel’s AI assistant');
    box.innerHTML = '<header class="sky-top"><span class="sky-disc">' + BIRD + '</span><b>Sky<small>Ciel’s AI assistant</small></b><button type="button" data-new aria-label="Start again">' + NEW + '</button><button type="button" data-shut aria-label="Close">' + X + '</button></header>' +
      '<div class="sky-body" role="log" aria-live="polite"></div>' +
      '<form class="sky-in"><div><textarea rows="1" maxlength="800" aria-label="Message to Sky" placeholder="Ask Sky anything"></textarea><button type="submit" aria-label="Send" disabled>' + UP + '</button></div></form>';
    D.body.appendChild(box);
    body = box.querySelector('.sky-body'); form = box.querySelector('.sky-in'); msg = box.querySelector('textarea'); go = form.querySelector('button');
    box.querySelector('[data-shut]').addEventListener('click', close);
    box.querySelector('[data-new]').addEventListener('click', function () { if (busy) return; st = { x: [], about: '', sent: '', name: st.name, contact: st.contact }; keep(); paint(); body.scrollTop = 0; });
    msg.addEventListener('input', grow);
    msg.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !phone.matches && !e.isComposing) { e.preventDefault(); submit(); } });
    form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    body.addEventListener('click', function (e) { var b = e.target.closest('[data-say]'); if (b) say(b.getAttribute('data-say')); });
    body.addEventListener('submit', send);
    body.addEventListener('input', function (e) { var f = e.target.name; if (f === 'name' || f === 'contact') { st[f] = e.target.value; keep(); } });
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('on')) close(); });
    if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
    // designs only move while they are on screen
    if ('IntersectionObserver' in window && !still && !light) see = new IntersectionObserver(function (es) { es.forEach(function (e) { var v = e.target; if (e.isIntersecting && box.classList.contains('on')) { if (!v.src) v.src = v.getAttribute('data-src'); var p = v.play(); if (p && p.catch) p.catch(function () { }); } else v.pause(); }); }, { root: body, threshold: .35 });
    paint();
  }
  function open() {
    if (!box) build();
    void box.offsetWidth; box.classList.add('on'); btn.classList.add('off'); btn.classList.remove('hello'); D.documentElement.classList.add('sky-open');
    if (!phone.matches) setTimeout(function () { msg.focus(); }, 250);
    fit(); films(); if (st.x.length) end();
  }
  function close() { box.classList.remove('on'); btn.classList.remove('off'); D.documentElement.classList.remove('sky-open'); box.querySelectorAll('video').forEach(function (v) { v.pause(); }); msg.blur(); btn.focus({ preventScroll: true }); }
  function films() { if (see) { see.disconnect(); body.querySelectorAll('video').forEach(function (v) { see.observe(v); }); } }
  // phones: the chat ends exactly where the keyboard starts
  function fit() {
    if (!phone.matches || !window.visualViewport) { box.style.height = box.style.top = ''; return; }
    var v = visualViewport, kb = innerHeight - v.height > 90;
    box.style.top = kb ? v.offsetTop + 'px' : ''; box.style.height = kb ? v.height + 'px' : '';
    if (kb && D.activeElement === msg) end();
  }
  function grow() { msg.style.height = '48px'; msg.style.height = Math.min(120, msg.scrollHeight) + 'px'; go.disabled = busy || !msg.value.trim(); }
  function submit() { var t = msg.value.trim(); if (!t || busy) return; msg.value = ''; grow(); say(t); }

  /* ---------- what's on the page ---------- */
  var link = function (t) { return esc(t).replace(/([\w.+-]+@[\w-]+\.[a-z.]*[a-z])/gi, '<a href="mailto:$1">$1</a>').replace(/(\+254 ?\d{3} ?\d{3} ?\d{3})/g, function (n) { return '<a href="tel:' + n.replace(/ /g, '') + '">' + n + '</a>'; }); };
  var pic = function (img, src) { return '<i><img src="' + esc(img) + '" alt="" decoding="async">' + (src ? '<video muted loop playsinline preload="none" poster="' + esc(img) + '" data-src="' + esc(src) + '"></video>' : '') + '</i>'; };
  function her(t, live) {
    var n = 0;
    return '<div class="sky-a">' + t.split(/\n{2,}/).map(function (p) {
      return '<p>' + (live && !still ? link(p).split(/( )(?![^<]*>)/).map(function (w) { return w === ' ' || !w || /[<>]/.test(w) ? w : '<span class="t" style="animation-delay:' + Math.min(1400, n++ * 28) + 'ms">' + w + '</span>'; }).join('') : link(p)) + '</p>';
    }).join('') + '</div>';
  }
  // the team sees what it's about: the project, or the question they just asked Sky
  function wa(q) { var ask = q && !/person|human|someone|whats ?app|call me|contact|number/i.test(q) ? q : ''; return 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Ciel Africa, ' + (ask ? 'I was chatting with Sky. ' + ask : st.about ? 'I was chatting with Sky about my project.\n\n' + st.about : 'I was chatting with Sky and I have a question.')); }
  function cards(cs, q) {
    if (!cs || !cs.length) return '';
    var out = function (c) { return /^https?:/.test(c.href) || c.film ? ' target="_blank" rel="noopener"' : ''; }, to = function (c) { return esc(c.id === 'whatsapp' ? wa(q) : c.href); };
    var shots = cs.filter(function (c) { return c.img; }), rows = cs.filter(function (c) { return !c.img; });
    return (shots.length ? '<div class="sky-shots' + (shots.length > 1 ? ' many' : '') + '">' + shots.map(function (c) { return '<a href="' + to(c) + '"' + out(c) + '>' + pic(c.img, c.film) + '<span><b>' + esc(c.title) + '</b>' + esc(c.sub) + '</span><em>' + esc(c.cta) + '</em></a>'; }).join('') + '</div>' : '') +
      (rows.length ? '<div class="sky-rows">' + rows.map(function (c) { return '<a href="' + to(c) + '"' + out(c) + '><span><b>' + esc(c.title) + '</b>' + esc(c.sub) + '</span>' + GO + '</a>'; }).join('') + '</div>' : '');
  }
  var taps = function (ns) { return ns && ns.length ? '<div class="sky-next">' + ns.map(function (n) { return '<button type="button" data-say="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>' : ''; };
  function reach() {
    if (st.sent) return '<div class="sky-sent">' + OK + '<p><b>The team has it.</b>They’ll reach you on ' + esc(st.sent) + ' within a day.</p></div>';
    return '<form class="sky-lead" novalidate><b>Where should the team reach you?</b><label>Your name<input name="name" autocomplete="name" value="' + esc(st.name) + '"></label><label>Phone or email<input name="contact" autocomplete="tel" value="' + esc(st.contact) + '"></label><p class="er" role="alert" hidden></p><button type="submit">Send to the team</button><a href="' + esc(wa()) + '" target="_blank" rel="noopener">Send it on WhatsApp instead</a></form>';
  }
  function hello() {
    return '<div class="sky-hi"><h2>Hello, I’m Sky.<br>What are we building?</h2><div class="sky-tiles">' + TILES.map(function (t) { return '<button type="button" data-say="' + esc(t[1]) + '">' + pic(film(t[2] + '.webp'), film(t[2] + '.mp4')) + esc(t[0]) + '</button>'; }).join('') + '</div><div class="sky-rows">' +
      ROWS.map(function (r) { return '<button type="button" data-say="' + esc(r[1]) + '"><span><b>' + esc(r[0]) + '</b></span>' + GO + '</button>'; }).join('') + '</div></div>';
  }
  function paint(live) {
    var last = st.x.length - 1, at = -1; box.classList.toggle('new', last < 0); st.x.forEach(function (m, i) { if (m.lead) at = i; });
    body.innerHTML = last < 0 ? hello() : st.x.map(function (m, i) {
      return '<div class="sky-q">' + esc(m.q) + '</div>' + (m.a ? her(m.a, live && i === last) + '<div class="sky-more' + (live && i === last ? ' in' : '') + '">' + cards(m.cards, m.q) + (i === at ? reach() : '') + (i === last ? taps(m.next) : '') + '</div>' : '<div class="sky-fly" role="img" aria-label="Sky is writing">' + BIRD + '</div>');
    }).join('');
    films();
  }
  // bring the newest question to the top, so her answer reads from its first line
  function end() { var q = body.querySelectorAll('.sky-q'), l = q[q.length - 1]; if (l) body.scrollTop = l.offsetTop - 16; }

  /* ---------- talking ---------- */
  function say(text) {
    if (busy || !text) return;
    busy = true; st.x.push({ q: text }); paint(); end(); go.disabled = true; box.classList.add('busy');
    var typed = text.match(/[\w.+-]+@[\w-]+\.[\w.]*\w/) || text.match(/(?:\+?254|0)[\s-]?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/); if (typed) st.contact = typed[0];
    var m = st.x[st.x.length - 1], t0 = Date.now(), lines = [];
    st.x.forEach(function (k) { lines.push({ me: true, text: k.q }); if (k.a && !k.bad) lines.push({ text: k.a }); });
    var ctl = window.AbortController ? new AbortController() : null, late = setTimeout(function () { if (ctl) ctl.abort(); }, 24000);
    fetch('/api/sky', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl ? ctl.signal : undefined, body: JSON.stringify({ lines: lines.slice(-20), page: location.pathname, sent: !!st.sent, seen: [].concat.apply([], st.x.map(function (k) { return (k.cards || []).map(function (c) { return c.id; }); })).filter(Boolean) }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); return j; }); })
      .then(function (j) { return new Promise(function (ok) { setTimeout(function () { ok(j); }, Math.max(0, 900 - (Date.now() - t0))); }); })
      .then(function (j) { m.a = j.text; m.cards = j.cards; m.next = j.next; if (j.about) st.about = j.about; if (j.lead && !st.sent) m.lead = 1; })
      .catch(function (e) { m.bad = 1; m.a = e && e.message && !/fetch|abort|json|token|load|network/i.test(e.message) ? e.message : 'The connection dropped before I could answer. Send that again, or carry on with the team on WhatsApp.'; m.cards = [{ id: 'whatsapp', title: 'WhatsApp us', sub: '+254 117 959 105', href: 'https://wa.me/' + WA }]; m.next = [m.q.slice(0, 60)]; })
      .then(function () { clearTimeout(late); busy = false; box.classList.remove('busy'); keep(); paint(true); end(); go.disabled = !msg.value.trim(); });
  }

  /* ---------- passing the project to the team ---------- */
  function send(e) {
    var f = e.target.closest('.sky-lead'); if (!f) return; e.preventDefault();
    var er = f.querySelector('.er'), bt = f.querySelector('button'), name = f.elements.name.value.trim(), c = f.elements.contact.value.trim();
    var mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c), tel = c.replace(/\D/g, '').length >= 9, bad = function (t, el) { er.textContent = t; er.hidden = false; if (el) el.focus(); };
    if (!name) return bad('Add your name so the team knows who to ask for.', f.elements.name);
    if (!mail && !tel) return bad('Add a phone number or an email address.', f.elements.contact);
    er.hidden = true; bt.disabled = true; bt.textContent = 'Sending';
    var d = { _form: 'brief', _ref: 'Sky', Name: name, 'Looking for': 'Project from Sky', 'Project description': st.about || st.x.map(function (m) { return m.q; }).join('\n').slice(0, 900),
      'Chat with Sky': st.x.filter(function (m) { return !m.bad; }).map(function (m) { return 'Visitor: ' + m.q + '\nSky: ' + (m.a || ''); }).join('\n\n').slice(-2900) };
    d[mail ? 'Email' : 'Phone / WhatsApp'] = c;
    fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.ok === false) throw new Error(j.error || ''); }); })
      .then(function () { st.sent = c; keep(); paint(); var s = body.querySelector('.sky-sent'); if (s) s.scrollIntoView({ block: 'nearest' }); try { if (window.CielPixel) window.CielPixel.track('Lead', { content_name: 'Sky', content_category: 'Quote request' }); } catch (x) { } })
      .catch(function (x) { bt.disabled = false; bt.textContent = 'Send to the team'; bad((x && x.message && !/fetch|load|network/i.test(x.message) ? x.message + '. ' : 'That didn’t go through. ') + 'You can also send it on WhatsApp.'); });
  }
})();
