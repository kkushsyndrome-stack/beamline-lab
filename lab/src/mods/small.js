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
    hint(wb, id, text) { try { if (wb && typeof wb.hint === 'function') { const q = wb.hint(text ? 'Try this: ' + text : null); if (q) { if (id) q.id = id; return q; } } } catch (e) { /* fall back to the plain line */ } return text ? W3.hintLine(wb, id, text) : null; },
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
      ops: [['reg', 1].concat(STRIP.reg)], regions: [{ id: 1, name: 'axis, 10 cm' }],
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
  // what to try first, by topic; a topic without a line of its own shows none
  const TRY = { lcpe: 'set the strip width to 0.4 cm, then to 4 cm, and watch the dose to collision kerma on the axis.', averaging: 'set the field to 0.6 cm and watch the volume averaging of this detector grow.',
    own: 'press Load my readings, then Load a sample, and compare the output factors with the model.' };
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
      steps: ['Back to the lasers', 'Scan x and centre', 'Scan y and centre'], hint: 'Take the midpoint of the two half-height points.',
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
  let REFRESH = null, STG = null;
  // one plain sentence for the status region when a calculation finishes (guarded; it waits 500 ms, so a burst is said once)
  const heard = t => { try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(t); } catch (e) { /* ignore */ } };
  const eq = html => h('p', { class: 'small-eq', html: html });
  const para = (text, cls) => h('p', { class: 'prose' + (cls ? ' ' + cls : ''), html: text });
  const pm = (v, e, d) => fmt.fix(v, d) + (isFinite(e) ? ' ± ' + fmt.fix(e, d) : '');
  const cm = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 2 : d) : '–');
  const mm = (v, d) => (isFinite(v) ? fmt.fix(10 * v, d === undefined ? 1 : d) : '–');
  const signed = (v, d) => (v >= 0 ? '+' : '−') + fmt.fix(Math.abs(v), d);
  // Monte Carlo points drawn as small crosses whose height is two standard errors each way
  const crosses = (pts, dx) => { const out = []; for (const p of pts) { if (!isFinite(p[1])) continue; const e = isFinite(p[2]) ? 2 * p[2] : 0; out.push([p[0] - dx, p[1]], [p[0] + dx, p[1]], [p[0], NaN], [p[0], p[1] - e], [p[0], p[1] + e], [p[0], NaN]); } return out; };
  const curMF = () => fieldOf(KERN[beamOf(st.beam).spec], st.field, st.src, st.scd);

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
  // a copy that is only in memory comes back too: the tick is set only for one that is stored on the device
  function ownRecall() { const r = BL.importer && BL.importer.recall ? BL.importer.recall('small-own') : null; if (r && r.own && r.own.rows && r.own.rows.length) { Object.assign(OWN, r.own, { keep: OWN.keep || (BL.importer.kept ? BL.importer.kept().some(x => x.key === 'small-own') : false) }); return true; } return false; }
  function ownClear() { OWN.rows = []; OWN.classOf = {}; OWN.chamber = ''; OWN.keep = false; if (BL.importer && BL.importer.forget) BL.importer.forget('small-own'); }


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
  // The profile on the stage: axes with their numbers, the curve, the detector at its true width, the width at half maximum. The scan plane
  // and the depth are in the pane's title, so nothing is written over the plot.
  function drawProfile(c, s) {
    const { det, half, sample, pts } = stageSnapshot(), W = s.w, H = s.h, px = BL.ui.px, css = BL.css;
    const x0 = 14 + px(26), x1 = W - 16, y0 = H - (24 + 2 * px(12)), y1 = 16 + 2 * px(14), X = x => x0 + (x + half) / (2 * half) * (x1 - x0), Y = v => y0 - v * (y0 - y1) / 1.08;
    const ink = css('--screen-ink'), dim = css('--screen-dim'), curve = css('--ss1'), line = css('--screen-line');
    c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); for (const v of [0.2, 0.4, 0.6, 0.8, 1]) { c.moveTo(x0, Math.round(Y(v)) + 0.5); c.lineTo(x1, Math.round(Y(v)) + 0.5); } c.stroke();
    const dw = sample.width, at = sample.along, dl = X(at - dw / 2), dr = X(at + dw / 2);
    c.save(); c.fillStyle = curve; c.globalAlpha = 0.16; c.beginPath(); c.moveTo(X(-half), y0); pts.forEach(p => c.lineTo(X(p[0]), Y(p[1]))); c.lineTo(X(half), y0); c.closePath(); c.fill(); c.restore();
    c.save(); c.fillStyle = ink; c.globalAlpha = 0.2; c.fillRect(dl, y1, dr - dl, y0 - y1); c.restore(); c.strokeStyle = ink; c.lineWidth = 1; c.strokeRect(dl + 0.5, y1 + 0.5, dr - dl, y0 - y1);
    c.strokeStyle = curve; c.lineWidth = 2; c.beginPath(); pts.forEach((p, i) => { if (i) c.lineTo(X(p[0]), Y(p[1])); else c.moveTo(X(p[0]), Y(p[1])); }); c.stroke();
    s.axis({ edge: 'left', from: 0, to: 100, step: 20, box: { x: x0, y: Y(1), w: x1 - x0, h: y0 - Y(1) } });
    s.axis({ edge: 'bottom', from: -half, to: half, box: { x: x0, y: y1, w: x1 - x0, h: y0 - y1 }, label: 'Position', unit: 'cm' });
    s.text('Dose, % of the central dose', 10, 8 + px(12), { size: 12, color: dim, halo: false });
    const name = det.short + ', ' + fmt.fix(dw * 10, 1) + ' mm wide', halfText = s.textWidth(name, { size: 12 }) / 2 + 4;
    s.text(name, Math.max(halfText, Math.min(W - halfText, X(at))), y1 - 6, { size: 12, color: ink, align: 'center' });
    // the points at half of this scan's own maximum, found between the plotted points so the number is the one in the strip
    const mid = Math.max.apply(null, pts.map(p => p[1])) / 2, cross = i => pts[i - 1][0] + (mid - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1]) * (pts[i][0] - pts[i - 1][0]);
    let l = NaN, r = NaN; for (let i = 1; i < pts.length; i++) { if (pts[i - 1][1] < mid && pts[i][1] >= mid) l = cross(i); if (pts[i - 1][1] >= mid && pts[i][1] < mid) r = cross(i); }
    if (isFinite(l) && isFinite(r)) {
      // its label: inside the detector where the detector is wide enough, else beside the profile, else between the two; on two lines where one is too long
      const mm = fmt.fix((r - l) * 10, 1) + ' mm', wOf = t => s.textWidth(t, { size: 12, mono: true }), one = 'FWHM ' + mm, w1 = wOf(one), w2 = Math.max(wOf('FWHM'), wOf(mm)), y = Y(mid);
      const put = (rows, x, align, yy) => rows.forEach((t, i) => s.text(t, x, yy + i * (px(12) + 3), { size: 12, color: ink, align: align, baseline: 'middle', mono: true }));
      s.dim(X(l), y, X(r), y, '', {});
      const beside = X(r) + 8, room = x1 - beside, over = y - (4 + px(8));
      if (dr - dl >= w1 + 8 && dl >= X(l) && dr <= X(r)) put([one], (dl + dr) / 2, 'center', over);
      else if (room >= w1) put([one], beside, 'left', y);
      else if (room >= w2) put(['FWHM', mm], beside, 'left', y - (px(12) + 3) / 2);
      else if (dl > X(l) && X(r) - dr >= w1 + 16) put([one], (dr + X(r)) / 2, 'center', over);
      else put([one], (X(l) + X(r)) / 2, 'center', over);
    }
    c.fillStyle = ink; c.beginPath(); c.arc(X(at), Y(sample.point), 4, 0, 2 * Math.PI); c.fill();
  }

  // number rows (label left, box right) and a three-column choice in the dock; an equation wraps rather than scrolls
  BL.addStyle('num-rows', '.num-rows{display:grid;gap:var(--sp-2)}.num-rows .ui-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:var(--sp-2);row-gap:var(--sp-1)}.num-rows .ui-numbox.wide{width:calc(112px * var(--ts))}.num-rows .ui-numbox.wide .ui-num{width:4ch}.num-rows .ui-field>.ui-num{width:calc(112px * var(--ts));text-align:right}.num-rows :is(.ui-hint,.ui-range-msg){grid-column:1/-1}'
    + '.seg-thirds .seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.seg-thirds .seg button{padding-inline:var(--sp-1)}');
  // a head with a row of topics is 53 px taller than the budget of the stage counts on: the gap under the strip goes to the picture, and on a
  // phone the picture keeps its 240 px under whatever stands over it in its pane (--pane-top, measured by the page: headWatch)
  BL.addStyle('topic-lab', '.wb.topic-lab{--wb-chrome:192px}#view[data-tier="compact"] .wb.topic-lab .wb-stage-body.has-panes{height:max(var(--stage-h),calc(240px + var(--pane-top,calc(40px*var(--ts)))))}'
    // a chart measures its room from the top of the pane, title included, though its budget is the box under the title: its element starts
    // above the box (cut off there, and empty), so the plot reaches the foot of the pane
    + '.topic-lab .wb-pane-box>.chart{margin-top:calc(-72px*var(--ts));padding-top:calc(72px*var(--ts))}'
    // the arrows of a topic row that scrolls stand beside the topics, not over them
    + '.topic-lab .wb-topics:is(.is-cut,.is-cut-start) .tabs{margin-right:calc(2*var(--hit));-webkit-mask-image:none;mask-image:none}.topic-lab .wb-topics .tabs-back{left:auto;right:var(--hit)}.topic-lab .wb-topics:is(.is-cut,.is-cut-start) :is(.tabs-more,.tabs-back){display:inline-flex}.topic-lab .wb-topics.is-cut:not(.is-cut-start) .tabs-back,.topic-lab .wb-topics.is-cut-start:not(.is-cut) .tabs-more{opacity:.45}'
    // the prediction in the strip's place is as low as the strip: its answer stands beside the question
    + '#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot .ui-predict{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,320px);column-gap:var(--sp-6)}#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot :is(.ui-predict-head,.ui-predict-q){grid-column:1}#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot .ui-predict-row{grid-area:1/2/3/3}#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot .ui-predict-out{grid-column:1/-1}');
  BL.addStyle('small', '.small-eq{font-family:var(--font-m);font-size:var(--t-s);line-height:var(--lh);background:var(--well);border-radius:var(--r-s);padding:var(--sp-2) var(--sp-3);overflow-wrap:anywhere}'
    + '.seg-fours .seg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.small-fire{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--sp-1)}'
    + '#view[data-tier="compact"] #small-pane-switch button{padding-inline:var(--sp-1)}'
    // the bench is a wide picture and the profile is not: beside each other the bench has the larger share
    + '.wb-stage-body[data-layout="two"]:has(>#small-pane-bench){grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}'
    // the page's one filled button is the one that takes the readings: the answer to the prediction is a plain one beside it
    + '#small-predict-slot .btn.primary{background:var(--surface);border-color:var(--line-ctl);color:var(--ink);box-shadow:none}#small-predict-slot .btn.primary:hover:not(:disabled){background:var(--surface-2);border-color:var(--ink-3);color:var(--ink)}');

  BL.views.small = {
    enter(root, arg) {
      const U = BL.ui, bench = BL.bench;
      Object.assign(st, DEF, BL.store.get('small', {}));
      if (!Array.isArray(st.points)) st.points = [];
      if (!Array.isArray(st.cavs)) st.cavs = [];
      if (!OWN.rows.length) ownRecall();
      const known = !!PRESET[arg];
      const wb = U.workbench({ id: 'small', eyebrow: 'Beam lab', title: 'Small fields', stageTitle: 'Field', railTitle: 'Set up',
        purpose: 'What makes a field small, what that does to detectors, and how output factors and reference dose are measured for stereotactic fields, following IAEA TRS-483. Bring your own readings to compute output factors with volume-averaging correction and daisy-chaining.',
        presets: { view: 'small', current: arg },
        limits: 'The profiles and output factors come from dose-spread functions fitted to this program’s own Monte Carlo engine (a two-dimensional slice, no Rayleigh scattering or fluorescence) and a Gaussian source behind an ideal collimator: no head scatter, no leakage, no leaf-end shape. Detector sizes are typical of each class; the density and energy terms are illustrative trends. Not for clinical use.',
        aboutMore: 'Where the numbers come from', about: [h('p', { text: 'Dose and collision-kerma spread functions fitted to this program’s own Monte Carlo runs (800 000 histories per spectrum) give the profile of every field; source occlusion is plain geometry. Equations from IAEA TRS-483 were checked against two lecture decks that reproduce them; the report itself could not be opened from the build machine.' }), U.notice({ id: 'small-machnote' })] });
      wb.root.classList.add('topic-lab'); root.appendChild(wb.root);
      if (arg && !known && BL.unknownArg) BL.unknownArg('small', arg);
      wb.notice(U.notice({ id: 'small-mach' }));

      const body = wb.panels, charts = [], dockSync = [];
      let alive = true, built = '', off = null, live = null, pic = null, sceneKey = '';
      const save = () => { try { BL.store.set('small', { tab: st.tab, plane: st.plane, probe: st.probe, beam: st.beam, w: st.w, src: st.src, scd: st.scd, field: st.field, shape: st.shape, det: st.det, group: st.group, cav: st.cav, cavw: st.cavw, dsize: st.dsize, a: st.a, b: st.b, circ: st.circ, tprs: st.tprs, S: st.S, points: st.points.slice(-40), cavs: st.cavs.slice(-40), ex: st.ex }); } catch (e) { /* storage may be unavailable */ } };

      // ----- small pieces
      const note = (text, id) => h('p', { class: 'small muted', id: id || null, text: text });
      const T = (id, label, unit, value, sub, format) => U.tile({ id: id, label: label, unit: unit, value: value, sub: sub, format: format });
      const f = d => x => fmt.fix(x, d);
      const grid = list => U.tiles(list, { dense: true });
      const table = (id, caption, cols, rows, o) => U.table(Object.assign({ id: id, caption: caption, dense: true, columns: cols.map((c, i) => ({ label: c[0], num: !!c[1], rowHeader: i === 0 })), rows: rows }, o));
      const panel = (id, title, kids, wide) => body.appendChild(U.panel(title, kids, { id: 'small-p-' + id, span: wide ? 'all' : null }));
      // the long explanation of a page folds away, so the page is the picture, the controls and the numbers
      const story = (title, kids) => body.appendChild(U.disclosure(title, kids, { id: 'small-fold-' + st.tab, class: 'span-all' }));
      const chart = (box, spec, o) => { const c = new BL.Chart(box, o || { aspect: 0.5, maxH: 290 }); c.set(spec); charts.push(c); return c; };
      const dropCharts = () => { while (charts.length) charts.pop().destroy(); };
      const changed = () => { save(); update(); };
      const rows = kids => h('div', { class: 'num-rows' }, kids);
      const synced = (el, get) => { dockSync.push(() => el.set(get())); return el; };
      // a number of the state; k: how many of the shown unit make one of the stored (10: mm shown, cm stored)
      const num = (id, label, unit, key, lo, hi, step, k) => { const q = k || 1, get = () => +(st[key] * q).toFixed(4); return synced(U.number({ id: 'small-' + id, label: label, unit: unit, value: get(), min: lo, max: hi, step: step, onChange: v => { st[key] = v / q; changed(); } }), get); };
      const seg = (id, label, items, key) => synced(U.seg({ id: 'small-' + id, label: label, items: items, value: st[key], block: true, onChange: v => { st[key] = v; changed(); } }), () => st[key]);
      const nField = label => num('field', label, 'cm', 'field', 0.1, 10, 0.1), nSrc = () => num('src', 'Source size (FWHM)', 'mm', 'src', 0, 6, 0.1, 10), nScd = () => num('scd', 'Source to collimator', 'cm', 'scd', 15, 85, 1);
      const detPick = () => synced(U.select({ id: 'small-det', label: 'Detector', items: DETS.map(d => [d.id, d.name]), value: detOf(st.det).id, onChange: v => { st.det = v; changed(); } }), () => detOf(st.det).id);
      // the focus stays on the control that was used when the panels are built again
      function keepFocus(fn) {
        const a = document.activeElement, id = a && a.id; fn();
        if (id && document.activeElement !== a) { const b = BL.$(id); if (b && b.focus) { try { b.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } }
      }

      // ----- the pictures: the profile of the field with the detector in it, and beside it the picture of the topic
      const canvas = h('canvas', { id: 'small-canvas', role: 'img', 'aria-label': 'Field profile with the detector' });
      let stg = null;
      const planeName = () => (st.plane === 'inline' ? 'inline' : 'crossline');
      const profTitle = () => (st.plane === 'inline' ? 'Inline' : 'Crossline') + ' profile at 10 cm';
      // what stands over a picture in its pane (the title, a chart's own head), measured, so a phone can add it to the 240 px of the picture
      const headRO = window.ResizeObserver ? new ResizeObserver(() => {
        const p = wb.stage.querySelector('.wb-pane:not([hidden])'); if (!p) return;
        let n = 10; for (const e of p.querySelectorAll('.wb-pane-title,.chart-top')) n += e.offsetHeight || 0;
        if (wb.stage.style.getPropertyValue('--pane-top') !== n + 'px') { wb.stage.style.setProperty('--pane-top', n + 'px'); if (U.stageBudget) U.stageBudget(); }
      }) : null;
      const headWatch = () => { if (!headRO) return; headRO.disconnect(); for (const e of wb.stage.querySelectorAll('.wb-pane-title,.chart-top')) headRO.observe(e); };
      function dropStage() { if (stg) { stg.destroy(); stg = null; STG = null; } if (pic) { pic.destroy(); pic = null; } wb.trace(null); wb.panes(null); }
      function stagePanes(own) {
        dropStage();
        const prof = { id: 'profile', title: profTitle(), el: h('div', null, canvas) };
        wb.panes(own ? [own, prof] : [prof], { layouts: own ? ['two'] : ['single'] });
        stg = STG = U.stage(canvas, { aspect: 1.2, minH: 160, maxH: 2400, zoom: false, draw: drawProfile }); headWatch();
      }
      // Where one picture shows at a time, the switch stands right after the primary button and says each picture in one word, so it is in
      // sight on a phone too (the titles would be longer than the toolbar).
      function paneSwitch(name) {
        const sw = BL.$('small-pane-switch'), p = wb.toolbar.querySelector('.btn.primary'); if (!sw) return;
        [name, 'Profile'].forEach((t, i) => { const b = BL.$('small-pane-switch-' + i); if (b && t) b.textContent = t; });
        if (p && p.parentNode === wb.toolbar && p.nextSibling !== sw) wb.toolbar.insertBefore(sw, p.nextSibling);
      }
      // the topic's own chart on the stage; made once for a topic, filled at every change
      function stageChart(id, title, datum) {
        const box = h('div', { id: 'small-' + id + 'chart' });
        stagePanes({ id: id, title: title, el: box });
        pic = new BL.Chart(box, { fill: true, minH: 160 }); headWatch(); wb.trace({ chart: pic, datum: datum });
      }
      const status = text => { const s = BL.$('small-state'); if (s && s.isConnected) s.textContent = text; else wb.status(h('span', { id: 'small-state', text: text })); };

      // ----- the read-outs of the strip
      const tl = {
        eq: T('small-tile-eq', 'Dose to collision kerma on the axis', '%', null, '', f(1)),
        fwhm: T('small-tile-fwhm', 'Field size, FWHM', 'mm', null, '', f(1)),
        point: T('small-tile-point', 'Dose at the detector centre', '%', null, ''),
        reading: T('small-tile-reading', 'Detector reading, volume mean', '%', null, ''),
        kv: T('small-tile-kvol', 'Volume averaging, this detector', '', null, '', f(3)),
        lcpe: T('small-tile-lcpe', 'Lateral equilibrium range', 'cm', null, '', f(2)),
        bench: T('small-tile-bench', 'Dose per unit fluence, bench', '', null, '', f(2)),
        cav: T('small-tile-cav', 'Dose in the cavity ÷ in water', '', null, '', f(3)),
        occ: T('small-tile-occ', 'Output lost to occlusion', '%', null, '', f(1)),
        tpr: T('small-tile-tpr', 'TPR20,10(10)', '', null, '', f(4)) };
      // the lead has the room for a comparison; the others keep to one line, so the picture above them stays large
      let said0 = false, lead = '';
      // The profile, its read-outs and the sentence of the picture follow every change.
      REFRESH = () => {
        const { b, F, det, plane, sample } = stageSnapshot();
        const centred = at => { const [x, y] = scanPoint(plane, at, 0); return dose(F, x, y); };
        const unlimited = !isFinite(plane === 'inline' ? wyOf(F) : F.w), width = unlimited ? Infinity : fwhmOf(centred), strip = st.tab === 'lcpe';
        tl.point.update({ value: fmt.fix(100 * sample.point, 2), sub: 'no sampling uncertainty' });
        tl.reading.update({ value: fmt.fix(100 * sample.detector, 2), sub: 'Position ' + fmt.fix(sample.along, 3) + ' cm' });
        tl.eq.update({ value: 100 * equilibrium(F), sub: fmt.sig(stageWidth(), 3) + ' cm ' + (strip ? 'strip' : 'field') + (lead === 'eq' ? ', ' + b.name + '; 100% is full lateral equilibrium' : '') });
        tl.fwhm.update({ value: unlimited ? 'unbounded' : 10 * width, unit: unlimited ? '' : 'mm', sub: planeName() + (lead === 'fwhm' ? ' profile through the field centre, 10 cm deep' : ' profile') });
        tl.kv.update({ value: kvol(det, F), sub: det.short + (lead === 'kv' ? ': above 1, this detector reads low' : '') });
        tl.lcpe.update({ value: lcpeRange(b.tpr), sub: 'TPR20,10 ' + (isFinite(b.tpr) ? fmt.fix(b.tpr, 3) : 'not given') });
        canvas.setAttribute('aria-label', 'Profile of a ' + fmt.sig(stageWidth(), 3) + (strip ? ' cm strip field of ' : ' cm square field of ') + b.name + ' with a ' + det.short + ' drawn at its true width, ' + st.plane + ' plane at 10 cm depth, position ' + fmt.fix(sample.along, 3) + ' cm, x ' + fmt.fix(sample.x, 3) + ', y ' + fmt.fix(sample.y, 3) + ' cm; detector width along scan ' + fmt.fix(10 * sample.width, 2) + ' mm. Point marker is dose at the detector centre; detector tile is its volume mean. Analytic fit; sampling uncertainty is not estimated.');
        const t = BL.$('small-pane-profile-title'); if (t && t.textContent !== profTitle()) t.textContent = profTitle();
        if (stg) stg.redraw();
        if (said0) heard('Profile updated: ' + fmt.sig(stageWidth(), 3) + ' cm field of ' + b.name + ', ' + (unlimited ? 'width unbounded' : 'FWHM ' + fmt.fix(10 * width, 1) + ' mm') + ', volume averaging ' + fmt.fix(kvol(det, F), 3) + ' for ' + det.short); said0 = true;
      };
      const strip = (...k) => { lead = k[0]; wb.strip.set(k.map(x => tl[x]), { lead: tl[k[0]] }); };
      const fieldText = () => 'A ' + fmt.sig(st.field, 3) + ' cm square field, ' + beamOf(st.beam).name + '. Profile from the fitted model.';

      // the bench in the stage, with the frame's toolbar; its lesser tools are in the More menu
      function mountBench(id, title, doneText) {
        const box = h('div'); let more = null;
        stagePanes({ id: id, title: title, el: box });
        bench.mount(box, { toolbar: wb.toolbar, footHost: wb.stageEl, wb: wb, doneText: doneText });
        try { more = BL.calmL2.tidy(wb, 'small', { ids: ['bench-clear', 'bench-png'] }); } catch (e) { more = null; }
        return () => { bench.unmount(); if (more && more.remove) more.remove(); };
      }
      const loadScene = (key, make) => { if (key !== sceneKey) { sceneKey = key; bench.load(make()); } };
      const TOPIC = {};

      // ===== 1. lateral equilibrium =====
      let sw = null, swOn = false, raf = 0;
      const model = w => dose({ kern: KERN[beamOf(st.beam).spec], w: w, wy: Infinity }, 0, 0);
      function measured() {
        const W = bench.W, a = bench.regionReading(1);
        return { v: a.dose * st.w, rel: a.rel, n: W ? W.nPrim : 0, ok: W && W.nb >= 4 && a.dose > 0 && isFinite(a.rel) };
      }
      // the sweep, if it was made with the beam now on the page
      const swHere = () => (sw && sw.spec === beamOf(st.beam).spec ? sw : null);
      const swText = () => {
        if (!swHere() || !sw.batches()) return 'One thin beam, its energy summed over strips of every width: by reciprocity that is the dose on the axis of each strip field. All widths come from the same histories.';
        const r = sw.result(), a = r[0], z = r[r.length - 1];
        return fmt.count(sw.histories()) + ' histories, ' + beamOf(st.beam).name + '. Dose ÷ collision kerma: ' + pm(a.r, a.er, 3) + ' at ' + a.w + ' cm, ' + pm(z.r, z.er, 3) + ' at ' + z.w + ' cm.';
      };
      // The sweep is a computation in slices of a frame: it goes on when motion is paused, and then draws only its end.
      function stopSweep(how) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (!swOn) return; swOn = false;
        const b = BL.$('small-sweep'); if (b && b.setLabel) b.setLabel('Run the sweep');
        if (how !== 'leave') { const o = BL.$('small-sweep-out'); if (o) o.textContent = swText(); if (live && live.sweep) live.sweep(); }
        if (how === 'done') { const r = sw.result(), a = r[0], z = r[r.length - 1]; wb.busy(false, { say: 'Sweep finished after ' + fmt.count(sw.histories()) + ' histories: dose over collision kerma ' + fmt.fix(a.r, 3) + ' at ' + a.w + ' cm, ' + fmt.fix(z.r, 3) + ' at ' + z.w + ' cm.' }); } else wb.busy(false, { done: false });
        // a bench run that ended the sweep goes on: the frame shows that run now, with its own Stop
        if (bench.running && how !== 'leave') wb.busy(true, { label: 'Run', stop: true, lamp: 'Beam on', value: bench.W.nPrim - bench.runFrom, max: bench.runAsk });
      }
      function startSweep(btn) {
        const other = bench.running; if (other) bench.stop();
        if (!sw || sw.spec !== beamOf(st.beam).spec || sw.histories() >= 600000) sw = makeSweep(beamOf(st.beam).spec);
        swOn = true; btn.setLabel('Stop the sweep'); let lastB = -1;
        const show = () => { if (swOn && alive) wb.busy(true, { label: 'Sweep of strip widths', stop: true, value: sw.histories(), max: 600000 }); };
        // the bench ends its own run state a moment after it stops: the sweep's state starts after that
        if (other) Promise.resolve().then(show); else show();
        const tick = () => {
          raf = 0; if (!swOn || !alive) return;
          sw.slice(10); show();
          if (sw.batches() !== lastB) { lastB = sw.batches(); const o = BL.$('small-sweep-out'); if (o) o.textContent = swText(); if (!U.motionPaused() && live && live.sweep) live.sweep(); }
          if (sw.histories() >= 600000) { stopSweep('done'); return; }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }
      TOPIC.lcpe = {
        pic: 'Bench',
        dock() {
          const w = U.seg({ id: 'small-w', label: 'Strip width (cm)', items: WIDTHS.filter(x => x !== 0.8).map(x => [x, String(x)]), value: st.w, onChange: x => { st.w = +x; changed(); } }); w.classList.add('seg-fours');
          return [U.group('Strip field', [synced(w, () => st.w)], { id: 'small-g-field' })];
        },
        open() {
          const end = mountBench('bench', 'Strip beam in water', () => { const m = measured(); return m.ok ? 'Beam run finished: dose per unit fluence ' + fmt.fix(m.v, 2) + ' pGy cm², uncertainty ' + fmt.fix(100 * m.rel, 1) + ' per cent, ' + fmt.count(m.n) + ' histories.' : ''; });
          const u = bench.on('update', () => { if (bench.running && swOn) stopSweep(); if (live && live.bench) live.bench(); }), d = bench.on('done', () => record(false));
          return () => { stopSweep('leave'); u(); d(); end(); };
        },
        draw() {
          const b = beamOf(st.beam), kern = KERN[b.spec], rl = lcpeRange(b.tpr), line = [], eqm = [], mod = model(st.w), wide = model(4);
          const benchTile = () => { const m = measured(); tl.bench.update({ value: m.ok ? m.v : null, unit: m.ok ? 'pGy cm²' : '', sub: m.ok ? '± ' + fmt.fix(100 * m.rel, 1) + '% (1 s.e.)' : 'press Run' }); };
          strip('eq', 'bench', 'fwhm', 'point', 'reading');
          for (let w = 0.1; w <= 4.001; w += 0.05) { line.push([w, model(w)]); eqm.push([w, equilibrium({ kern: kern, w: w, wy: Infinity })]); }
          const c1 = h('div'), c2 = h('div'), pts = h('div', { id: 'small-points' }), marks = isFinite(rl) ? [{ x: 2 * rl, label: 'LCPE limit' }] : [], limitNote = isFinite(rl) ? ' LCPE limit: 2 × r LCPE, from TRS-483.' : '', pl = sum(kern.a) / sum(kern.k);
          const btn = U.button({ id: 'small-sweep', label: swOn ? 'Stop the sweep' : 'Run the sweep', onClick: (e, x) => { if (swOn) stopSweep(); else startSweep(x); } });
          panel('dose', 'Dose on the axis per unit fluence', [c1, grid([T('small-tile-fit', 'Fitted function', 'pGy cm²', fmt.fix(mod, 2), st.w + ' cm strip'), T('small-tile-wide', 'Wide strip (4 cm)', 'pGy cm²', fmt.fix(wide, 2), 'the same function')]), note('Line: the spread function fitted to this engine (' + fmt.count(KERN_N) + ' histories). Crosses: Monte Carlo with two standard errors each way. The slow rise beyond 2 cm is photon scatter, not electrons.' + limitNote)]);
          panel('ratio', 'Dose ÷ collision kerma on the axis', [c2, h('div', { class: 'row' }, btn), h('p', { class: 'small muted', id: 'small-sweep-out', text: swText() })]);
          panel('points', 'Your bench points', [pts, h('div', { class: 'row' }, U.button({ id: 'small-record', label: 'Record this point', size: 'small', onClick: () => record(true) }), U.button({ id: 'small-clearpts', label: 'Clear my points', kind: 'quiet', size: 'small', onClick: () => { st.points = []; changed(); } }))], true);
          const ch1 = chart(c1, { x: { min: 0, max: 4.2 }, y: {}, series: [] }, { aspect: 0.5, maxH: 270 }), ch2 = chart(c2, { x: { min: 0, max: 4.2 }, y: {}, series: [] }, { aspect: 0.5, maxH: 270 });
          const drawPoints = () => {
            const r = sw && sw.spec === b.spec && sw.batches() > 1 ? sw.result() : [], mine = st.points.filter(p => p.b === st.beam);
            ch1.set({ x: { label: 'Strip width (cm)', name: 'width', unit: 'cm', min: 0, max: 4.2 }, y: { label: 'Dose per unit fluence (pGy cm²)', unit: 'pGy cm²', min: 0 }, legendAlways: true, marks: marks, label: 'Dose on the axis per unit fluence against strip width',
              series: [{ name: 'Fitted spread function', color: '--s1', pts: line }, { name: 'Sweep (Monte Carlo)', color: '--s2', pts: crosses(r.map(x => [x.w, x.d, x.ed]), 0.05), width: 2 }, { name: 'Your bench points', color: '--s3', pts: crosses(mine.map(p => [p.w, p.v, p.e]), 0.07), width: 2 }] });
            ch2.set({ x: { label: 'Strip width (cm)', name: 'width', unit: 'cm', min: 0, max: 4.2 }, y: { label: 'Relative to a wide field', min: 0.4, max: 1.1 }, legendAlways: true, marks: marks, label: 'Dose divided by collision kerma on the axis against strip width',
              series: [{ name: 'Fitted spread functions', color: '--s1', pts: eqm }, { name: 'Sweep (Monte Carlo)', color: '--s2', pts: crosses(r.map(x => [x.w, x.r / pl, x.er / pl]), 0.05), width: 2 }] });
            BL.clear(pts);
            if (mine.length) pts.appendChild(table('small-ptable', 'Your bench points', [['Width, cm', 1], ['Dose per unit fluence, pGy cm²', 1], ['± (1 s.e.)', 1], ['÷ fitted', 1], ['Histories', 1]], mine.slice().sort((p, q) => p.w - q.w).map(p => [String(p.w), fmt.fix(p.v, 2), fmt.fix(p.e, 2), fmt.fix(p.v / model(p.w), 3), fmt.count(p.n)])));
            else pts.appendChild(note('Press Run on the bench, let the uncertainty fall to a percent or two, then record the point. Do it for a narrow strip and a wide one.'));
          };
          live = { bench: benchTile, sweep: drawPoints };
          loadScene('lcpe|' + b.spec + '|' + st.w, () => stripScene(b.spec, st.w));
          benchTile(); drawPoints();
          const rangeRows = () => beamList().map(x => { const r = lcpeRange(x.tpr); return [x.name, isFinite(x.tpr) ? fmt.fix(x.tpr, 3) : '–', cm(r), cm(lcpeEngine(x.spec, 0.01, 'circle')), cm(lcpeEngine(x.spec, 0.01, 'strip')), isFinite(r) ? cm(smallLimit(x.tpr, st.dsize)) : '–']; });
          const rangeTable = table('small-rtable', 'Lateral equilibrium range of each beam', [['Beam', 0], ['TPR20,10(10), model', 1], ['r LCPE, TRS-483, cm', 1], ['This engine: circle radius, cm', 1], ['This engine: strip half-width, cm', 1], ['Small below FWHM, cm', 1]], rangeRows());
          // d changes the last column of this table and nothing else on the page, so it stands over the table and only the table is written again
          const outer = U.number({ id: 'small-dsize', label: h('span', null, 'Detector outer size ', h('i', { text: 'd' })), unit: 'cm', value: st.dsize, min: 0, max: 3, step: 0.05, hint: 'Changes the last column of the table.', onChange: v => { st.dsize = v; save(); rangeTable.setRows(rangeRows()); } });
          panel('range', 'The lateral equilibrium range', [
            eq('r<sub>LCPE</sub> (cm) = 8.369 × TPR<sub>20,10</sub>(10) − 4.382 &nbsp;&nbsp; (TRS-483)'),
            para('TRS-483 defines <i>r</i><sub>LCPE</sub> as the smallest radius of a field for which, at its centre, the dose to water still equals the collision kerma, and gives it from the beam quality. A field is small for a detector when its edge comes closer than <i>r</i><sub>LCPE</sub> to the outside of the detector, that is when FWHM &lt; 2 <i>r</i><sub>LCPE</sub> + <i>d</i>, with <i>d</i> the largest outer size of the detector.'),
            h('div', { class: 'grid tight' }, outer), rangeTable,
            note('The engine columns are the radius of a circular field, and the half-width of a strip, at which dose ÷ collision kerma comes within 1% of its wide-field value, from the spread functions fitted at 10 cm depth. They depend on the 1% threshold and on a fit good to about 1%, so read them as approximate. A strip loses electrons through two edges only, so it reaches equilibrium at a smaller half-width than a circle or a square. The last column uses the detector outer size d entered above the table. Current beam: ' + b.name + '.')], true);
          story('What you are looking at', [
            para('A megavoltage photon gives its energy to electrons where it interacts, and those electrons deposit it up to a centimetre or two away. In a wide field as many electrons scatter in towards the axis as scatter away from it, so the dose on the axis follows the collision kerma: lateral charged-particle equilibrium. When the half-width of the field is less than the sideways reach of the electrons, the ones that leave are not replaced. The photon fluence on the axis has not changed, but the dose there falls.'),
            para('The bench shows a strip beam entering water from the left, with the electron tracks drawn. The reading is taken on the axis between 9 and 11 cm depth and multiplied by the strip width, which makes it a dose per unit fluence: the same number for every width if nothing were lost. Narrow the strip and watch it drop. Collision kerma does not drop, so the ratio of the two isolates the electron effect from photon scatter.'),
            para('The bench is a two-dimensional slice, uniform into the screen, so the field is a strip and not a square. For photon scatter at 10 cm depth a strip of 2 cm counts as a square 1.9 to 2 times as wide and a strip of 5 cm as one 1.7 times as wide with cobalt-60 and 6 MV, and 1.4 to 1.6 times at 18 MV, where the lost electrons matter as well. Below 2 cm they matter at 6 MV too, and no single factor holds. For electrons it loses through two edges where a square loses through four, so the fall is gentler than in a square or circular field of the same width. The engine samples coherent (Rayleigh) scattering with approximate angles and has no fluorescence; both matter little at these energies.', 'small muted')]);
        } };
      function record(say) {
        const m = measured();
        if (!m.ok || m.n < 4000) { if (say) BL.toast('Run the beam first: there is no reading to record yet.'); return; }
        st.points = st.points.filter(p => !(p.b === st.beam && p.w === st.w)).concat([{ b: st.beam, w: st.w, v: +m.v.toFixed(4), e: +(m.v * m.rel).toFixed(4), n: m.n }]);
        save(); if (live && live.sweep) live.sweep(); lcpeMission(swHere() ? sw.histories() : 0);
      }

      // ===== 2. source occlusion =====
      TOPIC.occlusion = {
        pic: 'Fluence',
        dock: () => [U.group('Source and collimator', [rows([nSrc(), nScd(), nField('Field setting at the isocentre')]), seg('shape', 'Opening', [['square', 'Square'], ['slit', 'Slit'], ['circle', 'Circle']], 'shape')], { id: 'small-g-field' })],
        open() { stageChart('fluence', 'Fluence across the field', 'position'); },
        draw() {
          const o = occlusion({ fwhm: st.src, scd: st.scd, field: st.field, shape: st.shape }), F = curMF(), b = beamOf(st.beam), pf = profileFn(F);
          tl.occ.update({ value: 100 * o.drop, sub: fmt.fix(100 * o.axis, 1) + '% of the source seen from the axis' });
          strip('occ', 'eq', 'fwhm', 'point', 'reading'); status(fieldText());
          // o.profile is that of a slit: scaled, its centre is the share of the source this opening shows (exact for a slit and a square)
          const level = o.axis / o.profile(0), missed = fmt.fix(100 * o.drop, 1), hidden = +missed > 0;
          const xs = [], xmax = Math.max(1, st.field * 0.5 + 4 * o.sigmaIso + 0.6), dn = pf(0);
          for (let i = -120; i <= 120; i++) xs.push(i / 120 * xmax);
          pic.set({ x: { label: 'Position at the isocentre (cm)', name: 'position', unit: 'cm' }, y: { label: 'Relative to an open field', min: 0, max: 1.08 }, legendAlways: true, label: 'Fluence across the field with a point source and with the real source',
            marks: [{ x: -st.field / 2, label: 'setting' }, { x: st.field / 2 }],
            series: [{ name: 'Point source', color: '--s3', type: 'line', pts: xs.map(x => [x, edge(x, st.field, 0)]), dash: [4, 3] }, { name: 'Fluence, this source', color: '--s1', pts: xs.map(x => [x, level * o.profile(x)]) }, { name: 'Dose at 10 cm, ÷ its centre', color: '--ss4', dash: [6, 4], pts: xs.map(x => [x, pf(x) / dn]) }] });
          const fs = []; for (let w = 0.1; w <= 3.001; w += 0.05) fs.push(w);
          const col = ['--s1', '--s2', '--s3', '--s4'], c = h('div');
          panel('seen', 'Seen from the isocentre', [grid([T('small-tile-seen', 'Width of source in view', 'mm', mm(o.seen), 'from the axis'), T('small-tile-share', 'Share of the source seen', '%', fmt.fix(100 * o.axis, 1), 'from the axis'), T('small-tile-blur', 'Source blur at the isocentre', 'mm', mm(o.fwhmIso), 'FWHM'), T('small-tile-geopen', 'Geometric penumbra', 'mm', mm(o.penumbra), '80% to 20%'), T('small-tile-flufwhm', 'Fluence FWHM', 'mm', mm(o.fwhm, 2), 'in air')]),
            U.callout(o.overlap || hidden ? 'warn' : 'note', o.overlap ? 'The penumbrae of the two edges overlap by ' + mm(o.overlapWidth) + ' mm (10% to 90% zones): there is no flat part left, and the centre no longer sees the whole source.' : hidden ? 'The 10% to 90% zones of the two edges do not meet, but the centre of the field already misses ' + missed + '% of the source.' : 'The two penumbrae do not meet: the centre of the field sees the whole source, and the fluence there is that of an open field.', { id: 'small-seen-note' }),
            st.shape === 'circle' ? note('For a circle, the curve has the right height at the centre, and the shape of its edges is that of a slit.', 'small-circle-note') : null]);
          panel('share', 'Output against field setting', [c]);
          chart(c, { x: { label: 'Field setting (cm)', name: 'setting', unit: 'cm', min: 0, max: 3 }, y: { label: 'Share of the source seen from the axis', min: 0, max: 1.05 }, legendAlways: true, marks: [{ x: st.field, label: 'now' }], label: 'Output against field setting for four source sizes',
            series: [0.1, 0.2, 0.3, 0.4].map((s, i) => ({ name: (s * 10) + ' mm source', color: col[i], dash: i % 2 ? [5, 3] : null, pts: fs.map(w => [w, occlusion({ fwhm: s, scd: st.scd, field: w, shape: st.shape }).axis]) })) });
          const tf = fieldOf(F.kern, st.field, 0, st.scd), ref0 = dose(fieldOf(F.kern, 10, 0, st.scd), 0, 0), ref = dose(fieldOf(F.kern, 10, st.src, st.scd), 0, 0);
          panel('water', 'The same field in water, ' + b.name + ', 10 cm deep', [grid([T('small-tile-of0', 'Output factor, point source', '', fmt.fix(dose(tf, 0, 0) / ref0, 3), 'relative to 10 × 10 cm'), T('small-tile-of1', 'Output factor, this source', '', fmt.fix(dose(F, 0, 0) / ref, 3), 'relative to 10 × 10 cm'), T('small-tile-dpen', 'Dose penumbra', 'mm', mm(penOf(pf)), '80% to 20%'), T('small-tile-dfwhm', 'Dose FWHM', 'mm', mm(fwhmOf(pf), 2), 'in water')]),
            note('Square field, relative to 10 × 10 cm. The output factor here contains the loss of lateral equilibrium, phantom scatter and the occlusion of the source, but not scatter from the head of the machine.')], true);
          story('What you are looking at', [
            para('Seen from the detector, the source of a linac is a bright spot a millimetre or two across (typical), and the collimator is a window in front of it. With the collimator a distance <i>z</i> from the source, an opening that projects to a width <i>w</i> at the isocentre shows the axis only a width <i>w</i> × <i>z</i> ÷ (SAD − <i>z</i>) of the source. While that is much more than the spot, nothing is hidden and the output does not care about the source. Once it is not, part of the source is covered: the output falls steeply, and it becomes sensitive to the size of the spot, which is why two machines of the same model can differ in their smallest fields.'),
            para('The same geometry sets the penumbra: each edge is blurred by the source size times (SAD − <i>z</i>) ÷ <i>z</i>. A collimator close to the source gives a wide penumbra and occludes sooner. When the two penumbrae meet in the middle, the profile has no flat top, its maximum is below the open-field value, and the width at half of that lowered maximum stops shrinking with the setting. The source is modelled as a Gaussian spot; scatter from the flattening filter and transmission through the collimator are left out.')]);
        } };

      // ===== 3. volume averaging =====
      TOPIC.averaging = {
        pic: 'Recorded',
        dock: () => [U.group('Field and detector', [detPick(), rows([nField('Field setting'), nSrc()])], { id: 'small-g-field' })],
        open() { stageChart('recorded', 'True profile and as recorded', 'position'); },
        draw() {
          const F = curMF(), det = detOf(st.det), pf = profileFn(F), L = det.face === 'rect' ? det.lx : det.d, d0 = pf(0), xs = [], xmax = Math.max(1.2, st.field * 0.5 + L * 0.5 + 0.8);
          for (let i = -150; i <= 150; i++) xs.push(i / 150 * xmax);
          const wy = wyOf(F), meas = x => { let d = 0; const a = F.kern.a; for (let i = 0; i < SD.length; i++) { if (!a[i]) continue; const s = Math.sqrt(SD[i] * SD[i] + F.sp * F.sp); d += a[i] * avgEdge(x, L, F.w, s) * edge(0, wy, s); } return d; };
          const m0 = meas(0), kv = kvol(det, F), c = h('div');
          strip('kv', 'eq', 'fwhm', 'point', 'reading'); status(fieldText());
          pic.set({ x: { label: 'Position (cm)', name: 'position', unit: 'cm' }, y: { label: 'Dose, % of the true central dose', unit: '%', min: 0 }, legendAlways: true, label: 'True profile and the profile the detector records',
            marks: [{ x: -L / 2, label: 'detector' }, { x: L / 2 }],
            series: [{ name: 'Dose in water', color: '--s1', pts: xs.map(x => [x, 100 * pf(x) / d0]) }, { name: 'As this detector records it', color: '--ss4', pts: xs.map(x => [x, 100 * meas(x) / d0]), dash: [5, 3] }] });
          panel('onaxis', 'The detector on the axis', [grid([T('small-tile-rtrue', 'Reading ÷ true central dose', '', fmt.fix(1 / kv, 3), 'the detector on the axis'), T('small-tile-kv2', 'Volume-averaging correction', '', fmt.fix(kv, 3), 'over the whole face'), T('small-tile-kvscan', 'Along the scan only', '', fmt.fix(d0 / m0, 3), 'the same correction, one direction'), T('small-tile-ftrue', 'FWHM, true', 'mm', mm(fwhmOf(pf), 2), 'dose in water'), T('small-tile-frec', 'FWHM, as recorded', 'mm', mm(fwhmOf(meas), 2), 'by this detector'), T('small-tile-ptrue', 'Penumbra, true', 'mm', mm(penOf(pf)), '80% to 20%'), T('small-tile-prec', 'Penumbra, as recorded', 'mm', mm(penOf(meas)), '80% to 20%')]),
            note(det.name + ': ' + det.what.toLowerCase() + ' (typical of the class). Chambers are taken with their stem across the beam, so the beam sees the full length of the cavity; solid-state detectors point along the beam and show it a disc.')]);
          const fs = []; for (let w = 0.3; w <= 4.001; w += 0.05) fs.push(w);
          const pick = ['ic125', 'ic015', 'diamond', 'diodeu'], col = ['--s1', '--s2', '--s3', '--s4'];
          panel('kvol', 'Volume averaging against field size', [c]);
          chart(c, { x: { label: 'Field setting (cm)', name: 'setting', unit: 'cm', min: 0, max: 4 }, y: { label: 'Volume-averaging correction', min: 0.98, max: 1.3 }, legendAlways: true, marks: [{ x: st.field, label: 'now' }], label: 'Volume-averaging correction against field size for four detectors',
            series: pick.map((id, i) => ({ name: detOf(id).short, color: col[i], dash: i % 2 ? [5, 3] : null, pts: fs.map(w => [w, kvol(detOf(id), fieldOf(F.kern, w, st.src, st.scd))]) })) });
          story('What you are looking at', [
            para('A detector reports the mean dose over its sensitive volume. In a wide field the dose is the same everywhere in that volume and the mean is the value at the centre. In a small field the profile is a peak with no flat top, the outer parts of the detector sit on the slopes, and the mean is below the central value: the detector reads low. The correction is the true central dose divided by the mean over the face of the detector, and it is worked out here from the computed profile exactly as you would from a measured one.'),
            para('The same averaging widens every penumbra the detector scans across, and it is the third way a field can be small: a field can have lateral equilibrium at its centre and still be small for a Farmer chamber. A summary of TRS-483 puts the practical limit at a volume-averaging correction of about 5%: beyond that, choose a smaller detector rather than a bigger correction. Profiles are taken from the spread functions fitted to this engine at 10 cm depth and the Gaussian source of the previous tab.')]);
        } };

      // ===== 4. field size =====
      TOPIC.fwhm = {
        pic: 'Width',
        dock: () => [U.group('Source and collimator', [rows([nField('Collimator setting'), nSrc(), nScd()])], { id: 'small-g-field' }),
          U.group('Measured widths (FWHM)', [rows([num('a', 'In-plane FWHM, A', 'cm', 'a', 0.1, 6, 0.01), num('b', 'Cross-plane FWHM, B', 'cm', 'b', 0.1, 6, 0.01), num('circ', 'Circular field, diameter', 'cm', 'circ', 0.1, 6, 0.01)])], { id: 'small-g-eqsq' })],
        open() { stageChart('width', 'Width at half maximum', 'setting'); },
        draw() {
          const kern = KERN[beamOf(st.beam).spec], F = curMF(), pf = profileFn(F), fw = fwhmOf(pf), o = occlusion({ fwhm: st.src, scd: st.scd, field: st.field, shape: 'slit' }), fs = [];
          strip('fwhm', 'eq', 'kv', 'point', 'reading'); status(fieldText());
          for (let w = 0.1; w <= 3.001; w += 0.05) fs.push(w);
          pic.set({ x: { label: 'Collimator setting (cm)', name: 'setting', unit: 'cm', min: 0, max: 3 }, y: { label: 'Width at half maximum (cm)', unit: 'cm', min: 0, max: 3.2 }, legendAlways: true, marks: [{ x: st.field, label: 'now' }], label: 'Measured full width at half maximum against the collimator setting',
            series: [{ name: 'FWHM = setting', color: '--s3', dash: [4, 3], pts: [[0, 0], [3, 3]] }, { name: 'Dose at 10 cm depth', color: '--s1', pts: fs.map(w => [w, fwhmOf(profileFn(fieldOf(kern, w, st.src, st.scd)))]) }, { name: 'Fluence in air', color: '--ss4', dash: [6, 3], pts: fs.map(w => [w, occlusion({ fwhm: st.src, scd: st.scd, field: w, shape: 'slit' }).fwhm]) }] });
          panel('setting', 'This setting', [grid([T('small-tile-set', 'Collimator setting', 'mm', mm(st.field, 1), 'at the isocentre'), T('small-tile-dw', 'FWHM of the dose profile', 'mm', mm(fw, 2), 'at 10 cm depth'), T('small-tile-diff', 'Difference', 'mm', signed((fw - st.field) * 10, 2), 'measured less set'), T('small-tile-fl', 'FWHM of the fluence', 'mm', mm(o.fwhm, 2), 'in air'), T('small-tile-lev', 'Central dose ÷ open-field level', '', fmt.fix(pf(0) / dose(fieldOf(kern, 30, st.src, st.scd), 0, 0), 3), 'at 10 cm depth')])]);
          const sq = eqSquare({ a: st.a, b: st.b }), ci = eqSquare({ d: st.circ });
          panel('eqsq', 'Equivalent square small field size', [
            eq('S<sub>clin</sub> = √(A × B) &nbsp; for 0.7 &lt; A/B &lt; 1.4 &nbsp;&nbsp;&nbsp; S<sub>clin</sub> = r √π = 1.77 r &nbsp; for a circle &nbsp;&nbsp; (TRS-483)'),
            grid([T('small-sclin', 'Rectangle: S clin', 'cm', fmt.fix(sq.s, 3), 'from A and B'), T('small-tile-ratio', 'A ÷ B', '', fmt.fix(sq.ratio, 2), 'allowed: 0.7 to 1.4'), T('small-scirc', 'Circle: S clin', 'cm', fmt.fix(ci.s, 3), 'from the diameter')]),
            sq.ok ? null : U.callout('warn', 'A ÷ B is outside 0.7 to 1.4: the field is too elongated for the geometric mean to stand for it, and tabulated correction factors should not be looked up with this size.'),
            para('<i>A</i> and <i>B</i> are the widths at half maximum that you measure, not the collimator settings. <i>r</i> is the radius at which the dose is half of its maximum. This is the field size against which output correction factors are tabulated. It is a geometric equivalence (equal area), not the equal-scatter equivalent square, 4 × area ÷ perimeter, that is used for broad beams.', 'small muted')]);
          story('What you are looking at', [
            para('For a broad beam the width at half maximum agrees with the collimator setting, because the half-height point of each edge sits at the geometric edge and the maximum is the open-field level. In a small field the maximum itself has dropped: the centre is short of electrons and, in the smallest fields, sees only part of the source. Half of a lower maximum lies further out on the same slopes, so the measured width is greater than the setting. As the setting goes to zero the profile tends to the blur of the source and the electrons alone, and its width stops changing.'),
            para('This is why TRS-483 asks for the field size of a small field to be the FWHM of the profile measured at the measurement depth (10 cm is advised, deep enough to be clear of contaminating electrons), with the collimator setting recorded only as a label. The correction factors of a detector are tabulated against that measured size.')]);
        } };

      // ===== 5. detectors =====
      function cavRatio() {
        const W = bench.W, c = bench.regionReading(1, 6), w = bench.regionReading(2, 5);
        const ok = W && W.nb >= 4 && c.dose > 0 && w.dose > 0 && isFinite(c.rel) && isFinite(w.rel);
        return { r: c.dose / w.dose, rel: Math.hypot(c.rel, w.rel), n: W ? W.nPrim : 0, ok: ok };
      }
      const cavName = m => (CAVS.find(c => c[0] === m) || [0, m])[1];
      function recordCav(say) {
        const m = cavRatio();
        if (!m.ok || m.n < 20000) { if (say) BL.toast('Run the beam first: there is no ratio to record yet.'); return; }
        st.cavs = st.cavs.filter(p => !(p.b === st.beam && p.m === st.cav && p.w === st.cavw)).concat([{ b: st.beam, m: st.cav, w: st.cavw, r: +m.r.toFixed(4), e: +(m.r * m.rel).toFixed(4), n: m.n }]);
        save(); if (live && live.cavs) live.cavs();
      }
      TOPIC.detectors = {
        pic: 'Bench',
        dock: () => [U.group('The cavity on the bench', [synced(U.select({ id: 'small-cav', label: 'Cavity material', items: CAVS, value: st.cav, onChange: v => { st.cav = v; changed(); } }), () => st.cav), synced(U.seg({ id: 'small-cavw', label: 'Strip width', block: true, items: [[0.6, '0.6 cm'], [1, '1 cm'], [3, '3 cm']], value: st.cavw, onChange: w => { st.cavw = +w; changed(); } }), () => st.cavw)], { id: 'small-g-cav' }),
          U.group('Field and detector', [detPick(), rows([nField('Field setting')])], { id: 'small-g-field' })],
        open() {
          const end = mountBench('bench', 'Cavity beside plain water', () => { const m = cavRatio(); return m.ok ? 'Beam run finished: dose in the cavity over dose in water ' + fmt.fix(m.r, 3) + ', uncertainty ' + fmt.fix(100 * m.rel, 1) + ' per cent, ' + fmt.count(m.n) + ' histories.' : ''; });
          const u = bench.on('update', () => { if (live && live.bench) live.bench(); }), d = bench.on('done', () => recordCav(false));
          return () => { u(); d(); end(); };
        },
        draw() {
          const b = beamOf(st.beam), kern = KERN[b.spec], F = curMF(), Fref = fieldOf(kern, 10, st.src, st.scd), rl = lcpeRange(b.tpr), c = h('div'), cavs = h('div', { id: 'small-cavs' });
          strip('kv', 'cav', 'fwhm', 'point', 'reading');
          const benchTile = () => { const m = cavRatio(); tl.cav.update({ value: m.ok ? m.r : null, sub: m.ok ? '± ' + fmt.fix(100 * m.rel, 1) + '% (1 s.e.)' : 'press Run' }); };
          const drawCavs = () => {
            BL.clear(cavs); const mine = st.cavs.filter(p => p.b === st.beam), wide = m2 => mine.find(p => p.m === m2 && p.w === 3);
            if (mine.length) cavs.appendChild(table('small-ctable', 'Your cavity ratios', [['Cavity', 0], ['Strip, cm', 1], ['Cavity ÷ water', 1], ['± (1 s.e.)', 1], ['÷ the 3 cm value', 1]], mine.map(p => { const z = wide(p.m); return [cavName(p.m), String(p.w), fmt.fix(p.r, 3), fmt.fix(p.e, 3), z && p.w !== 3 ? pm(p.r / z.r, p.r / z.r * Math.hypot(p.e / p.r, z.e / z.r), 3) : '–']; })));
            else cavs.appendChild(note('No ratio recorded yet: press Run on the bench.'));
          };
          live = { bench: benchTile, cavs: drawCavs };
          loadScene('cav|' + b.spec + '|' + st.cav + '|' + st.cavw, () => cavityScene(b.spec, st.cav, st.cavw));
          benchTile(); drawCavs();
          panel('cav', 'Density and atomic number, on the bench', [cavs, h('div', { class: 'row' }, U.button({ id: 'small-cavrec', label: 'Record this ratio', size: 'small', onClick: () => recordCav(true) }), U.button({ id: 'small-cavclear', label: 'Clear', kind: 'quiet', size: 'small', onClick: () => { st.cavs = []; save(); drawCavs(); } })),
            note('Two identical strip beams run side by side. One meets a bar 2 mm square at 5 cm depth made of the chosen material; the other meets only water, scored in the same place. The reading is the dose to the bar divided by the dose to that water, each from its own beam. Record it for the 3 cm strip and for a narrow one: the last column is how the response of the cavity changes as the field shrinks. A dense cavity gains (it makes more of its own electrons and keeps them), an air cavity loses.'),
            U.disclosure('What stands in for what', note('What stands in for what: aluminium (Z 13, 2.70 g/cm³) for silicon (Z 14, 2.33 g/cm³); graphite at 1.7 g/cm³ for diamond, which is the same element at 3.5 g/cm³ and so perturbs more; the engine’s plastic for a scintillator; air for a chamber cavity with no wall or electrode. The bar runs right through the slice, so it is a rod, not a chip: read the direction and rough size of the effect, not a correction factor. Expect to run tens of millions of histories for a percent, more for air.'), { id: 'small-standin' })]);
          panel('kmodel', 'Model output correction against field size (trend only)', [U.seg({ id: 'small-group', ariaLabel: 'Detectors in the chart', size: 'small', items: [['solid', 'Solid-state and film'], ['chamber', 'Chambers and scintillator']], value: st.group, onChange: g => { st.group = g; changed(); } }), c, isFinite(rl) ? note('LCPE limit: 2 × r LCPE, from TRS-483.') : null]);
          const fs = []; for (let w = 0.4; w <= 4.001; w += 0.1) fs.push(w);
          const ids = st.group === 'solid' ? ['diodeu', 'diodes', 'diamond', 'film'] : ['ic125', 'ic015', 'farmer', 'scint'], col = ['--s1', '--s2', '--s3', '--s4'];
          chart(c, { x: { label: 'Field setting (cm)', name: 'setting', unit: 'cm', min: 0, max: 4 }, y: { label: 'Correction relative to 10 × 10 cm', min: st.group === 'solid' ? 0.9 : 0.95, max: st.group === 'solid' ? 1.06 : 1.4 }, legendAlways: true, label: 'Model output correction factor against field size',
            marks: [{ x: st.field, label: 'now' }].concat(isFinite(rl) ? [{ x: 2 * rl, label: 'LCPE limit' }] : []),
            series: ids.map((id, i) => ({ name: detOf(id).short, color: col[i], dash: i % 2 ? [5, 3] : null, pts: fs.map(w => [w, kModel(detOf(id), fieldOf(kern, w, st.src, st.scd), Fref)]) })) });
          panel('dets', 'Generic detectors in a ' + fmt.sig(st.field, 3) + ' cm square field, ' + b.name, [
            table('small-dtable', 'Generic detectors in this field', [['Detector', 0], ['Volume averaging', 1], ['Density and energy (trend)', 1], ['Product', 1], ['Small below FWHM, cm', 1], ['Behaviour', 0]], DETS.map(d => { const lim = smallLimit(b.tpr, detSize(d)); return [h('span', null, h('b', { text: d.name }), h('br'), h('span', { class: 'small muted', text: d.what })), fmt.fix(kvol(d, F), 3), fmt.fix(1 / (pertOf(d, F) / pertOf(d, Fref)), 3), fmt.fix(kModel(d, F, Fref), 3), isFinite(lim) ? cm(lim, 1) : '–', h('span', { class: 'small', text: d.trend })]; }), { frozen: false }),
            note('Corrections relative to a 10 × 10 cm field: above 1 the detector reads low. Volume averaging is computed from the profile and the typical size of each class. The density and energy column is an illustrative trend sized to the loss of lateral equilibrium in this field; it is not data for any real detector. For a real detector take the output correction factor from the tables of TRS-483 or from the literature for that model.')], true);
          story('Field output factors and output correction factors', [
            eq('Ω = (M<sub>clin</sub> ÷ M<sub>msr</sub>) × k &nbsp;&nbsp;&nbsp; k = [D<sub>w</sub> ÷ D<sub>det</sub>]<sub>clin</sub> ÷ [D<sub>w</sub> ÷ D<sub>det</sub>]<sub>msr</sub> &nbsp;&nbsp; (TRS-483)'),
            para('The field output factor Ω is a ratio of doses to water: the dose on the axis of the clinical field <i>f</i><sub>clin</sub> divided by that of the machine-specific reference field <i>f</i><sub>msr</sub> (10 × 10 cm where the machine has one). What is measured is a ratio of readings <i>M</i>. The two are equal only if the detector’s reading per unit dose to water is the same in both fields. In a small field it is not, so the ratio of readings is multiplied by the output correction factor <i>k</i>, which belongs to one detector model, one field size and one type of machine. <i>D</i><sub>det</sub> is the mean dose to the sensitive volume, so <i>k</i> carries the volume averaging as well as the density and energy effects.'),
            para('<i>k</i> comes from Monte Carlo or from comparison with detectors that need little correction. Air-filled chambers under-respond in small fields (<i>k</i> above 1); silicon diodes and other dense detectors usually over-respond in the smallest ones (<i>k</i> below 1). No detector is ideal, so the code of practice advises two or, better, three different types whose corrections lie on either side of 1, for example a small chamber, film and an unshielded diode, or a diamond, a liquid chamber and a scintillator. Agreement between them after correction is the check.'),
            eq('Ω = [M<sub>int</sub> ÷ M<sub>msr</sub>]<sub>chamber</sub> × [M<sub>clin</sub> ÷ M<sub>int</sub>]<sub>detector</sub> × k<sub>detector</sub>(clin, int) &nbsp;&nbsp; (intermediate field method)'),
            para('A small detector is rarely trustworthy all the way up to the reference field: an unshielded diode over-responds to the low-energy scatter of a large field. The intermediate field method (often called daisy-chaining) uses an ionisation chamber from the reference field down to an intermediate field that is as small as it can be without being small for the chamber, typically 4 or 5 cm, and the small detector only below that. The chain removes the diode’s energy dependence between the large fields. It does not remove what happens in the small field itself: the detector’s correction factor, now referred to the intermediate field, is still needed.')]);
        } };

      // ===== 6. the output factor exercise =====
      let pred = null;
      const readOnce = (ex, id, s) => { const k = id + '|' + s; (ex.log[k] = ex.log[k] || []).push(+exReading(ex, id, s).toFixed(4)); };
      const taken = ex => Object.keys(ex.log).length > 0;
      TOPIC.output = {
        dock() {
          if (!st.ex || !st.ex.log) st.ex = newEx();
          if (!pred) pred = W3.predict({ id: 'small-predict-of', prompt: 'Before you measure anything: what is the field output factor of the 1 × 1 cm field of this 6 MV beam, relative to 10 × 10 cm?', unit: '', relative: true, tolerance: 0.05, format: v => fmt.fix(v, 3) });
          wb.predictSlot(pred && pred.el ? pred.el : null);
          const fire = (id, s) => U.button({ id: 'small-fire-' + id + '-' + s, label: s + ' cm', size: 'small', ariaLabel: s + ' cm field, ' + detOf(id).short, onClick: () => { readOnce(st.ex, id, s); st.ex.checked = null; changed(); } });
          return [U.group('The exercise', [synced(U.seg({ id: 'small-setup', label: 'Set-up of the 1 cm field', block: true, items: [['scan', 'Centred by scan', 'Centred by scanning'], ['laser', 'Set to the lasers']], value: st.ex.setup, onChange: v => { const ex = st.ex; ex.setup = v; ex.log = {}; ex.checked = null; changed(); } }), () => st.ex.setup),
            h('div', { class: 'row' }, U.button({ id: 'small-newex', label: 'A new machine', icon: 'repeat', size: 'small', title: 'A new machine: new numbers', onClick: () => { st.ex = newEx(); if (pred) { try { pred.reset(); } catch (e) { /* ignore */ } } changed(); } }))], { id: 'small-g-ex' }),
          U.group('One reading at a time', [h('p', { class: 'ui-hint', text: 'The electrometer gives 100 MU per reading.' })].concat(EXD.map(id => h('div', { class: 'stack tight' }, h('span', { class: 'small', text: detOf(id).short }), h('div', { class: 'small-fire', role: 'group', 'aria-label': detOf(id).short }, EXF.map(s => fire(id, s)))))), { id: 'small-g-fire' })];
        },
        tools: () => [U.button({ id: 'small-fire-all', label: 'Take every reading once', icon: 'play', kind: 'primary', onClick: () => { const ex = st.ex; for (const id of EXD) for (const s of EXF) readOnce(ex, id, s); ex.checked = null; changed(); heard('Every detector read once in every field: ' + EXD.length * EXF.length + ' readings added to the log'); } }),
          U.button({ id: 'small-clearlog', label: 'Clear the log', kind: 'quiet', size: 'small', onClick: () => { st.ex.log = {}; st.ex.checked = null; changed(); } })],
        open() { stagePanes(null); },
        draw() {
          const ex = st.ex, w = exWork(ex), truth = exTruth(ex), have = EXD.every(id => EXF.every(s => isFinite(exMean(ex, id, s)))), tier = U.tier ? U.tier() : '', nR = Object.keys(ex.log).reduce((n, k) => n + ex.log[k].length, 0);
          // before the first reading the prediction has the strip's place where there is room for it
          if (!taken(ex) && pred && pred.el && tier && tier !== 'compact' && tier !== 'medium') wb.strip.clear(); else strip('kv', 'eq', 'fwhm', 'point', 'reading');
          status(nR ? nR + ' readings in the log. The working and your answer are below.' : 'No readings yet. The picture is the beam chosen in the set-up; the machine of the exercise is invented.');
          const f4 = v => (isFinite(v) ? fmt.fix(v, 4) : '–'), f3 = v => (isFinite(v) ? fmt.fix(v, 3) : '–'), dev = v => (ex.shown && isFinite(v) ? ' (' + signed((v / truth - 1) * 100, 1) + '%)' : '');
          panel('task', 'The task', para('Find the field output factor of the 1 × 1 cm field of a 6 MV beam, relative to 10 × 10 cm, at 10 cm depth and 100 cm from the source. You have three detectors: a 0.125 cm³ scanning chamber, an unshielded diode and a plastic scintillator. Take readings in the 10 cm, 4 cm and 1 cm fields with each. The machine, its source size and the detectors are invented for this exercise; the truth is hidden until you ask for it.'));
          panel('log', 'Mean readings, nC per 100 MU', [table('small-log', 'Mean readings, nC per 100 MU', [['Detector', 0], ['10 cm', 1], ['4 cm', 1], ['1 cm', 1], ['Readings', 1]], EXD.map(id => [detOf(id).short, f4(w[id].m10), f4(w[id].m4), f4(w[id].m1), String(EXF.reduce((n, s) => n + (ex.log[id + '|' + s] || []).length, 0))])),
            ex.setup === 'laser' ? note('Set to the lasers, the detector sits about a millimetre off the centre of the 1 cm field, by an amount you do not know.') : null]);
          panel('working', 'Working', [have ? table('small-working', 'From the readings to the output factor', [['Detector', 0], ['M(1) ÷ M(10)', 1], ['Through 4 cm', 1], ['Volume averaging', 1], ['× that', 1], ['Density (trend)', 1], ['Corrected', 1]],
            EXD.map(id => [detOf(id).short, f3(w[id].direct) + dev(w[id].direct), f3(w[id].chain) + dev(w[id].chain), f3(w[id].kvol), f3(w[id].chainVol) + dev(w[id].chainVol), f3(w[id].kpert), f3(w[id].full) + dev(w[id].full)]))
            : note('Take at least one reading with every detector in every field. Repeat them: the means are used.'),
            h('p', { class: 'small muted', html: '<b>M(1) ÷ M(10)</b>: the plain ratio of readings. <b>Through 4 cm</b>: the intermediate field method, [M(1) ÷ M(4)] of the detector × [M(4) ÷ M(10)] of the chamber. <b>Volume averaging</b>: the correction for the 1 cm field relative to the 4 cm field, from the profile and the size of the detector. <b>Density (trend)</b>: this page’s illustrative correction for the density of the detector, referred to the 4 cm field. It is not tabulated data: no published correction factors are built into this program.' })], true);
          const inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'small-answer', autocomplete: 'off' });
          inp.value = ex.ans || ''; inp.addEventListener('change', () => { ex.ans = inp.value; save(); });
          const check = () => {
            const v = parseFloat(String(inp.value).replace(',', '.')); ex.ans = inp.value; if (!have) { BL.toast('Take the readings first.'); return; }
            ex.checked = isFinite(v) ? Math.abs(v / truth - 1) <= 0.015 : null; if (isFinite(v)) outMission(v, truth);
            // each guess that is locked in gets its answer once, also a second one after Change or Predict again
            if (pred && W3.num(pred.value()) !== null && pred.state() === 'locked') { try { pred.reveal(truth); } catch (e) { /* ignore */ } }
            changed(); heard(ex.checked === true ? 'Your field output factor is within 1.5 per cent of the true value' : ex.checked === false ? 'Your field output factor is more than 1.5 per cent from the true value' : 'Enter a number for the field output factor');
          };
          panel('answer', 'Your answer', [h('div', { class: 'grid tight' }, U.field('Field output factor of the 1 cm field', inp, { id: 'small-answer' })),
            h('div', { class: 'row' }, U.button({ id: 'small-check', label: 'Check', onClick: check }), U.button({ id: 'small-reveal', label: ex.shown ? 'Hide the truth' : 'Reveal the truth', kind: 'quiet', onClick: () => { if (!have && !ex.shown) { BL.toast('Take the readings first.'); return; } ex.shown = !ex.shown; changed(); } }),
              ex.checked === true ? U.badge('within 1.5%', 'good', { id: 'small-verdict' }) : ex.checked === false ? U.badge('more than 1.5% out', 'bad', { id: 'small-verdict' }) : null),
            ex.shown ? U.callout('note', 'True field output factor: ' + fmt.fix(truth, 3) + '. The source of this machine is ' + fmt.fix(ex.fw * 10, 2) + ' mm FWHM. The percentages in the working are each result against this value.', { id: 'small-truth' }) : null]);
          story('What to notice', [
            para('The three plain ratios disagree by several percent, and none of them is the output factor. The chamber is low because its cavity is half as wide as the field: almost all of that is volume averaging, and the correction recovers most of it. The diode is low for a different reason: it over-responds to the scattered photons of the 10 cm field, so its reference reading is too high. Going through the 4 cm field with the chamber removes that. What is left for the diode is a small over-response in the 1 cm field itself, which only a correction factor for that detector can remove. The scintillator needs almost nothing, which is why it, film and the corrected results of the others are used to check one another.'),
            para('Now set the detector to the lasers instead of scanning for the centre, clear the log and measure again: every 1 cm reading falls, by an amount that depends on the detector, and no correction factor repairs it. In a real measurement you would also correct for recombination and polarity where they change with field size, wait for the diode and the scintillator to stabilise, and use the tabulated correction factors of TRS-483 for your detector models with their uncertainties.', 'small muted')]);
        } };

      // ===== 7. centring =====
      const startCen = () => ({ ox: 0.12, oy: -0.08, scans: 0, last: '' });
      function centre(axis) {
        const cen = st.cen, det = detOf(st.det), F = curMF(), m0 = detMean(det, F, 0, 0), o = axis === 'x' ? cen.oy : cen.ox, fn = x => detMean(det, F, axis === 'x' ? x : cen.ox, axis === 'x' ? cen.oy : x), jit = 0.004 * (Math.random() - 0.5);
        if (axis === 'x') cen.ox = +jit.toFixed(4); else cen.oy = +jit.toFixed(4);
        cen.scans++; cenMission(cen); cen.last = 'Scanned in ' + axis + ' with the other axis ' + fmt.fix(Math.abs(o) * 10, 2) + ' mm off: peak ' + fmt.fix(100 * fn(0) / m0, 1) + '% of the centred reading; moved to the midpoint of the two half-height points.'; changed();
      }
      const lasers = () => { const r = () => +((Math.random() < 0.5 ? -1 : 1) * (0.05 + 0.1 * Math.random())).toFixed(3); st.cen = { ox: r(), oy: r(), scans: 0, last: '' }; changed(); };
      TOPIC.centring = {
        pic: 'Scans',
        dock: () => [U.group('Field and detector', [detPick(), rows([nField('Field setting')])], { id: 'small-g-field' })],
        tools: () => [U.button({ id: 'small-scanx', label: 'Scan x and centre', title: 'Scan x and move to the centre', icon: 'trace', kind: 'primary', onClick: () => centre('x') }), U.button({ id: 'small-scany', label: 'Scan y and centre', title: 'Scan y and move to the centre', icon: 'trace', onClick: () => centre('y') }), U.button({ id: 'small-miss', label: 'Back to the lasers', title: 'Set up to the lasers again', kind: 'quiet', size: 'small', onClick: lasers })],
        open() { if (!st.cen) st.cen = startCen(); stageChart('scans', 'Scans through the detector', 'position'); },
        draw() {
          const b = beamOf(st.beam), kern = KERN[b.spec], det = detOf(st.det), F = curMF(), m0 = detMean(det, F, 0, 0), cen = st.cen || (st.cen = startCen()), c = h('div'), offs = [], xs = [], span = Math.max(1, st.field * 0.5 + 0.8), now = detMean(det, F, cen.ox, cen.oy) / m0;
          strip('reading', 'point', 'fwhm', 'kv', 'eq');
          status('Offsets from the centre of the field: x ' + fmt.fix(cen.ox * 10, 2) + ' mm, y ' + fmt.fix(cen.oy * 10, 2) + ' mm.');
          for (let i = -100; i <= 100; i++) xs.push(i / 100 * span);
          pic.set({ x: { label: 'Tank position from the centre of the field (cm)', name: 'position', unit: 'cm' }, y: { label: 'Reading, % of the centred reading', unit: '%', min: 0 }, legendAlways: true, label: 'Scans through the present detector position',
            marks: [{ x: cen.ox, label: 'detector, x', color: '--s1' }, { x: cen.oy, label: 'detector, y', color: '--ss4' }],
            series: [{ name: 'Cross-plane scan (x)', color: '--s1', pts: xs.map(x => [x, 100 * detMean(det, F, x, cen.oy) / m0]) }, { name: 'In-plane scan (y)', color: '--ss4', pts: xs.map(x => [x, 100 * detMean(det, F, cen.ox, x) / m0]), dash: [5, 3] }] });
          const ro = [T('small-tile-ox', 'Offset in x', 'mm', fmt.fix(cen.ox * 10, 2), 'from the field centre'), T('small-tile-oy', 'Offset in y', 'mm', fmt.fix(cen.oy * 10, 2), 'from the field centre'), T('small-tile-cen', 'Reading', '% of centred', fmt.fix(100 * now, 2), 'after ' + cen.scans + (cen.scans === 1 ? ' scan' : ' scans'))];
          ['small-ox', 'small-oy', 'small-cenread'].forEach((id, i) => { const v = ro[i].querySelector('.ui-tile-num'); if (v) v.id = id; });
          panel('centre', 'Centre the detector by scanning', [grid(ro), note(cen.last || 'Lasers and the light field are good to about a millimetre (typical). That is not enough here.')]);
          const loss = o => 100 * (1 - detMean(det, F, o, 0) / m0);
          panel('loss', 'This field, ' + det.short, grid([0.05, 0.1, 0.2].map(o => T('small-tile-loss' + Math.round(o * 100), 'Lost at ' + o * 10 + ' mm', '%', fmt.fix(loss(o), 2), 'off the centre in x'))));
          for (let o = 0; o <= 0.2001; o += 0.01) offs.push(o);
          const sizes = [0.5, 1, 2], col = ['--s1', '--s2', '--s3'];
          panel('error', 'What a centring error costs', [c], true);
          chart(c, { x: { label: 'Centring error (mm)', name: 'error', unit: 'mm', min: 0, max: 2 }, y: { label: 'Reading, % of the centred reading', unit: '%', min: 80, max: 101 }, legendAlways: true, label: 'Reading against centring error for three field sizes',
            marks: [{ x: 0.5, label: '0.5 mm' }, { x: 1, label: '1 mm' }],
            series: sizes.map((s, i) => { const Fs = fieldOf(kern, s, st.src, st.scd), z = detMean(det, Fs, 0, 0); return { name: s + ' cm field', color: col[i], dash: i === 1 ? [5, 3] : null, pts: offs.map(o => [o * 10, 100 * detMean(det, Fs, o, 0) / z]) }; }) });
          story('What you are looking at', [
            para('A small field has no flat top, so a detector that is not at the centre sits on a slope and reads low. The loss grows roughly with the square of the error near the centre and is far larger for a 0.5 cm field than for a 2 cm one. A detector that is large for the field loses less from a small error, only because it was already averaging over the slope. The error always lowers the reading, so an output factor measured off centre is always too small.'),
            para('The centre is found with the beam, not with lasers. Scan across the field in one direction, take the midpoint between the two half-height points as the centre and move there; then scan the other direction through that point, and repeat the first, because a scan taken off the centre of the other axis has a lower peak although its midpoint is still right. Use small steps, check at the measurement depth, and repeat after any change of collimator: the centre of a small field can move by tenths of a millimetre when the jaws or leaves are reset. The scan here is ideal: a real one adds noise, the finite step and any tilt of the tank.', 'small muted')]);
        } };

      // ===== 8. the machine-specific reference field =====
      TOPIC.msr = {
        dock: () => [U.group('The reference field', [rows([num('s', 'Equivalent square msr field, S', 'cm', 'S', 3, 12, 0.1), num('tprs', 'Measured TPR20,10(S)', '', 'tprs', 0.5, 0.85, 0.001)])], { id: 'small-g-msr' })],
        open() { stagePanes(null); },
        draw() {
          const b = beamOf(st.beam), t10 = tpr10(st.tprs, st.S), rl = lcpeRange(t10);
          tl.tpr.update({ value: t10, sub: signed(t10 - st.tprs, 4) + ' from TPR20,10(S), S ' + fmt.sig(st.S, 3) + ' cm' });
          strip('tpr', 'lcpe', 'fwhm', 'point', 'reading'); status(fieldText());
          panel('idea', 'The idea', [
            para('Reference dosimetry rests on a chamber calibrated in a 10 × 10 cm field and on beam-quality factors worked out for that field. Some machines cannot make it: a gamma stereotactic unit, a robotic-arm linac with circular collimators, a helical tomotherapy unit, a linac with a small add-on collimator. For these, TRS-483 defines a <b>machine-specific reference field</b>, <i>f</i><sub>msr</sub>: the field of that machine that is as close as it can get to the conventional one, usually its largest. The chamber is calibrated in the conventional field as always, and one extra factor carries it to the msr field.'),
            eq('D<sub>w</sub>(f<sub>msr</sub>) = M(f<sub>msr</sub>) × N<sub>D,w,Q0</sub> × k(f<sub>msr</sub>, f<sub>ref</sub>; Q<sub>msr</sub>, Q<sub>0</sub>) &nbsp;&nbsp; (TRS-483)'),
            para('<i>M</i> is the fully corrected reading in the msr field, <i>N</i><sub>D,w,Q0</sub> the calibration coefficient in the reference quality <i>Q</i><sub>0</sub> (usually cobalt-60), and the last factor accounts for the difference in the chamber’s response between the conventional reference field at <i>Q</i><sub>0</sub> and the msr field at the quality of this machine. It is tabulated for each chamber type and machine type, or built from the ordinary <i>k</i><sub>Q</sub> and a field-size factor. The msr field must not itself be small for the chamber: its edges have to be at least <i>r</i><sub>LCPE</sub> beyond the outside of the chamber. For equivalent square msr fields of 6 cm and more a Farmer-type chamber qualifies; below that a smaller reference-class chamber is used.')], true);
          // below zero the straight line of the formula has left the qualities it was made for: no range and no smallest field
          const inside = rl > 0;
          const q = [T('small-tile-t10', 'TPR20,10(10)', '', fmt.fix(t10, 4), 'converted'), T('small-tile-dt', 'Change from TPR20,10(S)', '', signed(t10 - st.tprs, 4), 'from the equation'), T('small-tile-rq', 'r LCPE at this quality', inside ? 'cm' : '', inside ? cm(rl) : '–', inside ? 'TRS-483' : 'outside the formula'), T('small-tile-farmer', 'Farmer chamber (2.4 cm) needs FWHM of', inside ? 'cm' : '', inside ? cm(smallLimit(t10, 2.4), 1) : '–', inside ? 'or more' : 'outside the formula')];
          const v = q[0].querySelector('.ui-tile-num'); if (v) v.id = 'small-tpr10';
          panel('quality', 'Beam quality of the 10 × 10 cm field the machine cannot make', [
            eq('TPR<sub>20,10</sub>(10) = [TPR<sub>20,10</sub>(S) + c (10 − S)] ÷ [1 + c (10 − S)], &nbsp; c = 16.15 × 10<sup>−3</sup> &nbsp;&nbsp; (TRS-483)'), grid(q),
            inside ? null : U.callout('warn', h('p', { html: 'These numbers are outside the formula for <i>r</i><sub>LCPE</sub>: at this beam quality it gives a value below zero. Check <i>S</i> and TPR<sub>20,10</sub>(S).' }), { id: 'small-msr-out' }),
            para('<i>k</i><sub>Q</sub> data are indexed by the quality of a 10 × 10 cm field. TPR<sub>20,10</sub> falls as the field shrinks, because less scatter reaches 20 cm depth, so the value measured in the msr field of equivalent square side <i>S</i> (cm) is converted to the value the 10 × 10 cm field would have had. <i>c</i> is quoted as (16.15 ± 0.12) × 10<sup>−3</sup>. The code of practice gives a parallel expression for %dd(10,10)<sub>x</sub> and tables of <i>S</i> for circular fields and beams without a flattening filter; those were not checked for this page and are not reproduced.', 'small muted')]);
          // a check against this program's own beam model
          const m = b.model, list = [];
          if (m && typeof m.tpr === 'function') for (const S of [4, 5, 6, 8, 10]) { const tS = m.tpr(20, S), est = tpr10(tS, S), ref = m.tpr(20, 10); if (isFinite(tS) && isFinite(ref)) list.push([String(S), fmt.fix(tS, 4), fmt.fix(est, 4), fmt.fix(ref, 4), signed((est / ref - 1) * 100, 2) + '%']); }
          panel('try', 'Try it on this program’s beam model: ' + b.name, [
            list.length ? table('small-trytable', 'TPR20,10 of the beam model at S, converted to 10 cm, and at 10 cm', [['S, cm', 1], ['TPR(S)', 1], ['Converted', 1], ['TPR(10)', 1], ['Difference', 1]], list) : note('The beam models are not loaded in this build.'),
            note('The beam model of this program is a smooth fit, not a measurement, so the difference tests the model as much as the equation. A published evaluation of the conversion should be consulted for its accuracy on real beams.')]);
          panel('chain', 'The chain of fields', [h('ol', { class: 'prose small' },
            h('li', { html: '<b>f<sub>ref</sub></b>, 10 × 10 cm: where the chamber is calibrated and where <i>k</i><sub>Q</sub> is defined.' }),
            h('li', { html: '<b>f<sub>msr</sub></b>: the reference field of this machine. Reference dosimetry is done here with an ionisation chamber.' }),
            h('li', { html: '<b>f<sub>int</sub></b> (optional), about 4 to 5 cm: the smallest field that is not small for the chamber. Hand over to a small detector here.' }),
            h('li', { html: '<b>f<sub>clin</sub></b>: the small clinical field. Field output factor Ω = ratio of readings × output correction factor.' })),
            note('On a C-arm linac that can set 10 × 10 cm, the msr field is the conventional reference field and the first step is ordinary TRS-398 or TG-51 dosimetry.')], true);
        } };

      // ===== 9. your own readings =====
      let ownPic = null;
      // the strip once there are readings: the smallest field with an output factor, and how far that is from the model. The reference chamber
      // speaks only when it is alone: the small fields are the work of the others.
      function ownStrip(R, n) {
        const rows = R.detectors.flatMap(d => d.rows.filter(r => isFinite(r.best)).map(r => ({ d: d, r: r }))), some = rows.filter(q => q.d.name !== OWN.chamber), pick = (some.length ? some : rows).sort((p, q) => p.r.s - q.r.s)[0];
        if (!pick) { strip('eq', 'kv', 'fwhm', 'point', 'reading'); return; }
        const d = pick.d, r = pick.r, own = T('small-own-of', 'Your output factor', '', fmt.fix(r.best, 3), r.s + ' cm field; model ' + fmt.fix(r.model, 3));
        lead = ''; wb.strip.set([own, T('small-own-diff', 'Best against the model', '%', signed(r.diff, 1), d.name), T('small-own-min', 'Smallest field', 'cm', String(r.s), 'reference ' + R.ref + ' cm'),
          T('small-own-dets', 'Detectors', '', String(n), OWN.rows.length + ' readings'), tl.fwhm], { lead: own });
      }
      TOPIC.own = {
        dock: () => [U.group('Your data', [synced(U.toggle({ id: 'small-ownkeep', label: 'Keep my data on this device', value: OWN.keep, check: true, hint: 'Off: forgotten when you leave the page.', onChange: v => { OWN.keep = v; ownRemember(); if (!v && BL.importer && BL.importer.forget) BL.importer.forget('small-own'); } }), () => OWN.keep), BL.importer && BL.importer.privacyNote ? BL.importer.privacyNote() : null], { id: 'small-g-data' })],
        tools: () => [U.button({ id: 'small-ownload', label: 'Load my readings', icon: 'table', kind: 'primary', onClick: () => BL.importer.open({ accept: ['table'], title: 'Your detector readings', columns: OWN_ROLES, sample: () => ownSample(st.beam),
          help: 'A table with one row per reading: the detector name, the side of the square field (cm) and the reading (any consistent unit; repeated readings are averaged). Include the reference field (10 × 10 cm) and the small fields for each detector, and the intermediate field (4 to 5 cm) if you want to daisy-chain.',
          onData: res => { if (ownIngest(res, res.keep)) changed(); else BL.toast('No usable rows were found.'); } }) }),
          U.button({ id: 'small-ownclear', label: 'Clear my data', icon: 'close', kind: 'quiet', onClick: () => { ownClear(); BL.toast('Your data was cleared.'); changed(); } })],
        open() { ownPic = null; },
        draw() {
          const b = beamOf(st.beam), names = Array.from(new Set(OWN.rows.map(r => r[0]))), fields = Array.from(new Set(OWN.rows.map(r => r[1]))).sort((a, c) => c - a);
          const R = OWN.rows.length ? ownOutput({ rows: OWN.rows, classOf: OWN.classOf, chamber: OWN.chamber, int: OWN.int, ref: OWN.ref, beam: st.beam, src: st.src, scd: st.scd }) : null, ok = !!(R && R.ok);
          st.ownR = R || undefined;
          if (ownPic !== ok) { ownPic = ok; if (ok) { stageChart('own', 'Output factor against field size', 'field'); paneSwitch('Output'); } else stagePanes(null); }
          if (ok) ownStrip(R, names.length); else strip('eq', 'kv', 'fwhm', 'point', 'reading');
          status(ok ? OWN.rows.length + ' readings loaded (' + names.length + (names.length === 1 ? ' detector' : ' detectors') + '), compared with ' + b.name + '.' : 'No readings of yours yet. ' + fieldText());
          body.appendChild(U.panel('Your readings', [note('Compare your own measured output factors with the model: the plain ratio of readings, the ratio corrected for volume averaging (from the profile of the model beam and the typical size of the detector class you choose), and the daisy-chain through an intermediate field. Nothing leaves your browser.'),
            OWN.rows.length ? null : U.callout('note', 'No readings loaded yet. “Load my readings” opens a window with a file box, a paste box and a sample you can use to try this out.', { id: 'small-ownempty' })], { id: 'small-own-panel', span: 'all' }));
          if (!R) return;
          const set = (k, v) => { OWN[k] = v; ownRemember(); changed(); };
          panel('ownmap', 'How the detectors and fields are used', [h('div', { class: 'grid tight', id: 'small-ownmap' }, names.map((n, i) => U.select({ id: 'small-own-class-' + i, label: 'Class of “' + n + '”', items: DETS.map(d => [d.id, d.name]), value: OWN.classOf[n] || guessDet(n), onChange: v => { OWN.classOf[n] = v; ownRemember(); changed(); } })),
            U.select({ id: 'small-own-chamber', label: 'Reference chamber for the daisy-chain', items: [['', 'None']].concat(names.map(n => [n, n])), value: OWN.chamber, onChange: v => set('chamber', v) }),
            U.select({ id: 'small-own-ref', label: 'Reference field', items: fields.map(x => [x, x + ' cm']), value: OWN.ref, numeric: true, onChange: v => set('ref', v) }),
            U.select({ id: 'small-own-int', label: 'Intermediate field', items: fields.map(x => [x, x + ' cm']), value: OWN.int, numeric: true, onChange: v => set('int', v) })),
            h('p', { class: 'ui-hint', text: 'Model beam: ' + b.name + ' (change it in the set-up). Source ' + fmt.fix(st.src * 10, 1) + ' mm FWHM, ' + st.scd + ' cm from the source to the collimator.' })], true);
          if (R.warnings.length) body.appendChild(h('div', { class: 'stack span-all', id: 'small-ownwarn' }, R.warnings.slice(0, 8).map(w => U.callout('warn', w))));
          if (!ok) { body.appendChild(h('div', { class: 'span-all' }, U.callout('bad', R.error, { id: 'small-ownerr' }))); return; }
          // the model at every field that was read, by whichever detector; no two detectors of the chart share colour, marker and dash
          const MAXDET = 6, colours = ['--ss4', '--s3', '--s2'], marks = ['circle', 'square', 'triangle', 'diamond'], at = new Map();
          for (const d of R.detectors) for (const r of d.rows) at.set(r.s, r.model);
          const series = [{ name: b.name + ' (model)', color: '--s1', pts: Array.from(at).sort((p, q) => p[0] - q[0]) }];
          R.detectors.slice(0, MAXDET).forEach((d, i) => series.push({ name: d.name, color: colours[i % 3], dash: i < 3 ? [5, 4] : [2, 3], markers: marks[i % 4], pts: d.rows.filter(r => isFinite(r.best)).map(r => [r.s, r.best]).sort((p, q) => p[0] - q[0]) }));
          pic.set({ x: { label: 'Field side (cm)', name: 'field', unit: 'cm', min: 0 }, y: { label: 'Field output factor, relative to ' + R.ref + ' cm', min: 0 }, series: series, legendAlways: true, label: 'Output factors from your readings against the model' });
          const f3 = x => (isFinite(x) ? fmt.fix(x, 3) : '–'), trows = [];
          for (const d of R.detectors) for (const r of d.rows) trows.push([d.name, String(r.s), String(r.n), fmt.sig(r.mean, 4), f3(r.direct), f3(r.directVol), f3(r.chain), f3(r.chainVol), f3(r.model), isFinite(r.diff) ? signed(r.diff, 1) : '–', isFinite(r.u) ? fmt.fix(r.u, 2) : '–']);
          panel('ownresult', 'Field output factors from your readings', [R.detectors.length > MAXDET ? note('The chart shows the first ' + MAXDET + ' of ' + R.detectors.length + ' detectors. The table has them all.', 'small-own-more') : null, table('small-owntable', 'Field output factors from your readings', [['Detector', 0], ['Field (cm)', 1], ['n', 1], ['Mean reading', 1], ['M(s) ÷ M(ref)', 1], ['× k_vol', 1], ['Daisy-chain', 1], ['× k_vol', 1], ['Model', 1], ['Best vs model (%)', 1], ['u (%)', 1]], trows),
            note('Direct: the plain ratio of readings, then corrected for volume averaging, k_vol = (dose on the axis ÷ mean dose over the detector) for the field relative to the reference field. Daisy-chain: [M(s) ÷ M(intermediate)] of the detector × [M(intermediate) ÷ M(reference)] of the chamber, corrected for volume averaging relative to the intermediate field. “Best” uses the daisy-chain for fields smaller than the intermediate field when it is available, otherwise the direct ratio. u is the type A uncertainty (one standard deviation of the mean, k = 1) from your repeated readings; it is blank when each reading was taken once. Assumes the readings are linear in dose, corrected for temperature, pressure, polarity and recombination, and that the detector sat on the beam axis. The density and energy correction of a real detector is not applied: a real correction factor comes from TRS-483 or from your own Monte Carlo or film measurements.')], true);
        } };

      // ----- the dock: the topic's own controls first, then what every topic shares
      function shared(t) {
        const info = h('p', { class: 'ui-hint', id: 'small-beaminfo' });
        dockSync.push(() => { const b = beamOf(st.beam), mc = b.model && BL.machines && BL.machines.forBeam ? BL.machines.forBeam(b.id) : null; info.textContent = (mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) + '. ' : '') + (isFinite(b.tpr) ? 'TPR20,10 ' + fmt.fix(b.tpr, 3) + '. ' : '') + (b.model && b.model.matched ? b.model.matched : ''); });
        const probe = [seg('plane', 'Scan plane at 10 cm depth', [['cross', 'Crossline'], ['inline', 'Inline']], 'plane')];
        // on the centring page the scans place the detector, so it has no slider there
        if (t !== 'centring') probe.push(synced(U.slider({ id: 'small-probe', label: 'Detector position', unit: 'cm', min: -2, max: 2, step: 0.01, value: st.probe, onChange: v => { st.probe = v; save(); REFRESH(); } }), () => st.probe));
        const list = [U.group('Machine and beam', [synced(U.select({ id: 'small-mbeam', label: 'Photon beam', items: machGroups(beamList()), value: beamOf(st.beam).id, onChange: v => { st.beam = v; changed(); } }), () => beamOf(st.beam).id), info], { id: 'small-g-beam' }), U.group('Profile probe', probe, { id: 'small-g-probe' })];
        // where the topic has no field of its own, the field of the picture is here
        if (t === 'output' || t === 'msr' || t === 'own') list.push(U.group('Field and detector in the picture', [detPick(), rows([nField('Field setting'), nSrc(), nScd()])], { id: 'small-g-field', collapsible: true, open: false }));
        if (t !== 'own') list.push(U.group('Your own readings', [h('p', { class: 'ui-hint', text: 'Output factors from your own detector readings, with volume-averaging correction and daisy-chaining, are on the “My readings” page.' }), U.button({ id: 'small-goown', label: 'Open the page', icon: 'arrow-right', size: 'small', onClick: () => topics.set('own', true) })], { id: 'small-g-own', collapsible: true, open: false }));
        return list;
      }
      // a change of a control: the pictures, the read-outs and the panels; the dock stays as it is and follows the state
      function update() {
        if (swOn) stopSweep();
        keepFocus(() => { for (const fn of dockSync) fn(); dropCharts(); BL.clear(body); live = null; TOPIC[st.tab].draw(); REFRESH(); });
      }
      function show(t) {
        st.tab = t; save();
        if (built !== t) {
          if (off) { const g = off; off = null; g(); }
          built = t; dockSync.length = 0; sceneKey = ''; wb.clearOwn(); wb.words(null); wb.predictSlot(null); wb.status(null); BL.clear(wb.rail);
          const o = TOPIC[t];
          for (const g of o.dock()) wb.rail.appendChild(g);
          for (const g of shared(t)) wb.rail.appendChild(g);
          for (const b of o.tools ? o.tools() : []) wb.own(b);
          off = o.open() || null; paneSwitch(o.pic); W3.hint(wb, 'small-try', TRY[t]);
        }
        update();
      }
      const topics = U.tabs({ id: 'small-tab', items: TABS, value: TOPIC[st.tab] ? st.tab : 'lcpe', label: 'Small-field topics', panel: body, hash: t => 'small-' + t, onChange: show });
      wb.topics(topics);
      // the set-ups: applied when picked or first opened; on going back the trainee's values stay and only the topic follows the address
      if (known) { wb.setup(arg, () => Object.assign(st, PRESET[arg])); st.tab = PRESET[arg].tab; }
      if (!TOPIC[st.tab]) st.tab = 'lcpe';
      topics.set(st.tab);
      show(st.tab);
      const offTier = U.onTier ? U.onTier(() => { if (alive && st.tab === 'output' && st.ex && !taken(st.ex)) update(); }) : null;
      this._off = () => { alive = false; if (offTier) offTier(); if (off) { const g = off; off = null; g(); } if (headRO) headRO.disconnect(); dropCharts(); dropStage(); REFRESH = null; };
    },
    leave() { if (this._off) { this._off(); this._off = null; } },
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
