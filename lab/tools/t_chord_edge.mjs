// B1: charged-particle chords on and near a cell edge in a magnetic field. Run: node tools/t_chord_edge.mjs
// Set ENGINE=<path to an engine.js> to run the checks against another copy (used to show that they fail on a broken engine).
//  1. a particle that starts on a cell edge turns the same way as one that starts a hair off it: the first chord at -0.5 T
//     mirrors the first chord at +0.5 T;
//  2. a grazing entry into a field half-plane leaves at minus the entry angle (a circle meets a straight line symmetrically);
//  3. neither case loops, and nothing is booked as lost;
//  4. a grazing exit from a field half-plane lands on the exact exit angle (the third pass for grazing crossings);
//  5. the first chord from a start on each of the four cell edges, for electrons, positrons and protons, in both field
//     signs, with a direction in the plane (w = 0) and out of it (w = 0.6), lies on the exact helix to 1e-6 cm;
//  6. two cases that once looped with steps of positive length (fields pushing towards each other along an interface)
//     take a bounded number of chords and lose nothing;
//  7. and 8. checks 2 and 4 repeated from 200 start positions across a cell. The thresholds there are set below the
//     fractions measured on this engine and are a guard against regression; they are not a claim of accuracy (the
//     release 3.0.2 engine gives the fractions printed below it, and the worst case is printed every time).
const enginePath = process.env.ENGINE || new URL('../src/engine.js', import.meta.url).href;
await import(enginePath.startsWith('file:') ? enginePath : 'file:///' + enginePath.replace(/\\/g, '/'));
const B = globalThis.BeamEngine;
let failures = 0;
const f = (x, n = 5) => Number(x).toPrecision(n);
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

const E = 3, H = 0.25, NX = 160, NY = 100;
const R = Math.sqrt(E * (E + 2 * B.ME)) / (B.KAPPA * 0.5);       // radius of a 3 MeV electron at 0.5 T (cm)
const moved = s => s[2] !== s[0] || s[3] !== s[1];

function trace({ y0, x0 = 20, angle = 0, bz, rows = 0, seed = 9 }) {   // one history in vacuum; field for cell rows >= rows
  const W = B.createWorld(NX, NY, H);
  for (let i = rows * NX; i < NX * NY; i++) W.bz[i] = bz;
  const segs = [];
  W.trace = (q, a, b, c, d) => { if (segs.length < 100000) segs.push([a, b, c, d]); };
  B.seed(seed);
  B.run(W, { q: -1, E, x: x0, y: y0, width: 0, angle }, 1);
  return { segs, W };
}

// 1. start on the cell edge y = 12.5 cm, along +x, in a uniform field
const P = trace({ y0: 12.5, bz: 0.5 }), M = trace({ y0: 12.5, bz: -0.5 });
const cp = P.segs.find(moved), cm = M.segs.find(moved);
const dxp = cp[2] - cp[0], dyp = cp[3] - cp[1], dxm = cm[2] - cm[0], dym = cm[3] - cm[1];
check('on a cell edge: the first chord at -0.5 T mirrors +0.5 T', Math.abs(dxp - dxm) < 1e-12 && Math.abs(dyp + dym) < 1e-12 && dyp > 0,
  `dx ${f(dxp, 9)} / ${f(dxm, 9)}  dy ${f(dyp, 9)} / ${f(dym, 9)}`);

// 2. grazing entry into the field half-plane y >= 12.5 cm; the field turns the electron back out
function lastAngle(segs) { let l = null; for (const s of segs) if (moved(s)) l = s; return Math.atan2(l[3] - l[1], l[2] - l[0]); }
const entry = (x0, th) => trace({ y0: 12.5 - 10 * Math.tan(th), x0, angle: th, bz: -0.5, rows: 50 });
const th = 0.01, G = entry(1.01, th), ang = lastAngle(G.segs);
check('grazing entry at 0.01 rad leaves at minus 0.01 rad (within 1e-4)', Math.abs(ang + th) < 1e-4, `exit angle ${f(ang)} rad`);

// 3. no loop, nothing lost
const lost = Math.abs(P.W.lost) + Math.abs(M.W.lost) + Math.abs(G.W.lost);
check('no loop: fewer than 2000 chords and nothing booked as lost', P.segs.length < 2000 && M.segs.length < 2000 && G.segs.length < 2000 && lost === 0,
  `chords ${P.segs.length} / ${M.segs.length} / ${G.segs.length}, lost ${f(lost, 3)} MeV`);

// 4. grazing exit: field for y >= 12.5 cm, the electron starts d above the edge, turns down through it and leaves in vacuum
const exitCase = (x0, d) => trace({ y0: 12.5 + d, x0, bz: -0.5, rows: 50 });
const d = 1e-4, X = exitCase(5.1, d), exitAng = lastAngle(X.segs), truth = -Math.acos(1 - d / R);
check('grazing exit at d = 1e-4 cm lands within 0.002 rad of the exact angle', Math.abs(exitAng - truth) < 0.002,
  `exit ${f(exitAng)} rad, exact ${f(truth)} rad`);

