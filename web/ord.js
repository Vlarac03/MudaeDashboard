
// «Ordres d'ús habitual»: el cercador filtra per ordre, pel que fa o pel nom del grup, i obre els grups on n'hi ha
const ordQ = document.getElementById('ordQ'), ordGroups = [...document.querySelectorAll('#ordres details.og')];
ordQ.addEventListener('input', () => {
  const k = ordQ.value.trim().toLowerCase();
  let any = false;
  ordGroups.forEach(g => {
    const all = g.querySelector('h3').textContent.toLowerCase().includes(k);
    let n = 0;
    g.querySelectorAll('.oline').forEach(l => { l.hidden = !!k && !all && !l.textContent.toLowerCase().includes(k); n += !l.hidden; });
    g.hidden = !n; g.open = k ? !!n : foldOpen(g.dataset.fold, g.hasAttribute('data-open')); any = any || !!n;
  });
  document.getElementById('ordNone').hidden = any;
});
