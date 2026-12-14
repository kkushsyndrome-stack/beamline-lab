// Step-size and boundary-crossing study of the Fano-test bias D-01 (BM-FANO-002): 1 MeV electrons, water walls,
// water-gas cavity, geometry exactly as the Fano test in test_lab.mjs (walls 0.7 cm, 40 rows, mirrored in y,
// scoring 0.15 cm of water on each side of the gas).
//
//   node tools/fano_study.mjs [set ...] [batches=8] [n=600000] [procs=2] [sd0=25] [out=<folder>]
//     sets: timing gap plc step grid fix more (default: all but timing). Each set writes <out>/<set>.txt.
//   node tools/fano_study.mjs one eng=<engine file> gap=<cm> h=<cm> n=<histories> sd=<seed> [thMax=<rad>]
//   node tools/fano_study.mjs summary   writes summary.txt from the set files (see the summary block)
//   node tools/fano_study.mjs one ...   one batch; prints one JSON line. The driver runs batches as worker threads (procs at a time) of one process.
//
// src/engine.js is never changed. Each variant is a copy of it with text replacements made inside
// chargedHistory(), written to $FANO_SCRATCH (default <os tmp>/beamline_fano_study). Every copy, the baseline
// included, also gets one diagnostic line that adds up, per step, the path t and the straight distance g
// actually moved (water and gas apart); it reads only, so the transport and the random numbers are unchanged
// (checked: the 'base-pristine' run uses src/engine.js itself and must agree to every digit with 'base').
// Batches use seeds sd0, sd0+1, ... (the suite uses 25). Ratio = gas dose / mean of the two water doses, per
// batch; the result is the mean of the batch ratios and its standard error from their spread.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
const here = dirname(fileURLToPath(import.meta.url)), lab = resolve(here, '..');
const args = Object.fromEntries(process.argv.slice(2).filter(s => s.includes('=')).map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
const words = process.argv.slice(2).filter(s => !s.includes('='));

// ---------------------------------------------------------------- one batch (child process)
if (words[0] === 'one') {
  await import(pathToFileURL(resolve(args.eng)).href);
  const B = globalThis.BeamEngine, M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
  const E = 1, gap = +args.gap, h = +args.h, n = +args.n, wall = 0.7, ny = 40;
  const nx = Math.round((2 * wall + gap) / h), W = B.createWorld(nx, ny, h);
  const each = (x0, x1, fn) => { for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * h; if (x >= x0 && x < x1) fn(iy * nx + ix); } };
  W.mat.fill(M.water.index); each(wall, wall + gap, i => { W.mat[i] = M.vapour.index; });
  W.mirrorY = true; if (args.thMax) W.thMax = +args.thMax;
  each(wall, wall + gap, i => { W.reg[i] = 1; }); each(wall - 0.15, wall, i => { W.reg[i] = 2; }); each(wall + gap, wall + gap + 0.15, i => { W.reg[i] = 3; });
  globalThis.FS_DIAG = new Float64Array(5);
  B.seed(+args.sd); const t0 = performance.now(); B.run(W, { q: -1, E, fano: true }, n); const secs = (performance.now() - t0) / 1000;
  const dose = r => { let m = 0; for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === r) m += B.MATS[W.mat[i]].rho * h * h; return B.reading(W, r, 0).mean / m; };
  const g = dose(1), a = dose(2), b = dose(3), d = globalThis.FS_DIAG;
  const res = ({ sd: +args.sd, n, gas: g, w2: a, w3: b, ratio: g / ((a + b) / 2), tW: d[0], cW: d[1], tG: d[2], cG: d[3], stepsW: d[4] / n, secs });
  if (isMainThread) console.log(JSON.stringify(res)); else parentPort.postMessage(res);
  process.exit(0);
}

