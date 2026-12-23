// Page changes (BL.swapView): node tools/t_calm2_swap.mjs
// The animated page change must call its function exactly once per change, whatever the browser does; never run two
// changes at once; stay off under reduced motion, in a hidden document and on the first page; animate every other change the
// same way, also after a slow build (v4: the "previous build was slow" rule is gone); measure the build time; and keep the
// view's work inside the callback. The browser's startViewTransition is replaced by stand-ins. The CSS half: the old page
// fades out in --t-press and the new one in over --t-mid after it, never overlapped.
import { boot } from './dom.mjs';
const app = boot({ mods: [], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, doc = app.document, root = doc.documentElement;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + info : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let j = 0; j < 12 && !root.classList.contains('vt-page'); j++) await sleep(5); for (let j = 0; j < 100 && root.classList.contains('vt-page'); j++) await sleep(10); };     // until the stand-in has finished (a loaded PC is slow to run its 5 ms timer)

// three small pages: one counts its builds, one is slow on request
const built = { a: 0, b: 0 }; let slowMs = 0;
BL.views.swapa = { title: 'Swap A', enter(el) { built.a++; el.appendChild(BL.h('h1', { text: 'Swap A' })); } };
BL.views.swapb = { title: 'Swap B', enter(el) { built.b++; if (slowMs) { const t = performance.now(); while (performance.now() - t < slowMs) { /* a page that takes its time to build */ } } el.appendChild(BL.h('h1', { text: 'Swap B' })); } };
const go = h => { window.location.hash = h; };

// ---- the stand-in transition: runs the callback a microtask later, like the browser (after the old page is captured)
let started = 0, skipped = 0, pending = [];
function install(mode) {
  doc.startViewTransition = cb => {
    started++;
    let done, fin; const finished = new Promise(r => { fin = r; });
    let rej; const ready = new Promise((_, r) => { rej = r; });
    // like Chrome: skipping a transition whose callback has not run yet still calls the callback (a moment later)
    const vt = { finished, ready, updateCallbackDone: Promise.resolve(), skipTransition() { skipped++; if (mode === 'chrome' && !vt.called) Promise.resolve().then(() => { if (!vt.called) { vt.called = true; cb(); } }); if (!vt.ended) { vt.ended = true; rej(new Error('skipped')); fin(); } } };
    if (mode === 'chrome') { Promise.resolve().then(() => Promise.resolve()).then(() => { if (!vt.called) { vt.called = true; cb(); } setTimeout(() => { if (!vt.ended) { vt.ended = true; fin(); } }, 5); }); return vt; }
    if (mode === 'throws') throw new Error('not allowed now');
    if (mode === 'never') return vt;                                        // the callback is never called by the browser
    if (mode === 'manual') { pending.push({ cb, vt, fin }); return vt; }
    Promise.resolve().then(() => { cb(); setTimeout(() => { if (!vt.ended) { vt.ended = true; fin(); } }, 5); });
    return vt;
  };
}

// ---- the first page and the plain path
ok(BL.swapStats && typeof BL.swapStats.last === 'number' && typeof BL.swapStats.max === 'number' && BL.swapStats.count >= 1, 'BL.swapStats = { last, max, count } after the first page', JSON.stringify(BL.swapStats));
{
  let c = 0; BL.swapView(() => { c++; }); ok(c === 1, 'without startViewTransition the callback runs at once, once');
}
// the first page is never animated (a fresh state: nothing shown yet is checked through the counter in core, so here: boot made the first page without a transition)
ok(started === 0, 'no transition has started yet');

// ---- animated change
install('ok');
{
  const c0 = BL.swapStats.count, b0 = built.a;
  go('#swapa');
  ok(started === 1, 'a page change starts one view transition', started);
  ok(built.a === b0, 'the view is not built until the transition calls back (its work is inside the callback)');
  ok(root.classList.contains('vt-page'), 'the shell content is named for the change (class vt-page while it runs)');
  await sleep(10); await settle();
  ok(built.a === b0 + 1, 'the view is built exactly once', built.a - b0);
  ok(BL.swapStats.count === c0 + 1, 'swapStats.count counts the change');
  ok(BL.swapStats.last >= 0 && BL.swapStats.max >= BL.swapStats.last, 'swapStats.last and max are times in ms', JSON.stringify(BL.swapStats));
  ok(!root.classList.contains('vt-page'), 'the name is removed when the change is over');
  ok(doc.title.indexOf('Swap A') === 0, 'the window title follows the page', doc.title);
}

