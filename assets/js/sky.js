/* ============================================================
   SKY — Ciel Africa's customer chat (the part you see).
   Talks to /api/sky. The conversation stays in this tab.
   ============================================================ */
(function () {
  'use strict';
  if (window.__sky) return; window.__sky = 1;
  var V = '20261222c', KEY = 'ciel:sky2', D = document, WA = '254117959105';
  var phone = matchMedia('(max-width:640px)');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var x = [];
  try { x = JSON.parse(sessionStorage.getItem(KEY) || '[]') || []; if (!Array.isArray(x)) x = []; } catch (e) { x = []; }
  x = x.filter(function (m) { return m && m.a; });
  var keep = function () { try { sessionStorage.setItem(KEY, JSON.stringify(x.slice(-30))); } catch (e) { } };

  // the Ciel mark itself; on the button it sits in a message
  var CIEL = '<path fill="#FF5A1F" d="M16,70 Q6,84 7,100 L7,128 Q8,142 18,150 Q15,138 25,130 L44,114 L28,105 Q15,97 14,85 Z"/><path fill="#fff" d="M44,114 L159,35 L126,12 Q112,3 98,10 L27,60 Q13,71 14,86 Q16,99 29,106 Z"/><path fill="#fff" d="M25,136 L78,103 L149,162 L106,192 Q93,199 81,193 L28,157 Q19,150 25,136 Z"/>';
  var MARK = '<svg viewBox="0 0 166 202" aria-hidden="true">' + CIEL + '</svg>';
  var ICON = '<svg viewBox="0 0 58 66" aria-hidden="true"><path d="M3 0h52a3 3 0 0 1 3 3v61.5L46.5 54H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3z" fill="#141414"/><g transform="translate(17.5 13) scale(.139)">' + CIEL + '</g></svg>';
  var X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  var UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  var ASK = ['How much is a website?', 'Show me templates', 'Photo books', 'I need help with an order', 'Talk to a person'];

  var css = D.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/sky.css?v=' + V; D.head.appendChild(css);
  var btn = D.createElement('button'); btn.type = 'button'; btn.className = 'sky-btn'; btn.setAttribute('aria-label', 'Chat with Sky'); btn.innerHTML = ICON;
  btn.addEventListener('click', open);
  css.onload = function () { D.body.appendChild(btn); };

  var box, body, form, msg, go, busy = false;
  function build() {
    box = D.createElement('section'); box.className = 'sky'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Chat with Sky');
    box.innerHTML = '<header class="sky-top">' + MARK + '<b>Sky<small>AI assistant</small></b><button type="button" aria-label="Close chat">' + X + '</button></header>' +
      '<div class="sky-body" role="log" aria-live="polite"></div>' +
      '<form class="sky-in"><textarea rows="1" maxlength="800" aria-label="Message" placeholder="Type a message"></textarea><button type="submit" aria-label="Send" disabled>' + UP + '</button></form>';
    D.body.appendChild(box);
    body = box.querySelector('.sky-body'); form = box.querySelector('form'); msg = box.querySelector('textarea'); go = form.querySelector('button');
    box.querySelector('.sky-top button').addEventListener('click', close);
    msg.addEventListener('input', grow);
    msg.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !phone.matches && !e.isComposing) { e.preventDefault(); submit(); } });
    form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    body.addEventListener('click', function (e) { var b = e.target.closest('[data-say]'); if (b) say(b.getAttribute('data-say')); });
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('on')) close(); });
    if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
    paint();
  }
  function open() {
    if (!box) build();
    void box.offsetWidth; box.classList.add('on'); btn.classList.add('off'); D.documentElement.classList.add('sky-open');
    if (!phone.matches) setTimeout(function () { msg.focus(); }, 200);
    fit(); end();
  }
  function close() { box.classList.remove('on'); btn.classList.remove('off'); D.documentElement.classList.remove('sky-open'); msg.blur(); btn.focus({ preventScroll: true }); }
  // phones: the chat ends exactly where the keyboard starts
  function fit() {
    if (!phone.matches || !window.visualViewport) { box.style.height = box.style.top = ''; return; }
    var v = visualViewport, kb = innerHeight - v.height > 90;
    box.style.top = kb ? v.offsetTop + 'px' : ''; box.style.height = kb ? v.height + 'px' : '';
    if (kb) end();
  }
  function grow() { msg.style.height = '46px'; msg.style.height = Math.min(118, msg.scrollHeight) + 'px'; go.disabled = busy || !msg.value.trim(); }
  function submit() { var t = msg.value.trim(); if (!t || busy) return; msg.value = ''; grow(); say(t); }

  var link = function (t) { return esc(t).replace(/([\w.+-]+@[\w-]+\.[a-z.]*[a-z])/gi, '<a href="mailto:$1">$1</a>').replace(/(\+254 ?\d{3} ?\d{3} ?\d{3})/g, function (n) { return '<a href="tel:' + n.replace(/ /g, '') + '">' + n + '</a>'; }); };
  var her = function (t) { return '<div class="sky-a">' + t.split(/\n{2,}/).map(function (p) { return '<p>' + link(p) + '</p>'; }).join('') + '</div>'; };
  var chips = function (ns) { return ns && ns.length ? '<div class="sky-next">' + ns.map(function (n) { return '<button type="button" data-say="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>' : ''; };
  function cards(cs) {
    return cs && cs.length ? '<div class="sky-cards">' + cs.map(function (c) {
      var out = /^https?:/.test(c.href) || c.cta === 'Try it live' ? ' target="_blank" rel="noopener"' : '';
      return '<a href="' + esc(c.href) + '"' + out + '>' + (c.img ? '<img src="' + esc(c.img) + '" alt="" loading="lazy" decoding="async">' : '') + '<span><b>' + esc(c.title) + '</b>' + esc(c.price || c.sub) + '</span><em>' + esc(c.cta) + '</em></a>';
    }).join('') + '</div>' : '';
  }
  function paint() {
    body.innerHTML = her('Hello, I’m Sky. How can I help?') + (x.length ? '' : chips(ASK)) + x.map(function (m, i) {
      return '<div class="sky-q">' + esc(m.q) + '</div>' + (m.a ? her(m.a) + cards(m.cards) + (i === x.length - 1 ? chips(m.next) : '') : '<div class="sky-a sky-dots" role="img" aria-label="Sky is typing"><i></i><i></i><i></i></div>');
    }).join('');
  }
  // show the end of the chat, but never scroll past the start of a long answer
  function end() { var q = body.querySelectorAll('.sky-q'), l = q[q.length - 1]; if (l) body.scrollTop = Math.min(body.scrollHeight, l.offsetTop - 14); }
  function say(text) {
    if (busy || !text) return;
    busy = true; x.push({ q: text }); paint(); end(); go.disabled = true;
    var m = x[x.length - 1], t0 = Date.now(), lines = [];
    x.forEach(function (k) { lines.push({ me: true, text: k.q }); if (k.a && !k.bad) lines.push({ text: k.a }); });
    var ctl = window.AbortController ? new AbortController() : null, late = setTimeout(function () { if (ctl) ctl.abort(); }, 24000);
    fetch('/api/sky', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl ? ctl.signal : undefined, body: JSON.stringify({ lines: lines.slice(-16), page: location.pathname, seen: [].concat.apply([], x.map(function (k) { return (k.cards || []).map(function (c) { return c.id; }); })).filter(Boolean) }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); return j; }); })
      .then(function (j) { return new Promise(function (ok) { setTimeout(function () { ok(j); }, Math.max(0, 600 - (Date.now() - t0))); }); })
      .then(function (j) { m.a = j.text; m.cards = j.cards; m.next = j.next; })
      .catch(function (e) { m.bad = 1; m.a = e && e.message && !/fetch|abort|json|token|load|network/i.test(e.message) ? e.message : 'Sorry, that didn’t go through. Try again, or WhatsApp us.'; m.cards = [{ kind: 'contact', title: 'WhatsApp us', sub: '+254 117 959 105', href: 'https://wa.me/' + WA, cta: 'Open' }]; m.next = []; })
      .then(function () { clearTimeout(late); busy = false; keep(); paint(); end(); go.disabled = !msg.value.trim(); });
  }
})();
