// Proves de què creu el tauler que has enganxat («Posar al dia») i del cercador d'Intercanvis. Executa: node tests/test_paste.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const web = name => readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const upd = web('upd.js'), mine = web('mine.js');
const cut = (js, from, to) => js.slice(js.indexOf(from), js.indexOf(to));

// detect() i genReply(): GENPEND i genCode() són del tauler; aquí, inventats
const U = (gen, pend) => new Function('GENPEND', 'genCode', cut(upd, 'const pasteLines', 'function syncUpd') + 'return { detect, genReply };')(pend, () => gen);
const { detect, genReply } = U('w', { w: ['Forrest Gump'] });

// una resposta de «Totes les sèries» on ningú no té cap personatge (cap «=>») no és el harem: desar-la com a harem el trepitjaria
assert.deepEqual(detect('Pingu + ABBA   0/9\n(bundle)\n\nPingu - Pingu\nPinga - Pingu\nRobby - Pingu\nAgnetha - ABBA\nBenny - ABBA\n'), { kind: 'totes' });
assert.deepEqual(detect('Pingu + ABBA   1/9\n\nPingu 💞 => pep - Pingu\nPinga - Pingu\nAgnetha - ABBA\n'), { kind: 'totes' });
assert.deepEqual(detect('Castle   2/4\n\nKate Beckett  💞 => pep - Castle\nKevin Ryan - Castle\n'), { kind: 'serie', serie: 'Castle' });
assert.deepEqual(detect('Agnetha - ABBA\nOboro - Vigilante - Boku no Hero Academia: Illegals\nEndeavor - Boku no Hero Academia\n'), { kind: 'harem' });
assert.deepEqual(detect('1. Harry Potter 49/94\n\nHedwig 💞 => pep\nDobby\n'), { kind: 'serie', serie: 'Harry Potter' });
assert.deepEqual(detect("jo's Wishlist - 2/15\nSnape\n"), { kind: 'wishlist' });

// amb un gènere triat a mitges, una resposta normal no es desa com a gènere: el títol porta sèries que ja el tenen
assert.equal(genReply('Castle + Pingu   3/7\n\nKate Beckett 💞 => jo - Castle\n'), false);
assert.equal(genReply('Forrest Gump   2/5\n\nJenny Curran - Forrest Gump\n'), true);
assert.equal(genReply('-----\nForrest Gump   0/0\n(bundle)\n\n(No hay resultados)\n'), true);
assert.equal(genReply('Agnetha - ABBA\n'), false);  // sense títol

// cercador d'Intercanvis: una línia és una sèrie sencera, i un nom ha de ser paraules senceres (si no, aniria al $give)
const M = new Function('ALTRES', 'MINE', 'COLLS', cut(mine, 'const norm', 'let lastChosen') + 'return { matches, byWords };')('__altres', [], new Set());
assert.equal(M.matches('Castle Crashers', 'Castle'), false);
assert.equal(M.matches('castle', 'Castle'), true);
assert.equal(M.matches('Harry Poter', 'Harry Potter'), true);
assert.equal(M.matches('Black Clover', 'Clover'), false);
assert.equal(M.matches('Naruto', 'Naruto / Boruto'), true);
assert.equal(M.byWords('GATE', 'Victoria Gates'), false);
assert.equal(M.byWords('Hermione', 'Hermione Granger'), true);
assert.equal(M.byWords('hermione granger', 'Hermione Granger'), true);
assert.equal(M.byWords('Granger Hermione', 'Hermione Granger'), false);
console.log('enganxar i cercador: totes les proves passen');