// ---------------------------------------------------------------- summary of the run files
// node tools/fano_study.mjs summary [out=<folder>]: reads every <set>.txt there and writes summary.txt with, for each
// variant, the measured ratio, the prediction (water chord/path) / (gas chord/path), and their difference in
// standard errors. The prediction: the gas is a Bragg-Gray probe (6 mm of gas is 7e-4 g/cm2), so its fluence is set
// by the electrons crossing in from the water, and a step crosses cell edges along its chord g while it is charged
// for its path t; in the gas g = t, in the water g < t when the path-length correction (kq) is on.
if (words[0] === 'summary') {
  const dir = resolve(args.out || join(lab, 'validation', 'runs', '2026-12-14', 'fano'));
  const rows = [`# command: node tools/fano_study.mjs summary`, `# date: ${new Date().toISOString()}`, `# node: ${process.version}`,
    `# source: the <set>.txt files in this folder (seeds and histories are stated in each)`,
    `# pred = (water chord/path) / (gas chord/path); dev = (ratio - pred) / SE`, ''];
  const got = {};
  for (const set of ['gap', 'plc', 'step', 'grid', 'fix', 'more']) {
    let txt; try { txt = readFileSync(join(dir, `${set}.txt`), 'utf8'); } catch { continue; }
    for (const l of txt.split('\n')) {
      const m = l.match(/^(.+?)\s+ratio ([0-9.]+) \+- ([0-9.]+)\s+water chord\/path ([0-9.]+|n\/a)\s+gas chord\/path ([0-9.]+|n\/a).*?wall (\d+) s\s+cpu (\d+) s\s+(\d+) histories\/s\/thread\s+(\d+) histories/);
      if (!m) continue;
      const [, name, r, se, cw, cg, wall, cpu, rate, nh] = m;
      const pred = cw === 'n/a' ? NaN : +cw / +cg;
      got[name.trim()] = { r: +r, se: +se, cw: cw === 'n/a' ? NaN : +cw };
      rows.push(`${set.padEnd(5)} ${name.padEnd(34)} ratio ${r} +- ${se}  pred ${isNaN(pred) ? 'n/a   ' : pred.toFixed(4)}  dev ${isNaN(pred) ? 'n/a' : ((+r - pred) / +se).toFixed(1).padStart(5)}  1-ratio ${(1 - +r).toFixed(4)}  1-pred ${isNaN(pred) ? 'n/a' : (1 - pred).toFixed(4)}  ${rate} hist/s/thread  wall ${wall} s  ${nh} histories`);
    }
  }
  // pairs at each gap: the shift made by the path-length correction, and the excess left without it
  rows.push('', '# pairs by gap: plcShift = base - noPLC (+- combined SE); excess = noPLC - 1; excess*gap in cm; pkShift = PK - noPLC where run');
  for (const gp of ['0.2', '0.4', '0.6', '0.8']) {
    const b = got['base gap ' + gp], q = got['noPLC gap ' + gp], k = got['PK kicks gap ' + gp];
    if (!b || !q) continue;
    let line = 'gap ' + gp + ' cm  plcShift ' + (b.r - q.r).toFixed(4) + ' +- ' + Math.hypot(b.se, q.se).toFixed(4) + '  (1 - water chord/path ' + (1 - b.cw).toFixed(4) + ')  excess ' + (q.r - 1).toFixed(4) + ' +- ' + q.se.toFixed(4) + '  excess*gap ' + ((q.r - 1) * +gp).toFixed(5);
    if (k) line += '  pkShift ' + (k.r - q.r).toFixed(4) + ' +- ' + Math.hypot(k.se, q.se).toFixed(4);
    rows.push(line);
  }
  writeFileSync(join(dir, 'summary.txt'), rows.join('\n') + '\n');
  console.log(rows.join('\n'));
  process.exit(0);
}

// ---------------------------------------------------------------- variant engines
const SRC = readFileSync(join(lab, 'src', 'engine.js'), 'utf8').replace(/\r\n/g, '\n');
const SCR = process.env.FANO_SCRATCH || join(tmpdir(), 'beamline_fano_study');
mkdirSync(SCR, { recursive: true });
const DIAG = [['      let xn = x + cu * g, yn = y + cv * g, dEs = 0;\n',
  '      let xn = x + cu * g, yn = y + cv * g, dEs = 0;\n      if (m && root.FS_DIAG) { const dd = root.FS_DIAG, k = MATS[m].gas ? 2 : 0; dd[k] += t; dd[k + 1] += g; if (!k) dd[4]++; }\n']];
