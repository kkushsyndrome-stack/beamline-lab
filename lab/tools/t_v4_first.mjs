// The first run, in a real browser, from an empty store:
//   chooser -> pathway -> a tour of four cards (each at most 25 words with its title) -> the first run in the lab the tour ends in.
//   - every card has its hole on a visible, unclipped target (inside the window, not under another element), the card does not
//     cover the hole, the hole holds the whole target; at 375 x 812 the targets are the Menu key of the bottom bar, Display, the
//     set-up switcher and the Run key; at 1440 x 900 the sidebar, Display, the switcher and the toolbar's Run;
//   - the last card sits on Run, the page behind it is live, and pressing Run is the tour's last step: it ends and the run starts;
//   - Escape leaves at any card and the focus returns to where it was before the tour (or the page heading);
//   - the same walk with key events only (Tab, Enter, Escape; no pointer), at 375 x 812;
//   - the last card is said once (the status region) and described to Run; Tab goes round Run, Back and Skip; the left arrow on Run is
//     Back; pressing Run by a real pointer press, by Enter and by Ctrl+Enter (at both sizes) ends the tour and the focus is not lost;
//   - all three pathways (ROMP, DIMP, health physics) get four cards ending on a Run that starts something;
//   - 320 x 256 (400 per cent zoom): no card covers its target, the last card keeps Run in reach;
//   - the tour ends when the page changes under it (g h on the last card, the browser's Back on card 3), and it follows a window that
//     turns or resizes (1440 to 375 and back) with its hole on the new Run;
//   - forced colours: the hole has an outline of its own;
//   - after that first run at 375 x 812 the lab meets the first-view rule (tools/t_v4_fold.mjs; a lab with an entry in
//     tools/v4_fold_known for 375 x 812 is reported as a note, not a failure: its own package owns that);
//   - the keyboard list names r, Shift+r, Ctrl+Enter, [ and ].
//   node tools/t_v4_first.mjs [--page <file or URL>] [--shots <folder>]   (about 90 s; skipped with a note when there is no Edge or Chrome)
// With --shots <folder> the photographs of the package are written there (firstrun__..., dark).
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';
import { judge } from './t_v4_fold.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const note = m => console.log('note: ' + m);
const argv = process.argv.slice(2), arg = k => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : ''; };
const page = arg('--page') || join(lab, 'beamline-lab.html'), shots = arg('--shots');
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the first run was not checked'); process.exit(0); }

