// Fits the free parameters of the photon models in src/mods/a_beams.js to the published values in its TARGETS table.
//   node tools/bm_fit_models.mjs [file] [id ...]       prints the fitted parameters as JSON and the residuals
// It loads the model file in a stub window, so it needs neither the engine nor the page. Each stage is a Nelder-Mead search
// over a few parameters; the residual of a row is (model - published) / tolerance, so a row is "met" when it is below 1.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const file = process.argv[2] && process.argv[2].endsWith('.js') ? process.argv[2] : new URL('../src/mods/a_beams.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ids = process.argv.slice(2).filter(a => !a.endsWith('.js') && !a.startsWith('--'));
const BL = { REFS: {}, addRefs() {} };
vm.runInNewContext(readFileSync(decodeURIComponent(file), 'utf8'), { window: { BL }, Math, console });
const P = BL.beams.PHOTON, T = BL.beams.targets, make = BL.beams.makePhoton;

export function rows(m, t, kinds) {
  const out = [], I = r => r[r.length - 1] === 'info';
  const add = (kind, label, model, pub, tol, rel) => { if (!kinds || kinds.includes(kind)) out.push({ kind, label, model, pub, res: rel ? (model / pub - 1) * 100 / tol : (model - pub) / tol }); };
  for (const r of (t.dm || []).filter(r => !I(r))) add('dm', 'dmax s=' + r[0], m.dmax(r[0]), r[2], r[5]);
  for (const r of (t.pdd || []).filter(r => !I(r))) add('pdd', 'pdd z=' + r[0] + ' s=' + r[1], m.pdd(r[0], r[1], r[2]), r[3], r[6]);
  for (const r of (t.tpr || []).filter(r => !I(r))) add('tpr', 'TPR20,10', m.tpr(20, 10), r[0], r[3]);
  for (const r of (t.tmr || []).filter(r => !I(r))) add('tmr', 'TMR s=' + r[0] + ' z=' + r[1], m.tpr(r[1], r[0]) / m.tpr(m.dmax(r[0]), r[0]), r[2], r[5]);
  for (const r of (t.of || []).filter(r => !I(r))) { const s = r[0], z = r[1], f = r[2]; const v = z === 'max' ? m.scp(s) : m.dose(0, 0, z, { fx: s, ssd: f }) / m.dose(0, 0, z, { fx: 10, ssd: f }); add('of', 'OF s=' + s + ' z=' + z, v, r[3], r[6], true); }
  for (const r of (t.pen || []).filter(r => !I(r))) add('pen', 'pen fs=' + r[0] + ' d=' + r[1], m.penumbra(r[1], r[0]), r[2], r[5]);
  for (const r of (t.oar || []).filter(r => !I(r))) add('oar', 'oar r=' + r[0], m.oar(r[0], m.dmax(r[2]), r[2], 100), r[3], r[6]);
  // oar2 (used by tools/bm_fit_machines.mjs): [x, depth, fs at the isocentre, ssd, value, cite, read, tol, note]
  for (const r of (t.oar2 || []).filter(r => !I(r))) add('oar', 'oar r=' + r[0] + ' d=' + r[1] + ' ssd=' + r[3], m.oar(r[0], r[1], r[2], r[3]), r[4], r[7]);
  return out;
}
export function nm(f, x0, steps, iters) {
  const n = x0.length; let S = [x0.slice()]; for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += steps[i]; S.push(x); }
  let F = S.map(f);
  for (let it = 0; it < iters; it++) {
    const ord = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); S = ord.map(i => S[i]); F = ord.map(i => F[i]);
    const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
    const pt = k => c.map((v, j) => v + k * (S[n][j] - v)), xr = pt(-1), fr = f(xr);
    if (fr < F[0]) { const xe = pt(-2), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
    else { const xc = pt(fr < F[n] ? -0.5 : 0.5), fc = f(xc); if (fc < Math.min(fr, F[n])) { S[n] = xc; F[n] = fc; } else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); F[i] = f(S[i]); } }
    if (Math.abs(F[n] - F[0]) < 1e-10) break;
  }
  const b = F.indexOf(Math.min(...F)); return { x: S[b], f: F[b] };
}
const BND = { mu: [0.01, 0.09], nu: [-1.5e-4, 3e-4], ka: [0.55, 1.6], kz: [0, 0.3], pb: [1, 2.6], lam1: [0.05, 2.5], c10: [0.03, 0.9], kc: [0, 1.2], k1: [-0.05, 0.25], k2: [-0.05, 0.05], so: [0.03, 1.5], lamC: [0.2, 1.5],
  H: [0, 0.2], r0: [2, 20], p: [0.8, 4], c: [4, 80], q: [0.3, 3], kr: [0.5, 2], pa: [1, 400], pb: [0, 6], pc: [-0.02, 0.1], kd0: [0, 6], kd1: [0, 0.4], fp: [0.8, 3] };
