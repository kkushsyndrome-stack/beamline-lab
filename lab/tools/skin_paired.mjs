// The skin check of the brachytherapy page (Ir-192 line source 1 cm under a flat surface) against a second photon code:
// benchmark BM-SKIN-001, D-17.
//   node tools/skin_paired.mjs <histories> <seed> <reference run> [other reference runs] [variant]
//        a reference run is the output of tools/ref_line_photon.mjs bench (the PROFILE line is read). The first one is the
//        gate and must be made with deposit 'engine'; others are compared for information only.
//        a variant changes the engine's tables or options in this process only, to show what the rule sees:
//        nocoh      fault: coherent scattering counted as absorption (the engine before 14 December 2026)
//        cohforward fault: a coherent event changes nothing
//        thomson    fault: coherent scattering with the free-electron angles in place of the forward cone
//        mu102      fault: attenuation 2 % high          kn095  fault: Compton share 5 % low, the rest absorbed
//        bound      no fault: the engine's option boundIncoh (D-16), nearer to NIST mu_en; it fails against the deposit 'engine'
// tools/run_tests.mjs --full runs it with the recorded histories, seed and reference.
// Paired: one run of the engine in the page's 14 cm bench, all water. The history is marked at its first interaction above the
// surface; what it deposits later would not exist with nothing above the surface. surface/water = before the mark / all, so
// both doses come from the same histories and the noise mostly cancels.
// Electrons stop where they are made (cut-off 10 MeV), so dose is collision kerma, as in the reference. This run therefore
// does not test the air cells or the electrons: the regression check in tools/t_brachy.mjs does.
// Rule: at 2 cm sideways within 0.004 of the reference, and chi-squared below 26 over the 12 bins (side and down, 1 to 6 cm).
// A right engine fails the chi-squared part for about 2.6 % of new seeds (the standard errors come from 24 batches). Follow-up,
// fixed on 24 December 2026: after a change of the engine, one repeat with seed 241224 if the recorded seed fails; that repeat decides.
// If the engine's energy deposit or its scattering model is changed on purpose, the reference is made again before the rule is
// applied, with the same interaction shares as the engine (for boundIncoh the XCOM incoherent share), the deposit that follows from
// them, and the same angles: the rule compares two codes with the same model.
import { readFileSync } from 'node:fs';
import { boot } from './dom.mjs';

const VARIANTS = { nocoh: 'coherent scattering counted as absorption', cohforward: 'a coherent event changes nothing', thomson: 'coherent scattering with free-electron angles', mu102: 'attenuation 2 % high', kn095: 'Compton share 5 % low', bound: 'option boundIncoh on (D-16), not a fault' };
const arg = process.argv.slice(2), variant = arg.find(a => VARIANTS[a]) || '', [N, SEED, ...files] = arg.filter(a => !VARIANTS[a]);
if (!(+N > 0 && +SEED > 0 && files.length)) { console.log('usage: node tools/skin_paired.mjs <histories> <seed> <reference run> [other reference runs] [' + Object.keys(VARIANTS).join('|') + ']'); process.exit(1); }
const TOL = 0.004, CHI = 26, NB = 24, DEPTH = 1;
const refs = files.map(f => { const l = readFileSync(f, 'utf8').split(/\r?\n/).find(q => q.startsWith('PROFILE ')); if (!l) throw new Error('no PROFILE line in a reference run'); return JSON.parse(l.slice(8)); });
if (refs[0].deposit !== 'engine' || refs[0].coherent !== 'cone') { console.log('the first reference must be made with deposit engine and coherent cone'); process.exit(1); }

const app = boot({ mods: ['mods/brachy.js', 'mods/brachy_data.js'], content: [], quiet: true }), BL = app.BL, B = BL.B, X = BL.brachy, sc = { kind: 'skin', nuc: 'ir192', depth: DEPTH };
// the page's own bench; the surface is read from its air cells, then the bench is filled with water
const A = X.beyondJob(sc, 4, 4).A, W = A.W, nx = A.nx, c = A.c; let row = 0; while (W.mat[row * nx] === BL.ID.water) row++;
const surface = row * A.h; W.mat.fill(BL.ID.water); W.ecut = 10;
if (variant === 'bound') B.configure({ boundIncoh: true });
const M = B.MATS[BL.ID.water], scale = (a, q) => { for (let i = 0; i < a.length; i++) a[i] *= q; };
if (variant === 'nocoh') M.pR.fill(0); else if (variant === 'cohforward') M.cohCos.fill(1); else if (variant === 'thomson') M.cohCos.fill(-1); else if (variant === 'mu102') scale(M.mu, 1.02); else if (variant === 'kn095') scale(M.pC, 0.95);
const before = [], after = []; let marked = false, k = 0, first = 0, charged = 0;
for (let i = 0; i < NB; i++) { before.push(new Float64Array(nx * nx)); after.push(new Float64Array(nx * nx)); }
W.trace = (q, x0, y0, x, y) => {
  if (q !== 0) { charged++; return; }
  if (x0 === A.beam.x && y0 === A.beam.y) { first++; marked = false; W.edep = before[k]; }
  if (!marked && y > surface) { marked = true; W.edep = after[k]; }
};
const per = Math.round(+N / NB); B.seed(+SEED);
for (k = 0; k < NB; k++) for (let left = per; left > 0; left -= 2000) B.run(W, A.beam, Math.min(2000, left));
const total = per * NB; let bad = 0; const ok = (name, good, text) => { if (!good) bad++; console.log((good ? 'ok   ' : 'FAIL ') + name + '  ' + text); };
console.log('skin_paired: ' + total + ' histories, seed ' + SEED + (variant ? ', VARIANT ' + variant + ': ' + VARIANTS[variant] : '') + '; bench ' + (nx * A.h).toFixed(0) + ' cm, surface ' + (surface - c).toFixed(2) + ' cm above the source');
console.log('reference: ' + refs[0].histories + ' histories, seed ' + refs[0].seed + ', deposit ' + refs[0].deposit + ', coherent ' + refs[0].coherent);
ok('every history was seen by the marking, and no electron moved', first === total && charged === 0, first + ' first flights, ' + charged + ' electron steps');

