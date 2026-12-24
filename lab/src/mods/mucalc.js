/* Beamline Lab monitor units: hand calculation of monitor units and treatment time, and the independent check.
 *
 * Formalism: AAPM TG-71 (Gibbons J P et al., Med Phys 2014;41:031501). The report's normalisation (D'0 at the reference
 * depth, Sc for the collimator setting, Sp for the field at the depth of the point in an isocentric set-up and for the
 * field at the normalisation depth d0 in a fixed-SSD set-up (the PDD already carries the change of scatter with depth),
 * TMR or TPR, wedge, tray, off-axis ratio, inverse square)
 * was confirmed against the report's abstract and index on 1 December 2026; the full text was not read here, so the
 * layout of each factor below is this program's own account of the standard formalism. The independent-check levels are
 * called "typical": AAPM TG-114 (Stern R L et al., Med Phys 2011;38:504) is cited but was not read.
 *
 * Every dosimetric number (depth dose, TPR, Sc, Sp, off-axis ratio, calibration geometry) is read from BL.beams at run
 * time. What this file itself defines are the teaching values that the beam models do not have: wedge factors, tray
 * factors, the kilovoltage and cobalt unit data of the exercises, and the effective SSD of the electron exercise.
 * The "data book" is generated from the chosen beam model and rounded as a printed table would be; the hand calculation
 * interpolates the rounded tables (so it shows the look-up error a physicist really has), or the model itself (exact).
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
      // only a guess that is locked in and has no answer yet: after "Change" the next guess is locked in again, and answered too
      const go = () => setTimeout(() => {
        if (p.state() !== 'locked') return; let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; } if (g === null) return;
        let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; }
        if (!isFinite(a)) return;
        try { p.reveal(a); } catch (e) { return; }
        if (onReveal) { try { onReveal(g, a); } catch (e) { /* a mission never breaks a page */ } }
      }, 0);
      p.el.addEventListener('click', go); p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      return p;
    },
    celebrate(el, k) { try { if (el && BL.ui && BL.ui.celebrate) BL.ui.celebrate(el, k || 'small'); } catch (e) { /* ignore */ } },
    num(v) { return typeof v === 'number' && isFinite(v) ? v : null; },
    stars(n) { return Math.max(1, Math.min(3, n)); },
  };

  // ---------- teaching values defined here (typical orders of magnitude, not measurements) ----------
  const WEDGES = { 0: 1, 15: 0.88, 30: 0.78, 45: 0.68, 60: 0.55 };           // physical wedge factors, central axis, teaching values
  const TRAYS = { none: 1, block: 0.97, shadow: 0.98 };                       // tray factors, typical 0.96 to 0.98
  const TRAY_NAMES = { none: 'No tray', block: 'Block tray (acrylic)', shadow: 'Shadow tray' };
  const HALF_LIFE_CO = 5.27;                                                  // years, Co-60 (typical value used for teaching)
  const PHOTON_EX = ['x6', 'x10', 'x15', 'x18'];
  const ELECTRON_EX = ['e6', 'e9', 'e12', 'e16', 'e20'];

  // ---------- small helpers ----------
  const eq = (a, b) => (a > 0 && b > 0 ? 2 * a * b / (a + b) : 0);             // 4A/P of a rectangle
  const eqAP = (A, P) => 4 * A / P;
  const mdl = m => (typeof m === 'string' ? BL.beams.get(m) : m);
  const rnd = (x, d) => { const p = Math.pow(10, d); return Math.round(x * p) / p; };
  const f4 = x => (isFinite(x) ? x.toFixed(4) : '–');
  const f1 = x => (isFinite(x) ? x.toFixed(1) : '–');
  const dp = x => String(+Number(x).toFixed(2));                              // a depth as it is printed: two decimals at the most
  function lin(xs, ys, x, tr) {
    const n = xs.length;
    if (x <= xs[0]) { if (tr && x < xs[0]) tr.out = true; return ys[0]; }
    if (x >= xs[n - 1]) { if (tr && x > xs[n - 1]) tr.out = true; return ys[n - 1]; }
    let i = 1; while (xs[i] < x) i++;
    const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    return ys[i - 1] + t * (ys[i] - ys[i - 1]);
  }
  function bracket(xs, x) { let i = 1; const n = xs.length; if (x <= xs[0]) return [0, 0]; if (x >= xs[n - 1]) return [n - 1, n - 1]; while (xs[i] < x) i++; return [i - 1, i]; }
  // bilinear: tab[row (depth)][col (field)]
  function bil(tab, rows, cols, r, c, note) {
    const [r0, r1] = bracket(rows, r), [c0, c1] = bracket(cols, c);
    const at = (i, j) => tab[i][j];
    const row = i => lin(cols, tab[i], c);
    const v = r0 === r1 ? row(r0) : lin([rows[r0], rows[r1]], [row(r0), row(r1)], r);
    if (note) note.push({ rows: [rows[r0], rows[r1]], cols: [cols[c0], cols[c1]], v: [[at(r0, c0), at(r0, c1)], [at(r1, c0), at(r1, c1)]] });
    return v;
  }
  function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- the data book ----------
  const FS = [3, 4, 5, 6, 8, 10, 12, 15, 18, 20, 25, 30, 35, 40];
  const DEP = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 20, 25, 30];
  const OD = [2, 5, 10, 20], OF = [5, 10, 20, 30, 40], OX = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22];
  const bookCache = new Map();
  function book(model) {
    const m = mdl(model); if (!m) return null;
    const hit = bookCache.get(m.id); if (hit && hit.m === m) return hit;
    const dref = m.cal.depth, DP = DEP.concat([dref, rnd(m.dmax(10), 2), 2.5, 3.5]).filter((x, i, a) => a.indexOf(x) === i).sort((p, q) => p - q);
    const b = { m: m, FS: FS, DEP: DP, OD: OD, OF: OF, OX: OX, dref: dref };
    if (m.kind === 'photon') {
      b.pdd = DP.map(d => FS.map(s => rnd(m.pdd(d, s, m.ssd0), 1)));
      b.tpr = DP.map(d => FS.map(s => rnd(m.tpr(d, s), 3)));
      const tr = s => m.tpr(b.dref, s);
      b.tmr = DP.map(d => FS.map(s => rnd(m.tpr(d, s) / tr(s), 3)));
      b.sc = FS.map(s => rnd(m.sc(s), 3)); b.sp = FS.map(s => rnd(m.sp(s), 3)); b.scp = FS.map(s => rnd(m.scp(s), 3));
      b.oar = OD.map(d => OF.map(f => OX.map(x => rnd(m.oar(x, d, f, m.sad - d), 3))));
      b.dmax = FS.map(s => rnd(m.dmax(s), 2));
    } else {
      b.pdd = DP.map(d => [rnd(m.pdd(d, 10, m.ssd0), 1)]);
      b.cones = [6, 10, 15, 20, 25]; b.of = b.cones.map(c => rnd(m.scp(c), 3));
    }
    bookCache.set(m.id, b); return b;
  }
  // look-up functions: exact (the model itself) or interpolated from the printed tables
  function looker(model, exact, trace, mine) {
    const m = mdl(model), b = exact ? null : book(m), T = trace || null, o = { exact: !!exact, m: m, warn: false };
    const note = (name, args, v, corners) => { if (T) T.push({ name: name, args: args, value: v, corners: corners }); return v; };
    if (exact) {
      o.pdd = (d, s, ssd) => m.pdd(d, s, ssd); o.tpr = (d, s) => m.tpr(d, s); o.tmr = (d, s) => m.tpr(d, s) / m.tpr(m.cal.depth, s);
      o.sc = s => m.sc(s); o.sp = s => m.sp(s); o.oar = (x, d, f, dist) => m.oar(x, d, f, dist - d);
      return o;
    }
    const chk = (v, lo, hi) => { if (v < lo || v > hi) o.warn = true; };
    o.pdd = (d, s) => { chk(s, FS[0], FS[FS.length - 1]); chk(d, b.DEP[0], b.DEP[b.DEP.length - 1]); const c = []; const v = bil(b.pdd, b.DEP, FS, d, s, c); return note('PDD', { d: d, s: s }, v, c); };
    o.tpr = (d, s) => { chk(s, FS[0], FS[FS.length - 1]); const c = []; const v = bil(b.tpr, b.DEP, FS, d, s, c); return note('TPR', { d: d, s: s }, v, c); };
    o.tmr = (d, s) => { chk(s, FS[0], FS[FS.length - 1]); const c = []; const v = bil(b.tmr, b.DEP, FS, d, s, c); return note('TMR', { d: d, s: s }, v, c); };
    o.sc = s => { chk(s, FS[0], FS[FS.length - 1]); const v = lin(FS, b.sc, s); return note('Sc', { s: s }, v, [{ rows: [0, 0], cols: bracket(FS, s).map(i => FS[i]), v: [bracket(FS, s).map(i => b.sc[i])] }]); };
    o.sp = s => { chk(s, FS[0], FS[FS.length - 1]); const v = lin(FS, b.sp, s); return note('Sp', { s: s }, v, [{ rows: [0, 0], cols: bracket(FS, s).map(i => FS[i]), v: [bracket(FS, s).map(i => b.sp[i])] }]); };
    o.oar = (x, d, f, dist) => {
      const xi = Math.abs(x) * m.sad / dist;
      const atF = i => lin(OF, OF.map((_, j) => lin(OX, b.oar[i][j], xi)), f);
      const [i0, i1] = bracket(OD, d);
      const v = i0 === i1 ? atF(i0) : lin([OD[i0], OD[i1]], [atF(i0), atF(i1)], d);
      return note('OAR', { x: x, d: d, f: f }, v, []);
    };
    if (mine) {
      const used = [], fell = [], U = userLookups(mine, m, T, used, fell, o), base = { pdd: o.pdd, tmr: o.tmr, tpr: o.tpr, sc: o.sc, sp: o.sp };
      for (const k of ['pdd', 'tmr', 'tpr', 'sc', 'sp']) { if (U[k]) o[k] = U[k]; else { const f = base[k]; o[k] = function () { const nm = k === 'pdd' ? 'PDD' : k === 'tmr' ? 'TMR' : k === 'tpr' ? 'TPR' : k === 'sc' ? 'Sc' : 'Sp'; if (fell.indexOf(nm) < 0) fell.push(nm); return f.apply(null, arguments); }; } }
      o.mineInfo = { used: used, fell: fell };
    }
    return o;
  }

  // ---------- equivalent squares, Mayneord ----------
  function eqSquare(a, b) { return eq(a, b); }
  // PDD at a new SSD from the PDD at a reference SSD (f1): F = ((f1+d)/(f2+d))^2 ((f2+dm)/(f1+dm))^2
  function mayneord(f1, f2, d, dm) { return Math.pow((f1 + d) / (f2 + d), 2) * Math.pow((f2 + dm) / (f1 + dm), 2); }
  const wedgeFactor = a => (WEDGES[a] !== undefined ? WEDGES[a] : 1);
  const trayFactor = k => (TRAYS[k] !== undefined ? TRAYS[k] : 1);

  // ---------- photon monitor units (TG-71 formalism) ----------
  /* o: { model, tech: 'SAD' | 'SSD', norm: 'TMR' | 'TPR', D (cGy), d (cm), fx, fy (cm; at the isocentre for SAD, at the surface for SSD),
          fe (effective field of a blocked or MLC-shaped field, same plane as fx, fy; default 4A/P of fx, fy), ssd (SSD set-up, cm),
          dist (SAD set-up: source to point, default SAD), wedge (angle), tray, x, y (off axis, cm), lung: {t, rho}, exact, trace } */
  function muPhoton(o) {
    const m = mdl(o.model); if (!m || m.kind !== 'photon') return null;
    const ssdTech = o.tech === 'SSD', sad = m.sad, cal = m.cal, dref = cal.depth, d = o.d, D = o.D === undefined ? 100 : o.D, wa = +o.wedge || 0;      // the wedge as a number: a list gives '0' for none
    const tr = o.trace || null, L = looker(m, o.exact, tr, o.exact ? null : o.mine), F = [];
    const fx = o.fx, fy = o.fy === undefined ? o.fx : o.fy, ssd = ssdTech ? (o.ssd || m.ssd0) : null;
    const dist = ssdTech ? ssd + d : (o.dist || sad);
    // geometry: everything is brought to the plane at the isocentre distance (collimator) and to the plane of the point (field at depth)
    const k = ssdTech ? sad / ssd : 1;
    const cx = fx * k, cy = fy * k, c = eq(cx, cy);
    const feIso = (o.fe > 0 ? o.fe : eq(fx, fy)) * k;
    const rd = feIso * dist / sad;                       // field at the depth of the point
    // Fixed SSD: Sp belongs to the field at the normalisation depth d0 (= dref), not at the depth of the point, because the PDD
    // already carries the change of phantom scatter with depth. The Sp table is indexed by the field at the isocentre distance in
    // the reference set-up (surface at SSD0), whose field at d0 is fs (SSD0 + d0) / SAD; so the field at d0 of this set-up,
    // feIso (SSD + d0) / SAD, is read in the table at feIso (SSD + d0) / (SSD0 + d0). At SSD = SSD0 that is the surface field.
    const rD0 = ssdTech ? feIso * (ssd + dref) / sad : NaN, rd0 = ssdTech ? feIso * (ssd + dref) / (m.ssd0 + dref) : NaN;
    const g = { c: c, cx: cx, cy: cy, feIso: feIso, rd: rd, rD0: rD0, rd0: rd0, dist: dist, ssd: ssdTech ? ssd : dist - d, surface: feIso * (ssdTech ? ssd : dist - d) / sad };
    const D0 = 1;                                        // cGy per MU at the calibration point, by definition of the model
    const hasLung = o.lung && o.lung.t > 0, drad = hasLung ? d - o.lung.t * (1 - o.lung.rho) : d;
    g.drad = drad;
    const ScV = L.sc(c);
    F.push({ sym: 'D′0', name: 'Reference dose per MU', val: null, how: '' });   // filled below
    let rate;
    if (!ssdTech) {
      const D0p = D0 * Math.pow((cal.ssd + dref) / sad, 2);                   // at the isocentre, depth of maximum
      const spV = L.sp(rd);
      const w = wedgeFactor(wa), tf = trayFactor(o.tray || 'none');
      const oarV = (o.x || o.y) ? L.oar(o.x || 0, d, cx, dist) * L.oar(o.y || 0, d, cy, dist) : 1;
      const isf = Math.pow(sad / dist, 2);
      let main, dmain, nameMain;
      if (o.norm === 'TPR') {
        const tprRef10 = L.tpr(dref, 10), D010 = D0p / tprRef10;                // 1/TPR(dref,10) = TMR(10, 10x10)
        const sp10 = spV * tprRef10 / L.tpr(dref, rd);
        const tp = L.tpr(d, rd);
        F[0] = { sym: 'D′0(10)', name: 'Dose per MU at the isocentre, 10 cm deep, 10 × 10 cm', val: D010, how: 'D′0 at the depth of maximum (' + f4(D0p) + ' cGy/MU) divided by TPR(' + dp(dref) + ', 10)' };
        F.push({ sym: 'Sc', name: 'Collimator scatter', val: ScV, how: 'collimator setting ' + f1(c) + ' cm square' });
        F.push({ sym: 'Sp,10', name: 'Phantom scatter at 10 cm', val: sp10, how: 'field at depth ' + f1(rd) + ' cm; Sp(' + f1(rd) + ') = ' + f4(spV) + ' brought to 10 cm depth by TPR(' + dp(dref) + ', ' + f1(rd) + ') ratio' });
        main = tp; nameMain = { sym: 'TPR', name: 'Tissue-phantom ratio (10 cm normalisation)', how: 'depth ' + f1(hasLung ? d : d) + ' cm, field at depth ' + f1(rd) + ' cm' };
        F.push({ sym: nameMain.sym, name: nameMain.name, val: main, how: nameMain.how });
        rate = D010 * ScV * sp10 * tp;
      } else {
        const tm = L.tmr(d, rd);
        F[0] = { sym: 'D′0', name: 'Dose per MU at the isocentre at the depth of maximum', val: D0p, how: 'D0 = ' + f4(D0) + ' cGy/MU at SSD ' + cal.ssd + ' cm, ' + dp(cal.depth) + ' cm deep, moved to ' + sad + ' cm by inverse square: ((' + cal.ssd + ' + ' + dp(cal.depth) + ') / ' + sad + ')²' };
        F.push({ sym: 'Sc', name: 'Collimator scatter', val: ScV, how: 'collimator setting ' + f1(c) + ' cm square' });
        F.push({ sym: 'Sp', name: 'Phantom scatter', val: spV, how: 'field at depth ' + f1(rd) + ' cm' + (o.fe > 0 ? ' (shaped field, equivalent square)' : '') });
        F.push({ sym: 'TMR', name: 'Tissue-maximum ratio', val: tm, how: 'depth ' + f1(d) + ' cm, field at depth ' + f1(rd) + ' cm' });
        rate = D0p * ScV * spV * tm;
      }
      F.push({ sym: 'WF', name: 'Wedge factor', val: w, how: o.wedge ? o.wedge + ' degree wedge (teaching value)' : 'no wedge' });
      F.push({ sym: 'TF', name: 'Tray factor', val: tf, how: TRAY_NAMES[o.tray || 'none'] });
      F.push({ sym: 'OAR', name: 'Off-axis ratio', val: oarV, how: (o.x || o.y) ? 'x = ' + f1(o.x || 0) + ' cm, y = ' + f1(o.y || 0) + ' cm at depth ' + f1(d) + ' cm' : 'on the axis' });
      F.push({ sym: 'ISF', name: 'Inverse-square factor', val: isf, how: '(' + sad + ' / ' + f1(dist) + ')²' });
      rate *= w * tf * oarV * isf;
      if (hasLung) { const cf = (o.norm === 'TPR' ? L.tpr(drad, rd) / L.tpr(d, rd) : L.tmr(drad, rd) / L.tmr(d, rd)); F.push({ sym: 'CF', name: 'Heterogeneity correction', val: cf, how: 'ratio of ' + (o.norm === 'TPR' ? 'TPR' : 'TMR') + ' at the radiological depth ' + f1(drad) + ' cm to the geometric depth ' + f1(d) + ' cm' }); rate *= cf; }
    } else {
      const spV = L.sp(rd0), w = wedgeFactor(wa), tf = trayFactor(o.tray || 'none');
      const oarV = (o.x || o.y) ? L.oar(o.x || 0, d, cx, dist) * L.oar(o.y || 0, d, cy, dist) : 1;
      const sSurf = feIso * ssd / sad;                         // field at the surface (the PDD is tabulated for this)
      const sam = ssd === m.ssd0 || o.exact;
      const pd = o.exact ? L.pdd(d, sSurf, ssd) : L.pdd(d, sSurf);
      const isf = Math.pow((cal.ssd + dref) / (ssd + dref), 2);
      F[0] = { sym: 'D0', name: 'Dose per MU at the calibration point', val: D0, how: '1 cGy/MU at SSD ' + cal.ssd + ' cm, depth ' + dp(cal.depth) + ' cm, ' + cal.fs + ' × ' + cal.fs + ' cm' };
      F.push({ sym: 'Sc', name: 'Collimator scatter', val: ScV, how: 'collimator setting ' + f1(c) + ' cm square (' + f1(sSurf) + ' cm at the surface, projected to ' + sad + ' cm)' });
      F.push({ sym: 'Sp', name: 'Phantom scatter', val: spV, how: 'field at the normalisation depth d0 = ' + f1(dref) + ' cm, ' + f1(rD0) + ' cm' + (o.fe > 0 ? ' (shaped field, equivalent square)' : '') + ', read in the table as ' + f1(rd0) + ' cm (the table is indexed by the field at ' + sad + ' cm with the surface at SSD ' + m.ssd0 + ' cm); not the field at the depth of the point, because the PDD already carries the change of scatter with depth' });
      F.push({ sym: 'PDD', name: 'Percentage depth dose / 100', val: pd / 100, how: 'depth ' + f1(d) + ' cm, field at the surface ' + f1(sSurf) + ' cm, ' + (sam ? 'SSD ' + ssd + ' cm' : 'tabulated at SSD ' + m.ssd0 + ' cm') });
      rate = D0 * ScV * spV * (pd / 100);
      if (!sam) { const mf = mayneord(m.ssd0, ssd, d, dref); F.push({ sym: 'F', name: 'Mayneord factor', val: mf, how: '((' + m.ssd0 + ' + ' + f1(d) + ') / (' + ssd + ' + ' + f1(d) + '))² × ((' + ssd + ' + ' + dp(dref) + ') / (' + m.ssd0 + ' + ' + dp(dref) + '))²' }); rate *= mf; }
      F.push({ sym: 'ISF', name: 'Inverse-square factor', val: isf, how: '((' + cal.ssd + ' + ' + dp(dref) + ') / (' + ssd + ' + ' + dp(dref) + '))²' });
      F.push({ sym: 'WF', name: 'Wedge factor', val: w, how: o.wedge ? o.wedge + ' degree wedge (teaching value)' : 'no wedge' });
      F.push({ sym: 'TF', name: 'Tray factor', val: tf, how: TRAY_NAMES[o.tray || 'none'] });
      F.push({ sym: 'OAR', name: 'Off-axis ratio', val: oarV, how: (o.x || o.y) ? 'x = ' + f1(o.x || 0) + ' cm, y = ' + f1(o.y || 0) + ' cm at depth ' + f1(d) + ' cm' : 'on the axis' });
      rate *= isf * w * tf * oarV;
      if (hasLung) { const cf = L.tmr(drad, rd) / L.tmr(d, rd); F.push({ sym: 'CF', name: 'Heterogeneity correction', val: cf, how: 'ratio of TMR at the radiological depth ' + f1(drad) + ' cm to the geometric depth ' + f1(d) + ' cm' }); rate *= cf; }
    }
    const r = { mu: D / rate, rate: rate, D: D, factors: F, geom: g, warn: L.warn, model: m, tech: o.tech, norm: o.norm || 'TMR', ssdTech: ssdTech, mineInfo: L.mineInfo || null };
    const open = !wa && !o.tray && !hasLung && !(o.fe > 0);
    if (open && !o.exact) {
      r.modelRate = m.dose(o.x || 0, o.y || 0, d, { fx: cx, fy: cy, ssd: dist - d });
      r.diffPct = 100 * (rate / r.modelRate - 1);
    }
    return r;
  }
  const muSAD = o => muPhoton(Object.assign({}, o, { tech: 'SAD' }));
  const muSSD = o => muPhoton(Object.assign({}, o, { tech: 'SSD' }));

  // ---------- several fields: parallel-opposed pair and four-field box ----------
  function fieldRate(base, depth, along) {                    // dose per MU at 'depth' along the beam, isocentre at the point
    const dist = base.model ? mdl(base.model).sad - base.d + depth : 100;
    const r = muPhoton(Object.assign({}, base, { tech: 'SAD', d: depth, dist: dist, D: 1 }));
    return r.rate;
  }
  function multi(o) {                                         // o: { model, norm, exact, D, T1 (thickness along beams A/B), beams: [{name, d, fx, fy, w, wedge, tray}] }
    const m = mdl(o.model), out = [];
    for (const b of o.beams) {
      const base = { model: m, norm: o.norm, exact: o.exact, d: b.d, fx: b.fx, fy: b.fy, wedge: b.wedge, tray: b.tray };
      const full = muPhoton(Object.assign({}, base, { tech: 'SAD', D: o.D * b.w }));
      const dref = m.cal.depth, thick = b.thick;
      const ent = muPhoton(Object.assign({}, base, { tech: 'SAD', d: dref, dist: m.sad - b.d + dref, D: 1 })).rate * full.mu;
      const ext = thick ? muPhoton(Object.assign({}, base, { tech: 'SAD', d: thick, dist: m.sad - b.d + thick, D: 1 })).rate * full.mu : NaN;
      out.push({ name: b.name, d: b.d, w: b.w, mu: full.mu, rate: full.rate, entrance: ent, exit: ext, factors: full.factors, result: full });
    }
    return { beams: out, mu: out.map(b => b.mu) };
  }
  function pair(o) {                                          // o: { model, T, a (depth of the point from the anterior surface), wA, D, fx, fy, norm, exact }
    const T = o.T, a = o.a === undefined ? T / 2 : o.a, wA = o.wA === undefined ? 0.5 : o.wA;
    const r = multi({ model: o.model, norm: o.norm, exact: o.exact, D: o.D, beams: [
      { name: 'Anterior', d: a, fx: o.fx, fy: o.fy, w: wA, thick: T, wedge: o.wedge, tray: o.tray },
      { name: 'Posterior', d: T - a, fx: o.fx, fy: o.fy, w: 1 - wA, thick: T, wedge: o.wedge, tray: o.tray }] });
    const m = mdl(o.model), dref = m.cal.depth;
    // dose at the anterior depth of maximum from both beams
    const front = beam => muPhoton({ model: m, tech: 'SAD', norm: o.norm, exact: o.exact, d: beam.depthHere, dist: m.sad - beam.d + beam.depthHere, fx: o.fx, fy: o.fy, D: 1, wedge: o.wedge, tray: o.tray }).rate * beam.mu;
    const dFrontA = front({ depthHere: dref, d: a, mu: r.beams[0].mu }), dFrontP = front({ depthHere: T - dref, d: T - a, mu: r.beams[1].mu });
    r.frontDmax = dFrontA + dFrontP; r.frontFromA = dFrontA; r.frontFromP = dFrontP; r.T = T; r.a = a; return r;
  }
  function box(o) {                                           // o: { model, T1 (AP separation), T2 (lateral), a, b, D, fxA, fyA (AP/PA), fxL, fyL, w: [AP, PA, RL, LL] }
    const w = o.w || [0.25, 0.25, 0.25, 0.25], a = o.a === undefined ? o.T1 / 2 : o.a, b = o.b === undefined ? o.T2 / 2 : o.b;
    const r = multi({ model: o.model, norm: o.norm, exact: o.exact, D: o.D, beams: [
      { name: 'Anterior', d: a, fx: o.fxA, fy: o.fyA, w: w[0], thick: o.T1 }, { name: 'Posterior', d: o.T1 - a, fx: o.fxA, fy: o.fyA, w: w[1], thick: o.T1 },
      { name: 'Right lateral', d: b, fx: o.fxL, fy: o.fyL, w: w[2], thick: o.T2 }, { name: 'Left lateral', d: o.T2 - b, fx: o.fxL, fy: o.fyL, w: w[3], thick: o.T2 }] });
    return r;
  }

  // ---------- electrons ----------
  /* o: { model, cone (cm), cx, cy (cut-out, cm; default the cone), ssd, ssdEff (effective SSD, default the calibration SSD),
          D (cGy), d (depth, cm) or level (% of the maximum, prescription line), pdd (the depth dose at that depth in per cent, where it is given
          as a number; default the model's for the cut-out) } */
  function electrons(o) {
    const m = mdl(o.model); if (!m || m.kind !== 'electron') return null;
    const cal = m.cal, dm = cal.depth, cone = o.cone || 10, cx = o.cx || cone, cy = o.cy || cx;
    const cut = Math.min(eq(cx, cy), cone), ssd = o.ssd || cal.ssd, vs = o.ssdEff || cal.ssd, gap = ssd - cal.ssd;
    const ofCone = m.scp(cone), ofCut = m.scp(cut), cof = ofCut / ofCone;
    const pddAt = d => m.pdd(d, cut, cal.ssd);
    let d = o.d, level = o.level;
    if (level !== undefined && level !== null && !(o.d > 0)) {                  // depth of the prescription line on the fall-off
      // from the maximum of this cut-out: a small one has it nearer the surface, and at the depth dm it can already be under the line
      let lo = Math.min(dm, m.dmax(cut)), hi = m.quality.Rp * 1.5; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (pddAt(mid) > level) lo = mid; else hi = mid; }
      d = (lo + hi) / 2;
    }
    const pd = o.pdd > 0 ? o.pdd : pddAt(d), agf = Math.pow((vs + dm) / (vs + gap + dm), 2), D = o.D === undefined ? 100 : o.D;
    const F = [
      { sym: 'D0', name: 'Dose per MU at the calibration point', val: 1, how: '1 cGy/MU at SSD ' + cal.ssd + ' cm, depth of maximum ' + dm + ' cm, ' + cal.fs + ' × ' + cal.fs + ' cm applicator' },
      { sym: 'OF(cone)', name: 'Cone (applicator) output factor', val: ofCone, how: cone + ' × ' + cone + ' cm cone, at the depth of maximum' },
      { sym: 'COF', name: 'Cut-out factor', val: cof, how: cut < cone ? 'cut-out of equivalent square ' + f1(cut) + ' cm in the ' + cone + ' cm cone' : 'open cone' },
      { sym: 'PDD', name: 'Percentage depth dose / 100', val: pd / 100, how: 'depth ' + f1(d) + ' cm' + (level ? ' (the ' + level + '% line)' : '') + ', nominal SSD ' + cal.ssd + ' cm' },
      { sym: 'AGF', name: 'Air-gap (inverse-square) factor', val: agf, how: gap ? '((' + vs + ' + ' + dm + ') / (' + vs + ' + ' + f1(gap) + ' + ' + dm + '))², gap ' + f1(gap) + ' cm' : 'no air gap' }];
    const rate = ofCone * cof * (pd / 100) * agf;
    const r = { mu: D / rate, rate: rate, D: D, factors: F, depth: d, pdd: pd, gap: gap, cut: cut, model: m };
    r.modelRate = m.dose(0, 0, d, { fx: cx, fy: cy, ssd: ssd });
    r.diffPct = 100 * (rate / r.modelRate - 1);
    return r;
  }
  // effective SSD from readings M at air gaps g (relative to the nominal SSD): sqrt(M0 / M) = 1 + g / SSDeff
  function fitEffSSD(gaps, M) {
    const n = gaps.length, y = M.map(v => Math.sqrt(M[0] / v)); let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += gaps[i]; sy += y[i]; sxx += gaps[i] * gaps[i]; sxy += gaps[i] * y[i]; }
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return { ssdEff: 1 / slope, slope: slope, y: y };
  }
  function effSSDExercise(seed, noise) {
    const r = rng(seed), v = rnd(76 + 24 * r(), 0), gaps = [0, 3, 6, 10, 15, 20], nz = noise === undefined ? 0.003 : noise;
    const M = gaps.map(g => 100 * Math.pow(v / (v + g), 2) * (1 + nz * (2 * r() - 1)));
    M[0] = 100;
    return { trueSSD: v, gaps: gaps, M: M.map(x => rnd(x, 2)) };
  }

  // ---------- cobalt-60 and kilovoltage timers ----------
  function decay(rate0, years, T12) { return rate0 * Math.pow(2, -years / (T12 || HALF_LIFE_CO)); }
  /* o: { rate0 (cGy/min at the reference point on the calibration date), years, D, d, fx, fy, ssd, timerErr (min), wedge, tray } */
  function cobalt(o) {
    const m = BL.beams.get('co60'); if (!m) return null;
    const dec = Math.pow(2, -o.years / HALF_LIFE_CO), R = o.rate0 * dec;
    const r = muPhoton({ model: m, tech: 'SSD', exact: o.exact, d: o.d, fx: o.fx, fy: o.fy, ssd: o.ssd || m.ssd0, D: o.D, wedge: o.wedge, tray: o.tray });
    const e = o.timerErr || 0;
    const F = [{ sym: 'Ṙ(t)', name: 'Dose rate today at the reference point', val: R, how: f1(o.rate0) + ' cGy/min × 2^(−' + f4(o.years) + ' / ' + HALF_LIFE_CO + '), decay factor ' + f4(dec) }].concat(r.factors.slice(1));
    const rate = R * r.rate, t0 = o.D / rate;
    return { time: t0 - e, calcTime: t0, rateToday: R, decay: dec, factors: F, timerErr: e, per: r, rate: rate, D: o.D };
  }
  function kv(o) {                                           // o: { out (cGy/min at the calibration SSD, with the applicator), ssdCal, ssd, af, D, pdd (% at the prescription depth, default 100), timerErr (min) }
    const isf = Math.pow(o.ssdCal / o.ssd, 2), pd = (o.pdd === undefined ? 100 : o.pdd) / 100, af = o.af === undefined ? 1 : o.af, rate = o.out * isf * af * pd, t0 = o.D / rate;
    return { time: t0 - (o.timerErr || 0), calcTime: t0, rate: rate, factors: [
      { sym: 'Ṙ', name: 'Output at the calibration distance', val: o.out, how: 'cGy/min, with the applicator used, including backscatter' },
      { sym: 'ISF', name: 'Inverse-square factor', val: isf, how: '(' + o.ssdCal + ' / ' + o.ssd + ')²' },
      { sym: 'AF', name: 'Applicator or cut-out factor', val: af, how: 'relative to the calibration applicator' },
      { sym: 'PDD', name: 'Percentage depth dose / 100', val: pd, how: 'at the prescription depth' }] };
  }

  // ---------- the independent check ----------
  const LEVELS = [[2, 'Within about 2%', 'agreement expected for a simple open field in homogeneous water'], [3, 'About 2 to 3%', 'worth a second look: field size, depth, factors'], [5, 'About 3 to 5%', 'find the cause before the plan is released; typical action level for complex set-ups'], [Infinity, 'Above about 5%', 'do not treat until explained']];
  function judge(pct) { const a = Math.abs(pct); return a <= 2 ? { level: 'good', text: 'Within about 2%.' } : a <= 3 ? { level: 'good', text: 'Within about 3%: acceptable for most set-ups.' } : a <= 5 ? { level: 'warn', text: 'Between 3 and 5%: investigate before release, and expect a reason (heterogeneity, small or irregular field, extended SSD).' } : { level: 'bad', text: 'Above about 5%: do not treat until the difference is explained.' }; }
  function checkPlan(o) {
    const r = o.tech === 'electron' ? electrons(o) : muPhoton(o);
    const pct = 100 * (o.mu - r.mu) / r.mu;
    return { indep: r.mu, planned: o.mu, pct: pct, verdict: judge(pct), result: r };
  }

  // ---------- practice problems ----------
  const CATS = [
    ['sad', 'Isocentric, TMR'], ['ssd', 'Fixed SSD, PDD'], ['eqsq', 'Equivalent square'], ['blocked', 'Blocked or MLC field'], ['extended', 'Extended SSD (Mayneord)'],
    ['wedge', 'Wedged field'], ['offaxis', 'Off-axis point'], ['hetero', 'Lung correction'], ['pair', 'Parallel-opposed pair'], ['box', 'Four-field box'],
    ['electron', 'Electron field'], ['electronext', 'Electrons at extended SSD'], ['effssd', 'Effective SSD'], ['cobalt', 'Cobalt-60 time'], ['kv', 'Kilovoltage time']];
  const catName = id => (CATS.find(c => c[0] === id) || [0, id])[1];
  const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
  const step = (r, lo, hi, s) => rnd(lo + Math.round((hi - lo) / s * r()) * s, 4);
  const availablePhotons = () => PHOTON_EX.filter(id => BL.beams.get(id));
  const availableElectrons = () => ELECTRON_EX.filter(id => BL.beams.get(id));
  const nameOf = m => m.name;
  /* A problem: { seed, cat, level, stem, answer, unit, num, factors, minus, steps: [string], lookups: [string], model } */
  function problem(seed, cat, level) {
    level = level || 1;
    const r = rng(seed * 2654435761 + CATS.findIndex(c => c[0] === cat) * 97 + level), P = { seed: seed, cat: cat, level: level, steps: [], lookups: [] };
    const trace = [];
    const finish = (res, stem, unit, tolAbs) => {
      P.stem = stem; P.unit = unit; P.answer = res.answer; P.factors = res.factors; P.num = res.num; P.minus = res.minus || 0; P.model = res.model; P.trace = trace;
      P.tolAbs = tolAbs; P.steps = res.steps; return P;
    };
    const asMU = (res, stemParts, extraSteps) => {
      const fac = res.factors.filter(f => f.val !== null);
      const prod = fac.reduce((p, f) => p * f.val, 1);
      return { answer: res.mu, factors: fac, num: res.D, model: res.model.name, steps: [].concat(extraSteps || [],
        ['Write the equation: MU = D / (' + fac.map(f => f.sym).join(' × ') + ').',
         'Product of the factors = ' + fac.map(f => f4(f.val)).join(' × ') + ' = ' + f4(prod) + ' cGy/MU.',
         'MU = ' + f1(res.D) + ' / ' + f4(prod) + ' = ' + f1(res.mu) + '.']) };
    };
    const pm = pick(r, availablePhotons()), M = BL.beams.get(pm);
    const doses = [180, 200, 250, 300, 400, 450];
    if (cat === 'eqsq') {
      const a = step(r, 5, 25, 1), b = step(r, 5, 25, 1);
      const bb = b === a ? b + 3 : b, e = eq(a, bb); P.show = { kind: 'square', a: a, b: bb, words: 'A rectangle of ' + a + ' by ' + bb + ' cm.' };
      return finish({ answer: e, factors: [{ sym: 'a·b', name: 'product', val: 2 * a * bb }, { sym: '1/(a+b)', name: '', val: 1 / (a + bb) }], num: 1, model: '', steps: ['A = ' + a + ' × ' + bb + ' = ' + a * bb + ' cm², P = 2 (' + a + ' + ' + bb + ') = ' + 2 * (a + bb) + ' cm.', 'Equivalent square = 4A / P = ' + f1(4 * a * bb) + ' / ' + 2 * (a + bb) + ' = ' + f4(e) + ' cm.'] },
        'A rectangular field measures ' + a + ' × ' + bb + ' cm. What is the side of the equivalent square (4A/P)?', 'cm', 0.01 * e);
    }
    if (cat === 'sad' || cat === 'wedge' || cat === 'offaxis' || cat === 'hetero' || cat === 'blocked') {
      const o = { model: M, tech: 'SAD', norm: level >= 3 && r() < 0.5 ? 'TPR' : 'TMR', trace: trace };
      const sq = level === 1; o.fx = pick(r, [6, 8, 10, 12, 15, 20]); o.fy = sq ? o.fx : pick(r, [6, 8, 10, 12, 15, 20]); o.d = step(r, 4, 16, 1); o.D = pick(r, doses);
      let txt = 'A ' + M.name + ' beam, isocentric technique (SAD ' + M.sad + ' cm). The collimator is set to ' + o.fx + ' × ' + o.fy + ' cm at the isocentre. The prescription point is on the central axis at ' + o.d + ' cm depth and the dose is ' + o.D + ' cGy. ';
      let pre = [];
      if (cat === 'wedge') { o.wedge = pick(r, [15, 30, 45, 60]); txt += 'A ' + o.wedge + ' degree wedge with a wedge factor of ' + wedgeFactor(o.wedge) + ' is in the beam. '; pre.push('Wedge factor from the stem: WF = ' + wedgeFactor(o.wedge) + '.'); }
      else if (level >= 2 && r() < 0.5) { o.tray = 'block'; txt += 'A block tray (tray factor ' + TRAYS.block + ') is in the beam. '; }
      if (cat === 'offaxis') { o.fx = pick(r, [20, 24, 30]); o.fy = pick(r, [16, 20]); o.x = step(r, 3, 8, 1) * (r() < 0.5 ? -1 : 1); o.y = level >= 3 ? step(r, 1, 4, 1) : 0; o.d = step(r, 5, 12, 1); txt = 'A ' + M.name + ' beam, isocentric technique (SAD ' + M.sad + ' cm). The collimator is set to ' + o.fx + ' × ' + o.fy + ' cm at the isocentre. The prescription point is ' + Math.abs(o.x) + ' cm off axis' + (o.y ? ' (and ' + o.y + ' cm along the other axis)' : '') + ', in the plane at the isocentre, at ' + o.d + ' cm depth. The dose is ' + o.D + ' cGy. Use the off-axis ratio table of the data book. '; }
      if (cat === 'hetero') { o.lung = { t: pick(r, [3, 4, 5, 6, 8]), rho: pick(r, [0.2, 0.25, 0.3]) }; o.d = o.lung.t + step(r, 4, 9, 1); txt = 'A ' + M.name + ' beam, isocentric technique (SAD ' + M.sad + ' cm). The collimator is set to ' + o.fx + ' × ' + o.fy + ' cm. The prescription point is on the axis at ' + o.d + ' cm geometric depth, below ' + o.lung.t + ' cm of lung of relative electron density ' + o.lung.rho + ' (the rest water-equivalent). The dose is ' + o.D + ' cGy. Correct by the ratio of TMR at the radiological depth. '; pre.push('Radiological depth = ' + o.d + ' − ' + o.lung.t + ' × (1 − ' + o.lung.rho + ') = ' + f4(o.d - o.lung.t * (1 - o.lung.rho)) + ' cm.'); }
      if (cat === 'blocked') {
        o.fx = pick(r, [14, 16, 18, 20]); o.fy = pick(r, [14, 16, 18, 20]);
        // the side of the equivalent square first (at most 0.8 of the smaller side of the collimator), then a perimeter longer than that
        // square's, then the area that goes with both: an area drawn on its own can be larger than any shape of that perimeter
        const side = 6 + r() * (0.8 * Math.min(o.fx, o.fy) - 6), Pm = Math.round(4 * side * (1.05 + 0.3 * r())), A = Math.round(Pm * side / 4);
        o.fe = eqAP(A, Pm); o.d = step(r, 5, 14, 1);
        txt = 'A ' + M.name + ' beam, isocentric. The collimator is ' + o.fx + ' × ' + o.fy + ' cm at the isocentre; blocks leave an open area of ' + A + ' cm² with a perimeter of ' + Pm + ' cm. The point is on the axis at ' + o.d + ' cm depth; dose ' + o.D + ' cGy. Use the collimator setting for Sc and the equivalent square of the shaped field for Sp and the TMR. ';
        pre.push('Equivalent square of the shaped field = 4A / P = ' + 4 * A + ' / ' + Pm + ' = ' + f4(o.fe) + ' cm; collimator equivalent square = ' + f4(eq(o.fx, o.fy)) + ' cm.');
      }
      const res = muPhoton(o); P.show = photonSetup(o);
      P.lookups = lookupLines(trace);
      return finish(asMU(res, null, pre.concat(o.norm === 'TPR' ? ['Use the TPR form (normalised at 10 cm).'] : [])), txt + 'Calculate the monitor units.', 'MU', 0.01);
    }
    if (cat === 'ssd' || cat === 'extended') {
      const o = { model: M, tech: 'SSD', norm: 'TMR', trace: trace };
      o.fx = pick(r, [6, 8, 10, 12, 15, 20]); o.fy = level === 1 ? o.fx : pick(r, [6, 8, 10, 12, 15, 20]); o.d = step(r, 3, 12, 1); o.D = pick(r, doses);
      o.ssd = cat === 'extended' ? pick(r, [110, 115, 120, 125, 130]) : M.ssd0;
      if (level >= 3 && cat === 'ssd') o.tray = 'block';
      const txt = 'A ' + M.name + ' beam is set up at a fixed SSD of ' + o.ssd + ' cm. The field at the surface is ' + o.fx + ' × ' + o.fy + ' cm' + (o.tray ? ', with a block tray (tray factor ' + TRAYS.block + ')' : '') + '. The dose of ' + o.D + ' cGy is prescribed on the axis at ' + o.d + ' cm depth. ' + (cat === 'extended' ? 'The depth-dose data are tabulated at SSD ' + M.ssd0 + ' cm: use the Mayneord factor. ' : '');
      const res = muPhoton(o); P.lookups = lookupLines(trace); P.show = photonSetup(o);
      return finish(asMU(res, null, cat === 'extended' ? ['The table is for SSD ' + M.ssd0 + ' cm, so the PDD is multiplied by the Mayneord factor, and the inverse-square factor refers the dose at the depth of maximum to SSD ' + o.ssd + ' cm.'] : []), txt + 'Calculate the monitor units.', 'MU', 0.01);
    }
    if (cat === 'pair' || cat === 'box') {
      const T = pick(r, [16, 18, 20, 22, 24, 26]), fx = pick(r, [10, 12, 15]), fy = pick(r, [12, 15, 18]), D = pick(r, [200, 250, 300, 400]);
      const norm = 'TMR';
      let res, w;
      if (cat === 'pair') {
        w = level >= 3 ? 0.6 : 0.5;
        res = multi({ model: M, norm: norm, D: D, beams: [{ name: 'Anterior', d: T / 2, fx: fx, fy: fy, w: w, thick: T }, { name: 'Posterior', d: T / 2, fx: fx, fy: fy, w: 1 - w, thick: T }] });
      } else {
        const T2 = pick(r, [34, 36, 38, 40]); w = 0.25;
        res = multi({ model: M, norm: norm, D: D, beams: [{ name: 'Anterior', d: T / 2, fx: fx, fy: fy, w: w, thick: T }, { name: 'Posterior', d: T / 2, fx: fx, fy: fy, w: w, thick: T }, { name: 'Right lateral', d: T2 / 2, fx: 12, fy: fy, w: w, thick: T2 }, { name: 'Left lateral', d: T2 / 2, fx: 12, fy: fy, w: w, thick: T2 }] });
        P.T2 = T2;
      }
      const b0 = res.beams[0], fac = b0.factors.filter(f => f.val !== null), prod = fac.reduce((p, f) => p * f.val, 1), share = b0.w * D;
      // the trace for this beam
      const trace2 = []; muPhoton({ model: M, tech: 'SAD', norm: norm, d: b0.d, fx: fx, fy: fy, D: 1, trace: trace2 }); P.lookups = lookupLines(trace2);
      const txt = (cat === 'pair' ? 'A parallel-opposed anterior and posterior pair of ' + M.name + ' beams treats a patient whose separation along the beams is ' + T + ' cm. Both fields are ' + fx + ' × ' + fy + ' cm at the isocentre, which is at the mid-plane (' + T / 2 + ' cm deep from each side). The point is to receive ' + D + ' cGy, ' + Math.round(100 * w) + '% from the anterior field and ' + Math.round(100 * (1 - w)) + '% from the posterior. Isocentric. '
        : 'A four-field box of ' + M.name + ' beams is centred on the isocentre. The anterior-posterior separation is ' + T + ' cm and the lateral separation ' + P.T2 + ' cm. The AP and PA fields are ' + fx + ' × ' + fy + ' cm, the laterals 12 × ' + fy + ' cm, all at the isocentre. The isocentre is to receive ' + D + ' cGy, shared equally by the four fields. Isocentric. ') + 'Calculate the monitor units for the anterior field.';
      P.show = { kind: 'fields', T: T, T2: P.T2, fx: fx, fxL: 12, four: cat === 'box', names: res.beams.map(b => b.name), words: txt };
      P.stem = txt; P.unit = 'MU'; P.answer = b0.mu; P.factors = fac; P.num = share; P.minus = 0; P.model = M.name; P.trace = trace2; P.tolAbs = 0.01;
      P.steps = ['The dose this field must give at the point is ' + f1(share) + ' cGy (' + Math.round(100 * b0.w) + '% of ' + D + ' cGy). Its depth to the point is ' + b0.d + ' cm.', 'MU = D × share / (' + fac.map(f => f.sym).join(' × ') + '); the product of the factors is ' + f4(prod) + ' cGy/MU.', 'MU = ' + f1(share) + ' / ' + f4(prod) + ' = ' + f1(b0.mu) + '.'];
      P.stem += ' ';
      return P;
    }
    if (cat === 'electron' || cat === 'electronext') {
      const eid = pick(r, availableElectrons()), em = BL.beams.get(eid), cone = pick(r, [10, 15, 20]);
      const cx = step(r, 4, cone - 2, 1), cy = step(r, 4, cone - 2, 1), D = pick(r, [200, 250, 300, 400, 450]);
      const useLevel = level >= 2 && r() < 0.7, lv = pick(r, [80, 90]);
      const o = { model: em, cone: cone, cx: cx, cy: cy, D: D, ssd: cat === 'electronext' ? pick(r, [105, 110, 115]) : em.cal.ssd };
      if (useLevel) o.level = lv; else o.d = step(r, 0.5, em.quality.Rp * 0.7, 0.5);
      // The data book holds the depth dose of the 10 × 10 cm field only, and a smaller cut-out has another one. The problem gives the depth
      // dose of its own cut-out, to the one decimal of a printed table, and the answer is worked out from that same number.
      o.pdd = useLevel ? 0 : rnd(electrons(o).pdd, 1);
      const res = electrons(o);
      const txt = 'A ' + em.name + ' beam with a ' + cone + ' × ' + cone + ' cm cone and a ' + cx + ' × ' + cy + ' cm cut-out, SSD ' + o.ssd + ' cm' + (cat === 'electronext' ? ' (nominal ' + em.cal.ssd + ' cm; take ' + em.cal.ssd + ' cm for the effective SSD)' : '') + '. ' + (useLevel ? D + ' cGy is prescribed to the ' + lv + '% depth-dose line of this cut-out (the depth is found on the fall-off of the depth-dose curve, ' + f1(res.depth) + ' cm). ' : D + ' cGy is prescribed at ' + o.d + ' cm depth on the axis. The depth dose of this cut-out at that depth is ' + f1(o.pdd) + '%: use this value, not the 10 × 10 cm table. ') + 'Calculate the monitor units. Cone output factor and cut-out factor come from the data book.';
      const fac = res.factors, prod = fac.reduce((p, f) => p * f.val, 1);
      P.show = electronSetup({ model: em, cone: cone, cx: cx, cy: cy, ssd: o.ssd, d: o.d });
      P.lookups = ['Cone output factor and cut-out factor: from the electron tables of the data book for ' + em.name + ', the cut-out factor by the equivalent square ' + f1(res.cut) + ' cm in the ' + cone + ' cm cone.', 'Depth dose: ' + f1(res.pdd) + '%, from the problem. The table of the data book is for 10 × 10 cm only.'];
      return finish({ answer: res.mu, factors: fac, num: D, model: em.name, steps: [(useLevel ? 'Depth of the ' + lv + '% line: ' + f4(res.depth) + ' cm; ' : '') + 'cut-out equivalent square (4A/P) = ' + f4(res.cut) + ' cm.', 'MU = D / (' + fac.map(f => f.sym).join(' × ') + '); the product of the factors = ' + f4(prod) + '.', 'MU = ' + f1(D) + ' / ' + f4(prod) + ' = ' + f1(res.mu) + '.'] }, txt, 'MU', 0.01);
    }
    if (cat === 'effssd') {
      const v = rnd(78 + 20 * r(), 1), g = pick(r, [10, 15, 20]), M0 = 100, M1 = rnd(100 * Math.pow(v / (v + g), 2), 2);
      P.show = { kind: 'single', electron: true, ssdTech: true, ssd: 100 + g, d: null, fx: 8, cone: 10, gap: g, words: 'An electron cone raised by ' + g + ' cm above the nominal surface.', plain: true };
      const ans = g / (Math.sqrt(M0 / M1) - 1);
      return finish({ answer: ans, factors: [{ sym: 'x', name: '', val: Math.sqrt(M0 / M1) - 1 }], num: g, model: '', steps: ['Readings follow the inverse square law from the effective source position: M0 / M(g) = ((SSDeff + g) / SSDeff)².', 'sqrt(M0 / M) = sqrt(' + M0 + ' / ' + M1 + ') = ' + f4(Math.sqrt(M0 / M1)) + ', so g / SSDeff = ' + f4(Math.sqrt(M0 / M1) - 1) + '.', 'SSDeff = ' + g + ' / ' + f4(Math.sqrt(M0 / M1) - 1) + ' = ' + f1(ans) + ' cm.'] },
        'An electron beam gives a relative reading of ' + M0 + ' at the nominal SSD and ' + M1 + ' with the cone raised by ' + g + ' cm (same depth, same cut-out). What is the effective SSD (the distance from the effective source position to the nominal surface)?', 'cm', 0.01 * ans);
    }
    if (cat === 'cobalt') {
      const m = BL.beams.get('co60'), rate0 = step(r, 130, 210, 5), months = pick(r, [6, 12, 18, 24, 30, 36, 48, 60]), fx = pick(r, [8, 10, 12, 15]), fy = pick(r, [8, 10, 12, 15]), d = step(r, 3, 10, 1), D = pick(r, [200, 250, 300]), e = pick(r, [0.01, 0.02, 0.03]);
      const trace3 = [], o = { rate0: rate0, years: months / 12, D: D, d: d, fx: fx, fy: fy, ssd: m.ssd0, timerErr: e };
      const res = cobalt(o); muPhoton({ model: m, tech: 'SSD', d: d, fx: fx, fy: fy, ssd: m.ssd0, D: D, trace: trace3 }); P.lookups = lookupLines(trace3); P.show = photonSetup({ model: m, tech: 'SSD', ssd: m.ssd0, d: d, fx: fx, fy: fy });
      const fac = res.factors, prod = fac.reduce((p, f) => p * f.val, 1);
      return finish({ answer: res.time, factors: fac, num: D, minus: e, model: m.name, steps: ['Decay to today: ' + f1(rate0) + ' × 2^(−' + months + ' / 12 / ' + HALF_LIFE_CO + ') = ' + f4(res.rateToday) + ' cGy/min.', 'Time = D / (' + fac.map(f => f.sym).join(' × ') + ') = ' + f1(D) + ' / ' + f4(prod) + ' = ' + f4(res.calcTime) + ' min.', 'Subtract the timer error ' + e + ' min: set time = ' + f4(res.time) + ' min.'] },
        'A cobalt-60 unit read ' + rate0 + ' cGy/min at its reference point (SSD ' + m.ssd0 + ' cm, depth of maximum, 10 × 10 cm) ' + months + ' months ago (half-life ' + HALF_LIFE_CO + ' years). Today ' + D + ' cGy is prescribed at ' + d + ' cm depth, SSD ' + m.ssd0 + ' cm, field ' + fx + ' × ' + fy + ' cm. The shutter timer error is ' + e + ' min: the exposure lasts that much longer than the time set. What time is set on the timer?', 'min', 0.01);
    }
    if (cat === 'kv') {
      const out = step(r, 80, 400, 10), ssdc = pick(r, [30, 40, 50]), ssd = ssdc + pick(r, [0, 5, 10]), af = pick(r, [0.95, 1, 1.03, 1.06]), D = pick(r, [300, 400, 500]), pd = pick(r, [100, 90, 85]), e = pick(r, [0.5, 1, 2]) / 60;
      P.show = { kind: 'single', ssdTech: true, ssd: ssd, d: null, fx: 10, words: 'A kilovoltage applicator at SSD ' + ssd + ' cm.', plain: true };
      const res = kv({ out: out, ssdCal: ssdc, ssd: ssd, af: af, D: D, pdd: pd, timerErr: e });
      const prod = res.factors.reduce((p, f) => p * f.val, 1);
      return finish({ answer: res.time * 60, factors: res.factors, num: D, minus: e, model: 'Kilovoltage unit', steps: ['Rate at the treatment distance = ' + res.factors.map(f => f4(f.val)).join(' × ') + ' = ' + f4(prod) + ' cGy/min.', 'Time = ' + D + ' / ' + f4(prod) + ' = ' + f4(res.calcTime) + ' min = ' + f1(res.calcTime * 60) + ' s.', 'Subtract the timer error ' + f1(e * 60) + ' s: set time = ' + f1(res.time * 60) + ' s.'], scale: 60 },
        'A kilovoltage unit gives ' + out + ' cGy/min in air-plus-backscatter at SSD ' + ssdc + ' cm with its calibration applicator. It is used at SSD ' + ssd + ' cm with an applicator whose factor relative to the calibration one is ' + af + '. ' + D + ' cGy is prescribed at a depth where the depth dose is ' + pd + '%. The timer error (extra exposure) is ' + f1(e * 60) + ' s. What time, in seconds, is set?', 's', 0.01);
    }
    throw new Error('Unknown problem category ' + cat);
  }
  // the worked solution reproduces its answer: num / product of the factors shown, minus any timer error
  function recompute(P) {
    const prod = P.factors.reduce((p, f) => p * f.val, 1);
    if (P.cat === 'eqsq') return P.factors[0].val * P.factors[1].val;
    if (P.cat === 'effssd') return P.num / P.factors[0].val;
    if (P.cat === 'kv') return 60 * (P.num / prod - P.minus);
    return P.num / prod - P.minus;
  }
  function accept(P, value) { const tol = Math.max(Math.abs(P.answer) * 0.01, P.unit === 'MU' ? 1 : 0); return Math.abs(value - P.answer) <= tol; }
  function lookupLines(trace) {
    const out = [];
    for (const t of trace) {
      if (t.name === 'OAR') { out.push('OAR(' + f1(t.args.x) + ' cm off axis, depth ' + f1(t.args.d) + ' cm, field ' + f1(t.args.f) + ' cm) interpolated in the off-axis tables: ' + f4(t.value)); continue; }
      const c = t.corners && t.corners[0];
      if (!c) { out.push(t.name + ' = ' + f4(t.value)); continue; }
      if (t.name === 'Sc' || t.name === 'Sp') out.push(t.name + '(' + f1(t.args.s) + ' cm): between ' + c.cols[0] + ' cm (' + f4(c.v[0][0]) + ') and ' + c.cols[1] + ' cm (' + f4(c.v[0][1]) + ') gives ' + f4(t.value));
      else out.push(t.name + '(depth ' + f1(t.args.d) + ' cm, field ' + f1(t.args.s) + ' cm): rows ' + c.rows.map(dp).join(' and ') + ' cm, columns ' + c.cols.join(' and ') + ' cm; table values ' + c.v.map(rw => rw.join(', ')).join(' / ') + ' gives ' + (t.name === 'PDD' ? f1(t.value) : f4(t.value)));
    }
    return out.map((t, i) => t + (trace[i] && trace[i].mine ? ' [your data]' : ''));
  }

  // ---------- consistency test against the beam models (used by tools/t_mucalc.mjs) ----------
  function consistency(seed, n, exact) {
    const r = rng(seed), out = [], ids = PHOTON_EX.filter(id => BL.beams.get(id));
    for (let i = 0; i < n; i++) {
      const m = BL.beams.get(pick(r, ids)), d = step(r, 3, 20, 1), fx = step(r, 5, 25, 1), fy = step(r, 5, 25, 1), D = 200;
      const sadRes = muSAD({ model: m, norm: r() < 0.5 ? 'TMR' : 'TPR', d: d, fx: fx, fy: fy, D: D, exact: exact });
      const ssdv = m.sad - d, fxs = fx * ssdv / m.sad, fys = fy * ssdv / m.sad;
      const ssdRes = muSSD({ model: m, norm: 'TMR', d: d, fx: fxs, fy: fys, ssd: ssdv, D: D, exact: exact });
      const truth = D / m.dose(0, 0, d, { fx: fx, fy: fy, ssd: ssdv });
      out.push({ id: m.id, d: d, fx: fx, fy: fy, sad: sadRes.mu, ssd: ssdRes.mu, truth: truth, dSadModel: 100 * (sadRes.mu / truth - 1), dSsdModel: 100 * (ssdRes.mu / truth - 1), dSadSsd: 100 * (sadRes.mu / ssdRes.mu - 1) });
    }
    return out;
  }

  // ================= user interface =================
  const SK = 'mucalc';
  const DEF = { tab: 'databook', beam: 'x6', book: 'pdd', tech: 'SAD', norm: 'TMR', exact: false, fx: 10, fy: 10, fe: 0, d: 10, ssd: 100, D: 200, wedge: 0, tray: 'none', x: 0, y: 0, lungT: 0, lungRho: 0.25, dist: 0,
    pT: 20, pA: 10, pW: 50, pFx: 12, pFy: 15, kind: 'pair', bT2: 36,
    eBeam: 'e9', cone: 10, cutx: 6, cuty: 8, eSsd: 100, eVs: 100, eD: 200, eMode: 'depth', eDepth: 2.5, eLevel: 90, effSeed: 1, effAns: null, effSeen: false,
    coRate: 160, coMonths: 24, coFx: 10, coFy: 10, coD: 250, coDepth: 5, coErr: 0.02, kvOut: 200, kvCal: 30, kvSsd: 30, kvAf: 1, kvD: 400, kvPdd: 100, kvErr: 1,
    prCat: 'sad', prLevel: 1, prSeed: 1, prAns: '', prShown: false, prRes: {},
    ckTech: 'SAD', ckMu: 200, ckE: false, calcOf: null };
  const S = {}, TABS = [['databook', 'Data book'], ['calc', 'Calculator'], ['multi', 'Fields'], ['electrons', 'Electrons'], ['timers', 'Cobalt, kV'], ['practice', 'Practice'], ['check', 'Check plan'], ['limits', 'Limits']];
  const STREAK = { n: 0, lv: 9 };
  const MISSIONS = [
    { id: 'mu-wedge', section: 'mu', title: 'Predict the wedge penalty', level: 1, preset: 'wedge',
      goal: 'Guess by how many per cent the monitor units rise when a 60° wedge is added, then reveal the answer from the calculation.',
      steps: ['Type your guess', 'Reveal the answer', 'Add the wedge in the calculator and read the factor'], hint: 'A wedge absorbs part of the beam: the wedge factor is the transmission on the axis.',
      learn: 'The monitor units scale with 1 / (wedge factor): a wedge that transmits 55 per cent needs about 1.8 times the MU for the same dose. Forgetting it is a classic plan-check error.',
      stars: ['Revealed the answer', 'Within 5 percentage points', 'Within 2 percentage points'] },
    { id: 'mu-practice', section: 'mu', title: 'Three correct in a row', level: 2, preset: 'practice',
      goal: 'Work three practice problems in a row, each to within 1 per cent. Stars: one correct, three in a row, three in a row at level 2 or 3.',
      steps: ['Work out a problem by hand', 'Check it', 'Keep going until you have three in a row'],
      learn: 'Most hand-calculation errors come from the factor that was left out or counted twice. Writing the equation down factor by factor is the cure.',
      stars: ['One correct', 'Three in a row', 'Three in a row at level 2 or 3'] },
    { id: 'mu-effssd', section: 'mu', title: 'Measure an effective SSD', level: 3, preset: 'electrons',
      goal: 'Fit the straight line of the electron readings against air gap and give the effective SSD. Within 3 per cent counts; closer earns stars.',
      steps: ['Read the table of readings', 'Estimate the slope of the plot', 'Give the effective SSD and press Show the fit'], hint: 'The slope of sqrt(M0 / M) against gap is 1 / SSD(eff).',
      learn: 'The output of an electron beam falls as if it came from a point well in front of the real source, because the electrons scatter in the head. The inverse-square law must use the distance from that point, the effective SSD, not the nominal distance.',
      stars: ['Within 3 per cent', 'Within 1.5 per cent', 'Within 0.5 per cent'] },
  ];
  W3.missions(MISSIONS);
  function effMission(v, fitted) {
    if (!isFinite(v) || !(fitted > 0)) return;
    const e = Math.abs(v - fitted) / fitted * 100;
    if (e <= 3) W3.done('mu-effssd', { stars: e <= 0.5 ? 3 : e <= 1.5 ? 2 : 1, value: e, unit: '% from the fit', note: 'Your answer ' + f1(v) + ' cm; the fit gives ' + f1(fitted) + ' cm' });
    else W3.progress('mu-effssd', 0.5, 'More than 3 per cent from the fit: look at the slope again');
  }
  // a photon set-up names every value of the calculation, so that nothing of the one before it is left in the beam (the beam, the dose and
  // the trainee's own tables stay)
  const calcSet = o => Object.assign({ tab: 'calc', tech: 'SAD', norm: 'TMR', ssd: 100, dist: 0, fe: 0, wedge: 0, tray: 'none', x: 0, y: 0, lungT: 0, exact: false }, o);
  const PRE = { databook: { tab: 'databook' }, sad: calcSet({ fx: 10, fy: 15, d: 10 }), ssd: calcSet({ tech: 'SSD', fx: 10, fy: 10, d: 8 }),
    blocked: calcSet({ fx: 18, fy: 18, fe: 11.2, d: 8 }), extended: calcSet({ tech: 'SSD', fx: 12, fy: 12, d: 8, ssd: 120 }),
    wedge: calcSet({ fx: 10, fy: 12, d: 7, wedge: 45 }), electrons: { tab: 'electrons' }, cobalt: { tab: 'timers' }, practice: { tab: 'practice' }, check: { tab: 'check' } };
  let FRESH = false;                                                          // set when a mission starts: its set-up is applied on entry
  // ---------- beam pickers grouped by vendor and machine ----------
  function machItems(list) {
    const groups = [], idx = {}, order = { Generic: 0, Varian: 1, Elekta: 2 };
    for (const m of list) {
      const mc = BL.machines && BL.machines.forBeam ? BL.machines.forBeam(m.id) : null;
      const label = mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) : 'Generic', rank = mc ? (order[mc.vendor] === undefined ? 3 : order[mc.vendor]) : 0;
      if (!(label in idx)) { idx[label] = { group: label, rank: rank, items: [] }; groups.push(idx[label]); }
      idx[label].items.push([m.id, m.name]);
    }
    groups.sort((a, b) => a.rank - b.rank || (a.group < b.group ? -1 : 1));
    return groups.map(g => ({ group: g.group, items: g.items }));
  }

  // ---------- the trainee's own beam data (depth-dose or TMR or TPR table, Sc and Sp) ----------
  // Pure: rows in, a book out. depthRows [[depth cm, field side cm, value]], factorRows [[field side cm, Sc, Sp]] (a missing Sc or Sp is NaN).
  const MINE = { quantity: 'PDD', depthRows: [], factorRows: [], book: null, name: '', info: null, keep: false };
  const keyOf = x => Math.round(x * 1e4) / 1e4;
  function buildUserBook(o) {
    const out = { ok: false, error: '', warnings: [], book: null };
    const q = o && (o.quantity === 'TMR' || o.quantity === 'TPR') ? o.quantity : 'PDD';
    const fin = x => typeof x === 'number' && isFinite(x);
    const dr = ((o && o.depthRows) || []).filter(r => r.length >= 3 && fin(r[0]) && fin(r[1]) && fin(r[2]));
    const fr = ((o && o.factorRows) || []).filter(r => r.length >= 2 && fin(r[0]));
    const bk = { quantity: q, DEP: [], FS: [], tab: null, scFS: [], sc: [], spFS: [], sp: [], hasDepth: false, hasSc: false, hasSp: false, filled: 0 };
    if (!dr.length && !fr.length) { out.error = 'There is nothing to use: no usable rows were found.'; return out; }
    if (dr.length) {
      const DEP = Array.from(new Set(dr.map(r => keyOf(r[0])))).sort((a, b) => a - b), FS = Array.from(new Set(dr.map(r => keyOf(r[1])))).sort((a, b) => a - b);
      if (DEP.length < 2 || FS.length < 2) { out.error = 'The depth table needs at least two depths and two field sizes.'; return out; }
      if (dr.some(r => r[0] < 0 || r[1] <= 0)) { out.error = 'A depth is negative or a field size is not positive. Depth and field side are in cm.'; return out; }
      const mx = Math.max.apply(null, dr.map(r => r[2]));
      if (q === 'PDD' && mx < 2) { out.error = 'The values look like ratios (largest ' + mx.toFixed(3) + '), not percentages. Choose TMR or TPR, or give the PDD in per cent.'; return out; }
      if (q !== 'PDD' && mx > 3) { out.error = 'The values look like percentages (largest ' + mx.toFixed(1) + '), not a ratio. Choose PDD, or divide by 100.'; return out; }
      if (q === 'PDD' && mx > 130) { out.error = 'A PDD above 130% is not possible: check the unit of the value column.'; return out; }
      const cell = DEP.map(() => FS.map(() => NaN));
      for (const r of dr) cell[DEP.indexOf(keyOf(r[0]))][FS.indexOf(keyOf(r[1]))] = r[2];
      let missing = 0; cell.forEach(row => row.forEach(v => { if (!fin(v)) missing++; }));
      if (missing > 0.3 * DEP.length * FS.length) { out.error = 'Too many cells are empty (' + missing + ' of ' + DEP.length * FS.length + '). Give a value for each depth and field size, or at least most of them.'; return out; }
      const fill = (xs, ys) => { const px = [], py = []; ys.forEach((v, i) => { if (fin(v)) { px.push(xs[i]); py.push(v); } }); return px.length >= 2 ? ys.map((v, i) => (fin(v) ? v : lin(px, py, xs[i]))) : null; };
      for (let i = 0; i < DEP.length; i++) { const r = fill(FS, cell[i]); if (r) { r.forEach((v, j) => { if (!fin(cell[i][j])) { cell[i][j] = v; bk.filled++; } }); } }
      for (let j = 0; j < FS.length; j++) { const col = cell.map(r => r[j]), r = fill(DEP, col); if (r) r.forEach((v, i) => { if (!fin(cell[i][j])) { cell[i][j] = v; bk.filled++; } }); }
      if (cell.some(r => r.some(v => !fin(v)))) { out.error = 'Some cells could not be filled from their neighbours. Add values for the missing depth and field combinations.'; return out; }
      if (bk.filled) out.warnings.push(bk.filled + ' empty cell' + (bk.filled === 1 ? ' was' : 's were') + ' filled by straight-line interpolation from the cells beside them.');
      for (let j = 0; j < FS.length; j++) { let bad = false; for (let i = 1; i < DEP.length; i++) if (DEP[i] >= 5 && cell[i][j] > cell[i - 1][j] * 1.002) bad = true; if (bad) { out.warnings.push('The values at a field of ' + FS[j] + ' cm do not fall with depth beyond 5 cm: check that the depth and value columns are the right way round.'); break; } }
      if (q === 'PDD') { const first = DEP.findIndex(d => d >= 0.5); if (first < 0) out.warnings.push('The table has no depth below 0.5 cm; the build-up region is not covered.'); }
      bk.DEP = DEP; bk.FS = FS; bk.tab = cell; bk.hasDepth = true;
    }
    const byField = new Map(); for (const r of fr) byField.set(keyOf(r[0]), r);
    const fields = Array.from(byField.keys()).sort((a, b) => a - b);
    for (const f of fields) { const r = byField.get(f); if (fin(r[1])) { bk.scFS.push(f); bk.sc.push(r[1]); } if (fin(r[2])) { bk.spFS.push(f); bk.sp.push(r[2]); } }
    bk.hasSc = bk.sc.length >= 2; bk.hasSp = bk.sp.length >= 2;
    if (fr.length && !bk.hasSc && !bk.hasSp) { out.error = 'The Sc and Sp table needs at least two field sizes with a value.'; return out; }
    for (const [nm, xs, ys] of [['Sc', bk.scFS, bk.sc], ['Sp', bk.spFS, bk.sp]]) {
      if (!ys.length) continue;
      if (ys.some(v => v < 0.5 || v > 1.5)) { out.error = nm + ' values must be near 1 (0.5 to 1.5), relative to 10 cm × 10 cm. Yours range from ' + Math.min.apply(null, ys).toFixed(3) + ' to ' + Math.max.apply(null, ys).toFixed(3) + '.'; return out; }
      if (xs.length >= 2 && 10 >= xs[0] && 10 <= xs[xs.length - 1]) { const v10 = lin(xs, ys, 10); if (Math.abs(v10 - 1) > 0.02) out.warnings.push(nm + ' at 10 cm × 10 cm is ' + v10.toFixed(3) + '. Both factors are defined relative to the 10 cm × 10 cm field, so it should be 1.000: normalise your table to that field.'); }
      for (let i = 1; i < ys.length; i++) if (ys[i] < ys[i - 1] - 0.003) { out.warnings.push(nm + ' falls as the field grows (' + xs[i - 1] + ' to ' + xs[i] + ' cm); it should rise or stay level.'); break; }
    }
    out.ok = true; out.book = bk; return out;
  }
  function userLookups(U, m, T, used, fell, state) {
    const dref = m.cal.depth, note = (name, args, v, corners) => { const t = { name: name, args: args, value: v, corners: corners, mine: true }; if (T) T.push(t); return v; };
    const grid = (d, s, nm) => {
      if (d < U.DEP[0] || d > U.DEP[U.DEP.length - 1] || s < U.FS[0] || s > U.FS[U.FS.length - 1]) state.warn = true;
      const c = []; const v = bil(U.tab, U.DEP, U.FS, d, s, c); return note(nm, { d: d, s: s }, v, c);
    };
    const o = {};
    if (U.hasDepth) {
      if (U.quantity === 'PDD') { o.pdd = (d, s) => { if (used.indexOf('PDD') < 0) used.push('PDD'); return grid(d, s, 'PDD'); }; }
      else if (U.quantity === 'TMR') { o.tmr = (d, s) => { if (used.indexOf('TMR') < 0) used.push('TMR'); return grid(d, s, 'TMR'); }; }
      else { o.tpr = (d, s) => { if (used.indexOf('TPR') < 0) used.push('TPR'); return grid(d, s, 'TPR'); }; o.tmr = (d, s) => { if (used.indexOf('TMR') < 0) used.push('TMR (from your TPR)'); return bil(U.tab, U.DEP, U.FS, d, s) / bil(U.tab, U.DEP, U.FS, dref, s); }; }
    }
    if (U.hasSc) o.sc = s => { if (used.indexOf('Sc') < 0) used.push('Sc'); if (s < U.scFS[0] || s > U.scFS[U.scFS.length - 1]) state.warn = true; const b = bracket(U.scFS, s); return note('Sc', { s: s }, lin(U.scFS, U.sc, s), [{ rows: [0, 0], cols: b.map(i => U.scFS[i]), v: [b.map(i => U.sc[i])] }]); };
    if (U.hasSp) o.sp = s => { if (used.indexOf('Sp') < 0) used.push('Sp'); if (s < U.spFS[0] || s > U.spFS[U.spFS.length - 1]) state.warn = true; const b = bracket(U.spFS, s); return note('Sp', { s: s }, lin(U.spFS, U.sp, s), [{ rows: [0, 0], cols: b.map(i => U.spFS[i]), v: [b.map(i => U.sp[i])] }]); };
    return o;
  }
  function setMine(depthRows, factorRows, quantity, name) {
    MINE.depthRows = depthRows || []; MINE.factorRows = factorRows || []; MINE.quantity = quantity || MINE.quantity; MINE.name = name || MINE.name;
    const r = buildUserBook({ quantity: MINE.quantity, depthRows: MINE.depthRows, factorRows: MINE.factorRows });
    MINE.info = r; MINE.book = r.ok ? r.book : null;
    if (!MINE.book) S.mine = false;
    return r;
  }
  function clearMine() { MINE.depthRows = []; MINE.factorRows = []; MINE.book = null; MINE.info = null; MINE.keep = false; S.mine = false; if (BL.importer && BL.importer.forget) BL.importer.forget('mu-mine'); }
  function rememberMine() { if (BL.importer && BL.importer.remember) BL.importer.remember('mu-mine', { kind: 'table', name: 'monitor-unit beam data', columns: [], rows: [], depthRows: MINE.depthRows, factorRows: MINE.factorRows, quantity: MINE.quantity }, MINE.keep); }
  // data still in memory from an earlier visit is no choice to keep it: the switch is on only when a copy is kept on the device
  const keptMine = () => { try { return BL.importer.kept().some(k => k.key === 'mu-mine'); } catch (e) { return false; } };
  function recallMine() { const r = BL.importer && BL.importer.recall ? BL.importer.recall('mu-mine') : null; if (r && (r.depthRows || r.factorRows)) { MINE.keep = keptMine(); setMine(r.depthRows.map(x => x.map(v => (v === null ? NaN : v))), (r.factorRows || []).map(x => x.map(v => (v === null ? NaN : v))), r.quantity, 'kept data'); } }
  function sampleMine(modelId, quantity) {
    const m = BL.beams.get(modelId), b = book(m), rows = [];
    if (!m || !b) return { kind: 'table', name: 'sample', columns: [], rows: [] };
    const q = quantity || 'PDD', fs = [4, 6, 10, 15, 20], dp = [1.5, 3, 5, 10, 15, 20, 25];
    const idx = fs.map(s => FS.indexOf(s)), di = dp.map(d => b.DEP.indexOf(d));
    dp.forEach((d, i) => fs.forEach((s, j) => { const base = q === 'PDD' ? m.pdd(d, s, m.ssd0) : q === 'TMR' ? m.tpr(d, s) / m.tpr(m.cal.depth, s) : m.tpr(d, s); rows.push([d, s, +(base * (1 + 0.004 * Math.sin(3 * i + 5 * j + 1))).toFixed(q === 'PDD' ? 1 : 3)]); }));
    return { kind: 'table', name: 'sample depth data (synthetic)', columns: [{ name: 'depth', unit: 'cm' }, { name: 'field', unit: 'cm' }, { name: q, unit: '' }], rows: rows };
  }
  function sampleFactors(modelId) {
    const m = BL.beams.get(modelId), rows = [];
    if (!m) return { kind: 'table', name: 'sample', columns: [], rows: [] };
    [3, 4, 6, 8, 10, 15, 20, 30].forEach((s, i) => rows.push([s, +(m.sc(s) * (1 + 0.003 * Math.cos(i + 1))).toFixed(3), +(m.sp(s) * (1 - 0.003 * Math.cos(2 * i))).toFixed(3)]));
    return { kind: 'table', name: 'sample Sc and Sp (synthetic)', columns: [{ name: 'field', unit: 'cm' }, { name: 'Sc', unit: '' }, { name: 'Sp', unit: '' }], rows: rows };
  }
  const DEPTH_ROLES = [{ id: 'depth', label: 'Depth', units: [['cm', 1], ['mm', 0.1]], match: /depth/i, index: 0 }, { id: 'field', label: 'Field side', units: [['cm', 1], ['mm', 0.1]], match: /field|size|side/i, index: 1 }, { id: 'value', label: 'PDD, TMR or TPR', match: /pdd|tmr|tpr|value|dose/i, index: 2 }];
  const FACTOR_ROLES = [{ id: 'field', label: 'Field side', units: [['cm', 1], ['mm', 0.1]], match: /field|size|side/i, index: 0 }, { id: 'sc', label: 'Sc', match: /^sc$|collim/i, required: false, index: 1 }, { id: 'sp', label: 'Sp', match: /^sp$|phantom/i, required: false, index: 2 }];
  function mapRows(res, ids) { const m = res.map; if (!m) return []; const n = res.rows.length, out = []; for (let i = 0; i < n; i++) out.push(ids.map(k => (m[k] ? (typeof m[k].values[i] === 'number' ? m[k].values[i] : NaN) : NaN))); return out; }
  function ingestDepth(res, keep) { MINE.keep = !!keep || MINE.keep; return setMine(mapRows(res, ['depth', 'field', 'value']), MINE.factorRows, MINE.quantity, res.name); }
  function ingestFactors(res, keep) { MINE.keep = !!keep || MINE.keep; return setMine(MINE.depthRows, mapRows(res, ['field', 'sc', 'sp']), MINE.quantity, res.name); }
  const save = () => BL.store.set(SK, Object.assign({}, S, { prRes: S.prRes, mine: false }));
  const photonBeams = () => BL.beams.list().filter(m => m.kind === 'photon');
  const electronBeams = () => BL.beams.list().filter(m => m.kind === 'electron');
  const wbList = () => Object.keys(WEDGES).map(a => [a, a === '0' ? 'None' : a + ' degrees']), trayList = () => Object.keys(TRAYS).map(k => [k, TRAY_NAMES[k]]);

  // ---------- the page shown: X = { wb, tab, charts, stages, draw(), rebuild(), live } ----------
  // Every topic fills the same frame: its controls in the dock, its picture on the stage, its figures in the strip and the working
  // out in the panels under it. X.draw() renews the picture, the figures and the working out after a change; X.rebuild() starts the
  // topic again when a control changes which controls there are.
  let X = null;
  const f2s = x => (x >= 0 ? '+' : '−') + f1(Math.abs(x));
  function field(id, label, key, unit, o) {
    o = o || {};
    return BL.ui.number({ id: 'mu-' + id, label: label, unit: unit || '', value: S[key], min: o.min, step: o.step || 1, onChange: v => { S[key] = v; save(); X.draw(); } });
  }
  function select(id, label, key, items, numeric) { return BL.ui.select({ id: 'mu-' + id, label: label, items: items, numeric: !!numeric, value: S[key], onChange: v => { S[key] = v; save(); X.draw(); } }); }
  function segF(id, label, key, pairs, rebuild) {
    return BL.ui.seg({ id: 'mu-' + id, label: label, items: pairs, value: String(S[key]), onChange: v => { S[key] = typeof S[key] === 'number' ? +v : v === 'true' ? true : v === 'false' ? false : v; save(); if (rebuild) { const was = PRESETS && PRESETS.current; follow(); X.rebuild(PRESETS && PRESETS.current === was ? 'mu-' + id : null); } else X.draw(); } });
  }
  const group = (title, kids, o) => BL.ui.group(title, kids, o);
  const more = (title, kids, open) => BL.ui.group(title, kids, { collapsible: true, open: !!open });
  const note = text => h('p', { class: 'prose small', text: text });
  const panel = (title, kids, o) => BL.ui.panel(title, kids, o || {});
  // the working out: the first call puts the panels down, a later one replaces them and leaves the panels of put(..., true) alone
  function put(list, keep) {
    const at = X.wb.panels, first = keep ? null : X.out.length ? X.out[X.out.length - 1].nextSibling : X.lead ? X.lead.nextSibling : at.firstChild;
    if (!keep) { for (const e of X.out) e.remove(); X.out = []; }
    for (const e of list) if (e) { at.insertBefore(e, keep ? null : first); if (!keep) X.out.push(e); }
  }
  // the figures: [id, label, value, unit, format, sub, state, stateLabel]; the first is the lead, and is said once after a change
  function strip(items) {
    const key = items.map(i => i[1]).join('|');
    if (X.key !== key) { X.key = key; X.tiles = items.map(i => BL.ui.tile({ id: i[0], label: i[1], unit: i[3], format: i[4] || undefined, help: i[8] })); X.wb.strip.set(X.tiles, { lead: 0 }); }
    items.forEach((i, k) => X.tiles[k].update({ value: i[2], sub: i[5] || '', state: i[6] || '', stateLabel: i[7] || '' }));
    const a = items[0]; if (X.live && isFinite(a[2])) { try { BL.ui.announceResults(a[1] + ': ' + a[4](a[2]) + (a[3] ? ' ' + a[3] : '')); } catch (e) { /* the figure is on the page */ } }
    X.live = true;
  }
  const TOL = p => { const a = Math.abs(p); return a <= 2 ? ['good', 'Within 2%'] : a <= 3 ? ['warn', '2 to 3%'] : ['bad', 'Above 3%']; };
  // the figures of the photon calculation, on every page that shows its set-up
  function muStrip(r) {
    const open = r && r.diffPct !== undefined, t = open ? TOL(r.diffPct) : ['', ''];
    strip([['mu-tile-mu', 'Monitor units', r ? r.mu : NaN, 'MU', f1, r ? 'for ' + f1(S.D) + ' cGy, ' + (r.mineInfo ? 'with your beam data' : S.exact ? 'exact values from the model' : 'from the data book') : 'Choose a photon beam.'],
      ['mu-tile-rate', 'Dose per MU at the point', r ? r.rate : NaN, 'cGy/MU', f4, r ? (r.ssdTech ? 'fixed SSD' : 'isocentric') + ', at ' + f1(S.d) + ' cm depth' : ''],
      ['mu-tile-check', 'Difference from the model', open ? r.diffPct : NaN, '%', f2s, open ? (r.mineInfo ? 'your data, open field' : 'look-up error of the printed tables') : 'open fields only', t[0], t[1], 'The hand calculation compared with the beam model it was tabulated from. Open fields only: no wedge, tray, lung or shaped field.']].filter(t => open || !X || X.tab !== 'limits' || t[0] !== 'mu-tile-check'));
  }
  // the figures of the data book: what the table on the page holds at the calculator's depth and field, read as on paper
  function bookStrip(m) {
    if (!m) { strip([['mu-tile-book', 'Table value', NaN, '', f1, 'No beam model is loaded.']]); return; }
    const L = looker(m, false), k = S.book, f3 = x => x.toFixed(3), side = eq(S.fx, S.fy), inside = S.d <= DEP[DEP.length - 1];
    if (k === 'pdd' || k === 'tmr' || k === 'tpr') strip([['mu-tile-book', (k === 'pdd' ? 'Depth dose' : k.toUpperCase()) + ', 10 cm field', inside ? L[k](S.d, 10) : NaN, k === 'pdd' ? '%' : '', k === 'pdd' ? f1 : f3, inside ? 'at the marked depth' : 'the depth is outside the table'], ['mu-tile-depth', 'Depth marked', S.d, 'cm', f1, 'the depth of the calculator'],
      ['mu-tile-dmax', 'Depth of maximum', m.dmax(10), 'cm', x => x.toFixed(2), 'of a 10 cm field']]);
    else if (k === 'sc') { const a = L.sc(side), b = L.sp(side); strip([['mu-tile-book', 'Collimator scatter, Sc', a, '', f3, 'for a side of ' + f1(side) + ' cm, as in the calculator'], ['mu-tile-sp', 'Phantom scatter, Sp', b, '', f3, 'for the same side'], ['mu-tile-scp', 'Total, Sc,p', a * b, '', f3, 'the product of the two']]); }
    else if (k === 'oar') { const o = book(m).oar[OD.indexOf(10)]; strip([['mu-tile-book', 'Off-axis ratio, 4 cm out', o[OF.indexOf(10)][OX.indexOf(4)], '', f3, 'field 10 cm, depth 10 cm'], ['mu-tile-oar2', 'The same in a 20 cm field', o[OF.indexOf(20)][OX.indexOf(4)], '', f3, 'depth 10 cm']]); }
    else if (k === 'acc') strip([['mu-tile-book', 'Wedge factor, 60°', WEDGES[60], '', f3, 'teaching value'], ['mu-tile-tray', 'Tray factor, block tray', TRAYS.block, '', f3, 'typical value']]);
    else if (k === 'elec') strip([['mu-tile-book', 'Depth of 50%, R50', m.quality.R50, 'cm', f1, 'on the axis, 10 × 10 cm'], ['mu-tile-rp', 'Practical range, Rp', m.quality.Rp, 'cm', f1, 'on the axis, 10 × 10 cm']]);
    else { const B = MINE.book, n = x => String(x); strip([['mu-tile-book', 'Depths in your table', B && B.hasDepth ? B.DEP.length : NaN, '', n, B ? 'values of ' + B.quantity : 'no data loaded'], ['mu-tile-fields', 'Field sizes', B && B.hasDepth ? B.FS.length : NaN, '', n, B ? 'one column each' : 'no data loaded']]); }
  }
  const calcNow = o => { try { return muPhoton(o || calcOpts()); } catch (e) { return null; } };
  const stageChart = () => { const el = h('div', { class: 'mu-chart' }), c = new BL.Chart(el, { fill: true, aspect: 0.6, minH: 140, maxH: 1400 }); c.box = el; X.charts.push(c); return c; };
  function factorTable(id, F) {
    return BL.ui.table({ id: id, caption: 'The factors of the calculation', columns: [{ key: 's', label: 'Symbol', rowHeader: true, cls: 'mu-sym' }, { key: 'n', label: 'Factor' }, { key: 'v', label: 'Value', num: true }, { key: 'h', label: 'Where it comes from' }],
      rows: F.filter(f => f.val !== null).map(f => ({ s: f.sym, n: f.name || '', v: f4(f.val), h: f.how || '' })) });
  }
  function equationText(F, quant, tail) { return quant + ' = D / (' + F.filter(f => f.val !== null).map(f => f.sym).join(' × ') + ')' + (tail || ''); }
  const equation = (id, F) => h('p', { class: 'mu-eq', id: id, text: equationText(F, 'MU', '') });
  // a printed table: the first column names the row
  const book2 = (id, caption, head, rows, o) => BL.ui.table(Object.assign({ id: id, caption: caption, columns: head.map((t, i) => ({ label: t, num: i > 0, rowHeader: i === 0 })), rows: rows, stack: false }, o || {}));

  // ---------- the pictures ----------
  // One beam on a flat water surface, drawn true: one scale (k, pixels per centimetre) holds above and below the surface, so each edge
  // of the beam is one straight line from the pane's top edge to the foot of the water at its true divergence. The treatment head is
  // nearer than it is and cut by the pane's top edge: "Head not to scale". The SSD or SAD stands on a dimension line that leaves the
  // top edge. A wedge, a tray and an applicator are drawn only when they are chosen, as wide as the beam is at their height.
  // g: { name, ssdTech, ssd, sad, dist, d (null: no depth given), fx, wedge, tray, x, lung: { t }, cone, cut, gap, electron }
  function sideView(W, H, g, l) {
    const fs = Math.max(0.5, g.fx), gap = Math.max(0, g.gap || 0), deep = g.d ? Math.max(g.electron ? 6 : 12, g.d * 1.5, (g.lung ? g.lung.t : 0) + g.d) : 8, bot = H - 12;
    const jaw = Math.round(Math.max(l * 2.2, Math.min(H * 0.1, 46))), wt = g.wedge ? 8 + g.wedge / 4 : 0, yw = jaw + 6 + wt, yt = (g.wedge ? yw + l * 1.5 : jaw + l) + 2;      // the foot of the head, of the wedge, the tray
    const head = Math.round(Math.max((g.tray ? yt + 4 : g.wedge ? yw : jaw) + l * 1.6, g.electron ? jaw + l * 3 : 0));      // what stands above the surface needs this much
    const wide = Math.max(fs * (g.ssd + deep) / g.ssd, (g.cone || 0) * 1.15);
    const k = Math.min((bot - head) / (deep + gap), (bot - Math.max(head, H * 0.34)) / deep, W * 0.7 / wide), top = Math.round(Math.max(head + gap * k, H * 0.34));
    return { k: k, top: top, bot: bot, jaw: jaw, yw: yw, wt: wt, yt: yt, gap: gap, cx: Math.round(W / 2), half: y => Math.max(1, fs / 2 * k * (g.ssd + (y - top) / k) / g.ssd) };      // half: half the beam's width at a height of the picture, px
  }
  const rgbOf = c => { const m = String(c || '').trim(), x = /^#([0-9a-f]{6})$/i.exec(m); return x ? [0, 2, 4].map(i => parseInt(x[1].substr(i, 2), 16)) : (m.match(/\d+/g) || [255, 210, 122]).slice(0, 3).map(Number); };
  const tint = (c, a) => 'rgba(' + rgbOf(c).join(',') + ',' + a + ')';
  function drawSingle(c, s, g) {
    const col = n => BL.css(n), l = BL.ui.px(12), W = s.w, V = sideView(W, s.h, g, l), k = V.k, top = V.top, bot = V.bot, cx = V.cx, at = V.half, ink = col('--screen-ink'), dim = col('--screen-dim'), ctl = col('--screen-ctl'), lamp = col('--lamp');
    const dy = g.d ? top + g.d * k : null, x0 = Math.round(W * 0.06), x1 = W - x0, mono = t => s.textWidth(t, { mono: true });
    BL.mucalc.scene = V;                                                                    // what the picture is drawn with (the tests read it)
    c.save();
    c.globalAlpha = 0.34; c.fillStyle = BL.ui.mat('water'); c.fillRect(x0, top, x1 - x0, bot - top);
    if (g.lung) { c.globalAlpha = 0.5; c.fillStyle = BL.ui.mat('lung'); const lt = Math.max(0, g.d - g.lung.t) / 2; c.fillRect(x0, top + lt * k, x1 - x0, g.lung.t * k); }
    c.globalAlpha = 1; c.strokeStyle = dim; c.lineWidth = 1.5; c.strokeRect(x0 + 0.5, top + 0.5, x1 - x0 - 1, bot - top - 1);
    // the beam: two straight edges and one smooth fall of brightness
    const f = c.createLinearGradient(0, 0, 0, bot); f.addColorStop(0, tint(lamp, 0.42)); f.addColorStop(1, tint(lamp, 0.1));
    c.fillStyle = f; c.beginPath(); [[cx - at(0), 0], [cx + at(0), 0], [cx + at(bot), bot], [cx - at(bot), bot]].forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.closePath(); c.fill();
    c.strokeStyle = lamp; c.lineWidth = 1.5; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(cx + q * at(0), 0); c.lineTo(cx + q * at(bot), bot); c.stroke(); }
    // the head: its housing cut by the top edge, the jaws at its foot, their gap as wide as the beam there
    const hw = Math.round(Math.max(at(V.jaw) + 30, 46)), jh = Math.max(4, l * 0.45);
    c.fillStyle = col('--screen-3'); c.fillRect(cx - hw, -2, 2 * hw, V.jaw + 2); c.strokeStyle = ctl; c.lineWidth = 1.25; c.strokeRect(cx - hw + 0.5, -2.5, 2 * hw - 1, V.jaw + 2);
    c.fillStyle = dim; for (const q of [-1, 1]) { const a = cx + q * at(V.jaw), b = cx + q * (hw - 5); c.fillRect(Math.min(a, b), V.jaw - jh - 2, Math.abs(b - a), jh); }
    c.setLineDash([4, 4]); c.strokeStyle = dim; c.lineWidth = 1; c.beginPath(); c.moveTo(cx + 0.5, V.jaw + 2); c.lineTo(cx + 0.5, bot); c.stroke(); c.setLineDash([]);
    // where the words above the surface stand: right of the head and of what hangs on it
    const say = (words, x, y) => { for (const t of words) if (x + s.textWidth(t) < W - 4) { s.text(t, x, y, { color: ink }); return true; } return false; };
    if (!say(['Head not to scale', 'Not to scale'], cx + hw + 10, l + 4)) s.text('Not to scale', cx, V.jaw - jh - 7, { align: 'center', color: ink });
    if (g.electron) {      // the applicator reaches down to the nominal SSD; an extended SSD leaves an air gap under it, to the same scale
      const ya = top - (V.gap > 0 ? V.gap * k : 3), w = Math.max(at(ya) + 10, g.cone / 2 * k), n = fmt.fix(g.cone, 0) + ' cm cone';
      c.strokeStyle = dim; c.lineWidth = 2; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(cx + q * w, V.jaw + 1); c.lineTo(cx + q * w, ya); c.stroke(); }
      c.fillStyle = dim; const o = at(ya); c.fillRect(cx - w, ya - 5, w - o, 6); c.fillRect(cx + o, ya - 5, w - o, 6);
      const y = Math.max(l * 2.4 + 6, Math.min(ya - 4, V.jaw + l * 2));
      if (!say(['cut-out in the ' + n, n], cx + w + 8, y)) s.text(n, cx, V.jaw + l + 6, { align: 'center', color: ink });
      if (V.gap > 0) {
        const gx = cx + w - 8, words = ['air gap ' + fmt.fix(V.gap, 1) + ' cm', 'gap ' + fmt.fix(V.gap, 1) + ' cm'];
        if (V.gap * k > 14) s.dim(gx, ya + 1, gx, top, '');
        const t = words.find(q => cx + w + 8 + mono(q) < W - 4); if (t) s.text(t, cx + w + 8, Math.max(ya + (top - ya) / 2 + l * 0.4, y + l * 1.4), { mono: true, color: ink }); else s.text(words[1], cx, ya + Math.max(l + 4, (top - ya) / 2), { align: 'center', mono: true, color: ink });
      }
    }
    if (g.wedge) { const y = V.yw, w = at(y) + 6; c.fillStyle = dim; c.beginPath(); c.moveTo(cx - w, y); c.lineTo(cx + w, y); c.lineTo(cx + w, y - V.wt); c.closePath(); c.fill(); say([g.wedge + '° wedge'], cx + w + 8, Math.max(y, l * 2.4 + 6)); }
    if (g.tray) { const y = V.yt, w = at(y) + 12; c.fillStyle = dim; c.fillRect(cx - w, y, 2 * w, 3); say(['tray'], cx + w + 8, Math.max(y + 5, l * (g.wedge ? 3.9 : 2.4) + 6)); }
    if (g.lung) s.text('lung, ' + fmt.fix(g.lung.t, 1) + ' cm', x1 - 10, top + (Math.max(0, g.d - g.lung.t) / 2 + g.lung.t / 2) * k, { align: 'right', baseline: 'middle', color: ink });
    c.restore();
    // the distance to the source, on a line that leaves the pane at its top: to the surface, or to the point of an isocentric set-up
    // where the words would meet the beam or the applicator the line stands left of the water
    const left = cx - (g.electron ? Math.max(at(top) + 10, g.cone / 2 * k) : Math.max(at(top), g.wedge || g.tray ? at(top) + 12 : 0)), one = g.ssdTech || !g.d, foot = one ? top : dy, val = fmt.fix(one ? g.ssd : g.dist || g.sad, 0) + ' cm', name = one ? 'SSD ' : g.dist ? 'source to point ' : 'SAD ', near = x0 + 19 + mono(val) >= left - 6, lx = near ? 8.5 : x0 + 10.5, lt = lx + (near ? 6 : 9);
    c.save(); c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.moveTo(lx, 0); c.lineTo(lx, foot); c.moveTo(lx - 4, 8); c.lineTo(lx, 1); c.lineTo(lx + 4, 8); c.moveTo(lx - 5, Math.round(foot) - 0.5); c.lineTo(lx + 5, Math.round(foot) - 0.5); c.stroke(); c.restore();
    { const y = Math.round((V.jaw + top) / 2 + l * 0.4), t = [name + val, val].find(q => lt + mono(q) < left - 4) || val; s.text(t, lt, y, { mono: true, color: ink }); }
    // the width of the field at the surface, over the beam
    const wx = 'field ' + fmt.fix(Math.max(0.5, g.fx), 1) + ' cm', under = !g.d || g.d * k > l + 24; if (at(top) * 2 > mono(wx) + 12 && (under || !g.electron || V.gap * k > l * 2.6)) s.text(wx, cx, under ? top + l + 6 : top - 7, { align: 'center', mono: true, color: ink });
    if (g.d) {
      const px = cx + (g.x || 0) * k, rx = Math.min(x1 - 16, cx + at(dy) + 26), t = fmt.fix(g.d, 1) + ' cm deep', tw = mono(t), tight = rx + 10 + tw + 4 > x1, y2 = Math.min(bot - 8, dy + l * 1.6);
      // beside its arrow while it has the room; else under it where that is clear of the beam; else on the axis under the point
      s.dim(rx, top, rx, dy, '');
      if (!tight) s.text(t, rx + 10, top + Math.max(l * 1.6, g.d * k / 2), { baseline: 'middle', mono: true, color: ink });
      else if (x1 - 6 - tw > cx + at(y2) + 4) s.text(t, x1 - 6, y2, { align: 'right', mono: true, color: ink });
      else s.text(t, cx, Math.min(bot - 8, dy + l + 12), { align: 'center', mono: true, color: ink });
      c.save(); for (const p of [[4.5, col('--screen')], [2, col('--laser')]]) { c.lineWidth = p[0]; c.strokeStyle = p[1]; c.beginPath(); c.moveTo(px - 10, dy); c.lineTo(px + 10, dy); c.moveTo(px, dy - 10); c.lineTo(px, dy + 10); c.stroke(); } c.restore();
    }
  }
  // opposed fields or a four-field box, to scale: g: { T, T2, a, fx, fxL, four, mu: [..], names: [..] }
  function drawFields(c, s, g) {
    const col = n => BL.css(n), l = BL.ui.px(12), ink = col('--screen-ink'), dim = col('--screen-dim'), wide = g.four ? g.T2 : Math.max(g.T * 1.5, g.fx * 1.5), mv = Math.round(l * 2 + 12), mh = g.four ? Math.max(70, s.textWidth('Right lateral') + 22) : 24;
    const k = Math.min((s.h - 2 * mv) / g.T, (s.w - 2 * mh) / wide), cx = s.w / 2, cy = s.h / 2, w = wide * k, hh = g.T * k, y0 = cy - hh / 2, iy = y0 + (g.a === undefined ? g.T / 2 : g.a) * k;
    c.save(); c.globalAlpha = 0.34; c.fillStyle = BL.ui.mat('water'); c.fillRect(cx - w / 2, y0, w, hh); c.globalAlpha = 1; c.strokeStyle = dim; c.lineWidth = 1.5; c.strokeRect(cx - w / 2, y0, w, hh);
    // each field diverges from a source 100 cm from the point
    const beam = (ux, uy, f, len0, len1) => { const p = (z, q) => { const hw = q * f / 2 * (100 + z) / 100; return [cx + (ux * z - uy * hw) * k, iy + (uy * z + ux * hw) * k]; }; c.globalAlpha = g.four ? 0.17 : 0.22; c.fillStyle = col('--lamp'); c.beginPath(); [p(-len0, -1), p(-len0, 1), p(len1, 1), p(len1, -1)].forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.closePath(); c.fill(); c.globalAlpha = 0.9; c.strokeStyle = col('--lamp'); c.lineWidth = 1; for (const q of [-1, 1]) { const a = p(-len0, q), b = p(len1, q); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); } };
    const up = (iy - y0) / k, dn = g.T - up, ex = 12 / k; beam(0, 1, g.fx, up + ex, dn); beam(0, -1, g.fx, dn + ex, up);
    if (g.four) { beam(1, 0, g.fxL, g.T2 / 2 + ex, g.T2 / 2); beam(-1, 0, g.fxL, g.T2 / 2 + ex, g.T2 / 2); }
    c.globalAlpha = 1; for (const p of [[4.5, col('--screen')], [2, col('--laser')]]) { c.lineWidth = p[0]; c.strokeStyle = p[1]; c.beginPath(); c.moveTo(cx - 10, iy); c.lineTo(cx + 10, iy); c.moveTo(cx, iy - 10); c.lineTo(cx, iy + 10); c.stroke(); }
    c.restore();
    const t = i => g.names[i] + (g.mu ? ' ' + f1(g.mu[i]) + ' MU' : '');
    s.text(t(0), cx, y0 - 16, { align: 'center' }); s.text(t(1), cx, y0 + hh + l + 14, { align: 'center' });
    if (g.four) for (const i of [2, 3]) { const x = i === 2 ? cx - w / 2 - 16 : cx + w / 2 + 16, al = i === 2 ? 'right' : 'left'; s.text(g.names[i], x, iy - 3, { align: al }); if (g.mu) s.text(f1(g.mu[i]) + ' MU', x, iy + l + 2, { align: al, mono: true }); }
    const dx = cx - w / 2 + 14; s.dim(dx, y0, dx, y0 + hh, ''); s.text(fmt.fix(g.T, 0) + ' cm', dx + 9, y0 + l + 6, { mono: true });
  }
  function drawSquare(c, s, g) {
    const k = Math.min((s.h - 70) / g.b, (s.w - 140) / g.a), w = g.a * k, hh = g.b * k, x = (s.w - w) / 2, y = (s.h - hh) / 2 - 10;
    c.save(); c.globalAlpha = 0.3; c.fillStyle = BL.css('--lamp'); c.fillRect(x, y, w, hh); c.globalAlpha = 1; c.strokeStyle = BL.css('--lamp'); c.lineWidth = 1.5; c.strokeRect(x, y, w, hh); c.restore();
    s.text(g.a + ' cm', x + w / 2, y + hh + BL.ui.px(12) + 10, { align: 'center', mono: true }); s.text(g.b + ' cm', x - 10, y + hh / 2, { align: 'right', baseline: 'middle', mono: true });
  }
  // the picture of a set-up: get() gives { kind, words, ... }; words is its sentence, for the name's description
  function setupStage(get) {
    const cv = h('canvas', { id: 'mu-canvas' });
    const st = BL.ui.stage(cv, { aspect: 0.85, minH: 160, maxH: 1400, zoom: false, label: 'Calculation geometry', describe: () => { const g = get(); return g ? g.words : 'No beam is chosen.'; },
      draw(c, s) { const g = get(); if (!g) { s.text('Choose a beam', s.w / 2, s.h / 2, { align: 'center', color: BL.css('--screen-dim') }); return; } (g.kind === 'fields' ? drawFields : g.kind === 'square' ? drawSquare : drawSingle)(c, s, g); } });
    X.stages.push(st); return { el: cv, st: st, redraw() { st.redraw(); st.say(); } };
  }
  const TOSCALE = 'Drawn to scale below the head.';
  // a photon set-up as the picture wants it
  function photonSetup(o) {
    const m = o && (typeof o.model === 'string' ? BL.beams.get(o.model) : o.model); if (!m) return null;
    const ssdT = o.tech === 'SSD', dist = !ssdT && o.dist > 0 ? o.dist : 0, ssd = ssdT ? o.ssd || m.ssd0 : (dist || m.sad) - o.d, fx = ssdT ? o.fx : o.fx * ssd / m.sad;
    return { kind: 'single', name: m.name, ssdTech: ssdT, ssd: ssd, sad: m.sad, dist: dist, d: o.d, fx: fx, wedge: +o.wedge || 0, tray: !!o.tray && o.tray !== 'none', x: (o.x || 0) * (ssdT ? 1 : (dist || m.sad) / m.sad), lung: o.lung && o.lung.t > 0 ? o.lung : null,
      words: m.name + ', ' + (ssdT ? 'fixed SSD of ' + fmt.fix(ssd, 0) + ' cm' : 'isocentric') + ', collimator ' + fmt.fix(o.fx, 1) + ' × ' + fmt.fix(o.fy, 1) + ' cm' + (ssdT ? ' at the surface' : ' at the isocentre') + ', point at ' + f1(o.d) + ' cm depth' + (+o.wedge ? ', with a ' + o.wedge + '° wedge' : '') + (o.lung && o.lung.t > 0 ? ', under ' + fmt.fix(o.lung.t, 1) + ' cm of lung' : '') + '.' };
  }
  const electronSetup = o => { const m = typeof o.model === 'string' ? BL.beams.get(o.model) : o.model; return m ? { kind: 'single', electron: true, name: m.name, ssdTech: true, ssd: o.ssd, d: o.d, fx: o.cx, cone: o.cone, gap: Math.max(0, o.ssd - m.cal.ssd), words: m.name + ', ' + fmt.fix(o.cx, 1) + ' × ' + fmt.fix(o.cy, 1) + ' cm cut-out in the ' + fmt.fix(o.cone, 0) + ' cm cone, SSD ' + fmt.fix(o.ssd, 0) + ' cm' + (o.d ? ', ' + f1(o.d) + ' cm deep' : '') + '.' } : null; };

  // ======================================================================================================
  // the data book
  // ======================================================================================================
  const BOOKS = [['pdd', 'Percentage depth dose'], ['tmr', 'TMR'], ['tpr', 'TPR (10 cm)'], ['sc', 'Sc, Sp and Sc,p'], ['oar', 'Off-axis ratios'], ['acc', 'Wedge and tray factors'], ['elec', 'Electron cone and cut-out'], ['mine', 'Your loaded tables']];
  function tabDatabook() {
    const isE = S.book === 'elec', wb = X.wb; let tsv = '';
    X.dock([group('Table', [BL.ui.select({ id: 'mu-book', label: 'Table', items: BOOKS, value: S.book, onChange: v => { S.book = v; save(); X.rebuild('mu-book'); } })], { id: 'mu-g-book' })]);
    wb.own(BL.ui.button({ id: 'mu-copy', label: 'Copy table', icon: 'copy', kind: 'quiet', size: 'small', onClick: () => { if (!tsv) { BL.toast('There is no table to copy yet.'); return; } BL.copy(tsv, 'Table copied'); } }));
    const ch = stageChart(), pic = setupStage(() => photonSetup(calcOpts()));
    X.panes([{ id: 'curves', title: S.book === 'acc' ? 'The factors as points' : 'The table as curves', short: 'Curves', el: ch.box }, { id: 'setup', title: 'The set-up of the calculator', short: 'Set-up', el: pic.el, caption: TOSCALE }]);
    wb.trace({ chart: ch });
    X.draw = function () {
      const m = BL.beams.get(isE ? S.eBeam : S.beam); bookStrip(m); pic.redraw(); tsv = '';
      if (!m) { put([panel('The table', note('No beam model is loaded.'))]); return; }
      wb.status(/^(pdd|tmr|tpr)$/.test(S.book) ? 'Choose a table. The dashed line is the depth of the calculator.' : m.name + ': ' + (BOOKS.find(q => q[0] === S.book) || BOOKS[0])[1]);
      if (S.book === 'mine') { tsv = mineBook(m, ch); return; }
      const b = book(m), rows = [], head = [], P = [];
      const COL = ['--s1', '--s2', '--s3', '--s4'];
      const text = t => h('p', { class: 'prose small', text: t }), copyOf = () => [head.join('\t')].concat(rows.map(q => q.join('\t'))).join('\n');
      const grid = (words, tab, digits, y) => {
        head.push('depth, cm \\ field, cm'); FS.forEach(c => head.push(String(c)));
        b.DEP.forEach((d, i) => { if (!i || dp(d) !== dp(b.DEP[i - 1])) rows.push([dp(d)].concat(tab[i].map(v => v.toFixed(digits)))); });     // two depths that print alike are one row
        tsv = copyOf(); P.push(text(words));
        ch.set({ x: { label: 'depth (cm)', min: 0 }, y: y, series: [4, 10, 20, 40].map(f => FS.indexOf(f)).filter(j => j >= 0).map((j, i) => ({ name: FS[j] + ' cm field', color: COL[i], pts: b.DEP.map((d, k) => [d, tab[k][j]]) })), marks: S.d <= b.DEP[b.DEP.length - 1] ? [{ x: S.d, label: 'your depth' }] : [], label: BOOKS.find(q => q[0] === S.book)[1] + ' against depth for four field sizes' });
      };
      if (S.book === 'pdd') grid(m.name + ': percentage depth dose, SSD ' + m.ssd0 + ' cm, normalised to 100 at the depth of maximum. Rows: depth (cm). Columns: field size at the surface (cm, square).', b.pdd, 1, { label: 'depth dose (%)', min: 0 });
      else if (S.book === 'tmr') grid(m.name + ': tissue-maximum ratio, normalised at ' + dp(b.dref) + ' cm (the reference depth of maximum). Columns: field size at the depth of the point (cm, square).', b.tmr, 3, { label: 'TMR', min: 0 });
      else if (S.book === 'tpr') grid(m.name + ': tissue-phantom ratio, normalised at 10 cm. Columns: field size at the depth of the point (cm, square).', b.tpr, 3, { label: 'TPR', min: 0 });
      else if (S.book === 'sc') {
        head.push('field, cm', 'Sc', 'Sp', 'Sc,p', 'dmax, cm'); FS.forEach((s, i) => rows.push([String(s), b.sc[i].toFixed(3), b.sp[i].toFixed(3), b.scp[i].toFixed(3), b.dmax[i].toFixed(2)])); tsv = copyOf();
        P.push(text(m.name + ': collimator scatter Sc (collimator setting at the isocentre), phantom scatter Sp (indexed by the field at the isocentre distance; use the field at the depth of the point for an isocentric set-up and the field at the normalisation depth for a fixed-SSD set-up) and total output Sc,p, all relative to 10 × 10 cm.'));
        ch.set({ x: { label: 'side of the square field (cm)' }, y: { label: 'relative to 10 × 10 cm' }, series: [['Sc', b.sc], ['Sp', b.sp], ['Sc,p', b.scp]].map((q, i) => ({ name: q[0], color: COL[i], pts: FS.map((f, j) => [f, q[1][j]]) })), marks: [{ x: 10, label: '10 cm' }], label: 'Sc, Sp and total output against field size' });
      } else if (S.book === 'oar') {
        const di = OD.indexOf(10) >= 0 ? OD.indexOf(10) : 0;
        head.push('x, cm'); OF.forEach(f => head.push('field ' + f + ' cm, depth 10 cm')); OX.forEach((x, k) => rows.push([String(x)].concat(OF.map((f, j) => b.oar[di][j][k].toFixed(3)))));
        head.push('(depth 2 cm, field 20)', '(depth 20 cm, field 20)'); rows.forEach((q, k) => { q.push(b.oar[0][2][k].toFixed(3), b.oar[3][2][k].toFixed(3)); }); tsv = copyOf();
        P.push(text(m.name + ': dose off the axis relative to the axis at the same depth, in the plane through the isocentre (SAD set-up). x is the distance from the axis along the field width, cm; columns are field widths at the isocentre.'));
        ch.set({ x: { label: 'distance from the axis (cm)', min: 0 }, y: { label: 'off-axis ratio', min: 0 }, series: [0, 1, 2, 4].map((j, i) => ({ name: OF[j] + ' cm field', color: COL[i], pts: OX.map((x, k) => [x, b.oar[di][j][k]]) })), label: 'Off-axis ratio at 10 cm depth for four field widths' });
      } else if (S.book === 'acc') {
        head.push('Accessory', 'Factor', 'Status'); const an = Object.keys(WEDGES).filter(a => +a); an.forEach(a => rows.push([a + ' degree wedge', WEDGES[a].toFixed(3), 'teaching value']));
        Object.keys(TRAYS).filter(k => k !== 'none').forEach(k => rows.push([TRAY_NAMES[k], TRAYS[k].toFixed(3), 'typical'])); tsv = copyOf();
        P.push(text('The beam models have no wedge or tray data, so these are stated teaching values of the right order of magnitude. A real wedge factor is measured for each wedge, energy, field size and depth; a tray factor for each tray. They never replace measurement.'));
        ch.set({ x: { label: 'wedge angle (degrees)', min: 0, max: 65 }, y: { label: 'wedge factor', min: 0, max: 1.05 }, series: [{ name: 'Wedge factor', color: '--s1', markers: 'circle', pts: [[0, 1]].concat(an.map(a => [+a, WEDGES[a]])) }], label: 'Wedge factor against wedge angle' });
      } else {
        if (m.kind !== 'electron') { put([panel('The table', note('Choose an electron beam.'))]); return; }
        head.push('Cone, cm', 'Output factor'); b.cones.forEach((c, i) => rows.push([c + ' × ' + c, b.of[i].toFixed(3)]));
        // the cut-out factor belongs to a cone: one column for each cone the practice problems use, up to its open side
        const CONES = [10, 15, 20], ch2 = ['Equivalent square, cm'].concat(CONES.map(c => c + ' cm cone')), cr = [4, 5, 6, 7, 8, 9, 10, 12, 15, 20].map(e => [String(e)].concat(CONES.map(c => (e <= c ? (m.scp(e) / m.scp(c)).toFixed(3) : '–'))));
        const hh = ['depth, cm', 'PDD, %'], rr = b.DEP.concat([4, 5, 6, 7, 8, 10]).filter((x, i, a) => a.indexOf(x) === i).sort((p, q) => p - q).filter(d => d <= m.quality.Rp + 1).filter((d, i, a) => !i || dp(d) !== dp(a[i - 1])).map(d => [dp(d), m.pdd(d, 10, m.ssd0).toFixed(1)]);
        tsv = copyOf() + '\n\n' + ch2.join('\t') + '\n' + cr.map(q => q.join('\t')).join('\n') + '\n\n' + hh.join('\t') + '\n' + rr.map(q => q.join('\t')).join('\n');
        ch.set({ x: { label: 'depth (cm)', min: 0 }, y: { label: 'depth dose (%)', min: 0, max: 105 }, series: [{ name: '10 × 10 cm', color: '--s1', markers: 'circle', pts: rr.map(q => [+q[0], +q[1]]) }], label: 'Electron depth dose at 10 × 10 cm' });
        put([panel('Cones and cut-outs', [text(m.name + ': cone output factors (relative to the 10 × 10 cm cone) and cut-out factors (output of the cut-out relative to its open cone). R50 = ' + f1(m.quality.R50) + ' cm, Rp = ' + f1(m.quality.Rp) + ' cm.'), book2('mu-booktable', 'Cone output factors', head, rows), book2('mu-bookcut', 'Cut-out factors, by the equivalent square of the cut-out (4A/P)', ch2, cr)]), panel('Depth dose at 10 × 10 cm', [text('This table is for 10 × 10 cm only. A smaller cut-out can have a much lower depth dose beyond the maximum, so its own depth dose is measured.'), book2('mu-bookpdd', 'Electron depth dose', hh, rr)])]);
        return;
      }
      P.push(book2('mu-booktable', m.name + ': ' + BOOKS.find(q => q[0] === S.book)[1], head, rows), note('Values are generated from the beam model and rounded as a printed book would be. Between entries a physicist interpolates linearly; the calculator does the same and shows each look-up.'));
      put([panel(BOOKS.find(q => q[0] === S.book)[1], P, { span: 'all' })]);
    };
    X.draw();
  }

  // the trainee's tables on the page; gives them back as text for "Copy table", each under its title ('' when nothing is loaded)
  function mineBook(m, ch) {
    const B = MINE.book, text = [], table = (id, title, head, rows) => { text.push([title, head.join('\t')].concat(rows.map(q => q.join('\t'))).join('\n')); return book2(id, title, head, rows); };
    if (!B) { put([panel('Your loaded tables', note('No data loaded. Use "Load my depth data" and "Load my Sc and Sp" under "My beam data", which also offers a sample.'), { span: 'all' })]); ch.set({ x: { label: 'depth (cm)' }, y: { label: 'your data' }, series: [], empty: 'No data loaded', label: 'Your depth data against the beam model' }); return ''; }
    const dref = m.cal.depth, model = (d, s) => (B.quantity === 'PDD' ? m.pdd(d, s, m.ssd0) : B.quantity === 'TMR' ? m.tpr(d, s) / m.tpr(dref, s) : m.tpr(d, s)), list = [];
    if (B.hasDepth) {
      const dig = B.quantity === 'PDD' ? 1 : 3, head = ['depth, cm \\ field, cm'].concat(B.FS.map(String));
      list.push(panel('Your ' + B.quantity + ' table', table('mu-minetable', 'Your ' + B.quantity + ' table', head, B.DEP.map((d, i) => [String(d)].concat(B.tab[i].map(v => v.toFixed(dig)))))));
      list.push(panel('Your ' + B.quantity + ' against ' + m.name + ', per cent', [table('mu-minediff', 'Your data against the model, per cent', head, B.DEP.map((d, i) => [String(d)].concat(B.tab[i].map((v, j) => f2s((v / model(d, B.FS[j]) - 1) * 100))))), note('Positive: your value is above the model. The model is a smooth teaching model (or matched to published data for a named machine), not a measurement of your machine: differences of a per cent or so are normal.')]));
      let jc = 0; B.FS.forEach((s2, j) => { if (Math.abs(s2 - 10) < Math.abs(B.FS[jc] - 10)) jc = j; });
      const fs = B.FS[jc], pu = B.DEP.map((d, i) => [d, B.tab[i][jc]]), pm = []; for (let d = B.DEP[0]; d <= B.DEP[B.DEP.length - 1] + 1e-9; d += (B.DEP[B.DEP.length - 1] - B.DEP[0]) / 60) pm.push([d, model(d, fs)]);
      ch.set({ x: { label: 'Depth (cm)', unit: 'cm', min: 0 }, y: { label: B.quantity === 'PDD' ? 'PDD (%)' : B.quantity }, series: [{ name: m.name + ' (model)', color: '--s1', pts: pm }, { name: 'Your data', color: '--s1', dash: [5, 4], markers: 'circle', pts: pu }], legendAlways: true, label: 'Your depth data against the beam model, ' + fs + ' cm field' });
    } else ch.set({ x: { label: 'depth (cm)' }, y: { label: 'your data' }, series: [], empty: 'No depth table loaded', label: 'Your depth data against the beam model' });
    if (B.hasSc || B.hasSp) {
      const fsU = Array.from(new Set(B.scFS.concat(B.spFS))).sort((a, b) => a - b), f3 = x => (isFinite(x) ? x.toFixed(3) : '–'), at = (xs, ys, x) => { const i = xs.indexOf(x); return i >= 0 ? ys[i] : NaN; };
      list.push(panel('Your Sc and Sp against ' + m.name, table('mu-minefactors', 'Your Sc and Sp against the model', ['field, cm', 'Sc, yours', 'Sc, model', 'Sp, yours', 'Sp, model'], fsU.map(x => [String(x), f3(at(B.scFS, B.sc, x)), f3(m.sc(x)), f3(at(B.spFS, B.sp, x)), f3(m.sp(x))]))));
    }
    list.push(panel('How your tables are used', note('The calculator uses these tables only when "Use my data in the calculator" is on. Between your entries it interpolates in a straight line and holds the value at the edge outside them; it says so when that happens.')));
    put(list); return text.join('\n\n');
  }

  // ======================================================================================================
  // the calculator
  // ======================================================================================================
  function calcOpts() {
    const o = { model: S.beam, tech: S.tech, norm: S.norm, D: S.D, d: S.d, fx: S.fx, fy: S.fy, fe: S.fe > 0 ? S.fe : 0, wedge: S.wedge, tray: S.tray === 'none' ? '' : S.tray, x: S.x, y: S.y, exact: S.exact, mine: S.mine && MINE.book ? MINE.book : null };
    if (S.tech === 'SSD') o.ssd = S.ssd; else if (S.dist > 0) o.dist = S.dist;
    if (S.lungT > 0) o.lung = { t: S.lungT, rho: S.lungRho };
    return o;
  }
  // predict first: the effect of a 60 degree wedge on the monitor units of the current set-up (the calculator below shows it only when you change the wedge)
  function wedgePredict() {
    const actual = () => { const o0 = Object.assign(calcOpts(), { wedge: 0, trace: null }), o6 = Object.assign({}, o0, { wedge: 60 }); return 100 * (muPhoton(o6).mu / muPhoton(o0).mu - 1); };
    const p = W3.predictNow({ id: 'mu-predict-wedge', prompt: 'Before you touch the wedge control: by what percentage do the monitor units rise when a 60° wedge is added to this set-up?', unit: '%', tolerance: 5, format: v => fmt.fix(v, 1) }, actual, (g, a) => {
      const d = Math.abs(g - a); W3.step('mu-wedge', 0); W3.step('mu-wedge', 1);
      W3.done('mu-wedge', { stars: d <= 2 ? 3 : d <= 5 ? 2 : 1, value: a, unit: '%', note: 'The wedge adds ' + f1(a) + '% to the monitor units; you guessed ' + f1(g) + '%' });
    });
    return p && p.el ? h('div', { id: 'mu-predict' }, p.el) : null;
  }
  // the photon set-up shared by the calculator and the plan check: the same values, the same ids, and on both pages a control for every value
  function photonGroups(check) {
    const sad = S.tech === 'SAD', where = check ? ' (collimator)' : sad ? ', collimator at isocentre' : ' at the surface';
    return [group('Set-up', [segF('tech', 'Set-up', 'tech', check ? [['SAD', 'Isocentric'], ['SSD', 'Fixed SSD']] : [['SAD', 'Isocentric (TMR / TPR)'], ['SSD', 'Fixed SSD (PDD)']], true), sad ? segF('norm', 'Normalisation', 'norm', [['TMR', 'TMR (dmax)'], ['TPR', 'TPR (10 cm)']]) : null,
      field('D', check ? 'Dose' : 'Dose to deliver', 'D', 'cGy'), field('d', check ? 'Depth' : 'Depth of the point', 'd', 'cm', { step: 0.5, min: check ? undefined : 0 }), S.tech === 'SSD' ? field('ssd', 'SSD', 'ssd', 'cm') : field('dist', 'Source to point (0 = SAD)', 'dist', 'cm'),
      field('fx', 'Field X' + where, 'fx', 'cm', { min: check ? undefined : 0.5 }), field('fy', 'Field Y' + where, 'fy', 'cm', { min: check ? undefined : 0.5 })], { id: 'mu-g-setup' }),
    more('Shaping and accessories', [field('fe', 'Shaped field, equivalent square (0 = open)', 'fe', 'cm'), select('wedge', 'Wedge', 'wedge', wbList(), true), select('tray', 'Tray', 'tray', trayList())], true),
    more('Off axis and lung', [field('x', 'Off axis, X', 'x', 'cm'), field('y', 'Off axis, Y', 'y', 'cm'), field('lungt', 'Lung above the point', 'lungT', 'cm', { min: 0 }), field('lungrho', 'Lung electron density', 'lungRho', '', { step: 0.05, min: 0.05 })], !!(S.x || S.y || S.lungT))];
  }
  const withPhotonBeam = () => { const l = photonBeams(); if (!l.some(m => m.id === S.beam)) S.beam = (l[0] || {}).id; };
  function tabCalc() {
    const wb = X.wb; let last = null;
    withPhotonBeam();
    X.dock(photonGroups(false).concat([more('Look-up', [segF('exact', 'Look-up', 'exact', [['false', 'Interpolate the data book'], ['true', 'Exact from the model']])], S.exact)]));
    wb.own(BL.ui.button({ id: 'mu-copycalc', label: 'Copy the calculation', icon: 'copy', kind: 'quiet', size: 'small', onClick: () => { if (!last) { BL.toast('Choose a photon beam first.'); return; }
      BL.copy(equationText(last.factors, 'MU', '') + '\n' + last.factors.filter(f => f.val !== null).map(f => f.sym + ' = ' + f4(f.val) + '  (' + f.how + ')').join('\n') + '\nMU = ' + f1(last.mu), 'Calculation copied'); } }));
    const pic = setupStage(() => photonSetup(calcOpts()));
    wb.panes([{ id: 'setup', title: 'The set-up', el: pic.el, caption: TOSCALE }]);
    wb.predictSlot(wedgePredict());
    X.draw = function () {
      const o = calcOpts(), tr = []; o.trace = tr; let r = null, err = '';
      try { r = muPhoton(o); } catch (e) { err = e.message; }
      last = r; muStrip(r); pic.redraw();
      if (!r) { wb.status(null); put([err ? BL.ui.callout('warn', 'Check the inputs: ' + err) : note('Choose a photon beam.')]); return; }
      wb.status('Rounded to ' + Math.round(r.mu) + ' MU for the plan.');
      const m = r.model, g = r.geom, eqv = eq(S.fx, S.fy), list = [];
      list.push(panel('The equation', [equation('mu-eq', r.factors), factorTable('mu-factors', r.factors),
        h('p', { class: 'prose small', text: 'Field sizes used: collimator ' + S.fx + ' × ' + S.fy + (S.tech === 'SSD' ? ' cm at the surface, which is ' + f1(g.cx) + ' × ' + f1(g.cy) + ' cm at the isocentre; ' : ' cm at the isocentre; ') + 'Sc uses the equivalent square of the collimator (' + f1(g.c) + ' cm); ' + (S.tech === 'SAD' ? 'Sp and ' + S.norm + ' use the ' + (S.fe > 0 ? 'shaped field (equivalent square) ' : 'field ') + 'at the depth of the point: ' + f1(g.rd) + ' cm.' : 'the PDD uses the field at the surface (' + f1(g.surface) + ' cm), and Sp the ' + (S.fe > 0 ? 'shaped field (equivalent square) ' : 'field ') + 'at the normalisation depth d0: ' + f1(g.rD0) + ' cm, read in the Sp table as ' + f1(g.rd0) + ' cm. Sp is not taken at the depth of the point in a fixed-SSD set-up: the PDD already carries the change of scatter with depth.') })], { span: 'all' }));
      if (S.mine && MINE.book) {
        const rm = muPhoton(Object.assign({}, o, { mine: null, trace: null })), info = r.mineInfo || { used: [], fell: [] }, dd = 100 * (r.mu / rm.mu - 1), t = TOL(dd);
        list.push(BL.ui.panel('Your data against the model', [BL.ui.tiles([BL.ui.tile({ id: 'mu-mine-mu', label: 'MU with your data', value: r.mu, unit: 'MU', format: f1 }), BL.ui.tile({ id: 'mu-mine-model', label: 'MU from the model data book', value: rm.mu, unit: 'MU', format: f1 }),
          BL.ui.tile({ id: 'mu-mine-diff', label: 'Difference', value: dd, unit: '%', format: f2s, state: t[0], stateLabel: t[1] })], { dense: true }),
          h('p', { class: 'prose small', id: 'mu-mine-used', text: 'Taken from your tables: ' + (info.used.join(', ') || 'nothing (your tables do not cover this set-up)') + '. Taken from the model: ' + info.fell.concat(['OAR']).join(', ') + '. Two good data books for the same beam usually agree within about 2%; an independent check commonly allows 2 to 3%. Values outside your tables are held at the table edge.' })], { id: 'mu-minecmp', span: 'all' }));
      }
      const why = [];
      if (S.fx !== S.fy) why.push('Rectangle ' + S.fx + ' × ' + S.fy + ': equivalent square 4A/P = ' + f4(eqv) + ' cm.');
      if (S.tech === 'SSD' && S.ssd !== m.ssd0) why.push('SSD ' + S.ssd + ' cm differs from the tabulated ' + m.ssd0 + ' cm: Mayneord factor, ' + (S.exact ? 'not used in exact mode, the model gives the PDD at this SSD directly' : 'F = ' + f4(mayneord(m.ssd0, S.ssd, S.d, m.cal.depth)) + '. It assumes that only the inverse square changes with SSD and that the scatter does not, so it is approximate, and worse for large fields, large changes of SSD and shallow depths.') + '');
      if (S.lungT > 0) why.push('Radiological depth = ' + f1(S.d) + ' − ' + S.lungT + ' × (1 − ' + S.lungRho + ') = ' + f1(g.drad) + ' cm. A ratio of TMR ignores the change of lateral scatter in and around lung.');
      if (r.warn) why.push('A value lies outside the printed tables and was held at the table edge.');
      const vs = r.diffPct !== undefined ? h('p', { class: 'prose small', id: 'mu-vs-model', text: 'Open field check: this program\'s beam model gives ' + f4(r.modelRate) + ' cGy/MU at this point; the hand calculation gives ' + f4(r.rate) + ' (' + (r.diffPct >= 0 ? '+' : '') + f1(r.diffPct) + '%). The difference is the interpolation and the simplifications of the formalism.' }) : null;
      if (why.length || vs) list.push(panel('Notes on this set-up', why.map(note).concat(vs ? [vs] : [])));
      list.push(panel('Look-ups used', tr.length ? h('ul', { class: 'small prose' }, lookupLines(tr).map(t => h('li', { text: t }))) : note('Exact mode: no table was read.')));
      list.push(panel('Calibration geometry of ' + m.name, calBox(m, r).concat([note('Teaching values: wedge and tray factors are defined in this program (typical, not measured). TG-71: Gibbons et al., Med Phys 2014;41:031501.')])));
      put(list);
    };
    X.draw();
  }
  function calBox(m, r) {
    const cal = m.cal, dref = cal.depth, D0p = Math.pow((cal.ssd + dref) / m.sad, 2), tprRef = m.tpr(dref, 10);
    const L = [h('p', { class: 'small', text: 'The model gives 1 cGy per MU at SSD ' + cal.ssd + ' cm, depth ' + dp(dref) + ' cm, field ' + cal.fs + ' × ' + cal.fs + ' cm (check: the model returns ' + f4(m.dose(0, 0, dref, { fx: cal.fs, fy: cal.fs, ssd: cal.ssd })) + ' there).' }),
      h('p', { class: 'small', text: 'At the isocentre (SAD ' + m.sad + ' cm), at the depth of maximum, in a ' + cal.fs + ' × ' + cal.fs + ' cm field: D′0 = 1 × ((' + cal.ssd + ' + ' + dp(dref) + ') / ' + m.sad + ')² = ' + f4(D0p) + ' cGy/MU. At 10 cm depth at the isocentre: D′0(10) = D′0 / TPR(' + dp(dref) + ', 10) = ' + f4(D0p / tprRef) + ' cGy/MU. A clinic that calibrates at 10 cm and the one that calibrates at the depth of maximum are using the same beam; the conversion is a TPR or a depth dose.' })];
    return L;
  }

  // ======================================================================================================
  // several fields
  // ======================================================================================================
  const LATMAX = 12, latX = () => Math.min(S.pFx, LATMAX);                     // the lateral fields: as wide as the AP and PA fields, up to 12 cm
  function tabMulti() {
    const wb = X.wb, two = S.kind === 'pair'; let r = null;
    withPhotonBeam();
    X.dock([group('Fields', [segF('kind', 'Arrangement', 'kind', [['pair', 'Parallel-opposed pair'], ['box', 'Four-field box']], true), field('D', 'Dose at the isocentre point', 'D', 'cGy'), field('pt', 'AP separation', 'pT', 'cm'),
      two ? field('pa', 'Depth of the point from the anterior surface', 'pA', 'cm') : field('bt2', 'Lateral separation', 'bT2', 'cm'), two ? field('pw', 'Share from the anterior field', 'pW', '%') : null,
      field('pfx', 'AP/PA field X at the isocentre', 'pFx', 'cm'), field('pfy', two ? 'AP/PA field Y' : 'Field Y of all four fields', 'pFy', 'cm'), two ? null : h('p', { class: 'ui-hint', id: 'mu-lathint', text: 'The lateral fields are as wide as the AP and PA fields, but never wider than ' + LATMAX + ' cm.' })], { id: 'mu-g-fields' })]);
    const pic = setupStage(() => (r ? { kind: 'fields', T: S.pT, T2: S.bT2, a: two ? S.pA : undefined, fx: S.pFx, fxL: latX(), four: !two, names: r.beams.map(b => b.name), mu: r.beams.map(b => b.mu), words: (two ? 'A parallel-opposed pair' : 'A four-field box') + ' of ' + BL.beams.get(S.beam).name + ' beams: ' + r.beams.map(b => b.name + ' ' + f1(b.mu) + ' MU').join(', ') + '.' } : null));
    wb.panes([{ id: 'setup', title: 'The fields through the patient', el: pic.el, caption: 'Drawn to scale: the plane through the isocentre, seen from the feet.' }]);
    X.draw = function () {
      const m = BL.beams.get(S.beam), common = { model: m, norm: 'TMR', exact: S.exact, D: S.D };
      r = two ? pair(Object.assign(common, { T: S.pT, a: S.pA, wA: S.pW / 100, fx: S.pFx, fy: S.pFy })) : box(Object.assign(common, { T1: S.pT, T2: S.bT2, fxA: S.pFx, fyA: S.pFy, fxL: latX(), fyL: S.pFy }));
      pic.redraw(); wb.status(m.name + ', ' + f1(S.D) + ' cGy at the point');
      strip(r.beams.map((b, i) => [i ? 'mu-tile-f' + i : 'mu-tile-mu', (i ? '' : 'Monitor units, ') + (i ? b.name + ' field' : b.name.toLowerCase() + ' field'), b.mu, 'MU', f1, 'share ' + f1(100 * b.w) + '%, ' + f1(b.d) + ' cm deep']));
      put([panel('Each field', [book2('mu-fieldtable', 'Each field of the arrangement', ['Field', 'Size at the isocentre, cm', 'Depth to point, cm', 'Share, %', 'cGy/MU at the point', 'MU', 'Entrance dose at dmax, cGy', 'Exit dose at the far surface, cGy'], r.beams.map((b, i) => [b.name, f1(i > 1 ? latX() : S.pFx) + ' × ' + f1(S.pFy), f1(b.d), f1(100 * b.w), f4(b.rate), f1(b.mu), f1(b.entrance), isFinite(b.exit) ? f1(b.exit) : '–']), { stack: true }),
        two ? h('p', { class: 'prose small', id: 'mu-pairfront', text: 'Dose at the anterior depth of maximum from both fields: ' + f1(r.frontFromA) + ' (anterior) + ' + f1(r.frontFromP) + ' (posterior, at ' + f1(r.T - m.cal.depth) + ' cm deep) = ' + f1(r.frontDmax) + ' cGy. With high-energy beams the entrance doses are lower than the dose at the mid-plane only if the separation is small; a pair of low-energy beams on a thick patient is hotter at the surface than at the centre.' }) : note('The four fields share the dose equally here; the point is on the common axes so every field is an isocentric calculation with the point at the isocentre. Entrance dose is the dose at the depth of maximum under each field from that field alone.'),
        note('Method: for each field, MU = (share of D) / (dose per MU at the point from that field alone). The dose at the point is then the sum of the fields, by construction D. Entrance and exit doses use the same factors at the other depth and the other distance from the source.')], { span: 'all' })]);
    };
    X.draw();
  }

  // ======================================================================================================
  // electrons
  // ======================================================================================================
  function tabElectrons() {
    const wb = X.wb, l = electronBeams(); if (!l.some(m => m.id === S.eBeam)) S.eBeam = (l[0] || {}).id;
    X.dock([group('Set-up', [field('cone', 'Cone (applicator) side', 'cone', 'cm'), field('cutx', 'Cut-out X', 'cutx', 'cm'), field('cuty', 'Cut-out Y', 'cuty', 'cm'), field('essd', 'SSD', 'eSsd', 'cm'), field('evs', 'Effective SSD', 'eVs', 'cm')], { id: 'mu-g-esetup' }),
      more('Prescription', [field('eD', 'Dose', 'eD', 'cGy'), segF('emode', 'Prescribed at', 'eMode', [['depth', 'A depth'], ['level', 'A depth-dose level']], true), S.eMode === 'depth' ? field('edepth', 'Depth', 'eDepth', 'cm', { step: 0.5 }) : field('elevel', 'Level on the fall-off', 'eLevel', '%')], true)]);
    let r = null;
    const pic = setupStage(() => (r ? electronSetup({ model: r.model, cone: S.cone, cx: S.cutx, cy: S.cuty, ssd: S.eSsd, d: r.depth }) : null)), ch = stageChart();
    X.panes([{ id: 'setup', title: 'The set-up', short: 'Set-up', el: pic.el, caption: TOSCALE }, { id: 'pdd', title: 'Depth dose and the prescribed depth', short: 'Depth dose', el: ch.box }]);
    wb.trace({ chart: ch });
    X.draw = function () {
      const o = { model: S.eBeam, cone: S.cone, cx: S.cutx, cy: S.cuty, ssd: S.eSsd, ssdEff: S.eVs, D: S.eD };
      if (S.eMode === 'level') o.level = S.eLevel; else o.d = S.eDepth;
      r = electrons(o); pic.redraw();
      if (!r) { wb.status(null); strip([['mu-tile-mu', 'Monitor units', NaN, 'MU', f1, 'Choose an electron beam.']]); put([note('Choose an electron beam.')]); return; }
      wb.status('Rounded to ' + Math.round(r.mu) + ' MU for the plan.');
      strip([['mu-tile-mu', 'Monitor units', r.mu, 'MU', f1, 'for ' + f1(r.D) + ' cGy at the prescribed depth'], ['mu-tile-edepth', 'Depth', r.depth, 'cm', f1, S.eMode === 'level' ? 'of the ' + S.eLevel + '% line' : 'as prescribed'], ['mu-tile-epdd', 'PDD there', r.pdd, '%', f1, 'of the maximum on the axis'], ['mu-tile-egap', 'Air gap', r.gap, 'cm', f1, 'SSD less the calibration SSD']]);
      const m = r.model, pts = []; for (let d = 0; d <= m.quality.Rp * 1.25; d += m.quality.Rp / 60) pts.push([d, m.pdd(d, r.cut, m.cal.ssd)]);
      ch.set({ x: { label: 'depth (cm)', min: 0 }, y: { label: 'depth dose (%)', min: 0, max: 105 }, series: [{ name: m.name + ', this cut-out', color: '--s1', pts: pts }], marks: [{ x: r.depth, label: f1(r.pdd) + '%' }], label: 'Electron depth dose for this cut-out, with the prescribed depth' });
      put([panel('The equation', [equation('mu-eeq', r.factors), factorTable('mu-efactors', r.factors), h('p', { class: 'prose small', text: 'Cut-out equivalent square (4A/P) = ' + f4(r.cut) + ' cm. The model\'s own dose per MU here is ' + f4(r.modelRate) + ' cGy/MU against ' + f4(r.rate) + ' by hand (' + (r.diffPct >= 0 ? '+' : '') + f1(r.diffPct) + '%); the small difference is the air-gap factor being applied at the depth of maximum.' })], { span: 'all' }),
        panel('Why the electron calculation is different', note('The output depends strongly on the cut-out, because the electrons scatter in the applicator and in the patient; the cone factor and the cut-out factor are measured, not calculated, and a cut-out smaller than about the practical range stops the central-axis dose reaching equilibrium. At an extended SSD the inverse square law applies from an effective source position, not from the physical target; the effective SSD is found by measurement, below. The depth-dose curve also changes with an air gap, in a way this hand calculation ignores. Prescription is usually to a depth-dose line (80 or 90%) that covers the target, not to the depth of maximum.'))]);
    };
    X.draw();
    // effective SSD exercise
    const ex = effSSDExercise(S.effSeed), res = h('p', { id: 'mu-effres', class: 'prose small', role: 'status' }), plot = h('div'), fit = fitEffSSD(ex.gaps, ex.M);
    const c2 = new BL.Chart(plot, { aspect: 0.5, maxH: 280, minH: 170 }); X.charts.push(c2);
    c2.set({ x: { label: 'air gap, cm', name: 'gap', unit: 'cm', min: 0 }, y: { label: 'sqrt(M0 / M)', name: 'sqrt(M0/M)', min: 1 }, series: [{ name: 'Readings', color: '--s1', pts: ex.gaps.map((g, i) => [g, fit.y[i]]), type: 'line' }], label: 'Square root of the reading ratio against air gap' });
    const inp = BL.ui.number({ id: 'mu-effguess', label: 'Your effective SSD', unit: 'cm', value: S.effAns, empty: true, onChange: v => { S.effAns = v; save(); } });
    // a fit that was shown before any answer was given is no measurement: these readings then count no more for the challenge
    const reveal = () => { const v = typed(inp); if (!isFinite(v)) S.effSeen = true; if (!S.effSeen) effMission(v, fit.ssdEff); save(); res.textContent = 'Fitted line: slope ' + f4(fit.slope) + ' per cm, so SSD(eff) = 1 / slope = ' + f1(fit.ssdEff) + ' cm. ' + (isFinite(v) ? (Math.abs(v - fit.ssdEff) <= 0.03 * fit.ssdEff ? 'Your answer is within 3% of the fit.' : 'Your answer is more than 3% from the fit.') : '') + (!S.effSeen ? '' : ' The fit was shown before you gave an answer, so press New readings for the challenge.') + ' The unit in this exercise was given an effective SSD of ' + f1(ex.trueSSD) + ' cm (a teaching value); readings carry ±0.3% noise.'; };
    put([panel('Exercise: measure an effective SSD', [note('Relative readings M at the depth of maximum, same cone and cut-out, as the cone is raised by an air gap g above the nominal SSD. Plot sqrt(M0 / M) against g: a straight line of slope 1 / SSD(eff), because M follows 1 / (SSD(eff) + g)². For readings taken at the depth of maximum d_m, 1 / slope is strictly SSD(eff) + d_m; the exercise leaves this step out.'), book2('mu-efftable', 'Readings against air gap', ['Air gap, cm'].concat(ex.gaps.map(String)), [['Reading M'].concat(ex.M.map(v => v.toFixed(2)))], { frozen: false }), plot,
      h('div', { class: 'row mu-ask' }, inp, BL.ui.button({ id: 'mu-effcheck', label: 'Show the fit', size: 'small', onClick: reveal }), BL.ui.button({ id: 'mu-effnew', label: 'New readings', kind: 'quiet', size: 'small', onClick: () => { S.effSeed++; S.effAns = null; S.effSeen = false; save(); X.rebuild(); } })), res], { id: 'mu-effbox' })], true);
  }
  const typed = el => { const i = el.querySelector('input'); return parseFloat(String(i ? i.value : '').replace(',', '.').replace('−', '-')); };

  // ======================================================================================================
  // cobalt and kilovoltage timers
  // ======================================================================================================
  function tabTimers() {
    const wb = X.wb;
    X.dock([more('Cobalt-60 (SSD technique)', [field('corate', 'Rate at calibration (reference point)', 'coRate', 'cGy/min'), field('comonths', 'Time since calibration', 'coMonths', 'months'), field('cofx', 'Field X', 'coFx', 'cm'), field('cofy', 'Field Y', 'coFy', 'cm'), field('cod', 'Depth', 'coDepth', 'cm'), field('coD', 'Dose', 'coD', 'cGy'), field('coerr', 'Timer (shutter) error', 'coErr', 'min', { step: 0.005 })], true),
      more('Kilovoltage unit', [field('kvout', 'Output at calibration SSD', 'kvOut', 'cGy/min'), field('kvcal', 'Calibration SSD', 'kvCal', 'cm'), field('kvssd', 'Treatment SSD', 'kvSsd', 'cm'), field('kvaf', 'Applicator factor', 'kvAf', ''), field('kvpdd', 'Depth dose at the prescription depth', 'kvPdd', '%'), field('kvd', 'Dose', 'kvD', 'cGy'), field('kverr', 'Timer error', 'kvErr', 's')])], true);
    const co = BL.beams.get('co60'), pic = setupStage(() => (co ? photonSetup({ model: co, tech: 'SSD', ssd: co.ssd0, d: S.coDepth, fx: S.coFx, fy: S.coFy }) : null)), ch = stageChart();
    X.panes([{ id: 'setup', title: 'The cobalt set-up', short: 'Set-up', el: pic.el, caption: TOSCALE }, { id: 'decay', title: 'The cobalt rate as the source decays', short: 'Decay', el: ch.box }]);
    wb.trace({ chart: ch });
    X.draw = function () {
      const c = cobalt({ rate0: S.coRate, years: S.coMonths / 12, D: S.coD, d: S.coDepth, fx: S.coFx, fy: S.coFy, timerErr: S.coErr }), k = kv({ out: S.kvOut, ssdCal: S.kvCal, ssd: S.kvSsd, af: S.kvAf, D: S.kvD, pdd: S.kvPdd, timerErr: S.kvErr / 60 }), pts = [], end = Math.max(72, Math.ceil(S.coMonths / 12) * 12);
      pic.redraw(); for (let t = 0; t <= end; t += end / 72) pts.push([t, decay(S.coRate, t / 12)]);
      ch.set({ x: { label: 'months since calibration', min: 0, max: end }, y: { label: 'rate (cGy/min)', min: 0 }, series: [{ name: 'Rate at the reference point', color: '--s1', pts: pts }], marks: [{ x: S.coMonths, label: 'today' }], label: 'Cobalt-60 dose rate against the months since calibration' });
      wb.status('Treatment times: a source and a tube are set by a timer, not by monitor units.');
      strip((c ? [['mu-tile-co', 'Cobalt: set on the timer', c.time, 'min', f4, 'time needed ' + f4(c.calcTime) + ' min, less the timer error'], ['mu-tile-rate', 'Rate today', c.rateToday, 'cGy/min', f1, 'from ' + f1(S.coRate) + ' at calibration'], ['mu-tile-decay', 'Decay factor', c.decay, '', f4, 'after ' + S.coMonths + ' months']] : []).concat([['mu-tile-kv', 'kV: set on the timer', k.time * 60, 's', f1, f1(k.calcTime * 60) + ' s less the timer error']]));
      put([c ? panel('Cobalt-60', [factorTable('mu-cofactors', c.factors), h('p', { class: 'prose small', id: 'mu-cotext', text: 'Time = D / (rate today × Sc × Sp × PDD × inverse square). The source decays with a half-life of about ' + HALF_LIFE_CO + ' years (typical value), so about 1.1% of the rate is lost each month. Timer error: while the source travels in and out, dose is delivered that the timer does not count; if the exposure runs ' + S.coErr + ' min longer than the set time, set the time ' + S.coErr + ' min shorter. Cobalt data are read from the model\'s co60 beam; the rate and the timer error are teaching values.' })]) : panel('Cobalt-60', note('The cobalt model is not loaded.')),
        panel('Kilovoltage', [factorTable('mu-kvfactors', k.factors), note('A kilovoltage unit does not decay; its output is measured at the calibration distance with each applicator and its quality (half-value layer). Kilovoltage data are not part of the beam models here, so the output, applicator factor and depth dose are supplied by you (teaching values).')])]);
    };
    X.draw();
  }

  // ======================================================================================================
  // practice
  // ======================================================================================================
  const onPaper = () => /^(compact|medium)$/.test(BL.ui.tier());
  const newSeed = () => Math.floor(Math.random() * 1e6) + 1;
  // S.prShown: the solution of this problem has been on the page (after Check or "Show the solution"). From then on the problem counts no more.
  function tabPractice() {
    const wb = X.wb; let P = null, err = '';
    try { P = problem(S.prSeed, S.prCat, S.prLevel); } catch (e) { err = e.message; }
    const res = h('div', { id: 'mu-prres' }), again = by => { S.prAns = ''; S.prShown = false; save(); X.rebuild(by); };
    const next = by => { S.prSeed = newSeed(); again(by); };                    // also for another kind of problem: going back to the first kind must not bring a solved one back
    const which = group('Kind of problem', [BL.ui.select({ id: 'mu-prcat', label: 'Category', items: CATS.map(c => [c[0], c[1]]), value: S.prCat, onChange: v => { S.prCat = v; next('mu-prcat'); } }),
      BL.ui.seg({ id: 'mu-prlevel', label: 'Difficulty', items: [[1, 'Level 1'], [2, 'Level 2'], [3, 'Level 3']], value: S.prLevel, onChange: v => { S.prLevel = +v; next('mu-prlevel'); } })], { id: 'mu-g-kind' });
    wb.own(BL.ui.button({ id: 'mu-prnext', label: 'New problem', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => next() }));
    if (!P) { X.dock([which]); wb.panes([{ id: 'setup', title: 'The problem', el: setupStage(() => null).el }]); X.draw = () => { }; put([BL.ui.callout('warn', 'Could not make a problem: ' + err)]); return; }
    const ans = BL.ui.number({ id: 'mu-pranswer', label: 'Your answer', unit: P.unit, value: S.prAns === '' ? null : S.prAns, empty: true, onChange: v => { S.prAns = v === null ? '' : String(v); } });
    const tally = () => { const R = S.prRes || {}; let n = 0, ok = 0; for (const c of CATS) if (R[c[0]]) { n += R[c[0]].n; ok += R[c[0]].ok; } return { n: n, ok: ok }; };
    const record = () => { const R = S.prRes || {}, rows = CATS.filter(c => R[c[0]]).map(c => [c[1], String(R[c[0]].n), String(R[c[0]].ok), R[c[0]].n ? Math.round(100 * R[c[0]].ok / R[c[0]].n) + '%' : '–']);
      return panel('Your record', [rows.length ? book2('mu-prtable', 'Your record by category', ['Category', 'Tried', 'Correct', 'Score'], rows) : note('No attempts yet.'), note('Accepted within 1% or 1 MU. A problem counts once, and only before its solution is shown. Parameters are chosen at random from sensible ranges; the problem number is the seed, so a problem can be set again. Look-ups are from the data book of the chosen beam model, interpolated as on paper.')], { id: 'mu-prrec' }); };
    const worked = () => panel('Worked solution', [h('ol', { class: 'small prose' }, P.steps.map(t => h('li', { text: t }))),
      P.cat === 'eqsq' || P.cat === 'effssd' ? null : factorTable('mu-prfactors', P.factors.filter(f => f.name !== '' || f.sym)),
      P.lookups && P.lookups.length ? h('div', null, h('h3', { class: 'ui-label', text: 'Table look-ups (interpolated from the data book)' }), h('ul', { class: 'small prose' }, P.lookups.map(t => h('li', { text: t })))) : null,
      note('Beam: ' + (P.model || '–') + '. ' + (/^electron/.test(P.cat) ? 'The cone and cut-out factors are the model’s own; the data book prints them to three decimals, so a value from the book can differ a little, well within the 1%.' : 'The answer is exact to the data book entries; rounding the factors to four decimals as shown reproduces it.'))], { span: 'all' });
    X.draw = function () {
      const t = tally();
      strip([['mu-tile-row', 'Correct in a row', STREAK.n, '', String, 'three in a row completes the challenge'], ['mu-tile-tried', 'Tried', t.n, '', String, 'in every category'], ['mu-tile-ok', 'Correct', t.ok, '', String, 'within 1% or 1 MU'], ['mu-tile-score', 'Score', t.n ? 100 * t.ok / t.n : NaN, '%', v => fmt.fix(v, 0), t.n ? 'of the problems tried' : 'no attempts yet']]);
      put([S.prShown ? worked() : null, record()]);
    };
    const check = () => {
      const v = typed(ans); BL.clear(res);
      if (!isFinite(v)) { res.appendChild(note('Enter a number first.')); BL.ui.announce('Enter a number first.'); return; }
      S.prAns = String(v);
      const ok = accept(P, v), first = !S.prShown;
      if (first) { const R = S.prRes = S.prRes || {}, k = R[P.cat] = R[P.cat] || { n: 0, ok: 0 }; k.n++; if (ok) k.ok++; }
      if (!first) { /* the verdict is given, nothing is counted */ } else if (ok) { STREAK.n++; STREAK.lv = STREAK.n === 1 ? S.prLevel : Math.min(STREAK.lv, S.prLevel); W3.step('mu-practice', 0); W3.step('mu-practice', 1); W3.progress('mu-practice', Math.min(1, STREAK.n / 3), STREAK.n + ' in a row'); W3.done('mu-practice', { stars: STREAK.n >= 3 ? (STREAK.lv >= 2 ? 3 : 2) : 1, value: STREAK.n, unit: 'in a row', note: STREAK.n >= 3 ? 'Three in a row' : 'One more to go' }); } else { STREAK.n = 0; STREAK.lv = 9; }
      S.prShown = true; X.live = false; save(); X.draw();
      // as many decimals as it takes to see a difference of 1%: a cobalt time is a few minutes
      const fv = x => fmt.fix(x, P.unit === 'min' ? 3 : P.unit === 'cm' ? 2 : 1);
      const said = [ok ? 'Correct. ' : 'Not within 1%' + (P.unit === 'MU' ? ' or 1 MU' : '') + '. ', 'The answer is ' + fv(P.answer) + ' ' + P.unit + '; you entered ' + fv(v) + '.' + (first ? '' : ' The solution was already shown, so this try does not count.')];
      res.appendChild(BL.ui.callout(ok ? 'good' : 'warn', h('p', null, h('b', { text: said[0] }), said[1]), { id: 'mu-prverdict' })); BL.ui.announce(said.join('') + ' The worked solution is below.');
    };
    ans.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') setTimeout(check, 0); });
    // the problem and its answer stand in the dock beside the picture; where the dock is a sheet of its own (below the expanded tier)
    // they stand on paper, first under the read-outs, so that the page opens with its question
    const kids = [h('p', { id: 'mu-prstem', class: 'prose', text: P.stem }), ans, h('div', { class: 'row' }, BL.ui.button({ id: 'mu-prcheck', label: 'Check', kind: 'primary', size: 'small', onClick: check }), BL.ui.button({ id: 'mu-prshow', label: 'Show the solution', kind: 'quiet', size: 'small', onClick: () => { if (!S.prShown) { STREAK.n = 0; STREAK.lv = 9; } S.prShown = true; X.live = false; save(); X.draw(); BL.ui.announce('The worked solution is below.'); } })), res], paper = onPaper();
    if (paper) { X.lead = panel('Problem ' + P.seed, kids, { id: 'mu-g-problem', span: 'all' }); wb.panels.appendChild(X.lead); }
    X.dock([paper ? null : group('Problem ' + P.seed, kids, { id: 'mu-g-problem' }), which]);
    X.offs.push(BL.ui.onTier(() => { if (onPaper() !== paper) setTimeout(() => { if (X && X.tab === 'practice' && onPaper() !== paper) { S.prAns = ans.value === null || ans.value === undefined ? '' : String(ans.value); X.rebuild(); } }, 0); }));
    const pic = setupStage(() => P.show || null);
    wb.panes([{ id: 'setup', title: catName(P.cat), el: pic.el, caption: P.show && P.show.kind === 'single' ? TOSCALE : '' }]);
    wb.status(P.model ? 'Beam: ' + P.model : null);
    X.draw();
  }

  // ======================================================================================================
  // check my plan
  // ======================================================================================================
  function tabCheck() {
    const wb = X.wb;
    withPhotonBeam();
    const g = photonGroups(true); X.dock([group('The plan', [field('ckmu', 'MU from the plan', 'ckMu', 'MU')], { id: 'mu-g-plan' })].concat(g));
    const pic = setupStage(() => photonSetup(calcOpts()));
    wb.panes([{ id: 'setup', title: 'The set-up checked', el: pic.el, caption: TOSCALE }]);
    X.draw = function () {
      pic.redraw();
      const o = Object.assign(calcOpts(), { mu: S.ckMu, tech: S.tech }); o.exact = false;
      const c = checkPlan(o); if (!c.result) { wb.status(null); strip([['mu-tile-mu', 'Independent MU', NaN, 'MU', f1, 'Choose a photon beam.']]); put([note('Choose a photon beam.')]); return; }
      const lv = c.verdict.level;
      wb.status('Independent check of ' + f1(c.planned) + ' MU');
      strip([['mu-tile-mu', 'Independent MU', c.indep, 'MU', f1, 'by hand, from the data book'], ['mu-tile-plan', 'Plan MU', c.planned, 'MU', f1, 'as entered'], ['mu-tile-check', 'Difference', c.pct, '%', f2s, 'plan against the independent value', lv, lv === 'good' ? 'Within 3%' : lv === 'warn' ? '3 to 5%' : 'Above 5%']]);
      put([BL.ui.callout(lv === 'good' ? 'good' : lv === 'warn' ? 'warn' : 'bad', c.verdict.text, { id: 'mu-ckverdict' }), panel('Independent calculation', factorTable('mu-ckfactors', c.result.factors), { span: 'all' }),
        panel('Action levels', [h('ul', { class: 'small prose' }, LEVELS.map(l => h('li', { text: l[1] + ': ' + l[2] + '.' }))), note('These levels are typical, not mandatory: each clinic sets its own. AAPM Task Group 114 (Stern et al., Med Phys 2011;38:504) describes an independent-check programme for non-IMRT treatments. A plan point taken from a treatment planning system (convolution or superposition) is expected to differ from a hand calculation more in lung, near surfaces, in small fields and for irregular fields, so the level is wider there.')]), panel('When the two differ', note('Common causes of a large difference: collimator size used for Sp instead of the field at depth; wedge or tray factor missing or counted twice; PDD used for an isocentric plan or TMR for a fixed-SSD plan; depth measured to the wrong point; normalisation at 10 cm against dmax mixed up; MU for one field used for the sum of fields.'))]);
    };
    X.draw();
  }

  // ======================================================================================================
  // limits
  // ======================================================================================================
  function tabLimits() {
    const wb = X.wb, pic = setupStage(() => photonSetup(calcOpts()));
    withPhotonBeam(); X.dock([]);
    wb.panes([{ id: 'setup', title: 'The set-up of the calculator', el: pic.el, caption: TOSCALE }]);
    X.draw = () => { muStrip(calcNow()); pic.redraw(); wb.status('The calculator’s set-up, as you left it'); };
    put([panel('Where a hand calculation stops being reliable', h('ul', { class: 'prose' }, [
      ['Small fields. ', 'Below about 3 cm the tabulated Sc and Sp rest on a few measurements of difficult detectors; lateral electronic equilibrium is lost and the output falls sharply with field size. The equivalent square is not defined well for slits. The data book here stops at 3 cm.'],
      ['IMRT and VMAT. ', 'Each segment has its own shape and a tiny weight; there is no single field to call "equivalent square". The independent check is of the fluence, not of a point from a table: a second dose calculation, an in-house program with a fluence model, or a measurement (see the QA pages).'],
      ['Heterogeneities. ', 'The ratio of TMR at the radiological depth ignores the change of lateral scatter. It is not safe in lung with a small field or a high-energy beam, near the edge of the field, or beyond the lung where build-up is slow. Convolution-superposition and Monte Carlo algorithms do better.'],
      ['Off-axis points in flattening-filter-free beams. ', 'The profile falls away from the axis in a way that depends on depth, energy and field size; one table of off-axis ratios per depth is needed, and the horns of a filtered beam disappear. A point 8 cm from the axis can differ by several per cent between filtered and unfiltered beams.'],
      ['Extended SSD, irregular fields and wedges. ', 'The Mayneord factor assumes that only the inverse square changes; scatter changes too. The inverse-square factor of a fixed-SSD calculation is taken at the fixed reference depth (the depth of maximum of a 10 × 10 cm field), but a large high-energy field peaks a few millimetres shallower, so away from the reference SSD its dose at maximum moves by a slightly different factor: against this program\'s own beam models the fixed-SSD hand calculation agrees to better than 0.001 % at the reference SSD, to 0.08 % within 10 cm of it and to 0.2 % at 20 to 30 cm from it (30 × 30 cm fields at 10 to 15 MV). Irregular fields assume the effective field fixes the scatter; a wedge factor depends on depth and field size in a real unit; both are approximations the independent check has to tolerate.'],
      ['Curved surfaces and obliquity. ', 'Hand calculations assume a flat water surface perpendicular to the beam. A tangential field or a sloping surface needs a correction (effective SSD, tissue deficit) or a planning system.']].map(p => h('li', null, h('b', { text: p[0] }), p[1]))), { span: 'all' }),
    BL.ui.callout('warn', h('p', { class: 'small', html: '<b>Limits of this page.</b> The data book is generated from the program\'s beam models (smooth analytic stand-ins or models matched to published data, depending on the beam); wedge and tray factors and the cobalt and kilovoltage data are stated teaching values. The formalism follows AAPM TG-71 as understood from its published summary; the full report was not read for this page. Always use your own centre\'s measured data. Not for clinical use.' }))]);
    X.draw();
  }

  // ======================================================================================================
  // the view
  // ======================================================================================================
  const BUILD = { databook: tabDatabook, calc: tabCalc, multi: tabMulti, electrons: tabElectrons, timers: tabTimers, practice: tabPractice, check: tabCheck, limits: tabLimits };
  // one line under the stage: where to start on each page
  const TRY = { databook: 'choose another table and see how its curves change with the field size.', calc: 'change the field size or the depth and watch the monitor units respond.', multi: 'change the separation and read how the entrance doses change.',
    electrons: 'make the cut-out smaller, then raise the SSD, and read which factor changes.', timers: 'add a year to the time since calibration and read the new treatment time.', practice: 'work the problem on paper first, then type your answer and press Check.',
    check: 'enter the monitor units of a plan, then change the depth by 1 cm and see the difference grow.', limits: 'read where the calculation stops being reliable before you use it for a check.' };
  // the page's own rules: a chart fills its pane, and the equation is set in the figures' face and wraps
  const CSS = ['.mu-chart{height:100%;box-sizing:border-box;padding:0 var(--sp-1)}', '#mu .wb-topics{margin-top:var(--sp-1)}', '#mu .wb-toolbar .wb-pane-switch{flex-wrap:nowrap;max-width:none}', '.mu-eq{font-family:var(--font-m);font-size:var(--t-s);background:var(--well);border-radius:var(--r-s);padding:var(--sp-2) var(--sp-3);overflow-wrap:anywhere}', '#mu td.mu-sym,#mu th.mu-sym{font-family:var(--font-m);white-space:nowrap}', '#mu .mu-ask{align-items:flex-end}',
    '#view[data-tier="compact"] #mu .wb-stage-body.has-panes{height:auto}#view[data-tier="compact"] #mu .wb-pane-box{overflow:visible}'].join('\n');
  // the set-up a page shows: the calculator keeps the one it was opened with while its technique is the same; two pages have none
  const CALC = ['sad', 'ssd', 'blocked', 'extended', 'wedge'];
  let PRESETS = null, WBN = null;
  function setupOf(t) {
    if (t === 'calc') { const p = PRESETS && PRESETS.current, c = CALC.indexOf(p) >= 0 ? p : S.calcOf; return CALC.indexOf(c) >= 0 && PRE[c].tech === S.tech ? c : S.tech === 'SSD' ? 'ssd' : 'sad'; }
    return { databook: 'databook', electrons: 'electrons', timers: 'cobalt', practice: 'practice', check: 'check' }[t] || null;
  }
  const routeOf = t => { const id = setupOf(t); return id ? 'mu-' + id : 'mu'; };
  // the switcher names the set-up the page now shows, and the address goes with it (no second entry in the history)
  function follow() {
    if (!PRESETS || !WBN) return; const id = setupOf(S.tab), wb = WBN; if (CALC.indexOf(id) >= 0 && S.calcOf !== id) { S.calcOf = id; save(); } if (PRESETS.current === id) return;
    PRESETS.current = id; if (wb.chips) wb.chips.setCurrent(id); BL.link(routeOf(S.tab));
    try { requestAnimationFrame(() => { const I = BL.ui.workbenchNow && BL.ui.workbenchNow(); if (I && I.wb === wb && I.snapNow) I.snapNow(); }); } catch (e) { /* Reset set-up then stays away */ }
  }
  function stop() { if (!X) return; for (const f of X.offs) if (f) f(); for (const c of X.charts) { try { c.destroy(); } catch (e) { /* gone already */ } } for (const s of X.stages) s.destroy(); X = null; }

  BL.views.mu = {
    enter(root, arg) {
      Object.assign(S, DEF, BL.store.get(SK, {}));
      S.prRes = S.prRes && typeof S.prRes === 'object' ? Object.assign({}, S.prRes) : {};      // a copy: the record is never written into DEF
      S.wedge = +S.wedge || 0; delete S.effGuess;                                // from an older visit: a wedge kept as text, an answer nobody gave
      BL.addStyle('mucalc', CSS);
      const known = arg && PRE[arg] ? String(arg) : null;
      PRESETS = { view: 'mu', current: known };
      const wb = WBN = BL.ui.workbench({ id: 'mu', section: 'mu', eyebrow: 'Beam lab', title: 'Monitor units', stage: 'screen', stageTitle: 'Data book', missions: true,
        purpose: 'The data book, the hand calculation written out factor by factor (AAPM TG-71 formalism), electrons, cobalt and kilovoltage timers, endless practice problems and an independent check of a plan.',
        presets: PRESETS,
        limits: 'The data book is generated from the program’s beam models (smooth analytic stand-ins, or models matched to published data for the named machines); wedge and tray factors and the cobalt and kilovoltage data are stated teaching values. Your own tables, when you load them, replace the model only for the factors they contain. Not for clinical use.',
        aboutMore: 'How the calculation is laid out, and what it leaves out', about: [h('p', { text: 'The formalism follows AAPM TG-71 as understood from its abstract and index; the full text was not read here, so the layout of each factor is this program’s own account of the standard formalism. The independent-check levels are typical: AAPM TG-114 is cited but was not read.' })] });
      // a set-up sets its page and its values when it is picked; going back to it leaves the trainee's values as they are
      // (the five photon set-ups share one set of values: going back to another one than the values belong to applies it again)
      const apply = a => { if (PRE[a]) { Object.assign(S, PRE[a]); if (CALC.indexOf(a) >= 0) S.calcOf = a; } };
      if (!wb.setup(known, apply) && known) { if (FRESH || (CALC.indexOf(known) >= 0 && S.calcOf !== known)) apply(known); else S.tab = PRE[known].tab; }
      FRESH = false;
      if (!BUILD[S.tab]) S.tab = 'databook';
      S.mine = false; if (!MINE.book) recallMine(); if (MINE.book && MINE.keep) S.mine = true;
      root.appendChild(wb.root);
      const body = wb.root.querySelector('.wb-body'), titleEl = wb.root.querySelector('.wb-toolbar-label'); body.id = 'mu-body';
      const tabs = wb.topics(BL.ui.tabs({ id: 'mu-tab', label: 'Monitor-unit pages', items: TABS, value: S.tab, panel: body, hash: v => (setupOf(v) ? 'mu-' + setupOf(v) : null), onChange: v => show(v) }));
      wb.notice(BL.ui.notice({ id: 'mu-machnote' }));

      // ---- the dock
      function railBeam() {
        const elec = S.tab === 'electrons' || (S.tab === 'databook' && S.book === 'elec'), key = elec ? 'eBeam' : 'beam', list = elec ? electronBeams() : photonBeams();
        if (!list.some(m => m.id === S[key])) S[key] = (list[0] || {}).id;
        const words = () => { const bm = BL.beams.get(S[key]), mc = bm && BL.machines && BL.machines.forBeam ? BL.machines.forBeam(bm.id) : null; return bm ? (mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) + ', ' : '') + 'SAD ' + (bm.sad || 100) + ' cm, ' + (bm.kind === 'photon' ? 'TPR20,10 ' + fmt.fix(bm.quality.tpr2010, 3) : 'R50 ' + fmt.fix(bm.quality.R50, 1) + ' cm') + '. ' + (bm.matched || '') : ''; };
        const info = h('p', { class: 'ui-hint', id: 'mu-beaminfo', text: words() });
        return BL.ui.group('Machine and beam', [BL.ui.select({ id: 'mu-mbeam', label: elec ? 'Electron beam' : 'Photon beam', items: machItems(list), value: S[key], onChange: v => { S[key] = v; save(); info.textContent = words(); X.draw(); } }), info], { id: 'mu-g-beam' });
      }
      function railMine() {
        const I = MINE.info, B = MINE.book, kids = [];
        kids.push(h('p', { class: 'ui-hint', text: 'Load your own depth data and Sc and Sp, and the calculator uses them instead of the model. Nothing leaves your browser.' }));
        kids.push(BL.ui.seg({ id: 'mu-myq', label: 'Depth table holds', items: [['PDD', 'PDD (%)'], ['TMR', 'TMR'], ['TPR', 'TPR']], value: MINE.quantity, onChange: v => { MINE.quantity = v; if (MINE.depthRows.length || MINE.factorRows.length) setMine(MINE.depthRows, MINE.factorRows, v); afterMine('mu-myq'); } }));
        const open = (roles, title, help, sample, take) => BL.importer.open({ accept: ['table'], title: title, help: help, columns: roles, sample: sample, onData: res => { take(res, res.keep); if (MINE.book) S.mine = true; rememberMine(); afterMine(); } });
        kids.push(h('div', { class: 'row' },
          BL.ui.button({ id: 'mu-loaddepth', label: 'Load my depth data', icon: 'table', size: 'small', onClick: () => open(DEPTH_ROLES, 'Your depth data', 'A table with the depth (cm), the side of the square field (cm) and the PDD (per cent), TMR or TPR, one row per measurement. A header row is read if there is one.', () => sampleMine(S.beam, MINE.quantity), ingestDepth) }),
          BL.ui.button({ id: 'mu-loadsc', label: 'Load my Sc and Sp', icon: 'table', size: 'small', onClick: () => open(FACTOR_ROLES, 'Your Sc and Sp', 'A table with the side of the square field (cm), Sc and Sp (either may be left out), all relative to 10 cm × 10 cm.', () => sampleFactors(S.beam), ingestFactors) })));
        if (I && !I.ok) kids.push(BL.ui.callout('bad', I.error, { id: 'mu-mineerr' }));
        if (B) {
          kids.push(h('p', { class: 'small', id: 'mu-minesum', text: [B.hasDepth ? 'Depth table: ' + B.DEP.length + ' depths by ' + B.FS.length + ' field sizes (' + B.quantity + ')' : null, B.hasSc ? 'Sc: ' + B.sc.length + ' fields' : null, B.hasSp ? 'Sp: ' + B.sp.length + ' fields' : null].filter(Boolean).join('; ') + '. Anything you did not load comes from the model.' }));
          if (I.warnings.length) kids.push(h('ul', { class: 'small', id: 'mu-minewarn' }, I.warnings.map(w => h('li', { text: w }))));
        }
        kids.push(BL.ui.toggle({ id: 'mu-mine', label: 'Use my data in the calculator', value: !!S.mine && !!B, onChange: v => { S.mine = !!v && !!MINE.book; if (v && !MINE.book) BL.toast('Load some data first.'); afterMine('mu-mine'); } }));
        kids.push(BL.ui.toggle({ id: 'mu-minekeep', label: 'Keep my data on this device', value: MINE.keep, check: true, hint: 'Off: forgotten when you reload or close the program.', onChange: v => { MINE.keep = v; if (v) rememberMine(); else if (BL.importer && BL.importer.forget) BL.importer.forget('mu-mine'); } }));
        kids.push(BL.ui.button({ id: 'mu-mineclear', label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { clearMine(); BL.toast('Your data was cleared.'); afterMine(); } }));
        if (BL.importer && BL.importer.privacyNote) kids.push(BL.importer.privacyNote());
        return BL.ui.group('My beam data', kids, { id: 'mu-g-mine', collapsible: true, open: !!(B || (I && !I.ok)) });
      }
      const afterMine = by => { X.rebuild(by); };
      // by: the id of the dock's control whose change builds the page again
      function show(t, by) {
        const moved = !X || X.tab !== t, had = document.activeElement && document.activeElement.id, first = !X;
        stop(); S.tab = t; save();
        wb.trace(null); wb.clearOwn(); wb.predictSlot(null); wb.words(null); wb.status(null); BL.clear(wb.rail); BL.clear(wb.panels);
        if (moved) wb.strip.clear();
        if (String(tabs.value) !== t) tabs.value = t;
        if (titleEl) titleEl.textContent = (TABS.find(x => x[0] === t) || TABS[0])[1];
        X = { wb: wb, tab: t, charts: [], stages: [], out: [], offs: [], lead: null, live: !moved, rebuild: by => show(S.tab, by), draw() { },
          // the panes, each with its short name on the switch
          panes(list) { const P = wb.panes(list), sw = BL.$('mu-pane-switch'); if (sw) list.forEach((p, i) => { const b = p.short && sw.querySelector('[data-v="' + i + '"]'); if (b) b.textContent = p.short; }); return P; },
          dock(groups) { const beam = t !== 'practice' && t !== 'timers', own = t === 'databook' || t === 'calc' || t === 'check'; for (const g of [beam ? railBeam() : null].concat(groups, [own ? railMine() : null])) if (g) wb.rail.appendChild(g); } };
        wb.hint('Try this: ' + TRY[t]);
        BUILD[t]();
        if (!first) follow();
        // the control that built its page again is gone before the kit hears of the change: the new one of that name says it
        if (by && !moved) { const e = BL.$(by); if (e && wb.rail.contains(e)) e.dispatchEvent(new CustomEvent('bl:control', { bubbles: true, detail: {} })); }
        // a control that builds its page again keeps the focus
        if (had && document.activeElement !== BL.$(had)) { const e = BL.$(had); if (e && wb.root.contains(e)) { try { e.focus({ preventScroll: true }); } catch (er) { /* the page is still usable */ } } }
      }
      show(S.tab);
      if (arg && !known) BL.unknownArg('mu', arg);
    },
    leave() { stop(); PRESETS = WBN = null; },
  };
  BL.addSection('beamlab', 'mu', 'Monitor units', 35, ['romp']);
  BL.addPresets('mu', [{ id: 'databook', title: 'The data book of a beam: depth dose, TMR, Sc, Sp', group: 'Tables', short: 'Data book' }, { id: 'sad', title: 'Isocentric calculation with TMR', group: 'Photons', short: 'Isocentric' }, { id: 'ssd', title: 'Fixed-SSD calculation with PDD', group: 'Photons', short: 'Fixed SSD' },
    { id: 'blocked', title: 'Blocked or MLC-shaped field: equivalent square', group: 'Photons', short: 'Shaped field' }, { id: 'extended', title: 'Extended SSD and the Mayneord factor', group: 'Photons', short: 'Extended SSD' }, { id: 'wedge', title: 'Wedged field with the wedge factor', group: 'Photons', short: 'Wedged field' },
    { id: 'electrons', title: 'Electron monitor units, cut-out factor, effective SSD', group: 'Electrons and timers', short: 'Electrons' }, { id: 'cobalt', title: 'Cobalt-60 decay and treatment time', group: 'Electrons and timers', short: 'Cobalt-60' }, { id: 'practice', title: 'Practice problems with worked solutions', group: 'Practise and check', short: 'Practice' }, { id: 'check', title: 'Independent check of a plan MU', group: 'Practise and check', short: 'Plan check' }]);
  // Starting a mission puts the page back to its own set-up: every saved setting returns to the page's default (the preset is applied when the
  // page is entered again), the practice tally and the problem number are kept (they are a record, not a setting), the run of correct practice
  // answers starts again, and the "keep my data" switch goes off only when nothing is kept for it (kept or loaded data is never discarded).
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'mu') return;
    FRESH = true;
    const old = BL.store.get(SK, {}) || {}, fresh = JSON.parse(JSON.stringify(DEF));
    if (old.prRes && typeof old.prRes === 'object') fresh.prRes = old.prRes;
    if (isFinite(+old.prSeed) && +old.prSeed > 0) fresh.prSeed = old.prShown ? newSeed() : +old.prSeed;      // a problem whose solution was shown does not come back as a new one
    if (+old.effSeed > 0) fresh.effSeed = +old.effSeed + (old.effSeen ? 1 : 0);                               // nor do readings whose fit was shown
    try { BL.store.set(SK, fresh); } catch (e) { /* storage may be unavailable */ }
    STREAK.n = 0; STREAK.lv = 9;
    // kept data is never discarded: the switch goes off only when the importer holds no rows for it (an empty record is dropped)
    if (!MINE.book && MINE.keep) { let r = null; try { r = BL.importer && BL.importer.recall ? BL.importer.recall('mu-mine') : null; } catch (e) { r = null; }
      if (!(r && ((r.depthRows || []).length || (r.factorRows || []).length))) { MINE.keep = false; if (r && BL.importer.forget) { try { BL.importer.forget('mu-mine'); } catch (e) { /* an empty record only */ } } } }
  });
  BL.addRefs({ tg71: { kind: 'report', cite: 'Gibbons J P et al. (2014). Monitor unit calculations for external photon and electron beams: report of the AAPM Therapy Physics Committee Task Group No. 71. Medical Physics 41, 031501.' } });
  if (!BL.REFS.tg114) BL.addRefs({ tg114: { kind: 'report', cite: 'Stern R L et al. (2011). Verification of monitor unit calculations for non-IMRT clinical radiotherapy: report of AAPM Task Group 114. Medical Physics 38, 504-530.' } });

  BL.mucalc = { missions: MISSIONS, streak: STREAK, buildUserBook: buildUserBook, setMine: setMine, clearMine: clearMine, mine: MINE, sampleMine: sampleMine, sampleFactors: sampleFactors, machItems: machItems, eqSquare: eqSquare, eqAP: eqAP, mayneord: mayneord, muSAD: muSAD, muSSD: muSSD, muPhoton: muPhoton, sideView: sideView, multi: multi, pair: pair, box: box, electrons: electrons, fitEffSSD: fitEffSSD, effSSDExercise: effSSDExercise,
    cobalt: cobalt, kv: kv, decay: decay, checkPlan: checkPlan, judge: judge, problem: problem, recompute: recompute, accept: accept, book: book, consistency: consistency, CATS: CATS, WEDGES: WEDGES, TRAYS: TRAYS, state: S, rng: rng };
})();
