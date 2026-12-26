// Run from lab with node tools/t_visual_parity.mjs. After an intended engine change, node tools/t_visual_parity.mjs --capture
// rewrites visual_parity.json from the current engine (commit, Node, platform and every digest) and the diff shows what moved. The fixture was captured from
// the listed Git revision with the base DOM harness, no plug-ins and a passive
// W.trace callback. All comparisons are exact. SHA-256 covers the little-endian
// typed array bytes, including every Float64 trace value in callback order.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { boot } from './dom.mjs';

// The gate is equality within one run: tracing off, on and recording must give identical state and the same following
// random draws. The pinned digests are a record of the capture platform. On another platform or runtime a mismatch with
// them is printed as a labelled note, not a failure.
const capture = process.argv.includes('--capture'), captured = {};
const here = process.platform + '-' + process.arch;
// Histories with an electron that crosses x = 12 cm into the air and comes back stand in the fixture (runs.ere.returns). The list
// belongs to the random stream, so an engine change moves it and --capture writes it again: 8 and 85 at first, 8 after the
// field-edge chord fix, none of the first 96 since the attenuation between the table energies changed (D-20). The run therefore has
// 160 histories, and a capture without a return is refused: give runs.ere.nPrim more histories first.
const baseline = JSON.parse(readFileSync(new URL('./visual_parity.json', import.meta.url), 'utf8'));
const app = boot({ mods: ['mods/visual.js'], strict: true, start: false, bank: false });
const { B, bench, visual, sceneById, resolveScene } = app.BL;
const hash = (...parts) => {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest('hex');
};
function geometry(W) {
  return hash(Float64Array.of(W.nx, W.ny, W.h), W.mat, W.reg, W.bz, JSON.stringify([W.pt, bench.beams]));
}

function run(scene, n, mode) {
  bench.load(scene);
  const W = bench.W, before = geometry(W), trace = [], counts = {};
  B.seed(baseline.seed);
  const recorder = mode === 'record' ? visual.createRecorder(n) : null;
  bench.historyRecorder = recorder;
  assert.equal(W.trace, null, scene.id + ' starts with tracing off');
  if (mode !== 'off') W.trace = (q, x0, y0, x1, y1) => {
    trace.push(W.nPrim, q, x0, y0, x1, y1);
    counts[q] = (counts[q] || 0) + 1;
    bench.addSeg(q, x0, y0, x1, y1);
  };
  B.run(W, bench.beams, n);
  W.trace = null;
  bench.historyRecorder = null;
  const nextRandom = Array.from({ length: 4 }, () => B.rand());
  assert.equal(geometry(W), before, scene.id + ' geometry changed during ' + mode);
  return { W, trace, counts, recorder, nextRandom, geometry: before };
}

function fingerprint({ W, trace, counts, geometry, nextRandom }) {
  return {
    nPrim: W.nPrim, segments: trace.length / 6, counts, geometry,
    trace: hash(new Float64Array(trace)), edep: hash(W.edep),
    eIn: W.eIn, deposited: W.matE.reduce((a, b) => a + b), esc: [...W.esc],
    lost: W.lost, nuc: W.nuc, trapped: W.trapped, nextRandom
  };
}

// Compare even zero-length steps. The signed cross product of successive
// electron chords in model XY changes sign when the uniform field reverses.
function checkRecording(name, { W, recorder, trace }, report) {
  assert.equal(recorder.histories.length, W.nPrim, name + ' history count');
  let offset = 0;
  const returns = [];
  for (const [index, { id, samples }] of recorder.histories.entries()) {
    assert.equal(id, index + 1, name + ' history order');
    assert.ok(samples.length > 0 && samples.length % 5 === 0, name + ' complete segments');
    let u = 0, v = 0, bend = 0, entered = false;
    for (let j = 0; j < samples.length; j += 5) {
      const label = name + ' history ' + id + ', segment ' + j / 5;
      assert.equal(id, trace[offset++], label + ' callback history');
      for (let k = 0; k < 5; k++) assert.equal(samples[j + k], trace[offset++], label + ', field ' + k);
      const q = samples[j], x0 = samples[j + 1], x1 = samples[j + 3];
      const dx = x1 - x0, dy = samples[j + 4] - samples[j + 2];
      bend += u * dy - v * dx;
      u = dx; v = dy;
      if (name === 'ere' && q === -1) {
        // The upstream water-air boundary of the 5 cm cavity is at x = 12 cm.
        if (x0 === 12 && x1 > 12) entered = true;
        if (entered && x0 > 12 && x1 === 12) { returns.push(id); entered = false; }
      }
    }
    if (name === 'orbits' || name === 'orbitsReversed')
      assert.equal(Math.sign(bend), name === 'orbits' ? 1 : -1, name + ' electron bend, history ' + id);
  }
  assert.equal(offset, trace.length, name + ' complete callback stream');
  if (name === 'ere') {
    if (report) console.log('NOTE ere returns into upstream water:', JSON.stringify(returns));
    else assert.deepEqual(returns, baseline.runs.ere.returns, '1.5 T returns into upstream water');
    assert.ok(returns.length, 'at least one electron returns into the upstream water');
  }
  recorder.reset();
  assert.equal(recorder.histories.length, 0, name + ' reset');
  return returns;
}

