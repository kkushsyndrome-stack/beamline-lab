// The linac page's two drawings, on a wide window, a narrow one and a phone (a real browser).   node tools/t_linac_drawing.mjs
// Every word is readable (11 px or more), every part that takes the keyboard is at least 24 x 24 px and lies clear of the others,
// the chosen part is in view, and the treatment head of the overview leads to the larger drawing under it.
// Needs the built preview.html (node build.mjs) and Edge or Chrome; skipped without a browser. About 25 s. Prints the failures and a count.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url)), page = join(here, '..', 'preview.html');
let n = 0, fails = 0; const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + String(extra).slice(0, 300) + ')' : '')); } };
let B; try { B = await import('./browser.mjs'); if (!B.findBrowser || !B.findBrowser()) throw new Error('no browser'); } catch (e) { console.log('SKIP  no browser: ' + e.message); process.exit(0); }
const LOOK = `JSON.stringify(['linac-fig1', 'linac-fig2'].map(id => { const f = document.getElementById(id), svg = f && f.querySelector('svg'); if (!svg) return { id: id, none: true };
  const words = [...svg.querySelectorAll('text')].filter(t => t.textContent.trim()).map(t => { const m = t.getScreenCTM(); return [t.textContent.trim(), parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.b, m.d)]; });
  const stops = [...svg.querySelectorAll('[tabindex="0"]')].map(g => { const b = g.getBoundingClientRect(); return { name: g.getAttribute('aria-label') || '', w: b.width, h: b.height, l: b.left, t: b.top, r: b.right, b: b.bottom }; });
  const over = []; for (let i = 0; i < stops.length; i++) for (let j = i + 1; j < stops.length; j++) { const a = stops[i], c = stops[j], x = Math.min(a.r, c.r) - Math.max(a.l, c.l), y = Math.min(a.b, c.b) - Math.max(a.t, c.t); if (x > 2 && y > 2) over.push(a.name + ' and ' + c.name + ' by ' + Math.round(x) + ' x ' + Math.round(y)); }
  return { id: id, role: svg.getAttribute('role'), tiny: words.filter(w => w[1] < 10.99).map(w => w[0] + ' ' + w[1].toFixed(1)), stops: stops.length, small: stops.filter(s => s.w < 23.5 || s.h < 23.5).map(s => s.name + ' ' + Math.round(s.w) + ' x ' + Math.round(s.h)), over: over }; }))`;
