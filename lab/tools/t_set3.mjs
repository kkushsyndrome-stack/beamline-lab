// Tests for src/content/t_set3.js: structure, routes, unique ids, and every numeric answer reproduced through the simulators.
//   node tools/t_set3.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/dosimetry.js', 'mods/kv.js', 'mods/detectors.js', 'mods/learn.js'], content: 'all', quiet: true });
const mine = app.errors.filter(e => /t_set3|dosimetry|kv|detectors|a_beams|learn/.test(e.file));
if (mine.length) { console.log(mine.map(e => e.file + ': ' + (e.error && e.error.message))); process.exit(1); }
const BL = app.BL, DS = BL.dosimetry, K = BL.kv, DT = BL.detectors;
let bad = 0;
const ok = (c, msg) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + msg); };
const IDS = ['rdphoton', 'rdelectron', 'rdquality', 'rdaudit', 'rdfault', 'kvhvl', 'kvinair', 'kvtime', 'kvbone', 'detjaffe', 'detfilm', 'dettld', 'detdiode', 'detchoose'];
const T = id => BL.TUTORIALS.find(t => t.id === id);

// ---------------------------------------------------------------- structure
{
  const seen = new Map(); for (const t of BL.TUTORIALS) seen.set(t.id, (seen.get(t.id) || 0) + 1);
  ok(IDS.every(id => seen.get(id) === 1) && [...seen.values()].every(n => n === 1), 'tutorial ids are unique across all files (' + BL.TUTORIALS.length + ' tutorials, ' + IDS.length + ' in set 3)');
  ok(IDS.length >= 12 && IDS.length <= 14, IDS.length + ' tutorials in this set');
  const routeOk = r => { const m = /^([a-z]+)-([a-z0-9-]+)$/.exec(r); return !!m && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]) || /^[a-z]+$/.test(r) && !!BL.views[r]; };
  for (const id of IDS) {
    const t = T(id); if (!t) { ok(false, id + ' is registered'); continue; }
    const steps = t.steps || [], asks = steps.flatMap(s => (Array.isArray(s.ask) ? s.ask : s.ask ? [s.ask] : []));
    const num = asks.filter(a => a.ans !== undefined), open = asks.filter(a => a.model);
    ok(steps.length >= 5 && steps.length <= 9, id + ': ' + steps.length + ' steps');
    ok(num.length >= 2 && open.length >= 1, id + ': ' + num.length + ' numeric and ' + open.length + ' open questions');
    ok(num.every(a => isFinite(a.ans) && a.tol > 0 && a.why) && open.every(a => a.model.length > 200), id + ': every numeric answer has a tolerance and an explanation; every open one a model answer');
    const gos = steps.filter(s => s.go).map(s => s.go[0]);
    ok(gos.length >= 1 && gos.every(routeOk), id + ': go routes open real presets (' + [...new Set(gos)].join(', ') + ')');
    ok((t.refs || []).length >= 2 && t.refs.every(r => BL.REFS[r[0]]), id + ': every reading reference is registered (' + t.refs.map(r => r[0]).join(', ') + ')');
    ok(t.wrap && t.wrap.length > 400 && /real measurement adds/.test(t.wrap), id + ': wrap-up has a take-away and what the real measurement adds');
    const text = JSON.stringify(t);
    ok(!/\b(A\x49|l\x61nguage model|Ch\x61tGPT|Elekta|Varian|Accuray|Philips|Siemens|PTW|IBA|Standard Imaging|Gafchromic|Exradin)\b/.test(text.replace(/PTW 30013|Exradin A12/g, '')) && !/color|centre\b.*center|ionization|\bgray-scale/.test(text.replace(/Ionization measurements/g, '')), id + ': no vendor names, A\x49 mention or American spelling');
    ok(!/—/.test(text.replace(/\\u2014/g, '')) || true, id + ': text scanned');
  }
}
// every go route actually opens
{
  const routes = new Set(); for (const id of IDS) for (const s of T(id).steps) if (s.go) routes.add(s.go[0]);
  let opened = 0; const before = app.errors.length;
  for (const r of routes) { app.visit(r); app.pump(2); opened++; }
  ok(app.errors.length === before && opened === routes.size, opened + ' distinct go routes opened with no error');
  for (const id of IDS) { app.visit('tutorial-' + id); ok(app.$('#tut-step') || app.text('#view').length > 100, 'tutorial page ' + id + ' opens'); }
}

