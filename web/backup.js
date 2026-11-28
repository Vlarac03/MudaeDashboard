
// Còpia de seguretat: el que el tauler recorda al navegador (Millores, rellotge, Pokédex, col·leccions obertes…) en un fitxer. El harem, la wishlist
// i les sèries ja són al teu ordinador (carpeta dades/): això només cobreix el que viu al navegador, que es perd si l'esborres o en canvies.
const BK_PREFIX = 'mudae-';
function backupData() {
  const data = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(BK_PREFIX)) data[k] = localStorage.getItem(k); } } catch (e) {}
  return data;
}
// el fitxer ha de ser d'aquest tauler: un objecte amb només claus «mudae-…» i textos
function backupParse(text) {
  let j; try { j = JSON.parse(text); } catch (e) { return null; }
  const d = j && j.mudae === 1 && j.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const out = {};
  for (const [k, v] of Object.entries(d)) { if (!k.startsWith(BK_PREFIX) || typeof v !== 'string') return null; out[k] = v; }
  return out;
}
const bkMsg = document.getElementById('bkMsg');
document.getElementById('bkExport').onclick = () => {
  const data = backupData(), n = Object.keys(data).length;
  if (!n) { bkMsg.innerHTML = '<span class="tag bad">' + esc(T('No hi ha res per desar')) + '</span>'; return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ mudae: 1, data })], { type: 'application/json' }));
  a.download = 'mudae-copia-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  bkMsg.innerHTML = '<span class="tag good">' + esc(T('Còpia baixada ({n} dades)', { n })) + '</span>';
};
document.getElementById('bkImport').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const data = backupParse(await f.text());
  if (!data) { bkMsg.innerHTML = '<span class="tag bad">' + esc(T("No ho entenc")) + '</span> ' + esc(T("Aquest fitxer no és una còpia d'aquest tauler.")); return; }
  if (!confirm(T('Restaures la còpia ({n} dades)? Substitueix el que el tauler recorda ara en aquest navegador.', { n: Object.keys(data).length }))) return;
  try { Object.entries(data).forEach(([k, v]) => localStorage.setItem(k, v)); } catch (e) { bkMsg.innerHTML = '<span class="tag bad">' + esc(T("No ho puc desar en aquest navegador")) + '</span>'; return; }
  location.reload();
};
