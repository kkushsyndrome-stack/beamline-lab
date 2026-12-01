import { load } from './tpsc_lib.mjs';
const T = load().tpscalc;
for (const z of [3, 6, 10, 14, 20]) console.log(z, (100 * T.reference('x6', 0, z, 3, 90)).toFixed(1));
process.exit(0);
