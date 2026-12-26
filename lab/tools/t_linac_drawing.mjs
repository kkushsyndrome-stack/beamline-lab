// The linac page's two drawings on nine window sizes, from a wide screen to a phone (a real browser).   node tools/t_linac_drawing.mjs [WxH ...]
// Every word is 12 px or more (times the reader's text size) and clear of the others, every part you can press is at least 24 x 24 px and
// clear of the others, a press on a name does what its part does, no name lies on a number or across the edge of the stand, a drawing is one Tab stop with the arrow keys inside, a chosen part shows its name and first sentence in the
// window without the page or the picture moving, the treatment head of the whole machine leads to its own drawing, a part keeps the
// focus when the window or the view changes, and nothing moves while it cannot be seen or motion is reduced.
// Needs the built preview.html (node build.mjs) and Edge or Chrome; skipped without a browser. About 60 s. Prints the failures and a count.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url)), page = join(here, '..', 'preview.html');
let n = 0, fails = 0; const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + String(extra).slice(0, 300) + ')' : '')); } };
let B; try { B = await import('./browser.mjs'); if (!B.findBrowser || !B.findBrowser()) throw new Error('no browser'); } catch (e) { console.log('SKIP  no browser: ' + e.message); process.exit(0); }
const only = process.argv.slice(2).filter(a => /^\d+x\d+$/.test(a)).map(a => a.split('x').map(Number));
const SIZES = only.length ? only : [[1440, 900], [1366, 768], [1280, 800], [1200, 800], [1024, 768], [430, 932], [375, 812], [360, 740], [320, 640]];
const press = id => `(() => { const b = document.getElementById('${id}'); if (b) b.click(); return !!b; })()`;
// one drawing, when it shows. A word's box is its letters', not its line's: half the free height of the line goes at either side.
const LOOK = id => `JSON.stringify((() => { const svg = document.getElementById('${id}'), v = svg && svg.getBoundingClientRect(); if (!svg || !v.width) return { none: true };
  const ts = parseFloat(document.documentElement.getAttribute('data-text') || '100') / 100, own = svg.viewBox.baseVal, k = v.width / own.width, box = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const words = [...svg.querySelectorAll('text')].filter(t => t.textContent.trim()).map(t => { const m = t.getScreenCTM(), b = box(t), size = parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.b, m.d), slack = Math.max(0, (b.b - b.t - size * 0.95) / 2); return { s: t.textContent.trim(), size, l: b.l, r: b.r, t: b.t + slack, b: b.b - slack, loose: !t.closest('[aria-hidden="true"]') }; });
  const parts = [...svg.querySelectorAll('[role="button"]')].map(g => Object.assign({ s: g.getAttribute('aria-label') || '', stop: g.getAttribute('tabindex') === '0' }, box(g.querySelector('.zone') || g)));
  const meet = (L, x0, y0) => { const out = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], c = L[j], x = Math.min(a.r, c.r) - Math.max(a.l, c.l), y = Math.min(a.b, c.b) - Math.max(a.t, c.t); if (x > x0 && y > y0) out.push(a.s + ' / ' + c.s + ' ' + Math.round(x) + ' x ' + Math.round(y)); } return out; };
  return { role: svg.getAttribute('role'), stops: [...svg.querySelectorAll('[tabindex="0"]')].length + (svg.getAttribute('tabindex') === '0' ? 1 : 0), parts: parts.length, tiny: words.filter(w => w.size < 12 * ts - 0.05).map(w => w.s + ' ' + w.size.toFixed(1)), loose: words.filter(w => w.loose).map(w => w.s),
    small: parts.filter(p => p.r - p.l < 23.9 || p.b - p.t < 23.9).map(p => p.s + ' ' + Math.round(p.r - p.l) + ' x ' + Math.round(p.b - p.t)), over: meet(parts, 1, 1), words: meet(words, 1, 1), out: words.filter(w => w.l < v.left - 1 || w.r > v.right + 1 || w.t < v.top - 1 || w.b > v.bottom + 1).map(w => w.s), scale: Math.abs(k - 1) < 0.02 }; })())`;