// 5. the first chord from a start on a cell edge against the exact helix. A step of path t is a chord of length t in the direction
// of the tangent turned by kap t / 2 (the engine approximates the exact chord, which is shorter by a fraction (kap t)^2 / 24), so
// t is taken from the length of the chord found and the direction is what is tested. A step that ends on another edge carries an old
// error of up to 2e-6 cm (its direction was found for the length of the previous pass), so the limit is 1e-5 cm; the faults tested
// here give 5e-4 cm and more. A start exactly on x = 20.25 or y = 12.75 is the left or bottom edge of the next cell when the tangent
// points away, and, after a zero step across, the right or top edge of this one when it points in: all four edges are met.
// The isotropic source draws the cosine to the z axis (w) first and the azimuth second, so a seed is searched for each wanted direction.
{
  const CELLX = 20, CELLY = 12.5;                                   // the cell (80, 50): x 20 to 20.25, y 12.5 to 12.75
  const SPEC = [['e-', -1, 3, 0.5, -1], ['e+', 1, 3, 0.5, 1], ['p', 2, 5, 1.5, 1]];   // name, q, MeV, field T, sign of kappa
  const mass = q => (q === 2 ? B.MP : B.ME);
  // name, vertical line?, coordinate of the line, index of the cell on its high side
  const edges = [['left', true, CELLX, 80], ['right', true, CELLX + H, 81], ['bottom', false, CELLY, 50], ['top', false, CELLY + H, 51]];
  const seedFor = (phi0, w0) => {            // a seed whose isotropic direction has azimuth within 0.002 of phi0 and w within 0.03 of w0
    for (let s = 1; s < 4e6; s++) {
      B.seed(s); const c = 2 * B.rand() - 1, phi = 2 * Math.PI * B.rand();
      if (Math.abs(c - w0) < 0.03 && Math.abs(Math.atan2(Math.sin(phi - phi0), Math.cos(phi - phi0))) < 0.002) return { s, w: c, phi };
    }
    return null;
  };
  let worst = 0, worstWhat = '', n = 0, missing = 0, outside = 0, outsideWhat = '';
  // uniform field: tilts out of, along and into the cell; then a field on one side of the line only, tilted into that side.
  // Starts are mid-edge or 0.0005 cm from the end of the edge (the chord must then stop at the corner).
  for (const [en, vert, lc, il] of edges) for (const side of [0, 1, -1]) for (const along of [1, -1]) for (const near of [false, true]) {
    for (const tilt of (side ? [0.004] : [-0.01, 0, 0.004])) for (const w0 of [0, 0.6]) {
      const pos = near ? (along > 0 ? 0.2495 : 0.0005) : 0.1, x = vert ? lc : CELLX + pos, y = vert ? CELLY + pos : lc;
      const nf = side ? side : 1, tgx = vert ? 0 : along, tgy = vert ? along : 0, nx = vert ? nf : 0, ny = vert ? 0 : nf;   // nf: into the field side
      const phi0 = Math.atan2(tgy + tilt * ny, tgx + tilt * nx);
      let beam, u, v;
      if (w0 === 0) { beam = { x, y, width: 0, angle: phi0 }; u = Math.cos(phi0); v = Math.sin(phi0); }
      else {
        const hit = seedFor(phi0, w0); if (!hit) { missing++; continue; }
        const sp = Math.sqrt(1 - hit.w * hit.w); beam = { x, y, iso: true }; u = sp * Math.cos(hit.phi); v = sp * Math.sin(hit.phi); beam.seed = hit.s;
      }
      for (const [sn, q, en0, bmag, ks] of SPEC) for (const bs of [1, -1]) {
        const bz = bs * bmag, pc = Math.sqrt(en0 * (en0 + 2 * mass(q))), kap = ks * B.KAPPA * bz / pc;
        const Wd = B.createWorld(NX, NY, H);
        for (let iy = 0; iy < NY; iy++) for (let ix = 0; ix < NX; ix++) {
          const k = vert ? ix : iy;
          if (side === 0 || (side > 0 ? k >= il : k < il)) Wd.bz[iy * NX + ix] = bz;
        }
        let seg = null; Wd.trace = (qq, a, b, c, e) => { if (!seg && (c !== a || e !== b)) seg = [a, b, c, e]; };
        B.seed(beam.seed || 9); B.run(Wd, Object.assign({ q, E: en0 }, beam), 1);
        const what = `${sn} ${bz} T ${en} side ${side} along ${along} near ${near} tilt ${tilt} w ${w0}`;
        if (!seg) throw new Error('no chord: ' + what);
        const cx = seg[2] - seg[0], cy = seg[3] - seg[1], sp = Math.hypot(u, v), t = Math.hypot(cx, cy) / sp;   // t: the path of the step
        const a2 = 0.5 * kap * t, dx = t * (u * Math.cos(a2) + v * Math.sin(a2)), dy = t * (v * Math.cos(a2) - u * Math.sin(a2));
        const err = Math.hypot(cx - dx, cy - dy); n++;
        if (err > worst) { worst = err; worstWhat = what; }
        // the chord stays inside the cell that holds its middle
        const mx = Math.floor((seg[0] + seg[2]) / 2 / H), my = Math.floor((seg[1] + seg[3]) / 2 / H);
        const out = Math.max(mx * H - seg[2], seg[2] - (mx + 1) * H, my * H - seg[3], seg[3] - (my + 1) * H, mx * H - seg[0], seg[0] - (mx + 1) * H, my * H - seg[1], seg[1] - (my + 1) * H);
        if (out > 1e-9) { outside++; outsideWhat = outsideWhat || what + ' by ' + out.toExponential(1); }
      }
    }
  }
  check('on-edge starts (4 edges, uniform field and one-sided field, e-, e+, p, both signs, w = 0 and 0.6): first chord on the exact helix to 1e-5 cm',
    worst < 1e-5 && missing === 0, `${n} cases, worst ${worst.toExponential(2)} cm (${worstWhat})${missing ? ', no seed found for ' + missing + ' directions' : ''}`);
  check('on-edge starts: the first chord ends inside the cell that holds it', outside === 0, `${n} cases, ${outside} outside${outsideWhat ? ' (first: ' + outsideWhat + ')' : ''}`);
}

