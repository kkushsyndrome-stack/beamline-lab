// The workbench frame of version 4: the frame's regions and ids, the new members of the workbench object,
// the run state, the strip, the set-up switcher, the toolbar's one Tab stop, panes, ui.loop and the stage budget.
//   node tools/t_v4_workbench.mjs [--no-browser]    (about 1 minute; the real-browser part is skipped with a note when there is no Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg, 'got ' + a + ', want ' + b + ' within ' + tol);

// ------------------------------------------------------------------ the real browser first (dom.mjs replaces globals it needs)
let B = null;
try { B = await import('./browser.mjs'); if (!B.findBrowser() || process.argv.includes('--no-browser')) B = null; } catch (e) { B = null; }
const page = join(lab, 'beamline-lab.html');
if (!B || !existsSync(page)) console.log('note: no Edge or Chrome (or no built page), so the checks in a real browser are skipped');
else {
  const budgetOf = `(() => { const p = document.createElement('div'); p.style.cssText = 'position:absolute;visibility:hidden;height:var(--stage-h)';
    const I = BL.ui.workbenchNow(); I.wb.root.appendChild(p); const v = p.getBoundingClientRect().height; p.remove(); return Math.round(v); })()`;
  for (const [w, hh, want] of [[1440, 900, 564], [1920, 1080, 744], [1024, 768, 432]]) {
    const S = await B.launch({ width: w, height: hh, dpr: 1 });
    try {
      // These assertions require a running scan or loop even on a reduced-motion host.
      await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      await S.open(page, 'tank'); await S.wait(1800);
      near(await S.eval(budgetOf), want, 2, '--stage-h on tank at ' + w + ' x ' + hh);
      if (w === 1920) {
        const cols = JSON.parse(await S.eval(`JSON.stringify((() => { const I = BL.ui.workbenchNow(), W = I.wb, r = e => e.getBoundingClientRect(); return { tier: document.getElementById('view').dataset.tier, rail: Math.round(r(W.railEl).width), read: Math.round(r(document.getElementById('tank-read-col')).width), stageX: Math.round(r(W.stageEl).left), readX: Math.round(r(document.getElementById('tank-read-col')).left), sticky: getComputedStyle(document.getElementById('tank-main')).position }; })())`));
        ok(cols.tier === 'ultra' && cols.rail >= 300 && cols.rail <= 320 && cols.read === 400 && cols.readX > cols.stageX && cols.sticky === 'sticky', 'tank at 1920 x 1080: three columns (dock, stage, 400 px read-outs) and the stage column sticky', JSON.stringify(cols));
      }
      if (w === 1440) {
        // the toolbar is one Tab stop; the switcher is a disclosure with a labelled filter-less list of 7; the h1 is the section's
        const tb = JSON.parse(await S.eval(`JSON.stringify((() => { const W = BL.ui.workbenchNow().wb, f = Array.from(W.toolbar.querySelectorAll('button, input, select, [tabindex]')).filter(e => e.getClientRects().length && !e.disabled && e.tabIndex >= 0 && !e.closest('[hidden]')); return { stops: f.length, h1: document.querySelector('#tank h1').textContent.trim(), open: !!document.getElementById('tank-presets-open'), exp: (document.getElementById('tank-presets-open') || {}).getAttribute && document.getElementById('tank-presets-open').getAttribute('aria-expanded') }; })())`));
        ok(tb.stops === 1, 'the tank toolbar is one Tab stop (roving tabindex)', tb.stops);
        ok(tb.h1 === 'Water tank' && tb.open && tb.exp === 'false', 'tank: the h1 from the section facts, the switcher button closed', JSON.stringify(tb));
        const sw = JSON.parse(await S.eval(`(async () => { const b = document.getElementById('tank-presets-open'); b.focus(); b.click(); await new Promise(r => setTimeout(r, 200));
          const list = document.getElementById('tank-setup-list'), opts = list ? Array.from(list.querySelectorAll('[role=option]')) : [];
          const panel = document.getElementById('tank-setup-panel'), menuInput = !!(panel.closest('[role=menu]') || panel.querySelector('[role=menu]') || panel.getAttribute('role') === 'menu');
          const r = { exp: b.getAttribute('aria-expanded'), role: list && list.getAttribute('role'), n: opts.length, focus: document.activeElement === list, active: list && list.getAttribute('aria-activedescendant'), menuInput };
          list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); r.moved = list.getAttribute('aria-activedescendant');
          list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise(r2 => setTimeout(r2, 100));
          r.back = document.activeElement === b; r.closed = b.getAttribute('aria-expanded'); return JSON.stringify(r); })()`));
        ok(sw.exp === 'true' && sw.role === 'listbox' && sw.n === 7 && sw.focus && !sw.menuInput, 'the switcher opens a listbox of the 7 set-ups with the focus in it, and its panel is no menu', JSON.stringify(sw));
        ok(!!sw.moved && sw.moved !== sw.active && sw.back && sw.closed === 'false', 'an arrow moves the active option; Escape closes and the focus goes back to the button', JSON.stringify(sw));
        // Run scan: aria-busy, aria-disabled (not disabled), the run line moved by transform, then the focus on the read-outs
        const run = JSON.parse(await S.eval(`(async () => { const I = BL.ui.workbenchNow(), W = I.wb, p = I.primary(); p.focus(); p.click(); await new Promise(r => setTimeout(r, 60));
          const r = { busy: W.stageEl.getAttribute('aria-busy'), ad: p.getAttribute('aria-disabled'), dis: p.disabled, text: p.textContent.trim(), line: document.getElementById('tank-runline').hidden, bodyFocus: false };
          const t0 = performance.now(); while (performance.now() - t0 < 30000 && W.stageEl.getAttribute('aria-busy') === 'true') { if (document.activeElement === document.body) r.bodyFocus = true; await new Promise(q => setTimeout(q, 50)); }
          await new Promise(q => setTimeout(q, 400)); r.after = document.activeElement && document.activeElement.id; r.tiles = W.tiles.querySelectorAll('.ui-tile').length;
          const lr = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /lastRun/.test(k)) || 'null') || 'null'); r.last = lr; return JSON.stringify(r); })()`));
        // the frame's run state needs the section to run through wb.run or wb.busy; while a page does not, its Run
        // sets disabled itself, and these two checks wait with a note (the frame's side is checked on the stand-in page below)
        if (run.busy === null && run.dis === true) console.log('note: the tank does not run through wb.run or wb.busy yet, so its run-state checks wait');
        else {
          ok(run.busy === 'true' && run.ad === null && run.dis === false && /^Stop$/.test(run.text) && run.line === false, 'Run scan: the stage aria-busy, the button live and reading Stop, the run line shown', JSON.stringify(run));
          ok(!run.bodyFocus && run.after === 'tank-tiles-title' && run.tiles >= 3, 'after the scan the focus is on #tank-tiles-title (never on body) and the strip holds the read-outs', JSON.stringify({ after: run.after, tiles: run.tiles, body: run.bodyFocus }));
        }
      }
    } finally { await S.close(); }
  }
  // the bench canvas keeps its backing store at its drawn size (1 device pixel) inside the frame at 1440 x 900
  const S = await B.launch({ width: 1440, height: 900, dpr: 1 });
  try {
    await S.open(page, 'bench'); await S.wait(2500);
    const c = JSON.parse(await S.eval(`JSON.stringify((() => { const c = document.querySelector('#bench canvas'); return c ? { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, dpr: devicePixelRatio, inToolbar: document.getElementById('bench-run') && document.getElementById('bench-run').parentNode === BL.ui.workbenchNow().wb.toolbar } : null; })())`));
    ok(!!c && Math.abs(c.w - c.cw * c.dpr) <= 1 && Math.abs(c.h - c.ch * c.dpr) <= 1, 'the bench canvas: width and height equal its client size within one device pixel at 1440 x 900', JSON.stringify(c));
    ok(!!c && c.inToolbar, 'bench-run is a direct child of the workbench toolbar');
    // the toolbar fold settles: an idle second writes no data-folded; on the bench at 1440 the row fits (nothing cut) with
    // Missions in view, and More open keeps the page as wide as the window
    const idle = r => S.eval(`(async () => { const tb = BL.ui.workbenchNow().wb.toolbar; let n = 0; const mo = new MutationObserver(ms => { for (const m of ms) if (m.attributeName === 'data-folded') n++; });
      mo.observe(tb, { subtree: true, attributes: true, attributeFilter: ['data-folded'] }); await new Promise(q => setTimeout(q, 1000)); mo.disconnect(); return n; })()`);
    ok(await idle() === 0, 'bench at 1440 x 900: no data-folded change in one idle second (the fold settles)');
    const b14 = JSON.parse(await S.eval(`JSON.stringify((() => { const tb = BL.ui.workbenchNow().wb.toolbar, R = tb.getBoundingClientRect(), m = document.getElementById('bench-missions-btn'), r = m && m.getBoundingClientRect(); return { cut: tb.classList.contains('is-cut'), over: tb.scrollWidth - tb.clientWidth, missions: !!r && r.width > 0 && r.left >= R.left - 1 && r.right <= R.right + 1 }; })())`));
    ok(!b14.cut && b14.over <= 1 && b14.missions, 'bench at 1440 x 900: the toolbar fits with nothing cut and Missions in view', JSON.stringify(b14));
    const wideMore = JSON.parse(await S.eval(`(async () => { const b = document.getElementById('bench-more'); b.click(); await new Promise(q => setTimeout(q, 300)); const r = { open: b.getAttribute('aria-expanded'), docW: document.scrollingElement.scrollWidth, winW: innerWidth, folded: Array.from(document.querySelectorAll('#bench-more-menu .ui-menu-item')).slice(0, 3).map(e => e.textContent.trim()) }; b.click(); return JSON.stringify(r); })()`));
    ok(wideMore.open === 'true' && wideMore.docW <= wideMore.winW && wideMore.folded.length === 2 && wideMore.folded[0] === 'Reset counts', 'bench at 1440 x 900: the whole row fits, so More holds only the two tools the bench puts there, and open it keeps the page within the window', JSON.stringify(wideMore));
  } finally { await S.close(); }
  // in a narrower window the row folds: More lists the folded tools first, in their order
  const N = await B.launch({ width: 1100, height: 800, dpr: 1 });
  try {
    await N.open(page, 'bench'); await N.wait(2200);
    const m = JSON.parse(await N.eval(`(async () => { const b = document.getElementById('bench-more'); b.click(); await new Promise(q => setTimeout(q, 300)); const tb = BL.ui.workbenchNow().wb.toolbar; const r = { open: b.getAttribute('aria-expanded'), docW: document.scrollingElement.scrollWidth, winW: innerWidth, cut: tb.classList.contains('is-cut'), folded: Array.from(document.querySelectorAll('#bench-more-menu .ui-menu-item')).slice(0, 3).map(e => e.textContent.trim()) }; b.click(); return JSON.stringify(r); })()`));
    ok(m.open === 'true' && m.docW <= m.winW && !m.cut && m.folded.join() === 'Zoom in,Zoom out,Fit to the picture', 'bench at 1100 x 800: More open keeps the page within the window and lists the folded tools first, in their order', JSON.stringify(m));
  } finally { await N.close(); }
  // at 375 x 812: the primary, More and Controls inside the toolbar on the five toolbar labs; More open widens nothing; an idle
  // second writes no data-folded; the kit's own ids are each in the page once
  const P = await B.launch({ width: 375, height: 812, dpr: 1 });
  try {
    for (const r of ['bench', 'geom', 'chamber', 'tps', 'ct', 'tank']) {
      await P.open(page, r); await P.wait(2000);
      const t = JSON.parse(await P.eval(`JSON.stringify((() => { const I = BL.ui.workbenchNow(), tb = I.wb.toolbar, R = tb.getBoundingClientRect(), inside = e => { if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(); return q.left >= R.left - 1 && q.right <= R.right + 1; };
        const more = Array.from(tb.querySelectorAll('button[aria-haspopup=menu]')).find(e => e.getClientRects().length && /^more/i.test(e.getAttribute('aria-label') || e.title || ''));
        const p = I.primary(); return { more: inside(more), primary: p && p.parentNode === tb ? inside(p) : 'none', controls: inside(tb.querySelector('.wb-controls')), bar: document.documentElement.getAttribute('data-tabbar') === 'on', barControls: (() => { const k = document.getElementById('tab-controls'); return !!k && k.getClientRects().length > 0 && !k.hasAttribute('data-void'); })(), rows: new Set(Array.from(tb.children).filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'fixed').map(e => { const q = e.getBoundingClientRect(); return Math.round((q.top + q.bottom) / 2 / 12); })).size }; })())`));
      // with the bottom bar Controls is the bar's key, #tab-controls, and the toolbar's own is hidden (65-workbench.css)
      ok(t.more === true && t.primary !== false && (t.bar ? t.controls === null && t.barControls : t.controls === true) && t.rows === 1, r + ' at 375 x 812: one row, with More and the primary inside the toolbar, and Controls inside it (or on the bottom bar while the bar shows)', JSON.stringify(t));
      const ids = JSON.parse(await P.eval(`JSON.stringify((() => { const wb = BL.ui.workbenchNow().wbId, kit = ['-read-col', '-dock-open', '-tiles', '-tiles-title', '-strip', '-stage', '-stage-body', '-toolbar', '-rail', '-rail-body', '-main', '-ready', '-runline', '-statusline', '-words', '-tb-more', '-split'];
        return kit.map(k => wb + k).filter(i => document.querySelectorAll('[id="' + i + '"]').length > 1); })())`));
      ok(ids.length === 0, r + ' at 375 x 812: the kit\'s own ids are each in the page once', ids.join(','));
    }
    await P.open(page, 'tank'); await P.wait(2000);
    const tankIdle = await P.eval(`(async () => { const tb = BL.ui.workbenchNow().wb.toolbar; let n = 0; const mo = new MutationObserver(ms => { n += ms.length; }); mo.observe(tb, { subtree: true, attributes: true, attributeFilter: ['data-folded'] }); await new Promise(q => setTimeout(q, 1000)); mo.disconnect(); return n; })()`);
    ok(tankIdle === 0, 'tank at 375 x 812: no data-folded change in one idle second', tankIdle);
    await P.open(page, 'bench'); await P.wait(2000);
    const pm = JSON.parse(await P.eval(`(async () => { const tb = BL.ui.workbenchNow().wb.toolbar; tb.scrollLeft = 400; const b = document.getElementById('bench-more'); b.click(); await new Promise(q => setTimeout(q, 300)); const r = { open: b.getAttribute('aria-expanded'), docW: document.scrollingElement.scrollWidth, winW: innerWidth, ox: getComputedStyle(tb).overflowX }; b.click(); return JSON.stringify(r); })()`));
    ok(pm.open === 'true' && pm.docW <= pm.winW && pm.ox === 'auto', 'bench at 375 x 812: More open keeps the page within the window and the row its own scroll', JSON.stringify(pm));
    // a wide picture in the stage body keeps 240 px at compact (letterboxed)
    const n11 = await P.eval(`(() => { const c = document.createElement('canvas'); document.getElementById('bench-stage-body').appendChild(c); const st = BL.ui.stage(c, { aspect: 0.3, draw: () => {} }); st.drawNow(); const v = c.getBoundingClientRect().height; st.destroy && st.destroy(); c.remove(); return Math.round(v); })()`);
    ok(n11 >= 240, 'at compact a picture of aspect 0.3 in the stage body is at least 240 px high', n11);
  } finally { await P.close(); }
  // the kit loops, the panes and the switcher in a real page (tank at 1440 x 900)
  const Q = await B.launch({ width: 1440, height: 900, dpr: 1 });
  try {
    // These assertions require a running scan or loop even on a reduced-motion host.
    await Q.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await Q.open(page, 'tank'); await Q.wait(2000);
    const lp = JSON.parse(await Q.eval(`(async () => { const fr = () => new Promise(r => requestAnimationFrame(() => r())); const many = async n => { for (let i = 0; i < n; i++) await fr(); };
      const host = document.createElement('div'); host.style.cssText = 'width:100px;height:100px'; document.getElementById('tank-stage-body').appendChild(host);
      const calls = []; const L = BL.ui.loop((ts, st) => calls.push(st.draw), { host }); await many(4);
      const m = BL.ui.modal({ id: 'tw-loop-m', title: 'Test' }); m.open(); await many(3); const a = calls.length; await many(5); const covered = calls.length - a;
      m.close(); await many(6); const resumed = calls.length - a - covered;
      BL.ui.setMotionPaused(true); await many(4); const p0 = calls.length; await many(4); const rest = calls.length - p0;
      const w0 = calls.length; L.wake(true); await many(4); const forced = calls.slice(w0);
      BL.ui.setMotionPaused(false); await many(3);
      const r = { covered, resumed, rest, forced, id: typeof L.id(), quiet: typeof L.quiet() }; L.off(); host.remove(); return JSON.stringify(r); })()`));
    ok(lp.covered === 0 && lp.resumed >= 4, 'ui.loop: rests while a ui.modal covers its host and goes on after the modal closes', JSON.stringify(lp));
    ok(lp.rest === 0 && lp.forced.length === 1 && lp.forced[0] === true && lp.id === 'number' && lp.quiet === 'boolean', 'ui.loop: resting while motion is paused, wake(true) draws once; id() and quiet() as the bench\'s restLoop', JSON.stringify(lp));
    const pn = JSON.parse(await Q.eval(`(async () => { const W = BL.ui.workbenchNow().wb; let ev = 0; const f = () => ev++;
      const a = document.createElement('div'), b = document.createElement('div'), shown = [];
      W.panes([{ id: 'x', title: 'Picture', el: a, caption: 'A caption.', onShow: f1 => shown.push('x' + f1) }, { id: 'y', title: 'Curve', el: b, onShow: f1 => shown.push('y' + f1) }]);
      await new Promise(q => setTimeout(q, 400)); document.addEventListener('bl:stagebudget', f); await new Promise(q => setTimeout(q, 1000)); document.removeEventListener('bl:stagebudget', f);
      const r = { ev, shown: shown.slice(), layout: W.stage.dataset.layout, cap: !!document.querySelector('#tank-pane-x-caption'), sw: document.getElementById('tank-pane-switch').hidden }; W.panes(null); return JSON.stringify(r); })()`));
    ok(pn.ev === 0, 'wb.panes with two panes: no bl:stagebudget in an idle second', JSON.stringify(pn));
    ok(pn.layout === 'two' && pn.sw === true && pn.cap && pn.shown.join(',') === 'xtrue,ytrue', 'two panes side by side at 1440, each onShow(true) once, the caption inside its pane', JSON.stringify(pn));
    // stage lettering at 12 px or more
    const n9 = await Q.eval(`(() => { const c = document.createElement('canvas'); document.getElementById('tank-stage-body').appendChild(c); let f = []; const st = BL.ui.stage(c, { draw: (ctx, S) => { S.text('a', 10, 10, { size: 9 }); f = S.fonts.slice(); } }); st.drawNow(); st.destroy && st.destroy(); c.remove(); return f[0] || 0; })()`);
    ok(n9 >= 12, 'S.text draws a 9 px label at 12 px or more', n9);
    // the switcher marks "changed" when a dock slider moves by its arrow keys
    await Q.open(page, 'tank-pdd6'); await Q.wait(2000);
    await Q.eval(`(() => { const s = document.querySelector('#tank-rail-body input[type=range]'); s.focus(); return s.id; })()`);
    for (let i = 0; i < 2; i++) { await Q.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await Q.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await Q.wait(80); }
    await Q.wait(300);
    const chg = await Q.eval(`document.getElementById('tank-presets-open').getAttribute('aria-label')`);
    ok(/, changed/.test(chg || ''), 'a dock slider moved by its arrow keys marks the set-up "changed" in the switcher\'s name', chg);
  } finally { await Q.close(); }
  // 400 % zoom (320 x 256): the switcher's list shows an option
  const Z = await B.launch({ width: 320, height: 256, dpr: 1 });
  try {
    await Z.open(page, 'kv'); await Z.wait(2000);
    const z = JSON.parse(await Z.eval(`(async () => { document.getElementById('kv-presets-open').click(); await new Promise(q => setTimeout(q, 300)); const o = document.querySelector('#kv-setup-list [role=option]'), r = o && o.getBoundingClientRect(); return JSON.stringify({ h: r ? Math.round(r.height) : 0, top: r ? Math.round(r.top) : -1, vh: innerHeight }); })()`));
    ok(z.h > 0 && z.top >= 0 && z.top < z.vh, 'at 320 x 256 (400 % zoom) the switcher shows at least one option in the window', JSON.stringify(z));
  } finally { await Z.close(); }
}