// where a press on each name of a button lands, and the names that lie on a number or across the side of the stand
const NAMES = id => `JSON.stringify((() => { const svg = document.getElementById('${id}'), y = scrollY; svg.scrollIntoView({ block: 'center', behavior: 'instant' }); const box = e => e.getBoundingClientRect(), dead = [], on = [];
  const texts = [...svg.querySelectorAll('[role="button"] > text')].filter(t => t.textContent.trim()), rings = [...svg.querySelectorAll('.ring circle')].map(c => ({ b: box(c), n: c.parentNode.textContent })), stand = svg.querySelector('rect.k-case'), sb = stand && box(stand);
  for (const t of texts) { const b = box(t), own = t.closest('[role="button"]'); for (const q of [0.12, 0.5, 0.88]) { const e = document.elementFromPoint(b.left + q * b.width, b.top + b.height / 2), g = e && e.closest('.headall, [data-part]'); if (!g || (g !== own && (!g.dataset.part || g.dataset.part !== own.dataset.part))) { dead.push(t.textContent + ' at ' + q); break; } } }
  for (const t of svg.querySelectorAll('text')) { if (t.closest('.ring') || !t.textContent.trim()) continue; const b = box(t), cy = (b.top + b.bottom) / 2, half = parseFloat(getComputedStyle(t).fontSize) * 0.36;
    for (const r of rings) { const cx = (r.b.left + r.b.right) / 2, ry = (r.b.top + r.b.bottom) / 2, rad = r.b.width / 2 - 1, dx = Math.max(b.left - cx, 0, cx - b.right), dy = Math.max(cy - half - ry, 0, ry - cy - half); if (Math.hypot(dx, dy) < rad) on.push(t.textContent + ' on number ' + r.n); }
    if (sb) for (const x of [sb.left, sb.right]) if (b.left < x - 2 && b.right > x + 2 && cy > sb.top && cy < sb.bottom) on.push(t.textContent + ' across the side of the stand'); }
  const lost = document.getElementById('view').dataset.tier === 'compact' ? [...svg.querySelectorAll('.ring.of-head')].filter(g => { const b = box(g), e = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return !e || e.closest('.ring'); }).length : 0;
  scrollTo(0, y); return { n: texts.length, dead, on, lost }; })())`;