const KEYS = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'], g: [71, 'KeyG'], h: [72, 'KeyH'] };
// a new browser with an empty store, dark, the size asked for (a phone below 768 px)
async function session(w, h) {
  const s = await B.launch({ width: w, height: h, dpr: 1 });
  await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  s.J = async expr => JSON.parse(await s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))'));
  s.press = async (k, mods = 0) => { const c = KEYS[k], ch = k.length === 1; await s.send('Input.dispatchKeyEvent', { type: k === 'Enter' || ch ? 'keyDown' : 'rawKeyDown', key: k, code: c[1], windowsVirtualKeyCode: c[0], nativeVirtualKeyCode: c[0], text: k === 'Enter' ? '\r' : ch ? k : undefined, modifiers: mods }); await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: c[1], windowsVirtualKeyCode: c[0], nativeVirtualKeyCode: c[0], modifiers: mods }); await s.wait(120); };
  // a real pointer press at the middle of an element (not element.click()): the browser then moves the focus as it does for a person
  s.mouseOn = async sel => { const p = await s.J(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); for (const t of ['mousePressed', 'mouseReleased']) await s.send('Input.dispatchMouseEvent', { type: t, x: p[0], y: p[1], button: 'left', clickCount: 1 }); };
  s.say = () => s.eval("(() => { window.__said = []; if (!BL.ui.__a) BL.ui.__a = BL.ui.announce; BL.ui.announce = function (t) { window.__said.push(String(t)); return BL.ui.__a.apply(this, arguments); }; return true; })()");
  s.photo = async name => { if (shots) { mkdirSync(shots, { recursive: true }); await s.screenshot(join(shots, name)); } };
  s.tag = w + 'x' + h;
  return s;
}
// the first visit: nothing stored, so the chooser stands in the way
const first = async s => { await s.open(page, 'home'); await s.waitFor("!!document.getElementById('role-pick-romp')", 15000).catch(() => { }); await s.wait(900); };
// where the focus is: lost when it is on the body, or on a button that is held
const FOCUS = `(() => { const a = document.activeElement; return { id: a && (a.id || a.tagName), lost: !a || a === document.body || a === document.documentElement || !!a.disabled || !a.getClientRects().length }; })()`;
// Observe before input, rather than sampling a running state after a delay. Reduced-motion scans can start and finish in
// one task: the removal record's old value still proves the real stage was busy even when the observer runs after finish.
async function watchRun(s) {
  await s.J(`(() => {
    if (window.__runObserver) window.__runObserver.disconnect();
    window.__runStarted = false;
    const I = BL.ui.workbenchNow(), stage = I && I.wb && I.wb.stageEl;
    // Scan increments CT's acquisition seed in its real handler. Capture it before input so an opening scan or an
    // existing result cannot count as this press, even if acquisition starts and finishes between browser samples.
    window.__runCT = BL.route().name === 'ct' && BL.ct.state();
    window.__runCTSeed = window.__runCT ? window.__runCT.st.seed : null;
    if (!stage) throw new Error('No workbench stage to observe before Run');
    window.__runObserver = new MutationObserver(records => {
      const busy = records.some(r => r.target === stage && (r.oldValue === 'true' || stage.getAttribute('aria-busy') === 'true'));
      if (busy) window.__runStarted = true;
    });
    window.__runObserver.observe(stage, { attributes: true, attributeFilter: ['aria-busy'], attributeOldValue: true });
    return true;
  })()`);
}
const RAN = '(window.__runCT ? BL.ct.state() === window.__runCT && window.__runCT.st.seed === window.__runCTSeed + 1 : window.__runStarted === true)';
// what the card and its hole look like now
const CARD = `(() => { const T = BL.ui.tour, i = T.step(), st = T.steps()[i], sel = st && st.target ? (typeof st.target === 'function' ? st.target() : st.target) : null;
  const el = sel ? document.querySelector(sel) : null, R = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hole = document.querySelector('#tour .tour-hole'), card = document.getElementById('tour-card'), vw = innerWidth, vh = innerHeight;
  const tr = el ? R(el) : null, hr = hole && !hole.hidden ? R(hole) : null, cr = card ? R(card) : null;
  let covered = null;
  if (el && tr) { const pts = [[.5, .5], [.2, .5], [.8, .5], [.5, .2], [.5, .8]].map(p => document.elementFromPoint(Math.min(vw - 1, Math.max(0, tr.l + tr.w * p[0])), Math.min(vh - 1, Math.max(0, tr.t + tr.h * p[1])))); covered = pts.filter(e => !e || !(e === el || el.contains(e) || e.contains(el) || (e.closest && e.closest('#tour')))).length; }
  const text = (document.getElementById('tour-title') || {}).textContent + ' ' + (document.getElementById('tour-text') || {}).textContent;
  return { i, n: T.steps().length, route: BL.route().name, sel, hasEl: !!el, shown: !!el && el.getClientRects().length > 0, tr, hr, cr, vw, vh, covered, final: !!(st && st.final),
    words: text.trim().split(/\\s+/).length, title: (document.getElementById('tour-title') || {}).textContent, active: document.activeElement && (document.activeElement.id || document.activeElement.tagName),
    live: !!document.querySelector('#tour.is-live'), inert: !!(document.getElementById('shell') && document.getElementById('shell').hasAttribute('inert')) }; })()`;
const checkCard = (c, tag, i) => {
  const t = tag + ' card ' + (i + 1);
  ok(c.hasEl && c.shown, t + ': its target is on the page and shown', c.sel);
  if (!c.tr) return;
  ok(c.tr.l >= -1 && c.tr.t >= -1 && c.tr.r <= c.vw + 1 && c.tr.b <= c.vh + 1, t + ': the target is not clipped by the window', JSON.stringify(c.tr));
  ok(c.covered === 0, t + ': nothing else lies over the target', c.covered);
  ok(!!c.hr && c.hr.w > 0 && c.hr.h > 0, t + ': the hole is there');
  if (c.hr) {
    ok(c.hr.l <= c.tr.l + 1 && c.hr.t <= c.tr.t + 1 && c.hr.r >= c.tr.r - 1 && c.hr.b >= c.tr.b - 1, t + ': the hole holds the whole target', JSON.stringify({ hole: c.hr, target: c.tr }));
    ok(!(c.cr.l < c.hr.r && c.cr.r > c.hr.l && c.cr.t < c.hr.b && c.cr.b > c.hr.t), t + ': the card does not cover the hole', JSON.stringify({ card: c.cr, hole: c.hr }));
  }
  ok(c.cr.l >= 0 && c.cr.t >= 0 && c.cr.r <= c.vw && c.cr.b <= c.vh, t + ': the card lies inside the window', JSON.stringify(c.cr));
  ok(c.words <= 25, t + ': at most 25 words with its title (' + c.words + ')');
};
const EXPECT = { '375x812': ['#tab-menu', '#top-display', null, '#tab-run'], '1440x900': ['#nav', '#top-display', null, null] };

