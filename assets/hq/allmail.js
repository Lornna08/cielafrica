/* ============================================================
   CIEL ADMIN — All Mail: the owner's own email accounts (Gmail and the
   business mailboxes of her other projects) in one place, apart from
   the Ciel inbox. Live over IMAP/SMTP; passwords stay on the server.
   ============================================================ */
(function () {
  var H, A = { acct: 'all', folder: 'INBOX', cat: 'primary', page: 0, q: '', accounts: null, folders: {}, list: [], checked: {}, unseen: {}, total: 0, lists: {}, reads: {}, open: {}, shut: false, home: 'all' };
  var CATS = [['primary', 'Primary'], ['promotions', 'Promotions'], ['social', 'Social'], ['updates', 'Updates'], ['forums', 'Forums']];
  /* what was last seen is kept on this device, so the page opens at once and refreshes in the background */
  function saveC() { try { var keys = Object.keys(A.lists).sort(function (a, b) { return A.lists[b].at - A.lists[a].at; }).slice(0, 8), l = {}; keys.forEach(function (k) { l[k] = A.lists[k]; }); localStorage.setItem('am_c', JSON.stringify({ accounts: A.accounts, unseen: A.unseen, folders: A.folders, lists: l, home: A.home })); } catch (e) { } }
  (function () { try { var c = JSON.parse(localStorage.getItem('am_c') || 'null'); if (c) { A.accounts = c.accounts || null; A.unseen = c.unseen || {}; A.folders = c.folders || {}; A.lists = c.lists || {}; A.home = c.home || 'all'; } var u = JSON.parse(localStorage.getItem('am_ui') || 'null'); if (u) { A.open = u.open || {}; A.shut = !!u.shut; } } catch (e) { } })();
  var esc = function (s) { return H.esc(s); };
  var IC = {
    pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>', send: '<path d="M4 12l16-8-6 16-3-7z"/>', file: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>', box: '<path d="M3 7h18v4H3zM5 11v9h14v-9"/><path d="M10 15h4"/>', alert: '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h0"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', x2: '<path d="M6 6l12 12M18 6 6 18"/>', dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    reply: '<path d="M10 8L4 13l6 5"/><path d="M4 13h10a6 6 0 0 1 6 6"/>', all: '<path d="M8 8l-5 5 5 5"/><path d="M13 8l-5 5 5 5"/><path d="M8 13h7a6 6 0 0 1 6 6"/>', fwd: '<path d="M14 8l6 5-6 5"/><path d="M20 13H10a6 6 0 0 0-6 6"/>', star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', back: '<path d="M15 18l-6-6 6-6"/>', ref: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>', clip: '<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', out: '<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>', layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'
  };
  var ic = function (n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>'; };
  var COLORS = ['#ff5a1f', '#2563eb', '#16a34a', '#9333ea', '#db2777', '#0891b2', '#ca8a04', '#4f46e5'];
  var SW = ['#2F5BEA', '#DC3B30', '#1F9D6A', '#F08A24', '#6D55D9', '#0EA5A4', '#D6336C', '#64748B'];
  function av(a) { var n = (a && (a.name || a.address)) || '?', h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0; var ini = n.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).map(function (x) { return x[0]; }).slice(0, 2).join('').toUpperCase() || '?'; return '<span class="mx-av" style="background:' + COLORS[h % COLORS.length] + '">' + ini + '</span>'; }
  var who = function (l) { return (l || []).map(function (x) { return x.name || x.address; }).join(', '); };
  var full = function (l) { return (l || []).map(function (x) { return x.name ? x.name + ' <' + x.address + '>' : x.address; }).join(', '); };
  function when(t) { var d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : d.getFullYear() === n.getFullYear() ? d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function qs(o) { return Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function acc(id) { return (A.accounts || []).filter(function (a) { return a.id === id; })[0]; }
  function key(m) { return m.acct + ':' + m.uid; }
  function api(r, o, b) { return H.api('/api/hq?route=' + r + (o ? '&' + qs(o) : ''), b); }
  function fl() { return A.acct === 'all' ? null : A.folders[A.acct]; }
  function sentLike() { var f = fl(); return !!f && A.folder === f.sent; }

  function render(el, id) {
    A.el = el;
    A.wantHome = id === '';
    if (id !== undefined) { var nid = id || A.home || 'all'; if (nid !== A.acct || A.folder !== 'INBOX') { A.acct = nid; A.folder = 'INBOX'; A.page = 0; A.q = ''; A.checked = {}; A.sel = null; } }
    if (A.accounts) paint(el);
    else el.innerHTML = '<div class="mx2-loading"><i class="sk" style="width:40%;height:22px"></i><i class="sk" style="height:300px"></i></div>';
    api('am-accounts').then(function (r) {
      var same = JSON.stringify(A.accounts) === JSON.stringify(r.accounts || []) && A.home === (r.home || 'all');
      if (A.wantHome && A.acct === 'all' && r.home && r.home !== 'all') { A.acct = r.home; A.folder = 'INBOX'; same = false; }
      A.wantHome = false;
      A.accounts = r.accounts || []; A.home = r.home || 'all'; saveC();
      if (!same || !el.querySelector('.mx2,.am-first')) paint(el); if (H.navs) H.navs();
    }, function (e) { if (!A.accounts) el.innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; });
  }
  function paint(el) {
    {
      top();
      if (!A.accounts.length) { el.innerHTML = '<div class="card card__b am-first"><span class="am-first__i">' + ic('layers') + '</span><h2>All your email in one place</h2><p class="muted">Gmail and your business mailboxes, side by side.</p><button class="b b--p" id="amFirst">' + ic('plus') + '<span>Add an email account</span></button></div>'; el.querySelector('#amFirst').onclick = function () { addModal(); }; return; }
      if (A.acct !== 'all' && (!acc(A.acct) || acc(A.acct).signedOut)) { var so = acc(A.acct); A.acct = 'all'; A.folder = 'INBOX'; if (so && !so.ciel) setTimeout(function () { addModal(so); }, 50); }
      el.innerHTML = '<div class="mx2 am"><aside class="mx2-nav"><div class="am-top"><button class="b b--p mx2-new" id="amNew">' + ic('pen') + '<span>Compose</span></button><button type="button" class="am-pick" id="amPick"></button></div><nav id="amNav"></nav></aside>' +
        '<section class="mx2-list"><div class="mx2-lh"><label class="mx2-chk" title="Select all"><input type="checkbox" id="amAll"></label><div class="mx2-bulk" id="amBulk" hidden><button class="b b--sm" data-bulk="archive">Archive</button><button class="b b--sm" data-bulk="read">Mark read</button><button class="b b--sm" data-bulk="unread">Unread</button><button class="b b--sm" data-bulk="trash">Delete</button></div><label class="mx2-q" id="amQw">' + ic('search') + '<input id="amQ" type="search" placeholder="Search mail" value="' + esc(A.q) + '"></label><button class="b b--sm b--ghost mx2-icon" id="amRf" title="Refresh">' + ic('ref') + '</button></div><div id="amCats" class="am-cats" hidden></div><div id="amErr"></div><div id="amItems" class="mx2-items"></div></section>' +
        '<section class="mx2-read" id="amRead"><div class="mx2-empty">' + ic('mail') + '<p>Select an email to read it</p></div></section></div>';
      el.querySelector('#amNew').onclick = function () { compose({ acct: A.acct !== 'all' ? A.acct : (A.accounts.filter(function (a) { return !a.signedOut; })[0] || {}).id }); };
      el.querySelector('#amPick').onclick = function () { el.querySelector('.mx2').classList.toggle('am-navon'); };
      el.querySelector('#amRf').onclick = function () { load(); poll(); };
      var qi = el.querySelector('#amQ'), qt; qi.oninput = function () { clearTimeout(qt); qt = setTimeout(function () { A.q = qi.value.trim(); A.page = 0; load(); }, 450); };
      el.querySelector('#amAll').onchange = function () { var on = this.checked; A.checked = {}; if (on) A.list.forEach(function (m) { A.checked[key(m)] = 1; }); paintList(); };
      el.querySelectorAll('[data-bulk]').forEach(function (b) { b.onclick = function () { bulk(b.getAttribute('data-bulk')); }; });
      if (A.acct !== 'all' && !A.folders[A.acct]) folders(A.acct);
      nav(); load(); poll();
    }
  }
  /* Add an account and Manage accounts sit at the top right of the page */
  function top() {
    var t = document.getElementById('topx'); if (!t || location.hash.indexOf('#allmail') !== 0) return;
    if (!t.querySelector('#amAdd')) { t.innerHTML = '<button class="b b--sm" id="amMng" title="Manage accounts">' + ic('gear') + '<span class="am-tl">Accounts</span></button><button class="b b--p b--sm" id="amAdd" title="Add an account">' + ic('plus') + '<span class="am-tl">Add account</span></button>'; t.querySelector('#amAdd').onclick = function () { addModal(); }; t.querySelector('#amMng').onclick = manage; }
    t.querySelector('#amMng').hidden = !(A.accounts || []).length;
  }
  function folders(id) { api('am-folders', { acct: id }).then(function (f) { A.folders[id] = f; saveC(); nav(); }, function () { }); }
  /* the page's own menu: All inboxes, then the accounts (a group that folds away), each opening to show its
     folders, and dragged by the handle to change their order. On phones it folds into one bar. */
  function nav() {
    var n = document.getElementById('amNav'); if (!n) return;
    var unseen = function (id) { var s = A.unseen[id]; return s && s.unseen ? '<i>' + (s.unseen > 999 ? '999+' : s.unseen) + '</i>' : s && s.error ? '<i class="am-bad" title="' + esc(s.error) + '">!</i>' : ''; };
    var tot = Object.keys(A.unseen).reduce(function (t, k) { return t + (A.unseen[k].unseen || 0); }, 0);
    var cur = A.acct === 'all' ? null : acc(A.acct), pick = document.getElementById('amPick');
    if (pick) pick.innerHTML = '<span class="mx2-dot" style="background:' + (cur ? esc(cur.color) : 'var(--ink)') + '"></span><b>' + esc(cur ? cur.label + (A.folder !== 'INBOX' ? ' · ' + folderLabel(cur, A.folder) : '') : 'All inboxes') + '</b>' + (function () { var x = cur ? ((A.unseen[cur.id] || {}).unseen || 0) : tot; return x ? '<i>' + (x > 999 ? '999+' : x) + '</i>' : ''; })() + ic('down');
    var h = '<button class="mx2-f' + (A.acct === 'all' ? ' is-on' : '') + '" data-a="all" data-f="INBOX">' + ic('layers') + '<span>All inboxes</span>' + (tot ? '<i>' + (tot > 999 ? '999+' : tot) + '</i>' : '') + '</button>' +
      '<button class="mx2-nh am-gh' + (A.shut ? ' is-shut' : '') + '" id="amGh" type="button"><span>Accounts</span>' + ic('down') + '</button><div class="am-grps"' + (A.shut ? ' hidden' : '') + '>';
    A.accounts.forEach(function (a) {
      var on = A.acct === a.id, open = !a.signedOut && (A.open[a.id] || on), f = A.folders[a.id];
      h += '<div class="am-grp" data-id="' + a.id + '"><div class="am-acc-r"><span class="am-grip" data-grip title="Drag to move">' + ic('grip') + '</span>';
      if (a.signedOut) h += '<button class="mx2-f am-acc is-out" data-in="' + a.id + '" title="Sign in to ' + esc(a.email) + '"><span class="mx2-dot" style="background:' + esc(a.color) + '"></span><span class="am-acc__t"><b>' + esc(a.label) + '</b><small>Signed out</small></span></button></div>';
      else {
        h += '<button class="mx2-f am-acc' + (on && A.folder === 'INBOX' ? ' is-on' : '') + '" data-a="' + a.id + '" data-f="INBOX" title="' + esc(a.email) + '"><span class="mx2-dot" style="background:' + esc(a.color) + '"></span><span class="am-acc__t"><b>' + esc(a.label) + '</b><small>' + esc(a.email) + '</small></span>' + unseen(a.id) + '</button>' +
          '<button type="button" class="am-exp' + (open ? ' is-open' : '') + '" data-x="' + a.id + '" title="' + (open ? 'Hide folders' : 'Show folders') + '">' + ic('down') + '</button></div>';
        if (open) h += '<div class="am-subs">' + (f ? FOLD.map(function (x) { return f[x[0]] ? '<button class="mx2-f am-sub' + (on && A.folder === f[x[0]] ? ' is-on' : '') + '" data-a="' + a.id + '" data-f="' + esc(f[x[0]]) + '">' + ic(x[2]) + '<span>' + folderLabel(a, f[x[0]]) + '</span></button>' : ''; }).join('') : '<i class="sk am-sk"></i><i class="sk am-sk"></i>') + '</div>';
      }
      h += '</div>';
    });
    n.innerHTML = h + '</div>';
    n.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () {
      A.acct = b.getAttribute('data-a'); A.folder = b.getAttribute('data-f'); A.page = 0; A.checked = {}; A.el.querySelector('.mx2').classList.remove('is-reading', 'am-navon');
      if (A.acct !== 'all' && !A.folders[A.acct]) folders(A.acct);
      try { history.replaceState(null, '', '#allmail' + (A.acct === 'all' ? '' : '/' + A.acct)); } catch (e) { }
      nav(); load();
    }; });
    n.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-x'), was = A.open[id] || A.acct === id; A.open[id] = !was; if (A.acct === id && was) A.open[id] = false; if (A.open[id] && !A.folders[id]) folders(id); keepUi(); nav(); }; });
    n.querySelectorAll('[data-in]').forEach(function (b) { b.onclick = function () { var a = acc(b.getAttribute('data-in')); if (a && a.ciel) api('am-add', null, { ciel: true }).then(function () { A.accounts = null; A.lists = {}; render(A.el); }, function (e) { H.toast(e.message, 'err'); }); else addModal(a); }; });
    n.querySelector('#amGh').onclick = function () { A.shut = !A.shut; keepUi(); nav(); };
    drag(n.querySelector('.am-grps'));
    top();
  }
  var FOLD = [['sent', 'Sent', 'send'], ['drafts', 'Drafts', 'file'], ['archive', 'Archive', 'box'], ['junk', 'Spam', 'alert'], ['trash', 'Trash', 'trash']];
  function folderLabel(a, path) { var f = A.folders[a.id] || {}, x = FOLD.filter(function (y) { return f[y[0]] === path; })[0]; return x ? (x[0] === 'archive' && a.kind === 'gmail' ? 'All mail' : x[1]) : path; }
  function keepUi() { try { localStorage.setItem('am_ui', JSON.stringify({ open: A.open, shut: A.shut })); } catch (e) { } }
  /* drag an account by its handle (mouse or finger) to put it higher or lower */
  function drag(list) {
    if (!list) return;
    list.querySelectorAll('[data-grip]').forEach(function (g) {
      g.onpointerdown = function (e) {
        e.preventDefault(); var row = g.closest('.am-grp'); row.classList.add('is-drag'); try { g.setPointerCapture(e.pointerId); } catch (x) { }
        g.onpointermove = function (ev) {
          var sib = Array.prototype.slice.call(list.querySelectorAll('.am-grp'));
          sib.forEach(function (s) { if (s === row) return; var r = (s.querySelector('.am-acc-r') || s).getBoundingClientRect(), mid = r.top + r.height / 2, before = sib.indexOf(s) < sib.indexOf(row);
            if (before && ev.clientY < mid) list.insertBefore(row, s); else if (!before && ev.clientY > mid) list.insertBefore(row, s.nextSibling); sib = Array.prototype.slice.call(list.querySelectorAll('.am-grp')); });
        };
        g.onpointerup = g.onpointercancel = function () {
          g.onpointermove = g.onpointerup = g.onpointercancel = null; row.classList.remove('is-drag');
          var ids = Array.prototype.map.call(list.querySelectorAll('.am-grp'), function (x) { return x.getAttribute('data-id'); });
          if (ids.join() !== A.accounts.map(function (a) { return a.id; }).join()) reorder(ids);
        };
      };
    });
  }
  function reorder(ids) {
    A.accounts.sort(function (a, b) { return ids.indexOf(a.id) - ids.indexOf(b.id); }); saveC(); nav();
    api('am-order', null, { ids: ids }).then(function (r) { A.accounts = r.accounts; saveC(); }, function (e) { H.toast(e.message, 'err'); });
  }

  function hasTabs() { if (A.folder !== 'INBOX' || A.q) return false; return A.acct === 'all' ? (A.accounts || []).some(function (a) { return a.kind === 'gmail'; }) : (acc(A.acct) || {}).kind === 'gmail'; }
  function cats() {
    var el = document.getElementById('amCats'); if (!el) return; var on = hasTabs(); el.hidden = !on; if (!on) return;
    var n = function (k) { return Object.keys(A.unseen).reduce(function (t, id) { if (A.acct !== 'all' && id !== A.acct) return t; var c = A.unseen[id] && A.unseen[id].cats; return t + (c && c[k] || 0); }, 0); };
    el.innerHTML = CATS.map(function (c) { var x = n(c[0]); return '<button type="button" data-k="' + c[0] + '"' + (A.cat === c[0] ? ' class="is-on"' : '') + '>' + c[1] + (x ? '<i>' + (x > 99 ? '99+' : x) + '</i>' : '') + '</button>'; }).join('');
    el.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { A.cat = b.getAttribute('data-k'); A.page = 0; A.checked = {}; cats(); load(); }; });
  }
  function load() {
    var bx = document.getElementById('amItems'); if (!bx) return;
    cats();
    var cat = hasTabs() ? A.cat : '', want = [A.acct, A.folder, cat, A.page, A.q].join('|'), c = A.lists[want], rf = document.getElementById('amRf'); A.want = want;
    if (c) { A.list = c.items; A.total = c.total; errs(c.errors); paintList(); }
    else bx.innerHTML = Array(7).join('<div class="mx2-it is-sk"><span class="mx-av sk"></span><div><i class="sk" style="width:40%"></i><i class="sk" style="width:80%"></i><i class="sk" style="width:65%"></i></div></div>');
    if (rf) rf.classList.add('is-spin');
    api('am-list', { acct: A.acct, folder: A.folder, page: A.page, q: A.q, cat: cat }).then(function (r) {
      if (A.want !== want) return; if (rf) rf.classList.remove('is-spin');
      var items = r.items || [], ch = !c || JSON.stringify(c.items) !== JSON.stringify(items);
      A.lists[want] = { items: items, total: r.total || 0, errors: r.errors || [], at: Date.now() }; if (!A.q) saveC();
      A.list = items; A.total = r.total || 0; errs(r.errors); if (ch) paintList();
    }, function (e) { if (A.want !== want) return; if (rf) rf.classList.remove('is-spin'); if (!c) bx.innerHTML = '<p class="mx-err">' + esc(e.message) + '</p>'; else H.toast(e.message); });
  }
  function errs(l) { var er = document.getElementById('amErr'); if (er) er.innerHTML = (l || []).map(function (x) { return '<p class="mx-err am-err">' + esc(x) + '</p>'; }).join(''); }
  function tag(m) { if (A.acct !== 'all') return ''; var a = acc(m.acct); return a ? '<span class="mx2-tag" style="--tc:' + esc(a.color) + '">' + esc(a.label) + '</span>' : ''; }
  function paintList() {
    var bx = document.getElementById('amItems'); if (!bx) return;
    var nChk = Object.keys(A.checked).length;
    document.getElementById('amBulk').hidden = !nChk; document.getElementById('amQw').hidden = !!nChk;
    bx.innerHTML = (A.list.length ? A.list.map(function (m, i) {
      var other = sentLike() ? m.to : m.from, k = key(m);
      return '<div class="mx2-it' + (m.seen ? '' : ' is-new') + (A.sel && key(A.sel) === k ? ' is-on' : '') + '" data-i="' + i + '"><label class="mx2-chk" data-stop><input type="checkbox" data-c="' + esc(k) + '"' + (A.checked[k] ? ' checked' : '') + '></label>' + av(other[0]) +
        '<div class="mx2-m"><div class="mx2-r1"><b>' + esc((sentLike() ? 'To: ' : '') + (who(other) || '(unknown)')) + '</b><time>' + when(m.date) + '</time></div><div class="mx2-r2">' + (m.flagged ? '<span class="mx2-star">★</span>' : '') + esc(m.subject) + (m.attachments ? ' <span class="mx2-clip">' + ic('clip') + '</span>' : '') + '</div><div class="mx2-r3">' + tag(m) + esc(m.snippet || '') + '</div></div>' +
        '<div class="mx2-hover" data-stop><button title="Archive" data-q="archive">' + ic('box') + '</button><button title="Delete" data-q="trash">' + ic('trash') + '</button><button title="' + (m.seen ? 'Mark unread' : 'Mark read') + '" data-q="' + (m.seen ? 'unread' : 'read') + '">' + ic('mail') + '</button></div></div>';
    }).join('') : '<div class="mx2-empty" style="padding:3rem 1rem">' + ic('inbox') + '<p>' + (A.q ? 'No emails match “' + esc(A.q) + '”.' : 'Nothing here.') + '</p></div>') +
      (A.acct !== 'all' && (A.total > (A.page + 1) * 30 || A.page) ? '<div class="mx2-pg"><button class="b b--sm" id="amPrev"' + (A.page ? '' : ' disabled') + '>Newer</button><span>' + (A.page * 30 + 1) + '–' + Math.min(A.total, (A.page + 1) * 30) + ' of ' + A.total + '</span><button class="b b--sm" id="amNext"' + (A.total > (A.page + 1) * 30 ? '' : ' disabled') + '>Older</button></div>' : '');
    bx.querySelectorAll('.mx2-it[data-i]').forEach(function (row) {
      var m = A.list[+row.getAttribute('data-i')];
      row.onclick = function (e) { if (e.target.closest('[data-stop]')) return; A.sel = m; m.seen = true; paintList(); open(m); };
      row.querySelectorAll('[data-q]').forEach(function (b) { b.onclick = function () { act([m], b.getAttribute('data-q')); }; });
    });
    bx.querySelectorAll('[data-c]').forEach(function (c) { c.onchange = function () { if (c.checked) A.checked[c.getAttribute('data-c')] = 1; else delete A.checked[c.getAttribute('data-c')]; paintList(); }; });
    var pv = bx.querySelector('#amPrev'), nx = bx.querySelector('#amNext');
    if (pv) pv.onclick = function () { A.page--; load(); }; if (nx) nx.onclick = function () { A.page++; load(); };
  }
  /* actions run per account (the "All inboxes" list mixes several) */
  function act(ms, op) {
    var by = {}; ms.forEach(function (m) { var k = m.acct + '\n' + m.folder; (by[k] = by[k] || []).push(m.uid); });
    return (op === 'trash' ? HQAsk.confirm(ms.length > 1 ? 'Delete ' + ms.length + ' emails?' : 'Delete this email?') : Promise.resolve(true)).then(function (ok) {
      if (!ok) return;
      return Promise.all(Object.keys(by).map(function (k) { var p = k.split('\n'); return api('am-act', null, { acct: p[0], folder: p[1], uids: by[k], op: op }); })).then(function () {
        H.toast({ archive: 'Archived', trash: 'Deleted', unread: 'Marked unread', read: 'Marked read', star: 'Starred', unstar: 'Star removed', spam: 'Moved to spam' }[op]);
        var ks = ms.map(key);
        if (/archive|trash|spam/.test(op)) { A.list = A.list.filter(function (m) { return ks.indexOf(key(m)) < 0; }); if (A.sel && ks.indexOf(key(A.sel)) >= 0) { A.sel = null; document.getElementById('amRead').innerHTML = '<div class="mx2-empty">' + ic('mail') + '<p>Select an email to read it</p></div>'; A.el.querySelector('.mx2').classList.remove('is-reading'); } }
        else A.list.forEach(function (m) { if (ks.indexOf(key(m)) >= 0) { if (op === 'read') m.seen = true; if (op === 'unread') m.seen = false; if (op === 'star') m.flagged = true; if (op === 'unstar') m.flagged = false; } });
        A.checked = {}; if (A.lists[A.want]) A.lists[A.want].items = A.list; paintList(); poll();
      }, function (e) { H.toast(e.message); });
    });
  }
  function bulk(op) { var ms = A.list.filter(function (m) { return A.checked[key(m)]; }); if (ms.length) act(ms, op); }
  function fileIc(a) { var n = String(a.name || '').toLowerCase(), t = String(a.type || ''); return /pdf/.test(t + n) ? ['PDF', '#DC3B30'] : /image|\.(png|jpe?g|gif|webp)$/.test(t + n) ? ['IMG', '#1F9D6A'] : /word|\.docx?$/.test(t + n) ? ['DOC', '#2F5BEA'] : /sheet|excel|\.xlsx?$|\.csv$/.test(t + n) ? ['XLS', '#1F9D6A'] : /zip|rar/.test(t + n) ? ['ZIP', '#C46A0E'] : ['FILE', '#64748B']; }
  function open(s) {
    var el = document.getElementById('amRead'); A.el.querySelector('.mx2').classList.add('is-reading');
    var rk = key(s) + '|' + s.folder, got = A.reads[rk];
    if (!got) el.innerHTML = '<div class="mx2-loading"><i class="sk" style="width:60%;height:22px"></i><i class="sk" style="width:40%"></i><i class="sk" style="height:200px"></i></div>';
    (got ? Promise.resolve(got) : api('am-read', { acct: s.acct, folder: s.folder, uid: s.uid })).then(function (r) {
      A.reads[rk] = r; var ks = Object.keys(A.reads); if (ks.length > 40) delete A.reads[ks[0]];
      var m = r.message, f0 = m.from[0] || { address: '' }, d = new Date(m.date), a = acc(m.acct) || {};
      var url = function (x) { return '/api/hq?route=am-att&' + qs({ acct: m.acct, folder: m.folder, uid: m.uid, i: x.i }); };
      el.innerHTML = '<div class="rd"><div class="rd-bar"><button class="rd-ib rd-back" id="amBack" title="Back">' + ic('back') + '</button>' +
        [['reply', 'Reply', 'reply'], ['all', 'Reply all', 'all'], ['fwd', 'Forward', 'fwd']].map(function (x) { return '<button class="rd-ib rd-ib--t" data-a="' + x[0] + '" title="' + x[1] + '">' + ic(x[2]) + '<span>' + x[1] + '</span></button>'; }).join('') + '<span class="rd-sp"></span>' +
        [['archive', 'Archive', 'box'], ['trash', 'Delete', 'trash'], ['unread', 'Mark unread', 'mail'], [m.flagged ? 'unstar' : 'star', m.flagged ? 'Remove star' : 'Star', 'star']].map(function (x) { return '<button class="rd-ib' + (x[0] === 'unstar' ? ' is-on' : '') + '" data-o="' + x[0] + '" title="' + x[1] + '">' + ic(x[2]) + '</button>'; }).join('') + '</div>' +
        '<div class="rd-sc"><div class="rd-h"><h2>' + esc(m.subject) + '</h2><span class="mx2-tag" style="--tc:' + esc(a.color || '#64748B') + '">' + esc(a.label || '') + '</span>' + (m.flagged ? '<span class="rd-star">★</span>' : '') + '</div>' +
        '<div class="rd-from">' + av(f0).replace('mx-av', 'mx-av rd-av') + '<div class="rd-who"><b>' + esc(f0.name || f0.address || '(unknown)') + '</b>' + (f0.name ? '<span>' + esc(f0.address) + '</span>' : '') + '<small>to ' + esc(who(m.to)) + (m.cc.length ? ' · cc ' + esc(who(m.cc)) : '') + '</small></div>' +
        '<div class="rd-when"><b>' + d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) + '</b></div></div>' +
        (m.attachments.length ? '<div class="rd-files"><p>' + m.attachments.length + ' attachment' + (m.attachments.length > 1 ? 's' : '') + '</p><div class="rd-fg">' + m.attachments.map(function (x) { var t = fileIc(x); return '<a class="rd-file" href="' + url(x) + '" title="Download ' + esc(x.name) + '"><span class="rd-ft" style="--fc:' + t[1] + '">' + t[0] + '</span><span class="rd-fm"><b>' + esc(x.name) + '</b><small>' + size(x.size) + '</small></span>' + ic('dl') + '</a>'; }).join('') + '</div></div>' : '') +
        '<div class="rd-paper"><iframe class="mx2-body" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" title="Email message"></iframe></div>' +
        '<div class="rd-rep"><button class="b" data-a="reply">' + ic('reply') + '<span>Reply</span></button>' + ((m.to.length + m.cc.length) > 1 ? '<button class="b" data-a="all">' + ic('all') + '<span>Reply all</span></button>' : '') + '<button class="b" data-a="fwd">' + ic('fwd') + '<span>Forward</span></button></div></div></div>';
      var f = el.querySelector('.mx2-body'), plain = !m.html;
      f.srcdoc = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html,body{margin:0;background:#fff}body{font:15px/1.65 Inter,system-ui,-apple-system,Segoe UI,Arial,sans-serif;color:#1F2430;padding:' + (plain ? '22px 24px' : '0') + ';word-wrap:break-word;overflow-wrap:anywhere;-webkit-text-size-adjust:100%}' + (plain ? '' : 'body>*:first-child:not(table):not(center){margin-top:20px}body>div:not([style*=width]),body>p{padding:0 22px}') + 'img{max-width:100%!important;height:auto!important}pre{white-space:pre-wrap;font:13px/1.6 ui-monospace,Menlo,monospace;margin:0}a{color:#2F5BEA}table{max-width:100%}blockquote{border-left:3px solid #E4E7EF;margin:12px 0 0;padding-left:14px;color:#5B6478}p{margin:0 0 12px}</style>' + (m.html || '<pre style="font:15px/1.65 Inter,system-ui,Arial,sans-serif">' + esc(m.text) + '</pre>');
      var fit = function () { try { var dd = f.contentDocument; if (!dd || !dd.body) return; dd.body.style.zoom = ''; var w = f.clientWidth, sw = dd.documentElement.scrollWidth; if (sw > w + 4) dd.body.style.zoom = String(Math.max(.45, w / sw)); f.style.height = Math.max(180, Math.ceil(dd.documentElement.scrollHeight * (+dd.body.style.zoom || 1)) + 6) + 'px'; } catch (e) { f.style.height = '520px'; } };
      f.onload = function () { fit(); setTimeout(fit, 400); setTimeout(fit, 1500); links(f, m); };
      el.querySelector('#amBack').onclick = function () { A.el.querySelector('.mx2').classList.remove('is-reading'); };
      el.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { reply(m, b.getAttribute('data-a')); }; });
      el.querySelectorAll('[data-o]').forEach(function (b) { b.onclick = function () { act([m], b.getAttribute('data-o')).then(function () { if (/star/.test(b.getAttribute('data-o'))) open(m); }); }; });
      poll();
    }, function (e) { el.innerHTML = '<p class="mx-err">' + esc(e.message) + '</p>'; });
  }
  /* links in an email open in the browser (a new tab, or the phone's browser when Ciel Admin is installed as an app);
     email addresses open a new email from this account */
  function links(f, m) {
    try {
      f.contentDocument.addEventListener('click', function (ev) {
        var a = ev.target && ev.target.closest && ev.target.closest('a[href]'); if (!a) return;
        var u = a.getAttribute('href') || ''; ev.preventDefault();
        if (/^mailto:/i.test(u)) { var p = u.slice(7).split('?'), sub = /(?:^|&)subject=([^&]*)/i.exec(p[1] || ''); compose({ acct: m.acct, to: decodeURIComponent(p[0]), subject: sub ? decodeURIComponent(sub[1].replace(/\+/g, ' ')) : '' }); return; }
        if (/^#/.test(u)) return;
        if (/^(https?:|tel:|sms:|whatsapp:|\/\/)/i.test(u) || /^https?:/i.test(a.href)) { var x = document.createElement('a'); x.href = a.href; x.target = '_blank'; x.rel = 'noopener noreferrer'; document.body.appendChild(x); x.click(); x.remove(); }
      });
    } catch (e) { }
  }
  function quote(m) { var d = new Date(m.date).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' }); return '<div style="margin-top:26px;font:13px/1.6 Arial,sans-serif;color:#8A93A8">On ' + esc(d) + ', ' + esc(full(m.from)) + ' wrote:</div><blockquote style="border-left:3px solid #E4E7EF;margin:8px 0 0;padding-left:14px;color:#5B6478">' + (m.html ? m.html.replace(/<(script|style|head|title)[\s\S]*?<\/\1>/gi, '').replace(/<\/?(html|body|meta|link)[^>]*>/gi, '') : esc(m.text).replace(/\n/g, '<br>')) + '</blockquote>'; }
  function reply(m, kind) {
    var mine = [].concat.apply([], (A.accounts || []).map(function (a) { return (a.sendAs || []).map(function (x) { return x.email; }).concat(a.email); })), re = function (s) { return /^(re|fwd?):/i.test(s) ? s : (kind === 'fwd' ? 'Fwd: ' : 'Re: ') + s; };
    var to = kind === 'fwd' ? '' : full(m.replyTo.length ? m.replyTo : m.from);
    var cc = kind === 'all' ? full(m.to.concat(m.cc).filter(function (x) { return mine.indexOf(String(x.address).toLowerCase()) < 0; })) : '';
    var got = (m.to || []).concat(m.cc || []).map(function (x) { return String(x.address || '').toLowerCase(); }), mine2 = ((acc(m.acct) || {}).sendAs || []).filter(function (x) { return got.indexOf(x.email) >= 0; })[0];
    compose({ acct: m.acct, from: mine2 ? mine2.email : '', to: to, cc: cc, subject: re(m.subject), quote: quote(m), inReplyTo: kind === 'fwd' ? '' : m.messageId, references: kind === 'fwd' ? [] : (m.references || []).concat(m.messageId ? [m.messageId] : []) });
  }
  function compose(o) {
    var atts = [];
    var d = H.modal('<div class="cx am-cx"><div class="cx-h"><b>' + (o.subject ? esc(o.subject) : 'New email') + '</b><button class="b b--sm b--ghost" data-x>✕</button></div>' +
      '<div class="cx-g"><div class="cx-w">' +
      '<div class="cx-fs"><label class="cx-f"><span>From</span><select id="aFrom">' + A.accounts.filter(function (a) { return !a.signedOut; }).map(function (a) { return (a.sendAs && a.sendAs.length ? a.sendAs : [{ email: a.email, name: a.name }]).map(function (x) { var v = a.id + '|' + x.email; return '<option value="' + esc(v) + '"' + (a.id === o.acct && (o.from ? o.from === x.email : x.email === a.email) ? ' selected' : '') + '>' + esc((x.name ? x.name + ' · ' : '') + x.email) + '</option>'; }).join(''); }).join('') + '</select></label>' +
      '<label class="cx-f"><span>To</span><input id="aTo" value="' + esc(o.to || '') + '" placeholder="name@example.com" autocomplete="email"><button type="button" class="cx-ccb" id="aCcB">Cc / Bcc</button></label>' +
      '<label class="cx-f" id="aCcR"' + (o.cc ? '' : ' hidden') + '><span>Cc</span><input id="aCc" value="' + esc(o.cc || '') + '"></label><label class="cx-f" id="aBcR" hidden><span>Bcc</span><input id="aBcc"></label>' +
      '<label class="cx-f"><span>Subject</span><input id="aSub" value="' + esc(o.subject || '') + '"></label></div>' +
      '<div class="cx-tb">' + [['bold', '<b>B</b>', 'Bold'], ['italic', '<i>I</i>', 'Italic'], ['underline', '<u>U</u>', 'Underline'], ['insertUnorderedList', '•', 'Bullet list'], ['insertOrderedList', '1.', 'Numbered list'], ['createLink', ic('link'), 'Link'], ['removeFormat', ic('x2'), 'Clear formatting']].map(function (t) { return '<button type="button" data-c="' + t[0] + '" title="' + t[2] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="cx-ed" id="aBody" contenteditable="true" data-ph="Write your message…"><p><br></p></div>' +
      '<div class="cx-opts"><label class="b b--sm" style="cursor:pointer">' + ic('clip') + '<span>Attach</span><input type="file" id="aAtt" multiple hidden></label></div><div class="cx-attl" id="aAttL"></div></div></div>' +
      '<div class="cx-foot"><button class="b b--p" id="aSend">' + ic('send') + '<span>Send</span></button><span id="aMsg" class="muted"></span></div></div>');
    d.classList.add('mx2-modal', 'cx-modal', 'am-cxm');
    var body = d.querySelector('#aBody');
    setTimeout(function () { (o.to ? body : d.querySelector('#aTo')).focus(); }, 60);
    d.querySelector('#aCcB').onclick = function () { d.querySelector('#aCcR').hidden = false; d.querySelector('#aBcR').hidden = false; this.remove(); };
    d.querySelectorAll('.cx-tb [data-c]').forEach(function (b) { b.onmousedown = function (e) { e.preventDefault(); }; b.onclick = function () { var c = b.getAttribute('data-c'); body.focus(); if (c === 'createLink') { var sel = window.getSelection(), rg = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null; HQAsk.prompt('Link address (https://…)', 'https://').then(function (u) { body.focus(); if (rg) { sel.removeAllRanges(); sel.addRange(rg); } if (u && /^https?:\/\/./.test(u)) document.execCommand(c, false, u); }); } else document.execCommand(c, false, null); }; });
    var paintAtt = function () { d.querySelector('#aAttL').innerHTML = atts.map(function (a, i) { return '<span class="mx2-chip">' + ic('clip') + esc(a.name) + '<button type="button" data-ra="' + i + '">✕</button></span>'; }).join(''); d.querySelectorAll('[data-ra]').forEach(function (b) { b.onclick = function () { atts.splice(+b.getAttribute('data-ra'), 1); paintAtt(); }; }); };
    d.querySelector('#aAtt').onchange = function () { Array.prototype.forEach.call(this.files, function (f) { if (f.size > 3 * 1024 * 1024) { H.toast(f.name + ' is over 3 MB'); return; } var r = new FileReader(); r.onload = function () { atts.push({ name: f.name, type: f.type, data: String(r.result).split(',')[1] }); paintAtt(); }; r.readAsDataURL(f); }); this.value = ''; };
    d.querySelector('#aSend').onclick = function () {
      var bt = this, msg = d.querySelector('#aMsg'), from = d.querySelector('#aFrom'); if (!d.querySelector('#aTo').value.trim()) { msg.textContent = 'Add who it’s for.'; d.querySelector('#aTo').focus(); return; }
      bt.disabled = true; msg.textContent = 'Sending…';
      var html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0"><div style="font:15px/1.6 Arial,Helvetica,sans-serif;color:#1F2430">' + body.innerHTML.replace(/<p><br><\/p>$/, '').replace(/<div>/g, '<p style="margin:0 0 12px">').replace(/<\/div>/g, '</p>') + (o.quote || '') + '</div></body></html>';
      var fv = from.value.split('|');
      api('am-send', null, { acct: fv[0], from: fv[1], to: d.querySelector('#aTo').value, cc: d.querySelector('#aCc').value, bcc: d.querySelector('#aBcc').value, subject: d.querySelector('#aSub').value, html: html, text: body.innerText.trim(), inReplyTo: o.inReplyTo || '', references: o.references || [], attachments: atts })
        .then(function () { d.remove(); H.toast('Sent from ' + fv[1], 'ok'); if (sentLike()) load(); }, function (e) { bt.disabled = false; msg.textContent = e.message; });
    };
  }
  /* connect an account: Gmail (app password) or a business mailbox (its password); the servers are found by themselves */
  function addModal(pre) {
    pre = pre || {}; var col = pre.color || SW[(A.accounts || []).length % SW.length];
    var m = H.modal('<div class="mxa am-add"><div class="row" style="justify-content:space-between"><h2>' + (pre.email ? 'Sign in to ' + esc(pre.email) : 'Add an email account') + '</h2><button class="b b--sm b--ghost" data-x>' + H.I.x + '</button></div>' +
      '<form id="amF" autocomplete="off"><div class="g2"><label class="field"><span>Email address</span><input class="hq-in" id="fE" type="email" autocomplete="off" value="' + esc(pre.email || '') + '"' + (pre.email ? ' readonly' : '') + ' placeholder="you@gmail.com"></label>' +
      '<label class="field"><span id="fPl">Password</span><input class="hq-in" id="fP" type="password" autocomplete="new-password" spellcheck="false"></label></div>' +
      '<p class="am-hint" id="fGh" hidden>Use a Google app password: <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a></p>' +
      (pre.email ? '' : '<div class="g2"><label class="field"><span>Short name</span><input class="hq-in" id="fL" maxlength="30" placeholder="Reside"></label><label class="field"><span>Name people see when you send</span><input class="hq-in" id="fN" maxlength="60" placeholder="Lorna · Reside Ke"></label></div>' +
        '<div class="field"><span>Colour</span><div class="mxa-sw" id="fC">' + SW.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + '"' + (c === col ? ' class="is-on"' : '') + '></button>'; }).join('') + '</div></div>') +
      '<details class="am-adv"><summary>Server settings</summary><div class="g2"><label class="field"><span>Incoming (IMAP) server</span><input class="hq-in" id="fIh" placeholder="mail.yourdomain.com"></label><label class="field"><span>Port</span><input class="hq-in" id="fIp" inputmode="numeric" placeholder="993"></label>' +
      '<label class="field"><span>Outgoing (SMTP) server</span><input class="hq-in" id="fSh" placeholder="mail.yourdomain.com"></label><label class="field"><span>Port</span><input class="hq-in" id="fSp" inputmode="numeric" placeholder="465"></label>' +
      '<label class="field"><span>Username, if not the email address</span><input class="hq-in" id="fU" autocomplete="off"></label></div></details>' +
      '<p class="mx-err" id="fErr" hidden></p><button class="b b--p" id="fGo" type="submit">' + (pre.email ? 'Sign in' : 'Connect') + '</button></form></div>');
    m.querySelector('.modal__p').classList.add('mxa-modal');
    var eIn = m.querySelector('#fE'), gm = function () { var g = /@(gmail|googlemail)\.com$/i.test(eIn.value.trim()) || pre.kind === 'gmail'; m.querySelector('#fGh').hidden = !g; m.querySelector('#fPl').textContent = g ? 'App password' : 'Password'; };
    eIn.oninput = gm; gm();
    m.querySelectorAll('#fC [data-c]').forEach(function (b) { b.onclick = function () { col = b.getAttribute('data-c'); m.querySelectorAll('#fC [data-c]').forEach(function (x) { x.classList.toggle('is-on', x === b); }); }; });
    setTimeout(function () { (pre.email ? m.querySelector('#fP') : eIn).focus(); }, 60);
    m.querySelector('#amF').onsubmit = function (ev) {
      ev.preventDefault();
      var v = function (s) { var x = m.querySelector(s); return x ? x.value.trim() : ''; }, er = m.querySelector('#fErr'), bt = m.querySelector('#fGo'), pw = m.querySelector('#fP');
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v('#fE'))) { er.hidden = false; er.textContent = 'Enter the full email address.'; return; }
      if (!pw.value) { er.hidden = false; er.textContent = 'Enter the password.'; pw.focus(); return; }
      er.hidden = true; bt.disabled = true; bt.textContent = 'Connecting…';
      api('am-add', null, { email: v('#fE'), password: pw.value, label: v('#fL'), name: v('#fN'), color: pre.email ? '' : col, imapHost: v('#fIh'), imapPort: v('#fIp'), smtpHost: v('#fSh'), smtpPort: v('#fSp'), user: v('#fU') }).then(function (r) {
        pw.value = ''; m.remove(); H.toast(r.account.email + ' connected', 'ok'); A.lists = {};
        A.accounts = null; A.folders = {}; if (A.el && document.body.contains(A.el)) render(A.el);
      }, function (e) {
        bt.disabled = false; bt.textContent = pre.email ? 'Reconnect' : 'Connect'; er.hidden = false; er.textContent = e.message;
        if (/server settings/i.test(e.message)) m.querySelector('.am-adv').open = true;
      });
    };
  }
  function manage() {
    var m = H.modal('<div class="mxa"><div class="row" style="justify-content:space-between"><h2>Email accounts</h2><button class="b b--sm b--ghost" data-x>' + H.I.x + '</button></div>' +
      '<label class="field am-home"><span>Open All Mail on</span><select class="hq-in" id="amHome"><option value="all">All inboxes</option>' + A.accounts.filter(function (a) { return !a.signedOut; }).map(function (a) { return '<option value="' + a.id + '"' + (A.home === a.id ? ' selected' : '') + '>' + esc(a.label + ' · ' + a.email) + '</option>'; }).join('') + '</select></label><div id="amL"></div></div>');
    m.querySelector('#amHome').onchange = function () { var v = this.value, sel = this, was = A.home; A.home = v; saveC(); api('am-home', null, { id: v }).then(function () { H.toast('All Mail will open on ' + sel.selectedOptions[0].text.split(' · ')[0], 'ok'); }, function (e) { A.home = was; sel.value = was; saveC(); H.toast(e.message, 'err'); }); };
    m.querySelector('.modal__p').classList.add('mxa-modal');
    var paint = function () {
      var L = m.querySelector('#amL');
      L.innerHTML = '<div class="mxa-l">' + A.accounts.map(function (a, i) {
        return '<div class="am-row" data-id="' + a.id + '"><div class="am-row__h"><span class="mx2-dot" style="background:' + esc(a.color) + '"></span><span class="am-row__t"><b>' + esc(a.email) + '</b><small>' + (a.signedOut ? 'Signed out' : esc(a.provider || '') + ' · ' + esc(a.imapHost)) + '</small></span><span class="am-mv"><button type="button" class="b b--sm b--ghost" data-mv="-1" title="Move up"' + (i ? '' : ' disabled') + '>' + ic('up') + '</button><button type="button" class="b b--sm b--ghost" data-mv="1" title="Move down"' + (i < A.accounts.length - 1 ? '' : ' disabled') + '>' + ic('down') + '</button></span></div>' +
          '<div class="g2"><label class="field"><span>Short name</span><input class="hq-in" data-k="label" maxlength="30" value="' + esc(a.label) + '"></label><label class="field"><span>Name people see</span><input class="hq-in" data-k="name" maxlength="60" value="' + esc(a.name) + '"></label></div>' +
          '<div class="mxa-sw">' + SW.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + '"' + (c.toLowerCase() === String(a.color).toLowerCase() ? ' class="is-on"' : '') + '></button>'; }).join('') + '</div>' +
          '<label class="am-tg"><input type="checkbox" data-nt' + (a.notify !== false ? ' checked' : '') + '><i></i><span>Phone notifications</span></label>' +
          '<div class="row am-row__b"><button class="b b--sm" data-sv>Save</button>' + (a.signedOut ? '<button class="b b--sm b--p" data-re>Sign in</button>' : (a.ciel ? '' : '<button class="b b--sm" data-re>Change password</button>') + '<button class="b b--sm" data-so>' + ic('out') + '<span>Sign out</span></button>') + '<button class="b b--sm b--ghost am-rm" data-rm>Remove</button></div></div>';
      }).join('') + '</div>';
      L.querySelectorAll('.am-row').forEach(function (row) {
        var a = acc(row.getAttribute('data-id')), col = a.color;
        row.querySelectorAll('[data-c]').forEach(function (b) { b.onclick = function () { col = b.getAttribute('data-c'); row.querySelectorAll('[data-c]').forEach(function (x) { x.classList.toggle('is-on', x === b); }); }; });
        row.querySelector('[data-sv]').onclick = function () { var bt = this; bt.disabled = true; api('am-edit', null, { id: a.id, label: row.querySelector('[data-k=label]').value.trim(), name: row.querySelector('[data-k=name]').value.trim(), color: col }).then(function (r) { bt.disabled = false; Object.assign(a, r.account); paint(); nav(); paintList(); H.toast('Saved', 'ok'); }, function (e) { bt.disabled = false; H.toast(e.message, 'err'); }); };
        row.querySelector('[data-nt]').onchange = function () { var on = this.checked, cb = this; api('am-edit', null, { id: a.id, notify: on }).then(function (r) { Object.assign(a, r.account); saveC(); H.toast(on ? 'Notifications on for ' + a.label : 'Notifications off for ' + a.label, 'ok'); }, function (e) { cb.checked = !on; H.toast(e.message, 'err'); }); };
        var re = row.querySelector('[data-re]'); if (re) re.onclick = function () { if (a.ciel) { api('am-add', null, { ciel: true }).then(function (r) { Object.assign(a, r.account); A.lists = {}; saveC(); m.remove(); render(A.el); H.toast('Signed in to ' + a.email, 'ok'); }, function (e) { H.toast(e.message, 'err'); }); return; } m.remove(); addModal(a); };
        var so = row.querySelector('[data-so]'); if (so) so.onclick = function () { HQAsk.confirm('Sign out of ' + a.email + '? You’ll need its password to sign in again.').then(function (ok) { if (!ok) return; api('am-signout', null, { id: a.id }).then(function (r) { Object.assign(a, r.account); delete A.unseen[a.id]; A.lists = {}; if (A.acct === a.id) { A.acct = 'all'; A.folder = 'INBOX'; } saveC(); paint(); render(A.el); H.toast('Signed out of ' + a.email, 'ok'); }, function (e) { H.toast(e.message, 'err'); }); }); };
        row.querySelectorAll('[data-mv]').forEach(function (b) { b.onclick = function () { var i = A.accounts.indexOf(a), j = i + +b.getAttribute('data-mv'); if (j < 0 || j >= A.accounts.length) return; A.accounts.splice(i, 1); A.accounts.splice(j, 0, a); saveC(); paint(); nav(); if (H.navs) H.navs(); api('am-order', null, { ids: A.accounts.map(function (x) { return x.id; }) }).then(function (r) { A.accounts = r.accounts; saveC(); }, function (e) { H.toast(e.message, 'err'); }); }; });
        row.querySelector('[data-rm]').onclick = function () { HQAsk.confirm('Remove ' + a.email + ' from All Mail? Its emails stay in the mailbox.').then(function (ok) { if (!ok) return; api('am-del', null, { id: a.id }).then(function () { m.remove(); H.toast('Removed', 'ok'); A.accounts = null; if (A.acct === a.id) { A.acct = 'all'; A.folder = 'INBOX'; } render(A.el); }, function (e) { H.toast(e.message, 'err'); }); }); };
      });
    };
    paint();
  }
  function poll(cb) { api('am-unread').then(function (r) { A.unseen = r.boxes || {}; saveC(); nav(); cats(); if (H.navs) H.navs(); if (cb) cb(); }, function () { }); }
  /* the side menu: All Mail with each account under it, and their unread (Primary for Gmail) */
  function subs() { return (A.accounts || []).map(function (a) { var u = A.unseen[a.id] || {}; return { id: a.id, label: a.label, email: a.email, color: a.color, unseen: a.signedOut ? 0 : u.unseen || 0, error: !!u.error, signedOut: !!a.signedOut }; }); }
  function boot(cb) {
    var go = function () { if (document.hidden) return; api('am-accounts').then(function (r) { A.accounts = r.accounts || []; if (r.home) A.home = r.home; saveC(); if (cb) cb(); if (A.accounts.length) poll(cb); }, function () { }); };
    if (cb) cb(); go(); setInterval(go, 180000);
  }
  window.HQAllMail = { init: function (h) { H = h; }, render: render, boot: boot, subs: subs, total: function () { return subs().reduce(function (t, a) { return t + a.unseen; }, 0); } };
})();
