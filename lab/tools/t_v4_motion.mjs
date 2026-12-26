// The six transitions, toasts and the motion switches, in a real browser:
//   - the page change is one thing: the old page fades out in --t-press, the new one comes in over --t-mid after it, 6 px up;
//     photographed at 40, 90 and 140 ms, no frame shows two pages of text; ten first-visit changes are all animated, none overlaps;
//   - once it is over #view carries no transform, filter, containment, will-change or view-transition-name;
//   - with data-motion="reduce", with the system setting and with Pause motion, getAnimations() is empty during a page change on
//     12 routes, while a sheet, a menu and a toast open, during a run and when a mission is completed, and every still form shows;
//   - the run line and the lamp loop only while the workbench is busy; nothing else in the chrome loops (12 routes, idle);
//   - results landing moves at most six tiles by 6 px, ends within 500 ms, with tabular figures;
//   - toasts: kinds, a problem stays until it is dismissed, has an icon and a word and is said once, at most two on screen,
//     the 140 old call sites (a string, or a string and a number) work unchanged;
//   - the view.place hook of core.js (a view that places itself: no scroll, no focus move by the router);
//   - the source: every timed rule lives in 94-motion.css and reads its time from a token.
//   node tools/t_v4_motion.mjs [--page <file or URL>] [--shots <folder>]   (about 2 min; skipped with a note when there is no Edge or Chrome)
// With --shots <folder> the photographs of the package are written there (names from the package list, 1440 x 900, dark).
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const argv = process.argv.slice(2), arg = k => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : ''; };
const page = arg('--page') || join(lab, 'beamline-lab.html'), shots = arg('--shots');

// ---------------------------------------------------------------- the source (no browser needed)
{
  const css = readFileSync(join(lab, 'src/styles/94-motion.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const tok = readFileSync(join(lab, 'src/styles/00-tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const tms = name => { const m = new RegExp('--t-' + name + ':\\s*(\\d+)ms').exec(tok); return m ? +m[1] : NaN; };
  for (const k of ['vt-page-in', 'vt-page-out', 'runline-sweep', 'lamp-pulse', 'tile-land', 'tick-draw', 'star-fill', 'layer-from-top', 'layer-from-bottom', 'layer-from-left', 'layer-from-right'])
    ok(new RegExp('@keyframes ' + k + '\\b').test(css), 'the motion file has the keyframes ' + k);
  ok(!/(?<![\w.-])(?!0s\b)\d*\.?\d+\s*m?s\b/.test(css.replace(/\b(?:nth-child)\([^)]*\)/g, '')), 'no duration literal in the motion file (but 0s): every time is a token');
  // results landing: six tiles at most, the last one ends within 500 ms
  const land = /\.wb-tiles\[data-state="land"\]\s*>\s*\.ui-tile:nth-child\(-n\s*\+\s*(\d+)\)[^{]*\{([^}]*)\}/.exec(css);
  ok(!!land && +land[1] <= 6, 'results landing moves at most the first six tiles', land && land[1]);
  const dur = land && /animation:[^;]*?var\(--t-(\w+)\)/.exec(land[2]);
  const delays = [...css.matchAll(/\.wb-tiles\[data-state="land"\][^{]*:nth-child\(\d\)[^{]*\{[^}]*animation-delay:\s*([^;}]+)/g)].map(m => { const e = m[1].replace(/calc\(/g, '(').replace(/var\(--t-(\w+)\)/g, (x, k) => tms(k)); return /^[\d.+*\/() \t-]+$/.test(e) ? Function('return ' + e)() : NaN; });
  ok(!!dur && delays.length >= 3 && tms(dur[1]) + Math.max(0, ...delays) <= 500, 'results landing ends within 500 ms (duration + the longest delay)', dur && (tms(dur[1]) + ' + ' + Math.max(0, ...delays)));
  ok(/@keyframes tile-land\s*\{[^@]*translateY\(([\d.]+)px\)/.exec(css) && +/@keyframes tile-land\s*\{[^@]*translateY\(([\d.]+)px\)/.exec(css)[1] <= 6, 'a landing tile starts at most 6 px away');
}

let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log((bad ? 'FAILED: ' + bad + ' of ' + n + ' checks (source only)\n' : '') + 'note: no Edge or Chrome (or no built page), so the motion was not checked in a browser'); process.exit(bad ? 1 : 0); }

const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
const J = async expr => JSON.parse(await s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))'));
const emulate = on => s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] });
// Start the animation checks in the moving state even on reduced-motion hosts.
// The system preference and in-page pause are exercised separately below.
await emulate(false);
const fresh = async (route, o = {}) => {
  await s.open(page, 'home');
  await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', '" + (o.theme || 'dark') + "'); BL.store.flush(); return true; })()");
  await s.open(page, route);
  await s.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0", 15000).catch(() => { });
  await s.wait(o.wait || 700);
};
// a mission only counts what a person does after it starts: one key press arms it, then it can be completed
const DONE = async () => {
  await s.eval("(() => { const m = BL.missions.list('tank', true)[0]; BL.missions.start(m.id, { go: false }); window.__mid = m.id; return true; })()"); await s.wait(300);
  await s.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  return await J("BL.missions.complete(window.__mid, { stars: 3, value: 1, unit: '', note: 'test' })");
};
const photo = async name => { if (shots) { mkdirSync(shots, { recursive: true }); await s.screenshot(join(shots, name)); } };
const ROUTES = ['home', 'labs', 'tank', 'tps', 'bench', 'linac', 'chamber', 'accel', 'detectors', 'mlc', 'questions', 'library'];