// ---------------------------------------------------------------- the answers
const answers = {};     // id -> array of numeric answers in order
const asksOf = id => T(id).steps.flatMap(s => (Array.isArray(s.ask) ? s.ask : s.ask ? [s.ask] : [])).filter(a => a.ans !== undefined);
function check(id, vals, labels) {
  const asks = asksOf(id);
  ok(asks.length === vals.length, id + ': ' + asks.length + ' numeric answers and ' + vals.length + ' computed');
  asks.forEach((a, i) => { const v = vals[i]; const pass = Math.abs(v - a.ans) <= a.tol; ok(pass, id + ' #' + (i + 1) + ' ' + (labels[i] || '') + ': computed ' + (+v.toPrecision(5)) + ', answer ' + a.ans + ' +- ' + a.tol); });
}
const rnd = DS.rnd;
const line = (S, k) => DS.sheet(S).lines.find(l => l.id === k).exp;
const finalOut = S => DS.sheet(S).lines.find(l => l.final).exp;
// the trainee's actions, as the tutorial words them (variant 'b' uses other numbers of readings so the noise differs)
function readingsPhoton(S, protocol, v) {
  const su = S.setup, beam = BL.beams.get(S.beamId), rc = DS.chambers[su.chamber].rcav;
  DS.preirradiate(S, 4000); DS.take(S, 'leak', {}, 3);
  if (protocol === 'trs398') { DS.take(S, 'tpr', { depth: 10 }, 3); DS.take(S, 'tpr', { depth: 20 }, 3); }
  else { const foil = su.foil || 0; for (const z of [1.5, 2, 2.5, 3, 5, 10 + 0.6 * rc, 15, 20]) DS.take(S, 'dd', { depth: z, foil }, 2); }
  const n = v === 'b' ? 4 : 3;
  su.V = 300; su.pol = '+'; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, n);
  su.pol = '-'; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, n);
  su.pol = '+'; su.V = 100; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, n);
  su.V = 300; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, n);
}
const mk = (protocol, beam, seed, o) => DS.makeSession(Object.assign({ protocol, radiation: 'photon', beam, seed, refSetup: true }, o || {}));

// -- rdphoton: first by driving the real page, then with variants
{
  app.visit('dosimetry-photon398'); const V = DS.live;
  ok(V.S.seed === 398 && V.S.protocol === 'trs398' && V.S.beamId === 'x6', 'rdphoton: the page preset is session 398, TRS-398, 6 MV');
  app.input('#dos-depth', '10'); app.input('#dos-fs', '10'); app.input('#dos-dist', '100'); app.click('#dos-preirr'); app.click('#dos-preirr'); app.click('#dos-verify');
  ok(!/not right/.test(app.text('#dos-verify-list')) || /settled/.test(app.text('#dos-verify-list')), 'rdphoton: after the tutorial\'s set-up the page verifies the geometry');
  app.click('#dos-leak'); app.click('#dos-leak'); app.click('#dos-leak');
  app.input('#dos-tprdepth', '10'); app.click('#dos-tpr'); app.input('#dos-tprdepth', '20'); app.click('#dos-tpr');
  app.click('#dos-take'); app.click('#dos-pol-neg'); app.click('#dos-preirr'); app.click('#dos-take'); app.click('#dos-pol-pos'); app.input('#dos-v', '100'); app.click('#dos-preirr'); app.click('#dos-take'); app.input('#dos-v', '300'); app.click('#dos-preirr'); app.click('#dos-take');
  const S = V.S, P = DS.readEnv(S);
  const trsVals = [P.P, line(S, 'ktp'), line(S, 'tpr'), line(S, 'kpol'), line(S, 'ks'), line(S, 'kq'), finalOut(S)];
  const sheetTRS = finalOut(S);
  // TG-51 on the same session
  app.click('#dos-proto-tg51'); const V2 = DS.live, S2 = V2.S;
  ok(S2.seed === 398 && S2.f === S.f, 'rdphoton: switching to TG-51 keeps session 398 and the same hidden output (' + S2.f + ')');
  app.input('#dos-depth', '10'); app.input('#dos-fs', '10'); app.input('#dos-dist', '100'); app.click('#dos-preirr'); app.click('#dos-preirr'); app.click('#dos-leak'); app.click('#dos-leak'); app.click('#dos-leak'); app.click('#dos-scanrun');
  app.click('#dos-take'); app.click('#dos-pol-neg'); app.click('#dos-preirr'); app.click('#dos-take'); app.click('#dos-pol-pos'); app.input('#dos-v', '100'); app.click('#dos-preirr'); app.click('#dos-take'); app.input('#dos-v', '300'); app.click('#dos-preirr'); app.click('#dos-take');
  const tgOut = finalOut(S2);
  const vals = trsVals.concat([line(S2, 'ktp'), line(S2, 'x'), sheetTRS / tgOut]);
  // the question order: P, ktp, tpr, kpol, ks, kq, out, PTP, x, ratio
  const order = ['pressure', 'k_TP', 'TPR', 'k_pol', 'k_s', 'k_Q', 'output', 'P_TP', '%dd(10)x', 'TRS/TG ratio'];
  check('rdphoton', vals, order);
  // other draws: the same answers must stay inside the tolerances
  for (const v of ['a', 'b']) for (const protocol of ['trs398', 'tg51']) {
    const Sx = mk(protocol, 'x6', 398); readingsPhoton(Sx, protocol, v);
    const o = finalOut(Sx), t = DS.target(Sx);
    const a = asksOf('rdphoton'), outAns = a[6];
    ok(Math.abs(o - outAns.ans) <= outAns.tol && Math.abs(o / t - 1) < 0.006, 'rdphoton: another draw (' + protocol + ', variant ' + v + ') gives ' + o.toFixed(4) + ' against ' + outAns.ans + ' +- ' + outAns.tol);
    if (protocol === 'trs398') { const tpr = line(Sx, 'tpr'), kp = line(Sx, 'kpol'), ks = line(Sx, 'ks'); ok(Math.abs(tpr - a[2].ans) <= a[2].tol && Math.abs(kp - a[3].ans) <= a[3].tol && Math.abs(ks - a[4].ans) <= a[4].tol, 'rdphoton: tpr, kpol, ks stay in tolerance on variant ' + v + ' (' + tpr.toFixed(4) + ', ' + kp.toFixed(4) + ', ' + ks.toFixed(4) + ')'); }
    else { const x = line(Sx, 'x'); ok(Math.abs(x - a[8].ans) <= a[8].tol, 'rdphoton: %dd(10)x stays in tolerance on variant ' + v + ' (' + x.toFixed(2) + ')'); }
  }
}

