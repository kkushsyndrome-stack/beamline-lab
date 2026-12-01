import { load, phantom, job, rowOf } from './tpsc_lib.mjs';
const T = load().tpscalc, gW = phantom(0.25, [], [], {});
for (const tune of [1, 0]) { const j = job(gW, 'ccc', { width: 6, isoDepth: 10, settings: { tune } }); j.beams[0].offset = 4; const d = T.compute(j).dose, r = rowOf(gW, d, 10); console.log(tune, r.filter(p => p[0] > -1 && p[0] < 10 && Math.round(p[0] * 4) % 4 === 0).map(p => p[0].toFixed(0) + ':' + p[1].toFixed(0)).join(' ')); }
process.exit(0);
