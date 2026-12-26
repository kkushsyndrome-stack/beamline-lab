// node kvmv.mjs <lab> <k50|k100|k250|mv> [seed]   depth doses for the before/after comparison (rule in REPORT.md)
const [root, what, seed] = process.argv.slice(2), sd = +(seed || 20261223); const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js'], quiet: true }), BL = app.BL, B = BL.B, K = BL.kv, out = { what, seed: sd };
if (what !== 'mv') { B.seed(sd); const r = K.mcQuick({ spec: K.qBeam(what).beam, diam: 5, ssd: 15, depth: 12 }, 300000); out.bsf = [r.bsf, r.bsfErr]; for (const z of [1, 2, 5, 10]) { const q = K.pddAt(r, z); out['pdd' + z] = [q.v, q.u]; } }
else for (const E of [1.25, 6]) {
  const W = B.createWorld(120, 100, 0.25); W.mat.fill(BL.ID.water); W.pt = { x: 0.01 - 100, y: 12.5, ref: 100 }; B.seed(sd);
  const col = i => { let s = 0; for (let iy = 40; iy < 60; iy++) s += W.edep[iy * 120 + i]; return s; }, at = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += col(i); return s / (b - a); }, res = [];
  let p = [0, 0, 0, 0]; for (let k = 0; k < 8; k++) { B.run(W, { q: 0, E, x: 0.01, y: 12.5, width: 5, pt: { x: 0.01 - 100, y: 12.5 } }, 25000); const v = [E < 2 ? at(1, 5) : at(4, 12), at(18, 22), at(38, 42), at(78, 82)], d = v.map((x, i) => x - p[i]); p = v; res.push([1, 2, 3].map(i => 100 * d[i] / d[0])); }
  out['MV' + E] = res; }
console.log(JSON.stringify(out)); process.exit(0);
