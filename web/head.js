
// Textos en l'idioma triat (el català fa de clau) i escapament per posar text a l'HTML
const I18N = __I18N__;
const T = (s, v) => { let r = I18N[s] ?? s; for (const k in v || {}) r = r.split('{' + k + '}').join(v[k]); return r; };
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const OFF_MSG = () => '<span class="tag bad">' + esc(T('Botó apagat')) + '</span> ' + esc(T("Obre Mudae a l'escriptori."));
const NET_MSG = () => '<span class="tag bad">' + esc(T('Sense connexió')) + '</span> ' + esc(T("Obre Mudae a l'escriptori."));
const ERR_MSG = e => '<span class="tag bad">' + esc(T("No s'ha desat")) + '</span> ' + esc(e);
const postJSON = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(r => r.json());
// Plegables (details[data-fold]): cada un es queda obert o tancat com el vas deixar, també d'un dia per l'altre (en aquest navegador)
// si no l'has tocat mai, com ve (data-open: obert d'entrada)
const foldOpen = (k, def = false) => { try { const v = localStorage.getItem('mudae-fold-' + k); return v == null ? def : v === '1'; } catch (e) { return def; } };
document.querySelectorAll('details[data-fold]').forEach(d => { d.open = foldOpen(d.dataset.fold, d.hasAttribute('data-open')); });
// pantalles petites: la fila d'ordres i el «Pendent!» de dalt de tot comencen plegats (si no els has tocat tu), perquè no mengin la pantalla
try {
  if (matchMedia('(max-width: 700px)').matches) ['pastecmds', 'pend'].forEach(k => {
    const d = document.querySelector('details[data-fold="' + k + '"]');
    if (d && localStorage.getItem('mudae-fold-' + k) == null) { d.dataset.auto = '1'; d.open = false; }  // auto: el toggle de sota no ho desa com si ho haguessis fet tu
  });
} catch (e) {}
document.addEventListener('toggle', ev => {  // toggle no puja: l'escoltem en la fase de captura
  const d = ev.target; if (!d.dataset || !d.dataset.fold) return;
  if (d.dataset.auto) { delete d.dataset.auto; return; }
  if (d.closest('#ordres') && document.getElementById('ordQ').value.trim()) return;  // el cercador els obre: no és teu
  try { localStorage.setItem('mudae-fold-' + d.dataset.fold, d.open ? '1' : '0'); } catch (e) {}
}, true);