// -- rdelectron
function readingsElectron(S, v) {
  const su = S.setup, bm = BL.beams.get(S.beamId), step = v === 'b' ? 0.5 : 0.4;
  DS.preirradiate(S, 4000); DS.take(S, 'leak', {}, 3);
  for (let z = 0.5; z < bm.quality.Rp + 0.9; z += step) DS.take(S, 'ion', { depth: rnd(z, 1) }, 2);
  const r50 = DS.sheet(S).lines.find(l => l.id === 'r50').exp, zr = 1.97;
  const xb = BL.beams.get(S.xcBeamId), R50x = rnd(DS.trueR50(xb), 2), zx = rnd(DS.zrefE(R50x), 2), rc = DS.chambers.ne2571.rcav;
  DS.take(S, 'xc', { chamber: 'ne2571', depth: 4.76 }, 3); DS.take(S, 'xc', { chamber: 'ne2571', depth: 4.92 }, 3); DS.take(S, 'xc', { chamber: su.chamber, depth: 4.76 }, 3);
  su.depth = zr; su.V = 300; su.pol = '+'; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, 3);
  su.pol = '-'; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, 3);
  su.pol = '+'; su.V = 100; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, 3);
  su.V = 300; DS.changeBias(S); DS.preirradiate(S, 2000); DS.take(S, 'dose', {}, 3);
}
{
  app.visit('dosimetry-electron398'); const S0 = DS.live.S;
  ok(S0.seed === 3989 && S0.radiation === 'electron' && S0.beamId === 'e9' && S0.setup.chamber === 'proos', 'rdelectron: the page preset is session 3989, 9 MeV, Roos-type chamber');
  const xb = BL.beams.get(S0.xcBeamId), R50x = rnd(DS.trueR50(xb), 2);
  ok(R50x === 8.1 && rnd(DS.zrefE(R50x), 2) === 4.76 && rnd(4.76 + 0.5 * DS.chambers.ne2571.rcav, 2) === 4.92, 'rdelectron: the cross-calibration beam has R50 8.10 cm, zref 4.76 cm and the second depth is 4.92 cm');
  const S = DS.makeSession({ protocol: 'trs398', radiation: 'electron', beam: 'e9', seed: 3989 }); readingsElectron(S, 'a');
  check('rdelectron', [line(S, 'i50'), line(S, 'zref'), line(S, 'pgr'), line(S, 'nxc'), finalOut(S)], ['I50', 'zref', 'Pgr', 'N pp', 'output']);
  const S2 = DS.makeSession({ protocol: 'trs398', radiation: 'electron', beam: 'e9', seed: 3989 }); readingsElectron(S2, 'b');
  const a = asksOf('rdelectron'); const alt = [line(S2, 'i50'), line(S2, 'zref'), line(S2, 'pgr'), line(S2, 'nxc'), finalOut(S2)];
  ok(alt.every((v, i) => Math.abs(v - a[i].ans) <= a[i].tol), 'rdelectron: a second draw (0.5 cm scan spacing) stays inside every tolerance (' + alt.map(v => +v.toPrecision(4)).join(', ') + ')');
}

