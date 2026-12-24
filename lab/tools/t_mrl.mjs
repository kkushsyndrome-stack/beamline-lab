// Tests of src/mods/mrl.js (the MR-linac lab).
//   node tools/t_mrl.mjs                 pure physics, the pages, and a short Monte Carlo of the return effect
//   node tools/t_mrl.mjs pure|page|ere|prog|opposed|profile|stream|chamber|all [histories]
// The Monte Carlo sections are slow (a minute or so each at the default size). Exit code 1 on any failed check.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/mrl.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, M = BL.mrl, B = BL.B;
const want = process.argv[2] || 'default', nArg = Number(process.argv[3]) || 0;
let bad = 0;
const check = (name, ok, info) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '   ' + info : '')); if (!ok) bad++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);
const f = (x, d = 3) => Number(x).toFixed(d);
const run = (s) => want === 'all' || want === s || (want === 'default' && ['pure', 'page', 'ere'].includes(s));
const timeit = (fn) => { const t = Date.now(); const r = fn(); return [r, ((Date.now() - t) / 1000).toFixed(0) + ' s']; };

if (run('pure')) {
  console.log('--- pure physics');
  const p1 = M.momentum(1);
  check('pc of a 1 MeV electron = sqrt(T^2 + 2 T mc^2) = 1.422 MeV', near(p1, Math.sqrt(1 + 2 * 0.51099895), 1e-9) && Math.abs(p1 - 1.422) < 0.001, 'pc = ' + f(p1, 4) + ' MeV');
  const r15 = M.gyroradiusMm(1, 1.5);
  check('1 MeV electron at 1.5 T: radius about 3.2 mm', Math.abs(r15 - 3.16) < 0.02, 'r = ' + f(r15, 3) + ' mm (' + f(M.gyroradius(1, 1.5), 5) + ' m)');
  check('radius is inversely proportional to B', near(M.gyroradius(2, 0.35) / M.gyroradius(2, 1.5), 1.5 / 0.35, 1e-12));
  check('low-energy limit: r goes as the square root of T', near(M.gyroradius(0.004, 1) / M.gyroradius(0.001, 1), 2, 0.002), f(M.gyroradius(0.004, 1) / M.gyroradius(0.001, 1), 4));
  check('high-energy limit: r = T / (0.2998 B) in metres per GeV', near(M.gyroradius(1000, 1), 1.0 / 0.299792458, 0.001));
  const nr = Math.sqrt(2 * 0.51099895 * 6);
  check('at 6 MeV the non-relativistic momentum is more than 10% too small', (M.momentum(6) - nr) / M.momentum(6) > 0.1, f(100 * (M.momentum(6) - nr) / M.momentum(6), 1) + '%');
  check('cyclotron frequency of a slow electron: 28.02 GHz per tesla', near(M.cyclotronGHz(0.001, 1), 28.0249 / (1 + 0.001 / 0.51099895), 1e-9));
  const hx = M.helix(1, 1.5, 90), h0 = M.helix(1, 1.5, 0);
  check('helix at 90 degrees is the circle; at 0 degrees it has no radius', near(hx.radius * 10, r15, 1e-9) && Math.abs(h0.radius) < 1e-12 && h0.pitch > 0 && Math.abs(hx.pitch) < 1e-9);
  // ranges and spirals with the engine's tables
  const Rw = M.csdaRange(1, 'water'), Ra = M.csdaRange(1, 'air'), Rl = M.csdaRange(1, 'lung');
  // not used by the program: the tabulated continuous-slowing-down range of a 1 MeV electron in water is near 0.44 cm
  check('1 MeV electron range in water about 0.44 cm', Math.abs(Rw - 0.44) < 0.03, 'range ' + f(Rw, 3) + ' cm');
  check('air range / water range close to the density ratio (stopping power per gram is a little larger in water)', Ra / Rw > 700 && Ra / Rw < 950, 'ratio ' + f(Ra / Rw, 0));
  check('lung range about 1/0.26 of water', near(Rl / Rw, 1 / 0.26, 0.15), f(Rl / Rw, 2));
  const sw = M.spiral(1, 1.5, 'water'), sa = M.spiral(1, 1.5, 'air'), sv = M.spiral(1, 1.5, 'vacuum');
  check('the spiral\'s path length equals the range', near(sw.path, Rw, 0.02) && near(sa.path, Ra, 0.02), f(sw.path, 3) + ' / ' + f(Rw, 3) + ' cm water, ' + f(sa.path, 1) + ' / ' + f(Ra, 1) + ' cm air');
  check('in water the electron turns about one radian before it stops; in air hundreds of times', sw.turn > 0.5 && sw.turn < 3 && sa.loops > 100, 'water ' + f(sw.turn, 2) + ' rad, air ' + f(sa.loops, 0) + ' turns');
  check('in vacuum the orbit is a circle of the gyroradius', near(sv.extent, 2 * r15 / 10, 1e-9));
  check('more field means more turns (water, 3 T against 0.35 T)', M.spiral(1, 3, 'water').turn > 5 * M.spiral(1, 0.35, 'water').turn);
  check('displacement = field error / gradient: 5.25 uT at 5 mT/m is 1.05 mm', near(M.displacement(5.25, 5), 1.05, 1e-12) && near(M.fieldError(3.5, 1.5), 5.25, 1e-12));
  check('dose to water D = M N kQ kB', near(M.doseToWater(20, 0.054, 0.986, 0.994), 20 * 0.054 * 0.986 * 0.994, 1e-12) && near(M.kBFromResponse(1, 1.04), 1 / 1.04, 1e-12));
}

