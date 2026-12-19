// Proves de la pestanya «Millores»: llegir el $k, el $kt i el $opp. Executa: node tests/test_millores.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const sample = name => readFileSync(new URL(`./mostres/${name}.txt`, import.meta.url), 'utf8');  // missatges de Mudae tal com surten

const js = readFileSync(new URL('../web/mill.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');  // el JavaScript de la pestanya, tal com va al tauler
const fn = name => js.match(new RegExp(`function ${name}[\\s\\S]*?\\n}\\n`))[0];
const BADGES = ['Bronze', 'Silver', 'Gold', 'Sapphire', 'Ruby', 'Emerald', 'Diamond'].map(n => [n, 0]);
const num = js.match(/const num = [^\n]*/)[0];
const costs = js.match(/const PCOST[^\n]*\n[^\n]*\n[^\n]*/)[0], lvl = js.match(/const LVL[^\n]*\n[^\n]*/)[0];
const clean = js.match(/const cleanCharName =[\s\S]*?const normName = [^\n]*/)[0];
const readFull = new Function('BADGES', [num, costs, lvl, clean, fn('readTuBalances'), fn('readMudae')].join('\n') + 'return readMudae;')(BADGES);
// els efectes de cada pis (fd, fdT) es proven a part; la resta de proves comparen només el que ve darrere
const readMudae = (t, tv) => { const r = readFull(t, tv); delete r.fd; delete r.fdT; return r; };

const k = sample('k');
// el preu que surt és el del nivell següent: Sapphire II → el III costa 15.000 (5.000 per nivell, els de sèrie)
assert.deepEqual(readMudae(k, 5000), { b: { Bronze: 4, Silver: 4, Gold: 4, Sapphire: 2, Ruby: 1, Emerald: 0, Diamond: 0 }, bp: { Sapphire: 5000, Ruby: 7000 }, k: 28223 });
// un servidor amb altres preus ($badgevalue) i el Ruby IV, que ja ve descomptat al $k: el preu per nivell es desa sense descompte
assert.deepEqual(readMudae('Tienes 10!\n Ruby IV · ¡Máximo alcanzado!\n Emerald · 1.500\n Diamond II · 4.500\nDesbloquea un nivel con $bronze', 5000).bp,
  { Emerald: 2000, Diamond: 2000 });
// mostra de $k amb totes les insígnies al màxim (IV)
const kMax = `Tienes 6.221!\nConvierte tu kakera en insignias de poder:\n` + BADGES.map(([n]) => ` ${n} IV · ¡Máximo alcanzado!`).join('\n') + `\nDesbloquea un nivel con $bronze, $silver...`;
assert.deepEqual(readMudae(kMax, 5000), { b: Object.fromEntries(BADGES.map(([n]) => [n, 4])), bp: {}, k: 6221 });
// $mmy=: els personatges amb claus, de més a menys
assert.deepEqual(readMudae('Harem de jo\n\nLanie Parish ·  🔑 (1)\nHello Kitty ·   (12)\nRui (HOHD) ·   (3)', 5000),
  { keys: [['Hello Kitty', 12], ['Rui (HOHD)', 3], ['Lanie Parish', 1]] });
// $tu: les dues «Capital», la de la kakera i la de les esferes
assert.deepEqual(readMudae('Poder: 110%\nCapital: 4.532:kakera:\n\n0 $oh restantes para hoy\nCapital: 1.725 :sp:\n=> $tuarrange', 5000), { k: 4532, sp: 1725 });

const kt = sample('kt');
assert.deepEqual(readMudae(kt, 5000), { ktCost: 40000, nf: 7, k: 615 });
assert.deepEqual(readMudae(kt.replace('cuesta 40.000', 'costs 80,000'), 10000), { ktCost: 80000, nf: 7, k: 615 });
assert.deepEqual(readMudae(kt, null), { ktCost: 40000, k: 615 });  // sense el preu base de la torre, no sabem quants pisos tens
// mostra completa de $kt: «+1 torre», preu per pis i marques als pisos fets (17 = 12 + 5; 90.000 = 5.000 × 18)
const ktFull = sample('ktFull');
assert.deepEqual(readMudae(ktFull, 7000), { ktCost: 90000, tv: 5000, t: 1, f: [2, 7, 8, 10, 11], nf: 17, k: 29511 });  // el preu per pis del $kt mana
// el $kt sencer a la casella d'Avui no és un $tu (parla de «+1 roll por hora» i del $dk: abans marcava les tirades i el $dk)
const paste = readFileSync(new URL('../web/paste.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const notTu = new Function('text', paste.match(/const bonusLike = [^\n]*/)[0] + '\nreturn bonusLike;');
assert.equal(notTu(ktFull), true);
assert.equal(notTu('Tienes 0 rolls.\nPuedes reclamar ahora.'), false);
// mostra de $kt amb 10 pisos i codis d'emoji enganxats al text («es:tow10:», «Tienes 22.551:kakera:»)
const kt10 = sample('kt10pisos');
assert.deepEqual(readMudae(kt10, null), { ktCost: 55000, tv: 5000, t: 0, f: [1, 2, 4, 5, 6, 7, 8, 9, 10, 11], nf: 10, k: 22551 });
assert.equal(notTu(kt10), true);  // tampoc no és un $tu: parla de «+1 roll por hora»
// mostra de $kt (torre 2, 8 pisos): 105.000 = 5.000 × 21, i les 8 marques ho confirmen
const kt20 = sample('kt20pisos');
assert.deepEqual(readMudae(kt20, null), { ktCost: 105000, tv: 5000, t: 1, f: [1, 2, 4, 5, 6, 7, 8, 11], nf: 20, k: 11129 });
assert.equal(notTu(kt20), true);
// els efectes de cada pis són els de la torre on ets: el $kt del teu amic (torre 2) els porta tots, el teu (torre 1) també
const fd2 = readFull(kt20, null), fd1 = readFull(kt10, null);
assert.equal(fd2.fdT, 2); assert.equal(fd1.fdT, 1);
assert.equal(Object.keys(fd2.fd).length, 12);
assert.equal(fd2.fd[8], 'Botones de kakera cuestan -2% poder de kakera');   // torre 2: -2 %
assert.equal(fd1.fd[8], 'Botones de kakera cuestan -4% poder de kakera');   // torre 1: -4 %
assert.equal(fd2.fd[12], 'Comandos $colorll y $colorsl desbloqueados');
assert.equal(readFull('El siguiente nivel cuesta 40.000\nTienes 5\nArma un piso usando $build <n>', 5000).fd, undefined);  // sense la llista, no n'hi ha
// un $kt de la torre 3 (és el de la 2 amb el nombre de torres i el preu canviats, i un efecte inventat): els efectes surten com a de la torre 3
const kt3 = readFull(sample('kt3torre'), null);
assert.equal(kt3.t, 2); assert.equal(kt3.nf, 32); assert.equal(kt3.fdT, 3);
assert.match(kt3.fd[2], /\+10% \(inventat/);
// els pisos sense fer amb un emoji davant (copiat d'una altra manera): totes les línies semblen marcades, però el preu diu 17
const ktEmoji = ktFull.replace(/^\[(\d+)\]/gm, '⬛ [$1]');
assert.deepEqual(readMudae(ktEmoji, 5000), { ktCost: 90000, tv: 5000, nf: 17, k: 29511 });
// en un altre idioma, sense el «(+1 torre)» entès: la torre surt del preu i les marques quadren (5 = 17 - 12)
assert.deepEqual(readMudae(ktFull.replace('(+ 1 torre)', '(+ 1 Turmx)'), 5000), { ktCost: 90000, tv: 5000, t: 1, f: [2, 7, 8, 10, 11], nf: 17, k: 29511 });
// els 12 marcats: aquella torre ja és acabada
const kt12 = ktFull.replace(/^\[(\d+)\]/gm, '☑️ [$1]').replace('cuesta 90.000', 'cuesta 125.000');
assert.deepEqual(readMudae(kt12, 5000), { ktCost: 125000, tv: 5000, t: 2, f: [], nf: 24, k: 29511 });
assert.equal(readMudae('Next level cost: 40,000\nYou have 615\nBuild a floor with $build <number>', 5000).ktCost, 40000);  // amb dos punts
// mostra espanyola amb 11 pisos (:tow11:, ☑️ [1]..[11]) i sense la línia $build
const kt11 = `Gasta tu:kakera:para armar los 12 pisos de la torre:\nEl siguiente piso es más caro (+5.000 por piso, $towervalue)\nTu nivel actual es:tow11:\nEl siguiente nivel cuesta 60.000:kakera:\nTienes 55.171:kakera:\n`
  + Array.from({ length: 11 }, (_, i) => `☑️ [${i + 1}]  Beneficio ${i + 1}`).join('\n') + `\n[12]  Comandos $colormm y $colorpr desbloqueados`;
assert.deepEqual(readMudae(kt11, null), { ktCost: 60000, tv: 5000, t: 0, f: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], nf: 11, k: 55171 });
assert.equal(notTu(kt11), true);
assert.deepEqual(readMudae(kt11.replace(/.*\nEl siguiente piso.*\n/, ''), null), { ktCost: 60000, t: 0, f: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], nf: 11, k: 55171 });

const opp = sample('opp');
assert.deepEqual(readMudae(opp, 5000), { opp: { name: 'Harry Potter', levels: [2, 0, 0, 6, 0, 0, 0, 0, 0, 1] }, sp: 1780 });
// mostra real de $opp: al màxim posa [MAX], no [LVL 1]
const oppMax = sample('oppMax');
assert.deepEqual(readMudae(oppMax, 5000), { opp: { name: 'Harry Potter', levels: [0, 0, 6, 0, 0, 0, 0, 0, 0, 1] }, sp: 1725 });
// mostra de $opz: personatges amb esferes, un per pàgina, amb el mateix format que el $opp
const opz = sample('opz');
assert.deepEqual(readMudae(opz, 5000), { opp: { name: 'Harry Potter', levels: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }, sp: 145 });
// $mmz10+s: llista sencera per privat amb millora 10 («Eevee 1.000 sp - 10»)
assert.deepEqual(readMudae('Harem de vlarac\n\nTotal invested: 86.000 :sp:\n\nEevee 1.000 sp - 10\nBoggart (HP) 1.000 sp - 10\nHarry Potter 2.400 sp - 1, 4, 10', 5000), {
  opps: { Eevee: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 'Boggart (HP)': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 'Harry Potter': [1, 0, 0, 1, 0, 0, 0, 0, 0, 1] },
});
// $mmk=s: valor de kakera per personatge i total del harem
assert.deepEqual(readMudae('Harem de vlarac\n\nTotal value: 92.012:kakera:\n\nNezuko Kamado 1.866 ka\nFrieren 1.766 ka', 5000), {
  ka: { 'Nezuko Kamado': 1866, Frieren: 1766 }, kaTotal: 92012,
});
// $mmy=s: personatges amb claus i codis d'emoji per privat
assert.deepEqual(readMudae('Harem de vlarac\n\nHello Kitty · :silverkey:  (3)\nEevee · :bronzekey:  (2)', 5000), {
  keys: [['Hello Kitty', 3], ['Eevee', 2]],
});
// $os: la botiga d'esferes (10 bonus; alguns ocupen dues línies)
const os = sample('os');
assert.deepEqual(readMudae(os, 5000), { shop: [0, 3, 0, 0, 0, 0, 0, 0, 0, 10], sp: 1725 });
assert.equal(readMudae(os.replace('[LVL 3]', '[MAX]'), 5000).shop[1], 10);
// $or torna el 90 % del que s'hi ha invertit: millora 4 al LVL 4 i la 10 → 3.000, torna 2.700
const refundPlan = new Function([costs, js.match(/const spent = [^\n]*/)[0], fn('refundPlan')].join('\n') + 'return refundPlan;')();
const lv = o => Array.from({ length: 10 }, (_, i) => o[i + 1] || 0);
assert.deepEqual(refundPlan(lv({ 4: 4, 10: 1 })), { total: 3000, back: 2700, free: 1700 });  // hi tornes la 10 i en queden 1.700
assert.equal(refundPlan(lv({ 10: 1 })), null);             // només la 10: no hi ha res a tornar
assert.equal(refundPlan(lv({ 4: 1, 10: 1 })), null);       // 1.200 → 1.080, i amb la 10 de nou en queden 80: no val la pena
assert.deepEqual(refundPlan(lv({ 8: 1, 9: 1 })), { total: 2000, back: 1800, free: 1800 });
// la millora 10 per trams (wiki): 100 × 20, 100 × 8, 100 × 4 i després 2
const [p10Spheres, p10Count] = new Function([js.match(/const p10Spheres = .*/)[0], js.match(/const p10Count = .*/)[0], 'return [p10Spheres, p10Count];'].join(';'))();
assert.deepEqual([2, 100, 101, 200, 201, 300, 301, 600].map(p10Spheres), [40, 2000, 2008, 2800, 2804, 3200, 3202, 3800]);
for (let n = 0; n <= 600; n++) assert.equal(p10Count(p10Spheres(n)), n);
// les compres d'esferes recomanades: la primera de l'ordre que no és al màxim, nivell a nivell
const [nextBuys, perkMax, perkCost, shopMax, shopCost] = new Function(costs + '\n' + fn('nextBuys') + 'return [nextBuys, perkMax, perkCost, shopMax, shopCost];')();
const PORD = [10, 4, 5, 2, 3, 8, 9, 1, 6, 7];
assert.deepEqual(nextBuys([2, 0, 0, 6, 0, 0, 0, 0, 0, 1], PORD, perkMax, perkCost),  // l'Harry Potter de dalt: 10 i 4 fets, toca la 5
  [{ n: 5, l: 1, cost: 200 }, { n: 5, l: 2, cost: 400 }, { n: 5, l: 3, cost: 600 }]);
assert.deepEqual(nextBuys([0, 0, 0, 5, 0, 0, 0, 0, 0, 0], PORD, perkMax, perkCost, 2), [{ n: 10, l: 1, cost: 1000 }, { n: 4, l: 6, cost: 2000 }]);
assert.deepEqual(nextBuys([6, 6, 6, 6, 6, 1, 1, 1, 1, 1], PORD, perkMax, perkCost), []);  // millorat del tot
assert.deepEqual(nextBuys([0, 3], [2, 4], shopMax, shopCost, 2), [{ n: 2, l: 4, cost: 16000 }, { n: 2, l: 5, cost: 20000 }]);
// la botiga: el nivell més barat d'entre les que et serveixen; si costen igual, la primera de l'ordre
const cheapestBuys = new Function(costs + '\n' + fn('cheapestBuys') + 'return cheapestBuys;')();
assert.deepEqual(cheapestBuys([0, 0, 0, 0], [2, 4], shopMax, shopCost), [{ n: 2, l: 1, cost: 4000 }, { n: 4, l: 1, cost: 4000 }, { n: 2, l: 2, cost: 8000 }]);
assert.deepEqual(cheapestBuys([0, 3, 0, 0], [2, 4], shopMax, shopCost, 2), [{ n: 4, l: 1, cost: 4000 }, { n: 4, l: 2, cost: 8000 }]);

// mostra de $bonus en dues pàgines («1.» i «2.»): una línia per bonus i valors que fa servir el tauler
const bonus = sample('bonus');
const B = readMudae(bonus + '\n · Espacios de lista de deseos: +8 (6 $k + 0 $kl + 2 $kt)\n · Espacios de Starwish: +0 (0 $kl + 0 $sw)', 5000).bonus;
assert.equal(B.length, 10);
assert.deepEqual(B[0], ['Rolls por hora', '+8 (6 $k + 1 $kl + 1 $kt)']);
assert.deepEqual(B[6], ['Probabilidad de obtener una llave adicional en deseos', '+10% ($kt)']);
assert.deepEqual(readMudae(bonus.replaceAll('·', '•'), 5000).bonus.slice(0, 1), [['Rolls por hora', '+8 (6 $k + 1 $kl + 1 $kt)']]);  // amb • en lloc de ·
assert.equal(readMudae('Bonos del Jugador\n$limroul $kl', 5000).bonus, undefined);
// fragment de $bonus sense capçalera ni $limroul: 3 línies o més amb «($kt)», «(6 $k + …)»
assert.deepEqual(readMudae(' · Rolls por hora: +8 (6 $k + 0 $kl + 2 $kt)\n · Poder máximo de Kakera: 115% ($kt)\n · Tiempo de espera para $rt: 20h (-30h $k -0h $kl)', 5000).bonus.length, 3);  // cap línia entesa: no desa un $bonus buit
// les dues pàgines del $bonus per separat (la 2a sola també s'ha de reconèixer) i ajuntades
const [pg1, pg2] = bonus.split('\n2. ');
assert.equal(readMudae(pg1, 5000).bonus.length, 6);
assert.deepEqual(readMudae('2. ' + pg2, 5000).bonus.map(([l]) => l), ['Probabilidad de obtener una llave adicional en deseos', '$oh bono diario']);
const mergeBonus = new Function(js.match(/const mergeBonus = [^\n]*/)[0] + '\nreturn mergeBonus;')();
const both = mergeBonus(readMudae(pg1, 5000).bonus, readMudae('2. ' + pg2, 5000).bonus);
assert.equal(both.length, 8);
assert.equal(mergeBonus(both, [['$oh bono diario', '+80 spheres']]).find(([l]) => l === '$oh bono diario')[1], '+80 spheres');  // la nova mana
// $mmy= per pàgines: la 2a s'ajunta amb la 1a (abans l'esborrava) i el que torna a sortir mana
const k1 = readMudae('Hello Kitty ·  (12)\nLanie Parish ·  (1)\nPágina 1/2', 5000).keys, k2 = readMudae('Rui (HOHD) ·  (3)\nLanie Parish ·  (2)\nPágina 2/2', 5000).keys;
assert.deepEqual(mergeBonus(k1, k2).sort((a, b) => b[1] - a[1]), [['Hello Kitty', 12], ['Rui (HOHD)', 3], ['Lanie Parish', 2]]);
assert.equal(readMudae('[LVL 3] Una megasphere tiene un 1/50\n · Megaspheres: 0', 5000).bonus, undefined);  // el $os no és el $bonus
// $bonus tal com surt en copiar-lo de Discord: cada línia comença amb el codi de l'emoji
const clip = sample('clip');
const noEmoji = new Function(js.match(/const noEmoji = [^\n]*/)[0] + '\nreturn noEmoji;')();
assert.equal(readMudae(clip, 5000).bonus, undefined);  // sense treure els emojis, no se n'entén cap línia
assert.equal(readMudae(noEmoji(clip), 5000).bonus.length, 21);
assert.equal(noEmoji(' <:sp:123> · Capital: 1.725 :sp:'), ' · Capital: 1.725 :sp:');  // només el del principi de la línia
const bonusFacts = new Function(num + '\n' + fn('bonusFacts') + 'return bonusFacts;')();
assert.deepEqual(bonusFacts(B), { pmax: 110, pcost: 36, oh: 40, rt: 20, wl: 8 });  // 7 de base + 8 = 15 en total
assert.deepEqual(bonusFacts(readMudae(noEmoji(clip), 5000).bonus), { pmax: 110, pcost: 36, oh: 80, rt: 20, wl: 8 });
assert.deepEqual(bonusFacts(undefined), { pmax: null, pcost: null, oh: null, rt: null, wl: null });
assert.deepEqual(readMudae('Hola, això no és de Mudae', 5000), {});
assert.deepEqual(readMudae('Kakera rewards\nBonus Bronze I + Silver I + Gold I\n$bronze', 5000), {});  // el $kakerareward no són els teus nivells
// efectes de cada pis per torre, de la taula de la wiki («Kakera Tower/Perks»); T de prova: omple les {variables} del text
const fill = (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, v) => p[v]);
const towerFx = new Function('T', js.match(/const STARWISH = [^\n]*/)[0] + '\n' + fn('towerFx') + 'return towerFx;')(fill);
for (let n = 1; n <= 12; n++) assert.equal(towerFx(n, 1), null);  // la torre 1 és la llista tal qual
const fx = (n, t) => towerFx(n, t);
assert.equal(fx(2, 2), 'El teu $starwish surt un 25 % més'); assert.equal(fx(2, 3), 'El teu $starwish surt un 20 % més');
assert.equal(fx(2, 12), 'El teu $starwish surt un 3 % més'); assert.equal(fx(2, 20), 'El teu $starwish surt un 1 % més');
assert.equal(fx(2, 21), 'El teu $starwish surt un 1 % més (aprox.)');  // la wiki només arriba a la torre 20
assert.equal(fx(3, 2), 'Menys límit de $limroul: 140 $wa, 140 $ha, 70 $wg, 70 $hg');
assert.equal(fx(1, 5), null); assert.equal(fx(4, 2), null);   // +2 llocs i +10 % de segona clau: igual que a la 1
assert.match(fx(4, 3), /^\+5 % de segona clau/); assert.match(fx(4, 22), /^\+5 % de segona clau/); assert.match(fx(4, 23), /tercera clau/);
assert.equal(fx(5, 2), 'El $oh et destapa 1 botó'); assert.equal(fx(5, 8), 'El $oh et destapa 1 botó'); assert.match(fx(5, 9), /^\+0,5 % de doblar/);
assert.equal(fx(6, 2), '+30 esferes amb el $dk'); assert.match(fx(6, 3), /Bronze IV$/); assert.match(fx(6, 4), /\$rolls$/);
assert.match(fx(6, 5), /\+2 esferes més/); assert.match(fx(6, 9), /\+2 esferes més/); assert.match(fx(6, 10), /\+1 esferes més/);
assert.equal(fx(7, 2), 'Poder màxim base de kakera: +5 %'); assert.equal(fx(7, 75), 'Poder màxim base de kakera: +5 %'); assert.equal(fx(7, 76), 'Poder màxim base de kakera: +1 %');
assert.equal(fx(8, 2), 'Clicar kakera gasta un 2 % menys de poder'); assert.equal(fx(8, 4), 'Clicar kakera gasta un 2 % menys de poder'); assert.match(fx(8, 5), /^La kakera vermella/);
assert.equal(fx(9, 11), null); assert.match(fx(9, 12), /^\+100 de kakera/); assert.match(fx(9, 21), /^\+100 de kakera/); assert.match(fx(9, 22), /^\+50 de kakera/);
assert.equal(fx(10, 10), null); assert.match(fx(10, 11), /raresa/);
assert.equal(fx(11, 10), null); assert.match(fx(11, 11), /^\+30 %/); assert.match(fx(11, 30), /^\+30 %/); assert.match(fx(11, 31), /^\+40 %/); assert.match(fx(11, 51), /^\+50 %/);
assert.equal(fx(12, 2), 'Desbloqueja $colorll i $colorsl'); assert.match(fx(12, 3), /\+165 de kakera/); assert.match(fx(12, 10), /\+165 de kakera/); assert.match(fx(12, 11), /\+3 de kakera/);
// torre: 12 pisos per torre; el $kt diu el total i d'aquí surt la torre on ets
const TOWER = [11, 8, 7, 6, 5, 1, 4, 2, 9, 10, 3, 12];
const [towerNext, towerFromKt] = new Function('TOWER', js.match(/const X10_FROM = [^\n]*/)[0] + '\n' + fn('towerOrder') + fn('towerNext') + fn('towerFromKt').replace(/\n$/, '') + '\nreturn [towerNext, towerFromKt];')(TOWER);
assert.deepEqual(towerNext({ f: [11, 8], tv: 5000 }), { tw: 0, built: 2, ok: true, cost: 15000, rec: 7 });
assert.deepEqual(towerNext({ t: 1, f: [], tv: 5000 }), { tw: 1, built: 12, ok: true, cost: 65000, rec: 11 });  // torre 2: torna a començar per l'11
assert.deepEqual(towerFromKt({ f: [11, 8] }, 14), { t: 1, f: [] });  // 14 pisos: torre 2, els marcats eren de la 1
assert.deepEqual(towerFromKt({ t: 1, f: [11, 8] }, 14), { t: 1, f: [11, 8] });
assert.equal(towerNext({ f: [8], tv: null }).cost, null);  // sense preu base, no s'inventa el preu
// l'ordre recomanat canvia amb la torre: a la 5 el 7 abans que el 8, a la 9-10 el 5 va al final, a la 11 el 11 (kakera de Bronze/Silver IV) primer
assert.equal(towerNext({ nf: 48, f: [], tv: 5000 }).rec, 7);                       // torre 5, buida
assert.equal(towerNext({ nf: 49, f: [7], tv: 5000 }).rec, 8);
assert.equal(towerNext({ nf: 96, f: [], tv: 5000 }).rec, 7);                       // torre 9
assert.equal(towerNext({ nf: 120, f: [], tv: 5000 }).rec, 11);                     // torre 11
assert.equal(towerNext({ nf: 131, f: [11, 7, 8, 1, 6, 4, 2, 9, 10, 5, 12], tv: 5000 }).rec, 3);  // torre 11, l'últim
assert.equal(towerNext({ nf: 12, f: [], tv: 5000 }).rec, 11);                      // torre 2: l'ordre de sempre (el de TOWER)
// el $kt (sense marques) diu 18 pisos i en tens 5 de marcats: el preu és el del $kt, i no recomana cap pis (podria ser un que ja tens)
assert.deepEqual(towerNext({ t: 1, f: [2, 7, 8, 10, 11], nf: 18, tv: 5000 }), { tw: 1, built: 18, ok: false, cost: 95000, rec: null });
assert.deepEqual(towerFromKt({ t: 1, f: [2, 7, 8, 10, 11] }, 15), { t: 1, f: [] });  // més marques que pisos: no són bones
assert.deepEqual(towerFromKt({ t: 1, f: [2, 7] }, 17), { t: 1, f: [2, 7] });  // en falten: les deixa i en marques més
// el preu base surt del $kt si has marcat els pisos: 7 pisos i el següent costa 40.000 → 5.000
const towerGuess = new Function('TOWER', js.match(/const X10_FROM = [^\n]*/)[0] + '\n' + fn('towerOrder') + fn('towerNext') + fn('towerGuess') + 'return towerGuess;')(TOWER);
assert.equal(towerGuess({ f: [1, 2, 4, 7, 8, 10, 11], ktCost: 40000 }), 5000);
assert.equal(towerGuess({ f: [], ktCost: 40000 }), null);  // sense pisos marcats no ho sabem
assert.equal(towerGuess({ f: [8], ktCost: 300000 }), null);  // fora de 5.000-50.000: els pisos marcats no quadren
assert.equal(towerGuess({ f: [1, 2], ktCost: 40000 }), null);  // 40.000 / 3 no és exacte: el $kt és d'abans dels pisos marcats
// «Posar al dia» endevina què has enganxat
const upd = readFileSync(new URL('../web/upd.js', import.meta.url), 'utf8');
const detect = new Function('GENPEND', 'genCode', upd.slice(upd.indexOf('const pasteLines'), upd.indexOf('function syncUpd')) + 'return detect;')({}, () => '');
assert.deepEqual(detect("jo's Wishlist - 2/15\nSnape\n"), { kind: 'wishlist' });
assert.deepEqual(detect('Castle + Pingu   3/7\n(bundle)\nKate Beckett  💞 => jo - Castle\nKevin Ryan - Castle\nPingu - Pingu\n'), { kind: 'totes' });
assert.deepEqual(detect('Kate Beckett - Castle\nPingu - Pingu\n'), { kind: 'harem' });
assert.deepEqual(detect('1. Harry Potter 2/4\n\nHP\n\nDobby  💞 => pep\nWinky\n'), { kind: 'serie', serie: 'Harry Potter' });
assert.deepEqual(detect('Hola'), {});

// Pokédex: mostra de $pd sumrare amb el recompte per raresa en un sol missatge
const pdJs = readFileSync(new URL('../web/pd.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pdSumrare = new Function([pdJs.match(/const pdNum[^\n]*/)[0], pdJs.match(/function pdSumrare[\s\S]*?\n}\n/)[0]].join('\n') + 'return pdSumrare;')();
assert.deepEqual(pdSumrare('vlarac\n\n5 (1/90)\n\n4 (1/165)\n\n3 (8/337)\n\n2 (15/225)\n\n1 (75/177)\n100 / 1.025'),
  { rare: { 1: [75, 177], 2: [15, 225], 3: [8, 337], 4: [1, 165], 5: [1, 90] }, have: 100, total: 1025 });
// tal com surt copiat de Discord, amb l'emoji 🌟 i la línia «Imagen»
assert.deepEqual(pdSumrare('Mudae\nAPP\n — 12:33\n\nvlarac\n\n5🌟 (1/90)\n\n4🌟 (1/165)\n\n3🌟 (8/337)\n\n2🌟 (15/225)\n\n1🌟 (75/177)\nImagen\n100 / 1.025'),
  { rare: { 1: [75, 177], 2: [15, 225], 3: [8, 337], 4: [1, 165], 5: [1, 90] }, have: 100, total: 1025 });
// mostra amb «Paradox» i emojis en format de codi
assert.deepEqual(pdSumrare('ggezw\n\nParadox:sunny: (1/20)\n\n4:sunny: (11/165)\n\n3:sunny: (21/337)\n\n2☀️ (58/225)\n\n1<:pdstar:123456789> (150/177)\n241 / 1.025'),
  { rare: { P: [1, 20], 4: [11, 165], 3: [21, 337], 2: [58, 225], 1: [150, 177] }, have: 241, total: 1025 });
// mostra amb shinies (:shinySparkles:): les línies shiny no sobreescriuen les normals
assert.deepEqual(pdSumrare('player1\n\n5🌟 (1/90)\n\n4🌟 (4/165)\n\n3🌟 (16/337)\n\n2🌟 (46/225)\n\n1🌟 (143/177)\n\n1:shinySparkles: (1/177)\nImagen\n210 / 1.025'),
  { rare: { 1: [143, 177], 2: [46, 225], 3: [16, 337], 4: [4, 165], 5: [1, 90] }, shiny: { 1: [1, 177] }, have: 210, total: 1025 });
assert.deepEqual(pdSumrare('player2\n\nParadox🌟 (1/20)\n\n4🌟 (17/165)\n\n3🌟 (44/337)\n\n2🌟 (97/225)\n\n1🌟 (170/177)\n\n4:shinySparkles: (1/165)\n\n3:shinySparkles: (1/337)\n\n1:shinySparkles: (2/177)\nImagen\n331 / 1.025'),
  { rare: { P: [1, 20], 4: [17, 165], 3: [44, 337], 2: [97, 225], 1: [170, 177] }, shiny: { 4: [1, 165], 3: [1, 337], 1: [2, 177] }, have: 331, total: 1025 });
// totes les rareses en shiny (incloent UB i Paradox) i rareses amb shiny sense normal previ
assert.deepEqual(pdSumrare('Paradox:shinySparkles: (1/20)\nUB:shinySparkles: (1/11)\nUltra Beast✨ (2/11)\n5<:shinySparkles:123456> (1/90)\n2✨ (3/225)\n1🌟 (10/177)\n15 / 1.025'),
  { rare: { 1: [10, 177] }, shiny: { P: [1, 20], U: [2, 11], 5: [1, 90], 2: [3, 225] }, have: 15, total: 1025 });
// sense emojis: la segona aparició d'una mateixa raresa passa a shiny
assert.deepEqual(pdSumrare('1 (143/177)\n1 (1/177)\n144 / 1.025'),
  { rare: { 1: [143, 177] }, shiny: { 1: [1, 177] }, have: 144, total: 1025 });
// una sola línia de raresa amb total >= 1000 també es llegeix
assert.deepEqual(pdSumrare('1🌟 (1/177)\n1 / 1.025'),
  { rare: { 1: [1, 177] }, have: 1, total: 1025 });
// ordre i dibuix de la Pokédex (normals primer, shinies a sota, <1% quan n'hi ha >0 però arrodoneix a 0)
const pdEls = { pdHead: { textContent: '' }, pdSum: { innerHTML: '' } };
const pdCtx = {
  T: (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, v) => p[v]),
  fmtK: n => String(n),
  esc: s => String(s).replace(/</g, '&lt;'),
  noEmoji: s => s,
  document: { getElementById: id => pdEls[id] },
  localStorage: { getItem: () => null, setItem: () => {} },
};
new Function(...Object.keys(pdCtx), pdJs)(...Object.values(pdCtx));
const [pdSort, pdDrawCheck] = new Function(...Object.keys(pdCtx), pdJs + '\nreturn [pdSort, (d) => { PDS = d; pdDraw(); }];')(...Object.values(pdCtx));
assert.deepEqual(pdSort(['P', '4', 'U', '1', 'Mítico', '5', '2', '3', '6']), ['1', '2', '3', '4', '5', '6', 'U', 'P', 'Mítico']);
pdDrawCheck(pdSumrare('Paradox🌟 (1/20)\n3🌟 (44/337)\n1🌟 (170/177)\n3:shinySparkles: (1/337)\n1:shinySparkles: (2/177)\n217 / 1.025'));
assert.equal(pdEls.pdHead.textContent, '217 de 1025 · Shiny: 3');
assert.match(pdEls.pdSum.innerHTML, /<div class="pdsub"><span>Shiny<\/span><span class="muted">3<\/span><\/div>/);
assert.match(pdEls.pdSum.innerHTML, /class="seg shiny"/);
assert.match(pdEls.pdSum.innerHTML, /<b>&lt;1%<\/b>/);
// una altra raresa amb nom (wiki: la fila 6 són les ultraentitats i les paradoxes), amb l'emoji darrere
assert.deepEqual(pdSumrare('Ultra Beast:ub: (2/11)\nParadox (1/20)\n5 (3/90)\n300 / 1.025').rare, { U: [2, 11], P: [1, 20], 5: [3, 90] });
assert.deepEqual(pdSumrare('UB (2/11)\nMítico (4/22)\n5 (3/90)\n300 / 1.025').rare, { U: [2, 11], 'Mítico': [4, 22], 5: [3, 90] });  // una altra amb nom: tal qual
// torre sense marques, de la 77 en amunt: el preu va x10 (wiki «Kakera Tower/Prices»): pis 951 → 952 × 5.000 × 10
assert.equal(readMudae('El siguiente nivel cuesta 47.600.000\nTienes 5\nArma un piso usando $build <n>', 5000).nf, 951);
assert.equal(readMudae('El siguiente nivel cuesta 4.500.000\nTienes 5\nArma un piso usando $build <n>', 5000).nf, 899);  // torre 75: encara sense x10
// taula de preus de la wiki: el pis N costa 5.000 × N fins al 912 (torre 76 sencera); el 913, el primer de la torre 77, 45.650.000
const nfOf = c => readMudae(`El siguiente nivel cuesta ${c}\nTienes 5\nArma un piso usando $build <n>`, 5000).nf;
assert.equal(nfOf('4.560.000'), 911);   // pis 912: l'últim sense x10
assert.equal(nfOf('45.650.000'), 912);  // pis 913
assert.equal(nfOf('60.000.000'), 1199); // pis 1.200: l'últim
assert.equal(nfOf('4.505.000'), 900);   // pis 901: primer de la torre 76, sense x10
const cost = built => towerNext({ nf: built, f: [], tv: 5000 }).cost;
assert.equal(cost(911), 4560000); assert.equal(cost(912), 45650000); assert.equal(cost(1199), 60000000);
let cum = 0; for (let b = 0; b < 1200; b++) { cum += cost(b); if (b === 11) assert.equal(cum, 390000); if (b === 899) assert.equal(cum, 2027250000); if (b === 911) assert.equal(cum, 2081640000); }
assert.equal(cum, 17295240000);  // acumulat fins al pis 1.200, com diu la taula
assert.equal(pdSumrare('vlarac\n Krabby x2\n100 / 1.025 - Page 1 / 10'), null);  // una pàgina del $pd no és el sumrare
assert.equal(pdSumrare('Castle 5/8'), null);
// mostra completa de $k en castellà (totes les insígnies al màxim, $dailykakera, $setrare, claim/like rank): no s'ha de prendre per un $tu
const kEsFull = `¿Cómo coleccionar kakera en el servidor? (Cambie las opciones con $togglekakera)\n$dailykakera\nReacciona en los :kakera: que pueden aparecer en ciertas rolls ya reclamados. ($setrare)\nDivorciate de un personaje con $divorce. (cantidad depende en claim/like rank Y número de personajes ya reclamados)\nIntercambia con otros jugadores. ($me con <número> ka, o usando $givekakera)\nRecolecta llaves ($infokeys)\n\nTienes 55.171:kakera:!\n\nConvierte tu kakera en insignias de poder:\n:BronzeIV: Bronze IV · ¡Máximo alcanzado!\n:SilverIV: Silver IV · ¡Máximo alcanzado!\n:GoldIV: Gold IV · ¡Máximo alcanzado!\n:SapphireIV: Sapphire IV · ¡Máximo alcanzado!\n:RubyIV: Ruby IV · ¡Máximo alcanzado!\n:EmeraldIV: Emerald IV · ¡Máximo alcanzado!\n:DiamondIV: Diamond IV · ¡Máximo alcanzado!\n\nKakeratower: $kt\nKakeraloots: $infokl\n\nDesbloquea un nivel con $bronze, $silver...\nEscribe $kakerareward para ver más detalles de las recompensas.`;
assert.deepEqual(readMudae(kEsFull, 5000), { b: Object.fromEntries(BADGES.map(([n]) => [n, 4])), bp: {}, k: 55171 });
assert.equal(notTu(kEsFull), true);
// millDraw recomana la millora 10 i avisa a Avui quan M.opps ve del $mmz10+s (sense M.opp) i hi ha esferes disponibles
{
  let floors = [];
  const makeEl = (tag = 'div') => ({
    tagName: tag, innerHTML: '', textContent: '', hidden: false, value: '', checked: false, style: {}, dataset: {},
    className: '', children: [], options: [], add(o) { this.options.push(o); },
    append(...nodes) { this.children.push(...nodes); }, prepend(...nodes) { this.children.unshift(...nodes); },
    before() {}, insertAdjacentHTML(_pos, html) { this._alertsHtml = (this._alertsHtml || '') + html; },
    querySelectorAll() { return []; }, querySelector() { return { append() {}, querySelector: sel => floors.find(f => sel.includes(`"${f.dataset.floor}"`)) || null }; },
    closest() { return null; },
  });
  floors = Array.from({ length: 12 }, (_, i) => {
    const inp = makeEl('input'); inp.dataset = { floor: String(i + 1) }; inp.nextElementSibling = makeEl('span');
    inp._li = makeEl('li'); inp.closest = () => inp._li; return inp;
  });
  const els = Object.fromEntries(['haremKa', 'millSum', 'millMiss', 'towerBox', 'badgeBox', 'perkBox', 'shopBox',
    'bonusNext', 'bonusFold', 'bonusAll', 'badgeNext', 'badgeMax', 'kakeraNext', 'millG2', 'v-mill',
    'towerValue', 'towerNum', 'towerNext', 'perk10Tag', 'perkWho', 'perkOrd', 'perkKeys', 'perkNext', 'perkList',
    'shopNext', 'alertsList', 'alertsN', 'alertsBox', 'millMsg'].map(id => [id, makeEl()]));
  const doc = {
    documentElement: { lang: 'ca' },
    getElementById: id => els[id] || makeEl(),
    querySelectorAll: sel => sel === 'input[data-floor]' ? floors : [],
    addEventListener: () => {}, dispatchEvent: () => {},
  };
  const win = { Event: function (n) { this.type = n; } };
  const millState = { b: Object.fromEntries(BADGES.map(([n]) => [n, 4])), f: [], tv: 5000, sp: 2848, opps: { Eevee: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } };
  const millJs = js.replace('__BADGES__', JSON.stringify(BADGES)).replace('__PLAN__', '[]')
    .replace('__TOWER__', JSON.stringify(TOWER)).replace('__PORD__', JSON.stringify(PORD))
    .replace('__SORD__', '[2,4,9,5,3,1,8,6,7,10]').replace('__PDESC__', JSON.stringify(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, `P${i + 1}`]))))
    .replace('__SDESC__', '{}');
  const millCtx = {
    document: doc, window: win, Event: win.Event, Option: function (t, v) { this.text = t; this.textContent = t; this.value = v; },
    localStorage: { getItem: k => k === 'mudae-millores' ? JSON.stringify(millState) : null, setItem: () => {} },
    T: (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, v) => p[v]),
    esc: s => String(s).replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    foldOpen: () => false,
    COLL: { 'Harry Potter': [{ n: 'Harry Potter', st: 'Meu' }, { n: 'Hermione Granger', st: 'Meu' }] },
    META: {},
  };
  new Function(...Object.keys(millCtx), millJs)(...Object.values(millCtx));
  assert.match(els.perk10Tag.textContent, /Millora 10: 1 \(\+20 esferes\/dia\)/);
  assert.equal(els.perk10Tag.hidden, false);
  assert.equal(els.perkWho.textContent, '');
  assert.match(els.perkNext.innerHTML, /\$opp Harry Potter/);
  assert.match(els.perkNext.innerHTML, /La pots pagar/);
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: Harry Potter · Millora 10/);
  assert.equal(els.perkOrd.options[0].textContent, 'Harry Potter (0/2)');
}
console.log('millores: totes les proves passen');
// $opp després de posar la millora 10 («character image» davant del nom, [MAX] a la 10): es llegeix el personatge i la 10
assert.deepEqual(readMudae(sample('oppMax10'), 5000), { opp: { name: 'Jeremy Johnson', levels: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }, sp: 260 });

