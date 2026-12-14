
// Còpia de seguretat: ZIP complet (tota la carpeta dades/, inclòs estat.json) quan hi ha servidor,
// o JSON amb el que recorda el navegador en mode fitxer local.
const BK_PREFIX = 'mudae-';
function backupData() {
  const data = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(BK_PREFIX)) data[k] = localStorage.getItem(k); } } catch (e) {}
  return data;
}
// el fitxer JSON ha de ser d'aquest tauler: un objecte amb només claus «mudae-…» i textos
function backupParse(text) {
  let j; try { j = JSON.parse(text); } catch (e) { return null; }
  const d = j && j.mudae === 1 && j.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const out = {};
  for (const [k, v] of Object.entries(d)) { if (!k.startsWith(BK_PREFIX) || typeof v !== 'string') return null; out[k] = v; }
  return out;
}
function _toB64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
}
const bkMsg = document.getElementById('bkMsg');
const bkExportBtn = document.getElementById('bkExport');
bkExportBtn.onclick = async () => {
  if (location.protocol.startsWith('http')) {
    bkExportBtn.disabled = true; bkMsg.textContent = T('Creant…');
    try {
      if (window.syncStateNow) await window.syncStateNow();
      if (window.pywebview && window.pywebview.api && window.pywebview.api.export_backup) {
        const res = await window.pywebview.api.export_backup();
        if (res && res.ok) bkMsg.innerHTML = '<span class="tag good">' + esc(T('Còpia desada')) + '</span>';
        else bkMsg.textContent = (res && res.error) ? res.error : '';
        return;
      }
      const r = await fetch('/copia', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.statusText);
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'mudae-copia-' + new Date().toISOString().slice(0, 10) + '.zip';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      bkMsg.innerHTML = '<span class="tag good">' + esc(T('Còpia baixada')) + '</span>';
    } catch (e) {
      bkMsg.innerHTML = NET_MSG();
    } finally { bkExportBtn.disabled = false; }
    return;
  }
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
  if (f.name.toLowerCase().endsWith('.zip') || f.type === 'application/zip') {
    if (!location.protocol.startsWith('http')) { bkMsg.innerHTML = OFF_MSG(); return; }
    if (!confirm(T('Restaures la còpia completa? Substituirà les dades actuals de dades/ i les del tauler.'))) return;
    bkMsg.textContent = T('Restaurant…');
    try {
      const zip_b64 = _toB64(await f.arrayBuffer());
      const j = await postJSON('/restaura', { zip_b64 });
      if (j.ok) return location.reload();
      bkMsg.innerHTML = ERR_MSG(j.error);
    } catch (e) { bkMsg.innerHTML = NET_MSG(); }
    return;
  }
  const data = backupParse(await f.text());
  if (!data) { bkMsg.innerHTML = '<span class="tag bad">' + esc(T("No ho entenc")) + '</span> ' + esc(T("Aquest fitxer no és una còpia d'aquest tauler.")); return; }
  if (!confirm(T('Restaures la còpia ({n} dades)? Substitueix el que el tauler recorda ara en aquest navegador.', { n: Object.keys(data).length }))) return;
  try {
    Object.keys(localStorage).filter(k => k.startsWith(BK_PREFIX)).forEach(k => localStorage.removeItem(k));
    Object.entries(data).forEach(([k, v]) => localStorage.setItem(k, v));
    if (window.syncStateNow) await window.syncStateNow();
  } catch (e) { bkMsg.innerHTML = '<span class="tag bad">' + esc(T("No ho puc desar en aquest navegador")) + '</span>'; return; }
  location.reload();
};
const bkMenuBtn = document.getElementById('bkMenuBtn');
if (bkMenuBtn) {
  bkMenuBtn.onclick = () => {
    if (location.protocol.startsWith('http')) return bkExportBtn.click();
    if (typeof go === 'function') go('eines');
    const bk = document.getElementById('bk');
    if (bk) { bk.open = true; requestAnimationFrame(() => bk.scrollIntoView({ block: 'start' })); }
  };
}
