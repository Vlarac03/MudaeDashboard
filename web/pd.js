
// Pokédex: només el recompte del $pd sumrare. La llista sencera, Mudae només la dona de 10 en 10 (més de 100 pàgines): no val la pena.
const RARE = [T('Comú'), T('Poc comú'), T('Rar'), T('Molt rar'), T('Llegendari'), T('Ultraentitat o paradoxa')];
const pdNum = t => +String(t).replace(/\D/g, '');
// «5 (1/90)» per raresa i «100 / 1.025» al final: {rare: {raresa: [tens, total]}, have, total}, o null si no n'és un
function pdSumrare(text) {
  // «5🌟 (1/90)», «Paradox🌟 (1/20)» o una altra raresa amb nom («Ultra Beast»): l'emoji pot ser-hi o no, o com a codi («:sunny:»)
  const ls = [...text.matchAll(/^\s*([1-6]|[A-Za-zÀ-ÿ][\wÀ-ÿ'-]*(?: [A-Za-zÀ-ÿ][\wÀ-ÿ'-]*){0,2})\s*(?:<a?:\w+:\d+>|:[\w~]+:)?[^\d(\n\w]{0,8}\(\s*(\d[\d.,]*)\s*\/\s*(\d[\d.,]*)\s*\)\s*$/gm)]
    .map(m => [/^parad/i.test(m[1]) ? 'P' : /^(?:ub|ultra)\b/i.test(m[1]) ? 'U' : m[1], m[2], m[3]]);  // fila 6 (wiki): ultraentitats i paradoxes
  const tot = text.match(/^\s*(\d[\d.,]*)\s*\/\s*(\d[\d.,]*)\s*$/m);
  if (ls.length < 2 || !tot || pdNum(tot[2]) < 1000) return null;  // el total és el de la Pokédex, no el d'una sèrie
  const rare = {}; ls.forEach(([r, a, b]) => { rare[r] = [pdNum(a), pdNum(b)]; });  // només les que diu Mudae (no posa les que no en tens cap)
  return { rare, have: pdNum(tot[1]), total: pdNum(tot[2]) };
}
let PDS = null; try { PDS = JSON.parse(localStorage.getItem('mudae-pd-sumrare')); } catch (e) {}
const bar = (a, b) => `<div class="track"><div class="seg mine" style="width:${b ? (100 * a / b).toFixed(2) : 0}%"></div></div>`;
function pdDraw() {
  document.getElementById('pdHead').textContent = PDS ? T('{a} de {b}', { a: fmtK(PDS.have), b: fmtK(PDS.total) }) : '$pd sumrare';
  document.getElementById('pdSum').innerHTML = !PDS ? '<p class="muted" style="margin:0;font-size:14px">' + esc(T('Encara no has enganxat el $pd sumrare.')) + '</p>'
    : Object.keys(PDS.rare).sort().map(r => { const [a, b] = PDS.rare[r];
        return `<div class="pdrow"><span>${esc(r === 'P' ? T('Paradoxa') : r === 'U' ? T('Ultraentitat') : RARE[r - 1] || r)}</span>${bar(a, b)}<span class="val">${fmtK(a)}/${fmtK(b)} · <b>${b ? Math.round(100 * a / b) : 0}%</b></span></div>`; }).join('');
}
function pdRead(text) {  // true si era un $pd sumrare
  const r = pdSumrare(noEmoji(text)); if (!r) return false;  // la casella de la Pokédex no passa per pasteAll: també sense «:codi:» davant
  PDS = r; try { localStorage.setItem('mudae-pd-sumrare', JSON.stringify(PDS)); } catch (e) {}
  pdDraw(); return true;
}
pdDraw();
