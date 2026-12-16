/* Beamline Lab nuclear medicine lab: the page (src/mods/nm.js). Four tabs, each a workbench: activity measurement (dose calibrator tests and a
 * decay calculator), the gamma camera, SPECT and PET, and radionuclide therapy dosimetry. The calculations are in BL.nm (src/mods/a_nm.js), so
 * that tools/t_nm.mjs and the tutorials in src/content/t_nm.js reproduce every number. SUV and partial volume are on the "MR and PET" page
 * (BL.imaging) and are linked, not repeated; the PET count-rate model is BL.imaging.necr. Tolerances shown are this program's teaching values. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, ui = BL.ui, NM = BL.nm;
  if (!NM) return;
  const NUC = NM.NUC, TEACH = NM.TEACH, CONT = NM.CONT, COLL = NM.COLL, LN2 = Math.LN2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const nucName = k => (NUC[k] ? NUC[k].n : k), EN = () => globalThis.BeamEngine;


  // ====================================================================== the page
  const CSS = `
.nm-tabs{margin:0 0 var(--sp-4,16px)}.nm-tabs .tabs{margin:0}
.nm-note{font-size:var(--t-s);color:var(--ink-2);max-width:78ch}
.nm-note p{margin:6px 0}
.nm-def{font-size:var(--t-s);color:var(--ink-2);margin:4px 0}
.nm-def b{color:var(--ink)}
.nm-own{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.nm-own .nm-who{font-size:var(--t-s);color:var(--ink-2)}
.nm-teach{font-size:var(--t-xs);color:var(--ink-3);margin:2px 0 0}
.nm-mono{font-family:var(--font-m)}
.nm-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.nm-ok{color:var(--good)}.nm-bad{color:var(--bad)}
`;
  const AREA = 'Imaging lab, nuclear medicine';
  const DEF = () => ({
    tab: 'cal',
    cal: { sub: 'const',
      const: { scn: 'stable', noise: 0.4, nuc: 'cs137', A0: 7.4, rate: -0.25, step: 6, nb: 3, warn: 3, act: 5, seed: 1, n: 30, corr: 'none' },
      lin: { method: 'decay', A0: 5000, loss: 0, noise: 0.3, sleeveA: 6000, sleeveLoss: 10, seed: 3, corr: 'tc99m' },
      geo: { nuc: 'tc99m', cont: 'glass', vol: 3, wall: null },
      acc: { age: 3.2, bias: [-0.8, 2.1, 3.0], seed: 7 },
      dec: { nuc: 'tc99m', A0: 740, t: 6, unit: 'h', gen: false, branch: 0.875 } },
    cam: { sub: 'anger',
      anger: { rings: 2, pitch: 7.6, spread: 3.2, pe: 5, E: 140.5, x: 3, y: 1, play: false, seed: 5 },
      spec: { iso: 'tc99m', spr: 0.6, r0: 9.5, cen: 140.5, wid: 20 },
      coll: { key: 'lehr', keV: 140.5, b: 100, ri: 3.8, cc: 3, d: null, t: null, L: null },
      septal: { key: 'lehr', keV: 140.5, th: 20, n: 12000, seed: 5 },
      flood: { counts: 10000, fault: 'none', size: 0.12, lo: 90, hi: 110, seed: 5, ufov: 95, cfov: 75 },
      bars: { fwhm: 5, counts: 500, seed: 3, own: null },
      dead: { tau: 3, model: 'nonpar', n: 100000, seed: 9 } },
    rec: { sub: 'spect',
      spect: { mod: 'spect', view: 40, counts: 3e5, na: 64, orbit: 180, att: false, corr: 'none', alg: 'fbp', filt: 'hann', cut: 0.6, iters: 20, show: 20, seed: 2 },
      pet: { a: 100, ad: 400, sf: 0.3, win: 4, k: 2, seed: 4 },
      tof: { dt: 400, D: 35 },
      qc: { test: 'cor', off: 1.5, err: 10, seed: 3, sensKey: 'lehr', sensWin: 15 } },
    th: { sub: 'mird',
      mird: { A0: 7400, U: 1.2, Te: 60, Tup: 4, ct: 3, sched: 'std', tail: 'fit', seed: 12, vol: 30, nuc: 'lu177' },
      sphere: { nuc: 'lu177', vol: 30, hist: 6000 },
      kase: { A0: 7400, vol: 30, nuc: 'lu177' } },
  });
  const S = DEF();
  let LIVE = null, CUR = null;
  const OWN = {};
  const rm = () => ui.reduced();
  // an animation that runs by itself stops when motion is reduced or paused (the pause button); jobs the person started are not animations
  const paused = () => (ui.motionPaused ? ui.motionPaused() : rm());
  const tx = (t) => h('p', { text: t });
  const sig = (x, n) => (isFinite(x) ? fmt.sig(x, n || 3) : '–');
  const fx = (x, d) => (isFinite(x) ? fmt.fix(x, d) : '–');
  const stateOf = (v, warn, act) => (v > act ? 'bad' : v > warn ? 'warn' : 'good');
  function deepSet(o, p) { for (const k of Object.keys(p)) { if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) && o[k] && typeof o[k] === 'object') deepSet(o[k], p[k]); else o[k] = p[k]; } }

  // ---- missions, predictions and the "try this" line (wave 3). Every call into the mission framework is guarded.
  const mdone = (id, o) => { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o); } catch (e) { /* the framework is optional */ } };
  const mprog = (id, f, note) => { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, clamp(f, 0, 1), note); } catch (e) { /* optional */ } };
  const mstep = (id, i) => { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* optional */ } };
  // What the two reconstruction missions start from, read from the page itself at the first calculation after Start (the page is entered
  // again right after the 'start' event): progress is the share of the way from that start to the goal, so it is 0 at the start.
  const startBase = { spect: null, necr: null };
  if (BL.missions && BL.missions.on) BL.missions.on(ev => { if (ev && ev.type === 'start') { if (ev.id === 'nm-spect-tradeoff') startBase.spect = null; if (ev.id === 'nm-necr-peak') startBase.necr = null; } });
  const MISSIONS = [
    { id: 'nm-fault-finder', section: 'nm', title: 'Diagnose the camera from its flood image', level: 2, roles: ['dimp'], preset: 'cam-flood',
      goal: 'A hidden fault is put into the flood image. Study the picture, the profile and the uniformity numbers, then name the fault in "Your diagnosis". Name it on the first try for three stars.',
      steps: ['Press Mystery fault', 'Look at where the image is dark, bright or striped', 'Choose the fault and check it'], hint: 'A round patch several tube-widths across is a tube; a thin line is the crystal; a smooth tilt or a broad central change is the electronics or the window.',
      learn: 'Each fault leaves its own signature in a flood: a round patch for a tube, a line for a crack, a point for a hot spot, a smooth ramp for a gradient, so the picture, not only the uniformity number, says what to fix.',
      stars: ['Fault named', 'Named in two tries or fewer', 'Named on the first try'] },
    { id: 'nm-f18-timer', section: 'nm', title: 'Time the F-18 dose', level: 1, roles: ['dimp', 'hp'], preset: 'cal-f18',
      goal: 'A vial holds 1100 MBq of F-18. Set the time since calibration so that 370 MBq (within 10 %) remains for the patient.',
      steps: ['Open the F-18 set-up', 'Choose the unit of time', 'Slide the time until the tile reads 370 MBq'], hint: 'F-18 has a half-life of about 110 minutes: how many half-lives take 1100 down to 370?',
      learn: 'Activity falls as 2 to the power of minus t over the half-life, so a dose timed for the patient is a logarithm: the time to fall by a factor f is the half-life times log2 of f.',
      stars: ['Within 10 %', 'Within 3 %', 'Within 1 %'] },
    { id: 'nm-necr-peak', section: 'nm', title: 'Find the PET activity sweet spot', level: 2, roles: ['dimp'], preset: 'rec-pet',
      goal: 'More activity in the field of view does not always give a better image. Set the activity so that it sits within 10 % of the peak of the noise equivalent count rate (the tile "NECR peaks at").',
      steps: ['Move the activity and watch the randoms', 'Bring the activity within 20 % of the NECR peak', 'Park the activity within 10 % of the peak'], hint: 'Randoms grow as the square of the activity, trues only as the activity.',
      learn: 'Trues rise in proportion to the activity but randoms rise as its square, so the noise equivalent count rate peaks and then falls: above the peak the extra injected activity only makes the image noisier.',
      stars: ['Within 20 % of the peak', 'Within 10 %', 'Within 5 %'] },
    { id: 'nm-spect-tradeoff', section: 'nm', title: 'Good lesion, low noise: SPECT', level: 3, roles: ['dimp'], preset: 'rec-fbp',
      goal: 'The reconstruction you start from (filtered back projection, Hann filter at a cut-off of 0.6, 300,000 counts) recovers about 72 % of the small lesion at about 6 % noise. Change the filter cut-off, the method (and its iterations) or the counts so that the small hot lesion recovers at least 82 % of its contrast with the background noise at 10 % or less. Changing only the number of angles or the orbit earns nothing. Then tighten both.',
      steps: ['Change the filter cut-off, the method or iterations, or the counts', 'Reach 82 % recovery with the noise at 10 % or less', 'Tighten both: 86 % recovery at 8 % noise or less'], hint: 'A smoother filter or fewer iterations lower the noise but also the recovery of small lesions; more counts help both.',
      learn: 'Recovery of a small lesion and image noise trade against each other through the filter or the iteration number; at the same noise MLEM usually recovers more than filtered back projection, and only more counts move the whole curve.',
      stars: ['82 % recovery at 10 % noise or less', '86 % recovery at 8 % noise or less', '92 % recovery at 5 % noise or less'] },
  ];
  if (BL.addMission) for (const m of MISSIONS) { try { BL.addMission(m); } catch (e) { /* the framework reports duplicates */ } }
  const TRY = {
    const: 'switch the behaviour to Drift and shorten the days of readings to see the earliest day the trend shows.',
    lin: 'raise the loss at high activity and watch the line bend away from the straight decay.',
    geo: 'choose iodine-125 in a plastic syringe and change the volume: the reading shifts by tens of per cent.',
    acc: 'compare each check source with its certificate and find the one that falls outside the teaching tolerance.',
    dec: 'set the time to one half-life of the nuclide and read the tile: half of the activity is left.',
    anger: 'move the photon across the crystal and watch the tube signals and the estimated position follow it.',
    spec: 'narrow the energy window and watch the scatter fraction and the sensitivity trade off.',
    coll: 'move the source away from the collimator and watch the resolution get worse.',
    septal: 'raise the photon energy to 364 keV and see more photons cross the septa.',
    flood: 'press Mystery fault, study the image and the uniformity numbers, then name the fault.',
    bars: 'blur the camera and find the finest bars you can still see.',
    dead: 'raise the dead time and watch the observed rate fall below the true rate.',
    spect: 'switch from filtered back projection to MLEM and step through the iterations to see lesions emerge and noise grow.',
    pet: 'press Play, then slide the activity up and watch randoms take over from trues.',
    tof: 'shorten the timing resolution and watch the noise gain grow.',
    qc: 'raise the centre of rotation error and watch a point source smear into a ring.',
    mird: 'change the effective half-life and watch the cumulated activity move.',
    sphere: 'change the volume and see how the self-absorbed fraction differs between radiation types.',
    kase: 'change the administered activity and watch the absorbed dose scale with it.',
  };
  function predictGroup(o) {
    if (!ui.predict) return null;
    let p = null;
    try { p = ui.predict({ id: o.id, prompt: o.prompt, unit: o.unit, tolerance: o.tolerance, relative: o.relative !== false, format: o.format || (v => fmt.fix(v, 2)), actual: o.actual }); } catch (e) { p = null; }
    if (!p || !p.el) return null;
    const note = h('p', { class: 'small muted', id: o.id + '-note', 'aria-live': 'polite' });
    const btn = ui.button({ id: o.id + '-check', label: 'Check my prediction', kind: 'quiet', size: 'small', onClick: () => {
      const a = o.actual(); try { p.reveal(a); } catch (e) { /* ignore */ }
      note.textContent = o.explain(a);
    } });
    return ui.group(o.title || 'Predict first', [p.el, btn, note], { id: o.id + '-group' });
  }
  // The mystery flood: a fault chosen at random and hidden until the trainee names it
  const MYS_FAULTS = ['pmt', 'dead', 'crack', 'hot', 'grad', 'drift'], MYS_SIZE = { pmt: 0.18, dead: 0.6, crack: 0.3, hot: 0.3, grad: 0.06, drift: 0.05 };
  const MYS_NOTE = { pmt: 'A tube with a gain error: a round dark or bright patch a few tube-widths across.', dead: 'A dead tube: a larger round dark patch where one tube sees nothing.', crack: 'A cracked crystal: a thin dark line across the image.', hot: 'A contamination spot: a small bright spot.', grad: 'A gradient: counts rising steadily from one side to the other.', drift: 'Peak drift: a broad, smooth fall in the middle as the photopeak slides out of the energy window.' };
  let MYS = null;
  function mysteryStart(fault) {
    const f = fault || MYS_FAULTS[Math.floor(Math.random() * MYS_FAULTS.length)];
    MYS = { fault: f, size: MYS_SIZE[f], tries: 0, solved: false };
    S.tab = 'cam'; S.cam.sub = 'flood'; CUR = null;
    if (LIVE) rebuild();
    return f;
  }
  function mysteryGuess(g) {
    if (!MYS || MYS.solved) return null;
    if (g !== MYS.fault) { MYS.tries++; return false; }
    MYS.solved = true;
    mdone('nm-fault-finder', { stars: MYS.tries === 0 ? 3 : MYS.tries <= 1 ? 2 : 1, value: MYS.tries + 1, unit: MYS.tries ? 'tries' : 'try', note: MYS_NOTE[MYS.fault] });
    return true;
  }

  // The presets: each opens one tab and sub-page with the settings that make the point of the set-up.
  const PRESETS = [
    { id: 'cal-const', tab: 'cal', sub: 'const', title: 'Calibrator: daily constancy, stable', set: { cal: { const: { scn: 'stable' } } } },
    { id: 'cal-drift', tab: 'cal', sub: 'const', title: 'Calibrator: constancy with a slow drift', set: { cal: { const: { scn: 'drift', rate: -0.25 } } } },
    { id: 'cal-lin', tab: 'cal', sub: 'lin', title: 'Calibrator: linearity by decay', set: { cal: { lin: { method: 'decay', loss: 10 } } } },
    { id: 'cal-sleeve', tab: 'cal', sub: 'lin', title: 'Calibrator: linearity with sleeves', set: { cal: { lin: { method: 'sleeve', sleeveLoss: 10 } } } },
    { id: 'cal-geom', tab: 'cal', sub: 'geo', title: 'Calibrator: volume and container', set: { cal: { geo: { nuc: 'i125', cont: 'plastic', vol: 10 } } } },
    { id: 'cal-acc', tab: 'cal', sub: 'acc', title: 'Calibrator: accuracy with check sources', set: {} },
    { id: 'cal-decay', tab: 'cal', sub: 'dec', title: 'Decay calculator and the generator', set: { cal: { dec: { nuc: 'tc99m', t: 6, unit: 'h' } } } },
    { id: 'cal-f18', tab: 'cal', sub: 'dec', title: 'Decay calculator: timing an F-18 dose', set: { cal: { dec: { nuc: 'f18', A0: 1100, t: 0, unit: 'min' } } } },
    { id: 'cam-anger', tab: 'cam', sub: 'anger', title: 'Camera: crystal, tubes and Anger logic', set: {} },
    { id: 'cam-spectrum', tab: 'cam', sub: 'spec', title: 'Camera: spectrum and energy window', set: { cam: { spec: { iso: 'tc99m', cen: 140.5, wid: 20 } } } },
    { id: 'cam-collim', tab: 'cam', sub: 'coll', title: 'Camera: collimators, resolution and sensitivity', set: { cam: { coll: { key: 'lehr' } } } },
    { id: 'cam-septal', tab: 'cam', sub: 'septal', title: 'Camera: septal penetration at 364 keV', set: { cam: { septal: { key: 'lehr', keV: 364, th: 20 } } } },
    { id: 'cam-flood', tab: 'cam', sub: 'flood', title: 'Camera: flood image and uniformity', set: { cam: { flood: { fault: 'pmt' } } } },
    { id: 'cam-bars', tab: 'cam', sub: 'bars', title: 'Camera: bar phantom and resolution', set: {} },
    { id: 'cam-dead', tab: 'cam', sub: 'dead', title: 'Camera: dead time and the two-source method', set: {} },
    { id: 'rec-fbp', tab: 'rec', sub: 'spect', title: 'SPECT: filtered back projection', set: { rec: { spect: { alg: 'fbp', filt: 'hann', cut: 0.6 } } } },
    { id: 'rec-mlem', tab: 'rec', sub: 'spect', title: 'SPECT: MLEM iterations', set: { rec: { spect: { alg: 'mlem', iters: 20, show: 20 } } } },
    { id: 'rec-atten', tab: 'rec', sub: 'spect', title: 'SPECT: attenuation and its correction', set: { rec: { spect: { att: true, orbit: 360, na: 64, corr: 'none', alg: 'fbp' } } } },
    { id: 'rec-pet', tab: 'rec', sub: 'pet', title: 'PET: trues, scatter, randoms and NECR', set: {} },
    { id: 'rec-tof', tab: 'rec', sub: 'tof', title: 'PET: time of flight', set: {} },
    { id: 'rec-qc', tab: 'rec', sub: 'qc', title: 'SPECT QC: centre of rotation', set: { rec: { qc: { test: 'cor', off: 1.5 } } } },
    { id: 'rec-qcuni', tab: 'rec', sub: 'qc', title: 'SPECT QC: uniformity and ring artefacts', set: { rec: { qc: { test: 'uni', err: 10 } } } },
    { id: 'th-mird', tab: 'th', sub: 'mird', title: 'Therapy: time-activity curve and cumulated activity', set: {} },
    { id: 'th-sphere', tab: 'th', sub: 'sphere', title: 'Therapy: absorbed fractions in a sphere', set: { th: { sphere: { nuc: 'i131', vol: 30 } } } },
    { id: 'th-case', tab: 'th', sub: 'kase', title: 'Therapy: a teaching patient example', set: {} },
  ];
  const TABS = [['cal', 'Activity measurement'], ['cam', 'Gamma camera'], ['rec', 'SPECT and PET'], ['th', 'Therapy dosimetry']];

  // ---------------------------------------------------------------- builder: one workbench, with helpers that keep the pages short
  function makeBuilder(tab, sub, title, purpose, limits, about) {
    const wb = ui.workbench({ id: 'nm-' + tab, eyebrow: AREA, title: title, purpose: purpose, stageTitle: title, limits: limits, about: about,
      presets: { view: 'nm', items: PRESETS.filter(p => p.tab === tab).map(p => ({ id: p.id, title: p.title })), current: CUR, title: 'Set-ups' } });
    BL.calmL2.setup(wb, { fold: true, announce: true }); if (TRY[sub]) BL.calmL2.hint(wb, 'nm-try', TRY[sub]);
    const B = { wb: wb, tab: tab, sub: sub, n: 0, upd: () => {}, draw: null, stg: null, cv: null, loops: [] };
    const pid = p => 'nm-' + sub + '-' + p;
    B.id = pid;
    B.rail = (t, kids, o) => { const g = ui.group(t, kids, o); wb.rail.appendChild(g); return g; };
    B.slider = (obj, prop, label, min, max, step, unit, o) => ui.slider(Object.assign({ id: pid(prop), label: label, min: min, max: max, step: step, value: obj[prop], unit: unit, onChange: v => { obj[prop] = v; if (o && o.rebuild) rebuild(); else B.upd(prop); } }, o || {}));
    B.number = (obj, prop, label, unit, o) => ui.number(Object.assign({ id: pid(prop), label: label, unit: unit, value: obj[prop], onChange: v => { obj[prop] = v; B.upd(prop); } }, o || {}));
    B.seg = (obj, prop, label, items, o) => ui.seg(Object.assign({ id: pid(prop), label: label, items: items, value: obj[prop], onChange: v => { obj[prop] = v; if (o && o.rebuild) rebuild(); else B.upd(prop); } }, o || {}));
    B.select = (obj, prop, label, items, o) => ui.select(Object.assign({ id: pid(prop), label: label, items: items, value: obj[prop], onChange: v => { obj[prop] = v; if (o && o.rebuild) rebuild(); else B.upd(prop); } }, o || {}));
    B.toggle = (obj, prop, label, o) => ui.toggle(Object.assign({ id: pid(prop), label: label, value: obj[prop], onChange: v => { obj[prop] = v; if (o && o.rebuild) rebuild(); else B.upd(prop); } }, o || {}));
    B.tile = (id, label, unit, o) => { const t = ui.tile(Object.assign({ id: 'nm-' + sub + '-tile-' + id, label: label, unit: unit || '' }, o || {})); wb.tiles.appendChild(t); return t; };
    B.panel = (title, body, o) => { const p = ui.panel(title, body, Object.assign({ id: 'nm-' + sub + '-panel-' + (++B.n) }, o || {})); wb.panels.appendChild(p); return p; };
    B.chart = (title, id, o) => { o = o || {}; const box = h('div', { id: pid(id + '-box') }), c = new BL.Chart(box, { aspect: o.aspect || 0.5, maxH: o.maxH || 340, minH: o.minH || 210 }); LIVE.charts.push(c); wb.panels.appendChild(ui.panel(title, box, { id: pid(id), span: o.span, help: o.help })); return c; };
    B.table = (id, columns, o) => { const t = ui.table(Object.assign({ id: pid(id), columns: columns, rows: [] }, o || {})); return t; };
    B.canvas = function (o) {
      o = o || {};
      const cv = h('canvas', { id: pid('canvas'), role: 'img', 'aria-label': o.label || 'Picture' });
      wb.stage.appendChild(cv);
      const stg = ui.stage(cv, { aspect: o.aspect || 0.5, minH: o.minH || 230, maxH: o.maxH || 480, world: o.world, yUp: !!o.yUp, pad: o.pad === undefined ? 0 : o.pad, zoom: !!o.zoom, pan: !!o.pan, onPointer: o.onPointer, draw: (c, s) => { if (B.draw) B.draw(c, s); } });
      LIVE.stages.push(stg); B.stg = stg; B.cv = cv; return stg;
    };
    B.alt = t => { if (B.cv) B.cv.setAttribute('aria-label', t); };
    B.tool = btn => { wb.toolbar.appendChild(btn); return btn; };
    B.loop = fn => { LIVE.loops.push(fn); if (!LIVE.raf) startLoop(); };
    B.note = (kids) => h('div', { class: 'nm-note stack' }, kids);
    return B;
  }
  function startLoop() {
    let last = 0;
    const tick = t => {
      if (!LIVE) return;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0.016; last = t;
      for (const f of LIVE.loops) f(dt);
      LIVE.raf = requestAnimationFrame(tick);
    };
    // the pause button: show it for this page, and draw one still frame when motion is paused
    if (ui.animates) ui.animates();
    if (ui.onMotion) LIVE.cleanup.push(ui.onMotion(p => { if (p && LIVE) for (const s of LIVE.stages) { try { s.redraw(); } catch (e) { /* the stage is gone */ } } }));
    LIVE.raf = requestAnimationFrame(tick);
  }
  function stopLive() {
    if (!LIVE) return;
    const L = LIVE; LIVE = null;
    if (L.raf) cancelAnimationFrame(L.raf);
    for (const c of L.charts) { try { c.destroy(); } catch (e) { /* gone */ } }
    for (const s of L.stages) { try { s.destroy(); } catch (e) { /* gone */ } }
    for (const f of L.cleanup) { try { f(); } catch (e) { /* gone */ } }
  }
  const OWN_NOTE = (what) => h('p', { class: 'small muted', text: 'Your ' + what + ' are analysed by exactly the same function as the simulated ones. They stay in this browser tab only, unless you tick "keep on this device" when you load them.' });
  // a block with a "Use my data" button, the name of what is loaded, and a "Clear my data" button
  function ownBlock(B, key, what, openOpts, onLoad) {
    const who = h('span', { class: 'nm-who', id: 'nm-own-' + key + '-who' }), clr = BL.importer.clearButton('nm-' + key, () => { delete OWN[key]; show(); onLoad(null); });
    const open = ui.button({ id: 'nm-own-' + key + '-open', label: 'Use my ' + what, icon: 'download', kind: 'quiet', size: 'small', onClick: () => BL.importer.open(Object.assign({}, openOpts, { onData: res => { OWN[key] = res; BL.importer.remember('nm-' + key, res, res.keep); show(); onLoad(res); } })) });
    function show() { who.textContent = OWN[key] ? 'Showing: ' + OWN[key].name + (OWN[key].fromSample ? ' (a sample made by this program)' : '') : 'Nothing loaded.'; clr.hidden = !OWN[key]; }
    const rec = BL.importer.recall('nm-' + key); if (rec && !OWN[key]) OWN[key] = rec;
    show();
    return h('div', { class: 'stack' }, h('div', { class: 'nm-own' }, open, clr), who, OWN_NOTE(what), BL.importer.privacyNote());
  }

  // ---------------------------------------------------------------- the dose calibrator picture
  function drawChamber(c, st, info) {
    const W = st.w, H = st.h, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), line = BL.css('--screen-line'), s3 = BL.css('--screen-3') || line;
    const cx = Math.round(W * 0.3), top = 26, bot = H - 26, hw = Math.min(88, W * 0.17), wellW = Math.min(30, W * 0.06);
    c.save();
    c.fillStyle = BL.css('--screen-2') || '#111'; c.strokeStyle = line; c.lineWidth = 1.5;
    c.beginPath(); c.rect(cx - hw, top, 2 * hw, bot - top); c.fill(); c.stroke();
    c.fillStyle = ui.mat('detector'); c.globalAlpha = 0.55;
    c.fillRect(cx - hw + 8, top + 8, hw - wellW - 8, bot - top - 16); c.fillRect(cx + wellW, top + 8, hw - wellW - 8, bot - top - 16);
    c.globalAlpha = 1;
    c.fillStyle = BL.css('--screen'); c.fillRect(cx - wellW, top - 1, 2 * wellW, bot - top - 40);
    c.strokeStyle = dim; c.setLineDash([3, 3]); c.strokeRect(cx - wellW, top, 2 * wellW, bot - top - 40); c.setLineDash([]);
    // the source holder and the vial in the well
    const vh = Math.min(84, (bot - top) * 0.34), vw = wellW * 1.5, vy = top + 22;
    c.strokeStyle = ink; c.lineWidth = 1.5; c.strokeRect(cx - vw / 2, vy, vw, vh);
    const fill = clamp(info.fill === undefined ? 0.5 : info.fill, 0.05, 1);
    c.fillStyle = ui.mat('water'); c.fillRect(cx - vw / 2 + 1, vy + vh * (1 - fill), vw - 2, vh * fill - 1);
    if (info.sleeve) { c.strokeStyle = ui.mat('lead'); c.lineWidth = 4; c.strokeRect(cx - vw / 2 - 5, vy - 4, vw + 10, vh + 8); }
    c.strokeStyle = dim; c.lineWidth = 1; c.beginPath(); c.moveTo(cx, top - 14); c.lineTo(cx, vy); c.stroke();
    // photons leaving the vial
    c.strokeStyle = BL.css('--lamp') || '#f4b860'; c.lineWidth = 1.2; c.globalAlpha = info.dim || 0.9;
    for (let k = 0; k < 6; k++) { const a = -0.5 + k * 0.2 + Math.PI / 2 * 0, ang = [-1.2, -0.6, -0.2, 0.2, 0.6, 1.2][k]; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(cx + vw / 2, vy + vh / 2); c.lineTo(cx + hw - 12, vy + vh / 2 + Math.tan(ang) * (hw - wellW) * 0.7); c.stroke(); c.beginPath(); c.moveTo(cx - vw / 2, vy + vh / 2); c.lineTo(cx - hw + 12, vy + vh / 2 + Math.tan(ang) * (hw - wellW) * 0.7); c.stroke(); }
    c.setLineDash([]); c.globalAlpha = 1; c.restore();
    st.text('well-type ionisation chamber', cx, bot + 14 - 2, { size: 11, align: 'center', color: dim, halo: false });
    st.text('source in the well', cx, top - 16 + 3, { size: 11, align: 'center', color: dim, halo: false });
    // the electrometer
    const ex = Math.round(W * 0.58), ew = Math.min(W - ex - 16, 270), ey = top + 6, eh = Math.min(150, H - 2 * top);
    if (ew > 120) {
      c.save(); c.fillStyle = BL.css('--screen-2') || '#111'; c.strokeStyle = line; c.lineWidth = 1.5; c.beginPath(); c.rect(ex, ey, ew, eh); c.fill(); c.stroke(); c.restore();
      st.text(info.title || 'Reading', ex + 12, ey + 22, { size: 12, color: dim, halo: false });
      st.text(info.value === undefined ? '' : info.value, ex + 12, ey + 64, { size: 30, weight: 600, mono: true, halo: false });
      st.text(info.unit || '', ex + 12, ey + 88, { size: 12, color: dim, mono: true, halo: false });
      if (info.l1) st.text(info.l1, ex + 12, ey + 116, { size: 12, color: ink, halo: false });
      if (info.l2) st.text(info.l2, ex + 12, ey + 136, { size: 12, color: dim, halo: false });
      c.save(); c.strokeStyle = dim; c.lineWidth = 1; c.beginPath(); c.moveTo(cx + hw, top + 40); c.bezierCurveTo(cx + hw + 30, top + 40, ex - 20, ey + 40, ex, ey + 40); c.stroke(); c.restore();
    }
  }
  const GIVEN = h('p', { class: 'nm-teach', text: 'Tolerances on this page are this program’s teaching values, not the limits of any protocol: use your own department’s values on the job.' });
  const READ_NOTE = 'Half-lives marked read come from the LNHB recommended-data tables (and TG-43U1 for I-125); every other value is typical and says so.';

  // ====================================================================== tab 1: activity measurement
  function buildCal(body) {
    const sub = S.cal.sub, st = S.cal[sub] || {}, subs = [['const', 'Daily constancy'], ['lin', 'Linearity'], ['geo', 'Geometry'], ['acc', 'Accuracy'], ['dec', 'Decay calculator']];
    const titles = { const: 'Dose calibrator: daily constancy', lin: 'Dose calibrator: linearity', geo: 'Dose calibrator: geometry', acc: 'Dose calibrator: accuracy', dec: 'Radionuclide decay calculator' };
    const purposes = {
      const: 'Read a long-lived reference source every day and watch the reading against its decay-corrected baseline.',
      lin: 'Check that the reading follows the activity over the whole range, by following one source as it decays, or with calibrated lead sleeves.',
      geo: 'See how the volume of the liquid and the container change the reading, and why the effect is large at low photon energy.',
      acc: 'Compare the reading of certified check sources with their decay-corrected certificate activity.',
      dec: 'Decay, time to a given activity and decay correction, with the half-lives labelled read or typical.' };
    const limits = 'The calibrator is a model: a response with a gain error, an optional loss at high activity, and noise. The geometry model treats the liquid as a sphere and the vial wall as a flat layer; real chambers have shapes, positions and dial settings that this does not include. ' + READ_NOTE;
    const about = [tx('Constancy follows the same reference source every day. The expected reading is the baseline (the mean of the first readings, each corrected to day zero) multiplied by the decay factor 2^(-t / T1/2); the deviation is the reading over the expected value, minus one.'),
      tx('Linearity asks whether the reading is proportional to the activity. The decay method follows one short-lived source: ln(reading) against time should be a straight line of slope minus ln 2 over the half-life. This page fits that line to the readings below one fifth of the largest, where the instrument is taken to be linear, and reports the departure of every reading from it. The sleeve method calibrates a set of nested lead sleeves at low activity and reads the same source through them at high activity.'),
      tx('Geometry: the liquid is taken as a sphere of equal volume. For a uniform source the mean distance a photon travels to leave a sphere of radius R is 3R/4 (the mean chord is 4R/3, and the mean exit distance is E[c^2] / 2E[c] = 3R/4 for the chord distribution of a sphere), so the self-absorption factor is exp(-mu 3R/4), with mu the linear attenuation coefficient of water from the program’s engine tables.'),
      tx('The reference for the geometry page is 3 mL in a glass vial. Glass is approximated by aluminium scaled to 2.5 g/cm3; the syringe wall is plastic.')];
    const B = makeBuilder('cal', sub, titles[sub], purposes[sub], limits, about);
    body.appendChild(B.wb.root);
    B.wb.rail.appendChild(ui.group('Page', [ui.seg({ id: 'nm-cal-sub', items: subs, value: sub, size: 'small', block: true, onChange: v => { S.cal.sub = v; rebuild(); } })]));
    ({ const: calConst, lin: calLin, geo: calGeo, acc: calAcc, dec: calDec })[sub](B, st);
  }

  function lineSeries(name, color, pts, o) { return Object.assign({ name: name, color: color, pts: pts }, o || {}); }
  const tolLines = (days, warn, act) => { const x0 = days[0], x1 = days[days.length - 1]; return [lineSeries('Action level', '--ink-3', [[x0, act], [x1, act]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[x0, -act], [x1, -act]], { dash: [6, 4], width: 1.2 })]; };

  function calConst(B, s) {
    const hlOf = k => NUC[k].hl;
    B.rail('Reference source', [
      B.select(s, 'nuc', 'Reference nuclide', [['cs137', 'Cs-137 (half-life read)'], ['co60', 'Co-60 (half-life read)'], ['ba133', 'Ba-133 (half-life typical)'], ['co57', 'Co-57 (half-life typical)']]),
      B.slider(s, 'A0', 'Activity on day 0', 0.5, 40, 0.1, 'MBq', { help: 'The true activity of the reference source on the first day. Constancy does not need it to be known: only that the same source is read every day.' }),
      B.slider(s, 'n', 'Days of readings', 10, 60, 1, 'd')]);
    B.rail('What the instrument does', [
      B.seg(s, 'scn', 'Behaviour', [['stable', 'Stable'], ['drift', 'Drift'], ['step', 'Step'], ['outlier', 'One-day fault'], ['noisy', 'Noisy']]),
      B.slider(s, 'noise', 'Reading repeatability (1 s.d.)', 0.05, 3, 0.05, '%'),
      B.slider(s, 'rate', 'Drift of the gain', -1, 1, 0.05, '% per day'),
      B.slider(s, 'step', 'Step or fault size', -15, 15, 0.5, '%')]);
    B.rail('Analysis', [B.slider(s, 'nb', 'Readings in the baseline', 1, 10, 1, ''), B.number(s, 'warn', 'Warning level', '%', { min: 0.1, max: 20, step: 0.5 }), B.number(s, 'act', 'Action level', '%', { min: 0.1, max: 30, step: 0.5 }), GIVEN], { collapsible: true, open: false });
    const ownEl = ownBlock(B, 'const', 'readings', { accept: ['table'], title: 'Your reference-source readings', help: 'A table with one row per reading: the day (or the hour) and the reading in MBq. For a reference source that decays, choose the nuclide below the chart so the baseline is decay-corrected.',
      columns: [{ id: 't', label: 'Time', units: [['d', 1], ['h', 1 / 24], ['min', 1 / 1440]], match: /day|time|date|hour/i, index: 0 }, { id: 'm', label: 'Reading', units: [['MBq', 1], ['kBq', 1e-3], ['GBq', 1e3], ['mCi', 37], ['uCi', 0.037]], match: /read|activity|MBq|value|mci/i, index: 1 }],
      sample: () => { const sr = NM.constancySeries({ n: 24, A0: 7.4, hl: NUC.cs137.hl, scn: 'drift', rate: -0.0022 }, 77), rows = sr.days.map((d, i) => [d, +sr.readings[i].toFixed(4)]); return { kind: 'table', fromSample: true, name: 'Sample: 24 daily readings of a Cs-137 source', columns: [{ name: 'Day', unit: 'd' }, { name: 'Reading', unit: 'MBq' }], rows: rows, meta: { format: 'text', delimiter: 'comma', header: true } }; } },
      () => B.upd());
    B.rail('My own data', [ownEl, B.select(s, 'corr', 'Decay-correct my readings for', [['none', 'Nothing (long-lived source)'], ['cs137', 'Cs-137'], ['co57', 'Co-57'], ['ba133', 'Ba-133'], ['co60', 'Co-60'], ['tc99m', 'Tc-99m']])], { collapsible: true, open: false });
    B.canvas({ label: 'A dose calibrator and its reading', aspect: 0.42 });
    const t = { max: B.tile('max', 'Largest deviation', '%', { help: 'The largest absolute value of 100 (reading / expected - 1) over the series.' }), na: B.tile('na', 'Days beyond the action level', 'd'), tr: B.tile('tr', 'Trend', '% per day'), vd: B.tile('vd', 'Verdict', '') };
    const ch = B.chart('Deviation from the decay-corrected baseline', 'chart', { aspect: 0.45 });
    const tbl = B.table('tbl', [{ key: 'd', label: 'Day', num: true }, { key: 'm', label: 'Reading (MBq)', num: true }, { key: 'e', label: 'Expected (MBq)', num: true }, { key: 'v', label: 'Deviation (%)', num: true }], { dense: true });
    B.panel('Readings', tbl, { id: B.id('readings') });
    B.panel('What a failed constancy test means', B.note([tx('A step or a drift in the deviation, with the source unchanged, is the instrument: electronics, a contaminated well liner or a changed liner position. A single outlier is more often a mistake in the set-up of that day. The first thing to do when a reading is outside the action level is to repeat it with the source in the same holder, then with a second source.'), GIVEN]));
    let last = null;
    B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
    B.upd = () => {
      const hl = hlOf(s.nuc), sr = NM.constancySeries({ n: s.n, A0: s.A0, hl: hl, scn: s.scn === 'noisy' ? 'stable' : s.scn, rate: s.rate / 100, step: s.step / 100, stepDay: Math.round(s.n * 0.4), noise: s.scn === 'noisy' ? Math.max(s.noise, 2) / 100 : s.noise / 100 }, s.seed);
      const an = NM.constancyAnalysis(sr.days, sr.readings, { hlH: hl, nb: s.nb, warn: s.warn, act: s.act });
      const own = OWN.const && OWN.const.map && OWN.const.map.t ? OWN.const : null;
      let oa = null;
      if (own) oa = NM.constancyAnalysis(own.map.t.values, own.map.m.values, { hlH: s.corr === 'none' ? 0 : NUC[s.corr].hl, nb: s.nb, warn: s.warn, act: s.act });
      const shown = oa || an;
      t.max.update({ value: shown.max, state: stateOf(shown.max, s.warn, s.act), sub: (oa ? 'your readings' : 'simulated') + ', warning ' + s.warn + ' %, action ' + s.act + ' %' });
      t.na.update({ value: shown.nAction, state: shown.nAction ? 'bad' : 'good', sub: shown.nWarn ? shown.nWarn + ' more between warning and action' : 'none between warning and action' });
      t.tr.update({ value: +shown.slope.toFixed(3), sub: '± ' + sig(shown.slopeErr, 2) + ' (1 s.e.)', state: shown.trend ? 'warn' : 'good' });
      t.vd.update({ value: shown.nAction ? 'Fail' : shown.trend ? 'Trend' : shown.nWarn ? 'Warning' : 'Pass', state: shown.nAction ? 'bad' : shown.trend || shown.nWarn ? 'warn' : 'good', sub: shown.trend ? 'a trend that will reach the action level' : '' });
      const series = [lineSeries('Simulated source', '--s1', an.dev.map((v, i) => [sr.days[i], v]), { markers: 'circle', width: 1.5 })];
      if (oa) series.push(lineSeries('Your readings', '--s2', oa.dev.map((v, i) => [own.map.t.values[i], v]), { markers: 'diamond', dash: [5, 3], width: 1.5 }));
      const all = shown === oa ? own.map.t.values : sr.days;
      series.push.apply(series, tolLines(all, s.warn, s.act));
      ch.set({ x: { label: 'Day', unit: 'd' }, y: { label: 'Deviation from baseline', unit: '%', min: Math.min(-s.act * 1.3, ...series[0].pts.map(p => p[1])) , max: Math.max(s.act * 1.3, ...series[0].pts.map(p => p[1])) }, series: series, label: 'Constancy deviation against day, with action levels' });
      tbl.setRows(shown.dev.map((v, i) => ({ d: fx(shown === oa ? own.map.t.values[i] : sr.days[i], 1), m: sig(shown === oa ? own.map.m.values[i] : sr.readings[i], 4), e: sig(shown.expected[i], 4), v: (v >= 0 ? '+' : '') + fx(v, 2) })).slice(0, 60));
      const li = shown.n - 1;
      last = { title: 'Reading, day ' + fx(shown === oa ? own.map.t.values[li] : sr.days[li], 1), value: sig(shown === oa ? own.map.m.values[li] : sr.readings[li], 4), unit: 'MBq', l1: 'Expected ' + sig(shown.expected[li], 4) + ' MBq', l2: (shown.dev[li] >= 0 ? '+' : '') + fx(shown.dev[li], 2) + ' % from the baseline', fill: 0.45 };
      B.alt('A dose calibrator showing ' + last.value + ' megabecquerel, ' + fx(shown.dev[li], 2) + ' percent from baseline');
      B.stg.redraw();
    };
    B.upd();
  }

  function calLin(B, s) {
    const tc = NUC.tc99m;
    B.rail('Method', [B.seg(s, 'method', 'Method', [['decay', 'Decay'], ['sleeve', 'Shielded sleeves']], { rebuild: true })]);
    if (s.method === 'decay') {
      B.rail('Source and instrument', [
        B.slider(s, 'A0', 'Highest activity (Tc-99m)', 500, 20000, 100, 'MBq', { log: true }),
        B.slider(s, 'loss', 'Non-linearity: loss at the highest reading', 0, 25, 0.5, '%', { help: 'The instrument reads A / (1 + A / A_s), a response that saturates. This sets A_s so that the highest reading is this far below the true value.' }),
        B.slider(s, 'noise', 'Reading repeatability (1 s.d.)', 0.05, 2, 0.05, '%')]);
      const ownEl = ownBlock(B, 'lin', 'readings', { accept: ['table'], title: 'Your decay-method readings', help: 'A table of the time since the first reading and the reading of one decaying source, in MBq (or mCi). The half-life below is used to compare the fitted value with the nominal one.',
        columns: [{ id: 't', label: 'Time', units: [['h', 1], ['d', 24], ['min', 1 / 60]], match: /time|hour|day/i, index: 0 }, { id: 'm', label: 'Reading', units: [['MBq', 1], ['kBq', 1e-3], ['GBq', 1e3], ['mCi', 37], ['uCi', 0.037]], match: /read|activity|MBq|value|mci/i, index: 1 }],
        sample: () => { const sr = NM.linearitySeries({ A0: 5000, hl: tc.hl, sat: 40000 }, 17); return { kind: 'table', fromSample: true, name: 'Sample: Tc-99m decay run, 11 readings', columns: [{ name: 'Time', unit: 'h' }, { name: 'Reading', unit: 'MBq' }], rows: sr.t.map((x, i) => [x, +sr.M[i].toFixed(3)]), meta: { format: 'text', delimiter: 'comma', header: true } }; } }, () => B.upd());
      B.rail('My own data', [ownEl, B.select(s, 'corr', 'Nuclide of my readings', [['tc99m', 'Tc-99m'], ['f18', 'F-18'], ['i131', 'I-131'], ['ga68', 'Ga-68'], ['in111', 'In-111'], ['lu177', 'Lu-177']])], { collapsible: true, open: false });
      B.canvas({ label: 'A dose calibrator and its reading', aspect: 0.42 });
      const t = { hl: B.tile('hl', 'Fitted half-life', 'h', { help: 'From the straight-line fit of ln(reading) against time over the low-activity readings.' }), max: B.tile('max', 'Largest departure from linearity', '%'), at: B.tile('at', 'At a reading of', 'MBq'), vd: B.tile('vd', 'Verdict', '') };
      const c1 = B.chart('Readings and the fitted decay line', 'chart1', { aspect: 0.5 }), c2 = B.chart('Departure from the fitted line, against the reading', 'chart2', { aspect: 0.5 });
      B.panel('Method and limits', B.note([tx('The fit uses the readings at or below one fifth of the largest reading. The line is then extended to the highest readings: a departure there is the instrument saturating, not the source decaying differently. A run that starts at the highest activity the department uses and ends after about four half-lives covers the whole range.'), GIVEN]));
      let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
      B.upd = () => {
        const As = s.loss > 0 ? s.A0 * (1 - s.loss / 100) / (s.loss / 100) : 0, sr = NM.linearitySeries({ A0: s.A0, hl: tc.hl, sat: As, noise: s.noise / 100 }, s.seed);
        let t_ = sr.t, M = sr.M, who = 'simulated', hlN = tc.hl;
        const own = OWN.lin && OWN.lin.map && OWN.lin.map.t ? OWN.lin : null;
        if (own) { t_ = own.map.t.values; M = own.map.m.values; who = 'your readings'; hlN = NUC[s.corr].hl; }
        const an = NM.linearityAnalysis(t_, M, { hlH: hlN, act: TEACH.linAct });
        t.hl.update({ value: an.hlFit, sub: 'nominal ' + sig(hlN, 5) + ' h (' + (NUC[own ? s.corr : 'tc99m'].read ? 'read' : 'typical') + '); ' + (an.hlDiff === null ? '' : (an.hlDiff >= 0 ? '+' : '') + fx(an.hlDiff, 2) + ' %'), state: an.hlDiff !== null && Math.abs(an.hlDiff) > 1 ? 'warn' : 'good' });
        t.max.update({ value: an.max, state: stateOf(an.max, TEACH.linAct * 0.6, TEACH.linAct), sub: who + '; teaching action level ±' + TEACH.linAct + ' %' });
        t.at.update({ value: an.at >= 0 ? M[an.at] : NaN, sub: 'at ' + (an.at >= 0 ? fx(t_[an.at], 1) : '–') + ' h' });
        t.vd.update({ value: an.max > TEACH.linAct ? 'Fail' : 'Pass', state: an.max > TEACH.linAct ? 'bad' : 'good' });
        c1.set({ x: { label: 'Time', unit: 'h' }, y: { label: 'Reading', unit: 'MBq', log: true, min: Math.min.apply(null, M.filter(v => v > 0)) * 0.7, max: Math.max.apply(null, M) * 1.4 }, series: [lineSeries('Reading', '--s1', t_.map((x, i) => [x, M[i]]), { markers: 'circle', type: 'line', width: 0.5 }), lineSeries('Fitted decay line', '--s2', t_.map((x, i) => [x, an.line[i]]), { dash: [6, 4] })], label: 'Readings against time on a log axis with the fitted decay line' });
        const pts = t_.map((x, i) => [M[i], an.dev[i]]).filter(p => isFinite(p[1])).sort((a, b) => a[0] - b[0]);
        c2.set({ x: { label: 'Reading', unit: 'MBq', log: true }, y: { label: 'Departure from the line', unit: '%', min: -Math.max(15, an.max * 1.2), max: Math.max(15, an.max * 1.2) }, series: [lineSeries('Departure', '--s1', pts, { markers: 'circle' }), lineSeries('Action level', '--ink-3', [[pts[0][0], TEACH.linAct], [pts[pts.length - 1][0], TEACH.linAct]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[pts[0][0], -TEACH.linAct], [pts[pts.length - 1][0], -TEACH.linAct]], { dash: [6, 4], width: 1.2 })], label: 'Departure from the fitted line against the reading' });
        last = { title: 'Highest reading', value: sig(Math.max.apply(null, M), 4), unit: 'MBq', l1: 'Fitted half-life ' + sig(an.hlFit, 4) + ' h', l2: 'Largest departure ' + fx(an.max, 1) + ' %', fill: 0.7 }; B.alt('A dose calibrator showing the highest reading, ' + last.value + ' megabecquerel'); B.stg.redraw();
      };
    } else {
      B.rail('Source and instrument', [B.slider(s, 'sleeveA', 'Activity in the high run', 500, 20000, 100, 'MBq', { log: true }), B.slider(s, 'sleeveLoss', 'Non-linearity: loss at the highest reading', 0, 25, 0.5, '%')]);
      B.canvas({ label: 'A dose calibrator with a lead sleeve around the vial', aspect: 0.42 });
      const t = { max: B.tile('max', 'Largest departure from linearity', '%'), vd: B.tile('vd', 'Verdict', ''), f: B.tile('f', 'Most attenuating sleeve passes', '', { sub: 'of the unshielded reading' }) };
      const tbl = B.table('tbl', [{ key: 'k', label: 'Sleeve' }, { key: 'f', label: 'Factor found at low activity', num: true }, { key: 'a', label: 'Activity equivalent (MBq)', num: true }, { key: 'm', label: 'High-run reading (MBq)', num: true }, { key: 'd', label: 'Departure (%)', num: true }], { dense: true });
      B.panel('Sleeves, factors and the departure from linearity', tbl, { span: 'all' });
      const ch = B.chart('Departure from linearity against the activity equivalent', 'chart', { aspect: 0.5 });
      B.panel('Method', B.note([tx('A low-activity source (here 200 MBq, on the linear part of the response) is read with no sleeve and with each nested sleeve; each reading over the unshielded one is that sleeve’s factor. The same source at a high activity is then read the same way. A sleeve of factor f makes the instrument see only f times the activity, so a reading through it that is not f times the unshielded reading shows the response is not linear between those two activities.'), GIVEN]));
      let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading', sleeve: true });
      B.upd = () => {
        const As = s.sleeveLoss > 0 ? s.sleeveA * (1 - s.sleeveLoss / 100) / (s.sleeveLoss / 100) : 0, rows = NM.sleeveRun({ A: s.sleeveA, low: 200, sat: As }, s.seed);
        const mx = Math.max.apply(null, rows.map(r => Math.abs(r.dev)));
        t.max.update({ value: mx, state: stateOf(mx, TEACH.linAct * 0.6, TEACH.linAct), sub: 'teaching action level ±' + TEACH.linAct + ' %' }); t.vd.update({ value: mx > TEACH.linAct ? 'Fail' : 'Pass', state: mx > TEACH.linAct ? 'bad' : 'good' }); t.f.update({ value: rows[rows.length - 1].f });
        tbl.setRows(rows.map(r => ({ k: r.k === 0 ? 'None' : 'Sleeve ' + r.k, f: fx(r.f, 3), a: sig(r.A, 4), m: sig(r.reading, 4), d: (r.dev >= 0 ? '+' : '') + fx(r.dev, 2) })));
        ch.set({ x: { label: 'Activity equivalent', unit: 'MBq', log: true }, y: { label: 'Departure from linearity', unit: '%', min: -Math.max(15, mx * 1.2), max: Math.max(15, mx * 1.2) }, series: [lineSeries('Departure', '--s1', rows.map(r => [r.A, r.dev]).sort((a, b) => a[0] - b[0]), { markers: 'circle' }), lineSeries('Action level', '--ink-3', [[rows[rows.length - 1].A, TEACH.linAct], [rows[0].A, TEACH.linAct]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[rows[rows.length - 1].A, -TEACH.linAct], [rows[0].A, -TEACH.linAct]], { dash: [6, 4], width: 1.2 })], label: 'Departure from linearity against activity equivalent' });
        last = { title: 'Unshielded reading', value: sig(rows[0].reading, 4), unit: 'MBq', l1: 'Sleeves: ' + (rows.length - 1), l2: 'Largest departure ' + fx(mx, 1) + ' %', fill: 0.7, sleeve: true }; B.alt('A dose calibrator reading ' + last.value + ' megabecquerel with a lead sleeve'); B.stg.redraw();
      };
    }
    B.upd();
  }

  function calGeo(B, s) {
    const keys = ['tc99m', 'f18', 'i131', 'i125', 'in111', 'lu177', 'ga67', 'tl201', 'i123'];
    B.rail('Source', [B.select(s, 'nuc', 'Nuclide (photon energy used)', keys.map(k => [k, NUC[k].n + ', ' + fx(NUC[k].E, 0) + ' keV' + (NUC[k].eRead ? '' : ' (typical)')])), B.slider(s, 'vol', 'Volume of liquid', 0.5, 30, 0.1, 'mL'), B.select(s, 'cont', 'Container', Object.keys(CONT).map(k => [k, CONT[k].n]))]);
    B.canvas({ label: 'A dose calibrator with a vial in the well', aspect: 0.42 });
    const t = { rel: B.tile('rel', 'Response relative to 3 mL in glass', '%', { help: 'The ratio of the reading for this volume and container to the reading of the same activity in 3 mL in the glass vial the calibration refers to.' }), cont: B.tile('cont', 'From the container alone', '%'), vol: B.tile('vol', 'From the volume alone', '%'), vd: B.tile('vd', 'Needs a correction factor?', '') };
    const c1 = B.chart('Response against volume, three containers', 'chart1', { aspect: 0.5 }), c2 = B.chart('Response against photon energy, for this volume and container', 'chart2', { aspect: 0.5 });
    B.panel('What to do about it', B.note([tx('A calibrator is set for the nuclide, and its setting assumes a geometry. When the volume or the container differs from the reference, the reading is wrong by the factor read from the first chart. Where the effect exceeds the department’s limit, a correction factor measured for that geometry (a dilution series for volume, and a series of containers) is applied, or the activity is transferred to the reference geometry. The effect is small at 140 keV and large at 28 keV, because the attenuation coefficient of water and glass rises steeply as the energy falls.'), tx('The numbers come from a first-order model with the engine’s attenuation data: they show the size and direction of the effects, and a real chamber must be measured.'), GIVEN]));
    let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
    B.upd = () => {
      const E = NUC[s.nuc].E, rel = NM.geomRelative(E, s.vol, s.cont), relC = NM.geomRelative(E, 3, s.cont), relV = NM.geomRelative(E, s.vol, 'glass');
      const lim = 100 - TEACH.geoAct;
      t.rel.update({ value: 100 * rel, sub: NUC[s.nuc].n + ' at ' + fx(E, 1) + ' keV', state: Math.abs(100 * rel - 100) > TEACH.geoAct ? 'bad' : Math.abs(100 * rel - 100) > TEACH.geoAct / 2 ? 'warn' : 'good' });
      t.cont.update({ value: 100 * relC, sub: 'at 3 mL' }); t.vol.update({ value: 100 * relV, sub: 'in the glass vial' });
      t.vd.update({ value: Math.abs(100 * rel - 100) > TEACH.geoAct ? 'Yes' : 'No', state: Math.abs(100 * rel - 100) > TEACH.geoAct ? 'bad' : 'good', sub: 'beyond ±' + TEACH.geoAct + ' % (teaching value)' });
      const vs = []; for (let v = 0.5; v <= 30.01; v += 0.5) vs.push(v);
      c1.set({ x: { label: 'Volume', unit: 'mL' }, y: { label: 'Response relative to 3 mL in glass', unit: '%', min: Math.min(60, 100 * Math.min(rel, NM.geomRelative(E, 30, 'thick')) - 3), max: 112 }, series: Object.keys(CONT).map((k, i) => lineSeries(CONT[k].n, ['--s1', '--s2', '--s3'][i], vs.map(v => [v, 100 * NM.geomRelative(E, v, k)]), i === 2 ? { dash: [5, 3] } : {})), marks: [{ x: s.vol, label: fx(s.vol, 1) + ' mL' }], label: 'Response against volume for three containers' });
      const es = []; for (let e = 20; e <= 700; e *= 1.05) es.push(e);
      c2.set({ x: { label: 'Photon energy', unit: 'keV', log: true }, y: { label: 'Response relative to 3 mL in glass', unit: '%', min: 40, max: 130 }, series: [lineSeries(fx(s.vol, 1) + ' mL, ' + CONT[s.cont].n, '--s1', es.map(e => [e, 100 * NM.geomRelative(e, s.vol, s.cont)])), lineSeries('30 mL, glass', '--s2', es.map(e => [e, 100 * NM.geomRelative(e, 30, 'glass')]), { dash: [5, 3] })], marks: [{ x: E, label: NUC[s.nuc].n }], label: 'Response against photon energy' });
      last = { title: 'Reading relative to the reference', value: fx(100 * rel, 1), unit: '%', l1: NUC[s.nuc].n + ', ' + fx(s.vol, 1) + ' mL', l2: CONT[s.cont].n, fill: clamp(s.vol / 30, 0.08, 1) }; B.alt('A vial of ' + fx(s.vol, 1) + ' millilitres in a calibrator, response ' + fx(100 * rel, 1) + ' percent of the reference'); B.stg.redraw();
    };
    B.upd();
  }

  function calAcc(B, s) {
    const SRC = [{ k: 'cs137', A: 7.4 }, { k: 'co57', A: 3.7 }, { k: 'ba133', A: 3.0 }];
    B.rail('Check sources', [B.slider(s, 'age', 'Time since the certificate date', 0.1, 10, 0.1, 'a', { help: 'The certificate gives the activity on one date. The expected value is that activity decayed to today.' })]);
    B.rail('Setting error of the calibrator for each nuclide', SRC.map((x, i) => ui.slider({ id: B.id('bias' + i), label: NUC[x.k].n + ' reads', min: -10, max: 10, step: 0.1, value: s.bias[i], unit: '%', onChange: v => { s.bias[i] = v; B.upd(); } })));
    B.canvas({ label: 'A dose calibrator and its reading', aspect: 0.42 });
    const t = { max: B.tile('max', 'Largest deviation', '%'), vd: B.tile('vd', 'Verdict', '') };
    const ch = B.chart('Deviation of the reading from the decay-corrected certificate activity', 'chart', { aspect: 0.45 });
    const tbl = B.table('tbl', [{ key: 'n', label: 'Source' }, { key: 'c', label: 'Certificate (MBq)', num: true }, { key: 'e', label: 'Expected today (MBq)', num: true }, { key: 'm', label: 'Reading (MBq)', num: true }, { key: 'd', label: 'Deviation (%)', num: true }, { key: 's', label: 'Result' }], { dense: true });
    B.panel('Check sources', tbl, { span: 'all' });
    B.panel('About accuracy testing', B.note([tx('A calibrator is accurate when it reads a source of known activity correctly at the energies it will be used for, so the check set spans low, medium and high energy. A reading that is wrong by the same percentage for every source points to the electronics; a wrong reading for one nuclide only points to its setting. Co-57 and Ba-133 half-lives here are typical values, not read.'), tx('The certificate activities are made up for this page, a few MBq each. ' + READ_NOTE), GIVEN]));
    let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
    B.upd = () => {
      const rows = NM.accuracyRun(SRC.map((x, i) => ({ k: x.k, A: x.A, bias: s.bias[i] / 100 })), s.age, s.seed);
      const mx = Math.max.apply(null, rows.map(r => Math.abs(r.dev)));
      t.max.update({ value: mx, state: stateOf(mx, TEACH.accAct * 0.6, TEACH.accAct), sub: 'teaching action level ±' + TEACH.accAct + ' %' }); t.vd.update({ value: mx > TEACH.accAct ? 'Fail' : 'Pass', state: mx > TEACH.accAct ? 'bad' : 'good' });
      tbl.setRows(rows.map(r => ({ n: nucName(r.k), c: fx(r.cert, 2), e: sig(r.expected, 4), m: sig(r.measured, 4), d: (r.dev >= 0 ? '+' : '') + fx(r.dev, 2), s: Math.abs(r.dev) > TEACH.accAct ? 'Fail' : 'Pass' })));
      ch.set({ x: { label: 'Source (1 Cs-137, 2 Co-57, 3 Ba-133)', min: 0.4, max: 3.6 }, y: { label: 'Deviation', unit: '%', min: -Math.max(12, mx * 1.3), max: Math.max(12, mx * 1.3) }, series: [lineSeries('Deviation', '--s1', rows.map((r, i) => [i + 1, r.dev]), { type: 'bars' }), lineSeries('Action level', '--ink-3', [[0.4, TEACH.accAct], [3.6, TEACH.accAct]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[0.4, -TEACH.accAct], [3.6, -TEACH.accAct]], { dash: [6, 4], width: 1.2 })], label: 'Deviation of three check sources' });
      last = { title: 'Largest deviation', value: (rows[0].dev >= 0 ? '+' : '') + fx(rows[0].dev, 2), unit: '% (Cs-137)', l1: 'Co-57 ' + fx(rows[1].dev, 2) + ' %', l2: 'Ba-133 ' + fx(rows[2].dev, 2) + ' %', fill: 0.3 }; B.alt('A dose calibrator, Cs-137 reading ' + fx(rows[0].dev, 2) + ' percent from expected'); B.stg.redraw();
    };
    B.upd();
  }

  function calDec(B, s) {
    const keys = Object.keys(NUC);
    B.rail('Nuclide and time', [B.select(s, 'nuc', 'Nuclide', keys.map(k => [k, NUC[k].n + (NUC[k].read ? '' : ' (typical)')])), B.slider(s, 'A0', 'Activity at time zero', 1, 20000, 1, 'MBq', { log: true }), B.slider(s, 't', 'Time since then', 0, 240, 0.5, '', { help: 'Set the unit below.' }), B.seg(s, 'unit', 'Unit of time', [['min', 'min'], ['h', 'h'], ['d', 'd']], { size: 'small' })]);
    B.rail('Generator', [B.toggle(s, 'gen', 'Show a Mo-99 / Tc-99m generator'), B.slider(s, 'branch', 'Branching to Tc-99m (typical)', 0.5, 1, 0.005, '', { help: 'The share of Mo-99 decays that reach the metastable state of Tc-99m. 0.875 is a typical value, not read for this program.' })], { collapsible: true, open: false });
    const pgD = predictGroup({ id: 'nm-pr-decay', title: 'Predict first', prompt: 'How much activity (MBq) is left after four half-lives of the nuclide chosen, starting from the activity set?', unit: 'MBq', tolerance: 0.15, format: v => sig(v, 3),
      actual: () => s.A0 * NM.decayFactor(4 * NUC[s.nuc].hl, NUC[s.nuc].hl),
      explain: a => 'The model: ' + sig(a, 3) + ' MBq, one sixteenth of the start. Each half-life halves what is left, so four of them leave (1/2)^4 = 1/16, whatever the nuclide.' });
    if (pgD) B.wb.rail.appendChild(pgD);
    B.canvas({ label: 'A decaying source', aspect: 0.42 });
    const t = { A: B.tile('A', 'Activity now', 'MBq'), f: B.tile('f', 'Fraction remaining', '%'), lam: B.tile('lam', 'Decay constant', '1/h'), tm: B.tile('tm', 'Mean life', 'h') };
    const ch = B.chart('Activity against time', 'chart', { aspect: 0.5 });
    const tbl = B.table('tbl', [{ key: 'n', label: 'Nuclide' }, { key: 'h', label: 'Half-life', num: true }, { key: 's', label: 'Source' }], { dense: true });
    B.panel('Half-lives used in this program', tbl, { span: 'all' });
    const gc = B.chart('Mo-99 and Tc-99m after an elution, at the branching set', 'gchart', { aspect: 0.5 });
    B.panel('What to remember', B.note([tx('A(t) = A0 · 2^(-t / T1/2) = A0 · exp(-λ t), with λ = ln 2 / T1/2. Decay correction to a reference time multiplies by the reciprocal. The Tc-99m activity in a generator grows towards a maximum after about 23 h (transient equilibrium, the daughter then falls with the parent’s half-life), and the maximum is computed here from the two half-lives.'), tx(READ_NOTE)]));
    B.draw = (c, stg) => { const f = B.frac === undefined ? 1 : B.frac; drawChamber(c, stg, { title: nucName(s.nuc), value: sig(B.A, 4), unit: 'MBq now', l1: fx(100 * f, 1) + ' % of the starting activity', l2: 'half-life ' + NM.hlLabel(s.nuc), fill: clamp(f, 0.08, 1), dim: 0.3 + 0.7 * f }); };
    B.upd = () => {
      const n = NUC[s.nuc], th = s.unit === 'min' ? s.t / 60 : s.unit === 'd' ? s.t * 24 : s.t, f = NM.decayFactor(th, n.hl);
      B.frac = f; B.A = s.A0 * f;
      if (s.nuc === 'f18' && Math.abs(s.A0 - 1100) < 0.5) { const e = Math.abs(B.A - 370) / 370; mprog('nm-f18-timer', 1 - Math.min(1, e), fx(B.A, 0) + ' MBq left'); if (e <= 0.1) mdone('nm-f18-timer', { stars: e <= 0.01 ? 3 : e <= 0.03 ? 2 : 1, value: +B.A.toFixed(0), unit: 'MBq', note: 'After ' + fx(th * 60, 0) + ' minutes' }); }
      t.A.update({ value: B.A }); t.f.update({ value: 100 * f }); t.lam.update({ value: LN2 / n.hl, sub: (n.read ? 'half-life read (' + n.src + ')' : 'half-life typical') + ': ' + NM.hlLabel(s.nuc) }); t.tm.update({ value: n.hl / LN2 });
      const T = [], span = Math.max(th, 1e-6, 3 * n.hl) * 1.05; for (let i = 0; i <= 120; i++) T.push(span * i / 120);
      ch.set({ x: { label: 'Time', unit: 'h' }, y: { label: 'Activity', unit: 'MBq', log: true, min: s.A0 * 0.02 }, series: [lineSeries(n.n, '--s1', T.map(x => [x, s.A0 * NM.decayFactor(x, n.hl)]))], marks: [{ x: th, label: fx(100 * f, 1) + ' %' }], label: 'Activity against time on a log axis' });
      tbl.setRows(keys.map(k => ({ n: NUC[k].n, h: NM.hlLabel(k), s: NUC[k].read ? 'Read: ' + NUC[k].src : 'Typical' })));
      if (s.gen) {
        const Tg = []; for (let i = 0; i <= 120; i++) Tg.push(96 * i / 120);
        const pk = NM.generatorPeak(NUC.mo99.hl, NUC.tc99m.hl);
        gc.set({ x: { label: 'Time since the elution', unit: 'h' }, y: { label: 'Activity', unit: 'MBq' }, series: [lineSeries('Mo-99 (parent)', '--s1', Tg.map(x => [x, 1000 * NM.decayFactor(x, NUC.mo99.hl)])), lineSeries('Tc-99m (daughter)', '--s2', Tg.map(x => [x, NM.generator(1000, NUC.mo99.hl, NUC.tc99m.hl, s.branch, x)]))], marks: [{ x: pk, label: 'maximum at ' + fx(pk, 1) + ' h' }], label: 'Mo-99 and Tc-99m activity against time for a 1000 MBq generator' });
      } else gc.set({ x: { label: 'Time', unit: 'h' }, y: { label: 'Activity', unit: 'MBq' }, series: [], empty: 'Switch on "Show a Mo-99 / Tc-99m generator" in the controls.', label: 'Generator chart, off' });
      B.alt('A source of ' + n.n + ' with ' + fx(100 * f, 1) + ' percent of its activity left'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== tab 2: gamma camera
  function buildCam(body) {
    const sub = S.cam.sub, st = S.cam[sub] || {}, subs = [['anger', 'Crystal and tubes'], ['spec', 'Spectrum and window'], ['coll', 'Collimators'], ['septal', 'Septal penetration'], ['flood', 'Flood and uniformity'], ['bars', 'Bar phantom'], ['dead', 'Dead time']];
    const titles = { anger: 'Gamma camera: crystal, photomultipliers and Anger logic', spec: 'Gamma camera: energy spectrum and window', coll: 'Gamma camera: collimators', septal: 'Gamma camera: septal penetration by Monte Carlo', flood: 'Gamma camera: flood image and uniformity', bars: 'Gamma camera: bar phantom and system resolution', dead: 'Gamma camera: dead time' };
    const purposes = {
      anger: 'Watch single photons turn into light, tube signals and a position, and see where the position estimate is good and where it is not.',
      spec: 'Choose an energy window and see what it does to the scatter fraction and the sensitivity.',
      coll: 'Geometric resolution and sensitivity of parallel-hole, pinhole and converging collimators, against distance.',
      septal: 'Photons that cross the septa instead of the holes: the program’s own Monte Carlo, at low and high energy.',
      flood: 'Simulate a flood image with a fault, or load your own, and compute integral and differential uniformity.',
      bars: 'Image a four-quadrant bar phantom, or load your own bar image, and find the system resolution from the modulation.',
      dead: 'Observed against true count rate for two dead-time models, and the two-source method for measuring the dead time.' };
    const limits = 'A teaching model of a scintillation camera: the light spread is a Gaussian, the tubes count photoelectrons with Poisson noise, the collimator formulas are the geometric ones for ideal holes, and the spectrum has one Compton scatter and no multiple scatter. Real cameras apply energy, linearity and uniformity corrections that this does not. Typical values are marked typical.';
    const about = [tx('Anger logic: every tube signal s_i is weighted by the tube position, and the event position is the weighted centroid, X = sum(x_i s_i) / sum(s_i). The summed signal sum(s_i) is the energy signal Z. Counting photoelectrons gives the position and energy their statistical noise; truncation of the light at the edge of the tube array makes the centroid fold inwards, which is why the position is compressed there.'),
      tx('Parallel-hole resolution R_g = d (L_eff + b + c) / L_eff, with d the hole width, L_eff = L - 2/mu the effective hole length (mu the linear attenuation coefficient of lead, from the program’s engine tables), b the source distance and c the depth of interaction in the crystal. The system resolution adds the intrinsic resolution in quadrature, sqrt(R_g^2 + R_i^2).'),
      tx('Geometric efficiency, derived for square holes: the fraction of directions in which a ray is transmitted, at a position chosen at random, is (d / (d + t))^2 (1 - |theta_x| L/d)(1 - |theta_y| L/d) for small angles, and integrating over the sphere gives g = (1/4 pi)(d / L_eff)^2 (d / (d + t))^2. Hexagonal holes change the constant slightly, not the dependences.'),
      tx('Septal penetration: the shortest path through a septum between two holes that a ray can take is w = t sqrt(1 + (L / (2d + t))^2); exp(-mu w) is the worst-case transmission, the floor for the design. Rays that cross only the corner of a septum meet less lead and get through more easily, which is what the Monte Carlo adds. The engine is a two-dimensional slice, so the septa here are slabs with no end walls, and it has no lead K X-rays.'),
      tx('Uniformity definitions are in the panel of that page; use the ones your own protocol states.')];
    const B = makeBuilder('cam', sub, titles[sub], purposes[sub], limits, about);
    body.appendChild(B.wb.root);
    B.wb.rail.appendChild(ui.group('Page', [ui.select({ id: 'nm-cam-sub', items: subs, value: sub, onChange: v => { S.cam.sub = v; rebuild(); } })]));
    ({ anger: camAnger, spec: camSpec, coll: camColl, septal: camSeptal, flood: camFlood, bars: camBars, dead: camDead })[sub](B, st);
  }

  // ---- crystal, tubes and Anger logic
  function camAnger(B, s) {
    const R = NM.rng(s.seed); let pm = NM.pmtLayout(s.rings, s.pitch), ev = null, trail = [], hist = new Array(40).fill(0), nEv = 0, acc = 0, playing = false, stats = null;
    const opts = () => ({ rings: s.rings, pitch: s.pitch, spread: s.spread, pePerKeV: s.pe, E: s.E });
    B.rail('Crystal and tubes', [B.seg(s, 'rings', 'Tubes', [[2, '19'], [3, '37']], { rebuild: false }), B.slider(s, 'pitch', 'Tube pitch', 4, 9, 0.1, 'cm'), B.slider(s, 'spread', 'Light spread, 1 s.d.', 1, 6, 0.1, 'cm', { help: 'How widely the scintillation light of one event is shared between the tubes, set by the thickness of the crystal and light guide.' }), B.slider(s, 'pe', 'Photoelectrons per keV (typical)', 1.5, 12, 0.1, '')]);
    B.rail('The photon', [B.slider(s, 'E', 'Energy', 60, 511, 0.5, 'keV'), B.slider(s, 'x', 'Position x', -12, 12, 0.1, 'cm'), B.slider(s, 'y', 'Position y', -12, 12, 0.1, 'cm')]);
    const bPlay = ui.button({ id: 'nm-anger-play', label: 'Play', icon: 'play', kind: 'primary', onClick: () => { playing = !playing; bPlay.setLabel(playing ? 'Pause' : 'Play'); } });
    const bStep = ui.button({ id: 'nm-anger-step', label: 'One event', icon: 'step', kind: 'quiet', onClick: () => oneEvent() });
    const bRun = ui.button({ id: 'nm-anger-run', label: 'Add 500', icon: 'plus', kind: 'quiet', onClick: () => { for (let i = 0; i < 500; i++) oneEvent(true); B.upd('tally'); } });
    const bClr = ui.button({ id: 'nm-anger-clear', label: 'Clear', icon: 'reset', kind: 'quiet', onClick: () => { trail = []; hist.fill(0); nEv = 0; ev = null; B.upd('tally'); } });
    [bPlay, bStep, bRun, bClr].forEach(b => B.tool(b));
    const cv = B.canvas({ label: 'The crystal, photomultiplier tubes and a detected event', aspect: 0.52, minH: 260 });
    const t = { fw: B.tile('fw', 'Intrinsic resolution', 'mm', { help: 'Full width at half maximum of the estimated position of a point source, from 800 simulated events.' }), er: B.tile('er', 'Energy resolution', '%', { help: 'FWHM of the summed signal Z as a percentage of its mean.' }), ev: B.tile('ev', 'Last event: position error', 'mm'), n: B.tile('n', 'Events shown', '') };
    const c1 = B.chart('Energy signal Z of the events (photoelectrons)', 'chart1', { aspect: 0.5 }), c2 = B.chart('Estimated position against true position along x', 'chart2', { aspect: 0.5 });
    B.panel('Reading the picture', B.note([tx('Left: a side view. The photon passes a collimator hole, interacts in the crystal, and the light spreads to the tubes. Right: the tube array from the front. Each tube is shaded by the share of the light it collected; the cross is the true position of the interaction, the diamond the Anger estimate, and the dots the last few estimates. Move the source towards the edge of the array and the estimate is pulled inwards: that is the position compression at the edge of the field of view.'), tx('The photoelectron yield and light spread are typical teaching values. An intrinsic resolution of a few millimetres at 140 keV is what a real camera achieves; the energy resolution here follows from counting statistics alone, and a real one is a little worse.')]));
    function oneEvent(quiet) {
      ev = NM.angerEvent(s.x, s.y, s.E, opts(), R, pm); nEv++;
      trail.push([ev.x, ev.y]); if (trail.length > 150) trail.shift();
      const top = 1.6 * s.E * s.pe; let b = Math.floor(hist.length * ev.S / top); b = clamp(b, 0, hist.length - 1); hist[b]++;
      if (!quiet) B.upd('tally');
    }
    B.loop(dt => { if (!playing || paused()) return; acc += dt; while (acc > 0.18) { acc -= 0.18; oneEvent(); } });
    if (rm()) { for (let i = 0; i < 120; i++) oneEvent(true); }
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), line = BL.css('--screen-line'), narrow = W < 560;
      const x0 = narrow ? 0 : W * 0.04, sw = narrow ? 0 : W * 0.34, tx0 = narrow ? 0 : W * 0.4, tw = W - tx0, ext = (s.rings + 0.75) * s.pitch, sc = Math.min(tw / (2 * ext), (H - 30) / (2 * ext)), cx = tx0 + tw / 2, cy = H / 2 + 6;
      const px = x => cx + x * sc, py = y => cy - y * sc, frac = ev ? ev.s.map(v => v / Math.max(1, ev.S)) : null, fmax = frac ? Math.max.apply(null, frac) : 1;
      c.save();
      // top view
      c.strokeStyle = line; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, ext * sc * 0.97, 0, 2 * Math.PI); c.stroke();
      pm.forEach((p, i) => { c.beginPath(); c.arc(px(p[0]), py(p[1]), s.pitch * 0.47 * sc, 0, 2 * Math.PI); c.fillStyle = BL.css('--lamp') || '#f4b860'; c.globalAlpha = frac ? 0.08 + 0.85 * frac[i] / fmax : 0.1; c.fill(); c.globalAlpha = 1; c.strokeStyle = line; c.lineWidth = 1; c.stroke(); });
      c.fillStyle = ui.mat('crystal'); c.globalAlpha = 0.5; for (const q of trail) { c.beginPath(); c.arc(px(q[0]), py(q[1]), 2, 0, 2 * Math.PI); c.fill(); } c.globalAlpha = 1;
      c.strokeStyle = BL.css('--laser') || '#f66'; c.lineWidth = 1.5; const X = px(s.x), Y = py(s.y); c.beginPath(); c.moveTo(X - 6, Y); c.lineTo(X + 6, Y); c.moveTo(X, Y - 6); c.lineTo(X, Y + 6); c.stroke();
      if (ev) { c.strokeStyle = ink; c.lineWidth = 1.5; const a = px(ev.x), b = py(ev.y); c.beginPath(); c.moveTo(a, b - 6); c.lineTo(a + 6, b); c.lineTo(a, b + 6); c.lineTo(a - 6, b); c.closePath(); c.stroke(); }
      stg.text('View from the front', tx0 + 4, 16, { size: 11, color: dim, halo: false });
      // side view
      if (!narrow) {
        const cxs = x0 + sw / 2, hs = H - 36, yTop = 26, ly = [yTop, yTop + hs * 0.14, yTop + hs * 0.2, yTop + hs * 0.3, yTop + hs * 0.38, yTop + hs * 0.46, yTop + hs * 0.58], wS = sw * 0.9, xs = x0 + (sw - wS) / 2;
        c.fillStyle = ui.mat('lead'); c.fillRect(xs, ly[1], wS, ly[2] - ly[1]); c.fillStyle = BL.css('--screen'); for (let k = 0; k < 9; k++) c.fillRect(xs + wS * (k + 0.28) / 9, ly[1], wS * 0.44 / 9, ly[2] - ly[1]);
        c.fillStyle = ui.mat('crystal'); c.fillRect(xs, ly[2], wS, ly[3] - ly[2]);
        c.fillStyle = ui.mat('pmma'); c.fillRect(xs, ly[3], wS, ly[4] - ly[3]);
        for (let k = 0; k < 5; k++) { c.fillStyle = ui.mat('aluminium'); c.fillRect(xs + wS * (k + 0.08) / 5, ly[4], wS * 0.84 / 5, ly[6] - ly[4]); }
        const ex = xs + wS * (0.5 + (s.x / (2 * ext)) * 0.9), ey = (ly[2] + ly[3]) / 2;
        c.strokeStyle = BL.css('--lamp') || '#f4b860'; c.lineWidth = 2; c.beginPath(); c.moveTo(ex, yTop - 10); c.lineTo(ex, ey); c.stroke(); c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(ex, ey, 4, 0, 6.3); c.fill();
        c.lineWidth = 1; c.globalAlpha = 0.5; for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(ex, ey); c.lineTo(xs + wS * (k + 0.5) / 5, ly[4]); c.stroke(); } c.globalAlpha = 1;
        stg.text('collimator', xs + wS + 4, (ly[1] + ly[2]) / 2 + 4, { size: 11, color: dim, halo: false }); stg.text('crystal', xs + wS + 4, (ly[2] + ly[3]) / 2 + 4, { size: 11, color: dim, halo: false }); stg.text('light guide', xs + wS + 4, (ly[3] + ly[4]) / 2 + 4, { size: 11, color: dim, halo: false }); stg.text('tubes', xs + wS + 4, (ly[4] + ly[6]) / 2 + 4, { size: 11, color: dim, halo: false });
        stg.text('Side view', x0 + 4, 16, { size: 11, color: dim, halo: false });
      }
      if (ev) stg.text('Z = ' + fx(ev.S, 0) + ' pe   estimate (' + fx(ev.x, 2) + ', ' + fx(ev.y, 2) + ') cm', tx0 + 4, H - 8, { size: 11, mono: true, color: ink, halo: false });
      c.restore();
    };
    B.upd = what => {
      if (what !== 'tally') { pm = NM.pmtLayout(s.rings, s.pitch); trail = []; hist.fill(0); nEv = 0; ev = null; stats = NM.angerStats(opts(), 7, 400); }
      t.fw.update({ value: stats.fwhm, sub: 'typical for a camera: a few mm' }); t.er.update({ value: stats.eres, sub: 'counting statistics only' });
      t.ev.update({ value: ev ? 10 * Math.hypot(ev.x - s.x, ev.y - s.y) : NaN }); t.n.update({ value: nEv });
      const top = 1.6 * s.E * s.pe;
      c1.set({ x: { label: 'Energy signal Z', unit: 'pe', min: 0, max: top }, y: { label: 'Events', min: 0 }, series: [lineSeries('Events', '--s1', hist.map((v, i) => [(i + 0.5) * top / hist.length, v]), { type: 'bars' })], empty: 'No events yet: press Play or Add 500.', label: 'Histogram of the energy signal of the events' });
      const r2 = NM.rng(5), o2 = opts(), xs = [], est = [], ideal = [], ext = (s.rings + 0.5) * s.pitch;
      for (let x = -ext; x <= ext + 1e-9; x += ext / 14) { let sx = 0; const k = 60; for (let i = 0; i < k; i++) sx += NM.angerEvent(x, 0, s.E, o2, r2, pm).x; xs.push(x); est.push(10 * (sx / k)); ideal.push(10 * x); }
      c2.set({ x: { label: 'True position x', unit: 'mm' }, y: { label: 'Estimated position', unit: 'mm' }, series: [lineSeries('Anger estimate', '--s1', xs.map((x, i) => [10 * x, est[i]])), lineSeries('Perfect', '--ink-3', xs.map((x, i) => [10 * x, ideal[i]]), { dash: [5, 4], width: 1.2 })], label: 'Estimated against true position along x' });
      B.alt('Tube array with ' + pm.length + ' tubes; ' + nEv + ' events shown'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- spectrum and window
  function camSpec(B, s) {
    const isos = [['tc99m', 'Tc-99m, 140.5 keV (read)'], ['i123', 'I-123, 159 keV (typical)'], ['in111', 'In-111, 171 and 245 keV (typical)'], ['lu177', 'Lu-177, 113 and 208 keV (typical)'], ['ga67', 'Ga-67, three lines (typical)'], ['i131', 'I-131, 364 keV (typical)']];
    B.rail('Source', [B.select(s, 'iso', 'Radionuclide', isos, { onChange: v => { s.iso = v; s.cen = NM.LINESETS[v].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; rebuild(); } }), B.slider(s, 'r0', 'Energy resolution at 140 keV', 6, 14, 0.1, '%', { help: 'Full width at half maximum of the photopeak as a percentage of its energy. It falls as the square root of the energy rises. Typical for a sodium iodide camera: about 10 %.' }), B.slider(s, 'spr', 'Scatter-to-unscattered ratio', 0, 2, 0.05, '', { help: 'All scattered counts over all unscattered counts, before any window. A thick patient scatters more.' })]);
    let cenS = null;
    B.rail('Energy window', [cenS = B.slider(s, 'cen', 'Window centre', 60, 520, 0.5, 'keV'), B.slider(s, 'wid', 'Window width', 2, 60, 0.5, '% of the centre'), ui.button({ id: 'nm-spec-peak', label: 'Centre on the main peak', icon: 'crosshair', kind: 'quiet', size: 'small', onClick: () => { s.cen = NM.LINESETS[s.iso].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; cenS.set(s.cen); B.upd(); } })]);
    B.canvas({ label: 'The energy spectrum with the window', aspect: 0.5, world: { x0: 0, x1: 100, y0: 0, y1: 1 }, yUp: true, pad: { l: 14, r: 14, t: 18, b: 42 } });
    const t = { ps: B.tile('ps', 'Unscattered counts kept', '%'), sf: B.tile('sf', 'Scatter fraction in the window', '%', { help: 'Scattered counts divided by all counts inside the window.' }), rl: B.tile('rl', 'Counts in the window, against the whole spectrum', '%'), w: B.tile('w', 'Window', 'keV') };
    const ch = B.chart('Scatter fraction and unscattered counts kept, against window width (centred on the main peak)', 'chart', { aspect: 0.5 });
    const tbl = B.table('tbl', [{ key: 'w', label: 'Window (centred on the main peak)' }, { key: 'p', label: 'Unscattered kept (%)', num: true }, { key: 's', label: 'Scatter fraction (%)', num: true }], { dense: true });
    B.panel('Common window choices', tbl);
    B.panel('How to choose a window', B.note([tx('A wider window keeps more of the photopeak and so more counts, but it admits more scatter, which blurs the image and lowers contrast. A narrower one rejects scatter but throws away counts and makes the image noisier, and a tube whose gain has drifted may move part of the photopeak outside it. A 20 % window centred on 140 keV is common for Tc-99m; the choice for a given study is for the department.'), tx('The model has the Klein-Nishina shape of one Compton scatter, blurred by the detector: it has no multiple scatter and no backscatter or lead X-ray peaks, so the numbers are indicative.')]));
    let sp = null;
    B.draw = (c, stg) => {
      if (!sp) return;
      const dim = BL.css('--screen-dim'), n = sp.n, tot = new Float64Array(n + 1); let mx = 0;
      for (let e = 0; e <= n; e++) { tot[e] = sp.prim[e] + sp.scat[e]; if (tot[e] > mx) mx = tot[e]; }
      stg.setWorld({ x0: 0, x1: n, y0: 0, y1: mx * 1.12 });
      const lo = s.cen * (1 - s.wid / 200), hi = s.cen * (1 + s.wid / 200), a = stg.toScreen(lo, 0), b = stg.toScreen(hi, mx * 1.12);
      c.save(); c.fillStyle = BL.css('--lamp') || '#f4b860'; c.globalAlpha = 0.16; c.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]); c.globalAlpha = 1;
      const poly = (arr, col, fill) => { c.beginPath(); let p = stg.toScreen(0, 0); c.moveTo(p[0], p[1]); for (let e = 0; e <= n; e++) { p = stg.toScreen(e, arr[e]); c.lineTo(p[0], p[1]); } p = stg.toScreen(n, 0); c.lineTo(p[0], p[1]); c.closePath(); if (fill) { c.fillStyle = col; c.globalAlpha = 0.28; c.fill(); c.globalAlpha = 1; } c.strokeStyle = col; c.lineWidth = 1.6; c.stroke(); };
      poly(sp.scat, BL.css('--ss2') || '#e8903b', true); poly(sp.prim, BL.css('--ss1') || '#4aa3e0', true); poly(tot, BL.css('--screen-ink'), false);
      c.restore();
      stg.axis({ edge: 'bottom', from: 0, to: n, at: 0, label: 'Energy', unit: 'keV' });
      stg.text('Unscattered', stg.toScreen(sp.E[0], 0)[0] - 8, 24, { size: 11, color: BL.css('--ss1'), align: 'right', halo: false }); stg.text('Scattered in the patient', 16, stg.h * 0.55, { size: 11, color: BL.css('--ss2'), halo: false }); stg.text('Window ' + fx(lo, 1) + ' to ' + fx(hi, 1) + ' keV', (a[0] + b[0]) / 2, b[1] + 14, { size: 11, color: BL.css('--lamp'), align: 'center', halo: false });
    };
    B.upd = () => {
      sp = NM.spectrum(NM.LINESETS[s.iso], { r0: s.r0 / 100, spr: s.spr });
      const lo = s.cen * (1 - s.wid / 200), hi = s.cen * (1 + s.wid / 200), w = NM.windowStats(sp, lo, hi);
      t.ps.update({ value: 100 * w.primShare }); t.sf.update({ value: 100 * w.scatFrac, state: w.scatFrac > 0.3 ? 'warn' : '', sub: 'at a scatter-to-unscattered ratio of ' + fx(s.spr, 2) }); t.rl.update({ value: 100 * w.rel }); t.w.update({ value: fx(lo, 1) + ' to ' + fx(hi, 1) });
      const main = NM.LINESETS[s.iso].reduce((a, b) => (b[1] > a[1] ? b : a))[0], ws = [], pp = [], ss = [], rows = [];
      for (let wd = 2; wd <= 40; wd += 1) { const q = NM.windowStats(sp, main * (1 - wd / 200), main * (1 + wd / 200)); ws.push(wd); pp.push([wd, 100 * q.primShare]); ss.push([wd, 100 * q.scatFrac]); }
      for (const wd of [5, 10, 15, 20, 30]) { const q = NM.windowStats(sp, main * (1 - wd / 200), main * (1 + wd / 200)); rows.push({ w: wd + ' % (' + fx(main * (1 - wd / 200), 0) + ' to ' + fx(main * (1 + wd / 200), 0) + ' keV)', p: fx(100 * q.primShare, 1), s: fx(100 * q.scatFrac, 1) }); }
      tbl.setRows(rows);
      ch.set({ x: { label: 'Window width', unit: '% of the peak energy' }, y: { label: 'Share', unit: '%', min: 0, max: 100 }, series: [lineSeries('Unscattered counts kept', '--s1', pp), lineSeries('Scatter fraction in the window', '--s2', ss)], marks: [{ x: s.wid, label: 'now' }], label: 'Scatter fraction and unscattered counts against window width' });
      B.alt('Energy spectrum of ' + nucName(s.iso) + ' with a window from ' + fx(lo, 1) + ' to ' + fx(hi, 1) + ' keV; scatter fraction in the window ' + fx(100 * w.scatFrac, 1) + ' percent'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- collimators
  function collOf(s) { const base = COLL[s.key]; return Object.assign({}, base, s.d ? { d: s.d } : {}, s.t && base.t ? { t: s.t } : {}, s.L && base.L ? { L: s.L } : {}); }
  function camColl(B, s) {
    B.rail('Collimator', [B.select(s, 'key', 'Design (typical, not a product)', Object.keys(COLL).map(k => [k, COLL[k].n]), { onChange: v => { s.key = v; s.d = s.t = s.L = null; rebuild(); } }), B.slider(s, 'keV', 'Photon energy', 60, 600, 0.5, 'keV'), B.slider(s, 'b', 'Source distance from the face', 0, 300, 1, 'mm')]);
    const base = COLL[s.key];
    B.rail('Dimensions', [B.slider(s, 'd', base.type === 'pin' ? 'Aperture diameter' : 'Hole width', 0.5, base.type === 'pin' ? 10 : 8, 0.05, 'mm', { value: s.d || base.d }), base.t ? B.slider(s, 't', 'Septal thickness', 0.05, 3, 0.05, 'mm', { value: s.t || base.t }) : null, base.L ? B.slider(s, 'L', 'Hole length', 10, 80, 0.5, 'mm', { value: s.L || base.L }) : null, B.slider(s, 'ri', 'Intrinsic resolution (typical)', 2, 7, 0.1, 'mm'), B.slider(s, 'cc', 'Depth of interaction in the crystal', 0, 8, 0.5, 'mm')].filter(Boolean));
    B.canvas({ label: 'A collimator, a point source and the width of its image', aspect: 0.5, minH: 250 });
    const t = { rg: B.tile('rg', 'Geometric resolution (FWHM)', 'mm'), rs: B.tile('rs', 'System resolution (FWHM)', 'mm'), g: B.tile('g', 'Geometric efficiency', '', { help: 'The fraction of the photons emitted in all directions that reach the crystal through the holes.' }), pn: B.tile('pn', 'Worst-case septal transmission', '%', { help: 'exp(-mu w) for the shortest path w through a septum. A design aim of 5 % or less is a common textbook target; here it is a teaching value.' }) };
    const c1 = B.chart('System resolution against distance, four designs', 'chart1', { aspect: 0.5 }), c2 = B.chart('Geometric efficiency against distance', 'chart2', { aspect: 0.5 });
    B.panel('What the formulas say', B.note([tx('For a parallel-hole collimator the resolution worsens in proportion to the distance (so keep the patient close), while the sensitivity does not depend on distance at all. Longer or narrower holes improve resolution and cost sensitivity: halving the hole width at a fixed septal thickness improves the geometric resolution by up to a factor of two and cuts the efficiency by a factor of four to five, because g goes as (d / L)^2 (d / (d + t))^2. A pinhole magnifies a small object near the aperture, and its efficiency falls as 1 / b^2. A converging collimator trades field of view for resolution and sensitivity in the near field; the first-order scaling by the magnification used here is approximate near the focus.'), tx('The dimensions are typical teaching values for each class, not those of any product. At high energy the septa must be thicker, which is why the high-energy design in the list has a lower efficiency; the next page shows what happens when a low-energy collimator is used for a high-energy nuclide.')]));
    B.draw = (c, stg) => {
      const cl = collOf(s), W = stg.w, H = stg.h, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), lead = ui.mat('lead'), lamp = BL.css('--lamp') || '#f4b860';
      const cx = W / 2, top = 34, thk = Math.min(H * 0.22, 70), faceY = top + thk, scale = Math.min((H - faceY - 44) / Math.max(120, s.b + 20), 1.4) * 0.9;
      const sy = faceY + 14 + s.b * scale, rg = NM.collRes(cl, s.keV, s.b, s.cc), rpx = rg * scale * 1.0;
      c.save();
      if (cl.type === 'pin') { c.fillStyle = lead; c.fillRect(cx - W * 0.3, top + thk * 0.4, W * 0.6, thk * 0.25); c.fillStyle = BL.css('--screen'); c.fillRect(cx - Math.max(2, cl.d * scale * 0.6), top + thk * 0.4, Math.max(4, cl.d * scale * 1.2), thk * 0.25); c.fillStyle = ui.mat('crystal'); c.fillRect(cx - W * 0.3, top - 6, W * 0.6, 8); }
      else {
        const nh = 11, hw = Math.min(W * 0.05, 34), tw = Math.max(1.5, hw * (cl.t / cl.d)), x0 = cx - nh * (hw + tw) / 2;
        for (let k = 0; k <= nh; k++) { c.fillStyle = lead; c.fillRect(x0 + k * (hw + tw) - tw / 2, top, tw, thk); }
        c.fillStyle = ui.mat('crystal'); c.fillRect(x0 - 6, top - 10, nh * (hw + tw) + 12, 10);
      }
      c.fillStyle = lamp; c.beginPath(); c.arc(cx, sy, 4, 0, 6.3); c.fill();
      c.strokeStyle = lamp; c.lineWidth = 1; c.setLineDash([4, 3]); c.beginPath(); if (cl.type === 'pin') { c.moveTo(cx, sy); c.lineTo(cx - W * 0.2, top - 4); c.moveTo(cx, sy); c.lineTo(cx + W * 0.2, top - 4); } else { c.moveTo(cx, sy); c.lineTo(cx, top); } c.stroke(); c.setLineDash([]);
      stg.dim(cx - rpx / 2, sy + 22, cx + rpx / 2, sy + 22, 'FWHM ' + fx(rg, 1) + ' mm', { offset: 0, labelGap: 12 });
      stg.text(cl.type === 'pin' ? 'pinhole, ' + fx(cl.d, 1) + ' mm' : fx(cl.d, 2) + ' mm holes, ' + fx(cl.t, 2) + ' mm septa, ' + fx(cl.L, 0) + ' mm long', cx, 18, { size: 12, align: 'center', color: dim, halo: false });
      stg.text('source at ' + fx(s.b, 0) + ' mm', cx + 10, sy - 6, { size: 11, color: ink, halo: false });
      c.restore();
    };
    B.upd = () => {
      const cl = collOf(s), rg = NM.collRes(cl, s.keV, s.b, s.cc), rs = NM.sysRes(rg, s.ri), g = NM.collSens(cl, s.keV, Math.max(1, s.b)), fl = NM.septalFloor(cl, s.keV);
      t.rg.update({ value: rg }); t.rs.update({ value: rs, sub: 'with the intrinsic resolution of ' + fx(s.ri, 1) + ' mm' }); t.g.update({ value: g.toExponential(2).replace('e-', ' × 10⁻').replace(/⁻(\d)$/, (m, d) => '⁻' + '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]) });
      t.pn.update({ value: cl.type === 'pin' ? NaN : 100 * fl, state: cl.type === 'pin' ? '' : fl > 0.2 ? 'bad' : fl > 0.05 ? 'warn' : 'good', sub: cl.type === 'pin' ? 'not computed: the edge of the aperture matters' : fl > 0.05 ? 'this energy is too high for these septa' : '' });
      const bs = []; for (let b = 0; b <= 300; b += 10) bs.push(b), void 0;
      const mk = k => collOf(Object.assign({}, s, { key: k, d: null, t: null, L: null })), dd = ['lehr', 'legp', 'pin', 'conv'];
      c1.set({ x: { label: 'Distance from the face', unit: 'mm' }, y: { label: 'System resolution (FWHM)', unit: 'mm', min: 0, max: 40 }, series: dd.map((k, i) => lineSeries(COLL[k].n.replace('Parallel hole, ', '').replace(' (fan beam)', ''), ['--s1', '--s2', '--s3', '--s4'][i], bs.filter(b => b >= (k === 'pin' ? 20 : 0)).map(b => [b, NM.sysRes(NM.collRes(mk(k), s.keV, b, s.cc), s.ri)]))), marks: [{ x: s.b, label: 'now' }], label: 'System resolution against distance for four designs' });
      c2.set({ x: { label: 'Distance from the face', unit: 'mm' }, y: { label: 'Geometric efficiency', min: 1e-6, max: 1e-2, log: true }, series: dd.map((k, i) => lineSeries(COLL[k].n.replace('Parallel hole, ', '').replace(' (fan beam)', ''), ['--s1', '--s2', '--s3', '--s4'][i], bs.filter(b => b >= (k === 'pin' ? 20 : 1)).map(b => [b, NM.collSens(mk(k), s.keV, b)]))), marks: [{ x: s.b, label: 'now' }], label: 'Geometric efficiency against distance for four designs' });
      B.alt(COLL[s.key].n + ': geometric resolution ' + fx(rg, 1) + ' millimetres at ' + fx(s.b, 0) + ' millimetres'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- septal penetration by Monte Carlo
  const SEP_RUNS = [];
  function camSeptal(B, s) {
    B.rail('Collimator and photon', [B.select(s, 'key', 'Collimator', ['lehr', 'legp', 'he'].map(k => [k, COLL[k].n])), B.select(s, 'keV', 'Photon energy', [[140.5, 'Tc-99m, 140.5 keV (read)'], [208, 'Lu-177, 208 keV (typical)'], [364, 'I-131, 364 keV (typical)'], [511, 'F-18, 511 keV']], { numeric: true }), B.slider(s, 'th', 'Source spread, half-angle', 5, 35, 1, '°', { help: 'Photons start with directions spread uniformly over plus or minus this angle, a stand-in for a broad source seen by the collimator. Only a few degrees are inside the geometric acceptance of a hole.' })]);
    B.rail('Run', [B.slider(s, 'n', 'Histories', 2000, 40000, 1000, ''), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    let S1 = null, trace = null, running = false, speed = 4000;
    const bRun = ui.button({ id: 'nm-septal-run', label: 'Run', icon: 'play', kind: 'primary', onClick: () => start() }), bStop = ui.button({ id: 'nm-septal-stop', label: 'Stop', icon: 'stop', kind: 'quiet', onClick: () => { running = false; B.upd(); } });
    B.tool(bRun); B.tool(bStop);
    B.canvas({ label: 'Photon tracks through a slice of the collimator', aspect: 0.5, minH: 250 });
    const t = { pr: B.tile('pr', 'Photons through with full energy', '%'), ge: B.tile('ge', 'Geometric acceptance (ideal septa)', '%'), pe: B.tile('pe', 'Septal penetration of the primary photons', '%', { help: 'The share of the full-energy photons that came out of the back face, taken from the Monte Carlo, in excess of the share the holes alone accept, as a percentage of the transmitted full-energy photons.' }), sc: B.tile('sc', 'Scattered in the septa and passed', '%'), n: B.tile('n', 'Histories run', '') };
    const tbl = B.table('tbl', [{ key: 'c', label: 'Collimator' }, { key: 'e', label: 'Energy (keV)', num: true }, { key: 'a', label: 'Spread (°)', num: true }, { key: 'n', label: 'Histories', num: true }, { key: 'p', label: 'Primary (%)', num: true }, { key: 'g', label: 'Geometric (%)', num: true }, { key: 'x', label: 'Penetration (% of transmitted)', num: true }], { dense: true });
    B.panel('Runs in this session', tbl, { span: 'all' });
    const fm = B.table('fm', [{ key: 'q', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }], { dense: true });
    B.panel('Formulas for this collimator and energy', fm);
    B.panel('How the Monte Carlo is set up', B.note([tx('A periodic slice of the collimator (half a septum, a hole, half a septum, with mirror edges) is built in the program’s engine: lead septa and air holes, with an ideal counter behind. Photons start in front, uniformly across one period, with directions uniform within the chosen angle. Photons that arrive with their full energy (within 1 %) either went through a hole or crossed lead without interacting; the geometric part is worked out exactly for ideal absorbing septa, and the rest is septal penetration. Photons that scattered in the lead and still arrived are counted separately.'), tx('The engine is a two-dimensional slice, so the septa are slabs with no end walls and the hole is a slit, not a hexagon. Its Rayleigh scattering uses an approximate angular distribution (no atomic form factors), and it has no lead K X-rays (about 75 keV), which would add to the image at low energy. With few histories the numbers are noisy: the uncertainty (1 s.d., binomial) is in the tiles.')]));
    function start() {
      if (!EN()) return; running = true; trace = null; S1 = NM.septalSetup(COLL[s.key], s.keV, s.th, s.seed);
      try { trace = NM.septalMC(COLL[s.key], s.keV, 40, s.th, s.seed + 1000, 400).trace; } catch (e) { trace = null; }
      B.upd();
    }
    B.loop(() => {
      if (!running || !S1) return;
      const t0 = performance.now(); let m = Math.max(50, Math.min(speed, s.n - S1.done));
      while (S1.done < s.n && performance.now() - t0 < 12) { const mm = Math.min(m, s.n - S1.done, 500); const a = performance.now(); S1.run(mm); const dt = performance.now() - a; if (dt > 0) speed = Math.max(100, Math.round(mm / dt * 10)); m = mm; }
      if (S1.done >= s.n) { running = false; const r = S1.result(); SEP_RUNS.push({ c: COLL[s.key].n.replace('Parallel hole, ', ''), e: fx(s.keV, 1), a: s.th, n: r.n, p: fx(100 * r.primary, 2), g: fx(100 * r.geometric, 2), x: fx(100 * r.penetration / Math.max(r.primary, 1e-9), 1) }); tbl.setRows(SEP_RUNS.slice(-12)); }
      B.upd();
    });
    if (rm() && EN()) { /* a small run so the page opens with numbers */ S1 = NM.septalSetup(COLL[s.key], s.keV, s.th, s.seed); S1.run(1500); }
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, cl = COLL[s.key], lead = ui.mat('lead'), dim = BL.css('--screen-dim'), lamp = BL.css('--lamp') || '#f4b860', ink = BL.css('--screen-ink');
      const cell = 0.0025, pad = 6, per = (cl.d + cl.t) / 10, Lcm = cl.L / 10, sx = (W - 30) / (Lcm + 2 * pad * cell), top = 34, hh = H - 70, sy = hh / per, ox = 15 + pad * cell * sx;
      c.save(); c.fillStyle = lead; const ts = Math.max(1.5, cl.t / 20 * sy); c.fillRect(ox, top - 0, Lcm * sx, ts); c.fillRect(ox, top + hh - ts, Lcm * sx, ts);
      c.strokeStyle = lamp; c.globalAlpha = 0.65; c.lineWidth = 1;
      if (trace) for (const sg of trace) { c.beginPath(); c.moveTo(15 + sg[0] * sx, top + sg[1] * sy); c.lineTo(15 + sg[2] * sx, top + sg[3] * sy); c.stroke(); }
      c.globalAlpha = 1; c.restore();
      stg.text('One period of the slice, with mirror edges (vertical scale stretched). Photons enter from the left; lead in grey.', 15, 16, { size: 11, color: dim, halo: false });
      stg.text(fx(cl.d, 2) + ' mm holes, ' + fx(cl.t, 2) + ' mm septa, ' + fx(cl.L, 0) + ' mm long; ' + fx(s.keV, 1) + ' keV', 15, H - 10, { size: 12, color: ink, halo: false });
    };
    B.upd = () => {
      const cl = COLL[s.key], r = S1 ? S1.result() : null, ok = r && r.n >= 500;
      t.pr.update({ value: ok ? 100 * r.primary : NaN, sub: ok ? '± ' + fx(100 * r.primaryErr, 2) + ' % (1 s.d.)' : 'press Run' }); t.ge.update({ value: ok ? 100 * r.geometric : NaN });
      t.pe.update({ value: ok ? 100 * r.penetration / Math.max(r.primary, 1e-9) : NaN, state: ok ? (r.penetration / Math.max(r.primary, 1e-9) > 0.5 ? 'bad' : r.penetration / Math.max(r.primary, 1e-9) > 0.1 ? 'warn' : 'good') : '', sub: ok ? 'worst-case path ' + fx(NM.shortestSeptalPath(cl, s.keV), 2) + ' mm of lead' : '' });
      t.sc.update({ value: ok ? 100 * r.scattered : NaN }); t.n.update({ value: r ? r.n : 0, sub: running ? 'running' : '' });
      const mu = NM.muLead(s.keV);
      fm.setRows([{ q: 'Linear attenuation coefficient of lead (mm⁻¹)', v: sig(mu, 4) }, { q: 'Effective hole length L_eff (mm)', v: fx(NM.Leff(cl, s.keV), 2) }, { q: 'Shortest septal path w (mm)', v: fx(NM.shortestSeptalPath(cl, s.keV), 3) }, { q: 'Worst-case transmission exp(-mu w) (%)', v: fx(100 * NM.septalFloor(cl, s.keV), 2) }, { q: 'Acceptance half-angle of a hole, d / L (°)', v: fx(Math.atan(cl.d / cl.L) * 180 / Math.PI, 2) }]);
      B.alt('Photon tracks through the collimator slice; ' + (r ? r.n : 0) + ' histories run'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- flood and uniformity
  const FAULTS = [['none', 'None'], ['pmt', 'Tube gain error'], ['dead', 'Dead tube'], ['crack', 'Cracked crystal'], ['hot', 'Contamination spot'], ['grad', 'Gradient'], ['drift', 'Peak drift']];
  function camFlood(B, s) {
    B.rail('Simulated flood', [B.slider(s, 'counts', 'Mean counts per pixel', 1000, 50000, 500, '', { log: true })].concat(MYS ? [] : [B.select(s, 'fault', 'Fault', FAULTS), B.slider(s, 'size', 'Size of the fault', 0.02, 0.5, 0.01, '', { help: 'Fractional change of the count at the centre of the fault (a peak shift for "Peak drift").' })]));
    B.tool(ui.button({ id: 'nm-flood-mystery', label: 'Mystery fault', icon: 'search', kind: 'primary', onClick: () => mysteryStart() }));
    if (MYS) {
      const diag = ui.select({ id: 'nm-flood-diag', label: 'The fault is', items: [['', 'Choose …']].concat(MYS_FAULTS.map(k => [k, FAULTS.find(f => f[0] === k)[1]])), value: '' });
      const status = h('p', { class: 'small', id: 'nm-flood-status', 'aria-live': 'polite', text: MYS.solved ? 'Solved. ' + MYS_NOTE[MYS.fault] : 'Choose a fault and press Check.' });
      const chk = ui.button({ id: 'nm-flood-check', label: 'Check', kind: 'primary', size: 'small', onClick: () => {
        if (!diag.value) { BL.toast('Choose a fault first.'); return; }
        const r = mysteryGuess(diag.value);
        status.textContent = r === true ? 'Correct. ' + MYS_NOTE[MYS.fault] + ' ' + (MYS.tries === 0 ? 'First try.' : MYS.tries + ' wrong ' + (MYS.tries === 1 ? 'try' : 'tries') + ' first.') : r === false ? 'Not that one (' + MYS.tries + (MYS.tries === 1 ? ' wrong try' : ' wrong tries') + '). Look at the shape of the patch and at where the plus and minus marks sit.' : status.textContent;
      } });
      B.rail('Your diagnosis', [diag, chk, status, ui.button({ id: 'nm-flood-exit', label: 'Back to the fault list', kind: 'quiet', size: 'small', onClick: () => { MYS = null; rebuild(); } })]);
    }
    B.rail('Energy window (% of the peak)', [B.slider(s, 'lo', 'Lower edge', 70, 100, 0.5, '%'), B.slider(s, 'hi', 'Upper edge', 100, 130, 0.5, '%')]);
    const ownEl = ownBlock(B, 'flood', 'flood image', { accept: ['image'], title: 'Your flood image', help: 'A flood-field image (DICOM, TIFF or PNG), ideally a 64 by 64 or 128 by 128 matrix of counts. It is analysed for the useful and central fields of view with the definitions on this page.', sample: () => { const fl = NM.floodSim({ n: 64, counts: 10000, fault: 'pmt', size: 0.1 }, 31); return { kind: 'image', fromSample: true, name: 'Sample flood image, 64 × 64', width: 64, height: 64, data: fl.data, spacing: [6.4, 6.4], meta: { format: 'sample' } }; } }, () => B.upd());
    B.rail('My own data', [ownEl], { collapsible: true, open: false });
    B.canvas({ label: 'A flood image with the useful and central fields of view', aspect: 0.95, maxH: 560, minH: 280, world: { x0: 0, x1: 64, y0: 0, y1: 64 }, pad: 6 });
    const t = { iu: B.tile('iu', 'Integral uniformity, UFOV', '%'), ic: B.tile('ic', 'Integral uniformity, CFOV', '%', { help: 'The central 75 % of the useful field of view.' }), du: B.tile('du', 'Differential uniformity, UFOV', '%'), dc: B.tile('dc', 'Differential uniformity, CFOV', '%'), nz: B.tile('nz', 'Expected from noise alone, CFOV', '%', { help: 'The integral uniformity of a perfect flood with the same counts per pixel: the smallest value the test can show.' }) };
    const ch = B.chart('Profile through the centre of the image (smoothed, binned pixels)', 'chart', { aspect: 0.45 });
    B.panel('Definitions used here', B.note([h('p', { class: 'nm-def', html: '<b>Binning.</b> The matrix is binned towards about 64 pixels across. <b>Smoothing.</b> A nine-point filter with weights 1 2 1 / 2 4 2 / 1 2 1, divided by 16. <b>Fields of view.</b> The useful field of view (UFOV) is the central 95 % of the linear size; the central field of view (CFOV) is 75 % of the UFOV. <b>Integral uniformity</b> IU = 100 (max - min) / (max + min) over the smoothed pixels of the field. <b>Differential uniformity</b> DU is the largest 100 (hi - lo) / (hi + lo) found in any 5 contiguous pixels of a row or column.' }), tx('These are the usual statements of the NEMA style test; your protocol may differ in the smoothing, the fields or the matrix, and you must use its definitions for a real acceptance or QC test. The 3 % level on the tiles is this program’s teaching value, not a protocol limit.'), tx('An integral uniformity that is fine at 10 000 counts per pixel but not at 1 000 is noise, not a fault: compare it with the noise-alone figure before blaming the camera.')]));
    let U = null, img = null, dims = [64, 64];
    B.draw = (c, stg) => {
      if (!img) return;
      const bx = U.bx, by = U.by, map = ui.colormap('hot'), mean = U.cfov.mean, g = { nx: bx, ny: by, x0: 0.5 * 64 / bx, y0: 0.5 * 64 / by, dx: 64 / bx, dy: 64 / by, v: U.binned };
      let lo = Infinity, hi = -Infinity; for (let i = 0; i < U.binned.length; i++) { const v = U.binned[i]; if (v > hi) hi = v; if (v < lo) lo = v; }
      const mm = U.ufov.mean; stg.image(g, map, { min: mm * 0.8, max: mm * 1.2, alpha: 1 });
      const rect = (B_, col, lab) => { const a = stg.toScreen(B_.x0 * 64 / bx, B_.y0 * 64 / by), b = stg.toScreen((B_.x1 + 1) * 64 / bx, (B_.y1 + 1) * 64 / by); c.save(); c.strokeStyle = col; c.lineWidth = 1.5; c.setLineDash([6, 4]); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.restore(); stg.text(lab, a[0] + 4, a[1] + 14, { size: 11, color: col, halo: true }); };
      rect(U.ufov.box, BL.css('--ss1') || '#4aa3e0', 'UFOV'); rect(U.cfov.box, BL.css('--ss3') || '#5ac', 'CFOV');
      const mk = (p, lab) => { const q = stg.toScreen((p[0] + 0.5) * 64 / bx, (p[1] + 0.5) * 64 / by); stg.text(lab, q[0], q[1] + 4, { size: 11, align: 'center', color: '#fff', mono: true }); };
      mk(U.ufov.maxAt, '+'); mk(U.ufov.minAt, '−');
      stg.colorBar(map, { x: stg.w - 28, y: 30, h: Math.min(180, stg.h - 70), min: 0.8 * mm, max: 1.2 * mm, ticks: [0.8 * mm, mm, 1.2 * mm], label: 'Counts' });
    };
    B.upd = () => {
      const own = OWN.flood && OWN.flood.data ? OWN.flood : null;
      if (own) { dims = [own.width, own.height]; img = own.data; }
      else { const fault = MYS ? MYS.fault : s.fault, size = MYS ? MYS.size : s.size; const fl = NM.floodSim({ n: 64, counts: s.counts, fault: fault, size: fault === 'none' ? undefined : size, win: [s.lo / 100, s.hi / 100] }, s.seed); img = fl.data; dims = [64, 64]; }
      U = NM.uniformity(img, dims[0], dims[1], {});
      const base = NM.uniformity(NM.floodSim({ n: 64, counts: own ? U.cfov.mean : s.counts, fault: 'none', win: [s.lo / 100, s.hi / 100] }, 99).data, 64, 64, {}), lim = TEACH.uniAct;
      t.iu.update({ value: U.ufov.iu, state: stateOf(U.ufov.iu, lim, lim * 1.5), sub: own ? 'your image' : 'simulated' }); t.ic.update({ value: U.cfov.iu, state: stateOf(U.cfov.iu, lim * 0.7, lim), sub: 'teaching level ' + lim + ' %' });
      t.du.update({ value: U.ufov.du }); t.dc.update({ value: U.cfov.du }); t.nz.update({ value: base.cfov.iu, sub: 'at about ' + sig(U.cfov.mean, 3) + ' counts per binned pixel' });
      const mid = Math.floor(U.by / 2), sm = [], rw = []; for (let x = 0; x < U.bx; x++) { sm.push([x, U.smooth[mid * U.bx + x]]); rw.push([x, U.binned[mid * U.bx + x]]); }
      ch.set({ x: { label: 'Pixel across the image' }, y: { label: 'Counts per binned pixel', min: 0.7 * U.cfov.mean, max: 1.3 * U.cfov.mean }, series: [lineSeries('Binned', '--s1', rw, { width: 1 }), lineSeries('Smoothed', '--s2', sm)], marks: [{ x: U.ufov.box.x0, label: 'UFOV' }, { x: U.ufov.box.x1 + 1 }], label: 'Counts along the central row' });
      B.alt('Flood image; integral uniformity ' + fx(U.ufov.iu, 1) + ' percent in the useful field of view and ' + fx(U.cfov.iu, 1) + ' percent in the central field'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- bar phantom and system resolution
  function camBars(B, s) {
    const cs = S.cam.coll, rcoll = NM.sysRes(NM.collRes(collOf(cs), cs.keV, cs.b, cs.cc), cs.ri);
    const fw = B.slider(s, 'fwhm', 'System resolution (FWHM)', 2, 14, 0.1, 'mm');
    B.rail('System response', [fw, ui.button({ id: 'nm-bars-fromcoll', label: 'Use the collimator page’s value (' + fx(rcoll, 1) + ' mm)', icon: 'ruler', kind: 'quiet', size: 'small', onClick: () => { s.fwhm = +rcoll.toFixed(1); fw.set(s.fwhm); B.upd(); } }), B.slider(s, 'counts', 'Mean counts per pixel', 50, 5000, 10, '', { log: true })]);
    const ownEl = ownBlock(B, 'bars', 'bar-phantom image', { accept: ['image'], title: 'Your bar-phantom image', help: 'An image of a bar phantom (DICOM, TIFF or PNG). After loading, enter a rectangle of pixels inside one bar pattern, the bar width, and which way the bars run.', sample: () => { const b = NM.barSim({ fwhm: 7, counts: 600 }, 51); return { kind: 'image', fromSample: true, name: 'Sample bar phantom, 160 × 160', width: b.n, height: b.n, data: b.data, spacing: [b.pix, b.pix], meta: { format: 'sample' } }; } }, () => B.upd());
    const roi = { x0: 12, y0: 12, w: 56, h: 56, bar: 4.0, vert: 'v', m0: 1 };
    const rf = (k, l, u, mx) => ui.number({ id: 'nm-bars-own-' + k, label: l, unit: u, value: roi[k], min: 0, max: mx || 4096, step: k === 'bar' || k === 'm0' ? 0.1 : 1, onChange: v => { roi[k] = v; B.upd(); } });
    B.rail('My own data', [ownEl, h('div', { class: 'nm-two' }, rf('x0', 'Left (pixels)', ''), rf('y0', 'Top (pixels)', ''), rf('w', 'Width (pixels)', ''), rf('h', 'Height (pixels)', '')), rf('bar', 'Bar width', 'mm', 30), ui.seg({ id: 'nm-bars-own-vert', label: 'Bars run', items: [['v', 'Vertical'], ['h', 'Horizontal']], value: roi.vert, onChange: v => { roi.vert = v; B.upd(); } }), rf('m0', 'Contrast with no blur (1 = ideal)', '', 1)], { collapsible: true, open: false });
    B.canvas({ label: 'A four-quadrant bar phantom image', aspect: 1, maxH: 540, minH: 280, world: { x0: 0, x1: 160, y0: 0, y1: 160 }, pad: 6 });
    const t = [0, 1, 2, 3].map(q => B.tile('q' + q, 'Bars ' + fx([2.4, 3.2, 4.0, 4.8][q], 1) + ' mm', '% modulation')), te = B.tile('est', 'FWHM estimated from the bars', 'mm', { help: 'From the modulation of each resolved quadrant, assuming a Gaussian blur and ideal bars.' });
    const ch = B.chart('Modulation against bar width, for the system resolution chosen', 'chart', { aspect: 0.5 });
    const own = B.table('own', [{ key: 'q', label: 'My image' }, { key: 'v', label: 'Value', num: true }], { dense: true });
    B.panel('Analysis of my image', own);
    B.panel('The method and what it assumes', B.note([tx('Bars of width w and gaps of width w repeat with period P = 2w. A Gaussian blur of standard deviation σ reduces the fundamental of the bar pattern by exp(-2 π² σ² / P²), so the modulation (amplitude of the fundamental over the mean) is (4 / π) exp(-2 π² σ² / P²) for an ideal pattern. Measuring the modulation therefore gives σ, and the FWHM is 2.355 σ. A pattern is called resolved here when its modulation is at least a quarter of the ideal: that happens when the FWHM is no more than about 1.25 times the bar width (a rule of this program, like a Rayleigh criterion, not a standard).'), tx('It assumes ideal bars with full contrast (lead bars thick enough to stop the photons), a Gaussian blur, and a region wholly inside one bar pattern with whole numbers of periods. Penetration and scatter lower the true contrast: use the "contrast with no blur" box to account for them, or the FWHM comes out too large. The profile along the bars is averaged over the whole length of the region.')]));
    let bs = null, own_ = null;
    B.draw = (c, stg) => {
      const o = OWN.bars && OWN.bars.data ? OWN.bars : null, d = o ? o : bs, n = o ? o.width : bs.n, nh = o ? o.height : bs.n; if (!d) return;
      stg.setWorld({ x0: 0, x1: n, y0: 0, y1: nh });
      const data = o ? o.data : bs.data; let mx = 0, mean = 0; for (let i = 0; i < data.length; i++) { mean += data[i]; if (data[i] > mx) mx = data[i]; } mean /= data.length;
      stg.image({ nx: n, ny: nh, x0: 0.5, y0: 0.5, dx: 1, dy: 1, v: data }, ui.colormap('gray'), { min: 0, max: Math.max(mx * 0.9, 1), smooth: false });
      if (o) { const a = stg.toScreen(roi.x0, roi.y0), b = stg.toScreen(roi.x0 + roi.w, roi.y0 + roi.h); c.save(); c.strokeStyle = BL.css('--lamp') || '#f4b860'; c.lineWidth = 2; c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.restore(); }
      else for (let q = 0; q < 4; q++) { const qx = q % 2, qy = Math.floor(q / 2), p = stg.toScreen(qx * 80 + 40, qy * 80 + 7); stg.text(fx(bs.bars[q], 1) + ' mm', p[0], p[1], { size: 11, align: 'center', color: BL.css('--lamp') || '#f4b860', mono: true }); }
    };
    B.upd = () => {
      bs = NM.barSim({ fwhm: s.fwhm, counts: s.counts }, s.seed); const h2 = bs.half, est = [];
      for (let q = 0; q < 4; q++) { const qx = q % 2, qy = Math.floor(q / 2), r = NM.barAnalysis(bs.data, bs.n, { x0: qx * h2 + 12, y0: qy * h2 + 12, w: h2 - 24, h: h2 - 24 }, bs.bars[q], bs.pix, bs.vertical[q]); t[q].update({ value: 100 * r.modulation, state: r.resolved ? 'good' : 'warn', stateLabel: r.resolved ? 'resolved' : 'not resolved', sub: 'ideal ' + fx(100 * r.ideal, 0) + ' %' }); if (r.resolved && isFinite(r.fwhm)) est.push(r.fwhm); }
      te.update({ value: est.length ? est.reduce((a, b) => a + b, 0) / est.length : NaN, sub: est.length ? 'set: ' + fx(s.fwhm, 1) + ' mm; mean of ' + est.length + ' resolved quadrants' : 'no quadrant resolved' });
      const ws = [], pts = []; for (let w = 1.5; w <= 8; w += 0.25) pts.push([w, 100 * NM.barModulationFromFwhm(s.fwhm, w)]);
      ch.set({ x: { label: 'Bar width', unit: 'mm' }, y: { label: 'Modulation', unit: '%', min: 0, max: 130 }, series: [lineSeries('Model for this FWHM', '--s1', pts), lineSeries('Resolved above', '--ink-3', [[1.5, 100 * NM.barM0 / 4], [8, 100 * NM.barM0 / 4]], { dash: [6, 4], width: 1.2 }), lineSeries('Measured, four quadrants', '--s2', bs.bars.map((w, q) => [w, +t[q].value]), { markers: 'diamond', width: 0 })], label: 'Modulation against bar width' });
      const o = OWN.bars && OWN.bars.data ? OWN.bars : null;
      if (o) { const sp = o.spacing ? (o.spacing[0] + o.spacing[1]) / 2 : 1, r = NM.barAnalysis(o.data, o.width, { x0: Math.round(roi.x0), y0: Math.round(roi.y0), w: Math.round(roi.w), h: Math.round(roi.h) }, roi.bar, sp, roi.vert === 'v', roi.m0); own.setRows([{ q: 'Pixel size used (mm)', v: fx(sp, 3) }, { q: 'Modulation (%)', v: fx(100 * r.modulation, 1) }, { q: 'Ideal modulation (%)', v: fx(100 * r.ideal, 1) }, { q: 'Estimated FWHM (mm)', v: isFinite(r.fwhm) ? fx(r.fwhm, 2) : 'not resolved' }, { q: 'Resolved by the 25 % rule', v: r.resolved ? 'yes' : 'no' }, { q: 'Model for this page: FWHM set (mm)', v: fx(s.fwhm, 1) }]); }
      else own.setRows([{ q: 'No image loaded', v: '–' }]);
      B.alt('Bar phantom image at a resolution of ' + fx(s.fwhm, 1) + ' millimetres'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- dead time
  function camDead(B, s) {
    B.rail('Detector', [B.slider(s, 'tau', 'Dead time τ (typical: a few µs)', 0.5, 10, 0.1, 'µs'), B.seg(s, 'model', 'Model', [['nonpar', 'Non-paralysable'], ['par', 'Paralysable']])]);
    B.rail('Two-source measurement', [B.slider(s, 'n', 'Counts per measurement (about)', 20000, 2000000, 10000, '', { log: true }), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    B.canvas({ label: 'Events in time and the intervals lost to dead time', aspect: 0.34, minH: 190, maxH: 300 });
    const t = { tr: B.tile('tr', 'True rate for 20 % loss', 'kcps'), tau: B.tile('tau', 'τ from the two-source method', 'µs'), tv: B.tile('tv', 'Set τ', 'µs'), mx: B.tile('mx', 'Largest observed rate', 'kcps') };
    const ch = B.chart('Observed against true count rate', 'chart', { aspect: 0.5 });
    const tb = B.table('tbl', [{ key: 'm', label: 'Measurement' }, { key: 'r', label: 'Rate (kcps)', num: true }], { dense: true });
    B.panel('Two-source method, first order', tb);
    B.panel('The models and the method', B.note([tx('Non-paralysable: observed m = n / (1 + n τ), which saturates at 1 / τ. Paralysable: m = n exp(-n τ), which rises to a maximum of 1 / (e τ) at n = 1 / τ and then falls, so a very high rate reads as a low one. The two-source method measures source 1, source 2, both together and the background, and for small losses τ = (m1 + m2 - m12 - mb) / (m12² - m1² - m2²), derived by expanding n = m (1 + m τ) to first order. The counts are random, so the estimate is noisy unless many counts are taken, and it is biased when the loss is large.'), tx('A typical camera dead time is a few microseconds; the sliders cover that range. The true rates are chosen to give about 10 % loss for the two sources together; the first-order formula is biased high once the loss is more than a few percent, and the page also solves the exact equation n1 + n2 = n12 + nb with each rate corrected for the model.')]));
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, r = NM.rng(7), T = 100e-6 * 1; const tau = s.tau * 1e-6, rate = 0.2 / tau * (S.dead_rate || 1), span = 60 * tau * 3;
      c.save(); const y0 = H * 0.3, y1 = H * 0.72, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim');
      let t_ = 0, dead = -1, evs = []; const lam = 0.6 / tau;
      while (t_ < span) { t_ += -Math.log(r.u()) / lam; if (t_ > span) break; const counted = t_ >= dead; if (counted) dead = t_ + tau; else if (s.model === 'par') dead = t_ + tau; evs.push([t_, counted]); }
      for (const e of evs) { const x = 14 + (W - 28) * e[0] / span; c.fillStyle = e[1] ? (BL.css('--good') || '#4c4') : (BL.css('--bad') || '#e55'); c.globalAlpha = 0.18; if (e[1]) c.fillRect(x, y0 - 6, (W - 28) * tau / span, y1 - y0 + 12); c.globalAlpha = 1; c.strokeStyle = e[1] ? ink : (BL.css('--bad') || '#e55'); c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y1); c.lineTo(x, e[1] ? y0 : (y0 + y1) / 2); c.stroke(); }
      c.strokeStyle = dim; c.beginPath(); c.moveTo(14, y1); c.lineTo(W - 14, y1); c.stroke(); c.restore();
      stg.text('Events at 0.6 / τ (a very high rate, to show the effect). Tall ticks are counted; short red ticks arrive within a dead interval (shaded) and are lost.', 14, 16, { size: 11, color: dim, halo: false });
      stg.text(fx(evs.filter(e => e[1]).length, 0) + ' counted of ' + evs.length + ' events', 14, H - 10, { size: 12, color: ink, halo: false });
    };
    B.upd = () => {
      const tau = s.tau * 1e-6, f = s.model === 'par' ? NM.deadPar : NM.deadNonPar, mx = s.model === 'par' ? 1 / (Math.E * tau) : 1 / tau;
      const pts = [], ideal = [], top = 5 / tau; for (let i = 0; i <= 100; i++) { const n = top * i / 100; pts.push([n / 1e3, f(n, tau) / 1e3]); ideal.push([n / 1e3, n / 1e3]); }
      const other = s.model === 'par' ? NM.deadNonPar : NM.deadPar;
      ch.set({ x: { label: 'True rate', unit: 'kcps' }, y: { label: 'Observed rate', unit: 'kcps', min: 0, max: 1.2 * mx / 1e3 }, series: [lineSeries(s.model === 'par' ? 'Paralysable' : 'Non-paralysable', '--s1', pts), lineSeries('The other model', '--s2', pts.map(p => [p[0], other(p[0] * 1e3, tau) / 1e3]), { dash: [5, 3] }), lineSeries('No loss', '--ink-3', ideal, { dash: [3, 4], width: 1.2 })], label: 'Observed against true count rate' });
      // 20 % loss
      let n20 = 0; for (let n = 0; n < top; n += top / 4000) { if (f(n, tau) < 0.8 * n) { n20 = n; break; } }
      t.tr.update({ value: n20 / 1e3 }); t.mx.update({ value: mx / 1e3, sub: s.model === 'par' ? 'then falls' : 'saturates' }); t.tv.update({ value: s.tau });
      // two sources, rates chosen for a combined loss of about 10 %
      const nt = 0.1 / (tau * 0.9), n1 = 0.45 * nt, n2 = 0.55 * nt, nb = 300, T = s.n / ((n1 + n2) * 0.9);
      const R = NM.rng(s.seed), obs = n => R.pois(f(n, tau) * T) / T, m1 = obs(n1 + nb), m2 = obs(n2 + nb), m12 = obs(n1 + n2 + nb), mb = obs(nb);
      const tauF = NM.twoSourceTau(m1, m2, m12, mb), tauE = NM.twoSourceExact(m1, m2, m12, mb, s.model);
      t.tau.update({ value: tauE * 1e6, state: Math.abs(tauE * 1e6 / s.tau - 1) < 0.15 ? 'good' : 'warn', sub: 'solved for the chosen model; set value ' + fx(s.tau, 2) + ' µs' });
      tb.setRows([{ m: 'Source 1 plus background', r: fx(m1 / 1e3, 3) }, { m: 'Source 2 plus background', r: fx(m2 / 1e3, 3) }, { m: 'Both sources plus background', r: fx(m12 / 1e3, 3) }, { m: 'Background', r: fx(mb / 1e3, 3) }, { m: 'Loss with both sources', r: fx(100 * (1 - m12 / (n1 + n2 + nb)), 1) + ' %' }, { m: 'First-order formula, τ (µs)', r: fx(tauF * 1e6, 2) }, { m: 'Exact solution for this model, τ (µs)', r: fx(tauE * 1e6, 2) }]);
      B.alt('Dead time of ' + fx(s.tau, 1) + ' microseconds, ' + (s.model === 'par' ? 'paralysable' : 'non-paralysable') + ' model'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== tab 3: SPECT and PET
  const RC = { ph: null, att: {} };
  function phantom64() { return RC.ph || (RC.ph = NM.phantom('spheres', 64, 0.6, 140.5)); }
  function attFor(P, mode) { const k = P.n + '|' + P.na + '|' + P.span.toFixed(3) + '|' + mode; return RC.att[k] || (RC.att[k] = NM.attenTable(P, phantom64().mu, mode)); }
  function drawGrids(c, stg, panels, titleCol) {
    const dim = BL.css('--screen-dim');
    panels.forEach(p => { stg.image({ nx: p.nx, ny: p.ny, x0: p.x + 0.5 * p.w / p.nx, y0: 0.5 * p.h / p.ny, dx: p.w / p.nx, dy: p.h / p.ny, v: p.v }, ui.colormap(p.map || 'hot'), { min: p.min, max: p.max, smooth: p.smooth !== false, alpha: 1 }); const a = stg.toScreen(p.x, 0); stg.text(p.title, a[0] + 2, a[1] - 5, { size: 11, color: dim, halo: true }); });
  }
  function buildRec(body) {
    const sub = S.rec.sub, st = S.rec[sub], subs = [['spect', 'Reconstruction'], ['pet', 'PET coincidences'], ['tof', 'Time of flight'], ['qc', 'SPECT quality control']];
    const titles = { spect: 'SPECT and PET: reconstruction and attenuation', pet: 'PET: trues, scatter, randoms and the noise-equivalent count rate', tof: 'PET: time of flight', qc: 'SPECT quality control with simulated data' };
    const purposes = { spect: 'Project a phantom, add counting noise, and reconstruct it by filtered back projection or by MLEM; switch attenuation on and correct it.', pet: 'Watch coincidences of three kinds and the count rates they make as the activity rises.', tof: 'How a timing resolution of a few hundred picoseconds narrows the position along each line of response.', qc: 'Centre of rotation, uniformity and sensitivity: the tests, with a fault you can set.' };
    const limits = 'Parallel-beam projections of a 64 by 64 two-dimensional phantom with a uniform attenuating body, a pixel-driven projector with linear interpolation, and no scatter, resolution loss or detector response in the SPECT and PET data. Counting noise is Poisson. The reconstruction code is written for this program. Teaching values of tolerances are marked.';
    const about = [tx('Filtered back projection: each projection is filtered in the frequency domain with the ramp |ν| times a window (Hann or Butterworth, with a cut-off as a fraction of the Nyquist frequency) and then smeared back across the image. The ramp amplifies noise, and the window trades noise against resolution. MLEM: x ← x / s · Aᵀ (y / A x), with A the projector and s = Aᵀ 1 the sensitivity: each pass compares the projection of the current image with the data and corrects the image by the back projection of the ratio. It keeps the image positive and weighs by the counts, but the noise grows with the iteration number, so it is stopped early or smoothed.'),
      tx('Attenuation in SPECT depends on how far each photon travels to the detector, so it differs for opposite views and needs an orbit of 360° to treat symmetrically; the Chang method divides each pixel by the mean over the views of its attenuation factor, a first-order correction, and the iterative way puts the attenuation into the projector. In PET both photons must get out, so the attenuation of a line of response depends only on the total thickness along it: it is the same for every point on the line, and the correction factor exp(+∫μ dl) is exact if the attenuation map is known (from a CT).'),
      tx('Noise-equivalent count rate: NECR = T² / (T + S + k R), with T trues, S scattered and R random coincidences. Randoms rise as the square of the singles rate, so as the activity rises they overtake the trues; dead time then makes the trues fall. The model is the program’s schematic one in the MR and PET page (BL.imaging.necr), reused here.'),
      tx('SUV and partial volume are on the "MR and PET" page, which this page links to rather than repeats.')];
    const B = makeBuilder('rec', sub, titles[sub], purposes[sub], limits, about);
    body.appendChild(B.wb.root);
    B.wb.rail.appendChild(ui.group('Page', [ui.select({ id: 'nm-rec-sub', items: subs, value: sub, onChange: v => { S.rec.sub = v; rebuild(); } })]));
    ({ spect: recSpect, pet: recPet, tof: recTof, qc: recQc })[sub](B, st);
  }

  function recSpect(B, s) {
    const pet = s.mod === 'pet';
    B.rail('Acquisition', [B.seg(s, 'mod', 'Modality', [['spect', 'SPECT'], ['pet', 'PET']], { rebuild: true }), B.slider(s, 'counts', 'Total counts in the slice', 2e4, 5e6, 1e3, '', { log: true, live: false }), B.slider(s, 'na', pet ? 'Angles over 180°' : 'Angles', 24, 120, 4, '', { live: false }),
      pet ? null : B.seg(s, 'orbit', 'Orbit', [[180, '180°'], [360, '360°']]), B.toggle(s, 'att', 'Attenuation in the data (uniform body)')].filter(Boolean));
    B.rail('Rotation of the detector', [B.slider(s, 'view', 'Detector angle shown', 0, pet || s.orbit === 180 ? 180 : 360, 1, '°', { help: 'The detector (or the pair of detectors, for PET) goes round the patient. The row of the sinogram that is highlighted is the projection recorded at this angle.' })]);
    const bRot = ui.button({ id: 'nm-spect-rotate', label: 'Rotate', icon: 'play', kind: 'quiet', onClick: () => { rot = !rot; bRot.setLabel(rot ? 'Stop' : 'Rotate'); } });
    B.tool(bRot); let rot = false;
    B.loop(dt => { if (!rot || paused()) return; const top = pet || s.orbit === 180 ? 180 : 360; s.view = (s.view + 25 * dt) % top; B.stg.redraw(); });
    B.rail('Reconstruction', [B.seg(s, 'alg', 'Method', [['fbp', 'Filtered back projection'], ['mlem', 'MLEM']], { rebuild: true }),
      B.seg(s, 'corr', 'Attenuation correction', [['none', 'None'], ['ac', pet ? 'Correction factors' : 'Chang / in the model']]),
      s.alg === 'fbp' ? B.select(s, 'filt', 'Filter window', [['ramp', 'Ramp only'], ['hann', 'Hann'], ['butter', 'Butterworth']]) : null, s.alg === 'fbp' ? B.slider(s, 'cut', 'Cut-off, fraction of Nyquist', 0.15, 1, 0.01, '', { live: false }) : null,
      s.alg === 'mlem' ? B.slider(s, 'iters', 'Iterations to run', 1, 50, 1, '', { live: false, rebuild: true }) : null, s.alg === 'mlem' ? B.slider(s, 'show', 'Iteration shown', 1, s.iters, 1, '') : null].filter(Boolean));
    B.canvas({ label: 'The phantom, its sinogram and the reconstruction', aspect: 0.4, minH: 210, maxH: 420, world: { x0: 0, x1: 216, y0: 0, y1: 64 }, pad: { l: 4, r: 4, t: 18, b: 4 } });
    const t = { hot: B.tile('hot', 'Large hot lesion: contrast recovery', '%', { help: 'The ratio of the lesion to background, less one, over the true ratio less one (true ratio 4).' }), h2: B.tile('h2', 'Small hot lesion: contrast recovery', '%'), cold: B.tile('cold', 'Cold lesion: contrast', '%'), nz: B.tile('nz', 'Background noise', '%', { help: 'Standard deviation over mean in a uniform region.' }), rm: B.tile('rm', 'RMS error in the body', '') };
    const ch = B.chart('Contrast recovery against background noise', 'chart', { aspect: 0.5 });
    B.panel('Reading the trade-off', B.note([tx('Each point is one reconstruction of this noisy data set. A smoother filter or fewer iterations move left (less noise) and down (less contrast); the aim is a good recovery of the small lesion at a noise a reader can accept. Compare the two methods at equal noise.'), tx('With attenuation on and no correction the centre of the body is dark (the counts from deep tissue are lost) and the hot lesions near the edge look brighter than deep ones; after correction the background is flat again. The scale of the images is the fraction of the true background.')]));
    let cache = null;
    function run() {
      const ph = phantom64(), span = pet || s.orbit === 180 ? Math.PI : 2 * Math.PI, P = NM.projector(64, s.na, span), R = NM.rng(s.seed);
      const attD = s.att ? attFor(P, pet ? 'pet' : 'spect') : null;
      const clean = NM.project(P, ph.act, attD), noisy = NM.noisySino(clean, s.counts, R).y;
      let rec, snaps = null;
      const acf = pet && s.corr === 'ac' && s.att ? NM.acfSino(P, ph.mu) : null, y = acf ? noisy.map((v, i) => v * acf[i]) : noisy;
      const chang = !pet && s.corr === 'ac' && s.att && s.alg === 'fbp' ? attFor(P, 'spect') : null;
      if (s.alg === 'fbp') rec = NM.fbp(P, y, s.filt, s.cut, chang);
      else { const m = NM.mlem(P, y, !pet && s.corr === 'ac' && s.att ? attFor(P, 'spect') : null, s.iters, null); snaps = m.snaps; rec = snaps[Math.min(s.show, s.iters)]; }
      cache = { ph: ph, P: P, sino: noisy, rec: rec, snaps: snaps, y: y, chang: chang, acf: !!acf };
    }
    B.draw = (c, stg) => {
      if (!cache) return;
      const m = NM.reconMetrics(cache.rec, cache.ph), sc = m.bg > 0 ? 1 / m.bg : 1, rv = Float64Array.from(cache.rec, v => v * sc);
      let mx = 0; for (const v of cache.sino) if (v > mx) mx = v;
      drawGrids(c, stg, [{ x: 0, w: 64, h: 64, nx: 64, ny: 64, v: cache.ph.act, min: 0, max: 4.5, title: 'True activity' }, { x: 76, w: 64, h: 64, nx: cache.P.nb, ny: cache.P.na, v: cache.sino, min: 0, max: mx * 0.8, title: 'Sinogram (angle down, position across)', map: 'gray' }, { x: 152, w: 64, h: 64, nx: 64, ny: 64, v: rv, min: 0, max: 4.5, title: (s.alg === 'fbp' ? 'Filtered back projection' : 'MLEM, iteration ' + Math.min(s.show, s.iters)) }]);
      // the detector at the angle shown, and its row of the sinogram
      const P = cache.P, span = P.span, a = clamp(Math.round(s.view / (span * 180 / Math.PI) * P.na), 0, P.na - 1), th = span * a / P.na, cth = Math.cos(th), sth = Math.sin(th), dx = -sth, dy = cth;
      c.save(); c.strokeStyle = BL.css('--lamp') || '#f4b860'; c.lineWidth = 2;
      const tip = (u, v) => stg.toScreen(32 + u, 32 - v);
      const L = 29, ux = cth, uy = sth, off = 30;
      const p1 = tip(dx * off - ux * L, dy * off - uy * L), p2 = tip(dx * off + ux * L, dy * off + uy * L), q1 = tip(dx * (off - 3), dy * (off - 3)), q2 = tip(0, 0);
      c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.stroke(); c.setLineDash([3, 3]); c.lineWidth = 1; c.beginPath(); c.moveTo(q2[0], q2[1]); c.lineTo(q1[0], q1[1]); c.stroke(); c.setLineDash([]);
      const r1 = stg.toScreen(76, 64 * (a + 0.5) / P.na), r2 = stg.toScreen(140, 64 * (a + 0.5) / P.na); c.lineWidth = 2; c.beginPath(); c.moveTo(r1[0], r1[1]); c.lineTo(r2[0], r2[1]); c.stroke(); c.restore();
      stg.text('detector at ' + fx(th * 180 / Math.PI, 0) + '°', p1[0], Math.min(stg.h - 6, p1[1] + 16), { size: 11, color: BL.css('--lamp'), halo: true });
    };
    B.upd = what => {
      if (!cache || what !== 'show') run();
      else { cache.rec = cache.snaps[Math.min(s.show, s.iters)] || cache.rec; }
      const m = NM.reconMetrics(cache.rec, cache.ph);
      // nm-spect-tradeoff: the start (filtered back projection, Hann 0.6, 300,000 counts) recovers about 72 % of the small lesion at about 6 %
      // noise, short of the 82 % asked for, so the trainee has to change the filter, the method or the counts. The error is the larger of
      // the shortfall in recovery (against 82 %) and the excess noise (against 10 %), each as a fraction of its limit; progress is the share
      // of the way from the start's error to none (0 at the start, where it was 87 % as a measure of closeness). A change of less than a
      // fiftieth of the way is no movement.
      if (!pet && !startBase.spect && !spectMoved(s)) startBase.spect = { rc: 100 * m.hot2CRC, nz: 100 * m.noise };
      if (!pet && spectMoved(s)) {
        const rc = 100 * m.hot2CRC, nz = 100 * m.noise, err = (r, n) => Math.max(0, (82 - r) / 82, (n - 10) / 10), B0 = startBase.spect || { rc: 72, nz: 5.9 }, e0 = err(B0.rc, B0.nz);
        const part = e0 > 0 ? (e0 - err(rc, nz)) / e0 : 0;
        mstep('nm-spect-tradeoff', 0); mprog('nm-spect-tradeoff', part < 0.02 ? 0 : part, 'Recovery ' + fx(rc, 0) + ' %, noise ' + fx(nz, 1) + ' %');
        if (rc >= 82 && nz <= 10) mstep('nm-spect-tradeoff', 1); if (rc >= 86 && nz <= 8) mstep('nm-spect-tradeoff', 2);
        if (rc >= 82 && nz <= 10) mdone('nm-spect-tradeoff', { stars: rc >= 92 && nz <= 5 ? 3 : rc >= 86 && nz <= 8 ? 2 : 1, value: +rc.toFixed(0), unit: '% recovery', note: 'Background noise ' + fx(nz, 1) + ' %' }); }
      t.hot.update({ value: 100 * m.hotCRC, sub: 'ratio to background ' + fx(m.hotRatio, 2) }); t.h2.update({ value: 100 * m.hot2CRC }); t.cold.update({ value: 100 * m.coldCRC, sub: '100 % is fully cold' }); t.nz.update({ value: 100 * m.noise }); t.rm.update({ value: m.rmse, sub: 'background set to 1' });
      // trade-off curves
      const pts = [], fb = [];
      if (s.alg === 'mlem' && cache.snaps) for (const k of Object.keys(cache.snaps)) { const q = NM.reconMetrics(cache.snaps[k], cache.ph); pts.push([100 * q.noise, 100 * q.hot2CRC, +k]); }
      const P = cache.P, yy = cache.y;
      for (const cut of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85, 1]) { const q = NM.reconMetrics(NM.fbp(P, yy, s.filt, cut, cache.chang), cache.ph); fb.push([100 * q.noise, 100 * q.hot2CRC]); }
      pts.sort((a, b) => a[2] - b[2]);
      ch.set({ x: { label: 'Background noise (s.d. over mean)', unit: '%' }, y: { label: 'Small hot lesion: contrast recovery', unit: '%', min: 0, max: 110 }, series: [lineSeries('Filtered back projection, cut-off 0.2 to 1', '--s1', fb.sort((a, b) => a[0] - b[0]), { markers: 'circle' })].concat(pts.length ? [lineSeries('MLEM, iterations 1 to ' + s.iters, '--s2', pts.map(p => [p[0], p[1]]), { markers: 'diamond' })] : []), label: 'Contrast recovery of the small lesion against background noise' });
      B.alt('Reconstruction of a phantom with two hot lesions and one cold lesion; large hot lesion recovery ' + fx(100 * m.hotCRC, 0) + ' percent'); B.stg.redraw();
    };
    B.upd();
  }

  // nm-spect-tradeoff (W1F-03): scored only once the filter cut-off, the reconstruction method or its iterations, or the counts differ from the
  // starting set-up (the preset 'rec-fbp': filtered back projection, Hann, cut-off 0.6, 300,000 counts). The number of angles and the orbit on
  // their own earn nothing. Measured with the page's own functions over 100 noise draws (seeds 1 to 100, 64 angles over 180 degrees): the
  // starting reconstruction recovers the small lesion at a mean of 72.0 % with a draw-to-draw standard deviation of 2.8 % (noise 5.9 %, sd 1.3).
  // The first star needs 82 %, which is 10.0 points or 3.6 standard deviations above that mean. Settings that reach each level on the page's
  // own draw (seed 2): MLEM at 12 iterations gives 88.4 % at 9.0 % noise (one star); Hann 0.85 with 1,000,000 counts gives 88.1 % at 6.9 %
  // (two stars, 86 % at 8 %); Hann 1.0 with 3,000,000 counts gives 93.8 % at 4.5 % (three stars, 92 % at 5 %).
  const SPECT_START = { alg: 'fbp', filt: 'hann', cut: 0.6, counts: 3e5 };
  // (a slider re-entered at the value it shows, 490 on the counts slider, is a hair away from 300,000: within 2 % of the counts and 0.004 of the cut-off is the start)
  const spectMoved = q => q.alg !== SPECT_START.alg || q.filt !== SPECT_START.filt || Math.abs(q.cut - SPECT_START.cut) > 0.004 || Math.abs(q.counts / SPECT_START.counts - 1) > 0.02;

  // ---- PET coincidences
  function recPet(B, s) {
    B.rail('Scanner and patient', [B.slider(s, 'a', 'Activity in the field of view (arbitrary units)', 5, 1000, 5, ''), B.slider(s, 'sf', 'Scatter fraction S / T', 0.05, 0.8, 0.01, ''), B.slider(s, 'win', 'Coincidence window', 2, 12, 0.5, 'ns', { help: 'The randoms rate is proportional to the window: halving it halves the randoms at a given singles rate.' }), B.slider(s, 'ad', 'Dead-time scale (activity)', 100, 2000, 10, ''), B.seg(s, 'k', 'Randoms in the NECR', [[1, 'k = 1'], [2, 'k = 2']])]);
    const bPlay = ui.button({ id: 'nm-pet-play', label: 'Play', icon: 'play', kind: 'primary', onClick: () => { playing = !playing; bPlay.setLabel(playing ? 'Pause' : 'Play'); } }), bClr = ui.button({ id: 'nm-pet-clear', label: 'Clear', icon: 'reset', kind: 'quiet', onClick: () => { evs = []; tal = { T: 0, S: 0, R: 0 }; B.upd(); } });
    B.tool(bPlay); B.tool(bClr);
    const pgP = predictGroup({ id: 'nm-pr-randoms', title: 'Predict first', prompt: 'Halve the coincidence window at the same activity. By what factor does the randoms rate change?', unit: '×', tolerance: 0.15,
      actual: () => NM.necr(s.a, Object.assign({}, o(), { ax: 300 * 4 / (s.win / 2) })).R / NM.necr(s.a, o()).R,
      explain: a => 'The model: ' + fx(a, 2) + ' ×. A random coincidence is two unrelated photons arriving within the window, so the randoms rate is proportional to the window: halve it and the randoms halve, while the trues stay the same.' });
    if (pgP) B.wb.rail.appendChild(pgP);
    B.canvas({ label: 'A detector ring with true, scattered and random coincidences', aspect: 0.62, minH: 260, maxH: 480, zoom: false });
    const t = { T: B.tile('T', 'Trues', 'rate units'), S: B.tile('S', 'Scattered', 'rate units'), R: B.tile('R', 'Randoms', 'rate units'), N: B.tile('N', 'NECR', 'rate units'), pk: B.tile('pk', 'NECR peaks at', '', { help: 'Above this activity the extra injected activity makes the image noisier, not better.' }) };
    const ch = B.chart('Count rates against activity', 'chart', { aspect: 0.5 }), ch2 = B.chart('Recovery of a hot sphere against its diameter, PET and SPECT', 'chart2', { aspect: 0.5 });
    B.panel('SUV and partial volume', B.note([tx('The quantitative side of PET is on the MR and PET page, which this lab uses rather than repeats: the standardised uptake value with its sources of error, and the loss of apparent uptake in a small lesion. The chart above comes from that page’s recovery function, for a Gaussian system response of 6 mm FWHM for PET and 14 mm for SPECT (both typical values).'), h('p', null, h('a', { href: '#imaging-pet', id: 'nm-pet-link-suv', text: 'Open the SUV calculator' }), ' · ', h('a', { href: '#imaging-pve', id: 'nm-pet-link-pve', text: 'Open the partial-volume page' }))]));
    B.panel('The three kinds of coincidence', B.note([tx('A true coincidence: both annihilation photons escape without scattering and are detected in the window; the line between the detectors passes through the annihilation. A scattered coincidence: one or both photons changed direction, so the line misses the annihilation and the image is blurred. A random coincidence: two photons from different annihilations arrive within the window; the line joins unrelated points. In the picture, a full line is a true, a dashed line a scatter (its true path is also drawn) and a dotted line a random.'), tx('Because the scatter fraction and the window are set here as numbers, they stand for a given scanner and object: a larger patient scatters more; a faster crystal allows a narrower window.')]));
    let playing = false, evs = [], tal = { T: 0, S: 0, R: 0 }, acc = 0;
    const rr = NM.rng(s.seed), R0 = 3, ring = 1;
    const ax = () => 300 * 4 / s.win, o = () => ({ ad: s.ad, sf: s.sf, ax: ax(), k: s.k });
    function spawn() {
      const r = NM.necr(s.a, o()), tot = r.T + r.S + r.R, u = rr.u() * tot, ang = () => rr.u() * 2 * Math.PI, pos = () => { const q = Math.sqrt(rr.u()) * 0.55, a = ang(); return [q * Math.cos(a), q * Math.sin(a)]; };
      let e;
      if (u < r.T) { const p = pos(), a = ang(); e = { k: 'T', p: p, a: [a, a + Math.PI] }; }
      else if (u < r.T + r.S) { const p = pos(), a = ang(), b = a + Math.PI + (rr.u() - 0.5) * 1.4; e = { k: 'S', p: p, a: [a, b], true: a + Math.PI }; }
      else { const p = pos(), q = pos(); e = { k: 'R', p: p, q: q, a: [ang(), ang()] }; }
      e.age = 0; evs.push(e); tal[e.k]++; if (evs.length > 26) evs.shift();
    }
    B.loop(dt => { if (!playing || paused()) return; acc += dt; let n = 0; while (acc > 0.1 && n++ < 3) { acc -= 0.1; spawn(); } for (const e of evs) e.age += dt; B.stg.redraw(); B.upd('tally'); });
    if (rm()) for (let i = 0; i < 24; i++) spawn();
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, cx = W / 2, cy = H / 2, Rr = Math.min(W, H) * 0.44, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), line = BL.css('--screen-line');
      const hit = (p, a) => [cx + Rr * Math.cos(a), cy - Rr * Math.sin(a)], pt = p => [cx + p[0] * Rr, cy - p[1] * Rr];
      c.save(); for (let k = 0; k < 48; k++) { const a = 2 * Math.PI * k / 48; c.fillStyle = ui.mat('crystal'); c.globalAlpha = 0.8; c.save(); c.translate(cx + (Rr + 8) * Math.cos(a), cy - (Rr + 8) * Math.sin(a)); c.rotate(-a); c.fillRect(-6, -6, 12, 12); c.restore(); }
      c.globalAlpha = 1; c.fillStyle = ui.mat('water'); c.globalAlpha = 0.35; c.beginPath(); c.arc(cx, cy, Rr * 0.58, 0, 6.3); c.fill(); c.globalAlpha = 1; c.strokeStyle = line; c.beginPath(); c.arc(cx, cy, Rr * 0.58, 0, 6.3); c.stroke();
      const col = { T: BL.css('--ss1') || '#4aa3e0', S: BL.css('--ss2') || '#e8903b', R: BL.css('--ss3') || '#5ac' };
      for (const e of evs) {
        const fade = rm() ? 0.8 : Math.max(0.12, 1 - e.age / 2.6); c.globalAlpha = fade; c.strokeStyle = col[e.k]; c.lineWidth = 1.6;
        if (e.k === 'T') { const a = hit(e.p, e.a[0]), b = hit(e.p, e.a[1]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
        else if (e.k === 'S') { const p = pt(e.p), a = hit(e.p, e.a[0]), b = hit(e.p, e.a[1]), m = [(p[0] + a[0]) / 2, (p[1] + a[1]) / 2]; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]); c.globalAlpha = fade * 0.55; c.lineWidth = 1; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(m[0], m[1]); c.lineTo(b[0], b[1]); c.stroke(); }
        else { const a = hit(e.p, e.a[0]), b = hit(e.q, e.a[1]); c.setLineDash([2, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]); }
        c.globalAlpha = 1;
      }
      c.restore();
      let x = 12; for (const [k, name] of [['T', 'True'], ['S', 'Scatter'], ['R', 'Random']]) { c.fillStyle = col[k]; c.fillRect(x, 12, 16, 4); stg.text(name + ' ' + tal[k], x + 22, 18, { size: 11, color: ink, halo: false }); x += 100; }
    };
    B.upd = what => {
      const r = NM.necr(s.a, o());
      t.T.update({ value: r.T }); t.S.update({ value: r.S }); t.R.update({ value: r.R, sub: fx(100 * r.R / (r.T + r.S + r.R), 1) + ' % of all coincidences' }); t.N.update({ value: r.necr });
      if (what === 'tally') return;
      let best = 0, bestA = 0; const A = [], T = [], Sx = [], Rx = [], N = [];
      for (let a = 0; a <= 1000; a += 10) { const q = NM.necr(a, o()); A.push(a); T.push([a, q.T]); Sx.push([a, q.S]); Rx.push([a, q.R]); N.push([a, q.necr]); if (q.necr > best) { best = q.necr; bestA = a; } }
      t.pk.update({ value: bestA, sub: 'NECR ' + sig(best, 3) + ' there' });
      // nm-necr-peak: the set-up starts at an activity of 100, half the peak at 200, so its distance from the peak is 50 % (the old progress,
      // 1 - distance, showed 50 % at the start). Progress is the share of the way from that distance to the 10 % asked for, 0 at the start;
      // the first step is a move of the activity from the starting value.
      if (bestA > 0) {
        const e = Math.abs(s.a - bestA) / bestA; if (!startBase.necr) startBase.necr = { e: e, a: s.a };
        const e0 = startBase.necr.e;
        mprog('nm-necr-peak', e0 > 0.1 ? (e0 - e) / (e0 - 0.1) : 0, 'Activity ' + s.a + ', peak at ' + bestA);
        if (s.a !== startBase.necr.a) mstep('nm-necr-peak', 0); if (e <= 0.2) mstep('nm-necr-peak', 1); if (e <= 0.1) mstep('nm-necr-peak', 2);
        if (e <= 0.2) mdone('nm-necr-peak', { stars: e <= 0.05 ? 3 : e <= 0.1 ? 2 : 1, value: s.a, unit: 'arb.', note: 'The peak is at ' + bestA }); }
      ch.set({ x: { label: 'Activity in the field of view', unit: 'arb.' }, y: { label: 'Count rate', unit: 'arb.' }, series: [lineSeries('Trues', '--s1', T), lineSeries('Scattered', '--s2', Sx), lineSeries('Randoms', '--s3', Rx), lineSeries('NECR', '--s4', N, { width: 2.4 })], marks: [{ x: s.a, label: 'now' }], label: 'Trues, scattered, randoms and NECR against activity' });
      if (BL.imaging && BL.imaging.recovery) { const Ds = []; for (let d = 4; d <= 60; d += 2) Ds.push(d); ch2.set({ x: { label: 'Sphere diameter', unit: 'mm' }, y: { label: 'Recovery of the peak', unit: '%', min: 0, max: 105 }, series: [lineSeries('PET, FWHM 6 mm', '--s1', Ds.map(d => [d, 100 * BL.imaging.recovery(d, 6)])), lineSeries('SPECT, FWHM 14 mm', '--s2', Ds.map(d => [d, 100 * BL.imaging.recovery(d, 14)]))], label: 'Recovery of the peak of a hot sphere against its diameter' }); }
      B.alt('Count rates at activity ' + s.a + ': trues ' + fx(r.T, 1) + ', scatter ' + fx(r.S, 1) + ', randoms ' + fx(r.R, 1)); B.stg.redraw();
    };
    B.upd();
  }

  // ---- time of flight
  function recTof(B, s) {
    B.rail('Detector and patient', [B.slider(s, 'dt', 'Timing resolution (FWHM)', 50, 800, 5, 'ps'), B.slider(s, 'D', 'Patient diameter', 15, 50, 0.5, 'cm')]);
    B.canvas({ label: 'A line of response with its time-of-flight uncertainty', aspect: 0.5, minH: 240, maxH: 420 });
    const t = { dx: B.tile('dx', 'Position along the line (FWHM)', 'cm', { help: 'Delta x = c Delta t / 2, with c = 29.98 cm per ns.' }), g: B.tile('g', 'Gain in variance', '', { help: 'About D over Delta x for a uniform object, when Delta x is smaller than D.' }), s: B.tile('s', 'Gain in signal to noise', ''), e: B.tile('e', 'Equivalent', '', { sub: 'ratio of Delta x to D' }) };
    const ch = B.chart('Gain in variance against timing resolution, three patient sizes', 'chart', { aspect: 0.5 });
    B.panel('How it works', B.note([tx('The two photons reach the detectors at times that differ by 2 d / c, where d is the distance of the annihilation from the middle of the line. Measuring the difference to a timing resolution Δt locates the annihilation along the line to Δx = c Δt / 2 (FWHM): 600 ps gives 9 cm, 200 ps gives 3 cm. Without it the position is uniformly uncertain over the whole length in the patient, D; with it, each event is spread over only Δx. The variance of a uniform region of the image then falls by about D / Δx (the model of Budinger and of Conti: derived for a uniform object and a Gaussian kernel, so approximate), and the signal to noise by its square root.'), tx('The gain is largest for large patients and fast detectors, and it speeds convergence in iterative reconstruction. The sums on this page are a first-order estimate, not a simulation of a reconstruction.')]));
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), lamp = BL.css('--lamp') || '#f4b860', Rr = Math.min(W * 0.45, H * 0.46), cx = W / 2, cy = H / 2, k = Rr / 30;
      const r = NM.tof(s.dt, s.D), dxp = r.dx * k, Rp = s.D / 2 * k;
      c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, Rr, 0, 6.3); c.stroke();
      c.fillStyle = ui.mat('water'); c.globalAlpha = 0.4; c.beginPath(); c.arc(cx, cy, Rp, 0, 6.3); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = dim; c.lineWidth = 1; c.beginPath(); c.moveTo(cx - Rr, cy); c.lineTo(cx + Rr, cy); c.stroke();
      c.fillStyle = BL.css('--ss1') || '#4aa3e0'; c.beginPath(); const sg = dxp / 2.3548; c.moveTo(cx - Rr, cy);
      for (let x = -Rr; x <= Rr; x += 2) { const xv = x - Rr * 0.28, yv = Math.min(1, Rp * 0 + 1) * Math.exp(-0.5 * (xv / Math.max(2, sg)) ** 2) * Rr * 0.5; c.lineTo(cx + x, cy - yv); } c.lineTo(cx + Rr, cy); c.closePath(); c.globalAlpha = 0.6; c.fill(); c.globalAlpha = 1;
      c.fillStyle = lamp; c.beginPath(); c.arc(cx - Rr * 0.28, cy, 5, 0, 6.3); c.fill(); c.restore();
      stg.dim(cx - Rr * 0.28 - dxp / 2, cy + 26, cx - Rr * 0.28 + dxp / 2, cy + 26, 'Δx = ' + fx(r.dx, 1) + ' cm', { labelGap: 14 });
      stg.dim(cx - Rp, cy + Rr * 0.86, cx + Rp, cy + Rr * 0.86, 'patient D = ' + fx(s.D, 0) + ' cm', { labelGap: 14 });
      stg.text('Probability along the line, given the timing', 10, 18, { size: 11, color: dim, halo: false });
    };
    B.upd = () => {
      const r = NM.tof(s.dt, s.D); t.dx.update({ value: r.dx }); t.g.update({ value: r.gain, sub: r.dx >= s.D ? 'no gain: the line is no better localised than the patient' : '' }); t.s.update({ value: r.snr }); t.e.update({ value: r.dx / s.D, format: v => fx(v, 2) });
      const ds = []; for (let d = 50; d <= 800; d += 25) ds.push(d);
      ch.set({ x: { label: 'Timing resolution', unit: 'ps' }, y: { label: 'Gain in variance', min: 1 }, series: [20, 35, 50].map((D, i) => lineSeries('Patient ' + D + ' cm', ['--s1', '--s2', '--s3'][i], ds.map(d => [d, NM.tof(d, D).gain]))), marks: [{ x: s.dt, label: 'now' }], label: 'Gain in variance against timing resolution' });
      B.alt('Time of flight localises the annihilation to ' + fx(r.dx, 1) + ' centimetres along the line; gain in variance ' + fx(r.gain, 1)); B.stg.redraw();
    };
    B.upd();
  }

  // ---- SPECT QC
  function recQc(B, s) {
    B.rail('Test', [B.seg(s, 'test', 'Test', [['cor', 'Centre of rotation'], ['uni', 'Uniformity'], ['sens', 'Sensitivity']], { rebuild: true })]);
    if (s.test === 'cor') B.rail('Fault', [B.slider(s, 'off', 'Centre-of-rotation offset', -4, 4, 0.05, 'pixels'), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    else if (s.test === 'uni') B.rail('Fault', [B.slider(s, 'err', 'Sensitivity error of a strip of detector', -30, 30, 1, '%', { help: 'Four bins of the detector, in every projection, read too high or too low by this much. The result is a ring in the slice.' }), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    else B.rail('Camera', [B.select(s, 'sensKey', 'Collimator', ['lehr', 'legp', 'he'].map(k => [k, COLL[k].n])), B.slider(s, 'sensWin', 'Window width', 5, 30, 1, '%'), B.slider(s, 'err', 'Loss of sensitivity from the baseline', -30, 30, 1, '%'), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    B.canvas({ label: 'The QC data and its reconstruction', aspect: 0.4, minH: 210, maxH: 420, world: { x0: 0, x1: 144, y0: 0, y1: 64 }, pad: { l: 4, r: 4, t: 18, b: 4 } });
    const ch = B.chart(s.test === 'cor' ? 'Centroid of the point source in each projection' : s.test === 'uni' ? 'Profile through the centre of the reconstructed slice' : 'Counts and the baseline', 'chart', { aspect: 0.5 });
    const t = s.test === 'cor' ? { o: B.tile('o', 'Estimated offset', 'pixels'), mm: B.tile('mm', 'Estimated offset', 'mm', { sub: 'at 6 mm per pixel' }), r: B.tile('r', 'Scatter of the centroids about the fit', 'pixels'), v: B.tile('v', 'Verdict', '') } : s.test === 'uni' ? { iu: B.tile('iu', 'Integral uniformity, central 75 %', '%'), nz: B.tile('nz', 'Noise alone', '%'), v: B.tile('v', 'Verdict', '') } : { m: B.tile('m', 'Measured sensitivity', 'cps per MBq'), b: B.tile('b', 'Baseline', 'cps per MBq'), d: B.tile('d', 'Change', '%'), v: B.tile('v', 'Verdict', '') };
    B.panel('The test and its limits', B.note([s.test === 'cor' ? tx('A point source away from the axis traces a sine wave in the sinogram. The centroid of each projection, fitted by C + A cos θ + B sin θ, gives the measured centre of rotation C; its difference from the middle of the detector is the offset to correct. An offset blurs a point into a ring or a tuning fork when it is reconstructed. The action level on the tile (half a pixel) is this program’s teaching value.') : s.test === 'uni' ? tx('A uniform cylinder is reconstructed. A detector region that reads wrongly is seen at the same place in every projection, so it back-projects into a ring about the axis of rotation, whatever the size of the error. The integral uniformity is taken as for the planar test over the central 75 % of the cylinder after a 3 by 3 smoothing; the 10 % level on the tile is this program’s teaching value. Counts enough to make the noise-alone figure small are needed, or the ring cannot be seen.') : tx('Sensitivity is the count rate per unit activity of a source in a standard geometry; a loss from the baseline taken at acceptance means a crystal, tube, window or electronic problem. The expected value here is the geometric efficiency of the collimator on the previous pages (a source at 10 cm), times the crystal and window shares of typical values (85 % and 90 %), times the yield of Tc-99m (88.5 % read for the 140.5 keV line); the 10 % level is a teaching value.'), GIVEN]));
    let cache = null;
    function run() {
      if (s.test === 'cor') { const r = NM.corSim(s.off, { counts: 40000 }, s.seed), P = r.P, y = r.sino; cache = { r: r, rec: NM.fbp(P, y, 'hann', 0.9) }; }
      else if (s.test === 'uni') { const u = NM.uniSim({ err: s.err / 100, counts: 1e7 }, s.seed), b = NM.uniSim({ err: 0, counts: 1e7 }, s.seed + 1); cache = { u: u, b: b }; }
      else { const cl = COLL[s.sensKey], ws = NM.windowStats(NM.spectrum(NM.LINESETS.tc99m, { r0: 0.095, spr: 0.6 }), 140.5 * (1 - s.sensWin / 200), 140.5 * (1 + s.sensWin / 200)), q = NM.planarSens(cl, 140.5, 0.885, ws.primShare, 0.85, 100), R = NM.rng(s.seed); cache = { q: q, base: q.cpsPerMBq, meas: q.cpsPerMBq * (1 + s.err / 100) * (1 + R.g() * 0.004) }; }
    }
    B.draw = (c, stg) => {
      if (!cache) return;
      if (s.test === 'cor') { const r = cache.r; let mx = 0; for (const v of r.sino) if (v > mx) mx = v; drawGrids(c, stg, [{ x: 0, w: 64, h: 64, nx: r.P.nb, ny: r.P.na, v: r.sino, min: 0, max: mx, title: 'Sinogram of the point source', map: 'gray' }, { x: 80, w: 64, h: 64, nx: 64, ny: 64, v: cache.rec, min: 0, max: Math.max.apply(null, cache.rec) * 0.9, title: 'Reconstructed point source' }]); }
      else if (s.test === 'uni') { const u = cache.u, m = u.mean; drawGrids(c, stg, [{ x: 0, w: 64, h: 64, nx: 64, ny: 64, v: u.rec, min: m * 0.85, max: m * 1.15, title: 'Uniform cylinder, window ±15 %' }, { x: 80, w: 64, h: 64, nx: 64, ny: 64, v: cache.b.rec, min: m * 0.85, max: m * 1.15, title: 'The same with no fault' }]); }
      else { const W = stg.w, H = stg.h, f = cache.meas / cache.base, x0 = 40, bw = W - 90, y0 = H / 2; c.save(); c.fillStyle = BL.css('--ss1') || '#4aa3e0'; c.fillRect(x0, y0 - 24, bw * 0.5 * Math.min(1.5, f), 20); c.fillStyle = BL.css('--screen-dim'); c.fillRect(x0, y0 + 8, bw * 0.5, 20); c.restore(); stg.text('Measured ' + sig(cache.meas, 4) + ' cps/MBq', x0 + 6, y0 - 9, { size: 12, halo: false }); stg.text('Baseline ' + sig(cache.base, 4) + ' cps/MBq', x0 + 6, y0 + 23, { size: 12, halo: false }); }
    };
    B.upd = () => {
      run();
      if (s.test === 'cor') { const r = cache.r, a = Math.abs(r.offset); t.o.update({ value: r.offset, state: stateOf(a, TEACH.corAct * 0.6, TEACH.corAct), sub: 'set ' + fx(s.off, 2) + ' pixels; teaching action level ±' + TEACH.corAct }); t.mm.update({ value: r.offset * 6 }); t.r.update({ value: r.rms }); t.v.update({ value: a > TEACH.corAct ? 'Fail' : 'Pass', state: a > TEACH.corAct ? 'bad' : 'good' });
        const th = [], pts = [], fit = []; for (let i = 0; i < r.centroid.length; i++) { const ang = 360 * i / r.centroid.length; pts.push([ang, r.centroid[i] - r.P.ct]); fit.push([ang, r.fit[0] - r.P.ct + r.fit[1] * r.P.co[i] + r.fit[2] * r.P.si[i]]); }
        ch.set({ x: { label: 'Projection angle', unit: '°' }, y: { label: 'Centroid, from the middle of the detector', unit: 'pixels' }, series: [lineSeries('Measured centroid', '--s1', pts, { markers: 'circle', width: 0.5 }), lineSeries('Fit C + A cos + B sin', '--s2', fit, { dash: [5, 3] })], label: 'Centroid against projection angle with the fitted sine wave' }); }
      else if (s.test === 'uni') { const u = cache.u, b = cache.b; t.iu.update({ value: u.iu, state: stateOf(u.iu, 10 * 0.6, 10), sub: 'teaching level 10 %' }); t.nz.update({ value: b.iu }); t.v.update({ value: u.iu > 10 ? 'Fail' : 'Pass', state: u.iu > 10 ? 'bad' : 'good' });
        const n = 64, mid = 32, a = [], z = []; for (let x = 8; x < 56; x++) { a.push([x - 32, u.rec[mid * n + x] / u.mean]); z.push([x - 32, b.rec[mid * n + x] / b.mean]); }
        ch.set({ x: { label: 'Position across the cylinder', unit: 'pixels' }, y: { label: 'Reconstructed value over the mean', min: 0.8, max: 1.2 }, series: [lineSeries('With the fault', '--s1', a), lineSeries('No fault', '--s2', z, { dash: [5, 3] })], label: 'Central profile of the reconstructed cylinder' }); }
      else { const d = 100 * (cache.meas / cache.base - 1); t.m.update({ value: cache.meas }); t.b.update({ value: cache.base, sub: 'collimator ' + COLL[s.sensKey].n }); t.d.update({ value: d, state: stateOf(Math.abs(d), TEACH.sensAct * 0.6, TEACH.sensAct) }); t.v.update({ value: Math.abs(d) > TEACH.sensAct ? 'Fail' : 'Pass', state: Math.abs(d) > TEACH.sensAct ? 'bad' : 'good' }); ch.set({ x: { label: '' }, y: { label: 'Sensitivity', unit: 'cps per MBq', min: 0 }, series: [lineSeries('Measured', '--s1', [[1, cache.meas]], { type: 'bars' }), lineSeries('Baseline', '--s2', [[2, cache.base]], { type: 'bars' })], label: 'Measured and baseline sensitivity' }); }
      B.alt('SPECT QC, ' + ({ cor: 'centre of rotation', uni: 'uniformity', sens: 'sensitivity' })[s.test]); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== tab 4: radionuclide therapy dosimetry
  function buildTh(body) {
    const sub = S.th.sub, st = S.th[sub], subs = [['mird', 'Time-activity and cumulated activity'], ['sphere', 'Absorbed fractions in a sphere'], ['kase', 'A teaching patient example']];
    const titles = { mird: 'Radionuclide therapy and the MIRD schema', sphere: 'Radionuclide therapy: the S value of a sphere', kase: 'Radionuclide therapy: a teaching patient example' };
    const purposes = { mird: 'From imaging time points to the time-integrated activity, and how the choice of time points and of the tail changes it.', sphere: 'The fraction of the emitted energy that a sphere of tissue absorbs, from a Monte Carlo of the photons and a track model of the electrons, and the S value that follows.', kase: 'Absorbed dose to a lesion and to the kidneys from one cycle, from the pieces on the two previous pages.' };
    const limits = 'A teaching model. The decay data are typical values (half-lives of Y-90 and I-131 read, everything else typical), the tissue is water, the organs are spheres, cross-irradiation between regions is left out, and the electrons use a straight-track model. It shows how the method works, not what dose a patient receives.';
    const about = [tx('The MIRD schema: the mean absorbed dose to a target region is D(target) = Σ over sources of Ã(source) · S(target ← source). The time-integrated (cumulated) activity Ã = ∫ A(t) dt is the number of decays in the source (A in Bq, t in s, Ã in Bq s); the S value S = Σ Δ_i φ_i / m is the absorbed dose per decay: Δ_i the mean energy emitted per decay as radiation i, φ_i the fraction of it absorbed in the target, m the target mass. Dividing Ã by the administered activity gives the residence time.'),
      tx('Absorbed fractions here: for photons, a three-dimensional Monte Carlo written for this program, using the engine’s attenuation data for water, Klein-Nishina Compton scattering with the electron set in motion absorbed where it starts, coherent (Rayleigh) scattering as a change of direction with no energy deposited (the engine’s approximate angles, without atomic form factors), photoelectric absorption for the rest, and a photon that falls below 10 keV absorbed where it is. For the beta spectrum, a mean energy and a straight track of the CSDA range of that energy; the overlap of two spheres gives the fraction that stays inside, 1 - 3x/4 + x³/16 with x the range over the radius. The engine itself is a two-dimensional slice and cannot make a sphere, which is why the photon code is separate.'),
      tx('A check: the same photon code gives the probability of escape without interaction, and the page compares it with a numerical integral of exp(-μ ℓ) over the chord distribution of the sphere.')];
    const B = makeBuilder('th', sub, titles[sub], purposes[sub], limits, about);
    body.appendChild(B.wb.root);
    B.wb.rail.appendChild(ui.group('Page', [ui.select({ id: 'nm-th-sub', items: subs, value: sub, onChange: v => { S.th.sub = v; rebuild(); } })]));
    ({ mird: thMird, sphere: thSphere, kase: thCase })[sub](B, st);
  }
  const SCHEDS = { few: [24, 72], std: [4, 24, 48, 72, 168], many: [2, 4, 8, 24, 48, 72, 120, 168, 240] };
  function thMird(B, s) {
    B.rail('Source region', [B.select(s, 'nuc', 'Nuclide', [['lu177', 'Lu-177 (typical)'], ['i131', 'I-131 (half-life read)'], ['y90', 'Y-90 (half-life read)']]), B.slider(s, 'A0', 'Administered activity', 500, 12000, 100, 'MBq'), B.slider(s, 'U', 'Uptake: share of the activity taken up', 0.1, 30, 0.1, '%'), B.slider(s, 'Te', 'Effective half-life of the washout', 5, 400, 1, 'h', { help: 'Physical decay and biological clearance together. It cannot be longer than the physical half-life.' }), B.slider(s, 'Tup', 'Half-time of the uptake', 0.5, 40, 0.5, 'h')]);
    B.rail('Imaging and analysis', [B.seg(s, 'sched', 'Imaging times', [['few', 'Two'], ['std', 'Five'], ['many', 'Nine']]), B.seg(s, 'tail', 'After the last point', [['fit', 'Fitted'], ['phys', 'Physical decay'], ['none', 'Nothing']]), B.slider(s, 'ct', 'Noise on each measurement (1 s.d.)', 0, 20, 0.5, '%'), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    B.canvas({ label: 'The MIRD schema: source region, target region and the S value', aspect: 0.4, minH: 220, maxH: 400 });
    const t = { tru: B.tile('tru', 'Time-integrated activity, true', 'MBq h'), est: B.tile('est', 'From the points', 'MBq h'), err: B.tile('err', 'Error of the estimate', '%'), res: B.tile('res', 'Residence time', 'h', { help: 'The time-integrated activity divided by the administered activity.' }), pk: B.tile('pk', 'Peak activity in the region', 'MBq') };
    const ch = B.chart('Time-activity curve and the measurements', 'chart', { aspect: 0.5 });
    const tbl = B.table('tbl', [{ key: 'm', label: 'Method' }, { key: 'a', label: 'Time-integrated activity (MBq h)', num: true }, { key: 'e', label: 'Error (%)', num: true }], { dense: true });
    B.panel('The same points, three ways to finish the integral', tbl);
    B.panel('Notes', B.note([tx('The curve is a washout with a first-order uptake: A(t) = A0 U λu / (λu - λe) (exp(-λe t) - exp(-λu t)), whose area is exactly A0 U / λe (U as a fraction). Points are taken with noise; the area is found by trapezoids from time zero (where the activity is taken as zero) up to the last point, and then a tail. With few time points the trapezoid rule overestimates a concave curve and misses the peak; a fitted tail is better than none, and a tail of physical decay alone overstates the area when the washout is faster than the physical decay.'), tx('Half-lives of Y-90 and I-131 are read (LNHB); Lu-177 is typical. The uptake and washout values are for teaching and are not a patient’s.')]));
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), lamp = BL.css('--lamp') || '#f4b860', r = Math.min(H * 0.26, W * 0.12), x1 = W * 0.2, x2 = W * 0.8, y = H * 0.5, m = B.m || {};
      c.save(); c.fillStyle = ui.mat('detector'); c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(x1, y, r, 0, 6.3); c.fill(); c.stroke(); c.fillStyle = ui.mat('tissue'); c.beginPath(); c.arc(x2, y, r, 0, 6.3); c.fill(); c.stroke();
      c.strokeStyle = lamp; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(x1 + r + 6, y); c.lineTo(x2 - r - 14, y); c.stroke(); c.setLineDash([]); c.restore();
      stg.arrow(x1 + r + 6, y, x2 - r - 4, y, { color: lamp, width: 2 });
      stg.text('source r_S', x1, y - r - 10, { size: 12, align: 'center', color: dim, halo: false }); stg.text('target r_T', x2, y - r - 10, { size: 12, align: 'center', color: dim, halo: false });
      stg.text('Ã = ∫ A(t) dt = ' + sig(m.area || 0, 4) + ' MBq h', x1, y + 5, { size: 12, align: 'center', mono: true, halo: false });
      stg.text('S = ' + sig(m.S || 0, 3) + ' mGy / (MBq h)', (x1 + x2) / 2, y - 12, { size: 12, align: 'center', mono: true, color: ink, halo: false });
      stg.text('D(r_T) = Ã · S = ' + sig(m.D || 0, 3) + ' Gy', x2, y + 5, { size: 12, align: 'center', mono: true, halo: false });
      stg.text('D(r_T ← r_S) = Ã(r_S) · S(r_T ← r_S),   S = Σ Δ_i φ_i / m_T', W / 2, H * 0.12, { size: 12, align: 'center', color: ink, halo: false });
      stg.text('The region on the right is the same region (self dose) here, a sphere of ' + fx(S.th.sphere.vol, 0) + ' mL set on the next page.', W / 2, H - 10, { size: 11, align: 'center', color: dim, halo: false });
    };
    B.upd = () => {
      const sc = NM.SCHEME[s.nuc], Tp = sc.hl, Te = Math.min(s.Te, Tp * 0.98), le = LN2 / Te, lu = LN2 / Math.min(s.Tup, Te * 0.9), U = s.U / 100;
      const c0 = U * lu / (lu - le), p = { A0: s.A0, comps: [[c0, le], [-c0, lu]] }, truth = NM.tacArea(p), ts = SCHEDS[s.sched], R = NM.rng(s.seed);
      const A = ts.map(x => NM.tacAt(p, x) * (1 + s.ct / 100 * R.g()));
      const est = NM.areaFromPoints(ts, A, s.tail, Tp, 3), all = ['fit', 'phys', 'none'].map(k => [k, NM.areaFromPoints(ts, A, k, Tp, 3).area]);
      t.tru.update({ value: truth }); t.est.update({ value: est.area, sub: 'trapezoids ' + sig(est.trap, 4) + ' plus a tail of ' + sig(est.tail, 4) }); t.err.update({ value: 100 * (est.area / truth - 1), state: Math.abs(est.area / truth - 1) > 0.2 ? 'bad' : Math.abs(est.area / truth - 1) > 0.1 ? 'warn' : 'good' }); t.res.update({ value: truth / s.A0, sub: 'effective half-life ' + fx(Te, 1) + ' h; physical ' + NM.hlLabel(s.nuc) });
      let pk = 0, tp = 0; for (let x = 0; x <= 500; x += 0.5) { const v = NM.tacAt(p, x); if (v > pk) { pk = v; tp = x; } } t.pk.update({ value: pk, sub: 'at ' + fx(tp, 1) + ' h' });
      tbl.setRows(all.map(a => ({ m: { fit: 'Tail fitted to the last three points', phys: 'Tail of physical decay only', none: 'No tail' }[a[0]], a: sig(a[1], 4), e: (a[1] >= truth ? '+' : '') + fx(100 * (a[1] / truth - 1), 1) })).concat([{ m: 'True value of the model', a: sig(truth, 4), e: '0' }]));
      const T = [], top = Math.max(300, 1.2 * ts[ts.length - 1]); for (let i = 0; i <= 200; i++) T.push(top * i / 200);
      ch.set({ x: { label: 'Time after administration', unit: 'h' }, y: { label: 'Activity in the region', unit: 'MBq', min: 0 }, series: [lineSeries('True curve', '--s1', T.map(x => [x, NM.tacAt(p, x)])), lineSeries('Measurements', '--s2', ts.map((x, i) => [x, A[i]]), { markers: 'diamond', width: 0 }), lineSeries('Fitted tail', '--s3', est.lambda > 0 ? T.filter(x => x >= ts[ts.length - 1]).map(x => [x, A[A.length - 1] * Math.exp(-est.lambda * (x - ts[ts.length - 1]))]) : [], { dash: [5, 3] })], label: 'Time-activity curve with measurements and fitted tail' });
      B.m = { area: truth, S: S.th.sphere ? B.S : 0, D: 0 };
      // S value for a sphere of the volume on the sphere page (self dose), a few thousand histories
      const sv = NM.sphereS(s.nuc, S.th.sphere.vol, 1500, 5); B.m.S = sv.S * 3.6e9 * 1000; B.m.D = NM.doseGy(truth, sv.S);
      B.alt('Time-integrated activity ' + sig(truth, 4) + ' MBq hours; absorbed dose to the sphere ' + sig(B.m.D, 3) + ' grays'); B.stg.redraw();
    };
    B.upd();
  }

  const SPH_CACHE = {};
  function thSphere(B, s) {
    B.rail('Source and sphere', [B.select(s, 'nuc', 'Nuclide', [['lu177', 'Lu-177 (typical)'], ['i131', 'I-131 (half-life read)'], ['y90', 'Y-90 (half-life read)']]), B.slider(s, 'vol', 'Volume of the sphere (water density)', 0.2, 3000, 0.1, 'mL', { log: true }), B.slider(s, 'hist', 'Photon histories per line', 1000, 40000, 1000, '', { live: false })]);
    B.canvas({ label: 'A sphere of tissue with a uniform source', aspect: 0.4, minH: 220, maxH: 400 });
    const t = { S: B.tile('S', 'S value (self dose)', 'mGy per MBq h', { help: 'Absorbed dose to the sphere per unit time-integrated activity, summed over the beta and photon emissions.' }), m: B.tile('m', 'Mass', 'g'), E: B.tile('E', 'Energy absorbed per decay', 'keV'), ph: B.tile('ph', 'Photon share of the dose', '%') };
    const tbl = B.table('tbl', [{ key: 'w', label: 'Emission' }, { key: 'n', label: 'Per decay', num: true }, { key: 'E', label: 'Energy (keV)', num: true }, { key: 'p', label: 'Absorbed fraction', num: true }, { key: 'd', label: 'Energy absorbed per decay (keV)', num: true }], { dense: true });
    B.panel('Emissions, absorbed fractions and their uncertainties', tbl, { span: 'all' });
    const ch = B.chart('Absorbed fraction against the mass of the sphere', 'chart', { aspect: 0.5 }), chk = B.table('chk', [{ key: 'r', label: 'Radius (cm)', num: true }, { key: 'm', label: 'Monte Carlo: escape without interaction', num: true }, { key: 'q', label: 'Quadrature of exp(-μ ℓ)', num: true }], { dense: true });
    B.panel('Check of the photon code, 208.4 keV', chk);
    B.panel('How to read it', B.note([tx('The absorbed fraction of the electrons is close to one for a sphere much larger than their range, and falls for a small sphere as the electrons leave it. The absorbed fraction of the photons is small in anything but a very large volume, because photons travel far in water: a 30 mL lesion keeps only a few percent of the energy of a 208 keV photon. So for a small lesion the dose from Lu-177 or I-131 is mostly the beta dose, and the S value falls roughly as one over the mass for the photons and stays near 1 / m for the betas until the sphere is smaller than the track range.'), tx('Energies and intensities here are typical values (not read for this program); the beta group is represented by its mean energy, which is a simplification of a spectrum.')]));
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), R = Math.cbrt(3 * s.vol / (4 * Math.PI)), rp = Math.min(H * 0.38, 20 + Math.log10(Math.max(1, s.vol * 10)) * 28), cx = W * 0.32, cy = H / 2, rg = NM.rng(5);
      c.save(); c.fillStyle = ui.mat('water'); c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, rp, 0, 6.3); c.fill(); c.stroke();
      const lamp = BL.css('--lamp') || '#f4b860'; for (let i = 0; i < 28; i++) { const q = rp * Math.sqrt(rg.u()), a = rg.u() * 6.3; c.fillStyle = lamp; c.beginPath(); c.arc(cx + q * Math.cos(a), cy + q * Math.sin(a), 2, 0, 6.3); c.fill(); }
      c.strokeStyle = lamp; c.lineWidth = 1; c.globalAlpha = 0.7; for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.2; c.beginPath(); c.moveTo(cx + rp * Math.cos(a), cy + rp * Math.sin(a)); c.lineTo(cx + (rp + 40) * Math.cos(a), cy + (rp + 40) * Math.sin(a)); c.stroke(); } c.restore();
      stg.dim(cx - rp, cy + rp + 22, cx + rp, cy + rp + 22, 'R = ' + fx(R, 2) + ' cm', { labelGap: 14 });
      stg.text('Photons (thin lines) mostly leave; the electrons (range ' + fx((B.rng || 0) * 10, 1) + ' mm) mostly stay.', W * 0.58, cy - 16, { size: 12, color: ink, halo: false }); stg.text('Dots: decays, uniform through the volume.', W * 0.58, cy + 6, { size: 11, color: dim, halo: false });
    };
    B.upd = () => {
      const sv = NM.sphereS(s.nuc, s.vol, s.hist, 11), E = sv.MeVperDecay * 1000, phE = sv.parts.slice(1).reduce((a, p) => a + p.n * p.E * p.phi, 0) * 1000;
      B.rng = NM.betaAF(NM.SCHEME[s.nuc].beta, sv.R).range;
      t.S.update({ value: sv.S * 3.6e9 * 1000, sub: '± ' + sig(sv.Serr * 3.6e9 * 1000, 2) + ' (1 s.d., photons)' }); t.m.update({ value: s.vol }); t.E.update({ value: E }); t.ph.update({ value: E > 0 ? 100 * phE / E : 0 });
      tbl.setRows(sv.parts.map(p => ({ w: p.what, n: sig(p.n, 3), E: fx(p.E * 1000, 1), p: fx(p.phi, 4) + (p.err > 0 ? ' ± ' + fx(p.err, 4) : ''), d: sig(p.n * p.E * p.phi * 1000, 3) })));
      const key = s.nuc + '|' + s.hist; let cur = SPH_CACHE[key];
      if (!cur) {
        const vols = [0.2, 0.5, 1, 3, 10, 30, 100, 300, 1000, 3000], sc = NM.SCHEME[s.nuc], rad = v => Math.cbrt(3 * v / (4 * Math.PI)), lines = [{ name: 'Beta (mean energy)', pts: vols.map(v => [v, NM.betaAF(sc.beta, rad(v)).phi]) }];
        for (const g of sc.gam.slice(0, 2)) lines.push({ name: g[0] + ' keV photons', pts: vols.map(v => [v, NM.sphereAF(g[0], rad(v), Math.min(s.hist, 3000), 3).phi]) });
        cur = SPH_CACHE[key] = { vols: vols, lines: lines };
      }
      ch.set({ x: { label: 'Volume of the sphere', unit: 'mL', log: true }, y: { label: 'Absorbed fraction', min: 0, max: 1.05 }, series: cur.lines.map((l, i) => lineSeries(l.name, ['--s1', '--s2', '--s3'][i], l.pts)), marks: [{ x: s.vol, label: 'now' }], label: 'Absorbed fraction against the mass of the sphere' });
      const rows = []; for (const R of [0.5, 3, 20]) { const a = NM.sphereAF(208.4, R, 4000, 3); rows.push({ r: fx(R, 1), m: fx(a.escUncollided, 4) + ' ± ' + fx(Math.sqrt(a.escUncollided * (1 - a.escUncollided) / a.n), 4), q: fx(NM.escapeUncollided(208.4, R), 4) }); }
      chk.setRows(rows);
      B.alt('Sphere of ' + fx(s.vol, 1) + ' millilitres; S value ' + sig(sv.S * 3.6e9 * 1000, 3) + ' milligray per megabecquerel hour'); B.stg.redraw();
    };
    B.upd();
  }

  function thCase(B, s) {
    const L = S.th.kase;
    B.rail('One cycle (teaching values)', [B.slider(s, 'A0', 'Administered Lu-177', 1000, 12000, 100, 'MBq'), B.slider(s, 'vol', 'Lesion volume', 2, 300, 1, 'mL', { log: true })]);
    const cp = S.th.kase.p = S.th.kase.p || { lu: 1.2, lt: 60, ku: 3, kt: 40, kv: 300, lim: 20 };
    B.rail('Uptake and washout', [ui.slider({ id: 'nm-kase-lu', label: 'Lesion: uptake', min: 0.05, max: 10, step: 0.05, value: cp.lu, unit: '%', onChange: v => { cp.lu = v; B.upd(); } }), ui.slider({ id: 'nm-kase-lt', label: 'Lesion: effective half-life', min: 10, max: 150, step: 1, value: cp.lt, unit: 'h', onChange: v => { cp.lt = v; B.upd(); } }), ui.slider({ id: 'nm-kase-ku', label: 'Both kidneys: uptake', min: 0.1, max: 6, step: 0.05, value: cp.ku, unit: '%', onChange: v => { cp.ku = v; B.upd(); } }), ui.slider({ id: 'nm-kase-kt', label: 'Kidneys: effective half-life', min: 10, max: 150, step: 1, value: cp.kt, unit: 'h', onChange: v => { cp.kt = v; B.upd(); } }), ui.number({ id: 'nm-kase-lim', label: 'Kidney absorbed dose you choose to limit to', unit: 'Gy', value: cp.lim, min: 1, max: 100, step: 1, onChange: v => { cp.lim = v; B.upd(); } })]);
    B.canvas({ label: 'Absorbed doses to the lesion and the kidneys against the chosen kidney limit', aspect: 0.4, minH: 220, maxH: 380 });
    const t = { l: B.tile('l', 'Lesion, absorbed dose per cycle', 'Gy'), k: B.tile('k', 'Kidneys, absorbed dose per cycle', 'Gy'), n: B.tile('n', 'Cycles to reach the kidney limit', ''), r: B.tile('r', 'Lesion to kidney dose ratio', '') };
    const tbl = B.table('tbl', [{ key: 'r', label: 'Region' }, { key: 'm', label: 'Mass (g)', num: true }, { key: 'a', label: 'Time-integrated activity (MBq h)', num: true }, { key: 's', label: 'S, self (mGy per MBq h)', num: true }, { key: 'd', label: 'Absorbed dose (Gy)', num: true }], { dense: true });
    B.panel('The calculation, region by region', tbl, { span: 'all' });
    B.panel('What this example is and is not', B.note([tx('This is a teaching example. Two source regions, each a sphere of water with its own uptake and washout, are treated as if each irradiated only itself: the cross dose from the lesion to the kidneys and from the kidneys to the rest is left out, the kidneys are one sphere of 300 mL, and the uptake curve is a single washout with a fast uptake. The limit for the kidneys is a number that you enter: it is not a recommendation. A real calculation uses measured time-activity curves, a patient-specific mass from CT, the S values or dose kernels of a validated method, and the department’s protocol.'), tx('Use the time-activity page to see how the imaging times change the time-integrated activity, and the sphere page for the S value.')]));
    let res = null;
    B.draw = (c, stg) => {
      if (!res) return; const W = stg.w, H = stg.h, dim = BL.css('--screen-dim'), ink = BL.css('--screen-ink'), x0 = 110, bw = W - x0 - 30, mx = Math.max(res.lim * 1.2, res.D[0].d * 1.1, res.D[1].d * 1.1);
      const rows = [['Lesion', res.D[0].d, BL.css('--ss1') || '#4aa3e0'], ['Kidneys', res.D[1].d, BL.css('--ss2') || '#e8903b']];
      c.save(); rows.forEach((r, i) => { const y = 50 + i * (H - 90) / 2; c.fillStyle = r[2]; c.fillRect(x0, y, bw * r[1] / mx, 30); stg.text(r[0], 12, y + 20, { size: 13, halo: false }); stg.text(sig(r[1], 3) + ' Gy', x0 + bw * r[1] / mx + 6, y + 20, { size: 12, mono: true, halo: false }); });
      c.strokeStyle = BL.css('--bad') || '#e55'; c.setLineDash([6, 4]); c.lineWidth = 1.5; const lx = x0 + bw * res.lim / mx; c.beginPath(); c.moveTo(lx, 30); c.lineTo(lx, H - 30); c.stroke(); c.setLineDash([]); c.restore();
      stg.text('your kidney limit, ' + fx(res.lim, 0) + ' Gy', lx - 4, 24, { size: 11, color: BL.css('--bad') || '#e55', align: 'right', halo: false });
      stg.text('Absorbed dose for one cycle (self dose only)', 12, H - 8, { size: 11, color: dim, halo: false });
    };
    B.upd = () => {
      const sc = NM.SCHEME.lu177, reg = [{ n: 'Lesion', vol: s.vol, u: cp.lu, te: cp.lt }, { n: 'Kidneys (both)', vol: cp.kv, u: cp.ku, te: cp.kt }];
      const D = reg.map(r => { const le = LN2 / Math.min(r.te, sc.hl * 0.98), area = s.A0 * r.u / 100 / le, sv = NM.sphereS('lu177', r.vol, 2500, 5); return { n: r.n, m: r.vol, area: area, S: sv.S * 3.6e9 * 1000, d: NM.doseGy(area, sv.S) }; });
      res = { D: D, lim: cp.lim };
      t.l.update({ value: D[0].d }); t.k.update({ value: D[1].d, sub: 'your limit ' + fx(cp.lim, 0) + ' Gy' }); t.n.update({ value: cp.lim / D[1].d, format: v => fx(v, 1), sub: 'whole cycles: ' + Math.floor(cp.lim / D[1].d + 1e-9) }); t.r.update({ value: D[0].d / D[1].d, format: v => fx(v, 1) });
      tbl.setRows(D.map(r => ({ r: r.n, m: fx(r.m, 0), a: sig(r.area, 4), s: sig(r.S, 3), d: sig(r.d, 3) })));
      B.alt('Absorbed dose per cycle: lesion ' + sig(D[0].d, 3) + ' grays, kidneys ' + sig(D[1].d, 3) + ' grays'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== registration
  function rebuild() {
    if (!LIVE || !LIVE.body) return;
    const body = LIVE.body, tabs = LIVE.tabs;
    for (const c of LIVE.charts) { try { c.destroy(); } catch (e) { /* gone */ } } for (const s of LIVE.stages) { try { s.destroy(); } catch (e) { /* gone */ } }
    LIVE.charts = []; LIVE.stages = []; LIVE.loops = []; if (LIVE.raf) { cancelAnimationFrame(LIVE.raf); LIVE.raf = 0; }
    BL.clear(body);
    try { BL.store.set('nm', { tab: S.tab, cal: S.cal.sub, cam: S.cam.sub, rec: S.rec.sub, th: S.th.sub }); } catch (e) { /* not saved */ }
    ({ cal: buildCal, cam: buildCam, rec: buildRec, th: buildTh })[S.tab](body);
    // the page head first, then the tabs
    const wbr = body.firstChild;
    const bodyEl = wbr && wbr.children ? Array.from(wbr.children).find(c => String(c.className || '').split(' ').indexOf('wb-body') >= 0) : null;
    if (LIVE.tabsBox && bodyEl) wbr.insertBefore(LIVE.tabsBox, bodyEl);
    if (tabs) tabs.set(S.tab);
  }
  BL.views.nm = {
    enter(root, arg) {
      stopLive(); MYS = null;
      BL.addStyle('nm', CSS);
      Object.assign(S, DEF());
      let sv = null; try { sv = BL.store.get('nm', null); } catch (e) { sv = null; }
      if (sv && typeof sv === 'object') { if (TABS.some(x => x[0] === sv.tab)) S.tab = sv.tab; for (const k of ['cal', 'cam', 'rec', 'th']) if (typeof sv[k] === 'string') S[k].sub = sv[k]; }
      const p = PRESETS.find(q => q.id === arg); CUR = p ? p.id : null;
      if (p) { S.tab = p.tab; S[p.tab].sub = p.sub; deepSet(S, p.set || {}); }
      const wrap = h('div', { class: 'wrap stack' }), body = h('div', { id: 'nm-body' });
      root.appendChild(wrap);
      LIVE = { charts: [], stages: [], loops: [], cleanup: [], raf: 0, body: body, tabs: null };
      const tabs = ui.tabs({ id: 'nm-tabs', label: 'Nuclear medicine lab', items: TABS, value: S.tab, onChange: v => { S.tab = v; CUR = null; rebuild(); } });
      LIVE.tabs = tabs; LIVE.tabsBox = h('div', { class: 'nm-tabs' }, tabs); wrap.appendChild(body);
      rebuild();
    },
    leave() { stopLive(); },
  };
  NM.page = { OWN: OWN, S: S, PRESETS: PRESETS, DEF: DEF, MISSIONS: MISSIONS, mystery: { start: mysteryStart, guess: mysteryGuess, state: () => MYS } };
  BL.addSection('imaging', 'nm', 'Nuclear medicine lab', 30, ['dimp', 'hp']);
  BL.addPresets('nm', PRESETS.map(p => ({ id: p.id, title: p.title })));
})();
