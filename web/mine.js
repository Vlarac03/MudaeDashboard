
// Cercador (text cru a Python: les barres invertides són del JavaScript): troba els teus personatges de les sèries que enganxis (tolera faltes) i prepara el $give
const MINE = __MINE__, COLLS = new Set(__COLLS__), ALTRES = __ALTRES__, BYNAME = '\u0000byname';
const q = document.getElementById('mineQ'), out = document.getElementById('mineOut');
const norm = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const SERIES = [...new Set(MINE.map(c => c.s))];
const label = s => s === ALTRES ? T(ALTRES) : s === BYNAME ? T('Per nom') : s;
// una sèrie es pot dir de diverses maneres: "Naruto / Boruto", "Touhou Koumakyou ~ the Embodiment of Scarlet Devil"
const parts = s => [s, ...s.split(/[\/()~:]/)].map(norm).filter(p => p.length >= 2);
function matches(term, serie) {
  const t = norm(term); if (t.length < 3 || serie === ALTRES) return false;
  // una línia és una sèrie sencera: res de trossos ("Castle Crashers" no és "Castle"), només faltes petites
  return parts(serie).some(p => lev(t, p) <= Math.floor(p.length * 0.2));
}
// un nom: paraules senceres seguides («Hermione» → «Hermione Granger»), mai un tros («GATE» no és «Gates»: aniria al $give)
const words = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
function byWords(term, name) { const a = words(term), b = words(name); return a.length > 0 && b.some((_, i) => a.every((w, j) => b[i + j] === w)); }
const off = new Set();  // sèries desmarcades; les teves col·leccions comencen desmarcades
const isOff = s => COLLS.has(s) ? !off.has('+' + s) : off.has(s);
const _nName = s => (typeof window !== 'undefined' && window.normName ? window.normName(s) : String(s || '').trim().toLowerCase());
const _normMap = obj => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [_nName(k), v]));
const millData = () => { try { return JSON.parse(localStorage.getItem('mudae-millores') || '{}'); } catch (e) { return {}; } };
let lastChosen = [], lastWho = '';
function render() {
  const terms = q.value.split(/\n|\$/).map(t => t.trim()).filter(Boolean);  // per línies o el $ de Mudae: hi ha noms amb / i comes
  if (!terms.length) {
    const counts = SERIES.map(s => [s, MINE.filter(c => c.s === s).length]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    out.innerHTML = `<details class="fold" data-fold="mine-series"${foldOpen('mine-series') ? ' open' : ''}><summary><h3 class="og-h">`
      + esc(T('Les teves sèries · clica per afegir-la')) + `</h3><span class="muted">${counts.length}</span></summary><div class="serieslist fold-body">`
      + counts.map(([s, n]) => `<button type="button" data-add="${esc(s)}">${esc(label(s))} <span>${n}</span></button>`).join('') + '</div></details>';
    return;
  }
  const groups = new Map(), byName = [], missing = [];
  for (const t of terms) {
    const ss = SERIES.filter(s => matches(t, s));
    ss.forEach(s => groups.set(s, MINE.filter(c => c.s === s)));
    const names = ss.length || norm(t).length < 3 ? [] : MINE.filter(c => byWords(t, c.n));
    names.forEach(c => byName.includes(c) || byName.push(c));
    if (!ss.length && !names.length) missing.push(t);
  }
  if (byName.length) groups.set(BYNAME, byName);
  const chosen = [], md = millData(), kv = _normMap(md.ka), keySet = new Set((md.keys || []).map(([n]) => _nName(n))), opSet = _normMap(md.opps);
  let html = '';
  for (const [s, list] of groups) {
    const o = isOff(s), sorted = list.toSorted((a, b) => (kv[_nName(b.n)] || 0) - (kv[_nName(a.n)] || 0) || a.n.localeCompare(b.n));
    if (!o) sorted.forEach(c => chosen.includes(c.n) || chosen.push(c.n));
    html += `<div class="mg${o ? ' off' : ''}"><div class="mg-head"><label><input type="checkbox" data-grp="${esc(s)}" ${o ? '' : 'checked'}>${esc(label(s))} <span class="muted">· ${sorted.length}</span></label>`
      + (COLLS.has(s) ? '<span class="tag accent">' + esc(T('la col·lecciones tu')) + '</span>' : '')
      + `</div><div class="chips">${sorted.map(c => `<span class="ch mine">${esc(c.n)}${kv[_nName(c.n)] ? `<small>${kv[_nName(c.n)].toLocaleString(document.documentElement.lang)} ka</small>` : ''}</span>`).join('')}</div></div>`;
  }
  if (!groups.size) html += '<p class="muted" style="margin:0">' + esc(T("Cap dels teus personatges és d'aquestes sèries.")) + '</p>';
  if (missing.length) html += '<p class="muted" style="margin:0;font-size:14px">' + esc(T('Sense cap personatge teu: {list}', { list: missing.join(' · ') })) + '</p>';
  if (chosen.length) {
    let who = '@' + T('persona'); try { who = localStorage.getItem('mudae-give-to') || who; } catch (e) {}
    const cmd = `$give ${who} ${chosen.join(' $ ')}`, sumKa = chosen.reduce((s, n) => s + (kv[_nName(n)] || 0), 0);
    const risky = chosen.filter(n => { const k = _nName(n); return (kv[k] || 0) >= 500 || keySet.has(k) || (opSet[k] && opSet[k].some(v => v > 0)); });
    lastChosen = chosen; lastWho = who;
    html += `<div class="give"><div class="give-row"><b>${esc(T('Ordre per regalar-los ({n})', { n: chosen.length }))}</b>${sumKa ? ` · <span class="muted">${sumKa.toLocaleString(document.documentElement.lang)} ka</span>` : ''} · ${esc(T('per a'))} <input type="text" id="giveTo" spellcheck="false" autocomplete="off" value="${esc(who)}" aria-label="${esc(T('Per a qui'))}">`
      + `<button class="copybtn" data-copy="${esc(cmd)}">${esc(T('Copiar ordre'))}</button></div>`
      + (risky.length ? `<div class="give-row"><span class="tag bad">${esc(T('Atenció'))}</span><span>${esc(T('Inclou personatges valuosos o millorats: {list}', { list: risky.slice(0, 5).join(', ') + (risky.length > 5 ? '…' : '') }))}</span></div>` : '')
      + `<code>${esc(cmd)}</code>`
      + '<span class="muted" style="font-size:13px">' + esc(T("Un regal no es pot desfer: revisa la llista abans de confirmar a Mudae. Si en són molts, potser l'hauràs de dividir.")) + '</span>'
      + '<div class="give-row"><span>' + esc(T("Quan Mudae t'hagi confirmat el regal:")) + '</span><button class="primary" id="gaveBtn">' + esc(T('Ja els he donat')) + '</button><span id="gaveMsg" role="status"></span></div></div>';
  }
  out.innerHTML = html;
}
q.addEventListener('input', render);
out.addEventListener('change', ev => {
  const g = ev.target.dataset.grp;
  if (g !== undefined) {
    const key = COLLS.has(g) ? '+' + g : g, wantOff = !ev.target.checked;
    if (COLLS.has(g) ? !wantOff : wantOff) off.add(key); else off.delete(key);
    render();
  }
  if (ev.target.id === 'giveTo') { try { localStorage.setItem('mudae-give-to', ev.target.value.trim()); } catch (e) {} render(); }
});
out.addEventListener('click', async ev => {
  if (ev.target.id === 'gaveBtn') {  // treu-los del teu harem (i, si eren d'una col·lecció teva, posa'ls a nom de qui els rep)
    const btn = ev.target, msg = document.getElementById('gaveMsg');
    if (location.protocol === 'file:') { msg.innerHTML = OFF_MSG(); return; }
    if (!confirm(T('Marcar {n} personatges com a regalats a {who}? Sortiran del teu harem.', { n: lastChosen.length, who: lastWho }))) return;
    btn.disabled = true; msg.textContent = T('Desant…');
    try {
      const j = await postJSON('/donat', { names: lastChosen, to: lastWho });
      if (j.ok) { q.value = ''; location.reload(); } else { msg.innerHTML = ERR_MSG(j.error); btn.disabled = false; }
    } catch (err) { msg.innerHTML = NET_MSG(); btn.disabled = false; }
    return;
  }
  const b = ev.target.closest('[data-add]'); if (!b) return;
  q.value = (q.value.trim() ? q.value.trim() + '\n' : '') + b.dataset.add; render(); q.focus();
});
// llistes d'amics: la llista que t'envia cadascun, desada al navegador amb el seu nom, per quan li hagis de passar personatges
// com «Posar al dia»: tries l'amic (o «Amic nou…» i el nom), enganxes la seva llista i «Desar»
const fSel = document.getElementById('friendSel'), fNew = document.getElementById('friendNew'), fSave = document.getElementById('friendSave'),
  fDel = document.getElementById('friendDel'), fMsg = document.getElementById('friendMsg');
let friends = {}; try { friends = JSON.parse(localStorage.getItem('mudae-friends')) || {}; } catch (e) {}
let fPrev = '';  // el que hi havia triat abans de canviar
const isFriend = () => fSel.value && fSel.value !== '__new__';
function fillFriends(pick) {
  const nou = fSel.options[fSel.length - 1];
  fSel.length = 1;
  Object.keys(friends).sort((a, b) => a.localeCompare(b)).forEach(n => fSel.add(new Option(n, n)));
  fSel.add(nou);
  fSel.value = pick || ''; fPrev = fSel.value;
  fNew.hidden = fSel.value !== '__new__'; fSave.hidden = !fSel.value; fDel.hidden = !isFriend(); fDel.textContent = T('Esborrar');
}
function useFriend(n) {  // el $give, per a ell
  try { localStorage.setItem('mudae-give-to', n.startsWith('@') ? n : '@' + n); } catch (e) {}
  render();
}
fSel.addEventListener('change', () => {
  const was = fPrev; fMsg.textContent = '';
  fillFriends(fSel.value);
  if (isFriend()) { q.value = friends[fSel.value]; useFriend(fSel.value); return; }
  if (was && was !== '__new__') q.value = '';  // fora la llista de l'amic d'abans (el que havies enganxat sense amic es queda)
  if (fSel.value === '__new__') { fNew.value = ''; fNew.focus(); }
  render();
});
function saveFriend() {
  const n = isFriend() ? fSel.value : fNew.value.trim();
  if (!n || n === '__new__') { fMsg.textContent = T("Escriu el nom de l'amic."); fNew.focus(); return; }
  if (!isFriend() && n in friends) { fMsg.textContent = T('Ja tens una llista de {who}: tria-la al desplegable.', { who: n }); return; }
  friends[n] = q.value.trim();
  try { localStorage.setItem('mudae-friends', JSON.stringify(friends)); fMsg.textContent = T('Desada a la llista de {who}.', { who: n }); }
  catch (e) { fMsg.textContent = T("No s'ha pogut desar en aquest navegador."); }
  fillFriends(n); useFriend(n);
}
fSave.addEventListener('click', saveFriend);
fNew.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); saveFriend(); } });
let delArmed = 0;  // esborrar demana un segon clic, sense finestreta
fDel.addEventListener('click', () => {
  if (Date.now() - delArmed > 4000) {
    delArmed = Date.now(); fDel.textContent = T('Segur? Torna a clicar');
    setTimeout(() => { if (Date.now() - delArmed >= 4000) fDel.textContent = T('Esborrar'); }, 4000);
    return;
  }
  const n = fSel.value; delete friends[n]; delArmed = 0;
  try { localStorage.setItem('mudae-friends', JSON.stringify(friends)); } catch (e) {}
  q.value = ''; fillFriends(); render(); fMsg.textContent = T('Llista de {who} esborrada.', { who: n });
});
function drawTopSob() {
  const head = document.getElementById('topSobHead'), body = document.getElementById('topSobBody');
  if (!head || !body) return;
  const md = millData(), kv = md.ka ? _normMap(md.ka) : null, keys = Object.fromEntries((md.keys || []).map(([n, v]) => [_nName(n), v])), opps = _normMap(md.opps);
  const sobs = MINE.filter(c => !COLLS.has(c.s));
  if (!kv) {
    head.textContent = '$mmk=s';
    body.innerHTML = '<p class="muted" style="margin:0">' + esc(T('Enganxa el $mmk=s a la barra de dalt per veure el valor dels teus sobrants.')) + '</p>';
    return;
  }
  const ranked = sobs.toSorted((a, b) => (kv[_nName(b.n)] || 0) - (kv[_nName(a.n)] || 0) || a.n.localeCompare(b.n));
  const sumKa = ranked.reduce((s, c) => s + (kv[_nName(c.n)] || 0), 0);
  head.textContent = T('{n} sobrants · {ka} ka', { n: ranked.length, ka: sumKa.toLocaleString(document.documentElement.lang) });
  body.innerHTML = '<table>' + ranked.slice(0, 25).map(c => {
    const k = _nName(c.n), notes = [];
    if (keys[k]) notes.push(keys[k] === 1 ? T('1 clau') : T('{n} claus', { n: keys[k] }));
    if (opps[k] && opps[k].some(v => v > 0)) notes.push(T('esferes'));
    const tag = notes.length ? ` <span class="tag bad">${esc(notes.join(' · '))}</span>` : '';
    return `<tr><td><b>${esc(c.n)}</b> <span class="muted" style="font-size:12.5px">· ${esc(label(c.s))}</span>${tag}</td>`
      + `<td class="num">${kv[k] ? kv[k].toLocaleString(document.documentElement.lang) + ' ka' : '—'}</td>`
      + `<td style="text-align:right"><button class="cmd" data-copy="${esc('$divorce ' + c.n)}">$divorce</button></td></tr>`;
  }).join('') + '</table>';
}
fillFriends();
render();
drawTopSob();
document.addEventListener('mudae-mill', () => { render(); drawTopSob(); });