// ======================================================================== the pointer walk, then Escape at every card
for (const [w, h] of [[375, 812], [1440, 900]]) {
  const s = await session(w, h), tag = s.tag;
  try {
    await first(s); await s.say();
    ok(await s.J("!!document.getElementById('role-pick-romp') && document.getElementById('role-pick-romp').getClientRects().length > 0"), tag + ': the first visit shows the chooser');
    if (w === 375) await s.photo('firstrun__chooser__375x812__dark.png');
    ok(!(await s.J('BL.ui.tour.isOpen()')), tag + ': the tour does not open over the chooser');
    await s.eval("document.getElementById('role-pick-romp').click()"); await s.wait(1500);
    ok(await s.J('BL.ui.tour.isOpen()'), tag + ': picking a pathway opens the tour on the home page');
    const steps = await s.J('BL.ui.tour.steps().map(x => ({ title: x.title, final: !!x.final }))');
    ok(steps.length === 4 && steps[3].final && steps.slice(0, 3).every(x => !x.final), tag + ': four cards, the last the only final one', JSON.stringify(steps));
    for (let i = 0; i < 4; i++) {
      await s.wait(500);
      const c = await s.J(CARD);
      ok(c.i === i, tag + ': at card ' + (i + 1), c.i);
      if (i === 2) ok(c.route !== 'home', tag + ': card 3 stands in a lab (' + c.route + ')');
      const want = EXPECT[tag][i]; if (want) ok(c.sel === want, tag + ': card ' + (i + 1) + ' points at ' + want, c.sel);
      checkCard(c, tag, i);
      if (i === 3) {
        ok(c.final && c.live && !c.inert, tag + ': the last card leaves the page live (not inert), so Run can be pressed through its hole', JSON.stringify({ live: c.live, inert: c.inert }));
        ok(/^(tab-run|.*-run)$/.test(c.active) || /run/i.test(await s.J('(document.activeElement && (document.activeElement.id + " " + document.activeElement.textContent)) || ""')), tag + ': and the focus is on Run', c.active);
        const said = await s.J('window.__said');
        ok(said.some(x => /Step 4 of 4/.test(x) && /Take your first run/.test(x) && /Escape/.test(x)), tag + ': the last card is said, because the focus leaves it for Run', JSON.stringify(said.slice(-3)));
        ok(!said.some(x => /Step 4 of 4/.test(x) && /Press Run/.test(x)), tag + ': its text is left to Run\'s description, so it is not heard twice', JSON.stringify(said.slice(-3)));
        ok(said.filter(x => /Step 4 of 4/.test(x)).length === 1, tag + ': and said once only');
        ok(await s.J("(document.activeElement.getAttribute('aria-describedby') || '').split(' ').includes('tour-text')"), tag + ': and Run is described by the card text while the card is up');
      }
      // from card to card the focus stays in the one dialog: its new title and text are said
      if (i === 1) { const said = await s.J('window.__said'), t2 = steps[1].title; ok(said.filter(x => /^Step 2 of 4/.test(x) && x.indexOf(t2) > 0).length === 1, tag + ': card 2 is said with its title and text', JSON.stringify(said.slice(-3))); }
      await s.photo('firstrun__tour-' + (i + 1) + '__' + tag + '__dark.png');
      if (i < 3) { await s.eval("document.getElementById('tour-next').click()"); await s.wait(700); }
    }
    // pressing Run is the last step
    const before = await s.J('(() => { const I = BL.ui.workbenchNow(); const p = I && I.primary(); return { id: p && p.id, off: !!(p && (p.disabled || p.getAttribute("aria-disabled") === "true")) }; })()');
    const runId = await s.J('(() => { const a = document.activeElement; return a && a.id; })()');
    await s.eval("document.activeElement.setAttribute('data-tour-run', '1')");
    await watchRun(s);
    await s.mouseOn('[data-tour-run]'); await s.wait(900);
    const runEl = await s.J("(() => { const e = document.querySelector('[data-tour-run]'); return e ? { id: e.id, desc: e.getAttribute('aria-describedby') } : null; })()");
    ok(!runEl || !runEl.desc, tag + ': the description of Run is taken off again when the tour ends', JSON.stringify(runEl));
    const f1 = await s.J(FOCUS); await s.wait(2500); const f2 = await s.J(FOCUS);
    ok(!f1.lost && !f2.lost, tag + ': after a real press on Run the focus is not on the page body (it stays on Run, or goes to the page heading)', JSON.stringify([f1, f2]));
    ok(!(await s.J('BL.ui.tour.isOpen()')) && !(await s.J("!!document.getElementById('tour')")), tag + ': pressing Run ends the tour (' + runId + ')');
    const after = await s.J('(() => { const I = BL.ui.workbenchNow(); const p = I && I.primary(); const st = I && I.wb && I.wb.stageEl; return { off: !!(p && (p.disabled || p.getAttribute("aria-disabled") === "true")), busy: !!(st && st.getAttribute("aria-busy") === "true"), status: (document.querySelector("#view [id$=-status]") || {}).textContent || "" }; })()');
    ok(await s.J(RAN), tag + ': and the run started (the stage became busy after the press)', JSON.stringify({ before, after }));
    ok(await s.J('BL.store.get("tourDone", false) === true'), tag + ': the tour is not offered again');
    ok(!(await s.J("!!(document.getElementById('shell') && document.getElementById('shell').hasAttribute('inert'))")), tag + ': the page is not inert after it');
    // the first-view rule after that first run, at 375 x 812
    if (w === 375) {
      await s.waitFor('(() => { const I = BL.ui.workbenchNow(); const p = I && I.primary(); const st = I && I.wb && I.wb.stageEl; return !!p && !p.disabled && p.getAttribute("aria-disabled") !== "true" && !(st && st.getAttribute("aria-busy") === "true"); })()', 60000).catch(() => { });
      await s.wait(1500);
      await s.photo('firstrun__first-run-done__375x812__dark.png');
      const lab0 = await s.J('BL.route().name');
      const m = await s.J(`(async () => {
        const I = BL.ui.workbenchNow(); if (!I) return { none: true };
        const W = I.wb, tb = W.toolbar, st = W.stageEl, cs = getComputedStyle(document.documentElement);
        const topH = parseFloat(cs.getPropertyValue('--top-h')) || 48, tabH = parseFloat(cs.getPropertyValue('--tab-h')) || 0;
        window.scrollTo(0, 0); await new Promise(r => requestAnimationFrame(r)); { const r0 = (tb.offsetParent ? tb : st).getBoundingClientRect(); window.scrollTo(0, Math.max(0, r0.top - topH)); }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const vh = innerHeight - tabH, R = e => e.getBoundingClientRect(), tbShown = tb.getClientRects().length > 0, tr = tbShown ? R(tb) : R(st);
        const tiles = Array.from(W.tiles.querySelectorAll('.ui-tile')).filter(t => t.getClientRects().length), lead = W.tiles.querySelector('.ui-tile.lead') || tiles[0] || null;
        const pics = Array.from(W.stage.querySelectorAll('canvas, svg:not(.ui-icon)')).filter(e => e.getClientRects().length && R(e).width > 120);
        const pic = pics.sort((a, b) => R(b).width * R(b).height - R(a).width * R(a).height)[0] || null, pr = pic ? R(pic) : null;
        return { vh: Math.round(vh), topH, tbTop: Math.round(tr.top), tbBottom: Math.round(tr.bottom), lead: lead ? [Math.round(R(lead).top), Math.round(R(lead).bottom)] : null,
          picSeen: pr ? Math.round(Math.max(0, Math.min(pr.bottom, vh) - Math.max(pr.top, topH))) : 0, picH: pr ? Math.round(pr.height) : 0 };
      })()`);
      const why = judge(m, '375x812');
      let known = false; try { known = JSON.parse(readFileSync(join(lab, 'tools', 'v4_fold_known', lab0 + '.json'), 'utf8')).known.some(k => k.size === '375x812'); } catch (e) { /* no file */ }
      if (why.length && known) note('the first-view rule at 375 x 812 after the first run is a known failure of the ' + lab0 + ' lab (tools/v4_fold_known/' + lab0 + '.json), left to its own package: ' + why.join('; '));
      else ok(why.length === 0, tag + ': the lab the tour ends in (' + lab0 + ') meets the first-view rule after the first run', why.join('; ') + ' ' + JSON.stringify(m));
    }
    ok(s.errors().length === 0, tag + ': no console errors in the walk', JSON.stringify(s.errors().slice(0, 3)));

    // Escape at every card: the focus goes back to where it was
    for (let i = 0; i < 4; i++) {
      await s.eval("BL.store.set('tourDone', false); location.hash = '#home'"); await s.wait(700);
      await s.eval("document.getElementById('top-display').focus()");
      await s.eval('BL.ui.tour.start()'); await s.wait(700);
      for (let k = 0; k < i; k++) { await s.eval("document.getElementById('tour-next').click()"); await s.wait(700); }
      ok((await s.J('BL.ui.tour.step()')) === i, tag + ': Escape test, at card ' + (i + 1));
      await s.press('Escape'); await s.wait(300);
      const e = await s.J('(() => { const a = document.activeElement; return { open: BL.ui.tour.isOpen(), id: a && a.id, tag: a && a.tagName, inert: !!document.getElementById("shell").hasAttribute("inert"), el: !!document.getElementById("tour") }; })()');
      ok(!e.open && !e.el && !e.inert, tag + ': Escape on card ' + (i + 1) + ' leaves the tour and frees the page', JSON.stringify(e));
      ok(e.id === 'top-display' || e.tag === 'H1', tag + ': and the focus returns (to where it was, or the page heading)', JSON.stringify(e));
    }
    // a dialog opened over the tour has its own keys: Escape closes the dialog, the next one leaves the tour
    await s.eval("BL.store.set('tourDone', false); location.hash = '#home'"); await s.wait(700); await s.eval('BL.ui.tour.start()'); await s.wait(700);
    await s.eval("BL.ui.modal({ title: 'Over the tour', body: BL.h('p', { text: 'Words.' }) }).open(); true"); await s.wait(500);
    const over = await s.J("!!document.querySelector('dialog[open]')"); await s.press('Escape'); await s.wait(500);
    ok(over && (await s.J("BL.ui.tour.isOpen() && !document.querySelector('dialog[open]:not([data-state=exit])')")), tag + ': Escape in a dialog over the tour closes the dialog and leaves the tour open');
    await s.press('Escape'); await s.wait(300); ok(!(await s.J('BL.ui.tour.isOpen()')), tag + ': and the next Escape leaves the tour');
  } finally { await s.close(); }
}

