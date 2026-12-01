// Tests for src/mods/dosimetry.js: hand-worked protocol cases, complete worksheets that recover the hidden output, fault finding, and the page.
//   node tools/t_dosimetry.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/dosimetry.js'], quiet: true });
const mine = app.errors.filter(e => /dosimetry|a_beams/.test(e.file));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, D = BL.dosimetry;
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg + ' (' + (+a.toFixed(5)) + ' vs ' + (+b.toFixed(5)) + ', tol ' + tol + ')');

// ---- hand-worked cases
// k_TP at 22 C and 100.0 kPa. TRS-398 (20 C, 101.3 kPa): (295.2/293.2) x (101.3/100.0) = 1.006821 x 1.013 = 1.01991. TG-51 (22 C, 101.33): 1 x 1.0133.
near(D.kTP(22, 100.0, 20, 101.3), 295.2 / 293.2 * 1.013, 1e-9, 'k_TP, TRS-398 reference conditions, 22 C and 100.0 kPa');
near(D.kTP(22, 100.0, 20, 101.3), 1.01991, 2e-5, 'k_TP hand value 1.0199');
near(D.kTP(22, 100.0, 22, 101.33), 1.0133, 1e-9, 'P_TP, TG-51 reference conditions, 22 C and 100.0 kPa');
near(D.toKPa(1013.2, 'hPa'), 101.32, 1e-9, 'hPa to kPa'); near(D.toKPa(760, 'mmHg'), 101.325, 5e-4, '760 mmHg to kPa');
// polarity: M+ = 12.30, M- = -12.20, routine M = 12.30
near(D.kpolTRS(12.30, -12.20, 12.30), (12.30 + 12.20) / (2 * 12.30), 1e-12, 'k_pol TRS-398'); near(D.kpolTRS(12.30, -12.20, 12.30), 0.99593, 1e-5, 'k_pol hand value 0.9959');
near(D.kpolTG(12.30, -12.20, 12.30), 0.99593, 1e-5, 'P_pol TG-51, signed readings, same value');
// two-voltage: V1/V2 = 2, M1/M2 = 1.010: quadratic fit 2.337 - 3.636(1.01) + 2.299(1.0201) = 1.00984
near(D.ksPulsed(1.010, 1.0, 2.0, false), 2.337 - 3.636 * 1.01 + 2.299 * 1.0201, 1e-12, 'k_s quadratic fit at V1/V2 = 2'); near(D.ksPulsed(1.010, 1.0, 2.0, false), 1.00984, 1e-5, 'k_s hand value 1.0098');
near(D.pionPulsedTG(1.010, 1.0, 2.0), 1 / 0.99, 1e-12, 'TG-51 pulsed P_ion = (1-2)/(1.01-2) = 1.0101');
near(D.ksApprox(1.010, 1.0, 2.0), 1.01, 1e-12, 'TRS-398 approximation k_s - 1 = (M1/M2 - 1)/(V1/V2 - 1)');
near(D.ksContinuous(1.0833, 1.0, 2.0), (4 - 1) / (4 - 1.0833), 1e-12, 'continuous-beam k_s');
// the quadratic fit against a physical (Boag) collection efficiency
for (const r of [2, 3]) for (const u0 of [0.005, 0.01, 0.02]) {
  const f = u => Math.log(1 + u) / u, f1 = f(u0), f2 = f(u0 * r), kt = 1 / f1;
  const pf = D.ksPulsed(f1, f2, r, false), tg = D.pionPulsedTG(f1, f2, r);
  near(pf, kt, 0.0015, 'quadratic fit vs Boag k_s, V1/V2=' + r + ' u0=' + u0 + ' (true ' + kt.toFixed(4) + ', TG-51 linear gives ' + tg.toFixed(4) + ')');
}
// k_Q, TRS-398 NE 2571 row at tabulated qualities and between them
for (const [q, k] of [[0.50, 1.005], [0.59, 1.000], [0.65, 0.995], [0.70, 0.991], [0.76, 0.982], [0.84, 0.949]]) near(D.kqTRS(q).v, k, 1e-9, 'k_Q TRS-398 at TPR20,10 = ' + q);
near(D.kqTRS(0.69).v, 0.992, 1e-9, 'k_Q at 0.69 interpolated between 0.993 and 0.991'); ok(D.kqTRS(0.9).out === 1, 'k_Q outside the table is flagged');
// k_Q, TG-51 addendum fits against the printed tabulated columns
for (const [ch, q, k] of [['ne2571', 63, 0.997], ['ne2571', 81, 0.968], ['ne2571', 73, 0.983], ['ptw30013', 63, 0.996], ['ptw30013', 81, 0.967], ['a12', 63, 0.997], ['a12', 81, 0.968], ['a12', 77, 0.976]]) near(D.kqTG(ch, q).v, k, 0.0011, 'k_Q TG-51 addendum fit, ' + ch + ' at %dd(10)x ' + q);
near(D.kqTG('ptw30013', 70.24).v, 0.986, 0.0006, 'k_Q for the PTW 30013 at %dd(10)x = 70.24 (published MR-linac value 0.986)');
near(D.kqTG('ne2571', 60).v, 1 + (0.997 - 1) * (60 - 58) / 5, 1e-9, 'k_Q below 63: linear to 1.000 at 58');
near(D.kqTGold('ne2571', 71).v, 0.988, 1e-9, 'TG-51 (1999) Table I NE 2571 at 71');
// foil and quality
near(D.dd10xFoil(80, 50), (0.8905 + 0.0015 * 80) * 80, 1e-9, '%dd(10)x with the foil at 50 cm'); near(D.dd10xFoil(72, 50), 72, 1e-9, 'below 73% the foil value is used as it is');
near(D.dd10xFoil(75, 30), (0.8116 + 0.00264 * 75) * 75, 1e-9, '%dd(10)x with the foil at 30 cm');
for (const x of [74, 79, 83]) for (const d of [50, 30]) near(D.dd10xFoil(D.dd10PbFromX(x, d), d), x, 1e-9, 'foil equation inverted and applied again, x = ' + x + ', ' + d + ' cm');
near(D.dd10xInterim(80), 81.36, 1e-9, 'interim no-foil equation'); near(D.tprFromPdd(0.5775), 1.2661 * 0.5775 - 0.0595, 1e-12, 'TPR20,10 from PDD20,10');
near(D.R50fromI50(4.0), 4.056, 1e-9, 'R50 from I50'); near(D.zrefE(4.056), 2.3336, 1e-9, 'electron reference depth 0.6 R50 - 0.1');
near(D.R50fromI50(12), 1.059 * 12 - 0.37, 1e-9, 'R50 above 10 cm');
near(D.kR50cyl(7.5), 0.9905 + 0.071 * Math.exp(-7.5 / 3.67), 1e-12, 'k-prime R50, cylinder at 7.5 cm'); near(D.kR50pp(7.5), 1.2239 - 0.145 * Math.pow(7.5, 0.214), 1e-12, 'k-prime R50, plane-parallel at 7.5 cm');
near(D.kR50cyl(7.5), 1.0, 0.002, 'k-prime R50 is close to 1 at the cross-calibration quality (cylinder)'); near(D.kR50pp(7.5), 1.0, 0.002, '... and plane-parallel');