const IN = id => `(() => { const g = document.querySelector('#linac-fig1 [tabindex="0"][data-part="${id}"]'), s = g && g.closest('.linac-scroll, .linac-fig'); if (!g) return 'no such part'; const a = g.getBoundingClientRect(), b = s.getBoundingClientRect(); return a.left >= b.left - 2 && a.right <= b.right + 2 ? 'in view' : 'from ' + Math.round(a.left - b.left) + ' to ' + Math.round(a.right - b.left) + ' of ' + Math.round(b.width); })()`;
for (const [w, h] of [[1440, 900], [1366, 768], [1280, 800], [1024, 768], [375, 812], [360, 740], [320, 640]]) {
  const S = await B.launch({ width: w, height: h, dpr: 1 }), at = w + ' px: ';
  try {
    await S.open(page, 'about'); await S.eval("(() => { BL.store.set('role', 'romp'); BL.store.set('tour', { done: true }); BL.store.flush(); return true; })()");
    for (const mode of ['x', 'e']) {
      await S.open(page, 'linac'); await S.wait(500); if (mode === 'e') { await S.eval("(() => { document.getElementById('linac-mode-e').click(); return true; })()"); await S.wait(300); }
      const figs = JSON.parse(await S.eval(LOOK)), k = at + (mode === 'x' ? 'X-rays, ' : 'electrons, ');
      for (const f of figs) { const d = f.id === 'linac-fig1' ? 'overview: ' : 'treatment head: ';
        ok(!f.none && !f.tiny.length, k + d + 'every word is 11 px or more', f.none ? 'no drawing' : f.tiny.length + ' too small: ' + f.tiny.slice(0, 4).join(', '));
        ok(!f.none && f.stops >= 7 && !f.small.length, k + d + 'every part that takes the keyboard is 24 x 24 px or more', f.stops + ' parts, ' + f.small.join(', '));
        ok(!f.none && !f.over.length, k + d + 'no two of them overlap', f.over && f.over.join('; '));
        ok(f.role === 'group', k + d + 'the drawing is a group, so that its buttons are read out', f.role); }
    }
    // words: no two overlap (their boxes hold 2 px of air above and below the letters) in the larger drawing, in both modes and both head views
    for (const mode of ['x', 'e']) for (const view of ['section', 'exploded']) {
      await S.eval(`(() => { document.getElementById('linac-mode-${mode}').click(); document.getElementById('linac-head-view-${view}').click(); return true; })()`); await S.wait(200);
      const hit = await S.eval(`(() => { const t = [...document.querySelectorAll('#linac-fig2 text')].map(e => [e.textContent, e.getBoundingClientRect(), e.parentNode]), out = []; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = t[i][1], b = t[j][1], sameRow = t[i][2] === t[j][2] && t[i][2].classList.contains('part'); const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 1 && y > (sameRow ? 4 : 2)) out.push(t[i][0] + ' / ' + t[j][0] + ' ' + Math.round(x) + ' x ' + Math.round(y)); } const v = document.querySelector('#linac-fig2 svg').getBoundingClientRect(); for (const [w, b] of t) if (b.right > v.right + 1 || b.left < v.left - 1) out.push(w + ' leaves the drawing'); return out.join('; '); })()`);
      ok(!hit, at + mode + ', ' + view + ': no two words of the larger drawing overlap', hit); }
    await S.eval("(() => { document.getElementById('linac-head-view-section').click(); document.getElementById('linac-mode-x').click(); return true; })()");
    if (w >= 1280) ok(await S.eval("(() => { const s = document.querySelector('#linac-fig1 .linac-scroll'); return s.scrollWidth <= s.clientWidth + 1; })()"), at + 'the overview does not scroll sideways on a laptop');
    ok(await S.eval('document.documentElement.scrollWidth <= innerWidth + 1'), at + 'the page itself does not scroll sideways');
    await S.open(page, 'linac'); await S.wait(500);
    for (const [stage, part] of [[0, 'modulator'], [4, 'bend'], [3, 'guide'], [9, 'patient']]) { await S.eval(`(() => { document.getElementById('linac-stage-${stage}').click(); return true; })()`); await S.wait(120); const v = await S.eval(IN(part)); ok(v === 'in view', at + 'stage ' + (stage + 1) + ' on the bar brings its part into view', v); }
    // the treatment head of the overview, by keyboard
    await S.eval("(() => { document.getElementById('linac-low-pulses') && document.getElementById('linac-low-pulses').click(); const g = document.querySelector('#linac-fig1 .headall'); if (g) g.focus(); return true; })()");
    for (const type of ['keyDown', 'keyUp']) await S.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
    await S.wait(900);
    const r = JSON.parse(await S.eval(`JSON.stringify((() => { const a = document.activeElement, f = document.getElementById('linac-fig2'), b = a.getBoundingClientRect(); return { inside: !!(f && f.contains(a)), part: a.getAttribute && a.getAttribute('data-part'), seen: b.top >= 0 && b.bottom <= innerHeight, name: (document.getElementById('linac-part-name') || {}).textContent }; })())`));
    ok(r.inside && r.part === 'target' && r.seen && /target/i.test(r.name), at + 'Enter on the treatment head goes to the target in the larger drawing', JSON.stringify(r));
    // a window made wider or narrower keeps the focus on the part, and redraws only when the form changes
    if (w === 1024) for (const to of [820, 1400, 420]) { await S.eval("(() => { window.__svg = document.querySelector('#linac-fig2 svg'); document.querySelector('#linac-fig2 .part[data-part=\"jaws\"]').focus({ preventScroll: true }); return true; })()");
      await S.send('Emulation.setDeviceMetricsOverride', { width: to, height: h, deviceScaleFactor: 1, mobile: false }); await S.wait(500);
      const q = JSON.parse(await S.eval("JSON.stringify({ part: document.activeElement.getAttribute('data-part'), same: window.__svg === document.querySelector('#linac-fig2 svg') })"));
      ok(q.part === 'jaws' && q.same === (to >= 600), at + 'then ' + to + ': the focus stays on its part', JSON.stringify(q)); }
    const err = await S.errors(); ok(!err.length, at + 'no script error', JSON.stringify(err).slice(0, 200));
  } finally { await S.close(); }
}
console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0);
