import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/ct.js'] });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, C = BL.ct;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); if (!cond) fails++; };
const T0 = Date.now();
const base = { sfov: 30, ndet: 256, nproj: 360, slice: 5, mas: 200, bowtie: false, nsub: 2 };
const rec = { n: 192, kernel: 'shepp', bhc: true };

// 1. water cylinder -> 0 HU, air -> -1000, size
{
  const s = C.project(Object.assign({}, base, { phantom: 'water', noise: false }));
  const im = C.reconstruct(s, rec);
  const c = C.hu(im, 0, 0, 3), e = C.hu(im, 7.5, 0, 2), a = C.hu(im, 13, 0, 1);
  ok('water centre 0 HU (+-5)', Math.abs(c.mean) < 5, c.mean.toFixed(2));
  ok('water near edge 0 HU (+-8)', Math.abs(e.mean) < 8, e.mean.toFixed(2));
  ok('air about -1000 (+-30)', Math.abs(a.mean + 1000) < 30, a.mean.toFixed(1));
  const p = C.profile(im, 0); const inside = p.filter(q => q[1] > -500);
  const w = inside[inside.length - 1][0] - inside[0][0] + im.dx;
  ok('cylinder diameter 20 cm (+-0.3)', Math.abs(w - 20) < 0.3, w.toFixed(2) + ' cm');
  let cnt = 0; for (const v of im.hu) if (v > -500) cnt++;
  const area = cnt * im.dx * im.dx, exp = Math.PI * 100;
  ok('cylinder area within 1%', Math.abs(area / exp - 1) < 0.01, area.toFixed(1) + ' vs ' + exp.toFixed(1));
}
// 2. noise ~ 1/sqrt(mAs)
{
  const sd = m => { const s = C.project(Object.assign({}, base, { phantom: 'water', noise: true, mas: m, seed: 5 })); return C.hu(C.reconstruct(s, rec), 0, 0, 5).sd; };
  const a = sd(50), b = sd(200), c = sd(800);
  const r1 = a / b, r2 = b / c;
  ok('noise ratio 50->200 mAs is 2 (+-12%)', Math.abs(r1 / 2 - 1) < 0.12, r1.toFixed(3) + ' sd ' + a.toFixed(1) + ',' + b.toFixed(1) + ',' + c.toFixed(1));
  ok('noise ratio 200->800 mAs is 2 (+-12%)', Math.abs(r2 / 2 - 1) < 0.12, r2.toFixed(3));
}
// 3. cupping
{
  const s = C.project(Object.assign({}, base, { phantom: 'waterbig', sfov: 40, noise: false }));
  const off = C.reconstruct(s, Object.assign({}, rec, { bhc: false })), on = C.reconstruct(s, rec);
  const cup = im => C.hu(im, 0, 0, 2).mean - C.hu(im, 13, 0, 1.5).mean;
  ok('cupping without correction (centre lower than edge by > 20 HU)', cup(off) < -20, cup(off).toFixed(1) + ' HU');
  ok('cupping removed with correction (|diff| < 5 HU)', Math.abs(cup(on)) < 5, cup(on).toFixed(2) + ' HU');
}
// 3b. water with the bow-tie on and off, 20 and 32 cm, correction on: flat at 0 HU
{
  for (const [ph, sf, R] of [['water', 30, 10], ['waterbig', 40, 16]]) for (const bt of [false, true]) {
    const s = C.project(Object.assign({}, base, { phantom: ph, sfov: sf, noise: false, bowtie: bt }));
    const im = C.reconstruct(s, rec);
    const a = C.hu(im, 0, 0, 2).mean, b = C.hu(im, R - 3, 0, 1.2).mean;
    ok('water ' + (2 * R) + ' cm, bow-tie ' + (bt ? 'on' : 'off') + ': centre and edge 0 +-5 HU', Math.abs(a) < 5 && Math.abs(b) < 5, 'centre ' + a.toFixed(2) + ', edge ' + b.toFixed(2));
  }
}
// 4. bone insert vs kVp
{
  const hb = {};
  for (const kv of [80, 100, 120, 140]) {
    const s = C.project(Object.assign({}, base, { phantom: 'ed', sfov: 40, noise: false, kvp: kv }));
    const im = C.reconstruct(s, rec); const ph = s.phantom;
    const bone = ph.inserts.find(q => q.m === 'bone'), lung = ph.inserts.find(q => q.m === 'lungin'), mus = ph.inserts.find(q => q.m === 'muscle');
    hb[kv] = { bone: C.hu(im, bone.x, bone.y, 0.8).mean, lung: C.hu(im, lung.x, lung.y, 0.8).mean, mus: C.hu(im, mus.x, mus.y, 0.8).mean };
  }
  const v = [80, 100, 120, 140].map(k => hb[k].bone);
  ok('bone HU falls with kVp (measured)', v[0] > v[1] && v[1] > v[2] && v[2] > v[3], v.map(x => x.toFixed(0)).join(' > '));
  const ex = [80, 100, 120, 140].map(k => C.expectedHU('bone', k, 8, 20));
  ok('nominal bone HU falls with kVp', ex[0] > ex[1] && ex[1] > ex[2] && ex[2] > ex[3], ex.map(x => x.toFixed(0)).join(' > '));
  const dm = Math.abs(hb[80].mus - hb[140].mus), dl = Math.abs(hb[80].lung - hb[140].lung);
  ok('muscle moves less than 25 HU between 80 and 140 kV', dm < 25, dm.toFixed(1));
  ok('lung moves less than 30 HU', dl < 30, dl.toFixed(1));
  ok('bone shift >> muscle shift', (v[0] - v[3]) > 8 * dm, (v[0] - v[3]).toFixed(0) + ' vs ' + dm.toFixed(1));
  console.log('  measured HU by kV:', JSON.stringify(hb));
}
// 5. point response
{
  const pt = { shapes: [{ t: 0, m: 'water', x: 0, y: 0, a: 0.05, b: 0.05, rot: 0 }], inserts: [] };
  const s = C.project(Object.assign({}, base, { phantom: pt, noise: false, sfov: 20, ndet: 512, nproj: 720, kvp: 120 }));
  const res = {};
  for (const k of ['soft', 'shepp', 'ramlak', 'bone']) {
    const im = C.reconstruct(s, { n: 64, fov: 2, kernel: k, bhc: true });
    let bg = 0; for (let i = 0; i < 64; i++) bg += (im.hu[i] + im.hu[63 * 64 + i] + im.hu[i * 64] + im.hu[i * 64 + 63]) / 256;
    const row = [], col = []; for (let i = 0; i < 64; i++) { row.push(im.hu[32 * 64 + i] - bg); col.push(im.hu[i * 64 + 32] - bg); }
    const fw = l => { let pk = 0; for (let i = 1; i < l.length; i++) if (l[i] > l[pk]) pk = i; const hm = l[pk] / 2; let a = pk, b = pk; while (l[a - 1] > hm) a--; while (l[b + 1] > hm) b++; const xa = a - (l[a] - hm) / (l[a] - l[a - 1]), xb = b + (l[b] - hm) / (l[b] - l[b + 1]); return (xb - xa) * im.dx * 10; };
    let pk = 0; for (let i = 1; i < 64; i++) if (row[i] > row[pk]) pk = i;
    let asym = 0; for (let q = 0; q < 32; q++) asym = Math.max(asym, Math.abs(row[q] - row[63 - q]) / row[pk]);   // the point sits between pixels 31 and 32
    let asy2 = 0; for (let q = 0; q < 64; q++) asy2 = Math.max(asy2, Math.abs(row[q] - col[q]) / row[pk]);
    res[k] = { fw: fw(row), asym: asym, asy2: asy2, pk: row[pk] };
  }
  console.log('  point response', JSON.stringify(res));
  ok('point response symmetric about its centre (< 5% of peak)', Object.values(res).every(r => r.asym < 0.05), Object.values(res).map(r => r.asym.toFixed(3)).join(','));
  ok('x and y profiles agree (< 5%)', Object.values(res).every(r => r.asy2 < 0.05), Object.values(res).map(r => r.asy2.toFixed(3)).join(','));
  ok('width follows kernel: soft > shepp >= ramlak >= bone', res.soft.fw > res.shepp.fw && res.shepp.fw >= res.ramlak.fw - 0.005 && res.ramlak.fw >= res.bone.fw - 0.005 && res.soft.fw > res.bone.fw + 0.05, ['soft', 'shepp', 'ramlak', 'bone'].map(k => res[k].fw.toFixed(3)).join(' '));
}
// 6. MTF wire
{
  const s = C.project(Object.assign({}, base, { phantom: 'res', sfov: 25, ndet: 512, nproj: 720, noise: false, mas: 400 }));
  const w = k => C.wire(s, { kernel: k, bhc: true }, s.phantom.wire.x, s.phantom.wire.y, s.phantom.wire.dia);
  const ws = w('soft'), wb = w('bone');
  ok('MTF50 bone kernel > soft kernel', wb.f50 > ws.f50, wb.f50.toFixed(2) + ' vs ' + ws.f50.toFixed(2) + ' lp/cm');
  ok('wire LSF FWHM soft > bone', ws.fwhm > wb.fwhm, ws.fwhm.toFixed(2) + ' vs ' + wb.fwhm.toFixed(2) + ' mm');
}
// 7. calibration fit
{
  const f = C.predictedCurve(120, 8);
  ok('fit has 3 nodes, resid small', f && f.points.length === 3 && f.resid < 0.06, 'resid ' + f.resid.toFixed(3) + ' knee ' + f.knee.toFixed(0));
  ok('water maps to 1.00 (+-0.02)', Math.abs(C.redOf(f.points, 0) - 1) < 0.02, C.redOf(f.points, 0).toFixed(3));
  const f80 = C.predictedCurve(80, 8), f140 = C.predictedCurve(140, 8);
  ok('bone-end node HU lower at 140 than 80', f140.points[2][0] < f80.points[2][0], f80.points[2][0].toFixed(0) + ' > ' + f140.points[2][0].toFixed(0));
}
// 8. MAR, ring, truncation, dose
{
  const s = C.project(Object.assign({}, base, { phantom: 'pelvis', metal: 'two', sfov: 50, ndet: 384, nproj: 360, noise: false, kvp: 120 }));
  const a = C.reconstruct(s, { n: 192, kernel: 'shepp', bhc: true, mar: false }), b = C.reconstruct(s, { n: 192, kernel: 'shepp', bhc: true, mar: true });
  const ra = C.hu(a, 0, 0, 1.5), rb = C.hu(b, 0, 0, 1.5);
  ok('MAR brings the between-hips region closer to muscle (~50 HU)', Math.abs(rb.mean - 50) < Math.abs(ra.mean - 50), 'off ' + ra.mean.toFixed(0) + ' sd ' + ra.sd.toFixed(0) + ' / on ' + rb.mean.toFixed(0) + ' sd ' + rb.sd.toFixed(0));
  ok('MAR lowers sd between hips', rb.sd < ra.sd, ra.sd.toFixed(0) + ' -> ' + rb.sd.toFixed(0));
  const ring = C.project(Object.assign({}, base, { phantom: 'water', noise: true, mas: 800, ring: { s: 4, gain: 1.05 } })), ctl = C.project(Object.assign({}, base, { phantom: 'water', noise: true, mas: 800 }));
  const ia = C.reconstruct(ring, rec), ic = C.reconstruct(ctl, rec);
  const at = (im, r) => { let m = 0, c = 0; for (let k = 0; k < 72; k++) { const t = k * Math.PI / 36; m += C.hu(im, r * Math.cos(t), r * Math.sin(t), 0.25).mean; c++; } return m / c; };
  const dr = at(ia, 4) - at(ia, 2.5), dc = at(ic, 4) - at(ic, 2.5);
  ok('ring artefact: ring at 4 cm offset > 3 HU and > 2x the control', Math.abs(dr) > 3 && Math.abs(dr) > 2 * Math.abs(dc), dr.toFixed(1) + ' vs control ' + dc.toFixed(1));
  const tr = C.project(Object.assign({}, base, { phantom: 'pelvis', sfov: 30, noise: false })), full = C.project(Object.assign({}, base, { phantom: 'pelvis', sfov: 50, noise: false }));
  const itr = C.reconstruct(tr, rec), ifu = C.reconstruct(full, { n: 192, kernel: 'shepp', bhc: true });
  const t1 = C.hu(itr, 12, 0, 1).mean, t2 = C.hu(ifu, 12, 0, 1).mean;
  ok('truncation changes the CT numbers inside (> 20 HU)', Math.abs(t1 - t2) > 20 || Math.abs(C.hu(itr, 0, 0, 2).mean - C.hu(ifu, 0, 0, 2).mean) > 20, t1.toFixed(0) + ' vs ' + t2.toFixed(0));
  const d = [80, 100, 120, 140].map(k => C.ctdi(k, 8, 100, 'body'));
  ok('CTDI rises with kV, 7.5 mGy at 120 kV/100 mAs, linear in mAs', d[0] < d[1] && d[1] < d[2] && d[2] < d[3] && Math.abs(d[2] - 7.5) < 1e-6 && Math.abs(C.ctdi(120, 8, 200, 'body') - 15) < 1e-6, d.map(x => x.toFixed(1)).join(' '));
}
// 9. presets and page. LIMIT: how long one set-up may take in Node. Measured with every processor of the PC busy: 466 s for this whole
// file, about 20 s for each of its set-ups. With less than 1 GB of memory free as well, one set-up in two runs took more than 120 s
// (once the calibration phantom, once the thorax), so a set-up has four minutes; one that hangs still fails.
{
  const LIMIT = 240000;
  const ids = C.PRESETS.map(p => p.id);
  for (const id of ids) {
    try { app.visit('ct-' + id); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, LIMIT); }
    catch (e) { ok('preset ' + id + ' opens and scans', false, String(e)); continue; }
    const v = C.state();
    if (!v || !v.img) { ok('preset ' + id + ' opens and scans', false, 'no image after ' + LIMIT / 1000 + ' s'); continue; }
    const nanc = Array.prototype.some.call(v.img.hu, x => !isFinite(x));
    ok('preset ' + id + ' opens, scans, no NaN', !nanc && app.errors.length === 0, 'status: ' + app.text('#ct-status').slice(0, 60));
  }
  // the stage: the open topic's chart, the image, the sinogram and the two 3D views; the image is the picture shown where there is room for one
  const sw = i => app.$('#ct-pane-switch-' + i), pane = id => app.$('#ct-pane-' + id);
  ok('five pictures on the stage, in the order chart, image, sinogram, volume, room', !!sw(4) && !sw(5) && !!pane('chart') && !!pane('volume') && !!pane('room'));
  ok('the page opens on the image, and a topic with a curve shows its chart', (() => { app.visit('ct-water'); const im = app.$('#ct-image'), a = pane('chart').hidden && !im.hidden; app.click('#ct-tab-dose'); const b = !pane('chart').hidden; app.click('#ct-tab-setup'); return a && b && pane('chart').hidden && !im.hidden; })());
  await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, LIMIT);
  ok('the line profile has its panel only while the Profile tool is chosen and the stage shows another curve', (() => { const p = app.$('#ct-profile-panel'), a = p.hidden; app.click('#ct-tool-profile'); const b = p.hidden; app.click('#ct-tab-dose'); const c = !p.hidden; app.click('#ct-tool-roi'); const d = p.hidden; app.click('#ct-tab-setup'); return a && b && c && d; })());
  ok('the note of the water set-up stands on the Scanner topic only', (() => { const n = app.$('#ct-note').parentNode, a = !n.hidden; app.click('#ct-tab-cal'); const b = n.hidden; app.click('#ct-tab-setup'); return a && b && !n.hidden; })());
  // a coordinate left of or below the centre carries a true minus, and one that rounds to zero carries none
  { const st = C.state().st; app.input('#ct-roi-x', '-3'); const a = app.text('#ct-tile-mean'); ok('the region tile writes x \u22123.0 with a true minus', a.includes('x \u22123.0') && !/x -/.test(a), a.slice(0, 90)); app.input('#ct-roi-x', '0'); void st; }
  // step-through: one projection per press of Next
  app.visit('ct-step'); await app.until(() => { const v = C.state(); return v && v.job && v.job.rj && v.job.rj.stage === 'main' && /Step through/.test(app.text('#ct-status')); }, LIMIT);
  ok('step-through: Next projection is the one main button, and Scan is quiet', app.$('#ct-next').classList.contains('primary') && !app.$('#ct-scan').classList.contains('primary') && !app.$('#ct-next').hidden);
  const v0 = C.state().job.rj.view; app.click('#ct-next'); app.pump(3); const v1 = C.state().job.rj.view; app.click('#ct-next'); app.pump(3); const v2 = C.state().job.rj.view;
  ok('step-through advances one projection per press', v1 === v0 + 1 && v2 === v1 + 1, v0 + ' -> ' + v1 + ' -> ' + v2);
  app.visit('ct-edphantom'); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, LIMIT);
  app.click('#ct-tab-cal');
  app.click('#ct-cal-save');
  const sv = BL.store.get('ctcal', null);
  ok('calibration saved to BL.store ctcal', sv && sv.points && sv.points.length >= 2 && sv.kvp === 120 && sv.when, JSON.stringify(sv && sv.points));
  const fit = C.state().fit;
  const hb = C.hu(C.state().img, -11.5, 0, 0.9).mean;
  ok('measured curve returns the cortical-bone red within 0.08', fit && Math.abs(C.redOf(fit.points, hb) - C.red('bone')) < 0.08, 'HU ' + hb.toFixed(0) + ' red ' + C.redOf(fit.points, hb).toFixed(3) + ' true ' + C.red('bone').toFixed(3));
  // the day of the saved curve is the trainee's own day, not that of universal time (the test sets the zone itself)
  for (const [zone, when, day] of [['Australia/Brisbane', '2026-03-04T20:30:00.000Z', '2026-03-05'], ['America/Los_Angeles', '2026-03-05T02:30:00.000Z', '2026-03-04']]) {
    process.env.TZ = zone; const local = new Date(when);
    ok(zone + ': the test instant falls on another day in universal time', local.toISOString().slice(0, 10) !== day && local.getDate() === Number(day.slice(8)), local.toISOString() + ' is day ' + local.getDate() + ' here');
    BL.store.set('ctcal', Object.assign({}, sv, { when })); app.visit('ct-step'); app.visit('ct-edphantom'); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, LIMIT);
    app.click('#ct-tab-cal'); const line = app.text('#ct-cal-saved');
    ok(zone + ': the saved curve shows the local day', line.indexOf(day) >= 0 && line.indexOf(when.slice(0, 10)) < 0, line.slice(0, 80));
  }
  ok('no page errors', app.errors.length === 0, JSON.stringify(app.errors).slice(0, 200));
}
console.log('elapsed ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s; failures ' + fails);
process.exit(fails ? 1 : 0);