// ---- a perfect trainee
function photonSession(protocol, beam, seed, o) {
  return D.makeSession({ protocol, radiation: 'photon', beam, seed, refSetup: true, mode: (o && o.mode) || 'study', fault: o && o.fault });
}
function doPhoton(S) {
  const su = S.setup, protocol = S.protocol, beam = BL.beams.get(S.beamId), rc = D.chambers[su.chamber].rcav;
  D.preirradiate(S, 3000); D.take(S, 'leak', {}, 3);
  if (protocol === 'trs398') { D.take(S, 'tpr', { depth: 10 }, 3); D.take(S, 'tpr', { depth: 20 }, 3); }
  else { const foil = beam.nominal >= 10 ? 50 : 0; for (const z of [1, 1.5, 2, 2.5, 3, 3.5, 10]) D.take(S, 'dd', { depth: z + 0.6 * rc, foil }, 2); }
  su.V = 300; su.pol = '+'; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
  su.pol = '-'; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
  su.pol = '+'; su.V = 100; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
  su.V = 300; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 3);
}
function doElectron(S) {
  const su = S.setup, bm = BL.beams.get(S.beamId);
  D.preirradiate(S, 3000); D.take(S, 'leak', {}, 3);
  for (let z = 0.5; z < bm.quality.Rp + 0.9; z += 0.4) D.take(S, 'ion', { depth: z }, 2);
  const r50 = D.sheet(S).lines.find(l => l.id === 'r50').exp, zr = D.rnd(D.zrefE(r50), 2);
  const xb = BL.beams.get(S.xcBeamId), R50x = D.rnd(D.trueR50(xb), 2), zx = D.rnd(D.zrefE(R50x), 2), rc = D.chambers.ne2571.rcav;
  D.take(S, 'xc', { chamber: 'ne2571', depth: zx }, 3); D.take(S, 'xc', { chamber: 'ne2571', depth: D.rnd(zx + 0.5 * rc, 2) }, 3); D.take(S, 'xc', { chamber: su.chamber, depth: zx }, 3);
  su.depth = zr; su.V = 300; su.pol = '+'; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
  su.pol = '-'; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
  su.pol = '+'; su.V = 100; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
  su.V = 300; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 3);
}
function final(S) { const sh = D.sheet(S), o = sh.lines.find(l => l.final); return o ? o.exp : NaN; }
let worst = 0;
for (const [protocol, beam, seeds] of [['trs398', 'x6', [1, 2, 3]], ['trs398', 'x10', [4, 5]], ['trs398', 'x18', [6]], ['trs398', 'co60', [7]], ['tg51', 'x6', [8, 9, 10]], ['tg51', 'x10', [11]], ['tg51', 'x18', [12, 13]], ['tg51', 'x15', [14]]]) {
  for (const seed of seeds) {
    const S = photonSession(protocol, beam, seed); doPhoton(S);
    const out = final(S), t = D.target(S), dev = (out / t - 1) * 100; worst = Math.max(worst, Math.abs(dev));
    ok(Math.abs(dev) < 0.45, 'photon worksheet recovers the hidden output: ' + protocol + ' ' + beam + ' seed ' + seed + ' (true ' + t.toFixed(4) + ', sheet ' + out.toFixed(4) + ', ' + dev.toFixed(2) + '%)');
  }
}
console.log('photon worst deviation ' + worst.toFixed(2) + '%');
let worstE = 0;
for (const [protocol, beam, seeds] of [['trs398', 'e9', [21, 22]], ['trs398', 'e6', [23]], ['trs398', 'e16', [24]], ['tg51', 'e12', [25, 26]], ['tg51', 'e9', [27]], ['tg51', 'e16', [28]]]) {
  for (const seed of seeds) {
    const S = D.makeSession({ protocol, radiation: 'electron', beam, seed, refSetup: true }); doElectron(S);
    const out = final(S), t = D.target(S), dev = (out / t - 1) * 100; worstE = Math.max(worstE, Math.abs(dev));
    ok(Math.abs(dev) < 0.6, 'electron worksheet recovers the hidden output: ' + protocol + ' ' + beam + ' seed ' + seed + ' (true ' + t.toFixed(4) + ', sheet ' + out.toFixed(4) + ', ' + dev.toFixed(2) + '%)');
  }
}
console.log('electron worst deviation ' + worstE.toFixed(2) + '%');
// every line of a complete sheet is finite and agrees with itself
{
  const S = photonSession('trs398', 'x6', 31); doPhoton(S); const sh = D.sheet(S);
  ok(sh.lines.every(l => isFinite(l.exp)), 'every TRS-398 photon line has a value once the readings are in (' + sh.lines.length + ' lines)');
  ok(sh.lines.every(l => D.checkLine(l, String(l.exp)).ok === true), 'each line accepts its own value');
  const kt = sh.lines.find(l => l.id === 'ktp'), pl = sh.lines.find(l => l.id === 'P');
  const c1 = D.checkLine(kt, String(1 / kt.exp)); ok(c1.ok === false && /inverse/.test(c1.msg), 'an inverted k_TP is refused with the reason: ' + c1.msg.slice(0, 50));
  const e = D.readEnv(S); const c2 = D.checkLine(pl, String(e.P)); ok(e.unit === 'kPa' || (c2.ok === false && /hPa|mmHg/.test(c2.msg)), 'the unit trap: the barometer number (' + e.P + ' ' + e.unit + ') typed as kPa is refused: ' + c2.msg.slice(0, 50));
  const ks = sh.lines.find(l => l.id === 'ks'); ok(ks.exp > 1 && ks.exp < 1.03, 'k_s is a few tenths of a percent above 1 (' + ks.exp.toFixed(4) + ')');
}
// the sheets before any reading are empty rather than wrong
{ const S = photonSession('tg51', 'x6', 32), sh = D.sheet(S); ok(!sh.lines.find(l => l.id === 'out'), 'no final line before readings'); ok(D.checkLine(sh.lines.find(l => l.id === 'x'), '66').ok === null, 'a line with no data is not marked wrong'); }
// noise: repeated readings differ, the same seed repeats
{ const a = photonSession('trs398', 'x6', 40), b = photonSession('trs398', 'x6', 40); D.take(a, 'dose', {}, 3); D.take(b, 'dose', {}, 3);
  ok(a.readings.every((r, i) => r.val === b.readings[i].val), 'the same seed gives the same readings'); ok(new Set(a.readings.map(r => r.val)).size > 1, 'readings carry noise');
  ok(Math.abs(a.f - 1) >= 0.005 && Math.abs(a.f - 1) <= 0.02, 'hidden output is 0.5 to 2% from 1 (' + a.f + ')');
  const seen = new Set(); for (let s = 1; s < 30; s++) seen.add(D.makeSession({ seed: s }).f); ok(seen.size > 25, 'the hidden output differs between sessions'); }
