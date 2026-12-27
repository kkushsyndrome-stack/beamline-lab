// Tests for src/content/t_set2.js (tutorial set 2: CT and proton practicals): schema, routes, references, wording, and every
// numeric answer reproduced through the simulators' own pure functions (BL.ct, BL.particles), with the settings the steps give.
//   node tools/t_set2.mjs        (about 3 to 5 minutes: the CT scans and the Monte Carlo runs are real)
import { boot } from './dom.mjs';
import fs from 'node:fs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/ct.js', 'mods/particles.js', 'mods/learn.js'], content: ['content/00_refs.js', 'content/c_imaging.js', 'content/t_set2.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, C = BL.ct, P = BL.particles;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const T0 = Date.now();
const src = fs.readFileSync(new URL('../src/content/t_set2.js', import.meta.url), 'utf8');

// ---- registry, ids, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z0-9]+)'/g)].map(m => m[1]);
ok(ids.length >= 10 && ids.length <= 12 && new Set(ids).size === ids.length, 'tutorial ids are unique (' + ids.length + '): ' + ids.join(', '));
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(T.every(Boolean), 'every id is registered in BL.TUTORIALS');
ok(BL.TUTORIALS.filter(t => ids.includes(t.id)).length === ids.length, 'no id is registered twice');
const others = [];
for (const f of fs.readdirSync(new URL('../src/content/', import.meta.url))) if (/^t_.*\.js$/.test(f) && f !== 't_set2.js') for (const m of fs.readFileSync(new URL('../src/content/' + f, import.meta.url), 'utf8').matchAll(/id: '([a-z0-9]+)', title:/g)) others.push(m[1]);
for (const f of ['learn.js']) for (const m of fs.readFileSync(new URL('../src/mods/' + f, import.meta.url), 'utf8').matchAll(/addTutorial\(\{ id: '([a-z0-9]+)'/g)) others.push(m[1]);
ok(!ids.some(i => others.includes(i)), 'no id clashes with the tutorials in the other content/t_*.js files or learn.js (' + others.length + ' others checked)');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const coverage = ['coverage_matrix.md', 'coverage_hp.md', 'coverage_dimp.md'].map(f => fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/' + f, import.meta.url), 'utf8')).join('\n'); // modules of all three pathways
const areas = BL.AREAS.map(a => a[0]);
for (const t of T) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps (5 to 9)');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 200), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol > 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 150), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 30 && t.minutes <= 60 && t.title && t.summary && t.wrap && t.wrap.length > 300 && t.needs && areas.includes(t.area), t.id + ': level, minutes, summary, needs, area and wrap present');
  ok(t.modules.length >= 2 && t.modules.every(m => coverage.includes('`' + m + '`')), t.id + ': module ids are in coverage_matrix section D (' + t.modules.join(', ') + ')');
  ok(t.refs.length >= 2 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter reference is a bare chapter number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset');
  }
  ok(t.steps.some(s => s.go), t.id + ': has at least one go link');
}
const all = JSON.stringify(T);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all), 'no mention of A\x49');
ok(!/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|Tomotherapy|CyberKnife|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW|IBA|Hitachi|Mevion|GE Healthcare|Canon|Toshiba)/.test(all), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(all), 'no emoji');
const us = (all.match(/\b\w*(ization|izations|ize[sd]?|izing|center(ed|s)?|color|analyz\w*|behavior|neighbor|artifact)\b/gi) || []).filter(w => !/^sizes?$/i.test(w));
ok(us.length === 0, 'Australian spelling: no US forms found ' + JSON.stringify([...new Set(us)]));
ok(!/<\/script/i.test(src) && !/\$\{/.test(src) && src.length < 150000, 'source has no closing script tag, no template substitutions, under 150 KB (' + Math.round(src.length / 1024) + ' KB)');
ok(!/TG-?66[^.]{0,80}(±|\+\/-|tolerance of)/i.test(all), 'no TG-66 tolerance quoted');

// ---- every go route renders; every tutorial opens and steps through to its wrap-up
for (const r of new Set(T.flatMap(t => t.steps.filter(s => s.go).map(s => s.go[0])))) {
  try { app.visit(r); app.pump(2); ok(app.errors.length === 0, 'route ' + r + ' renders without errors'); } catch (e) { ok(false, r + ' threw ' + e.message); }
  if (r.startsWith('ct-')) try { C.state() && (C.state().job = null); } catch (e) { /* leave */ }
}
for (const t of T) {
  app.visit('tutorial-' + t.id); app.pump(2);
  let guard = 0; while (app.document.getElementById('tut-next') && guard++ < 12) { app.click('#tut-next'); app.pump(1); }
  ok(app.errors.length === 0 && !!app.document.getElementById('tut-wrapup') && app.document.getElementById('tut-reading'), 'tutorial page ' + t.id + ' steps through to the wrap-up and reading list');
}
app.visit('home');

// ---- numeric answers
const nm = id => { const t = T.find(x => x.id === id), o = []; for (const s of t.steps) for (const a of asksOf(s)) if (a.ans !== undefined) o.push(a); return o; };
const f = (x, d = 2) => (+x).toFixed(d);
const seen = {};
// vals: one array per numeric ask, in order; the first value of each is the canonical one (seed 1, the exact region given); the others are
// variants (another noise seed, a region a little larger or smaller, 20 000 instead of 60 000 histories) that the tolerance must also cover.
function expectAll(id, vals, dec) {
  const asks = nm(id); seen[id] = true;
  ok(asks.length === vals.length, id + ': ' + asks.length + ' numeric asks, ' + vals.length + ' reproduced');
  asks.forEach((a, i) => {
    const v = vals[i]; if (!v) return;
    const bad = v.filter(x => !(Math.abs(x - a.ans) <= a.tol));
    const centred = Math.abs(v[0] - a.ans) <= 0.6 * a.tol;
    ok(bad.length === 0 && centred, id + '#' + (i + 1) + ' ans ' + a.ans + ' ± ' + a.tol + ' ; simulator ' + v.map(x => f(x, dec || 3)).join(' | ') + (centred ? '' : '  (answer is not centred on the canonical value)'));
  });
}

// ================= CT =================
const DEF = { metal: 'none', motion: 0, kvp: 120, filt: 8, mas: 200, ndet: 512, nproj: 720, sfov: 40, slice: 5, bowtie: true, noise: true, seed: 1, ring: false, n: 384, fov: 0, cx: 0, cy: 0, kernel: 'shepp', bhc: true, mar: false };
const P0 = (id, patch) => Object.assign({}, DEF, C.PRESETS.find(p => p.id === id).set, patch || {});
const acq = st => ({ phantom: st.phantom, metal: st.metal, motion: st.motion, kvp: st.kvp, filt: st.filt, mas: st.mas, ndet: st.ndet, nproj: st.nproj, sfov: st.sfov, slice: st.slice, bowtie: st.bowtie, noise: st.noise, seed: st.seed, ring: st.ring ? { s: 4, gain: 1.05 } : null, nsub: 2 });
const rec = st => ({ n: st.n, fov: Math.min(st.fov || st.sfov, st.sfov), cx: st.cx, cy: st.cy, kernel: st.kernel, bhc: st.bhc, mar: st.mar });
const cache = {};
const scan = st => { const k = JSON.stringify([acq(st), rec(st)]); if (!cache[k]) { const s = C.project(acq(st)); cache[k] = { s, im: C.reconstruct(s, rec(st)) }; } return cache[k]; };
const hu = (im, x, y, r) => C.hu(im, x, y, r);
// the page's own state must be the one this test assumes
{ app.visit('ct-ring'); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, 60000);
  const st = C.state().st, mine = P0('ring'); const keys = Object.keys(mine).filter(k => k !== 'after');
  ok(keys.every(k => JSON.stringify(st[k]) === JSON.stringify(mine[k])), 'the page state for ct-ring equals the settings used here (' + keys.length + ' fields compared)');
  const pg = hu(C.state().img, 4, 0, 0.2).mean, mine2 = hu(scan(mine).im, 4, 0, 0.2).mean; ok(Math.abs(pg - mine2) < 1e-6, 'the page image and the test image agree at the ring: ' + f(pg) + ' vs ' + f(mine2));
  app.visit('home'); }

