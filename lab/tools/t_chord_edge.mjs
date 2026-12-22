// B1: charged-particle chords on and near a cell edge in a magnetic field. Run: node tools/t_chord_edge.mjs
// Set ENGINE=<path to an engine.js> to run the checks against another copy (used to show that they fail on the old engine).
//  1. a particle that starts on a cell edge turns the same way as one that starts a hair off it: the first chord at -0.5 T
//     mirrors the first chord at +0.5 T;
//  2. a grazing entry into a field half-plane leaves at minus the entry angle (a circle meets a straight line symmetrically);
//  3. neither case loops, and nothing is booked as lost;
//  4. a grazing exit from a field half-plane lands on the exact exit angle (the third pass for grazing crossings).
const enginePath = process.env.ENGINE || new URL('../src/engine.js', import.meta.url).href;
await import(enginePath.startsWith('file:') ? enginePath : 'file:///' + enginePath.replace(/\\/g, '/'));
const B = globalThis.BeamEngine;
let failures = 0;
const f = (x, n = 5) => Number(x).toPrecision(n);
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

const E = 3, H = 0.25, NX = 160, NY = 100;
const R = Math.sqrt(E * (E + 2 * B.ME)) / (B.KAPPA * 0.5);       // radius of a 3 MeV electron at 0.5 T (cm)

function trace({ y0, x0 = 20, angle = 0, bz, rows = 0, seed = 9 }) {   // one history in vacuum; field for cell rows >= rows
  const W = B.createWorld(NX, NY, H);
  for (let i = rows * NX; i < NX * NY; i++) W.bz[i] = bz;
  const segs = [];
  W.trace = (q, a, b, c, d) => { if (segs.length < 100000) segs.push([a, b, c, d]); };
  B.seed(seed);
  B.run(W, { q: -1, E, x: x0, y: y0, width: 0, angle }, 1);
  return { segs, W };
}
const moved = s => s[2] !== s[0] || s[3] !== s[1];

// 1. start on the cell edge y = 12.5 cm, along +x, in a uniform field
const P = trace({ y0: 12.5, bz: 0.5 }), M = trace({ y0: 12.5, bz: -0.5 });
const cp = P.segs.find(moved), cm = M.segs.find(moved);
const dxp = cp[2] - cp[0], dyp = cp[3] - cp[1], dxm = cm[2] - cm[0], dym = cm[3] - cm[1];
check('on a cell edge: the first chord at -0.5 T mirrors +0.5 T', Math.abs(dxp - dxm) < 1e-12 && Math.abs(dyp + dym) < 1e-12 && dyp > 0,
  `dx ${f(dxp, 9)} / ${f(dxm, 9)}  dy ${f(dyp, 9)} / ${f(dym, 9)}`);

// 2. grazing entry into the field half-plane y >= 12.5 cm; the field turns the electron back out
const th = 0.01, G = trace({ y0: 12.5 - 10 * Math.tan(th), x0: 1.01, angle: th, bz: -0.5, rows: 50 });
const zl = G.segs[G.segs.length - 1], ang = Math.atan2(zl[3] - zl[1], zl[2] - zl[0]);
check('grazing entry at 0.01 rad leaves at minus 0.01 rad (within 1e-4)', Math.abs(ang + th) < 1e-4, `exit angle ${f(ang)} rad`);

// 3. no loop, nothing lost
const lost = Math.abs(P.W.lost) + Math.abs(M.W.lost) + Math.abs(G.W.lost);
check('no loop: fewer than 2000 chords and nothing booked as lost', P.segs.length < 2000 && M.segs.length < 2000 && G.segs.length < 2000 && lost === 0,
  `chords ${P.segs.length} / ${M.segs.length} / ${G.segs.length}, lost ${f(lost, 3)} MeV`);

// 4. grazing exit: field for y >= 12.5 cm, the electron starts d above the edge, turns down through it and leaves in vacuum
const d = 1e-4, X = trace({ y0: 12.5 + d, x0: 5.1, bz: -0.5, rows: 50 });
let last = null; for (const s of X.segs) if (moved(s)) last = s;
const exitAng = Math.atan2(last[3] - last[1], last[2] - last[0]), truth = -Math.acos(1 - d / R);
check('grazing exit at d = 1e-4 cm lands within 0.002 rad of the exact angle', Math.abs(exitAng - truth) < 0.002,
  `exit ${f(exitAng)} rad, exact ${f(truth)} rad`);

console.log(failures ? failures + ' FAILED' : 'all passed');
process.exit(failures ? 1 : 0);