// ======================================================================== the same walk with key events only, 375 x 812
{
  const s = await session(375, 812), tag = s.tag + ' keys';
  try {
    await first(s);
    // Tab until the focus is on the ROMP choice (the page's first stops come first), then Enter
    let on = false;
    for (let k = 0; k < 40 && !on; k++) { await s.press('Tab'); on = await s.J("document.activeElement && document.activeElement.id === 'role-pick-romp'"); }
    ok(on, tag + ': Tab reaches the ROMP choice in the chooser');
    await s.press('Enter'); await s.wait(1500);
    ok(await s.J('BL.ui.tour.isOpen()'), tag + ': Enter on it opens the tour');
    ok((await s.J('document.activeElement && document.activeElement.id')) === 'tour-next', tag + ': the focus is on Next');
    for (let i = 0; i < 3; i++) { await s.press('Enter'); await s.wait(800); ok((await s.J('BL.ui.tour.step()')) === i + 1, tag + ': Enter on Next goes to card ' + (i + 2)); }
    const act = await s.J('document.activeElement && document.activeElement.id');
    ok(act === 'tab-run', tag + ': on the last card the focus is on the Run key', act);
    await watchRun(s);
    await s.press('Enter'); await s.wait(1000);
    ok(!(await s.J('BL.ui.tour.isOpen()')), tag + ': Enter on Run ends the tour');
    ok(await s.J(RAN), tag + ': and the run started');
    ok(s.errors().length === 0, tag + ': no console errors', JSON.stringify(s.errors().slice(0, 3)));
  } finally { await s.close(); }
}

