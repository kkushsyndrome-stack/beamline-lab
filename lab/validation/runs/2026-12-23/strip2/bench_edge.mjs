// The symmetry check of tools/strip_square.mjs compares the strip across y with the strip across z. The bench ends at +-50 cm in y (NY 400 x 0.25 cm)
// and has no end in z. So the strip across z misses what falls beyond |y| = 50 cm. How much is that?
//   node bench_edge.mjs <lab folder> <co60|mv6|mv18> <histories> <seed> [cells in y, default 400]
// Counted here in the same run: dose at 9 to 11 cm depth inside |dy| < w/2 and beyond |z| = 50 cm, over the dose of that strip (no limit in z), and y over z - 1.
// The patch, the loader and the spectra are the tool's own text; the scoring is separate.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const [lab, name, Na, sa, nya] = process.argv.slice(2), N = +Na, seed = +sa, NY = +(nya || 400), NB = 20, H = 0.25, NX = 160, YC = NY * H / 2;
const tool = readFileSync(join(lab, 'tools/strip_square.mjs'), 'utf8').replace(/\r\n/g, '\n'), i0 = tool.indexOf('function patch(text) {'), i1 = tool.indexOf('// ---------- the scene and the tables');
if (i0 < 0 || i1 < 0) throw new Error('tool text changed');
const { patch, load } = new Function(tool.slice(i0, i1) + '; return { patch, load };')();
const text = readFileSync(join(lab, 'src/engine.js'), 'utf8').replace(/\r\n/g, '\n');
const WS = [1, 2, 3, 5, 10, 20, 30, 40], mk = () => ({ y: new Float64Array(8), z: new Float64Array(8), out: new Float64Array(8) }); let T = mk();
const tag = (x, y, z, t1, e) => { if (x < 9 || x >= 11) return; const a = Math.abs(y - YC), b = Math.abs(z); for (let k = 0; k < 8; k++) { const h = WS[k] / 2; if (a < h) { T.y[k] += e; if (b >= 50) T.out[k] += e; } if (b < h) T.z[k] += e; } };
const B = load(patch(text), tag), W = B.createWorld(NX, NY, H); W.mat.fill(B.MATS.findIndex(m => m && m.key === 'water'));
const box = { BL: {} }; new Function('window', readFileSync(join(lab, 'src/spectra.js'), 'utf8'))(box);
const beam = { q: 0, x: 1e-9, y: YC, lines: box.BL.SPECTRA[name].lines.map(l => [l[0], l[1], 0]) }, S = [], t0 = process.cpuUsage();
B.seed(seed); for (let b = 0; b < NB; b++) { T = mk(); B.run(W, beam, Math.round(N / NB)); S.push(T); }
const est = f => { const sum = L => { const o = mk(); for (const t of L) for (const k of ['y', 'z', 'out']) for (let i = 0; i < 8; i++) o[k][i] += t[k][i]; return o; }; const v = f(sum(S)), j = S.map((_, i) => f(sum(S.filter((_, q) => q !== i)))), m = j.reduce((a, x) => a + x, 0) / NB; return v.toFixed(3) + ' +- ' + Math.sqrt((NB - 1) / NB * j.reduce((a, x) => a + (x - m) ** 2, 0)).toFixed(3); };
const c = process.cpuUsage(t0); console.log(name + ', ' + N + ' histories, seed ' + seed + ', bench ' + NY * H + ' cm wide, ' + ((c.user + c.system) / 1e6).toFixed(0) + ' s CPU');
console.log(' beyond |z| = 50 cm, % of the strip:  ' + WS.map((w, k) => w + ' cm ' + est(t => 100 * t.out[k] / t.y[k])).join('; '));
console.log(' strip across y over strip across z - 1, %: ' + WS.map((w, k) => w + ' cm ' + est(t => 100 * (t.y[k] / t.z[k] - 1))).join('; '));
