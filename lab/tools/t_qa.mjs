// Tests for src/mods/qa.js and qa_tests.js:  node tools/t_qa.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/qa.js', 'mods/qa_tests.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, qa = BL.qa; let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const near = (a, b, t, msg) => ok(Math.abs(a - b) <= t, msg + ' (' + (+a).toFixed(5) + ' vs ' + (+b).toFixed(5) + ', tol ' + t + ')');

// ---- centroid
{ const im = qa.ballImage(1.3, -0.7, {}), c = qa.ballFind(im); near(Math.hypot(c.u - 1.3, c.v + 0.7), 0, 0.02, 'ball centre found on a noise-free image'); }

// ---- Winston-Lutz: injected offset recovered
{ const cfg = { ball: [0.8, -0.6, 0.4], sag: 0, coll: [0, 0], couch: [0, 0] }, meas = [];
  for (const a of qa.WL_SET) { const im = qa.wlImage(cfg, a[0], a[1], a[2], {}), r = qa.wlAnalyse(im); meas.push({ G: a[0], C: a[1], T: a[2], du: r.du, dv: r.dv }); }
  const s = qa.wlSolve(meas);
  for (let k = 0; k < 3; k++) near(s.ball[k], cfg.ball[k], 0.05, 'WL ball offset component ' + 'xyz'[k] + ' noise-free');
  near(s.isoRadius, 0, 0.05, 'WL isocentre radius is 0 for a perfect machine');
  const cfg2 = { ball: [0.5, 0.3, -0.7], sag: 0.5, coll: [0.3, -0.2], couch: [0.4, 0.5] }, m2 = [];
  for (const a of qa.WL_SET) { const im = qa.wlImage(cfg2, a[0], a[1], a[2], {}), r = qa.wlAnalyse(im); m2.push({ G: a[0], C: a[1], T: a[2], du: r.du, dv: r.dv }); }
  const s2 = qa.wlSolve(m2);
  for (let k = 0; k < 3; k++) near(s2.ball[k], cfg2.ball[k], 0.05, 'WL ball offset with sag, collimator and couch faults, ' + 'xyz'[k]);
  near(s2.sag, 0.5, 0.05, 'WL gantry sag recovered'); near(s2.couch[0], 0.4, 0.05, 'WL couch axis x'); near(s2.coll[0], 0.3, 0.05, 'WL collimator offset u');
  near(s2.shift[0], -cfg2.ball[0], 0.05, 'couch correction is minus the ball offset'); }

// ---- star shot
{ const lines = [], cx = 0.6, cy = -0.4; for (let k = 0; k < 6; k++) { const a = 30 * k + 1; lines.push({ ang: a, off: -cx * Math.sin(a * Math.PI / 180) + cy * Math.cos(a * Math.PI / 180) }); }
  const r = qa.starSolve(lines); near(r.radius, 0, 1e-6, 'star: concurrent spokes give radius 0'); near(r.x, cx, 1e-6, 'star: centre x');
  const im = qa.starImage(lines, {}), f = qa.starFind(im), r2 = qa.starSolve(f.lines); ok(f.lines.length === 6, 'star: six spokes found in the image'); near(r2.x, cx, 0.05, 'star: centre from the image x'); near(r2.y, cy, 0.05, 'star: centre from the image y'); near(r2.radius, 0, 0.06, 'star: radius from the image');
  const l2 = lines.map((l, i) => i === 0 ? { ang: l.ang, off: l.off + 1 } : l), r3 = qa.starSolve(l2); ok(r3.radius > 0.2 && r3.radius < 0.6, 'star: one spoke 1 mm off gives a radius of ' + r3.radius.toFixed(3) + ' (between 0.2 and 0.6)'); }

// ---- picket fence
{ const f = { leaf: { pair: 12, bank: 'A', mm: 1.0 }, noise: 0 }, err = qa.picketErrors(f, null, 0, 1), img = qa.picketImage(null, err, {}), r = qa.picketAnalyse(img, null);
  ok(r.worst.pair === 12 && r.worst.bank === 'A', 'picket: the injected leaf (13A) is the worst, found at pair ' + (r.worst.pair + 1) + r.worst.bank);
  near(r.worst.mm, 1.0, 0.05, 'picket: error size of the injected leaf');
  let other = 0; for (let p = 0; p < 40; p++) if (p !== 12) other = Math.max(other, Math.abs(r.A[p][3]), Math.abs(r.B[p][3])); near(other, 0, 0.03, 'picket: the other leaves read zero');
  const rb = qa.picketAnalyse(qa.picketImage(null, qa.picketErrors({ bank: { bank: 'B', mm: -0.7 } }, null, 0, 1), {}), null); near(rb.bankB, -0.7, 0.03, 'picket: bank B offset'); near(rb.bankA, 0, 0.03, 'picket: bank A unaffected');
  const rg = qa.picketAnalyse(qa.picketImage(null, qa.picketErrors({ sag: 0.8 }, null, 90, 1), {}), null); near(rg.bankA, 0.8, 0.03, 'picket: gantry-dependent sag at 90 degrees'); }