// ---- ctcalib
{
  const ed = P0('edphantom'), a = scan(ed), ins = nm => a.s.phantom.inserts.find(q => q.name === nm);
  const ed2 = scan(Object.assign({}, ed, { seed: 2 })), e80 = scan(Object.assign({}, ed, { kvp: 80 })), e80b = scan(Object.assign({}, ed, { kvp: 80, seed: 2 }));
  const pts = (sc, r) => sc.s.phantom.inserts.map(q => [hu(sc.im, q.x, q.y, r !== undefined ? r : 0.6 * q.r).mean, C.red(q.m)]);
  const fit = C.fitCurve(pts(a)), fit2 = C.fitCurve(pts(ed2)), f80 = C.fitCurve(pts(e80)), f80b = C.fitCurve(pts(e80b));
  const bone = ins('Cortical bone'), lung = ins('Lung, inhale');
  const diff = (sc) => hu(sc.im, bone.x, bone.y, 0.9).mean - C.expectedHU('bone', sc === e80 || sc === e80b ? 80 : 120, 8, 20);
  const sb = (T_, L, scanKv, calKv) => { const curve = C.predictedCurve(calKv, 8).points, huT = C.expectedHU(T_, scanKv, 8, 20), tru = C.red(T_) * L + (20 - L), est = C.redOf(curve, huT) * L + C.redOf(curve, 0) * (20 - L); return (est - tru) * 10; };
  expectAll('ctcalib', [
    [hu(a.im, -11.5, 0, 0.9).mean, hu(ed2.im, -11.5, 0, 0.9).mean, hu(a.im, -11.5, 0, 0.8).mean, hu(a.im, -11.5, 0, 1.0).mean],
    [hu(a.im, 0, 9, 0.9).mean, hu(ed2.im, 0, 9, 0.9).mean, hu(a.im, 0, 9, 0.8).mean, hu(a.im, 0, 9, 1.0).mean],
    [diff(a), diff(ed2), hu(a.im, -11.5, 0, 0.8).mean - C.expectedHU('bone', 120, 8, 20)],
    [1000 * fit.lower.b, 1000 * fit2.lower.b], [1000 * fit.upper.b, 1000 * fit2.upper.b], [fit.knee, fit2.knee],
    [hu(e80.im, -11.5, 0, 0.9).mean, hu(e80b.im, -11.5, 0, 0.9).mean, hu(e80.im, -11.5, 0, 1.0).mean], [1000 * f80.upper.b, 1000 * f80b.upper.b],
    [sb('bone', 3, 80, 120)], [sb('bone', 3, 140, 120)]]);
  // the page's own sandbox, driven by the page, gives the same error
  BL.store.set('ct', {}); app.visit('ct-edphantom'); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, 60000);
  app.click('#ct-sb-scan-80'); app.pump(2); const txt = app.text('#ct-sb-out'); const m = txt.match(/Error\s*([+−-])\s*([0-9.]+)\s*mm/);
  ok(!!m && Math.abs((m[1] === '+' ? 1 : -1) * parseFloat(m[2]) - sb('bone', 3, 80, 120)) < 0.06, 'the page sandbox reads the same error (80 kV scan, 120 kV curve): ' + (m ? m[1] + m[2] : txt.slice(0, 80)));
  app.click('#ct-tab-cal'); app.click('#ct-cal-save'); const sv = BL.store.get('ctcal', null); ok(sv && sv.kvp === 120 && sv.points.length === 3, 'Save for the planning system stores the 120 kV curve (3 points)');
  app.visit('home');
}
// ---- ctnoisedose
{
  const st = P0('noise'), s0 = scan(st);
  const dx = st.sfov / st.n, rc = { n: 96, fov: 96 * dx, cx: 0, cy: 0, kernel: st.kernel, bhc: st.bhc, mar: false }, series = [];
  [25, 50, 100, 200, 400, 800].forEach((m, i) => { C.applyNoise(s0.s, { mas: m, noise: true, seed: 100 + i + 1 }); series.push([m, hu(C.reconstruct(s0.s, rc), 0, 0, 3).sd]); });
  const lf = pts => { const L = pts.map(p => [Math.log(p[0]), Math.log(p[1])]), k = L.length; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const p of L) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; } return (k * sxy - sx * sy) / (k * sxx - sx * sx); };
  const s200 = scan(Object.assign({}, st, { mas: 200 })), s200b = scan(Object.assign({}, st, { mas: 200, seed: 2 })), s50b = scan(Object.assign({}, st, { seed: 2 })), sl25 = scan(Object.assign({}, st, { mas: 200, slice: 2.5 })), sl25b = scan(Object.assign({}, st, { mas: 200, slice: 2.5, seed: 2 }));
  const sd = sc => hu(sc.im, 0, 0, 3).sd;
  expectAll('ctnoisedose', [[sd(scan(st)), sd(s50b)], [lf(series)], [series[0][1]], [series[5][1]], [sd(s200), sd(s200b)],
    [C.ctdi(120, 8, 200, 'body')], [C.ctdi(120, 8, 200, 'body') * 40], [C.ctdi(120, 8, 800, 'body')], [sd(sl25), sd(sl25b)]]);
  app.visit('ct-noise'); await app.until(() => { const v = C.state(); return v && !v.job && v.img && !v.series && v.noisePts; }, 120000);
  const pg = C.state().noisePts; ok(pg && pg.length === 6 && Math.abs(pg[0][1] - series[0][1]) < 1e-6 && Math.abs(pg[5][1] - series[5][1]) < 1e-6, 'the page series equals the test series: ' + (pg ? pg.map(p => f(p[1], 1)).join(' ') : 'none'));
  app.visit('home');
}
// ---- ctkernel
{
  const st = P0('resolution'), sc = scan(st), ph = sc.s.phantom, w = k => C.wire(sc.s, Object.assign({}, rec(st), { kernel: k }), ph.wire.x, ph.wire.y, ph.wire.dia);
  const st2 = Object.assign({}, st, { seed: 2 }), sc2 = scan(st2), w2 = k => C.wire(sc2.s, Object.assign({}, rec(st2), { kernel: k }), ph.wire.x, ph.wire.y, ph.wire.dia);
  const sdk = (k, s = sc, stt = st) => hu(C.reconstruct(s.s, Object.assign({}, rec(stt), { kernel: k })), 0, -2.5, 1.2).sd;
  expectAll('ctkernel', [[1 / (2 * st.sfov / st.ndet)], [w('shepp').f50, w2('shepp').f50], [w('shepp').fwhm, w2('shepp').fwhm], [w('soft').f50, w2('soft').f50], [w('bone').f50, w2('bone').f50], [w('bone').f10, w2('bone').f10],
    [sdk('soft'), sdk('soft', sc2, st2)], [sdk('bone'), sdk('bone', sc2, st2)]]);
  const disc = k => hu(C.reconstruct(sc.s, Object.assign({}, rec(st), { kernel: k })), -6, -5.5, 0.6).mean;
  ok(Math.abs(disc('soft') - disc('bone')) < 2 && disc('soft') > 8 && disc('soft') < 14, 'the 1% disc reads about 11 HU with both kernels: ' + f(disc('soft'), 1) + ' and ' + f(disc('bone'), 1));
  ok(w('soft').f50 < w('shepp').f50 && w('shepp').f50 < w('bone').f50, 'MTF50 rises soft < standard < bone');
}
// ---- ctcupping
{
  const st = P0('cupping'), sc = scan(st), off = (s, stt) => C.reconstruct(s, Object.assign({}, rec(stt), { bhc: false })), on = (s, stt) => C.reconstruct(s, Object.assign({}, rec(stt), { bhc: true }));
  const cen = im => hu(im, 0, 0, 1.5).mean, edge = im => hu(im, 13, 0, 1.5).mean;
  const imOff = off(sc.s, st), imOn = on(sc.s, st);
  const st80 = Object.assign({}, st, { kvp: 80 }), s80 = C.project(acq(st80)), i80 = off(s80, st80);
  const st20 = Object.assign({}, st, { phantom: 'water' }), s20 = C.project(acq(st20)), i20 = off(s20, st20);
  const st2 = Object.assign({}, st, { seed: 2 }); const imOff2 = off(C.project(acq(st2)), st2);
  const rd = (cen(imOff)) / 1000 * 100;
  expectAll('ctcupping', [[cen(imOff), cen(imOff2), hu(imOff, 0, 0, 3).mean], [edge(imOff), hu(imOff, 13, 0, 1.0).mean], [cen(imOff) - edge(imOff)], [cen(imOn) - edge(imOn)], [cen(i80) - edge(i80)], [hu(i20, 0, 0, 1.5).mean], [-rd]]);
  ok(Math.abs(cen(imOn)) < 1 && Math.abs(edge(imOn)) < 1, 'with the correction both regions read 0 HU: ' + f(cen(imOn)) + ', ' + f(edge(imOn)));
}
// ---- ctmetal
{
  const st = P0('metal'), stn = Object.assign({}, st, { noise: false }), rm = (s, stt, mar) => C.reconstruct(s, Object.assign({}, rec(stt), { mar }));
  const sN = C.project(acq(stn)), mid = im => hu(im, 0, 0, 1);
  const none = Object.assign({}, stn, { metal: 'none' }), sNone = C.project(acq(none));
  const sY = C.project(acq(st)), sY2 = C.project(acq(Object.assign({}, st, { seed: 2 }))), sY3 = C.project(acq(Object.assign({}, st, { seed: 3 })));
  const hv = Object.assign({}, st, { kvp: 140, mas: 800, slice: 10 }), sH = C.project(acq(hv)), sH2 = C.project(acq(Object.assign({}, hv, { seed: 2 })));
  const marOn = [mid(rm(sY, st, true)).mean, mid(rm(sY2, st, true)).mean, mid(rm(sY3, st, true)).mean], curve = C.predictedCurve(120, 8).points;
  const redErr = h => 100 * (C.red('muscle') - C.redOf(curve, h)) / C.red('muscle');
  const nOff = [mid(rm(sY, st, false)).mean, mid(rm(sY2, st, false)).mean, mid(rm(sY3, st, false)).mean];
  expectAll('ctmetal', [[mid(rm(sN, stn, false)).mean, hu(rm(sN, stn, false), 0, 0, 0.8).mean, hu(rm(sN, stn, false), 0, 0, 1.2).mean], [mid(rm(sN, stn, true)).mean], [mid(rm(sNone, none, false)).mean],
    nOff, marOn, [mid(rm(sH, hv, false)).mean, mid(rm(sH2, hv, false)).mean], [C.ctdi(140, 8, 800, 'body')], [redErr(marOn[0]), redErr(-60), redErr(marOn[1])]]);
  const sd = mid(rm(sY, st, false)).sd; ok(sd > 700, 'with noise and no artefact reduction the SD between the hips is large (' + f(sd, 0) + ' HU)');
  ok(mid(rm(sH, hv, true)).mean > -100 && mid(rm(sH, hv, true)).mean < 20, 'at 140 kV, 800 mAs, 10 mm, artefact reduction brings the region to about -46 HU: ' + f(mid(rm(sH, hv, true)).mean, 1));
}
// ---- ctslice
{
  const st = P0('partial'), r = (s, x, y, rr) => hu(scan(s).im, x, y, rr);
  const s1 = Object.assign({}, st, { slice: 1 }), s5 = Object.assign({}, st, { slice: 5 });
  const nz = sl => Object.assign({}, st, { slice: sl, noise: true });
  const nz2 = sl => Object.assign({}, st, { slice: sl, noise: true, seed: 2 });
  const th = r(st, 0, 5, 0.6).mean, en = r(st, -4, 0, 0.6).mean;
  expectAll('ctslice', [[th, hu(scan(st).im, 0, 5, 0.5).mean], [en, hu(scan(st).im, -4, 0, 0.5).mean, hu(scan(st).im, 4, 0, 0.6).mean], [en / th], [r(s1, -4, 0, 0.6).mean, r(s5, -4, 0, 0.6).mean],
    [r(st, 0, -5, 0.2).mean, r(st, 0, -5, 0.15).mean], [r(s5, 0, -5, 0.2).mean, r(s1, 0, -5, 0.2).mean], [r(nz(10), -7, -4, 1.5).sd, r(nz2(10), -7, -4, 1.5).sd], [r(nz(1), -7, -4, 1.5).sd, r(nz2(1), -7, -4, 1.5).sd]]);
}
// ---- ctring
{
  const st = P0('ring'), ctl = Object.assign({}, st, { ring: false }), a = scan(st).im, fixd = scan(ctl).im, pitch = st.sfov / st.ndet;
  const a2 = scan(Object.assign({}, st, { seed: 2 })).im, f2 = scan(Object.assign({}, ctl, { seed: 2 })).im;
  expectAll('ctring', [[hu(a, 0, 0, 3).mean, hu(a2, 0, 0, 3).mean], [hu(a, 4, 0, 0.2).mean, hu(a2, 4, 0, 0.2).mean, hu(a, 4.0166, 0, 0.2).mean], [hu(a, 2.5, 0, 0.2).mean, hu(a2, 2.5, 0, 0.2).mean], [hu(a, 0, 4, 0.2).mean, hu(a2, 0, 4, 0.2).mean, hu(a, -4, 0, 0.2).mean],
    [4.0 / pitch, 40 / (Math.round(pitch * 100) / 10)], [hu(fixd, 4, 0, 0.2).mean, hu(f2, 4, 0, 0.2).mean]]);
  ok(hu(a, 4, 0, 0.2).mean < -3 && Math.abs(hu(fixd, 4, 0, 0.2).mean) < 3, 'the ring is real: ' + f(hu(a, 4, 0, 0.2).mean, 1) + ' HU on it, ' + f(hu(fixd, 4, 0, 0.2).mean, 1) + ' without the fault');
}

