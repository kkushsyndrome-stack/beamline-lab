// Tests of the named machines and beams in src/mods/a_machines.js.   node tools/t_machines.mjs [-v] [-q]
// 1 the registry: every beam belongs to a machine; every machine fact has a status and a citation key that exists in BL.REFS and appears in the machine's own
//   reference list; a machine field that no document gave is null, never a number without a source; the notice is present;
// 2 every named beam reproduces its published values within the tolerances stated in its check rows (the table is printed; -q prints only the totals);
//   rows marked info are shown but are not part of the pass test;
// 3 the same physical sanity checks as tools/t_beams.mjs: 100 at the maximum, smooth through it, no kink, tpr(10) = 1, scp(10) = 1, 1 cGy/MU at the
//   calibration point, symmetric profiles when B = 0, inverse square law, no NaN on a grid;
// 4 the generic beams are untouched.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, verbose = process.argv.includes('-v'), quiet = process.argv.includes('-q');
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg); } else if (verbose) console.log('ok    ' + msg); };
const PHOTONS = ['tb6x', 'tb6fff', 'tb10x', 'tb10fff', 'tb15x', 'hal6fff', 'vhd6x', 'vhd6fff', 'vhd10x', 'vhd10fff', 'vhd18x', 'uni7fff'];
const ELECTRONS = ['c21e6', 'c21e9', 'c21e12', 'c21e16', 'c21e20', 'vhd6e', 'vhd9e', 'vhd12e', 'vhd15e'];
const NAMED = PHOTONS.concat(ELECTRONS);
const GENERIC = ['x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18', 'x7mrl', 'co60', 'e6', 'e9', 'e12', 'e16', 'e20'];
const MACHINES = { truebeam: ['Varian', 'C-arm'], halcyon: ['Varian', 'ring gantry'], clinac21ex: ['Varian', 'C-arm'], versahd: ['Elekta', 'C-arm'], unity: ['Elekta', 'MR-linac'], gen_carm: ['Generic', 'C-arm'], gen_mrl: ['Generic', 'MR-linac'], gen_co60: ['Generic', 'cobalt unit'] };
const STATUS = ['read', 'handout', 'inferred', 'model', 'derived'];