// ---------------------------------------------------------------- helpers for the blocks that follow: a store with a pathway, the tour at card k
async function toCard(s, k, role = 'romp') {
  await s.open(page, 'about');
  await s.eval(`(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', false); BL.setRole('${role}', true); BL.store.flush(); return true; })()`);
  await s.open(page, 'home'); await s.wait(1000); await s.say();
  await s.eval('BL.ui.tour.start()');
  for (let i = 0; i <= k; i++) {
    await s.waitFor(`BL.ui.tour.isOpen() && BL.ui.tour.step() === ${i} && !!document.getElementById('tour-card') && getComputedStyle(document.getElementById('tour-card')).visibility !== 'hidden'`, 12000).catch(() => { });
    await s.wait(500);
    if (i < k) await s.eval("document.getElementById('tour-next') && document.getElementById('tour-next').click()");
  }
  await s.wait(300);
}
const NOT_OVER = `(() => { const T = BL.ui.tour, st = T.steps()[T.step()], sel = st && st.target ? (typeof st.target === 'function' ? st.target() : st.target) : null, el = sel && document.querySelector(sel), c = document.getElementById('tour-card');
  if (!el || !c) return { none: true }; const a = el.getBoundingClientRect(), b = c.getBoundingClientRect();
  return { over: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, t: [a.left, a.top, a.right, a.bottom].map(Math.round), c: [b.left, b.top, b.right, b.bottom].map(Math.round), tight: c.classList.contains('is-tight'), scroll: [c.scrollHeight, c.clientHeight] }; })()`;

