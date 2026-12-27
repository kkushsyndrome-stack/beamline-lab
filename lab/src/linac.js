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

  // ---------- the drawings: made in the pixels of their box, so that words keep their size at every width ----------
  // Each drawing is written in units of its own; a frame turns units into pixels: X and Y a point, path() an outline, and rect, line and
  // circle a shape (a thin plate keeps 3 px). The colours are the classes of styles/55-linac.css.
  const px = n => Math.round(n * 100) / 100;
  function frameOf(x0, y0, ox, oy, sx, sy) {
    const X = u => px(ox + (u - x0) * sx), Y = v => px(oy + (v - y0) * sy);
    // the letters used are M L H V (a place), h v l a (from the last point) and z
    const path = d => {
      const t = d.match(/[a-zA-Z]|-?[\d.]+/g), out = []; let c = '', i = 0;
      const n = () => parseFloat(t[i++]);
      while (i < t.length) {
        if (/[a-zA-Z]/.test(t[i])) { c = t[i++]; if (c === 'z' || c === 'Z') { out.push('Z'); continue; } }
        if (c === 'M' || c === 'L') out.push(c, X(n()), Y(n())); else if (c === 'H') out.push(c, X(n())); else if (c === 'V') out.push(c, Y(n()));
        else if (c === 'h') out.push(c, px(n() * sx)); else if (c === 'v') out.push(c, px(n() * sy)); else if (c === 'l') out.push(c, px(n() * sx), px(n() * sy));
        else if (c === 'a') out.push(c, px(n() * sx), px(n() * sy), n(), n(), n(), px(n() * sx), px(n() * sy)); else i++;
      }
      return out.join(' ');
    };
    return { X: X, Y: Y,
      path: (d, cls) => S('path', { d: path(d), class: cls }),
      rect: (x, y, w, hh, cls, r) => { const t = Math.max(3, hh * sy); return S('rect', { x: X(x), y: px(oy + (y + hh / 2 - y0) * sy - t / 2), width: px(w * sx), height: px(t), rx: r ? px(r * Math.min(sx, sy)) : 0, class: cls }); },
      line: (x1, y1, x2, y2, cls) => S('line', { x1: X(x1), y1: Y(y1), x2: X(x2), y2: Y(y2), class: cls }),
      circle: (x, y, r, cls) => S('circle', { cx: X(x), cy: Y(y), r: px(Math.max(3, r * Math.min(sx, sy))), class: cls }) };
  }
  const zone = (x, y, w, hh) => S('rect', { class: 'zone', x: px(x), y: px(y), width: px(w), height: px(hh), rx: 3 });
  // a word of a drawing, in pixels; the buttons carry their own names, so no word is read out by itself
  const word = (x, y, text, anchor, cls) => S('text', { x: px(x), y: px(y), class: 'lbl' + (cls ? ' ' + cls : ''), 'text-anchor': anchor || 'start', 'aria-hidden': 'true', text: text });
  let pen = null;
  function wide(text, size) { try { if (!pen) pen = document.createElement('canvas').getContext('2d'); pen.font = '600 ' + size + 'px ' + (BL.css('--font-d') || 'sans-serif'); return pen.measureText(text).width; } catch (e) { return text.length * size * 0.5; } }
  // a part you can choose: a button with its stage in the name. The parts of a drawing are one Tab stop; the arrow keys move between them
  const part = (id, name, kids) => S('g', { class: 'part', 'data-part': id, tabindex: '-1', role: 'button', 'aria-pressed': 'false', 'aria-label': name + ', stage ' + (PARTS[id].stage + 1) }, kids);
  // a piece that lights up with its part and takes a click, but is no button of its own (too small, or named beside the drawing)
  const quiet = (id, kids, move) => S('g', { class: 'part', 'data-part': id, 'aria-hidden': 'true', transform: move || null }, kids);
  // the number of a stage, as on the bar
  const ring = (x, y, id, cls) => S('g', { class: 'ring' + (cls ? ' ' + cls : ''), 'data-part': id, 'aria-hidden': 'true' }, S('circle', { cx: px(x), cy: px(y), r: px(BL.ui.px(8.5)) }), S('text', { x: px(x), y: px(y + BL.ui.px(4.2)), 'text-anchor': 'middle', class: 'lbl', text: String(PARTS[id].stage + 1) }));
  const HEAD = ['target', 'primary', 'filter', 'chamber', 'mirror', 'jaws', 'mlc', 'applicator'];
  const grad = (id, cls) => S('linearGradient', { id: id, x1: 0, y1: 0, x2: 0, y2: 1 }, S('stop', { offset: '0', class: cls + '-a' }), S('stop', { offset: '1', class: cls + '-b' }));
  // the gradients carry the name of their drawing, so that a hidden drawing never takes them from the one shown
  function begin(svg, W, H, own, el) {
    BL.clear(svg); svg.setAttribute('viewBox', '0 0 ' + px(W) + ' ' + px(H)); svg.setAttribute('data-own', own);
    svg.appendChild(S('defs', null, grad(own + '-metal', 'g-metal'), grad(own + '-heavy', 'g-heavy'), grad(own + '-copper', 'g-copper'), grad(own + '-beam', el ? 'g-electron' : 'g-photon')));
  }

  // ---------- drawing 1: the whole machine ----------
  // On a phone, and where the stage is low, the words that name the hardware move to where there is room; with large words on a small drawing only the numbers stay
  // (the bar and the words beside the drawing name them).
  function drawMachine(svg, W, H, st) {
    const u = BL.ui.px(1), small = Math.min(W - 16, (H - 16) / 404 * 1.35 * 880) < 0.66 * 880 * u, named = W >= 280 * u, el = st.mode === 'e', fs = 12 * u, put = e => svg.appendChild(e);
    begin(svg, W, H, 'lx1', el);
    const top = small && named ? fs + 10 : 8, room = H - top - 8, sy = Math.min(room / 404, (W - 16) / 880 * (small ? 1.6 : 1.35)), sx = Math.min((W - 16) / 880, sy * 1.35);
    const F = frameOf(34, 92, (W - 880 * sx) / 2, top + (room - 404 * sy) / 2, sx, sy), X = F.X, Y = F.Y;
    put(F.line(20, 486, 930, 486, 'k-floor'));
    // casework
    put(F.rect(40, 96, 170, 390, 'k-case', 6));
    put(F.path('M210 96 H760 a14 14 0 0 1 14 14 V300 a8 8 0 0 1 -8 8 H602 a8 8 0 0 1 -8 -8 V206 H210 Z', 'k-case'));
    if (!small) { put(word(X(48), Y(486) - 5, 'STAND', 'start', 'cap')); put(word(X(400), Y(206) + fs + 6, 'GANTRY ARM', 'start', 'cap')); }
    // modulator
    put(part('modulator', 'Modulator', [zone(X(60), Y(372), 130 * sx, 88 * sy + (small && named ? fs + 2 : 0)), F.rect(60, 372, 130, 88, 'hit k-metal', 4), F.path('M74 446 h14 v-34 h18 v34 h14 v-34 h18 v34 h14 v-34 h18 v34 h8', 'k-ink'),
      named ? word(X(125), small && 26 * sy >= fs ? Y(486) - 4 : Y(372) + fs + (small ? 0 : 3), 'Modulator', 'middle') : null]));
    // RF source (in the small form its name stands beside the stand, for the two boxes leave it no room)
    const rw = Math.max(24, 78 * sx);
    put(F.line(125, 372, 125, 348, 'k-pipe'));
    put(part('rfsource', 'RF source', [zone(X(125) - rw / 2, Y(236), rw, 112 * sy), F.rect(86, 236, 78, 112, 'hit k-metal', 8), F.circle(125, 262, 12, 'k-ink'), F.circle(125, 322, 12, 'k-ink'), F.line(125, 274, 125, 310, 'k-ink'),
      named ? (small ? [S('line', { x1: X(166), y1: Y(310), x2: X(210) + 3, y2: Y(310), class: 'k-lead' }), word(X(210) + 6, Y(310) + 4 * u, 'RF source')] : word(Math.min(X(133), X(210) - 3 - wide('RF source', fs)), Y(230), 'RF source')) : null]));
    // transmission waveguide with circulator (the run is drawn apart from its button: a button around the whole run would lie over the gun)
    const run = 'M125 236 V150 H232 V124 H290', cr = Math.max(3, 15 * Math.min(sx, sy)), cw = Math.max(24, 30 * sx), ch = Math.max(24, 30 * sy), gw = Math.max(24, 44 * sx), gh = Math.max(24, 28 * sy);
    put(quiet('rfguide', [F.path(run, 'hit k-duct'), F.path(run, 'k-bore')]));
    put(part('rfguide', 'Circulator', [zone(Math.min(X(178) - cw / 2, X(289) - gw - cw - 1), Y(150) - ch / 2, cw, ch), F.circle(178, 150, 15, 'hit k-metal'), F.path('M170 150 a8 8 0 1 1 8 8', 'k-ink'), F.path('M178 162 l-5 -5 M178 162 l5 -4', 'k-ink'),
      named ? (small ? [S('line', { x1: X(178), y1: Y(96) - 1, x2: X(178), y2: px(Y(150) - cr - 1), class: 'k-lead' }), word(X(240) - 10, Y(96) - 5, 'Circulator', 'end')] : word(Math.min(X(178) + wide('Circulator', fs) / 2, X(210) - 5), Y(150) - cr - 6, 'Circulator', 'end')) : null]));
    const wave = put(F.path(run, 'k-wave'));
    // gun: its number and its name side by side under it
    const gx = small ? Math.max(X(226), X(160) + 17.5 * u) : X(232), gy = Y(small ? 168 : 164) + fs + 2, gt = small ? gx + 8.5 * u + 4 : Math.max(X(262) - wide('Gun', fs) / 2, gx + 8.5 * u + 4);
    put(part('gun', 'Electron gun', [zone(X(289) - gw, Y(150) - gh / 2, gw, gh), F.path('M246 136 h34 l10 8 v12 l-10 8 h-34 z', 'hit k-metal'), F.path('M254 142 v16 M254 150 h10', 'k-ink'), named ? word(gt, gy, 'Gun') : null]));
    // accelerating guide
    const cells = [], gdh = Math.max(24, 54 * sy);
    for (let i = 0; i < 12; i++) cells.push(F.rect(292 + i * 25, 132, 21, 36, 'k-copper', 6));
    for (let i = 0; i < 11; i++) cells.push(F.rect(309 + i * 25, 122, 12, 9, 'k-copper', 2));
    put(part('guide', 'Accelerating waveguide', [zone(X(290), Y(145) - gdh / 2, 308 * sx, gdh), F.rect(288, 118, 310, 54, 'hit k-vac', 6), cells, named ? (small ? word(X(240), Y(96) - 5, 'Accelerating waveguide') : word(X(443), Y(172) + fs + 3, 'Accelerating waveguide', 'middle')) : null]));
    // bending magnet
    put(part('bend', 'Bending magnet', [zone(X(612), Y(108), 146 * sx, 102 * sy - 1), F.path('M612 108 h120 a26 26 0 0 1 26 26 v50 a26 26 0 0 1 -26 26 h-120 z', 'hit k-metal'),
      named ? (small ? word(Math.min(W - 4, Math.max(X(800), X(240) + wide('Accelerating waveguide', fs) + 14 + wide('Bending magnet', fs))), Y(96) - 5, 'Bending magnet', 'end') : [word(X(790), Y(134), 'Bending'), word(X(790), Y(134) + fs + 2, 'magnet'), F.line(760, 140, 786, 134, 'k-lead')]) : null]));
    // treatment head (schematic; the drawing of the head has the detail)
    const hx = 684, iy = 404, bits = [];
    bits.push(quiet(el ? 'filter' : 'target', [F.rect(el ? hx + 22 : hx - 11, 212, 22, 6, 'hit k-heavy')]));
    bits.push(quiet('primary', [F.path(`M${hx - 40} 222 h36 l-6 20 h-30 z M${hx + 40} 222 h-36 l6 20 h30 z`, 'hit k-heavy')]));
    bits.push(quiet('filter', [el ? F.rect(hx - 14, 246, 28, 3, 'hit k-metal') : st.fff ? F.rect(hx - 14, 250, 28, 2, 'hit k-metal') : F.path(`M${hx - 16} 254 h32 l-16 -12 z`, 'hit k-metal')]));
    bits.push(quiet('chamber', [F.rect(hx - 22, 258, 44, 5, 'hit k-vac')]));
    bits.push(quiet('jaws', [F.path(`M${hx - 46} 270 h34 v14 h-34 z M${hx + 46} 270 h-34 v14 h34 z`, 'hit k-heavy')]));
    bits.push(quiet('mlc', [F.path(`M${hx - 46} 288 h31 v10 h-31 z M${hx + 46} 288 h-31 v10 h31 z`, 'hit k-heavy')]));
    if (el) bits.push(quiet('applicator', [F.path(`M${hx - 30} 308 h8 v64 h10 v5 h-18 z M${hx + 30} 308 h-8 v64 h-10 v5 h18 z`, 'hit k-metal')]));
    // the beam to the patient
    put(F.path(`M${hx} 215 L${hx - 26} ${iy + 30} H${hx + 26} Z`, 'k-beam'));
    put(F.line(hx, 200, hx, iy + 40, 'k-axis'));
    // the pieces of the head are too small here to press one by one: together they are one button, which leads to the drawing of the head
    put(S('g', { class: 'headall', tabindex: '-1', role: 'button', 'aria-label': 'Treatment head, drawn larger, stages 6 to 9' }, zone(X(600), Y(212), (small ? 174 : 308) * sx, 94 * sy),
      named ? (small ? [word(X(588), Y(250), 'Treatment head', 'end'), word(X(588), Y(250) + fs + 2, 'drawn larger', 'end', 'dim')] : [word(X(782), Y(252), 'Treatment head'), word(X(782), Y(252) + fs + 3, 'drawn larger', 'start', 'dim')]) : null));
    put(S('g', { class: 'headbits' }, bits));
    // couch and patient
    put(F.rect(560, iy + 22, 330, 9, 'k-metal', 3)); put(F.rect(800, iy + 31, 46, 51, 'k-case'));
    put(S('ellipse', { cx: X(hx + 10), cy: Y(iy - 2), rx: px(96 * sx), ry: px(24 * sy), class: 'k-vac' }));
    put(F.line(210, iy, 900, iy, 'k-dash'));
    if (named) put(word(X(214), small ? Y(iy) + fs + 2 : Y(iy) - 6, 'gantry rotation axis', 'start', 'dim'));
    put(part('patient', 'Isocentre', [zone(X(hx) - 14, Y(iy) - 14, 28, 28), F.circle(hx, iy, 7, 'hit k-iso'), named ? (small ? word(X(588), Y(iy) - 5, 'Isocentre', 'end') : [word(X(hx + 110), Y(iy - 30), 'Isocentre'), F.line(hx + 14, iy - 9, hx + 106, iy - 33, 'k-lead')]) : null]));
    put(F.path(`M${hx - 62} 215 v${iy - 215} M${hx - 67} 215 h10 M${hx - 67} ${iy} h10`, 'k-lead'));
    if (named) put(word(X(hx - 70), Y(small ? 344 : 330), '100 cm', 'end', 'dim'));
    // the electrons: gun, guide, loop, target
    const way = put(F.path('M282 150 H640 a30 30 0 0 1 30 30 a22 22 0 0 1 -22 22 a26 26 0 0 1 -26 -26 a34 34 0 0 1 34 -34 a28 28 0 0 1 28 28 V212', 'k-way')), dots = [];
    for (let i = 0; i < 9; i++) dots.push(put(S('circle', { r: small ? 2.4 : 3.2, class: 'k-dot' })));
    if (way.getTotalLength) { const L = way.getTotalLength(); dots.forEach((d, i) => { const p = way.getPointAtLength(i / dots.length * L); d.setAttribute('cx', px(p.x)); d.setAttribute('cy', px(p.y)); }); }
    // the numbers of the stages; those of the head stand in a column of their own beside it
    const at = { modulator: small || 130 * sx - wide('Modulator', fs) < 24 * u ? [60, 416] : [60, 372], rfsource: [86, 236], guide: [598, 118], patient: [hx + 10, 430] };
    const step = Math.max(18 * u, 24 * sy), rx = X(hx + 72) + (small ? 2 : 0), y0 = Y(258) - 1.5 * step;
    [['target', el ? 46 : 14, 215], ['primary', 42, 232], ['chamber', 24, 261], ['jaws', 48, 284]].forEach((q, i) => { put(S('line', { x1: rx, y1: px(y0 + i * step), x2: X(hx + q[1]), y2: Y(q[2]), class: 'k-lead' })); put(ring(rx, y0 + i * step, q[0], 'of-head')); });
    put(ring(X(758), small ? Math.min(Y(146), y0 - 18 * u) : Y(108), 'bend'));
    // the applicator is of stage 9 as the jaws are: its own number only where it fits above the 10
    const ya = Math.max(Y(344), y0 + 3 * step + 18 * u); if (el && ya + 18 * u <= Y(430)) put(ring(X(hx + 46), ya, 'applicator', 'of-head'));
    put(small ? ring(X(160), Y(178), 'rfguide') : ring(X(178), Y(150) + cr + 10 * u, 'rfguide')); put(ring(gx, gy - 4.2 * u, 'gun'));
    for (const k of Object.keys(at)) put(ring(X(at[k][0]), Y(at[k][1]), k));
    return { way: way, dots: dots, wave: wave };
  }

  // ---------- drawing 2: the treatment head ----------
  // In section the pieces stand at their distance from the source (8.6 units to the centimetre, the source at 44), and their names stand
  // in a column beside them, never closer than a finger needs; taken apart, each piece has a row of the same height, in beam order.
  function headParts(st) {
    const el = st.mode === 'e', cx = 262, k = 8.6, D = d => 44 + d * k, half = d => d * 0.105 * k;       // a 21 cm wide field at 100 cm
    const bump = st.beam === 'mv6' ? 20 : st.beam === 'mv10' ? 27 : 34, L = [];
    const leaves = F => { const out = []; for (let i = 0; i < 9; i++) { const x = cx - half(47) - 12 - (i % 3) * 5; out.push(F.rect(x - 70, D(47) + i * 6.6, 70, 5.4, 'hit k-heavy')); out.push(F.rect(2 * cx - x, D(47) + i * 6.6, 70, 5.4, 'hit k-heavy')); } return out; };
    // [part, its words, top and bottom, the right edge, the shapes]
    L.push(['target', el ? 'Target (moved aside)' : 'Target', D(0), D(0) + 7, el ? 100 : 20, F => [F.rect(el ? cx + 60 : cx - 20, D(0), 40, 7, 'hit k-heavy')]]);
    L.push(['primary', 'Primary collimator', D(1.6), D(8), 120, F => [F.path(`M${cx - 120} ${D(1.6)} H${cx - half(1.6) - 5} L${cx - half(8) - 9} ${D(8)} H${cx - 120} Z M${cx + 120} ${D(1.6)} H${cx + half(1.6) + 5} L${cx + half(8) + 9} ${D(8)} H${cx + 120} Z`, 'hit k-heavy')]]);
    if (el) L.push(['filter', 'Scattering foils', D(9.6), D(12), 30, F => [F.rect(cx - 26, D(9.6), 52, 3, 'hit k-metal'), F.path(`M${cx - 30} ${D(12)} h60 l-22 -5 h-16 z`, 'hit k-metal')]]);
    else if (st.fff) L.push(['filter', 'No filter (thin plate)', D(11), D(11) + 3, 34, F => [F.rect(cx - 34, D(11), 68, 3, 'hit k-metal')]]);
    else L.push(['filter', 'Flattening filter', D(12.6) - 4 - bump, D(12.6), 36, F => [F.path(`M${cx - 36} ${D(12.6)} h72 v-4 l-36 -${bump} l-36 ${bump} z`, 'hit k-metal')]]);
    L.push(['chamber', 'Monitor chambers', D(14.6), D(15.6) + 5, 56, F => [F.rect(cx - 56, D(14.6), 112, 5, 'hit k-vac'), F.rect(cx - 56, D(15.6), 112, 5, 'hit k-vac')]]);
    L.push(['mirror', 'Mirror and lamp', D(18), D(23), 44, F => [F.line(cx - 44, D(23), cx + 44, D(18), 'hit k-glass'), F.circle(cx - 96, D(20.5), 7, 'hit k-lamp')]]);
    L.push(['jaws', 'Jaws, two pairs', D(28), D(37.4) + 7.6 * k, 124, F => [F.path(`M${cx - 124} ${D(28)} H${cx - half(28) - 3} L${cx - half(36) - 3} ${D(36)} H${cx - 124} Z M${cx + 124} ${D(28)} H${cx + half(28) + 3} L${cx + half(36) + 3} ${D(36)} H${cx + 124} Z`, 'hit k-heavy'), F.rect(cx - 76, D(37.4), 152, 7.6 * k, 'hit k-behind')]]);
    L.push(['mlc', 'Multileaf collimator', D(47), D(47) + 58.2, half(47) + 92, leaves]);
    if (el) L.push(['applicator', 'Electron applicator', D(56), 593, 96, F => [F.path(`M${cx - 96} ${D(56)} h30 v16 h-30 z M${cx + 96} ${D(56)} h-30 v16 h30 z`, 'hit k-metal'), F.path(`M${cx - 84} 586 h26 v7 h-26 z M${cx + 84} 586 h-26 v7 h26 z`, 'hit k-metal')]]);
    L.push(['patient', 'Isocentre plane', 604, 616, 110, F => [F.line(cx - 110, 610, cx + 110, 610, 'k-plane'), F.circle(cx, 610, 6, 'hit k-iso')]]);
    return { list: L.map(q => ({ id: q[0], name: q[1], a: q[2], b: q[3], m: (q[2] + q[3]) / 2, right: q[4], shapes: q[5] })), cx: cx, D: D, half: half };
  }
  function drawHead(svg, W, H, st, exploded) {
    const u = BL.ui.px(1), P = headParts(st), L = P.list, n = L.length, fs = (W < 300 * u ? 12 : 13) * u, put = e => svg.appendChild(e);
    begin(svg, W, H, 'lx2', st.mode === 'e');
    // across: the distances, the picture, the numbers, the names
    const names = Math.max(...L.map(q => wide(q.name, fs))) + 10, dist = wide('100 cm', 12 * u) + 18, ruler = !exploded && W - dist - 20 - names >= 44, scale = ruler ? dist : 8;     // no scale where the names need its room
    const top = exploded ? Math.max(16, Math.min(28 * u, H - 4 - 24 * n)) : 24 * u + 6, foot = exploded ? 4 : 18 * u;
    let num = 24 * u, pw = Math.min(W - scale - 14 - num - names - 6, 248 / 566 * (H - top - foot) * 1.5);
    if (pw < 80) { pw += num; num = 0; } pw = Math.max(44, pw);
    const ox = Math.max(0, (W - scale - pw - 14 - num - names) / 2), mid = ox + scale + pw / 2, lx = ox + scale + pw + 14, ux = pw / 248, uy = (H - top - foot) / 566, rh = (H - top - foot) / n;
    const F = frameOf(P.cx, 44, mid, top, ux, uy), rowY = i => top + (i + 0.5) * rh, ys = [];
    // where each name stands: at its piece in section, pushed apart so that no two are closer than 24 px
    const gap = Math.max(24, fs + 8), last = H - gap / 2 - 1;
    L.forEach((q, i) => ys.push(exploded ? rowY(i) : Math.max(F.Y(q.m), i ? ys[i - 1] + gap : 0)));
    if (!exploded) { ys[n - 1] = Math.min(ys[n - 1], last); for (let i = n - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap); }
    // the beam, and the electrons that come in
    if (exploded) {
      const e = L.map((q, i) => [rowY(i), q.id === 'patient' ? 62 : q.id === 'target' ? 0 : P.half((q.m - 44) / 8.6)]), side = s => e.map(p => px(mid + s * p[1] * ux) + ' ' + px(p[0]));
      put(S('path', { class: 'k-beam', d: 'M' + side(-1).concat(side(1).reverse()).join(' L') + ' Z' }));
    } else put(F.path(`M${P.cx} 44 L${P.cx - P.half(58)} ${P.D(58)} L${P.cx - 62} 610 H${P.cx + 62} L${P.cx + P.half(58)} ${P.D(58)} Z`, 'k-beam'));
    const y0 = exploded ? rowY(0) - 4 : F.Y(44), long = 'electrons from the bending magnet';
    put(S('line', { x1: px(mid), y1: 2, x2: px(mid), y2: px(H - 3), class: 'k-axis' }));
    put(S('path', { d: `M${px(mid)} 2 V${px(y0 - 5)}`, class: 'k-electron' })); put(S('path', { d: `M${px(mid - 5)} ${px(y0 - 9)} l5 8 l5 -8 Z`, class: 'k-tip' }));
    // the words beside the arrow go to its left where the first name comes too close
    { const text = wide(long, 12 * u) < W - mid - 18 ? long : 'electrons', left = ys[0] - fs * 0.7 < 16 * u && mid - 12 - wide('electrons', 12 * u) > 0; put(word(left ? mid - 12 : mid + 12, 12 * u, left ? 'electrons' : text, left ? 'end' : 'start', 'dim')); }
    // the distances from the source
    if (ruler) {
      const rx = ox + scale - 8, every = F.Y(P.D(10)) - F.Y(P.D(0)) < 17 * u ? 20 : 10;
      put(S('line', { x1: px(rx), y1: F.Y(44), x2: px(rx), y2: F.Y(P.D(58)), class: 'k-lead' }));
      for (let d = 0; d <= 50; d += every) { put(S('line', { x1: px(rx - 5), y1: F.Y(P.D(d)), x2: px(rx), y2: F.Y(P.D(d)), class: 'k-lead' })); put(word(rx - 9, F.Y(P.D(d)) + 4 * u, d + ' cm', 'end', 'dim')); }
      put(S('path', { d: `M${px(rx - 7)} ${px(F.Y(P.D(60)) + 3)} l14 -6 M${px(rx - 7)} ${px(F.Y(P.D(62)) + 3)} l14 -6`, class: 'k-lead' }));
      put(word(rx - 9, F.Y(610) + 4 * u, '100 cm', 'end', 'dim'));
    }
    // each piece, its line, its number and its name
    L.forEach((q, i) => {
      const y = ys[i], from = exploded ? y : F.Y(q.m), x1 = mid + q.right * ux + 4, own = exploded ? frameOf(P.cx, q.m, 0, 0, ux, Math.min(uy, rh * 0.72 / (q.b - q.a))) : F;
      put(part(q.id, q.name, [exploded ? zone(ox + 2, y - rh / 2, lx + num + names - ox - 4, rh) : zone(lx - 2, y - gap / 2, num + names, gap), word(lx + num, y + fs * 0.34, q.name, 'start', fs > 12.5 * u ? 'big' : '')]));
      if (lx - 6 > x1) put(S('path', { d: `M${px(x1)} ${px(from)} H${px(Math.max(x1, lx - 10))} L${px(lx - 3)} ${px(y)}`, class: 'k-lead' }));
      put(quiet(q.id, q.shapes(own), exploded ? 'translate(' + px(mid) + ',' + px(y) + ')' : null));
      if (num) put(ring(lx + 9.5 * u, y, q.id));
    });
  }

  // ---------- the pulse train ----------
  function drawPulses(svg, W, H) {
    const u = BL.ui.px(1), fs = 13 * u, x0 = 16, x1 = W - 16, gap = (x1 - x0) * 0.27, y1 = Math.round(H * 0.66), y0 = Math.round(H * 0.24), at = i => px(x0 + (x1 - x0) * 0.08 + i * gap), put = e => svg.appendChild(e);
    begin(svg, W, H, 'lx3', false);
    put(S('line', { x1: x0, y1: y1, x2: x1, y2: y1, class: 'k-ruler' }));
    for (let i = 0; i < 4; i++) put(S('rect', { x: at(i), y: y0, width: 5, height: y1 - y0, class: 'k-pulse' }));
    put(S('path', { d: `M${at(1) + 2.5} ${y0 - 6} l-5 -9 M${at(1) + 2.5} ${y0 - 6} l5 -9`, class: 'k-ruler' })); put(word(at(1) + 14, y0 - 6, 'about 5 μs wide', 'start', 'big'));
    put(S('path', { d: `M${at(0) + 2.5} ${y1 + 18} H${at(1) + 2.5} M${at(0) + 2.5} ${y1 + 12} v12 M${at(1) + 2.5} ${y1 + 12} v12`, class: 'k-ruler' }));
    put(word((at(0) + at(1)) / 2 + 2.5, y1 + 24 + fs, 'about 5 ms', 'middle', 'big')); put(word(x1, y1 + 24 + fs, 'time', 'end', 'big dim'));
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
    goal: 'Visit all ten stages, from the pulse in the modulator to the isocentre: click the parts in the drawing or the numbers of the stage bar.',
    steps: ['Choose stage 1, the modulator', 'Follow the beam stage by stage, in order', 'End at the isocentre'],
    hint: 'The numbers on the drawing are those of the stage bar, in beam order.',
    learn: 'A medical linac is a chain: pulsed power makes microwaves, the microwaves accelerate electrons, a magnet turns them onto a target, and the X-rays are flattened, monitored and shaped on the way to the patient.',
    stars: ['All ten stages visited', 'Followed in beam order', 'Looked at electron mode as well'] });
  S2.mission({ id: 'linac-filter', section: 'linac', title: 'See what the flattening filter does', level: 2, preset: 'x6',
    goal: 'Open the tab On the bench, run the 6 MV head with the filter in, then with the filter out, and compare the flatness of the field at the exit plane.',
    steps: ['Open the tab On the bench and press Run', 'Take the filter out in the controls', 'Run again and compare the flatness'],
    hint: 'A full run needs a minute or two: only about one electron in a hundred makes a photon that gets out.',
    learn: 'The raw X-ray beam is peaked on the axis; the flattening filter trades dose rate for a flat profile at the reference depth, which is why filter-free beams are several times more intense but peaked.',
    stars: ['Both runs compared', 'The filtered field is the flatter', 'Without it, at least 1.5 times less flat'] });
  const FILT = { runs: {}, last: {} };          // last: the finished runs as the read-outs show them, each with its field
  BL.linacMission = FILT;
  // Starting a linac mission puts the page back to its own set-up (the saved beam, filter, part and field are dropped; the preset is applied
  // when the page is entered again) and forgets the head runs of earlier visits, so that a run made before Start is not compared or credited.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'linac') return;
    FILT.runs = {}; FILT.last = {};
    try { BL.store.set('linac', {}); } catch (e) { /* storage may be unavailable */ }
  });
  // the flatness of a finished run of the head; the mission completes when the same beam has been run with and without the filter
  BL.linacFlat = function (beam, fff, flat) {
    FILT.runs[beam + (fff ? '-out' : '-in')] = flat;
    const a = FILT.runs[beam + '-in'], b = FILT.runs[beam + '-out'];
    if (isFinite(a) && isFinite(b)) S2.done('linac-filter', { stars: S2.stars([true, a < b, b >= 1.5 * a]), value: b / a, unit: 'times less flat without the filter', note: 'flatness ' + (100 * a).toFixed(1) + '% with it, ' + (100 * b).toFixed(1) + '% without' });
  };
  let stop = null;
  const TOPICS = [['head', 'The machine'], ['pulses', 'Pulses'], ['bench', 'On the bench']];
  // a set-up says everything the page shows: what it does not name is as the page first opens
  const FIRST = { mode: 'x', beam: 'mv6', ebeam: '9', fff: false, part: 'guide', field: 40, low: 'head', headView: undefined };
  // The last machine in the store seeds a plain visit. Back and Forward need the
  // controls of that particular visit, even after opening the same set-up twice.
  const entry = () => { try { return typeof history.state?.bl === 'number' ? history.state : null; } catch (e) { return null; } };
  function matchingVisit(v, saved, arg) {
    // Clearing the store or starting a mission drops the group and retires all its old visits.
    return v && saved.historyGroup && v.historyGroup === saved.historyGroup &&
      (v.preset === arg || ((arg === 'pulses' || arg === 'bench') && v.low === arg)) &&
      LPRESETS.some(p => p.id === v.preset) && (v.mode === 'x' || v.mode === 'e') &&
      BEAMS.x.some(b => b[0] === v.beam) && BEAMS.e.some(b => b[0] === v.ebeam) &&
      typeof v.fff === 'boolean' && Object.prototype.hasOwnProperty.call(PARTS, v.part) && [10, 20, 30, 40].includes(v.field);
  }
  // the sentence beside the drawing: the first about the part, or the one that fits the beam where the part is out of it or is another piece
  const LINE = {};
  { const lines = k => (PARTS[k].what + ' ' + PARTS[k].does).replace(/\.\s+/g, '.\n').split('\n'), of = (k, re) => lines(k).find(s => re.test(s)) || lines(k)[0];
    for (const k of Object.keys(PARTS)) LINE[k] = [k, lines(k)[0]];
    LINE['target-e'] = ['target', of('target', /^For electron treatments/)]; LINE['filter-e'] = ['filter', of('filter', /^For electrons/)]; LINE['filter-fff'] = ['filter', of('filter', /filter removed/)]; }
  const lineOf = st => { const k = st.part + (st.mode === 'e' ? '-e' : st.fff ? '-fff' : ''); return LINE[k] ? k : st.part; };
  const ofStage = (i, electrons) => Object.keys(PARTS).find(k => PARTS[k].stage === i && (k !== 'applicator' || electrons));
  BL.views.linac = {
    enter(root, arg) {
      const ux = BL.ui, saved = BL.store.get('linac', {}) || {}, here = entry(), group = saved.historyGroup || Date.now();
      const visit = here && matchingVisit(here.linac, saved, arg) ? here.linac : null;
      const pre = LPRESETS.find(p => p.id === (visit ? visit.preset : arg)), place = arg !== 'head' && TOPICS.find(t => t[0] === arg);
      const st = Object.assign({}, FIRST, visit || saved);
      if (place) st.low = arg; else if (pre) st.low = 'head';          // the address says which topic shows
      if (!TOPICS.some(t => t[0] === st.low)) st.low = 'head';
      if (['section', 'exploded'].indexOf(st.headView) < 0) st.headView = undefined;
      const save = () => {
        const data = { mode: st.mode, beam: st.beam, ebeam: st.ebeam, fff: st.fff, part: st.part, field: st.field, low: st.low, headView: st.headView, preset: pre ? pre.id : null, historyGroup: group };
        BL.store.set('linac', data);
        const now = entry();
        if (pre && here && now && now.bl === here.bl) {
          try { history.replaceState(Object.assign({}, now, { linac: data }), '', location.href); } catch (e) { /* the store still holds the last machine */ }
        }
      };
      const wb = ux.workbench({ id: 'linac', eyebrow: 'Physics lab', title: 'The linear accelerator', stageTitle: 'Linear accelerator',
        purpose: 'From mains power to a beam at the isocentre: a generic isocentric linac, part by part. Choose a part in the drawing or step through the ten stages, then run the treatment head on the bench.',
        presets: { view: 'linac', current: pre ? pre.id : undefined },
        limits: 'The machine drawn is a teaching composite with a horizontal guide and a 270° bending magnet. It is not the design of any manufacturer, and the distances in the head figure show the order of the parts, not one machine’s dimensions. The bench run is a two-dimensional slice of the head with the engine’s own transport; it shows the principle (what the filter does to the beam), not a commissioned head model.',
        about: [h('p', { text: 'Typical values for depth of maximum, dose at 10 cm and the electron ranges are those printed in the IAEA handbook (tables 6.4 and 8.2; the 15 MV values and the 9 MeV row are typical or interpolated, as marked). The mean photon energy is that of the generic beam of this program.' }),
          h('p', { text: 'Generic here means a single, textbook arrangement. Real designs differ in the RF source, the guide, the bending system, the beam-flattening choice and the collimators; the Treatment machines section shows named designs side by side.' })] });
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      if (arg && !pre && !place && BL.unknownArg) BL.unknownArg('linac', arg);
      // The workbench applies a fresh set-up on load. A reload of this very
      // entry already has its values. A deliberate Reset always reapplies FIRST.
      const put = () => { Object.assign(st, FIRST, pre.set); save(); };
      if (!pre) wb.setup(null, () => {});
      else if (!wb.setup(pre.id, visit && BL.navKind() === 'load' ? save : put)) {
        if (visit) save();
        else if (saved.preset !== pre.id || (here && here.linac)) put();
      }
      const visited = new Set(), seen = { seq: 0, modes: new Set([st.mode]) };
      const phone = () => !!(ux.tier && ux.tier() === 'compact'), headView = () => st.headView || (phone() ? 'exploded' : 'section');
      const predMean = S2.predictNow({ id: 'linac-predict', prompt: 'Predict the mean photon energy of the 6 MV beam, in MeV.', unit: 'MeV', tolerance: 0.2, relative: true }, () => (BL.SPECTRA.mv6 ? BL.SPECTRA.mv6.mean : NaN));
      const beamName = () => (st.mode === 'x' ? BEAMS.x.find(b => b[0] === st.beam)[1] : st.ebeam + ' MeV');
      const beamWords = () => beamName() + (st.mode === 'x' ? ' X-rays, flattening filter ' + (st.fff ? 'out' : 'in') : ' electrons, target moved aside, scattering foils in');
      let partSel = null, T = {};                      // T: what the topic on the stage has made
      const leaves = [];

      // ---- the chosen part
      // The mission starts on the accelerating guide (stage 4), which is not counted as visited: the trainee has to choose a stage to visit it.
      // Choosing from the list the part that is already chosen is not a visit (the list also reports a value that is only entered again);
      // a click on a part in the drawing or on the bar always is.
      function select(id, fromList) {
        if (id === 'applicator' && st.mode !== 'e') id = 'mlc';
        if (fromList && id === st.part) return;
        const p = PARTS[id], stg = p.stage;
        st.part = id; save(); drawInfo(); drawOutput(); mark(); show(id); if (partSel && partSel.value !== id) partSel.set(id);
        // on the shortest phones the words lie under the bar of buttons at the foot: they come up by just what is missing
        if (!fromList && T.now && phone() && T.now.scrollIntoView) T.now.scrollIntoView({ block: 'nearest', behavior: ux.reduced() ? 'auto' : 'smooth' });
        ux.announce(p.name + ', stage ' + (stg + 1) + ' of ' + STAGES.length + '. ' + LINE[lineOf(st)][1]);
        visited.add(stg); if (stg === seen.seq) seen.seq++;
        if (stg === 0) S2.step('linac-tour', 0);
        if (seen.seq >= 2) S2.step('linac-tour', 1);
        if (stg === STAGES.length - 1 && visited.size >= STAGES.length) S2.step('linac-tour', 2);
        S2.progress('linac-tour', visited.size / STAGES.length, visited.size + ' of ' + STAGES.length + ' stages');
        if (visited.size >= STAGES.length) S2.done('linac-tour', { stars: S2.stars([true, seen.seq >= STAGES.length, seen.modes.has('e') && seen.modes.has('x')]), value: visited.size, unit: 'stages' });
      }
      const figs = () => [T.machine, T.head].filter(Boolean);
      // the drawings, the bar and the words beside them say which part is chosen
      function mark() {
        for (const f of figs()) {
          for (const g of f.svg.querySelectorAll('.part, .ring')) { const on = g.getAttribute('data-part') === st.part; g.classList.toggle('sel', on); if (g.getAttribute('role') === 'button') g.setAttribute('aria-pressed', String(on)); }
          f.say(); f.aim();
        }
        if (!T.now) return;
        for (const b of T.flow.children) b.setAttribute('aria-pressed', String(+b.dataset.s === PARTS[st.part].stage));
        const now = lineOf(st);
        for (const x of T.now.children) { const on = x.dataset.now === now; x.classList.toggle('is-now', on); if (on) x.removeAttribute('aria-hidden'); else x.setAttribute('aria-hidden', 'true'); }
      }
      // where one drawing shows at a time, the one that holds the part comes up (the isocentre is in both)
      const pane = i => { const b = BL.$('linac-pane-switch'); if (T.panes && T.panes.panes[i] && T.panes.panes[i].hidden && b && b.set) b.set(String(i), true); };
      const show = id => { if (id !== 'patient') pane(HEAD.indexOf(id) >= 0 ? 1 : 0); };
      // from the treatment head of the whole machine to the drawing of the head: the chosen piece, or the target
      function toHead() {
        if (HEAD.indexOf(st.part) < 0) select('target'); else show(st.part);
        const go = () => {
          const g = T.head && T.head.svg.querySelector('.part[role="button"][data-part="' + st.part + '"]'); if (!g || !g.focus) return false;
          g.focus({ preventScroll: true }); if (g.scrollIntoView) g.scrollIntoView({ block: 'nearest', behavior: ux.reduced() ? 'auto' : 'smooth' });
          return true;
        };
        if (T.head && !go()) T.head.then = go;           // a drawing that has never shown is drawn first
      }
      // a drawing on the stage: drawn again when its box, the size of the words or the beam changes; the part that had the focus keeps it
      function figure(id, box, shape, label, paint, describe) {
        const svg = S('svg', { id: id, viewBox: shape }), host = h('div', { class: 'linac-fig', id: box }, svg);
        const f = { host: host, svg: svg, last: null, say: () => {}, aim: () => {}, then: null };
        const nameOf = g => g.getAttribute('data-part') || 'headall';
        const stopAt = k => { const L = Array.from(svg.querySelectorAll('[role="button"]')), of = i => L.find(g => nameOf(g) === i); return of(k) || of(st.part) || (HEAD.indexOf(st.part) >= 0 ? of('headall') : null) || L[0]; };
        let drawn = '';
        const draw = s => {
          const key = [Math.round(s.w), Math.round(s.h), ux.px(1), st.mode, st.beam, st.fff, headView()].join('|');
          if (key === drawn) return;
          drawn = key;
          const at = document.activeElement, had = at && at !== svg && svg.contains(at) ? nameOf(at) : null;
          f.last = paint(svg, s.w, s.h);
          const first = stopAt(had);
          if (first) first.setAttribute('tabindex', '0');
          if (had && first && first.focus) first.focus({ preventScroll: true });
          mark();
          if (f.then) { const go = f.then; f.then = null; go(); }
        };
        const stage = ux.stage.svg(svg, { label: label, keys: 'The arrow keys move from part to part, Enter describes the part', describe: describe, minH: 200, maxH: 760, draw: draw });
        f.say = stage.say; f.redraw = stage.redraw;
        svg.setAttribute('tabindex', '-1');              // the one Tab stop of the drawing is a part
        const roving = () => ux.roving(svg, '[role="button"]', { onActivate: g => (g.classList.contains('headall') ? toHead() : select(nameOf(g))) });
        let rove = roving();
        // the Tab stop follows the part chosen elsewhere (the bar, the list, the other drawing); while the focus is inside, it is where the focus is
        f.aim = () => {
          const at = document.activeElement, to = stopAt(null); if (!to || rove.current() === to || (at && at !== svg && svg.contains(at))) return;
          rove.off(); for (const g of svg.querySelectorAll('[role="button"]')) g.setAttribute('tabindex', g === to ? '0' : '-1'); rove = roving();
        };
        svg.addEventListener('click', ev => {
          const g = ev.target && ev.target.closest ? ev.target.closest('.headall, [data-part]') : null; if (!g || !svg.contains(g)) return;
          if (g.classList.contains('headall')) toHead(); else select(nameOf(g));
        });
        leaves.push(() => { rove.off(); stage.destroy(); });
        return f;
      }

      // ---- the panels under the stage
      function drawInfo() {
        const info = T.info; if (!info) return;
        const p = PARTS[st.part];
        BL.clear(info);
        info.appendChild(h('p', { class: 'linac-stg', text: 'Stage ' + (p.stage + 1) + ' of ' + STAGES.length + ': ' + STAGES[p.stage] }));
        info.appendChild(h('h4', { id: 'linac-part-name', tabindex: '-1', text: p.name }));
        info.appendChild(h('p', { class: 'prose', text: p.what })); info.appendChild(h('p', { class: 'prose', text: p.does }));
        if (p.numbers.length) { info.appendChild(h('p', { class: 'ui-label', text: 'Worth remembering' })); info.appendChild(h('ul', { class: 'prose' }, p.numbers.map(n => h('li', { text: n })))); }
        if (p.fails) info.appendChild(ux.callout('warn', h('p', { text: p.fails }), { title: 'When it goes wrong' }));
        if (st.part === 'bend' || st.part === 'guide' || st.part === 'rfsource') info.appendChild(h('p', { class: 'small' }, 'Named machines differ here: ', h('a', { href: '#machines-bending', text: 'the bending systems of Varian and Elekta designs' }), ' and ', h('a', { href: '#machines-gallery', text: 'the machine gallery' }), '.'));
        info.appendChild(h('p', { class: 'small' }, h('a', { href: '#questions-linac', text: 'Ten questions on the linac' })));
      }
      function drawOutput() {
        if (!T.chart) return;
        const outputNote = T.note, outputChart = T.chart;
        const key = st.mode === 'e' ? 'e' + st.ebeam : 'x' + st.beam.slice(2) + (st.fff ? 'fff' : '');
        const m = BL.beams && BL.beams.get(key), name = PARTS[st.part].name;
        if (!m) { outputNote.textContent = name + ': no registered output model for this beam. The head drawing remains schematic.'; outputChart.set({ series: [], empty: 'No registered beam model' }); return; }
        const fs = st.field, depth = m.kind === 'electron' ? 1 : 10;
        const profile = ['filter', 'primary', 'jaws', 'mlc', 'applicator', 'chamber'].includes(st.part), pts = [];
        for (let i = 0; i <= 100; i++) { const x = profile ? (i / 100 - 0.5) * fs * 1.6 : i * (m.kind === 'electron' ? 0.15 : 0.35); pts.push([x, profile ? 100 * m.oar(x, depth, fs, 100) : m.pdd(x, fs, 100)]); }
        outputChart.set({ x: { label: profile ? 'Off-axis position' : 'Depth in water', unit: 'cm' }, y: { label: profile ? 'Relative to central axis' : 'Relative to maximum', unit: '%', min: 0 }, series: [{ name: m.name, color: '--s1', pts }], label: name + ': ' + (profile ? 'profile' : 'depth dose') + ' from the registered beam model' });
        outputNote.textContent = name + ' → ' + (profile ? 'profile at ' + depth + ' cm depth' : 'depth dose') + ', ' + fs + ' × ' + fs + ' cm field, SSD 100 cm. ' + (st.mode === 'e' ? 'Target out; scattering foils in.' : 'Flattening filter ' + (st.fff ? 'out (FFF).' : 'in.')) + ' Selecting a part chooses the relevant observable; it does not perturb that component. This is the registered beam model, separate from the head Monte Carlo run. Section and exploded views are schematic and do not alter output.';
      }
      function drawReading() {
        if (!T.read) return;
        BL.clear(T.read);
        T.read.appendChild(h('p', { class: 'prose' }, h('b', { text: 'The machine. ' }), 'Energy flows left to right: the modulator pulses the RF source; microwaves travel to the guide, where electrons from the gun are accelerated; the magnet turns them onto the ' + (st.mode === 'x' ? 'target, and the X-rays are filtered, monitored and collimated on their way to the isocentre.' : 'scattering foils, which spread them into a field that the applicator shapes.')));
        T.read.appendChild(h('p', { class: 'prose' }, h('b', { text: 'The treatment head. ' }), 'In section, the head stands in beam order, with distances from the source that are typical of the order of the parts, not of any one design. The field is drawn 21 cm wide at 100 cm. The exploded view takes the pieces apart and is not to scale.'));
      }
      function drawSource() {
        if (!T.source) return;
        const src = st.mode === 'x' ? 'Depth of maximum and dose at 10 cm are typical values for a 10 × 10 cm² field at 100 cm (IAEA handbook, table 6.4; the 15 MV figures are typical values, not from that table). ' + (st.beam !== 'mv6' ? 'Above about 10 MV the head also produces neutrons.' : '') : 'Typical values (IAEA handbook, table 8.2; the 9 MeV row is interpolated). In electron mode the target is out of the beam, the foils replace the filter, an applicator is fitted, and the beam current is a hundred to a thousand times lower than for X-rays.';
        T.source.textContent = src;
      }
      // ---- the read-outs: the typical values of the beam
      function drawFacts() {
        const cut = (v, u) => String(v).replace(new RegExp('\\s*' + u + '$'), '');
        if (st.mode === 'x') {
          const t = TYPICAL[st.beam], key = st.fff && BL.SPECTRA['fff' + st.beam.slice(2)] ? 'fff' + st.beam.slice(2) : st.beam, sp = BL.SPECTRA[key];
          wb.strip.set([
            ux.tile({ id: 'linac-t-dmax', label: 'Depth of maximum', value: cut(t[0], 'cm'), unit: 'cm', sub: 'typical, 10 × 10 cm² at 100 cm' }),
            ux.tile({ id: 'linac-t-d10', label: 'Dose at 10 cm depth', value: st.fff ? 'lower' : cut(t[1], '%'), unit: st.fff ? '' : '%', sub: st.fff ? 'about 64%, not 67% (6 MV)' : 'typical, % of maximum' }),
            ux.tile({ id: 'linac-t-emean', label: 'Mean photon energy', value: sp ? BL.fmt.fix(sp.mean, 1) : '–', unit: 'MeV', sub: 'this program’s generic beam' }),
            ux.tile({ id: 'linac-t-beam', label: 'Beam', value: beamName(), sub: 'flattening filter ' + (st.fff ? 'out' : 'in') })], { lead: 0 });
        } else {
          const e = ETYP[st.ebeam];
          wb.strip.set([
            ux.tile({ id: 'linac-t-r90', label: 'R90', value: e[0], unit: 'cm', sub: 'typical' }),
            ux.tile({ id: 'linac-t-r50', label: 'R50', value: e[1], unit: 'cm', sub: 'typical' }),
            ux.tile({ id: 'linac-t-rp', label: 'Practical range', value: e[2], unit: 'cm', sub: 'typical' }),
            ux.tile({ id: 'linac-t-surf', label: 'Surface dose', value: e[3], unit: '%', sub: 'typical' }),
            ux.tile({ id: 'linac-t-beam', label: 'Electron beam', value: st.ebeam, unit: 'MeV', sub: 'target out, foils in' })], { lead: 0 });
        }
        wb.predictSlot(st.mode === 'x' && predMean.el ? predMean.el : null);
      }

      // ---- the dock: built again only when the mode or the topic changes what it holds
      const change = f => v => { f(v); save(); redraw(); };
      function controls() {
        BL.clear(wb.rail);
        wb.rail.appendChild(ux.group('Beam', [
          ux.seg({ id: 'linac-mode', label: 'Mode', items: [['x', 'X-rays'], ['e', 'Electrons']], value: st.mode, onChange: m => { st.mode = m; seen.modes.add(m); if (m === 'x' && st.part === 'applicator') st.part = 'mlc'; save(); if (st.low === 'bench') build(); else { ux.keepFocus(controls); redraw(); } } }),
          st.mode === 'x' ? ux.seg({ id: 'linac-beam', label: 'Energy', items: BEAMS.x, value: st.beam, onChange: change(b => { st.beam = b; }) }) : ux.seg({ id: 'linac-ebeam', label: 'Energy', items: BEAMS.e, value: st.ebeam, onChange: change(b => { st.ebeam = b; }) }),
          st.mode === 'x' ? ux.seg({ id: 'linac-filter', buttonId: v => 'linac-fff-' + v, label: 'Flattening filter', items: [['in', 'In'], ['out', 'Out']], value: st.fff ? 'out' : 'in', onChange: change(v => { st.fff = v === 'out'; }) }) : null]));
        partSel = null; if (st.low === 'pulses') return;
        if (st.low === 'head') {
          partSel = ux.select({ id: 'linac-part', label: 'Selected part', items: Object.keys(PARTS).filter(k => k !== 'applicator' || st.mode === 'e').map(k => [k, (PARTS[k].stage + 1) + '. ' + PARTS[k].name]), value: st.part, onChange: v => select(v, true) });
          wb.rail.appendChild(ux.group('Part', [partSel, h('p', { class: 'ui-hint', text: 'Or click a part in the drawing. The numbers on the drawing are those of the stage bar.' })]));
        }
        if (st.mode === 'x') wb.rail.appendChild(ux.group(st.low === 'head' ? 'Field of the chart' : 'Head on the bench', [ux.seg({ id: 'head-field', label: 'Field at 100 cm', items: [[10, '10 cm'], [20, '20 cm'], [30, '30 cm'], [40, '40 cm']], value: st.field, onChange: change(f => { st.field = +f; }) }),
          st.low === 'head' ? h('p', { class: 'ui-hint', text: 'It sets the chart “Its beam in water”. The head is drawn for a 21 cm field.' }) : null]));
      }
      // the same topic with another beam or field
      function redraw() {
        for (const f of figs()) f.redraw();
        if (T.load) T.load(); else drawFacts();
        drawInfo(); drawOutput(); drawReading(); drawSource(); mark(); wb.status(beamWords());
      }

      // ---- the three topics
      function machineTopic() {
        const chosen = () => { const p = PARTS[st.part]; return 'Chosen: ' + p.name + ', stage ' + (p.stage + 1) + ' of ' + STAGES.length + '.'; };
        T.machine = figure('linac-machine', 'linac-fig1', '0 0 880 760', 'Cutaway of a generic medical linear accelerator: stand with modulator and RF source, gantry arm with gun, accelerating guide and bending magnet, treatment head, couch and isocentre',
          (svg, W, H) => drawMachine(svg, W, H, st), () => beamWords() + '. ' + chosen());
        T.head = figure('linac-head', 'linac-fig2', '0 0 400 900', 'The treatment head in order from the target: primary collimator, flattening filter or scattering foils, monitor chambers, mirror, jaws, multileaf collimator',
          (svg, W, H) => { drawHead(svg, W, H, st, headView() === 'exploded'); return null; }, () => (headView() === 'exploded' ? 'The pieces taken apart, in beam order, not to scale. ' : 'In section, each piece at its distance from the source. ') + chosen());
        // the electrons and the microwaves move only while the drawing can be seen and motion is allowed
        const clock = ux.loop((t, s) => {
          const a = T.machine && T.machine.last; if (!a || !a.way.getTotalLength) return;
          const L = a.way.getTotalLength(), run = s.still ? 0 : t / 2600;
          a.dots.forEach((d, i) => { const p = a.way.getPointAtLength((run + i / a.dots.length) % 1 * L); d.setAttribute('cx', px(p.x)); d.setAttribute('cy', px(p.y)); });
          a.wave.setAttribute('stroke-dashoffset', s.still ? '0' : String(px(-(t / 28) % 16)));
        }, { host: T.machine.host });
        leaves.push(() => clock.off());
        T.panes = wb.panes([{ id: 'machine', title: 'Machine', el: T.machine.host, min: ux.px(450) }, { id: 'head', title: 'Head', el: T.head.host, min: ux.px(450) }], { layouts: ['two'] });
        // the bar of the ten stages, and what the chosen part is, beside the drawing at every size; every text keeps its place, so that a choice
        // never moves the drawing
        T.flow = h('div', { class: 'linac-flow', id: 'linac-flow', role: 'group', 'aria-label': 'Stages of the machine' }, STAGES.map((s, i) => h('button', { type: 'button', class: 'linac-step', 'data-s': String(i), id: 'linac-stage-' + i, title: s, 'aria-label': (i + 1) + ' ' + s, 'aria-pressed': 'false', on: { click: () => select(ofStage(i, st.mode === 'e')) } }, h('span', { class: 'n', text: String(i + 1) }), h('span', { class: 's', text: s }))));
        T.now = h('div', { class: 'linac-now', id: 'linac-now' }, Object.keys(LINE).map(k => { const p = PARTS[LINE[k][0]]; return h('div', { class: 'linac-now-one', 'data-now': k, 'aria-hidden': 'true' }, h('p', { class: 'linac-now-h' }, h('b', { text: p.name }), h('span', { text: 'Stage ' + (p.stage + 1) + ' of ' + STAGES.length + ': ' + STAGES[p.stage] })), h('p', { text: LINE[k][1] })); }));
        const more = ux.button({ id: 'linac-now-more', label: 'More about this part', icon: 'chevron-down', kind: 'quiet', size: 'small', onClick: () => { const t = BL.$('linac-part-name'), b = BL.$('linac-part-panel'); if (!t || !b) return; t.focus({ preventScroll: true }); if (b.scrollIntoView) b.scrollIntoView({ block: 'start', behavior: ux.reduced() ? 'auto' : 'smooth' }); } });
        const foot = h('div', { class: 'linac-band-foot' }, more), band = h('div', { class: 'linac-band', id: 'linac-band' }, T.flow, T.now, foot);
        wb.stage.appendChild(band);
        // the view of the head shows only while the head does: in the toolbar, on a phone under the words, for want of room
        T.seg = wb.own(ux.seg({ id: 'linac-head-view', ariaLabel: 'View of the treatment head', size: 'small', items: [['section', 'Section', 'The pieces at their distance from the source'], ['exploded', 'Exploded', 'The pieces taken apart, in beam order']], value: headView(), onChange: v => { st.headView = v; save(); T.head.redraw(); T.head.say(); } }));
        const reset = wb.own(ux.button({ id: 'linac-camera-reset', icon: 'reset', kind: 'quiet', size: 'small', ariaLabel: 'Reset view', title: 'Reset view: the treatment head as it first showed', onClick: () => { st.headView = undefined; save(); T.seg.set(headView()); T.head.redraw(); T.head.say(); } }));
        T.place = () => { if (phone()) foot.appendChild(T.seg); else if (T.seg.parentNode !== wb.toolbar) wb.toolbar.insertBefore(T.seg, reset); };
        T.place();
        T.tidy = () => { const off = !!T.panes.panes[1].hidden; for (const e of [T.seg, reset]) { e.hidden = off && !(e === T.seg && phone()); e.classList.toggle('linac-off', off); } };       // under the words it keeps its room, so that the page does not move
        if (window.MutationObserver) { const mo = new MutationObserver(T.tidy); mo.observe(T.panes.panes[1], { attributes: true, attributeFilter: ['hidden'] }); leaves.push(() => mo.disconnect()); }
        // wider spacing of the letters makes the words taller and the picture's place lower: the drawings follow
        if (window.ResizeObserver) { const ro = new ResizeObserver(() => { for (const f of figs()) f.redraw(); }); for (const p of T.panes.panes) ro.observe(p); leaves.push(() => ro.disconnect()); }
        show(st.part);
        T.tidy();
        // under the stage: the part in full, its beam in water, how to read the drawings
        const box = h('div');
        T.info = h('div', { class: 'linac-info stack', id: 'linac-info' });
        T.note = h('p', { id: 'linac-output-note', class: 'small' }); T.chart = new BL.Chart(box, { aspect: 0.5, minH: 190, maxH: 300 }); T.read = h('div', { class: 'stack' });
        const chart = T.chart; leaves.push(() => chart.destroy());
        wb.panels.appendChild(ux.panel('The chosen part', [T.info], { id: 'linac-part-panel' }));
        wb.panels.appendChild(ux.panel('Its beam in water', [box, T.note], { id: 'linac-output' }));
        wb.panels.appendChild(ux.panel('Reading the drawings', [T.read], { id: 'linac-reading', span: 'all' }));
        wb.trace({ chart: chart });
      }
      function pulsesTopic() {
        const svg = S('svg', { id: 'linac-pulse-train', viewBox: '0 0 880 700' });
        wb.stage.appendChild(h('div', { class: 'linac-fig' }, svg));
        const s = ux.stage.svg(svg, { label: 'Radiation is delivered in pulses a few microseconds long, a few milliseconds apart', describe: () => 'Four pulses in time, drawn much wider than they are.', minH: 200, maxH: 760, draw: s0 => drawPulses(svg, s0.w, s0.h) });
        leaves.push(() => s.destroy());
        T.source = h('p', { class: 'prose' });
        wb.panels.appendChild(ux.panel('Pulses and typical values', [h('p', { class: 'prose', text: 'The dose arrives in short pulses, a few hundred a second: the beam is on about 0.1% of the time. Dose per pulse, not mean dose rate, is what governs recombination in an ionisation chamber. The pulses are drawn much wider than they are.' }), T.source], { id: 'linac-pulses-panel', span: 'all' }));
      }
      // the head on the bench: the run, its lamp, its line and its last word are the frame's (wb.busy, through the bench)
      function benchTopic() {
        const B = BL.bench, fmt = BL.fmt;
        if (st.mode !== 'x') {
          wb.stage.appendChild(h('p', { class: 'linac-none', text: 'No picture for electrons: the bench run models the X-ray head. Choose X-rays to run it.' }));
          wb.panels.appendChild(ux.panel('The head on the bench', [h('p', { class: 'prose', text: 'The bench run models the X-ray head. For electrons, try “Electron field in water” and “Electron depth dose” on the Bench.' })], { id: 'linac-bench-panel', span: 'all' }));
          return;
        }
        const flat = () => { const p = BL.benchPlane ? BL.benchPlane(B) : null; return p ? p.f.flat : NaN; }, pc = v => (isFinite(v) ? fmt.fix(100 * v, 1) : '–');
        B.mount(wb.stage, { toolbar: wb.toolbar, footHost: wb.stageEl, wb: wb, counters: false,
          doneText: () => 'Run finished: ' + fmt.int(B.W.nPrim) + ' histories with the filter ' + (st.fff ? 'out' : 'in') + (isFinite(flat()) ? ', flatness ' + pc(flat()) + '%.' : '.') });
        for (const s of wb.stageEl.querySelectorAll('.lab-run-status[role]')) s.removeAttribute('role');       // one voice: the frame's
        BL.calmL2.tidy(wb, 'linac', { ids: ['bench-clear', 'bench-png'] });
        const instr = h('div', { class: 'wb-slot', id: 'linac-instruments' }), text = h('p', { class: 'prose' }), shape = h('div', { class: 'stack' }), group = ux.group('Reshape the filter', [shape], { id: 'linac-g-shape' });
        const tF = ux.tile({ id: 'linac-t-flat', label: 'Flatness', unit: '%', help: 'The highest less the lowest photon energy fluence, over their sum, across the central 80% of the field at the exit plane. The smaller, the flatter.' }),
          tI = ux.tile({ id: 'linac-t-in', label: 'Filter in', unit: '%', sub: '' }), tO = ux.tile({ id: 'linac-t-out', label: 'Filter out', unit: '%', sub: '' }), tN = ux.tile({ id: 'linac-t-n', label: 'Histories' });
        // a finished run stands beside the other only for the field that is set, and says so when the head was rebuilt by hand
        const last = way => { const r = FILT.last[st.beam + way], cm = st.field + ' cm field'; return r && r.field === st.field ? { value: pc(r.flat), sub: 'flatness, last run, ' + cm + (r.own ? ', head rebuilt by you' : '') } : { value: '–', sub: 'flatness, no finished run with a ' + cm }; };
        const rebuilt = () => { const a = B.W.mat, b = B.baseMat; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true; return false; };
        const tiles = () => {
          if (!B.W) return;
          tF.update({ value: pc(flat()), sub: beamName() + ', filter ' + (st.fff ? 'out' : 'in') + ', central 80%' });
          tI.update(last('-in')); tO.update(last('-out'));
          tN.update({ value: fmt.int(B.W.nPrim), sub: B.scene && B.scene.target ? 'a full run adds ' + fmt.count(B.scene.target) : '' });
        };
        let offI = null, offB = null;
        T.load = () => {
          const sc = BL.headScene({ beam: st.beam, filter: !st.fff, field: st.field });
          if (offI) offI(); if (offB) offB();
          B.load(sc); offI = BL.instruments(B, instr, sc.instruments); offB = BL.buildPanel(B, shape);
          text.innerHTML = 'The same parts as a slice 40 cm long, with the real transport physics: ' + sc.source.E + ' MeV electrons strike the target on the left, and photons are counted where they cross the right-hand edge. Press <b>Run</b> and give it a minute or two: only about one electron in a hundred makes a photon that gets out. Then take the filter out with the switch in the controls, and try 18 MV, where the raw beam is more sharply peaked. The filter is yours to reshape: the build zone is the space around it.';
          tiles();
        };
        wb.strip.set([tF, tI, tO, tN], { lead: 0 });
        wb.panels.appendChild(ux.panel('The head on the bench', [text, h('p', { class: 'prose', text: 'This is a slice, so the “cone” is a wedge. Only photons travelling within about 5° of the plane of the slice are counted, so that the profile is a true cut through the beam and not a sum over every direction out of the screen; that costs statistics. The spectrum panel compares the axis with a point three-quarters of the way to the field edge: with the filter in, the axis is the harder of the two.' })], { id: 'linac-bench-panel', span: 'all' }));
        wb.panels.appendChild(instr); wb.rail.appendChild(group);
        T.load();
        const offs = [B.on('done', () => { const f = flat(); if (isFinite(f) && B.W.nPrim >= 1000000) { FILT.last[st.beam + (st.fff ? '-out' : '-in')] = { flat: f, field: st.field, own: rebuilt() }; BL.linacFlat(st.beam, st.fff, f); } tiles(); }), B.on('update', tiles), B.on('state', tiles)];
        leaves.push(() => { for (const f of offs) f(); if (offI) offI(); if (offB) offB(); B.unmount(); group.remove(); for (const id of ['linac-more-menu', 'linac-more']) { const e = BL.$(id); if (e) e.remove(); } });
      }
      function clear() {
        for (const f of leaves.splice(0).reverse()) { try { f(); } catch (e) { console.error(e); } }
        wb.clearOwn(); if (T.seg) T.seg.remove();         // on a phone the view of the head stands under the words
        wb.panes(null); T = {};
      }
      function build() {
        clear();
        BL.clear(wb.stage); wb.strip.clear(); wb.predictSlot(null); wb.trace(null); BL.clear(wb.panels);
        wb.stageEl.setAttribute('data-topic', st.low);
        ux.keepFocus(controls);
        (st.low === 'bench' ? benchTopic : st.low === 'pulses' ? pulsesTopic : machineTopic)();
        if (!T.load) drawFacts();
        drawInfo(); drawOutput(); drawReading(); drawSource(); mark(); wb.status(beamWords());
        BL.calmL2.hint(wb, 'linac-try', st.low === 'bench' ? 'press Run with the filter in, then take the filter out and run again.' : st.low === 'pulses' ? 'choose another energy and see how the typical values change.' : 'click a part of the drawing, or step along the stage bar, to see what it does.');
      }
      wb.topics(ux.tabs({ id: 'linac-low', label: 'Topic', items: TOPICS, value: st.low, panel: false, onChange: v => { st.low = v; save(); if (v === 'head') BL.link(pre ? 'linac-' + pre.id : 'linac'); else BL.link('linac-' + v, TOPICS.find(t => t[0] === v)[1]); build(); } }));
      build();
      if (!arg && st.low !== 'head') BL.link('linac-' + st.low, TOPICS.find(t => t[0] === st.low)[1]);       // the topic of the last visit: the address says so
      // on a phone the head first shows taken apart; a window that becomes one, or stops being one, takes the view that suits it
      const offTier = ux.onTier ? ux.onTier(() => { if (T.seg) { T.seg.set(headView()); T.place(); } for (const f of figs()) f.redraw(); }) : () => {};
      // the panes were measured for the size of the words: with another size the page is laid out again
      let size = ux.px(1); const offTheme = BL.onTheme(() => { if (ux.px(1) === size) return; size = ux.px(1); if (st.low === 'head') ux.keepFocus(build); });
      stop = () => { offTier(); if (typeof offTheme === 'function') offTheme(); clear(); };
    },
    leave() { if (stop) { stop(); stop = null; } },
  };
})();
