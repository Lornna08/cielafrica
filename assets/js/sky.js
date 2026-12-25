/* ============================================================
   SKY — Ciel Africa's assistant (the part you see).
   Talks to /api/sky. The conversation stays in this tab until
   the visitor sends their project to the team.
   ============================================================ */
(function () {
  'use strict';
  if (window.__sky) return; window.__sky = 1;
  var V = '20261225b', KEY = 'ciel:sky5', D = document, WA = '254117959105';
  var phone = matchMedia('(max-width:640px)'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var light = !!(navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || '')));
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var st = { x: [], brief: null, sent: 0 };
  try { var old = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (old && Array.isArray(old.x)) { st = old; st.x = st.x.filter(function (m) { return m && m.a; }); } } catch (e) { }
  var keep = function () { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };

  // Sky: a little cloud that talks. Its three dots move while she writes
  var CLOUD = '<svg class="sky-cloud" viewBox="4 9 52 46" aria-hidden="true"><defs><linearGradient id="sky-puff" x1=".3" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#ffc98c"/><stop offset=".5" stop-color="#ff8438"/><stop offset="1" stop-color="#f4490f"/></linearGradient></defs><path fill="url(#sky-puff)" d="M18.5 45.5C12.2 45.5 8 41.2 8 35.8c0-5 3.7-8.9 8.5-9.6C17.3 18.3 23.6 13 31 13c6.3 0 11.7 3.7 14 9.2 6.2.2 11 5 11 11.3 0 6.7-5.2 12-12 12H28.5c-1.6 3.5-5 6.3-9.7 7.3 1.7-2 2.3-4.7 1.7-7.3z"/><g class="d"><circle cx="24" cy="33.5" r="2.7"/><circle cx="32" cy="33.5" r="2.7"/><circle cx="40" cy="33.5" r="2.7"/></g><path class="s" d="M50 9.2c.5 3 1.3 3.8 4.3 4.3-3 .5-3.8 1.3-4.3 4.3-.5-3-1.3-3.8-4.3-4.3 3-.5 3.8-1.3 4.3-4.3z"/><path class="s s2" transform="translate(-13.5 11) scale(.52)" d="M50 9.2c.5 3 1.3 3.8 4.3 4.3-3 .5-3.8 1.3-4.3 4.3-.5-3-1.3-3.8-4.3-4.3 3-.5 3.8-1.3 4.3-4.3z"/></svg>';
  var I = function (p, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var X = I('<path d="M6 6l12 12M18 6 6 18"/>'), UP = I('<path d="M12 19V5M6 11l6-6 6 6"/>', 2.2), NEW = I('<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/>'), GO = I('<path d="M9 6l6 6-6 6"/>');

  // what people ask for most; the last one is the point
  var MAKE = [['A website', 'I’d like a website'], ['An online shop', 'I’d like an online shop'], ['A mobile app', 'I’d like a mobile app'], ['A business system', 'I need a system for my business'], ['An AI assistant', 'I’d like an AI assistant'], ['Something of your own', 'I have an idea of my own']];

  var css = D.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/sky.css?v=' + V; D.head.appendChild(css);
  var btn = D.createElement('button'); btn.type = 'button'; btn.className = 'sky-btn'; btn.setAttribute('aria-label', 'Ask Sky'); btn.innerHTML = '<span class="sky-btn__t" aria-hidden="true">Ask Sky</span><span class="sky-disc">' + CLOUD + '</span>';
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
    box.innerHTML = '<header class="sky-top"><span class="sky-disc">' + CLOUD + '</span><b>Sky<small>Ciel’s AI assistant</small></b><button type="button" data-new aria-label="Start again">' + NEW + '</button><button type="button" data-shut aria-label="Close">' + X + '</button></header>' +
      '<div class="sky-body" role="log" aria-live="polite"></div>' +
      '<form class="sky-in"><div><textarea rows="1" maxlength="800" aria-label="Message to Sky" placeholder="Message Sky"></textarea><button type="submit" aria-label="Send" disabled>' + UP + '</button></div></form>';
    D.body.appendChild(box);
    body = box.querySelector('.sky-body'); form = box.querySelector('.sky-in'); msg = box.querySelector('textarea'); go = form.querySelector('button');
    box.querySelector('[data-shut]').addEventListener('click', close);
    box.querySelector('[data-new]').addEventListener('click', function () { if (busy) return; st = { x: [], brief: null, sent: 0 }; keep(); paint(); body.scrollTop = 0; });
    msg.addEventListener('input', grow);
    msg.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !phone.matches && !e.isComposing) { e.preventDefault(); submit(); } });
    form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    body.addEventListener('click', function (e) { var b = e.target.closest('[data-say]'); if (b) say(b.getAttribute('data-say')); });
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
  function wa(q) { var ask = q && !/person|human|someone|whats ?app|call me|contact|number/i.test(q) ? q : ''; return 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Ciel Africa, ' + (ask ? 'I was chatting with Sky. ' + ask : st.rows && st.rows.length ? 'I was chatting with Sky about my project.\n\n' + st.rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n').slice(0, 1500) : st.brief && st.brief.about ? 'I was chatting with Sky about my project.\n\n' + st.brief.about : 'I was chatting with Sky and I have a question.')); }
  function cards(cs, q) {
    if (!cs || !cs.length) return '';
    var out = function (c) { return /^https?:/.test(c.href) || c.film ? ' target="_blank" rel="noopener"' : ''; }, to = function (c) { return esc(c.id === 'whatsapp' ? wa(c.project ? '' : q) : c.href); };
    var shots = cs.filter(function (c) { return c.img; }), rows = cs.filter(function (c) { return !c.img; });
    return (shots.length ? '<div class="sky-shots' + (shots.length > 1 ? ' many' : '') + '">' + shots.map(function (c) { return '<a href="' + to(c) + '"' + out(c) + '>' + pic(c.img, c.film) + '<span><b>' + esc(c.title) + '</b>' + esc(c.sub) + '</span><em>' + esc(c.cta) + '</em></a>'; }).join('') + '</div>' : '') +
      (rows.length ? '<div class="sky-rows">' + rows.map(function (c) { return '<a href="' + to(c) + '"' + out(c) + '><span><b>' + esc(c.title) + '</b>' + esc(c.sub) + '</span>' + GO + '</a>'; }).join('') + '</div>' : '');
  }
  var taps = function (ns) { return ns && ns.length ? '<div class="sky-next">' + ns.map(function (n) { return '<button type="button" data-say="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>' : ''; };
  function hello() {
    return '<div class="sky-hi"><h2>Hey, I’m Sky.<br>What are we making?</h2><div class="sky-make">' + MAKE.map(function (t) { return '<button type="button" data-say="' + esc(t[1]) + '">' + esc(t[0]) + GO + '</button>'; }).join('') + '</div></div>';
  }
  function paint(live) {
    var last = st.x.length - 1; box.classList.toggle('new', last < 0);
    body.innerHTML = last < 0 ? hello() : st.x.map(function (m, i) {
      return '<div class="sky-q">' + esc(m.q) + '</div>' + (m.a ? her(m.a, live && i === last) + '<div class="sky-more' + (live && i === last ? ' in' : '') + '">' + cards(m.cards, m.q) + (i === last ? taps(m.next) : '') + '</div>' : '<div class="sky-fly" role="img" aria-label="Sky is writing">' + CLOUD + '</div>');
    }).join('');
    films();
  }
  // bring the newest question to the top, so her answer reads from its first line
  function end() { var q = body.querySelectorAll('.sky-q'), l = q[q.length - 1]; if (l) body.scrollTop = l.offsetTop - 16; }

  /* ---------- talking ---------- */
  var TEAM = { id: 'whatsapp', title: 'WhatsApp us', sub: '+254 117 959 105', href: 'https://wa.me/' + WA };
  function say(text) {
    if (busy || !text) return;
    busy = true; st.x.push({ q: text }); paint(); end(); go.disabled = true; box.classList.add('busy');
    var m = st.x[st.x.length - 1], t0 = Date.now(), lines = [];
    st.x.forEach(function (k) { lines.push({ me: true, text: k.q }); if (k.a && !k.bad) lines.push({ text: k.a }); });
    var ctl = window.AbortController ? new AbortController() : null, late = setTimeout(function () { if (ctl) ctl.abort(); }, 24000);
    fetch('/api/sky', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl ? ctl.signal : undefined, body: JSON.stringify({ lines: lines.slice(-70), page: location.pathname, sent: !!st.sent, brief: st.brief, seen: [].concat.apply([], st.x.map(function (k) { return (k.cards || []).map(function (c) { return c.id; }); })).filter(Boolean) }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); return j; }); })
      // the project is with the team before she says so
      .then(function (j) { if (j.brief) st.brief = j.brief; if (j.lead) st.rows = j.lead.rows; return j.lead && !st.sent ? pass(j.lead).then(function () { st.sent = 1; return j; }, function () { return { text: 'Your brief is ready, but it didn’t go through to the team just now. Send it on WhatsApp and they’ll pick it up from there. It’s already written in the message.', cards: [{ id: 'whatsapp', title: TEAM.title, sub: TEAM.sub, href: TEAM.href, project: 1 }], next: [] }; }) : j; })
      .then(function (j) { return new Promise(function (ok) { setTimeout(function () { ok(j); }, Math.max(0, 900 - (Date.now() - t0))); }); })
      .then(function (j) { m.a = j.text; m.cards = j.cards; m.next = j.next; })
      .catch(function (e) { m.bad = 1; m.a = e && e.message && !/fetch|abort|json|token|load|network/i.test(e.message) ? e.message : 'The connection dropped before I could answer. Send that again, or carry on with the team on WhatsApp.'; m.cards = [TEAM]; m.next = [m.q.slice(0, 60)]; })
      .then(function () { clearTimeout(late); busy = false; box.classList.remove('busy'); keep(); paint(true); end(); go.disabled = !msg.value.trim(); });
  }

  /* ---------- passing the project to the team ---------- */
  function pass(who) {
    if (/\.vercel\.app$/.test(location.hostname)) return Promise.resolve(); // private previews never write to the team
    var d = { _form: 'brief', _ref: 'Sky', Name: who.name }, talk = st.x.filter(function (m) { return !m.bad; }).map(function (m) { return 'Visitor: ' + m.q + (m.a ? '\nSky: ' + m.a.replace(/\n+/g, ' ') : ''); }), part = '', n = 1;
    d[who.mail ? 'Email' : 'Phone / WhatsApp'] = who.contact;
    who.rows.forEach(function (r) { d[r[0]] = r[1]; });
    // the whole conversation goes under the brief, in as many pieces as it needs
    var put = function () { if (part) d['Chat with Sky' + (n > 1 ? ' (' + n + ')' : '')] = part; n++; part = ''; };
    talk.forEach(function (t) { if (part && part.length + t.length > 2800) put(); part += (part ? '\n\n' : '') + t; }); put();
    return fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || j.ok !== true) throw new Error('not sent'); try { if (window.CielPixel) window.CielPixel.track('Lead', { content_name: 'Sky', content_category: 'Quote request' }); } catch (x) { } }); });
  }
})();