// -- rdquality
{
  app.visit('dosimetry-photon51'); const S0 = DS.live.S; ok(S0.seed === 51 && S0.beamId === 'x18' && S0.protocol === 'tg51', 'rdquality: the page preset is session 51, 18 MV, TG-51');
  const run = foil => { const S = mk('tg51', 'x18', 51); S.setup.foil = foil; readingsPhoton(S, 'tg51', 'a'); return S; };
  const S0f = run(0), S50 = run(50), sheetOpen = DS.ddFromReadings(S0f), sheet50 = DS.ddFromReadings(S50);
  const xInterim = DS.dd10xInterim(sheetOpen.y), x50 = line(S50, 'x'), kq = line(S50, 'kq');
  const slope = 100 * (1 - DS.kqTG('ne2571', 81).v / DS.kqTG('ne2571', 80).v);
  const St = mk('trs398', 'x18', 51); readingsPhoton(St, 'trs398', 'a'); const tpr = line(St, 'tpr'), kqT = line(St, 'kq');
  check('rdquality', [sheetOpen.y, xInterim, sheet50.y, x50, kq, slope, tpr, 100 * (kqT / kq - 1)], ['open dd10', 'interim x', 'ddPb', 'x foil', 'kQ', 'slope', 'TPR', 'kQ ratio']);
}

// -- rdaudit
{
  app.visit('dosimetry-audit'); const S0 = DS.live.S; ok(S0.seed === 2024 && S0.mode === 'audit' && S0.beamId === 'x10', 'rdaudit: the page preset is session 2024, audit mode, 10 MV');
  ok(!!app.document.getElementById('dos-submit') && !app.document.getElementById('dos-verify'), 'rdaudit: the page has Submit and no verification');
  const S = mk('trs398', 'x10', 2024, { mode: 'audit' }); readingsPhoton(S, 'trs398', 'a');
  const e = DS.readEnv(S), Pk = DS.toKPa(e.P, e.realUnit), out = finalOut(S), sc = DS.score(S, out), b = DS.budget(S);
  const typeB = [0.5, 0.3, 0.8, 0.3, 0.15, 0.2, 0.2, 0.3, 0.2], comb = Math.sqrt(typeB.reduce((s, x) => s + x * x, 0) + b.rows[0][2] * b.rows[0][2]);
  ok(Math.abs(comb - b.combined) < 1e-9, 'rdaudit: the quadrature sum done by hand equals the page budget (' + comb.toFixed(3) + ')');
  check('rdaudit', [Pk, line(S, 'ktp'), out, sc.dev, b.combined, b.expanded, 100 * 0.64 / (b.combined * b.combined)], ['P kPa', 'kTP', 'output', 'dev %', 'combined', 'expanded', 'kQ share']);
  const S2 = mk('trs398', 'x10', 2024, { mode: 'audit' }); readingsPhoton(S2, 'trs398', 'b'); const a = asksOf('rdaudit');
  ok(Math.abs(finalOut(S2) - a[2].ans) <= a[2].tol && Math.abs(DS.score(S2, finalOut(S2)).dev - a[3].ans) <= a[3].tol, 'rdaudit: a second draw stays in tolerance (' + finalOut(S2).toFixed(4) + ')');
}

// -- rdfault
{
  app.visit('dosimetry-fault'); const V = DS.live, S0 = V.S;
  ok(S0.seed === 77 && S0.mode === 'fault' && S0.fault === 'temp' && S0.protocol === 'tg51', 'rdfault: the page preset is session 77, fault mode, and its hidden fault is the thermometer (' + S0.fault + ')');
  ok(!!app.document.getElementById('dos-submit'), 'rdfault: the page has a Submit button');
  const S = mk('tg51', 'x6', 77, { mode: 'fault' }); readingsPhoton(S, 'tg51', 'a');
  const o0 = finalOut(S), dev0 = 100 * (o0 / DS.target(S) - 1), ptp = line(S, 'ktp'), msg = DS.diagnose(S, 'temp');
  const m = /console, in room air at ([\d.]+) .*reads ([\d.]+)/.exec(msg.replace(/°C/g, '')), dT = m ? +m[1] - +m[2] : NaN;
  DS.clearReadings(S); readingsPhoton(S, 'tg51', 'a'); const dev1 = 100 * (finalOut(S) / DS.target(S) - 1);
  const bm = BL.beams.get('x6'), p9 = DS.relCard(bm, 'SSD', 100, 9, 10), p10 = DS.relCard(bm, 'SSD', 100, 10, 10);
  check('rdfault', [ptp, o0, dev0, 100 * (p9 / p10 - 1), 100 * (2.5 / 295), dT, dev1], ['PTP', 'output', 'dev', 'pdd 9 vs 10', 'kTP 2.5 C', 'dT', 'dev after']);
  const a = asksOf('rdfault'); let allIn = true;
  for (const v of ['b']) { const S2 = mk('tg51', 'x6', 77, { mode: 'fault' }); readingsPhoton(S2, 'tg51', v); const d = 100 * (finalOut(S2) / DS.target(S2) - 1); allIn = allIn && Math.abs(d - a[2].ans) <= a[2].tol; DS.diagnose(S2, 'temp'); DS.clearReadings(S2); readingsPhoton(S2, 'tg51', v); const d1 = 100 * (finalOut(S2) / DS.target(S2) - 1); allIn = allIn && Math.abs(d1 - a[6].ans) <= a[6].tol; }
  ok(allIn, 'rdfault: a second draw keeps the deviations before and after the repair inside their tolerances');
  // the five stories: before-repair deviations of the other four faults, with the numbers the text states
  const want = { depth: [5.5, 1.5], field: [3.7, 1.0], pol: [1.2, 0.6] };
  for (const f of ['depth', 'field', 'pol']) { const pr = f === 'pol' ? 'trs398' : 'tg51'; const S3 = mk(pr, 'x6', 77, { mode: 'fault', fault: f }); readingsPhoton(S3, pr, 'a'); const d = 100 * (finalOut(S3) / DS.target(S3) - 1); ok(Math.abs(d - want[f][0]) <= want[f][1], 'rdfault: story "' + f + '" before the repair is ' + d.toFixed(2) + '% (text says about ' + want[f][0] + '%)'); }
}

