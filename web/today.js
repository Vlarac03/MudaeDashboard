
// Els reinicis del teu servidor: res de suposat. Del $tu, el minut de les tirades (cada hora) i el pròxim reclam;
// del $settings, cada quant hi ha reclam ($setclaim). Sense aquestes dades, el tauler et diu què has d'enganxar.
let RS = {}; try { RS = JSON.parse(localStorage.getItem('mudae-reinici')) || {}; } catch (e) {}
if (RS.c) RS = {};  // el format d'abans (hores fixes de config.json): es torna a aprendre del $tu
const MIN = 60000, HOUR = 3600000;
const clock = document.getElementById('clock');
const pad = n => String(n).padStart(2, '0');
const fmt = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// El pròxim reinici de tirades i de reclam després de `t` (ms), o null si encara no ho sabem
function nextRoll(t) { if (RS.m == null) return null; const d = new Date(t); d.setMinutes(RS.m, 0, 0); return +d > t ? +d : +d + HOUR; }
function nextClaim(t) {
  if (!RS.next) return null;
  if (!RS.iv) return RS.next > t ? RS.next : null;
  const iv = RS.iv * MIN; return RS.next + (Math.floor((t - RS.next) / iv) + 1) * iv;
}
const lastClaim = t => { const n = nextClaim(t); return n == null ? (RS.next && RS.next <= t ? RS.next : null) : RS.iv ? n - RS.iv * MIN : null; };
// Quan es pot tornar a fer una tasca marcada a l'hora `t` (ms): al reinici de cada hora, al pròxim reclam, a mitjanit UTC,
// al cap de les hores del $rt (del $bonus) o al cap de N hores. Infinity: no ho sabem (falta enganxar alguna cosa).
function until(torna, t) {
  if (torna === 'hora') return nextRoll(t) ?? Infinity;
  if (torna === 'reclam') return nextClaim(t) ?? Infinity;
  if (torna === 'rt') return window.RT_H ? t + window.RT_H * HOUR : Infinity;
  if (torna === 'utc') { const d = new Date(t); d.setUTCHours(24, 0, 0, 0); return +d; }
  return t + Number(torna) * HOUR;
}
// Del $tu, d'aquí quants minuts es reinicien el reclam i les tirades (0 = no ho diu)
function readResets(text) {
  const ls = text.split(/\r?\n/), isClaim = l => /reclamar|\bclaim/i.test(l);
  const c = ls.find(isClaim), r = ls.find(l => !isClaim(l) && !/\$daily/i.test(l) && /reinicio|reset/i.test(l));
  return { claim: c ? tuMins(c) : 0, roll: r ? tuMins(r) : 0 };
}
// Aprèn el minut de les tirades i l'hora del pròxim reclam del $tu enganxat a l'hora `now` (Mudae diu minuts sencers: el reinici cau a mig minut)
function learnResets(R, r, now) {
  const at = n => { const d = new Date(now + (n + 0.5) * MIN); d.setSeconds(0, 0); return d; };
  const out = { ...R };
  if (r.roll) out.m = at(r.roll).getMinutes();
  if (r.claim) out.next = +at(r.claim);
  return out;
}
// Del $settings: cada quant hi ha reclam en minuts (iv, de la línia del $setclaim, entre 60 i 600) i el minut dels reinicis (m, del $setinterval).
// «· Reinicio de reclamos: Cada 180 min. ($setclaim)» i «· Minuto exacto de cada reinicio: xx:02 ($setinterval)». null si no hi és.
function readSettings(text) {
  const ls = text.split(/\r?\n/), line = re => ls.find(l => re.test(l));
  const c = line(/\$setclaim/i) || line(/reclam|claim/i), i = line(/\$setinterval/i);
  const m = c && c.match(/(\d{2,3})\s*min/i), h = c && c.match(/(\d+(?:[.,]\d+)?)\s*h/i);
  const iv = m ? +m[1] : h ? Math.round(parseFloat(h[1].replace(',', '.')) * 60) : null;
  const mm = i && i.match(/:\s*(\d{1,2})\b/);
  return iv >= 60 && iv <= 600 ? { iv, m: mm && +mm[1] < 60 ? +mm[1] : null } : null;
}
// El $tu enganxat: per a cada tasca, quants minuts falten perquè la puguis tornar a fer (0 = ja la pots fer).
// Fem servir els minuts que diu Mudae, no les hores fixes: cada servidor reinicia tirades i reclams a una hora diferent.
// true = no la pots fer però el $tu no diu quan: torna com si l'haguessis marcada manualment.
const tuMins = l => { const m = l.match(/(\d+)\s*h(?:\s*(\d+)\s*min)?|(\d+)\s*min/i); return m ? (m[1] ? m[1] * 60 + (+m[2] || 0) : +m[3]) : 0; };
function readTu(text) {
  const r = {}, set = (k, v) => { if (!(k in r)) r[k] = v; }, mins = tuMins;  // la primera línia que en parla mana
  const no = l => /\bno puedes\b|\bno pots\b|can't|cannot|can not/i.test(l);
  const ready = l => /disponible|available|ready|listo|lista|a punt/i.test(l) && !/\bnot?\b/i.test(l);  // «no está disponible», «not ready»
  const wait = l => ready(l) ? 0 : mins(l) || true;
  const ls = text.split(/\r?\n/);
  ls.forEach((l, k) => {
    const low = l.toLowerCase(), n = re => { const m = l.match(re); return m ? +m[1] : null; };
    if (/reclamar|\bclaim/.test(low)) set('claim', no(l) ? mins(l) || true : 0);
    else if (n(/(\d+)\s*rolls?\b/i) !== null) { set('rollsN', n(/(\d+)\s*rolls?\b/i)); if (mins(l)) set('rollsIn', mins(l)); }
    else if (/\$daily\b/.test(low)) set('daily', wait(l));
    else if (/reinicio|reset/.test(low)) set('rollsIn', mins(l));  // «El siguiente reinicio será en 18 min.»: les tirades
    else if (/kakera/.test(low) && /reacc|react/.test(low)) set('kakera', no(l) ? mins(l) || true : 0);
    else if (/\$rt\b/.test(low)) set('rt', wait(l));
    else if (/\$dk\b/.test(low)) set('dk', wait(l));
    else if (/\$p\b|pok[eé]mon/.test(low)) set('p', wait(l));  // format esperat per a la línia de Pokéslot al $tu
    else if (/\bvot|\bvote/.test(low)) set('vote', mins(l));
    else if (/\$oh\b/.test(low)) {
      const next = mins(l) || mins(ls.slice(k + 1).find(x => x.trim()) || '') || true;  // «14h 16 min hasta la recarga.»
      const oh = n(/(\d+)\s*\$oh\b/i), oc = n(/(\d+)\s*\$oc\b/i);
      if (oh !== null) set('oh', oh ? 0 : next);
      if (oc !== null) set('oc', oc ? 0 : next);
    }
  });
  if ('rollsN' in r) r.rolls = r.rollsN ? 0 : r.rollsIn || true;
  delete r.rollsN; delete r.rollsIn;
  if (Object.keys(r).length) r.tu = true;  // el $tu mateix: acabes de fer-lo
  return r;
}
// Marca les tasques segons el $tu: si en sabem els minuts, tornen just aleshores ({b: quan}); si no, com si es marquessin manualment
function applyTu(r, now) {
  const s = load();
  document.querySelectorAll('input[data-tu]').forEach(i => {
    const v = r[i.dataset.tu]; if (v === undefined) return;
    if (!v) delete s[i.dataset.id];
    else s[i.dataset.id] = v === true ? now : { b: now + v * 60000 };
  });
  save(s); tick();
}
// El poder de kakera del $tu («Poder: 110%», «consume 36% de su poder», «10+ llaves … (18%)»): {p, c, h}, o null si no hi surt
function readPower(text) {
  const p = text.match(/(?:^|\n)\s*(?:poder|power)\s*:\s*(\d+)\s*%/i), c = text.match(/(\d+)\s*%[^\n]*(?:poder|power)/i);
  const h = text.match(/10\+[^\n]*?(\d+)\s*%/);
  return p && c ? { p: +p[1], c: +c[1], h: h ? +h[1] : Math.round(c[1] / 2) } : null;
}
// Què gasta cada reacció a kakera: canvia amb les millores, així que surt del darrer $tu enganxat
function powerDraw() {
  let P = null; try { P = JSON.parse(localStorage.getItem('mudae-poder')); } catch (e) {}
  const d = document.querySelector('input[data-tu="kakera"]')?.closest('.task').querySelector('.desc');
  if (P && d) d.textContent = T('Cada reacció gasta {c} % de poder ({h} % amb personatges de 10+ claus). Al $tu de les {t} tenies {p} %.',
    { c: P.c, h: P.h ?? Math.round(P.c / 2), t: hm(new Date(P.t)), p: P.p });
}
// fins a l'01/11/2026 les tasques es deien r0, r1… (la seva posició): les que tenies marcades passen al nom nou
const OLD = { r0: 'tu', r1: 'vote', r2: 'daily', r3: 'oh', r4: 'oc', r5: 'rolls', r6: 'kakera', r8: 'claim', r10: 'rt', r11: 'dk', r17: 'p' };
function load() {
  let s; try { s = JSON.parse(localStorage.getItem('mudae-fet') || '{}'); } catch (e) { return {}; }
  for (const k in s) if (/^r[0-9]/.test(k)) { if (OLD[k] && !(OLD[k] in s)) s[OLD[k]] = s[k]; delete s[k]; }
  return s;
}
function save(s) { try { localStorage.setItem('mudae-fet', JSON.stringify(s)); } catch (e) {} }
const backOf = (i, s) => { const t = s[i.dataset.id]; return typeof t === 'number' ? until(i.dataset.torna, t) : (t && t.b) || 0; };  // {b}: l'hora que deia el $tu
// Tasques que avisen quan tornen soles. El $oh i el $oc no: tornen a mitjanit UTC (la 1 de la matinada).
const NOTI = ['rolls', 'claim', 'daily', 'vote', 'dk', 'rt', 'p'], was = {};
// La cua: el que pots fer, al seu grup d'«Ara» (per l'ordre de la llista); el que has fet s'amaga a «Fets», pel que torna abans
const TASKS = [...document.querySelectorAll('.task[data-home]')], later = document.getElementById('later');
const byBack = (a, b) => a.back === b.back ? 0 : a.back < b.back ? -1 : 1;  // Infinity (no sabem quan torna) al final
function place(s) {
  const f = document.activeElement, done = [];
  TASKS.forEach(t => {
    const i = t.querySelector('input');
    if (i.checked) done.push({ t, back: backOf(i, s) });
    else document.querySelector(`.grp[data-period="${t.dataset.home}"] .tl`).append(t);
  });
  done.sort(byBack).forEach(x => later.append(x.t));
  document.querySelectorAll('.now-col .grp').forEach(g => { g.hidden = !g.querySelector('.task'); });
  document.getElementById('nowNone').hidden = done.length < TASKS.length;
  document.getElementById('laterNone').hidden = done.length > 0;
  const fd = later.closest('details'), card = document.getElementById('doneCard'), all = done.length === TASKS.length;
  if (all !== (fd.parentElement === card)) {  // tot fet: els Fets, oberts, a l'esquerra; si no, plegats sota l'Estat
    if (all) { card.append(fd); delete fd.dataset.fold; fd.open = true; }  // sense data-fold: obrir-lo aquí no es recorda
    else { document.getElementById('laterNone').before(fd); fd.dataset.fold = 'fets'; fd.open = foldOpen('fets'); }
  }
  card.hidden = !all;
  fd.hidden = !done.length; document.getElementById('laterN').textContent = done.length;
  if (f && f !== document.activeElement && f.isConnected) f.focus({ preventScroll: true });  // en moure'l, no perdis on eres
}
// «Estat»: sí o no de cada cosa que va i ve, i fins quan o quan torna. La kakera, amb les reaccions que et donava el poder del darrer $tu.
const STATE = ['claim', 'rolls', 'kakera', 'p', 'rt', 'dk'];
function stateDraw(now) {
  let P = null; try { P = JSON.parse(localStorage.getItem('mudae-poder')); } catch (e) {}
  const nc = nextClaim(+now);
  document.getElementById('state').innerHTML = STATE.map(k => {
    const i = document.querySelector(`input[data-id="${k}"]`); if (!i) return '';
    const t = i.closest('.task'), cmd = t.querySelector('.cmd, code');
    const more = i.checked ? t.querySelector('.when').textContent
      : k === 'kakera' && P ? T('{n} reaccions: tenies {p} % de poder al $tu de les {t}', { n: Math.floor(P.p / P.c), p: P.p, t: hm(new Date(P.t)) })
      : k === 'claim' && nc != null ? T('fins a les {h} ({in})', { h: hm(new Date(nc)), in: fmt(Math.ceil((nc - now) / 60000)) }) : '';
    return `<div class="st"><span><b>${esc(t.querySelector('b').textContent)}</b> ${cmd ? `<code>${esc(cmd.textContent)}</code>` : ''}</span>`
      + `<span class="tag ${i.checked ? 'bad' : 'good'}">${esc(i.checked ? T('Encara no') : T('Ara pots'))}</span>` + (more ? `<span class="muted">${esc(more)}</span>` : '') + '</div>';
  }).join('');
}
function tick() {
  const now = new Date(), s = load();
  document.querySelectorAll('input[data-torna]').forEach(i => {
    const back = backOf(i, s);
    i.checked = back > +now;
    const when = i.closest('.task').querySelector('.when');
    if (when) when.textContent = !i.checked ? '' : isFinite(back) ? T('Torna a les {h} ({rest})', { h: hm(new Date(back)), rest: fmt(Math.ceil((back - now) / 60000)) })
      : T('No sé quan torna: enganxa el {c}', { c: i.dataset.torna === 'rt' ? '$bonus' : '$tu' });
  });
  place(s); stateDraw(now);
  // a la barra de pestanyes (es veu des de totes): quan tornen les tirades i el reclam, segons el que has enganxat
  const nr = nextRoll(+now), nc = nextClaim(+now), lc = lastClaim(+now), mins = x => Math.ceil((x - now) / 60000);
  // la primera hora després del reinici del reclam, si no has reclamat ja (el $tu ho diu: «no puedes reclamar hasta…»)
  const fresh = lc != null && now - lc < HOUR && !document.querySelector('input[data-tu="claim"]')?.checked;
  const at = x => ({ h: hm(new Date(x)), in: fmt(mins(x)) }), cs = document.querySelector('.grp[data-period="reclam"] h3 small');
  if (cs) cs.textContent = nc == null ? T('enganxa el $tu') : T('fins a les {h} ({in})', at(nc));  // si no reclames abans del reinici, el perds
  clock.innerHTML = (nr == null ? esc(T('Tirades: enganxa el $tu')) : T('Tirades a les <b>{h}</b> ({in})', at(nr))) + ' · '
    + (nc == null ? esc(RS.next ? T('reclam: enganxa el $tu o el $settings') : T('reclam: enganxa el $tu')) : T('reclam a les <b>{h}</b> ({in})', at(nc))) + (fresh ? ' <span class="tag good">' + esc(T('Pots reclamar')) + '</span>' : '');
  // tasques que acaben de tornar soles (no les has desmarcat tu, que n'esborra l'hora): avisa
  const back = [];
  NOTI.forEach(k => document.querySelectorAll(`input[data-tu="${k}"]`).forEach(i => {
    if (was[i.dataset.id] && !i.checked && s[i.dataset.id]) back.push(i);
    was[i.dataset.id] = i.checked;
  }));
  if (back.length && notiOn()) notify(back);
}
// Notificacions: només mentre el tauler és obert. Diuen que tornes a tenir tirades i com tens el reclam i la kakera.
const notiBtn = document.getElementById('notiBtn'), HAS_NOTI = 'Notification' in window;
const notiOn = () => { try { return HAS_NOTI && Notification.permission === 'granted' && localStorage.getItem('mudae-noti') === '1'; } catch (e) { return false; } };
function notiBody() {
  const s = load(), box = k => document.querySelector(`input[data-tu="${k}"]`), at = i => { const b = backOf(i, s); return isFinite(b) ? hm(new Date(b)) : '?'; };
  const c = box('claim'), k = box('kakera'), out = [];
  if (c) out.push(c.checked ? T('Reclam: a les {h}', { h: at(c) }) : T('Pots reclamar personatge.'));
  if (k) out.push(k.checked ? T('Kakera: a les {h}', { h: at(k) }) : T('Pots reaccionar a kakera.'));
  let P = null; try { P = JSON.parse(localStorage.getItem('mudae-poder')); } catch (e) {}
  if (P) out.push(T('Poder al $tu de les {h}: {p}% ({n} botons de kakera)', { h: hm(new Date(P.t)), p: P.p, n: Math.floor(P.p / P.c) }));
  return out.join('\n');
}
// Un so curt al tauler: Windows sovint no en fa. El navegador només deixa sonar si ja has clicat la pàgina.
let audio;
const audioOn = () => { try { audio = audio || new AudioContext(); audio.resume(); } catch (e) {} };
document.addEventListener('pointerdown', audioOn, { once: true });
function beep() {
  audioOn(); if (!audio) return;
  try {
    [0, 0.3].forEach(d => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d;
      o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.25);
    });
  } catch (e) {}
}
const TITLE = document.title;  // la pestanya avisa fins que hi tornes
document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = TITLE; });
// Les tirades, amb el reclam i la kakera; la resta de tasques que han tornat, per la seva ordre («$daily, $vote»)
function notify(back) {
  beep();
  const rolls = back.some(i => i.dataset.tu === 'rolls');
  const names = back.filter(i => i.dataset.tu !== 'rolls' && !(rolls && i.dataset.tu === 'claim'))  // el reclam ja surt al text de les tirades
    .map(i => { const t = i.closest('.task'); return (t.querySelector('.cmd') || t.querySelector('b')).textContent.replace(/^\d+\.\s*/, ''); }).join(', ');  // l'ordre ($daily); si no en té, el nom (Reclamar)
  const title = rolls ? T('Ja pots fer $m').replace('$m', currentRollCmd()) : T('Ja pots: {list}', { list: names });
  const body = rolls ? notiBody() + (names ? '\n' + T('També: {list}', { list: names }) : '') : '';
  if (document.hidden) document.title = '🔔 ' + title;
  // renotify: amb la mateixa etiqueta, si no, la segona surt sense avisar; requireInteraction: es queda fins que la tanques
  try { const n = new Notification(title, { body, tag: 'mudae-m', renotify: true, requireInteraction: true }); n.onclick = () => { window.focus(); if (window.pywebview?.api?.focus_app) window.pywebview.api.focus_app(); if (typeof go === 'function') go('avui'); scrollTo({ top: 0 }); n.close(); }; } catch (e) {}
}
function notiDraw() {
  const on = notiOn();
  notiBtn.setAttribute('aria-pressed', on); notiBtn.querySelector('.dot').className = 'dot' + (on ? ' ok' : '');
  notiBtn.lastChild.textContent = on ? T('Notificacions: sí') : T('Notificacions: no');
}
if (notiBtn && HAS_NOTI) {
  notiBtn.hidden = false; notiDraw();
  notiBtn.onclick = async () => {
    if (notiOn()) { try { localStorage.removeItem('mudae-noti'); } catch (e) {} return notiDraw(); }
    if (await Notification.requestPermission() !== 'granted') {
      toolMsg.innerHTML = '<span class="tag bad">' + esc(T('Notificacions bloquejades')) + '</span> ' + esc(T("Permet-les al navegador: el cadenat de la barra d'adreces."));
      return notiDraw();
    }
    try { localStorage.setItem('mudae-noti', '1'); } catch (e) {}
    notiDraw(); beep();
    try { const n = new Notification(T('Notificacions activades'), { body: T("T'avisaré quan tornis a tenir tirades, el reclam, el $daily, el $vote, el $dk, el $rt o el $p, mentre el tauler sigui obert.") }); n.onclick = () => { window.focus(); if (window.pywebview?.api?.focus_app) window.pywebview.api.focus_app(); n.close(); }; } catch (e) {}
  };
}
document.addEventListener('change', ev => {
  const i = ev.target; if (!i.dataset || !i.dataset.torna) return;
  const s = load();
  if (i.checked) s[i.dataset.id] = Date.now(); else delete s[i.dataset.id];
  save(s); tick();
});
// a «Cada hora», el minut de les tirades; a «Estat», les hores dels reclams del teu servidor (o què falta)
function resetDraw() {
  const s = document.querySelector('.grp[data-period="hora"] h3 small'), info = document.getElementById('laterInfo'), nc = nextClaim(Date.now());
  if (s) s.textContent = RS.m == null ? T('enganxa el $tu') : T('minut {m}', { m: pad(RS.m) });
  if (info) info.textContent = nc == null ? '' : !RS.iv ? T('Pròxim reclam a les {h}', { h: hm(new Date(nc)) })
    : T('Reclams a les {list}', { list: Array.from({ length: Math.min(24, Math.floor(1440 / RS.iv)) }, (_, k) => new Date(nc + k * RS.iv * MIN)).sort((a, b) => a.getHours() * 60 + a.getMinutes() - b.getHours() * 60 - b.getMinutes()).map(hm).join(', ') });
}
const ROLL_CMDS = ['$m', '$h', '$w'];
function currentRollCmd() {
  try { const v = localStorage.getItem('mudae-rollCmd'); return ROLL_CMDS.includes(v) ? v : '$m'; } catch (e) { return '$m'; }
}
function applyRollCmd(cmd) {
  const c = ROLL_CMDS.includes(cmd) ? cmd : currentRollCmd();
  const btn = document.querySelector('input[data-tu="rolls"]')?.closest('.task')?.querySelector('.cmd');
  if (btn) { btn.textContent = c; btn.dataset.copy = c; }
  if (typeof stateDraw === 'function') stateDraw(new Date());
}
window.currentRollCmd = currentRollCmd;
window.applyRollCmd = applyRollCmd;
applyRollCmd(); powerDraw(); resetDraw(); tick(); setInterval(tick, 30000);

// mentre la pestanya és oberta, diu al servidor que continua aquí; si es tanca, el servidor plega sol.
// El servidor també diu quan es va refer el tauler: si ha canviat (has desat des d'una altra pestanya), aquesta és vella i ho avisa.
let built = null;
function ping() {
  fetch('/ping', { cache: 'no-store' }).then(r => r.json()).then(j => {
    if (!j.d) return;  // un servidor d'abans d'aquest avís
    if (built === null) built = j.d;
    else if (j.d !== built && !document.getElementById('stale')) document.body.insertAdjacentHTML('beforeend',
      '<div class="stale" id="stale" role="status">' + esc(T("Hi ha dades noves (desades des d'una altra pestanya)."))
      + ' <button type="button" class="primary" onclick="(window.syncStateNow?window.syncStateNow():Promise.resolve()).finally(()=>location.reload())">' + esc(T('Recarregar')) + '</button></div>');
  }).catch(() => {});
}
if (location.protocol.startsWith('http')) { ping(); setInterval(ping, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); }); }
