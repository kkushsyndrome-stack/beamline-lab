// Tests of the planning system's named machines, machine MLC loader, and own-data commissioning comparison.
//   node tools/t_tpsown.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/tps_calc.js', 'mods/tps.js', 'mods/learn.js'], content: ['content/00_refs.js', 'content/t_upg_tps.js'], quiet: true });
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg + ' (' + (+a).toPrecision(5) + ' vs ' + (+b).toPrecision(5) + ', tol ' + tol + ')');
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, T = BL.tps, E = BL.tpscalc, O = T.own, $ = s => app.document.querySelector(s);
const photons = BL.beams.list().filter(m => m.kind === 'photon').map(m => m.id);

// ---- every photon beam, named machines included, has commissioned settings ----
{
  const named = photons.filter(id => BL.machines.forBeam(id) && BL.machines.forBeam(id).vendor !== 'Generic');
  ok(named.length >= 8, 'named photon beams exist (' + named.join(', ') + ')');
  let allOk = true; for (const id of photons) { const s = E.defaults(id); if (!(isFinite(s.srcSize) && isFinite(s.dlg) && isFinite(s.hard) && s.hard > 0.7)) allOk = false; if (!E.fitted(id)) allOk = false; }
  ok(allOk, 'BL.tpscalc.defaults works for all ' + photons.length + ' photon beams and caches the fit (fitted() is true afterwards)');
  const t0 = Date.now(); E.defaults('tb6x'); ok(Date.now() - t0 < 50, 'a second call is served from the cache');
  const g = T.beamItems();
  ok(Array.isArray(g) && g.some(x => /^Varian · /.test(x.group)) && g.some(x => /^Elekta · /.test(x.group)) && g.some(x => /^Generic · /.test(x.group)), 'the beam picker groups by vendor and machine: ' + g.map(x => x.group).join('; '));
}

// ---- the page: named beam picker, notice ----
{
  app.visit('tps-lung');
  ok(!!$('#tps-notice') && /not affiliated/.test(app.text('#tps-notice')), 'the named-machine notice is on the page with the picker');
  app.input('#tps-b-model', 'tb10fff');
  await app.until(() => T.state().beams[0].beam === 'tb10fff', 5000);
  ok(T.state().beams[0].beam === 'tb10fff', 'choosing a named beam sets it for the selected beam');
  app.input('#tps-b-model', 'x6'); app.click('#tps-calc'); await app.until(() => T.status() === 'current', 30000);
  ok(T.status() === 'current', 'a calculation with a generic beam still runs');
}

// ---- the machine MLC values ----
{
  T.state().over = {};
  let r = T.loadMachineMlc('halcyon');
  const mh = BL.machines.get('halcyon').mlc;
  ok(T.state().over.mlcT === mh.transmission && T.state().over.dlg === mh.dlg, 'loading the Halcyon MLC sets transmission (' + mh.transmission + ' %) and leaf-end offset (' + mh.dlg + ' mm) from BL.machines');
  T.state().over = {};
  r = T.loadMachineMlc('truebeam');
  ok(T.state().over.mlcT === BL.machines.get('truebeam').mlc.transmission && T.state().over.dlg === undefined && r.skipped.some(x => /leaf-end offset/.test(x)), 'a machine with no published leaf-end offset is skipped and says so, not invented');
  T.state().over = {};
  app.visit('tps-lung'); app.click('#tps-tab-admin'); ok(!!$('#tps-mm-load') && !!$('#tps-machine-table'), 'the administrator panel has the machine MLC loader and table');
  app.input('#tps-mm-pick', 'halcyon'); app.click('#tps-mm-load');
  ok(T.changes().some(c => c.s.key === 'mlcT'), 'the loader button applies the values (a banner now shows)');
  app.click('#tps-reset-all');
}

// ---- 1D gamma ----
{
  const ref = []; for (let i = 0; i <= 100; i++) ref.push([i * 0.5, 80]);
  const evl = ref.map(p => [p[0], p[1] + 1.5]);
  const g = O.gamma1D(ref, evl, { dd: 3, dta: 2, norm: 100 });
  near(g[10], 0.5, 1e-6, 'gamma of a uniform 1.5 offset against a 3% criterion (global, 100 = norm) is 0.5');
  const same = O.gamma1D(ref, ref, { dd: 3, dta: 2, norm: 100 }); ok(same.every(v => v === 0), 'identical curves give gamma 0 everywhere');
  const ramp = []; for (let i = 0; i <= 100; i++) ramp.push([i * 0.5, 2 * i * 0.5]);
  const shifted = ramp.map(p => [p[0] + 0.1, p[1]]);
  const g2 = O.gamma1D(ramp, shifted, { dd: 1, dta: 2, norm: 100 }); near(g2[50], 0.1857, 0.01, 'a 1 mm shift of a 2 %/cm ramp at 1%/2 mm gives the analytic gamma 0.186 (minimum of 29u^2 - 0.8u + 0.04)');
  const g3 = O.gamma1D(ramp, ramp.map(p => [p[0] + 0.6, p[1]]), { dd: 0.5, dta: 2, norm: 100 }); ok(g3[50] > 1, 'a 6 mm shift fails 0.5%/2 mm');
}

