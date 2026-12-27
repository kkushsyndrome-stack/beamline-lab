/* Beamline Lab: dose engines of the teaching planning system (window.BL.tpscalc). No user interface in this file.
 *
 * Everything is a 2D slice, uniform out of the plane, the same world as the Monte Carlo engine: x across, y down the
 * page, cell = iy * nx + ix. A field is therefore a long strip. Its dose is read from BL.beams at the square field that
 * has the same dose at 10 cm depth (BL.beams.strip, measured in three dimensions: BM-GEOM-001). Head scatter is read
 * apart from that, at the square that stands for the collimator opening (headSquare). Axial scatter in water
 * also uses the relative depth correction for cobalt-60 and the 1.5 T beam (scatterSquare).
 *
 *   BL.tpscalc.ALGOS                      [{ id, name, note }]: 'epl', 'pbc', 'ccc', 'mc'
 *   BL.tpscalc.SETTINGS                   [{ key, group, label, unit, min, max, step, def, help, algos, options? }]
 *   BL.tpscalc.GROUPS                     [[group, title], ...] in display order
 *   BL.tpscalc.warm(beamId)               builds the commissioning tables ahead of time (ms taken); the first calculation of a beam is otherwise slower
 *   BL.tpscalc.defaults(beamId)           the commissioned settings for a photon beam of BL.beams (fitted at run time)
 *   BL.tpscalc.fitted(beamId)             true once defaults(beamId) has been fitted (any photon beam, named machines included, is fitted on first use and kept)
 *   BL.tpscalc.compute(job)               { dose (cGy per cell), unc (or null), ms, notes }
 *   BL.tpscalc.mcStart(job)               { step(ms) -> { done, histories, dose, unc, phase, meanUnc }, stop() }
 *   BL.tpscalc.commission(beamId, settings, algo)   rows { test, where, measured, calculated, diff, unit, tol, pass }
 *   BL.tpscalc.gamma(a, b, grid, { dd, dta, local, cut })   { pass, map, mean, n }  (a is the reference)
 *   BL.tpscalc.dvh(dose, mask, bins)      { pts: [[dose, volume %], ...], mean, min, max, n, dAt(v%), vAt(dose) }
 *   BL.tpscalc.MEDIA                      the tissues the Monte Carlo engine knows: [{ key, name, id, rho, density }]
 *   BL.tpscalc.eqSquare(width, beamId, ssd)    side of the square field with the dose of the strip at 10 cm depth, for a photon beam
 *   BL.tpscalc.stripWidth(side, beamId, ssd)   the inverse: the strip with the dose of a square field
 *   BL.tpscalc.headSquare(width)          side of the square whose collimator scatter the strip takes
 *   BL.tpscalc.reference(beamId, x, depth, width, ssd)   the beam model's dose in water for a strip, cGy per MU
 *   BL.tpscalc.waterJob(beamId, width, ssd, opts)        a water phantom job (used by commission and the tests)
 *
 * job = { grid: { nx, ny, h, rho, mat? }, beams: [{ beam, gantry, iso: [x, y], width, offset?, wedge?, wedgeDir?, mu,
 *         bolus? }], algo, settings }. Gantry 0 is a beam from the top of the page; angles are clockwise on the page.
 * wedgeDir 1 puts the thick end on the +x side of a gantry-0 beam (in general, on the side the gantry turns towards).
 *
 * Where the numbers come from: beam data are read from BL.beams at run time and nothing from it is copied here. The
 * kernels are analytic forms whose constants were fitted to pencil beams run on this program's own Monte Carlo engine
 * (tools/tpsc_kernel.mjs); no published kernel table is used. Photon attenuation and stopping powers are read from
 * the engine's tables. Values marked "typical" are neither measured nor taken from a document.
 */
