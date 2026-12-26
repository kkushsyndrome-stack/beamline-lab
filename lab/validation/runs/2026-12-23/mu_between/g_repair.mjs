// node g_repair.mjs <lab with inversion_fix.patch> <histories> <seed> <seed of the high lines>   one JSON line a case, option boundIncoh on
// Pd-103 has photons at 295, 357 and 497 keV as well (the program's own line list). They are run apart, added per decay to the soft photons, then inverted once.
// esc: share of the soft photons that leaves the seed (assumed; the high lines are taken as not attenuated).
const [root, n, seed, seedHi] = process.argv.slice(2);
globalThis.BeamEngineOptions = { boundIncoh: true };
const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/brachy.js'], quiet: true }), X = app.BL.brachy, B = app.BL.B; B.configure({ boundIncoh: true });
const K = 8, sum = l => l.reduce((s, a) => s + a[1], 0), soft = X.LINES.pd103.filter(l => l[0] < 0.1), high = X.LINES.pd103.filter(l => l[0] > 0.1);
// Seltzer et al. 2003, J. Res. NIST 108:337, Table 4, p. 350 (read): keV, relative emergent photons, transaxial; column d (6711) and f (200)
const S6711 = [[35.49, .0419], [31.70, .0280], [30.98, .1253], [27.473, .4009], [27.202, .2089], [25.46, .0089], [24.94, .0345], [22.163, .1034], [21.990, .0482]].map(l => [l[0] / 1000, l[1]]);
const S200 = [[39.76, .0016], [23.17, .0321], [22.72, .1731], [20.216, .5620], [20.074, .2312]].map(l => [l[0] / 1000, l[1]]);
const run = (lines, sd) => { B.seed(+sd); const j = X.lineJob(lines, {}), c = []; for (let k = 0; k < K; k++) c.push(j.chunk(Math.round(+n / K))); return { d: j.d, c: c }; };
const show = (id, esc, d, c, sd) => { const r = X.gFromChunks(d, c); console.log(JSON.stringify({ id: id, esc: esc, n: +n, seed: sd, r: r.r, g: r.g.map(v => +v.toPrecision(6)), se: r.se.map(v => +v.toPrecision(3)) })); };
let q = run(X.LINES.i125, seed); show('i125', null, q.d, q.c, seed);
q = run(S6711, seed); show('seed6711', null, q.d, q.c, seed);
const hi = run(high, seedHi), per = sum(high) / sum(soft);
for (const [id, lines] of [['pd103 bare', soft], ['pd103 seed200', S200]]) {
  q = run(lines, seed); show(id + ', soft lines only', null, q.d, q.c, seed);
  for (const esc of [1, 0.6]) show(id + ', with 295 to 497 keV', esc, q.d, q.c.map((c, k) => c.map((v, i) => v + per / esc * hi.c[k][i])), seed + '+' + seedHi);
}
process.exit(0);
