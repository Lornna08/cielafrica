/* Rebuilds the homepage's pre-rendered template cards (same as tools/build-home.js) from the
   templates data being published, so the homepage shows the new choice and order straight away. */
const vm = require('vm');
module.exports = function buildHome(templatesJs, tplcardsJs, indexHtml) {
  const ctx = { console }; ctx.window = ctx; ctx.self = ctx; ctx.matchMedia = () => ({ matches: false });
  vm.createContext(ctx);
  vm.runInContext(templatesJs, ctx, { timeout: 2000 });
  vm.runInContext("CIEL.fmt=function(n){return String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');};CIEL.esc=function(s){return String(s==null?'':s).replace(/[&<>\"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c];});};", ctx);
  vm.runInContext(tplcardsJs, ctx, { timeout: 2000 });
  ctx.__f = vm.runInContext('CIEL.homeTemplates()', ctx);
  const html = vm.runInContext('CIEL.tplCardsHTML(__f,{more:true})', ctx), sig = vm.runInContext('CIEL.tplSig(__f)', ctx);
  const re = /<div class="htpl" id="homeTpl"[^>]*>[\s\S]*?<!--\/homeTpl--><\/div>|<div class="htpl" id="homeTpl"><\/div>/;
  if (!re.test(indexHtml)) return null;
  return indexHtml.replace(re, '<div class="htpl" id="homeTpl" data-sig="' + sig + '">' + html + '<!--/homeTpl--></div>');
};
