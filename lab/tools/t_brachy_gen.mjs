// Computes the radial dose functions of the five sources with this program's engine and writes a JSON piece.
// usage: node tools/t_brachy_gen.mjs ir192:8e6 co60:6e6 > out.json   (about 12 s per million histories)
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/brachy.js'], quiet: true }); const X = app.BL.brachy;
const out = {};
for (const a of process.argv.slice(2)) {
  const [id, n] = a.split(':'); const r = X.mcRadial(X.LINES[id], +n, { chunks: 8 });
  out[id] = { r: r.r, g: r.g.map(v => +v.toFixed(4)), se: r.se.map(v => +v.toFixed(4)), n: r.n, hvl: +X.hvlLead(X.LINES[id]).toFixed(5) };
  console.error(id, 'done');
}
console.log(JSON.stringify(out));
process.exit(0);
