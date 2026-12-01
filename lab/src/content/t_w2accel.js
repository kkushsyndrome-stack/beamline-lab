/* Beamline Lab tutorials, wave 2: three short practicals on the rebuilt accelerator physics page (#accel). Every numeric answer is
   reproduced through BL.accel's own functions by tools/t_w2accel.mjs. The values are typical teaching values, not those of any machine. */
(function () {
  'use strict';
  const BL = window.BL;
  const A = BL.addTutorial;

  A({ id: 'w2accradius', title: 'How big is the bending magnet? Radius, field and energy', area: 'machines', level: 1, minutes: 20,
    summary: 'Use the radius of an electron orbit in a magnetic field to see why a bending magnet is small, why its current selects the energy, and what it costs to bend a higher energy.',
    modules: ['linacprinciples'], needs: 'That a magnetic field bends a moving charge. The relation is given in the first step.',
    steps: [
      { h: 'The relation', go: ['accel-bending', 'Open the bending magnets'],
        body: '<p>A relativistic electron of kinetic energy T has momentum p, with pc = √(T² + 2T·m<sub>e</sub>c²) in MeV. In a field B it moves on a circle of radius r = pc ÷ (299.8 × B), with r in metres, pc in MeV and B in tesla. Open the page, choose a 270° magnet and watch the orbit in the picture. The rail shows the energy and the field; the readouts give the radius.</p>',
        ask: [{ q: 'What is the radius of the orbit of a 6 MeV electron in a field of 0.5 T?', ans: 4.33, tol: 0.03, unit: 'cm', why: '<p>pc = √(36 + 2 × 6 × 0.511) = 6.50 MeV. r = 6.50 ÷ (299.8 × 0.5) = 0.0433 m, which is 4.33 cm.</p>' }] },
      { h: 'A higher energy in the same field', go: ['accel-bending', 'Back to the bending magnets'],
        body: '<p>Keep the field at 0.5 T and raise the electron energy to 18 MeV. Above a few MeV the momentum is almost proportional to the energy.</p>',
        ask: [{ q: 'What is the radius for an 18 MeV electron in 0.5 T?', ans: 12.34, tol: 0.1, unit: 'cm', why: '<p>pc = 18.50 MeV, so r = 18.50 ÷ (299.8 × 0.5) = 0.1234 m. Nearly three times the 6 MeV orbit, for three times the energy.</p>' },
          { q: 'What field keeps the 18 MeV orbit at the 6 MeV radius of 4.33 cm?', ans: 1.425, tol: 0.015, unit: 'T', why: '<p>B = pc ÷ (299.8 × r) = 18.50 ÷ (299.8 × 0.0433) = 1.43 T. The magnet current selects the energy that gets round the bend, which is why a wrong current looks like an energy error.</p>' }] },
      { h: 'Think', body: '<p>Why is the bending magnet of a high-energy machine heavier than that of a low-energy one, even though the orbit can be kept the same size?</p>',
        ask: { q: 'Answer in two or three sentences.', model: '<p>To hold the same radius the field must rise in proportion to the momentum, so an 18 MeV magnet needs about three times the field of a 6 MeV one. That means more ampere-turns and more iron, more power and cooling, and iron that nears saturation, which also limits how well the field can be shaped across the gap. The orbit is small either way; the cost is in the field.</p>' } }],
    wrap: '<p>Take-away: r = pc ÷ (299.8 B). The orbit of a megavoltage electron is a few centimetres, and the magnet current sets which energy gets through. For how named machines bend the beam (a 270° achromat, a slalom, or no bend at all) see <a href="#machines-bending">Treatment machines</a>.</p>',
    refs: [['podgorsak', 'Chapter 5']] });

  A({ id: 'w2acclength', title: 'Travelling wave or standing wave: how long must the guide be?', area: 'machines', level: 2, minutes: 25,
    summary: 'Compare the length of a travelling-wave and a standing-wave accelerating guide that give the same energy from the same RF power, and see why compact machines use standing waves.',
    modules: ['linacprinciples'], needs: 'The idea of shunt impedance per unit length (how much voltage a metre of guide gives for a given power).',
    steps: [
      { h: 'The two structures', go: ['accel-waveguide', 'Open the waveguide page'],
        body: '<p>For a standing-wave guide of length L the energy gain is V = √(r P L), with r the shunt impedance per metre and P the RF power. A constant-impedance travelling-wave guide gives the same expression times a factor that depends on its attenuation, at best 0.90 (at an attenuation of 1.26 nepers). Rearranged, the length for a gain V is V² ÷ (r P) for a standing wave and V² ÷ (r P × factor²) for a travelling wave. Typical values on this page: r = 70 MΩ/m for the standing wave, 40 MΩ/m for the travelling wave, and 2 MW of RF power.</p>',
        ask: [{ q: 'How long must a standing-wave guide be for a gain of 6 MeV?', ans: 25.7, tol: 0.3, unit: 'cm', why: '<p>L = 6² ÷ (70 × 2) = 0.257 m.</p>' },
          { q: 'How long must a travelling-wave guide (attenuation 1.26 Np, factor 0.9025) be for the same gain?', ans: 55.2, tol: 0.6, unit: 'cm', why: '<p>L = 36 ÷ (40 × 2 × 0.9025²) = 0.552 m.</p>' }] },
      { h: 'The ratio', body: '<p>Divide the travelling-wave length by the standing-wave length.</p>',
        ask: [{ q: 'What is the ratio of the lengths?', ans: 2.15, tol: 0.03, unit: '', why: '<p>0.552 ÷ 0.257 = 2.15. Most of it comes from the higher shunt impedance of the standing-wave structure, not from the wave type alone.</p>' }] },
      { h: 'Think', body: '<p>Why does a shorter guide matter for a machine that does not need a bending magnet?</p>',
        ask: { q: 'Answer in two or three sentences.', model: '<p>A guide short enough to stand vertically in the gantry can point straight at the patient, so the beam needs no bend: the machine is lighter and has fewer parts to adjust. The price is a lower beam energy or a higher RF power for the same energy, and a standing-wave guide is more sensitive to frequency and temperature. Machines with a long horizontal guide fit the bend in the stand instead.</p>' } }],
    wrap: '<p>Take-away: for the same energy and power the standing-wave guide is about half the length here. The shunt impedances are typical values chosen for this page, not those of any product.</p>',
    refs: [['podgorsak', 'Chapter 5']] });

  A({ id: 'w2accafc', title: 'A warm guide and the automatic frequency control', area: 'machines', level: 2, minutes: 25,
    summary: 'Work out how far the resonant frequency of the guide falls when it warms, how much RF power is then accepted, and watch the frequency control restore it.',
    modules: ['linacprinciples'], needs: 'That a resonant cavity accepts power only close to its resonant frequency.',
    steps: [
      { h: 'Copper expands', go: ['accel-rfsources', 'Open the RF sources page'],
        body: '<p>The guide is made of copper, which expands by 16.5 × 10⁻⁶ per kelvin. A cavity that grows by a fraction x resonates at a frequency lower by the same fraction. The RF source runs at 2998 MHz and the guide is tuned to it when cold. On the page, set the guide to warm by 4 °C with the frequency control off, a Q of 6000 and no pulling of the source.</p>',
        ask: [{ q: 'By how much does the resonant frequency fall when the guide warms by 4 °C?', ans: 198, tol: 3, unit: 'kHz', why: '<p>2998 MHz × 16.5 × 10⁻⁶ × 4 = 0.198 MHz = 198 kHz.</p>' }] },
      { h: 'How much power is accepted', go: ['accel-rfsources', 'Back to the RF sources page'],
        body: '<p>The power response of a resonator of quality factor Q detuned by Δf is 1 ÷ (1 + (2QΔf ÷ f<sub>0</sub>)²).</p>',
        ask: [{ q: 'What share of the RF power does the guide accept at Q = 6000 after the 4 °C rise?', ans: 61.5, tol: 1, unit: '%', why: '<p>2 × 6000 × 198 kHz ÷ 2998 MHz = 0.79, so the response is 1 ÷ (1 + 0.63) = 0.61. Nearly 40% of the power is lost to a change of four degrees, which is why the guide temperature is regulated and a frequency control is needed.</p>' }] },
      { h: 'Switch the control on', body: '<p>Turn the automatic frequency control on and watch the plot of power against time.</p>',
        ask: { q: 'Describe what the control does and what it measures.', model: '<p>It measures the detuning between source and guide (from the reflected power or the phase of the RF at the guide) and moves the frequency of the source, or of a tuning plunger, until the detuning is back near zero. The accepted power returns to nearly its full value, within a settling time that depends on the controller gain. Without it, the energy and dose per pulse would drift as the guide warms.</p>' } }],
    wrap: '<p>Take-away: a few degrees detune a high-Q guide enough to lose a large share of the power. The expansion coefficient is a typical handbook value for copper.</p>',
    refs: [['podgorsak', 'Chapter 5']] });
})();