const ED = {
  noPLC: [['        kq = (13.6 / bp) * (13.6 / bp) * c0 * c0 / M.x0cm;\n', '        kq = 0;\n']],
  noPLCnoRR: [['        kq = (13.6 / bp) * (13.6 / bp) * c0 * c0 / M.x0cm;\n', '        kq = 0;\n'], ['        if (rg[gI] + gF * (rg[gI + 1] - rg[gI]) < dmin) break;\n', '']],
  fe04: [['  const F_ELOSS = 0.08; ', '  const F_ELOSS = 0.04; ']],
  fe02: [['  const F_ELOSS = 0.08; ', '  const F_ELOSS = 0.02; ']],
  smax125: [['        rRef = tl / M.x0cm;', '        rRef = tl / M.x0cm; if (tl > 0.0125) tl = 0.0125;']],
  smax0625: [['        rRef = tl / M.x0cm;', '        rRef = tl / M.x0cm; if (tl > 0.00625) tl = 0.00625;']],
  // scattering as kicks at random (Poisson) points along the path, mean spacing = the physics step, each kick
  // carrying the scattering of that spacing; a step cut at a cell edge gets no kick; no path-length correction
  pk: [
    ['    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;\n', '    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;\n    let lam = 0, stK = 0, sgK = 0;\n'],
    ['        if (st > 0) { const tB = -Math.log(rand()) / st; if (tB < tl) { tl = tB; kind = rand() * st < sg ? 2 : 3; } }\n',
      '        lam = tl; kq = 0; stK = 1 / lam + st; sgK = sg; tl = -Math.log(rand()) / stK; kind = 6;\n'],
    ['        const th = th0 * Math.sqrt(-2 * Math.log(rand()));\n        rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());\n',
      '        if (kind === 6) {\n          const rk = rand() * stK - 1 / lam;\n          if (rk >= 0) kind = rk < sgK ? 2 : 3;\n' +
      '          else if (E > ECUT) { const ak = (13.6 / bp) * (13.6 / bp) * (lam / M.x0cm) * corr * corr; let ct = 1 + ak * Math.log(rand()); if (ct < -1) ct = -1; rotate(p, ct, 2 * Math.PI * rand()); }\n        }\n'],
  ],
};
function build(name, edits) {
  let s = SRC;
  const all = [...DIAG, ...edits];
  const f0 = s.indexOf('  function chargedHistory(W, p) {'), f1 = s.indexOf('\n  function ', f0 + 10);
  for (const [a, b] of all) {
    const global = a.includes('const F_ELOSS');
    const i = global ? s.indexOf(a) : s.indexOf(a, f0);
    if (i < 0 || (!global && i > f1 + (s.length - SRC.length)) || (global && s.indexOf(a, i + 1) >= 0)) throw new Error(`${name}: anchor not found once: ${a.slice(0, 60)}`);
    s = s.slice(0, i) + b + s.slice(i + a.length);
  }
  const file = join(SCR, `eng_${name}.js`); writeFileSync(file, s);
  return { file, diff: edits.map(([a, b]) => a.split('\n').filter(Boolean).map(l => '- ' + l).join('\n') + '\n' + b.split('\n').filter(Boolean).map(l => '+ ' + l).join('\n')).join('\n') };
}

// ---------------------------------------------------------------- plan
const V = (name, eng, gap, h, extra = {}) => ({ name, eng, gap, h, ...extra });
const SETS = {
  timing: [V('base', 'base', 0.6, 0.025)],
  gap: [V('base gap 0.2', 'base', 0.2, 0.025), V('base gap 0.4', 'base', 0.4, 0.025), V('base gap 0.6', 'base', 0.6, 0.025), V('base gap 0.8', 'base', 0.8, 0.025), V('base-pristine gap 0.6', 'pristine', 0.6, 0.025)],
  plc: [V('noPLC gap 0.6', 'noPLC', 0.6, 0.025), V('noPLC gap 0.2', 'noPLC', 0.2, 0.025)],
  step: [V('F_ELOSS 0.04', 'fe04', 0.6, 0.025), V('F_ELOSS 0.02', 'fe02', 0.6, 0.025, { n: 250000 }), V('TH_MAX 0.15 (W.thMax)', 'base', 0.6, 0.025, { thMax: 0.15, n: 250000 }),
    V('max step 0.0125 cm (0.5 cell)', 'smax125', 0.6, 0.025), V('max step 0.00625 cm (0.25 cell)', 'smax0625', 0.6, 0.025, { n: 250000 })],
  grid: [V('cells 0.0125 cm', 'base', 0.6, 0.0125, { n: 250000 }), V('cells 0.05 cm', 'base', 0.6, 0.05), V('cells 0.1 cm', 'base', 0.6, 0.1)],
  more: [V('noPLC gap 0.4', 'noPLC', 0.4, 0.025), V('noPLC gap 0.8', 'noPLC', 0.8, 0.025), V('noPLC no range rejection gap 0.2', 'noPLCnoRR', 0.2, 0.025),
    V('noPLC cells 0.0125 cm gap 0.2', 'noPLC', 0.2, 0.0125, { n: 250000 })],
  fix: [V('PK kicks gap 0.6', 'pk', 0.6, 0.025), V('PK kicks gap 0.2', 'pk', 0.2, 0.025)],
};
const sets = words.length ? words : ['gap', 'plc', 'step', 'grid', 'fix', 'more'];
const nb = +(args.batches || 8), n = +(args.n || 600000), procs = +(args.procs || 2), sd0 = +(args.sd0 || 25);
const out = resolve(args.out || join(lab, 'validation', 'runs', '2026-12-14', 'fano'));
mkdirSync(out, { recursive: true });
const engines = { pristine: { file: join(lab, 'src', 'engine.js'), diff: '(none: src/engine.js itself, without the diagnostic line)' }, base: build('base', []) };
for (const k of Object.keys(ED)) engines[k] = build(k, ED[k]);