// ---- sweeping gap
{ const gaps = [2, 4, 6, 10, 14, 20], d = qa.sweepReadings({ open: 1, trans: 0.015, dlg: 1.7, L: 120, noise: 0 }, gaps, 1), f = qa.dlgFit(gaps, d.R, d.RT, d.L); near(f.dlg, 1.7, 1e-6, 'DLG recovered from noise-free sweeps'); near(f.r2, 1, 1e-9, 'DLG fit r2'); }

// ---- gamma
{ const x = [], r = [], e = []; for (let i = 0; i <= 200; i++) { x.push(i * 0.5); r.push(100 * Math.min(1, Math.max(0, (i * 0.5 - 20) / 20)) * (i * 0.5 < 80 ? 1 : 0)); }
  const g0 = qa.gamma1d(x, r, r, { dd: 3, dta: 3 }); near(g0.max, 0, 1e-9, 'gamma of identical profiles is zero');
  // a sharp edge shifted by s: gamma at the edge = s / DTA
  const sharp = x.map(t => (t < 50 ? 100 : 0)), sh = s => x.map(t => (t + s < 50 ? 100 : 0)), s = 2, g = qa.gamma1d(x, sharp, sh(s), { dd: 3, dta: 4, thr: 10, cap: 5 });
  let mx = 0; for (let i = 0; i < x.length; i++) if (!isNaN(g.gamma[i])) mx = Math.max(mx, g.gamma[i]);
  near(mx, s / 4, 0.02, 'gamma at a sharp edge shifted by 2 mm with 4 mm DTA equals shift/DTA');
  // ramp: gamma = s / sqrt(DTA^2 + (dD/g)^2); ramp 5 %/mm, dd 3 %, dta 3 mm, shift 1 mm
  const ramp = x.map(t => Math.min(100, Math.max(0, 5 * (t - 30)))), rs = x.map(t => Math.min(100, Math.max(0, 5 * (t - 31)))), gr = qa.gamma1d(x, ramp, rs, { dd: 3, dta: 3, thr: 20, norm: 100 });
  const mid = gr.gamma[Math.round(40 / 0.5)], want = 1 / Math.sqrt(9 + Math.pow(3 / 5, 2)); near(mid, want, 0.01, 'gamma on a ramp equals s / sqrt(DTA^2 + (dD/gradient)^2)');
  const flat = x.map(() => 100), g3 = qa.gamma1d(x, flat, flat.map(v => v * 1.03), { dd: 3, dta: 3 }); near(g3.gamma[50], 1, 1e-6, 'gamma of a 3% global dose error is 1 with 3%');
  const A = qa.image(30, 30, 1), B = qa.image(30, 30, 1); A.data.fill(100); B.data.fill(100); const g2 = qa.gamma2d(A, B, { dd: 3, dta: 3 }); near(g2.max, 0, 1e-9, '2D gamma of identical fields is zero');
  B.data.fill(103); const g2b = qa.gamma2d(A, B, { dd: 3, dta: 3 }); near(g2b.mean, 1, 1e-4, '2D gamma of a 3% offset is 1');
  const pass = (d, t, loc) => qa.gammaRun('2d', 'shift', { dd: d, dta: t, local: loc, thr: 10 }).pass, po = qa.gammaRun('2d', 'output', { dd: 3, dta: 3, thr: 10 }).pass, pt = qa.gammaRun('2d', 'output', { dd: 2, dta: 2, thr: 10 }).pass;
  ok(po > 0.999, '3% output error passes 3%/3 mm (' + (100 * po).toFixed(1) + '%): loose criteria hide it'); ok(pt < 0.9, 'the same error fails at 2%/2 mm (' + (100 * pt).toFixed(1) + '%)');
  const ps = pass(3, 3, false), ps1 = pass(1, 1, false); ok(ps > ps1 + 0.1, '3 mm shift: pass rate falls from ' + (100 * ps).toFixed(1) + '% to ' + (100 * ps1).toFixed(1) + '% at 1%/1 mm');
  const pl = qa.gammaRun('2d', 'leaf', { dd: 3, dta: 3, thr: 10 }).pass, pl2 = qa.gammaRun('2d', 'leaf', { dd: 1, dta: 1, thr: 10 }).pass; ok(pl > 0.97 && pl2 < pl, 'one leaf out 2 mm: ' + (100 * pl).toFixed(1) + '% at 3/3, ' + (100 * pl2).toFixed(1) + '% at 1/1'); }

