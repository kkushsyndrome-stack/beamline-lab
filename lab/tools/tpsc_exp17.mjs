import { load } from './tpsc_lib.mjs';
const T = load().tpscalc, id = 'x7mrl';
for (const w of [0.5, 5]) console.log(w, [-0.125, 0.125, 0].map(x => T.reference(id, x, 10, w, 133.5).toFixed(4)));
const m = load().beams.get(id);
