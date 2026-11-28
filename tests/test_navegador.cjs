// Prova al navegador de debò: enganxa cada missatge de tests/mostres/ a la casella d'Avui i comprova que no hi ha errors de JavaScript,
// i que «Fet» / «Desfer», les dades velles i la còpia de seguretat funcionen. Executa: node tests/test_navegador.cjs
// Cal Playwright (npm i playwright) i el tauler fet (python mudae.py); si no hi són, la prova es salta.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), { execFileSync } = require('node:child_process');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('navegador: Playwright no és instal·lat, prova saltada'); process.exit(0); }

const root = path.join(__dirname, '..'), dash = path.join(root, 'dashboard.html'), mostres = path.join(__dirname, 'mostres');
const sample = n => fs.readFileSync(path.join(mostres, n + '.txt'), 'utf8');

(async () => {
  if (!fs.existsSync(dash)) execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(root, 'mudae.py')], { stdio: 'ignore' });
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  const open = () => page.goto('file://' + dash);
  const paste = async text => {
    await page.evaluate(t => { const a = document.getElementById('tuText'); a.value = t; a.dispatchEvent(new Event('paste')); }, text);
    await page.waitForTimeout(150);
    return (await page.textContent('#tuMsg')).trim();
  };
  const millores = () => page.evaluate(() => JSON.parse(localStorage.getItem('mudae-millores') || '{}'));
  await open();

  // 1. cada mostra de Mudae s'enganxa sense errors i el tauler diu alguna cosa
  for (const f of fs.readdirSync(mostres).filter(f => f.endsWith('.txt'))) {
    const msg = await paste(sample(f.slice(0, -4)));
    assert.ok(msg, `${f}: cap missatge`);
  }
  assert.deepEqual(errors, [], 'errors de JavaScript en enganxar les mostres');

  // 2. el $kt de 10 pisos: es llegeix a Millores (no és un $tu) i el missatge diu què ha entès
  await page.evaluate(() => localStorage.clear()); await open();
  const msg = await paste(sample('kt10pisos'));
  assert.match(msg, /\$kt: .*10/, 'el resum del $kt: ' + msg);
  let M = await millores();
  assert.equal(M.nf, 10); assert.equal(M.tv, 5000); assert.equal(M.k, 22551);

  // 3. «Fet» a la torre apunta el pis i descompta; «Desfer» ho torna
  await page.evaluate(() => document.querySelector('[data-done^="floor:"]').click());
  M = await millores();
  assert.equal(M.nf, 11); assert.equal(M.f.length, 11); assert.equal(M.k, 0);  // 22.551 - 55.000: no baixa de 0
  await page.evaluate(() => document.querySelector('[data-undo]').click());
  M = await millores();
  assert.equal(M.nf, 10); assert.equal(M.k, 22551);

  // 3b. els efectes de la llista són els de la torre on ets: el $kt d'un amic (torre 2) els porta; sense ell, la torre 2 ja és coneguda
  //     i la 3 avisa que els efectes són menors
  const floor8 = () => page.evaluate(() => document.querySelector('input[data-floor="8"]').nextElementSibling.textContent);
  await page.evaluate(() => localStorage.clear()); await open();
  await paste(sample('kt20pisos'));
  assert.match(await floor8(), /-2%/);
  assert.match(await page.textContent('#towerNext'), /\$build 9/); assert.match(await page.textContent('#towerNext'), /500/);  // el que dona el pis recomanat
  await page.evaluate(() => localStorage.clear()); await open();
  const setTower = n => page.evaluate(v => { const i = document.getElementById('towerNum'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, String(n));
  await setTower(2); assert.match(await floor8(), /2% less power/);
  await setTower(3); assert.match(await floor8(), /2% less power/);   // torre 3: de la taula de la wiki, sense haver enganxat res
  await setTower(5); assert.match(await floor8(), /Red and rainbow kakera give \+250/);
  await setTower(3);
  await setTower(1); assert.match(await floor8(), /4% less power/);
  // la llista de pisos va per l'ordre recomanat de la torre on ets
  const order = () => page.evaluate(() => [...document.querySelectorAll('input[data-floor]')].map(i => +i.dataset.floor));
  await setTower(1); assert.deepEqual(await order(), [8, 7, 11, 6, 1, 5, 4, 2, 9, 10, 3, 12]);
  await setTower(5); assert.deepEqual((await order()).slice(0, 4), [7, 8, 11, 12]);
  await setTower(11); assert.equal((await order())[0], 11);
  await setTower(3);

  // un $kt d'una torre que no coneixem (la 3): els seus efectes surten sense haver de fer res, i es recorden en canviar de torre
  await paste(sample('kt3torre'));
  assert.match(await page.evaluate(() => document.querySelector('input[data-floor="2"]').nextElementSibling.textContent), /inventat/);
  assert.doesNotMatch(await page.textContent('#towerNext'), /paste your \$kt to see/);  // ja no avisa: els coneix
  await setTower(1); await setTower(3);
  assert.match(await page.evaluate(() => document.querySelector('input[data-floor="2"]').nextElementSibling.textContent), /inventat/);
  await paste(sample('kt10pisos'));

  // la botiga d'esferes només proposa compres (amb «Fet») quan toca: sense la millora 10 a tots, només l'avís
  await page.evaluate(() => localStorage.setItem('mudae-millores', JSON.stringify({ b: {}, f: [], tv: null, sp: 9000, shop: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    opp: { name: 'Rem', levels: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, opps: { Rem: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } })));
  await open();
  assert.equal(await page.evaluate(() => document.querySelectorAll('#shopNext [data-done]').length), 0);
  assert.match(await page.textContent('#shopNext'), /Not yet/);
  await page.evaluate(() => localStorage.setItem('mudae-millores', JSON.stringify({ b: {}, f: [], tv: null, sp: 9000, shop: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    opp: { name: 'Rem', levels: [6, 6, 6, 6, 6, 6, 1, 1, 1, 1] }, opps: { Rem: [6, 6, 6, 6, 6, 6, 1, 1, 1, 1] }, keys: [['Rem', 30]],
    bonus: [['$oh bono diario', '+2000 spheres, 4% de obtener 1 $oq']] })));  // la 10 a tots (100) i les 9, 5, 4, 3 i 2 als que et surten sovint
  await open();
  assert.equal(await page.evaluate(() => document.querySelectorAll('#shopNext [data-done]').length), 1);
  assert.doesNotMatch(await page.textContent('#shopNext'), /Not yet/);
  await paste(sample('kt10pisos'));

  // 4. dades velles: un $kt de fa 10 dies atenua la targeta i ho diu
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('mudae-millores')); m.at = { '$kt': Date.now() - 10 * 864e5 }; localStorage.setItem('mudae-millores', JSON.stringify(m)); });
  await open();
  assert.equal(await page.evaluate(() => document.getElementById('towerBox').style.opacity), '0.6');
  assert.match(await page.textContent('#millMiss'), /\$kt \(10 d\)/);

  // 5. còpia de seguretat: baixar, esborrar, restaurar
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('bkExport').click())]);
  const file = await dl.path();
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(j.mudae, 1); assert.ok(j.data['mudae-millores']);
  await page.evaluate(() => localStorage.removeItem('mudae-millores'));
  assert.deepEqual(await millores(), {});
  await Promise.all([page.waitForNavigation(), page.setInputFiles('#bkImport', file)]);
  M = await millores(); assert.equal(M.nf, 10);
  // un fitxer que no és una còpia, no toca res
  const bad = path.join(mostres, 'kt10pisos.txt');
  await page.setInputFiles('#bkImport', bad); await page.waitForTimeout(200);
  assert.match(await page.textContent('#bkMsg'), /./);
  assert.equal((await millores()).nf, 10);

  // 6. una sola casella, a totes les pestanyes: també el «Pendent!»; Ctrl+V a qualsevol lloc i arrossegar; diu què falta
  await page.evaluate(() => localStorage.clear()); await open();
  for (const tab of await page.$$eval('.nav [data-go]', bs => bs.map(b => b.dataset.go))) {
    await page.click(`.nav [data-go="${tab}"]`);
    assert.ok(await page.isVisible('#tuText'), `${tab}: la casella no es veu`);
    assert.ok(await page.isVisible('#pend'), `${tab}: el Pendent! no es veu`);
  }
  assert.equal(await page.$('#millText'), null, 'Millores ja no té casella pròpia');
  assert.equal(await page.$('#pdText'), null, 'la Pokédex ja no té casella pròpia');
  await page.click('.nav [data-go="mill"]');
  const globalPaste = text => page.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, text);
  await globalPaste(sample('kt10pisos')); await page.waitForTimeout(150);
  assert.equal((await millores()).nf, 10, 'Ctrl+V fora de caselles llegeix el $kt');
  assert.match(await page.textContent('#tuMsg'), /(Falta|Missing|Falta:).*\$tu/, 'després d\'enganxar diu què falta: ' + await page.textContent('#tuMsg'));
  assert.match(await page.textContent('#pendN'), /\d/);
  await page.evaluate(() => localStorage.clear()); await open(); await page.click('.nav [data-go="mill"]');
  await page.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, sample('kt10pisos'));
  await page.waitForTimeout(150);
  assert.equal((await millores()).nf, 10, 'arrossegar un text el llegeix igual');
  // enganxar dins una altra casella de text no ho agafa la casella de dalt
  await page.click('.nav [data-go="eines"]'); const before = await page.textContent('#tuMsg');
  const grabbed = await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'hola'); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    document.getElementById('updText').dispatchEvent(ev); return ev.defaultPrevented; });
  assert.equal(grabbed, false); assert.equal(await page.textContent('#tuMsg'), before);

  // 7. una sèrie nova no ens porta a «Posar al dia»: es confirma sota la casella (amb el nom corregible) i es desa de debò
  const CASTLE = 'Castle 1/2\n1. Kevin Ryan - Castle\n2. Richard Castle - Castle';
  await page.evaluate(() => localStorage.clear()); await open(); await page.click('.nav [data-go="coll"]');
  await paste(CASTLE);
  assert.ok(await page.isVisible('#pasteAsk'), 'surt la confirmació');
  assert.equal(await page.getAttribute('.nav [data-go="coll"]', 'aria-selected'), 'true', 'no ha canviat de pestanya');
  assert.equal(await page.inputValue('#askName'), 'Castle');
  await page.click('#askNo');
  assert.ok(!(await page.isVisible('#pasteAsk'))); assert.equal(await page.inputValue('#updText'), '', 'cancel·lar buida el que s\'havia enganxat');
  await paste(CASTLE);
  await page.fill('#askName', 'Castle Rock');
  await page.evaluate(() => { window.fetch = (u, o) => { sessionStorage.setItem('prova-fetch', u + ' ' + o.body); return Promise.resolve({ json: () => ({ ok: true }) }); }; });
  await Promise.all([page.waitForNavigation(), page.click('#askOk')]);
  const sent = await page.evaluate(() => sessionStorage.getItem('prova-fetch'));
  assert.match(sent, /^\/dades|dades /); assert.match(sent, /"serie":"Castle Rock"/); assert.match(sent, /"kind":"serie"/);
  assert.match(await page.textContent('#tuMsg'), /./, 'després de desar, la casella de dalt ho diu a la pestanya on ets');
  assert.equal(await page.getAttribute('.nav [data-go="coll"]', 'aria-selected'), 'true');

  // 8. pantalles petites: la fila d'ordres i el Pendent! comencen plegats, sense desar-ho com si ho haguessis triat tu; a l'escriptori, oberts
  const mobil = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await mobil.goto('file://' + dash); await mobil.evaluate(() => localStorage.clear()); await mobil.reload(); await mobil.waitForTimeout(100);
  assert.equal(await mobil.evaluate(() => [document.getElementById('pasteCmds').open, document.getElementById('pend').open]).then(String), 'false,false');
  assert.equal(await mobil.evaluate(() => localStorage.getItem('mudae-fold-pend')), null);
  assert.equal(await mobil.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'sense scroll horitzontal');
  await page.evaluate(() => localStorage.clear()); await open();
  assert.equal(await page.evaluate(() => [document.getElementById('pasteCmds').open, document.getElementById('pend').open]).then(String), 'true,true');

  assert.deepEqual(errors, [], 'errors de JavaScript');
  await browser.close();
  console.log('navegador: totes les proves passen');
})().catch(e => { console.error(e); process.exit(1); });