// ---- own data against the calculation ----
{
  for (const kind of ['dd', 'prof', 'of']) {
    const res = O.sample(kind, 'tb6x', { fs: 10, ssd: 100, depth: 10, ref: 10 });
    const out = O.run(kind, res, { beam: 'tb6x', algo: 'ccc' });
    ok(out.n >= 9 && out.allPass && out.gammaPass >= 95, kind + ': a sample made from the beam model passes against the commissioned calculation (' + out.nPass + ' of ' + out.n + ', gamma ' + out.gammaPass.toFixed(1) + '%, largest difference ' + out.maxDiff.toFixed(2) + '%)');
  }
  const res = O.sample('dd', 'tb6x', { fs: 10, ssd: 100 });
  T.state(); T.setOver('hard', 1.35);
  const bad = O.run('dd', res, { beam: 'tb6x', algo: 'ccc' });
  ok(bad.nPass < bad.n && Math.abs(bad.maxDiff) > 2, 'a spectrum that is too hard fails depth-dose points (' + bad.nPass + ' of ' + bad.n + ', largest ' + bad.maxDiff.toFixed(1) + '%)');
  console.log('info  hard 1.35: ' + bad.nPass + ' of ' + bad.n + ', gamma ' + bad.gammaPass.toFixed(1) + ', maxdiff ' + bad.maxDiff.toFixed(2));
  T.state().over = {};
  let msg = ''; try { O.run('prof', { kind: 'table', name: 'x', columns: [{ name: 'a', unit: 'cm' }, { name: 'b', unit: '' }], rows: [[1, 1], [2, 2], [3, 3], [4, 4]] }, { beam: 'tb6x', algo: 'ccc' }); } catch (e) { msg = e.message; }
  ok(/central axis/.test(msg), 'a profile that does not span the axis is refused with a message');
  const mm = { kind: 'table', name: 'mm', columns: [{ name: 'Depth', unit: 'mm' }, { name: 'Reading', unit: '' }], rows: res.rows.map(r => [r[0] * 10, r[1]]) };
  const o1 = O.run('dd', mm, { beam: 'tb6x', algo: 'ccc' }), o2 = O.run('dd', res, { beam: 'tb6x', algo: 'ccc' });
  near(o1.maxDiff, o2.maxDiff, 1e-6, 'a table in mm gives the same comparison as the same table in cm');
}