// pre-irradiation drift
{ const a = photonSession('trs398', 'x6', 41); const r0 = D.take(a, 'dose', {}, 1)[0].val; D.preirradiate(a, 4000); const r1 = D.take(a, 'dose', {}, 1)[0].val; ok(r1 > r0 * 1.002, 'an unconditioned chamber reads low (' + r0 + ' then ' + r1 + ')'); }
// the wrong reference conditions are told only on verifying
{ const S = photonSession('trs398', 'x6', 42); S.setup.depth = 5; S.setup.fs = 15; const v = D.verify(S); ok(v.some(x => x[0] === false && /depth/.test(x[1])), 'verify names the wrong depth'); ok(v.some(x => x[0] === false && /field/i.test(x[1])), 'verify names the wrong field'); }
// audit scoring
{ const S = photonSession('trs398', 'x10', 43), t = D.target(S);
  ok(D.score(S, t * 1.004).grade === 'Within 1%', 'audit: 0.4% is within 1%'); ok(D.score(S, t * 0.985).grade === 'Within 2%', 'audit: -1.5% is within 2%'); ok(D.score(S, t * 1.03).grade === 'Outside 2%', 'audit: +3% is outside'); }
// uncertainty budget
{ const S = photonSession('trs398', 'x6', 44); doPhoton(S); const b = D.budget(S); ok(b && b.combined > 0.9 && b.combined < 1.6 && b.rows[0][1] === 'A' && b.rows[0][2] < 0.2, 'budget: type A from the readings (' + b.rows[0][2].toFixed(3) + '%), combined ' + b.combined.toFixed(2) + '%'); }
// faults: the hidden mistake moves the answer; the tool finds it and the repaired session recovers the truth
for (const f of D.FAULTS.map(x => x[0])) {
  const S = D.makeSession({ protocol: 'tg51', radiation: 'photon', beam: 'x6', seed: 50 + f.length, mode: 'fault', fault: f, refSetup: true }); doPhoton(S);
  const t = D.target(S), dev0 = (final(S) / t - 1) * 100;
  const msg = D.diagnose(S, f); D.clearReadings(S); doPhoton(S);
  const dev1 = (final(S) / t - 1) * 100;
  if (f === 'unit') {
    const e0 = D.makeSession({ protocol: 'tg51', radiation: 'photon', beam: 'x6', seed: 55, mode: 'fault', fault: 'unit', refSetup: true }); const env = D.readEnv(e0);
    ok(env.unit === 'kPa' && e0.env.unit !== 'kPa', 'unit fault: the faceplate says kPa but the instrument is in ' + e0.env.unit + ' (shows ' + env.P + ')'); ok(/label/.test(msg), 'unit fault found by the tool');
    const pl = D.sheet(e0).lines.find(l => l.id === 'P'); ok(D.checkLine(pl, String(env.P)).ok === false, 'unit fault: the number taken at face value is refused');
    D.diagnose(e0, 'unit'); ok(D.readEnv(e0).unit === e0.env.unit, 'unit fault repaired');
  } else ok(Math.abs(dev0) > 0.5 && Math.abs(dev1) < 0.45, 'fault ' + f + ': before ' + dev0.toFixed(2) + '%, after the repair and new readings ' + dev1.toFixed(2) + '%');
}
{ const S = D.makeSession({ seed: 60, mode: 'fault', fault: 'pol', refSetup: true }); S.setup.pol = '+'; const a = D.take(S, 'dose', {}, 1)[0].val; S.setup.pol = '-'; const b = D.take(S, 'dose', {}, 1)[0].val; ok(a > 0 && b > 0, 'polarity fault: the reading at "-" has the wrong sign (' + a + ', ' + b + ')'); }