// ---- 1 the registry
{
  const M = BL.machines;
  ok(M && typeof M.list === 'function' && typeof M.get === 'function' && typeof M.add === 'function', 'BL.machines has list, get and add');
  ok(M.list().length === Object.keys(MACHINES).length && Object.keys(MACHINES).every(id => M.get(id)), 'the machines are registered (' + M.list().map(m => m.id).join(' ') + ')');
  ok(M.get('nothing') === null, 'an unknown machine gives null');
  ok(typeof M.notice === 'string' && /Varian/.test(M.notice) && /Elekta/.test(M.notice) && /trademarks/.test(M.notice) && /not affiliated with or endorsed/.test(M.notice) && /not the manufacturers/.test(M.notice), 'the trademark and independence notice is present');
  const refOk = k => BL.REFS[k] && typeof BL.REFS[k].cite === 'string' && BL.REFS[k].cite.length > 40;
  for (const m of M.list()) {
    const [vendor, platform] = MACHINES[m.id];
    ok(m.vendor === vendor && m.platform === platform && typeof m.model === 'string' && isFinite(m.sad) && typeof m.notes === 'string' && m.notes.length > 40, m.id + ': vendor, model, platform, sad and an honest note');
    ok(Array.isArray(m.beams) && m.beams.every(b => BL.beams.get(b)), m.id + ': every beam of the record exists');
    ok(m.refs.every(refOk), m.id + ': every reference key is registered with a full citation');
    const srcs = new Set();
    const fact = (f, where) => {
      ok(typeof f.item === 'string' && typeof f.value === 'string' && f.value.length > 10, m.id + ' ' + where + ': ' + f.item + ' has a statement');
      ok(Array.isArray(f.src) && f.src.length > 0 && f.src.every(refOk), m.id + ' ' + where + ': ' + f.item + ' has a citation key that exists in BL.REFS');
      ok(STATUS.indexOf(f.status) >= 0, m.id + ' ' + where + ': ' + f.item + ' has a status (' + f.status + ')');
      if (f.status === 'handout' || f.status === 'inferred' || f.status === 'derived' || f.status === 'model') ok(typeof f.applies === 'string' || typeof f.note === 'string', m.id + ' ' + where + ': ' + f.item + ' says what the statement applies to');
      for (const k of f.src) srcs.add(k);
    };
    for (const f of m.design) fact(f, 'design'); for (const f of m.imaging) fact(f, 'imaging');
    const FIELDS = ['model', 'leaves', 'widthAtIso', 'endShape', 'endRadius', 'transmission', 'dlg', 'tongueGroove', 'maxSpeed', 'interdigitation'];
    const mlc = (o, where) => {
      ok(FIELDS.every(k => k in o), m.id + ' ' + where + ': the record has every field (null where nothing was read)');
      for (const k of Object.keys(o.cite || {})) { ok(refOk(o.cite[k]), m.id + ' ' + where + ': ' + k + ' cites ' + o.cite[k]); srcs.add(o.cite[k]); }
      for (const k of FIELDS) if (o[k] !== null && o[k] !== undefined) ok(o.cite && o.cite[k], m.id + ' ' + where + ': ' + k + ' = ' + o[k] + ' has a citation');
      ok(o.source.every(refOk) && Object.values(o.cite || {}).every(k => o.source.indexOf(k) >= 0), m.id + ' ' + where + ': the source list covers every citation');
      for (const k of o.source) srcs.add(k);
    };
    if (m.mlc) { mlc(m.mlc, 'mlc'); if (m.mlc.alternative) mlc(m.mlc.alternative, 'mlc alternative'); }
    for (const mode of Object.keys(m.doseRates)) {
      const d = m.doseRates[mode];
      ok(isFinite(d.max) && d.unit && d.src.length && d.src.every(refOk), m.id + ' dose rate ' + mode + ': a value, a unit and a citation');
      for (const k of d.src) srcs.add(k); for (const a of d.alternatives || []) { ok(isFinite(a.max) && refOk(a.src), m.id + ' dose rate ' + mode + ': the alternative is cited'); srcs.add(a.src); }
      if (d.manufacturerSrc) srcs.add(d.manufacturerSrc);
    }
    ok([...srcs].every(k => m.refs.indexOf(k) >= 0), m.id + ': every citation used in its facts is in its reference list (' + [...srcs].filter(k => m.refs.indexOf(k) < 0).join(' ') + ')');
    if (m.vendor !== 'Generic') ok(m.design.length >= 4 && Array.isArray(m.gaps) && m.gaps.length > 0, m.id + ': at least four design facts, and what was not found is listed');
    else ok(m.design.length === 0 && m.mlc === null, m.id + ': a generic machine states no design facts');
  }
  const all = BL.beams.list();
  ok(all.length === 34 && NAMED.concat(GENERIC).every(id => BL.beams.get(id)), '34 beams: 13 generic, 12 named photon and 9 named electron (' + all.length + ')');
  for (const b of all) { const mm = M.forBeam(b); ok(mm && M.forBeam(b.id) === mm, b.id + ': belongs to the machine ' + (mm && mm.id)); }
  for (const id of NAMED) { const b = BL.beams.get(id), mm = M.forBeam(id); ok(b.machine === mm.id && b.machineId === mm.id && b.vendor === mm.vendor && (mm.vendor === 'Varian' || mm.vendor === 'Elekta'), id + ': machine id ' + b.machine + ' and vendor ' + b.vendor); }
  const ed = BL.beams.get('tb6fff'); ok(/Edge/.test(ed.dataFrom) && /Edge/.test(ed.matched) && BL.beams.get('tb10fff').dataFrom.indexOf('Edge') >= 0, 'the FFF TrueBeam beams say that part of their data came from a Varian Edge');
  for (const id of GENERIC) { const b = BL.beams.get(id); ok(b.vendor === 'Generic' && /^Generic/.test(b.machine), id + ': generic beam keeps its machine text (' + b.machine + ')'); }
}

// ---- interface and references of every named beam
{
  const FIELDS = ['id', 'name', 'kind', 'fff', 'nominal', 'machine', 'vendor', 'sad', 'ssd0', 'B', 'matched', 'refs', 'quality', 'cal', 'check'];
  const FUNCS = ['dmax', 'pdd', 'tpr', 'oar', 'scp', 'sc', 'sp', 'dose'];
  for (const id of NAMED) {
    const m = BL.beams.get(id);
    ok(FIELDS.every(f => m[f] !== undefined) && FUNCS.every(f => typeof m[f] === 'function'), id + ': interface complete');
    ok(m.oar.length >= 5, id + ': oar takes the axis argument');
    ok(typeof m.matched === 'string' && m.matched.length > 100 && /typical|not read|not found|follow/i.test(m.matched), id + ': matched text says what is typical');
    ok(m.refs.length > 0 && m.refs.every(k => BL.REFS[k] && BL.REFS[k].cite), id + ': every reference key has a citation');
    ok(m.check.length >= 6 && m.check.every(r => r.what && r.conditions && isFinite(r.published) && r.cite && BL.REFS[r.cite] && typeof r.read === 'boolean' && isFinite(r.tol) && typeof r.model === 'function' && m.refs.indexOf(r.cite) >= 0), id + ': ' + m.check.length + ' check rows, all well formed, each citing one of the beam’s references');
  }
}