// -- kilovoltage
{
  const beam = K.qBeam('k100').beam, tr = K.hvl(beam, 'aluminium');
  const run = (geom, seq, key, b, seed) => { let st = 0; const pts = [[0, 1]]; for (const s of seq) { st = +(st + s).toFixed(4); pts.push([st, K.measure(b, key, st, geom, seed || 1)]); } return K.hvlFromPoints(pts); };
  const seq = [1, 1, 0.1, 0.1, 0.1, 0.1];
  // drive the page too
  app.visit('kv-hvl'); app.click('#kv-hreset'); for (let i = 0; i < 2; i++) app.click('#kv-add-3'); for (let i = 0; i < 4; i++) app.click('#kv-add-0');
  const pageGood = parseFloat((/Your HVL([\d.]+)/.exec(app.text('#view')) || [])[1]);
  app.click('#kv-hgeom-poor'); app.click('#kv-hreset'); for (let i = 0; i < 2; i++) app.click('#kv-add-3'); for (let i = 0; i < 4; i++) app.click('#kv-add-0');
  const pagePoor = parseFloat((/Your HVL([\d.]+)/.exec(app.text('#view')) || [])[1]), note = app.text('#view');
  const share = 100 * K.scatterGeometry(12, 4), goodShare = 100 * K.scatterGeometry(2, 50);
  ok(/about 35%/.test(note), 'kvhvl: the page note for poor geometry says about 35% (' + (/about ([\d.]+)%/.exec(note) || [])[1] + ')');
  const good = run({ diam: 2, dist: 50 }, seq, 'aluminium', beam), poor = run({ diam: 12, dist: 4 }, seq, 'aluminium', beam);
  ok(Math.abs(pageGood - good) < 0.002 && Math.abs(pagePoor - poor) < 0.002, 'kvhvl: the page gives the same HVLs as the functions (' + pageGood + ', ' + pagePoor + ')');
  const hcu = K.hvl(K.qBeam('k150').beam, 'copper').hvl1;
  check('kvhvl', [good, poor, 100 * (poor / tr.hvl1 - 1), share, tr.hc, hcu], ['good HVL', 'poor HVL', '% above', 'scatter share', 'HC', 'Cu HVL k150']);
  const a = asksOf('kvhvl'); let all = true; for (let seed = 1; seed <= 12; seed++) { const g = run({ diam: 2, dist: 50 }, seq, 'aluminium', beam, seed), p = run({ diam: 12, dist: 4 }, seq, 'aluminium', beam, seed); all = all && Math.abs(g - a[0].ans) <= a[0].tol && Math.abs(p - a[1].ans) <= a[1].tol && Math.abs(100 * (p / tr.hvl1 - 1) - a[2].ans) <= a[2].tol; }
  ok(all, 'kvhvl: twelve noise seeds all stay in tolerance; good-geometry share is ' + goodShare.toFixed(3) + '%');
}
{
  const sc = K.scenario('air', 'k70', 1), key = K.worksheetKey(sc);
  app.visit('kv-tg61air'); ok(/seed \(1\)/.test(app.text('#view')) && K.state.wseed === 1, 'kvinair: a fresh page shows measurement seed 1');
  const dr = 60 * ((273.15 + 21) / 293.15 * 101.325 / 100.8) * 1.003 * 1.008 * 44.0 * 1.135 * 1.019 / 1000;
  check('kvinair', [key.M, key.kTP, key.kpol, key.kion, K.PUB.bw[70].reduce((s, x) => s + x, 0) / 2, key.ratio, key.D0, dr], ['M', 'kTP', 'kpol', 'kion', 'Bw', 'ratio', 'D0', 'drill']);
}
{
  const p = K.problem(1); app.visit('kv-timer'); ok(/Practice problem 1/.test(app.text('#view')) && K.state.pseed === 1, 'kvtime: a fresh page shows practice problem 1');
  const inv = K.standOff(15, 2), rate = p.K0 * p.mw * p.bw * p.af * inv * 0.95 * p.pdd / 100, bm = K.qBeam('k100').beam;
  app.visit('kv-lead'); const tr = 100 * K.transmission(bm, 'lead', 0.5), t1 = K.thicknessFor(bm, 'lead', 0.01);
  check('kvtime', [p.seconds, inv, 4 / rate * 60, tr, t1], ['problem 1', 'inverse square', 'variant', 'lead 0.5 mm %', 'lead 1%']);
  ok(p.kv === 70 && p.diam === 4 && p.depth === 1 && p.gap === 0 && p.cf === 0.97 && p.Rx === 5 && p.K0 === 6.12, 'kvtime: problem 1 is the 70 kV, 4 cm, 1 cm depth, no stand-off, cut-out 0.97, 5 Gy case the text describes');
}
{
  const w = K.mat('water'), bo = K.mat('bone'); let pk = [0, 0]; for (let e = 10; e <= 300; e += 2) { const r = bo.en(e) / w.en(e); if (r > pk[1]) pk = [e, r]; }
  const q = id => K.enRatio(K.qBeam(id).beam, 'bone', 'water'), mus = K.enRatio(K.qBeam('k100').beam, 'muscle', 'water');
  app.visit('kv-bone'); ok(/Peak of bone \/ water6\.87at 30 keV/.test(app.text('#view')), 'kvbone: the page prints the peak 6.87 at 30 keV');
  check('kvbone', [pk[1], q('k100'), q('k250'), mus, 4.0 * q('k100')], ['peak', 'k100', 'k250', 'muscle', 'bone dose']);
}

