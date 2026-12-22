/* Beamline Lab small fields: what makes a photon field small (lateral equilibrium, source occlusion, detector size),
 * field size as FWHM, detectors and output correction factors, an output-factor exercise, centring, and reference
 * dosimetry in a machine-specific reference field. Formalism and equations: IAEA TRS-483 (2017).
 *
 * Where the numbers come from:
 *   KERN   dose and collision-kerma spread functions fitted to this program's own Monte Carlo engine: one thin
 *          parallel beam in water, 800 000 histories per spectrum, energy scored 9.5 to 10.5 cm deep and summed over
 *          strips 0.1 to 30 cm wide (which, by reciprocity, is the dose on the axis of a strip field of that width).
 *          a[i] goes with the Gaussian width SD[i], k[j] with SK[j] (k[0] is the primary, unspread). Unit pGy cm².
 *          The fits follow the Monte Carlo within 2% (dose) and 0.6% (kerma). tools/t_small.mjs repeats the comparison.
 *   Source occlusion is plain geometry. Detector sizes are typical of each class. The density and energy terms of the
 *   detector model (A, Bq) are illustrative trends and are labelled so on the page; they are not data.
 *   Equations quoted from TRS-483 were checked on 1 December 2026 against two lecture decks that reproduce them
 *   (G. Hartmann, ICTP 2019; B. Casar, ICTP 2023); the IAEA file itself could not be opened from the build machine.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // wave 3: missions, predictions and the first-screen hint. Every call is guarded, so the page works without the framework.
  const W3 = {
    missions(list) { for (const m of list) { try { if (BL.addMission) BL.addMission(m); } catch (e) { /* the page works without missions */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    progress(id, f, n) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, n); } catch (e) { /* ignore */ } },
    predict(o) { try { return BL.ui && BL.ui.predict ? BL.ui.predict(o) : null; } catch (e) { return null; } },
    // a prediction about something the page can work out at once: it is revealed when the trainee locks the guess in (a click or Enter)
    predictNow(o, actualFn, onReveal) {
      const p = W3.predict(o); if (!p || !p.el || !p.el.addEventListener) return p;
      let shown = false; const reset0 = p.reset;
      p.reset = function () { shown = false; try { return reset0 ? reset0.apply(p, arguments) : undefined; } catch (e) { return undefined; } };
      const go = () => setTimeout(() => {
        if (shown) return; let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; } if (g === null) return;
        let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; }
        if (!isFinite(a)) return;
        try { p.reveal(a); shown = true; } catch (e) { return; }
        if (onReveal) { try { onReveal(g, a); } catch (e) { /* a mission never breaks a page */ } }
      }, 0);
      p.el.addEventListener('click', go); p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      return p;
    },
    celebrate(el, k) { try { if (el && BL.ui && BL.ui.celebrate) BL.ui.celebrate(el, k || 'small'); } catch (e) { /* ignore */ } },
    num(v) { return typeof v === 'number' && isFinite(v) ? v : null; },
    stars(n) { return Math.max(1, Math.min(3, n)); },
    // one short line above the picture: what to do now
    // one quiet line (the workbench's own hint line; a page of tabs has none, so the line goes under its tabs)
    hint(wb, id, text) { try { if (wb && typeof wb.hint === 'function') { const q = wb.hint('Try this: ' + text); if (q) { if (id) q.id = id; return q; } } } catch (e) { /* fall back to the plain line */ } return W3.hintLine(wb, id, text); },
    hintLine(wb, id, text) { try { const p = BL.ui.hint('Try this: ' + text, { id: id }); wb.stageEl.parentNode.insertBefore(p, wb.stageEl.nextSibling); return p; } catch (e) { return null; } },
  };
  const R2 = Math.SQRT2, FW = 2 * Math.sqrt(2 * Math.log(2)), Z80 = 0.8416212335729143, Z90 = 1.2815515655446004, SPI = Math.sqrt(Math.PI);
  const erf = x => { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };

  const SD = [0.04, 0.08, 0.16, 0.32, 0.64, 1.28, 2.5, 5, 10, 20];
  const SK = [0, 0.64, 1.28, 2.5, 5, 10, 20];
  const KERN = {
    mv6: { a: [1.9299, 0.0008, 1.4226, 0.9098, 0.3756, 0.1796, 0.4385, 0.432, 0.2489, 0.1722], k: [4.3612, 0.314, 0.0344, 0.5241, 0.4083, 0.2333, 0.1999] },
    mv10: { a: [2.1661, 0.0301, 2.1594, 1.5736, 1.5465, 0.2326, 0.4511, 0.4823, 0.1946, 0.1651], k: [6.9505, 0.4245, 0.0621, 0.5261, 0.4471, 0.2032, 0.1683] },
    mv15: { a: [2.3045, 0.0348, 2.2718, 1.7898, 1.953, 0.6018, 0.3994, 0.4612, 0.2297, 0.1557], k: [8.2128, 0.3815, 0.1768, 0.5371, 0.4025, 0.2266, 0.1831] },
    mv18: { a: [2.3974, 0.0728, 2.6226, 2.0687, 2.9477, 1.0688, 0.381, 0.4472, 0.2291, 0.1225], k: [10.0504, 0.5357, 0.0657, 0.5802, 0.4018, 0.204, 0.1634] },
    co60: { a: [1.8943, 0.6604, 0.8636, 0, 0.0001, 0.3305, 0.3816, 0.4838, 0.297, 0.1665], k: [3.2579, 0.3139, 0.0228, 0.5488, 0.4282, 0.2659, 0.2305] },
    fff6: { a: [1.6468, 0.0001, 0.9109, 0.5462, 0.276, 0.1435, 0.3634, 0.4333, 0.2302, 0.167], k: [3.1796, 0.2294, 0.0392, 0.4465, 0.3975, 0.223, 0.1914] },
    fff10: { a: [1.8496, 0.0002, 1.4995, 0.8746, 1.016, 0.227, 0.3602, 0.4356, 0.2351, 0.1599], k: [4.981, 0.2882, 0.0837, 0.4501, 0.3919, 0.2383, 0.179] },
  };
  const KERN_N = 800000;
  const FALLBACK = [['x6', '6 MV', 'mv6'], ['x10', '10 MV', 'mv10'], ['x15', '15 MV', 'mv15'], ['x18', '18 MV', 'mv18'], ['co60', 'Cobalt-60', 'co60']];
  function beamList() {
    const out = [];
    if (BL.beams) for (const m of BL.beams.list()) if (m.kind === 'photon' && m.spectrum && KERN[m.spectrum]) out.push({ id: m.id, name: m.name, spec: m.spectrum, tpr: m.quality ? m.quality.tpr2010 : NaN, model: m });
    if (!out.length) for (const f of FALLBACK) out.push({ id: f[0], name: f[1], spec: f[2], tpr: NaN, model: null });
    return out;
  }
  const beamOf = id => { const l = beamList(); return l.find(b => b.id === id) || l[0]; };

  // ---------- equations of the code of practice ----------
  // Lateral charged-particle equilibrium range, cm, from the beam quality TPR20,10(10) (TRS-483).
  function lcpeRange(q) { const t = typeof q === 'number' ? q : q && q.tpr2010; return isFinite(t) ? 8.369 * t - 4.382 : NaN; }
  // Smallest field (FWHM, cm) that is not small for a detector of outer size d (cm): FWHM >= 2 r_LCPE + d.
  function smallLimit(tpr, d) { return 2 * lcpeRange(tpr) + (d || 0); }
  // Equivalent square small field size S_clin (cm): sqrt(A B) for a rectangle, r sqrt(pi) for a circle (TRS-483).
  function eqSquare(o) {
    if (o.r !== undefined || o.d !== undefined) { const r = o.r !== undefined ? o.r : o.d / 2; return { s: r * SPI, ok: r > 0, ratio: 1, shape: 'circle' }; }
    const ratio = o.a / o.b;
    return { s: Math.sqrt(o.a * o.b), ok: ratio > 0.7 && ratio < 1.4, ratio: ratio, shape: 'rect' };
  }
  // TPR20,10 of the hypothetical 10 x 10 cm field from TPR20,10(S) measured in an msr field of equivalent square S cm (TRS-483).
  const C_TPR = 16.15e-3;
  function tpr10(tprS, S) { return (tprS + C_TPR * (10 - S)) / (1 + C_TPR * (10 - S)); }

  // ---------- geometry of the source and the collimator ----------
  // An edge at +-w/2 blurred by a Gaussian of width s: the profile of an ideal field of width w.
  function edge(x, w, s) {
    if (!(w < Infinity)) return 1;
    if (!(s > 1e-9)) { const a = Math.abs(x); return a < w / 2 ? 1 : a === w / 2 ? 0.5 : 0; }
    return 0.5 * (erf((w / 2 - x) / (s * R2)) + erf((w / 2 + x) / (s * R2)));
  }
  // Mean of edge() over a detector of length L centred at c (closed form: the integral of erf is known).
  const G = u => u * erf(u) + Math.exp(-u * u) / SPI;
  function avgEdge(c, L, w, s) {
    if (!(w < Infinity)) return 1;
    if (!(L > 1e-9)) return edge(c, w, s);
    const q = Math.max(s, 1e-6) * R2, x1 = c - L / 2, x2 = c + L / 2;
    return q / (2 * L) * ((G((w / 2 + x2) / q) - G((w / 2 + x1) / q)) - (G((w / 2 - x2) / q) - G((w / 2 - x1) / q)));
  }
  // Distance from the axis at which a profile that falls away from the axis reaches a share of its central value.
  function cross(fn, level) {
    const t = level * fn(0);
    let lo = 0, hi = 0.05;
    while (fn(hi) > t && hi < 80) { lo = hi; hi *= 1.5; }
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (fn(m) > t) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  const fwhmOf = fn => 2 * cross(fn, 0.5);
  const penOf = fn => cross(fn, 0.2) - cross(fn, 0.8);
  /* Partial occlusion of a Gaussian source by a collimator.
   * o: { fwhm or sigma (source size, cm), scd (source to collimator, cm), sad (cm, default 100), field (cm at the
   *      isocentre plane: side, slit width or diameter), shape: 'square' | 'slit' | 'circle' }
   * Seen through the opening from the isocentre plane, the source is blurred to sigma (sad - scd) / scd. */
  function occlusion(o) {
    const sad = o.sad || 100, scd = o.scd || 40, sig = o.sigma !== undefined ? o.sigma : (o.fwhm || 0) / FW, w = o.field;
    const mag = (sad - scd) / scd, sp = sig * mag;
    const a1 = sp > 0 ? erf(w / (2 * R2 * sp)) : 1;
    const axis = o.shape === 'slit' ? a1 : o.shape === 'circle' ? (sp > 0 ? 1 - Math.exp(-w * w / (8 * sp * sp)) : 1) : a1 * a1;
    const prof = x => edge(x, w, sp);
    return { sigmaIso: sp, fwhmIso: sp * FW, mag: mag, seen: w * scd / (sad - scd), axis1d: a1, axis: axis, drop: 1 - axis, penumbra: 2 * Z80 * sp,
      fwhm: sp > 0 ? fwhmOf(prof) : w, overlapWidth: Math.max(0, 2 * Z90 * sp - w), overlap: 2 * Z90 * sp > w, profile: prof };
  }

  // ---------- volume averaging ----------
  // Mean of a profile over a detector of the given width centred at `centre`. profile: a function of x, or [[x, y], ...].
  function volumeAverage(profile, width, centre, n) {
    const c = centre || 0;
    let fn = profile;
    if (typeof profile !== 'function') fn = x => { const p = profile; if (x <= p[0][0]) return p[0][1]; for (let i = 0; i < p.length - 1; i++) if (x <= p[i + 1][0]) return p[i][1] + (x - p[i][0]) / (p[i + 1][0] - p[i][0]) * (p[i + 1][1] - p[i][1]); return p[p.length - 1][1]; };
    if (!(width > 0)) return fn(c);
    const N = 2 * Math.max(4, Math.round((n || 200) / 2)), dx = width / N, x0 = c - width / 2;
    let s = fn(x0) + fn(x0 + width);
    for (let i = 1; i < N; i++) s += (i % 2 ? 4 : 2) * fn(x0 + i * dx);
    return s * dx / 3 / width;
  }

  // ---------- dose in water at 10 cm depth from the fitted spread functions ----------
  // A field F: { kern, w (cm), wy (cm; undefined = w, Infinity = a strip), sp (projected source sigma, cm), shape }
  const wyOf = F => (F.wy === undefined ? F.w : F.wy);
  function dose(F, x, y) {
    const a = F.kern.a, sp2 = (F.sp || 0) * (F.sp || 0), wy = wyOf(F);
    let d = 0;
    if (F.shape === 'circle') { for (let i = 0; i < SD.length; i++) d += a[i] * (1 - Math.exp(-F.w * F.w / (8 * (SD[i] * SD[i] + sp2)))); return d; }   // axis only
    for (let i = 0; i < SD.length; i++) { if (!a[i]) continue; const s = Math.sqrt(SD[i] * SD[i] + sp2); d += a[i] * edge(x || 0, F.w, s) * edge(y || 0, wy, s); }
    return d;
  }
  function kerma(F) {                    // collision kerma on the axis
    const k = F.kern.k, sp2 = (F.sp || 0) * (F.sp || 0), wy = wyOf(F);
    let v = 0;
    for (let j = 0; j < SK.length; j++) {
      const s = Math.sqrt(SK[j] * SK[j] + sp2);
      v += k[j] * (F.shape === 'circle' ? (s > 0 ? 1 - Math.exp(-F.w * F.w / (8 * s * s)) : 1) : edge(0, F.w, s) * edge(0, wy, s));
    }
    return v;
  }
  const sum = a => a.reduce((p, q) => p + q, 0);
  // Dose / collision kerma on the axis, relative to a wide field: 1 with lateral equilibrium, less without.
  function equilibrium(F) { return dose(F, 0, 0) / kerma(F) / (sum(F.kern.a) / sum(F.kern.k)); }
  function scatterShare(F) { const k = F.kern.k, sp = F.sp || 0, wy = wyOf(F); return 1 - k[0] * edge(0, F.w, sp) * edge(0, wy, sp) / kerma(F); }
  // Half-width (strip) or radius (circle) at which dose / collision kerma comes within `short` of its wide-field value.
  function lcpeEngine(spec, short, shape) {
    const kern = KERN[spec]; if (!kern) return NaN;
    const t = 1 - (short || 0.01);
    let lo = 0.02, hi = 12;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (equilibrium({ kern: kern, w: 2 * m, wy: Infinity, shape: shape === 'circle' ? 'circle' : 'strip' }) < t) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  const profileFn = F => (x => dose(F, x, 0));

  // ---------- generic detectors ----------
  // face: what the beam sees. Sizes are typical of the class. A: response change per unit loss of lateral
  // equilibrium (density); Bq: response change per unit share of scattered photons (energy). Both illustrative.
  const DETS = [
    { id: 'farmer', name: 'Farmer-type chamber, 0.6 cm³', short: 'Farmer 0.6 cm³', group: 'chamber', face: 'rect', lx: 2.3, ly: 0.61, A: -0.12, Bq: 0, what: 'Air cavity 23 mm long, 6 mm across', trend: 'Far too long for anything under about 4 cm: it averages across the penumbra. The reference chamber for fields of 6 cm and more.' },
    { id: 'ic125', name: 'Scanning chamber, 0.125 cm³', short: 'Chamber 0.125 cm³', group: 'chamber', face: 'rect', lx: 0.65, ly: 0.55, A: -0.12, Bq: 0, what: 'Air cavity 6.5 mm long, 5.5 mm across', trend: 'Good down to about 3 cm. Below that volume averaging and the low density of air both make it read low.' },
    { id: 'ic015', name: 'Micro-chamber, 0.015 cm³', short: 'Micro-chamber', group: 'chamber', face: 'rect', lx: 0.5, ly: 0.2, A: -0.12, Bq: 0, what: 'Air cavity 5 mm long, 2 mm across', trend: 'Usable to about 1 cm with a correction. Small signal, so leakage, stem and cable effects and polarity matter.' },
    { id: 'diodeu', name: 'Unshielded diode', short: 'Unshielded diode', group: 'solid', face: 'disc', d: 0.1, A: 0.18, Bq: 0.2, what: 'Silicon chip about 1 mm across', trend: 'Tiny, high signal. Silicon is denser than water, so it reads high in the smallest fields, and it over-responds to low-energy scatter in large ones.' },
    { id: 'diodes', name: 'Shielded diode', short: 'Shielded diode', group: 'solid', face: 'disc', d: 0.12, A: 0.3, Bq: 0, what: 'Silicon chip with a metal shield behind it', trend: 'The shield evens out the energy response in large fields but adds a dense scatterer: the largest over-response in small fields.' },
    { id: 'diamond', name: 'Synthetic diamond', short: 'Synthetic diamond', group: 'solid', face: 'disc', d: 0.22, A: 0.12, Bq: 0, what: 'Very thin diamond layer about 2 mm across', trend: 'Nearly tissue-equivalent in atomic number but dense. Over-response and volume averaging partly cancel around 1 cm.' },
    { id: 'scint', name: 'Plastic scintillator', short: 'Scintillator', group: 'solid', face: 'disc', d: 0.1, A: 0, Bq: 0, what: 'Plastic fibre tip about 1 mm across', trend: 'Close to water in density and composition: correction near 1. The light made in the fibre itself (Cherenkov) must be removed.' },
    { id: 'film', name: 'Radiochromic film', short: 'Film', group: 'solid', face: 'rect', lx: 0.1, ly: 0.1, A: 0, Bq: 0, what: 'Read over a 1 mm square', trend: 'Near water-equivalent, very fine resolution, no positioning problem. Needs careful calibration and handling; noisier than the others.' },
  ];
  const detOf = id => DETS.find(d => d.id === id) || DETS[1];
  const detSize = d => (d.face === 'rect' ? Math.max(d.lx, d.ly) : d.d);
  // Mean dose over the face of the detector, its centre dx, dy off the axis.
  function detMean(det, F, dx, dy) {
    dx = dx || 0; dy = dy || 0;
    const a = F.kern.a, sp2 = (F.sp || 0) * (F.sp || 0), wy = wyOf(F);
    if (det.face === 'rect') {
      let d = 0;
      for (let i = 0; i < SD.length; i++) { if (!a[i]) continue; const s = Math.sqrt(SD[i] * SD[i] + sp2); d += a[i] * avgEdge(dx, det.lx, F.w, s) * avgEdge(dy, det.ly, wy, s); }
      return d;
    }
    const r = det.d / 2, NR = 6, NP = 16;
    let s = 0, ws = 0;
    for (let ir = 0; ir < NR; ir++) { const rr = (ir + 0.5) / NR * r; for (let ip = 0; ip < NP; ip++) { const p = (ip + 0.5) / NP * 2 * Math.PI; s += rr * dose(F, dx + rr * Math.cos(p), dy + rr * Math.sin(p)); ws += rr; } }
    return s / ws;
  }
  const kvol = (det, F) => dose(F, 0, 0) / detMean(det, F, 0, 0);
  const pertOf = (det, F) => (1 + det.A * (1 - equilibrium(F))) * (1 + det.Bq * scatterShare(F));
  // What the detector reads, per unit of fluence, in arbitrary units common to all fields.
  const reading = (det, F, dx, dy) => detMean(det, F, dx, dy) * pertOf(det, F);
  // The factor that turns a ratio of readings into a ratio of doses, in this model.
  const kModel = (det, F, Fref) => (dose(F, 0, 0) / dose(Fref, 0, 0)) / (reading(det, F) / reading(det, Fref));
  const fieldOf = (kern, w, srcFwhm, scd, wy) => ({ kern: kern, w: w, wy: wy, sp: (srcFwhm || 0) / FW * (100 - (scd || 40)) / (scd || 40) });

  // ---------- Monte Carlo: one thin beam, summed over strips ----------
  const WIDTHS = [0.4, 0.6, 0.8, 1, 1.5, 2, 3, 4];
  function makeSweep(spec, o) {
    o = o || {};
    const B = BL.B, sp = BL.SPECTRA[spec], hh = 0.05, depth = o.depth || 10, LY = 12, nx = Math.round((depth + 2) / hh), ny = Math.round(LY / hh);
    const W = B.createWorld(nx, ny, hh, { kerma: true });
    W.mat.fill(BL.ID.water);
    const beam = { q: 0, lines: sp.lines.map(l => [l[0], l[1], 0]), x: 1e-4, y: LY / 2, width: hh };
    const widths = o.widths || WIDTHS, n = widths.length, per = o.batch || 2000, ix0 = Math.round((depth - 1) / hh), ix1 = Math.round((depth + 1) / hh), ic = Math.round(LY / 2 / hh), band = (ix1 - ix0) * hh;
    const acc = () => ({ s: new Float64Array(n), s2: new Float64Array(n) }), D = acc(), R = acc(), Q = acc();
    let nb = 0, inBatch = 0;
    function close() {
      const rowD = new Float64Array(ny), rowK = new Float64Array(ny), d = new Float64Array(n);
      for (let iy = 0; iy < ny; iy++) { let e = 0, k = 0; for (let ix = ix0; ix < ix1; ix++) { const i = iy * nx + ix; e += W.edep[i]; k += W.kerma[i] - W.krad[i]; } rowD[iy] = e; rowK[iy] = k; }
      for (let j = 0; j < n; j++) {
        const half = Math.round(widths[j] / 2 / hh);
        let e = 0, k = 0;
        for (let iy = ic - half; iy < ic + half; iy++) { e += rowD[iy]; k += rowK[iy]; }
        d[j] = e / per / band * 160.2;                       // pGy cm2: dose on the axis of a strip this wide, per unit fluence
        D.s[j] += d[j]; D.s2[j] += d[j] * d[j];
        const r = k > 0 ? e / k : 0; R.s[j] += r; R.s2[j] += r * r;
      }
      for (let j = 0; j < n; j++) { const q = d[n - 1] > 0 ? d[j] / d[n - 1] : 0; Q.s[j] += q; Q.s2[j] += q * q; }
      B.resetTallies(W); nb++; inBatch = 0;
    }
    const se = (A, j) => (nb > 1 ? Math.sqrt(Math.max(0, A.s2[j] / nb - (A.s[j] / nb) * (A.s[j] / nb)) / (nb - 1)) : Infinity);
    return { spec: spec, widths: widths, batch: per,
      run(count) { while (count > 0) { const c = Math.min(count, per - inBatch, 200); B.run(W, beam, c); inBatch += c; count -= c; if (inBatch >= per) close(); } },
      slice(ms) { const t0 = performance.now(); do { this.run(100); } while (performance.now() - t0 < ms); },
      histories() { return nb * per; }, batches() { return nb; },
      // per width: dose per unit fluence (pGy cm2), dose / collision kerma, dose relative to the widest strip; each with its standard error
      result() { return widths.map((w, j) => ({ w: w, d: nb ? D.s[j] / nb : NaN, ed: se(D, j), r: nb ? R.s[j] / nb : NaN, er: se(R, j), q: nb ? Q.s[j] / nb : NaN, eq: se(Q, j) })); } };
  }
  function sweep(spec, o) { const s = makeSweep(spec, o); s.run((o && o.histories) || 40000); return { histories: s.histories(), rows: s.result() }; }

  // ---------- scenes for the bench ----------
  const STRIP = { reg: [9, 11, 3.95, 4.05], y: 4 };
  function stripScene(spec, w) {
    return { id: 'smallstrip', title: 'A strip field in water', grid: [240, 160, 0.05], fill: 'water', edit: 'none', lockSource: true, autoRegions: false,
      ops: [['reg', 1].concat(STRIP.reg)], regions: [{ id: 1, name: 'axis, 9 to 11 cm deep' }],
      source: { q: 0, spec: spec, E: 2, geom: 'parallel', y: STRIP.y, width: w, x: 0.0001 }, target: 400000, show: { tracks: true, dose: true, lin: false, iso: false } };
  }
  // Two identical strip beams side by side: one meets a small bar of another material, the other only water.
  const CAVS = [['aluminium', 'Aluminium (for silicon)'], ['graphite', 'Graphite (for diamond)'], ['plastic', 'Plastic scintillator'], ['air', 'Air (a chamber cavity)'], ['water', 'Water (a check)']];
  function cavityScene(spec, mat, w) {
    const half = Math.max(3, w + 2), LY = 2 * half, ya = half / 2, yb = half + half / 2, sp = BL.SPECTRA[spec], x0 = 4.9, x1 = 5.1;
    const mk = (y, tag) => ({ q: 0, lines: sp.lines.map(l => [l[0], l[1], tag]), x: 1e-4, y: y, width: w, angle: 0 });
    return { id: 'smallcavity', title: 'A small cavity in a strip field', grid: [140, Math.round(LY / 0.05), 0.05], fill: 'water', edit: 'none', lockSource: true, autoRegions: false,
      ops: [['mat', mat, x0, x1, yb - 0.1, yb + 0.1], ['reg', 1, x0, x1, yb - 0.1, yb + 0.1], ['reg', 2, x0, x1, ya - 0.1, ya + 0.1]],
      regions: [{ id: 1, name: mat === 'water' ? 'water' : 'cavity' }, { id: 2, name: 'water' }], beams: [mk(ya, 0), mk(yb, 1)],
      source: { q: 0, spec: spec, E: 2, geom: 'parallel', y: ya, width: w, x: 0.0001 }, target: 3000000, show: { tracks: true, dose: true, lin: false, iso: false } };
  }

  // ---------- the page ----------
  const TABS = [['lcpe', 'Equilibrium'], ['occlusion', 'Occlusion'], ['averaging', 'Averaging'], ['fwhm', 'Field size'], ['detectors', 'Detectors'], ['output', 'Output factor'], ['centring', 'Centring'], ['msr', 'Reference'], ['own', 'My readings']];
  const DEF = { tab: 'lcpe', beam: 'x6', w: 1, src: 0.15, scd: 40, field: 1, shape: 'square', det: 'ic125', group: 'solid', cav: 'aluminium', cavw: 0.6, dsize: 0.6, a: 1.1, b: 0.9, circ: 0.75, tprs: 0.65, S: 6, points: [], cavs: [], ex: null, cen: null, plane: 'cross', probe: 0 };
  const PRESET = { lcpe: { tab: 'lcpe', beam: 'x6', w: 1 }, occlusion: { tab: 'occlusion', src: 0.2, scd: 40, field: 0.5, shape: 'square' }, averaging: { tab: 'averaging', beam: 'x6', field: 1, det: 'ic125' },
    fwhm: { tab: 'fwhm', beam: 'x6', src: 0.15, scd: 40, field: 0.5 }, detectors: { tab: 'detectors', beam: 'x6', field: 1, group: 'solid', cav: 'aluminium', cavw: 0.6 }, output: { tab: 'output' }, centring: { tab: 'centring', beam: 'x6', field: 0.5, det: 'diodeu' }, msr: { tab: 'msr', S: 6, tprs: 0.65 }, own: { tab: 'own', beam: 'x6' } };
  const st = Object.assign({}, DEF);
  const MISSIONS = [
    { id: 'small-lcpe', section: 'small', title: 'Watch equilibrium fail in a narrow strip', level: 1, preset: 'lcpe',
      goal: 'Run the bench for a narrow strip (0.5 cm or less) and a wide one (2 cm or more), recording each point once the uncertainty is small. The narrow strip must read clearly lower.',
      steps: ['Pick a narrow strip and run the bench', 'Record the point', 'Do the same for a wide strip'], hint: 'Let the uncertainty fall to a percent or two before you record.',
      learn: 'In a small field the electrons that would scatter in from the missing edges are not there, so the dose on the axis falls below the collision kerma. That loss of lateral charged-particle equilibrium is what makes a field small.',
      stars: ['Narrow and wide points recorded', 'Narrow strip reads at least 10 per cent lower per unit fluence', 'The sweep also reached 200 000 histories'] },
    { id: 'small-output', section: 'small', title: 'Get the 1 cm output factor to 1.5 per cent', level: 2, preset: 'output',
      goal: 'Measure the three detectors in the 10, 4 and 1 cm fields, apply the corrections, and enter an output factor within 1.5 per cent of the hidden truth.',
      steps: ['Guess the output factor first', 'Take every reading once', 'Enter your corrected value and press Check'], hint: 'Centre by scanning: the laser set-up costs a few per cent that no factor repairs.',
      learn: 'No detector reads the field output factor of a small field directly: volume averaging, over-response and density all move the ratio. Going through an intermediate field and applying the corrections of TRS-483 recovers it.',
      stars: ['Within 1.5 per cent', 'Within 1 per cent', 'Within 0.5 per cent'] },
    { id: 'small-centre', section: 'small', title: 'Centre a diode in a 0.5 cm field', level: 3, preset: 'centring',
      goal: 'The lasers left the detector a fraction of a millimetre off. Scan across the field and move to the centre on both axes until both offsets are below 0.05 mm.',
      steps: ['Set up to the lasers', 'Scan x and move to the centre', 'Scan y and move to the centre'], hint: 'Take the midpoint of the two half-height points.',
      learn: 'A small field has no flat top, so a detector off the centre sits on a slope and reads low. Lasers are good to a millimetre; the beam itself is the centring tool.',
      stars: ['Centred on both axes', 'Within three scans', 'Within two scans'] },
  ];
  W3.missions(MISSIONS);
  function lcpeMission(histories) {
    const mine = st.points.filter(p => p.b === st.beam);
    if (mine.length < 2) { W3.progress('small-lcpe', mine.length ? 0.5 : 0, 'Record a narrow and a wide strip'); return; }
    const nar = mine.filter(p => p.w <= 0.5).sort((p, q) => p.w - q.w)[0], wid = mine.filter(p => p.w >= 2).sort((p, q) => q.w - p.w)[0];
    if (!nar || !wid) { W3.progress('small-lcpe', 0.6, 'You need a strip of 0.5 cm or less and one of 2 cm or more'); return; }
    W3.step('small-lcpe', 0); W3.step('small-lcpe', 1); W3.step('small-lcpe', 2);
    const ratio = nar.v / wid.v;
    W3.done('small-lcpe', { stars: 1 + (ratio <= 0.9 ? 1 : 0) + (ratio <= 0.9 && histories >= 200000 ? 1 : 0), value: ratio, unit: 'narrow ÷ wide', note: 'Narrow strip reads ' + fmt.fix(100 * ratio, 0) + '% of the wide strip per unit fluence' });
  }
  function outMission(v, truth) {
    const e = Math.abs(v / truth - 1) * 100;
    if (e <= 1.5) W3.done('small-output', { stars: e <= 0.5 ? 3 : e <= 1 ? 2 : 1, value: e, unit: '% from the truth', note: 'Your value ' + fmt.fix(v, 4) + ' against ' + fmt.fix(truth, 4) });
    else W3.progress('small-output', 0.6, 'More than 1.5 per cent out: check the corrections and the centring');
  }
  function cenMission(cen) {
    W3.step('small-centre', cen.scans > 0 ? 1 : 0);
    if (Math.abs(cen.ox) <= 0.005 && Math.abs(cen.oy) <= 0.005 && cen.scans >= 1) { W3.step('small-centre', 2); W3.done('small-centre', { stars: cen.scans <= 2 ? 3 : cen.scans <= 3 ? 2 : 1, value: cen.scans, unit: cen.scans === 1 ? 'scan' : 'scans', note: 'Offsets now ' + fmt.fix(cen.ox * 10, 2) + ' and ' + fmt.fix(cen.oy * 10, 2) + ' mm' }); }
  }
  // the explanatory cards at the foot of a page fold away, so the page is the picture, the controls and the numbers
  function foldNotes(body) {
    try {
      for (const el of Array.from(body.children || [])) {
        if (!el.classList || !el.classList.contains('panel')) continue;
        const lg = el.querySelector('.legend'), t = lg ? lg.textContent : '';
        if (!/^What (you are looking at|to notice)/.test(t)) continue;
        const inner = el.querySelector('.body'); if (!inner) continue;
        const d = BL.ui.disclosure(t, Array.from(inner.childNodes), { id: 'small-fold-' + st.tab });
        body.replaceChild(d, el);
      }
    } catch (e) { /* the card stays as it was */ }
  }
  let REFRESH = null, STG = null;
  const save = () => { BL.store.set('small', { tab: st.tab, plane: st.plane, probe: st.probe, beam: st.beam, w: st.w, src: st.src, scd: st.scd, field: st.field, shape: st.shape, det: st.det, group: st.group, cav: st.cav, cavw: st.cavw, dsize: st.dsize, a: st.a, b: st.b, circ: st.circ, tprs: st.tprs, S: st.S, points: st.points.slice(-40), cavs: st.cavs.slice(-40), ex: st.ex }); if (REFRESH) REFRESH(); };
  let charts = [], cleanup = null;
  const dropCharts = () => { for (const c of charts) c.destroy(); charts = []; };
  function chart(box, spec, opts) { const el = h('div'); box.appendChild(el); const c = new BL.Chart(el, opts || { aspect: 0.5, maxH: 290 }); c.set(spec); charts.push(c); return c; }
  function num(id, label, unit, val, min, max, step, on) {
    return BL.ui.number({ id: id, label: label, unit: unit, value: val, min: min, max: max, step: step, onChange: v => on(v) });
  }
  function beamPick() { return null; }                            // the beam is chosen in the rail, grouped by machine
  function detPick(id, on, list) {
    return BL.ui.select({ id: id, label: 'Detector', items: (list || DETS).map(d => [d.id, d.name]), value: detOf(st.det).id, onChange: v => on(v) });
  }
  // one plain sentence for the status region when a run or a calculation finishes (guarded; it waits 500 ms, so a burst is said once)
  const heard = t => { try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(t); } catch (e) { /* ignore */ } };
  const eq = html => h('p', { class: 'small-eq', html: html });
  const para = (text, cls) => h('p', { class: 'prose' + (cls ? ' ' + cls : ''), html: text });
  const pm = (v, e, d) => fmt.fix(v, d) + (isFinite(e) ? ' ± ' + fmt.fix(e, d) : '');
  const cm = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 2 : d) : '–');
  const mm = (v, d) => (isFinite(v) ? fmt.fix(10 * v, d === undefined ? 1 : d) : '–');
  const tbl = (head, rows) => h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, head.map(c => h('th', { class: c[1] ? 'n' : null, text: c[0] })))),
    h('tbody', null, rows.map(r => h('tr', null, r.map((c, i) => h('td', { class: head[i][1] ? 'n' : null }, c)))))));
  // Monte Carlo points drawn as small crosses whose height is two standard errors each way
  const crosses = (pts, dx) => { const out = []; for (const p of pts) { if (!isFinite(p[1])) continue; const e = isFinite(p[2]) ? 2 * p[2] : 0; out.push([p[0] - dx, p[1]], [p[0] + dx, p[1]], [p[0], NaN], [p[0], p[1] - e], [p[0], p[1] + e], [p[0], NaN]); } return out; };
  const curMF = () => fieldOf(KERN[beamOf(st.beam).spec], st.field, st.src, st.scd);

  // ---- 1 lateral equilibrium
  function tabLcpe(box) {
    const bench = BL.bench, ctl = h('div', { class: 'row' }), stage = h('div'), outs = h('div', { class: 'readouts' }), ptsBox = h('div'), c1 = h('div'), c2 = h('div'), swOut = h('div'), tblBox = h('div');
    let sw = null, raf = 0, swOn = false, lastB = -1, ch1 = null, ch2 = null;
    const btnSw = h('button', { class: 'btn primary', type: 'button', id: 'small-sweep', text: 'Run the sweep', on: { click: () => (swOn ? stopSweep() : startSweep()) } });
    box.appendChild(ctl);
    box.appendChild(h('div', { class: 'split even' },
      h('div', { class: 'stack' }, stage, BL.card('The strip on the bench', [outs, h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', id: 'small-record', text: 'Record this point', on: { click: () => record(true) } }), h('button', { class: 'btn small quiet', type: 'button', id: 'small-clearpts', text: 'Clear my points', on: { click: () => { st.points = []; save(); drawCharts(); } } })), ptsBox])),
      h('div', { class: 'stack' }, BL.card('Dose on the axis per unit fluence', [c1, h('p', { class: 'small dim', text: 'Line: the spread function fitted to this engine (' + fmt.count(KERN_N) + ' histories). Crosses: Monte Carlo with two standard errors each way. The slow rise beyond 2 cm is photon scatter, not electrons.' })]),
        BL.card('Dose ÷ collision kerma on the axis', [c2, h('div', { class: 'row' }, btnSw, swOut)]))));
    box.appendChild(tblBox);
    ch1 = new BL.Chart(c1, { aspect: 0.5, maxH: 270 }); ch2 = new BL.Chart(c2, { aspect: 0.5, maxH: 250 }); charts.push(ch1, ch2);
    bench.mount(stage);
    function controls() {
      BL.clear(ctl);
      ctl.appendChild(BL.field('Strip width', BL.seg('small-w', WIDTHS.filter(w => w !== 0.8).map(w => [w, w + ' cm']), st.w, w => { st.w = +w; load(); })));
    }
    function load() { save(); controls(); bench.load(stripScene(beamOf(st.beam).spec, st.w)); drawCharts(); drawTable(); update(); }
    const model = w => dose({ kern: KERN[beamOf(st.beam).spec], w: w, wy: Infinity }, 0, 0);
    function measured() {
      const W = bench.W, a = bench.regionReading(1);
      return { v: a.dose * st.w, rel: a.rel, n: W ? W.nPrim : 0, ok: W && W.nb >= 4 && a.dose > 0 && isFinite(a.rel) };
    }
    function update() {
      const m = measured(), mod = model(st.w);
      BL.clear(outs);
      outs.appendChild(BL.readout('Dose per unit fluence', m.ok ? fmt.fix(m.v, 2) : '–', 'pGy cm²'));
      outs.appendChild(BL.readout('Uncertainty (1 s.e.)', m.ok ? fmt.fix(100 * m.rel, 1) : '–', '%'));
      outs.appendChild(BL.readout('Histories', fmt.count(m.n)));
      outs.appendChild(BL.readout('Fitted function', fmt.fix(mod, 2), 'pGy cm²'));
      outs.appendChild(BL.readout('Wide strip (4 cm)', fmt.fix(model(4), 2), 'pGy cm²'));
    }
    function record(say) {
      const m = measured();
      if (!m.ok || m.n < 4000) { if (say) BL.toast('Run the beam first: there is no reading to record yet.'); return; }
      st.points = st.points.filter(p => !(p.b === st.beam && p.w === st.w)).concat([{ b: st.beam, w: st.w, v: +m.v.toFixed(4), e: +(m.v * m.rel).toFixed(4), n: m.n }]);
      save(); drawCharts(); lcpeMission(sw ? sw.histories() : 0);
    }
    function drawCharts() {
      const b = beamOf(st.beam), kern = KERN[b.spec], rl = lcpeRange(b.tpr), line = [], eqm = [];
      for (let w = 0.1; w <= 4.001; w += 0.05) { line.push([w, model(w)]); eqm.push([w, equilibrium({ kern: kern, w: w, wy: Infinity })]); }
      const rows = sw && sw.batches() > 1 ? sw.result() : [], mine = st.points.filter(p => p.b === st.beam);
      const marks = isFinite(rl) ? [{ x: 2 * rl, label: '2 × r LCPE (TRS-483)' }] : [];
      ch1.set({ x: { label: 'strip width, cm', name: 'width', unit: 'cm', min: 0, max: 4.2 }, y: { label: 'pGy cm²', unit: 'pGy cm²', min: 0 }, legendAlways: true, marks: marks, label: 'Dose on the axis per unit fluence against strip width',
        series: [{ name: 'Fitted spread function', color: '--s1', pts: line }, { name: 'Sweep (Monte Carlo)', color: '--s2', pts: crosses(rows.map(r => [r.w, r.d, r.ed]), 0.05), width: 1.6 }, { name: 'Your bench points', color: '--s3', pts: crosses(mine.map(p => [p.w, p.v, p.e]), 0.07), width: 2.2 }] });
      const pl = sum(kern.a) / sum(kern.k);
      ch2.set({ x: { label: 'strip width, cm', name: 'width', unit: 'cm', min: 0, max: 4.2 }, y: { label: 'relative to a wide field', min: 0.4, max: 1.1 }, legendAlways: true, marks: marks, label: 'Dose divided by collision kerma on the axis against strip width',
        series: [{ name: 'Fitted spread functions', color: '--s1', pts: eqm }, { name: 'Sweep (Monte Carlo)', color: '--s2', pts: crosses(rows.map(r => [r.w, r.r / pl, r.er / pl]), 0.05), width: 1.6 }] });
      BL.clear(ptsBox);
      if (mine.length) ptsBox.appendChild(tbl([['Width, cm', 1], ['pGy cm²', 1], ['± (1 s.e.)', 1], ['÷ fitted', 1], ['Histories', 1]], mine.slice().sort((p, q) => p.w - q.w).map(p => [String(p.w), fmt.fix(p.v, 2), fmt.fix(p.e, 2), fmt.fix(p.v / model(p.w), 3), fmt.count(p.n)])));
      else ptsBox.appendChild(h('p', { class: 'small dim', text: 'Press Run on the bench, let the uncertainty fall to a percent or two, then record the point. Do it for a narrow strip and a wide one.' }));
    }
    function drawTable() {
      BL.clear(tblBox);
      const b = beamOf(st.beam), rows = beamList().map(x => { const r = lcpeRange(x.tpr); return [x.name, isFinite(x.tpr) ? fmt.fix(x.tpr, 3) : '–', cm(r), cm(lcpeEngine(x.spec, 0.01, 'circle')), cm(lcpeEngine(x.spec, 0.01, 'strip')), isFinite(r) ? cm(smallLimit(x.tpr, st.dsize)) : '–']; });
      tblBox.appendChild(BL.card('The lateral equilibrium range', [
        eq('r<sub>LCPE</sub> (cm) = 8.369 × TPR<sub>20,10</sub>(10) − 4.382 &nbsp;&nbsp; (TRS-483)'),
        para('TRS-483 defines <i>r</i><sub>LCPE</sub> as the smallest radius of a field for which, at its centre, the dose to water still equals the collision kerma, and gives it from the beam quality. A field is small for a detector when its edge comes closer than <i>r</i><sub>LCPE</sub> to the outside of the detector, that is when FWHM &lt; 2 <i>r</i><sub>LCPE</sub> + <i>d</i>, with <i>d</i> the largest outer size of the detector.'),
        h('div', { class: 'row' }, num('small-dsize', 'Detector outer size d', 'cm', st.dsize, 0, 3, 0.05, v => { st.dsize = v; save(); drawTable(); })),
        tbl([['Beam', 0], ['TPR20,10(10) of the beam model', 1], ['r LCPE, TRS-483, cm', 1], ['This engine: circle radius, cm', 1], ['This engine: strip half-width, cm', 1], ['Small below FWHM, cm', 1]], rows),
        h('p', { class: 'small dim', text: 'The engine columns are the radius of a circular field, and the half-width of a strip, at which dose ÷ collision kerma comes within 1% of its wide-field value, from the spread functions fitted at 10 cm depth. They depend on the 1% threshold and on a fit good to about 1%, so read them as approximate. A strip loses electrons through two edges only, so it reaches equilibrium at a smaller half-width than a circle or a square. Current beam: ' + b.name + '.' })]));
    }
    function startSweep() {
      if (!sw || sw.spec !== beamOf(st.beam).spec) sw = makeSweep(beamOf(st.beam).spec);
      swOn = true; btnSw.textContent = 'Stop the sweep'; lastB = -1;
      const tick = () => { if (!swOn) return; sw.slice(10); if (sw.batches() !== lastB) { lastB = sw.batches(); swText(); drawCharts(); } if (sw.histories() >= 600000) { stopSweep(); return; } raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }
    function stopSweep(quiet) { const was = swOn; swOn = false; cancelAnimationFrame(raf); btnSw.textContent = 'Run the sweep'; swText(); if (was && !quiet && sw && sw.batches()) { const r = sw.result(), a = r[0], z = r[r.length - 1]; heard('Sweep stopped after ' + fmt.count(sw.histories()) + ' histories: dose over collision kerma ' + fmt.fix(a.r, 3) + ' at ' + a.w + ' cm, ' + fmt.fix(z.r, 3) + ' at ' + z.w + ' cm'); } }
    function swText() {
      BL.clear(swOut);
      if (!sw || !sw.batches()) { swOut.appendChild(h('span', { class: 'small dim', text: 'One thin beam, its energy summed over strips of every width: by reciprocity that is the dose on the axis of each strip field. All widths come from the same histories.' })); return; }
      const r = sw.result(), a = r[0], z = r[r.length - 1];
      swOut.appendChild(h('span', { class: 'small muted', id: 'small-sweep-out', text: fmt.count(sw.histories()) + ' histories. Dose ÷ collision kerma: ' + pm(a.r, a.er, 3) + ' at ' + a.w + ' cm, ' + pm(z.r, z.er, 3) + ' at ' + z.w + ' cm.' }));
    }
    const offU = bench.on('update', update), offD = bench.on('done', () => { record(false); const m = measured(); if (m.ok) heard('Beam run finished: dose per unit fluence ' + fmt.fix(m.v, 2) + ' pGy cm², uncertainty ' + fmt.fix(100 * m.rel, 1) + ' per cent, ' + fmt.count(m.n) + ' histories'); });
    load(); swText();
    box.appendChild(BL.card('What you are looking at', [
      para('A megavoltage photon gives its energy to electrons where it interacts, and those electrons deposit it up to a centimetre or two away. In a wide field as many electrons scatter in towards the axis as scatter away from it, so the dose on the axis follows the collision kerma: lateral charged-particle equilibrium. When the half-width of the field is less than the sideways reach of the electrons, the ones that leave are not replaced. The photon fluence on the axis has not changed, but the dose there falls.'),
      para('The bench shows a strip beam entering water from the left, with the electron tracks drawn. The reading is taken on the axis between 9 and 11 cm depth and multiplied by the strip width, which makes it a dose per unit fluence: the same number for every width if nothing were lost. Narrow the strip and watch it drop. Collision kerma does not drop, so the ratio of the two isolates the electron effect from photon scatter.'),
      para('The bench is a two-dimensional slice, uniform into the screen, so the field is a strip and not a square. For photon scatter a strip stands in for a square of about twice its width (4 × area ÷ perimeter). For electrons it loses through two edges where a square loses through four, so the fall is gentler than in a square or circular field of the same width. The engine has no Rayleigh scattering or fluorescence, which matters little at these energies.', 'small muted')]));
    return () => { stopSweep(true); offU(); offD(); bench.unmount(); };
  }

  // ---- 2 source occlusion
  function tabOcclusion(box) {
    function draw() {
      dropCharts(); BL.clear(box); save();
      const o = occlusion({ fwhm: st.src, scd: st.scd, field: st.field, shape: st.shape }), F = curMF(), b = beamOf(st.beam), pf = profileFn(F);
      box.appendChild(h('div', { class: 'row' }, num('small-src', 'Source size (FWHM)', 'mm', +(st.src * 10).toFixed(2), 0, 6, 0.1, v => { st.src = v / 10; draw(); }),
        num('small-scd', 'Source to collimator', 'cm', st.scd, 15, 85, 1, v => { st.scd = v; draw(); }), num('small-field', 'Field setting at the isocentre', 'cm', st.field, 0.1, 10, 0.1, v => { st.field = v; draw(); }),
        BL.field('Opening', BL.seg('small-shape', [['square', 'Square'], ['slit', 'Slit'], ['circle', 'Circle']], st.shape, s => { st.shape = s; draw(); })), beamPick('small-beam', v => { st.beam = v; draw(); })));
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      box.appendChild(h('div', { class: 'split even' }, left, right));
      left.appendChild(BL.card('Seen from the isocentre', [h('div', { class: 'readouts' },
        BL.readout('Width of source in view', mm(o.seen), 'mm'), BL.readout('Share of the source seen', fmt.fix(100 * o.axis, 1), '%'), BL.readout('Output lost to occlusion', fmt.fix(100 * o.drop, 1), '%'),
        BL.readout('Source blur at the isocentre', mm(o.fwhmIso), 'mm FWHM'), BL.readout('Geometric penumbra 80% to 20%', mm(o.penumbra), 'mm'), BL.readout('Fluence FWHM', mm(o.fwhm, 2), 'mm')),
        h('div', { class: 'callout' + (o.overlap ? ' warn' : '') }, h('p', { text: o.overlap ? 'The penumbrae of the two edges overlap by ' + mm(o.overlapWidth) + ' mm (10% to 90% zones): there is no flat part left, and the centre no longer sees the whole source.' : 'The two penumbrae do not meet: the centre of the field sees the whole source, and the fluence there is that of an open field.' }))]));
      const xs = [], xmax = Math.max(1, st.field * 0.5 + 4 * o.sigmaIso + 0.6);
      for (let i = -120; i <= 120; i++) xs.push(i / 120 * xmax);
      const dn = pf(0);
      chart(left, { x: { label: 'position at the isocentre, cm', name: 'position', unit: 'cm' }, y: { label: 'relative to an open field', min: 0, max: 1.08 }, legendAlways: true, label: 'Fluence across the field with a point source and with the real source',
        marks: [{ x: -st.field / 2, label: 'setting' }, { x: st.field / 2 }],
        series: [{ name: 'Point source', color: '--s1', type: 'line', pts: xs.map(x => [x, edge(x, st.field, 0)]), dash: [4, 3] }, { name: 'Fluence, this source', color: '--s2', pts: xs.map(x => [x, o.profile(x)]) }, { name: 'Dose at 10 cm, ÷ its centre', color: '--s3', pts: xs.map(x => [x, pf(x) / dn]) }] });
      const fs = []; for (let w = 0.1; w <= 3.001; w += 0.05) fs.push(w);
      const col = ['--s1', '--s2', '--s3', '--s4'];
      chart(right, { x: { label: 'field setting, cm', name: 'setting', unit: 'cm', min: 0, max: 3 }, y: { label: 'share of the source seen from the axis', min: 0, max: 1.05 }, legendAlways: true, marks: [{ x: st.field, label: 'now' }], label: 'Output against field setting for four source sizes',
        series: [0.1, 0.2, 0.3, 0.4].map((s, i) => ({ name: (s * 10) + ' mm source', color: col[i], dash: i % 2 ? [5, 3] : null, pts: fs.map(w => [w, occlusion({ fwhm: s, scd: st.scd, field: w, shape: st.shape }).axis]) })) });
      const tf = fieldOf(F.kern, st.field, 0, st.scd), ref0 = dose(fieldOf(F.kern, 10, 0, st.scd), 0, 0), ref = dose(fieldOf(F.kern, 10, st.src, st.scd), 0, 0);
      right.appendChild(BL.card('The same field in water, ' + b.name + ', 10 cm deep', [h('div', { class: 'readouts' },
        BL.readout('Output factor, point source', fmt.fix(dose(tf, 0, 0) / ref0, 3)), BL.readout('Output factor, this source', fmt.fix(dose(F, 0, 0) / ref, 3)),
        BL.readout('Dose penumbra 80% to 20%', mm(penOf(pf)), 'mm'), BL.readout('Dose FWHM', mm(fwhmOf(pf), 2), 'mm')),
        h('p', { class: 'small dim', text: 'Square field, relative to 10 × 10 cm. The output factor here contains the loss of lateral equilibrium, phantom scatter and the occlusion of the source, but not scatter from the head of the machine.' })]));
      box.appendChild(BL.card('What you are looking at', [
        para('Seen from the detector, the source of a linac is a bright spot a millimetre or two across (typical), and the collimator is a window in front of it. With the collimator a distance <i>z</i> from the source, an opening that projects to a width <i>w</i> at the isocentre shows the axis only a width <i>w</i> × <i>z</i> ÷ (SAD − <i>z</i>) of the source. While that is much more than the spot, nothing is hidden and the output does not care about the source. Once it is not, part of the source is covered: the output falls steeply, and it becomes sensitive to the size of the spot, which is why two machines of the same model can differ in their smallest fields.'),
        para('The same geometry sets the penumbra: each edge is blurred by the source size times (SAD − <i>z</i>) ÷ <i>z</i>. A collimator close to the source gives a wide penumbra and occludes sooner. When the two penumbrae meet in the middle, the profile has no flat top, its maximum is below the open-field value, and the width at half of that lowered maximum stops shrinking with the setting. The source is modelled as a Gaussian spot; scatter from the flattening filter and transmission through the collimator are left out.')]));
    }
    draw();
    return () => {};
  }

  // ---- 3 volume averaging
  function tabAveraging(box) {
    function draw() {
      dropCharts(); BL.clear(box); save();
      const F = curMF(), det = detOf(st.det), pf = profileFn(F), L = det.face === 'rect' ? det.lx : det.d, d0 = pf(0), xs = [], xmax = Math.max(1.2, st.field * 0.5 + L * 0.5 + 0.8);
      for (let i = -150; i <= 150; i++) xs.push(i / 150 * xmax);
      const wy = wyOf(F), meas = x => { let d = 0; const a = F.kern.a; for (let i = 0; i < SD.length; i++) { if (!a[i]) continue; const s = Math.sqrt(SD[i] * SD[i] + F.sp * F.sp); d += a[i] * avgEdge(x, L, F.w, s) * edge(0, wy, s); } return d; };
      const m0 = meas(0), kv = kvol(det, F);
      box.appendChild(h('div', { class: 'row' }, num('small-field', 'Field setting', 'cm', st.field, 0.2, 10, 0.1, v => { st.field = v; draw(); }), detPick('small-det', v => { st.det = v; draw(); }), beamPick('small-beam', v => { st.beam = v; draw(); }),
        num('small-src', 'Source size (FWHM)', 'mm', +(st.src * 10).toFixed(2), 0, 6, 0.1, v => { st.src = v / 10; draw(); })));
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      box.appendChild(h('div', { class: 'split even' }, left, right));
      chart(left, { x: { label: 'position, cm', name: 'position', unit: 'cm' }, y: { label: '% of the true central dose', unit: '%', min: 0 }, legendAlways: true, label: 'True profile and the profile the detector records',
        marks: [{ x: -L / 2, label: 'detector' }, { x: L / 2 }],
        series: [{ name: 'Dose in water', color: '--s1', pts: xs.map(x => [x, 100 * pf(x) / d0]) }, { name: 'As this detector records it', color: '--s2', pts: xs.map(x => [x, 100 * meas(x) / d0]), dash: [5, 3] }] });
      right.appendChild(BL.card('The detector on the axis', [h('div', { class: 'readouts' },
        BL.readout('Reading ÷ true central dose', fmt.fix(1 / kv, 3)), BL.readout('Volume-averaging correction', fmt.fix(kv, 3)), BL.readout('Along the scan only', fmt.fix(d0 / m0, 3)),
        BL.readout('FWHM, true', mm(fwhmOf(pf), 2), 'mm'), BL.readout('FWHM, as recorded', mm(fwhmOf(meas), 2), 'mm'), BL.readout('Penumbra, true', mm(penOf(pf)), 'mm'), BL.readout('Penumbra, as recorded', mm(penOf(meas)), 'mm')),
        h('p', { class: 'small muted', text: det.name + ': ' + det.what.toLowerCase() + ' (typical of the class). Chambers are taken with their stem across the beam, so the beam sees the full length of the cavity; solid-state detectors point along the beam and show it a disc.' })]));
      const fs = []; for (let w = 0.3; w <= 4.001; w += 0.05) fs.push(w);
      const pick = ['ic125', 'ic015', 'diamond', 'diodeu'], col = ['--s1', '--s2', '--s3', '--s4'];
      chart(right, { x: { label: 'field setting, cm', name: 'setting', unit: 'cm', min: 0, max: 4 }, y: { label: 'volume-averaging correction', min: 0.98, max: 1.3 }, legendAlways: true, marks: [{ x: st.field, label: 'now' }], label: 'Volume-averaging correction against field size for four detectors',
        series: pick.map((id, i) => ({ name: detOf(id).short, color: col[i], dash: i % 2 ? [5, 3] : null, pts: fs.map(w => [w, kvol(detOf(id), fieldOf(F.kern, w, st.src, st.scd))]) })) });
      box.appendChild(BL.card('What you are looking at', [
        para('A detector reports the mean dose over its sensitive volume. In a wide field the dose is the same everywhere in that volume and the mean is the value at the centre. In a small field the profile is a peak with no flat top, the outer parts of the detector sit on the slopes, and the mean is below the central value: the detector reads low. The correction is the true central dose divided by the mean over the face of the detector, and it is worked out here from the computed profile exactly as you would from a measured one.'),
        para('The same averaging widens every penumbra the detector scans across, and it is the third way a field can be small: a field can have lateral equilibrium at its centre and still be small for a Farmer chamber. A summary of TRS-483 puts the practical limit at a volume-averaging correction of about 5%: beyond that, choose a smaller detector rather than a bigger correction. Profiles are taken from the spread functions fitted to this engine at 10 cm depth and the Gaussian source of the previous tab.')]));
    }
    draw();
    return () => {};
  }

  // ---- 4 field size
  function tabFwhm(box) {
    function draw() {
      dropCharts(); BL.clear(box); save();
      const kern = KERN[beamOf(st.beam).spec], F = curMF(), pf = profileFn(F), fw = fwhmOf(pf), o = occlusion({ fwhm: st.src, scd: st.scd, field: st.field, shape: 'slit' });
      box.appendChild(h('div', { class: 'row' }, num('small-field', 'Collimator setting', 'cm', st.field, 0.1, 6, 0.1, v => { st.field = v; draw(); }), num('small-src', 'Source size (FWHM)', 'mm', +(st.src * 10).toFixed(2), 0, 6, 0.1, v => { st.src = v / 10; draw(); }),
        num('small-scd', 'Source to collimator', 'cm', st.scd, 15, 85, 1, v => { st.scd = v; draw(); }), beamPick('small-beam', v => { st.beam = v; draw(); })));
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      box.appendChild(h('div', { class: 'split even' }, left, right));
      const fs = []; for (let w = 0.1; w <= 3.001; w += 0.05) fs.push(w);
      chart(left, { x: { label: 'collimator setting, cm', name: 'setting', unit: 'cm', min: 0, max: 3 }, y: { label: 'width at half maximum, cm', unit: 'cm', min: 0, max: 3.2 }, legendAlways: true, marks: [{ x: st.field, label: 'now' }], label: 'Measured full width at half maximum against the collimator setting',
        series: [{ name: 'FWHM = setting', color: '--s1', dash: [4, 3], pts: [[0, 0], [3, 3]] }, { name: 'Dose at 10 cm depth', color: '--s2', pts: fs.map(w => [w, fwhmOf(profileFn(fieldOf(kern, w, st.src, st.scd)))]) }, { name: 'Fluence in air', color: '--s3', dash: [6, 3], pts: fs.map(w => [w, occlusion({ fwhm: st.src, scd: st.scd, field: w, shape: 'slit' }).fwhm]) }] });
      left.appendChild(BL.card('This setting', [h('div', { class: 'readouts' }, BL.readout('Collimator setting', mm(st.field, 1), 'mm'), BL.readout('FWHM of the dose profile', mm(fw, 2), 'mm'), BL.readout('Difference', (fw >= st.field ? '+' : '−') + fmt.fix(Math.abs(fw - st.field) * 10, 2), 'mm'),
        BL.readout('FWHM of the fluence', mm(o.fwhm, 2), 'mm'), BL.readout('Central dose ÷ open-field level', fmt.fix(pf(0) / dose(fieldOf(kern, 30, st.src, st.scd), 0, 0), 3)))]));
      const sq = eqSquare({ a: st.a, b: st.b }), ci = eqSquare({ d: st.circ });
      right.appendChild(BL.card('Equivalent square small field size', [
        eq('S<sub>clin</sub> = √(A × B) &nbsp; for 0.7 &lt; A/B &lt; 1.4 &nbsp;&nbsp;&nbsp; S<sub>clin</sub> = r √π = 1.77 r &nbsp; for a circle &nbsp;&nbsp; (TRS-483)'),
        h('div', { class: 'row' }, num('small-a', 'In-plane FWHM, A', 'cm', st.a, 0.1, 6, 0.01, v => { st.a = v; draw(); }), num('small-b', 'Cross-plane FWHM, B', 'cm', st.b, 0.1, 6, 0.01, v => { st.b = v; draw(); }), num('small-circ', 'Circular field, FWHM diameter', 'cm', st.circ, 0.1, 6, 0.01, v => { st.circ = v; draw(); })),
        h('div', { class: 'readouts' }, BL.readout('Rectangle: S clin', h('span', { id: 'small-sclin', text: fmt.fix(sq.s, 3) }), 'cm'), BL.readout('A ÷ B', fmt.fix(sq.ratio, 2)), BL.readout('Circle: S clin', h('span', { id: 'small-scirc', text: fmt.fix(ci.s, 3) }), 'cm')),
        sq.ok ? null : h('div', { class: 'callout warn' }, h('p', { text: 'A ÷ B is outside 0.7 to 1.4: the field is too elongated for the geometric mean to stand for it, and tabulated correction factors should not be looked up with this size.' })),
        para('<i>A</i> and <i>B</i> are the widths at half maximum that you measure, not the collimator settings. <i>r</i> is the radius at which the dose is half of its maximum. This is the field size against which output correction factors are tabulated. It is a geometric equivalence (equal area), not the equal-scatter equivalent square, 4 × area ÷ perimeter, that is used for broad beams.', 'small muted')]));
      box.appendChild(BL.card('What you are looking at', [
        para('For a broad beam the width at half maximum agrees with the collimator setting, because the half-height point of each edge sits at the geometric edge and the maximum is the open-field level. In a small field the maximum itself has dropped: the centre is short of electrons and, in the smallest fields, sees only part of the source. Half of a lower maximum lies further out on the same slopes, so the measured width is greater than the setting. As the setting goes to zero the profile tends to the blur of the source and the electrons alone, and its width stops changing.'),
        para('This is why TRS-483 asks for the field size of a small field to be the FWHM of the profile measured at the measurement depth (10 cm is advised, deep enough to be clear of contaminating electrons), with the collimator setting recorded only as a label. The correction factors of a detector are tabulated against that measured size.')]));
    }
    draw();
    return () => {};
  }

  // ---- 5 detectors
  function tabDetectors(box) {
    const bench = BL.bench, top = h('div', { class: 'stack' }), mcCtl = h('div', { class: 'row' }), stage = h('div'), mcOut = h('div', { class: 'stack' });
    box.appendChild(top);
    function drawTop() {
      dropCharts(); BL.clear(top); save();
      const b = beamOf(st.beam), kern = KERN[b.spec], F = curMF(), Fref = fieldOf(kern, 10, st.src, st.scd), rl = lcpeRange(b.tpr);
      top.appendChild(h('div', { class: 'row' }, num('small-field', 'Field setting', 'cm', st.field, 0.3, 6, 0.1, v => { st.field = v; drawTop(); }), beamPick('small-beam', v => { st.beam = v; drawTop(); loadMC(); }),
        BL.field('Chart', BL.seg('small-group', [['solid', 'Solid-state and film'], ['chamber', 'Chambers and scintillator']], st.group, g => { st.group = g; drawTop(); }))));
      const rows = DETS.map(d => { const kv = kvol(d, F), kp = 1 / (pertOf(d, F) / pertOf(d, Fref)), lim = smallLimit(b.tpr, detSize(d));
        return [h('span', null, h('b', { text: d.name }), h('br'), h('span', { class: 'small dim', text: d.what })), fmt.fix(kv, 3), fmt.fix(kp, 3), fmt.fix(kModel(d, F, Fref), 3), isFinite(lim) ? cm(lim, 1) : '–', h('span', { class: 'small', text: d.trend })]; });
      top.appendChild(BL.card('Generic detectors in a ' + fmt.sig(st.field, 3) + ' cm square field, ' + b.name, [
        tbl([['Detector', 0], ['Volume averaging', 1], ['Density and energy (trend)', 1], ['Product', 1], ['Small below FWHM, cm', 1], ['Behaviour', 0]], rows),
        h('p', { class: 'small dim', text: 'Corrections relative to a 10 × 10 cm field: above 1 the detector reads low. Volume averaging is computed from the profile and the typical size of each class. The density and energy column is an illustrative trend sized to the loss of lateral equilibrium in this field; it is not data for any real detector. For a real detector take the output correction factor from the tables of TRS-483 or from the literature for that model.' })]));
      const fs = []; for (let w = 0.4; w <= 4.001; w += 0.1) fs.push(w);
      const ids = st.group === 'solid' ? ['diodeu', 'diodes', 'diamond', 'film'] : ['ic125', 'ic015', 'farmer', 'scint'], col = ['--s1', '--s2', '--s3', '--s4'];
      const cbox = h('div');
      top.appendChild(BL.card('Model output correction against field size (trend only)', [cbox]));
      chart(cbox, { x: { label: 'field setting, cm', name: 'setting', unit: 'cm', min: 0, max: 4 }, y: { label: 'correction relative to 10 × 10 cm', min: st.group === 'solid' ? 0.9 : 0.95, max: st.group === 'solid' ? 1.06 : 1.4 }, legendAlways: true, label: 'Model output correction factor against field size',
        marks: [{ x: st.field, label: 'now' }].concat(isFinite(rl) ? [{ x: 2 * rl, label: '2 × r LCPE' }] : []),
        series: ids.map((id, i) => ({ name: detOf(id).short, color: col[i], dash: i % 2 ? [5, 3] : null, pts: fs.map(w => [w, kModel(detOf(id), fieldOf(kern, w, st.src, st.scd), Fref)]) })) }, { aspect: 0.36, maxH: 300 });
    }
    drawTop();
    // the Monte Carlo cavity
    box.appendChild(BL.card('Density and atomic number, on the bench', [mcCtl, h('div', { class: 'split even' }, stage, mcOut)]));
    bench.mount(stage);
    function loadMC() {
      save(); BL.clear(mcCtl);
      mcCtl.appendChild(BL.field('Cavity material', BL.seg('small-cav', CAVS, st.cav, c => { st.cav = c; loadMC(); })));
      mcCtl.appendChild(BL.field('Strip width', BL.seg('small-cavw', [[0.6, '0.6 cm'], [1, '1 cm'], [3, '3 cm']], st.cavw, w => { st.cavw = +w; loadMC(); })));
      bench.load(cavityScene(beamOf(st.beam).spec, st.cav, st.cavw));
      update();
    }
    function ratio() {
      const W = bench.W, c = bench.regionReading(1, 6), w = bench.regionReading(2, 5);
      const ok = W && W.nb >= 4 && c.dose > 0 && w.dose > 0 && isFinite(c.rel) && isFinite(w.rel);
      return { r: c.dose / w.dose, rel: Math.hypot(c.rel, w.rel), n: W ? W.nPrim : 0, ok: ok, crel: c.rel, wrel: w.rel };
    }
    function update() {
      const m = ratio();
      BL.clear(mcOut);
      mcOut.appendChild(h('div', { class: 'readouts' }, BL.readout('Dose in the cavity ÷ dose in water', m.ok ? fmt.fix(m.r, 3) : '–'), BL.readout('Uncertainty (1 s.e.)', m.ok ? fmt.fix(100 * m.rel, 1) : '–', '%'), BL.readout('Histories', fmt.count(m.n))));
      mcOut.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', id: 'small-cavrec', text: 'Record this ratio', on: { click: () => recordCav(true) } }), h('button', { class: 'btn small quiet', type: 'button', id: 'small-cavclear', text: 'Clear', on: { click: () => { st.cavs = []; save(); update(); } } })));
      const mine = st.cavs.filter(p => p.b === st.beam);
      if (mine.length) {
        const wide = m2 => mine.find(p => p.m === m2 && p.w === 3);
        mcOut.appendChild(tbl([['Cavity', 0], ['Strip, cm', 1], ['Cavity ÷ water', 1], ['± (1 s.e.)', 1], ['÷ the 3 cm value', 1]], mine.map(p => { const z = wide(p.m); return [(CAVS.find(c => c[0] === p.m) || [0, p.m])[1], String(p.w), fmt.fix(p.r, 3), fmt.fix(p.e, 3), z && p.w !== 3 ? pm(p.r / z.r, p.r / z.r * Math.hypot(p.e / p.r, z.e / z.r), 3) : '–']; })));
      }
      mcOut.appendChild(para('Two identical strip beams run side by side. One meets a bar 2 mm square at 5 cm depth made of the chosen material; the other meets only water, scored in the same place. The reading is the dose to the bar divided by the dose to that water, each from its own beam. Record it for the 3 cm strip and for a narrow one: the last column is how the response of the cavity changes as the field shrinks. A dense cavity gains (it makes more of its own electrons and keeps them), an air cavity loses.', 'small muted'));
      mcOut.appendChild(para('What stands in for what: aluminium (Z 13, 2.70 g/cm³) for silicon (Z 14, 2.33 g/cm³); graphite at 1.7 g/cm³ for diamond, which is the same element at 3.5 g/cm³ and so perturbs more; the engine’s plastic for a scintillator; air for a chamber cavity with no wall or electrode. The bar runs right through the slice, so it is a rod, not a chip: read the direction and rough size of the effect, not a correction factor. Expect to run tens of millions of histories for a percent, more for air.', 'small muted'));
    }
    function recordCav(say) {
      const m = ratio();
      if (!m.ok || m.n < 20000) { if (say) BL.toast('Run the beam first: there is no ratio to record yet.'); return; }
      st.cavs = st.cavs.filter(p => !(p.b === st.beam && p.m === st.cav && p.w === st.cavw)).concat([{ b: st.beam, m: st.cav, w: st.cavw, r: +m.r.toFixed(4), e: +(m.r * m.rel).toFixed(4), n: m.n }]);
      save(); update();
    }
    const offU = bench.on('update', update), offD = bench.on('done', () => { recordCav(false); const m = ratio(); if (m.ok) heard('Beam run finished: dose in the cavity over dose in water ' + fmt.fix(m.r, 3) + ', uncertainty ' + fmt.fix(100 * m.rel, 1) + ' per cent, ' + fmt.count(m.n) + ' histories'); });
    loadMC();
    box.appendChild(BL.card('Field output factors and output correction factors', [
      eq('Ω = (M<sub>clin</sub> ÷ M<sub>msr</sub>) × k &nbsp;&nbsp;&nbsp; k = [D<sub>w</sub> ÷ D<sub>det</sub>]<sub>clin</sub> ÷ [D<sub>w</sub> ÷ D<sub>det</sub>]<sub>msr</sub> &nbsp;&nbsp; (TRS-483)'),
      para('The field output factor Ω is a ratio of doses to water: the dose on the axis of the clinical field <i>f</i><sub>clin</sub> divided by that of the machine-specific reference field <i>f</i><sub>msr</sub> (10 × 10 cm where the machine has one). What is measured is a ratio of readings <i>M</i>. The two are equal only if the detector’s reading per unit dose to water is the same in both fields. In a small field it is not, so the ratio of readings is multiplied by the output correction factor <i>k</i>, which belongs to one detector model, one field size and one type of machine. <i>D</i><sub>det</sub> is the mean dose to the sensitive volume, so <i>k</i> carries the volume averaging as well as the density and energy effects.'),
      para('<i>k</i> comes from Monte Carlo or from comparison with detectors that need little correction. Air-filled chambers under-respond in small fields (<i>k</i> above 1); silicon diodes and other dense detectors usually over-respond in the smallest ones (<i>k</i> below 1). No detector is ideal, so the code of practice advises two or, better, three different types whose corrections lie on either side of 1, for example a small chamber, film and an unshielded diode, or a diamond, a liquid chamber and a scintillator. Agreement between them after correction is the check.'),
      eq('Ω = [M<sub>int</sub> ÷ M<sub>msr</sub>]<sub>chamber</sub> × [M<sub>clin</sub> ÷ M<sub>int</sub>]<sub>detector</sub> × k<sub>detector</sub>(clin, int) &nbsp;&nbsp; (intermediate field method)'),
      para('A small detector is rarely trustworthy all the way up to the reference field: an unshielded diode over-responds to the low-energy scatter of a large field. The intermediate field method (often called daisy-chaining) uses an ionisation chamber from the reference field down to an intermediate field that is as small as it can be without being small for the chamber, typically 4 or 5 cm, and the small detector only below that. The chain removes the diode’s energy dependence between the large fields. It does not remove what happens in the small field itself: the detector’s correction factor, now referred to the intermediate field, is still needed.')]));
    return () => { offU(); offD(); bench.unmount(); };
  }

  // ---- 6 output factor exercise
  const EXD = ['ic125', 'diodeu', 'scint'], EXF = [10, 4, 1], SENS = { ic125: 2.65, diodeu: 6.1, scint: 1.2 };
  function newEx() { return { fw: +(0.1 + 0.14 * Math.random()).toFixed(3), setup: 'scan', ox: +((Math.random() < 0.5 ? -1 : 1) * (0.06 + 0.06 * Math.random())).toFixed(3), oy: +((Math.random() < 0.5 ? -1 : 1) * (0.03 + 0.05 * Math.random())).toFixed(3), log: {}, ans: '', shown: false, checked: null }; }
  const exField = (ex, s) => fieldOf(KERN.mv6, s, ex.fw, 40);
  const exTruth = ex => dose(exField(ex, 1), 0, 0) / dose(exField(ex, 10), 0, 0);
  function exReading(ex, id, s) {
    const off = ex.setup === 'laser' && s < 4 ? [ex.ox, ex.oy] : [0, 0], det = detOf(id);
    return SENS[id] * 0.662 * reading(det, exField(ex, s), off[0], off[1]) / reading(det, exField(ex, 10)) * dose(exField(ex, 10), 0, 0) / dose(exField(ex, 10), 0, 0) * (reading(det, exField(ex, 10)) / detMean(det, exField(ex, 10)) / pertOf(det, exField(ex, 10))) * (1 + 0.0012 * (Math.random() + Math.random() - 1));
  }
  const exMean = (ex, id, s) => { const a = ex.log[id + '|' + s] || []; return a.length ? sum(a) / a.length : NaN; };
  // Every way of turning the readings into an output factor, from the means in the log.
  function exWork(ex) {
    const out = {}, ic = EXD[0];
    for (const id of EXD) {
      const det = detOf(id), m10 = exMean(ex, id, 10), m4 = exMean(ex, id, 4), m1 = exMean(ex, id, 1), kv = kvol(det, exField(ex, 1)) / kvol(det, exField(ex, 4));
      const chain = m1 / m4 * exMean(ex, ic, 4) / exMean(ex, ic, 10), kp = pertOf(det, exField(ex, 4)) / pertOf(det, exField(ex, 1));
      out[id] = { m10: m10, m4: m4, m1: m1, direct: m1 / m10, chain: chain, kvol: kv, chainVol: chain * kv, kpert: kp, full: chain * kv * kp };
    }
    return out;
  }
  function tabOutput(box) {
    if (!st.ex || !st.ex.log) st.ex = newEx();
    const pred = W3.predict({ id: 'small-predict-of', prompt: 'Before you measure anything: what is the field output factor of the 1 × 1 cm field of this 6 MV beam, relative to 10 × 10 cm?', unit: '', relative: true, tolerance: 0.05, format: v => fmt.fix(v, 3) });
    function draw() {
      BL.clear(box); save();
      const ex = st.ex, w = exWork(ex), truth = exTruth(ex), have = EXD.every(id => EXF.every(s => isFinite(exMean(ex, id, s))));
      box.appendChild(h('div', { class: 'row' }, BL.field('Set-up of the 1 cm field', BL.seg('small-setup', [['scan', 'Centred by scanning'], ['laser', 'Set to the lasers']], ex.setup, s => { ex.setup = s; ex.log = {}; ex.checked = null; draw(); })), h('span', { class: 'grow' }),
        h('button', { class: 'btn', type: 'button', id: 'small-newex', text: 'A new machine (new numbers)', on: { click: () => { st.ex = newEx(); if (pred) { try { pred.reset(); } catch (e) { /* ignore */ } } draw(); } } })));
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      box.appendChild(h('div', { class: 'split even' }, left, right));
      left.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'legend', text: 'The task' }),
        para('Find the field output factor of the 1 × 1 cm field of a 6 MV beam, relative to 10 × 10 cm, at 10 cm depth and 100 cm from the source. You have three detectors: a 0.125 cm³ scanning chamber, an unshielded diode and a plastic scintillator. Take readings in the 10 cm, 4 cm and 1 cm fields with each. The machine, its source size and the detectors are invented for this exercise; the truth is hidden until you ask for it.')));
      if (pred && pred.el) left.appendChild(pred.el);
      const fire = (id, s) => h('button', { class: 'btn small', type: 'button', id: 'small-fire-' + id + '-' + s, text: s + ' cm', on: { click: () => { const k = id + '|' + s; (ex.log[k] = ex.log[k] || []).push(+exReading(ex, id, s).toFixed(4)); ex.checked = null; draw(); } } });
      left.appendChild(h('div', { class: 'screen' }, h('div', { class: 'screen-bar' }, h('span', { class: 'lamp' }, h('i'), 'Electrometer'), h('span', null, '100 MU per reading')),
        h('div', { style: 'padding:12px;display:flex;flex-direction:column;gap:10px' }, EXD.map(id => h('div', { class: 'row' }, h('span', { class: 'small', style: 'color:var(--screen-dim);min-width:150px', text: detOf(id).short }), EXF.map(s => fire(id, s)))),
          h('div', { class: 'row' }, h('button', { class: 'btn small primary', type: 'button', id: 'small-fire-all', text: 'Take every reading once', on: { click: () => { for (const id of EXD) for (const s of EXF) { const k = id + '|' + s; (ex.log[k] = ex.log[k] || []).push(+exReading(ex, id, s).toFixed(4)); } ex.checked = null; draw(); heard('Every detector read once in every field: ' + EXD.length * EXF.length + ' readings added to the log'); } } }),
            h('button', { class: 'btn small quiet', type: 'button', id: 'small-clearlog', style: 'color:var(--screen-dim)', text: 'Clear the log', on: { click: () => { ex.log = {}; ex.checked = null; draw(); } } })))));
      const f4 = v => (isFinite(v) ? fmt.fix(v, 4) : '–'), f3 = v => (isFinite(v) ? fmt.fix(v, 3) : '–');
      left.appendChild(BL.card('Mean readings, nC per 100 MU', [tbl([['Detector', 0], ['10 cm', 1], ['4 cm', 1], ['1 cm', 1], ['Readings', 1]], EXD.map(id => [detOf(id).short, f4(w[id].m10), f4(w[id].m4), f4(w[id].m1), String(EXF.reduce((n, s) => n + (ex.log[id + '|' + s] || []).length, 0))])),
        ex.setup === 'laser' ? h('p', { class: 'small dim', text: 'Set to the lasers, the detector sits about a millimetre off the centre of the 1 cm field, by an amount you do not know.' }) : null]));
      const dev = v => (ex.shown && isFinite(v) ? ' (' + (v >= truth ? '+' : '−') + fmt.fix(Math.abs(v / truth - 1) * 100, 1) + '%)' : '');
      right.appendChild(BL.card('Working', [have ? tbl([['Detector', 0], ['M(1) ÷ M(10)', 1], ['Through 4 cm', 1], ['Volume averaging', 1], ['× that', 1], ['Density (trend)', 1], ['Corrected', 1]],
        EXD.map(id => [detOf(id).short, f3(w[id].direct) + dev(w[id].direct), f3(w[id].chain) + dev(w[id].chain), f3(w[id].kvol), f3(w[id].chainVol) + dev(w[id].chainVol), f3(w[id].kpert), f3(w[id].full) + dev(w[id].full)]))
        : h('p', { class: 'small dim', text: 'Take at least one reading with every detector in every field. Repeat them: the means are used.' }),
        h('p', { class: 'small muted', html: '<b>M(1) ÷ M(10)</b>: the plain ratio of readings. <b>Through 4 cm</b>: the intermediate field method, [M(1) ÷ M(4)] of the detector × [M(4) ÷ M(10)] of the chamber. <b>Volume averaging</b>: the correction for the 1 cm field relative to the 4 cm field, from the profile and the size of the detector. <b>Density (trend)</b>: this page’s illustrative correction for the density of the detector, referred to the 4 cm field. It is not tabulated data: no published correction factors are built into this program.' })]));
      const inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'small-answer', autocomplete: 'off', style: 'max-width:120px' });
      inp.value = ex.ans || '';
      inp.addEventListener('change', () => { ex.ans = inp.value; save(); });
      right.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'legend', text: 'Your answer' }),
        h('div', { class: 'row', style: 'align-items:flex-end' }, BL.field('Field output factor of the 1 cm field', inp, 'small-answer'),
          h('button', { class: 'btn primary', type: 'button', id: 'small-check', text: 'Check', on: { click: () => { const v = parseFloat(String(inp.value).replace(',', '.')); ex.ans = inp.value; if (!have) { BL.toast('Take the readings first.'); return; } ex.checked = isFinite(v) ? Math.abs(v / truth - 1) <= 0.015 : null; if (isFinite(v)) outMission(v, truth); if (pred && !ex.predDone && W3.num(pred.value()) !== null) { try { pred.reveal(truth); } catch (e) { /* ignore */ } ex.predDone = true; } draw(); heard(ex.checked === true ? 'Your field output factor is within 1.5 per cent of the true value' : ex.checked === false ? 'Your field output factor is more than 1.5 per cent from the true value' : 'Enter a number for the field output factor'); } } }),
          h('button', { class: 'btn', type: 'button', id: 'small-reveal', text: ex.shown ? 'Hide the truth' : 'Reveal the truth', on: { click: () => { if (!have && !ex.shown) { BL.toast('Take the readings first.'); return; } ex.shown = !ex.shown; draw(); } } }),
          ex.checked === true ? h('span', { class: 'chip good', id: 'small-verdict', text: 'within 1.5%' }) : ex.checked === false ? h('span', { class: 'chip bad', id: 'small-verdict', text: 'more than 1.5% out' }) : null),
        ex.shown ? h('div', { class: 'callout', id: 'small-truth' }, h('p', { text: 'True field output factor: ' + fmt.fix(truth, 3) + '. The source of this machine is ' + fmt.fix(ex.fw * 10, 2) + ' mm FWHM. The percentages in the working are each result against this value.' })) : null));
      box.appendChild(BL.card('What to notice', [
        para('The three plain ratios disagree by several percent, and none of them is the output factor. The chamber is low because its cavity is half as wide as the field: almost all of that is volume averaging, and the correction recovers most of it. The diode is low for a different reason: it over-responds to the scattered photons of the 10 cm field, so its reference reading is too high. Going through the 4 cm field with the chamber removes that. What is left for the diode is a small over-response in the 1 cm field itself, which only a correction factor for that detector can remove. The scintillator needs almost nothing, which is why it, film and the corrected results of the others are used to check one another.'),
        para('Now set the detector to the lasers instead of scanning for the centre, clear the log and measure again: every 1 cm reading falls, by an amount that depends on the detector, and no correction factor repairs it. In a real measurement you would also correct for recombination and polarity where they change with field size, wait for the diode and the scintillator to stabilise, and use the tabulated correction factors of TRS-483 for your detector models with their uncertainties.', 'small muted')]));
    }
    draw();
    return () => {};
  }

  // ---- 7 centring
  function tabCentring(box) {
    if (!st.cen) st.cen = { ox: 0.12, oy: -0.08, scans: 0, last: '' };
    function draw() {
      dropCharts(); BL.clear(box); save();
      const b = beamOf(st.beam), kern = KERN[b.spec], det = detOf(st.det), F = curMF(), m0 = detMean(det, F, 0, 0), cen = st.cen;
      box.appendChild(h('div', { class: 'row' }, num('small-field', 'Field setting', 'cm', st.field, 0.3, 4, 0.1, v => { st.field = v; draw(); }), detPick('small-det', v => { st.det = v; draw(); }), beamPick('small-beam', v => { st.beam = v; draw(); })));
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      box.appendChild(h('div', { class: 'split even' }, left, right));
      const offs = []; for (let o = 0; o <= 0.2001; o += 0.01) offs.push(o);
      const sizes = [0.5, 1, 2], col = ['--s1', '--s2', '--s3'];
      chart(left, { x: { label: 'centring error, mm', name: 'error', unit: 'mm', min: 0, max: 2 }, y: { label: '% of the centred reading', unit: '%', min: 80, max: 101 }, legendAlways: true, label: 'Reading against centring error for three field sizes',
        marks: [{ x: 0.5, label: '0.5 mm' }, { x: 1, label: '1 mm' }],
        series: sizes.map((s, i) => { const Fs = fieldOf(kern, s, st.src, st.scd), c = detMean(det, Fs, 0, 0); return { name: s + ' cm field', color: col[i], dash: i === 1 ? [5, 3] : null, pts: offs.map(o => [o * 10, 100 * detMean(det, Fs, o, 0) / c]) }; }) });
      const loss = o => 100 * (1 - detMean(det, F, o, 0) / m0);
      left.appendChild(BL.card('This field, ' + det.short, [h('div', { class: 'readouts' }, BL.readout('Lost at 0.5 mm', fmt.fix(loss(0.05), 2), '%'), BL.readout('Lost at 1 mm', fmt.fix(loss(0.1), 2), '%'), BL.readout('Lost at 2 mm', fmt.fix(loss(0.2), 2), '%'))]));
      // centring by scanning
      const now = detMean(det, F, cen.ox, cen.oy) / m0, xs = [], span = Math.max(1, st.field * 0.5 + 0.8);
      for (let i = -100; i <= 100; i++) xs.push(i / 100 * span);
      const sx = xs.map(x => [x, 100 * detMean(det, F, x, cen.oy) / m0]), sy = xs.map(x => [x, 100 * detMean(det, F, cen.ox, x) / m0]);
      chart(right, { x: { label: 'tank position, cm from the centre of the field', name: 'position', unit: 'cm' }, y: { label: '% of the centred reading', unit: '%', min: 0 }, legendAlways: true, label: 'Scans through the present detector position',
        marks: [{ x: cen.ox, label: 'detector, x', color: '--s1' }, { x: cen.oy, label: 'detector, y', color: '--s2' }],
        series: [{ name: 'Cross-plane scan (x)', color: '--s1', pts: sx }, { name: 'In-plane scan (y)', color: '--s2', pts: sy, dash: [5, 3] }] });
      const centre = axis => { const o = axis === 'x' ? cen.oy : cen.ox, fn = x => detMean(det, F, axis === 'x' ? x : cen.ox, axis === 'x' ? cen.oy : x), jit = 0.004 * (Math.random() - 0.5);
        if (axis === 'x') cen.ox = +jit.toFixed(4); else cen.oy = +jit.toFixed(4); cen.scans++; cenMission(cen); cen.last = 'Scanned in ' + axis + ' with the other axis ' + fmt.fix(Math.abs(o) * 10, 2) + ' mm off: peak ' + fmt.fix(100 * fn(0) / m0, 1) + '% of the centred reading; moved to the midpoint of the two half-height points.'; draw(); };
      right.appendChild(BL.card('Centre the detector by scanning', [h('div', { class: 'readouts' }, BL.readout('Offset in x', h('span', { id: 'small-ox', text: fmt.fix(cen.ox * 10, 2) }), 'mm'), BL.readout('Offset in y', h('span', { id: 'small-oy', text: fmt.fix(cen.oy * 10, 2) }), 'mm'), BL.readout('Reading', h('span', { id: 'small-cenread', text: fmt.fix(100 * now, 2) }), '% of centred')),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', id: 'small-scanx', text: 'Scan x and move to the centre', on: { click: () => centre('x') } }), h('button', { class: 'btn', type: 'button', id: 'small-scany', text: 'Scan y and move to the centre', on: { click: () => centre('y') } }),
          h('button', { class: 'btn quiet', type: 'button', id: 'small-miss', text: 'Set up to the lasers again', on: { click: () => { st.cen = { ox: +((Math.random() < 0.5 ? -1 : 1) * (0.05 + 0.1 * Math.random())).toFixed(3), oy: +((Math.random() < 0.5 ? -1 : 1) * (0.05 + 0.1 * Math.random())).toFixed(3), scans: 0, last: '' }; draw(); } } })),
        cen.last ? h('p', { class: 'small muted', text: cen.last }) : h('p', { class: 'small dim', text: 'Lasers and the light field are good to about a millimetre (typical). That is not enough here.' })]));
      box.appendChild(BL.card('What you are looking at', [
        para('A small field has no flat top, so a detector that is not at the centre sits on a slope and reads low. The loss grows roughly with the square of the error near the centre and is far larger for a 0.5 cm field than for a 2 cm one. A detector that is large for the field loses less from a small error, only because it was already averaging over the slope. The error always lowers the reading, so an output factor measured off centre is always too small.'),
        para('The centre is found with the beam, not with lasers. Scan across the field in one direction, take the midpoint between the two half-height points as the centre and move there; then scan the other direction through that point, and repeat the first, because a scan taken off the centre of the other axis has a lower peak although its midpoint is still right. Use small steps, check at the measurement depth, and repeat after any change of collimator: the centre of a small field can move by tenths of a millimetre when the jaws or leaves are reset. The scan here is ideal: a real one adds noise, the finite step and any tilt of the tank.', 'small muted')]));
    }
    draw();
    return () => {};
  }

  // ---- 8 the machine-specific reference field
  function tabMsr(box) {
    function draw() {
      dropCharts(); BL.clear(box); save();
      const b = beamOf(st.beam), t10 = tpr10(st.tprs, st.S), rl = lcpeRange(t10);
      box.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'legend', text: 'The idea' }),
        para('Reference dosimetry rests on a chamber calibrated in a 10 × 10 cm field and on beam-quality factors worked out for that field. Some machines cannot make it: a gamma stereotactic unit, a robotic-arm linac with circular collimators, a helical tomotherapy unit, a linac with a small add-on collimator. For these, TRS-483 defines a <b>machine-specific reference field</b>, <i>f</i><sub>msr</sub>: the field of that machine that is as close as it can get to the conventional one, usually its largest. The chamber is calibrated in the conventional field as always, and one extra factor carries it to the msr field.'),
        eq('D<sub>w</sub>(f<sub>msr</sub>) = M(f<sub>msr</sub>) × N<sub>D,w,Q0</sub> × k(f<sub>msr</sub>, f<sub>ref</sub>; Q<sub>msr</sub>, Q<sub>0</sub>) &nbsp;&nbsp; (TRS-483)'),
        para('<i>M</i> is the fully corrected reading in the msr field, <i>N</i><sub>D,w,Q0</sub> the calibration coefficient in the reference quality <i>Q</i><sub>0</sub> (usually cobalt-60), and the last factor accounts for the difference in the chamber’s response between the conventional reference field at <i>Q</i><sub>0</sub> and the msr field at the quality of this machine. It is tabulated for each chamber type and machine type, or built from the ordinary <i>k</i><sub>Q</sub> and a field-size factor. The msr field must not itself be small for the chamber: its edges have to be at least <i>r</i><sub>LCPE</sub> beyond the outside of the chamber. For equivalent square msr fields of 6 cm and more a Farmer-type chamber qualifies; below that a smaller reference-class chamber is used.')));
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      box.appendChild(h('div', { class: 'split even' }, left, right));
      left.appendChild(BL.card('Beam quality of the 10 × 10 cm field the machine cannot make', [
        eq('TPR<sub>20,10</sub>(10) = [TPR<sub>20,10</sub>(S) + c (10 − S)] ÷ [1 + c (10 − S)], &nbsp; c = 16.15 × 10<sup>−3</sup> &nbsp;&nbsp; (TRS-483)'),
        h('div', { class: 'row' }, num('small-s', 'Equivalent square msr field, S', 'cm', st.S, 3, 12, 0.1, v => { st.S = v; draw(); }), num('small-tprs', 'Measured TPR20,10(S)', '', st.tprs, 0.5, 0.85, 0.001, v => { st.tprs = v; draw(); })),
        h('div', { class: 'readouts' }, BL.readout('TPR20,10(10)', h('span', { id: 'small-tpr10', text: fmt.fix(t10, 4) })), BL.readout('Change from TPR20,10(S)', (t10 >= st.tprs ? '+' : '−') + fmt.fix(Math.abs(t10 - st.tprs), 4)), BL.readout('r LCPE at this quality', cm(rl), 'cm'), BL.readout('Farmer chamber (2.4 cm) needs FWHM of', cm(smallLimit(t10, 2.4), 1), 'cm')),
        para('<i>k</i><sub>Q</sub> data are indexed by the quality of a 10 × 10 cm field. TPR<sub>20,10</sub> falls as the field shrinks, because less scatter reaches 20 cm depth, so the value measured in the msr field of equivalent square side <i>S</i> (cm) is converted to the value the 10 × 10 cm field would have had. <i>c</i> is quoted as (16.15 ± 0.12) × 10<sup>−3</sup>. The code of practice gives a parallel expression for %dd(10,10)<sub>x</sub> and tables of <i>S</i> for circular fields and beams without a flattening filter; those were not checked for this page and are not reproduced.', 'small muted')]));
      // a check against this program's own beam model
      const m = b.model, rows = [];
      if (m && typeof m.tpr === 'function') for (const S of [4, 5, 6, 8, 10]) { const tS = m.tpr(20, S), est = tpr10(tS, S), ref = m.tpr(20, 10); if (isFinite(tS) && isFinite(ref)) rows.push([String(S), fmt.fix(tS, 4), fmt.fix(est, 4), fmt.fix(ref, 4), (est >= ref ? '+' : '−') + fmt.fix(Math.abs(est / ref - 1) * 100, 2) + '%']); }
      right.appendChild(BL.card('Try it on this program’s beam model: ' + b.name, [h('div', { class: 'row' }, beamPick('small-beam', v => { st.beam = v; draw(); })),
        rows.length ? tbl([['S, cm', 1], ['TPR20,10(S), model', 1], ['Converted to 10 cm', 1], ['TPR20,10(10), model', 1], ['Difference', 1]], rows) : h('p', { class: 'small dim', text: 'The beam models are not loaded in this build.' }),
        h('p', { class: 'small dim', text: 'The beam model of this program is a smooth fit, not a measurement, so the difference tests the model as much as the equation. A published evaluation of the conversion should be consulted for its accuracy on real beams.' })]));
      right.appendChild(BL.card('The chain of fields', [h('ol', { class: 'prose small' },
        h('li', { html: '<b>f<sub>ref</sub></b>, 10 × 10 cm: where the chamber is calibrated and where <i>k</i><sub>Q</sub> is defined.' }),
        h('li', { html: '<b>f<sub>msr</sub></b>: the reference field of this machine. Reference dosimetry is done here with an ionisation chamber.' }),
        h('li', { html: '<b>f<sub>int</sub></b> (optional), about 4 to 5 cm: the smallest field that is not small for the chamber. Hand over to a small detector here.' }),
        h('li', { html: '<b>f<sub>clin</sub></b>: the small clinical field. Field output factor Ω = ratio of readings × output correction factor.' })),
        h('p', { class: 'small muted', text: 'On a C-arm linac that can set 10 × 10 cm, the msr field is the conventional reference field and the first step is ordinary TRS-398 or TG-51 dosimetry.' })]));
    }
    draw();
    return () => {};
  }

  // ---------- beam pickers grouped by vendor and machine ----------
  function machGroups(list) {
    const groups = [], idx = {}, order = { Generic: 0, Varian: 1, Elekta: 2 };
    for (const b of list) {
      const mc = BL.machines && BL.machines.forBeam ? BL.machines.forBeam(b.id) : null;
      const label = mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) : 'Generic', rank = mc ? (order[mc.vendor] === undefined ? 3 : order[mc.vendor]) : 0;
      if (!(label in idx)) { idx[label] = { group: label, rank: rank, items: [] }; groups.push(idx[label]); }
      idx[label].items.push([b.id, b.name]);
    }
    groups.sort((a, b) => a.rank - b.rank || (a.group < b.group ? -1 : 1));
    return groups.map(g => ({ group: g.group, items: g.items }));
  }

  // ---------- your own readings: field output factors with volume averaging and daisy-chaining ----------
  // rows: [[detector name, field side (cm), reading]]. classOf maps a detector name to one of the generic classes (DETS ids).
  function guessDet(name) {
    const n = String(name);
    if (/scint|exradin w/i.test(n)) return 'scint'; if (/film/i.test(n)) return 'film'; if (/diamond|60019/i.test(n)) return 'diamond';
    if (/unshield/i.test(n)) return 'diodeu'; if (/shield|dfd/i.test(n)) return 'diodes'; if (/diode|sfd|edge|pfd|60017|60018|efd/i.test(n)) return 'diodeu';
    if (/pinpoint|31014|31022|micro|0\.01/i.test(n)) return 'ic015'; if (/farmer|30013|2571|a12|0\.6/i.test(n)) return 'farmer'; return 'ic125';
  }
  const OWN = { rows: [], classOf: {}, chamber: '', int: 4, ref: 10, name: '', keep: false, info: null };
  const meanOf = a => a.reduce((x, y) => x + y, 0) / a.length;
  function ownOutput(o) {
    const out = { ok: false, detectors: [], warnings: [], error: '' };
    const rows = (o.rows || []).filter(r => r.length >= 3 && String(r[0]).trim() !== '' && isFinite(r[1]) && isFinite(r[2]));
    if (!rows.length) { out.error = 'There are no usable rows. Each row needs a detector name, a field side in cm and a reading.'; return out; }
    const ref = o.ref > 0 ? o.ref : 10, int = o.int > 0 ? o.int : 4, b = beamOf(o.beam), kern = KERN[b.spec], src = o.src === undefined ? 0.15 : o.src, scd = o.scd === undefined ? 40 : o.scd;
    const F = s => fieldOf(kern, s, src, scd), key = x => Math.round(x * 1000) / 1000;
    const names = Array.from(new Set(rows.map(r => String(r[0]).trim()))), cells = {};
    for (const r of rows) { if (r[2] <= 0) out.warnings.push('A reading of ' + r[2] + ' (' + r[0] + ', ' + r[1] + ' cm) is zero or negative and was left out.'); else if (r[1] < 0.3 || r[1] > 40) out.warnings.push('A field of ' + r[1] + ' cm (' + r[0] + ') is outside 0.3 to 40 cm: check the unit of the field column (cm).'); if (r[2] <= 0) continue; const k = String(r[0]).trim() + '|' + key(r[1]); (cells[k] = cells[k] || []).push(r[2]); }
    const cell = (n, s) => { const a = cells[n + '|' + key(s)]; if (!a) return null; const m = meanOf(a), sd = a.length > 1 ? Math.sqrt(a.reduce((t, x) => t + (x - m) * (x - m), 0) / (a.length - 1)) : NaN; return { m: m, n: a.length, rel: a.length > 1 ? sd / Math.sqrt(a.length) / m : NaN }; };
    const chamber = names.indexOf(o.chamber) >= 0 ? o.chamber : null;
    if (!chamber) out.warnings.push('No reference chamber is chosen, so the daisy-chain (intermediate field) method is not available. Choose the chamber that has readings at both the reference and the intermediate field.');
    const model = s => dose(F(s), 0, 0) / dose(F(ref), 0, 0);
    for (const nm of names) {
      const det = detOf((o.classOf && o.classOf[nm]) || guessDet(nm)), fields = Array.from(new Set(rows.filter(r => String(r[0]).trim() === nm && r[2] > 0).map(r => key(r[1])))).sort((a, b2) => b2 - a);
      const Mr = cell(nm, ref), Mi = cell(nm, int), ci = chamber && nm !== chamber ? cell(chamber, int) : null, cr = chamber && nm !== chamber ? cell(chamber, ref) : null, line = { name: nm, detId: det.id, rows: [] };
      if (!Mr) out.warnings.push(nm + ' has no reading at the reference field of ' + ref + ' cm: only the daisy-chain through ' + int + ' cm can reach the small fields' + (Mi ? '.' : ', and it has no reading at ' + int + ' cm either.'));
      for (const s of fields) {
        const M = cell(nm, s), r = { s: s, n: M.n, mean: M.m, direct: NaN, directVol: NaN, chain: NaN, chainVol: NaN, best: NaN, model: model(s), diff: NaN, u: NaN };
        const kvs = kvol(det, F(s)), kvr = kvol(det, F(ref)), kvi = kvol(det, F(int));
        if (Mr) { r.direct = M.m / Mr.m; r.directVol = r.direct * kvs / kvr; }
        if (Mi && ci && cr && s !== ref) { r.chain = (M.m / Mi.m) * (ci.m / cr.m); r.chainVol = r.chain * kvs / kvi; }
        r.best = isFinite(r.chainVol) && s < int ? r.chainVol : r.directVol;
        const rel = [M.rel, Mr && s !== ref ? Mr.rel : 0, isFinite(r.chainVol) && s < int ? (Mi.rel || 0) : 0].filter(x => isFinite(x));
        r.u = rel.length ? 100 * Math.sqrt(rel.reduce((t, x) => t + x * x, 0)) : NaN;
        if (isFinite(r.best)) { r.diff = 100 * (r.best / r.model - 1); if (s < ref && r.best > 1.15) out.warnings.push(nm + ': an output factor of ' + r.best.toFixed(3) + ' at ' + s + ' cm is above 1.15 for a field smaller than the reference field. Check the readings or the field values.'); }
        line.rows.push(r);
      }
      out.detectors.push(line);
    }
    out.ok = out.detectors.some(d => d.rows.some(r => isFinite(r.best)));
    if (!out.ok && !out.error) out.error = 'No output factor could be formed: each detector needs a reading at the reference field (' + ref + ' cm), or at the intermediate field (' + int + ' cm) together with a chamber that has both.';
    out.ref = ref; out.int = int; out.beam = b.id; out.chamber = chamber;
    return out;
  }
  function ownSample(beamId) {
    const b = beamOf(beamId), kern = KERN[b.spec], F = s => fieldOf(kern, s, 0.15, 40), rows = [], fields = [10, 6, 4, 3, 2, 1.5, 1, 0.8, 0.6];
    const dets = [['Scanning chamber 0.125 cm3', 'ic125', 1], ['Unshielded diode', 'diodeu', 1.3], ['Plastic scintillator', 'scint', 0.9]];
    dets.forEach((d, di) => fields.forEach((s, fi) => { const det = detOf(d[1]); for (let k = 0; k < 3; k++) rows.push([d[0], s, +(d[2] * 0.662 * reading(det, F(s)) / reading(det, F(10)) * (1 + 0.0012 * Math.sin(7 * di + 3 * fi + 5 * k + 1))).toFixed(4)]); }));
    return { kind: 'table', name: 'sample readings (synthetic)', columns: [{ name: 'detector', unit: '' }, { name: 'field', unit: 'cm' }, { name: 'reading', unit: 'nC' }], rows: rows };
  }
  const OWN_ROLES = [{ id: 'det', label: 'Detector name', match: /detector|name|chamber|diode/i, index: 0 }, { id: 'field', label: 'Field side', units: [['cm', 1], ['mm', 0.1]], match: /field|size|side/i, index: 1 }, { id: 'val', label: 'Reading', match: /reading|signal|charge|nc|value|m\b/i, index: 2 }];
  function ownIngest(res, keep) {
    const m = res.map; if (!m) return false;
    OWN.rows = res.rows.map((r, i) => [String(m.det.values[i]).trim(), m.field.values[i], m.val.values[i]]).filter(r => r[0] !== '' && typeof r[1] === 'number' && typeof r[2] === 'number');
    OWN.name = res.name; OWN.keep = !!keep || OWN.keep; OWN.classOf = {};
    const names = Array.from(new Set(OWN.rows.map(r => r[0])));
    for (const n of names) OWN.classOf[n] = guessDet(n);
    OWN.chamber = names.find(n => detOf(OWN.classOf[n]).group === 'chamber') || '';
    const fl = Array.from(new Set(OWN.rows.map(r => r[1]))).sort((a, b) => b - a);
    OWN.ref = fl.indexOf(10) >= 0 ? 10 : fl[0] || 10; OWN.int = fl.indexOf(4) >= 0 ? 4 : (fl.find(x => x < OWN.ref && x >= 3) || fl[Math.floor(fl.length / 2)] || 4);
    ownRemember();
    return OWN.rows.length > 0;
  }
  function ownRemember() { if (BL.importer && BL.importer.remember) BL.importer.remember('small-own', { kind: 'table', name: 'small-field readings', columns: [], rows: [], own: { rows: OWN.rows, classOf: OWN.classOf, chamber: OWN.chamber, int: OWN.int, ref: OWN.ref } }, OWN.keep); }
  function ownRecall() { const r = BL.importer && BL.importer.recall ? BL.importer.recall('small-own') : null; if (r && r.own && r.own.rows && r.own.rows.length) { Object.assign(OWN, r.own, { keep: true }); return true; } return false; }
  function ownClear() { OWN.rows = []; OWN.classOf = {}; OWN.chamber = ''; OWN.keep = false; if (BL.importer && BL.importer.forget) BL.importer.forget('small-own'); }

  // ---- 9 your own readings
  function tabOwn(box) {
    function draw() {
      dropCharts(); BL.clear(box); save();
      const b = beamOf(st.beam), names = Array.from(new Set(OWN.rows.map(r => r[0])));
      const fields = Array.from(new Set(OWN.rows.map(r => r[1]))).sort((a, c) => c - a);
      const load = BL.ui.button({ id: 'small-ownload', label: 'Load my readings', icon: 'table', kind: 'primary', onClick: () => BL.importer.open({ accept: ['table'], title: 'Your detector readings', columns: OWN_ROLES, sample: () => ownSample(st.beam),
        help: 'A table with one row per reading: the detector name, the side of the square field (cm) and the reading (any consistent unit; repeated readings are averaged). Include the reference field (10 × 10 cm) and the small fields for each detector, and the intermediate field (4 to 5 cm) if you want to daisy-chain.',
        onData: res => { if (ownIngest(res, res.keep)) draw(); else BL.toast('No usable rows were found.'); } }) });
      const clear = BL.ui.button({ id: 'small-ownclear', label: 'Clear my data', icon: 'close', kind: 'quiet', onClick: () => { ownClear(); BL.toast('Your data was cleared.'); draw(); } });
      const keep = BL.ui.toggle({ id: 'small-ownkeep', label: 'Keep my data on this device', value: OWN.keep, check: true, hint: 'Off: forgotten when you leave the page.', onChange: v => { OWN.keep = v; ownRemember(); if (!v && BL.importer && BL.importer.forget) BL.importer.forget('small-own'); } });
      box.appendChild(BL.ui.panel('Your readings', [h('p', { class: 'small muted', text: 'Compare your own measured output factors with the model: the plain ratio of readings, the ratio corrected for volume averaging (from the profile of the model beam and the typical size of the detector class you choose), and the daisy-chain through an intermediate field. Nothing leaves your browser.' }),
        h('div', { class: 'row' }, load, clear, keep), BL.importer && BL.importer.privacyNote ? BL.importer.privacyNote() : null], { id: 'small-own' }));
      if (!OWN.rows.length) { box.appendChild(BL.ui.callout('note', 'No readings loaded yet. “Load my readings” opens a window with a file box, a paste box and a sample you can use to try this out.', { id: 'small-ownempty' })); return; }
      const classItems = DETS.map(d => [d.id, d.name]);
      const sets = [];
      names.forEach((n, i) => sets.push(BL.ui.select({ id: 'small-own-class-' + i, label: 'Class of “' + n + '”', items: classItems, value: OWN.classOf[n] || guessDet(n), onChange: v => { OWN.classOf[n] = v; ownRemember(); draw(); } })));
      box.appendChild(BL.ui.panel('How the detectors and fields are used', [h('div', { class: 'grid tight' }, sets,
        BL.ui.select({ id: 'small-own-chamber', label: 'Reference chamber for the daisy-chain', items: [['', 'None']].concat(names.map(n => [n, n])), value: OWN.chamber, onChange: v => { OWN.chamber = v; ownRemember(); draw(); } }),
        BL.ui.select({ id: 'small-own-ref', label: 'Reference field', items: fields.map(f => [f, f + ' cm']), value: OWN.ref, numeric: true, onChange: v => { OWN.ref = v; ownRemember(); draw(); } }),
        BL.ui.select({ id: 'small-own-int', label: 'Intermediate field', items: fields.map(f => [f, f + ' cm']), value: OWN.int, numeric: true, onChange: v => { OWN.int = v; ownRemember(); draw(); } })),
        h('p', { class: 'ui-hint', text: 'Model beam: ' + b.name + ' (change it in the panel on the left). Source ' + fmt.fix(st.src * 10, 1) + ' mm FWHM, ' + st.scd + ' cm from the collimator to the plane.' })], { id: 'small-ownmap' }));
      const R = ownOutput({ rows: OWN.rows, classOf: OWN.classOf, chamber: OWN.chamber, int: OWN.int, ref: OWN.ref, beam: st.beam, src: st.src, scd: st.scd });
      st.ownR = R;
      if (R.warnings.length) box.appendChild(h('div', { class: 'stack', id: 'small-ownwarn' }, R.warnings.slice(0, 8).map(w => BL.ui.callout('warn', w))));
      if (!R.ok) { box.appendChild(BL.ui.callout('bad', R.error, { id: 'small-ownerr' })); return; }
      const f3 = x => (isFinite(x) ? fmt.fix(x, 3) : '–'), sg = x => (isFinite(x) ? (x >= 0 ? '+' : '−') + fmt.fix(Math.abs(x), 1) : '–');
      const trows = []; for (const d of R.detectors) for (const r of d.rows) trows.push([d.name, String(r.s), String(r.n), fmt.sig(r.mean, 4), f3(r.direct), f3(r.directVol), f3(r.chain), f3(r.chainVol), f3(r.model), sg(r.diff), isFinite(r.u) ? fmt.fix(r.u, 2) : '–']);
      box.appendChild(BL.ui.panel('Field output factors from your readings', [BL.ui.table({ id: 'small-owntable', dense: true, columns: [{ key: 'a', label: 'Detector' }, { key: 'b', label: 'Field (cm)', num: true }, { key: 'c', label: 'n', num: true }, { key: 'd', label: 'Mean reading', num: true }, { key: 'e', label: 'M(s) ÷ M(ref)', num: true }, { key: 'f', label: '× k_vol', num: true }, { key: 'g', label: 'Daisy-chain', num: true }, { key: 'h', label: '× k_vol', num: true }, { key: 'i', label: 'Model', num: true }, { key: 'j', label: 'Best vs model (%)', num: true }, { key: 'k', label: 'u (%)', num: true }], rows: trows }),
        h('p', { class: 'small dim', text: 'Direct: the plain ratio of readings, then corrected for volume averaging, k_vol = (dose on the axis ÷ mean dose over the detector) for the field relative to the reference field. Daisy-chain: [M(s) ÷ M(intermediate)] of the detector × [M(intermediate) ÷ M(reference)] of the chamber, corrected for volume averaging relative to the intermediate field. “Best” uses the daisy-chain for fields smaller than the intermediate field when it is available, otherwise the direct ratio. u is the type A uncertainty (one standard deviation of the mean, k = 1) from your repeated readings; it is blank when each reading was taken once. Assumes the readings are linear in dose, corrected for temperature, pressure, polarity and recombination, and that the detector sat on the beam axis. The density and energy correction of a real detector is not applied: a real correction factor comes from TRS-483 or from your own Monte Carlo or film measurements.' })], { id: 'small-ownresult', span: 'all' }));
      const cbox = h('div'); box.appendChild(BL.ui.panel('Output factor against field size', [cbox], { id: 'small-ownchart' }));
      const colours = ['--s2', '--s3', '--s4'], series = [{ name: b.name + ' (model)', color: '--s1', pts: R.detectors.length ? R.detectors[0].rows.map(r => [r.s, r.model]).sort((p, q) => p[0] - q[0]) : [] }];
      R.detectors.slice(0, 3).forEach((d, i) => series.push({ name: d.name, color: colours[i], dash: [5, 4], markers: 'circle', pts: d.rows.filter(r => isFinite(r.best)).map(r => [r.s, r.best]).sort((p, q) => p[0] - q[0]) }));
      const ch = new BL.Chart(cbox, { aspect: 0.5, maxH: 320, minH: 200 }); charts.push(ch);
      ch.set({ x: { label: 'Field side (cm)', unit: 'cm', min: 0 }, y: { label: 'Field output factor, relative to ' + R.ref + ' cm', min: 0 }, series: series, legendAlways: true, label: 'Output factors from your readings against the model' });
    }
    draw();
    return () => {};
  }

  const BUILD = { own: tabOwn, lcpe: tabLcpe, occlusion: tabOcclusion, averaging: tabAveraging, fwhm: tabFwhm, detectors: tabDetectors, output: tabOutput, centring: tabCentring, msr: tabMsr };
  BL.addStyle('small', '.small-eq { font-family: var(--font-m); font-size: var(--t-s); background: var(--well); border-radius: var(--r-s); padding: 8px 12px; overflow-x: auto; white-space: nowrap; max-width: 100%; }');
  // the profile of the field on the stage, with the detector drawn at its true width
  const stageWidth = () => st.tab === 'lcpe' ? st.w : st.field;
  const stageModel = b => st.tab === 'lcpe' ? { kern: KERN[b.spec], w: st.w, wy: Infinity, sp: 0 } : fieldOf(KERN[b.spec], st.field, st.src, st.scd);
  // Coordinates stay in the field frame: x is crossline, y inline. Changing scan
  // plane changes the traversed coordinate, not the detector's physical orientation.
  const scanPoint = (plane, along, across) => plane === 'inline' ? [across, along] : [along, across];
  function probeSample(F, det, plane, along, across) {
    const [x, y] = scanPoint(plane, along, across);
    return { x, y, along, across, width: det.face === 'rect' ? (plane === 'inline' ? det.ly : det.lx) : det.d,
      point: dose(F, x, y) / dose(F, 0, 0), detector: detMean(det, F, x, y) / detMean(det, F, 0, 0) };
  }
  function stageSnapshot() {
    const b = beamOf(st.beam), F = stageModel(b), det = detOf(st.det), plane = st.plane || 'cross', cen = st.tab === 'centring' && st.cen;
    const along = cen ? (plane === 'inline' ? cen.oy : cen.ox) : (st.probe || 0), across = cen ? (plane === 'inline' ? cen.ox : cen.oy) : 0;
    const half = stageWidth() / 2 + 1.2, sample = probeSample(F, det, plane, along, across), pts = [];
    for (let i = 0; i <= 240; i++) { const at = -half + 2 * half * i / 240, [x, y] = scanPoint(plane, at, across); pts.push([at, dose(F, x, y) / dose(F, 0, 0)]); }
    return { b, F, det, plane, half, sample, pts };
  }
  function drawProfile(c, s) {
    const { b, F, det, plane, half, sample, pts } = stageSnapshot(), W = s.w, H = s.h;
    const x0 = 44, x1 = W - 18, y0 = H - 38, y1 = 26, X = x => x0 + (x + half) / (2 * half) * (x1 - x0), Y = v => y0 - v * (y0 - y1) / 1.08, norm = dose(F, 0, 0);
    const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), lamp = BL.css('--lamp'), line = BL.css('--screen-line');
    c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); for (const v of [0.2, 0.5, 0.8, 1]) { c.moveTo(x0, Math.round(Y(v)) + 0.5); c.lineTo(x1, Math.round(Y(v)) + 0.5); } c.stroke();
    const dw = sample.width, at = sample.along;
    c.save(); c.fillStyle = lamp; c.globalAlpha = 0.16; c.beginPath(); c.moveTo(X(-half), y0); pts.forEach(p => c.lineTo(X(p[0]), Y(p[1]))); c.lineTo(X(half), y0); c.closePath(); c.fill(); c.restore();
    c.strokeStyle = lamp; c.lineWidth = 2; c.beginPath(); pts.forEach((p, i) => { if (i) c.lineTo(X(p[0]), Y(p[1])); else c.moveTo(X(p[0]), Y(p[1])); }); c.stroke();
    let l = NaN, r = NaN; for (let i = 1; i < pts.length; i++) { if (pts[i - 1][1] < 0.5 && pts[i][1] >= 0.5) l = pts[i][0]; if (pts[i - 1][1] >= 0.5 && pts[i][1] < 0.5) r = pts[i][0]; }
    c.save(); c.fillStyle = ink; c.globalAlpha = 0.28; c.fillRect(X(at - dw / 2), y1, X(at + dw / 2) - X(at - dw / 2), y0 - y1); c.restore(); c.strokeStyle = ink; c.lineWidth = 1; c.strokeRect(X(at - dw / 2) + 0.5, y1 + 0.5, X(at + dw / 2) - X(at - dw / 2), y0 - y1);
    s.text(det.short + ', ' + fmt.fix(dw * 10, 1) + ' mm wide', X(at), y1 - 8, { size: 12, color: ink, align: 'center' });
    if (isFinite(l) && isFinite(r)) s.dim(X(l), Y(0.5), X(r), Y(0.5), 'FWHM ' + fmt.fix((r - l) * 10, 1) + ' mm', { labelGap: -10 });
    s.axis({ edge: 'bottom', from: Math.ceil(-half), to: Math.floor(half), at: -half, label: 'Position', unit: 'cm' });
    const val = sample.point; c.fillStyle = ink; c.beginPath(); c.arc(X(at), Y(val), 4, 0, 2 * Math.PI); c.fill();
    s.text((plane === 'cross' ? 'Crossline' : 'Inline') + ' at 10 cm depth; analytic fit', 8, 16, { size: 12, color: dim, halo: false });
  }
  BL.views.small = {
    enter(root, arg) {
      Object.assign(st, DEF, BL.store.get('small', {}));
      if (!Array.isArray(st.points)) st.points = [];
      if (!Array.isArray(st.cavs)) st.cavs = [];
      if (PRESET[arg]) Object.assign(st, PRESET[arg]);
      if (!BUILD[st.tab]) st.tab = 'lcpe';
      if (!OWN.rows.length) ownRecall();
      const wb = BL.ui.workbench({ id: 'small', eyebrow: 'Beam lab', title: 'Small photon fields', stageTitle: 'Field profile and detector', railTitle: 'Machine and beam',
        purpose: 'What makes a field small, what that does to detectors, and how output factors and reference dose are measured for stereotactic fields, following IAEA TRS-483. Bring your own readings to compute output factors with volume-averaging correction and daisy-chaining.',
        presets: { view: 'small', current: arg },
        limits: 'The profiles and output factors come from dose-spread functions fitted to this program’s own Monte Carlo engine (a two-dimensional slice, no Rayleigh scattering or fluorescence) and a Gaussian source behind an ideal collimator: no head scatter, no leakage, no leaf-end shape. Detector sizes are typical of each class; the density and energy terms are illustrative trends. Not for clinical use.',
        aboutMore: 'Where the numbers come from', about: [h('p', { text: 'Dose and collision-kerma spread functions fitted to this program’s own Monte Carlo runs (800 000 histories per spectrum) give the profile of every field; source occlusion is plain geometry. Equations from IAEA TRS-483 were checked against two lecture decks that reproduce them; the report itself could not be opened from the build machine.' }), BL.ui.notice({ id: 'small-machnote' })] });
      root.appendChild(wb.root);
      W3.hint(wb, 'small-try', 'make the field 1 cm and watch what a detector as wide as the field does to the profile.');
      const canvas = h('canvas', { id: 'small-canvas', role: 'img', 'aria-label': 'Field profile with the detector' });
      wb.stage.appendChild(canvas);
      const stg = BL.ui.stage(canvas, { aspect: 0.36, minH: 200, maxH: 300, zoom: false, draw: drawProfile });
      STG = stg;
      const tl = {
        eq: BL.ui.tile({ id: 'small-tile-eq', label: 'Dose to collision kerma on the axis', unit: '%', format: x => fmt.fix(x, 1) }),
        fwhm: BL.ui.tile({ id: 'small-tile-fwhm', label: 'Field size, FWHM', unit: 'mm', format: x => fmt.fix(x, 1) }),
        point: BL.ui.tile({ id: 'small-tile-point', label: 'Point on plotted dose profile', unit: '% of central dose' }),
        reading: BL.ui.tile({ id: 'small-tile-reading', label: 'Detector at selected position', unit: '% of centred reading' }),
        kv: BL.ui.tile({ id: 'small-tile-kvol', label: 'Volume averaging, this detector', unit: '', format: x => fmt.fix(x, 3) }),
        lcpe: BL.ui.tile({ id: 'small-tile-lcpe', label: 'Lateral equilibrium range of this beam', unit: 'cm', format: x => fmt.fix(x, 2) }) };
      for (const k of Object.keys(tl)) wb.tiles.appendChild(tl[k]);
      let said0 = false;
      REFRESH = () => {
        const { b, F, det, plane, sample } = stageSnapshot();
        const centred = at => { const [x, y] = scanPoint(plane, at, 0); return dose(F, x, y); };
        const unlimited = !isFinite(plane === 'inline' ? wyOf(F) : F.w), width = unlimited ? Infinity : fwhmOf(centred);
        const position = 'Position ' + fmt.fix(sample.along, 3) + ' cm; x ' + fmt.fix(sample.x, 3) + ', y ' + fmt.fix(sample.y, 3) + ' cm';
        tl.point.update({ value: fmt.fix(100 * sample.point, 2), sub: position + '; fitted model, no sampling uncertainty' });
        tl.reading.update({ value: fmt.fix(100 * sample.detector, 2), sub: position + '; volume mean, no sampling uncertainty' });
        tl.eq.update({ value: 100 * equilibrium(F), sub: 'field ' + fmt.sig(stageWidth(), 3) + ' cm, ' + b.name });
        tl.fwhm.update({ value: unlimited ? 'unbounded' : 10 * width, unit: unlimited ? '' : 'mm', sub: plane + ' through the field centre' });
        tl.kv.update({ value: kvol(det, F), sub: det.short + ': above 1 reads low' });
        tl.lcpe.update({ value: lcpeRange(b.tpr), sub: 'TPR20,10 ' + (isFinite(b.tpr) ? fmt.fix(b.tpr, 3) : 'not given') });
        canvas.setAttribute('aria-label', 'Profile of a ' + fmt.sig(stageWidth(), 3) + (st.tab === 'lcpe' ? ' cm strip field of ' : ' cm square field of ') + b.name + ' with a ' + det.short + ' drawn at its true width, ' + st.plane + ' plane at 10 cm depth, position ' + fmt.fix(sample.along, 3) + ' cm, x ' + fmt.fix(sample.x, 3) + ', y ' + fmt.fix(sample.y, 3) + ' cm; detector width along scan ' + fmt.fix(10 * sample.width, 2) + ' mm. Point marker is dose at the detector centre; detector tile is its volume mean. Analytic fit; sampling uncertainty is not estimated.');
        stg.redraw();
        if (said0) heard('Profile updated: ' + fmt.sig(stageWidth(), 3) + ' cm field of ' + b.name + ', ' + (unlimited ? 'width unbounded' : 'FWHM ' + fmt.fix(10 * width, 1) + ' mm') + ', volume averaging ' + fmt.fix(kvol(det, F), 3) + ' for ' + det.short); said0 = true;
      };
      const tabs = BL.ui.tabs({ id: 'small-tab', items: TABS, value: st.tab, label: 'Small-field pages', onChange: t => show(t) });
      // regions are split by a hairline, not boxed (calm layout)
      BL.addStyle('small-calm', '#small-body .card,#small-body .panel{background:transparent;border-width:1px 0 0;border-radius:0;box-shadow:none}#small-body .card.pad{padding-left:0;padding-right:0}#small-body .panel>header,#small-body .panel>.body{padding-left:0;padding-right:0}');
      const body = h('div', { class: 'stack', id: 'small-body' });
      wb.panels.appendChild(h('div', { class: 'span-all stack' }, tabs, body));
      function railBeam() {
        BL.clear(wb.rail);
        const list = beamList(), b = beamOf(st.beam), mc = b.model && BL.machines && BL.machines.forBeam ? BL.machines.forBeam(b.id) : null;
        wb.rail.appendChild(BL.ui.group('Machine and beam', [BL.ui.select({ id: 'small-mbeam', label: 'Photon beam', items: machGroups(list), value: b.id, onChange: v => { st.beam = v; save(); show(st.tab); } }),
          h('p', { class: 'ui-hint', id: 'small-beaminfo', text: (mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) + '. ' : '') + (isFinite(b.tpr) ? 'TPR20,10 ' + fmt.fix(b.tpr, 3) + '. ' : '') + (b.model && b.model.matched ? b.model.matched : '') }),
          BL.machines && BL.machines.notice ? BL.ui.notice({ id: 'small-mach' }) : null], { id: 'small-g-beam' }));
        wb.rail.appendChild(BL.ui.group('Profile probe', [BL.ui.seg({ id: 'small-plane', label: 'Scan plane at 10 cm depth', items: [['cross', 'Crossline'], ['inline', 'Inline']], value: st.plane, onChange: v => { st.plane = v; save(); } }), BL.ui.slider({ id: 'small-probe', label: 'Detector position (centring page uses its scan position)', unit: 'cm', min: -2, max: 2, step: 0.01, value: st.probe, onChange: v => { st.probe = v; save(); } })]));
        wb.rail.appendChild(BL.ui.group('Your own readings', [h('p', { class: 'ui-hint', text: 'Output factors from your own detector readings, with volume-averaging correction and daisy-chaining, are on the “Your readings” page.' }), BL.ui.button({ id: 'small-goown', label: 'Open the page', icon: 'arrow-right', size: 'small', onClick: () => show('own') })], { id: 'small-g-own' }));
      }
      function show(t) {
        if (cleanup) { cleanup(); cleanup = null; }
        dropCharts();
        st.tab = t; save();
        tabs.set ? tabs.set(t) : null;
        BL.clear(body);
        railBeam();
        cleanup = BUILD[t](body); foldNotes(body);
      }
      railBeam();
      cleanup = BUILD[st.tab](body); foldNotes(body);
      REFRESH();
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } dropCharts(); REFRESH = null; if (STG) { STG.destroy(); STG = null; } },
  };
  BL.addSection('beamlab', 'small', 'Small fields', 40, ['romp']);
  BL.addPresets('small', [{ id: 'own', title: 'Your own readings: output factors with volume averaging and daisy-chaining' }, { id: 'lcpe', title: 'Loss of lateral equilibrium: strip fields in water' }, { id: 'occlusion', title: 'Source occlusion: 2 mm source, 0.5 cm field' }, { id: 'averaging', title: 'Volume averaging: 0.125 cm³ chamber in a 1 cm field' },
    { id: 'fwhm', title: 'Field size: FWHM against the collimator setting' }, { id: 'detectors', title: 'Detectors in a 1 cm field, and a dense cavity on the bench' }, { id: 'output', title: 'Exercise: output factor of a 1 cm field' },
    { id: 'centring', title: 'Centring a diode in a 0.5 cm field' }, { id: 'msr', title: 'Machine-specific reference field and beam quality' }]);

  // Starting a mission puts the page back to its own set-up: every saved setting returns to its default (the preset is applied when the page is
  // entered again). The records the trainee made (points, cavity runs, the output exercise) are kept, except the one the mission itself judges:
  // the recorded strips for small-lcpe and the output exercise (readings, answer, check) for small-output, so that readings taken before
  // Start are not credited. The centring offsets are never saved: they start again each time the page is entered.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'small') return;
    const old = BL.store.get('small', {}) || {}, fresh = JSON.parse(JSON.stringify(DEF));
    fresh.points = Array.isArray(old.points) && ev.id !== 'small-lcpe' ? old.points : [];
    fresh.cavs = Array.isArray(old.cavs) ? old.cavs : [];
    fresh.ex = old.ex && ev.id !== 'small-output' ? old.ex : null;
    try { BL.store.set('small', fresh); } catch (e) { /* storage may be unavailable */ }
  });
  BL.small = { scanPoint: scanPoint, probeSample: probeSample, stageSnapshot: stageSnapshot, missions: MISSIONS, ownOutput: ownOutput, ownSample: ownSample, guessDet: guessDet, own: OWN, ownIngest: ownIngest, ownClear: ownClear, machGroups: machGroups, occlusion: occlusion, volumeAverage: volumeAverage, eqSquare: eqSquare, lcpeRange: lcpeRange, smallLimit: smallLimit, tpr10: tpr10, lcpeEngine: lcpeEngine,
    edge: edge, avgEdge: avgEdge, fwhmOf: fwhmOf, penOf: penOf, dose: dose, kerma: kerma, equilibrium: equilibrium, scatterShare: scatterShare, fieldOf: fieldOf, profileFn: profileFn,
    detMean: detMean, kvol: kvol, reading: reading, kModel: kModel, detectors: DETS, KERNELS: KERN, SD: SD, SK: SK, WIDTHS: WIDTHS,
    makeSweep: makeSweep, sweep: sweep, stripScene: stripScene, cavityScene: cavityScene, exWork: exWork, exTruth: exTruth, newEx: newEx, state: st };
})();