// ================= protons =================
// ---- ptbragg
const mcb = (E, spr, hist, seed) => { const job = P.mcJob({ E, sigE: E * spr / 100, h: 0.1, tune: true, seed: seed || 7 }); job.run(hist); return job.result(); };
{
  const r = mcb(150, 0, 60000), r20 = mcb(150, 0, 20000), rs = mcb(150, 1, 60000), rs20 = mcb(150, 1, 20000), r100 = mcb(100, 0, 60000);
  const an = P.braggCurve(150, 0), ans = P.braggCurve(150, 1.5), fit = P.fitPower(10, 250, 'water');
  const R150 = P.rangeOf(150, 'water');
  expectAll('ptbragg', [[R150], [P.straggling(150, 'water') * 10], [r.m.r80, r20.m.r80, an.r80], [r.m.r90, r20.m.r90], [r.m.ratio, r20.m.ratio, an.ratio], [r.m.falloff * 10, r20.m.falloff * 10, an.falloff * 10],
    [r.Erun, r20.Erun], [r.m.width80, r20.m.width80], [10 * ans.sig, 10 * Math.hypot(ans.sigStrag, ans.sigSpread)], [rs.m.falloff * 10, rs20.m.falloff * 10, ans.falloff * 10], [rs.m.ratio, rs20.m.ratio],
    [R150 * Math.pow(100 / 150, fit.p), 15.77 * Math.pow(2 / 3, 1.793)], [r100.m.r80]]);
  ok(Math.abs(fit.p - 1.793) < 0.001, 'the fitted exponent p is 1.793: ' + f(fit.p, 4));
  ok(Math.abs(r.m.r90 - r.m.r80 + 0.055) < 0.02, 'R80 - R90 = 0.55 mm: ' + f(10 * (r.m.r80 - r.m.r90), 2) + ' mm');
  // the page, driven: 60 000 histories at 150 MeV
  app.visit('particles-bragg'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')), 90000);
  app.input('#pt-bragg-E', '150'); app.input('#pt-bragg-spread', '0');
  app.input('#pt-bragg-n', '60000'); app.click('#pt-bragg-run'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')) && /60[   ,]?000/.test(app.text('#pt-bragg-status')), 90000);
  ok(/15\.75[34]/.test(app.text('#pt-bragg-tbl')) && /source energy 150\.00 MeV/.test(app.text('#pt-bragg-status')), 'the Bragg page at 150 MeV, zero spread and 60000 histories shows R80 about 15.754 cm and source energy 150.00 MeV: ' + app.text('#pt-bragg-status').slice(0, 120));
  app.visit('home');
}
// ---- ptsobp
{
  const w = (range, mod, sp) => P.sobpWeights({ range, mod: Math.min(mod, range - 0.5), spreadPct: sp || 0 });
  const pe = (range, sp) => 100 / P.braggCurve(P.sobpBasis({ range, mod: 5, spreadPct: sp || 0 }).energies[0], P.sobpBasis({ range, mod: 5, spreadPct: sp || 0 }).energies[0] * (sp || 0) / 100).ratio;
  const w0 = w(12, 5), w2 = w(12, 2), w8 = w(12, 8), w115 = w(12, 11.5), w20 = w(20, 10), ws = w(12, 5, 1);
  const manual = (nn) => { const b = P.sobpBasis({ range: 12, mod: 5, spreadPct: 0, n: nn, ext: 0 }); return { b, fit: P.sobpWeights(b), eq: P.sobpSum(b, b.curves.map(() => 1)) }; };
  const m12 = manual(12), m20 = manual(20);
  expectAll('ptsobp', [[100 * w0.entrance], [pe(12)], [w0.d90 - w0.p90], [100 * w2.entrance], [100 * w8.entrance], [100 * w115.entrance], [10 * (w0.d20 - w0.d80)], [10 * (w20.d20 - w20.d80)], [100 * w20.entrance],
    [10 * (ws.d20 - ws.d80)], [pe(12, 1)], [100 * m12.fit.flatness], [100 * m12.eq.flatness], [100 * m20.fit.flatness]]);
  // the page, driven in manual mode
  app.visit('particles-sobp'); app.click('#pt-sobp-mode-manual'); app.pump(2); const t1 = app.text('#pt-sobp-out'); const fl = parseFloat((t1.match(/Flatness[^0-9]*([0-9.]+)/) || [])[1]);
  ok(Math.abs(fl - 100 * m12.fit.flatness) < 0.1, 'the page in manual mode (12 peaks, least squares weights) shows flatness ' + fl + ' vs ' + f(100 * m12.fit.flatness, 2));
  app.click('#pt-sobp-equal'); const t2 = app.text('#pt-sobp-out'); const fe = parseFloat((t2.match(/Flatness[^0-9]*([0-9.]+)/) || [])[1]); ok(Math.abs(fe - 100 * m12.eq.flatness) < 0.5, 'the page with equal weights shows flatness ' + fe + ' vs ' + f(100 * m12.eq.flatness, 2));
  app.input('#pt-sobp-n', '20'); const t3 = app.text('#pt-sobp-out'); const f20 = parseFloat((t3.match(/Flatness[^0-9]*([0-9.]+)/) || [])[1]); ok(Math.abs(f20 - 100 * m20.fit.flatness) < 0.1, 'the page with 20 peaks shows flatness ' + f20 + ' vs ' + f(100 * m20.fit.flatness, 2));
  app.visit('home');
}
// ---- ptrange
{
  const sl = P.slab('bone', 2, 150), sll = P.slab('lung', 6, 150), Rw = P.rangeOf(150, 'water');
  const mcs = (slabs, seed) => { const j = P.mcJob({ E: 150, h: 0.1, tune: true, slabs, seed }); j.run(20000); return j.result(); };
  const run = seed => ({ w: mcs([], seed), b: mcs([['bone', 4, 6]], seed), l: mcs([['lung', 4, 10]], seed) });
  const A1 = run(11), A2 = run(12);
  const wetL = Rw - P.rangeThrough(150, [['water', 4], ['lung', 6]]).depth, wetB = Rw - P.rangeThrough(150, [['water', 4], ['bone', 2]]).depth;
  const rob = (z2, mod, margin, gap, shift, lat) => { mod = Math.min(mod, z2 - 0.5); const z1 = z2 - mod, R = z2 + margin, unc = P.rangeUnc(R, 3.5, 1), rd = P.robustDepth({ z2, mod, margin }), zo = z2 + gap; let tmin = 1e9, omax = 0;
    for (let z = z1; z <= z2 + 1e-9; z += 0.05) tmin = Math.min(tmin, rd.f(z, -unc)); for (let z = zo; z <= zo + 2; z += 0.05) omax = Math.max(omax, rd.f(z, unc));
    const E = P.energyFor(z2, 'water'), sg = P.passiveSigma(E, (z1 + z2) / 2, { src: 0.4, La: 250, gap: 10 }); let worst = 0; for (const c of [0, shift / 10, -shift / 10]) worst = Math.max(worst, 0.5 * (1 - P.erf((lat - c) / (Math.SQRT2 * sg))));
    return { unc: 10 * unc, tmin: 100 * tmin, omax: 100 * omax, lat: 100 * worst }; };
  let m65 = null; for (let m = 0.5; m < 1.5; m += 0.05) { if (rob(12, 4, m, 0.5, 3, 0.5).tmin >= 95) { m65 = m; break; } }
  expectAll('ptrange', [[sl.wet], [sl.rsp], [Rw - P.rangeThrough(150, [['bone', 2]]).depth], [sll.wet], [Rw - P.rangeThrough(150, [['lung', 6]]).depth], [P.energyToReach(20, [['lung', 6]])],
    [A1.w.m.r80 - A1.b.m.r80, A2.w.m.r80 - A2.b.m.r80], [A1.l.m.r80 - A1.w.m.r80, A2.l.m.r80 - A2.w.m.r80], [10 * ((A1.l.m.r80 - A1.w.m.r80) - Math.abs(wetL)), 10 * ((A2.l.m.r80 - A2.w.m.r80) - Math.abs(wetL))],
    [rob(12, 4, 0.5, 0.5, 3, 0.5).unc], [rob(12, 4, 0.5, 0.5, 3, 0.5).tmin], [rob(20, 4, 0.5, 0.5, 3, 0.5).unc], [m65], [rob(12, 4, 0.75, 1.5, 3, 0.5).omax], [rob(12, 4, 0.5, 0.5, 3, 0.5).lat], [rob(12, 4, 0.5, 0.5, 5, 0.5).lat]]);
  ok(rob(12, 4, 0.5, 0.5, 3, 0.5).omax > 99, 'at the defaults the over-range scenario puts the organ at the full dose: ' + f(rob(12, 4, 0.5, 0.5, 3, 0.5).omax, 1) + '%');
  ok(Math.abs(Math.abs(A1.b.m.r80 - A1.w.m.r80) - wetB) < 0.05, 'bone: Monte Carlo range change within 0.5 mm of the WET prediction: ' + f(A1.w.m.r80 - A1.b.m.r80, 3) + ' vs ' + f(wetB, 3));
  // the page, driven
  app.visit('particles-robust'); app.click('#pt-rob-run-none'); await app.until(() => /Done/.test(app.text('#pt-rob-mcstat')), 90000); app.click('#pt-rob-run-bone'); await app.until(() => /bone/i.test(app.text('#pt-rob-tbl')), 90000); app.click('#pt-rob-run-lung'); await app.until(() => /6 cm lung/.test(app.text('#pt-rob-tbl')), 90000);
  const tb = app.text('#pt-rob-tbl'); ok(/5\.4/.test(app.text('#pt-rob-out')) && /6 cm lung/.test(tb), 'the uncertainty page shows 5.4 mm and the three Monte Carlo rows: ' + app.text('#pt-rob-out').slice(0, 60));
  app.visit('home');
}
// ---- ptspots
{
  const scan0 = (o) => { const S = Object.assign({ dE: 150, sigRef: 0.4, scanL: 40, shMat: 'pmma', shT: 4, shGap: 10, spacing: 0.5, layerDz: 0.5, tR: 3 }, o || {}), E = S.dE, sh = S.shT > 0 ? [S.shMat, S.shT / 10] : null;
    const s0 = P.spotSigmaAir(E, S.sigRef, S.scanL), pc = sh ? P.pencil(E, { sig0: s0, shifter: sh, gap: S.shGap }) : null, sg = pc ? pc.sig[0] : s0, sp = S.spacing, rp = P.ripple(sg, sp), depth = P.rangeOf(E, 'water'), d1 = Math.max(1, depth - 4), nl = Math.max(1, Math.ceil((depth - d1) / S.layerDz) + 1), spl = Math.ceil(Math.PI * S.tR * S.tR / (sp * sp));
    return { sig: 10 * sg, ratio: sp / sg, line: 100 * rp.line, grid: 100 * rp.grid, sp2: 10 * P.spacingFor(0.02) * sg, tot: spl * nl, wet: sh ? 10 * P.wet(sh[0], sh[1], E) : 0 }; };
  expectAll('ptspots', [[scan0().sig], [scan0().ratio], [scan0({ spacing: 0.8 }).line], [scan0({ spacing: 0.8 }).grid], [scan0({ spacing: 1.0 }).line], [scan0().sp2], [scan0().tot], [scan0({ spacing: 0.8 }).tot],
    [scan0({ shT: 40 }).wet], [scan0({ shT: 40, shGap: 30 }).sig], [scan0({ shT: 40, shGap: 30 }).sp2], [scan0({ dE: 100 }).sig], [scan0({ dE: 200 }).sig]]);
  ok(Math.abs(scan0({ shT: 40, shGap: 2 }).sig - 4.08) < 0.05 && Math.abs(scan0({ shT: 40 }).sig - 4.54) < 0.05, 'the text values 4.08 mm (2 cm gap) and 4.54 mm (10 cm gap) are right');
  app.visit('particles-scanning'); app.input('#pt-scan-sp', '0.8'); const o = app.text('#pt-scan-out'); ok(/2\.59/.test(o) && /5\.19/.test(o) && /405/.test(o), 'the scanning page at 0.8 cm shows 2.59% (line), 5.19% (grid) and 405 spots: ' + o.slice(0, 120));
  app.input('#pt-scan-sht', '40'); app.input('#pt-scan-sp', '0.5'); app.input('#pt-scan-shgap', '30'); const o2 = app.text('#pt-scan-out'); ok(/6\.95/.test(o2) && /46\.3/.test(o2) && /13\.4/.test(o2), 'the page with 40 mm shifter at a 30 cm gap shows 6.95, 46.3 and 13.4 mm: ' + o2.slice(0, 160));
  app.visit('home');
}
// ---- ptstopcal
{
  const KEYS = ['air', 'lung', 'plastic', 'water', 'pmma', 'graphite', 'bone', 'aluminium'], pt = (k, E, keV) => P.ctPoint(k, E || 150, keV || 70);
  const use = ['lung', 'plastic', 'water', 'graphite', 'bone'], cal = (E, keV) => P.calibration(use.map(k => { const p = pt(k, E, keV); return [p.hu, p.rsp]; }));
  const c70 = cal(150, 70), bone70 = pt('bone'), bone60 = pt('bone', 150, 60);
  expectAll('ptstopcal', [[bone70.hu], [bone70.rsp], [pt('lung').rsp], [c70(800), c70(800.4)], [0.02 * 20 * 10], [pt('bone', 150, 80).hu], [bone60.hu, pt('bone', 150, 60).hu + 1],
    [100 * (c70(bone60.hu) / bone70.rsp - 1), 100 * (c70(Math.round(bone60.hu)) / 1.6935 - 1)], [pt('bone', 100).rsp], [pt('bone', 200).rsp]]);
  ok(Math.abs(P.ctPoint('graphite').hu - 473.7) < 1 && Math.abs(P.ctPoint('graphite').rsp - 1.5226) < 1e-3, 'graphite point 474 HU, 1.5226 (used in the text)');
  app.visit('particles-hu'); const t = app.text('#pt-ct-tbl'); ok(/1559/.test(t) && /−741|-741/.test(t) && /1\.6935/.test(t), 'the page table shows bone 1559 HU, lung −741 HU, bone 1.6935');
  app.input('#pt-ct-err', '2'); app.input('#pt-ct-path', '20'); ok(/4\.0/.test(app.text('#pt-ct-out')), 'the page reads 4.0 mm for 2% over 20 cm: ' + app.text('#pt-ct-out').slice(0, 100));
  app.visit('home');
}

for (const t of ids) ok(seen[t], 'numeric answers of ' + t + ' were reproduced');
console.log('\nelapsed ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s; ' + (fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed'));
process.exit(fails ? 1 : 0);
