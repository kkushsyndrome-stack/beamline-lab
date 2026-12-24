/* MR physics lab, part 8: Safety. The quantitative side; the qualitative scenarios stay on the existing page (#imaging-safety).
   Pure functions live under BL.mr.safety (tested in tools/t_mrphys_p4.mjs); the page only calls them. Teaching tool: in practice the site's own
   procedures, the scanner's operating modes and the device's own conditions decide.

   Every limit shown comes from BL.mr.safety.LIMITS (value, unit, citation key, where in the document, how the notes file records it) and is
   written to the page by limitLine(key), so the page and the table cannot differ. The magnet, the calibration of SAR and the example implant
   cards are MODEL or MADE-UP values and are labelled so.

   BL.mr.safety
     Static field: MAGNETS, fieldAt(design, B0, rho, z), axialField, axialGradient (dB/dz), axialPull(design, B0, z, mode) (T/m for 'saturated',
       T2/m for 'unsaturated' as d(B^2)/dz / 1 T), peakAxial(design, mode) -> m, peakGradient(design, B0), planGradient(design, B0, x, z),
       contourDistance(design, B0, levelT) -> { axial, lateral } m, pullOverWeight(mode, gradientOrB2grad, chi), torqueRel(B, B0, alphaDeg).
     Gradients: dbdt(slew T/m/s, distance mm) T/s, rampTime(G mT/m, slew) ms, eq1(t ms), eq2(t ms), strengthDuration(R, c, t), gradMode(pctOfThreshold),
       maxInBody(slew, halfAxisM).
     RF: shapeFactor(shape), pulseEnergy(flip, dur, shape), sequence(cfg) -> { b1rms, sar, scanTime, ... }, sar(B0, b1rms, size), relativeFactors(...),
       sarMode(sar, region), tempRise(sar W/kg, seconds, c) K, specificAbsorption(sar, minutes) W min/kg, CAL (the teaching calibration).
     Noise: leq(levels, minutes) dB(A), leq1h(levels, minutes), atEar(level, protection, att).
     Cryogen: heliumGas(litres, ratio) m3 (litres of liquid x ratio / 1000), o2Mixed, o2Sealed, o2Layer, o2Level(x).
     Devices: CARDS, implantCheck(card, scan).
     LIMITS, limit(key), fmtLimit(key), limitCite(key).
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const S = BL.mr.safety = BL.mr.safety || {};
  const SEC = 'mrphys', ID = 'mrphys-safety-';
  const PI = Math.PI;
  const mrE = () => BL.mr;
  const U = () => BL.ui;

  BL.addRefs({
    ranzcr2021: { kind: 'report', free: true, cite: 'The Royal Australian and New Zealand College of Radiologists (2021). MRI Safety Guidelines, Version 3.0 (approved 30 September 2021).' },
    fdamr2023: { kind: 'report', free: true, cite: 'US Food and Drug Administration (2023). Testing and Labeling Medical Devices for Safety in the Magnetic Resonance (MR) Environment: guidance issued 10 October 2023 (first issued 20 May 2021).' },
    epflcryo: { kind: 'report', free: true, cite: 'EPFL School of Basic Sciences, Occupational Safety and Health Service. Cryogenics safety leaflet (table "Expansion ratio").' },
  });

  // ================================================================ the table of limits (each row from the notes file, section B, C or F)
  const MH = 'mhra2026', AC = 'acrmrsafety2024', RZ = 'ranzcr2021', EP = 'epflcryo';
  const RD = 'read directly';
  const L = (key, label, value, unit, ref, where, check) => ({ key: key, label: label, value: value, unit: unit, ref: ref, where: where, check: check || RD });
  S.LIMITS = [
    // RF and SAR (MHRA Table A2.3, Sec 3.3.3)
    L('sarWbNormal', 'Whole-body SAR, normal mode (6-minute average)', 2, 'W/kg', MH, 'Table A2.3, Sec 3.3.3', 'page 83 checked'),
    L('sarWbFirst', 'Whole-body SAR, first level (6-minute average)', 4, 'W/kg', MH, 'Table A2.3, Sec 3.3.3', 'page 83 checked'),
    L('sarHead', 'Head SAR with a volume transmit coil, normal and first level', 3.2, 'W/kg', MH, 'Table A2.3', 'page 83 checked'),
    L('sarLocalHeadNormal', 'Local transmit coil, head, normal mode (10 g average)', 10, 'W/kg', MH, 'Table A2.3, Sec 3.3.3', 'page 83 checked'),
    L('sarLocalHeadFirst', 'Local transmit coil, head, first level', 20, 'W/kg', MH, 'Table A2.3', 'page 83 checked'),
    L('sarLocalTrunkNormal', 'Local transmit coil, trunk, normal mode', 10, 'W/kg', MH, 'Table A2.3', 'page 83 checked'),
    L('sarLocalTrunkFirst', 'Local transmit coil, trunk, first level', 20, 'W/kg', MH, 'Table A2.3', 'page 83 checked'),
    L('sarLocalExtNormal', 'Local transmit coil, extremities, normal mode', 20, 'W/kg', MH, 'Table A2.3', 'page 83 checked'),
    L('sarLocalExtFirst', 'Local transmit coil, extremities, first level', 40, 'W/kg', MH, 'Table A2.3', 'page 83 checked'),
    L('sarAvgMin', 'SAR averaging time', 6, 'min', MH, 'Sec 3.3.3, A2.1.7'),
    L('sarShortFactor', 'The 10-second average may not exceed this multiple of the 6-minute limit', 2, '×', MH, 'Sec 3.3.3, A2.1.7'),
    L('sarAmbient', 'Whole-body SAR limits are valid up to an ambient temperature of', 25, '°C', MH, 'Sec 3.3.3, Table A2.4'),
    L('sarAmbientSlope', 'Above that, the first-level SAR is cut by', 0.25, 'W/kg per °C', MH, 'Sec 3.3.3, Table A2.4'),
    L('specAbsNow', 'Specific absorption, indication (not a stop), current IEC', 120, 'W min/kg', MH, 'Sec 3.3.3'),
    L('specAbsOld', 'Specific absorption, older IEC limit', 240, 'W min/kg', MH, 'Sec 3.3.3'),
    L('tempWbNormalIcnirp', 'Whole-body temperature rise, normal mode (Table 3, ICNIRP column)', 0.5, '°C', MH, 'Table 3'),
    L('tempWbFirstIcnirp', 'Whole-body temperature rise, first level (Table 3, ICNIRP column)', 1, '°C', MH, 'Table 3'),
    L('tempWbNormalIec', 'Whole-body temperature rise, normal mode (IEC column)', 0.7, '°C', MH, 'Table A2.6', 'page 85 checked'),
    L('tempWbFirstIec', 'Whole-body temperature rise, first level (IEC column)', 1.3, '°C', MH, 'Table A2.6', 'page 85 checked'),
    L('tempLocalHead', 'Local temperature, head, in normal and first-level mode', 38, '°C', MH, 'Table A2.6', 'page 85 checked'),
    L('tempLocalTrunk', 'Local temperature, trunk, in normal and first-level mode', 39, '°C', MH, 'Table A2.6', 'page 85 checked'),
    L('tempLocalExt', 'Local temperature, extremities, in normal and first-level mode', 40, '°C', MH, 'Table A2.6', 'page 85 checked'),
    // gradients (MHRA Sec 3.3.2, A2.1.5, Table A2.2, Eq 1 and 2)
    L('gradNormalPct', 'Switched gradients, normal mode: percentage of the average perception threshold', 80, '%', MH, 'Table A2.2', 'page 82 checked'),
    L('gradFirstPct', 'Switched gradients, first level: percentage of the average perception threshold', 100, '%', MH, 'Table A2.2', 'page 82 checked'),
    L('gradSecondPct', 'Switched gradients, second-level limit as Sec 3.3.2 states it', 120, '%', MH, 'Sec 3.3.2', 'page 23, text read'),
    L('eq1Rheobase', 'Equation 1 of Annex 2, rheobase term: dB/dt = 20 (1 + 0.36 / t)', 20, 'T/s', MH, 'Equation 1', 'page 82 checked'),
    L('eq1Chronaxie', 'Equation 1 of Annex 2, time constant, with t in ms', 0.36, 'ms', MH, 'Equation 1', 'page 82 checked'),
    L('eq2Rheobase', 'Equation 2, cardiac limit: dB/dt < 20 / sqrt(1 − exp(−t / 3)), first term', 20, 'T/s', MH, 'Equation 2', 'page 82 checked'),
    L('eq2Tau', 'Equation 2, cardiac limit, time constant, with t in ms', 3, 'ms', MH, 'Equation 2', 'page 82 checked'),
    L('transportRate', 'Patient transport into the bore (IEC 2022): the patient sees at most', 3, 'T/s', MH, 'Annex 2', 'page 81 checked'),
    // static field
    L('staticIecNormal', 'Static field, patient, IEC 2022: normal mode up to and including', 3, 'T', MH, 'Table A2.1', 'page 81 checked'),
    L('staticIecFirst', 'Static field, patient, IEC 2022: first level up to', 8, 'T', MH, 'Table A2.1', 'page 81 checked'),
    L('staticIcnirpNormal', 'Static field, patient, ICNIRP 2009: normal up to and including', 4, 'T', MH, 'Table A2.1', 'page 81 checked'),
    L('fringe01', 'Fringe field for equipment interference (RANZCR)', 0.1, 'mT', RZ, 'Sec 5.1 to 5.4'),
    L('fringe05', 'Fringe field line of older texts, UK law (indirect effects) and RANZCR: pacemakers and implants', 0.5, 'mT', MH, 'Sec 4, Tables A2.7 and A2.8, A2.1.3'),
    L('fringe09', 'Fringe field line of IEC 2022 (hazard area) and the ACR manual (MR environment)', 0.9, 'mT', AC, 'Chapter 3; MHRA Sec 4, A2.1.3'),
    L('fringe3', 'Fringe field for projectile risk (RANZCR; UK action level near high-field sources)', 3, 'mT', RZ, 'Sec 5.1 to 5.4; MHRA Table A2.8'),
    // acoustic noise
    L('noiseOffer', 'Offer hearing protection when this level may be exceeded', 80, 'dB(A)', MH, 'Sec 3.3.5, A2.1.6'),
    L('noiseWear', 'Hearing protection should be worn above (assume this unless measured)', 85, 'dB(A)', MH, 'Sec 3.3.5, A2.1.6'),
    L('noiseCeilingA', 'IEC absolute ceiling for normal use, LAeq over one hour', 99, 'dB(A)', MH, 'Sec 3.3.5, A2.1.6'),
    L('noiseCeilingPeak', 'IEC absolute ceiling for normal use, peak', 140, 'dB(C)', MH, 'Sec 3.3.5, A2.1.6'),
    L('noiseDouble', 'Double hearing protection adds at most', '5 to 6', 'dB(A)', MH, 'Sec 3.3.5, A2.1.6'),
    // oxygen and helium
    L('o2Danger', 'Oxygen below this is dangerous', 18, '%', MH, 'A1.1.1, Sec 6.2.6'),
    L('o2Entry', 'Entry is not recommended below', 20, '%', MH, 'A1.1.1, Sec 6.2.6'),
    L('o2Brain', 'Oxygen below this can cause brain damage and death', 10, '%', MH, 'A1.1.1, Sec 6.2.6'),
    L('o2Alarm', 'Example oxygen monitor alarm level', 19.5, '%', MH, 'A1.1.1, Sec 6.2.6'),
    L('heliumLow', 'A conventional magnet holds about (lower end)', 1000, 'litres of liquid helium', MH, 'the section on sealed magnets'),
    L('heliumHigh', 'A conventional magnet holds about (upper end)', 2000, 'litres of liquid helium', MH, 'the section on sealed magnets'),
    L('heliumRatio', 'Helium liquid-to-gas expansion (gas at 1 bar and 15 °C per volume of liquid at 1 bar)', 738, '×', EP, 'table "Expansion ratio"'),
  ];
  S.limit = key => S.LIMITS.find(x => x.key === key) || null;
  const val = key => { const l = S.limit(key); if (!l) throw new Error('No limit called ' + key); return l.value; };
  S.fmtLimit = key => { const l = S.limit(key); return typeof l.value === 'number' ? String(l.value).replace('-', '−') : String(l.value); };
  S.limitCite = key => { const l = S.limit(key); return BL.mrphys.cite(l.ref, l.where + (l.check ? ' (' + l.check + ')' : '')); };

  // ================================================================ the model magnet (a model, not any real scanner)
  // B(s) = B0 / (1 + (s/a)^p)^q with s the "ellipsoidal distance" sqrt(z^2 + (rho / k)^2). The tail falls as s^(-p q): 5 for the shielded design,
  // 3 for the unshielded one. The peak of |dB/dz| and of |d(B^2)/dz| on the axis follow from u^p = (p - 1) / (p q + 1) and (p - 1) / (2 p q + 1).
  S.MAGNETS = {
    shielded: { name: 'Actively shielded model magnet', a: 0.73, p: 4, q: 1.25, k: 0.65 },
    unshielded: { name: 'Unshielded model magnet', a: 0.55, p: 4, q: 0.75, k: 0.65 },
  };
  const MAG = d => S.MAGNETS[d] || S.MAGNETS.shielded;
  S.fieldAt = function (design, B0, rho, z) { const m = MAG(design), s = Math.hypot(z, rho / m.k); return B0 / Math.pow(1 + Math.pow(s / m.a, m.p), m.q); };
  S.axialField = (design, B0, z) => S.fieldAt(design, B0, 0, z);
  S.axialGradient = function (design, B0, z) {                         // dB/dz in T/m (negative for z > 0)
    const m = MAG(design), u = Math.abs(z) / m.a;
    if (u === 0) return 0;
    return -Math.sign(z) * B0 * m.q * m.p * Math.pow(u, m.p - 1) / m.a * Math.pow(1 + Math.pow(u, m.p), -m.q - 1);
  };
  // pull on the axis: 'saturated' goes as |dB/dz| (T/m); 'unsaturated' as |d(B^2)/dz| = 2 B |dB/dz| (T^2/m)
  S.axialPull = function (design, B0, z, mode) { const g = Math.abs(S.axialGradient(design, B0, z)); return mode === 'unsaturated' ? 2 * S.axialField(design, B0, z) * g : g; };
  S.peakAxial = function (design, mode) {
    const m = MAG(design), up = mode === 'unsaturated' ? (m.p - 1) / (2 * m.p * m.q + 1) : (m.p - 1) / (m.p * m.q + 1);
    return m.a * Math.pow(up, 1 / m.p);
  };
  S.peakGradient = (design, B0) => Math.abs(S.axialGradient(design, B0, S.peakAxial(design, 'saturated')));
  S.planGradient = function (design, B0, x, z) {                      // |grad B| in the plan view, T/m
    const m = MAG(design), s = Math.hypot(z, x / m.k);
    if (s === 0) return 0;
    const u = s / m.a, fp = B0 * m.q * m.p * Math.pow(u, m.p - 1) / m.a * Math.pow(1 + Math.pow(u, m.p), -m.q - 1);
    return fp * Math.hypot(z, x / (m.k * m.k)) / s;
  };
  S.contourDistance = function (design, B0, level) {
    const m = MAG(design);
    if (!(level < B0)) return { axial: 0, lateral: 0 };
    const s = m.a * Math.pow(Math.pow(B0 / level, 1 / m.q) - 1, 1 / m.p);
    return { axial: s, lateral: m.k * s };
  };
  // Typical constants for the pull ratio (saturation magnetisation and density of iron). Teaching values, not from the cited documents.
  S.TYP = { Ms: 1.7e6, rho: 7870, g: 9.81, mu0: 4 * PI * 1e-7 };
  S.pullOverWeight = function (mode, grad, chi) {                      // force divided by weight
    const T = S.TYP;
    if (mode === 'unsaturated') return (chi === undefined ? 1 : chi) * grad / (2 * T.mu0 * T.rho * T.g);     // grad = d(B^2)/dz in T^2/m
    return T.Ms * grad / (T.rho * T.g);                                // grad = |dB/dz| in T/m
  };
  S.torqueRel = (B, B0, alphaDeg) => (B / B0) * Math.sin((alphaDeg === undefined ? 90 : alphaDeg) * PI / 180);

  // ================================================================ switched gradients
  S.dbdt = (slew, distMm) => slew * distMm / 1000;                      // T/m/s x m = T/s
  S.rampTime = (G, slew) => G / slew;                                   // mT/m over T/m/s: milliseconds
  S.eq1 = t => val('eq1Rheobase') * (1 + val('eq1Chronaxie') / t);
  S.eq2 = t => val('eq2Rheobase') / Math.sqrt(1 - Math.exp(-t / val('eq2Tau')));
  S.strengthDuration = (R, c, t) => R * (1 + c / t);
  S.gradMode = function (pct) { return pct <= val('gradNormalPct') ? 'normal' : pct <= val('gradFirstPct') ? 'first' : 'second'; };
  S.maxInBody = (slew, halfAxisM) => slew * halfAxisM;

  // ================================================================ RF: pulse energy, B1+rms, SAR
  S.shapeFactor = function (shape) {                                    // (integral of B1^2) tau / (integral of B1)^2 for a unit-duration envelope, >= 1
    if (shape === 'rect' || !shape) return 1;
    const N = 4000, env = t => (shape === 'gauss' ? Math.exp(-18 * t * t) : (Math.abs(t) < 1e-12 ? 1 : Math.sin(PI * 4 * t) / (PI * 4 * t)) * 0.5 * (1 + Math.cos(2 * PI * t)));
    let a = 0, b = 0;
    for (let i = 0; i < N; i++) { const t = -0.5 + (i + 0.5) / N, e = env(t); a += e; b += e * e; }
    return (b / N) / ((a / N) * (a / N));
  };
  S.SHAPES = { rect: 'Rectangular', gauss: 'Gaussian', sinc: 'Windowed sinc' };
  S.pulseEnergy = function (flip, dur, shape) {                         // integral of B1^2 dt in uT^2 ms: shape x (flip / (0.36 GAMMA_BAR))^2 / dur
    const k = flip / (0.36 * mrE().GAMMA_BAR);
    return S.shapeFactor(shape) * k * k / dur;
  };
  // teaching calibration: a reference whole-body condition that gives a stated SAR (not a measurement of any scanner)
  S.CAL = { B0: 1.5, b1rms: 2.0, sar: 1.0, size: 1 };
  S.sar = (B0, b1rms, size) => (S.CAL.sar / (S.CAL.b1rms * S.CAL.b1rms)) * (B0 / S.CAL.B0) * (B0 / S.CAL.B0) * b1rms * b1rms * (size === undefined ? 1 : size) * (size === undefined ? 1 : size);
  // cfg: { B0, kind: 'tse' | 'gre', TR ms, slices, etl, exc (deg), ref (deg), excDur, refDur (ms), shape, size (relative width), lines, nex }
  S.sequence = function (c) {
    const pulses = c.kind === 'gre' ? [{ flip: c.exc, dur: c.excDur, n: c.slices }] : [{ flip: c.exc, dur: c.excDur, n: c.slices }, { flip: c.ref, dur: c.refDur, n: c.slices * c.etl }];
    let E = 0; for (const p of pulses) E += p.n * S.pulseEnergy(p.flip, p.dur, c.shape);
    const b1rms = Math.sqrt(E / c.TR), etl = c.kind === 'gre' ? 1 : c.etl;
    const scanTime = c.TR / 1000 * c.lines * c.nex / etl;
    return { b1rms: b1rms, sar: S.sar(c.B0, b1rms, c.size), scanTime: scanTime, energyPerTR: E, pulses: pulses };
  };
  S.defaultConfig = () => ({ B0: 3, kind: 'tse', TR: 5000, slices: 14, etl: 12, exc: 90, ref: 150, excDur: 2.5, refDur: 3, shape: 'sinc', size: 1, lines: 256, nex: 2 });
  S.relativeFactors = (a, b) => Math.pow(a.B0 / b.B0, 2) * Math.pow(a.flip / b.flip, 2) * (a.duty / b.duty) * Math.pow(a.size / b.size, 2);
  const SAR_LIMITS = {
    whole: ['sarWbNormal', 'sarWbFirst', 'Whole body'], head: ['sarHead', 'sarHead', 'Head, volume transmit coil'],
    lhead: ['sarLocalHeadNormal', 'sarLocalHeadFirst', 'Local transmit coil, head'], ltrunk: ['sarLocalTrunkNormal', 'sarLocalTrunkFirst', 'Local transmit coil, trunk'], lext: ['sarLocalExtNormal', 'sarLocalExtFirst', 'Local transmit coil, extremities'],
  };
  S.SAR_REGIONS = SAR_LIMITS;
  S.sarMode = function (sar, region) { const r = SAR_LIMITS[region || 'whole']; return sar <= val(r[0]) ? 'normal' : sar <= val(r[1]) ? 'first' : 'second'; };
  S.TISSUE_C = 3600;                                                    // typical specific heat of soft tissue, J/(kg K): a teaching value
  S.tempRise = (sar, seconds, c) => sar * seconds / (c || S.TISSUE_C);
  S.specificAbsorption = (sar, minutes) => sar * minutes;

  // ================================================================ acoustic noise
  S.leq = function (levels, minutes) {
    let T = 0, E = 0;
    for (let i = 0; i < levels.length; i++) { T += minutes[i]; E += minutes[i] * Math.pow(10, levels[i] / 10); }
    return T > 0 ? 10 * Math.log10(E / T) : NaN;
  };
  S.leq1h = function (levels, minutes) {
    let E = 0; for (let i = 0; i < levels.length; i++) E += minutes[i] * Math.pow(10, levels[i] / 10);
    return E > 0 ? 10 * Math.log10(E / 60) : NaN;
  };
  S.DOUBLE_ADD = 5;                                                     // the lower end of "at most 5 to 6 dB(A)"
  S.atEar = function (level, protection, att) { return protection === 'none' ? level : protection === 'double' ? level - att - S.DOUBLE_ADD : level - att; };

  // ================================================================ helium and oxygen
  S.heliumGas = (litres, ratio) => litres * ratio / 1000;               // m3
  S.O2_AIR = 0.209;                                                     // typical oxygen fraction of room air
  S.o2Mixed = (VHe, Vroom, x0) => (x0 === undefined ? S.O2_AIR : x0) * Math.exp(-VHe / Vroom);
  S.o2Sealed = (VHe, Vroom, x0) => (x0 === undefined ? S.O2_AIR : x0) / (1 + VHe / Vroom);
  S.o2Layer = function (VHe, Vroom, H, head, x0) {                      // returns { head, mean, layerBottom }
    const x = x0 === undefined ? S.O2_AIR : x0, f = Math.min(1, VHe / Vroom), bottom = H * (1 - f);
    return { head: bottom > head ? x : 0, mean: x * (1 - f), layerBottom: bottom };
  };
  S.o2Level = function (x) {
    const p = 100 * x;
    if (p < val('o2Brain')) return { key: 'brain', text: 'Below ' + val('o2Brain') + ' %: brain damage and death possible', state: 'bad' };
    if (p < val('o2Danger')) return { key: 'danger', text: 'Below ' + val('o2Danger') + ' %: dangerous', state: 'bad' };
    if (p < val('o2Entry')) return { key: 'entry', text: 'Below ' + val('o2Entry') + ' %: entry not recommended', state: 'warn' };
    return { key: 'ok', text: 'At or above ' + val('o2Entry') + ' %', state: 'good' };
  };

  // ================================================================ device conditions: made-up example cards
  S.CARDS = [
    { id: 'A', name: 'Example implant A', fields: [1.5], maxGradient: 3.0, maxSar: 2.0, maxB1rms: 2.8 },
    { id: 'B', name: 'Example implant B', fields: [3], maxGradient: 5.0, maxSar: 2.0, maxB1rms: 2.8 },
    { id: 'C', name: 'Example implant C', fields: [1.5, 3], maxGradient: 2.0, maxSar: 2.0, maxB1rms: 2.8 },
    { id: 'D', name: 'Example implant D', fields: [1.5, 3], maxGradient: 5.0, maxSar: 1.0, maxB1rms: 2.8 },
    { id: 'E', name: 'Example implant E', fields: [1.5, 3], maxGradient: 5.0, maxSar: 2.0, maxB1rms: 1.5 },
  ];
  S.CHECKS = [['b0', 'Static field strength'], ['gradient', 'Spatial field gradient'], ['sar', 'Whole-body SAR'], ['b1', 'B1+rms']];
  S.implantCheck = function (card, scan) {
    const checks = [
      { key: 'b0', label: 'Static field strength', pass: card.fields.some(f => Math.abs(f - scan.B0) < 0.05), scan: scan.B0, limit: card.fields.join(' or '), unit: 'T' },
      { key: 'gradient', label: 'Spatial field gradient', pass: scan.gradient <= card.maxGradient, scan: scan.gradient, limit: card.maxGradient, unit: 'T/m' },
      { key: 'sar', label: 'Whole-body SAR', pass: scan.sar <= card.maxSar, scan: scan.sar, limit: card.maxSar, unit: 'W/kg' },
      { key: 'b1', label: 'B1+rms', pass: scan.b1rms <= card.maxB1rms, scan: scan.b1rms, limit: card.maxB1rms, unit: 'µT' },
    ];
    const failing = checks.filter(c => !c.pass).map(c => c.key);
    return { ok: failing.length === 0, checks: checks, failing: failing, verdict: failing.length ? 'May not be scanned under these conditions' : 'May be scanned under these conditions' };
  };

  // ================================================================ the page
  const fx = (v, d) => fmt.fix(v, d === undefined ? 2 : d);
  const css = BL.css;
  // one line for a limit: value and unit, its label, and the citation beside it
  function limitLine(key) {
    const l = S.limit(key), M = BL.mrphys;
    return h('li', { id: ID + 'limit-' + key, 'data-limit': key }, h('span', { class: 'mrphys-lim-v', text: S.fmtLimit(key) + ' ' + l.unit + ' ' }), l.label + '. ', M.cite(l.ref, l.where + (l.check ? ', ' + l.check : '')));
  }
  const limitList = (keys, id) => h('ul', { class: 'mrphys-lims', id: id || null }, keys.map(limitLine));
  function teachNote(id) {
    const c = U().callout('note', [h('span', null, 'A teaching tool. In practice the site’s own procedures, the scanner’s operating modes and each device’s own conditions decide. The magnet, the SAR calibration and the implant cards here are models or made-up examples. Qualitative scenarios are on the '), h('a', { href: '#imaging-safety', id: ID + 'link-scenarios', text: 'MR safety scenarios page' }), h('span', null, '.')], { title: 'Not a policy', id: id || ID + 'teach-note' });
    return c;
  }
  function predictBox(id, prompt, unit, tol, format, actual, after, rel) {
    const ui = U(), p = ui.predict({ id: id, prompt: prompt, unit: unit, tolerance: tol, relative: !!rel, format: format });
    const btn = ui.button({ id: id + '-reveal', label: 'Show the answer', icon: 'eye', onClick: () => { const a = actual(); p.reveal(a); if (after) after(a); } });
    return { p: p, btn: btn, el: h('div', { class: 'mrphys-stack' }, p.el, btn) };
  }
  const panel = (title, body, id, span) => U().panel(title, body, { id: id, span: span });
  const more = (title, els, open) => U().group(title, els, { collapsible: true, open: open !== false });
  const stateOf = m => ({ normal: ['good', 'Normal mode'], first: ['warn', 'First level'], second: ['bad', 'Second level'] })[m];

  // ---------------------------------------------------------------- set-up 1: static field, pull, zones, helium
  function buildField(wb, ctx) {
    const ui = U(), M = BL.mrphys, St = ctx.keep({ design: 'shielded', B0: 1.5, probe: 0.2, mode: 'saturated', chi: 1, roomL: 6, roomW: 4.5, roomH: 3, map: 'mag', marks: 0, found: {}, shown: false, he: { litres: 1500, ratio: val('heliumRatio'), frac: 5, model: 'mixed' } });
    S.state = St;
    const canvas = h('canvas', { class: 'mrphys-canvas', id: ID + 'plan-canvas' }), pullChart = M.chart(ctx, ID + 'chart-pull');
    M.panes(wb, [{ id: 'plan', title: 'Plan of the magnet and its room', short: 'Plan', el: canvas, caption: 'Dashed box: the scanner room (zone IV). Lines: 0.1, 0.5, 0.9 and 3 mT.' }, { id: 'pull', title: 'Pull along the bore', short: 'Pull', chart: pullChart }]);
    wb.trace({ chart: pullChart });
    const cmap = ui.colormap('dose'), YH = 8;                    // the plan reaches YH metres to each side of the bore
    let grid = null, stage = null, gridKey = '';
    // the pull curve and the place of its peak are shown in full for an object once the prediction has been revealed or that peak found
    const known = m => St.shown || !!St.found[m];
    const lines = () => ['fringe01', 'fringe05', 'fringe09', 'fringe3'].map((k, i) => ({ key: k, mT: val(k), color: ['--ss3', '--ss2', '--ss1', '--ss4'][i], dash: [[2, 3], [], [6, 3], [10, 3, 2, 3]][i] }));
    function makeGrid() {
      const nz = 91, nx = 81, dz = 0.2, dx = 0.2, v = new Float32Array(nz * nx);
      let mx = 0;
      for (let j = 0; j < nx; j++) for (let i = 0; i < nz; i++) {
        const z = -9 + i * dz, x = -YH + j * dx; let q;
        if (St.map === 'mag') q = Math.log10(Math.max(1e-3, S.fieldAt(St.design, St.B0, x, z) * 1e3));
        else { const g = S.planGradient(St.design, St.B0, x, z); q = St.map === 'sat' ? g : 2 * S.fieldAt(St.design, St.B0, x, z) * g; if (!(Math.abs(z) < 1.1 && Math.abs(x) < 1.1)) mx = Math.max(mx, q); }
        v[j * nz + i] = q;
      }
      grid = { nx: nz, ny: nx, x0: -9, y0: -YH, dx: dz, dy: dx, v: v, max: mx };
    }
    function draw(c, s) {
      if (!grid) return;
      const ink = css('--screen-ink'), dim = css('--screen-dim'), hot = css('--screen-accent');
      const lo = St.map === 'mag' ? -1 : 0, hi = St.map === 'mag' ? Math.log10(St.B0 * 1e3) : grid.max || 1;
      s.image(grid, cmap, { min: lo, max: hi, alpha: 0.9, smooth: true });
      const L = lines(), g2 = { nx: grid.nx, ny: grid.ny, x0: grid.x0, y0: grid.y0, dx: grid.dx, dy: grid.dy, v: grid.fieldV || (grid.fieldV = (function () { const f = new Float32Array(grid.v.length); for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) f[j * grid.nx + i] = S.fieldAt(St.design, St.B0, grid.y0 + j * grid.dy, grid.x0 + i * grid.dx) * 1e3; return f; })()) };
      const named = [];                                           // where the names of the lines stand already
      for (const l of L) {
        const segs = ui.contour(g2, l.mT);
        c.save(); c.strokeStyle = css(l.color); c.lineWidth = 2; c.setLineDash(l.dash); c.beginPath();
        for (const q of segs) { const a = s.toScreen(q[0], q[1]), b = s.toScreen(q[2], q[3]); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
        c.stroke(); c.restore();
        // each line is named at its own bearing on the right, so nested lines do not write over each other
        const th = [55, 20, -20, -100][L.indexOf(l)] * PI / 180; let at = null, best = 0.12;
        for (const q of segs) { const e = Math.abs(Math.atan2(q[1], q[0]) - th); if (e < best) { best = e; at = q; } }
        if (at) {
          // above or below its line, whichever keeps the words off the dashed walls of the room
          const p = s.toScreen(at[0], at[1]), t = ui.px(12), walls = [St.roomW / 2, -St.roomW / 2].map(y => s.toScreen(0, y)[1]), free = y => walls.every(w => w < y - t - 3 || w > y + 5), up = p[1] - 5, dn = p[1] + t + 3;
          // on a small screen a name that would lie on another is left out: the caption and the table give the lines too
          const y = th > 0 ? (free(up) ? up : dn) : free(dn) ? dn : up, wd = t * 3.6, pr = s.toScreen(St.probe, 0);
          const hits = named.concat([[pr[0] + 8, pr[1] + t + 4]]).some(q => Math.abs(q[0] - p[0] - 6) < wd && Math.abs(q[1] - y) < t);
          if (!hits) { named.push([p[0] + 6, y]); s.text(l.mT + ' mT', p[0] + 6, y, { color: ink, halo: true, weight: 600 }); }
        }
      }
      // magnet housing, bore and the scanner room (zone IV)
      const a = s.toScreen(-0.9, 0.95), b = s.toScreen(0.9, -0.95), bo1 = s.toScreen(-0.9, 0.35), bo2 = s.toScreen(0.9, -0.35);
      c.save(); c.fillStyle = css('--screen-2'); c.strokeStyle = ink; c.lineWidth = 1.5; c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      c.fillStyle = css('--screen'); c.fillRect(bo1[0], bo1[1], bo2[0] - bo1[0], bo2[1] - bo1[1]); c.restore();
      const r1 = s.toScreen(-St.roomL / 2, St.roomW / 2), r2 = s.toScreen(St.roomL / 2, -St.roomW / 2);
      c.save(); c.strokeStyle = ink; c.lineWidth = 1.5; c.setLineDash([8, 5]); c.strokeRect(r1[0], r1[1], r2[0] - r1[0], r2[1] - r1[1]); c.restore();
      s.text('Zone IV: scanner room', (r1[0] + r2[0]) / 2, r1[1] - 6, { color: ink, align: 'center' });
      s.text('Magnet', (a[0] + b[0]) / 2, a[1] - 5, { align: 'center', color: dim });
      const pp = s.toScreen(St.probe, 0);
      M.outline(c, k => k.arc(pp[0], pp[1], 4, 0, 2 * PI), { width: 3 });
      s.text('Probe', pp[0] + 8, pp[1] + ui.px(12) + 4, { color: hot });
      const o = s.toScreen(-8, -YH), x1 = s.toScreen(8, -YH)[0];
      s.axis({ edge: 'bottom', from: -8, to: 8, step: 2, box: { x: o[0], y: o[1], w: x1 - o[0], h: 0 }, label: 'Along the bore', unit: 'm', color: dim });
      M.mapBar(s, cmap, { min: lo, max: hi, ticks: [lo, hi], label: St.map === 'mag' ? 'log10 of B in mT' : St.map === 'sat' ? '|dB/dz|, T/m' : 'd(B²)/dz, T²/m' });
    }
    function describe() {
      const d5 = S.contourDistance(St.design, St.B0, val('fringe05') / 1e3).axial, d9 = S.contourDistance(St.design, St.B0, val('fringe09') / 1e3).axial;
      return ('The ' + S.MAGNETS[St.design].name.toLowerCase() + ' at ' + St.B0 + ' tesla. The 0.5 millitesla line is ' + fx(d5, 1) + ' metres from the isocentre along the bore and the 0.9 millitesla line is ' + fx(d9, 1) + ' metres. The probe is ' + fx(St.probe, 2) + ' metres along the bore.');
    }
    stage = ctx.own(ui.stage(canvas, { world: { x0: -9, x1: 9, y0: -YH, y1: YH }, yUp: true, zoom: false, aspect: 0.9, minH: 200, maxH: 760, pad: M.mapPad({ b: () => ui.px(30) + 14 }), label: 'Plan view of the fringe field', describe: describe, draw: draw }));
    const tiles = {
      b: ui.tile({ id: ID + 'tile-b', label: 'Field at the probe', unit: 'mT', sub: 'the same in tesla' }),
      g: ui.tile({ id: ID + 'tile-g', label: M.sym('Gradient {dB/dz} at the probe'), unit: 'T/m', sub: 'how fast the field changes along the bore' }),
      pull: ui.tile({ id: ID + 'tile-pull', label: 'Pull on the object at the probe', unit: '× its weight', sub: '' }),
      rel: ui.tile({ id: ID + 'tile-rel', label: 'Pull relative to its peak on the axis', unit: '%', sub: '100 % where the pull peaks' }),
      torque: ui.tile({ id: ID + 'tile-torque', label: 'Torque on a long saturated object', unit: '% of its value at the isocentre', sub: 'lengthwise across the field' }),
      peak: ui.tile({ id: ID + 'tile-peak', label: 'Pull peaks on the axis at', unit: 'm' }),
      d05: ui.tile({ id: ID + 'tile-d05', label: M.sym('{0.5 mT} line, on the axis'), unit: 'm' }),
      d09: ui.tile({ id: ID + 'tile-d09', label: M.sym('{0.9 mT} line, on the axis'), unit: 'm' }),
      room: ui.tile({ id: ID + 'tile-room', label: M.sym('Is the {0.5 mT} line inside the room?') }),
    };
    function update() {
      const gk = [St.design, St.B0, St.map].join('|'); if (gk !== gridKey) { makeGrid(); gridKey = gk; }
      const z = St.probe, B = S.axialField(St.design, St.B0, z), g = Math.abs(S.axialGradient(St.design, St.B0, z)), pk = S.peakAxial(St.design, St.mode), pv = S.axialPull(St.design, St.B0, z, St.mode), pvPeak = S.axialPull(St.design, St.B0, pk, St.mode);
      tiles.b.update({ value: B * 1e3, sub: fx(B, 3) + ' T' }); tiles.g.update({ value: g });
      const ratio = St.mode === 'saturated' ? S.pullOverWeight('saturated', g) : S.pullOverWeight('unsaturated', 2 * B * g, St.chi);
      tiles.pull.update({ value: ratio, sub: St.mode === 'saturated' ? 'typical iron-like object, saturated' : 'susceptibility ' + St.chi + ' (typical dial), not saturated' });
      tiles.rel.update({ value: 100 * pv / pvPeak }); tiles.torque.update({ value: 100 * S.torqueRel(B, St.B0, 90) });
      tiles.peak.update({ value: known(St.mode) ? pk : null, sub: !known(St.mode) ? (St.mode === 'saturated' ? 'predict first, then show it' : 'find it with the probe, then mark it') : St.mode === 'saturated' ? 'where |dB/dz| peaks' : 'where d(B²)/dz peaks, closer to the isocentre' });
      const c5 = S.contourDistance(St.design, St.B0, val('fringe05') / 1e3), c9 = S.contourDistance(St.design, St.B0, val('fringe09') / 1e3);
      tiles.d05.update({ value: c5.axial, sub: 'sideways ' + fx(c5.lateral, 1) + ' m' }); tiles.d09.update({ value: c9.axial, sub: 'sideways ' + fx(c9.lateral, 1) + ' m' });
      const inside = c5.axial <= St.roomL / 2 && c5.lateral <= St.roomW / 2;
      tiles.room.update({ value: inside ? 'Yes' : 'No', state: inside ? 'good' : 'warn', stateLabel: inside ? 'Contained' : 'Reaches outside', sub: 'axial ' + fx(c5.axial, 1) + ' m against ' + fx(St.roomL / 2, 1) + ' m, sideways ' + fx(c5.lateral, 1) + ' m against ' + fx(St.roomW / 2, 1) + ' m' });
      const zs = []; for (let i = 0; i <= 60; i++) zs.push(i * 0.05);
      const nrm = m => { const mx = S.axialPull(St.design, St.B0, S.peakAxial(St.design, m), m); return (known(m) ? zs : zs.filter(q => q < z - 1e-9).concat([z])).map(q => [q, 100 * S.axialPull(St.design, St.B0, q, m) / mx]); };
      pullChart.set({ x: { label: 'Distance from the isocentre along the bore', unit: 'm', min: 0, max: 3 }, y: { label: 'Pull, % of its own peak', min: 0, max: 105 }, series: [{ name: 'Saturated object, pull ∝ dB/dz', color: '--s1', pts: nrm('saturated') }, { name: 'Unsaturated object, pull ∝ d(B²)/dz', color: '--s2', dash: [5, 3], pts: nrm('unsaturated') }],
        marks: [{ x: z, label: 'probe' }], label: 'Pull along the bore axis for a saturated and an unsaturated object, each as a percentage of its own peak. Both are zero at the isocentre.' + (known('saturated') && known('unsaturated') ? '' : ' A curve is drawn as far as the probe until its peak has been found or shown.') });
      wb.status('The pull on ' + (St.mode === 'saturated' ? 'a saturated' : 'an unsaturated') + ' object ' + fx(z, 2) + ' m from the isocentre is ' + fx(100 * pv / pvPeak, 0) + ' % of its peak on the axis.');
      stage.redraw();
    }
    function mark() {
      St.marks++;
      const hit = Math.abs(St.probe - S.peakAxial(St.design, St.mode)) <= 0.06;
      const MS = 'mrphys-safety-pull';
      if (hit) { St.found[St.mode] = true; update(); }
      markMsg.textContent = hit ? 'Yes: the pull peaks here for a ' + St.mode + ' object (' + fx(S.peakAxial(St.design, St.mode), 2) + ' m).' : 'Not quite: the pull here is ' + fx(100 * S.axialPull(St.design, St.B0, St.probe, St.mode) / S.axialPull(St.design, St.B0, S.peakAxial(St.design, St.mode), St.mode), 0) + ' % of the peak. Try a different distance.'; ui.announce(markMsg.textContent); wb.status(markMsg.textContent);
      if (hit) {
        BL.missions.step(MS, St.mode === 'saturated' ? 0 : 1);
        const n = Object.keys(St.found).length; BL.missions.progress(MS, n / 2, n + ' of 2 peaks');
        if (n === 2) BL.missions.complete(MS, { stars: St.marks <= 3 ? 3 : St.marks <= 5 ? 2 : 1, value: St.marks, unit: 'marks', note: 'both peaks found' });
      }
    }
    const markMsg = h('p', { id: ID + 'mark-msg', class: 'mrphys-text' });
    const ctl = {
      design: ui.seg({ id: ID + 'design', label: 'Model magnet', items: [['shielded', 'Actively shielded'], ['unshielded', 'Unshielded']], value: St.design, onChange: v => { St.design = v; update(); } }),
      B0: ui.seg({ id: ID + 'b0', label: 'Field strength', items: [[1.5, '1.5 T'], [3, '3 T']], value: St.B0, onChange: v => { St.B0 = +v; update(); } }),
      probe: ui.slider({ id: ID + 'probe', label: 'Probe distance from the isocentre, along the bore', unit: 'm', min: 0, max: 3, step: 0.01, value: St.probe, onChange: v => { St.probe = v; update(); } }),
      mode: ui.seg({ id: ID + 'mode', label: 'Object', items: [['saturated', 'Saturated'], ['unsaturated', 'Unsaturated']], value: St.mode, onChange: v => { St.mode = v; update(); } }),
      chi: ui.slider({ id: ID + 'chi', label: 'Susceptibility of the unsaturated object (teaching dial)', min: 0.01, max: 100, log: true, value: St.chi, onChange: v => { St.chi = v; update(); } }),
      map: ui.seg({ id: ID + 'map', label: 'Map', items: [['mag', 'Field'], ['sat', 'Pull, saturated'], ['unsat', 'Pull, unsaturated']], value: St.map, onChange: v => { St.map = v; update(); } }),
      roomL: ui.slider({ id: ID + 'room-l', label: 'Room length', unit: 'm', min: 3, max: 12, step: 0.5, value: St.roomL, onChange: v => { St.roomL = v; update(); } }),
      roomW: ui.slider({ id: ID + 'room-w', label: 'Room width', unit: 'm', min: 3, max: 8, step: 0.5, value: St.roomW, onChange: v => { St.roomW = v; update(); } }),
      mark: ui.button({ id: ID + 'mark', label: 'The pull peaks here', icon: 'target', onClick: mark }),
    };
    wb.rail.appendChild(ui.group('Probe on the bore axis', [ctl.mode, ctl.probe, ctl.mark, markMsg, ctl.chi]));
    wb.rail.appendChild(more('Magnet', [ctl.design, ctl.B0, ctl.map]));
    wb.rail.appendChild(more('Room (zone IV)', [ctl.roomL, ctl.roomW], false));
    const pb = predictBox(ID + 'pred-peak', 'Before the answer is shown: how far from the isocentre, along the bore, does the pull on a saturated object peak?', 'm', 0.12, v => fx(v, 2), () => S.peakAxial(St.design, 'saturated'), () => { St.shown = true; update(); });
    wb.predictSlot(pb.el);
    for (const k of ['pull', 'rel', 'b', 'g', 'torque', 'peak', 'd05', 'd09', 'room']) wb.tiles.appendChild(tiles[k]);
    M.strip(wb, tiles.pull);
    wb.panels.appendChild(panel('What the pull is worked out from', [h('p', { class: 'mrphys-text', id: ID + 'pull-note' }, 'The magnet is a smooth model with a flat centre and a fall-off at each end, not a real scanner. Pull over weight uses typical iron values (saturation magnetisation 1.7 × 10⁶ A/m, density 7,870 kg/m³); the susceptibility of the unsaturated object is a teaching dial. Torque is shown for a long saturated object lying across the field.')], ID + 'pull-panel'));
    wb.panels.appendChild(panel('Fringe-field lines: the documents differ', fringePanel(St), ID + 'fringe-panel'));
    wb.panels.appendChild(panel('Zones', zonesPanel(), ID + 'zones-panel'));
    wb.panels.appendChild(panel('Patient static field, operating modes', limitList(['staticIecNormal', 'staticIecFirst', 'staticIcnirpNormal'], ID + 'static-lims'), ID + 'static-panel'));
    wb.panels.appendChild(panel('If the helium vents into the room', heliumPanel(ctx, St), ID + 'he-panel', 'all'));
    wb.panels.appendChild(teachNote());
    update();
  }
  function fringePanel(St) {
    const ui = U(), rows = [['fringe01', 'RANZCR guideline'], ['fringe05', 'Older texts, UK law (indirect effects) and the RANZCR guideline'], ['fringe09', 'IEC 2022 and the ACR manual 2024'], ['fringe3', 'RANZCR guideline; UK action level for projectile risk']];
    const tb = ui.table({ id: ID + 'fringe-table', columns: [{ key: 'line', label: 'Field line', num: true }, { key: 'src', label: 'Who uses it' }, { key: 'ax', label: 'On the axis in this model (m)', num: true }, { key: 'lat', label: 'Sideways (m)', num: true }],
      rows: rows.map(r => { const d = S.contourDistance(St.design, St.B0, val(r[0]) / 1e3); return { line: S.fmtLimit(r[0]) + ' mT', src: r[1], ax: fx(d.axial, 1), lat: fx(d.lateral, 1) }; }) });
    return [limitList(['fringe01', 'fringe05', 'fringe09', 'fringe3'], ID + 'fringe-lims'), tb,
      h('p', { id: ID + 'fringe-why' }, 'Why the 0.5 mT and 0.9 mT lines differ: the older 0.5 mT line was chosen for pacemakers and other implants and stays in UK law and the RANZCR guideline, while IEC 2022 moved its hazard line to 0.9 mT so that reed-switch and Hall-effect devices that tolerate 1.0 ± 0.1 mT keep a margin. Neither is wrong: use the line your site’s procedure names. Distances in the table are for the model magnet, not a real scanner.')];
  }
  function zonesPanel() {
    const z = [['I', 'Areas freely open to the public, outside the MR facility.'], ['II', 'The interface between public and controlled areas: waiting, preparation and screening.'], ['III', 'A controlled-access area with the operator console and access-controlled doors into zone IV.'], ['IV', 'The scanner room, including the projectile area.']];
    return [h('ul', { class: 'mrphys-lims', id: ID + 'zones' }, z.map(q => h('li', { id: ID + 'zone-' + q[0] }, h('b', { text: 'Zone ' + q[0] + '. ' }), q[1]))),
      h('p', { class: 'mrphys-text' }, 'Zone definitions: ', BL.mrphys.cite('acrmrsafety2024', 'Chapter 3'), '. RANZCR also requires zone III to include every area outside the magnet room where the fringe field exceeds 0.5 mT. ', BL.mrphys.cite('ranzcr2021', 'Sec 5.1 to 5.4')),
      h('p', { class: 'mrphys-text', id: ID + 'labels' }, 'MR Safe: no known hazards in any MR environment (non-conducting, non-metallic, non-magnetic). MR Conditional: shown safe in a defined MR environment under stated conditions. MR Unsafe: unacceptable risk in the MR environment. ', BL.mrphys.cite('fdamr2023', 'definitions'))];
  }
  function heliumPanel(ctx, St) {
    const ui = U(), He = St.he, box = h('div', { id: ID + 'he' });
    const tiles = {
      gas: ui.tile({ id: ID + 'tile-hegas', label: 'Gas from the whole inventory', unit: 'm³' }), rel: ui.tile({ id: ID + 'tile-herel', label: 'Gas released into the room', unit: 'm³' }),
      x: ui.tile({ id: ID + 'tile-o2', label: 'Oxygen fraction left', unit: '%', sub: 'room air has 20.9 %' }), lev: ui.tile({ id: ID + 'tile-o2lev', label: 'Against the oxygen levels', sub: 'the levels are listed below' }),
    };
    const note = h('p', { class: 'mrphys-text', id: ID + 'he-assume' }), lim = limitList(['o2Entry', 'o2Danger', 'o2Brain', 'o2Alarm', 'heliumLow', 'heliumHigh', 'heliumRatio'], ID + 'he-lims');
    function update() {
      const V = St.roomL * St.roomW * St.roomH, gas = S.heliumGas(He.litres, He.ratio), rel = gas * He.frac / 100;
      let x, txt, extra = '';
      if (He.model === 'mixed') { x = S.o2Mixed(rel, V); txt = 'Assumption: the helium mixes at once with the room air and a vent or leaks let the mixture out as fast as the helium comes in (no pressure rise). Oxygen = 20.9 % × exp(−helium volume ÷ room volume).'; }
      else if (He.model === 'sealed') { x = S.o2Sealed(rel, V); txt = 'Assumption: well mixed in a sealed room with the volumes simply adding (a limit, not a real room: the pressure would rise). Oxygen = 20.9 % ÷ (1 + helium volume ÷ room volume).'; }
      else { const o = S.o2Layer(rel, V, St.roomH, 1.7); x = o.head; txt = 'Assumption: no mixing; the helium floats as a layer under the ceiling and pushes the air down and out. Oxygen at head height (1.7 m, typical) stays at 20.9 % until the layer reaches it, then is zero; the room average is ' + fx(100 * o.mean, 1) + ' %. The layer’s lower surface is at ' + fx(o.layerBottom, 2) + ' m.'; }
      note.textContent = txt + ' Room air oxygen 20.9 % is a typical value. Room volume ' + fx(V, 0) + ' m³ (' + St.roomL + ' × ' + St.roomW + ' × ' + St.roomH + ' m).';
      tiles.gas.update({ value: gas, sub: He.litres + ' litres × ' + He.ratio }); tiles.rel.update({ value: rel, sub: fx(rel / V, 1) + ' room volumes' });
      const lev = S.o2Level(x); tiles.x.update({ value: 100 * x, state: lev.state, stateLabel: lev.state === 'good' ? 'Above 20 %' : lev.state === 'warn' ? 'Below 20 %' : 'Dangerous' }); tiles.lev.update({ value: lev.text });
    }
    const ctls = [
      ui.slider({ id: ID + 'he-litres', label: 'Liquid helium in the magnet', unit: 'litres', min: 100, max: 2500, step: 50, value: He.litres, onChange: v => { He.litres = v; update(); } }),
      ui.number({ id: ID + 'he-ratio', label: 'Expansion ratio, gas to liquid', min: 500, max: 1000, step: 1, value: He.ratio, onChange: v => { He.ratio = v; update(); } }),
      ui.slider({ id: ID + 'he-frac', label: 'Share of the gas that reaches the room', unit: '%', min: 0.1, max: 100, log: true, value: He.frac, onChange: v => { He.frac = v; update(); } }),
      ui.slider({ id: ID + 'he-height', label: 'Room height', unit: 'm', min: 2.4, max: 4.5, step: 0.1, value: St.roomH, onChange: v => { St.roomH = v; update(); } }),
      ui.seg({ id: ID + 'he-model', label: 'Mixing assumption', items: [['mixed', 'Mixed, room vented'], ['layer', 'Layer at the ceiling'], ['sealed', 'Mixed, sealed (limit)']], value: He.model, onChange: v => { He.model = v; update(); } }),
    ];
    const pb = predictBox(ID + 'pred-he', 'Before the answer is shown: how many cubic metres of gas do the litres of liquid helium set above make?', 'm³', 0.1, v => fx(v, 0), () => S.heliumGas(He.litres, He.ratio), null, true);
    box.appendChild(h('div', { class: 'mrphys-two' }, h('div', { class: 'mrphys-fields' }, ctls, pb.el), h('div', { class: 'mrphys-fields' }, ui.tiles([tiles.gas, tiles.rel, tiles.x, tiles.lev]), note,
      h('p', { id: ID + 'he-ratio-note', class: 'mrphys-text' }, 'The expansion ratio depends on the temperature chosen for the gas: other sources quote about 750. The default is the 738 of the cryogenics leaflet cited below. The room and its ventilation (and the quench pipe that vents outdoors) decide the real answer; these three assumptions bracket it.'), lim)));
    update();
    return box;
  }

  // ---------------------------------------------------------------- set-up 2: switched gradients and noise
  function buildGradient(wb, ctx) {
    const ui = U(), M = BL.mrphys;
    const St = ctx.keep({ slew: 200, G: 40, dist: 250, axis: 'x', pct: 70, R: val('eq1Rheobase'), c: val('eq1Chronaxie'), prot: 'none', att: 20, peak: 120, seg: [[78, 5], [95, 10], [105, 15]] });
    S.state = St;
    const canvas = h('canvas', { class: 'mrphys-canvas', id: ID + 'body-canvas' }), chart = M.chart(ctx, ID + 'chart-sd');
    M.panes(wb, [{ id: 'body', title: 'dB/dt across a body section', short: 'Body', el: canvas, caption: 'The dot is the chosen point. dB/dt grows in proportion to the distance from the isocentre.' }, { id: 'sd', title: 'Strength and duration', short: 'Curve', chart: chart }]);
    wb.trace({ chart: chart });
    const cmap = ui.colormap('dose'), HALF = { x: 0.2, y: 0.12 };
    function draw(c, s) {
      const ink = css('--screen-ink'), dim = css('--screen-dim'), max = Math.max(1e-6, S.dbdt(St.slew, 500));
      const n = 40, g = { nx: n, ny: n, x0: -0.5 + 0.5 / n, y0: -0.5 + 0.5 / n, dx: 1 / n, dy: 1 / n, v: new Float32Array(n * n) };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = g.x0 + i * g.dx, y = g.y0 + j * g.dy; g.v[j * n + i] = S.dbdt(St.slew, 1000 * Math.abs(St.axis === 'x' ? x : y)); }
      s.image(g, cmap, { min: 0, max: max, alpha: 0.9, smooth: true });
      const o = s.toScreen(0, 0), rx = s.len(HALF.x), ry = s.len(HALF.y);
      c.save(); c.strokeStyle = ink; c.lineWidth = 2; c.setLineDash([]); c.beginPath(); c.ellipse(o[0], o[1], rx, ry, 0, 0, 2 * PI); c.stroke();
      c.strokeStyle = dim; c.lineWidth = 1; c.beginPath(); c.arc(o[0], o[1], s.len(0.35), 0, 2 * PI); c.stroke();
      const p = s.toScreen(St.axis === 'x' ? St.dist / 1000 : 0, St.axis === 'y' ? St.dist / 1000 : 0); c.restore(); M.outline(c, k => k.arc(p[0], p[1], 4, 0, 2 * PI), { width: 3 });
      s.text('Body section (typical size)', o[0], o[1] + 4, { align: 'center', color: ink });
      s.text('Bore', o[0] + s.len(0.35) * 0.72, o[1] - s.len(0.35) * 0.72 - 4, { color: dim });
      M.mapBar(s, cmap, { min: 0, max: max, label: 'dB/dt, T/s' });
    }
    const stage = ctx.own(ui.stage(canvas, { world: { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 }, yUp: true, zoom: false, aspect: 0.95, minH: 200, maxH: 760, pad: M.mapPad(), label: 'dB/dt across a body section', describe: () => fx(S.dbdt(St.slew, St.dist), 1) + ' T/s at ' + St.dist + ' mm along the ' + (St.axis === 'x' ? 'left to right' : 'front to back') + ' axis, at a slew rate of ' + St.slew + ' T/m/s.', draw: draw }));
    const tiles = {
      dbdt: ui.tile({ id: ID + 'tile-dbdt', label: M.sym('{dB/dt} at the chosen point'), unit: 'T/s', sub: 'slew rate × distance', help: 'dB/dt = slew rate × distance from the isocentre, for a linear gradient: the field the gradient adds grows in proportion to the distance, so its rate of change does too.' }),
      body: ui.tile({ id: ID + 'tile-body', label: M.sym('Largest {dB/dt} in the body section'), unit: 'T/s', sub: 'at the edge of the body furthest along the gradient axis' }),
      teff: ui.tile({ id: ID + 'tile-teff', label: M.sym('Ramp time, {t = G ÷ slew rate}'), unit: 'ms', sub: 'from zero to full amplitude' }),
      eq1: ui.tile({ id: ID + 'tile-eq1', label: 'Equation 1 at this ramp time', unit: 'T/s', sub: 'dB/dt = 20 (1 + 0.36 / t), t in ms; from the guideline' }),
      ratio: ui.tile({ id: ID + 'tile-ratio', label: M.sym('Your {dB/dt} as a fraction of equation 1'), unit: '%', sub: 'above 100 % is over the curve' }),
      mode: ui.tile({ id: ID + 'tile-mode', label: 'Gradient operating mode', sub: '' }),
    };
    const noiseTiles = { leq: ui.tile({ id: ID + 'tile-leq', label: M.sym('{LAeq} over the protocol'), unit: 'dB(A)', sub: 'the three sequences combined by energy', format: v => fx(v, 1) }), l1h: ui.tile({ id: ID + 'tile-l1h', label: M.sym('{LAeq} over one hour'), unit: 'dB(A)', format: v => fx(v, 1), sub: 'the IEC ceiling is an hour average' }), ear: ui.tile({ id: ID + 'tile-ear', label: 'At the ear with protection', unit: 'dB(A)', format: v => fx(v, 1) }), nstate: ui.tile({ id: ID + 'tile-nstate', label: 'Against the guideline levels' }) };
    function update() {
      const d = S.dbdt(St.slew, St.dist), t = S.rampTime(St.G, St.slew), e1 = S.eq1(t), body = S.maxInBody(St.slew, HALF[St.axis]);
      tiles.dbdt.update({ value: d }); tiles.body.update({ value: body, sub: 'at ' + Math.round(1000 * HALF[St.axis]) + ' mm, a typical half-width' });
      tiles.teff.update({ value: t }); tiles.eq1.update({ value: e1 });
      tiles.ratio.update({ value: 100 * d / e1, state: d > e1 ? 'warn' : '', stateLabel: 'Above the curve' });
      const mode = S.gradMode(St.pct), sw = stateOf(mode);
      tiles.mode.update({ value: sw[1], state: sw[0], stateLabel: sw[1], sub: St.pct + ' % of the average perception threshold' + (mode === 'second' ? ' (see the note on the second level)' : '') });
      const ts = []; for (let i = 0; i <= 40; i++) ts.push(0.05 * Math.pow(100, i / 40));      // 0.05 to 5 ms
      chart.set({ x: { label: 'Effective stimulus duration, t', unit: 'ms', min: 0.05, max: 5, log: true }, y: { label: 'dB/dt', unit: 'T/s', min: 5, max: 500, log: true },
        series: [{ name: 'Equation 1 (guideline)', color: '--s1', pts: ts.map(q => [q, S.eq1(q)]) }, { name: 'Cardiac limit, equation 2', color: '--s2', pts: ts.filter(q => q >= 0.1).map(q => [q, S.eq2(q)]) },
          { name: 'Teaching curve R (1 + c / t)', color: '--s3', dash: [5, 3], pts: ts.map(q => [q, S.strengthDuration(St.R, St.c, q)]) }, { name: 'Your sequence', color: '--s4', markers: true, pts: [[t, d]] }],
        marks: [], label: 'Strength-duration picture: the dB/dt allowed falls with the duration, towards a constant at long durations. Your ramp time and dB/dt are one point.' });
      wb.status('dB/dt is ' + fx(d, 1) + ' T/s at the chosen point, ' + fx(100 * d / e1, 0) + ' % of equation 1 for a ramp of ' + fmt.sig(t, 3) + ' ms.'); stage.redraw();
      noise();
    }
    function noise() {
      const lv = St.seg.map(s => s[0]), mn = St.seg.map(s => s[1]), leq = S.leq(lv, mn), l1 = S.leq1h(lv, mn), ear = S.atEar(l1, St.prot, St.att);
      noiseTiles.leq.update({ value: leq }); noiseTiles.l1h.update({ value: l1 }); noiseTiles.ear.update({ value: ear, sub: St.prot === 'none' ? 'no protection' : St.prot === 'double' ? 'two protectors: second adds ' + S.DOUBLE_ADD + ' dB(A), the lower end of the stated range' : 'one protector, ' + St.att + ' dB(A) (typical)' });
      const w = l1 > val('noiseWear'), o = Math.max(l1, Math.max.apply(null, lv)) > val('noiseOffer');
      noiseTiles.nstate.update({ value: l1 > val('noiseCeilingA') ? 'Above the one-hour ceiling' : w ? 'Above the level to wear protection' : o ? 'Offer protection' : 'Below the offer level', state: l1 > val('noiseCeilingA') ? 'bad' : w ? 'warn' : o ? 'warn' : 'good',
        stateLabel: l1 > val('noiseCeilingA') ? 'Over' : w ? 'Wear' : o ? 'Offer' : 'Below', sub: 'peak ' + St.peak + ' dB(C) against ' + val('noiseCeilingPeak') + ' dB(C)' });
    }
    const sl = (id, label, key, min, max, step, unit, log) => ui.slider({ id: ID + id, label: label, unit: unit, min: min, max: max, step: step, log: !!log, value: St[key], onChange: v => { St[key] = v; update(); } });
    const c = { slew: sl('slew', 'Slew rate', 'slew', 10, 250, 5, 'T/m/s'), G: sl('gamp', 'Gradient amplitude', 'G', 5, 80, 1, 'mT/m'), dist: sl('dist', 'Distance from the isocentre, along the gradient axis', 'dist', 0, 500, 5, 'mm'),
      axis: ui.seg({ id: ID + 'axis', label: 'Switched axis', items: [['x', 'Left–right'], ['y', 'Front–back']], value: St.axis, onChange: v => { St.axis = v; update(); } }),
      pct: sl('pct', 'dB/dt as a share of the average perception threshold (read from the scanner)', 'pct', 0, 140, 1, '%'), R: sl('rheo', 'Teaching curve: rheobase, R (typical)', 'R', 5, 60, 1, 'T/s'), cc: sl('chron', 'Teaching curve: chronaxie, c (typical)', 'c', 0.1, 1.5, 0.02, 'ms') };
    wb.rail.appendChild(ui.group('Gradient', [c.slew, c.G, c.axis, c.dist]));
    wb.rail.appendChild(more('Operating mode', [c.pct, h('p', { class: 'mrphys-text' }, 'The scanner reports how close the sequence is to the perception threshold; the mode follows from that share.')]));
    wb.rail.appendChild(more('Strength-duration curve', [c.R, c.cc, h('p', { class: 'mrphys-text' }, 'The defaults reproduce the numbers of equation 1. Move them to see how a nerve with a different rheobase or chronaxie changes the curve.')], false));
    const pb = predictBox(ID + 'pred-dbdt', 'Before the answer is shown: what is dB/dt at the chosen distance, in T/s?', 'T/s', 5, v => fx(v, 1), () => S.dbdt(St.slew, St.dist));
    wb.predictSlot(pb.el);
    for (const k of ['dbdt', 'body', 'teff', 'eq1', 'ratio', 'mode']) wb.tiles.appendChild(tiles[k]);
    M.strip(wb, tiles.dbdt);
    wb.panels.appendChild(panel('Gradient limits', [limitList(['gradNormalPct', 'gradFirstPct', 'gradSecondPct', 'eq1Rheobase', 'eq1Chronaxie', 'eq2Rheobase', 'eq2Tau', 'transportRate'], ID + 'grad-lims'),
      h('p', { id: ID + 'second-why' }, 'The second-level limit: Sec 3.3.2 of the guideline gives 120 % of the average perception threshold and cites IEC, while Annex A2.1.5 says IEC and ICNIRP give no direct second-level limit (ICNIRP: never above 100 % of the median). The two passages describe the standards’ second-level provision in different words, and the notes record no resolution, so this lab shows both and takes neither side: check the current text of the guideline and your scanner’s own limits. ', BL.mrphys.cite('mhra2026', 'Sec 3.3.2 and A2.1.5'))], ID + 'grad-panel'));
    wb.panels.appendChild(panel('Acoustic noise and hearing protection', noisePanel(ctx, St, noiseTiles, noise), ID + 'noise-panel', 'all'));
    wb.panels.appendChild(teachNote());
    update();
  }
  function noisePanel(ctx, St, tiles, noise) {
    const ui = U(), box = h('div', { id: ID + 'noise' });
    const rows = St.seg.map((s, i) => h('div', { class: 'mrphys-pair' },
      ui.slider({ id: ID + 'n' + (i + 1) + '-level', label: ['Quiet sequence', 'Gradient echo', 'Echo planar'][i] + ': level (typical)', unit: 'dB(A)', min: 60, max: 120, step: 1, value: s[0], onChange: v => { s[0] = v; noise(); } }),
      ui.slider({ id: ID + 'n' + (i + 1) + '-min', label: 'Time', unit: 'min', min: 0, max: 40, step: 1, value: s[1], onChange: v => { s[1] = v; noise(); } })));
    const prot = ui.seg({ id: ID + 'prot', label: 'Hearing protection', items: [['none', 'None'], ['single', 'One protector'], ['double', 'Two protectors']], value: St.prot, onChange: v => { St.prot = v; noise(); } });
    const att = ui.slider({ id: ID + 'att', label: 'Attenuation of one protector (typical; read it from the label)', unit: 'dB(A)', min: 5, max: 35, step: 1, value: St.att, onChange: v => { St.att = v; noise(); } });
    const peak = ui.slider({ id: ID + 'peak', label: 'Peak level at the ear (typical)', unit: 'dB(C)', min: 100, max: 150, step: 1, value: St.peak, onChange: v => { St.peak = v; noise(); } });
    box.appendChild(h('div', { class: 'mrphys-two' }, h('div', { class: 'mrphys-fields' }, rows, prot, att, peak), h('div', { class: 'mrphys-fields' }, ui.tiles([tiles.leq, tiles.l1h, tiles.ear, tiles.nstate]),
      limitList(['noiseOffer', 'noiseWear', 'noiseCeilingA', 'noiseCeilingPeak', 'noiseDouble'], ID + 'noise-lims'),
      h('p', { class: 'mrphys-text', id: ID + 'noise-ranzcr' }, 'RANZCR differs: hearing protection is mandatory for all patients, with the IEC limits quoted as 140 dB(Z) absolute and mandatory protection above 99 dB(A), against the MHRA levels of offering above 80 and wearing above 85 dB(A). They differ in kind: RANZCR sets a blanket duty for patients, while the MHRA guideline sets levels for offering and for wearing protection. ', BL.mrphys.cite('ranzcr2021', 'hearing protection')))));
    return box;
  }

  // ---------------------------------------------------------------- set-up 3: RF heating
  function buildRf(wb, ctx) {
    const ui = U(), M = BL.mrphys;
    const D0 = { B0: 3, kind: 'tse', TR: 5000, slices: 14, etl: 12, exc: 90, ref: 150, excDur: 2.5, refDur: 3, shape: 'sinc', size: 100, lines: 256, nex: 2, region: 'whole', minutes: 6, base: null }, St = ctx.keep(Object.assign({}, D0));
    S.state = St;
    const cfg = o => { const q = o || St; return { B0: q.B0, kind: q.kind, TR: q.TR, slices: q.slices, etl: q.etl, exc: q.exc, ref: q.ref, excDur: q.excDur, refDur: q.refDur, shape: q.shape, size: q.size / 100, lines: q.lines, nex: q.nex }; };
    St.start = S.sequence(cfg(D0)); if (!St.base) St.base = Object.assign({}, St.start);
    const cfg0 = cfg(D0);                                              // the set-up's own settings
    // a setting counts as changed when it is more than 0.5 % from where the page opened (the repetition-time slider is on a log scale of
    // 1000 positions, so putting its own value back through the slider's range moves it by up to a quarter of a per cent; one position
    // is half a per cent)
    const differs = (a, b) => (typeof b === 'number' ? Math.abs(a - b) > 0.005 * Math.max(Math.abs(b), 1e-9) : a !== b);
    const sd = ctx.own(M.seqDiagram(null, { id: ID + 'seq', rows: ['rf', 'sig'], names: { rf: 'RF', sig: 'Signal' }, label: 'Turbo spin-echo or gradient-echo RF train', fill: true }));
    M.panes(wb, [{ id: 'seq', title: 'The RF pulses of one repetition', short: 'Pulses', el: sd.el }]);
    const tiles = {
      b1: ui.tile({ id: ID + 'tile-b1', label: M.sym('{B1+rms}'), unit: 'µT', sub: 'averaged over the repetition time', help: 'The root-mean-square B1 field over the repetition time: sqrt( sum of pulse energies ÷ TR ). Device conditions are often stated in this quantity.' }),
      sar: ui.tile({ id: ID + 'tile-sar', label: 'Whole-body SAR (teaching calibration)', unit: 'W/kg' }),
      mode: ui.tile({ id: ID + 'tile-mode', label: 'Operating mode' }),
      time: ui.tile({ id: ID + 'tile-time', label: 'Scan time', unit: 'min', sub: '' }),
      rel: ui.tile({ id: ID + 'tile-rel', label: 'SAR relative to the reference sequence', unit: '×' }),
      dt: ui.tile({ id: ID + 'tile-dt', label: 'Temperature rise, upper bound', unit: '°C', sub: 'no blood flow, no heat loss, uniform heating' }),
      sabs: ui.tile({ id: ID + 'tile-sabs', label: 'Specific absorption over the time set', unit: 'W min/kg' }),
      loc: ui.tile({ id: ID + 'tile-loc', label: 'Local temperature if it starts at 37 °C (typical)', unit: '°C' }),
    };
    function update() {
      const q = S.sequence(cfg()), reg = S.SAR_REGIONS[St.region], lim = [val(reg[0]), val(reg[1])], mode = S.sarMode(q.sar, St.region), sw = stateOf(mode);
      tiles.b1.update({ value: q.b1rms }); tiles.sar.update({ value: q.sar, sub: 'limits for this region: ' + lim[0] + ' normal, ' + lim[1] + ' first level' });
      tiles.mode.update({ value: sw[1], state: sw[0], stateLabel: sw[1], sub: 'Region: ' + reg[2] });
      tiles.time.update({ value: q.scanTime / 60, sub: Math.floor(q.scanTime / 60) + ' min ' + Math.round(q.scanTime % 60) + ' s' });
      tiles.rel.update({ value: q.sar / St.base.sar, sub: 'reference: the sequence as the page sets it, or the one you last took' });
      const dT = S.tempRise(q.sar, St.minutes * 60), ref = St.region === 'whole' ? 'whole-body limit ' + val('tempWbNormalIcnirp') + ' (ICNIRP column) or ' + val('tempWbNormalIec') + ' °C (IEC column) in normal mode' : 'local limits below';
      tiles.dt.update({ value: dT, sub: 'SAR × time ÷ specific heat (3.6 kJ/kg/K, typical); ' + ref });
      tiles.sabs.update({ value: S.specificAbsorption(q.sar, St.minutes), sub: 'indication at ' + val('specAbsNow') + ' W min/kg (current IEC)' });
      const lt = { lhead: 'tempLocalHead', ltrunk: 'tempLocalTrunk', lext: 'tempLocalExt', head: 'tempLocalHead' }[St.region];
      tiles.loc.update({ value: lt ? 37 + dT : null, sub: lt ? 'limit ' + val(lt) + ' °C' : 'choose a local or head region', state: lt && 37 + dT > val(lt) ? 'warn' : '', stateLabel: 'Above the limit' });
      wb.status('Whole-body SAR ' + fx(q.sar, 2) + ' W/kg with a B1+rms of ' + fx(q.b1rms, 2) + ' µT: ' + sw[1].toLowerCase() + ' for this region. The scan takes ' + Math.floor(q.scanTime / 60) + ' min ' + Math.round(q.scanTime % 60) + ' s.');
      // the timing diagram: excitation then a few of the echo-train refocusing pulses
      const items = [], n = St.kind === 'gre' ? 1 : Math.min(St.etl, 6), sp = 8;
      items.push({ row: 'rf', t0: 0.5, t1: 3.5, kind: 'sinc', amp: 0.6 * St.exc / 180 + 0.2, key: 'rf90', label: St.exc + '°' });
      for (let i = 0; i < n && St.kind !== 'gre'; i++) { const t0 = 6 + i * sp; items.push({ row: 'rf', t0: t0, t1: t0 + 3, kind: 'sinc', amp: 0.6 * St.ref / 180 + 0.2, key: 'rf180', label: i === 0 ? St.ref + '°' : '' }); items.push({ row: 'sig', t0: t0 + 3.5, t1: t0 + 7, kind: 'echo', amp: 0.5, key: 'echo' }); }
      sd.set({ duration: St.kind === 'gre' ? 12 : 6 + n * sp + 4, items: items, note: (St.kind === 'gre' ? 'One pulse per slice per TR' : St.etl + ' refocusing pulses per slice per TR (first ' + n + ' drawn)'), spans: [] });
      // What the trainee now has to do: the page opens at the default sequence (3 T, whole-body SAR above the normal-mode limit), and "open the
      // RF set-up" was reported while the page opened and "change the sequence" was ticked by any control that fired, even re-entered at its
      // present value. Now the first step is a setting that differs from the one the page opened with, the second is a whole-body SAR
      // below the starting one (the start has none lower than itself), and the third is the limit. Progress is not reported here.
      const MS = 'mrphys-safety-sar', cfgNow = cfg(), moved = Object.keys(cfg0).some(k => differs(cfgNow[k], cfg0[k]));
      if (moved) BL.missions.step(MS, 0);
      if (St.region === 'whole') {
        if (q.sar < St.start.sar * (1 - 1e-9)) BL.missions.step(MS, 1);
        if (moved) {
          if (q.sar <= val('sarWbNormal') && St.B0 === S.defaultConfig().B0) {
            BL.missions.step(MS, 2);
            const slower = q.scanTime > 1.25 * St.start.scanTime, keep = St.ref >= 120 && St.slices >= 14;
            BL.missions.complete(MS, { stars: !slower && keep ? 3 : !slower ? 2 : 1, value: q.sar, unit: 'W/kg', note: 'SAR ' + fx(q.sar, 2) + ' W/kg, scan time ' + fx(q.scanTime / 60, 1) + ' min' });
          }
        }
      }
    }
    const sl = (id, label, key, min, max, step, unit, log) => ui.slider({ id: ID + id, label: label, unit: unit, min: min, max: max, step: step, log: !!log, value: St[key], onChange: v => { St[key] = v; update(); } });
    const c = {
      B0: ui.seg({ id: ID + 'rf-field', label: 'Field strength', items: [[1.5, '1.5 T'], [3, '3 T']], value: St.B0, onChange: v => { St.B0 = +v; update(); } }),
      kind: ui.seg({ id: ID + 'rf-type', label: 'Sequence', items: [['tse', 'Turbo spin echo'], ['gre', 'Gradient echo']], value: St.kind, onChange: v => { St.kind = v; if (v === 'gre') { St.exc = 30; c.exc.set(30); } else { St.exc = 90; c.exc.set(90); } update(); } }),
      TR: sl('rf-tr', 'Repetition time, TR', 'TR', 50, 8000, 10, 'ms', true), slices: sl('rf-slices', 'Slices per TR', 'slices', 1, 40, 1, ''), etl: sl('rf-etl', 'Echo train length (turbo spin echo)', 'etl', 1, 64, 1, ''),
      exc: sl('rf-exc', 'Excitation flip angle', 'exc', 10, 120, 5, '°'), ref: sl('rf-ref', 'Refocusing flip angle (turbo spin echo)', 'ref', 60, 180, 5, '°'),
      excDur: sl('rf-excdur', 'Excitation pulse duration', 'excDur', 0.5, 6, 0.1, 'ms'), refDur: sl('rf-refdur', 'Refocusing pulse duration', 'refDur', 0.5, 8, 0.1, 'ms'),
      shape: ui.seg({ id: ID + 'rf-shape', label: 'Pulse shape', items: Object.keys(S.SHAPES).map(k => [k, S.SHAPES[k]]), value: St.shape, onChange: v => { St.shape = v; update(); } }),
      size: sl('rf-size', 'Patient size (relative width)', 'size', 70, 130, 1, '%'), lines: sl('rf-lines', 'Phase-encode lines', 'lines', 64, 512, 16, ''), nex: sl('rf-nex', 'Averages', 'nex', 1, 4, 1, ''),
      region: ui.select({ id: ID + 'rf-region', label: 'Region the limit applies to', items: Object.keys(S.SAR_REGIONS).map(k => [k, S.SAR_REGIONS[k][2]]), value: St.region, onChange: v => { St.region = v; update(); } }),
      minutes: sl('rf-minutes', 'Time at this SAR', 'minutes', 1, 60, 1, 'min'),
      snap: ui.button({ id: ID + 'rf-snap', label: 'Take this sequence as the reference', kind: 'quiet', icon: 'flag', onClick: () => { St.base = S.sequence(cfg()); update(); } }),
    };
    wb.rail.appendChild(ui.group('Sequence', [c.B0, c.kind, c.TR, c.slices, c.etl]));
    wb.rail.appendChild(more('RF pulses', [c.exc, c.ref, c.excDur, c.refDur, c.shape]));
    wb.rail.appendChild(more('Patient and scan', [c.size, c.lines, c.nex, c.region, c.minutes, c.snap]));
    const pb = predictBox(ID + 'pred-sar', 'Before the answer is shown: the same sequence is run at 3 T instead of 1.5 T. By what factor does the SAR change?', '×', 0.4, v => fx(v, 2), () => S.sequence(Object.assign(cfg(), { B0: 3 })).sar / S.sequence(Object.assign(cfg(), { B0: 1.5 })).sar);
    wb.predictSlot(pb.el);
    for (const k of ['sar', 'b1', 'mode', 'time', 'rel', 'dt', 'sabs', 'loc']) wb.tiles.appendChild(tiles[k]);
    M.strip(wb, tiles.sar);
    wb.panels.appendChild(panel('How SAR scales', h('div', null, h('p', { id: ID + 'scaling' }, 'SAR ∝ B0² × (flip angle)² × (pulses per second) ÷ (pulse duration) × (patient size)². The field enters squared because the electric field induced in the body grows with the Larmor frequency; the flip angle squared because B1 ∝ flip ÷ duration and power ∝ B1²; a shorter pulse of the same flip angle needs a larger B1 and costs more; and the size squared because the induced field grows with the radius of the conducting body. A shaped pulse of the same duration and flip angle costs more than a rectangular one (factor ' + fx(S.shapeFactor('sinc'), 2) + ' for the windowed sinc here, ' + fx(S.shapeFactor('gauss'), 2) + ' for the Gaussian).'),
      h('p', { class: 'mrphys-text', id: ID + 'cal' }, 'Calibration: the lab sets ' + S.CAL.sar + ' W/kg for a B1+rms of ' + S.CAL.b1rms + ' µT at ' + S.CAL.B0 + ' T and a reference patient size. This is a teaching choice, typical in size and not a measurement of any scanner. A scanner calculates SAR from its own calibration and the patient weight and height entered. The size scaling is the quasi-static, uniform-field result: at 3 T the wavelength in tissue is comparable with the body and real distributions are uneven.')), ID + 'scale-panel'));
    wb.panels.appendChild(panel('SAR limits', [limitList(['sarWbNormal', 'sarWbFirst', 'sarHead', 'sarLocalHeadNormal', 'sarLocalHeadFirst', 'sarLocalTrunkNormal', 'sarLocalTrunkFirst', 'sarLocalExtNormal', 'sarLocalExtFirst', 'sarAvgMin', 'sarShortFactor', 'specAbsNow', 'specAbsOld'], ID + 'sar-lims'),
      h('p', { class: 'mrphys-text', id: ID + 'sar-ambient' }, 'Ambient temperature: the whole-body limits are valid up to ' + S.fmtLimit('sarAmbient') + ' °C; above that the first-level SAR is cut by ' + S.fmtLimit('sarAmbientSlope') + ' W/kg per degree, down to the normal-mode value. ', M.cite('mhra2026', 'Sec 3.3.3, Table A2.4'), ' RANZCR states its SAR reference levels for rooms below 24 °C and 60 % humidity. ', M.cite('ranzcr2021', 'Sec 5')),
      h('p', { class: 'mrphys-text' }, 'The partial-body limits for a volume transmit coil run from 2 to 10 W/kg (normal) and 4 to 10 W/kg (first level), scaled by the exposed share of the body mass; they are not calculated here. ', M.cite('mhra2026', 'Table A2.3 and equations 4 and 5'))], ID + 'sar-panel'));
    wb.panels.appendChild(panel('Temperature limits: the standards differ', [limitList(['tempWbNormalIcnirp', 'tempWbFirstIcnirp', 'tempWbNormalIec', 'tempWbFirstIec', 'tempLocalHead', 'tempLocalTrunk', 'tempLocalExt'], ID + 'temp-lims'),
      h('p', { id: ID + 'temp-why' }, 'The guideline’s Table 3 and the ICNIRP column give 0.5 °C (normal) and 1 °C (first level) for the whole-body temperature rise, while the IEC column of Annex Table A2.6 gives 0.7 and 1.3 °C: they differ because they follow different source standards. RANZCR writes 0.5 and 1.0 °C. Use the one your site and scanner follow.')], ID + 'temp-panel'));
    wb.panels.appendChild(teachNote());
    update();
  }

  // ---------------------------------------------------------------- set-up 4: device conditions
  function buildDevice(wb, ctx) {
    const ui = U(), M = BL.mrphys;
    const St = ctx.keep({ card: 'A', B0: 1.5, design: 'shielded', sar: 1.5, b1: 2.0, dec: { }, wrong: 0, why: null, ans: null, judged: {}, tries: {} });
    S.state = St;
    const scan = () => ({ B0: St.B0, gradient: S.peakGradient(St.design, St.B0), sar: St.sar, b1rms: St.b1 });
    const cardOf = id => S.CARDS.find(c => c.id === id);
    // The page compares nothing for the trainee before the decision: whether each condition is met is said for a card and a scan once the
    // decision on them was right, or after a second wrong one. A new card or another scan condition is a new question.
    const caseKey = () => [St.card, St.B0, St.design, St.sar, St.b1].join('|'), judged = () => !!St.judged[caseKey()];
    // the picture: one row for each condition, a band for what the card allows and a mark for this scan
    const canvas = h('canvas', { class: 'mrphys-canvas', id: ID + 'compare-canvas' });
    function draw(c, s) {
      const r = S.implantCheck(cardOf(St.card), scan()), told = judged(), ink = css('--screen-ink'), dim = css('--screen-dim'), t = ui.px(12), rowH = s.h / r.checks.length, x0 = 16, x1 = s.w - 16;
      r.checks.forEach((q, i) => {
        const only = q.key === 'b0', allowed = only ? cardOf(St.card).fields : [q.limit], top = Math.max(q.scan, Math.max.apply(null, allowed)) * 1.25, X = v => x0 + (x1 - x0) * v / top, mid = i * rowH + rowH / 2, y = mid + t * 0.35, bh = Math.max(8, Math.min(18, rowH * 0.2)), good = css(!told ? '--screen-accent' : q.pass ? '--screen-good' : '--screen-bad');
        s.text(q.label, x0, y - bh / 2 - t * 0.6, { color: ink, weight: 600 }); if (told) s.text(q.pass ? 'Within' : 'Not met', x1, y - bh / 2 - t * 0.6, { align: 'right', color: good, weight: 600 });
        c.save(); c.fillStyle = css('--screen-3'); c.fillRect(x0, y - bh / 2, x1 - x0, bh); c.strokeStyle = c.fillStyle = css('--screen-ctl'); c.lineWidth = 2;
        if (only) for (const v of allowed) { c.strokeRect(X(v) - 7, y - bh / 2 - 1, 14, bh + 2); } else c.fillRect(x0, y - bh / 2, X(q.limit) - x0, bh);
        c.restore();
        const px = X(q.scan), a = bh * 0.42;
        M.outline(c, k => { if (q.pass || !told) k.arc(px, y, a * 0.8, 0, 2 * PI); else { k.moveTo(px - a, y - a); k.lineTo(px + a, y + a); k.moveTo(px - a, y + a); k.lineTo(px + a, y - a); } }, { width: 2.5, color: good });
        s.text((only ? 'Card allows only ' : 'Card allows up to ') + q.limit + ' ' + q.unit, x0, y + bh / 2 + t * 1.15, { color: dim }); s.text('This scan: ' + fx(q.scan, only ? 1 : 2) + ' ' + q.unit, x1, y + bh / 2 + t * 1.15, { align: 'right', color: ink });
        if (i) { c.save(); c.strokeStyle = css('--screen-line'); c.lineWidth = 1; c.beginPath(); c.moveTo(0, i * rowH + 0.5); c.lineTo(s.w, i * rowH + 0.5); c.stroke(); c.restore(); }
      });
    }
    const words = () => { const r = S.implantCheck(cardOf(St.card), scan()); return cardOf(St.card).name + ' (made up). ' + r.checks.map(q => q.label + ': card ' + (q.key === 'b0' ? 'only ' : 'up to ') + q.limit + ' ' + q.unit + ', this scan ' + fx(q.scan, q.key === 'b0' ? 1 : 2) + ' ' + q.unit + (judged() ? (q.pass ? ', within' : ', not met') : '')).join('. ') + '.'; };
    const stage = ctx.own(ui.stage(canvas, { world: { x0: 0, x1: 1, y0: 0, y1: 1 }, stretch: true, zoom: false, aspect: 0.55, minH: 240, maxH: 760, pad: 0, label: 'The example card against this scan, one row for each condition', describe: words, draw: draw }));
    M.panes(wb, [{ id: 'compare', title: 'The card against this scan (made-up card, not a real device)', short: 'Compare', el: canvas, caption: 'Band or boxes: what the card allows. Mark: this scan. After your decision a cross marks a condition that is not met.' }]);
    const box = h('div', { class: 'mrphys-two', id: ID + 'cards' });
    const tiles = { v: ui.tile({ id: ID + 'tile-verdict', label: 'Verdict for this card and scanner', sub: 'under these conditions only' }), f: ui.tile({ id: ID + 'tile-fail', label: 'Conditions not met', sub: 'one is enough to refuse' }), g: ui.tile({ id: ID + 'tile-scangrad', label: 'Largest spatial gradient the patient can reach', unit: 'T/m', sub: 'from the model magnet' }) };
    const feedback = h('p', { id: ID + 'dec-feedback', class: 'mrphys-text' });
    function renderCards() {
      BL.clear(box);
      const card = cardOf(St.card), sc = scan(), r = S.implantCheck(card, sc), told = judged();
      box.appendChild(h('div', { class: 'mrphys-fields', id: ID + 'implant-card' }, h('p', { class: 'mrphys-text', id: ID + 'made-up', text: 'Made-up example, not a real device' }),
        ui.table({ id: ID + 'card-table', caption: card.name + ': MR Conditional (example)', columns: [{ key: 'q', label: 'Condition' }, { key: 'a', label: 'Card allows', num: true }, { key: 's', label: 'This scan', num: true }].concat(told ? [{ key: 'r', label: 'Result' }] : []),
          rows: r.checks.map(c => ({ q: c.label + ' (' + c.unit + ')', a: (c.key === 'b0' ? 'only ' : 'up to ') + c.limit, s: fx(c.scan, c.key === 'b0' ? 1 : 2), r: c.pass ? 'Within' : 'Not met' })) })));
      box.appendChild(h('div', { class: 'mrphys-fields', id: ID + 'scanner-card' }, h('p', { class: 'mrphys-text' }, h('b', { text: 'The scanner’s side. ' }), 'Field ' + St.B0 + ' T; largest spatial gradient reachable ' + fx(sc.gradient, 2) + ' T/m (' + S.MAGNETS[St.design].name.toLowerCase() + '); whole-body SAR ' + fx(sc.sar, 2) + ' W/kg; B1+rms ' + fx(sc.b1rms, 2) + ' µT.')));
      tiles.v.update(told ? { value: r.ok ? 'May be scanned' : 'May not be scanned', state: r.ok ? 'good' : 'bad', stateLabel: r.ok ? 'Conditions met' : 'Conditions not met', sub: 'under these conditions only' } : { value: null, state: '', sub: 'record your decision first' });
      tiles.f.update(told ? { value: r.failing.length ? r.failing.map(k => S.CHECKS.find(c => c[0] === k)[1]).join(', ') : 'None', sub: 'one is enough to refuse' } : { value: null, sub: 'record your decision first' }); tiles.g.update({ value: sc.gradient });
      wb.status(!told ? card.name + ': compare each condition with this scan, then decide.' : card.name + ': ' + (r.ok ? 'every condition is met by this scan.' : r.failing.length + (r.failing.length === 1 ? ' condition is' : ' conditions are') + ' not met by this scan.')); stage.redraw();
    }
    const ctl = {
      card: ui.seg({ id: ID + 'card', label: 'Example card', items: S.CARDS.map(c => [c.id, c.id]), value: St.card, onChange: v => { St.card = v; feedback.textContent = ''; renderCards(); } }),
      B0: ui.seg({ id: ID + 'scan-field', label: 'Scanner field strength', items: [[1.5, '1.5 T'], [3, '3 T']], value: St.B0, onChange: v => { St.B0 = +v; renderCards(); } }),
      design: ui.seg({ id: ID + 'scan-design', label: 'Magnet', items: [['shielded', 'Shielded'], ['unshielded', 'Unshielded']], value: St.design, onChange: v => { St.design = v; renderCards(); } }),
      sar: ui.slider({ id: ID + 'scan-sar', label: 'Whole-body SAR the scan will run at', unit: 'W/kg', min: 0.1, max: 4, step: 0.1, value: St.sar, onChange: v => { St.sar = v; renderCards(); } }),
      b1: ui.slider({ id: ID + 'scan-b1', label: 'B1+rms of the scan', unit: 'µT', min: 0.5, max: 4, step: 0.1, value: St.b1, onChange: v => { St.b1 = v; renderCards(); } }),
      ans: ui.seg({ id: ID + 'dec', label: 'Your decision', items: [['yes', 'May be scanned'], ['no', 'May not be scanned']], value: St.ans, onChange: v => { St.ans = v; } }),
      why: ui.seg({ id: ID + 'dec-why', label: 'If not: the first condition that fails', items: S.CHECKS.map(c => [c[0], c[1]]), value: St.why, onChange: v => { St.why = v; } }),
    };
    const go = ui.button({ id: ID + 'dec-go', label: 'Record my decision', icon: 'check', onClick: () => {
      const say = t => { feedback.textContent = t; ui.announce(t); wb.status(t); };
      if (St.ans !== 'yes' && St.ans !== 'no') { say('Choose first: may this device be scanned, or not?'); return; }
      if (St.ans === 'no' && !St.why) { say('Choose the first condition that fails, then record the decision.'); return; }
      const r = S.implantCheck(cardOf(St.card), scan()), MS = 'mrphys-safety-implant';
      const right = St.ans === 'yes' ? r.ok : (!r.ok && r.failing[0] === St.why);
      let t = '';
      const key = caseKey(); St.tries[key] = (St.tries[key] || 0) + (right ? 0 : 1); if (right || St.tries[key] >= 2) St.judged[key] = true;
      renderCards();
      if (right) {
        St.dec[St.card] = true;
        t = r.ok ? 'Correct: every condition on the card is met by these scan conditions.' : 'Correct: ' + S.CHECKS.find(c => c[0] === r.failing[0])[1] + ' is not met' + (r.failing.length > 1 ? ' (and ' + (r.failing.length - 1) + ' more)' : '') + '.';
        const n = Object.keys(St.dec).length; BL.missions.progress(MS, n / S.CARDS.length, n + ' of ' + S.CARDS.length + ' cards');
        if (n === S.CARDS.length) BL.missions.complete(MS, { stars: St.wrong === 0 ? 3 : St.wrong <= 2 ? 2 : 1, value: St.wrong, unit: 'wrong', note: 'five cards decided, ' + St.wrong + ' wrong' });
      } else { St.wrong++; t = St.ans === 'yes' ? 'Check each condition again: at least one is not met.' : r.ok ? 'Every condition is met, so this card may be scanned under these conditions.' : 'That condition is not the first failing one. Compare the card and the scan row by row.'; }
      say(t);
    } });
    wb.rail.appendChild(ui.group('Example implant card (made up)', [ctl.card, h('p', { class: 'mrphys-text' }, 'Five invented cards. None is a real device and no maker is named.')]));
    wb.rail.appendChild(more('Decide', [ctl.ans, ctl.why, go, feedback]));
    wb.rail.appendChild(more('Scan conditions', [ctl.B0, ctl.design, ctl.sar, ctl.b1]));
    for (const k of ['v', 'f', 'g']) wb.tiles.appendChild(tiles[k]);
    M.strip(wb, tiles.v);
    wb.panels.appendChild(panel('The card and the scan, condition by condition', box, ID + 'cards-panel'));
    wb.panels.appendChild(panel('What an MR Conditional label means', zonesLabels(), ID + 'labels-panel'));
    wb.panels.appendChild(panel('Reference values for the scan side', limitList(['sarWbNormal', 'sarWbFirst', 'staticIecNormal', 'staticIecFirst'], ID + 'dev-lims'), ID + 'dev-panel'));
    wb.panels.appendChild(teachNote());
    renderCards();
  }
  function zonesLabels() {
    return [h('p', { id: ID + 'cond-text' }, 'A device labelled MR Conditional has been shown safe in a defined MR environment under stated conditions: the static field strength, the spatial field gradient, the gradient fields and the RF fields (often given as a whole-body SAR and a B1+rms). The scan must meet every condition on the card; the scanner’s own values for each come from the scanner, not from the lab.'),
      h('p', { class: 'mrphys-text' }, 'Definitions: ', BL.mrphys.cite('fdamr2023', 'definitions'), ' and ', BL.mrphys.cite('acrmrsafety2024', 'Chapter 10'), '. Checking a real implant needs its labelling, the scanner’s documented values and your site’s MR safety officer; this page only practises the comparison.')];
  }

  // ================================================================ missions
  const MISSIONS = [
    { id: 'mrphys-safety-pull', section: SEC, title: 'Find where the pull on a steel object peaks', level: 1, preset: 'safety-field',
      goal: 'Move the probe along the bore and mark where the pull peaks, first for a saturated object and then for an unsaturated one.',
      steps: ['Mark the peak for a saturated object', 'Mark the peak for an unsaturated object'], hint: 'The pull is zero at the isocentre, where the field is flat, and rises to a peak before it falls away. The tile for the relative pull tells you how near you are.',
      learn: 'A saturated object feels a force that follows the field gradient; an unsaturated one follows the gradient of B squared, which peaks nearer the isocentre. Both vanish where the field is flat.',
      stars: ['Both peaks found', 'Both found in five marks or fewer', 'Both found in three marks or fewer'] },
    { id: 'mrphys-safety-sar', section: SEC, title: 'Bring a sequence under the normal-mode SAR limit', level: 2, preset: 'safety-rf',
      goal: 'Change the sequence so that the whole-body SAR falls to the normal-mode limit or below, without making the scan more than a quarter longer.',
      steps: ['Change the sequence', 'Lower the whole-body SAR below where it started', 'Reach the normal-mode limit'], hint: 'Shorter echo trains, smaller refocusing angles, longer pulses and a longer TR all lower the SAR, each with a cost. The relative SAR tile shows what each change buys.',
      learn: 'SAR follows the square of the flip angle and of the field, and the number of pulses per second. Lowering it always costs time, signal or coverage, which is why scanners trade these off.',
      stars: ['Normal-mode limit reached', 'And the scan time is no more than 25 per cent longer', 'And the refocusing angle is 120° or more with all 14 slices kept'] },
    { id: 'mrphys-safety-implant', section: SEC, title: 'Scan or refuse: five example implant cards', level: 3, preset: 'safety-device',
      goal: 'For each of the five made-up cards, decide whether it may be scanned under the conditions shown and, if not, name the first condition that fails.',
      steps: ['Decide on all five cards'], hint: 'Compare the card and the scan row by row: field strength, spatial gradient, SAR and B1+rms. One failing condition is enough to refuse.',
      learn: 'A conditional label is a list of conditions, and every one has to be met. The failing condition tells you what could be changed, if anything, and who has to decide.',
      stars: ['All five decided', 'At most two wrong tries', 'No wrong tries'] },
  ];
  for (const m of MISSIONS) { try { BL.addMission(m); } catch (e) { /* the page works without missions */ } }

  // ================================================================ registration
  const BUILD = { 'safety-field': buildField, 'safety-gradient': buildGradient, 'safety-rf': buildRf, 'safety-device': buildDevice };
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'safety', order: 8, title: 'Safety', tab: 'Safety',
    blurb: 'The numbers behind MR safety: the fringe field and the pull on steel, dB/dt and noise, SAR and heating, helium, and the conditions on an implant card.',
    purpose: 'Put numbers on the hazards: where the pull on a steel object peaks, how dB/dt grows with distance, how SAR scales with field, flip angle and pulse rate, how much helium gas a magnet holds, and whether a made-up implant card is met by a scan. Limits are shown with their documents, and where documents differ, both values are shown.',
    limits: 'A teaching tool, not a policy: the site’s own procedures, the scanner’s operating modes and each device’s conditions decide in practice. The magnet is a smooth model with an axial and a sideways fall-off, not a real scanner; the SAR calibration is a teaching choice; the SAR scaling is the quasi-static result with no wavelength effects; temperature rise is an upper bound with no blood flow; the helium mixing models are three limiting assumptions. The implant cards are invented. Limits come from the documents cited beside each number.',
    about() {
      const M = BL.mrphys;
      return [h('p', null, 'This part is the quantitative side of MR safety. The scenario page, ', h('a', { href: '#imaging-safety', id: ID + 'about-link', text: 'MR safety scenarios' }), ', covers the reasoning; here each hazard has a calculation with the figures from the cited guidance beside it.'),
        h('p', null, 'The static field exerts a force on magnetic objects through its spatial gradient, not its strength: zero at the isocentre where the field is flat. Gradient switching induces electric fields in proportion to dB/dt. RF deposits heat in proportion to the square of B1 and of the field strength. Helium leaves the magnet as a gas about seven hundred times its liquid volume. An implant is scanned only if every condition on its card is met.'),
        h('p', null, 'Sources: ', M.cite('mhra2026', 'safety guidelines'), ' ', M.cite('acrmrsafety2024', 'zones and labels'), ' ', M.cite('ranzcr2021', 'zones and fringe fields'), ' ', M.cite('epflcryo', 'expansion ratio'))];
    },
    presets: [{ id: 'safety-field', title: 'Static field, pull and helium' }, { id: 'safety-gradient', title: 'Gradients and noise' }, { id: 'safety-rf', title: 'RF heating and SAR' }, { id: 'safety-device', title: 'Implant conditions' }],
    enter(wb, presetId, ctx) { return (BUILD[presetId] || buildField)(wb, ctx) || function () {}; },
  });

})();
