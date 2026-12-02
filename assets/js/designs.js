/* ============================================================
   CIEL AFRICA — Design concepts on /work
   Filter the concepts, open one up close, pick favourites and
   start a project with them (opens /quote?design=A|B|C).
   Pictures are painted as backgrounds under a cover layer, so
   there is no image to right-click, drag or long-press.
   ============================================================ */
(function () {
  var D = window.CIEL_DESIGNS || [];
  var grid = document.getElementById('dzGrid');
  if (!grid || !D.length) return;
  var KEY = 'ciel_design_picks', MAX = 6;
  var CATS = ['All'].concat(D.reduce(function (a, x) { if (a.indexOf(x.cat) < 0) a.push(x.cat); return a; }, [])).concat(['Motion']);
  var BY = {}; D.forEach(function (x) { BY[x.id] = x; });
  var picks = [];
  try { picks = (JSON.parse(localStorage.getItem(KEY)) || []).filter(function (id) { return BY[id]; }); } catch (e) { }
  var cur = 'All';
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  var TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';

  /* filters */
  var fbar = document.getElementById('dzFilters');
  fbar.innerHTML = CATS.map(function (c) { return '<button type="button" class="dz-chip' + (c === cur ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
  fbar.addEventListener('click', function (e) {
    var b = e.target.closest('.dz-chip'); if (!b) return;
    cur = b.getAttribute('data-c');
    fbar.querySelectorAll('.dz-chip').forEach(function (x) { x.classList.toggle('on', x === b); });
    draw();
  });

  function card(x) {
    var on = picks.indexOf(x.id) >= 0;
    return '<article class="dz-c' + (on ? ' picked' : '') + '" data-id="' + x.id + '">' +
      '<button type="button" class="dz-open" aria-label="Open ' + esc(x.name) + '"><span class="dz-m" data-bg="' + esc(x.img) + '"></span><span class="dz-cover"></span>' +
      (x.kind === 'reel' ? '<span class="dz-tag">' + PLAY + 'Motion</span>' : '') + '</button>' +
      '<div class="dz-i"><div><h3>' + esc(x.name) + '</h3><p>' + esc(x.line) + '</p></div>' +
      '<button type="button" class="dz-pick" aria-pressed="' + on + '" aria-label="' + (on ? 'Remove ' : 'Pick ') + esc(x.name) + '">' + (on ? TICK : PLUS) + '</button></div></article>';
  }
  function list() { return D.filter(function (x) { return cur === 'All' || (cur === 'Motion' ? x.kind === 'reel' : x.cat === cur); }); }
  function draw() {
    grid.innerHTML = list().map(card).join('');
    /* pictures load as each card nears the screen, not all at once */
    var ms = grid.querySelectorAll('.dz-m[data-bg]'), show = function (m) { m.style.backgroundImage = 'url(' + m.getAttribute('data-bg') + ')'; m.removeAttribute('data-bg'); };
    if (!('IntersectionObserver' in window)) [].forEach.call(ms, show);
    else { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); show(e.target); } }); }, { rootMargin: '500px 0px' }); [].forEach.call(ms, function (m) { io.observe(m); }); }
    requestAnimationFrame(function () { grid.querySelectorAll('.dz-c').forEach(function (c, i) { c.style.transitionDelay = Math.min(i, 12) * 35 + 'ms'; c.classList.add('in'); }); });
  }

  /* picking */
  function save() { try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch (e) { } }
  function toggle(id) {
    var i = picks.indexOf(id);
    if (i >= 0) picks.splice(i, 1);
    else { if (picks.length >= MAX) { tray.classList.add('full'); setTimeout(function () { tray.classList.remove('full'); }, 900); return; } picks.push(id); }
    save(); sync();
  }
  function quoteUrl(ids) { return '/quote?design=' + encodeURIComponent(ids.map(function (id) { return BY[id].name; }).join('|')); }
  var tray = document.getElementById('dzTray');
  function sync() {
    grid.querySelectorAll('.dz-c').forEach(function (c) {
      var id = c.getAttribute('data-id'), on = picks.indexOf(id) >= 0, b = c.querySelector('.dz-pick');
      c.classList.toggle('picked', on); b.innerHTML = on ? TICK : PLUS; b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', (on ? 'Remove ' : 'Pick ') + BY[id].name);
    });
    var n = picks.length;
    tray.classList.toggle('show', n > 0);
    tray.querySelector('.dz-t-th').innerHTML = picks.map(function (id) { return '<span style="background-image:url(' + BY[id].img + ')" title="' + esc(BY[id].name) + '"></span>'; }).join('');
    tray.querySelector('.dz-t-n').textContent = n === 1 ? '1 design picked' : n + ' designs picked';
    tray.querySelector('.dz-t-go').href = quoteUrl(picks);
    if (lb.classList.contains('open')) lbSync();
  }
  tray.querySelector('.dz-t-x').addEventListener('click', function () { picks = []; save(); sync(); });

  /* lightbox */
  var lb = document.getElementById('dzLb'), lbId = null;
  function lbSync() {
    var on = picks.indexOf(lbId) >= 0, b = lb.querySelector('.dz-lb-pick');
    b.classList.toggle('on', on); b.innerHTML = (on ? TICK + 'Picked' : PLUS + 'Pick this design');
  }
  function openLb(id) {
    var x = BY[id]; if (!x) return; lbId = id;
    var m = lb.querySelector('.dz-lb-m');
    m.className = 'dz-lb-m' + (x.kind === 'reel' ? ' reel' : '');
    m.innerHTML = x.kind === 'reel'
      ? '<video muted loop playsinline autoplay preload="metadata" poster="' + x.big + '" disablepictureinpicture disableremoteplayback controlslist="nodownload noplaybackrate noremoteplayback"><source src="' + x.video + '" type="video/mp4"></video><span class="dz-cover"></span>'
      : '<span class="dz-lb-img" style="background-image:url(' + x.big + ')"></span><span class="dz-cover"></span>';
    lb.querySelector('.dz-lb-k').textContent = x.cat + (x.kind === 'reel' ? ' · Motion' : '');
    lb.querySelector('.dz-lb-h').textContent = x.name;
    lb.querySelector('.dz-lb-p').textContent = x.line;
    lb.querySelector('.dz-lb-go').href = quoteUrl(picks.indexOf(id) >= 0 ? picks : picks.concat([id]).slice(-MAX));
    lbSync();
    lb.classList.add('open'); document.documentElement.classList.add('dz-lock');
    var v = m.querySelector('video'); if (v) { var p = v.play(); if (p && p.catch) p.catch(function () { }); }
  }
  function closeLb() { lb.classList.remove('open'); document.documentElement.classList.remove('dz-lock'); lb.querySelector('.dz-lb-m').innerHTML = ''; lbId = null; }
  lb.addEventListener('click', function (e) {
    if (e.target.closest('.dz-lb-x') || e.target === lb) return closeLb();
    if (e.target.closest('.dz-lb-pick')) { toggle(lbId); lb.querySelector('.dz-lb-go').href = quoteUrl(picks.length ? picks : [lbId]); }
    if (e.target.closest('.dz-lb-nav')) {
      var L = list(), i = L.map(function (x) { return x.id; }).indexOf(lbId), dir = e.target.closest('.dz-lb-nav').getAttribute('data-d') === 'n' ? 1 : -1;
      openLb(L[(i + dir + L.length) % L.length].id);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') closeLb();
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') lb.querySelector('.dz-lb-nav[data-d="' + (e.key === 'ArrowRight' ? 'n' : 'p') + '"]').click();
  });

  grid.addEventListener('click', function (e) {
    var c = e.target.closest('.dz-c'); if (!c) return;
    var id = c.getAttribute('data-id');
    if (e.target.closest('.dz-pick')) toggle(id); else if (e.target.closest('.dz-open')) openLb(id);
  });

  /* motion cards play their reel while hovered (desktop) */
  grid.addEventListener('mouseover', function (e) {
    var c = e.target.closest('.dz-c'); if (!c || c.__v) return;
    var x = BY[c.getAttribute('data-id')]; if (!x || x.kind !== 'reel' || !window.matchMedia('(hover:hover)').matches) return;
    var o = c.querySelector('.dz-open'), v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.className = 'dz-v';
    v.setAttribute('disablepictureinpicture', ''); v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback');
    v.src = x.video; o.insertBefore(v, o.querySelector('.dz-cover')); c.__v = v;
    var p = v.play(); if (p && p.catch) p.catch(function () { });
  });
  grid.addEventListener('mouseout', function (e) {
    var c = e.target.closest('.dz-c'); if (!c || !c.__v || c.contains(e.relatedTarget)) return;
    c.__v.pause(); c.__v.remove(); c.__v = null;
  });

  draw(); sync();
})();
