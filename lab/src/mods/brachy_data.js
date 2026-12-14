/* Beamline Lab brachytherapy data: radial dose functions computed by this program's own Monte Carlo engine.
 * Method: an isotropic source of the photon lines of each nuclide (photon lines from the LNHB tables and TG-43U1 Table XIII, LINES in brachy.js) in a 40 cm
 * water bench (0.2 cm cells). The engine is a slice uniform in z, so the run is a uniform LINE source; the point-source
 * radial dose function is recovered by inverting the line-source dose (an Abel transform, smoothness-regularised).
 * g is normalised to 1 at 1 cm; se is the standard error over 8 independent chunks, each inverted separately.
 * Regenerate: node tools/t_brachy_gen.mjs ir192:8e6 co60:6e6 cs137:6e6 i125:6e6 pd103:6e6
 * Computed on 1 December 2026, with the engine before 14 December 2026 (coherent scattering booked as absorption; the engine
 * now samples it), so the tables predate that change and are to be regenerated (discrepancy D-14). These are NOT published
 * tables. The old treatment matters most for iodine-125 and palladium-103. The Ir-192 curve agrees with the published fit to 1 to 2 percent to 8 cm (tools/t_brachy.mjs). */
(function () {
  'use strict';
  const BL = window.BL;
  BL.brachyData = { date: '2026-12-01', gMC: {
    ir192: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.0597,0.9828,1,0.986,0.999,1.0069,1.0007,1.0115,1.0061,1.0143,0.9929,0.9929,0.9628,0.9327,0.8602],"se":[0.0112,0.0083,0,0.0063,0.0066,0.0059,0.0092,0.0047,0.0072,0.0062,0.007,0.0036,0.0059,0.0061,0.0072],"n":8000000,"hvl":0.2033},
    co60: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.0925,1.009,1,0.9761,0.9764,0.9838,0.9539,0.945,0.925,0.9174,0.9003,0.8784,0.8501,0.8167,0.7709],"se":[0.0091,0.0099,0,0.0099,0.0065,0.0047,0.0083,0.0055,0.0077,0.007,0.0064,0.0051,0.0068,0.0067,0.0105],"n":6000000,"hvl":1.03253},
    cs137: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.0564,1.0141,1,0.992,0.9936,0.9758,0.981,0.9669,0.9588,0.9378,0.9335,0.9191,0.8868,0.8488,0.785],"se":[0.0157,0.0113,0,0.0089,0.0082,0.0067,0.006,0.0093,0.0057,0.0064,0.007,0.0078,0.0043,0.0064,0.0124],"n":6000000,"hvl":0.54959},
    i125: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.123,1.0414,1,0.9084,0.8029,0.7062,0.6121,0.4495,0.3288,0.2338,0.1684,0.1163,0.0596,0.0298,0.0099],"se":[0.0086,0.0059,0,0.0035,0.0021,0.0031,0.0035,0.0013,0.0012,0.0011,0.0008,0.0007,0.0002,0.0003,0.0002],"n":6000000,"hvl":0.00172},
    pd103: {"r":[0.5,0.75,1,1.5,2,2.5,3,4,5,6,7,8,10,12,15],"g":[1.4271,1.1642,1,0.7391,0.5326,0.3773,0.2711,0.1352,0.0688,0.0338,0.0172,0.0091,0.0029,0.0012,0.0005],"se":[0.0037,0.0023,0,0.0034,0.0016,0.0012,0.0015,0.0007,0.0003,0.0005,0.0003,0.0002,0.0001,0.0001,0.0001],"n":6000000,"hvl":0.00076} } };
})();
