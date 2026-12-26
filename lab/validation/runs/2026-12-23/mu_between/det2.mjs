// node det2.mjs <lab>  primary depth dose of the kV page (point source, SSD 15 cm, no scatter), tables of the page ('off') and of the engine; mammography HVL
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js', 'mods/xray_data.js', 'mods/xray.js'], quiet: true }), K = app.BL.kv, X = app.BL.xray, out = {};
for (const q of ['k50', 'k100', 'k250']) for (const c of ['off', 'engine']) { const j = K.mcJob({ spec: K.qBeam(q).beam, diam: 5, ssd: 15, depth: 12, coherent: c }); for (const z of [2, 5, 10]) out[q + ' ' + c + ' primary % at ' + z + ' cm'] = +(100 * j.pt[Math.round(z / 0.1)] / j.p0).toPrecision(5); }
for (const c of X.MAMMO_COMBOS) { const b = X.mammoBeam(Object.assign({}, X.MCFG, { combo: c.id, kvp: c.kvp || 28 })); out['mammo HVL ' + c.id + ' mm Al'] = +(+(X.hvlAl(b).hvl1 || X.hvlAl(b))).toPrecision(5); out['mammo DgN ' + c.id] = +(+(X.dgn(b, 4.5, 0.5).dgn || X.dgn(b, 4.5, 0.5))).toPrecision(5); }
console.log(JSON.stringify(out)); process.exit(0);
