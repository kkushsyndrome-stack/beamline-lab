/* Beamline Lab brachytherapy data: radial dose functions computed by this program's own Monte Carlo engine.
 * Method: an isotropic source of the photon lines of each nuclide (photon lines from the LNHB tables and TG-43U1 Table XIII, LINES in brachy.js) in a 40 cm
 * water bench (0.2 cm cells). The engine is a slice uniform in z, so the run is a uniform LINE source; the point-source
 * radial dose function is recovered by inverting the line-source dose (an Abel transform, smoothness-regularised).
 * g is normalised to 1 at 1 cm; se is the standard error over 8 independent chunks, each inverted separately.
 * Regenerate: node tools/t_brachy_gen.mjs ir192:8e6 co60:6e6 cs137:6e6 i125:6e6 pd103:6e6
 * Ir-192, Co-60 and Cs-137: computed on 15 December 2026 with this program's engine as changed on 14 December 2026 (coherent scattering sampled;
 * run file validation/runs/2026-12-15/d14/brachy_gen.txt).
 * I-125 and Pd-103: the tables computed on 1 December 2026 with the engine before 14 December 2026 (coherent scattering booked as absorption), kept on
 * purpose: with the current engine the bare lines of I-125 read above the TG-43U1 consensus (D-19, validation/runs/2026-12-23/mu_between), and the earlier
 * tables read below it, so they stay until Pd-103 is understood. The whole-file date below is that of the regeneration.
 * These are NOT published
 * tables. The Ir-192 curve agrees with the published fit to 1 to 2 percent to 8 cm (tools/t_brachy.mjs). */
(function () {
  'use strict';
  const BL = window.BL;
  BL.brachyData = { date: '2026-12-15', gMC: {
    ir192: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.0222,1.0041,1,0.9926,1.0037,0.9956,1.003,0.9999,0.9945,1.0004,0.9787,0.9757,0.9532,0.9144,0.8565],"se":[0.0086,0.011,0,0.0078,0.0043,0.0099,0.0061,0.0062,0.0077,0.0068,0.0067,0.0064,0.0042,0.0068,0.0073],"n":8000000,"hvl":0.2033},
    co60: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.0838,1.01,1,0.994,0.9702,0.9853,0.9564,0.9525,0.9248,0.9107,0.894,0.8837,0.8493,0.8153,0.7682],"se":[0.0112,0.01,0,0.011,0.0086,0.0098,0.0072,0.008,0.0094,0.0088,0.0067,0.0082,0.0078,0.0102,0.014],"n":6000000,"hvl":1.03253},
    cs137: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.0827,0.9992,1,1.0016,0.9873,0.9795,0.9805,0.9649,0.9462,0.946,0.9252,0.9113,0.8796,0.8434,0.7819],"se":[0.011,0.0154,0,0.0118,0.0068,0.0137,0.009,0.0069,0.0063,0.0105,0.0094,0.0084,0.0081,0.0092,0.0174],"n":6000000,"hvl":0.54959},
    i125: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.123,1.0414,1,0.9084,0.8029,0.7062,0.6121,0.4495,0.3288,0.2338,0.1684,0.1163,0.0596,0.0298,0.0099],"se":[0.0086,0.0059,0,0.0035,0.0021,0.0031,0.0035,0.0013,0.0012,0.0011,0.0008,0.0007,0.0002,0.0003,0.0002],"n":6000000,"hvl":0.00172},
    pd103: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.4271,1.1642,1,0.7391,0.5326,0.3773,0.2711,0.1352,0.0688,0.0338,0.0172,0.0091,0.0029,0.0012,0.0005],"se":[0.0037,0.0023,0,0.0034,0.0016,0.0012,0.0015,0.0007,0.0003,0.0005,0.0003,0.0002,0.0001,0.0001,0.0001],"n":6000000,"hvl":0.00076} } };
})();