// ---- two changes at once: the old one is skipped, and every change calls its function exactly once
{
  install('manual');
  const k0 = started, s0 = skipped; let c1 = 0, c2 = 0;
  BL.swapView(() => { c1++; });
  ok(started === k0 + 1 && pending.length === 1 && c1 === 0, 'the first change waits for the browser');
  BL.swapView(() => { c2++; });
  ok(skipped === s0 + 1, 'a second change skips the one still running', skipped - s0);
  ok(started === k0 + 1, 'and does not start a second transition');
  ok(c2 === 1, 'the second change shows at once');
  // the browser still calls the old callback after a skip; the superseded change is already done and must run nothing
  for (const p of pending) { p.cb(); p.cb(); p.fin(); }
  pending = [];
  await sleep(20);
  ok(c1 === 0 && c2 === 1, 'the skipped change runs nothing, the newest runs once (first ' + c1 + ', second ' + c2 + ')');
  ok(!root.classList.contains('vt-page'), 'the name is gone when both are over');
  go('#swapa'); go('#swapb'); for (const p of pending) { p.cb(); p.fin(); } pending = []; await sleep(20);
  ok(location.hash === '#swapb' && doc.title.indexOf('Swap B') === 0, 'the last change wins');
}

// ---- the page is built once when one change supersedes another (the same function for both, as the router does)
{
  install('chrome'); await sleep(30);
  go('#swapa'); await sleep(30); await settle();      // that change is over, also on a busy PC
  const a0 = built.a, b0 = built.b, k0 = BL.swapStats.count;
  go('#swapb');                          // starts a transition; the callback has not run yet
  ok(built.b === b0, 'the first change has not built yet');
  go('#swapa');                          // supersedes it: skips the transition, builds at once
  ok(built.a === a0 + 1 && built.b === b0, 'the second change builds at once, the first never');
  await sleep(60);                       // Chrome calls the skipped callback now
  ok(built.a === a0 + 1 && built.b === b0, 'the skipped callback does not build the page again (a ' + (built.a - a0) + ', b ' + (built.b - b0) + ')');
  ok(BL.swapStats.count === k0 + 1, 'swapStats counts one change', BL.swapStats.count - k0);
  ok(doc.title.indexOf('Swap A') === 0 && !root.classList.contains('vt-page'), 'the last page is the one shown and the name is gone', doc.title);
  // and the reverse order, with the first change already built when the second arrives
  go('#swapb'); await sleep(10);
  const b1 = built.b, a1 = built.a;
  go('#swapa'); await sleep(60);
  ok(built.a === a1 + 1 && built.b === b1, 'a change during an animation builds the final page once', 'a ' + (built.a - a1) + ', b ' + (built.b - b1));
}

// ---- a browser that throws, or never calls back
{
  install('throws');
  const a0 = built.a; go('#swapb'); const b1 = built.b;
  ok(built.b >= 1 && !root.classList.contains('vt-page'), 'startViewTransition throwing still shows the page, once', built.b);
  ok(doc.title.indexOf('Swap B') === 0, 'title follows after a throw');
  install('never');
  const b0 = built.b; go('#swapa');
  ok(built.b === b0, 'a transition that has not called back has not built the page yet');
  await sleep(650);
  ok(built.a === a0 + 1, 'a browser that never calls back still gets its page, once', built.a - a0);
  ok(skipped >= 1 && !root.classList.contains('vt-page'), 'the stuck transition is skipped and the name removed');
  void b1;
}

// ---- when it must not animate
{
  install('ok'); const k0 = started;
  root.setAttribute('data-motion', 'reduce');
  const b0 = built.b; go('#swapb');
  ok(built.b === b0 + 1 && started === k0, 'reduced motion: the page changes at once, no transition');
  root.setAttribute('data-motion', 'system');
  BL.store.set('motionPaused', true);
  { const b1 = built.a; go('#swapa'); ok(built.a === b1 + 1 && started === k0, '"Pause motion" stops page transitions too'); }
  BL.store.set('motionPaused', false);
  const saved = doc.visibilityState; doc.visibilityState = 'hidden';
  go('#swapa'); ok(started === k0, 'a hidden document: no transition');
  doc.visibilityState = saved;
  const mm = window.matchMedia; window.matchMedia = q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  go('#swapb'); ok(started === k0, 'the system setting prefers-reduced-motion: no transition');
  window.matchMedia = mm;
  go('#swapa'); await sleep(30);
  ok(started === k0 + 1, 'with motion allowed again, the next change animates');
}

