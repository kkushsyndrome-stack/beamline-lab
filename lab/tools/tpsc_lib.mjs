// shared helpers for the tpscalc tests and experiments
import { boot } from './dom.mjs';
export function load() {
  const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
  const mine = app.errors.filter(e => /tps_calc|a_beams/.test(e.file));
  if (mine.length) { console.log(mine); process.exit(1); }
  if (app.errors.length) console.log('(note: ' + app.errors.map(e => e.file).join(', ') + ' did not load: other people are editing)');
  return app.BL;
}
// phantom: surface at y = ys (cm), size 40 x 30 cm at h; slabs: [{y0, y1 (cm below surface), rho}], discs: [{x, y (depth), r, rho}]
export function phantom(h, slabs, discs, o) {
  o = o || {};
  const nx = Math.round((o.W || 40) / h), ny = Math.round((o.H || 30) / h), ys = o.ys || 5, rho = new Float32Array(nx * ny).fill(0.001);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const x = (ix + 0.5) * h, y = (iy + 0.5) * h - ys;
    if (y < 0 || y > (o.D || 24)) continue;
    let r = 1;
    for (const s of slabs || []) if (y >= s.y0 && y < s.y1) r = s.rho;
    for (const d of discs || []) if (Math.hypot(x - (o.W || 40) / 2 - (d.dx || 0), y - d.y) < d.r) r = d.rho;
    rho[iy * nx + ix] = r;
  }
  return { nx, ny, h, rho, ys, W: o.W || 40 };
}
export function job(g, algo, o) {
  o = o || {};
  const ssd = o.ssd || 100, sad = 100;
  return { grid: { nx: g.nx, ny: g.ny, h: g.h, rho: g.rho }, algo, settings: o.settings || null,
    beams: [{ beam: o.beam || 'x6', gantry: 0, iso: [g.W / 2, g.ys + (sad - ssd) + (o.isoDepth || 0)], width: o.width || 3, mu: o.mu || 100, offset: o.offset || 0 }] };
}
// value along the axis at depth y (cm below the surface), averaged over |x| < hw
export function axisAt(g, dose, depth, hw) {
  const iy = Math.round((depth + g.ys) / g.h - 0.5); let s = 0, c = 0;
  for (let ix = 0; ix < g.nx; ix++) if (Math.abs((ix + 0.5) * g.h - g.W / 2) <= (hw || 0.25)) { s += dose[iy * g.nx + ix]; c++; }
  return s / c;
}
export function rowOf(g, dose, depth) { const iy = Math.round((depth + g.ys) / g.h - 0.5), o = []; for (let ix = 0; ix < g.nx; ix++) o.push([(ix + 0.5) * g.h - g.W / 2, dose[iy * g.nx + ix]]); return o; }
export function pen(row) {            // 20 to 80 % penumbra (cm) of a profile, right edge, relative to the central value
  const c = row[row.length >> 1][1]; let x80 = NaN, x20 = NaN;
  for (let i = row.length >> 1; i < row.length - 1; i++) { const a = row[i][1] / c, b = row[i + 1][1] / c; if (isNaN(x80) && a >= 0.8 && b < 0.8) x80 = row[i][0] + (a - 0.8) / (a - b) * (row[i + 1][0] - row[i][0]); if (isNaN(x20) && a >= 0.2 && b < 0.2) x20 = row[i][0] + (a - 0.2) / (a - b) * (row[i + 1][0] - row[i][0]); }
  return x20 - x80;
}
