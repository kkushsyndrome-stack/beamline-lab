/* Beamline Lab shielding design: the way a physicist designs a linac bunker, with a plan drawing, and shorter worksheets
 * for the other rooms. The page is BL.views.shielding; the pure functions are in BL.shielding and are tested in
 * tools/t_shielding.mjs against hand-worked numbers.
 *
 * Units: distances in metres, thicknesses in metres (tenth-value layers in cm, as they are tabulated), workload W in Gy/week
 * at 1 m from the target, design limit P in mSv/week, and Sv per Gy taken as 1 for megavoltage photons (the conservative
 * assumption stated by the IAEA handbook, sect. 16.17.1).
 *
 * BL.shielding.workload(patients, doseGy, days)                    Gy/week at the isocentre
 * BL.shielding.leakageWorkload(W, fraction, factor)                W (1 - f + f c): the share f delivered with modulation factor c
 * BL.shielding.primaryB(P, d, W, U, T)                             B = P d^2 / (W U T)
 * BL.shielding.leakageB(P, d, WL, T, leak)                         B = P d^2 / (leak WL T)
 * BL.shielding.scatterB(P, dSca, dSec, a, F, F0, W, U, T)          B = P dSca^2 dSec^2 F0 / (a F W U T)
 * BL.shielding.ntvl(B), thickness(n, tvl1, tvle), transmission(t, tvl1, tvle), combine(tA, tB, tvl)
 * BL.shielding.designPrimary(o), designSecondary(o), laminate(...), idr(...), maze(o), hdr(o), generic(o)
 * BL.shielding.report(state)                                      the design report as text
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const LOG2 = Math.log10(2);
  const sig = (x, n) => (isFinite(x) ? (x === 0 ? '0' : fmt.sig(x, n || 3)) : '–');
  const fix = (x, d) => (isFinite(x) ? fmt.fix(x, d) : '–');
  const exp3 = x => (isFinite(x) ? (x === 0 ? '0' : Number(x).toExponential(2).replace('e-', 'e-').replace('e+', 'e+')) : '–');
  const num = v => { const x = parseFloat(v); return isFinite(x) ? x : NaN; };
  const pairText = t => (t.t1 === t.te ? sig(t.t1) + ' cm' : 'first ' + sig(t.t1) + ' cm, equilibrium ' + sig(t.te) + ' cm');
  const TILE = (label, value, unit, id) => BL.ui.tile({ id: id || undefined, label: label, value: value, unit: unit || '' });

  // ---------- references added here (the others are in src/content/00_refs.js) ----------
  BL.addRefs({
    mcdermott2022: { kind: 'paper', free: true, cite: 'McDermott P N et al. (2022). Uncertainties in linac primary barrier transmission values. Journal of Applied Clinical Medical Physics 23(4), e13574.', checked: true },
    elashmawy2025: { kind: 'paper', free: true, cite: 'Elashmawy M M (2025). Shielding design calculations for a radiotherapy vault of a 6 and 10-megavoltage medical linear accelerator operating with or without a flattening filter. Advances in Radiotherapy and Nuclear Medicine 3(2), 39–51. doi:10.36922/ARNM025070007.', checked: true },
    vu2007: { kind: 'report', free: true, cite: 'Vu H T (2007). Overview, basis and revision of NCRP Report 151. AAPM Midwest Chapter fall meeting, 3 November 2007 (slides).', checked: true },
    biggs2014: { kind: 'report', free: true, cite: 'Biggs P J (2014). Basic principles of radiation therapy shielding design (slides). AAPM Physics Review, 19 July 2014.', checked: true },
    ipem75: { kind: 'report', cite: 'Institute of Physics and Engineering in Medicine (2000). The design of radiotherapy treatment room facilities. IPEM Report 75. (Seen here only as quoted by Elashmawy 2025.)', checked: false },
  });
  const SRC = {
    pod: 'Podgorsak (ed.) 2005, IAEA handbook, sect. 16.17 to 16.19',
    mcd: 'McDermott et al. 2022, Table 1 (NCRP 151 / IPEM 75 column), as read in the notes folder (reference_checks.md, D)',
    vu: 'Vu 2007, slide 18 (single tenth-value layers, 2350 kg/m³ concrete), as read in the notes folder (reference_checks.md, D)',
    ela: 'Elashmawy 2025, quoting IAEA SRS-47 (the report itself was not opened for this page)',
    leakN: 'NCRP 151 (leakage at 90 degrees), as reproduced in Biggs 2014, AAPM Physics Review slides, "Tenth value layers" ("Data from NCRP #151"; that slide gives no density: the concrete density, 2350 kg/m³, is on Vu 2007, slide 18); NCRP 151 itself was not opened for this page',
    leakSingle: 'Elashmawy 2025, quoting IAEA SRS-47; the same single values (279 and 305 mm) are printed in Vu 2007, slide 18',
    mc: 'this program\'s Monte Carlo (tools/truth_tvl.out; broad beam, steel at 7.8 g/cm³ in the engine)',
  };

  // ---------- data: tenth-value layers in cm, and what was read ----------
  // Primary-beam tenth-value layers, [first, equilibrium], ordinary concrete.
  const CONC_NCRP = { '4': [35, 30], '6': [37, 33], '10': [41, 37], '15': [44, 41], '18': [45, 43] };
  const CONC_IAEA = { 'co60': [21.8, 21.8], '4': [29.0, 29.0], '6': [34.3, 34.3], '10': [38.9, 38.9], '15': [43.2, 43.2], '18': [44.5, 44.5], '20': [45.7, 45.7], '24': [47.0, 47.0] };
  // Leakage tenth-value layers in concrete at 90 degrees, [first, equilibrium] in cm: NCRP 151, as reproduced in Biggs 2014 (AAPM
  // Physics Review slides, slide "Tenth value layers", footnote "Data from NCRP #151"; page 9 of
  // https://www.aapm.org/meetings/2014AM/ReviewCourses/documents/T08BiggsslidesShielding_2014.pdf), read on the page image on
  // 7 Dec 2026. A second public document, a 2007 vault shielding report citing NCRP 151 Tables B.2 and B.7, prints the same 6 and
  // 18 MV pairs (34/29 and 36/34). NCRP 151 itself was not read. No pair was read for Co-60 or 24 MV: under the NCRP set those
  // energies keep the conservative fallback (the equilibrium primary value) and the page says the pair was not read.
  const CONC_LEAK_NCRP = { '4': [33, 28], '6': [34, 29], '10': [35, 31], '15': [36, 33], '18': [36, 34], '20': [36, 34] };
  // Single leakage values (the IAEA-type set) and patient-scatter values in concrete, as quoted from SRS-47 by Elashmawy 2025. The two
  // leakage values are also printed in Vu 2007, slide 18 (279 and 305 mm), read on the page image on 7 Dec 2026.
  const CONC_LEAK = { '6': 27.9, '10': 30.5 }, CONC_SCAT = { '6': 26.1, '10': 27.5 };
  // Scatter fractions at about 28 to 29 degrees for a 40 x 40 cm field, same source (used in the worked example only).
  const A_ELA = { '6': 2.77e-3, '10': 3.18e-3 };
  const ENERGIES = [['co60', 'Co-60'], ['4', '4 MV'], ['6', '6 MV'], ['10', '10 MV'], ['15', '15 MV'], ['18', '18 MV'], ['20', '20 MV'], ['24', '24 MV']];
  const MATS = [['concrete', 'Ordinary concrete (2.35 g/cm³)'], ['steel', 'Steel'], ['lead', 'Lead'], ['user', 'Other (enter the values)']];
  function tvlTable(mat, energy, set) {
    // returns { t1, te, src } in cm or null
    if (mat === 'concrete') {
      if (set === 'ncrp' && CONC_NCRP[energy]) return { t1: CONC_NCRP[energy][0], te: CONC_NCRP[energy][1], src: SRC.mcd };
      if (CONC_IAEA[energy]) return { t1: CONC_IAEA[energy][0], te: CONC_IAEA[energy][1], src: SRC.vu + (energy === '6' || energy === '10' ? '; the 6 and 10 MV values agree with ' + SRC.ela : '') };
      return null;
    }
    if (mat === 'steel') {
      if (energy === '6') return { t1: 9.9, te: 9.7, src: SRC.mc };
      if (energy === '18') return { t1: 11.4, te: 10.7, src: SRC.mc + ' (from the 10, 20 and 30 cm points)' };
      if (energy === '10') return { t1: 10.5, te: 10.5, src: SRC.ela + ' (given there for iron)' };
    }
    return null;
  }
  // The leakage pair follows the concrete data set: the NCRP 151 pair under 'ncrp', the single values under 'iaea'.
  const NO_NCRP_LEAK = '; the NCRP 151 leakage pair for this energy was not read';
  function leakTable(mat, energy, set) {
    if (mat !== 'concrete') return null;
    if (set === 'ncrp' && CONC_LEAK_NCRP[energy]) return { t1: CONC_LEAK_NCRP[energy][0], te: CONC_LEAK_NCRP[energy][1], src: SRC.leakN, ncrp: true };
    if (CONC_LEAK[energy]) return { t1: CONC_LEAK[energy], te: CONC_LEAK[energy], src: SRC.leakSingle + (set === 'ncrp' ? NO_NCRP_LEAK : '') };
    return null;
  }
  function scatTable(mat, energy) { return mat === 'concrete' && CONC_SCAT[energy] ? { t1: CONC_SCAT[energy], te: CONC_SCAT[energy], src: SRC.ela } : null; }

  // ---------- pure functions ----------
  const S = {};
  S.workload = (patients, doseGy, days) => patients * doseGy * days;
  S.leakageWorkload = (W, f, c) => W * (1 - f + f * c);
  S.primaryB = (P, d, W, U, T) => (P * 1e-3 * d * d) / (W * U * T);
  S.leakageB = (P, d, WL, T, leak) => (P * 1e-3 * d * d) / ((leak === undefined ? 1e-3 : leak) * WL * T);
  S.scatterB = (P, dSca, dSec, a, F, F0, W, U, T) => (P * 1e-3 * dSca * dSca * dSec * dSec) / (W * U * T * a * (F / F0));
  S.ntvl = B => -Math.log10(B);
  S.thickness = (n, t1, te) => (n <= 0 ? 0 : n <= 1 ? n * t1 : t1 + (n - 1) * te);            // same unit as the layers
  S.transmission = (t, t1, te) => Math.pow(10, -(t <= t1 ? t / t1 : 1 + (t - t1) / te));
  // The two-source rule: when the thicknesses for two components are within one tenth-value layer, add one half-value layer
  // (0.301 tenth-value layers) to the larger. IAEA handbook sect. 16.18.5: within 3 half-value layers, about one tenth-value layer.
  S.combine = (tA, tB, tvl) => {
    const hi = Math.max(tA, tB), lo = Math.min(tA, tB);
    if (!(lo > 0)) return { t: hi, added: 0, rule: 'one source' };
    if (hi - lo <= tvl) return { t: hi + tvl * LOG2, added: tvl * LOG2, rule: 'within one tenth-value layer: add one half-value layer' };
    return { t: hi, added: 0, rule: 'more than one tenth-value layer apart: the thicker alone' };
  };
  // Laminated barrier. layers = [{ t1, te, t }] in beam order (cm). The first layer uses its first TVL for its first tenth-value layer,
  // every later layer uses its equilibrium TVL. Returns the number of tenth-value layers delivered.
  S.laminateN = layers => {
    let n = 0;
    layers.forEach((L, i) => {
      if (!(L.t > 0)) return;
      if (i === 0) n += L.t <= L.t1 ? L.t / L.t1 : 1 + (L.t - L.t1) / L.te; else n += L.t / L.te;
    });
    return n;
  };
  // Thickness of a second material that completes a barrier already partly built from a first one: required n, first layer t1c.
  S.laminate = (nReq, first, second) => {
    const nFirst = S.laminateN([first]), left = nReq - nFirst;
    if (left <= 0) return { nFirst: nFirst, left: 0, t: 0 };
    return { nFirst: nFirst, left: left, t: left * second.te };
  };
  // Primary barrier thickness. The distance grows with the thickness, so it is iterated. o: P (mSv/wk), W (Gy/wk at 1 m), U, T, dIso (m, isocentre to the inner face),
  // x (m beyond the outer face), sad (m), t1, te (cm). Returns metres.
  S.designPrimary = function (o) {
    let t = 0, B = NaN, d = NaN, n = NaN;
    for (let k = 0; k < 40; k++) {
      d = o.dIso + t + o.x + o.sad;
      B = S.primaryB(o.P, d, o.W, o.U, o.T); n = B >= 1 ? 0 : S.ntvl(B);
      const t2 = S.thickness(n, o.t1, o.te) / 100;
      if (Math.abs(t2 - t) < 1e-6) { t = t2; break; } t = t2;
    }
    d = o.dIso + t + o.x + o.sad;
    return { t: t, d: d, B: B, n: n, unshielded: o.W * o.U * o.T / (d * d) };
  };
  // Secondary barrier: leakage and patient scatter, each designed to P, then the two-source rule. o adds WL, leak, a, F, F0, k1, ke (leakage TVL), s1, se (scatter TVL).
  S.designSecondary = function (o) {
    let t = 0, out = null;
    for (let k = 0; k < 40; k++) {
      const d = o.dIso + t + o.x, dSca = o.sad;
      const BL_ = S.leakageB(o.P, d, o.WL, o.T, o.leak), BS = S.scatterB(o.P, dSca, d, o.a, o.F, o.F0, o.W, o.Us === undefined ? 1 : o.Us, o.T);
      const nl = BL_ >= 1 ? 0 : S.ntvl(BL_), ns = BS >= 1 ? 0 : S.ntvl(BS);
      const tl = S.thickness(nl, o.k1, o.ke) / 100, ts = S.thickness(ns, o.s1, o.se) / 100;
      const c = S.combine(tl * 100, ts * 100, Math.min(o.ke, o.se));
      const t2 = c.t / 100;
      out = { d: d, BL: BL_, BS: BS, nl: nl, ns: ns, tl: tl, ts: ts, rule: c.rule, added: c.added / 100, t: t2 };
      if (Math.abs(t2 - t) < 1e-6) break; t = t2;
    }
    return out;
  };
  // Dose behind a built secondary or primary barrier (mSv/week) and the dose rates.
  S.primaryDose = (o, t) => 1e3 * o.W * o.U * o.T / Math.pow(o.dIso + t + o.x + o.sad, 2) * S.transmission(t * 100, o.t1, o.te);
  S.secondaryDose = (o, t) => {
    const d = o.dIso + t + o.x, lk = 1e3 * (o.leak === undefined ? 1e-3 : o.leak) * o.WL * o.T / (d * d) * S.transmission(t * 100, o.k1, o.ke);
    const sc = 1e3 * o.W * (o.Us === undefined ? 1 : o.Us) * o.T * o.a * (o.F / o.F0) / (o.sad * o.sad * d * d) * S.transmission(t * 100, o.s1, o.se);
    return { leak: lk, scat: sc, total: lk + sc };
  };
  // Instantaneous dose rate (microSv/h) behind a primary barrier for a dose rate R (Gy/min at 1 m) and transmission B at distance d.
  S.idrPrimary = (R, d, B) => R * 60 * 1e6 * B / (d * d);
  S.idrLeak = (R, d, B, leak) => R * 60 * 1e6 * (leak === undefined ? 1e-3 : leak) * B / (d * d);
  S.idrScatter = (R, dSca, dSec, a, F, F0, B) => R * 60 * 1e6 * a * (F / F0) * B / (dSca * dSca * dSec * dSec);
  S.tadr = (weekly_uSv, hours) => weekly_uSv / hours;

  // Maze and door: photon components, each by inverse-square geometry with the reflection coefficient the user enters
  // (coefficient per unit area at 1 m). o.c1..c4 are the four components; returns mSv/week at the door before the door.
  S.maze = function (o) {
    const out = [];
    const c1 = 1e3 * o.W * o.c1.U * o.c1.alpha * o.c1.A / (o.c1.dh * o.c1.dh * o.c1.dr * o.c1.dr);
    out.push({ id: 'wall', name: 'Primary beam scattered from the wall', mSv: c1, eq: 'W U α A / (d_h² d_r²)' });
    const c2 = 1e3 * o.W * o.c2.a * (o.c2.F / o.c2.F0) * o.c2.alpha * o.c2.A / (o.sad * o.sad * o.c2.dp * o.c2.dp * o.c2.dr * o.c2.dr);
    out.push({ id: 'patient', name: 'Patient scatter, one reflection from the inner maze wall', mSv: c2, eq: 'W a (F/F0) α A / (d_sca² d_p² d_r²)' });
    const c3 = 1e3 * o.WL * (o.leak === undefined ? 1e-3 : o.leak) * o.c3.alpha * o.c3.A / (o.c3.dL * o.c3.dL * o.c3.dr * o.c3.dr);
    out.push({ id: 'headscat', name: 'Head leakage scattered from the wall', mSv: c3, eq: 'leak W_L α A / (d_L² d_r²)' });
    const tr = S.transmission(o.c4.t * 100, o.c4.t1, o.c4.te);
    const c4 = 1e3 * o.WL * (o.leak === undefined ? 1e-3 : o.leak) * tr / (o.c4.dL * o.c4.dL);
    out.push({ id: 'through', name: 'Head leakage through the inner maze wall', mSv: c4, eq: 'leak W_L B / d_L²', B: tr });
    return { parts: out, total: out.reduce((s, x) => s + x.mSv, 0) };
  };
  // Neutron dose at the door: the dose equivalent at the inner maze point, reduced along the maze by a tenth-distance the user enters.
  S.neutron = function (o) {
    const Hin = o.W * o.H0;                                 // mSv/week at the inner maze point
    const Hd = Hin * Math.pow(10, -o.L / o.tvd);
    const Hg = Hd * o.g;                                   // capture gamma dose at the door, mSv/week
    return { Hin: Hin, Hdoor: Hd, Hgamma: Hg };
  };
  S.door = function (o) {
    // photon lead: transmission needed so that photons plus capture gamma meet P; neutrons: borated polyethylene
    const out = {};
    const photonIn = o.photons + o.capture;
    out.Bpb = o.P / photonIn; out.nPb = out.Bpb >= 1 ? 0 : S.ntvl(out.Bpb); out.tPb = out.Bpb >= 1 || !(o.pbTvl > 0) ? NaN : S.thickness(out.nPb, o.pbTvl, o.pbTvl);
    out.Bn = o.P / o.neutrons; out.nN = out.Bn >= 1 ? 0 : S.ntvl(out.Bn); out.tBpe = out.Bn >= 1 || !(o.bpeTvl > 0) ? NaN : S.thickness(out.nN, o.bpeTvl, o.bpeTvl);
    return out;
  };
  // Brachytherapy: W in mGy m² per week (activity, air-kerma-rate constant, time), all walls primary, U = 1.
  S.hdr = function (o) {
    const hours = o.pts * o.days * o.minutes / 60;
    const W = o.activity * o.gamma * hours;              // GBq x mGy m2/(GBq h) x h
    const B = (o.P * o.d * o.d) / (W * o.T);             // P in mGy per week (mSv taken as mGy), W in mGy m2
    return { hours: hours, W: W, B: B, n: B >= 1 ? 0 : S.ntvl(B), t: o.tvl > 0 && B < 1 ? S.thickness(S.ntvl(B), o.tvl, o.tvl) : NaN };
  };
  // Any room where the user supplies the air kerma at 1 m per week without shielding: B = P d² / (K1 U T).
  S.generic = function (o) {
    const B = (o.P * o.d * o.d) / (o.K1 * (o.U === undefined ? 1 : o.U) * o.T);
    return { B: B, n: B >= 1 ? 0 : S.ntvl(B), t: o.tvl > 0 && B < 1 ? S.thickness(S.ntvl(B), o.tvl, o.tvl) : NaN, unshielded: o.K1 * (o.U === undefined ? 1 : o.U) * o.T / (o.d * o.d) };
  };
  // Width of a primary barrier at its outer face for a square field of side F cm at the isocentre.
  S.barrierWidth = (Fcm, sad, dIsoOuter, margin, diagonal) => (Fcm / 100) * (diagonal ? Math.SQRT2 : 1) * (sad + dIsoOuter) / sad + 2 * margin;
  S.scatterAngle = (ux, uy, vx, vy) => Math.acos((ux * vx + uy * vy) / Math.hypot(ux, uy) / Math.hypot(vx, vy)) * 180 / Math.PI;
  // ---------- the trainee's own survey readings ----------
  const matchPoint = txt => {
    const t = String(txt === undefined || txt === null ? '' : txt).trim().toLowerCase();
    if (/^(w|west)\b/.test(t)) return 'W'; if (/^(e|east)\b/.test(t)) return 'E'; if (/^(n|north)\b/.test(t)) return 'N'; if (/^(s|south)\b/.test(t)) return 'S';
    if (/^(c|roof|ceiling|above)\b/.test(t)) return 'C';
    return null;
  };
  // rows: [{ point, reading (µSv/h), rate (Gy/min at 1 m while measuring, optional), hours (beam-on h/week for this point, optional), cond }]
  // bars: the design bars (id, built, idr, P, T, prim). o: { rate (the design dose rate, Gy/min), hPrim (beam-on hours per week toward a primary wall: W U / dose rate),
  //   hSec (beam-on hours per week for a secondary wall: the leakage workload / dose rate) }
  S.surveyOwn = function (rows, bars, o) {
    return rows.map(r => {
      const id = matchPoint(r.point), b = id ? bars.find(z => z.id === id) : null;
      const scale = r.rate > 0 && o.rate > 0 ? o.rate / r.rate : 1, scaled = r.reading * scale;
      const hours = r.hours > 0 ? r.hours : (b && b.prim ? o.hPrim : o.hSec) || 0;
      const weekly = scaled * hours / 1000;                       // mSv per week at the point
      const T = b && isFinite(b.T) ? b.T : 1, P = b && isFinite(b.P) ? b.P : NaN;
      const pred = b && isFinite(b.idr) ? b.idr : NaN, ratio = pred > 0 ? scaled / pred : NaN;
      return { point: r.point, id: id, cond: r.cond || '', reading: r.reading, rate: r.rate, scale: scale, scaled: scaled, hours: hours, weekly: weekly, weeklyT: weekly * T, T: T, P: P, pred: pred, ratio: ratio,
        meets: isFinite(P) ? weekly * T <= P : null, high: isFinite(ratio) ? ratio > 1.5 : null };
    });
  };
  // Imaging room (radiography or fluoroscopy): K per patient at 1 m, primary (after any receptor) and secondary (scatter and leakage), a wall that
  // is struck by the beam gets both. K1 per week in mGy at 1 m; an air kerma of 1 mGy is taken as 1 mSv, which is conservative.
  S.imagingRoom = function (o) {
    const n = o.patients, tr = o.tr === undefined ? 1 : o.tr;
    const prim = S.generic({ P: o.P, d: o.dP, K1: n * o.Kp * tr, U: o.U === undefined ? 1 : o.U, T: o.T, tvl: o.tvl });
    const sec = S.generic({ P: o.P, d: o.dS, K1: n * o.Ks, U: 1, T: o.T, tvl: o.tvl });
    const both = S.generic({ P: o.P, d: o.dP, K1: n * (o.Kp * tr * (o.U === undefined ? 1 : o.U) + o.Ks), U: 1, T: o.T, tvl: o.tvl });
    return { primary: prim, secondary: sec, struck: both };
  };
  // Nuclear medicine: a patient of activity A0 (MBq) who stays for `stay` hours; Gamma in µGy m2 / (MBq h); only physical decay.
  S.nucmedRoom = function (o) {
    const lam = Math.LN2 / o.Thalf, integ = (1 - Math.exp(-lam * o.stay)) / lam, Kpat = o.A0 * o.gamma * (o.attn === undefined ? 1 : o.attn) * integ / 1000, K1 = Kpat * o.patients;
    const g = S.generic({ P: o.P, d: o.d, K1: K1, U: 1, T: o.T, tvl: o.tvl });
    return Object.assign({ integ: integ, Kpat: Kpat, K1: K1 }, g);
  };
  BL.shielding = S;
  S.tables = { tvl: tvlTable, leak: leakTable, scat: scatTable };   // the tabulated tenth-value layers with their sources (tests read them)

  // ---------- the state ----------
  const IDS = ['W', 'E', 'N', 'S', 'C'];
  const NAMES = { W: 'West wall', E: 'East wall', N: 'North wall', S: 'South wall', C: 'Roof' };
  const DEF = {
    tab: 'plan', energy: '6', mat: 'concrete', set: 'ncrp', tv1: '', tve: '', tvk: '', tvs: '', tpb: '',
    sad: 1, pts: 40, dpp: 2, days: 5, wphys: 0, imf: 0, imc: 5, fld: 40, diag: 1, bm: 0.3,
    rate: 6, hrs: 40, idrLim: '',
    dW: 4, dE: 4, dN: 3.5, dS: 3.5, hC: 3.4,
    W_prim: 1, E_prim: 1, N_prim: 0, S_prim: 0, C_prim: 1,
    W_T: 1, E_T: 1, N_T: 1, S_T: 0.5, C_T: 0.05,
    W_P: 0.02, E_P: 0.02, N_P: 0.02, S_P: 0.2, C_P: 0.02,
    W_a: '', E_a: '', N_a: 0.00277, S_a: 0.00277, C_a: '',
    W_x: 0.3, E_x: 0.3, N_x: 0.3, S_x: 0.3, C_x: 0.3,
    W_t: '', E_t: '', N_t: '', S_t: '', C_t: '',
    mx: 2.2, mw: 1.2, mL1: 4, mL2: 3, doorW: 1.1,
    // maze worksheet
    m_U: 0.25, m_dh: 3.5, m_alpha1: 0.0005, m_A1: 4, m_dr1: 6, m_dp: 3, m_alpha2: 0.0005, m_A2: 4, m_dr2: 6, m_dL: 3.5, m_alpha3: 0.0005, m_A3: 4, m_dr3: 6,
    m_dL4: 6, m_t4: 1.1, m_PD: 0.02, m_TD: 0.25, m_tvlPb: '', m_tvlBpe: '',
    n_H0: 0, n_L: 6, n_tvd: 4, n_g: 0.5, n_P: 0.02,
    // other rooms
    h_act: 370, h_gam: 111, h_pts: 10, h_days: 5, h_min: 10, h_d: 4, h_P: 0.02, h_T: 1, h_tvl: '',
    c_scans: '', c_k1: '', c_d: 3, c_P: 0.02, c_T: 1, c_tvl: '', c_u: 1,
    k_K1: '', k_d: 2.5, k_P: 0.02, k_T: 1, k_U: 1, k_tvl: '',
    // imaging room and nuclear medicine room worksheets (teaching values, see the page)
    im_n: 100, im_Kp: 0.5, im_tr: 0.1, im_Ks: 0.01, im_dP: 3, im_dS: 2.5, im_U: 1, im_P: 0.02, im_T: 1, im_tvl: 0.1,
    nm_A: 500, nm_g: 0.018, nm_th: 6.01, nm_stay: 2, nm_pts: 20, nm_d: 2, nm_P: 0.02, nm_T: 1, nm_at: 1, nm_tvl: 0.1,
    // comparison
    mc_mat: 'steel', mc_spec: 'mv6', mc_t: 10, mc_n: 300000,
    // survey
    sv_wall: 'E', sv_seed: 7, sv_pos: 0, sv_log: [], sv_shown: false,
  };
  const st = {};
  let root = null, outs = {}, ui = {}, alive = false, stopMC = null;
  const save = () => { try { BL.store.set('shielding', st); } catch (e) { /* no storage */ } };
  const setDefaults = () => { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, JSON.parse(JSON.stringify(DEF))); };

  // ---------- presets ----------
  const WORKED = {                      // the worked example: 6 MV, 40 patients a day, values as in Elashmawy 2025 where they come from there
    energy: '6', mat: 'concrete', set: 'iaea', tv1: '', tve: '', tvk: '', tvs: '',
    sad: 1, pts: 40, dpp: 3, days: 5, wphys: 0, imf: 50, imc: 5, fld: 40, diag: 0, bm: 0.3, rate: 6, hrs: 40,
    dW: 5.35, dE: 5.35, dN: 4.8, dS: 4.8, hC: 4.5,
    W_prim: 1, E_prim: 1, N_prim: 0, S_prim: 0, C_prim: 1,
    W_T: 1, E_T: 0.5, N_T: 1, S_T: 0.5, C_T: 0.05, W_P: 0.02, E_P: 0.12, N_P: 0.02, S_P: 0.12, C_P: 0.02,
    N_a: 0.00277, S_a: 0.00277, W_a: '', E_a: '', C_a: '', idrLim: 7.5,
  };
  const PRESET = {
    example: { tab: 'plan', ...WORKED },
    primary: { tab: 'primary', ...WORKED },
    secondary: { tab: 'secondary', ...WORKED },
    maze: { tab: 'maze', ...WORKED },
    neutron: { tab: 'maze', ...WORKED, energy: '18', set: 'ncrp', n_H0: 4, n_tvd: 5, n_g: 0.4 },
    hdr: { tab: 'rooms' }, imaging: { tab: 'rooms' }, nucmed: { tab: 'rooms' },
    mysurvey: { tab: 'mysurvey', ...WORKED },
    survey: { tab: 'survey', ...WORKED, sv_seed: 11, sv_log: [], sv_shown: false },
    compare: { tab: 'compare', mc_mat: 'steel', mc_spec: 'mv6', mc_t: 10, mc_n: 300000 },
  };
  BL.addSection('protect', 'shielding', 'Shielding design', 20, ['romp', 'dimp', 'hp']);
  BL.addPresets('shielding', [
    { id: 'primary', title: 'Primary barrier: B = P d² / (W U T)' }, { id: 'secondary', title: 'Secondary barrier: leakage and patient scatter' },
    { id: 'maze', title: 'Maze and door: photon components' }, { id: 'neutron', title: 'Neutrons at the maze door, 18 MV' },
    { id: 'hdr', title: 'HDR brachytherapy room worksheet' }, { id: 'imaging', title: 'Imaging room worksheet (radiography)' }, { id: 'nucmed', title: 'Nuclear medicine room worksheet' }, { id: 'mysurvey', title: 'Compare your own survey readings' }, { id: 'survey', title: 'Survey a finished bunker for a gap' },
    { id: 'compare', title: 'Tenth-value layer against the Monte Carlo' }, { id: 'example', title: 'Worked example: a 6 MV bunker' } ]);

  // ---------- derived design ----------
  function workloads() {
    const Wc = S.workload(num(st.pts), num(st.dpp), num(st.days)), W = Wc + (num(st.wphys) || 0) / 52;
    const f = (num(st.imf) || 0) / 100, WL = S.leakageWorkload(W, f, num(st.imc) || 1);
    const sad = num(st.sad) || 1;
    return { Wc: Wc, Wiso: W, W1: W * sad * sad, WL1: WL * sad * sad, WL: WL, sad: sad };
  }
  function pick(base, over, t) {          // a tenth-value layer pair: user override, else the table
    const o = num(over);
    if (isFinite(o) && o > 0) return { t1: o, te: o, src: 'entered by the user', user: true };
    return t;
  }
  function tvls() {
    const mat = st.mat, e = st.energy;
    let pri = tvlTable(mat, e, st.set);
    const o1 = num(st.tv1), oe = num(st.tve);
    if (isFinite(o1) && o1 > 0) pri = { t1: o1, te: isFinite(oe) && oe > 0 ? oe : o1, src: 'entered by the user', user: true };
    else if (isFinite(oe) && oe > 0 && pri) pri = { t1: pri.t1, te: oe, src: pri.src + ' (equilibrium value entered by the user)', user: true };
    const lk = pick(null, st.tvk, leakTable(mat, e, st.set)), sc = pick(null, st.tvs, scatTable(mat, e));
    let leak = lk, scat = sc, note = '';
    if (!leak && pri) { leak = { t1: pri.te, te: pri.te, src: 'the equilibrium primary value, used because no leakage value was read for this material and energy (conservative: leakage is softer than the primary beam)' + (mat === 'concrete' && st.set === 'ncrp' ? NO_NCRP_LEAK : ''), fallback: true }; note = 'leakage'; }
    if (!scat && pri) { scat = { t1: pri.te, te: pri.te, src: 'the equilibrium primary value, used because no patient-scatter value was read for this material and energy (conservative)', fallback: true }; note += (note ? ' and ' : '') + 'scatter'; }
    return { pri: pri, leak: leak, scat: scat };
  }
  function geometry(id) {
    const d = { W: num(st.dW), E: num(st.dE), N: num(st.dN), S: num(st.dS), C: num(st.hC) }[id];
    return d;
  }
  // the whole design: one entry per barrier
  function design() {
    const wl = workloads(), tv = tvls(), res = { wl: wl, tv: tv, bars: [], warn: [] };
    const F0 = 400, F = Math.pow(num(st.fld) || 40, 2);
    if (!tv.pri) res.warn.push('No tenth-value layer is tabulated for this material and energy. Enter the first and equilibrium values in the boxes above.');
    for (const id of IDS) {
      const prim = !!num(st[id + '_prim']), P = num(st[id + '_P']), T = num(st[id + '_T']), dIso = geometry(id), x = num(st[id + '_x']) || 0;
      const b = { id: id, name: NAMES[id], prim: prim, P: P, T: T, dIso: dIso, x: x };
      if (tv.pri && isFinite(P) && P > 0 && isFinite(T) && T > 0 && isFinite(dIso) && dIso > 0) {
        if (prim) {
          const o = { P: P, W: wl.W1, U: id === 'C' ? 0.25 : 0.25, T: T, dIso: dIso, x: x, sad: wl.sad, t1: tv.pri.t1, te: tv.pri.te };
          b.o = o; b.use = o.U; b.des = S.designPrimary(o); b.tReq = b.des.t;
          b.width = S.barrierWidth(num(st.fld) || 40, wl.sad, dIso + b.tReq, num(st.bm) || 0, !!num(st.diag));
        } else {
          const a = num(st[id + '_a']);
          const o = { P: P, W: wl.W1, WL: wl.WL1, T: T, dIso: dIso, x: x, sad: wl.sad, a: a, F: F, F0: F0, Us: 1, k1: tv.leak.t1, ke: tv.leak.te, s1: tv.scat.t1, se: tv.scat.te };
          b.o = o;
          if (isFinite(a) && a > 0) { b.des = S.designSecondary(o); b.tReq = b.des.t; } else { b.missing = 'Enter the patient-scatter fraction for this point.'; }
        }
        if (b.des) {
          const built = num(st[id + '_t']);
          b.built = isFinite(built) && built > 0 ? built : Math.ceil(b.tReq * 20 - 1e-9) / 20;
          b.builtUser = isFinite(built) && built > 0;
          if (prim) {
            b.doseBuilt = S.primaryDose(b.o, b.built);
            const d = dIso + b.built + x + wl.sad, B = S.transmission(b.built * 100, tv.pri.t1, tv.pri.te);
            b.idr = S.idrPrimary(num(st.rate) || 0, d, B);
          } else {
            const dd = S.secondaryDose(b.o, b.built); b.doseBuilt = dd.total; b.parts = dd;
            const d = dIso + b.built + x;
            b.idr = S.idrLeak(num(st.rate) || 0, d, S.transmission(b.built * 100, tv.leak.t1, tv.leak.te)) + S.idrScatter(num(st.rate) || 0, wl.sad, d, b.o.a, F, F0, S.transmission(b.built * 100, tv.scat.t1, tv.scat.te));
          }
          b.tadr = S.tadr(b.doseBuilt * 1e3, num(st.hrs) || 40);
          b.ok = b.doseBuilt <= P * (1 + 1e-9);
        }
      }
      res.bars.push(b);
    }
    return res;
  }
  function mazeCalc() {
    const wl = workloads(), tv = tvls();
    const g = k => num(st[k]);
    const o = { W: wl.W1, WL: wl.WL1, sad: wl.sad,
      c1: { U: g('m_U'), dh: g('m_dh'), alpha: g('m_alpha1'), A: g('m_A1'), dr: g('m_dr1') },
      c2: { a: g('N_a') || g('S_a') || 0, F: Math.pow(num(st.fld) || 40, 2), F0: 400, dp: g('m_dp'), alpha: g('m_alpha2'), A: g('m_A2'), dr: g('m_dr2') },
      c3: { dL: g('m_dL'), alpha: g('m_alpha3'), A: g('m_A3'), dr: g('m_dr3') },
      c4: { dL: g('m_dL4'), t: g('m_t4'), t1: tv.leak ? tv.leak.t1 : NaN, te: tv.leak ? tv.leak.te : NaN } };
    const r = S.maze(o);
    const neu = Object.keys(st).length && num(st.n_H0) > 0 ? S.neutron({ W: wl.W1 / (wl.sad * wl.sad), H0: num(st.n_H0), L: num(st.n_L), tvd: num(st.n_tvd), g: num(st.n_g) }) : null;
    const photonsDoor = r.total * (num(st.m_TD) || 1);
    const door = S.door({ photons: r.total, capture: neu ? neu.Hgamma : 0, neutrons: neu ? neu.Hdoor : NaN, P: num(st.m_PD) / (num(st.m_TD) || 1), pbTvl: num(st.m_tvlPb), bpeTvl: num(st.m_tvlBpe) });
    return { wl: wl, o: o, maze: r, neu: neu, door: door, photonsDoor: photonsDoor };
  }

  // ---------- the report ----------
  S.report = function () {
    const D = design(), L = [], wl = D.wl, tv = D.tv, nm = ENERGIES.find(e => e[0] === st.energy);
    const ln = s => L.push(s || '');
    ln('SHIELDING DESIGN REPORT (teaching tool, not a substitute for the regulator\'s approved design)');
    ln('Beam: ' + (nm ? nm[1] : st.energy) + ', material: ' + (MATS.find(m => m[0] === st.mat) || [0, st.mat])[1] + '.  Data set for concrete: ' + (st.set === 'ncrp' ? 'NCRP 151 pair (first and equilibrium)' : 'IAEA-type single values') + '.');
    ln('');
    ln('WORKLOAD');
    ln('W(clinical) = patients/day x dose/patient x days/week = ' + st.pts + ' x ' + st.dpp + ' Gy x ' + st.days + ' = ' + sig(wl.Wc, 4) + ' Gy/week at the isocentre.');
    if (num(st.wphys)) ln('Physics and service workload added: ' + st.wphys + ' Gy/year / 52 = ' + sig(num(st.wphys) / 52, 3) + ' Gy/week.');
    ln('W used = ' + sig(wl.Wiso, 4) + ' Gy/week at the isocentre; SAD ' + wl.sad + ' m, so W at 1 m = ' + sig(wl.W1, 4) + ' Gy/week.');
    ln('Leakage workload W_L = W (1 - f + f c) with f = ' + (num(st.imf) || 0) + '% of the dose delivered with modulation and c = ' + (num(st.imc) || 1) + ': ' + sig(wl.WL1, 4) + ' Gy/week at 1 m.');
    ln('Use factors (IAEA handbook sect. 16.17.3): primary walls and roof 0.25, floor 1, secondary barriers 1. Occupancy and design limits are those typed in; the limits are set by the regulator.');
    ln('');
    ln('TENTH-VALUE LAYERS');
    if (tv.pri) ln('Primary: first ' + sig(tv.pri.t1) + ' cm, equilibrium ' + sig(tv.pri.te) + ' cm. Source: ' + tv.pri.src + '.');
    if (tv.leak) ln('Leakage: ' + pairText(tv.leak) + '. Source: ' + tv.leak.src + '.');
    if (tv.scat) ln('Patient scatter: ' + sig(tv.scat.t1) + ' cm. Source: ' + tv.scat.src + '.');
    ln('');
    for (const b of D.bars) {
      ln('BARRIER: ' + b.name + ' (' + (b.prim ? 'primary' : 'secondary') + ')');
      ln('  Inputs: P = ' + b.P + ' mSv/week, T = ' + b.T + ', distance isocentre to inner face ' + b.dIso + ' m, point ' + b.x + ' m beyond the outer face.');
      if (!b.des) { ln('  ' + (b.missing || 'Not calculated: inputs incomplete.')); ln(); continue; }
      if (b.prim) {
        ln('  Equation: B = P d² / (W U T) with d = ' + sig(b.des.d, 4) + ' m from the target to the point, W = ' + sig(wl.W1, 4) + ' Gy/week, U = 0.25.');
        ln('  B = ' + exp3(b.des.B) + ', n = -log10 B = ' + sig(b.des.n, 4) + ' tenth-value layers; thickness = TVL1 + (n - 1) TVLe = ' + fix(b.tReq * 100, 1) + ' cm.');
        ln('  Barrier width at the outer face for a ' + (num(st.fld) || 40) + ' cm field: ' + fix(b.width, 2) + ' m (derived by similar triangles, with ' + (num(st.bm) || 0) + ' m margin each side).');
      } else {
        const d = b.des;
        ln('  Leakage: B = P d² / (0.001 W_L T) = ' + exp3(d.BL) + ', n = ' + sig(d.nl, 4) + ', thickness ' + fix(d.tl * 100, 1) + ' cm.');
        ln('  Patient scatter: B = P d_sca² d_sec² F0 / (a F W U T) with a = ' + b.o.a + ', F/F0 = ' + sig(b.o.F / b.o.F0, 3) + ' = ' + exp3(d.BS) + ', n = ' + sig(d.ns, 4) + ', thickness ' + fix(d.ts * 100, 1) + ' cm.');
        ln('  Two-source rule: ' + d.rule + '. Required thickness ' + fix(b.tReq * 100, 1) + ' cm.');
      }
      ln('  Built thickness ' + fix(b.built * 100, 0) + ' cm: dose ' + sig(b.doseBuilt, 3) + ' mSv/week (limit ' + b.P + '), ' + (b.ok ? 'meets the limit' : 'DOES NOT meet the limit') + '; instantaneous ' + sig(b.idr, 3) + ' microSv/h, time-averaged ' + sig(b.tadr, 3) + ' microSv/h over ' + (num(st.hrs) || 40) + ' h.');
      ln('  Reference: ' + SRC.pod + '; method as in IAEA Safety Reports Series No. 47 and NCRP Report 151.');
      ln();
    }
    const M = mazeCalc();
    ln('MAZE AND DOOR (photon components, entered coefficients)');
    for (const p of M.maze.parts) ln('  ' + p.name + ': ' + sig(p.mSv, 3) + ' mSv/week  [' + p.eq + ']');
    ln('  Total photon dose at the door before the door: ' + sig(M.maze.total, 3) + ' mSv/week.');
    if (M.neu) ln('  Neutrons at the door ' + sig(M.neu.Hdoor, 3) + ' mSv/week, capture gamma ' + sig(M.neu.Hgamma, 3) + ' mSv/week (from the values entered).');
    ln('  Door: borated polyethylene on the room side, then lead (IAEA handbook sect. 16.18.7 gives about 12 cm and about 2.5 cm as typical).');
    ln();
    ln('LIMITS: skyshine and ground-shine are not calculated; every coefficient not listed with a source above was entered by the user.');
    return L.join('\n');
  };

  // ---------- small helpers for the page ----------
  const ns = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs) {
    const e = document.createElementNS(ns, tag);
    if (attrs) for (const k of Object.keys(attrs)) if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, String(attrs[k]));
    for (let i = 2; i < arguments.length; i++) { const kid = arguments[i]; if (kid === null || kid === undefined) continue; if (Array.isArray(kid)) kid.forEach(k => k && e.appendChild(k)); else e.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid); }
    return e;
  }
  function inp(key, label, unit, o) {
    o = o || {};
    const id = 'shield-' + key;
    const i = h('input', { class: 'input num', id: id, type: 'text', inputmode: 'decimal', value: st[key] === undefined || st[key] === null ? '' : String(st[key]), placeholder: o.ph || null, 'aria-label': label });
    i.addEventListener('input', () => { st[key] = i.value.trim() === '' ? '' : (isFinite(parseFloat(i.value)) ? i.value.trim() : i.value); changed(o.heavy ? 'soft' : ''); });
    ui[key] = i;
    return h('div', { class: 'field' }, h('label', { 'for': id, text: label }), h('div', { class: 'input-unit' }, i, unit ? h('span', { text: unit }) : null));
  }
  function pickList(key, label, items, o) {
    const id = 'shield-' + key;
    const s = h('select', { class: 'input', id: id, 'aria-label': label }, items.map(it => h('option', { value: it[0], text: it[1], selected: String(st[key]) === String(it[0]) ? true : null })));
    s.value = String(st[key]);
    s.addEventListener('change', () => { st[key] = s.value; changed(); if (o && o.rebuild) rebuild(); });
    return h('div', { class: 'field' }, h('label', { 'for': id, text: label }), s);
  }
  function chk(key, label) {
    const id = 'shield-' + key, c = h('input', { type: 'checkbox', id: id });
    c.checked = !!num(st[key]);
    c.addEventListener('change', () => { st[key] = c.checked ? 1 : 0; changed(); });
    return h('label', { class: 'check' }, c, label);
  }
  const grid = (...kids) => h('div', { class: 'grid tight' }, kids);
  const src = (t) => h('p', { class: 'small dim', text: t });
  function tbl(head, rows, cls) {
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, head.map((c, i) => h('th', { class: i && cls && cls[i] === 'n' ? 'n' : null, text: c })))),
      h('tbody', null, rows.map(r => h('tr', null, r.map((c, i) => h('td', { class: i && cls && cls[i] === 'n' ? 'n' : null }, c)))))));
  }
  function chip(ok, a, b) { return h('span', { class: 'chip ' + (ok ? 'good' : 'bad'), text: ok ? a : b }); }

  let refreshers = [];
  function changed(kind) { save(); if (kind !== 'soft') update(); else update(); }
  function update() { for (const f of refreshers) { try { f(); } catch (e) { console.error(e); } } wallCheck(); }
  // the build-a-wall mission: a thickness the trainee typed that meets the limit with little to spare
  function wallCheck() {
    try {
      const D = design();
      for (const b of D.bars) if (b.des && b.builtUser && b.ok && b.built - b.tReq <= 0.15) { const ex = b.built - b.tReq; W3.done('shielding-build-wall', { stars: 1 + (ex <= 0.10 ? 1 : 0) + (ex <= 0.05 ? 1 : 0), value: b.built * 100, unit: 'cm' }); break; }
    } catch (e) { /* the page shows its own warnings */ }
  }
  function rebuild() { build(); }

  // ---------- the plan drawing: an architectural plan, north up, to scale, with dimension lines ----------
  function planSVG(D) {
    const dW = num(st.dW), dE = num(st.dE), dN = num(st.dN), dS = num(st.dS);
    const bar = id => D.bars.find(x => x.id === id);
    const tb = id => { const b = bar(id); return b && b.built ? b.built : 1.2; };
    const tW = tb('W'), tE = tb('E'), tN = tb('N'), tS = tb('S');
    const L1 = num(st.mL1) || 4, pad = 1.6;
    const x0 = -(dW + tW + pad), x1 = dE + tE + pad, y0 = -(dN + tN + pad), y1 = dS + tS + L1 + pad + 0.8;
    const wm = x1 - x0, hm = y1 - y0, k = 900 / wm, VH = Math.round(hm * k);
    const X = x => (x - x0) * k, Y = y => (y - y0) * k;
    const INK = 'var(--ink)', INK2 = 'var(--ink-2)', INK3 = 'var(--ink-3)';
    const svg = sv('svg', { viewBox: '0 0 900 ' + VH, width: '100%', role: 'img', 'aria-label': 'Plan view of the linac bunker, north up, to scale: isocentre, barriers with thickness, maze, door and points of interest', style: 'max-height:640px;display:block;background:var(--surface);border-radius:var(--r)' });
    const halo = 'paint-order:stroke;stroke:var(--surface);stroke-width:3.5px;stroke-linejoin:round';
    const defs = sv('defs', null,
      sv('pattern', { id: 'sh-hatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, sv('rect', { width: 8, height: 8, fill: 'var(--well)' }), sv('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: INK3, 'stroke-width': 1.2 })),
      sv('pattern', { id: 'sh-hatch-p', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, sv('rect', { width: 5, height: 5, fill: 'var(--tint)' }), sv('line', { x1: 0, y1: 0, x2: 0, y2: 5, stroke: 'var(--accent)', 'stroke-width': 1.4 })));
    svg.appendChild(defs);
    const T = (x, y, s, o) => { o = o || {}; return sv('text', { x: x, y: y, 'text-anchor': o.a || 'start', 'dominant-baseline': o.b || null, fill: o.c || INK, 'font-size': o.s || 12, 'font-weight': o.w || 400, 'font-family': o.m ? 'var(--font-m)' : 'var(--font-b)', style: halo }, s); };
    const wall = (xa, ya, xb, yb, id) => { const pr = id && bar(id) && bar(id).prim; return sv('rect', { x: X(xa), y: Y(ya), width: Math.max(1, (xb - xa) * k), height: Math.max(1, (yb - ya) * k), fill: pr ? 'url(#sh-hatch-p)' : 'url(#sh-hatch)', stroke: INK, 'stroke-width': 1.6 }); };
    // the room floor and the walls
    svg.appendChild(sv('rect', { x: X(-dW), y: Y(-dN), width: (dW + dE) * k, height: (dN + dS) * k, fill: 'var(--surface-2)', stroke: 'none' }));
    const mx = num(st.mx), mw = num(st.mw), tm = Math.max(0.3, num(st.m_t4) || 1);
    const gapA = Math.max(-dW + 0.2, Math.min(dE - 0.4, isFinite(mx) ? mx : 0)), gapB = Math.min(dE, gapA + (mw || 1.2));
    svg.appendChild(wall(-dW - tW, -dN - tN, -dW, dS + tS, 'W')); svg.appendChild(wall(dE, -dN - tN, dE + tE, dS + tS, 'E')); svg.appendChild(wall(-dW, -dN - tN, dE, -dN, 'N'));
    svg.appendChild(wall(-dW, dS, gapA, dS + tS, 'S')); svg.appendChild(wall(gapB, dS, dE, dS + tS, 'S'));
    svg.appendChild(wall(gapB, dS + tS, gapB + tm, dS + tS + L1, null)); svg.appendChild(wall(gapA - tm, dS + tS, gapA, dS + tS + L1, null));
    // the door at the end of the maze, with its swing
    const yd = dS + tS + L1, dwid = gapB - gapA;
    svg.appendChild(sv('line', { x1: X(gapA), y1: Y(yd), x2: X(gapB), y2: Y(yd), stroke: 'var(--bad)', 'stroke-width': 4, 'stroke-linecap': 'round' }));
    svg.appendChild(sv('path', { d: 'M ' + X(gapB) + ' ' + Y(yd) + ' A ' + dwid * k + ' ' + dwid * k + ' 0 0 0 ' + X(gapA) + ' ' + Y(yd - dwid), fill: 'none', stroke: INK3, 'stroke-dasharray': '3 3' }));
    svg.appendChild(T(X((gapA + gapB) / 2), Y(yd) + 18, 'Door', { a: 'middle', w: 600 }));
    // beams to primary walls
    for (const id of ['W', 'E']) if (num(st[id + '_prim'])) {
      const xo = id === 'W' ? -dW : dE, half = (num(st.fld) || 40) / 200 * (Math.abs(xo) + (num(st.sad) || 1)) / (num(st.sad) || 1);
      svg.appendChild(sv('polygon', { points: [[0, 0], [xo, -half], [xo, half]].map(p => X(p[0]) + ',' + Y(p[1])).join(' '), fill: 'var(--warn)', opacity: 0.22 }));
    }
    if (num(st.N_prim)) svg.appendChild(sv('polygon', { points: [[0, 0], [-0.9, -dN], [0.9, -dN]].map(p => X(p[0]) + ',' + Y(p[1])).join(' '), fill: 'var(--warn)', opacity: 0.22 }));
    if (num(st.S_prim)) svg.appendChild(sv('polygon', { points: [[0, 0], [-0.9, dS], [0.9, dS]].map(p => X(p[0]) + ',' + Y(p[1])).join(' '), fill: 'var(--warn)', opacity: 0.22 }));
    // dimension lines: horizontal and vertical, architectural ticks
    const dim = (xa, ya, xb, yb, label, off, o) => {
      o = o || {}; const L = Math.hypot(xb - xa, yb - ya) || 1, nx = -(yb - ya) / L, ny = (xb - xa) / L, ax = xa + nx * off, ay = ya + ny * off, bx = xb + nx * off, by = yb + ny * off, g = sv('g', { stroke: INK2, 'stroke-width': 1, fill: 'none' });
      g.appendChild(sv('line', { x1: X(xa), y1: Y(ya), x2: X(ax) + nx * Math.sign(off) * 4, y2: Y(ay) + ny * Math.sign(off) * 4, opacity: 0.5 }));
      g.appendChild(sv('line', { x1: X(xb), y1: Y(yb), x2: X(bx) + nx * Math.sign(off) * 4, y2: Y(by) + ny * Math.sign(off) * 4, opacity: 0.5 }));
      g.appendChild(sv('line', { x1: X(ax), y1: Y(ay), x2: X(bx), y2: Y(by) }));
      for (const [px, py] of [[ax, ay], [bx, by]]) g.appendChild(sv('line', { x1: X(px) - 4, y1: Y(py) + 4, x2: X(px) + 4, y2: Y(py) - 4, 'stroke-width': 1.6 }));
      svg.appendChild(g);
      const mxp = X((ax + bx) / 2), myp = Y((ay + by) / 2);
      svg.appendChild(T(o.vert ? mxp - 8 : mxp, o.vert ? myp : myp - 6, label, { a: o.vert ? 'end' : 'middle', b: o.vert ? 'middle' : null, m: true, s: 12 }));
    };
    dim(-dW, -dN, dE, -dN, fix(dW + dE, 2) + ' m', 0.55);
    dim(-dW, -dN, -dW, dS, fix(dN + dS, 2) + ' m', 0.55, { vert: true });
    dim(-dW, 0.35, 0, 0.35, fix(dW, 2) + ' m', 0, { });
    dim(0, 0.35, dE, 0.35, fix(dE, 2) + ' m', 0, { });
    // isocentre and points of interest
    const sx = id => num(st[id + '_x']) || 0;
    const pts = { W: [-dW - tW - sx('W'), 0], E: [dE + tE + sx('E'), 0], N: [0, -dN - tN - sx('N')], S: [-dW / 2, dS + tS + sx('S')] };
    const poi = (id, p, anchorX, anchorY) => {
      const b = bar(id), ok = b && b.ok !== false && b.des, bad = b && b.ok === false, col = bad ? 'var(--bad)' : ok ? 'var(--good)' : INK3;
      svg.appendChild(sv('line', { x1: X(0), y1: Y(0), x2: X(p[0]), y2: Y(p[1]), stroke: INK3, 'stroke-dasharray': '2 4', 'stroke-width': 1 }));
      svg.appendChild(sv('circle', { cx: X(p[0]), cy: Y(p[1]), r: 10, fill: 'var(--surface)', stroke: col, 'stroke-width': 3 }));
      svg.appendChild(sv('text', { x: X(p[0]), y: Y(p[1]) + 4, 'text-anchor': 'middle', fill: INK, 'font-size': 12, 'font-weight': 700 }, id));
      const dm = Math.hypot(p[0], p[1]);
      const tag = NAMES[id] + (b && b.des ? ': ' + fix(b.built * 100, 0) + ' cm ' + MATNAME() : '');
      svg.appendChild(T(X(p[0]) + anchorX, Y(p[1]) + anchorY, tag, { a: anchorX < 0 ? 'end' : anchorX > 0 ? 'start' : 'middle', w: 600 }));
      svg.appendChild(T(X(p[0]) + anchorX, Y(p[1]) + anchorY + 15, (b && b.des ? (bad ? 'exceeds limit: ' : 'meets limit: ') + sig(b.doseBuilt, 2) + ' of ' + sig(b.P, 2) + ' mSv/wk' : 'no design yet'), { a: anchorX < 0 ? 'end' : anchorX > 0 ? 'start' : 'middle', c: bad ? 'var(--bad)' : INK2, s: 12 }));
      svg.appendChild(T(X(p[0] / 2) + 6, Y(p[1] / 2) - 5, fix(dm, 2) + ' m', { m: true, c: INK2, s: 11 }));
    };
    poi('W', pts.W, -16, -4); poi('E', pts.E, 16, -4); poi('N', pts.N, 0, -26); poi('S', pts.S, 0, 28);
    svg.appendChild(sv('circle', { cx: X(0), cy: Y(0), r: 7, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }));
    svg.appendChild(sv('line', { x1: X(0) - 12, y1: Y(0), x2: X(0) + 12, y2: Y(0), stroke: 'var(--accent)', 'stroke-width': 1.5 })); svg.appendChild(sv('line', { x1: X(0), y1: Y(0) - 12, x2: X(0), y2: Y(0) + 12, stroke: 'var(--accent)', 'stroke-width': 1.5 }));
    svg.appendChild(T(X(0) + 12, Y(0) - 12, 'Isocentre', { w: 600 }));
    // wall thickness labels inside the walls where there is room
    const thick = (id, cx, cy, vert) => { const b = bar(id); if (!(b && b.built)) return; const g = sv('text', { x: X(cx), y: Y(cy), 'text-anchor': 'middle', fill: INK, 'font-size': 11, 'font-family': 'var(--font-m)', style: halo, transform: vert ? 'rotate(-90 ' + X(cx) + ' ' + Y(cy) + ')' : null }, fix(b.built * 100, 0) + ' cm'); svg.appendChild(g); };
    thick('W', -dW - tW / 2, -dN / 2, true); thick('E', dE + tE / 2, -dN / 2, true); thick('N', (dE - dW) / 2 + 2.3, -dN - tN / 2 + 0.2, false);
    // north arrow, scale bar, caption, legend
    svg.appendChild(sv('g', { stroke: INK, fill: INK, 'stroke-width': 1.5 }, sv('line', { x1: 860, y1: 62, x2: 860, y2: 22 }), sv('polygon', { points: '860,16 854,30 866,30' })));
    svg.appendChild(T(860, 84, 'N', { a: 'middle', w: 700, s: 13 }));
    const bar2 = 2 * k; svg.appendChild(sv('g', { stroke: INK, 'stroke-width': 2 }, sv('line', { x1: 20, y1: VH - 26, x2: 20 + bar2, y2: VH - 26 }), sv('line', { x1: 20, y1: VH - 31, x2: 20, y2: VH - 21 }), sv('line', { x1: 20 + bar2, y1: VH - 31, x2: 20 + bar2, y2: VH - 21 })));
    svg.appendChild(T(20 + bar2 / 2, VH - 36, '2 m', { a: 'middle', m: true }));
    svg.appendChild(T(20 + bar2 + 16, VH - 22, 'Roof, point C, above the isocentre: ' + fix(num(st.hC), 2) + ' m to the inner face' + (bar('C') && bar('C').built ? ', ' + fix(bar('C').built * 100, 0) + ' cm' : '') + '. Tinted walls are primary barriers, shaded wedges the beam.', { s: 12, c: INK2 }));
    return svg;
  }
  const MATNAME = () => (st.mat === 'steel' ? 'steel' : st.mat === 'lead' ? 'lead' : 'concrete');

  // ---------- tabs ----------
  // short names keep the ten page tabs on one row at 1280 px
  const TABS = [['plan', 'Plan'], ['primary', 'Primary'], ['secondary', 'Secondary'], ['maze', 'Maze and door'], ['checks', 'Dose rates'], ['survey', 'Survey'], ['mysurvey', 'My survey'], ['compare', 'Monte Carlo'], ['rooms', 'Other rooms'], ['report', 'Report']];
  // one line under the tabs: where to start on each page
  const TRY = { plan: 'Load the worked example, then tick the east wall as a primary barrier and watch the plan view change.', primary: 'Predict the thickness of the first primary wall, then check it against the table.',
    secondary: 'Compare the leakage and the patient-scatter thickness: the thicker one sets the barrier unless they are close.', maze: 'Enter the reflection coefficients from your report and watch the four photon components add at the door.',
    checks: 'Change the beam-on rate and read the instantaneous dose rate behind each barrier.', survey: 'Walk the meter along a wall and press Measure: find the hidden gap without pressing Reveal.',
    mysurvey: 'Load your own survey readings, or use the sample, and see which points exceed 1.5 times the design.', compare: 'Run the Monte Carlo and compare its tenth-value layer with the table.',
    rooms: 'Pick an imaging or nuclear medicine room and follow the worksheet.', report: 'Copy the report: every number carries its equation and source.' };

  // ---------- wave 3: missions and predictions ----------
  // Every call is guarded: the mission framework and BL.ui.predict may be missing (the Node harness, an older build).
  const W3 = {
    reg: false, pred: {},
    add(list) { if (this.reg || !BL.addMission) return; this.reg = true; for (const m of list) { try { BL.addMission(m); } catch (e) { /* one bad mission must not stop the page */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    prog(id, f, note) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, note); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    // a prediction card: the trainee types a number, presses the button and sees the live value; after(v, actual) records it
    predict(o, actual, after) {
      if (!BL.ui || !BL.ui.predict) return null;
      let p = null;
      try { p = BL.ui.predict(o); } catch (e) { return null; }
      if (!p || !p.el) return null;
      const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', kind: 'primary', size: 'small', onClick: () => {
        const a = actual();
        if (!isFinite(a)) return;
        let r = null;
        try { r = p.reveal(a); } catch (e) { /* the card still shows the number */ }
        if (!r || r.predicted === null || r.predicted === undefined) { BL.toast('Type your prediction first.'); return; }   // reveal takes a typed number as the prediction
        if (after) after(r.predicted, a);
      } });
      return h('div', { class: 'stack', id: o.id + '-card' }, p.el, btn);
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'shielding-predict-primary', section: 'shielding', title: 'Predict the primary wall', level: 1, preset: 'example',
      goal: 'On the Primary page of the worked 6 MV bunker, predict how thick the first primary barrier must be, then check it against the calculation.',
      steps: ['Open the Primary page', 'Type your thickness', 'Check it and read the tenth-value layers'],
      hint: 'B = P d² / (W U T); count the tenth-value layers n = -log10 B, then thickness = first TVL + (n - 1) equilibrium TVLs.',
      learn: 'A primary barrier needs a few tenth-value layers: the first layer is thicker than the rest because the spectrum hardens, so the thickness grows by the equilibrium value for each extra factor of ten.',
      stars: ['Prediction checked', 'Within 25 %', 'Within 10 %'] },
    { id: 'shielding-build-wall', section: 'shielding', title: 'Build a wall that just meets the limit', level: 2, preset: 'example',
      goal: 'On the Plan page of the worked example, type a built thickness for one barrier that meets its weekly limit with no more than 15 cm to spare.',
      steps: ['Read the thickness the barrier needs', 'Type a built thickness', 'Meet the limit with as little excess as you can'],
      hint: 'The tile under the table says what the barrier needs and the dose you have built.',
      learn: 'Too thin fails the limit; too thick wastes concrete, floor space and money. The design number is the least thickness that meets the limit, then it is rounded up to what can be poured.',
      stars: ['Meets the limit within 15 cm', 'Within 10 cm', 'Within 5 cm'] },
    { id: 'shielding-survey-gap', section: 'shielding', title: 'Find the gap in the wall', level: 2, preset: 'survey', roles: ['hp', 'romp'],
      goal: 'On the Survey page, walk the meter along the wall and find the hidden gap without pressing Reveal: take a reading inside the gap.',
      steps: ['Choose a wall', 'Measure at a few positions', 'Home in on the rise'],
      hint: 'A gap is narrow: an even spacing of about one reading per half metre will not miss it.',
      learn: 'A survey finds faults the design cannot: a void, a duct or a missing block shows as a narrow rise, so the readings must be close enough together to catch a gap that is only tens of centimetres wide.',
      stars: ['Gap found', 'In 8 readings or fewer', 'In 5 readings or fewer'] },
  ];
  W3.add(MISSIONS);
  const BUILD = {};

  // Two published sets of weekly design values, read on 7 Dec 2026. They differ because they start from different annual figures.
  //  NCRP 151 (the values the lessons teach), as reproduced in Vu 2007, slide 5 (page image), and in a 2007 vault shielding report, p. 2:
  //    controlled 0.1 mSv/week (5 mSv/yr), uncontrolled 0.02 mSv/week (1 mSv/yr). NCRP 151 itself was not read.
  //  IAEA handbook (Podgorsak 2005), sect. 16.17.1 and its table of typical design effective dose P (printed on p. 598 as "Table 1";
  //    the text calls it Table 16.2), read on the page image of the Instituto Balseiro copy of the IAEA PDF:
  //    occupational worker 0.2 mSv/week (10 mSv/a), member of the public 0.01 mSv/week (0.5 mSv/a).
  const DESIGN_GOALS = {
    ncrp: { controlled: 0.1, uncontrolled: 0.02, annual: [5, 1], src: 'NCRP Report 151, as reproduced in Vu 2007 (slide 5); the report itself was not opened for this page' },
    iaea: { occupational: 0.2, public: 0.01, annual: [10, 0.5], src: 'IAEA handbook (Podgorsak 2005), sect. 16.17.1, table of typical values on p. 598' },
  };
  S.DESIGN_GOALS = DESIGN_GOALS;
  const designGoalsHtml = () => { const n = DESIGN_GOALS.ncrp, a = DESIGN_GOALS.iaea; return '<b>Who sets the limits.</b> The design limit P and the occupancy factors are set by your regulator, not by this page. In Australia the ARPANSA radiation protection codes and guides for medical uses of radiation, and your state or territory regulator, say which limits and constraints apply; in New Zealand the corresponding national requirements apply. The values typed here are examples for practice. Two published sets of typical weekly design values differ, because they start from different annual figures: <b>NCRP Report 151</b> recommends ' + n.controlled + ' mSv/week for controlled areas and ' + n.uncontrolled + ' mSv/week for uncontrolled areas (' + n.annual[0] + ' and ' + n.annual[1] + ' mSv a year; the values the lessons teach; ' + n.src + '), while the <b>IAEA handbook</b> lists ' + a.occupational + ' mSv/week for an occupational worker and ' + a.public + ' mSv/week for a member of the public (' + a.annual[0] + ' and ' + a.annual[1] + ' mSv a year; ' + a.src + '). Neither is a legal limit. Sect. 16.17.3 of the handbook gives typical occupancy factors of 1 for offices, 0.25 for corridors and 0.125 for waiting rooms. Check every one against the rules that apply to you.'; };
  S.designGoalsHtml = designGoalsHtml;
  function limitsLine() {
    return h('div', { class: 'callout warn', id: 'shield-goals' }, h('p', { class: 'small', html: designGoalsHtml() }));
  }

  BUILD.plan = function (body, wb) {
    const tvbox = h('div'), planBox = h('div'), tblBox = h('div');
    wb.stageEl.style.display = ''; wb.tiles.style.display = '';
    wb.toolbar.appendChild(h('span', { class: 'ui-stage-title', text: 'Plan view, north up, to scale' }));
    wb.stage.appendChild(planBox);
    wb.rail.appendChild(BL.ui.group('Beam and material', [
      grid(pickList('energy', 'Beam energy', ENERGIES, {}), pickList('mat', 'Barrier material', MATS, {}), pickList('set', 'Concrete data set', [['ncrp', 'First and equilibrium (NCRP 151 pair)'], ['iaea', 'Single values (IAEA-type)']], {})),
      BL.ui.disclosure('Tenth-value layer overrides (cm)', grid(inp('tv1', 'Primary TVL1', 'cm', { ph: 'table' }), inp('tve', 'Primary TVLe', 'cm', { ph: 'table' }), inp('tvk', 'Leakage TVL', 'cm', { ph: 'table' }), inp('tvs', 'Scatter TVL', 'cm', { ph: 'table' }))),
      tvbox], { id: 'shield-g-beam' }));
    wb.rail.appendChild(BL.ui.group('Workload', [
      grid(inp('pts', 'Patients per day', ''), inp('dpp', 'Dose per patient', 'Gy'), inp('days', 'Days per week', ''), inp('wphys', 'Physics and service dose', 'Gy/yr'), inp('sad', 'Source to axis distance', 'm')),
      grid(inp('imf', 'Share delivered with IMRT or VMAT', '%'), inp('imc', 'Leakage factor for that share', '×'), inp('fld', 'Largest field side at the isocentre', 'cm'), inp('rate', 'Dose rate at 1 m', 'Gy/min'), inp('hrs', 'Beam-on hours for averaging', 'h/week'))], { id: 'shield-g-work', collapsible: true, open: true }));
    wb.rail.appendChild(BL.ui.group('Room: isocentre to each inner face', [
      grid(inp('dW', 'West wall', 'm'), inp('dE', 'East wall', 'm'), inp('dN', 'North wall', 'm'), inp('dS', 'South wall', 'm'), inp('hC', 'Roof', 'm')),
      grid(inp('mx', 'Maze mouth, east of west wall', 'm'), inp('mw', 'Maze width', 'm'), inp('mL1', 'Maze length', 'm'), inp('bm', 'Primary margin each side', 'm'), chk('diag', 'Allow for the field diagonal'))], { id: 'shield-g-room', collapsible: true, open: true }));
    const cells = {};
    const trows = IDS.map(id => { cells[id] = { req: h('span'), res: h('span') }; return [NAMES[id], chk(id + '_prim', ''), inp(id + '_P', 'P ' + NAMES[id], 'mSv/wk'), inp(id + '_T', 'Occupancy ' + NAMES[id], ''), inp(id + '_x', 'Point beyond ' + NAMES[id], 'm'), inp(id + '_a', 'Scatter fraction ' + NAMES[id], ''), cells[id].req, inp(id + '_t', 'Built thickness ' + NAMES[id], 'm'), cells[id].res]; });
    tblBox.appendChild(tbl(['Barrier', 'Primary', 'P', 'T', 'Beyond', 'a (secondary)', 'Required', 'Built', 'Result'], trows));
    tblBox.appendChild(h('p', { class: 'small dim', text: 'Scatter fraction a: ratio of scattered to incident dose at 1 m from the patient, for the scatter angle and the field area. It depends on angle and energy and no angle table was read for this page: the example uses the value read for about 28 to 29 degrees at 6 MV (Elashmawy 2025, quoting SRS-47) for every secondary point. Enter the value for your own angle from the report. Leave the built thickness blank to build exactly the required thickness rounded up to 5 cm.' }));
    body.appendChild(BL.ui.panel('Barriers and points of interest: the design report table', [limitsLine(), tblBox], { span: 'all', id: 'shield-barriers' }));
    refreshers.push(() => {
      const D = design();
      BL.clear(planBox); planBox.appendChild(planSVG(D));
      BL.clear(wb.tiles);
      wb.tiles.appendChild(TILE('W at the isocentre', sig(D.wl.Wiso, 4), 'Gy/week', 'shield-t-w')); wb.tiles.appendChild(TILE('W at 1 m', sig(D.wl.W1, 4), 'Gy/week', 'shield-t-w1')); wb.tiles.appendChild(TILE('Leakage workload at 1 m', sig(D.wl.WL1, 4), 'Gy/week', 'shield-t-wl'));
      for (const b of D.bars) { if (!b.des) continue; const t = BL.ui.tile({ id: 'shield-t-' + b.id, label: b.name, value: fix(b.built * 100, 0), unit: 'cm ' + MATNAME(), sub: 'needs ' + fix(b.tReq * 100, 1) + ' cm; ' + sig(b.doseBuilt, 2) + ' of ' + sig(b.P, 2) + ' mSv/wk', state: b.ok ? 'good' : 'bad', stateLabel: b.ok ? 'meets limit' : 'exceeds limit' }); wb.tiles.appendChild(t); }
      BL.clear(tvbox);
      const tv = D.tv;
      tvbox.appendChild(h('div', { class: 'stack' }, tv.pri ? h('p', { class: 'small', text: 'Primary TVL1 ' + sig(tv.pri.t1) + ' cm, TVLe ' + sig(tv.pri.te) + ' cm. Source: ' + tv.pri.src + '.' }) : h('p', { class: 'small', text: D.warn[0] || '' }),
        tv.leak && tv.pri ? h('p', { class: 'small dim', id: 'shield-leaktvl', text: 'Leakage TVL ' + pairText(tv.leak) + ': ' + tv.leak.src + '. Scatter TVL ' + sig(tv.scat.t1) + ' cm: ' + tv.scat.src + '.' }) : null,
        st.mat !== 'concrete' ? h('p', { class: 'small dim', text: 'Steel and lead values: where a value is shown it is from this program\'s Monte Carlo or the paper named above. For lead, no tenth-value layer was read, so enter your own from the report you are working to.' }) : null));
      for (const b of D.bars) {
        const c = cells[b.id];
        c.req.textContent = b.des ? fix(b.tReq * 100, 1) + ' cm' : '–';
        if (ui[b.id + '_t']) ui[b.id + '_t'].placeholder = b.des ? fix(b.built, 2) : '';
        BL.clear(c.res); c.res.appendChild(b.des ? chip(b.ok, 'meets limit', 'exceeds limit') : h('span', { class: 'small dim', text: b.missing || (b.prim ? '' : 'enter a') }));
      }
    });
    // inputs inside the table are re-created on each refresh; keep the page usable by rebuilding only when structure changes
  };
  // The table above holds inputs that are rebuilt on every update, which would drop keyboard focus while typing. Make the update
  // for that table wait until the user leaves the field.
  const originalInp = inp;

  BUILD.primary = function (body) {
    const box = h('div', { class: 'stack' });
    body.appendChild(h('div', { class: 'stack' },
      h('p', { class: 'prose', html: 'The beam arrives at full strength along its axis, so the barrier has to cut the weekly dose behind it to the design limit. With W the weekly workload at 1 m from the target, U the share of the beam-on time the beam points at this wall, T the occupancy of the point of interest and d the distance from the target to that point, the transmission needed is <b>B = P d² / (W U T)</b>. The number of tenth-value layers is n = −log<sub>10</sub> B, and because the first tenth-value layer is thicker than the rest in a real spectrum, the thickness is <b>t = TVL<sub>1</sub> + (n − 1) TVL<sub>e</sub></b>.' }),
      box));
    const firstPrimary = () => { const b = design().bars.find(z => z.prim && z.des); return b ? b.tReq * 100 : NaN; };
    const pcPri = W3.predict({ id: 'shield-pred-primary', prompt: 'How thick (cm) must the first primary barrier be, for the material and beam on the plan page?', unit: 'cm', relative: true, tolerance: 0.1, format: v => fix(v, 0) },
      firstPrimary, (v, a) => { const m = W3.miss(v, a); W3.step('shielding-predict-primary', 1); W3.done('shielding-predict-primary', { stars: 1 + (m <= 0.25 ? 1 : 0) + (m <= 0.1 ? 1 : 0), value: a, unit: 'cm' }); });
    if (pcPri) body.appendChild(pcPri);
    refreshers.push(() => {
      BL.clear(box); const D = design();
      const rows = D.bars.filter(b => b.prim && b.des).map(b => [b.name, sig(b.des.d, 3) + ' m', sig(b.o.W, 4), b.o.U, b.T, b.P, exp3(b.des.B), sig(b.des.n, 3), fix(b.tReq * 100, 1) + ' cm', fix(b.width, 2) + ' m']);
      box.appendChild(rows.length ? tbl(['Barrier', 'd', 'W (Gy/wk)', 'U', 'T', 'P (mSv/wk)', 'B', 'n (TVLs)', 'Thickness', 'Width'], rows, ['', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n']) : h('p', { class: 'muted', text: 'Tick a barrier as primary on the plan page.' }));
      const a = D.bars.find(b => b.prim && b.des);
      if (a) {
        box.appendChild(BL.ui.panel('Laminated barrier: steel in place of part of the concrete', [h('p', { class: 'small', text: 'When space is short a slab of a denser material replaces some concrete. With ' + a.name.toLowerCase() + ' required n = ' + sig(a.des.n, 3) + ' tenth-value layers, enter how much concrete there is and the equilibrium tenth-value layer of the second material (steel at 6 MV from this program: 9.7 cm; at 10 MV from the paper: 10.5 cm).' }), lamBox(a)]));
      }
      box.appendChild(h('div', { class: 'callout warn' }, h('p', { class: 'small', html: '<b>Photoneutrons above 10 MV.</b> Above about 10 MV the beam also makes neutrons (the (x, n) reaction in the target, filter and collimators; IAEA handbook sect. 16.18.6). Concrete that is thick enough for the photons also stops these neutrons, but neutrons that scatter down the maze reach the door, and a laminate with a thick layer of lead or steel can itself make neutrons and capture gamma rays. A laminate is therefore not checked for neutrons here: see the maze page.' })));
      box.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>Limits.</b> The patient is not allowed for, which is conservative. Barrier width uses similar triangles from the target through the field edge and a margin you type. The slant thickness for a beam that crosses the wall obliquely is not calculated. Sources are shown on the plan page.' })));
    });
    function lamBox(a) {
      const wrap = h('div', { class: 'stack' }), c = h('input', { class: 'input num', id: 'shield-lam-c', type: 'text', value: String(fix(a.tReq * 100 - 40, 0)) }), te = h('input', { class: 'input num', id: 'shield-lam-te', type: 'text', value: '9.7' }), out = h('div');
      const go = () => {
        const D = design(), b = D.bars.find(z => z.id === a.id); if (!b || !b.des) return;
        const first = { t1: D.tv.pri.t1, te: D.tv.pri.te, t: num(c.value) }, r = S.laminate(b.des.n, first, { te: num(te.value) });
        BL.clear(out); out.appendChild(h('div', { class: 'ui-tiles' }, TILE('Concrete delivers', sig(r.nFirst, 3), 'TVLs'), TILE('Still needed', sig(r.left, 3), 'TVLs'), TILE('Second material', fix(r.t, 1), 'cm')));
      };
      c.addEventListener('input', go); te.addEventListener('input', go); go();
      wrap.appendChild(grid(h('div', { class: 'field' }, h('label', { 'for': 'shield-lam-c', text: 'Concrete in place' }), h('div', { class: 'input-unit' }, c, h('span', { text: 'cm' }))), h('div', { class: 'field' }, h('label', { 'for': 'shield-lam-te', text: 'Second material TVLe' }), h('div', { class: 'input-unit' }, te, h('span', { text: 'cm' })))));
      wrap.appendChild(out); return wrap;
    }
  };

  BUILD.secondary = function (body) {
    const box = h('div', { class: 'stack' });
    body.appendChild(h('div', { class: 'stack' }, h('p', { class: 'prose', html: 'A wall that the beam never points at still receives <b>head leakage</b> and <b>patient scatter</b>. Leakage is taken as 0.1% of the primary dose at 1 m (IAEA handbook sect. 16.18.4) and is present for every beam-on minute, so its workload is W<sub>L</sub> with the modulation factor, and U = 1. Each component is designed to the full limit, then the <b>two-source rule</b> applies: if the two thicknesses differ by less than one tenth-value layer, add one half-value layer to the thicker (sect. 16.18.5). Leakage: B = P d² / (10<sup>−3</sup> W<sub>L</sub> T). Scatter: B = P d<sub>sca</sub>² d<sub>sec</sub>² F<sub>0</sub> / (a F W U T), with F<sub>0</sub> = 400 cm² (sect. 16.18.3).' }), box));
    refreshers.push(() => {
      BL.clear(box); const D = design();
      const rows = D.bars.filter(b => !b.prim).map(b => b.des ? [b.name, sig(b.des.d, 3) + ' m', exp3(b.des.BL), sig(b.des.nl, 3), fix(b.des.tl * 100, 1), exp3(b.des.BS), sig(b.des.ns, 3), fix(b.des.ts * 100, 1), b.des.added > 0 ? '+' + fix(b.des.added * 100, 1) : 'none', fix(b.tReq * 100, 1)] : [b.name, '', '', '', '', '', '', '', '', b.missing || 'incomplete']);
      box.appendChild(tbl(['Barrier', 'd', 'B leak', 'n', 't leak (cm)', 'B scatter', 'n', 't scatter (cm)', 'HVL added (cm)', 'Required (cm)'], rows, ['', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n']));
      const t = D.tv; if (t.leak && t.leak.fallback) box.appendChild(h('div', { class: 'callout warn' }, h('p', { class: 'small', text: 'No leakage or scatter tenth-value layer was read for this material and energy, so the equilibrium primary value is used. That is conservative. Enter the values from your report in the override boxes.' })));
      box.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>Limits.</b> For leakage the distance is taken from the isocentre, as in the handbook example; the head is really about one SAD away, so a point near the head is under-estimated by this simplification at short range. The use factor of the scatter component is 1, which is the conservative choice. Scatter fractions are not tabulated here (see the plan page).' })));
    });
  };

  const mazeField = (k, label, unit) => inp(k, label, unit);
  BUILD.maze = function (body) {
    const res = h('div', { class: 'stack' });
    body.appendChild(h('div', { class: 'stack' },
      h('p', { class: 'prose', html: 'Radiation reaches the maze door only after it has scattered or leaked. This page adds four photon components at the door, each an inverse-square chain with a reflection or scatter coefficient. The coefficients <b>are not supplied</b>: enter the values from the report you are working to. The numbers shown in the example are teaching values chosen to show the size of each component, not data from a document.' }),
      h('div', { class: 'grid' },
        BL.ui.panel('1. Primary beam scattered from the wall', [grid(mazeField('m_U', 'Use factor U', ''), mazeField('m_dh', 'Source to wall point d_h', 'm'), mazeField('m_alpha1', 'Reflection coefficient α', ''), mazeField('m_A1', 'Wall area seen A', 'm²'), mazeField('m_dr1', 'Wall point to door d_r', 'm'))]),
        BL.ui.panel('2. Patient scatter, one reflection', [grid(mazeField('m_dp', 'Patient to wall point d_p', 'm'), mazeField('m_alpha2', 'Reflection coefficient α', ''), mazeField('m_A2', 'Wall area seen A', 'm²'), mazeField('m_dr2', 'Wall point to door d_r', 'm'))]),
        BL.ui.panel('3. Head leakage scattered from the wall', [grid(mazeField('m_dL', 'Head to wall point d_L', 'm'), mazeField('m_alpha3', 'Reflection coefficient α', ''), mazeField('m_A3', 'Wall area seen A', 'm²'), mazeField('m_dr3', 'Wall point to door d_r', 'm'))]),
        BL.ui.panel('4. Leakage through the inner maze wall', [grid(mazeField('m_dL4', 'Isocentre to door, through the wall', 'm'), mazeField('m_t4', 'Wall thickness', 'm'))])),
      BL.ui.panel('Neutrons and capture gamma rays (beams above 10 MV)', [
        h('p', { class: 'small', text: 'Neutron fluence at the inner maze point, the fall along the maze and the capture-gamma yield depend on the beam and the room, and the methods are given in IAEA SRS-47 and NCRP 151. Those reports were not opened for this page, so no value is supplied: enter the neutron dose equivalent at the inner maze point per gray of photon dose at the isocentre, the tenth-distance of the maze, and the capture-gamma dose as a fraction of the neutron dose. The preset “neutron” fills teaching values only. Leave H0 at 0 for a beam of 10 MV or less.' }),
        grid(inp('n_H0', 'Neutron dose equivalent at inner maze point per Gy at isocentre', 'mSv/Gy'), inp('n_L', 'Path from inner point to door', 'm'), inp('n_tvd', 'Tenth-distance along the maze', 'm'), inp('n_g', 'Capture gamma as a fraction of neutron dose', ''))]),
      BL.ui.panel('Door', [grid(inp('m_PD', 'Design limit at the door P', 'mSv/wk'), inp('m_TD', 'Occupancy at the door', ''), inp('m_tvlPb', 'Lead TVL for the photons', 'cm'), inp('m_tvlBpe', 'Neutron tenth-thickness of borated polyethylene', 'cm')), res])));
    refreshers.push(() => {
      BL.clear(res); const M = mazeCalc();
      res.appendChild(tbl(['Component', 'Form', 'Dose (mSv/week)'], M.maze.parts.map(p => [p.name, p.eq, sig(p.mSv, 3)]).concat([['Total photons at the door, before the door', '', sig(M.maze.total, 3)]]), ['', '', 'n']));
      if (M.neu) res.appendChild(h('div', { class: 'ui-tiles' }, TILE('Neutrons at the inner point', sig(M.neu.Hin, 3), 'mSv/wk'), TILE('Neutrons at the door', sig(M.neu.Hdoor, 3), 'mSv/wk'), TILE('Capture gamma at the door', sig(M.neu.Hgamma, 3), 'mSv/wk')));
      const d = M.door, P = num(st.m_PD) / (num(st.m_TD) || 1);
      res.appendChild(h('div', { class: 'ui-tiles' }, TILE('Photon transmission needed', exp3(d.Bpb), ''), TILE('Lead (photons and capture gamma)', isFinite(d.tPb) ? fix(d.tPb, 2) : 'enter TVL', isFinite(d.tPb) ? 'cm' : ''), M.neu ? TILE('Borated polyethylene', isFinite(d.tBpe) ? fix(d.tBpe, 1) : 'enter value', isFinite(d.tBpe) ? 'cm' : '') : null));
      res.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>Order of the layers.</b> From the room side: first <b>borated polyethylene</b>, which slows the neutrons down and captures them, then <b>lead</b>, which stops the photons and the capture gamma rays made in the polyethylene (IAEA handbook sect. 16.18.7 gives about 12 cm of borated polyethylene followed by about 2.5 cm of lead as typical). Reverse them and the lead sits where the neutrons are still fast, while the capture gamma rays made in the polyethylene meet no lead at all. A second maze leg or a longer maze can remove the need for a heavy door. P = ' + sig(P, 3) + ' mSv/week after occupancy.' })));
    });
  };

  BUILD.checks = function (body) {
    const box = h('div', { class: 'stack' });
    body.appendChild(h('div', { class: 'stack' }, h('p', { class: 'prose', html: 'A barrier can meet a <b>weekly</b> limit and still let through a high dose rate while the beam is on. The <b>instantaneous dose rate</b> (IDR) is the rate with the beam on and the gantry pointing at the point; the <b>time-averaged dose rate</b> (TADR) is the weekly dose spread over the hours the beam is on. Some regulators and reports set a limit on the IDR as well. The one in the box below is a value you set: the paper by Elashmawy 2025 applies 7.5 microSv/h for a flattened beam, quoting IPEM Report 75, and argues that this can overdesign a room. What applies to you is for your regulator to say.' }),
      grid(inp('idrLim', 'IDR criterion', 'µSv/h'), inp('rate', 'Dose rate at 1 m', 'Gy/min'), inp('hrs', 'Averaging time', 'h/week')), box,
      h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>Skyshine and ground-shine.</b> Radiation that leaves through a thin or open roof and scatters back to the ground some way off (skyshine) is not calculated on this page. It matters for rooms with a thin roof and occupied buildings nearby, and needs a method from the reports named above. Treat every roof result here as a point directly above the isocentre only.' }))));
    refreshers.push(() => {
      BL.clear(box); const D = design(), lim = num(st.idrLim);
      const rows = D.bars.filter(b => b.des).map(b => [b.name, fix(b.built * 100, 0) + ' cm', sig(b.doseBuilt, 3), sig(b.tadr, 3), sig(b.idr, 3), isFinite(lim) ? chip(b.idr <= lim, 'below criterion', 'above criterion') : '–']);
      box.appendChild(tbl(['Point', 'Built', 'Dose (mSv/week)', 'TADR (µSv/h)', 'IDR (µSv/h)', 'Against the criterion'], rows, ['', 'n', 'n', 'n', 'n', '']));
    });
  };

  // ---------- survey with a hidden gap ----------
  function rng(seed) { let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x2545f491) | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
  const wallLen = id => ({ W: num(st.dN) + num(st.dS) + 2 * 1, E: num(st.dN) + num(st.dS) + 2 * 1, N: num(st.dW) + num(st.dE) + 2 * 1, S: num(st.dW) + num(st.dE) + 2 * 1, C: num(st.dW) + num(st.dE) + 2 * 1 }[id]);
  S.surveyModel = function (seed, len, baseRate) {      // hidden fault: where, how wide, how much stronger
    const r = rng(seed);
    return { at: 0.15 * len + r() * 0.7 * len, width: 0.15 + r() * 0.2, factor: 15 + r() * 40, base: baseRate };
  };
  S.surveyReading = function (model, pos, noiseSeed) {
    const r = rng((noiseSeed | 0) * 7919 + Math.round(pos * 100)); r(); r();
    const g = Math.exp(-Math.pow((pos - model.at) / model.width, 2));
    return model.base * (1 + (model.factor - 1) * g) * (1 + 0.05 * (r() - 0.5) * 2);
  };
  BUILD.survey = function (body) {
    const box = h('div', { class: 'stack' }), tableBox = h('div');
    const wsel = pickList('sv_wall', 'Wall to survey', IDS.map(i => [i, NAMES[i]]), {});
    body.appendChild(h('div', { class: 'stack' }, h('p', { class: 'prose', html: 'After a bunker is built, the physicist surveys the outside of every barrier with a calibrated meter, beam on, gantry pointing at the wall. A void in the concrete, a gap round a duct or a missing block shows as a narrow rise in the reading. Here one wall of the finished room has a hidden gap. Walk the meter along the wall, press <b>Measure</b> and look for the rise. The background level is what the design predicts behind that wall at its built thickness.' }),
      grid(wsel, inp('sv_seed', 'Fault number (changes the hidden gap)', ''), h('div', { class: 'field' }, h('label', { 'for': 'shield-sv-pos', text: 'Meter position along the wall' }), h('input', { type: 'range', id: 'shield-sv-pos', min: 0, max: 100, value: String(st.sv_pos || 0), step: 1 })), h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', id: 'shield-sv-measure', text: 'Measure' }), h('button', { type: 'button', class: 'btn', id: 'shield-sv-clear', text: 'Clear readings' }), h('button', { type: 'button', class: 'btn quiet', id: 'shield-sv-reveal', text: 'Reveal the gap' }))),
      box, tableBox,
      h('p', { class: 'small dim', text: 'This is a simulation: the gap, its width and its strength come from the fault number, and the noise is a few per cent. A real survey also uses scatter-corrected readings, the meter\'s response to a pulsed beam and the neutron response above 10 MV.' })));
    const slider = body.querySelector('#shield-sv-pos');
    const pos = () => num(slider.value) / 100 * wallLen(st.sv_wall);
    const model = () => { const D = design(), b = D.bars.find(z => z.id === st.sv_wall); return S.surveyModel(num(st.sv_seed) || 1, wallLen(st.sv_wall), b && b.idr ? b.idr : 2); };
    const draw = () => {
      BL.clear(box); const m = model(), len = wallLen(st.sv_wall);
      box.appendChild(h('div', { class: 'ui-tiles' }, TILE('Position', fix(pos(), 2), 'm along the wall'), TILE('Meter now', sig(S.surveyReading(m, pos(), num(st.sv_seed) || 1), 3), 'µSv/h'), TILE('Background by design', sig(m.base, 3), 'µSv/h')));
      BL.clear(tableBox);
      const log = st.sv_log.filter(r => r.wall === st.sv_wall);
      const pts = log.map(r => [r.pos, r.val]).sort((a, b) => a[0] - b[0]);
      while (charts.length) { try { charts.pop().destroy(); } catch (e) { /* gone */ } }
      const ch = h('div'); tableBox.appendChild(ch);
      if (pts.length) { try { const c = new BL.Chart(ch, { aspect: 0.4, maxH: 260 }); c.set({ x: { label: 'Position along the wall', unit: 'm', min: 0, max: len }, y: { label: 'Dose rate', unit: 'µSv/h', min: 0 }, series: [{ name: 'Readings', color: '--s1', pts: pts, type: 'line' }], marks: st.sv_shown ? [{ x: m.at, label: 'gap' }] : [], label: 'Survey readings along the wall' }); charts.push(c); } catch (e) { /* chart not available */ } }
      if (!st.sv_shown) { const hits = log.filter(r => Math.abs(r.pos - m.at) <= m.width && r.val >= 3 * m.base); if (hits.length) W3.done('shielding-survey-gap', { stars: 1 + (log.length <= 8 ? 1 : 0) + (log.length <= 5 ? 1 : 0), value: log.length, unit: 'readings' }); else if (log.length) W3.prog('shielding-survey-gap', Math.min(0.8, log.length / 12)); }
      tableBox.appendChild(h('p', { class: 'small', text: st.sv_shown ? 'The gap is at ' + fix(m.at, 2) + ' m on the ' + NAMES[st.sv_wall].toLowerCase() + ', about ' + fix(m.width * 2, 2) + ' m wide, and lets through about ' + fix(m.factor, 0) + ' times the designed dose rate.' : log.length + ' readings on this wall.' }));
    };
    const charts = ui.charts = [];
    slider.addEventListener('input', () => { st.sv_pos = num(slider.value); draw(); });
    body.querySelector('#shield-sv-measure').addEventListener('click', () => { const m = model(); st.sv_log.push({ wall: st.sv_wall, pos: pos(), val: S.surveyReading(m, pos(), num(st.sv_seed) || 1) }); save(); draw(); });
    body.querySelector('#shield-sv-clear').addEventListener('click', () => { st.sv_log = []; st.sv_shown = false; save(); draw(); });
    body.querySelector('#shield-sv-reveal').addEventListener('click', () => { st.sv_shown = true; save(); draw(); });
    refreshers.push(draw);
  };

  // ---------- comparison with the Monte Carlo ----------
  let mcState = null;
  const MCMAT = { concrete: 'concrete', steel: 'iron', lead: 'lead' };
  function mcScene(mat, spec, t) {
    const hh = t > 30 ? 0.5 : 0.25, nx = Math.ceil((t + 14) / hh), ny = Math.round(25 / hh), xw = nx * hh;
    return { id: 'shieldmc', grid: [nx, ny, hh], world: { mirrorY: true }, ops: [['mat', MCMAT[mat], 5, 5 + t, 0, 25], ['mat', 'collector', xw - 1, xw, 0, 25]],
      source: { q: 0, spec: spec, E: 2, geom: 'parallel', y: 12.5, width: 25, x: 0.01 }, regions: [{ id: 3, name: 'beyond the barrier' }] };
  }
  S.mcTransmission = function (mat, spec, t, n, seedv) {
    // blocking run, for the tests: returns { share, rel }
    const bench = new BL.Bench(); bench.load(mcScene(mat, spec, t)); BL.B.seed(seedv || 5); BL.B.run(bench.W, bench.beams, n);
    const r = bench.regionReading(3); return { share: r.share, rel: r.rel, n: n };
  };
  BUILD.compare = function (body) {
    const out = h('div', { class: 'stack' }), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    const specs = Object.keys(BL.SPECTRA || {}).filter(k => /^mv\d+$/.test(k) || k === 'co60').map(k => [k, (BL.SPECTRA[k].name || k)]);
    const energyOf = { mv6: '6', mv10: '10', mv15: '15', mv18: '18', co60: 'co60' };
    const run = h('button', { type: 'button', class: 'btn primary', id: 'shield-mc-run', text: 'Run' }), stop = h('button', { type: 'button', class: 'btn', id: 'shield-mc-stop', text: 'Stop' });
    body.appendChild(h('div', { class: 'stack' }, h('p', { class: 'prose', html: 'The tenth-value layers above are measured or calculated for real spectra in real concrete. This page lets the program\'s own Monte Carlo do the same job for its <b>generic</b> beam spectrum: an infinitely wide beam on a slab, and a collector behind it that counts everything that arrives, scattered or not (broad-beam geometry). The transmission is the share of the beam energy that gets through, which stands in for the dose ratio. The run is split into small slices so the page stays responsive, and the uncertainty is the engine\'s own statistical estimate.' }),
      grid(pickList('mc_mat', 'Material', [['steel', 'Steel (iron in the engine)'], ['concrete', 'Concrete (2.3 g/cm³ in the engine)'], ['lead', 'Lead']], {}), pickList('mc_spec', 'Generic beam', specs, {}), inp('mc_t', 'Thickness', 'cm'), inp('mc_n', 'Histories', '')),
      h('div', { class: 'row' }, run, stop, h('div', { class: 'grow' }, bar)), out,
      h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>Reference run.</b> This program\'s earlier runs for 6 MV through steel gave transmissions of 9.67% at 10 cm, 0.864% at 20 cm and 0.080% at 30 cm, with tenth-value layers of 9.9 cm (first) and 9.7 cm (later). Run 6 MV, steel, 10 cm, 300 000 histories: the answer should agree within a statistical uncertainty of under 1%. <b>Limits.</b> The engine is a 2D slice with 3D directions, has no Rayleigh scattering or fluorescence, no photoneutrons, and its spectra are generic models, not any manufacturer\'s beam. Concrete is 2.3 g/cm³ here, against 2.35 in the published tables, and the published values include the spread of real compositions.' }))));
    const render = (res, running) => {
      BL.clear(out);
      const mat = st.mc_mat, t = num(st.mc_t), e = energyOf[st.mc_spec], tv = tvlTable(mat, e, st.set);
      const rows = [];
      if (res) rows.push(['Monte Carlo, ' + fmt.count(res.n) + ' histories' + (running ? ' so far' : ''), sig(res.share * 100, 3) + ' % ± ' + sig(res.share * 100 * res.rel, 2) + ' (1 sigma)', res.share > 0 ? 'n = ' + sig(-Math.log10(res.share), 3) + ' TVLs' : '–']);
      if (tv && isFinite(t)) { const B = S.transmission(t, tv.t1, tv.te); rows.push(['Tenth-value layer estimate (TVL1 ' + sig(tv.t1) + ', TVLe ' + sig(tv.te) + ' cm)', sig(B * 100, 3) + ' %', 'n = ' + sig(-Math.log10(B), 3) + ' TVLs']); }
      else rows.push(['Tenth-value layer estimate', 'no tabulated value for this material and beam', '']);
      out.appendChild(tbl(['Quantity', 'Transmission', 'In tenth-value layers'], rows));
      if (tv) out.appendChild(h('p', { class: 'small dim', text: 'TVL source: ' + tv.src + '.' }));
      if (res && tv && res.share > 0) { const B = S.transmission(t, tv.t1, tv.te); out.appendChild(h('p', { class: 'small', text: 'Monte Carlo over the tabulated estimate: ' + sig(res.share / B, 3) + '. The generic spectrum, the density and the geometry all differ from the tabulated measurements, so a ratio within tens of per cent is typical, and the ratio grows with thickness because any error in the tenth-value layer is multiplied.' })); }
    };
    const halt = () => { if (mcState) { mcState.stop = true; } };
    run.addEventListener('click', () => {
      halt();
      const mat = st.mc_mat, t = num(st.mc_t), n = Math.max(2000, Math.min(num(st.mc_n) || 300000, 3000000));
      if (!(t > 0) || t > 120) { BL.toast('Enter a thickness between 0 and 120 cm.'); return; }
      const bench = new BL.Bench(); bench.load(mcScene(mat, st.mc_spec, t)); BL.B.seed(5);
      const job = { stop: false, done: 0, bench: bench }; mcState = job;
      const slice = () => {
        if (job.stop || !alive) { return; }
        const t0 = performance.now();
        do { BL.B.run(bench.W, bench.beams, 250); job.done += 250; } while (performance.now() - t0 < 12 && job.done < n);
        const r = bench.regionReading(3); render({ share: r.share, rel: r.rel, n: job.done }, job.done < n);
        bar.firstChild.style.width = Math.min(100, 100 * job.done / n) + '%';
        if (job.done < n) job.raf = requestAnimationFrame(slice);
      };
      slice();
    });
    stop.addEventListener('click', halt);
    refreshers.push(() => { if (!mcState) render(null, false); });
    stopMC = halt;
  };

  // ---------- other rooms ----------
  BUILD.rooms0 = function (body) {
    const hd = h('div', { class: 'stack' }), ct = h('div', { class: 'stack' }), kv = h('div', { class: 'stack' });
    body.appendChild(h('div', { class: 'stack' }, limitsLine(),
      BL.ui.panel('HDR brachytherapy room (iridium-192): every wall is a primary barrier', [
        h('p', { class: 'small', html: 'The source can be anywhere in the room, so U = 1 for every wall and the patient\'s attenuation is ignored. The workload is the source activity times the air-kerma-rate constant times the beam-on time. The defaults are those of the IAEA handbook worked example (sect. 16.19): 370 GBq, 10 patients a day, 5 days a week, 10 minutes each, and 111 mGy m²/(GBq h) for iridium-192. Enter the tenth-value layer of your wall material for iridium-192 from your report: none was read for this page.' }),
        grid(inp('h_act', 'Source activity', 'GBq'), inp('h_gam', 'Air-kerma-rate constant', 'mGy m²/(GBq h)'), inp('h_pts', 'Patients per day', ''), inp('h_days', 'Days per week', ''), inp('h_min', 'Source out per patient', 'min')),
        grid(inp('h_d', 'Distance from source to point', 'm'), inp('h_P', 'Design limit P', 'mSv/wk'), inp('h_T', 'Occupancy T', ''), inp('h_tvl', 'Tenth-value layer', 'cm')), hd]),
      BL.ui.panel('CT simulator: scatter air kerma per scan', [
        h('p', { class: 'small', text: 'A published, cited method for the scatter and leakage from a CT scanner was not read for this page, so the worksheet only does the arithmetic: you supply the scatter air kerma at 1 m for one scan (or one patient) from the method you are following, and the number of scans per week; the page gives the unshielded dose at your distance, the transmission needed and the thickness for a tenth-value layer you enter.' }),
        grid(inp('c_scans', 'Scans per week', ''), inp('c_k1', 'Scatter air kerma at 1 m per scan', 'mGy'), inp('c_d', 'Distance to the point', 'm'), inp('c_P', 'Design limit P', 'mSv/wk'), inp('c_T', 'Occupancy T', ''), inp('c_tvl', 'Tenth-value layer', 'cm')), ct]),
      BL.ui.panel('Kilovoltage room', [
        h('p', { class: 'small', text: 'For an orthovoltage or superficial unit the barrier is designed the same way from the weekly air kerma at 1 m. Enter the unshielded weekly air kerma at 1 m (from the tube output, the current-time product per week and the field you use), the use factor and the tenth-value layer of your material at your tube potential. No kilovoltage attenuation data were read for this page.' }),
        grid(inp('k_K1', 'Weekly air kerma at 1 m', 'mGy'), inp('k_U', 'Use factor U', ''), inp('k_d', 'Distance to the point', 'm'), inp('k_P', 'Design limit P', 'mSv/wk'), inp('k_T', 'Occupancy T', ''), inp('k_tvl', 'Tenth-value layer', 'cm')), kv])));
    refreshers.push(() => {
      BL.clear(hd); BL.clear(ct); BL.clear(kv);
      const H = S.hdr({ activity: num(st.h_act), gamma: num(st.h_gam), pts: num(st.h_pts), days: num(st.h_days), minutes: num(st.h_min), d: num(st.h_d), P: num(st.h_P), T: num(st.h_T), tvl: num(st.h_tvl) });
      hd.appendChild(h('div', { class: 'ui-tiles' }, TILE('Source out per week', sig(H.hours, 3), 'h'), TILE('Workload W', exp3(H.W), 'mGy m²/wk'), TILE('Transmission B = P d² / (W T)', exp3(H.B), ''), TILE('Tenth-value layers', sig(H.n, 3), ''), TILE('Thickness', isFinite(H.t) ? fix(H.t, 1) : 'enter TVL', isFinite(H.t) ? 'cm' : '')));
      const gen = (o, box, label) => {
        if (!(num(o.K1) > 0)) { box.appendChild(h('p', { class: 'small dim', text: 'Enter the air kerma above to see the result.' })); return; }
        const r = S.generic({ P: num(o.P), d: num(o.d), K1: num(o.K1), U: num(o.U), T: num(o.T), tvl: num(o.tvl) });
        box.appendChild(h('div', { class: 'ui-tiles' }, TILE('Unshielded at the point', sig(r.unshielded, 3), 'mGy/wk'), TILE('Transmission needed', exp3(r.B), ''), TILE('Tenth-value layers', sig(r.n, 3), ''), TILE('Thickness', isFinite(r.t) ? fix(r.t, 1) : 'enter TVL', isFinite(r.t) ? 'cm' : '')));
      };
      gen({ K1: num(st.c_scans) * num(st.c_k1), P: st.c_P, d: st.c_d, U: 1, T: st.c_T, tvl: st.c_tvl }, ct);
      gen({ K1: st.k_K1, P: st.k_P, d: st.k_d, U: st.k_U, T: st.k_T, tvl: st.k_tvl }, kv);
    });
  };

  BUILD.rooms = function (body, wb) {
    BUILD.rooms0(body, wb);
    const imOut = h('div', { class: 'stack' }), nmOut = h('div', { class: 'stack' });
    body.appendChild(h('div', { class: 'stack' },
      BL.ui.panel('Imaging room: radiography or fluoroscopy (teaching worksheet)', [
        h('p', { class: 'small', html: 'The weekly air kerma at 1 m has two parts: the <b>primary</b> beam that reaches a wall (reduced by the image receptor and grid, factor below) and the <b>secondary</b> radiation (scatter from the patient plus tube leakage). A wall the beam strikes gets both; any other wall only the secondary part. The barrier is B = P d² ÷ (K<sub>1</sub> U T), as for every room on this page. The pre-filled numbers are <b>teaching values</b>, not measured or published ones: replace the air kerma per patient and the tenth-value layer with the values from the method you follow (for example the report for diagnostic x-ray facilities, or your regulator\'s guide) and from your own tube output.' }),
        grid(inp('im_n', 'Patients per week', ''), inp('im_Kp', 'Primary air kerma at 1 m per patient', 'mGy'), inp('im_tr', 'Receptor and grid transmission', '×'), inp('im_Ks', 'Scatter and leakage air kerma at 1 m per patient', 'mGy')),
        grid(inp('im_dP', 'Distance to the wall the beam strikes', 'm'), inp('im_dS', 'Distance to a wall it never strikes', 'm'), inp('im_U', 'Use factor U of the struck wall', ''), inp('im_P', 'Design limit P', 'mSv/wk'), inp('im_T', 'Occupancy T', ''), inp('im_tvl', 'Tenth-value layer at your tube voltage', 'cm')), imOut]),
      BL.ui.panel('Nuclear medicine room: a patient who stays for a while (teaching worksheet)', [
        h('p', { class: 'small', html: 'A patient who has been given activity A<sub>0</sub> is a source that decays as 2<sup>−t/T<sub>½</sub></sup> (physical decay only: no excretion, which is conservative). Over a stay of <i>s</i> hours the air kerma at 1 m is A<sub>0</sub> Γ (T<sub>½</sub> ÷ ln 2)(1 − 2<sup>−s/T<sub>½</sub></sup>), with Γ the air-kerma-rate constant in µGy m² MBq<sup>−1</sup> h<sup>−1</sup>. The values pre-filled are <b>typical teaching values for technetium-99m</b> (half-life 6.01 h; Γ about 0.018, not read from a document here): take Γ and the tenth-value layer from the reference you work to. Self-absorption in the patient is not allowed for unless you enter a factor below 1.' }),
        grid(inp('nm_A', 'Administered activity', 'MBq'), inp('nm_g', 'Air-kerma-rate constant Γ', 'µGy m²/(MBq h)'), inp('nm_th', 'Physical half-life', 'h'), inp('nm_stay', 'Time the patient spends in the room', 'h'), inp('nm_at', 'Self-absorption factor', '×')),
        grid(inp('nm_pts', 'Patients per week', ''), inp('nm_d', 'Distance to the point', 'm'), inp('nm_P', 'Design limit P', 'mSv/wk'), inp('nm_T', 'Occupancy T', ''), inp('nm_tvl', 'Tenth-value layer', 'cm')), nmOut])));
    refreshers.push(() => {
      BL.clear(imOut); BL.clear(nmOut);
      const I = S.imagingRoom({ patients: num(st.im_n), Kp: num(st.im_Kp), tr: num(st.im_tr), Ks: num(st.im_Ks), dP: num(st.im_dP), dS: num(st.im_dS), U: num(st.im_U), P: num(st.im_P), T: num(st.im_T), tvl: num(st.im_tvl) });
      imOut.appendChild(h('div', { class: 'ui-tiles' }, TILE('Wall the beam strikes: unshielded', sig(I.struck.unshielded, 3), 'mGy/wk', 'shield-im-u'), TILE('Wall the beam strikes: barrier', isFinite(I.struck.t) ? fix(I.struck.t, 2) : 'enter TVL', isFinite(I.struck.t) ? 'cm' : '', 'shield-im-tp'),
        TILE('Other wall: unshielded', sig(I.secondary.unshielded, 3), 'mGy/wk', 'shield-im-us'), TILE('Other wall: barrier', isFinite(I.secondary.t) ? fix(I.secondary.t, 2) : 'enter TVL', isFinite(I.secondary.t) ? 'cm' : '', 'shield-im-ts')));
      imOut.appendChild(tbl(['Wall', 'Unshielded, mGy/wk', 'Transmission B', 'Tenth-value layers', 'Barrier, cm'], [['Struck wall (primary and secondary)', sig(I.struck.unshielded, 3), exp3(I.struck.B), sig(I.struck.n, 3), isFinite(I.struck.t) ? fix(I.struck.t, 2) : '–'], ['Struck wall, primary part only', sig(I.primary.unshielded, 3), exp3(I.primary.B), sig(I.primary.n, 3), isFinite(I.primary.t) ? fix(I.primary.t, 2) : '–'], ['Wall not struck (secondary)', sig(I.secondary.unshielded, 3), exp3(I.secondary.B), sig(I.secondary.n, 3), isFinite(I.secondary.t) ? fix(I.secondary.t, 2) : '–']], ['', 'n', 'n', 'n', 'n']));
      imOut.appendChild(h('p', { class: 'small dim', text: 'Air kerma of 1 mGy is taken as 1 mSv, which is conservative at diagnostic energies. The tenth-value layer is taken as constant: at diagnostic energies it grows with thickness, so use the transmission curve for your voltage when you design for real.' }));
      const N = S.nucmedRoom({ A0: num(st.nm_A), gamma: num(st.nm_g), Thalf: num(st.nm_th), stay: num(st.nm_stay), attn: num(st.nm_at), patients: num(st.nm_pts), d: num(st.nm_d), P: num(st.nm_P), T: num(st.nm_T), tvl: num(st.nm_tvl) });
      nmOut.appendChild(h('div', { class: 'ui-tiles' }, TILE('Time-integrated factor', sig(N.integ, 3), 'h', 'shield-nm-int'), TILE('Air kerma at 1 m per patient', sig(N.Kpat, 3), 'mGy', 'shield-nm-k'), TILE('Weekly, unshielded at the point', sig(N.unshielded, 3), 'mGy/wk', 'shield-nm-u'),
        TILE('Transmission needed', exp3(N.B), '', 'shield-nm-b'), TILE('Barrier', isFinite(N.t) ? fix(N.t, 2) : (N.B >= 1 ? 'none needed' : 'enter TVL'), isFinite(N.t) ? 'cm' : '', 'shield-nm-t')));
    });
  };

  BUILD.report = function (body) {
    const pre = h('pre', { id: 'shield-report', class: 'well', style: 'white-space:pre-wrap;font-family:var(--font-m);font-size:calc(12.5px * var(--ts));overflow-x:auto' });
    body.appendChild(h('div', { class: 'stack' }, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', id: 'shield-copy', text: 'Copy the report', on: { click: () => BL.copy(S.report(), 'Report copied') } }),
      h('button', { type: 'button', class: 'btn', id: 'shield-load', text: 'Load the worked example', on: { click: () => { load('example'); } } }),
      h('button', { type: 'button', class: 'btn', id: 'shield-blank', text: 'Start a blank design', on: { click: () => { blank(); } } })), pre));
    refreshers.push(() => { pre.textContent = S.report(); });
  };

  // ---------- my survey readings (own data) ----------
  const SURVEY_KEY = 'shield-survey';
  let svRows = [];
  function takeSurvey(res) {
    const m = res && res.map; if (!m || !m.point || !m.reading) return [];
    return m.point.values.map((p, i) => ({ point: String(p), reading: m.reading.values[i], rate: m.rate ? m.rate.values[i] : NaN, hours: m.hours ? m.hours.values[i] : NaN, cond: m.cond ? String(m.cond.values[i] || '') : '' })).filter(r => typeof r.reading === 'number' && isFinite(r.reading));
  }
  function surveySample() {
    const D = design(), f = { W: 0.55, E: 0.8, N: 1.1, S: 3.4, C: 0.45 }, rows = [];
    for (const id of IDS) { const b = D.bars.find(z => z.id === id); const base = b && isFinite(b.idr) && b.idr > 0 ? b.idr : 2; rows.push([id === 'S' ? 'South wall, 2.4 m from the door' : NAMES[id], +(base * f[id]).toPrecision(3), (num(st.rate) || 6), id === 'W' || id === 'E' ? 'gantry ' + (id === 'W' ? 90 : 270) + ', 40 x 40, 6 MV' : 'gantry 0, 40 x 40, 6 MV']); }
    return { kind: 'table', name: 'Sample survey (synthetic)', columns: [{ name: 'Point', unit: '' }, { name: 'Reading', unit: 'µSv/h' }, { name: 'Dose rate', unit: 'Gy/min' }, { name: 'Conditions', unit: '' }], rows: rows, meta: { format: 'sample', delimiter: 'none', header: true }, fromSample: true };
  }
  BL.shielding.surveySample = surveySample; BL.shielding.takeSurvey = takeSurvey;
  BL.shielding.setSurvey = rows => { svRows = rows; refreshers.forEach(f => f()); };
  BUILD.mysurvey = function (body, wb) {
    wb.tiles.style.display = '';
    const held = BL.importer.recall(SURVEY_KEY); if (held && !svRows.length) svRows = held.rows2 || takeSurvey(held);
    const out = h('div', { class: 'stack' }), chartBox2 = h('div');
    const ctl = h('div', { class: 'stack' }), status = h('p', { class: 'small muted', id: 'shield-sv2-status' });
    ctl.appendChild(h('div', { class: 'row' }, BL.ui.button({ id: 'shield-sv2-load', label: 'Load my readings', icon: 'download', kind: 'primary', onClick: () => {
      BL.importer.open({ accept: ['table'], title: 'Your survey readings', help: 'One row per point of interest: its name (W, E, N, S, C or west, east, north, south, roof) and the meter reading. A dose-rate column (Gy/min at 1 m while you measured) and a conditions column are optional. Use room and equipment details only: no names or patient numbers.', sample: surveySample,
        columns: [{ id: 'point', label: 'Point of interest', match: /point|loc|wall|name|pos/i, index: 0 }, { id: 'reading', label: 'Meter reading', match: /read|rate|dose|sv/i, index: 1, units: [['µSv/h', 1], ['nSv/h', 0.001], ['mSv/h', 1000]] },
          { id: 'rate', label: 'Linac dose rate while measuring', required: false, match: /gy|rate.*min|mu|output/i, units: [['Gy/min', 1], ['cGy/min', 0.01]] }, { id: 'cond', label: 'Conditions', required: false, match: /cond|gantry|angle|note|field/i }, { id: 'hours', label: 'Beam-on hours per week at this point', required: false, match: /hour|h\/wk|time/i }],
        onData: res => { svRows = takeSurvey(res); res.rows2 = svRows; BL.importer.remember(SURVEY_KEY, res, res.keep ? true : undefined); if (res.fromSample) { st.tab = 'mysurvey'; } refresh(); } });
    } }), BL.importer.clearButton(SURVEY_KEY, () => { svRows = []; refresh(); })));
    ctl.appendChild(status); ctl.appendChild(BL.importer.privacyNote());
    ctl.appendChild(h('p', { class: 'small muted', text: 'The design above (Plan and inputs) gives the predicted dose rate behind each wall at the dose rate you set there. Your readings are scaled to that dose rate if you give the dose rate you measured at.' }));
    wb.rail.appendChild(BL.ui.group('Your survey readings', [ctl]));
    wb.rail.appendChild(BL.ui.group('Weekly dose conversion', [grid(inp('rate', 'Dose rate the design assumes', 'Gy/min')), h('p', { class: 'small muted', id: 'shield-sv2-hours', text: '' }), h('p', { class: 'small muted', text: 'Weekly dose at a point = reading, scaled to the design dose rate, times the beam-on hours that point sees. The beam-on time is the weekly workload divided by the dose rate (for a primary wall, times its use factor of 0.25 as in the design; for a secondary wall, the leakage workload). Occupancy then multiplies it before it meets the limit P. Give a Beam-on hours column to use your own.' })]));
    body.appendChild(BL.ui.panel('Your readings against the design', [out], { span: 'all', id: 'shield-sv2-panel' }));
    body.appendChild(BL.ui.panel('Measured and predicted dose rate behind each barrier', [chartBox2], { span: 'all', id: 'shield-sv2-chart' }));
    body.appendChild(BL.ui.panel('What this comparison assumes', [h('ul', { class: 'prose small' },
      h('li', { text: 'The reading is a dose-equivalent rate in µSv per hour (nSv and mSv per hour are converted) taken behind the barrier with the beam on and the gantry pointing at it (for a secondary wall, any gantry angle with the maximum field).' }),
      h('li', { text: 'The prediction is the instantaneous dose rate from the Dose rates tab for the barrier as built (or the thickness you entered), at the dose rate you set. If you give the dose rate you measured at, the reading is scaled in proportion.' }),
      h('li', { text: 'A ratio above 1 means more than predicted. The flag at 1.5 is a teaching value, not a regulatory criterion: survey meters, pulsed beams, scatter and conservatism in the design all move it, so investigate and repeat rather than conclude.' }),
      h('li', { text: 'The weekly dose uses the hours and use factor shown, and is compared with the design limit P after multiplying by the occupancy T from the design table. Your regulator sets P and T, not this page.' }))], { span: 'all' }));
    const charts2 = [];
    function refresh() { for (const f of refreshers) { try { f(); } catch (e) { console.error(e); } } }
    refreshers.push(() => {
      const D = design(), rate = num(st.rate) || 0, rows = S.surveyOwn(svRows, D.bars, { rate: rate, hPrim: rate > 0 ? D.wl.Wiso * 0.25 / (rate * 60) : 0, hSec: rate > 0 ? D.wl.WL / (rate * 60) : 0 });
      BL.shielding.last = { rows: rows, hPrim: rate > 0 ? D.wl.Wiso * 0.25 / (rate * 60) : 0, hSec: rate > 0 ? D.wl.WL / (rate * 60) : 0 };
      { const hp = BL.$('shield-sv2-hours'); if (hp) hp.textContent = rate > 0 ? 'With these inputs: beam-on ' + fix(D.wl.Wiso / (rate * 60), 2) + ' h per week in all, so ' + fix(D.wl.Wiso * 0.25 / (rate * 60), 2) + ' h toward a primary wall and ' + fix(D.wl.WL / (rate * 60), 2) + ' h for a secondary wall.' : ''; }
      status.textContent = rows.length ? 'Your survey: ' + rows.length + ' readings' + (held && held.name ? ' from ' + held.name : '') + '.' : 'No readings loaded yet. Load your own, or the sample.';
      BL.clear(wb.tiles);
      const nm = rows.filter(r => r.meets === true).length, nb = rows.filter(r => r.meets === false).length, hi = rows.filter(r => r.high).length, worst = rows.reduce((a, r) => (isFinite(r.ratio) && r.ratio > a ? r.ratio : a), 0);
      wb.tiles.appendChild(BL.ui.tile({ id: 'shield-sv2-n', label: 'Points surveyed', value: rows.length }));
      wb.tiles.appendChild(BL.ui.tile({ id: 'shield-sv2-meet', label: 'Meet the weekly limit', value: nm, unit: 'of ' + rows.filter(r => r.meets !== null).length, state: nb ? 'bad' : rows.length ? 'good' : '', stateLabel: nb ? nb + ' exceed' : 'all meet' }));
      wb.tiles.appendChild(BL.ui.tile({ id: 'shield-sv2-high', label: 'Above 1.5 × predicted', value: hi, state: hi ? 'warn' : rows.length ? 'good' : '', stateLabel: hi ? 'investigate' : 'none' }));
      wb.tiles.appendChild(BL.ui.tile({ id: 'shield-sv2-worst', label: 'Largest measured ÷ predicted', value: worst ? fix(worst, 2) : '–' }));
      BL.clear(out);
      if (!rows.length) out.appendChild(h('p', { class: 'muted', text: 'Nothing to compare yet.' }));
      else out.appendChild(tbl(['Point', 'Barrier', 'Reading, µSv/h', 'Scaled, µSv/h', 'Predicted, µSv/h', 'Measured ÷ predicted', 'Weekly dose, mSv', 'T × weekly, mSv', 'Limit P, mSv/wk', 'Result'],
        rows.map(r => [r.point + (r.cond ? ' (' + r.cond + ')' : ''), r.id ? NAMES[r.id] : 'not recognised', sig(r.reading, 3), sig(r.scaled, 3), isFinite(r.pred) ? sig(r.pred, 3) : '–', isFinite(r.ratio) ? fix(r.ratio, 2) : '–', sig(r.weekly, 3), sig(r.weeklyT, 3), isFinite(r.P) ? sig(r.P, 3) : '–',
          r.meets === null ? h('span', { class: 'small dim', text: 'no limit for this point' }) : BL.ui.badge(r.meets ? (r.high ? 'meets limit, above design' : 'meets limit') : 'exceeds limit', r.meets ? (r.high ? 'warn' : 'good') : 'bad')]), ['', '', 'n', 'n', 'n', 'n', 'n', 'n', 'n', '']));
      while (charts2.length) { try { charts2.pop().destroy(); } catch (e) { /* gone */ } }
      BL.clear(chartBox2);
      const ids = rows.filter(r => r.id).map(r => r.id);
      if (ids.length) {
        const c = new BL.Chart(chartBox2, { aspect: 0.4, maxH: 280, minH: 200 }); charts2.push(c);
        const xs = rows.filter(r => r.id).map((r, i) => i + 1);
        c.set({ x: { label: 'point (' + rows.filter(r => r.id).map((r, i) => (i + 1) + ' = ' + r.id).join(', ') + ')', min: 0.5, max: xs.length + 0.5 }, y: { label: 'dose rate', unit: 'µSv/h', min: 0 },
          series: [{ name: 'your readings (scaled)', color: '--s1', markers: 'circle', width: 0.001, pts: rows.filter(r => r.id).map((r, i) => [i + 1, r.scaled]) }, { name: 'predicted by the design', color: '--s2', markers: 'diamond', width: 0.001, pts: rows.filter(r => r.id && isFinite(r.pred)).map(r => [rows.filter(z => z.id).indexOf(r) + 1, r.pred]) }],
          legendAlways: true, label: 'Measured and predicted dose rate at each point', empty: 'Load readings to see them here.' });
      }
    });
    if (ui.charts) ui.charts.push({ destroy() { while (charts2.length) { try { charts2.pop().destroy(); } catch (e) { /* gone */ } } } });
  };

  // ---------- the page ----------
  let WB = null, TABSEL = null, bodyEl = null, tryEl = null;
  function show(t) {
    if (!BUILD[t]) t = 'plan';
    st.tab = t; save();
    if (TABSEL) TABSEL.value = t;
    build();
  }
  function build() {
    if (stopMC) stopMC();
    if (tryEl) tryEl.say(TRY[st.tab] || '');
    refreshers = []; ui = { charts: ui.charts || [] };
    for (const k of ['rail', 'stage', 'toolbar', 'tiles', 'panels']) BL.clear(WB[k]);
    WB.stageEl.style.display = 'none'; WB.tiles.style.display = 'none';
    BUILD[st.tab](WB.panels, WB);
    update();
  }
  function load(id) {
    setDefaults();
    Object.assign(st, JSON.parse(JSON.stringify(PRESET[id] || {})));
    if (!Array.isArray(st.sv_log)) st.sv_log = [];
    save(); if (TABSEL) TABSEL.value = st.tab; build();
  }
  function blank() {
    setDefaults(); Object.assign(st, { tab: st.tab, pts: '', dpp: '', days: 5, N_a: '', S_a: '', W_P: '', E_P: '', N_P: '', S_P: '', C_P: '', W_T: '', E_T: '', N_T: '', S_T: '', C_T: '' });
    save(); build();
  }
  BL.views.shielding = {
    enter(r, arg) {
      alive = true; root = r;
      setDefaults();
      try { Object.assign(st, BL.store.get('shielding', {})); } catch (e) { /* none saved */ }
      if (!Array.isArray(st.sv_log)) st.sv_log = [];
      if (!BUILD[st.tab]) st.tab = 'plan';
      WB = BL.ui.workbench({ id: 'shield', eyebrow: 'Radiation protection', title: 'Shielding design', stage: 'surface', stageTitle: 'Plan view',
        purpose: 'Design the barriers, maze and door of a linac bunker the way a physicist does, work through the imaging and nuclear medicine rooms, check the result against dose rates, compare your own survey readings with the design, and test the tenth-value layers against this program\'s own Monte Carlo.',
        presets: { view: 'shielding', current: arg, restores: true, state: () => JSON.stringify(Object.assign({}, st, { tab: '', sv_log: '', sv_shown: '', sv_pos: '' }), (k, v) => (typeof v === 'string' && v.trim() && isFinite(v) ? +v : v)) },      // which tab is open and what was measured is no change; a typed box keeps its number as text
        limits: 'A teaching calculator that follows the method in the IAEA handbook (Podgorsak 2005, chapter 16) and the structure of IAEA SRS-47 and NCRP 151. Those two reports were not opened for this page (NCRP 151 values are as reproduced in the documents named), so tenth-value layers, scatter fractions and reflection coefficients come from the sources named beside each number, or are values you enter. Limits and occupancy are set by your regulator. Not for use in a real design.',
        about: [h('p', { text: 'Barriers are designed to the weekly limit P with the workload, use and occupancy you enter, then checked as instantaneous dose rates. The plan is drawn to scale from the distances you type. The imaging and nuclear medicine worksheets do the arithmetic only: the air kerma per patient and the tenth-value layer come from the method you follow, or are clearly marked teaching values. Survey readings you load are compared with the design in the same units, and stay in this browser.' })] });
      BL.calmL2.setup(WB, { fold: { open: ['Workload'] }, announce: true });   // the workload is set before the first run, with the beam and material
      r.appendChild(WB.root);
      bodyEl = WB.panels;
      TABSEL = BL.ui.tabs({ id: 'shield-tab', label: 'Shielding pages', items: TABS.map(t => [t[0], t[1]]), value: st.tab, onChange: v => show(v) });
      tryEl = BL.calmL2.line('shield-try');
      WB.root.insertBefore(TABSEL, WB.root.querySelector('.wb-body')); WB.root.insertBefore(tryEl, WB.root.querySelector('.wb-body'));
      W3.add(MISSIONS);
      if (arg && PRESET[arg]) load(arg); else build();
    },
    leave() { alive = false; if (stopMC) stopMC(); if (ui.charts) for (const c of ui.charts) { try { c.destroy(); } catch (e) { /* gone */ } } refreshers = []; mcState = null; WB = null; TABSEL = null; tryEl = null; svRows = []; },
  };
})();
