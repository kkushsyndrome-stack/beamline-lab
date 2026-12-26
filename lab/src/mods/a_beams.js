/* Beamline Lab beam models: one small interface that every simulator uses for "what does this machine deliver in water".

   BL.beams.list()            all models
   BL.beams.get(id)           one model, or null
   BL.beams.add(model)        register or replace a model

   A model:
     id, name, kind ('photon' | 'electron'), fff, nominal (MV or MeV), machine, sad (cm), ssd0 (the usual SSD, cm), B (tesla),
     matched (one sentence: what the numbers are matched to), refs (keys in BL.REFS), spectrum (key in BL.SPECTRA or null),
     quality: { tpr2010, dd10x } for photons, { R50, Rp, E0 } for electrons,
     cal: { ssd, depth, fs }           1 MU gives 1 cGy at this point (fs: side at the isocentre distance),
     check: [ { what, conditions, published, model, unit, cite, read, tol, ... } ]   published value against the model's own value,
     dmax(fs)                          cm; fs is the side of the square field at the surface,
     pdd(d, fs, ssd)                   % of the maximum on the axis; fs is the side of the square field at the surface, cm,
     tpr(d, fs)                        photons: ratio to 10 cm depth, fs at the point of measurement,
     oar(x, d, fs, ssd, axis)          dose x cm off the axis at depth d, relative to the axis at that depth; fs is the field width at the
                                       isocentre distance; axis 'x' (crossline, the default) or 'y' (inline); they differ only in a magnetic field,
     scp(fs), sc(fs), sp(fs)           output factors relative to 10 cm x 10 cm (fs at the isocentre distance),
     dose(x, y, d, o)                  cGy per MU in water; o = { fx, fy (cm at the isocentre distance), ssd }.

   BL.beams.strip                      a long strip against square fields: side(w, tpr2010, tesla) and width(side, tpr2010, tesla), see below

   HOW THE PHOTON MODEL WORKS (all of it is in this file; nothing is read from outside).
   On the axis the dose at depth z for a square field of side s at the surface and a source-surface distance f is
        D = B(z, s) * exp(-mu z - nu z^2) * [1 + SPR(z, s_z)] * (inverse square law),      s_z = s (f + z) / f.
   The first factor is the build-up (a part that grows to 1 over a length lam1 and a contamination part that dies away over
   lamC); exp(...) is the attenuation of the primary photons with a little beam hardening; SPR is the scatter to primary
   ratio SPR(z, s) = a z s / (w s + z), whose shape (a, w) was fitted to runs of this program's own Monte Carlo engine
   (tools/bm_scatter.mjs; the engine is a 2D slice, and its strips are taken as the squares with the same dose, see `strip`
   below: tools/strip_refit.mjs, 24 December 2026. The 1.5 T model and the named machines keep their earlier shape, D-21)
   and whose size is scaled by ka to the published change of depth dose with field size. This is the Clarkson idea, summed over
   the field in closed form. The depth of maximum is where D is largest, found numerically, so the curve is smooth through it.
   Output factor = collimator scatter (a logarithm of the field size) x phantom scatter (from D at its own maximum) x a small-field
   loss (lateral electron disequilibrium and source occlusion). Profiles: a horn (flattened) or a bremsstrahlung angular shape
   (no filter) times an error-function edge whose width comes from published penumbra tables, plus a leakage and scatter tail.
   Every number that is not read from a document is called "typical" in `matched` or in the check row. See tools/bm_fit_models.mjs
   for how the parameters below were found, and tools/t_beams.mjs for the tests. */