if (run('page')) {
  console.log('--- pages');
  for (const r of ['mrl', 'mrl-gyro', 'mrl-ere', 'mrl-cavity', 'mrl-lung', 'mrl-opposed', 'mrl-profile', 'mrl-streaming', 'mrl-chamber', 'mrl-distortion']) {
    const before = app.errors.length, cb = app.consoleErrors.length;
    let ok = true; try { app.visit(r); app.pump(3); } catch (e) { ok = false; console.log(e.stack); }
    const view = app.document.getElementById('view');
    check('page #' + r + ' opens and has content', ok && app.errors.length === before && app.consoleErrors.length === cb && view.childNodes.length > 0);
  }
  check('presets registered', (BL.PRESETS.mrl || []).length === 11 && ['gyro', 'ere', 'cavity', 'lung', 'opposed', 'profile', 'streaming', 'chamber', 'distortion', 'inline', 'qa'].every(p => BL.PRESETS.mrl.some(q => q.id === p)));
  app.visit('mrl-gyro');
  app.input('#mrl-T', '1');
  app.click('#mrl-B button[data-v="1.5"]');
  const txt = app.text('#view');
  check('gyro page shows the 3.16 mm radius', /3\.16/.test(txt));
  app.click('#mrl-medium button[data-v="air"]');
  app.visit('mrl-distortion');
  app.input('#mrl-d-B', '5.25'); app.input('#mrl-d-G', '5');
  check('distortion page shows 1.05 mm', /1\.05/.test(app.text('#mrl-dist-out')));
  // ---- the name of the set-up, the mark and "Reset set-up" when values are kept: with a history that keeps the state of its entries, as in a browser (a new entry has none)
  { const real = globalThis.history; const H = { pushState() { H.state = null; }, replaceState(s) { if (s && s.bl !== undefined) H.state = s; }, back() {}, forward() {}, state: null, length: 1 };
    Object.defineProperty(globalThis, 'history', { value: H, configurable: true, writable: true });
    const $ = id => app.document.getElementById(id), val = id => { const e = $(id); return e ? e.value : 'absent'; }, rest = async () => { for (let i = 0; i < 12; i++) { app.pump(8); await new Promise(r => setTimeout(r, 15)); } };
    const go = async r => { H.state = null; app.visit(r); await rest(); }, tab = async id => { H.state = null; app.click('#' + id); await rest(); };
    const buttons = () => Array.from(app.document.querySelectorAll('#view button')), named = () => buttons().map(b => b.getAttribute('aria-label') || '').find(t => /^Set-up: /.test(t)) || '';
    const reset = async () => { const b = buttons().find(x => /Reset set-up/.test(x.textContent || '')); if (!b || b.hidden) return false; b.click(); await rest(); return true; };
    const T = id => { const b = app.document.querySelector('#' + id + ' [aria-checked="true"]'); return b ? b.getAttribute('data-v') : ''; };
    await go('mrl-chamber'); app.click('#mrl-ch-b [data-v="3"]'); await rest(); await tab('mrl-tab-gyro'); await tab('mrl-tab-chamber');
    check('mrl-chamber: opened by its page name it keeps the field and claims no set-up', T('mrl-ch-b') === '3' && named() === '', T('mrl-ch-b') + ' ' + named());
    await go('mrl'); check('#mrl: the bare address does the same', T('mrl-ch-b') === '3' && named() === '', T('mrl-ch-b') + ' ' + named());
    await go('mrl-chamber'); check('mrl-chamber: the list or a link starts it afresh', T('mrl-ch-b') === '1.5' && /chamber/.test(named()), T('mrl-ch-b') + ' ' + named());
    await go('mrl-lung'); app.click('#mrl-ere-b [data-v="3"]'); await rest(); await go('mrl-cavity'); await tab('mrl-tab-gyro'); await tab('mrl-tab-ere');
    check('mrl-cavity: a field left on another experiment does not take its name', /cavity/.test(named()), named());
    Object.defineProperty(globalThis, 'history', { value: real, configurable: true, writable: true }); }
  app.visit('mrl-chamber'); app.visit('mrl');
  app.visit('mrl-ere');
  // the run buttons: tiny runs through the page's own runner, to see that every tab fills in
  M.nOverride = 8000;
  const runs = [['mrl-ere', '#mrl-ere-run', '#mrl-ere-status', 'field sweep'], ['mrl-cavity', '#mrl-ere-run', '#mrl-ere-status', 'cavity sweep'], ['mrl-lung', '#mrl-ere-run', '#mrl-ere-status', 'lung sweep'], ['mrl-opposed', '#mrl-ere-run', '#mrl-ere-status', 'opposed beams'],
    ['mrl-profile', '#mrl-prof-run', '#mrl-prof-status', 'profile'], ['mrl-streaming', '#mrl-str-run', '#mrl-str-status', 'streaming'], ['mrl-chamber', '#mrl-ch-run', '#mrl-ch-status', 'chamber'], ['mrl-chamber', '#mrl-gap-run', '#mrl-gap-status', 'air gap']];
  for (const r of runs) {
    app.visit(r[0]); app.click(r[1]);
    const ok = await app.until(() => /histories per run/.test(app.text(r[2])), 120000), end = app.text(r[2]);
    if (r[0] === 'mrl-ere' || r[0] === 'mrl-streaming') check('the end of the run gives the result with its uncertainty, and no word twice', /: [\d.]+ ± [\d.]+%?\.$/.test(end) && !/Done/.test(end), end);
    check('run on page ' + r[0] + ' (' + r[3] + ') finishes and fills in', ok && app.errors.length === 0 && app.consoleErrors.length === 0, app.text(r[2]));
  }
  app.visit('mrl-profile'); app.click('#mrl-ker-run');
  check('kernel run finishes', await app.until(() => /histories per run/.test(app.text('#mrl-ker-status')), 120000));
  M.nOverride = 0;
  app.visit('mrl-ere'); app.click('#mrl-ere-run'); app.visit('mrl-gyro');
  check('leaving a page in the middle of a run leaves nothing running', !BL.sim.cur);
}

