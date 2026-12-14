
// «Què tirar»: amb el gènere de cada personatge ($imaa+osh= …) diu si tirar $h, $w o $m, per completar sèries o per fer claus.
// GEN: sèrie → { h, w, x: [total, teus, lliures], u: sense gènere }. x (tots dos) surt tant a $h com a $w.
const GEN = __GEN__, GENCHAR = __GENCHAR__;  // GENCHAR: sèrie → { personatge: h|w|x }
const REC_CLOSE = { complete: 1.5, keys: 1.15 };  // si un gènere no guanya per tant, el mixt ($m) cobreix tots dos
function recSum(scope) {
  const names = scope === '*' ? Object.keys(GEN) : GEN[scope] ? [scope] : [];
  const t = { h: [0, 0, 0], w: [0, 0, 0], x: [0, 0, 0], u: 0, known: 0, all: names.length };
  for (const s of names) {
    const g = GEN[s]; t.u += g.u;
    for (const k of 'hwx') for (let i = 0; i < 3; i++) t[k][i] += g[k][i];
    if (g.h[0] + g.w[0] + g.x[0]) t.known++;
  }
  return t;
}
function recommend(goal, t) {
  const { h, w, x } = t, c = REC_CLOSE[goal];
  if (!t.known) return { none: true };
  if (goal === 'complete') {
    const a = h[2], b = w[2];
    if (!a && !b && !x[2]) return { done: true, a, b, x: x[2] };
    return { cmd: !a && !b ? '$m' : a >= c * b ? '$h' : b >= c * a ? '$w' : '$m', a, b, x: x[2] };
  }
  const rate = g => g[0] + x[0] ? (g[1] + x[1]) / (g[0] + x[0]) : 0, a = rate(h), b = rate(w);
  if (!h[1] && !w[1] && !x[1]) return { nomine: true };
  return { cmd: a > 0 && a >= c * b ? '$h' : b > 0 && b >= c * a ? '$w' : '$m', a: Math.round(a * 100), b: Math.round(b * 100), x: x[1] };
}
// «Les que tinc amb més claus»: els X primers del $mmy= (guardat a Millores) i de quin gènere són
function mmyKeys() { try { return JSON.parse(localStorage.getItem('mudae-millores') || '{}').keys || null; } catch (e) { return null; } }
function recTop(scope, n) {
  const keys = mmyKeys(); if (!keys) return { nokeys: true };
  const nn = s => (typeof window !== 'undefined' && window.normName ? window.normName(s) : String(s || '').trim().toLowerCase());
  const code = {}, names = scope === '*' ? Object.keys(GENCHAR) : GENCHAR[scope] ? [scope] : [];
  for (const s of names) for (const [nm, c] of Object.entries(GENCHAR[s])) { const k = nn(nm); if (!(k in code)) code[k] = c; }
  if (!Object.keys(code).length) return { none: true };
  const top = keys.toSorted((a, b) => b[1] - a[1]).filter(([nm]) => scope === '*' || nn(nm) in code).slice(0, n);
  const cnt = { h: 0, w: 0, x: 0, u: 0 };
  for (const [nm] of top) cnt[code[nn(nm)] || 'u']++;
  if (!top.length) return { nomine: true };
  if (!cnt.h && !cnt.w && !cnt.x) return { none: true };
  const c = REC_CLOSE.complete, a = cnt.h, b = cnt.w;
  return { cmd: !a && !b ? '$m' : a >= c * b ? '$h' : b >= c * a ? '$w' : '$m', n: top.length, a, b, x: cnt.x, u: cnt.u };
}
const ROLL_NAME = () => ({ '$h': T('Tira homes'), '$w': T('Tira dones'), '$m': T('Tira mixt') });
// una línia per sèrie (a l'àlbum de Col·leccions): quants hi ha de cada gènere i què tirar
function recLine(serie) {
  const t = recSum(serie);
  if (!t.known) return '<span class="tag">' + esc(T('Sense gènere')) + '</span> ' + esc(T('A «Posar al dia» tria Homes, Dones i Tots dos de les sèries.'));
  const cnt = (k, g) => esc(T(k)) + ' <b>' + g[1] + '/' + g[0] + '</b>';
  const cc = recommend('complete', t), ck = recommend('keys', t);
  const cmd = r => r.cmd ? '<button class="cmd" data-copy="' + r.cmd + '">' + r.cmd + '</button>' : '<span class="muted">—</span>';
  return cnt('Homes', t.h) + ' · ' + cnt('Dones', t.w) + ' · ' + cnt('Tots dos', t.x) + (t.u ? ' · ' + esc(T('{n} sense gènere', { n: t.u })) : '')
    + ' &nbsp;→&nbsp; ' + esc(T('Completar')) + ' ' + cmd(cc) + ' · ' + esc(T('Claus')) + ' ' + cmd(ck);
}
(function () {
  const goalSel = document.getElementById('recGoal'), scopeSel = document.getElementById('recScope'), out = document.getElementById('recOut'), topIn = document.getElementById('recTop');
  if (!goalSel) return;
  const names = Object.keys(GEN).sort((a, b) => a.localeCompare(b));
  scopeSel.innerHTML = '<option value="*">' + esc(T('Totes les sèries')) + '</option>' + names.map(n => '<option>' + esc(n) + '</option>').join('');
  try {
    const g = localStorage.getItem('mudae-recGoal'), s = localStorage.getItem('mudae-recScope');
    if (g in REC_CLOSE || g === 'top') goalSel.value = g;
    const n = parseInt(localStorage.getItem('mudae-recTop'), 10); if (n > 0) topIn.value = n;
    if (s === '*' || names.includes(s)) scopeSel.value = s;
  } catch (e) {}
  function draw() {
    const goal = goalSel.value, top = goal === 'top', t = recSum(scopeSel.value);
    const r = top ? recTop(scopeSel.value, Math.max(1, parseInt(topIn.value, 10) || 10)) : recommend(goal, t);
    topIn.hidden = !top;
    try { localStorage.setItem('mudae-recGoal', goal); localStorage.setItem('mudae-recScope', scopeSel.value); localStorage.setItem('mudae-recTop', topIn.value); } catch (e) {}
    const go = '<button type="button" class="cmd to" data-goto="eines">' + esc(T('Posar al dia')) + ' →</button>';
    if (r.nokeys) {
      out.innerHTML = '<p class="muted" style="margin:0">' + esc(T('Enganxa el $mmy=s per saber quins et surten més.')) + '</p> <button type="button" class="cmd to" data-goto="mill">' + esc(T('Millores')) + ' →</button>';
      return;
    }
    if (r.none) {
      out.innerHTML = '<p class="muted" style="margin:0">' + esc(T("Encara no sé el gènere dels personatges. A «Posar al dia» tria Homes, Dones i Tots dos de les sèries, envia cada ordre i enganxa'n la resposta (un sol cop).")) + '</p> ' + go;
      return;
    }
    let html;
    if (r.done) html = '<span class="tag good">' + esc(T('Completat')) + '</span> ' + esc(T('No et falta cap personatge lliure.'));
    else if (r.nomine) html = '<span class="tag">' + esc(T('Sense claus')) + '</span> ' + esc(T('Encara no tens cap personatge en aquestes sèries.'));
    else {
      const activeCmd = typeof window !== 'undefined' && window.currentRollCmd ? window.currentRollCmd() : '$m';
      const rollAction = r.cmd !== activeCmd
        ? ' <button type="button" class="tab" data-use-roll="' + r.cmd + '">' + esc(T('Posar {cmd} a Avui', { cmd: r.cmd })) + '</button>'
        : ' <span class="tag good">' + esc(T('Actiu a Avui')) + '</span>'
          + (activeCmd !== '$m' ? ' <button type="button" class="tab" data-use-roll="$m">' + esc(T('Tornar a $m')) + '</button>' : '');
      const detail = top ? T('De les {n} amb més claus: {h} homes, {w} dones i {x} de tots dos', { n: r.n, h: r.a, w: r.b, x: r.x }) + (r.u ? ' · ' + T('{n} sense gènere', { n: r.u }) : '')
        : goal === 'complete' ? T('Et falten {h} homes, {w} dones i {x} de tots dos', { h: r.a, w: r.b, x: r.x })
        : T('Tens el {h} % dels homes i el {w} % de les dones', { h: r.a, w: r.b });
      html = '<div class="give-row" style="margin:0"><button class="cmd" data-copy="' + r.cmd + '">' + r.cmd + '</button> <b>' + esc(ROLL_NAME()[r.cmd]) + '</b> <span class="muted">' + esc(detail) + '</span>' + rollAction + '</div>';
    }
    html += '<p class="muted" style="margin:8px 0 0;font-size:13px">' + esc(goal === 'complete'
      ? T('Tira el gènere amb més personatges lliures. Si hi ha poca diferència, el mixt ($m) cobreix tots dos.')
      : top ? T('Les claus surten quan et torna a sortir un personatge que ja tens: tira el gènere on hi ha més dels que tens amb més claus.')
      : T('Una clau surt quan et torna a sortir un personatge que ja tens, sense reclamar-lo: tira el gènere on en tens més, en proporció.')) + '</p>';
    if (top) { /* el gènere dels X ja és al detall */ }
    else if (t.all > t.known) html += '<p class="muted" style="margin:4px 0 0;font-size:13px">' + esc(T('{n} sèries sense gènere.', { n: t.all - t.known })) + ' ' + go + '</p>';
    else if (t.u) html += '<p class="muted" style="margin:4px 0 0;font-size:13px">' + esc(T('{n} personatges sense gènere: torna a enganxar-los a «Posar al dia».', { n: t.u })) + ' ' + go + '</p>';
    out.innerHTML = html;
  }
  goalSel.addEventListener('change', draw); scopeSel.addEventListener('change', draw); topIn.addEventListener('input', draw);
  out.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-use-roll]'); if (!b) return;
    const cmd = b.dataset.useRoll;
    try { localStorage.setItem('mudae-rollCmd', cmd); if (window.syncStateNow) window.syncStateNow(true); } catch (e) {}
    if (window.applyRollCmd) window.applyRollCmd(cmd);
    draw();
  });
  document.addEventListener('mudae-mill', draw);  // enganxes el $mmy= a la casella d'Avui: es posa al dia sol
  draw();
})();