// ---- the panel ----
{
  app.visit('tps-lung'); app.click('#tps-tab-comm');
  ok(!!$('#tps-own') && !!$('#tps-own-load') && !!$('#tps-own-run') && /stay in this browser|Nothing is uploaded/.test(app.text('#tps-own')), 'the commissioning tab has the own-data panel with the privacy note');
  app.input('#tps-own-beam', 'x6');
  BL.importer.remember('tps-own-dd', O.sample('dd', 'x6', { fs: 10, ssd: 100 }), false);
  app.click('#tps-own-run');
  await app.until(() => !!$('#tps-own-pass'), 60000);
  ok(/14 of 14/.test(app.text('#tps-own-pass')) && !!$('#tps-own-table'), 'running the comparison shows the pass tile and the table: ' + app.text('#tps-own-pass') + ', gamma ' + app.text('#tps-own-gamma') + '%');
  app.click('#imp-clear-tps-own-all'); ok(!BL.importer.recall('tps-own-dd') && !$('#tps-own-pass'), 'Clear my data removes the table and the result');
}
// ---- own-data retention, using synthetic tables only ----
{
  const keys = ['dd', 'prof', 'of'].map(k => 'tps-own-' + k), kept = () => BL.importer.kept().map(r => r.key);
  const give = keep => ['dd', 'prof', 'of'].forEach(k => BL.importer.remember('tps-own-' + k, O.sample(k, 'x6', {}), keep));
  app.visit('home'); give(true); O.state.keep = false;
  app.visit('tps-lung'); app.click('#tps-tab-comm');
  ok($('#tps-own-keep').checked, 'previously kept tables restore the checked retention control');
  app.visit('home');
  ok(keys.every(k => kept().includes(k)), 'leaving preserves previously kept tables even when the initial state defaulted to false');
  app.visit('tps-lung'); app.click('#tps-tab-comm'); app.click('#tps-own-keep');
  ok(!O.state.keep && keys.every(k => !kept().includes(k) && BL.importer.recall(k)), 'turning keep off removes all three stored copies and retains all tables for this visit');
  app.click('#tps-own-run'); await app.until(() => !!$('#tps-own-pass'), 60000);
  ok(!!O.state.out, 'a table remains usable for comparison after revoking retention');
  app.visit('home');
  ok(keys.every(k => !BL.importer.recall(k)) && !O.state.out && !O.state.err, 'leaving forgets all session-only tables and the derived comparison');
  app.visit('tps-lung'); app.click('#tps-tab-comm');
  ok(!$('#tps-own-keep').checked && !$('#tps-own-pass'), 'returning after session-only use starts empty with retention off');
  give(false); app.click('#tps-own-keep');
  ok(keys.every(k => kept().includes(k)), 'turning keep on persists tables already loaded during this visit');
  app.visit('home'); BL.importer.mem = {}; app.visit('tps-lung'); app.click('#tps-tab-comm');
  ok(keys.every(k => BL.importer.recall(k)) && $('#tps-own-keep').checked, 'kept tables can be recalled from storage without an importer memory copy');
  app.click('#imp-clear-tps-own-all');
  ok(keys.every(k => !BL.importer.recall(k) && !kept().includes(k)), 'explicit Clear removes every kept measurement kind');
  app.visit('home'); app.visit('tps-lung'); app.click('#tps-tab-comm');
  const open = BL.importer.open; let load;
  BL.importer.open = opts => { load = opts.onData; }; app.click('#tps-own-load'); BL.importer.open = open;
  load(Object.assign(O.sample('dd', 'x6', {}), { keep: true }));
  await app.until(() => !!$('#tps-own-pass'), 60000);
  ok($('#tps-own-keep').checked && kept().includes('tps-own-dd'), 'the import dialog keep choice is honored and reflected by the panel');
  app.click('#imp-clear-tps-own-all'); app.visit('home');
}

// ---- the tutorial: answers reproduced ----
{
  const tu = BL.TUTORIALS.find(x => x.id === 'upgtpsown'); ok(!!tu, 'tutorial upgtpsown is registered');
  const asks = []; tu.steps.forEach((s, i) => (Array.isArray(s.ask) ? s.ask : s.ask ? [s.ask] : []).forEach(a => asks.push([i, a])));
  ok(asks.filter(a => a[1].ans !== undefined).every(a => isFinite(a[1].ans) && a[1].tol > 0) && asks.some(a => a[1].model), 'every numeric question has an answer and a tolerance, and there is an open question with a model answer');
  ok(tu.steps.every(s => !s.go || BL.PRESETS.tps.some(p => 'tps-' + p.id === s.go[0])), 'go-links point to existing presets');
  T.load('lung'); T.state().over = {}; T.state().algo = 'ccc';
  const res = O.sample('dd', 'tb6x', { fs: 10, ssd: 100 }), a = O.run('dd', res, { beam: 'tb6x', algo: 'ccc' });
  const A = (i, q) => { const s = tu.steps[i]; return (Array.isArray(s.ask) ? s.ask[q] : s.ask).ans; };
  near(res.rows.length, A(0, 0), 0.5, 'tutorial step 1: readings in the sample');
  near(a.nPass, A(1, 0), 0.5, 'tutorial step 2: readings within tolerance');
  near(Math.abs(a.maxDiff), A(1, 1), 0.5, 'tutorial step 2: largest difference');
  T.setOver('hard', 1.35); const b = O.run('dd', res, { beam: 'tb6x', algo: 'ccc' }); T.state().over = {};
  near(b.nPass, A(2, 0), 1.5, 'tutorial step 3: readings within tolerance with a hard spectrum');
  near(b.gammaPass, A(2, 1), 10, 'tutorial step 3: gamma pass rate with a hard spectrum');
}
console.log(fails ? 'T_TPSOWN FAILED: ' + fails + ' of ' + checks : 'T_TPSOWN passed: ' + checks + ' checks');
process.exit(fails ? 1 : 0);
