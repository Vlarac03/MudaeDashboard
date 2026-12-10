
// «Posar al dia»: enganxes el que diu Mudae i el servidor ho desa a dades/ i refà el tauler
const GENPRE = { 'genere-h': '$imaa+osh= ', 'genere-w': '$imaa+osw= ', 'genere-x': '$imaa+oswh ' };
const META = __META__, SPECIALS = __SPECIALS__, SIZES = __SIZES__, HAREM_N = __HAREM_N__, SOURCES = __SOURCES__;  // SOURCES: sèrie d'on surt una especial → [personatges, especial]
const GENPEND = __GENPEND__;  // gènere → les teves sèries que encara no el tenen (una sèrie nova, per exemple)
const genCode = () => kindSel.value.startsWith('genere-') ? kindSel.value.slice(7) : '';
const kindSel = document.getElementById('updKind'), serieBox = document.getElementById('updSerieBox'), serieSel = document.getElementById('updSerie');
const newIn = document.getElementById('updNew'), txt = document.getElementById('updText'), updBtn = document.getElementById('updBtn');
const updMsg = document.getElementById('updMsg'), updCmd = document.getElementById('updCmd'), age = document.getElementById('updAge');
const days = iso => iso ? Math.floor((Date.now() - new Date(iso + 'T00:00:00')) / 864e5) : null;
const fa = n => n === null ? T('mai') : n === 0 ? T('avui') : n === 1 ? T('ahir') : T('fa {n} dies', { n });
(function () {
  const h = days(META.harem), w = days(META.wishlist);
  const ser = Object.entries(META.series || {}).sort((a, b) => a[1].localeCompare(b[1]))[0];
  age.textContent = T('Harem: {h} · Wishlist: {w}', { h: fa(h), w: fa(w) }) + (ser ? ' · ' + T('Sèrie més antiga: {s}, {d}', { s: ser[0], d: fa(days(ser[1])) }) : '');
  if (h === null || h >= 7) age.innerHTML = '<span class="tag bad">' + esc(T('Toca posar al dia el harem: $mma+s')) + '</span> ' + esc(age.textContent);
})();
const serieName = () => serieSel.value === '__new__' ? newIn.value.trim() : serieSel.value;
// totes les sèries d'una vegada: a+ diu la sèrie de cada personatge, o els propietaris, s per privat
const ALL = [...serieSel.options].map(o => o.value).filter(v => v !== '__new__' && !SPECIALS.includes(v));
const allNew = document.getElementById('updAllNew');
const newSeries = () => allNew.value.split('$').map(x => x.trim()).filter(x => x && !ALL.some(a => a.toLowerCase() === x.toLowerCase()));
const allList = () => [...ALL, ...newSeries()];
// Mudae contesta 1.000 personatges com a molt: l'ordre va per grups de 8 sèries i 1.000 personatges com a molt.
// Primer les sèries noves (no en sabem la mida), com les has escrit; després les teves, les grans amb les petites.
// Les especials hi entren amb les sèries d'on surten (Studio Ghibli → Howl's Moving Castle…); sense mida, com les noves.
// gen (h, w o x): l'ordre del gènere, només amb les sèries que encara no el tenen; el gènere d'un personatge no canvia.
function groups(gen) {
  const n = s => SIZES[s] || (SOURCES[s] || [])[0] || 0, sum = g => g.reduce((t, s) => t + n(s), 0), out = [];
  const src = gen ? [] : Object.keys(SOURCES), nw = gen ? [] : [...newSeries(), ...src.filter(s => !n(s))];
  for (let i = 0; i < nw.length; i += 8) out.push(nw.slice(i, i + 8));
  const known = [...(gen ? GENPEND[gen] || [] : ALL), ...src.filter(s => n(s))].sort((a, b) => n(b) - n(a));
  const gs = Array.from({ length: Math.max(Math.ceil(known.length / 8), Math.ceil(sum(known) / 1000)) }, () => []);
  for (const s of known) {
    let g = gs.filter(g => g.length < 8 && sum(g) + n(s) <= 1000).sort((a, b) => sum(a) - sum(b))[0];
    if (!g) gs.push(g = []);  // no hi cap enlloc (una sèrie de més de 1.000 va sola)
    g.push(s);
  }
  return out.concat(gs.filter(g => g.length));
}
// Les sèries del títol d'un $imaa+os («Castle + Pingu   3/7» → ['castle', 'pingu']), o [] si no en té
const pasteLines = text => text.split(/\r?\n/).map(l => l.replace(/^\d+\.\s+/, '').trim()).filter(Boolean);
const titleOf = ls => ls.slice(0, 6).map(l => l.match(/^(.*\S)\s+\d+\s*\/\s*\d+$/)).find(Boolean);
function titleParts(text) { const t = titleOf(pasteLines(text)); return t ? t[1].toLowerCase().split(' + ').map(s => s.trim()) : []; }
// La resposta d'un gènere només porta sèries que encara no el tenen: si el títol en porta d'altres, és una resposta normal
const genReply = text => { const p = titleParts(text), pend = (GENPEND[genCode()] || []).map(s => s.toLowerCase()); return p.length > 0 && p.every(s => pend.includes(s)); };
// Què has enganxat, mirant el text: la wishlist, moltes sèries o el harem («Nom - Sèrie»), o una sèrie (títol «Sèrie 12/34»)
function detect(text) {
  const ls = pasteLines(text);
  if (ls.slice(0, 4).some(l => /wishlist/i.test(l))) return { kind: 'wishlist' };
  const title = titleOf(ls), parts = titleParts(text);
  // el $imaa+os: el títol («Castle 3/8», «Pingu + ABBA 0/9») porta les sèries del final de les línies («Kevin Ryan - Castle»).
  // Amb una, és una sèrie; amb més, totes, encara que no hi hagi cap «=>» (ningú no en té cap): no és el harem
  if (ls.some(l => / - /.test(l) && parts.includes(l.split(' - ').pop().trim().toLowerCase())))
    return parts.length === 1 ? { kind: 'serie', serie: title[1] } : { kind: 'totes' };
  if (ls.filter(l => / - /.test(l)).length > ls.length / 2) return { kind: ls.some(l => /=>.* - /.test(l)) ? 'totes' : 'harem' };
  return title ? { kind: 'serie', serie: title[1] } : {};
}
function syncUpd() {
  serieBox.hidden = kindSel.value !== 'serie';
  newIn.hidden = serieSel.value !== '__new__';
  const esp = kindSel.value === 'serie' && SPECIALS.includes(serieName());
  document.getElementById('updEsp').hidden = !esp;
  const all = kindSel.value === 'totes', gen = kindSel.value.startsWith('genere-'), many = all || gen;
  const pre = gen ? GENPRE[kindSel.value] : '$imaa+os ';  // homes: h=, dones: w=, tots dos: wh (només els exactes, sense solapar-se)
  const gs = groups(genCode()), cmds = gs.map(g => pre + g.join(' $ ')), today = new Date().toLocaleDateString('sv');  // sv: AAAA-MM-DD, com el servidor
  document.getElementById('updGen').hidden = !gen;
  const cmd = kindSel.value === 'harem' ? '$mma+s' : kindSel.value === 'wishlist' ? '$wls' : many ? (cmds.length === 1 ? cmds[0] : pre)
    : esp ? '$imaso ' : '$imaso ' + (serieName() || '<' + T('sèrie') + '>');
  updCmd.textContent = many ? pre.trim() : cmd; updCmd.dataset.copy = cmd;  // la sencera surt a sota: aquí, sencera, no hi cap
  const allCopy = document.getElementById('updAllCopy');  // l'ordre sencera ben a la vista, amb les sèries
  document.getElementById('updAll').hidden = !many;
  const code = c => '<code>' + esc(c) + '</code>';
  document.getElementById('updAllCmd').innerHTML = !cmds.length ? (gen ? '<span class="tag good">' + esc(T('Fet')) + '</span> ' + esc(T('Ja saps aquest gènere de totes les teves sèries.')) : code(T('Encara no tens cap sèrie: escriu-les a «Sèries noves».')))
    : cmds.length === 1 ? code(cmds[0])
    : '<span class="muted" style="font-size:13px">' + esc(T("Mudae contesta 1.000 personatges com a molt: envia els grups d'un en un i enganxa cada resposta abans d'enviar el següent. Les sèries noves van primer.")) + '</span>'
      + cmds.map((c, i) => '<div class="give-row"><b>' + esc(T('Grup {n} de {t}', { n: i + 1, t: cmds.length })) + '</b>'
        + (!gen && gs[i].every(s => (META.series || {})[(SOURCES[s] || [])[1] || s] === today) ? '<span class="tag good">' + esc(T('Posat al dia avui')) + '</span>' : '') + '<button class="copybtn" data-copy="' + esc(c) + '">' + esc(T('Copiar ordre')) + '</button></div>' + code(c)).join('');
  allCopy.dataset.copy = cmds[0] || ''; allCopy.hidden = cmds.length !== 1;
  const ad = '$ad ' + allList().join(' $ '), adCopy = document.getElementById('updAdCopy');  // desbloqueja totes les teves sèries a les tirades
  document.getElementById('updAd').hidden = !all || !allList().length;
  document.getElementById('updAdCmd').textContent = adCopy.dataset.copy = ad;
  updBtn.disabled = location.protocol === 'file:' || !txt.value.trim() || (kindSel.value === 'serie' && !serieName());
}
[kindSel, serieSel, newIn, txt, allNew].forEach(el => el.addEventListener('input', syncUpd));
// Tria sol «Què enganxes» (i la sèrie, si la tens). newIfMissing: una sèrie que no tens passa a «Sèrie nova…» amb el seu nom
// (des de la casella d'Avui; aquí no, perquè per a una col·lecció especial enganxes el $imaso d'una altra sèrie)
function autoKind(newIfMissing) {
  const d = detect(txt.value); if (!d.kind) return false;
  kindSel.value = d.kind;
  const opt = d.serie && [...serieSel.options].find(o => o.value.toLowerCase() === d.serie.toLowerCase());
  if (opt) serieSel.value = opt.value;
  else if (d.serie && newIfMissing) { serieSel.value = '__new__'; newIn.value = d.serie; }
  [kindSel, serieSel].forEach(el => { try { localStorage.setItem('mudae-' + el.id, el.value); } catch (e) {} });
  syncUpd(); updMsg.innerHTML = '<span class="tag">' + esc(T('Detectat: {k}', { k: kindSel.selectedOptions[0].textContent })) + '</span>';
  return true;
}
// En enganxar, es desa sol si és segur: el harem, la wishlist, totes les sèries o una sèrie que ja tens.
// Una sèrie nova o una col·lecció especial (hi enganxes el $imaso d'una altra sèrie) les tries tu i cliques «Desar i actualitzar».
let updSaving = null;  // la promesa del darrer desat automàtic: la casella de dalt de tot hi mira si ha fallat
function autoSave() {  // false: no es desa sol · 'check': cal que ho confirmis · 'saving': ja s'està desant
  const d = detect(txt.value);
  if (updBtn.disabled || !d.kind) return false;
  if (d.kind === 'serie' && (serieSel.value === '__new__' || !d.serie || serieName().toLowerCase() !== d.serie.toLowerCase())) return false;
  // un $mma+s d'una sola sèrie sembla el harem, però desar-lo faria «d'algú» tots els altres: si en té menys de la meitat, el desa qui ho decideix
  const n = txt.value.split(/\r?\n/).filter(l => / - /.test(l)).length;
  if (d.kind === 'harem' && HAREM_N >= 20 && n < HAREM_N / 2) {
    updMsg.innerHTML += ' <span class="tag bad">' + esc(T('Comprova-ho')) + '</span> ' + esc(T('Hi ha {n} personatges i el teu harem en té {h}. Si és el harem sencer ($mma+s, sense sèrie), clica «Desar i actualitzar».', { n, h: HAREM_N }));
    return 'check';  // ja diu què cal fer: que no s'hi afegeixi l'altre missatge
  }
  updSaving = updBtn.onclick(); return 'saving';
}
txt.addEventListener('paste', () => setTimeout(() => {
  if (kindSel.value.startsWith('genere-')) { syncUpd(); if (!updBtn.disabled) updBtn.click(); return; }  // el gènere no es veu al text: el tries tu
  if (autoKind(false)) { if (!autoSave()) updMsg.innerHTML += ' ' + esc(T('Comprova la sèrie i clica «Desar i actualitzar».')); }
  else if (typeof pasteAll === 'function') pasteAll(txt.value, txt, updMsg);  // $kt, $k, $opz, $opp, $os, $bonus, $tu, $mmy= o $pd sumrare
}));
// el que vas triar l'última vegada (què enganxes i quina sèrie), per no haver-ho de canviar cada cop
[kindSel, serieSel].forEach(el => {
  try { const v = localStorage.getItem('mudae-' + el.id); if ([...el.options].some(o => o.value === v)) el.value = v; } catch (e) {}
  el.addEventListener('change', () => { try { localStorage.setItem('mudae-' + el.id, el.value); } catch (e) {} });
});
// el gènere triat, quan ja el tenen totes les sèries: el següent que falta, o «Totes les teves sèries»
// (si no, una resposta del $imaa+os enganxada a dalt de tot es desaria com a gènere)
if (genCode() && !(GENPEND[genCode()] || []).length) {
  kindSel.value = ['h', 'w', 'x'].filter(c => (GENPEND[c] || []).length).map(c => 'genere-' + c)[0] || 'totes';
  try { localStorage.setItem('mudae-updKind', kindSel.value); } catch (e) {}
}
// les sèries noves que encara no has desat es recorden (enganxes els grups d'un en un i la pàgina es recarrega)
try { allNew.value = localStorage.getItem('mudae-updAllNew') || ''; allNew.value = newSeries().join(' $ '); } catch (e) {}
allNew.addEventListener('input', () => { try { localStorage.setItem('mudae-updAllNew', allNew.value); } catch (e) {} });
const todayAll = document.getElementById('todayAll');  // botó $imaa+os d'Avui: si no hi cap en una ordre, porta als grups
if (todayAll && groups().length > 1) {
  todayAll.removeAttribute('data-copy'); todayAll.dataset.goto = 'eines'; todayAll.dataset.tip = T('Són massa sèries per a una ordre: porta als grups');
  todayAll.addEventListener('click', () => { kindSel.value = 'totes'; syncUpd(); });
}
if (location.protocol === 'file:') updMsg.innerHTML = OFF_MSG();
try {  // el que no s'ha pogut posar al dia la vegada anterior (es desa abans de recarregar)
  const w = sessionStorage.getItem('mudae-avis'), pre = JSON.parse(sessionStorage.getItem('mudae-abans') || 'null');
  const nous = pre ? ALL.filter(s => !pre.includes(s)) : [], ad = nous.length ? '$ad ' + nous.join(' $ ') : '';  // per desbloquejar les sèries noves, amb el nom de Mudae
  sessionStorage.removeItem('mudae-avis'); sessionStorage.removeItem('mudae-abans');
  if (w || ad) updMsg.innerHTML = '<span class="tag good">' + esc(T('Desat')) + '</span>'
    + (w ? ' <span class="tag bad">' + esc(T('Atenció')) + '</span> ' + esc(w) : '')
    + (ad ? ' ' + esc(T('Sèrie nova: desbloqueja-la perquè et surti a les tirades:')) + ' <button class="cmd" data-copy="' + esc(ad) + '">' + esc(ad) + '</button>' : '');
} catch (e) {}
try {  // «Desat», també a la casella de dalt de tot (que es veu a la pestanya on ets)
  const k = sessionStorage.getItem('mudae-desat'); sessionStorage.removeItem('mudae-desat');
  if (k) document.getElementById('tuMsg').innerHTML = '<span class="tag good">' + esc(T('Desat')) + '</span> <span class="muted">' + esc(k) + '</span>' + (updMsg.innerHTML ? ' ' + updMsg.innerHTML : '');
} catch (e) {}
updBtn.onclick = async () => {
  updBtn.disabled = true; updMsg.textContent = T('Desant…');
  try {
    const noves = kindSel.value === 'totes' ? newSeries() : kindSel.value === 'serie' && serieSel.value === '__new__' ? [serieName()] : [];
    const j = await postJSON('/dades', { kind: kindSel.value, serie: serieName(), text: txt.value, noves: kindSel.value === 'totes' ? noves : [], grups: genCode() ? groups(genCode()) : [] });
    if (j.ok) {
      try { sessionStorage.setItem('mudae-desat', kindSel.selectedOptions[0].textContent); } catch (e) {}
      try { if (j.warn) sessionStorage.setItem('mudae-avis', j.warn); if (noves.length) sessionStorage.setItem('mudae-abans', JSON.stringify(ALL)); } catch (e) {}
      location.reload();
    }
    else { updMsg.innerHTML = ERR_MSG(j.error); syncUpd(); }
  } catch (err) { updMsg.innerHTML = NET_MSG(); syncUpd(); }
};
syncUpd();