// ======================================================================== the last card: keys, Run three ways, the page changing, a window that turns
for (const [w, h] of [[1440, 900], [375, 812]]) {
  const s = await session(w, h), tag = s.tag + ' last card';
  try {
    // Tab goes round Run, Back and Skip; the left arrow on Run is Back
    await toCard(s, 3);
    ok((await s.J('BL.ui.tour.step()')) === 3, tag + ': reached card 4');
    const ring = [await s.J(FOCUS)];
    for (let k = 0; k < 3; k++) { await s.press('Tab'); ring.push(await s.J(FOCUS)); }
    ok(ring[1].id === 'tour-back' && ring[2].id === 'tour-skip' && ring[3].id === ring[0].id, tag + ': Tab goes Run, Back, Skip and round to Run again (never out to the dimmed page)', JSON.stringify(ring));
    await s.press('Tab', 8);
    ok((await s.J(FOCUS)).id === 'tour-skip', tag + ': Shift+Tab goes the other way', JSON.stringify(await s.J(FOCUS)));
    await s.press('Tab', 8); await s.press('Tab', 8);
    ok((await s.J(FOCUS)).id === ring[0].id, tag + ': and back to Run');
    await s.press('ArrowLeft'); await s.wait(1200);
    ok((await s.J('BL.ui.tour.step()')) === 2 && (await s.J('BL.ui.tour.isOpen()')), tag + ': the left arrow on Run goes back a card', await s.J('BL.ui.tour.step()'));
    ok((await s.J('window.__said')).length >= 1, tag + ': (the card was said)');

    // Run by a real pointer press, by Enter, by Ctrl+Enter: each ends the tour, starts the run and leaves the focus on the page
    for (const how of ['pointer', 'Enter', 'Ctrl+Enter']) {
      await toCard(s, 3);
      ok((await s.J('BL.ui.tour.step()')) === 3, tag + ' (' + how + '): on card 4');
      await watchRun(s);
      if (how === 'pointer') { await s.eval("document.activeElement.setAttribute('data-tour-run', '1')"); await s.mouseOn('[data-tour-run]'); }
      else if (how === 'Enter') await s.press('Enter'); else await s.press('Enter', 2);
      await s.wait(900);
      ok(!(await s.J('BL.ui.tour.isOpen()')), tag + ' (' + how + '): the tour ended');
      ok(await s.J(RAN), tag + ' (' + how + '): and the run started');
      const f1 = await s.J(FOCUS); await s.wait(2500); const f2 = await s.J(FOCUS);
      ok(!f1.lost && !f2.lost, tag + ' (' + how + '): the focus is not lost (0.9 s and 3.4 s after)', JSON.stringify([f1, f2]));
      await s.waitFor('(() => { const I = BL.ui.workbenchNow(); const p = I && I.primary(); const st = I && I.wb && I.wb.stageEl; return !!p && !p.disabled && p.getAttribute("aria-disabled") !== "true" && !(st && st.getAttribute("aria-busy") === "true"); })()', 60000).catch(() => { });
    }

    // the page changes under the tour: g h on the last card, the browser's Back on card 3
    await toCard(s, 3);
    await s.press('g'); await s.press('h'); await s.wait(1200);
    const gh = await s.J(`({ open: BL.ui.tour.isOpen(), route: BL.route().name, el: !!document.getElementById('tour'), inert: document.getElementById('shell').hasAttribute('inert'), focus: ${FOCUS} })`);
    ok(!gh.open && !gh.el && !gh.inert && gh.route === 'home' && !gh.focus.lost, tag + ': g h on the last card leaves the tour with the new page open and the focus on it', JSON.stringify(gh));
    await toCard(s, 2);
    await s.eval('history.back()'); await s.wait(1200);
    const hb = await s.J(`({ open: BL.ui.tour.isOpen(), route: BL.route().name, el: !!document.getElementById('tour'), inert: document.getElementById('shell').hasAttribute('inert'), focus: ${FOCUS} })`);
    ok(!hb.open && !hb.el && !hb.inert && !hb.focus.lost, tag + ': the browser\'s Back on card 3 leaves the tour (no card over the wrong page)', JSON.stringify(hb));

    // a window that turns or resizes: the other size, with the tour still on its card and the hole on the new Run
    const [w2, h2] = w === 1440 ? [375, 812] : [1440, 900];
    await toCard(s, 3);
    await s.send('Emulation.setDeviceMetricsOverride', { width: w2, height: h2, deviceScaleFactor: 1, mobile: w2 < 768 });
    await s.wait(1500);
    const rz = await s.J(CARD);
    ok(await s.J('BL.ui.tour.isOpen()') && rz.i === 3, tag + ': after the window became ' + w2 + ' x ' + h2 + ' the tour is still on card 4', JSON.stringify({ i: rz.i }));
    checkCard(rz, tag + ' -> ' + w2, 3);
    ok(rz.sel === (w2 < 768 ? '#tab-run' : rz.sel) && !(await s.J(FOCUS)).lost, tag + ': the target is the new size\'s Run and the focus is on a live control', JSON.stringify({ sel: rz.sel, f: await s.J(FOCUS) }));
    ok((await s.J("(document.activeElement.getAttribute('aria-describedby') || '').split(' ').includes('tour-text')")), tag + ': and the new Run is the one described');
    await s.eval('BL.ui.tour.end()'); await s.wait(300);
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    ok(s.errors().length === 0, tag + ': no console errors', JSON.stringify(s.errors().slice(0, 3)));
  } finally { await s.close(); }
}