const bins = {}; for (let r = 1; r <= 6; r++) for (const dir of ['side', 'down']) { const s = []; for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * A.h - c, y = (iy + 0.5) * A.h - c; if (dir === 'side' ? Math.abs(Math.abs(x) - r) < 0.25 && y <= DEPTH && y > DEPTH - 0.5 : Math.abs(x) < 0.6 && Math.abs(-y - r) < 0.25) s.push(iy * nx + ix); } bins[dir + ' ' + r] = s; }
// ratio of sums; standard error from the spread of the batches
function ratio(s) { const P = before.map((b, i) => { let p = 0, q = 0; for (const j of s) { p += b[j]; q += b[j] + after[i][j]; } return [p, q]; }), a = P.reduce((t, z) => t + z[0], 0), u = P.reduce((t, z) => t + z[1], 0), R = a / u; return [R, Math.sqrt(P.reduce((t, z) => t + (z[0] - R * z[1]) ** 2, 0) * NB / (NB - 1)) / u]; }
const E = Object.fromEntries(Object.entries(bins).map(([n, s]) => [n, ratio(s)]));
const chi2 = ref => Object.keys(E).reduce((t, n) => t + ((E[n][0] - ref.bins[n][0]) / Math.hypot(E[n][1], ref.bins[n][1])) ** 2, 0);
for (const n of Object.keys(E).sort((a, b) => (a.slice(0, 4) < b.slice(0, 4) ? 1 : a.slice(0, 4) > b.slice(0, 4) ? -1 : a.slice(5) - b.slice(5)))) { const e = E[n], r = refs[0].bins[n]; console.log('bin ' + n + ' cm: engine ' + e[0].toFixed(4) + ' +- ' + e[1].toFixed(4) + ', reference ' + r[0].toFixed(4) + ' +- ' + r[1].toFixed(4) + ', difference ' + (e[0] - r[0]).toFixed(4) + ', z ' + ((e[0] - r[0]) / Math.hypot(e[1], r[1])).toFixed(1)); }
// the page's own scoring on the same tallies
const page = X.beyondProfiles({ A, test: before, refs: before.map((b, i) => b.map((v, j) => v + after[i][j])) }, sc)[0].pts.find(p => p[0] === 2)[1];
ok('the page’s own profile function gives the same ratio at 2 cm', Math.abs(page - E['side 2'][0]) < 0.001, page.toFixed(4));
const d = E['side 2'][0] - refs[0].bins['side 2'][0], x2 = chi2(refs[0]);
ok('surface/water in the top 5 mm at 2 cm sideways within ' + TOL + ' of the reference', Math.abs(d) <= TOL, 'engine ' + E['side 2'][0].toFixed(4) + ' +- ' + E['side 2'][1].toFixed(4) + ' vs reference ' + refs[0].bins['side 2'][0].toFixed(4) + ' +- ' + refs[0].bins['side 2'][1].toFixed(4) + ', difference ' + d.toFixed(4));
ok('chi-squared over the 12 bins below ' + CHI, x2 < CHI, x2.toFixed(1));
for (const r of refs.slice(1)) console.log('info against deposit ' + r.deposit + ', coherent ' + r.coherent + ' (seed ' + r.seed + '): difference at 2 cm ' + (E['side 2'][0] - r.bins['side 2'][0]).toFixed(4) + ', chi-squared ' + chi2(r).toFixed(1));
const cpu = process.cpuUsage(); console.log((bad ? bad + ' failed' : 'all checks passed') + '; processor time ' + ((cpu.user + cpu.system) / 1e6).toFixed(0) + ' s');
process.exit(bad ? 1 : 0);
