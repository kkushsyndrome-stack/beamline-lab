// Browser check that presentation effects never change data: in the replay, the core of a recorded track shows the
// species colour exactly in Scientific, Educational and Cinematic (glow) modes, on WebGL 2 and on the Canvas 2D fallback.
// Skips with a note when no Edge or Chrome is found. Run from lab: node tools/t_visual_colour.mjs
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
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
  // The colours the bench itself draws its tracks in (bench.js, QCOL), keyed by species q = 0 photon, -1 electron, 1 positron, 2 proton.
  const qcol = JSON.parse(/const QCOL = (\{[^}]*\})/.exec(readFileSync(join(here, '..', 'src', 'bench.js'), 'utf8'))[1].replace(/'/g, '"'));
  for (const q of ['', '?nogl']) {
    const label = q ? 'the Canvas 2D fallback' : 'the default path';
    await S.open(page + q, 'bench-shower');
    await S.waitFor('!!(window.BL && BL.started && BL.bench && BL.bench.scene && BL.bench.scene.id === "shower" && BL.bench.sk && BL.bench.sk.w)', 30000);
    await S.eval(`(() => { const b = BL.bench; b.show.live = false; cancelAnimationFrame(b.raf); b.clearTallies(); BL.B.seed(9);
      const W = b.W; for (let i = 0; i < 24; i += 2) { W.trace = b.addSeg; BL.B.run(W, b.beams, 2); W.trace = null; }
      b.tick(performance.now() + 300); document.getElementById('bench-replay').click(); })()`);
    await S.waitFor('!!(document.querySelector("#ve-replay[open]") && document.getElementById("ve-backend") && document.getElementById("ve-backend").textContent)', 15000);
    const backend = await S.eval('document.getElementById("ve-backend").textContent');
    ok(backend === (q ? 'Canvas 2D' : 'WebGL 2'), label + ': backend ' + backend);
    // For every species: show only that species (the lines canvas then holds nothing else), and in each mode read the
    // best-covered pixel of the canvas. Its colour, un-premultiplied by the read, must be the bench colour of that species.
    const result = await S.eval(`(async () => {
      const settle = () => new Promise(r => setTimeout(r, 150)); // the stage can change size when the panel does; its observer redraws
      await settle();
      const el = id => document.getElementById('ve-' + id), s = BL.visual.active, out = {};
      for (let i = 0; i < 4; i++) {
        // the first history that holds this species with at least one step of non-zero length
        let found = false;
        for (const o of Array.from(el('history').options)) {
          el('history').value = o.value; el('history').dispatchEvent(new Event('change'));
          if (!s.current.counts[i]) continue;
          el('q' + i).getAttribute('aria-pressed') === 'true' || el('q' + i).click();
          for (let k = 0; k < s.data.length && !found; k += 5) found = s.data[k+1] !== s.data[k+3] || s.data[k+2] !== s.data[k+4];
          if (found) break;
        }
        if (!found) continue;
        const r = {};
        for (const mode of ['scientific', 'educational', 'cinematic']) {
          await settle(); // layout first; then draw and read in one task, as a WebGL canvas keeps its picture only until it is shown
          el(mode).click();
          el('scrub').value = String(s.data.length / 5); el('scrub').dispatchEvent(new Event('input'));
          const c = !el('lines').hidden ? el('lines') : el('fallback');
          const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
          const g = t.getContext('2d'); g.drawImage(c, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height).data;
          let k = 3; for (let j = 7; j < d.length; j += 4) if (d[j] > d[k]) k = j;
          r[mode] = [d[k-3], d[k-2], d[k-1], d[k]];
        }
        out[i - 1] = r;
      }
      return out;
    })()`);
    const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    ok(Object.keys(result).length >= 3, label + ': at least three species were sampled (' + Object.keys(result).join(', ') + ')');
    for (const sp of Object.keys(result)) {
      for (const mode of ['scientific', 'educational', 'cinematic']) {
        const got = result[sp][mode], want = hex(qcol[sp]), d = Math.max(...[0, 1, 2].map(i => Math.abs(got[i] - want[i])));
        ok(got[3] >= 200 && d <= 4, label + ', species ' + sp + ', ' + mode + ': the track core shows the bench colour ' + qcol[sp] + ' within 4/255 at good coverage (got ' + got.join(',') + ')');
      }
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
