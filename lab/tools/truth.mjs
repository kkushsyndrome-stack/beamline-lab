// Reference answers for the assignments: the bench's own experiments run at high statistics, read with the same
// instruments the page uses. node tools/truth.mjs <scenario>
globalThis.window = globalThis;
await import('../src/engine.js');
const B = globalThis.BeamEngine;
const sig = (x, n) => Number(x).toPrecision(n || 3);
window.BL = { B, views: {}, h() {}, fmt: { sig, fix: (x, d) => Number(x).toFixed(d), int: x => String(Math.round(x)), pct: x => (100 * x).toFixed(2) + '%' }, store: { get: (k, d) => d, set() {} } };
for (const k of ['addStyle', 'addPresets', 'registerBenchPresets', 'clear', 'css', 'toast', 'go', 'save', 'addSection', 'addModule', 'addScene', 'alias']) if (!window.BL[k]) window.BL[k] = () => ''; /* stubs: the DOM-free bench loads without a page */
if (!window.BL.ui) window.BL.ui = { reduced: () => true };
if (!window.BL.s2) window.BL.s2 = new Proxy({}, { get: () => () => '' });
await import('../src/spectra.js');
await import('../src/bench.js');
await import('../src/labs.js');
const BL = window.BL, bench = BL.bench, M = BL.metrics, f = (x, d = 3) => Number(x).toFixed(d);
function run(sceneId, variant, patch, n, seed = 5) {
  const sc = BL.resolveScene(BL.sceneById(sceneId), variant);
  bench.load(Object.assign({}, sc, patch ? { source: Object.assign({}, sc.source, patch) } : {}));
  B.seed(seed); const t0 = performance.now();
  B.run(bench.W, bench.beams, n);
  return ((performance.now() - t0) / 1000).toFixed(0) + ' s';
}
const which = process.argv[2];
if (which === 'kerma') {
  for (const spec of ['co60', 'mv6', 'mv18']) {
    const t = run('kerma', null, { spec }, 5000000), c = bench.depthCurve(), pk = M.peak(c.dose);
    const band = (pts, a, b) => { let s = 0, k = 0; for (const p of pts) if (p[0] >= a && p[0] <= b) { s += p[1]; k++; } return s / k; };
    const d = band(c.dose, 9.5, 10.5), kc = band(c.kcol, 9.5, 10.5), k = band(c.kerma, 9.5, 10.5);
    console.log(`kerma ${spec}: dmax ${f(pk.x, 2)} cm, D/Kcol at 10 cm ${f(d / kc, 4)}, radiated share ${f(100 * (1 - kc / k), 2)}%, surface dose ${f(100 * c.dose[0][1] / pk.v, 1)}%  (${t})`);
  }
} else if (which === 'pdd') {
  for (const [spec, ssd] of [['mv6', 100], ['mv6', 80], ['mv18', 100], ['co60', 100]]) {
    const t = run('pdd', null, { spec, ssd }, 9000000), c = bench.depthCurve(), pk = M.peak(c.dose), s = M.smooth(c.dose), at = z => 100 * M.at(s, z) / pk.v;
    console.log(`pdd ${spec} SSD ${ssd}: dmax ${f(pk.x, 2)}, D5 ${f(at(5), 1)}, D10 ${f(at(10), 1)}, D20 ${f(at(20), 1)}, ratio ${f(at(20) / at(10), 4)}, TPR ${f(1.2661 * at(20) / at(10) - 0.0595, 3)}  (${t})`);
    if (spec === 'mv6' && ssd === 100) { const fld = M.field(bench.lateralProfile()); console.log(`   profile at 10 cm: width ${f(fld.width, 2)} cm, penumbra ${f(fld.penL * 10, 1)} / ${f(fld.penR * 10, 1)} mm`); }
  }
} else if (which === 'electron') {
  for (const E of [6, 9, 12, 20]) {
    const t = run('edepth', null, { E }, 400000), c = bench.depthCurve(), pk = M.peak(c.dose);
    console.log(`electrons ${E} MeV: R100 ${f(pk.x, 2)}, R90 ${f(M.fall(c.dose, 0.9, pk), 2)}, R80 ${f(M.fall(c.dose, 0.8, pk), 2)}, R50 ${f(M.fall(c.dose, 0.5, pk), 2)}, Rp ${f(M.practicalRange(c.dose), 2)}, surface ${f(100 * c.dose[0][1] / pk.v, 0)}%, 2.33 R50 = ${f(2.33 * M.fall(c.dose, 0.5, pk), 2)}  (${t})`);
  }
} else if (which === 'proton') {
  for (const E of [70, 150, 230]) { const t = run('bragg', null, { E }, 150000), c = bench.depthCurve(), pk = M.peak(c.dose); console.log(`protons ${E} MeV: peak ${f(pk.x, 2)}, R80 ${f(M.fall(c.dose, 0.8, pk), 2)}, fall-off ${f(M.fall(c.dose, 0.2, pk) - M.fall(c.dose, 0.8, pk), 2)} cm  (${t})`); }
  for (const v of ['none', 'bone', 'lung']) { const t = run('pinsert', v, null, 150000), c = bench.depthCurve(), pk = M.peak(c.dose); console.log(`insert ${v}: R80 ${f(M.fall(c.dose, 0.8, pk), 2)}  (${t})`); }
} else if (which === 'ere') {
  for (const v of ['b0', 'b035', 'b15']) {
    const t = run('ere', v, null, 8000000), c = bench.depthCurve(), s = c.dose;
    const band = (a, b) => { let x = 0, k = 0; for (const p of s) if (p[0] >= a && p[0] <= b) { x += p[1]; k++; } return x / k; };
    console.log(`ere ${v}: dose at 11.5-12 cm ${sig(band(11.5, 12), 4)}, at 9-10 cm ${sig(band(9, 10), 4)}, ratio ${f(band(11.5, 12) / band(9, 10), 3)}, just beyond the gap 17-17.5 cm ${sig(band(17, 17.5), 4)}  (${t})`);
  }
  for (const v of ['b0', 'b15']) { const t = run('bfield', v, null, 8000000), c = bench.depthCurve(), pk = M.peak(c.dose), fld = M.field(bench.lateralProfile()); console.log(`bfield ${v}: dmax ${f(pk.x, 2)} cm, profile centre ${f(fld.centre, 2)} cm, penumbra ${f(fld.penL * 10, 1)} / ${f(fld.penR * 10, 1)} mm  (${t})`); }
} else if (which === 'tvl') {
  for (const spec of ['mv6', 'mv18']) for (const v of ['t0', 't5', 't10', 't15', 't20', 't25', 't30']) { const t = run('tvl', v, { spec }, v === 't0' ? 300000 : 1500000), r = bench.regionReading(3); console.log(`tvl ${spec} ${v}: share ${sig(r.share, 4)} +- ${sig(100 * r.rel, 2)}%  (${t})`); }
} else if (which === 'atten') {
  for (const v of ['narrow', 'broad']) { const t = run('broad', v, null, 600000), r = bench.regionReading(3); console.log(`broad ${v}: share ${sig(r.share, 4)} +- ${sig(100 * r.rel, 2)}%  (${t})`); }
  const t = run('atten', null, null, 600000), r = bench.regionReading(3), mu = B.MATS[BL.ID.lead].muRho(0.662) * 11.35; console.log(`atten lead 1 cm 662 keV: share ${sig(r.share, 4)}, exp(-mu) = ${sig(Math.exp(-mu), 4)}, mu ${sig(mu, 4)} /cm, HVL ${sig(Math.LN2 / mu, 4)} cm  (${t})`);
}
if (which === 'head') {
  await import('../src/linac.js');
  for (const filter of [true, false]) {
    const sc = BL.headScene({ beam: 'mv6', filter, field: 20 });
    bench.load(sc); B.seed(9); const t0 = performance.now(); B.run(bench.W, bench.beams, 2500000);
    const W = bench.W, pts = [];
    for (let iy = 0; iy < W.ny; iy++) { let e = 0; for (let ix = 0; ix < W.nx; ix++) e += W.colE[iy * W.nx + ix]; pts.push([(iy + 0.5) * W.h, e]); }
    const step = 5, sm = []; for (let i = 0; i + step <= pts.length; i += step) { let s = 0; for (let j = 0; j < step; j++) s += pts[i + j][1]; sm.push([pts[i][0] + 0.2, s / step]); }
    const fld = M.field(sm), on = bench.collectorSpectrum(4), offA = bench.collectorSpectrum(5), r = bench.regionReading(3);
    console.log(`head filter ${filter}: width ${f(fld.width, 2)} cm (x ${f(100 / 37.4, 2)} = ${f(fld.width * 100 / 37.4, 1)} cm at 100), flatness ${f(100 * fld.flat, 1)}%, asym ${f(100 * fld.sym, 1)}%, mean E on axis ${f(on.meanPhoton, 2)} (${Math.round(on.nPhoton)} photons), off axis ${f(offA.meanPhoton, 2)}, share at plane ${sig(r.share, 3)}  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  }
} else if (which === 'spr') {
  for (const [spec, front] of [['co60', 1.5], ['mv6', 2.5], ['mv18', 5]]) {
    const hh = 0.025, len = front + 0.2 + 1.5;
    bench.load({ id: 'slab', grid: [Math.round(len / hh), 40, hh], fill: 'water', world: { mirrorY: true, fluReg: 2 }, autoRegions: false,
      ops: [['mat', 'air', front, front + 0.2, 0, 1], ['reg', 1, front, front + 0.2, 0, 1], ['reg', 2, front - 0.2, front, 0, 1], ['reg', 3, front + 0.2, front + 0.4, 0, 1]], source: { q: 0, spec, geom: 'parallel', y: 0.5, width: 1, x: 0.0001 } });
    B.seed(11); B.run(bench.W, bench.beams, 3000000);
    const g = bench.regionReading(1), a = bench.regionReading(2), b = bench.regionReading(3);
    console.log(`slab ${spec}: Dw/Dair ${f((a.dose + b.dose) / 2 / g.dose, 3)} +- ${f(100 * g.rel, 1)}%, Spencer-Attix ${f(bench.stoppingRatio('water', 'air', true), 4)}, Bragg-Gray ${f(bench.stoppingRatio('water', 'air', false), 4)}`);
  }
}
if (which === 'ere2') {
  const v = process.argv[3];
  const t = run('ere', v, null, 7000000), c = bench.depthCurve(), pk = M.peak(c.dose), s = M.smooth(c.dose);
  console.log(`ere2 ${v}: dmax ${f(pk.x, 2)}, dose at 11.75 cm ${f(100 * M.at(s, 11.75) / pk.v, 1)}% of max, at 9.5 cm ${f(100 * M.at(s, 9.5) / pk.v, 1)}%, at 5 cm ${f(100 * M.at(s, 5) / pk.v, 1)}%, at 17.25 cm ${f(100 * M.at(s, 17.25) / pk.v, 1)}%, at 20 cm ${f(100 * M.at(s, 20) / pk.v, 1)}%  (${t})`);
}