// a quick Monte Carlo of the program's own scene `ere` and of this module's scene
function exitShare(sc, n, seed, B) {
  const sc2 = Object.assign({}, sc, { ops: sc.ops.concat(B ? [['field', B, 0, 40, 0, 25]] : []) });
  const W = M.runScene(Object.assign({}, sc2, { grid: sc2.grid || [160, 100, 0.25] }), n, seed);
  return M.exitOfMax(W, 12);
}

if (run('prog')) {
  console.log('--- the program\'s scene `ere` (water, 5 cm of air from 12 cm, 6 MV point source): dose at the exit face as a share of the maximum');
  const sc0 = BL.sceneById('ere');
  const n = nArg || 1500000;
  for (const Bf of [0, 0.35, 1.5]) {
    const [r, t] = timeit(() => exitShare(sc0, n, 3, Bf));
    console.log('  B = ' + Bf + ' T: exit ' + f(100 * r.exit, 1) + '% of maximum, dmax ' + f(r.dmax, 2) + ' cm  (' + fmtN(n) + ' histories, ' + t + ')');
  }
}
function fmtN(n) { return n >= 1e6 ? (n / 1e6) + ' M' : (n / 1e3) + ' k'; }

if (run('ere')) {
  console.log('--- the electron return effect with this module\'s scene (12 cm water, 5 cm air, 6 MV point source)');
  const n = nArg || 600000, out = {};
  for (const Bf of [0, 1.5]) {
    const [W, t] = timeit(() => M.runScene(M.ereScene({ B: Bf, gap: 5 }), n, 11));
    const a = M.analyseERE(W); out[Bf] = a;
    console.log('  B = ' + Bf + ' T: exit face ' + f(100 * a.exitPct.v, 1) + ' +- ' + f(100 * a.exitPct.v * a.exitPct.rel, 1) + '% of the maximum zone, re-entry face ' + f(100 * a.rePct.v, 1) + ' +- ' + f(100 * a.rePct.v * a.rePct.rel, 1) + '%, reference band ' + f(100 * a.refPct.v, 1) + '%   (' + fmtN(n) + ' histories, ' + t + ')');
  }
  const rise = out[1.5].exit.d / out[0].exit.d, rel = Math.hypot(out[1.5].exit.rel, out[0].exit.rel), re = out[1.5].reentry.d / out[0].reentry.d;
  console.log('  exit-face dose ratio, 1.5 T / 0 T = ' + f(rise, 3) + ' +- ' + f(rise * rel, 3) + ';  re-entry face ratio = ' + f(re, 3));
  check('the dose at the exit face rises with the field, by more than 5 standard errors', rise - 1 > 5 * rise * rel, 'rise ' + f(100 * (rise - 1), 1) + '%');
  check('the exit-face rise is between 15% and 70%', rise > 1.15 && rise < 1.7);
  check('the dose at the re-entry face falls with the field', re < 0.9, 'ratio ' + f(re, 3));
  check('the reference band is almost unchanged by the field (within 5%)', Math.abs(out[1.5].ref.d / out[0].ref.d - 1) < 0.05);
}