// In the page: change the route and watch every frame until the change is over. Returns what the page animations did.
const CHANGE = route => `new Promise(res => {
  const root = document.documentElement, t0 = performance.now(), names = new Set(); let both = 0, maxAll = 0, frames = 0, started = false, worst = 0;
  const op = p => parseFloat(getComputedStyle(root, p).opacity);
  location.hash = '#${route}';
  const tick = () => {
    const t = performance.now() - t0, all = document.getAnimations(), an = all.filter(a => a.effect && String(a.effect.pseudoElement || '').includes('(page)'));
    maxAll = Math.max(maxAll, all.length); an.forEach(a => names.add(a.animationName));
    if (root.classList.contains('vt-page')) started = true;
    if (an.length) { const o = op('::view-transition-old(page)'), nw = op('::view-transition-new(page)'); if (o > 0.05 && nw > 0.05) both++; worst = Math.max(worst, Math.min(o, nw)); }
    frames++;
    if (t > 2500 || (started && t > 150 && !root.classList.contains('vt-page')) || (!started && t > 1500)) return res({ names: [...names], both, maxAll, frames, started, ms: Math.round(t), worst: +worst.toFixed(3), hash: location.hash });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})`;
// In the page: hold the page change at chosen times (the animations paused), read the two pages' opacities
const HOLD = route => `new Promise(res => {
  location.hash = '#${route}'; let k = 0;
  const poll = () => {
    const an = document.getAnimations().filter(a => a.effect && String(a.effect.pseudoElement || '').includes('(page)'));
    if (an.length >= 2 || ++k > 300) { window.__vt = an; an.forEach(a => a.pause()); return res(an.length); }
    requestAnimationFrame(poll);
  }; poll();
})`;
const AT = t => `(() => { (window.__vt || []).forEach(a => { a.currentTime = ${t}; }); const root = document.documentElement, q = p => getComputedStyle(root, p);
  return { old: parseFloat(q('::view-transition-old(page)').opacity), new: parseFloat(q('::view-transition-new(page)').opacity), ty: q('::view-transition-new(page)').transform }; })()`;
const RELEASE = `(() => { (window.__vt || []).forEach(a => a.play()); window.__vt = null; return true; })()`;
const IDLE = `(() => document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations === Infinity).map(a => a.animationName || a.transitionProperty || '?'))()`;
// every frame for ms: the most animations at once, and the names
const WATCH = ms => `new Promise(res => { const t0 = performance.now(), names = new Set(); let max = 0; const tick = () => { const all = document.getAnimations(); max = Math.max(max, all.length); all.forEach(a => names.add(a.animationName || a.transitionProperty || '?')); if (performance.now() - t0 > ${ms}) return res({ max, names: [...names] }); requestAnimationFrame(tick); }; tick(); })`;
// a run, through the workbench contract (the page's own wb.busy), with eight tiles in the strip so the landing has something to move
const RUNBTN = `(() => { const I = BL.ui.workbenchNow(), wb = I && I.wb; if (!wb) return false;
  wb.strip.set([1, 2, 3, 4, 5, 6, 7, 8].map(i => BL.ui.tile({ id: 'mt' + i, label: 'Tile ' + i, value: i * 1.1, unit: 'Gy' })), { lead: 0 });
  wb.busy(true, { label: 'Run' }); return true; })()`;
const RUNEND = `(() => { BL.ui.workbenchNow().wb.busy(false, { done: true }); return true; })()`;
const RUNNING = `!!document.querySelector('#view [data-run="on"]')`;

