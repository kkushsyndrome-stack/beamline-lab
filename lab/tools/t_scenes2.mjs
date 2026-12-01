// Checks on the second catalogue of bench experiments (src/mods/scenes2.js):
//   node tools/t_scenes2.mjs
// For every scene and every variant: it loads through the bench, runs 2,000 histories without error, has a unique id,
// a guide and numbered things to try, valid instruments and regions with mass. It prints the histories per second.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/scenes2.js'], quiet: true });
const mine = app.errors.filter(e => /scenes2/.test(String(e.file)));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, B = BL.B, bench = BL.bench;
const KNOWN = ['depth', 'profile', 'regions', 'ledger', 'spectrum', 'pulse', 'fluence', 'plane'];
const ids = (BL.scenes2 && BL.scenes2.ids) || [];
let bad = 0, checks = 0;
const fail = m => { bad++; console.log('FAIL  ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
ok(ids.length >= 24, 'at least 24 scenes (found ' + ids.length + ')');
ok(new Set(ids).size === ids.length, 'scene ids unique within the file');
ok(BL.SCENES.filter(s => ids.indexOf(s.id) >= 0).length === ids.length, 'every id registered once in BL.SCENES');
const groups = new Set();
for (const id of ids) {
  const sc = BL.sceneById(id);
  if (!sc) { fail(id + ' not registered'); continue; }
  groups.add(sc.group);
  ok(/^[a-z][a-z0-9-]*$/.test(id), id + ': route-safe id');
  ok(BL.SCENES.filter(s => s.id === id).length === 1, id + ': unique id');
  ok(typeof sc.guide === 'string' && sc.guide.length > 200, id + ': guide text present (' + (sc.guide || '').length + ' characters)');
  ok(Array.isArray(sc.tries) && sc.tries.length >= 3 && sc.tries.every(t => typeof t === 'string' && t.length > 20), id + ': at least three things to try');
  ok(/what you should see/i.test(sc.guide), id + ': guide has a "What you should see, and why" paragraph');
  ok(sc.title && sc.blurb && sc.group, id + ': title, blurb and group');
  ok((sc.instruments || []).length > 0 && sc.instruments.every(k => KNOWN.indexOf(k) >= 0), id + ': instruments valid (' + (sc.instruments || []).join(',') + ')');
  const needsDepth = (sc.instruments || []).some(k => k === 'depth' || k === 'profile');
  ok(!needsDepth || (sc.depth && isFinite(sc.depth.y0) && isFinite(sc.depth.y1)), id + ': depth band defined for depth/profile instruments');
  try { app.visit('home'); app.pump(1); } catch (e) { /* leave any bench page, so no instruments of another scene listen */ }
  const vs = sc.variants ? sc.variants.map(v => v.key) : [null];
  ok(new Set(vs).size === vs.length, id + ': variant keys unique');
  let rate = 0;
  for (const vk of vs) {
    const eff = BL.resolveScene(sc, vk);
    let err = null;
    try {
      bench.load(eff);
      B.seed(7);
      const t0 = performance.now(); B.run(bench.W, bench.beams, 2000); const dt = (performance.now() - t0) / 1000;
      if (vk === vs[0]) { const n = (sc.q === -1 || (sc.source && sc.source.q === -1)) ? 4000 : 10000; const t1 = performance.now(); B.run(bench.W, bench.beams, n); rate = (n + 2000) / ((performance.now() - t1) / 1000 + dt); }
    } catch (e) { err = e; }
    ok(!err, id + '/' + vk + ': loads and runs 2,000 histories' + (err ? ' (' + err.message + ')' : ''));
    if (err) continue;
    const W = bench.W;
    ok(W.nPrim >= 2000 && W.eIn > 0, id + '/' + vk + ': histories counted');
    const seen = new Set(); for (let i = 0; i < W.reg.length; i++) if (W.reg[i]) seen.add(W.reg[i]);
    for (const R of eff.regions || []) ok(seen.has(R.id), id + '/' + vk + ': declared region ' + R.id + ' (' + R.name + ') exists on the bench');
    for (const r of seen) {
      const a = bench.regionReading(r), cell = W.reg.indexOf(r), ideal = B.MATS[W.mat[cell]].ideal;
      ok(ideal || a.mass > 0, id + '/' + vk + ': region ' + r + ' has non-zero mass');
      ok(ideal || a.cells > 0, id + '/' + vk + ': region ' + r + ' has cells');
    }
    ok(vk === null || sc.variants.length > 0, id + '/' + vk + ': variant ok');
    let dmass = 0; for (let i = 0; i < W.mat.length; i++) dmass += B.MATS[W.mat[i]].rho; ok(dmass > 0, id + '/' + vk + ': the bench holds mass');
    if (needsDepth) { const c = bench.depthCurve(); ok(c.dose.length > 0 && c.dose.some(p => p[1] > 0), id + '/' + vk + ': depth curve has dose'); if (eff.instruments.indexOf('profile') >= 0) ok(bench.lateralProfile().length > 0, id + '/' + vk + ': profile has points'); }
  }
  // the page itself
  try { app.visit('bench-' + id); app.pump(2); ok(true, ''); } catch (e) { fail(id + ': page threw ' + e.message); }
  console.log(String(id).padEnd(18) + String(vs.length).padStart(2) + ' variant(s)  ' + Math.round(rate).toString().padStart(7) + ' histories/s  ' + sc.group);
}
console.log('groups: ' + [...groups].join('; '));
console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + checks + ' checks, ' + ids.length + ' scenes');
process.exit(bad ? 1 : 0);
