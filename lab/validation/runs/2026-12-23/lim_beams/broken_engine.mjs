// What the tools of this folder cannot see: runs one of them, unchanged, on an engine that is made wrong in memory.
// Nothing is written.   node broken_engine.mjs <case> [arguments of the tool]
//   co60_broad: mu105 (every photon cross-section 5 % too high), tau105 (every photon path divided by 1.05), noelectrons (electrons stop where they start)
//   sw_air:     stop10 (collision stopping powers 10 % too high), nodensity (no density effect), airI95 (air with 95 eV)
//   none: the engine as it is, with co60_broad
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const lab = fileURLToPath(new URL('../../../../', import.meta.url)), which = process.argv[2];
process.argv.splice(2, 1);
const text = p => readFileSync(join(lab, p), 'utf8').replace(/\r\n/g, '\n');
let s = text('src/engine.js');
const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('found ' + n + ' times: ' + a); s = s.replace(a, () => b); };
const CASES = {
  none: () => {},
  mu105: () => rep('tot = muRho(E), kn = Math.min(tot, comp(E));', 'tot = 1.05 * muRho(E), kn = Math.min(tot, 1.05 * comp(E));'),
  tau105: () => rep('let tau = -Math.log(rand());', 'let tau = -Math.log(rand()) / 1.05;'),
  noelectrons: () => rep('  function chargedHistory(W, p) {\n', '  function chargedHistory(W, p) {\n    if (p.q <= 0) { const c = p.iy * W.nx + p.ix; deposit(W, c, W.mat[c], p.E, 1); return; }\n'),
  stop10: () => rep('const v = K_COL * m.zOverA / b2 * (', 'const v = 1.10 * K_COL * m.zOverA / b2 * ('),
  nodensity: () => rep('  function densityEffect(st, X) {', '  function densityEffect(st, X) { return 0;'),
  airI95: () => rep('I: 85.7', 'I: 95'),
};
if (!CASES[which]) throw new Error('unknown case');
CASES[which]();
process.on('exit', c => console.log('exit ' + c));
console.log('case ' + which + (process.argv.length > 2 ? ', arguments ' + process.argv.slice(2).join(' ') : ''));
if (['stop10', 'nodensity', 'airI95'].includes(which)) {
  const t = text('tools/sw_air.mjs').replace(/^import .*$/gm, ''), read = (p, e) => /engine\.js$/.test(p) ? s : readFileSync(p, e);
  new Function('readFileSync', 'vm', 'join', 'lab', t)(read, vm, join, lab);
} else {
  const line = "await import('../src/engine.js');", t = text('tools/co60_broad.mjs');
  if (t.split(line).length !== 2) throw new Error('import line');
  globalThis.window = globalThis; new Function(s)();
  new Function(t.replace(line, ''))();
}