function one(v, sd, nn) {
  return new Promise((ok, bad) => {
    const a = [fileURLToPath(import.meta.url), 'one', 'eng=' + engines[v.eng].file, 'gap=' + v.gap, 'h=' + v.h, 'n=' + nn, 'sd=' + sd];
    if (v.thMax) a.push('thMax=' + v.thMax);
    // a worker thread, not a child process: the whole study is one Node process using procs threads
    const c = new Worker(fileURLToPath(import.meta.url), { argv: a.slice(1) });
    let got = null; c.on('message', m => { got = m; }); c.on('error', bad);
    c.on('exit', code => { if (!got) bad(new Error(`${v.name} seed ${sd}: exit ${code}`)); else ok(got); });
  });
}
async function pool(jobs) {
  const res = new Array(jobs.length); let k = 0;
  await Promise.all(Array.from({ length: procs }, async () => { while (k < jobs.length) { const i = k++; res[i] = await jobs[i](); } }));
  return res;
}
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const sem = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1) / a.length); };
for (const set of sets) {
  const head = [`# command: node tools/fano_study.mjs ${set} batches=${nb} n=${n} procs=${procs} sd0=${sd0}  (one Node process; procs worker threads)`,
    `# date: ${new Date().toISOString()}`, `# node: ${process.version}`, `# seeds: ${sd0}..${sd0 + nb - 1} (one batch per seed)`, `# histories: ${n} per batch, ${n * nb} per variant, unless the variant line says otherwise`,
    `# geometry: 1 MeV electrons, fano source, water walls 0.7 cm, water-gas (vapour, rho 1.205e-3) gap, 40 rows, mirrorY; scoring 0.15 cm water each side`,
    `# ratio = gas dose / mean(water doses), mean of batch ratios +- standard error from the spread between batches`,
    `# chord/path = sum of g / sum of t over all electron steps (g: straight distance moved, t: path charged for energy loss)`,
    `# engine copies in ${SCR}; every copy carries the diagnostic line:`, ...DIAG.map(([, b]) => '#   ' + b.trim().split('\n').pop().trim()), ''];
  const lines = [...head];
  writeFileSync(join(out, `${set}.txt`), lines.join('\n') + '\n');
  for (const v of SETS[set]) {
    const t0 = Date.now(), nn = v.n || n;
    const r = await pool(Array.from({ length: nb }, (_, i) => () => one(v, sd0 + i, nn)));
    const wall = (Date.now() - t0) / 1000, cpu = r.reduce((x, o) => x + o.secs, 0);
    const rat = r.map(o => o.ratio), tW = r.reduce((x, o) => x + o.tW, 0), cW = r.reduce((x, o) => x + o.cW, 0), tG = r.reduce((x, o) => x + o.tG, 0), cG = r.reduce((x, o) => x + o.cG, 0);
    const res = `${v.name.padEnd(34)} ratio ${mean(rat).toFixed(4)} +- ${sem(rat).toFixed(4)}  water chord/path ${tW ? (cW / tW).toFixed(4) : 'n/a'}  gas chord/path ${tG ? (cG / tG).toFixed(5) : 'n/a'}  water steps/history ${mean(r.map(o => o.stepsW)).toFixed(1)}  wall ${wall.toFixed(0)} s  cpu ${cpu.toFixed(0)} s  ${Math.round(nn * nb / cpu)} histories/s/thread  ${nn * nb} histories`;
    lines.push(res, `  engine ${v.eng}${v.thMax ? ', W.thMax = ' + v.thMax : ''}, gap ${v.gap} cm, cells ${v.h} cm; diff against src/engine.js:`, ...engines[v.eng].diff.split('\n').map(l => '    ' + l),
      `  batch ratios: ${rat.map(x => x.toFixed(4)).join(' ')}`, '');
    writeFileSync(join(out, `${set}.txt`), lines.join('\n') + '\n');
    console.log(res);
  }
}
