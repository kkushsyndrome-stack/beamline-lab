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
    x10: ['kerns2016', 'podgorsak', 'hrbacek2011', 'xiao2015'],
    x10fff: ['beyer2013', 'wen2015', 'kerns2016', 'feng2016', 'xiao2015'],
    x15: ['beyer2013', 'tg51', 'trs398'],
    x18: ['podgorsak', 'narayanasamy2016', 'trs398', 'tg51'],
    co60: ['podgorsak', 'okamoto2019', 'trs398'],
    x7mrl: ['powers2022', 'woodings2021', 'woodings2018', 'snyder2020', 'roberts2021'],
  };
  const MATCHED = {
    x6: 'Depth of maximum, depth doses at 5 and 10 cm, the change of depth dose and output with field size, and the penumbra are fitted to published TrueBeam values (Beyer 2013) and the IAEA handbook table, with the scatter shape from this program\'s Monte Carlo engine; the horn, the dose at 1 mm depth and the out-of-field dose are typical, not read from a document.',
    x6fff: 'Depth doses at 5, 10 and 20 cm and their change with field size, output factors and penumbra are fitted to published TrueBeam-based measurements (Wen 2015, Feng 2016, Hrbacek 2011) and the off-axis ratio to the single manufacturer value in Xiao 2015; the manufacturer\'s own 10 cm dose (64.2%) is out of family with the measured 63.0% and was not fitted.',
    x10: 'Depth doses, output factors and the horn at the depth of maximum are fitted to the IROC-Houston medians for a flattened 10 MV beam (Kerns 2016) and the IAEA handbook table; the depth of maximum is a compromise between published values (2.1 to 2.5 cm), and the penumbra, the change of depth dose with field size and the out-of-field dose are typical or follow the 6 and 15 MV beams.',
    x10fff: 'Depth doses, their change with field size, output factors, penumbra and the off-axis ratios at the depth of maximum are fitted to published 10 MV FFF measurements (Beyer 2013, Wen 2015, Kerns 2016, Feng 2016); the fall of the profile with depth, the out-of-field dose and the small-field output (the sources disagree by about 3%) are typical.',
    x15: 'Depth of maximum, depth dose at 10 cm, TPR20,10, their change with field size, the output factors at 5 cm depth and the penumbra are fitted to Beyer 2013; the depth dose at 5 cm, the horn and the out-of-field dose are typical.',
    x18: 'Depth doses at 5 and 10 cm and the depth of maximum are matched to the IAEA handbook table; the depth dose at 20 cm (typical, from the 20 to 10 cm ratio of another published beam), the output factors (those of a different machine), the penumbra and the profile are typical.',
    co60: 'Depth doses at 5 and 10 cm and the depth of maximum are matched to the IAEA handbook table and the depth dose at 20 cm to a typical TPR20,10 of 0.57; the change with field size comes from this program\'s Monte Carlo engine, and the penumbra (for a 2 cm source) is typical; published tissue-maximum ratios of a 60Co unit were read but their field sizes are uncertain, so they are shown and not fitted.',
    x7mrl: 'TPR20,10 (0.705), depth of maximum (1.3 cm), the 10 cm dose (70.1%), the entrance dose, and the crossline shift and penumbra difference in the 1.5 T field are matched to published MR-linac papers; the depth doses at 5 and 20 cm, output factors, penumbra and profile shape were not readable as tables and are typical.',
  };
  function finishPhoton(p) {
    const m = photon(p), f0 = p.ssd0, sad = p.sad || 100;
    m.matched = MATCHED[p.id]; m.refs = REFS_OF[p.id]; m.asymmetryMm = p.asym ? 2 * p.asym : 0;
    const d10 = m.pdd(10, 10 * f0 / sad, f0);
    m.quality.dd10x = d10; m.quality.dd10xTG51 = d10 > 75 && d10 <= 89 ? 1.267 * d10 - 20.0 : d10;
    m.check = photonRows(m, p).concat(extraRows(m, p));
    return BL.beams.add(m);
  }

  // ---- electrons ---------------------------------------------------------------------------------------------------------
  // The depth dose is a smooth curve through the points that an electron beam is described by (surface dose, R100, R90, R80, R50 and the practical
  // range Rp, with the bremsstrahlung tail). A field smaller than the lateral spread of the electrons loses dose on the axis: the pencil-beam
  // result for a square field is erf(s / (2 sqrt(2) sigma))^2 with sigma growing with depth, here sigma = 0.08 Rp + 0.2 z (typical, not fitted).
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
    const tl = p.tail, xs = [0, p.r100, p.r90, p.r80, p.r50, rm, Rp, Rp + 0.3 * (Rp - p.r50) + 0.25], ys = [p.ds, 100, 90, 80, 50, Math.max(vm, tl + 6), tl + 2, tl];
    const Dinf = pchip(xs, ys, 6);
    const sig = z => 0.08 * Rp + 0.2 * z, lat = (z, s) => erf(s / (2 * SQ2 * sig(z)));
    const cache = new Map();
    function peak(s) { const key = s.toFixed(3); let r = cache.get(key); if (!r) { const z = argmax(t => Dinf(t) * lat(t, s) * lat(t, s), 0.02, Rp * 0.95, 60); r = { z: z, v: Dinf(z) * lat(z, s) * lat(z, s) }; if (cache.size > 300) cache.clear(); cache.set(key, r); } return r; }
    const head = s => 1 + 0.01 * Math.log(s / 10);
    const sg = z => 0.58 + 0.1 * z / Math.sqrt(p.mev / 6);
    const eside = s => clamp(isn(s) ? s : 10, 0.5, 60);
    const scp = fs => { const s = eside(fs); return peak(s).v * head(s) / peak(10).v; };
    const edge = (u, h, z) => 0.5 * (erf((u + h) / (SQ2 * sg(z))) - erf((u - h) / (SQ2 * sg(z))));
    const leak = 0.004 * p.tail;
    function plane(x, y, z, fx, fy, f) { const mag = (f + z) / 100, e = edge(x, 0.5 * fx * mag, z) * edge(y, 0.5 * fy * mag, z); return e + (1 - e) * leak; }
    const R50 = p.r50, E0 = 2.33 * R50;
    const m = {
      id: p.id, name: p.name, kind: 'electron', fff: false, nominal: p.mev, machine: 'Generic C-arm linac', sad: 100, ssd0: 100, B: 0,
      matched: MATCHED_E[p.id] || '', refs: ['podgorsak', 'narayanasamy2016', 'hu2008'], spectrum: null, quality: { R50: R50, Rp: Rp, E0: E0 }, cal: {}, check: [],
      dmax(fs) { return peak(eside(fs)).z; },
      pdd(d, fs, ssd) { const s = eside(fs), f = isn(ssd) && ssd > 20 ? ssd : 100, z = clamp(isn(d) ? d : 0, 0, 60), pk = peak(s), dm = pk.z; return 100 * Dinf(z) * lat(z, s) * lat(z, s) / pk.v * Math.pow((f + dm) / (f + z), 2) / Math.pow((100 + dm) / (100 + z), 2); },
      tpr() { return NaN; }, sc() { return 1; }, scp: scp, sp(fs) { return scp(fs); },
      cutout(applicator, cut) { return scp(cut) / scp(applicator); },
      penumbra(d) { return 10 * 1.6832 * sg(clamp(d, 0, 60)); },
      shape() { return 1; },
      oar(x, d, fs, ssd, axis) { const f = isn(ssd) && ssd > 20 ? ssd : 100, z = clamp(isn(d) ? d : 0, 0, 60), s = eside(fs); return plane(x, 0, z, s, s, f) / plane(0, 0, z, s, s, f); },
      dose(x, y, d, o) {
        o = o || {}; const fx = eside(o.fx || 10), fy = eside(o.fy || fx), f = isn(o.ssd) && o.ssd > 20 ? o.ssd : 100, z = clamp(isn(d) ? d : 0, 0, 60), eq = 2 * fx * fy / (fx + fy);
        const ax = Dinf(z) * lat(z, fx) * lat(z, fy) * head(eq) / peak(10).v * Math.pow((100 + z) / (f + z), 2);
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
  // practical range: the tangent at the steepest fall meets the bremsstrahlung level (taken 3 cm beyond Rp)
  function rpTangent(m) {
    const lo = m.quality.R50 - 0.6 * (m.quality.Rp - m.quality.R50), hi = m.quality.Rp; let best = 0, bz = lo;
    for (let z = lo; z <= hi; z += 0.01) { const s = (m.pdd(z - 0.01, 10, 100) - m.pdd(z + 0.01, 10, 100)) / 0.02; if (s > best) { best = s; bz = z; } }
    const tail = m.pdd(m.quality.Rp + 3, 10, 100), v = m.pdd(bz, 10, 100); return bz + (v - tail) / best;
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
    if (P.tail) E('Dose at Rp + 3 cm (bremsstrahlung)', P.tail[0], s => s.pdd(s.quality.Rp + 3, 10, 100), '%', 0.5, P.tail[1], P.tail[2], 'Dx of a published Versa HD table');
    if (p.id === 'e20') rows.push({ what: 'Dose at Rp + 3 cm (bremsstrahlung): upper limit', conditions: cond, published: 4, model: s => s.pdd(s.quality.Rp + 3, 10, 100), unit: '%', cite: 'podgorsak', read: true, tol: 0, bound: 'max', note: 'the handbook says less than 4% at 20 MeV for a dual-foil machine' });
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