try {
  // ============================================================ 1. the page change, photographed
  await fresh('home');
  ok(!(await J(IDLE)).length, 'home at rest: nothing loops by itself', JSON.stringify(await J(IDLE)));
  const held = await J(HOLD('tank'));
  ok(held >= 2, 'a page change runs two page animations (out and in)', held);
  const T = {}; for (const t of [0, 20, 40, 79, 90, 140, 200, 260]) T[t] = await J(AT(t));
  ok(T[0].old === 1 && T[0].new === 0, 'at 0 ms the old page is whole and the new one is not there yet', JSON.stringify(T[0]));
  ok(T[40].old < 1 && T[40].new === 0, 'at 40 ms the old page is fading and the new one is not there yet', JSON.stringify(T[40]));
  ok(T[90].old === 0 && T[90].new > 0 && T[90].new < 1, 'at 90 ms the old page is gone and the new one is coming in', JSON.stringify(T[90]));
  ok(T[140].old === 0 && T[140].new > T[90].new, 'at 140 ms only the new page is there, and it is clearer', JSON.stringify(T[140]));
  ok(T[260].new === 1 && /1, 0, 0, 1, 0, 0\)|none/.test(T[260].ty), 'the new page ends whole and in place', JSON.stringify(T[260]));
  ok(/matrix\(1, 0, 0, 1, 0, 6\)/.test(T[0].ty), 'the new page starts 6 px low', T[0].ty);
  let two = 0; for (let t = 0; t <= 300; t += 5) { const r = await J(AT(t)); if (r.old > 0.05 && r.new > 0.05) two++; }
  ok(two === 0, 'no frame from 0 to 300 ms (every 5 ms) shows two pages of text', two);
  for (const t of [40, 90, 140]) { await J(AT(t)); await photo('home-to-tank__' + t + 'ms__1440x900__dark.png'); }
  await J(RELEASE); await s.wait(500);
  const after = await J(`(() => { const v = getComputedStyle(document.getElementById('view')); return { tf: v.transform, fl: v.filter, ct: v.contain, wc: v.willChange, vt: v.viewTransitionName, op: v.opacity, cls: document.documentElement.className }; })()`);
  ok(after.tf === 'none' && after.fl === 'none' && after.ct === 'none' && after.wc === 'auto' && after.vt === 'none' && after.op === '1' && !/vt-page/.test(after.cls), '#view carries no transform, filter, containment, will-change or view-transition-name once the page-in is over', JSON.stringify(after));
  const h1 = await J(`(() => { const a = document.activeElement; return { tag: a && a.tagName, in: !!(a && a.closest && a.closest('#view')) }; })()`);
  ok(h1.tag === 'H1' && h1.in, 'focus is on the page heading after a page change', JSON.stringify(h1));

  // ============================================================ 2. ten first-visit changes, all the same
  await fresh('home');
  const ten = ['labs', 'tank', 'tps', 'bench', 'linac', 'chamber', 'accel', 'detectors', 'mlc', 'questions'], seen = [];
  for (const r of ten) { const c = await J(CHANGE(r)); seen.push(c); await s.wait(120); }
  ok(seen.every(c => c.started && c.names.includes('vt-page-out') && c.names.includes('vt-page-in')), 'ten first-visit page changes are all animated the same way (out, then in)', JSON.stringify(seen.map(c => c.names.join('+') || 'none')));
  ok(seen.every(c => c.both === 0), 'and none of them shows both pages at once', JSON.stringify(seen.map(c => c.both)));
  ok(seen.every(c => c.hash === '#' + ten[seen.indexOf(c)]), 'and each one ends on its page', JSON.stringify(seen.map(c => c.hash)));

  // ============================================================ 3. nothing loops at rest, on 12 routes
  const loops = {};
  for (const r of ROUTES) { await s.eval("location.hash = '#" + r + "'"); await s.wait(900); const l = await J(IDLE); if (l.length) loops[r] = l; }
  ok(Object.keys(loops).length === 0, 'on 12 routes at rest no animation repeats by itself', JSON.stringify(loops));

  // ============================================================ 4. a run: the run line and the lamp loop only while busy; landing
  await fresh('tank');
  ok(!(await J(IDLE)).length, 'the tank at rest: no loop');
  // the tank's own scan, pressed on its Run button: its length is known, so the run line shows how far it is and does not sweep
  await s.eval("document.getElementById('tank-run').click()");
  await s.waitFor(RUNNING, 8000).catch(() => { });
  ok(await J(RUNNING), 'a press of Run scan puts the stage in its running state (data-run="on")');
  await s.wait(500);
  const real = await J(`(() => document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations === Infinity).map(a => ({ n: a.animationName, in: !!(a.effect.target && a.effect.target.closest && a.effect.target.closest('#view')) })))()`);
  ok(real.every(a => a.in && a.n !== 'runline-sweep'), 'during a scan of known length only the lamp may loop, and the run line does not sweep', JSON.stringify(real));
  const BAR = "(() => { const l = document.querySelector('#view .wb-runline'), b = l && l.querySelector('.wb-runline-bar'); return b && !l.hidden ? b.getBoundingClientRect().width / l.getBoundingClientRect().width : -1; })()";
  const w1 = await J(BAR); await s.wait(900); const w2 = await J(BAR);
  ok(w1 >= 0 && w2 > w1, 'the run line grows with the scan', JSON.stringify([w1, w2]));
  await photo('tank__running__1440x900__dark.png');
  // the still form of the same moment: Pause motion (the scan is a computation and goes on)
  await s.eval("BL.ui.setMotionPaused(true)"); await s.wait(250);
  ok(await J(RUNNING), 'Pause motion does not end the scan');
  ok((await J(`document.getAnimations().length`)) === 0, 'Pause motion in the middle of the scan: getAnimations() is empty', await J(`document.getAnimations().map(a => a.animationName || a.transitionProperty)`));
  await photo('tank__running-still__1440x900__dark.png');
  await s.eval("BL.ui.setMotionPaused(false)");
  await s.waitFor(`(() => { const t = document.querySelector('#view .wb-tiles'); return !!t && t.getAttribute('data-state') === 'land'; })()`, 60000).catch(() => { });
  const own = await J(`(() => { const t = document.querySelector('#view .wb-tiles'), an = document.getAnimations().filter(a => a.animationName === 'tile-land'); return { state: t && t.getAttribute('data-state'), tiles: t ? t.querySelectorAll('.ui-tile').length : 0, moving: new Set(an.map(a => a.effect.target)).size, ends: Math.max(0, ...an.map(a => a.effect.getComputedTiming().endTime)) }; })()`);
  ok(own.state === 'land' && own.tiles >= 3 && own.moving <= 6 && own.ends <= 500, 'the read-outs of the finished scan land: six tiles at most, within 500 ms', JSON.stringify(own));
  await photo('tank__landed__1440x900__dark.png');
  await s.wait(3000);
  ok(!(await J(IDLE)).length, 'after the scan, within 3 s, nothing loops', JSON.stringify(await J(IDLE)));
  // a run of unknown length, through the same contract (the page's own wb.busy)
  ok(await J(RUNBTN), 'the tank has a workbench to run (wb.busy)');
  await s.waitFor(RUNNING, 8000).catch(() => { });
  ok(await J(RUNNING), 'wb.busy(true) puts the stage in its running state (data-run="on")');
  await s.wait(500);
  const run = await J(`(() => document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations === Infinity).map(a => ({ n: a.animationName, in: !!(a.effect.target && a.effect.target.closest && a.effect.target.closest('#view')) })))()`);
  ok(run.length >= 1 && run.every(a => a.in), 'while busy the run line and the lamp loop, inside the workbench and nowhere else', JSON.stringify(run));
  ok(run.some(a => a.n === 'runline-sweep'), 'a run of unknown length sweeps the run line', JSON.stringify(run));
  ok((await J(`getComputedStyle(document.querySelector('#view .wb-lamp[data-lamp="on"] i')).animationName`)) === 'lamp-pulse', 'and its lamp is set to pulse (shown when the page has no lamp of its own)');
  // the still form of the same moment: Pause motion
  await s.eval("BL.ui.setMotionPaused(true)"); await s.wait(250);
  ok((await J(`document.getAnimations().length`)) === 0, 'Pause motion in the middle of a run: getAnimations() is empty (the still form is shown)', await J(`document.getAnimations().map(a => a.animationName || a.transitionProperty)`));
  await s.eval("BL.ui.setMotionPaused(false)");
  // the end of the run, then the landing
  await J(RUNEND);
  let landed = null;
  for (let i = 0; i < 40 && !landed; i++) {
    await s.wait(150);
    landed = await J(`(() => { const t = document.querySelector('#view .wb-tiles'); if (!t || t.getAttribute('data-state') !== 'land') return null;
      const an = document.getAnimations().filter(a => a.animationName === 'tile-land'), tg = new Set(an.map(a => a.effect.target));
      const tx = [...tg].map(e => getComputedStyle(e).fontVariantNumeric);
      const ends = an.map(a => a.effect.getComputedTiming().endTime), kf = an.length ? an[0].effect.getKeyframes().map(k => k.transform) : [];
      return { n: an.length, tiles: tg.size, ends: Math.max(0, ...ends), kf, fvn: tx, count: t.querySelectorAll('.ui-tile').length }; })()`);
  }
  ok(!!landed, 'a finished run makes the read-out tiles land (data-state="land")');
  if (landed) {
    ok(landed.tiles >= 1 && landed.tiles <= 6, 'results landing moves at most six tiles (' + landed.tiles + ' of ' + landed.count + ')');
    ok(landed.ends <= 500, 'and it ends within 500 ms', landed.ends + ' ms');
    ok(landed.kf.some(k => /translateY\(6px\)|translate\(0(px)?, 6px\)/.test(String(k))) && landed.kf.every(k => !/translateY\((\d{2,}|[7-9])/.test(String(k))), 'each tile moves 6 px at most', JSON.stringify(landed.kf));
    ok(landed.fvn.every(v => /tabular-nums/.test(v)), 'the figures are tabular', JSON.stringify(landed.fvn));
  }
  await s.wait(3000);
  ok(!(await J(IDLE)).length, 'after the run, within 3 s, the loops have stopped', JSON.stringify(await J(IDLE)));

  // ============================================================ 5. toasts
  await fresh('home');
  await s.eval("window.__said = []; (() => { const a = BL.ui.announce; BL.ui.announce = function (t, o) { window.__said.push(String(t)); return a.apply(this, arguments); }; })()");
  await s.eval("BL.toast('Could not read that file')");
  await s.wait(200);
  const p1 = await J(`(() => { const t = document.querySelector('#toasts .toast'); if (!t) return null; const r = t.getBoundingClientRect(), x = t.querySelector('.toast-x');
    return { kind: t.getAttribute('data-kind'), word: !!t.querySelector('.toast-kind') && /Problem/.test(t.textContent), ic: !!t.querySelector('svg'), dismiss: !!x, dname: x && (x.getAttribute('aria-label') || x.textContent), inView: r.right <= innerWidth && r.bottom <= innerHeight && r.left >= 0 && r.top >= 0, said: window.__said.slice() }; })()`);
  ok(p1 && p1.kind === 'problem' && p1.word && p1.ic && p1.dismiss, 'an old-form call that reads as a failure is a problem toast, with an icon, the word and a Dismiss button', JSON.stringify(p1));
  ok(p1 && p1.inView, 'the toast is on screen');
  ok(p1 && p1.said.length === 1 && /^Problem/.test(p1.said[0]), 'a problem is said once, with its word', JSON.stringify(p1 && p1.said));
  await photo('home__toast-problem__1440x900__dark.png');
  await s.wait(3300);
  ok(await J(`!!document.querySelector('#toasts .toast[data-kind="problem"]')`), 'a problem toast is still there after 3 s: it stays until it is dismissed');
  await s.eval("BL.toast('Could not read that file')"); await s.wait(150);
  ok((await J(`document.querySelectorAll('#toasts .toast[data-kind="problem"]').length`)) === 1, 'the same problem is not stacked twice');
  await s.eval("document.querySelector('#toasts .toast-x').click()"); await s.wait(500);
  ok((await J(`document.querySelectorAll('#toasts .toast').length`)) === 0, 'Dismiss removes it');
  // the old forms
  await s.eval("BL.toast('Copied to the clipboard', 1500)"); await s.wait(150);
  const d1 = await J(`(() => { const t = document.querySelector('#toasts .toast'); return t && { kind: t.getAttribute('data-kind'), ic: !!t.querySelector('svg'), x: !!t.querySelector('.toast-x') }; })()`);
  ok(d1 && d1.kind === 'done' && d1.ic && !d1.x, 'a string and a number: a done toast with an icon and no Dismiss button', JSON.stringify(d1));
  await s.wait(2200);
  ok((await J(`document.querySelectorAll('#toasts .toast').length`)) === 0, 'the number is the time on screen: it has gone after 1.5 s and its exit');
  await s.eval("BL.toast('Layout changed')"); await s.wait(150);
  ok((await J(`document.querySelector('#toasts .toast').getAttribute('data-kind')`)) === 'note', 'any other plain string is a note');
  await s.wait(3300);
  ok((await J(`document.querySelectorAll('#toasts .toast').length`)) === 0, 'a note goes by itself within 3.3 s');
  // at most two on screen
  for (const m of ['First note', 'Second note', 'Third note', 'Fourth note']) await s.eval("BL.toast('" + m + "')");
  await s.wait(120);
  const live = await J(`[...document.querySelectorAll('#toasts .toast')].filter(t => t.getAttribute('data-state') !== 'exit').map(t => t.textContent.trim())`);
  ok(live.length <= 2 && live.some(t => /Fourth/.test(t)), 'four toasts at once leave two on screen, the newest among them', JSON.stringify(live));
  ok((await J(`document.querySelectorAll('#toasts .toast').length`)) <= 2, 'and the container never holds more than two', await J(`document.querySelectorAll('#toasts .toast').length`));
  await s.eval("BL.toast('Could not save the layout')"); await s.eval("BL.toast('Another note')"); await s.eval("BL.toast('And another')"); await s.wait(150);
  const mix = await J(`[...document.querySelectorAll('#toasts .toast')].map(t => t.getAttribute('data-kind'))`);
  ok(mix.length <= 2 && mix.includes('problem'), 'a problem is the last to be pushed out by newer notes', JSON.stringify(mix));
  ok((await J(`typeof BL.toastKind`)) === 'function', 'BL.toastKind is exposed');
  // the object form
  await s.eval("document.querySelectorAll('#toasts .toast-x').forEach(b => b.click())"); await s.wait(500);
  await s.eval("window.__clicked = 0; BL.toast('Added to your list', { kind: 'done', action: { label: 'Undo', onClick: () => { window.__clicked++; } } })"); await s.wait(150);
  const act = await J(`(() => { const b = document.querySelector('#toasts .toast-act'); const t = !!b; if (b) b.click(); return { has: t, name: b ? b.textContent.trim() : '' }; })()`);
  ok(act.has && /Undo/.test(act.name) && (await J('window.__clicked')) === 1, 'the object form carries an action button that works', JSON.stringify(act));

  // ---- the repairs of the review: a problem is never taken off unread; a toast with an action stays; the focus; Escape; the words
  const KEY = async (key, code, vk, mods = 0) => { await s.send('Input.dispatchKeyEvent', { type: key === 'Enter' ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, text: key === 'Enter' ? '\r' : undefined, modifiers: mods }); await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers: mods }); await s.wait(150); };
  const SHOWN = `[...document.querySelectorAll('#toasts .toast')].filter(t => !t.dataset.gone).map(t => t.getAttribute('data-msg'))`;
  const CLEAR = async () => { for (let i = 0; i < 8; i++) { await s.eval("document.querySelectorAll('#toasts .toast-x').forEach(b => b.click())"); await s.wait(350); if (!(await J(`document.querySelectorAll('#toasts .toast').length`)) && !(await J('BL.toastQueued()'))) break; } await s.wait(2800); };
  await CLEAR();
  await s.eval("window.__said = []; BL.toast('Could not read file A'); BL.toast('Could not read file B'); BL.toast('A plain note');"); await s.wait(250);
  const sh1 = await J(SHOWN);
  ok(sh1.length === 2 && sh1.includes('Could not read file A') && sh1.includes('Could not read file B'), 'two problems then a note: both problems are still on screen, unread by none', JSON.stringify(sh1));
  ok((await J('BL.toastQueued()')) === 1, 'and the note waits in the queue', await J('BL.toastQueued()'));
  await s.eval("document.querySelector('#toasts .toast-x').click()"); await s.wait(450);
  const sh2 = await J(SHOWN);
  ok(sh2.length === 2 && sh2.includes('A plain note') && sh2.includes('Could not read file B'), 'a place falls free: the waiting note comes up (within its own time)', JSON.stringify(sh2));
  await CLEAR();
  await s.eval("window.__said = []; BL.toast('Could not read file A'); BL.toast('Could not read file B'); BL.toast('Could not read file C');"); await s.wait(250);
  const sh3 = await J(SHOWN);
  ok(sh3.length === 2 && sh3.includes('Could not read file A') && sh3.includes('Could not read file B') && (await J('BL.toastQueued()')) === 1, 'three problems: the first two stay on screen, the third waits', JSON.stringify(sh3));
  await s.eval("document.querySelector('#toasts .toast-x').click()"); await s.wait(450);
  const sh4 = await J(SHOWN);
  ok(sh4.length === 2 && sh4.includes('Could not read file C') && !sh4.includes('Could not read file A'), 'dismissing one shows the third', JSON.stringify(sh4));
  const said = await J('window.__said');
  ok(said.filter(x => /file C/.test(x)).length === 1 && said.length === 3, 'each of the three problems is said once, the third when it came and not again when it comes up', JSON.stringify(said));
  await CLEAR();
  // a note that waited past its own time is dropped
  await s.eval("BL.toast('Could not read file A'); BL.toast('Could not read file B'); BL.toast('A late note', 600);"); await s.wait(1200);
  await s.eval("document.querySelector('#toasts .toast-x').click()"); await s.wait(450);
  ok(!(await J(SHOWN)).includes('A late note'), 'a note that waited longer than its own time is dropped, not shown late', JSON.stringify(await J(SHOWN)));
  await CLEAR();
  // an Error is a problem; the words of the importers' own sentences
  await s.eval("BL.toast(new Error('Something odd'))"); await s.wait(150);
  ok((await J(`(document.querySelector('#toasts .toast') || {}).getAttribute && document.querySelector('#toasts .toast').getAttribute('data-kind')`)) === 'problem', 'an Error given to BL.toast is a problem');
  await CLEAR();
  const SENT = [['This TIFF file is damaged.', 'problem'], ['No data rows were found.', 'problem'], ['This does not look like a DICOM file.', 'problem'], ['This file is empty.', 'problem'], ['This file is larger than the 50 MB limit.', 'problem'],
    ['BigTIFF files are not supported. Save the scan as an ordinary TIFF.', 'problem'], ['No usable rows were found.', 'problem'], ['That image is a different size from the ones already loaded.', 'problem'], ['This file type is not recognised. Supported: text tables (CSV, TSV and similar), DICOM, TIFF, PNG and JPEG.', 'problem'],
    ['The pixel data in this file is shorter than its size says. The file may be cut short.', 'problem'], ['This file contains patient identifiers. They were not read into the program. Use phantom or QA images.', 'problem'], ['The file could not be read.', 'problem'], ['Nothing to read.', 'problem'],
    ['Nothing is due for review today.', 'note'], ['Type your prediction first.', 'note'], ['Choose the position and reading columns.', 'note'], ['No questions to show.', 'note'], ['Layout changed', 'note'], ['Copied to the clipboard', 'done'], ['Progress file saved', 'done']];
  const kinds = await J(`${JSON.stringify(SENT.map(x => x[0]))}.map(t => BL.toastKind(t))`);
  const wrongK = SENT.filter((x, i) => kinds[i] !== x[1]).map((x, i) => x[0].slice(0, 50) + ' -> ' + kinds[SENT.indexOf(x)]);
  ok(!wrongK.length, 'the importers\' failures are problems, and the plain notes and saves keep their kinds (a table of ' + SENT.length + ' sentences)', wrongK.join(' | '));
  // a toast with an action stays: not on a timer, and has Dismiss
  await s.eval("BL.toast('Added to your list', { kind: 'done', action: { label: 'Undo', onClick: () => { } } })"); await s.wait(3600);
  const ac = await J(`(() => { const t = document.querySelector('#toasts .toast'); return t && { stays: t.getAttribute('data-stays'), x: !!t.querySelector('.toast-x'), act: !!t.querySelector('.toast-act') }; })()`);
  ok(ac && ac.stays === '1' && ac.x && ac.act, 'a toast with an action is still there after 3.6 s and has the Dismiss button', JSON.stringify(ac));
  await CLEAR();
  // the Dismiss target is at least 36 px (the --hit floor) both ways
  await s.eval("BL.toast('Could not read file D')"); await s.wait(250);
  const dz = await J(`(() => { const r = document.querySelector('#toasts .toast-x').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`);
  ok(dz[0] >= 36 && dz[1] >= 36, 'the Dismiss button is at least 36 x 36 px', JSON.stringify(dz));
  await CLEAR();
  // the focus: Dismiss with the keyboard gives it back to where it came from; Escape dismisses the newest problem
  await s.eval("document.getElementById('top-display').focus(); BL.toast('Could not read file E');"); await s.wait(250);
  await s.eval("document.querySelector('#toasts .toast-x').focus()"); await s.wait(100);
  await KEY('Enter', 'Enter', 13); await s.wait(450);
  ok((await J("document.activeElement && document.activeElement.id")) === 'top-display', 'Dismiss by keyboard returns the focus to where it came from', await J("document.activeElement && (document.activeElement.id || document.activeElement.tagName)"));
  await s.eval("BL.toast('Could not read file F')"); await s.wait(250);
  await s.eval("(() => { const h1 = document.querySelector('#view h1'); h1.setAttribute('tabindex', '-1'); h1.focus(); })()"); await s.wait(100);
  await KEY('Escape', 'Escape', 27); await s.wait(450);
  ok(!(await J(SHOWN)).length && (await J("document.activeElement && document.activeElement.tagName")) === 'H1', 'Escape with the focus on the page dismisses the problem and leaves the focus where it was', JSON.stringify(await J(SHOWN)));
  ok((await J('BL.ui.keys.list().some(k => /problem/i.test(k.label || ""))')), 'the keys sheet lists Escape for a problem message');
  await s.eval("BL.toast('Could not read file G'); document.getElementById('top-display').click()"); await s.wait(500);
  await KEY('Escape', 'Escape', 27); await s.wait(400);
  ok((await J(SHOWN)).length === 1, 'Escape with a layer open closes the layer first and leaves the problem', JSON.stringify(await J(SHOWN)));
  await CLEAR();
  // the Display column takes the right of the window: the toasts keep clear of it
  for (const [w, hh] of [[1440, 900], [1024, 768]]) {
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 1, mobile: false }); await s.wait(300);
    await s.eval("if (!document.querySelector('.display') || document.querySelector('.display').hidden) document.getElementById('top-display').click()"); await s.wait(600);
    await s.eval("BL.toast('Could not read file H'); BL.toast('Could not read file I')"); await s.wait(400);
    const ov = await J(`(() => { const d = document.querySelector('.display').getBoundingClientRect(); return [...document.querySelectorAll('#toasts .toast')].map(t => { const r = t.getBoundingClientRect(); return { r: Math.round(r.right), l: Math.round(r.left), dl: Math.round(d.left), over: r.right > d.left + 0.5 && r.left < d.right }; }); })()`);
    ok(ov.length === 2 && ov.every(x => !x.over), w + ' x ' + hh + ': with the Display column open, no toast lies over it', JSON.stringify(ov));
    if (w === 1440) await photo('home__toast-beside-display__1440x900__dark.png');
    await CLEAR();
    await s.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"); await s.wait(400);
  }
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await s.wait(300);

  // ============================================================ 6. the three still forms, on 12 routes and the four other transitions
  const MODES = [
    ['data-motion="reduce"', async on => { await s.eval("document.documentElement.setAttribute('data-motion', '" + (on ? 'reduce' : 'system') + "')"); }],
    ['the system setting', async on => { await emulate(on); }],
    ['Pause motion', async on => { await s.eval("BL.ui.setMotionPaused(" + (on ? 'true' : 'false') + ")"); }]];
  for (const [label, set] of MODES) {
    await fresh('home');
    await set(true); await s.wait(250);
    const worst = {}; let maxAny = 0, bothAny = 0;
    for (const r of ROUTES.slice(1).concat(['home'])) {
      const c = await J(CHANGE(r)); await s.wait(80);
      maxAny = Math.max(maxAny, c.maxAll); bothAny += c.both; if (c.maxAll) worst[r] = c.maxAll;
    }
    ok(maxAny === 0, label + ': getAnimations() is empty during a page change on 12 routes', JSON.stringify(worst));
    ok(await J(`(() => { const v = document.getElementById('view'); return !!v && v.children.length > 0 && getComputedStyle(v).opacity === '1' && !!v.querySelector('h1'); })()`), label + ': the page is shown at once, whole');
    // a sheet / panel, a menu, a toast
    await s.eval("document.getElementById('top-display').click()"); await s.wait(60);
    const sheet = await J(WATCH(300));
    ok(sheet.max === 0, label + ': a panel opening: getAnimations() is empty', JSON.stringify(sheet));
    ok(await J(`(() => { const d = document.querySelector('.display'); return !!d && getComputedStyle(d).opacity === '1' && d.getClientRects().length > 0; })()`), label + ': and the panel is shown');
    await s.eval("document.querySelector('.display') && BL.ui.display && 0; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"); await s.wait(150);
    await s.eval("document.getElementById('top-help') && document.getElementById('top-help').click()"); await s.wait(60);
    const menu = await J(WATCH(300));
    ok(menu.max === 0, label + ': a menu opening: getAnimations() is empty', JSON.stringify(menu));
    await s.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"); await s.wait(150);
    await s.eval("BL.toast('Could not read that file')"); await s.wait(60);
    const toast = await J(WATCH(300));
    ok(toast.max === 0 && (await J(`!!document.querySelector('#toasts .toast')`)), label + ': a toast is shown at once, with no animation', JSON.stringify(toast));
    await s.eval("document.querySelectorAll('#toasts .toast-x').forEach(b => b.click())"); await s.wait(200);
    // a run
    await s.eval("location.hash = '#tank'"); await s.wait(900);
    await J(RUNBTN);
    await s.waitFor(RUNNING, 6000).catch(() => { });
    const rn = await J(WATCH(1200));
    ok(rn.max === 0, label + ': during a run getAnimations() is empty', JSON.stringify(rn));
    ok(await J(`(() => { const l = document.querySelector('#view .wb-runline'), b = l && l.querySelector('.wb-runline-bar'); if (!l || !b || l.hidden || getComputedStyle(l).display === 'none' || !l.classList.contains('is-open')) return false;
      const r = b.getBoundingClientRect(), lr = l.getBoundingClientRect(); const tr = getComputedStyle(b).transform; return r.height > 0 && (tr === 'none' || /^matrix\\(1, 0, 0, 1, 0, 0\\)$/.test(tr)) && r.width >= lr.width - 1 && r.width > 100; })()`), label + ': the run line is there as a still bar (shown, open, its height above 0, no scale or sweep, the full width of the stage)');
    await J(RUNEND); await s.wait(60);
    const rd = await J(WATCH(900));
    ok(rd.max === 0, label + ': results landing: getAnimations() is empty', JSON.stringify(rd));
    ok(await J(`(() => { const t = [...document.querySelectorAll('#view .wb-tiles .ui-tile-num')]; return t.length > 0 && t.every(e => getComputedStyle(e).opacity === '1' && getComputedStyle(e).transform === 'none'); })()`), label + ': the tiles show their numbers in place');
    // a mission completion
    ok((await DONE()) === true, label + ': a mission can be completed here'); await s.wait(60);
    const ms = await J(WATCH(1500));
    ok(ms.max === 0, label + ': a mission completion: getAnimations() is empty', JSON.stringify(ms));
    ok(await J(`(() => { const d = document.querySelector('.ms-dock[data-state="done"]'); const k = d && d.querySelector('.ms-done-tick'); return !!d && !!k && getComputedStyle(k).opacity !== '0' && d.querySelectorAll('.ui-stars .on').length >= 1; })()`), label + ': the done tick and the stars are shown');
    await set(false); await s.wait(250);
    if (label === 'the system setting') await emulate(false);
  }

  // ============================================================ 7. the same moments with motion on: the mission tick and stars, a panel
  await fresh('tank');
  ok((await DONE()) === true, 'a mission can be completed');
  const mm = await J(WATCH(900));
  ok(mm.names.includes('tick-draw') || mm.names.includes('star-fill'), 'with motion on a completed mission draws its tick and fills its stars', JSON.stringify(mm.names));
  await s.eval("document.getElementById('top-display').click()");
  const pn = await J(WATCH(260));
  ok(pn.names.some(x => /layer-from|ui-pop|ui-sheet/.test(x)), 'with motion on a panel comes in with a short travel', JSON.stringify(pn.names));
  await s.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");

  // ============================================================ 8. a view that places itself (view.place)
  await fresh('home');
  await s.eval(`(() => { window.__pl = null; BL.views.motionplace = { title: 'Place test', enter(el) { el.appendChild(BL.h('h1', { text: 'Place test', tabindex: '-1' })); el.appendChild(BL.h('button', { id: 'mp-btn', text: 'A button' })); },
    place(root, arg, info) { window.__pl = { kind: info && info.kind }; document.getElementById('mp-btn').focus(); return true; } }; location.hash = '#motionplace'; return true; })()`);
  await s.wait(900);
  const pl = await J(`({ pl: window.__pl, active: document.activeElement && document.activeElement.id, y: scrollY })`);
  ok(pl.pl && typeof pl.pl.kind === 'string' && pl.active === 'mp-btn', 'a view with place() that returns true keeps its own focus: the router does not move it to the heading', JSON.stringify(pl));
  await s.eval("delete BL.views.motionplace; location.hash = '#tank'"); await s.wait(500);

  // ============================================================ 9. no console errors
  const errs = s.errors();
  ok(errs.length === 0, 'no console errors or exceptions during the run', JSON.stringify(errs.slice(0, 3)));
} finally { try { await emulate(false); } catch (e) { /* closed */ } await s.close(); }

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
