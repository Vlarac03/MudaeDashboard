
// «Col·lecció especial»: un grup de personatges triat per tu; si escrius el nom d'una que ja tens, s'hi carreguen els seus
const espName = document.getElementById('espName'), espText = document.getElementById('espText');
const espBtn = document.getElementById('espBtn'), espMsg = document.getElementById('espMsg');
const espSync = () => { espBtn.disabled = location.protocol === 'file:' || !espName.value.trim() || !espText.value.trim(); };
espName.addEventListener('input', () => {
  const n = espName.value.trim();
  if (SPECIALS.includes(n) && COLL[n] && !espText.value.trim()) espText.value = COLL[n].map(c => c.n).join('\n');
  espSync();
});
espText.addEventListener('input', espSync);
if (location.protocol === 'file:') espMsg.innerHTML = OFF_MSG();
espBtn.onclick = async () => {
  espBtn.disabled = true; espMsg.textContent = T('Desant…');
  try {
    const j = await postJSON('/especial', { name: espName.value.trim(), text: espText.value });
    if (j.ok) { try { localStorage.setItem('mudae-coll', espName.value.trim()); } catch (e) {} if (window.syncStateNow) await window.syncStateNow(); location.reload(); }
    else { espMsg.innerHTML = ERR_MSG(j.error); espSync(); }
  } catch (err) { espMsg.innerHTML = NET_MSG(); espSync(); }
};
espSync();
