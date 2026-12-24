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

  // ---------- references added here (the others are in src/content/00_refs.js) ----------
  BL.addRefs({
    mcdermott2022: { kind: 'paper', free: true, cite: 'McDermott P N et al. (2022). Uncertainties in linac primary barrier transmission values. Journal of Applied Clinical Medical Physics 23(4), e13574.', checked: true },
    elashmawy2025: { kind: 'paper', free: true, cite: 'Elashmawy M M (2025). Shielding design calculations for a radiotherapy vault of a 6 and 10-megavoltage medical linear accelerator operating with or without a flattening filter. Advances in Radiotherapy and Nuclear Medicine 3(2), 39–51. doi:10.36922/ARNM025070007.', checked: true },
    vu2007: { kind: 'report', free: true, cite: 'Vu H T (2007). Overview, basis and revision of NCRP Report 151. AAPM Midwest Chapter fall meeting, 3 November 2007 (slides).', checked: true },
    biggs2014: { kind: 'report', free: true, cite: 'Biggs P J (2014). Basic principles of radiation therapy shielding design (slides). AAPM Physics Review, 19 July 2014.', checked: true },
    martin2008: { kind: 'report', free: true, cite: 'Martin M C (2008). Shielding design methods for radiation oncology departments (slides). ACMP 25th annual meeting, Seattle, 4 May 2008.', checked: true },
    ipem75: { kind: 'report', cite: 'Institute of Physics and Engineering in Medicine (2000). The design of radiotherapy treatment room facilities. IPEM Report 75. (Seen here only as quoted by Elashmawy 2025.)', checked: false },
  });
  const SRC = {
    pod: 'Podgorsak (ed.) 2005, IAEA handbook, sect. 16.17 to 16.19',
    srs: 'IAEA Safety Reports Series No. 47 (2006), Table 4 (one layer for each energy, for large attenuation)',
    ncrpP: 'NCRP 151, Table B.2, as reproduced in Martin 2008, page 59',
    leakN: 'NCRP 151, Table B.7 (leakage at 90 degrees), as reproduced in Martin 2008, page 74, and in Biggs 2014, slide "Tenth value layers"; concrete of 2350 kg/m³; NCRP 151 itself was not opened for this page',
    for24: '; its 25 MV row is used for 24 MV',
    scat: 'IAEA Safety Reports Series No. 47 (2006), Table 11 (first layer for a scattering angle of 30 degrees)',
  };

  // ---------- data: tenth-value layers in cm ----------
  // Set 'iaea': IAEA Safety Reports Series No. 47 (2006), Table 4, page 45, read on the page image on 24 Dec 2026: one layer for each energy,
  // "approximate values based on large attenuation"; leakage at 90 degrees in concrete, "secondary beam" in steel and lead. Densities 2.35,
  // 7.8 and 11.36 g/cm3. The order is that of ENERGIES.
  const SRS_E = ['co60', '4', '6', '10', '15', '18', '20', '24'], SRS = {
    concrete: { pri: [21.8, 29.0, 34.3, 38.9, 43.2, 44.5, 45.7, 47.0], leak: [21.8, 25.4, 27.9, 30.5, 33.0, 33.0, 34.3, 35.6] },
    steel: { pri: [7.1, 9.1, 9.8, 10.5, 10.8, 11.1, 11.1, 10.7], leak: [6.9, 7.9, 8.0, 8.5, 8.7, 8.7, 8.8, 8.9] },
    lead: { pri: [4.1, 5.3, 5.5, 5.6, 5.7, 5.6, 5.5, 5.2], leak: [4.0, 4.7, 4.5, 4.6, 4.7, 4.7, 4.9, 5.1] },
  };
  // Set 'ncrp': NCRP 151, [first, equilibrium], as reproduced in Martin 2008: primary (Table B.2) on page 59, leakage in concrete (Table B.7) on
  // page 74. Biggs 2014, slide "Tenth value layers", prints the same values up to 20 MV. NCRP 151 itself was
  // not read. The rows end at 25 MV; that row is used for 24 MV. There is no Co-60 in it, and no leakage layer for steel or lead (Martin 2008,
  // page 74): there the value of the other set is taken, and the source says so.
  const NCRP = {
    concrete: { '4': [35, 30], '6': [37, 33], '10': [41, 37], '15': [44, 41], '18': [45, 43], '20': [46, 44], '24': [49, 46] },
    steel: { '4': [9.9, 9.9], '6': [10, 10], '10': [11, 11], '15': [11, 11], '18': [11, 11], '20': [11, 11], '24': [11, 11] },
    lead: { '4': [5.7, 5.7], '6': [5.7, 5.7], '10': [5.7, 5.7], '15': [5.7, 5.7], '18': [5.7, 5.7], '20': [5.7, 5.7], '24': [5.7, 5.7] },
  };
  const NCRP_LEAK = { '4': [33, 28], '6': [34, 29], '10': [35, 31], '15': [36, 33], '18': [36, 34], '20': [36, 34], '24': [37, 35] };
  // Patient scatter at 30 degrees in concrete: SRS-47, Table 11, page 49 (first layers). Larger angles need less, 15 degrees needs more.
  const CONC_SCAT = { co60: 21.3, '4': 24.8, '6': 26.1, '10': 27.5, '15': 28.5, '18': 28.8, '20': 29.0, '24': 29.3 };
  // Scatter fractions at about 28 to 29 degrees for a 40 x 40 cm field, same source (used in the worked example only).
  const A_ELA = { '6': 2.77e-3, '10': 3.18e-3 };
  const ENERGIES = [['co60', 'Co-60'], ['4', '4 MV'], ['6', '6 MV'], ['10', '10 MV'], ['15', '15 MV'], ['18', '18 MV'], ['20', '20 MV'], ['24', '24 MV']];
  const MATS = [['concrete', 'Ordinary concrete (2.35 g/cm³)'], ['steel', 'Steel'], ['lead', 'Lead'], ['user', 'Other (enter the values)']];
  // Each returns { t1, te, src } in cm, or null for a material that has no table. With no set named, the set is 'iaea'.
  const srsRow = (mat, energy, part) => { const i = SRS_E.indexOf(energy); return SRS[mat] && i >= 0 ? SRS[mat][part][i] : 0; };
  function tvlTable(mat, energy, set) {
    const two = set === 'ncrp' && NCRP[mat] && NCRP[mat][energy], one = srsRow(mat, energy, 'pri');
    if (two) return { t1: two[0], te: two[1], src: SRC.ncrpP + (energy === '24' ? SRC.for24 : '') };
    return one ? { t1: one, te: one, src: SRC.srs + (set === 'ncrp' ? '; NCRP 151 has no Co-60 row' : '') } : null;
  }
  function leakTable(mat, energy, set) {
    const two = set === 'ncrp' && mat === 'concrete' && NCRP_LEAK[energy], one = srsRow(mat, energy, 'leak');
    if (two) return { t1: two[0], te: two[1], src: SRC.leakN + (energy === '24' ? SRC.for24 : '') };
    return one ? { t1: one, te: one, src: SRC.srs + (mat === 'concrete' ? ', leakage at 90 degrees' : ', secondary beam') + (set !== 'ncrp' ? '' : energy === 'co60' ? '; NCRP 151 has no Co-60 row' : '; NCRP 151 has no leakage layer for ' + mat) } : null;
  }
  function scatTable(mat, energy) { return mat === 'concrete' && CONC_SCAT[energy] ? { t1: CONC_SCAT[energy], te: CONC_SCAT[energy], src: SRC.scat } : null; }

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
    const W = o.activity * o.gamma / 1000 * hours;       // GBq x µGy m²/(GBq h) x h, in mGy m²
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
  S.tables = { tvl: tvlTable, leak: leakTable, scat: scatTable, energies: ENERGIES.map(e => e[0]), materials: ['concrete', 'steel', 'lead'] };   // the tabulated tenth-value layers with their sources (tests read them)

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
    from: '',                          // the set-up the values came from ('' : the trainee's own design)
    room: 'hdr',                       // the worksheet on the stage of the Other rooms page
    // comparison
    mc_mat: 'steel', mc_spec: 'mv6', mc_t: 10, mc_n: 300000,
    // survey
    sv_wall: 'E', sv_seed: 7, sv_pos: 0, sv_log: [], sv_shown: false,
  };
  const st = {};
  let ui = {}, alive = false, stopMC = null;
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
    hdr: { tab: 'rooms', room: 'hdr' }, imaging: { tab: 'rooms', room: 'imaging' }, nucmed: { tab: 'rooms', room: 'nucmed' },
    mysurvey: { tab: 'mysurvey', ...WORKED },
    survey: { tab: 'survey', ...WORKED, sv_seed: 11, sv_log: [], sv_shown: false },
    compare: { tab: 'compare', mc_mat: 'steel', mc_spec: 'mv6', mc_t: 10, mc_n: 300000 },
  };
  BL.addSection('protect', 'shielding', 'Shielding design', 20, ['romp', 'dimp', 'hp']);
  BL.addPresets('shielding', [
    { id: 'primary', group: 'Primary', title: 'Primary barrier: B = P d² / (W U T)' }, { id: 'secondary', group: 'Secondary', title: 'Secondary barrier: leakage and patient scatter' },
    { id: 'maze', group: 'Maze and door', title: 'Maze and door: photon components' }, { id: 'neutron', group: 'Maze and door', title: 'Neutrons at the maze door, 18 MV' },
    { id: 'hdr', group: 'Other rooms', title: 'HDR brachytherapy room worksheet' }, { id: 'imaging', group: 'Other rooms', title: 'Imaging room worksheet (radiography)' }, { id: 'nucmed', group: 'Other rooms', title: 'Nuclear medicine room worksheet' }, { id: 'mysurvey', group: 'My survey', title: 'Compare your own survey readings' }, { id: 'survey', group: 'Survey', title: 'Survey a finished bunker for a gap' },
    { id: 'compare', group: 'Monte Carlo', title: 'Tenth-value layer against the Monte Carlo' }, { id: 'example', group: 'Plan', title: 'Worked example: a 6 MV bunker' } ]);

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
    if (!leak && pri) { leak = { t1: pri.te, te: pri.te, src: 'the equilibrium primary value, because no leakage layer is tabulated for this material (conservative: leakage is softer than the primary beam)', fallback: true }; note = 'leakage'; }
    if (!scat && pri) { scat = { t1: pri.te, te: pri.te, src: 'the equilibrium primary value, used because the tables here have a patient-scatter layer for concrete only (conservative)', fallback: true }; note += (note ? ' and ' : '') + 'scatter'; }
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
    ln('Beam: ' + (nm ? nm[1] : st.energy) + ', material: ' + (MATS.find(m => m[0] === st.mat) || [0, st.mat])[1] + '.  Data set: ' + (st.set === 'ncrp' ? 'NCRP 151 pair (first and equilibrium)' : 'IAEA SRS-47 single values') + '.');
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
  const U = () => BL.ui;
  const ns = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs) {
    const e = document.createElementNS(ns, tag);
    if (attrs) for (const k of Object.keys(attrs)) if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, String(attrs[k]));
    for (let i = 2; i < arguments.length; i++) { const kid = arguments[i]; if (kid === null || kid === undefined) continue; if (Array.isArray(kid)) kid.forEach(k => k && e.appendChild(k)); else e.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid); }
    return e;
  }
  const CSS = '.shield-tick{min-width:var(--hit);justify-content:center}'
    + '.shield-report{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:var(--t-s)/var(--lh) var(--font-m)}'
    + '.shield-key{margin:0;padding:0;list-style:none;display:grid;gap:var(--sp-2)}.shield-key li{display:grid;grid-template-columns:var(--sp-6) minmax(0,1fr);gap:var(--sp-2);align-items:baseline}.shield-key b{font-family:var(--font-m)}'
    // the walls stand four to a row, so a tile's line and its chip need no second line; the stage takes the free 8 px under the head's
    // tab row (it would lie just under half the view). A longer number may still take a second line: with less room above and below it the
    // tile keeps the height of its row, so the stage gives nothing away
    + '@media (min-width:1024px){#shield:is([data-page="plan"],[data-page="report"],[data-page="primary"],[data-page="secondary"]) .wb-tiles>.ui-tile{flex:1 1 236px;padding:var(--sp-1) var(--sp-3) var(--sp-2)}#shield[data-page="checks"] .wb-tiles>.ui-tile{flex:1 1 170px}#shield:not(.lab-focused) .wb-stage-body.has-panes{height:calc(var(--stage-h) + var(--sp-2))}#shield:not(.lab-focused) .wb-stage-body>.shield-planbox{padding-block:var(--sp-1)}}'
    + '#shield .wb-words{max-width:72ch}#shield .wb-toolbar .input{background-color:var(--screen-2);border-color:var(--screen-ctl);color:var(--screen-ink)}'      // the room list stands on the dark stage in both themes
    // the plan: every line keeps its width and every letter its size at any scale; colours are the stage's
    + '.sh-plan :is(line,path,rect,circle,polygon,polyline){vector-effect:non-scaling-stroke}.sh-plan text{fill:var(--screen-ink);stroke:var(--screen);stroke-linejoin:round;paint-order:stroke;font-weight:var(--w-body)}'
    + '.sh-plan .t-b{font-weight:var(--w-head)}.sh-plan .t-n{font-family:var(--font-m);font-variant-numeric:var(--num)}.sh-plan .t-d{fill:var(--screen-dim)}.sh-plan .t-bad{fill:var(--screen-bad)}.sh-plan .t-a{fill:var(--screen-accent)}'
    + '.sh-plan .floor{fill:var(--screen-2)}.sh-plan .wall{stroke:var(--screen-ink);stroke-width:1.4}.sh-plan .h0{fill:var(--screen-3)}.sh-plan .h1{stroke:var(--screen-ctl)}.sh-plan .p0{fill:var(--screen-tint)}.sh-plan .p1{stroke:var(--screen-accent)}'
    + '.sh-plan .beam{fill:var(--lamp);opacity:.22}.sh-plan .ln{fill:none;stroke:var(--screen-dim);stroke-width:1}.sh-plan .ln-d{fill:none;stroke:var(--screen-ctl);stroke-width:1;stroke-dasharray:2 4}.sh-plan .tick{stroke:var(--screen-dim);stroke-width:1.6}'
    + '.sh-plan .door{stroke:var(--screen-ink);stroke-width:4;stroke-linecap:round}.sh-plan .iso{fill:none;stroke:var(--screen-accent);stroke-width:1.6}.sh-plan .solid{fill:var(--screen-ink);stroke:var(--screen-ink);stroke-width:1.6}'
    + '.sh-plan .poi{fill:var(--screen);stroke:var(--screen-dim);stroke-width:2.5}.sh-plan .poi.good{stroke:var(--screen-good)}.sh-plan .poi.bad{stroke:var(--screen-bad)}.sh-plan .sel{fill:none;stroke:var(--screen-accent);stroke-width:2}.sh-plan .way{fill:none;stroke:var(--lamp);stroke-width:2;stroke-dasharray:6 4}'
    + '.sh-plan .ring{fill:none;stroke:var(--screen-accent);stroke-width:1.6;stroke-dasharray:7 4}.sh-plan .track{stroke:var(--screen-accent);stroke-width:1.6}.sh-plan .here{fill:var(--screen-accent);stroke:var(--screen);stroke-width:1.5}.sh-plan .read{fill:var(--screen-ink)}.sh-plan .hit{fill:transparent;stroke:none}.sh-plan [data-wall]{cursor:pointer}';

  // a number box in the kit's field. What is typed counts at each key, as before; on leaving the box the kit tidies the text
  const nudgeOf = v => { const a = Math.abs(num(v)); return a > 0 ? Math.pow(10, Math.max(-6, Math.floor(Math.log10(a)) - 1)) : 1; };
  function inp(key, label, unit, o) {
    o = o || {};
    const el = U().number({ id: 'shield-' + key, label: o.bare ? null : label, ariaLabel: o.bare ? label : null, unit: unit || null, value: num(st[key]), step: nudgeOf(st[key]), empty: true, onChange: () => take() });
    const i = el.input;
    const take = () => { const t = i.value.trim(), was = st[key] === undefined || st[key] === null ? '' : String(st[key]); if (t === was) return; st[key] = t; changed(); };
    i.addEventListener('input', take); i.addEventListener('change', take);
    i.addEventListener('keydown', ev => { if (ev.key === 'Escape') take(); });      // the kit has put the last good number back without an event
    if (o.ph) i.placeholder = o.ph;
    ui[key] = i;
    return el;
  }
  const pickList = (key, label, items) => U().select({ id: 'shield-' + key, label: label, items: items, value: st[key], onChange: v => { st[key] = v; changed(); } });
  const chk = (key, label) => U().toggle({ id: 'shield-' + key, label: label, value: !!num(st[key]), check: true, onChange: v => { st[key] = v ? 1 : 0; changed(); } });
  // a check box in a table cell: its name (row and column) is there for speech, the cell is its target
  function tick(key, name) {
    const c = h('input', { type: 'checkbox', id: 'shield-' + key, 'aria-label': name });
    c.checked = !!num(st[key]);
    c.addEventListener('change', () => { st[key] = c.checked ? 1 : 0; changed(); });
    return h('label', { class: 'check shield-tick' }, c);
  }
  // a transmission as the page shows it: a plain number while it is easy to read, else a power of ten
  const trans = x => (x >= 0.01 && x < 1000 ? sig(x, 3) : exp3(x));
  // a label with its symbol set as in the table of components: name, letter, index
  const symbol = (name, a, i) => h('span', null, name + ' ' + a, h('sub', { text: i }));
  const grid = (...kids) => h('div', { class: 'grid tight' }, kids);
  const small = (html, id) => h('p', { class: 'small', id: id || null, html: html });
  const dim = (text, id) => h('p', { class: 'small dim', id: id || null, text: text });
  // a table of results: cols are 'Name', '#Name' for a column of numbers, '#Name|unit'; the first column names the row
  const tbl = (id, caption, cols, rows, o) => U().table(Object.assign({ id: id, caption: caption, rows: rows || [], columns: cols.map((c, i) => { const n = c[0] === '#', p = (n ? c.slice(1) : c).split('|'); return { label: p[0], unit: p[1] || null, num: n, rowHeader: i === 0 }; }) }, o));
  function chip(ok, a, b) { return h('span', { class: 'chip ' + (ok ? 'good' : 'bad'), text: ok ? a : b }); }
  // tiles are kept by id and only their values change; put(elements) is called when another set of tiles is asked for
  function tileSet(put) {
    const all = {}; let had = null;
    return list => {
      const els = list.filter(Boolean).map(o => (all[o.id] || (all[o.id] = U().tile({ id: o.id, label: o.label }))).update({ value: o.value, unit: o.unit || '', sub: o.sub || '', state: o.state || '', stateLabel: o.stateLabel || '' }));
      const k = els.map(e => e.id).join(' ');
      if (k !== had) { had = k; put(els); }
    };
  }
  const stripSet = wb => tileSet(els => wb.strip.set(els, { lead: 0 }));
  const charts = [];
  const freeCharts = () => { while (charts.length) { try { charts.pop().destroy(); } catch (e) { /* gone */ } } };
  // the same for the drawings: each listens to its size and to the theme until it is ended
  const plans = [];
  const freePlans = () => { while (plans.length) { try { plans.pop()(); } catch (e) { /* gone */ } } };
  function chartIn(id) { const el = h('div', { id: id || null }), c = new BL.Chart(el, { aspect: 0.6, minH: 120, fill: true }); charts.push(c); return { el: el, chart: c }; }
  // a sentence goes into the words under the strip; say: read out as well
  // the one sentence under the results. After a change it is said once the page has rested for 1.2 s; not when a page opens (spoken
  // is null), nor where the page says its own (quiet, or hush() after an announcement)
  let sayT = 0, spoken = null, line = '';
  const words = (wb, t, quiet) => {
    wb.words(t); line = t || ''; clearTimeout(sayT);
    if (quiet || spoken === null) { spoken = line; return; }
    if (line && line !== spoken) sayT = setTimeout(() => { spoken = line; wb.words(line, { say: true }); }, 1200);
  };
  const hush = () => { clearTimeout(sayT); spoken = line; };

  let refreshers = [];
  function changed() { save(); update(); }
  function update() { for (const f of refreshers) { try { f(); } catch (e) { console.error(e); } } wallCheck(); }
  // the build-a-wall mission: a thickness the trainee typed that meets the limit with little to spare
  function wallCheck() {
    try {
      const D = design();
      for (const b of D.bars) if (b.des && b.builtUser && b.ok && b.built - b.tReq <= 0.15) { const ex = b.built - b.tReq; W3.done('shielding-build-wall', { stars: 1 + (ex <= 0.10 ? 1 : 0) + (ex <= 0.05 ? 1 : 0), value: b.built * 100, unit: 'cm' }); break; }
    } catch (e) { /* the page shows its own warnings */ }
  }

  // ---------- the plan drawing: an architectural plan, north up, to scale, with dimension lines ----------
  const MATNAME = () => (st.mat === 'steel' ? 'steel' : st.mat === 'lead' ? 'lead' : 'concrete');
  const ORDER = ['N', 'E', 'S', 'W', 'C'];         // the way round the plan with the arrow keys
  let SEL = null;                                  // the wall picked on the plan
  const NOTVL = 'No tenth-value layer is tabulated for this material and energy: open Tenth-value layer overrides in the set-up panel and enter your own.';
  const whyNot = b => (!tvls().pri ? NOTVL : (b && b.missing) || 'Fill in its limit, occupancy and distance.');
  const told = b => { if (b && b.prim && b.des) CV.told[b.id] = b.tReq * 100; return b; };      // its thickness stands on the page now: no prediction any more
  const wallSay = b => (!told(b) ? '' : b.name + ', ' + (b.prim ? 'primary' : 'secondary') + ': ' + (b.des ? 'needs ' + fix(b.tReq * 100, 1) + ' cm, built ' + fix(b.built * 100, 0) + ' cm of ' + MATNAME() + '. Dose at the point ' + sig(b.doseBuilt, 2) + ' of ' + sig(b.P, 2) + ' mSv a week: ' + (b.ok ? 'meets the limit.' : 'exceeds the limit.') : 'no design yet. ' + whyNot(b)));
  // the frame of the drawing in metres and its scale: 900 units across, north up. reach: a ring of this radius has to fit in as well
  function planGeo(D, reach) {
    const dW = num(st.dW), dE = num(st.dE), dN = num(st.dN), dS = num(st.dS);
    const bar = id => D.bars.find(x => x.id === id), tb = id => { const b = bar(id); return b && b.built ? b.built : 1.2; };
    const tW = tb('W'), tE = tb('E'), tN = tb('N'), tS = tb('S');
    const L1 = num(st.mL1) || 4, pad = 1.6;
    const R = isFinite(reach) && reach > 0 ? reach + 0.6 : 0;
    const x0 = Math.min(-(dW + tW + pad), -R), x1 = Math.max(dE + tE + pad, R), y0 = Math.min(-(dN + tN + pad), -R), y1 = Math.max(dS + tS + L1 + pad + 0.8, R);
    const wm = x1 - x0, hm = y1 - y0, k = 900 / wm, VH = Math.round(hm * k);
    const sx = id => num(st[id + '_x']) || 0;
    return { ok: isFinite(k) && k > 0 && VH > 0, bar: bar, dW: dW, dE: dE, dN: dN, dS: dS, tW: tW, tE: tE, tN: tN, tS: tS, L1: L1, k: k, VH: VH, X: x => (x - x0) * k, Y: y => (y - y0) * k,
      pts: { W: [-dW - tW - sx('W'), 0], E: [dE + tE + sx('E'), 0], N: [0, -dN - tN - sx('N')], S: [-dW / 2, dS + tS + sx('S')], C: [dE + tE + sx('E'), dS + tS + L1 * 0.5] } };
  }
  // where the meter stands on the plan at a share f of the way along a wall (0 is the north end, or the west end)
  function meterAt(G, id, f) {
    const p = G.pts[id], len = wallLen(id);
    return id === 'W' || id === 'E' ? [p[0], -G.dN - 1 + f * len] : id === 'C' ? [-G.dW - 1 + f * len, 0] : [-G.dW - 1 + f * len, p[1]];
  }
  // what the ring of a wall says: the page's own result where it has one (tag), nothing on a page without a result (plain), else
  // the weekly design: 'good', 'bad' or ''
  const verdict = (mark, b, tag) => (mark.tag ? (tag && tag.kind) || '' : mark.plain || !b || !b.des ? '' : b.ok ? 'good' : 'bad');
  // draws the plan into S (a ui.stage.svg). mark says what this page adds: tag(b) -> { text, kind } in place of the weekly
  // result; plain: no result at the walls; door: words at the door; way: the maze path; rings: [{ r, text }] round the isocentre (then the bunker's own results
  // are left out); meter: { id, f, text, reads: [f], gap }
  function drawPlan(S, D, G, mark) {
    const svg = S.svg, k = G.k, X = G.X, Y = G.Y, VH = G.VH, bar = G.bar, dW = G.dW, dE = G.dE, dN = G.dN, dS = G.dS, tW = G.tW, tE = G.tE, tN = G.tN, tS = G.tS;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const u = n => S.px(n), p = n => n / (S.scale || 1);
    // the letters keep their size, so what is written depends on the room beside the drawing: whole tags, thicknesses only, or
    // the letters of the points with the list under the picture
    const room = (S.w / (S.scale || 1) - 900) / 2 / u(1), mode = room >= 200 ? 'full' : room >= 46 ? 'short' : 'key', quiet = !!mark.rings;
    S.mode = mode;
    const add = e => { svg.appendChild(e); return e; };
    const T = (x, y, s, o) => { o = o || {}; return add(sv('text', { x: x, y: y, 'text-anchor': o.a || 'start', class: o.c || null, 'data-px': 12, 'stroke-width': p(3.5), transform: o.t || null }, s)); };
    const line = (x1, y1, x2, y2, c) => add(sv('line', { x1: x1, y1: y1, x2: x2, y2: y2, class: c }));
    add(sv('defs', null, [['sh-hatch', 8, 'h0', 'h1', 1.2], ['sh-hatch-p', 5, 'p0', 'p1', 1.4]].map(q => sv('pattern', { id: q[0], width: p(q[1]), height: p(q[1]), patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      sv('rect', { width: p(q[1]), height: p(q[1]), class: q[2] }), sv('line', { x1: 0, y1: 0, x2: 0, y2: p(q[1]), class: q[3], 'stroke-width': q[4] })))));
    const wall = (xa, ya, xb, yb, id) => { const pr = id && bar(id) && bar(id).prim; return add(sv('rect', { x: X(xa), y: Y(ya), width: Math.max(1, (xb - xa) * k), height: Math.max(1, (yb - ya) * k), fill: pr ? 'url(#sh-hatch-p)' : 'url(#sh-hatch)', class: 'wall', 'data-wall': id })); };
    // the room floor and the walls
    add(sv('rect', { x: X(-dW), y: Y(-dN), width: (dW + dE) * k, height: (dN + dS) * k, class: 'floor' }));
    const mx = num(st.mx), mw = num(st.mw), tm = Math.max(0.3, num(st.m_t4) || 1);
    const gapA = Math.max(-dW + 0.2, Math.min(dE - 0.4, isFinite(mx) ? mx : 0)), gapB = Math.min(dE, gapA + (mw || 1.2));
    wall(-dW - tW, -dN - tN, -dW, dS + tS, 'W'); wall(dE, -dN - tN, dE + tE, dS + tS, 'E'); wall(-dW, -dN - tN, dE, -dN, 'N');
    wall(-dW, dS, gapA, dS + tS, 'S'); wall(gapB, dS, dE, dS + tS, 'S');
    wall(gapB, dS + tS, gapB + tm, dS + tS + G.L1, null); wall(gapA - tm, dS + tS, gapA, dS + tS + G.L1, null);
    // the door at the end of the maze, with its swing
    const yd = dS + tS + G.L1, dwid = gapB - gapA;
    line(X(gapA), Y(yd), X(gapB), Y(yd), 'door');
    add(sv('path', { d: 'M ' + X(gapB) + ' ' + Y(yd) + ' A ' + dwid * k + ' ' + dwid * k + ' 0 0 0 ' + X(gapA) + ' ' + Y(yd - dwid), class: 'ln-d' }));
    T(X((gapA + gapB) / 2), Y(yd) + u(17), mode !== 'key' && mark.door ? mark.door : 'Door', { a: 'middle', c: 't-b' });
    // beams to primary walls
    const wedge = q => add(sv('polygon', { points: q.map(v => X(v[0]) + ',' + Y(v[1])).join(' '), class: 'beam' }));
    if (!quiet) {
      for (const id of ['W', 'E']) if (num(st[id + '_prim'])) { const xo = id === 'W' ? -dW : dE, half = (num(st.fld) || 40) / 200 * (Math.abs(xo) + (num(st.sad) || 1)) / (num(st.sad) || 1); wedge([[0, 0], [xo, -half], [xo, half]]); }
      if (num(st.N_prim)) wedge([[0, 0], [-0.9, -dN], [0.9, -dN]]);
      if (num(st.S_prim)) wedge([[0, 0], [-0.9, dS], [0.9, dS]]);
    }
    if (mark.way) add(sv('polyline', { points: [[0, 0], [(gapA + gapB) / 2, dS - 0.4], [(gapA + gapB) / 2, yd]].map(v => X(v[0]) + ',' + Y(v[1])).join(' '), class: 'way' }));
    // dimension lines: horizontal and vertical, architectural ticks; the label stands a quarter of the way along, clear of the axes
    const dimLine = (xa, ya, xb, yb, label, off, o) => {
      const L = Math.hypot(xb - xa, yb - ya) || 1, nx = -(yb - ya) / L, ny = (xb - xa) / L, ax = xa + nx * off, ay = ya + ny * off, bx = xb + nx * off, by = yb + ny * off;
      line(X(ax), Y(ay), X(bx), Y(by), 'ln');
      for (const q of [[ax, ay], [bx, by]]) line(X(q[0]) - p(4), Y(q[1]) + p(4), X(q[0]) + p(4), Y(q[1]) - p(4), 'tick');
      const f = o && o.f ? o.f : 0.5, mxp = X(ax + (bx - ax) * f), myp = Y(ay + (by - ay) * f);
      if (o && o.vert) T(mxp + p(7), myp + u(4), label, { c: 't-n t-d' }); else T(mxp, myp + (o && o.under ? u(15) : -p(6)), label, { a: 'middle', c: 't-n t-d' });
    };
    if (!quiet) {
      dimLine(-dW, -dN, dE, -dN, fix(dW + dE, 2) + ' m', 0.55, { f: 0.24, under: true });
      dimLine(-dW, -dN, -dW, dS, fix(dN + dS, 2) + ' m', -0.35, { vert: true, f: 0.8 });
      if (mode !== 'key') { dimLine(-dW, 0.35, 0, 0.35, fix(dW, 2) + ' m', 0, { under: true }); dimLine(0, 0.35, dE, 0.35, fix(dE, 2) + ' m', 0, { under: true }); }
    }
    // the points of interest: a ring where the limit is met, a square where it is not, so the shape says it as well as the colour
    const poi = id => {
      const q = G.pts[id], b = bar(id), tag = mark.tag ? mark.tag(b) : null, is = verdict(mark, b, tag), bad = is === 'bad', r = u(9), x = X(q[0]), y = Y(q[1]), cls = 'poi' + (is ? ' ' + is : '');
      if (id !== 'C') line(X(0), Y(0), x, y, 'ln-d');
      if (SEL === id) add(sv('circle', { cx: x, cy: y, r: r + p(6), class: 'sel' }));
      add(bad ? sv('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, class: cls, 'data-wall': id }) : sv('circle', { cx: x, cy: y, r: r, class: cls, 'data-wall': id }));
      T(x, y + u(4.3), id, { a: 'middle', c: 't-b' }).setAttribute('data-wall', id);
      add(sv('circle', { cx: x, cy: y, r: p(20), class: 'hit', 'data-wall': id }));
      if (mode !== 'key' && id !== 'C') { const across = id === 'W' || id === 'E'; T(across ? X(id === 'E' ? 0.68 * dE : -0.5 * dW) : X(q[0] / 2) + p(8), Y(across ? 0 : q[1] * 0.42) - p(6), fix(Math.hypot(q[0], q[1]), 2) + ' m', { a: across ? 'middle' : null, c: 't-n t-d' }); }
      if (mode === 'key') return;
      const left = id === 'W' || id === 'S', a = left ? 'end' : 'start', tx = x + (left ? -1 : 1) * (r + p(7));
      if (mode === 'short') { T(tx, y + u(4.3), b && b.des ? fix(b.built * 100, 0) + ' cm' : 'none', { a: a, c: 't-b' + (bad ? ' t-bad' : '') }); return; }
      const lift = id === 'N' ? -u(9) : id === 'S' ? u(9) : 0;      // the north tag stands above its wall, the south tag below
      if (id === 'N' && y - u(24) < 0) {      // large letters: no room for two lines above the wall, so one line
        T(tx, y + u(1), NAMES[id] + (b && b.des ? ': ' + fix(b.built * 100, 0) + ' cm; ' : ': ') + (tag ? tag.text : b && b.des ? sig(b.doseBuilt, 2) + ' of ' + sig(b.P, 2) + ' mSv/wk' : 'no design yet'), { a: a, c: 't-b' + (bad ? ' t-bad' : '') });
        return;
      }
      T(tx, y - u(3) + lift, NAMES[id] + (b && b.des ? ': ' + fix(b.built * 100, 0) + ' cm ' + MATNAME() : ''), { a: a, c: 't-b' });
      if (!mark.plain) T(tx, y + u(12.5) + lift, tag ? tag.text : b && b.des ? (bad ? 'exceeds limit: ' : 'meets limit: ') + sig(b.doseBuilt, 2) + ' of ' + sig(b.P, 2) + ' mSv/wk' : 'no design yet', { a: a, c: bad ? 't-bad' : 't-d' });
    };
    if (!quiet) for (const id of IDS) poi(id);
    for (const g of mark.rings || []) if (g.r > 0) {
      const c = Math.cos(g.at), s = Math.sin(g.at), x = X(g.r * c), y = Y(g.r * s);
      add(sv('circle', { cx: X(0), cy: Y(0), r: g.r * k, class: 'ring' })); line(X(0), Y(0), x, y, 'ln-d'); add(sv('circle', { cx: x, cy: y, r: p(5), class: 'here' }));
      T(x + (c < 0 ? -1 : 1) * p(10), y + u(4), mode === 'key' ? fix(g.r, 1) + ' m' : g.text, { a: c < 0 ? 'end' : 'start', c: 't-b' });
    }
    // the isocentre
    add(sv('circle', { cx: X(0), cy: Y(0), r: p(6), class: 'iso' })); line(X(0) - p(11), Y(0), X(0) + p(11), Y(0), 'iso'); line(X(0), Y(0) - p(11), X(0), Y(0) + p(11), 'iso');
    // (one line higher where the distance to the east point would lie under the word)
    const close = !quiet && X(0) + p(9) + u(60) > X(0.68 * dE) - u(24);
    if (mode !== 'key') T(X(0) + p(9), Y(0) - p(9) - (close ? u(14) : 0), quiet ? 'Source' : 'Isocentre', { c: 't-b' });
    // wall thickness inside the walls
    const thick = (id, cx, cy, vert) => { const b = bar(id); if (!(b && b.built)) return; const x = X(cx) + (vert ? u(4) : 0), y = Y(cy); T(x, y, fix(b.built * 100, 0) + ' cm', { a: 'middle', c: 't-n', t: vert ? 'rotate(-90 ' + x + ' ' + y + ')' : null }); };
    if (!quiet) { thick('W', -dW - tW / 2, -dN / 2, true); thick('E', dE + tE / 2, -dN / 2, true); thick('N', (dE - dW) / 2 + dE * 0.45, -dN - tN / 2 + 0.2, false); }
    // the meter on its wall: the way it walks, the readings taken, where it stands
    if (mark.meter) {
      const m = mark.meter, a = meterAt(G, m.id, 0), z = meterAt(G, m.id, 1), q = meterAt(G, m.id, m.f);
      line(X(a[0]), Y(a[1]), X(z[0]), Y(z[1]), 'track');
      for (const f of m.reads || []) { const r = meterAt(G, m.id, f); add(sv('circle', { cx: X(r[0]), cy: Y(r[1]), r: p(2.5), class: 'read' })); }
      if (m.gap !== undefined) { const g = meterAt(G, m.id, m.gap); add(sv('circle', { cx: X(g[0]), cy: Y(g[1]), r: p(13), class: 'sel' })); T(X(g[0]), Y(g[1]) - p(17), 'gap', { a: 'middle', c: 't-b t-a' }); }
      add(sv('circle', { cx: X(q[0]), cy: Y(q[1]), r: p(6), class: 'here' }));
    }
    // north arrow and scale bar
    const ax = p(14), ay = p(10);
    add(sv('polygon', { points: ax + ',' + ay + ' ' + (ax - p(5)) + ',' + (ay + p(12)) + ' ' + (ax + p(5)) + ',' + (ay + p(12)), class: 'solid' })); line(ax, ay + p(10), ax, ay + p(28), 'solid'); T(ax, ay + p(30) + u(11), 'N', { a: 'middle', c: 't-b' });
    const s0 = p(8), s1 = s0 + 2 * k, sy = VH - p(10); line(s0, sy, s1, sy, 'solid'); line(s0, sy - p(4), s0, sy + p(4), 'solid'); line(s1, sy - p(4), s1, sy + p(4), 'solid');
    T((s0 + s1) / 2, sy - p(8), '2 m', { a: 'middle', c: 't-n' });
  }
  // the plan as a picture of the kit. o: { mark(D) -> mark, still (nothing to pick), keys,
  // onKey(ev), onPick(), onPoint(x, y, G) in the drawing's units, describe(D), say(b): the sentence for a wall, spoken when it is
  // picked, read with the picture and written under a narrow drawing (without it: the weekly design) }. Its frame changes with the room, so the
  // drawing is made again when the height does; the focus stays on it. Under a narrow drawing the list says what its tags would
  function planStage(wb, o) {
    o = o || {};
    const host = h('div', { class: 'shield-planbox' }), list = h('ul', { class: 'shield-key', id: 'shield-key-list' }), key = U().panel('Key to the plan', [list], { id: 'shield-key' });
    let S = null, vh = 0, D = null, G = null;
    plans.push(() => { if (S) S.destroy(); S = null; });
    const sayOf = b => (o.say || wallSay)(b);
    const pick = id => { SEL = SEL === id ? null : id; const t = SEL ? sayOf(D.bars.find(b => b.id === SEL)) : ''; if (t) U().announce(t); if (o.onPick) o.onPick(); if (t) hush(); if (S) S.redraw(); };
    const onKey = ev => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return false;
      if (o.onKey) return o.onKey(ev);
      const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
      if (!d) return false;
      const i = ORDER.indexOf(SEL); pick(ORDER[i < 0 ? (d > 0 ? 0 : ORDER.length - 1) : (i + d + ORDER.length) % ORDER.length]); return true;
    };
    const describe = () => (!D ? '' : o.describe ? o.describe(D) : 'Room ' + fix(G.dW + G.dE, 2) + ' m by ' + fix(G.dN + G.dS, 2) + ' m, the maze and its door at the south. ' + (SEL ? sayOf(D.bars.find(b => b.id === SEL)) : o.say ? D.bars.map(o.say).join(' ') : D.bars.map(b => b.name + (b.des ? ' ' + fix(b.built * 100, 0) + ' cm, ' + (b.ok ? 'meets its limit' : 'exceeds its limit') : ', no design yet')).join('. ') + '.'));
    function paintKey() {
      const show = !!S && S.mode && S.mode !== 'full' && !(o.mark && o.mark(D).rings); key.hidden = !show; if (!show) return;
      const m = o.mark ? o.mark(D) : {}, row = (a, t) => h('li', null, h('b', { text: a }), h('span', { text: t }));
      const rows = D.bars.map(b => row(b.id, sayOf(b)));
      BL.clear(list); for (const r of rows) list.appendChild(r);
      if (m.door) list.appendChild(row('–', m.door + '.'));
    }
    function make() {
      const had = S && S.svg === document.activeElement; if (S) { S.destroy(); BL.clear(host); }
      vh = G.VH;
      const svg = sv('svg', { viewBox: '0 0 900 ' + vh, class: 'sh-plan', id: 'shield-plan' });
      host.appendChild(svg);
      S = U().stage.svg(svg, { label: 'Plan view of the linac bunker, north up, to scale', keys: o.still ? '' : o.keys || 'The arrow keys go from wall to wall', describe: describe, onKey: o.still ? null : onKey, minH: 200, maxH: 1200,
        draw: s => { drawPlan(s, D, G, (o.mark && o.mark(D)) || {}); paintKey(); } });
      if (!o.still) svg.addEventListener('click', ev => {
        if (o.onPoint) { const r = svg.getBoundingClientRect(), s = S.scale || 1; o.onPoint((ev.clientX - r.left - (r.width - 900 * s) / 2) / s, (ev.clientY - r.top - (r.height - vh * s) / 2) / s, G); return; }
        const t = ev.target && ev.target.closest ? ev.target.closest('[data-wall]') : null; if (t) pick(t.getAttribute('data-wall'));
      });
      if (had) { try { svg.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } }
    }
    const none = h('p', { class: 'muted', text: 'Type the four distances from the isocentre to the walls to draw the plan.' });
    refreshers.push(() => {
      D = design(); G = planGeo(D, o.still && o.mark ? Math.max(0, ...(o.mark(D).rings || []).map(g => g.r).filter(isFinite)) : 0);
      if (!G.ok) { if (S) { S.destroy(); S = null; } BL.clear(host); host.appendChild(none); key.hidden = true; return; }
      if (!S || G.VH !== vh) { if (!S) BL.clear(host); make(); } else S.redraw();
    });
    wb.panels.appendChild(key);
    return host;
  }
  const PLANSAY = 'North up, to scale. Tinted walls are primary barriers, C is the roof.';
  // walls without a design are said before anything is called good
  const noDesign = D => { const n = D.bars.filter(b => !b.des).length; return n ? { text: n + (n === 1 ? ' wall has' : ' walls have') + ' no design yet', kind: 'warn' } : null; };
  // the status line of a page that shows the whole design
  function designStatus(wb, D) {
    const over = D.bars.filter(b => b.des && !b.ok).length;
    wb.status(PLANSAY, { chip: over ? { text: over + (over === 1 ? ' wall exceeds its limit' : ' walls exceed their limit'), kind: 'bad' } : noDesign(D) || { text: 'every limit is met', kind: 'good' } });
  }
  const wallTile = b => ({ id: 'shield-t-' + told(b).id, label: b.name, value: fix(b.built * 100, 0), unit: 'cm ' + MATNAME(), sub: 'needs ' + fix(b.tReq * 100, 1) + ' cm; ' + sig(b.doseBuilt, 2) + ' of ' + sig(b.P, 2) + ' mSv/wk', state: b.ok ? 'good' : 'bad', stateLabel: b.ok ? 'meets limit' : 'exceeds limit' });
  const loadTiles = D => [['shield-t-w', 'W at the isocentre', D.wl.Wiso], ['shield-t-w1', 'W at 1 m', D.wl.W1], ['shield-t-wl', 'Leakage workload at 1 m', D.wl.WL1]].map(t => ({ id: t[0], label: t[1], value: sig(t[2], 4), unit: 'Gy/week' }));
  const designWords = D => {
    if (SEL) return wallSay(D.bars.find(b => b.id === SEL));
    const w = D.bars.filter(b => b.des).sort((a, b) => b.tReq - a.tReq)[0];
    return w ? 'With ' + sig(D.wl.Wiso, 4) + ' Gy a week at the isocentre the ' + w.name.toLowerCase() + ' needs the most: ' + fix(w.tReq * 100, 1) + ' cm of ' + MATNAME() + '.' : !D.tv.pri ? NOTVL : 'Fill in the workload and the limits to see the thickness each wall needs.';
  };

  // ---------- tabs ----------
  // short names keep the ten page tabs on one row at 1280 px
  const TABS = [['plan', 'Plan'], ['primary', 'Primary'], ['secondary', 'Secondary'], ['maze', 'Maze and door'], ['checks', 'Dose rates'], ['survey', 'Survey'], ['mysurvey', 'My survey'], ['compare', 'Monte Carlo'], ['rooms', 'Other rooms'], ['report', 'Report']];
  // one line under the tabs: where to start on each page
  const TRY = { plan: 'Untick the east wall as a primary barrier in the table: it becomes a secondary one and asks for a scatter fraction.', primary: 'Predict the thickness the card asks for, then check it against the calculation.',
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
    // a prediction card: the trainee types a number, presses the button and sees the live value; after(v, actual) records it.
    // open(asked, v), if given: the page may show the value now, because v was locked in or checked, or because it was asked for (asked: by the second button)
    predict(o, actual, after, open) {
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
      if (!open) return h('div', { class: 'stack', id: o.id + '-card' }, p.el, btn);
      let shut = true;
      const show = asked => { if (!shut) return; shut = false; if (document.activeElement === skip) { try { btn.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } skip.hidden = true; open(asked, asked ? NaN : p.value()); };
      const skip = BL.ui.button({ id: o.id + '-skip', label: 'Show it without a prediction', kind: 'quiet', size: 'small', onClick: () => show(true) });
      const box = h('div', { class: 'stack', id: o.id + '-card' }, p.el, h('div', { class: 'row' }, btn, skip)), look = () => { if (p.el.getAttribute('data-state') !== 'open') show(false); };
      for (const t of ['click', 'keydown']) box.addEventListener(t, look);
      return box;
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'shielding-predict-primary', section: 'shielding', title: 'Predict the primary wall', level: 1, preset: 'primary',
      goal: 'On the Primary page of the worked 6 MV bunker, predict how thick the first primary barrier must be, then check it against the calculation. Only your first value counts for the second and third star, and only if the thickness was not on show before.',
      steps: ['Type your thickness', 'Check it and read the tenth-value layers'],
      hint: 'B = P d² / (W U T); count the tenth-value layers n = -log10 B, then thickness = first TVL + (n - 1) equilibrium TVLs.',
      learn: 'A primary barrier needs a few tenth-value layers: the first layer is thicker than the rest because the spectrum hardens, so the thickness grows by the equilibrium value for each extra factor of ten.',
      stars: ['Prediction checked', 'First value within 25 %', 'First value within 10 %'] },
    { id: 'shielding-build-wall', section: 'shielding', title: 'Build a wall that just meets the limit', level: 2, preset: 'example',
      goal: 'On the Plan page of the worked example, type a built thickness for one barrier that meets its weekly limit with no more than 15 cm to spare.',
      steps: ['Read the thickness the barrier needs', 'Type a built thickness', 'Meet the limit with as little excess as you can'],
      hint: 'The tile of each wall says what the barrier needs and the dose you have built.',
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
    return U().callout('warn', small(designGoalsHtml()), { id: 'shield-goals' });
  }

  // ---------- the dock: what the design rests on, grouped by what it decides. The same groups stand on every page that shows the design ----------
  // each page opens its first group; what the trainee opens or closes is kept for that page (the same group stands on several)
  const FOLD = {};
  const group = (title, kids, id, open) => {
    const g = U().group(title, kids, { id: id, collapsible: true, open: false }), key = st.tab + '|' + title + '|' + !!open;
    const set = on => { g.open = on; if (on) g.setAttribute('open', ''); else g.removeAttribute('open'); g.classList.toggle('is-closed', !on); };
    g.classList.add('fold'); g._calmSet = on => { FOLD[key] = on; set(on); };      // a mission step or the keyboard opens it by this
    set(FOLD[key] === undefined ? !!open : FOLD[key]);
    g.addEventListener('toggle', () => { FOLD[key] = g.open; g.classList.toggle('is-closed', !g.open); });
    return g;
  };
  function dockBeam(open) {
    const tvbox = h('div', { class: 'stack' }), from = h('div', { class: 'stack' });
    refreshers.push(() => {
      const tv = design().tv; BL.clear(tvbox); BL.clear(from);
      if (!tv.pri) { tvbox.appendChild(U().callout('warn', 'No tenth-value layer is tabulated for this material and energy. Enter the first and equilibrium values under Tenth-value layer overrides in this group.')); }
      else tvbox.appendChild(h('p', { class: 'small', text: 'In use: primary ' + pairText(tv.pri) + '; leakage ' + pairText(tv.leak) + '; scatter ' + sig(tv.scat.t1) + ' cm.' }));
      if (tv.pri) from.appendChild(h('p', { class: 'small', text: 'Primary TVL1 ' + sig(tv.pri.t1) + ' cm, TVLe ' + sig(tv.pri.te) + ' cm. Source: ' + tv.pri.src + '.' }));
      if (tv.leak && tv.pri) from.appendChild(dim('Leakage TVL ' + pairText(tv.leak) + ': ' + tv.leak.src + '. Scatter TVL ' + sig(tv.scat.t1) + ' cm: ' + tv.scat.src + '.', 'shield-leaktvl'));
      if (st.mat !== 'concrete') from.appendChild(dim('Steel and lead: one layer for each energy in the IAEA table, equal first and equilibrium layers in the NCRP 151 table. Your own alloy and density may differ.'));
    });
    return group('Beam and material', [
      pickList('energy', 'Beam energy', ENERGIES), pickList('mat', 'Barrier material', MATS), pickList('set', 'Data set', [['ncrp', 'First and equilibrium (NCRP 151 pair)'], ['iaea', 'Single values (IAEA SRS-47)']]),
      U().disclosure('Tenth-value layer overrides (cm)', grid(inp('tv1', 'Primary TVL1', 'cm', { ph: 'table' }), inp('tve', 'Primary TVLe', 'cm', { ph: 'table' }), inp('tvk', 'Leakage TVL', 'cm', { ph: 'table' }), inp('tvs', 'Scatter TVL', 'cm', { ph: 'table' })), { id: 'shield-over' }),
      tvbox, U().disclosure('Where these layers come from', from, { id: 'shield-tvsrc' })], 'shield-g-beam', open);
  }
  // skip names the boxes that stand in another group of the same page (one box has one id)
  function dockWork(skip) {
    const some = list => list.filter(q => (skip || []).indexOf(q[0]) < 0).map(q => inp(q[0], q[1], q[2]));
    return group('Workload', [
      grid(some([['pts', 'Patients per day', ''], ['dpp', 'Dose per patient', 'Gy'], ['days', 'Days per week', ''], ['wphys', 'Physics and service dose', 'Gy/yr'], ['sad', 'Source to axis distance', 'm']])),
      grid(some([['imf', 'Share delivered with IMRT or VMAT', '%'], ['imc', 'Leakage factor for that share', '×'], ['fld', 'Largest field side at the isocentre', 'cm'], ['rate', 'Dose rate at 1 m', 'Gy/min'], ['hrs', 'Beam-on hours for averaging', 'h/week']]))], 'shield-g-work');
  }
  const dockRoom = () => group('Room: isocentre to each inner face', [
    grid(inp('dW', 'West wall', 'm'), inp('dE', 'East wall', 'm'), inp('dN', 'North wall', 'm'), inp('dS', 'South wall', 'm'), inp('hC', 'Roof', 'm')),
    grid(inp('mx', 'Maze mouth, east of west wall', 'm'), inp('mw', 'Maze width', 'm'), inp('mL1', 'Maze length', 'm'), inp('bm', 'Primary margin each side', 'm')), chk('diag', 'Allow for the field diagonal')], 'shield-g-room');
  const dock = (wb, ...groups) => { for (const g of groups) wb.rail.appendChild(g); };
  const panel = (wb, title, kids, o) => { const p = U().panel(title, kids, o); wb.panels.appendChild(p); return p; };

  BUILD.plan = function (wb) {
    dock(wb, dockBeam(true), dockWork(), dockRoom());
    wb.stage.appendChild(planStage(wb, { onPick: () => words(wb, designWords(design())) }));
    // the design table: the boxes stand in keyed rows, so a value typed elsewhere changes the results round them and nothing else
    const cells = {}, box = (id, k, label, unit) => inp(id + '_' + k, NAMES[id] + ', ' + label, unit, { bare: true });
    for (const id of IDS) cells[id] = { key: id, name: NAMES[id], prim: tick(id + '_prim', NAMES[id] + ', primary barrier'), P: box(id, 'P', 'design limit P', 'mSv/wk'), T: box(id, 'T', 'occupancy T', ''), x: box(id, 'x', 'point beyond the outer face', 'm'), a: box(id, 'a', 'scatter fraction a', ''), t: box(id, 't', 'built thickness', 'm') };
    const table = U().table({ id: 'shield-table', caption: 'Barriers and points of interest', rows: [], columns: [{ key: 'name', label: 'Barrier', rowHeader: true }, { key: 'prim', label: 'Primary' }, { key: 'P', label: 'Limit P' }, { key: 'T', label: 'Occupancy T' }, { key: 'x', label: 'Point beyond the wall' }, { key: 'a', label: 'Scatter fraction a' }, { key: 'req', label: 'Required', num: true }, { key: 't', label: 'Built' }, { key: 'res', label: 'Result' }] });
    panel(wb, 'Barriers and points of interest: the design report table', [table, U().disclosure('The scatter fraction a, and a blank built thickness', dim('Scatter fraction a: ratio of scattered to incident dose at 1 m from the patient, for the scatter angle and the field area. It depends on angle and energy: the example uses one value, that for 30 degrees at 6 MV in IAEA SRS-47, Table 5, for every secondary point. Enter the value for your own angle from the report. Leave the built thickness blank to build exactly the required thickness rounded up to 5 cm.'), { id: 'shield-about-a' }), limitsLine()], { span: 'all', id: 'shield-barriers' });
    const tiles = stripSet(wb);
    refreshers.push(() => {
      const D = design();
      tiles(D.bars.filter(b => b.des).map(wallTile).concat(loadTiles(D)));
      designStatus(wb, D); words(wb, designWords(D));
      table.setRows(D.bars.map(b => {
        if (ui[b.id + '_t']) ui[b.id + '_t'].placeholder = b.des ? fix(b.built, 2) : '';
        return Object.assign({}, cells[b.id], { req: b.des ? fix(b.tReq * 100, 1) + ' cm' : '–', res: b.des ? chip(b.ok, 'meets limit', 'exceeds limit') : h('span', { class: 'small dim', text: b.missing || (b.prim ? '' : 'enter a') }) });
      }));
    });
  };

  // ---------- the thickness curve of one barrier, from the design functions: against the workload or the permitted dose ----------
  // seen: the thickness of the first primary barrier may be shown (it was predicted, or asked for); until then it is left out.
  // told: the thickness in cm of each primary wall that stood on a page. stars: what the first prediction is worth
  const CV = { x: 'W', primary: '', secondary: '', guess: NaN, seen: false, stars: 1, told: {} }, NEAR = 0.1;
  const firstPrimary = D => D.bars.find(b => b.prim && b.des);
  // a primary wall within the tolerance of the prediction gives the answer away (west and east are often alike): it waits as well
  const veiled = (D, b) => { const f = !CV.seen && BL.ui && BL.ui.predict ? firstPrimary(D) : null; return !!(f && b && b.prim && b.des && (b.id === f.id || W3.miss(b.tReq, f.tReq) <= NEAR)); };
  const waits = (D, b) => { const f = firstPrimary(D); return b.id === f.id ? 'The ' + b.name.toLowerCase() + ' waits for your prediction.' : 'The ' + b.name.toLowerCase() + ' needs about the same as the ' + f.name.toLowerCase() + ', so it waits for your prediction too.'; };
  // the first value locked in or checked sets the stars; after that, and when the thickness was already on a page, the number can be copied
  function judge(v) {
    if (CV.seen) return;
    const b = firstPrimary(design()), a = b ? b.tReq * 100 : NaN, m = W3.miss(v, a), known = Object.values(CV.told).some(t => W3.miss(t, a) <= NEAR);
    CV.seen = true; CV.stars = known || !isFinite(m) ? 1 : 1 + (m <= 0.25 ? 1 : 0) + (m <= 0.1 ? 1 : 0);
  }
  function thicknessCurve(b, by) {
    const cur = by === 'P' ? b.P : b.o.W, lo = cur / 30, N = 160, out = { cur: cur, all: [], leak: [], scat: [] };
    for (let i = 0; i <= N; i++) {
      const x = lo * Math.pow(900, i / N), r = x / cur, d = b.prim ? S.designPrimary(Object.assign({}, b.o, by === 'P' ? { P: x } : { W: x })) : S.designSecondary(Object.assign({}, b.o, by === 'P' ? { P: x } : { W: x, WL: b.o.WL * r }));
      out.all.push([x, d.t * 100]); if (!b.prim) { out.leak.push([x, d.tl * 100]); out.scat.push([x, d.ts * 100]); }
    }
    return out;
  }
  // the stage and the dock of the Primary and the Secondary page: which barrier, and its own values
  function curvePage(wb, kind) {
    const prim = kind === 'primary', mine = () => design().bars.filter(b => b.prim === prim), first = mine();
    if (!first.some(b => b.id === CV[kind]) || veiled(design(), first.find(b => b.id === CV[kind]))) CV[kind] = (first.find(b => b.des && !(prim && veiled(design(), b))) || first.find(b => b.des) || first[0] || { id: '' }).id;      // another wall is drawn while the first waits for a prediction
    const own = h('div', { class: 'stack' }), ownIn = () => { const id = CV[kind]; BL.clear(own); if (!id) return; own.appendChild(grid([inp(id + '_P', 'Design limit P', 'mSv/wk'), inp(id + '_T', 'Occupancy T', ''), inp(id + '_x', 'Point beyond the outer face', 'm'), prim ? null : inp(id + '_a', 'Scatter fraction a', ''), inp(id + '_t', 'Built thickness', 'm')])); };
    const wallSel = first.length ? U().select({ id: 'shield-cv-wall', label: 'Barrier', items: first.map(b => [b.id, b.name]), value: CV[kind], onChange: v => { CV[kind] = v; ownIn(); update(); } }) : h('p', { class: 'muted', text: prim ? 'Tick a barrier as primary on the plan page.' : 'Every barrier is ticked as primary on the plan page.' });
    ownIn();
    dock(wb, group('The barrier shown', [wallSel, own], 'shield-g-wall', true), dockBeam(), dockWork(), dockRoom());
    wb.own(U().seg({ id: 'shield-cv-x', ariaLabel: 'Draw the thickness against', size: 'small', items: [['W', 'Workload'], ['P', 'Limit P']], value: CV.x, onChange: v => { CV.x = v; update(); } }));
    const c = chartIn('shield-curve');
    wb.panes([{ id: 'curve', title: 'Thickness the barrier needs', el: c.el }]);
    wb.trace({ chart: c.chart });
    const tiles = stripSet(wb);
    refreshers.push(() => {
      const D = design(), b = D.bars.find(z => z.id === CV[kind]), P = CV.x === 'P', veil = prim && veiled(D, b), dead = !b || !b.des || veil;
      tiles(D.bars.filter(z => z.prim === prim && z.des).sort((p, q) => (q.id === CV[kind]) - (p.id === CV[kind])).map(z => (prim && veiled(D, z) ? { id: 'shield-t-' + z.id, label: z.name, value: '–', sub: z.id === firstPrimary(D).id ? 'predict it first' : 'after your prediction' } : wallTile(z))));
      if (ui[CV[kind] + '_t']) ui[CV[kind] + '_t'].placeholder = dead ? '' : fix(b.built, 2);
      const q = dead ? null : thicknessCurve(b, CV.x), built = dead ? 0 : b.built * 100;
      c.chart.set({ x: { label: P ? 'Permitted dose P' : 'Workload at 1 m', unit: P ? 'mSv/week' : 'Gy/week', log: true, min: q ? q.all[0][0] : 0.001, max: q ? q.all[q.all.length - 1][0] : 1 }, y: { label: 'Thickness', unit: 'cm', min: 0, max: q ? undefined : 200 },
        series: !q ? [] : (prim ? [{ name: 'Thickness needed', pts: q.all }] : [{ name: 'Thickness needed', pts: q.all }, { name: 'Leakage alone', pts: q.leak, dash: [7, 4] }, { name: 'Patient scatter alone', pts: q.scat, dash: [2, 4] }])
          .concat([{ name: 'Built, ' + fix(built, 0) + ' cm', pts: [[q.all[0][0], built], [q.all[q.all.length - 1][0], built]], dash: [12, 4, 2, 4] }, { name: 'This design', pts: [[q.cur, b.tReq * 100]], width: 0, markers: 'circle' }]),
        marks: q ? [{ x: q.cur, label: 'this design' }] : [], legendAlways: true, label: b ? 'Thickness the ' + b.name.toLowerCase() + ' needs' : 'Thickness needed', empty: veil ? 'Predict it first, under the results.' : first.length ? whyNot(b) : prim ? 'Tick a barrier as primary on the plan page.' : 'No secondary barrier in this design.' });      // why it waits stands in the line of words
      const lead = mine().find(z => z.des);
      if (q && prim && isFinite(CV.guess) && lead && lead.id === b.id) U().predictMark(c.chart, { x: q.cur, y: CV.guess });
      wb.status(veil ? 'The thickness is shown after your prediction.' : dead ? 'No design yet for this barrier.' : (P ? 'The permitted dose' : 'The workload') + ' runs from a thirtieth to thirty times the value of this design; everything else stays as typed.', dead ? null : { chip: b.ok ? { text: 'meets its limit', kind: 'good' } : { text: 'exceeds its limit', kind: 'bad' } });
      words(wb, veil ? waits(D, b) : b ? wallSay(b) : '');
    });
    return id => { CV[kind] = id; if (wallSel.set) wallSel.set(id, false); ownIn(); };
  }

  BUILD.primary = function (wb) {
    const draw = curvePage(wb, 'primary'), lead = firstPrimary(design());
    const card = W3.predict({ id: 'shield-pred-primary', prompt: 'How thick (cm) must the ' + (lead ? lead.name.toLowerCase() : 'first primary barrier') + ' be, for the material and beam in the set-up panel?', unit: 'cm', relative: true, tolerance: 0.1, format: v => fix(v, 0) },
      () => { const b = firstPrimary(design()); return b ? b.tReq * 100 : NaN; },
      (v, a) => { judge(v); CV.guess = v; update(); for (const i of [0, 1]) W3.step('shielding-predict-primary', i); W3.done('shielding-predict-primary', { stars: CV.stars, value: a, unit: 'cm' }); },
      (asked, v) => { const b = firstPrimary(design()); judge(asked ? NaN : v); if (b) { draw(b.id); if (asked) U().announce(wallSay(b)); } update(); if (asked) hush(); });
    if (card && CV.seen && card.querySelector('#shield-pred-primary-skip')) card.querySelector('#shield-pred-primary-skip').hidden = true;
    if (card) wb.predictSlot(card);
    const table = tbl('shield-prim-table', 'Primary barriers of this design', ['Barrier', '#d|m', '#W|Gy/wk', '#U', '#T', '#P|mSv/wk', '#B', '#n|TVLs', '#Thickness|cm', '#Width|m'], [], { empty: 'Tick a barrier as primary on the plan page.' });
    panel(wb, 'Primary barriers of this design', [table], { span: 'all', id: 'shield-prim' });
    panel(wb, 'How the thickness is found', [h('p', { class: 'prose', html: 'The beam arrives at full strength along its axis, so the barrier has to cut the weekly dose behind it to the design limit. With W the weekly workload at 1 m from the target, U the share of the beam-on time the beam points at this wall, T the occupancy of the point of interest and d the distance from the target to that point, the transmission needed is <b>B = P d² / (W U T)</b>. The number of tenth-value layers is n = −log<sub>10</sub> B, and because the first tenth-value layer is thicker than the rest in a real spectrum, the thickness is <b>t = TVL<sub>1</sub> + (n − 1) TVL<sub>e</sub></b>.' })], { id: 'shield-prim-how' });
    // a laminate: the concrete typed stays while the design changes; until something is typed it follows the design
    let touched = false;
    const say = h('p', { class: 'small' }), res = h('div', { class: 'ui-tiles' }), lamT = tileSet(els => { BL.clear(res); els.forEach(e => res.appendChild(e)); });
    const c = U().number({ id: 'shield-lam-c', label: 'Concrete in place', unit: 'cm', value: NaN, empty: true }), te = U().number({ id: 'shield-lam-te', label: 'Second material TVLe', unit: 'cm', value: 9.8, step: 0.1, empty: true });
    const lam = panel(wb, 'Laminated barrier: steel in place of part of the concrete', [say, grid(c, te), res], { id: 'shield-lam' });
    const lamGo = () => {
      const D = design(), a = firstPrimary(D); lam.hidden = !a || veiled(D, a); if (lam.hidden) return;      // its first number is the design less 40 cm
      if (!touched) c.set(num(fix(a.tReq * 100 - 40, 0)), false);
      say.textContent = 'When space is short a slab of a denser material replaces some concrete. With ' + a.name.toLowerCase() + ' required n = ' + sig(a.des.n, 3) + ' tenth-value layers, enter how much concrete there is and the equilibrium tenth-value layer of the second material (steel: 9.8 cm at 6 MV and 10.5 cm at 10 MV in IAEA SRS-47, 10 and 11 cm in NCRP 151).';
      const r = S.laminate(a.des.n, { t1: D.tv.pri.t1, te: D.tv.pri.te, t: num(c.input.value) }, { te: num(te.input.value) });
      lamT([{ id: 'shield-lam-a', label: 'Concrete delivers', value: sig(r.nFirst, 3), unit: 'TVLs' }, { id: 'shield-lam-b', label: 'Still needed', value: sig(r.left, 3), unit: 'TVLs' }, { id: 'shield-lam-t', label: 'Second material', value: fix(r.t, 1), unit: 'cm' }]);
    };
    for (const t of ['input', 'change']) { c.input.addEventListener(t, () => { touched = true; lamGo(); }); te.input.addEventListener(t, lamGo); }
    panel(wb, 'What this page leaves out', [U().callout('warn', small('<b>Photoneutrons above 10 MV.</b> Above about 10 MV the beam also makes neutrons (the (x, n) reaction in the target, filter and collimators; IAEA handbook sect. 16.18.6). Concrete that is thick enough for the photons also stops these neutrons, but neutrons that scatter down the maze reach the door, and a laminate with a thick layer of lead or steel can itself make neutrons and capture gamma rays. A laminate is therefore not checked for neutrons here: see the maze page.')), U().callout('note', small('<b>Limits.</b> The patient is not allowed for, which is conservative. Barrier width uses similar triangles from the target through the field edge and a margin you type. The slant thickness for a beam that crosses the wall obliquely is not calculated. Sources are shown on the plan page.'))], { id: 'shield-prim-limits' });
    refreshers.push(() => {
      const D = design();
      table.setRows(D.bars.filter(b => b.prim && b.des).map(b => [b.name, sig(b.des.d, 3), sig(b.o.W, 4), b.o.U, b.T, b.P, trans(b.des.B), sig(b.des.n, 3), veiled(D, b) ? 'predict first' : fix(b.tReq * 100, 1), fix(b.width, 2)]));
      lamGo();
    });
  };

  BUILD.secondary = function (wb) {
    curvePage(wb, 'secondary');
    const table = tbl('shield-sec-table', 'Secondary barriers of this design', ['Barrier', '#d|m', '#B, leakage', '#n, leakage', '#Leakage|cm', '#B, scatter', '#n, scatter', '#Scatter|cm', '#HVL added|cm', '#Required|cm'], [], { empty: 'Every barrier is ticked as primary on the plan page.' });
    const which = h('span'), back = U().callout('warn', h('p', { class: 'small' }, which, ', so the equilibrium primary value is used. That is conservative. Enter the values from your report under Tenth-value layer overrides in the set-up panel.'));
    panel(wb, 'Secondary barriers of this design', [table, back], { span: 'all', id: 'shield-sec' });
    panel(wb, 'How the thickness is found', [h('p', { class: 'prose', html: 'A wall that the beam never points at still receives <b>head leakage</b> and <b>patient scatter</b>. Leakage is taken as 0.1% of the primary dose at 1 m (IAEA handbook sect. 16.18.4) and is present for every beam-on minute, so its workload is W<sub>L</sub> with the modulation factor, and U = 1. Each component is designed to the full limit, then the <b>two-source rule</b> applies: if the two thicknesses differ by less than one tenth-value layer, add one half-value layer to the thicker (sect. 16.18.5). Leakage: B = P d² / (10<sup>−3</sup> W<sub>L</sub> T). Scatter: B = P d<sub>sca</sub>² d<sub>sec</sub>² F<sub>0</sub> / (a F W U T), with F<sub>0</sub> = 400 cm² (sect. 16.18.3).' })], { id: 'shield-sec-how' });
    panel(wb, 'What this page leaves out', [U().callout('note', small('<b>Limits.</b> For leakage the distance is taken from the isocentre, as in the handbook example; the head is really about one SAD away, so a point near the head is under-estimated by this simplification at short range. The use factor of the scatter component is 1, which is the conservative choice. Scatter fractions are not tabulated here (see the plan page).'))], { id: 'shield-sec-limits' });
    refreshers.push(() => {
      const D = design();
      table.setRows(D.bars.filter(b => !b.prim).map(b => (b.des ? [b.name, sig(b.des.d, 3), trans(b.des.BL), sig(b.des.nl, 3), fix(b.des.tl * 100, 1), trans(b.des.BS), sig(b.des.ns, 3), fix(b.des.ts * 100, 1), b.des.added > 0 ? '+' + fix(b.des.added * 100, 1) : 'none', fix(b.tReq * 100, 1)] : [b.name, '–', '–', '–', '–', '–', '–', '–', '–', b.missing || 'incomplete'])));
      const lk = !!(D.tv.leak && D.tv.leak.fallback), sc = !!(D.tv.scat && D.tv.scat.fallback);
      which.textContent = 'No ' + (lk && sc ? 'leakage or patient-scatter' : lk ? 'leakage' : 'patient-scatter') + ' tenth-value layer is tabulated for this material'; back.hidden = !lk && !sc;
    });
  };

  BUILD.maze = function (wb) {
    dock(wb, group('1. Primary beam scattered from the wall', [grid(inp('m_U', 'Use factor U', ''), inp('m_dh', symbol('Source to wall point', 'd', 'h'), 'm'), inp('m_alpha1', 'Reflection coefficient α', ''), inp('m_A1', 'Wall area seen A', 'm²'), inp('m_dr1', symbol('Wall point to door', 'd', 'r'), 'm'))], 'shield-g-m1', true),
      group('2. Patient scatter, one reflection', [grid(inp('m_dp', symbol('Patient to wall point', 'd', 'p'), 'm'), inp('m_alpha2', 'Reflection coefficient α', ''), inp('m_A2', 'Wall area seen A', 'm²'), inp('m_dr2', symbol('Wall point to door', 'd', 'r'), 'm'))], 'shield-g-m2'),
      group('3. Head leakage scattered from the wall', [grid(inp('m_dL', symbol('Head to wall point', 'd', 'L'), 'm'), inp('m_alpha3', 'Reflection coefficient α', ''), inp('m_A3', 'Wall area seen A', 'm²'), inp('m_dr3', symbol('Wall point to door', 'd', 'r'), 'm'))], 'shield-g-m3'),
      group('4. Leakage through the inner maze wall', [grid(inp('m_dL4', 'Isocentre to door, through the wall', 'm'), inp('m_t4', 'Wall thickness', 'm'))], 'shield-g-m4'),
      group('Neutrons and capture gamma rays', [inp('n_H0', 'Neutron dose equivalent at the inner maze point per Gy at the isocentre', 'mSv/Gy'), grid(inp('n_L', 'Path from inner point to door', 'm'), inp('n_tvd', 'Tenth-distance along the maze', 'm')), inp('n_g', 'Capture gamma as a fraction of neutron dose', '')], 'shield-g-neutron'),
      group('Door', [grid(inp('m_PD', 'Design limit at the door P', 'mSv/wk'), inp('m_TD', 'Occupancy at the door', '')), inp('m_tvlPb', 'Lead TVL for the photons', 'cm'), inp('m_tvlBpe', 'Neutron tenth-thickness of borated polyethylene', 'cm')], 'shield-g-door'),
      dockBeam(), dockWork(), dockRoom());
    const total = () => mazeCalc().maze.total, sumSay = M => 'Photons at the door, before it: ' + sig(M.maze.total, 3) + ' mSv a week' + (M.neu ? '; neutrons ' + sig(M.neu.Hdoor, 3) + ' and capture gamma rays ' + sig(M.neu.Hgamma, 3) + ' mSv a week' : '') + '.';
    const mazeWords = M => (SEL ? wallSay(design().bars.find(b => b.id === SEL)) : sumSay(M) + ' The limit there is ' + sig(num(st.m_PD) / (num(st.m_TD) || 1), 3) + ' mSv a week after occupancy.');
    wb.stage.appendChild(planStage(wb, { onPick: () => words(wb, mazeWords(mazeCalc())), mark: () => ({ way: true, door: 'Door: ' + sig(total(), 3) + ' mSv/wk before it' }), describe: () => 'The way from the isocentre through the maze to the door is dashed. ' + sumSay(mazeCalc()) + (SEL ? ' ' + wallSay(design().bars.find(b => b.id === SEL)) : '') }));
    const table = tbl('shield-maze-table', 'Photon components at the door', ['Component', 'Form', '#Dose|mSv/week'], [], { stack: true });
    panel(wb, 'The four photon components at the door', [table], { span: 'all', id: 'shield-maze' });
    panel(wb, 'What the components are', [h('p', { class: 'prose', html: 'Radiation reaches the maze door only after it has scattered or leaked. This page adds four photon components at the door, each an inverse-square chain with a reflection or scatter coefficient. The coefficients <b>are not supplied</b>: enter the values from the report you are working to. The numbers shown in the example are teaching values chosen to show the size of each component, not data from a document.' })], { id: 'shield-maze-how' });
    const order = h('p', { class: 'small' });
    panel(wb, 'The door: the order of its layers', [order], { id: 'shield-door' });
    panel(wb, 'Neutrons and capture gamma rays (beams above 10 MV)', [small('Neutron fluence at the inner maze point, the fall along the maze and the capture-gamma yield depend on the beam and the room, and the methods are given in IAEA SRS-47 and NCRP 151. No value is supplied here: enter the neutron dose equivalent at the inner maze point per gray of photon dose at the isocentre, the tenth-distance of the maze, and the capture-gamma dose as a fraction of the neutron dose. The set-up “Neutrons at the maze door, 18 MV” fills teaching values only. Leave H0 at 0 for a beam of 10 MV or less.')], { id: 'shield-neutron' });
    const tiles = stripSet(wb);
    refreshers.push(() => {
      const M = mazeCalc(), d = M.door, P = num(st.m_PD) / (num(st.m_TD) || 1);
      table.setRows(M.maze.parts.map(p => [p.name, p.eq, sig(p.mSv, 3)]).concat([['Total photons at the door, before the door', '', sig(M.maze.total, 3)]]));
      tiles([{ id: 'shield-mz-total', label: 'Photons at the door, before it', value: sig(M.maze.total, 3), unit: 'mSv/wk' },
        { id: 'shield-mz-b', label: 'Photon transmission needed', value: trans(d.Bpb) }, { id: 'shield-mz-pb', label: 'Lead (photons and capture gamma)', value: isFinite(d.tPb) ? fix(d.tPb, 2) : 'enter TVL', unit: isFinite(d.tPb) ? 'cm' : '' },
        M.neu ? { id: 'shield-mz-n', label: 'Neutrons at the door', value: sig(M.neu.Hdoor, 3), unit: 'mSv/wk' } : null, M.neu ? { id: 'shield-mz-g', label: 'Capture gamma at the door', value: sig(M.neu.Hgamma, 3), unit: 'mSv/wk' } : null,
        M.neu ? { id: 'shield-mz-in', label: 'Neutrons at the inner point', value: sig(M.neu.Hin, 3), unit: 'mSv/wk' } : null, M.neu ? { id: 'shield-mz-bpe', label: 'Borated polyethylene', value: isFinite(d.tBpe) ? fix(d.tBpe, 1) : 'enter value', unit: isFinite(d.tBpe) ? 'cm' : '' } : null]);
      wb.status('Plan view, north up, to scale. The dashed line is the way through the maze to the door.');
      words(wb, mazeWords(M));
      order.innerHTML = '<b>Order of the layers.</b> From the room side: first <b>borated polyethylene</b>, which slows the neutrons down and captures them, then <b>lead</b>, which stops the photons and the capture gamma rays made in the polyethylene (IAEA handbook sect. 16.18.7 gives about 12 cm of borated polyethylene followed by about 2.5 cm of lead as typical). Reverse them and the lead sits where the neutrons are still fast, while the capture gamma rays made in the polyethylene meet no lead at all. A second maze leg or a longer maze can remove the need for a heavy door. P = ' + sig(P, 3) + ' mSv/week after occupancy.';
    });
  };

  BUILD.checks = function (wb) {
    dock(wb, group('Dose rate and criterion', [grid(inp('idrLim', 'IDR criterion', 'µSv/h'), inp('rate', 'Dose rate at 1 m', 'Gy/min'), inp('hrs', 'Averaging time', 'h/week'))], 'shield-g-rate', true), dockBeam(), dockWork(['rate', 'hrs']), dockRoom());
    const lim = () => num(st.idrLim), over = b => isFinite(lim()) && b.idr > lim();
    const tag = b => (b && b.des ? { text: sig(b.idr, 3) + ' µSv/h beam on, ' + sig(b.tadr, 3) + ' averaged', kind: !isFinite(lim()) ? '' : over(b) ? 'bad' : 'good' } : null);
    const rates = b => sig(b.idr, 3) + ' µSv/h with the beam on, ' + sig(b.tadr, 3) + ' µSv/h averaged over ' + (num(st.hrs) || 40) + ' h a week' + (isFinite(lim()) ? '; ' + (over(b) ? 'above' : 'below') + ' the criterion of ' + sig(lim(), 3) + ' µSv/h.' : '.');
    const say = b => b.name + ': ' + (b.des ? rates(b) : 'no design yet. ' + whyNot(b));
    wb.stage.appendChild(planStage(wb, { mark: () => ({ tag: tag }), say: say, onPick: () => update() }));
    const table = tbl('shield-rate-table', 'Dose rates behind each barrier', ['Point', '#Built|cm', '#Dose|mSv/week', '#TADR|µSv/h', '#IDR|µSv/h', 'Against the criterion'], []);
    panel(wb, 'Dose rates behind each barrier', [table], { span: 'all', id: 'shield-rates' });
    panel(wb, 'Weekly dose, instantaneous and averaged rate', [h('p', { class: 'prose', html: 'A barrier can meet a <b>weekly</b> limit and still let through a high dose rate while the beam is on. The <b>instantaneous dose rate</b> (IDR) is the rate with the beam on and the gantry pointing at the point; the <b>time-averaged dose rate</b> (TADR) is the weekly dose spread over the hours the beam is on. Some regulators and reports set a limit on the IDR as well. The IDR criterion in the set-up panel is a value you set: the paper by Elashmawy 2025 applies 7.5 microSv/h for a flattened beam, quoting IPEM Report 75, and argues that this can overdesign a room. What applies to you is for your regulator to say.' })], { id: 'shield-rates-how' });
    panel(wb, 'What this page leaves out', [U().callout('note', small('<b>Skyshine and ground-shine.</b> Radiation that leaves through a thin or open roof and scatters back to the ground some way off (skyshine) is not calculated on this page. It matters for rooms with a thin roof and occupied buildings nearby, and needs a method from the reports named above. Treat every roof result here as a point directly above the isocentre only.'))], { id: 'shield-rates-limits' });
    const tiles = stripSet(wb);
    refreshers.push(() => {
      const D = design(), L = lim(), has = isFinite(L), des = D.bars.filter(b => b.des), top = des.slice().sort((a, b) => b.idr - a.idr)[0], n = des.filter(over).length;
      table.setRows(des.map(b => [b.name, fix(b.built * 100, 0), sig(b.doseBuilt, 3), sig(b.tadr, 3), sig(b.idr, 3), has ? chip(!over(b), 'below criterion', 'above criterion') : '–']));
      tiles(des.map(b => ({ id: 'shield-r-' + b.id, label: b.name, value: sig(b.idr, 3), unit: 'µSv/h beam on', sub: 'averaged ' + sig(b.tadr, 3) + ' µSv/h', state: has ? (over(b) ? 'bad' : 'good') : '', stateLabel: over(b) ? 'above' : 'below' })));
      wb.status('Plan view, north up, to scale, with the dose rate at each point.', has && des.length ? { chip: n ? { text: n + (n === 1 ? ' point above the criterion' : ' points above the criterion'), kind: 'bad' } : noDesign(D) || { text: 'every point below the criterion', kind: 'good' } } : null);
      words(wb, SEL ? say(D.bars.find(z => z.id === SEL)) : top ? 'The highest rate is at the ' + top.name.toLowerCase() + ': ' + rates(top) : 'No barrier has a design yet: fill in the plan page.');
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
  let restT = 0;                                   // the meter's position waits to be said
  BUILD.survey = function (wb) {
    const c = chartIn('shield-sv-chart'), pos = () => num(st.sv_pos || 0) / 100 * wallLen(st.sv_wall);
    const model = () => { const D = design(), b = D.bars.find(z => z.id === st.sv_wall); return S.surveyModel(num(st.sv_seed) || 1, wallLen(st.sv_wall), b && b.idr ? b.idr : 2); };
    const now = m => S.surveyReading(m, pos(), num(st.sv_seed) || 1), mine = () => st.sv_log.filter(r => r.wall === st.sv_wall);
    const slide = U().slider({ id: 'shield-sv-pos', label: 'Meter position along the wall', min: 0, max: 100, step: 1, value: num(st.sv_pos) || 0, unit: '%', onChange: v => { st.sv_pos = v; save(); update(); } });
    // where the meter stands and what it shows is said once it rests, not at every step of a held key
    const rested = () => { clearTimeout(restT); restT = setTimeout(() => U().announce(sig(now(model()), 3) + ' µSv/h at ' + fix(pos(), 2) + ' m.'), 400); };
    const to = v => { slide.set(Math.max(0, Math.min(100, Math.round(v))), true); rested(); }, step = d => to(num(st.sv_pos || 0) + d);
    const measure = () => { clearTimeout(restT); const m = model(), v = now(m); st.sv_log.push({ wall: st.sv_wall, pos: pos(), val: v }); save(); update(); U().announce('Reading ' + mine().length + ': ' + sig(v, 3) + ' µSv/h at ' + fix(pos(), 2) + ' m.'); };
    dock(wb, group('Wall and meter', [pickList('sv_wall', 'Wall to survey', IDS.map(i => [i, NAMES[i]])), slide, inp('sv_seed', 'Fault number (changes the hidden gap)', '')], 'shield-g-survey', true), dockBeam(), dockWork(), dockRoom());
    const mb = U().button({ id: 'shield-sv-measure', label: 'Measure', icon: 'target', kind: 'primary', onClick: measure });
    mb.setAttribute('data-short', 'Measure'); wb.own(mb);   // the word of the key in the phone's bar
    wb.own(U().button({ id: 'shield-sv-back', label: 'Back 5 %', kind: 'quiet', size: 'small', title: 'Move the meter back 5 % of the wall', onClick: () => step(-5) }));
    wb.own(U().button({ id: 'shield-sv-on', label: 'On 5 %', kind: 'quiet', size: 'small', title: 'Move the meter on 5 % of the wall', onClick: () => step(5) }));
    wb.own(U().button({ id: 'shield-sv-clear', label: 'Clear readings', kind: 'quiet', size: 'small', onClick: () => { st.sv_log = []; st.sv_shown = false; save(); update(); U().announce('Readings cleared.'); } }));
    wb.own(U().button({ id: 'shield-sv-reveal', label: 'Reveal the gap', kind: 'quiet', size: 'small', onClick: () => { st.sv_shown = true; save(); update(); U().announce(said()); } }));
    const said = () => { const m = model(); return st.sv_shown ? 'The gap is at ' + fix(m.at, 2) + ' m on the ' + NAMES[st.sv_wall].toLowerCase() + ', about ' + fix(m.width * 2, 2) + ' m wide, and lets through about ' + fix(m.factor, 0) + ' times the designed dose rate.' : mine().length + (mine().length === 1 ? ' reading' : ' readings') + ' on this wall.'; };
    const plan = planStage(wb, { keys: 'The arrow keys move the meter along the wall, Enter takes a reading', describe: () => 'The meter stands at ' + fix(pos(), 2) + ' m of ' + fix(wallLen(st.sv_wall), 2) + ' m along the ' + NAMES[st.sv_wall].toLowerCase() + ' and shows ' + sig(now(model()), 3) + ' µSv/h. ' + said(),
      mark: () => ({ plain: true, meter: { id: st.sv_wall, f: num(st.sv_pos || 0) / 100, reads: mine().map(r => r.pos / wallLen(st.sv_wall)), gap: st.sv_shown ? model().at / wallLen(st.sv_wall) : undefined } }),
      onKey: ev => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key]; if (d) { step(d * (ev.shiftKey ? 10 : 1)); return true; } if (ev.key === 'Home') { to(0); return true; } if (ev.key === 'End') { to(100); return true; } if (ev.key === 'Enter' || ev.key === ' ') { measure(); return true; } return false; },
      onPoint: (x, y, G) => { const up = st.sv_wall === 'W' || st.sv_wall === 'E', a = meterAt(G, st.sv_wall, 0), z = meterAt(G, st.sv_wall, 1), p = up ? (y - G.Y(a[1])) / (G.Y(z[1]) - G.Y(a[1])) : (x - G.X(a[0])) / (G.X(z[0]) - G.X(a[0])); to(100 * p); } });
    wb.panes([{ id: 'readings', title: 'Readings along the wall', el: c.el }, { id: 'plan', title: 'Where the meter stands', el: plan }]);
    wb.trace({ chart: c.chart });
    panel(wb, 'Surveying a finished room', [h('p', { class: 'prose', html: 'After a bunker is built, the physicist surveys the outside of every barrier with a calibrated meter, beam on, gantry pointing at the wall. A void in the concrete, a gap round a duct or a missing block shows as a narrow rise in the reading. Here one wall of the finished room has a hidden gap. Walk the meter along the wall, press <b>Measure</b> and look for the rise. The background level is what the design predicts behind that wall at its built thickness.' })], { id: 'shield-sv-how' });
    panel(wb, 'What this survey leaves out', [dim('This is a simulation: the gap, its width and its strength come from the fault number, and the noise is a few per cent. A real survey also uses scatter-corrected readings, the meter\'s response to a pulsed beam and the neutron response above 10 MV.')], { id: 'shield-sv-limits' });
    const tiles = stripSet(wb);
    refreshers.push(() => {
      const m = model(), len = wallLen(st.sv_wall), log = mine(), pts = log.map(r => [r.pos, r.val]).sort((a, b) => a[0] - b[0]);
      tiles([{ id: 'shield-sv-now', label: 'Meter now', value: sig(now(m), 3), unit: 'µSv/h' }, { id: 'shield-sv-at', label: 'Position', value: fix(pos(), 2), unit: 'm along the wall' }, { id: 'shield-sv-bg', label: 'Background by design', value: sig(m.base, 3), unit: 'µSv/h' }]);
      c.chart.set({ x: { label: 'Position along the wall', unit: 'm', min: 0, max: isFinite(len) ? len : 10 }, y: { label: 'Dose rate', unit: 'µSv/h', min: 0, max: pts.length ? undefined : 2 * m.base }, series: pts.length ? [{ name: 'Readings', pts: pts, type: 'line', markers: 'circle' }] : [],
        marks: [{ x: pos(), label: 'meter' }].concat(st.sv_shown ? [{ x: m.at, label: 'gap' }] : []), label: 'Survey readings along the wall', empty: 'Press Measure to take the first reading.' });
      if (!st.sv_shown) { const hits = log.filter(r => Math.abs(r.pos - m.at) <= m.width && r.val >= 3 * m.base); if (hits.length) W3.done('shielding-survey-gap', { stars: 1 + (log.length <= 8 ? 1 : 0) + (log.length <= 5 ? 1 : 0), value: log.length, unit: 'readings' }); else if (log.length) W3.prog('shielding-survey-gap', Math.min(0.8, log.length / 12)); }
      wb.status('0 m is the ' + (st.sv_wall === 'W' || st.sv_wall === 'E' ? 'north' : 'west') + ' end of the ' + NAMES[st.sv_wall].toLowerCase() + '.');
      words(wb, said(), true);
    });
  };

  // ---------- comparison with the Monte Carlo ----------
  let mcState = null;                              // the last run: { mat, spec, t, n, done, res, stop, live }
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
  BUILD.compare = function (wb) {
    const specs = Object.keys(BL.SPECTRA || {}).filter(k => /^mv\d+$/.test(k) || k === 'co60').map(k => [k, (BL.SPECTRA[k].name || k)]);
    const energyOf = { mv6: '6', mv10: '10', mv15: '15', mv18: '18', co60: 'co60' };
    dock(wb, group('Slab and beam', [pickList('mc_mat', 'Material', [['steel', 'Steel (iron in the engine)'], ['concrete', 'Concrete (2.3 g/cm³ in the engine)'], ['lead', 'Lead']]), pickList('mc_spec', 'Generic beam', specs), grid(inp('mc_t', 'Thickness', 'cm'), inp('mc_n', 'Histories', '')), pickList('set', 'Data set', [['ncrp', 'First and equilibrium (NCRP 151 pair)'], ['iaea', 'Single values (IAEA SRS-47)']])], 'shield-g-slab', true));
    const c = chartIn('shield-mc-chart');
    wb.panes([{ id: 'curve', title: 'Transmission of the slab', el: c.el }]);
    wb.trace({ chart: c.chart });
    const table = tbl('shield-mc-table', 'Transmission of the slab', ['Quantity', 'Transmission', 'In tenth-value layers'], []), note = h('div', { class: 'stack' });
    panel(wb, 'The run against the tabulated layers', [table, note], { span: 'all', id: 'shield-mc' });
    panel(wb, 'What is compared', [h('p', { class: 'prose', html: 'The tabulated tenth-value layers are measured or calculated for real spectra in real concrete. This page lets the program\'s own Monte Carlo do the same job for its <b>generic</b> beam spectrum: an infinitely wide beam on a slab, and a collector behind it that counts everything that arrives, scattered or not (broad-beam geometry). The transmission is the share of the beam energy that gets through, which stands in for the dose ratio. The run is split into small slices so the page stays responsive, and the uncertainty is the engine\'s own statistical estimate.' })], { id: 'shield-mc-how' });
    panel(wb, 'Reference run and limits', [U().callout('note', small('<b>Reference run.</b> This program\'s earlier runs for 6 MV through steel gave transmissions of 9.67% at 10 cm, 0.864% at 20 cm and 0.080% at 30 cm, with tenth-value layers of 9.9 cm (first) and 9.7 cm (later). Run 6 MV, steel, 10 cm, 300 000 histories: the answer should agree within a statistical uncertainty of under 1%. <b>Limits.</b> The engine is a 2D slice with 3D directions, has no Rayleigh scattering or fluorescence, no photoneutrons, and its spectra are generic models, not any manufacturer\'s beam. Concrete is 2.3 g/cm³ here, against 2.35 in the published tables, and the published values include the spread of real compositions.'))], { id: 'shield-mc-ref' });
    const tiles = stripSet(wb), tvOf = () => tvlTable(st.mc_mat, energyOf[st.mc_spec], st.set);
    const same = J => J.mat === st.mc_mat && J.spec === st.mc_spec && J.t === num(st.mc_t), mine = () => (mcState && mcState.res && same(mcState) ? mcState : null);
    const sentence = J => sig(J.t, 3) + ' cm of ' + J.mat + ', Monte Carlo after ' + fmt.count(J.done) + ' histories: ' + sig(J.res.share * 100, 3) + ' % gets through, ± ' + sig(J.res.share * 100 * J.res.rel, 2) + ' (1 sigma).';
    const render = () => {
      if (mcState && mcState.live && !same(mcState)) { halt('Stopped, because the slab was changed: press Run for this one.'); return; }      // halt draws the page again
      const t = num(st.mc_t), tv = tvOf(), J = mine(), res = J && J.res, est = tv && isFinite(t) ? S.transmission(t, tv.t1, tv.te) : NaN, ratio = res && res.share > 0 && isFinite(est) ? res.share / est : NaN, rows = [];
      if (res) rows.push(['Monte Carlo, ' + fmt.count(J.done) + ' histories' + (J.done < J.n ? ' so far' : ''), sig(res.share * 100, 3) + ' % ± ' + sig(res.share * 100 * res.rel, 2) + ' (1 sigma)', res.share > 0 ? 'n = ' + sig(-Math.log10(res.share), 3) + ' TVLs' : '–']);
      if (isFinite(est)) rows.push(['Tenth-value layer estimate (TVL1 ' + sig(tv.t1) + ', TVLe ' + sig(tv.te) + ' cm)', sig(est * 100, 3) + ' %', 'n = ' + sig(-Math.log10(est), 3) + ' TVLs']);
      else rows.push(['Tenth-value layer estimate', 'no tabulated value for this material and beam', '']);
      table.setRows(rows); BL.clear(note);
      if (tv) note.appendChild(dim('TVL source: ' + tv.src + '.'));
      if (isFinite(ratio)) note.appendChild(h('p', { class: 'small', text: 'Monte Carlo over the tabulated estimate: ' + sig(ratio, 3) + '. The generic spectrum, the density and the geometry all differ from the tabulated measurements, so a ratio within tens of per cent is typical, and the ratio grows with thickness because any error in the tenth-value layer is multiplied.' }));
      tiles([{ id: 'shield-mc-b', label: 'Monte Carlo transmission', value: res ? sig(res.share * 100, 3) : '–', unit: res ? '%' : '', sub: res ? '± ' + sig(res.share * 100 * res.rel, 2) + ' (1 sigma)' : mcState && mcState.live ? 'running' : 'press Run' }, { id: 'shield-mc-e', label: 'Tenth-value layer estimate', value: isFinite(est) ? sig(est * 100, 3) : '–', unit: isFinite(est) ? '%' : '', sub: isFinite(est) ? '' : 'no tabulated value' }, { id: 'shield-mc-r', label: 'Monte Carlo over the estimate', value: isFinite(ratio) ? sig(ratio, 3) : '–' }]);
      const top = Math.max(20, isFinite(t) && t > 0 ? Math.min(150, t * 1.6) : 40), line = []; if (tv) for (let i = 0; i <= 80; i++) line.push([top * i / 80, 100 * S.transmission(top * i / 80, tv.t1, tv.te)]);
      c.chart.set({ x: { label: 'Slab thickness', unit: 'cm', min: 0, max: top }, y: { label: 'Transmission', unit: '%', log: true, max: 100, min: line.length ? undefined : 0.01 },
        series: (tv ? [{ name: 'Tenth-value layer estimate', pts: line }] : []).concat(res && res.share > 0 ? [{ name: 'Monte Carlo', pts: [[t, res.share * 100]], width: 0, markers: 'circle' }] : []), marks: t > 0 && t <= top ? [{ x: t, label: 'this slab' }] : [], legendAlways: true, label: 'Transmission against thickness', empty: 'No tabulated layers for this material and beam. Press Run to see the Monte Carlo.' });
      if (!(mcState && mcState.live)) wb.status(mcState && mcState.res && !J ? 'The last run was for another slab: press Run for this one.' : 'An infinitely wide beam on a slab, with a collector behind it.');
      words(wb, res ? sentence(J) : '', true);
    };
    const run = U().button({ id: 'shield-mc-run', label: 'Run', icon: 'play', kind: 'primary', onClick: () => { if (mcState && mcState.live) halt(true); else start(); } });
    wb.own(run);
    // say: true when Stop was pressed, or the reason in words
    const halt = (say, leaving) => {
      const J = mcState; if (!J || !J.live) return;
      J.live = false; J.stop = true; run.setLabel('Run', 'play');
      const end = J.done >= J.n, why = typeof say === 'string' ? say : say ? 'Stopped. ' + (J.res ? sentence(J) : '') : '';
      wb.busy(false, { done: end, say: end ? sentence(J) : undefined });
      if (!end && why) U().announce(why);      // the frame says the end of a run that is done, not that of one stopped early
      if (alive && !leaving) render();
    };
    function start() {
      const mat = st.mc_mat, t = num(st.mc_t), n = Math.max(2000, Math.min(num(st.mc_n) || 300000, 3000000));
      if (!(t > 0) || t > 120) { BL.toast('Enter a thickness between 0 and 120 cm.'); return; }
      const J = mcState = { stop: false, live: true, done: 0, n: n, mat: mat, spec: st.mc_spec, t: t, res: null };
      run.setLabel('Stop', 'stop');
      wb.busy(true, { label: 'Monte Carlo run', value: 0, max: n, text: 'Running: 0 of ' + fmt.count(n) + ' histories', stop: () => halt(true) });
      let bench = null, shown = 0;
      const slice = () => {
        if (J.stop || !alive) return;
        if (!bench) { bench = new BL.Bench(); bench.load(mcScene(mat, J.spec, t)); BL.B.seed(5); }      // after the first frame, so the press is answered at once
        const t0 = performance.now();
        do { BL.B.run(bench.W, bench.beams, 250); J.done += 250; } while (performance.now() - t0 < 12 && J.done < n);
        const r = bench.regionReading(3), end = J.done >= n; J.res = { share: r.share, rel: r.rel };
        wb.busy(true, { value: Math.min(J.done, n), max: n, text: 'Running: ' + fmt.count(Math.min(J.done, n)) + ' of ' + fmt.count(n) + ' histories' });
        if (end || t0 - shown > 150) { shown = t0; render(); }
        if (end) halt(); else requestAnimationFrame(slice);
      };
      requestAnimationFrame(slice);
    }
    stopMC = () => halt(false, true);
    refreshers.push(render);
  };

  // ---------- other rooms: five worksheets, one at a time on the stage; the others keep their results in their own panel ----------
  const ROOMS = [['hdr', 'HDR brachytherapy'], ['imaging', 'Imaging room'], ['nucmed', 'Nuclear medicine'], ['ct', 'CT simulator'], ['kv', 'Kilovoltage unit']];
  const cm = (t, d, none) => ({ value: isFinite(t) ? fix(t, d) : none || 'enter TVL', unit: isFinite(t) ? 'cm' : '' });
  const generic = (id, o) => {
    if (!(num(o.K1) > 0)) return { empty: 'Enter the air kerma in the set-up panel to see the result.', tiles: [{ id: 'shield-' + id + '-t', label: 'Thickness', value: '–', sub: 'enter the air kerma' }] };
    const r = S.generic({ P: num(o.P), d: num(o.d), K1: num(o.K1), U: num(o.U), T: num(o.T), tvl: num(o.tvl) });
    return { rings: [{ r: num(o.d), at: -0.7, text: 'point at ' + fix(num(o.d), 2) + ' m' }], say: 'The point needs a transmission of ' + trans(r.B) + ', ' + sig(r.n, 3) + ' tenth-value layers.',
      tiles: [Object.assign({ id: 'shield-' + id + '-t', label: 'Thickness' }, cm(r.t, 1)), { id: 'shield-' + id + '-u', label: 'Unshielded at the point', value: sig(r.unshielded, 3), unit: 'mGy/wk' }, { id: 'shield-' + id + '-b', label: 'Transmission needed', value: trans(r.B) }, { id: 'shield-' + id + '-n', label: 'Tenth-value layers', value: sig(r.n, 3) }] };
  };
  const imagingNow = () => S.imagingRoom({ patients: num(st.im_n), Kp: num(st.im_Kp), tr: num(st.im_tr), Ks: num(st.im_Ks), dP: num(st.im_dP), dS: num(st.im_dS), U: num(st.im_U), P: num(st.im_P), T: num(st.im_T), tvl: num(st.im_tvl) });
  // each worksheet: its boxes, its words, and calc() -> { tiles, rings, say, empty }
  const SHEET = {
    hdr: { title: 'HDR brachytherapy room (iridium-192): every wall is a primary barrier', text: 'The source can be anywhere in the room, so U = 1 for every wall and the patient\'s attenuation is ignored. The workload is the source activity times the air-kerma-rate constant times the beam-on time. The defaults are those of the IAEA handbook worked example (sect. 16.19): 370 GBq, 10 patients a day, 5 days a week, 10 minutes each, and 111 µGy m²/(GBq h) for iridium-192 (the design value of that example; a bare point source has about 109), together about 340 mGy m² a week. Enter the tenth-value layer of your wall material for iridium-192 from your report. For orientation, broad-beam layers in published Monte Carlo data (Papagiannis et al. 2008): 18.0 cm of concrete for the first and 13.9 cm for the later ones; 1.1 cm and 1.9 cm of lead. The single layer asked for here is used for every factor of ten, the first included, so take the thickness from a curve where you can: the Safety page of the brachytherapy bench does.',
      kids: () => [grid(inp('h_act', 'Source activity', 'GBq'), inp('h_gam', 'Air-kerma-rate constant', 'µGy m²/(GBq h)'), inp('h_pts', 'Patients per day', ''), inp('h_days', 'Days per week', ''), inp('h_min', 'Source out per patient', 'min')), grid(inp('h_d', 'Distance from source to point', 'm'), inp('h_P', 'Design limit P', 'mSv/wk'), inp('h_T', 'Occupancy T', ''), inp('h_tvl', 'Tenth-value layer', 'cm'))],
      calc() {
        const H = S.hdr({ activity: num(st.h_act), gamma: num(st.h_gam), pts: num(st.h_pts), days: num(st.h_days), minutes: num(st.h_min), d: num(st.h_d), P: num(st.h_P), T: num(st.h_T), tvl: num(st.h_tvl) });
        return { rings: [{ r: num(st.h_d), at: -0.7, text: 'point at ' + fix(num(st.h_d), 2) + ' m: ' + sig(H.n, 3) + ' tenth-value layers' }], say: 'The point needs a transmission of ' + trans(H.B) + ', ' + sig(H.n, 3) + ' tenth-value layers.',
          tiles: [Object.assign({ id: 'shield-hdr-t', label: 'Thickness' }, cm(H.t, 1)), { id: 'shield-hdr-n', label: 'Tenth-value layers', value: sig(H.n, 3) }, { id: 'shield-hdr-b', label: 'Transmission B = P d² / (W T)', value: trans(H.B) }, { id: 'shield-hdr-w', label: 'Workload W', value: trans(H.W), unit: 'mGy m²/wk' }, { id: 'shield-hdr-h', label: 'Source out per week', value: sig(H.hours, 3), unit: 'h' }] };
      } },
    imaging: { title: 'Imaging room: radiography or fluoroscopy (teaching worksheet)', text: 'The weekly air kerma at 1 m has two parts: the <b>primary</b> beam that reaches a wall (reduced by the image receptor and grid, whose transmission stands in the set-up panel) and the <b>secondary</b> radiation (scatter from the patient plus tube leakage). A wall the beam strikes gets both; any other wall only the secondary part. The barrier is B = P d² ÷ (K<sub>1</sub> U T), as for every room on this page. The pre-filled numbers are <b>teaching values</b>, not measured or published ones: replace the air kerma per patient and the tenth-value layer with the values from the method you follow (for example the report for diagnostic x-ray facilities, or your regulator\'s guide) and from your own tube output.',
      kids: () => [inp('im_n', 'Patients per week', ''), inp('im_Kp', 'Primary air kerma at 1 m per patient', 'mGy'), inp('im_tr', 'Receptor and grid transmission', '×'), inp('im_Ks', 'Scatter and leakage air kerma at 1 m per patient', 'mGy'), inp('im_dP', 'Distance to the wall the beam strikes', 'm'), inp('im_dS', 'Distance to a wall it never strikes', 'm'), inp('im_U', 'Use factor U of the struck wall', ''), grid(inp('im_P', 'Design limit P', 'mSv/wk'), inp('im_T', 'Occupancy T', '')), inp('im_tvl', 'Tenth-value layer at your tube voltage', 'cm')],
      calc() {
        const I = imagingNow();
        return { rings: [{ r: num(st.im_dP), at: Math.PI + 0.6, text: 'struck wall, ' + fix(num(st.im_dP), 2) + ' m' }, { r: num(st.im_dS), at: -0.6, text: 'other wall, ' + fix(num(st.im_dS), 2) + ' m' }], say: 'The wall the beam strikes needs a transmission of ' + trans(I.struck.B) + ', the other wall ' + trans(I.secondary.B) + '.',
          tiles: [Object.assign({ id: 'shield-im-tp', label: 'Wall the beam strikes: barrier' }, cm(I.struck.t, 2)), { id: 'shield-im-u', label: 'Wall the beam strikes: unshielded', value: sig(I.struck.unshielded, 3), unit: 'mGy/wk' }, Object.assign({ id: 'shield-im-ts', label: 'Other wall: barrier' }, cm(I.secondary.t, 2)), { id: 'shield-im-us', label: 'Other wall: unshielded', value: sig(I.secondary.unshielded, 3), unit: 'mGy/wk' }] };
      },
      more() {
        const t = tbl('shield-im-table', 'Imaging room, wall by wall', ['Wall', '#Unshielded|mGy/wk', '#Transmission B', '#Tenth-value layers', '#Barrier|cm'], []), row = (n, r) => [n, sig(r.unshielded, 3), trans(r.B), sig(r.n, 3), isFinite(r.t) ? fix(r.t, 2) : '–'];
        return { el: [t, dim('Air kerma of 1 mGy is taken as 1 mSv, which is conservative at diagnostic energies. The tenth-value layer is taken as constant: at diagnostic energies it grows with thickness, so use the transmission curve for your voltage when you design for real.')], paint() { const I = imagingNow(); t.setRows([row('Struck wall (primary and secondary)', I.struck), row('Struck wall, primary part only', I.primary), row('Wall not struck (secondary)', I.secondary)]); } };
      } },
    nucmed: { title: 'Nuclear medicine room: a patient who stays for a while (teaching worksheet)', text: 'A patient who has been given activity A<sub>0</sub> is a source that decays as 2<sup>−t/T<sub>½</sub></sup> (physical decay only: no excretion, which is conservative). Over a stay of <i>s</i> hours the air kerma at 1 m is A<sub>0</sub> Γ (T<sub>½</sub> ÷ ln 2)(1 − 2<sup>−s/T<sub>½</sub></sup>), with Γ the air-kerma-rate constant in µGy m² MBq<sup>−1</sup> h<sup>−1</sup>. The values pre-filled are <b>typical teaching values for technetium-99m</b> (half-life 6.01 h; Γ about 0.018, not read from a document here): take Γ and the tenth-value layer from the reference you work to. Self-absorption in the patient is not allowed for unless you enter a factor below 1.',
      kids: () => [inp('nm_A', 'Administered activity', 'MBq'), inp('nm_g', 'Air-kerma-rate constant Γ', 'µGy m²/(MBq h)'), inp('nm_th', 'Physical half-life', 'h'), inp('nm_stay', 'Time the patient spends in the room', 'h'), inp('nm_at', 'Self-absorption factor', '×'), grid(inp('nm_pts', 'Patients per week', ''), inp('nm_d', 'Distance to the point', 'm'), inp('nm_P', 'Design limit P', 'mSv/wk'), inp('nm_T', 'Occupancy T', ''), inp('nm_tvl', 'Tenth-value layer', 'cm'))],
      calc() {
        const N = S.nucmedRoom({ A0: num(st.nm_A), gamma: num(st.nm_g), Thalf: num(st.nm_th), stay: num(st.nm_stay), attn: num(st.nm_at), patients: num(st.nm_pts), d: num(st.nm_d), P: num(st.nm_P), T: num(st.nm_T), tvl: num(st.nm_tvl) });
        return { rings: [{ r: num(st.nm_d), at: -0.7, text: 'point at ' + fix(num(st.nm_d), 2) + ' m: ' + sig(N.unshielded, 3) + ' mGy/wk unshielded' }], say: 'The point needs a transmission of ' + trans(N.B) + ' over a week.',
          tiles: [Object.assign({ id: 'shield-nm-t', label: 'Barrier' }, cm(N.t, 2, N.B >= 1 ? 'none needed' : '')), { id: 'shield-nm-b', label: 'Transmission needed', value: trans(N.B) }, { id: 'shield-nm-u', label: 'Weekly, unshielded at the point', value: sig(N.unshielded, 3), unit: 'mGy/wk' }, { id: 'shield-nm-k', label: 'Air kerma at 1 m per patient', value: sig(N.Kpat, 3), unit: 'mGy' }, { id: 'shield-nm-int', label: 'Time-integrated factor', value: sig(N.integ, 3), unit: 'h' }] };
      } },
    ct: { title: 'CT simulator: scatter air kerma per scan', text: 'A published, cited method for the scatter and leakage from a CT scanner was not read for this page, so the worksheet only does the arithmetic: you supply the scatter air kerma at 1 m for one scan (or one patient) from the method you are following, and the number of scans per week; the page gives the unshielded dose at your distance, the transmission needed and the thickness for a tenth-value layer you enter.',
      kids: () => [grid(inp('c_scans', 'Scans per week', ''), inp('c_d', 'Distance to the point', 'm')), inp('c_k1', 'Scatter air kerma at 1 m per scan', 'mGy'), grid(inp('c_P', 'Design limit P', 'mSv/wk'), inp('c_T', 'Occupancy T', '')), inp('c_tvl', 'Tenth-value layer', 'cm')],
      calc: () => generic('ct', { K1: num(st.c_scans) * num(st.c_k1), P: st.c_P, d: st.c_d, U: 1, T: st.c_T, tvl: st.c_tvl }) },
    kv: { title: 'Kilovoltage room', text: 'For an orthovoltage or superficial unit the barrier is designed the same way from the weekly air kerma at 1 m. Enter the unshielded weekly air kerma at 1 m (from the tube output, the current-time product per week and the field you use), the use factor and the tenth-value layer of your material at your tube potential. No kilovoltage attenuation data were read for this page.',
      kids: () => [inp('k_K1', 'Weekly air kerma at 1 m', 'mGy'), grid(inp('k_U', 'Use factor U', ''), inp('k_d', 'Distance to the point', 'm'), inp('k_P', 'Design limit P', 'mSv/wk'), inp('k_T', 'Occupancy T', '')), inp('k_tvl', 'Tenth-value layer', 'cm')],
      calc: () => generic('kv', { K1: st.k_K1, P: st.k_P, d: st.k_d, U: st.k_U, T: st.k_T, tvl: st.k_tvl }) },
  };
  // values that came with a room's set-up go with the room picked: the set-up of that room, or none (rooms) where it has none
  const roomSet = id => id === 'rooms' || !!(PRESET[id] && PRESET[id].room);
  BUILD.rooms = function (wb) {
    const NAME = Object.fromEntries(ROOMS), cur = NAME[st.room] ? st.room : 'hdr', ids = [cur].concat(ROOMS.map(r => r[0]).filter(r => r !== cur));
    wb.own(U().select({ id: 'shield-room', label: null, ariaLabel: 'Room on the stage', items: ROOMS, value: cur, onChange: v => { if (roomSet(st.from)) { keepCopy(); st.from = PRESET[v] ? v : 'rooms'; } st.room = v; U().keepFocus(() => go('rooms')); } }));
    dock(wb, ...ids.map(id => group(NAME[id], SHEET[id].kids(), 'shield-g-' + id, id === cur)));
    wb.stage.appendChild(planStage(wb, { mark: () => ({ rings: SHEET[cur].calc().rings || [] }), still: true, describe: () => { const r = SHEET[cur].calc(); return NAME[cur] + ' worksheet, on the outline of the shared plan. ' + (r.empty || r.say); } }));
    const parts = ids.map(id => {
      const s = SHEET[id], out = h('div', { class: 'ui-tiles' }), more = s.more ? s.more() : null;
      panel(wb, s.title, [h('p', { class: 'small', html: s.text }), id === cur ? null : out, more ? more.el : null], { id: 'shield-sheet-' + id });
      return { id: id, more: more, put: id === cur ? stripSet(wb) : tileSet(els => { BL.clear(out); els.forEach(e => out.appendChild(e)); }) };
    });
    wb.panels.appendChild(limitsLine());
    refreshers.push(() => {
      for (const p of parts) {
        const r = SHEET[p.id].calc(); p.put(r.tiles); if (p.more) p.more.paint();
        if (p.id === cur) words(wb, r.empty || r.say);
      }
      wb.status('The outline of the shared plan, to scale: the source stands at the isocentre and a ring is drawn at the distance typed.');
    });
  };

  BUILD.report = function (wb) {
    dock(wb, dockBeam(true), dockWork(), dockRoom());
    wb.stage.appendChild(planStage(wb, { onPick: () => words(wb, designWords(design())) }));
    wb.own(U().button({ id: 'shield-copy', label: 'Copy the report', icon: 'copy', onClick: () => BL.copy(S.report(), 'Report copied') }));
    wb.own(U().button({ id: 'shield-load', label: 'Load the worked example', size: 'small', onClick: () => load('example') }));
    wb.own(U().button({ id: 'shield-blank', label: 'Start a blank design', kind: 'quiet', size: 'small', onClick: () => blank() }));
    const pre = h('pre', { id: 'shield-report', class: 'well shield-report' });
    panel(wb, 'The report: every number with its equation and source', [pre], { span: 'all', id: 'shield-report-panel' });
    const tiles = stripSet(wb);
    refreshers.push(() => { const D = design(); pre.textContent = S.report(); tiles(D.bars.filter(b => b.des).map(wallTile).concat(loadTiles(D))); designStatus(wb, D); words(wb, designWords(D)); });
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
  BUILD.mysurvey = function (wb) {
    const held = BL.importer.recall(SURVEY_KEY); if (held && !svRows.length) svRows = held.rows2 || takeSurvey(held);
    const status = h('p', { class: 'small muted', id: 'shield-sv2-status' });
    const loadIn = () => BL.importer.open({ accept: ['table'], title: 'Your survey readings', help: 'One row per point of interest: its name (W, E, N, S, C or west, east, north, south, roof) and the meter reading. A dose-rate column (Gy/min at 1 m while you measured) and a conditions column are optional. Use room and equipment details only: no names or patient numbers.', sample: surveySample,
      columns: [{ id: 'point', label: 'Point of interest', match: /point|loc|wall|name|pos/i, index: 0 }, { id: 'reading', label: 'Meter reading', match: /read|rate|dose|sv/i, index: 1, units: [['µSv/h', 1], ['nSv/h', 0.001], ['mSv/h', 1000]] },
        { id: 'rate', label: 'Linac dose rate while measuring', required: false, match: /gy|rate.*min|mu|output/i, units: [['Gy/min', 1], ['cGy/min', 0.01]] }, { id: 'cond', label: 'Conditions', required: false, match: /cond|gantry|angle|note|field/i }, { id: 'hours', label: 'Beam-on hours per week at this point', required: false, match: /hour|h\/wk|time/i }],
      onData: res => { svRows = takeSurvey(res); res.rows2 = svRows; BL.importer.remember(SURVEY_KEY, res, res.keep ? true : undefined); if (res.fromSample) { st.tab = 'mysurvey'; } update(); } });
    wb.own(U().button({ id: 'shield-sv2-load', label: 'Load my readings', icon: 'download', onClick: loadIn }));
    dock(wb, group('Your survey readings', [status, h('div', { class: 'row' }, BL.importer.clearButton(SURVEY_KEY, () => { svRows = []; update(); })), BL.importer.privacyNote(), h('p', { class: 'small muted', text: 'The design on the Plan page gives the predicted dose rate behind each wall, at the dose rate under Weekly dose conversion. Your readings are scaled to that dose rate if you give the dose rate you measured at.' })], 'shield-g-own', true),
      group('Weekly dose conversion', [inp('rate', 'Dose rate the design assumes', 'Gy/min'), h('p', { class: 'small muted', id: 'shield-sv2-hours', text: '' }), h('p', { class: 'small muted', text: 'Weekly dose at a point = reading, scaled to the design dose rate, times the beam-on hours that point sees. The beam-on time is the weekly workload divided by the dose rate (for a primary wall, times its use factor of 0.25 as in the design; for a secondary wall, the leakage workload). Occupancy then multiplies it before it meets the limit P. Give a Beam-on hours column to use your own.' })], 'shield-g-conv'), dockBeam(), dockWork(['rate']), dockRoom());
    let ROWS = [];
    const c = chartIn('shield-sv2-chart'), of = b => (b ? ROWS.filter(r => r.id === b.id) : []);
    // the readings at a wall, on the plan: the largest of them against the prediction
    const top = b => of(b).sort((p, q) => q.scaled - p.scaled)[0], result = b => { const l = of(b); return l.some(r => r.meets === false) ? 'bad' : l.some(r => r.meets === true) ? 'good' : ''; };
    const tag = b => { const w = top(b); return w ? { text: 'read ' + sig(w.scaled, 3) + ', predicted ' + (isFinite(w.pred) ? sig(w.pred, 3) : '–') + ' µSv/h', kind: result(b) } : { text: b && b.des ? 'no reading here' : 'no design yet', kind: '' }; };
    const say = b => b.name + ': ' + (top(b) ? tag(b).text + ', ' + ({ bad: 'the weekly dose exceeds the limit.', good: 'the weekly dose meets the limit.' }[result(b)] || 'no limit for this point.') : 'no reading here.');
    const plan = planStage(wb, { mark: () => ({ tag: tag }), say: say, onPick: () => update() });
    wb.panes([{ id: 'chart', title: 'Measured and predicted dose rate', el: c.el }, { id: 'plan', title: 'Where the points are', el: plan }]);
    wb.trace({ chart: c.chart });
    const cols = ['Point', 'Barrier', '#Reading|µSv/h', '#Scaled|µSv/h', '#Predicted|µSv/h', '#Measured ÷ predicted', '#Weekly dose|mSv', '#T × weekly|mSv', '#Limit P|mSv/wk', 'Result'];
    const table = tbl('shield-sv2-table', 'Your readings against the design', cols, [], { empty: 'Nothing to compare yet.' });
    panel(wb, 'Your readings against the design', [table], { span: 'all', id: 'shield-sv2-panel' });
    panel(wb, 'What this comparison assumes', [h('ul', { class: 'prose small' },
      h('li', { text: 'The reading is a dose-equivalent rate in µSv per hour (nSv and mSv per hour are converted) taken behind the barrier with the beam on and the gantry pointing at it (for a secondary wall, any gantry angle with the maximum field).' }),
      h('li', { text: 'The prediction is the instantaneous dose rate from the Dose rates tab for the barrier as built (or the thickness you entered), at the dose rate you set. If you give the dose rate you measured at, the reading is scaled in proportion.' }),
      h('li', { text: 'A ratio above 1 means more than predicted. The flag at 1.5 is a teaching value, not a regulatory criterion: survey meters, pulsed beams, scatter and conservatism in the design all move it, so investigate and repeat rather than conclude.' }),
      h('li', { text: 'The weekly dose uses the hours and use factor shown, and is compared with the design limit P after multiplying by the occupancy T from the design table. Your regulator sets P and T, not this page.' }))], { span: 'all' });
    const tiles = stripSet(wb);
    refreshers.push(() => {
      const D = design(), rate = num(st.rate) || 0, hP = rate > 0 ? D.wl.Wiso * 0.25 / (rate * 60) : 0, hS = rate > 0 ? D.wl.WL / (rate * 60) : 0, rows = ROWS = S.surveyOwn(svRows, D.bars, { rate: rate, hPrim: hP, hSec: hS });
      BL.shielding.last = { rows: rows, hPrim: hP, hSec: hS };
      { const hp = BL.$('shield-sv2-hours'); if (hp) hp.textContent = rate > 0 ? 'With these inputs: beam-on ' + fix(D.wl.Wiso / (rate * 60), 2) + ' h per week in all, so ' + fix(hP, 2) + ' h toward a primary wall and ' + fix(hS, 2) + ' h for a secondary wall.' : ''; }
      status.textContent = rows.length ? 'Your survey: ' + rows.length + ' readings' + (held && held.name ? ' from ' + held.name : '') + '.' : 'No readings loaded yet. Load your own, or the sample.';
      const nm = rows.filter(r => r.meets === true).length, nb = rows.filter(r => r.meets === false).length, hi = rows.filter(r => r.high).length, worst = rows.reduce((a, r) => (isFinite(r.ratio) && r.ratio > a ? r.ratio : a), 0);
      // a reading whose point is no wall of the plan, or whose wall has no limit, has not met anything
      const lost = rows.filter(r => !r.id).length, open = rows.length - nm - nb, openSay = lost ? lost + (lost === 1 ? ' point' : ' points') + ' not recognised' : open + (open === 1 ? ' point' : ' points') + ' without a limit';
      tiles([{ id: 'shield-sv2-meet', label: 'Meet the weekly limit', value: nm, unit: 'of ' + (nm + nb), state: nb ? 'bad' : open ? 'warn' : rows.length ? 'good' : '', stateLabel: nb ? nb + ' exceed' : open ? openSay : 'all meet' }, { id: 'shield-sv2-high', label: 'Above 1.5 × predicted', value: hi, state: hi ? 'warn' : rows.some(r => r.high === false) ? 'good' : '', stateLabel: hi ? 'investigate' : 'none' }, { id: 'shield-sv2-worst', label: 'Largest measured ÷ predicted', value: worst ? fix(worst, 2) : '–' }, { id: 'shield-sv2-n', label: 'Points surveyed', value: rows.length }]);
      table.setRows(rows.map(r => [r.point + (r.cond ? ' (' + r.cond + ')' : ''), r.id ? NAMES[r.id] : 'not recognised', sig(r.reading, 3), sig(r.scaled, 3), isFinite(r.pred) ? sig(r.pred, 3) : '–', isFinite(r.ratio) ? fix(r.ratio, 2) : '–', sig(r.weekly, 3), sig(r.weeklyT, 3), isFinite(r.P) ? sig(r.P, 3) : '–',
        r.meets === null ? h('span', { class: 'small dim', text: 'no limit for this point' }) : U().badge(r.meets ? (r.high ? 'meets limit, above design' : 'meets limit') : 'exceeds limit', r.meets ? (r.high ? 'warn' : 'good') : 'bad')]));
      const known = rows.filter(r => r.id);
      c.chart.set({ x: { label: known.length ? 'Point (' + known.map((r, i) => (i + 1) + ' = ' + r.id).join(', ') + ')' : 'Point', name: 'point', min: 0.5, max: Math.max(5, known.length) + 0.5 }, y: { label: 'Dose rate', unit: 'µSv/h', min: 0, max: known.length ? undefined : 10 },
        series: !known.length ? [] : [{ name: 'Your readings (scaled)', markers: 'circle', width: 0, pts: known.map((r, i) => [i + 1, r.scaled]) }, { name: 'Predicted by the design', markers: 'square', width: 0, pts: known.map((r, i) => [i + 1, r.pred]).filter(p => isFinite(p[1])) }],
        legendAlways: true, label: 'Measured and predicted dose rate at each point', empty: 'Press Load my readings to see them here: the dialog also has a sample.' });
      wb.status(rows.length ? 'Readings scaled to the dose rate the design assumes.' : 'No readings loaded yet.', rows.length ? { chip: nb ? { text: nb + (nb === 1 ? ' point exceeds its limit' : ' points exceed their limit'), kind: 'bad' } : open ? { text: openSay, kind: 'warn' } : { text: 'every point meets its limit', kind: 'good' } } : null);
      words(wb, SEL ? say(D.bars.find(z => z.id === SEL)) : !rows.length ? '' : (nm + nb ? nm + ' of ' + (nm + nb) + ' points meet their weekly limit' + (nb ? ' and ' + nb + ' exceed it' : '') : 'No reading could be compared with a limit') + (open ? '; ' + openSay + (lost ? ' (use W, E, N, S, C or the name of the wall)' : '') : '') + (worst ? '; the largest reading is ' + fix(worst, 2) + ' times the prediction.' : '.'));
    });
  };

  // ---------- the page ----------
  let WB = null, TABSEL = null, SETUPS = null;
  const TABNAME = Object.fromEntries(TABS);
  const STAGE = { primary: 'Thickness curve', secondary: 'Thickness curve', survey: 'Survey', mysurvey: 'My survey', compare: 'Slab' };      // the name of the stage, else Plan view
  // st.from says where the values on show came from: a set-up, 'rooms' (a room without a set-up of its own) or '' (the trainee's own
  // design). The address and the switcher name that and nothing else, on every page: a page's own name could be the name of a
  // set-up. The crumb and the window title name the page when it is not the one the address opens
  const holder = () => (PRESET[st.from] ? st.from : null), address = () => 'shielding' + (st.from ? '-' + st.from : '');
  const pageName = () => ((st.from ? (PRESET[st.from] || {}).tab : 'plan') === st.tab ? '' : TABNAME[st.tab]);
  // a page is chosen: no new history entry, the values stay
  function go(t) {
    st.tab = BUILD[t] ? t : 'plan'; save();
    if (TABSEL && TABSEL.value !== st.tab) TABSEL.value = st.tab;
    const at = holder();
    SETUPS.current = at; BL.link(address(), pageName()); BL.setTitle('');
    if (WB.chips && WB.chips.setCurrent) WB.chips.setCurrent(at);
    build();
    const I = U().workbenchNow && U().workbenchNow(); if (I && I.snapNow) I.snapNow();      // Reset set-up knows the controls of this page too
  }
  function build() {
    if (stopMC) { stopMC(); stopMC = null; }
    clearTimeout(restT); clearTimeout(sayT); spoken = null; freeCharts(); freePlans(); refreshers = []; ui = {};
    const wb = WB;
    wb.trace(null); wb.panes(null); wb.clearOwn(); wb.primary(null); wb.strip.clear(); wb.words(null); wb.predictSlot(null); wb.status(null);
    for (const k of ['rail', 'stage', 'panels']) BL.clear(wb[k]);
    BL.calmL2.hint(wb, 'shield-try', TRY[st.tab] || '');
    wb.root.setAttribute('data-page', st.tab);
    wb.stageEl.setAttribute('aria-label', STAGE[st.tab] || 'Plan view'); wb.toolbar.setAttribute('aria-label', (STAGE[st.tab] || 'Plan view') + ' tools');
    for (const i of ['shield-toolbar-label', 'shield-stage-heading']) { const e = BL.$(i); if (e) e.textContent = STAGE[st.tab] || 'Plan view'; }
    BUILD[st.tab](wb);
    update();
  }
  // the pages share one set of values, so what was there is kept, under the name of where it came from, before another set takes
  // its place. The trainee's own design is kept in the store as well: it outlives a reload
  let held = false;                                // st holds something that was on show before
  const KEPT = {}, OWN = 'shielding-own';
  const keepCopy = () => { if (!held) return; const t = JSON.stringify(st); if (st.from) KEPT[st.from] = t; else { try { BL.store.set(OWN, JSON.parse(t)); } catch (e) { /* no storage */ } } };
  const copyOf = id => { try { return id ? JSON.parse(KEPT[id] || 'null') : JSON.parse(JSON.stringify(BL.store.get(OWN, null))); } catch (e) { return null; } };
  const fresh = () => { if (!Array.isArray(st.sv_log)) st.sv_log = []; SEL = null; CV.guess = NaN; CV.seen = false; CV.told = {}; mcState = null; save(); };
  function apply(id) {
    keepCopy();
    setDefaults(); Object.assign(st, JSON.parse(JSON.stringify(PRESET[id])), { from: id });
    fresh();
  }
  // the page is entered with no set-up applied (Back, a reload, the plain address): the values kept for that address, else the
  // set-up as it is; an own design that never was starts from the values on show
  function take(id) {
    if (st.from === id) return;
    const was = copyOf(id);
    if (!was && PRESET[id]) { apply(id); return; }
    keepCopy();
    if (was) { setDefaults(); Object.assign(st, was); }
    st.from = id;
    if (was) fresh(); else save();
  }
  // both end on another page: its tab takes the focus the button had
  const toTab = () => { const t = BL.$('shield-tab-' + st.tab); if (t) { try { t.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } };
  function load(id) { apply(id); go(st.tab); toTab(); }
  function blank() {
    keepCopy();
    setDefaults(); Object.assign(st, { pts: '', dpp: '', days: 5, N_a: '', S_a: '', W_P: '', E_P: '', N_P: '', S_P: '', C_P: '', W_T: '', E_T: '', N_T: '', S_T: '', C_T: '', from: '' });
    fresh(); go('plan'); toTab();
  }
  // the page read again by the browser: what was typed is kept, although its address names a set-up
  const readAgain = () => { try { return BL.navKind() === 'load' && performance.getEntriesByType('navigation')[0].type === 'reload' && !!BL.store.get('shielding', null); } catch (e) { return false; } };
  BL.views.shielding = {
    enter(r, arg) {
      alive = true;
      // the store hands back the object it was given, which is st itself: a copy is read before the defaults go in
      let kept = null;
      try { kept = JSON.parse(JSON.stringify(BL.store.get('shielding', null))); } catch (e) { /* none saved */ }
      setDefaults(); Object.assign(st, kept || {}); held = !!kept;
      if (st.from !== 'rooms' && !PRESET[st.from]) st.from = '';
      if (!Array.isArray(st.sv_log)) st.sv_log = [];
      if (!BUILD[st.tab]) st.tab = 'plan';
      const known = arg && PRESET[arg] ? arg : null, page = arg && !known && BUILD[arg] ? arg : null;
      // Reset set-up: which tab is open, where the values came from and what was measured is no change; a typed box keeps its number as text
      SETUPS = { view: 'shielding', current: known, restores: true, state: () => JSON.stringify(Object.assign({}, st, { tab: '', from: '', sv_log: '', sv_shown: '', sv_pos: '' }), (k, v) => (typeof v === 'string' && v.trim() && isFinite(v) ? +v : v)) };
      BL.addStyle('shielding', CSS);
      WB = U().workbench({ id: 'shield', eyebrow: 'Radiation protection', title: 'Shielding design', stageTitle: 'Plan view',
        purpose: 'Design the barriers, maze and door of a linac bunker the way a physicist does, work through the imaging and nuclear medicine rooms, check the result against dose rates, compare your own survey readings with the design, and test the tenth-value layers against this program\'s own Monte Carlo.',
        presets: SETUPS,
        limits: 'A teaching calculator that follows the method in the IAEA handbook (Podgorsak 2005, chapter 16) and the structure of IAEA SRS-47 and NCRP 151. Tenth-value layers are those of SRS-47 and, as reproduced in the documents named, of NCRP 151, which was not opened for this page. Scatter fractions and reflection coefficients come from the sources named beside each number, or are values you enter. Limits and occupancy are set by your regulator. Not for use in a real design.',
        about: [h('p', { text: 'Barriers are designed to the weekly limit P with the workload, use and occupancy you enter, then checked as instantaneous dose rates. The plan is drawn to scale from the distances you type. The imaging and nuclear medicine worksheets do the arithmetic only: the air kerma per patient and the tenth-value layer come from the method you follow, or are clearly marked teaching values. Survey readings you load are compared with the design in the same units, and stay in this browser.' })] });
      BL.calmL2.setup(WB, { fold: true });      // not its announce: that puts "Result: ..." over the page's own sentence
      r.appendChild(WB.root);
      if (arg && !known && !page) BL.unknownArg('shielding', arg);
      // a set-up is applied when it is picked or first opened; on Back the trainee's values stay and only the page follows the address
      WB.setup(known, () => { if (known && !(readAgain() && st.from === known)) apply(known); });
      if (known) take(known);
      else if (page === 'rooms' && (st.from === 'rooms' || KEPT.rooms)) take('rooms');
      else { take(''); if (page) st.tab = page; }
      held = true; save();
      if (pageName()) BL.setTitle(pageName());
      WB.topics(TABSEL = U().tabs({ id: 'shield-tab', label: 'Shielding pages', items: TABS.map(t => [t[0], t[1]]), value: st.tab, panel: WB.root.querySelector('.wb-body'), onChange: v => go(v) }));
      W3.add(MISSIONS);
      build();
    },
    leave() { alive = false; if (stopMC) stopMC(); stopMC = null; clearTimeout(restT); clearTimeout(sayT); spoken = null; freeCharts(); freePlans(); refreshers = []; ui = {}; mcState = null; WB = null; TABSEL = null; SETUPS = null; svRows = []; SEL = null; },
  };
})();
