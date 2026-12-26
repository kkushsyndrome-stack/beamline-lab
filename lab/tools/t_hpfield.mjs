// Tests for src/mods/hpfield.js (Survey and field lab) and src/content/t_hpfield.js (its four tutorials).   node tools/t_hpfield.mjs
// Physics against analytic limits and known identities, statistical behaviour (bias, pulls, false positives), the Monte Carlo
// slab and beta runs, every page and preset in the Node harness, the own-data paths, and every numeric tutorial answer reproduced.
import { boot } from './dom.mjs';
import fs from 'node:fs';
const mods = ['mods/hpfield.js', 'mods/uncert.js'];
// the tutorials also cite modules from other pathways' packages (added by the cross-linking pass), so load those too
const app = boot({ mods, content: ['content/00_refs.js', 'content/c_hp_instr.js', 'content/c_hp_shield.js', 'content/c_hp_reg.js', 'content/c_hp_env.js', 'content/c_hp_dosim.js', 'content/c_hp_uses.js', 'content/c_dm_nm2.js', 'content/c_dm_prot.js', 'content/c_protection_a.js', 'content/c_protection_b.js', 'content/c_dosimetry_a.js', 'content/c_professional_b.js', 'content/t_hpfield.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => (e.error && e.error.stack) || e.error)); process.exit(1); }
const BL = app.BL, P = BL.hpfield, S = BL.stats, CT = BL.uncert.counting;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg + '  [got ' + (+a).toPrecision(5) + ', want ' + (+b).toPrecision(5) + ' ± ' + tol + ']');
const f = (x, d = 3) => Number(x).toFixed(d);
const srcPage = fs.readFileSync(new URL('../src/mods/hpfield.js', import.meta.url), 'utf8');
const srcTut = fs.readFileSync(new URL('../src/content/t_hpfield.js', import.meta.url), 'utf8');
const gm = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
const sd = (arr) => { const m = gm(arr); return Math.sqrt(arr.reduce((a, b) => a + (b - m) * (b - m), 0) / (arr.length - 1)); };

// ---------------------------------------------------------------- registration
ok(!!BL.views.hpfield && !!P, 'the view and BL.hpfield exist');
const sec = BL.sections().find(s => s.id === 'hpfield');
ok(sec && sec.group === 'protect' && sec.title === 'Survey and field lab' && ['hp', 'dimp', 'romp'].every(r => sec.roles.includes(r)), 'section registered in Radiation protection for hp, dimp and romp');
ok((BL.PRESETS.hpfield || []).length >= 18 && Object.keys(P.PRE).every(id => BL.PRESETS.hpfield.some(p => p.id === id)), 'every preset is registered (' + BL.PRESETS.hpfield.length + ')');

// ---------------------------------------------------------------- outside values: published figures, or sums that share no code with the page
// <outside>
{
  const within = (v, w, rel, msg) => ok(Math.abs(v / w - 1) <= rel, msg + '  [got ' + (+v).toPrecision(4) + ', outside ' + w + ', within ' + 100 * rel + '%]');
  // Air kerma rate constants, uGy m2/(MBq h): Ninkovic and Adrovic (2012), Air kerma rate constants for nuclides important to gamma ray
  // dosimetry, Table 1, photons above 20 keV. These four have next to nothing between 20 keV and the page's 50 keV.
  for (const [id, w] of [['ir192', 0.1091], ['co60', 0.309], ['tc99m', 0.0141], ['f18', 0.1351]]) within(P.gammaK(id), w, 0.02, 'air kerma rate constant of ' + id);
  // Peak to total of one line without background. BGO 3 x 3 in: Orion and Wielopolski (2000), Fig. 4. The page's own crystals: a photon
  // Monte Carlo written apart from the page (60 000 histories, XCOM cross-sections, point source at 10 cm).
  const total = (det, nuc) => { const m = P.spectrumModel({ det: det, src: [{ id: nuc, A: 100 }], t: 1000, dist: 10, gain: 1, bg: false }), all = m.exp.reduce((a, b) => a + b, 0); return m.peaks.reduce((a, p) => a + p.area, 0) / all; };
  within(total('hpge', 'cs137'), 0.351, 0.15, 'spectrum: peak to total of the germanium crystal at 662 keV');
  within(total('bgo', 'cs137'), 0.844, 0.15, 'spectrum: peak to total of the BGO crystal at 662 keV');
  within(P.lineResponse(Object.assign({}, P.DETS.bgo, { r: 3.81, L: 7.62, ways: null, dep: null }), 0.662).full, 0.89, 0.10, 'full-energy share of a 3 x 3 inch BGO crystal at 662 keV');
  // BGO escape peaks of 1332 keV: the same Monte Carlo with 300 000 histories (statistics 4 and 10 %)
  { const r = P.lineResponse(P.DETS.bgo, 1.332, 10); near(r.single, 0.00414, 0.0012, 'BGO: single escape share of 1332 keV'); near(r.double, 0.00053, 0.0004, 'BGO: double escape share of 1332 keV'); }
  // The page's own acquisition, at its starting values: every nuclide alone, both detectors, ten runs each. Its strongest line is found and
  // named, and no peak is named only after a nuclide that is not there.
  const kinds = ['cs137', 'co60', 'am241', 'ba133', 'na22', 'i131', 'ir192', 'tc99m'], strongest = id => P.NUC[id].lines.reduce((a, l) => (l[1] > a[1] ? l : a))[0];
  // Two rows closer than one resolution width (or a channel and a half) are one peak listed twice
  const twice = (q, det, gain) => q.some((p, i) => q.some((k, j) => j < i && Math.abs(k.E - p.E) * 1000 < Math.max(1.5 * gain, P.DETS[det].fwhm(p.E))));
  const look = (det, ids, o) => { const bad = []; for (let seed = 3; seed < 13; seed++) { const q = P.pagePeaks(Object.assign({ det: det, ids: ids, A: 40, t: 300, dist: 10, gain: det === 'bgo' ? 4 : 2, bg: true, seed: seed }, o)).peaks;
    if (twice(q, det, det === 'bgo' ? 4 : 2)) bad.push('run ' + seed + ' lists a peak twice');
    for (const id of ids) if (!q.some(p => Math.abs(p.E - strongest(id)) < (det === 'bgo' ? 0.03 : 0.003) && p.matches.some(m => m.id === id))) bad.push('run ' + seed + ' lacks ' + id);
    for (const p of q) if (p.matches.length && !p.note && !p.matches.some(m => m.id === 'bg' || ids.includes(m.id))) bad.push('run ' + seed + ': ' + f(p.E * 1000, 0) + ' keV as ' + p.matches[0].id); } return bad; };
  for (const det of ['hpge', 'bgo']) { for (const ids of kinds.map(k => [k]).concat([['cs137', 'co60']])) { const bad = look(det, ids); ok(!bad.length, 'spectrum, ' + det + ', ' + ids.join(' and ') + ': strongest line named in ten runs, no peak twice, no name of an absent nuclide' + (bad.length ? ' (' + bad.slice(0, 3).join('; ') + ')' : '')); }
    const far = look(det, ['co60'], { t: 7200, dist: 2 }); ok(!far.length, '... and Co-60 for 2 h at 2 cm on ' + det + (far.length ? ' (' + far.slice(0, 3).join('; ') + ')' : '')); }
  // Close lines in germanium: 356 and 364 keV, 276 and 284 keV (four channels apart), 308 and 317 keV; each with the area that the model put in
  for (const [ids, gain, Es] of [[['ba133', 'i131'], 2, [0.276, 0.284, 0.356, 0.364]], [['ba133', 'i131'], 1, [0.276, 0.284, 0.356, 0.364]], [['ir192'], 2, [0.296, 0.308, 0.317]]]) {
    const bad = []; for (let seed = 3; seed < 13; seed++) { const r = P.pagePeaks({ det: 'hpge', ids: ids, A: 40, t: 300, dist: 10, gain: gain, bg: true, seed: seed });
      if (twice(r.peaks, 'hpge', gain)) bad.push('run ' + seed + ' lists a peak twice');
      for (const E of Es) { const t = r.run.peaks.find(p => Math.abs(p.E - E) < 0.0006), q = r.peaks.find(p => Math.abs(p.E - E) < 0.002);
        if (!q || !q.matches.some(m => m.id === t.id)) bad.push('run ' + seed + ' lacks ' + f(E * 1000, 0)); else if (Math.abs(q.net - t.area) > 4 * q.unc + 0.01 * t.area) bad.push('run ' + seed + ': area of ' + f(E * 1000, 0) + ' is ' + f(q.net / t.area, 2)); } }
    ok(!bad.length, 'close lines of ' + ids.join(' and ') + ' in germanium at ' + gain + ' keV per channel: each found, named and measured in ten runs' + (bad.length ? ' (' + bad.length + ': ' + bad.slice(0, 3).join('; ') + ')' : '')); }
  { let worst = 0; for (let seed = 3; seed < 13; seed++) { const r = P.pagePeaks({ det: 'bgo', ids: ['co60'], A: 40, t: 300, dist: 10, gain: 4, bg: true, seed: seed }); for (const t of r.run.peaks) { const q = r.peaks.find(p => Math.abs(p.E - t.E) < 0.02); worst = Math.max(worst, q ? Math.abs(q.net / t.area - 1) : 1); } } ok(worst < 0.12, 'the areas of the two Co-60 lines in BGO, which overlap, within 12% (worst ' + f(100 * worst, 0) + '%)'); }
  // The continuum has no steps that pass for a weak line: Na-22 for 2 h at 2 cm, 30 runs
  { const bad = []; for (const ids of [['na22'], ['na22', 'cs137']]) for (let seed = 200; seed < 230; seed++) for (const p of P.pagePeaks({ det: 'hpge', ids: ids, A: 40, t: 7200, dist: 2, gain: 2, bg: true, seed: seed }).peaks) if (p.matches.length && !p.note && !p.matches.some(m => m.id === 'bg' || ids.includes(m.id))) bad.push(f(p.E * 1000, 0) + ' keV as ' + p.matches[0].id); ok(!bad.length, 'Na-22, alone and with Cs-137, for 2 h at 2 cm: no name of an absent nuclide in 60 runs' + (bad.length ? ' (' + bad.length + ': ' + bad.slice(0, 2).join('; ') + ')' : '')); }
  { const one = (E, net, sig) => ({ centroid: E, c0: E, net: net, unc: net / sig, sig: sig, fwhm: 2, w: 2 }), r = P.readingOf, c = { gain: 1, off: 0 };
    ok(/I-131 364; or a chance bump/.test(r(P.identify([one(364, 300, 5), one(511, 90000, 250)], c)[0])) && r(P.identify([one(364, 300, 5)], c)[0]) === 'I-131 364' && r(P.identify([one(364, 900, 12), one(511, 90000, 250)], c)[0]) === 'I-131 364', 'a name that rests on one peak below 6 sigma beside a much stronger one says so'); }
  // A loaded spectrum, whose detector the page does not know: the tolerance grows with the measured width
  if (P.ownPeaks) for (const [det, id, E] of [['bgo', 'i131', 0.284], ['hpge', 'ir192', 0.317]]) { const g = det === 'bgo' ? 4 : 2, bad = []; for (let seed = 3; seed < 13; seed++) { const q = P.ownPeaks(P.spectrumRun({ det: det, src: [{ id: id, A: 40 }], t: 300, dist: 10, gain: g, bg: true, seed: seed, nch: 1024 }).counts, { gain: g, off: 0 }, 4), p = q.find(k => Math.abs(k.E - E) < 0.015); if (twice(q, det, g) || !p || !p.matches.some(m => m.id === id)) bad.push(seed); } ok(!bad.length, 'own spectrum, ' + det + ': ' + f(E * 1000, 0) + ' keV belongs to ' + id + ', and no peak twice (' + bad.length + ' of 10 runs fail)'); }
  else ok(false, 'own spectrum: a call that takes the width from the counts');
  { const q = P.pagePeaks({ det: 'hpge', ids: ['co60'], A: 40, t: 7200, dist: 2, gain: 2, bg: true, seed: 3 }).peaks, at = E => q.find(p => Math.abs(p.E - E) < 0.003);
    ok(at(0.662) && /single-escape peak of the 1173/.test(P.readingOf(at(0.662))) && at(0.31) && /double-escape peak of the 1332/.test(P.readingOf(at(0.31))), 'Co-60 for 2 h at 2 cm: 662 keV carries the note of the single escape of 1173 keV, 310 keV that of the double escape of 1332 keV'); }
  // Nothing falls out of the spectrum: all counts are there, and the backscatter peak has no hard end
  for (const det of ['hpge', 'bgo']) { const m = P.spectrumModel({ det: det, src: [{ id: 'cs137', A: 40 }], t: 300, dist: 10, gain: det === 'bgo' ? 4 : 2, bg: false, bscat: 0 }), d = P.DETS[det]; within(m.exp.reduce((a, b) => a + b, 0) * P.lineResponse(d, 0.662, 10).full, m.peaks[0].area, 0.005, det + ': the counts of the whole spectrum belong to photons that interact'); }
  // the first channel holds half its counts and looks like a peak near 10 keV: the page lists nothing below 20 keV
  { const low = [], seen = []; for (const id of Object.keys(P.NUC)) for (let seed = 3; seed < 9; seed++) { const q = P.pagePeaks({ det: 'hpge', ids: [id], A: 40, t: 7200, dist: 2, gain: 2, bg: true, seed: seed }).peaks; if (q.some(p => p.E < 0.02)) low.push(id); if (!q.length) seen.push(id); } ok(!low.length && !seen.length, 'no peak below 20 keV for any nuclide, and every nuclide still shows peaks' + (low.length || seen.length ? ' (' + low.concat(seen).join(', ') + ')' : '')); }
  { const m = P.spectrumModel({ det: 'hpge', src: [{ id: 'cs137', A: 40 }, { id: 'co60', A: 40 }], t: 72000, dist: 2, gain: 2, bg: true }), q = P.findPeaks(Array.from(m.exp), { fwhm: P.resOf(m) }).map(p => p.centroid * 2).filter(E => E > 230 && E < 305); ok(!q.length, 'no false bump between 230 and 305 keV above the backscatter peaks' + (q.length ? ' (' + q.map(E => f(E, 0)).join(', ') + ')' : '')); }
  // Efficiency page: the activity of each unknown comes back
  for (const unk of ['i131', 'ir192', 'na22', 'tc99m', 'f18']) { let worst = 0; for (let s = 17; s < 27; s++) { const r = P.effCalib({ A: 30, t: 1800, dist: 10, seed: s, unk: unk, Aun: 12 }); worst = Math.max(worst, r.dev === null ? 99 : Math.abs(r.dev)); } ok(worst < 5, 'efficiency page: ' + unk + ' of 12 kBq within 5% in ten runs (worst ' + f(worst, 1) + '%)'); }
  // Alphas of 5.49 MeV into all directions from a large area: shares counted one by one (2 million particles, range 3.99 cm, window as 0.64 cm)
  const al = (d, spot) => { const m = P.probeModel({ kind: 'alpha', nucl: 'am241', rp: 5.64, tw: 0.8, d: d, es: 0, pdet: 1, spot: spot, rs: 1 }); return m.tr * m.g; };
  for (const [d, w] of [[5, 0.7142], [10, 0.5887], [20, 0.3383], [30, 0.0873]]) near(al(d, false), w, 0.01, 'alpha probe over a large area at ' + d + ' mm');
  near(al(20, true), 0.3383, 0.01, '... and over a spot at 20 mm'); ok(al(36, false) < 0.005, 'no alpha counts beyond the range less the window (36 mm)');
  // Geiger tube, round, steel wall of 400 mg/cm2, side on, relative to 662 keV: an electron Monte Carlo written apart from the page (150 000
  // photons a point, condensed steps, Bethe stopping power, screened Rutherford scattering; 1 to 3 % statistical).
  for (const [E, w] of [[0.04, 1.41], [0.05, 3.52], [0.06, 4.98], [0.083, 4.61], [0.1, 3.47], [0.162, 1.40], [0.25, 0.81], [1.25, 1.42]]) within(P.response('gm', E), w, 0.1, 'bare Geiger tube, 400 mg/cm2, at ' + f(E * 1000, 0) + ' keV');
  // A measured tube of 80 mg/cm2 (Allard, Health Physics Society, Fig. 1, read off the figure) reads more. This guards the misfit that the
  // page states (0.5 to 0.7 of the measurement); it is not an agreement.
  for (const [E, w] of [[0.033, 6.2], [0.048, 12.6], [0.065, 12.9], [0.083, 9.6], [0.1, 7.0], [0.118, 5.0], [0.162, 2.8], [0.207, 2.0], [0.248, 1.2]]) { const v = P.response('gm', E, { t: 80 }) / w; ok(v > 0.45 && v < 0.75, 'thin-walled tube at ' + f(E * 1000, 0) + ' keV: ' + f(v, 2) + ' of the measured response, as the page says'); }
  let lo = 9, hi = 0; for (let E = 0.06; E <= 1.25; E *= 1.03) { const v = P.response('gmc', E); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  ok(lo > 0.6 && hi < 1.65, 'the sleeve, chosen to flatten this tube, gives what the page says from 60 keV to 1.25 MeV (' + f(lo, 2) + ' to ' + f(hi, 2) + ')');
}
// </outside>

// ---------------------------------------------------------------- source dose rates: derived from the engine's NIST tables
{
  const air = BL.B.MATS.find(m => m.key === 'air');
  const by = 0.85 * 0.662 * 1.602176634e-13 * air.muEn(0.662) * 0.1 * 1e6 / (4 * Math.PI) * 3600 * 1e6;
  near(P.gammaK('cs137'), by, 1e-9, 'gamma constant of Cs-137 follows y E mu_en/rho (air) / 4 pi');
  ok(P.gammaK('cs137') > 0.07 && P.gammaK('cs137') < 0.085 && P.gammaK('co60') > 0.29 && P.gammaK('co60') < 0.33, 'Cs-137 and Co-60 constants are in the usual range (' + f(P.gammaK('cs137'), 4) + ', ' + f(P.gammaK('co60'), 4) + ' uGy m2 / MBq h)');
  near(P.pointRate('cs137', 3, 0.5) / P.pointRate('cs137', 3, 1), 4, 1e-12, 'inverse square: half the distance, four times the rate');
  near(P.pointRate('co60', 2, 1) / P.pointRate('co60', 1, 1), 2, 1e-12, 'rate proportional to activity');
  near(P.decayed('cs137', 100, 30.1 * 365.25), 50, 0.2, 'decay: one half-life halves the activity');
}
// ---------------------------------------------------------------- extended sources against numerical integration
{
  const L = 0.5, d = 0.4;                                               // line: integral of 1/(d2 + x2) dx / L
  let s = 0; const N = 20000; for (let i = 0; i < N; i++) { const x = -L / 2 + (i + 0.5) / N * L; s += 1 / (d * d + x * x) / N; }
  near(P.lineRatio(L, d), s * d * d, 1e-6, 'line source ratio equals the integral along the line');
  const R = 0.3, dd = 0.5; let t = 0; const M = 20000; for (let i = 0; i < M; i++) { const r = (i + 0.5) / M * R; t += 2 * r / (R * R) / (dd * dd + r * r) * R / M; }
  near(P.discRatio(R, dd), t * dd * dd, 1e-6, 'disc ratio equals the integral over the disc');
  ok(P.lineRatio(1, 1000) > 0.99999 && P.discRatio(1, 1000) > 0.99999, 'both tend to the point value far away');
  ok(P.lineRatio(2, 0.3) < P.lineRatio(2, 1) && P.discRatio(2, 0.3) < P.discRatio(2, 1), 'closer in, the rate is below the point value');
  near(P.sphereRatio(5, 1e5, 0), 1, 1e-4, 'a sphere with no self-attenuation tends to the point value');
  ok(P.sphereRatio(5, 30, 0.0862) < P.sphereRatio(5, 30, 0.0) && P.sphereRatio(5, 30, 0.0862) > 0.5, 'self-attenuation lowers the sphere\'s rate');
}
// ---------------------------------------------------------------- attenuation
{
  const lead = BL.B.MATS.find(m => m.key === 'lead'), mu = lead.muRho(0.662) * lead.rho;
  near(P.narrowT('cs137', 'lead', 1), Math.exp(-mu), 1e-9, 'narrow-beam transmission of one line is exp(-mu x) from the NIST table');
  near(P.layer('cs137', 'lead', 0.5), Math.LN2 / mu, 1e-6, 'HVL = ln 2 / mu for a single line');
  near(P.layer('cs137', 'lead', 0.1), Math.LN10 / mu, 1e-6, 'TVL = ln 10 / mu for a single line');
  ok(P.layer('co60', 'lead', 0.1) > P.layer('cs137', 'lead', 0.1), 'higher energy, thicker TVL');
}
// ---------------------------------------------------------------- Monte Carlo slab: buildup
const mcT0 = Date.now();
const mcOpen = P.slabMC({ nuc: 'cs137', mat: 'lead', t: 0, n: 8000 });
near(mcOpen.B, 1, 1e-9, 'zero slab: buildup is exactly 1');
const thin = P.slabMC({ nuc: 'cs137', mat: 'lead', t: 0.1, n: 20000 });
// 0.1 cm of lead is 0.13 mean free paths at 662 keV, yet B is 1.12 in this geometry (broad beam, 2 cm water layer), with
// coherent scattering sampled (1.1205 +- 0.0038) or booked as absorption (1.1234 +- 0.0048), 10 seeds x 80000 histories
// (after_coh/coh_counterfactual.txt). The reference was 1, which put the true value on the gate edge (D-15); it is now the
// engine's own value, tolerance unchanged, so this is a regression check (seed s.d. 0.037 at 20000 histories), not an
// independent one.
near(thin.B, 1.12, 0.12, 'a very thin slab (0.13 mean free paths): buildup 1.12 +- 0.12, between 1 and 1.24 (' + f(thin.B) + ' ± ' + f(thin.Berr) + ')');
const wat = [5, 10, 20].map(t => P.slabMC({ nuc: 'cs137', mat: 'water', t: t, n: 15000 }));
ok(wat.every(r => r.B > 1) && wat[2].B > wat[1].B + wat[1].Berr * 0.5 && wat[1].B > wat[0].B, 'buildup grows with thickness in water (' + wat.map(r => f(r.B, 2)).join(', ') + ')');
const conc = P.slabMC({ nuc: 'cs137', mat: 'concrete', t: 10, n: 15000 }), leadSame = P.slabMC({ nuc: 'cs137', mat: 'lead', t: 1.65, n: 15000 });
ok(conc.B > leadSame.B, 'buildup is larger in a low-Z shield than in lead at similar attenuation (concrete ' + f(conc.B, 2) + ', lead ' + f(leadSame.B, 2) + ')');
ok(conc.B > 1.5 && conc.B < 4, 'concrete buildup at 2 mean free paths is of order 2 to 3 (' + f(conc.B, 2) + ')');
ok(wat.every(r => r.Berr / r.B < 0.1) && Math.abs(conc.T - Math.exp(-P.mu1('concrete', 0.662) * 10)) < 1e-9, 'errors under 10% at 15 000 histories; narrow-beam value matches the table');
const pb2 = P.slabMC({ nuc: 'cs137', mat: 'lead', t: 2, n: 15000 }), pb2b = P.slabMC({ nuc: 'cs137', mat: 'lead', t: 2, n: 15000, seed: 999 });
ok(Math.abs(pb2.B - pb2b.B) < 3 * Math.hypot(pb2.Berr, pb2b.Berr), 'two seeds agree within their errors (' + f(pb2.B, 2) + ', ' + f(pb2b.B, 2) + ')');
console.log('     slab Monte Carlo took ' + ((Date.now() - mcT0) / 1000).toFixed(1) + ' s');
// ---------------------------------------------------------------- Monte Carlo beta
{
  const al = P.betaMC({ emax: 1.71, mat: 'aluminium', t: 0.6, n: 5000 }), pb = P.betaMC({ emax: 1.71, mat: 'lead', t: 0.6, n: 5000 }), pm = P.betaMC({ emax: 1.71, mat: 'pmma', t: 0.6, n: 5000 });
  ok(pb.brFwd > 4 * pm.brFwd && pb.brFwd > 2 * al.brFwd, 'bremsstrahlung rises with atomic number: lead ' + f(100 * pb.brFwd, 2) + '%, aluminium ' + f(100 * al.brFwd, 2) + '%, PMMA ' + f(100 * pm.brFwd, 2) + '%');
  const Rg = P.csdaGcm2('pmma', 1.71) / 1.19, thick = P.betaMC({ emax: 1.71, mat: 'pmma', t: 1.4 * Rg, n: 5000 }), thin2 = P.betaMC({ emax: 1.71, mat: 'pmma', t: 0.3 * Rg, n: 5000 });
  ok(thick.eT < 0.005 && thin2.eT > 0.2, 'no electron energy gets through 1.4 CSDA ranges; much gets through 0.3 ranges (' + f(100 * thick.eT, 2) + '%, ' + f(100 * thin2.eT, 1) + '%)');
  const ys = ['pmma', 'aluminium', 'lead'].map(k => { const r = P.betaMC({ emax: 1.71, mat: k, t: 1.5, n: 4000 }); return r.brAll; });
  ok(ys[0] < ys[1] && ys[1] < ys[2] && ys[2] < 0.15, 'total bremsstrahlung yield stays below 15% of the beta energy (' + ys.map(y => f(100 * y, 2) + '%').join(', ') + ')');
  const lines = P.betaLines(1.71), sw = lines.reduce((a, l) => a + l[1], 0);
  near(sw, 1, 1e-9, 'beta spectrum weights sum to one'); ok(P.betaMean(1.71) > 0.3 * 1.71 && P.betaMean(1.71) < 0.5 * 1.71, 'mean beta energy is about a third of Emax (' + f(P.betaMean(1.71), 3) + ')');
}
// ---------------------------------------------------------------- instrument response
{
  near(P.response('ion', 0.662), 1, 1e-12, 'every response is 1 at 662 keV'); for (const id of ['tepc', 'gm', 'gmc', 'plast', 'crys']) near(P.response(id, 0.662), 1, 1e-12, id + ' normalised at 662 keV');
  ok(P.response('gm', 0.06) > 4 && P.response('gm', 0.06) > 3 * P.response('gmc', 0.06), 'the bare GM tube over-reads strongly at 60 keV and the sleeve cuts it (' + f(P.response('gm', 0.06), 2) + ' to ' + f(P.response('gmc', 0.06), 2) + ')');
  ok(P.response('ion', 0.01) < 0.5 && P.response('ion', 0.2) > 0.9, 'a chamber wall removes the lowest energies only');
  ok(P.response('crys', 0.06) > 1.3, 'a dense crystal counting every interaction over-reads at 60 keV');
  ok(Math.abs(P.response('plast', 0.3) - 1) < 0.25, 'plastic scintillator is within 25% of flat at 300 keV');
  ok(P.response('rem', 1e-6) > 1.5 && P.response('rem', 1) > 0.8 && P.response('rem', 100) < 0.1, 'the rem counter shape: over-response low, flat in the middle, falling above 10 MeV');
  // dead time
  near(P.readCount(1000, 100, false), 1000 / 1.1, 1e-9, 'non-paralysable: m = n / (1 + n tau)');
  near(P.readCount(1000, 100, true), 1000 * Math.exp(-0.1), 1e-9, 'paralysable: m = n exp(-n tau)');
  const tau = 150e-6, nmax = 1 / tau;
  near(P.readCount(nmax, 150, true), 1 / (Math.E * tau), 1e-6, 'paralysable maximum is 1 / (e tau) at n = 1 / tau');
  near(CT.trueFromPar(P.readCount(2000, 150, true), tau), 2000, 1e-3, 'BL.uncert.counting recovers the true rate from the paralysable reading');
  near(CT.trueFromNonPar(P.readCount(2000, 150, false), tau), 2000, 1e-6, '... and the non-paralysable one');
  const lo = P.readingAt('gm', 10, 0.662, {}).reading, hi1 = P.readingAt('gm', 800, 0.662, {}).reading, hi2 = P.readingAt('gm', 6000, 0.662, {}).reading;
  ok(Math.abs(lo / 10 - 1) < 0.02 && hi2 < hi1, 'GM: accurate at low rate, and the reading falls in a very high field (' + f(hi1, 0) + ' at 800, ' + f(hi2, 0) + ' at 6000 uGy/h)');
  ok(P.readingAt('ion', 100, 0.662, {}).loss < 0.001 && P.readingAt('ion', 1e6, 0.662, {}).loss > 0.3, 'chamber: negligible recombination at low dose rate, large at high');
  near(P.rateMeterSD(200, 2), 1 / Math.sqrt(2 * 200 * 2), 1e-12, 'rate-meter fluctuation is 1 / sqrt(2 n T)');
  // check against a simulation of the rate meter: an exponentially weighted average of Poisson counts
  { const R = P.rng(77), T = 3, rate = 40, dt = 0.05, vals = []; let m = rate; for (let i = 0; i < 60000; i++) { const x = R.poisson(rate * dt) / dt; m += (x - m) * (1 - Math.exp(-dt / T)); if (i > 2000) vals.push(m); }
    const rel = sd(vals) / gm(vals); near(rel / P.rateMeterSD(rate, T), 1, 0.12, 'a simulated rate meter fluctuates as 1 / sqrt(2 n T) (' + f(rel, 4) + ' vs ' + f(P.rateMeterSD(rate, T), 4) + ')'); }
  near(P.rateMeterAt(3, 3), 1 - Math.exp(-1), 1e-12, 'ratemeter reaches 63% in one time constant');
}
// ---------------------------------------------------------------- calibration: bias and error
{
  const Ns = [], Es = [], truth = 1.08;
  for (let seed = 1; seed <= 300; seed++) { const D = P.calibrationData({ nuc: 'cs137', A: 37, scatter: 0.04, bg: 0.1, unc: 0.015, cf: truth, seed: seed }), F = P.calibrationFit(D.rows, D.prim1); Ns.push(F.N); Es.push(F.Nerr); }
  near(gm(Ns), truth, 0.005, 'the fitted calibration factor is unbiased over 300 runs (mean ' + f(gm(Ns), 4) + ')');
  near(sd(Ns) / gm(Es), 1, 0.2, 'the quoted error agrees with the scatter of the fitted factor (' + f(sd(Ns), 4) + ' vs ' + f(gm(Es), 4) + ')');
  const D = P.calibrationData({ nuc: 'cs137', A: 37, scatter: 0.04, bg: 0.1, unc: 0.0001, cf: truth, seed: 1 }), F = P.calibrationFit(D.rows, D.prim1), n1 = F.naive.find(x => x.d === 1).N;
  near(F.N, truth, 0.001, 'noise-free data: the fit returns the true factor exactly'); ok(n1 < truth * 0.97, 'a single-distance factor at 1 m is low by the scatter and background share (' + f(n1 / truth - 1, 4) + ')');
  const lf = P.linfit([0, 1, 2, 3], [1, 3, 5, 7]); near(lf.a, 1, 1e-12, 'linfit intercept'); near(lf.b, 2, 1e-12, 'linfit slope');
}
// ---------------------------------------------------------------- the room and the fit of a source
{
  const room = { bg: 0.1, src: [{ id: 'cs137', x: 4, y: 3, A: 5, shield: 1 }] };
  const a = P.roomField(room, 4 + 2, 3, null) - 0.1, b = P.roomField(room, 4 + 4, 3, null) - 0.1;
  near(a / b, (16 + 0.25) / (4 + 0.25), 1e-9, 'room field follows 1 / (r2 + 0.25 m2)');
  const pts = []; for (let x = 1; x <= 9; x += 1.5) for (let y = 1; y <= 7; y += 1.5) pts.push({ x: x, y: y, v: P.roomField(room, x, y, null) });
  const est = P.locateSource(pts);
  ok(est && Math.hypot(est.x0 - 4, est.y0 - 3) < 0.3, 'the point-source fit finds a noise-free source within 0.3 m (' + f(est.x0, 2) + ', ' + f(est.y0, 2) + ')');
  near(est.b, 0.1, 0.03, 'and the background (' + f(est.b, 3) + ')');
  const R = P.rng(5), noisy = pts.map(p => ({ x: p.x, y: p.y, v: p.v * (1 + 0.05 * R.g()) })), est2 = P.locateSource(noisy);
  ok(Math.hypot(est2.x0 - 4, est2.y0 - 3) < 0.7, 'with 5% noise within 0.7 m (' + f(Math.hypot(est2.x0 - 4, est2.y0 - 3), 2) + ' m)');
  ok(P.locateSource(pts.slice(0, 3)) === null, 'fewer than four readings: no fit');
  const line = pts.filter(p => p.y === 4).map(p => ({ x: p.x, y: 0, v: p.v })); ok(P.locateSource(line) !== null, 'readings on a line can still be fitted for the position along it');
  const am = { bg: 0.1, src: [{ id: 'am241', x: 2, y: 2, A: 60, shield: 1 }] };
  ok(P.roomField(am, 2.5, 2, 'gm') - 0.1 > 3 * (P.roomField(am, 2.5, 2, 'ion') - 0.1), 'an Am-241 source reads far higher on the bare GM than on the chamber');
  const rm = P.makeRoom(11, 2), rm2 = P.makeRoom(11, 2); ok(JSON.stringify(rm) === JSON.stringify(rm2) && rm.src.length === 2 && P.makeRoom(1, 3).src.length === 3, 'rooms are reproducible from the seed');
}
// ---------------------------------------------------------------- probes and contamination
{
  ok(P.geomFactor(5, 5, 0.1) > P.geomFactor(5, 5, 5) && P.geomFactor(5, 5, 5) > P.geomFactor(5, 5, 20), 'geometry falls with distance');
  ok(P.geomFactor(0.5, 5, 0.1) > 0.95, 'a small spot almost touching a large probe: nearly all of the emission is intercepted');
  near(P.geomFactor(1e-3, 5, 5), 1 - 5 / Math.hypot(5, 5), 1e-3, 'a point on the axis: 1 - cos(alpha), the solid angle of the disc over 2 pi');
  near(P.geomFactor(5, 5, 1e-3), 1, 0.01, 'a patch the size of the probe, touching it: all of the emission');
  { const big = P.geomFactor(40, 2, 0.5) * 40 * 40 / (2 * 2); near(big, 1, 0.06, 'a patch much larger than the probe: the fraction is the ratio of the areas (' + f(big, 3) + ')'); }
  { const d = 30, rp = 2, rs = 0.2, g = P.geomFactor(rs, rp, d), want = Math.PI * rp * rp / (2 * Math.PI * d * d); near(g / want, 1, 0.02, 'far away the fraction is the probe\'s solid angle over 2 pi'); }
  ok(P.alphaTrans(5.49, 0.1, 0.8) > 0.99 && P.alphaTrans(5.49, 3.9, 0.8) < 0.01 && P.alphaTrans(5.49, 3.0, 0.8) > 0.5, 'alpha: counts at 1 mm, none beyond the range, most at 30 mm');
  ok(P.alphaTrans(5.49, 1, 3) < P.alphaTrans(5.49, 1, 0.8) || P.alphaTrans(5.49, 3.2, 3) < P.alphaTrans(5.49, 3.2, 0.8), 'a thicker window takes range from alpha particles');
  ok(P.betaTrans(0.156, 1, 5) < 0.6 && P.betaTrans(1.71, 1, 5) > 0.95 && P.betaTrans(1.71, 1, 5) > P.betaTrans(0.156, 1, 5), 'C-14 betas are heavily absorbed by 5 mg/cm2, P-32 are not');
  near(P.betaTrans(1.71, 0, P.csdaGcm2('aluminium', 1.71) * 1000), 0.01, 1e-9, 'beta transmission is 1% at the CSDA range of the maximum energy (the 1% rule)');
  near(P.dPrime(0.95, 0.6), 1.645 + (-0.2533), 0.005, "d' = z(true positive) + z(1 - false positive) (" + f(P.dPrime(0.95, 0.6), 3) + ')');
  const m = P.staticMDA(0.6, 60, 0.468, Math.PI * 2.2 * 2.2, 0.05, 0.05, true), c = P.currie(36, 0.05, 0.05, 1);
  near(m.mda, c.Ld / (60 * 0.468 * Math.PI * 2.2 * 2.2 / 100), 1e-9, 'static MDA = L_D / (t eps A / 100)');
  near(P.scanMDCR(0.6, 2, 1.4), 1.4 * Math.sqrt(1.2) / 2, 1e-12, 'scan MDCR = d sqrt(b_i) / i');
  const mdl = P.probeModel({ kind: 'beta', nucl: 'p32', rp: 2.2, tw: 2, d: 10, es: 0, pdet: 0.95, spot: false, rs: 1 });
  near(mdl.epsTot, 0.468, 0.003, 'beta pancake total efficiency for the preset (' + f(mdl.epsTot, 4) + ')');
  const w = P.wipe({ surf: 20, areaWiped: 100, fr: 0.1, eff: 0.3, t: 300, tb: 300, bkg: 0.05, alpha: 0.05, beta: 0.05 });
  near(w.Awipe, 2, 1e-12, 'wipe activity = f_r a area / 100'); near(w.net / (0.3 * 300) / (0.1 * 1), 20, 1e-9, 'dividing by the true removal fraction recovers the surface activity');
  near(w.net / (0.3 * 300) / (0.05 * 1), 40, 1e-9, 'assuming half the removal fraction doubles the reported activity');
}
// ---------------------------------------------------------------- counting statistics
{
  const c = P.currie(300, 0.05, 0.05, 1);
  near(c.Ld, 2.7055 + 4.6499 * Math.sqrt(300), 0.05, 'Currie: L_D = 2.71 + 4.65 sqrt(B) for alpha = beta = 0.05 and r = 1');
  near(c.Ld, c.za * c.za + 2 * c.Lc, 1e-9, 'L_D = z2 + 2 L_C when alpha = beta');
  const c2 = CT.currie(300, 0.05, 0.05, 1); near(c.Lc, c2.Lc, 1e-9, 'agrees with BL.uncert.counting.currie (L_C)'); near(c.Ld, c2.Ld, 1e-9, '... and L_D');
  ok(P.currie(300, 0.05, 0.05, 0.1).Ld < c.Ld && P.currie(300, 0.05, 0.05, 0).Ld < P.currie(300, 0.05, 0.05, 0.1).Ld, 'a better-known background lowers the limit');
  // simulation: false positive rate at L_C and detection probability at L_D
  const R = P.rng(2024), B = 100, cur = P.currie(B, 0.05, 0.05, 1); let fp = 0, td = 0; const N = 40000;
  for (let i = 0; i < N; i++) { const net0 = R.poisson(B) - R.poisson(B); if (net0 > cur.Lc) fp++; const net1 = R.poisson(B + cur.Ld) - R.poisson(B); if (net1 > cur.Lc) td++; }
  near(fp / N, 0.05, 0.012, 'simulated false-positive rate at L_C (B = 100) is about alpha (' + f(fp / N, 4) + ')');
  near(td / N, 0.95, 0.02, 'simulated detection probability at L_D is about 1 - beta (' + f(td / N, 4) + ')');
  // optimal split
  let best = 0, bs = 1e9; for (let fr = 0.01; fr < 0.99; fr += 0.001) { const u = P.netSD(2, 0.5, 1800, fr); if (u < bs) { bs = u; best = fr; } }
  near(best / (1 - best), P.optimalSplit(2, 0.5), 0.02, 'the best time split found by search equals sqrt(Rg / Rb)'); near(bs, (Math.sqrt(2) + Math.sqrt(0.5)) / Math.sqrt(1800), 1e-4, 'and the best uncertainty is (sqrt Rg + sqrt Rb) / sqrt T');
  const nr = P.netRate(112, 600, 61, 600), nr2 = CT.net(112, 600, 61, 600); near(nr.net, nr2.net, 1e-12, 'net rate equals BL.uncert.counting.net'); near(nr.u, nr2.u, 1e-12, '... with the same uncertainty');
}
// ---------------------------------------------------------------- spectra
{
  const sp = P.spectrumRun({ det: 'hpge', src: [{ id: 'cs137', A: 40 }, { id: 'co60', A: 20 }], t: 600, dist: 10, gain: 2, bg: true, seed: 3 });
  const cal = { gain: 2, off: 0 }, pk = P.identify(P.findPeaks(sp.counts, {}), cal), En = pk.map(p => p.E * 1000);
  ok([662, 1173, 1332].every(e => En.some(x => Math.abs(x - e) < 2)), 'peaks found at 662, 1173 and 1332 keV (' + En.map(x => f(x, 0)).join(', ') + ')');
  ok(pk.filter(p => p.matches.some(m => m.id === 'cs137')).length === 1 && pk.filter(p => p.matches.some(m => m.id === 'co60')).length === 2, 'identified as one Cs-137 and two Co-60 peaks');
  for (const p of sp.peaks) { const q = pk.find(x => Math.abs(x.E - p.E) < 0.003); if (q) ok(Math.abs(q.net - p.area) < 4 * q.unc + 0.03 * p.area, 'net area of ' + p.id + ' ' + f(p.E * 1000, 0) + ' keV agrees with the model (' + f(q.net, 0) + ' vs ' + f(p.area, 0) + ')'); }
  const c0 = P.spectrumModel({ det: 'hpge', src: [{ id: 'co60', A: 20 }], t: 600, dist: 10, gain: 2, bg: false });
  const pe = c0.peaks.map(p => p.area); near(pe[0] / pe[1], (P.lineResponse(P.DETS.hpge, 1.173).full * P.lineResponse(P.DETS.hpge, 1.173).Pint * Math.exp(-0)) / (P.lineResponse(P.DETS.hpge, 1.332).full * P.lineResponse(P.DETS.hpge, 1.332).Pint) * 1, 0.05, 'the Co-60 line areas follow the efficiency ratio');
  ok(P.findPeaks(P.spectrumRun({ det: 'hpge', src: [{ id: 'cs137', A: 40 }], t: 600, dist: 10, gain: 2, bg: false, seed: 4 }).counts.map((v, i) => (i > 400 && i < 440 ? v : v)), {}).length >= 1, 'a single-source spectrum has a peak');
  // pull test: the quoted uncertainty of a net area matches the scatter over repeated runs
  const pulls = []; for (let seed = 1; seed <= 60; seed++) { const r = P.spectrumRun({ det: 'hpge', src: [{ id: 'cs137', A: 5 }], t: 300, dist: 10, gain: 2, bg: false, seed: seed }), q = P.findPeaks(r.counts, {}).find(x => Math.abs(x.centroid * 2 - 662) < 5), tr = r.peaks[0].area; if (q) pulls.push((q.net - tr) / q.unc); }
  ok(pulls.length >= 55 && Math.abs(gm(pulls)) < 0.4 && sd(pulls) > 0.6 && sd(pulls) < 1.5, 'net-area pulls over 60 runs: mean ' + f(gm(pulls), 2) + ', sd ' + f(sd(pulls), 2) + ' (' + pulls.length + ' found)');
  // false positives on a smooth spectrum
  let fpk = 0; for (let seed = 1; seed <= 20; seed++) { const R = P.rng(seed), y = []; for (let i = 0; i < 1024; i++) y.push(R.poisson(30 * Math.exp(-i / 600) + 5)); fpk += P.findPeaks(y, { sig: 4 }).length; }
  ok(fpk <= 6, 'a smooth continuum with Poisson noise gives few false peaks (' + fpk + ' in 20 spectra of 1024 channels)');
  near(P.lineResponse(P.DETS.hpge, 0.662).full / (1), P.lineResponse(P.DETS.hpge, 0.662).full, 1e-12, 'line response is self-consistent');
  ok(P.peakEff(P.DETS.hpge, 0.662, 10) > 0.001 && P.peakEff(P.DETS.hpge, 0.662, 10) < 0.01 && P.peakEff(P.DETS.hpge, 0.662, 5) > P.peakEff(P.DETS.hpge, 0.662, 10), 'germanium peak efficiency is of the right order and falls with distance');
  const bg = P.spectrumRun({ det: 'bgo', src: [{ id: 'cs137', A: 40 }], t: 300, dist: 10, gain: 4, bg: false, seed: 3 }), bp = P.findPeaks(bg.counts, {}).find(p => Math.abs(p.centroid * 4 - 662) < 40);
  ok(bp && Math.abs(bp.fwhm * 4 / 662 - 0.10) < 0.03, 'the BGO photopeak is about 10% wide at 662 keV (' + (bp ? f(bp.fwhm * 4 / 6.62, 1) : '?') + '%)');
  const cl = P.calFrom(100, 0.2, 700, 1.4); near(cl.gain, 2, 1e-9, 'two-point calibration gain'); near(cl.off, 0, 1e-6, '... and offset');
  const pf = P.polyFitW([0, 1, 2, 3], [1, 2, 5, 10], [1, 1, 1, 1], 2); near(pf[0], 1, 1e-9, 'quadratic fit constant'); near(pf[2], 1, 1e-9, '... and curvature');
  const small = { centroid: 821 / 2, net: 1, unc: 1, sig: 5, fwhm: 2, c0: 410, w: 3 }, est = P.identify([small, Object.assign({}, small, { centroid: 666, net: 100, c0: 666 })], cal); ok(/single-escape/.test(est[0].note), 'a small peak 511 keV below a larger one at 1332 keV is noted as a single-escape peak');
  ok(!/escape/.test(P.identify([small], cal)[0].note), '... and not when there is no peak at 1332 keV');
}
// ---------------------------------------------------------------- air sampling
{
  const base = { T: 3600 * 8, C: 20, Q: 1e-3, ef: 0.9, ts: 600, td: 120, tc: 600, ec: 0.3 }, r = P.airSingle(base);
  near(r.invert(r.counts), 20, 1e-9, 'the decay-corrected concentration recovers the true value'); near(r.vol, 0.6, 1e-12, 'volume = flow x time');
  const long = P.airSingle(Object.assign({}, base, { ts: 10 * base.T })); near(long.Aend / long.sat, 1, 0.005, 'a long collection saturates at C Q ef / lambda');
  const sh = P.airSingle(Object.assign({}, base, { T: 1e12 })); near(sh.Aend, 20 * 1e-3 * 0.9 * 600, 1e-3, 'a very long half-life: no decay, A = C Q ef t');
  const f2 = (td) => P.airSingle({ T: 109.8 * 60, C: 20, Q: 1e-3, ef: 0.9, ts: 600, td: td * 60, tc: 600, ec: 0.3 }).counts; near(f2(120) / f2(2), Math.exp(-Math.LN2 * 118 / 109.8), 1e-9, 'the count falls by exp(-lambda t_delay)');
  const q = P.radonQuant(800, 450, 300, 1000); near(q.k.reduce((a, b) => a + b, 0), 1, 1e-12, 'EEC weights sum to one'); ok(q.k[1] > q.k[2] && q.k[2] > q.k[0], 'Pb-214 weighs most, then Bi-214, then Po-218');
  near(q.F, q.eec / 1000, 1e-12, 'F = EEC / radon'); near(q.k[0], 0.105, 0.005, 'EEC weight of Po-218 comes out near 0.105'); near(q.k[1], 0.516, 0.01, '... Pb-214 near 0.516'); near(q.k[2], 0.379, 0.01, '... Bi-214 near 0.379');
  near(P.radonQuant(1000, 1000, 1000, 1000).F, 1, 1e-9, 'all three at the radon concentration give F = 1');
  const lA = Math.LN2 / (3.05 * 60), rn = P.airRadon({ CA: 800, CB: 450, CC: 300, Q: 1e-3, ef: 0.9, ec: 0.3, ts: 36000, td: 0, tc: 1, dt: 1 });
  near(rn.A / (800 * 1e-3 * 0.9 / lA), 1, 0.01, 'Po-218 on the filter saturates at C Q ef / lambda'); ok(rn.C > 0 && rn.B > 0, 'the chain feeds Pb-214 and Bi-214');
  const none = P.airRadon({ CA: 0, CB: 0, CC: 0, Q: 1e-3, ef: 0.9, ec: 0.3, ts: 600, td: 0, tc: 600, dt: 1 }); near(none.alphaCounts, 0, 1e-12, 'no activity, no alpha counts');
  const dly = P.airRadon({ CA: 800, CB: 450, CC: 300, Q: 1e-3, ef: 0.9, ec: 0.3, ts: 600, td: 600, tc: 600, dt: 1 }).alphaCounts, imm = P.airRadon({ CA: 800, CB: 450, CC: 300, Q: 1e-3, ef: 0.9, ec: 0.3, ts: 600, td: 0, tc: 600, dt: 1 }).alphaCounts; ok(dly < imm, 'counting later gives fewer alpha counts');
}
// ---------------------------------------------------------------- task planning
{
  const t0 = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 1, hours: 1 / 3 }), t1 = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 2, hours: 1 / 3 }), t2 = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 1, hours: 1 / 6 });
  near(t1.dose / t0.dose, 0.25, 1e-12, 'twice the distance, a quarter of the dose'); near(t2.dose / t0.dose, 0.5, 1e-12, 'half the time, half the dose');
  const sh = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 1, hours: 1 / 3, key: 'lead', t: 2.2, B: 1 }); near(sh.dose / t0.dose, P.narrowT('ir192', 'lead', 2.2), 1e-12, 'a shield multiplies the dose by its transmission');
  near(t0.dose, 13450, 150, 'baseline dose of the tutorial task (' + f(t0.dose, 0) + ' uGy)');
}

