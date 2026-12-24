/* Beamline Lab, accelerator physics: missions, predictions, the first line to try on each page (wave 3), and the three pages
 * that have no model: interlocks, supporting systems, betatron and microtron.
 * The page itself is src/mods/accel.js, which calls these through BL.accelW3 when this file is loaded. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, A = () => BL.accel, S2 = BL.s2;
  S2.mission({ id: 'accel-doserate', section: 'accel', title: 'Reach 1000 MU per minute', level: 2, preset: 'pulses',
    goal: 'Set the pulse chain to give at least 1000 MU per minute with the duty cycle under 0.15%, keeping the usable part of the gun pulse above 95%.',
    steps: ['Raise the pulse rate or the gun current', 'Keep the gun pulse inside the RF flat top', 'Watch the duty cycle and the mean RF power'],
    hint: 'The dose rate is the dose per pulse times the pulse rate. Taking the flattening filter out is also an option.',
    learn: 'Dose rate comes from pulse rate and dose per pulse, not from keeping the beam on: the beam is on about 0.1% of the time, so the mean RF power, not the peak, is what the cooling and the supply see.',
    stars: ['1000 MU/min within the duty-cycle limit', 'With the flattening filter in', 'Filter in and mean RF power under 4.5 kW'] });
  S2.mission({ id: 'accel-guide', section: 'accel', title: 'Design a 10 MeV guide under 30 cm', level: 2, preset: 'waveguide',
    goal: 'In Structures, set a 10 MeV target gain and choose the RF power and shunt impedance so that the standing-wave guide is no longer than 30 cm.',
    steps: ['Set the target energy gain to 10 MeV', 'Raise RF power or shunt impedance', 'Read the standing-wave length'],
    hint: 'The length is V² ÷ (r P): doubling the power halves it.',
    learn: 'Energy gain without a beam is the square root of shunt impedance times power times length, so a standing-wave guide reaches a given energy in less length for the same RF power than a travelling-wave guide.',
    stars: ['Under 30 cm', 'Under 25 cm', 'Under 25 cm with no more than 5 MW and 110 MΩ/m'] });
  S2.mission({ id: 'accel-bunch', section: 'accel', title: 'Catch the bunch', level: 3, preset: 'bunching',
    goal: 'Tune the gun voltage, the buncher and the fields so that at least 60% of the injected phases are captured with an energy spread under 6%.',
    steps: ['Lower the phase velocity at the start', 'Adjust the buncher length and field', 'Read the captured share and the spread'],
    hint: 'Electrons that start slower than the wave slip back before they are caught, so match the phase velocity at the start to the electrons.',
    learn: 'A guide only keeps electrons that arrive in the right phase of the wave: a buncher with a slow wave at the start gathers the beam into short bunches that ride the crest together.',
    stars: ['Captured 60% or more', 'And energy spread under 6%', 'And mean energy between 5.5 and 6.5 MeV'] });
  S2.mission({ id: 'accel-symmetry', section: 'accel', title: 'Sit just inside the symmetry interlock', level: 1, preset: 'monitor',
    goal: 'Tilt the beam profile until the symmetry signal is within 0.5 points of the limit without tripping the interlock.',
    steps: ['Raise the profile tilt slowly', 'Watch the symmetry tile', 'Stop just below the limit'],
    hint: 'One percent per centimetre of tilt moves the symmetry by about five points.',
    learn: 'The chamber compares the left and right halves of the beam: a tilt shows as a symmetry error long before the dose looks wrong, and the interlock ends the beam at the limit.',
    stars: ['Within 20% below the limit', 'Within 0.5 points of the limit', 'With the limit tightened to 2% or less'] });

  // the checks that run as the sliders move
  function missionPulses(m, st) {
    const ok = m.muPerMin >= 1000 && m.duty * 100 <= 0.15 && m.usableFrac >= 0.95;
    if (ok) S2.done('accel-doserate', { stars: S2.stars([true, !st.fff, !st.fff && m.meanKW <= 4.5]), value: m.muPerMin, unit: 'MU per minute', note: 'duty cycle ' + (100 * m.duty).toFixed(3) + '%' });
  }
  function missionGuide(st, Lsw) {
    if (st.V >= 10 && Lsw <= 0.30 + 1e-9) S2.done('accel-guide', { stars: S2.stars([true, Lsw <= 0.25 + 1e-9, Lsw <= 0.25 + 1e-9 && st.P <= 5 + 1e-9 && st.rsw <= 110]), value: Lsw * 100, unit: 'cm', note: st.V + ' MeV at ' + st.P + ' MW' });
  }
  function missionBunch(res) {
    if (res.capturedFrac >= 0.6) S2.done('accel-bunch', { stars: S2.stars([true, res.relSpread < 0.06, res.relSpread < 0.06 && res.meanT >= 5.5 && res.meanT <= 6.5]), value: 100 * res.capturedFrac, unit: '% captured', note: 'spread ' + (100 * res.relSpread).toFixed(1) + '%' });
  }
  function missionSym(sig, st) {
    const s = Math.abs(sig.sym) * 100, lim = st.symLim;
    if (s <= lim + 1e-9 && s >= 0.8 * lim - 1e-9 && s > 0.2) S2.done('accel-symmetry', { stars: S2.stars([true, s >= lim - 0.5, s >= lim - 0.5 && lim <= 2]), value: s, unit: '% symmetry', note: 'limit ±' + lim + '%' });
  }

  const TRYLINE = { pulses: 'Drag the pulse repetition frequency up and watch the dose rate and the duty cycle change together. Then take the flattening filter out.', 'waveguide:struct': 'Raise the RF power and watch both guides shorten. Which one shortens more?',
    'waveguide:bunch': 'Lower the phase velocity at the start and watch more of the electrons get caught on the crest of the wave.', 'waveguide:load': 'Raise the beam current and watch the energy fall along the load line. Then flip the energy switch.',
    rf: 'Raise “Source starts off tune by” and watch the automatic frequency control pull the source back onto the guide.', bend: 'Switch the system between 90° and 270° and compare where the different energies end up.', 'target:brem': 'Press Run all four and compare the X-ray beams made at different electron energies.',
    'target:foils': 'Raise the second foil thickness at the centre and watch the field profile flatten.', 'monitor:chamber': 'Tilt the beam profile and watch the symmetry signal move towards the interlock limit.', 'monitor:interlocks': 'Press Next fault and work out which interlock should have tripped.',
    systems: 'Choose a supporting system in the list to see what it protects.', 'other:cyclotron': 'Raise the voltage across the gap and watch the number of turns fall.', 'other:synchrotron': 'Raise the extraction energy and watch the field and the RF frequency it needs.' };

  // the interlocks, the fault-finding questions and the supporting systems
  const ILK = [
    { id: 'door', name: 'Door and search-and-secure chain', senses: 'Door switch; room search and the emergency stops.', act: 'Prevents the beam from starting; ends it at once if the door opens.', why: 'Nobody may be in the room with the primary beam on: this is the radiation protection interlock, and it is independent of the machine controls.' },
    { id: 'dose', name: 'Dose: channel 1, channel 2, timer', senses: 'Integrated monitor counts against the preset; the back-up timer.', act: 'Ends the beam at the preset (channel 1), at preset plus margin (channel 2) or when the time is up.', why: 'The only thing that stops the delivery at the prescribed dose; the back-ups exist because the dose counter can fail.' },
    { id: 'rate', name: 'Dose rate too high', senses: 'Monitor counts per unit time.', act: 'Ends the beam if the rate exceeds a limit above the set rate.', why: 'A fault in the gun, the RF or the servo can raise the rate many times: the whole preset could be delivered in a second.' },
    { id: 'sym', name: 'Symmetry and flatness', senses: 'Segments of the monitor chamber.', act: 'Ends the beam if the profile changes by more than the limit.', why: 'Catches steering, energy and filter problems that dose counting alone would not see.' },
    { id: 'vac', name: 'Vacuum', senses: 'Ion pump currents and the gauge on the guide and gun.', act: 'Inhibits the high voltage and RF, and ends the beam.', why: 'A poor vacuum causes arcing in the guide and poisons the cathode; without a vacuum there is no beam.' },
    { id: 'water', name: 'Cooling water', senses: 'Flow and temperature at the target, magnet, guide and load.', act: 'Ends the beam when the flow is low or the temperature is high.', why: 'Hundreds of watts of beam power in a small target and kilowatts of RF in the guide have nowhere to go without the water.' },
    { id: 'gas', name: 'Waveguide gas pressure', senses: 'Pressure of the dielectric gas in the waveguide.', act: 'Inhibits the RF if the pressure is low.', why: 'The gas stops arcing in the waveguide; with it gone, a pulse can breakdown inside and destroy the window or the source.' },
    { id: 'target', name: 'Target and foil position, mode', senses: 'Switches on the target, filter and foil carousel against the selected mode.', act: 'Prevents the beam if the parts do not match the mode.', why: 'If the target is not in the beam in X-ray mode, or the foil is not in the beam in electron mode, the dose rate to the patient could be hundreds of times too high or the beam far too narrow.' },
    { id: 'energy', name: 'Bending magnet current (energy)', senses: 'Magnet current against the value for the selected energy.', act: 'Ends the beam if the current is out of tolerance.', why: 'Electrons of the wrong energy miss the target or foil, or the beam is delivered at the wrong energy.' }
  ];
  const SCEN = [
    { q: 'The beam starts and then stops after a few seconds with a Symmetry fault. The profile check shows a 4% left–right difference. The current in the steering coil that corrects left–right shows zero, but the setting is not zero.', o: ['A steering-coil supply has failed, so a steering error reaches the target and tilts the profile.', 'The flattening filter has fallen out of the beam.', 'The cooling water flow is low.', 'The door switch is intermittent.'], a: 0, x: 'A steering error moves the beam on the target and the filter then cuts one side more than the other. A missing filter would give a high, peaked profile; low water flow would trip a water interlock.' },
    { q: 'On every field, the second dose channel reads 12% less than the first, which ends the beam at the preset. The machine otherwise works and the daily output is within 1%.', o: ['The first channel is fine and the second is mis-calibrated or drifting: take it out of use until it is fixed, because the back-up margin is now wrong.', 'Nothing is wrong, since the beam ends at the right dose.', 'The beam energy is too high.', 'The vacuum is poor.'], a: 0, x: 'The channels are independent, so a disagreement means one has drifted. The beam still ends correctly, but the second channel is the safeguard and its margin can no longer be trusted: stop clinical use until it is checked.' },
    { q: 'The daily output check on a warm day gives 1.4% more dose per MU than yesterday. The room is 4 K warmer, the pressure has not changed, and nothing else has changed. The monitor chamber is of the vented type.', o: ['The vented chamber has fewer air molecules per cm³ when warm, so it counts fewer MU for the same dose: dose per MU rises.', 'The gun current is too high.', 'The guide has lost vacuum.', 'The sealed chamber has leaked.'], a: 0, x: 'The air density falls by about 4/293, or 1.4%, so the charge per dose falls by the same amount and the dose per MU rises. A sealed-chamber leak is possible but the facts point to temperature; a k_TP correction (or a sealed chamber) removes it.' },
    { q: 'After a night off, the beam trips with a Waveguide pressure fault a few seconds after start. The gas pressure gauge reads 20 kPa lower than the day before, and a hissing is heard near the circulator.', o: ['A leak in the gas system or a window: stop and find the leak before running.', 'The target is out of position.', 'The monitor chamber is miscalibrated.', 'The bending magnet current is out of tolerance.'], a: 0, x: 'The dielectric gas holds off breakdown of the high-field RF in the waveguide; with less gas an arc can damage the window and the source. The interlock is doing its job: do not defeat it.' },
    { q: 'In X-ray mode the beam will not start. The console shows a Target interlock and the carousel display shows the target between two positions.', o: ['The target carriage has stuck: the beam is inhibited because with no target a low-energy electron beam would reach the flattening filter and head at X-ray current.', 'The vacuum is too good.', 'The water flow is too high.', 'The dose rate servo has failed.'], a: 0, x: 'The mode interlock compares the target, filter and foil positions with the selected mode. In X-ray mode without the target, the electron beam, at X-ray current, would hit the head directly. This is one of the most critical interlocks.' },
    { q: 'Through the day the dose rate sags slowly and recovers when the machine rests. The frequency-control tuner is at its end stop and the guide cooling water has been 3 K warmer than usual since the morning.', o: ['The guide has warmed and its resonance has moved beyond the range of the automatic frequency control, so the source is off tune.', 'The target is too thick.', 'The door chain is open.', 'The sealed chamber has gained gas.'], a: 0, x: 'About 50 kHz per kelvin at 3 GHz: 3 K is 150 kHz, a good part of the resonance width (f/Q, about 500 kHz at Q = 6000). A tuner at the end of its range cannot follow, so the field and dose rate fall. Cool the water back to its set point and check the chiller.' }
  ];
  // the right answer has a place of its own in each question, always the same one, and not always the first
  [1, 3, 0, 2, 3, 1].forEach((k, i) => { const s = SCEN[i]; s.o.splice(k, 0, s.o.shift()); s.a = k; });
  const SYS = [
    { id: 'vacuum', name: 'Vacuum', purpose: 'Electrons must travel from the gun to the target without hitting gas molecules, and the cathode and the RF cavities must not be poisoned or arc. The gun, the guide and the bending magnet are one sealed, evacuated system, kept at a very high vacuum by ion pumps (no moving parts, and the pump current is also a vacuum gauge).',
      values: ['Ion pumps run all the time, even when the machine is off, so that the guide stays clean.', 'A current rise means a leak or outgassing: the pump current is the first check.'],
      fail: 'A leak or outgassing shows as a rising pump current, then as RF arcing, unstable dose rate and a vacuum interlock. A cathode exposed to air is damaged and the gun emission falls.' },
    { id: 'cooling', name: 'Cooling water and temperature stability', purpose: 'The mean RF power (kilowatts) and the beam power in the target (hundreds of watts) become heat. A closed water circuit with a chiller takes it away and holds the guide at a fixed temperature, because the guide is a resonator and its frequency moves with temperature.',
      values: ['The guide resonance moves by about 50 kHz per kelvin at 3 GHz; the width of the resonance is a few hundred kilohertz, so the temperature must be held within a fraction of a degree (typical).', 'Separate loops usually serve the guide, the target and the bending magnet, the RF load and the source.'],
      fail: 'A warm guide detunes it: AFC works near its end stop, dose rate and energy drift, particularly after a change of dose rate. No flow to the target is an emergency: it can melt in seconds.' },
    { id: 'gas', name: 'Dielectric gas in the waveguide', purpose: 'The waveguide from the source to the guide carries megawatts: the electric field is close to the breakdown field of air. It is filled with an insulating gas under pressure (sulphur hexafluoride or dry nitrogen), which raises the breakdown strength and keeps out moisture. A ceramic window separates the gas from the evacuated guide.',
      values: ['Pressure is above atmospheric, a bar or two (typical), and monitored.', 'The gas is dry; moisture or dirt in the guide lowers the breakdown strength.'],
      fail: 'A leak or a damp or dirty gas gives arcs in the waveguide, a reflected pulse and a damaged window or source. The pressure interlock inhibits the RF before it happens.' },
    { id: 'circ', name: 'Circulator and water load', purpose: 'The guide reflects power back during the fill time and when it is badly tuned; reflected power would damage the source and pull a magnetron off frequency. A ferrite circulator passes forward power on to the guide and sends reflected power round to a water-cooled load.',
      values: ['A three-port ferrite device biased by magnets; it has a small loss of the forward power.', 'The load is a water-cooled absorber; its outlet temperature and the reflected power are monitored.'],
      fail: 'A circulator fault or a hot load shows as high reflected power, frequency pulling and arcing in the source; the dose rate is unstable, and the source is damaged if the problem continues.' }
  ];

  // ====================================================================================================
  // The pages without a model. They are drawn with the pen and the parts of accel.js (BL.accelKit).
  // ====================================================================================================
  const TWO_PI = 2 * Math.PI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), UI = () => BL.ui;

  // short names of the interlocks for the picture
  const ILK_SHORT = { door: 'Door', dose: 'Dose', rate: 'Dose rate', sym: 'Symmetry', vac: 'Vacuum', water: 'Water', gas: 'Gas', target: 'Target', energy: 'Magnet' };

  function ilkPage(ctx) {
    const { picture, button, C, P, note } = BL.accelKit, st = ctx.st, faults = {}, exBox = h('div', { class: 'stack' }), score = [0, 0]; let last = null;
    const open = () => ILK.filter(i => faults[i.id]);
    // the chain drawn as contacts in series: the beam needs every one of them closed
    const cv = picture(ctx, 'chain', 'The interlock chain: nine contacts in series, from the supply to the beam', (p, w, H, t) => {
      const lh = p.lh, n = 10, cols = clamp(Math.floor((w - 16) / (p.tw('Symmetry') + 40)), 2, 5), rows = Math.ceil(n / cols), bw = (w - 16 - (cols - 1) * 14) / cols, rowH = (H - 8) / rows, bh = clamp(rowH - 16, lh * 2.8, 96), G = p.grid(cols, 8, 6 + (rowH - 20 - bh) / 2, w - 16, bw, bh, rowH), first = ILK.findIndex(i => faults[i.id]), end = first < 0 ? n - 1 : first;
      for (let i = 0; i < n - 1; i++) { const L = G.link(i), on = i < end; p.line(L, on ? C('screen-good') : C('screen-line'), 2); if (on) { const q = p.along(L, (t * 0.8 + i * 0.3) % 1); p.dot(q[0], q[1], 3, C('screen-good')); } }
      ILK.forEach((k, i) => {
        const q = G.at(i), off = !!faults[k.id], col = off ? C('screen-bad') : C('screen-good'), y = q[1] + bh / 2, a = q[0] + bw * 0.3, b = q[0] + bw * 0.7;
        p.rect(q[0], q[1], bw, bh, C('screen-2'), 1, off ? C('screen-bad') : C('screen-line'), off ? 2 : 1.2, 5);
        p.line([[q[0], y], [a, y]], col, 2); p.line([[b, y], [q[0] + bw, y]], col, 2); p.line([[a, y], off ? [b - 4, y - bh * 0.28] : [b, y]], col, 3); for (const x of [a, b]) p.dot(x, y, 3.5, col);
        p.text(ILK_SHORT[k.id] + (off ? ': open' : ''), q[0] + bw / 2, q[1] + bh - lh * 0.45, { align: 'center', color: C('screen-ink'), halo: false });
      });
      const q = G.at(n - 1), on = first < 0; p.rect(q[0], q[1], bw, bh, C('screen-2'), 1, on ? C('lamp') : C('screen-line'), 1.6, 5); p.ring(q[0] + bw / 2, q[1] + bh * 0.38, Math.min(12, bh * 0.2), on ? C('lamp') : C('lamp-off'), 2, on ? C('lamp') : C('screen')); p.text(on ? 'Beam ready' : 'Beam off', q[0] + bw / 2, q[1] + bh - lh * 0.45, { align: 'center', color: C('screen-ink'), halo: false });
    }, () => { const o = open(); return o.length ? 'Open: ' + o.map(i => ILK_SHORT[i.id]).join(', ') + '. The beam is off.' : 'All nine contacts are closed. The beam is allowed.'; });
    const btns = ILK.map(i => { const b = button('accel-ilk-' + i.id, i.name, () => { faults[i.id] = !faults[i.id]; last = faults[i.id] ? i : open()[0] || null; board(); }, { pressed: false }); b.i = i; return b; });
    const tbl = UI().table({ id: 'accel-ilk-table', caption: 'The interlocks: what each senses and does', stack: true, columns: [{ key: 'name', label: 'Interlock', rowHeader: true }, { key: 'senses', label: 'What it senses', wide: true }, { key: 'act', label: 'What it does', wide: true }, { key: 'state', label: 'State' }], rows: [] });
    function board() {
      const o = open();
      for (const b of btns) { const on = !!faults[b.i.id]; b.setPressed(on); b.setLabel(b.i.name + (on ? ' (fault)' : '')); b.classList.toggle('danger', on); }
      tbl.setRows(ILK.map(i => ({ key: i.id, name: i.name, senses: i.senses, act: i.act, state: faults[i.id] ? { text: 'Open', state: 'off', word: 'Fault' } : 'Closed' })));
      ctx.tiles([['Beam', o.length ? 'Off' : 'Ready', '', o.length ? 'BEAM OFF: ' + o.length + ' interlock' + (o.length > 1 ? 's' : '') + ' open' : 'READY: beam on allowed'], ['Interlocks open', String(o.length), 'of ' + ILK.length], ['Fault-finding score', String(score[0]), 'of ' + score[1]]]);
      const sub = ctx.wb.tiles.querySelector('.ui-tile-sub'); if (sub) sub.id = 'accel-ilk-state';
      ctx.words(last ? last.name + ': ' + last.why : 'Inject a fault to see what is lost.');
      ctx.redraw();
    }
    let sc = typeof st.sc === 'number' ? st.sc : 0;
    function drawEx(go) {
      BL.clear(exBox); const s = SCEN[sc % SCEN.length], fb = h('div', { id: 'accel-ex-fb' }), q = h('p', { class: 'prose', id: 'accel-ex-q', tabindex: '-1', text: s.q }); let done = false;
      exBox.appendChild(h('p', { class: 'small dim', text: 'Fault ' + (sc % SCEN.length + 1) + ' of ' + SCEN.length })); exBox.appendChild(q);
      const opts = s.o.map((o, k) => button('accel-ex-' + k, String.fromCharCode(65 + k) + '. ' + o, () => {
        if (done) return; done = true; score[1]++; if (k === s.a) score[0]++;
        opts.forEach((b, j) => { if (j !== k) b.setAttribute('aria-disabled', 'true'); if (j === s.a || j === k) b.appendChild(h('span', { class: 'chip ' + (j === s.a ? 'good' : 'bad'), text: j !== k ? 'Correct answer' : j === s.a ? 'Your answer: correct' : 'Your answer' })); }); board();
        const head = k === s.a ? 'Right. ' : 'Not the best answer. The best is ' + String.fromCharCode(65 + s.a) + '. ', sum = 'Score so far: ' + score[0] + ' of ' + score[1];
        fb.appendChild(UI().callout(k === s.a ? 'note' : 'warn', [h('p', null, h('b', { text: head }), s.x), h('p', { class: 'small dim', text: sum })])); UI().announce(head + s.x + ' ' + sum + '.');
      }, { class: 'accel-opt' }));
      for (const b of opts) exBox.appendChild(b);
      exBox.appendChild(fb); exBox.appendChild(h('div', { class: 'row' }, button('accel-ex-next', 'Next fault', () => { sc++; st.sc = sc % SCEN.length; ctx.save(); drawEx(true); })));
      if (go) q.focus({ preventScroll: true });
    }
    ctx.dock('Inject a fault', [h('div', { class: 'accel-faults' }, btns)]);
    ctx.stage([['chain', 'The interlock chain', cv.el]]);
    ctx.about([['The interlock chain', 'A linac delivers the beam only when every interlock is closed. Each guards one way the machine could harm the patient, the staff or itself, independently of the dose control. The picture shows them as contacts in series; a real machine reads each one separately, so more than one can be open.']]);
    ctx.panel('Fault-finding exercise', [exBox]);
    ctx.panel('What each interlock does', [tbl,
      P('Reading a trip: the console names the interlock, which tells you which sensor saw the problem, not what broke. A Symmetry trip means the profile changed: steering, energy, filter or target could be the cause. Never defeat an interlock to finish a treatment.'),
      note('Limits: generic list; real machines have many more interlocks (gantry and collimator limits, MLC position, couch, imaging arms, emergency stops) and different names and latching.')], true);
    board(); drawEx();
  }

  // the parts a system serves, on a plan of four columns and four rows (two and five where that is too narrow for the names): [name, column, row, column and row on a narrow picture, the systems that serve it]
  const PLAN = [['Water load', 1, 0, 1, 1, 'circ cooling'], ['RF source', 0, 1, 0, 0, 'cooling'], ['Circulator', 1, 1, 0, 1, 'circ'], ['Waveguide', 2, 1, 0, 2, 'gas'], ['Electron gun', 1, 2, 1, 3, 'vacuum'], ['Accelerating guide', 2, 2, 0, 3, 'vacuum cooling'], ['Bending magnet', 3, 2, 0, 4, 'vacuum cooling'], ['Target', 3, 3, 1, 4, 'cooling']];
  function sysPage(ctx) {
    const { picture, C, P, note } = BL.accelKit, st = ctx.st, now = () => SYS.find(s => s.id === st.sel) || SYS[0], det = h('div', { class: 'stack' });
    const cv = picture(ctx, 'systems', 'Plan of the beam line and its RF feed, with the parts that the chosen system serves lit', (p, w, H, t) => {
      const lh = p.lh, top = lh * 1.6, slim = (w - 52) / 4 < p.tw('Accelerating') + 4, nc = slim ? 2 : 4, bw = Math.min(150, (w - 16 - (nc - 1) * 12) / nc), gx = (w - 16 - nc * bw) / (nc - 1), rowH = (H - top - 6) / (slim ? 5 : 4), bh = clamp(rowH - 14, lh * 1.5, 70), k = slim ? 3 : 1, at = q => [8 + q[k] * (bw + gx), top + q[k + 1] * rowH + (rowH - bh) / 2], mid = q => { const a = at(q); return [a[0] + bw / 2, a[1] + bh / 2]; };
      const flow = (i, j, col, back) => { const L = [mid(PLAN[i]), mid(PLAN[j])]; p.line(L, C('screen-dim'), 1.5, back ? [4, 4] : null); for (const f of [0, 0.5]) { const q = p.along(L, (t * 0.4 + f) % 1); p.dot(q[0], q[1], 3, C(col)); } };
      flow(1, 2, 'ss1'); flow(2, 3, 'ss1'); flow(3, 5, 'ss1'); flow(2, 0, 'ss1', true); flow(4, 5, 'lamp'); flow(5, 6, 'lamp'); flow(6, 7, 'lamp');
      for (const q of PLAN) { const a = at(q); p.box(a[0], a[1], bw, bh, q[0], { lit: q[5].split(' ').indexOf(now().id) >= 0 ? 1 : 0, col: C('ss3') }); }
      p.text(now().name, 8, lh, { color: C('screen-ink'), weight: '600' });
    }, () => now().name + ' serves: ' + PLAN.filter(q => q[5].split(' ').indexOf(now().id) >= 0).map(q => q[0].toLowerCase()).join(', ') + '.');
    function draw() {
      const s = now(); BL.clear(det);
      for (const n of [P(s.purpose), h('h4', { text: 'Worth knowing (typical)' }), h('ul', { class: 'prose' }, s.values.map(v => h('li', { text: v }))), UI().callout('warn', s.fail, { title: 'When it goes wrong' })]) det.appendChild(n);
      BL.$('accel-sys-panel-title').textContent = s.name;
      const on = PLAN.filter(q => q[5].split(' ').indexOf(s.id) >= 0).map(q => q[0]);
      ctx.tiles([['Parts served by: ' + s.name, String(on.length), 'of ' + PLAN.length, on.join(', ')]]);
      ctx.redraw();
    }
    ctx.dock('Supporting system', [UI().seg({ id: 'accel-sys', label: 'System', items: SYS.map(s => [s.id, s.name.split(' and ')[0]]), value: st.sel, onChange: v => { st.sel = v; ctx.save(); draw(); } })]);
    ctx.stage([['systems', 'Where it works', cv.el]]);
    ctx.panel(now().name, [det], false, 'accel-sys-panel');
    ctx.panel('Reading the picture', [P('The parts that make the beam possible without being in the beam. Each has a purpose, a typical set-up, and a symptom that tells you it is failing before the interlock does.'),
      P('The picture is a plan, not to scale. The parts that the chosen system serves are lit green. Blue dots are RF power, the dashed line is the power that is reflected, and amber dots are the electron beam.'),
      note('Values are typical and qualitative; the settings of a real machine are in its service documentation.')]);
    draw();
  }

  function morePage(ctx) {
    const { picture, C, P, eq, note } = BL.accelKit;
    const beta = picture(ctx, 'betatron', 'A betatron seen from above: electrons on a fixed circle round a changing magnetic flux', (p, w, H, t) => {
      const lh = p.lh, says = ['magnetic flux rises: the electrons gain energy', 'magnetic flux falls: no electrons in the ring'], rise = Math.sin(t * 1.2) > 0, up = lh * Math.max(...says.map(q => p.wrap(q, w - 12).length)), R = Math.max(30, Math.min(w / 2 - 14, (H - up - 2.4 * lh) / 2)), cx = w / 2, cy = up + lh * 0.5 + R, f = 0.5 - 0.5 * Math.cos(t * 1.2), pts = [[0, 0]]; for (let i = 0; i < 6; i++) pts.push([0.33, i]); for (let i = 0; i < 12; i++) pts.push([0.66, i / 2]);
      p.para(says[rise ? 0 : 1], w / 2, lh, w - 12, { align: 'center', color: C('ss1') }); p.ring(cx, cy, R, C('screen-line'), 1.5, C('screen-2')); for (const q of pts) p.dot(cx + R * 0.86 * q[0] * Math.cos(q[1] * Math.PI / 3), cy + R * 0.86 * q[0] * Math.sin(q[1] * Math.PI / 3), 2 + 3 * f, C('ss1'), 0.9);
      p.ring(cx, cy, R * 0.86, C('screen-dim'), 1.5); if (rise) for (let i = 0; i < 5; i++) { const a = t * 2.4 + i * 0.1; p.dot(cx + R * 0.86 * Math.cos(a), cy + R * 0.86 * Math.sin(a), 4, C('lamp'), 0.9); }
      p.text('orbit of constant radius', cx, cy + R + lh + 4, { align: 'center' });
    }, () => 'Electrons keep to one circle and gain energy while the flux inside it rises; there are none while it falls.');
    const micro = picture(ctx, 'microtron', 'A microtron seen from above: circular orbits of growing size that touch at one RF cavity', (p, w, H, t) => {
      const lh = p.lh, n = 6, R = Math.max(30, Math.min(w / 2 - 34, (H - 3.4 * lh) / 2)), x0 = (w - 2 * R) / 2 + 8, cy = lh * 1.5 + R;
      for (let i = 1; i <= n; i++) p.ring(x0 + R * i / n, cy, R * i / n, C('screen-dim'), 1.2);
      // each orbit takes one RF period longer than the one before: the time in the orbit i is i periods
      let s = (t * 1.6) % (n * (n + 1) / 2), i = 1; while (s > i) { s -= i; i++; }
      const a = Math.PI + TWO_PI * s / i, r = R * i / n; p.dot(x0 + r + r * Math.cos(a), cy + r * Math.sin(a), 5, C('lamp'));
      p.rect(x0 - 8, cy - 14, 16, 28, C('screen-2'), 1, C('ss3'), 1.8, 3); p.text('RF cavity', 6, cy + 18 + lh, { color: C('ss3') });
      p.text('uniform magnetic field', w / 2, lh, { align: 'center', color: C('ss1') }); p.text('each orbit is longer than the one before', w / 2, cy + R + lh + 4, { align: 'center' });
    }, () => 'Six orbits touch at the cavity; the electrons gain energy each time they pass it.');
    ctx.tiles([['Betatron: average field inside the orbit', '2', '×', 'the field at the orbit'], ['Microtron: each orbit longer by', '1', 'RF period', 'or a whole number of them']]);
    ctx.stage([['betatron', 'Betatron', beta.el], ['microtron', 'Microtron', micro.el]]);
    ctx.panel('Betatron', [P('A betatron accelerates electrons with the electric field that a changing magnetic flux induces, like a transformer whose secondary is the beam. The orbit radius stays constant if the average field inside the orbit is twice the field at the orbit (the 2:1 rule). It was used for electron beams and X-rays of some tens of MeV in the early years of megavoltage therapy and has been replaced by the linac.'), eq('B<sub>average inside the orbit</sub> = 2 B<sub>orbit</sub>'), note('Limit: low beam current and a bulky iron core.')]);
    ctx.panel('Microtron', [P('A microtron sends electrons round circular orbits in a uniform field, back through a single RF cavity each turn: the orbits are circles that touch at the cavity, and each orbit takes exactly one (or a whole number of) RF periods longer than the one before, so the electrons stay in phase. It gives a narrow energy spread and a high-quality beam, and was used in some electron-beam and intra-operative machines.'), eq('ΔT<sub>orbit</sub> = 2π ΔE / (e B c<sup>2</sup>) = n / f<sub>RF</sub>'), note('Limit: the number of orbits is limited by the size of the magnet; the energy gain per turn is fixed by the field and the frequency.')]);
    ctx.panel('Reading the pictures', [P('Both pictures are sketches of the principle, not to scale. A betatron accelerates only while the flux rises, so its picture shows electrons only then.'), note('Protons at therapy energies are covered in the particle sections of this program.')]);
  }

  BL.accelW3 = { pages: { interlocks: ilkPage, systems: sysPage, more: morePage }, ILK: ILK, SCEN: SCEN, SYS: SYS, pulses: missionPulses, guide: missionGuide, bunch: missionBunch, sym: missionSym, TRYLINE: TRYLINE,
    predFff: () => S2.predictNow({ id: 'accel-predict-fff', prompt: 'The reference set-up gives 600 MU per minute with the flattening filter in, and the filter passes 40% of the beam on the axis. Predict the dose rate with the filter out, in MU per minute.', unit: 'MU/min', tolerance: 0.1, relative: true }, () => A().pulseModel(Object.assign({}, A().pulseRefParams, { fff: true })).muPerMin),
    predLen: () => S2.predictNow({ id: 'accel-predict-len', prompt: 'A standing-wave guide has a shunt impedance of 100 MΩ/m and is fed 3 MW. Predict the length it needs to give a 10 MeV gain with no beam, in metres.', unit: 'm', tolerance: 0.15, relative: true }, () => A().lengthFor(10, 100, 3, 'sw')) };
})();
