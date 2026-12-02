/* ============================================================
   CIEL AFRICA — keep the silent product mockups moving on every phone.
   Load this FIRST (top of <body>), before any script that calls play().

   Some phones refuse to play video until the visitor taps: iPhone in
   Low Power Mode, and the in-app browsers of WhatsApp, Instagram,
   Facebook and others. They show a frozen frame with a play button.

   1. Every mockup video is marked muted + inline (what mobile browsers
      need to autoplay) and never shows native controls.
   2. If the phone still refuses (play() fails with NotAllowedError), the
      video is swapped for an animated WebP of the same clip from
      /assets/img/anim/. Animated images are never blocked, so the mockup
      keeps moving with no tap. Browsers that play video never download it.
   3. A video without an animated copy starts on the visitor's first tap.
   ============================================================ */
(function () {
  'use strict';
  var proto = window.HTMLMediaElement && HTMLMediaElement.prototype;
  if (!proto || proto.__cielAutoplay) return;
  proto.__cielAutoplay = true;

  var V = '20261026a';
  // Animated copies that exist in /assets/img/anim/ (folder--name.webp).
  var ANIM = ['apex-motion--reel', 'ciel-shop--reel', 'njia--reel', 'orbit--reel', 'home--cledger-full', 'home--cledger-live', 'home--hero-mobile', 'home--meridian-live', 'home--reside-full', 'home--reside-live', 'home--transit-live', 'home--transit-phone-live'];
  var nativePlay = proto.play, nativeLoad = proto.load, waiting = [], armed = false;
  /* phones get the lighter copy of each mockup (reel-m.mp4: same clip, about a third of the size),
     so the motion starts in a moment instead of after a long download */
  var SMALL = window.matchMedia && matchMedia('(max-width: 820px)').matches;
  var LIGHT = ['imani/reel', 'abali/reel','apex-motion/reel','ciel-shop/reel','creme-motion/reel','ember-plate/reel','home/cledger-full','home/cledger-live','home/hero-mobile','home/hero-reel','home/meridian-live','home/reside-full','home/reside-live','home/transit-live','home/transit-phone-live','mokara/reel','njia/reel','orbit/reel'];   /* clips that have a -m copy */
  function lighter(v) {
    if (!SMALL || v.__cielLight) return;
    v.__cielLight = true;
    var changed = false;
    [].slice.call(v.querySelectorAll('source')).forEach(function (s) {
      var src = s.getAttribute('src') || '';
      var m = src.match(/(?:^|\/)assets\/img\/([^?]+)\.(mp4|webm)(\?|$)/);
      if (!m || LIGHT.indexOf(m[1]) < 0) return;
      if (/\.webm(\?|$)/.test(src)) { s.parentNode.removeChild(s); changed = true; return; }
      s.setAttribute('src', src.replace(/\.mp4(\?|$)/, '-m.mp4$1')); changed = true;
    });
    return changed;
  }

  /* a video far down the page doesn't download until the visitor scrolls near it, and a video that
     has scrolled out of sight pauses (it carries on when it comes back), so phones aren't fetching
     and decoding a dozen clips at once */
  var IOK = 'IntersectionObserver' in window, nativePause = proto.pause;
  var near = IOK ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { near.unobserve(e.target); release(e.target); } }); }, { rootMargin: '600px 0px' }) : null;
  var seen = IOK ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var v = e.target;
      if (e.isIntersecting) { if (v.__cielAutoPaused) { v.__cielAutoPaused = false; var p = nativePlay.call(v); if (p && p.catch) p.catch(function () { }); } }
      else if (!v.paused) { v.__cielAutoPaused = true; nativePause.call(v); }
    });
  }) : null;
  function hold(v) {
    if (!IOK || v.__cielHeld !== undefined) return false;
    seen.observe(v);
    var r = v.getBoundingClientRect(), h = window.innerHeight || 800, isNear = r.bottom > -600 && r.top < h + 600;
    /* a page saved with its sources still waiting (data-lsrc) */
    if ((v.querySelector('source[data-lsrc]') || v.hasAttribute('data-lsrc')) && !v.querySelector('source[src]') && !v.getAttribute('src')) { v.__cielHeld = true; if (isNear) release(v); else near.observe(v); return true; }
    v.__cielHeld = false;
    if (isNear) return false;
    var srcs = v.querySelectorAll('source[src]'), own = v.getAttribute('src');
    if (!srcs.length && !own) return false;
    [].forEach.call(srcs, function (s) { s.setAttribute('data-lsrc', s.getAttribute('src')); s.removeAttribute('src'); });
    if (own) { v.setAttribute('data-lsrc', own); v.removeAttribute('src'); }
    v.__cielHeld = true;
    try { nativeLoad.call(v); } catch (e) { }
    near.observe(v);
    return true;
  }
  function release(v) {
    if (!v.__cielHeld) return;
    v.__cielHeld = false;
    [].forEach.call(v.querySelectorAll('source[data-lsrc]'), function (s) { s.setAttribute('src', s.getAttribute('data-lsrc')); s.removeAttribute('data-lsrc'); });
    if (v.hasAttribute('data-lsrc')) { v.setAttribute('src', v.getAttribute('data-lsrc')); v.removeAttribute('data-lsrc'); }
    try { nativeLoad.call(v); } catch (e) { }
    if (v.__cielWanted || v.hasAttribute('autoplay')) { var p = nativePlay.call(v); if (p && p.catch) p.catch(function () { }); }
  }

  function prep(v) {
    if (v.__cielPrepped || v.tagName !== 'VIDEO') return;
    v.__cielPrepped = true;
    var ch = lighter(v);
    if (!hold(v) && ch && v.networkState !== 0) { try { nativeLoad.call(v); } catch (e) { } }
    v.muted = true; v.defaultMuted = true; v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.removeAttribute('controls'); v.controls = false;
    try { v.disablePictureInPicture = true; v.disableRemotePlayback = true; } catch (e) { /* older browsers */ }
  }

  function animFor(v) {
    var src = v.currentSrc || v.getAttribute('src') || '';
    if (!src) { var s = v.querySelector('source[src]'); if (s) src = s.getAttribute('src'); }
    var m = String(src).match(/assets\/img\/(.+?)\.(?:mp4|webm)/);
    if (!m) return null;
    var key = m[1].replace(/\//g, '--');
    return ANIM.indexOf(key) >= 0 ? '/assets/img/anim/' + key + '.webp?v=' + V : null;
  }

  // Replace a refused video with its animated image, keeping classes and size so the layout is unchanged.
  function swap(v) {
    if (v.__cielSwapped || !v.parentNode) return false;
    var url = animFor(v);
    if (!url) return false;
    v.__cielSwapped = true;
    var img = document.createElement('img');
    img.className = (v.getAttribute('class') || '') + ' vfb';
    ['width', 'height', 'style'].forEach(function (a) { if (v.hasAttribute(a)) img.setAttribute(a, v.getAttribute(a)); });
    var label = v.getAttribute('aria-label');
    if (label) img.alt = label; else { img.alt = ''; img.setAttribute('aria-hidden', 'true'); }
    img.decoding = 'async';
    var poster = v.getAttribute('poster');
    if (poster) img.style.backgroundImage = 'url("' + poster + '")';
    img.style.backgroundSize = 'cover';
    img.src = url;
    try { v.pause(); } catch (e) { /* */ }
    v.parentNode.replaceChild(img, v);
    return true;
  }

  function refused(v) {
    if (swap(v)) return;
    if (waiting.indexOf(v) < 0) waiting.push(v);
    arm();
  }

  /* videos already on the page get the lighter copy before they start downloading */
  var early = function () { [].forEach.call(document.querySelectorAll('video'), prep); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', early); else early();
  proto.load = function () { if (this.tagName === 'VIDEO') prep(this); return nativeLoad.apply(this, arguments); };
  proto.play = function () {
    if (this.tagName !== 'VIDEO') return nativePlay.apply(this, arguments);
    prep(this);
    this.__cielWanted = true;
    if (this.__cielHeld) release(this);
    var v = this, p;
    try { p = nativePlay.apply(this, arguments); } catch (e) { p = null; }
    if (p && typeof p.catch === 'function') {
      return p.catch(function (err) {
        if (err && err.name === 'NotAllowedError') refused(v);
        throw err; // callers that catch still see the rejection
      });
    }
    return p;
  };
  proto.pause = function () { if (this.tagName === 'VIDEO') this.__cielWanted = false; return nativePause.apply(this, arguments); };

  // Tap fallback for videos without an animated copy.
  function unlock() {
    ['touchend', 'click', 'keydown'].forEach(function (t) { document.removeEventListener(t, unlock, true); });
    armed = false;
    var list = waiting.splice(0);
    list.forEach(function (v) { if (v.isConnected && v.__cielWanted !== false) { var p = nativePlay.call(v); if (p && p.catch) p.catch(function () {}); } });
  }
  function arm() {
    if (armed) return;
    armed = true;
    ['touchend', 'click', 'keydown'].forEach(function (t) { document.addEventListener(t, unlock, { capture: true, passive: true }); });
  }

  // Videos that rely on the autoplay attribute: ask explicitly so a refusal is noticed.
  function sweep() {
    var vs = document.querySelectorAll('video');
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i]; prep(v);
      if (v.hasAttribute('autoplay') && v.paused && !v.__cielSwapped) {
        var p = v.play(); if (p && p.catch) p.catch(function () { /* handled in play() */ });
      }
    }
  }

  function start() {
    sweep();
    if ('MutationObserver' in window) {
      new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) {
          var n = ms[i].addedNodes[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'VIDEO') prep(n);
          else if (n.querySelectorAll) { var vs = n.querySelectorAll('video'); for (var k = 0; k < vs.length; k++) prep(vs[k]); }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
    setTimeout(sweep, 1500);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sweep(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