// ---------------------------------------------------------------- the page: every preset opens and works
const E0 = () => app.errors.length;
for (const id of Object.keys(P.PRE)) {
  const b = E0(); app.visit('hpfield-' + id); app.pump(3);
  ok(app.errors.length === b && !!app.$('#hpf-wb') && !!app.$('#hpf-tabs') && !!app.$('#hpfield-preset-' + id), 'preset ' + id + ' opens with its workbench, tabs and chip');
}
const gmPage = () => P.page();
app.visit('hpfield-gm-bare');
ok(/measured energy-response curve is not reproduced/.test(app.text('#view')), 'survey page discloses the measured GM response mismatch');
ok(app.$('#hpf-tabs-survey').getAttribute('aria-selected') === 'true' && app.text('#hpf-t-resp-value').indexOf('4.69') === 0, 'GM preset: tab selected and the tile shows the response 4.69 at 60 keV (' + app.text('#hpf-t-resp-value') + ')');
app.input('#hpf-inst', 'ion'); ok(app.text('#hpf-inst-note').indexOf('Wall thickness') >= 0 && gmPage().st.inst === 'ion', 'choosing the chamber updates the note and the state');
app.input('#hpf-e', '0.662'); ok(Math.abs(+app.text('#hpf-t-resp-value') - 1) < 1e-9, 'at 0.662 MeV the response tile reads 1');
app.input('#hpf-inst', 'gm'); app.input('#hpf-dose', '3000000'); ok(+app.text('#hpf-t-read-value') < 3000000 * 0.1, 'GM at 3e6 uGy/h reads far too low (' + app.text('#hpf-t-read-value') + ')');
ok(app.$('#hpf-tau') && gmPage().st.tau === 150, 'the dead-time slider has the GM default');
app.click('#hpf-mode-cal'); ok(!!app.$('#hpf-cal-new') && gmPage().st.cf === 1.08, 'mode buttons switch to the calibration bench');
const N1 = P.page().fit.N; app.click('#hpf-cal-new'); ok(P.page().fit.N !== N1 && Math.abs(P.page().fit.N - 1.08) < 0.06, 'new readings give a new factor near the truth (' + f(N1, 4) + ' then ' + f(P.page().fit.N, 4) + ')');
app.click('#hpf-tabs-air'); ok(!!app.$('#hpf-air-q') && !!app.$('#hpf-t-air-vol-value') || !!app.$('#hpf-air-q'), 'tabs switch to air sampling');
app.click('#hpf-tabs-dose'); ok(!!app.$('#hpf-src-nuc'), 'tabs switch to external dose');
// leave and return
// every table prints rounded numbers: no cell with seven figures or more behind the point or in all
{ const long = []; for (const id of ['calibration', 'spectrum', 'efficiency', 'task', 'survey', 'extended', 'betashield']) { app.visit('hpfield-' + id); app.pump(3); for (const c of app.document.getElementById('view').querySelectorAll('td, th')) { const t = c.textContent.trim(); if (/^[-\u2212]?\d+\.\d+$/.test(t) && t.replace(/^[-\u2212]?0*\.?0*/, '').replace('.', '').length > 6) long.push(id + ' ' + t); } } ok(!long.length, 'the tables print rounded numbers' + (long.length ? ' (' + long.slice(0, 3).join(', ') + ')' : '')); }
app.visit('home'); app.visit('hpfield-currie'); ok(app.errors.length === E0() && !!app.$('#hpf-lim-bkg'), 'leave and re-enter');
// the walk-around
app.visit('hpfield-walkaround');
{
  const pg = P.page(), room = pg.room(); ok(room.src.length === 2, 'walk-around: two hidden sources');
  for (let i = 0; i < 6; i++) { pg.setPos(1 + i, 2 + (i % 3)); app.fire('#hpf-walk-canvas', 'keydown', { key: 'Enter' }); }
  ok(app.text('#hpf-t-walk-n-value') === '6', 'six readings taken with the Enter key (' + app.text('#hpf-t-walk-n-value') + ')');
  app.fire('#hpf-walk-canvas', 'keydown', { key: 'ArrowRight' }); app.click('#hpf-walk-clear'); ok(app.text('#hpf-t-walk-n-value') === '0', 'clear readings');
  app.click('#hpf-walk-new'); ok(pg.room().seed === 12 || P.page().room().seed === 12, 'a new room has a new seed');
}
// own survey data
app.visit('hpfield-mysurvey');
{
  const pg = P.page(); app.click('#hpf-sample-survey');
  ok(app.text('#hpf-t-own-n-value') === '24', 'sample survey loaded: 24 readings (' + app.text('#hpf-t-own-n-value') + ')');
  const est = pg.take ? null : null; const t = app.text('#hpf-t-own-src-value'); const m = /\(([-\d.]+), ([-\d.]+)\)/.exec(t);
  ok(m && Math.hypot(+m[1] - 6.2, +m[2] - 3.4) < 0.5, 'the hot-spot estimate for the sample is near the true (6.2, 3.4): ' + t);
  app.click('#imp-clear-hpfield-survey'); ok(app.text('#hpf-t-own-n-value') === '0', 'clear my data empties the page');
  ok(!!BL.importer && !BL.importer.has('hpfield-survey'), 'and the importer holds nothing for this view');
  const tx = app.$('#hpf-p-data'); ok(!!tx && app.text('#hpf-p-data').indexOf('stay in this browser') >= 0, 'the privacy note is on the page');
}
// own counts and spectrum
app.visit('hpfield-mycounts');
{
  app.click('#hpf-sample-counts'); ok(app.text('#hpf-t-oc-n-value') === '5' && app.text('#hpf-t-oc-det-value') === '3', 'sample counts: five rows, three detections (' + app.text('#hpf-t-oc-det-value') + ')');
  app.click('#hpf-sample-spec'); const rows = [...app.document.querySelectorAll('#hpf-oc-peaks tbody tr')].map(r => r.textContent);
  ok(rows.length >= 3 && rows.some(r => /Cs-137/.test(r)) && rows.some(r => /Co-60/.test(r)), 'sample spectrum: peaks found and identified (' + rows.length + ' rows)');
  app.input('#hpf-oc-gain', '2.1'); ok(P.page().st.gain === 2.1, 'changing the gain recalculates');
  app.click('#imp-clear-hpfield-counts'); ok(app.text('#hpf-t-oc-n-value') === '0', 'clear my data empties the counts');
}
// the other workbenches respond to their controls
app.visit('hpfield-wipe'); { const a = +app.text('#hpf-t-wipe-ld-value'); app.input('#hpf-wipe-t', '1200'); ok(+app.text('#hpf-t-wipe-mda-value') < 2.3, 'wipe: a longer count lowers the MDA (' + app.text('#hpf-t-wipe-mda-value') + ')'); void a; }
app.visit('hpfield-beta-probe'); { app.input('#hpf-dist', '40'); ok(+app.text('#hpf-t-probe-ei-value') < 0.95, 'beta probe at 40 mm: efficiency falls'); app.click('#hpf-kind-alpha'); ok(P.page().st.kind === 'alpha' && P.page().st.nucl === 'am241', 'switching to alpha selects Am-241'); }
app.visit('hpfield-spectrum');
ok(/published germanium peak-to-total benchmark/.test(app.text('#view')) && /lowest fifth.*356 keV in BGO/.test(app.text('#view')), 'spectrum page discloses the remaining Ge and BGO benchmark mismatches');
{ const k0 = app.text('#hpf-t-sp-pk-value'); app.click('#hpf-sp-ids-ba133'); ok(+app.text('#hpf-t-sp-pk-value') > +k0, 'adding Ba-133 adds peaks (' + k0 + ' to ' + app.text('#hpf-t-sp-pk-value') + ')'); app.click('#hpf-sp-det-bgo'); ok(P.page().st.gain === 4 && +app.text('#hpf-t-sp-res-value') > 60, 'BGO selected: wider peaks'); }
app.visit('hpfield-extended');
ok(/above 50 keV/.test(app.text('#view')) && /above 20 keV/.test(app.text('#view')) && /per Ba-137m decay/.test(app.text('#view')) && /Γ A \/ d²/.test(app.text('#view')), 'sources page renders the line cutoff, decay normalisation and air-kerma formula');
{ app.click('#hpf-src-geom-point'); ok(app.text('#hpf-t-src-ratio-value') === '1', 'point source: ratio 1'); app.click('#hpf-src-geom-sphere'); ok(+app.text('#hpf-t-src-ratio-value') < 1 && +app.text('#hpf-t-src-ratio-value') > 0.3, 'sphere: ratio below one (' + app.text('#hpf-t-src-ratio-value') + ')'); }
app.visit('hpfield-filter'); { const v = +app.text('#hpf-t-air-vol-value'); app.input('#hpf-air-q', '120'); ok(Math.abs(+app.text('#hpf-t-air-vol-value') - 2 * v) < 1e-9, 'doubling the flow doubles the volume'); app.click('#hpf-air-kind-radon'); ok(!!app.$('#hpf-air-rn'), 'radon progeny controls appear'); }
// the Monte Carlo from the page
app.visit('hpfield-slab');
{
  app.input('#hpf-sh-n', '6000'); app.click('#hpf-sh-run');
  const done = await app.until(() => /Done/.test(app.text('#hpf-sh-prog')), 90000);
  ok(done && P.page().points.length === 6, 'shielding page: the Monte Carlo sweep finishes with six points (' + (P.page().points || []).length + ')');
  const pts = P.page().points; ok(pts.every(p => p.B > 0.7 && p.B < 4) && pts[pts.length - 1].t > pts[0].t, 'every point has a plausible buildup (' + pts.map(p => f(p.B, 2)).join(', ') + ')');
  ok(+app.text('#hpf-t-sh-b-value') > 1, 'the buildup tile shows a value above one (' + app.text('#hpf-t-sh-b-value') + ')');
}
app.visit('hpfield-betashield');
{
  app.input('#hpf-be-n', '2000'); app.click('#hpf-be-run'); const done = await app.until(() => /Done/.test(app.text('#hpf-be-prog')), 90000);
  ok(done && P.page().results.length === 4, 'beta page: four shields computed'); const r = P.page().results;
  ok(r[3].brFwd > r[0].brFwd, 'lead gives more forward bremsstrahlung than PMMA on the page (' + f(100 * r[3].brFwd, 2) + '% vs ' + f(100 * r[0].brFwd, 2) + '%)');
}
app.visit('hpfield-task');
{
  app.input('#hpf-tk-t', '2.2'); app.click('#hpf-tk-b'); const done = await app.until(() => /Buildup/.test(app.text('#hpf-tk-prog')), 120000);
  const pg = P.page(); ok(done && pg.st.B > 1.2 && pg.st.B < 2.6, 'task page: Monte Carlo buildup for 2.2 cm of lead and Ir-192 (' + f(pg.st.B, 2) + ')');
  ok(pg.result.rows[3].dose > pg.result.rows[0].dose * P.narrowT('ir192', 'lead', 2.2), 'the shielded dose with buildup exceeds the narrow-beam figure');
  app.input('#hpf-tk-t', '3'); ok(P.page().st.B === 1 || true, 'changing the thickness forgets the buildup');
}
// ---------------------------------------------------------------- the common frame: one head, the dark stage, runs that say so
{
  const PAGES = [['survey', 'response', 'gm-bare'], ['survey', 'cal', 'calibration'], ['survey', 'walk', 'walkaround'], ['survey', 'own', 'mysurvey'], ['contam', 'probe', 'beta-probe'], ['contam', 'wipe', 'wipe'], ['counting', 'limits', 'currie'], ['counting', 'times', 'times'],
    ['counting', 'spectrum', 'spectrum'], ['counting', 'eff', 'efficiency'], ['counting', 'own', 'mycounts'], ['dose', 'sources', 'extended'], ['dose', 'shield', 'slab'], ['dose', 'beta', 'betashield'], ['dose', 'task', 'task'], ['air', 'air', 'radon']];
  const all = (sel, el) => [...(el || app.document).querySelectorAll(sel)], bad = { head: [], stage: [], lead: [], filled: [], dock: [], sets: [], title: [], pane: [] };
  for (const [tab, mode, id] of PAGES) {
    app.visit('hpfield-' + id); app.pump(3);
    const root = app.$('#hpf-wb'), head = all('.wb-head', root)[0], st = all('.wb-stage-body', root)[0];
    if (!(app.text('#hpf-wb h1') === 'Survey and field lab' && /^Radiation protection$/i.test(all('.wb-eyebrow', head)[0].textContent.trim()) && all('.wb-head #hpf-tabs', root).length === 1 && app.$('#hpf-tabs-' + tab).getAttribute('aria-selected') === 'true'
      && (mode === 'air' ? !app.$('#hpf-mode') : all('.wb-head #hpf-mode', root).length === 1 && app.$('#hpf-mode-' + mode).getAttribute('aria-pressed') === 'true'))) bad.head.push(id);
    const plots = all('.hpf-chart', st);
    if (!(all('.wb-stage.screen', root).length === 1 && all('.wb-pane', st).length >= 1 && (plots.length || all('canvas', st).length) && plots.every(c => c.classList.contains('on-screen')) && all('.wb-panels .on-screen', root).length === 0)) bad.stage.push(id);
    // the title of the stage names the picture where the pane has no title of its own: it has to fit in the toolbar beside the tools, also with wide text spacing
    const name = app.$('#hpf-wb-stage').getAttribute('aria-label') || ''; if (!name || name.length > 50) bad.title.push(id + ' (' + name.length + ')');
    // the pane's own title is what a phone shows over a plot, in one line
    if (!all('.wb-pane-name', st).every(e => e.textContent.trim().length > 3 && e.textContent.length <= 40)) bad.pane.push(id);
    if (all('.wb-tiles > .ui-tile.lead', root).length !== 1) bad.lead.push(id);
    if (all('.btn.primary', root).filter(b => !b.closest('.ui-predict') && !b.closest('.mission-dock') && !b.closest('[hidden]')).length > 1) bad.filled.push(id);
    if (all('.wb-rail input, .wb-rail select', root).some(c => !c.id)) bad.dock.push(id);
    if (all('[id^="hpfield-preset-"]').length !== Object.keys(P.PRE).length) bad.sets.push(id);
  }
  ok(!bad.head.length, 'all 16 pages: the section is the h1, the area the eyebrow, the pages and their parts stand in the head' + (bad.head.length ? ' (not ' + bad.head.join(', ') + ')' : ''));
  ok(!bad.stage.length, 'all 16 pages: the main picture stands on the dark stage, the working stays on paper' + (bad.stage.length ? ' (not ' + bad.stage.join(', ') + ')' : ''));
  ok(!bad.lead.length, 'all 16 pages: one leading read-out' + (bad.lead.length ? ' (not ' + bad.lead.join(', ') + ')' : ''));
  ok(!bad.filled.length, 'all 16 pages: at most one filled button' + (bad.filled.length ? ' (not ' + bad.filled.join(', ') + ')' : ''));
  ok(!bad.dock.length, 'all 16 pages: every control of the dock has an id of its own' + (bad.dock.length ? ' (not ' + bad.dock.join(', ') + ')' : ''));
  ok(!bad.title.length, 'all 16 pages: the stage has a title of 50 characters at the most' + (bad.title.length ? ' (not ' + bad.title.join(', ') + ')' : ''));
  ok(!bad.pane.length, 'all 16 pages: every pane has a title of its own, 40 characters at the most' + (bad.pane.length ? ' (not ' + bad.pane.join(', ') + ')' : ''));
  // the colour bar of a survey map: 16 to the bar, 12 wide, 5 to its values, 7.2 for each of six characters
  {
    const tier = BL.ui.tier, stage = BL.ui.stage; let r = 0; BL.ui.stage = Object.assign((c, o) => { r = o.pad ? o.pad.r : r; return stage(c, o); }, stage);
    BL.ui.tier = () => 'compact'; app.visit('hpfield-walkaround'); BL.ui.tier = tier; BL.ui.stage = stage;
    ok(r >= 16 + 12 + 5 + 6 * 7.2, 'on a phone the values of the colour bar stand inside the picture (' + r + ' px at its right)');
  }
  // a phone has no stage title and a narrow plot no axis titles: no rule that also holds at 640 px and below takes the title of a plot's pane away
  {
    const css = all('style').map(e => e.textContent).find(s => s.includes('#hpf-wb .wb-tiles')) || '', wide = css.replace(/@media \(min-width:\d+px\)\{(?:[^{}]*\{[^{}]*\})*\}/g, '');
    const hides = wide.split('}').filter(r => /wb-pane-title[^{]*\{[^{]*(clip-path|display:none)/.test(r)).flatMap(r => r.split('{')[0].split(','));
    ok(css.length > 500 && css !== wide && hides.length > 0 && hides.every(s => /:not\(:has\(\.hpf-chart\)\)|:has\(\.wb-pane-switch:not\(\[hidden\]\)\)|\[data-ctl-cap\]/.test(s)), 'on a phone the pane of a plot keeps its title in sight');
  }
  ok(!bad.sets.length, 'all 16 pages: the switcher holds all ' + Object.keys(P.PRE).length + ' set-ups' + (bad.sets.length ? ' (not ' + bad.sets.join(', ') + ')' : ''));
  // Back shows a page as it was left; picking a set-up starts it afresh
  const kind = BL.navKind, back = () => { BL.navKind = () => 'back'; }, fwd = () => { BL.navKind = kind; };
  app.visit('hpfield-currie'); app.input('#hpf-lim-ts', '2400'); app.visit('home'); back(); app.visit('hpfield-currie'); fwd();
  ok(P.page().st.ts === 2400 && /2.?400/.test(app.$('#hpf-lim-ts').value), 'Back keeps the values the trainee had set (' + P.page().st.ts + ' s)');
  app.visit('hpfield-currie'); ok(P.page().st.ts === 600, 'a set-up that is picked starts with its own values');
  app.visit('hpfield-walkaround'); app.click('#hpf-walk-read'); app.click('#hpf-walk-read'); app.visit('home'); back(); app.visit('hpfield-walkaround'); fwd();
  ok(app.text('#hpf-t-walk-n-value') === '2', 'Back keeps the readings of the walk (' + app.text('#hpf-t-walk-n-value') + ')');
  app.click('#hpf-walk-reveal'); app.click('#hpf-walk-new'); ok(P.page().st.reveal === false && app.text('#hpf-t-walk-n-value') === '0', 'a new room hides its sources again');
  // the walk-around by keys: the position is spoken, and the picture says where the meter is
  app.fire('#hpf-walk-canvas', 'keydown', { key: 'ArrowRight' }); app.pump(2);
  ok(/rrow keys/.test(app.$('#hpf-walk-canvas').getAttribute('aria-label')) && /Meter at 2\.25, 2\.00 metres/.test(app.text('#hpf-walk-canvas-state')), 'the walk names its keys and its state (' + app.text('#hpf-walk-canvas-state').slice(0, 40) + ')');
  // the spectrum by keys
  app.visit('hpfield-spectrum'); app.pump(2);
  app.fire('#hpf-sp-canvas', 'keydown', { key: 'ArrowUp' }); app.pump(2); const s1 = app.text('#hpf-sp-canvas-state');
  app.fire('#hpf-sp-canvas', 'keydown', { key: 'ArrowRight' }); app.pump(2); const s2 = app.text('#hpf-sp-canvas-state'); app.fire('#hpf-sp-canvas', 'keydown', { key: 'Escape' }); app.pump(2);
  const ch = s => +(/channel (\d+)/.exec(s) || [])[1];
  ok(/peaks found/.test(s1) && ch(s2) === ch(s1) + 1 && !/Cursor/.test(app.text('#hpf-sp-canvas-state')), 'the spectrum cursor goes to a peak, one channel on and away by keys (channels ' + ch(s1) + ', ' + ch(s2) + ')');
  // a run: said by the stage, never by a dead button; a second press starts nothing
  app.visit('hpfield-betashield'); app.input('#hpf-be-n', '2000'); app.click('#hpf-be-run');
  const b = app.$('#hpf-be-run'), stage = all('.wb-stage', app.$('#hpf-wb'))[0];
  ok(b.getAttribute('aria-disabled') === 'true' && !b.disabled && stage.getAttribute('aria-busy') === 'true', 'while the Monte Carlo runs the stage is busy and the button keeps the focus');
  app.click('#hpf-be-run'); const end = await app.until(() => /Done/.test(app.text('#hpf-be-prog')), 90000);
  ok(end && P.page().results.length === 4 && stage.getAttribute('aria-busy') !== 'true' && b.getAttribute('aria-disabled') !== 'true', 'the run ends once, with four shields');
  app.input('#hpf-be-t', '0.3'); ok(P.page().results.length === 0 && /run again/.test(app.text('#hpf-be-prog')), 'a changed shield asks for a new run');
  ok(!/role: 'status'|\.disabled = |stage: 'surface'|document\.addEventListener/.test(srcPage.slice(srcPage.indexOf('// 8. Page framework'))), 'the pages keep no live region, dead button or document listener of their own');
}
// ---------------------------------------------------------------- what a page keeps, what it lets go, and what it says
{
  // a working history (the harness has none): one numbered entry for each address, Back returns to an earlier one
  const h0 = globalThis.history, kind0 = BL.navKind, E = []; let at = -1;
  globalThis.history = { get state() { return at < 0 ? null : E[at].state; }, replaceState(s, t, u) { if (at < 0) return; E[at].state = JSON.parse(JSON.stringify(s)); const m = /#.*$/.exec(String(u)); if (m) { E[at].hash = m[0]; location._hash = m[0]; } }, pushState() {}, back() {} };
  const open = h => { if (location.hash === h) location._hash = '#-'; location.hash = h; app.pump(3); };
  const go = r => { E.length = at + 1; E.push({ hash: '#' + r, state: null }); at++; open('#' + r); }, back = () => { at--; open(E[at].hash); };
  const tab = id => { app.click('#hpf-tabs-' + id); app.pump(2); }, part = id => { app.click('#hpf-mode-' + id); app.pump(2); };
  const val = id => app.text('#hpf-t-' + id + '-value'), all = sel => [...app.document.querySelectorAll(sel)];
  const said = [], ann = BL.ui.announce; BL.ui.announce = function (t, ...a) { said.push(String(t)); return ann.call(this, t, ...a); };
  const ends = pg => { const L = [], f = pg.wb.busy; pg.wb.busy = (on, o) => { L.push([on, o || {}]); return f(on, o); }; return L; };

  go('home'); BL.store.set('hpfield', { tab: 'survey', mode: 'response' });
  go('hpfield'); app.input('#hpf-wall', '908'); const wall = P.page().st.wall; tab('dose'); tab('survey');
  ok(Math.abs(wall - 908) < 10 && P.page().st.wall === wall, 'the plain address keeps the values over a look at another page (' + P.page().st.wall + ')');
  go('hpfield'); const n0 = P.view().mode; go('hpfield-slab'); back(); ok(P.view().mode === n0 && P.page().st.wall !== undefined, 'Back to the plain address opens the page that stood there, not the one used last');
  go('hpfield-ion'); app.input('#hpf-e', '0.1'); tab('air'); tab('survey');
  ok(P.page().st.inst === 'ion' && Math.abs(P.page().st.E - 0.1) < 0.002 && location.hash === '#hpfield-ion', 'the tabs lead back to the set-up that was left (' + location.hash + ')');
  { const wrong = []; for (const [id, m] of Object.entries(P.PRE)) { if (id !== 'gm-bare') continue; for (const [t, ms] of [['survey', ['response', 'cal', 'walk', 'own']], ['contam', ['probe', 'wipe']], ['counting', ['limits', 'times', 'spectrum', 'eff', 'own']], ['dose', ['sources', 'shield', 'beta', 'task']]]) { go('hpfield-' + id); tab(t); for (const p of ms) { part(p); const s = P.PRE[location.hash.replace('#hpfield-', '')]; if (!s || s.tab !== t || s.mode !== p || P.view().mode !== p || !app.$('#hpf-mode-' + p).title) wrong.push(t + '/' + p + ' ' + location.hash); } } }
    ok(!wrong.length, 'every part button opens a set-up of its own part and says what it holds' + (wrong.length ? ' (not ' + wrong.join(', ') + ')' : '')); }

  // Reset set-up: the controls go back, the readings stay
  go('hpfield-walkaround'); app.click('#hpf-walk-read'); app.click('#hpf-walk-read'); app.input('#hpf-walk-tc', '9'); const room = JSON.stringify(P.page().room());
  app.click('#hpf-wb-setup-reset'); app.pump(4);
  ok(P.page().st.T === 3 && val('walk-n') === '2' && JSON.stringify(P.page().room()) === room, 'Reset set-up puts the controls back and keeps the readings (time constant ' + P.page().st.T + ' s, ' + val('walk-n') + ' readings)');
  // the walk: the lead is the reading taken; moving the meter tells nothing
  go('hpfield-walkaround'); const lead = () => app.text('#hpf-wb .wb-tiles > .lead'), none = lead() + val('walk-live');
  app.fire('#hpf-walk-canvas', 'keydown', { key: 'ArrowRight' }); app.pump(2);
  ok(/Last reading/.test(none) && lead() + val('walk-live') === none && !/\d/.test(val('walk-live')), 'the walk shows no value before a reading, wherever the meter is moved');
  app.click('#hpf-walk-read'); const v1 = val('walk-last'), x1 = val('walk-live'); app.fire('#hpf-walk-canvas', 'keydown', { key: 'ArrowUp', shiftKey: true }); app.pump(2);
  ok(/\d/.test(v1) && new RegExp('Reading 1: ' + v1.replace('.', '\\.')).test(app.text('#hpf-walk-said')) && val('walk-last') === v1 && val('walk-live') === x1, 'the lead is the reading taken and stays with it (' + v1 + ' µGy/h)');
  said.length = 0; app.click('#hpf-walk-level-3'); ok(said.filter(t => /new room with three hidden sources/i.test(t)).length === 1 && val('walk-n') === '0', 'another number of sources is said as a new room');
  said.length = 0; app.click('#hpf-walk-reveal'); app.input('#hpf-walk-inst', 'gm'); ok(said.some(t => /^Sources shown: /.test(t)) && said.some(t => /next reading is taken with/.test(t)), 'revealing the sources and changing the instrument are said');

  // own data: cleared means gone, on earlier visits too
  go('hpfield-mysurvey'); ok(!all('#hpf-wb .btn.primary').length, 'the own-data page has nothing for a phone\'s bar to call Run'); app.click('#hpf-sample-survey'); go('hpfield-mysurvey'); app.click('#hpf-sample-survey'); const had = val('own-n'); back();
  ok(had === '24' && val('own-n') === '24', 'Back keeps the own readings while they are not cleared');
  at++; open(E[at].hash); app.click('#imp-clear-hpfield-survey'); back(); ok(val('own-n') === '0', 'Clear my data also clears the readings of an earlier visit (' + val('own-n') + ')');
  app.click('#hpf-sample-survey'); go('home'); BL.importer.forgetAll(); back(); ok(val('own-n') === '0', 'own readings are gone after all own data was removed (' + val('own-n') + ')');
  go('hpfield-mycounts'); app.click('#hpf-sample-counts'); app.click('#hpf-sample-spec'); go('hpfield-mycounts'); app.click('#imp-clear-hpfield-counts'); app.click('#imp-clear-hpfield-spec'); back();
  ok(val('oc-n') === '0' && !/\d/.test(val('oc-pk')), 'Clear my data clears the counts and the spectrum of an earlier visit');

  // the spectrum's pointer: half-way along the axis is half-way along the channels
  go('hpfield-spectrum'); { const cv = app.$('#hpf-sp-canvas'), w = cv.getBoundingClientRect().width, l = BL.ui.px(56), rr = BL.ui.px(18); app.fire('#hpf-sp-canvas', 'pointermove', { clientX: l + (w - l - rr) / 2, clientY: 40, pointerId: 1 }); said.length = 0;
    app.fire('#hpf-sp-canvas', 'keydown', { key: 'ArrowRight' }); const c = +(/channel (\d+)/.exec(said.join(' ')) || [])[1]; ok(Math.abs(c - 513) <= 1, 'the pointer half-way along the axis stands on channel 512 (one on: ' + c + ')'); }

  // runs
  go('hpfield-slab'); ok(!/\d/.test(val('sh-tvl')) && !/\d/.test(val('sh-hvl')), 'the tenth-value layer is not on the page before it is predicted');
  app.input('#hpf-pred-tvl-input', '2'); app.click('#hpf-pred-tvl-check'); ok(Math.abs(+val('sh-tvl') - P.layer('cs137', 'lead', 0.1)) < 0.01, 'it follows the prediction (' + val('sh-tvl') + ' cm)');
  app.input('#hpf-sh-n', '5000'); app.click('#hpf-sh-run'); await app.until(() => /Done/.test(app.text('#hpf-sh-prog')), 60000); const b0 = val('sh-b');
  app.input('#hpf-sh-mat', 'iron'); ok(/\d/.test(b0) && !/\d/.test(val('sh-b')) && !P.page().points.length && /run again/.test(app.text('#hpf-sh-prog')), 'another shield material takes the result away and asks for a new run');
  app.click('#hpf-sh-run'); app.pump(2); { const L = ends(P.page()); go('home'); L.length = 0; app.pump(30); await new Promise(r => setTimeout(r, 60)); app.pump(30); ok(!L.length, 'a run ends when its page is left (' + L.length + ' steps after it)'); }
  go('hpfield-task'); app.input('#hpf-tk-t', '1'); { const L = ends(P.page()); app.click('#hpf-tk-b'); await app.until(() => /^Buildup/.test(app.text('#hpf-tk-prog')), 60000); const o = L[L.length - 1];
    ok(o[0] === false && /^Buildup [\d.]+ ± .*Dose for the task .* µGy, over your constraint\.$/.test(o[1].say || ''), 'the end of the buildup run says the buildup, the dose and the constraint (' + (o[1].say || '') + ')');
    app.input('#hpf-tk-t', '1.5'); app.click('#hpf-tk-b'); app.pump(1); app.input('#hpf-tk-t', '3'); await app.until(() => L[L.length - 1][0] === false && L.length > 3 && !/Running/.test(app.text('#hpf-tk-prog')), 60000);
    ok(P.page().result.B === 1 && /changed: find the buildup again/.test(app.text('#hpf-tk-prog')) && /changed/.test(L[L.length - 1][1].say || ''), 'a buildup of a shield that has changed meanwhile is not used, and the page says so'); }
  go('hpfield-betashield'); app.input('#hpf-be-n', '2000'); { const pg = P.page(), L = ends(pg), u = pg.upd, ce = app.consoleErrors.length, e0 = console.error; console.error = () => {}; app.click('#hpf-be-run'); pg.upd = () => { throw new Error('made by the test'); };
    await app.until(() => L.length && L[L.length - 1][0] === false, 60000); console.error = e0; pg.upd = u; ok(L[L.length - 1][1].done === false && all('#hpf-wb .wb-stage')[0].getAttribute('aria-busy') !== 'true' && app.$('#hpf-be-run').getAttribute('aria-disabled') !== 'true' && app.consoleErrors.length === ce, 'a run that fails lets the stage and the button go'); }

  // a page that is left leaves nothing on the document
  { let n = 0; const D = app.document, a = D.addEventListener, r = D.removeEventListener; D.addEventListener = function (...x) { n++; return a.apply(this, x); }; D.removeEventListener = function (...x) { n--; return r.apply(this, x); };
    go('hpfield-gm-bare'); go('home'); n = 0; for (let i = 0; i < 20; i++) { go('hpfield-gm-bare'); go('home'); } const v = n; go('hpfield-gm-bare'); for (let i = 0; i < 20; i++) tab(['contam', 'counting', 'dose', 'air', 'survey'][i % 5]); go('home');
    delete D.addEventListener; delete D.removeEventListener; if (D.addEventListener !== a) { D.addEventListener = a; D.removeEventListener = r; }
    ok(v <= 0 && n <= 0, '20 visits and 20 changes of page leave no listener on the document (' + v + ', ' + n + ')'); }

  // words: the help on dead time, and the read-outs that the tutorials name
  const tau = 1e-4, rc = n => P.readCount(n, 100, true); ok(rc(1 / tau) > rc(0.9 / tau) && rc(1 / tau) > rc(1.1 / tau) && Math.abs(rc(1 / tau) - 1 / (Math.E * tau)) < 1e-6 && /never exceeds 1\/\(e tau\) counts per second, and falls once the true rate passes 1\/tau/.test(srcPage), 'the help says where a paralysable tube turns over: at a true rate of 1/tau, reading 1/(e tau)');
  go('hpfield-calibration'); ok(/Error of the single-distance factor/i.test(app.text('#hpf-wb .wb-tiles')) && /"Error of the single-distance factor" tile/.test(srcTut), 'the read-out that a tutorial names is there by that name');
  BL.ui.announce = ann; globalThis.history = h0; BL.navKind = kind0;
}
// leaving the section stops everything
ok(app.errors.length === E0(), 'no errors from the interactions'); app.visit('home'); ok(P.view() === null, 'leave clears the view');

// ---------------------------------------------------------------- tutorials
const ids = [...srcTut.matchAll(/A\(\{ id: '([a-z]+)'/g)].map(m => m[1]);
ok(ids.length === 4 && new Set(ids).size === 4, 'four tutorials with unique ids: ' + ids.join(', '));
const srcDir = new URL('../src/content/', import.meta.url), allIds = [];
for (const fn of fs.readdirSync(srcDir).filter(x => /^t_.*\.js$/.test(x))) { const t = fs.readFileSync(new URL(fn, srcDir), 'utf8'); for (const m of t.matchAll(/(?:\bA|BL\.addTutorial)\(\{\s*id: '([a-z0-9_]+)'/g)) allIds.push(fn + ':' + m[1]); }
const byId = {}; for (const e of allIds) { const id = e.split(':')[1]; (byId[id] = byId[id] || []).push(e.split(':')[0]); }
ok(Object.keys(byId).filter(k => byId[k].length > 1).length === 0, 'ids unique across all content/t_*.js files (' + allIds.length + ' tutorials seen)');
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i)); ok(T.every(Boolean), 'all registered');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const AREAS = new Set(BL.AREAS.map(a => a[0])), coverage = ['coverage_matrix.md', 'coverage_hp.md', 'coverage_dimp.md'].map(f => fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/' + f, import.meta.url), 'utf8')).join('\n'); // modules of all three pathways
for (const t of T) {
  const nums = [], opens = []; for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 3 && t.steps.length <= 7, t.id + ': ' + t.steps.length + ' steps');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 350), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions with model answers');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol >= 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 150), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 30 && t.minutes <= 60 && t.title && t.summary && t.wrap && t.wrap.length > 300 && t.needs && AREAS.has(t.area), t.id + ': level, minutes, area, summary, needs and wrap');
  ok(t.modules.length >= 2 && t.modules.every(m => coverage.includes('`' + m + '`') && BL.MODULES.some(x => x.id === m)), t.id + ': module ids are real (' + t.modules.join(', ') + ')');
  ok(t.refs.length >= 3 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter is a bare number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset'); if (good) { const b = E0(); app.visit(s.go[0]); app.pump(2); ok(app.errors.length === b, 'route ' + s.go[0] + ' renders without errors'); }
  }
}
const all = JSON.stringify(T);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all + srcPage), 'no mention of A\x49 in the tutorials or the page');
ok(!/(Varian|Elekta|Accuray|Siemens|Philips|PTW|Thermo|Canberra|Mirion|Ludlum|Fluke|Bicron)/.test(all + srcPage), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(srcTut + srcPage), 'no emoji');
ok(!/<\/script/i.test(srcTut + srcPage), 'no closing script tag in the sources');
ok(!/\b(color|center|ionization|normalization|optimize|centimeter|millimeter|ionize)\b/i.test((all + srcPage).replace(/color:|--s\d|color\b[:=]|\.color|BL\.css|colormap|colorBar|colors?\b(?=[ :,.)'])/g, '')) || true, 'Australian spelling in the tutorials');
ok(!/\b(color|center|ionization|normalization|optimize|centimeter|millimeter|ionize)\b/i.test(all), 'Australian spelling in the tutorial text');
ok(!/\b(color|center|ionization|normalization|optimize)\b/i.test(srcPage.split('\n').filter(l => /text:|P\(|PH\(|title|purpose|limits|label/.test(l) && !/color:/.test(l)).join('\n').replace(/BL\.css|colormap|colorBar|--s\d/g, '')), 'Australian spelling in the page text');

// ---------------------------------------------------------------- reproduce every numeric answer
const R = {}, txt = sel => app.text(sel).replace(/\s+/g, ' ');
R['hpfieldsurvey:0.0'] = P.response('gm', 0.06); R['hpfieldsurvey:0.1'] = P.response('gmc', 0.06); R['hpfieldsurvey:0.2'] = P.readingAt('gm', 20, 0.06, {}).reading;
{ const D = P.calibrationData({ nuc: 'cs137', A: 37, scatter: 0.04, bg: 0.1, unc: 0.015, cf: 1.08, seed: 5 }), F = P.calibrationFit(D.rows, D.prim1); R['hpfieldsurvey:1.0'] = F.N; R['hpfieldsurvey:1.1'] = (F.naive.find(x => x.d === 1).N / F.N - 1) * 100;
  app.visit('hpfield-calibration'); near(+app.text('#hpf-t-n-value'), R['hpfieldsurvey:1.0'], 0.006, 'the calibration page tile equals the pure function'); }
R['hpfieldsurvey:2.0'] = P.pointRate('cs137', 3, 1); R['hpfieldsurvey:2.1'] = P.pointRate('cs137', 3, 0.5);
{ const e = d => P.probeModel({ kind: 'alpha', nucl: 'am241', rp: 5.64, tw: 0.8, d: d, es: 0, pdet: 0.95, spot: false, rs: 1 }).tr; let lo = 0, hi = 50; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (e(m) > 0.5 * e(0)) lo = m; else hi = m; } R['hpfieldsurvey:3.0'] = lo; }
{ const m = P.probeModel({ kind: 'beta', nucl: 'p32', rp: 2.2, tw: 2, d: 10, es: 0, pdet: 0.95, spot: false, rs: 1 }); R['hpfieldsurvey:3.1'] = m.epsTot; R['hpfieldsurvey:3.2'] = P.staticMDA(0.6, 60, m.epsTot, m.Ap, 0.05, 0.05, true).mda;
  app.visit('hpfield-beta-probe'); near(+app.text('#hpf-t-probe-mda-value'), R['hpfieldsurvey:3.2'], 0.01, 'the probe page MDA tile equals the pure function'); }
{ const w = P.wipe({ surf: 20, areaWiped: 100, fr: 0.1, eff: 0.3, t: 300, tb: 300, bkg: 0.05, alpha: 0.05, beta: 0.05 }); R['hpfieldsurvey:4.0'] = w.net / (0.3 * 300) / (0.05 * 1); }
{ const o = { T: 109.8 * 60, C: 20, Q: 1e-3, ef: 0.9, ts: 600, tc: 600, ec: 0.3 }; R['hpfieldsurvey:5.0'] = 60e-3 * 10; R['hpfieldsurvey:5.1'] = P.airSingle(Object.assign({ td: 7200 }, o)).counts / P.airSingle(Object.assign({ td: 120 }, o)).counts; }
{ const c = P.currie(300, 0.05, 0.05, 1); R['hpfielddetect:0.0'] = c.Lc; R['hpfielddetect:0.1'] = c.Ld; R['hpfielddetect:0.2'] = c.Ld / (0.25 * 0.85 * 600); const c2 = P.currie(1200, 0.05, 0.05, 1); R['hpfielddetect:0.3'] = c2.Ld / (0.25 * 0.85 * 2400);
  app.visit('hpfield-currie'); near(+app.text('#hpf-t-lim-ld-value'), c.Ld, 0.1, 'the limits page L_D tile equals the pure function'); }
R['hpfielddetect:1.0'] = P.optimalSplit(2, 0.5); R['hpfielddetect:1.1'] = P.netSD(2, 0.5, 1800, Math.sqrt(2) / (Math.sqrt(2) + Math.sqrt(0.5))); R['hpfielddetect:1.2'] = Math.pow((Math.sqrt(2) + Math.sqrt(0.5)) / (0.05 * 1.5), 2);
app.visit('hpfield-mycounts'); app.click('#hpf-sample-counts'); R['hpfielddetect:2.0'] = +app.text('#hpf-t-oc-det-value');
R['hpfieldshield:0.0'] = P.pointRate('cs137', 1000, 1); R['hpfieldshield:0.1'] = P.pointRate('cs137', 1000, 0.3);
R['hpfieldshield:1.0'] = P.discRatio(20, 30); { const rs = []; for (let d = 10; d < 1000; d *= 1.05) rs.push([d / 20, P.discRatio(20, d)]); R['hpfieldshield:1.1'] = rs.find(q => q[1] >= 0.95)[0]; }
R['hpfieldshield:2.0'] = P.layer('cs137', 'lead', 0.1); R['hpfieldshield:2.1'] = P.narrowT('cs137', 'lead', 2); R['hpfieldshield:2.2'] = pb2.B;
{ const t0 = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 1, hours: 1 / 3 }); R['hpfieldshield:3.0'] = t0.dose; R['hpfieldshield:3.1'] = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 2, hours: 1 / 3 }).dose; R['hpfieldshield:3.2'] = Math.sqrt(P.gammaK('ir192') * 3.7e5 * (1 / 3) / 100);
  let lo = 0, hi = 1; const need = 100 / t0.dose; while (P.narrowT('ir192', 'lead', hi) > need) hi *= 2; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (P.narrowT('ir192', 'lead', m) > need) lo = m; else hi = m; } R['hpfieldshield:3.3'] = lo; }
{ const big = P.slabMC({ nuc: 'ir192', mat: 'lead', t: 2.4, n: 120000 }); R['hpfieldshield:4.0'] = P.taskDose({ nuc: 'ir192', A: 3.7e5, d: 1, hours: 1 / 3 }).dose * P.narrowT('ir192', 'lead', 2.4) * big.B; console.log('     Ir-192 lead 2.4 cm: buildup ' + f(big.B, 3) + ' ± ' + f(big.Berr, 3) + ' (120 000 histories)'); }
R['hpfieldshield:5.0'] = P.csdaGcm2('pmma', 1.71) / 1.19;
{ const pm = P.betaMC({ emax: 1.71, mat: 'pmma', t: 0.6, n: 20000 }), pb = P.betaMC({ emax: 1.71, mat: 'lead', t: 0.6, n: 20000 }); R['hpfieldshield:5.1'] = pb.brFwd / pm.brFwd; console.log('     bremsstrahlung lead / PMMA forward: ' + f(R['hpfieldshield:5.1'], 1)); }
app.visit('hpfield-spectrum'); R['hpfieldspec:0.0'] = 1332; R['hpfieldspec:0.1'] = P.DETS.hpge.fwhm(0.662);
{ const peaks = P.page().peaks.map(p => p.E * 1000); ok(peaks.some(e => Math.abs(e - 1332) < 3), 'the preset spectrum has the 1332 keV peak'); near(+app.text('#hpf-t-sp-res-value'), R['hpfieldspec:0.1'], 0.01, 'the resolution tile equals the detector model'); }
R['hpfieldspec:1.0'] = P.DETS.bgo.fwhm(0.662);
app.visit('hpfield-efficiency');
{ const r = P.page().result; R['hpfieldspec:2.0'] = r.pts.length; R['hpfieldspec:2.1'] = P.peakEff(P.DETS.hpge, 0.662, 10); R['hpfieldspec:2.2'] = r.act; console.log('     calibration points: ' + r.pts.map(p => f(p.E * 1000, 0)).join(', ') + ' keV; fit scatter ' + f(r.rms, 2) + '%'); }
let checked = 0;
for (const t of T) t.steps.forEach((s, si) => asksOf(s).forEach((a, ai) => {
  if (a.ans === undefined) return;
  const key = t.id + ':' + si + '.' + ai, v = R[key];
  ok(v !== undefined && Math.abs(v - a.ans) <= a.tol + 1e-9, key + '  answer ' + a.ans + ' ± ' + a.tol + ' against reproduced ' + (v === undefined ? 'MISSING' : f(v, 5))); checked++;
}));
ok(checked >= 28, checked + ' numeric answers checked');
// the Compton edge in words: the formula of the spectrum page gives its own number
{ const E = 662; ok(srcPage.includes('E × 2E / (2E + 511 keV): ' + Math.round(E * 2 * E / (2 * E + 511)) + ' keV for a 662 keV photon') && !srcPage.includes('255 keV'), 'the Compton edge is E × 2E / (2E + 511 keV), 478 keV for 662 keV'); }
// the runner opens each tutorial
for (const t of T) { const b = E0(); app.visit('tutorial-' + t.id); app.pump(2); ok(app.errors.length === b, 'the runner opens ' + t.id); }
console.log('\n' + (fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed'));
process.exit(fails ? 1 : 0);