// ======================================================================== the other pathways: four cards, ending on a Run that starts something
for (const [w, h, role] of [[1440, 900, 'dimp'], [1440, 900, 'hp'], [375, 812, 'hp']]) {
  const s = await session(w, h), tag = s.tag + ' ' + role;
  try {
    await toCard(s, 0, role);
    const steps = await s.J('BL.ui.tour.steps().map(x => ({ title: x.title, final: !!x.final }))');
    ok(steps.length === 4 && steps[3].final, tag + ': four cards, the last on Run (not three)', JSON.stringify(steps));
    for (let i = 0; i < 4; i++) {
      if (i) { await s.eval("document.getElementById('tour-next') && document.getElementById('tour-next').click()"); await s.waitFor(`BL.ui.tour.step() === ${i} && getComputedStyle(document.getElementById('tour-card')).visibility !== 'hidden'`, 12000).catch(() => { }); await s.wait(600); }
      const c = await s.J(CARD);
      ok(c.i === i && c.n === 4, tag + ': card ' + (i + 1) + ' of 4 (the count does not change under the reader)', JSON.stringify({ i: c.i, n: c.n }));
      checkCard(c, tag, i);
      if (i === 3) {
        // the card names the button it points at, in the word that button shows ("Run", "Scan", "Run scan")
        const w4 = await s.J("(() => { const b = document.activeElement, e = b.querySelector('.tab-word, .btn-label') || b; return { on: e.textContent.replace(/\\s+/g, ' ').trim(), says: document.getElementById('tour-text').textContent }; })()");
        ok(w4.on.length > 1 && (w4.says.indexOf('Press ' + w4.on + '.') >= 0 || w4.says.indexOf('Press ' + w4.on + ' to ') >= 0), tag + ': the last card says the word its button shows', JSON.stringify(w4));
        ok(c.final && c.live, tag + ': the last card is live on Run (' + c.route + ')');
        ok(/Step 4 of 4/.test(await s.J("document.querySelector('.tour-step').textContent")), tag + ': and reads Step 4 of 4');
      }
    }
    const lab4 = await s.J('BL.route().name'), btn4 = await s.J("(document.activeElement.textContent || '').trim()");
    await watchRun(s);
    await s.press('Enter'); await s.wait(1000);
    const ran = await s.J(RAN);
    ok(!(await s.J('BL.ui.tour.isOpen()')) && (role !== 'dimp' || lab4 === 'ct') && ran, tag + ': Enter on Run (' + lab4 + ': "' + btn4 + '") ends the tour and the run starts', JSON.stringify({ open: await s.J('BL.ui.tour.isOpen()'), ran }));
    ok(!(await s.J(FOCUS)).lost, tag + ': and the focus is not lost', JSON.stringify(await s.J(FOCUS)));
    ok(s.errors().length === 0, tag + ': no console errors', JSON.stringify(s.errors().slice(0, 3)));
  } finally { await s.close(); }
}

