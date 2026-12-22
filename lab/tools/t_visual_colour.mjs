// Browser check that presentation effects never change data: in the replay, the core of a recorded track shows the
// species colour exactly in Scientific, Educational and Cinematic (glow) modes, on WebGL 2 and on the Canvas 2D fallback.
// Skips with a note when no Edge or Chrome is found. Run from lab: node tools/t_visual_colour.mjs
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
let n = 0, fails = 0;
const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + extra + ')' : '')); } };
let B;
try { B = await import('./browser.mjs'); } catch (e) { console.log('skip  the replay colour check: tools/browser.mjs is not usable (' + e.message + ')'); process.exit(0); }
if (!B.findBrowser()) { console.log('skip  the replay colour check: no Edge or Chrome found'); process.exit(0); }
const page = join(here, '..', 'beamline-lab.html');
if (!existsSync(page)) { console.log('FAIL  build the page first (node build.mjs)'); process.exit(1); }
const S = await B.launch({ width: 1280, height: 900, dpr: 1 });
try {
  for (const q of ['', '?nogl']) {
    const label = q ? 'the Canvas 2D fallback' : 'the default path';
    await S.open(page + q, 'bench-orbits');
    await S.waitFor('!!(window.BL && BL.started && BL.bench && BL.bench.scene && BL.bench.scene.id === "orbits" && BL.bench.sk && BL.bench.sk.w)', 30000);
    await S.eval(`(() => { const b = BL.bench; b.show.live = false; cancelAnimationFrame(b.raf); b.clearTallies(); BL.B.seed(9);
      const W = b.W; for (let i = 0; i < 8; i += 2) { W.trace = b.addSeg; BL.B.run(W, b.beams, 2); W.trace = null; }
      b.tick(performance.now() + 300); document.getElementById('bench-replay').click(); })()`);
    await S.waitFor('!!(document.querySelector("#ve-replay[open]") && document.getElementById("ve-backend") && document.getElementById("ve-backend").textContent)', 15000);
    const backend = await S.eval('document.getElementById("ve-backend").textContent');
    ok(backend === (q ? 'Canvas 2D' : 'WebGL 2') || (!q && backend === 'Canvas 2D'), label + ': backend ' + backend);
    // Electron-only (solid lines), whole grid, then read the colour at the middle of the longest segment in each mode.
    const result = await S.eval(`(() => {
      const el = id => document.getElementById('ve-' + id), s = BL.visual.active, out = {};
      el('q0').click(); el('full').click();
      const want = BL.visualPlane.colours[0];
      const stage = el('stage'), view = BL.visual.projection(stage.clientWidth, stage.clientHeight, [0, 0, BL.bench.W.nx * BL.bench.W.h, BL.bench.W.ny * BL.bench.W.h]);
      let best = -1, len = 0;
      for (let i = 0; i < s.data.length; i += 5) { const l = Math.hypot(view.x(s.data[i+3]) - view.x(s.data[i+1]), view.y(s.data[i+4]) - view.y(s.data[i+2])); if (l > len) { len = l; best = i; } }
      out.len = len; out.want = want;
      for (const mode of ['scientific', 'educational', 'cinematic']) {
        el(mode).click();
        el('scrub').value = String(s.data.length / 5); el('scrub').dispatchEvent(new Event('input'));
        const c = s.options && !el('lines').hidden ? el('lines') : el('fallback');
        const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
        const g = t.getContext('2d'); g.drawImage(c, 0, 0);
        const sx = c.width / view.width, sy = c.height / view.height;
        const mx = (view.x(s.data[best+1]) + view.x(s.data[best+3])) / 2 * sx, my = (view.y(s.data[best+2]) + view.y(s.data[best+4])) / 2 * sy;
        const d = g.getImageData(Math.round(mx), Math.round(my), 1, 1).data;
        out[mode] = [d[0], d[1], d[2], d[3]];
      }
      return out;
    })()`);
    const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    ok(result.len >= 2, label + ': a track long enough to sample (' + result.len.toFixed(1) + ' px)');
    for (const mode of ['scientific', 'educational', 'cinematic']) {
      const got = result[mode], want = hex(result.want), d = Math.max(...[0, 1, 2].map(i => Math.abs(got[i] - want[i])));
      ok(got[3] === 255 && d <= 3, label + ', ' + mode + ': the track core shows the species colour within 3/255 (got ' + got.join(',') + ', want ' + want.join(',') + ')');
    }
    const errs = S.errors();
    ok(errs.length === 0, label + ': no errors', errs.join(' | '));
  }
} finally { await S.close(); }
// A 320 px wide screen: the viewer does not overflow sideways and every visible control is at least 30 px high.
const N = await B.launch({ width: 320, height: 640, dpr: 1 });
try {
  await N.open(page, 'bench-orbits');
  await N.waitFor('!!(window.BL && BL.started && BL.bench && BL.bench.scene && BL.bench.scene.id === "orbits" && BL.bench.sk && BL.bench.sk.w)', 30000);
  const r = await N.eval(`(async () => { const b = BL.bench; b.show.live = false; cancelAnimationFrame(b.raf); b.clearTallies(); BL.B.seed(9);
    const W = b.W; for (let i = 0; i < 8; i += 2) { W.trace = b.addSeg; BL.B.run(W, b.beams, 2); W.trace = null; }
    b.tick(performance.now() + 300); document.getElementById('bench-replay').click(); await new Promise(r => setTimeout(r, 800));
    const body = document.querySelector('#ve-replay .ui-modal-body');
    const small = [...document.querySelectorAll('#ve-replay button,#ve-replay select')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 30).map(e => e.id);
    return { over: body.scrollWidth - body.clientWidth, small }; })()`);
  ok(r.over <= 1, '320 px: the viewer does not overflow sideways (' + r.over + ' px)');
  ok(r.small.length === 0, '320 px: every visible control is at least 30 px high', r.small.join(','));
} finally { await N.close(); }
console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed');
process.exit(fails ? 1 : 0);