// ---- the page
for (const id of ['photon398', 'photon51', 'electron398', 'electron51', 'audit', 'fault']) { const n = app.errors.length; app.visit('dosimetry-' + id); app.pump(2); ok(app.errors.length === n && D.live && D.live.cfg, 'preset ' + id + ' opens (' + D.live.cfg.protocol + ', ' + D.live.cfg.radiation + ', ' + D.live.cfg.mode + ')'); }
app.visit('dosimetry-photon398');
{
  const V = D.live, S = V.S;
  app.click('#dos-verify'); ok(/not right/.test(app.text('#dos-verify-list')), 'the page verifies the set-up and names what is wrong');
  app.input('#dos-depth', '10'); app.input('#dos-fs', '10'); app.input('#dos-dist', '100'); app.click('#dos-verify');
  app.click('#dos-preirr'); app.click('#dos-preirr'); app.click('#dos-leak'); app.click('#dos-leak');
  app.input('#dos-tprdepth', '10'); app.click('#dos-tpr'); app.input('#dos-tprdepth', '20'); app.click('#dos-tpr');
  app.click('#dos-take'); app.click('#dos-pol-neg'); app.click('#dos-preirr'); app.click('#dos-take'); app.click('#dos-pol-pos'); app.input('#dos-v', '100'); app.click('#dos-preirr'); app.click('#dos-take'); app.input('#dos-v', '300'); app.click('#dos-preirr'); app.click('#dos-take');
  ok(S.readings.length >= 16, 'readings recorded through the page (' + S.readings.length + ')');
  const sh = D.sheet(S);
  for (const l of sh.lines) if (isFinite(l.exp)) app.input('#dos-ws-' + l.id, String(+l.exp.toPrecision(6)));
  app.click('#dos-check');
  const marked = sh.lines.filter(l => V.checks[l.id]);
  ok(marked.length === sh.lines.length && marked.every(l => V.checks[l.id].ok === true), 'every line typed in from the exact values is accepted (' + marked.length + ' of ' + sh.lines.length + ')');
  app.input('#dos-ws-ktp', '0.95'); app.click('#dos-check'); ok(V.checks.ktp.ok === false && app.text('#dos-msg-ktp').length > 10, 'a wrong k_TP gets a message on the page');
  app.click('#dos-show'); ok(app.text('#dos-work-ktp').length > 20, 'the working is shown for each line');
  app.click('#dos-submit'); ok(V.result && /Within|Outside/.test(V.result.grade), 'the page compares with the machine: ' + V.result.grade + ' (' + V.result.dev.toFixed(2) + '%)');
  ok(app.text('#dos-uexp').length > 0, 'uncertainty budget is on the page (expanded ' + app.text('#dos-uexp') + '%)');
}
app.visit('dosimetry-audit');
{ ok(!app.document.getElementById('dos-verify'), 'audit mode has no set-up verification'); ok(!app.document.getElementById('dos-check'), 'audit mode has no line checking'); ok(!!app.document.getElementById('dos-submit'), 'audit mode can submit the result'); }
app.visit('dosimetry-fault');
{ const V = D.live; ok(!!app.document.getElementById('dos-diag-depth'), 'fault mode has the diagnostic tools'); app.click('#dos-diag-' + V.S.fault); ok(V.diag.length === 1, 'a diagnostic tool reports'); app.input('#dos-diagpick', V.S.fault); app.click('#dos-diagsubmit'); ok(/Correct/.test(V.diagResult || ''), 'the diagnosis is judged: ' + V.diagResult); }
app.visit('dosimetry-electron51');
{ const V = D.live, S = V.S; ok(S.radiation === 'electron' && S.tg, 'electron TG-51 preset'); app.click('#dos-ionrun'); ok(S.readings.filter(r => r.kind === 'ion').length > 8, 'ionisation curve taken through the page'); app.input('#dos-xcdepth', '4.9'); app.click('#dos-xc'); ok(S.readings.some(r => r.kind === 'xc'), 'cross-calibration readings through the page'); }

