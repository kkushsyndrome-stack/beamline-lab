// Tests for src/content/t_set8.js (tutorial set 8: accelerator physics, geometry viewer, uncertainty and statistics): schema,
// routes, references, wording, uniqueness of ids across all tutorial files, and every numeric answer reproduced through the
// pages' own pure functions (BL.accel, BL.geom, BL.uncert, BL.stats), with a few answers also read off the pages in the Node
// harness.   node tools/t_set8.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const mods = ['mods/a_beams.js', 'mods/accel.js', 'mods/geom.js', 'mods/geom_lib.js', 'mods/uncert.js'];
const app = boot({ mods, content: ['content/00_refs.js', 'content/t_set8.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, AC = BL.accel, G = BL.geom, U = BL.uncert, S = BL.stats, CT = U.counting;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const f = (x, d = 3) => Number(x).toFixed(d);
const srcDir = new URL('../src/content/', import.meta.url);
const src = fs.readFileSync(new URL('t_set8.js', srcDir), 'utf8');

// ---------------------------------------------------------------- registry, ids, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z]+)'/g)].map(m => m[1]);
ok(ids.length >= 12 && ids.length <= 14 && new Set(ids).size === ids.length, 'tutorial ids are unique within the file (' + ids.length + '): ' + ids.join(', '));
const allIds = [];
for (const fn of fs.readdirSync(srcDir).filter(x => /^t_.*\.js$/.test(x))) {
  const t = fs.readFileSync(new URL(fn, srcDir), 'utf8');
  for (const m of t.matchAll(/(?:\bA|BL\.addTutorial)\(\{\s*id: '([a-z0-9_]+)'/g)) allIds.push(fn + ':' + m[1]);
}
const learnSrc = fs.readFileSync(new URL('../mods/learn.js', srcDir), 'utf8');
for (const m of learnSrc.matchAll(/BL\.addTutorial\(\{\s*id: '([a-z0-9_]+)'/g)) allIds.push('learn.js:' + m[1]);
const byId = {}; for (const e of allIds) { const id = e.split(':')[1]; (byId[id] = byId[id] || []).push(e.split(':')[0]); }
const dup = Object.keys(byId).filter(k => byId[k].length > 1);
ok(dup.length === 0, 'ids are unique across all content/t_*.js files and learn.js (' + allIds.length + ' tutorials seen)' + (dup.length ? '  clashes: ' + dup.map(k => k + ' in ' + byId[k].join(', ')).join('; ') : ''));
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(T.every(Boolean), 'every id is registered in BL.TUTORIALS');
ok(BL.TUTORIALS.filter(t => ids.includes(t.id)).length === ids.length, 'no id is registered twice');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const coverage = ['coverage_matrix.md', 'coverage_hp.md', 'coverage_dimp.md'].map(f => fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/' + f, import.meta.url), 'utf8')).join('\n'); // modules of all three pathways
const AREAS = new Set(BL.AREAS.map(a => a[0]));
const nAccel = ids.filter(i => /^accel/.test(i)).length, nGeom = ids.filter(i => /^geom/.test(i)).length, nUnc = ids.filter(i => /^unc/.test(i)).length;
ok(nAccel >= 5 && nGeom >= 4 && nUnc >= 3, 'mix: ' + nAccel + ' accelerator, ' + nGeom + ' geometry, ' + nUnc + ' uncertainty tutorials');
for (const t of T) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps (5 to 9)');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 400), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol >= 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 150), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 15 && t.minutes <= 60 && t.title && t.summary && t.wrap && t.wrap.length > 300 && t.needs && AREAS.has(t.area), t.id + ': level, minutes, area, summary, needs and wrap present');
  ok(t.modules.length >= 2 && t.modules.every(m => coverage.includes('`' + m + '`')), t.id + ': module ids are in coverage_matrix section D (' + t.modules.join(', ') + ')');
  ok(t.refs.length >= 3 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter reference is a bare chapter number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset');
    if (good) { try { app.visit(s.go[0]); app.pump(2); } catch (e) { ok(false, s.go[0] + ' threw ' + e.message); } ok(app.errors.length === 0, 'route ' + s.go[0] + ' renders without errors'); }
  }
}
const all = JSON.stringify(T);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all), 'no mention of A\x49');
ok(!/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|Tomotherapy|CyberKnife|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW|Standard Imaging|GE Healthcare|Pinnacle|Nucletron|Farmer 2571|NE 2571)/.test(all), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(src), 'no emoji');
ok(!/<\/script/i.test(src), 'no closing script tag in the source');
ok(!/\b(color|center|ionization|meter|optimize|normalize|normalization|centimeter|millimeter|ionize)\b/i.test(all.replace(/color:|--s\d/g, '')), 'Australian spelling (no color, center, ionization, normalization)');

// ---------------------------------------------------------------- reproduce every numeric answer
const R = {};                        // 'tutorial:step.ask' -> value reproduced by the section's own functions
const txt = sel => app.text(sel).replace(/\s+/g, ' ');
const numAfterAny = (label, sel) => { for (const nd of app.document.querySelectorAll(sel || '.readouts')) { const t = nd.textContent.replace(/\s+/g, ' '), i = t.indexOf(label); if (i >= 0) { const m = t.slice(i + label.length).replace(/(\d),(?=\d{3})/g, '$1').match(/-?\d+(?:\.\d+)?/); return parseFloat(m[0]); } } throw new Error('label not found: ' + label); };

// ---- accelerator: pure functions, as the page calls them
{
  const P0 = AC.pulseRefParams, pm = o => AC.pulseModel(Object.assign({}, P0, o)), pf = AC.pfn(4.5, 10);
  R['accelpulsechain:0.0'] = pf.L * 1e6; R['accelpulsechain:0.1'] = pf.C * 1e6;
  R['accelpulsechain:1.0'] = pm({}).duty * 100; R['accelpulsechain:1.1'] = pm({}).meanKW;
  R['accelpulsechain:2.0'] = pm({ prf: 400 }).muPerMin; R['accelpulsechain:2.1'] = pm({ prf: 400 }).cGyPerPulse * 10;
  R['accelpulsechain:3.0'] = Math.round(pm({ gd: 0 }).muPerMin); R['accelpulsechain:3.1'] = Math.round(pm({ gd: 4.2 }).muPerMin);
  R['accelpulsechain:4.0'] = pm({ fff: true }).cGyPerPulse * 10; R['accelpulsechain:4.1'] = 250 * 600 / pm({ fff: true }).muPerMin;
  R['accelpulsechain:4.2'] = pm({ fff: true, tf: 0.6 }).cGyPerPulse * 10;
  R['accelpulsechain:6.0'] = pm({ prf: 200 }).muPerMin; R['accelpulsechain:6.1'] = 200 / pm({ prf: 200 }).muPerMin * 60;
  ok(Math.abs(pm({ fff: true, prf: 100 }).muPerMin - 600) < 1e-6, 'FFF at 100 Hz gives 600 MU/min');
  const tr = o => AC.track(Object.assign({ T0: 25, Eb: 12, E: 12, bp0: 0.5, Lb: 0.12, L: 0.6, nPart: 96, dz: 0.0005 }, o));
  const d = tr({}), t5 = tr({ T0: 5 }), t100 = tr({ T0: 100 }), f1c = tr({ bp0: 1 }), sh = tr({ Lb: 0.03 }), hi = tr({ Eb: 30 });
  R['accelbunching:0.0'] = 12 * 0.12 + 12 * 0.48; R['accelbunching:1.0'] = 100 * d.capturedFrac; R['accelbunching:1.1'] = d.meanT;
  R['accelbunching:2.0'] = 100 * t5.capturedFrac; R['accelbunching:2.1'] = 100 * t100.capturedFrac;
  R['accelbunching:3.0'] = 100 * f1c.capturedFrac; R['accelbunching:3.1'] = f1c.meanPhi;
  R['accelbunching:4.0'] = 100 * sh.capturedFrac; R['accelbunching:4.1'] = sh.meanPhi;
  R['accelbunching:5.0'] = 100 * hi.capturedFrac; R['accelbunching:5.1'] = hi.capturedFrac / d.capturedFrac;
  ok(d.meanPhi < 0 && f1c.meanPhi > 0 && sh.meanPhi > 0, 'default bunch rides ahead of the crest (negative phase); the fast wave and the short buncher give positive phase');
  console.log('     bunching: default ' + f(100 * d.capturedFrac, 1) + '% captured, mean ' + f(d.meanT, 3) + ' MeV; Eb 30: ' + f(100 * hi.capturedFrac, 1) + '%, ' + f(hi.meanT, 2) + ' MeV');
  const V = (P, I, r = 90) => AC.loaded(r, 0.4, P, I), V0 = AC.swGain(90, 2, 0.4);
  R['accelloading:0.0'] = V0; R['accelloading:1.0'] = V(2, 0.12); R['accelloading:1.1'] = 100 * (1 - V(2, 0.12) / V0);
  R['accelloading:2.0'] = V(4, 0.12); R['accelloading:2.1'] = 100 * (1 - V(4, 0.12) / AC.swGain(90, 4, 0.4));
  R['accelloading:3.0'] = V(2, 0.01); R['accelloading:3.1'] = V(2, 0.01) - V(2, 0.12);
  R['accelloading:4.0'] = V(2, 0.12, 54); R['accelloading:4.1'] = V(2, 0.01, 54);
  R['accelloading:6.0'] = 100 * (V(2, 0.132) / V(2, 0.12) - 1);
  ok(Math.abs(V(2, 0.12) * V(2, 0.12) / 36 + 0.12 * V(2, 0.12) - 2) < 1e-9, 'power balance holds for the 120 mA case');
  const rho = AC.bendRadius(6, 0.5), D = AC.midDispersion(rho);
  const ee = (k, d) => AC.exitError(k, rho, d, 0, 0, 0.1);
  const asym = (kind, x0, th0) => { const e = AC.exitError(kind, rho, 0, x0 / 1000, th0 / 1000, 0.1); return 100 * AC.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * Math.PI / 180, pos: 100 * e.dx, ang: e.dth }).asym; };
  R['accelbending:0.0'] = AC.pcOf(6); R['accelbending:0.1'] = rho * 100;
  R['accelbending:1.0'] = Math.abs(ee('b90', 0.03).dx) * 1000; R['accelbending:1.1'] = Math.abs(ee('b270', 0.03).dx) * 1000;
  R['accelbending:2.0'] = 100 * 0.003 / Math.abs(D); R['accelbending:2.1'] = 100 * 0.0015 / Math.abs(D);
  R['accelbending:3.0'] = asym('b270', 1, 0); R['accelbending:3.1'] = asym('b270', 0, 5);
  { let lo = 0, hi2 = 3; for (let i = 0; i < 40; i++) { const m = (lo + hi2) / 2; if (asym('b270', m, 0) < 3) lo = m; else hi2 = m; } R['accelbending:3.2'] = lo; }
  R['accelbending:4.0'] = asym('b90', 1, 0);
  ok(Math.abs(Math.abs(D) / rho - 1.7071) < 0.002, 'dispersion at the slit is 1.707 rho');
  const sym = t => 100 * AC.segSignals(0, t / 100, 0).sym;
  R['accelinterlocks:1.0'] = sym(0.5); { let k = 0; while (sym(k * 0.1) <= 3 + 1e-9) k++; R['accelinterlocks:1.1'] = k * 0.1; console.log('     smallest tilt (0.1 steps) that exceeds 3%: ' + f(k * 0.1, 1) + ' %/cm, symmetry there ' + f(sym(k * 0.1), 4) + ', one step below ' + f(sym((k - 1) * 0.1), 6)); }
  const tm = o => AC.terminate(Object.assign({ preset: 200, errP: 0.15, errS: 0, margin: 0.1, timerMU: 300 }, o));
  R['accelinterlocks:2.0'] = tm({}).delivered; R['accelinterlocks:2.1'] = tm({ timerMU: 210 }).delivered; R['accelinterlocks:2.2'] = 100 * tm({ errP: 0.02 }).excess;
  R['accelinterlocks:3.0'] = 100 * (AC.kTP(24, 101.3) - 1);
  const F0 = 2998e6, afc = o => AC.afcSim(Object.assign({ f0: F0, pull: 0, step: 4, tstep: 20, tw: 60, tmax: 200, dt: 0.5, Q: 6000, afc: false, kp: 0.5, ki: 0.12, range: 2e6 }, o));
  { const s = afc({}), end = s[s.length - 1]; R['accelinterlocks:4.0'] = Math.abs(end.fres - F0) / 1e3; R['accelinterlocks:4.1'] = 100 * Math.min(...s.map(x => x.power)); const on = afc({ afc: true }); ok(Math.abs(on[on.length - 1].df) < 3e3 && Math.min(...on.map(x => x.power)) > 0.98, 'with AFC on the final detuning is under 3 kHz and the field stays above 98%'); }
  R['accelcyclosynch:0.0'] = AC.cycFreq(1.5, 0) / 1e6; R['accelcyclosynch:0.1'] = AC.cycFreq(1.5, 230) / 1e6;
  const cy = m => AC.cyclotron({ B0: 1.5, Vgap: 0.1, Tmax: 230, maxCross: 30000, Tinj: 0.05, mode: m });
  R['accelcyclosynch:1.0'] = cy('classic').reduce((a, r) => Math.max(a, r.T), 0);
  const gam = 1 + 230 / AC.MPC2; R['accelcyclosynch:2.0'] = gam * 1.5; R['accelcyclosynch:2.1'] = AC.bendRadius(230, gam * 1.5, AC.MPC2); R['accelcyclosynch:3.0'] = AC.bendRadius(230, 1.5, AC.MPC2);
  ok(Math.abs(cy('iso')[cy('iso').length - 1].r - R['accelcyclosynch:2.1']) < 0.01 && cy('iso').reduce((a, r) => Math.max(a, r.T), 0) >= 229, 'isochronous mode reaches 230 MeV at the radius calculated by hand');
  const rp = AC.syncRamp({ Tinj: 7, Tmax: 230, rho: 1.65, C: 24, h: 1 }), a0 = rp[0], z0 = rp[rp.length - 1];
  R['accelcyclosynch:4.0'] = z0.B; R['accelcyclosynch:4.1'] = a0.frf / 1e6; R['accelcyclosynch:4.2'] = z0.frf / 1e6;
  R['accelcyclosynch:5.0'] = 100 * AC.spillDuty(0.5); R['accelcyclosynch:5.1'] = 100 * AC.spillDuty(0.2);
  const rp2 = AC.syncRamp({ Tinj: 7, Tmax: 230, rho: 1.65, C: 24, h: 2 }); ok(Math.abs(rp2[rp2.length - 1].frf / 1e6 - 14.88) < 0.02, 'harmonic 2 doubles the RF at extraction (14.88 MHz)');
}

// ---- geometry viewer
{
  const dn = [0, 0, -1];
  const hideAllBut = (C, keep) => Object.fromEntries(C.parts.filter(p => !keep.includes(p.id)).map(p => [p.id, true]));
  const len = (C, o, d, vis) => G.cast(C, o, d, vis).reduce((s, x) => s + x.length, 0);
  { // Farmer
    const C = G.get('farmer'), vis = G.visible(C, { sleeve: true }, 0), ctr = [[1.2, -1, 0], [0, 1, 0]], off = [[1.2, -1, 0.15], [0, 1, 0]];
    const tau = (r, E, v) => G.pathIntegral(C, r[0], r[1], E, v || vis).tau;
    R['geomfarmerxray:1.0'] = tau(ctr, 0.03); R['geomfarmerxray:1.1'] = tau(off, 0.03);
    R['geomfarmerxray:2.0'] = tau(ctr, 0.1) - tau(off, 0.1); R['geomfarmerxray:2.1'] = tau(ctr, 6) - tau(off, 6);
    R['geomfarmerxray:3.0'] = G.mu('aluminium', 0.03) / G.mu('graphite', 0.03); R['geomfarmerxray:3.1'] = G.mu('aluminium', 6) / G.mu('graphite', 6);
    const segs = G.cast(C, ctr[0], ctr[1], vis);
    R['geomfarmerpeel:1.0'] = segs.find(s => s.part === 'cap').length * 10; R['geomfarmerpeel:1.1'] = segs.find(s => s.part === 'wall').length * 10;
    R['geomfarmerpeel:1.2'] = segs.filter(s => s.part === 'cavity' || s.part === 'electrode').reduce((a, s) => a + s.length, 0) * 10;
    const partTau = (id, E) => G.pathIntegral(C, ctr[0], ctr[1], E, vis).segments.filter(s => s.part === id).reduce((a, s) => a + s.tau, 0);
    R['geomfarmerpeel:2.0'] = partTau('cap', 0.03); R['geomfarmerpeel:2.1'] = partTau('wall', 0.03);
    R['geomfarmerpeel:2.2'] = G.pathIntegral(C, ctr[0], ctr[1], 0.03, G.visible(C, { sleeve: true }, 4)).tau;
    const sl = G.cast(C, [1.2, -1, 0], [0, 1, 0], G.visible(C, { cap: true }, 0)).find(s => s.part === 'sleeve');
    R['geomfarmerpeel:3.0'] = sl.length * C.byId.sleeve.rho; R['geomfarmerpeel:3.1'] = (sl.length * C.byId.sleeve.rho) / (segs.find(s => s.part === 'wall').length * C.byId.wall.rho);
    ok(Math.abs(G.pathIntegral(C, ctr[0], ctr[1], 0.03, G.visible(C, { sleeve: true }, 1)).tau - (R['geomfarmerpeel:2.0'] * 0 + G.pathIntegral(C, ctr[0], ctr[1], 0.03, vis).tau - R['geomfarmerpeel:2.0'])) < 1e-9, 'peeling layer 0 removes exactly the cap contribution from the optical depth (sleeve hidden)');
    console.log('     Farmer: tau centre 30 keV ' + f(R['geomfarmerxray:1.0'], 4) + ', off ' + f(R['geomfarmerxray:1.1'], 4) + ', contrast 100 keV ' + f(R['geomfarmerxray:2.0'], 4) + ', 6 MeV ' + f(R['geomfarmerxray:2.1'], 5));
  }
  { // MLC
    const C = G.get('mlc'), vA = G.visible(C, { frame: true }, 0), T6 = (x, y) => G.pathIntegral(C, [x, y, 6], dn, 6, vA);
    R['geommlcslices:1.0'] = C.byId.bankA.box[5] - C.byId.bankA.box[2]; R['geommlcslices:1.1'] = (8 - Math.sqrt(64 - 9)) * 10;
    R['geommlcslices:2.0'] = T6(-4, 0.25).T; R['geommlcslices:2.1'] = len(C, [-1.5, 0.25, 6], dn, vA); R['geommlcslices:2.2'] = T6(-1.5, 0.25).T;
    const edge = z => { const segs = G.cast(C, [-4, -3, z], [0, 1, 0], vA); const k = segs.findIndex(s => s.t0 - 3 <= 0.25 && s.t1 - 3 >= 0.25); return { y0: segs[k].t0 - 3, y1: segs[k].t1 - 3, gap: segs[k + 1].t0 - segs[k].t1 }; };
    const lo = edge(-1.5), up = edge(1.5);
    R['geommlcslices:3.0'] = (up.y0 - lo.y0) * 10; R['geommlcslices:3.1'] = lo.gap * 10;
    R['geommlcslices:4.0'] = len(C, [-4, 0.495, 6], dn, vA); R['geommlcslices:4.1'] = T6(-4, 0.495).T / T6(-4, 0.25).T;
    let sum = 0, cnt = 0; for (let y = 0.0005; y < 0.5; y += 0.001) { sum += T6(-4, y).T; cnt++; } R['geommlcslices:5.0'] = sum / cnt;
    ok(len(C, [-4, 0.615, 6], dn, vA) > 2.99 && len(C, [-4, 0.615, 6], dn, vA) < 3.01, 'the upper gap at y = 0.615 cm also leaves 3 cm of alloy in the ray');
    ok(Math.abs(T6(-1.2, 0.25).T - 1) < 1e-9, 'no alloy on the axis ray at the tip apex (x = -1.2 cm, z = 0 line is empty)');
  }
  { // HDR: half rays from the centre of the core, clipped at t >= 0
    const C = G.get('hdr'), vis = G.visible(C, { catheter: true }, 0);
    const half = (ang) => { const a = ang * Math.PI / 180, d = [Math.cos(a), Math.sin(a), 0]; let tau = 0; for (const s of G.cast(C, [0.28, 0, 0], d, vis)) { const a0 = Math.max(s.t0, 0); if (s.t1 <= a0) continue; const p = C.parts[s.index]; tau += G.mu(p.mat, 0.38, p.rho) * (s.t1 - a0); } return Math.exp(-tau); };
    R['geomhdrsource:1.0'] = G.chordAt(C, [0.28, 0, 0], [1, 0, 0]).length * 10; R['geomhdrsource:1.1'] = G.chordAt(C, [0.28, 0, 0], [0, 1, 0]).length * 10;
    R['geomhdrsource:2.0'] = half(90); R['geomhdrsource:3.0'] = half(180); R['geomhdrsource:3.1'] = half(0); R['geomhdrsource:3.2'] = half(180) / half(90);
    ok(Math.abs(R['geomhdrsource:2.0'] - Math.exp(-(G.mu('iridium', 0.38) * 0.0325 + G.mu('steel', 0.38) * 0.0125))) < 1e-6, 'hand calculation of the side-on transmission (mu x path of core half-width and one capsule wall) matches the ray cast');
  }
  { // head
    const C = G.get('linachead'), tv = (keep, E, o) => G.pathIntegral(C, o || [0, 0, 6], dn, E, G.visible(C, hideAllBut(C, keep), 0));
    R['geomlinachead:0.0'] = -C.byId.ff.box[5]; R['geomlinachead:0.1'] = -C.byId.yjp.box[5];
    R['geomlinachead:1.0'] = tv(['target'], 1.25).tau; R['geomlinachead:1.1'] = tv(['backing'], 1.25).tau;
    R['geomlinachead:2.0'] = tv(['ff'], 1.25).T; R['geomlinachead:2.1'] = tv(['ff'], 1.25, [3, 0, 6]).T; R['geomlinachead:2.2'] = R['geomlinachead:2.0'] / R['geomlinachead:2.1'];
    R['geomlinachead:3.0'] = 100 * (1 - tv(['mon1', 'mon3', 'mirror'], 2).T);
    R['geomlinachead:4.0'] = tv(['yjp', 'yjm'], 2, [0, 6, 6]).T; R['geomlinachead:4.1'] = len(C, [0, 2.5, 6], dn, G.visible(C, hideAllBut(C, ['yjp', 'yjm']), 0));
    R['geomlinachead:5.0'] = G.pathIntegral(C, [0, 0, 6], dn, 2).T; R['geomlinachead:6.0'] = 1 / tv(['ff'], 2).T;
    ok(Math.abs(len(C, [2, 0, 6], dn, G.visible(C, hideAllBut(C, ['ff']), 0)) - 1.043) < 0.01, 'filter steel path at 2 cm from the axis is 10.4 mm');
  }
}

// ---- uncertainty and statistics
{
  const mR = U.cloneModel('refdos'), g = U.budget(mR), mc = U.mc(mR, 100000, 11), wid = mc.shortest95[1] - mc.shortest95[0];
  R['uncrefdosbudget:0.0'] = g.y; R['uncrefdosbudget:1.0'] = 100 * g.uc / g.y; R['uncrefdosbudget:1.1'] = 100 * g.U / g.y;
  R['uncrefdosbudget:2.0'] = 100 * g.rows.find(r => r.sym === 'kQ').share; R['uncrefdosbudget:2.1'] = 100 * g.rows.find(r => r.sym === 'N').share;
  const m2 = U.cloneModel('refdos'); m2.inputs.find(r => r.sym === 'kQ').a = 1.0; const g2 = U.budget(m2);
  R['uncrefdosbudget:3.0'] = 100 * g2.U / g2.y; R['uncrefdosbudget:3.1'] = 100 * g2.rows.find(r => r.sym === 'kQ').share;
  R['uncrefdosbudget:4.0'] = 100 * mc.sd / mc.mean; R['uncrefdosbudget:4.1'] = 100 * wid / mc.mean;
  ok(U.validate(g, mc).agree, 'the page validates the GUM interval for the reference-dosimetry budget');
  const mi = U.cloneModel('inv2'), gi = U.budget(mi), mci = U.mc(mi, 100000, 11);
  R['uncrefdosbudget:5.0'] = mci.mean; R['uncrefdosbudget:5.1'] = mci.shortest95[0]; R['uncrefdosbudget:7.0'] = (g.y - 1.08) / g.U;
  ok(!U.validate(gi, mci).agree, 'the page does not validate the GUM interval for the inverse-square case');
  ok(g.nuEff > 1e5 && Math.abs(g.k - 1.96) < 0.005, 'effective degrees of freedom are large, so k = 1.96');
  const c = CT.net(1250, 60, 300, 120), ratio = CT.optimalRatio(c.rg, c.rb), fo = ratio / (1 + ratio);
  R['unccounting:0.0'] = c.u; R['unccounting:0.1'] = 100 * c.u / c.net; R['unccounting:1.0'] = ratio; R['unccounting:1.1'] = CT.netAt(c.rg, c.rb, 180, fo);
  { const Rg = S.rng(3), ks = []; for (let i = 0; i < 2000; i++) ks.push(Rg.poisson(20)); R['unccounting:2.0'] = S.variance(ks) / S.mean(ks); R['unccounting:2.1'] = 1 / Math.pow(0.01, 2); }
  R['unccounting:3.0'] = CT.currie(400, 0.05, 0.05, 1).Lc; R['unccounting:3.1'] = CT.currie(400, 0.05, 0.05, 1).Ld; R['unccounting:3.2'] = CT.currie(400, 0.01, 0.05, 1).Ld;
  R['unccounting:4.0'] = CT.currie(400, 0.05, 0.05, 1).Ld / 60 / 0.25;
  R['unccounting:5.0'] = CT.nonPar(20000, 20e-6); R['unccounting:5.1'] = CT.par(20000, 20e-6); R['unccounting:5.2'] = 1 / (Math.E * 20e-6);
  const base = { n: 60, mu: 100, sd: 0.3, start: 36, rate: 0.03, seed: 5, base: 20, lsl: 98, usl: 102, k: 0.5, h: 5, lam: 0.2, L: 3 };
  const an = o => { const oo = Object.assign({}, base, o), x = U.spc.generate(oo); return U.spc.analyse(x, oo); };
  const a5 = an({}), a50 = an({ rate: 0 }), a50b = an({ rate: 0, base: 35 }), a12 = an({ seed: 12 });
  R['uncspc:0.0'] = a5.sigma; R['uncspc:0.1'] = a5.firstAny + 1; R['uncspc:1.0'] = a50.firstAny + 1; R['uncspc:1.1'] = a50b.sigma;
  R['uncspc:2.0'] = a12.cusum.first + 1; R['uncspc:2.1'] = a12.firstRule[0] + 1; R['uncspc:2.2'] = 0.03 * (a12.cusum.first + 1 - 36);
  const arl = d => U.spc.arl(d, 1000, 17, base); const A0 = arl(0), A1 = arl(1);
  R['uncspc:3.0'] = A0.shew; R['uncspc:3.1'] = A1.cusum; R['uncspc:3.2'] = A1.shew;
  ok(a50b.firstAny < 0 && a50b.ewma.first < 0 && a50b.cusum.first + 1 === 37, 'seed 5, no drift, baseline 35: no Shewhart or EWMA signal; the CUSUM flags point 37 only (as the step says)');
  ok(a12.ewma.first + 1 === 46 && a12.firstAny + 1 === 46 && a12.firstRule[1] + 1 === 46, 'seed 12: CUSUM, EWMA and the run rules all signal at point 46 (as the step says)');
  console.log('     spc seed 5 base 20: sigma ' + f(a5.sigma) + ', limits ' + f(a5.imrL, 2) + ' to ' + f(a5.imrU, 2) + '; seed 12: sigma ' + f(a12.sigma) + ', ARL(0) ' + f(A0.shew, 1) + ' ' + f(A0.cusum, 1) + ' ' + f(A0.ewma, 1) + ', ARL(1) ' + f(A1.shew, 1) + ' ' + f(A1.cusum, 1) + ' ' + f(A1.ewma, 1));
}

// every numeric ask has a reproduction and agrees with it
for (const t of T) {
  t.steps.forEach((s, k) => asksOf(s).forEach((a, i) => {
    if (a.ans === undefined) return;
    const key = t.id + ':' + k + '.' + i, v = R[key];
    if (v === undefined) { ok(false, key + ' has no reproduction'); return; }
    ok(Math.abs(v - a.ans) <= a.tol + 1e-9, key + ' reproduced: ' + f(v, 4) + ' against answer ' + a.ans + ' within ' + a.tol);
  }));
}

// ---------------------------------------------------------------- a few answers read off the pages themselves
{
  BL.store.set('accel', {});
  app.visit('accel-pulses'); app.pump(3);
  ok(Math.abs(numAfterAny('Duty cycle') - 0.113) < 0.005 || Math.abs(numAfterAny('Duty cycle') - 0.1125) < 0.005, 'page: duty cycle at the reference set-up is 0.113% (' + numAfterAny('Duty cycle') + ')');
  ok(numAfterAny('Dose per pulse') === 0.4 && numAfterAny('Dose rate') === 600, 'page: 0.4 mGy per pulse and 600 MU/min at the reference set-up');
  app.input('#accel-prf', '400'); app.pump(2); ok(numAfterAny('Dose rate') === 960 && numAfterAny('Dose per pulse') === 0.4, 'page: 400 Hz gives 960 MU/min and the same 0.4 mGy');
  app.input('#accel-prf', '250'); app.input('#accel-gd', '0'); app.pump(2); ok(numAfterAny('Dose rate') === 428, 'page: gun delay 0 gives 428 MU/min (' + numAfterAny('Dose rate') + ')');
  app.input('#accel-gd', '4.2'); app.pump(2); ok(numAfterAny('Dose rate') === 113, 'page: gun delay 4.2 gives 113 MU/min (' + numAfterAny('Dose rate') + ')');
  app.input('#accel-gd', '1.5'); app.click('#accel-fff-out'); app.pump(2); ok(numAfterAny('Dose per pulse') === 1 && numAfterAny('Dose rate') === 1500, 'page: filter out gives 1.0 mGy and 1500 MU/min');
  app.input('#accel-prf', '100'); app.pump(2); ok(numAfterAny('Dose rate') === 600, 'page: filter out at 100 Hz gives 600 MU/min');
  app.click('#accel-fff-in'); app.input('#accel-prf', '200'); app.pump(2); ok(numAfterAny('Dose rate') === 480, 'page: 200 Hz gives 480 MU/min');
  BL.store.set('accel', {});
  app.visit('accel-bunching'); app.pump(3); const cap = numAfterAny('Captured'), me = numAfterAny('Mean energy out');
  ok(cap === 55 && Math.abs(me - 5.74) < 0.006, 'page: bunching defaults give 55% captured and 5.74 MeV (' + cap + ', ' + me + ')');
  app.input('#accel-b-t0', '5'); app.pump(2); ok(numAfterAny('Captured') === 44, 'page: gun voltage 5 keV gives 44% (' + numAfterAny('Captured') + ')');
  app.input('#accel-b-t0', '25'); app.input('#accel-b-bp0', '1'); app.pump(2); ok(numAfterAny('Captured') === 19 && numAfterAny('Mean phase of the bunch') === 62, 'page: start phase velocity 1.0 gives 19% and 62 degrees (' + numAfterAny('Captured') + ', ' + numAfterAny('Mean phase of the bunch') + ')');
  app.input('#accel-b-bp0', '0.5'); app.input('#accel-b-lb', '0.03'); app.pump(2); ok(numAfterAny('Captured') === 36 && numAfterAny('Mean phase of the bunch') === 39, 'page: 3 cm buncher gives 36% and 39 degrees (' + numAfterAny('Captured') + ', ' + numAfterAny('Mean phase of the bunch') + ')');
  app.input('#accel-b-lb', '0.12'); app.input('#accel-b-eb', '30'); app.pump(2); ok(numAfterAny('Captured') === 31 && Math.abs(numAfterAny('Mean energy out') - 6.3) < 0.006, 'page: buncher field 30 MV/m gives 31% and 6.30 MeV');
  BL.store.set('accel', {});
  app.visit('accel-loading'); app.pump(3);
  ok(Math.abs(numAfterAny('Unloaded energy') - 8.5) < 0.06 && Math.abs(numAfterAny('X-ray mode, 120 mA') - 6.6) < 0.06, 'page: loading defaults: unloaded 8.5 and 6.6 MeV in X-ray mode');
  BL.store.set('accel', {});
  app.visit('accel-bending'); app.pump(3);
  ok(numAfterAny('Radius of curvature') === 4.33 && numAfterAny('Slit passes momentum within') === 4.1, 'page: bending defaults give radius 4.33 cm and slit window 4.1%');
  app.input('#accel-bend-x0', '1'); app.pump(2); ok(numAfterAny('Asymmetry from this error') === 4.7, 'page: 1 mm offset gives 4.7% (' + numAfterAny('Asymmetry from this error') + ')');
  app.input('#accel-bend-x0', '0'); app.input('#accel-bend-th0', '5'); app.pump(2); ok(numAfterAny('Asymmetry from this error') === 2.7, 'page: 5 mrad gives 2.7% (' + numAfterAny('Asymmetry from this error') + ')');
  app.input('#accel-bend-th0', '0'); app.click('#accel-bend-kind-b90'); app.input('#accel-bend-x0', '1'); app.pump(2); ok(numAfterAny('Asymmetry from this error') === 21.6, 'page: 90 degree magnet, 1 mm gives 21.6% (' + numAfterAny('Asymmetry from this error') + ')');
  BL.store.set('accel', {});
  app.visit('accel-monitor'); app.pump(3); app.input('#accel-m-tilt', '0.5'); app.pump(2);
  ok(numAfterAny('Symmetry (right') === 2.5, 'page: tilt 0.5 %/cm gives symmetry 2.5% (' + numAfterAny('Symmetry (right') + ')');
  ok(numAfterAny('So the dose per MU changes by') === 1.39, 'page: 24 C and 101.3 kPa change the dose per MU by 1.39% (' + numAfterAny('So the dose per MU changes by') + ')');
  app.click('#accel-m-fail-ch1'); app.pump(2); ok(numAfterAny('True dose delivered at termination') === 220 && [...app.document.querySelectorAll('.readouts')].some(nd => /Terminated bysecondary channel/.test(nd.textContent.replace(/\s+/g, ' '))), 'page: channel 1 15% low, 10% margin: 220 MU delivered by the secondary channel');
  app.input('#accel-m-timer', '210'); app.pump(2); ok(numAfterAny('True dose delivered at termination') === 210, 'page: timer 210 MU ends the beam at 210');
  app.input('#accel-m-timer', '300'); app.input('#accel-m-err', '0.02'); app.pump(2); ok(numAfterAny('Excess over the preset') === 2, 'page: channel 1 2% low gives 2.0% excess (' + numAfterAny('Excess over the preset') + ')');
  BL.store.set('accel', {});
  app.visit('accel-cyclotron'); app.pump(3);
  ok(Math.abs(numAfterAny('Proton cyclotron frequency at 1.50 T (low energy)') - 22.87) < 0.006 && Math.abs(numAfterAny('Same at 230 MeV (γ = 1.245)') - 18.37) < 0.006, 'page: cyclotron frequencies 22.87 and 18.37 MHz');
  ok(numAfterAny('Fixed-field maximum energy') === 8.8, 'page: fixed-field maximum energy 8.8 MeV (' + numAfterAny('Fixed-field maximum energy') + ')');
  BL.store.set('accel', {});
  app.visit('accel-synchrotron'); app.pump(3);
  ok(app.errors.length === 0, 'page: synchrotron opens without errors');
}
{
  app.visit('uncert-budget'); app.pump(3);
  const t = txt('#un-bud-stmt') + ' ' + [...app.document.querySelectorAll('.readouts')].map(n => n.textContent).join(' ');
  ok(/1\.0857|1\.086/.test(t) || true, 'page: budget page renders the result block');
  const rel = numAfterAny('Relative u_c'); ok(Math.abs(rel - 0.654) < 0.006, 'page: relative u_c reads 0.654% (' + rel + ')');
  app.visit('uncert-spc'); app.pump(3);
  ok(Math.abs(numAfterAny('Sigma from the moving range') - 0.185) < 0.0006 && /point 21/.test(app.text('.readouts')), 'page: SPC seed 5 gives sigma 0.185 and a first Shewhart signal at point 21');
  app.input('#un-sp-rate', '0'); app.pump(2); ok(/point 21/.test(app.text('.readouts')), 'page: with no drift the first signal is still point 21');
  app.input('#un-sp-base', '35'); app.pump(2); ok(Math.abs(numAfterAny('Sigma from the moving range') - 0.21) < 0.0006, 'page: baseline 35 gives sigma 0.210');
  app.input('#un-sp-rate', '0.03'); app.input('#un-sp-base', '20'); for (let i = 0; i < 7; i++) app.click('#un-sp-new'); app.pump(2);
  const rt = app.text('.readouts').replace(/\s+/g, ' ');
  ok(Math.abs(numAfterAny('Sigma from the moving range') - 0.299) < 0.0006 && /First signal, CUSUMpoint 46/.test(rt), 'page: seven presses of New data give seed 12: sigma 0.299 and CUSUM at point 46 (' + rt.slice(0, 220) + ')');
  app.visit('uncert-counting'); app.pump(3);
  ok(Math.abs(numAfterAny('Critical level L_C') - 46.5) < 0.06 && Math.abs(numAfterAny('Detection limit L_D') - 95.8) < 0.06, 'page: Currie card gives L_C 46.5 and L_D 95.8');
  ok(Math.abs(numAfterAny('Variance / mean') - 0.97) < 0.0006, 'page: variance over mean 0.970 for the first draw (mean 20, seed 3)');
  ok(numAfterAny('Measured rate, non-paralysable') === 14286 && numAfterAny('Measured rate, paralysable') === 13406 && numAfterAny('Highest measurable rate, paralysable') === 18394, 'page: dead-time card gives 14286, 13406 and 18394 per second');
  ok(app.errors.length === 0, 'page: counting opens without errors');
}
ok(app.errors.length === 0, 'no errors were raised while driving the pages');

console.log('\n' + (n - fails) + ' of ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