(function () {
  'use strict';
  const BL = window.BL;
  const ENG = () => BL.B || window.BeamEngine;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  function erf(x) {
    const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
  }

  const ALGOS = [
    { id: 'epl', name: 'Measurement-based (equivalent path length)', note: 'Looks the dose up in the measured water data at the radiological depth of each point (ratio of TMR), or applies the Batho power law. No lateral transport: the dose in and beyond low density is too high and the penumbra does not widen.' },
    { id: 'pbc', name: 'Pencil-beam convolution', note: 'Adds up pencil kernels across the field. Density stretches each pencil along its own ray only, so primary attenuation is right but the sideways spread of electrons and scatter stays that of water.' },
    { id: 'ccc', name: 'Collapsed-cone superposition', note: 'Energy released at each point (TERMA) is carried away along a set of cone directions with a tilted point kernel scaled by the density it crosses. Lateral electron and scatter transport change with density.' },
    { id: 'mc', name: 'Monte Carlo (reference)', note: 'The program\'s own Monte Carlo engine, particle by particle. The reference for heterogeneity; it carries statistical noise and takes the longest.' },
  ];
  const GROUPS = [['source', 'Source and geometry'], ['collimation', 'Collimation'], ['spectrum', 'Spectrum and contamination'], ['kernel', 'Kernels and heterogeneity'], ['grid', 'Grid and reporting'], ['mc', 'Monte Carlo'], ['calibration', 'Calibration and wedges'], ['density', 'CT to density']];
  const MODEL = ['pbc', 'ccc', 'mc'], KERN = ['pbc', 'ccc'], ALL = ['epl', 'pbc', 'ccc', 'mc'];
  const SETTINGS = [
    { key: 'srcSize', group: 'source', label: 'Effective source size', unit: 'mm', min: 0, max: 8, step: 0.1, def: 1.5, algos: MODEL,
      help: 'The width (FWHM) of the focal spot as the beam model sees it through the collimator; it sets the geometric penumbra. Make it larger and the field edges blur and the output of a field narrower than about 1 cm falls, because the collimator hides part of the source.' },
    { key: 'scd', group: 'source', label: 'Source to collimator distance', unit: 'cm', min: 15, max: 100, step: 1, def: 45, algos: MODEL,
      help: 'Where the field-defining collimator sits below the source. The same source gives a wider geometric penumbra when the collimator is closer to it; real systems hold this as fixed machine geometry.' },
    { key: 'srcDist', group: 'source', label: 'Inverse-square source distance', unit: 'cm', min: 60, max: 200, step: 0.5, def: 100, algos: ALL,
      help: 'The distance from the isocentre to the point the inverse-square law is taken from (the virtual source). A wrong value does nothing at the isocentre but tilts every depth dose, most at extended or short SSD.' },
    { key: 'jawT', group: 'collimation', label: 'Jaw transmission', unit: '%', min: 0, max: 10, step: 0.05, def: 0.8, algos: MODEL,
      help: 'The share of the open-beam fluence that gets through closed jaws, here including head leakage. It sets the dose far outside the field; a typical value is well under 1%.' },
    { key: 'mlcT', group: 'collimation', label: 'MLC transmission', unit: '%', min: 0, max: 10, step: 0.05, def: 1.5, algos: MODEL,
      help: 'The mean fluence through and between closed leaves, typically 1 to 2%. Raise it and the dose just outside the field (under the leaves, inside the jaws) rises in step; in IMRT this is dose to everything the leaves shield.' },
    { key: 'dlg', group: 'collimation', label: 'Leaf-end offset (dosimetric leaf gap)', unit: 'mm', min: -3, max: 5, step: 0.05, def: 1.5, algos: MODEL,
      help: 'Rounded leaf ends let extra radiation through, so the radiation field is wider than the leaf positions by about this gap (a negative value narrows it: commissioning sets it so the 50% width matches the measured field). It widens every MLC field by the same amount: invisible on a 10 cm field, several per cent of output on a 1 cm one.' },
    { key: 'jawMargin', group: 'collimation', label: 'Jaw margin beyond the leaves', unit: 'cm', min: 0, max: 10, step: 0.1, def: 1, algos: MODEL,
      help: 'How far the jaws sit outside the leaf ends. The strip between leaf end and jaw gets MLC transmission; beyond the jaw only jaw transmission.' },
    { key: 'hard', group: 'spectrum', label: 'Spectrum hardness', unit: 'rel.', min: 0.7, max: 1.4, step: 0.005, def: 1, algos: MODEL,
      help: 'Scales the mean free path of the model spectrum (the effective attenuation coefficient is divided by this number). A harder beam is more penetrating: the depth dose beyond the maximum falls more slowly and TPR20,10 rises.' },
    { key: 'soft', group: 'spectrum', label: 'Off-axis softening', unit: '% at 10 cm', min: 0, max: 15, step: 0.25, def: 0, algos: MODEL,
      help: 'How much the effective attenuation rises 10 cm off the axis, because the flattening filter is thinner there. With softening, off-axis profiles droop with depth; flattening-filter-free beams need very little.' },
    { key: 'econA', group: 'spectrum', label: 'Electron contamination at the surface', unit: '% of max', min: 0, max: 60, step: 0.5, def: 8, algos: KERN,
      help: 'Dose at the surface from electrons made in the head and the air, as a share of the maximum dose of the reference field. It fills in the build-up region and moves the surface dose; it does nothing beyond a few centimetres.' },
    { key: 'econD', group: 'spectrum', label: 'Electron contamination depth', unit: 'cm', min: 0.05, max: 4, step: 0.05, def: 0.5, algos: KERN,
      help: 'The depth over which the contamination dose falls to 37% of its surface value. A larger depth pulls the depth of maximum towards the surface.' },
    { key: 'kernW', group: 'kernel', label: 'Primary kernel width (lateral electron range)', unit: 'rel.', min: 0.3, max: 3, step: 0.05, def: 1, algos: KERN,
      help: 'Scales how far the electrons set in motion by primary photons travel sideways. A wider kernel widens the penumbra and makes narrow fields lose dose on the axis (lateral electronic disequilibrium).' },
    { key: 'scatA', group: 'kernel', label: 'Scatter kernel amplitude', unit: 'rel.', min: 0, max: 2, step: 0.05, def: 1, algos: KERN,
      help: 'Scales the energy carried away from each interaction by scattered photons. More scatter raises the dose of large fields at depth and the dose outside the field; set it to zero to see primary dose alone.' },
    { key: 'scatR', group: 'kernel', label: 'Scatter kernel range', unit: 'rel.', min: 0.3, max: 3, step: 0.05, def: 1, algos: KERN,
      help: 'Scales how far scattered photons travel before they deposit their energy. A longer range moves scatter dose out of small fields, so output rises more slowly with field size and keeps rising for longer.' },
    { key: 'hetero', group: 'kernel', label: 'Heterogeneity correction', unit: '', min: 0, max: 2, step: 1, def: 2, algos: ALL, options: [[0, 'Off (all water)'], [1, 'Path length only'], [2, 'Full']],
      help: 'Off treats the patient as water. Path length only uses the radiological depth for attenuation but spreads energy as in water. Full also scales the kernels with density, which only the superposition and Monte Carlo engines can do; in lung the three give clearly different doses.' },
    { key: 'eplCorr', group: 'kernel', label: 'Measurement-based correction method', unit: '', min: 0, max: 1, step: 1, def: 0, algos: ['epl'], options: [[0, 'Ratio of TMR (equivalent path length)'], [1, 'Batho power law']],
      help: 'The correction the measurement-based engine applies when heterogeneity correction is on. Ratio of TMR depends only on the radiological depth; the Batho power law also depends on where the heterogeneity lies above the point.' },
    { key: 'tilt', group: 'kernel', label: 'Kernel tilting', unit: '', min: 0, max: 1, step: 1, def: 1, algos: ['ccc'], options: [[0, 'Off'], [1, 'On']],
      help: 'On aligns each point kernel with the ray from the source through that point; off aligns every kernel with the central axis, which is faster. The difference shows near the edges of wide fields and at short SSD.' },
    { key: 'cones', group: 'kernel', label: 'Cone directions', unit: '', min: 4, max: 72, step: 4, def: 32, algos: ['ccc'],
      help: 'The number of directions along which the superposition engine carries energy away from each point. Few directions are fast but leave streaks and get the build-up and the penumbra wrong; the commissioned model uses the default.' },
    { key: 'tune', group: 'kernel', label: 'Commissioning fine-tune tables', unit: '', min: 0, max: 1, step: 1, def: 1, algos: KERN, options: [[0, 'Off (raw model)'], [1, 'On']],
      help: 'Real systems normalise each field size to measured output factors. These engines also carry a small depth and field-size table made at commissioning with the default settings; switch it off to see how good the bare model is.' },
    { key: 'grid', group: 'grid', label: 'Calculation grid', unit: 'mm', min: 1, max: 10, step: 0.5, def: 2.5, algos: ['epl', 'pbc', 'ccc'],
      help: 'The spacing of the points where dose is calculated; values between them are interpolated. A coarse grid is fast but averages the density, widens the penumbra and clips the dose in small structures.' },
    { key: 'doseTo', group: 'grid', label: 'Dose reported to', unit: '', min: 0, max: 1, step: 1, def: 0, algos: ALL, options: [[0, 'Medium'], [1, 'Water']],
      help: 'Monte Carlo scores dose to the medium in each cell; dose to water is that multiplied by the water-to-medium stopping-power ratio. The two differ by about 10% in bone and hardly at all in soft tissue and lung.' },
    { key: 'mcHist', group: 'mc', label: 'Monte Carlo histories', unit: '', min: 10000, max: 50000000, step: 10000, def: 4000000, algos: ['mc'],
      help: 'The largest number of photons followed. The statistical uncertainty falls as one over the square root of this number: four times the histories halves the noise.' },
    { key: 'mcUnc', group: 'mc', label: 'Monte Carlo statistical target', unit: '%', min: 0.2, max: 20, step: 0.1, def: 2.5, algos: ['mc'],
      help: 'The run stops early when the mean statistical uncertainty of the cells above half the maximum dose reaches this value. Noise in a dose map can hide or mimic hot and cold spots.' },
    { key: 'mcGrid', group: 'mc', label: 'Monte Carlo scoring grid', unit: 'mm', min: 2.5, max: 20, step: 2.5, def: 5, algos: ['mc'],
      help: 'The cell size on which dose is scored; the result is interpolated back to the calculation grid. A cell four times the area collects four times the histories, so the noise halves, but anything smaller than a cell (a narrow penumbra, a small structure) is blurred.' },
    { key: 'mcEcut', group: 'mc', label: 'Monte Carlo electron cut-off', unit: 'MeV', min: 0.03, max: 2, step: 0.01, def: 0.1, algos: ['mc'],
      help: 'Electrons below this kinetic energy stop where they are. A high cut-off is fast but puts energy in the wrong cell once the remaining range is as long as a cell, first of all in lung and air.' },
    { key: 'bField', group: 'mc', label: 'Magnetic field', unit: 'T', min: -3, max: 3, step: 0.05, def: 0, algos: ['mc'],
      help: 'The field of an MR-linac, perpendicular to the slice. Only Monte Carlo follows the curved electron paths: look for the shifted penumbra and the electron return effect at lung and air surfaces. The other engines ignore it.' },
    { key: 'cal', group: 'calibration', label: 'Output calibration', unit: 'cGy/MU', min: 0.5, max: 1.5, step: 0.001, def: 1, algos: ALL,
      help: 'The dose per monitor unit at the reference point (reference field, reference depth, reference SSD). Every dose in every plan scales with it, which is why it is the most carefully checked number in the system.' },
    { key: 'calDepth', group: 'calibration', label: 'Calibration reference depth', unit: 'cm', min: 0.5, max: 20, step: 0.1, def: 1.5, algos: ALL,
      help: 'The depth at which the output calibration applies. Entering a calibration made at 10 cm as if it were at the depth of maximum changes every dose by the ratio of the two depth doses, a classic commissioning error.' },
    { key: 'wedgeF', group: 'calibration', label: 'Wedge transmission', unit: 'rel.', min: 0.5, max: 1.5, step: 0.005, def: 1, algos: ALL,
      help: 'Scales the central-axis wedge factor of every wedge relative to the commissioned value. An error here is an error of the same size in the dose of every wedged field.' },
    { key: 'wedgeHard', group: 'calibration', label: 'Wedge beam hardening', unit: '%', min: 0, max: 15, step: 0.5, def: 3, algos: ALL,
      help: 'How much the wedge lowers the effective attenuation of the beam per unit of -ln(transmission). With hardening, a wedged depth dose is a little more penetrating than the open one, more so under the thick end. The default is typical.' },
    { key: 'ovThresh', group: 'density', label: 'Density override threshold', unit: 'rel.', min: 0, max: 1, step: 0.01, def: 0, algos: ALL,
      help: 'Cells inside the patient whose relative electron density is below this value are given the override density instead. Zero switches the override off. Some clinics override lung to remove motion and artefact effects.' },
    { key: 'ovValue', group: 'density', label: 'Override density', unit: 'rel.', min: 0.05, max: 1.2, step: 0.01, def: 0.26, algos: ALL,
      help: 'The relative electron density given to overridden cells. Compare the dose beyond the lung with the true density and with the override.' },
    { key: 'ctOffset', group: 'density', label: 'CT number to density offset', unit: 'HU', min: -200, max: 200, step: 5, def: 0, algos: ['epl', 'pbc', 'ccc'],
      help: 'Shifts the CT calibration curve: every cell in the patient gains this many Hounsfield units, about 0.001 in relative density each. Each 10 HU is about 0.01 of relative density, so +50 HU lowers the dose behind 20 cm of tissue by about 4%; the Monte Carlo engine uses fixed materials and ignores it.' },
  ];
  const SKEY = {}; for (const s of SETTINGS) SKEY[s.key] = s;

  // ---------- media ----------
  const BODY = 0.05;                                  // relative density above which a cell is inside the patient
  let mediaCache = null;
  function media() {
    if (mediaCache) return mediaCache;
    const B = ENG(), w = B.MATS.find(m => m.key === 'water'), out = [];
    for (const key of ['air', 'lung', 'water', 'bone']) {
      const m = B.MATS.find(x => x.key === key);
      if (m) out.push({ key, name: m.name, id: m.index, density: m.rho, rho: +(m.rho * m.zOverA / w.zOverA).toFixed(4) });
    }
    return (mediaCache = out);
  }
  function matOfRho(r) {                               // the engine material a density stands for
    const M = media(), by = k => M.find(m => m.key === k);
    if (r < 0.0005) return 0;
    if (r < BODY) return by('air').id;
    if (r < 0.62) return by('lung').id;
    if (r < 1.25) return by('water').id;
    return by('bone').id;
  }

  // ---------- beam data ----------
  function model(id) {
    const m = BL.beams && BL.beams.get(id);
    if (!m) throw new Error('tpscalc: no beam "' + id + '" in BL.beams');
    if (m.kind !== 'photon') throw new Error('tpscalc: "' + id + '" is not a photon beam');
    return m;
  }
  /* The square field a strip of width w stands for, both at the isocentre distance. m: the beam (a model or its id): the
   * factor depends on the beam quality and on the magnetic field. It holds for the width 10 cm deep, so the width is taken there and back; ssd: 10 cm
   * less than the isocentre distance if not given, where both are the same. The beam data end at 40 cm squares, which a
   * strip of about 29 cm reaches: wider strips are read at 40 cm. */
  const strips = () => BL.beams.strip, beamOf = m => (typeof m === 'string' ? model(m) : m), SMAX = 40;
  const mag10 = (m, ssd) => (ssd > 0 ? (ssd + 10) / m.sad : 1);
  function eqSquare(w, m, ssd) {
    if (!m) throw new Error('tpscalc.eqSquare: which beam? The side depends on it');
    m = beamOf(m); const g = mag10(m, ssd);
    return clamp(strips().side(w * g, m.quality.tpr2010, m.B) / g, 0.4, SMAX);
  }
  // Axial water scatter only. On these two beams a single 10 cm conversion misses
  // the deeper strip by more than 2.5%. The entries are ln(side at 5 or 20 / side at 10)
  // from a_co60 and a_mrl7. Fresh comparison, seeds, uncertainties and limitations:
  // validation/runs/2026-12-26/depth_holdout/{normalized,wide}. The jaw opening, profiles,
  // 10 cm equivalent square and its inverse retain their original definitions.
  const SURFACE_WIDTHS = [2, 3, 4, 5, 7, 10, 15, 20];
  const DEPTH_MAP = {
    co60: [
      [-0.09696467280405, -0.05548712750356, -0.02000339353109, -0.00451514611241, 0.01345582852934, 0.01779172939664, 0.01633410641298, 0.00586701211446],
      [0.12223705807681, 0.12136641631494, 0.10420551959303, 0.09014733036087, 0.05672821271589, 0.02919753584999, 0.0159773061444, -0.00153798642902]],
    x7mrl: [
      [-0.15378780749974, -0.08805817042968, -0.02799748291672, -0.01236990785432, 0.00902038034937, 0.0146625900091, 0.00605666216311, 0.01238150509596],
      [0.1761503347169, 0.10132092407026, 0.07641927620988, 0.06264368506726, 0.05272255057939, 0.03290610511203, 0.00289679176102, 0.00926286560505]],
  };
  function scatterSquare(w, m, ssd, d) {
    m = beamOf(m);
    const base = eqSquare(w, m, ssd), rows = DEPTH_MAP[m.id];
    if (!rows || d === 10 || !(d > 0 && d < 30)) return base;
    // Project to the surface width in the nominal experiment by matching width at 10 cm.
    const width = w * mag10(m, ssd) * m.ssd0 / (m.ssd0 + 10);
    if (!(width > 1 && width < 30)) return base;
    const x = clamp(width, 2, 20), row = rows[d < 10 ? 0 : 1];
    let i = 0; while (i < SURFACE_WIDTHS.length - 2 && x > SURFACE_WIDTHS[i + 1]) i++;
    const t = Math.log(x / SURFACE_WIDTHS[i]) / Math.log(SURFACE_WIDTHS[i + 1] / SURFACE_WIDTHS[i]);
    // Linear in depth and log width for log side. Beyond the measured rectangle blend
    // back to the old 10 cm approximation, with no accuracy claim in the transition.
    const mix = Math.min(1, width - 1, (30 - width) / 10) * Math.min(d / 5, (30 - d) / 10, d < 10 ? (10 - d) / 5 : (d - 10) / 10);
    return clamp(base * Math.exp(mix * (row[i] + t * (row[i + 1] - row[i]))), 0.4, SMAX);
  }
  function stripWidth(s, m, ssd) { m = beamOf(m); const g = mag10(m, ssd); return strips().width(Math.min(SMAX, s) * g, m.quality.tpr2010, m.B) / g; }
  /* Head scatter comes from the filter and the primary collimator, seen through the opening of the jaws, and not from the
   * water, so the factor above does not apply. What counts is the opening. No collimator opens further than about 40 cm, so
   * the strip is taken as an opening of w x 40 cm, by the usual rule for openings, 4 x area / perimeter. */
  const headSquare = w => 2 * w * SMAX / (w + SMAX);
  function refAxis(m, d, w, ssd) {
    const s = scatterSquare(w, m, ssd, d), o = m.oar(0, d, s, ssd) || 1;
    return m.dose(0, 0, d, { fx: s, fy: s, ssd: ssd }) / (o * o) * m.sc(headSquare(w)) / m.sc(s);
  }
  function refDose(m, x, d, w, ssd) { return refAxis(m, d, w, ssd) * m.oar(x, d, w, ssd); }
  // the same, averaged over the two sides (some beam models, for example with a magnetic field, are not symmetric)
  const symOar = (m, x, d, w, ssd) => 0.5 * (m.oar(x, d, w, ssd) + m.oar(-x, d, w, ssd));
  const refSym = (m, x, d, w, ssd) => refAxis(m, d, w, ssd) * symOar(m, x, d, w, ssd);
  function fingerprint(m) { return [m.pdd(10, 10), m.pdd(20, 10), m.pdd(0.5, 10), m.scp(4), m.scp(20), m.oar(4.9, 10, 10), m.oar(9, 10, 40), m.dmax(10), m.sad, m.ssd0].map(v => (+v).toPrecision(6)).join(','); }

  function spectrumOf(m) {
    const SP = BL.SPECTRA || {};
    let key = m.spectrum && SP[m.spectrum] ? m.spectrum : null, scale = 1;
    if (!key) {
      const n = m.nominal || 6;
      if (n < 2.5) key = 'co60'; else if (m.fff) { key = n < 8.5 ? 'fff6' : 'fff10'; scale = n / (n < 8.5 ? 6 : 10); }
      else { key = n < 8 ? 'mv6' : n < 12.5 ? 'mv10' : n < 16.5 ? 'mv15' : 'mv18'; }
    }
    const s = SP[key] || { lines: [[2, 1]] };
    return { key, lines: s.lines.map(l => [l[0] * scale, l[1]]) };
  }

  /* Kernel constants. One row per spectrum of this program, fitted to pencil beams run on the Monte Carlo engine
   * (tools/tpsc_kernel.mjs). A row: [mean free path quality q, then for the primary part: energy share fp, forward,
   * sideways and backward ranges (cm), angular width sp; for the scatter part: forward, sideways, backward ranges
   * (cm), angular width ss]. Ranges are 1/e lengths of the energy carried along a cone line in water. */
  const KROWS = {
    co60: [0.57, 0.50, 0.17, 0.085, 0.05, 0.45, 9, 6, 4, 1.1],
    fff6: [0.63, 0.52, 0.30, 0.11, 0.06, 0.34, 11, 7, 4.5, 1.0],
    mv6: [0.667, 0.55, 0.36, 0.12, 0.06, 0.30, 12, 7.5, 4.5, 0.95],
    fff10: [0.705, 0.60, 0.50, 0.15, 0.07, 0.26, 14, 8, 5, 0.9],
    mv10: [0.735, 0.63, 0.60, 0.17, 0.07, 0.24, 15, 8.5, 5, 0.85],
    mv15: [0.76, 0.67, 0.75, 0.20, 0.08, 0.22, 17, 9, 5, 0.8],
    mv18: [0.78, 0.70, 0.88, 0.23, 0.08, 0.20, 18, 9.5, 5, 0.8],
  };
  function kernelRow(m, sp) {
    if (KROWS[sp.key] && m.spectrum === sp.key) return KROWS[sp.key];
    // a beam with no spectrum of its own: interpolate on the quality index
    const q = (m.quality && m.quality.tpr2010) || 0.667, rows = Object.keys(KROWS).map(k => KROWS[k]).sort((a, b) => a[0] - b[0]);
    if (q <= rows[0][0]) return rows[0];
    for (let i = 0; i < rows.length - 1; i++) if (q <= rows[i + 1][0]) { const f = (q - rows[i][0]) / (rows[i + 1][0] - rows[i][0]); return rows[i].map((v, k) => v + f * (rows[i + 1][k] - v)); }
    return rows[rows.length - 1];
  }

  const physCache = {};
  function phys(id) {
    const m = model(id), fp = fingerprint(m);
    if (physCache[id] && physCache[id].fp === fp) return physCache[id];
    const B = ENG(), water = B.MATS.find(x => x.key === 'water'), sp = spectrumOf(m);
    const lines = sp.lines.map(l => ({ E: l[0], w: l[1], mu: water.muRho(clamp(l[0], 0.01, 20)) }));
    const ph = { id, m, fp, sp, lines, krow: kernelRow(m, sp), sad: m.sad, tabs: {} };
    // off-axis intensity from the widest field of the beam model at 10 cm depth
    const ssd = m.sad - 10, n = 81, sh = new Float64Array(n), c = m.oar(0, 10, 40, ssd) || 1;
    for (let i = 0; i < n; i++) { const l = Math.min(i * 0.5, 17); sh[i] = m.oar(l, 10, 40, ssd) / c; }
    ph.shape = sh;
    // slope of the depth dose at 10 cm (for the wedge profile), and the effective attenuation of the beam model
    ph.muDD = Math.log(m.pdd(9, 10) / m.pdd(11, 10)) / 2;
    ph.muTPR = Math.log(m.tpr(10, 10) / m.tpr(20, 10)) / 10;
    ph.wref = (m.cal && m.cal.fs ? m.cal.fs : 10) / 2;
    ph.calSsd = m.cal && m.cal.ssd ? m.cal.ssd : m.ssd0;
    ph.calDepth = m.cal && m.cal.depth ? m.cal.depth : m.dmax(10);
    return (physCache[id] = ph);
  }
  function shapeAt(ph, l) { const x = Math.min(Math.abs(l) * 2, 79.999), i = x | 0; return ph.shape[i] + (x - i) * (ph.shape[i + 1] - ph.shape[i]); }

  // TERMA against radiological depth for a hardness, normalised to 1 at the surface; step 0.1 cm
  const NT = 900, DT = 0.1;
  function termaTab(ph, hard) {
    const key = 't' + hard.toFixed(4);
    if (ph.tabs[key]) return ph.tabs[key];
    const t = new Float64Array(NT + 1);
    let n0 = 0;
    for (const l of ph.lines) n0 += l.w * l.E * l.mu;
    for (let i = 0; i <= NT; i++) { let s = 0; const d = i * DT / hard; for (const l of ph.lines) s += l.w * l.E * l.mu * Math.exp(-l.mu * d); t[i] = s / n0; }
    return (ph.tabs[key] = t);
  }
  function tabAt(t, d) { const x = d <= 0 ? 0 : d / DT; if (x >= NT) return t[NT] * Math.exp(-(x - NT) * DT * Math.log(t[NT - 10] / t[NT]) / 1); const i = x | 0; return t[i] + (x - i) * (t[i + 1] - t[i]); }

  // ---------- kernels ----------
  /* The point kernel in the slice (a line kernel: uniform out of the plane), collapsed on to nd directions.
   * For each direction m at angle phi from the beam axis: 1/e range of the primary and scatter parts; for each tilt
   * of the ray, the share of the released energy that goes into each direction. */
  const NA = 65, AMAX = 0.6;                          // tilt angles tabulated from -AMAX to AMAX rad
  function makeKernel(ph, S, nd) {
    const k = ph.krow, kw = S.kernW, sa = S.scatA, sr = S.scatR;
    const fp = k[1], Rf = k[2], Rl = k[3] * kw, Rb = k[4], spw = k[5], fs = (1 - fp) * sa, Sf = k[6] * sr, Sl = k[7] * sr, Sb = k[8] * sr, ssw = k[9];
    const range = (phi, f, l, b) => { const c = Math.cos(phi), s2 = 1 - c * c; return (c >= 0 ? f * c * c : b * c * c) + l * s2; };
    const gP = phi => Math.exp(-(1 - Math.cos(phi)) / spw), gS = phi => Math.exp(-(1 - Math.cos(phi)) / ssw) + 0.25;
    const K = { nd, phi: new Float64Array(nd), aP: new Float64Array(nd), aS: new Float64Array(nd), wP: new Float64Array(NA * nd), wS: new Float64Array(NA * nd) };
    for (let m = 0; m < nd; m++) {
      K.phi[m] = (m + 0.5) * 2 * Math.PI / nd;
      // range for the sector: mean over the sector weighted by the energy in it
      let rp = 0, wp = 0, rs = 0, ws = 0;
      for (let q = 0; q < 8; q++) { const p = (m + (q + 0.5) / 8) * 2 * Math.PI / nd, a = gP(p), b = gS(p); rp += a * range(p, Rf, Rl, Rb); wp += a; rs += b * range(p, Sf, Sl, Sb); ws += b; }
      K.aP[m] = wp / rp; K.aS[m] = ws / rs;
    }
    for (let ia = 0; ia < NA; ia++) {
      const al = S.tilt ? -AMAX + ia * 2 * AMAX / (NA - 1) : 0;
      let tp = 0, ts = 0;
      for (let m = 0; m < nd; m++) {
        let a = 0, b = 0;
        for (let q = 0; q < 8; q++) { const p = (m + (q + 0.5) / 8) * 2 * Math.PI / nd + al; a += gP(p); b += gS(p); }
        K.wP[ia * nd + m] = a; K.wS[ia * nd + m] = b; tp += a; ts += b;
      }
      for (let m = 0; m < nd; m++) { K.wP[ia * nd + m] *= fp / tp; K.wS[ia * nd + m] *= fs / ts; }
    }
    return K;
  }

  /* Collapsed-cone transport on a square grid. T: energy released per unit mass (TERMA); rb: density index of each
   * cell (rho / RSTEP); ai: tilt index of each cell; axis: angle of the beam axis on the grid. Adds dose to out.
   * Along a line the energy in transit X obeys dX/ds = rho (T F - a X), and the dose is a X: energy is conserved. */
  const RSTEP = 0.005, NR = 801;
  function cccSweep(nx, ny, h, T, rb, ai, axis, K, out) {
    const nd = K.nd, eP = new Float64Array(NR), gP = new Float64Array(NR), eS = new Float64Array(NR), gS = new Float64Array(NR);
    const nmax = Math.max(nx, ny) + 2;
    let XP = new Float64Array(nmax), XS = new Float64Array(nmax), YP = new Float64Array(nmax), YS = new Float64Array(nmax);
    for (let m = 0; m < nd; m++) {
      const psi = axis + K.phi[m], ux = Math.cos(psi), uy = Math.sin(psi), aP = K.aP[m], aS = K.aS[m];
      const xMajor = Math.abs(ux) >= Math.abs(uy), um = xMajor ? ux : uy, ul = xMajor ? uy : ux;
      const step = h / Math.abs(um), sh = ul / Math.abs(um);
      for (let r = 0; r < NR; r++) {
        const t = r * RSTEP * step, a = aP * t, b = aS * t;
        eP[r] = Math.exp(-a); gP[r] = a > 1e-6 ? (1 - eP[r]) / a : 1 - a / 2;
        eS[r] = Math.exp(-b); gS[r] = b > 1e-6 ? (1 - eS[r]) / b : 1 - b / 2;
      }
      const nMain = xMajor ? nx : ny, nLat = xMajor ? ny : nx, dir = um > 0 ? 1 : -1;
      const j0s = Math.floor(-sh), fr = -sh - j0s;       // the line through lateral index j came from j - sh
      XP.fill(0); XS.fill(0);
      for (let s = 0, i = dir > 0 ? 0 : nMain - 1; s < nMain; s++, i += dir) {
        for (let j = 0; j < nLat; j++) {
          const ja = j + j0s, jb = ja + 1;
          const pa = ja >= 0 && ja < nLat, pb = jb >= 0 && jb < nLat;
          const xp = (pa ? XP[ja] * (1 - fr) : 0) + (pb ? XP[jb] * fr : 0), xs = (pa ? XS[ja] * (1 - fr) : 0) + (pb ? XS[jb] * fr : 0);
          const cell = xMajor ? j * nx + i : i * nx + j, t = T[cell], r = rb[cell], w = ai[cell] * nd + m;
          const sp = t * K.wP[w], ss = t * K.wS[w], e1 = eP[r], g1 = gP[r], e2 = eS[r], g2 = gS[r];
          out[cell] += aP * xp * g1 + sp * (1 - g1) + aS * xs * g2 + ss * (1 - g2);
          YP[j] = xp * e1 + sp / aP * (1 - e1);
          YS[j] = xs * e2 + ss / aS * (1 - e2);
        }
        let tmp = XP; XP = YP; YP = tmp; tmp = XS; XS = YS; YS = tmp;
      }
    }
  }

  /* The pencil kernel in water for a beam and its kernel settings: the superposition engine run for a pencil HK wide.
   * pk.p[id * NKL + il] is the dose at depth (id + 0.5) HK and lateral distance il * HK per unit TERMA at the surface. */
  const HK = 0.125, NKL = 129, NKD = 368;              // 16 cm sideways, 46 cm deep
  function pencilKernel(ph, S) {
    const key = 'pk' + [S.hard, S.kernW, S.scatA, S.scatR].map(v => (+v).toFixed(4)).join('_');
    if (ph.tabs[key]) return ph.tabs[key];
    const nx = 2 * NKL - 1, ny = NKD, n = nx * ny, T = new Float32Array(n), rb = new Uint16Array(n).fill(Math.round(1 / RSTEP)), ai = new Uint8Array(n).fill((NA - 1) / 2), out = new Float64Array(n);
    const tt = termaTab(ph, S.hard);
    for (let iy = 0; iy < ny; iy++) T[iy * nx + NKL - 1] = tabAt(tt, (iy + 0.5) * HK);
    cccSweep(nx, ny, HK, T, rb, ai, Math.PI / 2, makeKernel(ph, Object.assign({}, S, { tilt: 0 }), 48), out);
    const p = new Float32Array(NKD * NKL);
    for (let iy = 0; iy < ny; iy++) for (let il = 0; il < NKL; il++) p[iy * NKL + il] = 0.5 * (out[iy * nx + NKL - 1 + il] + out[iy * nx + NKL - 1 - il]);
    // the far part on a coarse lateral grid (4 HK), for the two-scale sum
    return (ph.tabs[key] = { p });
  }

  // ---------- settings ----------
  const defCache = {};
  function baseSettings() { const s = {}; for (const d of SETTINGS) s[d.key] = d.def; return s; }
  function merged(beamId, settings) {
    const s = Object.assign({}, defaults(beamId));
    if (settings) for (const k of Object.keys(settings)) if (SKEY[k] && typeof settings[k] === 'number' && isFinite(settings[k])) s[k] = clamp(settings[k], SKEY[k].min, SKEY[k].max);
    return s;
  }
  function widthAt(pts, level) {                      // full width of a profile [[x, v]] at a share of its central value
    const c = pts[(pts.length / 2) | 0][1] * level; let a = NaN, b = NaN;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      if (isNaN(a) && p[1] < c && q[1] >= c) a = p[0] + (c - p[1]) / (q[1] - p[1]) * (q[0] - p[0]);
      if (p[1] >= c && q[1] < c) b = p[0] + (c - p[1]) / (q[1] - p[1]) * (q[0] - p[0]);
    }
    return b - a;
  }
  function penumbra(pts) { return (widthAt(pts, 0.2) - widthAt(pts, 0.8)) / 2; }

  // a raw (untuned) calculation of one centred strip in a water phantom on a 0.25 cm grid: { d, nx, h }
  function waterRaw(ph, S, algo, w, ssd, h) {
    const job = waterJob(ph.id, w, ssd, { depth: 40, h: h || 0.25, half: Math.max(12, w / 2 * (ssd + 40) / ph.m.sad + 9) });
    const S1 = Object.assign({}, S, { tune: 0 });
    return { d: computeBeamRaw(job.grid, job.grid.rho, job.beams[0], ph, S1, algo, job.grid.h), nx: job.grid.nx, h: job.grid.h, ny: job.grid.ny };
  }
  // the profile at a depth, as [[x at the depth plane, value]] on both sides, step dx, out to xmax
  function rowAt(r, depth, dx, xmax) {
    const fy = depth / r.h - 0.5, iy = Math.floor(fy), ay = fy - iy, out = [], c = r.nx * r.h / 2;
    const nk = Math.floor(xmax / dx + 1e-9);
    for (let k = -nk; k <= nk; k++) {
      const x = k * dx, fx = (c + x) / r.h - 0.5, ix = Math.floor(fx), ax = fx - ix;
      if (ix < 0 || ix + 1 >= r.nx) continue;
      const d = r.d, a = iy * r.nx + ix, b = a + r.nx;
      out.push([x, (d[a] * (1 - ax) + d[a + 1] * ax) * (1 - ay) + (d[b] * (1 - ax) + d[b + 1] * ax) * ay]);
    }
    return out;
  }

  function defaults(beamId) {
    const ph = phys(beamId), m = ph.m;
    if (defCache[beamId] && defCache[beamId].fp === ph.fp) return Object.assign({}, defCache[beamId].s);
    const s = baseSettings();
    s.srcDist = m.sad; s.scd = Math.round(0.45 * m.sad); s.calDepth = +ph.calDepth.toFixed(2); s.bField = m.B || 0;
    const dm = m.dmax(10);
    s.econD = +clamp(0.3 * dm, 0.2, 2).toFixed(2);
    // jaw transmission: the beam model's dose far outside a field, near the surface
    const far = m.oar(ph.wref / 2 + 18, dm, 2 * ph.wref, ph.calSsd);
    s.jawT = +clamp(100 * far, 0.05, 5).toFixed(2);
    s.mlcT = +Math.max(1.5, s.jawT).toFixed(2);
    // off-axis softening: how the beam model's off-axis ratio 10 cm out changes between 5 and 20 cm depth
    const o5 = m.oar(10 * (m.sad - 5) / m.sad, 5, 40, m.sad - 10) / m.oar(0, 5, 40, m.sad - 10), o20 = m.oar(10 * (m.sad + 10) / m.sad, 20, 40, m.sad - 10) / m.oar(0, 20, 40, m.sad - 10);
    s.soft = +clamp(100 * Math.log(o5 / o20) / (15 * ph.muTPR), 0, 15).toFixed(2);
    // spectrum hardness: the model's TPR20,10 for the reference strip equals the beam model's
    s.econA = 0;
    let hard = 1;
    for (let it = 0; it < 3; it++) {
      s.hard = hard;
      const a = pbcAxis(ph, s, ph.wref, m.sad - 10, [10])[0], b = pbcAxis(ph, s, ph.wref, m.sad - 20, [20])[0];
      const mine = Math.log(a / b) / 10;
      hard = clamp(hard * mine / ph.muTPR, 0.7, 1.4);
    }
    s.hard = +hard.toFixed(3);
    // source size: the 20 to 80% penumbra of the reference strip at 10 cm depth equals the beam model's, found through
    // the superposition engine itself on a water grid
    const ssd = m.sad - 10, ssdc = ph.calSsd, want = (() => { const p = []; for (let x = -ph.wref; x <= ph.wref + 1e-9; x += 0.02) p.push([x, m.oar(x, 10, ph.wref, ssdc)]); return penumbra(p); })();
    s.tune = 0;
    const pen = fw => { s.srcSize = fw; const r = waterRaw(ph, s, 'ccc', ph.wref, ssdc, 0.25); return penumbra(rowAt(r, 10, 0.05, ph.wref * 1.6)); };
    let lo = 0, hi = 8;
    if (pen(0) >= want) hi = 0; else { for (let it = 0; it < 9; it++) { const mid = (lo + hi) / 2; if (pen(mid) < want) lo = mid; else hi = mid; } }
    s.srcSize = +((lo + hi) / 2).toFixed(2);
    // leaf-end offset: the width at 50% of the reference strip at 10 cm depth equals the beam model's
    const wantW = (() => { const p = []; for (let x = -ph.wref * 1.5; x <= ph.wref * 1.5 + 1e-9; x += 0.02) p.push([x, m.oar(x, 10, ph.wref, ssdc)]); return widthAt(p, 0.5); })();
    for (let it = 0; it < 3; it++) {
      const r = waterRaw(ph, s, 'ccc', ph.wref, ssdc, 0.25), got = widthAt(rowAt(r, 10, 0.02, ph.wref * 1.5), 0.5);
      s.dlg = clamp(s.dlg + 10 * (wantW - got), SKEY.dlg.min, SKEY.dlg.max);
    }
    s.dlg = +s.dlg.toFixed(2);
    s.tune = 1;
    // electron contamination: what the model lacks at 2 mm depth, as a share of the maximum
    const dd = [0.2, dm], raw = pbcAxis(ph, s, ph.wref, ph.calSsd, dd), ref = dd.map(d => refDose(m, 0, d, ph.wref, ph.calSsd));
    const lack = ref[0] / ref[1] - raw[0] / raw[1];
    s.econA = +clamp(100 * lack / Math.exp(-0.2 / s.econD), 0, 60).toFixed(1);
    defCache[beamId] = { fp: ph.fp, s };
    return Object.assign({}, s);
  }

  // ---------- fluence ----------
  /* The pieces of one beam that do not depend on the point. l is the distance from the central axis projected to the
   * isocentre plane (cm), za the distance from the source along the axis. */
  function beamSetup(ph, S, b, gcalc) {
    const m = ph.m, w = Math.max(0.1, +b.width || 10), off = +b.offset || 0, dlg = S.dlg / 10;
    const o = { ph, S, w, off, sad: m.sad, a1: off - w / 2 - dlg / 2, a2: off + w / 2 + dlg / 2, Tm: S.mlcT / 100, Tj: S.jawT / 100,
      sigS: S.srcSize / 10 / 2.3548, scd: S.scd, vox2: gcalc * gcalc / 12, mu: +b.mu || 0 };
    o.j1 = off - w / 2 - S.jawMargin; o.j2 = off + w / 2 + S.jawMargin;
    if (o.j1 > o.a1) o.j1 = o.a1; if (o.j2 < o.a2) o.j2 = o.a2;
    const ang = +b.wedge || 0;
    o.wg = ang ? Math.tan(ang * Math.PI / 180) * ph.muDD * (b.wedgeDir === -1 ? -1 : 1) : 0;       // per cm at the isocentre plane
    o.wc = ang ? Math.exp(-Math.abs(o.wg) * 10) * S.wedgeF : 1;                                     // central-axis wedge factor
    o.soft = S.soft / 100; o.wh = S.wedgeHard / 100;
    o.sdist = S.srcDist;
    return o;
  }
  function sigmaL(o, za) { const g = o.sigS * (za - o.scd) / o.scd; return Math.sqrt(g * g + o.vox2) * o.sad / za; }
  function edge(l, a1, a2, sg) {
    if (sg < 1e-5) return l >= a1 && l <= a2 ? 1 : 0;
    const k = 1 / (Math.SQRT2 * sg);
    return 0.5 * (erf((l - a1) * k) - erf((l - a2) * k));
  }
  function wedgeT(o, l) { return o.wg ? o.wc * Math.exp(-o.wg * clamp(l, -20, 20)) : 1; }
  // relative fluence in air at (l, za), without the inverse-square law
  function fluence(o, l, sg) {
    const ap = edge(l, o.a1, o.a2, sg), jw = Math.max(ap, edge(l, o.j1, o.j2, sg));
    return (ap + (jw - ap) * o.Tm + (1 - jw) * o.Tj) * shapeAt(o.ph, l) * wedgeT(o, l);
  }
  // the factor that stretches the radiological depth for off-axis softening and wedge hardening
  function depthScale(o, l) {
    let f = 1 + o.soft * Math.min(4, l * l / 100);
    if (o.wg) f *= Math.max(0.5, 1 + o.wh * Math.log(Math.min(1, wedgeT(o, l) / (o.S.wedgeF || 1))));
    return f;
  }
  function isl(o, za) { const d = o.sdist + za - o.sad; return (o.sdist / (d > 5 ? d : 5)) * (o.sdist / (d > 5 ? d : 5)); }

  // ---------- pencil-beam sums in water (used for commissioning and by the fits) ----------
  // dose at lateral positions xs (cm, at the depth plane) for a strip of width w, depth d, water, SSD; raw model units
  function pbcPlane(ph, S, w, ssd, d, xs, deffScale) {
    const o = beamSetup(ph, S, { width: w, mu: 1 }, 0.25), pk = pencilKernel(ph, S), za = ssd + d, mag = za / o.sad, sg = sigmaL(o, za);
    const dl = HK / mag, half = (NKL - 1), tt = termaTab(ph, S.hard), out = [];
    // fluence on a lateral lattice of spacing HK at this plane
    const L0 = Math.min(o.j1, xs[0] / mag) - 17 / mag, n = Math.ceil((Math.max(o.j2, xs[xs.length - 1] / mag) + 17 / mag - L0) / dl) + 1, F = new Float64Array(n);
    for (let i = 0; i < n; i++) F[i] = fluence(o, L0 + i * dl, sg);
    const ec = S.econA / 100 * Math.exp(-d / S.econD) * ecNorm(ph, S);
    for (const x of xs) {
      const l = x / mag, ds = d * depthScale(o, l) * (deffScale || 1), id = clamp(Math.round(ds / HK - 0.5), 0, NKD - 1), row = id * NKL;
      const fi = (l - L0) / dl, i0 = Math.round(fi), sh = fi - i0;
      let s = 0;
      for (let k = -half + 1; k < half; k++) { const j = i0 + k; if (j < 0 || j >= n) continue; const u = Math.abs(k - sh), iu = u | 0; s += F[j] * (pk.p[row + iu] + (u - iu) * (pk.p[row + iu + 1] - pk.p[row + iu])); }
      out.push((s + ec * fluence(o, l, sg)) * isl(o, za));
    }
    return out;
  }
  function pbcAxis(ph, S, w, ssd, depths) { return depths.map(d => pbcPlane(ph, S, w, ssd, d, [0])[0]); }
  // contamination is given as a share of the maximum of the reference field: the size of that maximum in raw units
  function ecNorm(ph, S) {
    const key = 'ec' + [S.hard, S.kernW, S.scatA, S.scatR].map(v => (+v).toFixed(4)).join('_');
    if (ph.tabs[key] !== undefined) return ph.tabs[key];
    const pk = pencilKernel(ph, S); let best = 0;
    for (let id = 0; id < 60; id++) { let s = pk.p[id * NKL]; for (let il = 1; il < 21; il++) s += 2 * pk.p[id * NKL + il]; if (s > best) best = s; }
    return (ph.tabs[key] = best);
  }

  // ---------- geometry ----------
  function geom(grid, b, sad) {
    const th = (+b.gantry || 0) * Math.PI / 180, dx = -Math.sin(th), dy = Math.cos(th), tx = Math.cos(th), ty = Math.sin(th);
    const ix = b.iso ? +b.iso[0] : grid.nx * grid.h / 2, iy = b.iso ? +b.iso[1] : grid.ny * grid.h / 2;
    return { dx, dy, tx, ty, sx: ix - sad * dx, sy: iy - sad * dy, sad, axis: Math.atan2(dy, dx) };
  }
  /* Ray trace on a fan grid: rays from the source through points dl apart at the isocentre plane, samples dz apart
   * along the axis. Gives the radiological depth, the geometric depth below the surface and, if asked, the logarithm
   * of the Batho correction at every sample. */
  function fanTrace(grid, rho, G, dl, dz, tmrLn) {
    const nx = grid.nx, ny = grid.ny, h = grid.h, X = nx * h, Y = ny * h;
    let zmin = Infinity, zmax = -Infinity, lmin = Infinity, lmax = -Infinity;
    for (const c of [[0, 0], [X, 0], [0, Y], [X, Y]]) {
      const rx = c[0] - G.sx, ry = c[1] - G.sy, za = rx * G.dx + ry * G.dy, lat = rx * G.tx + ry * G.ty;
      if (za < zmin) zmin = za; if (za > zmax) zmax = za;
      if (za > 5) { const l = lat * G.sad / za; if (l < lmin) lmin = l; if (l > lmax) lmax = l; }
    }
    if (zmin < 5) zmin = 5;
    if (!(lmax > lmin)) { lmin = -50; lmax = 50; }
    lmin = Math.max(lmin, -150); lmax = Math.min(lmax, 150);
    const nl = Math.ceil((lmax - lmin) / dl) + 2, nz = Math.ceil((zmax - zmin) / dz) + 2;
    const F = { nl, nz, lmin, zmin, dl, dz, deff: new Float32Array(nl * nz), dgeo: new Float32Array(nl * nz), dwater: new Float32Array(nl * nz), batho: tmrLn ? new Float32Array(nl * nz) : null };
    const bz = new Float64Array(64), br = new Float64Array(64);
    for (let j = 0; j < nl; j++) {
      const l = lmin + j * dl, vx = G.dx + l / G.sad * G.tx, vy = G.dy + l / G.sad * G.ty, ds = dz * Math.sqrt(vx * vx + vy * vy);
      let de = 0, dg = 0, dw = 0, inside = false, nb = 0, cur = 1;
      for (let k = 0; k < nz; k++) {
        const za = zmin + k * dz, px = G.sx + za * vx, py = G.sy + za * vy, ix = Math.floor(px / h), iy = Math.floor(py / h);
        const r = ix >= 0 && ix < nx && iy >= 0 && iy < ny ? rho[iy * nx + ix] : 0;
        if (!inside && r >= BODY) inside = true;
        const o = j * nz + k;
        F.deff[o] = de + 0.5 * r * ds; F.dgeo[o] = inside ? dg + 0.5 * ds : 0;
        // Water commissioning is a correction to the reference geometry. Evaluate it at the
        // SAME point in a water-equivalent phantom with the original surface and incident air
        // path. Using de here also perturbs the heterogeneous/water transport ratio (cf. the
        // definition of an inhomogeneity correction factor, AAPM Report 85, equation 11).
        const rw = r >= BODY ? 1 : r;  // preserve entrance air, gaps, exit and re-entry
        F.dwater[o] = dw + 0.5 * rw * ds; dw += rw * ds;
        if (tmrLn) {
          if (inside && Math.abs(r - cur) > 0.03 && nb < 64) { bz[nb] = dg; br[nb] = r - cur; cur = r; nb++; }
          let s = 0; for (let q = 0; q < nb; q++) s += br[q] * tmrLn(dg + 0.5 * ds - bz[q]);
          F.batho[o] = s;
        }
        de += r * ds; if (inside) dg += ds;
      }
    }
    return F;
  }
  function fanAt(F, arr, l, za) {
    let fj = (l - F.lmin) / F.dl, fk = (za - F.zmin) / F.dz;
    if (fj < 0) fj = 0; else if (fj > F.nl - 1.001) fj = F.nl - 1.001;
    if (fk < 0) fk = 0; else if (fk > F.nz - 1.001) fk = F.nz - 1.001;
    const j = fj | 0, k = fk | 0, a = fj - j, c = fk - k, o = j * F.nz + k;
    return (arr[o] * (1 - c) + arr[o + 1] * c) * (1 - a) + (arr[o + F.nz] * (1 - c) + arr[o + F.nz + 1] * c) * a;
  }

  // ---------- density map ----------
  function densityFor(grid, S, b, G, forMC) {
    const n = grid.nx * grid.ny, rho = new Float32Array(n), src = grid.rho;
    const off = S.ctOffset / 1000, ot = S.ovThresh, ov = S.ovValue, het = S.hetero;
    for (let i = 0; i < n; i++) {
      let r = src[i] > 0 ? src[i] : 0;
      if (r >= BODY || (r > 0.0005 && ot > 0)) {
        if (!forMC && off && r >= BODY) r = Math.max(0, r + off);
        if (ot > 0 && r < ot && isInsideHint(src, grid, i)) r = ov;
      }
      rho[i] = r;
    }
    if (b && b.bolus > 0) addBolus(grid, rho, G, b);
    if (het === 0) for (let i = 0; i < n; i++) if (rho[i] >= BODY) rho[i] = 1;
    return rho;
  }
  // an air cell counts as inside the patient for the override if it has body on both sides in its row
  function isInsideHint(src, grid, i) {
    if (src[i] >= BODY) return true;
    const nx = grid.nx, iy = (i / nx) | 0, ix = i - iy * nx; let l = false, r = false;
    for (let x = ix - 1; x >= 0 && !l; x--) if (src[iy * nx + x] >= BODY) l = true;
    for (let x = ix + 1; x < nx && !r; x++) if (src[iy * nx + x] >= BODY) r = true;
    return l && r;
  }
  function addBolus(grid, rho, G, b) {
    const nx = grid.nx, ny = grid.ny, h = grid.h, t = +b.bolus, w = (+b.width || 10) / 2 + 1.5, off = +b.offset || 0;
    for (let l = off - w; l <= off + w; l += h * 0.4) {
      const vx = G.dx + l / G.sad * G.tx, vy = G.dy + l / G.sad * G.ty, n = Math.hypot(vx, vy);
      // find the entry point, then fill backwards
      let zin = -1;
      for (let za = Math.max(5, G.sad - 150); za < G.sad + 150; za += h * 0.4) {
        const px = G.sx + za * vx, py = G.sy + za * vy, ix = Math.floor(px / h), iy = Math.floor(py / h);
        if (ix >= 0 && ix < nx && iy >= 0 && iy < ny && grid.rho[iy * nx + ix] >= BODY) { zin = za; break; }
      }
      if (zin < 0) continue;
      for (let s = 0; s <= t; s += h * 0.4) {
        const za = zin - s / n, px = G.sx + za * vx, py = G.sy + za * vy, ix = Math.floor(px / h), iy = Math.floor(py / h);
        if (ix >= 0 && ix < nx && iy >= 0 && iy < ny && rho[iy * nx + ix] < BODY) rho[iy * nx + ix] = 1;
      }
    }
  }

  // ---------- stopping-power ratios (water to medium), from the engine's tables ----------
  const sprCache = {};
  function sprTable(ph) {
    if (sprCache[ph.id]) return sprCache[ph.id];
    const B = ENG(), W = B.MATS.find(m => m.key === 'water'), E = B.EGRID, n = E.length, flu = new Float64Array(n);
    // slowing-down spectrum of Compton electrons: the number started above E, over the total stopping power of water
    for (const l of ph.lines) {
      const k = l.E / B.ME, edge = l.E * 2 * k / (1 + 2 * k), wt = l.w * l.mu;
      for (let i = 0; i < n; i++) if (E[i] < edge && E[i] > 0.01) flu[i] += wt * (1 - E[i] / edge) / (W.sColE[i] + W.sRad[i]);
    }
    const t = {};
    for (const m of B.MATS) {
      if (!m.rho || !m.sColE) continue;
      let a = 0, b = 0;
      for (let i = 1; i < n; i++) { const dE = E[i] - E[i - 1]; a += flu[i] * W.sColE[i] * dE; b += flu[i] * m.sColE[i] * dE; }
      t[m.index] = b > 0 ? a / b : 1;
    }
    return (sprCache[ph.id] = t);
  }
  function sprOfRho(t, r) {                            // for a density with no material: water to bone above 1.1
    const M = media(), bone = M.find(m => m.key === 'bone'), lung = M.find(m => m.key === 'lung'), air = M.find(m => m.key === 'air');
    if (r < BODY) return t[air.id] || 1;
    if (r < 0.62) return t[lung.id] || 1;
    if (r <= 1.1) return 1;
    return 1 + (t[bone.id] - 1) * clamp((r - 1.1) / (bone.rho - 1.1), 0, 1.3);
  }

  // ---------- commissioning tables ----------
  /* For 'pbc' and 'ccc': the ratio of the beam model's dose on the axis in water to the raw model's, made once with
   * the default settings, against depth (0.25 cm steps) and strip width. N is the value at the calibration point of
   * the reference strip (the absolute calibration); f = ratio / N is the fine-tune table. */
  const WN = [0.5, 0.55, 0.6, 0.65, 0.7, 0.775, 0.85, 0.925, 1, 1.125, 1.25, 1.375, 1.5, 1.625, 1.75, 1.875, 2, 2.25, 2.5, 3, 3.5, 4, 5, 7.5, 10, 15, 20], NCD = 160, CD = 0.25, XC = 0.125;   // XC: the centre of a cell next to the axis on the 0.25 cm commissioning grid
  const corrCache = {}, logWidths = WN.map(w => Math.log(w));
  // FFF fluence changes with depth; MR beams also have a signed lateral response.
  // Keep the historical flattened-beam width grid and profile correction separate.
  const FFF_WIDTHS = WN.concat([30, 40]), FFF_LOG_WIDTHS = FFF_WIDTHS.map(Math.log);
  const FFF_PLANES = [0.125, 0.5, 1, 2, 4, 7, 10, 15, 22, 30, 39.75];
  const FFF_STEP = 0.0625, FFF_POINTS = 513;
  function corrTable(ph, algo) {
    const key = ph.id + algo;
    if (corrCache[key] && corrCache[key].fp === ph.fp) return corrCache[key];
    const S = Object.assign(defaults(ph.id), { tune: 0 }), m = ph.m, ssd = ph.calSsd;
    const widths = m.fff ? FFF_WIDTHS : WN, logs = m.fff ? FFF_LOG_WIDTHS : logWidths;
    const f = new Float32Array(widths.length * NCD);
    const profile = m.fff ? { f: new Float32Array(widths.length * FFF_POINTS * FFF_PLANES.length * (m.B ? 2 : 1)), sides: m.B ? 2 : 1 } : null;
    const depths = []; for (let i = 0; i < NCD; i++) depths.push((i + 0.5) * CD);
    let N = 1;
    for (let iw = 0; iw < widths.length; iw++) {
      const w = widths[iw], r = waterRaw(ph, S, algo, w, ssd, 0.25), nx = r.nx, c = nx / 2;
      if (profile) fillFffProfile(profile, iw, r, m, w, ssd);
      for (let i = 0; i < NCD; i++) f[iw * NCD + i] = refSym(m, XC, depths[i], w, ssd) / (0.5 * (r.d[i * nx + c - 1] + r.d[i * nx + c]));
    }
    const iref = WN.indexOf(5), wr = ph.wref;
    N = corrLook({ f, N: 1, widths, logs }, ph.calDepth, wr);
    for (let i = 0; i < f.length; i++) f[i] /= N;
    return (corrCache[key] = { fp: ph.fp, f, N, iref, widths, logs, profile });
  }
  function corrLook(C, d, w) {
    const widths = C.widths || WN, logs = C.logs || logWidths;
    const lw = Math.log(clamp(w, widths[0], widths[widths.length - 1]));
    let i = 0; while (i < widths.length - 2 && lw > logs[i + 1]) i++;
    const a = (lw - logs[i]) / (logs[i + 1] - logs[i]);
    let x = d / CD - 0.5; if (x < 0) x = 0; else if (x > NCD - 1.001) x = NCD - 1.001;
    const k = x | 0, c = x - k, f = C.f;
    return (f[i * NCD + k] * (1 - c) + f[i * NCD + k + 1] * c) * (1 - a) + (f[(i + 1) * NCD + k] * (1 - c) + f[(i + 1) * NCD + k + 1] * c) * a;
  }
  /* The profile table: the ratio of the beam model's off-axis ratio in water at 10 cm depth to the raw model's, against
   * the distance from the field edge and the strip width, made once with the default settings. It does what the
   * fluence and profile fitting of a real commissioning does (the horn, the roll-off, the dose far outside).
   * Steps of 0.0625 cm: with 0.125 cm the axis of a strip of 0.55 to 0.8 cm lay up to 7 % off (24 December 2026). */
  const PE0 = -8, PDE = 0.0625, PNE = 321;
  const profCache = {};
  function profTable(ph, algo) {
    const key = ph.id + algo;
    if (profCache[key] && profCache[key].fp === ph.fp) return profCache[key];
    const S = Object.assign(defaults(ph.id), { tune: 0 }), m = ph.m, ssd = ph.calSsd, mag = (ssd + 10) / m.sad, f = new Float32Array(WN.length * PNE);
    for (let iw = 0; iw < WN.length; iw++) {
      const w = WN[iw], r = waterRaw(ph, S, algo, w, ssd, 0.25), row = rowAt(r, 10, 0.125, w * 1.5 * mag + 14), mid = row.length >> 1;
      const at = x => { const ax = Math.abs(x); let i = mid; while (i < row.length - 2 && row[i + 1][0] <= ax) i++; const a = row[i], b = row[i + 1]; return (a[1] + (ax - a[0]) / (b[0] - a[0]) * (b[1] - a[1])); };
      const c0 = at(XC * mag), o0 = symOar(m, XC * mag, 10, w, ssd);
      for (let k = 0; k < PNE; k++) {
        const l = Math.max(0, w / 2 + PE0 + k * PDE), x = l * mag;
        const cv = x < row[row.length - 2][0] ? at(x) : row[row.length - 1][1], calc = Math.max(1e-6, cv / c0), want = symOar(m, x, 10, w, ssd) / o0;
        f[iw * PNE + k] = clamp(want / calc, 0.05, 4);
      }
    }
    return (profCache[key] = { fp: ph.fp, f });
  }
  function profLook(P, l, w) {
    const e = Math.abs(l) - w / 2, lw = Math.log(clamp(w, WN[0], WN[WN.length - 1]));
    let i = 0; while (i < WN.length - 2 && lw > logWidths[i + 1]) i++;
    const a = (lw - logWidths[i]) / (logWidths[i + 1] - logWidths[i]);
    let x = (e - PE0) / PDE; if (x < 0) x = 0; else if (x > PNE - 1.001) x = PNE - 1.001;
    const k = x | 0, c = x - k, f = P.f;
    return (f[i * PNE + k] * (1 - c) + f[i * PNE + k + 1] * c) * (1 - a) + (f[(i + 1) * PNE + k] * (1 - c) + f[(i + 1) * PNE + k + 1] * c) * a;
  }
  // Build depth-resolved FFF ratios from the same raw water dose used by corrTable.
  // The axial ratio uses the symmetric pair of cells adjacent to the axis. Retain
  // the signed MR response on each side rather than imposing mirror symmetry.
  function fillFffProfile(P, iw, r, m, w, ssd) {
    for (let ip = 0; ip < FFF_PLANES.length; ip++) {
      const depth = FFF_PLANES[ip], mag = (ssd + depth) / m.sad;
      const row = rowAt(r, depth, 0.125, w * 1.5 * mag + 14), mid = row.length >> 1;
      const at = x => {
        const pos = clamp(mid + x / 0.125, 0, row.length - 1), i = Math.min(row.length - 2, Math.floor(pos));
        return row[i][1] + (pos - i) * (row[i + 1][1] - row[i][1]);
      };
      const c0 = 0.5 * (at(XC) + at(-XC)), o0 = symOar(m, XC, depth, w, ssd);
      for (let side = 0; side < P.sides; side++) {
        const off = ((iw * P.sides + side) * FFF_PLANES.length + ip) * FFF_POINTS;
        for (let k = 0; k < FFF_POINTS; k++) {
          const x = (side ? -1 : 1) * k * FFF_STEP * mag;
          const calc = Math.max(1e-6, at(x) / c0);
          const want = (P.sides === 2 ? m.oar(x, depth, w, ssd) : symOar(m, x, depth, w, ssd)) / o0;
          P.f[off + k] = clamp(want / calc, 0.05, 4);
        }
      }
    }
  }
  // Interpolate widths in log space. Inside the aperture, match fractional field
  // position; beyond its edge, match distance from the edge to retain penumbra.
  function fffFieldProfile(P, w) {
    const lw = Math.log(clamp(w, FFF_WIDTHS[0], FFF_WIDTHS[FFF_WIDTHS.length - 1]));
    let i = 0; while (i < FFF_WIDTHS.length - 2 && lw > FFF_LOG_WIDTHS[i + 1]) i++;
    const a = (lw - FFF_LOG_WIDTHS[i]) / (FFF_LOG_WIDTHS[i + 1] - FFF_LOG_WIDTHS[i]);
    const n = FFF_POINTS * FFF_PLANES.length * P.sides, f = new Float64Array(n);
    for (let k = 0; k < FFF_POINTS; k++) {
      const l = k * FFF_STEP, half = w / 2;
      const at = (iw, base) => {
        const mapped = l <= half ? l * FFF_WIDTHS[iw] / w : l - half + FFF_WIDTHS[iw] / 2;
        const pos = clamp(mapped / FFF_STEP, 0, FFF_POINTS - 1), left = Math.min(FFF_POINTS - 2, Math.floor(pos));
        const j = iw * n + base + left;
        return P.f[j] + (pos - left) * (P.f[j + 1] - P.f[j]);
      };
      for (let base = 0; base < n; base += FFF_POINTS) f[base + k] = (1 - a) * at(i, base) + a * at(i + 1, base);
    }
    return { f, sides: P.sides };
  }
  function fffProfileLook(P, l, depth) {
    // Outside the sampled lateral/depth domain, hold the outermost factor.
    const pos = clamp(Math.abs(l) / FFF_STEP, 0, FFF_POINTS - 1), k = Math.min(FFF_POINTS - 2, Math.floor(pos)), c = pos - k;
    let i = 0; while (i < FFF_PLANES.length - 2 && depth > FFF_PLANES[i + 1]) i++;
    const b = clamp((depth - FFF_PLANES[i]) / (FFF_PLANES[i + 1] - FFF_PLANES[i]), 0, 1);
    const j = (i + (P.sides === 2 && l < 0 ? FFF_PLANES.length : 0)) * FFF_POINTS + k, f = P.f;
    return (f[j] * (1 - c) + f[j + 1] * c) * (1 - b) + (f[j + FFF_POINTS] * (1 - c) + f[j + FFF_POINTS + 1] * c) * b;
  }
  // the change of scale when the calibration is entered at another depth, and the cGy per MU setting
  function calScale(ph, S) {
    const m = ph.m, a = refDose(m, 0, ph.calDepth, ph.wref, ph.calSsd), b = refDose(m, 0, S.calDepth, ph.wref, ph.calSsd);
    return S.cal * a / b;
  }

  // ---------- one beam, analytic ----------
  /* Dose of one beam on the calculation grid for 1 MU, before the calibration factor for 'pbc' and 'ccc' (raw model
   * units) and in cGy for 'epl'. gcalc is the grid spacing in cm. */
  function computeBeamRaw(grid, rho, b, ph, S, algo, gcalc, extra) {
    const nx = grid.nx, ny = grid.ny, h = grid.h, n = nx * ny, m = ph.m, G = geom(grid, b, m.sad), o = beamSetup(ph, S, b, gcalc);
    const out = new Float32Array(n);
    const sq = eqSquare(o.w, m), dmx = m.dmax(sq), t0 = m.tpr(dmx, sq);
    const batho = algo === 'epl' && S.hetero > 0 && S.eplCorr === 1;
    const tmrLn = batho ? (x => Math.log(Math.max(1e-6, m.tpr(Math.max(0, x) + dmx, sq) / t0))) : null;
    const F = fanTrace(grid, rho, G, h / 2, h / 2, tmrLn);
    if (extra) extra.F = F;
    if (algo === 'epl') {
      for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        const rx = (ix + 0.5) * h - G.sx, ry = (iy + 0.5) * h - G.sy, za = rx * G.dx + ry * G.dy;
        if (za < 6) continue;
        const lat = rx * G.tx + ry * G.ty, l = lat * G.sad / za, c = iy * nx + ix;
        const dg = fanAt(F, F.dgeo, l, za), de = fanAt(F, F.deff, l, za);
        let d = batho || S.hetero === 0 ? dg : de, cf = 1;
        if (batho) cf = Math.exp(fanAt(F, F.batho, l, za));
        if (o.wg) d *= depthScale(o, l) / (1 + o.soft * Math.min(4, l * l / 100));
        const ssd = za - d;
        if (ssd < 10) continue;
        // the beam model at the same distance from the source and the radiological depth; the edge follows the offset
        let v = refAxis(m, d, o.w, ssd) * m.oar(lat - o.off * za / G.sad, d, o.w, ssd);
        if (o.off) v *= shapeAt(ph, l) / shapeAt(ph, l - o.off);
        // the beam model takes the inverse square from its own source; move it to the distance in the settings
        if (o.sdist !== G.sad) v *= isl(o, za) / ((G.sad / za) * (G.sad / za));
        out[c] = v * cf * wedgeT(o, l);
      }
      return out;
    }
    const tt = termaTab(ph, S.hard), ecA = S.econA / 100 * ecNorm(ph, S), ecD = S.econD;
    const C = S.tune ? corrTable(ph, algo) : null, P = C ? (m.fff ? fffFieldProfile(C.profile, o.w) : profTable(ph, algo)) : null;
    if (algo === 'pbc') {
      const pk = pencilKernel(ph, S), nl = F.nl, nz = F.nz, D = new Float32Array(nl * nz), Fl = new Float64Array(nl), Fc = new Float64Array(nl), dep = S.hetero === 0 ? F.dgeo : F.deff;
      // Flattened beams use one profile per fan ray; FFF profiles also depend on depth.
      const NEAR = 2.5, scale = new Float64Array(nl), profile = P ? new Float64Array(nl) : null;
      for (let j = 0; j < nl; j++) {
        const l = F.lmin + j * F.dl;
        scale[j] = depthScale(o, l);
        if (P && !m.fff) profile[j] = profLook(P, l - o.off, o.w);
      }
      for (let k = 0; k < nz; k++) {
        const za = F.zmin + k * F.dz, mag = za / G.sad, sg = sigmaL(o, za), sp = F.dl * mag, isq = isl(o, za);
        let any = false;
        for (let j = 0; j < nl; j++) { Fl[j] = fluence(o, F.lmin + j * F.dl, sg); }
        // running mean over 4 samples for the far part of the kernel
        for (let j = 0; j < nl; j++) { let s = 0, c = 0; for (let q = -2; q <= 1; q++) { const jj = j + q; if (jj >= 0 && jj < nl) { s += Fl[jj]; c++; } } Fc[j] = s / c; }
        const nNear = Math.ceil(NEAR / sp), stepF = 4, nFar = Math.floor(15.8 / (sp * stepF)), rs = sp / HK;
        for (let j = 0; j < nl; j++) {
          const oo = j * nz + k, de = dep[oo];
          const ds = de * scale[j], id = clamp(Math.round(ds / HK - 0.5), 0, NKD - 1), row = id * NKL;
          let s = 0;
          for (let q = -nNear; q <= nNear; q++) { const jj = j + q; if (jj < 0 || jj >= nl) continue; const u = Math.abs(q) * rs, iu = u | 0; if (iu >= NKL - 1) continue; s += Fl[jj] * (pk.p[row + iu] + (u - iu) * (pk.p[row + iu + 1] - pk.p[row + iu])); }
          let s2 = 0;
          for (let q = 1; q <= nFar; q++) {
            const u = (nNear + 0.5 + (q - 0.5) * stepF) * rs, iu = u | 0; if (iu >= NKL - 1) break;
            const kv = pk.p[row + iu] + (u - iu) * (pk.p[row + iu + 1] - pk.p[row + iu]), off = nNear + 1 + (q - 1) * stepF + 2;
            const ja = j - off, jb = j + off;
            s2 += kv * ((ja >= 0 ? Fc[ja] : 0) + (jb < nl ? Fc[jb] : 0));
          }
          let v = (s + s2 * stepF) * rs;
          if (ecA) v += ecA * Math.exp(-de / ecD) * Fl[j];
          v *= isq;
          if (C && !m.fff) v *= corrLook(C, S.hetero === 0 ? de : F.dwater[oo], o.w);
          if (P && !m.fff) v *= profile[j];
          D[oo] = v;
        }
      }
      for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        const rx = (ix + 0.5) * h - G.sx, ry = (iy + 0.5) * h - G.sy, za = rx * G.dx + ry * G.dy;
        if (za < 6) continue;
        const l = (rx * G.tx + ry * G.ty) * G.sad / za;
        let v = fanAt(F, D, l, za);
        if (C && m.fff) {
          // Apply the water correction after fan interpolation, at the scored
          // point. Preserve the raw heterogeneous/water response on each ray.
          const d = fanAt(F, S.hetero === 0 ? F.dgeo : F.dwater, l, za);
          v *= corrLook(C, d, o.w) * fffProfileLook(P, l - o.off, d / Math.sqrt(1 + (l / m.sad) ** 2));
        }
        out[iy * nx + ix] = v;
      }
      return out;
    }
    // collapsed cone
    const T = new Float32Array(n), rb = new Uint16Array(n), ai = new Uint8Array(n), refDepth = new Float32Array(n), LL = new Float32Array(n), EC = ecA ? new Float32Array(n) : null;
    const full = S.hetero === 2;
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const c = iy * nx + ix, rx = (ix + 0.5) * h - G.sx, ry = (iy + 0.5) * h - G.sy, za = rx * G.dx + ry * G.dy;
      const r = rho[c];
      rb[c] = full ? Math.min(NR - 1, Math.round(r / RSTEP)) : (r >= BODY ? Math.round(1 / RSTEP) : Math.min(NR - 1, Math.round(r / RSTEP)));
      ai[c] = (NA - 1) / 2;
      if (za < 6) continue;
      const lat = rx * G.tx + ry * G.ty, l = lat * G.sad / za, sg = sigmaL(o, za), de = fanAt(F, S.hetero === 0 ? F.dgeo : F.deff, l, za);
      const fl = fluence(o, l, sg) * isl(o, za);
      refDepth[c] = S.hetero === 0 ? de : fanAt(F, F.dwater, l, za); LL[c] = l;
      T[c] = fl * tabAt(tt, de * depthScale(o, l));
      if (EC) EC[c] = ecA * Math.exp(-de / ecD) * fl;
      if (S.tilt) ai[c] = clamp(Math.round((Math.atan2(lat, za) + AMAX) / (2 * AMAX) * (NA - 1)), 0, NA - 1);
    }
    const acc = new Float64Array(n);
    cccSweep(nx, ny, h, T, rb, ai, G.axis, makeKernel(ph, S, Math.max(4, Math.round(S.cones))), acc);
    for (let c = 0; c < n; c++) {
      let v = acc[c] + (EC ? EC[c] : 0);
      if (C) {
        v *= corrLook(C, refDepth[c], o.w);
        if (P) v *= m.fff
          ? fffProfileLook(P, LL[c] - o.off, refDepth[c] / Math.sqrt(1 + (LL[c] / m.sad) ** 2))
          : profLook(P, LL[c] - o.off, o.w);
      }
      out[c] = v;
    }
    return out;
  }

  // ---------- compute ----------
  function coarsen(grid, g) {                          // block means of the density on a grid of spacing about g
    const f = Math.max(1, Math.round(g / grid.h));
    if (f === 1) return null;
    const nx = Math.ceil(grid.nx / f), ny = Math.ceil(grid.ny / f), rho = new Float32Array(nx * ny), cnt = new Float32Array(nx * ny);
    for (let iy = 0; iy < grid.ny; iy++) for (let ix = 0; ix < grid.nx; ix++) { const c = ((iy / f) | 0) * nx + ((ix / f) | 0); rho[c] += Math.max(0, grid.rho[iy * grid.nx + ix]); cnt[c]++; }
    for (let i = 0; i < rho.length; i++) rho[i] /= cnt[i] || 1;
    return { nx, ny, h: grid.h * f, rho, f };
  }
  function refine(cg, d, grid) {                       // bilinear interpolation back to the job grid
    const out = new Float32Array(grid.nx * grid.ny), f = cg.f;
    for (let iy = 0; iy < grid.ny; iy++) {
      let y = (iy + 0.5) / f - 0.5; y = clamp(y, 0, cg.ny - 1); const y0 = Math.min(cg.ny - 2 < 0 ? 0 : cg.ny - 2, y | 0), fy = cg.ny > 1 ? y - y0 : 0;
      for (let ix = 0; ix < grid.nx; ix++) {
        let x = (ix + 0.5) / f - 0.5; x = clamp(x, 0, cg.nx - 1); const x0 = Math.min(cg.nx - 2 < 0 ? 0 : cg.nx - 2, x | 0), fx = cg.nx > 1 ? x - x0 : 0;
        const a = y0 * cg.nx + x0, b = cg.ny > 1 ? a + cg.nx : a, e = cg.nx > 1 ? 1 : 0;
        out[iy * grid.nx + ix] = (d[a] * (1 - fx) + d[a + e] * fx) * (1 - fy) + (d[b] * (1 - fx) + d[b + e] * fx) * fy;
      }
    }
    return out;
  }
  function checkJob(job) {
    if (!job || !job.grid || !job.grid.rho) throw new Error('tpscalc: the job needs grid.rho');
    const g = job.grid;
    if (g.rho.length !== g.nx * g.ny) throw new Error('tpscalc: grid.rho has ' + g.rho.length + ' cells, expected ' + g.nx * g.ny);
    if (!Array.isArray(job.beams) || !job.beams.length) throw new Error('tpscalc: the job has no beams');
    if (!ALGOS.some(a => a.id === job.algo)) throw new Error('tpscalc: unknown algorithm "' + job.algo + '"');
  }
  function compute(job) {
    checkJob(job);
    const t0 = now(), grid = job.grid, n = grid.nx * grid.ny, notes = [];
    if (job.algo === 'mc') {
      const hnd = mcStart(job, { local: true }); let r = null;
      for (;;) { r = hnd.step(200); if (r.done) break; }
      return { dose: r.dose, unc: r.unc, ms: now() - t0, notes: r.notes, histories: r.histories, meanUnc: r.meanUnc };
    }
    const dose = new Float32Array(n);
    let gridNote = false, tunedFff = false;
    for (const b of job.beams) {
      const ph = phys(b.beam), S = merged(b.beam, job.settings), G = geom(grid, b, ph.m.sad);
      if (job.algo !== 'epl' && ph.m.fff && S.tune) tunedFff = true;
      const rho = densityFor(grid, S, b, G, false), fine = { nx: grid.nx, ny: grid.ny, h: grid.h, rho };
      const g = S.grid / 10, cg = g > grid.h * 1.4 ? coarsen(fine, g) : null;
      if (g < grid.h * 0.7) gridNote = true;
      const use = cg || fine;
      let d = computeBeamRaw(use, use.rho, b, ph, S, job.algo, use.h);
      if (cg) d = refine(cg, d, grid);
      let k = (+b.mu || 0) * calScale(ph, S);
      if (job.algo !== 'epl') k *= S.tune ? corrTable(ph, job.algo).N : corrTable(ph, job.algo).N;
      const spr = S.doseTo === 0 ? sprTable(ph) : null, mat = grid.mat;
      for (let i = 0; i < n; i++) {
        if (!(rho[i] > 0.0005)) continue;
        let v = d[i] * k;
        if (spr) v /= (mat && spr[mat[i]] && S.hetero > 0 ? spr[mat[i]] : sprOfRho(spr, rho[i]));
        dose[i] += v;
      }
    }
    const S0 = merged(job.beams[0].beam, job.settings);
    notes.push('Slice geometry: every field is a long strip; on the axis it has the dose of the square field with the same dose at 10 cm depth (BM-GEOM-001).');
    if (job.algo === 'epl') notes.push('Measurement-based: source, collimator, spectrum and kernel settings do not apply; profiles and transmission are the measured ones.');
    if (job.algo === 'pbc' && S0.hetero === 2) notes.push('Pencil-beam convolution cannot scale its kernel sideways: full correction is the same as path length only here.');
    if (job.algo === 'ccc' && S0.hetero === 1) notes.push('Path length only: TERMA uses the radiological depth, the kernels spread energy as in water.');
    if (S0.hetero === 0) notes.push('Heterogeneity correction is off: everything inside the patient is water.');
    notes.push(S0.doseTo === 0 ? 'Dose to medium: the engine computes dose to water of the local density and divides by the water-to-medium stopping-power ratio (approximate).' : 'Dose to water of the local density.');
    if (gridNote) notes.push('The calculation grid asked for is finer than the density map; the map spacing was used.');
    if (tunedFff) notes.push('The FFF profile fit uses water calculations. Very narrow fields and large offsets can give substantial errors, including in the absolute dose near the surface.');
    if (job.algo !== 'epl' && !S0.tune) notes.push('Commissioning fine-tune tables are off: raw model with the reference-point calibration only.');
    return { dose, unc: null, ms: now() - t0, notes };
  }

  // ---------- Monte Carlo ----------
  const mcCal = {};
  function mcKey(ph, S) { return [ph.id, ph.fp, S.hard, S.mcEcut, S.srcDist, S.bField].join('|'); }
  const BATCH = 1000;                                  // histories per statistical batch

  /* The worker pool. Histories are sampled here (cheap) and sent in batches to workers that run the engine; each batch
   * comes back as the energy it deposited. Without Worker (Node, old browsers) everything runs on this thread. */
  const WORKER_TPS = `
    var B = self.BeamEngine, ctx = {};
    self.onmessage = function (ev) {
      var m = ev.data;
      if (m.drop) { delete ctx[m.id]; return; }
      if (m.init) { var W0 = B.createWorld(m.nx, m.ny, m.h); W0.mat.set(m.mat); W0.ecut = m.ecut; if (m.bz) W0.bz.fill(m.bz); ctx[m.id] = { W: W0, ptx: m.ptx, pty: m.pty }; B.seed((m.seed | 0) + 1); return; }
      var c = ctx[m.id];
      if (!c) { self.postMessage({ tag: m.tag, id: m.id, miss: true }); return; }
      var W = c.W, a = m.hist, nh = a.length / 5, beam = { q: 0, E: 1, x: 0, y: 0, angle: 0 }, pt = { x: c.ptx, y: c.pty, ref: 1 };
      W.edep.fill(0);
      for (var k = 0; k < nh; k++) {
        var E = a[5 * k + 3]; if (!(E > 0)) continue;
        beam.E = E; beam.x = a[5 * k]; beam.y = a[5 * k + 1]; beam.angle = a[5 * k + 2]; pt.ref = a[5 * k + 4]; W.pt = pt;
        B.run(W, beam, 1);
      }
      var e = new Float64Array(W.edep);
      self.postMessage({ tag: m.tag, id: m.id, edep: e }, [e.buffer]);
    };`;
  const POOL = { ok: null, factory: null, list: null, queue: [], tags: {}, tag: 0, ctxId: 0 };
  function poolGet() {
    if (POOL.ok !== null) return POOL.ok ? POOL : null;
    POOL.ok = false;
    try {
      let mk = POOL.factory;
      if (!mk && typeof Worker !== 'undefined' && typeof document !== 'undefined' && typeof URL !== 'undefined' && document.getElementById && document.getElementById('src-engine')) {
        const src = document.getElementById('src-engine').textContent + WORKER_TPS, url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        mk = () => new Worker(url);
      }
      if (!mk) return null;
      const n = POOL.size || Math.max(1, Math.min(10, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 1));
      POOL.list = [];
      for (let i = 0; i < n; i++) {
        const e = { w: mk(), busy: 0, inited: {} };
        e.w.onmessage = ev => { const d = ev.data, t = POOL.tags[d.tag]; e.busy--; delete POOL.tags[d.tag]; if (t && t.cb) t.cb(d); pump(); };
        e.w.onerror = () => { POOL.failed = true; };
        POOL.list.push(e);
      }
      POOL.ok = true;
      return POOL;
    } catch (e) { POOL.list = null; POOL.ok = false; return null; }
  }
  function pump() {
    const P = POOL;
    while (P.queue.length) {
      let best = null; for (const e of P.list) if (e.busy < 2 && (!best || e.busy < best.busy)) best = e;
      if (!best) return;
      const j = P.queue.shift(), ctx = j.ctx;
      if (!best.inited[ctx.id]) { best.inited[ctx.id] = 1; best.w.postMessage(Object.assign({ init: true, id: ctx.id, seed: (Math.random() * 1e9) | 0 }, ctx.init)); }
      const tag = ++P.tag; P.tags[tag] = j; best.busy++;
      best.w.postMessage({ id: ctx.id, tag: tag, hist: j.hist }, [j.hist.buffer]);
    }
  }
  function poolSubmit(ctx, hist, cb) { POOL.queue.push({ ctx, hist, cb }); pump(); }
  function poolDrop(ctx) { if (POOL.list) for (const e of POOL.list) if (e.inited[ctx.id]) { delete e.inited[ctx.id]; e.w.postMessage({ drop: true, id: ctx.id }); } }
  function poolBacklog() { let n = POOL.queue.length; if (POOL.list) for (const e of POOL.list) n += e.busy; return n; }

  // block means of the density over the body cells only; a block with less than half its cells in the body is air
  function coarsenMC(grid, rho, f) {
    const nx = Math.ceil(grid.nx / f), ny = Math.ceil(grid.ny / f), r = new Float32Array(nx * ny), cnt = new Float32Array(nx * ny), tot = new Float32Array(nx * ny);
    for (let iy = 0; iy < grid.ny; iy++) for (let ix = 0; ix < grid.nx; ix++) {
      const c = ((iy / f) | 0) * nx + ((ix / f) | 0), v = rho[iy * grid.nx + ix]; tot[c]++;
      if (v >= BODY) { r[c] += v; cnt[c]++; }
    }
    for (let i = 0; i < r.length; i++) r[i] = cnt[i] * 2 >= tot[i] && cnt[i] > 0 ? r[i] / cnt[i] : 0.001;
    return { nx, ny, h: grid.h * f, rho: r, f };
  }

  /* One beam prepared for the engine. Histories are sampled along the isocentre plane with density 1 inside the
   * field and its surroundings and Q outside, and carry the fluence there as their weight; the engine's point-source
   * weight turns the 1/r of a fan in the slice into 1/r2. */
  function mcBeam(grid, matArr, b, ph, S, B) {
    const m = ph.m, G = geom(grid, b, m.sad), o = beamSetup(ph, S, b, 0), W = B.createWorld(grid.nx, grid.ny, grid.h);
    W.mat.set(matArr); W.ecut = S.mcEcut;
    if (S.bField) W.bz.fill(S.bField);
    const X = grid.nx * grid.h, Y = grid.ny * grid.h, core = 2.5, Q = 0.08;
    let lmin = Infinity, lmax = -Infinity;
    for (const c of [[0, 0], [X, 0], [0, Y], [X, Y]]) { const rx = c[0] - G.sx, ry = c[1] - G.sy, za = rx * G.dx + ry * G.dy; if (za > 5) { const l = (rx * G.tx + ry * G.ty) * G.sad / za; if (l < lmin) lmin = l; if (l > lmax) lmax = l; } }
    const c1 = Math.max(lmin, o.j1 - core), c2 = Math.min(lmax, o.j2 + core);
    const segs = [[lmin, c1, Q], [c1, c2, 1], [c2, lmax, Q]].filter(s => s[1] > s[0]);
    let Ctot = 0; for (const s of segs) Ctot += (s[1] - s[0]) * s[2];
    const es = Math.pow(S.hard, 1.9), cum = [], Es = [];
    let acc = 0; for (const l of ph.lines) { acc += l.w; cum.push(acc); Es.push(l.E * es); }
    for (let i = 0; i < cum.length; i++) cum[i] /= acc;
    const psx = G.sx + (m.sad - S.srcDist) * G.dx, psy = G.sy + (m.sad - S.srcDist) * G.dy;      // the virtual source for 1/r2
    const pt = { x: psx, y: psy, ref: S.srcDist }, beam = { q: 0, E: 1, x: 0, y: 0, angle: 0 };
    const cells = grid.nx * grid.ny;
    const mb = { W, G, o, C: Ctot, n: 0, sub: 0, mu: +b.mu || 0, prev: new Float64Array(cells), s2: new Float64Array(cells), nb: 0, mass: new Float32Array(cells),
      ctx: { id: ++POOL.ctxId, init: { nx: grid.nx, ny: grid.ny, h: grid.h, mat: Uint8Array.from(matArr), ecut: S.mcEcut, bz: S.bField || 0, ptx: psx, pty: psy } } };
    for (let i = 0; i < cells; i++) mb.mass[i] = (B.MATS[matArr[i]].rho || 0) * grid.h * grid.h;
    const sgS = o.sigS, blur = m.sad / o.scd - 1, rnd = B.rand;
    // sample nh histories: x, y, angle, E, point-source weight (E = 0: the ray misses the grid)
    mb.sample = function (nh) {
      const out = new Float64Array(5 * nh);
      for (let k = 0; k < nh; k++) {
        let r = rnd() * Ctot, l0 = 0, q = 1;
        for (const s of segs) { const len = (s[1] - s[0]) * s[2]; if (r <= len) { l0 = s[0] + r / s[2]; q = s[2]; break; } r -= len; }
        let wt = (l0 >= o.a1 && l0 <= o.a2 ? 1 : l0 >= o.j1 && l0 <= o.j2 ? o.Tm : o.Tj) / q;
        // finite source: the ray starts dS off the axis at the source and crosses the isocentre plane at l
        const dS = sgS > 0 ? sgS * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()) : 0, l = l0 - dS * blur;
        wt *= shapeAt(ph, l) * wedgeT(o, l);
        const ox = G.sx + dS * G.tx, oy = G.sy + dS * G.ty, qx = G.sx + m.sad * G.dx + l * G.tx, qy = G.sy + m.sad * G.dy + l * G.ty;
        let ux = qx - ox, uy = qy - oy; const nn = Math.hypot(ux, uy); ux /= nn; uy /= nn;
        let t0 = 0, t1 = Infinity;
        if (ux !== 0) { const a = (0 - ox) / ux, c = (X - ox) / ux; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } else if (ox < 0 || ox > X) continue;
        if (uy !== 0) { const a = (0 - oy) / uy, c = (Y - oy) / uy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } else if (oy < 0 || oy > Y) continue;
        if (!(t1 > t0)) continue;
        let e = rnd(), i = 0; while (i < cum.length - 1 && e > cum[i]) i++;
        let E = Es[i];
        const sc = depthScale(o, l); if (sc !== 1) E *= Math.pow(sc, -1.9);
        out[5 * k] = ox + (t0 + 1e-6) * ux; out[5 * k + 1] = oy + (t0 + 1e-6) * uy; out[5 * k + 2] = Math.atan2(uy, ux); out[5 * k + 3] = E; out[5 * k + 4] = S.srcDist * wt;
      }
      return out;
    };
    mb.local = function (arr) {
      const nh = arr.length / 5;
      for (let k = 0; k < nh; k++) {
        const E = arr[5 * k + 3]; if (!(E > 0)) continue;
        beam.E = E; beam.x = arr[5 * k]; beam.y = arr[5 * k + 1]; beam.angle = arr[5 * k + 2]; pt.ref = arr[5 * k + 4]; W.pt = pt;
        B.run(W, beam, 1);
      }
    };
    mb.run = function (nh) { mb.local(mb.sample(nh)); mb.n += nh; };
    // add the energy of one returned batch (MeV per cell) and its square, for the batch statistics
    mb.absorb = function (d) {
      const e = W.edep, s2 = mb.s2;
      for (let i = 0; i < d.length; i++) { const v = d[i]; if (v !== 0) { e[i] += v; s2[i] += v * v; } }
      mb.n += BATCH; mb.nb++;
    };
    return mb;
  }
  function mcBatchStats(mb) {
    const e = mb.W.edep, p = mb.prev, s2 = mb.s2;
    for (let i = 0; i < e.length; i++) { const d = e[i] - p[i]; if (d !== 0) { s2[i] += d * d; p[i] = e[i]; } }
    mb.nb++;
  }
  function matsFor(grid, rho, S) {
    const n = grid.nx * grid.ny, out = new Uint8Array(n), M = media(), water = M.find(m => m.key === 'water').id;
    for (let i = 0; i < n; i++) {
      let id = grid.mat && S.hetero > 0 && rho[i] === (grid.rho[i] > 0 ? grid.rho[i] : 0) ? grid.mat[i] : matOfRho(rho[i]);
      if (S.hetero === 0 && rho[i] >= BODY) id = water;
      out[i] = id;
    }
    return out;
  }

  /* The calibration of the engine for a beam and its settings: the reference strip on water at the calibration SSD,
   * energy scored at 8 to 12 cm depth within 1.5 cm of the axis, set equal to the beam model's mean dose over those cells. Run in
   * batches, so that its uncertainty comes from the spread of the batches. */
  function mcCalJob(ph, S, B) {
    const m = ph.m, h = 0.25, nx = 120, ny = 88, grid = { nx, ny, h }, water = B.MATS.find(x => x.key === 'water').index;
    const mat = new Uint8Array(nx * ny).fill(water), b = { beam: ph.id, gantry: 0, iso: [nx * h / 2, m.sad - ph.calSsd], width: ph.wref, mu: 1 };
    const mb = mcBeam(grid, mat, b, ph, Object.assign({}, S, { jawMargin: 1 }), B), W = mb.W, reg = [];
    let want = 0;
    for (let iy = 32; iy < 48; iy++) for (let ix = nx / 2 - 6; ix < nx / 2 + 6; ix++) { reg.push(iy * nx + ix); want += refDose(m, (ix + 0.5 - nx / 2) * h, (iy + 0.5) * h, ph.wref, ph.calSsd); }
    want /= reg.length;
    const cj = { done: false, k: 0, rel: 1, n: 0, nb: 0, sub: 0, R: 0, S1: 0, S2: 0, mb };
    cj.absorb = function (d) {
      let s = 0; for (const c of reg) s += d[c];
      cj.n += BATCH; cj.nb++; cj.R += s; cj.S1 += s; cj.S2 += s * s;
      if (cj.nb >= 8 && cj.nb % 10 === 0) {
        const mean = cj.S1 / cj.nb;
        cj.rel = mean > 0 ? Math.sqrt(Math.max(0, cj.S2 / cj.nb - mean * mean) / (cj.nb - 1)) / mean : 1;
        if ((cj.rel < 0.012 && cj.n >= 40000) || cj.n >= 500000) {
          const perDensity = cj.R / (reg.length * h * h) * mb.C / cj.n;        // MeV per gram per unit history density
          cj.k = want / perDensity; cj.done = true;
        }
      }
    };
    cj.runLocal = function (lim) {          // batches on this thread for at most lim ms
      const t0 = now();
      while (!cj.done && now() - t0 < lim) { W.edep.fill(0); mb.local(mb.sample(BATCH)); cj.absorb(W.edep); }
    };
    cj.feed = function () {                 // keep the pool busy
      while (!cj.done && cj.sub - cj.nb < 2 * POOL.list.length) { cj.sub++; poolSubmit(mb.ctx, mb.sample(BATCH), d => { if (!cj.done && d.edep) cj.absorb(d.edep); if (cj.done) poolDrop(mb.ctx); }); }
    };
    return cj;
  }

  function mcStart(job, opts) {
    checkJob(job);
    const B = ENG(), grid = job.grid, nf = grid.nx * grid.ny, S0 = merged(job.beams[0].beam, job.settings), pool = opts && opts.local ? null : poolGet();
    const g = S0.mcGrid / 10, f = g > grid.h * 1.4 ? Math.round(g / grid.h) : 1;
    const cgrid = f > 1 ? { nx: Math.ceil(grid.nx / f), ny: Math.ceil(grid.ny / f), h: grid.h * f, f } : null, cg = cgrid || { nx: grid.nx, ny: grid.ny, h: grid.h }, n = cg.nx * cg.ny;
    const notes = ['Monte Carlo: photons, electrons and positrons followed by the program\'s engine in the slice; coherent (Rayleigh) scattering with approximate angles and no fluorescence. Dose is calibrated once in water at 10 cm depth for the reference strip.',
      'Slice geometry: every field is a long strip, and the engine follows it as one. The other algorithms take the dose on its axis from the square field that agrees with the strip at 10 cm depth; at other depths part of the difference from them comes from that (up to about 1% at 5 cm and 2 to 3% at 20 cm depth, most for strips of 2 to 5 cm; D-21).',
      'The engine has fixed materials: each cell is air, lung (0.26 g/cm3), water or bone (1.92 g/cm3) by its density, unless the job gives materials. The CT offset does not apply.'];
    if (cgrid) notes.push('Dose is scored on a ' + (10 * cg.h).toFixed(1) + ' mm grid (setting "Monte Carlo scoring grid") and interpolated back to the calculation grid: coarser cells average more histories, so the noise falls by the ratio of the cell sizes, and details smaller than a cell are lost.');
    if (S0.bField) notes.push('Magnetic field ' + S0.bField + ' T perpendicular to the slice.');
    const st = { beams: [], phase: 'calibrate', stopped: false, done: false, hist: 0, dose: new Float32Array(nf), unc: new Float32Array(nf), cdose: new Float32Array(n), cunc: new Float32Array(n), meanUnc: NaN, last: null, t0: now(), lastAsm: 0, dirty: false };
    for (const b of job.beams) {
      const ph = phys(b.beam), S = merged(b.beam, job.settings), G = geom(grid, b, ph.m.sad), rho = densityFor(grid, S, b, G, true);
      let rhoC = rho, mat;
      if (cgrid) { rhoC = coarsenMC(grid, rho, f).rho; mat = matsFor({ nx: cg.nx, ny: cg.ny, rho: rhoC }, rhoC, S); } else mat = matsFor(grid, rho, S);
      const mb = mcBeam(cg, mat, b, ph, S, B);
      mb.ph = ph; mb.S = S; mb.rho = rhoC; mb.mat = mat; mb.spr = sprTable(ph);
      mb.key = mcKey(ph, S);
      if (!mcCal[mb.key]) mcCal[mb.key] = mcCalJob(ph, S, B);
      mb.calJob = mcCal[mb.key];
      st.beams.push(mb);
    }
    const total = Math.round(S0.mcHist), target = S0.mcUnc / 100;
    function assemble() {
      const dose = st.cdose, unc = st.cunc; dose.fill(0); unc.fill(0);
      let dmax = 0;
      for (const mb of st.beams) {
        if (!mb.n) continue;
        const k = mb.calJob.k * mb.mu * calScale(mb.ph, mb.S) * mb.ph.m.sc(headSquare(mb.o.w)) / mb.ph.m.sc(headSquare(mb.ph.wref)) * mb.C / mb.n, e = mb.W.edep, ms = mb.mass, toW = mb.S.doseTo === 1;
        for (let i = 0; i < n; i++) {
          if (!(ms[i] > 0) || !(mb.rho[i] > 0.0005)) continue;
          const fc = k / ms[i] * (toW ? (mb.spr[mb.mat[i]] || 1) : 1), d = e[i] * fc;
          dose[i] += d;
          if (mb.nb > 1) { const mean = e[i] / mb.nb, v = (mb.s2[i] / mb.nb - mean * mean) / (mb.nb - 1); if (v > 0) unc[i] += v * mb.nb * mb.nb * fc * fc; }
        }
      }
      for (let i = 0; i < n; i++) if (dose[i] > dmax) dmax = dose[i];
      let s = 0, c = 0;
      for (let i = 0; i < n; i++) { if (dose[i] > 0) { unc[i] = Math.sqrt(unc[i]) / dose[i]; if (dose[i] > 0.5 * dmax) { s += unc[i]; c++; } } }
      st.meanUnc = c ? s / c : NaN;
      if (cgrid) {
        const d = refine(cgrid, dose, grid), u = refine(cgrid, unc, grid), rho0 = job.grid.rho;
        for (let i = 0; i < nf; i++) if (!(rho0[i] > 0.0005)) { d[i] = 0; u[i] = 0; }
        st.dose.set(d); st.unc.set(u);
      } else { st.dose.set(dose); st.unc.set(unc); }
    }
    const nextBeam = () => {
      let best = null, bv = Infinity, tw = 0;
      for (const mb of st.beams) tw += Math.max(1e-9, mb.mu * mb.C);
      for (const mb of st.beams) { const share = Math.max(1e-9, mb.mu * mb.C) / tw, v = mb.sub / share; if (v < bv) { bv = v; best = mb; } }
      return best;
    };
    function finish() {
      const minB = Math.min.apply(null, st.beams.map(b => b.nb));
      st.hist = st.beams.reduce((q, b) => q + b.n, 0);
      st.done = st.hist >= total || (minB >= 10 && st.meanUnc <= target);
      if (st.done && pool) for (const mb of st.beams) poolDrop(mb.ctx);
    }
    function report() {
      const calU = Math.max.apply(null, st.beams.map(b => b.calJob.rel));
      const nn = notes.concat(['Histories ' + st.hist + (pool ? ' on ' + POOL.list.length + ' worker threads' : ' on the main thread') + '; mean statistical uncertainty above half the maximum dose ' + (100 * st.meanUnc).toFixed(1) + '% (1 sigma per scoring cell); calibration uncertainty ' + (100 * calU).toFixed(1) + '%.']);
      return (st.last = { done: st.done, histories: st.hist, dose: st.dose, unc: st.unc, phase: st.done ? 'done' : 'running', meanUnc: st.meanUnc, notes: nn, workers: pool ? POOL.list.length : 0, scoringGrid: 10 * cg.h, seconds: (now() - st.t0) / 1000 });
    }
    return {
      step(ms) {
        const t0 = now(), lim = ms || 12;
        if (st.done || st.stopped) return st.last;
        if (st.phase === 'calibrate') {
          let pending = false;
          for (const mb of st.beams) { const cj = mb.calJob; if (cj.done) continue; if (pool) cj.feed(); else cj.runLocal(Math.max(1, lim - (now() - t0))); if (!cj.done) pending = true; }
          if (pending) return (st.last = { done: false, histories: 0, dose: st.dose, unc: st.unc, phase: 'calibrating', meanUnc: NaN, notes, workers: pool ? POOL.list.length : 0 });
          st.phase = 'run';
        }
        if (pool) {
          // keep two batches per worker queued; the results arrive between calls
          const want = 2 * POOL.list.length;
          while (poolBacklog() < want && st.beams.reduce((q, b) => q + b.sub, 0) * BATCH < total) {
            const mb = nextBeam(); mb.sub++;
            poolSubmit(mb.ctx, mb.sample(BATCH), d => { if (st.stopped || st.done || !d.edep) return; mb.absorb(d.edep); st.dirty = true; });
          }
          if (st.dirty && (now() - st.lastAsm > 80 || st.done)) { assemble(); st.dirty = false; st.lastAsm = now(); finish(); }
          else if (!st.last) { st.hist = 0; }
          return report();
        }
        do { const mb = nextBeam(); mb.sub++; mb.run(BATCH); mcBatchStats(mb); st.hist += BATCH; } while (now() - t0 < lim && st.hist < total);
        assemble(); finish();
        return report();
      },
      stop() { st.stopped = true; if (pool) for (const mb of st.beams) poolDrop(mb.ctx); if (st.dirty) { assemble(); st.dirty = false; finish(); } if (st.last) { st.last.done = true; st.last.dose = st.dose; st.last.unc = st.unc; st.last.histories = st.hist; st.last.meanUnc = st.meanUnc; } return st.last; },
    };
  }

  // ---------- commissioning checks ----------
  function waterJob(beamId, width, ssd, opts) {
    const o = opts || {}, m = model(beamId), h = o.h || 0.25, half = o.half || Math.max(12, width / 2 * (ssd + 35) / m.sad + 8), depth = o.depth || 35;
    const nx = 2 * Math.round(half / h), ny = Math.round(depth / h), rho = new Float32Array(nx * ny).fill(1);
    return { grid: { nx, ny, h, rho }, beams: [{ beam: beamId, gantry: 0, iso: [nx * h / 2, m.sad - ssd], width, mu: o.mu || 100 }], algo: o.algo || 'ccc', settings: o.settings || null };
  }
  function commission(beamId, settings, algo) {
    const ph = phys(beamId), m = ph.m, S = merged(beamId, settings), rows = [], ssd = ph.calSsd, a = algo || 'ccc', mc = a === 'mc';
    const Sx = Object.assign({}, S, { doseTo: 1 }, mc ? { mcHist: Math.min(S.mcHist, 250000), mcUnc: 1 } : null);
    const calc = (w, opts) => { const job = waterJob(beamId, w, ssd, Object.assign({ algo: a, settings: Sx }, opts)); const r = compute(job); return { job, d: r.dose, nx: job.grid.nx, h: job.grid.h, unc: r.meanUnc }; };
    const col = (r, depth, x) => {                     // dose at a depth and an off-axis position, bilinear
      const fx = (r.nx * r.h / 2 + x) / r.h - 0.5, fy = depth / r.h - 0.5, ix = Math.floor(fx), iy = Math.max(0, Math.floor(fy)), ax = fx - ix, ay = clamp(fy - iy, 0, 1), d = r.d, nx = r.nx;
      return (d[iy * nx + ix] * (1 - ax) + d[iy * nx + ix + 1] * ax) * (1 - ay) + (d[(iy + 1) * nx + ix] * (1 - ax) + d[(iy + 1) * nx + ix + 1] * ax) * ay;
    };
    const xsA = mc ? [-0.375, -0.125, 0.125, 0.375] : [-0.125, 0.125];                // the cells next to the axis
    const axis = (r, depth) => xsA.reduce((q, x) => q + col(r, depth, x), 0) / xsA.length;
    const refAx = (d, w) => xsA.reduce((q, x) => q + refDose(m, x, d, w, ssd), 0) / xsA.length;
    const add = (test, where, meas, cal, unit, tol, mode) => {
      const diff = mode === 'abs' ? cal - meas : 100 * (cal - meas) / meas;
      rows.push({ test, where, measured: +meas.toPrecision(5), calculated: +cal.toPrecision(5), diff: +diff.toFixed(2), unit, tol, pass: Math.abs(diff) <= tol });
    };
    const scale = calScale(ph, S) / calScale(ph, Object.assign({}, S, { cal: 1, calDepth: ph.calDepth }));
    const dm = m.dmax(10);
    const fields = mc ? [ph.wref] : [ph.wref / 2, ph.wref, ph.wref * 2];
    const cache = {};
    for (const w of fields) {
      const r = (cache[w] = calc(w)), name = 'Depth dose, ' + eqSquare(w, m, ssd).toFixed(1) + ' cm square (strip ' + w + ' cm)';
      add(name, 'depth 0.5 cm (build-up)', 100 * refAx(0.5, w), axis(r, 0.5), 'cGy per 100 MU; diff %', 10);
      for (const d of [+dm.toFixed(1), 5, 10, 20, 30]) add(name, 'depth ' + d + ' cm', 100 * refAx(d, w), axis(r, d), 'cGy per 100 MU; diff %', 2);
    }
    // profiles of the wider strip at three depths
    const wp = mc ? ph.wref : ph.wref * 2, rp = cache[wp];
    for (const d of [+dm.toFixed(1), 10, 20]) {
      const mag = (ssd + d) / m.sad, half = wp / 2 * mag, name = 'Profile, strip ' + wp + ' cm, depth ' + d + ' cm', c0 = col(rp, d, 0), m0 = m.oar(0, d, wp, ssd);
      for (const f of [0.5, 0.8]) add(name, 'in field, ' + (f * half).toFixed(1) + ' cm off axis', 100 * m.oar(f * half, d, wp, ssd) / m0, 100 * col(rp, d, f * half) / c0, '% of axis; diff %', d < 3 ? 3 : 2);
      const pm = [], pc = [];
      for (let x = -half - 4; x <= half + 4 + 1e-9; x += 0.05) { pm.push([x, m.oar(x, d, wp, ssd)]); pc.push([x, col(rp, d, x)]); }
      add(name, 'field width at 50%', widthAt(pm, 0.5) * 10, widthAt(pc, 0.5) * 10, 'mm; diff mm', 2, 'abs');
      add(name, 'penumbra 20 to 80%', penumbra(pm) * 10, penumbra(pc) * 10, 'mm; diff mm', 2.5, 'abs');
      add(name, 'outside, 3 cm beyond the edge', 100 * m.oar(half + 3, d, wp, ssd) / m0, 100 * col(rp, d, half + 3) / c0, '% of axis; diff % of axis', 3, 'abs');
    }
    // output factors at 10 cm depth
    const ref10 = axis(cache[ph.wref], 10), mref = refAx(10, ph.wref);
    for (const w of (mc ? [1.5, 10] : [0.5, 1, 1.5, 2.5, 7.5, 10, 15])) {
      const r = cache[w] || calc(w, { depth: 16 });
      add('Output factor at 10 cm depth', eqSquare(w, m, ssd).toFixed(1) + ' cm square (strip ' + w + ' cm)', refAx(10, w) / mref, axis(r, 10) / ref10, 'ratio; diff %', w < 1 ? 7 : w < 1.5 ? 5 : 2);
    }
    add('Absolute dose', 'reference strip, depth ' + (+ph.calDepth.toFixed(1)) + ' cm, SSD ' + ssd + ' cm', 100 * refAx(ph.calDepth, ph.wref), axis(cache[ph.wref], ph.calDepth) / scale * 1, 'cGy per 100 MU; diff %', 2);
    return rows;
  }
  const TOLERANCES = 'This program\'s teaching tolerances, in the spirit of AAPM MPPG 5.a (2015) and 5.b (2022, Table 6: 2% high dose with one parameter changed, 2 mm penumbra): 2% of local dose on the axis beyond the maximum and inside the field (3% in profiles shallower than 3 cm), 10% in the build-up region, 2 mm for field width and 2.5 mm for penumbra, 3% of the axis dose outside the field, 2% for output factors (5% for strips under 1.5 cm, 7% under 1 cm).';

  // ---------- gamma and dose-volume histogram ----------
  function gamma(a, b, grid, o) {
    o = o || {};
    const nx = grid.nx, ny = grid.ny, h = grid.h, n = nx * ny, dd = (o.dd === undefined ? 3 : o.dd) / 100, dta = (o.dta === undefined ? 2 : o.dta) / 10, local = !!o.local, cut = (o.cut === undefined ? 10 : o.cut) / 100;
    let amax = 0; for (let i = 0; i < n; i++) if (a[i] > amax) amax = a[i];
    const map = new Float32Array(n).fill(-1);
    if (!(amax > 0)) return { pass: NaN, map, mean: NaN, n: 0 };
    // offsets out to 2 dta, in steps of a fifth of a cell or of the dta, nearest first
    const step = Math.min(h / 5, dta / 3), rmax = 2 * dta, m = Math.ceil(rmax / step), offs = [];
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const r = Math.hypot(i, j) * step; if (r <= rmax + 1e-9) offs.push([i * step / h, j * step / h, (r / dta) * (r / dta)]); }
    offs.sort((p, q) => p[2] - q[2]);
    let pass = 0, cnt = 0, sum = 0;
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const c = iy * nx + ix, ref = a[c];
      if (!(ref >= cut * amax)) continue;
      const norm = dd * (local ? ref : amax);
      let best = 4.0001;
      for (let q = 0; q < offs.length; q++) {
        const of = offs[q]; if (of[2] >= best) break;
        const fx = ix + of[0], fy = iy + of[1], x0 = Math.floor(fx), y0 = Math.floor(fy);
        if (x0 < 0 || y0 < 0 || x0 >= nx - 1 || y0 >= ny - 1) { if (q) continue; }
        let v;
        if (q === 0) v = b[c]; else { const ax = fx - x0, ay = fy - y0, p = y0 * nx + x0; v = (b[p] * (1 - ax) + b[p + 1] * ax) * (1 - ay) + (b[p + nx] * (1 - ax) + b[p + nx + 1] * ax) * ay; }
        const dv = (v - ref) / norm, g2 = of[2] + dv * dv;
        if (g2 < best) best = g2;
      }
      const g = Math.sqrt(best); map[c] = g; cnt++; sum += g; if (g <= 1) pass++;
    }
    return { pass: cnt ? 100 * pass / cnt : NaN, map, mean: cnt ? sum / cnt : NaN, n: cnt };
  }
  function dvh(dose, mask, bins) {
    const nb = bins || 100, vals = [];
    for (let i = 0; i < dose.length; i++) if (!mask || mask[i]) vals.push(dose[i]);
    const n = vals.length;
    if (!n) return { pts: [], mean: NaN, min: NaN, max: NaN, n: 0, dAt: () => NaN, vAt: () => NaN };
    vals.sort((p, q) => p - q);
    let s = 0; for (const v of vals) s += v;
    const max = vals[n - 1], top = max > 0 ? max * 1.02 : 1, pts = [];
    const vAt = d => { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (vals[mid] < d) lo = mid + 1; else hi = mid; } return 100 * (n - lo) / n; };
    for (let k = 0; k <= nb; k++) { const d = top * k / nb; pts.push([d, vAt(d)]); }
    const dAt = v => vals[clamp(Math.round((1 - v / 100) * (n - 1)), 0, n - 1)];
    return { pts, mean: s / n, min: vals[0], max, n, dAt, vAt };
  }

  // true when the commissioned settings of this beam have been fitted already (the first call of defaults() takes about 0.3 to 0.6 s)
  function fitted(beamId) { try { const c = defCache[beamId]; return !!(c && c.fp === phys(beamId).fp); } catch (e) { return false; } }
  // builds the commissioning tables of a beam ahead of time (about 0.5 to 2 s once per beam), so the first calculation is fast
  function warm(beamId) {
    const t0 = now(), ph = phys(beamId);
    defaults(beamId);
    for (const a of ['pbc', 'ccc']) { corrTable(ph, a); if (!ph.m.fff) profTable(ph, a); }
    sprTable(ph);
    return now() - t0;
  }
  BL.tpscalc = { warm, ALGOS, SETTINGS, GROUPS, defaults, fitted, compute, mcStart, commission, gamma, dvh, eqSquare, scatterSquare, stripWidth, headSquare, waterJob, TOLERANCES,
    get MEDIA() { return media(); },
    reference(beamId, x, depth, width, ssd) { const m = model(beamId); return refDose(m, x || 0, depth, width, ssd || m.ssd0); },
    stoppingRatios(beamId) { const t = sprTable(phys(beamId)), out = {}; for (const md of media()) out[md.key] = t[md.id]; return out; },
    _: { WORKER_TPS, setPool(factory, size) { POOL.factory = factory; POOL.size = size; POOL.ok = null; POOL.list = null; }, computeBeamRaw, waterRaw, rowAt, phys, pencilKernel, pbcPlane, pbcAxis, corrTable, makeKernel, cccSweep, termaTab, fanTrace, geom, penumbra, widthAt, merged, KROWS, mcCal } };
})();
