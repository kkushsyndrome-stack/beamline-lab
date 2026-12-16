// D-16 (copied from d19): copy of tools/t_brachy_gen.mjs that turns the engine option boundIncoh on (or off with "off" as the first
// argument) before computing. Writes JSON to stdout; does not touch src/mods/brachy_data.js. Run from lab/:
//   node validation/runs/2026-12-16/d16/brachy_gen_on.mjs i125:6e6 pd103:6e6 > validation/runs/2026-12-16/d16/gen_on.json
const args = process.argv.slice(2), on = args[0] !== 'off'; if (args[0] === 'off' || args[0] === 'on') args.shift();
globalThis.BeamEngineOptions = { boundIncoh: on };
const { boot } = await import('../../../../tools/dom.mjs');
const app = boot({ mods: ['mods/brachy.js'], quiet: true }); const X = app.BL.brachy;
app.BL.B.configure({ boundIncoh: on });
process.stderr.write('engine options ' + JSON.stringify(app.BL.B.opts) + ', water Compton share at 0.03 MeV ' + app.BL.B.MATS[app.BL.ID.water].pCx(0.03).toFixed(5) + '\n');
const out = {};
for (const a of args) {
  const [id, n] = a.split(':'); const r = X.mcRadial(X.LINES[id], +n, { chunks: 8 });
  out[id] = { r: r.r, g: r.g.map(v => +v.toFixed(4)), se: r.se.map(v => +v.toFixed(4)), n: r.n, hvl: +X.hvlLead(X.LINES[id]).toFixed(5) };
  process.stderr.write(id + ' done\n');
}
console.log(JSON.stringify(out));
process.exit(0);