// ---- control limits (hand calculation)
{ const v = [100.2, 99.8, 100.5, 99.9, 100.1], c = qa.controlLimits(v), mean = 100.1, mr = (0.4 + 0.7 + 0.6 + 0.2) / 4, sig = mr * Math.sqrt(Math.PI) / 2;
  near(c.mean, mean, 1e-9, 'control chart mean'); near(c.mrbar, mr, 1e-9, 'mean moving range'); near(c.ucl, mean + 3 * sig, 1e-9, 'upper control limit = mean + 3 sigma'); near(c.ucl - mean, 2.66 * mr, 0.03 * mr, 'limits are about mean +- 2.66 MR-bar');
  const sh = qa.shewhart([0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1].map((x, i) => (i < 8 ? -0.2 : 0.3)), 0, 1); ok(sh.some(s => s.rules.includes(4)), 'rule 4 (eight in a row on one side) fires');
  ok(qa.shewhart([0, 0, 0, 3.5], 0, 1).some(s => s.rules.includes(1)), 'rule 1 fires beyond 3 sigma');
  const ser = qa.outputSeries({ n: 60, seed: 2, drift: { start: 30, rate: 0.15 } }), cl = qa.controlLimits(ser.slice(0, 20)), hits = qa.shewhart(ser, cl.mean, cl.sigma).filter(h => h.i >= 20), first = hits.length ? hits[0].i : -1;
  const tolDay = ser.findIndex(y => Math.abs(y - 100) > 3);
  ok(first >= 30 && (tolDay < 0 || first < tolDay), 'a 0.15%/day drift is flagged on day ' + (first + 1) + ' before the 3% tolerance (' + (tolDay + 1) + ')');
  const quiet = qa.outputSeries({ n: 60, seed: 5 }), qc = qa.controlLimits(quiet.slice(0, 20)); ok(qa.shewhart(quiet, qc.mean, qc.sigma).filter(h => h.rules.includes(1)).length <= 1, 'no drift: at most a rare isolated rule-1 alarm'); }

// ---- profile stats and beam faults
{ const base = qa.beamProfile('x6', {}), b = qa.profileStats(base), t = qa.profileStats(qa.beamProfile('x6', { tilt: 2 })), e = qa.profileStats(qa.beamProfile('x6', { energy: 0.04 }));
  ok(b.sym < 0.1, 'baseline profile symmetric (' + b.sym.toFixed(3) + '%)'); ok(t.sym - b.sym > 1.0, 'a 2%/10 cm tilt raises symmetry by ' + (t.sym - b.sym).toFixed(2) + '%'); ok(Math.abs(t.flat - b.flat) < Math.abs(t.sym - b.sym) + 5, 'tilt reported');
  ok(Math.abs(e.flat - b.flat) > 0.3, 'a 4% energy change moves flatness by ' + (e.flat - b.flat).toFixed(2) + '%'); ok(qa.beamQuality('x6', 0.03) / qa.beamQuality('x6', 0) - 1 < -0.005 || qa.beamQuality('x6', 0.03) / qa.beamQuality('x6', 0) - 1 > 0.005, 'energy change shows in TPR20,10: ' + (100 * (qa.beamQuality('x6', 0.03) / qa.beamQuality('x6', 0) - 1)).toFixed(2) + '%');
  const r0 = qa.electronR50('e12', 0); near(r0, BL.beams.get('e12').quality.R50, 0.15, 'electron R50 from the model agrees with the model quality value'); const est = qa.electronFromRatio('e12', qa.electronRatio('e12', 0.02)); near(est.dR50, qa.electronR50('e12', 0.02) - r0, 0.01, 'electron R50 change recovered from the two-depth ratio'); }

