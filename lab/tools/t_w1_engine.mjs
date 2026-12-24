// Absorption edges in transport, and the megavoltage spectra. Run: node tools/t_w1_engine.mjs
// Set ENGINE=<path to an engine.js> to run the edge checks against another copy (used to show that they fail on the old grid).
import { readFileSync } from 'node:fs';
const enginePath = process.env.ENGINE || new URL('../src/engine.js', import.meta.url).href;
await import(enginePath.startsWith('file:') ? enginePath : 'file:///' + enginePath.replace(/\\/g, '/'));
const B = globalThis.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
let failures = 0;
const f = (x, n = 4) => Number(x).toPrecision(n);
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

// ---------- 1. a narrow beam just below and just above each absorption edge ----------
// The unscattered share of a line through a thin slab must follow exp(-mu x) with mu from the same table the Data page plots.
console.log('--- absorption edges: unscattered share of a narrow line through a thin slab ---');
function edgesOf(src) {                                         // energies (MeV) held twice in a table string
  const pts = src.split(';').map(p => p.split(' ').map(Number)), out = [];
  for (let j = 0; j + 1 < pts.length; j++) if (pts[j][0] === pts[j + 1][0] && pts[j][1] !== pts[j + 1][1]) out.push(pts[j][0]);
  return out;
}
function through(key, E, x, n, seed) {
  const h = x, W = B.createWorld(40, 8, h); W.mat[3 * 40 + 5] = M[key].index;
  B.seed(seed); B.run(W, { q: 0, E, x: 0.0001, y: 3.5 * h, width: 0 }, n);
  return W.pristine / n;
}
// The energies here are typed from memory and only pick the edge out of the table (to 0.2 %); the table's own value is used.
const cases = [['lead', 'K', 0.0880045], ['tungsten', 'K', 0.0695252]];
let seed = 100;
for (const [key, name, Ek] of cases) {
  const src = M[key].muSrc[0], edges = edgesOf(src);
  const Etab = edges.reduce((b, e) => Math.abs(e - Ek) < Math.abs(b - Ek) ? e : b, edges[0]);
  check(`${key}: the table holds the ${name} edge near ${f(Ek * 1000, 5)} keV`, Math.abs(Etab / Ek - 1) < 0.002, `table edge ${f(Etab * 1000, 6)} keV`);
  for (const [side, E] of [['below', Etab * 0.999], ['above', Etab * 1.001]]) {
    const muT = M[key].muRho(E) * M[key].rho, x = (side === 'below' ? 0.6 : 1.2) / muT;     // slab of about one mean free path or less
    const n = 300000, T = through(key, E, x, n, seed++), exp = Math.exp(-muT * x), sd = Math.sqrt(exp * (1 - exp) / n);
    check(`${key} ${side} the ${name} edge (${f(E * 1000, 5)} keV): unscattered share ${f(T)} against exp(-mu x) ${f(exp)}`, Math.abs(T - exp) < 5 * sd, `${f((T - exp) / sd, 3)} sigma; table mu ${f(muT)} cm-1, grid mu ${f(B.tab(M[key].mu, E))} cm-1`);
  }
  // the two sides of the edge differ by the table's jump
  const mx = M[key].muX || (E => M[key].muRho(E) * M[key].rho), lo = mx(Etab * 0.999), hi = mx(Etab * 1.001);
  check(`${key}: exact mu jumps across the ${name} edge`, hi / lo > 2.5 && hi / lo < 9, `ratio above/below ${f(hi / lo)}`);
}
// the lead L edges and a compound with an edge (the BGO crystal near the Bi K edge)
for (const key of ['lead', 'crystal']) {
  const edges = M[key].edges;
  let worst = 0;
  for (const Ee of edges) for (const E of [Ee * 0.999, Ee * 1.001]) {
    const g = M[key].edgeCell[B.gi(E) | 0] ? M[key].muX(E) : B.tab(M[key].mu, E), t = M[key].muRho(E) * M[key].rho;
    worst = Math.max(worst, Math.abs(g / t - 1));
  }
  check(`${key}: every edge in the tables (${edges.length}, ${edges.map(e => f(e * 1000, 4)).join(', ')} keV) is read exactly`, worst < 1e-9, `largest difference ${f(worst, 2)}`);
}
// away from an edge the transport reads the grid as before
{
  const E = 0.5, g = B.tab(M.lead.mu, E), t = M.lead.muRho(E) * M.lead.rho;
  check('away from the edges the grid is within 0.5 % of the table', Math.abs(g / t - 1) < 0.005, `lead at 500 keV: ${f(g)} against ${f(t)} cm-1`);
}
// the edge flags must not touch cells without an edge
{
  let n = 0; for (let i = 0; i < B.NG; i++) n += M.water.edgeCell[i];
  check('water has no edge flags (no edge above 10 keV)', n === 0, `${n} flagged cells`);
}