// ---- 2 the check rows
{
  let tot = 0, totFail = 0, totInfo = 0, totTyp = 0;
  const pad = (s, w) => (String(s) + ' '.repeat(w)).slice(0, w), fx = (v, d) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : String(v));
  if (!quiet) console.log('\nPublished value against the model, every row of every named beam (S = within tolerance, i = shown for information, t = typical or second-hand value, X = outside)\n');
  for (const id of NAMED) {
    const m = BL.beams.get(id); let fails = 0, used = 0, info = 0, typ = 0, w = { rel: -1 };
    if (!quiet) console.log('== ' + id + '  ' + m.name + '  (' + m.check.length + ' rows)');
    for (const r of m.check) {
      const v = +r.model(m), d = v - r.published;
      if (!isFinite(v)) { ok(false, id + ': model value is not a number for ' + r.what); continue; }
      const pass = r.bound === 'max' ? v <= r.published + 1e-9 : Math.abs(d) <= r.tol + 1e-9;
      const flag = r.info ? 'i' : !pass ? 'X' : r.read ? 'S' : 't';
      if (r.info) info++; else { used++; if (!r.read) typ++; if (!pass) fails++; const rel = Math.abs(d) / Math.max(1e-9, Math.abs(r.published)) * 100; if (r.bound !== 'max' && rel > w.rel) w = { rel, what: r.what + ' (' + r.conditions + ')', pub: r.published, mod: v, unit: r.unit }; }
      if (!quiet) console.log('  ' + flag + ' ' + pad(r.what, 58) + ' ' + pad(r.conditions.replace(/ × /g, 'x').replace(' at the surface', '').replace(' at the isocentre distance', ' iso'), 42) + ' pub ' + pad(fx(r.published, 3) + ' ' + r.unit, 11) + ' model ' + pad(fx(v, 3), 8) + ' tol ±' + pad(fx(r.tol, 3), 6) + ' ' + r.cite);
    }
    tot += used; totFail += fails; totInfo += info; totTyp += typ;
    ok(fails === 0, id + ': ' + used + ' check rows within their tolerances (' + typ + ' typical or second-hand, ' + info + ' shown for information); largest relative difference ' + w.rel.toFixed(1) + '% (' + w.what + ': published ' + w.pub + ', model ' + (w.mod || 0).toFixed(3) + ' ' + w.unit + ')');
    ok(used >= 5, id + ': at least five rows are part of the pass test (' + used + ')');
  }
  console.log('\ncheck rows of the named beams: ' + tot + ' in the pass test (' + totTyp + ' of them typical or second-hand), ' + totInfo + ' shown for information, ' + totFail + ' outside their tolerance');
}