// ---- mechanical, imaging
{ const m = qa.mechMachine(5), img = qa.lightRadImage(m, {}), r = qa.lightRadAnalyse(img, m); near(r.x1.jaw, m.jaw.x1, 0.05, 'radiation edge x1 equals the jaw error'); near(r.y2.jaw, m.jaw.y2, 0.05, 'radiation edge y2 equals the jaw error'); near(r.x2.diff, m.jaw.x2 - m.light.x2, 0.05, 'light minus radiation difference on x2');
  for (const s of [0.97, 1, 1.02]) near(qa.rulerScale(qa.rulerImage(s, {})).scale, s, 0.001, 'ruler scale ' + s);
  const mod = qa.barModulation(qa.barImage({ sigma: 0.4 })); ok(mod[0].mod > mod[5].mod && mod[0].mod > 0.6, 'bar modulation falls with frequency (' + mod.map(x => x.mod.toFixed(2)).join(', ') + ')');
  const cr = qa.cbctRois(qa.cbctImage({ offset: 12, cup: 40, noise: 0, seed: 1 })); near(cr.centre, 12 + 40 * 12.5 / 784, 0.05, 'CBCT centre number (offset plus the cupping inside the ROI)'); near(cr.uniformity, 40 * Math.pow(18 / 28, 2), 1.2, 'CBCT cupping measured from the ROIs'); }

// ---- QA day
{ let allOk = true, nf = 0; for (let s = 1; s <= 200; s++) { const m = qa.dayMachine(s), dec = {}; for (const t of qa.DAY_TESTS) { const rd = qa.dayReading(m, t.id); dec[t.id] = qa.dayTruth(rd, t); const f = m.truth[t.id].fault; nf += f ? 1 : 0; if (!f && dec[t.id] !== 'treat') allOk = false; if (f && dec[t.id] === 'treat') allOk = false; }
    const sc = qa.dayScore(m, dec); if (sc.right !== sc.n) allOk = false; }
  ok(allOk, 'QA day, 200 seeds: the truthful decision treats every good test, never treats a fault, and scores full marks (' + nf + ' faults)');
  const m = qa.dayMachine(9), dec = {}; for (const t of qa.DAY_TESTS) dec[t.id] = 'treat'; const sc = qa.dayScore(m, dec); ok(sc.missed === qa.DAY_TESTS.filter(t => m.truth[t.id].fault).length, 'treating everything under-calls every fault'); }

// ---- tolerances: each has a source, and nothing from a report without one
{ const bad = Object.values(qa.TOL).filter(t => !t.src || (t.src !== 'teach' && !qa.CITES[t.src])); ok(bad.length === 0, 'every tolerance names a source that is cited or marked as a teaching value (' + Object.keys(qa.TOL).length + ' tolerances)'); }

