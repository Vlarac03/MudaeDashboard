
// Pokédex: només el recompte del $pd sumrare. La llista sencera, Mudae només la dona de 10 en 10 (més de 100 pàgines): no val la pena.
const RARE = [T('Comú'), T('Poc comú'), T('Rar'), T('Molt rar'), T('Llegendari'), T('Ultraentitat o paradoxa')];
const PD_ORDER = ['1', '2', '3', '4', '5', '6', 'U', 'P'];
const pdNum = t => +String(t).replace(/\D/g, '');
const pdSort = ks => [...ks].sort((a, b) => {
  const ia = PD_ORDER.indexOf(a), ib = PD_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b);
});
const rareName = r => (r === 'P' ? T('Paradoxa') : r === 'U' ? T('Ultraentitat') : RARE[r - 1] || r);
// «5 (1/90)» per raresa i «100 / 1.025» al final: {rare: {raresa: [tens, total]}, shiny?: {raresa: [tens, total]}, have, total}, o null si no n'és un
function pdSumrare(text) {
  // «5🌟 (1/90)», «Paradox🌟 (1/20)», «1:shinySparkles: (1/177)» o una altra raresa amb nom («Ultra Beast»): l'emoji pot ser-hi o no, o com a codi («:sunny:»)
  const ls = [...text.matchAll(/^\s*([1-6]|[A-Za-zÀ-ÿ][\wÀ-ÿ'-]*(?: [A-Za-zÀ-ÿ][\wÀ-ÿ'-]*){0,2})\s*((?:<a?:[\w-]+:\d+>|:[\w~-]+:)?[^\d(\n\w]{0,8})\(\s*(\d[\d.,]*)\s*\/\s*(\d[\d.,]*)\s*\)\s*$/gm)]
    .map(m => [
      /^parad/i.test(m[1]) ? 'P' : /^(?:ub|ultra)/i.test(m[1]) ? 'U' : m[1],
      /shiny|sparkle|✨/i.test(m[2]),
      m[3],
      m[4],
    ]);  // fila 6 (wiki): ultraentitats i paradoxes
  const tot = text.match(/^\s*(\d[\d.,]*)\s*\/\s*(\d[\d.,]*)\s*$/m);
  if (ls.length < 1 || !tot || pdNum(tot[2]) < 1000) return null;  // el total és el de la Pokédex, no el d'una sèrie
  const rare = {}, shiny = {};
  ls.forEach(([r, isShiny, a, b]) => {
    const val = [pdNum(a), pdNum(b)];
    if (isShiny || Object.hasOwn(rare, r)) shiny[r] = val;  // sense emojis, una raresa repetida correspon a la versió shiny
    else rare[r] = val;
  });
  return { rare, ...(Object.keys(shiny).length ? { shiny } : {}), have: pdNum(tot[1]), total: pdNum(tot[2]) };
}
let PDS = null; try { PDS = JSON.parse(localStorage.getItem('mudae-pd-sumrare')); } catch (e) {}
const bar = (a, b, cls = 'mine') => `<div class="track"><div class="seg ${cls}" style="width:${b ? (100 * a / b).toFixed(2) : 0}%"></div></div>`;
const pdPct = (a, b) => (b && a > 0 && Math.round(100 * a / b) === 0 ? '<1%' : `${b ? Math.round(100 * a / b) : 0}%`);
function pdDraw() {
  const shiny = (PDS && PDS.shiny) || {};
  const shKeys = pdSort(Object.keys(shiny));
  const shTot = shKeys.reduce((s, r) => s + shiny[r][0], 0);
  document.getElementById('pdHead').textContent = PDS
    ? T('{a} de {b}', { a: fmtK(PDS.have), b: fmtK(PDS.total) }) + (shTot ? ' · ' + T('Shiny: {n}', { n: fmtK(shTot) }) : '')
    : '$pd sumrare';
  const row = (r, [a, b], cls) => `<div class="pdrow"><span>${esc(rareName(r))}</span>${bar(a, b, cls)}<span class="val">${fmtK(a)}/${fmtK(b)} · <b>${esc(pdPct(a, b))}</b></span></div>`;
  document.getElementById('pdSum').innerHTML = !PDS
    ? '<p class="muted" style="margin:0;font-size:14px">' + esc(T('Encara no has enganxat el $pd sumrare.')) + '</p>'
    : pdSort(Object.keys(PDS.rare)).map(r => row(r, PDS.rare[r], 'mine')).join('')
      + (shKeys.length ? `<div class="pdsub"><span>${esc(T('Shiny'))}</span><span class="muted">${fmtK(shTot)}</span></div>` + shKeys.map(r => row(r, shiny[r], 'shiny')).join('') : '');
}
function pdRead(text) {  // true si era un $pd sumrare
  const r = pdSumrare(noEmoji(text)); if (!r) return false;  // la casella de la Pokédex no passa per pasteAll: també sense «:codi:» davant
  PDS = r; try { localStorage.setItem('mudae-pd-sumrare', JSON.stringify(PDS)); } catch (e) {}
  pdDraw(); return true;
}
pdDraw();