// bonusFacts amb milers a $oh (+1.720 spheres -> 1720 -> 86 personatges)
assert.equal(bonusFacts([['$oh bono diario', '+1.720 spheres, 86%']]).oh, 1720);
assert.equal(p10Count(bonusFacts([['$oh bono diario', '+1.720 spheres']]).oh), 86);
assert.equal(bonusFacts([['$oh daily bonus', '+2,000 spheres']]).oh, 2000);

// readTuBalances / readMudae: $tuarrange amb :sp: abans de :kakera:, <:sp:id>, Stock: en anglès, i només esferes sota $oh
assert.deepEqual(readMudae('0 $oh\nCapital: 5.200 :sp:\n\nPoder: 110%\nCapital: 9.000:kakera:', 5000), { sp: 5200, k: 9000 });
assert.deepEqual(readMudae('Capital: 3.100 <:sp:987654321>', 5000), { sp: 3100 });
assert.deepEqual(readMudae('Stock: 1,234 :kakera:\n0 $oh left\nStock: 2,500 :sp:', 5000), { k: 1234, sp: 2500 });
assert.deepEqual(readMudae('0 $oh restantes para hoy\nCapital: 4.200', 5000), { sp: 4200 });

// Simulació de millDraw per als casos d'esferes: sense opps (n10=0 i n10=86), sèrie seleccionada completa i botiga sense $os
{
  const runMill = (millState, coll, lsExtra = {}, ctxExtra = {}) => {
    let floors = [];
    const makeEl = (tag = 'div') => ({
      tagName: tag, innerHTML: '', textContent: '', hidden: false, value: '', checked: false, style: {}, dataset: {},
      className: '', children: [], options: [], add(o) { this.options.push(o); },
      append(...nodes) { this.children.push(...nodes); }, prepend(...nodes) { this.children.unshift(...nodes); },
      before() {}, insertAdjacentHTML(_pos, html) { this._alertsHtml = (this._alertsHtml || '') + html; },
      querySelectorAll() { return []; }, querySelector() { return { append() {}, querySelector: sel => floors.find(f => sel.includes(`"${f.dataset.floor}"`)) || null }; },
      closest() { return null; },
    });
    floors = Array.from({ length: 12 }, (_, i) => {
      const inp = makeEl('input'); inp.dataset = { floor: String(i + 1) }; inp.nextElementSibling = makeEl('span');
      inp._li = makeEl('li'); inp.closest = () => inp._li; return inp;
    });
    const els = Object.fromEntries(['haremKa', 'millSum', 'millMiss', 'towerBox', 'badgeBox', 'perkBox', 'shopBox',
      'bonusNext', 'bonusFold', 'bonusAll', 'badgeNext', 'badgeMax', 'kakeraNext', 'millG2', 'v-mill',
      'towerValue', 'towerNum', 'towerNext', 'perk10Tag', 'perkWho', 'perkMode', 'perkOrdWrap', 'perkOrd', 'perkKeys', 'perkNext', 'perkList',
      'shopNext', 'alertsList', 'alertsN', 'alertsBox', 'millMsg'].map(id => [id, makeEl()]));
    els.perkMode.value = 'auto';
    els.perkMode.options = ['auto', 'p10', 'keys', 'shop'].map(v => ({ value: v, textContent: v }));
    const doc = {
      documentElement: { lang: 'ca' },
      getElementById: id => els[id] || makeEl(),
      querySelectorAll: sel => sel === 'input[data-floor]' ? floors : [],
      addEventListener: () => {}, dispatchEvent: () => {},
    };
    const win = { Event: function (n) { this.type = n; } };
    const millJs = js.replace('__BADGES__', JSON.stringify(BADGES)).replace('__PLAN__', '[]')
      .replace('__TOWER__', JSON.stringify(TOWER)).replace('__PORD__', JSON.stringify(PORD))
      .replace('__SORD__', '[2,4,9,5,3,1,8,6,7,10]').replace('__PDESC__', JSON.stringify(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, `P${i + 1}`]))))
      .replace('__SDESC__', '{}');
    const lsMap = { 'mudae-millores': JSON.stringify(millState), ...lsExtra };
    const millCtx = {
      document: doc, window: win, Event: win.Event, Option: function (t, v) { this.text = t; this.textContent = t; this.value = v; },
      localStorage: { getItem: k => lsMap[k] ?? null, setItem: (k, v) => { lsMap[k] = String(v); } },
      T: (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, v) => p[v]),
      esc: s => String(s).replace(/</g, '&lt;').replace(/"/g, '&quot;'),
      foldOpen: () => false,
      COLL: coll,
      META: {},
      ...ctxExtra,
    };
    const res = new Function(...Object.keys(millCtx), millJs + '\nreturn { millRead };')(...Object.values(millCtx));
    return { els, lsMap, millRead: res.millRead };
  };
  const allBadges = Object.fromEntries(BADGES.map(([n]) => [n, 4]));
  const coll1 = { 'Harry Potter': [{ n: 'Harry Potter', st: 'Meu' }, { n: 'Hermione Granger', st: 'Meu' }] };
  const collBig = { ...coll1, Big: Array.from({ length: 95 }, (_, i) => ({ n: `Char ${i}`, st: 'Meu' })) };
  // 1) M.sp = 5000 sense opps i n10 = 0: recomana posar la 10 i avisa a Avui
  let { els, millRead: mr } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000 }, coll1);
  assert.match(els.perkNext.innerHTML, /\$opp Harry Potter/);
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: Harry Potter · Millora 10/);
  assert.match(els.alertsList._alertsHtml || '', /data-copy="\$opp Harry Potter"/);
  // 2) M.sp = 5000 sense opps i n10 = 86 (bonus +1.720 spheres, 97 personatges): demana $mmz10+s i avisa a Avui
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, bonus: [['$oh bono diario', '+1.720 spheres']] }, collBig));
  assert.match(els.perkNext.innerHTML, /\$mmz10\+s/);
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: Millora 10 \(\$mmz10\+s\)/);
  assert.match(els.alertsList._alertsHtml || '', /data-copy="\$mmz10\+s"/);
  // 3) Sèrie seleccionada al màxim: canvia i desa a la sèrie incompleta amb més millores 10 (Castle 1/2 abans que ABBA 0/1)
  const coll2 = { ...coll1, ABBA: [{ n: 'Agnetha', st: 'Meu' }], Castle: [{ n: 'Kate Beckett', st: 'Meu' }, { n: 'Rick Castle', st: 'Meu' }] };
  let lsMap;
  ({ els, lsMap } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, opps: { 'Harry Potter': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 'Hermione Granger': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 'Kate Beckett': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, coll2, { 'mudae-perkOrd': 'Harry Potter' }));
  assert.equal(els.perkOrd.value, 'Castle');
  assert.equal(lsMap['mudae-perkOrd'], 'Castle');
  assert.match(els.perkNext.innerHTML, /\$opp Rick Castle/);
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: Rick Castle · Millora 10/);
  // 4) done10 = true (100 personatges amb la 10) sense $os i M.sp = 5000: avisa Botiga d'esferes ($os)
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, bonus: [['$oh bono diario', '+2.000 spheres']], opps: { 'Harry Potter': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, coll1));
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: \$os \(4.*000\)/);
  assert.match(els.alertsList._alertsHtml || '', /data-copy="\$os"/);
  // 5) M.opp antic sense la 10 + enganxar $mmz10+s amb emojis/claus/notes -> sincronitza M.opp i passa al següent personatge
  ({ els, lsMap, millRead: mr } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, opp: { name: 'Harry Potter', levels: Array(10).fill(0) } }, coll1));
  mr('Harry Potter · :bronzekey: (1) **1.000** <:sp:123> - 10\n');
  const savedM = JSON.parse(lsMap['mudae-millores']);
  assert.equal(savedM.opp.levels[9], 1);
  assert.doesNotMatch(els.perkNext.innerHTML, /\$opp Harry Potter/);
  assert.match(els.perkNext.innerHTML, /\$opp Hermione Granger/);
  // 6) Matching case-insensitive i sense emojis entre M.opps i COLL
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, opps: { 'harry potter 💞': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, coll1));
  assert.doesNotMatch(els.perkNext.innerHTML, /\$opp Harry Potter/);
  assert.match(els.perkNext.innerHTML, /\$opp Hermione Granger/);
  // 7) Merge de M.keys per normName sense duplicats i matching normalitzat de keys/ka a millDraw
  ({ els, lsMap, millRead: mr } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, keys: [['Harry Potter', 2]], ka: { 'HERMIONE GRANGER 💞': 2500 } }, coll1));
  mr('1. harry potter 💞 · :silverkey: (15)\n');
  const savedKeys = JSON.parse(lsMap['mudae-millores']).keys;
  assert.equal(savedKeys.length, 1);
  assert.equal(savedKeys[0][1], 15);
  assert.match(els.perkNext.innerHTML, /\$opp Harry Potter[^\n]*15 claus/);
  // 8) #perkMode = 'p10' permet continuar posant la millora 10 amb n10 >= 100
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, bonus: [['$oh bono diario', '+2.000 spheres']], opps: { 'Harry Potter': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, coll1, { 'mudae-perkMode': 'p10' }));
  assert.match(els.perkNext.innerHTML, /\$opp Hermione Granger/);
  assert.match(els.perkNext.innerHTML, /\+8 esferes al dia/);
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: Hermione Granger · Millora 10/);
  // 9) #perkMode = 'shop' desbloqueja la botiga ($os) encara que n10 < 100
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, bonus: [['$oh bono diario', '+200 spheres']], opps: { 'Harry Potter': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, collBig, { 'mudae-perkMode': 'shop' }));
  assert.match(els.alertsList._alertsHtml || '', /Ja pots pagar: \$os \(4.*000\)/);
  assert.match(els.alertsList._alertsHtml || '', /data-copy="\$os"/);
  // 10) #perk10Tag mostra el recompte tant amb M.opp com sense, i s'amaga amb n10 = 0
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000 }, coll1));
  assert.equal(els.perk10Tag.hidden, true);
  ({ els } = runMill({ b: allBadges, f: [], tv: 5000, sp: 5000, bonus: [['$oh bono diario', '+1.720 spheres']], opp: { name: 'Harry Potter', levels: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }, opps: { 'Harry Potter': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, collBig));
  assert.equal(els.perk10Tag.hidden, false);
  assert.match(els.perk10Tag.textContent, /Millora 10: 86 \(\+1.*720 esferes\/dia\)/);
  assert.equal(els.perkWho.textContent, 'Nivells de Harry Potter');
  // 11) oldestSeries i staleAlerts: les especials completes o sense font i les sèries esborrades no disparen l'avís de $imaa+os
  const updNorm = upd.replace(/\r\n/g, '\n');
  const oldestSrc = updNorm.match(/function oldestSeries\(\) \{[\s\S]*?\n\}/)[0];
  const makeOldest = (ALL, SOURCES, META) => new Function('ALL', 'SOURCES', 'META', oldestSrc + '\nreturn oldestSeries;')(ALL, SOURCES, META);
  const daysFn = iso => iso ? Math.floor((Date.now() - new Date(iso + 'T00:00:00')) / 864e5) : null;
  const isoAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv'); };
  const today = isoAgo(0), old = isoAgo(10);
  const runStale = (ALL, SOURCES, META) => {
    const oldestSeries = makeOldest(ALL, SOURCES, META);
    const { els: stEls } = runMill({ b: allBadges, f: [], tv: 5000 }, {}, {}, { META, days: daysFn, oldestSeries });
    return { oldest: oldestSeries(), alertsHtml: stEls.alertsList._alertsHtml || '' };
  };
  let res = runStale(['Harry Potter'], {}, { harem: today, wishlist: today, series: { 'Eevee Evolutions': '2026-01-01', 'Harry Potter': today } });
  assert.deepEqual(res.oldest, ['Harry Potter', today]);
  assert.doesNotMatch(res.alertsHtml, /\$imaa\+os/);
  res = runStale(['Harry Potter'], {}, { harem: today, wishlist: today, series: { 'Deleted Series': '2026-01-01', 'Harry Potter': today } });
  assert.deepEqual(res.oldest, ['Harry Potter', today]);
  assert.doesNotMatch(res.alertsHtml, /\$imaa\+os/);
  res = runStale(['Harry Potter', 'Castle'], {}, { harem: today, wishlist: today, series: { 'Harry Potter': today, Castle: old } });
  assert.deepEqual(res.oldest, ['Castle', old]);
  assert.match(res.alertsHtml, /\$imaa\+os/);
  res = runStale(['Harry Potter'], { "Howl's Moving Castle": [40, 'Studio Ghibli'] }, { harem: today, wishlist: today, series: { 'Harry Potter': today, 'Studio Ghibli': old } });
  assert.deepEqual(res.oldest, ['Studio Ghibli', old]);
  assert.match(res.alertsHtml, /\$imaa\+os/);
  // 12) Avisos setmanals separats i clicables (data-copy), tret de $imaa+os que va al menú especial de Posar al dia; i $build a mill-ready
  {
    const staleMs = Date.now() - 10 * 864e5;
    const oldestSeries = makeOldest(['Harry Potter', 'Castle'], {}, { harem: today, wishlist: today, series: { 'Harry Potter': today, Castle: old } });
    const { els: sepEls } = runMill(
      { b: allBadges, f: [], tv: 5000, k: 10000, at: { $kt: staleMs, $k: staleMs, '$mmk=s': staleMs, $opp: staleMs } },
      {}, {}, { META: { harem: today, wishlist: today, series: { 'Harry Potter': today, Castle: old } }, days: daysFn, oldestSeries }
    );
    const html = sepEls.alertsList._alertsHtml || '';
    const staleItems = html.match(/<li class="stale-alert">[\s\S]*?<\/li>/g) || [];
    assert.equal(staleItems.length, 5);
    const findStale = re => staleItems.find(li => re.test(li)) || '';
    const serLi = findStale(/\$imaa\+os/);
    assert.match(serLi, /data-goto="eines" data-gen="totes"/);
    assert.doesNotMatch(serLi, /data-copy="\$imaa\+os"/);
    for (const cmd of ['$kt', '$k', '$mmk=s', '$mmz10+s']) {
      const escCmd = cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const li = findStale(new RegExp(`data-copy="${escCmd}"`));
      assert.ok(li, `Falta avís separat per a ${cmd}`);
      assert.match(li, new RegExp(`<button class="cmd" data-copy="${escCmd}">${escCmd}</button>`));
      assert.doesNotMatch(li, /data-goto="mill"/);
    }
    assert.match(html, /<li class="mill-ready">[\s\S]*?data-copy="\$build \d+"[\s\S]*?<\/li>/);
  }
}

// $mmz10+s amb emojis, claus, notes i negretes; i $opp amb línia en blanc o «Imagen»
assert.deepEqual(readMudae('Harry Potter · :bronzekey: (1) **1.000** <:sp:123> - 10\nHermione Granger 💞 | fav 1.000 sp - 10', 5000), {
  opps: { 'Harry Potter': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 'Hermione Granger': [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] },
});
assert.equal(readMudae('Tienes 500\nHarry Potter\nImagen\n\n[LVL 0] test', 5000).opp.name, 'Harry Potter');
// $mmk=s i $mmy=s amb emojis, notes, negretes i numeració
assert.deepEqual(readMudae('1. Nezuko Kamado 💞 | fav **1.866** <:kakera:123>\nFrieren 1.766 ka', 5000), {
  ka: { 'Nezuko Kamado': 1866, Frieren: 1766 }, kaTotal: 3632,
});
assert.deepEqual(readMudae('1. Hello Kitty 💞 · :silverkey: (3)\nFrieren | fav · (12)', 5000), {
  keys: [['Frieren', 12], ['Hello Kitty', 3]],
});
assert.equal(readMudae('Stock: 100 · (1)', 5000).keys, undefined);
