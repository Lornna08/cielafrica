/* ============================================================
   CIEL ADMIN — PDF maker: add pictures, put them in order, and save
   them as one PDF (a page each) or as one picture (stacked or in a
   grid). Everything happens in this browser; nothing is uploaded.
   ============================================================ */
(function () {
  var H, esc = function (s) { return H.esc(s); };
  var P = { items: [], seq: 0, out: 'pdf', size: 'fit', orient: 'auto', margin: 'none', fit: 'contain', quality: 'high', layout: 'vertical', cols: 2, gap: 'small', bg: '#ffffff', fmt: 'jpg', width: 1600, name: '' };
  var IC = {
    up: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>', rot: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>', pdf: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>', pic: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>'
  };
  var ic = function (n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>'; };
  var SIZES = { a4: [595.28, 841.89], letter: [612, 792], a5: [419.53, 595.28] };
  var MARG = { none: 0, small: 18, large: 42 }, GAPS = { none: 0, small: 16, large: 40 };

  function render() {
    var b = H.body('<div class="pm">' +
      '<div class="pm-main card"><div class="pm-top"><label class="b b--p pm-add">' + ic('up') + '<span>Add pictures</span><input type="file" id="pmIn" accept="image/*" multiple hidden></label><span class="pm-n" id="pmN"></span><span style="flex:1"></span><button class="b b--sm b--ghost" id="pmClr" hidden>Clear all</button></div>' +
      '<div class="pm-grid" id="pmG"></div></div>' +
      '<aside class="pm-side card card__b"><div class="pm-seg" id="pmOut"><button type="button" data-v="pdf">' + ic('pdf') + 'PDF</button><button type="button" data-v="image">' + ic('pic') + 'Picture</button></div><div id="pmOpts"></div>' +
      '<label class="field"><span>File name</span><input class="hq-in" id="pmName" placeholder="ciel-document" value="' + esc(P.name) + '"></label>' +
      '<div class="pm-prev" id="pmPrev"></div><button class="b b--p pm-go" id="pmGo" disabled>' + ic('dl') + '<span>Download</span></button><p class="pm-msg muted" id="pmMsg"></p></aside></div>');
    var inp = b.querySelector('#pmIn');
    inp.onchange = function () { add(this.files); this.value = ''; };
    b.querySelector('#pmClr').onclick = function () { HQAsk.confirm('Remove all the pictures?').then(function (ok) { if (ok) { P.items.forEach(function (x) { URL.revokeObjectURL(x.url); }); P.items = []; draw(); } }); };
    b.querySelector('#pmName').oninput = function () { P.name = this.value; };
    b.querySelectorAll('#pmOut [data-v]').forEach(function (x) { x.onclick = function () { P.out = x.getAttribute('data-v'); opts(); preview(); }; });
    b.querySelector('#pmGo').onclick = go;
    /* drop pictures anywhere on the page */
    var main = b.querySelector('.pm');
    main.addEventListener('dragover', function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); main.classList.add('is-drop'); } });
    main.addEventListener('dragleave', function (e) { if (!main.contains(e.relatedTarget)) main.classList.remove('is-drop'); });
    main.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); main.classList.remove('is-drop'); add(e.dataTransfer.files); } });
    /* paste a picture (Ctrl+V) */
    if (!P.pasteOn) { P.pasteOn = true; document.addEventListener('paste', function (e) { if (!document.getElementById('pmG')) return; var f = [].filter.call((e.clipboardData && e.clipboardData.files) || [], function (x) { return /^image\//.test(x.type); }); if (f.length) { e.preventDefault(); add(f); } }); }
    opts(); draw();
  }
  function add(files) {
    var list = [].filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif|heic)$/i.test(f.name); });
    if (!list.length) return H.toast('Those aren’t pictures.');
    var msg = document.getElementById('pmMsg');
    Promise.all(list.map(function (f) {
      return decode(f).then(function (bm) { return { id: ++P.seq, name: f.name, url: URL.createObjectURL(f), file: f, w: bm.width, h: bm.height, rot: 0, bm: bm }; }, function () { return null; });
    })).then(function (got) {
      var bad = got.filter(function (x) { return !x; }).length;
      got.forEach(function (x) { if (x) P.items.push(x); });
      if (!P.name && P.items.length) { P.name = String(P.items[0].name).replace(/\.[a-z0-9]+$/i, '').slice(0, 60); var n = document.getElementById('pmName'); if (n) n.value = P.name; }
      if (bad && msg) msg.textContent = bad === 1 ? 'One picture couldn’t be opened in this browser (HEIC pictures open in Safari).' : bad + ' pictures couldn’t be opened in this browser.';
      draw();
    });
  }
  /* turns a file into something we can draw, upright (phone photos carry their rotation separately) */
  function decode(f) {
    if (window.createImageBitmap) return createImageBitmap(f, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(f); }).catch(function () { return viaImg(f); });
    return viaImg(f);
  }
  function viaImg(f) { return new Promise(function (ok, no) { var i = new Image(), u = URL.createObjectURL(f); i.onload = function () { ok(i); }; i.onerror = no; i.src = u; }); }
  function dims(x) { return x.rot % 180 ? [x.h, x.w] : [x.w, x.h]; }

  function draw() {
    var g = document.getElementById('pmG'); if (!g) return;
    var n = P.items.length;
    document.getElementById('pmN').textContent = n ? n + ' picture' + (n === 1 ? '' : 's') : '';
    document.getElementById('pmClr').hidden = !n;
    document.getElementById('pmGo').disabled = !n;
    g.innerHTML = n ? P.items.map(function (x, i) {
      return '<div class="pm-t" data-id="' + x.id + '"><div class="pm-t__img"><img src="' + x.url + '" alt="" style="transform:rotate(' + x.rot + 'deg)' + (x.rot % 180 ? ' scale(' + Math.min(1, Math.max(x.w, x.h) / Math.min(x.w, x.h) * .75) + ')' : '') + '"></div>' +
        '<span class="pm-t__n">' + (i + 1) + '</span><span class="pm-t__g" data-grip title="Drag to move">' + ic('grip') + '</span>' +
        '<div class="pm-t__a"><button type="button" data-mv="-1" title="Move earlier"' + (i ? '' : ' disabled') + '>' + ic('left') + '</button><button type="button" data-rot title="Turn">' + ic('rot') + '</button><button type="button" data-mv="1" title="Move later"' + (i < n - 1 ? '' : ' disabled') + '>' + ic('right') + '</button><button type="button" data-rm title="Remove">' + ic('x') + '</button></div></div>';
    }).join('') + '<label class="pm-t pm-more"><input type="file" accept="image/*" multiple hidden>' + ic('up') + '<span>Add more</span></label>'
      : '<label class="pm-empty"><input type="file" accept="image/*" multiple hidden>' + ic('pic') + '<b>Add or drop pictures here</b><span>They become one PDF or one picture. Nothing is uploaded.</span></label>';
    g.querySelectorAll('input[type=file]').forEach(function (i) { i.onchange = function () { add(this.files); this.value = ''; }; });
    g.querySelectorAll('.pm-t[data-id]').forEach(function (t) {
      var id = +t.getAttribute('data-id'), at = function () { return P.items.map(function (x) { return x.id; }).indexOf(id); };
      t.querySelectorAll('[data-mv]').forEach(function (b) { b.onclick = function () { var i = at(), j = i + +b.getAttribute('data-mv'); if (j < 0 || j >= P.items.length) return; var x = P.items.splice(i, 1)[0]; P.items.splice(j, 0, x); draw(); }; });
      t.querySelector('[data-rot]').onclick = function () { var x = P.items[at()]; x.rot = (x.rot + 90) % 360; draw(); };
      t.querySelector('[data-rm]').onclick = function () { var x = P.items.splice(at(), 1)[0]; URL.revokeObjectURL(x.url); draw(); };
    });
    drag(g);
    preview();
  }
  /* drag a picture to a new place: anywhere on it with a mouse, by the handle with a finger */
  function drag(g) {
    g.querySelectorAll('.pm-t[data-id]').forEach(function (t) {
      t.onpointerdown = function (e) {
        if (e.button > 0 || e.target.closest('button')) return;
        var touch = e.pointerType !== 'mouse'; if (touch && !e.target.closest('[data-grip]')) return;
        var sx = e.clientX, sy = e.clientY, on = false, ghost, id = +t.getAttribute('data-id');
        var move = function (ev) {
          if (!on) { if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 6) return; on = true; t.classList.add('is-drag'); ghost = t.cloneNode(true); ghost.className = 'pm-t pm-ghost'; var r = t.getBoundingClientRect(); ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px'; document.body.appendChild(ghost); }
          ev.preventDefault();
          ghost.style.transform = 'translate(' + (ev.clientX - ghost.offsetWidth / 2) + 'px,' + (ev.clientY - ghost.offsetHeight / 2) + 'px)';
          ghost.style.display = 'none'; var over = document.elementFromPoint(ev.clientX, ev.clientY); ghost.style.display = '';
          var o = over && over.closest('.pm-t[data-id]'); if (!o || o === t) return;
          var r2 = o.getBoundingClientRect(), after = ev.clientX > r2.left + r2.width / 2;
          g.insertBefore(t, after ? o.nextSibling : o);
        };
        var up = function () {
          document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
          if (!on) return; t.classList.remove('is-drag'); if (ghost) ghost.remove();
          var ids = [].map.call(g.querySelectorAll('.pm-t[data-id]'), function (x) { return +x.getAttribute('data-id'); }), by = {};
          P.items.forEach(function (x) { by[x.id] = x; }); P.items = ids.map(function (k) { return by[k]; }); draw();
        };
        document.addEventListener('pointermove', move, { passive: false }); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      };
    });
  }
  function sel(id, label, val, list) { return '<label class="field"><span>' + label + '</span><select class="hq-in" data-o="' + id + '">' + list.map(function (o) { return '<option value="' + o[0] + '"' + (String(val) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>'; }
  function opts() {
    var el = document.getElementById('pmOpts'); if (!el) return;
    document.querySelectorAll('#pmOut [data-v]').forEach(function (x) { x.classList.toggle('is-on', x.getAttribute('data-v') === P.out); });
    el.innerHTML = P.out === 'pdf'
      ? '<div class="pm-2">' + sel('size', 'Page size', P.size, [['fit', 'Same as each picture'], ['a4', 'A4'], ['letter', 'Letter'], ['a5', 'A5']]) + sel('orient', 'Orientation', P.orient, [['auto', 'Follow the picture'], ['portrait', 'Portrait'], ['landscape', 'Landscape']]) + '</div>' +
        '<div class="pm-2">' + sel('margin', 'Margins', P.margin, [['none', 'None'], ['small', 'Small'], ['large', 'Large']]) + sel('fit', 'Picture on the page', P.fit, [['contain', 'Whole picture'], ['cover', 'Fill the page']]) + '</div>' +
        sel('quality', 'Quality', P.quality, [['high', 'High (bigger file)'], ['standard', 'Standard'], ['small', 'Small file (for email)']])
      : sel('layout', 'Arrange', P.layout, [['vertical', 'One under another'], ['horizontal', 'Side by side'], ['grid', 'Grid']]) +
        '<div class="pm-2">' + (P.layout === 'grid' ? sel('cols', 'Columns', P.cols, [[2, '2'], [3, '3'], [4, '4'], [5, '5']]) : '') + sel('gap', 'Space between', P.gap, [['none', 'None'], ['small', 'Small'], ['large', 'Large']]) + '</div>' +
        '<div class="pm-2">' + sel('bg', 'Background', P.bg, [['#ffffff', 'White'], ['#000000', 'Black'], ['#f4efe6', 'Cream'], ['transparent', 'None (PNG)']]) + sel('fmt', 'Format', P.fmt, [['jpg', 'JPG'], ['png', 'PNG']]) + '</div>' +
        sel('width', P.layout === 'horizontal' ? 'Height' : 'Width', P.width, [[1080, '1080 px'], [1600, '1600 px'], [2400, '2400 px'], [3200, '3200 px']]);
    el.querySelectorAll('[data-o]').forEach(function (s) { s.onchange = function () { var k = s.getAttribute('data-o'); P[k] = /^(cols|width)$/.test(k) ? +s.value : s.value; if (k === 'bg' && s.value === 'transparent') P.fmt = 'png'; if (k === 'fmt' && s.value === 'jpg' && P.bg === 'transparent') P.bg = '#ffffff'; opts(); preview(); }; });
    var go = document.querySelector('#pmGo span'); if (go) go.textContent = P.out === 'pdf' ? 'Download PDF' : 'Download ' + P.fmt.toUpperCase();
  }

  /* ---------- drawing ---------- */
  function paint(ctx, x, dx, dy, dw, dh) {
    ctx.save(); ctx.translate(dx + dw / 2, dy + dh / 2); ctx.rotate(x.rot * Math.PI / 180);
    var w = x.rot % 180 ? dh : dw, h = x.rot % 180 ? dw : dh; ctx.drawImage(x.bm, -w / 2, -h / 2, w, h); ctx.restore();
  }
  /* where a picture of size (w,h) goes in a box: whole picture (contain) or filling it (cover) */
  function place(w, h, bw, bh, mode) { var s = mode === 'cover' ? Math.max(bw / w, bh / h) : Math.min(bw / w, bh / h); return [(bw - w * s) / 2, (bh - h * s) / 2, w * s, h * s]; }
  /* the page for one picture, in PDF points */
  function page(x) {
    var d = dims(x), land = P.orient === 'landscape' || (P.orient === 'auto' && d[0] > d[1]), sz;
    if (P.size === 'fit') { var k = 842 / Math.max(d[0], d[1]); sz = [d[0] * k, d[1] * k]; if (P.orient === 'portrait' && sz[0] > sz[1]) sz = [sz[1], sz[0]]; if (P.orient === 'landscape' && sz[1] > sz[0]) sz = [sz[1], sz[0]]; }
    else { sz = SIZES[P.size].slice(); if (land) sz = [sz[1], sz[0]]; }
    return sz;
  }
  /* one page as a JPEG: the picture on white at the chosen quality */
  function pageJpeg(x) {
    var pg = page(x), m = MARG[P.margin], Q = { high: [2.6, .92], standard: [1.9, .85], small: [1.25, .75] }[P.quality];
    var d = dims(x), bw = pg[0] - m * 2, bh = pg[1] - m * 2, pl = place(d[0], d[1], bw, bh, P.fit);
    /* pixels: enough for the chosen quality, never more than the picture has */
    var scale = Math.min(Q[0], Math.max(d[0] / pl[2], d[1] / pl[3]));
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(pg[0] * scale)); c.height = Math.max(1, Math.round(pg[1] * scale));
    var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.save(); ctx.beginPath(); ctx.rect(m * scale, m * scale, bw * scale, bh * scale); ctx.clip();
    paint(ctx, x, (m + pl[0]) * scale, (m + pl[1]) * scale, pl[2] * scale, pl[3] * scale); ctx.restore();
    return new Promise(function (ok) { c.toBlob(function (b) { b.arrayBuffer().then(function (buf) { ok({ w: c.width, h: c.height, pw: pg[0], ph: pg[1], data: new Uint8Array(buf) }); }); }, 'image/jpeg', Q[1]); });
  }
  /* a small PDF writer: one JPEG per page */
  function pdf(pages) {
    var enc = new TextEncoder(), parts = [], off = 0, xref = [];
    var push = function (x) { var u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); off += u.length; };
    var obj = function (n, body, stream) { xref[n] = off; push(n + ' 0 obj\n' + body); if (stream) { push('\nstream\n'); push(stream); push('\nendstream'); } push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[\u0080-ÿ]/g, 'x')); // header (binary marker kept simple)
    var n = pages.length, kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');
    pages.forEach(function (p, i) {
      var po = 3 + i * 3, co = po + 1, io = po + 2, f = function (v) { return (Math.round(v * 100) / 100).toString(); };
      var cs = enc.encode('q ' + f(p.pw) + ' 0 0 ' + f(p.ph) + ' 0 0 cm /Im' + i + ' Do Q');
      obj(po, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f(p.pw) + ' ' + f(p.ph) + '] /Resources << /XObject << /Im' + i + ' ' + io + ' 0 R >> >> /Contents ' + co + ' 0 R >>');
      obj(co, '<< /Length ' + cs.length + ' >>', cs);
      obj(io, '<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.data.length + ' >>', p.data);
    });
    var total = 3 + n * 3, xo = off, x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (var k = 1; k < total; k++) x += String(xref[k]).padStart(10, '0') + ' 00000 n \n';
    push(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R /Info << /Producer (Ciel Admin) >> >>\nstartxref\n' + xo + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }
  /* everything combined into one picture */
  function combined(maxSide) {
    var L = P.items, gap = GAPS[P.gap], W = maxSide || P.width, c = document.createElement('canvas'), boxes = [];
    if (P.layout === 'vertical') { var y = 0; L.forEach(function (x) { var d = dims(x), h = W * d[1] / d[0]; boxes.push([0, y, W, h]); y += h + gap; }); c.width = W; c.height = y - gap; }
    else if (P.layout === 'horizontal') { var xx = 0; L.forEach(function (x) { var d = dims(x), w = W * d[0] / d[1]; boxes.push([xx, 0, w, W]); xx += w + gap; }); c.width = xx - gap; c.height = W; }
    else {
      var cols = Math.min(P.cols, L.length), cw = (W - gap * (cols - 1)) / cols, yy = 0;
      for (var r = 0; r < L.length; r += cols) {
        var row = L.slice(r, r + cols), rh = Math.max.apply(null, row.map(function (x) { var d = dims(x); return cw * d[1] / d[0]; }));
        row.forEach(function (x, j) { var d = dims(x), h = cw * d[1] / d[0]; boxes.push([j * (cw + gap), yy + (rh - h) / 2, cw, h]); });
        yy += rh + gap;
      }
      c.width = W; c.height = yy - gap;
    }
    /* browsers can't make pictures bigger than about 16,000 px on a side (or 16 million pixels on iPhones) */
    var lim = Math.min(1, 16000 / Math.max(c.width, c.height), Math.sqrt(16e6 / (c.width * c.height)));
    if (lim < 1) { c.width = Math.floor(c.width * lim); c.height = Math.floor(c.height * lim); boxes = boxes.map(function (bx) { return bx.map(function (v) { return v * lim; }); }); }
    c.width = Math.max(1, Math.round(c.width)); c.height = Math.max(1, Math.round(c.height));
    var ctx = c.getContext('2d');
    if (P.bg !== 'transparent' || P.fmt === 'jpg') { ctx.fillStyle = P.bg === 'transparent' ? '#fff' : P.bg; ctx.fillRect(0, 0, c.width, c.height); }
    L.forEach(function (x, i) { var bx = boxes[i]; paint(ctx, x, bx[0], bx[1], bx[2], bx[3]); });
    return { canvas: c, scaled: lim < 1 };
  }
  function preview() {
    var el = document.getElementById('pmPrev'); if (!el) return;
    if (!P.items.length) { el.innerHTML = ''; return; }
    clearTimeout(P.pt); P.pt = setTimeout(function () {
      if (P.out === 'image') {
        var r = combined(Math.min(600, P.width)), c = r.canvas; c.className = 'pm-pc';
        el.innerHTML = '<p class="pm-ph">Preview · ' + Math.round(c.width * P.width / Math.min(600, P.width)) + ' × ' + Math.round(c.height * P.width / Math.min(600, P.width)) + ' px</p>'; el.appendChild(c);
      } else {
        var x = P.items[0], pg = page(x), s = 220 / Math.max(pg[0], pg[1]), m = MARG[P.margin], d = dims(x), pl = place(d[0], d[1], pg[0] - m * 2, pg[1] - m * 2, P.fit);
        var c2 = document.createElement('canvas'); c2.width = Math.round(pg[0] * s * 2); c2.height = Math.round(pg[1] * s * 2); c2.className = 'pm-pg';
        var ctx = c2.getContext('2d'), k = s * 2; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c2.width, c2.height); ctx.save(); ctx.beginPath(); ctx.rect(m * k, m * k, (pg[0] - m * 2) * k, (pg[1] - m * 2) * k); ctx.clip(); paint(ctx, x, (m + pl[0]) * k, (m + pl[1]) * k, pl[2] * k, pl[3] * k); ctx.restore();
        el.innerHTML = '<p class="pm-ph">Page 1 of ' + P.items.length + '</p>'; el.appendChild(c2);
      }
    }, 120);
  }
  function save(blob, name) {
    var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  function go() {
    if (!P.items.length) return;
    var bt = document.getElementById('pmGo'), msg = document.getElementById('pmMsg'), name = (P.name || 'ciel-document').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'ciel-document';
    bt.disabled = true; msg.textContent = 'Making it…';
    var done = function (t) { bt.disabled = false; msg.textContent = t || ''; };
    setTimeout(function () {
      if (P.out === 'pdf') {
        var out = [], i = 0;
        var next = function () {
          if (i >= P.items.length) { var b = pdf(out); save(b, name + '.pdf'); return done('Saved ' + name + '.pdf · ' + (b.size > 1048576 ? (b.size / 1048576).toFixed(1) + ' MB' : Math.round(b.size / 1024) + ' KB')); }
          msg.textContent = 'Page ' + (i + 1) + ' of ' + P.items.length + '…';
          pageJpeg(P.items[i++]).then(function (p) { out.push(p); setTimeout(next, 0); }, function () { done('Something went wrong making the PDF.'); });
        };
        next();
      } else {
        try {
          var r = combined(), type = P.fmt === 'png' ? 'image/png' : 'image/jpeg';
          r.canvas.toBlob(function (b) { if (!b) return done('That picture is too big for this browser. Try a smaller size.'); save(b, name + '.' + P.fmt); done('Saved ' + name + '.' + P.fmt + ' · ' + r.canvas.width + ' × ' + r.canvas.height + ' px' + (r.scaled ? ' (made smaller to fit)' : '')); }, type, .92);
        } catch (e) { done('That picture is too big for this browser. Try a smaller size.'); }
      }
    }, 30);
  }
  window.HQPdf = { init: function (h) { H = h; }, render: render };
})();