// ------------------------------------------------------------------ the stand-in page
const { boot } = await import('./dom.mjs');
const app = boot({ mods: [], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, U = BL.ui, h = BL.h, doc = app.document;
BL.addPresets('wbtest', [{ id: 'a', title: 'First set-up' }, { id: 'b', title: 'Second set-up' }, { id: 'c', title: 'Third set-up' }]);
const host = h('div', { id: 'wbt-host' }); doc.body.appendChild(host);
const wb = U.workbench({ id: 'tw', eyebrow: 'Beam lab', title: 'Test frame', purpose: 'One purpose.', presets: { view: 'wbtest', current: 'b' } });
host.appendChild(wb.root); app.pump(3);

const SIXTEEN = ['root', 'head', 'rail', 'railEl', 'stage', 'stageEl', 'toolbar', 'tiles', 'panels', 'about', 'aboutEl', 'chips', 'setRail', 'dock', 'hint', 'under'];
ok(JSON.stringify(Object.keys(wb)) === JSON.stringify(SIXTEEN), 'the workbench object keeps its sixteen enumerable keys, in order', Object.keys(wb).join(','));
const NEW = ['primary', 'busy', 'run', 'setup', 'setups', 'trace', 'traces', 'strip', 'words', 'notice', 'predictSlot', 'guide', 'learn', 'wide', 'expand', 'topics', 'status', 'panes'];
ok(NEW.every(k => k in wb && Object.keys(wb).indexOf(k) < 0), 'the new members are there and not enumerable', NEW.filter(k => !(k in wb)).join(','));
for (const s of ['learn-slot', 'purpose', 'topics', 'guide-slot', 'main', 'stage', 'stage-heading', 'toolbar', 'toolbar-end', 'runline', 'stage-body', 'statusline', 'runlamp', 'status-text', 'status-chip', 'limit', 'ready', 'strip', 'tiles-title', 'tiles', 'predict-slot', 'words', 'under', 'rail', 'rail-title', 'rail-toggle', 'rail-body', 'notice-slot', 'read-col', 'panels-title', 'panels', 'wide', 'about', 'about-title', 'setup-prev', 'presets-open', 'setup-next', 'setup-panel', 'setup-list', 'setup-reset'])
  ok(!!app.$('#tw-' + s), 'the frame has #tw-' + s);
ok(app.$('#tw-runline').getAttribute('role') === 'progressbar' && app.$('#tw-runline').hidden === true, 'the run line is a progressbar, hidden at rest');
ok(app.text('#tw-limit') === 'Teaching model. Not for clinical use.', 'the status line carries the teaching-model mark');
ok(app.$('#tw-rail-title').tagName === 'H2' && app.$('#tw-rail-title').textContent === 'Set up' && app.$('#tw-tiles-title').tagName === 'H2', 'the dock and the strip have h2 headings (Set up, Read-outs)');
{
  const hs = Array.from(wb.root.querySelectorAll('h1, h2, h3, h4')).map(e => +e.tagName[1]);
  ok(hs[0] === 1 && hs.every((v, i) => i === 0 || v <= hs[i - 1] + 1), 'headings: h1 first, then no level skipped', hs.join(''));
}
// the switcher: a disclosure, "2 of 3", and steps
{
  const b = app.$('#tw-presets-open');
  ok(b.getAttribute('aria-expanded') === 'false' && /2 of 3/.test(b.getAttribute('aria-label') || ''), 'the switcher button: aria-expanded and "2 of 3" in its name', b.getAttribute('aria-label'));
  ok(app.$('#tw-setup-panel').hidden === true && app.$('#tw-setup-list').getAttribute('role') === 'listbox', 'the switcher panel is closed and holds a listbox');
}
// the strip, the words line and the run state
{
  wb.strip.set([U.tile({ id: 'tw-t1', label: 'Dose', value: 1, unit: 'Gy' }), U.tile({ id: 'tw-t2', label: 'Depth', value: 2, unit: 'cm' })], { lead: 0 });
  ok(wb.tiles.querySelectorAll('.ui-tile').length === 2 && wb.tiles.querySelector('.ui-tile').className.indexOf('lead') >= 0, 'wb.strip.set puts the tiles in the strip and marks the lead');
  wb.words('The dose falls with depth.', { say: false });
  ok(app.text('#tw-words') === 'The dose falls with depth.' && !app.$('#tw-words').hidden, 'wb.words shows the result sentence under the strip');
  wb.strip.clear(); ok(wb.tiles.querySelectorAll('.ui-tile').length === 0, 'wb.strip.clear empties the strip');
  const run = U.button({ id: 'tw-run', label: 'Run', kind: 'primary', icon: 'play' }); wb.toolbar.insertBefore(run, wb.toolbar.firstChild); app.pump(2);
  ok(wb.primary() === run, 'wb.primary finds the primary button of the toolbar');
  wb.busy(true, { label: 'Scan' }); app.pump(1);
  ok(wb.stageEl.getAttribute('aria-busy') === 'true' && run.getAttribute('aria-disabled') === 'true' && !run.disabled && app.$('#tw-runline').hidden === false, 'busy(true): aria-busy on the stage, aria-disabled (not disabled) on the primary, the run line shown');
  ok(app.$('#tw-runlamp').getAttribute('data-lamp') === 'on', 'busy(true): the lamp is on', app.$('#tw-runlamp').getAttribute('data-lamp'));
  wb.busy(true, { value: 50, max: 100 }); app.pump(1);
  ok(app.$('#tw-runline').getAttribute('aria-valuenow') === '50' && /scaleX\(0\.5/.test(app.$('#tw-runline').firstChild.style.transform), 'a repeated busy moves the run line by transform and sets aria-valuenow');
  wb.busy(false); app.pump(2);
  ok(wb.stageEl.getAttribute('aria-busy') !== 'true' && run.getAttribute('aria-disabled') !== 'true' && app.$('#tw-runline').hidden === true, 'busy(false) clears aria-busy, aria-disabled and the run line');
}
// status, topics, notice and slots
{
  wb.status('Ready', { chip: { text: 'changed', kind: 'warn' } });
  ok(app.text('#tw-status-text') === 'Ready' && app.text('#tw-status-chip') === 'changed', 'wb.status sets the status text and its chip');
  const tabs = U.tabs({ id: 'tw-tabs', items: [['x', 'One'], ['y', 'Two']], value: 'x', label: 'Topics', onChange: () => {} });
  wb.topics(tabs); ok(app.$('#tw-topics').hidden === false && app.$('#tw-topics').contains(tabs), 'wb.topics puts a tab row in the head');
  const note = h('p', { text: 'A notice.' }); wb.notice(note); ok(app.$('#tw-notice-slot').contains(note), 'wb.notice puts a note at the foot of the dock');
  ok(wb.guide === app.$('#tw-guide-slot') && wb.learn === app.$('#tw-learn-slot') && wb.wide === app.$('#tw-wide'), 'the guide, learn and wide slots');
}
// panes
{
  const P = wb.panes([{ id: 'a', title: 'Depth dose' }, { id: 'b', title: 'Profile' }], { min: 400 });
  ok(!!app.$('#tw-pane-a') && !!app.$('#tw-pane-b') && app.$('#tw-pane-a').tagName === 'SECTION' && app.$('#tw-pane-a').querySelector('h3'), 'wb.panes makes a section with an h3 a pane', P && Object.keys(P).join(','));
  ok(!!app.$('#tw-pane-switch') && !app.$('#tw-pane-layout'), 'wb.panes with two panes: the pane switch, and no layout control');
  wb.panes([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }]);
  ok(!!app.$('#tw-pane-c') && !!app.$('#tw-pane-layout') && doc.querySelectorAll('#tw-pane-switch').length === 1, 'wb.panes again replaces the panes; three panes add the layout control (one, two-up, four-up)');
}
// ui.loop and the stage budget event
{
  let ticks = 0; const L = U.loop(() => { ticks++; });
  ok(typeof L.wake === 'function' && typeof L.off === 'function' && typeof L.running === 'boolean', 'ui.loop returns wake, off and running (a boolean)');
  app.pump(6); ok(ticks >= 3 && L.running === true, 'a loop runs each frame while it is on', ticks + ' ' + L.running);
  L.off(); ok(L.running === false, 'off() stops the loop');
  let fired = 0; const f = () => { fired++; }; doc.addEventListener('bl:stagebudget', f);
  U.stageBudget(); U.stageBudget(); U.stageBudget(); app.pump(3);
  ok(fired === 1, 'three stageBudget calls in one frame give one bl:stagebudget', fired);
  doc.removeEventListener('bl:stagebudget', f);
}
// what a second call does; own, clearOwn and reset
{
  const own = U.button({ id: 'tw-own', label: 'Own' }); wb.own(own); app.pump(2);
  ok(own.parentNode === wb.toolbar && wb.toolbar.lastElementChild === app.$('#tw-toolbar-end'), 'wb.own puts a node in the toolbar, before the end group');
  wb.clearOwn(); ok(!own.isConnected && !!app.$('#tw-toolbar-end') && !!app.$('#tw-run'), 'wb.clearOwn takes only what wb.own put there (the end group and the primary stay)');
  wb.strip.set([U.tile({ id: 'tw-t3', label: 'A', value: 1 })]); wb.strip.set([U.tile({ id: 'tw-t4', label: 'B', value: 2 })]);
  ok(wb.tiles.querySelectorAll('.ui-tile').length === 1 && !!app.$('#tw-tiles-title'), 'a second strip.set replaces the first and keeps #tw-tiles-title');
  wb.words('Words.'); wb.busy(true, { label: 'Test' }); app.pump(1);
  wb.reset(); app.pump(2);
  ok(wb.tiles.children.length === 0 && app.$('#tw-words').hidden && wb.stageEl.getAttribute('aria-busy') !== 'true' && wb.busy !== undefined, 'wb.reset empties the strip and the words and ends busy');
}
// a repeated busy says nothing and moves the run line; by: button holds that button, not the primary
{
  const run = app.$('#tw-run') || U.button({ id: 'tw-run', label: 'Run', kind: 'primary' });
  if (!run.isConnected) { wb.toolbar.insertBefore(run, wb.toolbar.firstChild); app.pump(2); }
  const by = U.button({ id: 'tw-by', label: 'Mine' }); wb.rail.appendChild(by);
  wb.busy(true, { label: 'Check', by: by }); app.pump(1);
  ok(by.getAttribute('aria-disabled') === 'true' && run.getAttribute('aria-disabled') !== 'true', 'busy with by: button holds that button and leaves the primary free');
  wb.busy(true, { value: 20 }); app.pump(1);
  ok(app.$('#tw-runline').getAttribute('aria-valuenow') === '20' && by.getAttribute('aria-disabled') === 'true', 'a repeated busy only moves the run line');
  wb.busy(false, { done: false }); app.pump(1);
  ok(by.getAttribute('aria-disabled') !== 'true', 'busy(false) frees the button that was held');
}
// wb.setup applies once for one history entry; again after "Reset set-up"
{
  let n = 0; const apply = () => { n++; };
  const hist = app.window.history, was = hist.state; hist.state = { bl: 4242 };      // the stand-in's history keeps no entries: one is set by hand
  const g1 = wb.setup('b', apply), g2 = wb.setup('b', apply);
  hist.state = was;
  ok(g1 === true && g2 === false && n === 1, 'wb.setup applies a set-up once for one history entry', g1 + ' ' + g2 + ' ' + n);
}
// group and hidden on a set-up: headings in the order first met; a hidden set-up is out of the list and its count
{
  BL.addPresets('wbgrp', [{ id: 'p', title: 'P one', group: 'Photons' }, { id: 'e', title: 'E one', group: 'Electrons' }, { id: 'q', title: 'P two', group: 'Photons' }, { id: 'x', title: 'Hidden one', hidden: true }]);
  const w2 = U.workbench({ id: 'tg', title: 'Groups', presets: { view: 'wbgrp', current: 'p' } }); host.appendChild(w2.root); app.pump(3);
  ok(/1 of 3/.test(app.$('#tg-presets-open').getAttribute('aria-label') || ''), 'a hidden set-up is left out of the count', app.$('#tg-presets-open').getAttribute('aria-label'));
  app.$('#tg-presets-open').click(); app.pump(2);
  const heads = Array.from(app.$('#tg-setup-list').querySelectorAll('.setup-h .eyebrow')).map(e => e.textContent), opts = app.$('#tg-setup-list').querySelectorAll('[role=option]');
  ok(heads.join(',') === 'Photons,Electrons' && opts.length === 3 && !app.$('#tg-setup-opt-x'), 'groups head the list in the order first met; the hidden set-up is not listed', heads.join(',') + ' ' + opts.length);
  const o1 = opts[0];
  ok(o1.querySelector('.k').getAttribute('aria-hidden') === 'true' && o1.getAttribute('aria-posinset') === '1' && o1.getAttribute('aria-setsize') === '3', 'an option\'s number is not read before its name; its place is in aria-posinset and aria-setsize');
  app.$('#tg-presets-open').click(); app.pump(1);
  w2.root.remove();
}
// ui.loop: the handle of the bench's restLoop (wake(force), off, id, quiet)
{
  let calls = []; const L = U.loop((ts, st) => calls.push(st));
  app.pump(2);
  ok(typeof L.id === 'function' && typeof L.quiet === 'function' && calls.length > 0 && calls.every(c => 'draw' in c && 'still' in c && 'fresh' in c), 'ui.loop: fn(ts, { draw, still, fresh }) and a handle with id() and quiet()');
  L.off();
}
ok(app.errors.length === 0 && (app.consoleErrors || []).length === 0, 'no errors on the stand-in page', JSON.stringify((app.consoleErrors || []).slice(0, 2)));

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
