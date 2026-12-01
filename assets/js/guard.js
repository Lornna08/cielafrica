/* ============================================================
   CIEL AFRICA — keeps work and templates from being saved
   Blocks the right-click menu, dragging images and videos out,
   long-press "Save image" on phones, the save / view-source /
   print / developer-tools shortcuts, and the download button on
   videos. Form fields keep their normal menu so people can paste.
   ============================================================ */
(function () {
  if (window.__cielGuard) return;
  window.__cielGuard = 1;
  var d = document;

  var css = 'img,video,picture,canvas,svg{-webkit-user-drag:none;user-drag:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' +
    'html,body{-webkit-touch-callout:none}' +
    '@media print{html,body{display:none!important}}';
  var st = d.createElement('style');
  st.setAttribute('data-guard', '');
  st.textContent = css;
  (d.head || d.documentElement).appendChild(st);

  function closest(el, sel) { return el && el.closest ? el.closest(sel) : null; }
  function editable(el) { return closest(el, 'input,textarea,select,[contenteditable=""],[contenteditable="true"]'); }

  d.addEventListener('contextmenu', function (e) { if (!editable(e.target)) e.preventDefault(); }, true);

  d.addEventListener('dragstart', function (e) {
    var t = e.target;
    if (closest(t, '[draggable="true"]')) return;
    if (closest(t, 'img,video,picture,canvas,svg,a')) e.preventDefault();
  }, true);

  d.addEventListener('keydown', function (e) {
    var c = e.code || '', m = e.ctrlKey || e.metaKey;
    var block = c === 'F12' ||
      (m && !e.shiftKey && !e.altKey && (c === 'KeyS' || c === 'KeyU' || c === 'KeyP')) ||
      (m && (e.shiftKey || e.altKey) && (c === 'KeyI' || c === 'KeyJ' || c === 'KeyC' || c === 'KeyU' || c === 'KeyS'));
    if (block && !editable(e.target)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  function harden(v) {
    if (!v || v.__g) return;
    v.__g = 1;
    try {
      v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback');
      v.setAttribute('disablepictureinpicture', '');
      v.setAttribute('disableremoteplayback', '');
      v.disablePictureInPicture = true;
    } catch (err) { }
  }
  function sweep(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === 'VIDEO') harden(root);
    var vs = root.querySelectorAll('video');
    for (var i = 0; i < vs.length; i++) harden(vs[i]);
    var im = root.querySelectorAll('img:not([draggable])');
    for (var j = 0; j < im.length; j++) im[j].setAttribute('draggable', 'false');
  }
  function start() {
    sweep(d);
    if (window.MutationObserver) {
      new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
          var n = list[i].addedNodes;
          for (var k = 0; k < n.length; k++) if (n[k].nodeType === 1) sweep(n[k]);
        }
      }).observe(d.documentElement, { childList: true, subtree: true });
    }
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})();
