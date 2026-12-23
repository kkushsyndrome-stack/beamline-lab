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
    const ssdTech = o.tech === 'SSD', sad = m.sad, cal = m.cal, dref = cal.depth, d = o.d, D = o.D === undefined ? 100 : o.D;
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
      const w = wedgeFactor(o.wedge || 0), tf = trayFactor(o.tray || 'none');
      const oarV = (o.x || o.y) ? L.oar(o.x || 0, d, cx, dist) * L.oar(o.y || 0, d, cy, dist) : 1;
      const isf = Math.pow(sad / dist, 2);
      let main, dmain, nameMain;
      if (o.norm === 'TPR') {
        const tprRef10 = L.tpr(dref, 10), D010 = D0p / tprRef10;                // 1/TPR(dref,10) = TMR(10, 10x10)
        const sp10 = spV * tprRef10 / L.tpr(dref, rd);
        const tp = L.tpr(d, rd);
        F[0] = { sym: 'D′0(10)', name: 'Dose per MU at the isocentre, 10 cm deep, 10 × 10 cm', val: D010, how: 'D′0 at the depth of maximum (' + f4(D0p) + ' cGy/MU) divided by TPR(' + dref + ', 10)' };
        F.push({ sym: 'Sc', name: 'Collimator scatter', val: ScV, how: 'collimator setting ' + f1(c) + ' cm square' });
        F.push({ sym: 'Sp,10', name: 'Phantom scatter at 10 cm', val: sp10, how: 'field at depth ' + f1(rd) + ' cm; Sp(' + f1(rd) + ') = ' + f4(spV) + ' brought to 10 cm depth by TPR(' + dref + ', ' + f1(rd) + ') ratio' });
        main = tp; nameMain = { sym: 'TPR', name: 'Tissue-phantom ratio (10 cm normalisation)', how: 'depth ' + f1(hasLung ? d : d) + ' cm, field at depth ' + f1(rd) + ' cm' };
        F.push({ sym: nameMain.sym, name: nameMain.name, val: main, how: nameMain.how });
        rate = D010 * ScV * sp10 * tp;
      } else {
        const tm = L.tmr(d, rd);
        F[0] = { sym: 'D′0', name: 'Dose per MU at the isocentre at the depth of maximum', val: D0p, how: 'D0 = ' + f4(D0) + ' cGy/MU at SSD ' + cal.ssd + ' cm, ' + cal.depth + ' cm deep, moved to ' + sad + ' cm by inverse square: ((' + cal.ssd + ' + ' + cal.depth + ') / ' + sad + ')²' };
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
      const spV = L.sp(rd0), w = wedgeFactor(o.wedge || 0), tf = trayFactor(o.tray || 'none');
      const oarV = (o.x || o.y) ? L.oar(o.x || 0, d, cx, dist) * L.oar(o.y || 0, d, cy, dist) : 1;
      const sSurf = feIso * ssd / sad;                         // field at the surface (the PDD is tabulated for this)
      const sam = ssd === m.ssd0 || o.exact;
      const pd = o.exact ? L.pdd(d, sSurf, ssd) : L.pdd(d, sSurf);
      const isf = Math.pow((cal.ssd + dref) / (ssd + dref), 2);
      F[0] = { sym: 'D0', name: 'Dose per MU at the calibration point', val: D0, how: '1 cGy/MU at SSD ' + cal.ssd + ' cm, depth ' + cal.depth + ' cm, ' + cal.fs + ' × ' + cal.fs + ' cm' };
      F.push({ sym: 'Sc', name: 'Collimator scatter', val: ScV, how: 'collimator setting ' + f1(c) + ' cm square (' + f1(sSurf) + ' cm at the surface, projected to ' + sad + ' cm)' });
      F.push({ sym: 'Sp', name: 'Phantom scatter', val: spV, how: 'field at the normalisation depth d0 = ' + f1(dref) + ' cm, ' + f1(rD0) + ' cm' + (o.fe > 0 ? ' (shaped field, equivalent square)' : '') + ', read in the table as ' + f1(rd0) + ' cm (the table is indexed by the field at ' + sad + ' cm with the surface at SSD ' + m.ssd0 + ' cm); not the field at the depth of the point, because the PDD already carries the change of scatter with depth' });
      F.push({ sym: 'PDD', name: 'Percentage depth dose / 100', val: pd / 100, how: 'depth ' + f1(d) + ' cm, field at the surface ' + f1(sSurf) + ' cm, ' + (sam ? 'SSD ' + ssd + ' cm' : 'tabulated at SSD ' + m.ssd0 + ' cm') });
      rate = D0 * ScV * spV * (pd / 100);
      if (!sam) { const mf = mayneord(m.ssd0, ssd, d, dref); F.push({ sym: 'F', name: 'Mayneord factor', val: mf, how: '((' + m.ssd0 + ' + ' + f1(d) + ') / (' + ssd + ' + ' + f1(d) + '))² × ((' + ssd + ' + ' + dref + ') / (' + m.ssd0 + ' + ' + dref + '))²' }); rate *= mf; }
      F.push({ sym: 'ISF', name: 'Inverse-square factor', val: isf, how: '((' + cal.ssd + ' + ' + dref + ') / (' + ssd + ' + ' + dref + '))²' });
      F.push({ sym: 'WF', name: 'Wedge factor', val: w, how: o.wedge ? o.wedge + ' degree wedge (teaching value)' : 'no wedge' });
      F.push({ sym: 'TF', name: 'Tray factor', val: tf, how: TRAY_NAMES[o.tray || 'none'] });
      F.push({ sym: 'OAR', name: 'Off-axis ratio', val: oarV, how: (o.x || o.y) ? 'x = ' + f1(o.x || 0) + ' cm, y = ' + f1(o.y || 0) + ' cm at depth ' + f1(d) + ' cm' : 'on the axis' });
      rate *= isf * w * tf * oarV;
      if (hasLung) { const cf = L.tmr(drad, rd) / L.tmr(d, rd); F.push({ sym: 'CF', name: 'Heterogeneity correction', val: cf, how: 'ratio of TMR at the radiological depth ' + f1(drad) + ' cm to the geometric depth ' + f1(d) + ' cm' }); rate *= cf; }
    }
    const r = { mu: D / rate, rate: rate, D: D, factors: F, geom: g, warn: L.warn, model: m, tech: o.tech, norm: o.norm || 'TMR', ssdTech: ssdTech, mineInfo: L.mineInfo || null };
    const open = !o.wedge && !o.tray && !hasLung && !(o.fe > 0);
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
  /* o: { model, cone (cm), cx, cy (cut-out, cm; default the cone), ssd, ssdEff (virtual source distance, default the calibration SSD),
          D (cGy), d (depth, cm) or level (% of the maximum, prescription line) } */
  function electrons(o) {
    const m = mdl(o.model); if (!m || m.kind !== 'electron') return null;
    const cal = m.cal, dm = cal.depth, cone = o.cone || 10, cx = o.cx || cone, cy = o.cy || cx;
    const cut = Math.min(eq(cx, cy), cone), ssd = o.ssd || cal.ssd, vs = o.ssdEff || cal.ssd, gap = ssd - cal.ssd;
    const ofCone = m.scp(cone), ofCut = m.scp(cut), cof = ofCut / ofCone;
    const pddAt = d => m.pdd(d, cut, cal.ssd);
    let d = o.d, level = o.level;
    if (level !== undefined && level !== null && !(o.d > 0)) {                  // depth of the prescription line on the fall-off
      let lo = dm, hi = m.quality.Rp * 1.5; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (pddAt(mid) > level) lo = mid; else hi = mid; }
      d = (lo + hi) / 2;
    }
    const pd = pddAt(d), agf = Math.pow((vs + dm) / (vs + gap + dm), 2), D = o.D === undefined ? 100 : o.D;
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
      const bb = b === a ? b + 3 : b, e = eq(a, bb);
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
        const Pm = Math.round(rnd(4 * (6 + 8 * r()) * (1.05 + 0.3 * r()), 0)), A = Math.round(Pm * (6 + 8 * r()) / 4);
        o.fe = eqAP(A, Pm); o.d = step(r, 5, 14, 1);
        txt = 'A ' + M.name + ' beam, isocentric. The collimator is ' + o.fx + ' × ' + o.fy + ' cm at the isocentre; blocks leave an open area of ' + A + ' cm² with a perimeter of ' + Pm + ' cm. The point is on the axis at ' + o.d + ' cm depth; dose ' + o.D + ' cGy. Use the collimator setting for Sc and the equivalent square of the shaped field for Sp and the TMR. ';
        pre.push('Equivalent square of the shaped field = 4A / P = ' + 4 * A + ' / ' + Pm + ' = ' + f4(o.fe) + ' cm; collimator equivalent square = ' + f4(eq(o.fx, o.fy)) + ' cm.');
      }
      const res = muPhoton(o);
      P.lookups = lookupLines(trace);
      return finish(asMU(res, null, pre.concat(o.norm === 'TPR' ? ['Use the TPR form (normalised at 10 cm).'] : [])), txt + 'Calculate the monitor units.', 'MU', 0.01);
    }
    if (cat === 'ssd' || cat === 'extended') {
      const o = { model: M, tech: 'SSD', norm: 'TMR', trace: trace };
      o.fx = pick(r, [6, 8, 10, 12, 15, 20]); o.fy = level === 1 ? o.fx : pick(r, [6, 8, 10, 12, 15, 20]); o.d = step(r, 3, 12, 1); o.D = pick(r, doses);
      o.ssd = cat === 'extended' ? pick(r, [110, 115, 120, 125, 130]) : M.ssd0;
      if (level >= 3 && cat === 'ssd') o.tray = 'block';
      const txt = 'A ' + M.name + ' beam is set up at a fixed SSD of ' + o.ssd + ' cm. The field at the surface is ' + o.fx + ' × ' + o.fy + ' cm' + (o.tray ? ', with a block tray (tray factor ' + TRAYS.block + ')' : '') + '. The dose of ' + o.D + ' cGy is prescribed on the axis at ' + o.d + ' cm depth. ' + (cat === 'extended' ? 'The depth-dose data are tabulated at SSD ' + M.ssd0 + ' cm: use the Mayneord factor. ' : '');
      const res = muPhoton(o); P.lookups = lookupLines(trace);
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
      const res = electrons(o);
      const txt = 'A ' + em.name + ' beam with a ' + cone + ' × ' + cone + ' cm cone and a ' + cx + ' × ' + cy + ' cm cut-out, SSD ' + o.ssd + ' cm' + (cat === 'electronext' ? ' (nominal ' + em.cal.ssd + ' cm; the virtual source is taken at ' + em.cal.ssd + ' cm from the nominal surface)' : '') + '. ' + (useLevel ? D + ' cGy is prescribed to the ' + lv + '% depth-dose line (the depth is found on the fall-off of the depth-dose curve, ' + f1(res.depth) + ' cm). ' : D + ' cGy is prescribed at ' + o.d + ' cm depth on the axis. ') + 'Calculate the monitor units. Cone output factor, cut-out factor and depth dose come from the data book.';
      const fac = res.factors, prod = fac.reduce((p, f) => p * f.val, 1);
      P.lookups = ['Cone output factor and PDD from the electron tables of the data book for ' + em.name + '.'];
      return finish({ answer: res.mu, factors: fac, num: D, model: em.name, steps: [(useLevel ? 'Depth of the ' + lv + '% line: ' + f4(res.depth) + ' cm; ' : '') + 'cut-out equivalent square (4A/P) = ' + f4(res.cut) + ' cm.', 'MU = D / (' + fac.map(f => f.sym).join(' × ') + '); the product of the factors = ' + f4(prod) + '.', 'MU = ' + f1(D) + ' / ' + f4(prod) + ' = ' + f1(res.mu) + '.'] }, txt, 'MU', 0.01);
    }
    if (cat === 'effssd') {
      const v = rnd(78 + 20 * r(), 1), g = pick(r, [10, 15, 20]), M0 = 100, M1 = rnd(100 * Math.pow(v / (v + g), 2), 2);
      const ans = g / (Math.sqrt(M0 / M1) - 1);
      return finish({ answer: ans, factors: [{ sym: 'x', name: '', val: Math.sqrt(M0 / M1) - 1 }], num: g, model: '', steps: ['Readings follow the inverse square law from the virtual source: M0 / M(g) = ((SSDeff + g) / SSDeff)².', 'sqrt(M0 / M) = sqrt(' + M0 + ' / ' + M1 + ') = ' + f4(Math.sqrt(M0 / M1)) + ', so g / SSDeff = ' + f4(Math.sqrt(M0 / M1) - 1) + '.', 'SSDeff = ' + g + ' / ' + f4(Math.sqrt(M0 / M1) - 1) + ' = ' + f1(ans) + ' cm.'] },
        'An electron beam gives a relative reading of ' + M0 + ' at the nominal SSD and ' + M1 + ' with the cone raised by ' + g + ' cm (same depth, same cut-out). What is the effective SSD (virtual source distance from the nominal surface)?', 'cm', 0.01 * ans);
    }
    if (cat === 'cobalt') {
      const m = BL.beams.get('co60'), rate0 = step(r, 130, 210, 5), months = pick(r, [6, 12, 18, 24, 30, 36, 48, 60]), fx = pick(r, [8, 10, 12, 15]), fy = pick(r, [8, 10, 12, 15]), d = step(r, 3, 10, 1), D = pick(r, [200, 250, 300]), e = pick(r, [0.01, 0.02, 0.03]);
      const trace3 = [], o = { rate0: rate0, years: months / 12, D: D, d: d, fx: fx, fy: fy, ssd: m.ssd0, timerErr: e };
      const res = cobalt(o); muPhoton({ model: m, tech: 'SSD', d: d, fx: fx, fy: fy, ssd: m.ssd0, D: D, trace: trace3 }); P.lookups = lookupLines(trace3);
      const fac = res.factors, prod = fac.reduce((p, f) => p * f.val, 1);
      return finish({ answer: res.time, factors: fac, num: D, minus: e, model: m.name, steps: ['Decay to today: ' + f1(rate0) + ' × 2^(−' + months + ' / 12 / ' + HALF_LIFE_CO + ') = ' + f4(res.rateToday) + ' cGy/min.', 'Time = D / (' + fac.map(f => f.sym).join(' × ') + ') = ' + f1(D) + ' / ' + f4(prod) + ' = ' + f4(res.calcTime) + ' min.', 'Subtract the timer error ' + e + ' min: set time = ' + f4(res.time) + ' min.'] },
        'A cobalt-60 unit read ' + rate0 + ' cGy/min at its reference point (SSD ' + m.ssd0 + ' cm, depth of maximum, 10 × 10 cm) ' + months + ' months ago (half-life ' + HALF_LIFE_CO + ' years). Today ' + D + ' cGy is prescribed at ' + d + ' cm depth, SSD ' + m.ssd0 + ' cm, field ' + fx + ' × ' + fy + ' cm. The shutter timer error is ' + e + ' min: the exposure lasts that much longer than the time set. What time is set on the timer?', 'min', 0.01);
    }
    if (cat === 'kv') {
      const out = step(r, 80, 400, 10), ssdc = pick(r, [30, 40, 50]), ssd = ssdc + pick(r, [0, 5, 10]), af = pick(r, [0.95, 1, 1.03, 1.06]), D = pick(r, [300, 400, 500]), pd = pick(r, [100, 90, 85]), e = pick(r, [0.5, 1, 2]) / 60;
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
      else out.push(t.name + '(depth ' + f1(t.args.d) + ' cm, field ' + f1(t.args.s) + ' cm): rows ' + c.rows.join(' and ') + ' cm, columns ' + c.cols.join(' and ') + ' cm; table values ' + c.v.map(rw => rw.join(', ')).join(' / ') + ' gives ' + (t.name === 'PDD' ? f1(t.value) : f4(t.value)));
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
    eBeam: 'e9', cone: 10, cutx: 6, cuty: 8, eSsd: 100, eVs: 100, eD: 200, eMode: 'depth', eDepth: 2.5, eLevel: 90, effSeed: 1, effGuess: 90,
    coRate: 160, coMonths: 24, coFx: 10, coFy: 10, coD: 250, coDepth: 5, coErr: 0.02, kvOut: 200, kvCal: 30, kvSsd: 30, kvAf: 1, kvD: 400, kvPdd: 100, kvErr: 1,
    prCat: 'sad', prLevel: 1, prSeed: 1, prAns: '', prShown: false, prRes: {},
    ckTech: 'SAD', ckMu: 200, ckE: false };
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
      learn: 'Electrons seem to come from a virtual source well in front of the real one, because they scatter in the head. The inverse-square law must use that effective SSD, not the nominal distance.',
      stars: ['Within 3 per cent', 'Within 1.5 per cent', 'Within 0.5 per cent'] },
  ];
  W3.missions(MISSIONS);
  function effMission(v, fitted) {
    if (!isFinite(v) || !(fitted > 0)) return;
    const e = Math.abs(v - fitted) / fitted * 100;
    if (e <= 3) W3.done('mu-effssd', { stars: e <= 0.5 ? 3 : e <= 1.5 ? 2 : 1, value: e, unit: '% from the fit', note: 'Your answer ' + f1(v) + ' cm; the fit gives ' + f1(fitted) + ' cm' });
    else W3.progress('mu-effssd', 0.5, 'More than 3 per cent from the fit: look at the slope again');
  }
  const PRE = { databook: { tab: 'databook' }, sad: { tab: 'calc', tech: 'SAD', norm: 'TMR', wedge: 0, fe: 0, ssd: 100, fx: 10, fy: 15, d: 10 }, ssd: { tab: 'calc', tech: 'SSD', fx: 10, fy: 10, d: 8, ssd: 100, wedge: 0, fe: 0 },
    blocked: { tab: 'calc', tech: 'SAD', fx: 18, fy: 18, fe: 11.2, d: 8 }, extended: { tab: 'calc', tech: 'SSD', fx: 12, fy: 12, d: 8, ssd: 120, wedge: 0, fe: 0 },
    wedge: { tab: 'calc', tech: 'SAD', fx: 10, fy: 12, d: 7, wedge: 45, fe: 0, tray: 'none' }, electrons: { tab: 'electrons' }, cobalt: { tab: 'timers' }, practice: { tab: 'practice' }, check: { tab: 'check' } };
  let charts = [], loaded = false, RB = null, STG = null, REFRESH = null;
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
  function recallMine() { const r = BL.importer && BL.importer.recall ? BL.importer.recall('mu-mine') : null; if (r && (r.depthRows || r.factorRows)) { MINE.keep = true; setMine(r.depthRows.map(x => x.map(v => (v === null ? NaN : v))), (r.factorRows || []).map(x => x.map(v => (v === null ? NaN : v))), r.quantity, 'kept data'); } }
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
  const save = () => { BL.store.set(SK, Object.assign({}, S, { prRes: S.prRes, mine: false })); if (REFRESH) REFRESH(); };
  const dropCharts = () => { for (const c of charts) { try { c.destroy(); } catch (e) { /* none */ } } charts = []; };
  const photonBeams = () => BL.beams.list().filter(m => m.kind === 'photon');
  const electronBeams = () => BL.beams.list().filter(m => m.kind === 'electron');
  function field(ctl, id, label, key, unit, o) {
    o = o || {};
    return BL.ui.number({ id: 'mu-' + id, label: label, unit: unit || '', value: S[key], min: o.min, step: o.step || 1, onChange: v => { S[key] = v; save(); if (o.after) o.after(); ctl.upd(); } });
  }
  function select(ctl, id, label, key, opts, o) {
    if (key === 'beam' || key === 'eBeam') return null;              // the beam is chosen in the rail (grouped by machine)
    return BL.ui.select({ id: 'mu-' + id, label: label, items: opts, value: S[key], onChange: v => { S[key] = v; save(); if (o && o.after) o.after(); ctl.upd(); } });
  }
  function segF(ctl, id, label, key, pairs, o) {
    return BL.ui.seg({ id: 'mu-' + id, label: label, items: pairs, value: String(S[key]), onChange: v => { S[key] = (typeof S[key] === 'number') ? +v : (v === 'true' ? true : v === 'false' ? false : v); save(); if (o && o.rebuild) ctl.rebuild(); else ctl.upd(); } });
  }
  const tbl = (head, rows, cls) => h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' + (cls ? ' ' + cls : '') }, h('thead', null, h('tr', null, head.map(t => h('th', { class: 'n', text: t })))), h('tbody', null, rows.map(r => h('tr', null, r.map((c, i) => h('td', { class: i ? 'n' : null, text: c })))))));
  const note = text => h('p', { class: 'small dim', text: text });
  function factorTable(F, res) {
    const rows = F.filter(f => f.val !== null).map(f => [f.sym, f.name, f4(f.val), f.how]);
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl mu-fac' }, h('thead', null, h('tr', null, ['Symbol', 'Factor', 'Value', 'Where it comes from'].map(t => h('th', { text: t })))),
      h('tbody', null, rows.map(r => h('tr', null, [h('td', { class: 'mu-sym', text: r[0] }), h('td', { text: r[1] }), h('td', { class: 'n', text: r[2] }), h('td', { class: 'small dim', text: r[3] })])))));
  }
  function equationText(F, quant, tail) { return quant + ' = D / (' + F.filter(f => f.val !== null).map(f => f.sym).join(' × ') + ')' + (tail || ''); }

  // ----- data book -----
  const BOOKS = [['pdd', 'Percentage depth dose'], ['tmr', 'TMR'], ['tpr', 'TPR (10 cm)'], ['sc', 'Sc, Sp and Sc,p'], ['oar', 'Off-axis ratios'], ['acc', 'Wedge and tray factors'], ['elec', 'Electron cone and cut-out'], ['mine', 'Your loaded tables']];
  function tabDatabook(box) {
    const ctl = { upd: draw, rebuild: () => { BL.clear(box); tabDatabook(box); } }, out = h('div', { class: 'stack' });
    const photons = photonBeams(), elec = electronBeams();
    if (S.book === 'elec' && !electronBeams().some(m => m.id === S.eBeam)) S.eBeam = (electronBeams()[0] || {}).id;
    const isE = S.book === 'elec';
    box.appendChild(h('div', { class: 'row' }, isE ? select(ctl, 'ebeam', 'Electron beam', 'eBeam', elec.map(m => [m.id, m.name]), { after: () => { } }) : select(ctl, 'beam', 'Beam', 'beam', photons.map(m => [m.id, m.name])),
      BL.ui.select({ id: 'mu-book', label: 'Table', items: BOOKS, value: S.book, onChange: v => { S.book = v; save(); if (RB) RB.rail(); ctl.rebuild(); } }),
      BL.ui.button({ id: 'mu-copy', label: 'Copy table', icon: 'copy', size: 'small', onClick: copy })));
    box.appendChild(out);
    let tsv = '';
    function copy() { BL.copy(tsv, 'Table copied'); }
    function draw() {
      BL.clear(out);
      const m = BL.beams.get(isE ? S.eBeam : S.beam); if (!m) { out.appendChild(note('No beam model is loaded.')); return; }
      if (S.book === 'mine') { mineBook(out, m); return; }
      const b = book(m), rows = [], head = [], T = [];
      const grid = (title, rowsLab, colLab, rowVals, colVals, tab, digits, sub) => {
        head.push(sub + ' \\ ' + colLab); colVals.forEach(c => head.push(String(c)));
        rowVals.forEach((rv, i) => rows.push([String(rv)].concat(tab[i].map(v => v.toFixed(digits)))));
        tsv = [head.join('\t')].concat(rows.map(r => r.join('\t'))).join('\n');
        out.appendChild(h('p', { class: 'small', text: title }));
      };
      if (S.book === 'pdd') grid(m.name + ': percentage depth dose, SSD ' + m.ssd0 + ' cm, normalised to 100 at the depth of maximum. Rows: depth (cm). Columns: field size at the surface (cm, square).', '', '', b.DEP, FS, b.pdd, 1, 'depth');
      else if (S.book === 'tmr') grid(m.name + ': tissue-maximum ratio, normalised at ' + b.dref + ' cm (the reference depth of maximum). Columns: field size at the depth of the point (cm, square).', '', '', b.DEP, FS, b.tmr, 3, 'depth');
      else if (S.book === 'tpr') grid(m.name + ': tissue-phantom ratio, normalised at 10 cm. Columns: field size at the depth of the point (cm, square).', '', '', b.DEP, FS, b.tpr, 3, 'depth');
      else if (S.book === 'sc') {
        head.push('field, cm', 'Sc', 'Sp', 'Sc,p', 'dmax, cm'); FS.forEach((s, i) => rows.push([String(s), b.sc[i].toFixed(3), b.sp[i].toFixed(3), b.scp[i].toFixed(3), b.dmax[i].toFixed(2)]));
        tsv = [head.join('\t')].concat(rows.map(r => r.join('\t'))).join('\n');
        out.appendChild(h('p', { class: 'small', text: m.name + ': collimator scatter Sc (collimator setting at the isocentre), phantom scatter Sp (indexed by the field at the isocentre distance; use the field at the depth of the point for an isocentric set-up and the field at the normalisation depth for a fixed-SSD set-up) and total output Sc,p, all relative to 10 × 10 cm.' }));
      } else if (S.book === 'oar') {
        const di = OD.indexOf(10) >= 0 ? OD.indexOf(10) : 0;
        head.push('x, cm'); OF.forEach(f => head.push('field ' + f + ' cm, depth 10 cm')); OX.forEach((x, k) => rows.push([String(x)].concat(OF.map((f, j) => b.oar[di][j][k].toFixed(3)))));
        head.push('(depth 2 cm, field 20)', '(depth 20 cm, field 20)'); rows.forEach((r, k) => { r.push(b.oar[0][2][k].toFixed(3), b.oar[3][2][k].toFixed(3)); });
        tsv = [head.join('\t')].concat(rows.map(r => r.join('\t'))).join('\n');
        out.appendChild(h('p', { class: 'small', text: m.name + ': dose off the axis relative to the axis at the same depth, in the plane through the isocentre (SAD set-up). x is the distance from the axis along the field width, cm; columns are field widths at the isocentre.' }));
      } else if (S.book === 'acc') {
        head.push('Accessory', 'Factor', 'Status'); Object.keys(WEDGES).filter(a => +a).forEach(a => rows.push([a + ' degree wedge', WEDGES[a].toFixed(3), 'teaching value']));
        Object.keys(TRAYS).filter(k => k !== 'none').forEach(k => rows.push([TRAY_NAMES[k], TRAYS[k].toFixed(3), 'typical']));
        tsv = [head.join('\t')].concat(rows.map(r => r.join('\t'))).join('\n');
        out.appendChild(h('p', { class: 'small', text: 'The beam models have no wedge or tray data, so these are stated teaching values of the right order of magnitude. A real wedge factor is measured for each wedge, energy, field size and depth; a tray factor for each tray. They never replace measurement.' }));
      } else {
        if (m.kind !== 'electron') { out.appendChild(note('Choose an electron beam.')); return; }
        head.push('Cone, cm', 'Output factor'); b.cones.forEach((c, i) => rows.push([c + ' × ' + c, b.of[i].toFixed(3)]));
        rows.push(['—', '—']);
        const cuts = [[4, 4], [6, 6], [6, 8], [8, 8], [10, 10]];
        cuts.forEach(c => { const e = Math.min(eq(c[0], c[1]), 10); rows.push(['Cut-out ' + c[0] + ' × ' + c[1] + ' in the 10 cm cone (equiv. ' + f1(eq(c[0], c[1])) + ' cm)', (m.scp(e) / m.scp(10)).toFixed(3)]); });
        tsv = [head.join('\t')].concat(rows.map(r => r.join('\t'))).join('\n');
        out.appendChild(h('p', { class: 'small', text: m.name + ': cone output factors (relative to the 10 × 10 cm cone) and cut-out factors (output of the cut-out relative to its open cone). R50 = ' + f1(m.quality.R50) + ' cm, Rp = ' + f1(m.quality.Rp) + ' cm. Depth dose at 10 × 10 cm is in the next table.' }));
        out.appendChild(h('div', { class: 'scroll-x mu-box' }, tbl(head, rows)));
        const hh = ['depth, cm', 'PDD, %'], rr = b.DEP.concat([4, 5, 6, 7, 8, 10]).filter((x, i, a) => a.indexOf(x) === i).sort((p, q) => p - q).filter(d => d <= m.quality.Rp + 1).map(d => [String(d), m.pdd(d, 10, m.ssd0).toFixed(1)]);
        out.appendChild(h('div', { class: 'scroll-x mu-box' }, tbl(hh, rr))); tsv += '\n\n' + hh.join('\t') + '\n' + rr.map(r => r.join('\t')).join('\n');
        return;
      }
      out.appendChild(h('div', { class: 'mu-box scroll-x', id: 'mu-booktable' }, tbl(head, rows)));
      out.appendChild(note('Values are generated from the beam model and rounded as a printed book would be. Between entries a physicist interpolates linearly; the calculator does the same and shows each look-up.'));
    }
    draw();
  }

  function mineBook(out, m) {
    const B = MINE.book;
    if (!B) { out.appendChild(note('No data loaded. Use "Load my depth data" and "Load my Sc and Sp" in the panel on the left, which also offers a sample.')); return; }
    const dref = m.cal.depth, model = (d, s) => (B.quantity === 'PDD' ? m.pdd(d, s, m.ssd0) : B.quantity === 'TMR' ? m.tpr(d, s) / m.tpr(dref, s) : m.tpr(d, s));
    const sg = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1);
    if (B.hasDepth) {
      const dig = B.quantity === 'PDD' ? 1 : 3, head = ['depth, cm \\ field, cm'].concat(B.FS.map(String));
      out.appendChild(BL.card('Your ' + B.quantity + ' table', [h('div', { class: 'mu-box scroll-x', id: 'mu-minetable' }, tbl(head, B.DEP.map((d, i) => [String(d)].concat(B.tab[i].map(v => v.toFixed(dig))))))]));
      out.appendChild(BL.card('Your ' + B.quantity + ' against ' + m.name + ', per cent', [h('div', { class: 'mu-box scroll-x', id: 'mu-minediff' }, tbl(head, B.DEP.map((d, i) => [String(d)].concat(B.tab[i].map((v, j) => sg((v / model(d, B.FS[j]) - 1) * 100)))))),
        note('Positive: your value is above the model. The model is a smooth teaching model (or matched to published data for a named machine), not a measurement of your machine: differences of a per cent or so are normal.')]));
      let jc = 0; B.FS.forEach((s2, j) => { if (Math.abs(s2 - 10) < Math.abs(B.FS[jc] - 10)) jc = j; });
      const fs = B.FS[jc], pu = B.DEP.map((d, i) => [d, B.tab[i][jc]]), pm = []; for (let d = B.DEP[0]; d <= B.DEP[B.DEP.length - 1] + 1e-9; d += (B.DEP[B.DEP.length - 1] - B.DEP[0]) / 60) pm.push([d, model(d, fs)]);
      const cbox = h('div'); out.appendChild(BL.card('Depth curve for the ' + fs + ' cm field', [cbox]));
      const ch = new BL.Chart(cbox, { aspect: 0.45, maxH: 300, minH: 190 }); charts.push(ch);
      ch.set({ x: { label: 'Depth (cm)', unit: 'cm', min: 0 }, y: { label: B.quantity === 'PDD' ? 'PDD (%)' : B.quantity }, series: [{ name: m.name + ' (model)', color: '--s1', pts: pm }, { name: 'Your data', color: '--s1', dash: [5, 4], markers: 'circle', pts: pu }], legendAlways: true, label: 'Your depth data against the beam model' });
    }
    if (B.hasSc || B.hasSp) {
      const fsU = Array.from(new Set(B.scFS.concat(B.spFS))).sort((a, b) => a - b), f3 = x => (isFinite(x) ? x.toFixed(3) : '–'), at = (xs, ys, x) => { const i = xs.indexOf(x); return i >= 0 ? ys[i] : NaN; };
      out.appendChild(BL.card('Your Sc and Sp against ' + m.name, [h('div', { class: 'mu-box scroll-x', id: 'mu-minefactors' }, tbl(['field, cm', 'Sc, yours', 'Sc, model', 'Sp, yours', 'Sp, model'], fsU.map(x => [String(x), f3(at(B.scFS, B.sc, x)), f3(m.sc(x)), f3(at(B.spFS, B.sp, x)), f3(m.sp(x))])))]));
    }
    out.appendChild(note('The calculator uses these tables only when "Use my data in the calculator" is on. Between your entries it interpolates in a straight line and holds the value at the edge outside them; it says so when that happens.'));
  }

  // ----- calculator -----
  function calcOpts() {
    const o = { model: S.beam, tech: S.tech, norm: S.norm, D: S.D, d: S.d, fx: S.fx, fy: S.fy, fe: S.fe > 0 ? S.fe : 0, wedge: S.wedge, tray: S.tray, x: S.x, y: S.y, exact: S.exact, mine: S.mine && MINE.book ? MINE.book : null };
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
    return p && p.el ? h('div', { class: 'stack', id: 'mu-predict' }, p.el) : null;
  }
  function tabCalc(box) {
    { const pb = wedgePredict(); if (pb) box.appendChild(pb); }
    const ctl = { upd: draw, rebuild: () => { BL.clear(box); tabCalc(box); } }, out = h('div', { class: 'stack' }), photons = photonBeams();
    if (!photons.some(m => m.id === S.beam)) S.beam = (photons[0] || {}).id;
    const left = h('div', { class: 'stack' });
    left.appendChild(h('div', { class: 'grid tight' },
      select(ctl, 'beam', 'Beam', 'beam', photons.map(m => [m.id, m.name])),
      segF(ctl, 'tech', 'Set-up', 'tech', [['SAD', 'Isocentric (TMR / TPR)'], ['SSD', 'Fixed SSD (PDD)']], { rebuild: true }),
      S.tech === 'SAD' ? segF(ctl, 'norm', 'Normalisation', 'norm', [['TMR', 'TMR (dmax)'], ['TPR', 'TPR (10 cm)']]) : null,
      field(ctl, 'D', 'Dose to deliver', 'D', 'cGy'),
      field(ctl, 'd', 'Depth of the point', 'd', 'cm', { step: 0.5, min: 0 }),
      S.tech === 'SSD' ? field(ctl, 'ssd', 'SSD', 'ssd', 'cm') : field(ctl, 'dist', 'Source to point (0 = SAD)', 'dist', 'cm'),
      field(ctl, 'fx', S.tech === 'SAD' ? 'Field X, collimator at isocentre' : 'Field X at the surface', 'fx', 'cm', { min: 0.5 }),
      field(ctl, 'fy', S.tech === 'SAD' ? 'Field Y, collimator at isocentre' : 'Field Y at the surface', 'fy', 'cm', { min: 0.5 }),
      field(ctl, 'fe', 'Shaped field, equivalent square (0 = open)', 'fe', 'cm'),
      select(ctl, 'wedge', 'Wedge', 'wedge', Object.keys(WEDGES).map(a => [a, a === '0' ? 'None' : a + ' degrees'])),
      select(ctl, 'tray', 'Tray', 'tray', Object.keys(TRAYS).map(k => [k, TRAY_NAMES[k]])),
      field(ctl, 'x', 'Off axis, X', 'x', 'cm'), field(ctl, 'y', 'Off axis, Y', 'y', 'cm'),
      field(ctl, 'lungt', 'Lung above the point', 'lungT', 'cm', { min: 0 }), field(ctl, 'lungrho', 'Lung electron density', 'lungRho', '', { step: 0.05, min: 0.05 }),
      segF(ctl, 'exact', 'Look-up', 'exact', [['false', 'Interpolate the data book'], ['true', 'Exact from the model']])));
    box.appendChild(h('div', { class: 'split wide-side' }, left, out));
    function draw() {
      BL.clear(out);
      const o = calcOpts(), tr = []; o.trace = tr;
      const eqv = eq(S.fx, S.fy);
      let r; try { r = muPhoton(o); } catch (e) { out.appendChild(h('div', { class: 'callout warn', text: 'Check the inputs: ' + e.message })); return; }
      if (!r) { out.appendChild(note('Choose a photon beam.')); return; }
      const m = r.model, g = r.geom;
      out.appendChild(h('p', { class: 'small', id: 'mu-rounded', text: 'Rounded to ' + Math.round(r.mu) + ' MU for the plan.' }));
      if (S.mine && MINE.book) {
        const rm = muPhoton(Object.assign({}, o, { mine: null, trace: null })), info = r.mineInfo || { used: [], fell: [] }, dd = 100 * (r.mu / rm.mu - 1), ad = Math.abs(dd);
        out.appendChild(BL.ui.panel('Your data against the model', [h('div', { class: 'row' }, BL.ui.tile({ id: 'mu-mine-mu', label: 'MU with your data', value: r.mu, unit: 'MU', format: f1 }), BL.ui.tile({ id: 'mu-mine-model', label: 'MU from the model data book', value: rm.mu, unit: 'MU', format: f1 }),
          BL.ui.tile({ id: 'mu-mine-diff', label: 'Difference', value: dd, unit: '%', format: x => (x >= 0 ? '+' : '−') + f1(Math.abs(x)), state: ad <= 2 ? 'good' : ad <= 3 ? 'warn' : 'bad' })),
          h('p', { class: 'small', id: 'mu-mine-used', text: 'Taken from your tables: ' + (info.used.join(', ') || 'nothing (your tables do not cover this set-up)') + '. Taken from the model: ' + info.fell.concat(['OAR']).join(', ') + '. Two good data books for the same beam usually agree within about 2%; an independent check commonly allows 2 to 3%. Values outside your tables are held at the table edge.' })], { id: 'mu-minecmp' }));
      }
      out.appendChild(BL.card('The equation', [h('div', { class: 'mu-eq', id: 'mu-eq', text: equationText(r.factors, 'MU', '') }), factorTable(r.factors, r),
        h('p', { class: 'small', text: 'Field sizes used: collimator ' + S.fx + ' × ' + S.fy + (S.tech === 'SSD' ? ' cm at the surface, which is ' + f1(g.cx) + ' × ' + f1(g.cy) + ' cm at the isocentre; ' : ' cm at the isocentre; ') + 'Sc uses the equivalent square of the collimator (' + f1(g.c) + ' cm); ' + (S.tech === 'SAD' ? 'Sp and ' + S.norm + ' use the ' + (S.fe > 0 ? 'shaped field (equivalent square) ' : 'field ') + 'at the depth of the point: ' + f1(g.rd) + ' cm.' : 'the PDD uses the field at the surface (' + f1(g.surface) + ' cm), and Sp the ' + (S.fe > 0 ? 'shaped field (equivalent square) ' : 'field ') + 'at the normalisation depth d0: ' + f1(g.rD0) + ' cm, read in the Sp table as ' + f1(g.rd0) + ' cm. Sp is not taken at the depth of the point in a fixed-SSD set-up: the PDD already carries the change of scatter with depth.') })]));
      const why = [];
      if (S.fx !== S.fy) why.push('Rectangle ' + S.fx + ' × ' + S.fy + ': equivalent square 4A/P = ' + f4(eqv) + ' cm.');
      if (S.tech === 'SSD' && S.ssd !== m.ssd0) why.push('SSD ' + S.ssd + ' cm differs from the tabulated ' + m.ssd0 + ' cm: Mayneord factor, ' + (S.exact ? 'not used in exact mode, the model gives the PDD at this SSD directly' : 'F = ' + f4(mayneord(m.ssd0, S.ssd, S.d, m.cal.depth)) + '. It assumes that only the inverse square changes with SSD and that the scatter does not, so it is approximate, and worse for large fields, large changes of SSD and shallow depths.') + '');
      if (S.lungT > 0) why.push('Radiological depth = ' + f1(S.d) + ' − ' + S.lungT + ' × (1 − ' + S.lungRho + ') = ' + f1(g.drad) + ' cm. A ratio of TMR ignores the change of lateral scatter in and around lung.');
      if (r.warn) why.push('A value lies outside the printed tables and was held at the table edge.');
      if (why.length) out.appendChild(BL.card('Notes on this set-up', why.map(t => h('p', { class: 'small', text: t }))));
      if (r.diffPct !== undefined) out.appendChild(h('p', { class: 'small', id: 'mu-vs-model', text: 'Open field check: this program\'s beam model gives ' + f4(r.modelRate) + ' cGy/MU at this point; the hand calculation gives ' + f4(r.rate) + ' (' + (r.diffPct >= 0 ? '+' : '') + f1(r.diffPct) + '%). The difference is the interpolation and the simplifications of the formalism.' }));
      out.appendChild(BL.card('Look-ups used', tr.length ? h('ul', { class: 'small' }, lookupLines(tr).map(t => h('li', { text: t }))) : note('Exact mode: no table was read.')));
      out.appendChild(BL.card('Calibration geometry of ' + m.name, calBox(m, r)));
      out.appendChild(h('p', { class: 'small dim', text: 'Teaching values: wedge and tray factors are defined in this program (typical, not measured). TG-71: Gibbons et al., Med Phys 2014;41:031501.' }));
    }
    draw();
  }
  function calBox(m, r) {
    const cal = m.cal, dref = cal.depth, D0p = Math.pow((cal.ssd + dref) / m.sad, 2), tprRef = m.tpr(dref, 10);
    const L = [h('p', { class: 'small', text: 'The model gives 1 cGy per MU at SSD ' + cal.ssd + ' cm, depth ' + dref + ' cm, field ' + cal.fs + ' × ' + cal.fs + ' cm (check: the model returns ' + f4(m.dose(0, 0, dref, { fx: cal.fs, fy: cal.fs, ssd: cal.ssd })) + ' there).' }),
      h('p', { class: 'small', text: 'At the isocentre (SAD ' + m.sad + ' cm), at the depth of maximum, in a ' + cal.fs + ' × ' + cal.fs + ' cm field: D′0 = 1 × ((' + cal.ssd + ' + ' + dref + ') / ' + m.sad + ')² = ' + f4(D0p) + ' cGy/MU. At 10 cm depth at the isocentre: D′0(10) = D′0 / TPR(' + dref + ', 10) = ' + f4(D0p / tprRef) + ' cGy/MU. A clinic that calibrates at 10 cm and the one that calibrates at the depth of maximum are using the same beam; the conversion is a TPR or a depth dose.' })];
    return L;
  }

  // ----- several fields -----
  function tabMulti(box) {
    const ctl = { upd: draw, rebuild: () => { BL.clear(box); tabMulti(box); } }, out = h('div', { class: 'stack' }), photons = photonBeams();
    if (!photons.some(m => m.id === S.beam)) S.beam = (photons[0] || {}).id;
    box.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'grid tight' },
      select(ctl, 'beam', 'Beam', 'beam', photons.map(m => [m.id, m.name])), segF(ctl, 'kind', 'Arrangement', 'kind', [['pair', 'Parallel-opposed pair'], ['box', 'Four-field box']], { rebuild: true }),
      field(ctl, 'D', 'Dose at the isocentre point', 'D', 'cGy'), field(ctl, 'pt', 'AP separation', 'pT', 'cm'),
      S.kind === 'box' ? field(ctl, 'bt2', 'Lateral separation', 'bT2', 'cm') : field(ctl, 'pa', 'Depth of the point from the anterior surface', 'pA', 'cm'),
      S.kind === 'pair' ? field(ctl, 'pw', 'Share from the anterior field', 'pW', '%') : null,
      field(ctl, 'pfx', 'AP/PA field X at the isocentre', 'pFx', 'cm'), field(ctl, 'pfy', 'AP/PA field Y', 'pFy', 'cm')), out));
    function draw() {
      BL.clear(out);
      const m = BL.beams.get(S.beam), common = { model: m, norm: 'TMR', exact: S.exact, D: S.D };
      let r;
      if (S.kind === 'pair') r = pair(Object.assign(common, { T: S.pT, a: S.pA, wA: S.pW / 100, fx: S.pFx, fy: S.pFy }));
      else r = box(Object.assign(common, { T1: S.pT, T2: S.bT2, fxA: S.pFx, fyA: S.pFy, fxL: Math.min(S.pFx, 12), fyL: S.pFy }));
      out.appendChild(h('div', { class: 'readouts' }, r.beams.map(b => BL.readout(b.name, f1(b.mu), 'MU'))));
      const rows = r.beams.map(b => [b.name, f1(b.d), f1(100 * b.w), f4(b.rate), f1(b.mu), f1(b.entrance), isFinite(b.exit) ? f1(b.exit) : '–']);
      out.appendChild(BL.card('Each field', [tbl(['Field', 'Depth to point, cm', 'Share, %', 'cGy/MU at the point', 'MU', 'Entrance dose at dmax, cGy', 'Exit dose at the far surface, cGy'], rows),
        S.kind === 'pair' ? h('p', { class: 'small', id: 'mu-pairfront', text: 'Dose at the anterior depth of maximum from both fields: ' + f1(r.frontFromA) + ' (anterior) + ' + f1(r.frontFromP) + ' (posterior, at ' + f1(r.T - m.cal.depth) + ' cm deep) = ' + f1(r.frontDmax) + ' cGy. With high-energy beams the entrance doses are lower than the dose at the mid-plane only if the separation is small; a pair of low-energy beams on a thick patient is hotter at the surface than at the centre.' }) : h('p', { class: 'small', text: 'The four fields share the dose equally here; the point is on the common axes so every field is an isocentric calculation with the point at the isocentre. Entrance dose is the dose at the depth of maximum under each field from that field alone.' })]));
      out.appendChild(note('Method: for each field, MU = (share of D) / (dose per MU at the point from that field alone). The dose at the point is then the sum of the fields, by construction D. Entrance and exit doses use the same factors at the other depth and the other distance from the source.'));
    }
    draw();
  }

  // ----- electrons -----
  function tabElectrons(box) {
    const ctl = { upd: draw, rebuild: () => { BL.clear(box); tabElectrons(box); } }, out = h('div', { class: 'stack' }), el = electronBeams();
    if (!el.some(m => m.id === S.eBeam)) S.eBeam = (el[0] || {}).id;
    const left = h('div', { class: 'stack' });
    left.appendChild(h('div', { class: 'grid tight' }, select(ctl, 'ebeam', 'Beam', 'eBeam', el.map(m => [m.id, m.name])), field(ctl, 'cone', 'Cone (applicator) side', 'cone', 'cm'),
      field(ctl, 'cutx', 'Cut-out X', 'cutx', 'cm'), field(ctl, 'cuty', 'Cut-out Y', 'cuty', 'cm'), field(ctl, 'essd', 'SSD', 'eSsd', 'cm'), field(ctl, 'evs', 'Virtual source distance', 'eVs', 'cm'),
      field(ctl, 'eD', 'Dose', 'eD', 'cGy'), segF(ctl, 'emode', 'Prescribed at', 'eMode', [['depth', 'A depth'], ['level', 'A depth-dose level']], { rebuild: true }),
      S.eMode === 'depth' ? field(ctl, 'edepth', 'Depth', 'eDepth', 'cm', { step: 0.5 }) : field(ctl, 'elevel', 'Level on the fall-off', 'eLevel', '%')));
    const exBox = h('div', { class: 'stack', id: 'mu-effbox' });
    box.appendChild(h('div', { class: 'split wide-side' }, left, h('div', { class: 'stack' }, out, exBox)));
    function draw() {
      BL.clear(out);
      const o = { model: S.eBeam, cone: S.cone, cx: S.cutx, cy: S.cuty, ssd: S.eSsd, ssdEff: S.eVs, D: S.eD };
      if (S.eMode === 'level') o.level = S.eLevel; else o.d = S.eDepth;
      const r = electrons(o); if (!r) { out.appendChild(note('Choose an electron beam.')); return; }
      out.appendChild(h('div', { class: 'readouts' }, BL.readout('Monitor units', f1(r.mu), 'MU'), BL.readout('Depth', f1(r.depth), 'cm'), BL.readout('PDD there', f1(r.pdd), '%'), BL.readout('Air gap', f1(r.gap), 'cm')));
      out.appendChild(BL.card('The equation', [h('div', { class: 'mu-eq', id: 'mu-eeq', text: equationText(r.factors, 'MU', '') }), factorTable(r.factors),
        h('p', { class: 'small', text: 'Cut-out equivalent square (4A/P) = ' + f4(r.cut) + ' cm. The model\'s own dose per MU here is ' + f4(r.modelRate) + ' cGy/MU against ' + f4(r.rate) + ' by hand (' + (r.diffPct >= 0 ? '+' : '') + f1(r.diffPct) + '%); the small difference is the air-gap factor being applied at the depth of maximum.' })]));
      out.appendChild(BL.card('Why the electron calculation is different', [h('p', { class: 'small', text: 'The output depends strongly on the cut-out, because the electrons scatter in the applicator and in the patient; the cone factor and the cut-out factor are measured, not calculated, and a cut-out smaller than about the practical range stops the central-axis dose reaching equilibrium. At an extended SSD the inverse square law applies from a virtual source, not the physical target; the effective SSD is found by measurement, below. The depth-dose curve also changes with an air gap, in a way this hand calculation ignores. Prescription is usually to a depth-dose line (80 or 90%) that covers the target, not to the depth of maximum.' })]));
    }
    draw();
    // effective SSD exercise
    (function () {
      const ex = effSSDExercise(S.effSeed), res = h('div', { id: 'mu-effres', class: 'small' }), chBox = h('div');
      const ch = new BL.Chart(chBox, { aspect: 0.5, maxH: 280, minH: 170 }); charts.push(ch);
      const fit = fitEffSSD(ex.gaps, ex.M);
      ch.set({ x: { label: 'air gap, cm', name: 'gap', unit: 'cm', min: 0 }, y: { label: 'sqrt(M0 / M)', name: 'sqrt(M0/M)', min: 1 }, series: [{ name: 'Readings', color: '--s1', pts: ex.gaps.map((g, i) => [g, fit.y[i]]), type: 'line' }], label: 'Square root of the reading ratio against air gap' });
      const inp = h('input', { class: 'input num', type: 'number', id: 'mu-effguess', value: String(S.effGuess), on: { input: () => { const v = parseFloat(inp.value); if (isFinite(v)) { S.effGuess = v; save(); } } } });
      const reveal = () => { const v = parseFloat(inp.value); effMission(v, fit.ssdEff); res.textContent = 'Fitted line: slope ' + f4(fit.slope) + ' per cm, so SSD(eff) = 1 / slope = ' + f1(fit.ssdEff) + ' cm. ' + (isFinite(v) ? (Math.abs(v - fit.ssdEff) <= 0.03 * fit.ssdEff ? 'Your answer is within 3% of the fit.' : 'Your answer is more than 3% from the fit.') : '') + ' The unit in this exercise was given an effective SSD of ' + f1(ex.trueSSD) + ' cm (a teaching value); readings carry ±0.3% noise.'; };
      exBox.appendChild(BL.card('Exercise: measure an effective SSD', [h('p', { class: 'small', text: 'Relative readings M at the depth of maximum, same cone and cut-out, as the cone is raised by an air gap g above the nominal SSD. Plot sqrt(M0 / M) against g: a straight line of slope 1 / SSD(eff), because M follows 1 / (SSD(eff) + g)².' }),
        tbl(['Air gap, cm'].concat(ex.gaps.map(String)), [['Reading M'].concat(ex.M.map(v => v.toFixed(2)))]), chBox,
        h('div', { class: 'row' }, BL.field('Your effective SSD', h('div', { class: 'input-unit' }, inp, h('span', { text: 'cm' })), 'mu-effguess'), h('button', { class: 'btn small', id: 'mu-effcheck', type: 'button', text: 'Show the fit', on: { click: reveal } }), h('button', { class: 'btn small quiet', id: 'mu-effnew', type: 'button', text: 'New readings', on: { click: () => { S.effSeed++; save(); ctl.rebuild(); } } })), res]));
    })();
  }

  // ----- cobalt and kV -----
  function tabTimers(box) {
    const ctl = { upd: draw, rebuild: () => { BL.clear(box); tabTimers(box); } }, out = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'stack' },
      h('div', { class: 'legend', text: 'Cobalt-60 (SSD technique)' }),
      h('div', { class: 'grid tight' }, field(ctl, 'corate', 'Rate at calibration (reference point)', 'coRate', 'cGy/min'), field(ctl, 'comonths', 'Time since calibration', 'coMonths', 'months'), field(ctl, 'cofx', 'Field X', 'coFx', 'cm'), field(ctl, 'cofy', 'Field Y', 'coFy', 'cm'),
        field(ctl, 'cod', 'Depth', 'coDepth', 'cm'), field(ctl, 'coD', 'Dose', 'coD', 'cGy'), field(ctl, 'coerr', 'Timer (shutter) error', 'coErr', 'min', { step: 0.005 })),
      h('div', { class: 'legend', text: 'Kilovoltage unit' }),
      h('div', { class: 'grid tight' }, field(ctl, 'kvout', 'Output at calibration SSD', 'kvOut', 'cGy/min'), field(ctl, 'kvcal', 'Calibration SSD', 'kvCal', 'cm'), field(ctl, 'kvssd', 'Treatment SSD', 'kvSsd', 'cm'), field(ctl, 'kvaf', 'Applicator factor', 'kvAf', ''),
        field(ctl, 'kvpdd', 'Depth dose at the prescription depth', 'kvPdd', '%'), field(ctl, 'kvd', 'Dose', 'kvD', 'cGy'), field(ctl, 'kverr', 'Timer error', 'kvErr', 's'))), out));
    function draw() {
      BL.clear(out);
      const c = cobalt({ rate0: S.coRate, years: S.coMonths / 12, D: S.coD, d: S.coDepth, fx: S.coFx, fy: S.coFy, timerErr: S.coErr });
      if (!c) out.appendChild(note('The cobalt model is not loaded.'));
      else {
        out.appendChild(h('div', { class: 'readouts' }, BL.readout('Rate today', f1(c.rateToday), 'cGy/min'), BL.readout('Decay factor', f4(c.decay)), BL.readout('Time needed', f4(c.calcTime), 'min'), BL.readout('Set on the timer', f4(c.time), 'min')));
        out.appendChild(BL.card('Cobalt-60', [factorTable(c.factors), h('p', { class: 'small', id: 'mu-cotext', text: 'Time = D / (rate today × Sc × Sp × PDD × inverse square). The source decays with a half-life of about ' + HALF_LIFE_CO + ' years (typical value), so about 1.1% of the rate is lost each month. Timer error: while the source travels in and out, dose is delivered that the timer does not count; if the exposure runs ' + S.coErr + ' min longer than the set time, set the time ' + S.coErr + ' min shorter. Cobalt data are read from the model\'s co60 beam; the rate and the timer error are teaching values.' })]));
      }
      const k = kv({ out: S.kvOut, ssdCal: S.kvCal, ssd: S.kvSsd, af: S.kvAf, D: S.kvD, pdd: S.kvPdd, timerErr: S.kvErr / 60 });
      out.appendChild(h('div', { class: 'readouts' }, BL.readout('kV time needed', f1(k.calcTime * 60), 's'), BL.readout('Set on the timer', f1(k.time * 60), 's')));
      out.appendChild(BL.card('Kilovoltage', [factorTable(k.factors), h('p', { class: 'small', text: 'A kilovoltage unit does not decay; its output is measured at the calibration distance with each applicator and its quality (half-value layer). Kilovoltage data are not part of the beam models here, so the output, applicator factor and depth dose are supplied by you (teaching values).' })]));
    }
    draw();
  }

  // ----- practice -----
  function tabPractice(box) {
    const ctl = { upd: () => { }, rebuild: () => { BL.clear(box); tabPractice(box); } };
    let P; try { P = problem(S.prSeed, S.prCat, S.prLevel); } catch (e) { box.appendChild(h('div', { class: 'callout warn', text: 'Could not make a problem: ' + e.message })); return; }
    const res = h('div', { class: 'stack', id: 'mu-prres' }), rec = h('div', { class: 'small', id: 'mu-prrec' });
    const showRec = () => { BL.clear(rec); const R = S.prRes || {}, rows = CATS.filter(c => R[c[0]]).map(c => [c[1], String(R[c[0]].n), String(R[c[0]].ok), R[c[0]].n ? Math.round(100 * R[c[0]].ok / R[c[0]].n) + '%' : '–']); rec.appendChild(rows.length ? tbl(['Category', 'Tried', 'Correct', 'Score'], rows) : note('No attempts yet.')); };
    const ans = h('input', { class: 'input num', type: 'number', id: 'mu-pranswer', step: 'any', value: String(S.prAns || ''), on: { input: () => { S.prAns = ans.value; } } });
    const next = () => { S.prSeed = Math.floor(Math.random() * 1e6) + 1; S.prAns = ''; S.prShown = false; save(); ctl.rebuild(); };
    const check = () => {
      const v = parseFloat(ans.value); BL.clear(res);
      if (!isFinite(v)) { res.appendChild(note('Enter a number first.')); return; }
      const ok = accept(P, v), R = S.prRes = S.prRes || {}; const k = R[P.cat] = R[P.cat] || { n: 0, ok: 0 }; k.n++; if (ok) k.ok++;
      if (ok) { STREAK.n++; STREAK.lv = STREAK.n === 1 ? S.prLevel : Math.min(STREAK.lv, S.prLevel); W3.step('mu-practice', 0); W3.step('mu-practice', 1); W3.progress('mu-practice', Math.min(1, STREAK.n / 3), STREAK.n + ' in a row'); W3.done('mu-practice', { stars: STREAK.n >= 3 ? (STREAK.lv >= 2 ? 3 : 2) : 1, value: STREAK.n, unit: 'in a row', note: STREAK.n >= 3 ? 'Three in a row' : 'One more to go' }); } else { STREAK.n = 0; STREAK.lv = 9; }
      save(); showRec();
      res.appendChild(h('div', { class: 'callout' + (ok ? '' : ' warn'), id: 'mu-prverdict' }, h('b', { text: ok ? 'Correct. ' : 'Not within 1% (or 1 MU). ' }), 'The answer is ' + f1(P.answer) + ' ' + P.unit + '; you entered ' + f1(v) + '.'));
      worked();
    };
    const worked = () => {
      S.prShown = true;
      const fac = P.factors.filter(f => f.name !== '' || f.sym);
      res.appendChild(BL.card('Worked solution', [h('ol', { class: 'small' }, P.steps.map(t => h('li', { text: t }))),
        P.cat === 'eqsq' || P.cat === 'effssd' ? null : factorTable(fac.map(f => ({ sym: f.sym, name: f.name || '', val: f.val, how: f.how || '' }))),
        P.lookups && P.lookups.length ? h('div', null, h('div', { class: 'legend', text: 'Table look-ups (interpolated from the data book)' }), h('ul', { class: 'small' }, P.lookups.map(t => h('li', { text: t })))) : null,
        h('p', { class: 'small dim', text: 'Beam: ' + (P.model || '–') + '. The answer is exact to the data book entries; rounding the factors to four decimals as shown reproduces it.' })]));
    };
    box.appendChild(h('div', { class: 'row' }, BL.field('Category', h('select', { class: 'input', id: 'mu-prcat', on: { change: e => { S.prCat = e.target.value; S.prAns = ''; S.prShown = false; save(); ctl.rebuild(); } } }, CATS.map(c => h('option', { value: c[0], text: c[1], selected: c[0] === S.prCat ? true : null })))),
      BL.field('Difficulty', BL.seg('mu-prlevel', [[1, 'Level 1'], [2, 'Level 2'], [3, 'Level 3']], S.prLevel, v => { S.prLevel = +v; S.prAns = ''; S.prShown = false; save(); ctl.rebuild(); })),
      h('div', { class: 'field' }, h('label', { text: ' ' }), h('button', { class: 'btn', id: 'mu-prnext', type: 'button', text: 'New problem', on: { click: next } }))));
    box.appendChild(BL.card('Problem ' + P.seed + ': ' + catName(P.cat), [h('p', { id: 'mu-prstem', text: P.stem }),
      h('div', { class: 'row' }, BL.field('Your answer (' + P.unit + ')', ans, 'mu-pranswer'), h('div', { class: 'field' }, h('label', { text: ' ' }), h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'mu-prcheck', type: 'button', text: 'Check', on: { click: check } }), h('button', { class: 'btn quiet', id: 'mu-prshow', type: 'button', text: 'Show the solution', on: { click: () => { BL.clear(res); worked(); } } })))), res]));
    box.appendChild(BL.card('Your record', rec)); showRec();
    box.appendChild(note('Accepted within 1% or 1 MU. Parameters are chosen at random from sensible ranges; the problem number is the seed, so a problem can be set again. Look-ups are from the data book of the chosen beam model, interpolated as on paper.'));
  }

  // ----- check my plan -----
  function tabCheck(box) {
    const ctl = { upd: draw, rebuild: () => { BL.clear(box); tabCheck(box); } }, out = h('div', { class: 'stack' }), photons = photonBeams();
    if (!photons.some(m => m.id === S.beam)) S.beam = (photons[0] || {}).id;
    box.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'stack' }, h('div', { class: 'grid tight' },
      select(ctl, 'beam', 'Beam', 'beam', photons.map(m => [m.id, m.name])), segF(ctl, 'tech', 'Set-up', 'tech', [['SAD', 'Isocentric'], ['SSD', 'Fixed SSD']], { rebuild: true }),
      field(ctl, 'D', 'Dose', 'D', 'cGy'), field(ctl, 'd', 'Depth', 'd', 'cm', { step: 0.5 }), S.tech === 'SSD' ? field(ctl, 'ssd', 'SSD', 'ssd', 'cm') : null,
      field(ctl, 'fx', 'Field X (collimator)', 'fx', 'cm'), field(ctl, 'fy', 'Field Y (collimator)', 'fy', 'cm'), field(ctl, 'fe', 'Shaped field, equivalent square (0 = open)', 'fe', 'cm'),
      select(ctl, 'wedge', 'Wedge', 'wedge', Object.keys(WEDGES).map(a => [a, a === '0' ? 'None' : a + ' degrees'])), select(ctl, 'tray', 'Tray', 'tray', Object.keys(TRAYS).map(k => [k, TRAY_NAMES[k]])),
      field(ctl, 'x', 'Off axis, X', 'x', 'cm'), field(ctl, 'ckmu', 'MU from the plan', 'ckMu', 'MU'))), out));
    function draw() {
      BL.clear(out);
      const o = Object.assign(calcOpts(), { mu: S.ckMu, tech: S.tech }); o.exact = false;
      const c = checkPlan(o); if (!c.result) { out.appendChild(note('Choose a photon beam.')); return; }
      out.appendChild(h('div', { class: 'readouts' }, BL.readout('Independent MU', f1(c.indep), 'MU'), BL.readout('Plan MU', f1(c.planned), 'MU'), BL.readout('Difference', (c.pct >= 0 ? '+' : '') + f1(c.pct), '%')));
      out.appendChild(h('div', { class: 'callout' + (c.verdict.level === 'good' ? '' : ' warn'), id: 'mu-ckverdict' }, h('b', { text: c.verdict.text })));
      out.appendChild(BL.card('Independent calculation', [factorTable(c.result.factors)]));
      out.appendChild(BL.card('Action levels', [h('ul', { class: 'small' }, LEVELS.map(l => h('li', { text: l[1] + ': ' + l[2] + '.' }))),
        h('p', { class: 'small', text: 'These levels are typical, not mandatory: each clinic sets its own. AAPM Task Group 114 (Stern et al., Med Phys 2011;38:504) describes an independent-check programme for non-IMRT treatments; it was cited here but not read for this page. A plan point taken from a treatment planning system (convolution or superposition) is expected to differ from a hand calculation more in lung, near surfaces, in small fields and for irregular fields, so the level is wider there.' }),
        h('p', { class: 'small', text: 'Common causes of a large difference: collimator size used for Sp instead of the field at depth; wedge or tray factor missing or counted twice; PDD used for an isocentric plan or TMR for a fixed-SSD plan; depth measured to the wrong point; normalisation at 10 cm against dmax mixed up; MU for one field used for the sum of fields.' })]));
    }
    draw();
  }

  // ----- limits -----
  function tabLimits(box) {
    box.appendChild(BL.card('Where a hand calculation stops being reliable', [h('ul', { class: 'prose' }, [
      ['Small fields. ', 'Below about 3 cm the tabulated Sc and Sp rest on a few measurements of difficult detectors; lateral electronic equilibrium is lost and the output falls sharply with field size. The equivalent square is not defined well for slits. The data book here stops at 3 cm.'],
      ['IMRT and VMAT. ', 'Each segment has its own shape and a tiny weight; there is no single field to call "equivalent square". The independent check is of the fluence, not of a point from a table: a second dose calculation, an in-house program with a fluence model, or a measurement (see the QA pages).'],
      ['Heterogeneities. ', 'The ratio of TMR at the radiological depth ignores the change of lateral scatter. It is not safe in lung with a small field or a high-energy beam, near the edge of the field, or beyond the lung where build-up is slow. Convolution-superposition and Monte Carlo algorithms do better.'],
      ['Off-axis points in flattening-filter-free beams. ', 'The profile falls away from the axis in a way that depends on depth, energy and field size; one table of off-axis ratios per depth is needed, and the horns of a filtered beam disappear. A point 8 cm from the axis can differ by several per cent between filtered and unfiltered beams.'],
      ['Extended SSD, irregular fields and wedges. ', 'The Mayneord factor assumes that only the inverse square changes; scatter changes too. The inverse-square factor of a fixed-SSD calculation is taken at the fixed reference depth (the depth of maximum of a 10 × 10 cm field), but a large high-energy field peaks a few millimetres shallower, so away from the reference SSD its dose at maximum moves by a slightly different factor: against this program\'s own beam models the fixed-SSD hand calculation agrees to better than 0.001 % at the reference SSD, to 0.08 % within 10 cm of it and to 0.2 % at 20 to 30 cm from it (30 × 30 cm fields at 10 to 15 MV). Irregular fields assume the effective field fixes the scatter; a wedge factor depends on depth and field size in a real unit; both are approximations the independent check has to tolerate.'],
      ['Curved surfaces and obliquity. ', 'Hand calculations assume a flat water surface perpendicular to the beam. A tangential field or a sloping surface needs a correction (effective SSD, tissue deficit) or a planning system.']].map(p => h('li', null, h('b', { text: p[0] }), p[1])))]));
    box.appendChild(h('div', { class: 'callout warn' }, h('p', { class: 'small', html: '<b>Limits of this page.</b> The data book is generated from the program\'s beam models (smooth analytic stand-ins or models matched to published data, depending on the beam); wedge and tray factors and the cobalt and kilovoltage data are stated teaching values. The formalism follows AAPM TG-71 as understood from its published summary; the full report was not read for this page. Always use your own centre\'s measured data. Not for clinical use.' })));
  }

  const BUILD = { databook: tabDatabook, calc: tabCalc, multi: tabMulti, electrons: tabElectrons, timers: tabTimers, practice: tabPractice, check: tabCheck, limits: tabLimits };
  BL.addStyle('mucalc', '.mu-box{max-height:420px;overflow:auto;border:1px solid var(--line);border-radius:var(--r-s)}.mu-eq{font-family:var(--font-m);font-size:var(--t-s);background:var(--well);border-radius:var(--r-s);padding:8px 12px;overflow-x:auto;white-space:nowrap;max-width:100%}.mu-sym{font-family:var(--font-m);white-space:nowrap}.mu-fac td.n{white-space:nowrap}.mu-mine-list{margin:0;padding-left:18px;font-size:var(--t-s);color:var(--ink-2)}');

  // the set-up of the calculator drawn on the stage: the vertical scale of the patient is true, the distance above it is not
  function drawGeom(c, s) {
    const m = BL.beams.get(S.beam); if (!m) return;
    const o = calcOpts(), ssdT = o.tech === 'SSD', W = s.w, H = s.h, cx = W * 0.5, tx0 = W * 0.12, tx1 = W * 0.88, top = H * 0.38, bot = H - 26, sy = 22;
    const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), lamp = BL.css('--lamp'), water = BL.css('--water') || '#2f78c4', laser = BL.css('--laser');
    const dmax = Math.max(12, o.d * 1.5, (o.lung ? o.lung.t : 0) + o.d), ppc = (bot - top) / dmax, dy = top + o.d * ppc;
    c.save(); c.globalAlpha = 0.3; c.fillStyle = water; c.fillRect(tx0, top, tx1 - tx0, bot - top); c.restore();
    c.strokeStyle = dim; c.lineWidth = 1.5; c.strokeRect(tx0, top, tx1 - tx0, bot - top);
    if (o.lung && o.lung.t > 0) { c.save(); c.globalAlpha = 0.45; c.fillStyle = s.opts && BL.ui.mat ? BL.ui.mat('lung') : '#8a8'; c.fillRect(tx0 + 1, top + 1.5 * ppc, tx1 - tx0 - 2, o.lung.t * ppc); c.restore(); s.text('lung, ' + fmt.fix(o.lung.t, 1) + ' cm', tx0 + 8, top + 1.5 * ppc + 14, { size: 11, color: ink }); }
    const fsurf = ssdT ? o.fx : o.fx * (m.sad - o.d) / m.sad, half = Math.max(8, Math.min((tx1 - tx0) * 0.46, fsurf / 40 * (tx1 - tx0) * 0.5 * 1.8));
    c.save(); { const gb = c.createLinearGradient(0, sy, 0, bot); gb.addColorStop(0, 'rgba(255,214,120,0.36)'); gb.addColorStop(1, 'rgba(255,214,120,0.06)'); c.fillStyle = gb; } c.beginPath(); c.moveTo(cx, sy); c.lineTo(cx - half, top); c.lineTo(cx - half * 1.12, bot); c.lineTo(cx + half * 1.12, bot); c.lineTo(cx + half, top); c.closePath(); c.fill(); c.restore();
    c.strokeStyle = lamp; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx, sy); c.lineTo(cx - half, top); c.moveTo(cx, sy); c.lineTo(cx + half, top); c.stroke();
    c.setLineDash([4, 4]); c.strokeStyle = dim; c.beginPath(); c.moveTo(cx, sy); c.lineTo(cx, bot); c.stroke(); c.setLineDash([]);
    { const gl = c.createRadialGradient(cx, sy, 0, cx, sy, 26); gl.addColorStop(0, 'rgba(255,214,120,0.7)'); gl.addColorStop(1, 'rgba(255,214,120,0)'); c.fillStyle = gl; c.fillRect(cx - 26, sy - 26, 52, 52); }
    c.fillStyle = ink; c.beginPath(); c.arc(cx, sy, 5, 0, 6.2832); c.fill();
    if (o.wedge) { c.fillStyle = ink; c.beginPath(); c.moveTo(cx - 18, sy + 28); c.lineTo(cx + 18, sy + 28); c.lineTo(cx + 18, sy + 20 - Math.min(14, o.wedge / 5)); c.closePath(); c.fill(); s.text(o.wedge + '° wedge', cx + 24, sy + 30, { size: 11, color: ink }); }
    const px = cx + (o.x ? Math.max(-half, Math.min(half, o.x / Math.max(1, fsurf) * 2 * half)) : 0);
    c.strokeStyle = laser; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px - 9, dy); c.lineTo(px + 9, dy); c.moveTo(px, dy - 9); c.lineTo(px, dy + 9); c.stroke();
    s.text('point at ' + fmt.fix(o.d, 1) + ' cm', px + 14, dy + 4, { size: 12, color: ink });
    s.dim(tx0 + 22, top, tx0 + 22, dy, 'd', { labelGap: -12 });
    s.dim(tx0 - 8 > 16 ? tx0 - 8 : 16, sy, tx0 - 8 > 16 ? tx0 - 8 : 16, top, ssdT ? 'SSD ' + fmt.fix(o.ssd || m.ssd0, 0) + ' cm' : 'SAD ' + fmt.fix(m.sad, 0) + ' cm', { labelGap: 0 });
    s.text(m.name + ', collimator ' + fmt.fix(o.fx, 1) + ' × ' + fmt.fix(o.fy, 1) + ' cm' + (ssdT ? ' at the surface' : ' at the isocentre') + (o.fe > 0 ? ', shaped field equivalent square ' + fmt.fix(o.fe, 1) + ' cm' : ''), 12, H - 8, { size: 11, color: dim, halo: false });
  }

    BL.views.mu = {
    enter(root, arg) {
      Object.assign(S, DEF, BL.store.get(SK, {}));
      if (typeof S.prRes !== 'object' || !S.prRes) S.prRes = {};
      if (PRE[arg]) { Object.assign(S, PRE[arg]); if (arg === 'extended') S.tech = 'SSD'; }
      if (!BUILD[S.tab]) S.tab = 'databook';
      S.mine = false; if (!MINE.book) recallMine(); if (MINE.book && MINE.keep) S.mine = true;
      const wb = BL.ui.workbench({ id: 'mu', eyebrow: 'Beam lab', title: 'Monitor units', stageTitle: 'Calculation geometry', railTitle: 'Machine, beam and your data',
        purpose: 'The data book, the hand calculation written out factor by factor (AAPM TG-71 formalism), electrons, cobalt and kilovoltage timers, endless practice problems and an independent check of a plan.',
        presets: { view: 'mu', current: arg },
        limits: 'The data book is generated from the program’s beam models (smooth analytic stand-ins, or models matched to published data for the named machines); wedge and tray factors and the cobalt and kilovoltage data are stated teaching values. Your own tables, when you load them, replace the model only for the factors they contain. Not for clinical use.',
        aboutMore: 'How the calculation is laid out, and what it leaves out', about: [h('p', { text: 'The formalism follows AAPM TG-71 as understood from its abstract and index; the full text was not read here, so the layout of each factor is this program’s own account of the standard formalism. The independent-check levels are typical: AAPM TG-114 is cited but was not read.' }), BL.ui.notice({ id: 'mu-machnote' })] });
      root.appendChild(wb.root);
      W3.hint(wb, 'mu-try', 'open the Calculator tab, change the field size or the depth and watch the monitor units respond.');
      const canvas = h('canvas', { id: 'mu-canvas', role: 'img', 'aria-label': 'Calculation geometry' });
      wb.stage.appendChild(canvas);
      const stg = BL.ui.stage(canvas, { aspect: 0.4, minH: 220, maxH: 340, zoom: false, draw: drawGeom });
      STG = stg; const tiles = {}; let LAST = null;
      tiles.mu = BL.ui.tile({ id: 'mu-tile-mu', label: 'Monitor units', unit: 'MU', format: f1 });
      tiles.rate = BL.ui.tile({ id: 'mu-tile-rate', label: 'Dose per MU at the point', unit: 'cGy/MU', format: f4 });
      tiles.chk = BL.ui.tile({ id: 'mu-tile-check', label: 'Against the beam model', unit: '%', format: x => (x >= 0 ? '+' : '−') + f1(Math.abs(x)) });
      wb.tiles.appendChild(tiles.mu); wb.tiles.appendChild(tiles.rate); wb.tiles.appendChild(tiles.chk);
      /* the status region hears the headline numbers after a change, never on the first draw (waits 500 ms, so a drag is said once) */
      let said0 = false; const say = t => { if (!said0) { said0 = true; return; } try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(t); } catch (e) { /* ignore */ } };
      function refresh() {
        let r = null; try { r = muPhoton(calcOpts()); } catch (e) { r = null; }
        LAST = r;
        tiles.mu.update({ value: r ? r.mu : NaN, sub: r ? (r.mineInfo ? 'with your beam data' : S.exact ? 'exact values from the model' : 'interpolated from the data book') : 'Choose a photon beam.' });
        tiles.rate.update({ value: r ? r.rate : NaN, sub: r ? 'Isocentric or fixed SSD, as set in the calculator tab' : '' });
        if (r && r.diffPct !== undefined) { const a = Math.abs(r.diffPct); tiles.chk.update({ value: r.diffPct, sub: r.mineInfo ? 'your data against the model, open field' : 'look-up error of the printed tables', state: a <= 2 ? 'good' : a <= 3 ? 'warn' : 'bad' }); } else tiles.chk.update({ value: NaN, sub: 'Open fields only (no wedge, tray, lung or shaped field).' });
        canvas.setAttribute('aria-label', r ? 'Calculation geometry: ' + r.model.name + ', ' + (r.ssdTech ? 'fixed SSD' : 'isocentric') + ', point at ' + f1(S.d) + ' cm depth.' : 'Calculation geometry');
        stg.redraw();
        if (r && isFinite(r.mu)) say('Monitor units calculated: ' + f1(r.mu) + ' MU, ' + f4(r.rate) + ' cGy per MU at the point');
      }
      REFRESH = refresh;
      // the one quiet action is in the "More" menu, at the right-hand end of the toolbar
      const muMore = BL.ui.button({ id: 'mu-more', icon: 'more', kind: 'quiet', size: 'small', title: 'More', ariaLabel: 'More: copy the calculation' });
      (wb.toolbar.querySelector('.wb-toolbar-end') || wb.toolbar).appendChild(muMore);
      BL.ui.menu(muMore, { id: 'mu-more-menu', label: 'More actions', items: [{ id: 'mu-copycalc', label: 'Copy the calculation', onSelect: () => { if (!LAST) { BL.toast('Choose a photon beam first.'); return; } BL.copy(equationText(LAST.factors, 'MU', '') + '\n' + LAST.factors.filter(f => f.val !== null).map(f => f.sym + ' = ' + f4(f.val) + '  (' + f.how + ')').join('\n') + '\nMU = ' + f1(LAST.mu), 'Calculation copied'); } }] });
      // ---- the rail
      let railBox = null;
      function railBeam() {
        const elec = S.tab === 'electrons' || (S.tab === 'databook' && S.book === 'elec'), key = elec ? 'eBeam' : 'beam', list = elec ? electronBeams() : photonBeams();
        if (!list.some(m => m.id === S[key])) S[key] = (list[0] || {}).id;
        // the line under the list says the data of the beam that is chosen now
        const about = () => {
          const bm = BL.beams.get(S[key]), mc = bm && BL.machines && BL.machines.forBeam ? BL.machines.forBeam(bm.id) : null;
          return bm ? (mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) + ', ' : '') + 'SAD ' + (bm.sad || 100) + ' cm, ' + (bm.kind === 'photon' ? 'TPR20,10 ' + fmt.fix(bm.quality.tpr2010, 3) : 'R50 ' + fmt.fix(bm.quality.R50, 1) + ' cm') + '. ' + (bm.matched || '') : '';
        };
        const info = h('p', { class: 'ui-hint', id: 'mu-beaminfo', text: about() });
        return BL.ui.group('Machine and beam', [BL.ui.select({ id: 'mu-mbeam', label: elec ? 'Electron beam' : 'Photon beam', items: machItems(list), value: S[key], onChange: v => { S[key] = v; save(); info.textContent = about(); rebuildTab(); } }),
          info,
          BL.machines && BL.machines.notice ? BL.ui.notice({ id: 'mu-mach' }) : null], { id: 'mu-g-beam' });
      }
      function railMine() {
        const I = MINE.info, B = MINE.book, kids = [];
        kids.push(h('p', { class: 'ui-hint', text: 'Load your own depth data and Sc and Sp, and the calculator uses them instead of the model. Nothing leaves your browser.' }));
        kids.push(BL.ui.seg({ id: 'mu-myq', label: 'Depth table holds', items: [['PDD', 'PDD (%)'], ['TMR', 'TMR'], ['TPR', 'TPR']], value: MINE.quantity, onChange: v => { MINE.quantity = v; if (MINE.depthRows.length || MINE.factorRows.length) setMine(MINE.depthRows, MINE.factorRows, v); afterMine(); } }));
        const open = (roles, title, help, sample, take) => BL.importer.open({ accept: ['table'], title: title, help: help, columns: roles, sample: sample, onData: res => { take(res, res.keep); if (MINE.book) S.mine = true; rememberMine(); afterMine(); } });
        kids.push(h('div', { class: 'row' },
          BL.ui.button({ id: 'mu-loaddepth', label: 'Load my depth data', icon: 'table', size: 'small', onClick: () => open(DEPTH_ROLES, 'Your depth data', 'A table with the depth (cm), the side of the square field (cm) and the PDD (per cent), TMR or TPR, one row per measurement. A header row is read if there is one.', () => sampleMine(S.beam, MINE.quantity), ingestDepth) }),
          BL.ui.button({ id: 'mu-loadsc', label: 'Load my Sc and Sp', icon: 'table', size: 'small', onClick: () => open(FACTOR_ROLES, 'Your Sc and Sp', 'A table with the side of the square field (cm), Sc and Sp (either may be left out), all relative to 10 cm × 10 cm.', () => sampleFactors(S.beam), ingestFactors) })));
        if (I && !I.ok) kids.push(BL.ui.callout('bad', I.error, { id: 'mu-mineerr' }));
        if (B) {
          kids.push(h('p', { class: 'small', id: 'mu-minesum', text: [B.hasDepth ? 'Depth table: ' + B.DEP.length + ' depths by ' + B.FS.length + ' field sizes (' + B.quantity + ')' : null, B.hasSc ? 'Sc: ' + B.sc.length + ' fields' : null, B.hasSp ? 'Sp: ' + B.sp.length + ' fields' : null].filter(Boolean).join('; ') + '. Anything you did not load comes from the model.' }));
          if (I.warnings.length) kids.push(h('ul', { class: 'mu-mine-list', id: 'mu-minewarn' }, I.warnings.map(w => h('li', { text: w }))));
        }
        kids.push(BL.ui.toggle({ id: 'mu-mine', label: 'Use my data in the calculator', value: !!S.mine && !!B, onChange: v => { S.mine = !!v && !!MINE.book; if (v && !MINE.book) { BL.toast('Load some data first.'); } afterMine(true); } }));
        kids.push(BL.ui.toggle({ id: 'mu-minekeep', label: 'Keep my data on this device', value: MINE.keep, check: true, hint: 'Off: forgotten when you leave the page.', onChange: v => { MINE.keep = v; if (v) rememberMine(); else if (BL.importer && BL.importer.forget) BL.importer.forget('mu-mine'); } }));
        kids.push(BL.ui.button({ id: 'mu-mineclear', label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { clearMine(); BL.toast('Your data was cleared.'); afterMine(); } }));
        if (BL.importer && BL.importer.privacyNote) kids.push(BL.importer.privacyNote());
        return BL.ui.group('My beam data', kids, { id: 'mu-g-mine', collapsible: true, open: true });
      }
      function renderRail() { BL.clear(wb.rail); wb.rail.appendChild(railBeam()); wb.rail.appendChild(railMine()); }
      function afterMine(skipRail) { if (!skipRail) renderRail(); refresh(); rebuildTab(); }
      // ---- the tabs
      // regions are split by a hairline, not boxed (calm layout)
      BL.addStyle('mu-calm', '#mu-body .card,#mu-body .panel{background:transparent;border-width:1px 0 0;border-radius:0;box-shadow:none}#mu-body .card.pad{padding-left:0;padding-right:0}#mu-body .panel>header,#mu-body .panel>.body{padding-left:0;padding-right:0}');
      const body = h('div', { class: 'stack', id: 'mu-body' });
      const tabs = BL.ui.tabs({ id: 'mu-tab', items: TABS, value: S.tab, label: 'Monitor-unit pages', onChange: t => show(t) });
      wb.panels.appendChild(h('div', { class: 'span-all stack' }, tabs, body));
      function show(t) { dropCharts(); S.tab = t; save(); BL.clear(body); renderRail(); BUILD[t](body); refresh(); }
      function rebuildTab() { dropCharts(); BL.clear(body); BUILD[S.tab](body); }
      RB = { rail: renderRail, rebuild: rebuildTab };
      renderRail(); BUILD[S.tab](body); refresh();
    },
    leave() { dropCharts(); REFRESH = null; RB = null; if (STG) { STG.destroy(); STG = null; } },
  };
  BL.addSection('beamlab', 'mu', 'Monitor units', 35, ['romp']);
  BL.addPresets('mu', [{ id: 'databook', title: 'The data book of a beam: depth dose, TMR, Sc, Sp' }, { id: 'sad', title: 'Isocentric calculation with TMR' }, { id: 'ssd', title: 'Fixed-SSD calculation with PDD' },
    { id: 'blocked', title: 'Blocked or MLC-shaped field: equivalent square' }, { id: 'extended', title: 'Extended SSD and the Mayneord factor' }, { id: 'wedge', title: 'Wedged field with the wedge factor' },
    { id: 'electrons', title: 'Electron monitor units, cut-out factor, effective SSD' }, { id: 'cobalt', title: 'Cobalt-60 decay and treatment time' }, { id: 'practice', title: 'Practice problems with worked solutions' }, { id: 'check', title: 'Independent check of a plan MU' }]);
  // Starting a mission puts the page back to its own set-up: every saved setting returns to the page's default (the preset is applied when the
  // page is entered again), the practice tally and the problem number are kept (they are a record, not a setting), the run of correct practice
  // answers starts again, and the "keep my data" switch goes off only when nothing is kept for it (kept or loaded data is never discarded).
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'mu') return;
    const old = BL.store.get(SK, {}) || {}, fresh = JSON.parse(JSON.stringify(DEF));
    if (old.prRes && typeof old.prRes === 'object') fresh.prRes = old.prRes;
    if (isFinite(+old.prSeed) && +old.prSeed > 0) fresh.prSeed = +old.prSeed;
    try { BL.store.set(SK, fresh); } catch (e) { /* storage may be unavailable */ }
    STREAK.n = 0; STREAK.lv = 9;
    // kept data is never discarded: the switch goes off only when the importer holds no rows for it (an empty record is dropped)
    if (!MINE.book && MINE.keep) { let r = null; try { r = BL.importer && BL.importer.recall ? BL.importer.recall('mu-mine') : null; } catch (e) { r = null; }
      if (!(r && ((r.depthRows || []).length || (r.factorRows || []).length))) { MINE.keep = false; if (r && BL.importer.forget) { try { BL.importer.forget('mu-mine'); } catch (e) { /* an empty record only */ } } } }
  });
  BL.addRefs({ tg71: { kind: 'report', cite: 'Gibbons J P et al. (2014). Monitor unit calculations for external photon and electron beams: report of the AAPM Therapy Physics Committee Task Group No. 71. Medical Physics 41, 031501.' } });
  if (!BL.REFS.tg114) BL.addRefs({ tg114: { kind: 'report', cite: 'Stern R L et al. (2011). Verification of monitor unit calculations for non-IMRT clinical radiotherapy: report of AAPM Task Group 114. Medical Physics 38, 504-530.' } });

  BL.mucalc = { missions: MISSIONS, streak: STREAK, buildUserBook: buildUserBook, setMine: setMine, clearMine: clearMine, mine: MINE, sampleMine: sampleMine, sampleFactors: sampleFactors, machItems: machItems, eqSquare: eqSquare, eqAP: eqAP, mayneord: mayneord, muSAD: muSAD, muSSD: muSSD, muPhoton: muPhoton, multi: multi, pair: pair, box: box, electrons: electrons, fitEffSSD: fitEffSSD, effSSDExercise: effSSDExercise,
    cobalt: cobalt, kv: kv, decay: decay, checkPlan: checkPlan, judge: judge, problem: problem, recompute: recompute, accept: accept, book: book, consistency: consistency, CATS: CATS, WEDGES: WEDGES, TRAYS: TRAYS, state: S, rng: rng };
})();
