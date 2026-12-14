
// La casella de dalt de tot (a totes les pestanyes): hi enganxes qualsevol missatge de Mudae i el tauler l'envia on toca
const tuText = document.getElementById('tuText'), tuMsg = document.getElementById('tuMsg');
const goTo = (v, name) => `<button type="button" class="cmd to" data-goto="${v}">${esc(name)} →</button>`;
function pasteOne(text, area = tuText, msg = tuMsg) {  // area i msg: la casella on has enganxat i on surt el missatge
  text = noEmoji(text);
  if (!text.trim()) return;
  // el $bonus parla del $rt i de «claims = 30»: que no es prengui per un $tu (capçalera, o moltes línies amb la font entre parèntesis: «($kt)»)
  // i el $kt sencer parla de «+1 roll por hora» i del $dk (pisos 11 i 6): tampoc no és un $tu
  const bonusLike = /bonos del jugador|player bonus|\$build\b|\$towervalue|:tow\d+:|\$togglekakera\b|\$kakerareward\b|\$infokl\b|kakeratower|kakeraloots|total value:|total invested:/i.test(text) || (text.match(/\([^)\n]*\$(?:kl?|kt|bk|bw|sw|op|shop)\b[^)\n]*\)/g) || []).length >= 3;
  const tu = bonusLike ? {} : readTu(text), prev = txt.value;
  if (('claim' in tu || 'rolls' in tu) && Object.keys(tu).length > 2) {  // el $tu: marca les caselles (i la kakera i les esferes de Millores)
    window.millTu(text);
    const P = readPower(text);
    if (P) try { localStorage.setItem('mudae-poder', JSON.stringify({ ...P, t: Date.now() })); } catch (e) {}
    RS = learnResets(RS, readResets(text), Date.now());  // el rellotge, amb els reinicis del teu servidor
    try { localStorage.setItem('mudae-reinici', JSON.stringify(RS)); } catch (e) {}
    powerDraw(); resetDraw(); applyTu(tu, Date.now()); pendDraw(); area.value = '';
    if (typeof window !== 'undefined' && window.syncStateNow) window.syncStateNow(true);
    msg.innerHTML = '<span class="tag good">' + esc(T('Marcat segons el $tu')) + '</span>';
    return;
  }
  if ('p' in tu && Object.keys(tu).length === 2) {  // «Tiempo restante antes de su próximo $p: 42 min.»
    applyTu({ p: tu.p }, Date.now()); area.value = '';
    msg.innerHTML = '<span class="tag good">' + esc(T('Pokéslot marcat')) + '</span>';
    return;
  }
  if (pdRead(text)) {  // abans que «Posar al dia»: «100 / 1.025» sembla el títol d'una sèrie
    area.value = '';
    msg.innerHTML = '<span class="tag good">' + esc(T('Pokédex al dia')) + '</span> ' + goTo('coll', T('Col·leccions'));
    return;
  }
  if (/\/\s*1[.,]?\d{3}\s*-\s*\S+\s+\d+\s*\/\s*\d+/.test(text)) {  // una pàgina del $pd («100 / 1.025 - Page 1 / 10»): no és una sèrie
    msg.innerHTML = '<span class="tag bad">' + esc(T('No ho entenc')) + '</span> ' + esc(T('Per a la Pokédex, enganxa el $pd sumrare (un sol missatge), no les pàgines del $pd.'));
    return;
  }
  const set = /\$set|setting|configuraci|ajuste/i.test(text) ? readSettings(text) : null;
  if (set) {  // $settings: cada quant hi ha reclam i a quin minut es reinicia tot
    RS.iv = set.iv; if (set.m != null) RS.m = set.m;
    try { localStorage.setItem('mudae-reinici', JSON.stringify(RS)); } catch (e) {}
    resetDraw(); tick(); pendDraw(); area.value = '';
    msg.innerHTML = '<span class="tag good">' + esc(T('Reclam cada {n} min', { n: set.iv })) + '</span>';
    return;
  }
  const read = millRead(text);  // $k, $kt, $opp, $os, $mmy= o $bonus: diu què ha entès
  if (read) {
    area.value = '';
    if (millRead.ka && location.protocol.startsWith('http')) postJSON('/harem-noms', { names: millRead.ka }).then(j => {  // el $mmk=s també és el harem
      if (j.ok && !j.warn) { META.harem = new Date().toLocaleDateString('sv'); millDraw(); }
      else msg.insertAdjacentHTML('beforeend', ' ' + (j.ok ? '<span class="muted">' + esc(j.warn) + '</span>' : ERR_MSG(j.error)));
    }).catch(() => {});
    msg.innerHTML = '<span class="tag good">' + esc(T('Llegit a Millores')) + '</span> <span class="muted">' + esc(read) + '</span> ' + goTo('mill', T('Millores'));
    return;
  }
  txt.value = text;
  // has triat un gènere a «Posar al dia» (o des de «Pendent!»): la resposta del $imaa+osh= sembla «Totes les sèries» o el harem.
  // Només si el títol porta sèries que encara no tenen aquell gènere: si no, és una resposta normal (el gènere s'havia quedat triat)
  if (genCode() && genReply(text) && ['totes', 'harem', 'serie'].includes(detect(text).kind)) {
    syncUpd();
    if (!updBtn.disabled) {
      area.value = ''; updSaving = updBtn.onclick();
      msg.innerHTML = '<span class="tag">' + esc(T('Desant…')) + '</span> <span class="muted">' + esc(kindSel.selectedOptions[0].textContent) + '</span>';
      Promise.resolve(updSaving).then(() => { if (updMsg.querySelector('.bad')) msg.innerHTML = updMsg.innerHTML; });
      return;
    }
  }
  if (autoKind(true)) {  // el harem, la wishlist o sèries: es desa sol si és segur; si no, ho confirmes aquí mateix, sense canviar de pestanya
    area.value = '';
    const r = autoSave();
    if (r === 'saving') {
      msg.innerHTML = '<span class="tag">' + esc(T('Desant…')) + '</span> <span class="muted">' + esc(kindSel.selectedOptions[0].textContent) + '</span>';
      Promise.resolve(updSaving).then(() => { if (updMsg.querySelector('.bad')) msg.innerHTML = updMsg.innerHTML; });  // si falla, l'error és aquí; si va bé, la pàgina es recarrega
    } else askShow(r === 'check', msg);
    return;
  }
  txt.value = prev; syncUpd();
  msg.innerHTML = '<span class="tag bad">' + esc(T('No ho entenc')) + '</span> ' + esc(T('Enganxa el missatge sencer de Mudae.'));
}
// Què ha entès i què falta, sempre a la vista: després de cada enganxada que ha anat bé, les ordres que encara falten
// Confirmació sota la casella: una sèrie nova (el nom es pot corregir) o un harem que sembla incomplet. Desar fa el mateix que «Desar i actualitzar».
const ask = document.getElementById('pasteAsk'), askText = document.getElementById('askText'), askName = document.getElementById('askName');
function askHide() { ask.hidden = true; }
function askShow(check, msg) {
  const kind = kindSel.selectedOptions[0].textContent, isNew = kindSel.value === 'serie' && serieSel.value === '__new__';
  msg.innerHTML = '<span class="tag">' + esc(T('Detectat: {k}', { k: kind })) + '</span>';
  askName.hidden = !isNew; askName.value = isNew ? newIn.value : '';
  askText.innerHTML = check ? updMsg.innerHTML.replace(/<span class="tag">.*?<\/span>\s*/, '')
    : esc(isNew ? T('És una sèrie nova: comprova el nom i clica «Desar i actualitzar».') : T('Comprova la sèrie i clica «Desar i actualitzar».'))
      + (updBtn.disabled && !isNew ? ' ' + goTo('eines', T('Posar al dia')) : '');
  document.getElementById('askOk').disabled = updBtn.disabled && !isNew;
  ask.hidden = false;
}
document.getElementById('askNo').onclick = () => { askHide(); txt.value = ''; syncUpd(); tuMsg.replaceChildren(); updMsg.replaceChildren(); };
document.getElementById('askOk').onclick = async () => {
  if (!askName.hidden) { newIn.value = askName.value; serieSel.value = '__new__'; syncUpd(); }
  askHide(); tuMsg.innerHTML = '<span class="tag">' + esc(T('Desant…')) + '</span>';
  await updBtn.onclick();  // si va bé, la pàgina es recarrega; si no, l'error surt aquí
  if (updMsg.querySelector('.bad')) tuMsg.innerHTML = updMsg.innerHTML;
};
askName.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); document.getElementById('askOk').click(); } });
function pasteAll(text, area = tuText, msg = tuMsg) {
  askHide();
  pasteOne(text, area, msg);
  if (!msg.querySelector('.tag.good')) return;
  pendDraw();
  const miss = window.PEND_LABELS || [];
  msg.innerHTML += ' <span class="muted">' + esc(miss.length ? T('Falta: {list}', { list: miss.slice(0, 4).join(' · ') + (miss.length > 4 ? ' …' : '') }) : T('No falta res')) + '</span>';
}
tuText.addEventListener('paste', () => setTimeout(() => pasteAll(tuText.value)));
// Ctrl+V a qualsevol lloc de la pàgina (fora d'una casella de text), o arrossegar-hi un text o un fitxer .txt
const inField = el => !!(el && el.closest && el.closest('textarea, input, select, [contenteditable]'));
document.addEventListener('paste', ev => {
  if (inField(ev.target)) return;
  const text = ev.clipboardData && ev.clipboardData.getData('text');
  if (!text || !text.trim()) return;
  ev.preventDefault(); pasteAll(text);
});
document.addEventListener('dragover', ev => {
  const ty = ev.dataTransfer && [...ev.dataTransfer.types];
  if (ty && !inField(ev.target) && (ty.includes('text/plain') || ty.includes('Files'))) ev.preventDefault();
});
document.addEventListener('drop', ev => {
  const dt = ev.dataTransfer; if (!dt || inField(ev.target)) return;
  const f = dt.files && dt.files[0];
  if (f && (f.type === 'text/plain' || /\.txt$/i.test(f.name))) { ev.preventDefault(); f.text().then(t => pasteAll(t)); return; }
  const text = dt.getData('text'); if (text && text.trim()) { ev.preventDefault(); pasteAll(text); }
});
// «Pendent!»: el que depèn del teu servidor o de tu i encara no has enganxat, amb l'ordre que ho diu. No suposem res.
const NEED = __NEED__;
// un avís de gènere de «Pendent!» porta a «Posar al dia» amb aquell gènere ja triat
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-gen]'); if (!b) return;
  kindSel.value = b.dataset.gen; try { localStorage.setItem('mudae-updKind', kindSel.value); } catch (e) {}
  syncUpd(); txt.focus();
});
function pendDraw() {
  const out = [], add = (cmd, why, label) => out.push(`<li><button class="cmd" data-copy="${esc(cmd)}">${esc(label || cmd.trim())}</button> <span class="muted">${esc(why)}</span></li>`);
  if (RS.m == null || !RS.next) add('$tu', T('quan tornen les tirades i el reclam, i el poder de kakera'));
  if (!RS.iv) add('$settings', T('cada quant hi ha reclam al servidor'));
  if (!hasBonus()) add('$bonus', T('cada quant pots fer el $rt i quants llocs tens a la wishlist'));
  if (!M.bp) add('$k', T('les teves insígnies i quant costen al servidor'));
  if (!M.opps) add('$mmz10+s', T('quins personatges tenen la millora 10 (llista sencera per privat)'));
  if (!M.ka) add('$mmk=s', T('valor de kakera de cada personatge (per privat)'));
  if ((M.nf == null || !M.tv) && !M.ktCost) add('$kt', T('la torre: quants pisos tens i quant costa el següent'));
  else if (M.nf == null || !M.tv) out.push(`<li>${goTo('mill', T('Millores'))} <span class="muted">${esc(T('la torre: marca els pisos que tens (o escriu el preu base de la torre)'))}</span></li>`);
  NEED.forEach(([cmd, why, label, gen]) => gen
    ? out.push(`<li><button type="button" class="cmd to" data-goto="eines" data-gen="${esc(gen)}">${esc(label)} →</button> <span class="muted">${esc(why)}</span></li>`)
    : add(cmd, why, label));
  document.getElementById('pendList').innerHTML = out.join('');
  document.getElementById('pend').hidden = !out.length;
  document.getElementById('pendN').textContent = out.length ? T('{n} ordres', { n: out.length }) : '';
  window.PEND_LABELS = out.map(h => { const m = h.match(/>([^<]+)<\/button>/); return m ? m[1].replace(/ →$/, '') : ''; }).filter(Boolean);
}
pendDraw();