// ---------- 2. the megavoltage spectra: no alternating bin shares ----------
console.log('\n--- megavoltage spectra: share of each line against the mean of its two neighbours ---');
globalThis.window = globalThis.window || globalThis; globalThis.window.BL = globalThis.window.BL || {};
const src = readFileSync(process.env.SPECTRA || new URL('../src/spectra.js', import.meta.url), 'utf8');
new Function('window', src)(globalThis.window);
const SP = globalThis.window.BL.SPECTRA;
const expectMean = { mv6: 1.795 };                              // the page states the 6 MV mean energy
for (const k of ['mv6', 'mv10', 'mv15', 'mv18', 'fff6', 'fff10']) {
  const L = SP[k].lines;
  let worst = 0;                                                  // alternation, ignoring the first and last few lines
  for (let i = 3; i < L.length - 3; i++) if (L[i][1] >= 0.01) worst = Math.max(worst, Math.abs(L[i][1] / ((L[i - 1][1] + L[i + 1][1]) / 2) - 1));   // lines with enough photons to be free of counting noise
  let alt = 0, cnt = 0;                                            // sign-alternation of the deviation from the neighbours
  for (let i = 3; i < L.length - 3; i++) { const d = L[i][1] / ((L[i - 1][1] + L[i + 1][1]) / 2) - 1, d1 = L[i + 1][1] / ((L[i][1] + L[i + 2][1]) / 2) - 1; if (d * d1 < 0 && Math.abs(d) > 0.12 && Math.abs(d1) > 0.12) alt++; cnt++; }
  let mean = 0, tot = 0; for (const l of L) { mean += l[0] * l[1]; tot += l[1]; }
  check(`${k}: no saw-tooth (largest departure from the neighbours' mean ${f(100 * worst, 3)} %)`, alt <= 0.2 * cnt && worst < 0.2, `${alt} strongly alternating pairs of ${cnt} (old saw-tooth: every pair); mean energy ${f(mean, 4)} MeV, stored ${SP[k].mean}`);
  check(`${k}: stored mean energy matches the lines`, Math.abs(mean - SP[k].mean) < 0.002);
}

// ---------- 3. the Data page and the bench limits say what the engine leaves out, with sizes ----------
console.log('\n--- the limits and the check table ---');
{
  const { boot } = await import('./dom.mjs');
  const app = boot({ mods: ['mods/about.js', 'mods/valcentre.js'] });
  if (app.errors.length) { console.log(app.errors); process.exit(1); }
  const page = hash => app.visit(hash).textContent;
  const t = page('data');
  const has = s => t.includes(s);
  // Since 14 December 2026 coherent scattering is sampled with no energy transfer (it used to be booked as absorption,
  // and the page then gave the size of that excess in water, bone, aluminium and lead; those sizes no longer apply).
  check('Data page: coherent scattering from XCOM, no energy transfer, approximate angles', has('Coherent (Rayleigh) scattering is taken from the NIST XCOM element tables') && has('no energy transfer') && has('atomic form factors are not carried'));
  check('Data page: fluorescence is not followed', has('Fluorescence is not followed'));
  check('Data page: one fixed emission cone', has('one fixed cone'));
  check('Data page: backscatter values and no published comparison', has('0.009 backscattered electrons per incident electron on graphite, 0.062 on aluminium, 0.181 on copper and 0.37 on lead') && has('not been compared with a published table'));
  check('Data page: no single-scattering tail, trapped after 60 radians, stopping powers calculated, annihilation at rest',
    has('no single-scattering tail') && has('60 radians') && has('calculated, not read from tables') && has('annihilate at rest only'));
  check('Data page: the old one-line disclosure is gone', !has('heavy elements are rough'));
  // the comparison on the Data page is built from the register, so it cannot differ from the Validation pages
  const reg = BL.BENCHMARKS.benchmarks, rowsNow = Array.from(document.querySelectorAll('#data-checks tbody tr')), rowText = i => rowsNow[i].textContent.replace(/\u00a0/g, ' ');      // a number stands beside its unit with a no-break space
  check('Check table: one row a benchmark of the register, with its recorded result, its verdict and a way to its page', reg.length > 20 && rowsNow.length === reg.length && reg.every((b, i) => rowText(i).includes(b.title) && (!b.result || rowText(i).includes(b.result.summary)) && /^#validation-/.test((rowsNow[i].querySelector('a') || { getAttribute: () => '' }).getAttribute('href') || '')), rowsNow.length + ' of ' + reg.length);
  check('Register: a reference value typed from memory is called recalled', reg.filter(b => /recall/i.test(b.reference && b.reference.provenance || '')).every(b => page('validation-' + b.id.toLowerCase()).includes('recall')));
  page('data');
  check('Check table: the heading no longer says "checked against"', !has('What it has been checked against'));
  const t2 = page('bench');
  check('Bench limits: Rayleigh sizes, fixed cone and backscatter are stated', t2.includes('Scattering without energy loss') && t2.includes('one fixed cone') && t2.includes('0.009, 0.062, 0.181 and 0.37'));
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