// ---- the pages
{ const ids = ['wl', 'star', 'picket', 'dlg', 'output', 'symmetry', 'lightfield', 'imaging', 'gamma', 'qaday'], have = (BL.PRESETS.qa || []).map(p => p.id); ok(ids.every(i => have.includes(i)), 'all ten presets are registered');
  for (const i of ids) { app.visit('qa-' + i); app.pump(3); ok(app.errors.length === 0, 'preset ' + i + ' opens'); }
  app.visit('qa-wl'); app.click('#qa-wl-set'); app.pump(2); ok(app.text('#qa-wl-shift').includes('Couch correction'), 'WL page: the standard set produces a couch correction');
  app.visit('qa-gamma'); app.click('#qa-g-table'); app.pump(2); ok(!!app.document.getElementById('qa-g-compare'), 'gamma page: the comparison table appears');
  ok(/3 mm shift: [\d.]+% of the points pass at 3% \/ 3 mm, [\d.]+% at 2% \/ 2 mm/.test(app.text('.wb-statusline')) && !!app.$('#qa-g-see'), 'gamma page: the outcome of the comparison stands in the status line, with a way to the table', app.text('.wb-statusline'));
  app.click('#qa-g-see'); app.input('#qa-g-dd', '2'); app.pump(1); ok(!app.$('#qa-g-see') && /threshold/.test(app.text('.wb-statusline')), 'gamma page: a changed criterion takes the old comparison away', app.text('.wb-statusline'));
  app.visit('qa-output'); app.click('#qa-out-new'); app.pump(2); ok(app.text('#qa-out-first').length > 0, 'output page: result text'); app.click('#qa-out-drift [data-v=none]'); app.pump(2);
  app.visit('qa-symmetry'); app.input('#qa-pro-tilt', '3'); app.pump(2); ok(app.text('#qa-pro-verdict').includes('over'), 'symmetry page: a 3%/10 cm tilt is out of tolerance (' + app.text('#qa-pro-change') + ')');
  app.visit('qa-lightfield'); app.pump(2); ok(!!app.document.getElementById('qa-light-table'), 'light-field page: table present');
  for (const k of ['jaw', 'laser', 'couch', 'safety']) { app.click('#qa-mech-kind [data-v=' + k + ']'); app.pump(2); ok(app.errors.length === 0, 'mechanical sub-test ' + k + ' opens'); }
  app.visit('qa-imaging'); for (const k of ['scale', 'res', 'cbct', 'coinc']) { app.click('#qa-img-kind [data-v=' + k + ']'); app.pump(2); ok(app.errors.length === 0, 'imaging sub-test ' + k + ' opens'); }
  app.visit('qa-beam'); for (const k of ['quality', 'wedge', 'electron', 'profile', 'output']) { app.click('#qa-beam-kind [data-v=' + k + ']'); app.pump(2); ok(app.errors.length === 0, 'beam sub-test ' + k + ' opens'); }
  app.visit('qa-qaday'); app.click('#qa-day-all'); app.pump(2); for (const t of qa.DAY_TESTS) app.click('#qa-day-dec-' + t.id + ' [data-v=treat]'); app.click('#qa-day-finish'); app.pump(2); ok(!!app.document.getElementById('qa-day-feedback') && !!app.document.getElementById('qa-day-score'), 'QA day: feedback appears after finishing'); }
// ---- every test is a set-up of its own: in the switcher, reached by its address, and its tab or its button writes the address
{ const link = BL.link; let wrote = ''; BL.link = (r, name) => { if (link(r, name) !== false) wrote = r; }; const hash = () => wrote, tabOf = () => (T.find(t => 'qa-' + t.arg === wrote) || {}).tab, T = qa.tests, set = BL.PRESETS.qa || [];
  ok(T.length === 29 && new Set(T.map(t => t.arg)).size === T.length && T.every(t => set.some(p => p.id === t.arg && p.title && p.group)), 'each of the ' + T.length + ' tests is a set-up with a title and a group');
  const no = ['tolerances', 'safety', 'qaday'], wrong = [];
  for (const t of T) {
    app.visit('qa-' + t.arg); app.pump(3);
    const body = app.$('.wb-stage-body'), pics = body ? body.querySelectorAll('canvas').length : 0, tab = app.$('#qa-tab [aria-selected="true"]');
    if (app.errors.length || !tab || tab.id !== 'qa-tab-' + t.tab || (no.includes(t.arg) ? pics > 0 : pics < 1) || !app.$('#qa-wb')) wrong.push(t.arg + ' ' + pics + ' ' + (tab && tab.id));
  }
  ok(!wrong.length, 'each address opens its own test with its tab marked and a picture on the stage (the three without a picture: ' + no.join(', ') + ')', wrong.join('; '));
  app.visit('qa'); app.pump(2); app.click('#qa-tab-mlc'); app.pump(2); ok(tabOf() === 'mlc' && !!app.$('#qa-mlc-kind'), 'the MLC tab writes its address', hash());
  app.click('#qa-mlc-kind [data-v=speed]'); app.pump(2); ok(hash() === 'qa-speed', 'the leaf-speed test writes its address', hash());
  app.click('#qa-tab-iso'); app.pump(2); ok(tabOf() === 'iso', 'back on the isocentre tab', hash());
  app.visit('qa-nosuchtest'); app.pump(2); ok(app.errors.length === 0 && !!app.$('#qa-wb'), 'an unknown address opens the page');
}
// ---- the pictures are sized by the kit: no canvas of these two files is made at a fixed size and shown as it is
{ const { readFileSync } = await import('node:fs'); const src = ['qa.js', 'qa_tests.js'].map(f => readFileSync(new URL('../src/mods/' + f, import.meta.url), 'utf8')).join('\n');
  ok(!/style:\s*'[^']*(width|height):\s*\d+px/.test(src) && !/<details|h\('details'/.test(src) && !/calm\b.*qa-calm/.test(src), 'no fixed picture sizes and no native details in the source'); }

console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
