/* ============================================================
   Instagram-size copies of uploaded pictures.
   Instagram shrinks anything wider than 1080 px itself when a post comes in through the API, and that
   shrinking is soft: text and fine edges go blurry. So a picture wider than 1080 px is resized here
   first (averaging every source pixel that falls in each new pixel, then a light sharpen), saved at
   quality 95, and that copy is what Instagram reads. Pictures that ship with the site already have
   such copies made ahead of time (tools/igq.py → assets/ig/q/).
   ============================================================ */
const BS = require('../photobooks/blobstore');
const W = 1080;

/* area-average resize of RGBA pixels, one direction at a time */
function shrink(src, sw, sh, dw, dh) {
  const tmp = new Float32Array(dw * sh * 3), out = new Uint8Array(dw * dh * 4), kx = sw / dw, ky = sh / dh;
  for (let x = 0; x < dw; x++) {
    const a = x * kx, b = a + kx;
    for (let y = 0; y < sh; y++) {
      let r = 0, g = 0, bl = 0;
      for (let s = Math.floor(a); s < Math.ceil(b); s++) {
        const w = Math.min(b, s + 1) - Math.max(a, s); if (w <= 0) continue;
        const i = (y * sw + Math.min(s, sw - 1)) * 4; r += src[i] * w; g += src[i + 1] * w; bl += src[i + 2] * w;
      }
      const o = (y * dw + x) * 3; tmp[o] = r / kx; tmp[o + 1] = g / kx; tmp[o + 2] = bl / kx;
    }
  }
  for (let y = 0; y < dh; y++) {
    const a = y * ky, b = a + ky;
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, bl = 0;
      for (let s = Math.floor(a); s < Math.ceil(b); s++) {
        const w = Math.min(b, s + 1) - Math.max(a, s); if (w <= 0) continue;
        const i = (Math.min(s, sh - 1) * dw + x) * 3; r += tmp[i] * w; g += tmp[i + 1] * w; bl += tmp[i + 2] * w;
      }
      const o = (y * dw + x) * 4; out[o] = r / ky; out[o + 1] = g / ky; out[o + 2] = bl / ky; out[o + 3] = 255;
    }
  }
  return out;
}
/* a light unsharp mask (3×3), so the smaller picture reads as crisp as the big one */
function sharpen(px, w, h, amt) {
  const o = new Uint8Array(px.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx)); s += px[(yy * w + xx) * 4 + c]; n++; }
      const v = px[i + c] + amt * (px[i + c] - s / n); o[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    o[i + 3] = 255;
  }
  return o;
}
/** a JPEG buffer → an Instagram-size JPEG buffer, or null when it's already 1080 px wide or less */
function toIg(buf) {
  const J = require('jpeg-js'), im = J.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024, formatAsRGBA: true });
  if (!im || im.width <= W) return null;
  const h = Math.round(im.height * W / im.width), px = sharpen(shrink(im.data, im.width, im.height, W, h), W, h, 0.35);
  return J.encode({ data: px, width: W, height: h }, 95).data;
}
/** for a picture kept in the private store: the path of its Instagram-size copy (made once), or null */
async function igPath(path) {
  if (!/\.jpe?g$/i.test(path || '')) return null;
  const out = 'hq/ig/q/' + String(path).replace(/^\/+/, '').replace(/[^\w.\-\/]/g, '_').replace(/\.jpe?g$/i, '') + '.jpg';
  try {
    if (await BS.getBuf(out)) return out;
    const src = await BS.getBuf(path); if (!src) return null;
    const ig = toIg(src.buf); if (!ig) return null;
    await BS.putFile(out, Buffer.from(ig), 'image/jpeg');
    return out;
  } catch (e) { console.error('[ig] resize', path, e && e.message); return null; }
}
module.exports = { toIg, igPath };