// 6. loops with positive-length steps: converging fields (+0.5 T below y = 12.5 cm, -0.5 T above) with a start on the interface,
// and a uniform -0.5 T field with the mirror along y = 0 (a particle skipping along the mirror)
{
  let bad = '', worstN = 0, lostAll = 0;
  const conv = [1e-12, 1e-9, 1e-6, 1e-5].map(a => {
    const W = B.createWorld(NX, NY, H); for (let i = 0; i < NX * NY; i++) W.bz[i] = i < 50 * NX ? 0.5 : -0.5;
    return [W, { q: -1, E, x: 20, y: 12.5, width: 0, angle: a }, 'converging, angle ' + a];
  });
  const W2 = B.createWorld(NX, NY, H); W2.bz.fill(-0.5); W2.mirrorY = true;
  for (const [W, beam, name] of [...conv, [W2, { q: -1, E, x: 20, y: 0, width: 0, angle: 1e-9 }, 'mirror, angle 1e-9']]) {
    let n = 0; W.trace = () => { if (n < 1e6) n++; };
    B.seed(9); B.run(W, beam, 1);
    if (n > worstN) worstN = n; lostAll += Math.abs(W.lost);
    if (n >= 2000 || W.lost !== 0) bad += ' ' + name + ': ' + n + ' chords, lost ' + f(W.lost, 3);
  }
  check('no loop with positive steps along an interface (converging fields; mirror): fewer than 2000 chords, nothing lost', !bad,
    `most chords ${worstN}, lost ${f(lostAll, 3)} MeV${bad}`);
}

// 7. and 8. checks 2 and 4 from 200 start positions across one cell
{
  // measured on this engine: 185 and 144 of 200; thresholds 5 and 4 below them. Release 3.0.2: 0 and 11 of 200.
  const SW = 200, ENTRY_MIN = 180, EXIT_MIN = 140, REL_ENTRY = 0, REL_EXIT = 11;
  const run = (mk, truthOf) => {
    let ok = 0, worst = 0, worstAt = 0, lostAll = 0;
    for (let i = 0; i < SW; i++) {
      const x0 = mk.x0 + H * i / SW, r = mk.run(x0), e = Math.abs(lastAngle(r.segs) - truthOf);
      if (e < 0.005) ok++; if (e > worst) { worst = e; worstAt = x0; } lostAll += Math.abs(r.W.lost);
    }
    return { ok, worst, worstAt, lostAll };
  };
  const en = run({ x0: 1.01, run: x0 => entry(x0, 0.01) }, -0.01);
  const ex = run({ x0: 5.1, run: x0 => exitCase(x0, 1e-3) }, -Math.acos(1 - 1e-3 / R));
  check(`grazing entry at 0.01 rad, 200 starts across a cell: at least ${ENTRY_MIN} within 0.005 rad of the exact angle`, en.ok >= ENTRY_MIN && en.lostAll === 0,
    `${en.ok} of 200 (release 3.0.2: ${REL_ENTRY}), worst ${f(en.worst, 3)} rad at x0 ${f(en.worstAt, 6)}`);
  check(`grazing exit at d = 1e-3 cm, 200 starts across a cell: at least ${EXIT_MIN} within 0.005 rad of the exact angle`, ex.ok >= EXIT_MIN && ex.lostAll === 0,
    `${ex.ok} of 200 (release 3.0.2: ${REL_EXIT}), worst ${f(ex.worst, 3)} rad at x0 ${f(ex.worstAt, 6)}`);
}

console.log(failures ? failures + ' FAILED' : 'all passed');
process.exit(failures ? 1 : 0);
