/* Beamline Lab, accelerator physics: missions, predictions and the first line to try on each page (wave 3).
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

  BL.accelW3 = { pulses: missionPulses, guide: missionGuide, bunch: missionBunch, sym: missionSym, TRYLINE: TRYLINE,
    predFff: () => S2.predictNow({ id: 'accel-predict-fff', prompt: 'The reference set-up gives 600 MU per minute with the flattening filter in, and the filter passes 40% of the beam on the axis. Predict the dose rate with the filter out, in MU per minute.', unit: 'MU/min', tolerance: 0.1, relative: true }, () => A().pulseModel(Object.assign({}, A().pulseRefParams, { fff: true })).muPerMin),
    predLen: () => S2.predictNow({ id: 'accel-predict-len', prompt: 'A standing-wave guide has a shunt impedance of 100 MΩ/m and is fed 3 MW. Predict the length it needs to give a 10 MeV gain with no beam, in metres.', unit: 'm', tolerance: 0.15, relative: true }, () => A().lengthFor(10, 100, 3, 'sw')) };
})();
