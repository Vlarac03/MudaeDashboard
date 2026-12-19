
// Pestanya «Millores»: llegeix el que enganxes de Mudae ($k, $kt, $opp) i recomana el següent pas. Es guarda al navegador.
const BADGES = __BADGES__, PLAN = __PLAN__, TOWER = __TOWER__, PORD = __PORD__, SORD = __SORD__, PDESC = __PDESC__, SDESC = __SDESC__;
// Esferes: les millores 1-5 d'un personatge tenen 6 nivells, les 6-10 un (wiki, «Perks / Level»); la botiga ($os), 10 nivells de +4.000
const PCOST = [200, 400, 600, 800, 1000, 2000];
const perkMax = n => n <= 5 ? 6 : 1, perkCost = (n, l) => n <= 5 ? PCOST[l] : 1000;
const shopMax = () => 10, shopCost = (n, l) => 4000 * (l + 1);
// Taula de preus de la wiki («Kakera Tower/Prices»): el pis N costa preu base × N fins al 912 (la torre 76 sencera); del 913 (torre 77) al 1.200 (torre 100, la darrera), x10
const X10_FROM = 76;  // torres acabades a partir de les quals el preu va x10
const STALE_DAYS = 7;  // dies abans de considerar una dada desactualitzada
// Després de la 10 (que té límit, no passa de 100 personatges): primer les que tornen esferes (9 i 5), després kakera i claus (4, 3, 2), la resta al final.
const POST10 = [9, 5, 4, 3, 2, 8, 1, 6, 7];
const KEYS_OFTEN = 10;  // llindar de claus per considerar que un personatge surt sovint
const num = t => Number(String(t).replace(/[^\d]/g, ''));
const fmtK = n => n.toLocaleString(document.documentElement.lang);
// Què diu el text enganxat: kakera o esferes que tens, nivells d'insígnies, cost del pròxim pis, nivells de les esferes
// Nivells del $opp o del $os: Mudae posa [MAX] en lloc de [LVL n] quan ja és al màxim
const LVL = /\[(?:LVL\s*(\d+)|MAX)\]/;
const levelsOf = (text, max) => [...text.matchAll(new RegExp(LVL, 'g'))].slice(0, 10).map((m, i) => m[1] != null ? +m[1] : max(i + 1));
const cleanCharName = (typeof window !== 'undefined' && window.cleanCharName) || (s => String(s || '').replace(/\s*\|.*$/, '').replace(/\s*·.*$/, '')
  .replace(/(?:<a?:\w+:\d+>|:[\w~]+:|[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F])/gu, '')
  .replace(/^\*+|\*+$/g, '').replace(/\s+/g, ' ').trim());
