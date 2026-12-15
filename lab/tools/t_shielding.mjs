// Tests for the shielding design page: node tools/t_shielding.mjs   (about 20 s, one Monte Carlo run of 300 000 histories)
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/shielding.js'], quiet: true });
const mine = app.errors.filter(e => /shielding/.test(e.file));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, S = BL.shielding;
let bad = 0;
const near = (name, got, want, rel, abs) => {
  const tol = abs !== undefined ? abs : Math.abs(want) * rel, ok = Math.abs(got - want) <= tol;
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + got + ' (expected ' + want + ')');
};
const is = (name, cond) => { if (!cond) bad++; console.log((cond ? 'ok   ' : 'FAIL ') + name); };

// --- the brief's hand-worked primary barrier: W = 500 Gy/wk, d = 6 m, U = 0.25, T = 1, P = 0.02 mSv/wk
const B1 = S.primaryB(0.02, 6, 500, 0.25, 1);
near('primary B (500 Gy/wk, 6 m, U 0.25, T 1, P 0.02 mSv)', B1, 5.76e-6, 1e-9);
near('number of tenth-value layers', S.ntvl(B1), 5.2396, 0, 1e-3);
near('thickness = TVL1 + (n-1) TVLe with 37 and 33 cm', S.thickness(S.ntvl(B1), 37, 33), 37 + (S.ntvl(B1) - 1) * 33, 1e-12);
near('...which is about 176.9 cm', S.thickness(S.ntvl(B1), 37, 33), 176.9, 0, 0.1);
near('thickness for n < 1 is proportional', S.thickness(0.5, 37, 33), 18.5, 1e-12);
near('transmission inverts thickness', S.transmission(S.thickness(3.7, 37, 33), 37, 33), Math.pow(10, -3.7), 1e-9);

// --- numbers worked in Elashmawy 2025 (10 MV, public waiting area): unshielded 2.04 Sv/wk, B = 9.83e-6, 5.0 TVLs, 1.95 m
const Bp = S.primaryB(0.02, 6.65, 360, 0.25, 1);
near('Elashmawy primary B', Bp, 9.83e-6, 0.005);
near('Elashmawy primary TVLs', S.ntvl(Bp), 5.0, 0, 0.01);
near('Elashmawy primary thickness 5.0 x 38.9 cm', S.thickness(S.ntvl(Bp), 38.9, 38.9), 194.5, 0, 1);
// leakage: 855 x 0.001 / 5.12^2 = 32.6 mSv/wk, B = 6.13e-4, 3.21 TVLs, 0.98 m with a 30.5 cm layer
const BLk = S.leakageB(0.02, 5.12, 855, 1, 1e-3);
near('Elashmawy leakage B', BLk, 6.13e-4, 0.005);
near('Elashmawy leakage thickness (10 MV, 30.5 cm)', S.thickness(S.ntvl(BLk), 30.5, 30.5), 97.9, 0, 0.5);
// scatter: 360 x 1 x 0.25 x 3.18e-3 x 1600/400 / 5.12^2 = 43.7 mSv/wk, B = 4.57e-4, 3.34 TVLs
const BS = S.scatterB(0.02, 1, 5.12, 3.18e-3, 1600, 400, 360, 0.25, 1);
near('Elashmawy scatter B', BS, 4.57e-4, 0.005);
near('Elashmawy scatter TVLs', S.ntvl(BS), 3.34, 0, 0.01);
near('Elashmawy scatter thickness (27.5 cm)', S.thickness(S.ntvl(BS), 27.5, 27.5), 92, 0, 0.5);

// --- the two-source rule
let c = S.combine(97.9, 92.0, 27.5);
near('two-source rule: within one TVL adds one HVL', c.t, 97.9 + 27.5 * Math.log10(2), 1e-9);
c = S.combine(120, 60, 30);
near('two-source rule: more than a TVL apart, the thicker alone', c.t, 120, 1e-12);
c = S.combine(100, 70, 30);
near('two-source rule: exactly one TVL apart still adds', c.t, 100 + 30 * Math.log10(2), 1e-9);
c = S.combine(80, 0, 30);
near('two-source rule: one source alone', c.t, 80, 1e-12);

