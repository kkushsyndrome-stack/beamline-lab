// node brachy_case.mjs <full path of a lab folder with ../../2026-12-16/d19/inversion_fix.patch applied> <on|off> <i125|pd103|seed6711|seed200> <histories> <seed>   -> one JSON line
const [root, opt, id, n, seed] = process.argv.slice(2), on = opt === 'on';
globalThis.BeamEngineOptions = { boundIncoh: on };
const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/brachy.js'], quiet: true }), X = app.BL.brachy, B = app.BL.B; B.configure({ boundIncoh: on });
// Seltzer et al. 2003, J. Res. NIST 108:337, Table 4, p. 350 (read): keV, relative emergent photons, transaxial; column d (6711) and f (200)
const S = { seed6711: [[35.49, .0419], [31.70, .0280], [30.98, .1253], [27.473, .4009], [27.202, .2089], [25.46, .0089], [24.94, .0345], [22.163, .1034], [21.990, .0482]],
  seed200: [[39.76, .0016], [23.17, .0321], [22.72, .1731], [20.216, .5620], [20.074, .2312]] };
const lines = S[id] ? S[id].map(l => [l[0] / 1000, l[1]]) : X.LINES[id];
B.seed(+seed); const t = process.cpuUsage(), r = X.mcRadial(lines, +n, { chunks: 8 });
console.log(JSON.stringify({ tree: root.includes('newp') ? 'new' : 'old', opt, id, n: r.n, seed: +seed, cpu: +((process.cpuUsage(t).user) / 1e6).toFixed(1), r: r.r, g: r.g.map(v => +v.toPrecision(6)), se: r.se.map(v => +v.toPrecision(3)) }));
process.exit(0);