const normName = (typeof window !== 'undefined' && window.normName) || (s => cleanCharName(s).toLowerCase());
function readTuBalances(text) {
  const out = {};
  const re = /(?:Capital|Stock)\*{0,2}\s*:\s*\*{0,2}(<a?:\w+:\d+>|:[\w~]+:)?\s*(\d[\d.,]*)\*{0,2}(?:\s*(<a?:\w+:\d+>|:[\w~]+:|\b(?:sp|spheres?|ka|kakera)\b))?/gi;
  for (const m of text.matchAll(re)) {
    const val = num(m[2]), unit = ((m[1] || '') + ' ' + (m[3] || '')).toLowerCase();
    if (/sp|sphere/.test(unit)) out.sp = val;
    else if (/ka|kakera/.test(unit)) out.k = val;
    else {
      const ctx = text.slice(Math.max(0, m.index - 140), m.index);
      if (/\$oh|\$oc|sphere/i.test(ctx)) out.sp = val;
      else if (out.k == null) out.k = val;
      else out.sp = val;
    }
  }
  return out;
}
function readMudae(text, tv) {
  const out = {}, have = text.match(/(?:Tienes|You have|Tens|Vous avez|Hai|Du hast|Você tem)\s+(\d[\d.,]*)/i);
  // $bonus: «· Rolls por hora: +8 (6 $k + 1 $kl + 1 $kt)», una línia per bonus, en dues pàgines (la 2 no porta ni el $limroul ni el $kl).
  // El $os també parla de megaesferes, però porta [LVL n]. Les etiquetes angleses són suposades.
  // També sense cap d'aquestes línies: si almenys 3 diuen d'on surten («(6 $k + 1 $kl + 1 $kt)», «($kt)»), és el $bonus
  const srcs = (text.match(/\([^)\n]*\$(?:kl?|kt|bk|bw|sw|op|shop)\b[^)\n]*\)/g) || []).length;
  if ((srcs >= 3 || /bonos del jugador|player bonus|\$limroul|\$oh\b[^:\n]*(?:bono|bonus)[^:\n]*:|megaspheres?\s*:|spheres adicionales|additional spheres/i.test(text)) && !LVL.test(text) && !/\$build|\$towervalue|:tow\d+:/i.test(text)) {  // el $kt també parla del $limroul (pis 3)
    const rows = text.split(/\r?\n/).map(l => l.match(/^\s*(?:\d+\.\s*)?[·•*-]?\s*([^:]+?)\s*:\s*(.+?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]);
    if (rows.length) out.bonus = rows;  // cap línia entesa: com si no l'haguessis enganxat («Pendent!» el continua demanant)
  } else if (/\$shoprefund/i.test(text) && LVL.test(text)) {  // $os: la botiga d'esferes
    out.shop = levelsOf(text, shopMax);
    if (have) out.sp = num(have[1]);
  } else if (LVL.test(text)) {
    const rows = text.split(/\r?\n/).map(l => l.trim());
    const first = rows.findIndex(l => LVL.test(l));
    let idx = first - 1;
    while (idx >= 0 && (!rows[idx] || /^(?:imagen?|character image)$/i.test(rows[idx]))) idx--;
    out.opp = { name: idx >= 0 ? cleanCharName(rows[idx]) : '', levels: levelsOf(text, perkMax) };
    if (have) out.sp = num(have[1]);
  } else if (/\$build|\$towervalue|:tow\d+:/i.test(text)) {
    const cost = text.match(/(?:cuesta|costs?|coûte|costa|kostet)[:\s]+(\d[\d.,]*)/i);
    if (cost) out.ktCost = num(cost[1]);
    // el $kt ho diu tot: «(+5.000 por piso, $towervalue)», «(+1 torre)» i una marca (✅) davant de cada pis fet de la torre on ets
    const step = text.match(/\+\s*(\d[\d.,]*)[^)\n]*\$towervalue/i), tw = text.match(/\(\s*\+\s*(\d+)\s*(?:torres?|towers?|tours?|torri|türme?)\b/i);
    const done = [...new Set([...text.matchAll(/^[ \t]*[^\s\[][^\[\n]*\[(\d{1,2})\]/gm)].map(m => +m[1]).filter(n => n >= 1 && n <= 12))];
    if (step) out.tv = num(step[1]);
    const fd = {};  // el text exacte de cada pis: els efectes són els de la torre on ets (menors a les següents)
    for (const m of text.matchAll(/^[ \t]*[^\s\[]*[ \t]*\[(\d{1,2})\][ \t]*(\S.*?)\s*$/gm)) if (+m[1] >= 1 && +m[1] <= 12) fd[+m[1]] = m[2];
    // pel preu: el pis que toca és preu / preu base. De la torre 77 a la 100 (pisos 913-1.200) costa x10 (wiki): surt més de 1.200
    const base = out.tv || tv, raw = cost && base ? Math.round(out.ktCost / base) : 0;
    const byPrice = raw ? Math.max(0, (raw > 1200 ? Math.round(raw / 10) : raw) - 1) : null;
    if (done.length) {
      let t = tw ? +tw[1] : 0, f = done;
      if (f.length === 12) { t++; f = []; }  // els 12 marcats: aquella torre ja és acabada
      // el preu mana: si les marques o el «(+1 torre)» no hi quadren (una línia amb un emoji davant, un altre idioma…), la torre surt del preu,
      // i les marques només es queden si en són tantes com pisos té aquella torre
      if (byPrice != null && t * 12 + f.length !== byPrice) { t = Math.floor(byPrice / 12); f = f.length === byPrice % 12 ? f : null; }
      if (f) { out.t = t; out.f = f; out.nf = t * 12 + f.length; } else out.nf = byPrice;
    } else if (byPrice != null) out.nf = byPrice;  // sense marques: només pel preu
    if (Object.keys(fd).length >= 12 && out.nf != null && done.length < 12) { out.fd = fd; out.fdT = Math.floor(out.nf / 12) + 1; }  // fdT: número de la torre (1 és la primera)
    if (have) out.k = num(have[1]);
  } else if (/\$bronze/i.test(text) && !/rewards/i.test(text)) {
    out.b = {};
    // «Sapphire II · 15.000»: el nivell que tens i el preu del següent. Cada servidor pot tenir els seus preus ($badgevalue).
    const seen = {};
    for (const [name] of BADGES) {
      const m = text.match(new RegExp('\\b' + name + '\\s+(IV|III|II|I)\\b'));
      out.b[name] = m ? ['I', 'II', 'III', 'IV'].indexOf(m[1]) + 1 : 0;
      const p = text.match(new RegExp('\\b' + name + '(?:\\s+(?:IV|III|II|I))?\\s*·\\s*(\\d[\\d.,]*)'));
      if (p) seen[name] = num(p[1]) / (out.b[name] + 1);
    }
    out.bp = {};  // preu per nivell sense el −25 % del Ruby IV (el $k ja el porta descomptat)
    for (const n in seen) out.bp[n] = Math.round(seen[n] / (out.b.Ruby >= 4 ? 0.75 : 1));
    if (have) out.k = num(have[1]);
  } else if (/^\s*(?:\d+\.\s+)?(.+?)\s+(?:·\s*)?\*{0,2}(\d[\d.,]*)\*{0,2}\s*(?:<a?:sp:\d+>|:sp:|sp)\s*-\s*([0-9,\s]+)\s*$/im.test(text)) {  // $mmz10+s: «Eevee 1.000 sp - 10»
    const opps = {};
    for (const l of text.split(/\r?\n/)) {
      const m = l.match(/^\s*(?:\d+\.\s+)?(.+?)\s+(?:·\s*)?\*{0,2}(\d[\d.,]*)\*{0,2}\s*(?:<a?:sp:\d+>|:sp:|sp)\s*-\s*([0-9,\s]+)\s*$/i);
      if (!m) continue;
      const lv = Array(10).fill(0);
      for (const p of m[3].split(',').map(x => +x.trim())) if (p >= 1 && p <= 10) lv[p - 1] = 1;
      const cname = cleanCharName(m[1]);
      if (cname && lv.some(v => v > 0)) opps[cname] = lv;
    }
    if (Object.keys(opps).length) out.opps = opps;
  } else if (/^\s*(?:\d+\.\s+)?(.+?)\s+\*{0,2}(\d[\d.,]*)\*{0,2}\s*(?:ka|:kakera:|<a?:kakera:\d+>)\s*$/im.test(text) && !/^\s*(?:Capital|Stock)\*{0,2}:/im.test(text)) {  // $mmk=s: «Nezuko Kamado 1.866 ka»
    const ka = {}, tot = text.match(/Total value:\s*\*{0,2}(\d[\d.,]*)\*{0,2}/i);
    for (const l of text.split(/\r?\n/)) {
      const m = l.match(/^\s*(?:\d+\.\s+)?(.+?)\s+\*{0,2}(\d[\d.,]*)\*{0,2}\s*(?:ka|:kakera:|<a?:kakera:\d+>)\s*$/i);
      const cname = m && cleanCharName(m[1]);
      if (cname && !/^Total value\b/i.test(cname)) ka[cname] = num(m[2]);
    }
    const ks = Object.keys(ka);
    if (ks.length && (tot || ks.length >= 2)) {
      out.ka = ka;
      out.kaTotal = tot ? num(tot[1]) : Object.values(ka).reduce((a, b) => a + b, 0);
    }
  } else if (/^.+?·.*\(\d+\)\s*$/m.test(text) && !/Capital:|Stock:/i.test(text)) {  // $mmy= / $mmy=s: «Lanie Parish · 🔑 (1)», els que tenen claus
    out.keys = text.split(/\r?\n/).map(l => l.match(/^\s*(?:\d+\.\s+)?(.+?)\s*·.*\((\d+)\)\s*$/)).filter(Boolean)
      .map(m => [cleanCharName(m[1]), +m[2]]).filter(([n]) => n).sort((a, b) => b[1] - a[1]);
  } else if (/(?:Capital|Stock)\*{0,2}:/i.test(text)) {  // $tu: «Capital: 4.532:kakera:» i, a la part de les esferes, «Capital: 1.725 :sp:»
    Object.assign(out, readTuBalances(text));
  }
  return out;
}
// La millora 10 dona menys com més personatges la tenen (wiki, «Ourospheres»): +20 els 100 primers, +8 fins a 200, +4 fins a 300 i +2 després
const p10Spheres = n => 20 * n - 12 * Math.max(0, n - 100) - 4 * Math.max(0, n - 200) - 2 * Math.max(0, n - 300);
// i al revés: quants personatges la tenen, segons les esferes del $oh que diu el $bonus
const p10Count = e => Math.round(e <= 2000 ? e / 20 : e <= 2800 ? 100 + (e - 2000) / 8 : e <= 3200 ? 200 + (e - 2800) / 4 : 300 + (e - 3200) / 2);
// Del $bonus, el que fa servir el tauler: poder màxim i el que gasta cada botó de kakera, esferes del $oh i hores del $rt
// Etiquetes del $bonus en castellà i anglès
function bonusFacts(B) {
  const get = (label, value) => { const r = (B || []).find(([l]) => label.test(l)), m = r && r[1].match(value); return m ? num(m[1]) : null; };
  return { pmax: get(/m[aá]x.*kakera|kakera.*m[aá]x/i, /(\d+)\s*%/), pcost: get(/(?:cost|coût).*kakera/i, /(\d+)\s*%/),
    oh: get(/\$oh\b/i, /\+\s*(\d[\d.,]*)/), rt: get(/\$rt\b/i, /(\d+)\s*h/), wl: get(/(?:espacio|slot).*(?:lista de deseos|wishlist)|wishlist.*slot/i, /\+\s*(\d+)/) };
}
// Efectes de cada pis a la torre `t` (1 és la primera), de la wiki de Mudae («Kakera Tower/Perks»); null: com a la llista (la torre 1).
// El que surt del $kt enganxat mana sobre això. Les torres de la 2 a la 100 canvien molts pisos (verificat amb mostres reals de torre 2).
const STARWISH = [50, 25, 20, 16, 13, 10, 8, 6, 5, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1];  // la wiki dona fins a la torre 20; després, +1 %
// Ordre recomanat de cada pis segons la torre (basat en la wiki):
// torres 1-4, el de sempre (-% de poder de reacció i poder màxim a dalt); 5-8, el 8 ja no abaixa el cost sinó que dona +250 de kakera vermella/arc de Sant Martí i el 12
// dona +165 de kakera del caos; a la 9 el 5 passa a +0,5 % i va al final; a la 11 el 11 deixa de donar tirades i dona +30-50 % de kakera de Bronze IV i Silver IV;
// a la 23 el 4 només dona +1 % de tercera clau i el 9 +50 de kakera.
function towerOrder(t) {
  return t <= 4 ? TOWER : t <= 8 ? [7, 8, 11, 12, 6, 1, 5, 4, 2, 9, 10, 3] : t <= 10 ? [7, 8, 11, 12, 6, 1, 4, 2, 9, 10, 3, 5]
    : t <= 22 ? [11, 7, 8, 1, 6, 4, 2, 9, 10, 5, 12, 3] : [11, 7, 8, 1, 6, 9, 2, 4, 10, 5, 12, 3];
}
function towerFx(n, t) {
  if (t === 1) return null;
  switch (n) {
    case 2: return t > STARWISH.length ? T('El teu $starwish surt un {p} % més (aprox.)', { p: 1 }) : T('El teu $starwish surt un {p} % més', { p: STARWISH[t - 1] });
    case 3: return T('Menys límit de $limroul: {a} $wa, {a} $ha, {g} $wg, {g} $hg', { a: 140, g: 70 });
    case 4: return t === 2 ? null : t <= 22 ? T('+{p} % de segona clau si el personatge és a la wishlist', { p: 5 }) : T('+1 % de tercera clau si el personatge és a la wishlist');
    case 5: return t <= 8 ? T('El $oh et destapa 1 botó') : T("+0,5 % de doblar les esferes d'un botó d'esferes del $oh");
    case 6: return t === 2 ? T('+30 esferes amb el $dk') : t === 3 ? T('+20 esferes amb la insígnia Bronze IV') : t === 4 ? T('+10 esferes amb el $rolls')
      : T('Reclamar, el $dk, el Bronze IV i el $rolls donen +{n} esferes més', { n: t <= 9 ? 2 : 1 });
    case 7: return T('Poder màxim base de kakera: +{p} %', { p: t <= 75 ? 5 : 1 });
    case 8: return t <= 4 ? T('Clicar kakera gasta un 2 % menys de poder') : T('La kakera vermella i la arc de Sant Martí donen +250 de kakera després dels altres bonus');
    case 9: return t <= 11 ? null : T('+{n} de kakera cada 3 h a les claus daurades ($bku)', { n: t <= 21 ? 100 : 50 });
    case 10: return t <= 10 ? null : T('-1 % de raresa a cada premi de la kakera del caos');
    case 11: return t <= 10 ? null : T('+{p} % de kakera de les insígnies Bronze IV i Silver IV', { p: t <= 30 ? 30 : t <= 50 ? 40 : 50 });
    case 12: return t === 2 ? T('Desbloqueja $colorll i $colorsl') : T('La kakera del caos dona +{n} de kakera abans dels altres bonus', { n: t <= 10 ? 165 : 3 });
  }
  return null;  // el 1: +2 llocs a la wishlist a totes
}
// Cada torre té 12 pisos, un de cada; la següent s'obre en acabar-la, amb els mateixos pisos però amb menys efecte (wiki de Mudae)
// built: els pisos que tens en total (els del $kt o els que has marcat); tw: les torres acabades; ok: si les marques hi quadren.
// El preu i el pis recomanat surten d'aquí: amb marques que no quadren, no recomana cap pis (podria ser un que ja tens).
function towerNext(M) {
  const f = M.f || [], built = M.nf != null ? M.nf : (M.t || 0) * 12 + f.length, tw = Math.floor(built / 12), ok = f.length === built % 12;
  return { tw, built, ok, cost: M.tv ? M.tv * (built + 1) * (tw >= X10_FROM ? 10 : 1) : null, rec: ok ? towerOrder(tw + 1).find(n => !f.includes(n)) : null };
}
// El $kt diu quants pisos tens en total: d'aquí surt la torre on ets. Si canvies de torre, els pisos marcats eren de l'anterior;
// si en tens més de marcats que pisos té la torre, no són bons
function towerFromKt(M, nf) { const t = Math.floor(nf / 12), f = M.f || []; return { t, f: t === (M.t || 0) && f.length <= nf % 12 ? f : [] }; }
// Esferes posades a un personatge: les millores 1-5 costen 200, 400, 600, 800, 1.000 i 2.000 per nivell; les 6-10, 1.000
const spent = lv => lv.reduce((s, l, i) => s + (i < 5 ? PCOST.slice(0, l).reduce((a, b) => a + b, 0) : l ? 1000 : 0), 0);
// $or <personatge> et torna el 90 % de tot el que hi has posat ($spheres). Si té esferes a les 1-9 (que només funcionen quan et surt),
// val la pena si, tornant-hi la 10 (si la tenia), et queden almenys 1.000 per a la 10 d'un altre personatge. null si no.
function refundPlan(lv) {
  const total = spent(lv), back = Math.floor(total * 0.9), free = back - (lv[9] >= 1 ? 1000 : 0);
  return lv.slice(0, 9).some(v => v > 0) && free >= 1000 ? { total, back, free } : null;
}
// A la botiga cada nivell costa més que l'anterior: el nivell més barat d'entre les que et serveixen (si costen igual, per ordre), fins a `count`
function cheapestBuys(levels, order, max, cost, count = 3) {
  const lv = Array.from({ length: 10 }, (_, i) => levels[i] || 0), out = [];
  while (out.length < count) {
    const open = order.filter(n => lv[n - 1] < max(n));
    if (!open.length) break;
    const n = open.reduce((a, b) => cost(b, lv[b - 1]) < cost(a, lv[a - 1]) ? b : a);
    out.push({ n, l: lv[n - 1] + 1, cost: cost(n, lv[n - 1]) });
    lv[n - 1]++;
  }
  return out;
}
// Les compres següents, per ordre de recomanació: la primera millora que no és al màxim, i així fins a `count`
function nextBuys(levels, order, max, cost, count = 3) {
  const lv = Array.from({ length: 10 }, (_, i) => levels[i] || 0), out = [];
  while (out.length < count) {
    const n = order.find(n => lv[n - 1] < max(n));
    if (!n) break;
    out.push({ n, l: lv[n - 1] + 1, cost: cost(n, lv[n - 1]) });
    lv[n - 1]++;
  }
  return out;
}
// El preu base de la torre ($towervalue) és del servidor: l'escrius tu o surt del $kt si has marcat els pisos que tens (preu = base × (pisos + 1))
function towerGuess(M) {
  const { tw, built } = towerNext(M), x = (built + 1) * (tw >= X10_FROM ? 10 : 1), v = M.ktCost && built ? Math.round(M.ktCost / x) : 0;
  return v >= 5000 && v <= 50000 && v * x === M.ktCost ? v : null;  // exacte: si no quadra, el $kt és d'abans de l'últim pis
}
// Llocs de la wishlist: 7 de base (wiki de Mudae) més els del $bonus; sense $bonus, no ho sabem
// Copiat de Discord, les línies poden començar amb el codi d'un emoji («:addroll: · Rolls por hora…», «<:sp:123>»): el traiem
const noEmoji = t => t.replace(/^([ \t]*)(?:<a?:\w+:\d+>|:[\w~]+:)(?![ \t]*\[\d)[ \t]*/gm, '$1');  // menys la marca d'un pis del $kt («:check: [2]»)
// Les pàgines del $bonus s'enganxen d'una en una: s'ajunten per l'etiqueta (si una es repeteix, mana la nova)
const mergeBonus = (old, add) => [...(old || []).filter(([l]) => !add.some(([a]) => a === l)), ...add];
const hasBonus = () => !!(M.bonus && M.bonus.length);  // un de buit (d'abans de l'01/11/2026) no compta
const wlSlots = () => { const v = bonusFacts(M.bonus).wl; return v == null ? null : 7 + v; };
function millLoad() {
  try {
    const m = Object.assign({ b: {}, f: [], tv: null }, JSON.parse(localStorage.getItem('mudae-millores') || '{}'));
    if (m.opp && m.opp.name && m.opps) {
      const k = normName(m.opp.name), hit = Object.entries(m.opps).find(([n]) => normName(n) === k);
      if (hit) m.opp.levels = m.opp.levels.map((v, i) => Math.max(v || 0, hit[1][i] || 0));
    }
    return m;
  } catch (e) { return { b: {}, f: [], tv: null }; }
}
let M = millLoad();
const millSave = () => { try { localStorage.setItem('mudae-millores', JSON.stringify(M)); if (typeof window !== 'undefined' && window.syncStateNow) window.syncStateNow(true); } catch (e) {} document.dispatchEvent(new Event('mudae-mill')); };
const $id = id => document.getElementById(id);
// «Fet»: ho has comprat a Mudae; el tauler apunta el nivell nou i descompta el que costa, sense tornar a enganxar el $k, $kt, $opp o $os.
// Es pot desfer (només l'última vegada: la còpia d'abans és a la memòria).
let undoState = null;
const doneBtn = (kind, a, b, cost) => ` <button type="button" class="tab" data-done="${kind}:${a}:${b}:${cost || 0}">${esc(T('Fet'))}</button>`;
function millDone(spec) {
  const [kind, a, b, cost] = spec.split(':'), n = +a, l = +b, c = +cost, snap = JSON.stringify(M);
  if (kind === 'badge') { M.b[a] = l; if (M.k != null) M.k = Math.max(0, M.k - c); }
  else if (kind === 'floor') {
    const { tw, built } = towerNext(M);
    M.t = tw; M.f = [...(M.f || []), n];
    if (M.f.length === 12) { M.t++; M.f = []; }
    M.nf = built + 1;
    if (M.k != null) M.k = Math.max(0, M.k - c);
  } else if (kind === 'perk' && M.opp) {
    M.opp.levels[n - 1] = l; M.opps = { ...M.opps, [M.opp.name]: M.opp.levels };
    if (M.sp != null) M.sp = Math.max(0, M.sp - c);
  } else if (kind === 'shop' && M.shop) { M.shop[n - 1] = l; if (M.sp != null) M.sp = Math.max(0, M.sp - c); }
  else return;
  M.at = { ...M.at, ...Object.fromEntries({ badge: ['$k'], floor: ['$kt'], perk: ['$opp'], shop: ['$os'] }[kind].map(x => [x, Date.now()])) };
  undoState = snap; millSave(); millDraw();
  millMsg.innerHTML = '<span class="tag good">' + esc(T('Apuntat')) + '</span> <button type="button" class="tab" data-undo="1">' + esc(T('Desfer')) + '</button>';
}
document.addEventListener('click', ev => {
  const d = ev.target.closest && ev.target.closest('[data-done]'), u = ev.target.closest && ev.target.closest('[data-undo]');
  const p = ev.target.closest && ev.target.closest('[data-p10]');
  if (p) {  // la millora 10 a un personatge recomanat (sense $opp enganxat): s'apunta sense tornar a enganxar el $mmz10+s
    undoState = JSON.stringify(M);
    const k = normName(p.dataset.p10), hit = Object.keys(M.opps || {}).find(n => normName(n) === k) || p.dataset.p10;
    const lv = [...((M.opps || {})[hit] || Array(10).fill(0))]; lv[9] = 1;
    M.opps = { ...M.opps, [hit]: lv }; if (M.sp != null) M.sp = Math.max(0, M.sp - 1000);
    if (M.opp && M.opp.name && normName(M.opp.name) === k) M.opp.levels[9] = 1;
    M.at = { ...M.at, '$opp': Date.now() }; millSave(); millDraw();
    millMsg.innerHTML = '<span class="tag good">' + esc(T('Apuntat')) + '</span> <button type="button" class="tab" data-undo="1">' + esc(T('Desfer')) + '</button>';
  }
  else if (d) millDone(d.dataset.done);
  else if (u && undoState) { M = Object.assign({ b: {}, f: [], tv: null }, JSON.parse(undoState)); undoState = null; millSave(); millDraw(); millMsg.textContent = ''; }
});
// A dalt d'Avui: targetes on ja pots pagar i avisos de dades velles (4 dies per harem/wishlist i 7 dies setmanal)
function staleAlerts() {
  const rows = [], noti = [];
  if (typeof META !== 'undefined' && typeof days === 'function') {
    const h = days(META.harem), w = days(META.wishlist);
    if (h !== null && h >= 4) {
      rows.push(`<li class="stale-alert"><span class="tag accent">${esc(T('Posar al dia'))}</span><span>${esc(T('Fa {n} dies que no actualitzes el harem', { n: h }))}</span><button class="cmd" data-copy="$mma+s">$mma+s</button></li>`);
      noti.push(T('Harem ({n} d)', { n: h }));
    }
    if (w !== null && w >= 4) {
      rows.push(`<li class="stale-alert"><span class="tag accent">${esc(T('Posar al dia'))}</span><span>${esc(T('Fa {n} dies que no actualitzes la wishlist', { n: w }))}</span><button class="cmd" data-copy="$wls">$wls</button></li>`);
      noti.push(T('Wishlist ({n} d)', { n: w }));
    }
    const ser = typeof oldestSeries === 'function' ? oldestSeries() : Object.entries(META.series || {}).sort((a, b) => a[1].localeCompare(b[1]))[0];
    const sd = ser ? days(ser[1]) : null;
    if (sd !== null && sd >= 7) {
      rows.push(`<li class="stale-alert"><span class="tag">${esc(T('Setmanal'))}</span><span>${esc(T('Fa {n} dies que no actualitzes les sèries ($imaa+os)', { n: sd }))}</span><button type="button" class="go" data-goto="eines" data-gen="totes">${esc(T('Posar al dia'))} →</button></li>`);
      noti.push('$imaa+os');
    }
    for (const [rawCmd, t] of Object.entries(M.at || {})) {
      const d = Math.floor((Date.now() - t) / 864e5);
      if (d < 7) continue;
      const cmd = rawCmd === '$opp' ? '$mmz10+s' : rawCmd;
      rows.push(`<li class="stale-alert"><span class="tag">${esc(T('Setmanal'))}</span><span>${esc(T('Fa {n} dies que no actualitzes {cmd}', { n: d, cmd }))}</span><button class="cmd" data-copy="${esc(cmd)}">${esc(cmd)}</button></li>`);
      noti.push(cmd);
    }
  }
  if (rows.length && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const today = new Date().toLocaleDateString('sv');
      if (localStorage.getItem('mudae-noti') === '1' && localStorage.getItem('mudae-stale-noti') !== today) {
        const n = new Notification(T('Toca posar al dia'), { body: noti.join(' · '), tag: 'mudae-stale' });
        n.onclick = () => { window.focus(); if (window.pywebview?.api?.focus_app) window.pywebview.api.focus_app(); if (typeof go === 'function') go('avui'); scrollTo({ top: 0 }); n.close(); };
        localStorage.setItem('mudae-stale-noti', today);
      }
    } catch (e) {}
  }
  return rows;
}
function millAlert(ready) {
  const ul = $id('alertsList');
  ul.querySelectorAll('.mill-ready, .stale-alert').forEach(x => x.remove());
  ul.insertAdjacentHTML('afterbegin', ready.map(([id, card, what, cost, cmd]) => `<li class="mill-ready"><span class="tag good">${esc(card)}</span>`
    + `<span>${esc(T('Ja pots pagar: {what} ({cost})', { what, cost: fmtK(cost) }))}</span>`
    + (cmd ? `<button class="cmd" data-copy="${esc(cmd)}">${esc(cmd)}</button>` : '')
    + `<button type="button" class="go" data-goto="mill" data-at="${id}">${esc(T('Millores'))} →</button></li>`).join(''));
  const stale = staleAlerts();
  if (stale.length) ul.insertAdjacentHTML('beforeend', stale.join(''));
  $id('alertsN').textContent = ul.children.length; $id('alertsBox').hidden = !ul.children.length;
}
function millDraw() {
  const k = M.k ?? null, hk = $id('haremKa');
  if (hk) hk.textContent = M.kaTotal ? ' · ' + fmtK(M.kaTotal) + ' ka' : '';
  $id('millSum').textContent = [k !== null ? T('Kakera: {n}', { n: fmtK(k) }) : '', M.sp != null ? T('Esferes: {n}', { n: fmtK(M.sp) }) : '',
    M.kaTotal ? T('Valor harem: {n} ka', { n: fmtK(M.kaTotal) }) : ''].filter(Boolean).join(' · ') || T('Encara no has enganxat res');
  // el que encara no ha enganxat: cada servidor té els seus preus i cada jugador els seus nivells
  const miss = [!M.bp && '$k', (M.nf == null || !M.tv) && !M.ktCost && '$kt', !M.opp && !M.opps && '$mmz10+s', !M.shop && '$os', !M.keys && '$mmy=s', !M.ka && '$mmk=s', !hasBonus() && '$bonus'].filter(Boolean);
  // fa més de STALE_DAYS dies que no enganxes: el que depèn de la kakera, els nivells i els preus canvia. Les targetes d'aquest ordre s'atenuen.
  const old = Object.entries(M.at || {}).filter(([, t]) => Date.now() - t > STALE_DAYS * 864e5).map(([c, t]) => `${c} (${T('{n} d', { n: Math.floor((Date.now() - t) / 864e5) })})`);
  const stale = c => (M.at || {})[c] && Date.now() - M.at[c] > STALE_DAYS * 864e5;
  for (const [box, cmd] of [['towerBox', '$kt'], ['badgeBox', '$k'], ['perkBox', '$opp'], ['shopBox', '$os']]) $id(box).style.opacity = stale(cmd) ? '.6' : '';
  $id('millMiss').textContent = [miss.length ? T('Per començar, enganxa: {list}', { list: miss.join(' · ') }) : '',
    old.length ? T('Dades velles (més de {d} dies), torna-les a enganxar: {list}', { d: STALE_DAYS, list: old.join(' · ') }) : ''].filter(Boolean).join(' · ');
  // $bonus: el que en treus i, plegada, la llista sencera (el valor en negreta i d'on surt, a part)
  const BF = bonusFacts(M.bonus), li = s => '<li>' + esc(s) + '</li>', bl = [];
  if (BF.pmax && BF.pcost) bl.push(li(T('Amb el poder ple ({p} %) pots reaccionar a {n} botons de kakera: cadascun en gasta {c} %.', { p: BF.pmax, n: Math.floor(BF.pmax / BF.pcost), c: BF.pcost })));
  if (BF.oh != null) {
    const n = p10Count(BF.oh), seen = Object.values(M.opps || {}).filter(lv => lv[9] >= 1).length;
    bl.push(li(T('El primer $oh del dia et dona +{e} esferes: tens {n} personatges amb la millora 10 (+20 cadascun els 100 primers; després, menys).', { e: BF.oh, n })
      + (seen < n ? ' ' + T("Al tauler n'hi ha {m}: enganxa el $opp dels que falten.", { m: seen }) : '')));
  }
  if (BF.rt != null) bl.push(li(T('El $rt et torna cada {n} h: el tauler ja ho fa servir a «Què toca ara».', { n: BF.rt })));
  if (BF.wl != null) bl.push(li(T('Tens {n} llocs a la wishlist (7 de base i {b} de bonus).', { n: 7 + BF.wl, b: BF.wl })));
  window.RT_H = BF.rt; if (window.tick) tick();  // el $rt de «Què toca ara» torna quan diu el $bonus
  $id('bonusNext').innerHTML = !hasBonus() ? li(T('Enganxa el $bonus per veure-hi el resum.'))
    : bl.join('') || li(T("Del $bonus que has enganxat no n'he pogut treure res: torna'l a enganxar sencer (les dues pàgines)."));
  $id('bonusFold').hidden = !hasBonus();
  $id('bonusAll').innerHTML = (M.bonus || []).map(([l, v]) => { const i = v.indexOf(' (');
    return `<tr><td>${esc(l)}</td><td><b>${esc(i > 0 ? v.slice(0, i) : v)}</b>${i > 0 ? ' <span class="muted" style="font-size:13px">' + esc(v.slice(i + 1)) + '</span>' : ''}</td></tr>`; }).join('');
  // insígnies: el nivell de cada una i els 3 passos següents del pla, amb el preu (−25 % amb el Ruby IV)
  document.querySelectorAll('select[data-badge]').forEach(s => { s.value = String(M.b[s.dataset.badge] || 0); });
  // els preus, només del $k: cada servidor té els seus ($badgevalue)
  const lvl = Object.fromEntries(BADGES.map(([n]) => [n, M.b[n] || 0])), price = n => (M.bp && M.bp[n]) || null;
  const next = [], ready = [];  // ready: el que ja pots pagar, per a l'avís d'Avui
  let sum = 0;
  for (const [n, l] of PLAN) {
    if (lvl[n] >= l || l !== lvl[n] + 1 || next.length >= 3) continue;
    const cost = price(n) && Math.round(price(n) * l * (lvl.Ruby >= 4 ? 0.75 : 1));
    if (cost) sum += cost;
    if (!next.length && cost && k !== null && k >= cost) ready.push(['badgeBox', T('Insígnies'), `${n} ${['I', 'II', 'III', 'IV'][l - 1]}`, cost, '$' + n.toLowerCase()]);
    lvl[n] = l;
    next.push(`<li><button class="cmd" data-copy="$${n.toLowerCase()}">$${n.toLowerCase()}</button> <b>${esc(n)} ${['I', 'II', 'III', 'IV'][l - 1]}</b>` + (cost ? ` · ${fmtK(cost)}` : '')
      + (next.length ? '' : doneBtn('badge', n, l, cost))
      + (cost && k !== null ? ` <span class="tag ${k >= sum ? 'good' : ''}">${esc(k >= sum ? T('La pots pagar') : T('Et falten {n}', { n: fmtK(sum - k) }))}</span>` : '') + '</li>');
  }
  if (next.length && !M.bp) next.push('<li class="muted">' + esc(T('Enganxa el $k per saber què costen al teu servidor.')) + '</li>');
  $id('badgeNext').innerHTML = next.join('') || '<li>' + esc(T('Ja les tens totes al màxim.')) + '</li>';
  // Totes al màxim: ja no hi ha res a fer. Insígnies baixa plegada (recorda si l'obres) i les esferes pugen al costat de la torre;
  // el consell de la kakera passa a la torre, que és on va ara. Si no, sempre oberta i sense recordar res (sense data-fold).
  const allMax = !next.length, bx = $id('badgeBox');
  $id('badgeMax').hidden = !allMax; $id('kakeraNext').hidden = !allMax;
  $id('kakeraNext').textContent = T("Ara, la kakera: primer acaba la torre {t} (cada pis és un bonus nou) i després els kakeraloots ($kl), que donen tirades, llocs de wishlist i menys espera del $rt i no s'acaben mai. Si n'obres molts, puja el $quantity: cada nivell, +1 % de doblar el que surt.", { t: towerNext(M).tw + 1 });
  if (allMax) {
    $id('millG2').append($id('perkBox')); $id('v-mill').append(bx);
    if (bx.dataset.fold !== 'badges-max') { bx.dataset.fold = 'badges-max'; bx.open = foldOpen('badges-max'); }
  } else { $id('millG2').prepend(bx); $id('shopBox').before($id('perkBox')); delete bx.dataset.fold; bx.open = true; }
  // torre: els pisos marcats són els de la torre on ets (M.t torres acabades), el que en diu el $kt i el pis recomanat
  document.querySelectorAll('input[data-floor]').forEach(i => { i.checked = M.f.includes(+i.dataset.floor); });
  $id('towerValue').value = M.tv ?? '';
  const { tw, built, ok, cost, rec } = towerNext(M), here = built - tw * 12;
  $id('towerNum').value = Math.min(100, tw + 1);
  // els efectes de la torre on ets: els del $kt que has enganxat o, si no, els de la wiki (la llista de baix és la de la torre 1)
  const tn = Math.min(100, tw + 1), steps = $id('towerBox').querySelector('ul.steps'), seen = (M.fdAll || {})[tn] || {}, fxOf = n => seen[n] || towerFx(n, tn);
  towerOrder(tn).forEach(n => steps.append(steps.querySelector(`input[data-floor="${n}"]`).closest('li')));  // els pisos, per ordre de recomanació
  document.querySelectorAll('input[data-floor]').forEach(inp => {
    const sp = inp.nextElementSibling, n = +inp.dataset.floor; sp.dataset.def ||= sp.textContent;
    sp.textContent = fxOf(n) ? `[${n}] ${fxOf(n)}` : sp.dataset.def;
  });
  let html = cost == null ? T('Torre {t} · pisos {n}/12 · per saber què costa el següent, marca els pisos que tens i enganxa el $kt (o escriu el preu base)', { t: tw + 1, n: here })
    : T('Torre {t} · pisos {n}/12 · el següent costa {c}', { t: tw + 1, n: here, c: fmtK(cost) });
  if (cost != null && k !== null) html += ' · ' + (k >= cost ? T('el pots pagar') : T('et falten {n}', { n: fmtK(cost - k) }));
  if (cost != null && k !== null && k >= cost && tw < 100) ready.push(['towerBox', T('Torre'), rec ? '$build ' + rec : T('el pis següent'), cost, rec ? '$build ' + rec : '']);
  html = esc(html);
  if (!ok) html += '<br><span class="tag bad">' + esc(T('Segons el $kt, a la torre {t} tens {n} pisos: marca quins són a la llista', { t: tw + 1, n: here })) + '</span>';
  if (rec) html += `<br>${esc(T('Recomanat:'))} <button class="cmd" data-copy="$build ${rec}">$build ${rec}</button>` + doneBtn('floor', rec, 0, cost)
    + (fxOf(rec) ? `<br><span class="muted" style="font-size:13px">${esc(fxOf(rec))}</span>` : '');
  if (tw >= 100) html = esc(T('Tens les 100 torres: és el màxim de Mudae. La kakera, als kakeraloots ($kl).'));  // wiki «Kakera Tower/Prices»
  $id('towerNext').innerHTML = html;
  // esferes: els nivells del personatge que has enganxat (o els que tenen la 10 del $mmz10+s)
  const has10 = Object.entries(M.opps || {}).filter(([, lv]) => lv[9] >= 1).map(([n]) => n);
  const n10 = Math.max(has10.length, BF.oh != null ? p10Count(BF.oh) : 0);  // el $bonus els compta tots, també els que no has enganxat
  const p10Tag = $id('perk10Tag');
  if (p10Tag) {
    p10Tag.hidden = n10 <= 0;
    if (n10 > 0) p10Tag.textContent = T('Millora 10: {n} (+{e} esferes/dia)', { n: n10, e: fmtK(p10Spheres(n10)) });
  }
  $id('perkWho').textContent = M.opp ? T('Nivells de {name}', { name: M.opp.name || '?' })
    : has10.length ? ''
    : T('Enganxa un $opp <personatge> per veure-hi els nivells');
  document.querySelectorAll('[data-perk]').forEach(el => {
    const v = M.opp ? M.opp.levels[+el.dataset.perk - 1] : undefined;
    el.textContent = v === undefined ? '' : 'LVL ' + v + (+el.dataset.perk <= 5 ? '/6' : '/1');
    el.className = 'tag' + (v === undefined ? '' : (+el.dataset.perk <= 5 ? v >= 6 : v >= 1) ? ' good' : '');
  });
  // les compres d'esferes recomanades, amb el que costen sumades i si les pots pagar
  const pay = (sum, have = M.sp) => have != null ? ` <span class="tag ${have >= sum ? 'good' : ''}">${esc(have >= sum ? T('La pots pagar') : T('Et falten {n}', { n: fmtK(sum - have) }))}</span>` : '';
  const buyList = (buys, cmd, desc, kind) => { let sum = 0; const said = new Set(); return buys.map((b, i) => { sum += b.cost;
    const d = said.has(b.n) ? '' : desc[b.n]; said.add(b.n);  // la descripció, només el primer cop que surt cada millora
    return `<li><button class="cmd" data-copy="${esc(cmd)}">${esc(cmd)}</button> <b>${esc(T('Millora {n}', { n: b.n }))} · LVL ${b.l}</b> · ${fmtK(b.cost)}` + pay(sum)
      + (i ? '' : doneBtn(kind, b.n, b.l, b.cost))
      + (d ? `<br><span class="muted" style="font-size:13px">${esc(d)}</span>` : '') + '</li>'; }).join(''); };
  // Què val més la pena (wiki de Mudae, «Ourospheres»): la 10 dona +20 esferes cada dia a cada personatge que la té, encara que no et surti,
  // fins a 100 personatges (després, 8), i es paga en 50 dies. Les 1-9 només funcionen quan et surt el personatge: només als que et surten sovint.
  const keyOfNorm = Object.fromEntries((M.keys || []).map(([n, v]) => [normName(n), v]));
  const kaNorm = Object.fromEntries(Object.entries(M.ka || {}).map(([n, v]) => [normName(n), v]));
  const oppsNorm = Object.fromEntries(Object.entries(M.opps || {}).map(([n, lv]) => [normName(n), lv]));
  const kOpp = M.opp ? keyOfNorm[normName(M.opp.name)] || 0 : 0, often = kOpp >= KEYS_OFTEN;
  // on posar la 10: personatges de les teves col·leccions (no els regalaràs), primer els que tenen més claus
  const mineColl = typeof COLL === 'undefined' ? [] : Object.values(COLL).flat().filter(c => c.st === 'Meu').map(c => c.n);
  // fins on la 10: a tots els personatges de les teves col·leccions, i com a molt a 100 (després en dona 8). Llavors, para i passa a la botiga.
  const mode = ($id('perkMode') && $id('perkMode').value) || 'auto';
  const force10 = mode === 'p10', forceKeys = mode === 'keys', forceShop = mode === 'shop';
  const ordWrap = $id('perkOrdWrap'); if (ordWrap) ordWrap.hidden = forceKeys || forceShop;
  const keepers = new Set(mineColl).size, goal10 = Math.min(100, keepers || 100);
  const done10 = force10 ? false : (forceKeys || forceShop) ? true : n10 >= goal10;
  // per on començar (desplegable): una sèrie teva o, per defecte, els que tenen més claus; amb empat, sèrie per sèrie i per nom
  const serOf = {};
  if (typeof COLL !== 'undefined') for (const [s, list] of Object.entries(COLL)) for (const c of list) if (c.st === 'Meu') serOf[c.n] ||= s;
  const has10Set = new Set(has10), has10Norm = new Set(has10.map(normName));
  const ordSel = $id('perkOrd'), serStats = [];
  if (typeof COLL !== 'undefined') for (const opt of ordSel.options) {
    if (!opt.value || !COLL[opt.value]) continue;
    const mine = COLL[opt.value].filter(c => c.st === 'Meu');
    const done = mine.filter(c => has10Norm.has(normName(c.n))).length;
    opt.textContent = `${opt.value} (${done}/${mine.length})`;
    serStats.push({ s: opt.value, done, total: mine.length });
  }
  const curStat = ordSel.value && serStats.find(x => x.s === ordSel.value);
  if (curStat && curStat.done >= curStat.total) {
    const nextSer = serStats.filter(x => x.done < x.total)
      .sort((a, b) => b.done - a.done || (a.total - a.done) - (b.total - b.done) || a.s.localeCompare(b.s))[0];
    if (nextSer) {
      ordSel.value = nextSer.s;
      try { localStorage.setItem('mudae-perkOrd', nextSer.s); if (typeof window !== 'undefined' && window.syncStateNow) window.syncStateNow(true); } catch (e) {}
    }
  }
  const pick = ordSel.value, inPick = new Set(pick && COLL[pick] ? COLL[pick].map(c => c.n) : []);
  const oppNorm = M.opp && M.opp.name ? normName(M.opp.name) : '';
  const allCands = Object.keys(serOf).filter(n => !has10Norm.has(normName(n)) && normName(n) !== oppNorm)
    .sort((a, b) => (keyOfNorm[normName(b)] || 0) - (keyOfNorm[normName(a)] || 0) || (kaNorm[normName(b)] || 0) - (kaNorm[normName(a)] || 0) || serOf[a].localeCompare(serOf[b]) || a.localeCompare(b));
  const cands = (pick ? allCands.filter(n => inPick.has(n)) : allCands).slice(0, 3);
  const fallbackCands = allCands.slice(0, 3);
  const about = n => { const kn = keyOfNorm[normName(n)] || 0, kav = kaNorm[normName(n)]; return [serOf[n], M.keys ? (kn === 1 ? T('1 clau') : T('{n} claus', { n: kn })) : '', kav ? fmtK(kav) + ' ka' : ''].filter(Boolean).join(' · '); };
  // la millora 10 a uns quants personatges, amb el que costen sumades i si les pots pagar amb `budget` esferes
  const put10 = (names, budget) => names.map((n, i) => `<li><button class="cmd" data-copy="${esc('$opp ' + n)}">${esc('$opp ' + n)}</button> <b>${esc(T('Millora {n}', { n: 10 }))}</b> · ${fmtK(1000)}`
    + (about(n) ? ` <span class="muted" style="font-size:13px">· ${esc(about(n))}</span>` : '')
    + pay(1000 * (i + 1), budget) + ` <button type="button" class="tab" data-p10="${esc(n)}">${esc(T('Fet'))}</button>` + (i ? '' : `<br><span class="muted" style="font-size:13px">${esc(PDESC[10])}</span>`) + '</li>').join('');
  // La botiga, quan ja tens la 10 a tots (abans, la 10 es paga més de pressa). I només el que et serveix: la 2 (megaesferes) va sola;
  // la 1-9 reforça aquella millora dels personatges, així que només si algun personatge teu la té; la 10, si en tens algun de millorat del tot.
  const opsLv = Object.values(M.opps || {});
  const useful = n => n === 2 || (n === 10 ? opsLv.some(lv => lv.every((v, i) => v >= perkMax(i + 1))) : opsLv.some(lv => lv[n - 1] > 0));
  const shopBuys = M.shop ? cheapestBuys(M.shop, SORD.filter(useful), shopMax, shopCost) : [];
  // Fase final: la 10 a tots i la botiga al màxim en el que et serveix. Queden les millores 1-9 als personatges, que fan útil més botiga.
  const stage3 = done10 && !!M.shop && !shopBuys.length;
  // La botiga només reforça el que ja has posat als personatges, i el primer nivell costa 4.000: abans, les 9, 5, 4, 3 i 2 als que et surten sovint (wiki «Perks / Level»)
  const perksDone = Object.entries(M.opps || {}).filter(([n]) => (keyOfNorm[normName(n)] || 0) >= KEYS_OFTEN).every(([, lv]) => [9, 5, 4, 3, 2].every(n => lv[n - 1] >= perkMax(n)));
  const shopOk = forceShop ? true : (force10 || forceKeys) ? false : (done10 && perksDone);
  const STAGE3 = T('Ja tens la 10 a tots i la botiga al màxim en el que et serveix. Ara, les millores 1-9 als personatges, primer als que et surten més: cada una que posis fa útil un nivell més de la botiga ($os).');
  let perkHtml;
  const R = M.opp && !often && !done10 ? refundPlan(M.opp.levels) : null;
  const hasOpps = Object.keys(M.opps || {}).length > 0;
  const keysPool = (M.keys || []).filter(([n]) => ![9, 5, 4, 3, 2].every(p => (oppsNorm[normName(n)] || [])[p - 1] >= perkMax(p)));
  const oftenKeys = keysPool.filter(([, k]) => k >= KEYS_OFTEN);
  const oftenTodo = (oftenKeys.length || !forceKeys ? oftenKeys : keysPool).map(([n]) => n).slice(0, 3);
  const oftenBtns = () => oftenTodo.map(n => `<li><button class="cmd" data-copy="${esc('$opp ' + n)}">${esc('$opp ' + n)}</button> <span class="muted" style="font-size:13px">${esc(about(n))}</span></li>`).join('');
  const suggest10 = () => {
    const list = cands.length ? cands : fallbackCands;
    if (!list.length) return li(T('Posa la millora 10 a un altre personatge teu que no regalaràs: $opp <personatge>.'));
    if (M.sp >= 1000) ready.push(['perkBox', T('Esferes'), `${list[0]} · ${T('Millora {n}', { n: 10 })}`, 1000, '$opp ' + list[0]]);
    return (pick && !cands.length ? li(T('Els teus personatges de {s} ja la tenen tots (dels que has enganxat amb el $opp): tria una altra sèrie.', { s: pick })) : '') + put10(list);
  };
  if (!M.opp) {
    if (!done10) {
      if (!hasOpps) {
        if (n10 === 0 && fallbackCands.length) perkHtml = suggest10();
        else if (n10 > 0) {
          perkHtml = `<li><button class="cmd" data-copy="$mmz10+s">$mmz10+s</button> ${esc(T('Enganxa el $mmz10+s per saber quins personatges ja tenen la millora 10 i a qui posar-la.'))}</li>`;
          if (M.sp >= 1000) ready.push(['perkBox', T('Esferes'), `${T('Millora {n}', { n: 10 })} ($mmz10+s)`, 1000, '$mmz10+s']);
        } else perkHtml = li(T('Enganxa un $opp <personatge> per veure-hi els nivells'));
      } else perkHtml = suggest10();
    } else {
      perkHtml = li(stage3 ? STAGE3
        : shopOk ? T('Para de gastar en personatges que no et surten sovint: ara, la botiga d\'esferes ($os).')
        : T('Aquest no et surt sovint: no hi gastis més. Posa les millores 9, 5, 4, 3 i 2 als que et surten més (mira el $mmy=s); la botiga, després.'));
      if (!perksDone && oftenTodo.length) {
        perkHtml += oftenBtns();
        if (M.sp >= 200) ready.push(['perkBox', T('Esferes'), `${oftenTodo[0]} · $opp`, 200, '$opp ' + oftenTodo[0]]);
      }
    }
  } else if (R) {  // té esferes a les 1-9 i no et surt sovint: millor tornar-les ($or) i posar-les a la 10
    const name = M.opp.name, budget = R.back + (M.sp || 0);
    perkHtml = `<li><button class="cmd" data-copy="${esc('$or ' + name)}">${esc('$or ' + name)}</button> <b>${esc(T('Reemborsa les esferes'))}</b> · `
      + esc(T("et torna {b} de les {t} que hi has posat (perds el 10 %), també les de la millora 10", { b: fmtK(R.back), t: fmtK(R.total) })) + '</li>'
      + put10([name, ...cands].slice(0, Math.max(1, Math.min(4, Math.floor(budget / 1000)))), budget);
    if (budget >= 1000) ready.push(['perkBox', T('Esferes'), '$or ' + name + ' · ' + T('Millora {n}', { n: 10 }), 1000, '$or ' + name]);
  } else {
    const buys = nextBuys(M.opp.levels, done10 && (often || stage3) ? POST10 : often || stage3 ? PORD : (force10 || n10 < 100) ? [10] : [], perkMax, perkCost);
    perkHtml = buyList(buys, ('$opp ' + M.opp.name).trim(), PDESC, 'perk');
    if (buys.length && M.sp >= buys[0].cost) ready.push(['perkBox', T('Esferes'), `${M.opp.name} · ${T('Millora {n}', { n: buys[0].n })} · LVL ${buys[0].l}`, buys[0].cost, ('$opp ' + M.opp.name).trim()]);
    if (!perkHtml && !often && !stage3) {  // aquest ja té la 10: la 10, a uns altres, o, si ja la tenen tots, la botiga
      if (done10) {
        perkHtml = li(shopOk ? T('Para de gastar en personatges que no et surten sovint: ara, la botiga d\'esferes ($os).')
          : T('Aquest no et surt sovint: no hi gastis més. Posa les millores 9, 5, 4, 3 i 2 als que et surten més (mira el $mmy=s); la botiga, després.'));
        if (!perksDone && oftenTodo.length) {
          perkHtml += oftenBtns();
          if (M.sp >= 200) ready.push(['perkBox', T('Esferes'), `${oftenTodo[0]} · $opp`, 200, '$opp ' + oftenTodo[0]]);
        }
      } else perkHtml = suggest10();
    }
    if (!perkHtml) {  // millorat del tot: a la fase final, els següents amb més claus que encara no ho són
      const nextMax = stage3 ? (M.keys || []).map(([n]) => n).filter(n => n !== M.opp.name && !(M.opps && M.opps[n] && M.opps[n].every((v, i) => v >= perkMax(i + 1)))).slice(0, 3) : [];
      perkHtml = li(T('Aquest personatge ja el tens millorat del tot.')) + nextMax.map(n => `<li><button class="cmd" data-copy="${esc('$opp ' + n)}">${esc('$opp ' + n)}</button> <span class="muted" style="font-size:13px">${esc(about(n))}</span></li>`).join('');
    }
  }
  if (M.opp || hasOpps || force10 || forceKeys || forceShop) {  // per què
    const nextGain = n10 < 200 ? 8 : n10 < 300 ? 4 : 2;
    perkHtml += '<li class="muted">' + esc(often
      ? T('Et surt sovint ({n} claus): les millores 1-5 hi valen la pena.', { n: kOpp })
      : stage3 ? STAGE3
      : done10 ? T('Ja tens la millora 10 a {n} personatges: tots els de les teves col·leccions, o 100. A partir d\'aquí, les millores 9, 5, 4, 3 i 2 als que et surten sovint i, després, la botiga ($os).', { n: n10 })
      : force10 && n10 >= 100 ? T('Ja en tens {n} amb la millora 10: a partir de 100 dona +{g} esferes al dia cadascun (de 101 a 200: +8; 201 a 300: +4; després: +2).', { n: n10, g: nextGain })
      : T('Primer, la millora 10 a tots els teus personatges que no regalaràs (en tens {n} de {t}): +20 esferes cada dia cadascun, encara que no et surtin. Les altres només funcionen quan et surt el personatge: posa-les als que tinguin 10 claus o més.', { n: n10, t: goal10 })) + '</li>';
  }
  const top5 = (M.keys || []).slice(0, 5);
  $id('perkKeys').innerHTML = !M.keys ? esc(T('Enganxa el $mmy=s per saber quins et surten més.'))
    : top5.map(([name, n]) => `<button class="cmd" data-copy="${esc('$opp ' + name)}">${esc(name)}</button> <span class="muted" style="font-size:13px">${esc((n === 1 ? T('1 clau') : T('{n} claus', { n })) + (kaNorm[normName(name)] ? ' · ' + fmtK(kaNorm[normName(name)]) + ' ka' : ''))}</span>`).join('<br>')
      + (top5.length && top5[0][1] < KEYS_OFTEN ? '<br><span class="muted" style="font-size:13px">' + esc(T('Encara cap no et surt prou: de moment, la millora 10.')) + '</span>' : '');
  $id('perkNext').innerHTML = perkHtml;
  // els personatges que has enganxat amb el $opp (Mudae no té cap llista dels millorats)
  const ops = Object.entries(M.opps || {}).filter(([, lv]) => lv.some(v => v > 0));
  const p10 = ops.filter(([, lv]) => lv[9] >= 1).length;
  $id('perkList').innerHTML = !ops.length ? esc(T('Encara no has enganxat cap personatge millorat.'))
    : esc(T('Amb la millora 10: {n} (+{e} esferes al primer $oh del dia)', { n: p10, e: p10Spheres(p10) })) + '<br>'
      + ops.map(([name, lv]) => `<button class="cmd" data-copy="${esc('$opp ' + name)}">${esc(name)}</button> <span class="muted" style="font-size:13px">${lv.map((v, i) => v ? (i + 1) + ':' + v : '').filter(Boolean).join(' ')}</span>`).join('<br>');
  document.querySelectorAll('[data-shop]').forEach(el => {
    const v = M.shop ? M.shop[+el.dataset.shop - 1] : undefined;
    el.textContent = v === undefined ? '' : 'LVL ' + v + '/10';
    el.className = 'tag' + (v >= 10 ? ' good' : '');
  });
  $id('shopNext').innerHTML = (shopOk ? li(T('Ara sí: la botiga. Et recomano només les que reforcen millores que ja tens als teus personatges.'))
      : done10 ? '<li class="muted">' + esc(T('Encara no: abans, les millores 9, 5, 4, 3 i 2 als personatges que et surten més. La botiga només reforça el que ja hi has posat, i cada nivell costa 4.000 o més.')) + '</li>'
      : '<li class="muted">' + esc(T('Encara no: abans, la millora 10 als teus personatges (en tens {n} de {t}). Cada 1.000 esferes et donen +20 cada dia, i gairebé tota la botiga només reforça les millores 1-9, que funcionen quan et surt el personatge.', { n: n10, t: goal10 })) + '</li>')
    + (!M.shop ? li(T('Enganxa el $os per veure-hi els nivells'))
    : (shopOk ? buyList(shopBuys, '$os', SDESC, 'shop') || li(T('Ja tens al màxim les que et serveixen. Les altres reforcen millores que cap personatge teu no té.')) : '') + (stage3 ? li(STAGE3) : ''));
  if (shopOk && shopBuys.length && M.sp >= shopBuys[0].cost) ready.push(['shopBox', T("Botiga d'esferes"), `${T('Millora {n}', { n: shopBuys[0].n })} · LVL ${shopBuys[0].l}`, shopBuys[0].cost, '$os']);
  else if (shopOk && !M.shop && M.sp >= 4000) ready.push(['shopBox', T("Botiga d'esferes"), '$os', 4000, '$os']);
  millAlert(ready);
  if (window.pendDraw) pendDraw();
}
const millMsg = $id('millMsg');  // «Apuntat» / «Desfer»; el que s'enganxa ho llegeix pasteAll (la casella de dalt de tot)
// Desa el que diu el text ($k, $kt, $opp, $os, $mmy= o $tu); false si no és res d'això. També el fa servir la casella d'Avui.
function millRead(text) {
  const got = readMudae(text, M.tv);
  millRead.ka = got.ka ? Object.keys(got.ka) : null;  // el $mmk=s porta tot el harem: paste.js el desa com a harem
  if (!Object.keys(got).length) return false;
  const mmzCount = got.opps ? Object.keys(got.opps).length : 0;
  if (got.nf != null && !got.f) Object.assign(got, towerFromKt(M, got.nf));  // si el $kt porta les marques, manen elles
  if (got.opps) {
    const merged = {}, byNorm = {};
    for (const [rawName, lv] of Object.entries(M.opps || {})) {
      const k = normName(rawName), cname = cleanCharName(rawName) || rawName;
      if (!k) continue;
      const tgt = byNorm[k] || cname;
      byNorm[k] = tgt;
      merged[tgt] = lv.map((v, i) => Math.max((merged[tgt] || [])[i] || 0, v));
    }
    for (const [name, lv] of Object.entries(got.opps)) {
      const k = normName(name), cname = cleanCharName(name) || name;
      if (!k) continue;
      const tgt = byNorm[k] || cname;
      byNorm[k] = tgt;
      merged[tgt] = lv.map((v, i) => Math.max((merged[tgt] || [])[i] || 0, v));
    }
    got.opps = merged;
    if (M.opp && M.opp.name) {
      const tgt = byNorm[normName(M.opp.name)];
      if (tgt && merged[tgt]) got.opp = { name: tgt, levels: M.opp.levels.map((v, i) => Math.max(v || 0, merged[tgt][i] || 0)) };
    }
  }
  if (got.opp && got.opp.name) {
    const base = Object.assign({}, got.opps || M.opps), k = normName(got.opp.name);
    const hit = Object.keys(base).find(n => normName(n) === k) || got.opp.name;
    got.opp = { name: hit, levels: got.opp.levels };
    got.opps = Object.assign(base, { [hit]: got.opp.levels });
  }
  if (got.bonus) got.bonus = mergeBonus(M.bonus, got.bonus);
  if (got.keys) {
    const byK = new Map();
    for (const [n, v] of [...(M.keys || []), ...got.keys]) {
      const k = normName(n), cn = cleanCharName(n) || n;
      if (!k) continue;
      byK.set(k, [byK.has(k) ? byK.get(k)[0] : cn, v]);
    }
    got.keys = [...byK.values()].sort((a, b) => b[1] - a[1]);  // el $mmy=s va per pàgines o per privat: s'ajunten
  }
  const now = Date.now(), at = { ...M.at };  // quan has enganxat cada cosa: si fa massa, el tauler t'ho diu
  for (const [key, here] of [['$kt', got.nf != null || got.ktCost], ['$k', got.b], ['$opp', got.opp || mmzCount], ['$os', got.shop], ['$mmy=s', got.keys], ['$mmk=s', got.ka], ['$bonus', got.bonus]]) if (here) at[key] = now;
  got.at = at;
  if (got.fd) { got.fdAll = { ...M.fdAll, [got.fdT]: got.fd }; delete got.fd; delete got.fdT; }  // els efectes d'aquesta torre, per no perdre'ls en passar a una altra
  Object.assign(M, got);
  if (got.ktCost && !M.tv && (M.tv = towerGuess(M))) M.nf = towerNext(M).built;
  millSave(); millDraw();
  return millSummary(got, mmzCount);
}
// El que s'ha entès d'un missatge, en una frase (surt sota la casella): així se sap on ha anat cada cosa
function millSummary(got, mmzCount = 0) {
  const bits = [];
  if (got.nf != null || got.ktCost) { const { tw, built, here = built % 12 } = towerNext(M);
    bits.push(T('$kt: torre {t}, {n} pisos{p}', { t: tw + 1, n: here, p: M.tv ? T(', preu base {v}', { v: fmtK(M.tv) }) : '' })); }
  if (got.b) bits.push(T('$k: {n} insígnies', { n: Object.values(got.b).filter(v => v > 0).length }));
  if (got.opp) bits.push(T('$opp: {name}', { name: got.opp.name || '?' }));
  if (mmzCount) bits.push(T('$mmz10+s: {n} personatges amb esferes', { n: mmzCount }));
  if (got.ka) bits.push(T('$mmk=s: {n} personatges ({tot} ka)', { n: Object.keys(got.ka).length, tot: fmtK(got.kaTotal) }));
  if (got.shop) bits.push('$os');
  if (got.keys) bits.push(T('$mmy=s: {n} personatges amb claus', { n: got.keys.length }));
  if (got.bonus) bits.push(T('$bonus: {n} línies', { n: got.bonus.length }));
  if (!got.b && !got.nf && !got.ktCost) { if (got.k != null) bits.push(T('Kakera: {n}', { n: fmtK(got.k) })); if (got.sp != null) bits.push(T('Esferes: {n}', { n: fmtK(got.sp) })); }
  return bits.join(' · ') || T('Llegit a Millores');
}
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset && el.dataset.badge) M.b[el.dataset.badge] = +el.value;
  else if (el.dataset && el.dataset.floor) {
    M.t = towerNext(M).tw;
    M.f = [...document.querySelectorAll('input[data-floor]:checked')].map(i => +i.dataset.floor);
    if (M.f.length === 12) { M.t++; M.f = []; }  // torre acabada: la següent comença buida
    M.nf = M.t * 12 + M.f.length;  // has marcat un pis: mana el que marques, no el $kt d'abans
    if (!M.tv) M.tv = towerGuess(M);
  }
  else if (el.id === 'towerNum') {  // la torre on ets, introduïda manualment (si no has enganxat el $kt i no ets a la primera)
    M.t = Math.min(100, Math.max(1, Math.round(num(el.value)) || 1)) - 1;
    if (M.t !== towerNext(M).tw) M.f = [];  // els pisos marcats eren d'una altra torre
    M.nf = M.t * 12 + M.f.length;
  }
  else if (el.id === 'towerValue') M.tv = num(el.value) ? Math.min(50000, Math.max(5000, num(el.value))) : null;
  else return;
  millSave(); millDraw();
});
{ // el desplegable de què vols fer amb les esferes i per on començar (es recorden)
  const mSel = $id('perkMode');
  if (mSel) {
    try { const v = localStorage.getItem('mudae-perkMode'); if (v && [...mSel.options].some(o => o.value === v)) mSel.value = v; } catch (e) {}
    mSel.onchange = () => { try { localStorage.setItem('mudae-perkMode', mSel.value); if (typeof window !== 'undefined' && window.syncStateNow) window.syncStateNow(true); } catch (e) {} millDraw(); };
  }
  const sel = $id('perkOrd');
  if (typeof COLL !== 'undefined') Object.keys(COLL).filter(s => COLL[s].some(c => c.st === 'Meu')).sort((a, b) => a.localeCompare(b))
    .forEach(s => sel.add(new Option(s, s)));
  try { const v = localStorage.getItem('mudae-perkOrd'); if (v && [...sel.options].some(o => o.value === v)) sel.value = v; } catch (e) {}
  sel.onchange = () => { try { localStorage.setItem('mudae-perkOrd', sel.value); if (typeof window !== 'undefined' && window.syncStateNow) window.syncStateNow(true); } catch (e) {} millDraw(); };
}
millDraw();
// el $tu enganxat a «Què toca ara» també posa al dia la kakera i les esferes d'aquí
window.millTu = text => {  // només la kakera i les esferes: la resta del que pugui semblar-hi, no
  const got = readTuBalances(text); if (got.k == null && got.sp == null) return;
  if (got.k != null) M.k = got.k; if (got.sp != null) M.sp = got.sp; millSave(); millDraw();
};
