// Reference numbers for the second catalogue of bench experiments (src/mods/scenes2.js): each scene is run in Node,
// in independent replicates, and the figures quoted in its guide are printed with their standard errors.
//   node tools/sc2_truth.mjs <scene id> [histories per variant]
// Every figure is the bench's own: the same scene, the same instruments and the same engine the page uses.
globalThis.window = globalThis;
await import('../src/engine.js');
const B = globalThis.BeamEngine;
const sig = (x, n) => Number(x).toPrecision(n || 3);
window.BL = { B, views: {}, h() {}, fmt: { sig, fix: (x, d) => Number(x).toFixed(d), int: x => String(Math.round(x)), pct: x => (100 * x).toFixed(2) + '%' }, store: { get: (k, d) => d, set() {} } };
await import('../src/spectra.js');
await import('../src/bench.js');
await import('../src/labs.js');
try { await import('../src/linac.js'); } catch (e) { console.log('linac.js did not load here: ' + e.message); }
const BL = window.BL, bench = BL.bench, M = BL.metrics;
BL.addScene = s => { const i = BL.SCENES.findIndex(x => x.id === s.id); if (i >= 0) BL.SCENES[i] = s; else BL.SCENES.push(s); return s; };
await import('../src/mods/scenes2.js');

const f = (x, d = 3) => Number(x).toFixed(d);
const REPS = 4;
// mean and standard error of a list of replicate values
const agg = a => { const n = a.length, m = a.reduce((s, x) => s + x, 0) / n, v = a.reduce((s, x) => s + (x - m) * (x - m), 0) / Math.max(1, n - 1); return { m, se: Math.sqrt(v / n) }; };
const rat = (a, b) => { const m = a.m / b.m; return { m, se: Math.abs(m) * Math.sqrt((a.se / a.m) ** 2 + (b.se / b.m) ** 2) }; };
const fm = (a, d = 3) => f(a.m, d) + ' +- ' + f(a.se, d);
let seedBase = 100;
// Run a scene variant in replicates; g(bench) returns an object of numbers; the result is an object of {m, se}.
function meas(id, variant, n, g, patch, reps = REPS) {
  const out = {}, rows = [], t0 = performance.now();
  for (let r = 0; r < reps; r++) {
    const sc = BL.resolveScene(BL.sceneById(id), variant);
    bench.load(patch ? Object.assign({}, sc, { source: Object.assign({}, sc.source, patch.source || {}), ops: (sc.ops || []).concat(patch.ops || []) }) : sc);
    B.seed(seedBase++); B.run(bench.W, bench.beams, Math.round(n / reps));
    rows.push(g(bench));
  }
  for (const k of Object.keys(rows[0])) out[k] = agg(rows.map(r => r[k]));
  out._s = ((performance.now() - t0) / 1000).toFixed(0) + ' s, ' + Math.round(n / ((performance.now() - t0) / 1000)) + ' hist/s';
  return out;
}
const avg = (pts, a, b) => { let s = 0, k = 0; for (const p of pts) if (p[0] >= a && p[0] < b && isFinite(p[1])) { s += p[1]; k++; } return k ? s / k : NaN; };
const dcur = b => b.depthCurve().dose;
const win = (id, wins) => b => { const c = dcur(b), o = {}; for (const w of wins) o[w[0] + '-' + w[1]] = avg(c, w[0], w[1]); return o; };
const peakOf = b => { const c = dcur(b), pk = M.peak(c); return pk; };
const nid = process.argv[2], N = process.argv[3] ? +process.argv[3] : 0;
const P = (s) => console.log(s);

