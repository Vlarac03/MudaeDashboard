
// «Sèrie dels teus personatges»: desa la sèrie d'un personatge (servidor) i refà el tauler
const clsName = document.getElementById('clsName'), clsSerie = document.getElementById('clsSerie');
const clsBtn = document.getElementById('clsBtn'), clsMsg = document.getElementById('clsMsg');
const clsSync = () => { clsBtn.disabled = location.protocol === 'file:' || !clsName.value.trim() || !clsSerie.value.trim(); };
[clsName, clsSerie].forEach(el => el.addEventListener('input', clsSync));
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-fill]'); if (!b) return;
  clsName.value = b.dataset.fill; clsSync(); clsSerie.focus();
});
clsBtn.onclick = async () => {
  clsBtn.disabled = true; clsMsg.textContent = T('Desant…');
  try {
    const j = await postJSON('/classifica', { name: clsName.value.trim(), serie: clsSerie.value.trim() });
    if (j.ok) location.reload(); else { clsMsg.innerHTML = ERR_MSG(j.error); clsSync(); }
  } catch (err) { clsMsg.innerHTML = NET_MSG(); clsSync(); }
};
if (location.protocol === 'file:') clsMsg.innerHTML = OFF_MSG();
clsSync();