// --- workload (IAEA handbook eq. 16.10: 50 patients, 3.3 Gy, 5 days, 52 weeks = 42 900 Gy/year)
near('handbook clinical workload per week', S.workload(50, 3.3, 5), 825, 1e-12);
near('handbook clinical workload per year', S.workload(50, 3.3, 5) * 52, 42900, 1e-12);
near('leakage workload with modulation', S.leakageWorkload(1000, 0.5, 5), 3000, 1e-12);
// --- HDR (handbook sect. 16.19): 370 GBq, 111 mGy m2/(GBq h), 10 patients, 5 days, 10 min: 3.4e5 mGy m2/wk
const H = S.hdr({ activity: 370, gamma: 111, pts: 10, days: 5, minutes: 10, d: 4, P: 0.02, T: 1, tvl: NaN });
near('HDR workload', H.W, 3.42e5, 0.005);
near('HDR transmission P d^2 / W', H.B, 0.02 * 16 / H.W, 1e-12);
// --- laminate: 60 cm of concrete (38.9 cm layer) replaced by iron (10.5 cm layer) gives 16.2 cm
const need = 60 / 38.9;
near('laminate: iron for 60 cm of concrete', S.laminate(S.laminateN([{ t1: 38.9, te: 38.9, t: 100 }]) + need, { t1: 38.9, te: 38.9, t: 100 }, { te: 10.5 }).t, 16.2, 0, 0.1);
near('laminateN, concrete then steel', S.laminateN([{ t1: 37, te: 33, t: 70 }, { t1: 9.9, te: 9.7, t: 19.4 }]), 1 + 33 / 33 + 2, 1e-12);
// --- generic worksheet
near('generic B = P d^2 / (K U T)', S.generic({ P: 0.02, d: 3, K1: 100, U: 1, T: 1, tvl: NaN }).B, 0.02 * 9 / 100, 1e-12);
// --- geometry: a 40 cm field at 1 m, outer face 6 m from the isocentre, 0.3 m margins: 0.4 x 7 + 0.6
near('barrier width by similar triangles', S.barrierWidth(40, 1, 6, 0.3, false), 0.4 * 7 + 0.6, 1e-12);
near('scatter angle 90 degrees', S.scatterAngle(1, 0, 0, 1), 90, 0, 1e-9);

// --- the iterative design is self-consistent: at the returned thickness the dose equals the limit
const dp = S.designPrimary({ P: 0.02, W: 500, U: 0.25, T: 1, dIso: 5, x: 0.3, sad: 1, t1: 37, te: 33 });
near('designPrimary: dose at the required thickness equals P', S.primaryDose({ P: 0.02, W: 500, U: 0.25, T: 1, dIso: 5, x: 0.3, sad: 1, t1: 37, te: 33 }, dp.t), 0.02, 1e-6);
const so = { P: 0.02, W: 800, WL: 1500, T: 1, dIso: 4, x: 0.3, sad: 1, a: 2.77e-3, F: 1600, F0: 400, Us: 1, k1: 27.9, ke: 27.9, s1: 26.1, se: 26.1, leak: 1e-3 };
const ds = S.designSecondary(so);
const doseAt = S.secondaryDose(so, ds.t);
is('designSecondary: the two components are each at most P and the total is within the two-source margin', doseAt.leak <= 0.02 + 1e-9 && doseAt.scat <= 0.02 + 1e-9 && doseAt.total <= 0.02 * 1.0001);
// --- maze components with hand-made numbers: W = 1000, U .25, alpha 1e-3, A 4 m2, d_h 4, d_r 6
const mz = S.maze({ W: 1000, WL: 1500, sad: 1, leak: 1e-3, c1: { U: 0.25, dh: 4, alpha: 1e-3, A: 4, dr: 6 }, c2: { a: 3e-3, F: 1600, F0: 400, dp: 3, alpha: 1e-3, A: 4, dr: 6 }, c3: { dL: 4, alpha: 1e-3, A: 4, dr: 6 }, c4: { dL: 6, t: 1.1, t1: 27.9, te: 27.9 } });
near('maze wall-scatter component', mz.parts[0].mSv, 1e3 * 1000 * 0.25 * 1e-3 * 4 / (16 * 36), 1e-9);
near('maze through-wall component', mz.parts[3].mSv, 1e3 * 1500 * 1e-3 * Math.pow(10, -110 / 27.9) / 36, 1e-9);
near('neutron dose along the maze', S.neutron({ W: 1000, H0: 2, L: 10, tvd: 5, g: 0.5 }).Hdoor, 2000 * 0.01, 1e-9);

