/* Beamline Lab linac explorer: a generic isocentric linear accelerator, part by part, and its treatment head
 * run on the bench. The machine drawn is a teaching composite, not any manufacturer's design. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, S2 = BL.s2;
  const NS = 'http://www.w3.org/2000/svg';
  function S(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k of Object.keys(attrs)) { if (attrs[k] === null || attrs[k] === undefined) continue; if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); }
    const add = c => { if (Array.isArray(c)) c.forEach(add); else if (c) e.appendChild(c); };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    return e;
  }
  const BODY_UNUSED = 0, BODY = 'fill:var(--well);stroke:var(--line-2);stroke-width:1.2', COPPER = 'fill:var(--tint);stroke:var(--ink-2);stroke-width:1.2',
    THIN = 'fill:none;stroke:var(--ink-3);stroke-width:1', LBL = 'font-size:12.5px', EL = 'var(--s1)', PH = 'var(--s2)', RF = 'var(--s3)';

  // Hardware has soft gradients (the gradient ids are per figure, so a hidden figure never breaks the other one).
  let GP = 'lx0-';
  const mt = () => 'fill:url(#' + GP + 'metal);stroke:var(--ink-2);stroke-width:1.2', hv = () => 'fill:url(#' + GP + 'heavy);stroke:var(--ink);stroke-width:1.2', cu = () => 'fill:url(#' + GP + 'cu);stroke:var(--ink-2);stroke-width:1.2';
  function grad(id, a, ao, b, bo) { return S('linearGradient', { id: GP + id, x1: 0, y1: 0, x2: 0, y2: 1 }, S('stop', { offset: '0', style: 'stop-color:' + a + ';stop-opacity:' + ao }), S('stop', { offset: '1', style: 'stop-color:' + b + ';stop-opacity:' + bo })); }
  function defs(beamColor) {
    return S('defs', null, grad('metal', 'var(--surface)', 1, 'var(--line-2)', 1), grad('heavy', 'var(--ink-3)', 1, 'var(--ink)', 0.9), grad('cu', 'var(--tint)', 1, 'var(--accent)', 0.45),
      S('linearGradient', { id: GP + 'beam', x1: 0, y1: 0, x2: 0, y2: 1 }, S('stop', { offset: '0', style: 'stop-color:' + beamColor + ';stop-opacity:.5' }), S('stop', { offset: '1', style: 'stop-color:' + beamColor + ';stop-opacity:.1' })));
  }

  // ---------- what each part is and does ----------
  const PARTS = {
    modulator: { name: 'Modulator', stage: 0,
      what: 'A power supply that charges a pulse-forming network (a chain of capacitors and inductors) and discharges it through a fast switch, a thyratron tube or a solid-state stack, into a pulse transformer.',
      does: 'Makes flat-topped high-voltage pulses a few microseconds long, a few hundred times a second, and sends them to the RF source and the gun together. Everything downstream is pulsed because of it.',
      numbers: ['Pulse length about 4 to 6 μs', 'Repetition rate of the order of 100 to 400 pulses per second', 'Duty cycle about 0.001: the beam is off 99.9% of the time'],
      fails: 'Missed or weak pulses lower the dose rate. Changing the pulse repetition rate is one way the dose rate is set.' },
    rfsource: { name: 'RF source: magnetron or klystron', stage: 1,
      what: 'A magnetron is an oscillator: it generates the microwaves itself. A klystron is an amplifier: a low-power RF driver sets the frequency and the klystron raises the power.',
      does: 'Supplies megawatts of microwave power for the few microseconds of each pulse. Magnetrons are compact and suit lower energies; klystrons give more peak power and sit in the stand.',
      numbers: ['Frequency about 3 GHz (S band; 2856 MHz is the commonest), wavelength about 10 cm', 'Peak power a few megawatts; mean power a few kilowatts'],
      fails: 'If the frequency drifts off the resonance of the accelerating guide, less power gets in and the beam energy falls. An automatic frequency control (AFC) loop keeps them matched.' },
    rfguide: { name: 'Transmission waveguide and circulator', stage: 1,
      what: 'A rectangular metal pipe filled with an insulating gas under pressure carries the microwaves to the accelerating guide. A ceramic window separates the gas from the vacuum.',
      does: 'The circulator is a one-way valve: power reflected from the accelerating guide is steered into a water load and cannot return to the RF source, which it would destabilise or damage.',
      numbers: ['Insulating gas: sulfur hexafluoride, to prevent arcing at megawatt power'],
      fails: 'Loss of gas pressure allows arcing and trips an interlock.' },
    gun: { name: 'Electron gun', stage: 2,
      what: 'A heated cathode that emits electrons (thermionic emission) and an anode with a hole in it. A diode gun is pulsed by the modulator; a triode gun adds a control grid.',
      does: 'Injects a pulse of electrons with tens of keV into the first cavity of the guide. The grid of a triode gun can switch the beam on and off from one pulse to the next, which gives fine control of dose.',
      numbers: ['Injection energy: tens of keV', 'Gun current sets the beam current, and through beam loading it also changes the beam energy'],
      fails: 'An ageing cathode emits less: lower dose rate, and because the guide is less loaded a slightly higher energy.' },
    guide: { name: 'Accelerating waveguide', stage: 3,
      what: 'A row of copper cavities under high vacuum. The microwaves set up an electric field along the axis that reverses three billion times a second.',
      does: 'The first cavities gather the electrons into bunches and bring them close to the speed of light (at 1 MeV they already travel at 0.94 c). Each bunch then rides the field and gains energy in every cavity. In a travelling-wave guide the wave moves along with the bunches and what is left is absorbed at the far end. In a standing-wave guide the wave is reflected at both ends; every second cavity then carries no field and can be moved off the axis as a side-coupling cavity, which halves the length.',
      numbers: ['About 30 cm long for 6 MV in a standing-wave guide, to more than a metre for the highest energies', 'Water cooling holds the temperature, and so the size and resonant frequency, of the cavities'],
      fails: 'A vacuum leak, a temperature drift or the wrong RF power all change the energy of the beam, which shows up first as a change in flatness.' },
    bend: { name: 'Bending magnet', stage: 4,
      what: 'An electromagnet that turns the beam from the horizontal guide down towards the patient. Short low-energy guides can point straight at the patient and need none.',
      does: 'A 270° achromatic magnet sends electrons of slightly different energies round loops of different size and brings them back to the same point, heading the same way, so the focal spot stays small. A plain 90° magnet would fan the energies out. Slits inside the magnet pass only a narrow band of energies. A slalom (112.5°) system does the same job in less height.',
      numbers: ['Radius of the orbit: r [cm] = p [MeV/c] ÷ (3 × B [T]); a 10 MeV electron in 1 T turns on about 3.5 cm', 'The magnet current selects the energy that gets through'],
      fails: 'A wrong magnet current steers the beam off the target centre or selects the wrong energy: an asymmetric or badly flattened field, and less dose rate.' },
    target: { name: 'X-ray target', stage: 5,
      what: 'A small block of dense metal with a high atomic number, cooled by water, in the path of the electron beam. It is a transmission target: the useful X-rays come out of the far side.',
      does: 'Electrons slowing down in the target emit bremsstrahlung. Only a small part of their energy leaves as X-rays in the direction of the patient; the rest is heat. At megavoltage energies the X-rays are thrown strongly forward, and their spectrum runs from zero up to the electron energy with a mean of roughly a third of it. For electron treatments the target moves out of the way.',
      numbers: ['“6 MV” means the electrons reach about 6 MeV; the mean photon energy is nearer 2 MeV', 'Focal spot a few millimetres across'],
      fails: 'A beam that misses the centre of the target and filter gives a tilted, asymmetric field.' },
    primary: { name: 'Primary collimator', stage: 6,
      what: 'A thick block of tungsten with a conical hole, directly below the target.',
      does: 'Lets through a cone wide enough for the largest field and absorbs the rest. With the head shielding it holds leakage to 0.1% of the useful beam at 1 m.',
      numbers: ['Defines the largest (circular) field, about 50 cm across at the isocentre'], fails: '' },
    filter: { name: 'Flattening filter, or scattering foils', stage: 6,
      what: 'For X-rays: a cone of metal, thickest on the axis, one for each energy on a carousel. For electrons: a thin scattering foil of high atomic number, followed by a shaped second foil.',
      does: 'The raw X-ray beam is far more intense on the axis than off it. The filter absorbs most where the beam is strongest, leaving a flat profile at the reference depth. The price: the dose rate on the axis falls several-fold, the beam on the axis is hardened while the edges stay softer, the profile at shallow depth has “horns”, and the filter becomes the main source of scattered radiation in the head. Machines can also run with the filter removed (flattening-filter-free): several times the dose rate, a softer beam, a peaked profile and less head scatter. For electrons the foils spread the pencil beam into a wide flat field with as little bremsstrahlung as possible.',
      numbers: ['Flatness is specified at depth, usually 10 cm, so shallow profiles are over-flattened', 'A filter-free 6 MV beam has a lower dose at 10 cm (about 64%) than the flattened beam (about 67%)'],
      fails: 'The wrong filter for the energy, or a beam off its centre, gives a field that is neither flat nor symmetric.' },
    chamber: { name: 'Monitor ionisation chambers', stage: 7,
      what: 'Two independent flat transmission chambers that the whole beam passes through, with their electrodes divided into segments.',
      does: 'The first channel counts monitor units and ends the exposure; the second is a back-up that ends it if the first fails; a timer backs up both. Comparing the segments gives flatness and symmetry signals, which feed back to the steering coils and bending magnet. The chambers are sealed, or corrected for temperature and pressure, so their response does not follow the weather.',
      numbers: ['1 monitor unit is set to 1 cGy under the clinic’s reference conditions', 'Two channels, plus a timer'],
      fails: 'A leaking sealed chamber makes the dose per monitor unit drift with temperature and pressure.' },
    mirror: { name: 'Mirror and field light', stage: 7,
      what: 'A thin mirror in the beam and a lamp to one side, placed so that the lamp appears to sit at the X-ray source.',
      does: 'Projects a light field through the same collimators as the radiation, so the field edge can be seen on the skin, together with a cross-hair and a distance scale.',
      numbers: ['Light and radiation fields are checked to agree within about 2 mm'], fails: 'A displaced mirror or lamp moves the light field, not the radiation: the set-up looks right and is wrong.' },
    jaws: { name: 'Jaws', stage: 8,
      what: 'Two pairs of thick tungsten or lead blocks, one pair above the other, moving at right angles.',
      does: 'Set rectangular fields up to about 40 × 40 cm² at the isocentre. Each jaw can move alone (asymmetric fields), and a jaw swept across the field during the exposure makes a wedge-shaped dose distribution with no physical wedge.',
      numbers: ['Transmission of the order of 1% or less'], fails: '' },
    mlc: { name: 'Multileaf collimator', stage: 8,
      what: 'Two banks of narrow tungsten leaves, each leaf driven by its own motor.',
      does: 'Shapes the field to the target and, by moving during the exposure, modulates the intensity. Leaves overlap with a tongue and groove to limit leakage between them, which leaves narrow under-dosed strips when fields abut along a leaf side. Leaves that travel in a straight line have rounded ends, so the penumbra changes little across the field.',
      numbers: ['Leaf width 2.5 to 10 mm projected to the isocentre', 'Transmission through a leaf about 1 to 2%; a little more between leaves'], fails: 'A leaf out of position by a millimetre changes the dose of a narrow modulated segment by several percent.' },
    applicator: { name: 'Electron applicator', stage: 8,
      what: 'A set of trimmer plates fixed below the head, ending a few centimetres from the skin, with a cut-out to shape the field.',
      does: 'Electrons scatter in air, so a field shaped only by the jaws would have a wide blurred edge by the time it reached the patient. The applicator collimates close to the skin.',
      numbers: ['Typically ends 5 cm above the isocentre plane'], fails: '' },
    patient: { name: 'Isocentre', stage: 9,
      what: 'The point where the axes of rotation of the gantry, the collimator and the couch meet.',
      does: 'A target placed there stays in the beam from every gantry angle. Dose is specified here or at a stated depth, and the beam is calibrated so that a monitor unit means a known dose at a reference point.',
      numbers: ['100 cm from the source in most machines'], fails: '' },
  };
  const STAGES = ['Pulse', 'Microwaves', 'Injection', 'Acceleration', 'Bending', 'X-rays', 'Shaping the fluence', 'Monitoring', 'Collimation', 'Isocentre'];
  const BEAMS = { x: [['mv6', '6 MV'], ['mv10', '10 MV'], ['mv15', '15 MV'], ['mv18', '18 MV']], e: [['6', '6 MeV'], ['9', '9 MeV'], ['12', '12 MeV'], ['18', '18 MeV']] };
  const TYPICAL = { mv6: ['1.5 cm', '67%'], mv10: ['2.5 cm', '74%'], mv15: ['about 3 cm', 'about 77%'], mv18: ['3.5 cm', '80%'] };
  const ETYP = { 6: ['1.7', '2.2', '2.9', '81'], 9: ['2.7', '3.5', '4.4', '85'], 12: ['3.7', '4.8', '6.0', '90'], 18: ['5.5', '7.3', '9.1', '96'] };

  // ---------- figure 1: the whole machine ----------
  function part(id, kids) { const g = S('g', { class: 'part', 'data-part': id, tabindex: '0', role: 'button', 'aria-label': PARTS[id].name }, kids); return g; }
  // a piece that lights up with its part and takes a click, but is no button of its own (too small, or in the way of others)
  const quiet = (id, kids) => S('g', { class: 'part', 'data-part': id, 'aria-hidden': 'true' }, kids);
  const HEAD = ['target', 'primary', 'filter', 'chamber', 'mirror', 'jaws', 'mlc', 'applicator'];
  let FS = 12.5;                          // label size, in the units of the figure being drawn
  function label(x, y, text, anchor) { return S('text', { x: x, y: y, style: 'font-size:' + FS + 'px', 'text-anchor': anchor || 'start', text: text }); }
  // words of the drawing that say nothing on their own when read out one by one (the parts are buttons with names)
  const unread = el => { el.setAttribute('aria-hidden', 'true'); return el; };
  function lead(x1, y1, x2, y2) { return S('line', { x1: x1, y1: y1, x2: x2, y2: y2, style: THIN }); }
  function machine(st) {
    FS = 16; GP = 'lx1-';
    const svg = S('svg', { viewBox: '34 64 880 436', class: 'wide', role: 'group', 'aria-label': 'Cutaway of a generic medical linear accelerator: stand with modulator and RF source, gantry arm with gun, accelerating guide and bending magnet, treatment head, couch and isocentre' });
    const el = st.mode === 'e';
    svg.appendChild(defs(el ? EL : PH));
    svg.appendChild(S('line', { x1: 20, y1: 486, x2: 940, y2: 486, style: 'stroke:var(--line-2);stroke-width:2' }));
    // casework
    svg.appendChild(S('rect', { x: 40, y: 96, width: 170, height: 390, rx: 6, style: BODY }));
    svg.appendChild(S('path', { d: 'M210 96 H760 a14 14 0 0 1 14 14 V300 a8 8 0 0 1 -8 8 H602 a8 8 0 0 1 -8 -8 V206 H210 Z', style: BODY }));
    svg.appendChild(unread(label(48, 88, 'STAND'))); svg.appendChild(unread(label(400, 88, 'GANTRY ARM')));
    // modulator
    svg.appendChild(part('modulator', [S('rect', { class: 'hit', x: 60, y: 372, width: 130, height: 88, rx: 4, style: mt() }),
      S('path', { d: 'M74 440 h14 v-34 h18 v34 h14 v-34 h18 v34 h14 v-34 h18 v34 h8', style: 'fill:none;stroke:var(--ink);stroke-width:1.6' }), label(125, 392, 'Modulator', 'middle')]));
    // RF source
    svg.appendChild(part('rfsource', [S('rect', { class: 'hit', x: 86, y: 236, width: 78, height: 112, rx: 8, style: mt() }), S('circle', { cx: 125, cy: 262, r: 12, style: 'fill:none;stroke:var(--ink);stroke-width:1.4' }), S('circle', { cx: 125, cy: 322, r: 12, style: 'fill:none;stroke:var(--ink);stroke-width:1.4' }),
      S('line', { x1: 125, y1: 274, x2: 125, y2: 310, style: 'stroke:var(--ink);stroke-width:1.4' }), label(133, 365, 'RF source')]));
    svg.appendChild(S('line', { x1: 125, y1: 372, x2: 125, y2: 348, style: 'stroke:var(--ink-2);stroke-width:2' }));
    // transmission waveguide with circulator
    // (the run is drawn apart from its button, the circulator: a button around the whole run would lie over the gun)
    const rfPath = 'M125 236 V150 H232 V124 H290';
    svg.appendChild(quiet('rfguide', [S('path', { class: 'hit', d: rfPath, style: 'fill:none;stroke:var(--ink-2);stroke-width:9;stroke-linejoin:round' }), S('path', { d: rfPath, style: 'fill:none;stroke:var(--surface);stroke-width:5;stroke-linejoin:round' })]));
    svg.appendChild(part('rfguide', [S('circle', { class: 'hit', cx: 178, cy: 150, r: 15, style: mt() }), S('path', { d: 'M170 150 a8 8 0 1 1 8 8', style: 'fill:none;stroke:var(--ink);stroke-width:1.4' }), S('path', { d: 'M178 162 l-5 -5 M178 162 l5 -4', style: 'fill:none;stroke:var(--ink);stroke-width:1.4' }),
      label(178, 190, 'Circulator', 'middle')]));
    const wave = S('path', { d: rfPath, style: 'fill:none;stroke:' + RF + ';stroke-width:2.4;stroke-dasharray:7 9;stroke-linejoin:round', class: 'rfwave' });
    svg.appendChild(wave);
    // gun
    svg.appendChild(part('gun', [S('path', { class: 'hit', d: 'M246 136 h34 l10 8 v12 l-10 8 h-34 z', style: mt() }), S('path', { d: 'M254 142 v16 M254 150 h10', style: 'stroke:var(--ink);stroke-width:1.6;fill:none' }), label(262, 186, 'Gun', 'middle')]));
    // accelerating guide
    const cells = [];
    for (let i = 0; i < 12; i++) cells.push(S('rect', { x: 292 + i * 25, y: 132, width: 21, height: 36, rx: 6, style: cu() }));
    for (let i = 0; i < 11; i++) cells.push(S('rect', { x: 309 + i * 25, y: 122, width: 12, height: 9, rx: 2, style: cu() }));
    svg.appendChild(part('guide', [S('rect', { class: 'hit', x: 288, y: 118, width: 310, height: 54, rx: 6, style: 'fill:var(--surface);stroke:var(--ink-2);stroke-width:1.2' }), cells, label(443, 188, 'Accelerating waveguide', 'middle')]));
    // bending magnet
    svg.appendChild(part('bend', [S('path', { class: 'hit', d: 'M612 108 h120 a26 26 0 0 1 26 26 v40 a26 26 0 0 1 -26 26 h-120 z', style: mt() }), label(790, 130, 'Bending'), label(790, 148, 'magnet')]));
    svg.appendChild(lead(760, 140, 786, 136));
    // treatment head components (schematic; the close-up has the detail)
    const hx = 684;
    const head = [];
    head.push(quiet(el ? 'filter' : 'target', [S('rect', { class: 'hit', x: el ? hx + 22 : hx - 11, y: 212, width: 22, height: 6, style: hv() })]));
    head.push(quiet('primary', [S('path', { class: 'hit', d: `M${hx - 40} 222 h36 l-6 20 h-30 z M${hx + 40} 222 h-36 l6 20 h30 z`, style: hv() })]));
    head.push(quiet('filter', [el ? S('rect', { class: 'hit', x: hx - 14, y: 246, width: 28, height: 3, style: mt() }) : (st.fff ? S('rect', { class: 'hit', x: hx - 14, y: 250, width: 28, height: 2, style: mt() }) : S('path', { class: 'hit', d: `M${hx - 16} 254 h32 l-16 -12 z`, style: mt() }))]));
    head.push(quiet('chamber', [S('rect', { class: 'hit', x: hx - 22, y: 258, width: 44, height: 5, style: 'fill:var(--surface);stroke:var(--ink-2);stroke-width:1.2' })]));
    head.push(quiet('jaws', [S('path', { class: 'hit', d: `M${hx - 46} 270 h34 v14 h-34 z M${hx + 46} 270 h-34 v14 h34 z`, style: hv() })]));
    head.push(quiet('mlc', [S('path', { class: 'hit', d: `M${hx - 46} 288 h31 v10 h-31 z M${hx + 46} 288 h-31 v10 h31 z`, style: hv() })]));
    if (el) head.push(quiet('applicator', [S('path', { class: 'hit', d: `M${hx - 30} 308 h8 v64 h10 v5 h-18 z M${hx + 30} 308 h-8 v64 h-10 v5 h18 z`, style: mt() })]));
    // the pieces of the head are too small here to press one by one: together they are one button, which leads to the larger drawing
    svg.appendChild(S('g', { class: 'headall', tabindex: '0', role: 'button', 'aria-label': 'Treatment head, larger below' }, S('rect', { class: 'zone', x: 600, y: 212, width: 308, height: 94, rx: 8 }), label(782, 250, 'TREATMENT HEAD'), label(782, 270, 'larger below')));
    svg.appendChild(S('g', { class: 'headbits' }, head));
    // beam to the patient
    const iy = 404;
    svg.appendChild(S('path', { d: `M${hx} 215 L${hx - 26} ${iy + 30} H${hx + 26} Z`, style: 'pointer-events:none;fill:url(#' + GP + 'beam)' }));
    svg.appendChild(S('line', { x1: hx, y1: 200, x2: hx, y2: iy + 40, style: 'stroke:var(--ink-3);stroke-width:1;stroke-dasharray:3 4' }));
    // couch and patient
    svg.appendChild(S('rect', { x: 560, y: iy + 22, width: 330, height: 9, rx: 3, style: mt() }));
    svg.appendChild(S('rect', { x: 800, y: iy + 31, width: 46, height: 51, style: BODY }));
    svg.appendChild(S('ellipse', { cx: hx + 10, cy: iy - 2, rx: 96, ry: 24, style: 'fill:var(--surface);stroke:var(--ink-2);stroke-width:1.2' }));
    svg.appendChild(S('line', { x1: 210, y1: iy, x2: 900, y2: iy, style: 'stroke:var(--ink-3);stroke-width:1;stroke-dasharray:8 4 2 4' }));
    svg.appendChild(unread(label(214, iy - 7, 'gantry rotation axis')));
    svg.appendChild(part('patient', [S('circle', { class: 'hit', cx: hx, cy: iy, r: 7, style: 'fill:var(--accent);stroke:var(--surface);stroke-width:2' }), label(hx + 110, iy - 30, 'Isocentre')]));
    svg.appendChild(lead(hx + 6, iy - 5, hx + 106, iy - 33));
    svg.appendChild(S('path', { d: `M${hx - 62} 215 v${iy - 215}`, style: THIN })); svg.appendChild(S('path', { d: `M${hx - 67} 215 h10 M${hx - 67} ${iy} h10`, style: THIN }));
    svg.appendChild(unread(label(hx - 70, 330, '100 cm', 'end')));
    // the electrons: gun, guide, loop, target
    const ePath = S('path', { d: `M282 150 H640 a30 30 0 0 1 30 30 a22 22 0 0 1 -22 22 a26 26 0 0 1 -26 -26 a34 34 0 0 1 34 -34 a28 28 0 0 1 28 28 V212`, style: 'fill:none;stroke:' + EL + ';stroke-width:1.6;opacity:.55' });
    svg.appendChild(ePath);
    const dots = [];
    for (let i = 0; i < 9; i++) { const c = S('circle', { r: 3.2, style: 'fill:' + EL + ';stroke:' + EL + ';stroke-opacity:.3;stroke-width:6' }); dots.push(c); svg.appendChild(c); }
    svg._anim = { path: ePath, dots: dots, wave: wave };
    return svg;
  }

  // ---------- figure 2: the treatment head, distances from the target ----------
  function headFigure(st) {
    const small = !!(BL.ui && BL.ui.tier && BL.ui.tier() === 'compact');      // a phone: larger words, in two lines
    FS = small ? 20 : 15; GP = 'lx2-';
    const svg = S('svg', { viewBox: small ? '-6 -4 546 648' : '0 0 610 640', role: 'group', 'aria-label': 'The treatment head in order from the target: primary collimator, flattening filter or scattering foils, monitor chambers, mirror, jaws, multileaf collimator' });
    const el = st.mode === 'e', cx = 262, y0 = 44, k = 8.6, Y = d => y0 + d * k, half = d => d * 0.105 * k;       // a 21 cm wide field at 100 cm
    const col = el ? EL : PH;
    svg.appendChild(defs(col));
    // ruler
    svg.appendChild(S('line', { x1: 64, y1: y0, x2: 64, y2: Y(58), style: THIN }));
    for (const d of [0, 10, 20, 30, 40, 50]) { svg.appendChild(S('line', { x1: 58, y1: Y(d), x2: 64, y2: Y(d), style: THIN })); svg.appendChild(unread(label(52, Y(d) + 4, d + ' cm', 'end'))); }
    svg.appendChild(S('path', { d: `M56 ${Y(60)} l16 -6 M56 ${Y(62)} l16 -6`, style: THIN }));
    svg.appendChild(unread(label(52, 614, '100 cm', 'end')));
    svg.appendChild(unread(label(8, 18, 'DISTANCE FROM THE SOURCE')));
    // beam
    svg.appendChild(S('path', { d: `M${cx} ${y0} L${cx - half(58)} ${Y(58)} L${cx - 62} 610 H${cx + 62} L${cx + half(58)} ${Y(58)} Z`, style: 'fill:url(#' + GP + 'beam)' }));
    svg.appendChild(S('line', { x1: cx, y1: y0 - 26, x2: cx, y2: 626, style: 'stroke:var(--ink-3);stroke-width:1;stroke-dasharray:3 4' }));
    svg.appendChild(S('path', { d: `M${cx} ${y0 - 30} v22`, style: 'stroke:' + EL + ';stroke-width:3' })); svg.appendChild(S('path', { d: `M${cx - 5} ${y0 - 12} l5 8 l5 -8`, style: 'fill:' + EL }));
    if (small) { svg.appendChild(unread(label(cx + 12, 12, 'electrons from the'))); svg.appendChild(unread(label(cx + 12, 33, 'bending magnet'))); } else svg.appendChild(unread(label(cx + 12, y0 - 18, 'electrons from the bending magnet')));
    // a thin piece takes the pointer over a band 42 units high, which is 24 px on a phone; "|" is where its name breaks in two there
    const row = (id, y, text, shapes, band) => { const t = small ? text.split('|') : [text.replace('|', ' ')];
      const g = part(id, [band ? S('rect', { class: 'zone', x: cx - 124, y: band[0], width: (small ? 536 : 606) - cx + 124, height: band[1] - band[0] }) : null, shapes]); g.appendChild(lead(cx + 132, y, cx + 150, y));
      t.forEach((s, i) => g.appendChild(label(cx + 154, y + (t.length > 1 ? (i ? 13 : -5) : FS / 3 - 1), s)));
      if (st.headView === 'exploded') g.setAttribute('transform', 'translate(' + (PARTS[id].stage % 2 ? -28 : 0) + ',0)'); svg.appendChild(g); };
    // target
    // (a phone: one line, set between the words over it and the primary collimator's, in both head views)
    row('target', Y(0) + (small ? 8 : 3), el ? (small ? 'Target (aside)' : 'Target (moved aside)') : 'Target', [S('rect', { class: 'hit', x: el ? cx + 60 : cx - 20, y: Y(0), width: 40, height: 7, style: hv() })], [15, 57]);
    // primary collimator
    row('primary', Y(5), 'Primary|collimator', [S('path', { class: 'hit', d: `M${cx - 120} ${Y(1.6)} H${cx - half(1.6) - 5} L${cx - half(8) - 9} ${Y(8)} H${cx - 120} Z M${cx + 120} ${Y(1.6)} H${cx + half(1.6) + 5} L${cx + half(8) + 9} ${Y(8)} H${cx + 120} Z`, style: hv() })]);
    // filter or foils
    if (el) row('filter', Y(small ? 11 : 10.5), 'Scattering|foils', [S('rect', { class: 'hit', x: cx - 26, y: Y(9.6), width: 52, height: 3, style: mt() }), S('path', { class: 'hit', d: `M${cx - 30} ${Y(12)} h60 l-22 -5 h-16 z`, style: mt() })], [115, 157]);
    else if (st.fff) row('filter', Y(11), 'No filter|(thin plate)', [S('rect', { class: 'hit', x: cx - 34, y: Y(11), width: 68, height: 3, style: mt() })], [115, 157]);
    else row('filter', Y(11), 'Flattening|filter', [S('path', { class: 'hit', d: `M${cx - 36} ${Y(12.6)} h72 v-4 l-36 -${st.beam === 'mv6' ? 20 : st.beam === 'mv10' ? 27 : 34} l-36 ${st.beam === 'mv6' ? 20 : st.beam === 'mv10' ? 27 : 34} z`, style: mt() })], [115, 157]);
    // monitor chambers
    row('chamber', Y(15.4) + (small ? 4 : 0), 'Monitor|chambers', [S('rect', { class: 'hit', x: cx - 56, y: Y(14.6), width: 112, height: 5, style: 'fill:var(--surface);stroke:var(--ink-2);stroke-width:1.2' }), S('rect', { class: 'hit', x: cx - 56, y: Y(15.6), width: 112, height: 5, style: 'fill:var(--surface);stroke:var(--ink-2);stroke-width:1.2' })], [158, 199]);
    // mirror
    row('mirror', Y(20.5) + (small ? 3 : 0), 'Mirror|and lamp', [S('line', { class: 'hit', x1: cx - 44, y1: Y(23), x2: cx + 44, y2: Y(18), style: 'stroke:var(--ink-2);stroke-width:2.5' }), S('circle', { class: 'hit', cx: cx - 96, cy: Y(20.5), r: 7, style: 'fill:var(--warn-bg);stroke:var(--ink-2);stroke-width:1.2' })], [200, 242]);
    // jaws
    row('jaws', Y(32), 'Jaws,|two pairs', [S('path', { class: 'hit', d: `M${cx - 124} ${Y(28)} H${cx - half(28) - 3} L${cx - half(36) - 3} ${Y(36)} H${cx - 124} Z M${cx + 124} ${Y(28)} H${cx + half(28) + 3} L${cx + half(36) + 3} ${Y(36)} H${cx + 124} Z`, style: hv() }),
      S('rect', { class: 'hit', x: cx - 76, y: Y(37.4), width: 152, height: 7.6 * k, style: 'fill:var(--ink-3);stroke:var(--ink);stroke-width:1.2;opacity:.45' })]);
    svg.appendChild(label(cx, Y(41.9), 'second pair, end on', 'middle'));
    // MLC
    const leaves = [];
    for (let i = 0; i < 9; i++) { const w = 10, x = cx - half(47) - 12 - (i % 3) * 5; leaves.push(S('rect', { class: 'hit', x: x - 70, y: Y(47) + i * 6.6, width: 70, height: 5.4, style: hv() })); leaves.push(S('rect', { class: 'hit', x: 2 * cx - x, y: Y(47) + i * 6.6, width: 70, height: 5.4, style: hv() })); }
    row('mlc', Y(50.5), 'Multileaf|collimator', leaves);
    if (el) row('applicator', Y(57.2), 'Electron|applicator', [S('path', { class: 'hit', d: `M${cx - 96} ${Y(56)} h30 v16 h-30 z M${cx + 96} ${Y(56)} h-30 v16 h30 z`, style: mt() }), S('path', { class: 'hit', d: `M${cx - 84} 586 h26 v7 h-26 z M${cx + 84} 586 h-26 v7 h26 z`, style: mt() })]);
    // isocentre plane
    svg.appendChild(S('line', { x1: 70, y1: 610, x2: 410, y2: 610, style: 'stroke:var(--ink-2);stroke-width:1.5' }));
    svg.appendChild(part('patient', [S('rect', { class: 'zone', x: cx - 40, y: 596, width: 80, height: 42 }), S('circle', { class: 'hit', cx: cx, cy: 610, r: 6, style: 'fill:var(--accent);stroke:var(--surface);stroke-width:2' })]));
    if (small) { svg.appendChild(label(cx + 154, 598, 'Isocentre')); svg.appendChild(label(cx + 154, 619, 'plane')); } else svg.appendChild(label(cx + 154, 606, 'Isocentre plane'));
    return svg;
  }

  // ---------- the pulse train ----------
  function pulses() {
    FS = 13;
    const svg = S('svg', { viewBox: '0 0 520 124', role: 'img', style: 'max-width:520px', 'aria-label': 'Radiation is delivered in pulses a few microseconds long, a few milliseconds apart' });
    svg.appendChild(S('line', { x1: 16, y1: 84, x2: 504, y2: 84, style: THIN }));
    for (let i = 0; i < 4; i++) svg.appendChild(S('rect', { x: 50 + i * 136, y: 30, width: 5, height: 54, style: 'fill:' + PH }));
    svg.appendChild(S('path', { d: 'M52 100 h136 M52 95 v10 M188 95 v10', style: THIN })); svg.appendChild(label(120, 119, 'about 5 ms', 'middle'));
    svg.appendChild(S('path', { d: 'M325 24 l-6 -9 M325 24 l6 -9', style: THIN })); svg.appendChild(label(336, 20, 'about 5 μs wide'));
    svg.appendChild(label(504, 119, 'time', 'end'));
    return svg;
  }

  // ---------- the head on the bench ----------
  const E0 = { mv6: 6.6, mv10: 10.5, mv15: 14, mv18: 19 };
  // [distance from the axis, thickness] in cm, tuned so that a 40 cm field comes out flat on this bench
  const SHAPES = { mv6: [[0, 1.65], [0.59, 1.6], [0.88, 1.05], [1.18, 0.82], [1.47, 0.68], [1.76, 0.43], [2.06, 0.2], [2.35, 0]],
    mv10: [[0, 2.76], [0.29, 2.6], [0.59, 2.15], [0.88, 1.55], [1.18, 1.1], [1.47, 0.85], [1.76, 0.45], [2.06, 0.2], [2.35, 0]],
    mv15: [[0, 3.37], [0.29, 3.15], [0.59, 2.4], [0.88, 1.8], [1.18, 1.3], [1.47, 0.93], [1.76, 0.55], [2.06, 0.25], [2.35, 0]],
    mv18: [[0, 3.9], [0.29, 3.55], [0.59, 2.6], [0.88, 1.95], [1.18, 1.45], [1.47, 1.05], [1.76, 0.75], [2.06, 0.35], [2.35, 0]] };
  BL.headScene = function (o) {
    const e0 = E0[o.beam] || 6.6, yc = 12.5, xs = 2, tan = Math.tan(14 * Math.PI / 180), hw = x => (x - xs) * o.field / 200;
    const big = o.beam !== 'mv6';
    const ops = [['mat', 'vacuum', 0, xs, 0, 25], ['mat', 'tungsten', xs, xs + (big ? 0.2 : 0.1), yc - 1, yc + 1], ['mat', 'copper', xs + (big ? 0.2 : 0.1), xs + (big ? 0.7 : 0.4), yc - 1.5, yc + 1.5],
      ['poly', 'tungsten', [[3, 1], [9, 1], [9, yc - (9 - xs) * tan], [3, yc - (3 - xs) * tan]]], ['poly', 'tungsten', [[3, 24], [9, 24], [9, yc + (9 - xs) * tan], [3, yc + (3 - xs) * tan]]],
      ['mat', 'plastic', 15, 15.1, yc - 4, yc + 4],
      ['poly', 'tungsten', [[26, 1], [34, 1], [34, yc - hw(34)], [26, yc - hw(26)]]], ['poly', 'tungsten', [[26, 24], [34, 24], [34, yc + hw(34)], [26, yc + hw(26)]]],
      ['mat', 'collector', 39.4, 40, 0, 25], ['reg', 4, 39.4, 40, yc - 0.5, yc + 0.5], ['reg', 5, 39.4, 40, yc + 0.75 * hw(39.4) - 0.5, yc + 0.75 * hw(39.4) + 0.5]];
    if (o.filter) {
      // the filter: thickness of copper against distance from the axis, on a 2 mm plate
      const sh = o.shape || SHAPES[o.beam], pts = [];
      for (let i = sh.length - 1; i >= 0; i--) pts.push([13 - sh[i][1], yc - sh[i][0]]);
      for (let i = 1; i < sh.length; i++) pts.push([13 - sh[i][1], yc + sh[i][0]]);
      ops.push(['poly', 'copper', pts]);
    }
    ops.push(['mat', 'copper', 13, 13.2, yc - 4, yc + 4]);
    return { id: 'head', title: 'The treatment head', grid: [400, 250, 0.1], fill: 'air', ops: ops, regions: [{ id: 3, name: 'exit plane' }, { id: 4, name: 'on the axis' }, { id: 5, name: 'three-quarters of the way out' }],
      autoRegions: true, source: { q: -1, E: e0, geom: 'pencil', width: 0.2, y: yc, x: 0.5 }, lockSource: true, world: { plane: true, ecut: 0.5, cspecMax: e0 * 1.02, cspecU: 0.97, colW: 0.08 },
      edit: [[9.5, 25.5, 2, 23]], tools: ['copper', 'iron', 'aluminium', 'tungsten', 'lead', 'graphite', 'plastic'], magnets: null, spectrumRegions: [4, 5], planeScale: 100 / 37.4,
      instruments: ['plane', 'spectrum', 'ledger'], target: 3000000, show: { tracks: true, live: true } };
  };

  // ---------- the view ----------
  const LPRESETS = [
    { id: 'x6', title: '6 MV X-rays, filter in', set: { mode: 'x', beam: 'mv6', fff: false } },
    { id: 'x18', title: '18 MV X-rays', set: { mode: 'x', beam: 'mv18', fff: false } },
    { id: 'fff', title: '6 MV without the flattening filter', set: { mode: 'x', beam: 'mv6', fff: true, part: 'filter' } },
    { id: 'electron', title: '9 MeV electrons', set: { mode: 'e', ebeam: '9', part: 'filter' } },
  ];
  BL.addPresets('linac', LPRESETS.map(p => ({ id: p.id, title: p.title })));
  BL.linac = { PARTS: PARTS, STAGES: STAGES };
  S2.mission({ id: 'linac-tour', section: 'linac', title: 'Follow the electron through the machine', level: 1, preset: 'x6',
    goal: 'Visit all ten stages, from the pulse in the modulator to the isocentre: click the parts in the drawing or the numbered bar under it.',
    steps: ['Choose stage 1, the modulator', 'Follow the beam stage by stage, in order', 'End at the isocentre'],
    hint: 'The bar under the drawing numbers the stages in beam order.',
    learn: 'A medical linac is a chain: pulsed power makes microwaves, the microwaves accelerate electrons, a magnet turns them onto a target, and the X-rays are flattened, monitored and shaped on the way to the patient.',
    stars: ['All ten stages visited', 'Followed in beam order', 'Looked at electron mode as well'] });
  S2.mission({ id: 'linac-filter', section: 'linac', title: 'See what the flattening filter does', level: 2, preset: 'x6',
    goal: 'Open The head on the bench, run the 6 MV head with the filter in, then with the filter out, and compare the flatness of the field at the exit plane.',
    steps: ['Open the Head on the bench tab and press Run', 'Take the filter out in the controls', 'Run again and compare the flatness'],
    hint: 'A full run needs a minute or two: only about one electron in a hundred makes a photon that gets out.',
    learn: 'The raw X-ray beam is peaked on the axis; the flattening filter trades dose rate for a flat profile at the reference depth, which is why filter-free beams are several times more intense but peaked.',
    stars: ['Both runs compared', 'The filtered field is the flatter', 'Without it, at least 1.5 times less flat'] });
  const FILT = { runs: {} };
  BL.linacMission = FILT;
  // Starting a linac mission puts the page back to its own set-up (the saved beam, filter, part and field are dropped; the preset is applied
  // when the page is entered again) and forgets the head runs of earlier visits, so that a run made before Start is not compared or credited.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'linac') return;
    FILT.runs = {};
    try { BL.store.set('linac', {}); } catch (e) { /* storage may be unavailable */ }
  });
  // the flatness of a finished run of the head; the mission completes when the same beam has been run with and without the filter
  BL.linacFlat = function (beam, fff, flat) {
    FILT.runs[beam + (fff ? '-out' : '-in')] = flat;
    const a = FILT.runs[beam + '-in'], b = FILT.runs[beam + '-out'];
    if (isFinite(a) && isFinite(b)) S2.done('linac-filter', { stars: S2.stars([true, a < b, b >= 1.5 * a]), value: b / a, unit: 'times less flat without the filter', note: 'flatness ' + (100 * a).toFixed(1) + '% with it, ' + (100 * b).toFixed(1) + '% without' });
  };
  // numbered markers that tie each part of the drawing to its stage in the flow bar
  function badge(x, y, n) { return S('g', { class: 'badge', 'aria-hidden': 'true' }, S('circle', { cx: x, cy: y, r: 11, style: 'fill:var(--surface);stroke:var(--accent);stroke-width:1.5' }), S('text', { x: x, y: y + 5, 'text-anchor': 'middle', style: 'font-size:16px;fill:var(--ink);font-weight:700', text: String(n) })); }
  function addBadges(svg, st) {
    const hx = 684, el = st.mode === 'e', at = { modulator: [60, 372], rfsource: [164, 236], rfguide: [178, 122], gun: [230, 172], guide: [598, 118], bend: [758, 108], target: [hx + 72, 216], primary: [hx + 72, 240], chamber: [hx + 72, 264], jaws: [hx + 72, 288], patient: [hx + 10, 428] };
    if (el) at.applicator = [hx + 44, 340];
    for (const [y, x2, y2] of [[216, 26, 215], [240, 42, 234], [264, 24, 261], [288, 48, 286]]) svg.appendChild(lead(hx + 61, y, hx + x2, y2));
    for (const k of Object.keys(at)) svg.appendChild(badge(at[k][0], at[k][1], PARTS[k].stage + 1));
  }
  let stop = null;
  BL.views.linac = {
    enter(root, arg) {
      const ux = BL.ui, saved = BL.store.get('linac', {}), pre = LPRESETS.find(p => p.id === arg);
      const st = Object.assign({ mode: 'x', beam: 'mv6', ebeam: '9', fff: false, part: 'guide', field: 40, low: 'head' }, saved, pre ? pre.set : {});
      if (['head', 'pulses', 'bench'].indexOf(st.low) < 0) st.low = 'head';
      const visited = new Set(), seen = { seq: 0, modes: new Set([st.mode]) };
      BL.addStyle('linac', '.linac-room{container:linacroom / inline-size;min-width:0}.linac-low{display:flex;flex-direction:column;gap:var(--sp-4);min-width:0}.linac-stage{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--sp-4);padding:var(--sp-3)}@container linacroom (min-width:985px){.linac-stage{grid-template-columns:minmax(0,2fr) minmax(300px,1fr)}}.linac-info{background:transparent;color:var(--ink);border:0;border-top:1px solid var(--line);border-radius:0;padding:var(--sp-3) 0 0;min-width:0;align-self:start}@container linacroom (min-width:985px){.linac-info{border-top:0;border-left:1px solid var(--line);padding:var(--sp-1) 0 var(--sp-1) var(--sp-4)}}.linac-fig{background:transparent;border:0;padding:0}.linac-fig svg text{stroke:var(--bg)}.linac-info h3{margin:0 0 var(--sp-2);font-size:var(--t-xl)}.linac-info .linac-stg{font:600 var(--t-xs) var(--font-d);letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin-bottom:var(--sp-1)}.linac-flow{display:flex;flex-wrap:wrap;gap:var(--sp-2);padding:0 var(--sp-3) var(--sp-3)}.linac-flow button{min-height:34px}.linac-fig .badge{pointer-events:none}.linac-fig svg.has-sel .part:not(.sel)>:not(text){opacity:.55}.linac-fig .zone{fill:transparent}.linac-fig .headall{cursor:pointer}.linac-fig .headall .zone{stroke:transparent;stroke-width:2}.linac-fig .headall .zone{vector-effect:non-scaling-stroke}.linac-fig .headall:hover .zone{stroke:var(--line-ctl)}.linac-fig .headall:focus-visible{outline:none}.linac-fig .headall:focus-visible .zone{stroke:var(--focus);stroke-width:var(--focus-w)}.linac-fig .part:focus-visible .hit{stroke:var(--focus);stroke-width:3}.linac-fig .part.sel .hit{fill:var(--tint)}.linac-fig svg text{paint-order:stroke;stroke:var(--surface);stroke-width:3px;stroke-linejoin:round}.linac-note{margin:0;color:var(--ink-2);font-size:var(--t-s)}');
      const wb = ux.workbench({ id: 'linac', eyebrow: 'Physics lab', title: 'The linear accelerator', stage: 'surface', stageTitle: 'Linear accelerator',
        purpose: 'From mains power to a beam at the isocentre: a generic isocentric linac, part by part. Choose a part in the drawing or step through the ten stages, then run the treatment head on the bench.',
        presets: { view: 'linac', current: arg },
        limits: 'The machine drawn is a teaching composite with a horizontal guide and a 270° bending magnet. It is not the design of any manufacturer, and the distances in the head figure show the order of the parts, not one machine’s dimensions. The bench run is a two-dimensional slice of the head with the engine’s own transport; it shows the principle (what the filter does to the beam), not a commissioned head model.',
        about: [h('p', { text: 'Typical values for depth of maximum, dose at 10 cm and the electron ranges are those printed in the IAEA handbook (tables 6.4 and 8.2; the 15 MV values and the 9 MeV row are typical or interpolated, as marked). The mean photon energy is that of the generic beam of this program.' }),
          h('p', { text: 'Generic here means a single, textbook arrangement. Real designs differ in the RF source, the guide, the bending system, the beam-flattening choice and the collimators; the Treatment machines section shows named designs side by side.' })] });
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      const fig1 = h('figure', { class: 'linac-fig', id: 'linac-fig1' }), fig2 = h('figure', { class: 'linac-fig', id: 'linac-fig2' }), info = h('div', { class: 'linac-info', id: 'linac-info', 'aria-live': 'polite' }), flow = h('div', { class: 'linac-flow', id: 'linac-flow', role: 'group', 'aria-label': 'Stages of the machine' });
      // (side by side only where the drawing keeps the width its words need)
      wb.stage.appendChild(h('div', { class: 'linac-room' }, h('div', { class: 'linac-stage' }, fig1, info)));
      wb.stage.appendChild(flow);
      BL.calmL2.hint(wb, 'linac-try', 'click a part of the drawing, or step along the numbered bar, to see what it does.');
      const factsBox = h('div', { class: 'wb-slot', id: 'linac-facts' }), notes = h('div', { class: 'wb-slot', id: 'linac-notes' }), labSlot = h('div', { class: 'wb-slot', id: 'linac-lab' }), headSlot = h('div', { class: 'wb-slot', id: 'linac-head' });
      wb.tiles.appendChild(factsBox);
      const outputBox = h('div'), outputNote = h('p', { id: 'linac-output-note', class: 'small', 'aria-live': 'polite' });
      const outputChart = new BL.Chart(outputBox, { aspect: 0.5, minH: 190, maxH: 300 });
      wb.panels.appendChild(ux.panel('Selected component and output in water', [outputNote, outputBox], { id: 'linac-output', span: 'all' }));
      const headView = ux.seg({ id: 'linac-head-view', label: 'Head view', items: [['section', 'Section'], ['exploded', 'Exploded schematic']], value: st.headView || 'section', onChange: v => { st.headView = v; draw(); } });
      wb.toolbar.appendChild(headView);
      wb.toolbar.appendChild(ux.button({ id: 'linac-camera-reset', label: 'Reset view', onClick: () => { st.headView = 'section'; headView.set('section'); draw(); } }));
      const lowTabs = ux.tabs({ id: 'linac-low', label: 'More about the machine', items: [['head', 'The treatment head'], ['pulses', 'Pulses and typical values'], ['bench', 'The head on the bench']], value: st.low, onChange: t => { st.low = t; save(); showLow(); drawLab(); } });
      wb.panels.appendChild(h('div', { class: 'span-all linac-low', id: 'linac-low-hold' }, lowTabs, headSlot, notes, labSlot));
      function showLow() { headSlot.style.display = st.low === 'head' ? '' : 'none'; notes.style.display = st.low === 'pulses' ? '' : 'none'; labSlot.style.display = st.low === 'bench' ? '' : 'none'; if (lowTabs.value !== st.low) lowTabs.set(st.low); }
      const predMean = S2.predictNow({ id: 'linac-predict', prompt: 'Predict the mean photon energy of the 6 MV beam, in MeV.', unit: 'MeV', tolerance: 0.2, relative: true }, () => (BL.SPECTRA.mv6 ? BL.SPECTRA.mv6.mean : NaN));
      let anim = null, raf = 0, benchOff = null, benchOn = false, partSel = null;
      const save = () => BL.store.set('linac', { mode: st.mode, beam: st.beam, ebeam: st.ebeam, fff: st.fff, part: st.part, field: st.field, low: st.low });
      const partItems = () => Object.keys(PARTS).filter(k => k !== 'applicator' || st.mode === 'e').map(k => [k, (PARTS[k].stage + 1) + '. ' + PARTS[k].name]);
      // The mission starts on the accelerating guide (stage 4), which is not counted as visited: the trainee has to choose a stage to visit it.
      // Choosing from the list the part that is already chosen is not a visit (the list also reports a value that is only entered again);
      // a click on a part in the drawing or on the bar always is.
      function select(id, fromList) {
        if (id === 'applicator' && st.mode !== 'e') id = 'mlc';
        if (fromList && id === st.part) return;
        st.part = id; save(); drawInfo(); drawOutput(); mark(); if (partSel && partSel.value !== id) partSel.set(id);
        const stg = PARTS[id].stage; visited.add(stg); if (stg === seen.seq) seen.seq++;
        if (stg === 0) S2.step('linac-tour', 0);
        if (seen.seq >= 2) S2.step('linac-tour', 1);
        if (stg === STAGES.length - 1 && visited.size >= STAGES.length) S2.step('linac-tour', 2);
        S2.progress('linac-tour', visited.size / STAGES.length, visited.size + ' of ' + STAGES.length + ' stages');
        if (visited.size >= STAGES.length) S2.done('linac-tour', { stars: S2.stars([true, seen.seq >= STAGES.length, seen.modes.has('e') && seen.modes.has('x')]), value: visited.size, unit: 'stages' });
      }
      function mark() {
        const stg = PARTS[st.part].stage;
        for (const f of [fig1, fig2]) { for (const g of f.querySelectorAll('.part')) g.classList.toggle('sel', g.dataset.part === st.part); const sv = f.querySelector('svg'); if (sv) sv.classList.add('has-sel'); }
        inView();
        for (const b of flow.children) b.setAttribute('aria-pressed', String(+b.dataset.s === stg));
      }
      // a drawing wider than its box (a phone) is scrolled so that the chosen part shows
      function inView() {
        const box = fig1.querySelector('.linac-scroll'), g = box && (box.querySelector('.part.sel[tabindex]') || (HEAD.indexOf(st.part) >= 0 ? box.querySelector('.headall') : null));
        if (!g || !(box.scrollWidth > box.clientWidth + 2)) return;
        const a = g.getBoundingClientRect(), b = box.getBoundingClientRect();
        if (a.left < b.left || a.right > b.right) box.scrollLeft += (a.left + a.right - b.left - b.right) / 2;
      }
      // from the treatment head of the overview to its larger drawing: the chosen piece, or the target
      function toHead() {
        if (st.low !== 'head') { st.low = 'head'; save(); showLow(); drawLab(); }
        if (HEAD.indexOf(st.part) < 0) select('target');
        const g = fig2.querySelector('.part[data-part="' + st.part + '"]') || fig2.querySelector('.part');
        if (g && g.focus) { g.focus({ preventScroll: true }); if (g.scrollIntoView) g.scrollIntoView({ block: 'center', behavior: ux.reduced && ux.reduced() ? 'auto' : 'smooth' }); }
      }
      let headForm = null;                    // the form drawn: true for a phone's
      function drawHead() {
        // redrawn while a part of it has the focus: the same part of the new drawing takes it
        const at = document.activeElement, had = at && fig2.contains(at) && at.getAttribute('data-part');
        headForm = ux.tier && ux.tier() === 'compact';
        BL.clear(fig2); fig2.appendChild(h('div', { class: 'linac-scroll' }, headFigure(st))); fig2.appendChild(h('figcaption', { class: 'linac-note', text: 'The treatment head in beam order, with distances from the source that are typical of the order of the parts, not of any one design. The field is drawn 21 cm wide at 100 cm.' })); wire(fig2);
        const g = had && fig2.querySelector('.part[data-part="' + had + '"]'); if (g && g.focus) g.focus({ preventScroll: true });
      }
      function wire(fig) { const all = fig.querySelector('.headall'); if (all) { all.addEventListener('click', toHead); all.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toHead(); } }); }
        for (const g of fig.querySelectorAll('.part')) { g.addEventListener('click', () => select(g.dataset.part)); g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(g.dataset.part); } }); } }
      function drawInfo() {
        const p = PARTS[st.part];
        BL.clear(info);
        info.appendChild(h('div', { class: 'linac-stg', text: 'Stage ' + (p.stage + 1) + ' of ' + STAGES.length + ': ' + STAGES[p.stage] }));
        info.appendChild(h('h3', { id: 'linac-part-name', text: p.name }));
        const b = h('div', { class: 'stack' });
        b.appendChild(h('p', { class: 'prose', text: p.what })); b.appendChild(h('p', { class: 'prose', text: p.does }));
        if (p.numbers.length) { b.appendChild(h('div', { class: 'ui-label', text: 'Worth remembering' })); b.appendChild(h('ul', { class: 'prose' }, p.numbers.map(n => h('li', { text: n })))); }
        if (p.fails) b.appendChild(ux.callout('warn', h('p', { text: p.fails }), { title: 'When it goes wrong' }));
        if (st.part === 'bend' || st.part === 'guide' || st.part === 'rfsource') b.appendChild(h('p', { class: 'linac-note' }, 'Named machines differ here: ', h('a', { href: '#machines-bending', text: 'the bending systems of Varian and Elekta designs' }), ' and ', h('a', { href: '#machines-gallery', text: 'the machine gallery' }), '.'));
        b.appendChild(h('p', { class: 'small' }, h('a', { href: '#questions-linac', text: 'Ten questions on the linac' })));
        info.appendChild(b);
      }
      function drawOutput() {
        const key = st.mode === 'e' ? 'e' + st.ebeam : 'x' + st.beam.slice(2) + (st.fff ? 'fff' : '');
        const m = BL.beams && BL.beams.get(key), name = PARTS[st.part].name;
        if (!m) { outputNote.textContent = name + ': no registered output model for this beam. The head drawing remains schematic.'; outputChart.set({ series: [], empty: 'No registered beam model' }); return; }
        const fs = st.field, depth = m.kind === 'electron' ? 1 : 10;
        const profile = ['filter', 'primary', 'jaws', 'mlc', 'applicator', 'chamber'].includes(st.part), pts = [];
        for (let i = 0; i <= 100; i++) { const x = profile ? (i / 100 - 0.5) * fs * 1.6 : i * (m.kind === 'electron' ? 0.15 : 0.35); pts.push([x, profile ? 100 * m.oar(x, depth, fs, 100) : m.pdd(x, fs, 100)]); }
        outputChart.set({ x: { label: profile ? 'Off-axis position' : 'Depth in water', unit: 'cm' }, y: { label: profile ? 'Relative to central axis' : 'Relative to maximum', unit: '%', min: 0 }, series: [{ name: m.name, color: '--s1', pts }], label: name + ': ' + (profile ? 'profile' : 'depth dose') + ' from the registered beam model' });
        outputNote.textContent = name + ' → ' + (profile ? 'profile at ' + depth + ' cm depth' : 'depth dose') + ', ' + fs + ' × ' + fs + ' cm field, SSD 100 cm. ' + (st.mode === 'e' ? 'Target out; scattering foils in.' : 'Flattening filter ' + (st.fff ? 'out (FFF).' : 'in.')) + ' Selecting a part chooses the relevant observable; it does not perturb that component. This is the registered beam model, separate from the head Monte Carlo run. Section and exploded views are schematic and do not alter output.';
      }
      function drawFacts() {
        BL.clear(factsBox);
        if (st.mode === 'x') {
          const t = TYPICAL[st.beam], key = st.fff && BL.SPECTRA['fff' + st.beam.slice(2)] ? 'fff' + st.beam.slice(2) : st.beam, sp = BL.SPECTRA[key];
          factsBox.appendChild(ux.tile({ id: 'linac-t-beam', label: 'Beam', value: BEAMS.x.find(b => b[0] === st.beam)[1], sub: 'flattening filter ' + (st.fff ? 'out' : 'in') }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-dmax', label: 'Depth of maximum', value: t[0], sub: 'typical, 10 × 10 cm² at 100 cm' }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-d10', label: 'Dose at 10 cm depth', value: st.fff ? 'lower' : t[1], sub: st.fff ? 'about 64% for 6 MV, against 67% flattened' : 'typical, % of maximum' }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-emean', label: 'Mean photon energy', value: sp ? BL.fmt.fix(sp.mean, 1) : '–', unit: 'MeV', sub: 'this program’s generic beam' }));
        } else {
          const e = ETYP[st.ebeam];
          factsBox.appendChild(ux.tile({ id: 'linac-t-beam', label: 'Electron beam', value: st.ebeam, unit: 'MeV', sub: 'target out, foils in' }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-r90', label: 'R90', value: e[0], unit: 'cm', sub: 'typical' }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-r50', label: 'R50', value: e[1], unit: 'cm', sub: 'typical' }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-rp', label: 'Practical range', value: e[2], unit: 'cm', sub: 'typical' }));
          factsBox.appendChild(ux.tile({ id: 'linac-t-surf', label: 'Surface dose', value: e[3], unit: '%', sub: 'typical' }));
        }
        BL.clear(notes);
        const src = st.mode === 'x' ? 'Depth of maximum and dose at 10 cm are typical values for a 10 × 10 cm² field at 100 cm (IAEA handbook, table 6.4; the 15 MV figures are typical values, not from that table). ' + (st.beam !== 'mv6' ? 'Above about 10 MV the head also produces neutrons.' : '') : 'Typical values (IAEA handbook, table 8.2; the 9 MeV row is interpolated). In electron mode the target is out of the beam, the foils replace the filter, an applicator is fitted, and the beam current is a hundred to a thousand times lower than for X-rays.';
        notes.appendChild(ux.panel('Pulses and typical values', [h('p', { class: 'small dim', text: src }), h('figure', null, pulses(), h('figcaption', { class: 'small', text: 'The dose arrives in short pulses, a few hundred a second: the beam is on about 0.1% of the time. Dose per pulse, not mean dose rate, is what governs recombination in an ionisation chamber.' }))], { id: 'linac-pulses-panel' }));
      }
      function controls() {
        BL.clear(wb.rail);
        wb.rail.appendChild(ux.group('Beam', [
          ux.seg({ id: 'linac-mode', label: 'Mode', items: [['x', 'X-rays'], ['e', 'Electrons']], value: st.mode, onChange: m => { st.mode = m; seen.modes.add(m); if (m === 'x' && st.part === 'applicator') st.part = 'mlc'; save(); draw(); } }),
          st.mode === 'x' ? ux.seg({ id: 'linac-beam', label: 'Energy', items: BEAMS.x, value: st.beam, onChange: b => { st.beam = b; save(); draw(); } }) : ux.seg({ id: 'linac-ebeam', label: 'Energy', items: BEAMS.e, value: st.ebeam, onChange: b => { st.ebeam = b; save(); draw(); } }),
          st.mode === 'x' ? ux.seg({ id: 'linac-fff', label: 'Flattening filter', items: [['in', 'In'], ['out', 'Out']], value: st.fff ? 'out' : 'in', onChange: v => { st.fff = v === 'out'; save(); draw(); } }) : null]));
        partSel = ux.select({ id: 'linac-part', label: 'Selected part', items: partItems(), value: st.part, onChange: v => select(v, true) });
        if (st.mode === 'x' && predMean.el) wb.rail.appendChild(ux.group('Predict', [predMean.el], { id: 'linac-g-predict' }));
        wb.rail.appendChild(ux.group('Part', [partSel, h('p', { class: 'ui-hint', text: 'Or click a part in the drawing. The numbers on the drawing are the stages in the bar under it.' })]));
        if (st.mode === 'x') wb.rail.appendChild(ux.group('Head on the bench', [ux.seg({ id: 'head-field', label: 'Field at 100 cm', items: [[10, '10 cm'], [20, '20 cm'], [30, '30 cm'], [40, '40 cm']], value: st.field, onChange: f => { st.field = +f; save(); drawOutput(); drawLab(); } })]));
      }
      function draw() {
        BL.clear(fig1); BL.clear(flow);
        controls();
        STAGES.forEach((s, i) => flow.appendChild(h('button', { type: 'button', class: 'ui-chip', 'data-s': String(i), id: 'linac-stage-' + i, text: (i + 1) + ' ' + s, on: { click: () => { const id = Object.keys(PARTS).find(k => PARTS[k].stage === i && (k !== 'applicator' || st.mode === 'e')); select(id); } } })));
        const m = machine(st); addBadges(m, st);
        fig1.appendChild(h('div', { class: 'linac-scroll' }, m)); fig1.appendChild(h('figcaption', { class: 'linac-note', text: 'Energy flows left to right: the modulator pulses the RF source; microwaves travel to the guide, where electrons from the gun are accelerated; the magnet turns them onto the ' + (st.mode === 'x' ? 'target, and the X-rays are filtered, monitored and collimated on their way to the isocentre.' : 'scattering foils, which spread them into a field that the applicator shapes.') }));
        anim = m._anim; wire(fig1);
        drawHead();
        BL.clear(headSlot); headSlot.appendChild(ux.panel('The treatment head, part by part', [fig2], { id: 'linac-head-panel', help: 'Click a part to see it described beside the machine drawing.' }));
        if (anim) { const L = anim.path.getTotalLength(); anim.dots.forEach((d, i) => { const p = anim.path.getPointAtLength(i / anim.dots.length * L); d.setAttribute('cx', p.x); d.setAttribute('cy', p.y); }); }
        drawInfo(); drawOutput(); drawFacts(); mark(); showLow(); drawLab();
      }
      // the head on the bench
      function drawLab() {
        if (benchOff) { benchOff(); benchOff = null; }
        BL.clear(labSlot);
        if (st.low !== 'bench') { if (benchOn) { BL.bench.unmount(); benchOn = false; } return; }
        if (st.mode !== 'x') { if (benchOn) BL.bench.unmount(); benchOn = false; labSlot.appendChild(ux.panel('The head on the bench', [ux.callout('note', h('p', { class: 'prose', text: 'The bench run models the X-ray head. For electrons, try “Electron field in water” and “Electron depth dose” on the Bench.' }))], { id: 'linac-bench-panel', span: 'all' })); return; }
        const sc = BL.headScene({ beam: st.beam, filter: !st.fff, field: st.field });
        const stage = h('div'), instr = h('div', { class: 'stack' }), build = h('div', { class: 'stack' });
        labSlot.appendChild(ux.panel('The head on the bench', [
          h('p', { class: 'prose', html: 'The same parts as a slice 40 cm long, with the real transport physics: ' + sc.source.E + ' MeV electrons strike the target on the left, and photons are counted where they cross the right-hand edge. Press <b>Run</b> and give it a minute or two: only about one electron in a hundred makes a photon that gets out. Then take the filter out with the switch in the controls, and try 18 MV, where the raw beam is more sharply peaked. The filter is yours to reshape: the build zone is the space around it.' }),
          stage, instr, h('div', { class: 'ui-label', text: 'Reshape the filter' }), build,
          h('p', { class: 'small dim prose', text: 'This is a slice, so the “cone” is a wedge. Only photons travelling within about 5° of the plane of the slice are counted, so that the profile is a true cut through the beam and not a sum over every direction out of the screen; that costs statistics. The spectrum panel compares the axis with a point three-quarters of the way to the field edge: with the filter in, the axis is the harder of the two.' })], { id: 'linac-bench-panel', span: 'all' }));
        BL.bench.mount(stage); BL.bench.load(sc); benchOn = true;
        const offI = BL.instruments(BL.bench, instr, sc.instruments), offB = BL.buildPanel(BL.bench, build);
        const offD = BL.bench.on('done', () => { const p = BL.benchPlane ? BL.benchPlane(BL.bench) : null; if (p && BL.bench.W.nPrim >= 1000000) BL.linacFlat(st.beam, st.fff, p.f.flat); });
        benchOff = () => { offI(); offB(); offD(); };
      }
      const loop = t => {
        if (anim && !(ux.motionPaused ? ux.motionPaused() : ux.reduced())) {
          const L = anim.path.getTotalLength();
          anim.dots.forEach((d, i) => { const u = ((t / 2600) + i / anim.dots.length) % 1, p = anim.path.getPointAtLength(u * L); d.setAttribute('cx', p.x); d.setAttribute('cy', p.y); });
          anim.wave.setAttribute('stroke-dashoffset', String(-(t / 28) % 16));
        }
        raf = requestAnimationFrame(loop);
      };
      draw();
      raf = requestAnimationFrame(loop);
      if (ux.animates) ux.animates();
      const offMotion = ux.onMotion ? ux.onMotion(() => { if (anim && ux.motionPaused && ux.motionPaused()) anim.wave.setAttribute('stroke-dashoffset', '0'); }) : () => {};
      const offTier = ux.onTier ? ux.onTier(() => { if ((ux.tier() === 'compact') !== headForm) { drawHead(); mark(); } }) : () => {};      // the larger drawing has a form for phones
      stop = () => { offTier(); outputChart.destroy(); cancelAnimationFrame(raf); offMotion(); if (benchOff) benchOff(); BL.bench.unmount(); };
    },
    leave() { if (stop) { stop(); stop = null; } },
  };
})();
