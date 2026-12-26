// Browser check of the bench's rest rule in a real engine (a real IntersectionObserver, a real <dialog> and its close event).
// Idle, the bench asks for no frames while its canvas is out of view, while motion is paused, or while the replay dialog covers
// it, and wakes when the cause ends. A requested run is a computation: it keeps stepping behind the dialog, out of view and with
// motion paused, draws nothing while it is not watched, and draws once at its end. tools/t_visual_rest.mjs checks the same rules
// in the Node stand-in, together with a hidden tab, which a headless browser cannot show.
// Skips with a note when no Edge or Chrome is found. Run from lab: node tools/t_visual_rest_page.mjs (about 40 s)
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
let n = 0, fails = 0;
const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + extra + ')' : '')); } };
let B;
try { B = await import('./browser.mjs'); } catch (e) { console.log('skip  the bench rest check: tools/browser.mjs is not usable (' + e.message + ')'); process.exit(0); }
if (!B.findBrowser()) { console.log('skip  the bench rest check: no Edge or Chrome found'); process.exit(0); }
const page = join(here, '..', 'preview.html');
if (!existsSync(page)) { console.log('FAIL  build the page first (node build.mjs)'); process.exit(1); }
const S = await B.launch({ width: 1440, height: 900, dpr: 1 });
// These checks observe animation; do not inherit the desktop's reduced-motion preference.
await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  await S.open(page, 'bench-orbits');
  await S.waitFor('!!(window.BL && BL.bench && BL.bench.rest && BL.bench.W && BL.bench.sk)', 30000);
  // count the bench's frames, its picture draws and the engine's frame slices
  await S.eval(`(() => { const b = BL.bench; window.__c = { f: 0, d: 0, s: 0 };
    const wrap = (o, k, f) => { const real = o[k]; o[k] = function (...a) { f(); return real.apply(this, a); }; };
    wrap(b, 'frame', () => __c.f++); wrap(b.sk, 'drawNow', () => __c.d++); wrap(BL.sim, 'frame', () => __c.s++);
    return true; })()`);
  // settle 400 ms, then count for 1.5 s
  const measure = () => S.eval(`(async () => { await new Promise(r => setTimeout(r, 400)); __c.f = __c.d = __c.s = 0; const n0 = BL.bench.W.nPrim;
    await new Promise(r => setTimeout(r, 1500)); return { frames: __c.f, draws: __c.d, sims: __c.s, pending: BL.bench.rest.id() ? 1 : 0,
    histories: BL.bench.W.nPrim - n0 }; })()`);
  // out of view: an 8000 px block above the bench pushes its canvas below the window
  const spacer = on => S.eval(on
    ? `(() => { const sp = document.createElement('div'); sp.id = 't-rest-spacer'; sp.style.height = '8000px'; BL.bench.root.parentNode.insertBefore(sp, BL.bench.root);
        for (const el of [document.scrollingElement, document.getElementById('view')]) if (el) el.scrollTop = 0;
        return BL.bench.canvas.getBoundingClientRect().top > innerHeight; })()`
    : `(() => { document.getElementById('t-rest-spacer').remove(); return BL.bench.canvas.getBoundingClientRect().top < innerHeight; })()`);
  const openReplay = async () => { await S.eval(`document.getElementById('bench-replay').click()`); await S.waitFor('!!document.querySelector("#ve-replay[open]")', 15000); };
  const closeReplay = () => S.eval(`document.getElementById('ve-replay-close').click()`);
  const awake = (m, what) => ok(m.frames > 10 && m.pending === 1, what + ': the loop runs', JSON.stringify(m));
  const rests = (m, what) => ok(m.frames === 0 && m.pending === 0 && m.histories === 0, what + ': no frame is asked for and nothing is sampled', JSON.stringify(m));
  const computes = (m, what) => ok(m.sims > 10 && m.histories > 0 && m.draws === 0, what + ': the run keeps stepping and draws nothing', JSON.stringify(m));

  awake(await measure(), 'idle, in view');
  ok(await spacer(true), 'the spacer moves the canvas below the window');
  rests(await measure(), 'idle, out of view');
  ok(await spacer(false), 'the canvas is back in the window');
  awake(await measure(), 'idle, back in view');
  await S.eval('BL.ui.setMotionPaused(true)');
  rests(await measure(), 'idle, motion paused');
  await S.eval('BL.ui.setMotionPaused(false)');
  awake(await measure(), 'idle, motion on again');

  await S.eval('BL.bench.run(3000)'); await S.waitFor('!BL.bench.running', 60000);   // histories for the replay to show
  await openReplay();
  rests(await measure(), 'idle, behind the replay');
  await closeReplay();
  awake(await measure(), 'idle, replay closed');

  await openReplay();
  await S.eval('BL.bench.run(50000000)');
  computes(await measure(), 'run behind the replay');
  await closeReplay();
  let m = await measure();
  ok(m.sims > 10 && m.draws > 10, 'run, replay closed: it steps and draws', JSON.stringify(m));
  await spacer(true);
  computes(await measure(), 'run out of view');
  await spacer(false);
  m = await measure();
  ok(m.sims > 10 && m.draws > 10, 'run, back in view: it steps and draws', JSON.stringify(m));
  await S.eval('BL.ui.setMotionPaused(true)');
  computes(await measure(), 'run with motion paused');
  await S.eval('(() => { __c.d = 0; BL.bench.stop(); return true; })()'); await sleep(500);
  const endDraws = await S.eval('__c.d');
  ok(endDraws === 1, 'with motion paused, a run draws once at its end', endDraws);
  rests(await measure(), 'stopped, motion paused');
  await S.eval('BL.ui.setMotionPaused(false)');
  awake(await measure(), 'stopped, motion on');
  const errs = S.errors();
  ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '));
} finally { await S.close(); }
console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed');
process.exit(fails ? 1 : 0);
