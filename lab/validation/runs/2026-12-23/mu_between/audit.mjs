// node audit.mjs <lab folder>   total mu/rho of every engine material and element against XCOM between the table points
import { readFileSync } from 'node:fs';
import { engine, xcom, asked, comps, rowsOf } from './lib.mjs';
const root = process.argv[2], B = await engine(root), src = readFileSync(root + '/src/engine.js', 'utf8'), CP = comps(src);
const std = [.01,.015,.02,.03,.04,.05,.06,.08,.1,.15,.2,.3,.4,.5,.6,.8,1,1.25,1.5,2,3,4,5,6,8,10,15,20];
const p = v => (100 * v).toFixed(2).padStart(6);
let n = 0, over = 0;
console.log('material   worst E(MeV)  muRho-XCOM %   transport worst E, %      at table points: worst E, %   energies over 1 %: muRho, transport');
const row = (name, f, g, comp) => {
  let a = [0, 0], b = [0, 0], c = [0, 0], o1 = 0, o2 = 0;
  const edges = Object.keys(comp).flatMap(Z => { const r = rowsOf(+Z); return r.filter((q, i) => i && r[i - 1][0] === q[0]).map(q => q[0]); });
  for (const E of asked) { if (edges.some(e => Math.abs(E / e - 1) < 0.005)) continue; const x = xcom(comp, E, 5), d = f(E) / x - 1; n++; if (Math.abs(d) > 0.01) o1++; if (Math.abs(d) > Math.abs(a[1])) a = [E, d]; if (g) { const t = g(E) / x - 1; if (Math.abs(t) > 0.01) o2++; if (Math.abs(t) > Math.abs(b[1])) b = [E, t]; } }
  for (const E of std) { const d = f(E) / xcom(comp, E, 5) - 1; if (Math.abs(d) > Math.abs(c[1])) c = [E, d]; }
  over += o1 + o2;
  console.log(name.padEnd(11), String(a[0]).padEnd(9), p(a[1]), '      ', g ? String(b[0]).padEnd(9) + p(b[1]) : '-'.padEnd(15), '      ', String(c[0]).padEnd(7), p(c[1]), '      ', o1, o2);
};
for (const m of B.MATS) if (m.muRho && m.rho) row(m.key, m.muRho, E => (m.edgeCell[Math.floor((Math.log(E) - Math.log(B.EGRID[0])) / Math.log(B.EGRID[1] / B.EGRID[0]))] ? m.muX(E) : B.tab(m.mu, E)) / m.rho, CP[m.key]);
for (const Z of [8, 32, 83]) { const pts = B.ELEMENT_MU[Z].split(';').map(q => q.split(' ').map(Number)); const f = B.elementMu ? E => B.elementMu(Z, E) : E => B.muAt(pts, E); row('element ' + Z, f, null, { [Z]: 1 }); }
console.log('comparisons', n, ' over 1 %:', over);
