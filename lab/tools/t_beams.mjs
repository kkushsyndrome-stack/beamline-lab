// Tests of the beam models in src/mods/a_beams.js.   node tools/t_beams.mjs [-v]
// 1 the check rows (published value against the model) agree within each row's stated tolerance, rows marked info excepted;
// 2 the shape of every curve: 100 at the maximum, no value above it, no kink at the maximum, tpr(10) = 1, oar(0) = 1 and symmetric,
//   scp(10) = 1, 1 cGy/MU at the calibration point, inverse square law at extended SSD, the magnetic-field asymmetry only in the 1.5 T beam;
// 3 no NaN or negative value on a grid of fields 1 to 40 cm, depths 0 to 35 cm and SSD 80 to 150 cm.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, verbose = process.argv.includes('-v');
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg); } else if (verbose) console.log('ok    ' + msg); };
const IDS = ['x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18', 'x7mrl', 'co60', 'e6', 'e9', 'e12', 'e16', 'e20'];
const list = BL.beams.list();
ok(list.length >= 13 && IDS.every(id => BL.beams.get(id)), 'all 13 models are registered (' + list.map(m => m.id).join(' ') + ')');
// ---- interface
const FIELDS = ['id', 'name', 'kind', 'fff', 'nominal', 'machine', 'sad', 'ssd0', 'B', 'matched', 'refs', 'quality', 'cal', 'check'];
const FUNCS = ['dmax', 'pdd', 'tpr', 'oar', 'scp', 'sc', 'sp', 'dose'];
for (const id of IDS) {
  const m = BL.beams.get(id);
  ok(FIELDS.every(f => m[f] !== undefined) && FUNCS.every(f => typeof m[f] === 'function'), id + ': interface complete');
  ok(m.oar.length >= 5, id + ': oar takes the axis argument');
  ok(typeof m.matched === 'string' && m.matched.length > 60 && !/stand-in/i.test(m.matched), id + ': matched text present');
  ok(m.refs.length > 0 && m.refs.every(k => BL.REFS[k] && BL.REFS[k].cite), id + ': every reference key has a citation');
  ok(m.check.length >= 5 && m.check.every(r => r.what && r.conditions && isFinite(r.published) && r.cite && BL.REFS[r.cite] && typeof r.read === 'boolean' && isFinite(r.tol) && typeof r.model === 'function'), id + ': ' + m.check.length + ' check rows, all well formed with a citation');
}
// ---- 1 the check rows
const worst = {};
for (const id of IDS) {
  const m = BL.beams.get(id); let w = { rel: 0 }, fails = 0, used = 0, info = 0, unread = 0;
  for (const r of m.check) {
    const v = +r.model(m), d = v - r.published;
    if (!isFinite(v)) { ok(false, id + ': model value is not a number for ' + r.what); continue; }
    if (r.info) { info++; continue; }
    used++; if (!r.read) unread++;
    const pass = r.bound === 'max' ? v <= r.published + 1e-9 : Math.abs(d) <= r.tol + 1e-9;
    if (!pass) { fails++; console.log('      ' + id + ': ' + r.what + ' | ' + r.conditions + ' | published ' + r.published + ', model ' + v.toFixed(3) + ', tolerance ' + r.tol); }
    const rel = Math.abs(d) / Math.max(1e-9, Math.abs(r.published)) * 100;
    if (r.bound !== 'max' && (rel > w.rel)) w = { rel: rel, what: r.what + ' (' + r.conditions + ')', pub: r.published, mod: v, unit: r.unit };
  }
  worst[id] = w; ok(fails === 0, id + ': ' + used + ' check rows within their tolerances (' + unread + ' typical or second-hand, ' + info + ' shown for information); largest relative difference ' + w.rel.toFixed(1) + '%');
}
if (verbose) for (const id of IDS) console.log('      worst ' + id + ': ' + worst[id].what + ' published ' + worst[id].pub + ' model ' + (worst[id].mod || 0).toFixed(3));
// ---- 2 shapes
const slope = (f, x, h) => (f(x + h) - f(x - h)) / (2 * h);
for (const id of IDS) {
  const m = BL.beams.get(id), el = m.kind === 'electron', fs = id === 'x7mrl' ? 10 * m.ssd0 / m.sad : 10;
  for (const s of el ? [4, 10, 15] : [3, 10, 25]) {
    const f = d => m.pdd(d, s, m.ssd0), dm = m.dmax(s);
    let mx = 0, at = 0; for (let d = 0; d <= 40; d += 0.01) { const v = f(d); if (v > mx) { mx = v; at = d; } }
    ok(Math.abs(f(dm) - 100) < 1e-4, id + ' ' + s + ' cm: pdd is 100 at dmax (' + f(dm).toFixed(5) + ' at ' + dm.toFixed(3) + ' cm)');
    ok(mx < 100 + 1e-3 && Math.abs(at - dm) < 0.03, id + ' ' + s + ' cm: nothing above 100 (maximum ' + mx.toFixed(4) + ' at ' + at.toFixed(2) + ' cm, dmax ' + dm.toFixed(2) + ')');
    // no kink at dmax: the second difference at dmax, taken with steps of 0.1, 0.05 and 0.025 cm, must settle (a kink makes it grow as the step shrinks);
    // and the slopes 0.02 cm to either side of dmax must be small
    const c2 = h => (f(dm + h) - 2 * f(dm) + f(dm - h)) / (h * h), c1 = c2(0.1), c2b = c2(0.05), c3 = c2(0.025);
    const sl = slope(f, dm - 0.02, 0.01), sr = slope(f, dm + 0.02, 0.01);
    if (dm < 0.05) ok(f(0.05) < f(0) && f(0.5) < f(0.05), id + ' ' + s + ' cm: for this small field the maximum has moved to the surface (dmax ' + dm.toFixed(3) + ' cm) and the curve falls from there');
    else ok(Math.abs(c2b / c1 - 1) < 0.35 && Math.abs(c3 / c2b - 1) < 0.25 && c1 < 0 && Math.abs(sl) < 4 && Math.abs(sr) < 4, id + ' ' + s + ' cm: smooth through dmax (curvature ' + c1.toFixed(1) + ', ' + c2b.toFixed(1) + ', ' + c3.toFixed(1) + ' %/cm2 for steps 0.1, 0.05, 0.025; slopes ' + sl.toFixed(2) + ' and ' + sr.toFixed(2) + ' %/cm)');
    let mono = true; for (let d = dm; d < dm + 8; d += 0.02) if (f(d + 0.02) > f(d) + 1e-6) { mono = false; break; }
    ok(mono, id + ' ' + s + ' cm: falls monotonically beyond dmax');
  }
  if (!el) { for (const s of [3, 10, 30]) ok(Math.abs(m.tpr(10, s) - 1) < 1e-12, id + ': tpr(10, ' + s + ') = 1'); }
  ok(Math.abs(m.scp(10) - 1) < 1e-9, id + ': scp(10) = 1');
  ok(Math.abs(m.dose(0, 0, m.cal.depth, { fx: 10, ssd: m.cal.ssd }) - 1) < 1e-4, id + ': 1 cGy/MU at the calibration point (' + m.dose(0, 0, m.cal.depth, { fx: 10, ssd: m.cal.ssd }).toFixed(6) + ')');
  ok(Math.abs(m.dose(0, 0, m.cal.depth, { fx: 10, fy: 10, ssd: m.cal.ssd }) - m.dose(0, 0, m.cal.depth, { fx: 10, ssd: m.cal.ssd })) < 1e-12, id + ': fy defaults to fx');
  for (const [d, s] of [[2, 10], [10, 10], [10, 25]]) {
    ok(Math.abs(m.oar(0, d, s, m.ssd0) - 1) < 1e-12 && Math.abs(m.oar(0, d, s, m.ssd0, 'y') - 1) < 1e-12, id + ': oar(0) = 1 at ' + d + ' cm, field ' + s);
    if (!m.B) { let asym = 0; for (let x = 0; x <= 25; x += 0.25) asym = Math.max(asym, Math.abs(m.oar(x, d, s, m.ssd0) - m.oar(-x, d, s, m.ssd0)), Math.abs(m.oar(x, d, s, m.ssd0, 'y') - m.oar(x, d, s, m.ssd0))); ok(asym < 1e-12, id + ': profile symmetric, and the same along x and y (B = 0), depth ' + d + ', field ' + s); }
  }
  // inverse square law at the depth of maximum, field defined at the isocentre distance
  const dmx = m.dmax(10), a = m.dose(0, 0, dmx, { fx: 10, ssd: m.ssd0 }), b = m.dose(0, 0, dmx, { fx: 10, ssd: m.ssd0 + 30 }), ratio = b / a, want = Math.pow((m.ssd0 + dmx) / (m.ssd0 + 30 + dmx), 2);
  ok(Math.abs(ratio / want - 1) < (el ? 0.04 : 0.025), id + ': inverse square law at +30 cm SSD (ratio ' + ratio.toFixed(4) + ', inverse square ' + want.toFixed(4) + ')');
  // physical order
  ok(m.pdd(0, 10, m.ssd0) < 100 && m.pdd(m.dmax(10) + 5, 10, m.ssd0) < 100, id + ': dose at the surface below the maximum');
  if (!el) { const t = [5, 10, 15, 20, 30].map(d => m.tpr(d, 10)); ok(t.every((v, i) => i === 0 || v < t[i - 1]), id + ': tpr falls with depth beyond 5 cm'); ok(m.scp(2) < m.scp(5) && m.scp(5) < 1 && m.scp(20) > 1 && m.scp(40) > m.scp(20), id + ': output factor rises with field size'); }
  else { ok(m.scp(2) < m.scp(4) && m.scp(4) <= m.scp(10) + 1e-9 && m.scp(2) > 0, id + ': electron output falls for fields below the lateral range'); ok(m.cutout(15, 6) > 0 && m.cutout(15, 6) <= 1.0001, id + ': cut-out factor'); }
}
// the magnetic-field beam is the only one with a shift and an asymmetry
{
  const m = BL.beams.get('x7mrl'), h = 10, f = m.ssd0;
  ok(m.oar(h + 0.1, 10, 2 * h * m.sad / (f + 10), f, 'x') !== m.oar(-h - 0.1, 10, 2 * h * m.sad / (f + 10), f, 'x'), 'x7mrl: crossline profile is not symmetric');
  let sy = 0; for (let x = 0; x <= 20; x += 0.25) sy = Math.max(sy, Math.abs(m.oar(x, 10, 20, f, 'y') - m.oar(-x, 10, 20, f, 'y')));
  ok(sy < 1e-12, 'x7mrl: inline profile is symmetric');
  const half = v => { let a = 12, b = 8; for (let i = 0; i < 60; i++) { const c = 0.5 * (a + b); if (v(c) > 0.5 * v(0)) b = c; else a = c; } return 0.5 * (a + b); };   // the 50% point beyond 8 cm
  const xr = half(x => m.oar(x, 10, 20, f, 'x')), xl = half(x => m.oar(-x, 10, 20, f, 'x')), cr = 0.5 * (xr - xl);
  ok(Math.abs(cr - m.shift(10)) < 0.02 && cr > 0.1 && cr < 0.2, 'x7mrl: the 50% centre of the crossline profile is shifted by ' + (10 * cr).toFixed(2) + ' mm (shift(10) = ' + (10 * m.shift(10)).toFixed(2) + ' mm)');
}
// ---- profiles of the other beams: horns fade with depth, FFF profiles fall off axis and flatten with depth, penumbra grows with depth
{
  const hn = BL.beams.get('x10'); ok(hn.oar(10, 2.3, 40, 100) > hn.oar(10, 20, 40, 100) && hn.oar(10, 2.3, 40, 100) > 1.03, 'x10: the horn is highest at dmax and fades with depth (' + hn.oar(10, 2.3, 40, 100).toFixed(3) + ' to ' + hn.oar(10, 20, 40, 100).toFixed(3) + ')');
  const ff = BL.beams.get('x10fff'); ok(ff.oar(5, 2.2, 40, 100) > ff.oar(10, 2.2, 40, 100) && ff.oar(10, 2.2, 40, 100) > ff.oar(15, 2.2, 40, 100) && ff.oar(10, 20, 40, 100) > ff.oar(10, 2.2, 40, 100), 'x10fff: falls off axis, flatter at depth');
  for (const id of ['x6', 'x6fff', 'x10', 'x15']) { const m = BL.beams.get(id); ok(m.penumbra(20, 10) > m.penumbra(5, 10) && m.penumbra(10, 40) > m.penumbra(10, 5), id + ': penumbra grows with depth and field size'); }
  { const m = BL.beams.get('co60'); ok(m.penumbra(20, 10) > m.penumbra(5, 10), 'co60: penumbra grows with depth'); }
  for (const id of ['x6', 'x15']) { const m = BL.beams.get(id); ok(m.oar(15, 10, 10, 100) < 0.05 && m.oar(15, 10, 10, 100) > 0.002, id + ': out-of-field dose is a small positive fraction (' + (100 * m.oar(15, 10, 10, 100)).toFixed(2) + '% at 15 cm off axis)'); }
  const e = BL.beams.get('e12'); ok(e.penumbra(4) > e.penumbra(1), 'e12: electron penumbra grows with depth'); ok(e.oar(0, 3, 10, 100) === 1 && e.oar(5.5, 3, 10, 100) < 0.5 && e.oar(2, 3, 10, 100) > 0.9, 'e12: profile of a 10 cm applicator');
  const rpt = id => BL.beams.rpTangent(BL.beams.get(id)); ok(['e6', 'e9', 'e12', 'e16', 'e20'].every(id => Math.abs(rpt(id) - BL.beams.get(id).quality.Rp) < 0.15), 'electrons: practical range from the tangent method matches the stated Rp');
}
// ---- 3 no NaN anywhere
{
  let cnt = 0, nan = 0, first = '';
  const chk = (v, what) => { cnt++; if (!isFinite(v) || v < 0) { nan++; if (!first) first = what + ' = ' + v; } };
  for (const m of list) {
    const el = m.kind === 'electron';
    for (const fs of [1, 2, 3, 5, 8, 10, 15, 20, 30, 40]) {
      chk(m.scp(fs), m.id + ' scp ' + fs); chk(m.sc(fs), m.id + ' sc ' + fs); chk(m.sp(fs), m.id + ' sp ' + fs); chk(m.dmax(fs), m.id + ' dmax ' + fs);
      for (const d of [0, 0.1, 0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 35]) {
        if (!el) { const t = m.tpr(d, fs); chk(t, m.id + ' tpr ' + d + ',' + fs); }
        for (const ssd of [80, 90, 100, 110, 125, 150]) {
          chk(m.pdd(d, fs, ssd), m.id + ' pdd ' + d + ',' + fs + ',' + ssd);
          for (const x of [0, 1, 4, 9, 16, 25]) { chk(m.oar(x, d, fs, ssd), m.id + ' oar'); chk(m.oar(x, d, fs, ssd, 'y'), m.id + ' oar y'); }
          chk(m.dose(0, 0, d, { fx: fs, ssd: ssd }), m.id + ' dose'); chk(m.dose(3, -2, d, { fx: fs, fy: Math.max(1, fs / 2), ssd: ssd }), m.id + ' dose rect');
        }
      }
    }
  }
  ok(nan === 0, 'no NaN or negative value on the grid (' + cnt + ' values' + (first ? '; first problem ' + first : '') + ')');
}
// ---- the default arguments do not throw
for (const m of list) { try { m.pdd(5); m.oar(1, 5); m.dose(0, 0, 5); m.tpr(10); ok(true, m.id + ': default arguments'); } catch (e) { ok(false, m.id + ': default arguments threw ' + e.message); } }
console.log((bad ? 'FAILED ' + bad : 'passed') + ': ' + n + ' checks');
process.exit(bad ? 1 : 0);
