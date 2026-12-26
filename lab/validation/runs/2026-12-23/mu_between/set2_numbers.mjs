// node set2_numbers.mjs <lab>   the numbers of tutorial ptstopcal (t_set2.js), from the page's own functions; bone also straight from XCOM at 69.28 keV
import { xcom } from './lib.mjs';
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/a_beams.js', 'mods/ct.js', 'mods/particles.js'], quiet: true }), P = app.BL.particles || app.BL.pt, f = (v, n) => +v.toFixed(n);
const pt = (k, E, keV) => P.ctPoint(k, E || 150, keV || 70), use = ['lung', 'plastic', 'water', 'graphite', 'bone'], c = P.calibration(use.map(k => { const p = pt(k); return [p.hu, p.rsp]; }));
console.log('70 keV HU: ' + ['air', 'lung', 'plastic', 'water', 'pmma', 'graphite', 'bone', 'aluminium'].map(k => k + ' ' + f(pt(k).hu, 1)).join(', '));
console.log('graphite rsp ' + f(pt('graphite').rsp, 4) + ', bone rsp ' + f(pt('bone').rsp, 4) + ', curve at 800 HU ' + f(c(800), 4) + ', bone at 80 keV ' + f(pt('bone', 150, 80).hu, 1) + ', at 60 keV ' + f(pt('bone', 150, 60).hu, 1) + ', curve there ' + f(c(pt('bone', 150, 60).hu), 4) + ', error % ' + f(100 * (c(pt('bone', 150, 60).hu) / pt('bone').rsp - 1), 2));
const B = app.BL.B, b = B.MATS.find(m => m.key === 'bone'), w = B.MATS.find(m => m.key === 'water'), E = .06928, CB = { 1: .034, 6: .155, 7: .042, 8: .435, 11: .001, 12: .002, 15: .103, 16: .003, 20: .225 }, CW = { 1: .111898, 8: .888102 };
console.log('bone at 69.28 keV: engine ' + f(1000 * (b.muRho(E) * b.rho / (w.muRho(E) * w.rho) - 1), 1) + ' HU, XCOM ' + f(1000 * (xcom(CB, E, 5) * b.rho / (xcom(CW, E, 5) * w.rho) - 1), 1) + ' HU');
process.exit(0);
