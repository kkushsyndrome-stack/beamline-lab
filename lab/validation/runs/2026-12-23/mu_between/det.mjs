// node det.mjs <lab>   deterministic quantities that use the engine's attenuation: half-value layers, CT attenuation, seed lines
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js', 'mods/xray_data.js', 'mods/xray.js', 'mods/ct.js', 'mods/brachy.js'], quiet: true }), BL = app.BL, B = BL.B, K = BL.kv, out = {};
const t = (k, f) => { try { out[k] = +(+f()).toPrecision(5); } catch (e) { out[k] = 'error ' + String(e.message).slice(0, 60); } };
for (const kv of [50, 80, 100, 120, 150, 250]) for (const m of ['aluminium', 'copper']) t(`HVL fixed 2 mm Al, ${kv} kV, mm ${m}`, () => K.hvl(K.build({ kvp: kv, be: 0.8, al: 2 }).beam, m).hvl1);
for (const q of K.QUALS) t('HVL quality ' + q.id + ' mm Al', () => K.hvl(K.qBeam(q.id).beam, 'aluminium').hvl1);
for (const kv of [80, 120, 140]) { const s = BL.ct.spectrum(kv); t(`CT ${kv} kV HVL mm Al`, () => s.hvl); for (const m of ['bone', 'pmma', 'lung']) t(`CT expected HU ${m} ${kv} kV`, () => BL.ct.expectedHU(m, kv)); }
const mat = k => B.MATS.find(m => m.key === k);
for (const E of [.05, .055, .06, .065, .07, .075, .09, .12]) for (const m of ['water', 'bone', 'pmma']) t(`mu ${m} ${E * 1000} keV cm-1`, () => mat(m).muRho(E) * mat(m).rho);
for (const id of ['i125', 'pd103', 'ir192', 'co60', 'cs137']) t('lead HVL ' + id + ' cm', () => BL.brachy.hvlLead(BL.brachy.LINES[id]));
for (const c of BL.xray.MAMMO_COMBOS || []) t('mammo HVL ' + c.id + ' mm Al', () => { const b = BL.xray.mammoBeam(Object.assign({}, BL.xray.MCFG, { combo: c.id, kvp: c.kvp || 28 })); return BL.xray.hvlAl(b); });
console.log(JSON.stringify(out)); process.exit(0);