export function fitStage(base, names, kinds, t, extraPen) {
  const get = (p, n) => (n in p ? p[n] : p.horn && n in p.horn ? p.horn[n] : p.fff && n in p.fff ? p.fff[n] : p.pen && n.startsWith('pen_') ? p.pen[n.slice(4)] : undefined);
  const set = (p, n, v) => { if (n in p) p[n] = v; else if (p.horn && n in p.horn) p.horn[n] = v; else if (p.fff && n in p.fff) p.fff[n] = v; else if (n.startsWith('pen_')) p.pen[n.slice(4)] = v; };
  const clone = p => JSON.parse(JSON.stringify(p));
  const key = n => (n.startsWith('pen_') ? { a: 'pa', b: 'pb', c: 'pc', kd0: 'kd0', kd1: 'kd1' }[n.slice(4)] : n);
  const x0 = names.map(n => get(base, n)), steps = x0.map((v, i) => Math.max(Math.abs(v) * 0.15, 0.01));
  const cost = x => {
    const p = clone(base); let pen = 0;
    names.forEach((n, i) => { const b = BND[key(n)]; let v = x[i]; if (b) { if (v < b[0]) { pen += 1e3 * (b[0] - v) ** 2 / (b[1] - b[0]) ** 2 + 1; v = b[0]; } if (v > b[1]) { pen += 1e3 * (v - b[1]) ** 2 / (b[1] - b[0]) ** 2 + 1; v = b[1]; } } set(p, n, v); });
    let m; try { m = make(p); } catch (e) { return 1e9; }
    let s = 0; for (const r of rows(m, t, kinds)) if (isFinite(r.res)) s += Math.min(r.res * r.res, 50); else s += 1e4;
    s += 10 * Math.log(p.ka / 0.95) ** 2;
    return s + pen + (extraPen ? extraPen(p, m) : 0);
  };
  const r = nm(cost, x0, steps, 600); const p = clone(base); names.forEach((n, i) => { const b = BND[key(n)]; let v = r.x[i]; if (b) v = Math.min(b[1], Math.max(b[0], v)); set(p, n, v); });
  return p;
}
export const STAGES = {
  x6: [[['mu', 'nu', 'ka'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'kc'], ['dm', 'pdd'], 'bu'], [['k1', 'so', 'kz'], ['of', 'pdd'], 'of'], [['pen_a', 'pen_b', 'pen_kd0', 'pen_kd1'], ['pen'], 'pen']],
  x6fff: [[['mu', 'nu', 'ka'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'kc'], ['dm', 'pdd'], 'bu'], [['k1', 'so', 'kz'], ['of', 'pdd'], 'of'], [['pen_a', 'pen_b', 'pen_c'], ['pen'], 'pen'], [['kr'], ['oar'], 'oar']],
  // so and kz (source size) of x10 are held: no target of this beam is a field under 6 x 6 cm, so nothing here can find them
  x10: [[['mu', 'nu', 'ka'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'kc'], ['dm', 'pdd'], 'bu'], [['k1'], ['of', 'pdd'], 'of'], [['H', 'r0', 'p'], ['oar'], 'oar']],
  x10fff: [[['mu', 'nu', 'ka'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'kc'], ['dm', 'pdd'], 'bu'], [['k1', 'so', 'kz'], ['of', 'pdd'], 'of'], [['pen_a', 'pen_b', 'pen_c'], ['pen'], 'pen'], [['c', 'p', 'q'], ['oar'], 'oar']],
  x15: [[['mu', 'nu', 'ka'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'kc'], ['dm', 'pdd'], 'bu'], [['k1', 'so', 'kz'], ['of', 'pdd'], 'of'], [['pen_a', 'pen_b', 'pen_kd0', 'pen_kd1'], ['pen'], 'pen']],
  x18: [[['mu', 'nu', 'ka'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'kc'], ['dm', 'pdd'], 'bu'], [['k1', 'so', 'kz'], ['of', 'pdd'], 'of']],
  co60: [[['mu', 'nu', 'ka'], ['pdd', 'tmr'], 'att'], [['lam1', 'c10'], ['dm', 'pdd'], 'bu']],
  x7mrl: [[['mu', 'nu'], ['pdd', 'tpr'], 'att'], [['lam1', 'c10', 'pb'], ['dm', 'pdd'], 'bu']],
};
const result = {};
if (process.argv[1] && process.argv[1].endsWith('bm_fit_models.mjs')) {
  for (const id of Object.keys(P)) {
    if (ids.length && !ids.includes(id)) continue;
    let p = JSON.parse(JSON.stringify(P[id])); const t = T[id], t0 = performance.now();
    for (let rep = 0; rep < 2; rep++) for (const [names, kinds] of STAGES[id]) p = fitStage(p, names, kinds, t);
    const m = make(p), rs = rows(m, t);
    console.log('== ' + id + '  (' + Math.round((performance.now() - t0) / 1000) + ' s)');
    console.log(JSON.stringify(p));
    const worst = rs.filter(r => r.kind !== 'tpr').sort((a, b) => Math.abs(b.res) - Math.abs(a.res)).slice(0, 6);
    console.log('   rows ' + rs.length + ', rms residual (units of tolerance) ' + Math.sqrt(rs.reduce((s, r) => s + r.res * r.res, 0) / rs.length).toFixed(2) + '; worst: ' + worst.map(r => r.label + ' ' + r.model.toFixed(3) + ' vs ' + r.pub + ' (' + r.res.toFixed(1) + ')').join('; '));
    console.log('   TPR20,10 of the model curve ' + m.tpr(20, 10).toFixed(4) + ', PDD10 ' + m.pdd(10, 10, 100).toFixed(2) + ', dmax10 ' + m.dmax(10).toFixed(3) + ', PDD5 ' + m.pdd(5, 10, 100).toFixed(2) + ', PDD20 ' + m.pdd(20, 10, 100).toFixed(2));
    result[id] = p;
  }
  if (process.argv.includes('--write') && !ids.length) {
    const r5 = (k, v) => (typeof v === 'number' ? +v.toPrecision(5) : v);
    const body = Object.keys(result).map(id => '    ' + id + ': ' + JSON.stringify(result[id], r5).replace(/"([a-zA-Z0-9]+)":/g, '$1:').replace(/,/g, ', ').replace(/"/g, "'")).join(',\n');
    const src = readFileSync(decodeURIComponent(file), 'utf8'), a = src.indexOf('// BEGIN PHOTON PARAMS'), b = src.indexOf('// END PHOTON PARAMS');
    const head = src.slice(0, src.indexOf('\n', a) + 1), tail = src.slice(b);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(decodeURIComponent(file), head + '  const PHOTON = {\n' + body + ',\n  };\n  ' + tail);
    console.log('parameters written to ' + decodeURIComponent(file));
  }
}