async function main() {
  if (nid === 'lung-field') {
    const wins = [[3, 3.8], [3.8, 4.2], [4.2, 4.8], [4.8, 5.8], [8.5, 9.5], [13, 13.8], [14, 14.4], [14.4, 15], [15.5, 16.5]];
    const gw = b => { const c = dcur(b), o = {}; for (const w of wins) o[w[0] + '-' + w[1]] = avg(c, w[0], w[1]); const pk = M.peak(c); o.pkv = pk.v; return o; };
    for (const spec of [null, 'mv18']) for (const w of ['wide', 'narrow']) {
      const ref = w === 'wide' ? 'wideref' : 'narref', patch = spec ? { source: { spec } } : null;
      const a = meas(id0(), w, N || 1500000, gw, patch), r = meas(id0(), ref, N || 1500000, gw, patch);
      P(`lung-field ${spec || 'mv6'} ${w}: ratio lung/water at depth windows (${a._s})`);
      for (const k of Object.keys(a)) if (k[0] !== '_' && k !== 'pkv') P(`   ${k}: ${fm(rat(a[k], r[k]), 3)}   (lung ${f(a[k].m, 4)}, water ${f(r[k].m, 4)})`);
      P(`   water-only max ${fm(r.pkv, 4)}; lung centre as % of that max: ${f(100 * a['8.5-9.5'].m / r.pkv.m, 1)}; water at the same depth as % of its max: ${f(100 * r['8.5-9.5'].m / r.pkv.m, 1)}`);
    }
  } else if (nid === 'bone-slab') {
    const wins = [[3, 4], [4.4, 4.7], [4.7, 5], [5, 5.3], [5.3, 5.8], [6, 7], [7.5, 7.8], [8, 8.2], [8.2, 8.5], [8.5, 9], [10, 11]];
    const a = meas(id0(), 'bone', N || 4000000, win(0, wins)), r = meas(id0(), 'water', N || 4000000, win(0, wins));
    P(`bone-slab (${a._s})`); for (const k of Object.keys(a)) if (k[0] !== '_') P(`   ${k}: bone/water ${fm(rat(a[k], r[k]), 3)}`);
  } else if (nid === 'air-cavity') {
    const wins = [[3, 3.8], [3.7, 3.95], [4.1, 4.5], [4.9, 5.1], [5.5, 5.9], [6.05, 6.2], [6.2, 6.5], [6.5, 7], [7, 7.5], [7.5, 8.2], [9, 10]];
    const a = meas(id0(), 'air', N || 4000000, win(0, wins)), r = meas(id0(), 'water', N || 4000000, win(0, wins));
    P(`air-cavity (${a._s})`); for (const k of Object.keys(a)) if (k[0] !== '_') P(`   ${k}: air/water ${fm(rat(a[k], r[k]), 3)}`);
  } else if (nid === 'metal-implant') {
    const wins = [[4, 4.5], [5, 5.6], [5.6, 5.9], [5.9, 6], [7.5, 7.7], [7.7, 8], [8, 8.5], [9, 10], [11, 13]];
    const r = meas(id0(), 'none', N || 4000000, win(0, wins));
    for (const v of ['iron', 'lead']) { const a = meas(id0(), v, N || 4000000, win(0, wins)); P(`metal-implant ${v} (${a._s})`); for (const k of Object.keys(a)) if (k[0] !== '_') P(`   ${k}: implant/none ${fm(rat(a[k], r[k]), 3)}`); }
  } else if (nid === 'spoiler') {
    for (const v of ['none', 'pb', 'al', 'pmma']) {
      const a = meas(id0(), v, N || 4000000, b => { const c = dcur(b), pk = M.peak(c), s = M.smooth(c); return { surf: 100 * avg(c, 0, 0.2) / pk.v, d01: 100 * M.at(s, 0.1) / pk.v, d05: 100 * M.at(s, 0.5) / pk.v, d15: 100 * M.at(s, 1.5) / pk.v, dmax: pk.x, pkv: pk.v }; });
      P(`spoiler ${v}: surface(0-2mm) ${fm(a.surf, 1)} %, at 1 mm ${fm(a.d01, 1)}, at 5 mm ${fm(a.d05, 1)}, at 15 mm ${fm(a.d15, 1)}, dmax ${fm(a.dmax, 2)} cm, max ${fm(a.pkv, 4)}  (${a._s})`);
    }
  } else if (nid === 'exit-dose') {
    const wins = [[10, 10.2], [14, 14.2], [14.5, 14.6], [14.7, 14.8], [14.8, 14.9], [14.9, 15]];
    const r = meas(id0(), 'water', N || 4000000, win(0, wins));
    for (const v of ['air', 'pmma', 'lead']) { const a = meas(id0(), v, N || 4000000, win(0, wins)); P(`exit-dose ${v} behind: ratio to water behind (${a._s})`); for (const k of Object.keys(a)) if (k[0] !== '_') P(`   ${k}: ${fm(rat(a[k], r[k]), 3)}`); }
    P('   water-behind curve: ' + Object.keys(r).filter(k => k[0] !== '_').map(k => k + '=' + f(100 * r[k].m / r['10-10.2'].m, 1)).join('  ') + ' (% of dose at 10 cm)');
  } else if (nid === 'oblique' || nid === 'bolus-photon') {
    const vars = nid === 'oblique' ? ['a0', 'a30', 'a60', 'a75'] : ['b0', 'b5', 'b10', 'b15'];
    for (const v of vars) {
      const a = meas(id0(), v, N || 3000000, b => { const c = dcur(b), pk = M.peak(c); return { s1: 100 * avg(c, 0, 0.05) / pk.v, s2: 100 * avg(c, 0, 0.1) / pk.v, d05: 100 * avg(c, 0.45, 0.55) / pk.v, dmax: pk.x, pkv: pk.v }; });
      P(`${nid} ${v}: first 0.5 mm ${fm(a.s1, 1)} %, first 1 mm ${fm(a.s2, 1)} %, at 5 mm ${fm(a.d05, 1)} %, dmax ${fm(a.dmax, 2)} cm, max ${fm(a.pkv, 4)}  (${a._s})`);
    }
  } else if (nid === 'e-oblique' || nid === 'e-bolus') {
    const vars = nid === 'e-oblique' ? ['a0', 'a30', 'a45', 'a60'] : ['b0', 'b10', 'b20', 'b30'];
    for (const v of vars) {
      const a = meas(id0(), v, N || 400000, b => { const c = dcur(b), pk = M.peak(c); return { dmax: pk.x, r90: M.fall(c, 0.9, pk), r80: M.fall(c, 0.8, pk), r50: M.fall(c, 0.5, pk), rp: M.practicalRange(c), surf: 100 * c[0][1] / pk.v, pkv: pk.v }; });
      P(`${nid} ${v}: dmax ${fm(a.dmax, 2)}, R90 ${fm(a.r90, 2)}, R80 ${fm(a.r80, 2)}, R50 ${fm(a.r50, 2)}, Rp ${fm(a.rp, 2)}, surface ${fm(a.surf, 1)} %, max ${fm(a.pkv, 4)}  (${a._s})`);
    }
  } else if (nid === 'e-hetero') {
    const ws = []; for (let y = 3; y < 13; y += 0.5) ws.push([y, y + 0.5]);
    const prof = b => { const p = b.lateralProfile(), o = {}; for (const w of ws) o[w[0]] = avg(p, w[0], w[1]); return o; };
    const r = meas(id0(), 'none', N || 800000, prof);
    for (const v of ['bone', 'air']) { const a = meas(id0(), v, N || 800000, prof); P(`e-hetero ${v}: dose at 3.5 cm depth against water only, by lateral position (edge of the inhomogeneity at y = 8) (${a._s})`);
      P('   ' + ws.map(w => w[0] + ':' + f(rat(a[w[0]], r[w[0]]).m, 3)).join('  ')); }
    P('   water-only profile (relative to its y 5-6 value): ' + ws.map(w => w[0] + ':' + f(r[w[0]].m / r[5].m, 3)).join('  '));
  } else if (nid === 'e-cutout') {
    for (const v of ['open', 'pb3', 'pb6', 'pb10']) {
      const a = meas(id0(), v, N || 800000, b => { const p = b.lateralProfile(), fl = M.field(p); const c = dcur(b), pk = M.peak(c); return { cen: fl ? fl.central : NaN, w: fl ? fl.width : NaN, penL: fl ? fl.penL * 10 : NaN, penR: fl ? fl.penR * 10 : NaN, und: avg(p, 1.5, 3.5), und2: avg(p, 12.5, 14.5), dmax: pk.x, r90: M.fall(c, 0.9, pk) }; });
      P(`e-cutout ${v}: central ${fm(a.cen, 4)}, width ${fm(a.w, 2)} cm, penumbra ${fm(a.penL, 1)} / ${fm(a.penR, 1)} mm, under the lead / central ${fm(rat(a.und, a.cen), 4)} and ${fm(rat(a.und2, a.cen), 4)}, dmax ${fm(a.dmax, 2)}, R90 ${fm(a.r90, 2)}  (${a._s})`);
    }
  } else if (nid === 'e-shield') {
    for (const v of ['lead', 'backed', 'none']) {
      const a = meas(id0(), v, N || 1500000, b => { const g = k => b.regionReading(k).dose; return { r1: g(1), r2: g(2), r3: g(3), r4: g(4) }; });
      P(`e-shield ${v}: front/open ${fm(rat(a.r1, a.r3), 3)}, behind/open-behind ${fm(rat(a.r2, a.r4), 4)}, doses (pGy/particle) front ${f(a.r1.m, 4)} behind ${f(a.r2.m, 5)} open ${f(a.r3.m, 4)} open-behind ${f(a.r4.m, 4)}  (${a._s})`);
    }
  } else if (nid === 'e-small') {
    let ref = null;
    for (const v of ['w12', 'w6', 'w3', 'w2', 'w1']) {
      const w = +v.slice(1);
      const a = meas(id0(), v, N || 600000, b => { const c = dcur(b), pk = M.peak(c); return { dmax: pk.x, r90: M.fall(c, 0.9, pk), r50: M.fall(c, 0.5, pk), surf: 100 * c[0][1] / pk.v, out: pk.v * w }; });
      if (!ref) ref = a.out;
      P(`e-small ${v}: dmax ${fm(a.dmax, 2)}, R90 ${fm(a.r90, 2)}, R50 ${fm(a.r50, 2)}, surface ${fm(a.surf, 0)} %, axis dose at the maximum per unit fluence, against the 12 cm field: ${fm(rat(a.out, ref), 3)}  (${a._s})`);
    }
  } else if (nid === 'kv-bone') {
    for (const v of ['e60', 'e100', 'e300']) {
      const a = meas(id0(), v, N || 1500000, b => ({ bone: b.regionReading(1).dose, wat: b.regionReading(2).dose }));
      P(`kv-bone ${v}: bone/water ${fm(rat(a.bone, a.wat), 3)}  (bone ${f(a.bone.m, 4)}, water ${f(a.wat.m, 4)} pGy/particle) (${a._s})`);
    }
  } else if (nid === 'kv-lead') {
    const mu = B.MATS[BL.ID.lead].muRho(0.1) * 11.35;
    const r0 = meas(id0(), 'none', N || 1500000, b => ({ o: b.regionReading(1).dose, u: b.regionReading(2).dose }));
    P(`kv-lead none: under/open ${fm(rat(r0.u, r0.o), 3)}  (${r0._s})`);
    for (const [v, t] of [['pb025', 0.025], ['pb05', 0.05], ['pb10', 0.1]]) {
      const a = meas(id0(), v, N || 1500000, b => ({ o: b.regionReading(1).dose, u: b.regionReading(2).dose }));
      P(`kv-lead ${v}: under/open ${fm(rat(a.u, a.o), 5)}  (primary only: exp(-mu t) = ${sig(Math.exp(-mu * t), 3)}, mu ${f(mu, 1)} /cm)  (${a._s})`);
    }
  } else if (nid === 'kv-depth') {
    for (const v of ['e50', 'e100', 'e250']) {
      const a = meas(id0(), v, N || 2000000, b => { const c = dcur(b), pk = M.peak(c), s = M.smooth(c), at = d => 100 * M.at(s, d) / pk.v; return { dmax: pk.x, d1: at(1), d3: at(3), d6: at(6), d10: at(10), h50: M.fall(c, 0.5, pk), h25: M.fall(c, 0.25, pk) }; });
      P(`kv-depth ${v}: dmax ${fm(a.dmax, 2)}, % at 1/3/6/10 cm ${fm(a.d1, 1)} / ${fm(a.d3, 1)} / ${fm(a.d6, 1)} / ${fm(a.d10, 1)}, 50% at ${fm(a.h50, 2)} cm, 25% at ${fm(a.h25, 2)} cm (${a._s})`);
    }
  } else if (nid === 'kv-backscatter') {
    for (const E of [0.06, 0.1, 0.2]) {
      const a = meas(id0(), 'phantom', N || 2000000, b => ({ d: b.regionReading(1).dose }), { source: { E } }), r = meas(id0(), 'air', N || 2000000, b => ({ d: b.regionReading(1).dose }), { source: { E } });
      P(`kv-backscatter ${E} MeV: phantom/air ${fm(rat(a.d, r.d), 3)}  (${a._s})`);
    }
  } else if (nid === 'penumbra') {
    for (const v of ['point', 's1', 's3', 's3n']) {
      for (const x of [1.5, 10]) {
        const a = meas(id0(), v, N || 3000000, b => { b.profileX = x; const fl = M.field(b.lateralProfile()); return { w: fl.width, pl: fl.penL * 10, pr: fl.penR * 10 }; });
        P(`penumbra ${v} at depth ${x}: width ${fm(a.w, 2)} cm, penumbra ${fm(a.pl, 1)} / ${fm(a.pr, 1)} mm  (${a._s})`);
      }
    }
  } else if (nid === 'block') {
    for (const v of ['open', 'pb3', 'pb5', 'pb7']) {
      const a = meas(id0(), v, N || 4000000, b => ({ r1: b.regionReading(1).dose, r2: b.regionReading(2).dose, r3: b.regionReading(3).dose, r4: b.regionReading(4).dose }));
      P(`block ${v}: shallow under/open ${fm(rat(a.r2, a.r1), 4)}, deep under/open ${fm(rat(a.r4, a.r3), 4)}  (${a._s})`);
    }
  } else if (nid === 'compensator') {
    for (const v of ['none', 'cu1', 'cu2', 'cu3', 'cu4']) {
      const a = meas(id0(), v, N || 4000000, b => ({ r1: b.regionReading(1).dose, r2: b.regionReading(2).dose }));
      P(`compensator ${v}: thin side / full side ${fm(rat(a.r2, a.r1), 3)}  (${a._s})`);
    }
  } else if (nid === 'tray-magnet') {
    for (const v of ['open', 'tray', 'sweep']) {
      const a = meas(id0(), v, N || 4000000, b => { const c = dcur(b), pk = M.peak(c); return { s1: 100 * avg(c, 0, 0.1) / pk.v, s2: 100 * avg(c, 0, 0.2) / pk.v, dmax: pk.x, d05: 100 * avg(c, 0.45, 0.55) / pk.v }; });
      P(`tray-magnet ${v}: first 1 mm ${fm(a.s1, 2)} %, first 2 mm ${fm(a.s2, 2)} %, at 5 mm ${fm(a.d05, 1)} %, dmax ${fm(a.dmax, 2)} (${a._s})`);
    }
  } else if (nid === 'head-flat') {
    for (const v of ['ff', 'fff']) {
      const a = meas(id0(), v, N || 800000, b => {
        const W = b.W, pts = []; for (let iy = 0; iy < W.ny; iy++) { let e = 0; for (let ix = 0; ix < W.nx; ix++) e += W.colE[iy * W.nx + ix]; pts.push([(iy + 0.5) * W.h, e]); }
        const sm = [], step = 5; for (let i = 0; i + step <= pts.length; i += step) { let s = 0; for (let j = 0; j < step; j++) s += pts[i + j][1]; sm.push([pts[i][0] + 0.2, s / step]); }
        const fl = M.field(sm), on = b.collectorSpectrum(4), off = b.collectorSpectrum(5);
        return { w: fl ? fl.width * 100 / 37.4 : NaN, flat: fl ? 100 * fl.flat : NaN, eOn: on.meanPhoton, eOff: off.meanPhoton, nOn: on.nPhoton, nOff: off.nPhoton, cen: fl ? fl.central : NaN };
      }, null, 2);
      P(`head-flat ${v}: width at 100 cm ${fm(a.w, 1)} cm, flatness ${fm(a.flat, 1)} %, mean photon energy on axis ${fm(a.eOn, 2)} (n ${f(a.nOn.m, 0)}), off axis ${fm(a.eOff, 2)} (n ${f(a.nOff.m, 0)}), central fluence ${sig(a.cen.m, 3)} (${a._s})`);
    }
  } else if (nid === 'buildup-cap') {
    for (const spec of ['mv6', 'co60']) {
      let ref = null; const rows = [];
      for (const v of ['c0', 'c01', 'c03', 'c06', 'c1', 'c15', 'c25']) {
        const a = meas(id0(), v, N || 6000000, b => ({ d: b.regionReading(1).dose }), { source: { spec } });
        rows.push([v, a.d]); P(`buildup-cap ${spec} ${v}: detector dose ${fm(a.d, 5)} pGy/particle (${a._s})`);
      }
      const top = rows[rows.length - 1][1];
      P(`   ${spec} relative to the 25 mm cap: ` + rows.map(r => r[0] + ':' + f(rat(r[1], top).m, 3)).join('  '));
    }
  } else if (nid === 'pp-chamber') {
    const ts = { t1: 0.025, t2: 0.05, t4: 0.1, t8: 0.2, t16: 0.4 }; const rows = [];
    for (const v of Object.keys(ts)) {
      const a = meas(id0(), v, N || 8000000, b => { const c = dcur(b), pk = M.peak(c); return { d: b.regionReading(1).dose, pk: pk.v, first: c[0][1] }; });
      rows.push([ts[v], a]); P(`pp-chamber ${v} (${ts[v] * 10} mm): layer dose ${fm(a.d, 5)}, curve maximum ${fm(a.pk, 4)}, first cell ${fm(a.first, 5)}  (${a._s})`);
    }
    // straight line through the first three and through all, extrapolated to zero thickness
    const fit = k => { const x = rows.slice(0, k).map(r => r[0]), y = rows.slice(0, k).map(r => r[1].d.m); const n = x.length, sx = x.reduce((a, b) => a + b), sy = y.reduce((a, b) => a + b), sxx = x.reduce((a, b) => a + b * b, 0), sxy = x.reduce((a, b, i) => a + b * y[i], 0); const sl = (n * sxy - sx * sy) / (n * sxx - sx * sx); return (sy - sl * sx) / n; };
    P(`   extrapolation to zero thickness: line through 3 thinnest ${sig(fit(3), 4)}, through 4 ${sig(fit(4), 4)}, through all 5 ${sig(fit(5), 4)}; maximum of the curve ${sig(rows[0][1].pk.m, 4)}`);
  } else if (nid === 'diode') {
    for (const v of ['bare', 'cu2', 'w1']) {
      const a = meas(id0(), v, N || 5000000, b => ({ c: b.regionReading(1).dose, u: b.regionReading(2).dose, s: b.regionReading(3).dose }));
      P(`diode ${v}: chip / dose beside at 1.5 cm ${fm(rat(a.c, a.s), 3)}, dose under / beside ${fm(rat(a.u, a.s), 3)}  (${a._s})`);
    }
  } else if (nid === 'det-density') {
    const r = meas(id0(), 'water', N || 3000000, b => ({ d: b.regionReading(1).dose }));
    P(`det-density water: ${fm(r.d, 5)} pGy/particle (${r._s})`);
    for (const v of ['detector', 'al', 'crystal', 'w']) { const a = meas(id0(), v, N || 3000000, b => ({ d: b.regionReading(1).dose })); P(`det-density ${v}: dose in the detector volume / water ${fm(rat(a.d, r.d), 3)}  (${a._s})`); }
  } else if (nid === 'p-comp') {
    for (const v of ['open', 'upper', 'lower']) {
      const a = meas(id0(), v, N || 200000, b => { const c = dcur(b), pk = M.peak(c); return { pk: pk.x, r80: M.fall(c, 0.8, pk), r20: M.fall(c, 0.2, pk), pv: pk.v }; });
      P(`p-comp ${v}: band shows peak at ${fm(a.pk, 2)}, R80 ${fm(a.r80, 2)}, falls to 20 % at ${fm(a.r20, 2)}, peak value ${fm(a.pv, 3)} (${a._s})`);
    }
    for (const x of [14, 15, 16, 17]) { const a = meas(id0(), 'upper', N || 200000, b => { b.profileX = x; const p = b.lateralProfile(); return { lo: avg(p, 2, 5), hi: avg(p, 7.5, 10.5) }; }); P(`   upper at x ${x}: lower half ${fm(a.lo, 4)}, upper (compensated) half ${fm(a.hi, 4)}`); }
  } else if (nid === 'p-shifter') {
    for (const v of ['none', 'far', 'mid', 'near']) {
      const a = meas(id0(), v, N || 150000, b => { const c = dcur(b), pk = M.peak(c); b.profileX = pk.x + 20 - 0.3; const p = b.lateralProfile(), fl = M.field(p); return { pk: pk.x, r80: M.fall(c, 0.8, pk), fw: fl ? fl.width : NaN }; }, null, 2);
      P(`p-shifter ${v}: peak at depth ${fm(a.pk, 2)} cm, R80 ${fm(a.r80, 2)}, lateral width at half height at the peak ${fm(a.fw, 2)} cm  (${a._s})`);
    }
  } else if (nid === 'p-implant') {
    for (const v of ['none', 'iron']) {
      const a = meas(id0(), v, N || 200000, b => { const c = dcur(b), pk = M.peak(c); return { pk: pk.x, r80: M.fall(c, 0.8, pk), r20: M.fall(c, 0.2, pk), pv: pk.v, ent: avg(c, 1, 3) }; });
      P(`p-implant ${v}: axis peak at ${fm(a.pk, 2)}, R80 ${fm(a.r80, 2)}, 80-20 fall-off ${f(a.r20.m - a.r80.m, 2)} cm, peak / entrance ${fm(rat(a.pv, a.ent), 2)} (${a._s})`);
    }
    for (const x of [8, 9.5, 11, 14]) { const a = meas(id0(), 'iron', N || 200000, b => { b.profileX = x; const p = b.lateralProfile(); return { c: avg(p, 5.6, 6.9), o: avg(p, 1.5, 3) }; }); P(`   iron, profile at x ${x}: axis ${fm(a.c, 3)}, outside the shadow ${fm(a.o, 3)}, ratio ${fm(rat(a.c, a.o), 2)}`); }
  } else if (nid === 'scatter-angle') {
    for (const v of ['mv6', 'co60', 'e03']) {
      const a = meas(id0(), v, N || 3000000, b => { const o = {}; for (let r = 1; r <= 5; r++) { o['s' + r] = b.regionReading(r).share; o['e' + r] = b.collectorSpectrum(r).meanPhoton; } return o; });
      P(`scatter-angle ${v}: share of beam energy at 30/60/90/120/150 degrees (x 1e-4): ` + [1, 2, 3, 4, 5].map(r => f(a['s' + r].m * 1e4, 2) + '+-' + f(a['s' + r].se * 1e4, 2)).join('  ') + `;  mean photon energy MeV: ` + [1, 2, 3, 4, 5].map(r => f(a['e' + r].m, 3)).join('  ') + `  (${a._s})`);
    }
  } else if (nid === 'laminated') {
    for (const v of ['conc', 'feconc', 'concfe', 'fe']) {
      const a = meas(id0(), v, N || 3000000, b => { const r = b.regionReading(3), s = b.collectorSpectrum(3); return { sh: r.share, e: s.meanPhoton }; });
      P(`laminated ${v}: transmitted share ${sig(a.sh.m, 3)} +- ${sig(a.sh.se, 2)}, mean photon energy ${fm(a.e, 2)} MeV  (${a._s})`);
    }
  } else P('unknown scene ' + nid);
}
function id0() { return nid; }
await main();
process.exit(0);
