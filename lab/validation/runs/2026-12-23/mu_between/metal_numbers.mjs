// node metal_numbers.mjs <lab>   tutorial ctmetal: mean CT number between the hips (radius 1 cm) with noise and without artefact reduction, five noise seeds
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs'); const app = boot({ mods: ['mods/a_beams.js', 'mods/ct.js'], quiet: true }), C = app.BL.ct;
const DEF = { metal: 'none', motion: 0, kvp: 120, filt: 8, mas: 200, ndet: 512, nproj: 720, sfov: 40, slice: 5, bowtie: true, noise: true, seed: 1, ring: false, n: 384, fov: 0, cx: 0, cy: 0, kernel: 'shepp', bhc: true, mar: false };
const st0 = Object.assign({}, DEF, C.PRESETS.find(p => p.id === 'metal').set), f = v => +v.toFixed(1);
const acq = st => ({ phantom: st.phantom, metal: st.metal, motion: st.motion, kvp: st.kvp, filt: st.filt, mas: st.mas, ndet: st.ndet, nproj: st.nproj, sfov: st.sfov, slice: st.slice, bowtie: st.bowtie, noise: st.noise, seed: st.seed, ring: null, nsub: 2 });
const rec = st => ({ n: st.n, fov: Math.min(st.fov || st.sfov, st.sfov), cx: st.cx, cy: st.cy, kernel: st.kernel, bhc: st.bhc, mar: false });
for (const [name, o] of [['120 kV, 200 mAs, 5 mm', {}], ['140 kV, 800 mAs, 10 mm', { kvp: 140, mas: 800, slice: 10 }]]) { const v = [], sd = []; for (const seed of [1, 2, 3, 4, 5]) { const st = Object.assign({}, st0, o, { seed: seed }), h = C.hu(C.reconstruct(C.project(acq(st)), rec(st)), 0, 0, 1); v.push(h.mean); sd.push(h.sd); }
  const m = v.reduce((a, b) => a + b) / 5; console.log(name + ': ' + v.map(f).join(', ') + '; mean ' + f(m) + ', s.e. ' + f(Math.sqrt(v.reduce((s, q) => s + (q - m) ** 2, 0) / 20)) + '; SD in the region ' + f(sd.reduce((a, b) => a + b) / 5)); }
process.exit(0);