if (run('field')) {
  console.log('--- exit and re-entry face against field strength (12 cm water, 5 cm air)');
  const n = nArg || 500000, res = {};
  for (const Bf of [0, 0.35, 0.5, 1, 1.5, 3]) { const W = M.runScene(M.ereScene({ B: Bf, gap: 5 }), n, 31); res[Bf] = M.analyseERE(W); const a = res[Bf]; console.log('  B = ' + Bf + ' T: exit ' + f(100 * a.exitPct.v, 1) + ' +- ' + f(100 * a.exitPct.v * a.exitPct.rel, 1) + '%, re-entry ' + f(100 * a.rePct.v, 1) + ' +- ' + f(100 * a.rePct.v * a.rePct.rel, 1) + '%'); }
  check('the exit face dose is higher at 0.35 T than at 0 T', res[0.35].exit.d > 1.2 * res[0].exit.d);
}
if (run('cavity')) {
  console.log('--- exit face against the size of the air gap at 1.5 T (ratio to the same gap at 0 T)');
  const n = nArg || 400000;
  for (const g of [0.1, 0.3, 1, 2.5, 5, 10]) { const a = M.analyseERE(M.runScene(M.ereScene({ B: 0, gap: g }), n, 41)), b = M.analyseERE(M.runScene(M.ereScene({ B: 1.5, gap: g }), n, 41)), q = b.exit.d / a.exit.d, e = q * Math.hypot(a.exit.rel, b.exit.rel); console.log('  gap ' + g + ' cm: exit ratio ' + f(q, 3) + ' +- ' + f(e, 3) + ', re-entry ratio ' + f(b.reentry.d / a.reentry.d, 3)); }
}
if (run('lung')) {
  console.log('--- lung gap at 1.5 T');
  const n = nArg || 400000;
  for (const g of [1, 3, 8]) { const a = M.analyseERE(M.runScene(M.ereScene({ B: 0, gap: g, gapMat: 'lung' }), n, 51)), b = M.analyseERE(M.runScene(M.ereScene({ B: 1.5, gap: g, gapMat: 'lung' }), n, 51)), q = b.exit.d / a.exit.d, e = q * Math.hypot(a.exit.rel, b.exit.rel); console.log('  ' + g + ' cm lung: exit ratio ' + f(q, 3) + ' +- ' + f(e, 3) + ', re-entry ratio ' + f(b.reentry.d / a.reentry.d, 3)); }
}
if (run('opposed')) {
  console.log('--- two opposed beams (water 8 cm | air 5 cm | water 8 cm)');
  const n = nArg || 1000000, r = {};
  for (const [name, mk] of [['one', 'ere'], ['opp', 'opp']]) for (const Bf of [0, 1.5]) {
    const sc = mk === 'opp' ? M.opposedScene({ B: Bf, gap: 5, slab: 8 }) : M.ereScene({ B: Bf, gap: 5, slab: 8, geom: 'parallel' });
    const [W, t] = timeit(() => M.runScene(sc, n, 5)); r[name + Bf] = M.analyseERE(W);
    console.log('  ' + name + ' B=' + Bf + ': exit face ' + f(r[name + Bf].exit.d, 5) + ', re-entry face ' + f(r[name + Bf].reentry.d, 5) + ' (' + t + ')');
  }
  const ex = r['one1.5'].exit.d / r['one0'].exit.d, re = r['one1.5'].reentry.d / r['one0'].reentry.d, oL = r['opp1.5'].exit.d / r['opp0'].exit.d, oR = r['opp1.5'].reentry.d / r['opp0'].reentry.d;
  console.log('  one beam: exit ratio ' + f(ex, 3) + ', re-entry ' + f(re, 3) + ';  opposed: left face ' + f(oL, 3) + ', right face ' + f(oR, 3));
  check('opposed beams: the change at each face is much smaller than for one beam at the exit face', Math.abs(oL - 1) < 0.5 * Math.abs(ex - 1) && Math.abs(oR - 1) < 0.5 * Math.abs(ex - 1));
}

