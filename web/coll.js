
const COLL = __DATA__;
const album = document.querySelector('#coll .album'), chips = document.getElementById('chips'), hide = document.getElementById('hideMine'), title = document.getElementById('albumTitle');
const ORDER = { wish: 0, alta: 1, other: 2, free: 3, mine: 4 };  // primer el que et falta
const kind = c => c.st === 'Meu' ? 'mine' : c.st !== 'Lliure' ? 'other' : c.wl ? 'wish' : c.prio === 'Alta' ? 'alta' : 'free';
const _collNorm = s => (typeof window !== 'undefined' && window.normName ? window.normName(s) : String(s || '').trim().toLowerCase());
const kaMap = () => { try { const ka = JSON.parse(localStorage.getItem('mudae-millores') || '{}').ka || {}; return Object.fromEntries(Object.entries(ka).map(([k, v]) => [_collNorm(k), v])); } catch (e) { return {}; } };
let cur = Object.keys(COLL)[0];
// sense cap sèrie, el missatge va on hi hauria les barres: l'àlbum (amagat) es queda, que la resta del codi el fa servir
if (!cur) document.querySelector('#coll .bars').innerHTML =
  '<p class="muted" style="margin:0">' + esc(T("Encara no col·lecciones cap sèrie. Afegeix-ne una a «Posar al dia»: tria «Una sèrie» i «Sèrie nova…».")) + '</p>';
try { const saved = localStorage.getItem('mudae-coll'); if (saved in COLL) cur = saved; hide.checked = localStorage.getItem('mudae-hide') === '1'; } catch (e) {}
function draw() {
  if (!cur) return;
  const kv = kaMap(), list = COLL[cur], mine = list.filter(c => c.st === 'Meu').length;
  const sumKa = list.reduce((s, c) => s + (c.st === 'Meu' ? (kv[_collNorm(c.n)] || 0) : 0), 0);
  title.textContent = `${cur} · ` + T('{a} de {b}', { a: mine, b: list.length }) + (sumKa ? ' · ' + sumKa.toLocaleString(document.documentElement.lang) + ' ka' : '');
  document.getElementById('albumGen').innerHTML = recLine(cur);
  document.querySelectorAll('.row[data-serie]').forEach(r => {
    const on = r.dataset.serie === cur;
    r.classList.toggle('on', on && !album.hidden); r.setAttribute('aria-expanded', String(on && !album.hidden));
    if (on) r.after(album);  // l'àlbum s'obre just sota la barra que has clicat, no a baix de tot
  });
  chips.innerHTML = list.toSorted((a, b) => ORDER[kind(a)] - ORDER[kind(b)] || a.n.localeCompare(b.n))
    .filter(c => !(hide.checked && c.st === 'Meu')).map(c => {
      const k = kind(c);
      const tip = { mine: T('Teu'), other: T('De {o}: per intercanviar', { o: c.o }), wish: T('Lliure i a la teva wishlist'),
                    alta: T('Lliure · prioritat alta'), free: T('Lliure · prioritat {p}', { p: T(c.prio) }) }[k];
      if (k === 'mine') {
        const v = kv[_collNorm(c.n)];
        return `<span class="ch mine" data-tip="${esc(v ? `${T('Teu')} · ${v.toLocaleString(document.documentElement.lang)} ka` : T('Teu'))}">${esc(c.n)}${v ? `<small>${v.toLocaleString(document.documentElement.lang)} ka</small>` : ''}</span>`;
      }
      const inner = `${k === 'wish' ? '<span class="star">★</span> ' : ''}${esc(c.n)}${k === 'other' ? `<small>${esc(c.o)}</small>` : ''}`;
      // els que no tens: clic per seleccionar-los i marcar-los com a aconseguits
      const sel = got.has(c.n);
      return `<button type="button" class="ch ${k} pick${sel ? ' sel' : ''}" data-pick="${esc(c.n)}" aria-pressed="${sel}" data-tip="${esc(tip + ' · ' + T('clica si ja el tens'))}">${sel ? '✓ ' : ''}${inner}</button>`;
    }).join('') || '<span class="muted">' + esc(T('Ja els tens tots.')) + '</span>';
  const freeNames = list.toSorted((a, b) => ORDER[kind(a)] - ORDER[kind(b)] || a.n.localeCompare(b.n))
    .filter(c => c.st === 'Lliure').slice(0, 10).map(c => c.n);
  const wishBtn = document.getElementById('collWishBtn');
  if (wishBtn) {
    wishBtn.hidden = !freeNames.length;
    wishBtn.dataset.copy = freeNames.length ? '$wish ' + freeNames.join(' $ ') : '';
  }
  gotBar.hidden = !got.size;
  gotCount.textContent = got.size === 1 ? T('1 personatge seleccionat') : T('{n} personatges seleccionats', { n: got.size });
}
const got = new Set();
const gotBar = document.getElementById('gotBar'), gotCount = document.getElementById('gotCount'), gotMsg = document.getElementById('gotMsg');
chips.addEventListener('click', ev => {
  const b = ev.target.closest('[data-pick]'); if (!b) return;
  got.has(b.dataset.pick) ? got.delete(b.dataset.pick) : got.add(b.dataset.pick); draw();
});
document.getElementById('gotClear').onclick = () => { got.clear(); gotMsg.textContent = ''; draw(); };
document.getElementById('collDel').onclick = async ev => {  // ja no la fas: fora de les col·leccions (el harem no es toca)
  if (location.protocol === 'file:') { gotMsg.innerHTML = OFF_MSG(); gotBar.hidden = false; return; }
  if (!confirm(T("Deixes de fer «{s}»? S'esborra de les col·leccions; el teu harem no es toca.", { s: cur }))) return;
  ev.target.disabled = true;
  try {
    const j = await postJSON('/esborra', { name: cur });
    if (j.ok) { try { localStorage.removeItem('mudae-coll'); } catch (e) {} if (window.syncStateNow) await window.syncStateNow(); location.reload(); }
    else { gotBar.hidden = false; gotMsg.innerHTML = ERR_MSG(j.error); ev.target.disabled = false; }
  } catch (err) { gotBar.hidden = false; gotMsg.innerHTML = NET_MSG(); ev.target.disabled = false; }
};
document.getElementById('gotBtn').onclick = async ev => {
  const btn = ev.target;
  if (location.protocol === 'file:') { gotMsg.innerHTML = OFF_MSG(); return; }
  btn.disabled = true; gotMsg.textContent = T('Desant…');
  try {
    const j = await postJSON('/rebut', { names: [...got] });
    if (j.ok) location.reload(); else { gotMsg.innerHTML = ERR_MSG(j.error); btn.disabled = false; }
  } catch (err) { gotMsg.innerHTML = NET_MSG(); btn.disabled = false; }
};
function show(s) {  // clicar la sèrie oberta la tanca
  album.hidden = s === cur && !album.hidden; cur = s;
  try { localStorage.setItem('mudae-coll', s); } catch (e) {}
  draw();
  if (!album.hidden) album.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
// en canviar de pestanya, la col·lecció oberta es tanca: en tornar, totes plegades
window.onVista = v => { if (v !== 'coll' && !album.hidden) { album.hidden = true; draw(); } };
hide.onchange = () => { try { localStorage.setItem('mudae-hide', hide.checked ? '1' : '0'); } catch (e) {} draw(); };
document.querySelectorAll('.row[data-serie]').forEach(r => {
  r.onclick = () => show(r.dataset.serie);
  r.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); show(r.dataset.serie); } };
});
// ordre de les barres (es recorda); amb empat, per nom. «Et falten menys»: les acabades, al final
const sortSel = document.getElementById('collSort'), barsBox = document.querySelector('#coll .bars');
const SORTS = { mine: (a, b) => b.m - a.m, pct: (a, b) => b.m / b.t - a.m / a.t, size: (a, b) => b.t - a.t, az: () => 0,
                left: (a, b) => (a.t - a.m || Infinity) - (b.t - b.m || Infinity) };