(function () {
  'use strict';
  const BL = window.BL, models = [];
  const erf = x => { if (x === 0) return 0; const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
  BL.erf = erf;
  BL.beams = {
    list() { return models.slice(); },
    get(id) { return models.find(m => m.id === id) || null; },
    add(m) { const at = models.findIndex(x => x.id === m.id); if (at >= 0) models[at] = m; else models.push(m); return m; },
  };
  const SQ2 = Math.SQRT2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), isn = x => typeof x === 'number' && isFinite(x);

  /* ---- a long strip and the square field with its dose ---------------------------------------------------------------
     Every two-dimensional calculation of the program has a field that is a long strip; the models here are for squares.
       strip.side(w, q, tesla)    side (cm) of the square whose dose on the axis at 10 cm depth is that of a strip of width w (cm),
                           both widths at the depth of the point, for a photon beam of TPR20,10 = q
       strip.width(s, q, tesla)   the inverse: width of the strip with the dose of a square of side s
     The table holds side / width, from runs of the engine in three dimensions (tools/strip_square.mjs, BM-GEOM-001 and -002),
     at the TPR20,10 of the models x6, x10, ... below, so each of those reads its own run. Between the rows: linear in q, and
     linear in ln w. tesla: the magnetic field along the strip (m.B). With a field the row of the one beam that was run in 1.5 T
     is used, whatever q is: the electrons curl up, and under 3 cm the factor is another. Outside the table (0.5 to 40 cm, 0.572
     to 0.778) the value at its edge is used. At 5 and 20 cm depth the true side is another one (up to 3 % of the dose for strips
     of 2 to 20 cm). It is about scatter in water only, not in the machine head. */
  const STRIP_W = [0.5, 0.7, 1, 1.5, 2, 3, 4, 5, 7, 10, 15, 20, 30, 40], STRIP_K = [
    [0.5719, [2.37, 2.43, 2.26, 2.10, 1.99, 1.83, 1.74, 1.69, 1.62, 1.55, 1.48, 1.43, 1.35, 1.28]],  // cobalt-60
    [0.6295, [1.54, 1.57, 1.68, 1.92, 1.92, 1.82, 1.75, 1.71, 1.64, 1.57, 1.48, 1.43, 1.34, 1.27]],  // 6 MV, no filter
    [0.6661, [1.52, 1.51, 1.57, 1.80, 1.87, 1.80, 1.72, 1.68, 1.62, 1.56, 1.49, 1.43, 1.35, 1.28]],  // 6 MV
    [0.7053, [1.57, 1.54, 1.53, 1.56, 1.64, 1.73, 1.70, 1.67, 1.62, 1.56, 1.49, 1.43, 1.34, 1.28]],  // 10 MV, no filter
    [0.7375, [1.56, 1.50, 1.46, 1.47, 1.56, 1.67, 1.67, 1.64, 1.59, 1.56, 1.50, 1.44, 1.35, 1.28]],  // 10 MV
    [0.7629, [1.59, 1.52, 1.47, 1.45, 1.47, 1.56, 1.62, 1.62, 1.59, 1.56, 1.49, 1.44, 1.35, 1.29]],  // 15 MV
    [0.7784, [1.61, 1.55, 1.48, 1.44, 1.41, 1.45, 1.54, 1.59, 1.59, 1.55, 1.50, 1.44, 1.35, 1.29]]   // 18 MV
  ];
  // 7 MV without filter in 1.5 T: widths and factors of its own
  const STRIP_MR = [[0.5, 0.6, 0.7, 0.85, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 7, 10, 15, 20, 30, 40],
    [1.32, 1.30, 1.30, 1.29, 1.29, 1.32, 1.38, 1.46, 1.55, 1.73, 1.79, 1.74, 1.69, 1.62, 1.56, 1.48, 1.43, 1.34, 1.28]];
  const stripK = STRIP_K.map(r => r[1]), stripQ = STRIP_K.map(r => r[0]);
  const between = (xs, x) => { let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++; return [i, clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1)]; };
  const stripLn = STRIP_W.map(Math.log), mrLn = STRIP_MR[0].map(Math.log);
  function stripSide(w, q, tesla) {
    if (!isn(q)) throw new Error('beams.strip: the TPR20,10 of the beam is needed');
    if (!(w > 0)) return 0;
    const at = (xs, r) => { const [j, b] = between(xs, Math.log(w)); return r[j] * (1 - b) + r[j + 1] * b; };
    if (tesla) return w * at(mrLn, STRIP_MR[1]);
    const [i, a] = between(stripQ, q);
    return w * (at(stripLn, stripK[i]) * (1 - a) + at(stripLn, stripK[i + 1]) * a);
  }
  // the side grows with the width all the way, so halving finds the one answer
  function stripWidthOf(s, q, tesla) { let lo = s / 4, hi = s; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (stripSide(m, q, tesla) < s) lo = m; else hi = m; } return (lo + hi) / 2; }
  BL.beams.strip = { side: stripSide, width: stripWidthOf, table: () => ({ w: STRIP_W.slice(), q: stripQ.slice(), k: stripK.map(r => r.slice()), mr: STRIP_MR.map(r => r.slice()) }) };

  // ---- references (full citations) ---------------------------------------------------------------------------------
  if (BL.addRefs) BL.addRefs({
    beyer2013: { kind: 'paper', free: true, cite: 'Beyer G P (2013). Commissioning measurements for photon beam data on three TrueBeam linear accelerators, and comparison with Trilogy and Clinac 2100 linear accelerators. J Appl Clin Med Phys 14(1):273-288. doi:10.1120/jacmp.v14i1.4077.', checked: true },
    xiao2015: { kind: 'report', free: true, cite: 'Xiao Y, Kry S F, Popple R, Yorke E, Papanikolaou N, Stathakis S, Xia P, Huq S, Bayouth J, Galvin J, Yin F-F (2015). Flattening filter-free accelerators: a report from the AAPM Therapy Emerging Technology Assessment Work Group. J Appl Clin Med Phys 16(3):12-29. doi:10.1120/jacmp.v16i3.5219.', checked: true },
    kerns2016: { kind: 'paper', free: true, cite: 'Kerns J R, Followill D S, Lowenstein J, Molineu A, Alvarez P, Taylor P A, Stingo F C, Kry S F (2016). Technical Report: Reference photon dosimetry data for Varian accelerators based on IROC-Houston site visit data. Med Phys 43(5):2374-2386. doi:10.1118/1.4945697.', checked: true },
    hansen2021: { kind: 'paper', free: true, cite: 'Hansen J, Frigo S P (2021). Evaluation of candidate template beam models for a matched TrueBeam treatment delivery system. J Appl Clin Med Phys 22(6). doi:10.1002/acm2.13278. Table 4 reproduces measured output factors from Glide-Hurst et al. (2013), doi:10.1118/1.4790563.', checked: true },
    hrbacek2011: { kind: 'paper', cite: 'Hrbacek J, Lang S, Klock S (2011). Commissioning of photon beams of a flattening filter-free linear accelerator and the accuracy of beam modeling using an anisotropic analytical algorithm. Int J Radiat Oncol Biol Phys 80(4):1228-1237. doi:10.1016/j.ijrobp.2010.09.050.', checked: true },
    feng2016: { kind: 'paper', free: true, cite: 'Feng Z, Yue H, Zhang Y, Wu H, Cheng J, Su X (2016). Monte Carlo simulation of beam characteristics from small fields based on TrueBeam flattening-filter-free mode. Radiat Oncol 11. doi:10.1186/s13014-016-0601-2.', checked: true },
    wen2015: { kind: 'paper', free: true, cite: 'Wen N, Li H, Song K, et al. (2015). Characteristics of a novel treatment system for linear accelerator-based stereotactic radiosurgery. J Appl Clin Med Phys 16(4):125-148. doi:10.1120/jacmp.v16i4.5313.', checked: true },
    constantin2011: { kind: 'paper', cite: 'Constantin M, Perl J, LoSasso T, Salop A, Whittum D, Narula A, Svatos M, Keall P J (2011). Modeling the TrueBeam linac using a CAD to Geant4 geometry implementation: dose and IAEA-compliant phase space calculations. Med Phys 38(7):4018-4024. doi:10.1118/1.3598439.', checked: true },
    narayanasamy2016: { kind: 'paper', free: true, cite: 'Narayanasamy G, Saenz D, Cruz W, Ha C S, Papanikolaou N, Stathakis S (2016). Commissioning an Elekta Versa HD linear accelerator. J Appl Clin Med Phys 17(1):179-191. doi:10.1120/jacmp.v17i1.5799.', checked: true },
    saenz2016: { kind: 'paper', free: true, cite: 'Saenz D L, Narayanasamy G, Cruz W, Papanikolaou N, Stathakis S (2016). Pinnacle3 modeling and end-to-end dosimetric testing of a Versa HD linear accelerator with the Agility head and flattening filter-free modes. J Appl Clin Med Phys 17(1):192-206. doi:10.1120/jacmp.v17i1.5808.', checked: true },
    hu2008: { kind: 'paper', free: true, cite: 'Hu Y A, Song H, Chen Z, Zhou S, Yin F-F (2008). Evaluation of an electron Monte Carlo dose calculation algorithm for electron beams. J Appl Clin Med Phys 9(3):1-15. doi:10.1120/jacmp.v9i3.2720.', checked: true },
    woodings2018: { kind: 'paper', cite: 'Woodings S J, Bluemink J J, de Vries J H W et al. (2018). Beam characterisation of the 1.5 T MRI-linac. Phys Med Biol 63(8):085015. doi:10.1088/1361-6560/aab566.', checked: true },
    woodings2021: { kind: 'paper', free: true, cite: 'Woodings S J et al. (2021). Acceptance procedure for the linear accelerator component of the 1.5 T MRI-linac. J Appl Clin Med Phys 22(8):45-59. doi:10.1002/acm2.13068.', checked: true },
    snyder2020: { kind: 'paper', free: true, cite: 'Snyder J E, St-Aubin J, Yaddanapudi S, Boczkowski A, Dunkerley D A P, Graves S A, Hyer D E (2020). Commissioning of a 1.5T Elekta Unity MR-linac: A single institution experience. J Appl Clin Med Phys 21(7):160-172. doi:10.1002/acm2.12902.', checked: true },
    powers2022: { kind: 'paper', free: true, cite: 'Powers M et al. (2022). Commissioning measurements on an Elekta Unity MR-Linac. Phys Eng Sci Med 45(2):457-473.', checked: true },
    roberts2021: { kind: 'paper', free: true, cite: 'Roberts D A et al. (2021). Machine QA for the Elekta Unity system: A Report from the Elekta MR-linac consortium. Med Phys 48(5):e67-e85. doi:10.1002/mp.14764.', checked: true },
    okamoto2019: { kind: 'paper', free: true, cite: 'Okamoto H et al. (2019). Monte Carlo modeling of a 60Co MRI-guided radiotherapy system on Geant4 and experimental verification of dose calculation under a magnetic field of 0.35 T. J Radiat Res 60(1):116-123. doi:10.1093/jrr/rry087.', checked: true },
    khalifa2026: { kind: 'paper', free: true, cite: 'Khalifa M A, Ma T, Aljuaid H, Kim S, Song W Y (2026). Acceptance testing of a 0.35 T MR-Linac: procedures, QA baseline, and system limitations. J Appl Clin Med Phys 27(2):e70488. doi:10.1002/acm2.70488.', checked: true },
    tanaka2019: { kind: 'paper', free: true, cite: 'Tanaka Y et al. (2019). Do the representative beam data for TrueBeam linear accelerators represent average data? J Appl Clin Med Phys 20(2):51-62. doi:10.1002/acm2.12518.', checked: true },
    tg51: { kind: 'protocol', cite: 'Almond P R, Biggs P J, Coursey B M, Hanson W F, Huq M S, Nath R, Rogers D W O (1999). AAPM\'s TG-51 protocol for clinical reference dosimetry of high-energy photon and electron beams. Med Phys 26(9):1847-1870.', checked: true },
    trs398: { kind: 'protocol', free: true, cite: 'IAEA (2000). Absorbed Dose Determination in External Beam Radiotherapy: An International Code of Practice for Dosimetry Based on Standards of Absorbed Dose to Water. Technical Reports Series No. 398. IAEA, Vienna.', checked: true },
    podgorsak: { kind: 'text', free: true, cite: 'Podgorsak E B (ed.) (2005). Radiation Oncology Physics: A Handbook for Teachers and Students. IAEA, Vienna.', checked: true },
  });

  BL.addRefs({ sigamani2016: { kind: 'paper', free: true, cite: 'Sigamani A et al. (2016). Surface dose measurements and comparison of unflattened and flattened photon beams. J Med Phys 41:85-91. doi:10.4103/0971-6203.181648.', checked: true } });

  // ---- small numerical helpers -----------------------------------------------------------------------------------
  // golden-section search for the largest value of f on [a, b], after a coarse scan so that a flat start does not mislead it
  function argmax(f, a, b, n) {
    n = n || 24; let bi = 0, bv = -Infinity; const dx = (b - a) / n;
    for (let i = 0; i <= n; i++) { const v = f(a + i * dx); if (v > bv) { bv = v; bi = i; } }
    let lo = a + Math.max(0, bi - 1) * dx, hi = a + Math.min(n, bi + 1) * dx; const g = 0.6180339887;
    let c = hi - g * (hi - lo), d = lo + g * (hi - lo), fc = f(c), fd = f(d);
    for (let i = 0; i < 32; i++) { if (fc > fd) { hi = d; d = c; fd = fc; c = hi - g * (hi - lo); fc = f(c); } else { lo = c; c = d; fc = fd; d = lo + g * (hi - lo); fd = f(d); } }
    return 0.5 * (lo + hi);
  }
  // monotone piecewise cubic (Fritsch-Carlson) through points; beyond the last point an exponential tail of the given length
  function pchip(xs, ys, tailLen, over) {
    const n = xs.length, h = [], dl = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); dl.push((ys[i + 1] - ys[i]) / h[i]); }
    for (let i = 1; i < n - 1; i++) { if (dl[i - 1] * dl[i] <= 0) m[i] = 0; else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / dl[i - 1] + w2 / dl[i]); } }
    const end = (h0, h1, d0, d1) => { let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1); if (s * d0 <= 0) s = 0; else if (d0 * d1 <= 0 && Math.abs(s) > 3 * Math.abs(d0)) s = 3 * d0; return s; };
    m[0] = end(h[0], h[1], dl[0], dl[1]);
    m[n - 1] = -ys[n - 1] / tailLen;
    if (over) for (const k of Object.keys(over)) m[+k] = over[k];
    return z => {
      if (z >= xs[n - 1]) return ys[n - 1] * Math.exp(-(z - xs[n - 1]) / tailLen);
      let i = 0; while (i < n - 2 && z > xs[i + 1]) i++;
      const t = (z - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
    };
  }

  // ---- the data every photon model is matched to (used by the models, by the check rows and by tools/bm_fit_models.mjs) ----
  // pdd rows: [depth cm, field side at the surface cm, SSD cm, % of maximum, citation key, READ?, tolerance in % points, note]
  // read = true: the value was read from the document's own table; false: typical, or seen only in an abstract or by a second-hand summary
  const TARGETS = {
    x6: {
      dm: [[10, 100, 1.41, 'beyer2013', true, 0.1, 'mean of three machines, CC13 chamber'], [4, 100, 1.37, 'beyer2013', true, 0.12], [40, 100, 1.32, 'beyer2013', true, 0.2], [5, 100, 1.5, 'podgorsak', true, 0.25, 'Table 6.1, 5 x 5 cm, a typical value']],
      pdd: [[10, 10, 100, 66.1, 'beyer2013', true, 0.7, 'mean of three machines'], [5, 10, 100, 86, 'podgorsak', true, 1.2, 'Table 6.4, typical, given to whole numbers'], [10, 4, 100, 61.4, 'beyer2013', true, 0.7], [10, 40, 100, 71.8, 'beyer2013', true, 1.0], [10, 10, 100, 66.4, 'kerns2016', true, 0.9, 'median of many Varian machines (base class)'],
        [0.1, 10, 100, 53, 'xiao2015', true, 4, 'dose at 1 mm; quoted from other papers; field and detector not stated']],
      tpr: [[0.666, 'beyer2013', true, 0.004]],
      of: [[3, 5, 95, 0.877, 'beyer2013', true, 1.2], [4, 5, 95, 0.904, 'beyer2013', true, 1.2], [6, 5, 95, 0.946, 'beyer2013', true, 1.0], [8, 5, 95, 0.977, 'beyer2013', true, 1.0], [15, 5, 95, 1.039, 'beyer2013', true, 1.0], [20, 5, 95, 1.067, 'beyer2013', true, 1.0], [30, 5, 95, 1.102, 'beyer2013', true, 1.0], [40, 5, 95, 1.115, 'beyer2013', true, 1.0]],
      pen: [[10, 1.5, 5.6, 'beyer2013', true, 0.3], [10, 10, 7.07, 'beyer2013', true, 0.3], [40, 1.5, 5.87, 'beyer2013', true, 0.3], [40, 10, 10.0, 'beyer2013', true, 0.3]],
    },
    x6fff: {
      dm: [[10, 100, 1.43, 'wen2015', true, 0.2, 'between 1.35 (scans of one machine) and 1.5 (manufacturer value quoted by the AAPM report)']],
      pdd: [[5, 10, 100, 84.2, 'wen2015', true, 0.8], [10, 10, 100, 63.0, 'wen2015', true, 0.8], [20, 10, 100, 34.4, 'wen2015', true, 0.8], [10, 10, 100, 64.2, 'xiao2015', true, 1.2, 'manufacturer value printed in the AAPM report', 'info'],
        [10, 1, 100, 51.7, 'wen2015', true, 1.5], [10, 3, 100, 56.2, 'wen2015', true, 1.0], [10, 20, 100, 65.8, 'wen2015', true, 1.0], [10, 40, 100, 67.3, 'wen2015', true, 1.0], [20, 3, 100, 28.7, 'wen2015', true, 1.0], [20, 40, 100, 39.6, 'wen2015', true, 1.2],
        [0.1, 10, 100, 61, 'xiao2015', true, 4, 'dose at 1 mm; quoted from other papers; field and detector not stated']],
      tpr: [[0.630, 'hrbacek2011', false, 0.004, '0.631 (abstract) and 0.628 (Feng 2016, mapping of columns uncertain)']],
      of: [[1, 5, 95, 0.765, 'wen2015', true, 2.5, 'end value of a table, small-field detector'], [40, 5, 95, 1.087, 'wen2015', true, 1.0], [2, 10, 100, 0.801, 'feng2016', false, 3.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [4, 10, 100, 0.875, 'feng2016', false, 2.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [6, 10, 100, 0.929, 'feng2016', false, 1.5, 'depth not stated in the extract; taken as 10 cm', 'info'], [20, 10, 100, 1.080, 'feng2016', false, 1.5, 'depth not stated in the extract; taken as 10 cm', 'info'], [40, 10, 100, 1.122, 'feng2016', false, 2.0, 'depth not stated in the extract; taken as 10 cm', 'info']],
      pen: [[10, 10, 3.6, 'feng2016', true, 0.4, 'measured, 80%-20%'], [20, 10, 5.1, 'feng2016', true, 0.4], [40, 10, 8.3, 'feng2016', true, 0.6], [2, 10, 2.6, 'feng2016', true, 0.4], [4, 10, 2.9, 'feng2016', true, 0.4]],
      oar: [[10, 'max', 40, 0.77, 'xiao2015', true, 0.03, 'manufacturer value, the only one found for this beam']],
    },
    x10: {
      dm: [[10, 100, 2.3, 'podgorsak', true, 0.3, 'IAEA 2.5 (nominal), another machine 2.1; no readable 10 MV value for a TrueBeam']],
      pdd: [[5, 10, 100, 91.8, 'kerns2016', true, 0.8, 'median, TB-flat class; field size not printed in the extract'], [10, 10, 100, 73.7, 'kerns2016', true, 0.7, 'median, TB-flat class; field size not printed in the extract'], [20, 10, 100, 46.3, 'kerns2016', true, 0.7, 'median, TB-flat class; field size not printed in the extract'],
        [5, 10, 100, 92, 'podgorsak', true, 1.0, 'Table 6.4, typical, given to whole numbers'], [10, 10, 100, 74, 'podgorsak', true, 1.0, 'Table 6.4, typical, given to whole numbers'], [0.1, 10, 100, 40, 'xiao2015', false, 25, 'typical, no published value found']],
      tpr: [[0.738, 'hrbacek2011', false, 0.006]],
      of: [[6, 'max', 100, 0.956, 'kerns2016', true, 1.0], [15, 'max', 100, 1.032, 'kerns2016', true, 1.0], [20, 'max', 100, 1.053, 'kerns2016', true, 1.0], [30, 'max', 100, 1.077, 'kerns2016', true, 1.2],
        [3, 5, 100, 0.885, 'hansen2021', false, 2.5, 'Table 4, measured jaw-defined TrueBeam output attributed to Glide-Hurst 2013; read from the later paper, not independently extracted from the original figure. Informational holdout: the model is about 6% low. This is total output, not a separate measurement of Sp.', 'info']],
      oar: [[5, 'max', 40, 1.029, 'kerns2016', true, 0.02], [10, 'max', 40, 1.047, 'kerns2016', true, 0.02], [15, 'max', 40, 1.056, 'kerns2016', true, 0.02]],
    },
    x10fff: {
      dm: [[10, 100, 2.21, 'beyer2013', true, 0.15, 'mean of three machines'], [40, 100, 1.99, 'beyer2013', true, 0.25]],
      pdd: [[10, 10, 100, 70.9, 'beyer2013', true, 0.7], [5, 10, 100, 90.2, 'wen2015', true, 0.8], [10, 10, 100, 70.6, 'wen2015', true, 0.8], [20, 10, 100, 42.6, 'wen2015', true, 0.8], [5, 10, 100, 90.8, 'kerns2016', true, 0.8, 'median, TB-FFF class; field size not printed in the extract'], [10, 10, 100, 71.2, 'kerns2016', true, 0.8], [20, 10, 100, 43.0, 'kerns2016', true, 0.8],
        [10, 4, 100, 67.6, 'beyer2013', true, 0.7], [10, 40, 100, 73.2, 'beyer2013', true, 0.9], [10, 1, 100, 61.2, 'wen2015', true, 1.5], [10, 3, 100, 66.3, 'wen2015', true, 1.0], [10, 20, 100, 72.0, 'wen2015', true, 1.0], [20, 3, 100, 38.0, 'wen2015', true, 1.0], [20, 40, 100, 45.8, 'wen2015', true, 1.2],
        [10, 10, 100, 71.7, 'xiao2015', true, 1.2, 'manufacturer value printed in the AAPM report', 'info']],
      tpr: [[0.705, 'beyer2013', true, 0.004]],
      of: [[3, 5, 95, 0.920, 'beyer2013', true, 1.0], [4, 5, 95, 0.947, 'beyer2013', true, 1.0], [6, 5, 95, 0.974, 'beyer2013', true, 1.0], [8, 5, 95, 0.989, 'beyer2013', true, 1.0], [15, 5, 95, 1.018, 'beyer2013', true, 1.0], [20, 5, 95, 1.030, 'beyer2013', true, 1.0], [30, 5, 95, 1.043, 'beyer2013', true, 1.0], [40, 5, 95, 1.047, 'beyer2013', true, 1.0],
        [6, 'max', 100, 0.980, 'kerns2016', true, 1.0], [15, 'max', 100, 1.015, 'kerns2016', true, 1.0], [20, 'max', 100, 1.026, 'kerns2016', true, 1.0], [30, 'max', 100, 1.034, 'kerns2016', true, 1.2],
        [1, 5, 95, 0.731, 'wen2015', true, 3.0, 'end value of a table, small-field detector'], [2, 10, 100, 0.845, 'feng2016', false, 3.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [4, 10, 100, 0.921, 'feng2016', false, 2.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [20, 10, 100, 1.049, 'feng2016', false, 1.5, 'depth not stated in the extract; taken as 10 cm', 'info']],
      pen: [[10, 10, 4.5, 'feng2016', true, 0.4, 'measured, 80%-20%'], [20, 10, 5.4, 'feng2016', true, 0.4], [40, 10, 6.6, 'feng2016', true, 0.6], [2, 10, 3.6, 'feng2016', true, 0.4], [4, 10, 3.9, 'feng2016', true, 0.4]],
      oar: [[5, 'max', 40, 0.823, 'kerns2016', true, 0.02], [10, 'max', 40, 0.632, 'kerns2016', true, 0.02], [15, 'max', 40, 0.497, 'kerns2016', true, 0.02]],
    },
    x15: {
      dm: [[10, 100, 2.78, 'beyer2013', true, 0.2], [4, 100, 2.83, 'beyer2013', true, 0.25], [40, 100, 2.02, 'beyer2013', true, 0.4]],
      pdd: [[10, 10, 100, 76.7, 'beyer2013', true, 0.7], [10, 4, 100, 74.9, 'beyer2013', true, 0.7], [10, 40, 100, 76.9, 'beyer2013', true, 0.9], [20, 10, 100, 49.8, 'beyer2013', false, 0.8, 'from TPR20,10 = 0.763 with the TRS-398 relation'], [0.1, 10, 100, 30, 'xiao2015', false, 25, 'typical, no published value found']],
      tpr: [[0.763, 'beyer2013', true, 0.004]],
      of: [[3, 5, 95, 0.874, 'beyer2013', true, 1.2], [4, 5, 95, 0.914, 'beyer2013', true, 1.2], [6, 5, 95, 0.955, 'beyer2013', true, 1.0], [8, 5, 95, 0.981, 'beyer2013', true, 1.0], [15, 5, 95, 1.030, 'beyer2013', true, 1.0], [20, 5, 95, 1.049, 'beyer2013', true, 1.0], [30, 5, 95, 1.075, 'beyer2013', true, 1.0], [40, 5, 95, 1.083, 'beyer2013', true, 1.0]],
      pen: [[10, 2.8, 6.77, 'beyer2013', true, 0.3], [10, 10, 7.6, 'beyer2013', true, 0.3], [40, 2.8, 7.07, 'beyer2013', true, 0.3], [40, 10, 8.93, 'beyer2013', true, 0.3]],
    },
    x18: {
      dm: [[10, 100, 3.3, 'podgorsak', true, 0.4, 'IAEA 3.5 (nominal); another machine 3.0']],
      pdd: [[5, 10, 100, 97, 'podgorsak', true, 1.2, 'Table 6.4, typical, given to whole numbers'], [10, 10, 100, 80, 'podgorsak', true, 1.2, 'Table 6.4, typical, given to whole numbers'], [20, 10, 100, 52.8, 'narayanasamy2016', false, 1.5, 'typical: the PDD20/PDD10 ratio (0.660) of a published 18 MV beam of another machine, applied to 80 %'], [10, 10, 100, 78.3, 'narayanasamy2016', true, 2.5, 'a different machine (published dmax 3.0 cm, PDD5 95.4, PDD20 51.7)', 'info'], [0.1, 10, 100, 25, 'xiao2015', false, 25, 'typical, no published value found']],
      tpr: [[0.78, 'trs398', false, 0.015, 'typical']],
      of: [[5, 10, 100, 0.935, 'saenz2016', true, 3.0, 'another machine (Versa HD, 10 cm depth)'], [20, 10, 100, 1.062, 'saenz2016', true, 3.0, 'another machine (Versa HD, 10 cm depth)']],
    },
    co60: {
      dm: [[10, 100, 0.5, 'podgorsak', true, 0.15, 'Table 6.4, nominal']],
      pdd: [[5, 10, 100, 80, 'podgorsak', true, 1.2, 'Table 6.4, typical, given to whole numbers'], [10, 10, 100, 59, 'podgorsak', true, 1.2, 'Table 6.4, typical, given to whole numbers'], [20, 10, 100, 29.3, 'trs398', false, 1.5, 'typical: from TPR20,10 about 0.57'], [0.1, 10, 100, 70, 'podgorsak', false, 30, 'typical, no published value found']],
      tmr: [[2.05, 5, 0.824, 'okamoto2019', true, 0.012, 'measured on a 60Co unit; the extract gives the field as 4.2 cm2 (read here as an area, side 2.05 cm); area or side is uncertain', 'info'], [2.05, 10, 0.611, 'okamoto2019', true, 0.012, 'as above', 'info'], [5.22, 5, 0.908, 'okamoto2019', true, 0.012, '27.3 cm2 field (read here as an area, side 5.22 cm); area or side is uncertain', 'info'], [5.22, 10, 0.767, 'okamoto2019', true, 0.012, 'as above', 'info']],
      tpr: [[0.57, 'trs398', false, 0.02, 'typical']],
      pen: [[10, 10, 10.0, 'okamoto2019', false, 4.0, 'typical value for a 2 cm source; the paper gives 12.8 mm (20-80 %) for 4.2 cm2 at the isocentre of its own unit']],
    },
    x7mrl: {
      dm: [[9.3, 133.5, 1.3, 'woodings2021', true, 0.1, 'also 1.30 in the RadCalc model entry of Graves et al. 2019']],
      pdd: [[10, 9.30, 133.5, 70.1, 'woodings2021', true, 1.0, '10 x 10 cm at the isocentre, SSD 133.5 cm; the paper gives 70.1 cGy per 100 MU at the isocentre against 100 at dmax'], [0.2, 9.3, 133.5, 57, 'woodings2018', false, 6, 'abstract only'], [0, 9.3, 133.5, 36, 'woodings2018', false, 6, 'entrance surface dose, abstract only']],
      tpr: [[0.705, 'powers2022', true, 0.004, '0.703 at 0 T, 0.704 (Snyder), 0.705 (n = 4 at 1.5 T)']],
    },
  };

  // Tolerances: 1% of the local value (1 mm for depths) where the published values are mutually consistent; the wider fields (40 cm) and the narrow
  // ones (3 cm and under) are given 2.5% for output factors and 2 percentage points for depth doses, because the published sets differ by that much.
  for (const id of Object.keys(TARGETS)) {
    for (const r of TARGETS[id].of || []) if (r[0] <= 4 || r[0] >= 40) r[6] = Math.max(r[6], 2.5);
    for (const r of TARGETS[id].pdd || []) if (r[1] <= 3 || r[1] >= 40) r[6] = Math.max(r[6], 2.0);
  }

  // ---- the photon model ---------------------------------------------------------------------------------------------
  // the parameters of each beam. mu, nu, ka, lam1, c10, kc, k1, so were fitted by tools/bm_fit_models.mjs; the rest are stated in the comments
  // BEGIN PHOTON PARAMS (rewritten by tools/bm_fit_models.mjs --write)
  const PHOTON = {
    x6: {id:'x6', name:'6 MV', mv:6, ssd0:100, spectrum:'mv6', a:0.0625, w:1.11, mu:0.051553, nu:-0.00013471, ka:0.84134, lam1:0.43858, c10:0.35684, kc:0.18316, lamC:0.6, k1:0.056831, k2:0, so:0.16522, kz:0.3, pen:{a:33.313, b:1.6672, c:0, kd0:0.35123, kd1:0.18399}, horn:{H:0.02, r0:6, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    x6fff: {id:'x6fff', name:'6 MV FFF', mv:6, fff:{c:20, p:1.5, q:1, kr:0.9022, kf:0.012}, ssd0:100, spectrum:'fff6', a:0.0663, w:0.985, mu:0.057061, nu:-0.00015, ka:0.73085, lam1:0.47001, c10:0.45597, kc:0.33823, lamC:0.6, k1:0.027234, k2:0, so:0.21058, kz:0.036637, pen:{a:5.9473, b:0.43115, c:0.02854, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    x10: {id:'x10', name:'10 MV', mv:10, ssd0:100, spectrum:'mv10', a:0.0555, w:1.58, mu:0.041962, nu:-0.00014762, ka:0.92647, lam1:0.68019, c10:0.25969, kc:0.5199, lamC:0.7, k1:0.062266, k2:0, so:0.7, kz:0.01, pen:{a:36, b:1.7, c:0, kd0:0.2, kd1:0.14}, horn:{H:0.063304, r0:7.5113, p:1.1467, Ld:25}, out:{tr:0.006, s:0.012}},
    x10fff: {id:'x10fff', name:'10 MV FFF', mv:10, fff:{c:9.9363, p:1.5429, q:0.67112, kr:1, kf:0.012}, ssd0:100, spectrum:'fff10', a:0.0479, w:1.11, mu:0.043448, nu:-0.00013006, ka:0.67593, lam1:0.65598, c10:0.12732, kc:1.0114, lamC:0.7, k1:0.01925, k2:0, so:0.26654, kz:0.024283, pen:{a:11.128, b:0.97746, c:-0.0041319, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    x15: {id:'x15', name:'15 MV', mv:15, ssd0:100, spectrum:'mv15', a:0.0452, w:1.52, mu:0.035044, nu:-0.000099134, ka:0.75211, lam1:0.8774, c10:0.21192, kc:0.98382, lamC:0.8, k1:0.054788, k2:0, so:0.64792, kz:2.3296e-12, pen:{a:50.432, b:0.73283, c:0, kd0:0.83095, kd1:0.08256}, horn:{H:0.07, r0:8, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    x18: {id:'x18', name:'18 MV', mv:18, ssd0:100, spectrum:'mv18', a:0.0413, w:1.71, mu:0.03228, nu:-0.000052217, ka:0.94796, lam1:1.0259, c10:0.13714, kc:0.74812, lamC:0.9, k1:0.047805, k2:0, so:0.24318, kz:0.046691, pen:{a:42, b:1.4, c:0, kd0:1, kd1:0.08}, horn:{H:0.07, r0:8, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    x7mrl: {id:'x7mrl', name:'7 MV FFF at 1.5 T', mv:7, fff:{c:17, p:1.5, q:1, kr:1.2, kf:0.012}, machine:'Generic 1.5 T MR-linac', sad:143.5, ssd0:133.5, B:1.5, spectrum:null, a:0.04, w:0.85, mu:0.04464, nu:-0.00015, ka:1, pb:1.2339, lam1:0.4051, c10:0.36159, kc:0.4, lamC:0.4, k1:0.01, k2:0, so:0.3, kz:0.02, pen:{a:21, b:0.9, c:0.02, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}, shift:{d0:1.5, s0:0.1, k:0.0052}, asym:0.5},
    co60: {id:'co60', name:'Cobalt-60', mv:1.25, machine:'Generic cobalt unit', sad:100, ssd0:100, spectrum:'co60', a:0.116, w:1.07, mu:0.071043, nu:-0.00015, ka:0.8507, lam1:0.14644, c10:0.29913, kc:0.3, lamC:0.4, k1:0.03, k2:0, so:0.2, kz:0.02, pen:{a:100, b:0, c:0, kd0:5, kd1:0}, out:{tr:0.01, s:0.016}},
  };
  // END PHOTON PARAMS

  function photon(p) {
    const f0 = p.ssd0, sad = p.sad || 100, a = p.a * (p.ka || 1), w = p.w, nu = p.nu || 0, mu = p.mu;
    const spr = (z, s) => a * z * s / (w * s + z + 1e-9);
    const cOf = s => Math.min(0.95, p.c10 * Math.pow(Math.max(s, 0.5) / 10, p.kc));
    const pb = p.pb || 1, bu = (z, s) => 1 - Math.exp(-Math.pow(z / p.lam1, pb)) + cOf(s) * Math.exp(-z / p.lamC);
    // attenuation exponent; if the hardening term is negative the slope is not allowed to go below a tenth of mu
    const zcap = nu < 0 ? 0.9 * mu / (-2 * nu) : Infinity, ecap = mu * zcap + nu * zcap * zcap, scap = mu + 2 * nu * zcap;
    const att = z => Math.exp(-(z <= zcap ? mu * z + nu * z * z : ecap + scap * (z - zcap)));
    // Secondary electrons have a finite lateral range: their spread reaches equilibrium after build-up.
    // Average min(z, R) over a uniform effective range R in [2.5, 3.5] cm. This idealised
    // range mixture has mean 3 cm and a continuous slope; it is not a measured electron-range spectrum.
    const rangeDepth = z => z <= 2.5 ? z : z >= 3.5 ? 3 : z - 0.5 * (z - 2.5) ** 2;
    const smz = (z, sz) => Math.pow(erf(sz / (2 * SQ2 * p.so * (1 + (p.kz || 0) * (p.mv === 6 && !p.fff ? rangeDepth(z) : z)))), 2);
    const surface = p.surface || (p.mv === 6 && !p.fff ? 0.173 : p.mv === 10 && !p.fff ? 0.134 : null);
    // A short surface correction separates the entrance boundary from the fitted 1 mm and deeper build-up.
    const surfScale = surface === null ? 1 : surface / (bu(0, 10) / bu(1.5, 10) * att(0) / att(1.5) * Math.pow((f0 + 1.5) / f0, 2));
    const entrance = z => 1 - (1 - surfScale) * Math.exp(-z / 0.03);
    const D = (z, s, f) => { const sz = s * (f + z) / f; return entrance(z) * bu(z, s) * att(z) * (1 + spr(z, sz)) * smz(z, sz) * Math.pow((f0 + 1.5) / (f + z), 2); };
    const cache = new Map();
    function peak(s, f) {
      const key = s.toFixed(3) + '|' + f.toFixed(1); let r = cache.get(key);
      if (!r) { const z = argmax(t => D(t, s, f), 0.02, 9, 36); r = { z: z, v: D(z, s, f) }; if (cache.size > 600) cache.clear(); cache.set(key, r); }
      return r;
    }
    const surf = fs => clamp(isn(fs) ? fs : 10, 0.3, 80);
    // collimator scatter, small-field loss, and the pieces of the output factor
    const sc = fs => { const l = Math.log(clamp(isn(fs) ? fs : 10, 0.5, 80) / 10); return Math.max(0.5, 1 + p.k1 * l + p.k2 * l * l); };
        const ref = () => peak(10 * f0 / sad, f0).v;
    const scp = fs => { const s = clamp(isn(fs) ? fs : 10, 0.2, 80); return sc(s) * peak(s * f0 / sad, f0).v / ref(); };
    // ---- profiles
    const horn = (r, d, dm) => { const H = p.horn.H * (d > dm ? Math.exp(-(d - dm) / p.horn.Ld) : 1); return 1 + H * (1 - Math.exp(-Math.pow(Math.min(r, 40) / p.horn.r0, p.horn.p))); };
    const fff = (r, d, dm) => { const F = p.fff, k = F.kr, g = Math.max(0.5, 1 - F.kf * Math.max(0, d - dm)); return Math.pow(Math.pow(1 + Math.pow(Math.min(r, 40) * k / F.c, F.p), -F.q), g); };
    const shapeAt = (r, d) => { const dm = m.dmax(10); return p.fff ? fff(r, d, dm) : p.horn ? horn(r, d, dm) / horn(0, d, dm) : 1; };
    const shiftAt = d => p.shift ? Math.max(0.05, p.shift.s0 + p.shift.k * (d - p.shift.d0)) : 0;
    const penMm = (d, fs) => { const q = p.pen, P = q.a + q.b * fs + q.c * fs * fs, kd = q.kd0 + q.kd1 * fs; return Math.sqrt(Math.max(2.5, P + kd * (d - 10))); };
    const sigmaOf = (d, fs) => penMm(d, clamp(fs, 0.5, 60)) / 10 / 1.6832;
    const edge = (u, h, sl, sr) => 0.5 * (erf((u + h) / (SQ2 * sl)) - erf((u - h) / (SQ2 * sr)));
    function plane(x, y, d, fx, fy, f, axisFirst) {
      const mag = (f + d) / sad, hx = 0.5 * fx * mag, hy = 0.5 * fy * mag, sh = axisFirst ? shiftAt(d) : 0;
      const sx = sigmaOf(d, fx), sy = sigmaOf(d, fy), as = axisFirst && p.asym ? p.asym / 10 / 1.6832 : 0;
      const u = x - sh, ex = edge(u, hx, Math.max(0.05, sx - as), sx + as), ey = edge(y, hy, sy, sy), e = ex * ey;
      const r = Math.hypot(u, y) / mag, eq = 2 * fx * fy / (fx + fy);
      const out = Math.hypot(Math.max(0, Math.abs(u) - hx), Math.max(0, Math.abs(y) - hy));
      const tail = p.out.tr + p.out.s * Math.sqrt(eq / 10) * (0.4 + Math.min(d, 20) / 20) * Math.exp(-out / (3 + 0.15 * eq));
      return shapeAt(r, d) * e + (1 - e) * tail;
    }
    const m = {
      id: p.id, name: p.name, kind: 'photon', fff: !!p.fff, nominal: p.mv, machine: p.machine || 'Generic C-arm linac', sad: sad, ssd0: f0, B: p.B || 0,
      matched: '', refs: [], spectrum: p.spectrum || null, quality: {}, cal: {}, check: [],
      dmax(fs) { return peak(surf(fs), f0).z; },
      pdd(d, fs, ssd) { const s = surf(fs), f = isn(ssd) && ssd > 20 ? ssd : f0, z = clamp(isn(d) ? d : 0, 0, 80), pk = peak(s, f); return 100 * D(z, s, f) / pk.v; },
      tpr(d, fs) { const s = surf(fs), T = z => bu(z, s) * att(z) * (1 + spr(z, s)) * smz(z, s); return T(clamp(isn(d) ? d : 10, 0, 80)) / T(10); },
      sc: sc, scp: scp, sp(fs) { return scp(fs) / sc(fs); },
      shape(r) { return shapeAt(Math.abs(r), m.dmax(10)); },
      shift(d) { return shiftAt(d); },
      penumbra(d, fs) { return penMm(clamp(d, 0, 60), clamp(fs || 10, 0.5, 60)); },
      oar(x, d, fs, ssd, axis) {
        const f = isn(ssd) && ssd > 20 ? ssd : f0, z = clamp(isn(d) ? d : 10, 0, 80), s = clamp(isn(fs) ? fs : 10, 0.3, 80), first = axis !== 'y';
        const num = first ? plane(x, 0, z, s, s, f, true) : plane(0, x, z, s, s, f, true), den = plane(0, 0, z, s, s, f, true);
        return num / den;
      },
      dose(x, y, d, o) {
        o = o || {}; const fx = clamp(o.fx || 10, 0.3, 80), fy = clamp(o.fy || fx, 0.3, 80), f = isn(o.ssd) && o.ssd > 20 ? o.ssd : f0, z = clamp(isn(d) ? d : 0, 0, 80), eq = 2 * fx * fy / (fx + fy);
        const ax = sc(eq) * D(z, eq * f / sad, f) / ref();
        return ax * plane(x || 0, y || 0, z, fx, fy, f, true) / plane(0, 0, z, fx, fy, f, true);
      },
    };
    m.cal = { ssd: f0, depth: m.dmax(10 * f0 / sad), fs: 10 };
    m.quality = { tpr2010: m.tpr(20, 10), dd10x: m.pdd(10, 10 * f0 / sad, f0) };
    return m;
  }

  // ---- check rows: the published value against the model's own value, worked out when the page is opened ----------------------
  // tol is the allowed difference in the row's unit (an absolute number). A row marked info is shown but is not part of the pass test:
  // it is a published value from a different machine or of doubtful definition, which the model is not meant to reproduce.
  const noteOf = (r, i) => (typeof r[i] === 'string' && r[i] !== 'info' ? r[i] : '');
  function fmtDepth(z) { return Math.round(z * 10) + ' mm'; }
  function photonRows(m, p) {
    const T = TARGETS[p.id] || {}, rows = [], isI = r => r[r.length - 1] === 'info';
    const f2 = (s, ssd) => s + ' × ' + s + ' cm at the surface, SSD ' + ssd + ' cm';
    const push = (r, o) => { if (isI(r)) o.info = true; rows.push(o); };
    for (const r of T.dm || []) push(r, { what: 'Depth of maximum dose', conditions: f2(r[0], r[1]), published: r[2], model: s => s.dmax(r[0]), unit: 'cm', cite: r[3], read: r[4], tol: r[5], note: noteOf(r, 6) });
    for (const r of T.pdd || []) push(r, { what: r[0] < 1 ? 'Dose at ' + fmtDepth(r[0]) + ' depth, % of maximum' : 'Percentage depth dose at ' + r[0] + ' cm', conditions: f2(r[1], r[2]), published: r[3], model: s => s.pdd(r[0], r[1], r[2]), unit: '%', cite: r[4], read: r[5], tol: r[6], note: noteOf(r, 7) });
    for (const r of T.tpr || []) push(r, { what: 'TPR20,10', conditions: '10 × 10 cm field at the point of measurement; the model\'s own TPR curve', published: r[0], model: s => s.tpr(20, 10), unit: '', cite: r[1], read: r[2], tol: r[3], note: noteOf(r, 4) });
    for (const r of T.tmr || []) push(r, { what: 'Tissue-maximum ratio at ' + r[1] + ' cm', conditions: 'field of ' + r[0] + ' cm side at the axis', published: r[2], model: s => s.tpr(r[1], r[0]) / s.tpr(s.dmax(r[0]), r[0]), unit: '', cite: r[3], read: r[4], tol: r[5], note: noteOf(r, 6) });
    for (const r of T.of || []) push(r, { what: r[1] === 'max' ? 'Output factor at the depth of maximum' : 'Output factor at ' + r[1] + ' cm depth', conditions: r[0] + ' × ' + r[0] + ' cm at the isocentre distance' + (r[1] === 'max' ? '' : ', SSD ' + r[2] + ' cm') + ', relative to 10 × 10 cm', published: r[3],
      model: s => (r[1] === 'max' ? s.scp(r[0]) : s.dose(0, 0, r[1], { fx: r[0], ssd: r[2] }) / s.dose(0, 0, r[1], { fx: 10, ssd: r[2] })), unit: '', cite: r[4], read: r[5], tol: +(r[3] * r[6] / 100).toFixed(4), note: noteOf(r, 7) });
    for (const r of T.pen || []) push(r, { what: 'Penumbra, 80% to 20%', conditions: r[0] + ' × ' + r[0] + ' cm field at ' + r[1] + ' cm depth', published: r[2], model: s => s.penumbra(r[1], r[0]), unit: 'mm', cite: r[3], read: r[4], tol: r[5], note: noteOf(r, 6) });
    for (const r of T.oar || []) push(r, { what: 'Dose ' + r[0] + ' cm off the axis, relative to the axis', conditions: r[2] + ' × ' + r[2] + ' cm field, at the depth of maximum', published: r[3], model: s => s.oar(r[0], s.dmax(r[2]), r[2], 100), unit: '', cite: r[4], read: r[5], tol: r[6], note: noteOf(r, 7), info: p.id === 'x6fff' ? false : undefined });
    return rows;
  }
  // extra rows that come from a formula rather than from the TARGETS table
  function extraRows(m, p) {
    const rows = [];
    if (p.id === 'x7mrl') {
      rows.push({ what: 'Crossline shift of the profile, 1 × 1 cm field', conditions: '15 mm depth', published: 1.0, model: s => 10 * s.shift(1.5), unit: 'mm', cite: 'roberts2021', read: true, tol: 0.3, note: 'in the model the shift depends on depth only; the field-size dependence is not separated' });
      rows.push({ what: 'Crossline shift of the profile, 10 × 10 cm field', conditions: '150 mm depth', published: 1.7, model: s => 10 * s.shift(15), unit: 'mm', cite: 'roberts2021', read: true, tol: 0.3 });
      rows.push({ what: 'Crossline shift, mean over fields 1 × 1 to 57 × 22 cm', conditions: 'depth not stated in the abstract', published: 2.4, model: s => 10 * s.shift(10), unit: 'mm', cite: 'woodings2018', read: false, tol: 0.3, info: true, note: 'abstract only; this figure and the two above were not reconciled' });
      rows.push({ what: 'Difference between the two penumbra widths', conditions: '10 × 10 cm field', published: 1.0, model: s => s.asymmetryMm, unit: 'mm', cite: 'roberts2021', read: true, tol: 0.2, note: 'which side is wider is not stated in the notes; the model puts the wider side at +x' });
      rows.push({ what: 'TPR10,5', conditions: '10 × 10 cm field', published: 0.858, model: s => 1 / s.tpr(5, 10), unit: '', cite: 'powers2022', read: true, tol: 0.008 });
      rows.push({ what: 'Penumbra, 20% to 80%, small fields', conditions: '10 cm depth; field size not stated, compared at 3 × 3 cm', published: 5.0, model: s => s.penumbra(10, 3), unit: 'mm', cite: 'woodings2018', read: false, tol: 0.8, note: 'abstract only' });
    }
    if (p.fff && p.id !== 'x7mrl') rows.push({ what: 'Dose 10 cm off the axis, manufacturer value', conditions: '40 × 40 cm field at the depth of maximum', published: p.id === 'x10fff' ? 0.60 : 0.77, model: s => s.oar(10, s.dmax(40), 40, 100), unit: '', cite: 'xiao2015', read: true, tol: 0.03, info: p.id === 'x10fff', note: p.id === 'x10fff' ? 'manufacturer-supplied; lower than the IROC-Houston median of 0.632 that the model follows (out of family, not fitted)' : 'manufacturer-supplied, the only value found for this beam; the model is set to it' });
    if (p.id === 'x15' || p.id === 'x18') rows.push({ what: '%dd(10)x from the TG-51 interim relation', conditions: '1.267 %dd(10) - 20.0 for 75% < %dd(10) <= 89%, applied to the published %dd(10)', published: p.id === 'x15' ? 1.267 * 76.7 - 20.0 : 1.267 * 80 - 20.0, model: s => s.quality.dd10xTG51, unit: '%', cite: 'tg51', read: true, tol: 0.8 });
    return rows.filter(r => isFinite(r.published));
  }
  const REFS_OF = {
    x6: ['beyer2013', 'podgorsak', 'kerns2016', 'xiao2015', 'constantin2011', 'trs398', 'tg51'],
    x6fff: ['wen2015', 'xiao2015', 'hrbacek2011', 'feng2016', 'trs398'],
    x10: ['kerns2016', 'podgorsak', 'hrbacek2011', 'xiao2015', 'hansen2021'],
    x10fff: ['beyer2013', 'wen2015', 'kerns2016', 'feng2016', 'xiao2015'],
    x15: ['beyer2013', 'tg51', 'trs398'],
    x18: ['podgorsak', 'narayanasamy2016', 'saenz2016', 'trs398', 'tg51'],
    co60: ['podgorsak', 'okamoto2019', 'trs398'],
    x7mrl: ['powers2022', 'woodings2021', 'woodings2018', 'snyder2020', 'roberts2021'],
  };
  const MATCHED = {
    x6: 'Depth of maximum, depth doses at 5 and 10 cm, the change of depth dose and output with field size, and the penumbra are fitted to published TrueBeam values (Beyer 2013) and the IAEA handbook table, with the scatter shape from this program\'s Monte Carlo engine; the horn, the dose at 1 mm depth and the out-of-field dose are typical, not read from a document. The entrance boundary is approximately matched to Sigamani 2016; the small-field lateral spread saturates after a typical 3 cm, but output below 2 cm is not validated.',
    x6fff: 'Depth doses at 5, 10 and 20 cm and their change with field size, output factors and penumbra are fitted to published TrueBeam-based measurements (Wen 2015, Feng 2016, Hrbacek 2011) and the off-axis ratio to the single manufacturer value in Xiao 2015; the manufacturer\'s own 10 cm dose (64.2%) is out of family with the measured 63.0% and was not fitted.',
    x10: 'Depth doses, output factors and the horn at the depth of maximum are fitted to the IROC-Houston medians for a flattened 10 MV beam (Kerns 2016) and the IAEA handbook table; the depth of maximum is a compromise between published values (2.1 to 2.5 cm), and the penumbra, the change of depth dose with field size and the out-of-field dose are typical or follow the 6 and 15 MV beams. The entrance boundary is approximately matched to Sigamani 2016. Fitted output targets start at 6 cm. At 3 cm the output at 5 cm depth is about 6% below the measured TrueBeam value reproduced by Hansen 2021, shown for information. Sp at 3 cm remains an extrapolation including lateral loss; separate head-scatter and water-output measurements under matching conditions are needed to establish its correction.',
    x10fff: 'Depth doses, their change with field size, output factors, penumbra and the off-axis ratios at the depth of maximum are fitted to published 10 MV FFF measurements (Beyer 2013, Wen 2015, Kerns 2016, Feng 2016); the fall of the profile with depth, the out-of-field dose and the small-field output (the sources disagree by about 3%) are typical.',
    x15: 'Depth of maximum, depth dose at 10 cm, TPR20,10, their change with field size, the output factors at 5 cm depth and the penumbra are fitted to Beyer 2013; the depth dose at 5 cm, the horn and the out-of-field dose are typical.',
    x18: 'Depth doses at 5 and 10 cm and the depth of maximum are matched to the IAEA handbook table; the depth dose at 20 cm (typical, from the 20 to 10 cm ratio of another published beam), the output factors (those of a different machine), the penumbra and the profile are typical.',
    co60: 'Depth doses at 5 and 10 cm and the depth of maximum are matched to the IAEA handbook table and the depth dose at 20 cm to a typical TPR20,10 of 0.57; the change with field size comes from this program\'s Monte Carlo engine, and the penumbra (for a 2 cm source) is typical; published tissue-maximum ratios of a 60Co unit were read but their field sizes are uncertain, so they are shown and not fitted.',
    x7mrl: 'TPR20,10 (0.705), depth of maximum (1.3 cm), the 10 cm dose (70.1%), the entrance dose, and the crossline shift and penumbra difference in the 1.5 T field are matched to published MR-linac papers; the depth doses at 5 and 20 cm, output factors, penumbra and profile shape were not readable as tables and are typical.',
  };
  function finishPhoton(p) {
    const m = photon(p), f0 = p.ssd0, sad = p.sad || 100;
    m.matched = MATCHED[p.id]; m.refs = REFS_OF[p.id].concat((p.mv === 6 || p.mv === 10) && !p.fff ? ['sigamani2016'] : []); m.asymmetryMm = p.asym ? 2 * p.asym : 0;
    const d10 = m.pdd(10, 10 * f0 / sad, f0);
    m.quality.dd10x = d10; m.quality.dd10xTG51 = d10 > 75 && d10 <= 89 ? 1.267 * d10 - 20.0 : d10;
    m.check = photonRows(m, p).concat(extraRows(m, p));
    return BL.beams.add(m);
  }

  // ---- electrons ---------------------------------------------------------------------------------------------------------
  // The depth dose is a smooth curve through the points that an electron beam is described by (surface dose, R100, R90, R80, R50 and the practical
  // range Rp, with the bremsstrahlung tail). A field smaller than the lateral spread of the electrons loses dose on the axis: the pencil-beam
  // result for a square field is erf(s / (2 sqrt(2) sigma))^2 with sigma growing with depth, using the same sigma as the profile, 0.58 + 0.1 z / sqrt(E/6) cm (typical, not fitted).
  const ELEC = {
    e6: { id: 'e6', name: '6 MeV electrons', mev: 6, r100: 1.2, r90: 1.7, r80: 1.8, r50: 2.2, rp: 2.9, ds: 81, tail: 0.9 },
    e9: { id: 'e9', name: '9 MeV electrons', mev: 9, r100: 1.8, r90: 2.75, r80: 2.95, r50: 3.45, rp: 4.4, ds: 84.5, tail: 1.3 },
    e12: { id: 'e12', name: '12 MeV electrons', mev: 12, r100: 2.4, r90: 3.7, r80: 4.1, r50: 4.8, rp: 6.0, ds: 90, tail: 2.2 },
    e16: { id: 'e16', name: '16 MeV electrons', mev: 16, r100: 2.8, r90: 4.97, r80: 5.43, r50: 6.5, rp: 8.03, ds: 93.3, tail: 3.5 },
    e20: { id: 'e20', name: '20 MeV electrons', mev: 20, r100: 2.6, r90: 6.03, r80: 6.37, r50: 8.1, rp: 10.17, ds: 97, tail: 4.0 },
  };
  // published electron values; iaea: [R90, R80, R50, Rp, surface dose, read?]; hu: Clinac 21EX [R90, R80, R50, R10]; pen: [penumbra mm, half of R90 cm]
  const EPUB = {
    e6: { iaea: [1.7, 1.8, 2.2, 2.9, 81, true], r100: [1.2, 'narayanasamy2016', true], tail: [0.9, 'narayanasamy2016', true], pen: [11.2, 0.85], hu: [1.84, 2.03, 2.40, 2.93] },
    e9: { iaea: [2.75, 2.95, 3.45, 4.4, 84.5, false], r100: [1.8, 'narayanasamy2016', true], tail: [1.3, 'narayanasamy2016', true], pen: [10.4, 1.3], hu: [2.84, 3.10, 3.63, 4.37] },
    e12: { iaea: [3.7, 4.1, 4.8, 6.0, 90, true], r100: [2.4, 'narayanasamy2016', true], tail: [2.2, 'narayanasamy2016', true], pen: [10.1, 1.75], hu: [3.97, 4.33, 5.05, 6.06] },
    e16: { iaea: [4.97, 5.43, 6.5, 8.03, 93.3, false], hu: [5.12, 5.66, 6.67, 8.06] },
    e20: { iaea: [6.03, 6.37, 8.1, 10.17, 97, false], hu: [5.9, 6.85, 8.37, 10.35] },
  };
  const MATCHED_E = {
    e6: 'R90, R80, R50, Rp and surface dose follow the IAEA handbook Table 8.2 row for 6 MeV, and the depth of maximum and bremsstrahlung tail follow a published Versa HD table; the profile penumbra follows its 20 × 20 applicator values, and the lateral loss of small fields is a typical pencil-beam estimate.',
    e9: 'Interpolated between the IAEA handbook Table 8.2 rows for 8 and 10 MeV (typical, not a printed row); the depth of maximum and bremsstrahlung tail follow a published Versa HD table; the penumbra follows its 20 × 20 applicator values and the lateral loss of small fields is a typical pencil-beam estimate.',
    e12: 'R90, R80, R50, Rp and surface dose follow the IAEA handbook Table 8.2 row for 12 MeV, and the depth of maximum and bremsstrahlung tail follow a published Versa HD table; the profile penumbra follows its 20 × 20 applicator values, and the lateral loss of small fields is a typical pencil-beam estimate.',
    e16: 'Interpolated between the IAEA handbook Table 8.2 rows for 15 and 18 MeV (typical, not a printed row); the depth of maximum and the bremsstrahlung tail (below the 4% the handbook gives for a dual-foil machine at 20 MeV) are typical, and the lateral loss of small fields is a typical pencil-beam estimate.',
    e20: 'Extrapolated from the IAEA handbook Table 8.2 rows for 15 and 18 MeV (typical, not a printed row; a published Clinac 21EX measurement is shown for comparison); the depth of maximum is typical, the bremsstrahlung tail is held at the 4% the handbook quotes for 20 MeV, and the lateral loss of small fields is a typical pencil-beam estimate.',
  };
  function electron(p) {
    const Rp = p.rp, G = 30 / Math.max(0.05, p.r50 - p.r80), rm = p.r50 + 0.7 * (Rp - p.r50), vm = 50 - G * (rm - p.r50);
    const S = z => z, tl = p.tail, xs = [0, p.r100, p.r90, p.r80, p.r50, S(rm), S(Rp), S(Rp + 0.3 * (Rp - p.r50)) + 0.25], ys = [p.ds, 100, 90, 80, 50, Math.max(vm, tl + 6), tl + 2, tl];
    const Dinf = pchip(xs, ys, 20, { 3: -G, 4: -G, 5: -G });
    const sg = z => 0.58 + 0.1 * z / Math.sqrt(p.mev / 6);
    // Integrate the same Gaussian used by the profile over the divergent field.
    const lat1 = (z, s, f) => erf(s * (f + z) / 100 / (2 * SQ2 * sg(z))), lat = (z, s, f) => lat1(z, s, f) / lat1(z, 10, f);
    const axial = (z, s, f) => Dinf(z) * lat(z, s, f) ** 2 * Math.pow((100 + z) / (f + z), 2);
    const cache = new Map();
    function peak(s, f = 100) { const key = s.toFixed(3) + '|' + f; let r = cache.get(key); if (!r) { const z = argmax(t => axial(t, s, f), 0, Rp * 0.95, 60); r = { z: z, v: axial(z, s, f) }; if (cache.size > 300) cache.clear(); cache.set(key, r); } return r; }
    const head = s => 1 + 0.01 * Math.log(s / 10);
    const eside = s => clamp(isn(s) ? s : 10, 0.5, 60);
    const scp = fs => { const s = eside(fs); return peak(s).v * head(s) / peak(10).v; };
    const edge = (u, h, z) => 0.5 * (erf((u + h) / (SQ2 * sg(z))) - erf((u - h) / (SQ2 * sg(z))));
    const leak = 0.004 * p.tail;
    function plane(x, y, z, fx, fy, f) { const mag = (f + z) / 100, e = edge(x, 0.5 * fx * mag, z) * edge(y, 0.5 * fy * mag, z); return e + (1 - e) * leak; }
    const R50 = p.r50, E0 = 2.33 * R50;
    const m = {
      id: p.id, name: p.name, kind: 'electron', fff: false, nominal: p.mev, machine: 'Generic C-arm linac', sad: 100, ssd0: 100, B: 0,
      matched: MATCHED_E[p.id] || '', refs: ['podgorsak', 'narayanasamy2016', 'hu2008'], spectrum: null, quality: { R50: R50, Rp: Rp, E0: E0 }, cal: {}, check: [],
      dmax(fs, ssd) { return peak(eside(fs), isn(ssd) && ssd > 20 ? ssd : 100).z; },
      pdd(d, fs, ssd) { const s = eside(fs), f = isn(ssd) && ssd > 20 ? ssd : 100, z = clamp(isn(d) ? d : 0, 0, 60), pk = peak(s, f); return 100 * axial(z, s, f) / pk.v; },
      tpr() { return NaN; }, sc() { return 1; }, scp: scp, sp(fs) { return scp(fs); },
      cutout(applicator, cut) { return scp(cut) / scp(applicator); },
      penumbra(d) { return 10 * 1.6832 * sg(clamp(d, 0, 60)); },
      shape() { return 1; },
      oar(x, d, fs, ssd, axis) { const f = isn(ssd) && ssd > 20 ? ssd : 100, z = clamp(isn(d) ? d : 0, 0, 60), s = eside(fs); return plane(x, 0, z, s, s, f) / plane(0, 0, z, s, s, f); },
      dose(x, y, d, o) {
        o = o || {}; const fx = eside(o.fx || 10), fy = eside(o.fy || fx), f = isn(o.ssd) && o.ssd > 20 ? o.ssd : 100, z = clamp(isn(d) ? d : 0, 0, 60), eq = 2 * fx * fy / (fx + fy);
        const ax = axial(z, eq, f) * head(eq) / peak(10).v;
        return ax * plane(x || 0, y || 0, z, fx, fy, f) / plane(0, 0, z, fx, fy, f);
      },
    };
    m.cal = { ssd: 100, depth: m.dmax(10), fs: 10 };
    return m;
  }
  // depth (cm) beyond the maximum at which the curve falls to the given level (% of the maximum)
  function depthAt(m, level, fs) {
    const dm = m.dmax(fs || 10); let a = dm, b = dm + 0.05; const f = z => m.pdd(z, fs || 10, 100) - level;
    while (b < 40 && f(b) > 0) { a = b; b += 0.1; }
    for (let i = 0; i < 40; i++) { const c = 0.5 * (a + b); if (f(c) > 0) a = c; else b = c; }
    return 0.5 * (a + b);
  }
  // practical range, worked out the way the program's analysis tools do: the tangent through the steepest fall between 80% and 20% meets the bremsstrahlung tail
  function rpTangent(m) {
    const dm = m.dmax(10); let best = 0, bz = dm, bv = 0;
    for (let z = dm; z <= m.quality.Rp + 1; z += 0.01) { const v = m.pdd(z, 10, 100); if (v > 80 || v < 20) continue; const s = (m.pdd(z - 0.01, 10, 100) - m.pdd(z + 0.01, 10, 100)) / 0.02; if (s > best) { best = s; bz = z; bv = v; } }
    const r0 = bz + bv / best, tail = m.pdd(1.1 * r0 + 0.3, 10, 100), x = bz + (bv - tail) / best; return x > m.quality.R50 && x <= r0 ? x : r0;
  }
  function finishElectron(p) {
    const m = electron(p), P = EPUB[p.id], rows = [];
    const cond = '10 × 10 cm applicator, SSD 100 cm', iaea = P.iaea, rd = iaea[5], c = 'podgorsak', how = rd ? 'IAEA handbook Table 8.2' : 'interpolated or extrapolated from the printed rows of IAEA handbook Table 8.2';
    const E = (what, pub, fn, unit, tol, cite, read, note, info) => rows.push({ what: what, conditions: cond, published: pub, model: fn, unit: unit, cite: cite, read: read, tol: tol, note: note || '', info: !!info });
    E('R90, depth of the 90% dose', iaea[0], s => depthAt(s, 90), 'cm', 0.1, c, rd, how); E('R80, depth of the 80% dose', iaea[1], s => depthAt(s, 80), 'cm', 0.1, c, rd, how);
    E('R50, depth of the 50% dose', iaea[2], s => depthAt(s, 50), 'cm', 0.1, c, rd, how);
    E('Practical range Rp (tangent at the steepest fall meets the bremsstrahlung level)', iaea[3], s => rpTangent(s), 'cm', 0.15, c, rd, how);
    E('Dose at the surface', iaea[4], s => s.pdd(0, 10, 100), '%', 1.5, c, rd, how);
    E('Mean energy at the surface, 2.33 R50', 2.33 * iaea[2], s => s.quality.E0, 'MeV', 0.15, c, rd, 'IAEA handbook Eq. 8.6 applied to the R50 above');
    if (P.r100) E('Depth of the maximum, R100', P.r100[0], s => s.dmax(10), 'cm', 0.25, P.r100[1], P.r100[2], 'a different machine; the handbook table does not give R100');
    else E('Depth of the maximum, R100', p.r100, s => s.dmax(10), 'cm', 0.5, 'podgorsak', false, 'typical; no published table read gives it for this energy');
    if (P.tail) E('Dose at Rp + 2 cm (bremsstrahlung)', P.tail[0], s => s.pdd(s.quality.Rp + 2, 10, 100), '%', 0.5, P.tail[1], P.tail[2], 'Dx of a published Versa HD table');
    if (p.id === 'e20') rows.push({ what: 'Dose at Rp + 2 cm (bremsstrahlung): upper limit', conditions: cond, published: 4, model: s => s.pdd(s.quality.Rp + 2, 10, 100), unit: '%', cite: 'podgorsak', read: true, tol: 0, bound: 'max', note: 'the handbook says less than 4% at 20 MeV for a dual-foil machine' });
    if (P.pen) rows.push({ what: 'Penumbra at half of R90', conditions: '20 × 20 cm applicator; the 80% to 20% definition is not stated in the extract', published: P.pen[0], model: s => s.penumbra(P.pen[1]), unit: 'mm', cite: 'narayanasamy2016', read: true, tol: 2.0, note: 'the model\'s penumbra is the same for every applicator' });
    const hu = P.hu;
    rows.push({ what: 'R90 of a Clinac 21EX', conditions: cond + ', mean of four machines', published: hu[0], model: s => depthAt(s, 90), unit: 'cm', cite: 'hu2008', read: true, tol: 0.2, info: true, note: 'a different machine from the handbook\'s typical beam; shown to indicate the machine-to-machine spread' });
    rows.push({ what: 'R80 of a Clinac 21EX', conditions: cond, published: hu[1], model: s => depthAt(s, 80), unit: 'cm', cite: 'hu2008', read: true, tol: 0.2, info: true });
    rows.push({ what: 'R50 of a Clinac 21EX', conditions: cond, published: hu[2], model: s => depthAt(s, 50), unit: 'cm', cite: 'hu2008', read: true, tol: 0.2, info: true });
    rows.push({ what: 'R10 of a Clinac 21EX, compared with Rp', conditions: cond, published: hu[3], model: s => s.quality.Rp, unit: 'cm', cite: 'hu2008', read: true, tol: 0.3, info: true, note: 'R10 is close to Rp (0.03 and 0.06 cm apart for 6 and 12 MeV in the handbook table)' });
    m.check = rows;
    return BL.beams.add(m);
  }
  BL.beams.makePhoton = photon; BL.beams.makeElectron = electron; BL.beams.PHOTON = PHOTON; BL.beams.ELECTRON = ELEC; BL.beams.targets = TARGETS;
  BL.beams.pchip = pchip; BL.beams.argmax = argmax; BL.beams.depthAt = depthAt; BL.beams.rpTangent = rpTangent;
  for (const id of Object.keys(PHOTON)) finishPhoton(PHOTON[id]);
  for (const id of Object.keys(ELEC)) finishElectron(ELEC[id]);
})();
