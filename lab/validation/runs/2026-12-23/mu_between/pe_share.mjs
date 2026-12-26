// node pe_share.mjs <engine before> <engine now>   photoelectric share of water with the option boundIncoh off and on, and XCOM (xcom_between.txt)
import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const X = {}; { let Z = 0; for (const l of readFileSync(new URL('xcom_between.txt', import.meta.url), 'utf8').split(/\r?\n/)) { if (l.startsWith('# Z ')) X[Z = +l.slice(4)] = []; else if (/^\d/.test(l)) X[Z].push(l.split(' ').map(Number)); } }
const EN = [0.02272, 0.0272, 0.03, 0.03549], x = (E, k) => 0.111898 * X[1].find(r => r[0] === E)[k] + 0.888102 * X[8].find(r => r[0] === E)[k];
console.log('# photoelectric share of water, cm2/g (option boundIncoh off, on) and total; engine before, engine now, XCOM');
process.argv.slice(2, 4).forEach((f, i) => {
  const g = { console }; g.globalThis = g; vm.createContext(g); vm.runInContext(readFileSync(f, 'utf8'), g); const B = g.BeamEngine;
  for (const E of EN) {
    console.log((i ? 'now   ' : 'before'), E, 'pe off/on', [false, true].map(on => { B.configure({ boundIncoh: on }); const m = B.MATS.find(q => q.key === 'water'); return share(B, m, E, on).toFixed(4); }).join(' '), 'mu', B.MATS.find(q => q.key === 'water').muRho(E).toFixed(4)); }
});
// the shares as the engine forms them: total - Compton - coherent (no pair at these energies)
function share(B, m, E, on) { const kn = B.kleinNishina(E) * 6.02214076e23 * m.zOverA; return m.muRho(E) - (on ? m.incohRho(E) : kn) - m.cohRho(E); }
for (const E of EN) console.log('XCOM  ', E, 'pe', x(E, 3).toFixed(4), 'total', x(E, 5).toFixed(4));
