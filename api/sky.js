/* CIEL AFRICA — /api/sky: one reply from Sky. See lib/sky/brain.js. */
const { reply } = require('../lib/sky/brain');
const hits = new Map(), WINDOW = 10 * 60e3, MAX = 90;
function busy(ip) {
  const now = Date.now(); if (hits.size > 5000) hits.clear();
  const h = (hits.get(ip) || []).filter(t => now - t < WINDOW); h.push(now); hits.set(ip, h); return h.length > MAX;
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  // only from Ciel's own pages
  let from = ''; try { from = new URL(req.headers.origin || '').host; } catch (e) { /* none */ }
  if (from !== req.headers.host && from !== (req.headers['x-forwarded-host'] || '')) return res.status(403).json({ error: 'Not allowed' });
  if (busy(String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x')) return res.status(429).json({ error: 'That’s a lot of messages. Give me a few minutes, or WhatsApp us.' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ error: 'Nothing to read' });
  const out = await reply({ lines: b.lines, page: b.page, seen: b.seen, sent: b.sent === true, brief: b.brief, token: req.headers['x-vercel-oidc-token'] || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || '' });
  if (!out) return res.status(400).json({ error: 'Say something first' });
  delete out.why; delete out.model;
  return res.status(200).json(out);
};
