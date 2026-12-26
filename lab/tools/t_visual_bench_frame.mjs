// The bench, the replay and the treatment room's inset fitted to the version 4 frame, in a real browser (tools/browser.mjs).
//   part 2: the toolbar in both modes, nothing folded or cut at 1440 on bench, bench-ere and a challenge, the run state on the
//           frame (start, the run line moving, Stop on the bottom bar at 375, focus kept on a stop, one announcement at a finish,
//           no flicker when a run follows a run), a canvas name that does not move with the count, the keys listed once
//   part 3: the picture's lettering: no two texts overlap, every text of the colour key is inside its box, at 100 % and 150 %
//           text, at 1440 and 375
//   part 4: the replay's notice is not amber
//   part 5: the beam's-eye inset of the treatment room carries an outline on the light field's edge
// Skips with a note where there is no Edge or Chrome. Run from lab: node tools/t_visual_bench_frame.mjs (about 90 s)
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
let n = 0, fails = 0;
const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + extra + ')' : '')); } };
let B;
try { B = await import('./browser.mjs'); } catch (e) { console.log('skip  the bench frame check: tools/browser.mjs is not usable (' + e.message + ')'); process.exit(0); }
if (!B.findBrowser()) { console.log('skip  the bench frame check: no Edge or Chrome found'); process.exit(0); }
const page = join(here, '..', 'preview.html');
if (!existsSync(page)) { console.log('FAIL  build the page first (node build.mjs)'); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = async (S, js) => JSON.parse(await S.eval('JSON.stringify(' + js + ')'));
const prime = S => S.eval("(()=>{BL.store.set('role','romp');BL.store.set('navAll',true);BL.store.set('tour',{done:true});BL.store.flush();return true})()");
const go = async (S, route) => { await S.open(page, route); await S.waitFor('!!(window.BL && BL.bench && BL.bench.W && BL.bench.sk)', 30000); await sleep(1200); };

// Observe the real run-start event and act in its microtask, before another simulation frame can finish
// a short run. Polling running over CDP can miss that state entirely on a fast machine.
const duringTest = (S, action, predicate = 'true', timeout = 30000) => S.eval(`(async () => {
  const b = BL.bench;
  return new Promise((resolve, reject) => {
    let off = () => {};
    const timer = setTimeout(() => { off(); reject(new Error('challenge did not start its requested run')); }, ${timeout});
    off = b.on('state', () => {
      if (!b.running || !(${predicate})) return;
      off(); clearTimeout(timer);
      queueMicrotask(() => { try { resolve((() => { ${action} })()); } catch (e) { reject(e); } });
    });
    BL.challenge.test();
  });
})()`);


// the text the stage kit draws, as boxes: wrap st.text before a draw and read the list after it
const SPY = `(() => { const st = BL.bench.sk; if (!st.__real) { st.__real = st.text; }
  window.__texts = []; st.text = function (str, x, y, t) {
    t = t || {}; const w = st.__real.call(this, str, x, y, t), size = BL.ui.px(Math.max(12, t.size || 12)), al = t.align || 'left', bl = t.baseline || 'alphabetic';
    const x0 = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x, y0 = bl === 'middle' ? y - size / 2 : bl === 'top' ? y : bl === 'bottom' ? y - size : y - size * 0.8;
    window.__texts.push({ s: String(str), x: x0, y: y0, w: w, h: size * (bl === 'alphabetic' ? 1.0 : 1.0) }); return w; };
  if (!BL.bench.__kp) { BL.bench.__kp = BL.bench.keyPlan; BL.bench.keyPlan = function () { const k = BL.bench.__kp.apply(this, arguments); window.__key = k;
    if (k) { const d = k.draw; k.draw = function () { window.__k0 = window.__texts.length; d(); window.__k1 = window.__texts.length; }; } return k; }; }
  if (!st.__dn) { st.__dn = st.drawNow; st.drawNow = function () { window.__texts.length = 0; window.__k0 = window.__k1 = 0; return st.__dn.apply(this, arguments); }; }   // the list is that of one draw
  window.__k0 = window.__k1 = 0; BL.bench.sk.drawNow(); return window.__texts.length; })()`;
const OVERLAP = `(() => { const T = window.__texts, bad = [], W = BL.bench.sk.w, H = BL.bench.sk.h;
  for (let i = 0; i < T.length; i++) { const a = T[i];
    if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > W + 0.5 || a.y + a.h > H + 0.5) bad.push('cut:' + a.s);
    for (let j = i + 1; j < T.length; j++) { const b = T[j]; if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2) bad.push(a.s + '@' + Math.round(a.x) + ',' + Math.round(a.y) + ' x ' + b.s + '@' + Math.round(b.x) + ',' + Math.round(b.y)); } }
  const kb = window.__key, key = [];
  if (kb) for (const a of T.slice(window.__k0, window.__k1)) if (a.x < kb.x - 0.5 || a.y < kb.y - 0.5 || a.x + a.w > kb.x + kb.w + 0.5 || a.y + a.h > kb.y + kb.h + 0.5) key.push(a.s);
  const st = BL.bench.sk, w = BL.bench.W, a0 = st.toScreen(0, 0), a1 = st.toScreen(w.nx * w.h, w.ny * w.h), over = !!kb && kb.x < a1[0] - 0.5 && kb.x + kb.w > a0[0] + 0.5 && kb.y < a1[1] - 0.5 && kb.y + kb.h > a0[1] + 0.5;
  return { n: T.length, keyN: window.__k1 - window.__k0, bad: bad, key: key, box: !!kb, over: over, place: kb && kb.place, zoomed: st.zoomed(), strings: T.map(t => t.s).slice(0, 40) }; })()`;


// part 3: for each text size, the lettering of the picture drawn once with the stage's text calls recorded
async function lettering(S, route, tag) {
  await go(S, route);
  await S.eval(`(() => { BL.bench.show.dose = true; BL.bench.show.tracks = true; BL.bench.show.iso = true; BL.bench.run(30000); return true; })()`);
  await S.waitFor('!BL.bench.running', 60000); await sleep(600);
  for (const [size, label] of [[null, '100 %'], ['150', '150 %']]) {
    await S.eval(size ? `document.documentElement.setAttribute('data-text', '${size}')` : `document.documentElement.removeAttribute('data-text')`);
    await sleep(500);
    const count = await S.eval(SPY);
    const r = await J(S, OVERLAP);
    ok(count > 8 && r.box && r.keyN >= 2, tag + ' ' + route + ' at ' + label + ': the picture draws its texts and a colour key', count + ' texts, key ' + r.box);
    ok(r.bad.length === 0, tag + ' ' + route + ' at ' + label + ': no two texts of the picture overlap and none is cut', r.bad.slice(0, 4).join('; '));
    ok(r.key.length === 0, tag + ' ' + route + ' at ' + label + ': every text of the colour key is inside its box', r.key.join(', '));
    // dose lines that end at the picture's edges, left and right in turn: their labels stay on the picture, clear of the axis numbers (a challenge may draw none)
    const iso = await J(S, `(() => { const b = BL.bench, W = b.W, q = (b.isoSegs || []).filter(L => L.lab), was = q.map(L => L.lab); q.forEach((L, i) => { L.lab = [i % 2 ? W.nx : 0, W.ny * (i + 1) / (q.length + 1)]; }); const n = ${SPY};
      const st = b.sk, a0 = st.toScreen(0, 0), a1 = st.toScreen(W.nx * W.h, W.ny * W.h), t = window.__texts.filter((t, i) => /^\\d+%$/.test(t.s) && !(i >= window.__k0 && i < window.__k1)), kept = q.every(L => (b.isoSegs || []).includes(L)); q.forEach((L, i) => { L.lab = was[i]; });
      return { lines: q.length, kept: kept, drawn: t.length, out: t.filter(t => t.x < a0[0] - 0.5 || t.x + t.w > a1[0] + 0.5 || t.y < a0[1] - 2).map(t => t.s + '@' + Math.round(t.x) + ',' + Math.round(t.y)), left: Math.round(a0[0]), right: Math.round(a1[0]) }; })()`);
    if (iso.lines || /^bench-/.test(route)) ok(iso.lines > 0 && iso.kept && iso.drawn > 0 && iso.out.length === 0, tag + ' ' + route + ' at ' + label + ': the labels of dose lines at the edges stay on the picture', JSON.stringify(iso));
    ok(!r.zoomed && !r.over && /^(beside|above)$/.test(r.place) && r.strings.some(t => /^Dose/.test(t)), tag + ' ' + route + ' at ' + label + ': the colour key covers none of the picture and says what it shows', JSON.stringify({ place: r.place, over: r.over }));
    // a region under the colour key keeps its name: it stands below the key, whole and clear of it
    const lab = await J(S, `(() => { const b = BL.bench, k = window.__key, st = b.sk, was = b.outlines; if (!k) return { none: true };
      const cell = st.len(b.W.h), o = st.toScreen(0, 0), at = { x0: Math.floor((k.x + k.w * 0.4 - o[0]) / cell), y0: Math.floor((k.y + k.h * 0.6 - o[1]) / cell) };
      b.outlines = was.concat([{ id: 7, name: 'Under the key', color: '#ffffff', at: at, path: new Path2D() }]); try { st.drawNow(); } finally { b.outlines = was; }
      const t = window.__texts.find(x => x.s === 'Under the key' || x.s === 'R7'), q = window.__key; st.drawNow();
      return { drawn: !!t, clear: !!t && (t.y >= q.y + q.h || t.x + t.w <= q.x || t.x >= q.x + q.w), t: t, key: { x: q.x, y: q.y, w: q.w, h: q.h } }; })()`);
    ok(lab.drawn && lab.clear, tag + ' ' + route + ' at ' + label + ': the name of a region under the colour key is drawn clear of the key', JSON.stringify(lab));
    // zoomed in: the key stands in a box on the picture, and the scale bar is still in view
    await S.eval(`(() => { const s = BL.bench.sk; s.zoomAt(2.5, s.w * 0.5, s.h * 0.5); s.drawNow(); return true; })()`);
    const z = await J(S, OVERLAP), sb = await J(S, `(() => { const s = BL.bench.sk, t = window.__texts.find(x => / (cm|mm)$/.test(x.s)); return t ? { s: t.s, x: t.x, y: t.y, ok: t.x >= 0 && t.x + t.w <= s.w && t.y >= 0 && t.y + t.h <= s.h } : null; })()`);
    ok(z.zoomed && z.place === 'over' && z.key.length === 0 && !!sb && sb.ok, tag + ' ' + route + ' at ' + label + ', zoomed in: the key is whole in its box and the scale bar is in view', JSON.stringify({ place: z.place, key: z.key, bar: sb }));
    await S.eval(`(() => { BL.bench.sk.text = BL.bench.sk.__real; BL.bench.sk.fit(); BL.bench.sk.drawNow(); return true; })()`);
  }
  await S.eval(`document.documentElement.removeAttribute('data-text')`);
}

// ------------------------------------------------------------------------------------------------------ 1440 x 900
const S = await B.launch({ width: 1440, height: 900, dpr: 1 });
// These checks observe animation; do not inherit the desktop's reduced-motion preference.
await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
try {
  await S.open(page, 'home'); await prime(S);
  const lvl = await S.eval('BL.G.LEVELS[1].id');
  const FOLDABLE = ['bench-clear', 'bench-png'];
  for (const route of ['bench', 'bench-ere', 'challenge-' + lvl]) {
    await go(S, route);
    const t = await J(S, `(() => { const tb = BL.ui.workbenchNow().wb.toolbar, kids = Array.from(tb.children), vis = c => c.getClientRects().length > 0 && !c.hidden, run = document.getElementById('bench-run');
      const tr = tb.getBoundingClientRect(), seg = document.getElementById('bench-scale'), segBtns = seg ? Array.from(seg.querySelectorAll('button, [role=radio]')) : [];
      const ids = kids.map(c => c.id || c.className.toString().split(' ')[0]);
      return { runParent: run && run.parentNode === tb, vr: kids.filter(c => c.classList.contains('vr')).length, lamp: !!document.getElementById('bench-lamp'), nums: !!tb.querySelector('.bench-nums'),
        hidden: kids.filter(c => !vis(c) && c.id && /^bench-/.test(c.id) && c.id !== 'bench-toolbar-label').map(c => c.id), ids: ids,
        seg: segBtns.map(b => ({ t: b.textContent.trim(), ok: vis(b) && b.getBoundingClientRect().right <= tr.right + 0.5 && b.getBoundingClientRect().left >= tr.left - 0.5 })),
        scroll: tb.scrollWidth <= tb.clientWidth, more: !!document.getElementById('bench-more') || !!document.getElementById('challenge-more') }; })()`);
    const tail = ['sep', 'bench-zoom-in', 'bench-zoom-out', 'bench-fit', 'bench-png'];
    const at = id => t.ids.indexOf(id);
    ok(t.runParent, route + ': Run is a direct child of the frame toolbar');
    ok(t.vr === 1, route + ': one divider in the toolbar', t.vr);
    ok(!t.lamp && !t.nums, route + ': the bench\'s own lamp and counters are not in the toolbar', JSON.stringify(t));
    ok(at('bench-run') < at('bench-clear') && at('bench-clear') < at('vr') && at('vr') < at('bench-tb-group') && at('bench-tb-group') < at('bench-scale') && at('bench-scale') < at('sep') && tail.slice(1).every((id, i) => at(tail[i]) < at(id) || i === 0 && at('sep') < at('bench-zoom-in')),
      route + ': order is Run, Reset counts, divider, the picture group, Log or Linear, spacer, zoom in, out, fit, save', t.ids.join(' '));
    ok(t.hidden.every(id => FOLDABLE.indexOf(id) >= 0 && route !== 'challenge-' + lvl) || t.hidden.length === 0, route + ': nothing is folded except what tidy puts in More', t.hidden.join(','));
    ok(t.seg.length === 2 && t.seg.every(b => b.ok) && /Log/.test(t.seg[0].t) && /Linear/.test(t.seg[1].t), route + ': neither the Log nor the Linear choice is cut', JSON.stringify(t.seg));
    ok(t.scroll, route + ': the toolbar does not scroll sideways');
    const sb = await J(S, `(() => { const sl = BL.ui.workbenchNow().wb.root.querySelector('.wb-statusline'); return { inStatus: !!(sl && sl.querySelector('#bench-n')), anywhere: !!document.getElementById('bench-n') }; })()`);
    if (/^challenge/.test(route)) ok(sb.inStatus, route + ': the counters are in the status line');
    else ok(!sb.anywhere, route + ': the page asks for no counters (its read-out strip shows them)');
  }

  // ---- the run state on the frame, on bench-pdd; what is said is collected from BL.ui.announce
  await go(S, 'bench-pdd');
  await S.eval(`(() => { window.__say = []; const real = BL.ui.announce; BL.ui.announce = function (t, o) { window.__say.push(String(t)); return real.apply(this, arguments); };
    const wb = BL.ui.workbenchNow().wb; window.__wb = wb; window.__line = () => { const l = wb.stageEl.querySelector('.wb-runline'); return l && !l.hidden ? +l.getAttribute('aria-valuenow') : -1; };
    window.__lamp = () => wb.root.querySelector('.wb-lamp').getAttribute('data-lamp') + ':' + wb.root.querySelector('.wb-lamp').textContent.trim(); return true; })()`);
  const idle = await J(S, `({ busy: __wb.stageEl.getAttribute('aria-busy'), lamp: __lamp(), label: document.getElementById('bench-run').textContent.trim() })`);
  ok(idle.busy === null && /^off:/.test(idle.lamp), 'pdd: not busy before a run', JSON.stringify(idle));
  await S.eval(`(() => { document.getElementById('bench-run').focus(); BL.bench.run(4000000); return true; })()`);
  await sleep(500);
  const on1 = await J(S, `({ busy: __wb.stageEl.getAttribute('aria-busy'), lamp: __lamp(), line: __line(), label: document.getElementById('bench-run').textContent.trim(), disabled: document.getElementById('bench-run').getAttribute('aria-disabled') })`);
  ok(on1.busy === 'true' && /^on:Beam on/.test(on1.lamp), 'a run: the stage is busy and the kit\'s lamp says Beam on', JSON.stringify(on1));
  ok(/Stop/.test(on1.label) && on1.disabled !== 'true', 'a run: the Run button reads Stop and stays pressable', JSON.stringify(on1));
  // Observe progress while running. A stall or early finish must still fail.
  await S.waitFor('BL.bench.running && __line() > ' + on1.line, 30000);
  const on2 = await J(S, `({ line: __line(), n: BL.bench.W.nPrim })`);
  ok(on2.line > on1.line && on1.line >= 0, 'the run line moves while it runs', on1.line + ' then ' + on2.line);
  const names = await J(S, `(() => { const c = document.getElementById('bench-canvas'), a = c.getAttribute('aria-label'), s1 = document.getElementById('bench-canvas-state').textContent; return { a: a, s1: s1, role: c.getAttribute('role') }; })()`);
  await sleep(900);
  const names2 = await J(S, `(() => { const c = document.getElementById('bench-canvas'); return { a: c.getAttribute('aria-label'), s: document.getElementById('bench-canvas-state').textContent }; })()`);
  ok(names.a === names2.a && /^The bench, .+\. Arrow keys move a cell cursor.+Plus and minus zoom\.$/.test(names.a), 'the canvas name does not change while the count rises', names.a);
  ok(names.s1 !== names2.s && /^[\d,]+ histories\. /.test(names2.s) && names.role === 'group', 'the description follows the count and the role is group', names.s1 + ' | ' + names2.s + ' | ' + names.role);
  await S.eval(`document.getElementById('bench-run').click()`);                      // Stop
  await sleep(300);
  const st1 = await J(S, `({ busy: __wb.stageEl.getAttribute('aria-busy'), lamp: __lamp(), at: document.activeElement && document.activeElement.id, running: BL.bench.running, label: document.getElementById('bench-run').textContent.trim() })`);
  ok(st1.busy === null && /^off:Ready/.test(st1.lamp) && !st1.running, 'Stop ends the busy state, the lamp is Ready (not Done)', JSON.stringify(st1));
  ok(st1.at === 'bench-run' && /Run/.test(st1.label), 'the focus stays on the Run button after a stop', st1.at);
  // one finished run, said once
  await S.eval(`(() => { window.__say.length = 0; BL.bench.run(3000); return true; })()`);
  await S.waitFor('!BL.bench.running', 30000); await sleep(900);
  const said = await J(S, `window.__say.filter(t => /^Run finished/.test(t))`);
  ok(said.length === 1 && /histories; peak dose .* pGy per particle\.$/.test(said[0]), 'a finished run is announced once, with the page\'s sentence', JSON.stringify(said));
  // one long run when a run follows a run (a page starting the next from its done handler)
  const flick = await S.eval(`(async () => { const b = BL.bench, wb = __wb, st = wb.stageEl; let on = 0, off = 0, left = 1;
    const mo = new MutationObserver(ms => { for (const m of ms) if (m.attributeName === 'aria-busy') { if (st.getAttribute('aria-busy') === 'true') on++; else off++; } }); mo.observe(st, { attributes: true, attributeFilter: ['aria-busy'] });
    const un = b.on('done', () => { if (left-- > 0) b.run(2500); });
    b.run(2500); await new Promise(r => { const t = setInterval(() => { if (!b.running) { clearInterval(t); r(); } }, 20); }); await new Promise(r => setTimeout(r, 300)); un(); mo.disconnect();
    return JSON.stringify({ on: on, off: off, lamp: __lamp() }); })()`);
  const fl = JSON.parse(flick);
  ok(fl.on === 1 && fl.off === 1, 'a run that starts the next from its done handler is one long run (one on, one off)', flick);
  // the keys, listed once; gone after leaving the page
  const keys = await J(S, `BL.ui.keys.list().filter(k => /^bench-(cursor|paint)$/.test(k.id)).map(k => k.id + ':' + k.where)`);
  ok(keys.length === 2 && keys.indexOf('bench-cursor:Monte Carlo bench') >= 0 && keys.indexOf('bench-paint:Monte Carlo bench') >= 0, 'the bench\'s keys are listed once each', JSON.stringify(keys));
  await go(S, 'bench-ere');
  const rk = await J(S, `BL.ui.keys.list().filter(k => /^bench-(cursor|paint|replay-keys)$/.test(k.id)).map(k => k.id + ':' + k.where + ':' + k.keys.join('/'))`);
  ok(rk.length === 3 && rk.some(x => /^bench-replay-keys:History replay:ArrowLeft\/ArrowRight\/Home\/End\/Space$/.test(x)), 'the replay\'s keys are listed once on a page that has the replay', JSON.stringify(rk));
  await S.eval(`location.hash = 'home'`); await sleep(1200);
  const gone = await J(S, `BL.ui.keys.list().filter(k => /^bench-(cursor|paint|replay-keys)$/.test(k.id)).length`);
  ok(gone === 0, 'the keys are gone after leaving the page', gone);
  for (const r of ['bench-pdd', 'bench-ere', 'challenge-' + lvl]) await lettering(S, r, '1440:');
  // the bench with its own toolbar (no frame): the lamp and the counters stay, every tool is in view, and the run strip shows how far a run is
  await S.open(page, 'mrl-ere'); await S.waitFor('!!(BL.bench && BL.bench.mounted && BL.bench.sk)', 30000); await sleep(1200);
  const own = await J(S, `(() => { const tb = BL.bench.toolbar, R = tb.getBoundingClientRect(), vis = c => c.getClientRects().length > 0; return { own: BL.bench.tbOwn, lamp: !!tb.querySelector('#bench-lamp'), n: !!tb.querySelector('#bench-n'), over: tb.scrollWidth - tb.clientWidth, h: Math.round(R.height),
    out: Array.from(tb.querySelectorAll('button')).filter(b => { const r = b.getBoundingClientRect(); return !vis(b) || r.right > R.right + 0.5 || r.left < R.left - 0.5 || r.bottom > R.bottom + 0.5; }).map(b => b.id || b.textContent), ids: Array.from(tb.querySelectorAll('button')).map(b => b.id).filter(Boolean) }; })()`);
  ok(own.own && own.lamp && own.n && own.over <= 1 && own.out.length === 0 && ['bench-run', 'bench-clear', 'bench-show-dose', 'bench-zoom-in', 'bench-png'].every(i => own.ids.indexOf(i) >= 0), 'the bench with its own toolbar: lamp and counters kept, every tool in view', JSON.stringify(own));
  const tall = `(() => { const r = BL.bench.toolbar.getBoundingClientRect(), z = ['bench-zoom-in', 'bench-zoom-out', 'bench-fit', 'bench-png'].map(i => Math.round(document.getElementById(i).getBoundingClientRect().top)); return { h: Math.round(r.height), zoom: new Set(z).size }; })()`;
  const h0 = await J(S, tall); await S.eval(`BL.bench.run(3000000)`); await sleep(1200); const h1 = await J(S, tall); await S.eval(`BL.bench.stop()`);
  ok(h0.h === h1.h && h0.zoom === 1 && h1.zoom === 1, 'its toolbar keeps its height when a run starts, with the zoom tools on one line', JSON.stringify([h0, h1]));
  await S.eval(`BL.bench.run(3000)`); await S.waitFor('!BL.bench.running', 60000); await sleep(400);
  const bar = await J(S, `(() => { const p = document.querySelector('.lab-run-strip progress'), cs = getComputedStyle(p); return { value: p.value, hidden: p.hidden, ap: cs.appearance || cs.webkitAppearance }; })()`);
  ok(bar.value === 1 && !bar.hidden && bar.ap === 'none', 'the run strip draws its own progress line (the browser\'s shows no fill at this height)', JSON.stringify(bar));
  // ---- part 4: the replay's notice and overline, with motion paused
  await go(S, 'bench-orbits');
  await S.eval(`(() => { BL.bench.show.tracks = true; BL.bench.run(3000); return true; })()`); await S.waitFor('!BL.bench.running', 60000);
  await S.eval(`BL.ui.setMotionPaused(true)`);
  await S.eval(`document.getElementById('bench-replay').click()`); await S.waitFor('!!document.querySelector("#ve-replay[open]")', 15000); await sleep(600);
  const rp = await J(S, `(() => { const tok = (n, prop) => { const d = document.createElement('div'); d.style[prop] = 'var(' + n + ')'; document.getElementById('ve-replay').appendChild(d); const v = getComputedStyle(d)[prop]; d.remove(); return v; };
    const r = document.getElementById('ve-reduced'), cs = getComputedStyle(r), o = getComputedStyle(document.querySelector('.ve-overline'));
    return { shown: !r.hidden && r.getClientRects().length > 0, color: cs.color, ink: tok('--screen-ink', 'color'), border: cs.borderTopColor, ctl: tok('--screen-ctl', 'color'), bg: cs.backgroundColor, bg2: tok('--screen-2', 'backgroundColor'),
      lamp: tok('--lamp', 'color'), warn: tok('--screen-warn', 'color'), icon: !!r.querySelector('svg'), text: r.textContent.trim(), over: o.color, dim: tok('--screen-dim', 'color'), bw: cs.borderTopWidth }; })()`);
  ok(rp.shown && /Motion paused/.test(rp.text) && rp.icon, 'replay, motion paused: the notice shows its words and a warning triangle', JSON.stringify(rp));
  ok(rp.color === rp.ink && rp.border === rp.ctl && rp.bg === rp.bg2 && rp.bw === '1px' && rp.color !== rp.lamp, 'the replay notice is stage ink on the stage panel with a 1 px control ring, not amber', JSON.stringify(rp));
  ok(rp.over === rp.dim, 'the replay overline takes the dim stage ink', rp.over + ' vs ' + rp.dim);
  await S.eval(`document.getElementById('ve-replay-close').click()`); await sleep(300); await S.eval(`BL.ui.setMotionPaused(false)`);
  // ---- part 5: the beam's-eye inset of the treatment room: film, caption tag, and an outline on the light field's edge
  await S.open(page, 'machines-room');
  await S.waitFor('!!(BL.machlab && BL.machlab.roomState && BL.machlab.roomState())', 30000); await sleep(2500);
  if (!(await S.eval('BL.machlab.roomState().gl'))) console.log('note  no WebGL here: the treatment room inset was not checked');
  else {
    for (const [c, shape, g] of [[0, 'jaws', 0], [30, 'jaws', 0], [90, 'jaws', 0], [30, 'jaws', 40], [20, 'target', 0], [75, 'target', 120]]) {
      await S.eval(`BL.machlab.roomSet({ bev: true, c: ${c}, shape: '${shape}', g: ${g}, fx: 12, fy: 8 })`); await sleep(500);
      const r = await J(S, `(() => { const L = BL.machlab, st = L.roomState(), M = BL.gl.m4, G = BL.gl, room = st.room, v = G.views.find(x => x.insetFrame && x.insetFrame()), f = v && v.insetFrame();
        if (!f) return { none: true };
        const svg = f.querySelector('svg.mach-inset-out'), size = f.getBoundingClientRect().width;
        if (!svg || !st.inset) return { marked: f.classList.contains('mach-inset'), shapes: 0, count: 0, worst: 999, leaves: 0, size: size, filmOpacity: null, filmFill: null, screen: null, stroke: null, accent: null, sw: null, capBg: null, bg2: null, capInk: null, ink: null };
        const cam = st.inset.camera(), vw = M.lookAt(cam.eye, cam.target, cam.up), pj = M.persp(cam.fov * Math.PI / 180, 1, cam.near, cam.far), vp = M.mul(pj, vw), Bm = L.room.beamM(room.g, room.c);
        const proj = P => { const q = G.projectVP(vp, M.apply(Bm, [P[0], P[1], 0]), size, size); return [q[0], q[1]]; };
        const j = st.ap.jaws, want = { jaws: [[j[0], j[2]], [j[1], j[2]], [j[1], j[3]], [j[0], j[3]]].map(proj), leaves: [] }, polys = st.ap.leaves ? L.room.aperturePolys(st.ap) : [];
        for (const P of polys) want.leaves.push(P.map(proj));
        let worst = 0, count = 0; const seen = { jaws: 0, leaves: 0 };
        if (svg) for (const pg of svg.querySelectorAll('polygon')) {
          const kind = pg.getAttribute('data-kind'), exp = kind === 'jaws' ? want.jaws : want.leaves[seen.leaves++];
          const got = pg.getAttribute('points').split(' ').map(q => q.split(',').map(Number)).map(q => [(q[0] + 1) / 2 * size, (q[1] + 1) / 2 * size]);
          if (!exp || exp.length !== got.length) { worst = 999; continue; }
          for (let i = 0; i < got.length; i++) { worst = Math.max(worst, Math.hypot(got[i][0] - exp[i][0], got[i][1] - exp[i][1])); count++; }
        }
        const film = svg && svg.querySelector('.mach-film'), cap = f.querySelector('.gl-inset-cap'), tok = (n, prop) => { const d = document.createElement('div'); d.style[prop] = 'var(' + n + ')'; f.appendChild(d); const x = getComputedStyle(d)[prop]; d.remove(); return x; };
        const pg0 = svg && svg.querySelector('polygon'), fs = svg && getComputedStyle(svg.querySelector('.mach-film')), ccs = cap && getComputedStyle(cap);
        return { size: size, worst: worst, count: count, leaves: polys.length, shapes: svg ? svg.querySelectorAll('polygon').length : 0, filmOpacity: fs && fs.fillOpacity, filmFill: fs && fs.fill, screen: tok('--screen', 'color'),
          stroke: pg0 && getComputedStyle(pg0).stroke, accent: tok('--screen-accent', 'color'), sw: pg0 && getComputedStyle(pg0).strokeWidth, capBg: ccs && ccs.backgroundColor, bg2: tok('--screen-2', 'backgroundColor'), capInk: ccs && ccs.color, ink: tok('--screen-ink', 'color'), marked: f.classList.contains('mach-inset') }; })()`);
      const tag = 'room, collimator ' + c + ' degrees, gantry ' + g + ', ' + shape + ': ';
      ok(!r.none && r.marked && r.shapes >= 1 && r.count >= 4, tag + 'the inset frame is marked and carries the outline', JSON.stringify(r));
      ok(r.worst < 2, tag + 'the outline lies on the light field\'s edge within 2 px', r.worst + ' px over ' + r.count + ' corners in a ' + r.size + ' px frame');
      ok(shape !== 'target' || r.leaves >= 1, tag + 'a leaf-shaped field has its leaf edges drawn', r.leaves);
      ok(Math.abs(+r.filmOpacity - 0.55) < 0.01 && r.filmFill === r.screen, tag + 'a film of the stage colour at about 55 % lies over the picture', r.filmOpacity + ' ' + r.filmFill + ' vs ' + r.screen);
      ok(r.stroke === r.accent && parseFloat(r.sw) === 1.5, tag + 'the outline is the stage accent, 1.5 px', r.stroke + ' ' + r.sw);
      ok(r.capBg === r.bg2 && r.capInk === r.ink, tag + 'the caption stands on a solid stage tag in stage ink', r.capBg + ' ' + r.capInk);
    }
    await S.eval(`BL.machlab.roomSet({ bev: false })`); await sleep(300);
    ok(await S.eval(`!document.querySelector('.mach-inset-out')`), 'room: the outline goes with the inset');
  }
  const errs = S.errors();
  ok(errs.length === 0, 'no page errors at 1440', errs.slice(0, 3).join(' | '));
  // a finished run is announced once, in the page's own words: the frame speaks, and the page only gives it the sentence
  const HEAR = `(() => { const a = document.getElementById('announcer') || document.querySelector('.announcer'); window.__said = []; if (window.__hear) window.__hear.disconnect(); (window.__hear = new MutationObserver(ms => { for (const m of ms) for (const n of m.type === 'characterData' ? [m.target] : Array.from(m.addedNodes)) { const t = n.textContent.trim(); if (t) window.__said.push(t); } })).observe(a, { childList: true, characterData: true, subtree: true }); return true; })()`;
  for (const [route, start, want] of [['bench-pdd', 'BL.bench.run(20000)', /^Run finished: [\d,]+ histories; peak dose/], ['chamber', 'BL.bench.run(20000)', /^Run finished: .+ histories, statistical uncertainty of the cavity dose/],
    ['challenge', 'BL.bench.run(20000)', /^Run finished: [\d,]+ histories\.$/], ['challenge', 'BL.challenge.test()', /^(Challenge passed with|The design works|Not passed yet: \d+ of \d+ goals? met)/]]) {
    await go(S, route); await S.eval(HEAR); await S.eval(start);
    await S.waitFor('!!BL.bench.running || !!(BL.challenge && BL.challenge.busy)', 8000).catch(() => {}); await S.waitFor('!BL.bench.running && !(BL.challenge && BL.challenge.busy)', 90000); await sleep(1800);
    const said = (await J(S, 'window.__said')).filter(t => !/started$/.test(t));
    ok(said.length === 1 && want.test(said[0]), route + ', ' + start + ': one finish is announced once, in the words of the page', JSON.stringify(said));
  }
  // a challenge's test that is called off: Stop or an edit half-way, Run while its reference is worked out, a stroke held through it.
  // No verdict, no stars and one sentence. Reset counts keeps a test going, from its first round. Leaving the page ends its reference run
  {
  const OFF = 'Test called off: press Test the design to test again.';
  const btn = () => J(S, "(() => { const b = document.getElementById('btn-test'); return { busy: BL.challenge.busy, off: b.disabled || b.getAttribute('aria-disabled') === 'true', label: b.textContent.trim(), running: !!BL.bench.running, result: BL.challenge.result, levels: JSON.stringify(BL.store.get('levels') || {}) }; })()");
  const free = b => !b.busy && !b.off && b.label === 'Test the design' && b.result === null;
  const heard = async () => (await J(S, 'window.__said')).filter(t => !/started$/.test(t));
  await go(S, 'challenge'); const lv = (await btn()).levels;
  // Keep Reset, the snapshot and Stop in the same browser turn. A short test
  // can finish between separate CDP calls before Stop has a chance to act.
  const on = await duringTest(S, `BL.bench.clearTallies(); const b = document.getElementById('btn-test');
    const snapshot = { busy: BL.challenge.busy, running: BL.bench.running, off: b.disabled || b.getAttribute('aria-disabled') === 'true' };
    ${HEAR}; BL.bench.stop(); return snapshot;`);
  ok(on.busy && on.running && on.off, 'challenge: Reset counts during a test keeps the test going', JSON.stringify(on));
  await sleep(900);
  const half = await btn(), h1 = await heard(); ok(free(half), 'challenge: Stop during a test gives the test button back', JSON.stringify(half));
  ok(h1.length === 1 && h1[0] === OFF, 'challenge: a stopped test says so, once', JSON.stringify(h1));
  await S.eval(HEAR); await S.eval('BL.bench.run(20000)'); await S.waitFor('!BL.bench.running', 60000); await sleep(1800);
  const h2 = await heard(), r2 = await J(S, 'BL.challenge.result');
  ok(h2.length === 1 && /^Run finished/.test(h2[0]) && r2 === null, 'challenge: the run after a stopped test is not judged as the test', JSON.stringify([h2, r2]));
  await duringTest(S, 'BL.bench.resetScene(); return true;'); await sleep(300);
  const ed = await btn(); ok(free(ed) && ed.levels === lv, 'challenge: an edit during a test calls it off', JSON.stringify(ed));
  await S.eval(HEAR); await duringTest(S, "BL.bench.drag = { tool: BL.bench.tool, start: [0, 0], end: [0, 0], last: null, changed: true, shape: 'rect' }; return true;");
  await S.waitFor('!BL.challenge.busy', 90000).catch(() => {}); await sleep(1800); const mid = await btn(), h3 = await heard(); await S.eval('BL.bench.drag = null; true');
  ok(free(mid) && mid.levels === lv && h3.length === 1 && h3[0] === OFF, 'challenge: a design still being changed when its run ends is not judged, and that is said once', JSON.stringify([mid, h3]));
  await S.eval('(() => { const G = BL.G; G.__real = G.evaluate; G.evaluate = function () { const r = G.__real.apply(G, arguments); r.close = true; return r; }; return true; })()');
  const rd = await duringTest(S, 'BL.bench.clearTallies(); return BL.challenge.rounds;', 'BL.challenge.rounds === 2', 60000); await S.eval('BL.bench.stop(); BL.G.evaluate = BL.G.__real; true'); await sleep(200);
  ok(rd === 1, 'challenge: Reset counts in an extra round starts again at the first round', rd);
  const withRef = await S.eval('(G => (G.LEVELS.find(G.needsReference) || {}).id || "")(BL.G)');
  ok(!!withRef, 'there is a challenge with a reference to work out');
  if (withRef) {
    const R = 'challenge-' + withRef;
    await go(S, R); await S.eval('BL.challenge.test()'); const r0 = await btn(); await S.eval('BL.bench.run(20000)'); await sleep(200); const r1 = await btn();
    ok(r0.busy && !r0.running && free(r1), 'challenge with a reference: Run while the reference is worked out calls the test off', JSON.stringify([r0, r1]));
    await S.waitFor('!BL.bench.running', 60000); await sleep(300); ok((await J(S, 'BL.challenge.result')) === null, 'challenge with a reference: that run is not judged as the test');
    // a real mouse button, held down on the bench from the reference run to the end of the test
    await go(S, R); const box = await J(S, '(() => { const r = BL.bench.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()');
    const mouse = (type, x, y, held) => S.send('Input.dispatchMouseEvent', { type: type, x: x, y: y, button: type === 'mouseMoved' && !held ? 'none' : 'left', buttons: held ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    let at = null;
    for (let i = 1; i < 14 && !at; i++) for (let j = 1; j < 10 && !at; j++) {
      const x = Math.round(box.x + box.w * i / 14), y = Math.round(box.y + box.h * j / 10); await mouse('mouseMoved', x, y);
      if (await S.eval('(() => { const b = BL.bench, c = b.hover; return !!(c && b.canEdit(c[0], c[1])); })()')) at = [x, y];
    }
    ok(!!at, 'challenge with a reference: there is a cell to draw on');
    if (at) {
      await S.eval('BL.challenge.test()'); await mouse('mousePressed', at[0], at[1], true); await mouse('mouseMoved', at[0] + 4, at[1] + 4, true);
      const held = await J(S, '({ drag: !!BL.bench.drag, running: !!BL.bench.running, busy: BL.challenge.busy })');
      await S.waitFor('!BL.challenge.busy', 90000).catch(() => {}); const d = await btn(); await mouse('mouseReleased', at[0] + 4, at[1] + 4); await sleep(300);
      ok(held.drag && held.busy && !held.running && free(d) && d.levels === lv, 'challenge with a reference: a stroke held down through the test is not judged', JSON.stringify([held, d]));
    }
    await S.eval('BL.challenge.test()'); await S.waitFor('!BL.challenge.busy', 120000).catch(() => {}); ok(!!(await J(S, 'BL.challenge.result')), 'challenge with a reference: the test can be started again and gives its verdict');
    await go(S, R); await S.eval('BL.challenge.test()'); const w0 = await J(S, '({ job: !!BL.sim.cur, running: !!BL.bench.running })'); await S.eval("BL.go('about')"); await sleep(600);
    ok(w0.job && !w0.running && !(await S.eval('!!BL.sim.cur')), 'challenge with a reference: leaving the page ends the reference run', JSON.stringify(w0));
  }
  }
} finally { await S.close(); }

// ------------------------------------------------------------------------------------------------------ 375 x 812
const P = await B.launch({ width: 375, height: 812, dpr: 1 });
// These checks observe animation; do not inherit the desktop's reduced-motion preference.
await P.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
try {
  await P.open(page, 'home'); await prime(P);
  await go(P, 'bench-pdd');
  await P.eval(`BL.bench.run(6000000)`); await sleep(700);
  const tab = await J(P, `(() => { const t = document.getElementById('tab-run'); return t ? { text: t.textContent.trim(), label: t.getAttribute('aria-label') || '' } : null; })()`);
  ok(!!tab && /Stop/.test(tab.text + ' ' + tab.label), 'at 375: the bottom bar\'s Run reads Stop during a run', JSON.stringify(tab));
  await P.eval(`BL.bench.stop()`); await sleep(400);
  const tab2 = await J(P, `(() => { const t = document.getElementById('tab-run'); return t ? t.textContent.trim() : null; })()`);
  ok(tab2 && /Run/.test(tab2) && !/Stop/.test(tab2), 'at 375: and Run again after the stop', tab2);
  for (const r of ['bench-pdd', 'bench-ere']) await lettering(P, r, '375:');
  // the bench with its own toolbar on a phone: the switches wrap inside the row, nothing passes its edge
  await P.open(page, 'mrl-ere'); await P.waitFor('!!(BL.bench && BL.bench.mounted && BL.bench.sk)', 30000); await sleep(1200);
  const po = await J(P, `(() => { const tb = BL.bench.toolbar, R = tb.getBoundingClientRect(), root = BL.bench.root; return { over: tb.scrollWidth - tb.clientWidth, root: root.scrollWidth - root.clientWidth, out: Array.from(tb.querySelectorAll('button')).filter(b => { const r = b.getBoundingClientRect(); return !b.getClientRects().length || r.right > R.right + 0.5 || r.left < R.left - 0.5; }).map(b => b.id || b.textContent) }; })()`);
  ok(po.over <= 1 && po.root <= 1 && po.out.length === 0, 'at 375: the bench with its own toolbar keeps every tool inside the row', JSON.stringify(po));
  await P.open(page, 'machines-room'); await P.waitFor('!!(BL.machlab && BL.machlab.roomState && BL.machlab.roomState())', 30000); await sleep(2000);
  if (await P.eval('BL.machlab.roomState().gl')) {
    const cap = await J(P, `(() => { const c = document.querySelector('.mach-inset .gl-inset-cap'), g = document.querySelector('.mach-inset-out polygon').getBoundingClientRect(), r = c.getBoundingClientRect(), f = c.parentNode.getBoundingClientRect(); return { h: r.height, line: parseFloat(getComputedStyle(c).fontSize) * 2, cut: c.scrollWidth > c.clientWidth + 1, inside: r.right <= f.right && r.left >= f.left, clear: r.bottom <= g.top + 1 }; })()`);
    ok(cap.h <= cap.line && !cap.cut && cap.inside && cap.clear, 'at 375: the caption of the beam\'s-eye view is one whole line above the field', JSON.stringify(cap));
  }
} finally { await P.close(); }

console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed');
process.exit(fails ? 1 : 0);