// ======================================================================== 400 per cent zoom (320 x 256): no card covers what it points at
{
  const s = await session(320, 256), tag = s.tag;
  try {
    await toCard(s, 0);
    for (let i = 0; i < 4; i++) {
      if (i) { await s.eval("document.getElementById('tour-next') && document.getElementById('tour-next').click()"); await s.waitFor(`BL.ui.tour.step() === ${i} && getComputedStyle(document.getElementById('tour-card')).visibility !== 'hidden'`, 12000).catch(() => { }); await s.wait(700); }
      const c = await s.J(CARD), o = await s.J(NOT_OVER);
      ok(c.i === i, tag + ': card ' + (i + 1), c.i);
      ok(o.none ? false : !o.over, tag + ': card ' + (i + 1) + ' does not lie over the thing it points at', JSON.stringify(o));
      ok(!!c.cr && c.cr.l >= 0 && c.cr.t >= 0 && c.cr.r <= c.vw && c.cr.b <= c.vh, tag + ': card ' + (i + 1) + ' lies inside the window', JSON.stringify(c.cr));
      if (i === 3) {
        ok(await s.J("(() => { const e = document.activeElement, r = e.getBoundingClientRect(), p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!p && (p === e || e.contains(p) || p.contains(e)); })()"), tag + ': Run can be pressed (nothing lies over it) and holds the focus', JSON.stringify(await s.J(FOCUS)));
      }
      await s.photo('firstrun__tour-' + (i + 1) + '__320x256__dark.png');
    }
    await s.eval('BL.ui.tour.end()');
  } finally { await s.close(); }
}

// ======================================================================== forced colours: the hole has an outline of its own
{
  const s = await session(1440, 900);
  try {
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await toCard(s, 0);
    const o = await s.J("(() => { const e = document.querySelector('#tour .tour-hole'); const c = getComputedStyle(e); return { style: c.outlineStyle, w: c.outlineWidth }; })()");
    ok(o.style === 'solid' && parseFloat(o.w) >= 2, 'forced colours: the hole has a solid outline of at least 2 px', JSON.stringify(o));
    await s.eval('BL.ui.tour.end()');
  } finally { await s.close(); }
}

// ======================================================================== the keyboard list (no walk needed)
{
  const s = await session(1440, 900);
  try {
    await s.open(page, 'tank'); await s.wait(1200);
    const list = await s.J('BL.ui.keys.list().map(e => e.keys.join(", "))');
    const has = k => list.some(x => x.split(', ').some(y => y.toLowerCase() === k.toLowerCase()));
    for (const k of ['r', 'Shift+r', 'Ctrl+Enter', '[', ']']) ok(has(k), 'the keyboard list names ' + k, JSON.stringify(list));
  } finally { await s.close(); }
}

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