if (run('profile')) {
  console.log('--- strip beam, 6 MV spectrum, 5 cm, 0 T and 1.5 T (each in 4 groups)');
  const n = nArg || 1500000, res = {};
  for (const Bf of [0, 1.5]) {
    const list = [];
    for (let k = 0; k < 4; k++) { const [W, t] = timeit(() => M.runScene(M.profileScene({ B: Bf }), n / 4, 20 + k)); list.push(M.analyseProfile(W)); }
    res[Bf] = M.combineChunks(list);
    const a = res[Bf];
    console.log('  B = ' + Bf + ': dmax ' + f(a.dmax, 3) + ' +- ' + f(a.dmaxSe, 3) + ' cm, dd10 ' + f(a.dd10, 2) + ' +- ' + f(a.dd10Se, 2) + ', centre ' + f(a.centre, 4) + ' +- ' + f(a.centreSe, 4) + ' cm, width ' + f(a.width, 3) + ', penumbra L/R ' + f(10 * a.penL, 2) + ' / ' + f(10 * a.penR, 2) + ' mm');
  }
  const sh = 10 * (res[1.5].centre - res[0].centre), se = 10 * Math.hypot(res[1.5].centreSe, res[0].centreSe);
  console.log('  centre shift ' + f(sh, 2) + ' +- ' + f(se, 2) + ' mm;  dmax change ' + f(10 * (res[1.5].dmax - res[0].dmax), 2) + ' mm;  dd10 change ' + f(res[1.5].dd10 - res[0].dd10, 2) + ' points');
  check('the profile shifts by 0.5 to 3 mm with the field on', Math.abs(sh) > 0.5 && Math.abs(sh) < 3, f(sh, 2) + ' mm');
  check('the shift is more than 3 standard errors', Math.abs(sh) > 3 * se);
  const d90 = 10 * (res[1.5].d90 - res[0].d90), d90se = 10 * Math.hypot(res[1.5].d90Se, res[0].d90Se);
  console.log('  build-up depth of the 90% dose: ' + f(res[0].d90, 3) + ' +- ' + f(res[0].d90Se, 3) + ' cm at 0 T, ' + f(res[1.5].d90, 3) + ' +- ' + f(res[1.5].d90Se, 3) + ' cm at 1.5 T; change ' + f(d90, 2) + ' +- ' + f(d90se, 2) + ' mm');
  check('the build-up is shorter with the field (by more than 3 standard errors)', d90 < -3 * d90se && d90 < -1);
  const m = BL.beams.get('x7mrl');
  check('the beam model x7mrl exists and reports a depth of maximum near 1.3 cm', !!m && Math.abs(m.dmax(10) - 1.3) < 0.3, m ? 'dmax(10) = ' + f(m.dmax(10), 2) : 'missing');
}