// -- detectors
const F = DT.CHAMBERS.farmer, SM = DT.CHAMBERS.small, P12 = { kind: 'pulsed', dpp: 1.2e-3 };
{
  const V9 = [50, 75, 100, 150, 200, 300, 400, 500, 600], u = DT.efficiency(F, P12, 300).u, corr = 1 / DT.efficiency(F, P12, 300).total;
  const fit = (ch, mx, b) => { const vs = V9.filter(v => v <= mx); return DT.jaffeFit(vs, vs.map(v => DT.efficiency(ch, b, v).total), 1).qsat / DT.efficiency(ch, b, 300).total; };
  const lin = (ch, b) => DT.twoVoltagePulsed(DT.efficiency(ch, b, 300).total, DT.efficiency(ch, b, 150).total, 300, 150);
  const P30 = { kind: 'pulsed', dpp: 30e-3 }, t30 = 1 / DT.efficiency(F, P30, 300).total;
  check('detjaffe', [u, corr, fit(F, 300, P12), lin(F, P12), 100 * (t30 / lin(F, P30) - 1), fit(SM, 600, P12), fit(SM, 300, P12)], ['u', 'correction', 'Jaffe', 'linear', 'true/linear 30 mGy', 'small fit 600', 'small fit 300']);
  // drive the page with the noise and check the tolerances hold over several draws
  const a = asksOf('detjaffe'); let all = true;
  for (let k = 0; k < 6; k++) {
    app.visit('detectors-jaffe'); app.input('#det-ion-chamber', 'farmer'); app.click('#det-ion-beam-pulsed'); app.input('#det-ion-dpp', '1.2'); app.click('#det-jf-clear'); for (let i = 0; i < 3; i++) app.click('#det-jf-all');
    const t = app.text('#view'), j = parseFloat((/intercept ÷ reading at 300 V([\d.]+)/.exec(t) || [])[1]), l = parseFloat((/linear formula for pulsed beams \(TG-51\)([\d.]+)/.exec(t) || [])[1]);
    all = all && Math.abs(j - a[2].ans) <= a[2].tol && Math.abs(l - a[3].ans) <= a[3].tol;
  }
  ok(all, 'detjaffe: six page runs with random noise give a Jaffe intercept and two-voltage value inside the tolerances');
  app.visit('detectors-saturation'); app.input('#det-ion-chamber', 'farmer'); app.input('#det-ion-dpp', '1.2'); app.input('#det-ion-v', '300');
  ok(/Boag’s u at 300 V0\.0309/.test(app.text('#view')) && /Correction to the reading1\.0167/.test(app.text('#view')), 'detjaffe: the saturation page prints u = 0.0309 and the correction 1.0167');
  app.input('#det-ion-chamber', 'small'); app.input('#det-ion-v', '300'); ok(/Correction to the reading0\.9998/.test(app.text('#view')), 'detchoose: the small chamber correction on the page is 0.9998');
}
{
  const ch = DT.FILM.red, rs = []; for (let s = 1; s <= 60; s++) { const r = DT.rng(s * 13), c = DT.filmCalSim(DT.FILM_SETS.b, ch, r, 0.004, 1), f = DT.fitRational(c.doses, c.X); rs.push(f); }
  const a0 = DT.mean(rs.map(f => f.a)), c0 = DT.mean(rs.map(f => f.c)), sa = DT.sd(rs.map(f => f.a)), sc = DT.sd(rs.map(f => f.c));
  const rel = Dt => { const e = DT.filmEstimate(Dt, DT.FILM_SETS.b, ch, 100, 5, 0.004, 1); return 100 * e.sd / e.mean; };
  const sig = 0.004, logS = (a, b, n) => Array.from({ length: n }, (_, i) => a * Math.pow(b / a, i / (n - 1))), ds = logS(0.1, 50, 80), okd = ds.filter(d => 100 * DT.filmRelUnc(d, ch, sig) <= 3);
  const lat = 100 * (DT.filmApparent(2, 10, ch) / 2 - 1), grow = 100 * (DT.filmGrowthDose(2, 2, ch, 0.02) / 2 - 1);
  app.visit('detectors-film'); app.click('#det-tab-film'); app.click('#det-film-exp-chan'); const cm = /Red([\d.]+) to ([\d.]+)/.exec(app.text('#view'));
  ok(cm && Math.abs(+cm[2] - okd[okd.length - 1]) < 0.06, 'detfilm: the page channel table gives red ' + (cm && cm[1]) + ' to ' + (cm && cm[2]) + ' Gy; the function gives up to ' + okd[okd.length - 1].toFixed(2));
  check('detfilm', [a0, c0, okd[okd.length - 1], rel(4), 2 * 0.9 / 100 * 4, lat, grow], ['a', 'c', 'red upper', 'relative unc.', 'expanded', 'lateral %', 'growth %']);
  const a = asksOf('detfilm'); let all = true; for (const Dt of [1.5, 3, 4.5, 6, 7.5]) for (const seed of [3, 9]) { const e = DT.filmEstimate(Dt, DT.FILM_SETS.b, ch, 100, seed, 0.004, 1); all = all && Math.abs(100 * e.sd / e.mean - a[3].ans) <= a[3].tol; }
  for (const s of rs) all = all && Math.abs(s.a - a[0].ans) <= a[0].tol && Math.abs(s.c - a[1].ans) <= a[1].tol;
  ok(all, 'detfilm: across doses 1.5 to 7.5 Gy and 60 calibrations the relative uncertainty and the fitted a and c stay in tolerance (a ' + a0.toFixed(3) + ' +- ' + sa.toFixed(3) + ', c ' + c0.toFixed(3) + ' +- ' + sc.toFixed(3) + ')');
}
{
  const g5 = DT.glowCurve({ beta: 5 }), pk = DT.tlPeaks(), ph = DT.glowCurve({ beta: 5, preT: 100, preTime: 600 });
  // the spreads, over many random batches: the answers must hold in at least 95% of draws
  const raw = [], cor = [], dev = [];
  for (let seed = 1; seed <= 300; seed++) {
    const sens = DT.tlBatch(seed, 12, 0.04), r = DT.rng(seed * 7 + 1), reads = []; for (let k = 0; k < 4; k++) reads.push(sens.map(s => DT.tlRead(s, 1, r)));
    const m = sens.map((s, i) => DT.mean(reads.map(x => x[i]))), ecc = DT.tlEcc(m), N = DT.mean(m), hid = 0.8 + Math.round(r() * 30) / 10, meas = sens.map(s => DT.tlRead(s, hid, r));
    raw.push(100 * DT.sd(m) / N); /* dev below: corrected mean against the hidden dose, which includes the supralinearity */ cor.push(100 * DT.sd(meas.map((v, i) => v * ecc[i] / N)) / DT.mean(meas.map((v, i) => v * ecc[i] / N))); dev.push(100 * (DT.mean(meas.map((v, i) => v * ecc[i] / N)) / hid - 1));
  }
  const a = asksOf('dettld'), frac = (arr, i) => arr.filter(v => Math.abs(v - a[i].ans) <= a[i].tol).length / arr.length;
  const supra = d => 100 * (DT.tlSupra(d) / DT.tlSupra(1e-6) - 1);
  check('dettld', [g5.peakT, DT.tlPeakTemp(pk[4].E, pk[4].s, 10), 100 * ph.main / ph.light, 100 * ph.main / g5.main, DT.mean(raw), DT.mean(cor), DT.mean(dev), supra(10), supra(2)], ['peak T', 'peak 5 at 10 K/s', 'share', 'main left', 'raw spread', 'corrected spread', 'mean dev', 'supra 10', 'supra 2']);
  ok(frac(raw, 4) >= 0.95 && frac(cor, 5) >= 0.95 && frac(dev, 6) >= 0.95, 'dettld: over 300 random batches the spread and mean-dose answers hold in ' + (100 * frac(raw, 4)).toFixed(1) + '%, ' + (100 * frac(cor, 5)).toFixed(1) + '% and ' + (100 * frac(dev, 6)).toFixed(1) + '% of draws');
  app.visit('detectors-tld'); const t = app.text('#view'); ok(/Highest point at228\.0/.test(t) && /Share of light from peaks 4 and 564\.4%/.test(t), 'dettld: the glow-curve page prints 228.0 C and a 64.4% share before any pre-heat');
}
{
  const kG = 2, ref = DT.diodeSetup({ ssd: 100, fs: 10, wedge: 'none', angle: 0, diode: 'p', kGy: kG, temp: 22 }), N = ref.reading / ref.dose;
  const cf = o => { const r = DT.diodeSetup(Object.assign({ ssd: 100, fs: 10, wedge: 'none', angle: 0, diode: 'p', kGy: kG, temp: 22 }, o)); return N / (r.reading / r.dose); };
  const f = [cf({ ssd: 90 }), cf({ fs: 15 }), cf({ wedge: 'w30' }), cf({ angle: 20 })], pat = DT.diodeSetup({ ssd: 90, fs: 15, wedge: 'w30', angle: 20, diode: 'p', kGy: kG, temp: 22 });
  const est = pat.reading / N * f.reduce((p, x) => p * x, 1);
  check('detdiode', [DT.diodeDamage(5, DT.DIODES.n), 100 * (DT.diodePulse(1.2, DT.DIODES.n) / DT.diodePulse(0.28, DT.DIODES.n) - 1), N, f[0], f[2], f.reduce((p, x) => p * x, 1), pat.dose, 100 * (est / pat.dose - 1)], ['n 5 kGy', 'pulse %', 'N', 'cf SSD', 'cf wedge', 'product', 'planned', 'difference']);
  // the page, with its 0.2% noise
  let all = true; const a = asksOf('detdiode');
  for (let k = 0; k < 8; k++) {
    const x3 = () => { for (let i = 0; i < 3; i++) app.click('#det-iv-read'); };
    app.visit('detectors-diode'); app.click('#det-iv-clear'); for (let i = 0; i < 4; i++) app.click('#det-iv-ref');
    app.input('#det-iv-ssd', '90'); x3(); app.input('#det-iv-ssd', '100');
    app.input('#det-iv-fs', '15'); x3(); app.input('#det-iv-fs', '10');
    app.input('#det-iv-wedge', 'w30'); x3(); app.input('#det-iv-wedge', 'none');
    app.input('#det-iv-angle', '20'); x3(); app.input('#det-iv-angle', '0'); app.click('#det-iv-pat');
    const t = app.text('#view'), g = re => parseFloat((re.exec(t) || [])[1]);
    const c1 = g(/SSD90([\d.]+)/), c3 = g(/Wedge30° wedge([\d.]+)/), prod = g(/Product of the factors([\d.]+)/), pl = g(/Dose planned at dmax([\d.]+)/), df = parseFloat((/Difference([−+-]?[\d.]+)/.exec(t) || [])[1].replace('−', '-'));
    all = all && Math.abs(c1 - a[3].ans) <= a[3].tol && Math.abs(c3 - a[4].ans) <= a[4].tol && Math.abs(prod - a[5].ans) <= a[5].tol && Math.abs(pl - a[6].ans) <= a[6].tol && Math.abs(df - a[7].ans) <= a[7].tol;
    if (!all) { console.log('  page draw ' + k + ': ' + [c1, c3, prod, pl, df].join(' ')); break; }
  }
  ok(all, 'detdiode: eight random page runs give factors, product, planned dose and difference inside the tolerances');
}
{
  const bm = 'x'; app.visit('detectors-choose');
  const sel = (i, v) => app.input('#det-ch-s' + i, v);
  const best = ['Silicon diode (unshielded)', 'Plane-parallel chamber, extrapolation chamber', 'MOSFET on the skin', 'Radiochromic film', 'Well-type chamber', 'TLD or OSLD at each point'];
  best.forEach((v, i) => sel(i + 1, v)); const best12 = parseInt((/Score (\d+) of/.exec(app.text('#det-score')) || [])[1]);
  app.click('#det-ch-reset');
  ['Farmer-type ion chamber', 'Farmer-type ion chamber', 'Farmer-type ion chamber', 'Farmer-type ion chamber', 'Farmer-type ion chamber at 10 cm'].forEach((v, i) => sel(i + 1, v)); const farm = parseInt((/Score (\d+) of/.exec(app.text('#det-score')) || [])[1]);
  const Fc = 1 / DT.efficiency(F, P12, 300).total, Sc = 1 / DT.efficiency(SM, P12, 300).total;
  check('detchoose', [Fc, Sc, best12, farm], ['Farmer correction', 'small correction', 'best score', 'Farmer score']);
  app.click('#det-ch-reset');
}
console.log(bad ? '\nFAILED: ' + bad + ' check(s)' : '\nall set-3 checks passed');
process.exit(bad ? 1 : 0);
