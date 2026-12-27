/* Beamline Lab kilovoltage: superficial and orthovoltage x-ray therapy physics, from the tube to the dose in the patient.
 * BL.kv holds the pure functions (spectrum, filter, transmission, hvl, meanEnergy, ...) and the Monte Carlo helpers;
 * the page is BL.views.kv. Energies are in keV, tube potentials in kV, filters and absorbers in mm, distances in cm.
 *
 * Where the numbers come from:
 *   attenuation and energy absorption   the NIST tables already in the engine (aluminium, copper, lead, tungsten, air,
 *                                       water, bone) and, for tin, beryllium and skeletal muscle, the NIST pages read
 *                                       on 1 December 2026 (physics.nist.gov/PhysRefData/XrayMassCoef);
 *   the spectrum                        a model derived here: Kramers' thin-target cross-section, the engine's own
 *                                       stopping power and range of electrons in tungsten, and attenuation of each
 *                                       photon along its way out of the anode. K lines are approximate;
 *   dose in water                       the program's Monte Carlo engine, run with electrons stopped where they are made;
 *   published values                    only those marked READ in the project's notes, with their citations. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // missions, predictions and the first-screen hint. Every call is guarded, so the page works without the framework.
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
        // with no guess locked in (Change was pressed, or none was made yet) the next one gets an answer again
        let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; } if (g === null) { shown = false; return; }
        if (shown) return;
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

  const EMIN = 10;        // keV. The tables start here; softer photons are left out
  const DETOUR = 0.5;     // assumed: depth an electron has reached in the anode, as a share of the path it has travelled
  /* The beam of the engine is a strip, an applicator is round. Width of the strip over the diameter, by photon energy (keV,
   * rows) and diameter (cm, columns): the width whose largest error in dose, against the circle, at 0 to 5 cm depth is
   * smallest. From runs of the engine in three dimensions, tools/strip_square.mjs page:<energy> (BM-GEOM-001). Outside the
   * table the nearest row or column is used. */
  const STRIP_D = [1, 1.5, 2, 3, 4, 5, 7, 10, 14, 20], STRIP_E = [20, 30, 40, 50, 60, 80, 100, 150, 200], STRIP_K = [
    [0.466, 0.502, 0.539, 0.587, 0.628, 0.669, 0.720, 0.769, 0.816, 0.866],
    [0.382, 0.424, 0.458, 0.509, 0.546, 0.578, 0.628, 0.677, 0.718, 0.762],
    [0.349, 0.381, 0.410, 0.459, 0.493, 0.522, 0.567, 0.619, 0.667, 0.713],
    [0.318, 0.351, 0.376, 0.419, 0.455, 0.484, 0.529, 0.580, 0.629, 0.682],
    [0.305, 0.331, 0.357, 0.401, 0.436, 0.461, 0.506, 0.557, 0.608, 0.660],
    [0.301, 0.326, 0.348, 0.385, 0.415, 0.440, 0.482, 0.531, 0.580, 0.632],
    [0.308, 0.332, 0.353, 0.385, 0.414, 0.438, 0.475, 0.521, 0.567, 0.618],
    [0.320, 0.343, 0.361, 0.394, 0.420, 0.441, 0.475, 0.515, 0.554, 0.599],
    [0.327, 0.353, 0.376, 0.407, 0.432, 0.447, 0.476, 0.508, 0.548, 0.594]
  ];
  const RE2 = 2.8179403262e-13 * 2.8179403262e-13, NA = 6.02214076e23;
  // Tungsten K shell. Edge from the NIST table in the engine. Line energies, relative intensities and the
  // fluorescence yield are typical handbook values, rounded: treat the lines as approximate.
  const WK = { edge: 69.525, yield: 0.95, lines: [[57.98, 58], [59.32, 100], [67.2, 33], [69.1, 8]] };

  // "MeV cm2/g" pairs from the NIST X-ray mass attenuation tables, 10 to 500 keV, read on 1 December 2026:
  // tin (element table, Z = 50), beryllium (Z = 4) and "Muscle, Skeletal" (ICRU 44). Densities are typical values.
  // Between these energies the engine reads them like its own tables (tableMaterial, D-20): the scattering of muscle comes
  // from its composition (NIST, mass shares), that of tin and beryllium from their own coherent (coh) and incoherent (inc)
  // cross-sections, NIST XCOM, read on 23 December 2026.
  const EXTRA = {
    tin: { name: 'Tin', rho: 7.31, cubicAboveEdge: true,
      mu: '0.01 138.4;0.015 46.64;0.02 21.46;0.0292001 7.76;0.0292001 43.6;0.03 41.21;0.04 19.42;0.05 10.7;0.06 6.564;0.08 3.029;0.1 1.676;0.15 0.6091;0.2 0.326;0.3 0.1639;0.4 0.1156;0.5 0.09374',
      en: '0.01 132.7;0.015 44.13;0.02 19.9;0.0292001 6.876;0.0292001 15.14;0.03 14.9;0.04 9.835;0.05 6.314;0.06 4.211;0.08 2.101;0.1 1.189;0.15 0.4119;0.2 0.199;0.3 0.08179;0.4 0.05138;0.5 0.0398',
      coh: '0.01 2.647;0.015 1.744;0.02 1.227;0.0292001 0.7193;0.03 0.6914;0.04 0.4513;0.05 0.3199;0.06 0.2378;0.08 0.1456;0.1 0.09862;0.15 0.0479;0.2 0.02827;0.3 0.01315;0.4 0.007564;0.5 0.004906',
      inc: '0.01 0.06067;0.015 0.07731;0.02 0.08807;0.0292001 0.1001;0.03 0.1009;0.04 0.1077;0.05 0.1113;0.06 0.1129;0.08 0.1132;0.1 0.1115;0.15 0.1049;0.2 0.09821;0.3 0.0872;0.4 0.07888;0.5 0.07244' },
    beryllium: { name: 'Beryllium', rho: 1.848,
      mu: '0.01 0.6466;0.015 0.307;0.02 0.2251;0.03 0.1792;0.04 0.164;0.05 0.1554;0.06 0.1493;0.08 0.1401;0.1 0.1328;0.15 0.119;0.2 0.1089;0.3 0.09463;0.4 0.08471;0.5 0.07739',
      en: '0.01 0.4255;0.015 0.1143;0.02 0.0478;0.03 0.01898;0.04 0.01438;0.05 0.01401;0.06 0.01468;0.08 0.01658;0.1 0.01836;0.15 0.02157;0.2 0.02353;0.3 0.02548;0.4 0.0262;0.5 0.02639',
      coh: '0.01 0.09749;0.015 0.0558;0.02 0.03538;0.03 0.0177;0.04 0.01054;0.05 0.006956;0.06 0.00492;0.08 0.002823;0.1 0.001824;0.15 0.0008186;0.2 0.0004621;0.3 0.0002059;0.4 0.0001159;0.5 0.00007424',
      inc: '0.01 0.1262;0.015 0.1411;0.02 0.1477;0.03 0.1508;0.04 0.1493;0.05 0.1465;0.06 0.1433;0.08 0.1369;0.1 0.1308;0.15 0.1181;0.2 0.1085;0.3 0.09442;0.4 0.0846;0.5 0.07731' },
    muscle: { name: 'Muscle', rho: 1.05, comp: { 1: 0.102, 6: 0.143, 7: 0.034, 8: 0.71, 11: 0.001, 15: 0.002, 16: 0.003, 17: 0.001, 19: 0.004 },
      mu: '0.01 5.356;0.015 1.693;0.02 0.8205;0.03 0.3783;0.04 0.2685;0.05 0.2262;0.06 0.2048;0.08 0.1823;0.1 0.1693;0.15 0.1492;0.2 0.1358;0.3 0.1176;0.4 0.1052;0.5 0.09598',
      en: '0.01 4.964;0.015 1.396;0.02 0.5638;0.03 0.161;0.04 0.07192;0.05 0.04349;0.06 0.03258;0.08 0.02615;0.1 0.02544;0.15 0.02745;0.2 0.02942;0.3 0.03164;0.4 0.03249;0.5 0.03269' },
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cache = {};
  // A material by key: { name, rho (g/cm3), mu(E keV) and en(E keV) in cm2/g, eng (the engine's record, if it has one) }
  function mat(key) {
    if (cache[key]) return cache[key];
    const B = BL.B;
    let m;
    if (EXTRA[key]) {
      const d = EXTRA[key], t = B.tableMaterial(d);
      m = { key: key, name: d.name, rho: d.rho, mu: E => t.muRho(E / 1000), en: E => t.muEn(E / 1000), eng: null };
    } else {
      const e = B.MATS[BL.ID[key]];
      if (!e || !e.muRho) throw new Error('Kilovoltage: no attenuation table for ' + key);
      m = { key: key, name: e.name, rho: e.rho, mu: E => e.muRho(E / 1000), en: e.muEn ? (E => e.muEn(E / 1000)) : null, eng: e };
    }
    return (cache[key] = m);
  }

  // ---------- the spectrum ----------
  /* Photons per keV leaving the anode towards the patient, in relative units per electron.
   * At each depth an electron of kinetic energy T radiates with Kramers' cross-section, 1/(beta2 E) for E below T;
   * it loses energy at the engine's total stopping power for tungsten; and a photon made after the electron has
   * travelled a path s leaves through DETOUR * s * cot(anode angle) of tungsten. K lines: bremsstrahlung above the
   * K edge that heads into the anode is absorbed there, the K shell takes the share given by the edge jump, and the
   * fluorescence that comes back out towards the patient is attenuated on its way. Direct K ionisation by the
   * electrons is left out; this approximation does not establish a lower bound on real line intensities.
   * o: { kvp, angle (degrees, 30), dE (keV, 0.5), lines (true), detour } */
  function spectrum(o) {
    o = o || {};
    const B = BL.B, kvp = clamp(+o.kvp || 100, 15, 400), ang = clamp(o.angle === undefined ? 30 : +o.angle, 5, 60) * Math.PI / 180;
    const cot = 1 / Math.tan(ang), sin = Math.sin(ang), kap = o.detour === undefined ? DETOUR : +o.detour;
    const W = mat('tungsten'), em = W.eng;
    const nc = Math.max(4, Math.round((kvp - EMIN) / (o.dE || 0.5))), dE = (kvp - EMIN) / nc;
    const G = new Float64Array(nc + 1), D = new Float64Array(nc + 1);
    const R0 = B.tab(em.range, kvp / 1000) * W.rho;
    for (let j = 0; j <= nc; j++) {
      const T = EMIN + j * dE, g = 1 + T / 511, b2 = 1 - 1 / (g * g);
      G[j] = 1 / (b2 * (B.tab(em.sColE, T / 1000) + B.tab(em.sRad, T / 1000)));
      D[j] = kap * Math.max(0, R0 - B.tab(em.range, T / 1000) * W.rho);            // g/cm2 below the surface, along the beam
    }
    const E = [], w = [], gen = [];
    for (let i = 0; i < nc; i++) {
      const Ei = EMIN + (i + 0.5) * dE, a = W.mu(Ei) * cot;
      const g0 = 0.5 * (G[i] + G[i + 1]), d0 = 0.5 * (D[i] + D[i + 1]);
      let sg = 0.25 * dE * (g0 + G[i + 1]), so = 0.25 * dE * (g0 * Math.exp(-a * d0) + G[i + 1] * Math.exp(-a * D[i + 1]));
      for (let j = i + 1; j < nc; j++) {
        sg += 0.5 * dE * (G[j] + G[j + 1]);
        so += 0.5 * dE * (G[j] * Math.exp(-a * D[j]) + G[j + 1] * Math.exp(-a * D[j + 1]));
      }
      E.push(Ei); w.push(so / Ei * dE); gen.push(sg / Ei * dE);
    }
    const s = { kvp: kvp, angle: ang * 180 / Math.PI, dE: dE, nc: nc, E: E, w: w, kLines: 0 };
    if (o.lines !== false && kvp > WK.edge) {
      const jump = W.mu(WK.edge) / W.mu(WK.edge - 1e-4), pK = 1 - 1 / jump;
      let fsum = 0; for (const l of WK.lines) fsum += l[1];
      for (const l of WK.lines) {
        const mo = W.mu(l[0]);
        let n = 0;
        for (let i = 0; i < nc; i++) {
          if (E[i] <= WK.edge) continue;
          const r = mo / (W.mu(E[i]) * sin);
          n += gen[i] * Math.log(1 + r) / r;                     // escape, averaged over the directions into the anode
        }
        const wl = 0.5 * pK * WK.yield * (l[1] / fsum) * n;
        E.push(l[0]); w.push(wl); s.kLines += wl;
      }
    }
    return s;
  }
  const mono = E => ({ kvp: E, dE: 0, nc: 0, E: [E], w: [1], kLines: 0 });
  function filter(spec, key, mm) {
    if (!(mm > 0)) return spec;
    const m = mat(key), t = m.rho * mm / 10;
    return Object.assign({}, spec, { w: spec.w.map((v, i) => v * Math.exp(-m.mu(spec.E[i]) * t)) });
  }
  /* K fluorescence of a filter layer, going downstream: a photon above the layer's K edge is absorbed at depth x with
   * density mu_a exp(-mu_a x); the K share of that absorption (1 - 1/edge jump) re-emits a K x-ray with the fluorescence
   * yield, half of them forward, and these are attenuated by the rest of the layer, exp(-mu_line (t - x)). Normal
   * incidence only, so it is a rough estimate. Only tin has a line (about 25 keV) above the table minimum. */
  const KFILT = { tin: { edge: 29.2001, yield: 0.86, line: 25.3 } };
  function fluorLine(spec, key, mm) {
    const k = KFILT[key]; if (!k || !(mm > 0)) return 0;
    const m = mat(key), t = m.rho * mm / 10, jump = m.mu(k.edge + 1e-3) / m.mu(k.edge - 1e-3), pK = 1 - 1 / jump, ml = m.mu(k.line) * m.rho;
    let n = 0;
    for (let i = 0; i < spec.E.length; i++) {
      if (spec.E[i] <= k.edge) continue;
      const ma = m.mu(spec.E[i]) * m.rho, f = Math.abs(ma - ml) < 1e-9 ? t * Math.exp(-ml * t) : (Math.exp(-ml * t) - Math.exp(-ma * t)) / (ma - ml);
      n += spec.w[i] * ma * f;
    }
    return 0.5 * pK * k.yield * n;
  }
  // The beam as built: o as for spectrum(), plus be, al0 (inherent, mm), sn, cu, al (added, mm), air (cm), rev (true:
  // the layers in the wrong order, aluminium first and tin last). Returns { tube: after the inherent filtration,
  // beam: after everything, fluor: share of the beam's photons that are tin K x-rays }.
  function build(o) {
    let s = spectrum(o);
    s = filter(filter(s, 'beryllium', +o.be || 0), 'aluminium', +o.al0 || 0);
    const layers = o.rev ? [['aluminium', +o.al || 0], ['copper', +o.cu || 0], ['tin', +o.sn || 0]] : [['tin', +o.sn || 0], ['copper', +o.cu || 0], ['aluminium', +o.al || 0]];
    let b = s, idx = -1;
    for (const L of layers) {
      const wl = fluorLine(b, L[0], L[1]);
      b = filter(b, L[0], L[1]);
      if (wl > 0) { b = Object.assign({}, b, { E: b.E.concat([KFILT.tin.line]), w: b.w.concat([wl]) }); idx = b.E.length - 1; }
    }
    if (o.air > 0) b = filter(b, 'air', o.air * 10);
    let tot = 0; for (let i = 0; i < b.w.length; i++) tot += b.w[i];
    return { tube: s, beam: b, fluor: idx >= 0 && tot ? b.w[idx] / tot : 0 };
  }
  // sum of w * E * (mu_en/rho) of a medium: collision kerma in that medium per unit of the spectrum's scale
  function kerma(spec, key) {
    const m = mat(key || 'air');
    let s = 0;
    for (let i = 0; i < spec.E.length; i++) s += spec.w[i] * spec.E[i] * m.en(spec.E[i]);
    return s;
  }
  // Narrow-beam transmission of air kerma through mm of a material
  function transmission(spec, key, mm) { return kerma(filter(spec, key, mm), 'air') / kerma(spec, 'air'); }
  // First and second half-value layers (mm) and the homogeneity coefficient, narrow beam, air-kerma weighted
  function hvl(spec, key) {
    const m = mat(key || 'aluminium'), air = mat('air'), n = spec.E.length, a = new Float64Array(n), b = new Float64Array(n);
    let k0 = 0;
    for (let i = 0; i < n; i++) { a[i] = spec.w[i] * spec.E[i] * air.en(spec.E[i]); b[i] = m.mu(spec.E[i]) * m.rho / 10; k0 += a[i]; }
    const T = t => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * Math.exp(-b[i] * t); return s / k0; };
    const solve = f => { let lo = 0, hi = 0.01; while (T(hi) > f && hi < 1e5) hi *= 2; for (let k = 0; k < 70; k++) { const mid = 0.5 * (lo + hi); if (T(mid) > f) lo = mid; else hi = mid; } return 0.5 * (lo + hi); };
    const h1 = solve(0.5), q = solve(0.25);
    return { hvl1: h1, hvl2: q - h1, hc: h1 / (q - h1), material: m.key };
  }

  // width (cm) of the strip that stands for a round field of this diameter, for the mean photon energy of the spectrum
  function stripWidth(diam, spec) {
    const place = (xs, x) => { let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++; return [i, Math.min(1, Math.max(0, Math.log(x / xs[i]) / Math.log(xs[i + 1] / xs[i])))]; };
    const [i, a] = place(STRIP_E, meanEnergy(spec)), [j, b] = place(STRIP_D, diam), row = k => STRIP_K[k][j] * (1 - b) + STRIP_K[k][j + 1] * b;
    return diam * (row(i) * (1 - a) + row(i + 1) * a);
  }

  function meanEnergy(spec) {
    let a = 0, b = 0;
    for (let i = 0; i < spec.E.length; i++) { a += spec.w[i] * spec.E[i]; b += spec.w[i]; }
    return a / b;
  }
  // Energy of the single-energy beam with the same first half-value layer (for aluminium or copper: no edges above 10 keV)
  function effectiveEnergy(spec, key, hv) {
    const m = mat(key || 'aluminium'), target = Math.LN2 / (hv || hvl(spec, key).hvl1);
    let lo = Math.log(EMIN), hi = Math.log(3000);
    if (m.mu(EMIN) * m.rho / 10 < target) return EMIN;
    for (let k = 0; k < 60; k++) { const mid = 0.5 * (lo + hi); if (m.mu(Math.exp(mid)) * m.rho / 10 > target) lo = mid; else hi = mid; }
    return Math.exp(0.5 * (lo + hi));
  }
  // Ratio of mass energy-absorption coefficients of two media, averaged over the energy fluence of a spectrum
  const enRatio = (spec, a, b) => kerma(spec, a) / kerma(spec, b);
  // Added aluminium (mm) that gives a wanted first half-value layer in aluminium, other settings fixed
  function matchAl(o, target) {
    const f = al => hvl(build(Object.assign({}, o, { al: al })).beam, 'aluminium').hvl1;
    let lo = 0, hi = 0.5;
    if (f(0) >= target) return 0;
    while (f(hi) < target && hi < 60) hi *= 2;
    for (let k = 0; k < 40; k++) { const mid = 0.5 * (lo + hi); if (f(mid) < target) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  }
  const invSquare = (ssd, gap) => (ssd / (ssd + gap)) * (ssd / (ssd + gap));

  // ---------- the half-value layer measurement ----------
  // Share of singly scattered photons reaching a chamber a distance dist behind a thin absorber, from a beam of
  // diameter diam at the absorber, per unit of (Compton coefficient x thickness). Thomson angular shape.
  function scatterGeometry(diam, dist) {
    const th = Math.atan(0.5 * diam / dist), c = Math.cos(th), s = Math.sin(th);
    return 0.375 * (-Math.log(c) + 0.5 * s * s);
  }
  // Chamber reading relative to no absorber: primary transmission times (1 + single scatter). geom = 0 is ideal narrow beam.
  function reading(spec, key, mm, geom) {
    const m = mat(key), air = mat('air'), ne = NA * (m.eng ? m.eng.zOverA : 0.45), B = BL.B;
    let k0 = 0, k = 0;
    for (let i = 0; i < spec.E.length; i++) {
      const E = spec.E[i], a = spec.w[i] * E * air.en(E), t = m.rho * mm / 10;
      k0 += a; k += a * Math.exp(-m.mu(E) * t) * (1 + (geom || 0) * B.kleinNishina(E / 1000) * ne * t);
    }
    return k / k0;
  }
  // Half-value layer from a set of measured points [[mm, reading], ...]: log-linear interpolation across one half
  function hvlFromPoints(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0]);
    if (!p.length || p[0][0] !== 0) return NaN;
    const half = p[0][1] / 2;
    for (let i = 1; i < p.length; i++) if (p[i][1] <= half && p[i - 1][1] > half) {
      const f = Math.log(p[i - 1][1] / half) / Math.log(p[i - 1][1] / p[i][1]);
      return p[i - 1][0] + f * (p[i][0] - p[i - 1][0]);
    }
    return NaN;
  }

  // What a measured half-value layer (est) says beside the true one. step: how far the same thicknesses put it from the truth with no scatter
  // and no noise, as a share: the log curve bends, so a straight line across a wide gap always reads too high. What is left over is scatter.
  function hvlVerdict(est, truth, step, finest) {
    const off = est / truth - 1;
    if (Math.abs(off) < 0.03) return 'Within 3% of the narrow-beam value: the geometry is adequate for an HVL.';
    if (off < 0) return 'Lower than the true value: start again and take the readings once more.';
    const thick = step > 0.2 * off, scat = off - step > 0.2 * off;
    const why = 'Scattered photons from the absorber reach the chamber, so the beam looks harder than it is. Narrow the beam or move the chamber away from the absorber.';
    const gap = 'The sheets around the half-value reading are too thick. The curve bends, and a straight line between two far points crosses one half too late. ' + (finest || 'Start again and use thinner sheets there.');
    return thick && scat ? 'Too high, for two reasons. ' + why + ' ' + gap : 'Too high. ' + (thick ? gap : why);
  }

  // ---------- Monte Carlo: dose in water ----------
  // Klein-Nishina cross-sections per electron (cm2) by direct integration: total and energy transfer
  function kleinNishina(E) {
    const k = E / 511, e0 = 1 / (1 + 2 * k), n = 400, de = (1 - e0) / n;
    let s = 0, st = 0;
    for (let i = 0; i <= n; i++) {
      const e = e0 + i * de, t = (1 - e) / (k * e), f = (1 / e + e - t * (2 - t)) * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2);
      s += f; st += f * (1 - e);
    }
    const c = Math.PI * RE2 / k * de / 3;
    return { total: s * c, transfer: st * c };
  }
  /* Before 14 Dec 2026 the engine treated everything that was not Compton scattering as absorption, so coherent
   * (Rayleigh) scattering deposited the photon's whole energy where it happened, which inflated the local dose at
   * 30 to 60 keV in water by 30 to 45%. The engine now samples coherent scattering (approximate angles, no energy
   * transfer), but the default runs on this page still use a water table rebuilt without it:
   * photoelectric absorption = NIST mu_en/rho - Klein-Nishina energy transfer, total = that + Klein-Nishina. The
   * tables are swapped in only while this page's own histories run, and put back at once; the engine is unchanged.
   * (Since 14 Dec 2026 the engine samples coherent scattering itself, from a share pR of its own total. The swapped
   * tables already leave coherent out of the total, so pR is swapped to zero with them; the 'off' runs are as before.) */
  function waterTable() {
    const B = BL.B, e = B.MATS[BL.ID.water], n = B.EGRID.length;
    if (!e || !(e.mu instanceof Float64Array) || !(e.pC instanceof Float64Array) || e.mu.length !== n || e.pC.length !== n || !e.muEn || !e.zOverA) return null;
    const ne = NA * e.zOverA, mu = new Float64Array(n), pC = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const E = Math.max(B.EGRID[i], 0.01);
      if (E > 0.6) { mu[i] = e.mu[i]; pC[i] = e.pC[i]; continue; }
      const kn = kleinNishina(E * 1000), c = kn.total * ne, pe = Math.max(0, e.muEn(E) - kn.transfer * ne);
      mu[i] = (c + pe) * e.rho; pC[i] = c / (c + pe);
    }
    return { mu: mu, pC: pC };
  }
  function swapped(job, fn) {
    if (!job.tab) return fn();
    const e = BL.B.MATS[BL.ID.water], mu0 = e.mu, pC0 = e.pC, pR0 = e.pR;
    e.mu = job.tab.mu; e.pC = job.tab.pC; if (pR0) e.pR = new Float64Array(pR0.length);
    try { return fn(); } finally { e.mu = mu0; e.pC = pC0; e.pR = pR0; }
  }
  /* A job: a water phantom from the surface down, a point source at the SSD, the beam as a strip as wide as
   * stripWidth says for the applicator diameter. o: { spec, diam, ssd, depth (12), margin (8), h (0.1), coherent ('off' | 'engine'),
   * strip (cm, overrides diam), slab (cm: water only this deep, the rest vacuum, to test the normalisation) } */
  function mcJob(o) {
    const B = BL.B, hh = o.h || 0.1, wid = o.strip || stripWidth(o.diam, o.spec), margin = o.margin === undefined ? 8 : o.margin;
    const nx = Math.max(4, Math.round((o.depth || 12) / hh)), ny = Math.max(4, Math.round((wid + 2 * margin) / hh)), yc = ny * hh / 2;
    const W = B.createWorld(nx, ny, hh, {});
    const water = BL.ID.water, e = B.MATS[water];
    W.mat.fill(water);
    if (o.slab) { const k = Math.round(o.slab / hh); for (let iy = 0; iy < ny; iy++) for (let ix = k; ix < nx; ix++) W.mat[iy * nx + ix] = 0; }
    W.ecut = 1;                                               // MeV: every electron stops where it is made (dose = kerma)
    W.pt = { x: -o.ssd, y: yc, ref: o.ssd };
    // the spectrum as at most about 130 lines
    const sp = o.spec, grp = Math.max(1, Math.ceil(sp.nc / 120)), lines = [];
    for (let i = 0; i < sp.nc; i += grp) {
      let a = 0, b = 0;
      for (let j = i; j < Math.min(sp.nc, i + grp); j++) { a += sp.w[j]; b += sp.w[j] * sp.E[j]; }
      if (a > 0) lines.push([b / a / 1000, a, 0]);
    }
    for (let i = sp.nc; i < sp.E.length; i++) if (sp.w[i] > 0) lines.push([sp.E[i] / 1000, sp.w[i], 0]);
    let tot = 0; for (const l of lines) tot += l[1];
    const job = { o: o, W: W, h: hh, nx: nx, ny: ny, wid: wid, ssd: o.ssd, nb: 0, bn: 500, tab: o.coherent === 'engine' ? null : waterTable(),
      beam: { q: 0, lines: lines, x: 1e-7, y: yc, width: wid, pt: { x: -o.ssd, y: yc } } };
    job.plain = !job.tab;
    const half = Math.max(hh, 0.25 * wid);
    job.r0 = Math.max(0, Math.floor((yc - half) / hh + 1e-9)); job.r1 = Math.min(ny - 1, Math.ceil((yc + half) / hh - 1e-9) - 1);
    job.s1 = new Float64Array(nx); job.s2 = new Float64Array(nx); job.prev = new Float64Array(nx);
    // primary dose per history and per gram, cell by cell and at the surface, from the tables the transport uses
    const mu = job.tab ? job.tab.mu : e.mu, pC = job.tab ? job.tab.pC : e.pC, pR = job.tab ? null : e.pR;   // swapped tables carry no coherent share
    const prim = new Float64Array(nx), pt = new Float64Array(nx);
    let p0 = 0;
    for (const l of lines) {
      const E = l[0], m = B.tab(mu, E), c = B.tab(pC, E), kn = kleinNishina(E * 1000);
      const dep = l[1] / tot * E * (m / e.rho) * (1 - c - (pR ? B.tab(pR, E) : 0) + c * kn.transfer / kn.total) / wid;   // photoelectric + Compton transfer; coherent deposits nothing
      p0 += dep;
      for (let ix = 0; ix < nx; ix++) {
        const z1 = ix * hh, z2 = z1 + hh, zm = z1 + 0.5 * hh, g = (o.ssd / (o.ssd + zm)) * (o.ssd / (o.ssd + zm));
        prim[ix] += dep * g * (Math.exp(-m * z1) - Math.exp(-m * z2)) / (m * hh);
        pt[ix] += dep * g * Math.exp(-m * zm);
      }
    }
    job.prim = prim; job.pt = pt; job.p0 = p0;
    return job;
  }
  function mcRun(job, n) {
    const B = BL.B, W = job.W, nx = job.nx;
    swapped(job, () => {
      for (let done = 0; done < n; done += job.bn) {
        B.run(W, job.beam, job.bn);
        for (let ix = 0; ix < nx; ix++) {
          let s = 0;
          for (let iy = job.r0; iy <= job.r1; iy++) s += W.edep[iy * nx + ix];
          const d = s - job.prev[ix];
          job.prev[ix] = s; job.s1[ix] += d; job.s2[ix] += d * d;
        }
        job.nb++;
      }
    });
    return job;
  }
  // weighted least squares for a + b z + c z2; returns the value at 0 and its standard error
  function fit0(z, y, s) {
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (let i = 0; i < z.length; i++) {
      const wt = 1 / (s[i] * s[i]), f = [1, z[i], z[i] * z[i]];
      for (let a = 0; a < 3; a++) { v[a] += wt * f[a] * y[i]; for (let b = 0; b < 3; b++) M[a][b] += wt * f[a] * f[b]; }
    }
    const det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    const c00 = (M[1][1] * M[2][2] - M[1][2] * M[2][1]) / det, c01 = -(M[1][0] * M[2][2] - M[1][2] * M[2][0]) / det, c02 = (M[1][0] * M[2][1] - M[1][1] * M[2][0]) / det;
    return { a: c00 * v[0] + c01 * v[1] + c02 * v[2], se: Math.sqrt(Math.max(0, c00)), ok: isFinite(det) && det !== 0 };
  }
  /* What a job has so far. S(z) = Monte Carlo dose / primary dose is 1 + scatter over primary; it is smooth, so the
   * surface value (the backscatter factor) comes from a fit over the first 1.5 cm, and the depth dose is the exact
   * primary times the smoothed S. Uncertainties are one standard error from the batches. */
  function mcResult(job) {
    const nx = job.nx, hh = job.h, rows = job.r1 - job.r0 + 1, nb = job.nb, N = nb * job.bn;
    const out = { n: N, z: [], S: [], relS: [], pdd: [], rel: [], bsf: NaN, bsfErr: NaN, plain: job.plain };
    if (nb < 4) return out;
    const S = new Float64Array(nx), sd = new Float64Array(nx);
    for (let ix = 0; ix < nx; ix++) {
      const m = job.s1[ix] / nb, v = Math.max(0, job.s2[ix] / nb - m * m), k = 1 / (job.bn * rows * hh * hh * job.prim[ix]);
      S[ix] = m * k; sd[ix] = Math.max(Math.sqrt(v / (nb - 1)) * k, 1e-9 + 0.02 * S[ix] / Math.sqrt(N / 500));
    }
    const nf = Math.min(nx, Math.max(6, Math.round(1.5 / hh))), zz = [], yy = [], ss = [];
    for (let ix = 0; ix < nf; ix++) { zz.push((ix + 0.5) * hh); yy.push(S[ix]); ss.push(sd[ix]); }
    const f = fit0(zz, yy, ss);
    if (!f.ok || !(f.a > 0)) return out;
    out.bsf = f.a; out.bsfErr = f.se;
    for (let ix = 0; ix < nx; ix++) {
      let a = 0, b = 0;
      for (let j = Math.max(0, ix - 2); j <= Math.min(nx - 1, ix + 2); j++) { const wt = 1 / (sd[j] * sd[j]); a += wt * S[j]; b += wt; }
      const sm = a / b, rel = Math.hypot(1 / Math.sqrt(b) / sm, f.se / f.a);
      out.z.push((ix + 0.5) * hh); out.S.push(sm); out.relS.push(1 / Math.sqrt(b) / sm);
      out.pdd.push(100 * sm / f.a * job.pt[ix] / job.p0); out.rel.push(rel);
    }
    return out;
  }
  function pddAt(res, z) {
    const Z = res.z, n = Z.length;
    if (!n || z > Z[n - 1]) return { v: NaN, u: NaN };
    if (z <= Z[0]) return { v: 100 + (res.pdd[0] - 100) * z / Z[0], u: res.pdd[0] * res.rel[0] };
    let i = 0; while (i < n - 2 && Z[i + 1] < z) i++;
    const f = (z - Z[i]) / (Z[i + 1] - Z[i]), v = Math.exp(Math.log(res.pdd[i]) * (1 - f) + Math.log(res.pdd[i + 1]) * f);
    return { v: v, u: v * (res.rel[i] * (1 - f) + res.rel[i + 1] * f) };
  }
  const mcQuick = (o, n) => mcResult(mcRun(mcJob(o), n));

  // ---------- published values that were READ (project notes, published_beam_data.md, section 4) ----------
  // Sheu RD, Powers A, Lo YC (2015), J Appl Clin Med Phys 16(2): 161-174: a 50 to 100 kV skin unit, SSD 15 cm.
  // Depth doses are % of the surface dose (Table 7), columns for applicator diameters 1.5, 2, 2.5, 3, 4, 5 cm at depths
  // 0.5, 1, 2, 3, 4 cm. B_w is the TG-61 value Sheu et al. used (their Table 4, 5 cm applicator); applicator factors are
  // their Table 5, normalised to the 5 cm applicator. HVLs are the vendor values quoted in their Table 3.
  const PUB = {
    cite: 'Sheu RD, Powers A, Lo YC (2015). Commissioning a 50-100 kV x-ray unit for skin cancer treatment. J Appl Clin Med Phys 16(2), 161-174.',
    depths: [0.5, 1, 2, 3, 4], diams: [1.5, 2, 2.5, 3, 4, 5],
    pdd: {
      50: [[47.2, 29.5, 14.0, 7.4, 4.3], [47.8, 30.6, 14.4, 7.9, 4.5], [48.1, 30.8, 15.0, 8.3, 4.7], [47.8, 31.3, 15.5, 8.6, 5.0], [47.7, 31.3, 15.8, 9.0, 5.3], [47.9, 31.9, 16.2, 9.4, 5.7]],
      70: [[65.2, 46.5, 25.7, 15.2, 9.5], [65.8, 48.0, 26.4, 16.0, 10.0], [65.7, 47.8, 27.3, 16.6, 10.4], [65.2, 48.6, 27.9, 17.2, 11.0], [64.6, 48.3, 28.5, 17.9, 11.6], [65.1, 49.3, 29.3, 18.8, 12.4]],
      100: [[75, 58, 36, 23, 16], [75, 60, 37, 24, 16], [75, 59, 38, 25, 17], [74, 60, 39, 26, 18], [74, 60, 40, 27, 19], [74, 61, 41, 29, 20]] },
    af: { 50: [0.971, 0.978, 0.988, 0.994, 0.998, 1], 70: [0.967, 0.973, 0.987, 0.994, 0.999, 1], 100: [0.961, 0.969, 0.983, 0.993, 0.997, 1] },
    bw: { 50: [1.081, 1.083], 70: [1.133, 1.137], 100: [1.179, 1.190] },
    mu: { 50: [1.027, 1.029], 70: [1.019, 1.019], 100: [1.018, 1.019] },
    hvl: { 50: 0.51, 70: 1.08, 100: 2.08 },
    // Johnstone CD et al. (2015), J Appl Clin Med Phys 16(3): 118-130, Table 1: a 150 kV unit, 0.8 mm Be inherent, 30 degree target
    johnstone: [[80, { al: 1.70 }, 2.06], [120, { cu: 0.05, al: 0.90 }, 4.18], [140, { cu: 0.20, al: 1.15 }, 7.14], [150, { cu: 1.00, al: 1.20 }, 13.40]],
    johnCite: 'Johnstone CD, LaFontaine R, Poirier Y, Tambasco M (2015). Modeling a superficial radiotherapy x-ray source for relative dose calculations. J Appl Clin Med Phys 16(3), 118-130 (Table 1).',
  };
  // AAPM TG-61 tables as reproduced on the slides of the protocol's chair (Ma 2009; READ for the project, secondary: the
  // protocol text itself was not read). hvlAl is the HVL in mm Al, inAir is Table 2 (mu_en/rho water to air averaged over
  // the primary spectrum in air), at2cm is Table 3 (at 2 cm depth, 100 cm2 field, SSD 50 cm). Table IVb subset: water-kerma
  // backscatter factor B_w against HVL in mm Cu, for field diameters 1, 5, 10 and 20 cm at SSD 10 and 100 cm.
  PUB.tg61 = { cite: 'Ma C-M (2009). Kilovoltage X-ray dosimetry for radiation therapy. AAPM 2009 Summer School slides by the chair of TG-61 (slides 25 to 31), reproducing equations and tables of Ma et al. (2001).',
    hvlAl: [0.3, 0.381, 0.875, 1.35, 2.65, 4.76, 9.17, 14.5, 17.6, 19.8, 20.8], inAir: [1.037, 1.033, 1.023, 1.022, 1.025, 1.034, 1.057, 1.088, 1.102, 1.108, 1.109],
    at2cm: [1.022, 1.019, 1.018, 1.020, 1.025, 1.032, 1.049, 1.077, 1.094, 1.103, 1.105],
    bwCu: [0.1, 0.5, 1, 2, 5], bwD: [1, 5, 10, 20],
    bw: { 10: [[1.062, 1.052, 1.043, 1.033, 1.017], [1.210, 1.217, 1.199, 1.151, 1.082], [1.269, 1.311, 1.294, 1.227, 1.126], [1.292, 1.362, 1.349, 1.273, 1.155]],
      100: [[1.062, 1.052, 1.045, 1.034, 1.018], [1.224, 1.241, 1.217, 1.167, 1.090], [1.310, 1.383, 1.353, 1.278, 1.155], [1.373, 1.513, 1.499, 1.406, 1.237]] } };
  const lerpTab = (X, Y, x) => {            // piecewise linear in log x; NaN outside the table
    if (!(x >= X[0] && x <= X[X.length - 1])) return NaN;
    for (let i = 1; i < X.length; i++) if (x <= X[i]) { const f = Math.log(x / X[i - 1]) / Math.log(X[i] / X[i - 1]); return Y[i - 1] * (1 - f) + Y[i] * f; }
    return Y[Y.length - 1];
  };
  const tg61Mu = (hvlAl, where) => lerpTab(PUB.tg61.hvlAl, PUB.tg61[where || 'inAir'], hvlAl);
  // B_w from the Table IVb subset: ssd is 10 or 100 (the table's rows); diameter interpolated linearly between 1, 5, 10, 20 cm
  const tg61Bw = (hvlCu, d, ssd) => {
    const T = PUB.tg61, col = T.bw[ssd].map(r => lerpTab(T.bwCu, r, hvlCu)), D = T.bwD;
    if (!(d >= D[0] && d <= D[D.length - 1])) return NaN;
    for (let i = 1; i < D.length; i++) if (d <= D[i]) { const f = (d - D[i - 1]) / (D[i] - D[i - 1]); return col[i - 1] * (1 - f) + col[i] * f; }
    return NaN;
  };
  const mid = a => 0.5 * (a[0] + a[1]);
  const interpDiam = (arr, d) => {       // linear in diameter over the published columns
    const D = PUB.diams;
    if (d <= D[0]) return arr[0];
    for (let i = 1; i < D.length; i++) if (d <= D[i]) { const f = (d - D[i - 1]) / (D[i] - D[i - 1]); return arr[i - 1] * (1 - f) + arr[i] * f; }
    return arr[D.length - 1];
  };
  const pubAF = (kv, d) => interpDiam(PUB.af[kv], d);
  const pubPDD = (kv, depth, d) => {      // % at one of the table depths (0 gives 100), diameter interpolated
    if (depth <= 0) return 100;
    const k = PUB.depths.indexOf(depth);
    return k < 0 ? NaN : interpDiam(PUB.pdd[kv].map(r => r[k]), d);
  };

  // The five qualities offered on every page. Those with `hvl` get the added aluminium that gives that first HVL
  // (0.8 mm beryllium window, 30 degree target); the others are given by their filtration.
  const QUALS = [
    { id: 'k50', name: '50 kV, HVL 0.51 mm Al', short: '50 kV', kvp: 50, hvl: PUB.hvl[50], pub: 50 },
    { id: 'k70', name: '70 kV, HVL 1.08 mm Al', short: '70 kV', kvp: 70, hvl: PUB.hvl[70], pub: 70 },
    { id: 'k100', name: '100 kV, HVL 2.08 mm Al', short: '100 kV', kvp: 100, hvl: PUB.hvl[100], pub: 100 },
    { id: 'k150', name: '150 kV, 1.0 mm Cu + 1.2 mm Al', short: '150 kV Cu', kvp: 150, cu: 1.0, al: 1.2 },
    { id: 'k250', name: '250 kV, 0.5 mm Sn + 0.6 mm Cu + 1.0 mm Al (typical)', short: '250 kV Sn', kvp: 250, sn: 0.5, cu: 0.6, al: 1.0 }];
  const qCache = {};
  function qParams(id) {
    const q = QUALS.find(x => x.id === id);
    if (!q) throw new Error('Kilovoltage: unknown quality ' + id);
    const o = { kvp: q.kvp, angle: 30, be: 0.8, al0: 0, sn: q.sn || 0, cu: q.cu || 0, al: q.al || 0, rev: false, lines: true };
    if (q.hvl) { if (qCache[id] === undefined) qCache[id] = matchAl(o, q.hvl); o.al = qCache[id]; }
    return o;
  }
  const qBeam = id => build(qParams(id));

  // ---------- derived quantities ----------
  // Ratio of mass energy-absorption coefficients water to air, averaged over the beam after d cm of water (primary only)
  function muenWaterAir(spec, depthCm) {
    const s = depthCm > 0 ? filter(spec, 'water', depthCm * 10) : spec;
    return enRatio(s, 'water', 'air');
  }
  // Air-kerma transmission of a beam through mm of a material, as a curve
  function transCurve(spec, key, maxMm, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const t = maxMm * i / n; pts.push([t, transmission(spec, key, t)]); }
    return pts;
  }
  // Thickness (mm) of a material that cuts the air kerma to a fraction f
  function thicknessFor(spec, key, f) {
    let lo = 0, hi = 0.01;
    while (transmission(spec, key, hi) > f && hi < 1e4) hi *= 2;
    for (let k = 0; k < 50; k++) { const m = 0.5 * (lo + hi); if (transmission(spec, key, m) > f) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }
  const standOff = (ssd, gap) => invSquare(ssd, gap);   // dose-rate factor for a surface gap cm beyond the nominal SSD (negative: nearer)

  // ---------- random numbers (seeded, so a problem can be re-opened) ----------
  function rng(seed) {
    let a = (seed * 2654435761 + 12345) >>> 0;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    u.gauss = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    u.pick = arr => arr[Math.floor(u() * arr.length) % arr.length];
    return u;
  }
  const r4 = (x, n) => +(+x).toPrecision(n || 4);

  // ---------- the virtual half-value-layer measurement ----------
  // A chamber reading (relative to no absorber) for a stack of sheets, with a little repeatable noise.
  // geom: { diam (cm, beam at the absorber), dist (cm, absorber to chamber) }; ideal narrow beam when diam is 0.
  function measure(spec, key, mm, geom, seed) {
    const g = geom && geom.diam > 0 ? scatterGeometry(geom.diam, geom.dist) : 0;
    const r = reading(spec, key, mm, g), z = rng(Math.round(mm * 1000) + 977 * (seed || 1)).gauss();
    return r * (1 + 0.0015 * z);
  }

  // ---------- reference dosimetry worksheets ----------
  /* A simulated measurement in a kilovoltage beam of a published quality (50, 70 or 100 kV; 5 cm applicator, SSD 15 cm)
   * with a hidden true surface dose rate D0. The chamber, its calibration and the readings are generated here.
   * mode 'air': in-air method, reading free in air, D(surface) = M k_TP k_pol k_ion N_K P_stem B_w (mu_en/rho)w/air.
   * mode 'phantom': reading at 2 cm depth in water; D(2 cm) = M k_TP k_pol k_ion N_K (mu_en/rho)w/air(2 cm) P_cham,
   * then D0 = D(2 cm) / (PDD(2 cm)/100) with the depth dose read from the commissioning table.
   * The factor definitions for the phantom chain are derived in this program (not the protocol's printed form). */
  function scenario(mode, qid, seed) {
    const q = QUALS.find(x => x.id === qid);
    if (!q || !q.pub) throw new Error('Kilovoltage: worksheets use the published qualities k50, k70, k100');
    const R = rng(seed * 31 + (mode === 'air' ? 1 : 2) + q.pub);
    const kv = q.pub, spec = qBeam(qid).beam;
    const T = r4(18 + R() * 6, 3), P = r4(99 + R() * 3.4, 4);
    const T0 = 20, P0 = 101.325, kTP = (273.15 + T) / (273.15 + T0) * P0 / P;
    const kpol = 1 + (R() * 0.008 - 0.002), kion = 1.002 + R() * 0.012;
    const NK = r4(43.2 * (0.94 + R() * 0.12), 4), D0 = r4(2 + R() * 5, 3);
    const bw = mid(PUB.bw[kv]), mw = mid(PUB.mu[kv]), pst = 1.0, pch = 1.0;
    const pdd2 = pubPDD(kv, 2, 5), ratio2 = muenWaterAir(spec, 2);
    let Mcorr, truth;
    if (mode === 'air') { const K = D0 / (bw * mw * pst); Mcorr = K * 1000 / NK; truth = { bw: bw, ratio: mw, pstem: pst, kair: K }; }
    else { const D2 = D0 * pdd2 / 100; Mcorr = D2 * 1000 / (NK * ratio2 * pch); truth = { ratio: ratio2, pcham: pch, pdd2: pdd2, d2: D2 }; }
    const Mraw = Mcorr / (kTP * kpol * kion);
    // readings: three at +300 V, one at -300 V, one at +150 V with the 1/M = 1/Msat + c/V^2 relation
    const V1 = 300, V2 = 150, rd = [0, 1, 2].map(() => r4(Mraw * (1 + 0.0008 * R.gauss()), 5));
    const M1 = (rd[0] + rd[1] + rd[2]) / 3, Ms = M1 * kion, c = (1 / M1 - 1 / Ms) * V1 * V1;
    const Mneg = r4(M1 * (2 * kpol - 1), 5), M2 = r4(1 / (1 / Ms + c / (V2 * V2)), 5);
    const sc = { mode: mode, qid: qid, kv: kv, seed: seed, T: T, P: P, T0: T0, P0: P0, NK: NK, V1: V1, V2: V2, readings: rd, Mneg: Mneg, M2: M2, truthD0: D0, truthKTP: kTP, truthKpol: kpol, truthKion: kion, pst: pst, pcham: pch, pdd2: pdd2, ratio: mode === 'air' ? mw : ratio2, bw: bw, truth: truth };
    return sc;
  }
  // What the trainee should get from the printed data (by the worksheet's own rules, not from the hidden truth)
  function worksheetKey(sc) {
    const M = (sc.readings[0] + sc.readings[1] + sc.readings[2]) / 3, kTP = (273.15 + sc.T) / (273.15 + sc.T0) * sc.P0 / sc.P;
    const kpol = (Math.abs(M) + Math.abs(sc.Mneg)) / (2 * Math.abs(M));
    const c = (1 / sc.M2 - 1 / M) / (1 / (sc.V2 * sc.V2) - 1 / (sc.V1 * sc.V1)), kion = 1 / (1 - c * M / (sc.V1 * sc.V1));
    const corr = M * kTP * kpol * kion, K = {};
    K.M = M; K.kTP = kTP; K.kpol = kpol; K.kion = kion;
    if (sc.mode === 'air') { K.D0 = corr * sc.NK * sc.pst * sc.bw * sc.ratio / 1000; K.bw = sc.bw; K.ratio = sc.ratio; }
    else { K.ratio = sc.ratio; K.D2 = corr * sc.NK * sc.ratio * sc.pcham / 1000; K.D0 = K.D2 / (sc.pdd2 / 100); }
    return K;
  }
  const WS_TOL = { M: 0.002, kTP: 0.002, kpol: 0.003, kion: 0.004, bw: 0.002, ratio: 0.004, D2: 0.01, D0: 0.012 };
  function checkEntries(sc, entries) {
    const K = worksheetKey(sc), out = {};
    for (const k of Object.keys(K)) {
      if (!(k in WS_TOL)) continue;
      const v = parseFloat(String(entries[k] === undefined || entries[k] === null ? '' : entries[k]).trim().replace(',', '.'));      // a decimal comma counts too
      out[k] = { want: K[k], got: v, ok: isFinite(v) && Math.abs(v / K[k] - 1) <= WS_TOL[k], tol: WS_TOL[k] };
    }
    return out;
  }
  function workingLines(sc) {
    const K = worksheetKey(sc), f = (x, n) => fmt.sig(x, n || 5), L = [];
    L.push('Mean reading M = (' + sc.readings.join(' + ') + ') / 3 = ' + f(K.M) + ' nC per minute');
    L.push('Temperature and pressure: k_TP = (273.15 + ' + sc.T + ') / (273.15 + ' + sc.T0 + ') x ' + sc.P0 + ' / ' + sc.P + ' = ' + f(K.kTP));
    L.push('Polarity: k_pol = (|M+| + |M-|) / (2 |M+|) = (' + f(Math.abs(K.M)) + ' + ' + f(Math.abs(sc.Mneg)) + ') / (2 x ' + f(Math.abs(K.M)) + ') = ' + f(K.kpol));
    L.push('Recombination (continuous beam, 1/M = 1/M_sat + c/V^2, derived here from the two voltages ' + sc.V1 + ' V and ' + sc.V2 + ' V): k_ion = ' + f(K.kion));
    if (sc.mode === 'air') {
      L.push('Dose to water at the surface: D = M k_TP k_pol k_ion N_K P_stem B_w (μ_en/ρ)_w,air = ' + f(K.M * K.kTP * K.kpol * K.kion) + ' nC x ' + sc.NK + ' mGy/nC x ' + sc.pst + ' x ' + sc.bw + ' x ' + sc.ratio);
      L.push('= ' + f(K.D0, 4) + ' Gy per minute');
      const hv = hvl(qBeam(sc.qid).beam, 'aluminium').hvl1, t2 = tg61Mu(hv, 'inAir');
      L.push('Check: the TG-61 Table 2 value of the water-to-air ratio at HVL ' + f(hv, 3) + ' mm Al is ' + (isFinite(t2) ? f(t2, 4) : 'outside the table') + ' (read on the slides, secondary); the program\'s own calculation for this beam gives ' + f(muenWaterAir(qBeam(sc.qid).beam, 0), 4) + '.');
    } else {
      L.push('Dose to water at 2 cm: D(2 cm) = M k_TP k_pol k_ion N_K (μ_en/ρ)_w,air P_sheath P_Q,cham = ' + f(K.M * K.kTP * K.kpol * K.kion) + ' nC x ' + sc.NK + ' mGy/nC x ' + f(sc.ratio, 4) + ' x ' + sc.pcham + ' = ' + f(K.D2, 4) + ' Gy per minute');
      L.push('Surface: D(0) = D(2 cm) / (PDD(2 cm) / 100) = ' + f(K.D2, 4) + ' / ' + f(sc.pdd2 / 100, 4) + ' = ' + f(K.D0, 4) + ' Gy per minute');
      const hv = hvl(qBeam(sc.qid).beam, 'aluminium').hvl1, t3 = tg61Mu(hv, 'at2cm');
      L.push('Check: the water-to-air ratio at 2 cm calculated here (primary photons) is ' + f(sc.ratio, 4) + '; TG-61 Table 3 (100 cm2 field, SSD 50 cm, read on the slides, secondary) gives ' + (isFinite(t3) ? f(t3, 4) : 'a value outside the table') + ' at this HVL.');
    }
    return L;
  }

  // ---------- treatment time: practice problems ----------
  // Output data in the problem are exercise values (invented, in the normal range); the factors are READ values (Sheu 2015).
  function problem(seed) {
    const R = rng(seed * 17 + 5), kv = R.pick([50, 70, 100]), diam = R.pick([2, 3, 4, 5]), depth = R.pick([0, 0, 0.5, 1, 2]);
    const gap = R.pick([0, 0, 1, 2, 3]), cf = r4(0.96 + R() * 0.04, 3), Rx = R.pick([2, 3, 3.5, 4, 5, 6]);
    const K0 = r4(3 + R() * 4, 3), bw = mid(PUB.bw[kv]), mw = mid(PUB.mu[kv]);
    const af = pubAF(kv, diam), pdd = pubPDD(kv, depth, diam), inv = standOff(15, gap);
    const ds5 = K0 * mw * bw, rate = ds5 * af * inv * cf * pdd / 100, t = Rx / rate;
    const text = 'A ' + kv + ' kV skin unit has an air-kerma rate of ' + K0 + ' Gy/min free in air at the reference point, 15 cm from the target, with the 5 cm applicator. ' +
      'The patient is treated with a ' + diam + ' cm applicator, the skin surface ' + gap + ' cm beyond the 15 cm distance' + (gap ? ' (stand-off)' : '') + ', through a lead cut-out with output factor ' + cf + '. ' +
      'Prescription: ' + Rx + ' Gy at ' + (depth ? 'a depth of ' + depth + ' cm' : 'the skin surface') + '. Use B_w = ' + r4(bw, 4) + ' and (μ_en/ρ) water to air = ' + r4(mw, 4) + ' for the 5 cm applicator, ' +
      'the applicator factor ' + r4(af, 4) + ' (measured in air, relative to the 5 cm applicator; leave out the small change of B_w), and, at the 15 cm distance, a depth dose at ' + (depth ? depth + ' cm' : 'the surface') + ' of ' + r4(pdd, 4) + '% of the surface dose. ' +
      'How long (seconds) is the beam on?';
    const steps = [
      'Surface dose rate in the 5 cm applicator at 15 cm: ' + K0 + ' x ' + r4(mw, 4) + ' x ' + r4(bw, 4) + ' = ' + r4(ds5, 5) + ' Gy/min (air kerma, converted to water, with backscatter).',
      'Applicator factor: x ' + r4(af, 4) + ' = ' + r4(ds5 * af, 5) + ' Gy/min.',
      'Distance: the surface is ' + (15 + gap) + ' cm from the target, so the inverse-square factor is (15 / ' + (15 + gap) + ')^2 = ' + r4(inv, 4) + ' (the depth dose is taken as the 15 cm value, a small simplification), giving ' + r4(ds5 * af * inv, 5) + ' Gy/min.',
      'Cut-out: x ' + cf + ' = ' + r4(ds5 * af * inv * cf, 5) + ' Gy/min at the surface.',
      'Depth: x ' + r4(pdd, 4) + '/100 = ' + r4(rate, 5) + ' Gy/min at the prescription point.',
      'Time = ' + Rx + ' Gy / ' + r4(rate, 5) + ' Gy/min = ' + r4(t, 5) + ' min = ' + r4(t * 60, 4) + ' s.'];
    return { seed: seed, kv: kv, diam: diam, depth: depth, gap: gap, cf: cf, Rx: Rx, K0: K0, bw: bw, mw: mw, af: af, pdd: pdd, inv: inv, rate: rate, seconds: t * 60, text: text, steps: steps };
  }

  // ---------- Monte Carlo: lead on the surface (a cut-out edge) ----------
  /* The beam falls on a lead sheet of thickness tmm that covers the upper half of the strip and everything above it;
   * under the sheet is water. The reference run has water in place of the lead. The dose in a window of depths below the
   * sheet is tallied against distance from the edge, so the ratio of the two runs is the dose under and beside the shield
   * relative to the open field. Electrons are not transported (they stop where they are made), so electrons from the lead
   * do not reach the tissue: see the note on the page. */
  function shieldJob(o, lead) {
    const B = BL.B, hh = 0.05, wid = o.strip || stripWidth(o.diam, o.spec), margin = 3.5, tcm = o.tmm / 10, k = Math.max(1, Math.round(tcm / hh));
    const win = o.win || [0.1, 0.6], nx = k + Math.round(((o.depth || 2)) / hh), ny = Math.round((wid + 2 * margin) / hh), yc = ny * hh / 2;
    const W = B.createWorld(nx, ny, hh, {}), water = BL.ID.water, pb = BL.ID.lead, row0 = Math.round(yc / hh);
    W.mat.fill(water);
    if (lead) for (let iy = row0; iy < ny; iy++) for (let ix = 0; ix < k; ix++) W.mat[iy * nx + ix] = pb;
    W.ecut = 1; W.pt = { x: -o.ssd, y: yc, ref: o.ssd };
    const sp = o.spec, grp = Math.max(1, Math.ceil(sp.nc / 60)), lines = [];
    for (let i = 0; i < sp.nc; i += grp) { let a = 0, b = 0; for (let j = i; j < Math.min(sp.nc, i + grp); j++) { a += sp.w[j]; b += sp.w[j] * sp.E[j]; } if (a > 0) lines.push([b / a / 1000, a, 0]); }
    for (let i = sp.nc; i < sp.E.length; i++) if (sp.w[i] > 0) lines.push([sp.E[i] / 1000, sp.w[i], 0]);
    const z0 = k + Math.round(win[0] / hh), z1 = Math.min(nx - 1, k + Math.round(win[1] / hh));
    return { W: W, nx: nx, ny: ny, hh: hh, yc: yc, wid: wid, k: k, z0: z0, z1: z1, tab: waterTable(), nb: 0, bn: 500, s1: new Float64Array(ny), s2: new Float64Array(ny), prev: new Float64Array(ny),
      beam: { q: 0, lines: lines, x: 1e-7, y: yc, width: wid, pt: { x: -o.ssd, y: yc } }, lead: !!lead };
  }
  function shieldRun(job, n) {
    const B = BL.B, W = job.W, nx = job.nx, ny = job.ny;
    swapped(job, () => {
      for (let done = 0; done < n; done += job.bn) {
        B.run(W, job.beam, job.bn);
        for (let iy = 0; iy < ny; iy++) {
          let s = 0; for (let ix = job.z0; ix <= job.z1; ix++) s += W.edep[iy * nx + ix];
          const d = s - job.prev[iy]; job.prev[iy] = s; job.s1[iy] += d; job.s2[iy] += d * d;
        }
        job.nb++;
      }
    });
  }
  // Ratio (shielded / open) against distance from the edge (cm, positive under the lead), binned and with one standard error
  function shieldResult(jl, jo, span) {
    const out = { x: [], r: [], u: [], n: jl.nb * jl.bn };
    if (jl.nb < 4 || jo.nb < 4) return out;
    const hh = jl.hh, bin = Math.max(1, Math.round(0.2 / hh)), nb = jl.nb, no = jo.nb;
    for (let iy0 = 0; iy0 < jl.ny - bin + 1; iy0 += bin) {
      const xc = (iy0 + bin / 2) * hh - jl.yc;
      if (Math.abs(xc) > span) continue;
      let a = 0, b = 0;
      // sum over the bin of the per-batch means (batches are independent), so the variance adds over batches
      for (let iy = iy0; iy < iy0 + bin; iy++) { a += jl.s1[iy] / nb; b += jo.s1[iy] / no; }
      let va = 0, vb = 0;
      for (let iy = iy0; iy < iy0 + bin; iy++) { va += Math.max(0, jl.s2[iy] / nb - Math.pow(jl.s1[iy] / nb, 2)); vb += Math.max(0, jo.s2[iy] / no - Math.pow(jo.s1[iy] / no, 2)); }
      if (!(b > 0)) continue;
      const r = a / b, rel = Math.hypot(a > 0 ? Math.sqrt(va / (nb - 1)) / a : 1, Math.sqrt(vb / (no - 1)) / b);
      out.x.push(xc); out.r.push(r); out.u.push(r * rel);
    }
    return out;
  }

  BL.kv = { EMIN: EMIN, stripWidth: stripWidth, WK: WK, PUB: PUB, QUALS: QUALS, mat: mat, spectrum: spectrum, mono: mono, filter: filter, build: build, kerma: kerma, transmission: transmission,
    hvl: hvl, meanEnergy: meanEnergy, effectiveEnergy: effectiveEnergy, enRatio: enRatio, matchAl: matchAl, invSquare: invSquare, standOff: standOff,
    scatterGeometry: scatterGeometry, reading: reading, measure: measure, hvlFromPoints: hvlFromPoints, hvlVerdict: hvlVerdict, kleinNishina: kleinNishina, waterTable: waterTable,
    mcJob: mcJob, mcRun: mcRun, mcResult: mcResult, mcQuick: mcQuick, pddAt: pddAt, qParams: qParams, qBeam: qBeam, muenWaterAir: muenWaterAir,
    thicknessFor: thicknessFor, tg61Mu: tg61Mu, tg61Bw: tg61Bw, transCurve: transCurve, fluorLine: fluorLine, pubPDD: pubPDD, pubAF: pubAF, scenario: scenario, worksheetKey: worksheetKey,
    checkEntries: checkEntries, workingLines: workingLines, problem: problem, shieldJob: shieldJob, shieldRun: shieldRun, shieldResult: shieldResult, rng: rng, state: null };

  BL.addRefs({
    sheu2015: { kind: 'paper', cite: PUB.cite, checked: true },
    johnstone2015: { kind: 'paper', cite: PUB.johnCite, checked: true },
    ipemb1996: { kind: 'protocol', cite: 'IPEMB (1996). The IPEMB code of practice for the determination of absorbed dose for x-rays below 300 kV generating potential (0.035 mm Al-4 mm Cu HVL; 10-300 kV generating potential). Physics in Medicine and Biology 41, 2605-2625.', checked: true },
    aukett2005: { kind: 'paper', cite: 'Aukett R J et al. (2005). Addendum to the IPEMB code of practice for the determination of absorbed dose for x-rays below 300 kV generating potential. Physics in Medicine and Biology 50, 2739-2748.', checked: true },
    tg61: { kind: 'protocol', cite: 'Ma C-M et al. (2001). AAPM protocol for 40-300 kV x-ray beam dosimetry in radiotherapy and radiobiology. Medical Physics 28, 868-893.', checked: true },
    trs398: { kind: 'protocol', free: true, cite: 'IAEA (2000). Absorbed Dose Determination in External Beam Radiotherapy. Technical Reports Series No. 398. IAEA, Vienna. (Revised edition 2024.)', checked: true },
    ma2009: { kind: 'slides', cite: PUB.tg61.cite, checked: false },
    nistxcom: { kind: 'data', cite: 'Hubbell J H, Seltzer S M. Tables of X-Ray Mass Attenuation Coefficients and Mass Energy-Absorption Coefficients (NIST Standard Reference Database 126). physics.nist.gov/PhysRefData/XrayMassCoef.', checked: false } });
  // ---------- your own readings: HVL and the TG-61 in-air chain ----------
  // ownHVL: rows [[absorber thickness mm, reading]] (repeated thicknesses are averaged), material 'aluminium' | 'copper', spec (an optional beam to compare with).
  function ownHVL(o) {
    const out = { ok: false, error: '', warnings: [], pts: [], hvl1: NaN, hvl2: NaN, hc: NaN, t25: NaN, truth: null, diff: NaN };
    const fin = x => typeof x === 'number' && isFinite(x);
    const rows = ((o && o.rows) || []).filter(r => r.length >= 2 && fin(r[0]) && fin(r[1]));
    if (rows.length < 3) { out.error = 'At least three readings are needed: one with no absorber and two or more with absorber in the beam.'; return out; }
    if (rows.some(r => r[0] < 0)) { out.error = 'An absorber thickness is negative.'; return out; }
    if (rows.some(r => r[1] <= 0)) { out.error = 'A reading is zero or negative.'; return out; }
    const by = new Map(); for (const r of rows) { const k = Math.round(r[0] * 1e4) / 1e4; (by.get(k) || by.set(k, []).get(k)).push(r[1]); }
    const p = Array.from(by.entries()).map(e => [e[0], e[1].reduce((a, b) => a + b, 0) / e[1].length]).sort((a, b) => a[0] - b[0]);
    if (p[0][0] !== 0) { out.error = 'There is no reading with zero absorber. The open-beam reading is needed to find its half.'; return out; }
    if (p.length < 3) { out.error = 'At least three different thicknesses are needed.'; return out; }
    const R0 = p[0][1]; out.pts = p.map(q => [q[0], q[1] / R0]);
    for (let i = 1; i < p.length; i++) if (p[i][1] > p[i - 1][1] * 1.01) { out.warnings.push('The reading rises from ' + p[i - 1][0] + ' mm to ' + p[i][0] + ' mm. A thicker absorber should not read higher: check the order of the columns and whether the chamber and the beam were stable.'); break; }
    const mat = o.material === 'copper' ? 'copper' : 'aluminium', maxT = p[p.length - 1][0];
    if (mat === 'aluminium' && maxT > 40) out.warnings.push('The thickest absorber is ' + maxT + ' mm of aluminium, which is a lot for a kilovoltage HVL. Check that the thickness is in mm.');
    out.hvl1 = hvlFromPoints(p);
    const at = f => { const q = p.map(r => [r[0], r[1] / R0]); for (let i = 1; i < q.length; i++) if (q[i][1] <= f && q[i - 1][1] > f) { const g = Math.log(q[i - 1][1] / f) / Math.log(q[i - 1][1] / q[i][1]); return q[i - 1][0] + g * (q[i][0] - q[i - 1][0]); } return NaN; };
    if (!fin(out.hvl1)) { out.error = 'No reading falls to half of the open-beam reading, so the HVL cannot be found. Add thicker absorbers (the thickest here is ' + maxT + ' mm).'; return out; }
    out.t25 = at(0.25);
    if (fin(out.t25)) { out.hvl2 = out.t25 - out.hvl1; out.hc = out.hvl1 / out.hvl2; if (out.hc > 1.02) out.warnings.push('The homogeneity coefficient is above 1: the second HVL came out shorter than the first, which a hardening beam does not do. Check the readings near the quarter value.'); else if (out.hc < 0.3) out.warnings.push('A homogeneity coefficient below 0.3 is very low for a filtered kilovoltage beam. Check the readings.'); }
    else out.warnings.push('No reading falls below a quarter of the open-beam reading, so the second HVL and the homogeneity coefficient are not available. Add thicker absorbers.');
    if (p.length < 5) out.warnings.push('Only ' + p.length + ' thicknesses: five to eight spread over the first two HVLs give a firmer value.');
    if (o.spec) { out.truth = hvl(o.spec, mat); out.diff = 100 * (out.hvl1 / out.truth.hvl1 - 1); }
    out.material = mat; out.ok = true; return out;
  }
  // ownTG61: the in-air chain of AAPM TG-61 on the trainee's numbers (the same factor definitions as the worksheet page)
  function ownTG61(I) {
    const out = { ok: false, lines: [], checks: [], N: {} }, fin = x => typeof x === 'number' && isFinite(x), f = (x, n) => fmt.sig(x, n || 5);
    const q = QUALS.find(x => x.id === I.qid && x.pub) || QUALS[1], kv = q.pub;
    const chk = (level, text) => out.checks.push({ level: level, text: text });
    const ln = (id, label, unit, val, work) => out.lines.push({ id: id, label: label, unit: unit, val: val, work: work });
    const readings = String(I.readings === undefined || I.readings === null ? '' : I.readings).split(/[\s;,]+/).map(parseFloat).filter(fin);
    const Pk = I.Pu === 'hPa' ? I.P / 10 : I.Pu === 'mmHg' ? I.P * 0.133322 : I.P;
    const bw = fin(I.bw) ? I.bw : mid(PUB.bw[kv]), ratio = fin(I.ratio) ? I.ratio : mid(PUB.mu[kv]), pst = fin(I.pst) ? I.pst : 1, T0 = fin(I.T0) ? I.T0 : 20, P0 = fin(I.P0) ? I.P0 : 101.325;
    if (!readings.length || ![I.NK, I.T, Pk, I.Mneg, I.M2, I.V1, I.V2].every(fin)) { chk('note', 'Fill in the calibration coefficient, the room, the readings at both polarities and the reading at the lower voltage.'); return out; }
    const M = readings.reduce((a, b) => a + b, 0) / readings.length, kTP = (273.15 + I.T) / (273.15 + T0) * P0 / Pk, kpol = (Math.abs(M) + Math.abs(I.Mneg)) / (2 * Math.abs(M));
    const c = (1 / I.M2 - 1 / M) / (1 / (I.V2 * I.V2) - 1 / (I.V1 * I.V1)), kion = 1 / (1 - c * M / (I.V1 * I.V1)), Mcorr = M * kTP * kpol * kion, D0 = Mcorr * I.NK * pst * bw * ratio / 1000;
    ln('M', 'Mean reading M', 'nC/min', M, 'Mean of ' + readings.length + ' readings at +' + I.V1 + ' V: ' + f(M) + ' nC per minute.');
    ln('kTP', 'k_TP', '', kTP, 'k_TP = (273.15 + ' + I.T + ') / (273.15 + ' + T0 + ') × ' + P0 + ' / ' + f(Pk, 5) + ' = ' + f(kTP));
    ln('kpol', 'k_pol', '', kpol, 'k_pol = (|M+| + |M−|) / (2 |M+|) = (' + f(Math.abs(M)) + ' + ' + f(Math.abs(I.Mneg)) + ') / (2 × ' + f(Math.abs(M)) + ') = ' + f(kpol));
    ln('kion', 'k_ion', '', kion, 'Continuous-beam relation 1/M = 1/M_sat + c/V²: c = ' + f(c) + ' (from ' + I.V1 + ' V and ' + I.V2 + ' V), k_ion = ' + f(kion));
    ln('bw', 'B_w, backscatter factor', '', bw, 'B_w = ' + f(bw, 4) + (fin(I.bw) ? ' (your value)' : ' (the mean of the range published for this quality)') + '.');
    ln('ratio', '(µen/ρ) water to air, in air', '', ratio, f(ratio, 4) + (fin(I.ratio) ? ' (your value)' : ' (the mean of the published range for this quality)') + '.');
    ln('pst', 'P_stem,air', '', pst, 'Stem correction ' + f(pst, 4) + '.');
    ln('D0', 'Dose rate to water at the surface', 'Gy/min', D0, 'D_w = M k_TP k_pol k_ion N_K P_stem B_w (µen/ρ)w,air = ' + f(Mcorr) + ' nC × ' + I.NK + ' mGy/nC × ' + f(pst, 4) + ' × ' + f(bw, 4) + ' × ' + f(ratio, 4) + ' / 1000 = ' + f(D0, 4) + ' Gy per minute.');
    out.N = { M: M, kTP: kTP, kpol: kpol, kion: kion, Mcorr: Mcorr, D0: D0, bw: bw, ratio: ratio };
    if (readings.length > 1) { const sd = Math.sqrt(readings.reduce((a, b) => a + (b - M) * (b - M), 0) / (readings.length - 1)); if (Math.abs(sd / M) > 0.005) chk('warn', 'The readings scatter by ' + (100 * Math.abs(sd / M)).toFixed(2) + '% (one standard deviation): a stable kilovoltage beam repeats to a few tenths of a per cent.'); }
    if (readings.length < 3) chk('note', 'Three or more readings are normal, so that the spread can be seen.');
    if (I.T < 10 || I.T > 35) chk('bad', 'A temperature of ' + I.T + ' °C is not plausible in a treatment room.');
    if (Pk < 85 || Pk > 106) chk('bad', 'A pressure of ' + Pk.toFixed(1) + ' kPa is outside 85 to 106 kPa: check the unit of the barometer.');
    if (Math.abs(I.Mneg) === Math.abs(M)) chk('warn', 'The reading at the opposite polarity is identical to the routine reading: check that the polarity really was reversed.');
    else if (Math.abs(kpol - 1) > 0.02) chk('warn', 'k_pol = ' + kpol.toFixed(4) + ' differs from 1 by more than 2%, which is large for a Farmer-type chamber at these energies.');
    if (!(I.V1 > I.V2 && I.V2 > 0)) chk('bad', 'V1 must be larger than V2.');
    if (Math.abs(I.M2) > Math.abs(M)) chk('bad', 'The reading at the lower voltage is larger than at the higher voltage: collection cannot improve when the voltage falls. Check which reading is which.');
    else if (kion < 1 || kion > 1.05) chk('warn', 'k_ion = ' + kion.toFixed(4) + ' is outside 1.000 to 1.05; recombination in a kilovoltage beam is usually below a per cent.');
    if (I.NK < 5 || I.NK > 150) chk('warn', 'N_K = ' + I.NK + ' mGy/nC is unusual for a Farmer-type chamber (typically about 40 to 50): check the unit of the certificate.');
    if (D0 < 0.2 || D0 > 15) chk('warn', 'The dose rate at the surface, ' + D0.toFixed(3) + ' Gy/min, is outside the usual 0.2 to 15 Gy/min of a superficial or orthovoltage unit: look for a slip in a unit or a factor.');
    out.ok = true; return out;
  }
  const CAL0 = () => ({ qid: 'k70', NK: NaN, T: NaN, P: NaN, Pu: 'kPa', T0: 20, P0: 101.325, readings: '', V1: 300, V2: 150, Mneg: NaN, M2: NaN, bw: NaN, ratio: NaN, pst: 1 });      // an empty in-air calibration
  const OWNK = { rows: [], material: 'aluminium', beam: 'k100', keep: false, cal: CAL0() };
  function ownHVLSample(spec, material) {
    const t = material === 'copper' ? [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2] : [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6];
    return { kind: 'table', name: 'sample HVL readings (synthetic)', columns: [{ name: 'absorber', unit: 'mm' }, { name: 'reading', unit: 'nC' }], rows: t.map(mm => [mm, +(100 * measure(spec, material, mm, { diam: 2, dist: 50 }, 1)).toFixed(3)]) };
  }
  BL.kv.ownHVL = ownHVL; BL.kv.ownTG61 = ownTG61; BL.kv.own = OWNK; BL.kv.ownHVLSample = ownHVLSample;
  const MISSIONS = [
    { id: 'kv-hvl', section: 'kv', title: 'Measure an HVL to 3 per cent', level: 1, preset: 'hvl',
      goal: 'Add absorber sheets one at a time until the reading has fallen below a half, and read your half-value layer. It must come within 3 per cent of the true narrow-beam value.',
      steps: ['Guess how wrong a poor geometry reads', 'Add absorbers in the good geometry', 'Read your HVL against the true one'], hint: 'Keep the beam narrow and the chamber far from the absorber, or scatter makes the beam look harder.',
      learn: 'Scattered photons from the absorber reach the chamber and make the beam look harder than it is. A narrow beam and a long distance to the chamber keep the measurement close to the narrow-beam half-value layer.',
      stars: ['Within 3 per cent', 'Within 1.5 per cent', 'Within 0.5 per cent'] },
    { id: 'kv-dosim', section: 'kv', title: 'Complete a TG-61 worksheet', level: 2, preset: 'tg61air',
      goal: 'Work down the worksheet from the readings, enter each line and press Check. The dose rate at the end must be right.',
      steps: ['Correct the readings (temperature, pressure, polarity)', 'Apply the calibration coefficient and factors', 'Check my entries'], hint: 'Show working is there if you are stuck, but it costs a star.',
      learn: 'The chain is the same as in megavoltage dosimetry: corrected reading, calibration coefficient, then the factors that convert air kerma into dose to water. In the kilovoltage range the backscatter factor and the energy-absorption ratio replace kQ.',
      stars: ['Dose rate right', 'Every entry right', 'Every entry right without the working'] },
    { id: 'kv-time', section: 'kv', title: 'Treatment time first time', level: 2, preset: 'timer',
      goal: 'Work out the beam-on time from the dose, the output, the applicator factor and the distance. Within 2 per cent counts; right at the first Check earns more.',
      steps: ['Find the dose rate at the prescription point', 'Divide the dose by it', 'Check'],
      learn: 'Time is dose divided by dose rate at the prescription point. A kilovoltage unit has no decay and no monitor chamber, so the timer is the only thing delivering dose and an error of a few seconds is a few per cent.',
      stars: ['Correct within 2 per cent', 'Correct at the first Check', 'Two in a row at the first Check'] },
  ];
  W3.missions(MISSIONS); BL.kv.missions = MISSIONS;
  BL.addSection('beamlab', 'kv', 'Kilovoltage', 50, ['romp']);
  BL.addPresets('kv', [
    { id: 'own', group: 'My readings', title: 'Your own HVL and in-air calibration readings' },
    { id: 'spectrum', group: 'Beam', title: 'The tube and its spectrum, 100 kV' },
    { id: 'hvl', group: 'HVL', title: 'Measure a half-value layer, 100 kV' },
    { id: 'depthdose', group: 'Dose in water', title: 'Depth dose at 50, 70 and 100 kV, 2 cm applicator' },
    { id: 'backscatter', group: 'Dose in water', title: 'Backscatter factor, 5 cm applicator' },
    { id: 'bone', group: 'Tissue, lead', title: 'Bone and muscle against water' },
    { id: 'lead', group: 'Tissue, lead', title: 'Lead eye shield and cut-out' },
    { id: 'tg61air', group: 'Dosimetry', title: 'TG-61 in-air worksheet, 70 kV' },
    { id: 'tg61phantom', group: 'Dosimetry', title: 'TG-61 in-phantom worksheet (computed chain), 100 kV' },
    { id: 'trs398', group: 'Dosimetry', title: 'TRS-398 kilovoltage exercise' },
    { id: 'timer', group: 'Time', title: 'Treatment time practice problem' }]);

  // the page's own pieces: a worked calculation in the number face, number rows (label left, box right) and a three-column choice in the dock
  BL.addStyle('num-rows', '.num-rows{display:grid;gap:var(--sp-2)}.num-rows .ui-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:var(--sp-2);row-gap:var(--sp-1)}.num-rows .ui-numbox.wide{width:calc(112px * var(--ts))}.num-rows .ui-numbox.wide .ui-num{width:4ch}.num-rows .ui-field>.ui-num{width:calc(112px * var(--ts));text-align:right}.num-rows :is(.ui-hint,.ui-range-msg){grid-column:1/-1}'
    + '.seg-thirds .seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.seg-thirds .seg button{padding-inline:var(--sp-1)}'
    // on a phone the bottom bar has the run button: without it in the toolbar the whole switch of pictures shows
    + '#view[data-tier="compact"] #kv-shield-run{display:none}#view[data-tier="compact"] #kv-tview button{padding-inline:var(--sp-1)}');
  // a head with a row of topics is 53 px taller than the budget of the stage counts on: the gap under the strip goes to the picture
  BL.addStyle('topic-lab', '.wb.topic-lab{--wb-chrome:192px}'
    // the prediction in the strip's place is as low as the strip: its answer stands beside the question
    + '#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot .ui-predict{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,320px);column-gap:var(--sp-6)}#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot :is(.ui-predict-head,.ui-predict-q){grid-column:1}#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot .ui-predict-row{grid-area:1/2/3/3}#view:is([data-tier="expanded"],[data-tier="wide"],[data-tier="ultra"]) .topic-lab .wb-predict-slot .ui-predict-out{grid-column:1/-1}');
  BL.addStyle('kv', '.kv-work{font-family:var(--font-m);font-size:var(--t-s);line-height:var(--lh);white-space:pre-wrap;overflow-wrap:anywhere}'
    + '.kv-line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--sp-1) var(--sp-3);align-items:baseline}.kv-line .ui-disc{grid-column:1/-1}'
    // Dose results wrap their uncertainty and depth-dose read-out onto two lines. The compact heading rhythm
    // returns their spare height to the automatic stage budget while keeping the whole read-out in the window.
    + '@media (min-width:1280px) and (min-height:860px){#kv-tiles:has([id^="kv-tile-bw-"]) .ui-tile-sub{line-height:var(--lh-head)}}');

  const MATNAME = { aluminium: 'aluminium', copper: 'copper' };
  const DEF = { tab: 'beam', qid: 'k100', kvp: 100, angle: 30, be: 0.8, al0: 0, sn: 0, cu: 0, al: 1, rev: false, lines: true,
    hmat: 'aluminium', hgeom: 'good', hdiam: 2, hdist: 50, sel: ['k50', 'k70', 'k100'], mdiam: 2, mssd: 15, mn: 500000, tq: 'cur', tview: 'bone', pbmm: 0.5,
    wmode: 'air', wq: 'k70', wseed: 1, pseed: 1, sdiam: 3, sssd: 15, gap: 2, nom: 15 };
  // what to try first, by topic; a topic without a line of its own shows none
  const TRY = { beam: 'raise the tube potential or add aluminium and watch the spectrum harden.', hvl: 'add a sheet from the toolbar, then change the absorber from aluminium to copper and compare the true half-value layers.',
    own: 'press Load my HVL readings, then Load a sample, and compare your half-value layers with the model.' };
  // the topic each set-up opens on
  const TAB_OF = { spectrum: 'beam', hvl: 'hvl', depthdose: 'dose', backscatter: 'dose', bone: 'tissue', lead: 'tissue', tg61air: 'dosim', tg61phantom: 'dosim', trs398: 'dosim', timer: 'time', own: 'own' };

  BL.views.kv = {
    enter(root, arg) {
      const U = BL.ui, saved = BL.store.get('kv', {});
      const st = Object.assign({}, DEF, saved && typeof saved === 'object' ? saved : {});
      BL.kv.state = st;
      const save = () => { try { BL.store.set('kv', st); } catch (e) { /* storage may be unavailable */ } };
      const known = !!(arg && TAB_OF[arg]);
      const wb = U.workbench({ id: 'kv', eyebrow: 'Beam lab', title: 'Kilovoltage', stageTitle: 'Tube and beam', railTitle: 'Set up',
        purpose: 'Build a beam from a tube potential and filters, measure its half-value layer, see what it does in water, tissue and lead, and work through the dosimetry and the treatment time. Or enter your own HVL readings and in-air calibration readings.',
        presets: { view: 'kv', current: arg }, limits: "" + "Limits of this page. The photon spectrum is a model (thick-target bremsstrahlung with anode self-absorption; the tungsten K lines are approximate). Attenuation and energy-absorption coefficients are the NIST tables. Dose in water comes from this program’s Monte Carlo engine, which is a two-dimensional slice (a strip beam stands in for a circular applicator), has no fluorescence, and here lets every electron stop where it is made. At 30 to 100 keV in water that is a small error for dose (electron ranges are well under a millimetre), but it removes the electron effects at interfaces. In water, the runs on this page also leave out coherent (Rayleigh) scattering. Published values are quoted only where their source was read, and the source is named beside them.",
        aboutMore: 'About the machines and the data', about: [h('p', { text: 'Kilovoltage tubes are not part of the named-linac set: the Varian and Elekta machines of the megavoltage pages are linear accelerators, and no published kilovoltage tube data is matched here. The beam qualities below are the published qualities of the dosimetry papers cited on each page, and a custom beam you build yourself.' }), U.notice({ id: 'kv-machnote' })] });
      wb.root.classList.add('topic-lab'); root.appendChild(wb.root);
      if (arg && !known && BL.unknownArg) BL.unknownArg('kv', arg);
      wb.notice(U.notice({ id: 'kv-mach' }));

      // ----- the beam
      const cur = () => ({ kvp: st.kvp, angle: st.angle, be: st.be, al0: st.al0, sn: st.sn, cu: st.cu, al: st.al, rev: st.rev, lines: st.lines, dE: st.kvp > 150 ? 1 : 0.5 });
      const curBeam = () => build(cur());
      const beamOf = id => (id === 'cur' ? curBeam() : qBeam(id));
      const nameOf = id => (id === 'cur' ? 'Current beam (' + st.kvp + ' kV)' : QUALS.find(q => q.id === id).name);
      const kvOf = id => (id === 'cur' ? st.kvp : QUALS.find(q => q.id === id).kvp);
      const filtOf = o => { const f = []; if (o.sn > 0) f.push(fmt.sig(o.sn, 3) + ' mm Sn'); if (o.cu > 0) f.push(fmt.sig(o.cu, 3) + ' mm Cu'); if (o.al > 0) f.push(fmt.sig(o.al, 3) + ' mm Al'); return (o.be > 0 ? fmt.sig(o.be, 2) + ' mm Be window' : 'no window') + (f.length ? ' + ' + f.join(' + ') : ''); };
      const describeFilt = () => filtOf(st);
      function applyQuality(id) { const p = qParams(id); Object.assign(st, p, { qid: id }); save(); }
      function specPts(s, norm) {
        const n = s.nc, d = s.dE, pts = s.E.slice(0, n).map((E, i) => [E, s.w[i] / d / norm]);
        for (let i = n; i < s.E.length; i++) { let j = 0, best = 1e9; for (let k = 0; k < n; k++) { const dd = Math.abs(s.E[k] - s.E[i]); if (dd < best) { best = dd; j = k; } } pts[j][1] += s.w[i] / d / norm; }
        return pts;
      }

      // ----- the parts of the page: topics in the head, controls in the dock, one picture on the stage, the strip, panels under it
      const body = wb.panels;
      let alive = true, built = '', pic = null, picId = '', stat = null;
      const charts = [], dockSync = [];
      const mkChart = (box, o) => { const c = new BL.Chart(box, o); charts.push(c); return c; };
      const killCharts = () => { while (charts.length) charts.pop().destroy(); };
      const note = (text, id) => h('p', { class: 'small muted', id: id || null, text: text });
      const fold = (title, text, id) => U.disclosure(title, note(text, id ? id + '-text' : null), { id: id });
      const num = v => fmt.sig(v, 3);
      // the picture of a topic: one named pane with one chart; the chart stays while the picture is the same
      function stageChart(id, title, datum) {
        if (pic && picId === id) return pic;
        dropStage(); picId = id;
        const box = h('div', { id: 'kv-' + id + '-chart' });
        wb.panes([{ id: id, title: title, el: box }], { layouts: ['single'] });
        pic = new BL.Chart(box, { fill: true, minH: 160 });
        wb.trace(null); wb.trace({ chart: pic, datum: datum });
        return pic;
      }
      function dropStage() { if (pic) { pic.destroy(); pic = null; } if (picId) { picId = ''; wb.panes(null); } }
      // one short sentence in the status line; it keeps its element, so a run can count in it
      function status(id, text) { if (!stat || stat.id !== id || !stat.isConnected) { stat = h('span', { id: id }); wb.status(stat); } stat.textContent = text; }
      // the focus stays on the control that was used when the panels are built again
      function keepFocus(fn) {
        const a = document.activeElement, id = a && a.id; fn();
        if (id && document.activeElement !== a) { const b = BL.$(id); if (b && b.focus) { try { b.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } }
      }
      // the status region hears the headline numbers after a change, never on the first draw (it waits 500 ms, so a drag is said once)
      let said0 = false; const say = t => { if (!said0) { said0 = true; return; } heard(t); };
      const heard = t => { try { if (U.announceResults) U.announceResults(t); } catch (e) { /* ignore */ } };

      // ----- the four headline numbers of a beam
      const T = (id, label, unit, format, o) => U.tile(Object.assign({ id: id, label: label, unit: unit, format: format }, o));
      const ktl = { hvl1: T('kv-tile-hvl1', 'First HVL', 'mm Al', num), hvl2: T('kv-tile-hvl2', 'Second HVL', 'mm Al', num), hc: T('kv-tile-hc', 'Homogeneity coefficient', '', x => fmt.fix(x, 3)), em: T('kv-tile-emean', 'Mean photon energy', 'keV', num) };
      function beamTiles(b, kvp, o) {
        const ha = hvl(b.beam, 'aluminium');
        ktl.hvl1.update({ value: ha.hvl1, sub: kvp + ' kV, ' + filtOf(o) }); ktl.hvl2.update({ value: ha.hvl2, sub: 'the next layer that halves it' }); ktl.hc.update({ value: ha.hc, sub: 'HVL1 ÷ HVL2' }); ktl.em.update({ value: meanEnergy(b.beam), sub: 'effective ' + num(effectiveEnergy(b.beam, 'aluminium')) + ' keV' });
        return [ktl.hvl1, ktl.hvl2, ktl.hc, ktl.em];
      }
      const beamParams = id => (id === 'cur' ? st : qParams(id));

      // ----- runs in slices of a frame: a computation, so it goes on when motion is paused (it then draws only its end) and rests while the page is hidden
      let raf = 0, run = null;
      const still = () => { try { return U.motionPaused(); } catch (e) { return false; } };
      const face = (b, label, icon) => { b.setLabel(label); const old = b.querySelector('svg'); if (old) b.replaceChild(U.icon(icon), old); };
      // a run that is stopped (by its button, by a change of a control or by leaving the topic) says so and keeps what it has: o.mark().
      // Its picture is drawn again here only for the button; the other two draw the page themselves.
      function stopRun(byHand) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (!run) return;
        const r = run; run = null; face(r.btn, r.label, 'play'); r.mark(); if (byHand) r.redraw(); wb.busy(false, { done: false });
      }
      function startRun(o) {
        stopRun(); run = o; face(o.btn, 'Stop', 'stop'); wb.busy(true, { label: o.name, stop: true, value: 0, max: 100 });
        const step = () => {
          raf = 0; if (!alive || run !== o) return;
          const t0 = performance.now(); let f = 0;
          do f = o.slice(); while (f < 1 && performance.now() - t0 < 10);
          if (f >= 1) { run = null; face(o.btn, o.label, 'play'); o.end(); wb.busy(false); return; }
          o.tick(still()); wb.busy(true, { value: 100 * f, max: 100 });
          raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      }
      const runButton = (id, label, start) => { const b = U.button({ id: id, label: label, icon: 'play', kind: 'primary', onClick: () => { if (run) stopRun(true); else start(b); } }); return b; };

      // ----- small controls
      const nums = kids => h('div', { class: 'num-rows' }, kids);
      // a number of the state; one of the tube or its filters makes the beam a custom one
      function numField(label, id, key, unit, lo, hi, step, after, tube) {
        const el = U.number({ id: id, label: label, unit: unit, value: st[key], min: lo, max: hi, step: step || 1, format: v => String(+v.toFixed(3)), onChange: v => { st[key] = clamp(v, lo, hi); if (tube) st.qid = 'custom'; save(); (after || update)(); } });
        dockSync.push(() => el.set(st[key])); return el;
      }
      const synced = (el, get) => { dockSync.push(() => el.set(get())); return el; };
      const table = (id, caption, head, rows) => U.table({ id: id, caption: caption, dense: true, columns: head.map((t, i) => ({ label: t, num: i > 0, rowHeader: i === 0 })), rows: rows });
      const pubQ = () => QUALS.filter(q => q.pub).map(q => [q.id, q.name]), otherQ = () => QUALS.filter(q => !q.pub).map(q => [q.id, q.name]);
      const beamPicker = key => synced(U.select({ id: 'kv-beam-' + key, label: 'Beam', items: [{ group: 'Your beam', items: [['cur', 'The beam built on the Beam page']] }, { group: 'Published qualities', items: pubQ() }, { group: 'Other qualities', items: otherQ() }], value: st[key] || 'cur', onChange: v => { st[key] = v; save(); update(); } }), () => st[key] || 'cur');
      // the beam built on the Beam page, changed from another topic
      function builtBeam(open) {
        const hintEl = h('p', { class: 'ui-hint', id: 'kv-qinfo' });
        dockSync.push(() => { hintEl.textContent = st.kvp + ' kV, ' + describeFilt() + '.'; });
        const pick = U.select({ id: 'kv-qrail', label: 'Quality', items: [{ group: 'Published qualities', items: pubQ() }, { group: 'Other qualities', items: otherQ().concat([['custom', 'Custom (built on the Beam page)']]) }], value: st.qid, onChange: v => { if (v !== 'custom') applyQuality(v); else { st.qid = 'custom'; save(); } update(); } });
        return U.group('The beam built on the Beam page', [synced(pick, () => st.qid), hintEl], { id: 'kv-g-beam', collapsible: true, open: !!open });
      }
      const ownGroup = () => U.group('Your own readings', [h('p', { class: 'ui-hint', text: 'HVL readings and an in-air calibration are on the “My readings” page.' }), U.button({ id: 'kv-goown', label: 'Open the page', icon: 'arrow-right', size: 'small', onClick: () => topics.set('own', true) })], { id: 'kv-g-own', collapsible: true, open: false });

      // the spectrum of a beam, tube and filtered, on one scale. Its K lines are named in the status line: a mark of the chart is a line and a
      // tag, and both would stand on the peaks they name.
      const kLinesShow = t => t.kLines > 0.01 * t.w.reduce((a, x) => a + x, 0) && t.E.length > t.nc;
      function spectrumSpec(b, kvp) {
        const t = b.tube, f = b.beam, nrm = Math.max.apply(null, t.w.slice(0, t.nc)) / t.dE, marks = [{ x: meanEnergy(f), label: 'mean ' + num(meanEnergy(f)) + ' keV' }];
        return { x: { label: 'Photon energy (keV)', name: 'energy', unit: 'keV', min: 0, max: kvp }, y: { label: 'Photons per keV, relative', min: 0 }, marks: marks,
          series: [{ name: 'Tube, inherent filter', color: '--ss4', dash: [6, 4], pts: specPts(t, nrm), type: 'line' }, { name: 'After the filters', color: '--s1', pts: specPts(f, nrm), type: 'line', fill: true }], label: 'X-ray spectrum before and after filtration', legendAlways: true };
      }

      // ===== 1. the tube and the beam =====
      const beamTopic = {
        dock() {
          const q = U.seg({ id: 'kv-q', label: 'Quality', hint: ' ', items: QUALS.map(x => [x.id, x.short, x.name]).concat([['custom', 'Custom', 'The numbers below, as you set them']]), value: st.qid, onChange: v => { if (v !== 'custom') applyQuality(v); else { st.qid = 'custom'; save(); } update(); } });
          q.classList.add('seg-thirds');
          const hintEl = q.querySelector('.ui-hint'); if (hintEl) { hintEl.id = 'kv-qinfo'; q.group.setAttribute('aria-describedby', 'kv-qinfo'); dockSync.push(() => { hintEl.textContent = st.kvp + ' kV, ' + describeFilt() + '.'; }); }
          const f = (label, id, key, unit, lo, hi, step) => numField(label, id, key, unit, lo, hi, step, null, true);
          return [U.group('The tube and its filters', [synced(q, () => st.qid),
            nums([f('Tube potential', 'kv-kvp', 'kvp', 'kV', 50, 300, 1), f('Anode angle', 'kv-angle', 'angle', 'deg', 10, 45, 1), f('Beryllium window (inherent)', 'kv-be', 'be', 'mm', 0, 3, 0.1),
              f('Inherent aluminium', 'kv-al0', 'al0', 'mm', 0, 5, 0.1), f('Added tin', 'kv-sn', 'sn', 'mm', 0, 3, 0.05), f('Added copper', 'kv-cu', 'cu', 'mm', 0, 3, 0.05), f('Added aluminium', 'kv-al', 'al', 'mm', 0, 10, 0.1)]),
            synced(U.seg({ id: 'kv-lines', label: 'Tungsten K lines', block: true, items: [['on', 'On'], ['off', 'Off']], value: st.lines ? 'on' : 'off', onChange: v => { st.lines = v === 'on'; st.qid = 'custom'; save(); update(); } }), () => (st.lines ? 'on' : 'off')),
            synced(U.seg({ id: 'kv-order', label: 'Order of a compound filter', block: true, items: [['ok', 'Sn, Cu, Al', 'Tin, copper, aluminium'], ['rev', 'Reversed', 'Aluminium, copper, tin']], value: st.rev ? 'rev' : 'ok', onChange: v => { st.rev = v === 'rev'; st.qid = 'custom'; save(); update(); } }), () => (st.rev ? 'rev' : 'ok'))], { id: 'kv-g-tube' }), ownGroup()];
        },
        update() {
          const b = build(cur()), t = b.tube, f = b.beam, ha = hvl(f, 'aluminium'), hc = hvl(f, 'copper');
          stageChart('spectrum', 'Photon spectrum of the beam', 'energy').set(spectrumSpec(b, st.kvp));
          wb.strip.set(beamTiles(b, st.kvp, st), { lead: ktl.hvl1 });
          status('kv-state', 'The ' + st.kvp + ' kV beam: ' + describeFilt() + '. Both curves are on one scale.' + (kLinesShow(t) ? ' The sharp peaks are the tungsten K lines.' : ''));
          say('Beam updated: ' + st.kvp + ' kV, first HVL ' + num(ha.hvl1) + ' mm aluminium, homogeneity coefficient ' + fmt.fix(ha.hc, 3) + ', mean energy ' + num(meanEnergy(f)) + ' keV');
          const trBox = h('div');
          body.appendChild(U.panel('Air-kerma transmission through aluminium', [trBox, note('The curve bends because the soft photons go first: the second half-value layer is longer than the first. A single-energy beam would give a straight line on this scale.')], { id: 'kv-p-trans' }));
          body.appendChild(U.panel('More about this beam', [U.tiles([T('kv-tile-hvlcu', 'First HVL in copper', 'mm Cu', num, { value: hc.hvl1, sub: 'narrow beam' }), T('kv-tile-eeff', 'Effective energy', 'keV', num, { value: effectiveEnergy(f, 'aluminium', ha.hvl1), sub: 'same HVL in Al' }), T('kv-tile-tubemean', 'Unfiltered mean energy', 'keV', num, { value: meanEnergy(t), sub: 'inherent filter only' }), T('kv-tile-kshare', 'Tungsten K lines in tube beam', '%', x => fmt.sig(x, 2), { value: 100 * t.kLines / t.w.reduce((a, x) => a + x, 0), sub: 'of the photons' })], { dense: true }),
            note('Half-value layers are narrow-beam and weighted by air kerma (each photon counts as its energy times the air energy-absorption coefficient), from the NIST coefficients. The homogeneity coefficient is HVL1 / HVL2: it tends to 1 as the beam hardens and approaches a single energy.'),
            fold('About the spectrum', 'Relative photons per keV, both curves on the same scale. Tungsten K line intensities and positions are approximate: direct K ionisation by the electrons is left out, and the model has no established error bound for the line intensities. The edge of a tin filter at 29.2 keV and of tungsten at 69.5 keV shows as a step.', 'kv-specnote')], { id: 'kv-p-more' }));
          body.appendChild(U.panel('Why the order of a compound filter matters', note(st.rev ? 'Reversed: the tin is now last, so its K x-rays (about 25 keV, a rough estimate here) leave with the beam and add to the soft end. ' + (b.fluor > 0 ? 'About ' + fmt.sig(100 * b.fluor, 2) + '% of the photons in the beam are tin K x-rays.' : '')
            : 'In the usual order each filter is followed by one of lower atomic number, which absorbs the K fluorescence of the one before (tin first, then copper, then aluminium nearest the patient). With only the inherent filter and no compound filter the order does not matter.'), { id: 'kv-p-order' }));
          const tmax = Math.max(1, ha.hvl1 + ha.hvl2 * 2.2);
          mkChart(trBox, { aspect: 0.55, maxH: 300 }).set({ x: { label: 'Aluminium absorber (mm)', name: 'absorber', unit: 'mm', min: 0, max: tmax }, y: { label: 'Air kerma, relative to open beam', min: 0.05, max: 1, log: true },
            series: [{ name: 'Air-kerma transmission', color: '--s1', pts: transCurve(f, 'aluminium', tmax, 60) }, { name: 'Single energy with the same first HVL', color: '--s3', dash: [5, 4], pts: [[0, 1], [tmax, Math.pow(0.5, tmax / ha.hvl1)]] }], marks: [{ x: ha.hvl1, label: 'HVL1' }], label: 'Transmission against aluminium thickness', legendAlways: true });
        } };

      // ===== 2. the virtual HVL measurement =====
      let hpts = [], hstack = 0, hkey = '', laid = false;
      // predict first: how far a poor geometry (wide beam, chamber close to the absorber) pushes the half-value layer up
      let hpred = null;
      function poorErr() {
        const beam = beamOf(st.beamH || 'cur').beam, m = st.hmat, tr = hvl(beam, m).hvl1, g = { diam: 12, dist: 4 };
        const ts = m === 'aluminium' ? [0, 0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.3, 1.7, 2.2, 3, 4] : [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1.1, 1.5, 2];
        const e = hvlFromPoints(ts.map(t => [t, t === 0 ? 1 : measure(beam, m, t, g, st.wseed)]));
        return 100 * (e / tr - 1);
      }
      function hvlPredict() {
        if (!hpred) hpred = W3.predictNow({ id: 'kv-predict-poor', prompt: 'Before you measure: with a wide beam (12 cm) and the chamber only 4 cm behind the absorber, by what percentage will the half-value layer read too high?', unit: '%', tolerance: 4, format: v => fmt.fix(v, 1) }, poorErr, () => W3.step('kv-hvl', 0));
        return hpred && hpred.el ? hpred.el : null;
      }
      function hvlMission(est, truth, n) {
        if (!isFinite(est) || !(truth > 0) || n < 4) return;
        const e = Math.abs(est / truth - 1) * 100;
        if (e <= 3) { W3.step('kv-hvl', 1); W3.step('kv-hvl', 2); W3.done('kv-hvl', { stars: e <= 0.5 ? 3 : e <= 1.5 ? 2 : 1, value: est, unit: 'mm', note: 'Your HVL ' + fmt.fix(est, 3) + ' mm against ' + fmt.fix(truth, 3) + ' mm true' }); }
      }
      const SHEETS = { aluminium: [0.1, 0.2, 0.5, 1], copper: [0.02, 0.05, 0.1, 0.25] };
      const hgeomNow = () => ({ diam: st.hdiam, dist: st.hdist });
      const htl = {};
      const hvlTopic = {
        dock() {
          return [U.group('The measurement', [beamPicker('beamH'),
            synced(U.seg({ id: 'kv-hmat', label: 'Absorber', block: true, items: [['aluminium', 'Aluminium'], ['copper', 'Copper']], value: st.hmat, onChange: v => { st.hmat = v; save(); update(); } }), () => st.hmat),
            synced(U.seg({ id: 'kv-hgeom', label: 'Geometry', block: true, hint: 'Good: a narrow beam, the chamber far away. Poor: a wide beam, the chamber close.', items: [['good', 'Good'], ['poor', 'Poor']], value: st.hgeom, onChange: v => { st.hgeom = v; if (v === 'good') { st.hdiam = 2; st.hdist = 50; } else { st.hdiam = 12; st.hdist = 4; } save(); update(); } }), () => st.hgeom),
            nums([numField('Beam diameter at the absorber', 'kv-hdiam', 'hdiam', 'cm', 0.5, 30, 0.5), numField('Absorber to chamber', 'kv-hdist', 'hdist', 'cm', 1, 100, 1)])], { id: 'kv-g-hvl' }), builtBeam(false), ownGroup()];
        },
        // the sheets are laid in the beam from the toolbar, beside the picture they change
        tools() {
          const add = i => { const s = SHEETS[st.hmat][i], beam = beamOf(st.beamH).beam; hstack = +(hstack + s).toFixed(4); hpts.push([hstack, measure(beam, st.hmat, hstack, hgeomNow(), st.wseed)]); update(); };
          const b = SHEETS[st.hmat].map((s, i) => U.button({ id: 'kv-add-' + i, label: '+ ' + s + ' mm', size: 'small', title: 'Add a sheet of this thickness', onClick: () => add(i) }));
          dockSync.push(() => b.forEach((x, i) => x.setLabel('+ ' + SHEETS[st.hmat][i] + ' mm')));
          return b.concat([U.button({ id: 'kv-hundo', label: 'Remove last', kind: 'quiet', size: 'small', onClick: () => { if (hpts.length > 1) { hpts.pop(); hstack = hpts[hpts.length - 1][0]; update(); } } }), U.button({ id: 'kv-hreset', label: 'Start again', kind: 'quiet', size: 'small', onClick: () => { hpts = [[0, 1]]; hstack = 0; update(); } })]);
        },
        update() {
          if (!st.beamH) st.beamH = 'cur';
          // readings belong to one beam: for the built beam, everything it is built from
          const key = [st.beamH === 'cur' ? JSON.stringify(cur()) : st.beamH, st.hmat, st.hgeom, st.hdiam, st.hdist].join('|');
          if (key !== hkey) { hkey = key; hpts = [[0, 1]]; hstack = 0; }
          const beam = beamOf(st.beamH).beam, m = st.hmat, truth = hvl(beam, m), geom = hgeomNow(), last = hpts[hpts.length - 1];
          const est = hvlFromPoints(hpts), got = isFinite(est), reads = hpts.map(p => [fmt.fix(p[0], 2), fmt.sig(p[1], 4), num(100 * p[1])]);
          hvlMission(est, truth.hvl1, hpts.length);
          const gShare = hpts.length > 1 ? scatterGeometry(geom.diam, geom.dist) : 0;
          if (!htl.own) { htl.own = T('kv-tile-yourhvl', 'Your HVL', '', x => fmt.fix(x, 3)); htl.diff = T('kv-tile-hdiff', 'Difference', '%', x => (x >= 0 ? '+' : '−') + fmt.fix(Math.abs(x), 1), { sub: 'from the true value' }); htl.truth = T('kv-tile-htrue', 'True narrow-beam HVL', '', num); htl.stack = T('kv-tile-hstack', 'Absorber in the beam', 'mm', x => fmt.fix(x, 2)); }
          htl.own.update({ value: got ? est : null, unit: got ? 'mm ' + MATNAME[m] : '', sub: got ? 'from your readings' : 'needs a reading below 50%' });
          htl.diff.update({ value: got ? 100 * (est / truth.hvl1 - 1) : null, unit: got ? '%' : '' }); htl.truth.update({ value: truth.hvl1, unit: 'mm ' + MATNAME[m], sub: kvOf(st.beamH) + ' kV beam, no scatter' }); htl.stack.update({ value: hstack, sub: 'reading ' + num(100 * last[1]) + '% of the open beam' });
          // before the first sheet the prediction has the strip's place where there is room for it; from the first sheet on the read-outs stand there
          if (hpts.length > 1) laid = true;
          const tier = U.tier ? U.tier() : '';
          if (!laid && hpred && hpred.el && tier && tier !== 'compact' && tier !== 'medium') wb.strip.clear(); else wb.strip.set([htl.own, htl.diff, htl.truth, htl.stack], { lead: htl.own });
          const tmax = Math.max(truth.hvl1 * 3, hstack * 1.1, 0.3);
          stageChart('hvl', 'Chamber reading against absorber', 'absorber').set({ x: { label: 'Absorber (mm ' + MATNAME[m] + ')', name: 'absorber', unit: 'mm', min: 0, max: tmax }, y: { label: 'Reading, relative to open beam', min: 0.05, max: 1.05, log: true },
            series: [{ name: 'Your readings', color: '--s1', pts: hpts.map(p => [p[0], p[1]]), width: 2, markers: 'circle' }, { name: 'Narrow-beam truth', color: '--ss4', dash: [5, 4], pts: transCurve(beam, m, tmax, 50) }], marks: [{ x: truth.hvl1, label: 'true HVL' }], label: 'Half-value layer measurement', legendAlways: true });
          status('kv-state', hpts.length > 1 ? 'Absorber ' + fmt.fix(hstack, 2) + ' mm: the chamber reads ' + num(100 * last[1]) + '% of the open beam.' : 'No absorber in the beam yet. Add sheets from the toolbar.');
          // the same thicknesses read with no scatter show how much of the error the steps alone make; copper is too strong for a soft beam when even its thinnest sheet is too thick
          const plain = got ? hvlFromPoints(hpts.map(p => [p[0], reading(beam, m, p[0], 0)])) : NaN, k = got ? hpts.findIndex(p => p[0] >= est) : -1;
          const finest = m === 'copper' && k > 0 && hpts[k][0] - hpts[k - 1][0] < SHEETS.copper[0] * 1.01 ? 'This is the thinnest copper sheet: use aluminium for this soft beam.' : '';
          wb.words(h('span', { id: 'kv-hmsg', text: got ? hvlVerdict(est, truth.hvl1, isFinite(plain) ? plain / truth.hvl1 - 1 : 0, finest) : 'Add sheets until the reading falls below 50%; the HVL is then found by interpolating on the logarithm of the reading.' }));
          body.appendChild(U.panel('Readings', table('kv-hreads', 'Chamber readings against absorber', ['Absorber, mm', 'Reading (relative)', 'Reading, %'], reads), { id: 'kv-p-reads' }));
          body.appendChild(U.panel('What the chamber sees', note('The chamber reads air kerma. A thin absorber also scatters photons toward the chamber; the scatter added here is the singly scattered share, using the Klein-Nishina cross-section and a Thomson-shaped angular spread (' + (gShare ? 'about ' + fmt.sig(100 * gShare, 2) + '% of the Compton interactions per unit thickness for this geometry' : 'no absorber yet') + '). Readings carry a repeatable noise of about 0.15%.'), { id: 'kv-p-hnote' }));
        } };

      // ===== 3. dose in water =====
      const MC = { res: [], runs: [], n: 0, N: 0, status: '', key: '' };
      const doseIds = () => (st.sel.length ? st.sel : ['k100']);
      const shortOf = id => (id === 'cur' ? 'Beam page' : QUALS.find(q => q.id === id).short);
      // the set-up a run was made with. Its results keep the name and the numbers of their own beam, and the status line says when the page has
      // moved on. The histories box is left out: more histories are the same set-up.
      const doseKey = () => { const ids = doseIds().slice().sort(); return JSON.stringify([ids, st.mdiam, st.mssd, ids.includes('cur') ? cur() : 0]); };
      const mcText = () => (MC.status || 'Not run yet.') + (MC.N && !/^Done/.test(MC.status) ? ' ' + fmt.count(MC.n) + ' of ' + fmt.count(MC.N) + ' histories.' : '') + (/^(Done|Stopped)/.test(MC.status) && MC.key !== doseKey() ? ' The set-up has changed: run again.' : '');
      const doseTopic = {
        dock() {
          const changed = () => { stopRun(); MC.res = []; MC.N = 0; MC.n = 0; MC.status = ''; update(); };
          const sel = U.seg({ id: 'kv-sel', label: 'Qualities to compare', hint: 'At most four.', multi: true, items: QUALS.map(q => [q.id, q.short, q.name]).concat([['cur', 'Beam page', 'The beam built on the Beam page']]), value: st.sel, onChange: v => { if (v.length > 4) { sel.set(st.sel); BL.toast('At most four qualities at a time.'); return; } st.sel = v; save(); update(); } });
          sel.classList.add('seg-thirds');
          return [U.group('The runs', [synced(sel, () => st.sel), nums([numField('Applicator diameter', 'kv-mdiam', 'mdiam', 'cm', 1, 10, 0.5, changed), numField('Source to surface distance', 'kv-mssd', 'mssd', 'cm', 10, 50, 1, changed)]),
            synced(U.seg({ id: 'kv-mn', label: 'Histories per quality', block: true, items: [[200000, '0.2 M'], [500000, '0.5 M'], [1000000, '1 M'], [2000000, '2 M']], value: st.mn, onChange: v => { st.mn = +v; save(); update(); } }), () => st.mn)], { id: 'kv-g-dose' }), builtBeam(false), ownGroup()];
        },
        tools() { return [runButton('kv-run', 'Run the Monte Carlo', startDose)]; },
        update() { drawDose(); } };
      function startDose(btn) {
        const ids = doseIds(), diam = st.mdiam, ssd = st.mssd;
        MC.res = []; MC.runs = ids.map(id => { const bm = beamOf(id), kv = kvOf(id); return { id: id, kv: kv, name: nameOf(id), short: id === 'cur' ? 'Beam page, ' + kv + ' kV' : shortOf(id), hcu: hvl(bm.beam, 'copper').hvl1, job: mcJob({ spec: bm.beam, diam: diam, ssd: ssd, depth: kv > 120 ? 12 : 6 }), target: st.mn }; });
        MC.diam = diam; MC.ssd = ssd; MC.n = 0; MC.N = st.mn * ids.length; MC.status = 'Running.'; MC.key = doseKey();
        let k = 0, tick = 0;
        const results = () => { MC.res = MC.runs.map(r => ({ id: r.id, kv: r.kv, name: r.name, short: r.short, hcu: r.hcu, res: mcResult(r.job) })); };
        keepFocus(drawDose);
        startRun({ btn: btn, name: 'Depth-dose run', label: 'Run the Monte Carlo', mark: () => { MC.status = 'Stopped.'; results(); }, redraw: () => keepFocus(drawDose),
          slice() { const r = MC.runs[k]; mcRun(r.job, 1000); if (r.job.nb * r.job.bn >= r.target) k++; MC.n = MC.runs.reduce((a, x) => a + x.job.nb * x.job.bn, 0); return k >= MC.runs.length ? 1 : Math.min(0.999, MC.n / MC.N); },
          tick(quiet) { status('kv-progtxt', mcText()); if (++tick % 25 === 0 && !quiet) { results(); if (MC.res.length && MC.res[0].res.z.length) updateDoseChart(); } },
          end() { MC.status = 'Done: ' + fmt.count(MC.n) + ' histories.'; results(); keepFocus(drawDose); } });
      }
      function drawDose() {
        const ids = doseIds(), done = MC.res.filter(r => isFinite(r.res.bsf)), diam = MC.diam, comparable = MC.ssd === 15, inTable = diam >= PUB.diams[0] && diam <= PUB.diams[PUB.diams.length - 1];      // outside its applicators the table has no value
        BL.clear(body);
        status('kv-progtxt', mcText());
        updateDoseChart();
        wb.strip.set(done.length ? done.map(r => { const p = pddAt(r.res, 2); return T('kv-tile-bw-' + r.id, 'Backscatter factor, ' + r.short, '', x => fmt.fix(x, 3), { value: r.res.bsf, sub: '± ' + fmt.fix(r.res.bsfErr, 3) + (isFinite(p.v) ? '; dose at 2 cm ' + num(p.v) + '% of surface' : '') }); })
          : ids.map(id => { const b = beamOf(id).beam; return T('kv-tile-first-' + id, 'First HVL, ' + shortOf(id), 'mm Al', num, { value: hvl(b, 'aluminium').hvl1, sub: 'mean energy ' + num(meanEnergy(b)) + ' keV' }); }), { lead: 0 });
        const out = h('div', { class: 'wb-slot', id: 'kv-doseout' }); body.appendChild(out);
        if (done.length) {
          // depth-dose table against the published columns (SSD 15 cm only)
          const rows = [];
          for (const r of done) {
            const q = r.id === 'cur' ? null : QUALS.find(x => x.id === r.id);
            for (const z of PUB.depths) {
              const p = pddAt(r.res, z); if (!isFinite(p.v)) continue;
              const pub = q && q.pub && comparable && inTable ? pubPDD(q.pub, z, diam) : NaN;
              rows.push([r.short, fmt.fix(z, 1), num(p.v) + ' ± ' + fmt.sig(p.u, 2), isFinite(pub) ? num(pub) : 'no reference value', isFinite(pub) ? (p.v - pub >= 0 ? '+' : '') + fmt.fix(p.v - pub, 1) : '–']);
            }
          }
          out.appendChild(U.panel('Depth dose against published values', [table('kv-pddtable', 'Depth dose, Monte Carlo and published', ['Quality', 'Depth, cm', 'Monte Carlo, %', 'Published, %', 'Difference, points'], rows),
            inTable ? null : note('The published table covers applicators of ' + PUB.diams[0] + ' to ' + PUB.diams[PUB.diams.length - 1] + ' cm at SSD 15 cm. No reference value or difference is shown outside that diameter range; the table is not extrapolated.', 'kv-pddrange'),
            fold('Where the published values come from, and why they differ', 'Published: ' + PUB.cite + ' (Table 7, a commissioned 50 to 100 kV skin unit, SSD 15 cm; columns between the tabulated applicator diameters are interpolated here). The qualities are matched to the vendor half-value layers, but the unit\'s filtration is not stated, so the spectrum shape differs. The engine is a 2D slice with a strip standing in for the circular applicator. In these runs the Monte Carlo depth dose is typically higher than the published one, by several percentage points at both 50 and 100 kV. Part of that is the model: the photon tables start at 10 keV, so the soft tail that a real 50 kV beam has below 10 keV (which is absorbed in the first fraction of a millimetre and makes the surface dose higher) is missing. Nothing has been tuned to close the gap. It is also a lesson: a half-value layer does not fix a depth dose.', 'kv-pddnote')], { id: 'kv-p-pdd' }));
          const brow = done.map(r => {
            const q = r.id === 'cur' ? null : QUALS.find(x => x.id === r.id), pb = q && q.pub ? PUB.bw[q.pub] : null, hcu = r.hcu;
            const t1 = tg61Bw(hcu, diam, 10), t2 = tg61Bw(hcu, diam, 100);
            return [r.short, fmt.fix(r.res.bsf, 3) + ' ± ' + fmt.fix(r.res.bsfErr, 3),
              pb && comparable && Math.abs(diam - 5) < 0.01 ? fmt.fix(pb[0], 3) + ' to ' + fmt.fix(pb[1], 3) : (pb ? 'for 5 cm only' : 'no reference value'),
              isFinite(t1) ? fmt.fix(Math.min(t1, t2), 3) + ' to ' + fmt.fix(Math.max(t1, t2), 3) : 'outside', num(hcu)];
          });
          out.appendChild(U.panel('Backscatter factor', [table('kv-bwtable', 'Backscatter factor, Monte Carlo and published', ['Quality', 'Monte Carlo', 'Sheu 2015', 'Table IVb', 'HVL, mm Cu'], brow),
            note('Monte Carlo: B_w, the surface dose over the free-in-air collision kerma. Sheu 2015: TG-61 by HVL, 5 cm applicator, SSD 15 cm. Table IVb: the subset of the TG-61 table read, SSD 10 to 100 cm; “outside” is outside it. HVL: the first one, in copper.'),
            fold('How B_w is found, and its sources', 'B_w is the surface dose in the phantom divided by the water collision kerma in free air at the same point; the Monte Carlo value is fitted over the first 1.5 cm. Sources: ' + PUB.cite + ' (Table 4); ' + PUB.tg61.cite + ' The table subset read covers HVLs of 0.1 to 5 mm Cu and field diameters of 1 to 20 cm at SSDs of 10 and 100 cm, so the 50 to 100 kV qualities lie outside it; the range shown is its SSD 10 and SSD 100 cm values at this HVL and diameter. Backscatter grows with field size and falls as the beam hardens beyond about 1 mm Cu.', 'kv-bwnote')], { id: 'kv-p-bw' }));
        }
        body.appendChild(U.panel('Dose in water: the Monte Carlo engine', note('A point source at the SSD irradiates a water phantom through a strip beam standing in for the applicator; its width depends on photon energy and applicator diameter, chosen to minimise the dose difference from the circle at 0 to 5 cm depth (BM-GEOM-001). This geometry comparison uses the engine against itself. In the recorded checks, the difference reached about 3.2% (50 kV, 2 cm applicator, at 5 cm depth); this is not an error bound for every beam or set-up. The engine has no fluorescence and is a 2D slice, and the runs on this page leave out coherent (Rayleigh) scattering in water. Depth doses are given relative to the surface dose, which includes backscatter. Uncertainties are one standard error from the batches.'), { id: 'kv-p-engine' }));
      }
      function updateDoseChart() {
        const c = stageChart('dose', 'Percentage depth dose', 'depth'), series = [], cols = ['--s1', '--ss4', '--s3', '--s2'];
        const el = BL.$('kv-pane-dose-title'); if (el) el.textContent = 'Percentage depth dose, ' + (MC.N ? MC.diam : st.mdiam) + ' cm applicator, SSD ' + (MC.N ? MC.ssd : st.mssd) + ' cm';
        MC.res.forEach((r, i) => { if (!r.res.z.length) return; const pts = []; for (let k = 0; k < r.res.z.length; k++) if (r.res.z[k] <= (r.kv > 120 ? 8 : 5)) pts.push([r.res.z[k], r.res.pdd[k]]); series.push({ name: r.name.split(',')[0], color: cols[i % 4], pts: pts }); });
        c.set({ x: { label: 'Depth in water (cm)', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'Dose, % of surface dose', unit: '%', min: 0, max: 100 }, series: series, label: 'Percentage depth dose', empty: 'Run the Monte Carlo to see depth doses.', legendAlways: true });
      }

      // ===== 4. tissue and shielding =====
      let shield = null, shieldBtn = null;
      const EDGE_TITLE = 'Dose across the edge of a lead shield';
      const tissueTopic = {
        dock() {
          return [U.group('Beam and lead', [beamPicker('tq'), nums([numField('Lead thickness', 'kv-pb', 'pbmm', 'mm', 0.05, 5, 0.05)])], { id: 'kv-g-tissue' }),
            U.group('Edge of a lead shield', nums([numField('Applicator diameter', 'kv-sdiam', 'sdiam', 'cm', 1, 8, 0.5), numField('Source to surface distance', 'kv-sssd', 'sssd', 'cm', 10, 50, 1)]), { id: 'kv-g-edge' }), builtBeam(false), ownGroup()];
        },
        tools() {
          shieldBtn = runButton('kv-shield-run', 'Run the edge profile', b => { if (st.tview !== 'edge') { st.tview = 'edge'; save(); update(); } startShield(b, beamOf(st.tq).beam); });
          const view = U.seg({ id: 'kv-tview', ariaLabel: 'Picture shown', size: 'small', items: [['bone', 'Tissue', 'Bone and muscle'], ['lead', 'Lead', 'Transmission through lead'], ['edge', 'Edge', 'Edge of a lead shield']], value: st.tview, onChange: v => { st.tview = v; save(); linkNow(); update(); } });
          return [shieldBtn, synced(view, () => st.tview)];
        },
        update() {
          const bm = beamOf(st.tq).beam, wat = mat('water'), bone = mat('bone'), mus = mat('muscle'), view = st.tview;
          shieldBtn.hidden = view === 'bone';
          const who = st.tq === 'cur' ? 'the beam built on the Beam page, ' + st.kvp + ' kV, ' + describeFilt() : nameOf(st.tq);
          const firstHvl = () => beamTiles({ beam: bm }, kvOf(st.tq), beamParams(st.tq))[0];
          if (view === 'edge') drawShield();
          else if (view === 'lead') {
            const Tr = transmission(bm, 'lead', st.pbmm), t5 = thicknessFor(bm, 'lead', 0.05), t1 = thicknessFor(bm, 'lead', 0.01);
            const cs = [['cur', '--s1'], ['k50', '--ss4'], ['k100', '--s3'], ['k250', '--s2']];
            stageChart('lead', 'Air-kerma transmission through lead', 'lead').set({ x: { label: 'Lead (mm)', name: 'lead', unit: 'mm', min: 0, max: 3 }, y: { label: 'Air-kerma transmission', min: 1e-4, max: 1, log: true }, marks: st.pbmm <= 3 ? [{ x: st.pbmm, label: 'your sheet' }] : [],
              series: cs.map(q => ({ name: q[0] === 'cur' ? 'Selected beam' : shortOf(q[0]), color: q[1], pts: transCurve(q[0] === 'cur' ? bm : qBeam(q[0]).beam, 'lead', 3, 40) })), label: 'Lead transmission', legendAlways: true });
            wb.strip.set([T('kv-tile-pbt', 'Air-kerma transmission', '%', num, { value: 100 * Tr, sub: 'through ' + fmt.fix(st.pbmm, 2) + ' mm of lead' }), T('kv-tile-pb5', 'Lead for 5% transmission', 'mm', x => fmt.sig(x, 2), { value: t5, sub: 'narrow beam' }), T('kv-tile-pb1', 'Lead for 1% transmission', 'mm', x => fmt.sig(x, 2), { value: t1, sub: 'narrow beam' }), firstHvl()], { lead: 0 });
            status('kv-state', 'Beam: ' + who + '.');
          } else {
            const rb = [], rm = [];
            for (let e = 10; e <= 300; e += 2) { rb.push([e, bone.en(e) / wat.en(e)]); rm.push([e, mus.en(e) / wat.en(e)]); }
            let pk = rb[0]; for (const p of rb) if (p[1] > pk[1]) pk = p;
            stageChart('bone', 'Bone and muscle against water', 'energy').set({ x: { label: 'Photon energy (keV)', name: 'energy', unit: 'keV', min: 10, max: 300 }, y: { label: 'Mass energy-absorption ratio to water', min: 0.5 },
              series: [{ name: 'Bone / water', color: '--s1', pts: rb }, { name: 'Muscle / water', color: '--ss4', pts: rm }], marks: [{ x: pk[0], label: 'peak' }], label: 'Bone and muscle to water energy-absorption ratios', legendAlways: true });
            wb.strip.set([T('kv-tile-bonepeak', 'Peak of bone / water', 'at ' + pk[0] + ' keV', x => fmt.fix(x, 2), { value: pk[1], sub: 'ratio of energy absorbed per gram' }), T('kv-tile-bonebeam', 'Bone / water for this beam', '', x => fmt.fix(x, 3), { value: enRatio(bm, 'bone', 'water'), sub: 'over its spectrum' }), T('kv-tile-musbeam', 'Muscle / water for this beam', '', x => fmt.fix(x, 3), { value: enRatio(bm, 'muscle', 'water'), sub: 'over its spectrum' }), firstHvl()], { lead: 0 });
            status('kv-state', 'Beam: ' + who + '.');
          }
          const parts = {
            bone: U.panel('Why bone takes more dose', note('The ratio of mass energy-absorption coefficients is the dose to the tissue per unit photon fluence relative to water. Photoelectric absorption goes as about Z cubed over E cubed, so the calcium in bone absorbs far more than water at low energy: bone receives several times the dose of the neighbouring soft tissue below about 100 keV, and the ratio falls towards 1 (Compton interactions depend on electrons per gram, which are almost the same) above about 200 keV. Muscle stays within a few per cent of water. Bone is the engine\'s cortical bone (NIST tables); muscle is NIST skeletal muscle (ICRU 44). The ratio of the dose at a bone surface also depends on electron range: bone more than a few tenths of a millimetre thick behind a soft-tissue interface is within the electron equilibrium that this page assumes.'), { id: 'kv-p-bone' }),
            lead: U.panel('Lead: transmission, eye shields and cut-outs', note('Narrow-beam, primary photons only. Lead has its K edge at 88 keV: a beam with plenty of photons just above it is attenuated much more than one just below it, so the transmission curve is not a straight line. The wedge between the curves for different qualities shows why a thickness chosen for 100 kV can be too thin at 250 kV.'), { id: 'kv-p-lead' }),
            edge: U.panel('The edge of a lead shield (Monte Carlo)', note('A lead sheet of the thickness above covers the upper half of the beam, sitting on water. The chart shows the dose averaged over 1 to 6 mm below the sheet, relative to the same position with no lead. Under the lead the dose falls to the transmitted primary plus scatter from the open half, which dominates for a thick sheet; beside the edge on the open side it is lower than in the open field, because the lead no longer returns scatter from the covered side (the loss of backscatter and side scatter at the edge). In this engine electrons stop where they are made, so the extra dose a patient receives from electrons that leave the lead (photoelectrons from the lead surface, which can add substantially to the dose within a fraction of a millimetre of the interface) is not simulated. In practice a lead shield on the surface is coated or backed with a lower-atomic-number layer (wax, plastic or aluminium) on the skin side. About 1 mm stops those electrons, but hardly any of the lead K x-rays. This estimate is for a thin sheet at the skin surface, not a shield inside the eyelid.'), { id: 'kv-p-edge' }) };
          body.appendChild(parts[view]); body.appendChild(standOffPanel(bm)); for (const k of ['bone', 'lead', 'edge']) if (k !== view) body.appendChild(parts[k]);
        } };
      // a small calculation with its own two numbers: the numbers it gives stand beside them
      function standOffPanel(bm) {
        const out = h('div'), draw = () => { const f = standOff(st.nom, st.gap); BL.clear(out); out.appendChild(U.tiles([T('kv-tile-dist', 'Distance to the surface', 'cm', x => fmt.fix(x, 1), { value: st.nom + st.gap, sub: 'nominal plus the gap' }), T('kv-tile-inv', 'Inverse-square factor', '', x => fmt.fix(x, 4), { value: f, sub: 'relative to nominal' }), T('kv-tile-rate', 'Dose-rate change', '%', x => (x >= 0 ? '+' : '−') + fmt.fix(Math.abs(x), 1), { value: 100 * (f - 1), sub: 'from distance alone' }), T('kv-tile-gaploss', 'Extra air kerma loss in the gap', '%', x => fmt.fix(x, 2), { value: 100 * (1 - transmission(bm, 'air', Math.abs(st.gap) * 10)), sub: 'this beam' })], { dense: true })); };
        const own = (label, id, key, lo, hi, step) => U.number({ id: id, label: label, unit: 'cm', value: st[key], min: lo, max: hi, step: step, onChange: v => { st[key] = clamp(v, lo, hi); save(); draw(); } });
        draw();
        return U.panel('Stand-off and stand-in', [h('div', { class: 'grid tight' }, own('Nominal source to surface distance', 'kv-nom', 'nom', 5, 60, 1), own('Surface beyond nominal (negative: nearer)', 'kv-gap', 'gap', -3, 20, 0.5)), out,
          note('The dose rate follows the inverse square of the distance from the focal spot. A bulge such as a nose that stands in toward the tube raises the dose rate (stand-in, negative gap); a surface that falls away, or an applicator that does not touch the skin, lowers it (stand-off). The depth dose also changes slightly with distance, which this simple factor ignores. The loss in the air gap is small at these energies.')], { id: 'kv-p-gap' });
      }
      // the set-up a run was made with: the curve and its numbers stay until the next run, so the status line says when they are of another set-up
      const shieldKey = () => JSON.stringify([st.pbmm, st.sdiam, st.sssd, st.tq, st.tq === 'cur' ? cur() : 0]);
      function shieldText() {
        if (!shield) return 'Not run yet. A lead sheet covers half of the beam, sitting on water.';
        const lead = fmt.sig(shield.mm, 3) + ' mm of lead.', other = !/^Running/.test(shield.status) && shield.key !== shieldKey() ? ' The set-up has changed: run again.' : '';
        return (/^Done/.test(shield.status) ? shield.status + ', ' : shield.status + ' ' + fmt.count(shield.jl.nb * shield.jl.bn) + ' of ' + fmt.count(shield.N) + ' histories, ') + lead + other;
      }
      function startShield(btn, bm) {
        const o = { spec: bm, diam: st.sdiam, ssd: st.sssd, tmm: st.pbmm, depth: 1.5, win: [0.1, 0.6] };
        const jl = shieldJob(o, true), jo = shieldJob(o, false), N = 300000;
        shield = { jl: jl, jo: jo, N: N, res: null, status: 'Running.', mm: st.pbmm, key: shieldKey(), prim: 100 * transmission(bm, 'lead', st.pbmm) };
        let tick = 0; drawShield();
        startRun({ btn: btn, name: 'Shield-edge run', label: 'Run the edge profile', mark: () => { shield.status = 'Stopped.'; if (jl.nb) shield.res = shieldResult(jl, jo, 2.5); }, redraw: drawShield,
          slice() { shieldRun(jl, 1000); shieldRun(jo, 1000); return jl.nb * jl.bn / N; },
          tick(quiet) { status('kv-sprog', shieldText()); if (++tick % 20 === 0 && !quiet) { shield.res = shieldResult(jl, jo, 2.5); if (shield.res.x.length) pic.set(shieldSpec()); } },
          end() { shield.res = shieldResult(jl, jo, 2.5); shield.status = 'Done: ' + fmt.count(N) + ' histories in each run'; drawShield(); } });
      }
      function drawShield() {
        const R = shield && shield.res, none = !(R && R.x.length);
        stageChart('edge', EDGE_TITLE, 'position').set(shieldSpec());
        status('kv-sprog', shieldText());
        let under = NaN, open = NaN, half = NaN, prim = 100 * transmission(beamOf(st.tq).beam, 'lead', st.pbmm);
        if (!none) {
          half = 0.5 * shield.jl.wid; const pts = R.x.map((x, i) => [x, R.r[i], R.u[i]]), avg = a => (a.length ? a.reduce((s, p) => s + p[1], 0) / a.length : NaN);          // no bin in the window: no number, not zero
          under = 100 * avg(pts.filter(p => p[0] > 0.3 && p[0] < half - 0.2)); open = 100 * avg(pts.filter(p => p[0] < -0.1 && p[0] > -0.4)); prim = shield.prim;
        }
        wb.strip.set([T('kv-tile-under', 'Under the lead', isFinite(under) ? '% of open' : '', x => fmt.sig(x, 2), { value: under, sub: none || isFinite(under) ? 'from 3 mm under the lead to 2 mm before the beam edge' : 'the beam ends ' + fmt.fix(10 * half, 1) + ' mm under the lead, too close for this number: use an applicator of 3 cm or more' }), T('kv-tile-open', 'Open side', none ? '' : '% of open', num, { value: open, sub: 'within 4 mm of the edge' }), T('kv-tile-prim', 'Narrow-beam primary transmission', '%', x => fmt.sig(x, 2), { value: prim, sub: 'no scatter' })], { lead: 0 });
      }
      function shieldSpec() {
        const R = (shield && shield.res) || { x: [], r: [], u: [] };
        return { x: { label: 'Distance from the shield edge (cm; positive: under the lead)', name: 'position', unit: 'cm', min: -2.5, max: 2.5 }, y: { label: 'Dose relative to no lead', min: 1e-3, max: 1.5, log: true },
          series: [{ name: 'Dose, shielded / open', color: '--s1', pts: R.x.map((x, i) => [x, Math.max(1e-3, R.r[i])]) }], marks: [{ x: 0, label: 'edge' }], label: 'Dose across the edge of a lead shield', empty: 'Run the edge profile.' };
      }

      // ===== 5. dosimetry worksheets =====
      const ENTRY = { air: [['M', 'Mean reading M', 'nC/min'], ['kTP', 'k_TP', ''], ['kpol', 'k_pol', ''], ['kion', 'k_ion', ''], ['bw', 'B_w', ''], ['ratio', '(μ_en/ρ) water to air', ''], ['D0', 'Dose rate to water at the surface', 'Gy/min']],
        phantom: [['M', 'Mean reading M', 'nC/min'], ['kTP', 'k_TP', ''], ['kpol', 'k_pol', ''], ['kion', 'k_ion', ''], ['ratio', '(μ_en/ρ) water to air at 2 cm', ''], ['D2', 'Dose rate to water at 2 cm', 'Gy/min'], ['D0', 'Dose rate at the surface', 'Gy/min']] };
      let wsShow = false, wsCheck = null;
      let wsPeek = false;
      function dosimMission(c) {
        const keys = Object.keys(c || {}); if (!keys.length) return;
        const all = keys.every(k => c[k].ok), d0 = c.D0 && c.D0.ok;
        if (!d0) { W3.progress('kv-dosim', keys.filter(k => c[k].ok).length / keys.length, 'Some lines are off: read the messages'); return; }
        W3.step('kv-dosim', 2);
        W3.done('kv-dosim', { stars: all ? (wsPeek ? 2 : 3) : 1, note: all ? 'Every entry right' : 'Dose rate right; some intermediate lines were not' });
      }
      // the two paper exercises keep the spectrum of their own beam on the stage: the half-value layer under it is what their tables are entered with
      function qualityStage(id, words) {
        const b = qBeam(id);
        stageChart('spectrum', 'Photon spectrum of the beam', 'energy').set(spectrumSpec(b, kvOf(id)));
        wb.strip.set(beamTiles(b, kvOf(id), qParams(id)), { lead: ktl.hvl1 });
        status('kv-state', words);
      }
      const dosimTopic = {
        dock() {
          const again = () => { wsCheck = null; wsShow = false; };
          const wq = U.seg({ id: 'kv-wq', label: 'Quality', items: QUALS.filter(q => q.pub).map(q => [q.id, q.short, q.name]), value: st.wq, onChange: v => { st.wq = v; again(); save(); update(); } }); wq.classList.add('seg-thirds');
          return [U.group('The exercise', [synced(U.select({ id: 'kv-wmode', label: 'Protocol', items: [['air', 'TG-61 in air'], ['phantom', 'TG-61 in phantom'], ['trsl', 'TRS-398 low energy'], ['trsm', 'TRS-398 medium energy'], ['ipemb', 'IPEMB']], value: st.wmode, onChange: v => { st.wmode = v; again(); save(); linkNow(); update(); } }), () => st.wmode), synced(wq, () => st.wq),
            h('div', { class: 'row' }, U.button({ id: 'kv-wsnew', label: 'New measurement', icon: 'repeat', size: 'small', onClick: () => { st.wseed++; again(); wsPeek = false; save(); update(); } }))], { id: 'kv-g-ws' }), ownGroup()];
        },
        update() {
          const mode = st.wmode, ipemb = mode === 'ipemb', chain = mode === 'phantom' || mode === 'trsm' ? 'phantom' : 'air';
          qualityStage(st.wq, ipemb ? 'The IPEMB code, briefly: the text is below.' : 'The beam of this worksheet. The measurement and the worksheet are below.');
          if (ipemb) { body.appendChild(U.panel('The IPEMB code of practice, briefly', [h('p', { class: 'prose', text: 'The UK code (IPEMB 1996) covers x-rays up to 300 kV generating potential and divides the calibration by beam quality: a parallel-plate chamber at the surface for beams of half-value layer 0.035 to 1.0 mm Al; a chamber in air for 1.0 to 8.0 mm Al; and a chamber at 2 cm depth in a water phantom for 0.5 to 4 mm Cu. The addendum (Aukett 2005) changes the chamber factor for the very-low-energy range from 1 to tabulated values of 1.01 to 1.07, and allows the dose to be determined either at 2 cm depth or at the surface in the medium-energy range. Those ranges and the addendum change come from the abstracts; consult the original code for the equations and factor tables.' }), note('Sources: ' + BL.REFS.ipemb1996.cite + ' ' + BL.REFS.aukett2005.cite)], { id: 'kv-p-ipemb', span: 'all' })); return; }
          const sc = scenario(chain, st.wq, st.wseed);
          const banner = {
            air: 'The in-air (backscatter) method, as printed on slide 25 of the TG-61 overview slides by the protocol\'s chair (the slides were read, the protocol text was not): D_w = M N_K (μ_en/ρ)_w,air P_stem,air B_w, with M the corrected reading. The protocol recommends it for a point on the surface, 40 to 300 kV. P_stem,air is a given entry of 1.000 here. B_w and the energy-absorption ratio are the values Sheu et al. used for this quality (their Table 4, taken from TG-61 by HVL).',
            phantom: 'The in-phantom method, as printed on slide 27 of the TG-61 overview slides (the slides were read, the protocol text was not): D_w = M N_K (μ_en/ρ)_w,air P_sheath P_Q,cham, at 2 cm depth, recommended for a point at depth from 100 to 300 kV. P_sheath and P_Q,cham are given entries of 1.000 here: the protocol\'s chamber-factor table could not be read cleanly. The water-to-air ratio at 2 cm is calculated in this program from the spectrum after 2 cm of water (primary photons, NIST coefficients).',
            trsl: 'The TRS-398 kilovoltage sections were not available when this page was written, so their equations and factor tables are not reproduced. This exercise practises the measurement chain the low-energy methods share: reading corrections, calibration coefficient, conversion to dose in water at the surface. It uses this program\'s in-air chain (the TG-61 form); use TRS-398 itself for the factors.',
            trsm: 'The TRS-398 kilovoltage sections were not available when this page was written, so their equations and factor tables are not reproduced. This exercise practises the chain for a measurement at 2 cm depth in water, using this program\'s in-phantom chain (the TG-61 form); use TRS-398 itself for the factors.' }[mode];
          const given = [['Quality', nameOf(st.wq)], ['Applicator and distance', '5 cm applicator, SSD 15 cm'], ['Calibration coefficient N_K', fmt.sig(sc.NK, 4) + ' mGy per nC (a Farmer-type chamber, typical size)'], ['Reference conditions of N_K', sc.T0 + ' C and ' + sc.P0 + ' kPa'], ['Temperature and pressure now', sc.T + ' C, ' + sc.P + ' kPa'],
            ['Readings at +' + sc.V1 + ' V (nC in 1 min)', sc.readings.join(', ')], ['Reading at -' + sc.V1 + ' V', String(sc.Mneg)], ['Reading at +' + sc.V2 + ' V', String(sc.M2)]];
          if (chain === 'air') given.push(['P_stem,air (given)', '1.000'], ['B_w for this quality (Sheu 2015, Table 4)', fmt.fix(PUB.bw[sc.kv][0], 3) + ' to ' + fmt.fix(PUB.bw[sc.kv][1], 3) + ' (use the mean)'], ['(μ_en/ρ) water to air, in air', fmt.fix(PUB.mu[sc.kv][0], 3) + ' to ' + fmt.fix(PUB.mu[sc.kv][1], 3) + ' (use the mean)']);
          else given.push(['P_sheath and P_Q,cham (given)', '1.000'], ['Depth dose at 2 cm, 5 cm applicator (Sheu 2015, Table 7)', num(sc.pdd2) + '%'], ['Water-to-air ratio at 2 cm', 'calculate: enter your own, or press Show working']);
          const entries = {}, ents = ENTRY[chain];
          const fields = ents.map(e => { const i = h('input', { class: 'input num', id: 'kv-ws-' + e[0], type: 'text', inputmode: 'decimal', autocomplete: 'off' }); entries[e[0]] = i; return U.field(e[1] + (e[2] ? ' (' + e[2] + ')' : ''), i, { id: 'kv-ws-' + e[0] }); });
          const resBox = h('div', { class: 'stack', id: 'kv-wsres' });
          const showRes = () => {
            BL.clear(resBox);
            if (wsCheck) { const g = h('div', { class: 'row' }); for (const k of Object.keys(wsCheck)) { const c = wsCheck[k]; g.appendChild(U.badge(k + (c.ok ? ' ok' : isFinite(c.got) ? ' is off: expected about ' + fmt.sig(c.want, 4) : ' missing'), c.ok ? 'good' : 'bad')); } resBox.appendChild(g); if (wsCheck.D0 && wsCheck.D0.ok) resBox.appendChild(h('p', { class: 'prose', id: 'kv-wsok', text: 'The surface dose rate matches the hidden true output within ' + fmt.sig(100 * WS_TOL.D0, 2) + '%.' })); }
            if (wsShow) resBox.appendChild(h('div', { class: 'kv-work', id: 'kv-work', text: workingLines(sc).join('\n') }));
          };
          const told = () => { const k = Object.keys(wsCheck); heard(k.filter(x => wsCheck[x].ok).length + ' of ' + k.length + ' entries are right' + (wsCheck.D0 && wsCheck.D0.ok ? ', the surface dose rate among them' : '')); };
          const ctl = h('div', { class: 'row' }, U.button({ id: 'kv-wscheck', label: 'Check my entries', kind: 'primary', onClick: () => { const e = {}; for (const k of Object.keys(entries)) e[k] = entries[k].value; wsCheck = checkEntries(sc, e); dosimMission(wsCheck); showRes(); told(); } }),
            U.button({ id: 'kv-wswork', label: wsShow ? 'Hide working' : 'Show working', onClick: (ev, b) => { wsShow = !wsShow; b.setLabel(wsShow ? 'Hide working' : 'Show working'); if (wsShow) wsPeek = true; showRes(); } }));
          body.appendChild(U.panel('The measurement', [table('kv-given', 'What was measured and what is given', ['Item', 'Value'], given), note('The correction for recombination uses 1/M = 1/M_sat + c/V^2 (a continuous beam), derived and applied in this program; the true output is hidden and is set by this measurement\'s seed (' + sc.seed + ').')], { id: 'kv-p-given' }));
          body.appendChild(U.panel('Your worksheet', [h('div', { class: 'grid tight' }, fields), ctl, resBox], { id: 'kv-p-ws' }));
          body.appendChild(U.panel('What the protocol gives', [h('p', { class: 'prose', id: 'kv-wsbanner', text: banner }), fold('References', 'References: ' + PUB.tg61.cite + ' ' + PUB.cite + ' ' + BL.REFS.tg61.cite + ' ' + BL.REFS.trs398.cite, 'kv-wsrefs')], { id: 'kv-p-protocol', span: 'all' }));
          showRes();
        } };

      // ===== 6. treatment time =====
      let probShow = false, probRes = null, probTries = 0, probStreak = 0;
      function timeMission(v, ok) {
        if (!isFinite(v)) return;
        probTries++;
        if (!ok) { if (probTries === 1) probStreak = 0; return; }
        if (probTries === 1) probStreak++; else probStreak = 0;
        W3.done('kv-time', { stars: probTries === 1 ? (probStreak >= 2 ? 3 : 2) : 1, value: probTries, unit: probTries === 1 ? 'check' : 'checks', note: probTries === 1 ? 'Right first time' : 'Right on check ' + probTries });
      }
      const timeTopic = {
        dock() {
          return [U.group('The exercise', [h('div', { class: 'row' }, U.button({ id: 'kv-prob-new', label: 'New problem', icon: 'repeat', size: 'small', onClick: () => { st.pseed++; probTries = 0; probShow = false; probRes = null; save(); update(); } })), h('p', { class: 'ui-hint', text: 'Each problem has its own beam, applicator, distance, depth and prescription.' })], { id: 'kv-g-time' }),
            U.group('The chain, in words', h('p', { class: 'small muted', text: 'Time = prescribed dose / dose rate at the prescription point. The dose rate at the prescription point is the surface dose rate in the reference applicator (air kerma times the water-to-air energy-absorption ratio times the backscatter factor), times the applicator factor (measured in air here; a real calculation also takes the ratio of the two backscatter factors), times the inverse-square factor for the real distance, times the cut-out factor, times the percentage depth dose. A shutter or timer end error, if the unit has one, is allowed for in the set time: it is not part of these problems.' }), { id: 'kv-g-chain', collapsible: true, open: true }), ownGroup()];
        },
        update() {
          const p = problem(st.pseed), ans = h('input', { class: 'input num', id: 'kv-prob-answer', type: 'text', inputmode: 'decimal', autocomplete: 'off' });
          qualityStage('k' + p.kv, 'The ' + p.kv + ' kV beam of practice problem ' + st.pseed + '. The problem is below.');
          const resBox = h('div', { class: 'stack', id: 'kv-prob-res' });
          const show = () => { BL.clear(resBox); if (probRes) resBox.appendChild(probRes); if (probShow) resBox.appendChild(h('div', { class: 'kv-work', id: 'kv-prob-work', text: p.steps.join('\n') + '\nAnswer: ' + fmt.sig(p.seconds, 4) + ' s' })); };
          const check = () => { const v = parseFloat(String(ans.value).replace(',', '.')), ok = isFinite(v) && Math.abs(v / p.seconds - 1) < 0.02, word = ok ? 'Correct within 2%' : (isFinite(v) ? 'Not within 2%: try the working' : 'Enter a number'); timeMission(v, ok); probRes = U.badge(word, ok ? 'good' : 'bad', { id: 'kv-prob-chip' }); show(); heard(word); };
          body.appendChild(U.panel('Practice problem ' + st.pseed, [h('p', { class: 'prose', id: 'kv-prob-text', text: p.text }),
            h('div', { class: 'grid tight' }, U.field('Beam-on time (s)', ans, { id: 'kv-prob-answer' })),
            h('div', { class: 'row' }, U.button({ id: 'kv-prob-check', label: 'Check', kind: 'primary', onClick: check }), U.button({ id: 'kv-prob-show', label: probShow ? 'Hide worked answer' : 'Show worked answer', onClick: (ev, b) => { probShow = !probShow; b.setLabel(probShow ? 'Hide worked answer' : 'Show worked answer'); show(); } })), resBox,
            note('The air-kerma output in each problem is an exercise value. B_w, the water-to-air ratio, the applicator factors and the depth doses are the values read from ' + PUB.cite + ' (Tables 4, 5 and 7), for a 15 cm SSD. Mid-points are used where a range is quoted. In practice you would use your own unit\'s measured data.')], { id: 'kv-p-prob', span: 'all' }));
          show();
        } };

      // ===== 7. your own readings =====
      function ownRemember() { if (BL.importer && BL.importer.remember) BL.importer.remember('kv-own', { kind: 'table', name: 'kilovoltage readings', columns: [], rows: [], hvl: OWNK.rows, cal: OWNK.cal, material: OWNK.material }, OWNK.keep); }
      const forget = () => { if (BL.importer && BL.importer.forget) BL.importer.forget('kv-own'); };
      const ownTopic = {
        dock() {
          const O = OWNK;
          return [U.group('Half-value layer', [synced(U.seg({ id: 'kv-ownmat', label: 'Absorber', block: true, items: [['aluminium', 'Aluminium'], ['copper', 'Copper']], value: O.material, onChange: v => { O.material = v; ownRemember(); update(); } }), () => O.material),
            synced(U.select({ id: 'kv-ownbeam', label: 'Compare with', items: [{ group: 'Published qualities', items: pubQ() }, { group: 'Other qualities', items: otherQ().concat([['cur', 'The beam built on the Beam page']]) }], value: O.beam, onChange: v => { O.beam = v; update(); } }), () => O.beam)], { id: 'kv-g-ownhvl' }),
          U.group('Your data', [synced(U.toggle({ id: 'kv-ownkeep', label: 'Keep my data on this device', value: O.keep, check: true, hint: 'Off: forgotten when you leave the page.', onChange: v => { O.keep = v; ownRemember(); if (!v) forget(); } }), () => O.keep), BL.importer && BL.importer.privacyNote ? BL.importer.privacyNote() : null], { id: 'kv-g-data' }), builtBeam(false)];
        },
        tools() {
          const O = OWNK;
          return [U.button({ id: 'kv-ownhvlload', label: 'Load my HVL readings', icon: 'table', kind: 'primary', onClick: () => BL.importer.open({ accept: ['table'], title: 'Your HVL readings', sample: () => ownHVLSample(beamOf(O.beam).beam, O.material),
            columns: [{ id: 'mm', label: 'Absorber thickness', units: [['mm', 1], ['cm', 10]], match: /thick|absorber|mm|filter/i, index: 0 }, { id: 'val', label: 'Reading', match: /read|signal|charge|nc|kerma|value/i, index: 1 }],
            help: 'A table with the thickness of the absorber in the beam (mm) and the chamber reading, one row per measurement, including one with no absorber. Repeated readings at the same thickness are averaged.',
            onData: res => { const m = res.map; if (m) { O.rows = res.rows.map((r, i) => [m.mm.values[i], m.val.values[i]]).filter(r => typeof r[0] === 'number' && typeof r[1] === 'number'); O.keep = !!res.keep || O.keep; ownRemember(); } update(); } }) }),
          U.button({ id: 'kv-ownclear', label: 'Clear my data', icon: 'close', kind: 'quiet', onClick: () => { O.rows = []; Object.assign(O.cal, CAL0()); O.keep = false; forget(); BL.toast('Your data was cleared.'); update(); } })];
        },
        update() {
          const O = OWNK, C = O.cal, b = beamOf(O.beam), bm = b.beam, R = ownHVL({ rows: O.rows, material: O.material, spec: bm }), fin = x => typeof x === 'number' && isFinite(x), mm = MATNAME[O.material], ok = O.rows.length > 0 && R.ok;
          const own = beamTiles(b, kvOf(O.beam), beamParams(O.beam)), tr = hvl(bm, O.material);
          const tmax = ok ? Math.max(R.pts[R.pts.length - 1][0] * 1.05, 0.3) : Math.max(O.material === 'copper' ? 0.1 : 1, tr.hvl1 + tr.hvl2 * 2.2), series = [{ name: 'Model, narrow beam', color: '--s1', pts: transCurve(bm, O.material, tmax, 50) }];
          if (ok) series.push({ name: 'Your readings', color: '--ss4', dash: [5, 4], markers: 'circle', pts: R.pts.map(p => [p[0], Math.max(p[1], 1e-4)]) });
          stageChart('own', 'Your readings against the model', 'absorber').set({ x: { label: 'Absorber (mm ' + mm + ')', name: 'absorber', unit: 'mm', min: 0, max: tmax }, y: { label: 'Reading, relative to open beam', min: 0.05, max: 1.05, log: true }, series: series, marks: ok ? [{ x: R.hvl1, label: 'your HVL' }] : [{ x: tr.hvl1, label: 'model HVL' }], legendAlways: true, label: 'Your half-value layer readings against the model' });
          status('kv-state', ok ? O.rows.length + ' readings loaded, compared with ' + nameOf(O.beam) + '.' : 'No readings of yours yet: the curve is the model for ' + nameOf(O.beam) + '.');
          if (ok) {
            const a = Math.abs(R.diff), t = R.truth;
            wb.strip.set([T('kv-own-hvl1', 'Your first HVL', 'mm ' + mm, num, { value: R.hvl1, sub: 'model ' + num(t.hvl1) + ' mm', state: a <= 3 ? 'good' : a <= 6 ? 'warn' : 'bad', stateLabel: (R.diff >= 0 ? '+' : '−') + fmt.fix(a, 1) + '%' }), T('kv-own-hvl2', 'Your second HVL', 'mm ' + mm, num, { value: R.hvl2, sub: 'model ' + num(t.hvl2) + ' mm' }),
              T('kv-own-hc', 'Homogeneity coefficient', '', x => fmt.fix(x, 3), { value: R.hc, sub: 'model ' + fmt.fix(t.hc, 3) + ' (HVL1 ÷ HVL2)' }), own[0]], { lead: 0 });
          } else wb.strip.set(own, { lead: ktl.hvl1 });
          const hv = [note('Enter the readings of your own HVL measurement: the first and second half-value layers and the homogeneity coefficient are worked out from them and set beside the narrow-beam value of the beam you choose. Nothing leaves your browser.')];
          if (!O.rows.length) hv.push(U.callout('note', 'No readings loaded yet. “Load my HVL readings” opens a window with a file box, a paste box and a sample.', { id: 'kv-ownempty' }));
          else if (!R.ok) hv.push(U.callout('bad', R.error, { id: 'kv-ownhvlerr' }));
          else {
            if (R.warnings.length) hv.push(h('div', { class: 'stack', id: 'kv-ownhvlwarn' }, R.warnings.map(w => U.callout('warn', w))));
            hv.push(U.table({ id: 'kv-owntable', caption: 'Your readings against the model', dense: true, columns: [{ key: 't', label: 'Absorber (mm)', num: true }, { key: 'r', label: 'Reading, relative to open beam', num: true }, { key: 'm', label: 'Model, narrow beam', num: true }],
              rows: R.pts.map(p => ({ t: num(p[0]), r: fmt.sig(p[1], 4), m: fmt.sig(transmission(bm, R.material, p[0]), 4) })) }));
          }
          hv.push(fold('How the half-value layer is found', 'The first HVL is where the reading falls to half of the open-beam reading, by straight-line interpolation of the logarithm between the two readings that bracket it; the second HVL is the further thickness that halves it again. Assumes a narrow beam with the chamber far from the absorber (otherwise scatter makes the beam look harder), a chamber that reads air kerma, and a stable output. The model value is the narrow-beam HVL of the chosen beam; within 3% is a good match.', 'kv-ownhow'));
          body.appendChild(U.panel('Half-value layer from your readings', hv, { id: 'kv-ownhvl', span: 'all' }));
          // in-air calibration through the TG-61 chain. A symbol typed as N_K is shown with a true subscript
          const subs = t => String(t).split(/([A-Za-z]_[A-Za-z]+(?:,[A-Za-z]+)?)/).map((q, i) => { if (!(i % 2)) return q; const k = q.indexOf('_'); return h('span', { class: 'sym' }, q.slice(0, k), h('sub', { text: q.slice(k + 1) })); });
          const V = (n, before, after) => [before, h('span', { class: 'sym' }, 'V', h('sub', { text: n })), after || ''];
          const onum = (key, label, unit, o) => U.number({ id: 'kv-own-' + key, label: h('span', null, label), unit: unit || '', value: fin(C[key]) ? C[key] : null, empty: true, min: o && o.min, step: (o && o.step) || 1, hint: o && o.hint, onChange: v => { C[key] = v === null ? NaN : v; ownRemember(); drawCal(); } });
          const calOut = h('div', { class: 'stack', id: 'kv-owncalout' });
          function drawCal() {
            BL.clear(calOut);
            const r = ownTG61(C);
            for (const k of r.checks) calOut.appendChild(U.callout(k.level === 'bad' ? 'bad' : k.level === 'warn' ? 'warn' : 'note', h('p', null, subs(k.text))));
            if (!r.ok) return;
            calOut.appendChild(U.tiles([T('kv-own-d0', 'Dose rate to water at the surface', 'Gy/min', x => fmt.sig(x, 4), { value: r.N.D0, sub: 'usual range 0.2 to 15 Gy/min (typical)', state: r.N.D0 >= 0.2 && r.N.D0 <= 15 ? 'good' : 'warn' }), T('kv-own-mcorr', 'Corrected reading', 'nC/min', x => fmt.sig(x, 4), { value: r.N.Mcorr, sub: 'the readings with the factors below' })]));
            for (const l of r.lines) calOut.appendChild(h('div', { class: 'kv-line' }, h('b', null, subs(l.label)), h('span', { class: 'num', id: 'kv-own-val-' + l.id, text: fmt.sig(l.val, 5) + (l.unit ? ' ' + l.unit : '') }), U.disclosure('Working', h('p', { class: 'small muted', id: 'kv-own-work-' + l.id }, subs(l.work)), { id: 'kv-own-wd-' + l.id })));
            calOut.appendChild(h('p', { class: 'small muted' }, subs('Assumes an in-air measurement with a Farmer-type chamber at the reference point, the chamber calibration coefficient N_K for the quality of the beam, a continuous-beam recombination relation (1/M = 1/M_sat + c/V²), and B_w and the water-to-air ratio from the published ranges unless you enter your own (' + PUB.cite + '). The equation is as given on the TG-61 overview slides by the protocol’s chair.')));
          }
          const readings = h('input', { class: 'input', id: 'kv-own-readings', type: 'text', value: C.readings, autocomplete: 'off' }), readNow = () => { C.readings = readings.value; ownRemember(); drawCal(); };
          readings.addEventListener('change', readNow); readings.addEventListener('input', readNow);
          const calForm = h('div', { class: 'grid tight', id: 'kv-owncal' },
            U.select({ id: 'kv-own-qid', label: 'Beam quality', items: pubQ(), value: C.qid, onChange: v => { C.qid = v; ownRemember(); drawCal(); } }),
            onum('NK', subs('Air-kerma calibration coefficient N_K'), 'mGy/nC', { step: 0.1 }), onum('T', 'Temperature', '°C', { step: 0.1 }), onum('P', 'Pressure', '', { step: 0.01 }),
            U.select({ id: 'kv-own-Pu', label: 'Pressure unit', items: [['kPa', 'kPa'], ['hPa', 'hPa'], ['mmHg', 'mmHg']], value: C.Pu, onChange: v => { C.Pu = v; ownRemember(); drawCal(); } }),
            onum('T0', 'Certificate reference temperature', '°C', { step: 1 }), onum('P0', 'Certificate reference pressure', 'kPa', { step: 0.01 }),
            U.field(V('1', 'Readings at +', ' (nC/min, separated by commas)'), readings, { id: 'kv-own-readings' }),
            onum('V1', V('1', 'Routine voltage '), 'V', { step: 50 }), onum('Mneg', V('1', 'Reading at −', ' (magnitude)'), 'nC/min', { step: 0.001 }), onum('V2', V('2', 'Lower voltage '), 'V', { step: 50 }), onum('M2', V('2', 'Reading at +'), 'nC/min', { step: 0.001 }),
            onum('bw', subs('Backscatter factor B_w (leave empty for the published mean)'), '', { step: 0.001 }), onum('ratio', 'Energy-absorption ratio, water to air (leave empty for the published mean)', '', { step: 0.001 }), onum('pst', subs('Stem correction P_stem,air'), '', { step: 0.001 }));
          const ex = U.button({ id: 'kv-ownexample', label: 'Load an example', icon: 'flask', onClick: () => { const sc = scenario('air', C.qid, 1); Object.assign(C, { NK: sc.NK, T: sc.T, P: sc.P, Pu: 'kPa', T0: sc.T0, P0: sc.P0, readings: sc.readings.join(', '), V1: sc.V1, V2: sc.V2, Mneg: sc.Mneg, M2: sc.M2, bw: NaN, ratio: NaN, pst: 1 }); ownRemember(); update(); } });
          body.appendChild(U.panel('In-air calibration from your readings (TG-61)', [note('Type the numbers of your own in-air calibration. The same chain as the worksheet page is applied and every factor is shown with its working.'), calForm, h('div', { class: 'row' }, ex), calOut], { id: 'kv-owncalpanel', span: 'all' }));
          drawCal();
        } };

      // ----- the topics
      const TOPICS = { beam: ['Beam', beamTopic], hvl: ['HVL', hvlTopic], dose: ['Dose in water', doseTopic], tissue: ['Tissue, lead', tissueTopic], dosim: ['Dosimetry', dosimTopic], time: ['Time', timeTopic], own: ['My readings', ownTopic] };
      if (!TOPICS[st.tab]) st.tab = 'beam';
      if (!{ bone: 1, lead: 1, edge: 1 }[st.tview]) st.tview = 'bone';
      // the set-up a topic's address names (dose, tissue and dosimetry have more than one: the nearest to what is shown)
      const routeOf = t => 'kv-' + { beam: 'spectrum', hvl: 'hvl', dose: st.mdiam === 5 ? 'backscatter' : 'depthdose', tissue: st.tview === 'bone' ? 'bone' : 'lead', dosim: st.wmode === 'air' ? 'tg61air' : st.wmode === 'phantom' ? 'tg61phantom' : 'trs398', time: 'timer', own: 'own' }[t];
      const linkNow = () => { try { if (BL.link) BL.link(routeOf(st.tab)); } catch (e) { /* the address is a convenience */ } };
      // a change of a control: the picture, the numbers and the panels; the dock stays as it is and follows the state
      function update() {
        stopRun();
        keepFocus(() => { for (const f of dockSync) f(); killCharts(); BL.clear(body); TOPICS[st.tab][1].update(); });
      }
      function show(t) {
        stopRun(); st.tab = t; save();
        if (built !== t) {
          built = t; dockSync.length = 0; stat = null; dropStage(); wb.clearOwn(); wb.words(null); BL.clear(wb.rail);
          const o = TOPICS[t][1];
          for (const g of o.dock()) wb.rail.appendChild(g);
          for (const b of o.tools ? o.tools() : []) wb.own(b);
          wb.predictSlot(t === 'hvl' ? hvlPredict() : null); W3.hint(wb, 'kv-try', TRY[t]);
        }
        update();
      }
      const topics = U.tabs({ id: 'kv-tab', items: Object.keys(TOPICS).map(k => [k, TOPICS[k][0]]), value: st.tab, label: 'Kilovoltage topics', panel: body, hash: routeOf, onChange: show });
      wb.topics(topics);

      // ----- the set-ups: applied when picked or first opened; on going back the trainee's values stay and only the topic follows the address
      const P = {
        spectrum: () => { applyQuality('k100'); },
        hvl: () => { applyQuality('k100'); st.beamH = 'cur'; st.hmat = 'aluminium'; st.hgeom = 'good'; st.hdiam = 2; st.hdist = 50; },
        depthdose: () => { st.sel = ['k50', 'k70', 'k100']; st.mdiam = 2; st.mssd = 15; },
        backscatter: () => { st.sel = ['k50', 'k70', 'k100']; st.mdiam = 5; st.mssd = 15; },
        bone: () => { st.tq = 'k100'; st.tview = 'bone'; },
        lead: () => { st.tq = 'k100'; st.pbmm = 0.5; st.sdiam = 3; st.tview = 'lead'; },
        tg61air: () => { st.wmode = 'air'; st.wq = 'k70'; },
        tg61phantom: () => { st.wmode = 'phantom'; st.wq = 'k100'; },
        trs398: () => { st.wmode = 'trsl'; st.wq = 'k50'; },
        timer: () => {},
        own: () => {} };
      if (known) { wb.setup(arg, () => P[arg]()); st.tab = TAB_OF[arg]; if (st.tab === 'tissue' && routeOf('tissue') !== 'kv-' + arg) st.tview = arg; topics.set(st.tab); }
      // a copy that is only in memory comes back too: the tick is set only for one that is stored on the device
      if (!OWNK.rows.length && BL.importer && BL.importer.recall) { const r = BL.importer.recall('kv-own'); if (r && (r.hvl || r.cal)) { OWNK.rows = r.hvl || []; if (BL.importer.kept && BL.importer.kept().some(x => x.key === 'kv-own')) OWNK.keep = true; if (r.material) OWNK.material = r.material; if (r.cal) Object.keys(r.cal).forEach(k => { OWNK.cal[k] = r.cal[k] === null && typeof OWNK.cal[k] === 'number' ? NaN : r.cal[k]; }); } }
      show(st.tab);
      const offTier = U.onTier ? U.onTier(() => { if (alive && st.tab === 'hvl' && !laid) update(); }) : null;
      this._off = () => { alive = false; if (offTier) offTier(); stopRun(); killCharts(); dropStage(); };
    },
    leave() { if (this._off) { this._off(); this._off = null; } },
  };
})();
