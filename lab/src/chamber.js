/* Beamline Lab chamber lab: cavities on a fine-grid bench (the Fano test, a slab cavity, a Farmer-type chamber in
 * cross-section) and a reference-dosimetry session with a virtual electrometer and a checked worksheet. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const S2 = BL.s2, stars = S2.stars;

  // ---------- missions (wave 3) ----------
  S2.mission({ id: 'chamber-fano', section: 'chamber', title: 'Pass the Fano test', level: 2, preset: 'fano',
    goal: 'Run the Fano test until the gas-to-wall dose ratio is within 2% of 1 with an uncertainty under 1%.',
    steps: ['Choose Fano test', 'Press Run', 'Wait until the tile says Consistent'],
    hint: 'The uncertainty falls as one over the square root of the histories: four times the histories halves it.',
    learn: 'With the gas at the density of the wall the electron fluence is the same everywhere, so the dose ratio must be exactly 1: the cleanest test that a transport code handles a cavity boundary.',
    stars: ['Within 2% of 1', 'Within 1% of 1', 'Uncertainty under 0.5%'] });
  S2.mission({ id: 'chamber-spr', section: 'chamber', title: 'Measure how the stopping-power ratio falls', level: 3, preset: 'slab',
    goal: 'With an air-filled slab cavity, measure the water-to-air dose ratio for cobalt-60 and for 18 MV to 2% or better, and see it fall with energy.',
    steps: ['Choose Slab cavity with cobalt-60 and run', 'Choose 18 MV and run', 'Compare the two ratios'],
    hint: 'Stop each run when the uncertainty on the main tile is under 2%.',
    learn: 'The water-to-air stopping-power ratio falls with beam energy (about 1.13 for cobalt-60 to about 1.09 at 18 MV) because the electrons are faster, so the dose to water per dose to air changes.',
    stars: ['Both ratios measured', 'The ratio is lower at 18 MV', 'Both within 3% of the Spencer-Attix ratio'] });
  S2.mission({ id: 'chamber-polarity', section: 'chamber', title: 'Find the polarity effect', level: 2, preset: 'worksheet',
    goal: 'Take readings at +300 V and −300 V, work out the polarity correction, type it into the worksheet and have it agree.',
    steps: ['Take +300 V and −300 V readings', 'Calculate the polarity correction', 'Check the worksheet'],
    hint: 'Repeat each reading a few times and use the means: the readings differ by a small random amount.',
    learn: 'A chamber reads slightly differently with the two polarities because of charge collected outside the sensitive volume, so the reading is corrected by the mean of the two.',
    stars: ['Polarity line agrees', 'Within three readings of each polarity', 'Recombination line agrees as well'] });
  S2.mission({ id: 'chamber-session', section: 'chamber', title: 'Calibrate the machine', level: 3, preset: 'worksheet',
    goal: 'Fill in the whole worksheet from your readings so that every line agrees, and read off the dose per monitor unit.',
    steps: ['Take readings at three voltages', 'Work out every line', 'Press Check until all agree'],
    hint: 'Show the working only after your own first check.',
    learn: 'A reference calibration chains small corrections for the weather, polarity, recombination and beam quality; each is a fraction of a percent, but together they decide whether the output is right.',
    stars: ['Every line agrees', 'Within two checks', 'All right on the first check'] });

  // ---------- cavities on the bench ----------
  const FRONT = { co60: 1.5, mv6: 2.5, mv10: 3.5, mv18: 5 };
  function fanoScene(o) {
    const wall = o.E > 2 ? 1.9 : o.E > 0.7 ? 0.7 : 0.4, gap = o.gap, hh = 0.025;
    return { id: 'fano', title: 'The Fano test', grid: [Math.round((2 * wall + gap) / hh), 40, hh], fill: 'water', world: { mirrorY: true }, edit: 'none', lockSource: true,
      ops: [['mat', 'vapour', wall, wall + gap, 0, 1], ['reg', 1, wall, wall + gap, 0, 1], ['reg', 2, wall - 0.15, wall, 0, 1], ['reg', 3, wall + gap, wall + gap + 0.15, 0, 1]],
      regions: [{ id: 1, name: 'water gas' }, { id: 2, name: 'wall' }, { id: 3, name: 'wall' }], autoRegions: false,
      source: { q: -1, E: o.E, geom: 'fano' }, target: 4000000, show: { tracks: true, dose: true, lin: true } };
  }
  function slabScene(o) {
    const front = FRONT[o.beam], gap = o.gap, hh = 0.025, len = front + gap + 1.5, w = o.wall !== 'water' ? 0.05 : 0;
    const ops = [['mat', o.gas, front, front + gap, 0, 1], ['reg', 1, front, front + gap, 0, 1], ['reg', 2, front - 0.2 - w, front - w, 0, 1], ['reg', 3, front + gap + w, front + gap + w + 0.2, 0, 1]];
    if (w) { ops.push(['mat', o.wall, front - w, front, 0, 1]); ops.push(['mat', o.wall, front + gap, front + gap + w, 0, 1]); }
    return { id: 'slab', title: 'A slab cavity', grid: [Math.round(len / hh), 40, hh], fill: 'water', world: { mirrorY: true, fluReg: 2 }, edit: 'none', lockSource: true, ops: ops,
      regions: [{ id: 1, name: 'cavity' }, { id: 2, name: 'water' }, { id: 3, name: 'water' }], autoRegions: false,
      source: { q: 0, spec: o.beam, geom: 'parallel', y: 0.5, width: 1, x: 0.0001 }, target: 30000000, show: { tracks: true, dose: true, lin: false } };
  }
  function farmerScene(o) {
    const cx = FRONT[o.beam] + 1.5, cy = 1.5, r = o.radius, wt = 0.05, ops = [];
    if (o.wall !== 'none') ops.push(['disc', o.wall, cx, cy, r + wt]);
    ops.push(['disc', 'air', cx, cy, r]);
    if (o.electrode !== 'none') ops.push(['disc', o.electrode, cx, cy, 0.05]);
    ops.push(['regif', 1, 'air', cx - r - 0.1, cx + r + 0.1, cy - r - 0.1, cy + r + 0.1]);
    ops.push(['reg', 2, cx - 0.3, cx + 0.3, 0.1, 0.8]); ops.push(['reg', 3, cx - 0.3, cx + 0.3, 2.2, 2.9]);
    return { id: 'farmer', title: 'A Farmer-type chamber', grid: [Math.round((cx + 1.5) / 0.025), 120, 0.025], fill: 'water', world: { mirrorY: true, fluReg: 2 }, edit: 'none', lockSource: true, ops: ops,
      regions: [{ id: 1, name: 'cavity' }, { id: 2, name: 'water, same depth' }, { id: 3, name: 'water, same depth' }], autoRegions: false,
      source: { q: 0, spec: o.beam, geom: 'parallel', y: 1.5, width: 3, x: 0.0001 }, target: 200000000, show: { tracks: true, dose: true, lin: false } };
  }
  // a segmented control that also restarts the experiment when the choice already chosen is pressed again
  function segR(o, again) {
    let fired = false;
    const s = BL.ui.seg(Object.assign({}, o, { onChange: v => { fired = true; o.onChange(v); } }));
    for (const it of o.items) { const b = s.button(it[0]); if (b) b.addEventListener('click', () => { if (!fired) again(); fired = false; }); }
    return s;
  }

  // ---------- cavities on the bench ----------
  function cavityTab(wb) {
    const U = BL.ui, st = Object.assign({ kind: 'slab', beam: 'co60', gas: 'air', wall: 'water', gap: 0.2, E: 1, radius: 0.3, cwall: 'graphite', electrode: 'aluminium' }, BL.store.get('cavity', {}));
    const bench = BL.bench, setup = U.group('Set-up', [], { id: 'cav-g-setup' });
    const tMain = U.tile({ id: 'cav-tile-main', label: 'Dose ratio' }), tN = U.tile({ id: 'cav-tile-n', label: 'Histories' }), tU1 = U.tile({ id: 'cav-tile-u1', label: 'Cavity dose ±', unit: '%', sub: 'k = 1' }), tU2 = U.tile({ id: 'cav-tile-u2', label: 'Water dose ±', unit: '%', sub: 'k = 1' });
    for (const t of [tMain, tN, tU1, tU2]) wb.tiles.appendChild(t);
    const text = h('div', { class: 'stack', id: 'cav-text-body' }), theory = h('div', { class: 'stack', id: 'cav-theory-body' });
    const spr = {};                      // slab runs this visit: ratio and uncertainty for each beam
    let pred = null;
    const kind = segR({ id: 'cav-kind', label: 'Experiment', items: [['fano', 'Fano test'], ['slab', 'Slab cavity'], ['farmer', 'Farmer-type chamber']], value: st.kind, onChange: k => { st.kind = k; load(); } }, () => load());
    wb.rail.appendChild(U.group('Experiment', [kind], { id: 'cav-g-kind' }));
    wb.rail.appendChild(setup);
    wb.panels.appendChild(h('div', { class: 'span-all', id: 'cav-try' }, U.callout('tip', h('p', { class: 'small', text: 'Choose Slab cavity and press Run: the ratio of water to gas dose settles as histories accumulate, and its uncertainty shrinks.' }), { title: 'Try this' })));
    wb.panels.appendChild(U.panel('About this experiment', [text], { id: 'cav-text', span: 'all' }));
    wb.panels.appendChild(U.panel('What cavity theory predicts', [theory], { id: 'cav-theory', span: 'all' }));
    bench.mount(wb.stage, { toolbar: wb.toolbar, footHost: wb.stageEl });
    const beams = [['co60', 'Cobalt-60'], ['mv6', '6 MV'], ['mv10', '10 MV'], ['mv18', '18 MV']].filter(b => BL.SPECTRA[b[0]]);
    const sg = (id, label, items, key, num) => segR({ id: id, label: label, items: items, value: st[key], size: 'small', onChange: v => { st[key] = num ? +v : v; load(); } }, () => load());
    function load() {
      BL.store.set('cavity', st);
      kind.set(st.kind);
      BL.clear(setup.body);
      const add = c => setup.body.appendChild(c);
      if (st.kind === 'fano') {
        add(sg('cav-e', 'Electron energy', [[0.3, '0.3 MeV'], [1, '1 MeV'], [3, '3 MeV']], 'E', true));
        add(sg('cav-gap', 'Gap', [[0.2, '2 mm'], [0.6, '6 mm']], 'gap', true));
        bench.load(fanoScene(st));
      } else if (st.kind === 'slab') {
        add(sg('cav-beam', 'Beam', beams, 'beam'));
        add(sg('cav-gas', 'Cavity gas', [['air', 'Air'], ['vapour', 'Water gas']], 'gas'));
        add(sg('cav-wall', 'Wall, 0.5 mm', [['water', 'None'], ['graphite', 'Graphite'], ['pmma', 'PMMA'], ['aluminium', 'Aluminium']], 'wall'));
        add(sg('cav-gap', 'Gap', [[0.2, '2 mm'], [0.6, '6 mm']], 'gap', true));
        bench.load(slabScene(st));
      } else {
        add(sg('cav-beam', 'Beam', beams, 'beam'));
        add(sg('cav-cwall', 'Wall, 0.5 mm', [['graphite', 'Graphite'], ['pmma', 'PMMA'], ['none', 'None']], 'cwall'));
        add(sg('cav-el', 'Central electrode', [['aluminium', 'Aluminium'], ['graphite', 'Graphite'], ['none', 'None']], 'electrode'));
        add(sg('cav-r', 'Cavity radius', [[0.3, '3 mm'], [0.15, '1.5 mm']], 'radius', true));
        bench.load(farmerScene({ beam: st.beam, wall: st.cwall, electrode: st.electrode, radius: st.radius }));
      }
      pred = st.kind === 'slab' && st.gas === 'air' ? S2.predict({ id: 'cav-predict', prompt: 'Predict the water-to-air dose ratio (the stopping-power ratio) for the beam you have chosen.', unit: '', tolerance: 0.03, relative: true }) : null;
      explain(); update();
    }
    function explain() {
      BL.clear(text);
      const T = { fano: ['The Fano test',
        'Electrons are born everywhere at a rate proportional to the mass there, in all directions. The cavity is filled with water at the density of air: the same atoms, 830 times fewer of them. The Fano theorem says the electron fluence, and so the dose, must then be the same in the gas as in the wall, whatever the size of the cavity.',
        'It is the standard test of an electron transport algorithm, because condensed-history steps tend to go wrong exactly at a boundary between a dense wall and a gas. A code that fails it cannot be trusted for chamber calculations. This engine’s answer, with its uncertainty, is in the tile above. Research codes pass at the 0.1% level; this one is good to about 1% for the thin gap and 2% for the wide one.'],
      slab: ['A slab cavity in water',
        'An infinitely wide photon beam crosses water with a thin gas-filled gap in it, past the depth of maximum. The gap is too thin to disturb the electrons crossing it, so the fluence in the gas is that of the water: a Bragg-Gray cavity. The dose to the gas is that fluence times the stopping power of the gas.',
        'So dose to water = dose to gas × the water-to-gas stopping-power ratio. The ratio is worked out below from the electron fluence scored in the water beside the gap, with and without the Spencer-Attix refinement. Try the wall materials: a wall that is not water-equivalent changes the electrons that reach the gas, which is what the wall correction factor accounts for. With water gas in the cavity the ratio is 1 and the reading is the Fano test again.'],
      farmer: ['A Farmer-type chamber, end on',
        'A cross-section through a cylindrical chamber with its axis pointing out of the screen: graphite wall, air cavity, central electrode. The beam comes from the left. The reading is compared with the dose to water at the same depth, well away from the chamber.',
        'The ratio of the two, divided by the stopping-power ratio, is the overall perturbation: everything that makes the chamber not a perfect Bragg-Gray cavity (the wall, the electrode, the water displaced by the cavity). For a real chamber these are a percent or two in all. The cavity is small and nearly empty, so expect to wait: watch the uncertainty fall as one over the square root of the number of histories. This is why chamber simulations need hours on research codes.']}[st.kind];
      text.appendChild(h('h3', { text: T[0] })); text.appendChild(h('p', { class: 'prose', text: T[1] })); text.appendChild(h('p', { class: 'prose', text: T[2] }));
      if (pred && pred.el) text.appendChild(pred.el);
    }
    function update() {
      const W = bench.W; if (!W) return;
      BL.clear(theory);
      const setLab = (t, x) => { const l = BL.$(t.id + '-label'); if (l) l.textContent = x; };
      const g = bench.regionReading(1), a = bench.regionReading(2), b = bench.regionReading(3);
      const w = (a.dose + b.dose) / 2, wrel = isFinite(a.rel) && isFinite(b.rel) ? Math.hypot(a.rel * a.dose, b.rel * b.dose) / 2 / w : Infinity;
      const ready = W.nb >= 4 && g.dose > 0 && w > 0, rel = ready ? Math.hypot(g.rel, wrel) : Infinity;
      const pm = v => (ready ? '±' + fmt.fix(v, v < 0.01 ? 4 : 3) : '');
      tN.update({ value: fmt.count(W.nPrim), sub: bench.running ? 'beam on' : 'press Run for more' });
      tU1.update({ value: isFinite(g.rel) ? fmt.fix(100 * g.rel, 2) : '–' }); tU2.update({ value: isFinite(wrel) ? fmt.fix(100 * wrel, 2) : '–' });
      if (st.kind === 'fano') {
        const r = g.dose / w, okf = Math.abs(r - 1) < Math.max(0.02, 2.5 * r * rel);
        setLab(tMain, 'Gas ÷ wall dose'); tMain.update({ value: ready ? fmt.fix(r, 3) : '–', sub: ready ? pm(r * rel) + ' (k = 1); the theorem says exactly 1' : 'Press Run', state: ready ? (okf ? 'good' : 'warn') : '', stateLabel: okf ? 'Consistent' : 'Check' });
        if (ready && okf && r * rel < 0.01) { const dev = Math.abs(r - 1); S2.done('chamber-fano', { stars: stars([true, dev < 0.01, r * rel < 0.005]), value: r, unit: 'gas ÷ wall', note: '± ' + fmt.fix(r * rel, 4) }); }
        theory.appendChild(h('p', { class: 'prose', text: 'No stopping-power ratio is needed here: with the gas at the density of the wall the answer is 1 by the Fano theorem.' }));
        if (ready) theory.appendChild(U.callout(okf ? 'good' : 'warn', okf ? 'Consistent with 1 within ' + (r * rel > 0.008 ? 'the statistical uncertainty.' : 'about 2%, this engine’s limit for cavities.') : 'Outside the uncertainty so far. Let it run on; if it stays, it is a real transport artefact.'));
      } else {
        const r = w / g.dose, sprU = bench.stoppingRatio('water', st.kind === 'slab' ? st.gas : 'air', false), sprR = bench.stoppingRatio('water', st.kind === 'slab' ? st.gas : 'air', true);
        setLab(tMain, 'Water ÷ gas dose'); tMain.update({ value: ready ? fmt.fix(r, 3) : '–', sub: ready ? pm(r * rel) + ' (one standard uncertainty)' : 'Press Run', state: '' });
        const t = U.tiles([U.tile({ id: 'cav-spr-sa', label: 'Spencer-Attix ratio', sub: 'cut-off ' + BL.B.DCUT * 1000 + ' keV', value: isFinite(sprR) ? fmt.fix(sprR, 3) : '–' }), U.tile({ id: 'cav-spr-bg', label: 'Bragg-Gray ratio', sub: 'unrestricted', value: isFinite(sprU) ? fmt.fix(sprU, 3) : '–' }),
          U.tile({ id: 'cav-spr-ratio', label: st.kind === 'farmer' ? 'Overall perturbation' : 'Measured ÷ S-A', value: ready && isFinite(sprR) ? fmt.fix(r / sprR, 3) : '–', sub: ready ? pm(r / sprR * rel) : (st.kind === 'farmer' ? '' : 'Spencer-Attix') })], { dense: true });
        theory.appendChild(t);
        if (ready && rel < 0.02) {
          if (pred && pred.locked()) pred.reveal(r);
          if (st.kind === 'slab' && st.gas === 'air' && isFinite(sprR)) {
            spr[st.beam] = { r: r, sa: sprR };
            const a = spr.co60, b = spr.mv18;
            if (a && b) S2.done('chamber-spr', { stars: stars([true, a.r > b.r, Math.abs(a.r / a.sa - 1) < 0.03 && Math.abs(b.r / b.sa - 1) < 0.03]), value: a.r - b.r, unit: 'drop from cobalt-60 to 18 MV', note: fmt.fix(a.r, 3) + ' and ' + fmt.fix(b.r, 3) });
          }
        }
        theory.appendChild(h('p', { class: 'small dim', text: st.kind === 'farmer' ? 'The last number is the overall perturbation of this chamber in this beam: 1 for a perfect Bragg-Gray cavity.' : 'The stopping-power ratios are averages over the electron fluence scored in the water beside the cavity. For cobalt-60 the accepted water-to-air value is about 1.133; it falls to about 1.09 at 18 MV.' }));
      }
    }
    const off = bench.on('update', update);
    load();
    return () => { off(); bench.unmount(); };
  }

  // ---------- a reference-dosimetry session ----------
  // Chamber data as tabulated in the protocols for one Farmer-type chamber: TG-51 addendum fit and the TRS-398 (2000) row.
  const KQ398 = [[0.50, 1.005], [0.53, 1.004], [0.56, 1.002], [0.59, 1.000], [0.62, 0.998], [0.65, 0.995], [0.68, 0.993], [0.70, 0.991], [0.72, 0.989], [0.74, 0.986], [0.76, 0.982], [0.78, 0.975], [0.80, 0.969], [0.82, 0.961], [0.84, 0.949]];
  const kq398 = t => { for (let i = 0; i < KQ398.length - 1; i++) if (t >= KQ398[i][0] && t <= KQ398[i + 1][0]) { const f = (t - KQ398[i][0]) / (KQ398[i + 1][0] - KQ398[i][0]); return KQ398[i][1] + f * (KQ398[i + 1][1] - KQ398[i][1]); } return NaN; };
  const kq51 = d => 0.9882 + 1.486e-3 * d - 2.140e-5 * d * d;
  const DAYS = { mv6: { name: '6 MV', dd10: 66.6, pdd2010: 0.573, pb: null, pion: 1.004 }, mv10: { name: '10 MV', dd10: 73.6, pdd2010: 0.630, pb: 73.4, pion: 1.006 }, mv18: { name: '18 MV', dd10: 79.0, pdd2010: 0.663, pb: 79.3, pion: 1.008 } };
  function newDay() {
    const r = (a, b) => a + (b - a) * Math.random();
    return { T: +r(19, 25).toFixed(1), P: +r(99.2, 102.8).toFixed(2), N: +r(5.25, 5.45).toFixed(3), pol: +r(-0.0018, 0.0018).toFixed(4), out: +r(0.985, 1.015).toFixed(4), log: [], seed: Math.random() };
  }
  function refdosTab(wb) {
    const U = BL.ui, st = Object.assign({ protocol: 'tg51', beam: 'mv6', day: null, entries: {} }, BL.store.get('refdos', {}));
    if (!st.day) st.day = newDay();
    const save = () => BL.store.set('refdos', st);
    const pion = S2.predict({ id: 'rd-predict', prompt: 'Predict the recombination correction for this pulsed beam: by how many percent does it raise the reading (for example 0.4 for P_ion = 1.004)?', unit: '%', tolerance: 0.3, relative: true });
    const resetDay = () => { st.entries = {}; st.checks = 0; pion.reset(); };
    const tg = () => st.protocol === 'tg51';
    // what the chamber reads: the true dose, taken back through every correction
    function truth() {
      const d = DAYS[st.beam], day = st.day;
      const ddx = d.pb ? (0.8905 + 0.0015 * d.pb) * d.pb : d.dd10, tpr = 1.2661 * d.pdd2010 - 0.0595;
      const kq = tg() ? kq51(ddx) : kq398(tpr), T0 = tg() ? 22 : 20, P0 = tg() ? 101.33 : 101.3;
      const ptp = (273.2 + day.T) / (273.2 + T0) * P0 / day.P;
      const dose10 = day.out * d.dd10;                        // cGy per 100 MU at 10 cm
      return { ddx: ddx, tpr: tpr, kq: kq, ptp: ptp, dose10: dose10, d: d };
    }
    function reading(volts) {
      const t = truth(), day = st.day, c = (t.d.pion - 1) * 300, pion = 1 + c / Math.abs(volts), pol = 1 + (volts > 0 ? day.pol : -day.pol);
      const m = t.dose10 / (t.kq * day.N * t.ptp * pion) * pol;
      return m * (1 + (Math.random() - 0.5) * 0.0006);
    }
    function mean(v) { const a = st.day.log.filter(x => x.beam === st.beam && x.v === v).map(x => x.m); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : NaN; }
    function expected() {
      const t = truth(), mp = mean(300), mn = mean(-300), ml = mean(150);
      const ppol = (mp + mn) / (2 * mp), pion = tg() ? (1 - 2) / (mp / ml - 2) : 2.337 - 3.636 * (mp / ml) + 2.299 * (mp / ml) * (mp / ml);
      const M = mp * t.ptp * pion * ppol, dw = M * t.kq * st.day.N;
      return { ptp: t.ptp, ppol: ppol, pion: pion, M: M, q: tg() ? t.ddx : t.tpr, kq: t.kq, dw: dw / 100, dmax: dw / 100 / (t.d.dd10 / 100), have: isFinite(mp) && isFinite(mn) && isFinite(ml) };
    }
    const sub = x => x.replace(/ (TP|pol|ion|s|Q|w|20,10|D,w)/g, '<sub>$1</sub>');
    function draw() {
      save();
      for (const r of [wb.rail, wb.toolbar, wb.stage, wb.tiles, wb.panels]) BL.clear(r);
      const t = truth(), d = t.d, day = st.day;
      const mine = day.log.filter(x => x.beam === st.beam), ex = expected();
      // rail: the protocol, the beam, the day, and the set-up
      wb.rail.appendChild(U.group('Session', [
        U.seg({ id: 'rd-protocol', label: 'Protocol', items: [['tg51', 'AAPM TG-51'], ['trs398', 'IAEA TRS-398']], value: st.protocol, size: 'small', onChange: p => { st.protocol = p; resetDay(); draw(); } }),
        U.seg({ id: 'rd-beam', label: 'Beam', items: Object.keys(DAYS).map(k => [k, DAYS[k].name]), value: st.beam, size: 'small', onChange: b => { st.beam = b; resetDay(); draw(); } }),
        U.button({ id: 'rd-newday', label: 'A new day (new numbers)', icon: 'reset', onClick: () => { st.day = newDay(); resetDay(); draw(); } })], { id: 'rd-g-session' }));
      wb.rail.appendChild(U.group('The set-up', [h('p', { class: 'small prose', text: 'A Farmer-type chamber (cavity radius 0.31 cm) with its centre at 10 cm depth in a water tank, SSD 100 cm, 10 × 10 cm² field, ' + d.name + ' beam. ' + (tg() ? 'Its certificate gives a cobalt-60 absorbed-dose-to-water coefficient at 22 °C and 101.33 kPa.' : 'Its certificate gives an absorbed-dose-to-water coefficient for cobalt-60 at 20 °C and 101.3 kPa.') + ' The chamber, the machine and the weather are invented for this exercise.' }),
        h('dl', { class: 'kv small', id: 'rd-setup' }, [['N D,w (cobalt-60)', fmt.fix(day.N, 3) + ' cGy/nC'], ['Water temperature', fmt.fix(day.T, 1) + ' °C'], ['Pressure', fmt.fix(day.P, 2) + ' kPa'], ['Electrometer factor', '1.000']].map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]))], { id: 'rd-g-setup' }));
      // toolbar and the electrometer on the stage
      const fire = v => U.button({ id: 'rd-fire-' + (v > 0 ? 'p' : 'n') + Math.abs(v), label: (v > 0 ? '+' : '−') + Math.abs(v) + ' V', icon: 'beam', onClick: () => { day.log.push({ beam: st.beam, v: v, m: reading(v) }); draw(); } });
      wb.toolbar.appendChild(h('span', { class: 'wb-status' }, h('span', { class: 'lamp on' }, h('i'), 'Electrometer')));
      wb.toolbar.appendChild(h('span', { class: 'vr' }));
      wb.toolbar.appendChild(h('span', { class: 'small', style: 'color:var(--screen-dim)', text: 'Deliver 100 MU with the chamber at' }));
      wb.toolbar.appendChild(fire(300)); wb.toolbar.appendChild(fire(-300)); wb.toolbar.appendChild(fire(150));
      wb.toolbar.appendChild(h('span', { class: 'sep' }));
      if (mine.length) wb.toolbar.appendChild(U.button({ id: 'rd-clearlog', label: 'Clear the log', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => { day.log = day.log.filter(x => x.beam !== st.beam); draw(); } }));
      const last = mine.length ? mine[mine.length - 1] : null;
      wb.stage.appendChild(h('div', { class: 'chm-meter', id: 'rd-meter', role: 'status', 'aria-live': 'polite' },
        h('div', { class: 'chm-meter-k', text: 'Last reading' }), h('div', { class: 'chm-meter-v', id: 'rd-last', text: last ? (last.v > 0 ? '+' : '−') + fmt.fix(Math.abs(last.m), 3) : '–' }), h('div', { class: 'chm-meter-u', text: last ? 'nC per 100 MU at ' + (last.v > 0 ? '+' : '−') + Math.abs(last.v) + ' V' : 'Deliver 100 MU to take a reading' }),
        h('div', { class: 'chm-meter-n', text: mine.length + ' reading' + (mine.length === 1 ? '' : 's') + ' with the ' + d.name + ' beam' })));
      // tiles: the means you will use
      wb.tiles.appendChild(U.tile({ id: 'rd-tile-p300', label: 'Mean at +300 V', unit: 'nC', value: isFinite(mean(300)) ? fmt.fix(mean(300), 3) : '–', sub: day.log.filter(x => x.beam === st.beam && x.v === 300).length + ' readings' }));
      wb.tiles.appendChild(U.tile({ id: 'rd-tile-n300', label: 'Mean at −300 V', unit: 'nC', value: isFinite(mean(-300)) ? fmt.fix(mean(-300), 3) : '–', sub: day.log.filter(x => x.beam === st.beam && x.v === -300).length + ' readings' }));
      wb.tiles.appendChild(U.tile({ id: 'rd-tile-p150', label: 'Mean at +150 V', unit: 'nC', value: isFinite(mean(150)) ? fmt.fix(mean(150), 3) : '–', sub: day.log.filter(x => x.beam === st.beam && x.v === 150).length + ' readings' }));
      // panels: a line to start with, a prediction, the scan, the log, the worksheet, the protocol as printed
      wb.panels.appendChild(h('div', { class: 'span-all', id: 'rd-try' }, U.callout('tip', h('p', { class: 'small', text: 'Press +300 V, −300 V and +150 V a few times each (the toolbar above the meter). The means are what the worksheet needs.' }), { title: 'Try this' })));
      if (pion.el) wb.panels.appendChild(U.panel('Before you take readings', [pion.el], { id: 'rd-predict-panel', span: 'all' }));
      if (ex.have && pion.locked()) pion.reveal(100 * (ex.pion - 1));
      const rows = [['Depth of maximum', { mv6: '1.5', mv10: '2.4', mv18: '3.3' }[st.beam] + ' cm'], ['%dd(10), open beam', fmt.fix(d.dd10, 1) + '%'], ['PDD at 20 cm ÷ PDD at 10 cm', fmt.fix(d.pdd2010, 3)]];
      if (d.pb && tg()) rows.push(['%dd(10) with 1 mm lead foil at 50 cm', fmt.fix(d.pb, 1) + '%']);
      wb.panels.appendChild(U.panel('Depth-dose scan', [h('p', { class: 'small dim', text: 'Already shifted to the effective point of measurement.' }), h('dl', { class: 'kv' }, rows.map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]))], { id: 'rd-scan' }));
      wb.panels.appendChild(U.panel('Electrometer log', [mine.length ? U.table({ id: 'rd-log', columns: [{ key: 'run', label: 'Run', num: true }, { key: 'bias', label: 'Bias', num: true }, { key: 'mu', label: 'MU', num: true }, { key: 'rd', label: 'Reading', num: true }],
        rows: mine.map((x, i) => ({ run: String(i + 1), bias: (x.v > 0 ? '+' : '−') + Math.abs(x.v) + ' V', mu: '100', rd: (x.v > 0 ? '+' : '−') + fmt.fix(x.m, 3) + ' nC' })) }) : h('p', { class: 'small dim', text: 'No readings yet. Take at least one at each voltage; repeat them and use the means.' })], { id: 'rd-logpanel' }));
      const F = [['ptp', tg() ? 'P TP' : 'k TP', 'Temperature and pressure', 0.0006, 4], ['ppol', tg() ? 'P pol' : 'k pol', 'Polarity, from the ±300 V readings', 0.0008, 4], ['pion', tg() ? 'P ion' : 'k s', 'Recombination, from 300 V and 150 V (pulsed beam)', 0.0008, 4],
        ['M', 'M', 'Fully corrected reading, nC per 100 MU', 0.0015, 3], ['q', tg() ? '%dd(10)x' : 'TPR 20,10', 'Beam quality', tg() ? 0.003 : 0.004, tg() ? 1 : 3], ['kq', 'k Q', 'From the chamber’s table or fit below', 0.0012, 4],
        ['dw', 'D w at 10 cm', 'cGy per MU', 0.003, 4], ['dmax', 'D w at the depth of maximum', 'cGy per MU', 0.003, 4]];
      const sheet = h('div', { class: 'stack' }, h('p', { class: 'small muted', text: 'Work each line out from your own readings and type it in. Check compares it with the value that follows from those readings.' }));
      let all = true;
      for (const f of F) {
        const e = st.entries[f[0]] || {}, inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'ws-' + f[0], autocomplete: 'off', style: 'max-width:130px' });
        inp.value = e.v === undefined ? '' : e.v;
        inp.addEventListener('change', () => { st.entries[f[0]] = { v: inp.value }; save(); });
        const chip = e.ok === true ? U.badge('agrees', 'good') : e.ok === false ? U.badge('check again', 'bad') : null;
        if (e.ok !== true) all = false;
        sheet.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, h('div', { class: 'field', style: 'flex:1;min-width:180px' }, h('label', { 'for': 'ws-' + f[0], html: sub(f[1]) }), h('span', { class: 'small dim', text: f[2] })), inp, h('span', { style: 'min-width:112px' }, chip)));
      }
      sheet.appendChild(h('div', { class: 'row' }, U.button({ id: 'ws-check', label: 'Check', kind: 'primary', icon: 'check', onClick: () => {
        if (!ex.have) { BL.toast('Take a reading at +300 V, −300 V and +150 V first.'); return; }
        for (const f of F) { const inp = BL.$('ws-' + f[0]), v = parseFloat(String(inp.value).replace(',', '.')); st.entries[f[0]] = { v: inp.value, ok: isFinite(v) ? Math.abs(v - ex[f[0]]) <= Math.abs(ex[f[0]]) * f[3] : undefined }; }
        st.checks = (st.checks || 0) + 1;
        const n300 = day.log.filter(x => x.beam === st.beam && x.v === 300).length, nm300 = day.log.filter(x => x.beam === st.beam && x.v === -300).length, e = st.entries;
        if (e.ppol && e.ppol.ok === true) S2.done('chamber-polarity', { stars: stars([true, n300 <= 3 && nm300 <= 3, !!(e.pion && e.pion.ok === true)]), value: ex.ppol, unit: 'polarity correction' });
        if (F.every(f => e[f[0]] && e[f[0]].ok === true)) S2.done('chamber-session', { stars: stars([true, st.checks <= 2, st.checks === 1]), value: ex.dmax, unit: 'cGy per MU at dmax', note: st.checks + ' check' + (st.checks === 1 ? '' : 's') });
        save();
        draw();
      } }), U.button({ id: 'ws-show', label: 'Show the working', icon: 'eye', kind: 'quiet', onClick: () => { if (!ex.have) { BL.toast('Take a reading at +300 V, −300 V and +150 V first.'); return; } st.shown = !st.shown; draw(); } })));
      if (all) sheet.appendChild(U.callout('good', 'Every line agrees. The machine is delivering ' + fmt.fix(ex.dmax, 3) + ' cGy per MU at the depth of maximum; a clinic would now adjust the monitor chamber gain so that this reads 1.000.'));
      wb.panels.appendChild(U.panel('Worksheet', [sheet], { id: 'rd-sheet', span: 'all' }));
      const li = tg() ? ['P<sub>TP</sub> = [(273.2 + T) ÷ 295.2] × [101.33 ÷ P]', 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>) ÷ (2M)|, with signed readings', 'P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) ÷ (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) for a pulsed beam',
        'Below 10 MV, %dd(10)<sub>x</sub> = %dd(10). At 10 MV and above, with the foil at 50 cm: %dd(10)<sub>x</sub> = [0.8905 + 0.00150 %dd(10)<sub>Pb</sub>] × %dd(10)<sub>Pb</sub>', 'k<sub>Q</sub> = 0.9882 + 1.486 × 10<sup>−3</sup> %dd(10)<sub>x</sub> − 2.140 × 10<sup>−5</sup> (%dd(10)<sub>x</sub>)² for this chamber type (addendum, 63% to 86%)', 'D<sub>w</sub> = M k<sub>Q</sub> N<sub>D,w</sub>, with M = M<sub>raw</sub> P<sub>TP</sub> P<sub>ion</sub> P<sub>pol</sub> P<sub>elec</sub>']
        : ['k<sub>TP</sub> = [(273.2 + T) ÷ 293.2] × [101.3 ÷ P]', 'k<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) ÷ (2M)', 'k<sub>s</sub> = 2.337 − 3.636 (M<sub>1</sub>/M<sub>2</sub>) + 2.299 (M<sub>1</sub>/M<sub>2</sub>)² for a pulsed beam with V<sub>1</sub>/V<sub>2</sub> = 2',
          'TPR<sub>20,10</sub> = 1.2661 × PDD<sub>20,10</sub> − 0.0595', 'k<sub>Q</sub> for this chamber type against TPR<sub>20,10</sub>: 0.62 → 0.998, 0.65 → 0.995, 0.68 → 0.993, 0.70 → 0.991, 0.72 → 0.989, 0.74 → 0.986, 0.76 → 0.982, 0.78 → 0.975, 0.80 → 0.969 (interpolate)', 'D<sub>w,Q</sub> = M<sub>Q</sub> N<sub>D,w</sub> k<sub>Q</sub>, with M<sub>Q</sub> = M k<sub>TP</sub> k<sub>s</sub> k<sub>pol</sub> k<sub>elec</sub>'];
      wb.panels.appendChild(U.panel(tg() ? 'TG-51, as printed' : 'TRS-398 (2000 edition), as printed', [h('ul', { class: 'prose small' }, li.map(x => h('li', { html: x }))),
        h('p', { class: 'small dim', text: 'Checked against the protocols on 1 December 2026. The 2024 revision of TRS-398 could not be read and its chamber data may differ. Not for clinical use.' })], { id: 'rd-ref', span: 'all' }));
      if (st.shown && ex.have) wb.panels.appendChild(U.panel('The working, from your readings', [h('dl', { class: 'kv' }, [['Mean reading at +300 V', fmt.fix(mean(300), 3) + ' nC'], ['at −300 V', fmt.fix(mean(-300), 3) + ' nC'], ['at +150 V', fmt.fix(mean(150), 3) + ' nC'], [tg() ? 'P TP' : 'k TP', fmt.fix(ex.ptp, 4)], [tg() ? 'P pol' : 'k pol', fmt.fix(ex.ppol, 4)], [tg() ? 'P ion' : 'k s', fmt.fix(ex.pion, 4)],
        ['M', fmt.fix(ex.M, 3) + ' nC'], [tg() ? '%dd(10)x' : 'TPR 20,10', fmt.fix(ex.q, tg() ? 1 : 3)], ['k Q', fmt.fix(ex.kq, 4)], ['D w at 10 cm', fmt.fix(ex.dw, 4) + ' cGy/MU'], ['D w at the depth of maximum', fmt.fix(ex.dmax, 4) + ' cGy/MU']].map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]))], { id: 'rd-working', span: 'all' }));
    }
    draw();
    return () => {};
  }

  BL.addStyle('chamber', '.chm-meter{padding:26px 18px;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;min-height:180px;justify-content:center}.chm-meter-k{font-family:var(--font-d);text-transform:uppercase;letter-spacing:.12em;font-size:12.5px;color:var(--screen-dim)}' +
    '.chm-meter-v{font-family:var(--font-m);font-variant-numeric:tabular-nums;font-size:clamp(40px,9vw,72px);line-height:1.1;color:var(--lamp);letter-spacing:-.01em}.chm-meter-u,.chm-meter-n{font-family:var(--font-m);font-size:12.5px;color:var(--screen-dim)}');

  BL.addPresets('chamber', [{ id: 'fano', title: 'The Fano test' }, { id: 'slab', title: 'A slab cavity: stopping-power ratio' }, { id: 'farmer', title: 'A Farmer-type chamber, end on' }, { id: 'worksheet', title: 'A reference-dosimetry session' }]);
  let cleanup = null;
  BL.views.chamber = {
    enter(root, arg) {
      const U = BL.ui;
      if (arg === 'fano' || arg === 'slab' || arg === 'farmer') { BL.store.set('cavity', Object.assign({}, BL.store.get('cavity', {}), { kind: arg })); BL.store.set('chamberTab', 'cav'); }
      let tab = arg === 'worksheet' ? 'ref' : BL.store.get('chamberTab', 'cav');
      if (tab !== 'cav' && tab !== 'ref') tab = 'cav';
      const tabs = U.tabs({ id: 'chamber-tab', label: 'Chamber lab pages', items: [['cav', 'Cavities on the bench'], ['ref', 'A reference-dosimetry session']], value: tab, onChange: t => show(t) });
      const wb = U.workbench({ id: 'chamber', eyebrow: 'Ionisation chambers', title: 'From charge in a cavity to dose in water', actions: [tabs], stageTitle: 'Chamber lab', presets: { view: 'chamber', current: arg },
        purpose: 'Why an ionisation chamber measures dose to water, and what it takes to turn its charge into one: a cavity on the Monte Carlo bench, then a reference-dosimetry session with a virtual electrometer.',
        limits: 'The cavity bench uses this program’s own transport, good to about 1% to 2% for thin gaps; its stopping-power ratios are computed here, not taken from a protocol. The session uses an invented chamber, machine and weather, and the protocol equations as printed in TG-51 and TRS-398 (2000 edition); not for clinical use.',
        about: [h('p', { text: 'The cavity tab runs the same Monte Carlo bench as the Bench page, set up as a Fano test, a thin gas slab or a Farmer-type chamber in cross-section; the reading is a ratio of doses with its statistical uncertainty. The session tab simulates the readings a chamber would give at different bias voltages on an invented day, including polarity and recombination effects, and checks your worksheet against the values that follow from your own readings.' })] });
      root.appendChild(wb.root);
      function show(t) {
        if (cleanup) { cleanup(); cleanup = null; }
        tab = t; BL.store.set('chamberTab', t);
        for (const r of [wb.rail, wb.toolbar, wb.stage, wb.tiles, wb.panels]) BL.clear(r);
        cleanup = t === 'cav' ? cavityTab(wb) : refdosTab(wb);
      }
      show(tab);
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } },
  };
})();
