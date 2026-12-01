import { pdd } from './pdd.mjs';
const co = [[1.173, 0.5], [1.332, 0.5]];
for (const [ssd, w] of [[100, 5], [100, 6], [80, 5]]) { const r = pdd(co, 4000000, ssd, w); console.log(`Co-60 SSD ${ssd} strip ${w}: dmax ${r.dmax.toFixed(2)} D5 ${r.d5.toFixed(1)} D10 ${r.d10.toFixed(1)} D20 ${r.d20.toFixed(1)}`); }
