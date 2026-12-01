// Monte Carlo reference runs for the tests: node tools/tpsc_mcrun.mjs <case> <histories>
// cases: tumour (as lung, plus a water-density disc of radius 1 cm at 10 cm depth), lungwater (3 cm strip, 6 MV, SSD 100, all water), lung (10 cm lung slab, 0.26, from 5 to 15 cm depth)
import { writeFileSync } from 'node:fs';
import { load, phantom, job } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc, [cs, hist = '1000000'] = process.argv.slice(2);
const slabs = { lungwater: [], lung: [{ y0: 5, y1: 15, rho: 0.26 }], tumour: [{ y0: 5, y1: 15, rho: 0.26 }] }[cs];
const g = phantom(0.25, slabs, cs === 'tumour' ? [{ y: 10, r: 1, rho: 1 }] : [], {});
const j = job(g, 'mc', { width: 3, isoDepth: 10, settings: { mcHist: +hist, mcUnc: 0.2 } });
const t0 = performance.now(), r = T.compute(j);
writeFileSync(new URL('./tpsc_out/' + cs + '_mc.json', import.meta.url), JSON.stringify({ nx: g.nx, ny: g.ny, h: g.h, hist: r.histories, meanUnc: r.meanUnc, dose: Array.from(r.dose, v => +v.toFixed(3)), unc: Array.from(r.unc, v => +v.toFixed(4)), notes: r.notes }));
console.log(cs, r.histories, 'histories', ((performance.now() - t0) / 1000).toFixed(0) + ' s', 'mean unc', (100 * r.meanUnc).toFixed(2) + '%');
process.exit(0);