for (const name of ['shower', 'orbits', 'orbitsReversed', 'ere']) {
  const { returns: _, ...expected } = baseline.runs[name], n = expected.nPrim;
  const reverse = name === 'orbitsReversed';
  const scene = resolveScene(sceneById(reverse ? 'orbits' : name), name === 'ere' ? 'b15' : undefined);
  // Copy only the field operation. Keep the same isotropic source and seed.
  const setup = reverse ? { ...scene, ops: scene.ops.map(([k, v, ...rest]) => [k, k === 'field' ? -v : v, ...rest]) } : scene;
  const off = run(setup, n, 'off'), raw = run(setup, n, 'trace'), recorded = run(setup, n, 'record');
  if (capture) captured[name] = fingerprint(raw);
  else try { assert.deepEqual(fingerprint(raw), expected, name + ' baseline at ' + baseline.commit); }
  catch (e) {
    if (here === baseline.platform && process.version === baseline.node) throw e;
    console.log('NOTE ' + name + ': the pinned digests were captured on ' + baseline.platform + ' with Node ' + baseline.node +
      '; this run is ' + here + ' with Node ' + process.version + ', so a difference from them is reported, not failed. Within-run equality is the gate.');
  }
  for (const result of [off, recorded]) {
    // Includes every cell, material, field, region, tally, count and batch accumulator.
    assert.deepEqual(result.W, raw.W, name + ' transport state');
    assert.equal(result.geometry, raw.geometry, name + ' source and geometry');
    assert.deepEqual(result.nextRandom, raw.nextRandom, name + ' subsequent RNG draws');
  }
  assert.deepEqual(recorded.trace, raw.trace, name + ' raw callback order');
  const back = checkRecording(name, recorded, capture);
  if (capture && name === 'ere') captured.ere.returns = back;
  console.log('PASS', name, n, 'histories,', expected.segments, 'segments,', expected.deposited, 'MeV in material tally');
}
if (capture) {
  let commit = baseline.commit;
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (e) { /* keep the old one */ }
  const text = JSON.stringify({ commit, engineSha256: createHash('sha256').update(readFileSync(new URL('../src/engine.js', import.meta.url))).digest('hex'), node: process.version, platform: here, seed: baseline.seed, runs: captured }, null, 2)
    .replace(/\[([^\[\]{}]*)\]/g, (m, body) => '[' + body.split(',').map(x => x.trim()).join(', ') + ']') + '\n';
  writeFileSync(new URL('./visual_parity.json', import.meta.url), text);
  console.log('captured', Object.keys(captured).join(', '), 'at', commit, 'on', here, process.version);
  process.exit(0);
}
assert.deepEqual(app.errors, []);
// The page as a whole: a boot without the visual modules and a boot of all four, with the replay mounted through the
// bench page. A measurement run to its target (in two parts) must leave identical engine state and the same following
// random draws with the replay closed and with it open.
const stateHash = (W, geom) => hash(Float64Array.of(W.nx, W.ny, W.h, W.nPrim, W.eIn, W.lost, W.nuc, W.trapped), W.edep, W.mat, W.bz, W.reg,
  Float64Array.from(W.matE), Float64Array.from(W.esc), geom);
async function page(mods, replay) {
  const a = boot({ mods, quiet: true, strict: true });
  const { bench: b, B: E } = a.BL, out = {};
  for (const [id, n, variant] of [['shower', 24], ['orbits', 8], ['ere', 96, 'b15']]) {
    a.visit('bench-' + id);
    if (variant) b.load(a.BL.resolveScene(a.BL.sceneById(id), variant));
    b.show.live = false; b.show.tracks = true; b.clearTallies(); E.seed(baseline.seed);
    b.run(4); await a.until(() => !b.running, 20000);
    if (replay) { a.click('#bench-replay'); assert(a.BL.visual.active, id + ': the replay opened'); }
    b.run(n - 4); await a.until(() => !b.running, 60000);
    assert.equal(b.W.nPrim, n, id + ' reached its target');
    out[id] = { state: stateHash(b.W, geometry(b.W)), next: Array.from({ length: 4 }, () => E.rand()) };
    if (replay) { a.click('#ve-return'); assert.equal(a.BL.visual.active, null); }
  }
  assert.deepEqual(a.errors, []);
  return out;
}
const plain = await page([], false);
const allFour = ['mods/visual.js', 'mods/visual_plane.js', 'mods/visual_transport.js', 'mods/visual_field.js'];
assert.deepEqual(await page(allFour, false), plain, 'all four visual modules, replay closed: same engine state and random draws as without them');
assert.deepEqual(await page(allFour, true), plain, 'replay open during the run: same engine state and random draws');
console.log('PASS page-level parity: no visual modules, replay closed and replay open give identical engine state and random draws');
console.log('PASS exact visual parity, seed', baseline.seed, 'against', baseline.commit);
process.exit(0);