// ---- a slow build no longer switches animation off for the next change (every change is animated the same way, M-04)
{
  install('ok'); await sleep(30);
  slowMs = 200; go('#swapb'); await settle();       // the build blocks the loop for 200 ms: let the stand-in finish after it
  const k = started; ok(BL.swapStats.last >= 190 && BL.swapStats.max >= 190, 'a slow build is measured', BL.swapStats.last.toFixed(0) + ' ms');
  slowMs = 0; go('#swapa'); await settle();
  ok(started === k + 1, 'the change after a slow build is animated like any other', started - k);
  go('#swapb'); await settle();
  ok(started === k + 2, 'and so is the one after that', started - k);
  // ten first-visit page changes in a row, one of them built slowly: all ten animate (three of ten were skipped in 3.0.2)
  const k10 = started;
  for (let i = 0; i < 10; i++) { slowMs = i === 4 ? 180 : 0; go(i % 2 ? '#swapb' : '#swapa'); await settle(); }
  slowMs = 0;
  ok(started === k10 + 10, 'ten page changes in a row, one of them slow: all ten animate', started - k10);
}

// ---- the CSS: only the content area is named; out in --t-press, then in over --t-mid; off under reduced motion
{
  const css = (await import('./files.mjs')).pageSource().replace(/\/\*[\s\S]*?\*\//g, '');
  const all = [...css.matchAll(/([^{}]+)\{[^{}]*view-transition-name:\s*([\w-]+)/g)].map(m => m[1].trim() + ' => ' + m[2]), names = all.filter(x => !/ => none$/.test(x));
  ok(names.length === 1 && /#view/.test(names[0]), 'one element is named: #view (the stage and its canvas are not)', names.join(' | '));
  ok(all.some(x => /^html\.vt-page => none$/.test(x)) && /::view-transition\s*\{[^}]*pointer-events:\s*none/.test(css), 'the document itself is not: the sidebar and the bars stay live, and the change covers no press', all.join(' | '));
  // v4: every duration is a motion token (00-tokens.css), read from the base :root block
  const root = (/\n:root \{([^{}]*)\}/.exec('\n' + css) || [])[1] || '';
  const ms = v => { const t = /^var\((--[\w-]+)\)$/.exec(String(v).trim()); if (t) { const d = new RegExp('(^|[;\\s])' + t[1] + ':\\s*([^;]+);').exec(root); return d ? ms(d[2].trim()) : NaN; } const m = /^(\d+)ms$/.exec(String(v).trim()); return m ? +m[1] : NaN; };
  const rule = sel => { const m = new RegExp(sel.replace(/[()*]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(css); return m ? m[1] : ''; };
  const prop = (body, name) => { const m = new RegExp('(^|[;\\s])' + name + ':\\s*([^;]+)').exec(body); return m ? m[2].trim() : ''; };
  const oldR = rule('::view-transition-old(page)'), newR = rule('::view-transition-new(page)'), grpR = rule('::view-transition-group(page)');
  const outMs = ms(prop(oldR, 'animation-duration')), inMs = ms(prop(newR, 'animation-duration')), delayMs = ms(prop(newR, 'animation-delay'));
  ok(outMs === 80, 'the old page fades out in --t-press (80 ms)', prop(oldR, 'animation-duration') + ' = ' + outMs);
  ok(inMs >= 150 && inMs <= 220, 'the new page fades in over --t-mid (150 to 220 ms)', prop(newR, 'animation-duration') + ' = ' + inMs);
  ok(delayMs >= outMs, 'the new page waits for the old one to go: never overlapped (delay ' + delayMs + ' ms, out ' + outMs + ' ms)');
  ok(/animation:\s*none/.test(grpR), 'the group itself does not animate (nothing stretches)', grpR.trim());
  const kf = /@keyframes vt-page-in\s*\{([^@]*)\}\s*(@|$)/.exec(css), kfIn = kf ? kf[1] : '';
  ok(/translateY\(6px\)/.test(kfIn) && /opacity:\s*0/.test(kfIn) && /to\s*\{[^}]*transform:\s*none/.test(kfIn), 'the new page rises 6 px and ends with no transform', kfIn.replace(/\s+/g, ' ').slice(0, 120));
  ok(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?::view-transition-group\(\*\)[^}]*animation: none/.test(css), 'the view transition is off under prefers-reduced-motion');
  ok(!/SLOW_MS|swap\.slow/.test((await import('node:fs')).readFileSync(new URL('../src/core.js', import.meta.url), 'utf8')), 'core.js has no slow-build rule left');
}

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