// ---- own readings and named machines (upgrade)
{
  const groups = D.machineItems(D.beamIds('photon')); const names = groups.map(g => g.group);
  ok(names[0] === 'Generic C-arm linac' && names.indexOf('Varian TrueBeam') > 0 && names.indexOf('Elekta Versa HD') > 0, 'photon beam picker is grouped by vendor and machine: ' + names.join(' | '));
  ok(D.beamIds('photon').every(id => !BL.beams.get(id).fff) && D.beamIds('electron').every(id => BL.beams.get(id).quality.R50 <= 7), 'the worksheet beams exclude FFF and MR-linac beams and electron beams above R50 7 cm');
  for (const [p, r, beam] of [['trs398', 'photon', 'x6'], ['tg51', 'photon', 'x6'], ['trs398', 'electron', 'e9'], ['tg51', 'electron', 'e9'], ['trs398', 'photon', 'tb6x'], ['tg51', 'photon', 'vhd6x']]) {
    const I = D.ownSample(p, r, beam), R = D.ownSheet(I), S = D.makeSession({ protocol: p, radiation: r, beam: beam, seed: p === 'tg51' ? 51 : 398, mode: 'study', refSetup: true });
    const dev = (R.N.out / D.target(S) - 1) * 100;
    ok(R.ok && Math.abs(dev) < 0.8 && R.checks.filter(c => c.level === 'bad').length === 0, 'own readings, ' + p + ' ' + r + ' ' + beam + ': the worksheet gives ' + R.N.out.toFixed(4) + ' cGy/MU, ' + dev.toFixed(2) + '% from the hidden output');
  }
  { // the same functions: each factor equals the library function of the same numbers
    const I = D.ownSample('trs398', 'photon'), R = D.ownSheet(I), Pk = D.toKPa(I.P, I.Pu);
    near(R.N.ktp, D.kTP(I.T, Pk, I.T0, I.P0), 1e-12, 'own sheet k_TP is D.kTP of the entered T and P');
    near(R.N.kq, D.kqTRS(R.quality).v, 1e-12, 'own sheet k_Q is D.kqTRS at the entered TPR20,10');
    near(R.N.Dz * 100 / I.pddz, R.N.out, 1e-9, 'out = D(zref) x 100 / PDD');
    ok(R.lines.every(l => l.work && l.work.length > 5), 'every line of the own worksheet carries its working');
  }
  { const I = D.ownSample('trs398', 'photon'); I.P = 760; const R = D.ownSheet(I); ok(R.checks.some(c => c.level === 'bad' && /pressure/.test(c.text)), 'implausible pressure (760 entered as kPa) is flagged'); }
  { const I = D.ownSample('trs398', 'photon'); I.Mopp = Math.abs(I.Mopp); const R = D.ownSheet(I); ok(R.checks.some(c => c.level === 'bad' && /polarity did not reverse/.test(c.text)), 'a reading at the opposite polarity with the same sign is flagged'); }
  { const I = D.ownSample('trs398', 'photon'); I.M2 = I.M2 * 1.1; const R = D.ownSheet(I); ok(R.checks.some(c => c.level === 'bad' && /lower voltage/.test(c.text)), 'M2 above M1 is flagged'); }
  { const I = D.ownSample('tg51', 'photon'); I.T = 90; const R = D.ownSheet(I); ok(R.checks.some(c => c.level === 'bad' && /temperature/.test(c.text)), 'implausible temperature is flagged'); }
  { const R = D.ownSheet(D.ownDefaults('trs398', 'photon')); ok(!R.ok && !isFinite(R.N.out) && R.lines.every(l => !isFinite(l.val) || l.id === 'zref' || l.id === 'nd' || l.id === 'kelec'), 'an empty form gives no number, only what is still needed'); }
  { const I = D.ownSample('tg51', 'photon'); I.dd10 = 140; ok(D.ownSheet(I).checks.some(c => c.level === 'bad' && /dd[(]10[)]/.test(c.text)), 'an impossible %dd(10) is flagged'); }
  { const I = D.ownSample('trs398', 'photon'); I.chamber = 'other'; const R = D.ownSheet(I); ok(!isFinite(R.N.out), 'a chamber the protocol data do not cover has no k_Q until the trainee enters one'); I.kqOther = 0.99; ok(isFinite(D.ownSheet(I).N.out), 'with the trainee own k_Q the worksheet completes'); }
  // the page
  app.visit('dosimetry-own398'); app.pump(2);
  ok(D.live.cfg.data === 'own' && !!app.document.getElementById('dos-own') && !app.document.getElementById('dos-take'), 'the own-readings preset opens the entry form, not the simulator');
  app.click('#dos-ownsample'); app.pump(2);
  { const R = D.ownSheet(D.live.own); ok(Math.abs(parseFloat(app.text('#dos-ownval-out')) - R.N.out) < 5e-5, 'the page shows the worksheet result from the loaded example (' + app.text('#dos-ownval-out') + ')');
    ok(/Pass|Check|Fail/.test(app.text('#dos-tile-out')) && app.text('#dos-ownwork-ktp').length > 20, 'the result tile carries a state and each factor its working'); }
  app.input('#dos-own-P', '760'); ok(/pressure/.test(app.text('#dos-ownchecks')), 'typing a wrong pressure on the page raises the warning');
  app.click('#dos-ownclear'); ok(!isFinite(D.live.own.T) && !isFinite(D.ownSheet(D.live.own).N.out), 'Clear my data empties the entries');
  app.click('#dos-data-sim'); ok(D.live.cfg.data === 'sim' && !!app.document.getElementById('dos-take'), 'switching back gives the simulated bunker');
  ok(/TrueBeam 6 MV/.test(app.text('#dos-beam')) && /Versa HD 6 MV/.test(app.text('#dos-beam')) && /not affiliated/.test(app.text('#dos-machnote')), 'the beam picker lists the named machines and the notice is on the page');
}

console.log(bad ? bad + ' CHECK(S) FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