if (run('stream')) {
  console.log('--- out-of-field dose at the exit face (12 cm water, 10 cm air, 6 MV point source)');
  const n = nArg || 800000, r = {};
  for (const [Bf, bol] of [[0, 0], [1.5, 0], [1.5, 1]]) {
    const sc = M.ereScene({ B: Bf, gap: 10, bolus: bol });
    const [W, t] = timeit(() => M.runScene(sc, n, 8)); const a = M.analyseERE(W); r[Bf + '/' + bol] = a;
    console.log('  B=' + Bf + ' bolus ' + bol + ' cm: outside the edge, low-y ' + f(100 * a.outLPct.v, 2) + '%, high-y ' + f(100 * a.outRPct.v, 2) + '%, skin or exit face in the field ' + f(100 * (bol ? a.skinPct.v : a.exitPct.v), 1) + '% (' + t + ')');
  }
  const a0 = r['0/0'], a1 = r['1.5/0'], a2 = r['1.5/1'];
  check('the field puts more dose just outside the field edge (sum of the two sides)', a1.outLPct.v + a1.outRPct.v > 1.3 * (a0.outLPct.v + a0.outRPct.v));
  check('the field makes the outside dose lopsided', Math.abs(a1.outLPct.v - a1.outRPct.v) > 0.1 * (a1.outLPct.v + a1.outRPct.v));
  check('a 1 cm bolus lowers the skin dose in the field', a2.skinPct.v < a1.exitPct.v, f(100 * a2.skinPct.v, 1) + '% against ' + f(100 * a1.exitPct.v, 1) + '%');
}

if (run('chamber')) {
  console.log('--- a chamber in the field (6 MV, 5 cm depth): response in the field / response without');
  const n = nArg || 2000000;
  for (const o of ['par', 'perpy']) {
    const r = {};
    for (const Bf of [0, 1.5]) { const [W, t] = timeit(() => M.runScene(M.chamberScene({ B: Bf, orient: o }), n, 4)); r[Bf] = M.analyseChamber(W); console.log('  ' + o + ' B=' + Bf + ': response ' + f(r[Bf].resp.v, 4) + ' +- ' + f(r[Bf].resp.v * r[Bf].resp.rel, 4) + ' (' + t + ')'); }
    const q = r[1.5].resp.v / r[0].resp.v, e = q * Math.hypot(r[1.5].resp.rel, r[0].resp.rel);
    console.log('  ' + o + ': ratio ' + f(q, 3) + ' +- ' + f(e, 3) + ', kB = ' + f(1 / q, 3));
  }
}
console.log(bad ? 'FAILED: ' + bad + ' check(s)' : 'all checks passed');
process.exit(bad ? 1 : 0);