// ---- 3 shapes
const slope = (f, x, h) => (f(x + h) - f(x - h)) / (2 * h);
for (const id of NAMED) {
  const m = BL.beams.get(id), el = m.kind === 'electron', fs = id === 'uni7fff' ? 10 * m.ssd0 / m.sad : 10;
  for (const s of el ? [4, 10, 15] : [3, 10, 25]) {
    const f = d => m.pdd(d, s, m.ssd0), dm = m.dmax(s);
    let mx = 0, at = 0; for (let d = 0; d <= 40; d += 0.01) { const v = f(d); if (v > mx) { mx = v; at = d; } }
    ok(Math.abs(f(dm) - 100) < 1e-4, id + ' ' + s + ' cm: pdd is 100 at dmax (' + f(dm).toFixed(5) + ' at ' + dm.toFixed(3) + ' cm)');
    ok(mx < 100 + 1e-3 && Math.abs(at - dm) < 0.03, id + ' ' + s + ' cm: nothing above 100 (maximum ' + mx.toFixed(4) + ' at ' + at.toFixed(2) + ' cm, dmax ' + dm.toFixed(2) + ')');
    const c2 = h => (f(dm + h) - 2 * f(dm) + f(dm - h)) / (h * h), c1 = c2(0.1), c2b = c2(0.05), c3 = c2(0.025);
    const sl = slope(f, dm - 0.02, 0.01), sr = slope(f, dm + 0.02, 0.01);
    if (dm < 0.05) ok(f(0.05) < f(0) && f(0.5) < f(0.05), id + ' ' + s + ' cm: the maximum has moved to the surface and the curve falls from there');
    else ok(Math.abs(c2b / c1 - 1) < 0.35 && Math.abs(c3 / c2b - 1) < 0.25 && c1 < 0 && Math.abs(sl) < 4 && Math.abs(sr) < 4, id + ' ' + s + ' cm: smooth through dmax (curvature ' + c1.toFixed(1) + ', ' + c2b.toFixed(1) + ', ' + c3.toFixed(1) + ' %/cm2; slopes ' + sl.toFixed(2) + ' and ' + sr.toFixed(2) + ' %/cm)');
    let mono = true; for (let d = dm; d < dm + 8; d += 0.02) if (f(d + 0.02) > f(d) + 1e-6) { mono = false; break; }
    ok(mono, id + ' ' + s + ' cm: falls monotonically beyond dmax');
  }
  if (!el) for (const s of [3, 10, 30]) ok(Math.abs(m.tpr(10, s) - 1) < 1e-12, id + ': tpr(10, ' + s + ') = 1');
  ok(Math.abs(m.scp(10) - 1) < 1e-9, id + ': scp(10) = 1 (output factor 1 at 10 cm)');
  ok(Math.abs(m.dose(0, 0, m.cal.depth, { fx: 10, ssd: m.cal.ssd }) - 1) < 1e-4, id + ': 1 cGy/MU at the calibration point');
  for (const [d, s] of [[2, 10], [10, 10], [10, 25]]) {
    ok(Math.abs(m.oar(0, d, s, m.ssd0) - 1) < 1e-12 && Math.abs(m.oar(0, d, s, m.ssd0, 'y') - 1) < 1e-12, id + ': oar(0) = 1 at ' + d + ' cm, field ' + s);
    if (!m.B) { let asym = 0; for (let x = 0; x <= 25; x += 0.25) asym = Math.max(asym, Math.abs(m.oar(x, d, s, m.ssd0) - m.oar(-x, d, s, m.ssd0)), Math.abs(m.oar(x, d, s, m.ssd0, 'y') - m.oar(x, d, s, m.ssd0))); ok(asym < 1e-12, id + ': profile symmetric and the same along x and y (B = 0), depth ' + d + ', field ' + s); }
  }
  const dmx = m.dmax(10), a = m.dose(0, 0, dmx, { fx: 10, ssd: m.ssd0 }), b = m.dose(0, 0, dmx, { fx: 10, ssd: m.ssd0 + 30 }), want = Math.pow((m.ssd0 + dmx) / (m.ssd0 + 30 + dmx), 2);
  ok(Math.abs(b / a / want - 1) < (el ? 0.04 : 0.025), id + ': inverse square law at +30 cm SSD (ratio ' + (b / a).toFixed(4) + ', inverse square ' + want.toFixed(4) + ')');
  ok(m.pdd(0, 10, m.ssd0) < 100 && m.pdd(m.dmax(10) + 5, 10, m.ssd0) < 100, id + ': dose at the surface below the maximum');
  if (!el) { const t = [5, 10, 15, 20, 30].map(d => m.tpr(d, 10)); ok(t.every((v, i) => i === 0 || v < t[i - 1]), id + ': tpr falls with depth beyond 5 cm'); ok(m.scp(2) < m.scp(5) && m.scp(5) < 1 && m.scp(20) > 1 && m.scp(40) > m.scp(20), id + ': output factor rises with field size'); }
  else { ok(m.scp(2) < m.scp(4) && m.scp(4) <= m.scp(10) + 1e-9 && m.scp(2) > 0, id + ': electron output falls for fields below the lateral range'); ok(m.cutout(15, 6) > 0 && m.cutout(15, 6) <= 1.0001, id + ': cut-out factor'); ok(Math.abs(BL.beams.rpTangent(m) - m.quality.Rp) < 0.2, id + ': practical range from the tangent method (' + BL.beams.rpTangent(m).toFixed(2) + ') is close to the stated Rp (' + m.quality.Rp + ')'); }
}
{
  const m = BL.beams.get('uni7fff'), f = m.ssd0;
  ok(m.oar(10.1, 10, 2 * 10 * m.sad / (f + 10), f, 'x') !== m.oar(-10.1, 10, 2 * 10 * m.sad / (f + 10), f, 'x'), 'uni7fff: crossline profile is not symmetric (1.5 T)');
  let sy = 0; for (let x = 0; x <= 20; x += 0.25) sy = Math.max(sy, Math.abs(m.oar(x, 10, 20, f, 'y') - m.oar(-x, 10, 20, f, 'y'))); ok(sy < 1e-12, 'uni7fff: inline profile is symmetric');
}
// profiles: FFF beams fall off axis and flatten with depth; flattened beams have a horn at most 1.15; penumbra grows with depth and field size
for (const id of ['tb6fff', 'tb10fff', 'hal6fff', 'vhd6fff', 'vhd10fff']) { const m = BL.beams.get(id), d = m.dmax(10); ok(m.oar(5, d, 40, 100) > m.oar(10, d, 40, 100) && m.oar(10, d, 40, 100) > m.oar(15, d, 40, 100) && m.oar(10, 20, 40, 100) > m.oar(10, d, 40, 100), id + ': profile falls off axis and is flatter at depth'); }
for (const id of ['tb6x', 'tb10x', 'tb15x', 'vhd6x', 'vhd10x', 'vhd18x']) { const m = BL.beams.get(id); ok(m.oar(10, m.dmax(40), 40, 100) < 1.15 && m.oar(10, m.dmax(40), 40, 100) > 0.98, id + ': flattened beam, 10 cm off axis at dmax gives ' + m.oar(10, m.dmax(40), 40, 100).toFixed(3)); }
for (const id of ['tb6x', 'tb6fff', 'tb10x', 'tb15x', 'hal6fff', 'vhd6x', 'vhd10fff', 'vhd18x']) { const m = BL.beams.get(id); ok(m.penumbra(20, 10) > m.penumbra(5, 10) && m.penumbra(10, 40) > m.penumbra(10, 5), id + ': penumbra grows with depth and field size'); }
for (const id of ['tb6x', 'tb15x', 'vhd6x']) { const m = BL.beams.get(id); ok(m.oar(15, 10, 10, 100) < 0.05 && m.oar(15, 10, 10, 100) > 0.002, id + ': out-of-field dose is a small positive fraction'); }
// ---- no NaN anywhere
{
  let cnt = 0, nan = 0, first = '';
  const chk = (v, what) => { cnt++; if (!isFinite(v) || v < 0) { nan++; if (!first) first = what + ' = ' + v; } };
  for (const id of NAMED) {
    const m = BL.beams.get(id), el = m.kind === 'electron';
    for (const fs of [1, 2, 3, 5, 8, 10, 15, 20, 30, 40]) {
      chk(m.scp(fs), id + ' scp ' + fs); chk(m.sc(fs), id + ' sc ' + fs); chk(m.sp(fs), id + ' sp ' + fs); chk(m.dmax(fs), id + ' dmax ' + fs);
      for (const d of [0, 0.1, 0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 35]) {
        if (!el) chk(m.tpr(d, fs), id + ' tpr ' + d + ',' + fs);
        for (const ssd of [80, 90, 100, 110, 125, 150]) {
          chk(m.pdd(d, fs, ssd), id + ' pdd ' + d + ',' + fs + ',' + ssd);
          for (const x of [0, 1, 4, 9, 16, 25]) { chk(m.oar(x, d, fs, ssd), id + ' oar'); chk(m.oar(x, d, fs, ssd, 'y'), id + ' oar y'); }
          chk(m.dose(0, 0, d, { fx: fs, ssd: ssd }), id + ' dose'); chk(m.dose(3, -2, d, { fx: fs, fy: Math.max(1, fs / 2), ssd: ssd }), id + ' dose rect');
        }
      }
    }
    try { m.pdd(5); m.oar(1, 5); m.dose(0, 0, 5); m.tpr(10); ok(true, id + ': default arguments'); } catch (e) { ok(false, id + ': default arguments threw ' + e.message); }
  }
  ok(nan === 0, 'no NaN or negative value on the grid (' + cnt + ' values' + (first ? '; first problem ' + first : '') + ')');
}
console.log((bad ? 'FAILED ' + bad : 'passed') + ': ' + n + ' checks');
process.exit(bad ? 1 : 0);
