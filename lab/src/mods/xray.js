/* Beamline Lab x-ray imaging lab: the x-ray tube and its spectrum, the projection radiography chain, fluoroscopy and
 * interventional dose, mammography dose, and CT dosimetry, for diagnostic imaging physics trainees.
 *
 * BL.xray holds every calculation so that tests and tutorials reproduce the numbers on the page. Energies are keV,
 * tube potentials kV, thicknesses mm or cm as named, kerma in micrograys (uGy) unless the name says otherwise.
 *
 * Where the numbers come from:
 *   attenuation and absorption   the NIST tables already in the engine (BL.kv.mat), plus the NIST pages read on 1 December 2026
 *                                (xray_data.js: Mo, Rh, Ag, Se, Br, I, Cs, Ba, F, ICRU 44 adipose and breast tissue);
 *   tungsten spectrum            BL.kv.spectrum (Kramers cross-section, the engine's stopping power); this file only adds an
 *                                absolute scale (the radiation yield from the engine's stopping powers), ripple and the angle;
 *   Mo, Rh, Ag spectra           a Kramers continuum with the same absolute scale argument (yield taken as proportional to Z),
 *                                self-absorption in the anode and characteristic K lines whose strength follows the
 *                                convention of the CT page: an approximate model, not a measured spectrum;
 *   CT phantom dose              this program's Monte Carlo engine (tools/make_xray_ct.mjs), one photon energy at a time;
 *   conversion factors           only those read for this page: AAPM Report 204 (Table 1A) and AAPM Report 96 (Table 3);
 *   everything marked "typical"  a teaching value of this program, not a measurement of any product. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ELEC_PER_MAS = 6.241509074e15, KEV_J = 1.602176634e-16, DE = 0.5, E0MIN = 10;
  const parseTab = s => s.split(';').map(p => p.split(' ').map(Number));

  // ====================================================================================================== materials
  const MIX = { csi: ['Caesium iodide', 4.51, [['cs', 0.51155], ['i', 0.48845]]], bafbr: ['Barium fluorobromide', 4.56, [['ba', 0.58134], ['f', 0.08042], ['br', 0.33826]]] };
  const cache = {};
  const ALIAS = { molybdenum: 'mo', rhodium: 'rh', silver: 'ag', selenium: 'se', iodine: 'i', barium: 'ba' };
  function mat(key) {
    key = ALIAS[key] || key;
    if (cache[key]) return cache[key];
    const T = BL.xrayData && BL.xrayData.tabs, B = BL.B;
    let m;
    if (T && T[key]) {
      const d = T[key], mp = parseTab(d.mu), ep = parseTab(d.en), t = d.comp ? B.tableMaterial(d) : null;    // without a composition: straight lines between the points
      m = { key: key, name: d.name, rho: d.rho, mu: E => t ? t.muRho(E / 1000) : B.muAt(mp, E / 1000), en: E => t ? t.muEn(E / 1000) : B.muAt(ep, E / 1000) };
    } else if (MIX[key]) {
      const parts = MIX[key][2].map(p => [mat(p[0]), p[1]]);
      m = { key: key, name: MIX[key][0], rho: MIX[key][1], mu: E => parts.reduce((s, p) => s + p[1] * p[0].mu(E), 0), en: E => parts.reduce((s, p) => s + p[1] * p[0].en(E), 0) };
    } else if (key === 'gland') {
      // Glandular tissue by extrapolation: the ICRU 44 "breast tissue" row is taken as a 50 % glandular mixture by mass (an assumption of this program).
      const a = mat('adipose'), b = mat('breast');
      m = { key: key, name: 'Glandular tissue (extrapolated)', rho: 1 / (2 / b.rho - 1 / a.rho), mu: E => 2 * b.mu(E) - a.mu(E), en: E => 2 * b.en(E) - a.en(E) };
    } else m = BL.kv.mat(key);
    return (cache[key] = m);
  }
  const breastCache = {};
  // Breast of mass glandularity g (0 to 1): mass-weighted adipose and glandular tissue
  function breast(g) {
    g = clamp(g, 0, 1);
    const k = g.toFixed(3);
    if (breastCache[k]) return breastCache[k];
    const a = mat('adipose'), d = mat('gland');
    return (breastCache[k] = { key: 'breast', name: 'Breast, ' + Math.round(g * 100) + '% glandular', g: g, rho: 1 / ((1 - g) / a.rho + g / d.rho),
      mu: E => (1 - g) * a.mu(E) + g * d.mu(E), en: E => (1 - g) * a.en(E) + g * d.en(E), enGland: d.en });
  }

  // ====================================================================================================== spectra
  const ANODE = {
    W: { name: 'Tungsten', Z: 74 },
    Mo: { name: 'Molybdenum', Z: 42, key: 'mo', zOverA: 0.4377, edge: 20.0, lines: [[17.48, 100], [19.61, 25]] },
    Rh: { name: 'Rhodium', Z: 45, key: 'rh', zOverA: 0.4373, edge: 23.22, lines: [[20.21, 100], [22.72, 25]] },
    Ag: { name: 'Silver', Z: 47, key: 'ag', zOverA: 0.4357, edge: 25.51, lines: [[22.16, 100], [24.94, 25]] },
  };   // K line energies and edges are rounded handbook values (typical); Kb/Ka intensity 0.25 is typical
  const tungstenYield = {};
  // Energy radiated as bremsstrahlung per electron (keV) for a thick tungsten target: the integral of S_rad / S_total over the slowing down
  function radEnergy(kvp) {
    const k = kvp.toFixed(3);
    if (tungstenYield[k] !== undefined) return tungstenYield[k];
    const B = BL.B, em = BL.kv.mat('tungsten').eng, n = 60, T0 = kvp;
    let s = 0;
    for (let i = 0; i <= n; i++) { const T = E0MIN + (T0 - E0MIN) * i / n, f = B.tab(em.sRad, T / 1000) / (B.tab(em.sColE, T / 1000) + B.tab(em.sRad, T / 1000)); s += f * (i === 0 || i === n ? 0.5 : 1); }
    return (tungstenYield[k] = s * (T0 - E0MIN) / n + 0);
  }
  function rangeW(kvp) { return BL.B.tab(BL.kv.mat('tungsten').eng.range, kvp / 1000) * BL.kv.mat('tungsten').rho; }   // g/cm2
  // Spread a spectrum given on an arbitrary grid onto bins of DE keV starting at 10 keV (bins split in proportion); lines stay separate
  function rebin(E, w, nc, kvp) {
    const nb = Math.max(1, Math.ceil((kvp - E0MIN) / DE)), bw = new Float64Array(nb);
    const dE = nc > 1 ? E[1] - E[0] : DE;
    for (let i = 0; i < nc; i++) {
      const lo = E[i] - dE / 2 - E0MIN, hi = E[i] + dE / 2 - E0MIN;
      for (let b = Math.max(0, Math.floor(lo / DE)); b <= Math.min(nb - 1, Math.floor(hi / DE - 1e-9)); b++) {
        const o = Math.min(hi, (b + 1) * DE) - Math.max(lo, b * DE);
        if (o > 0) bw[b] += w[i] * o / dE;
      }
    }
    const En = [], wn = [];
    for (let b = 0; b < nb; b++) { En.push(E0MIN + (b + 0.5) * DE); wn.push(bw[b]); }
    for (let i = nc; i < E.length; i++) { En.push(E[i]); wn.push(w[i]); }
    return { E: En, w: wn, nc: nb };
  }
  // Photons per electron and per bin of DE keV made in a thick target by an electron stopping from kvp: at each electron energy T the radiative stopping
  // power S_rad(T) is spread over photon energies as dN/dE = S_rad / (T E) (the Kramers 1 / E shape), and the number of photons made at E is the sum over
  // all T above E of that, weighted by 1 / S_total(T) (the path length per unit energy lost). The total energy radiated is the integral of S_rad / S_total
  // dT, the radiation yield of the engine's stopping powers. Bins are those of rebin(): 10 keV upwards.
  const genCache = {};
  function genBins(kvp) {
    const key = kvp.toFixed(3); if (genCache[key]) return genCache[key];
    const B = BL.B, em = BL.kv.mat('tungsten').eng, nb = Math.max(1, Math.ceil((kvp - E0MIN) / DE)), q = new Float64Array(nb), out = new Float64Array(nb);
    for (let j = 0; j < nb; j++) { const T = Math.min(kvp, E0MIN + (j + 0.5) * DE) / 1000, sr = B.tab(em.sRad, T), st = sr + B.tab(em.sColE, T); q[j] = sr / (T * 1000 * st); }   // per keV
    let c = 0;
    for (let j = nb - 1; j >= 0; j--) { c += q[j] * DE; out[j] = (c - 0.5 * q[j] * DE) / (E0MIN + (j + 0.5) * DE) * DE; }
    return (genCache[key] = out);
  }
  // Photons per electron leaving the anode towards the patient at one tube potential, in the emission direction psi (degrees from the target face)
  function tubeOne(an, kvp, psi) {
    const A = ANODE[an] || ANODE.W, nb = Math.max(1, Math.ceil((kvp - E0MIN) / DE)), gm = genBins(kvp), zf = (an === 'W' || !ANODE[an]) ? 1 : A.Z / 74;
    // below 5 degrees the kilovoltage model is not defined: the intensity is taken to fall linearly to nothing at the target face
    const edge = psi < 5 ? clamp(psi / 5, 0, 1) : 1, pc = clamp(psi, 5, 60);
    if (an === 'W' || !ANODE[an]) {
      const s = BL.kv.spectrum({ kvp: kvp, angle: pc, dE: DE, lines: true }), g = BL.kv.spectrum({ kvp: kvp, angle: pc, dE: DE, lines: false, detour: 0 });
      const r = rebin(s.E, s.w, s.nc, kvp), rg = rebin(g.E, g.w, g.nc, kvp);
      let cs = 0, cn = 0;
      for (let b = 0; b < nb; b++) { const c = rg.w[b] > 1e-30 ? gm[b] / rg.w[b] : 0; r.w[b] *= c * edge; if (r.E[b] > 40) { cs += c; cn++; } }
      for (let i = nb; i < r.E.length; i++) r.w[i] *= (cn ? cs / cn : 1) * edge;
      r.kLines = r.w.slice(nb).reduce((a, b) => a + b, 0); return r;
    }
    const E = [], w = [];
    const mA = mat(A.key), cot = 1 / Math.tan(pc * Math.PI / 180), xbar = 0.5 * rangeW(kvp) * (0.4025 / A.zOverA);
    let kr = 0, ge = 0;
    for (let b = 0; b < nb; b++) { const e = E0MIN + (b + 0.5) * DE; E.push(e); w.push(zf * gm[b] * Math.exp(-mA.mu(e) * xbar * cot) * edge); ge += gm[b] / Math.max(1e-30, (kvp - e) / e * DE > 0 ? (kvp - e) / e * DE : 1e30) ; kr += (e < kvp ? (kvp - e) / e * DE : 0); }
    let kl = 0;
    if (kvp > A.edge) {
      // line strength: the CT page's convention, in units of the Kramers continuum, converted to photons with the ratio of this model's continuum to the Kramers one
      let nm = 0; for (let b = 0; b < nb; b++) nm += gm[b];
      const s = 16 * Math.pow(kvp / A.edge - 1, 1.63) * (kr > 0 ? nm / kr : 0) * zf, sum = A.lines.reduce((a, l) => a + l[1], 0);
      for (const l of A.lines) { const v = s * l[1] / sum * Math.exp(-mA.mu(l[0]) * xbar * cot) * edge; E.push(l[0]); w.push(v); kl += v; }
    }
    return { E: E, w: w, nc: nb, kLines: kl };
  }
  /* The spectrum leaving the tube window, in photons per electron into all directions. o: { anode: 'W' | 'Mo' | 'Rh' | 'Ag', kvp, angle (degrees),
   * ripple (per cent: the potential is spread evenly between kvp and kvp (1 - ripple / 100)), psi (emission direction from the target face; default the anode angle) } */
  /* Absolute output calibration, one factor per anode material (the model's first-principles output is low by these factors, so they are applied and shown, not hidden).
   * W: the generic measured tube output of eight clinical radiography systems at 100 cm, inherent filtration, Table 27 of A. Pechoultre de Lamartinie, "Modelling tube output
   *    for medical x-ray systems depending on tube potential and filtration", Diplomarbeit, TU Wien / Medical University of Vienna, 2018 (repositum.tuwien.at, read 7 Dec 2026):
   *    8.75, 17.6, 27.7, 39.1, 52.8, 65.1, 95.2, 114.4 and 133.8 uGy/mAs at 40, 50, 60, 70, 81, 90, 110, 121 and 133 kV (the 102 kV value, 75.1, is flagged low in that work).
   *    The ratio of those values to this model with 2.5 mm Al, 12 degrees and no ripple is 2.08 at every one of those potentials (2.06 to 2.09), so the model's kilovoltage
   *    dependence is right and the fault is a constant normalisation. Total filtration of the measured systems is not stated; the thesis uses 2.5 mm Al as typical.
   *    Table 27 gives mid-range values, (maximum + minimum) / 2 over eight systems at their own filtration, three of them mobile or C-arm units (Table 12, as read in the review of 8 Dec 2026; the
   *    thesis could not be opened as text when this note was written, so neither table was re-read). The factor 2.08 therefore belongs to the 2.5 mm Al assumed here: with 3.5 mm Al this model's output
   *    is 22 % lower at 81 kV (40 % lower at 40 kV, 13 % lower at 133 kV; computed from this model, tools/t_w1_imaging.mjs).
   * Mo: Figure 2.1 of M. Assiamah, "Dosimetric techniques for mammography mass screening programs", MSc thesis, University of the Witwatersrand, 2006 (hdl.handle.net/10539/161,
   *    read 7 Dec 2026): tube output at 1 m of a 3-phase Mo/Mo unit (0.8 mm Be, 0.03 mm Mo, compression plate in the beam, HVL 0.35 mm Al at 28 kV), read off the plotted points:
   *    21, 25, 29.5, 34, 39, 44 and 54 uGy/mAs at 25, 26, 27, 28, 29, 30 and 32 kV (each +-1 on the plot, error bars about +-3). The ratio to this model is 4.6 to 4.8 at every potential.
   * Rh and Ag are given the Mo factor: no output was read for them (an assumption). The factor for W at mammography potentials is taken from the radiography values (not read below 40 kV).
   * Cause: not isolated. The factors do not depend on kilovoltage, so the shape of the spectrum is not the problem. The candidates are the engine's radiative stopping power for
   * tungsten at tens of keV (a screened Born formula; at 100 keV the radiative to collision ratio is 0.0061 here against about 0.009 from the textbook rule Z E / 820 000 as quoted in Radiology Key,
   * "X-ray production, tubes, and generators", read 7 Dec 2026), the isotropic-emission step in kermaPerMAs, and for Mo the line strength. This file cannot test them separately. */
  const OUT_CAL = { W: 2.08, Mo: 4.72, Rh: 4.72, Ag: 4.72 };
  function tube(o) {
    const raw = tubeRaw(o), c = OUT_CAL[o.anode || 'W'] || OUT_CAL.W;
    return Object.assign({}, raw, { w: Array.from(raw.w, v => v * c), kLines: raw.kLines * c, cal: c });
  }
  function tubeRaw(o) {
    const an = o.anode || 'W', kvp = clamp(+o.kvp || 80, 20, 150), ang = clamp(o.angle === undefined ? 12 : +o.angle, 5, 30), psi = o.psi === undefined ? ang : o.psi;
    const rip = clamp((+o.ripple || 0) / 100, 0, 0.9);
    if (rip < 0.005) return tubeOne(an, kvp, psi);
    const n = 6, parts = [];
    for (let j = 0; j < n; j++) parts.push(tubeOne(an, Math.max(15, kvp * (1 - rip * (j + 0.5) / n)), psi));
    // sum bins on the common grid of the peak potential; lines by energy
    const nb = Math.max(1, Math.ceil((kvp - E0MIN) / DE)), E = [], w = new Array(nb).fill(0), lines = {};
    for (let b = 0; b < nb; b++) E.push(E0MIN + (b + 0.5) * DE);
    for (const p of parts) {
      for (let b = 0; b < p.nc; b++) w[b] += p.w[b] / n;
      for (let i = p.nc; i < p.E.length; i++) lines[p.E[i]] = (lines[p.E[i]] || 0) + p.w[i] / n;
    }
    let kl = 0;
    for (const e of Object.keys(lines).map(Number).sort((a, b) => a - b)) { E.push(e); w.push(lines[e]); kl += lines[e]; }
    return { E: E, w: w, nc: nb, kLines: kl };
  }
  const withKvp = (s, kvp) => Object.assign({ kvp: kvp }, s);
  function filter(spec, key, mm) {
    if (!(mm > 0)) return spec;
    const m = mat(key), t = m.rho * mm / 10;
    return Object.assign({}, spec, { w: spec.w.map((v, i) => v * Math.exp(-m.mu(spec.E[i]) * t)) });
  }
  const transmit = (spec, layers) => layers.reduce((s, l) => filter(s, l[0], l[1] * (l[2] || 1)), spec);
  /* The beam as built. o: tube options plus inh (inherent filtration, mm Al), be (beryllium window, mm), add: [[material key, mm], ...] (added filtration) */
  function beam(o) {
    let s = tube(o);
    s = filter(s, 'aluminium', +o.inh || 0);
    s = filter(s, 'beryllium', +o.be || 0);
    for (const a of o.add || []) s = filter(s, a[0], +a[1] || 0);
    s.kvp = +o.kvp; return s;
  }
  // Air kerma (uGy) at `dist` cm from the focus on the axis, per mAs (isotropic emission assumed: the real thick-target emission is anisotropic). The spectrum already carries OUT_CAL.
  function kermaPerMAs(spec, dist) {
    const K = BL.kv.kerma(spec, 'air');          // keV cm2/g per electron into 4 pi
    return K * KEV_J * 1000 * ELEC_PER_MAS / (4 * Math.PI * (dist || 100) * (dist || 100)) * 1e6;
  }
  // Fluence (photons per cm2) per uGy of air kerma for a spectrum
  function fluencePerUGy(spec) {
    const air = mat('air'); let n = 0, k = 0;
    for (let i = 0; i < spec.E.length; i++) { n += spec.w[i]; k += spec.w[i] * spec.E[i] * KEV_J * 1000 * air.en(spec.E[i]); }
    return n / k * 1e-6;
  }
  const meanEnergy = s => BL.kv.meanEnergy(s);
  const hvlAl = s => BL.kv.hvl(s, 'aluminium');
  const transmissionOf = (s, key, mm) => BL.kv.transmission(s, key, mm);
  // Relative air kerma across the anode-cathode direction of the field (heel effect). Returns points at lateral positions x (cm at the detector plane, + towards the anode)
  function heel(o, sid, len) {
    const ang = clamp(o.angle === undefined ? 12 : +o.angle, 5, 30), pts = [];
    const Kat = a => BL.kv.kerma(beam(Object.assign({}, o, { psi: a })), 'air'), cot = a => 1 / Math.tan(a * Math.PI / 180);
    const K0 = Kat(ang), K5 = Kat(5), K7 = Kat(7), rate = Math.log(K7 / K5) / (cot(5) - cot(7));
    // below 5 degrees the spectrum model is not defined: the path in the target is carried on with the attenuation rate found between 5 and 7 degrees
    for (let i = 0; i <= 12; i++) {
      const x = -len / 2 + len * i / 12, d = Math.atan(x / sid) * 180 / Math.PI, psi = ang - d;
      const K = (psi >= 5 ? Kat(Math.min(psi, 60)) : K5 * Math.exp(-rate * (cot(Math.max(psi, 0.3)) - cot(5)))) / K0, c = Math.cos(d * Math.PI / 180);
      pts.push({ x: x, psi: psi, tube: K, receptor: K * c * c * c });
    }
    return pts;
  }

  // ====================================================================================================== scatter and grids
  // Water-equivalent mass thickness (g/cm2) of a column of slabs { tissue, bone, lung } in cm
  const RHO = { tissue: 1.05, bone: 1.92, lung: 0.26 };
  const massThick = c => (c.tissue || 0) * RHO.tissue + (c.bone || 0) * RHO.bone + (c.lung || 0) * RHO.lung;
  const thickCm = c => (c.tissue || 0) + (c.bone || 0) + (c.lung || 0);
  const KEYS = { tissue: 'muscle', bone: 'bone', lung: 'lung' };
  const layersOf = c => ['tissue', 'bone', 'lung'].map(k => [KEYS[k], 10 * (c[k] || 0)]);      // millimetres
  /* Scatter-to-primary ratio at the exit surface for a field of area A (cm2) and mass thickness tw (g/cm2): the program's own empirical shape,
   * rising as the square of thickness and saturating with field area; it is a teaching model, not a fit to published data. */
  function sprModel(tw, A, gap) {
    const sat = 0.0085 * tw * tw, F = A / (A + 3.5 * Math.max(tw, 1));
    const a = 30, gapF = gap > 0 ? Math.pow(a / (a + gap), 2) : 1;
    return sat * F * gapF;
  }
  const GRID_DEF = { ratio: 10, freq: 40, strip: 0.02, inter: 'aluminium', f0: 150 };
  // Grid transmission of primary at tangent tilt tan (mismatch between strip direction and ray), and of scattered photons averaged over direction. E in keV.
  function gridT(g, E, tan) {
    const pitch = 10 / g.freq, D = pitch - g.strip, hh = g.ratio * D, mi = mat(g.inter === 'fibre' ? 'graphite' : g.inter).mu(E) * mat(g.inter === 'fibre' ? 'graphite' : g.inter).rho / 10, mp = mat('lead').mu(E) * mat('lead').rho / 10;
    const t = Math.abs(tan || 0), open = Math.max(0, D - hh * t);
    const Tp = (open * Math.exp(-mi * hh * Math.sqrt(1 + t * t)) + g.strip * Math.exp(-mp * hh) + Math.min(hh * t, D) * 0.0) / pitch;
    let num = 0, den = 0;
    for (let th = 1; th < 90; th += 2) for (let ph = 0; ph < 180; ph += 10) {
      const T = th * Math.PI / 180, wgt = Math.cos(T) * Math.sin(T), tx = Math.tan(T) * Math.cos(ph * Math.PI / 180);
      const f = Math.max(0, D - hh * Math.abs(tx)) * Math.exp(-mi * hh / Math.cos(T)) / pitch;
      num += f * wgt; den += wgt;
    }
    return { Tp: Tp, Ts: num / den, h: hh, D: D, pitch: pitch };
  }
  // Tangent of the mismatch between a focused grid and the ray at lateral distance x (cm) from the centre: SID d, focal distance f0, decentring e, tilt (radians)
  const mismatch = (x, d, f0, e, tilt) => x / d - (x - (e || 0)) / f0 + (tilt || 0);
  const bucky = (spr, Tp, Ts) => (1 + spr) / (Tp + Ts * spr);

  // ====================================================================================================== detectors
  const DETECTORS = {
    cr: { id: 'cr', name: 'Computed radiography (BaFBr:Eu storage phosphor)', comp: 'bafbr', cw: 50, cwMax: 120, isw: 0.55, pitch: 0.175, ke: 0.04, target: 5.0 },
    csi: { id: 'csi', name: 'Indirect flat panel (CsI scintillator)', comp: 'csi', cw: 150, cwMax: 300, isw: 0.78, pitch: 0.15, ke: 0.02, target: 2.5 },
    se: { id: 'se', name: 'Direct flat panel (amorphous selenium)', comp: 'se', cw: 215, cwMax: 400, isw: 0.9, pitch: 0.14, ke: 0.02, target: 3.0 },
  };   // coating weights in mg/cm2, Swank-type factor, pixel pitch (mm), electronic noise (uGy equivalent) and receptor target kerma are typical teaching values
  const absorb = (det, cw, E) => 1 - Math.exp(-mat(det.comp).mu(E) * cw / 1000);
  function detectorFigures(det, cw, spec) {
    let n = 0, a = 0;
    for (let i = 0; i < spec.E.length; i++) { n += spec.w[i]; a += spec.w[i] * absorb(det, cw, spec.E[i]); }
    return { eta: a / n, dqe0: det.isw * a / n };
  }
  /* Relative standard deviation of one pixel (a square of side `pix` mm) at detector air kerma K (uGy): photon statistics through the absorbed
   * fraction and the information factor, plus electronic noise given as an equivalent kerma. */
  function pixelNoise(det, cw, spec, K, pix) {
    const f = detectorFigures(det, cw, spec), phi = K * fluencePerUGy(spec) / 100, N = phi * pix * pix * f.dqe0;   // photons per mm2
    return { rel: Math.sqrt(1 / Math.max(N, 1e-9) + Math.pow(det.ke / Math.max(K, 1e-9), 2)), N: N, dqe0: f.dqe0, eta: f.eta, phi: phi };
  }
  const eiOf = K => 100 * K;                                  // the program's formula: EI = 100 x detector kerma in uGy
  const diOf = (ei, eiT) => 10 * Math.log10(ei / eiT);

  // ====================================================================================================== the radiography chain
  const PATIENTS = {
    chest: { name: 'Chest PA, adult', fieldX: 35, fieldY: 43, sid: 180, grid: true, w: [0.38, 0.24, 0.38], cols: [{ name: 'Right lung', tissue: 5, lung: 15, bone: 1.0 }, { name: 'Mediastinum', tissue: 16, lung: 0, bone: 3.0 }, { name: 'Left lung', tissue: 5, lung: 15, bone: 1.0 }] },
    abdomen: { name: 'Abdomen AP, adult', fieldX: 35, fieldY: 43, sid: 115, grid: true, w: [0.33, 0.34, 0.33], cols: [{ name: 'Right flank', tissue: 18, lung: 0, bone: 1.0 }, { name: 'Spine', tissue: 17, lung: 0, bone: 3.0 }, { name: 'Left flank', tissue: 18, lung: 0, bone: 1.0 }] },
    extremity: { name: 'Knee AP, adult', fieldX: 18, fieldY: 24, sid: 100, grid: false, w: [0.33, 0.34, 0.33], cols: [{ name: 'Medial', tissue: 8, lung: 0, bone: 2.0 }, { name: 'Joint', tissue: 8, lung: 0, bone: 3.5 }, { name: 'Lateral', tissue: 8, lung: 0, bone: 2.0 }] },
    child: { name: 'Chest PA, small child', fieldX: 24, fieldY: 28, sid: 150, grid: false, w: [0.38, 0.24, 0.38], cols: [{ name: 'Right lung', tissue: 2, lung: 7, bone: 0.4 }, { name: 'Mediastinum', tissue: 7, lung: 0, bone: 1.2 }, { name: 'Left lung', tissue: 2, lung: 7, bone: 0.4 }] },
  };
  const HABITUS = { thin: 0.8, average: 1, large: 1.25 };
  function patientCols(pk, habitus) {
    const P = PATIENTS[pk] || PATIENTS.chest, f = HABITUS[habitus] || 1;
    return P.cols.map(c => ({ name: c.name, tissue: c.tissue * f, lung: c.lung * f, bone: c.bone }));
  }
  const RCFG = { patient: 'chest', habitus: 'average', anode: 'W', kvp: 120, mas: 2, inh: 2.5, add: [], ripple: 5, sid: 180, gap: 0, fieldX: 35, fieldY: 43, grid: true, ratio: 10, freq: 40, strip: 0.02, f0: 180, inter: 'aluminium',
    det: 'csi', cw: 150, aec: true, chambers: [0, 2], density: 0, backup: 100, detail: 1, offset: 0, tilt: 0, bsf: 1.35, step: 1.25 };
  /* One exposure of the chain. cfg as RCFG. Returns per-column results (kerma at the detector per mAs, SPR, grid, noise, exposure index), the mAs used
   * (set by the automatic exposure control if cfg.aec), entrance surface air kerma and the contrast of an aluminium detail. */
  function chain(cfg) {
    const c = Object.assign({}, RCFG, cfg), P = PATIENTS[c.patient] || PATIENTS.chest, det = DETECTORS[c.det] || DETECTORS.csi;
    const bm = beam({ anode: c.anode, kvp: c.kvp, ripple: c.ripple, angle: 12, inh: c.inh, add: c.add }), K1m = kermaPerMAs(bm, 100);
    const cols = patientCols(c.patient, c.habitus), A = c.fieldX * c.fieldY, tpat = Math.max(...cols.map(thickCm));
    const ssd = c.sid - c.gap - tpat, Eg = meanEnergy(transmit(bm, layersOf(cols[0])));
    const Kfree = K1m * Math.pow(100 / c.sid, 2), Kskin = K1m * Math.pow(100 / ssd, 2);
    const grid = c.grid ? { ratio: c.ratio, freq: c.freq, strip: c.strip, inter: c.inter, f0: c.f0 } : null;
    const out = cols.map((col, i) => {
      const st = transmit(bm, layersOf(col)), Kp = kermaPerMAs(st, 100) * Math.pow(100 / c.sid, 2);
      const tw = massThick(col), spr = sprModel(tw, A, c.gap), E = meanEnergy(st);
      let Tp = 1, Ts = 1, tan = 0;
      if (grid) {
        const xs = (i - 1) * 0.3 * c.fieldX; tan = mismatch(xs, c.sid, c.f0, c.offset, c.tilt * Math.PI / 180);
        const g = gridT(grid, E, tan); Tp = g.Tp; Ts = g.Ts;
      }
      const Kd = Kp * Tp + Kp * spr * Ts;
      let detail = null;
      if (c.detail > 0) {
        const Kp2 = kermaPerMAs(transmit(st, [['aluminium', c.detail]]), 100) * Math.pow(100 / c.sid, 2), dK = (Kp - Kp2) * Tp;
        detail = { dK: dK, contrast: dK / Kd, contrastNoGrid: (Kp - Kp2) / (Kp * (1 + spr)), primaryContrast: (Kp - Kp2) / Kp };
      }
      return { name: col.name, w: P.w[i], tw: tw, thick: thickCm(col), Kp: Kp, spr: spr, Tp: Tp, Ts: Ts, tan: tan, Kd: Kd, E: E, spec: st, detail: detail, bucky: bucky(spr, Tp, Ts) };
    });
    // exposure: automatic exposure control or the manual mAs
    const density = Math.pow(c.step, c.density), target = det.target * density;
    let mas = +c.mas, backup = false;
    if (c.aec) {
      const ch = (c.chambers && c.chambers.length ? c.chambers : [1]).map(i => out[i]), reading = ch.reduce((s, r) => s + r.Kd, 0) / ch.length;
      mas = target / reading;
      if (mas > c.backup) { mas = c.backup; backup = true; }
    }
    const eiT = eiOf(det.target);
    for (const r of out) {
      r.K = r.Kd * mas; r.ei = eiOf(r.K); r.di = diOf(r.ei, eiT);
      const nz = pixelNoise(det, c.cw, r.spec, r.K, det.pitch); r.noise = nz.rel; r.N = nz.N; r.dqe0 = nz.dqe0;
      const n1 = pixelNoise(det, c.cw, r.spec, r.K, 1);
      r.noise1mm = n1.rel;
      if (r.detail) { r.detail.cnr = r.detail.contrast / r.noise; r.detail.snrObj = d => r.detail.contrast / n1.rel * (d / 1); }
    }
    return { cfg: c, cols: out, mas: mas, backup: backup, target: target, eiT: eiT, K1m: K1m, esak: Kskin * mas / 1000, esakPerMAs: Kskin, free: Kfree * mas, ssd: ssd, tpat: tpat, hvl: hvlAl(bm).hvl1, meanE: meanEnergy(bm), det: det, beam: bm,
      grid: grid, Eg: Eg, kvp: c.kvp };
  }
  // Rose-style detectability of a disc of diameter d (mm) against pixels of 1 mm side: the signal-to-noise ratio of its mean over d^2 pi / 4 pixels
  const roseSNR = (contrast, noise1mm, d) => contrast / noise1mm * Math.sqrt(Math.PI / 4) * d;

  // ====================================================================================================== fluoroscopy
  const FLUORO = { mode: 'normal', rate: 15, width: 10, fov: 32, fovMax: 40, recv: 'fpd', sid: 100, ssd: 65, thick: 22, filt: 0.2, grid: true, kvmax: 120, mamax: 1000, collim: 1, minutes: 5,
    cine: 0, cineFrames: 0, table: 0.85, bsf: 1.35 };
  const FL_RATE = { low: 0.4, normal: 0.8, high: 1.6 };      // uGy per second at the image receptor: this program's teaching settings
  const FL_CINE = 0.15;                                     // uGy per cine frame at the image receptor (teaching value)
  const flFactor = (f, recv) => Math.pow(f.fovMax / f.fov, recv === 'ii' ? 2 : 0);
  /* Automatic dose rate control for one thickness of tissue (cm, water-like): the potential rises with thickness along a fixed curve, the tube current
   * is set to give the wanted air kerma at the receptor. Returns kVp, mA, entrance air kerma rates at the interventional reference point (mGy per min). */
  const flMemo = {};
  function fluoroRate(cfg, thick, cine) {
    const f = Object.assign({}, FLUORO, cfg), t = thick === undefined ? f.thick : thick;
    const key = [f.mode, f.rate, f.width, f.fov, f.recv, f.sid, f.filt, f.grid, f.kvmax, f.mamax, f.collim, Math.round(t * 10), cine ? 1 : 0].join('|');
    if (flMemo[key]) return flMemo[key];
    return (flMemo[key] = fluoroRate0(f, t, cine));
  }
  function fluoroRate0(f, t, cine) {
    let kvp = clamp(52 + 1.6 * t, 55, f.kvmax), ma = 0, tries = 0, Krec = 0;
    const perFrame = cine ? FL_CINE : FL_RATE[f.mode] * flFactor(f, f.recv) / f.rate;     // uGy at the receptor in one frame
    const grid = f.grid ? { ratio: 10, freq: 40, strip: 0.02, inter: 'aluminium', f0: f.sid } : null;
    while (tries++ < 40) {
      const bm = beam({ anode: 'W', kvp: kvp, ripple: 0, angle: 10, inh: 2.5, add: f.filt > 0 ? [['copper', f.filt]] : [] }), st = transmit(bm, [['muscle', 10 * t]]);
      const Kp = kermaPerMAs(st, 100) * Math.pow(100 / f.sid, 2), spr = sprModel(t * 1.05, 400 * f.collim, 0);
      let Tp = 1, Ts = 1; if (grid) { const g = gridT(grid, meanEnergy(st), 0); Tp = g.Tp; Ts = g.Ts; }
      const Kd = Kp * Tp + Kp * spr * Ts, mAs = perFrame / Kd, width = (cine ? 6 : f.width) / 1000;
      ma = mAs / width; Krec = Kd;
      if (ma <= f.mamax || kvp >= f.kvmax) break;
      kvp += 2;
    }
    const bm = beam({ anode: 'W', kvp: kvp, ripple: 0, angle: 10, inh: 2.5, add: f.filt > 0 ? [['copper', f.filt]] : [] });
    const K1m = kermaPerMAs(bm, 100), mAsF = ma * (cine ? 6 : f.width) / 1000, Kirp = K1m * Math.pow(100 / 60, 2) * mAsF;      // uGy per frame at the reference point, 60 cm from the focus
    const rate = cine ? 15 : f.rate;
    return { kvp: kvp, ma: ma, mAsFrame: mAsF, irpFrame: Kirp, irpRate: Kirp * rate / 1000 * 60, limited: ma > f.mamax + 1e-9, perFrame: perFrame, rate: rate, recvKerma: perFrame, Kd: Krec };
  }
  // Skin entrance field (cm) of a field that covers `fov` cm at the receptor
  const skinField = (f, ssd) => f.fov * f.collim * ssd / f.sid;
  // Torso as an ellipse of semi-axes a (lateral) and b (front to back); radius along the direction alpha (degrees, 0 = from the patient's back)
  function torsoR(alpha, a, b) { const t = alpha * Math.PI / 180, s = Math.sin(t), c = Math.cos(t); return a * b / Math.sqrt(b * b * s * s + a * a * c * c); }
  /* Skin dose map for a sequence of events { angle, z (cm along the patient), fluoro (s), cine (frames) }. The map covers 0 to 360 degrees around the torso and
   * the length of the patient; dose in Gy. */
  function skinMap(cfg, evList, o) {
    o = o || {};
    const f = Object.assign({}, FLUORO, cfg), a = o.a || 16, b = o.b || 11, siso = o.siso || (f.ssd + torsoR(0, o.a || 16, o.b || 11)), nx = 72, nz = 40, zlen = o.zlen || 60, zc = zlen / 2;
    const v = new Float32Array(nx * nz), events = []; let kap = 0, kar = 0;
    for (const ev of evList) {
      const al = ev.angle, R = torsoR(al, a, b), ssd = siso - R, thick = f.thick * R / torsoR(0, a, b), sec = ev.fluoro || 0, fr = ev.cine || 0;
      const fx = Object.assign({}, f, { ssd: ssd }), nf = fluoroRate(fx, thick, false), nc = fr > 0 ? fluoroRate(fx, thick, true) : null;
      const fld = skinField(f, ssd), area = fld * fld;
      const kirp = nf.irpFrame * nf.rate * sec / 1e3 + (nc ? nc.irpFrame * fr / 1e3 : 0);     // mGy at the reference point
      kar += kirp / 1000;
      const skinK = kirp / 1000 * Math.pow(60 / ssd, 2) * f.table * f.bsf;       // Gy at the skin
      const kapEv = kirp / 1000 * Math.pow(60 / ssd, 2) * area;                   // Gy cm2 (the air kerma at the skin plane times the field area there, no backscatter)
      kap += kapEv;
      events.push({ angle: al, z: ev.z || 0, ssd: ssd, kvp: nf.kvp, kar: kirp, skinK: skinK, kap: kapEv, thick: thick });
      const halfA = Math.atan(fld / 2 / R) * 180 / Math.PI, halfZ = fld / 2;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const ang = (i + 0.5) * 360 / nx, dz = (j + 0.5) * zlen / nz - zc - (ev.z || 0);
        let da = Math.abs(((ang - al + 540) % 360) - 180);
        const pa = 0.5 * (1 + Math.tanh((halfA - da) / 3)), pz = 0.5 * (1 + Math.tanh((halfZ - Math.abs(dz)) / 0.8));
        v[j * nx + i] += skinK * pa * pz;
      }
    }
    let peak = 0, pi = 0; for (let i = 0; i < v.length; i++) if (v[i] > peak) { peak = v[i]; pi = i; }
    return { v: v, nx: nx, nz: nz, zlen: zlen, peak: peak, peakAt: [(pi % nx) * 360 / nx, Math.floor(pi / nx)], kap: kap, kar: kar, events: events };
  }
  const SCATTER_1M = 1e-3 / 400;      // scattered air kerma at 1 m at 90 degrees per unit incident air kerma and field area (cm2): typical order, for teaching
  /* The beam that reaches a person beside the patient. After mmIn of muscle each photon is scattered through 90 degrees, with the energy that the Compton shift leaves it and the
   * weight of Klein and Nishina, and then crosses mmOut more. One scatter: 80 keV becomes 69 keV, which matters for thin lead. */
  function scatter90(spec, mmIn, mmOut) {
    const s = filter(spec, 'muscle', mmIn), left = s.E.map(e => 1 / (1 + e / 511));
    return filter(Object.assign({}, s, { E: s.E.map((e, i) => e * left[i]), w: s.w.map((v, i) => v * left[i] * left[i] * (left[i] + 1 / left[i] - 1)) }), 'muscle', mmOut);
  }
  // Staff air kerma rate (uGy per hour) at distance d (cm) from the isocentre for a KAP rate (Gy cm2 per minute) and lead equivalence of the apron (mm)
  function staffRate(kapRate, d, pb, kvp) {
    const bm = beam({ anode: 'W', kvp: kvp || 80, ripple: 0, angle: 10, inh: 2.5, add: [['copper', 0.2]] }), sc = scatter90(bm, 50, 50);
    const T = pb > 0 ? transmissionOf(sc, 'lead', pb) : 1;
    return { bare: SCATTER_1M * kapRate * 60 * 1e6 * Math.pow(100 / d, 2), T: T, behind: SCATTER_1M * kapRate * 60 * 1e6 * Math.pow(100 / d, 2) * T };
  }

  // ====================================================================================================== mammography
  const MAMMO_COMBOS = [
    { id: 'momo', label: 'Mo / Mo 30 um', anode: 'Mo', add: [['molybdenum', 0.030]], kvp: 28 },
    { id: 'morh', label: 'Mo / Rh 25 um', anode: 'Mo', add: [['rhodium', 0.025]], kvp: 29 },
    { id: 'rhrh', label: 'Rh / Rh 25 um', anode: 'Rh', add: [['rhodium', 0.025]], kvp: 29 },
    { id: 'wrh', label: 'W / Rh 50 um', anode: 'W', add: [['rhodium', 0.050]], kvp: 29 },
    { id: 'wag', label: 'W / Ag 50 um', anode: 'W', add: [['silver', 0.050]], kvp: 30 },
    { id: 'wal', label: 'W / Al 0.5 mm', anode: 'W', add: [['aluminium', 0.5]], kvp: 30 },
  ];
  const MCFG = { combo: 'momo', kvp: 28, mas: 100, t: 4.5, g: 0.5, fdd: 65, paddle: 2, scatter: 1 };
  function mammoBeam(c) {
    const co = MAMMO_COMBOS.find(x => x.id === c.combo) || MAMMO_COMBOS[0];
    const angle = co.anode === 'W' ? 6 : 12;
    return beam({ anode: co.anode, kvp: c.kvp, angle: angle, ripple: 4, inh: 0, be: 0.8, add: co.add.concat(c.paddle > 0 ? [['pmma', c.paddle]] : []) });
  }
  /* Mean glandular dose per unit incident air kerma (primary photons only): the energy fluence of the primary beam averaged through the slab, times the
   * mass energy-absorption coefficient of glandular tissue, over the incident air kerma. Scattered photons inside the breast add to it: sc is a factor for them
   * (1 = primary only; BL.xray.scatterFactor gives one from the engine). Backscatter is not part of the incident air kerma. */
  function dgn(spec, t, g, sc) {
    const br = breast(g), gl = mat('gland'), air = mat('air');
    let num = 0, den = 0;
    for (let i = 0; i < spec.E.length; i++) {
      const E = spec.E[i], mu = br.mu(E) * br.rho, f = Math.abs(mu * t) < 1e-9 ? 1 : (1 - Math.exp(-mu * t)) / (mu * t);
      num += spec.w[i] * E * gl.en(E) * f; den += spec.w[i] * E * air.en(E);
    }
    return num / den * (sc || 1);
  }
  function mammo(cfg) {
    const c = Object.assign({}, MCFG, cfg), bm = mammoBeam(c), K1m = kermaPerMAs(bm, 100), ssd = c.fdd - c.t, iak = K1m * Math.pow(100 / ssd, 2) * c.mas / 1000;   // mGy
    const dg = dgn(bm, c.t, c.g, c.scatter), hv = hvlAl(bm);
    // primary air kerma at the detector behind the breast, per mAs
    const br = breast(c.g), E = bm.E, w = bm.w.map((v, i) => v * Math.exp(-br.mu(E[i]) * br.rho * c.t)), recv = kermaPerMAs(Object.assign({}, bm, { w: w }), 100) * Math.pow(100 / c.fdd, 2);
    return { beam: bm, K1m: K1m, ssd: ssd, iak: iak, dgn: dg, mgd: iak * dg, hvl: hv.hvl1, hc: hv.hc, meanE: meanEnergy(bm), recvPerMAs: recv, cfg: c };
  }
  // Mean glandular dose at the mAs that gives the same primary air kerma at the detector (uGy) for each thickness: the behaviour of an exposure control
  function mammoVsThickness(cfg, ts, ref) {
    return ts.map(t => { const m = mammo(Object.assign({}, cfg, { t: t, mas: 1 })), mas = ref / m.recvPerMAs; return [t, m.mgd * mas, mas, m.dgn, m.hvl]; });
  }
  // Scatter inside the breast from the engine: a water slab (a stand-in for breast tissue) under a point source; the ratio of the dose to the primary dose, averaged over the slab.
  // Returns a job to run in slices: { step(n), result() }.
  function scatterJob(spec, t) {
    const sp = Object.assign({}, spec, { nc: spec.nc }), job = BL.kv.mcJob({ spec: sp, diam: 18, ssd: 60, depth: Math.max(1.5, t + 0.5), h: 0.1, margin: 6 });
    return { job: job, step(n) { BL.kv.mcRun(job, n); return job.nb * job.bn; }, result() {
      const r = BL.kv.mcResult(job); if (!r.z.length) return null;
      let s = 0, sp2 = 0;
      for (let i = 0; i < r.z.length; i++) if (r.z[i] <= t) { const wgt = job.prim[i]; s += r.S[i] * wgt; sp2 += wgt; }
      return { n: r.n, factor: s / sp2, bsf: r.bsf, err: r.bsfErr };
    } };
  }

  // ====================================================================================================== CT dosimetry
  const CT_PH = { head: { d: 16, name: 'Head phantom, 16 cm PMMA', lam: 30 }, body: { d: 32, name: 'Body phantom, 32 cm PMMA', lam: 50 } };   // lam: decay length (mm) of the scatter tail along z: a program assumption
  const ctTab = (ph, E, pos) => {
    const T = BL.xrayData && BL.xrayData.ct; if (!T) return NaN;
    const En = T.energies, row = T.res[ph], k = pos === 'c' ? 0 : 2;
    if (E <= En[0]) return row[En[0]][pos][0];
    for (let i = 1; i < En.length; i++) if (E <= En[i]) { const f = (E - En[i - 1]) / (En[i] - En[i - 1]); return row[En[i - 1]][pos][0] * (1 - f) + row[En[i]][pos][0] * f; }
    return row[En[En.length - 1]][pos][0];
  };
  // Primary-only dose per unit incident air kerma at radius r in a PMMA cylinder of radius R, averaged over all view directions (parallel beam)
  function primaryFrac(E, r, R) {
    const m = mat('pmma'), mu = m.mu(E) * m.rho; let s = 0; const n = 90;
    for (let i = 0; i < n; i++) { const p = (i + 0.5) * 2 * Math.PI / n, l = Math.sqrt(Math.max(0, R * R - r * r * Math.sin(p) * Math.sin(p))) + r * Math.cos(p); s += Math.exp(-mu * l); }
    return s / n * m.en(E) / mat('air').en(E);
  }
  /* The share of a z-profile that falls within +-50 mm, what a 100 mm chamber collects. The profile is a rectangle of width B mm that carries the share 1 - s of the dose, and
   * the scatter: the same rectangle folded with an exponential kernel of decay length lam mm (area 1). Both integrals are exact. */
  function collect(B, lam, s) {
    const h = B / 2, L = 50, prim = Math.min(1, L / h);
    const sc = h <= L ? 1 - 2 * lam / B * Math.exp(-L / lam) * Math.sinh(h / lam) : (2 * L - 2 * lam * Math.exp(-h / lam) * Math.sinh(L / lam)) / B;
    return (1 - s) * prim + s * sc;
  }
  const CTCFG = { kvp: 120, mas: 200, N: 64, T: 0.625, pitch: 1, L: 40, phantom: 'body', add: 5, angle: 10, sid: 60, ripple: 0, scatterLen: 1 };
  /* CTDI100 (mGy) at the centre and the periphery of a PMMA phantom for one rotation: the free-in-air air kerma at the isocentre times the dose in the phantom per
   * unit air kerma (engine tables, spectrum-weighted) times the share collected by a 100 mm chamber. */
  function ctdiModel(cfg) {
    const c = Object.assign({}, CTCFG, cfg), ph = CT_PH[c.phantom] || CT_PH.body, B = c.N * c.T, R = ph.d / 2;
    const bm = beam({ anode: 'W', kvp: c.kvp, angle: c.angle, ripple: c.ripple, inh: 2.5, add: [['aluminium', c.add]] });
    const K1m = kermaPerMAs(bm, 100), Kair = K1m * Math.pow(100 / c.sid, 2) * c.mas / 1000;      // mGy per rotation at the isocentre
    const air = mat('air'); let wk = 0, rc = 0, rp = 0, pc = 0, pp = 0;
    for (let i = 0; i < bm.E.length; i++) {
      const E = bm.E[i], k = bm.w[i] * E * air.en(E); wk += k;
      rc += k * ctTab(c.phantom, E, 'c'); rp += k * ctTab(c.phantom, E, 'p');
      pc += k * Math.min(primaryFrac(E, 0, R), ctTab(c.phantom, E, 'c')); pp += k * Math.min(primaryFrac(E, R - 1, R), ctTab(c.phantom, E, 'p'));
    }
    rc /= wk; rp /= wk; pc /= wk; pp /= wk;
    const sc = clamp(1 - pc / rc, 0, 1), sp = clamp(1 - pp / rp, 0, 1), lam = ph.lam * c.scatterLen;
    const ec = collect(B, lam, sc), ep = collect(B, lam, sp);
    const cc = Kair * rc * ec, cp = Kair * rp * ep, w = cc / 3 + 2 * cp / 3, vol = w / c.pitch, dlp = vol * c.L;
    return { Kair: Kair, Rc: rc, Rp: rp, sc: sc, sp: sp, ec: ec, ep: ep, ctdic: cc, ctdip: cp, ctdiw: w, ctdivol: vol, dlp: dlp, ctdiInfC: Kair * rc, ctdiInfP: Kair * rp, B: B, hvl: hvlAl(bm).hvl1, meanE: meanEnergy(bm), cfg: c, beam: bm };
  }
  /* The CT dose anchor. The CT simulator (ct.js) holds the typical CTDIvol per 100 mAs at 120 kV and pitch 1 (15 mGy head, 7.5 mGy body: BL.ct.CTDI100). This model is scaled to
   * the same two numbers at that reference technique (CTCFG defaults: 64 x 0.625 mm, 5 mm Al added, 100 mAs, pitch 1), by one factor per phantom, so that the two pages cannot give
   * different answers for the same scan. The factor is the first-principles model's shortfall at the reference (it has no bow-tie filter and uses a spectrum of this program). The
   * dependence on kV, filtration, collimation, mAs and pitch still comes from this model. The anchor is typical of a modern scanner, not any product's value. */
  const anchorCache = {};
  function ctAnchor(phantom) {
    const A = BL.ct && BL.ct.CTDI100;
    if (!A || !(A[phantom] > 0)) return 1;
    const key = phantom + '|' + A[phantom];
    if (anchorCache[key]) return anchorCache[key];
    const r = ctdiModel({ phantom: phantom, mas: 100, pitch: 1 });
    return (anchorCache[key] = A[phantom] / r.ctdivol);
  }
  function ctdi(cfg) {
    const r = ctdiModel(cfg), f = ctAnchor(r.cfg.phantom);
    return Object.assign(r, { anchor: f, ctdic: r.ctdic * f, ctdip: r.ctdip * f, ctdiw: r.ctdiw * f, ctdivol: r.ctdivol * f, dlp: r.dlp * f, ctdiInfC: r.ctdiInfC * f, ctdiInfP: r.ctdiInfP * f });
  }
  // Readings of a 100 mm pencil chamber in the phantom: the mean of n readings each with a random relative error (sd) in mGy cm, and the CTDI100 it gives
  function pencilReadings(true100, B, n, sd, seed) {
    const R = BL.kv.rng(seed || 1), out = [];
    const g = () => { const u = R(), v = R(); return Math.sqrt(-2 * Math.log(Math.max(1e-12, u))) * Math.cos(2 * Math.PI * v); };
    for (let i = 0; i < n; i++) out.push(true100 * B / 10 * (1 + sd * g()));       // mGy cm
    return out;
  }
  const ctdiFromReadings = (r, B) => r.reduce((a, b) => a + b, 0) / r.length / (B / 10);
  // Table 1A of AAPM Report 204: effective diameter (cm) and the factor that turns CTDIvol of the 32 cm phantom into the size-specific dose estimate
  const SSDE204 = [[7.7, 2.79], [8.7, 2.69], [9.7, 2.59], [10.7, 2.5], [11.7, 2.41], [12.7, 2.32], [13.7, 2.24], [14.7, 2.16], [15.7, 2.08], [16.7, 2.01], [17.6, 1.94], [18.6, 1.87], [19.6, 1.8], [20.6, 1.74], [21.6, 1.67], [22.6, 1.62], [23.6, 1.56], [24.6, 1.5], [25.6, 1.45], [26.6, 1.4], [27.6, 1.35], [28.6, 1.3], [29.6, 1.25], [30.5, 1.21], [31.5, 1.16], [32.5, 1.12], [33.5, 1.08], [34.5, 1.04], [35.5, 1.01], [36.5, 0.97], [37.5, 0.94], [38.5, 0.9], [39.5, 0.87], [40.5, 0.84], [41.5, 0.81], [42.4, 0.78], [43.4, 0.75], [44.4, 0.72]];
  // head: CTDIvol was measured in the 16 cm phantom, which has a factor of its own (the fit that the report gives)
  function ssdeFactor(d, head) {
    if (head) return 1.874799 * Math.exp(-0.03871313 * d);
    const T = SSDE204; if (d <= T[0][0]) return T[0][1]; if (d >= T[T.length - 1][0]) return T[T.length - 1][1];
    for (let i = 1; i < T.length; i++) if (d <= T[i][0]) { const f = (d - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return T[i - 1][1] * (1 - f) + T[i][1] * f; }
    return NaN;
  }
  // Adult k factors of AAPM Report 96, Table 3 (mSv per mGy cm)
  const KFACT = [['Head', 0.0021], ['Head and neck', 0.0031], ['Neck', 0.0059], ['Chest', 0.014], ['Abdomen and pelvis', 0.015], ['Trunk', 0.015]];
  // Water-equivalent diameter (cm) from a reconstructed image {hu, n, dx}: the patient is every pixel above -900 HU
  function waterEquivDiameter(img) {
    let a = 0, area = 0;
    for (let i = 0; i < img.hu.length; i++) { const v = img.hu[i]; if (v > -900) { a += (v / 1000 + 1) * img.dx * img.dx; area += img.dx * img.dx; } }
    return { dw: 2 * Math.sqrt(a / Math.PI), geom: 2 * Math.sqrt(area / Math.PI), area: area };
  }

  // ====================================================================================================== own data
  // Tube output: rows { kvp, mas, kerma } (kerma in any one unit). Linearity of kerma per mAs, and the power-law dependence on kV
  function analyseOutput(rows) {
    const R = rows.filter(r => r.mas > 0 && r.kerma > 0 && r.kvp > 0);
    if (R.length < 2) return null;
    const out = { n: R.length };
    const byK = {};
    for (const r of R) (byK[r.kvp] = byK[r.kvp] || []).push(r);
    const groups = Object.keys(byK).map(Number).sort((a, b) => a - b).map(k => ({ kvp: k, rows: byK[k] }));
    out.groups = groups.map(g => {
      const y = g.rows.map(r => r.kerma / r.mas), mean = y.reduce((a, b) => a + b, 0) / y.length, mx = Math.max(...y), mn = Math.min(...y);
      const mset = new Set(g.rows.map(r => r.mas));
      const sd = y.length > 1 ? Math.sqrt(y.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (y.length - 1)) : NaN;
      return { kvp: g.kvp, n: y.length, perMAs: mean, linearity: mset.size > 1 ? (mx - mn) / (mx + mn) : NaN, cov: mset.size === 1 ? sd / mean : NaN, mset: mset.size };
    });
    // output against kV at the mean kerma per mAs of each group: a power-law fit
    const pts = out.groups.filter(g => g.perMAs > 0);
    if (pts.length >= 3 && new Set(pts.map(g => g.kvp)).size >= 3) {
      const x = pts.map(g => Math.log(g.kvp)), y = pts.map(g => Math.log(g.perMAs)), mx = x.reduce((a, b) => a + b) / x.length, my = y.reduce((a, b) => a + b) / y.length;
      let sxx = 0, sxy = 0; for (let i = 0; i < x.length; i++) { sxx += (x[i] - mx) * (x[i] - mx); sxy += (x[i] - mx) * (y[i] - my); }
      out.power = sxy / sxx; out.powerErr = NaN;
      if (x.length > 2) { let ss = 0; for (let i = 0; i < x.length; i++) { const r = y[i] - my - out.power * (x[i] - mx); ss += r * r; } out.powerErr = Math.sqrt(ss / (x.length - 2) / sxx); }
    }
    return out;
  }
  // HVL from transmission readings { mm, reading }: log-linear across the half, with a straight-line fit of ln(reading) on thickness for a check
  function analyseHVL(rows) {
    const pts = rows.filter(r => r.reading > 0).map(r => [r.mm, r.reading]).sort((a, b) => a[0] - b[0]);
    if (pts.length < 3 || pts[0][0] !== 0) return null;
    const hvl = BL.kv.hvlFromPoints(pts);
    const t = pts.filter(p => p[0] > 0), n = t.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const p of t) { sx += p[0]; sy += Math.log(p[1] / pts[0][1]); sxx += p[0] * p[0]; sxy += p[0] * Math.log(p[1] / pts[0][1]); }
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return { hvl: hvl, hvlFit: -Math.LN2 / slope, points: pts };
  }
  // CTDI chamber readings: { pos: 'centre' | 'periphery', reading (mGy cm or mGy), }, with the beam width (mm) when the reading is an air kerma-length product
  function analyseCTDI(rows, o) {
    const c = [], p = [];
    for (const r of rows) { const v = r.mgycm ? r.reading / ((o.B || 10) / 10) : r.reading; if (/^c/i.test(String(r.pos))) c.push(v); else p.push(v); }
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    if (!c.length || !p.length) return null;
    const cc = mean(c), cp = mean(p), w = cc / 3 + 2 * cp / 3;
    return { centre: cc, periphery: cp, nc: c.length, np: p.length, ctdiw: w, ctdivol: w / (o.pitch || 1), dlp: w / (o.pitch || 1) * (o.L || 0) };
  }
  // Flat-field image: { data, width, height } -> centre ROI statistics and uniformity from nine ROIs (each side/6 square)
  function analyseFlat(img, o) {
    o = o || {};
    const W = img.width, H = img.height, side = Math.max(4, Math.round(Math.min(W, H) / 6)), res = [];
    const roi = (cx, cy) => { let s = 0, s2 = 0, n = 0; for (let y = Math.max(0, cy - (side >> 1)); y < Math.min(H, cy + (side >> 1)); y++) for (let x = Math.max(0, cx - (side >> 1)); x < Math.min(W, cx + (side >> 1)); x++) { const v = img.data[y * W + x]; s += v; s2 += v * v; n++; } const m = s / n; return { mean: m, sd: Math.sqrt(Math.max(0, s2 / n - m * m)), n: n }; };
    for (const fy of [0.2, 0.5, 0.8]) for (const fx of [0.2, 0.5, 0.8]) res.push(roi(Math.round(W * fx), Math.round(H * fy)));
    const c = res[4], means = res.map(r => r.mean), mx = Math.max(...means), mn = Math.min(...means);
    return { centre: c, rois: res, uniformity: (mx - mn) / (mx + mn), maxDev: Math.max(...means.map(m => Math.abs(m - c.mean) / c.mean)), side: side };
  }

  BL.xray = { mat: mat, breast: breast, tube: tube, OUT_CAL: OUT_CAL, filter: filter, transmit: transmit, beam: beam, kermaPerMAs: kermaPerMAs, fluencePerUGy: fluencePerUGy, meanEnergy: meanEnergy, hvlAl: hvlAl, heel: heel, radEnergy: radEnergy,
    ANODE: ANODE, sprModel: sprModel, gridT: gridT, mismatch: mismatch, bucky: bucky, GRID_DEF: GRID_DEF, DETECTORS: DETECTORS, absorb: absorb, detectorFigures: detectorFigures, pixelNoise: pixelNoise, eiOf: eiOf, diOf: diOf,
    PATIENTS: PATIENTS, HABITUS: HABITUS, patientCols: patientCols, RCFG: RCFG, chain: chain, roseSNR: roseSNR, massThick: massThick,
    FLUORO: FLUORO, FL_RATE: FL_RATE, FL_CINE: FL_CINE, fluoroRate: fluoroRate, skinMap: skinMap, torsoR: torsoR, staffRate: staffRate, scatter90: scatter90, skinField: skinField,
    MAMMO_COMBOS: MAMMO_COMBOS, MCFG: MCFG, mammoBeam: mammoBeam, dgn: dgn, mammo: mammo, mammoVsThickness: mammoVsThickness, scatterJob: scatterJob,
    CT_PH: CT_PH, CTCFG: CTCFG, ctdi: ctdi, ctdiModel: ctdiModel, ctAnchor: ctAnchor, collect: collect, primaryFrac: primaryFrac, pencilReadings: pencilReadings, ctdiFromReadings: ctdiFromReadings, ssdeFactor: ssdeFactor, SSDE204: SSDE204, KFACT: KFACT, waterEquivDiameter: waterEquivDiameter,
    analyseOutput: analyseOutput, analyseHVL: analyseHVL, analyseCTDI: analyseCTDI, analyseFlat: analyseFlat, state: null };
  // ====================================================================================================== the page
  const ui = BL.ui;
  // ---- missions, predictions and the "try this" line. Every call into the mission framework is guarded.
  const mdone = (id, o) => { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o); } catch (e) { /* the framework is optional */ } };
  const mprog = (id, f, note) => { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, clamp(f, 0, 1), note); } catch (e) { /* optional */ } };
  const mstep = (id, i) => { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* optional */ } };
  const MISSIONS = [
    { id: 'xray-hvl-hardener', section: 'xray', title: 'Harden the beam without starving it', level: 1, roles: ['dimp', 'hp'], preset: 'tube-80',
      goal: 'Build a beam whose first half-value layer is at least 5 mm Al, then raise the kV so the output stays at 20 µGy/mAs or more at 1 m.',
      steps: ['Add aluminium or copper filtration', 'Reach a first HVL of 5 mm Al', 'Win the output back with more kV'], hint: 'Copper hardens a beam far more than the same thickness of aluminium, but it costs output.',
      learn: 'Filtration removes the soft photons that only add skin dose, so the HVL rises and the output falls; a higher tube potential buys the output back at a harder quality.',
      stars: ['HVL of 5 mm Al or more', 'And output of 20 µGy/mAs or more', 'HVL of 7 mm Al or more at that output'] },
    { id: 'xray-heel-tamer', section: 'xray', title: 'Tame the heel effect', level: 2, roles: ['dimp'], preset: 'tube-heel',
      goal: 'Starting from a steep 7° anode, get the anode edge of the field to at least 85 % of the cathode edge. The tile "Anode side against cathode side" tells you.',
      steps: ['Change the anode angle, the distance or the field length', 'Bring the anode edge to 70 % of the cathode edge', 'Reach 85 % at the edges'], hint: 'Rays leaving at a shallow angle to the target face cross more tungsten. Which settings change that angle across the field?',
      learn: 'The heel effect comes from the path through the target at shallow emission angles: a larger anode angle, a longer source to image distance or a shorter field all flatten it, and a small angle is kept only where the small focal spot is worth it.',
      stars: ['Anode edge at 70 % or more', 'Anode edge at 85 % or more', '85 % or more with an anode angle of 12° or less'] },
    { id: 'xray-ei-hit', section: 'xray', title: 'Hit the exposure index by hand', level: 1, roles: ['dimp'], preset: 'chest-aec',
      goal: 'Switch off the automatic exposure control and set the mAs yourself so that the deviation index of the region read is within ±1 dB. The manual box starts at 6 mAs, well above what the control chose.',
      steps: ['Switch the exposure control off', 'Set the mAs by hand', 'Bring the deviation index within ±1 dB'], hint: 'The deviation index is 10 log10 of the exposure index over its target: +1 dB is 26 % too much exposure.',
      learn: 'A digital detector hides a wrong exposure by rescaling the image, so the exposure index and the deviation index are the only warning of over- or underexposure; the exposure control exists to hit them every time.',
      stars: ['Within ±1 dB', 'Within ±0.5 dB', 'Within ±0.2 dB'] },
    { id: 'xray-dose-cutter', section: 'xray', title: 'Cut the patient dose, keep the contrast', level: 2, roles: ['dimp'], preset: 'abdomen-grid',
      goal: 'For the average adult abdomen, cut the entrance surface air kerma by at least 20 % while the contrast-to-noise ratio of the aluminium detail stays at 90 % or more of the starting value, with the exposure index on target.',
      steps: ['Try a copper filter, a higher kV, or a thicker detector layer', 'Cut the entrance surface air kerma by 20 % or more', 'Keep the contrast-to-noise ratio at 90 % or more with the exposure index on target'], hint: 'A harder beam at the same detector signal means fewer photons through the skin. What does it cost the contrast?',
      learn: 'Dose and image quality trade against each other through the beam quality: a harder beam lowers the skin dose for the same detector signal, and extra filtration or a more efficient detector gives that back for little loss of contrast-to-noise.',
      stars: ['Dose down 20 %, CNR within 10 %', 'Dose down 40 %, CNR within 10 %', 'Dose down 55 %, CNR within 10 %'] },
    { id: 'xray-skin-saver', section: 'xray', title: 'Keep the skin under 2 Gy', level: 2, roles: ['dimp', 'hp'], preset: 'fl-pci',
      goal: 'The long procedure puts one view over 2 Gy. Keep at least 40 minutes of fluoroscopy and 2400 cine frames, and bring the peak skin dose estimate below 2 Gy.',
      steps: ['Spread, collimate, filter, lower the dose rate or raise the table', 'Peak skin dose below 2 Gy with 40 minutes and 2400 frames'], hint: 'The dose is limited by the worst patch of skin: moving the beam spreads the dose only if the fields stop overlapping.',
      learn: 'Skin injury follows the peak dose on the worst patch of skin, not the total, so protection is about spreading the entry points, shrinking the field, lowering the rate and keeping the skin far from the tube.',
      stars: ['Below 2 Gy', 'Below 1.2 Gy', 'Below 0.8 Gy'] },
    { id: 'xray-mgd-cut', section: 'xray', title: 'Cheaper mammogram for a dense breast', level: 2, roles: ['dimp'], preset: 'mm-dense',
      goal: 'For the thick, dense breast (7 cm, 80 % glandular) change the target, filter and kV to cut the mean glandular dose at the same detector signal by at least 15 %.',
      steps: ['Try another target and filter', 'Change the kV', 'Cut the dose by 15 % at the same detector signal'], hint: 'The table of target and filter combinations lists the dose at the same detector signal.',
      learn: 'A thick dense breast takes a harder beam: a tungsten anode with a rhodium, silver or aluminium filter, at a higher kV, keeps the signal at the detector for less dose to the glandular tissue.',
      stars: ['Dose down 15 %', 'Dose down 30 %', 'Down 40 % at 32 kV or less'] },
    { id: 'xray-ct-budget', section: 'xray', title: 'A dose budget for the body CT', level: 2, roles: ['dimp'], preset: 'ct-body',
      goal: 'Keep the effective mAs (mAs per rotation over pitch) at 200 or more and the scan 40 cm long, and cut the DLP of the body protocol by at least 25 %.',
      steps: ['Change the tube potential, the added filtration or the beam width', 'Cut the DLP by 25 % at 200 effective mAs and a 40 cm scan'], hint: 'CTDIvol is proportional to the mAs over the pitch; what else changes how much each mAs deposits?',
      learn: 'For the same mAs the dose rises steeply with the tube potential (about as its square or more), so a lower kV is the strongest dose lever, but the noise rises and the contrast changes, which this page does not show.',
      stars: ['DLP down 25 %', 'DLP down 40 %', 'DLP down 60 %'] },
  ];
  if (BL.addMission) for (const m of MISSIONS) { try { BL.addMission(m); } catch (e) { /* a duplicate id is reported by the framework */ } }
  // a prediction in a rail group: the trainee types a number, presses the button, and the model's own answer is shown beside it
  function predictGroup(o) {
    if (!ui.predict) return null;
    let p = null;
    try { p = ui.predict({ id: o.id, prompt: o.prompt, unit: o.unit, tolerance: o.tolerance, relative: o.relative !== false, format: o.format || (v => fmt.fix(v, 2)), actual: o.actual }); } catch (e) { p = null; }
    if (!p || !p.el) return null;
    const note = h('p', { class: 'small muted', id: o.id + '-note' });      // said through the announcer, not a live region
    const btn = ui.button({ id: o.id + '-check', label: 'Check my prediction', kind: 'quiet', size: 'small', onClick: () => {
      const a = o.actual(); try { p.reveal(a); } catch (e) { /* ignore */ }
      note.textContent = o.explain(a); ui.announce(note.textContent);
    } });
    return ui.group(o.title || 'Predict first', [p.el, btn, note], { id: o.id + '-group' });
  }
  const presetSetOf = id => Object.assign({}, (PRESETS.find(p => p.id === id) || { set: {} }).set);
  const refCache = {};
  const refOf = (key, fn) => (refCache[key] || (refCache[key] = fn()));

  const TABS = [['tube', 'Tube and spectrum'], ['radio', 'Projection radiography'], ['fluoro', 'Fluoroscopy'], ['mammo', 'Mammography'], ['ct', 'CT dosimetry']];
  const STAGE = { tube: 'X-ray tube', radio: 'Simulated radiograph', fluoro: 'Skin dose map', mammo: 'Compressed breast', ct: 'CTDI phantom' };      // what the stage of each part shows
  const PURPOSE = {
    tube: 'Build an x-ray beam from the tube potential, the anode and the filters. Read the spectrum, the half-value layer, the mean energy and the air kerma per mAs, and see the heel effect across a field.',
    radio: 'Follow one exposure from the tube to the image: scatter, the anti-scatter grid, the automatic exposure control, the detector, the exposure index, the entrance dose and a simulated image whose contrast and noise change with every setting.',
    fluoro: 'Set up a fluoroscopy system, run a procedure, and watch air kerma at the reference point, kerma-area product and the skin dose map build up. Then see what distance, collimation and table height do for the patient and the staff.',
    mammo: 'Compare target and filter combinations, set the compressed breast thickness and glandularity, and see half-value layer, incident air kerma and mean glandular dose with the conversion-factor method.',
    ct: 'Measure CTDI100 with a pencil chamber in head and body phantoms, build CTDIw, CTDIvol and DLP, and see where the CTDI phantom stops describing the patient: size-specific dose and effective dose.',
  };
  const LIMITS = {
    tube: 'The tungsten spectrum is this program’s model (Kramers cross-section, the engine’s stopping power, K lines approximate); molybdenum, rhodium and silver use a simpler Kramers model with typical line strengths. Absolute output: from first principles (isotropic emission, radiation yield from the engine’s stopping powers) this model gave 2.1 times too little air kerma for tungsten and 4.7 times too little for molybdenum when set against published measurements, with the same ratio at every tube potential. The output shown is therefore multiplied by 2.08 (tungsten) or 4.72 (molybdenum; also used for rhodium and silver, which were not measured), which fits the generic output of eight clinical radiography systems at 40 to 133 kV (TU Wien thesis, 2018: mid-range values, (maximum + minimum) / 2, of eight systems whose filtration was not read; the factor assumes 2.5 mm Al total filtration, and with 3.5 mm Al this model’s output at 81 kV would be 22 % lower) and one 3-phase Mo/Mo mammography unit at 25 to 32 kV (Witwatersrand thesis, 2006), read from its plot to about ±10 %. The cause of the shortfall was not isolated. Real tubes differ from each other by tens of per cent (the eight systems differ by up to about ±20 % from the generic value at a given potential), so use the output as typical, for shapes and trends, never to predict a real unit.',
    radio: 'Scatter, grid and detector figures are teaching models with typical settings (marked "typical"); the attenuation of the patient slabs uses NIST tables. The exposure index is this program’s formula in the manner of the exposure-index standards, not a vendor index. Patient columns are uniform slabs, so there is no anatomy.',
    fluoro: 'The automatic dose rate control, the receptor kerma targets and the scatter at 1 m are teaching settings, not those of a real system. Skin dose is the air kerma at the reference point moved to the skin with the inverse-square law, table attenuation and a typical backscatter factor; it is an estimate in the way a clinical peak skin dose estimate is, with no patient model.',
    mammo: 'Mean glandular dose uses the primary beam in a homogeneous breast built from NIST adipose and breast tissue tables, with the glandular tissue extrapolated from them (an assumption stated on the page). Scatter in the breast is not in the result unless you run it from the engine (in water): without it the dose per unit air kerma is about a quarter low (0.155 here at 60 mm and 29 kV against 0.205 derived from the published ESAK and MGD of a Mo/Mo unit for 50 mm PMMA). The tube output carries the calibration to measurements described on the Tube tab (a factor of 4.72 for molybdenum). At equal entrance surface air kerma the mean glandular dose here is about a quarter low: for a 60 mm breast at 29 kV and an entrance air kerma of 9.31 mGy (the published value for 50 mm of PMMA on a Mo/Mo unit; this model reaches it at about 84 mAs, which is this model’s mAs and not the unit’s) it is 1.45 mGy against the unit’s 1.91 mGy, a ratio of 0.76. The European screening guidelines (as reproduced in a Volpara white paper, 2014) give an acceptable level of 2.5 mGy and an achievable level of 2.0 mGy for 45 mm PMMA. Published conversion-factor tables were not read for this page, so the numbers are not interchangeable with a protocol’s tables.',
    ct: 'The dose in the phantoms comes from this program’s Monte Carlo engine, one photon energy at a time, without a bow-tie filter; the collection of scatter by a 100 mm chamber uses a decay-length assumption. CTDI describes a scanner in a plastic phantom, not the dose to any patient. The dose scale is the one of the CT simulator: its typical CTDIvol of 15 mGy (head, 16 cm) and 7.5 mGy (body, 32 cm) per 100 mAs per rotation at 120 kV and pitch 1 is the anchor (typical of a modern scanner, not any product), and this model is scaled to it at that technique (by 1.42 for the head and 1.10 for the body); the two pages agree there and to within about 15 % from 80 to 140 kV. Conversion factors are those of AAPM Reports 204 and 96 where marked.',
  };
  BL.addRefs({
    aapm204: { kind: 'report', free: true, checked: true, cite: 'American Association of Physicists in Medicine (2011). Size-specific dose estimates (SSDE) in pediatric and adult body CT examinations. Report of AAPM Task Group 204. AAPM Report No. 204.' },
    aapm96: { kind: 'report', free: true, checked: true, cite: 'McCollough C, Cody D, Edyvean S, et al. (2008). The measurement, reporting, and management of radiation dose in CT. Report of AAPM Task Group 23. AAPM Report No. 96.' },
    nist_xcom: { kind: 'database', free: true, checked: true, cite: 'Hubbell J H, Seltzer S M. X-ray mass attenuation coefficients. NIST Standard Reference Database 126, physics.nist.gov/PhysRefData/XrayMassCoef (tables read 1 December 2026).' },
  });
  const PRESETS = [
    { id: 'tube-80', tab: 'tube', title: '80 kV tungsten, 2.5 mm Al', set: { anode: 'W', kvp: 80, mas: 10, angle: 12, ripple: 4, inh: 2.5, fm: 'none', ft: 0, fm2: 'none', ft2: 0 } },
    { id: 'tube-cu', tab: 'tube', title: '120 kV with 0.2 mm copper', set: { anode: 'W', kvp: 120, mas: 5, angle: 12, ripple: 4, inh: 2.5, fm: 'copper', ft: 0.2, fm2: 'none', ft2: 0 } },
    { id: 'tube-ripple', tab: 'tube', title: 'Ripple: single-phase voltage', set: { anode: 'W', kvp: 80, mas: 10, angle: 12, ripple: 100, inh: 2.5, fm: 'none', ft: 0, fm2: 'none', ft2: 0 } },
    { id: 'tube-heel', tab: 'tube', title: 'Heel effect: a steep anode angle', set: { anode: 'W', kvp: 80, mas: 10, angle: 7, ripple: 4, inh: 2.5, fm: 'none', ft: 0, fm2: 'none', ft2: 0, field: 43, sid: 100 } },
    { id: 'tube-mammo', tab: 'tube', title: 'Mammography tube: Mo anode, Mo filter', set: { anode: 'Mo', kvp: 28, mas: 100, angle: 12, ripple: 4, inh: 0, fm: 'molybdenum', ft: 0.03, fm2: 'none', ft2: 0 } },
    { id: 'chest-aec', tab: 'radio', title: 'Chest PA, exposure control under the lungs', set: { patient: 'chest', habitus: 'average', kvp: 120, sid: 180, grid: true, det: 'csi', cw: 150, aec: true, chambers: [0, 2], density: 0, gap: 0, offset: 0, tilt: 0, f0: 180, ratio: 10, freq: 40, fieldX: 35, fieldY: 43, detail: 1 } },
    { id: 'chest-wrong-chamber', tab: 'radio', title: 'Chest: the centre chamber behind the spine', set: { patient: 'chest', habitus: 'average', kvp: 120, sid: 180, grid: true, det: 'csi', cw: 150, aec: true, chambers: [1], density: 0, gap: 0, offset: 0, tilt: 0, f0: 180, ratio: 10, freq: 40, fieldX: 35, fieldY: 43, detail: 1 } },
    { id: 'abdomen-grid', tab: 'radio', title: 'Abdomen: is the grid worth it?', set: { patient: 'abdomen', habitus: 'average', kvp: 100, sid: 115, grid: true, det: 'csi', cw: 150, aec: true, chambers: [1], density: 0, gap: 0, offset: 0, tilt: 0, f0: 115, ratio: 10, freq: 40, fieldX: 35, fieldY: 43, detail: 1 } },
    { id: 'grid-cutoff', tab: 'radio', title: 'Grid cut-off: wrong distance, off-centre', set: { patient: 'abdomen', backup: 300, habitus: 'average', kvp: 100, sid: 150, grid: true, det: 'csi', cw: 150, aec: true, chambers: [1], density: 0, gap: 0, offset: 3, tilt: 0, f0: 100, ratio: 12, freq: 40, fieldX: 35, fieldY: 43, detail: 1 } },
    { id: 'child-nogrid', tab: 'radio', title: 'Small child: no grid, a lower kV', set: { patient: 'child', habitus: 'average', kvp: 70, sid: 150, grid: false, det: 'csi', cw: 150, aec: true, chambers: [1], density: 0, gap: 0, offset: 0, tilt: 0, f0: 150, ratio: 8, freq: 40, fieldX: 24, fieldY: 28, detail: 1 } },
    { id: 'detector-cr', tab: 'radio', title: 'The same exposure on CR', set: { patient: 'chest', habitus: 'average', kvp: 120, sid: 180, grid: true, det: 'cr', cw: 50, aec: true, chambers: [0, 2], density: 0, gap: 0, offset: 0, tilt: 0, f0: 180, ratio: 10, freq: 40, fieldX: 35, fieldY: 43, detail: 1 } },
    { id: 'fl-diag', tab: 'fluoro', title: 'Diagnostic angiogram: six views', set: { mode: 'normal', rate: 15, fov: 32, recv: 'fpd', thick: 22, ssd: 65, minutes: 6, cine: 900, n: 6, base: 0, step: 25, zstep: 0, collim: 1, filt: 0.2, grid: true, sid: 100, staffD: 100, pb: 0.5 } },
    { id: 'fl-pci', tab: 'fluoro', title: 'Long procedure, one dominant view', set: { mode: 'normal', rate: 15, fov: 17, recv: 'fpd', thick: 24, ssd: 62, minutes: 40, cine: 2400, n: 1, base: 30, step: 0, zstep: 0, collim: 1, filt: 0.2, grid: true, sid: 100, staffD: 100, pb: 0.5 } },
    { id: 'fl-spread', tab: 'fluoro', title: 'The same dose, spread by moving the beam', set: { mode: 'normal', rate: 15, fov: 17, recv: 'fpd', thick: 24, ssd: 62, minutes: 40, cine: 2400, n: 5, base: 0, step: 20, zstep: 3, collim: 1, filt: 0.2, grid: true, sid: 100, staffD: 100, pb: 0.5 } },
    { id: 'fl-protect', tab: 'fluoro', title: 'Protection: collimate, lower the dose rate, step back', set: { mode: 'low', rate: 7.5, fov: 17, recv: 'fpd', thick: 24, ssd: 70, minutes: 40, cine: 1200, n: 5, base: 0, step: 20, zstep: 3, collim: 0.7, filt: 0.4, grid: true, sid: 100, staffD: 150, pb: 0.5 } },
    { id: 'mm-std', tab: 'mammo', title: 'Standard breast, 4.5 cm, Mo / Mo', set: { combo: 'momo', kvp: 28, mas: 100, t: 4.5, g: 0.5 } },
    { id: 'mm-dense', tab: 'mammo', title: 'Thick dense breast, W / Rh', set: { combo: 'wrh', kvp: 31, mas: 160, t: 7, g: 0.8 } },
    { id: 'mm-fatty', tab: 'mammo', title: 'Thin fatty breast, Mo / Mo', set: { combo: 'momo', kvp: 25, mas: 60, t: 3, g: 0.2 } },
    { id: 'ct-body', tab: 'ct', title: 'Body protocol, 120 kV, pitch 1', set: { phantom: 'body', kvp: 120, mas: 200, N: 64, T: 0.625, pitch: 1, L: 40 } },
    { id: 'ct-head', tab: 'ct', title: 'Head protocol, 120 kV', set: { phantom: 'head', kvp: 120, mas: 300, N: 32, T: 0.625, pitch: 0.55, L: 15 } },
    { id: 'ct-pitch', tab: 'ct', title: 'Pitch 1.5 at the same mAs', set: { phantom: 'body', kvp: 120, mas: 200, N: 64, T: 0.625, pitch: 1.5, L: 40 } },
  ];
  BL.addPresets('xray', PRESETS.map(p => ({ id: p.id, title: p.title })));
  BL.addSection('imaging', 'xray', 'X-ray imaging lab', 10, ['dimp', 'hp']);

  // the page's settings as a first visit finds them (a fresh copy each time: the page keeps its settings from one visit to the next)
  const EI_START_MAS = 6;
  const freshState = () => ({
    tube: { anode: 'W', kvp: 80, mas: 10, angle: 12, ripple: 4, inh: 2.5, fm: 'none', ft: 0, fm2: 'none', ft2: 0, field: 35, sid: 100, dist: 100 },
    radio: Object.assign({}, RCFG, { chambers: [0, 2], rescale: true, roi: 0 }),
    fluoro: Object.assign({}, FLUORO, { n: 6, base: 0, step: 25, zstep: 0, cine: 900, staffD: 100, pb: 0.5 }),
    mammo: Object.assign({}, MCFG, { scatterRun: null }),
    ct: Object.assign({}, CTCFG, { sd: 1, nread: 3, region: 'Abdomen and pelvis', dw: null, dwName: '' }),
  });
  const S = Object.assign({ tab: 'tube', preset: null, seed: 1, own: {}, held: {} }, freshState());      // held: the set-up each part's settings came from
  // Starting a mission puts every setting of the page back to a first visit's value; the mission's preset is then loaded on top when the
  // page is entered again (the framework opens the route right after this event). So whatever the trainee set before pressing Start (a
  // distance, a filter, a noise reading, the mAs) is not carried into the mission, and cannot count as the trainee's work.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'xray') return;
    Object.assign(S, freshState()); delete S.flatK; S.held = {};      // nothing held: the mission's set-up is applied in full
    // xray-ei-hit: the manual mAs box holds the page's default of 2 mAs, which gives a deviation index of +0.99 dB (the exposure control picks
    // 1.6 mAs), so switching the control off would already meet the goal. The mission starts the manual box at 6 mAs, a deviation of about +5.6 dB,
    // so that the trainee has to set the mAs. (A trainee without a mission still finds 2 mAs.)
    if (ev.id === 'xray-ei-hit') S.radio.mas = EI_START_MAS;
  });
  // the settings a mission starts from, as the trainee sees them on opening it: the page's defaults with the preset on top
  const startOf = (tab, id) => Object.assign(freshState()[tab], tab === 'radio' ? { cu: 0, add: [], inter: 'aluminium', strip: 0.02 } : {}, presetSetOf(id));
  const differs = (P, P0, keys) => keys.some(k => JSON.stringify(P[k]) !== JSON.stringify(P0[k]));
  // Several steps below tick when the trainee has moved a setting away from its starting value; a page that is only open, or whose controls
  // are re-entered at the value they hold, ticks none.
  let cur = null;        // the open tab: { destroy, calc }
  const FILT = [['none', 'None'], ['aluminium', 'Aluminium'], ['copper', 'Copper'], ['molybdenum', 'Molybdenum'], ['rhodium', 'Rhodium'], ['silver', 'Silver']];
  const addOf = (m, t) => (m !== 'none' && t > 0 ? [[m, t]] : []);
  const f1 = (x, d) => (isFinite(x) ? fmt.fix(x, d === undefined ? 1 : d) : '–');
  const g3 = x => (isFinite(x) ? fmt.sig(x, 3) : '–');
  const prose = (t, cls) => h('p', { class: cls || 'small muted', text: t });
  const sl = o => ui.slider(Object.assign({ live: true }, o));
  function mkChartBox(T, o) { const box = h('div', { class: 'xray-chart' }); const c = new BL.Chart(box, o); T.charts.push(c); return [box, c]; }
  function sched(T, fn) { return () => { if (T.pend || T.dead) return; T.pend = true; requestAnimationFrame(() => { T.pend = false; if (!T.dead) fn(); }); }; }
  function newT() { return { charts: [], stages: [], dead: false, pend: false, offs: [], timers: [] }; }
  function destroyT(T) {
    T.dead = true; for (const c of T.charts) { try { c.destroy(); } catch (e) { /* ignore */ } } for (const s of T.stages) { try { s.destroy(); } catch (e) { /* ignore */ } }
    for (const o of T.offs) { try { o(); } catch (e) { /* ignore */ } } for (const t of T.timers) clearTimeout(t);
  }
  // the points of a spectrum for a chart: bins as they are, K lines as narrow spikes
  function specPts(sp, scale) {
    const all = [];
    for (let i = 0; i < sp.nc; i++) all.push([sp.E[i], sp.w[i] / DE * scale]);
    for (let i = sp.nc; i < sp.E.length; i++) all.push([sp.E[i] - 0.02, 0], [sp.E[i], sp.w[i] / DE * scale * 0.5], [sp.E[i] + 0.02, 0]);
    all.sort((a, b) => a[0] - b[0]);
    return all;
  }
  // the first row of the strip (the lead and four more) stands in the first view with the stage: one line for a name, one for its
  // sub line. So an explanation stands on the lead, on a short name, in a later row, or on the panel that shows the same quantity.
  const tileOf = (id, label, unit, help) => ui.tile({ id: id, label: label, unit: unit, help: help });
  // the result of a run, or how far it is, in the status line under the picture; the bar itself is the frame's run line
  const TRY_ICON = (ui.ICONS || []).indexOf('controls') >= 0 ? 'controls' : 'layers';      // a button that sets a control: not a run, so no triangle
  // a main button's short name, which a phone's bar can write under it
  const short = (b, t) => { b.setAttribute('data-short', t); return b; };
  const statusOf = (wb, id) => { const s = h('span', { id: id }); wb.status(s); return s; };
  // an own-data box: buttons and an output area
  function ownBox(key, helpText, openOpts, onClear) {
    const out = h('div', { class: 'stack', id: 'xray-' + key + '-own-out' });
    const open = ui.button({ id: 'xray-' + key + '-load', label: 'Use my data', icon: 'download', onClick: () => BL.importer.open(openOpts) });
    const clear = BL.importer.clearButton('xray-' + key, () => { onClear(); BL.clear(out); });
    const box = h('div', { class: 'stack', id: 'xray-' + key + '-own' }, h('div', { class: 'row' }, open, clear), prose(helpText), out, BL.importer.privacyNote());
    box.out = out; return box;
  }
  // ====================================================================================================== tab 1: tube and spectrum
  const tubeOpts = P => ({ anode: P.anode, kvp: P.kvp, angle: P.angle, ripple: P.ripple, inh: P.inh, be: P.anode === 'W' ? 0 : 0, add: addOf(P.fm, P.ft).concat(addOf(P.fm2, P.ft2)) });
  function tubeSample(P) {
    const R = BL.kv.rng(7), g = () => { const u = R(), v = R(); return Math.sqrt(-2 * Math.log(Math.max(1e-12, u))) * Math.cos(2 * Math.PI * v); };
    const rows = [], kv = [60, 70, 80, 90, 100, 110, 120];
    for (const k of kv) rows.push([k, 10, kermaPerMAs(beam(Object.assign({}, tubeOpts(P), { kvp: k })), P.dist) * 10 * (1 + 0.004 * g())]);
    const b80 = kermaPerMAs(beam(Object.assign({}, tubeOpts(P), { kvp: 80 })), P.dist);
    for (const m of [2, 5, 20, 50, 100, 200]) rows.push([80, m, b80 * Math.max(0, m - 0.15) * (1 + 0.004 * g())]);
    for (let i = 0; i < 4; i++) rows.push([80, 10, b80 * 10 * (1 + 0.004 * g())]);
    return { kind: 'table', name: 'sample tube output (synthetic)', columns: [{ name: 'kV', unit: 'kV' }, { name: 'mAs', unit: 'mAs' }, { name: 'Air kerma', unit: 'uGy' }], rows: rows.map(r => r.map(v => +v.toPrecision(5))), meta: { delimiter: 'comma', header: true, format: 'text' }, fromSample: true };
  }
  function hvlSample(P) {
    const R = BL.kv.rng(11), g = () => { const u = R(), v = R(); return Math.sqrt(-2 * Math.log(Math.max(1e-12, u))) * Math.cos(2 * Math.PI * v); };
    const bm = beam(tubeOpts(P)), rows = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5].map(t => [t, +(BL.kv.reading(bm, 'aluminium', t, 0.003) * 100 * (1 + 0.003 * g())).toPrecision(5)]);
    return { kind: 'table', name: 'sample half-value layer readings (synthetic)', columns: [{ name: 'Added Al', unit: 'mm' }, { name: 'Reading', unit: 'uGy' }], rows: rows, meta: { delimiter: 'comma', header: true, format: 'text' }, fromSample: true };
  }
  // ---- the tube drawing: a cutaway of the tube insert with the beam fan shaded by the heel effect. World units 0..100 by 1..59; labels never share a row.
  const FILT_SHORT = { aluminium: 'Al', copper: 'Cu', molybdenum: 'Mo', rhodium: 'Rh', silver: 'Ag' };
  // on a narrow picture the values of the parts are a list under the drawing, not labels on it (three rows)
  const tubeTight = w => w < ui.px(450);
  function drawTube(c, s, P, hp, phase) {
    if (!hp.length) return;
    const W = (x, y) => s.toScreen(x, y), k = s.len(1), th = clamp(P.angle, 5, 30) * Math.PI / 180;
    const dim = BL.css('--screen-dim'), line = BL.css('--screen-line'), raised = BL.css('--screen-3');
    const lamp = BL.css('--lamp'), eCol = BL.css('--ss1'), dose = ui.colormap('dose'), tight = tubeTight(s.w), accent = BL.css('--screen-accent');
    // a label stays whole: it moves in from the edge of the picture when its text is wider than the room there
    const put = (t, x, y, o) => { const w = s.textWidth(t, o), a = o.align || 'left', x0 = a === 'right' ? x - w : a === 'center' ? x - w / 2 : x; s.text(t, clamp(x0, 6, Math.max(6, s.w - 6 - w)), y, Object.assign({}, o, { align: 'left' })); };
    const fp = [52, 21], fs = W(fp[0], fp[1]), xl = 52 - 26 * P.field / 50, xr = 52 + 26 * P.field / 50, yR = 42.5 + 6 * (P.sid - 50) / 150, xlS = W(xl, 0)[0], xrS = W(xr, 0)[0];
    const tmax = Math.max(1e-9, ...hp.map(p => p.tube)), rmax = Math.max(1e-9, ...hp.map(p => p.receptor));
    const grad = (vals, mx) => { const g = c.createLinearGradient(xlS, 0, xrS, 0); vals.forEach((v, i) => g.addColorStop(i / (vals.length - 1), dose.css(clamp(0.16 + 0.82 * v / mx, 0, 1)))); return g; };
    const rr = (x0, y0, x1, y1, r) => { const a = W(x0, y0), b = W(x1, y1), q = Math.max(1, Math.min(r * k, (b[0] - a[0]) / 2, (b[1] - a[1]) / 2)); c.beginPath(); c.moveTo(a[0] + q, a[1]); c.arcTo(b[0], a[1], b[0], b[1], q); c.arcTo(b[0], b[1], a[0], b[1], q); c.arcTo(a[0], b[1], a[0], a[1], q); c.arcTo(a[0], a[1], b[0], a[1], q); c.closePath(); };
    const poly = pts => { c.beginPath(); pts.forEach((p, i) => { const q = W(p[0], p[1]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); };
    const sheen = (y0, y1, a0, a1) => { const g = c.createLinearGradient(0, W(0, y0)[1], 0, W(0, y1)[1]); g.addColorStop(0, 'rgba(255,255,255,' + a0 + ')'); g.addColorStop(1, 'rgba(0,0,0,' + a1 + ')'); c.fillStyle = g; c.fill(); };
    c.save();
    // the beam fan, additive, shaded across the field by the intensity leaving the tube
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.8; c.fillStyle = grad(hp.map(p => p.tube), tmax);
    poly([fp, [xl, yR], [xr, yR]]); c.fill(); c.restore();
    c.save(); c.strokeStyle = dim; c.globalAlpha = 0.55; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath();
    c.moveTo(fs[0], fs[1]); c.lineTo(W(xl, yR)[0], W(xl, yR)[1]); c.moveTo(fs[0], fs[1]); c.lineTo(W(xr, yR)[0], W(xr, yR)[1]); c.stroke();
    c.beginPath(); c.moveTo(fs[0], fs[1]); c.lineTo(fs[0], W(0, yR)[1]); c.stroke(); c.restore();
    // glass envelope
    rr(8, 8, 74, 34, 5); const gg = c.createLinearGradient(0, W(0, 8)[1], 0, W(0, 34)[1]); gg.addColorStop(0, 'rgba(140,175,220,0.16)'); gg.addColorStop(1, 'rgba(140,175,220,0.04)');
    c.fillStyle = gg; c.fill(); c.strokeStyle = line; c.lineWidth = 1.6; c.stroke();
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(W(12, 10.2)[0], W(12, 10.2)[1]); c.lineTo(W(70, 10.2)[0], W(70, 10.2)[1]); c.stroke(); c.restore();
    // anode: copper body with the tilted tungsten target; the face leans so that the anode side of the beam grazes it
    const sn = Math.sin(th), cs = Math.cos(th), top = [fp[0] - sn * 11, fp[1] - cs * 11], bot = [fp[0] + sn * 11, fp[1] + cs * 11];
    poly([[70, 17.5], [80, 17.5], [80, 24.5], [70, 24.5]]); c.fillStyle = ui.mat('copper'); c.fill(); sheen(17.5, 24.5, 0.25, 0.3);
    poly([top, [70, top[1]], [70, bot[1]], bot]); c.fillStyle = ui.mat('copper'); c.fill(); sheen(top[1], bot[1], 0.25, 0.35); c.strokeStyle = line; c.lineWidth = 1; c.stroke();
    poly([top, bot, [bot[0] + 1.7, bot[1]], [top[0] + 1.7, top[1]]]); c.fillStyle = ui.mat('tungsten'); c.fill(); sheen(top[1], bot[1], 0.35, 0.2);
    // cathode: focusing cup and filament
    c.beginPath(); [[26, 14.5], [16, 14.5], [13.5, 17], [13.5, 25], [16, 27.5], [26, 27.5], [26, 25.3], [18.2, 25.3], [18.2, 16.7], [26, 16.7]].forEach((p, i) => { const q = W(p[0], p[1]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath();
    c.fillStyle = raised; c.fill(); sheen(14.5, 27.5, 0.28, 0.35); c.strokeStyle = line; c.lineWidth = 1; c.stroke();
    // electrons: a converging stream with glow, and dots that flow with the current
    c.save(); c.globalCompositeOperation = 'lighter';
    const e0 = W(24.8, 21), e1 = [fs[0] - 1.5 * k, fs[1]], eg = c.createLinearGradient(e0[0], 0, e1[0], 0); eg.addColorStop(0, 'rgba(110,170,255,0.10)'); eg.addColorStop(1, 'rgba(150,200,255,0.42)');
    c.fillStyle = eg; c.beginPath(); c.moveTo(e0[0], e0[1] - 2.7 * k); c.lineTo(e1[0], e1[1] - 0.5 * k); c.lineTo(e1[0], e1[1] + 0.5 * k); c.lineTo(e0[0], e0[1] + 2.7 * k); c.closePath(); c.fill();
    c.strokeStyle = eCol; c.globalAlpha = 0.85; c.lineWidth = 1.4; c.beginPath(); c.moveTo(e0[0], e0[1]); c.lineTo(e1[0], e1[1]); c.stroke();
    const nd = clamp(Math.round(6 + 3 * Math.log10(Math.max(0.1, P.mas) / 0.1)), 6, 18);
    c.fillStyle = '#d6e8ff'; for (let i = 0; i < nd; i++) { const u = ((i + phase * nd) % nd) / nd, x = e0[0] + (e1[0] - e0[0]) * u, hw = (2.7 - 2.2 * u) * k, y = e0[1] + (((i * 0.618) % 1) * 2 - 1) * hw * 0.75; c.globalAlpha = 0.9; c.beginPath(); c.arc(x, y, 1.3, 0, 6.2832); c.fill(); }
    // glow at the filament and at the focal spot
    const fl = W(21.5, 21), fg = c.createRadialGradient(fl[0], fl[1], 0, fl[0], fl[1], 5 * k); fg.addColorStop(0, 'rgba(255,200,110,0.85)'); fg.addColorStop(1, 'rgba(255,150,40,0)'); c.globalAlpha = 0.75; c.fillStyle = fg; c.beginPath(); c.arc(fl[0], fl[1], 5 * k, 0, 6.2832); c.fill();
    const sg = c.createRadialGradient(fs[0], fs[1], 0, fs[0], fs[1], 6 * k); sg.addColorStop(0, 'rgba(255,245,215,1)'); sg.addColorStop(0.3, 'rgba(255,175,80,0.6)'); sg.addColorStop(1, 'rgba(255,110,30,0)'); c.globalAlpha = 0.95; c.fillStyle = sg; c.beginPath(); c.arc(fs[0], fs[1], 6 * k, 0, 6.2832); c.fill();
    c.restore();
    c.strokeStyle = lamp; c.lineWidth = 1.6; c.lineJoin = 'round'; c.beginPath();
    for (let i = 0; i <= 8; i++) { const q = W(19 + i * 0.7, 21 + (i % 2 ? 1.3 : -1.3)); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); } c.stroke();
    // the anode angle, between the central ray and the target face
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.fillStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(fs[0], fs[1]); c.arc(fs[0], fs[1], 9 * k, Math.PI / 2 - th, Math.PI / 2, false); c.closePath(); c.fill(); c.stroke(); c.restore();
    // filtration slabs under the tube window
    const bands = []; if (P.inh > 0) bands.push(['aluminium', f1(P.inh, 1) + ' mm Al']);
    for (const [m, t] of [[P.fm, P.ft], [P.fm2, P.ft2]]) if (m !== 'none' && t > 0) bands.push([m, fmt.fix(t, 2) + ' mm ' + (FILT_SHORT[m] || m)]);
    bands.forEach((b, i) => { const y = 35.4 + i * 1.5; rr(38, y, 66, y + 1.2, 0.4); c.fillStyle = (b[0] === 'aluminium' || b[0] === 'copper') ? ui.mat(b[0]) : '#b9b3a2'; c.fill(); });
    const filters = bands.map(b => b[1]).join(' + ') || 'none';
    // receptor with the air kerma across it, and the field length
    const yB = W(0, yR + 3.6)[1];
    rr(21, yR, 83, yR + 3.6, 0.8); c.fillStyle = raised; c.fill(); c.strokeStyle = line; c.lineWidth = 1; c.stroke();
    const ra = W(xl, yR + 0.6), rb = W(xr, yR + 3); c.fillStyle = grad(hp.map(p => p.receptor), rmax); c.fillRect(ra[0], ra[1], rb[0] - ra[0], rb[1] - ra[1]);
    s.dim(xlS, yB + 9, xrS, yB + 9, '', {});
    const last = hp[hp.length - 1], lowT = 100 * last.tube / tmax;
    // the two edges of the field, each with what the tube sends there. The names stand at the edges of the field; where the field is
    // too narrow on the screen for both, they grow outwards from its middle, so they never meet
    const nm = { size: 12, color: dim }, wC = s.textWidth('Cathode side', nm), wA = s.textWidth('Anode side', nm), mid = f1(P.field, 0) + ' cm field', wM = s.textWidth(mid, { size: 12 });
    const r1 = yB + 13 + ui.px(12), r2 = r1 + ui.px(15), room = xrS - xlS, meet = room < wC + wA + 16, xm = (xlS + xrS) / 2, xC = meet ? xm - 8 : xlS, xA = meet ? xm + 8 : xrS, aC = meet ? 'right' : 'left', aA = meet ? 'left' : 'right';
    put('Cathode side', xC, r1, { size: 12, color: dim, align: aC }); put('100 %', xC, r2, { size: 12, align: aC, mono: true });
    put('Anode side', xA, r1, { size: 12, color: dim, align: aA }); put(f1(lowT, 0) + ' %', xA, r2, { size: 12, align: aA, mono: true });
    if (room > wC + wA + wM + 24) put(mid, xm, r1, { size: 12, align: 'center' });
    // the part chosen in the dock: a ring round it and its name in the accent
    const sel = P.part === 'filter' ? W(52, 37) : P.part === 'detector' ? W(52, yR + 1.8) : P.part === 'spot' ? fs : null, tint = part => (P.part === part ? accent : dim);
    if (sel) { c.save(); c.strokeStyle = accent; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(sel[0], sel[1], 9 * k, 0, 2 * Math.PI); c.stroke(); c.restore(); }
    // labels of the parts, over the ring; none shares a row with another
    put('Cathode', W(20, 0)[0], W(0, 5)[1], { size: 12, align: 'center', weight: 600 }); put('Anode', W(62, 0)[0], W(0, 5)[1], { size: 12, align: 'center', weight: 600 });
    if (tight) {
      if (sel) put({ spot: 'Focal spot', filter: 'Filters', detector: 'Receptor' }[P.part], sel[0] + 9 * k + 5, sel[1] + (P.part === 'spot' ? -4 * k : ui.px(4)), { size: 12, color: accent });
      const row = (i, name, v, col) => { const y = s.h - 8 - ui.px(17) * (2 - i), t = { size: 12, color: dim }; put(name, 12, y, t); s.text(v, 12 + s.textWidth(name, t) + 8, y, { size: 12, mono: true, color: col || BL.css('--screen-ink') }); };
      row(0, 'Electron beam', P.kvp + ' kV', lamp); row(1, 'Filtration', filters); row(2, 'Anode angle', P.angle + '°');
      c.restore(); return;
    }
    const lead = (x0, y0, x1, y1) => { c.save(); c.strokeStyle = dim; c.globalAlpha = 0.7; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.restore(); };
    put('Receptor', W(85, 0)[0], (W(0, yR)[1] + yB) / 2 + ui.px(4), { size: 12, align: 'left', color: tint('detector') });
    // the filters in one row, or in two where their values are too long for the room left of them
    const fy = W(0, 36.2)[1], ft = { size: 12, align: 'right', mono: true }, one = s.textWidth(filters, ft) < W(36, 0)[0] - 8 ? [filters] : [bands.slice(0, 2).map(b => b[1]).join(' + '), '+ ' + bands.slice(2).map(b => b[1]).join(' + ')];
    if (bands.length) { put('Filtration', W(36, 0)[0], fy, { size: 12, align: 'right', color: tint('filter') }); one.forEach((t, i) => put(t, W(36, 0)[0], fy + ui.px(14) * (i + 1), ft)); }
    put(P.kvp + ' kV', W(34, 0)[0], W(0, 16.6)[1] - ui.px(15), { size: 12, align: 'center', mono: true, color: lamp }); put('Electron beam', W(34, 0)[0], W(0, 16.6)[1], { size: 12, align: 'center', color: dim });
    put('Focal spot', W(43, 0)[0], W(0, 32)[1], { size: 12, align: 'right', color: tint('spot') }); lead(W(43.6, 0)[0], W(0, 31)[1], fs[0] - 3, fs[1] + 3);
    put('Filament', W(20, 0)[0], W(0, 32)[1], { size: 12, align: 'center', color: dim });
    put('Anode angle', W(90, 0)[0], W(0, 14.6)[1] - ui.px(15), { size: 12, align: 'center', color: dim }); put(P.angle + '°', W(90, 0)[0], W(0, 14.6)[1], { size: 12, align: 'center', mono: true });
    lead(W(84, 0)[0], W(0, 15.5)[1], fs[0] + 9 * k * Math.cos(Math.PI / 2 - th / 2), fs[1] + 9 * k * Math.sin(Math.PI / 2 - th / 2));
    c.restore();
  }
  function tubeTab(wb) {
    const T = newT(), P = S.tube, run = sched(T, () => calc()), on = k => v => { P[k] = v; run(); };
    if (!(P.track > 0)) P.track = 3;
    if (!P.part) P.part = '';
    // what is selected in the drawing, in words; it changes with every setting, so it is not a live region
    const apparatus = h('p', { id: 'xray-tube-apparatus', class: 'small span-all' });
    wb.panels.appendChild(apparatus);
    wb.rail.appendChild(ui.group('Tube', [
      ui.seg({ id: 'xray-tube-anode', label: 'Anode material', items: [['W', 'Tungsten'], ['Mo', 'Molybdenum'], ['Rh', 'Rhodium'], ['Ag', 'Silver']], value: P.anode, onChange: on('anode') }),
      sl({ id: 'xray-tube-kvp', label: 'Tube potential, peak', min: 20, max: 150, step: 1, value: P.kvp, unit: 'kV', onChange: on('kvp'), help: 'The highest potential across the tube. The photon energies run up to this value in keV.' }),
      sl({ id: 'xray-tube-mas', label: 'Tube current-time product', min: 0.1, max: 500, log: true, value: P.mas, unit: 'mAs', onChange: on('mas') }),
      sl({ id: 'xray-tube-angle', label: 'Anode angle', min: 5, max: 30, step: 1, value: P.angle, unit: '°', onChange: on('angle'), help: 'Angle between the target face and the central ray. A steeper (smaller) angle gives a smaller effective focal spot but a larger heel effect.' }),
      sl({ id: 'xray-tube-ripple-set', label: 'Voltage ripple', min: 0, max: 100, step: 1, value: P.ripple, unit: '%', onChange: on('ripple'), help: 'How far the potential falls below its peak during the exposure, as a percentage of the peak. About 4 % for a high-frequency generator, about 100 % for a single-phase one. The program spreads the potential evenly between the peak and the lowest value.' }),
    ]));
    const fmS = ui.select({ id: 'xray-tube-fm', label: 'Added filter 1', items: FILT, value: P.fm, onChange: on('fm') });
    const ftS = ui.number({ id: 'xray-tube-ft', label: 'Thickness of filter 1', min: 0, max: 5, step: 0.01, value: P.ft, unit: 'mm', decimals: 3, onChange: on('ft') });
    wb.rail.appendChild(ui.group('Filtration', [
      sl({ id: 'xray-tube-inh', label: 'Inherent filtration', min: 0, max: 4, step: 0.1, value: P.inh, unit: 'mm Al', onChange: on('inh'), help: 'The tube window, oil and housing, as an aluminium thickness (typical 0.5 to 3 mm).' }),
      fmS,
      ftS,
      ui.select({ id: 'xray-tube-fm2', label: 'Added filter 2', items: FILT, value: P.fm2, onChange: on('fm2') }),
      ui.number({ id: 'xray-tube-ft2', label: 'Thickness of filter 2', min: 0, max: 5, step: 0.01, value: P.ft2, unit: 'mm', decimals: 3, onChange: on('ft2') }),
    ]));
    const pgT = predictGroup({ id: 'xray-pr-hvl', title: 'Predict first', prompt: 'Add another 2 mm of aluminium to the beam as it is set now. By what factor does the first half-value layer change?', unit: '×', tolerance: 0.15,
      actual: () => { const o = tubeOpts(P); return hvlAl(beam(Object.assign({}, o, { add: o.add.concat([['aluminium', 2]]) }))).hvl1 / hvlAl(beam(o)).hvl1; },
      explain: a => 'The model: ' + fmt.fix(a, 2) + ' ×, a rise of ' + f1((a - 1) * 100, 0) + ' %. The HVL does not grow by the 2 mm you add: the filter removes the softest photons first, so the beam is already harder and each extra millimetre takes out less.' });
    if (pgT) wb.rail.appendChild(pgT);
    wb.rail.appendChild(ui.group('Geometry', [
      sl({ id: 'xray-tube-sid', label: 'Source to image distance', min: 50, max: 200, step: 5, value: P.sid, unit: 'cm', onChange: on('sid') }),
      sl({ id: 'xray-tube-field', label: 'Field length along the tube axis', min: 10, max: 50, step: 1, value: P.field, unit: 'cm', onChange: on('field') }),
      sl({ id: 'xray-tube-dist', label: 'Distance for the air kerma shown', min: 50, max: 200, step: 5, value: P.dist, unit: 'cm', onChange: on('dist') }),
    ], { collapsible: true, open: false }));
    wb.rail.appendChild(ui.group('Inspect the tube', [ui.select({ id: 'xray-tube-part', label: 'Part marked in the picture', items: [['', 'Nothing marked'], ['spot', 'Focal spot and anode angle'], ['filter', 'Filtration'], ['detector', 'Detector plane']], value: P.part, onChange: on('part') }),
      sl({ id: 'xray-tube-track', label: 'Actual focal track length (illustrative)', min: 1, max: 6, step: 0.1, value: P.track, unit: 'mm', onChange: on('track'), help: 'Projected length = actual length × sin(anode angle). This geometry does not change the spectrum or simulate spatial resolution.' })]));
    // the stage: a cutaway of the tube with the heel effect along the field (schematic, not to scale), beside the spectrum it makes
    const canvas = h('canvas', { id: 'xray-tube-canvas' }), [sBox, sChart] = mkChartBox(T, { screen: true, fill: true, aspect: 0.62, minH: 200, maxH: 760 });
    wb.panes([{ id: 'tube', title: 'Tube', short: 'Tube', el: canvas }, { id: 'spectrum', title: 'Spectrum at 1 m', short: 'Spectrum', el: h('div', { class: 'xray-lit', id: 'xray-tube-spec' }, sBox), caption: 'Photons per square millimetre, keV and mAs on the central ray. The spikes are the K lines of the anode.' }], { layouts: ['two'] });
    T.offs.push(() => wb.panes(null));
    wb.status('Schematic, not to scale.');
    const listed = () => (tubeTight(canvas.clientWidth || 600) ? ui.px(17) * 3 + ui.px(27) - 17 : 0);      // the rows under a narrow drawing, and what the names of the field's edges need in larger text
    let heelPts = [], phase = 0, said = '';
    const st = ui.stage(canvas, { label: 'Cutaway sketch of the x-ray tube and the beam', describe: () => said, world: { x0: 0, x1: 100, y0: 1, y1: 59 }, height: w => w * 0.6 + listed(), pad: { l: 12, r: 12, t: 8, get b() { return 8 + listed(); } }, minH: 240, maxH: 760, zoom: false, draw(c, s) { drawTube(c, s, P, heelPts, phase); } });
    // the electrons flow; the loop of the kit rests (one still picture) while motion is paused or reduced, the tab is hidden or the
    // drawing is out of view
    if (st.loop) T.offs.push(st.loop(t => { phase = (t / 1600) % 1; }));
    BL.calmL2.hint(wb, 'xray-try', 'press the button to put 0.2 mm of copper in the beam and watch the half-value layer jump while the output falls.');
    // its words follow the filter that is set, whoever set it
    const cuIn = () => P.fm === 'copper' && P.ft > 0, tryWord = () => (cuIn() ? 'Take the copper out' : 'Add 0.2 mm copper');
    const tryBtn = ui.button({ id: 'xray-tube-try', label: tryWord(), icon: 'layers', kind: 'primary', onClick: () => { const on = cuIn(); fmS.set(on ? 'none' : 'copper', true); ftS.set(on ? 0 : 0.2, true); } });
    wb.toolbar.insertBefore(tryBtn, wb.toolbar.firstChild);      // before the pane switch: on a phone the row is wider than the screen
    T.stages.push(st);
    // tiles
    const tl = { out: tileOf('xray-tube-out', 'Air kerma per mAs', 'µGy/mAs'), kerma: tileOf('xray-tube-kerma', 'Air kerma', 'mGy', 'Computed from the spectrum and the engine’s radiation yield; real tubes differ.'),
      hvl: tileOf('xray-tube-hvl', 'First half-value layer', 'mm Al'), mean: tileOf('xray-tube-mean', 'Mean photon energy', 'keV'), kl: tileOf('xray-tube-kline', 'K-line share', '%') };
    wb.strip.set([tl.hvl, tl.out, tl.kerma, tl.mean, tl.kl], { lead: tl.hvl });
    // charts and tables
    const heelT = h('p', { id: 'xray-tube-heelt', class: 'small' }), [hBox, hChart] = mkChartBox(T, { aspect: 0.45, maxH: 280, minH: 200 });
    wb.trace({ chart: sChart });
    wb.panels.appendChild(ui.panel('Heel effect across the field', h('div', { class: 'stack' }, hBox, heelT), { id: 'xray-tube-heelp', help: 'Photons leaving the target at a shallower angle to its face cross more target material. The side towards the anode is weaker. The receptor curve also includes the inverse-square law and the tilt of the receptor.' }));
    const tbl = ui.table({ id: 'xray-tube-table', caption: 'Quality of the beam set here', columns: [{ key: 'q', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }, { key: 'u', label: 'Unit' }], rows: [] });
    wb.panels.appendChild(ui.panel('Beam quality', tbl, { id: 'xray-tube-quality' }));
    // own data
    const ownOut = BL.importer ? ownBox('tube', 'Load measured air kerma against kV and mAs, or readings behind added aluminium. The program analyses them with the same functions it uses on the simulated tube, and puts the model for the filtration set on this page beside them.', { accept: ['table'], title: 'Tube measurements', help: 'Columns: tube potential, mAs, air kerma. Or: added aluminium (mm) and reading (HVL). The first row of an HVL set must be 0 mm.', sample: () => tubeSample(P),
      columns: [{ id: 'kvp', label: 'Tube potential', units: [['kV', 1]], match: /kv/i, index: 0, required: false }, { id: 'mas', label: 'mAs', units: [['mAs', 1], ['mA s', 1]], match: /mas/i, index: 1 }, { id: 'kerma', label: 'Air kerma or reading', units: [['uGy', 1], ['mGy', 1000], ['Gy', 1e6]], match: /kerma|dose|reading|gy/i, index: 2 }, { id: 'al', label: 'Added aluminium (HVL set only)', units: [['mm', 1], ['cm', 10]], match: /al|mm|thick/i, required: false }],
      onData: res => { S.own.tube = res; renderOwn(); } }, () => { S.own.tube = null; BL.importer.forget('tube'); }) : null;
    if (ownOut) wb.panels.appendChild(ui.panel('Your tube measurements', ownOut, { id: 'xray-tube-own-panel', span: 'all' }));
    function renderOwn() {
      if (!ownOut) return; const res = S.own.tube; BL.clear(ownOut.out); if (!res || !res.map) return;
      const m = res.map, model = beam(tubeOpts(P));
      if (m.al && m.mas === undefined) return;
      const hasHvl = m.al && !m.kvp;
      if (hasHvl) {
        const rows = m.al.values.map((v, i) => ({ mm: v, reading: m.kerma.values[i] })), a = analyseHVL(rows), mod = hvlAl(model);
        if (!a) { ownOut.out.appendChild(ui.callout('warn', 'The readings need a row at 0 mm and at least three points, with the reading falling below half of the first one.')); return; }
        ownOut.out.appendChild(ui.table({ id: 'xray-own-hvl', caption: 'Half-value layer from your readings and from the model', columns: [{ key: 'q', label: 'Quantity' }, { key: 'you', label: 'Your data', num: true }, { key: 'mod', label: 'Model for this page', num: true }], rows: [{ q: 'First HVL, interpolated (mm Al)', you: f1(a.hvl, 2), mod: f1(mod.hvl1, 2) }, { q: 'First HVL, from a straight-line fit (mm Al)', you: f1(a.hvlFit, 2), mod: '–' }, { q: 'Ratio, yours to the model', you: f1(a.hvl / mod.hvl1, 2), mod: '1.00' }] }));
        ownOut.out.appendChild(prose('The interpolation is log-linear between the two readings that straddle half the unfiltered reading. It assumes narrow-beam geometry: scatter from the filters or a large field makes the HVL read high. The model is the beam on this page.'));
        return;
      }
      const rows = res.rows.map((r, i) => ({ kvp: m.kvp ? m.kvp.values[i] : P.kvp, mas: m.mas.values[i], kerma: m.kerma.values[i] })), a = analyseOutput(rows);
      if (!a) { ownOut.out.appendChild(ui.callout('warn', 'Not enough rows with a positive mAs and kerma.')); return; }
      const mrows = a.groups.map(g => { const mod = kermaPerMAs(beam(Object.assign({}, tubeOpts(P), { kvp: g.kvp })), P.dist); return { kvp: g.kvp, n: g.n, per: g.perMAs, mod: mod, ratio: g.perMAs / mod, lin: g.mset > 1 ? g.linearity : NaN, cov: g.mset === 1 && g.n > 1 ? g.cov : NaN }; });
      ownOut.out.appendChild(ui.table({ id: 'xray-own-output', caption: 'Tube output from your readings and from the model', columns: [{ key: 'kvp', label: 'kV', num: true }, { key: 'n', label: 'Readings', num: true }, { key: 'per', label: 'Kerma per mAs (µGy/mAs)', num: true, format: g3 }, { key: 'mod', label: 'Model (µGy/mAs)', num: true, format: g3 }, { key: 'ratio', label: 'Yours / model', num: true, format: x => fmt.fix(x, 2) }, { key: 'lin', label: 'Linearity coefficient', num: true, format: g3 }, { key: 'cov', label: 'Reproducibility (CoV)', num: true, format: g3 }], rows: mrows }));
      const bad = mrows.filter(r => r.lin > 0.1 || r.cov > 0.05);
      ownOut.out.appendChild(ui.callout(bad.length ? 'warn' : 'good', (bad.length ? 'At least one set is outside the typical tolerances (linearity coefficient 0.1, coefficient of variation 0.05). ' : 'Every set is inside the typical tolerances (linearity coefficient 0.1, coefficient of variation 0.05). ') + 'Use the tolerances of your own protocol.', { title: bad.length ? 'Check' : 'Within typical limits' }));
      if (a.power !== undefined) ownOut.out.appendChild(prose('Output against tube potential: kerma per mAs ∝ kV^' + fmt.fix(a.power, 2) + (isFinite(a.powerErr) ? ' ± ' + fmt.fix(a.powerErr, 2) : '') + ' (straight-line fit on logarithms of the set means, each kV counted once). Typical values are between 2 and 3 for filtered beams.', 'small'));
      ownOut.out.appendChild(prose('Assumptions: the kerma is the reading at ' + P.dist + ' cm (set under Geometry) in the unit you chose when importing; linearity coefficient = (largest - smallest) / (largest + smallest) of kerma per mAs across the mAs values at one kV; the model uses the filtration on this page. Keep your readings at one position and correct for the chamber calibration first.', 'small'));
    }
    function calc() {
      const o = tubeOpts(P), bm = beam(o), raw = beam(Object.assign({}, o, { inh: 0, add: [] })), K = kermaPerMAs(bm, 100), hv = hvlAl(bm);
      const sc = ELEC_PER_MAS / (4 * Math.PI * 1e4) / 100 / 1000;
      sChart.set({ x: { label: 'Photon energy', unit: 'keV', min: 0, max: Math.ceil(P.kvp / 10) * 10 }, y: { label: 'Photons per mm², keV and mAs', unit: '10³', min: 0 },
        series: [{ name: 'No filtration', color: '--ss4', pts: specPts(raw, sc), dash: [5, 3], width: 1.5 }, { name: 'Filtered', color: '--ss1', pts: specPts(bm, sc), width: 2 }],
        label: 'Photon spectrum of the beam at 1 metre: before and after filtration.' });
      const hp = heel(Object.assign({}, o, { ripple: 0 }), P.sid, P.field); heelPts = hp;
      hChart.set({ x: { label: 'Position along the tube axis (+ towards the anode)', unit: 'cm', min: -P.field / 2, max: P.field / 2 }, y: { label: 'Relative air kerma', unit: '%', min: 0, max: 130 },
        series: [{ name: 'Intensity from the tube', color: '--s1', pts: hp.map(p => [p.x, 100 * p.tube]) }, { name: 'Air kerma at the receptor', color: '--s2', dash: [5, 3], pts: hp.map(p => [p.x, 100 * p.receptor]) }], label: 'Heel effect.' });
      let kl = 0, tot = 0; for (let i = 0; i < bm.E.length; i++) { tot += bm.w[i]; if (i >= bm.nc) kl += bm.w[i]; }
      const kv = P.kvp + ' kV, ', added = addOf(P.fm, P.ft).concat(addOf(P.fm2, P.ft2)).map(a => ' + ' + fmt.sig(a[1], 2) + ' mm ' + (FILT_SHORT[a[0]] || a[0])).join('');
      tl.out.update({ value: K, sub: 'at 1 m, ' + P.kvp + ' kV' }); tl.kerma.update({ value: K * Math.pow(100 / P.dist, 2) * P.mas / 1000, sub: 'at ' + P.dist + ' cm, ' + g3(P.mas) + ' mAs' }); tl.hvl.update({ value: hv.hvl1, sub: kv + f1(P.inh, 1) + ' mm Al' + added });
      tl.mean.update({ value: meanEnergy(bm), sub: 'after the filters' }); tl.kl.update({ value: 100 * kl / tot, sub: 'of the photons' });
      heelT.textContent = 'The anode side gets ' + f1(100 * hp[hp.length - 1].tube / hp[0].tube, 0) + ' % of the cathode side, at the edges of a ' + P.field + ' cm field.';
      tryBtn.setLabel(tryWord()); short(tryBtn, cuIn() ? 'Copper out' : 'Copper in');
      // missions
      const heelPc = 100 * hp[hp.length - 1].tube / hp[0].tube;
      // xray-hvl-hardener: the 80 kV set-up starts at a first HVL of about 3.2 mm Al with 50 µGy/mAs, so the output half of the goal is
      // met from the start and the HVL half is not. The trainee has to add filtration, harden the beam to 5 mm Al, and then raise the kV
      // to win the output back. Progress is the share of the way from the starting HVL to 5 mm Al (0 at the start); the steps tick only
      // for a change from the start (filtration added, HVL reached, HVL reached with the kV raised and the output kept).
      const Q0 = refOf('tube80', () => { const q = startOf('tube', 'tube-80'); return { hvl: hvlAl(beam(tubeOpts(q))).hvl1, kvp: q.kvp, inh: q.inh }; });
      mprog('xray-hvl-hardener', (hv.hvl1 - Q0.hvl) / (5 - Q0.hvl), 'First HVL ' + f1(hv.hvl1, 1) + ' mm Al, output ' + f1(K, 1) + ' µGy/mAs');
      if ((P.fm !== 'none' && P.ft > 0) || (P.fm2 !== 'none' && P.ft2 > 0) || P.inh > Q0.inh + 1e-9) mstep('xray-hvl-hardener', 0);
      if (hv.hvl1 >= 5) mstep('xray-hvl-hardener', 1);
      if (hv.hvl1 >= 5 && K >= 20 && P.kvp > Q0.kvp) mstep('xray-hvl-hardener', 2);
      if (hv.hvl1 >= 5) { let n = 1; if (K >= 20) n = hv.hvl1 >= 7 ? 3 : 2; mdone('xray-hvl-hardener', { stars: n, value: +hv.hvl1.toFixed(2), unit: 'mm Al', note: 'Output ' + f1(K, 1) + ' µGy/mAs at 1 m' }); }
      // xray-heel-tamer: the steep 7° anode at 100 cm and a 43 cm field starts with the anode edge at about 0 % of the cathode edge
      // (the old progress, heel / 85, showed a few per cent at the start). Progress runs from that starting value to 85 %; the first
      // step is a change of the angle, the distance or the field length, which the starting set-up does not have.
      const H0 = refOf('heel7', () => { const q = startOf('tube', 'tube-heel'), hp0 = heel(Object.assign({}, tubeOpts(q), { ripple: 0 }), q.sid, q.field); return { pc: 100 * hp0[hp0.length - 1].tube / hp0[0].tube, angle: q.angle, sid: q.sid, field: q.field }; });
      mprog('xray-heel-tamer', (heelPc - H0.pc) / (85 - H0.pc), 'Anode edge ' + f1(heelPc, 0) + ' % of the cathode edge');
      if (P.angle !== H0.angle || P.sid !== H0.sid || P.field !== H0.field) mstep('xray-heel-tamer', 0);
      if (heelPc >= 70) mstep('xray-heel-tamer', 1);
      if (heelPc >= 85) mstep('xray-heel-tamer', 2);
      if (heelPc >= 70) mdone('xray-heel-tamer', { stars: heelPc >= 85 ? (P.angle <= 12 ? 3 : 2) : 1, value: +heelPc.toFixed(0), unit: '%', note: 'Anode angle ' + P.angle + '°, ' + P.sid + ' cm, field ' + P.field + ' cm' });
      const eff = BL.kv.effectiveEnergy(bm, 'aluminium', hv.hvl1);
      tbl.setRows([{ q: 'First half-value layer, aluminium', v: f1(hv.hvl1, 2), u: 'mm' }, { q: 'Second half-value layer, aluminium', v: f1(hv.hvl2, 2), u: 'mm' }, { q: 'Homogeneity coefficient (HVL1 / HVL2)', v: f1(hv.hc, 2), u: '' },
        { q: 'Effective energy (same first HVL, one photon energy)', v: f1(eff, 1), u: 'keV' }, { q: 'Mean photon energy', v: f1(meanEnergy(bm), 1), u: 'keV' }, { q: 'Share of the electron energy radiated as x-rays', v: f1(100 * radEnergy(P.kvp) * (ANODE[P.anode].Z / 74) / P.kvp, 2), u: '%' },
        { q: 'Air kerma per mAs at 1 m', v: g3(K), u: 'µGy/mAs' }, { q: 'Air kerma per mAs at ' + P.dist + ' cm', v: g3(K * Math.pow(100 / P.dist, 2)), u: 'µGy/mAs' }]);
      said = 'Sketch of the tube: ' + P.kvp + ' kV, anode angle ' + P.angle + ' degrees; intensity at the anode edge ' + f1(100 * hp[hp.length - 1].tube / hp[0].tube, 0) + ' per cent of the cathode edge.';
      const projected = P.track * Math.sin(P.angle * Math.PI / 180);
      const detail = P.part === 'filter' ? 'Filtration: first HVL ' + f1(hv.hvl1, 2) + ' mm Al; output ' + f1(K, 2) + ' µGy/mAs at 1 m. The solid curve of the spectrum is the beam after these filters.' : P.part === 'detector' ? 'Detector plane: SID ' + P.sid + ' cm; field ' + P.field + ' cm. The dashed heel curve includes inverse-square and obliquity effects.' : 'Focal spot: ' + f1(P.track, 1) + ' mm actual track × sin(' + P.angle + '°) = ' + f1(projected, 2) + ' mm projected length. Track length is illustrative geometry; angle also changes the calculated spectrum and heel effect.';
      apparatus.textContent = detail + ' Electron dots show schematic flow, not simulated histories. Fan and receptor colours show separately normalised calculated heel intensity; geometry is schematic.';
      st.redraw(); renderOwn();
    }
    calc();
    return { destroy: () => destroyT(T), calc: calc };
  }
  // ====================================================================================================== tab 2: projection radiography
  function seeded(seed) {
    let a = (seed * 2654435761 + 12345) >>> 0;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return { u: u, g: () => { const x = Math.max(1e-12, u()), y = u(); return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * y); } };
  }
  const IMG_W = 300, IMG_H = 200, DISCS = [[30, 3], [70, 5], [110, 8], [150, 12]];
  // The simulated image of the three patient columns and details: a mean kerma per column, noise of a 1 mm pixel, aluminium discs
  function renderImage(r, seed, rescale) {
    const R = seeded(seed), data = new Float32Array(IMG_W * IMG_H), cols = r.cols, edges = []; let x0 = 0;
    for (const c of cols) { edges.push([x0, x0 + c.w * IMG_W]); x0 += c.w * IMG_W; }
    const lnm = cols.reduce((s, c) => s + c.w * Math.log(Math.max(c.K, 1e-9)), 0), ref = rescale ? Math.exp(lnm) : r.det.target;
    const out = new Uint8ClampedArray(IMG_W * IMG_H * 4);
    for (let y = 0; y < IMG_H; y++) for (let x = 0; x < IMG_W; x++) {
      let ci = 0; for (let i = 0; i < edges.length; i++) if (x >= edges[i][0] && x < edges[i][1]) ci = i;
      const c = cols[ci]; let K = c.K;
      if (c.detail && r.cfg.detail > 0) {
        const cx = (edges[ci][0] + edges[ci][1]) / 2;
        for (const d of DISCS) if ((x - cx) * (x - cx) + (y - d[0]) * (y - d[0]) <= d[1] * d[1] / 4) K = c.K * (1 - c.detail.contrast);
      }
      K = Math.max(1e-6, K * (1 + c.noise1mm * R.g()));
      const g = clamp(0.5 + 0.5 * Math.log10(K / ref) / 0.35, 0, 1), v = Math.round(255 * g), o = 4 * (y * IMG_W + x);
      out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255; data[y * IMG_W + x] = K;
    }
    return { rgba: out, data: data, edges: edges };
  }
  function flatSample(P, det) {
    const R = seeded(5), W = 256, Hh = 256, K = 2.5, bm = beam({ anode: 'W', kvp: P.kvp, ripple: 4, inh: 2.5, add: [] }), nz = pixelNoise(det, P.cw, bm, K, det.pitch), data = new Float32Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) data[y * W + x] = 1000 * (K / 2.5) * (1 + 0.04 * (x / W - 0.5) - 0.02 * Math.pow((y / Hh - 0.5), 2)) * (1 + nz.rel * R.g());
    return { kind: 'image', name: 'sample flat field (synthetic)', width: W, height: Hh, data: data, spacing: [det.pitch, det.pitch], meta: { format: 'synthetic', bits: 16 }, fromSample: true };
  }
  function radioTab(wb) {
    const T = newT(), P = S.radio, run = sched(T, () => calc()), on = k => v => { P[k] = v; run(); };
    const aecMas = sl({ id: 'xray-radio-mas', label: 'Tube current-time product (manual)', min: 0.05, max: 100, log: true, value: P.mas, unit: 'mAs', onChange: on('mas') });
    const dens = ui.stepper({ id: 'xray-radio-density', label: 'Density setting (steps)', min: -3, max: 3, step: 1, value: P.density, onChange: on('density'), help: 'Each step changes the exposure that the chambers stop at by 25 % (a typical value for this program). Plus is darker or more dose, minus is lighter or less.' });
    const back = sl({ id: 'xray-radio-backup', label: 'Back-up exposure limit', min: 1, max: 200, log: true, value: P.backup, unit: 'mAs', onChange: on('backup'), help: 'The exposure control ends the exposure at this mAs even if the chambers have not reached their target: a safeguard against a wrong chamber or a patient who is too dense.' });
    const aecT = ui.toggle({ id: 'xray-radio-aec', label: 'Automatic exposure control', value: P.aec, onChange: v => { P.aec = v; aecMas.setDisabled(v); run(); } });
    aecMas.setDisabled(P.aec);
    const habS = ui.seg({ id: 'xray-radio-habitus', label: 'Body habitus', items: [['thin', 'Thin'], ['average', 'Average'], ['large', 'Large']], value: P.habitus, onChange: on('habitus') });
    wb.rail.appendChild(ui.group('Patient', [
      ui.select({ id: 'xray-radio-patient', label: 'Examination', items: Object.keys(PATIENTS).map(k => [k, PATIENTS[k].name]), value: P.patient, onChange: v => { P.patient = v; const q = PATIENTS[v]; P.fieldX = q.fieldX; P.fieldY = q.fieldY; P.sid = q.sid; P.f0 = q.sid; P.grid = q.grid; P.chambers = v === 'chest' ? [0, 2] : [1]; ctl.rebuild(); } }),
      habS,
    ]));
    wb.rail.appendChild(ui.group('Technique', [
      sl({ id: 'xray-radio-kvp', label: 'Tube potential', min: 50, max: 150, step: 1, value: P.kvp, unit: 'kV', onChange: on('kvp') }), aecT, aecMas,
      ui.seg({ id: 'xray-radio-chambers', label: 'Exposure control chambers', items: [[0, 'Image left'], [1, 'Centre'], [2, 'Image right']], multi: true, min: 1, value: P.chambers, onChange: v => { P.chambers = v; run(); }, help: 'The chambers sit between the patient and the receptor. Exposure ends when the chosen chambers have read the target. The columns here are the patient’s right lung, the middle and the left lung for a chest, as seen on the image.' }),
      dens, back,
      ui.select({ id: 'xray-radio-cu', label: 'Added copper filter', items: [[0, 'None'], [0.1, '0.1 mm'], [0.2, '0.2 mm'], [0.3, '0.3 mm']], value: P.cu || 0, numeric: true, onChange: v => { P.cu = v; P.add = v > 0 ? [['copper', v]] : []; run(); } }),
    ]));
    const pgR = predictGroup({ id: 'xray-pr-kvmas', title: 'Predict first', prompt: 'With the exposure control on, raise the tube potential by 20 kV (to at most 150 kV). By what factor does the mAs it chooses change?', unit: '×', tolerance: 0.25,
      actual: () => { const c = Object.assign({}, P, { add: P.add || [], aec: true }); return chain(Object.assign({}, c, { kvp: Math.min(150, P.kvp + 20) })).mas / chain(c).mas; },
      explain: a => 'The model: ' + fmt.fix(a, 2) + ' ×. A harder beam is attenuated less, so the detector signal per mAs rises faster than the kV alone suggests (output rises roughly as kV squared and the transmission rises too), and the exposure control stops the exposure sooner.' });
    if (pgR) wb.rail.appendChild(pgR);
    wb.rail.appendChild(ui.group('Geometry', [
      sl({ id: 'xray-radio-sid', label: 'Source to image distance', min: 80, max: 200, step: 5, value: P.sid, unit: 'cm', onChange: on('sid') }),
      sl({ id: 'xray-radio-gap', label: 'Air gap, patient to receptor', min: 0, max: 30, step: 1, value: P.gap, unit: 'cm', onChange: on('gap'), help: 'Scattered photons leave the patient in all directions, so a gap lets many miss the receptor. Primary photons are not lost, but geometric unsharpness and magnification grow with the gap.' }),
      sl({ id: 'xray-radio-fx', label: 'Field width', min: 5, max: 43, step: 1, value: P.fieldX, unit: 'cm', onChange: on('fieldX') }),
      sl({ id: 'xray-radio-fy', label: 'Field length', min: 5, max: 43, step: 1, value: P.fieldY, unit: 'cm', onChange: on('fieldY') }),
    ]));
    wb.rail.appendChild(ui.group('Anti-scatter grid', [
      ui.toggle({ id: 'xray-radio-grid', label: 'Grid in place', value: P.grid, onChange: on('grid') }),
      ui.select({ id: 'xray-radio-ratio', label: 'Grid ratio', items: [5, 6, 8, 10, 12, 14, 16].map(v => [v, v + ':1']), value: P.ratio, numeric: true, onChange: on('ratio') }),
      sl({ id: 'xray-radio-freq', label: 'Grid frequency', min: 20, max: 80, step: 1, value: P.freq, unit: 'lines/cm', onChange: on('freq') }),
      sl({ id: 'xray-radio-f0', label: 'Grid focal distance', min: 90, max: 200, step: 5, value: P.f0, unit: 'cm', onChange: on('f0'), help: 'A focused grid has strips tilted to point at a line at this distance. Use it at a different source to image distance and the outer parts of the receptor are cut off.' }),
      sl({ id: 'xray-radio-off', label: 'Grid decentring', min: -6, max: 6, step: 0.5, value: P.offset, unit: 'cm', onChange: on('offset') }),
      sl({ id: 'xray-radio-tilt', label: 'Grid tilt', min: -3, max: 3, step: 0.1, value: P.tilt, unit: '°', onChange: on('tilt') }),
      ui.select({ id: 'xray-radio-inter', label: 'Interspace material', items: [['aluminium', 'Aluminium'], ['fibre', 'Carbon fibre (modelled as graphite)']], value: P.inter, onChange: on('inter') }),
    ], { collapsible: true, open: false }));
    const cwS = sl({ id: 'xray-radio-cw', label: 'Phosphor or photoconductor coating', min: 20, max: 400, step: 5, value: P.cw, unit: 'mg/cm²', onChange: on('cw') });
    wb.rail.appendChild(ui.group('Detector and image', [
      ui.select({ id: 'xray-radio-det', label: 'Detector', items: Object.keys(DETECTORS).map(k => [k, DETECTORS[k].name]), value: P.det, onChange: v => { P.det = v; P.cw = DETECTORS[v].cw; cwS.set(P.cw); run(); } }), cwS,
      sl({ id: 'xray-radio-detail', label: 'Aluminium detail thickness', min: 0, max: 4, step: 0.1, value: P.detail, unit: 'mm', onChange: on('detail'), help: 'Four aluminium discs, 3, 5, 8 and 12 mm across, in each column. Their contrast and the noise decide which you can see.' }),
      ui.seg({ id: 'xray-radio-roi', label: 'Region read for the tiles', items: [[0, 'Image left'], [1, 'Centre'], [2, 'Image right']], value: P.roi, onChange: on('roi') }),
      ui.toggle({ id: 'xray-radio-rescale', label: 'Rescale the grey scale (as digital processing does)', value: P.rescale, onChange: on('rescale'), help: 'On: the display is set from the image itself, so a wrong exposure shows as noise or as a flat, noisy image and not as dark or light. Off: grey level follows detector kerma against the target.' }),
    ]));
    const ctl = { rebuild: () => { BL.go('xray'); } };
    ctl.rebuild = () => { // the examination changed: rebuild this tab with the new defaults
      switchTab('radio', true);
    };
    const reseed = ui.button({ id: 'xray-radio-reseed', label: 'New noise', icon: (ui.ICONS || []).indexOf('repeat') >= 0 ? 'repeat' : 'image', kind: 'quiet', size: 'small', onClick: () => { S.seed++; calc(); } });
    wb.toolbar.appendChild(reseed);
    const large = () => P.habitus === 'large', tryRWord = () => (large() ? 'Back to average' : 'Try a large patient');      // its words follow the habitus that is set
    const tryR = ui.button({ id: 'xray-radio-try', label: tryRWord(), icon: TRY_ICON, kind: 'primary', onClick: () => habS.set(large() ? 'average' : 'large', true) });
    wb.toolbar.insertBefore(tryR, reseed); BL.calmL2.more(wb, 'xray-radio', [reseed]);
    BL.calmL2.hint(wb, 'xray-try', 'press the button and watch the exposure control raise the mAs for a larger patient while the exposure index stays on target. Chambers outlined in green are the ones it reads.');

    const canvas = h('canvas', { id: 'xray-radio-canvas' });
    wb.stage.appendChild(canvas);
    const off = document.createElement('canvas'); off.width = IMG_W; off.height = IMG_H;
    let last = null, imgd = null, said = '';
    const st = ui.stage(canvas, { label: 'Simulated radiograph', describe: () => said, world: { x0: 0, x1: 30, y0: 0, y1: 20 }, height: w => w * 0.667 + ui.px(24) + ui.px(32), pad: { l: 12, r: 12, get t() { return ui.px(24); }, get b() { return ui.px(32); } }, minH: 240, maxH: 760, zoom: false, draw(c, s) {
      if (!imgd) return;
      const a = s.toScreen(0, 0), b = s.toScreen(30, 20);
      c.imageSmoothingEnabled = false; c.drawImage(off, a[0], a[1], b[0] - a[0], b[1] - a[1]);
      last.cols.forEach((col, i) => {
        const e = imgd.edges[i], x1 = s.toScreen(e[0] / 10, 0), x2 = s.toScreen(e[1] / 10, 20), sel = (P.chambers || []).indexOf(i) >= 0 && P.aec;
        c.strokeStyle = sel ? BL.css('--screen-accent') : 'rgba(255,255,255,0.18)'; c.lineWidth = sel ? 2 : 1; c.setLineDash(sel ? [] : [4, 4]);
        const cx = (x1[0] + x2[0]) / 2, w = (x2[0] - x1[0]) * 0.5; c.strokeRect(cx - w / 2, s.toScreen(0, 12)[1], w, s.len(4)); c.setLineDash([]);
        s.text(col.name, (x1[0] + x2[0]) / 2, x1[1] - ui.px(7), { size: 12, align: 'center', color: BL.css('--screen-dim'), halo: false });      // over its column, not on the picture
        if (sel) s.text(s.textWidth('AEC chamber', { size: 12 }) < x2[0] - x1[0] - 8 ? 'AEC chamber' : 'AEC', cx, s.toScreen(0, 12)[1] - 5, { size: 12, align: 'center', color: BL.css('--screen-accent') });
      });
      s.scaleBar({ x: a[0], y: b[1] + ui.px(25) });
    } });
    T.stages.push(st);
    const tl = { mas: tileOf('xray-radio-t-mas', 'Exposure', 'mAs'), esak: tileOf('xray-radio-t-esak', 'Entrance surface air kerma', 'mGy', 'Air kerma at the entrance surface from the primary beam, with no backscatter. Multiply by a backscatter factor of about 1.3 to 1.4 (typical) for the dose to the skin.'),
      spr: tileOf('xray-radio-t-spr', 'Scatter to primary', ''), bucky: tileOf('xray-radio-t-bucky', 'Bucky factor', ''), ei: tileOf('xray-radio-t-ei', 'Exposure index', '', 'The program’s own formula: EI = 100 × detector air kerma in µGy. Standards define an index from a calibrated detector value, and vendors differ.'),
      di: tileOf('xray-radio-t-di', 'Deviation index', 'dB', 'DI = 10 log10 (EI / target EI). 0 is on target, +1 is 26 % too much exposure, −1 is 21 % too little.'), noise: tileOf('xray-radio-t-noise', 'Noise, 1 mm pixel', '%'), cif: tileOf('xray-radio-t-cif', 'Contrast improvement, grid', '') };
    wb.strip.set([tl.ei, tl.mas, tl.noise, tl.spr, tl.bucky, tl.di, tl.esak, tl.cif], { lead: tl.ei });
    const tbl = ui.table({ id: 'xray-radio-table', caption: 'The three regions of the patient', columns: [{ key: 'name', label: 'Region' }, { key: 'thick', label: 'Thickness (cm)', num: true }, { key: 'tw', label: 'Mass thickness (g/cm²)', num: true }, { key: 'spr', label: 'Scatter / primary', num: true }, { key: 'b', label: 'Bucky factor', num: true }, { key: 'K', label: 'Detector kerma (µGy)', num: true }, { key: 'ei', label: 'EI', num: true }, { key: 'di', label: 'DI (dB)', num: true }, { key: 'noise', label: 'Noise, 1 mm (%)', num: true }, { key: 'c', label: 'Detail contrast (%)', num: true }, { key: 'c0', label: 'Without grid (%)', num: true }], rows: [] });
    wb.panels.appendChild(ui.panel('The regions of the patient', tbl, { id: 'xray-radio-regions', span: 'all' }));
    const [dBox, dChart] = mkChartBox(T, { aspect: 0.55, maxH: 300, minH: 200 }), [gBox, gChart] = mkChartBox(T, { aspect: 0.55, maxH: 300, minH: 200 }), [sBox, sChart] = mkChartBox(T, { aspect: 0.55, maxH: 300, minH: 200 });
    wb.panels.appendChild(ui.panel('Absorption efficiency of the detector', dBox, { id: 'xray-radio-eff', help: 'The share of photons at each energy that interact in the layer. The jumps are the K edges of the elements (iodine and caesium near 33 and 36 keV, barium near 37 keV).' }));
    wb.panels.appendChild(ui.panel('Primary radiation across the grid', gBox, { id: 'xray-radio-gridp', help: 'Relative transmission of primary photons for strips that no longer point at the source: cut-off grows with distance from the centre, with the grid ratio and with the mismatch of source distance, decentring or tilt.' }));
    wb.panels.appendChild(ui.panel('Scatter to primary against field size', sBox, { id: 'xray-radio-sprp' }));
    // flat-field own data
    const ownOut = ownBox('flat', 'Load a flat-field image from your detector (DICOM, uncompressed TIFF or PNG) taken with a known air kerma at the detector. The program gives the mean, noise and uniformity from nine regions, the exposure index by its own formula, and the noise this model expects for the same kerma. It assumes pixel values are proportional to air kerma; check the linearity of your detector first and use the raw (for processing) image.',
      { accept: ['image'], title: 'Flat-field image', help: 'Use a for-processing flat field with no grid and no patient. Patient identifiers are not read.', sample: () => flatSample(P, DETECTORS[P.det]), onData: res => { S.own.flat = res; renderFlat(); } }, () => { S.own.flat = null; BL.importer.forget('flat'); });
    const kIn = ui.number({ id: 'xray-flat-k', label: 'Air kerma at the detector for this image', min: 0.01, max: 1000, step: 0.1, value: S.flatK || 2.5, unit: 'µGy', onChange: v => { S.flatK = v; renderFlat(); } });
    ownOut.insertBefore(kIn, ownOut.out);
    wb.panels.appendChild(ui.panel('Your flat-field image', ownOut, { id: 'xray-radio-own', span: 'all' }));
    function renderFlat() {
      BL.clear(ownOut.out); const res = S.own.flat; if (!res || !res.data) return;
      const a = analyseFlat({ data: res.data, width: res.width, height: res.height }), K = S.flatK || 2.5, det = DETECTORS[P.det], bm = beam({ anode: 'W', kvp: P.kvp, ripple: 4, inh: 2.5, add: P.add || [] });
      const pitch = res.spacing ? res.spacing[0] : det.pitch, md = pixelNoise(det, P.cw, bm, K, pitch), meas = a.centre.sd / a.centre.mean, ei = eiOf(K), eiT = eiOf(det.target);
      ownOut.out.appendChild(ui.table({ id: 'xray-flat-table', caption: 'Your flat field and this model', columns: [{ key: 'q', label: 'Quantity' }, { key: 'you', label: 'Your image', num: true }, { key: 'mod', label: 'This model, same kerma', num: true }], rows: [
        { q: 'Mean pixel value, central region', you: g3(a.centre.mean), mod: '–' }, { q: 'Relative noise, central region (%)', you: f1(100 * meas, 2), mod: f1(100 * md.rel, 2) },
        { q: 'Pixel value per µGy', you: g3(a.centre.mean / K), mod: '–' }, { q: 'Uniformity, nine regions: (max - min) / (max + min) (%)', you: f1(100 * a.uniformity, 1), mod: '–' },
        { q: 'Largest departure of a region from the centre (%)', you: f1(100 * a.maxDev, 1), mod: '–' }, { q: 'Exposure index, the program’s formula', you: f1(ei, 0), mod: f1(eiT, 0) + ' (target)' }, { q: 'Deviation index (dB)', you: f1(diOf(ei, eiT), 1), mod: '0' }] }));
      ownOut.out.appendChild(ui.callout(meas > 1.5 * md.rel ? 'warn' : 'note', 'Your noise is ' + fmt.fix(meas / md.rel, 2) + ' times the quantum and electronic noise of the detector chosen on this page at the same kerma, for a pixel of ' + fmt.fix(pitch, 3) + ' mm. A ratio above about 1.5 points to structured noise, processing, a wrong kerma, or a different detector; a ratio below 1 means the image has been smoothed.', { title: 'Noise against the model' }));
      ownOut.out.appendChild(prose('Assumptions: values are linear in air kerma; noise is the standard deviation over the mean of one ' + a.side + ' px square; non-uniformity of the beam (heel effect) counts as non-uniformity here. Detector settings come from the controls on this page.', 'small'));
    }
    function calc() {
      const r = chain(Object.assign({}, P, { add: P.add || [] })); last = r;
      const rr = renderImage(r, S.seed, P.rescale); imgd = rr;
      const oc = off.getContext('2d'), im = oc.createImageData(IMG_W, IMG_H); im.data.set(rr.rgba); oc.putImageData(im, 0, 0);
      const c = r.cols[clamp(P.roi, 0, 2)], det = r.det;
      tryR.setLabel(tryRWord()); short(tryR, large() ? 'Average' : 'Large');
      tl.mas.update({ value: r.mas, state: r.backup ? 'warn' : '', stateLabel: 'Limit', sub: P.aec ? (r.backup ? 'back-up limit reached' : 'automatic control') : 'manual' });
      tl.esak.update({ value: r.esak, sub: 'primary beam, no backscatter' }); tl.spr.update({ value: c.spr, sub: P.grid ? 'here, behind the grid' : 'here, no grid' }); tl.bucky.update({ value: P.grid ? c.bucky : 1, sub: P.grid ? 'here, with the grid' : 'no grid' });
      const diS = [Math.abs(c.di) <= 1 ? 'good' : Math.abs(c.di) <= 3 ? 'warn' : 'bad', Math.abs(c.di) <= 1 ? 'On target' : c.di > 0 ? 'Over' : 'Under'];
      tl.ei.update({ value: c.ei, state: diS[0], stateLabel: diS[1], sub: 'in this region, target ' + f1(r.eiT, 0) }); tl.di.update({ value: c.di, state: diS[0], stateLabel: diS[1], sub: '0 is on target' });
      tl.noise.update({ value: 100 * c.noise1mm, sub: 'in this region' }); tl.cif.update({ value: P.grid && c.detail ? c.detail.contrast / c.detail.contrastNoGrid : 1, sub: 'contrast with the grid over contrast without' });
      tbl.setRows(r.cols.map(q => ({ name: q.name, thick: f1(q.thick, 1), tw: f1(q.tw, 1), spr: f1(q.spr, 2), b: P.grid ? f1(q.bucky, 2) : '1.00', K: g3(q.K), ei: f1(q.ei, 0), di: f1(q.di, 1), noise: f1(100 * q.noise1mm, 1), c: q.detail ? f1(100 * q.detail.contrast, 1) : '–', c0: q.detail ? f1(100 * q.detail.contrastNoGrid, 1) : '–' })));
      const Es = []; for (let E = 15; E <= 150; E += 1.5) Es.push(E);
      dChart.set({ x: { label: 'Photon energy', unit: 'keV', min: 15, max: 150 }, y: { label: 'Absorption efficiency', unit: '%', min: 0, max: 100 }, marks: [{ x: r.meanE, label: 'mean energy' }],
        series: Object.keys(DETECTORS).map((k, i) => ({ name: DETECTORS[k].name.split(' (')[0] + (k === P.det ? '' : ' (typical coating)'), color: '--s' + (i + 1), width: k === P.det ? 2.5 : 1.5, dash: k === P.det ? null : [5, 3], pts: Es.map(E => [E, 100 * absorb(DETECTORS[k], k === P.det ? P.cw : DETECTORS[k].cw, E)]) })), label: 'Absorption efficiency of three detector types against photon energy.' });
      const xs = []; for (let x = -18; x <= 18.01; x += 1) xs.push(x);
      const E0 = c.E, g0 = P.grid ? gridT({ ratio: P.ratio, freq: P.freq, strip: 0.02, inter: P.inter, f0: P.f0 }, E0, 0).Tp : 1;
      gChart.set({ x: { label: 'Position across the grid', unit: 'cm', min: -18, max: 18 }, y: { label: 'Primary transmission, relative to a perfect grid at the centre', unit: '%', min: 0, max: 110 },
        series: [{ name: P.grid ? 'This grid at this distance' : 'No grid', color: '--s1', pts: xs.map(x => [x, P.grid ? 100 * gridT({ ratio: P.ratio, freq: P.freq, strip: 0.02, inter: P.inter, f0: P.f0 }, E0, mismatch(x, P.sid, P.f0, P.offset, P.tilt * Math.PI / 180)).Tp / g0 : 100]) }, { name: 'Correct distance, centred', color: '--s2', dash: [5, 3], pts: xs.map(x => [x, 100]) }], label: 'Grid cut-off across the receptor.' });
      const fs = []; for (let f = 5; f <= 40.01; f += 1.5) fs.push(f);
      sChart.set({ x: { label: 'Side of a square field', unit: 'cm', min: 5, max: 40 }, y: { label: 'Scatter to primary ratio', min: 0 }, marks: [{ x: Math.sqrt(P.fieldX * P.fieldY), label: 'this field' }],
        series: [10, 20, 30].map((tw, i) => ({ name: tw + ' g/cm² of tissue', color: '--s' + (i + 1), pts: fs.map(f => [f, sprModel(tw, f * f, P.gap)]) })), label: 'Scatter to primary ratio against field size for three patient thicknesses.' });
      // missions
      // xray-ei-hit: with the exposure control switched off the page exposes the preset's own mAs. Progress runs from the deviation index
      // that mAs gives (the start error) to within 1 dB, so switching the control off earns none of it; steps: the control off, then a mAs
      // that is not the one the page started with, then the index within 1 dB.
      const EI0 = refOf('eiStart' + clamp(P.roi, 0, 2), () => { const q = Object.assign(startOf('radio', 'chest-aec'), { mas: EI_START_MAS }), s = chain(Object.assign({}, q, { aec: false, add: q.add || [] })); return { mas: q.mas, a: Math.abs(s.cols[clamp(q.roi, 0, 2)].di) }; });
      if (!P.aec) {
        const a = Math.abs(c.di); mprog('xray-ei-hit', EI0.a > 1 ? (EI0.a - a) / (EI0.a - 1) : 0, 'Deviation index ' + f1(c.di, 1) + ' dB');
        mstep('xray-ei-hit', 0); if (P.mas !== EI0.mas) mstep('xray-ei-hit', 1); if (a <= 1) mstep('xray-ei-hit', 2);
        if (a <= 1) mdone('xray-ei-hit', { stars: a <= 0.2 ? 3 : a <= 0.5 ? 2 : 1, value: +c.di.toFixed(2), unit: 'dB', note: 'Exposure ' + g3(r.mas) + ' mAs' }); }
      if (P.patient === 'abdomen' && P.habitus === 'average' && P.aec && P.detail > 0 && r.cols[1].detail) {
        const b0 = refOf('abdomen', () => { const b = chain(Object.assign({}, RCFG, presetSetOf('abdomen-grid'))); return { esak: b.esak, cnr: b.cols[1].detail.cnr }; }), c1 = r.cols[1], cut = 1 - r.esak / b0.esak, cnrR = c1.detail.cnr / b0.cnr;
        // progress is the dose cut over the 20 % asked for, with the contrast held (0 at the start, where the cut is 0); the first step is a
        // change of the beam or the detector, the second a cut of 20 % or more, the third the contrast and the index held as well
        const D0 = refOf('abdomenStart', () => startOf('radio', 'abdomen-grid'));
        mprog('xray-dose-cutter', cnrR >= 0.9 ? cut / 0.2 : 0, 'Dose ' + f1(-100 * cut, 0) + ' %, contrast-to-noise ' + f1(100 * cnrR, 0) + ' % of the start');
        if (differs(P, D0, ['kvp', 'cu', 'add', 'inh', 'det', 'cw', 'grid', 'ratio', 'freq', 'sid', 'gap'])) mstep('xray-dose-cutter', 0);
        if (cut >= 0.2) mstep('xray-dose-cutter', 1);
        if (!r.backup && Math.abs(c1.di) <= 1 && cnrR >= 0.9 && cut >= 0.2) mstep('xray-dose-cutter', 2);
        if (!r.backup && Math.abs(c1.di) <= 1 && cnrR >= 0.9 && cut >= 0.2) mdone('xray-dose-cutter', { stars: cut >= 0.55 ? 3 : cut >= 0.4 ? 2 : 1, value: +(100 * cut).toFixed(0), unit: '% less dose', note: 'Contrast-to-noise ' + f1(100 * cnrR, 0) + ' % of the start' });
      }
      said = 'Simulated radiograph, ' + r.cols.map(q => q.name + ' exposure index ' + f1(q.ei, 0)).join('; ') + '.' + (P.aec ? ' The exposure control reads ' + P.chambers.map(i => r.cols[i].name).join(' and ') + '.' : '');
      st.redraw(); renderFlat();
    }
    calc();
    return { destroy: () => destroyT(T), calc: calc };
  }
  // ====================================================================================================== tab 3: fluoroscopy and interventional dose
  function fluoEvents(P) {
    const ev = [], n = Math.max(1, Math.round(P.n));
    for (let k = 0; k < n; k++) ev.push({ angle: P.base + (k - (n - 1) / 2) * P.step, z: (k - (n - 1) / 2) * P.zstep, fluoro: P.minutes * 60 / n, cine: P.cine / n });
    return ev;
  }
  function fluoroTab(wb) {
    const T = newT(), P = S.fluoro, run = sched(T, () => calc()), on = k => v => { P[k] = v; run(); };
    const nS = ui.stepper({ id: 'xray-fl-n', label: 'Number of projections', min: 1, max: 8, step: 1, value: P.n, onChange: on('n') });
    const stepS = sl({ id: 'xray-fl-step', label: 'Angle between projections', min: 0, max: 40, step: 5, value: P.step, unit: '°', onChange: on('step') });
    const zS = sl({ id: 'xray-fl-zstep', label: 'Table move between projections', min: 0, max: 6, step: 0.5, value: P.zstep, unit: 'cm', onChange: on('zstep') });
    wb.rail.appendChild(ui.group('Procedure', [
      sl({ id: 'xray-fl-min', label: 'Fluoroscopy time', min: 0.5, max: 60, step: 0.5, value: P.minutes, unit: 'min', onChange: on('minutes') }),
      sl({ id: 'xray-fl-cine', label: 'Cine or acquisition frames', min: 0, max: 3000, step: 50, value: P.cine, unit: 'frames', onChange: on('cine') }),
      nS,
      sl({ id: 'xray-fl-base', label: 'Central beam entry direction', min: -90, max: 90, step: 5, value: P.base, unit: '°', onChange: on('base'), help: 'Degrees around the torso from the patient’s back (0). Positive is towards the patient’s left.' }),
      stepS, zS,
    ]));
    wb.rail.appendChild(ui.group('System', [
      ui.seg({ id: 'xray-fl-mode', label: 'Dose rate mode', items: [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], value: P.mode, onChange: on('mode'), help: 'The air kerma rate the automatic control tries to keep at the image receptor: 0.4, 0.8 or 1.6 µGy per second (teaching settings of this program).' }),
      ui.seg({ id: 'xray-fl-rate', label: 'Pulse rate', items: [[3.75, '3.75'], [7.5, '7.5'], [15, '15'], [30, '30']], value: P.rate, onChange: v => { P.rate = +v; run(); }, help: 'Pulses per second. This lab keeps the receptor kerma per second, so a lower rate gives more dose in each pulse and the same dose rate. A system that keeps the kerma per pulse halves the dose rate when the rate is halved, with the same noise in each pulse.' }),
      sl({ id: 'xray-fl-width', label: 'Pulse width', min: 3, max: 20, step: 1, value: P.width, unit: 'ms', onChange: on('width') }),
      ui.seg({ id: 'xray-fl-recv', label: 'Image receptor', items: [['ii', 'Image intensifier'], ['fpd', 'Flat panel']], value: P.recv, onChange: on('recv'), help: 'An image intensifier loses light when magnified, so the entrance dose rate rises as the inverse square of the field of view. Many flat panels hold the receptor dose about constant (this program’s simplification).' }),
      ui.seg({ id: 'xray-fl-fov', label: 'Field of view (magnification)', items: [[40, '40 cm'], [32, '32'], [25, '25'], [17, '17']], value: P.fov, onChange: v => { P.fov = +v; run(); } }),
      ui.select({ id: 'xray-fl-cu', label: 'Spectral filter, copper', items: [[0, 'None'], [0.1, '0.1 mm'], [0.2, '0.2 mm'], [0.4, '0.4 mm'], [0.9, '0.9 mm']], value: P.filt, numeric: true, onChange: on('filt') }),
      ui.toggle({ id: 'xray-fl-grid', label: 'Anti-scatter grid in', value: P.grid, onChange: on('grid') }),
      sl({ id: 'xray-fl-collim', label: 'Collimation, linear fraction of the field', min: 0.4, max: 1, step: 0.05, value: P.collim, onChange: on('collim') }),
    ]));
    const pgF = predictGroup({ id: 'xray-pr-thick', title: 'Predict first', prompt: 'Make the patient 10 cm thicker. The automatic dose rate control keeps the same signal at the receptor. By what factor does the air kerma rate at the reference point change?', unit: '×', tolerance: 0.3,
      actual: () => fluoroRate(P, P.thick + 10, false).irpRate / fluoroRate(P, P.thick, false).irpRate,
      explain: a => 'The model: ' + fmt.fix(a, 1) + ' ×. Ten more centimetres of tissue remove most of the beam again (roughly a factor of three to four), and the control has to put that back with more kV and mA, so the skin of a large patient takes a much higher rate.' });
    if (pgF) wb.rail.appendChild(pgF);
    wb.rail.appendChild(ui.group('Patient and geometry', [
      sl({ id: 'xray-fl-thick', label: 'Patient thickness along the central beam (AP)', min: 12, max: 38, step: 1, value: P.thick, unit: 'cm', onChange: on('thick') }),
      sl({ id: 'xray-fl-ssd', label: 'Source to skin distance (table height)', min: 40, max: 80, step: 1, value: P.ssd, unit: 'cm', onChange: on('ssd'), help: 'The tube is under the table, so a higher table takes the skin farther from it. For the same receptor dose the skin dose rate falls with the square of this distance.' }),
      sl({ id: 'xray-fl-sid', label: 'Source to image distance', min: 90, max: 120, step: 1, value: P.sid, unit: 'cm', onChange: on('sid') }),
    ], { collapsible: true, open: false }));
    wb.rail.appendChild(ui.group('Staff', [
      sl({ id: 'xray-fl-staffd', label: 'Distance from the isocentre', min: 50, max: 250, step: 5, value: P.staffD, unit: 'cm', onChange: on('staffD') }),
      ui.select({ id: 'xray-fl-pb', label: 'Lead apron', items: [[0, 'None'], [0.25, '0.25 mm Pb'], [0.35, '0.35 mm Pb'], [0.5, '0.5 mm Pb']], value: P.pb, numeric: true, onChange: on('pb') }),
    ]));
    // the button sets the three controls of the dock; its words follow what they hold
    const spread = () => P.n >= 5 && P.step >= 20, tryFWord = () => (spread() ? 'Back to one view' : 'Spread over five views');
    const tryF = ui.button({ id: 'xray-fl-try', label: tryFWord(), icon: TRY_ICON, kind: 'primary', onClick: () => { const to = spread() ? [1, 0, 0] : [5, 20, 3]; [nS, stepS, zS].forEach((e, i) => e.set(to[i], true)); } });
    wb.toolbar.appendChild(tryF);
    BL.calmL2.hint(wb, 'xray-try', 'press the button to share the same procedure between five beam directions and watch the peak on the skin map fall. The ringed patch is the peak.');
    // the skin dose map
    const canvas = h('canvas', { id: 'xray-fl-canvas' });
    wb.stage.appendChild(canvas);
    let M = null, vmax = 3, said = '';
    const st = ui.stage(canvas, { label: 'Skin dose map', describe: () => said, world: { x0: 0, x1: 360, y0: 0, y1: 60 }, stretch: true, pad: { get l() { return ui.px(34); }, get r() { return ui.px(64); }, get t() { return ui.px(26); }, get b() { return ui.px(56); } }, height: w => w * 0.53, minH: 240, maxH: 760, zoom: false, draw(c, s) {
      if (!M) return;
      const g = { nx: M.nx, ny: M.nz, x0: 2.5, y0: 0.75, dx: 5, dy: M.zlen / M.nz, v: M.v }, map = ui.colormap('dose');
      c.fillStyle = BL.css('--screen-2'); const a = s.toScreen(0, 0), b = s.toScreen(360, M.zlen); c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      s.image(g, map, { min: 0, max: vmax, alpha: t => Math.min(1, 0.15 + t * 1.5) });
      s.isolines(g, [2, 5].filter(L => L < vmax), { color: L => BL.css(L >= 5 ? '--screen-bad' : '--screen-datum'), width: 1.5, dash: L => (L >= 5 ? [] : [5, 3]) });
      const box = { x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] }, small = s.w < ui.px(420);
      s.axis({ edge: 'bottom', from: 0, to: 360, step: s.w < ui.px(560) ? 90 : 45, box: box, label: small ? 'Beam entry direction' : 'Beam entry direction around the torso', unit: '°' });
      s.axis({ edge: 'left', from: 0, to: M.zlen, step: 10, world: v => s.toScreen(0, v) });
      const word = { size: 12, color: BL.css('--screen-dim') }, wy = a[1] + 3 + ui.px(12), at = (t, d) => s.text(t, s.toScreen(d, 0)[0], wy, Object.assign({ align: 'center' }, word));
      s.colorBar(map, { x: b[0] + ui.px(14), y: a[1], h: b[1] - a[1], min: 0, max: vmax });
      s.text('Along the patient (cm)', 8, a[1] - 9, word); s.text('Skin dose (Gy)', s.w - 8, a[1] - 9, Object.assign({ align: 'right' }, word));      // the names of the vertical scales, in the band over the map
      s.text('Back', a[0] + 5, wy, word); at('Front', 180); if (!small) { at('Left side', 90); at('Right side', 270); }
      const pk = s.toScreen(M.peakAt[0] + 2.5, (M.peakAt[1] + 0.5) * M.zlen / M.nz), pt = 'Peak ' + f1(M.peak, 2) + ' Gy', left = pk[0] + 12 + s.textWidth(pt, { size: 12, mono: true }) > b[0];
      c.save(); c.strokeStyle = BL.css('--screen-datum'); c.lineWidth = 1.5; c.beginPath(); c.arc(pk[0], pk[1], 7, 0, 6.2832); c.stroke(); c.restore();
      s.text(pt, pk[0] + (left ? -12 : 12), pk[1] - 8, { size: 12, mono: true, align: left ? 'right' : 'left' });
    } });
    T.stages.push(st);
    const tl = { rate: tileOf('xray-fl-t-rate', 'Air kerma rate at the reference point', 'mGy/min', 'The interventional reference point is 15 cm from the isocentre towards the tube. Many systems show this as the dose rate.'), kv: tileOf('xray-fl-t-kv', 'kV and mA', ''), kar: tileOf('xray-fl-t-kar', 'Reference kerma', 'Gy'),
      kap: tileOf('xray-fl-t-kap', 'Kerma-area product', 'Gy cm²'), psd: tileOf('xray-fl-t-psd', 'Peak skin dose estimate', 'Gy'), ratio: tileOf('xray-fl-t-ratio', 'Skin dose ratio', ''),
      staff: tileOf('xray-fl-t-staff', 'Scattered air kerma rate at the staff position', 'µGy/h', 'Air kerma rate from scattered radiation at the distance chosen, behind the apron if one is chosen. It is a rate during fluoroscopy, not an effective dose.') };
    wb.strip.set([tl.psd, tl.kap, tl.kar, tl.ratio, tl.kv, tl.rate, tl.staff], { lead: tl.psd });
    const evTbl = ui.table({ id: 'xray-fl-events', caption: 'Each projection of the procedure', columns: [{ key: 'a', label: 'Direction (°)', num: true }, { key: 'z', label: 'Position (cm)', num: true }, { key: 'ssd', label: 'Source to skin (cm)', num: true }, { key: 'kv', label: 'kV', num: true }, { key: 'kar', label: 'Reference point (mGy)', num: true }, { key: 'skin', label: 'Skin, this view (Gy)', num: true }, { key: 'kap', label: 'KAP (Gy cm²)', num: true }], rows: [] });
    wb.panels.appendChild(ui.panel('Each projection', evTbl, { id: 'xray-fl-evp', span: 'all', help: 'The kerma-area product (KAP) is the air kerma times the area of the beam, the same at every distance from the tube. It tells the total radiation put into the patient, not where. The reference kerma is the air kerma at the reference point, summed over the procedure. The skin dose ratio is the peak skin dose over the reference kerma: a lone view gives about 1.' }));
    const [rBox, rChart] = mkChartBox(T, { aspect: 0.55, maxH: 300, minH: 200 }), [pBox, pChart] = mkChartBox(T, { aspect: 0.55, maxH: 300, minH: 200 });
    wb.panels.appendChild(ui.panel('Air kerma rate against patient thickness', rBox, { id: 'xray-fl-ratep', help: 'The automatic control raises kV and mA as the patient gets thicker. The rate at the reference point rises steeply: an extra 10 cm of tissue is about a factor of 3 to 4 more.' }));
    wb.panels.appendChild(ui.panel('What the staff are exposed to', pBox, { id: 'xray-fl-staffp', help: 'Scattered air kerma rate at 1 m is a small fraction of the kerma-area product rate (a typical order). It falls as the inverse square of the distance, falls in proportion to the field area, and an apron cuts it by the transmission at the scattered energy.' }));
    const lessonP = h('p', { id: 'xray-fl-lesson' }), lesson = ui.callout('tip', h('div', null, lessonP), { title: 'Protection: what this setting costs' });
    wb.panels.appendChild(h('div', { class: 'span-all' }, lesson));
    function calc() {
      const ev = fluoEvents(P); M = skinMap(P, ev); vmax = Math.max(3, Math.ceil(M.peak * 1.05));
      const f0 = fluoroRate(P, P.thick, false), area = Math.pow(skinField(P, P.ssd), 2), kapRate = f0.irpRate / 1000 * Math.pow(60 / P.ssd, 2) * area, sr = staffRate(kapRate, P.staffD, P.pb, f0.kvp);
      tryF.setLabel(tryFWord()); short(tryF, spread() ? 'One view' : 'Spread');
      tl.rate.update({ value: f0.irpRate, sub: P.rate + ' pulses/s, ' + P.mode + ' mode', state: f0.irpRate > 25 ? 'warn' : '', stateLabel: 'High rate' }); tl.kv.update({ value: f1(f0.kvp, 0) + ' kV, ' + f1(f0.ma, 0) + ' mA', sub: f0.limited ? 'current limit reached' : 'pulse ' + P.width + ' ms' });
      tl.kar.update({ value: M.kar, format: x => fmt.sig(x, 3), sub: 'cumulative air kerma' }); tl.kap.update({ value: M.kap, sub: 'same at any distance' });
      tl.psd.update({ value: M.peak, state: M.peak >= 5 ? 'bad' : M.peak >= 2 ? 'warn' : 'good', stateLabel: M.peak >= 5 ? 'Above 5 Gy' : M.peak >= 2 ? 'Above 2 Gy' : 'Below 2 Gy', sub: 'teaching marks at 2 and 5 Gy' });
      tl.ratio.update({ value: M.kar > 0 ? M.peak / M.kar : NaN, sub: 'over the reference' }); tl.staff.update({ value: sr.behind, sub: 'without an apron ' + g3(sr.bare) });
      evTbl.setRows(M.events.map(e => ({ a: f1(((e.angle % 360) + 360) % 360, 0), z: f1(e.z, 1), ssd: f1(e.ssd, 0), kv: f1(e.kvp, 0), kar: f1(e.kar, 0), skin: f1(e.skinK, 2), kap: f1(e.kap, 1) })));
      // xray-skin-saver: the long procedure starts at a peak skin dose of about 2.2 Gy, so the goal (below 2 Gy) is not met by the set-up.
      // Progress is the share of the way from that starting peak down to 2 Gy (0 at the start, not 85 % as when it measured closeness),
      // counted only while the full 40 minutes and 2400 frames are kept; the first step is a change of how the dose is spread, the
      // field, the filter, the pulse rate or the beam height.
      const F0 = refOf('fpci', () => { const q = startOf('fluoro', 'fl-pci'); return { peak: skinMap(q, fluoEvents(q)).peak, P: q }; });
      if (differs(P, F0.P, ['n', 'base', 'step', 'zstep', 'collim', 'filt', 'rate', 'mode', 'ssd', 'fov', 'width', 'grid'])) mstep('xray-skin-saver', 0);
      if (P.minutes >= 40 && P.cine >= 2400) { mprog('xray-skin-saver', F0.peak > 2 ? (F0.peak - M.peak) / (F0.peak - 2) : 0, 'Peak skin dose ' + f1(M.peak, 2) + ' Gy'); if (M.peak < 2) mstep('xray-skin-saver', 1); if (M.peak < 2) mdone('xray-skin-saver', { stars: M.peak < 0.8 ? 3 : M.peak < 1.2 ? 2 : 1, value: +M.peak.toFixed(2), unit: 'Gy', note: P.minutes + ' min of fluoroscopy, ' + P.cine + ' cine frames' }); }
      const ts = []; for (let t = 12; t <= 38; t += 2) ts.push(t);
      rChart.set({ x: { label: 'Patient thickness', unit: 'cm', min: 12, max: 38 }, y: { label: 'Air kerma rate at the reference point', unit: 'mGy/min', min: 0 }, marks: [{ x: P.thick, label: 'this patient' }],
        series: ['low', 'normal', 'high'].map((m, i) => ({ name: m.charAt(0).toUpperCase() + m.slice(1) + ' dose rate mode', color: '--s' + (i + 1), width: m === P.mode ? 2.5 : 1.5, dash: m === P.mode ? null : [5, 3], pts: ts.map(t => [t, fluoroRate(Object.assign({}, P, { mode: m }), t, false).irpRate]) })), label: 'Air kerma rate at the reference point against patient thickness for three dose rate modes.' });
      const ds = []; for (let d = 50; d <= 250; d += 10) ds.push(d);
      pChart.set({ x: { label: 'Distance from the isocentre', unit: 'cm', min: 50, max: 250 }, y: { label: 'Scattered air kerma rate', unit: 'µGy/h', min: 0 }, marks: [{ x: P.staffD, label: 'staff' }],
        series: [{ name: 'No apron', color: '--s2', pts: ds.map(d => [d, staffRate(kapRate, d, 0, f0.kvp).bare]) }, { name: P.pb > 0 ? P.pb + ' mm lead apron' : 'No apron (same line)', color: '--s1', dash: P.pb > 0 ? null : [5, 3], pts: ds.map(d => [d, staffRate(kapRate, d, P.pb, f0.kvp).behind]) }], label: 'Scattered air kerma rate against distance, with and without a lead apron.' });
      const half = fluoroRate(Object.assign({}, P, { mode: 'low' }), P.thick, false), farther = staffRate(kapRate, P.staffD * 2, P.pb, f0.kvp);
      lessonP.textContent = 'Doubling the distance from ' + P.staffD + ' to ' + P.staffD * 2 + ' cm cuts the staff rate from ' + g3(sr.behind) + ' to ' + g3(farther.behind) + ' µGy/h. Collimating to ' + Math.round(P.collim * 100) + ' % of the field width scales the area, and so the scatter and the kerma-area product, to ' + Math.round(P.collim * P.collim * 100) + ' %. Lowering the table, so that the skin is 10 cm nearer to the tube, would multiply the skin dose rate by ' + g3(Math.pow(P.ssd / Math.max(10, P.ssd - 10), 2)) + '. The low dose rate mode here gives ' + g3(half.irpRate) + ' mGy/min at the reference point against ' + g3(f0.irpRate) + ' now.';
      said = ('Skin dose map: peak ' + f1(M.peak, 2) + ' gray; ' + ev.length + ' projections; cumulative reference point air kerma ' + g3(M.kar) + ' gray.');
      st.redraw();
    }
    calc();
    return { destroy: () => destroyT(T), calc: calc };
  }
  // ====================================================================================================== tab 4: mammography
  function mammoTab(wb) {
    const T = newT(), P = S.mammo, run = sched(T, () => calc()), on = k => v => { P[k] = v; run(); };
    const comboSel = ui.select({ id: 'xray-mm-combo', label: 'Target and filter', items: MAMMO_COMBOS.map(c => [c.id, c.label]), value: P.combo, onChange: v => { P.combo = v; run(); }, help: 'The anode material and the filter. Molybdenum and rhodium filters pass the anode’s characteristic lines (17 to 25 keV) and cut the harder photons, which suits thin and medium breasts. A tungsten anode with a rhodium or silver filter gives a harder beam for thick, dense breasts.' });
    wb.rail.appendChild(ui.group('Beam', [comboSel,
      sl({ id: 'xray-mm-kvp', label: 'Tube potential', min: 20, max: 40, step: 0.5, value: P.kvp, unit: 'kV', onChange: on('kvp') }),
      sl({ id: 'xray-mm-mas', label: 'Tube current-time product', min: 5, max: 500, log: true, value: P.mas, unit: 'mAs', onChange: on('mas') }),
    ]));
    wb.rail.appendChild(ui.group('Breast', [
      sl({ id: 'xray-mm-t', label: 'Compressed thickness', min: 2, max: 10, step: 0.5, value: P.t, unit: 'cm', onChange: on('t') }),
      sl({ id: 'xray-mm-g', label: 'Glandularity by mass', min: 0, max: 1, step: 0.05, value: P.g, format: v => Math.round(v * 100) + '', unit: '%', onChange: on('g'), help: 'The share of the breast mass that is glandular tissue. The rest is fat. The ICRU 44 breast tissue table is treated as a 50 % mixture (an assumption of this program) and glandular tissue is extrapolated from it and the adipose table.' }),
      sl({ id: 'xray-mm-fdd', label: 'Focus to detector distance', min: 55, max: 75, step: 1, value: P.fdd, unit: 'cm', onChange: on('fdd') }),
    ]));
    const runBtn = ui.button({ id: 'xray-mm-run', label: 'Add scatter from the engine', icon: 'play', kind: 'primary', onClick: () => runMC() });
    wb.toolbar.appendChild(short(runBtn, 'Scatter'));
    BL.calmL2.hint(wb, 'xray-try', 'change the target and filter to tungsten and silver at the same kV and read the dose in the table of combinations, or press the button to add the scatter inside the breast from the Monte Carlo engine.');
    const prog = statusOf(wb, 'xray-mm-prog');
    const canvas = h('canvas', { id: 'xray-mm-canvas' });
    wb.stage.appendChild(canvas);
    let res = null, seedPts = [], said = '';
    const st = ui.stage(canvas, { label: 'Compressed breast between the paddle and the detector', describe: () => said, world: { x0: 0, x1: 100, y0: 2, y1: 59 }, height: w => w * 0.57 + 12 + ui.px(20), pad: { l: 12, r: 12, t: 6, get b() { return ui.px(20); } }, minH: 240, maxH: 760, zoom: false, draw(c, s) {
      if (!res) return;
      const t = P.t, yTop = 14, yBot = yTop + t * 3.6, tubeP = s.toScreen(50, 3);
      const x1 = s.toScreen(22, yTop)[0], x2 = s.toScreen(78, yTop)[0];
      c.save(); c.fillStyle = ui.colormap('dose').css(0.55); c.globalAlpha = 0.3; c.beginPath(); c.moveTo(tubeP[0], tubeP[1]); c.lineTo(x1, s.toScreen(0, yTop)[1]); c.lineTo(x2, s.toScreen(0, yTop)[1]); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(x1, s.toScreen(0, yBot)[1]); c.lineTo(x2, s.toScreen(0, yBot)[1]); c.lineTo(x2, s.toScreen(0, 56)[1]); c.lineTo(x1, s.toScreen(0, 56)[1]); c.closePath(); c.globalAlpha = 0.18; c.fill(); c.restore();
      // paddle, breast, support, detector
      c.fillStyle = ui.mat('pmma'); const pa = s.toScreen(15, yTop - 2), pb = s.toScreen(85, yTop); c.fillRect(pa[0], pa[1], pb[0] - pa[0], pb[1] - pa[1]);
      const ba = s.toScreen(20, yTop), bb = s.toScreen(80, yBot); c.fillStyle = ui.mat('tissue'); c.beginPath(); c.moveTo(ba[0], ba[1]); c.lineTo(bb[0], ba[1]); c.lineTo(bb[0], bb[1]); c.lineTo(ba[0], bb[1]); c.closePath(); c.fill();
      c.fillStyle = 'rgba(245,225,170,0.85)'; const n = Math.round(P.g * seedPts.length);
      for (let i = 0; i < n; i++) { const q = seedPts[i], p = s.toScreen(21 + q[0] * 58, yTop + 0.5 + q[1] * (yBot - yTop - 1)); c.beginPath(); c.arc(p[0], p[1], 2.4, 0, 6.2832); c.fill(); }
      c.fillStyle = ui.mat('aluminium'); const da = s.toScreen(10, 56), db = s.toScreen(90, 59); c.fillRect(da[0], da[1], db[0] - da[0], db[1] - da[1]);
      s.dim(s.toScreen(88, yTop)[0], s.toScreen(0, yTop)[1], s.toScreen(88, yBot)[0], s.toScreen(0, yBot)[1], '', { offset: 6 });
      s.text(f1(t, 1) + ' cm', s.toScreen(89, 0)[0], s.toScreen(0, yBot)[1] + ui.px(15), { size: 12, align: 'center', mono: true });      // under its line, clear of the breast
      s.text('Compression paddle', s.toScreen(15, yTop - 3)[0], s.toScreen(0, yTop - 3)[1] - 2, { size: 12, color: BL.css('--screen-dim') });
      const under = s.toScreen(0, 59)[1] + ui.px(14); s.text('Detector', s.toScreen(10, 55)[0], under, { size: 12, color: BL.css('--screen-dim') });
      s.text(f1(P.g * 100, 0) + ' % glandular', s.toScreen(90, 0)[0], under, { size: 12, align: 'right' });
      // depth dependence of the primary beam inside the breast
      const beamCol = BL.css('--lamp'); c.save(); c.strokeStyle = beamCol; c.lineWidth = 2; c.beginPath();
      const br = breast(P.g), mu = res.eff * br.rho;
      for (let i = 0; i <= 20; i++) { const z = t * i / 20, rel = Math.exp(-mu * z), p = s.toScreen(20 + 8 * rel, yTop + z * 3.6); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } c.stroke(); c.restore();
      s.text('Primary beam', s.toScreen(20, 0)[0], s.toScreen(0, yBot)[1] + ui.px(14), { size: 12, color: beamCol });      // under the end of its curve, not on the breast
    } });
    T.stages.push(st);
    const tl = { iak: tileOf('xray-mm-t-iak', 'Incident air kerma', 'mGy'), dgn: tileOf('xray-mm-t-dgn', 'DgN factor', 'mGy/mGy', 'Mean glandular dose per unit incident air kerma, from this program’s method: the primary beam, NIST attenuation and energy absorption in the glandular tissue, times the scatter factor if one is set.'),
      mgd: tileOf('xray-mm-t-mgd', 'Mean glandular dose', 'mGy'), hvl: tileOf('xray-mm-t-hvl', 'Half-value layer', 'mm Al'), mean: tileOf('xray-mm-t-mean', 'Mean photon energy', 'keV'), sc: tileOf('xray-mm-t-sc', 'Scatter factor from the engine', '', 'Mean over the breast of the engine’s dose in water divided by the dose from primary photons. Run it with the button above the picture.') };
    wb.strip.set([tl.mgd, tl.iak, tl.dgn, tl.hvl, tl.mean, tl.sc], { lead: tl.mgd });
    const [sBox, sChart] = mkChartBox(T, { aspect: 0.5, maxH: 300, minH: 210 }), [mBox, mChart] = mkChartBox(T, { aspect: 0.5, maxH: 300, minH: 210 });
    wb.panels.appendChild(ui.panel('Spectrum of the beam', sBox, { id: 'xray-mm-spec', help: 'Photons per keV per mAs at 1 m before and after the breast. The anode’s K lines are strong when the filter matches the anode.' }));
    wb.panels.appendChild(ui.panel('Dose against thickness at constant receptor signal', mBox, { id: 'xray-mm-vs', help: 'The mAs is chosen at every thickness so that the primary air kerma at the detector stays the same (10 µGy, chosen for this illustration), as an exposure control does. The kV is held at the value set here. A higher kV or a harder beam lowers the dose for thick breasts.' }));
    wb.trace({ chart: sChart });
    const cmpT = ui.table({ id: 'xray-mm-compare', caption: 'Target and filter combinations at this breast', columns: [{ key: 'label', label: 'Target and filter' }, { key: 'kvp', label: 'kV', num: true }, { key: 'hvl', label: 'HVL (mm Al)', num: true }, { key: 'dgn', label: 'DgN', num: true }, { key: 'mgd', label: 'MGD at 10 µGy receptor kerma (mGy)', num: true }], rows: [] });
    wb.panels.appendChild(ui.panel('Target and filter combinations at this breast', cmpT, { id: 'xray-mm-cmp', span: 'all', help: 'The incident air kerma is the air kerma at the top surface of the breast on the central ray, without backscatter. Every combination at the kV in the first column, for the thickness and glandularity set here, at the same primary air kerma at the detector. The kV is that of the preset for the combination, not an optimised value.' }));
    const dbtN = ui.stepper({ id: 'xray-mm-dbt-n', label: 'Projections in a tomosynthesis sweep', min: 9, max: 25, step: 1, value: P.dbtN || 15, onChange: v => { P.dbtN = v; dbt(); } });
    const dbtA = sl({ id: 'xray-mm-dbt-a', label: 'Angular range', min: 10, max: 50, step: 1, value: P.dbtA || 25, unit: '°', onChange: v => { P.dbtA = v; dbt(); } });
    const dbtR = sl({ id: 'xray-mm-dbt-r', label: 'Total dose of the sweep, against one 2D view', min: 0.8, max: 2.5, step: 0.1, value: P.dbtR || 1.2, unit: '×', onChange: v => { P.dbtR = v; dbt(); } });
    const dbtOut = h('div', { class: 'stack', id: 'xray-mm-dbt-out' });
    wb.panels.appendChild(ui.panel('Tomosynthesis note', h('div', { class: 'stack' }, prose('In tomosynthesis the tube moves through a small arc and takes many low-dose projections; the total mean glandular dose of the sweep is the quantity to report, and it is set by the system. The sweep here uses the dose of the 2D view set above, multiplied by the ratio you choose (a ratio near 1 to 2 is the usual order; use your system’s figure).'), dbtN, dbtA, dbtR, dbtOut), { id: 'xray-mm-dbt', span: 'all' }));
    function dbt() {
      const m = res; if (!m) return; const n = P.dbtN || 15, a = P.dbtA || 25, r = P.dbtR || 1.2, tot = m.mgd * r;
      BL.clear(dbtOut);
      dbtOut.appendChild(ui.table({ id: 'xray-mm-dbt-table', caption: 'A tomosynthesis sweep at this dose', columns: [{ key: 'q', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }], rows: [{ q: 'Total mean glandular dose of the sweep (mGy)', v: g3(tot) }, { q: 'Dose of one projection (mGy)', v: g3(tot / n) }, { q: 'Photons per pixel in one projection, against the 2D view', v: g3(r / n) }, { q: 'Noise in one projection, against the 2D view', v: g3(Math.sqrt(n / r)) },
        { q: 'Least separation in depth for a structure 1 mm across (mm)', v: g3(1 / (2 * Math.tan(a * Math.PI / 360))) }] }));
      dbtOut.appendChild(prose('Each projection is noisier than a 2D view by the square root of the number of projections; the reconstruction adds the projections back together. A structure at height z above the detector moves by 2 z tan(range / 2) between the two extreme projections, so it can be told from one at a different height when that shift is more than its own width: a wider arc gives thinner slices (depth resolution). This is geometry, not a measured performance.', 'small'));
    }
    function key() { return [P.combo, P.kvp, P.t, P.paddle, P.fdd].join('|'); }
    function runMC() {
      if (T.job) T.job.dead = true;
      const bm = mammoBeam(P), job = scatterJob(bm, P.t); job.key = key(); job.n = 0; T.job = job;
      const target = 60000;
      wb.busy(true, { label: 'Scatter in the breast', value: 0, max: target });
      const tick = () => {
        if (job.dead || T.dead) return;
        job.n = job.step(2000); prog.textContent = 'Engine: ' + fmt.count(job.n) + ' histories'; wb.busy(true, { value: Math.min(target, job.n), max: target });
        if (job.n < target) { requestAnimationFrame(tick); return; }
        const r = job.result(); if (r) { P.scatterRun = { key: job.key, factor: r.factor, bsf: r.bsf, err: r.err, n: r.n }; prog.textContent = 'Scatter from the engine: done, ' + fmt.count(r.n) + ' histories'; } else prog.textContent = 'Not enough histories';
        T.job = null; calc();
        wb.busy(false, { done: !!r, say: r ? 'Scatter done. Scatter factor ' + fmt.fix(r.factor, 2) + ', mean glandular dose ' + g3(res.mgd) + ' mGy.' : prog.textContent });
      };
      requestAnimationFrame(tick);
    }
    function calc() {
      const sr = P.scatterRun && P.scatterRun.key === key() ? P.scatterRun : null, m = mammo(Object.assign({}, P, { scatter: sr ? sr.factor : 1 })); res = m;
      let eff = 0, w0 = 0; for (let i = 0; i < m.beam.E.length; i++) { eff += m.beam.w[i] * breast(P.g).mu(m.beam.E[i]); w0 += m.beam.w[i]; } m.eff = eff / w0;
      if (!seedPts.length) { const R = seeded(3); for (let i = 0; i < 160; i++) seedPts.push([R.u(), R.u()]); }
      tl.iak.update({ value: m.iak, sub: 'top, no backscatter' }); tl.dgn.update({ value: m.dgn, sub: 'dose per air kerma' }); tl.mgd.update({ value: m.mgd, sub: sr ? 'with scatter from the engine' : 'primary beam only' });
      tl.hvl.update({ value: m.hvl, sub: 'at ' + P.kvp + ' kV' }); tl.mean.update({ value: m.meanE, sub: 'after the filter' }); tl.sc.update({ value: sr ? sr.factor : NaN, sub: sr ? '± ' + fmt.fix(sr.err, 3) + ' on the surface factor; ' + fmt.count(sr.n) + ' histories' : (P.scatterRun ? 'settings changed: run again' : 'not run') });
      const raw = beam({ anode: MAMMO_COMBOS.find(x => x.id === P.combo).anode, kvp: P.kvp, angle: 12, ripple: 4, be: 0.8, add: MAMMO_COMBOS.find(x => x.id === P.combo).add.concat([['pmma', P.paddle]]) }), br = breast(P.g);
      const after = Object.assign({}, raw, { w: raw.w.map((v, i) => v * Math.exp(-br.mu(raw.E[i]) * br.rho * P.t)) }), sc = ELEC_PER_MAS / (4 * Math.PI * 1e4) / 100 / 1000;
      sChart.set({ x: { label: 'Photon energy', unit: 'keV', min: 8, max: 45 }, y: { label: 'Fluence per keV', unit: '10³ photons mm⁻² keV⁻¹ mAs⁻¹', min: 0 },
        series: [{ name: 'Incident on the breast', color: '--s1', pts: specPts(raw, sc) }, { name: 'After ' + f1(P.t, 1) + ' cm of breast', color: '--s2', dash: [5, 3], pts: specPts(after, sc) }], label: 'Mammography spectrum before and after the breast.' });
      const ts = []; for (let t = 2; t <= 10.01; t += 1) ts.push(t);
      mChart.set({ x: { label: 'Compressed thickness', unit: 'cm', min: 2, max: 10 }, y: { label: 'Mean glandular dose at constant receptor signal', unit: 'mGy', min: 0 }, marks: [{ x: P.t, label: 'this breast' }],
        series: [0.2, 0.5, 0.8].map((g, i) => ({ name: Math.round(g * 100) + ' % glandular', color: '--s' + (i + 1), pts: mammoVsThickness(Object.assign({}, P, { g: g, scatter: 1 }), ts, 10).map(r => [r[0], r[1]]) })), label: 'Mean glandular dose against compressed thickness.' });
      cmpT.setRows(MAMMO_COMBOS.map(co => { const q = mammo(Object.assign({}, P, { combo: co.id, kvp: co.kvp, mas: 1, scatter: 1 })), mas = 10 / q.recvPerMAs; return { label: co.label, kvp: co.kvp, hvl: f1(q.hvl, 3), dgn: f1(q.dgn, 3), mgd: g3(q.mgd * mas) }; }));
      said = ('Compressed breast ' + f1(P.t, 1) + ' cm thick, ' + Math.round(P.g * 100) + ' percent glandular; mean glandular dose ' + g3(m.mgd) + ' milligray.');
      if (Math.abs(P.t - 7) < 1e-6 && Math.abs(P.g - 0.8) < 1e-6) {
        const b0 = refOf('mmdense', () => { const q = mammo(Object.assign({}, MCFG, presetSetOf('mm-dense'), { mas: 1, scatter: 1 })); return q.mgd * 10 / q.recvPerMAs; }), q = mammo(Object.assign({}, P, { mas: 1, scatter: 1 })), cur = q.mgd * 10 / q.recvPerMAs, cut = 1 - cur / b0;
        mprog('xray-mgd-cut', cut / 0.15, 'Dose at the same signal ' + f1(-100 * cut, 0) + ' % of the starting set-up');   // 0 at the start, where the cut is 0
        const G0 = refOf('mmdenseStart', () => startOf('mammo', 'mm-dense'));
        if (P.combo !== G0.combo) mstep('xray-mgd-cut', 0);
        if (P.kvp !== G0.kvp) mstep('xray-mgd-cut', 1);
        if (cut >= 0.15) mstep('xray-mgd-cut', 2);
        if (cut >= 0.15) mdone('xray-mgd-cut', { stars: cut >= 0.4 && P.kvp <= 32 ? 3 : cut >= 0.3 ? 2 : 1, value: +(100 * cut).toFixed(0), unit: '% less dose', note: 'Dose at 10 µGy receptor kerma ' + g3(cur) + ' mGy' });
      }
      st.redraw(); dbt();
    }
    calc();
    return { destroy: () => destroyT(T), calc: calc, runMC: runMC };
  }

  // ====================================================================================================== tab 5: CT dosimetry
  // Water-equivalent diameter of a phantom scanned with the CT simulator (BL.ct): a small, noise-free scan
  function scanDw(phantom, onDone, step) {
    const CT = BL.ct, sf = phantom === 'head' ? 30 : phantom === 'waterbig' ? 40 : 50;
    const pj = CT.projector({ phantom: phantom, sfov: sf, ndet: 192, nproj: 160, mas: 200, noise: false, kvp: 120, slice: 5, bowtie: false, nsub: 1 });
    let rc = null;
    const go = () => {
      if (step) step(rc ? 'reconstructing' : 'projecting');
      if (!rc) { if (pj.step(8)) return false; rc = CT.reconstructor(pj.result(), { n: 128, kernel: 'shepp', bhc: true }); return false; }
      if (rc.step(16)) return false;
      const img = rc.image(), w = waterEquivDiameter(img); onDone(Object.assign({ img: img, phantom: phantom }, w)); return true;
    };
    return go;
  }
  BL.xray.scanDwSync = function (phantom) { let out = null; const go = scanDw(phantom, r => { out = r; }); while (!go()); return out; };
  const SCAN_STEPS = 32;      // the frames of one such scan: 160 projections by 8, then back-projected by 16 (for the bar only)
  const SRC_NAMES = { thorax: 'Thorax', pelvis: 'Pelvis', head: 'Head', waterbig: 'Water cylinder, 32 cm' };
  function ctPage(wb) {
    const T = newT(), P = S.ct, run = sched(T, () => calc()), on = k => v => { P[k] = v; run(); };
    wb.rail.appendChild(ui.group('Scan', [
      ui.seg({ id: 'xray-ct-phantom', label: 'CTDI phantom', items: [['head', 'Head, 16 cm'], ['body', 'Body, 32 cm']], value: P.phantom, onChange: on('phantom'), help: 'Two PMMA cylinders with holes at the centre and 1 cm below the surface for a pencil chamber.' }),
      ui.seg({ id: 'xray-ct-kvp', label: 'Tube potential', items: [[80, '80'], [100, '100'], [120, '120'], [140, '140']], value: P.kvp, onChange: v => { P.kvp = +v; run(); } }),
      sl({ id: 'xray-ct-mas', label: 'Tube current-time product per rotation', min: 20, max: 800, log: true, value: P.mas, unit: 'mAs', onChange: on('mas') }),
      ui.select({ id: 'xray-ct-n', label: 'Detector rows used', items: [[4, '4'], [16, '16'], [32, '32'], [64, '64'], [128, '128']], value: P.N, numeric: true, onChange: on('N') }),
      ui.select({ id: 'xray-ct-t', label: 'Width of each row at the isocentre', items: [[0.5, '0.5 mm'], [0.625, '0.625 mm'], [1, '1 mm'], [1.25, '1.25 mm'], [2.5, '2.5 mm'], [5, '5 mm']], value: P.T, numeric: true, onChange: on('T') }),
      sl({ id: 'xray-ct-pitch-set', label: 'Pitch', min: 0.3, max: 2, step: 0.05, value: P.pitch, onChange: on('pitch'), help: 'Table travel per rotation divided by the beam width. Below 1 the beams overlap and CTDIvol rises; above 1 there are gaps and it falls. For the same mAs per rotation the dose per unit length falls as the pitch rises (and so does the signal).' }),
      sl({ id: 'xray-ct-len', label: 'Scan length', min: 5, max: 100, step: 1, value: P.L, unit: 'cm', onChange: on('L') }),
      sl({ id: 'xray-ct-add', label: 'Added aluminium filtration', min: 0, max: 8, step: 0.5, value: P.add, unit: 'mm', onChange: on('add'), help: 'Aluminium in the beam on the axis, beyond 2.5 mm inherent. The shape of a bow-tie filter is not modelled.' }),
    ]));
    wb.rail.appendChild(ui.group('Pencil chamber', [
      sl({ id: 'xray-ct-sd', label: 'Reading noise of the chamber', min: 0.1, max: 3, step: 0.1, value: P.sd, unit: '% (one standard deviation)', onChange: on('sd') }),
      ui.stepper({ id: 'xray-ct-nread', label: 'Readings at each position', min: 1, max: 5, step: 1, value: P.nread, onChange: on('nread') }),
    ]));
    const dwSel = ui.select({ id: 'xray-ct-dwph', label: 'Patient to scan', items: Object.keys(SRC_NAMES).map(k => [k, SRC_NAMES[k]]), value: P.dwph || 'pelvis', onChange: v => { P.dwph = v; } });
    wb.rail.appendChild(ui.group('Size and effective dose', [dwSel,
      ui.select({ id: 'xray-ct-region', label: 'Region for the k factor', items: KFACT.map(k => [k[0], k[0]]), value: P.region, onChange: on('region') }),
    ]));
    const scanBtn = ui.button({ id: 'xray-ct-scan', label: 'Scan a phantom with the CT simulator', icon: 'scan', kind: 'primary', onClick: () => scanNow() });
    wb.toolbar.appendChild(short(scanBtn, 'Scan'));
    BL.calmL2.hint(wb, 'xray-try', 'press the button to scan a phantom with the CT simulator and compare the size-specific dose with CTDIvol; or lower the tube potential and watch the DLP fall at the same effective mAs.');
    const prog = statusOf(wb, 'xray-ct-prog');
    if (P.dw) prog.textContent = P.dwName + ': water-equivalent diameter ' + f1(P.dw, 1) + ' cm';
    const canvas = h('canvas', { id: 'xray-ct-canvas' }); wb.stage.appendChild(canvas);
    let res = null, rd = null, said = '', ssdeNow = NaN;
    const st = ui.stage(canvas, { label: 'CTDI phantom cross-section', describe: () => said, world: { x0: -18, x1: 18, y0: -18, y1: 18 }, aspect: 0.7, minH: 240, maxH: 760, zoom: false, yUp: true, draw(c, s) {
      if (!res) return;
      const R = CT_PH[P.phantom].d / 2, o = s.toScreen(0, 0), rp = s.len(R), map = ui.colormap('dose'), top = Math.max(res.ctdip, res.ctdic) * 1.05;
      const g = c.createRadialGradient(o[0], o[1], 0, o[0], o[1], rp);
      for (let i = 0; i <= 8; i++) { const f = i / 8, rr = f * R; const v = res.ctdic + (res.ctdip - res.ctdic) * Math.pow(f, 2.2); g.addColorStop(f, map.css(clamp(v / top, 0, 1))); }
      c.fillStyle = g; c.beginPath(); c.arc(o[0], o[1], rp, 0, 6.2832); c.fill(); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 1.5; c.stroke();
      const holes = [['Centre', 0, 0], ['12 o’clock', 0, R - 1], ['3', R - 1, 0], ['6', 0, -(R - 1)], ['9', -(R - 1), 0]];
      holes.forEach((hh, i) => { const p = s.toScreen(hh[1], hh[2]); c.fillStyle = BL.css('--screen'); const rh = Math.max(4, s.len(0.65)); c.beginPath(); c.arc(p[0], p[1], rh, 0, 6.2832); c.fill(); c.strokeStyle = BL.css('--screen-datum'); c.stroke();
        if (rd) s.text(f1(rd.pos[i].mean, 1), p[0], i === 3 ? p[1] - rh - 6 : p[1] + rh + 3 + ui.px(12), { size: 12, align: 'center', mono: true }); });
      const dimc = { size: 12, color: BL.css('--screen-dim') }, y1 = 8 + ui.px(12), row = ui.px(16), room = o[0] - rp * 0.8 - 20;
      s.text(CT_PH[P.phantom].name, 12, y1, { size: 12 });
      if (s.textWidth('Readings: CTDI100 (mGy)', dimc) < room) s.text('Readings: CTDI100 (mGy)', 12, y1 + row, dimc); else { s.text('CTDI100', 12, y1 + row, dimc); s.text('(mGy)', 12, y1 + 2 * row, dimc); }
      s.colorBar(map, { x: s.w - ui.px(56), y: 14 + row, h: Math.max(60, s.h - 40 - row), min: 0, max: top }); s.text('Dose (mGy)', s.w - 8, y1, Object.assign({ align: 'right' }, dimc));
      s.scaleBar({ x: 14, y: s.h - 14 });
    } });
    T.stages.push(st);
    const tl = { c: tileOf('xray-ct-t-c', 'CTDI100, centre', 'mGy'), p: tileOf('xray-ct-t-p', 'CTDI100, periphery', 'mGy'), w: tileOf('xray-ct-t-w', 'CTDIw', 'mGy', 'One third of the centre value plus two thirds of the periphery value: the average over the phantom cross-section for a single rotation.'), vol: tileOf('xray-ct-t-vol', 'CTDIvol', 'mGy', 'CTDIw divided by the pitch: the average over the scanned length, in this phantom.'),
      dlp: tileOf('xray-ct-t-dlp', 'DLP', 'mGy cm', 'CTDIvol times the scan length: the total radiation put into the scanned length.'), ssde: tileOf('xray-ct-t-ssde', 'Size-specific dose estimate', 'mGy', 'CTDIvol of the 32 cm phantom times the factor of AAPM Report 204 for the size of the patient. Needs a scanned patient or phantom.'), eff: tileOf('xray-ct-t-eff', 'Effective dose estimate', 'mSv', 'k factor times DLP (AAPM Report 96, Table 3, adult). A population-average estimate for comparison, not the dose of this person.') };
    wb.strip.set([tl.ssde, tl.vol, tl.dlp, tl.w, tl.c, tl.p, tl.eff], { lead: tl.ssde });
    const posT = ui.table({ id: 'xray-ct-readings', caption: 'Pencil chamber readings at the five holes', columns: [{ key: 'pos', label: 'Hole' }, { key: 'reads', label: 'Readings (mGy cm, 100 mm chamber)' }, { key: 'mean', label: 'CTDI100 from the mean (mGy)', num: true }, { key: 'true', label: 'Model value (mGy)', num: true }, { key: 'dev', label: 'Difference (%)', num: true }], rows: [] });
    wb.panels.appendChild(ui.panel('Pencil chamber readings', posT, { id: 'xray-ct-readp', span: 'all', help: 'The reading of a 100 mm pencil chamber is an air kerma-length product. Divided by the nominal beam width it gives CTDI100. The scatter far from the beam is outside the chamber, so CTDI100 is below the dose of an infinitely long scan.' }));
    const [zBox, zChart] = mkChartBox(T, { aspect: 0.5, maxH: 300, minH: 210 }), [kBox, kChart] = mkChartBox(T, { aspect: 0.5, maxH: 300, minH: 210 });
    wb.panels.appendChild(ui.panel('Dose profile along z for one rotation', zBox, { id: 'xray-ct-zp', help: 'The beam is a rectangle (primary radiation) with a tail of scattered radiation. The chamber integrates between ±50 mm. The tail beyond is lost, so CTDI100 under-reads, more for wide beams and for the larger phantom.' }));
    wb.panels.appendChild(ui.panel('CTDIvol against tube potential', kBox, { id: 'xray-ct-kv', help: 'The same mAs, pitch and beam width at each potential. The dose rises faster than the tube potential: roughly as a power between 2 and 3.' }));
    wb.trace({ chart: zChart });
    const limT = ui.table({ id: 'xray-ct-ctdi-limits', caption: 'Where CTDI stops describing the patient', columns: [{ key: 'q', label: 'Where CTDI stops describing the patient' }, { key: 'v', label: 'This scan', num: true }], rows: [] });
    wb.panels.appendChild(ui.panel('The limits of CTDI', limT, { id: 'xray-ct-lim', span: 'all' }));
    // own data: chamber readings
    const ownOut = ownBox('ctdi', 'Load your own pencil chamber readings: one row per reading, with the hole (centre, 12, 3, 6, 9) and the reading. Say whether each reading is a mGy cm air kerma-length product or already a CTDI100 in mGy. The program takes the mean at the centre and at the periphery and gives CTDIw, CTDIvol and DLP for the pitch and scan length set here.',
      { accept: ['table'], title: 'CTDI chamber readings', help: 'Columns: hole name and reading. The reading is a kerma-length product in mGy cm, unless you choose mGy.', sample: () => ctdiSample(), columns: [{ id: 'pos', label: 'Hole (centre or periphery)', match: /pos|hole|centre|center/i, index: 0 }, { id: 'reading', label: 'Reading', units: [['mGy cm', 1], ['mGy', 1]], match: /read|ctdi|mgy/i, index: 1 }],
        onData: r => { S.own.ctdi = r; renderOwn(); } }, () => { S.own.ctdi = null; BL.importer.forget('ctdi'); });
    wb.panels.appendChild(ui.panel('Your chamber readings', ownOut, { id: 'xray-ct-own', span: 'all' }));
    function ctdiSample() {
      const m = ctdi(P), B = m.B, rows = [], R = BL.kv.rng(21);
      const gs = () => { const u = R(), v = R(); return Math.sqrt(-2 * Math.log(Math.max(1e-12, u))) * Math.cos(2 * Math.PI * v); };
      for (const [nm, v] of [['centre', m.ctdic], ['12', m.ctdip * 1.02], ['3', m.ctdip * 0.99], ['6', m.ctdip * 1.0], ['9', m.ctdip * 0.99]]) for (let i = 0; i < 2; i++) rows.push([nm, +(v * B / 10 * (1 + 0.006 * gs())).toPrecision(5)]);
      return { kind: 'table', name: 'sample chamber readings (synthetic)', columns: [{ name: 'Hole', unit: '' }, { name: 'Reading', unit: 'mGy cm' }], rows: rows, meta: { delimiter: 'comma', header: true, format: 'text' }, fromSample: true };
    }
    function renderOwn() {
      BL.clear(ownOut.out); const r = S.own.ctdi; if (!r || !r.map) return;
      const m = ctdi(P), rows = r.rows.map((x, i) => ({ pos: String(r.map.pos.values[i]), reading: r.map.reading.values[i], mgycm: r.map.reading.from === 'mGy cm' })), a = analyseCTDI(rows, { B: m.B, pitch: P.pitch, L: P.L });
      if (!a) { ownOut.out.appendChild(ui.callout('warn', 'Need at least one reading in the centre hole and one at the periphery. Name the centre hole "centre" and the others by clock position.')); return; }
      ownOut.out.appendChild(ui.table({ id: 'xray-ctdi-table', caption: 'CTDI from your readings and from the model', columns: [{ key: 'q', label: 'Quantity' }, { key: 'you', label: 'Your readings', num: true }, { key: 'mod', label: 'Model for these settings', num: true }, { key: 'd', label: 'Difference (%)', num: true }], rows: [
        { q: 'CTDI100 centre (mGy)', you: f1(a.centre, 1), mod: f1(m.ctdic, 1), d: f1(100 * (a.centre / m.ctdic - 1), 0) }, { q: 'CTDI100 periphery, mean of the holes (mGy)', you: f1(a.periphery, 1), mod: f1(m.ctdip, 1), d: f1(100 * (a.periphery / m.ctdip - 1), 0) },
        { q: 'CTDIw (mGy)', you: f1(a.ctdiw, 1), mod: f1(m.ctdiw, 1), d: f1(100 * (a.ctdiw / m.ctdiw - 1), 0) }, { q: 'CTDIvol (mGy)', you: f1(a.ctdivol, 1), mod: f1(m.ctdivol, 1), d: f1(100 * (a.ctdivol / m.ctdivol - 1), 0) }, { q: 'DLP (mGy cm)', you: f1(a.dlp, 0), mod: f1(m.dlp, 0), d: f1(100 * (a.dlp / m.dlp - 1), 0) }] }));
      ownOut.out.appendChild(prose('Your readings: ' + a.nc + ' at the centre, ' + a.np + ' at the periphery. Assumes the beam width of ' + f1(m.B, 1) + ' mm, pitch ' + P.pitch + ' and length ' + P.L + ' cm set on this page, and the phantom chosen here. A scanner’s displayed CTDIvol is normally within 20 % of a measurement (a typical limit; use your own protocol’s).', 'small'));
    }
    function scanNow() {
      if (T.scan) return;
      const ph = P.dwph || 'pelvis'; let n = 0; T.scan = true;
      wb.busy(true, { label: 'Scan', value: 0, max: SCAN_STEPS });
      const go = scanDw(ph, r => { P.dw = r.dw; P.dwName = SRC_NAMES[ph]; P.dwGeom = r.geom; prog.textContent = SRC_NAMES[ph] + ': water-equivalent diameter ' + f1(r.dw, 1) + ' cm'; calc(); },
        t => { prog.textContent = SRC_NAMES[ph] + ': ' + t + '…'; wb.busy(true, { value: Math.min(SCAN_STEPS, ++n), max: SCAN_STEPS }); });
      const tick = () => {
        if (T.dead) return;
        let done = false;
        try { done = go(); } catch (e) { T.scan = false; prog.textContent = 'The scan failed: ' + e.message; wb.busy(false, { done: false, say: prog.textContent }); return; }
        if (!done) { requestAnimationFrame(tick); return; }
        T.scan = false; wb.busy(false, { done: true, say: 'Scan done. ' + prog.textContent + '; size-specific dose estimate ' + g3(ssdeNow) + ' mGy.' });
      };
      requestAnimationFrame(tick);
    }
    function calc() {
      const m = ctdi(P); res = m;
      const rnd = (v, i) => { const arr = pencilReadings(v, m.B, P.nread, P.sd / 100, 100 * (i + 1) + S.seed); const mean = arr.reduce((a, b) => a + b, 0) / arr.length, sd = arr.length > 1 ? Math.sqrt(arr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (arr.length - 1)) : NaN; return { arr: arr, mean: ctdiFromReadings(arr, m.B), sd: sd / (m.B / 10) }; };
      const pos = [['Centre', m.ctdic], ['Periphery, 12 o’clock', m.ctdip], ['Periphery, 3 o’clock', m.ctdip], ['Periphery, 6 o’clock', m.ctdip], ['Periphery, 9 o’clock', m.ctdip]].map((q, i) => Object.assign({ name: q[0], truth: q[1] }, rnd(q[1], i)));
      rd = { pos: pos };
      const mc = pos[0].mean, mp = (pos[1].mean + pos[2].mean + pos[3].mean + pos[4].mean) / 4, mw = mc / 3 + 2 * mp / 3;
      tl.c.update({ value: mc, sub: 'model ' + f1(m.ctdic, 1) + ' mGy' }); tl.p.update({ value: mp, sub: 'model ' + f1(m.ctdip, 1) + ' mGy' }); tl.w.update({ value: mw, sub: 'one rotation, averaged' }); tl.vol.update({ value: mw / P.pitch, sub: 'pitch ' + P.pitch }); tl.dlp.update({ value: mw / P.pitch * P.L, sub: 'length ' + P.L + ' cm' });
      const kf = KFACT.find(k => k[0] === P.region)[1];
      const fSize = P.dw ? ssdeFactor(P.dw, P.phantom === 'head') : NaN; ssdeNow = P.dw ? mw / P.pitch * fSize : NaN;
      tl.ssde.update({ value: ssdeNow, sub: P.dw ? (P.dwName + ': ' + f1(P.dw, 1) + ' cm, factor ' + f1(fSize, 2)) : 'scan a patient or phantom first' });
      tl.eff.update({ value: kf * mw / P.pitch * P.L, sub: 'k = ' + kf + ' mSv per mGy cm, ' + P.region.toLowerCase() });
      posT.setRows(pos.map(q => ({ pos: q.name, reads: q.arr.map(v => f1(v, 1)).join(', '), mean: f1(q.mean, 2) + ' ± ' + (isFinite(q.sd) ? f1(q.sd, 2) : '–'), true: f1(q.truth, 2), dev: f1(100 * (q.mean / q.truth - 1), 1) })));
      // the profile along z
      const ph = CT_PH[P.phantom], lam = ph.lam * P.scatterLen, B = m.B, zs = [];
      for (let z = -120; z <= 120; z += 4) zs.push(z);
      const prof = (z, s) => { const a = (z + B / 2) / lam, b = (z - B / 2) / lam, F = u => (u <= 0 ? 0.5 * Math.exp(u) : 1 - 0.5 * Math.exp(-u)); return (Math.abs(z) <= B / 2 ? (1 - s) / B : 0) + s * (F(a) - F(b)) / B; };
      const norm = prof(0, m.sc);
      zChart.set({ x: { label: 'Position along the axis', unit: 'mm', min: -120, max: 120 }, y: { label: 'Dose per rotation, relative to the middle of the beam', min: 0, max: 1.1 }, marks: [{ x: -50, label: '−50 mm' }, { x: 50, label: '+50 mm' }],
        series: [{ name: 'Centre of the phantom', color: '--s1', pts: zs.map(z => [z, prof(z, m.sc) / norm]) }, { name: 'Periphery', color: '--s2', dash: [5, 3], pts: zs.map(z => [z, prof(z, m.sp) / prof(0, m.sp)]) }], label: 'Dose profile along the axis for one rotation, with the region collected by a 100 mm chamber.' });
      const ks = [80, 100, 120, 140];
      kChart.set({ x: { label: 'Tube potential', unit: 'kV', min: 70, max: 150 }, y: { label: 'CTDIvol', unit: 'mGy', min: 0 }, marks: [{ x: P.kvp, label: 'this scan' }], series: [{ name: ph.name, color: '--s1', markers: true, pts: ks.map(k => [k, ctdi(Object.assign({}, P, { kvp: k })).ctdivol]) }], label: 'CTDIvol against tube potential.' });
      limT.setRows([{ q: 'Share of the centre dose within ±50 mm of the beam (what the chamber collects)', v: f1(100 * m.ec, 0) + ' %' }, { q: 'CTDI100 centre over the dose of an infinitely long scan', v: f1(m.ctdic / m.ctdiInfC, 2) }, { q: 'Share of the centre dose that is scatter', v: f1(100 * m.sc, 0) + ' %' }, { q: 'Periphery over centre', v: f1(m.ctdip / m.ctdic, 2) },
        { q: (P.phantom === 'head' ? 'A head 4 cm' : 'A patient 10 cm') + ' smaller than the phantom diameter gets about this much more dose per mGy of CTDIvol (AAPM 204 factor ratio)', v: P.phantom === 'head' ? f1(ssdeFactor(12, true) / ssdeFactor(16, true), 2) : f1(ssdeFactor(22) / ssdeFactor(32), 2) }, { q: 'Dose from the chamber is an air kerma in plastic', v: 'not the dose to tissue' }]);
      if (P.phantom === 'body' && P.mas / P.pitch >= 200 - 1e-9 && P.L >= 40) {
        const b0 = refOf('ctbody', () => { const q = ctdi(Object.assign({}, CTCFG, presetSetOf('ct-body'))); return q.dlp !== undefined ? q.dlp : q.ctdivol * 40; }), dl = m.dlp !== undefined ? m.dlp : m.ctdivol * P.L, cut = 1 - dl / b0;
        mprog('xray-ct-budget', cut / 0.25, 'DLP ' + f1(dl, 0) + ' mGy cm, ' + f1(-100 * cut, 0) + ' % against the protocol');   // 0 at the start, where the cut is 0
        // the body protocol itself keeps 200 effective mAs and 40 cm, so the first step is a change of what sets the dose at that
        // effective mAs (the tube potential, the added filtration or the beam width), the second the cut of 25 %
        const C0 = refOf('ctbodyStart', () => startOf('ct', 'ct-body'));
        if (differs(P, C0, ['kvp', 'add', 'N', 'T'])) mstep('xray-ct-budget', 0);
        if (cut >= 0.25) mstep('xray-ct-budget', 1);
        if (cut >= 0.25) mdone('xray-ct-budget', { stars: cut >= 0.6 ? 3 : cut >= 0.4 ? 2 : 1, value: +dl.toFixed(0), unit: 'mGy cm', note: 'Down ' + f1(100 * cut, 0) + ' % at ' + f1(P.mas / P.pitch, 0) + ' effective mAs' });
      }
      said = ('CTDI phantom, ' + ph.name + ': centre ' + f1(mc, 1) + ' milligray, periphery ' + f1(mp, 1) + ' milligray.');
      st.redraw(); renderOwn();
    }
    calc();
    return { destroy: () => destroyT(T), calc: calc, scanNow: scanNow };
  }

  // ====================================================================================================== the view
  const ABOUT = {
    tube: ['The tube model: the radiation yield of the target comes from the engine’s collision and radiative stopping powers for tungsten; the shape of the tungsten spectrum is the model on the kilovoltage page (BL.kv.spectrum) with the anode angle, which sets the path through the target. Ripple averages six potentials between the peak and the lowest value. Molybdenum, rhodium and silver spectra are a Kramers continuum scaled by Z, with self-absorption in the target and K lines of strength 16 (E0 / E_K − 1)^1.63 relative to the continuum, the convention of the CT page. K line energies are rounded handbook values.',
      'Half-value layers use the kilovoltage page’s function (air-kerma weighted, narrow beam). The heel effect changes the path through the target for each direction, using the same spectrum model at each angle, and at the receptor adds the inverse-square law and the tilt of the receptor.', 'Attenuation and absorption coefficients are the NIST tables (engine; molybdenum, rhodium and silver read from the NIST pages on 1 December 2026).'],
    radio: ['Primary photons are attenuated through three slab layers (soft tissue, bone, lung) with the NIST tables. The scatter-to-primary ratio is an empirical shape of this program: it grows with the square of the mass thickness and saturates with field area, and an air gap reduces it as the inverse square of the distance from a source 30 cm behind the exit surface (an assumption).',
      'A grid passes the primary radiation that runs along the interspaces (a share D/(D + t)) and scattered photons only within an angle set by the grid ratio. The Bucky factor is (1 + SPR) / (T_p + T_s SPR) and the contrast improvement factor is T_p times the Bucky factor. Cut-off comes from the mismatch between the strip direction and the ray: x (1/d − 1/f0) plus decentring and tilt.',
      'Noise comes from the number of photons absorbed per pixel, the absorption efficiency of the layer (NIST) and an information factor typical for the technology, plus an electronic noise given as an equivalent kerma. Exposure index and deviation index are this program’s formulas in the manner of the exposure-index standards (EI proportional to detector air kerma; DI = 10 log10 of EI over the target): the standard itself was not read for this page, and vendor indices differ in scale and definition.'],
    fluoro: ['The automatic dose rate control keeps a fixed air kerma per second at the receptor. For each patient thickness it picks the kV from a fixed curve and sets the tube current to reach the receptor kerma (raising the kV if the current limit is reached). The reference point air kerma is then the tube output at 60 cm. Image intensifiers lose light when magnified, so their rate rises as the inverse square of the field of view; for a flat panel this program holds the receptor kerma constant.',
      'The skin map adds, for every projection, a rectangle of dose on the surface of an elliptical torso (the beam direction fixes the thickness and so the dose rate), with softened edges. Skin dose = air kerma at the reference point × (60 cm / source to skin distance)² × table attenuation × backscatter factor (1.35, typical). It is air kerma with backscatter; the absorbed dose in the skin is about 6% higher. It is the quantity of a simple peak skin dose estimate, with the weaknesses of one.',
      'Scatter at 1 m is taken as 1 in 1000 of the incident air kerma for a 400 cm² field at 90° (typical order, for teaching); the apron transmission is computed from the NIST data for lead, for the beam after 5 cm of tissue, scattered once through 90°, which lowers the energy of each photon, and after 5 cm more.'],
    mammo: ['The spectrum is built as on the Tube tab (anode, 0.8 mm beryllium window, filter, 2 mm compression paddle of PMMA). The mean glandular dose is the incident air kerma times DgN, and DgN is computed here: the energy fluence of the primary beam averaged through the breast, times the energy-absorption coefficient of glandular tissue, divided by the incident air kerma. Published tables of conversion factors for breast composition and thickness (the usual method of protocols) were not read for this page, so the numbers are this program’s, not a protocol’s.',
      'Adipose and a 50 % breast mixture come from the NIST ICRU 44 tables; glandular tissue is two times the breast values minus adipose, a linear extrapolation that assumes the breast row is 50 % glandular by mass. Scatter inside the breast is added, if you run it, from the engine’s dose in a water slab divided by the primary dose in the same slab.'],
    ct: ['The dose in the phantom per unit air kerma in free air was computed with this program’s Monte Carlo engine for eight photon energies in the 16 cm and 32 cm PMMA cylinders (a parallel beam, wide along z, no bow-tie, dose averaged over all view directions; coherent scattering removed from the PMMA table). The beam spectrum weights these values; the result is then scaled to the typical CTDIvol of the CT simulator at 120 kV, 100 mAs and pitch 1 (see the limits above). A 100 mm chamber collects the primary beam and a part of the scatter, which is modelled as an exponential tail of 30 mm (head) or 50 mm (body) decay length (an assumption of this program).',
      'CTDIw = CTDIc / 3 + 2 CTDIp / 3; CTDIvol = CTDIw / pitch; DLP = CTDIvol × length. The size-specific dose estimate multiplies CTDIvol by the factor of AAPM Report 204 (Table 1A, effective diameter, 32 cm phantom). The water-equivalent diameter is taken from a CT simulator image as 2 √(A_w / π), with A_w the sum over the body of (HU / 1000 + 1) times the pixel area; the factors of AAPM Report 220, which are given for this diameter, were not read for this page. The effective dose estimate is k × DLP with the adult k factors of AAPM Report 96, Table 3.'],
  };
  const BUILD = { tube: tubeTab, radio: radioTab, fluoro: fluoroTab, mammo: mammoTab, ct: ctPage };
  let rootEl = null;
  // One frame for each part of the lab, with the same head and the same row of topics; arg is the set-up of the address (none when a
  // topic is picked). The part is built afresh, so the focus goes back to the control it was on.
  function build(arg) {
    const at = document.activeElement && rootEl && rootEl.contains(document.activeElement) ? document.activeElement.id : '';
    if (cur) { cur.destroy(); cur = null; }
    BL.clear(rootEl);
    const items = PRESETS.map(p => ({ id: p.id, title: p.title, group: TABS.find(t => t[0] === p.tab)[1] }));      // every set-up of the lab, by topic
    const wb = ui.workbench({ id: 'xray-' + S.tab, section: 'xray', eyebrow: 'Imaging lab', title: 'X-ray imaging lab', stageTitle: STAGE[S.tab], purpose: PURPOSE[S.tab], presets: { view: 'xray', items: items, current: S.preset }, limits: LIMITS[S.tab], about: ABOUT[S.tab].map(t => h('p', { text: t })) });
    // a set-up is applied when it is picked or first opened. Going back to it finds the values the trainee left, unless this part has
    // held another set-up since
    const q = arg && PRESETS.find(x => x.id === arg);
    if (q && !wb.setup(arg, () => loadPreset(q)) && S.held[q.tab] !== q.id) loadPreset(q);
    BL.calmL2.setup(wb, { fold: true, announce: true });
    rootEl.appendChild(wb.root);
    wb.topics(ui.tabs({ id: 'xray-tabs', label: 'Topics', items: TABS, value: S.tab, hash: v => 'xray-' + v, onChange: v => switchTab(v) }));
    cur = BUILD[S.tab](wb);
    if (at) { const e = BL.$(at) || BL.$('xray-tabs-' + S.tab); if (e && e.focus) e.focus({ preventScroll: true }); }
    // a set-up opens the groups that hold the controls it sets away from a first visit's values
    const ps = S.preset && PRESETS.find(x => x.id === S.preset);
    if (ps) {
      const base = freshState()[ps.tab], pre = 'xray-' + ({ fluoro: 'fl', mammo: 'mm' }[ps.tab] || ps.tab) + '-', word = { minutes: 'min', filt: 'cu', offset: 'off', fieldX: 'fx', fieldY: 'fy', L: 'len' };
      const ids = Object.keys(ps.set).filter(k => JSON.stringify(ps.set[k]) !== JSON.stringify(base[k])).map(k => pre + (word[k] || k.toLowerCase()));
      setTimeout(() => { if (rootEl) BL.calmL2.reveal([].concat(...ids.map(i => [i, i + '-set'])), { scroll: false }); }, 0);
    }
  }
  function switchTab(tab, force) { if (!force && tab === S.tab && cur) return; S.tab = tab; S.preset = null; build(); }
  function loadPreset(p) {
    S.tab = p.tab; S.preset = p.id; S.held[p.tab] = p.id;
    if (p.tab === 'radio') Object.assign(S.radio, { cu: 0, add: [], inter: 'aluminium', strip: 0.02 });
    Object.assign(S[p.tab], p.set);
    if (p.tab === 'mammo') S.mammo.scatterRun = null;
  }
  BL.addStyle('xray', '.xray-chart { min-width: 0; width: 100%; }\n.xray-lit { height: 100%; min-width: 0; padding: var(--sp-1) var(--sp-1) 0; }\n#xray-fl-lesson, #xray-tube-apparatus { margin: 0; }');
  BL.views.xray = {
    enter(root, arg) {
      if (!BL.kv || !BL.xrayData || !BL.B) { root.appendChild(h('div', { class: 'wrap' }, h('h2', { text: 'X-ray imaging lab' }), ui.callout('warn', 'This page needs the kilovoltage module (kv.js) and its data file (xray_data.js) to be loaded as well.'))); return; }
      const p = PRESETS.find(x => x.id === arg);
      if (p) { S.tab = p.tab; S.preset = p.id; } else if (TABS.some(t => t[0] === arg)) { S.tab = arg; S.preset = null; }
      rootEl = root;
      build(p ? p.id : null);
    },
    leave() { if (cur) { cur.destroy(); cur = null; } rootEl = null; },
  };
  BL.xray.state = S; BL.xray.PRESETS = PRESETS; BL.xray.MISSIONS = MISSIONS;
  BL.xray.presetSet = id => { const p = PRESETS.find(x => x.id === id); return p ? Object.assign({}, p.set) : null; };
  BL.xray.tab = switchTab;
  BL.xray.calc = () => { if (cur) cur.calc(); };
  BL.xray.current = () => cur;
})();