// --- the page: every preset opens, the tabs build, typing changes the result
const ids = (BL.PRESETS.shielding || []).map(p => p.id);
for (const want of ['primary', 'secondary', 'maze', 'neutron', 'hdr', 'survey', 'example']) is('preset ' + want + ' registered', ids.includes(want));
for (const id of ids) { app.visit('shielding-' + id); app.pump(2); is('page opens: #shielding-' + id, app.document.getElementById('view').childNodes.length > 0); }
app.visit('shielding-example'); app.pump(2);
is('plan drawing present', !!app.document.querySelector('svg'));
const rep0 = BL.shielding.report();
is('report names the primary barrier and the references', /BARRIER: West wall \(primary\)/.test(rep0) && /podgorsak|Podgorsak/.test(rep0) && /LIMITS:/.test(rep0));
app.input('#shield-pts', '60'); app.pump(2);
const rep1 = BL.shielding.report();
is('changing patients per day changes the report', rep0 !== rep1 && /60 x 3 Gy x 5/.test(rep1));
for (const t of ['plan', 'primary', 'secondary', 'maze', 'checks', 'survey', 'compare', 'rooms', 'report']) { app.click('#shield-tab-' + t); app.pump(2); is('tab builds: ' + t, app.document.getElementById('view').childNodes.length > 0); }
// survey: the reading peaks at the hidden gap
const m = S.surveyModel(7, 10, 2);
is('survey reading at the gap is far above background', S.surveyReading(m, m.at, 7) > 8 * S.surveyReading(m, (m.at + 5) % 10, 7));
app.visit('shielding-hdr'); app.pump(2);
is('HDR worksheet shows the workload', /3\.42e\+5|3\.4e\+5/.test(app.document.getElementById('view').textContent.replace(/\s/g, '')) || /342/.test(app.document.getElementById('view').textContent));

// --- Monte Carlo against the program's own reference: steel, 10 cm, 6 MV, 9.851 % +- 0.028 % (eight seeds of 300 000
// histories, validation/runs/2026-12-14/after_coh/steel_mc_ref.txt, node tools/steel_mc_ref.mjs). Before the
// coherent-scattering change of 14 December 2026 the reference was 9.671 % +- 0.31 % (relative); with coherent booked as
// absorption the same eight seeds give 9.707 % +- 0.013 %, so the +1.5 % shift is coherent photons that now go on
// through the steel. The gate (3 combined standard uncertainties) is unchanged.
const t0 = Date.now();
const r = S.mcTransmission('steel', 'mv6', 10, 300000, 5);
const ref = 0.09851, tol = 3 * Math.hypot(r.rel, 0.0028) * ref;
near('Monte Carlo 6 MV steel 10 cm (' + (100 * r.share).toFixed(3) + ' % +- ' + (100 * r.rel).toFixed(2) + ' %, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)', r.share, ref, 0, tol);
const tv = S.transmission(10, 9.9, 9.7);
near('tenth-value layer estimate for the same slab (9.9 cm first layer)', tv, 0.1 * Math.pow(10, -(10 - 9.9) / 9.7), 1e-9);

console.log(bad ? 'FAILED: ' + bad + ' check(s)' : 'all checks passed');
process.exit(bad ? 1 : 0);