function sortBars() {
  [...barsBox.querySelectorAll('.row[data-serie]')].map(r => ({ r, s: r.dataset.serie, m: +r.dataset.mine, t: +r.dataset.total }))
    .sort((a, b) => SORTS[sortSel.value](a, b) || a.s.localeCompare(b.s)).forEach(x => barsBox.append(x.r));
  draw();  // l'àlbum torna sota la seva barra
}
try { const v = localStorage.getItem('mudae-collSort'); if (v in SORTS) sortSel.value = v; } catch (e) {}
sortSel.onchange = () => { try { localStorage.setItem('mudae-collSort', sortSel.value); } catch (e) {} sortBars(); };
// cercador i filtres ràpids de col·leccions
const collQ = document.getElementById('collQ'), collShown = document.getElementById('collShown');
const filterBtns = [...document.querySelectorAll('#collFilters .fpill')];
let collFilter = 'all';
try { const f = localStorage.getItem('mudae-collFilter'); if (filterBtns.some(b => b.dataset.filter === f)) collFilter = f; } catch (e) {}
function applyFilters() {
  const q = collQ.value.trim().toLowerCase();
  const rows = [...barsBox.querySelectorAll('.row[data-serie]')];
  let vis = 0;
  rows.forEach(r => {
    const m = +r.dataset.mine, t = +r.dataset.total || 1, pct = m / t;
    const okF = collFilter === 'all' || (collFilter === 'inc' && m < t) || (collFilter === 'near' && m < t && pct >= 0.75)
      || (collFilter === 'done' && m >= t) || (collFilter === 'spec' && r.dataset.spec === '1');
    const okQ = !q || r.dataset.serie.toLowerCase().includes(q);
    r.hidden = !(okF && okQ);
    if (!r.hidden) vis++;
  });
  filterBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === collFilter)));
  if (collShown) collShown.textContent = rows.length ? (vis === rows.length ? T('{n} sèries', { n: rows.length }) : T('{a} de {b} sèries', { a: vis, b: rows.length })) : '';
  const on = barsBox.querySelector('.row.on'); if (on && on.hidden) { album.hidden = true; draw(); }
}
filterBtns.forEach(b => {
  b.onclick = () => {
    collFilter = b.dataset.filter;
    try { localStorage.setItem('mudae-collFilter', collFilter); } catch (e) {}
    applyFilters();
  };
});
collQ.oninput = applyFilters;
window.openSerie = s => {
  if (!(s in COLL)) return;
  if (collFilter !== 'all' || collQ.value) { collFilter = 'all'; collQ.value = ''; applyFilters(); }
  album.hidden = true;
  show(s);
};
sortBars();
applyFilters();
document.addEventListener('mudae-mill', draw);
