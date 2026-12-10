
// Muntador de wishlist: què treure (ja és teu o d'algú altre) i què posar-hi (lliures de prioritat alta, per ordre)
// els llocs de la wishlist depenen de tu (insígnies, torre, kakeraloots): surten del $bonus, no els suposem
const WL = __WL__, MAX = wlSlots();
const wlBox = document.getElementById('wlBuild');
const bad = WL.wl.filter(w => !w.ok), keep = WL.wl.filter(w => w.ok);
const free = MAX == null ? 0 : MAX - keep.length;
if (MAX != null) document.getElementById('wlMax').textContent = '/' + MAX;
if (MAX != null) document.getElementById('wlHead').textContent = T("{n} de {m} llocs (l'estrella també compta)", { n: WL.wl.length, m: MAX });
if (MAX != null && MAX > WL.wl.length) {  // avís a Avui: llocs lliures
  const n = MAX - WL.wl.length, box = document.getElementById('alertsBox'), ul = document.getElementById('alertsList');
  ul.insertAdjacentHTML('beforeend', `<li><span class="tag accent">${esc(T('Wishlist'))}</span><span>${esc(T('Tens {n} llocs lliures. Mira «Per omplir» a la wishlist.', { n }))}</span><button type="button" class="go" data-goto="wl">${esc(T('Wishlist'))} →</button></li>`);
  box.hidden = false; document.getElementById('alertsN').textContent = ul.children.length;
}
// la col·lecció que vols completar (o totes): te'n recomana els primers, ja ordenats pel servidor
const SER = [...new Set(WL.cand.map(c => c.s))].sort((a, b) => a.localeCompare(b));
let only = ''; try { only = localStorage.getItem('mudae-wlser') || ''; } catch (e) {}
if (!SER.includes(only)) only = '';
const cands = () => WL.cand.filter(c => !only || c.s === only);
let pick = new Set(cands().slice(0, Math.max(free, 0)).map(c => c.n));
const note = s => '<p class="muted" style="margin:0;font-size:14px">' + s + '</p>';
function drawWl() {
  let html = '';
  if (bad.length) {
    // $wishpurge treu d'una vegada els reclamats (teus o d'altres) i els repetits; els posats amb $wishl (bloquejats) es queden
    html += `<div class="give"><div class="give-row"><b>${esc(T('1. Treu-ne {n}', { n: bad.length }))}</b><button class="copybtn" data-copy="$wishpurge">${esc(T('Copiar ordre'))}</button></div><code>$wishpurge</code>`
      + note(esc(T("Treu els que ja estan reclamats: {names}. Si en vols guardar algun, torna'l a posar amb $wishl (bloquejat) i el $wishpurge no el tocarà.", { names: bad.map(w => w.n).join(', ') }))) + '</div>';
  }
  if (free > 0 || MAX == null) {  // sense el $bonus no sabem quants llocs tens: els recomanats igualment, i tries tu quants
    const chosen = WL.cand.filter(c => pick.has(c.n)).map(c => c.n);
    const cmd = '$wish ' + chosen.join(' $ ');
    html += `<div class="give"><div class="give-row"><b>${bad.length ? '2. ' : ''}${esc(MAX == null ? T('Recomanats') : T(free === 1 ? 'Omple {n} lloc' : 'Omple {n} llocs', { n: free }))}</b>`
      + (MAX == null ? '' : `<span class="muted">${esc(T("tria'n {n}: {c} de {n}", { n: free, c: chosen.length }))}</span>`)
      + (chosen.length ? `<button class="copybtn" data-copy="${esc(cmd)}">${esc(T('Copiar ordre'))}</button>` : '') + '</div>'
      + `<label class="muted" style="font-size:14px">${esc(T('Col·lecció que vols completar:'))} <select id="wlSer">`
      + `<option value="">${esc(T("Totes: la més a prop d'acabar"))}</option>`
      + SER.map(s => `<option value="${esc(s)}"${s === only ? ' selected' : ''}>${esc(s)}</option>`).join('') + '</select></label>'
      + (!WL.cand.length ? note(esc(T('No queda cap personatge lliure a les teves col·leccions.')))
        : MAX == null ? note(esc(T('Per ordre de recomanació: clica els que vulguis posar, tants com llocs lliures tinguis.')))
        : note(esc(T("Ja te n'he triat els recomanats; clica un nom per canviar-lo."))))
      + `<div class="chips">${cands().slice(0, 40).map(c => `<label class="ch ${pick.has(c.n) ? 'wish' : 'free'}" data-tip="${esc(c.s)}">`
        + `<input type="checkbox" data-wlc="${esc(c.n)}" ${pick.has(c.n) ? 'checked' : ''} hidden>${esc(c.n)}</label>`).join('')}</div>`
      + (chosen.length ? `<code>${esc(cmd)}</code>` : '')
      + (MAX != null && chosen.length > free ? `<span class="tag bad">${esc(T("N'has triat {n} de més", { n: chosen.length - free }))}</span>` : '')
      + '</div>';
  }
  if (MAX == null) html += note(esc(T('Enganxa el $bonus a la casella d\'Avui per saber quants llocs tens a la wishlist: llavors te\'n triaré els que hi caben.')));
  if (!WL.wl.some(w => w.star && w.ok))
    html += note(esc(T('No tens desig estrella: posa-hi el que vulguis més amb')) + ` <button class="cmd" data-copy="$sw ">$sw &lt;${esc(T('nom'))}&gt;</button>`);
  if (bad.length || MAX != null) html += note(esc(bad.length || free > 0 ? T('Quan ho hagis fet, enganxa el teu $wls a «Posar al dia».') : T('La wishlist està plena i tot està lliure: res a fer.')));
  wlBox.innerHTML = html;
}
wlBox.addEventListener('change', ev => {
  if (ev.target.id === 'wlSer') {  // una altra col·lecció: torna a triar els recomanats
    only = ev.target.value; try { localStorage.setItem('mudae-wlser', only); } catch (e) {}
    pick = new Set(cands().slice(0, free).map(c => c.n)); return drawWl();
  }
  const n = ev.target.dataset.wlc; if (n === undefined) return;
  ev.target.checked ? pick.add(n) : pick.delete(n); drawWl();
});
drawWl();