const key = async (S, k, code, vk, text) => { for (const type of ['keyDown', 'keyUp']) await S.send('Input.dispatchKeyEvent', { type, key: k, code: code || k, windowsVirtualKeyCode: vk, text: type === 'keyDown' ? text : undefined }); };
const FRAMES = `(async () => { const raf = window.requestAnimationFrame; let c = 0; window.requestAnimationFrame = f => { c++; return raf.call(window, f); }; await new Promise(r => setTimeout(r, 700)); window.requestAnimationFrame = raf; return c; })()`;
for (const [w, h] of SIZES) {
  const S = await B.launch({ width: w, height: h, dpr: 1 }), at = w + 'x' + h + ' ';
  // These checks observe animation; do not inherit the desktop's reduced-motion preference.
  await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  const fresh = async (route, set) => { await S.open(page, 'about'); await S.eval(`(() => { BL.store.set('role', 'romp'); BL.store.set('tour', { done: true }); BL.store.set('linac', ${JSON.stringify(set || {})}); BL.store.flush(); return true; })()`); await S.open(page, route); await S.wait(500); };
  const toPane = async i => { await S.eval(`(() => { const b = document.getElementById('linac-pane-switch-${i}'), p = document.getElementById('linac-pane-switch'); if (b && p && p.offsetParent) b.click(); else if (p && p.set && !p.hidden) p.set('${i}', true); return true; })()`); await S.wait(150); };
  const audit = async (k, big) => {
    for (const mode of ['x', 'fff', 'e']) {
      await S.eval(press(mode === 'e' ? 'linac-mode-e' : 'linac-mode-x')); if (mode !== 'e') await S.eval(press(mode === 'fff' ? 'linac-fff-out' : 'linac-fff-in')); await S.wait(150);
      for (const f of ['machine', 'section', 'exploded']) {
        await toPane(f === 'machine' ? 0 : 1); if (f !== 'machine') { await S.eval(press('linac-head-view-' + f)); await S.wait(150); }
        const r = JSON.parse(await S.eval(LOOK(f === 'machine' ? 'linac-machine' : 'linac-head'))), m = at + k + (mode === 'x' ? 'X-rays, ' : mode === 'fff' ? 'filter out, ' : 'electrons, ') + (f === 'machine' ? 'whole machine: ' : 'head, ' + f + ': ');
        if (r.none) { ok(false, m + 'the drawing shows'); continue; }
        ok(!r.tiny.length && r.scale, m + 'every word is 12 px or more at the text size chosen', r.tiny.join(', '));
        ok(!r.words.length && !r.out.length, m + 'no two words meet and none leaves the drawing', r.words.join('; ') + ' | ' + r.out.join(', '));
        ok(r.parts >= 7 && !r.small.length && !r.over.length, m + 'every part you can press is 24 x 24 px or more and clear of the others', r.parts + ' parts; ' + r.small.join(', ') + ' | ' + r.over.join('; '));
        ok(r.role === 'group' && r.stops === 1 && !r.loose.length, m + 'one Tab stop, and no word read out loose', r.role + ' ' + r.stops + ' ' + r.loose.join(', '));
        const q = JSON.parse(await S.eval(NAMES(f === 'machine' ? 'linac-machine' : 'linac-head')));
        ok(!q.dead.length && !q.lost, m + 'a press on a name does what its part does', q.dead.join(', ') + ' ' + q.lost); ok(!q.on.length, m + 'no word lies on a number or across the side of the stand', q.on.join(', '));
      }
    }
  };
  try {
    await fresh('linac');
    ok(await S.eval("(() => { const p = document.getElementById('linac-pane-machine'); return !!p && !p.hidden && p.getBoundingClientRect().height > 100; })()"), at + 'the page opens on the whole machine, which holds the part that is chosen');
    ok(await S.eval("(() => { const b = document.querySelector('.linac-now-one.is-now'); return /Stage 4 of 10: Acceleration/.test(b.textContent) && [...document.querySelectorAll('.linac-step')].every(e => e.getBoundingClientRect().width >= 36 && e.getBoundingClientRect().height >= 27.5); })()"), at + 'the words name the stage, and every step of the bar is 36 px wide or more');
    if (w >= 1360 && h >= 860) ok(await S.eval("[...document.querySelectorAll('.linac-step .s')].every(e => e.offsetWidth > 0 && e.scrollWidth <= e.parentNode.clientWidth)"), at + 'the bar shows the names of the stages');
    if (w < 600) await toPane(1);
    if (w < 600) ok(await S.eval("document.getElementById('linac-head-view-exploded').getAttribute('aria-pressed') === 'true' || document.getElementById('linac-head-view-exploded').getAttribute('aria-checked') === 'true'"), at + 'a phone opens the head taken apart');
    await audit('');
    ok(await S.eval('document.documentElement.scrollWidth <= innerWidth + 1'), at + 'the page does not scroll sideways');
    // a chosen part: its name and first sentence in the window; the page and the pictures stay where they are
    for (const mode of ['x', 'e']) {
      await fresh('linac', { mode });
      const J = JSON.parse(await S.eval(`(async () => { const sm = innerHeight < 760, wait = ms => new Promise(r => setTimeout(r, ms)), out = [], body = document.getElementById('linac-stage-body'), size = () => { const b = body.getBoundingClientRect(); return [Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)].join(); };
        const bar = document.getElementById('linac-flow').getBoundingClientRect(); if (bar.bottom > innerHeight) scrollTo(0, Math.ceil(body.getBoundingClientRect().bottom - innerHeight)); await wait(60); const y0 = scrollY, s0 = size();
        for (let i = 0; i < 10; i++) { document.getElementById('linac-stage-' + i).click(); await wait(sm ? 500 : 90); const a = document.querySelector('.linac-now-one.is-now'), r = a.getBoundingClientRect(), sw = document.getElementById('linac-pane-switch'), top = (document.querySelector('.wb-toolbar') || body).getBoundingClientRect();
          const mid = document.elementFromPoint(r.left + 20, r.top + 8), low = document.elementFromPoint(r.left + 20, r.bottom - 8); out.push({ i, y: scrollY - y0, same: size() === s0, seen: r.top >= 0 && r.bottom <= innerHeight + 0.5 && a.contains(mid) && !!low && !!low.closest('.linac-now'), sel: [...document.querySelectorAll('.linac-fig .part.sel')].some(e => e.getBoundingClientRect().width > 0), r: Math.round(r.top) + '-' + Math.round(r.bottom), start: y0 }); }
        return JSON.stringify(out); })()`));
      const k = at + (mode === 'e' ? 'electrons, ' : 'X-rays, '), bad = f => J.filter(f).map(q => 'stage ' + (q.i + 1) + ' at ' + q.r + ', page ' + q.y + ', from ' + q.start).join('; ');
      ok(J.every(q => q.seen), k + 'each stage shows its name and first sentence in the window', bad(q => !q.seen));
      // on the shorter phones the page comes up once, by what the words need and no more
      ok(J.every(q => (h < 760 ? q.y >= 0 && q.y <= 150 && q.y === J[0].y : q.y === 0) && q.same), k + 'choosing moves neither the page nor the picture', bad(q => q.y !== 0 || !q.same));
      ok(J.every(q => q.sel), k + 'each stage lights its part in a drawing that shows', bad(q => !q.sel));
      if (w >= 600) ok(J[0].start === 0, k + 'without scrolling first', J[0].start);
    }
    // the whole machine by keyboard: the arrow keys move and choose nothing; Enter on the treatment head goes to its own drawing
    await fresh('linac'); await toPane(0);
    await S.eval(`(() => { document.querySelector('#linac-machine [tabindex="0"]').focus({ preventScroll: true }); return true; })()`);
    const was = await S.eval("document.activeElement.getAttribute('data-part')"); await key(S, 'ArrowRight', 'ArrowRight', 39);
    const mv = JSON.parse(await S.eval(`JSON.stringify({ at: document.activeElement.getAttribute('aria-label'), part: document.activeElement.getAttribute('data-part'), stops: document.querySelectorAll('#linac-machine [tabindex="0"]').length, name: document.getElementById('linac-part-name').textContent })`));
    ok(was === 'guide' && mv.part !== was && mv.stops === 1 && /Accelerating/.test(mv.name), at + 'an arrow key moves to the next part and chooses nothing', was + ' ' + JSON.stringify(mv));
    await S.eval("(() => { document.querySelector('#linac-machine .headall').focus({ preventScroll: true }); return true; })()"); await key(S, 'Enter', 'Enter', 13, '\r'); await S.wait(700);
    const r = JSON.parse(await S.eval(`JSON.stringify((() => { const a = document.activeElement, b = a.getBoundingClientRect(); return { inside: document.getElementById('linac-head').contains(a), part: a.getAttribute('data-part'), seen: b.height > 0 && b.top >= 0 && b.bottom <= innerHeight, name: document.getElementById('linac-part-name').textContent }; })())`));
    ok(r.inside && r.part === 'target' && r.seen && /target/i.test(r.name), at + 'Enter on the treatment head goes to the target in its own drawing', JSON.stringify(r));
    // the part with the focus keeps it when the view or the window changes
    await S.eval("(() => { document.querySelector('#linac-head [role=\"button\"][data-part=\"jaws\"]').focus({ preventScroll: true }); BL.ui; return true; })()");
    if (w === 1024) for (const to of [820, 1400, 420, 1024]) { await S.send('Emulation.setDeviceMetricsOverride', { width: to, height: h, deviceScaleFactor: 1, mobile: false }); await S.wait(600);
      const q = JSON.parse(await S.eval("JSON.stringify({ part: document.activeElement.getAttribute('data-part'), shown: document.activeElement.getBoundingClientRect().width > 0 })")); ok(q.part === 'jaws' && q.shown, at + 'then ' + to + ' px: the focus stays on its part', JSON.stringify(q)); }
    // nothing moves out of sight, in the other drawing, or when motion is reduced
    await toPane(0); await S.eval('scrollTo(0, 0)'); await S.wait(500);
    const run = await S.eval(FRAMES); ok(run > 10, at + 'the electrons move while the machine shows', run);
    if (await S.eval("(() => { const p = document.getElementById('linac-pane-switch'); return !!p && !!p.offsetParent; })()")) { await toPane(1); await S.wait(300); const q = await S.eval(FRAMES); ok(q === 0, at + 'no frame is asked for while the head shows', q); await toPane(0); }
    await S.eval('scrollTo(0, document.documentElement.scrollHeight)'); await S.wait(500); if (await S.eval("document.getElementById('linac-machine').getBoundingClientRect().bottom < 0")) { const q = await S.eval(FRAMES); ok(q === 0, at + 'no frame is asked for while the drawing is out of the window', q); }
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await S.eval('scrollTo(0, 0)'); await S.wait(600); { const q = await S.eval(FRAMES); ok(q === 0, at + 'no frame is asked for with reduced motion', q); }
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await S.wait(200);
    { const q = JSON.parse(await S.eval("JSON.stringify([...document.querySelectorAll('.linac-step')].slice(3, 5).concat(document.querySelector('.linac-step[aria-pressed=true]')).map(e => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderTopStyle, c.backgroundColor, e.getAttribute('aria-pressed')]; }))")), off = q.find(x => x[3] !== 'true'), on = q[q.length - 1]; ok(q.every(x => x[0] === '1px' && x[1] === 'solid') && on[2] !== off[2], at + 'in a contrast theme every step has an edge and the chosen one its own ground', JSON.stringify(q)); }
    await S.send('Emulation.setEmulatedMedia', { features: [] });
    // the same drawings with the largest words
    if ([1440, 1024, 375, 320].includes(w)) { await S.eval("(() => { document.documentElement.setAttribute('data-text', '150'); return true; })()"); await S.wait(500); await audit('text 150 %, '); ok(await S.eval('document.documentElement.scrollWidth <= innerWidth + 1'), at + 'text 150 %: the page does not scroll sideways'); }
    const err = await S.errors(); ok(!err.length, at + 'no script error', JSON.stringify(err).slice(0, 200));
  } finally { await S.close(); }
}
console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0);
