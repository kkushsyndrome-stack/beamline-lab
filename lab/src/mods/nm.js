/* Beamline Lab nuclear medicine lab: the page (src/mods/nm.js). One section with four topics (activity measurement, the gamma camera, SPECT and PET,
 * radionuclide therapy dosimetry), each with its pages; the workbench is built again for each page. The calculations are in BL.nm (src/mods/a_nm.js), so
 * that tools/t_nm.mjs and the tutorials in src/content/t_nm.js reproduce every number. SUV and partial volume are on the "MR and PET" page
 * (BL.imaging) and are linked, not repeated; the PET count-rate model is NM.necr. Tolerances shown are this program's teaching values. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, ui = BL.ui, NM = BL.nm;
  if (!NM) return;
  const NUC = NM.NUC, TEACH = NM.TEACH, CONT = NM.CONT, COLL = NM.COLL, LN2 = Math.LN2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const nucName = k => (NUC[k] ? NUC[k].n : k), EN = () => globalThis.BeamEngine;


  // ====================================================================== the page
  const CSS = `
.nm-note{font-size:var(--t-s);color:var(--ink-2);max-width:72ch}
.nm-note p{margin:var(--sp-2) 0}
.nm-def b{color:var(--ink)}
@media (min-width:1024px){.wb-topics:has(>#nm-tabs){margin-top:calc(-1 * var(--sp-1))}}
.nm-own{display:flex;flex-wrap:wrap;gap:var(--sp-2);align-items:center}
.nm-own .nm-who{font-size:var(--t-s);color:var(--ink-2);overflow-wrap:anywhere}
.nm-teach{font-size:var(--t-xs);color:var(--ink-3);margin:var(--sp-0) 0 0;max-width:72ch}
.nm-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11ch),1fr));gap:var(--sp-3)}
`;
  const AREA = 'Imaging lab', TITLE = 'Nuclear medicine lab';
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
      bars: { fwhm: 5, counts: 500, seed: 3, roi: { x0: 12, y0: 12, w: 56, h: 56, bar: 4.0, vert: 'v', m0: 1 } },
      dead: { tau: 3, model: 'nonpar', n: 100000, seed: 9 } },
    rec: { sub: 'spect',
      spect: { mod: 'spect', view: 40, counts: 3e5, na: 64, orbit: 180, att: false, corr: 'none', alg: 'fbp', filt: 'hann', cut: 0.6, iters: 20, show: 20, seed: 2 },
      pet: { a: 100, ad: 400, sf: 0.3, win: 4, k: 2, seed: 4 },
      tof: { dt: 400, D: 35 },
      qc: { test: 'cor', off: 1.5, err: -15, seed: 3, sensKey: 'lehr', sensWin: 15 } },
    th: { sub: 'mird',
      mird: { A0: 7400, U: 1.2, Te: 60, Tup: 4, ct: 3, sched: 'std', tail: 'fit', seed: 12, vol: 30, nuc: 'lu177' },
      sphere: { nuc: 'lu177', vol: 30, hist: 6000 },
      kase: { A0: 7400, vol: 30, nuc: 'lu177', p: { lu: 1.2, lt: 60, ku: 3, kt: 40, kv: 300, lim: 20 } } },
  });
  const S = DEF();
  let LIVE = null, CUR = null, moves = 0;
  const OWN = {};
  const tx = (t) => h('p', { text: t });
  const sig = (x, n) => (isFinite(x) ? fmt.sig(x, n || 3) : '–');
  const fx = (x, d) => (isFinite(x) ? fmt.fix(x, d) : '–');
  // the name of a collimator in a list: what tells the designs apart comes first, as a narrow list cuts the end
  const collItem = k => { const m = /^Parallel hole, (.)(.*)$/.exec(COLL[k].n); return [k, m ? m[1].toUpperCase() + m[2] + ' (parallel hole)' : COLL[k].n]; };
  const stateOf = (v, warn, act) => (v > act ? 'bad' : v > warn ? 'warn' : 'good');
  function deepSet(o, p) { for (const k of Object.keys(p)) { if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) && o[k] && typeof o[k] === 'object') deepSet(o[k], p[k]); else o[k] = p[k]; } }

  // ---- missions, predictions and the "try this" line. Every call into the mission framework is guarded.
  const mdone = (id, o) => { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o); } catch (e) { /* the framework is optional */ } };
  const mprog = (id, f, note) => { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, clamp(f, 0, 1), note); } catch (e) { /* optional */ } };
  const mstep = (id, i) => { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* optional */ } };
  // What the two reconstruction missions start from, read from the page itself at the first calculation after Start (the page is entered
  // again right after the 'start' event): progress is the share of the way from that start to the goal, so it is 0 at the start.
  const startBase = { spect: null, necr: null };
  let FRESH = false;
  if (BL.missions && BL.missions.on) BL.missions.on(ev => { if (ev && ev.type === 'start') { if (MISSIONS.some(m => m.id === ev.id)) FRESH = true; if (ev.id === 'nm-spect-tradeoff') startBase.spect = null; if (ev.id === 'nm-necr-peak') startBase.necr = null; } });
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
    pet: 'start the events, then slide the activity up and watch randoms take over from trues.',
    tof: 'shorten the timing resolution and watch the noise gain grow.',
    qc: 'raise the centre of rotation error and watch a point source smear into a ring.',
    mird: 'change the effective half-life and watch the cumulated activity move.',
    sphere: 'change the volume and see how the self-absorbed fraction differs between radiation types.',
    kase: 'change the administered activity and watch the absorbed dose scale with it.',
  };
  // A prediction under the stage: the kit's card, a button that shows the model's answer, and why it is so. onShow(guess) may mark a chart.
  function predictGroup(o) {
    if (!ui.predict) return null;
    let p = null;
    try { p = ui.predict({ id: o.id, prompt: o.prompt, unit: o.unit, tolerance: o.tolerance, relative: o.relative !== false, format: o.format || (v => fmt.fix(v, 2)) }); } catch (e) { p = null; }
    if (!p || !p.el) return null;
    const note = h('p', { class: 'nm-note', id: o.id + '-note' });
    const btn = ui.button({ id: o.id + '-check', label: 'Check my prediction', size: 'small', onClick: () => {
      const a = o.actual(); let r = null; try { r = p.reveal(a); } catch (e) { /* the words below still give the answer */ }
      note.textContent = o.explain(a);
      const said = BL.$(o.id + '-result'); ui.announce((said ? said.textContent + ' ' : '') + note.textContent);
      if (o.onShow) o.onShow(r && isFinite(r.predicted) ? r.predicted : null);
    } });
    return h('div', { class: 'stack', id: o.id + '-group' }, p.el, btn, note);
  }
  // The mystery flood: a fault chosen at random and hidden until the trainee names it
  const MYS_FAULTS = ['pmt', 'dead', 'crack', 'hot', 'grad', 'drift'], MYS_SIZE = { pmt: 0.18, dead: 0.6, crack: 0.3, hot: 0.3, grad: 0.06, drift: 0.05 };
  const MYS_NOTE = { pmt: 'A tube with a gain error: a round dark or bright patch a few tube-widths across.', dead: 'A dead tube: a larger round dark patch where one tube sees nothing.', crack: 'A cracked crystal: a thin dark line across the image.', hot: 'A contamination spot: a small bright spot.', grad: 'A gradient: counts rising steadily from one side to the other.', drift: 'Peak drift: a broad, smooth fall in the middle as the photopeak slides out of the energy window.' };
  let MYS = null;
  function mysteryStart(fault) {
    const f = fault || MYS_FAULTS[Math.floor(Math.random() * MYS_FAULTS.length)];
    MYS = { fault: f, size: MYS_SIZE[f], tries: 0, solved: false };
    if (S.tab === 'cam' && S.cam.sub === 'flood') rebuild(); else { S.tab = 'cam'; S.cam.sub = 'flood'; moved(); }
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
    { id: 'cal-const', short: 'Constancy, stable', tab: 'cal', sub: 'const', title: 'Calibrator: daily constancy, stable', set: { cal: { const: { scn: 'stable' } } } },
    { id: 'cal-drift', short: 'Constancy, slow drift', tab: 'cal', sub: 'const', title: 'Calibrator: constancy with a slow drift', set: { cal: { const: { scn: 'drift', rate: -0.25 } } } },
    { id: 'cal-lin', short: 'Linearity by decay', tab: 'cal', sub: 'lin', title: 'Calibrator: linearity by decay', set: { cal: { lin: { method: 'decay', loss: 10 } } } },
    { id: 'cal-sleeve', short: 'Linearity, sleeves', tab: 'cal', sub: 'lin', title: 'Calibrator: linearity with sleeves', set: { cal: { lin: { method: 'sleeve', sleeveLoss: 10 } } } },
    { id: 'cal-geom', short: 'Volume and container', tab: 'cal', sub: 'geo', title: 'Calibrator: volume and container', set: { cal: { geo: { nuc: 'i125', cont: 'plastic', vol: 10 } } } },
    { id: 'cal-acc', short: 'Accuracy', tab: 'cal', sub: 'acc', title: 'Calibrator: accuracy with check sources', set: {} },
    { id: 'cal-decay', short: 'Decay and generator', tab: 'cal', sub: 'dec', title: 'Decay calculator and the generator', set: { cal: { dec: { nuc: 'tc99m', t: 6, unit: 'h' } } } },
    { id: 'cal-f18', short: 'Timing an F-18 dose', tab: 'cal', sub: 'dec', title: 'Decay calculator: timing an F-18 dose', set: { cal: { dec: { nuc: 'f18', A0: 1100, t: 0, unit: 'min' } } } },
    { id: 'cam-anger', short: 'Crystal and tubes', tab: 'cam', sub: 'anger', title: 'Camera: crystal, tubes and Anger logic', set: {} },
    { id: 'cam-spectrum', short: 'Spectrum and window', tab: 'cam', sub: 'spec', title: 'Camera: spectrum and energy window', set: { cam: { spec: { iso: 'tc99m', cen: 140.5, wid: 20 } } } },
    { id: 'cam-collim', short: 'Collimators', tab: 'cam', sub: 'coll', title: 'Camera: collimators, resolution and sensitivity', set: { cam: { coll: { key: 'lehr' } } } },
    { id: 'cam-septal', short: 'Septal penetration', tab: 'cam', sub: 'septal', title: 'Camera: septal penetration at 364 keV', set: { cam: { septal: { key: 'lehr', keV: 364, th: 20 } } } },
    { id: 'cam-flood', short: 'Flood image', tab: 'cam', sub: 'flood', title: 'Camera: flood image and uniformity', set: { cam: { flood: { fault: 'pmt' } } } },
    { id: 'cam-bars', short: 'Bar phantom', tab: 'cam', sub: 'bars', title: 'Camera: bar phantom and resolution', set: {} },
    { id: 'cam-dead', short: 'Dead time', tab: 'cam', sub: 'dead', title: 'Camera: dead time and the two-source method', set: {} },
    { id: 'rec-fbp', short: 'Back projection', tab: 'rec', sub: 'spect', title: 'SPECT: filtered back projection', set: { rec: { spect: { alg: 'fbp', filt: 'hann', cut: 0.6 } } } },
    { id: 'rec-mlem', short: 'MLEM iterations', tab: 'rec', sub: 'spect', title: 'SPECT: MLEM iterations', set: { rec: { spect: { alg: 'mlem', iters: 20, show: 20 } } } },
    { id: 'rec-atten', short: 'Attenuation', tab: 'rec', sub: 'spect', title: 'SPECT: attenuation and its correction', set: { rec: { spect: { att: true, orbit: 360, na: 64, corr: 'none', alg: 'fbp' } } } },
    { id: 'rec-pet', short: 'PET count rates', tab: 'rec', sub: 'pet', title: 'PET: trues, scatter, randoms and NECR', set: {} },
    { id: 'rec-tof', short: 'Time of flight', tab: 'rec', sub: 'tof', title: 'PET: time of flight', set: {} },
    { id: 'rec-qc', short: 'Centre of rotation', tab: 'rec', sub: 'qc', title: 'SPECT QC: centre of rotation', set: { rec: { qc: { test: 'cor', off: 1.5 } } } },
    { id: 'rec-qcuni', short: 'Ring artefacts', tab: 'rec', sub: 'qc', title: 'SPECT QC: uniformity and ring artefacts', set: { rec: { qc: { test: 'uni', err: -15 } } } },
    { id: 'th-mird', short: 'Time-activity curve', tab: 'th', sub: 'mird', title: 'Therapy: time-activity curve and cumulated activity', set: {} },
    { id: 'th-sphere', short: 'Absorbed fractions', tab: 'th', sub: 'sphere', title: 'Therapy: absorbed fractions in a sphere', set: { th: { sphere: { nuc: 'i131', vol: 30 } } } },
    { id: 'th-case', short: 'Patient example', tab: 'th', sub: 'kase', title: 'Therapy: a teaching patient example', set: {} },
  ];
  const TABS = [['cal', 'Activity measurement'], ['cam', 'Gamma camera'], ['rec', 'SPECT and PET'], ['th', 'Therapy dosimetry']];
  // The pages of each topic: the id is also its address (#nm-lin) when the values on it are not those of a set-up
  const SUBS = {
    cal: [['const', 'Daily constancy'], ['lin', 'Linearity'], ['geo', 'Geometry'], ['acc', 'Accuracy'], ['dec', 'Decay calculator']],
    cam: [['anger', 'Crystal and tubes'], ['spec', 'Spectrum and window'], ['coll', 'Collimators'], ['septal', 'Septal penetration'], ['flood', 'Flood and uniformity'], ['bars', 'Bar phantom'], ['dead', 'Dead time']],
    rec: [['spect', 'Reconstruction'], ['pet', 'PET coincidences'], ['tof', 'Time of flight'], ['qc', 'SPECT quality control']],
    th: [['mird', 'Time-activity and cumulated activity'], ['sphere', 'Absorbed fractions in a sphere'], ['kase', 'A teaching patient example']],
  };
  const nameIn = (list, id) => (list.find(x => x[0] === id) || ['', ''])[1];
  const SWITCH = PRESETS.map(p => ({ id: p.id, title: p.title, short: p.short, group: nameIn(TABS, p.tab) }));
  // the set-up whose values the page shows, or null
  function setupNow() {
    const k = S.tab, sub = S[k].sub, now = JSON.stringify(S[k][sub]);
    return PRESETS.find(p => { if (p.tab !== k || p.sub !== sub) return false; const d = DEF(); deepSet(d, p.set || {}); return JSON.stringify(d[k][sub]) === now; }) || null;
  }

  // ---------------------------------------------------------------- builder: one workbench, with helpers that keep the pages short
  function makeBuilder(tab, sub, title, purpose, limits, about) {
    const wb = ui.workbench({ id: 'nm-' + tab, section: 'nm', eyebrow: AREA, title: TITLE, purpose: purpose, stageTitle: title, limits: limits, about: about,
      presets: { view: 'nm', items: SWITCH, current: CUR, title: 'Set-ups' } });
    LIVE.root.appendChild(wb.root);
    if (LIVE.opening) { const f = LIVE.opening; LIVE.opening = null; f(wb); }
    BL.calmL2.setup(wb, { fold: true }); if (TRY[sub]) BL.calmL2.hint(wb, 'nm-try', TRY[sub]);
    wb.topics(ui.tabs({ id: 'nm-tabs', label: 'Topics of the lab', items: TABS, value: tab, panel: wb.root.querySelector('.wb-body'), onChange: v => { S.tab = v; moved(); } }));
    const B = { wb: wb, tab: tab, sub: sub, n: 0, upd: () => {}, draw: null, stg: null, cv: null, state: '', ctl: {}, timers: {} };
    LIVE.B = B;
    const pid = p => 'nm-' + sub + '-' + p, keep = (p, el) => (B.ctl[p] = el);
    B.id = pid;
    B.rail = (t, kids, o) => { const g = ui.group(t, kids, o); wb.rail.appendChild(g); return g; };
    // the page of this topic: picking one is a move, not a change of the set-up, so the frame does not hear it
    { const o = { id: 'nm-' + tab + '-sub', label: 'Page', items: SUBS[tab], value: sub, onChange: v => { S[tab].sub = v; moved(); } };
      const box = h('div', { class: 'nm-page' }, tab === 'cal' ? ui.seg(Object.assign({ size: 'small', block: true }, o)) : ui.select(o));
      for (const t of ['input', 'change', 'bl:control']) box.addEventListener(t, ev => ev.stopPropagation());
      wb.rail.appendChild(ui.group(null, [box])); }
    const heard = (obj, prop, o) => v => { obj[prop] = v; if (o && o.rebuild) rebuild(); else B.upd(prop); };
    B.slider = (obj, prop, label, min, max, step, unit, o) => keep(prop, ui.slider(Object.assign({ id: pid(prop), label: label, min: min, max: max, step: step, value: obj[prop], unit: unit, onChange: heard(obj, prop, o) }, o || {})));
    B.number = (obj, prop, label, unit, o) => keep(prop, ui.number(Object.assign({ id: pid(prop), label: label, unit: unit, value: obj[prop], onChange: heard(obj, prop, o) }, o || {})));
    B.seg = (obj, prop, label, items, o) => keep(prop, ui.seg(Object.assign({ id: pid(prop), label: label, items: items, value: obj[prop], onChange: heard(obj, prop, o) }, o || {})));
    B.select = (obj, prop, label, items, o) => keep(prop, ui.select(Object.assign({ id: pid(prop), label: label, items: items, value: obj[prop], onChange: heard(obj, prop, o) }, o || {})));
    B.toggle = (obj, prop, label, o) => keep(prop, ui.toggle(Object.assign({ id: pid(prop), label: label, value: obj[prop], onChange: heard(obj, prop, o) }, o || {})));
    // tiles stand in the order they are made; the first is the lead
    B.tile = (id, label, unit, o) => { const t = ui.tile(Object.assign({ id: 'nm-' + sub + '-tile-' + id, label: label, unit: unit || '', class: wb.tiles.firstChild ? '' : 'lead' }, o || {})); wb.tiles.appendChild(t); return t; };
    B.panel = (title, body, o) => { const p = ui.panel(title, body, Object.assign({ id: 'nm-' + sub + '-panel-' + (++B.n) }, o || {})); wb.panels.appendChild(p); return p; };
    B.chart = (title, id, o) => { o = o || {}; const box = h('div', { id: pid(id + '-box') }), c = new BL.Chart(box, { aspect: o.aspect || 0.5, maxH: o.maxH || 340, minH: o.minH || 210 }); LIVE.charts.push(c); wb.panels.appendChild(ui.panel(title, box, { id: pid(id), span: o.span, help: o.help })); return c; };
    B.table = (id, caption, columns, o) => { columns[0].rowHeader = true; return ui.table(Object.assign({ id: pid(id), caption: caption, columns: columns, rows: [], dense: true }, o || {})); };
    // the picture: as wide as the stage and as tall as its budget allows; a phone gets a taller shape, taller still with large text
    B.canvas = function (o) {
      const cv = h('canvas', { id: pid('canvas') }), hold = h('div', { class: 'nm-hold' }, cv);
      wb.stage.appendChild(hold);
      // on a phone with large text the budget of the first view is too small for the words on the picture, so there the picture
      // is as tall as its words need and the page scrolls
      const high = w => {
        const big = clamp(ui.px(1), 1, 1.5), y = w < NARROW ? w * (o.tall || 0.92) * big : w * 0.58;
        if (w < NARROW && big > 1.05) hold.style.setProperty('--stage-h', Math.round(y) + 'px'); else hold.style.removeProperty('--stage-h');
        return y;
      };
      const stg = ui.stage(cv, { height: high, minH: 240, maxH: 900, pad: 0, zoom: false, label: o.label, keys: o.keys, onKey: o.onKey, onPointer: o.onPointer, describe: () => B.state, draw: (c, s) => { if (B.draw) B.draw(c, s); } });
      LIVE.stages.push(stg); B.stg = stg; B.cv = cv; return stg;
    };
    B.alt = t => { B.state = /[.!?]$/.test(t) ? t : t + '.'; };
    B.tool = btn => wb.own(btn);
    // work that can wait until the page has been drawn: only the latest call of a name runs, and none after the page has gone
    B.later = (name, fn) => {
      const tok = B.timers[name] = {}, L = LIVE;
      requestAnimationFrame(() => requestAnimationFrame(() => { if (LIVE === L && L && L.B === B && B.timers[name] === tok) fn(); }));
    };
    // a button that starts and pauses motion the picture makes by itself; while motion is paused or reduced each press makes one step
    // o: { id, label, kind, stepLabel, name (what starts, for the announcement), tick(dt in s), step(), onWord() when the button's word changes }
    B.play = o => {
      let stop = null;
      const b = ui.button({ id: o.id, label: o.label, icon: 'play', kind: o.kind || 'primary', onClick: () => {
        if (stop) { end(); return; }
        if (ui.motionPaused()) { o.step(); return; }
        stop = B.stg.loop((ts, dt, f) => { if (f && f.still) return; o.tick(Math.min(0.1, dt / 1000)); }); face();
        wb.busy(true, { label: o.name || 'Events', stop: true, lamp: 'Playing' });
      } });
      function end() { if (stop) { stop(); stop = null; wb.busy(false, { done: false }); } face(); }
      B.startWord = () => (ui.motionPaused() ? o.stepLabel : o.label);
      function face() { const still = !stop && ui.motionPaused(); setFace(b, stop ? 'pause' : still ? 'step' : 'play', stop ? 'Pause' : still ? o.stepLabel : o.label); }
      LIVE.off.push(ui.onMotion(() => { if (ui.motionPaused()) end(); else face(); if (o.onWord) o.onWord(); })); face();
      return B.tool(b);
    };
    // the trainee's own data is on the picture: said in the status line
    B.mine = on => { wb.status(on ? 'Your own data is shown' : null); };
    B.note = kids => h('div', { class: 'nm-note' }, kids);
    return B;
  }
  function setFace(b, icon, label) {
    b.setLabel(label, icon);
    const was = b.querySelector('svg'); if (was) { b.insertBefore(ui.icon(icon, { size: 18 }), was); was.remove(); }
  }
  // the charts and pictures of the page that goes
  function drop() {
    if (!LIVE) return;
    for (const c of LIVE.charts) { try { c.destroy(); } catch (e) { /* gone */ } }
    for (const s of LIVE.stages) { try { s.destroy(); } catch (e) { /* gone */ } }
    for (const f of LIVE.off) { try { f(); } catch (e) { /* gone */ } }
    LIVE.charts = []; LIVE.stages = []; LIVE.off = []; LIVE.B = null;
  }
  const OWN_NOTE = (what) => h('p', { class: 'nm-teach', text: 'Your ' + what + (what.slice(-1) === 's' ? ' are' : ' is') + ' analysed by exactly the same function as the simulated data. Your data stays in this browser tab only, unless you tick "keep on this device" when you load it.' });
  // a block with a "Use my data" button, the name of what is loaded, and a "Clear my data" button
  function ownBlock(B, key, what, openOpts, onLoad) {
    const who = h('span', { class: 'nm-who', id: 'nm-own-' + key + '-who' }), clr = BL.importer.clearButton('nm-' + key, () => { delete OWN[key]; show(); onLoad(null); });
    const open = ui.button({ id: 'nm-own-' + key + '-open', label: 'Use my ' + what, icon: 'download', kind: 'quiet', size: 'small', onClick: () => BL.importer.open(Object.assign({}, openOpts, { onData: res => { OWN[key] = res; BL.importer.remember('nm-' + key, res, res.keep); show(); onLoad(res); } })) });
    function show() { who.textContent = OWN[key] ? 'Showing: ' + OWN[key].name + (OWN[key].fromSample ? ' (a sample made by this program)' : '') : 'Nothing loaded.'; clr.hidden = !OWN[key]; }
    const rec = BL.importer.recall('nm-' + key); if (rec && !OWN[key]) OWN[key] = rec;
    show();
    return h('div', { class: 'stack' }, h('div', { class: 'nm-own' }, open, clr), who, OWN_NOTE(what), BL.importer.privacyNote());
  }

  // ---------------------------------------------------------------- drawing helpers, in CSS pixels
  const NARROW = 560, MG = 14, NB = '\u00a0';
  const LH = () => ui.px(12) * 1.42;                        // one line of 12 px lettering at the chosen text size
  const colour = t => BL.css(t);
  // words wrapped to a width; x is the left edge, or the centre with align: 'center'; gives the baseline under the last line
  function linesOf(st, str, maxW, o) {
    const out = []; let line = '';
    for (const w of String(str).split(' ')) { const t = line ? line + ' ' + w : w; if (line && st.textWidth(t, o) > maxW) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    return out;
  }
  function para(st, str, x, y, maxW, o) {
    o = Object.assign({ size: 12, color: colour('--screen-dim'), halo: false }, o || {});
    const lh = ui.px(Math.max(12, o.size)) * 1.42;
    for (const l of linesOf(st, str, maxW, o)) { st.text(l, x, y, o); y += lh; }
    return y;
  }
  // a label that stands on a picture: words on a plate, kept inside the box [x0, y0, x1, y1]
  function tag(c, st, str, x, y, o) {
    o = o || {};
    const w = st.textWidth(str, { mono: o.mono }) + 12, hh = ui.px(12) * 1.6, b = o.box || [0, 0, st.w, st.h];
    const l = clamp(o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x, b[0] + 2, Math.max(b[0] + 2, b[2] - w - 2)), t = clamp(y - hh / 2, b[1] + 2, Math.max(b[1] + 2, b[3] - hh - 2));
    c.save(); c.globalAlpha = 0.9; c.fillStyle = colour('--screen-2'); c.fillRect(l, t, w, hh); c.globalAlpha = 1; c.strokeStyle = o.line || colour('--screen-ctl'); c.lineWidth = 1; c.strokeRect(Math.round(l) + 0.5, Math.round(t) + 0.5, Math.round(w), Math.round(hh)); c.restore();
    st.text(str, l + 6, t + hh / 2, { mono: o.mono, baseline: 'middle', color: o.color || colour('--screen-ink'), halo: false });
  }
  const rail = (c, x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  // values as an image with square, crisp pixels; the painted pixels are kept as long as the values and the scale stay
  const PAINT = new WeakMap();
  function paint(c, v, nx, ny, map, lo, hi, x, y, w, hh) {
    const key = [nx, ny, map.id, map.map, lo, hi].join('|'); let q = PAINT.get(v);
    if (!q || q.key !== key) {
      const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny;
      const g = cv.getContext('2d'), im = g.createImageData(nx, ny), lut = map.lut;
      for (let i = 0; i < nx * ny; i++) { const k = Math.round(255 * clamp((v[i] - lo) / (hi - lo || 1), 0, 1)); im.data[4 * i] = lut[3 * k]; im.data[4 * i + 1] = lut[3 * k + 1]; im.data[4 * i + 2] = lut[3 * k + 2]; im.data[4 * i + 3] = 255; }
      g.putImageData(im, 0, 0); q = { key: key, cv: cv }; PAINT.set(v, q);
    }
    c.save(); c.imageSmoothingEnabled = false; c.drawImage(q.cv, x, y, w, hh); c.strokeStyle = colour('--screen-line'); c.lineWidth = 1; c.strokeRect(Math.round(x) - 0.5, Math.round(y) - 0.5, Math.round(w) + 1, Math.round(hh) + 1); c.restore();
  }
  // where n square pictures with their titles stand: a row when the stage is wide, two by two on a phone. foot: room under each row
  function layOut(st, titles, foot) {
    const n = titles.length, two = st.w < NARROW, cols = two ? 2 : n, rows = Math.ceil(n / cols), gap = two ? 10 : 24, lh = LH(), w0 = (st.w - 2 * MG - (cols - 1) * gap) / cols;
    // the titles wrap in the room between two pictures, so a smaller picture may need another line
    const size = lines => Math.max(40, Math.min(w0, (st.h - 2 * MG - rows * (lines * lh + 4 + foot) - (rows - 1) * 6) / rows)), need = room => Math.max.apply(null, titles.map(t => linesOf(st, t, room, {}).length));
    let lines = need(w0), s = size(lines); const more = need(s + gap - 8); if (more > lines) { lines = more; s = size(lines); }
    const head = lines * lh + 4, used = cols * s + (cols - 1) * gap, x0 = (st.w - used) / 2, tall = rows * (head + s + foot) + (rows - 1) * 6, y0 = Math.max(MG, (st.h - tall) / 2);
    return Array.from({ length: Math.max(n, two ? 4 : n) }, (_, i) => ({ x: x0 + (i % cols) * (s + gap), y: y0 + head + Math.floor(i / cols) * (head + s + foot + 6), s: s, w: s + gap - 8, top: y0 + lh * 0.8 + Math.floor(i / cols) * (head + s + foot + 6) }));
  }
  function pictures(c, st, list, foot) {
    const at = layOut(st, list.map(p => p.title), foot || 0);
    list.forEach((p, i) => { const r = at[i]; para(st, p.title, r.x, r.top, r.w, {}); paint(c, p.v, p.nx, p.ny, ui.colormap(p.map || 'hot'), p.min, p.max, r.x, r.y, r.s, r.s); });
    return at;
  }
  // an upright colour bar beside a picture of height hh, with its word over it
  function upright(st, map, x, y, hh, lo, hi, word) {
    const lh = LH(); st.text(word, x, y + lh * 0.75, { color: colour('--screen-dim'), halo: false });
    st.colorBar(map, { x: x, y: y + lh * 1.7, h: Math.min(260, hh - lh * 2.3), min: lo, max: hi, ticks: [lo, (lo + hi) / 2, hi] });
  }
  // a formula with letters below the line: _ puts the next letter there
  function formula(st, str, x, y, o) {
    const size = (o && o.size) || 16, parts = String(str).split(/(_.)/).filter(Boolean).map(t => (t[0] === '_' && t.length > 1 ? [t[1], 12, ui.px(4)] : [t, size, 0]));
    const w = parts.map(p => st.textWidth(p[0], { size: p[1] })), sum = w.reduce((a, b) => a + b, 0); let at = x - sum / 2;
    parts.forEach((p, i) => { st.text(p[0], at, y + p[2], { size: p[1], halo: false, color: (o && o.color) || colour('--screen-ink') }); at += w[i]; });
    return sum;
  }
  // a flat scale with its good range and one or more readings: { from, to, good: [a, b], at: [[value, word], ...], label, unit }
  function scaleBar(c, st, g, x, y, w) {
    const X = v => x + w * clamp((v - g.from) / (g.to - g.from), 0, 1), th = 14, lh = LH();
    c.save(); c.fillStyle = colour('--screen-3'); c.fillRect(x, y, w, th);
    if (g.good) { c.fillStyle = colour('--screen-good'); c.globalAlpha = 0.28; c.fillRect(X(g.good[0]), y, X(g.good[1]) - X(g.good[0]), th); c.globalAlpha = 1; }
    c.strokeStyle = colour('--screen-ctl'); c.lineWidth = 1; c.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, th - 1);
    let k = 0; const ink = colour('--screen-ink');
    for (const [v, word] of g.at) {
      if (!isFinite(v)) continue; const p = X(v);
      c.fillStyle = ink; c.fillRect(p - 1.5, y - 5, 3, th + 10); c.beginPath(); c.moveTo(p - 6, y - 12); c.lineTo(p + 6, y - 12); c.lineTo(p, y - 4); c.closePath(); c.fill();
      if (word) { const tw = st.textWidth(word, {}); st.text(word, clamp(p, x + tw / 2, x + w - tw / 2), y - 17 - lh * (k++ % 3), { align: 'center', halo: true }); }
    }
    c.restore();
    st.axis({ edge: 'bottom', from: g.from, to: g.to, step: g.step, box: { x: x, y: y, w: w, h: th }, label: g.label, unit: g.unit });
  }

  // ---------------------------------------------------------------- the dose calibrator picture
  // The chamber is part of the drawing and is made of stage tokens: the sensitive gas --screen-tint, its walls --screen-3 and --screen-ctl.
  function drawChamber(c, st, info) {
    const W = st.w, H = st.h, lh = LH(), ink = colour('--screen-ink'), dim = colour('--screen-dim'), narrow = W < NARROW;
    // the reading: at the right, or above the chamber on a phone
    const rx = narrow ? MG : Math.round(W * 0.47), rw = W - rx - MG, vs = narrow ? 26 : 46;
    let y = MG + 10 + lh * 0.8;
    const plate = hh => { c.save(); c.fillStyle = colour('--screen-2'); c.strokeStyle = colour('--screen-line'); c.lineWidth = 1; c.fillRect(rx, MG, rw, hh); c.strokeRect(rx + 0.5, MG + 0.5, rw - 1, hh - 1); c.restore(); };
    const small = [info.l1, info.l2].filter(Boolean), sw = rw - 24, nSmall = small.reduce((n, t) => n + linesOf(st, t, sw, {}).length, 0), vh = ui.px(vs) * 1.3, both = 'source in a well-type ionisation chamber';
    let ph = 20 + lh * (linesOf(st, info.title || 'Reading', sw, {}).length + nSmall) + vh + 8;
    // where the chamber would come out very small, one line under it names it and its source, and the plate is tighter
    const short = narrow && H - 2 * MG - ph - 6 - 2 * lh < 100 && st.textWidth(both, {}) <= W - 2 * MG;
    if (short) { ph -= 10; y -= 5; }
    plate(ph);
    y = para(st, info.title || 'Reading', rx + 12, y, sw, {});
    const val = info.value === undefined ? '' : String(info.value), tw = st.text(val, rx + 12, y + vh - lh * 1.05, { size: vs, weight: 600, mono: true, halo: false });
    st.text(info.unit || '', rx + 12 + tw + 8, y + vh - lh * 1.05, { size: narrow ? 12 : 16, color: dim, mono: true, halo: false });
    y += vh + 6;
    small.forEach((t, i) => { y = para(st, t, rx + 12, y, sw, { color: i ? dim : ink }); });
    if (info.scale && !narrow) { const room = H - ph - MG, axis = ui.px(12) * 2 + 34, sy = MG + ph + Math.max(26 + lh, (room - axis) / 2 + 10); if (sy + axis < H - 2) scaleBar(c, st, info.scale, rx + 12, sy, rw - 24); }
    // the chamber, cut through the middle
    const top = (narrow ? MG + ph + 6 : MG) + (short ? 6 : lh), bot = H - MG - lh, bh = bot - top, half = narrow ? Math.min(W * 0.36, bh * 0.75) : Math.min(W * 0.2, bh * 0.46), cx = narrow ? W / 2 : MG + (rx - 2 * MG) / 2, well = half * 0.3, wall = Math.max(5, half * 0.06), deep = bh * 0.8;
    c.save();
    c.fillStyle = colour('--screen-3'); c.strokeStyle = colour('--screen-ctl'); c.lineWidth = 1.5; c.fillRect(cx - half, top, 2 * half, bh); c.strokeRect(cx - half, top, 2 * half, bh);
    c.fillStyle = colour('--screen-tint'); c.fillRect(cx - half + wall, top + wall, 2 * (half - wall), bh - 2 * wall);
    c.fillStyle = colour('--screen'); c.fillRect(cx - well, top - 1, 2 * well, deep + 1);
    c.strokeStyle = colour('--screen-ctl'); c.lineWidth = 2; c.beginPath(); c.moveTo(cx - well, top); c.lineTo(cx - well, top + deep); c.lineTo(cx + well, top + deep); c.lineTo(cx + well, top); c.stroke();
    // the holder, the vial and its liquid
    const vw = well * 1.25, vhh = Math.min(deep * 0.42, vw * 2.1), vx = cx - vw / 2, vy = top + deep * 0.88 - vhh, fill = clamp(info.fill === undefined ? 0.5 : info.fill, 0.05, 1);
    c.strokeStyle = dim; c.lineWidth = 2; rail(c, cx, top - 6, cx, vy);
    c.fillStyle = ui.mat('water'); c.fillRect(vx + 1, vy + vhh * (1 - fill), vw - 2, vhh * fill);
    c.strokeStyle = ink; c.lineWidth = 1.5; c.strokeRect(vx, vy, vw, vhh);
    if (info.sleeve) { c.strokeStyle = ui.mat('lead'); c.lineWidth = Math.max(4, well * 0.16); c.strokeRect(vx - well * 0.12, vy - 6, vw + well * 0.24, vhh + 12); }
    // photons leaving the vial and ending in the gas
    c.save(); c.beginPath(); c.rect(cx - half + wall, top + wall, 2 * (half - wall), bh - 2 * wall); c.clip();
    c.strokeStyle = colour('--lamp'); c.lineWidth = 1.5; c.globalAlpha = info.dim || 0.9; c.setLineDash([5, 4]);
    const oy = vy + vhh * (1 - fill / 2), run = half - wall - vw / 2 - 6;
    [-1.2, -0.7, -0.25, 0.2, 0.6].forEach((a, i) => { const L = run * [0.72, 0.95, 0.62, 0.9, 0.7][i], up = Math.tan(a) * L * 0.8; rail(c, cx + vw / 2, oy, cx + vw / 2 + L, oy + up); rail(c, cx - vw / 2, oy, cx - vw / 2 - L, oy + up); });
    c.restore(); c.restore();
    if (!short) st.text('source in the well', cx, top - lh * 0.45, { align: 'center', color: dim });
    st.text(short ? both : 'well-type ionisation chamber', cx, bot + lh * 0.95, { align: 'center', color: dim, halo: false });
    if (!narrow) { c.save(); c.strokeStyle = dim; c.lineWidth = 1; const y1 = top + bh * 0.2, y2 = MG + ph / 2; c.beginPath(); c.moveTo(cx + half, y1); c.bezierCurveTo(cx + half + 40, y1, rx - 40, y2, rx, y2); c.stroke(); c.restore(); }
  }
  const given = () => h('p', { class: 'nm-teach', text: 'Tolerances on this page are this program’s teaching values, not the limits of any protocol: use your own department’s values on the job.' });
  const READ_NOTE = 'Half-lives marked read come from the LNHB recommended-data tables (and TG-43U1 for I-125); every other value is typical and says so.';

  // ====================================================================== tab 1: activity measurement
  function buildCal() {
    const sub = S.cal.sub;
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
    ({ const: calConst, lin: calLin, geo: calGeo, acc: calAcc, dec: calDec })[sub](B, S.cal[sub]);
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
    B.rail('Analysis', [B.slider(s, 'nb', 'Readings in the baseline', 1, 10, 1, ''), B.number(s, 'warn', 'Warning level', '%', { min: 0.1, max: 20, step: 0.5 }), B.number(s, 'act', 'Action level', '%', { min: 0.1, max: 30, step: 0.5 }), given()], { collapsible: true, open: false });
    const ownEl = ownBlock(B, 'const', 'readings', { accept: ['table'], title: 'Your reference-source readings', help: 'A table with one row per reading: the day (or the hour) and the reading in MBq. For a reference source that decays, choose the nuclide below the chart so the baseline is decay-corrected.',
      columns: [{ id: 't', label: 'Time', units: [['d', 1], ['h', 1 / 24], ['min', 1 / 1440]], match: /day|time|date|hour/i, index: 0 }, { id: 'm', label: 'Reading', units: [['MBq', 1], ['kBq', 1e-3], ['GBq', 1e3], ['mCi', 37], ['uCi', 0.037]], match: /read|activity|MBq|value|mci/i, index: 1 }],
      sample: () => { const sr = NM.constancySeries({ n: 24, A0: 7.4, hl: NUC.cs137.hl, scn: 'drift', rate: -0.0022 }, 77), rows = sr.days.map((d, i) => [d, +sr.readings[i].toFixed(4)]); return { kind: 'table', fromSample: true, name: 'Sample: 24 daily readings of a Cs-137 source', columns: [{ name: 'Day', unit: 'd' }, { name: 'Reading', unit: 'MBq' }], rows: rows, meta: { format: 'text', delimiter: 'comma', header: true } }; } },
      () => B.upd());
    B.rail('My own data', [ownEl, B.select(s, 'corr', 'Decay-correct my readings for', [['none', 'Nothing (long-lived source)'], ['cs137', 'Cs-137'], ['co57', 'Co-57'], ['ba133', 'Ba-133'], ['co60', 'Co-60'], ['tc99m', 'Tc-99m']])], { collapsible: true, open: false });
    B.canvas({ label: 'A dose calibrator and its reading' });
    const t = { max: B.tile('max', 'Largest deviation', '%', { help: 'The largest absolute value of 100 (reading / expected - 1) over the series.' }), na: B.tile('na', 'Days beyond the action level', 'd'), tr: B.tile('tr', 'Trend', '% per day'), vd: B.tile('vd', 'Verdict', '') };
    const ch = B.chart('Deviation from the decay-corrected baseline', 'chart', { aspect: 0.45 });
    const tbl = B.table('tbl', 'Readings, expected readings and deviations by day', [{ key: 'd', label: 'Day', num: true }, { key: 'm', label: 'Reading (MBq)', num: true }, { key: 'e', label: 'Expected (MBq)', num: true }, { key: 'v', label: 'Deviation (%)', num: true }]);
    B.panel('Readings', tbl, { id: B.id('readings') });
    B.panel('What a failed constancy test means', B.note([tx('A step or a drift in the deviation, with the source unchanged, is the instrument: electronics, a contaminated well liner or a changed liner position. A single outlier is more often a mistake in the set-up of that day. The first thing to do when a reading is outside the action level is to repeat it with the source in the same holder, then with a second source.'), given()]));
    B.wb.trace({ chart: ch });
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
      t.na.update({ value: shown.nAction, sub: 'warning to action: ' + (shown.nWarn ? shown.nWarn + ' more' : 'none') });
      t.tr.update({ value: +shown.slope.toFixed(3), sub: '± ' + sig(shown.slopeErr, 2) + ' (1 s.e.)', state: shown.trend ? 'warn' : 'good' });
      t.vd.update({ value: shown.nAction ? 'Fail' : shown.trend ? 'Trend' : shown.nWarn ? 'Warning' : 'Pass', state: shown.nAction ? 'bad' : shown.trend || shown.nWarn ? 'warn' : 'good', sub: shown.trend ? 'the trend must be found' : 'by the action level' });
      const series = [lineSeries('Simulated source', '--s1', an.dev.map((v, i) => [sr.days[i], v]), { markers: 'circle', width: 1.5 })];
      if (oa) series.push(lineSeries('Your readings', '--s2', oa.dev.map((v, i) => [own.map.t.values[i], v]), { markers: 'diamond', dash: [5, 3], width: 1.5 }));
      const all = shown === oa ? own.map.t.values : sr.days;
      series.push.apply(series, tolLines(all, s.warn, s.act));
      ch.set({ x: { label: 'Day', unit: 'd' }, y: { label: 'Deviation from baseline', unit: '%', min: Math.min(-s.act * 1.3, ...series[0].pts.map(p => p[1])) , max: Math.max(s.act * 1.3, ...series[0].pts.map(p => p[1])) }, series: series, label: 'Constancy deviation against day, with action levels' });
      tbl.setRows(shown.dev.map((v, i) => ({ d: fx(shown === oa ? own.map.t.values[i] : sr.days[i], 1), m: sig(shown === oa ? own.map.m.values[i] : sr.readings[i], 4), e: sig(shown.expected[i], 4), v: (v >= 0 ? '+' : '') + fx(v, 2) })).slice(0, 60));
      const li = shown.n - 1;
      last = { title: 'Reading, day ' + fx(shown === oa ? own.map.t.values[li] : sr.days[li], 1), value: sig(shown === oa ? own.map.m.values[li] : sr.readings[li], 4), unit: 'MBq', l1: 'Expected ' + sig(shown.expected[li], 4) + ' MBq', l2: (shown.dev[li] >= 0 ? '+' : '') + fx(shown.dev[li], 2) + ' % from the baseline', fill: 0.45,
        scale: { from: -2 * s.act, to: 2 * s.act, good: [-s.act, s.act], at: [[shown.dev[li], 'last day']], label: 'Deviation; the shaded part is within the action level', unit: '%' } };
      B.mine(!!oa);
      B.alt('A dose calibrator showing ' + last.value + ' megabecquerel on the last day, ' + fx(shown.dev[li], 2) + ' per cent from the baseline');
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
      B.canvas({ label: 'A dose calibrator and its reading' });
      const t = { max: B.tile('max', 'Largest departure from linearity', '%'), hl: B.tile('hl', 'Fitted half-life', 'h', { help: 'From the straight-line fit of ln(reading) against time over the low-activity readings. Under it: the nominal half-life in hours, and how far the fit is from it.' }), at: B.tile('at', 'At a reading of', 'MBq'), vd: B.tile('vd', 'Verdict', '') };
      const c1 = B.chart('Readings and the fitted decay line', 'chart1', { aspect: 0.5 }), c2 = B.chart('Departure from the fitted line, against the reading', 'chart2', { aspect: 0.5 });
      B.panel('Method and limits', B.note([tx('The fit uses the readings at or below one fifth of the largest reading. The line is then extended to the highest readings: a departure there is the instrument saturating, not the source decaying differently. A run that starts at the highest activity the department uses and ends after about four half-lives covers the whole range.'), given()]));
      B.wb.trace({ chart: c1 });
      let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
      B.upd = () => {
        const As = s.loss > 0 ? s.A0 * (1 - s.loss / 100) / (s.loss / 100) : 0, sr = NM.linearitySeries({ A0: s.A0, hl: tc.hl, sat: As, noise: s.noise / 100 }, s.seed);
        let t_ = sr.t, M = sr.M, who = 'simulated', hlN = tc.hl;
        const own = OWN.lin && OWN.lin.map && OWN.lin.map.t ? OWN.lin : null;
        if (own) { t_ = own.map.t.values; M = own.map.m.values; who = 'your readings'; hlN = NUC[s.corr].hl; }
        const an = NM.linearityAnalysis(t_, M, { hlH: hlN, act: TEACH.linAct });
        t.hl.update({ value: an.hlFit, sub: 'nominal ' + sig(hlN, 5) + (an.hlDiff === null ? ' h' : ', ' + (an.hlDiff >= 0 ? '+' : '') + fx(an.hlDiff, 2) + ' %') });
        t.max.update({ value: an.max, state: stateOf(an.max, TEACH.linAct * 0.6, TEACH.linAct), sub: who + '; teaching action level ±' + TEACH.linAct + ' %' });
        t.at.update({ value: an.at >= 0 ? M[an.at] : NaN, sub: 'at ' + (an.at >= 0 ? fx(t_[an.at], 1) : '–') + ' h' });
        t.vd.update({ value: an.max > TEACH.linAct ? 'Fail' : 'Pass', state: an.max > TEACH.linAct ? 'bad' : 'good' });
        c1.set({ x: { label: 'Time', unit: 'h' }, y: { label: 'Reading', unit: 'MBq', log: true, min: Math.min.apply(null, M.filter(v => v > 0)) * 0.7, max: Math.max.apply(null, M) * 1.4 }, series: [lineSeries('Reading', '--s1', t_.map((x, i) => [x, M[i]]), { markers: 'circle', type: 'line', width: 0.5 }), lineSeries('Fitted decay line', '--s2', t_.map((x, i) => [x, an.line[i]]), { dash: [6, 4] })], label: 'Readings against time on a log axis with the fitted decay line' });
        const pts = t_.map((x, i) => [M[i], an.dev[i]]).filter(p => isFinite(p[1])).sort((a, b) => a[0] - b[0]);
        c2.set({ x: { label: 'Reading', unit: 'MBq', log: true }, y: { label: 'Departure from the line', unit: '%', min: -Math.max(15, an.max * 1.2), max: Math.max(15, an.max * 1.2) }, series: [lineSeries('Departure', '--s1', pts, { markers: 'circle' }), lineSeries('Action level', '--ink-3', [[pts[0][0], TEACH.linAct], [pts[pts.length - 1][0], TEACH.linAct]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[pts[0][0], -TEACH.linAct], [pts[pts.length - 1][0], -TEACH.linAct]], { dash: [6, 4], width: 1.2 })], label: 'Departure from the fitted line against the reading' });
        last = { title: 'Highest reading', value: sig(Math.max.apply(null, M), 4), unit: 'MBq', l1: 'Fitted half-life ' + sig(an.hlFit, 4) + ' h', l2: 'Largest departure ' + fx(an.max, 1) + ' %', fill: 0.7, scale: { from: -4 * TEACH.linAct, to: 4 * TEACH.linAct, good: [-TEACH.linAct, TEACH.linAct], at: [[an.at >= 0 ? an.dev[an.at] : NaN, 'largest']], label: 'Departure; the shaded part is within the teaching level', unit: '%' } };
        B.mine(!!own); B.alt('A dose calibrator showing the highest reading, ' + last.value + ' megabecquerel; the largest departure from the fitted line is ' + fx(an.max, 1) + ' per cent'); B.stg.redraw();
      };
    } else {
      B.rail('Source and instrument', [B.slider(s, 'sleeveA', 'Activity in the high run', 500, 20000, 100, 'MBq', { log: true }), B.slider(s, 'sleeveLoss', 'Non-linearity: loss at the highest reading', 0, 25, 0.5, '%')]);
      B.canvas({ label: 'A dose calibrator with a lead sleeve around the vial' });
      const t = { max: B.tile('max', 'Largest departure from linearity', '%'), vd: B.tile('vd', 'Verdict', ''), f: B.tile('f', 'Most attenuating sleeve passes', '', { sub: 'of the unshielded reading' }) };
      const tbl = B.table('tbl', 'Sleeve factors, readings and departures from linearity', [{ key: 'k', label: 'Sleeve' }, { key: 'f', label: 'Factor found at low activity', num: true }, { key: 'a', label: 'Activity equivalent (MBq)', num: true }, { key: 'm', label: 'High-run reading (MBq)', num: true }, { key: 'd', label: 'Departure (%)', num: true }]);
      B.panel('Sleeves, factors and the departure from linearity', tbl, { span: 'all' });
      const ch = B.chart('Departure from linearity against the activity equivalent', 'chart', { aspect: 0.5 });
      B.panel('Method', B.note([tx('A low-activity source (here 200 MBq, on the linear part of the response) is read with no sleeve and with each nested sleeve; each reading over the unshielded one is that sleeve’s factor. The same source at a high activity is then read the same way. A sleeve of factor f makes the instrument see only f times the activity, so a reading through it that is not f times the unshielded reading shows the response is not linear between those two activities.'), given()]));
      B.wb.trace({ chart: ch });
      let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading', sleeve: true });
      B.upd = () => {
        const As = s.sleeveLoss > 0 ? s.sleeveA * (1 - s.sleeveLoss / 100) / (s.sleeveLoss / 100) : 0, rows = NM.sleeveRun({ A: s.sleeveA, low: 200, sat: As }, s.seed);
        const mx = Math.max.apply(null, rows.map(r => Math.abs(r.dev)));
        t.max.update({ value: mx, state: stateOf(mx, TEACH.linAct * 0.6, TEACH.linAct), sub: 'teaching action level ±' + TEACH.linAct + ' %' }); t.vd.update({ value: mx > TEACH.linAct ? 'Fail' : 'Pass', state: mx > TEACH.linAct ? 'bad' : 'good' }); t.f.update({ value: rows[rows.length - 1].f });
        tbl.setRows(rows.map(r => ({ k: r.k === 0 ? 'None' : 'Sleeve ' + r.k, f: fx(r.f, 3), a: sig(r.A, 4), m: sig(r.reading, 4), d: (r.dev >= 0 ? '+' : '') + fx(r.dev, 2) })));
        ch.set({ x: { label: 'Activity equivalent', unit: 'MBq', log: true }, y: { label: 'Departure from linearity', unit: '%', min: -Math.max(15, mx * 1.2), max: Math.max(15, mx * 1.2) }, series: [lineSeries('Departure', '--s1', rows.map(r => [r.A, r.dev]).sort((a, b) => a[0] - b[0]), { markers: 'circle' }), lineSeries('Action level', '--ink-3', [[rows[rows.length - 1].A, TEACH.linAct], [rows[0].A, TEACH.linAct]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[rows[rows.length - 1].A, -TEACH.linAct], [rows[0].A, -TEACH.linAct]], { dash: [6, 4], width: 1.2 })], label: 'Departure from linearity against activity equivalent' });
        last = { title: 'Unshielded reading', value: sig(rows[0].reading, 4), unit: 'MBq', l1: 'Sleeves: ' + (rows.length - 1), l2: 'Largest departure ' + fx(mx, 1) + ' %', fill: 0.7, sleeve: true, scale: { from: -4 * TEACH.linAct, to: 4 * TEACH.linAct, good: [-TEACH.linAct, TEACH.linAct], at: [[rows.reduce((a, r) => (Math.abs(r.dev) > Math.abs(a) ? r.dev : a), 0), 'largest']], label: 'Departure; the shaded part is within the teaching level', unit: '%' } };
        B.alt('A dose calibrator reading ' + last.value + ' megabecquerel with no sleeve; a lead sleeve is drawn round the vial'); B.stg.redraw();
      };
    }
    B.upd();
  }

  function calGeo(B, s) {
    const keys = ['tc99m', 'f18', 'i131', 'i125', 'in111', 'lu177', 'ga67', 'tl201', 'i123'];
    B.rail('Source', [B.select(s, 'nuc', 'Nuclide (photon energy used)', keys.map(k => [k, NUC[k].n + ', ' + fx(NUC[k].E, 0) + ' keV' + (NUC[k].eRead ? '' : ' (typical)')])), B.slider(s, 'vol', 'Volume of liquid', 0.5, 30, 0.1, 'mL'), B.select(s, 'cont', 'Container', Object.keys(CONT).map(k => [k, CONT[k].n]))]);
    B.canvas({ label: 'A dose calibrator with a vial in the well' });
    const t = { rel: B.tile('rel', 'Response relative to 3 mL in glass', '%', { help: 'The ratio of the reading for this volume and container to the reading of the same activity in 3 mL in the glass vial the calibration refers to.' }), cont: B.tile('cont', 'From the container alone', '%'), vol: B.tile('vol', 'From the volume alone', '%'), vd: B.tile('vd', 'Needs a correction factor?', '') };
    const c1 = B.chart('Response against volume, three containers', 'chart1', { aspect: 0.5 }), c2 = B.chart('Response against photon energy, for this volume and container', 'chart2', { aspect: 0.5 });
    B.panel('What to do about it', B.note([tx('A calibrator is set for the nuclide, and its setting assumes a geometry. When the volume or the container differs from the reference, the reading is wrong by the factor read from the first chart. Where the effect exceeds the department’s limit, a correction factor measured for that geometry (a dilution series for volume, and a series of containers) is applied, or the activity is transferred to the reference geometry. The effect is small at 140 keV and large at 28 keV, because the attenuation coefficient of water and glass rises steeply as the energy falls.'), tx('The numbers come from a first-order model with the engine’s attenuation data: they show the size and direction of the effects, and a real chamber must be measured.'), given()]));
    B.wb.trace({ chart: c1 });
    let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
    B.upd = () => {
      const E = NUC[s.nuc].E, rel = NM.geomRelative(E, s.vol, s.cont), relC = NM.geomRelative(E, 3, s.cont), relV = NM.geomRelative(E, s.vol, 'glass');
      const lim = 100 - TEACH.geoAct;
      t.rel.update({ value: 100 * rel, sub: NUC[s.nuc].n + ' at ' + fx(E, 1) + ' keV', state: Math.abs(100 * rel - 100) > TEACH.geoAct ? 'bad' : Math.abs(100 * rel - 100) > TEACH.geoAct / 2 ? 'warn' : 'good' });
      t.cont.update({ value: 100 * relC, sub: 'at 3 mL' }); t.vol.update({ value: 100 * relV, sub: 'in the glass vial' });
      t.vd.update({ value: Math.abs(100 * rel - 100) > TEACH.geoAct ? 'Yes' : 'No', sub: 'beyond ±' + TEACH.geoAct + ' % (teaching value)' });
      const vs = []; for (let v = 0.5; v <= 30.01; v += 0.5) vs.push(v);
      c1.set({ x: { label: 'Volume', unit: 'mL' }, y: { label: 'Response relative to 3 mL in glass', unit: '%', min: Math.min(60, 100 * Math.min(rel, NM.geomRelative(E, 30, 'thick')) - 3), max: 112 }, series: Object.keys(CONT).map((k, i) => lineSeries(CONT[k].n, ['--s1', '--s2', '--s3'][i], vs.map(v => [v, 100 * NM.geomRelative(E, v, k)]), i === 2 ? { dash: [5, 3] } : {})), marks: [{ x: s.vol, label: fx(s.vol, 1) + ' mL' }], label: 'Response against volume for three containers' });
      const es = []; for (let e = 20; e <= 700; e *= 1.05) es.push(e);
      c2.set({ x: { label: 'Photon energy', unit: 'keV', log: true }, y: { label: 'Response relative to 3 mL in glass', unit: '%', min: 40, max: 130 }, series: [lineSeries(fx(s.vol, 1) + ' mL, ' + CONT[s.cont].n, '--s1', es.map(e => [e, 100 * NM.geomRelative(e, s.vol, s.cont)])), lineSeries('30 mL, glass', '--s2', es.map(e => [e, 100 * NM.geomRelative(e, 30, 'glass')]), { dash: [5, 3] })], marks: [{ x: E, label: NUC[s.nuc].n }], label: 'Response against photon energy' });
      last = { title: 'Reading relative to the reference', value: fx(100 * rel, 1), unit: '%', l1: NUC[s.nuc].n + ', ' + fx(s.vol, 1) + ' mL', l2: CONT[s.cont].n, fill: clamp(s.vol / 30, 0.08, 1), scale: { from: 60, to: 140, good: [100 - TEACH.geoAct, 100 + TEACH.geoAct], at: [[100 * rel, '']], label: 'Response; the shaded part is within the teaching level', unit: '%' } };
      B.alt('A vial of ' + fx(s.vol, 1) + ' millilitres in a calibrator; the response is ' + fx(100 * rel, 1) + ' per cent of the reference'); B.stg.redraw();
    };
    B.upd();
  }

  function calAcc(B, s) {
    const SRC = [{ k: 'cs137', A: 7.4 }, { k: 'co57', A: 3.7 }, { k: 'ba133', A: 3.0 }];
    B.rail('Check sources', [B.slider(s, 'age', 'Time since the certificate date', 0.1, 10, 0.1, 'a', { help: 'The certificate gives the activity on one date. The expected value is that activity decayed to today.' })]);
    B.rail('Setting error of the calibrator for each nuclide', SRC.map((x, i) => ui.slider({ id: B.id('bias' + i), label: NUC[x.k].n + ' reads', min: -10, max: 10, step: 0.1, value: s.bias[i], unit: '%', onChange: v => { s.bias[i] = v; B.upd(); } })));
    B.canvas({ label: 'A dose calibrator and its reading' });
    const t = { max: B.tile('max', 'Largest deviation', '%'), vd: B.tile('vd', 'Verdict', '') };
    const ch = B.chart('Deviation of the reading from the decay-corrected certificate activity', 'chart', { aspect: 0.45 });
    const tbl = B.table('tbl', 'Check sources: certificate, expected and read activity', [{ key: 'n', label: 'Source' }, { key: 'c', label: 'Certificate (MBq)', num: true }, { key: 'e', label: 'Expected today (MBq)', num: true }, { key: 'm', label: 'Reading (MBq)', num: true }, { key: 'd', label: 'Deviation (%)', num: true }, { key: 's', label: 'Result' }]);
    B.panel('Check sources', tbl, { span: 'all' });
    B.panel('About accuracy testing', B.note([tx('A calibrator is accurate when it reads a source of known activity correctly at the energies it will be used for, so the check set spans low, medium and high energy. A reading that is wrong by the same percentage for every source points to the electronics; a wrong reading for one nuclide only points to its setting. Co-57 and Ba-133 half-lives here are typical values, not read.'), tx('The certificate activities are made up for this page, a few MBq each. ' + READ_NOTE), given()]));
    B.wb.trace({ chart: ch });
    let last = null; B.draw = (c, stg) => drawChamber(c, stg, last || { title: 'Reading' });
    B.upd = () => {
      const rows = NM.accuracyRun(SRC.map((x, i) => ({ k: x.k, A: x.A, bias: s.bias[i] / 100 })), s.age, s.seed);
      const mx = Math.max.apply(null, rows.map(r => Math.abs(r.dev)));
      t.max.update({ value: mx, state: stateOf(mx, TEACH.accAct * 0.6, TEACH.accAct), sub: 'teaching action level ±' + TEACH.accAct + ' %' }); t.vd.update({ value: mx > TEACH.accAct ? 'Fail' : 'Pass', state: mx > TEACH.accAct ? 'bad' : 'good' });
      tbl.setRows(rows.map(r => ({ n: nucName(r.k), c: fx(r.cert, 2), e: sig(r.expected, 4), m: sig(r.measured, 4), d: (r.dev >= 0 ? '+' : '') + fx(r.dev, 2), s: Math.abs(r.dev) > TEACH.accAct ? 'Fail' : 'Pass' })));
      ch.set({ x: { label: 'Source (1 Cs-137, 2 Co-57, 3 Ba-133)', min: 0.4, max: 3.6 }, y: { label: 'Deviation', unit: '%', min: -Math.max(12, mx * 1.3), max: Math.max(12, mx * 1.3) }, series: [lineSeries('Deviation', '--s1', rows.map((r, i) => [i + 1, r.dev]), { type: 'bars' }), lineSeries('Action level', '--ink-3', [[0.4, TEACH.accAct], [3.6, TEACH.accAct]], { dash: [6, 4], width: 1.2 }), lineSeries('Action level (negative)', '--ink-3', [[0.4, -TEACH.accAct], [3.6, -TEACH.accAct]], { dash: [6, 4], width: 1.2 })], label: 'Deviation of three check sources' });
      last = { title: 'Cs-137, deviation from its certificate', value: (rows[0].dev >= 0 ? '+' : '') + fx(rows[0].dev, 2), unit: '%', l1: 'Co-57 ' + fx(rows[1].dev, 2) + ' %', l2: 'Ba-133 ' + fx(rows[2].dev, 2) + ' %', fill: 0.3, scale: { from: -3 * TEACH.accAct, to: 3 * TEACH.accAct, good: [-TEACH.accAct, TEACH.accAct], at: rows.map(r => [r.dev, nucName(r.k)]), label: 'Deviation; the shaded part is within the teaching level', unit: '%' } };
      B.alt('A dose calibrator; the reading of Cs-137 is ' + fx(rows[0].dev, 2) + ' per cent from its certificate, of Co-57 ' + fx(rows[1].dev, 2) + ' per cent and of Ba-133 ' + fx(rows[2].dev, 2) + ' per cent'); B.stg.redraw();
    };
    B.upd();
  }

  function calDec(B, s) {
    const keys = Object.keys(NUC);
    B.rail('Nuclide and time', [B.select(s, 'nuc', 'Nuclide', keys.map(k => [k, NUC[k].n + (NUC[k].read ? '' : ' (typical)')])), B.slider(s, 'A0', 'Activity at time zero', 1, 20000, 1, 'MBq', { log: true }), B.slider(s, 't', 'Time since then', 0, 240, 0.5, '', { help: 'Set the unit below.' }), B.seg(s, 'unit', 'Unit of time', [['min', 'min'], ['h', 'h'], ['d', 'd']], { size: 'small' })]);
    B.rail('Generator', [B.toggle(s, 'gen', 'Show a Mo-99 / Tc-99m generator'), B.slider(s, 'branch', 'Branching to Tc-99m (typical)', 0.5, 1, 0.005, '', { help: 'The share of Mo-99 decays that reach the metastable state of Tc-99m. 0.875 is a typical value, not read for this program.' })], { collapsible: true, open: false });
    let guess = null;
    const pgD = predictGroup({ id: 'nm-pr-decay', title: 'Predict first', prompt: 'How much activity (MBq) is left after four half-lives of the nuclide chosen, starting from the activity set?', unit: 'MBq', tolerance: 0.15, format: v => sig(v, 3),
      actual: () => s.A0 * NM.decayFactor(4 * NUC[s.nuc].hl, NUC[s.nuc].hl),
      onShow: g => { guess = g; B.upd(); },
      explain: a => 'The model: ' + sig(a, 3) + ' MBq, one sixteenth of the start. Each half-life halves what is left, so four of them leave (1/2)^4 = 1/16, whatever the nuclide.' });
    B.wb.predictSlot(pgD);
    B.canvas({ label: 'A decaying source in the dose calibrator' });
    const t = { A: B.tile('A', 'Activity now', 'MBq'), f: B.tile('f', 'Fraction remaining', '%'), lam: B.tile('lam', 'Decay constant', '1/h'), tm: B.tile('tm', 'Mean life', 'h') };
    const ch = B.chart('Activity against time', 'chart', { aspect: 0.5 });
    const tbl = B.table('tbl', 'Half-lives and where they come from', [{ key: 'n', label: 'Nuclide' }, { key: 'h', label: 'Half-life', num: true }, { key: 's', label: 'Source' }]);
    B.panel('Half-lives used in this program', tbl, { span: 'all' });
    const gc = B.chart('Mo-99 and Tc-99m after an elution, at the branching set', 'gchart', { aspect: 0.5 });
    B.panel('What to remember', B.note([tx('A(t) = A0 · 2^(-t / T1/2) = A0 · exp(-λ t), with λ = ln 2 / T1/2. Decay correction to a reference time multiplies by the reciprocal. The Tc-99m activity in a generator grows towards a maximum after about 23 h (transient equilibrium, the daughter then falls with the parent’s half-life), and the maximum is computed here from the two half-lives.'), tx(READ_NOTE)]));
    B.wb.trace({ chart: ch });
    B.draw = (c, stg) => { const f = B.frac === undefined ? 1 : B.frac; drawChamber(c, stg, { title: nucName(s.nuc), value: sig(B.A, 4), unit: 'MBq now', l1: fx(100 * f, 1) + ' % of the starting activity', l2: 'half-life ' + NM.hlLabel(s.nuc), fill: clamp(f, 0.08, 1), dim: 0.3 + 0.7 * f, scale: { from: 0, to: 100, at: [[100 * f, '']], label: 'Share of the activity left', unit: '%' } }); };
    B.upd = what => {
      if (what === 'nuc' || what === 'A0') guess = null;      // the prediction was made for the case before
      const n = NUC[s.nuc], th = s.unit === 'min' ? s.t / 60 : s.unit === 'd' ? s.t * 24 : s.t, f = NM.decayFactor(th, n.hl);
      B.frac = f; B.A = s.A0 * f;
      if (s.nuc === 'f18' && Math.abs(s.A0 - 1100) < 0.5) { const e = Math.abs(B.A - 370) / 370; mprog('nm-f18-timer', 1 - Math.min(1, e), fx(B.A, 0) + ' MBq left'); if (e <= 0.1) mdone('nm-f18-timer', { stars: e <= 0.01 ? 3 : e <= 0.03 ? 2 : 1, value: +B.A.toFixed(0), unit: 'MBq', note: 'After ' + fx(th * 60, 0) + ' minutes' }); }
      t.A.update({ value: B.A }); t.f.update({ value: 100 * f }); t.lam.update({ value: LN2 / n.hl, sub: 'half-life ' + NM.hlLabel(s.nuc) + (n.read ? ', read' : ', typical') }); t.tm.update({ value: n.hl / LN2 });
      const T = [], mark = guess > 0 ? ui.predictMark(null, { x: 4 * n.hl, y: guess }) : null, span = Math.max(th, 1e-6, (mark ? 4 : 3) * n.hl) * 1.05; for (let i = 0; i <= 120; i++) T.push(span * i / 120);
      ch.set({ x: { label: 'Time', unit: 'h' }, y: { label: 'Activity', unit: 'MBq', log: true, min: s.A0 * 0.02 }, series: [lineSeries(n.n, '--s1', T.map(x => [x, s.A0 * NM.decayFactor(x, n.hl)]))].concat(mark || []), marks: [{ x: th, label: fx(100 * f, 1) + ' %' }], label: 'Activity against time on a log axis' });
      tbl.setRows(keys.map(k => ({ n: NUC[k].n, h: NM.hlLabel(k), s: NUC[k].read ? 'Read: ' + NUC[k].src : 'Typical' })));
      if (s.gen) {
        const Tg = []; for (let i = 0; i <= 120; i++) Tg.push(96 * i / 120);
        const pk = NM.generatorPeak(NUC.mo99.hl, NUC.tc99m.hl);
        gc.set({ x: { label: 'Time since the elution', unit: 'h' }, y: { label: 'Activity', unit: 'MBq' }, series: [lineSeries('Mo-99 (parent)', '--s1', Tg.map(x => [x, 1000 * NM.decayFactor(x, NUC.mo99.hl)])), lineSeries('Tc-99m (daughter)', '--s2', Tg.map(x => [x, NM.generator(1000, NUC.mo99.hl, NUC.tc99m.hl, s.branch, x)]))], marks: [{ x: pk, label: 'maximum at ' + fx(pk, 1) + ' h' }], label: 'Mo-99 and Tc-99m activity against time for a 1000 MBq generator' });
      } else gc.set({ x: { label: 'Time', unit: 'h' }, y: { label: 'Activity', unit: 'MBq' }, series: [], empty: 'Switch on "Show a Mo-99 / Tc-99m generator" in the controls.', label: 'Generator chart, off' });
      B.alt('A source of ' + n.n + ' with ' + fx(100 * f, 1) + ' per cent of its activity left, ' + sig(B.A, 4) + ' megabecquerel'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== tab 2: gamma camera
  function buildCam() {
    const sub = S.cam.sub;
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
      tx('Parallel-hole resolution R_g = d (L_eff + b + c) / L_eff, with d the hole width, L_eff = L − 2/μ the effective hole length (μ the linear attenuation coefficient of lead, from the program’s engine tables), b the source distance and c the depth of interaction in the crystal. The system resolution adds the intrinsic resolution in quadrature, sqrt(R_g^2 + R_i^2).'),
      tx('Geometric efficiency, derived for square holes: the fraction of directions in which a ray is transmitted, at a position chosen at random, is (d / (d + t))² (1 − |θ_x| L/d)(1 − |θ_y| L/d) for small angles, and integrating over the sphere gives g = (1/4 pi)(d / L_eff)^2 (d / (d + t))^2. Hexagonal holes of the same width pass 13 % less; the dependences are the same. The dimensions of the parallel-hole designs come from published tables, except the septum of the high sensitivity design, which was chosen here.'),
      tx('Septal penetration: the shortest path through a septum between two holes that a ray can take is w = t sqrt(1 + (L / (2d + t))^2); exp(-mu w) is the worst-case transmission, the floor for the design. Rays that cross only the corner of a septum meet less lead and get through more easily, which is what the Monte Carlo adds. The engine is a two-dimensional slice, so the septa here are slabs with no end walls, and it has no lead K X-rays.'),
      tx('Uniformity definitions are in the panel of that page; use the ones your own protocol states.')];
    const B = makeBuilder('cam', sub, titles[sub], purposes[sub], limits, about);
    ({ anger: camAnger, spec: camSpec, coll: camColl, septal: camSeptal, flood: camFlood, bars: camBars, dead: camDead })[sub](B, S.cam[sub]);
  }

  // ---- crystal, tubes and Anger logic
  function camAnger(B, s) {
    const R = NM.rng(s.seed), hist = new Array(40).fill(0); let pm = NM.pmtLayout(s.rings, s.pitch), ev = null, trail = [], nEv = 0, acc = 0, stats = null, optKey = '', geo = null;
    const opts = () => ({ rings: s.rings, pitch: s.pitch, spread: s.spread, pePerKeV: s.pe, E: s.E });
    B.rail('Crystal and tubes', [B.seg(s, 'rings', 'Tubes', [[2, '19'], [3, '37']], { rebuild: false }), B.slider(s, 'pitch', 'Tube pitch', 4, 9, 0.1, 'cm'), B.slider(s, 'spread', 'Light spread, 1 s.d.', 1, 6, 0.1, 'cm', { help: 'How widely the scintillation light of one event is shared between the tubes, set by the thickness of the crystal and light guide.' }), B.slider(s, 'pe', 'Photoelectrons per keV (typical)', 1.5, 12, 0.1, '')]);
    B.rail('The photon', [B.slider(s, 'E', 'Energy', 60, 511, 0.5, 'keV'), B.slider(s, 'x', 'Position x', -12, 12, 0.1, 'cm'), B.slider(s, 'y', 'Position y', -12, 12, 0.1, 'cm')]);
    // the photon can also be placed on the picture: a press on the tube array, or the arrow keys
    const put = (x, y) => { s.x = +clamp(x, -12, 12).toFixed(1); s.y = +clamp(y, -12, 12).toFixed(1); B.ctl.x.set(s.x); B.ctl.y.set(s.y); B.upd(); };
    B.canvas({ label: 'The crystal, photomultiplier tubes and a detected event', keys: 'The arrow keys, or a press on the tubes, move the photon.',
      onKey: e => { const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, 0.5], ArrowDown: [0, -0.5] }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return false; put(s.x + d[0], s.y + d[1]); return true; },
      onPointer: (kind, w, e, p) => { if (!geo || (kind !== 'down' && kind !== 'move')) return false; const x = (p[0] - geo.cx) / geo.sc, y = (geo.cy - p[1]) / geo.sc; if (kind === 'down' && Math.hypot(x, y) > geo.ext) return false; put(x, y); return true; } });
    B.play({ id: 'nm-anger-play', label: 'Play', stepLabel: 'Add 10 events', tick: dt => { acc += dt; while (acc > 0.18) { acc -= 0.18; oneEvent(); } }, step: () => { for (let i = 0; i < 10; i++) oneEvent(true); B.upd('tally'); }, onWord: () => B.upd('tally') });
    B.tool(ui.button({ id: 'nm-anger-step', label: 'One event', icon: 'step', kind: 'quiet', onClick: () => oneEvent() }));
    B.tool(ui.button({ id: 'nm-anger-run', label: 'Add 500', icon: 'plus', kind: 'quiet', onClick: () => { for (let i = 0; i < 500; i++) oneEvent(true); B.upd('tally'); } }));
    B.tool(ui.button({ id: 'nm-anger-clear', label: 'Clear', icon: 'reset', kind: 'quiet', onClick: () => { trail = []; hist.fill(0); nEv = 0; ev = null; B.upd('tally'); } }));
    const t = { fw: B.tile('fw', 'Intrinsic resolution', 'mm', { help: 'Full width at half maximum of the estimated position of a point source, from 800 simulated events.' }), er: B.tile('er', 'Energy resolution', '%', { help: 'FWHM of the summed signal Z as a percentage of its mean.' }), ev: B.tile('ev', 'Last event: position error', 'mm'), n: B.tile('n', 'Events shown', 'events') };
    const c1 = B.chart('Energy signal Z of the events (photoelectrons)', 'chart1', { aspect: 0.5 }), c2 = B.chart('Estimated position against true position along x', 'chart2', { aspect: 0.5 });
    B.panel('Reading the picture', B.note([tx('Left: a side view. The photon passes a collimator hole, interacts in the crystal, and the light spreads to the tubes. Right: the tube array from the front (on a narrow screen this view is drawn alone). Each tube is shaded by the share of the light it collected; the cross is the true position of the interaction, the diamond the Anger estimate, and the dots the last few estimates. Move the source towards the edge of the array and the estimate is pulled inwards: that is the position compression at the edge of the field of view.'), tx('The photoelectron yield and light spread are typical teaching values. An intrinsic resolution of a few millimetres at 140 keV is what a real camera achieves; the energy resolution here follows from counting statistics alone, and a real one is a little worse.')]));
    function oneEvent(quiet) {
      ev = NM.angerEvent(s.x, s.y, s.E, opts(), R, pm); nEv++;
      trail.push([ev.x, ev.y]); if (trail.length > 150) trail.shift();
      const top = 1.6 * s.E * s.pe; let b = Math.floor(hist.length * ev.S / top); b = clamp(b, 0, hist.length - 1); hist[b]++;
      if (!quiet) B.upd('tally');
    }
    if (ui.motionPaused()) for (let i = 0; i < 120; i++) oneEvent(true);
    B.wb.trace({ chart: c1 });
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), dim = colour('--screen-dim'), ink = colour('--screen-ink'), line = colour('--screen-line'), lamp = colour('--lamp'), acnt = colour('--screen-accent'), narrow = W < NARROW;
      const say = ev ? 'Z = ' + fx(ev.S, 0) + ' pe, estimate (' + fx(ev.x, 2) + ', ' + fx(ev.y, 2) + ') cm' : 'No event yet: press One event.', key = 'Cross: true position. Diamond: Anger estimate. Dots: the last estimates.';
      const tx0 = narrow ? 0 : W * 0.44, a1 = narrow ? W - 2 * MG : tx0 - MG - 12, a2 = narrow ? a1 : W - tx0 - MG, n1 = linesOf(stg, say, a1, { mono: true }).length, n2 = linesOf(stg, key, a2, {}).length;
      const top = MG + lh, foot = MG + (narrow ? n1 + n2 : Math.max(n1, n2)) * lh, tw = W - tx0 - (narrow ? 0 : MG), ext = (s.rings + 0.75) * s.pitch, sc = Math.min(tw / (2 * ext), (H - top - foot) / (2 * ext)), cx = tx0 + tw / 2, cy = top + (H - top - foot) / 2;
      const X = x => cx + x * sc, Y = y => cy - y * sc, frac = ev ? ev.s.map(v => v / Math.max(1, ev.S)) : null, fmax = frac ? Math.max.apply(null, frac) : 1;
      geo = { cx: cx, cy: cy, sc: sc, ext: ext };
      c.save();
      c.strokeStyle = line; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, ext * sc * 0.97, 0, 2 * Math.PI); c.stroke();
      // the light each tube collected: lamp amber, as all photons are
      pm.forEach((p, i) => { c.beginPath(); c.arc(X(p[0]), Y(p[1]), s.pitch * 0.47 * sc, 0, 2 * Math.PI); c.fillStyle = lamp; c.globalAlpha = frac ? 0.06 + 0.7 * frac[i] / fmax : 0.08; c.fill(); c.globalAlpha = 1; c.strokeStyle = colour('--screen-ctl'); c.lineWidth = 1; c.stroke(); });
      const twice = f => { c.strokeStyle = colour('--screen'); c.lineWidth = 5; f(); c.stroke(); };
      c.fillStyle = acnt; for (const q of trail) { c.globalAlpha = 0.7; c.beginPath(); c.arc(X(q[0]), Y(q[1]), 1.8, 0, 2 * Math.PI); c.fill(); } c.globalAlpha = 1;
      const px0 = X(s.x), py0 = Y(s.y), cross = () => { c.beginPath(); c.moveTo(px0 - 9, py0); c.lineTo(px0 + 9, py0); c.moveTo(px0, py0 - 9); c.lineTo(px0, py0 + 9); };
      twice(cross); c.strokeStyle = ink; c.lineWidth = 2; cross(); c.stroke();
      if (ev) { const a = X(ev.x), b = Y(ev.y), dia = () => { c.beginPath(); c.moveTo(a, b - 9); c.lineTo(a + 9, b); c.lineTo(a, b + 9); c.lineTo(a - 9, b); c.closePath(); }; twice(dia); c.strokeStyle = acnt; c.lineWidth = 2; dia(); c.stroke(); }
      stg.text('View from the front', narrow ? MG : tx0, MG + lh * 0.6, { color: dim, halo: false });
      if (!narrow) {
        // the side view, layer by layer
        const lw = stg.textWidth('light guide', {}) + 10, xs = MG, wS = tx0 - MG - lw - 24, hs = H - top - foot, at = f => top + hs * f, ly = [at(0.18), at(0.3), at(0.42), at(0.5), at(0.86)];
        c.fillStyle = ui.mat('lead'); c.fillRect(xs, ly[0], wS, ly[1] - ly[0]); c.fillStyle = colour('--screen'); for (let k = 0; k < 9; k++) c.fillRect(xs + wS * (k + 0.28) / 9, ly[0], wS * 0.44 / 9, ly[1] - ly[0]);
        c.fillStyle = ui.mat('crystal'); c.fillRect(xs, ly[1], wS, ly[2] - ly[1]);
        c.fillStyle = ui.mat('pmma'); c.fillRect(xs, ly[2], wS, ly[3] - ly[2]);
        for (let k = 0; k < 5; k++) { c.fillStyle = ui.mat('aluminium'); c.fillRect(xs + wS * (k + 0.08) / 5, ly[3], wS * 0.84 / 5, ly[4] - ly[3]); }
        const ex = xs + wS * (0.5 + (s.x / (2 * ext)) * 0.9), ey = (ly[1] + ly[2]) / 2;
        c.strokeStyle = lamp; c.lineWidth = 2; rail(c, ex, top + 4, ex, ey); c.fillStyle = lamp; c.beginPath(); c.arc(ex, ey, 5, 0, 6.3); c.fill();
        c.lineWidth = 1.5; c.globalAlpha = 0.7; for (let k = 0; k < 5; k++) rail(c, ex, ey, xs + wS * (k + 0.5) / 5, ly[3]); c.globalAlpha = 1;
        [['collimator', 0], ['crystal', 1], ['light guide', 2], ['tubes', 3]].forEach(q => stg.text(q[0], xs + wS + 10, (ly[q[1]] + ly[q[1] + 1]) / 2, { color: dim, halo: false, baseline: 'middle' }));
        stg.text('Side view', MG, MG + lh * 0.6, { color: dim, halo: false });
        para(stg, say, MG, H - MG - (n1 - 1) * lh, a1, { mono: true, color: ink }); para(stg, key, tx0, H - MG - (n2 - 1) * lh, a2, {});
      } else { const y = para(stg, say, MG, H - foot + lh, W - 2 * MG, { mono: true, color: ink }); para(stg, key, MG, y, W - 2 * MG, {}); }
      c.restore();
    };
    B.upd = what => {
      if (what !== 'tally') { pm = NM.pmtLayout(s.rings, s.pitch); trail = []; hist.fill(0); nEv = 0; ev = null; }
      const same = optKey === JSON.stringify(opts()); if (!same) { optKey = JSON.stringify(opts()); stats = NM.angerStats(opts(), 7, 400); }      // the photon's place changes neither the resolution nor the position chart
      t.fw.update({ value: stats.fwhm, sub: 'typical for a camera: a few mm' }); t.er.update({ value: stats.eres, sub: 'counting statistics only' });
      t.ev.update({ value: ev ? 10 * Math.hypot(ev.x - s.x, ev.y - s.y) : NaN }); t.n.update({ value: nEv });
      const top = 1.6 * s.E * s.pe;
      c1.set({ x: { label: 'Energy signal Z', unit: 'pe', min: 0, max: top }, y: { label: 'Events', min: 0 }, series: [lineSeries('Events', '--s1', hist.map((v, i) => [(i + 0.5) * top / hist.length, v]), { type: 'bars' })], empty: 'No events yet: press ' + B.startWord() + ' or Add 500.', label: 'Histogram of the energy signal of the events' });
      B.alt('Tube array with ' + pm.length + ' tubes; the photon is at x ' + fx(s.x, 1) + ' and y ' + fx(s.y, 1) + ' centimetres; ' + (ev ? 'the last estimate is x ' + fx(ev.x, 2) + ' and y ' + fx(ev.y, 2) : 'no event yet') + '; ' + nEv + ' events shown'); B.stg.redraw();
      if (same) return;
      const r2 = NM.rng(5), o2 = opts(), xs = [], est = [], ideal = [], ext = (s.rings + 0.5) * s.pitch;
      for (let x = -ext; x <= ext + 1e-9; x += ext / 14) { let sx = 0; const k = 60; for (let i = 0; i < k; i++) sx += NM.angerEvent(x, 0, s.E, o2, r2, pm).x; xs.push(x); est.push(10 * (sx / k)); ideal.push(10 * x); }
      c2.set({ x: { label: 'True position x', unit: 'mm' }, y: { label: 'Estimated position', unit: 'mm' }, series: [lineSeries('Anger estimate', '--s1', xs.map((x, i) => [10 * x, est[i]])), lineSeries('Perfect', '--ink-3', xs.map((x, i) => [10 * x, ideal[i]]), { dash: [5, 4], width: 1.2 })], label: 'Estimated against true position along x' });
    };
    B.upd();
  }

  // ---- spectrum and window
  function camSpec(B, s) {
    const isos = [['tc99m', 'Tc-99m, 140.5 keV (read)'], ['i123', 'I-123, 159 keV (typical)'], ['in111', 'In-111, 171 and 245 keV (typical)'], ['lu177', 'Lu-177, 113 and 208 keV (typical)'], ['ga67', 'Ga-67, three lines (typical)'], ['i131', 'I-131, 364 keV (typical)']];
    B.rail('Source', [B.select(s, 'iso', 'Radionuclide', isos, { onChange: v => { s.iso = v; s.cen = NM.LINESETS[v].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; rebuild(); } }), B.slider(s, 'r0', 'Energy resolution at 140 keV', 6, 14, 0.1, '%', { help: 'Full width at half maximum of the photopeak as a percentage of its energy. It falls as the square root of the energy rises. Typical for a sodium iodide camera: about 10 %.' }), B.slider(s, 'spr', 'Scatter-to-unscattered ratio', 0, 2, 0.05, '', { help: 'All scattered counts over all unscattered counts, before any window. A thick patient scatters more.' })]);
    let cenS = null;
    B.rail('Energy window', [cenS = B.slider(s, 'cen', 'Window centre', 60, 520, 0.5, 'keV'), B.slider(s, 'wid', 'Window width', 2, 60, 0.5, '% of the centre'), ui.button({ id: 'nm-spec-peak', label: 'Centre on the main peak', icon: 'crosshair', kind: 'quiet', size: 'small', onClick: () => { s.cen = NM.LINESETS[s.iso].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; cenS.set(s.cen); B.upd(); } })]);
    const winSet = (cen, wid) => { s.cen = +clamp(Math.round(cen * 2) / 2, 60, 520).toFixed(1); s.wid = clamp(wid, 2, 60); B.ctl.cen.set(s.cen); B.ctl.wid.set(s.wid); B.upd(); };
    let geo = null;
    B.canvas({ label: 'The energy spectrum with the window', keys: 'Left and right move the window by 1 keV, up and down change its width by 1 %, and a press moves its centre.',
      onKey: e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return false; winSet(s.cen + d[0], s.wid + d[1]); return true; },
      onPointer: (kind, w, e, p) => { if (!geo || (kind !== 'down' && kind !== 'move')) return false; winSet((p[0] - geo.x0) / geo.w * geo.n, s.wid); return true; } });
    const t = { sf: B.tile('sf', 'Scatter fraction in the window', '%', { help: 'Scattered counts divided by all counts inside the window.' }), ps: B.tile('ps', 'Unscattered counts kept', '%'), rl: B.tile('rl', 'Counts in the window, against the whole spectrum', '%'), w: B.tile('w', 'Window', 'keV') };
    const ch = B.chart('Scatter fraction and unscattered counts kept, against window width (centred on the main peak)', 'chart', { aspect: 0.5 });
    const tbl = B.table('tbl', 'Common windows: unscattered counts kept and scatter fraction', [{ key: 'w', label: 'Window (centred on the main peak)' }, { key: 'p', label: 'Unscattered kept (%)', num: true }, { key: 's', label: 'Scatter fraction (%)', num: true }]);
    B.panel('Common window choices', tbl);
    B.panel('How to choose a window', B.note([tx('A wider window keeps more of the photopeak and so more counts, but it admits more scatter, which blurs the image and lowers contrast. A narrower one rejects scatter but throws away counts and makes the image noisier, and a tube whose gain has drifted may move part of the photopeak outside it. A 20 % window centred on 140 keV is common for Tc-99m; the choice for a given study is for the department.'), tx('The model has the Klein-Nishina shape of one Compton scatter, blurred by the detector: it has no multiple scatter and no backscatter or lead X-ray peaks, so the numbers are indicative.')]));
    B.wb.trace({ chart: ch });
    let sp = null;
    B.draw = (c, stg) => {
      if (!sp) return;
      const n = sp.n, tot = new Float64Array(n + 1), lh = LH(), acnt = colour('--screen-accent'); let mx = 0, hiS = 0;
      for (let e = 0; e <= n; e++) { tot[e] = sp.prim[e] + sp.scat[e]; if (tot[e] > mx) mx = tot[e]; if (sp.scat[e] > sp.scat[hiS]) hiS = e; }
      const x0 = MG + 4, w = stg.w - 2 * x0, y0 = MG + 2 * lh, h0 = stg.h - y0 - 2 * ui.px(12) - 30, X = e => x0 + w * e / n, Y = v => y0 + h0 * (1 - v / (mx * 1.08));
      const lo = s.cen * (1 - s.wid / 200), hi = s.cen * (1 + s.wid / 200), a = X(lo), b = Math.min(X(hi), x0 + w);
      geo = { x0: x0, w: w, n: n };
      c.save(); c.fillStyle = acnt; c.globalAlpha = 0.14; c.fillRect(a, y0, b - a, h0); c.globalAlpha = 1; c.strokeStyle = acnt; c.lineWidth = 1.5; rail(c, a, y0, a, y0 + h0); rail(c, b, y0, b, y0 + h0);
      const poly = (arr, col, fill, wd) => { c.beginPath(); c.moveTo(X(0), Y(0)); for (let e = 0; e <= n; e++) c.lineTo(X(e), Y(arr[e])); c.lineTo(X(n), Y(0)); c.closePath(); c.fillStyle = c.strokeStyle = col; if (fill) { c.globalAlpha = 0.28; c.fill(); c.globalAlpha = 1; } c.lineWidth = wd; c.stroke(); };
      poly(sp.scat, colour('--ss2'), true, 1.8); poly(sp.prim, colour('--ss1'), true, 1.8); poly(tot, colour('--screen-ink'), false, 2);
      c.restore();
      stg.axis({ edge: 'bottom', from: 0, to: n, box: { x: x0, y: y0, w: w, h: h0 }, label: 'Energy', unit: 'keV' });
      // the names stand clear of the window's own label, which has the top line to itself
      const box = [x0, 0, x0 + w, stg.h];
      tag(c, stg, 'Window ' + fx(lo, 1) + ' to ' + fx(hi, 1) + ' keV', (a + b) / 2, MG + lh * 0.7, { align: 'center', color: acnt, line: acnt, box: box });
      const peak = sp.E[0], wU = stg.textWidth('Unscattered', {}) + 12, right = X(peak) + 14 + wU < x0 + w;
      tag(c, stg, 'Unscattered', X(peak) + (right ? Math.max(14, b - X(peak) + 8) : -14), Y(mx * 0.72), { align: right ? '' : 'right', color: colour('--screen-ink'), line: colour('--ss1'), box: box });
      { const word = 'Scattered in the patient', wS = stg.textWidth(word, {}) + 18, end = Math.max(x0 + wS, Math.min(a - 6, X(hiS) + wS / 2)); let top = 0; for (let e = Math.max(0, Math.floor((end - wS - x0) / w * n)); e <= Math.min(n, (end - x0) / w * n); e++) top = Math.max(top, tot[e]);
        tag(c, stg, word, end, Y(top) - lh * 1.1, { align: 'right', color: colour('--screen-ink'), line: colour('--ss2'), box: [x0, y0, end + 2, y0 + h0] }); }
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
      B.alt('Energy spectrum of ' + nucName(s.iso) + ' with a window from ' + fx(lo, 1) + ' to ' + fx(hi, 1) + ' keV; scatter fraction in the window ' + fx(100 * w.scatFrac, 1) + ' per cent'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- collimators
  function collOf(s) { const base = COLL[s.key]; return Object.assign({}, base, s.d ? { d: s.d } : {}, s.t && base.t ? { t: s.t } : {}, s.L && base.L ? { L: s.L } : {}); }
  function camColl(B, s) {
    B.rail('Collimator', [B.select(s, 'key', 'Design (typical dimensions)', Object.keys(COLL).map(collItem), { onChange: v => { s.key = v; s.d = s.t = s.L = null; rebuild(); } }), B.slider(s, 'keV', 'Photon energy', 60, 600, 0.5, 'keV'), B.slider(s, 'b', 'Source distance from the face', 0, 300, 1, 'mm')]);
    const base = COLL[s.key];
    B.rail('Dimensions', [B.slider(s, 'd', base.type === 'pin' ? 'Aperture diameter' : 'Hole width', 0.5, base.type === 'pin' ? 10 : 8, 0.01, 'mm', { value: s.d || base.d }), base.t ? B.slider(s, 't', 'Septal thickness', 0.05, 3, 0.01, 'mm', { value: s.t || base.t }) : null, base.L ? B.slider(s, 'L', 'Hole length', 10, 80, 0.05, 'mm', { value: s.L || base.L }) : null, B.slider(s, 'ri', 'Intrinsic resolution (typical)', 2, 7, 0.1, 'mm'), B.slider(s, 'cc', 'Depth of interaction in the crystal', 0, 8, 0.5, 'mm')].filter(Boolean));
    let geo = null;
    B.canvas({ label: 'A collimator, a point source and the width of its image', keys: 'The up and down arrow keys move the source by 5 mm.',
      onKey: e => { const d = { ArrowUp: -5, ArrowDown: 5 }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return false; s.b = clamp(s.b + d, 0, 300); B.ctl.b.set(s.b); B.upd(); return true; } });
    const t = { rs: B.tile('rs', 'System resolution (FWHM)', 'mm'), rg: B.tile('rg', 'Geometric resolution (FWHM)', 'mm'), g: B.tile('g', 'Geometric efficiency', '', { sub: 'of all photons emitted', help: 'The fraction of the photons emitted in all directions that reach the crystal through the holes.' }), pn: B.tile('pn', 'Worst-case septal transmission', '%') };
    const c1 = B.chart('System resolution against distance, four designs', 'chart1', { aspect: 0.5 }), c2 = B.chart('Geometric efficiency against distance', 'chart2', { aspect: 0.5 });
    B.panel('What the formulas say', B.note([tx('The worst-case septal transmission is exp(-μ w) for the shortest path w through a septum. A design aim of 5 % or less is a common textbook target; here it is a teaching value.'), tx('For a parallel-hole collimator the resolution worsens in proportion to the distance (so keep the patient close), while the sensitivity does not depend on distance at all. Longer or narrower holes improve resolution and cost sensitivity: halving the hole width at a fixed septal thickness improves the geometric resolution by up to a factor of two and cuts the efficiency by a factor of four to five, because g goes as (d / L)^2 (d / (d + t))^2. A pinhole magnifies a small object near the aperture, and its efficiency falls as 1 / b^2. A converging collimator trades field of view for resolution and sensitivity in the near field; the first-order scaling by the magnification used here is approximate near the focus.'), tx('The dimensions are typical of each class; those of the parallel holes come from published tables, except one septum. A real camera has its own. At high energy the septa must be thicker and the holes longer: the high-energy design then needs wide holes to keep its efficiency, and pays with resolution; the next page shows what happens when a low-energy collimator is used for a high-energy nuclide.')]));
    // the trace on the resolution chart puts a line across the picture at the same distance
    B.wb.trace({ chart: c1, datum: r => (geo && r && isFinite(r.x) ? { canvas: B.cv, y: geo.y(r.x), tag: fx(r.x, 0) + NB + 'mm' } : null) });
    B.draw = (c, stg) => {
      const cl = collOf(s), W = stg.w, H = stg.h, lh = LH(), dim = colour('--screen-dim'), ink = colour('--screen-ink'), lead = ui.mat('lead'), lamp = colour('--lamp'), narrow = W < NARROW;
      const cap = cl.type === 'pin' ? 'Pinhole, ' + fx(cl.d, 1) + ' mm' : fx(cl.d, 2) + ' mm holes, ' + fx(cl.t, 2) + ' mm septa, ' + fx(cl.L, 0) + ' mm long';
      const cx = W / 2, y0 = para(stg, cap, cx, MG + lh * 0.7, W - 2 * MG, { align: 'center' }), top = y0 + 8, thk = Math.min(H * 0.22, 130), faceY = top + thk, foot = 30 + ui.px(12) + 8, scale = Math.min((H - faceY - 14 - foot) / Math.max(120, s.b + 20), 3), half = Math.min(W / 2 - MG, narrow ? 190 : 330);
      const sy = faceY + 14 + s.b * scale, rg = NM.collRes(cl, s.keV, s.b, s.cc), rpx = rg * scale;
      geo = { y: b => faceY + 14 + b * scale };
      c.save();
      if (cl.type === 'pin') { c.fillStyle = ui.mat('crystal'); c.fillRect(cx - half, top - 6, 2 * half, 12); c.fillStyle = lead; c.fillRect(cx - half, top + thk * 0.6, 2 * half, thk * 0.3); c.fillStyle = colour('--screen'); c.fillRect(cx - Math.max(2, cl.d * scale * 0.6), top + thk * 0.6, Math.max(4, cl.d * scale * 1.2), thk * 0.3); }
      else {
        const nh = 11, pitch = 2 * half / (nh + 0.4), tw = Math.max(1.5, pitch * cl.t / (cl.d + cl.t)), xl = cx - nh * pitch / 2;
        c.fillStyle = lead; for (let k = 0; k <= nh; k++) c.fillRect(xl + k * pitch - tw / 2, top + 6, tw, thk - 6);
        c.fillStyle = ui.mat('crystal'); c.fillRect(xl - 6, top - 6, nh * pitch + 12, 12);
      }
      c.fillStyle = lamp; c.beginPath(); c.arc(cx, sy, 5, 0, 6.3); c.fill();
      c.strokeStyle = lamp; c.lineWidth = 1.5; c.setLineDash([5, 4]);
      if (cl.type === 'pin') { const dx = half * 0.7, ya = top + thk * 0.75, k = (sy - top) > 0 ? (ya - top) / Math.max(1, sy - ya) : 0; for (const q of [-1, 1]) rail(c, cx + q * Math.min(dx, 26), sy + 0, cx - q * Math.min(dx, 26 * k), top + 6); } else rail(c, cx, sy, cx, top + 6);
      c.setLineDash([]); c.restore();
      stg.dim(cx - rpx / 2, sy + 22, cx + rpx / 2, sy + 22, 'FWHM ' + fx(rg, 1) + ' mm', { offset: 0, labelGap: 8 + ui.px(8) });
      const from = 'source at ' + fx(s.b, 0) + ' mm'; stg.text(from, Math.min(cx + 14, W - 6 - stg.textWidth(from, {})), sy - 4, { color: ink });
      if (!narrow) { stg.text('crystal', cx + half + 12, top + 4, { color: dim, halo: false }); stg.text(cl.type === 'pin' ? 'aperture' : 'collimator', cx + half + 12, top + thk * (cl.type === 'pin' ? 0.78 : 0.6), { color: dim, halo: false }); }
    };
    B.upd = () => {
      const cl = collOf(s), rg = NM.collRes(cl, s.keV, s.b, s.cc), rs = NM.sysRes(rg, s.ri), g = NM.collSens(cl, s.keV, Math.max(1, s.b)), fl = NM.septalFloor(cl, s.keV);
      t.rg.update({ value: rg }); t.rs.update({ value: rs, sub: 'with the intrinsic resolution of ' + fx(s.ri, 1) + ' mm' }); t.g.update({ value: g.toExponential(2).replace('e-', ' × 10⁻').replace(/⁻(\d)$/, (m, d) => '⁻' + '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]) });
      t.pn.update({ value: cl.type === 'pin' ? NaN : 100 * fl, sub: cl.type === 'pin' ? 'not computed here' : fl > 0.05 ? 'septa too thin (aim: 5 %)' : 'the aim is 5 % or less' });
      const bs = []; for (let b = 0; b <= 300; b += 10) bs.push(b), void 0;
      const mk = k => collOf(Object.assign({}, s, { key: k, d: null, t: null, L: null })), dd = ['lehr', 'legp', 'pin', 'conv'];
      c1.set({ x: { label: 'Distance from the face', unit: 'mm' }, y: { label: 'System resolution (FWHM)', unit: 'mm', min: 0, max: 40 }, series: dd.map((k, i) => lineSeries(COLL[k].n.replace('Parallel hole, ', '').replace(' (fan beam)', ''), ['--s1', '--s2', '--s3', '--s4'][i], bs.filter(b => b >= (k === 'pin' ? 20 : 0)).map(b => [b, NM.sysRes(NM.collRes(mk(k), s.keV, b, s.cc), s.ri)]))), marks: [{ x: s.b, label: 'now' }], label: 'System resolution against distance for four designs' });
      c2.set({ x: { label: 'Distance from the face', unit: 'mm' }, y: { label: 'Geometric efficiency', min: 1e-6, max: 1e-2, log: true }, series: dd.map((k, i) => lineSeries(COLL[k].n.replace('Parallel hole, ', '').replace(' (fan beam)', ''), ['--s1', '--s2', '--s3', '--s4'][i], bs.filter(b => b >= (k === 'pin' ? 20 : 1)).map(b => [b, NM.collSens(mk(k), s.keV, b)]))), marks: [{ x: s.b, label: 'now' }], label: 'Geometric efficiency against distance for four designs' });
      B.alt(COLL[s.key].n + ': geometric resolution ' + fx(rg, 1) + ' millimetres with the source at ' + fx(s.b, 0) + ' millimetres'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- septal penetration by Monte Carlo
  const SEP_RUNS = [];
  function camSeptal(B, s) {
    B.rail('Collimator and photon', [B.select(s, 'key', 'Collimator', ['lehr', 'legp', 'he'].map(collItem)), B.select(s, 'keV', 'Photon energy', [[140.5, 'Tc-99m, 140.5 keV (read)'], [208, 'Lu-177, 208 keV (typical)'], [364, 'I-131, 364 keV (typical)'], [511, 'F-18, 511 keV']], { numeric: true }), B.slider(s, 'th', 'Source spread, half-angle', 5, 35, 1, '°', { help: 'Photons start with directions spread uniformly over plus or minus this angle, a stand-in for a broad source seen by the collimator. Only a few degrees are inside the geometric acceptance of a hole.' })]);
    B.rail('Run', [B.slider(s, 'n', 'Histories', 2000, 40000, 1000, ''), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    // a finished run stays with the page: it is there again after another page, or on going back, while the settings are the same
    const sigNow = () => JSON.stringify([s.key, s.keV, s.th, s.seed]), was = LIVE.runs.septal;
    // S1: the simulation while it runs; done: the numbers of the last run; key: the settings the run was started with
    const PATHS = 40; let S1 = null, done = null, key = '', trace = null, running = false, speed = 4000, job = null;
    if (was && was.sig === sigNow()) { done = was.r; trace = was.trace; }
    const bRun = B.tool(ui.button({ id: 'nm-septal-run', label: 'Run', icon: 'play', kind: 'primary', onClick: () => { if (!running) start(); } }));
    const bStop = B.tool(ui.button({ id: 'nm-septal-stop', label: 'Stop', icon: 'stop', kind: 'quiet', onClick: () => finish('stop') })); bStop.hidden = true;
    B.canvas({ label: 'Photon tracks through a slice of the collimator' });
    const t = { pe: B.tile('pe', 'Septal penetration', '%', { help: 'The share of the full-energy photons that came out of the back face, taken from the Monte Carlo, in excess of the share the holes alone accept, as a percentage of the transmitted full-energy photons.' }), pr: B.tile('pr', 'Photons through with full energy', '%'), ge: B.tile('ge', 'Geometric acceptance (ideal septa)', '%'), sc: B.tile('sc', 'Scattered in the septa and passed', '%'), n: B.tile('n', 'Histories run', 'histories') };
    const tbl = B.table('tbl', 'Runs in this session', [{ key: 'c', label: 'Collimator' }, { key: 'e', label: 'Energy (keV)', num: true }, { key: 'a', label: 'Spread (°)', num: true }, { key: 'n', label: 'Histories', num: true }, { key: 'p', label: 'Primary (%)', num: true }, { key: 'g', label: 'Geometric (%)', num: true }, { key: 'x', label: 'Penetration (% of transmitted)', num: true }], { empty: 'No runs yet: press Run.' }); tbl.setRows(SEP_RUNS.slice(-12));
    B.panel('Runs in this session', tbl, { span: 'all' });
    const fm = B.table('fm', 'Formulas for this collimator and energy', [{ key: 'q', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }]);
    B.panel('Formulas for this collimator and energy', fm);
    B.panel('How the Monte Carlo is set up', B.note([tx('A periodic slice of the collimator (half a septum, a hole, half a septum, with mirror edges) is built in the program’s engine: lead septa and air holes, with an ideal counter behind. Photons start in front, uniformly across one period, with directions uniform within the chosen angle. Photons that arrive with their full energy (within 1 %) either went through a hole or crossed lead without interacting; the geometric part is worked out exactly for ideal absorbing septa, and the rest is septal penetration. Photons that scattered in the lead and still arrived are counted separately.'), tx('The engine is a two-dimensional slice, so the septa are slabs with no end walls and the hole is a slit, not a hexagon. Its Rayleigh scattering uses an approximate angular distribution (no atomic form factors), and it has no lead K X-rays (about 75 keV), which would add to the image at low energy. With few histories the numbers are noisy: the uncertainty (1 s.d., binomial) is in the tiles.')]));
    // One run at a time, in slices behind the run line; it goes on while motion is paused, and rests while the page is hidden
    function start() {
      if (!EN()) return;
      running = true; trace = done = null; key = sigNow(); delete LIVE.runs.septal; S1 = NM.septalSetup(COLL[s.key], s.keV, s.th, s.seed);
      // a few photons for the picture; the many tiny steps of the electrons they set free would hide in one dot, so only paths are kept
      try { trace = NM.septalMC(COLL[s.key], s.keV, PATHS, s.th, s.seed + 1000, 40000).trace.filter(g => Math.hypot(g[2] - g[0], g[3] - g[1]) > 0.004); } catch (e) { trace = null; }
      bStop.hidden = false; B.wb.busy(true, { label: 'Monte Carlo of ' + s.n + ' histories', value: 0, max: s.n });
      job = ui.loop(slice, { host: B.cv, busy: () => running });
      B.upd();
    }
    function slice() {
      if (!running || !S1) return;
      const t0 = performance.now(); let m = Math.max(50, Math.min(speed, s.n - S1.done));
      while (S1.done < s.n && performance.now() - t0 < 12) { const mm = Math.min(m, s.n - S1.done, 500); const a = performance.now(); S1.run(mm); const dt = performance.now() - a; if (dt > 0) speed = Math.max(100, Math.round(mm / dt * 10)); m = mm; }
      if (S1.done >= s.n) { finish('whole'); return; }
      B.wb.busy(true, { value: S1.done, max: s.n, text: S1.done + ' of ' + s.n + ' histories' }); B.upd();
    }
    // how: 'whole', 'stop' (the numbers so far are kept) or 'cut' (a setting was changed, so they belong to nothing on the page)
    function finish(how) {
      if (!running) return;
      const whole = how === 'whole';
      running = false; if (job) { job.off(); job = null; }
      const r = S1.result(), held = document.activeElement === bStop; S1 = null;
      if (how === 'cut') trace = null; else { done = r; LIVE.runs.septal = { sig: key, r: r, trace: trace }; }
      if (whole) { SEP_RUNS.push({ c: COLL[s.key].n.replace('Parallel hole, ', ''), e: fx(s.keV, 1), a: s.th, n: r.n, p: fx(100 * r.primary, 2), g: fx(100 * r.geometric, 2), x: fx(100 * r.penetration / Math.max(r.primary, 1e-9), 1) }); tbl.setRows(SEP_RUNS.slice(-12)); }
      B.upd(); if (held) bRun.focus({ preventScroll: true }); bStop.hidden = true; B.wb.status(null);
      B.wb.busy(false, whole ? { say: 'Run finished: ' + r.n + ' histories, septal penetration ' + fx(100 * r.penetration / Math.max(r.primary, 1e-9), 1) + ' per cent of the transmitted primary photons.' } : { done: false });
      if (!whole) ui.announce(how === 'cut' ? 'The run ended because a setting was changed. Press Run for the new settings.' : 'Stopped at ' + r.n + ' histories.');
    }
    LIVE.off.push(() => { running = false; if (job) job.off(); });
    if (ui.motionPaused() && EN() && !done) B.later('first', () => { if (!S1 && !done) { const q = NM.septalSetup(COLL[s.key], s.keV, s.th, s.seed); q.run(1500); done = q.result(); B.upd(); } });      // with motion paused the page opens with numbers from a small run
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), cl = COLL[s.key], lead = ui.mat('lead'), lamp = colour('--lamp'), ink = colour('--screen-ink');
      const y1 = para(stg, 'One period of the slice, with mirror edges (vertical scale stretched). Photons enter from the left; the bands above and below are lead.', MG, MG + lh * 0.7, W - 2 * MG, {});
      const cap = fx(cl.d, 2) + ' mm holes, ' + fx(cl.t, 2) + ' mm septa, ' + fx(cl.L, 0) + ' mm long; ' + fx(s.keV, 1) + ' keV' + (trace ? '. The paths of ' + PATHS + ' photons are drawn.' : ''), nc = linesOf(stg, cap, W - 2 * MG, {}).length;
      const g = NM.septalGrid(cl), cell = g.cell, pad = g.pad, per = (g.nh + 2 * g.ht) * cell, Lcm = g.nxl * cell, sx = (W - 2 * MG) / (Lcm + 2 * pad * cell), top = y1, hh = H - MG - nc * lh - top, sy = hh / per, ox = MG + pad * cell * sx, ts = Math.max(2, g.ht * cell * sy);
      c.save(); c.fillStyle = colour('--screen-2'); c.fillRect(ox, top, Lcm * sx, hh); c.fillStyle = lead; c.fillRect(ox, top, Lcm * sx, ts); c.fillRect(ox, top + hh - ts, Lcm * sx, ts);
      c.beginPath(); c.rect(MG, top, W - 2 * MG, hh); c.clip(); c.strokeStyle = lamp; c.globalAlpha = 0.65; c.lineWidth = 1.2;
      if (trace) for (const sg of trace) rail(c, MG + sg[0] * sx, top + sg[1] * sy, MG + sg[2] * sx, top + sg[3] * sy);
      c.restore();
      if (!trace) para(stg, running ? 'Running' : 'Press Run to send photons through the collimator.', W / 2, top + hh / 2, W - 4 * MG, { align: 'center', color: ink });
      para(stg, cap, MG, H - MG - (nc - 1) * lh, W - 2 * MG, { color: ink });
    };
    B.upd = what => {
      if (what && what !== 'n') { if (running) finish('cut'); done = trace = null; delete LIVE.runs.septal; }      // the numbers of a run belong to its own settings
      const cl = COLL[s.key], r = S1 ? S1.result() : done, ok = r && r.n >= 500;
      t.pr.update({ value: ok ? 100 * r.primary : NaN, sub: ok ? '± ' + fx(100 * r.primaryErr, 2) + ' (1 s.d.)' : 'press Run' }); t.ge.update({ value: ok ? 100 * r.geometric : NaN });
      t.pe.update({ value: ok ? 100 * r.penetration / Math.max(r.primary, 1e-9) : NaN, state: ok ? (r.penetration / Math.max(r.primary, 1e-9) > 0.5 ? 'bad' : r.penetration / Math.max(r.primary, 1e-9) > 0.1 ? 'warn' : 'good') : '', sub: ok ? 'worst-case path ' + fx(NM.shortestSeptalPath(cl, s.keV), 2) + ' mm of lead' : '' });
      t.sc.update({ value: ok ? 100 * r.scattered : NaN }); t.n.update({ value: r ? r.n : 0, sub: running ? 'running' : r ? '' : 'press Run' });
      const mu = NM.muLead(s.keV);
      fm.setRows([{ q: 'Linear attenuation coefficient of lead (mm⁻¹)', v: sig(mu, 4) }, { q: 'Effective hole length L_eff (mm)', v: fx(NM.Leff(cl, s.keV), 2) }, { q: 'Shortest septal path w (mm)', v: fx(NM.shortestSeptalPath(cl, s.keV), 3) }, { q: 'Worst-case transmission exp(-mu w) (%)', v: fx(100 * NM.septalFloor(cl, s.keV), 2) }, { q: 'Acceptance half-angle of a hole, d / L (°)', v: fx(Math.atan(cl.d / cl.L) * 180 / Math.PI, 2) }]);
      B.alt('Photon tracks through a slice of the ' + cl.n.toLowerCase() + ' collimator at ' + fx(s.keV, 1) + ' keV; ' + (ok ? 'septal penetration ' + fx(100 * r.penetration / Math.max(r.primary, 1e-9), 1) + ' per cent of the transmitted primary photons after ' + r.n + ' histories' : 'no run yet')); B.stg.redraw();
    };
    B.upd();
  }

  // ---- flood and uniformity
  const FAULTS = [['none', 'None'], ['pmt', 'Tube gain error'], ['dead', 'Dead tube'], ['crack', 'Cracked crystal'], ['hot', 'Contamination spot'], ['grad', 'Gradient'], ['drift', 'Peak drift']];
  function camFlood(B, s) {
    B.rail('Simulated flood', [B.slider(s, 'counts', 'Mean counts per pixel', 1000, 50000, 500, '', { log: true })].concat(MYS ? [] : [B.select(s, 'fault', 'Fault', FAULTS), B.slider(s, 'size', 'Size of the fault', 0.02, 0.5, 0.01, '', { help: 'Fractional change of the count at the centre of the fault (a peak shift for "Peak drift").' })]));
    B.tool(ui.button({ id: 'nm-flood-mystery', label: 'Mystery fault', icon: 'search', kind: 'quiet', onClick: () => { mysteryStart(); ui.announce('A fault is hidden in the image. Name it under Your diagnosis, in the controls.'); } }));
    if (MYS) {
      const diag = ui.select({ id: 'nm-flood-diag', label: 'The fault is', items: [['', 'Choose …']].concat(MYS_FAULTS.map(k => [k, FAULTS.find(f => f[0] === k)[1]])), value: '' });
      const status = h('p', { class: 'nm-note', id: 'nm-flood-status', text: MYS.solved ? 'Solved. ' + MYS_NOTE[MYS.fault] : 'Choose a fault and press Check.' });
      const chk = ui.button({ id: 'nm-flood-check', label: 'Check', size: 'small', onClick: () => {
        if (!diag.value) { status.textContent = 'Choose a fault first, then press Check.'; ui.announce(status.textContent); return; }
        const r = mysteryGuess(diag.value);
        status.textContent = r === true ? 'Correct. ' + MYS_NOTE[MYS.fault] + ' ' + (MYS.tries === 0 ? 'First try.' : MYS.tries + ' wrong ' + (MYS.tries === 1 ? 'try' : 'tries') + ' first.') : r === false ? 'Not that one (' + MYS.tries + (MYS.tries === 1 ? ' wrong try' : ' wrong tries') + '). Look at the shape of the patch and at where the plus and minus marks sit.' : status.textContent;
        ui.announce(status.textContent); if (r === true) B.upd();
      } });
      B.rail('Your diagnosis', [diag, chk, status, ui.button({ id: 'nm-flood-exit', label: 'Back to the fault list', kind: 'quiet', size: 'small', onClick: () => { MYS = null; rebuild(); const f = BL.$('nm-flood-fault'); if (f) f.focus({ preventScroll: true }); } })], { id: 'nm-flood-yours' });
    }
    B.rail('Energy window (% of the peak)', [B.slider(s, 'lo', 'Lower edge', 70, 100, 0.5, '%'), B.slider(s, 'hi', 'Upper edge', 100, 130, 0.5, '%')]);
    const ownEl = ownBlock(B, 'flood', 'flood image', { accept: ['image'], title: 'Your flood image', help: 'A flood-field image (DICOM, TIFF or PNG), ideally a 64 by 64 or 128 by 128 matrix of counts. It is analysed for the useful and central fields of view with the definitions on this page.', sample: () => { const fl = NM.floodSim({ n: 64, counts: 10000, fault: 'pmt', size: 0.1 }, 31); return { kind: 'image', fromSample: true, name: 'Sample flood image, 64 × 64', width: 64, height: 64, data: fl.data, spacing: [6.4, 6.4], meta: { format: 'sample' } }; } }, res => { if (res && MYS) { MYS = null; rebuild(); } else B.upd(); });
    // a fault is hidden in the simulated image only: it is shown until the mystery is left, or until an image is loaded
    if (MYS && OWN.flood) ownEl.querySelector('.nm-who').textContent = 'Loaded: ' + OWN.flood.name + '. It is shown again when you go back to the fault list.';
    B.rail('My own data', [ownEl], { collapsible: true, open: false });
    B.canvas({ label: 'A flood image with the useful and central fields of view' });
    const t = { iu: B.tile('iu', 'Integral uniformity, UFOV', '%'), ic: B.tile('ic', 'Integral uniformity, CFOV', '%'), du: B.tile('du', 'Differential uniformity, UFOV', '%'), dc: B.tile('dc', 'Differential uniformity, CFOV', '%'), nz: B.tile('nz', 'Expected from noise alone, CFOV', '%') };
    const ch = B.chart('Profile through the centre of the image (smoothed, binned pixels)', 'chart', { aspect: 0.45 });
    B.panel('Definitions used here', B.note([h('p', { class: 'nm-def', html: '<b>Binning.</b> The matrix is binned towards about 64 pixels across. <b>Smoothing.</b> A nine-point filter with weights 1 2 1 / 2 4 2 / 1 2 1, divided by 16. <b>Fields of view.</b> The useful field of view (UFOV) is the central 95 % of the linear size; the central field of view (CFOV) is 75 % of the UFOV. <b>Integral uniformity</b> IU = 100 (max - min) / (max + min) over the smoothed pixels of the field. <b>Differential uniformity</b> DU is the largest 100 (hi - lo) / (hi + lo) found in any 5 contiguous pixels of a row or column. <b>Expected from noise alone</b> is the integral uniformity of a perfect flood with the same counts per pixel: the smallest value the test can show.' }), tx('These are the usual statements of the NEMA style test; your protocol may differ in the smoothing, the fields or the matrix, and you must use its definitions for a real acceptance or QC test. The 3 % level on the tiles is this program’s teaching value, not a protocol limit.'), tx('An integral uniformity that is fine at 10 000 counts per pixel but not at 1 000 is noise, not a fault: compare it with the noise-alone figure before blaming the camera.')]));
    let U = null, img = null, dims = [64, 64], geo = null;
    // the trace on the profile puts a line down the picture at the same column
    B.wb.trace({ chart: ch, datum: r => (geo && r && isFinite(r.x) ? { canvas: B.cv, x: geo.x + (r.x + 0.5) * geo.w / U.bx, tag: 'column ' + fx(r.x, 0) } : null) });
    B.draw = (c, stg) => {
      if (!img) return;
      // the image keeps its shape inside the stage; the colour bar stands at its right, the key at its left where there is room
      const lh = LH(), bx = U.bx, by = U.by, map = ui.colormap('hot'), mm = U.ufov.mean, bar = stg.textWidth(sig(1.2 * mm, 3), { mono: true }) + 38, k = by / bx, w = Math.min(stg.w - 2 * MG - bar, (stg.h - 2 * MG) / k), hh = w * k, x = (stg.w - bar - w) / 2, y = (stg.h - hh) / 2;
      geo = { x: x, w: w };
      paint(c, U.binned, bx, by, map, mm * 0.8, mm * 1.2, x, y, w, hh);
      const acnt = colour('--screen-accent'), rect = (q, lab, dash) => { const a = x + q.x0 * w / bx, b = y + q.y0 * hh / by, ww = (q.x1 + 1 - q.x0) * w / bx, h2 = (q.y1 + 1 - q.y0) * hh / by; c.save(); c.strokeStyle = colour('--screen'); c.lineWidth = 4; c.strokeRect(a, b, ww, h2); c.strokeStyle = acnt; c.lineWidth = 2; c.setLineDash(dash); c.strokeRect(a, b, ww, h2); c.restore(); tag(c, stg, lab, a + 6, b + lh * 0.9, { color: acnt, line: acnt, box: [x, y, x + w, y + hh] }); };
      rect(U.ufov.box, 'UFOV', [7, 4]); rect(U.cfov.box, 'CFOV', []);
      const mark = (p, plus) => { const a = x + (p[0] + 0.5) * w / bx, b = y + (p[1] + 0.5) * hh / by, go = () => { rail(c, a - 7, b, a + 7, b); if (plus) rail(c, a, b - 7, a, b + 7); }; c.save(); c.strokeStyle = colour('--screen'); c.lineWidth = 6; go(); c.strokeStyle = colour('--screen-datum'); c.lineWidth = 2.5; go(); c.restore(); };
      mark(U.ufov.maxAt, true); mark(U.ufov.minAt, false);
      upright(stg, map, x + w + 14, y, hh, 0.8 * mm, 1.2 * mm, 'Counts');
      const room = x - 2 * MG; if (room > 150) { let yy = y + lh; for (const t of ['Plus: the highest smoothed pixel of the useful field.', 'Minus: the lowest.', 'Dashed box: useful field of view (UFOV).', 'Full box: central field of view (CFOV).']) yy = para(stg, t, MG, yy, room, {}) + 6; }
    };
    B.upd = () => {
      const own = !MYS && OWN.flood && OWN.flood.data ? OWN.flood : null;
      if (own) { dims = [own.width, own.height]; img = own.data; }
      else { const fault = MYS ? MYS.fault : s.fault, size = MYS ? MYS.size : s.size; const fl = NM.floodSim({ n: 64, counts: s.counts, fault: fault, size: fault === 'none' ? undefined : size, win: [s.lo / 100, s.hi / 100] }, s.seed); img = fl.data; dims = [64, 64]; }
      U = NM.uniformity(img, dims[0], dims[1], {});
      const base = NM.uniformity(NM.floodSim({ n: 64, counts: own ? U.cfov.mean : s.counts, fault: 'none', win: [s.lo / 100, s.hi / 100] }, 99).data, 64, 64, {}), lim = TEACH.uniAct;
      t.iu.update({ value: U.ufov.iu, state: stateOf(U.ufov.iu, lim, lim * 1.5), sub: own ? 'your image' : 'simulated' }); t.ic.update({ value: U.cfov.iu, sub: (U.cfov.iu > lim ? 'above' : 'within') + ' the ' + lim + ' % level' });
      t.du.update({ value: U.ufov.du, sub: 'over 5 pixels in line' }); t.dc.update({ value: U.cfov.du, sub: 'over 5 pixels in line' }); t.nz.update({ value: base.cfov.iu, sub: sig(U.cfov.mean, 3) + ' counts a pixel' });
      const mid = Math.floor(U.by / 2), sm = [], rw = []; for (let x = 0; x < U.bx; x++) { sm.push([x, U.smooth[mid * U.bx + x]]); rw.push([x, U.binned[mid * U.bx + x]]); }
      ch.set({ x: { label: 'Pixel across the image' }, y: { label: 'Counts per binned pixel', min: 0.7 * U.cfov.mean, max: 1.3 * U.cfov.mean }, series: [lineSeries('Binned', '--s1', rw, { width: 1 }), lineSeries('Smoothed', '--s2', sm)], marks: [{ x: U.ufov.box.x0, label: 'UFOV' }, { x: U.ufov.box.x1 + 1 }], label: 'Counts along the central row' });
      B.mine(!!own); if (MYS) B.wb.status(MYS.solved ? 'The fault was named' : 'A fault is hidden in this simulated image. Name it under Your diagnosis, in the controls.');
      B.alt('Flood image; integral uniformity ' + fx(U.ufov.iu, 1) + ' per cent in the useful field of view and ' + fx(U.cfov.iu, 1) + ' per cent in the central field' + (MYS && !MYS.solved ? '; a fault is hidden in it' : '')); B.stg.redraw();
    };
    B.upd();
  }

  // ---- bar phantom and system resolution
  function camBars(B, s) {
    const cs = S.cam.coll, rcoll = NM.sysRes(NM.collRes(collOf(cs), cs.keV, cs.b, cs.cc), cs.ri);
    const fw = B.slider(s, 'fwhm', 'System resolution (FWHM)', 2, 14, 0.1, 'mm');
    B.rail('System response', [fw, ui.button({ id: 'nm-bars-fromcoll', label: 'From Collimators: ' + fx(rcoll, 1) + ' mm', icon: 'ruler', kind: 'quiet', size: 'small', onClick: () => { s.fwhm = +rcoll.toFixed(1); fw.set(s.fwhm); B.upd(); } }), B.slider(s, 'counts', 'Mean counts per pixel', 50, 5000, 10, '', { log: true })]);
    const ownEl = ownBlock(B, 'bars', 'bar-phantom image', { accept: ['image'], title: 'Your bar-phantom image', help: 'An image of a bar phantom (DICOM, TIFF or PNG). After loading, enter a rectangle of pixels inside one bar pattern, the bar width, and which way the bars run.', sample: () => { const b = NM.barSim({ fwhm: 7, counts: 600 }, 51); return { kind: 'image', fromSample: true, name: 'Sample bar phantom, 160 × 160', width: b.n, height: b.n, data: b.data, spacing: [b.pix, b.pix], meta: { format: 'sample' } }; } }, () => B.upd());
    const roi = s.roi;
    const rf = (k, l, u, mx) => ui.number({ id: 'nm-bars-own-' + k, label: l, unit: u, value: roi[k], min: 0, max: mx || 4096, step: k === 'bar' || k === 'm0' ? 0.1 : 1, onChange: v => { roi[k] = v; B.upd(); } });
    B.rail('My own data', [ownEl, h('div', { class: 'nm-two' }, rf('x0', 'Left (pixels)', ''), rf('y0', 'Top (pixels)', ''), rf('w', 'Width (pixels)', ''), rf('h', 'Height (pixels)', '')), rf('bar', 'Bar width', 'mm', 30), ui.seg({ id: 'nm-bars-own-vert', label: 'Bars run', items: [['v', 'Vertical'], ['h', 'Horizontal']], value: roi.vert, onChange: v => { roi.vert = v; B.upd(); } }), rf('m0', 'Contrast with no blur (1 = ideal)', '', 1)], { collapsible: true, open: false });
    B.canvas({ label: 'A four-quadrant bar phantom image' });
    const te = B.tile('est', 'FWHM estimated from the bars', 'mm', { help: 'From the modulation of each resolved quadrant, assuming a Gaussian blur and ideal bars.' }), t = [0, 1, 2, 3].map(q => B.tile('q' + q, 'Modulation, bars of ' + fx([2.4, 3.2, 4.0, 4.8][q], 1) + ' mm', '%'));
    const ch = B.chart('Modulation against bar width, for the system resolution chosen', 'chart', { aspect: 0.5 });
    const own = B.table('own', 'Analysis of my image', [{ key: 'q', label: 'My image' }, { key: 'v', label: 'Value', num: true }]);
    B.panel('Analysis of my image', own);
    B.panel('The method and what it assumes', B.note([tx('Bars of width w and gaps of width w repeat with period P = 2w. A Gaussian blur of standard deviation σ reduces the fundamental of the bar pattern by exp(-2 π² σ² / P²), so the modulation (amplitude of the fundamental over the mean) is (4 / π) exp(-2 π² σ² / P²) for an ideal pattern. Measuring the modulation therefore gives σ, and the FWHM is 2.355 σ. A pattern is called resolved here when its modulation is at least a quarter of the ideal: that happens when the FWHM is no more than about 1.25 times the bar width (a rule of this program, like a Rayleigh criterion, not a standard).'), tx('It assumes ideal bars with full contrast (lead bars thick enough to stop the photons), a Gaussian blur, and a region wholly inside one bar pattern with whole numbers of periods. Penetration and scatter lower the true contrast: use the "contrast with no blur" box to account for them, or the FWHM comes out too large. The profile along the bars is averaged over the whole length of the region.')]));
    B.wb.trace({ chart: ch });
    let bs = null;
    B.draw = (c, stg) => {
      const o = OWN.bars && OWN.bars.data ? OWN.bars : null; if (!o && !bs) return;
      const n = o ? o.width : bs.n, nh = o ? o.height : bs.n, data = o ? o.data : bs.data, lh = LH(); let mx = 0; for (let i = 0; i < data.length; i++) if (data[i] > mx) mx = data[i];
      const top = Math.max(mx * 0.9, 1), bar = stg.textWidth(sig(top, 3), { mono: true }) + 38, k = nh / n, w = Math.min(stg.w - 2 * MG - bar, (stg.h - 2 * MG) / k), hh = w * k, x = (stg.w - bar - w) / 2, y = (stg.h - hh) / 2, map = ui.colormap('gray'), box = [x, y, x + w, y + hh];
      paint(c, data, n, nh, map, 0, top, x, y, w, hh);
      if (o) { const acnt = colour('--screen-accent'), a = x + roi.x0 * w / n, b = y + roi.y0 * hh / nh, go = () => c.strokeRect(a, b, roi.w * w / n, roi.h * hh / nh); c.save(); c.beginPath(); c.rect(x, y, w, hh); c.clip(); c.strokeStyle = colour('--screen'); c.lineWidth = 5; go(); c.strokeStyle = acnt; c.lineWidth = 2.5; go(); c.restore(); tag(c, stg, 'Region analysed', a + 6, b + lh, { color: acnt, line: acnt, box: box }); }
      else for (let q = 0; q < 4; q++) tag(c, stg, fx(bs.bars[q], 1) + ' mm', x + (q % 2 + 0.5) * w / 2, y + Math.floor(q / 2) * hh / 2 + lh * 0.9, { align: 'center', mono: true, box: box });
      upright(stg, map, x + w + 14, y, hh, 0, top, 'Counts');
    };
    B.upd = () => {
      bs = NM.barSim({ fwhm: s.fwhm, counts: s.counts }, s.seed); const h2 = bs.half, est = [];
      for (let q = 0; q < 4; q++) { const qx = q % 2, qy = Math.floor(q / 2), r = NM.barAnalysis(bs.data, bs.n, { x0: qx * h2 + 12, y0: qy * h2 + 12, w: h2 - 24, h: h2 - 24 }, bs.bars[q], bs.pix, bs.vertical[q]); t[q].update({ value: 100 * r.modulation, sub: (r.resolved ? 'resolved' : 'not resolved') + '; ideal ' + fx(100 * r.ideal, 0) }); if (r.resolved && isFinite(r.fwhm)) est.push(r.fwhm); }
      te.update({ value: est.length ? est.reduce((a, b) => a + b, 0) / est.length : NaN, sub: est.length ? 'set: ' + fx(s.fwhm, 1) + ' mm; ' + (est.length > 1 ? 'mean of ' + est.length + ' resolved quadrants' : 'from the 1 resolved quadrant') : 'no quadrant resolved' });
      const ws = [], pts = []; for (let w = 1.5; w <= 8; w += 0.25) pts.push([w, 100 * NM.barModulationFromFwhm(s.fwhm, w)]);
      ch.set({ x: { label: 'Bar width', unit: 'mm' }, y: { label: 'Modulation', unit: '%', min: 0, max: 130 }, series: [lineSeries('Model for this FWHM', '--s1', pts), lineSeries('Resolved above', '--ink-3', [[1.5, 100 * NM.barM0 / 4], [8, 100 * NM.barM0 / 4]], { dash: [6, 4], width: 1.2 }), lineSeries('Measured, four quadrants', '--s2', bs.bars.map((w, q) => [w, +t[q].value]), { markers: 'diamond', width: 0 })], label: 'Modulation against bar width' });
      const o = OWN.bars && OWN.bars.data ? OWN.bars : null;
      if (o) { const sp = o.spacing ? (o.spacing[0] + o.spacing[1]) / 2 : 1, r = NM.barAnalysis(o.data, o.width, { x0: Math.round(roi.x0), y0: Math.round(roi.y0), w: Math.round(roi.w), h: Math.round(roi.h) }, roi.bar, sp, roi.vert === 'v', roi.m0); own.setRows([{ q: 'Pixel size used (mm)', v: fx(sp, 3) }, { q: 'Modulation (%)', v: fx(100 * r.modulation, 1) }, { q: 'Ideal modulation (%)', v: fx(100 * r.ideal, 1) }, { q: 'Estimated FWHM (mm)', v: isFinite(r.fwhm) ? fx(r.fwhm, 2) : 'not resolved' }, { q: 'Resolved by the 25 % rule', v: r.resolved ? 'yes' : 'no' }, { q: 'Model for this page: FWHM set (mm)', v: fx(s.fwhm, 1) }]); }
      else own.setRows([{ q: 'No image loaded', v: '–' }]);
      B.mine(!!o); B.alt(o ? 'Your bar-phantom image with the region that is analysed' : 'Bar phantom image at a resolution of ' + fx(s.fwhm, 1) + ' millimetres; ' + est.length + ' of 4 quadrants are resolved'); B.stg.redraw();
    };
    B.upd();
  }

  // ---- dead time
  function camDead(B, s) {
    B.rail('Detector', [B.slider(s, 'tau', 'Dead time τ (typical: a few µs)', 0.5, 10, 0.1, 'µs'), B.seg(s, 'model', 'Model', [['nonpar', 'Non-paralysable'], ['par', 'Paralysable']])]);
    B.rail('Two-source measurement', [B.slider(s, 'n', 'Counts per measurement (about)', 20000, 2000000, 10000, '', { log: true }), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    B.canvas({ label: 'Events in time and the intervals lost to dead time' });
    const t = { tr: B.tile('tr', 'True rate for 20 % loss', 'kcps'), tau: B.tile('tau', 'Dead time, two-source method', 'µs'), tv: B.tile('tv', 'Dead time set', 'µs'), mx: B.tile('mx', 'Largest observed rate', 'kcps') };
    const ch = B.chart('Observed against true count rate', 'chart', { aspect: 0.5 });
    const tb = B.table('tbl', 'Two-source measurement: rates and dead time', [{ key: 'm', label: 'Measurement' }, { key: 'r', label: 'Rate (kcps)', num: true }]);
    B.panel('Two-source method, first order', tb);
    B.panel('The models and the method', B.note([tx('Non-paralysable: observed m = n / (1 + n τ), which saturates at 1 / τ. Paralysable: m = n exp(-n τ), which rises to a maximum of 1 / (e τ) at n = 1 / τ and then falls, so a very high rate reads as a low one. The two-source method measures source 1, source 2, both together and the background, and for small losses τ = (m1 + m2 - m12 - mb) / (m12² - m1² - m2²), derived by expanding n = m (1 + m τ) to first order. The counts are random, so the estimate is noisy unless many counts are taken, and it is biased when the loss is large.'), tx('A typical camera dead time is a few microseconds; the sliders cover that range. The true rates are chosen to give about 10 % loss for the two sources together; the first-order formula is biased high once the loss is more than a few percent, and the page also solves the exact equation n1 + n2 = n12 + nb with each rate corrected for the model.')]));
    B.wb.trace({ chart: ch });
    // the same train of events, cut into rows of equal time that follow each other
    let train = [0, 0];
    const events = () => {
      const r = NM.rng(7), tau = s.tau * 1e-6, span = 60 * tau * 3, lam = 0.6 / tau, evs = []; let at = 0, dead = -1;
      while (at < span) { at += -Math.log(r.u()) / lam; if (at > span) break; const counted = at >= dead; if (counted || s.model === 'par') dead = at + tau; evs.push([at, counted]); }
      return { evs: evs, span: span, tau: tau };
    };
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), ink = colour('--screen-ink'), dim = colour('--screen-dim'), good = colour('--screen-good'), lost = colour('--screen-bad'), E = events(), rows = W < NARROW ? 6 : 4, part = E.span / rows, px1 = (W - 2 * MG) / part;
      const y1 = para(stg, 'Events at 0.6 / τ (a very high rate, to show the effect), row after row in time. Tall ticks are counted; short red ticks arrive within a dead interval (shaded) and are lost.', MG, MG + lh * 0.7, W - 2 * MG, {});
      const foot = H - MG, y0 = y1, rh = (foot - lh - y0) / rows;
      c.save();
      for (let k = 0; k < rows; k++) {
        const a = y0 + k * rh + rh * 0.14, b = y0 + (k + 1) * rh - rh * 0.1; c.save(); c.beginPath(); c.rect(MG, a - 2, W - 2 * MG, b - a + 4); c.clip();
        c.fillStyle = good; c.globalAlpha = 0.2; for (const e of E.evs) if (e[1]) c.fillRect(MG + (e[0] - k * part) * px1, a, E.tau * px1, b - a); c.globalAlpha = 1;
        for (const e of E.evs) { const x = MG + (e[0] - k * part) * px1; if (x < MG - 2 || x > W - MG + 2) continue; c.strokeStyle = e[1] ? ink : lost; c.lineWidth = e[1] ? 1.8 : 2; rail(c, x, b, x, e[1] ? a : (a + b) / 2); }
        c.restore(); c.strokeStyle = dim; c.lineWidth = 1; rail(c, MG, b, W - MG, b);
      }
      c.restore();
      para(stg, train[0] + ' counted of ' + train[1] + ' events', MG, foot, W - 2 * MG, { color: ink });
    };
    B.upd = () => {
      const tau = s.tau * 1e-6, f = s.model === 'par' ? NM.deadPar : NM.deadNonPar, mx = s.model === 'par' ? 1 / (Math.E * tau) : 1 / tau;
      const pts = [], ideal = [], top = 5 / tau; for (let i = 0; i <= 100; i++) { const n = top * i / 100; pts.push([n / 1e3, f(n, tau) / 1e3]); ideal.push([n / 1e3, n / 1e3]); }
      const other = s.model === 'par' ? NM.deadNonPar : NM.deadPar;
      ch.set({ x: { label: 'True rate', unit: 'kcps' }, y: { label: 'Observed rate', unit: 'kcps', min: 0, max: 1.2 * mx / 1e3 }, series: [lineSeries(s.model === 'par' ? 'Paralysable' : 'Non-paralysable', '--s1', pts), lineSeries('The other model', '--s2', pts.map(p => [p[0], other(p[0] * 1e3, tau) / 1e3]), { dash: [5, 3] }), lineSeries('No loss', '--ink-3', ideal, { dash: [3, 4], width: 1.2 })], label: 'Observed against true count rate' });
      { const E = events(); train = [E.evs.filter(e => e[1]).length, E.evs.length]; }
      // 20 % loss
      let n20 = 0; for (let n = 0; n < top; n += top / 4000) { if (f(n, tau) < 0.8 * n) { n20 = n; break; } }
      t.tr.update({ value: n20 / 1e3 }); t.mx.update({ value: mx / 1e3, sub: s.model === 'par' ? 'then falls' : 'saturates' }); t.tv.update({ value: s.tau });
      // two sources, rates chosen for a combined loss of about 10 %
      const nt = 0.1 / (tau * 0.9), n1 = 0.45 * nt, n2 = 0.55 * nt, nb = 300, T = s.n / ((n1 + n2) * 0.9);
      const R = NM.rng(s.seed), obs = n => R.pois(f(n, tau) * T) / T, m1 = obs(n1 + nb), m2 = obs(n2 + nb), m12 = obs(n1 + n2 + nb), mb = obs(nb);
      const tauF = NM.twoSourceTau(m1, m2, m12, mb), tauE = NM.twoSourceExact(m1, m2, m12, mb, s.model);
      t.tau.update({ value: tauE * 1e6, sub: 'solved for this model' });
      tb.setRows([{ m: 'Source 1 plus background', r: fx(m1 / 1e3, 3) }, { m: 'Source 2 plus background', r: fx(m2 / 1e3, 3) }, { m: 'Both sources plus background', r: fx(m12 / 1e3, 3) }, { m: 'Background', r: fx(mb / 1e3, 3) }, { m: 'Loss with both sources', r: fx(100 * (1 - m12 / (n1 + n2 + nb)), 1) + ' %' }, { m: 'First-order formula, τ (µs)', r: fx(tauF * 1e6, 2) }, { m: 'Exact solution for this model, τ (µs)', r: fx(tauE * 1e6, 2) }]);
      B.alt('Events in time with a dead time of ' + fx(s.tau, 1) + ' microseconds, ' + (s.model === 'par' ? 'paralysable' : 'non-paralysable') + ' model; ' + train[0] + ' of ' + train[1] + ' events are counted'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== tab 3: SPECT and PET
  const RC = { ph: null, att: {} };
  function phantom64() { return RC.ph || (RC.ph = NM.phantom('spheres', 64, 0.6, 140.5)); }
  function attFor(P, mode) { const k = P.n + '|' + P.na + '|' + P.span.toFixed(3) + '|' + mode; return RC.att[k] || (RC.att[k] = NM.attenTable(P, phantom64().mu, mode)); }
  function buildRec() {
    const sub = S.rec.sub;
    const titles = { spect: 'SPECT and PET: reconstruction and attenuation', pet: 'PET: trues, scatter, randoms and the noise-equivalent count rate', tof: 'PET: time of flight', qc: 'SPECT quality control with simulated data' };
    const purposes = { spect: 'Project a phantom, add counting noise, and reconstruct it by filtered back projection or by MLEM; switch attenuation on and correct it.', pet: 'Watch coincidences of three kinds and the count rates they make as the activity rises.', tof: 'How a timing resolution of a few hundred picoseconds narrows the position along each line of response.', qc: 'Centre of rotation, uniformity and sensitivity: the tests, with a fault you can set.' };
    const limits = 'Parallel-beam projections of a 64 by 64 two-dimensional phantom with a uniform attenuating body, a pixel-driven projector with linear interpolation, and no scatter, resolution loss or detector response in the SPECT and PET data. Counting noise is Poisson. The reconstruction code is written for this program. Teaching values of tolerances are marked.';
    const about = [tx('Filtered back projection: each projection is filtered in the frequency domain with the ramp |ν| times a window (Hann or Butterworth, with a cut-off as a fraction of the Nyquist frequency) and then smeared back across the image. The ramp amplifies noise, and the window trades noise against resolution. MLEM: x ← x / s · Aᵀ (y / A x), with A the projector and s = Aᵀ 1 the sensitivity: each pass compares the projection of the current image with the data and corrects the image by the back projection of the ratio. It keeps the image positive and weighs by the counts, but the noise grows with the iteration number, so it is stopped early or smoothed.'),
      tx('Attenuation in SPECT depends on how far each photon travels to the detector, so it differs for opposite views and needs an orbit of 360° to treat symmetrically; the Chang method divides each pixel by the mean over the views of its attenuation factor, a first-order correction, and the iterative way puts the attenuation into the projector. In PET both photons must get out, so the attenuation of a line of response depends only on the total thickness along it: it is the same for every point on the line, and the correction factor exp(+∫μ dl) is exact if the attenuation map is known (from a CT).'),
      tx('Noise-equivalent count rate: NECR = T² / (T + S + k R), with T trues, S scattered and R random coincidences. Randoms rise as the square of the singles rate, so as the activity rises they overtake the trues; dead time then makes the trues fall. The scatter fraction is S / (T + S). The factor k is 1 when the randoms are estimated with little noise (from the singles rates, or smoothed) and 2 when the counts of a delayed window are subtracted, because their own noise is then added once more. The model is schematic.'),
      tx('SUV and partial volume are on the "MR and PET" page, which this page links to rather than repeats.')];
    const B = makeBuilder('rec', sub, titles[sub], purposes[sub], limits, about);
    ({ spect: recSpect, pet: recPet, tof: recTof, qc: recQc })[sub](B, S.rec[sub]);
  }

  function recSpect(B, s) {
    const pet = s.mod === 'pet';
    B.rail('Acquisition', [B.seg(s, 'mod', 'Modality', [['spect', 'SPECT'], ['pet', 'PET']], { rebuild: true }), B.slider(s, 'counts', 'Total counts in the slice', 2e4, 5e6, 1e3, '', { log: true, live: false }), B.slider(s, 'na', pet ? 'Angles over 180°' : 'Angles', 24, 120, 4, '', { live: false }),
      pet ? null : B.seg(s, 'orbit', 'Orbit', [[180, '180°'], [360, '360°']]), B.toggle(s, 'att', 'Attenuation in the data (uniform body)')].filter(Boolean));
    B.rail('Rotation of the detector', [B.slider(s, 'view', 'Detector angle shown', 0, pet || s.orbit === 180 ? 180 : 360, 1, '°', { help: 'The detector (or the pair of detectors, for PET) goes round the patient. The row of the sinogram that is highlighted is the projection recorded at this angle.' })]);
    B.rail('Reconstruction', [B.seg(s, 'alg', 'Method', [['fbp', 'Filtered back projection'], ['mlem', 'MLEM']], { rebuild: true }),
      B.seg(s, 'corr', 'Attenuation correction', [['none', 'None'], ['ac', pet ? 'Correction factors' : 'Chang / in the model']]),
      s.alg === 'fbp' ? B.select(s, 'filt', 'Filter window', [['ramp', 'Ramp only'], ['hann', 'Hann'], ['butter', 'Butterworth']]) : null, s.alg === 'fbp' ? B.slider(s, 'cut', 'Cut-off, fraction of Nyquist', 0.15, 1, 0.01, '', { live: false }) : null,
      s.alg === 'mlem' ? B.slider(s, 'iters', 'Iterations to run', 1, 50, 1, '', { live: false, rebuild: true }) : null, s.alg === 'mlem' ? B.slider(s, 'show', 'Iteration shown', 1, s.iters, 1, '') : null].filter(Boolean));
    B.canvas({ label: 'The phantom, its sinogram and the reconstruction', tall: 1.12 });
    const turn = d => { const top = pet || s.orbit === 180 ? 180 : 360; s.view = (s.view + d) % top; B.ctl.view.set(Math.round(s.view)); say(); B.stg.redraw(); };
    B.play({ id: 'nm-spect-rotate', label: 'Rotate', stepLabel: 'Turn 15°', kind: 'quiet', name: 'Rotation', tick: dt => turn(25 * dt), step: () => turn(15) });
    const t = { h2: B.tile('h2', 'Small hot lesion: contrast recovery', '%', { help: 'The ratio of the lesion to background, less one, over the true ratio less one (true ratio 4).' }), nz: B.tile('nz', 'Background noise', '%', { sub: 's.d. over the mean' }), hot: B.tile('hot', 'Large hot lesion: recovery', '%'), cold: B.tile('cold', 'Cold lesion: contrast', '%'), rm: B.tile('rm', 'RMS error in the body', '') };
    const ch = B.chart('Contrast recovery against background noise', 'chart', { aspect: 0.5 });
    B.panel('Reading the trade-off', B.note([tx('Each point is one reconstruction of this noisy data set. A smoother filter or fewer iterations move left (less noise) and down (less contrast); the aim is a good recovery of the small lesion at a noise a reader can accept. Compare the two methods at equal noise.'), tx('With attenuation on and no correction the centre of the body is dark (the counts from deep tissue are lost) and the hot lesions near the edge look brighter than deep ones; after correction the background is flat again. The scale of the images is the fraction of the true background.')]));
    B.wb.trace({ chart: ch });
    let cache = null, words = '';
    const angleNow = P => { const a = clamp(Math.round(s.view / (P.span * 180 / Math.PI) * P.na), 0, P.na - 1); return { a: a, th: P.span * a / P.na }; };
    const say = () => { if (cache) B.alt(words + '; the detector stands at ' + fx(angleNow(cache.P).th * 180 / Math.PI, 0) + ' degrees'); };
    function run() {
      const ph = phantom64(), span = pet || s.orbit === 180 ? Math.PI : 2 * Math.PI, P = NM.projector(64, s.na, span), R = NM.rng(s.seed);
      const attD = s.att ? attFor(P, pet ? 'pet' : 'spect') : null;
      const clean = NM.project(P, ph.act, attD), noisy = NM.noisySino(clean, s.counts, R).y;
      let rec, snaps = null;
      const acf = pet && s.corr === 'ac' && s.att ? NM.acfSino(P, ph.mu) : null, y = acf ? noisy.map((v, i) => v * acf[i]) : noisy;
      const chang = !pet && s.corr === 'ac' && s.att && s.alg === 'fbp' ? attFor(P, 'spect') : null;
      if (s.alg === 'fbp') rec = NM.fbp(P, y, s.filt, s.cut, chang);
      else { const m = NM.mlem(P, y, !pet && s.corr === 'ac' && s.att ? attFor(P, 'spect') : null, s.iters, null); snaps = m.snaps; rec = snaps[Math.min(s.show, s.iters)]; }
      let mx = 0; for (const v of noisy) if (v > mx) mx = v;
      cache = { ph: ph, P: P, sino: noisy, top: mx * 0.8, rec: rec, snaps: snaps, y: y, chang: chang, acf: !!acf };
    }
    B.draw = (c, stg) => {
      if (!cache || !cache.show) return;
      const lh = LH(), acnt = colour('--screen-accent'), wide = stg.w >= NARROW, foot = wide ? lh + 12 + ui.px(12) + 14 : 0, P = cache.P, q = angleNow(P);
      const at = pictures(c, stg, [{ v: cache.ph.act, nx: 64, ny: 64, min: 0, max: 4.5, title: 'True activity' }, { v: cache.sino, nx: P.nb, ny: P.na, min: 0, max: cache.top, map: 'gray', title: wide ? 'Sinogram (angle down, position across)' : 'Sinogram' }, { v: cache.show, nx: 64, ny: 64, min: 0, max: 4.5, title: s.alg === 'fbp' ? (wide ? 'Filtered back projection' : 'Back projection') : 'MLEM, iteration ' + Math.min(s.show, s.iters) }], foot);
      // the detector at the angle shown, and its row of the sinogram
      const A = at[0], N = at[1], k = A.s / 64, pt = (u, v) => [A.x + (32 + u) * k, A.y + (32 - v) * k], ux = Math.cos(q.th), uy = Math.sin(q.th), dx = -uy, dy = ux, L = 29, off = 30;
      const p1 = pt(dx * off - ux * L, dy * off - uy * L), p2 = pt(dx * off + ux * L, dy * off + uy * L), q1 = pt(dx * (off - 3), dy * (off - 3)), q2 = pt(0, 0), row = N.y + N.s * (q.a + 0.5) / P.na;
      const both = f => { c.strokeStyle = colour('--screen'); c.lineWidth = 6; f(); c.strokeStyle = acnt; c.lineWidth = 3; f(); };
      c.save(); c.save(); c.beginPath(); c.rect(A.x - 3, A.y - 3, A.s + 6, A.s + 6); c.clip(); both(() => rail(c, p1[0], p1[1], p2[0], p2[1])); c.setLineDash([4, 4]); c.lineWidth = 1.5; rail(c, q2[0], q2[1], q1[0], q1[1]); c.restore(); both(() => rail(c, N.x, row, N.x + N.s, row)); c.restore();
      const word = 'Detector at ' + fx(q.th * 180 / Math.PI, 0) + '°';
      if (wide) {
        const y = A.y + A.s + lh;
        stg.text(word, A.x, y, { color: acnt, halo: false });
        stg.colorBar(ui.colormap('hot'), { vertical: false, x: at[2].x, y: y + 8, w: at[2].s, h: 10, min: 0, max: 4.5, ticks: [0, 1, 4], label: 'Activity over the background' });
        stg.colorBar(ui.colormap('gray'), { vertical: false, x: N.x, y: y + 8, w: N.s, h: 10, min: 0, max: cache.top, ticks: [0, cache.top / 2], label: 'Counts' });
      } else {
        // the free fourth place of the grid: the angle of the detector and the colours of the images
        const F = at[3], room = stg.w - F.x - 6; let y = para(stg, 'Detector ' + fx(q.th * 180 / Math.PI, 0) + '°', F.x, F.y + lh * 0.8, room, { color: acnt });
        y = para(stg, 'Over background', F.x, y + 4, room, {}); stg.colorBar(ui.colormap('hot'), { vertical: false, x: F.x + 4, y: y - lh * 0.5, w: F.s - 12, h: 10, min: 0, max: 4.5, ticks: [0, 1, 4] });
      }
    };
    B.upd = what => {
      if (what === 'view' && cache) { say(); B.stg.redraw(); return; }
      if (!cache || what !== 'show') run();
      else { cache.rec = cache.snaps[Math.min(s.show, s.iters)] || cache.rec; }
      const m = NM.reconMetrics(cache.rec, cache.ph);
      { const k = m.bg > 0 ? 1 / m.bg : 1; cache.show = Float64Array.from(cache.rec, v => v * k); }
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
      t.hot.update({ value: 100 * m.hotCRC, sub: 'ratio ' + fx(m.hotRatio, 2) + ' of a true 4' }); t.h2.update({ value: 100 * m.hot2CRC }); t.cold.update({ value: 100 * m.coldCRC, sub: '100 % is fully cold' }); t.nz.update({ value: 100 * m.noise }); t.rm.update({ value: m.rmse, sub: 'background set to 1' });
      words = 'A phantom with two hot lesions and one cold lesion, its sinogram and its reconstruction; the small hot lesion recovers ' + fx(100 * m.hot2CRC, 0) + ' per cent of its contrast with ' + fx(100 * m.noise, 1) + ' per cent noise'; say(); B.stg.redraw();
      // the trade-off curves are for the same data at other settings: eight more reconstructions, made after the picture is drawn
      const key = [s.mod, s.counts, s.na, s.orbit, s.att, s.corr, s.filt, s.alg].join('|');
      const curves = () => {
        const pts = [], P = cache.P;
        if (s.alg === 'mlem' && cache.snaps) for (const k of Object.keys(cache.snaps)) { const q = NM.reconMetrics(cache.snaps[k], cache.ph); pts.push([100 * q.noise, 100 * q.hot2CRC, +k]); }
        pts.sort((a, b) => a[2] - b[2]);
        if (B.fbKey !== key) { B.fb = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85, 1].map(cut => { const q = NM.reconMetrics(NM.fbp(P, cache.y, s.filt, cut, cache.chang), cache.ph); return [100 * q.noise, 100 * q.hot2CRC]; }).sort((a, b) => a[0] - b[0]); B.fbKey = key; }
        ch.set({ x: { label: 'Background noise (s.d. over mean)', unit: '%' }, y: { label: 'Small hot lesion: contrast recovery', unit: '%', min: 0, max: 110 }, series: [lineSeries('Filtered back projection, cut-off 0.2 to 1', '--s1', B.fb, { markers: 'circle' })].concat(pts.length ? [lineSeries('MLEM, iterations 1 to ' + s.iters, '--s2', pts.map(p => [p[0], p[1]]), { markers: 'diamond' })] : [], [lineSeries('This image', '--s3', [[100 * m.noise, 100 * m.hot2CRC]], { markers: 'square', width: 0 })]), label: 'Contrast recovery of the small lesion against background noise' });
      };
      if (!ch.spec) ch.set({ x: { label: 'Background noise (s.d. over mean)', unit: '%' }, y: { label: 'Small hot lesion: contrast recovery', unit: '%', min: 0, max: 110 }, series: [], empty: 'Working out the other cut-offs', label: 'Contrast recovery of the small lesion against background noise' });
      B.later('curves', curves);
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
    B.rail('Scanner and patient', [B.slider(s, 'a', 'Activity in the field of view (arbitrary units)', 5, 1000, 5, ''), B.slider(s, 'sf', 'Scatter fraction S / (T + S)', 0.05, 0.6, 0.01, ''), B.slider(s, 'win', 'Coincidence window', 2, 12, 0.5, 'ns', { help: 'The randoms rate is proportional to the window: halving it halves the randoms at a given singles rate.' }), B.slider(s, 'ad', 'Dead-time scale (activity)', 100, 2000, 10, ''), B.seg(s, 'k', 'Randoms in the NECR', [[1, 'k = 1'], [2, 'k = 2']])]);
    B.canvas({ label: 'A detector ring with true, scattered and random coincidences' });
    B.play({ id: 'nm-pet-play', label: 'Play', stepLabel: 'Add 8 events', tick: dt => { acc += dt; let n = 0; while (acc > 0.1 && n++ < 3) { acc -= 0.1; spawn(); } for (const e of evs) e.age += dt; moving = true; B.stg.redraw(); words(); }, step: () => { for (let i = 0; i < 8; i++) spawn(); moving = false; B.stg.redraw(); words(); }, onWord: () => B.stg.redraw() });
    B.tool(ui.button({ id: 'nm-pet-clear', label: 'Clear', icon: 'reset', kind: 'quiet', onClick: () => { evs = []; tal = { T: 0, S: 0, R: 0 }; B.upd(); } }));
    const pgP = predictGroup({ id: 'nm-pr-randoms', title: 'Predict first', prompt: 'Halve the coincidence window at the same activity. By what factor does the randoms rate change?', unit: '×', tolerance: 0.15,
      actual: () => NM.necr(s.a, Object.assign({}, o(), { ax: 300 * 4 / (s.win / 2) })).R / NM.necr(s.a, o()).R,
      explain: a => 'The model: ' + fx(a, 2) + ' ×. A random coincidence is two unrelated photons arriving within the window, so the randoms rate is proportional to the window: halve it and the randoms halve, while the trues stay the same.' });
    B.wb.predictSlot(pgP);
    const t = { N: B.tile('N', 'NECR', 'rate units'), T: B.tile('T', 'Trues', 'rate units'), S: B.tile('S', 'Scattered', 'rate units'), R: B.tile('R', 'Randoms', 'rate units'), pk: B.tile('pk', 'NECR peaks at', 'arb.', { help: 'Above this activity the extra injected activity makes the image noisier, not better.' }) };
    const ch = B.chart('Count rates against activity', 'chart', { aspect: 0.5 }), ch2 = B.chart('Recovery of a hot sphere against its diameter, PET and SPECT', 'chart2', { aspect: 0.5 });
    B.panel('SUV and partial volume', B.note([tx('The quantitative side of PET is on the MR and PET page, which this lab uses rather than repeats: the standardised uptake value with its sources of error, and the loss of apparent uptake in a small lesion. The chart above comes from that page’s recovery function, for a Gaussian system response of 6 mm FWHM for PET and 14 mm for SPECT (both typical values).'), h('p', null, h('a', { href: '#imaging-pet', id: 'nm-pet-link-suv', text: 'Open the SUV calculator' }), ' · ', h('a', { href: '#imaging-pve', id: 'nm-pet-link-pve', text: 'Open the partial-volume page' }))]));
    B.panel('The three kinds of coincidence', B.note([tx('A true coincidence: both annihilation photons escape without scattering and are detected in the window; the line between the detectors passes through the annihilation. A scattered coincidence: one or both photons changed direction, so the line misses the annihilation and the image is blurred. A random coincidence: two photons from different annihilations arrive within the window; the line joins unrelated points. In the picture, a full line is a true, a dashed line a scatter (its true path is also drawn) and a dotted line a random.'), tx('Because the scatter fraction and the window are set here as numbers, they stand for a given scanner and object: a larger patient scatters more; a faster crystal allows a narrower window.')]));
    B.wb.trace({ chart: ch });
    let moving = false, evs = [], tal = { T: 0, S: 0, R: 0 }, acc = 0;
    const rr = NM.rng(s.seed);
    const ax = () => 300 * 4 / s.win, o = () => ({ ad: s.ad, sf: s.sf, ax: ax(), k: s.k });
    // where the line through p (ring radius 1) at angle a meets the ring
    const chord = (p, a) => { const u = Math.cos(a), v = Math.sin(a), d = p[0] * u + p[1] * v, q = Math.sqrt(d * d + 1 - p[0] * p[0] - p[1] * p[1]); return [q - d, -q - d].map(t => [p[0] + t * u, p[1] + t * v]); };
    function spawn() {
      const r = NM.necr(s.a, o()), tot = r.T + r.S + r.R, u = rr.u() * tot, ang = () => rr.u() * 2 * Math.PI, pos = () => { const q = Math.sqrt(rr.u()) * 0.55, a = ang(); return [q * Math.cos(a), q * Math.sin(a)]; };
      let e;
      if (u < r.T) { const p = pos(), a = ang(); e = { k: 'T', p: p, a: [a, a + Math.PI] }; }
      else if (u < r.T + r.S) { const p = pos(), a = ang(), b = a + Math.PI + (rr.u() - 0.5) * 1.4; e = { k: 'S', p: p, a: [a, b], true: a + Math.PI }; }
      else { const p = pos(), q = pos(); e = { k: 'R', p: p, q: q, a: [ang(), ang()] }; }
      e.age = 0; evs.push(e); tal[e.k]++; if (evs.length > 26) evs.shift();
    }
    if (ui.motionPaused()) for (let i = 0; i < 24; i++) spawn();
    const words = () => { const r = NM.necr(s.a, o()); B.alt('Count rates at activity ' + s.a + ': trues ' + fx(r.T, 1) + ', scatter ' + fx(r.S, 1) + ', randoms ' + fx(r.R, 1) + '; drawn so far ' + tal.T + ' true, ' + tal.S + ' scattered and ' + tal.R + ' random coincidences'); };
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), ink = colour('--screen-ink'), narrow = W < NARROW, col = { T: colour('--ss1'), S: colour('--ss2'), R: colour('--ss3') }, dash = { T: [], S: [7, 4], R: [2, 4] };
      // the key: a line of each kind, its name and how many have been drawn
      const keys = [['T', 'True'], ['S', 'Scatter'], ['R', 'Random']], kw = 34 + Math.max.apply(null, keys.map(k => stg.textWidth(k[1] + ' 9999', {}))) + 14, per = narrow ? Math.max(1, Math.min(3, Math.floor((W - 2 * MG) / kw))) : 1, head = narrow ? Math.ceil(3 / per) * lh + 4 : 0;
      keys.forEach((k, i) => { const x = MG + (i % per) * kw, y = MG + lh * 0.6 + Math.floor(i / per) * lh * (narrow ? 1 : 1.3); c.save(); c.strokeStyle = col[k[0]]; c.lineWidth = 2.5; c.setLineDash(dash[k[0]]); rail(c, x, y - ui.px(4), x + 26, y - ui.px(4)); c.restore(); stg.text(k[1] + ' ' + tal[k[0]], x + 34, y, { color: ink, halo: false }); });
      const cx = W / 2, cy = (H + head) / 2, Rr = Math.min(W / 2 - MG - 16, (H - head) / 2 - MG - 14), hit = a => [cx + Rr * Math.cos(a), cy - Rr * Math.sin(a)], pt = p => [cx + p[0] * Rr, cy - p[1] * Rr], cell = Math.max(5, Rr * 0.05);
      c.save(); c.fillStyle = ui.mat('crystal'); for (let k = 0; k < 48; k++) { const a = 2 * Math.PI * k / 48; c.save(); c.translate(cx + (Rr + cell) * Math.cos(a), cy - (Rr + cell) * Math.sin(a)); c.rotate(-a); c.fillRect(-cell * 0.8, -cell, cell * 1.6, 2 * cell); c.restore(); }
      c.fillStyle = ui.mat('water'); c.globalAlpha = 0.45; c.beginPath(); c.arc(cx, cy, Rr * 0.58, 0, 6.3); c.fill(); c.globalAlpha = 1; c.strokeStyle = colour('--screen-ctl'); c.lineWidth = 1; c.stroke();
      for (const e of evs) {
        const fade = moving && !ui.motionPaused() ? Math.max(0.12, 1 - e.age / 2.6) : 0.8; c.globalAlpha = fade; c.strokeStyle = col[e.k]; c.lineWidth = 2; c.setLineDash(dash[e.k]);
        // a true coincidence: the line at its angle through the place of the annihilation, from detector to detector
        const ends = e.k === 'T' ? chord(e.p, e.a[0]).map(pt) : [hit(e.a[0]), hit(e.a[1])], a = ends[0], b = ends[1]; rail(c, a[0], a[1], b[0], b[1]); c.setLineDash([]);
        if (e.k === 'S') { const p = pt(e.p), m = [(p[0] + a[0]) / 2, (p[1] + a[1]) / 2]; c.globalAlpha = fade * 0.55; c.lineWidth = 1; rail(c, a[0], a[1], m[0], m[1]); rail(c, m[0], m[1], b[0], b[1]); }
      }
      c.restore();
      if (!evs.length) para(stg, 'Press ' + B.startWord() + ' to see coincidences.', cx, cy, Rr, { align: 'center', color: ink, halo: true });
    };
    B.upd = () => {
      const r = NM.necr(s.a, o());
      t.T.update({ value: r.T }); t.S.update({ value: r.S }); t.R.update({ value: r.R, sub: fx(100 * r.R / (r.T + r.S + r.R), 1) + ' % of all events' }); t.N.update({ value: r.necr, sub: 'at activity ' + s.a });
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
      words(); B.stg.redraw();
    };
    B.upd();
  }

  // ---- time of flight
  function recTof(B, s) {
    B.rail('Detector and patient', [B.slider(s, 'dt', 'Timing resolution (FWHM)', 50, 800, 5, 'ps'), B.slider(s, 'D', 'Patient diameter', 15, 50, 0.5, 'cm')]);
    B.canvas({ label: 'A line of response with its time-of-flight uncertainty' });
    const t = { dx: B.tile('dx', 'Position along the line (FWHM)', 'cm', { help: 'Delta x = c Delta t / 2, with c = 29.98 cm per ns.' }), g: B.tile('g', 'Gain in variance', '×', { help: 'About D over Delta x for a uniform object, when Delta x is smaller than D.' }), s: B.tile('s', 'Gain in signal to noise', '×'), e: B.tile('e', 'Equivalent', '', { sub: 'ratio of Δx to D' }) };
    const ch = B.chart('Gain in variance against timing resolution, three patient sizes', 'chart', { aspect: 0.5 });
    B.panel('How it works', B.note([tx('The two photons reach the detectors at times that differ by 2 d / c, where d is the distance of the annihilation from the middle of the line. Measuring the difference to a timing resolution Δt locates the annihilation along the line to Δx = c Δt / 2 (FWHM): 600 ps gives 9 cm, 200 ps gives 3 cm. Without it the position is uniformly uncertain over the whole length in the patient, D; with it, each event is spread over only Δx. The variance of a uniform region of the image then falls by about D / Δx (the model of Budinger and of Conti: derived for a uniform object and a Gaussian kernel, so approximate), and the signal to noise by its square root.'), tx('The gain is largest for large patients and fast detectors, and it speeds convergence in iterative reconstruction. The sums on this page are a first-order estimate, not a simulation of a reconstruction.')]));
    B.wb.trace({ chart: ch });
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), dim = colour('--screen-dim'), ink = colour('--screen-ink'), y1 = para(stg, 'Probability along the line, given the timing', MG, MG + lh * 0.7, W < NARROW ? W - 2 * MG : Math.max(110, W / 2 - H * 0.42 - MG), {});
      const top = W < NARROW ? y1 : MG, Rr = Math.min(W / 2 - MG, (H - MG - top) / 2), cx = W / 2, cy = top + (H - MG - top) / 2, k = Rr / 30, r = NM.tof(s.dt, s.D), dxp = r.dx * k, Rp = s.D / 2 * k, xs = cx - Rr * 0.28, sg = dxp / 2.3548, wave = colour('--ss1');
      c.save(); c.strokeStyle = ui.mat('crystal'); c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, Rr - 3, 0, 6.3); c.stroke();
      c.fillStyle = ui.mat('water'); c.globalAlpha = 0.45; c.beginPath(); c.arc(cx, cy, Rp, 0, 6.3); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = dim; c.lineWidth = 1; rail(c, cx - Rr, cy, cx + Rr, cy);
      c.save(); c.beginPath(); c.arc(cx, cy, Rr - 5, 0, 6.3); c.clip(); c.beginPath(); c.moveTo(cx - Rr, cy);
      for (let x = -Rr; x <= Rr; x += 2) c.lineTo(cx + x, cy - Math.exp(-0.5 * ((x - (xs - cx)) / Math.max(2, sg)) ** 2) * Rr * 0.5);
      c.lineTo(cx + Rr, cy); c.closePath(); c.fillStyle = c.strokeStyle = wave; c.globalAlpha = 0.45; c.fill(); c.globalAlpha = 1; c.lineWidth = 2; c.stroke(); c.restore();
      c.fillStyle = colour('--lamp'); c.beginPath(); c.arc(xs, cy, 6, 0, 6.3); c.fill(); c.restore();
      stg.dim(xs - dxp / 2, cy + 22, xs + dxp / 2, cy + 22, null, {}); tag(c, stg, 'Δx = ' + fx(r.dx, 1) + ' cm', xs, cy + 28 + lh, { align: 'center', mono: true, color: ink });
      const yD = cy + Math.min(Rr * 0.8, Math.max(Rr * 0.55, 34 + 2.4 * lh)); stg.dim(cx - Rp, yD, cx + Rp, yD, null, {}); tag(c, stg, 'patient D = ' + fx(s.D, 0) + ' cm', cx, yD, { align: 'center', mono: true, color: ink });
    };
    B.upd = () => {
      const r = NM.tof(s.dt, s.D); t.dx.update({ value: r.dx }); t.g.update({ value: r.gain, sub: r.dx >= s.D ? 'none: wider than the patient' : '' }); t.s.update({ value: r.snr }); t.e.update({ value: r.dx / s.D });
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
    else B.rail('Camera', [B.select(s, 'sensKey', 'Collimator', ['lehr', 'legp', 'he'].map(collItem)), B.slider(s, 'sensWin', 'Window width', 5, 30, 1, '%'), B.slider(s, 'err', 'Change of sensitivity from the baseline', -30, 30, 1, '%'), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    B.canvas({ label: 'The QC data and its reconstruction' });
    const ch = B.chart(s.test === 'cor' ? 'Centroid of the point source in each projection' : s.test === 'uni' ? 'Profile through the centre of the reconstructed slice' : 'Counts and the baseline', 'chart', { aspect: 0.5 });
    const t = s.test === 'cor' ? { o: B.tile('o', 'Estimated offset', 'pixels'), mm: B.tile('mm', 'Estimated offset', 'mm', { sub: 'at 6 mm per pixel' }), r: B.tile('r', 'Scatter of the centroids about the fit', 'pixels'), v: B.tile('v', 'Verdict', '') } : s.test === 'uni' ? { iu: B.tile('iu', 'Integral uniformity, central 75 %', '%'), nz: B.tile('nz', 'Noise alone', '%'), v: B.tile('v', 'Verdict', '') } : { m: B.tile('m', 'Measured sensitivity', 'cps per MBq'), b: B.tile('b', 'Baseline', 'cps per MBq'), d: B.tile('d', 'Change', '%'), v: B.tile('v', 'Verdict', '') };
    B.panel('The test and its limits', B.note([s.test === 'cor' ? tx('A point source away from the axis traces a sine wave in the sinogram. The centroid of each projection, fitted by C + A cos θ + B sin θ, gives the measured centre of rotation C; its difference from the middle of the detector is the offset to correct. An offset blurs a point into a ring or a tuning fork when it is reconstructed. The action level on the tile (half a pixel) is this program’s teaching value.') : s.test === 'uni' ? tx('A uniform cylinder is reconstructed from 128 views over a full circle of the camera. A detector region that reads wrongly is at the same place in every projection, so it back-projects into a ring about the axis of rotation, whatever the size of the error. The strip here lies on one side of the axis, about 16 pixels out: over a full circle it draws a whole ring, about 0.6 times as deep as the fault, because the opposite view of the same line is sound. Over half a circle it would draw half a ring, twice as deep. The integral uniformity is taken as for the planar test over the central 75 % of the cylinder after a 3 by 3 smoothing; the 10 % level on the tile is this program’s teaching value. A ring can be plain to see while the figure is still below that level (a fault of 8 % reads about 8 %), so look at the slice as well. Counts enough to make the noise-alone figure small are needed, or the ring cannot be seen.') : tx('Sensitivity is the count rate per unit activity of a source in a standard geometry; a loss from the baseline taken at acceptance means a crystal, tube, window or electronic problem. The expected value here is the geometric efficiency of the collimator on the previous pages (a source at 10 cm), times the crystal and window shares of typical values (85 % and 90 %), times the yield of Tc-99m (88.5 % read for the 140.5 keV line); the 10 % level is a teaching value.'), given()]));
    let cache = null;
    function run() {
      if (s.test === 'cor') { const r = NM.corSim(s.off, { counts: 40000 }, s.seed), P = r.P, y = r.sino; let mx = 0, hi = -Infinity; for (const v of y) if (v > mx) mx = v; const rec = NM.fbp(P, y, 'hann', 0.9); for (const v of rec) if (v > hi) hi = v; cache = { r: r, rec: rec, top: mx, high: hi }; }
      else if (s.test === 'uni') { const u = NM.uniSim({ err: s.err / 100, counts: 1e7 }, s.seed), b = NM.uniSim({ err: 0, counts: 1e7 }, s.seed + 1); cache = { u: u, b: b }; }
      else { const cl = COLL[s.sensKey], ws = NM.windowStats(NM.spectrum(NM.LINESETS.tc99m, { r0: 0.095, spr: 0.6 }), 140.5 * (1 - s.sensWin / 200), 140.5 * (1 + s.sensWin / 200)), q = NM.planarSens(cl, 140.5, 0.885, ws.primShare, 0.85, 100), R = NM.rng(s.seed); cache = { q: q, base: q.cpsPerMBq, meas: q.cpsPerMBq * (1 + s.err / 100) * (1 + R.g() * 0.004) }; }
    }
    // the trace: a projection angle is a row of the sinogram, a position across the cylinder a column of the slice
    let at = null;
    B.wb.trace({ chart: ch, datum: s.test === 'sens' ? undefined : r => { if (!at || !r || !isFinite(r.x)) return null; const q = at[0]; return s.test === 'cor' ? { canvas: B.cv, line: [q.x, q.y + q.s * r.x / 360, q.x + q.s, q.y + q.s * r.x / 360], tag: fx(r.x, 0) + '°' } : { canvas: B.cv, line: [q.x + q.s * (r.x + 32.5) / 64, q.y, q.x + q.s * (r.x + 32.5) / 64, q.y + q.s], tag: fx(r.x, 0) + ' pixels' }; } });
    B.draw = (c, stg) => {
      if (!cache) return;
      const lh = LH(), wide = stg.w >= NARROW, foot = wide || s.test === 'cor' ? lh + 12 + ui.px(12) + 14 : 0;
      if (s.test === 'sens') {
        const W = stg.w, H = stg.h, x0 = MG, bw = W - 2 * MG, mx = Math.max(cache.meas, cache.base) * 1.05, th = Math.min(64, H * 0.16), y0 = H / 2 - th - lh * 0.6, y1 = H / 2 + lh * 1.6;
        c.save(); c.fillStyle = colour('--ss1'); c.fillRect(x0, y0, bw * cache.meas / mx, th); c.fillStyle = colour('--screen-ctl'); c.fillRect(x0, y1, bw * cache.base / mx, th); c.restore();
        stg.text('Measured ' + sig(cache.meas, 4) + ' cps/MBq', x0, y0 - lh * 0.4, { mono: true, halo: false }); stg.text('Baseline ' + sig(cache.base, 4) + ' cps/MBq', x0, y1 - lh * 0.4, { mono: true, halo: false }); return;
      }
      const list = s.test === 'cor' ? [{ v: cache.r.sino, nx: cache.r.P.nb, ny: cache.r.P.na, min: 0, max: cache.top, map: 'gray', title: 'Sinogram of the point source' }, { v: cache.rec, nx: 64, ny: 64, min: 0, max: cache.high * 0.9, title: 'Reconstructed point source' }]
        : [{ v: cache.u.rec, nx: 64, ny: 64, min: cache.u.mean * 0.85, max: cache.u.mean * 1.15, title: 'Uniform cylinder, window ±15 %' }, { v: cache.b.rec, nx: 64, ny: 64, min: cache.u.mean * 0.85, max: cache.u.mean * 1.15, title: 'The same with no fault' }];
      at = pictures(c, stg, list, foot);
      const bar = (i, map, lo, hi, ticks, label, x, y, w) => stg.colorBar(ui.colormap(map), { vertical: false, x: x, y: y, w: w, h: 10, min: lo, max: hi, ticks: ticks, label: label });
      if (s.test === 'cor') { { bar(0, 'gray', 0, cache.top, [0, cache.top / 2], 'Counts', at[0].x, at[0].y + at[0].s + lh + 8, at[0].s); bar(1, 'hot', 0, 100, [0, 50], wide ? 'Share of the largest value (%), white from 90 %' : '% of the largest', at[1].x, at[1].y + at[1].s + lh + 8, at[1].s); } }
      else if (wide) bar(0, 'hot', 85, 115, [90, 100, 110], 'Value over the mean (%)', at[0].x, at[0].y + at[0].s + lh + 8, at[0].s);
      else bar(0, 'hot', 85, 115, [90, 100, 110], 'Value over the mean (%)', at[0].x, at[0].y + at[0].s + lh * 1.6, Math.min(220, stg.w - 2 * MG));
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
      B.alt(s.test === 'cor' ? 'Sinogram and reconstruction of a point source; the estimated offset is ' + fx(cache.r.offset, 2) + ' pixels' : s.test === 'uni' ? 'Slices of a uniform cylinder, full circle of the camera, with and without the fault; integral uniformity ' + fx(cache.u.iu, 1) + ' per cent' : 'Measured sensitivity ' + sig(cache.meas, 4) + ' against a baseline of ' + sig(cache.base, 4) + ' counts per second per megabecquerel'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== tab 4: radionuclide therapy dosimetry
  function buildTh() {
    const sub = S.th.sub;
    const titles = { mird: 'Radionuclide therapy and the MIRD schema', sphere: 'Radionuclide therapy: the S value of a sphere', kase: 'Radionuclide therapy: a teaching patient example' };
    const purposes = { mird: 'From imaging time points to the time-integrated activity, and how the choice of time points and of the tail changes it.', sphere: 'The fraction of the emitted energy that a sphere of tissue absorbs, from a Monte Carlo of the photons and a track model of the electrons, and the S value that follows.', kase: 'Absorbed dose to a lesion and to the kidneys from one cycle, from the pieces on the two previous pages.' };
    const limits = 'A teaching model. The decay data are typical values (read from tables: the half-lives of Y-90 and I-131 and the end points and shares of the beta groups; everything else typical), the tissue is water, the organs are spheres, cross-irradiation between regions is left out, and the electrons follow a mean track, without its spread; conversion and Auger electrons are left out. It shows how the method works, not what dose a patient receives.';
    const about = [tx('The MIRD schema: the mean absorbed dose to a target region is D(target) = Σ over sources of Ã(source) · S(target ← source). The time-integrated (cumulated) activity Ã = ∫ A(t) dt is the number of decays in the source (A in Bq, t in s, Ã in Bq s); the S value S = Σ Δ_i φ_i / m is the absorbed dose per decay: Δ_i the mean energy emitted per decay as radiation i, φ_i the fraction of it absorbed in the target, m the target mass. Dividing Ã by the administered activity gives the residence time.'),
      tx('Absorbed fractions here: for photons, a three-dimensional Monte Carlo written for this program, using the engine’s attenuation data for water, Klein-Nishina Compton scattering with the electron set in motion absorbed where it starts, coherent (Rayleigh) scattering as a change of direction with no energy deposited (the engine’s approximate angles, without atomic form factors), photoelectric absorption for the rest, and a photon that falls below 10 keV absorbed where it is. For the betas, the spectrum of each nuclide (Fermi theory, end points read from the LNHB tables); each electron gives up its energy along its track as the engine’s stopping power says, and what is given up at a distance r from its start stays inside with the probability 1 - 3x/4 + x³/16, x = r over the radius (the overlap of two spheres). The track bends: r is the root mean square distance that elastic scattering leaves, shorter than the path. The spread about that mean, energy straggling and delta rays are left out, and bremsstrahlung (under 1 %) escapes. For single energies this agrees with published Monte Carlo values within 0.03. The engine itself is a two-dimensional slice and cannot make a sphere, which is why the photon code is separate.'),
      tx('A check: the same photon code gives the probability of escape without interaction, and the page compares it with a numerical integral of exp(-μ ℓ) over the chord distribution of the sphere.')];
    const B = makeBuilder('th', sub, titles[sub], purposes[sub], limits, about);
    ({ mird: thMird, sphere: thSphere, kase: thCase })[sub](B, S.th[sub]);
  }
  const SCHEDS = { few: [24, 72], std: [4, 24, 48, 72, 168], many: [2, 4, 8, 24, 48, 72, 120, 168, 240] };
  function thMird(B, s) {
    B.rail('Source region', [B.select(s, 'nuc', 'Nuclide', [['lu177', 'Lu-177 (typical)'], ['i131', 'I-131 (half-life read)'], ['y90', 'Y-90 (half-life read)']]), B.slider(s, 'A0', 'Administered activity', 500, 12000, 100, 'MBq'), B.slider(s, 'U', 'Uptake: share of the activity taken up', 0.1, 30, 0.1, '%'), B.slider(s, 'Te', 'Effective half-life of the washout', 5, 400, 1, 'h', { help: 'Physical decay and biological clearance together. It cannot be longer than the physical half-life.' }), B.slider(s, 'Tup', 'Half-time of the uptake', 0.5, 40, 0.5, 'h')]);
    B.rail('Imaging and analysis', [B.seg(s, 'sched', 'Imaging times', [['few', 'Two'], ['std', 'Five'], ['many', 'Nine']]), B.seg(s, 'tail', 'After the last point', [['fit', 'Fitted'], ['phys', 'Physical decay'], ['none', 'Nothing']]), B.slider(s, 'ct', 'Noise on each measurement (1 s.d.)', 0, 20, 0.5, '%'), B.slider(s, 'seed', 'Random seed', 1, 99, 1, '')]);
    B.canvas({ label: 'The MIRD schema: source region, target region and the S value' });
    const t = { est: B.tile('est', 'Time-integrated activity', 'MBq h'), err: B.tile('err', 'Error of the estimate', '%'), tru: B.tile('tru', 'Time-integrated activity, true', 'MBq h'), res: B.tile('res', 'Residence time', 'h', { help: 'The time-integrated activity divided by the administered activity.' }), pk: B.tile('pk', 'Peak activity in the region', 'MBq'), hp: B.tile('hp', 'Physical half-life', '') };
    const ch = B.chart('Time-activity curve and the measurements', 'chart', { aspect: 0.5 });
    const tbl = B.table('tbl', 'Time-integrated activity by three ways to finish the integral', [{ key: 'm', label: 'Method' }, { key: 'a', label: 'Time-integrated activity (MBq h)', num: true }, { key: 'e', label: 'Error (%)', num: true }]);
    B.panel('The same points, three ways to finish the integral', tbl);
    B.panel('Notes', B.note([tx('The curve is a washout with a first-order uptake: A(t) = A0 U λu / (λu - λe) (exp(-λe t) - exp(-λu t)), whose area is exactly A0 U / λe (U as a fraction). Points are taken with noise; the area is found by trapezoids from time zero (where the activity is taken as zero) up to the last point, and then a tail. With few time points the trapezoid rule overestimates a concave curve and misses the peak; a fitted tail is better than none, and a tail of physical decay alone overstates the area when the washout is faster than the physical decay.'), tx('Half-lives of Y-90 and I-131 are read (LNHB); Lu-177 is typical. The uptake and washout values are for teaching and are not a patient’s.')]));
    B.wb.trace({ chart: ch });
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), dim = colour('--screen-dim'), ink = colour('--screen-ink'), lamp = colour('--lamp'), line = colour('--screen-ctl'), narrow = W < NARROW, m = B.m || {}, rg = NM.rng(5);
      const mid = { align: 'center', color: ink }, f1 = 'D(r_T ← r_S) = Ã(r_S) · S(r_T ← r_S)', f2 = 'S = Σ Δ_i φ_i / m_T', two = narrow || ui.px(16) > 20, fh = ui.px(16) * 1.5; let y1 = MG + ui.px(16);
      if (two) { formula(stg, f1, W / 2, y1); formula(stg, f2, W / 2, y1 + fh); y1 += 2 * fh; } else { formula(stg, f1 + ',   ' + f2, W / 2, y1); y1 += fh; }
      const tail = 'The region on the right is the same region (self dose) here, a sphere of ' + fx(S.th.sphere.vol, 0) + ' mL set on the next page.', nt = linesOf(stg, tail, W - 2 * MG, {}).length, yT = H - MG - (nt - 1) * lh;
      const xa = W * (narrow ? 0.24 : 0.22), xb = W - xa, colW = narrow ? W * 0.46 : W * 0.4, sTxt = 'S = ' + sig(m.S || 0, 3) + ' mGy / (MBq h)', a0 = y1 + (narrow ? lh : 0) + lh * 0.6, b0 = yT - 1.6 * lh - 2 * lh, r = Math.max(14, Math.min((b0 - a0) / 2, W * (narrow ? 0.16 : 0.13))), y = (a0 + b0) / 2;
      const ball = (x, live) => { c.save(); c.fillStyle = ui.mat('tissue'); c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); c.strokeStyle = line; c.lineWidth = 1.5; c.stroke(); if (live) { c.fillStyle = lamp; for (let i = 0; i < 26; i++) { const q = r * 0.92 * Math.sqrt(rg.u()), a = rg.u() * 6.3; c.beginPath(); c.arc(x + q * Math.cos(a), y + q * Math.sin(a), 2, 0, 6.3); c.fill(); } } c.restore(); };
      ball(xa, true); ball(xb, false);
      stg.arrow(xa + r + 8, y, xb - r - 8, y, { color: lamp, width: 2, dash: [6, 4], head: 9 });
      formula(stg, 'source r_S', xa, y - r - lh * 0.55, { size: 13, color: dim }); formula(stg, 'target r_T', xb, y - r - lh * 0.55, { size: 13, color: dim });
      if (narrow) para(stg, sTxt, W / 2, y1, W - 2 * MG, Object.assign({ mono: true }, mid)); else stg.text(sTxt, W / 2, y - 14, { align: 'center', mono: true, halo: false });
      const below = (x, p, q) => { formula(stg, p, x, y + r + lh * 1.1, { size: 13, color: dim }); stg.text(q, x, y + r + lh * 2.15, { align: 'center', mono: true, weight: 600, halo: false, size: narrow ? 12 : 14 }); };
      below(xa, 'Ã = ∫ A(t) dt', sig(m.area || 0, 4) + ' MBq h'); below(xb, 'D(r_T) = Ã · S', sig(m.D || 0, 3) + ' Gy');
      para(stg, tail, W / 2, yT, W - 2 * MG, { align: 'center' });
    };
    B.upd = () => {
      const sc = NM.SCHEME[s.nuc], Tp = sc.hl, Te = Math.min(s.Te, Tp * 0.98), le = LN2 / Te, lu = LN2 / Math.min(s.Tup, Te * 0.9), U = s.U / 100;
      const c0 = U * lu / (lu - le), p = { A0: s.A0, comps: [[c0, le], [-c0, lu]] }, truth = NM.tacArea(p), ts = SCHEDS[s.sched], R = NM.rng(s.seed);
      const A = ts.map(x => NM.tacAt(p, x) * (1 + s.ct / 100 * R.g()));
      const est = NM.areaFromPoints(ts, A, s.tail, Tp, 3), all = ['fit', 'phys', 'none'].map(k => [k, NM.areaFromPoints(ts, A, k, Tp, 3).area]);
      t.tru.update({ value: truth }); t.est.update({ value: est.area, state: Math.abs(est.area / truth - 1) > 0.2 ? 'bad' : Math.abs(est.area / truth - 1) > 0.1 ? 'warn' : 'good', sub: 'from the points: ' + sig(est.trap, 4) + ' and a tail of ' + sig(est.tail, 4) }); t.err.update({ value: 100 * (est.area / truth - 1), sub: 'against the true curve' }); t.res.update({ value: truth / s.A0, sub: 'effective T½ ' + fx(Te, 1) + ' h' }); t.hp.update({ value: NM.hlLabel(s.nuc), sub: NUC[s.nuc].read ? 'read' : 'typical' });
      let pk = 0, tp = 0; for (let x = 0; x <= 500; x += 0.5) { const v = NM.tacAt(p, x); if (v > pk) { pk = v; tp = x; } } t.pk.update({ value: pk, sub: 'at ' + fx(tp, 1) + ' h' });
      tbl.setRows(all.map(a => ({ m: { fit: 'Tail fitted to the last three points', phys: 'Tail of physical decay only', none: 'No tail' }[a[0]], a: sig(a[1], 4), e: (a[1] >= truth ? '+' : '') + fx(100 * (a[1] / truth - 1), 1) })).concat([{ m: 'True value of the model', a: sig(truth, 4), e: '0' }]));
      const T = [], top = Math.max(300, 1.2 * ts[ts.length - 1]); for (let i = 0; i <= 200; i++) T.push(top * i / 200);
      ch.set({ x: { label: 'Time after administration', unit: 'h' }, y: { label: 'Activity in the region', unit: 'MBq', min: 0 }, series: [lineSeries('True curve', '--s1', T.map(x => [x, NM.tacAt(p, x)])), lineSeries('Measurements', '--s2', ts.map((x, i) => [x, A[i]]), { markers: 'diamond', width: 0 }), lineSeries('Fitted tail', '--s3', est.lambda > 0 ? T.filter(x => x >= ts[ts.length - 1]).map(x => [x, A[A.length - 1] * Math.exp(-est.lambda * (x - ts[ts.length - 1]))]) : [], { dash: [5, 3] })], label: 'Time-activity curve with measurements and fitted tail' });
      B.m = { area: truth, S: 0, D: 0 };
      // S value for a sphere of the volume on the sphere page (self dose), a few thousand histories
      const sk = s.nuc + '|' + S.th.sphere.vol, sv = B.svKey === sk ? B.sv : NM.sphereS(s.nuc, S.th.sphere.vol, 1500, 5); B.sv = sv; B.svKey = sk; B.m.S = sv.S * 3.6e9 * 1000; B.m.D = NM.doseGy(truth, sv.S);
      B.alt('Time-integrated activity ' + sig(truth, 4) + ' MBq hours; absorbed dose to the sphere ' + sig(B.m.D, 3) + ' grays'); B.stg.redraw();
    };
    B.upd();
  }

  const SPH_CACHE = {};
  function thSphere(B, s) {
    B.rail('Source and sphere', [B.select(s, 'nuc', 'Nuclide', [['lu177', 'Lu-177 (typical)'], ['i131', 'I-131 (half-life read)'], ['y90', 'Y-90 (half-life read)']]), B.slider(s, 'vol', 'Volume of the sphere (water density)', 0.2, 3000, 0.1, 'mL', { log: true }), B.slider(s, 'hist', 'Photon histories per line', 1000, 40000, 1000, '', { live: false })]);
    B.canvas({ label: 'A sphere of tissue with a uniform source' });
    const t = { S: B.tile('S', 'S value (self dose)', 'mGy per MBq h', { help: 'Absorbed dose to the sphere per unit time-integrated activity, summed over the beta and photon emissions.' }), m: B.tile('m', 'Mass', 'g'), E: B.tile('E', 'Energy absorbed per decay', 'keV'), ph: B.tile('ph', 'Photon share of the dose', '%') };
    const tbl = B.table('tbl', 'Emissions, absorbed fractions and energy absorbed', [{ key: 'w', label: 'Emission' }, { key: 'n', label: 'Per decay', num: true }, { key: 'E', label: 'Energy (keV)', num: true }, { key: 'p', label: 'Absorbed fraction', num: true }, { key: 'd', label: 'Energy absorbed per decay (keV)', num: true }]);
    B.panel('Emissions, absorbed fractions and their uncertainties', tbl, { span: 'all' });
    const ch = B.chart('Absorbed fraction against the volume of the sphere', 'chart', { aspect: 0.5 }), chk = B.table('chk', 'Escape without interaction: Monte Carlo against quadrature', [{ key: 'r', label: 'Radius (cm)', num: true }, { key: 'm', label: 'Monte Carlo: escape without interaction', num: true }, { key: 'q', label: 'Quadrature of exp(-μ ℓ)', num: true }], { empty: 'Working out the check' });
    B.panel('Check of the photon code, 208.4 keV', chk);
    B.panel('How to read it', B.note([tx('The absorbed fraction of the electrons is close to one for a sphere much larger than their range, and falls for a small sphere as the electrons leave it. The absorbed fraction of the photons is small in anything but a very large volume, because photons travel far in water: a 30 mL lesion keeps only a few percent of the energy of a 208 keV photon. So for a small lesion the dose from Lu-177 or I-131 is mostly the beta dose, and the S value falls as 1 / m for the betas as long as the sphere is large against the track range, and more slowly, roughly as 1 / m^(2/3), for the photons.'), tx('Energies and intensities here are typical values (not read for this program), except the end points and shares of the beta groups, read from the LNHB tables; the beta curve is averaged over the spectrum they give. Conversion and Auger electrons are left out: they would add about 10 keV per decay for I-131 and about 13 keV for Lu-177.')]));
    B.wb.trace({ chart: ch });
    B.draw = (c, stg) => {
      const W = stg.w, H = stg.h, lh = LH(), ink = colour('--screen-ink'), lamp = colour('--lamp'), narrow = W < NARROW, R = Math.cbrt(3 * s.vol / (4 * Math.PI)), rg = NM.rng(5);
      const t1 = 'Photons (thin lines) mostly leave; the electrons (range ' + fx((B.rng || 0) * 10, 1) + ' mm at the mean energy) mostly stay.', t2 = 'Dots: decays, uniform through the volume.', tw = narrow ? W - 2 * MG : W * 0.4, nl = linesOf(stg, t1, tw, {}).length + linesOf(stg, t2, tw, {}).length;
      const hh = narrow ? H - MG - nl * lh - 4 : H, big = Math.min(hh * 0.5 - 26 - lh * 0.6, narrow ? W * 0.36 : W * 0.24), rp = clamp((20 + Math.log10(Math.max(1, s.vol * 10)) * 28) / 146 * big, 14, big), cx = narrow ? W / 2 : W * 0.3, cy = (hh - 14 - lh) / 2;
      c.save(); c.fillStyle = ui.mat('water'); c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, rp, 0, 6.3); c.fill(); c.stroke();
      c.fillStyle = lamp; for (let i = 0; i < 28; i++) { const q = rp * Math.sqrt(rg.u()), a = rg.u() * 6.3; c.beginPath(); c.arc(cx + q * Math.cos(a), cy + q * Math.sin(a), 2.5, 0, 6.3); c.fill(); }
      c.strokeStyle = lamp; c.lineWidth = 1.2; c.globalAlpha = 0.7; const q = rp + Math.max(18, big * 0.2), a0 = Math.asin(Math.min(1, (rp + 8) / q)); for (let i = 0; i < 9; i++) { const a = Math.PI - a0 + i * (Math.PI + 2 * a0) / 8;      // none runs into the dimension under the sphere
        rail(c, cx + rp * Math.cos(a), cy + rp * Math.sin(a), cx + q * Math.cos(a), cy + q * Math.sin(a)); } c.restore();
      stg.dim(cx - rp, cy + rp + 16, cx + rp, cy + rp + 16, null, {}); tag(c, stg, 'R = ' + fx(R, 2) + ' cm', cx, cy + rp + 16 + lh, { align: 'center', mono: true, color: ink });
      let y = narrow ? hh + lh * 0.7 : H / 2 - nl * lh / 2 + lh; const x = narrow ? MG : W * 0.57; y = para(stg, t1, x, y, tw, { color: ink }); para(stg, t2, x, y, tw, {});
    };
    B.upd = () => {
      const sv = NM.sphereS(s.nuc, s.vol, s.hist, 11), E = sv.MeVperDecay * 1000, phE = sv.parts.slice(1).reduce((a, p) => a + p.n * p.E * p.phi, 0) * 1000;
      B.rng = NM.betaAF(NM.SCHEME[s.nuc].beta, sv.R).range;
      t.S.update({ value: sv.S * 3.6e9 * 1000, sub: '± ' + sig(sv.Serr * 3.6e9 * 1000, 2) + ' (1 s.d., photons)' }); t.m.update({ value: s.vol }); t.E.update({ value: E }); t.ph.update({ value: E > 0 ? 100 * phE / E : 0 });
      tbl.setRows(sv.parts.map(p => ({ w: p.what, n: sig(p.n, 3), E: fx(p.E * 1000, 1), p: fx(p.phi, 4) + (p.err > 0 ? ' ± ' + fx(p.err, 4) : ''), d: sig(p.n * p.E * p.phi * 1000, 3) })));
      // the curve over the volumes and the check of the photon code take longer: they follow once the picture stands, and are kept
      const key = s.nuc + '|' + s.hist, more = () => {
        let cur = SPH_CACHE[key];
        if (!cur) {
          const vols = [0.2, 0.5, 1, 3, 10, 30, 100, 300, 1000, 3000], sc = NM.SCHEME[s.nuc], rad = v => Math.cbrt(3 * v / (4 * Math.PI)), lines = [{ name: 'Beta spectrum', pts: vols.map(v => [v, NM.betaAF(sc.beta, rad(v), s.nuc).phi]) }];
          for (const g of sc.gam.slice(0, 2)) lines.push({ name: g[0] + ' keV photons', pts: vols.map(v => [v, NM.sphereAF(g[0], rad(v), Math.min(s.hist, 3000), 3).phi]) });
          cur = SPH_CACHE[key] = { vols: vols, lines: lines };
        }
        ch.set({ x: { label: 'Volume of the sphere', unit: 'mL', log: true }, y: { label: 'Absorbed fraction', min: 0, max: 1.05 }, series: cur.lines.map((l, i) => lineSeries(l.name, ['--s1', '--s2', '--s3'][i], l.pts)), marks: [{ x: s.vol, label: 'now' }], label: 'Absorbed fraction against the volume of the sphere' });
        if (!SPH_CACHE.check) SPH_CACHE.check = [0.5, 3, 20].map(R => { const a = NM.sphereAF(208.4, R, 4000, 3); return { r: fx(R, 1), m: fx(a.escUncollided, 4) + ' ± ' + fx(Math.sqrt(a.escUncollided * (1 - a.escUncollided) / a.n), 4), q: fx(NM.escapeUncollided(208.4, R), 4) }; });
        if (!chk.rows().length) chk.setRows(SPH_CACHE.check);
      };
      if (SPH_CACHE[key] && SPH_CACHE.check) more();
      else { if (!ch.spec) ch.set({ x: { label: 'Volume of the sphere', unit: 'mL', log: true }, y: { label: 'Absorbed fraction', min: 0, max: 1.05 }, series: [], empty: 'Working out the curves', label: 'Absorbed fraction against the volume of the sphere' }); B.later('curves', more); }
      B.alt('Sphere of ' + fx(s.vol, 1) + ' millilitres; S value ' + sig(sv.S * 3.6e9 * 1000, 3) + ' milligray per megabecquerel hour'); B.stg.redraw();
    };
    B.upd();
  }

  function thCase(B, s) {
    B.rail('One cycle (teaching values)', [B.slider(s, 'A0', 'Administered Lu-177', 1000, 12000, 100, 'MBq'), B.slider(s, 'vol', 'Lesion volume', 2, 300, 1, 'mL', { log: true })]);
    const cp = s.p;
    B.rail('Uptake and washout', [ui.slider({ id: 'nm-kase-lu', label: 'Lesion: uptake', min: 0.05, max: 10, step: 0.05, value: cp.lu, unit: '%', onChange: v => { cp.lu = v; B.upd(); } }), ui.slider({ id: 'nm-kase-lt', label: 'Lesion: effective half-life', min: 10, max: 150, step: 1, value: cp.lt, unit: 'h', onChange: v => { cp.lt = v; B.upd(); } }), ui.slider({ id: 'nm-kase-ku', label: 'Both kidneys: uptake', min: 0.1, max: 6, step: 0.05, value: cp.ku, unit: '%', onChange: v => { cp.ku = v; B.upd(); } }), ui.slider({ id: 'nm-kase-kt', label: 'Kidneys: effective half-life', min: 10, max: 150, step: 1, value: cp.kt, unit: 'h', onChange: v => { cp.kt = v; B.upd(); } }), ui.number({ id: 'nm-kase-lim', label: 'Kidney absorbed dose you choose to limit to', unit: 'Gy', value: cp.lim, min: 1, max: 100, step: 1, onChange: v => { cp.lim = v; B.upd(); } })]);
    B.canvas({ label: 'Absorbed doses to the lesion and the kidneys against the chosen kidney limit' });
    const t = { l: B.tile('l', 'Lesion, absorbed dose per cycle', 'Gy'), k: B.tile('k', 'Kidneys, absorbed dose', 'Gy'), n: B.tile('n', 'Cycles to reach the kidney limit', 'cycles'), r: B.tile('r', 'Lesion to kidney dose ratio', '×') };
    const tbl = B.table('tbl', 'Mass, time-integrated activity, S value and absorbed dose by region', [{ key: 'r', label: 'Region' }, { key: 'm', label: 'Mass (g)', num: true }, { key: 'a', label: 'Time-integrated activity (MBq h)', num: true }, { key: 's', label: 'S, self (mGy per MBq h)', num: true }, { key: 'd', label: 'Absorbed dose (Gy)', num: true }]);
    B.panel('The calculation, region by region', tbl, { span: 'all' });
    B.panel('What this example is and is not', B.note([tx('This is a teaching example. Two source regions, each a sphere of water with its own uptake and washout, are treated as if each irradiated only itself: the cross dose from the lesion to the kidneys and from the kidneys to the rest is left out, the kidneys are one sphere of 300 mL, and the uptake curve is a single washout with a fast uptake. The limit for the kidneys is a number that you enter: it is not a recommendation. A real calculation uses measured time-activity curves, a patient-specific mass from CT, the S values or dose kernels of a validated method, and the department’s protocol.'), tx('Use the time-activity page to see how the imaging times change the time-integrated activity, and the sphere page for the S value.')]));
    let res = null;
    B.draw = (c, stg) => {
      if (!res) return;
      const W = stg.w, H = stg.h, lh = LH(), bad = colour('--screen-bad'), mx = Math.max(res.lim * 1.2, res.D[0].d * 1.1, res.D[1].d * 1.1), say = 'your kidney limit, ' + fx(res.lim, 0) + ' Gy', x0 = MG, bw = W - 2 * MG, X = d => x0 + bw * d / mx;
      const y0 = MG + 2 * lh, foot = 2 * ui.px(12) + 34, room = H - y0 - foot - 8, th = Math.min(84, room * 0.28), base = y0 + room;
      const rows = [['Lesion', res.D[0].d, colour('--ss1')], ['Kidneys', res.D[1].d, colour('--ss4')]];
      c.save(); rows.forEach((r, i) => { const y = y0 + room * (0.18 + 0.46 * i) + lh * 0.3; c.fillStyle = r[2]; c.fillRect(x0, y, Math.max(2, X(r[1]) - x0), th); stg.text(r[0], x0, y - lh * 0.35, { size: 13, weight: 600 }); tag(c, stg, sig(r[1], 3) + ' Gy', X(r[1]) - 6, y + th / 2, { align: 'right', mono: true, box: [x0, y, W - MG, y + th] }); });
      const lx = X(res.lim); c.strokeStyle = bad; c.setLineDash([7, 4]); c.lineWidth = 2; rail(c, lx, y0 - 4, lx, base); c.setLineDash([]); c.restore();
      const lw = stg.textWidth(say, {}); stg.text(say, clamp(lx - lw / 2, MG, W - MG - lw), y0 - lh * 0.55, { color: bad, halo: false });
      stg.axis({ edge: 'bottom', from: 0, to: mx, box: { x: x0, y: base, w: bw, h: 0 }, label: W < NARROW ? 'Self dose for one cycle' : 'Absorbed dose for one cycle (self dose only)', unit: 'Gy' });
    };
    B.upd = () => {
      const sc = NM.SCHEME.lu177, reg = [{ n: 'Lesion', vol: s.vol, u: cp.lu, te: cp.lt }, { n: 'Kidneys (both)', vol: cp.kv, u: cp.ku, te: cp.kt }];
      const D = reg.map(r => { const le = LN2 / Math.min(r.te, sc.hl * 0.98), area = s.A0 * r.u / 100 / le, sv = NM.sphereS('lu177', r.vol, 2500, 5); return { n: r.n, m: r.vol, area: area, S: sv.S * 3.6e9 * 1000, d: NM.doseGy(area, sv.S) }; });
      res = { D: D, lim: cp.lim };
      t.l.update({ value: D[0].d }); t.k.update({ value: D[1].d, sub: 'a cycle; limit ' + fx(cp.lim, 0) + ' Gy' }); t.n.update({ value: cp.lim / D[1].d, sub: 'whole cycles: ' + Math.floor(cp.lim / D[1].d + 1e-9) }); t.r.update({ value: D[0].d / D[1].d });
      tbl.setRows(D.map(r => ({ r: r.n, m: fx(r.m, 0), a: sig(r.area, 4), s: sig(r.S, 3), d: sig(r.d, 3) })));
      B.alt('Absorbed dose per cycle: lesion ' + sig(D[0].d, 3) + ' grays, kidneys ' + sig(D[1].d, 3) + ' grays'); B.stg.redraw();
    };
    B.upd();
  }

  // ====================================================================== registration
  const entryNo = () => { try { const s = history.state; return s && s.bl !== undefined ? String(s.bl) : ''; } catch (e) { return ''; } };
  // What the trainee had, by history entry: going back puts the values and the finished run back
  const KEPT = new Map();
  // build the page again with the values as they stand; the focus stays on the control that asked for it
  function rebuild() {
    if (!LIVE) return;
    const root = LIVE.root, a = document.activeElement, id = a && a.id && root.contains(a) ? a.id : '';
    drop(); BL.clear(root); build();
    if (id && a.isConnected === false) { const b = BL.$(id); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } }
  }
  function build() {
    try { BL.store.set('nm', { tab: S.tab, cal: S.cal.sub, cam: S.cam.sub, rec: S.rec.sub, th: S.th.sub }); } catch (e) { /* not saved */ }
    ({ cal: buildCal, cam: buildCam, rec: buildRec, th: buildTh })[S.tab]();
  }
  // another page was picked: the address, the crumb and the switcher follow it, with no new history entry
  function moved() {
    if (!LIVE) return;
    const p = setupNow(), sub = S[S.tab].sub; CUR = p ? p.id : null;
    BL.link('nm-' + (p ? p.id : sub), p ? '' : nameIn(SUBS[S.tab], sub));
    // the frame marks "changed" by history entry: a page that shows a set-up as it is starts clean, whatever was changed on the page before
    if (p) { const name = p.id + '~' + (++moves); LIVE.opening = wb => { wb.setup(name, () => {}); }; }
    rebuild();
  }
  BL.views.nm = {
    enter(root, arg) {
      leave(); MYS = null;
      BL.addStyle('nm', CSS);
      Object.assign(S, DEF());
      let sv = null; try { sv = BL.store.get('nm', null); } catch (e) { sv = null; }
      if (sv && typeof sv === 'object') { if (TABS.some(x => x[0] === sv.tab)) S.tab = sv.tab; for (const k of ['cal', 'cam', 'rec', 'th']) if (SUBS[k].some(x => x[0] === sv[k])) S[k].sub = sv[k]; }
      const p = PRESETS.find(q => q.id === arg), page = p ? null : TABS.map(t => t[0]).find(k => SUBS[k].some(x => x[0] === arg));
      // on a step back the values of that visit come back before the page is chosen; a set-up that is picked or first opened is applied
      const back = !FRESH && BL.navKind && BL.navKind() === 'back' ? KEPT.get(entryNo()) : null, had = back ? JSON.parse(back.S) : null;
      if (had) { S.tab = had.tab; for (const k of ['cal', 'cam', 'rec', 'th']) S[k].sub = had[k].sub; }
      const place = () => { if (p) { S.tab = p.tab; S[p.tab].sub = p.sub; } else if (page) { S.tab = page; S[page].sub = arg; } };
      place();
      if (p) deepSet(S, p.set || {});
      { const q = p || setupNow(); CUR = q ? q.id : null; }
      if (had) { Object.assign(S, had); place(); MYS = back.mys; }
      LIVE = { root: root, charts: [], stages: [], off: [], B: null, runs: had ? back.runs : {}, entry: entryNo(), opening: wb => {
        // the same address opened again in one visit keeps the trainee's values too
        const applied = wb.setup(arg, () => {}), was = applied || FRESH || had ? null : KEPT.get(LIVE.entry); FRESH = false;
        if (was) { Object.assign(S, JSON.parse(was.S)); place(); LIVE.runs = was.runs; MYS = was.mys; }
      } };
      build();
      if (page) BL.setTitle(nameIn(SUBS[page], arg));
      if (arg && !p && !page) BL.unknownArg('nm', arg);
    },
    leave: leave,
  };
  function leave() {
    const L = LIVE; if (!L) return;
    if (L.entry) { KEPT.delete(L.entry); KEPT.set(L.entry, { S: JSON.stringify(S), runs: L.runs, mys: MYS }); if (KEPT.size > 12) KEPT.delete(KEPT.keys().next().value); }
    drop(); LIVE = null;
  }
  NM.page = { OWN: OWN, S: S, PRESETS: PRESETS, DEF: DEF, MISSIONS: MISSIONS, mystery: { start: mysteryStart, guess: mysteryGuess, state: () => MYS } };
  BL.addSection('imaging', 'nm', 'Nuclear medicine lab', 30, ['dimp', 'hp']);
  BL.addPresets('nm', SWITCH.map(p => ({ id: p.id, title: p.title, short: p.short, group: p.group })));
})();
