// The kit in a real browser, part three: one block for each of its parts:
//   svg      ui.stage.svg: the cap, 240 px at compact, letterboxed, lettering at its size, role, name, Tab stop, one Enter-free path
//   gl       the 3D views measure as ui.stage does: under --stage-h on tps-3d and mrphys-spins, 240 px at compact, the drawing
//                 buffer in the canvas's own ratio, fill: true takes the budget, supported() as before
//   choice   ui.choice: rows of 48 px, aria-checked and "Chosen", arrows, Enter to Check, the marks in words, aria-disabled
//   arrive   ui.arrive says a sentence once; ui.keepFocus finds the same id again in a rebuilt list of three inputs
//   ids      a stepper's <id>-field exists once (hpdose and iq hold no id twice)
//   tick     a tick box: a 20 px box, a row of 24 px or more at 1440, 36 px on a phone; the library's filters
//   chain    ui.chain: open slots hold no value until Check, the body as tall as the chain, no sideways scroll at 320 px and
//                 150 %; a page with no run has four tabs and no Run in the phone bar
//   image    ui.imagePane: a whole-number scale, the bars off the image, the tools on their own row, area averaging below 1x
//   stage         the floor of --stage-h at 150 % text, the fold at 1024 x 768 (bench, beams), ui.foldBar, both
//                 messages of a run and a mission heard, the full window's focus
//   trace         the Trace: new data gives new numbers, small values never read as 0, no listener left behind, wb.trace(null)
//   after         the topic row's arrows beside the topics, one pane on a phone as tall as its content, units in a record, wb.changed()
//   reading  ui.reading: spine, progress, meta;   predict  the lock waits for a number;   roving  one Tab stop
//   head     on a phone the title, the tile and the buttons share one row (375 and 320 px, 100 and 150 % text)
//   units    ui.joinUnits and the pass over the page's words
//   leave    a dialog, a sheet and the controls sheet keep data-state="exit" until their exit has ended
//   once     the mission message through BL.toast, no listener left behind, panes.show and wb.run
//   said     the status line under a phone sheet;   reload  a value a page kept over a reload is the trainee's, not the set-up's
//   refs     every reference, every id and no nested control, with the menus closed and each open
//   cover    nothing with the focus lies under the controls sheet; 320 x 256;   still  reduced motion and Pause motion;   esc  Escape and the focus;   forced  forced colours
//   node tools/t_v4_kit3.mjs [--page <file or URL>] [--only svg,gl,...]   (about 3 min)
// Expected output: one line per failed check and a few notes, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const note = t => console.log('note: ' + t);
const argv = process.argv.slice(2), pi = argv.indexOf('--page'), oi = argv.indexOf('--only');
const page = pi >= 0 && argv[pi + 1] ? argv[pi + 1] : join(lab, 'beamline-lab.html');
const only = oi >= 0 && argv[oi + 1] ? argv[oi + 1].split(',') : null;
const want = b => !only || only.indexOf(b) >= 0;
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the kit checks were not run'); process.exit(0); }

const VK = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35 };
const press = async (s, k) => {
  const vk = VK[k], text = k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined, code = k === ' ' ? 'Space' : k;
  await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
};
const J = (s, expr) => s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))').then(t => JSON.parse(t));
// the page's own errors: a browser asks a server for an icon this program does not have, which is no error of the page
const errs = s => s.errors().filter(t => !/favicon\.ico/.test(String(t)));
const go = async (s, r, ms) => { await s.eval('BL.go(' + JSON.stringify(r) + ')'); await s.wait(ms || 1500); };
// a session at a size on a clean store; every page error is a failure of its block
async function at(size, text, fn) {
  const [w, h] = size.split('x').map(Number), s = await B.launch({ width: w, height: h, dpr: 1 });
  try {
    await s.open(page, 'about');
    await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.store.set('tour', { done: true }); BL.store.set('navAll', true); BL.setRole('romp', true); BL.store.flush(); return true; })()");
    if (text) await s.eval("document.documentElement.setAttribute('data-text', '" + text + "')");
    await fn(s, size + (text ? ' at ' + text + ' %' : ''));
    const e = errs(s); ok(!e.length, size + ': no page error', e.slice(0, 3));
  } catch (e) { ok(false, size + ': the block ran', String(e).slice(0, 300)); } finally { await s.close(); }
}
// the open simulator's stage emptied for a part under test, and --stage-h in pixels read there
const CLEAR = "(() => { const b = BL.ui.workbenchNow().wb.stage; for (const c of Array.from(b.children)) c.remove(); return true; })()";
const CAP = "(() => { const b = BL.ui.workbenchNow().wb.stage, p = document.createElement('div'); p.style.cssText = 'position:absolute;visibility:hidden;width:1px;height:var(--stage-h)'; b.appendChild(p); const v = p.offsetHeight; p.remove(); return v; })()";
const IDS = "(() => { const m = {}; for (const e of document.querySelectorAll('[id]')) m[e.id] = (m[e.id] || 0) + 1; return Object.keys(m).filter(k => m[k] > 1); })()";

// ------------------------------------------------------------------ ui.stage.svg
if (want('svg')) {
  const MAKE = `(() => { const N = 'http://www.w3.org/2000/svg', v = document.createElementNS(N, 'svg'); v.setAttribute('viewBox', '0 0 400 200'); v.setAttribute('aria-describedby', 'k3-help');
    const r = document.createElementNS(N, 'rect'); for (const [k, x] of [['width', 400], ['height', 200], ['fill', 'none'], ['stroke', 'currentColor']]) r.setAttribute(k, x); v.appendChild(r);
    const t = document.createElementNS(N, 'text'); t.setAttribute('x', 20); t.setAttribute('y', 60); t.setAttribute('data-px', '12'); t.textContent = 'Agxy'; v.appendChild(t);
    window.SV = BL.ui.stage.svg(v, { id: 'k3-svg', label: 'Test drawing', keys: 'The arrow keys move the probe', describe: () => 'The probe is at 2 cm.', onKey: ev => { window.SVKEY = ev.key; return ev.key === 'ArrowRight'; } });
    BL.ui.workbenchNow().wb.stage.appendChild(window.SV.el); window.SV.redraw(); return true; })()`;
  const READ = `(() => { const v = document.getElementById('k3-svg'), t = v.querySelector('text'), b = t.getBoundingClientRect(), r = v.querySelector('rect').getBoundingClientRect(), box = v.getBoundingClientRect(), S = window.SV;
    const c = document.createElement('span'); c.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font-family:' + getComputedStyle(t).fontFamily + ';line-height:normal;font-size:' + BL.ui.px(12) + 'px'; c.textContent = 'Agxy'; document.body.appendChild(c); const want = c.getBoundingClientRect(); c.remove();
    return { w: box.width, h: v.clientHeight, sh: r.height, sw: r.width, left: r.left - box.left, top: r.top - box.top, below: box.bottom - r.bottom, tw: b.width, th: b.height, want: want.width, size: S.px(12) * S.scale, px: BL.ui.px(12), role: v.getAttribute('role'), name: v.getAttribute('aria-label'), tab: v.getAttribute('tabindex'), by: v.getAttribute('aria-describedby').split(' '), say: (document.getElementById(v.getAttribute('aria-describedby').split(' ').pop()) || {}).textContent }; })()`;
  for (const [size, text] of [['375x812', 0], ['1440x900', 0], ['1024x768', 0], ['375x812', 150]]) await at(size, text, async (s, L) => {
    await go(s, 'kv'); await s.eval(CLEAR); await s.eval(MAKE); await s.wait(400);      // (a page that leaves a foreign part on its stage alone)
    const cap = await J(s, CAP), r = await J(s, READ);
    ok(r.h <= cap + 1, L + ' svg: never higher than --stage-h', { h: r.h, cap });
    if (size === '375x812') { ok(r.h >= 240, L + ' svg: at least 240 px at compact', r.h); ok(Math.abs(r.sw / r.sh - 2) < 0.03 && Math.abs(r.top - r.below) < 2, L + ' svg: the 2 to 1 viewBox kept whole and centred', r); }
    ok(Math.abs(r.sw / r.sh - 2) < 0.03, L + ' svg: one scale both ways', r);
    ok(Math.abs(r.size - r.px) < 0.05 && r.tw >= r.want * 0.97 && r.tw <= r.want * 1.05, L + ' svg: px(12) lettering shows at BL.ui.px(12)', r);
    ok(r.role === 'group' && r.tab === '0' && r.name === 'Test drawing. The arrow keys move the probe' && r.say === 'The probe is at 2 cm.', L + ' svg: a role, a name with its keys, a Tab stop, a state sentence', r);
    ok(r.by.length === 2 && r.by[0] === 'k3-help', L + ' svg: what already described the drawing still does', r.by);
    await s.eval("document.getElementById('k3-svg').focus()"); await press(s, 'ArrowRight');
    ok(await s.eval("window.SVKEY === 'ArrowRight'"), L + ' svg: its keys reach the page');
    if (size === '1440x900') { await s.eval("document.documentElement.setAttribute('data-text', '150'); BL.ui.stageBudget && BL.ui.stageBudget()"); await s.wait(500); const q = await J(s, READ), c2 = await J(s, CAP); ok(Math.abs(q.size - q.px) < 0.05 && q.px > r.px && q.h <= c2 + 1, L + ' svg: re-measured after the text size changed', q); }
  });
}
// ------------------------------------------------------------------ the 3D views
if (want('gl')) {
  const GL = `(() => { const v = BL.gl.views.find(x => x.canvas && x.canvas.isConnected && x.canvas.clientWidth) || {}, c = v.canvas; if (!c) return null; return { cw: c.clientWidth, ch: c.clientHeight, w: c.width, h: c.height, dpr: devicePixelRatio, cap: BL.ui.stage.cap(c), body: !!c.closest('.wb-stage-body') }; })()`;
  for (const [size, route] of [['1440x900', 'tps-3d'], ['375x812', 'mrphys-spins'], ['1440x900', 'mrphys-spins'], ['375x812', 'machines-room']]) await at(size, 0, async (s, L) => {
    await go(s, route, 3500);
    if (!(await s.eval('BL.gl.supported()'))) { note('no WebGL here: ' + route + ' not measured'); return; }
    const r = await J(s, GL);
    if (!r) { ok(false, L + ' ' + route + ': a 3D view is there'); return; }
    ok(r.ch <= r.cap + 1, L + ' ' + route + ': the 3D view is no higher than --stage-h', r);
    if (size === '375x812') ok(r.ch >= 240, L + ' ' + route + ': at least 240 px at compact', r);
    ok(Math.abs(r.h - r.w * r.ch / r.cw) <= 1.01, L + ' ' + route + ': the drawing buffer keeps the canvas\'s ratio', r);
    if (size === '1440x900' && route === 'mrphys-spins') {
      await s.eval("window.FV = null; (() => { const b = document.createElement('div'); BL.ui.workbenchNow().wb.stage.appendChild(b); window.FV = BL.gl.view(b, { fill: true, label: 'Test' }); return true; })()"); await s.wait(400);
      const f = await J(s, "window.FV ? { h: window.FV.canvas.clientHeight, cap: BL.ui.stage.cap(window.FV.canvas) } : null");
      if (f) ok(Math.abs(f.h - f.cap) <= 1, L + ': fill: true takes the budget', f); else note('BL.gl.view gave no view for fill: true');
      await s.eval('window.FV && window.FV.destroy && window.FV.destroy()');
    }
  });
}
// ------------------------------------------------------------------ ui.choice
if (want('choice')) {
  const MAKE = `(where => { const ui = BL.ui, h = BL.h, box = h('div', { id: 'k3-q', style: where ? 'width:296px' : 'max-width:760px' }), check = ui.button({ id: 'k3-check', label: 'Check' });
    window.PICK = []; const c = window.CH = ui.choice({ id: 'k3', label: 'Which one?', options: [['a', 'Compton'], ['b', 'The photoelectric effect, whose cross-section falls steeply with the energy of the photon and rises with the atomic number'], ['c', h('b', { text: 'Pairs' })], ['d', 'Rayleigh']].map(o => ({ id: o[0], body: o[1] })), check: () => check, onPick: v => window.PICK.push(v) });
    box.appendChild(c.el); box.appendChild(check); box.appendChild(h('p', { id: 'k3-why', text: 'Because.' })); const v = document.getElementById('view'); v.insertBefore(box, v.firstChild); window.scrollTo(0, 0); return true; })`;
  const READ = "Array.from(document.querySelectorAll('#k3 > .opt')).map(r => { const b = r.getBoundingClientRect(), t = r.querySelector('.opt-body').getBoundingClientRect(), s = r.querySelector('.opt-say'), y = s.getBoundingClientRect(); return { h: b.height, on: r.getAttribute('aria-checked'), tab: r.tabIndex, off: r.getAttribute('aria-disabled'), dis: r.hasAttribute('disabled'), role: r.getAttribute('role'), say: s.textContent, caps: getComputedStyle(s).textTransform + ' ' + parseFloat(getComputedStyle(s).letterSpacing), letter: getComputedStyle(r.querySelector('.key')).color, ink: BL.css('--ink'), under: y.width ? y.top >= t.bottom - 1 : null, beside: y.width ? y.left >= t.right - 1 : null, over: r.scrollWidth > r.clientWidth + 1, key: getComputedStyle(r.querySelector('.key')).backgroundColor, ring: getComputedStyle(r).outlineStyle }; })";
  for (const dock of [false, true]) await at('1440x900', 0, async s => {
    const L = dock ? 'a 296 px dock' : 'the page'; await go(s, 'about'); await s.eval(MAKE + '(' + dock + ')'); await s.wait(200);
    let r = await J(s, READ);
    ok(r.length === 4 && r.every(x => x.h >= 48 && !x.over && x.role === 'radio' && x.on === 'false'), 'choice in ' + L + ': four radio rows of 48 px or more, words wrapped', r);
    ok(r.filter(x => x.tab === 0).length === 1, 'choice in ' + L + ': one Tab stop', r.map(x => x.tab));
    ok(await s.eval("document.getElementById('k3').getAttribute('role') === 'radiogroup' && document.getElementById('k3').getAttribute('aria-label') === 'Which one?'"), 'choice in ' + L + ': a named radio group');
    await s.eval("document.querySelector('#k3 .opt').focus()"); await press(s, 'ArrowDown'); await press(s, 'ArrowDown'); await press(s, 'ArrowUp');
    r = await J(s, READ);
    ok(r[1].on === 'true' && r[1].say === 'Chosen' && r.filter(x => x.on === 'true').length === 1 && r[1].key !== r[0].key, 'choice in ' + L + ': the arrow keys move the choice; the row says Chosen and fills its key', r);
    ok(JSON.stringify(await J(s, 'window.PICK')) === '["b","c","b"]' && await s.eval("window.CH.value === 'b'"), 'choice in ' + L + ': onPick hears each choice once');
    ok(dock ? r[1].under === true : r[1].beside === true, 'choice in ' + L + ': the word stands ' + (dock ? 'under' : 'beside') + ' the text', r[1]);
    await press(s, 'Enter');
    const f = await J(s, "({ id: document.activeElement.id, ring: getComputedStyle(document.activeElement).outlineStyle, row: getComputedStyle(document.getElementById('k3-b')).outlineStyle })");
    ok(f.id === 'k3-check' && f.ring === 'solid' && f.row === 'none', 'choice in ' + L + ': Enter moves the focus to Check; the ring is there and not on the chosen row', f);
    await s.eval("window.CH.mark('a', 'b', 'k3-why')"); await s.wait(150);
    r = await J(s, READ);
    ok(r[0].say === 'Correct answer' && r[1].say === 'Your answer' && !r[2].say && !r[3].say, 'choice in ' + L + ': the marks are words', r.map(x => x.say));
    ok(r[0].caps.startsWith('uppercase') && parseFloat(r[0].caps.split(' ')[1]) > 0 && r[0].letter === r[1].letter && r[0].letter !== r[2].letter, 'choice in ' + L + ': the marks are set as state labels, the letters of the marked rows in ink', r.map(x => [x.caps, x.letter]));
    ok(r.every(x => x.off === 'true' && !x.dis) && await s.eval("document.getElementById('k3').getAttribute('aria-describedby') === 'k3-why'"), 'choice in ' + L + ': every row aria-disabled, none disabled, the explanation named');
    if (dock) ok(r[0].under && r[1].under, 'choice in ' + L + ': the marks stand under the text', r);
    await s.eval("document.getElementById('k3-b').focus()"); await press(s, 'ArrowDown'); await press(s, ' ');
    ok(await s.eval("window.CH.value === 'b' && document.activeElement.id === 'k3-c'"), 'choice in ' + L + ': after the marks the rows can still be read by keys and no longer change');
    await s.eval("window.CH.mark('b', 'b')"); ok((await J(s, READ))[1].say === 'Your answer, correct', 'choice in ' + L + ': a right answer says so');
  });
}
// ------------------------------------------------------------------ ui.arrive and ui.keepFocus
if (want('arrive') || want('roving')) await at('1440x900', 0, async s => {
  await go(s, 'about');
  await s.eval("(() => { const v = document.getElementById('view'), h = BL.h; v.insertBefore(h('div', { id: 'k3-box' }, h('h2', { id: 'k3-h', text: 'Question 2' }), h('div', { id: 'k3-list' })), v.firstChild); window.SAID = []; const a = BL.ui.announce; BL.ui.announce = function (t) { window.SAID.push(String(t)); return a.apply(this, arguments); }; return true; })()");
  await s.eval("(() => { const e = document.getElementById('k3-h'); BL.ui.arrive(e, 'Question 2 of 5'); BL.ui.arrive(e, 'Question 2 of 5'); return true; })()"); await s.wait(300);
  ok(await s.eval("document.activeElement.id === 'k3-h' && document.getElementById('k3-h').tabIndex === -1"), 'arrive: the focus is on the heading');
  ok(await s.eval("window.SAID.filter(t => t === 'Question 2 of 5').length === 1"), 'arrive: the sentence is said once', await J(s, 'window.SAID'));
  await s.eval("BL.ui.arrive(document.getElementById('k3-h'), 'Question 3 of 5')"); ok(await s.eval("window.SAID.indexOf('Question 3 of 5') >= 0"), 'arrive: another sentence is said');
  await s.eval("window.BUILD = () => { const l = document.getElementById('k3-list'); BL.clear(l); for (const i of [1, 2, 3]) l.appendChild(BL.h('input', { id: 'k3-i' + i, class: 'input', value: 'value ' + i })); }; BUILD()");
  const r = await J(s, "(() => { const a = document.getElementById('k3-i2'); a.focus(); a.setSelectionRange(2, 4); const v = BL.ui.keepFocus(() => { BUILD(); return 7; }), b = document.activeElement; return { v, id: b.id, fresh: b !== a, from: b.selectionStart, to: b.selectionEnd }; })()");
  ok(r.v === 7 && r.id === 'k3-i2' && r.fresh && r.from === 2 && r.to === 4, 'keepFocus: the second of three inputs has the focus and its selection again after the list was rebuilt', r);
  const r2 = await J(s, "(() => { document.getElementById('k3-i3').focus(); BL.ui.keepFocus(() => { BUILD(); document.getElementById('k3-i3').remove(); }); return document.activeElement === document.body; })()");
  ok(r2, 'keepFocus: an element that is gone is not looked for elsewhere');
  await s.eval("(() => { const l = document.getElementById('k3-list'); BL.clear(l); for (const i of [1, 2, 3, 4]) l.appendChild(BL.h('div', { id: 'k3-r' + i, class: 'k3-r', text: 'Row ' + i })); window.ACT = []; window.RV = BL.ui.roving(l, '.k3-r', { onActivate: e => window.ACT.push(e.id) }); document.getElementById('k3-r1').focus(); return true; })()");
  const tabs = () => J(s, "Array.from(document.querySelectorAll('.k3-r')).map(e => e.tabIndex)");
  ok(JSON.stringify(await tabs()) === '[0,-1,-1,-1]', 'roving: one Tab stop', await tabs());
  await press(s, 'ArrowDown'); await press(s, 'ArrowRight'); ok(await s.eval("document.activeElement.id === 'k3-r3'") && JSON.stringify(await tabs()) === '[-1,-1,0,-1]', 'roving: the arrow keys move it');
  await press(s, 'End'); await press(s, 'Enter'); await press(s, 'Home'); ok(await s.eval("document.activeElement.id === 'k3-r1' && ACT.join() === 'k3-r4'"), 'roving: Home and End go to the ends, Enter acts', await J(s, 'ACT'));
  await s.eval("document.getElementById('k3-r1').remove()"); await s.wait(60); ok((await tabs()).filter(t => t === 0).length === 1, 'roving: still one Tab stop after a part went');
});
// ------------------------------------------------------------------ the ids of a stepper
if (want('ids')) await at('1440x900', 0, async s => {
  for (const r of ['hpdose', 'iq', 'iq-ctiq', 'iq-geom']) {
    await go(s, r); const d = await J(s, IDS), st = d.filter(i => /-(field|input|dec|inc|less|more)$/.test(i)); ok(!st.length, r + ': no id twice from a stepper or a number box', st);
    if (d.length) note(r + ': its own page gives ' + d.join(', ') + ' twice (not a stepper: the page\'s to mend)');
    const m = await J(s, "Array.from(document.querySelectorAll('.ui-stepper')).map(e => e.id || '')"); if (r === 'hpdose') note(r + ': ' + m.length + ' stepper(s)');
  }
  const f = await J(s, "(() => { const p = BL.ui.stepper({ id: 'k3-st', label: 'Fractions', value: 5, min: 1, max: 9, onChange() {} }); document.getElementById('view').appendChild(p.el || p); return { f: document.querySelectorAll('#k3-st-field').length, all: document.querySelectorAll('[id^=k3-st]').length }; })()");
  ok(f.f === 1, 'a stepper: its -field id exists once', f);
});
// ------------------------------------------------------------------ tick boxes
if (want('tick')) for (const size of ['1440x900', '375x812']) await at(size, 0, async (s, L) => {
  await go(s, 'library', 2000); const least = size === '375x812' ? 36 : 24;
  await s.eval("document.querySelectorAll('#view details').forEach(d => { d.open = true; }); true"); await s.wait(300);      // on a phone the filters stand in a fold
  const r = await J(s, "Array.from(document.querySelectorAll('#view .ui-toggle.tick')).filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(), i = e.querySelector('input').getBoundingClientRect(), at = document.elementFromPoint(b.right - 3, b.top + b.height / 2); return { id: e.querySelector('input').id, w: b.width, h: b.height, iw: i.width, ih: i.height, hit: innerHeight < b.bottom || e.contains(at) }; })");
  ok(r.length >= 1, L + ' library: its tick boxes are the kit\'s', r);
  ok(r.every(x => x.h >= least && x.w >= least && x.iw === 20 && x.ih === 20 && x.hit), L + ' library: a 20 px box in a row of ' + least + ' px or more, the row its target', r);
});
// ------------------------------------------------------------------ ui.chain
const CHAIN = `(() => { ${'' /* values of a formula, not of the program */} const c = window.C = BL.ui.chain({ id: 'k3-chain', label: 'The chain of factors', rows: [{ title: 'Dose rate', factors: ['A', 'B', 'C', 'D', 'E'].map((k, i) => ({ id: k, name: 'Factor ' + k + ', by name', value: (1 + i / 10).toFixed(3), unit: i ? '' : 'Gy/min', source: 'Where ' + k + ' comes from' })), result: { id: 'r', name: 'Dose rate', unit: 'Gy/min', source: 'Step 1' } , unknown: 'r' },
    { title: 'Time', factors: [{ id: 'p', name: 'Prescription', value: '5', unit: 'Gy' }, { id: 'r2', op: '\u00f7', name: 'Dose rate', value: '2.000', unit: 'Gy/min' }], result: { id: 't', name: 'Beam-on time', unit: 's', source: 'Your answer' }, unknown: 't' }],
    onCheck: a => { window.GOT = a; return { r: { value: '3.31', source: 'Worked' } }; } }); BL.ui.workbenchNow().wb.stage.appendChild(c.el); return true; })()`;
if (want('chain')) for (const [size, text] of [['1440x900', 0], ['375x812', 0], ['320x640', 150]]) await at(size, text, async (s, L) => {
  await go(s, 'kv'); await s.eval(CLEAR); await s.eval(CHAIN); await s.wait(400);
  const READ = "(() => { const e = document.getElementById('k3-chain'), b = e.parentNode, S = document.documentElement, t = k => { const x = document.getElementById('k3-chain-' + k), v = x.querySelector('.chain-v'), n = x.querySelector('.chain-k'); return { cls: x.className, v: v.textContent, first: v.getBoundingClientRect().top < n.getBoundingClientRect().top + 1 && (v.getBoundingClientRect().left <= n.getBoundingClientRect().left + 1), over: x.scrollWidth > x.clientWidth + 1 }; }; const wb = BL.ui.workbenchNow().wb; return { cols: e.dataset.cols, h: e.offsetHeight, body: b.clientHeight, a: t('A'), r: t('r'), t: t('t'), ops: Array.from(e.querySelectorAll('.chain-op')).map(o => o.textContent.trim()).join(' '), page: S.scrollWidth - S.clientWidth, box: e.scrollWidth - e.clientWidth, tool: wb.toolbar.getClientRects().length, status: !!wb.stageEl.querySelector('.wb-statusline') && wb.stageEl.querySelector('.wb-statusline').getClientRects().length, fc: getComputedStyle(document.getElementById('k3-chain-t')).outlineStyle }; })()";
  const r = await J(s, READ);
  ok(r.t.cls.includes('slot') && /\?/.test(r.t.v) && r.fc === 'dashed' && r.r.cls.includes('slot'), L + ' chain: the unknown is a dashed open slot with no value', r);
  ok(r.a.first && r.a.v === '1.000\u00a0Gy/min', L + ' chain: the value stands first, then its name', r.a);
  ok(/\u00d7/.test(r.ops) && /\u00f7/.test(r.ops) && /=/.test(r.ops), L + ' chain: the operators stand between the factors and the result after =', r.ops);
  ok(Math.abs(r.body - r.h) <= 8, L + ' chain: the stage body is as tall as the chain', r);
  ok(r.page <= 0 && r.box <= 1 && !r.a.over && !r.t.over, L + ' chain: nothing scrolls sideways', r);
  ok(r.cols === (size === '1440x900' ? 'line' : size === '320x640' ? 'stack' : 'sum'), L + ' chain: its columns follow its width', r.cols);
  ok(r.tool > 0 && r.status > 0, L + ' chain: the toolbar and the status line stay', r);
  await s.eval("C.check({ t: '91' })"); await s.wait(100);
  const q = await J(s, READ);
  ok(q.t.cls.includes('yours') && q.t.v.indexOf('91') === 0 && q.r.cls === 'chain-f' && q.r.v.indexOf('3.31') === 0 && await s.eval("GOT.t === '91'"), L + ' chain: Check puts the answer in its slot, in the accent, and the worked value in the other', q);
  if (size === '1440x900') {
    // rows without ids, and a result with an id of its own that is asked for as 'result'
    const u = await J(s, `(() => { const st = BL.ui.workbenchNow().wb.stage, f = (n, v) => ({ name: n, value: v }), rd = (c, k) => { const e = c.term(k); return e ? e.className + '|' + e.querySelector('.chain-v').textContent : null; };
      const c = BL.ui.chain({ id: 'k3-two', rows: [{ factors: [f('A', '2'), f('B', '3')], result: { name: 'First', unit: 'Gy' }, unknown: 'result' }, { factors: [f('C', '4'), f('D', '5')], result: { name: 'Second' }, unknown: 'result' }] }); st.appendChild(c.el);
      const ids = Array.from(c.el.querySelectorAll('[id]')).map(e => e.id), open = [rd(c, 'r1-result'), rd(c, 'r2-result')]; c.check({ 'r1-result': '6' }); const half = [rd(c, 'r1-result'), rd(c, 'r2-result')]; c.check({ 'r1-result': '6', result: '20' }); const both = [rd(c, 'r1-result'), rd(c, 'result')];
      const d = BL.ui.chain({ id: 'k3-own', factors: [f('A', '2'), f('B', '3')], result: { id: 'r', name: 'Product' }, unknown: 'result' }); st.appendChild(d.el); const was = rd(d, 'r'); d.check({ result: '6' }); const now = rd(d, 'r'); d.reset(); d.check({}); const none = rd(d, 'result'); d.reset(); d.check('7'); return { ids, open, half, both, was, now, none, one: rd(d, 'r') }; })()`);
    ok(u.ids.length === 6 && new Set(u.ids).size === 6, 'chain of two rows without ids: every term has an id of its own', u.ids);
    ok(u.open.every(t => /slot/.test(t)) && /yours\|6/.test(u.half[0]) && /slot/.test(u.half[1]), 'chain of two rows: each result is asked for by itself; an answer not given leaves its slot open', u);
    ok(/yours\|6/.test(u.both[0]) && /yours\|20/.test(u.both[1]), 'chain of two rows: both answers stand in their rows', u.both);
    ok(/slot/.test(u.was) && /yours\|6/.test(u.now) && /slot/.test(u.none) && /yours\|7/.test(u.one), 'chain: a result with an id of its own also answers to result', u);
  }
  if (size === '375x812') {
    const bar = () => J(s, "(() => { const vis = e => e.getClientRects().length > 0; const b = document.querySelector('nav.tabbar, #tabbar') || (document.getElementById('tab-menu') || {}).parentNode; return b ? { n: Array.from(b.querySelectorAll('button, a')).filter(vis).map(e => e.textContent.trim()), norun: document.body.hasAttribute('data-norun') } : null; })()");
    const b = await bar();
    if (!b) note('no phone bar found'); else {
      await go(s, 'kv'); await s.eval("(() => { const w = BL.ui.workbenchNow().wb; for (const x of Array.from(w.toolbar.querySelectorAll('.btn.primary'))) x.remove(); return true; })()"); await s.wait(700);
      const c = await bar(); ok(c.norun && c.n.length === 4 && !c.n.some(t => /^run$/i.test(t)), 'a set-up without a run: the phone bar has four tabs and no Run', c);
    }
  }
});
// ------------------------------------------------------------------ ui.imagePane
if (want('image')) {
  const MAKE = (w, h, o) => `(() => { const n = ${o.n || 384}, v = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = (i + j) % 2 ? 100 : -100;
    const b = BL.h('div', { id: 'k3-host', style: 'position:relative;width:${w}px;height:${h}px;overflow:hidden' }), T = (k, t) => BL.ui.button({ id: 'k3-t' + k, label: t, kind: 'quiet', size: 'small' });
    const p = window.P = BL.ui.imagePane({ id: 'k3-pane', title: 'Slice', image: { v, nx: n, dx: 0.1 }, W: 400, L: 40, valueUnit: 'HU', roi: { x: 0, y: 0, r: 3 }, tools: ${o.tools ? "[T(1, 'Save the image'), T(2, 'Region'), T(3, 'Line profile'), T(4, 'Measure distance')]" : '[]'} });
    p.el.style.cssText = 'position:absolute;inset:0;height:100%'; b.appendChild(p.el); const s = document.getElementById('view'); s.insertBefore(b, s.firstChild); p.redraw(); return true; })()`;
  const READ = "(() => { const g = P.geom(), c = document.querySelector('#k3-pane canvas'), o = document.querySelector('#k3-pane .img-over'), I = c.getBoundingClientRect(), q = s => Array.from(o.querySelectorAll(s)).map(e => e.getBoundingClientRect()), box = document.getElementById('k3-pane-box').getBoundingClientRect(), t = document.querySelector('#k3-pane .wb-pane-tools').getBoundingClientRect(), n = document.getElementById('k3-pane-title').getBoundingClientRect(), w = document.getElementById('k3-pane-wl').getBoundingClientRect(); return { scale: g.scale, crisp: g.crisp, cw: c.width, w: I.width, h: I.height, I: [I.left, I.top, I.right, I.bottom], sc: q('.img-scale, [data-of=scale]').map(r => [r.left, r.top, r.right, r.bottom]), col: q('[data-of=colour]').map(r => [r.left, r.top, r.right, r.bottom]).concat([(r => [r.left, r.top, r.right, r.bottom])(document.querySelector('#k3-pane .img-map').getBoundingClientRect())]), box: [box.left, box.top, box.right, box.bottom], tools: [t.left, t.top, t.width], name: [n.right, n.bottom], wl: [w.right, w.bottom, w.left], wlText: document.getElementById('k3-pane-wl').textContent, render: getComputedStyle(c).imageRendering, roi: getComputedStyle(o.querySelector('.img-roi')).stroke, under: getComputedStyle(o.querySelector('.img-roi-under')).stroke, acc: BL.css('--screen-accent'), size: Math.min.apply(null, Array.from(o.querySelectorAll('text')).map(e => parseFloat(getComputedStyle(e).fontSize))) }; })()";
  await at('1440x900', 0, async s => {
    await go(s, 'about');
    for (const [w, h, o, want2] of [[600, 500, {}, 1], [980, 900, {}, 2], [600, 500, { n: 128 }, 3], [330, 300, { tools: true }, 0]]) {
      await s.eval("(() => { const e = document.getElementById('k3-host'); if (e) e.remove(); return true; })()"); await s.eval(MAKE(w, h, o)); await s.wait(300);
      const r = await J(s, READ), L = 'image ' + (o.n || 384) + ' in ' + w + ' x ' + h;
      if (want2) ok(r.scale === want2 && r.crisp && r.cw === (o.n || 384) && r.render === 'pixelated', L + ': ' + want2 + ' screen pixels an image pixel, crisp', r);
      else ok(r.scale < 1 && !r.crisp && r.cw === Math.round(r.w), L + ': averaged by area onto the screen\'s own pixels', r);
      ok(Math.abs(r.w - r.h) < 1.01, L + ': square pixels', r);
      ok(r.sc.length === 2 && r.sc.every(b => b[1] >= r.I[3]) && r.sc[0][0] <= r.I[0] + 3, L + ': the scale bar is wholly below the image, at its lower left', { I: r.I, sc: r.sc });
      ok(r.col.length >= 4 && r.col.every(b => b[0] >= r.I[2]), L + ': the colour bar is wholly to the right', { I: r.I, col: r.col });
      ok(r.sc.concat(r.col).every(b => b[0] >= r.box[0] - 0.5 && b[2] <= r.box[2] + 0.5 && b[3] <= r.box[3] + 0.5), L + ': both inside the pane', r);
      ok(r.size >= 12, L + ': no lettering under 12 px', r.size);
      if (o.tools) ok(r.tools[1] >= Math.max(r.name[1], r.wl[1]) - 1, L + ': the tools dropped to a row of their own', r);
      else { ok(/W 400/.test(r.wlText) && /L 40/.test(r.wlText), L + ': W and L in the title band', r.wlText); ok(r.wl[1] <= r.box[1] + 1, L + ': W and L stand off the image', r); }
    }
    await s.eval('P.setWindow(1500, -300)'); await s.wait(80); ok(await s.eval("/W 1500/.test(document.getElementById('k3-pane-wl').textContent) && /L \\u2212300/.test(document.getElementById('k3-pane-wl').textContent)"), 'image: the read-outs follow the window');
    // an even chequer of -100 and 100 averages to 0 when it is made smaller: no pixel keeps a full -100 or 100
    const a = await J(s, "(() => { P.set({ W: 200, L: 0 }); P.geom(); const c = document.querySelector('#k3-pane canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return [lo, hi, c.width]; })()");
    ok(a[0] > 5 && a[1] < 250, 'image: made smaller by area averaging, not by dropping pixels', a);
    const p = await J(s, "(() => { P.set({ plot: { x: { label: 'Detector', ticks: [[0, '1'], [1, '384']] }, y: { label: 'Angle', ticks: [[0, '0'], [1, '360']] } }, colourBar: false }); const g = P.geom(), b = document.getElementById('k3-pane-box'); return { g: g.image, w: b.clientWidth, h: b.clientHeight, bar: g.bar }; })()");
    ok(p.g.w > p.w * 0.6 && p.g.h > p.h * 0.6 && !p.bar, 'image: a data plot fills its axes and has no scale bar', p);
  });
}
// the lowest and highest value of an image say nothing about how wide its pane must be
if (want('image')) for (const [size, min, max, o, want3] of [['375x812', -1000, 1000, {}, 'single'], ['1440x900', 600, 4000, {}, 'two'], ['1440x900', -1000, 1000, { minW: 900 }, 'single']]) await at(size, 0, async (s, L) => {
  await go(s, 'ct'); await s.eval(CLEAR);
  const r = await J(s, `(async () => { const v = Float32Array.from({ length: 4096 }, (_, i) => i - 2048), o = ${JSON.stringify(o)}, mk = i => BL.ui.imagePane(Object.assign({ id: 'k3-w' + i, title: 'Image ' + i, image: { v, nx: 64, dx: 0.1 }, min: ${min}, max: ${max} }, o)); BL.ui.workbenchNow().wb.panes([mk(1), mk(2)]); await new Promise(f => setTimeout(f, 400)); const b = document.getElementById('k3-w1').closest('.wb-stage-body'); return { layout: b.dataset.layout, w: b.clientWidth, seen: [1, 2].map(i => Math.round(document.getElementById('k3-w' + i).getBoundingClientRect().width)) }; })()`);
  ok(r.layout === want3 && r.seen.filter(w => w > 0).length === (want3 === 'two' ? 2 : 1), L + ': two image panes from ' + min + ' to ' + max + (o.minW ? ' with minW ' + o.minW : '') + ' stand ' + want3, r);
});
// ------------------------------------------------------------------ the stage budget, the bars and the messages
if (want('stage')) {
  await at('1440x900', 150, async s => { for (const r of ['bench-pdd', 'linac']) { await go(s, r); const q = await J(s, "({ cap: BL.ui.stage.cap(BL.ui.workbenchNow().wb.stage), px: BL.ui.px(1) })"); ok(q.cap >= 240 * q.px - 1, r + ' at 150 % text: the stage budget keeps 240 px times the text size', q); } });
  await at('1024x768', 0, async s => {
    for (const r of ['bench-pdd', 'beams', 'beams-x6pdd']) {
      await go(s, r, 2200);
      const q = await J(s, `(() => { const b = BL.ui.workbenchNow().wb.toolbar, B = b.getBoundingClientRect(), vis = e => e.getClientRects().length && getComputedStyle(e).display !== 'none', cut = Array.from(b.querySelectorAll('button, input, .wb-toolbar-label')).filter(vis).filter(e => { const c = e.getBoundingClientRect(); return c.width > 1 && (c.right > B.right + 1 || c.left < B.left - 1); }).map(e => e.id || e.textContent), l = b.querySelector('.wb-toolbar-label'); return { sw: b.scrollWidth, cw: b.clientWidth, cut, label: l && vis(l) && l.getBoundingClientRect().width > 1 ? l.scrollWidth - l.clientWidth : 0, seg: ['bench-scale-log', 'bench-scale-lin'].map(i => { const e = document.getElementById(i); return e ? [e.getBoundingClientRect().width, e.scrollWidth <= e.clientWidth + 1] : null; }), unnamed: Array.from(b.querySelectorAll('button')).filter(vis).filter(e => !(e.getAttribute('aria-label') || e.textContent.trim())).length }; })()`);
      ok(q.sw <= q.cw + 1 && !q.cut.length, r + ' at 1024 x 768: no tool is cut', q); ok(q.label <= 1, r + ' at 1024 x 768: the stage title is whole or gone', q.label);
      if (r === 'bench-pdd') ok(q.seg.every(x => x && x[0] > 24 && x[1]), 'bench at 1024 x 768: Log and Linear whole', q.seg);
      ok(!q.unnamed, r + ' at 1024 x 768: every tool keeps its name', q.unnamed);
      const w = await J(s, "Array.from(BL.ui.workbenchNow().wb.toolbar.querySelectorAll('.is-wordless')).map(b => { const t = b.querySelector('.btn-label, .seg-word'), c = t.getBoundingClientRect(); return [t.textContent, t.classList.contains('sr'), c.width <= 1, !!b.title]; })");
      ok(w.every(x => x[0] && x[1] && x[2] && x[3]) && (r !== 'bench-pdd' || w.length > 0), r + ' at 1024 x 768: a word that went is kept for speech and in the title', w);
    }
  });
  await at('1024x768', 0, async s => {
    await go(s, 'about');
    await s.eval("(() => { const h = BL.h, U = BL.ui, bar = h('div', { id: 'k3-bar', role: 'toolbar', 'aria-label': 'Test tools', style: 'display:flex;gap:4px;width:300px' }); for (const [i, t] of [['play', 'Play the turn'], ['step', 'One projection'], ['layers', 'Slice plane'], ['download', 'Save the picture'], ['info', 'About this view'], ['close', 'Close']]) bar.appendChild(U.button({ id: 'k3-b-' + i, icon: i, label: t, kind: 'quiet', size: 'small', onClick: () => { window.HIT = i; } })); const v = document.getElementById('view'); v.insertBefore(bar, v.firstChild); window.FB = U.foldBar(bar); return FB === U.foldBar(bar) || true; })()"); await s.wait(500);
    const R = "(() => { const b = document.getElementById('k3-bar'), vis = Array.from(b.querySelectorAll('button')).filter(e => e.getClientRects().length), B = b.getBoundingClientRect(); return { sw: b.scrollWidth, cw: b.clientWidth, n: vis.length, past: vis.filter(e => e.getBoundingClientRect().right > B.right + 1).map(e => e.id), stops: vis.filter(e => e.tabIndex === 0).length, more: vis.some(e => /more/.test(e.id)), names: vis.every(e => (e.getAttribute('aria-label') || e.textContent).trim()) }; })()";
    let q = await J(s, R); ok(q.sw <= q.cw + 1 && !q.past.length && q.names && q.stops === 1, 'foldBar: a toolbar outside a simulator folds to its width, one Tab stop, every tool named', q);
    await s.eval("document.getElementById('k3-bar').style.width = '1000px'"); await s.wait(500); q = await J(s, R); ok(q.n === 6 && !q.more, 'foldBar: with room every tool is back', q);
    await s.eval("document.getElementById('k3-bar').style.width = '150px'"); await s.wait(500); q = await J(s, R); ok(q.more && q.sw <= q.cw + 1, 'foldBar: with little room the rest is in More', q);
    // a tick box in such a bar: with too little room it goes into More, whole, and comes back whole
    await s.eval("(() => { const b = document.getElementById('k3-bar'); for (const e of Array.from(b.querySelectorAll('button'))) if (/^k3-b-/.test(e.id)) e.remove(); b.insertBefore(BL.ui.seg({ id: 'k3-sg', ariaLabel: 'View', size: 'small', items: [['a', 'Simulated'], ['b', 'Measured']], value: 'a' }), b.firstChild); b.insertBefore(BL.ui.toggle({ id: 'k3-tk', label: 'Show the outlines', check: true, value: true }), b.firstChild); b.style.width = '230px'; return true; })()"); await s.wait(500);
    const T = "(() => { const b = document.getElementById('k3-bar'), t = document.getElementById('k3-tk'); return { tick: t.getClientRects().length > 0, sw: b.scrollWidth, cw: b.clientWidth, more: Array.from(b.querySelectorAll('button')).some(e => /more/.test(e.id) && e.getClientRects().length) }; })()";
    let k = await J(s, T); ok(k.more && k.sw <= k.cw + 1, 'foldBar: with too little room a part goes into More whole, and nothing is cut', k);
    await s.eval("document.getElementById('k3-bar').style.width = '600px'"); await s.wait(500); k = await J(s, T); ok(k.tick && !k.more, 'foldBar: and comes back with room', k);
  });
  // the CT page's row on a phone: its key Step through stands in More, as an item that says whether it is on
  await at('375x812', 0, async (s, L) => {
    await go(s, 'ct', 2200);
    const R = "(() => { const b = BL.ui.workbenchNow().wb.toolbar, B = b.getBoundingClientRect(), E = b.querySelector('.wb-toolbar-end').getBoundingClientRect().left, r = i => { const e = document.getElementById(i); return e && e.getClientRects().length ? [e.getBoundingClientRect().left - B.left, e.getBoundingClientRect().right - E] : null; }; return { sim: r('ct-src-sim'), own: r('ct-src-own'), tick: r('ct-stepmode') }; })()";
    let q = await J(s, R); ok(!q.tick && (!q.sim || q.sim[1] <= 0) && (!q.own || q.own[1] <= 0), L + ' ct: the key Step through gave way, and nothing in the row is cut', q);
    const item = "(() => { document.getElementById('ct-more').click(); const e = document.getElementById('ct-stepmode-folded'); return e ? { role: e.getAttribute('role'), on: e.getAttribute('aria-checked'), text: e.textContent.trim(), h: e.getBoundingClientRect().height } : null; })()";
    const a = await J(s, item); ok(a && a.role === 'menuitemcheckbox' && a.on === 'false' && a.text.length > 8 && a.h >= 36, L + ' ct: More holds it with its words, as an item that is off', a);
    const last = await J(s, "(() => { const L = Array.from(document.querySelectorAll('.ui-menu.is-sheet .ui-menu-item')).filter(e => e.getClientRects().length), out = L.filter(e => { const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.bottom - 4); return !t || !e.contains(t); }).map(e => e.textContent); return { n: L.length, out }; })()");
    ok(last.n >= 2 && !last.out.length, L + ' ct: no item of More lies under the bottom bar', last);
    if (a) { await s.eval("document.getElementById('ct-stepmode-folded').click()"); await s.wait(500); ok(await s.eval("(e => e.checked === true || e.getAttribute('aria-pressed') === 'true')(document.getElementById('ct-stepmode'))"), L + ' ct: a press in More turns it on'); const c = await J(s, "(() => { let e = document.getElementById('ct-stepmode-folded'); if (!e && document.getElementById('ct-more')) { document.getElementById('ct-more').click(); e = document.getElementById('ct-stepmode-folded'); } const own = document.getElementById('ct-stepmode'); return { folded: !!e, on: e ? e.getAttribute('aria-checked') : own.getClientRects().length ? own.getAttribute('aria-pressed') : null }; })()"); ok(c.on === 'true', L + ' ct: and More, or the key in the row, then says it is on', c); await s.eval("(document.getElementById('ct-stepmode-folded') || document.getElementById('ct-stepmode')).click(); true"); await s.wait(400); }
    await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await s.wait(1200);
    q = await J(s, R); ok(q.tick && (!q.sim || q.sim[1] <= 0) && (!q.own || q.own[1] <= 0), 'ct widened to 1440 px: the key is back in the row', q);
  });
  // two sentences close together are both heard: the live region's texts are kept as they pass
  await at('1440x900', 0, async s => {
    await go(s, 'about'); await s.eval("(() => { window.HEARD = []; for (const r of document.querySelectorAll('[aria-live], [role=status]')) new MutationObserver(() => { const t = r.textContent.trim(); if (t) HEARD.push(t); }).observe(r, { childList: true, characterData: true, subtree: true }); return true; })()");
    await s.eval("BL.ui.announce('Mission complete: Depth dose', { keep: true, tag: 'mission' }); BL.ui.announce('Run finished. 20 000 histories.', { keep: true }); BL.ui.announce('A plain message')"); await s.wait(1600);
    const q = await J(s, 'HEARD'); ok(q.some(t => /Mission complete/.test(t)) && q.some(t => /Run finished/.test(t)), 'announcer: a mission\'s end and a run\'s end are both said', q);
    await go(s, 'bench-pdd'); await s.eval("(() => { window.HEARD = []; for (const r of document.querySelectorAll('[aria-live], [role=status]')) new MutationObserver(() => { const t = r.textContent.trim(); if (t) HEARD.push(t); }).observe(r, { childList: true, characterData: true, subtree: true }); const p = document.querySelector('.ui-predict input'); return !!p; })()");
    // no prediction locked: the run then says 'Measured: ...' beside its own closing sentence
    await s.eval("BL.bench.scene.target = 1500000; document.getElementById('bench-run').click()"); for (let i = 0; i < 120; i++) { await s.wait(500); if (await s.eval("HEARD.some(t => /Measured/.test(t)) && HEARD.some(t => /histories|finished|done/i.test(t) && !/Measured/.test(t))")) break; }
    const m = await J(s, 'HEARD'); ok(m.some(t => /Measured/.test(t)) && m.some(t => !/Measured/.test(t) && /histories|finished|done/i.test(t)), 'announcer: on bench-pdd the measured value and the run\'s end are both said', m.slice(-6));
  });
  await at('1440x900', 0, async s => {
    await go(s, 'linac'); await s.eval("(() => { const h = BL.ui.workbenchNow().wb.head.querySelector('h1'); h.tabIndex = -1; h.focus(); return document.activeElement === h; })()");
    await s.eval("document.getElementById('linac-expand').click()"); await s.eval("(() => { const h = BL.ui.workbenchNow().wb.head.querySelector('h1'); return true; })()"); await s.wait(300);
    const on = await s.eval("document.documentElement.getAttribute('data-focus') === 'stage'"); ok(on, 'full window: opened');
    await s.eval("document.getElementById('linac-expand').click()"); await s.wait(300);
    await s.eval("(() => { const h = BL.ui.workbenchNow().wb.head.querySelector('h1'); h.focus(); document.documentElement.setAttribute('data-focus', 'stage'); return true; })()"); await s.wait(200);
    ok(await s.eval('document.activeElement === BL.ui.workbenchNow().wb.stageEl'), 'full window: a focus in the clipped head moves to the stage', await s.eval('document.activeElement.className'));
  });
}
// ------------------------------------------------------------------ the Trace
if (want('trace')) await at('1440x900', 0, async s => {
  await s.eval("(() => { window.LIS = { d: 0, w: 0 }; const wrap = (o, k, ev) => { const a = o.addEventListener, r = o.removeEventListener, m = new Set(); o.addEventListener = function (t, f) { if (t === ev && !m.has(f) && /S\\.open/.test(String(f))) { m.add(f); LIS[k] = m.size; } return a.apply(this, arguments); }; o.removeEventListener = function (t, f) { if (t === ev) { m.delete(f); LIS[k] = m.size; } return r.apply(this, arguments); }; }; wrap(document, 'd', 'bl:stagebudget'); wrap(window, 'w', 'resize'); return true; })()");
  await go(s, 'about');
  // the charts of the test hear the same events: only the trace's own handlers are counted (they ask whether it is open)
  await go(s, 'linac');
  await s.eval("(() => { const w = BL.ui.workbenchNow().wb; for (const c of Array.from(w.stage.children)) c.remove(); const c = window.CT = new BL.Chart(w.stage, { aspect: 0.5 }); const f = k => Array.from({ length: 21 }, (_, i) => [i, k * Math.pow(10, -i * 0.4)]); window.SPEC = (k, log) => ({ x: { label: 'depth, cm', name: 'depth', unit: 'cm' }, y: { label: 'transmission', name: 'transmission', log: log }, series: [{ name: 'Lead', color: '--s1', pts: f(k) }], label: 'Test' }); c.set(SPEC(1, true)); w.trace({ chart: c }); return true; })()"); await s.wait(400);
  await s.eval('BL.trace.now().openIt()'); await s.wait(300);
  const held = await J(s, 'LIS'); ok(held.d === 1 && held.w === 1, 'trace: an open curve hears the stage budget and the window once each', held);
  const READ = "(() => { const S = BL.trace.now(), t = document.querySelector('.trace-table, .trace-table-scroll table, .wb table'), b = document.querySelector('.trace-bar') || document.body; return { bar: b.textContent, st: S && S.state ? S.state() : null, rows: Array.from(document.querySelectorAll('.trace-table-scroll tbody tr')).map(r => Array.from(r.children).map(c => c.textContent).join(' | ')) }; })()";
  const keysTo = async k => { await s.eval("(() => { const e = window.CT.el.querySelector('canvas') || window.CT.el; e.tabIndex = e.tabIndex < 0 ? 0 : e.tabIndex; e.focus(); return true; })()"); await press(s, k); await s.wait(120); };
  await keysTo('End'); let r = await J(s, READ); note('trace at the last point of 1e-8: ' + r.bar.replace(/\s+/g, ' ').slice(0, 160));
  ok(/1\.00\u00a0\u00d7\u00a010\u207b\u2078/.test(r.bar), 'trace: 1e-8 on a log axis reads as a power of ten, not 0', r.bar.slice(0, 200));
  const tb = await s.eval("(() => { const b = Array.from(document.querySelectorAll('.trace-bar button, .wb-stage button')).find(x => /table/i.test(x.textContent + (x.getAttribute('aria-label') || ''))); if (b) b.click(); return b ? b.id || b.textContent : ''; })()"); await s.wait(300);
  r = await J(s, READ); ok(r.rows.length === 21 && !r.rows.some(t => /\| 0(\.0+)?$/.test(t)), 'trace: no row of the table reads as 0', { tb, last: r.rows.slice(-3) });
  const was = r.rows[0]; await s.eval('window.CT.set(SPEC(5, true))'); await s.wait(700); const q = await J(s, READ);
  ok(q.rows.length === 21 && q.rows[0] !== was && /5/.test(q.rows[0]), 'trace: new data in the chart gives a new table', { was, now: q.rows[0] });
  ok(/5\.00\u00a0\u00d7\u00a010\u207b\u2078/.test(q.bar), 'trace: and a new reading at the same place', q.bar.slice(0, 200));
  await s.eval("(() => { const p = SPEC(2, true); window.CT.set({ ...p, series: [] }); return true; })()"); await s.wait(500); ok(!errs(s).length, 'trace: a chart emptied under it is no error', errs(s).slice(0, 2));
  await s.eval('window.CT.set(SPEC(2, true)); BL.ui.workbenchNow().wb.trace(null)'); await s.wait(300);
  ok(await s.eval("!Array.from(document.querySelectorAll('.wb-toolbar button')).some(b => /^trace/i.test(b.textContent.trim()) && b.getClientRects().length)"), 'wb.trace(null): the Trace button is gone');
  for (let i = 0; i < 3; i++) { await go(s, 'linac', 900); await s.eval("(() => { const w = BL.ui.workbenchNow().wb, c = new BL.Chart(w.stage, { aspect: 0.5 }); c.set(SPEC(1, true)); w.trace({ chart: c }); return true; })()"); await s.wait(200); }
  await go(s, 'about'); const end = await J(s, 'LIS'); ok(end.d === 0 && end.w === 0, 'trace: no listener is left on the document or the window after three visits', end);
});
// ------------------------------------------------------------------ ui.reading and the prediction
if (want('reading')) await at('1440x900', 0, async s => {
  await go(s, 'about');
  await s.eval("(() => { window.WENT = []; const f = BL.ui.reading({ id: 'k3-rd', eyebrow: 'Guide', title: 'A lesson', meta: ['Set 1', '10 min'], spine: { label: 'Steps', items: [{ id: 'k3-s1', label: 'Read', state: 'done', onSelect: () => WENT.push(1) }, { id: 'k3-s2', label: 'Measure', current: true }, { id: 'k3-s3', label: 'Judge', state: 'due' }] }, progress: { value: 1, max: 3, text: '1 of 3 steps' } }); window.RF = f; const v = document.getElementById('view'); BL.clear(v); v.appendChild(f.root); window.PN = Array.from(f.progress.querySelectorAll('*')); return true; })()"); await s.wait(300);
  const q = await J(s, "({ cur: Array.from(document.querySelectorAll('#k3-rd [aria-current]')).map(e => e.id + '=' + e.getAttribute('aria-current')), done: document.getElementById('k3-s1').textContent, seen: document.querySelector('#k3-rd .rd-steps').getClientRects().length, role: RF.progress.getAttribute('role'), now: RF.progress.getAttribute('aria-valuenow'), text: RF.progress.textContent, meta: RF.meta.textContent, page: document.documentElement.scrollWidth - innerWidth })");
  ok(q.cur.join() === 'k3-s2=step' && /done/.test(q.done) && q.seen, 'reading: the spine, its current step in aria-current, a done step in words', q);
  ok(q.role === 'progressbar' && q.now === '1' && q.text === '1 of 3 steps' && /Set 1/.test(q.meta), 'reading: the reading line and the quiet line', q);
  const x = await J(s, "['.rd-title', '.rd-meta', '.rd-spine', '.rd-head > .wb-eyebrow'].map(q => Math.round(document.querySelector('#k3-rd ' + q).getBoundingClientRect().left))");
  ok(new Set(x).size === 1, 'reading: the title, the quiet line and the spine share one left edge', x);
  await s.eval("document.getElementById('k3-s1').click(); RF.setProgress({ value: 2, max: 3, text: '2 of 3 steps' })");
  ok(await s.eval("WENT.length === 1 && RF.progress.textContent === '2 of 3 steps' && Array.from(RF.progress.querySelectorAll('*')).every((e, i) => e === PN[i])"), 'reading: setProgress changes the value and the text and replaces no node');
  await s.eval("RF.setSpine([{ id: 'k3-s3', label: 'Judge', current: true }])"); ok(await s.eval("document.querySelectorAll('#k3-rd .rd-step').length === 1"), 'reading: setSpine writes it again');
});
if (want('predict')) await at('1440x900', 0, async s => {
  for (const r of ['motion', 'radbio-bed', 'xray']) {
    await go(s, r, 1800);
    const q = await J(s, "(() => { const p = Array.from(document.querySelectorAll('.ui-predict')).find(e => e.querySelector('input')); if (!p) return null; const i = p.querySelector('input'), b = p.querySelector('button'), a = { off: b.getAttribute('aria-disabled'), dis: b.disabled, prim: b.classList.contains('primary') }; b.click(); a.same = p.contains(i) && i.isConnected; i.value = '1.5'; i.dispatchEvent(new Event('input', { bubbles: true })); a.on = b.getAttribute('aria-disabled'); i.value = '-'; i.dispatchEvent(new Event('input', { bubbles: true })); a.back = b.getAttribute('aria-disabled'); return a; })()");
    if (!q) { note(r + ': no prediction with a number here'); continue; }
    ok(q.off === 'true' && !q.dis && !q.prim && q.same && q.on !== 'true' && q.back === 'true', r + ': the prediction\'s lock is quiet and waits for a number', q);
  }
});
// ------------------------------------------------------------------ the topic row, one pane on a phone, units in a record, wb.changed()
if (want('after')) {
  const tap = async (s, x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await s.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const TOPICS = "(() => { const U = BL.ui; U.workbenchNow().wb.topics(U.tabs({ id: 'k3-top', label: 'Topics', items: [['a', 'Depth dose'], ['b', 'Range and energy'], ['c', 'Spread-out peak'], ['d', 'Lateral spread'], ['e', 'Biological weight'], ['f', 'Neutrons']], value: 'a', panel: BL.h('div') })); return true; })()";
  const EDGE = `(() => { const box = document.querySelector('.wb-topics'), row = box.querySelector('.tabs, [role="tablist"], .ui-tabs'), R = e => e.getBoundingClientRect(), rr = R(row);
    const tabs = Array.from(row.querySelectorAll('button')).map(R).map(r => ({ l: Math.max(r.left, rr.left), r: Math.min(r.right, rr.right), t: r.top, b: r.bottom })).filter(r => r.r - r.l > 1);
    const ar = Array.from(box.querySelectorAll('.tabs-back, .tabs-more')).filter(e => e.getClientRects().length).map(e => ({ more: e.classList.contains('tabs-more'), dim: +getComputedStyle(e).opacity < 1, q: R(e) })), m = ar.find(a => a.more);
    const over = ar.filter(a => tabs.some(t => Math.min(a.q.right, t.r) - Math.max(a.q.left, t.l) > 0.5 && Math.min(a.q.bottom, t.b) - Math.max(a.q.top, t.t) > 0.5)).length;
    return { n: ar.length, over, out: ar.filter(a => a.q.right > R(box).right + 1).length, dim: ar.filter(a => a.dim).map(a => (a.more ? 'more' : 'back')).join(), at: Math.round(row.scrollLeft), end: Math.round(row.scrollWidth - row.clientWidth), x: m ? m.q.left + m.q.width / 2 : 0, y: m ? m.q.top + m.q.height / 2 : 0, page: document.documentElement.scrollWidth - innerWidth }; })()`;
  for (const size of ['375x812', '320x640', '1440x900']) await at(size, 0, async (s, L) => {
    await go(s, 'linac'); await s.eval(TOPICS); await s.wait(600);
    let q = await J(s, EDGE);
    if (size === '1440x900') { ok(q.n === 0, L + ' topics: a row that fits has no arrows', q); return; }
    ok(q.n === 2 && !q.over && !q.out && q.page <= 0, L + ' topics: both arrows stand beside the row, over no topic', q);
    ok(q.dim === 'back', L + ' topics: at the start only the way back is dimmed', q);
    for (let i = 0; i < 9 && q.at < q.end - 1; i++) { await tap(s, q.x, q.y); await s.wait(650); q = await J(s, EDGE); }
    ok(q.at >= q.end - 1 && q.n === 2 && !q.over && q.dim === 'more', L + ' topics: presses on the arrow lead to the last topic', q);
  });
  const PANES = `(() => { const U = BL.ui, w = U.workbenchNow().wb; for (const c of Array.from(w.stage.children)) c.remove();
    const mk = (id, k) => { const host = BL.h('div', { id: id }), c = new BL.Chart(host, { aspect: 0.6 }); return { host, draw: () => c.set({ x: { label: 'Depth', unit: 'cm' }, y: { label: 'Dose', unit: '%' }, series: Array.from({ length: 6 }, (_, i) => ({ name: 'Proton beam of ' + (60 + 30 * i) + ' MeV in water', pts: Array.from({ length: 21 }, (_, j) => [j, k * (i + 1) * j]) })) }) }; };
    const A = mk('k3-pa', 1), C = mk('k3-pb', 2);
    w.panes([{ id: 'a', title: 'Dose with depth', el: A.host, onShow: A.draw }, { id: 'b', title: 'Range', el: C.host, onShow: C.draw }], { layouts: ['single', 'two'], layout: 'two' }); return true; })()`;
  const PREAD = `(() => { const b = document.querySelector('.wb-stage-body.has-panes'); return { body: b.getBoundingClientRect().height, cap: BL.ui.stage.cap(b), panes: Array.from(b.querySelectorAll('.wb-pane')).filter(e => !e.hidden).map(p => { const x = p.querySelector('.wb-pane-box'), c = x.querySelector('canvas'), q = c && c.getBoundingClientRect(); return { cut: x.scrollHeight - x.clientHeight, canvas: q ? q.height : 0, below: q ? q.bottom - x.getBoundingClientRect().bottom : 0, own: p.style.getPropertyValue('--stage-h') }; }) }; })()`;
  for (const size of ['375x812', '320x640', '1440x900']) await at(size, 0, async (s, L) => {
    await go(s, 'kv'); await s.eval(PANES); await s.wait(900);
    const q = await J(s, PREAD); await s.wait(1200); const r = await J(s, PREAD);
    ok(r.panes.length === (size === '1440x900' ? 2 : 1) && r.panes.every(p => p.cut <= 1 && p.below <= 1 && p.canvas >= 160), L + ' panes: the picture under a legend of several lines is whole', r);
    ok(Math.abs(q.body - r.body) <= 1, L + ' panes: the height comes to rest', [q.body, r.body]);
    if (size === '1440x900') ok(Math.abs(r.body - r.cap) <= 1, L + ' panes: two panes keep the stage budget', r);
  });
  await at('375x812', 0, async (s, L) => {
    await go(s, 'about');
    await s.eval("(() => { const host = BL.h('div'); document.getElementById('view').prepend(host); host.appendChild(BL.ui.table({ id: 'k3-tb', label: 'Beams', columns: [{ label: 'Beam' }, { label: 'Energy', unit: 'MeV' }, { label: 'Depth', unit: '(cm)' }, { label: 'Dose', unit: '%' }, { label: 'Note' }], rows: [['A', '6', '1.5', '100', 'open']] })); return true; })()"); await s.wait(500);
    const q = await J(s, "Array.from(document.querySelectorAll('#k3-tb tbody tr:first-child > *')).map(c => c.getAttribute('data-label'))");
    ok(q.slice(1).join('|') === 'Energy (MeV)|Depth (cm)|Dose (%)|Note', L + ' table: a record names its column with the unit in brackets', q);
  });
  await at('1440x900', 0, async (s, L) => {
    await go(s, await s.eval("'linac-' + BL.PRESETS.linac[0].id"), 1800);
    const M = "(() => ({ mark: Array.from(document.querySelectorAll('.setup-changed')).some(e => e.getClientRects().length), hash: location.hash }))()";
    const a = await J(s, M); await s.eval('BL.ui.workbenchNow().wb.changed()'); await s.wait(1200); const b = await J(s, M);
    ok(!a.mark && b.mark && b.hash === a.hash, L + ' wb.changed(): the set-up is marked as changed, and stays so', [a, b]);
    await s.eval("document.querySelector('[id$=\"-setup-reset\"]').click()"); await s.wait(1800); const c = await J(s, M);
    ok(!c.mark && c.hash === a.hash, L + ' wb.changed(): Reset set-up takes the mark away', c);
  });
}
// ------------------------------------------------------------------ the head on a phone is one row
const HEAD = `(() => { const r = document.querySelector('.wb-title-row'), t = r && r.querySelector('h1'); if (!t) return null; const R = e => e.getBoundingClientRect(), a = R(r), b = R(t), fs = parseFloat(getComputedStyle(t).fontSize);
  const kids = Array.from(r.children).filter(c => c !== t && c.getClientRects().length).map(c => ({ n: c.classList.contains('wb-glyph') ? 'tile' : c.classList.contains('wb-head-actions') && c.querySelector(':scope > :not(button, a, .btn)') ? 'words' : c.className.split(' ')[0], l: R(c).left, r: R(c).right, t: R(c).top - a.top, h: R(c).height }));
  return { tile: !!r.querySelector('.wb-glyph'), long: r.classList.contains('is-long'), w: a.width, h: a.height, right: a.right, lines: Math.round((b.height - 4) / (1.15 * fs)), title: { l: b.left, r: b.right, t: b.top - a.top, h: b.height }, fs, kids, cut: t.scrollWidth - t.clientWidth, page: document.documentElement.scrollWidth - innerWidth, tail: r.classList.contains('is-tail'), sub: (() => { const e = document.querySelector('.wb-purpose-row > .wb-subtitle'); return e ? { w: R(e).width, row: R(e.parentElement).width, lines: Math.round(e.offsetHeight / parseFloat(getComputedStyle(e).lineHeight)) } : null; })(), field: !!r.querySelector('.wb-head-actions .ui-field') }; })()`;
if (want('head')) for (const size of ['375x812', '320x640']) await at(size, 0, async (s, L) => {
  // with the older injected title rule (panels.js) and without it: the head is the same
  const DROP = "(() => { let n = 0; for (const st of document.querySelectorAll('style')) { const t = st.textContent, k = t.replace(/\\.calm2 \\.wb-title\\{[^}]*\\}\\.calm2 \\.wb-title-row\\{[^}]*\\}/g, () => { n++; return ''; }); if (k !== t) st.textContent = k; } return n; })()";
  const IDS2 = ['tank', 'linac', 'machines', 'geom', 'tps', 'ct', 'hpfield', 'small'], seen = {};
  for (const pass of [0, 1]) {
    if (pass) await s.eval(DROP);
    for (const text of ['', '150']) {
      await s.eval("document.documentElement." + (text ? "setAttribute('data-text', '150')" : "removeAttribute('data-text')"));
      for (const id of IDS2) {
        await go(s, id, 900); await J(s, 'new Promise(r => { let n = 6; const f = () => { if (n--) requestAnimationFrame(f); else r(1); }; f(); })'); const q = await J(s, HEAD), w = id + ' ' + L + (text ? ' at 150 %' : '') + (pass ? ', the injected rule gone' : '');
        if (!q || q.field) { note(w + ': no head of this form'); continue; }
        if (q.sub) ok(q.sub.w > q.sub.row - 2 && q.sub.lines <= 2, w + ' head: the scene\'s name has a line of its own', q.sub);
        if (q.tail) { const k = q.kids[0]; ok(k.t + k.h <= q.title.h + 26 && k.r <= q.right + 1 && q.cut <= 1 && q.page <= 0, w + ' head: the switcher stands at the end of the title\'s last line', q); continue; }
        if (q.long) {
          const low = q.kids.filter(k => k.n !== 'words');
          ok(low.length > (q.tile ? 1 : 0) && low.every(k => Math.abs(k.t - low[0].t) < 8 && k.t >= q.title.h - 6 && k.r <= q.right + 1) && q.title.r - q.title.l > q.w - 2, w + ' head: a long title has the whole width, and the tile and the buttons share the row below it', q);
          ok(q.cut <= 1 && q.page <= 0, w + ' head: the title is whole', q); const key = id + text; if (pass) ok(Math.abs(seen[key] - q.h) <= 1, w + ' head: the same height as with it', [seen[key], q.h]); else seen[key] = q.h; continue;
        }
        ok(q.lines <= 3, w + ' head: beside the buttons a title has three lines at the most', q);
        ok(q.kids.every(k => (k.n === 'words' ? k.t >= Math.min(30, q.title.h) - 4 : k.t < 8) && k.r <= q.right + 1), w + ' head: every button stands in the title\'s row, at its top (words of the page\'s own on a line below)', q);
        ok(q.kids.every(k => k.n === 'words' ? true : k.n === 'tile' ? k.r <= q.title.l + 1 : k.l >= q.title.r - 1), w + ' head: the title and the buttons do not touch', q);
        ok(q.cut <= 1 && q.page <= 0 && q.title.r - q.title.l > 40, w + ' head: the title is whole', q);
        ok(q.lines === 1 || !q.kids.some(k => k.n === 'tile'), w + ' head: a title of more than one line has the tile\'s room', q);
        const key = id + text; if (pass) ok(Math.abs(seen[key] - q.h) <= 1, w + ' head: the same height as with it', [seen[key], q.h]); else seen[key] = q.h;
      }
    }
  }
});
// ------------------------------------------------------------------ a number stays with its unit
if (want('units')) await at('1440x900', 0, async s => {
  const q = await J(s, "['6 MV, 10 \\u00d7 10 cm (100 cm)', '1 of 7 set-ups', '4 x 5 cm', '50 % at 3 \\u00b0C', '2 Things in 4 hours'].map(t => { const j = BL.ui.joinUnits(t); return [j.replace(/\\u00a0/g, '~'), BL.ui.joinUnits(j) === j, j.replace(/\\u00a0/g, ' ') === t]; })");
  ok(q.map(x => x[0]).join('|') === '6~MV, 10~\u00d7~10~cm (100~cm)|1 of 7 set-ups|4~x~5~cm|50~% at 3~\u00b0C|2 Things in 4 hours' && q.every(x => x[1] && x[2]), 'units: a no-break space between a number and its unit and at a multiplication sign, once', q);
  for (const id of ['tank', 'linac', 'tps', 'hpdose']) {
    const pid = await s.eval('BL.PRESETS["' + id + '"][0].id'), was = await s.eval('JSON.stringify(BL.PRESETS["' + id + '"])');
    await go(s, id + '-' + pid, 1800);
    const r = await J(s, `(() => { const bad = []; for (const e of document.querySelectorAll('#view .wb-title, #view .wb-purpose, #view .setup-open .nm, #view .ui-hint, #view .ui-hintline-text, #view .wb-statusline .txt, #view .ui-notice, #view .ui-tile-sub')) for (const m of (e.querySelector('*') ? (() => { const c = e.cloneNode(true), a = e.querySelectorAll('*'), b = c.querySelectorAll('*'); a.forEach((x, i) => { if (getComputedStyle(x).whiteSpace === 'nowrap') b[i].textContent = ' '; }); return c.textContent; })() : e.textContent).matchAll(/\\d (?:cm|mm|MV|MeV|keV|kV|Gy|MU|%|\\u00d7)(?![A-Za-z])/g)) bad.push(m[0]); return bad; })()`);
    ok(!r.length, 'units: ' + id + ' parts no number from its unit in its head, hints, notes and status line', r);
    ok(await s.eval('JSON.stringify(BL.PRESETS["' + id + '"])') === was, 'units: ' + id + ' keeps its stored names');
    const m = await J(s, "new Promise(r => { let k = 0; const o = new MutationObserver(a => { k += a.length; }); BL.ui.tidyPage(); o.observe(document.getElementById('view'), { childList: true, characterData: true, subtree: true }); BL.ui.tidyPage(); setTimeout(() => { o.disconnect(); r(k); }, 200); })");
    ok(m <= 2, 'units: ' + id + ': a second pass writes nothing', m);
  }
});
if (want('units')) await at('375x812', 0, async (s, L) => {
  const SPLIT = `(() => { const U = /(\\d)(\\s)(?=(?:cm|mm|nm|MV|MeV|keV|kV|mGy|cGy|Gy|MU|mAs|mA|MHz|kHz|Hz|ms|mL|lp\\/mm|%|\\u00b0C|\\u00d7)(?![A-Za-z]))/g, bad = [], w = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT); let n = 0;
    for (let t; (t = w.nextNode());) { const p = t.parentElement; if (!p || p.closest('svg, select, textarea, script, style, [hidden], .sr, .visually-hidden') || !p.getClientRects().length) continue;
      for (const m of t.nodeValue.matchAll(U)) { const y = i => { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getBoundingClientRect(); return b.height ? b.top : null; }, a = y(m.index), b = y(m.index + 2); n++; if (a !== null && b !== null && Math.abs(a - b) > 6) bad.push(p.localName + '.' + String(p.className).slice(0, 30) + ': ' + t.nodeValue.slice(Math.max(0, m.index - 12), m.index + 12)); } }
    return { n, bad: Array.from(new Set(bad)) }; })()`;
  for (const id of ['tank', 'linac', 'tps', 'geom', 'xray', 'ct', 'small', 'hpdose', 'mrphys', 'dosimetry', 'mlc', 'shielding']) { await go(s, id, 1800); const q = await J(s, SPLIT); ok(!q.bad.length, 'units: ' + id + ' at ' + L + ': each of ' + q.n + ' numbers is on the line of its unit', q.bad.slice(0, 8)); }
});
// ------------------------------------------------------------------ the look of the shared parts
if (want('look')) {
  await at('1440x900', 0, async s => {
    await go(s, 'xray', 1800);
    const H = "(() => { const e = document.querySelector('.wb-hint-slot .ui-hintline, .wb-statusline .ui-hintline'), u = BL.ui.workbenchNow().wb.under; return { in: e ? ['wb-hint-slot', 'wb-statusline'].find(k => e.parentElement.classList.contains(k)) || '' : '', n: document.querySelectorAll('.wb-hint-slot .ui-hintline, .wb-statusline .ui-hintline').length, seen: !!e && e.getClientRects().length > 0, txt: document.querySelector('.wb-statusline .txt').textContent }; })()";
    const a = await J(s, H); ok(a.n === 1 && a.seen && (a.txt ? a.in === 'wb-hint-slot' : a.in === 'wb-statusline'), 'look: with an empty status line the hint stands in it', a);
    await s.eval("BL.ui.workbenchNow().wb.status('Ready.')"); const b = await J(s, H); ok(b.n === 1 && b.in === 'wb-hint-slot', 'look: with words of the lab the hint goes under the stage, one copy only', b);
    await s.eval("BL.ui.workbenchNow().wb.status('')"); ok((await J(s, H)).in === 'wb-hint-slot', 'look: it stays there');
    await go(s, 'tank', 1600); const nm = "(() => { const e = document.querySelector('.setup-open'); return [e.querySelector('.nm').textContent, e.getAttribute('aria-label')]; })()";
    const st = await s.eval("Array.from(BL.ui.workbenchNow().wb.toolbar.querySelectorAll('button, input, select, [tabindex]')).filter(e => e.getClientRects().length && !e.disabled && e.tabIndex >= 0).length"); ok(st === 1, 'look: the toolbar of the tank is one Tab stop, the list of pictures put away', st);
    const c = await J(s, nm); ok(/^Set-ups \(\d+\)$/.test(c[0]), 'look: opened from the menu the switcher says how many set-ups there are', c);
    const id = await s.eval("BL.PRESETS.tank[1].id"); await go(s, 'tank-' + id, 1500); const d = await J(s, nm); ok(!/^Set-ups/.test(d[0]) && /^Set-up: /.test(d[1]), 'look: with a set-up in the address it names it', d);
    const S = await J(s, "(() => { const box = document.createElement('div'); document.getElementById('view').appendChild(box); return ['Depth of dose (cm)', 'Dmax', 'A thing in mGy', 'Pressure', 'Dose per pulse mGy/pulse', 'FWHM in mm', 'Time 5 min'].map(t => { const x = BL.ui.tile({ id: 'k3-t' + Math.random().toString(36).slice(2), label: t, value: '1' }); box.appendChild(x.el || x); const l = (x.el || x).querySelector('.ui-tile-label > span'); return [Array.from(l.querySelectorAll('.sym')).map(e => e.textContent).join(), l.textContent === t]; }); })()");
    ok(S.map(x => x[0]).join('|') === '(cm)|Dmax|mGy||mGy/pulse|mm|min' && S.every(x => x[1]), 'look: a symbol or a unit in a read-out\'s name keeps its case', S);
    const Y = await J(s, "(() => { const v = document.getElementById('view'), p = document.createElement('p'), k = document.createElement('code'), T = 'D = M N_D,w k_Q k_B,Q (mu_en/\u03c1)_w,air over theta_x, in a_beams.js and bound_incoh'; p.textContent = T; k.textContent = T; v.appendChild(p); v.appendChild(k); BL.ui.tidyPage(v); const r = [p.innerHTML.replace(/&nbsp;|\\u00a0/g, ' '), k.textContent === T]; p.remove(); k.remove(); return r; })()");
    ok(Y[0] === 'D = M N<sub>D,w</sub> k<sub>Q</sub> k<sub>B,Q</sub> (\u03bc<sub>en</sub>/\u03c1)<sub>w,air</sub> over \u03b8<sub>x</sub>, in a_beams.js and bound_incoh' && Y[1], 'look: a symbol typed with an underscore stands with its subscript lowered; names of files and code stay', Y);
    const R = await J(s, "(() => { const by = {}; for (const t of document.querySelectorAll('.wb-tiles > .ui-tile')) { const n = t.querySelector('.ui-tile-num'); if (!n || !n.getClientRects().length) continue; const k = Math.round(t.offsetTop / 4); (by[k] = by[k] || []).push(Math.round(n.getBoundingClientRect().bottom)); } return Object.values(by); })()");
    ok(R.every(r => Math.max(...r) - Math.min(...r) <= 3), 'look: the values of one row stand on one line', R);
    await s.eval("(() => { const w = BL.ui.workbenchNow().wb; for (const e of Array.from(w.stage.children)) e.remove(); window.PN3 = w.panes(['a', 'b', 'c'].map(k => ({ id: 'l' + k, title: 'A long name of the picture ' + k, short: k === 'a' ? 'Short a' : undefined, el: BL.h('p', { text: k }) })), { layouts: ['single'], layout: 'single' }); const tb = w.toolbar; for (let i = 0; i < 6; i++) tb.insertBefore(BL.h('span', { class: 'k3-pad', style: 'flex:none;width:90px' }), tb.firstChild); return true; })()"); await s.wait(700);
    const P = "(() => { const sw = document.querySelector('.wb-pane-switch'), p = document.querySelector('.wb-pane-pick'), sel = p && p.querySelector('select'); return { sw: sw.getClientRects().length > 0, pick: !!p && p.getClientRects().length > 0, name: sel && (sel.getAttribute('aria-label') || (sel.labels[0] || {}).textContent), items: sel ? Array.from(sel.options).map(o => o.textContent) : [], v: sel && sel.value, shown: Array.from(document.querySelectorAll('.wb-pane')).filter(e => e.getClientRects().length).map(e => e.id), title: Array.from(sw.querySelectorAll('button')).map(b => b.title) }; })()";
    const p = await J(s, P); ok(p.sw !== p.pick && p.items[0] === 'Short a' && p.name === 'Picture', 'look: the switch of pictures or the list "Picture" shows, never both', p);
    if (p.pick) { await s.eval("(() => { const e = document.querySelector('.wb-pane-pick select'); e.value = '2'; e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()"); await s.wait(400); const g = await J(s, P); ok(/lc$/.test(g.shown[0] || '') && g.v === '2', 'look: the list changes the picture', g); } else note('the switch of pictures fits here');
    await s.eval("for (const e of document.querySelectorAll('.k3-pad')) e.remove(); BL.ui.stageBudget && BL.ui.stageBudget(); 1"); await s.wait(700);
    const ck = await J(s, "(() => { const c = BL.h('input', { type: 'checkbox', class: 'ui-check' }); document.getElementById('view').appendChild(c); const g = () => { const q = getComputedStyle(c); return [q.appearance, q.backgroundColor, getComputedStyle(c, '::before').visibility]; }; const a = g(); c.checked = true; return [a, g()]; })()");
    const su = await J(s, "(() => { const x = BL.h('div', { style: 'width:900px' }, BL.h('div', { class: 'wb-purpose-row has-subtitle' }, BL.h('p', { class: 'wb-subtitle', text: 'Small photon fields' }), BL.h('p', { class: 'wb-purpose is-clamped', text: 'A long purpose. '.repeat(30) }))); document.getElementById('view').appendChild(x); const e = x.querySelector('.wb-subtitle'), r = [e.offsetHeight, parseFloat(getComputedStyle(e).lineHeight)]; x.remove(); return r; })()"); ok(su[0] < 1.5 * su[1], 'look: beside a long purpose the subtitle stays on one line', su);
    ok(ck[0][0] === 'none' && ck[0][2] === 'hidden' && ck[1][2] === 'visible' && ck[0][1] !== ck[1][1], 'look: a tick box is drawn by the kit in both states', ck);
  });
  await at('375x812', 0, async s => {
    const over = [];
    for (const id of ['tank', 'linac', 'mlc', 'machines', 'small', 'tps', 'uncert', 'mu']) { await go(s, id, 1500); for (let i = 0; i < 20 && !(await s.eval('!!BL.ui.workbenchNow()')); i++) await s.wait(400); if (!(await s.eval('!!BL.ui.workbenchNow()'))) { note(id + ': no workbench'); continue; } const q = await J(s, "(() => { const t = BL.ui.workbenchNow().wb.toolbar, end = t.querySelector('.wb-toolbar-end').getBoundingClientRect().left, on = Array.from(t.querySelectorAll('.wb-pane-switch, .wb-pane-pick')).filter(e => e.getClientRects().length), r = on[0] && on[0].getBoundingClientRect(); return { n: on.length, w: r ? Math.round(r.width) : null, cut: r ? Math.round(r.right - end) : 0 }; })()"); if (q.n > 1 || (q.n && (q.w < 90 || q.cut > 0))) over.push([id, q]); }
    ok(!over.length, 'look: on a phone the switch of pictures or its list stands whole in the toolbar', over);
    const LINES = "(() => { const e = document.querySelector('.pg-frame .wb-purpose'); return e ? Math.round(e.offsetHeight / parseFloat(getComputedStyle(e).lineHeight)) : 0; })()"; await go(s, 'questions', 1500); const two = await s.eval(LINES);
    await s.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: false }); await s.wait(500); const one = await s.eval(LINES); ok(two === 2 && one === 1, 'look: a page without a stage gives its purpose two lines on a phone, one on a low one', [two, one]);
  });
}
// ------------------------------------------------------------------ a layer on its way out
if (want('leave')) {
  const RULE = "(() => { const s = document.createElement('style'); s.id = 'k3-exit'; s.textContent = 'dialog.ui-modal[open][data-state=\"exit\"]{animation:layer-from-bottom 400ms linear reverse both}.wb-rail.is-sheet[data-state=\"exit\"]{animation:layer-from-bottom 400ms linear reverse both}'; document.head.appendChild(s); return true; })()";
  const OPEN = "(() => { const v = document.getElementById('view'), b = document.getElementById('k3-op') || v.insertBefore(BL.h('button', { id: 'k3-op', type: 'button', text: 'Open' }), v.firstChild); b.focus(); window.SHUT = 0; window.MD = window.MD || BL.ui.modal({ id: 'k3-md', title: 'A dialog', body: BL.h('p', { text: 'Words' }), onClose: () => { SHUT++; } }); MD.open(); return true; })()";
  const D = "(() => { const d = document.getElementById('k3-md'); return { in: !!d, st: d && d.getAttribute('data-state'), inert: !!d && d.hasAttribute('inert'), op: d ? +getComputedStyle(d).opacity : null, open: MD.isOpen, focus: document.activeElement.id, shut: SHUT, n: document.querySelectorAll('#k3-md').length }; })()";
  await at('1440x900', 0, async s => {
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await go(s, 'about'); await s.eval(OPEN); await s.wait(400);
    const a = await J(s, "(() => { MD.close(); return " + D + "; })()");
    if (a.in) note('dialogs have an exit of their own'); else ok(!a.open && a.focus === 'k3-op' && a.shut === 1, 'leave: with no exit in the style sheet a dialog goes at once', a);
    await s.wait(500); await s.eval(RULE); await s.eval(OPEN); await s.wait(400);
    const b = await J(s, "(() => { MD.close(); return " + D + "; })()");
    ok(b.in && b.st === 'exit' && b.inert && !b.open && b.focus === 'k3-op' && b.shut === 1, 'leave: a dialog keeps data-state="exit" while its exit runs; it is closed, the focus is back', b);
    await s.wait(600); const c = await J(s, D); ok(!c.in, 'leave: then it is gone', c);
    await s.eval(OPEN); await s.wait(400);
    const op = await J(s, "new Promise(r => { const o = []; MD.close(); BL.ui.announce('After the dialog'); const t0 = performance.now(), box = document.getElementById('k3-md').getBoundingClientRect(), f = () => { const e = document.getElementById('k3-md'); o.push(e ? +(+getComputedStyle(e).opacity).toFixed(2) : -1); if (document.getElementById('announcer').textContent === 'After the dialog' && e) o.said = true; if (performance.now() - t0 < 700) requestAnimationFrame(f); else r({ o, said: !!o.said, mid: Math.abs(box.left + box.right - innerWidth) < 24 && box.width > 100 && box.top > 0 && box.bottom < innerHeight }); }; f(); })");
    ok(op.o.some(v => v > 0.1 && v < 0.95) && op.o[op.o.length - 1] === -1 && op.mid, 'leave: it fades where it stood', op);
    ok(op.said, 'leave: the page speaks again while it fades', op.said);
    await s.eval(OPEN); await s.wait(300); await s.eval('MD.close(); setTimeout(() => MD.open(), 60)'); await s.wait(900); const e = await J(s, D);
    ok(e.in && e.open && e.n === 1 && !e.inert && e.st !== 'exit' && e.op === 1, 'leave: opened again during its exit it is a dialog as before', e); await s.eval('MD.close()'); await s.wait(600);
    await s.eval("document.documentElement.setAttribute('data-motion', 'reduce')"); await s.eval(OPEN); await s.wait(200);
    ok(!(await J(s, "(() => { MD.close(); return " + D + "; })()")).in, 'leave: with reduced motion it goes at once'); await s.eval("document.documentElement.setAttribute('data-motion', 'system')");
    // a sheet's exit names the entrance's animation reversed: it is seen to leave
    await s.eval("(() => { const v = document.getElementById('view'), b = v.insertBefore(BL.ui.button({ id: 'k3-mb', label: 'Sheet' }), v.firstChild); window.SH = BL.ui.sheet({ id: 'k3-sh', title: 'A sheet', body: BL.h('p', { text: 'Words' }) }); SH.open(b); return true; })()"); await s.wait(500);
    let sh = []; for (let i = 0; i < 4 && sh.length < 8; i++) { if (i) { await s.eval("SH.open(document.getElementById('k3-mb')), true"); await s.wait(700); } sh = await J(s, "new Promise(r => { const o = []; SH.close(); const t0 = performance.now(), f = () => { const e = document.getElementById('k3-sh'); o.push(e.hidden ? -1 : +(+getComputedStyle(e).opacity).toFixed(2)); if (performance.now() - t0 < 500) requestAnimationFrame(f); else r(o); }; f(); })"); }
    ok(sh.some(v => v > 0.05 && v < 0.98) && sh[sh.length - 1] === -1, 'leave: a sheet fades out, then it is hidden', sh);
  });
  await at('375x812', 0, async s => {
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    const C = "(() => { const r = document.getElementById('linac-rail'), d = document.documentElement; return { sheet: r.classList.contains('is-sheet'), st: r.getAttribute('data-state'), open: BL.ui.controlsSheet.isOpen(), html: d.getAttribute('data-sheet'), focus: document.activeElement.id, inert: r.hasAttribute('inert') }; })()";
    const KEY = "document.getElementById('tab-controls').click()", SHUT = "document.getElementById('linac-sheet-close').click()";
    await go(s, 'linac'); await s.eval(KEY); await s.wait(700); const o = await J(s, C); ok(o.sheet && o.open && o.html === 'controls', 'leave: the controls sheet is open', o);
    await s.eval(SHUT); await s.wait(500); const a = await J(s, C);
    ok(!a.sheet && !a.open && a.st === null && a.html === null && a.focus === 'tab-controls' && !a.inert, 'leave: closed, the dock is back in the page and the focus on the key', a);
    await s.eval(RULE); await s.eval(KEY); await s.wait(700); const b = await J(s, '(() => { ' + SHUT + '; return ' + C + '; })()');
    ok(b.sheet && b.st === 'exit' && !b.open && b.focus === 'tab-controls', 'leave: the controls sheet keeps data-state="exit" while its exit runs', b);
    await s.wait(700); const e = await J(s, C); ok(!e.sheet && e.st === null && e.html === null && !e.inert, 'leave: then the dock is back in the page', e);
    await s.eval(KEY); await s.wait(700); await s.eval(SHUT + '; setTimeout(() => ' + KEY + ', 60)'); await s.wait(900); const c = await J(s, C);
    ok(c.sheet && c.open && c.st === 'enter' && c.html === 'controls' && !c.inert, 'leave: opened again during its exit it is the sheet as before', c);
    await s.eval(SHUT + "; setTimeout(() => BL.ui.display.open(), 60)"); await s.wait(1100); const x = await J(s, C); ok(!x.sheet && x.st === null && x.html === 'display' && !x.inert, 'leave: another sheet that opens during its exit keeps its own mark', x); await s.eval('BL.ui.display.close()'); await s.wait(400);
  });
}
// ------------------------------------------------------------------ the mission message, the page's listeners, the panes' switch
if (want('once')) await at('1440x900', 0, async s => {
  await go(s, 'about');
  await s.eval("(() => { window.HEARD = []; const r = document.getElementById('announcer'); new MutationObserver(() => { const t = r.textContent.trim(); if (t) HEARD.push(t); }).observe(r, { childList: true, characterData: true, subtree: true }); window.TS = BL.ui.missionToast({ mission: BL.missions.list('tank')[0], stars: 2, first: true }); return true; })()"); await s.wait(900);
  const q = await J(s, "({ heard: HEARD.filter(t => /Mission complete/.test(t)).length, ms: TS.classList.contains('ms-toast'), stars: !!TS.querySelector('.ui-stars'), link: (TS.querySelector('a') || {}).hash, x: !!TS.querySelector('.toast-x'), n: document.querySelectorAll('#toasts .toast').length, inside: TS.getBoundingClientRect().left >= 0 && TS.getBoundingClientRect().right <= innerWidth })");
  ok(q.heard === 1 && q.ms && q.stars && q.link === '#missions' && q.x && q.n === 1 && q.inside, 'once: the mission message goes through BL.toast, with its stars and its link, said once', q);
  await s.eval("BL.toast('Could not read file A'); BL.toast('Could not read file B'); BL.ui.missionToast({ mission: BL.missions.list('tank')[1], stars: 1 })"); await s.wait(400);
  const t = await J(s, "[document.querySelectorAll('#toasts .toast').length, BL.toastQueued()]"); ok(t[0] === 2 && t[1] >= 1, 'once: two messages show at a time and a mission message waits its turn', t);
  if (await s.eval("Array.from(document.scripts).some(e => /typeof opt\.onShow/.test(e.textContent))")) { for (let i = 0; i < 2; i++) { await s.eval("document.querySelector('#toasts .toast .toast-x').click()"); await s.wait(700); } ok(await s.eval("document.querySelectorAll('#toasts .ms-toast .ui-stars').length === 1 && document.querySelectorAll('#toasts .ms-toast .toast-ic').length === 0"), 'once: when its turn comes it has its stars'); } else note('BL.toast has no onShow here: a waiting mission message comes without its stars');
  // the mission strip's subscription goes with its page
  await s.eval("(() => { const M = BL.missions, on = M.on; window.SUBS = 0; M.on = f => { const off = on(f); let live = true; SUBS++; return () => { if (live) { live = false; SUBS--; } off(); }; }; return true; })()");
  const c = []; for (let i = 0; i < 6; i++) { await go(s, i % 2 ? 'linac' : 'tank', 700); c.push(await s.eval('SUBS')); }
  ok(c[5] <= c[1], 'once: the count of mission listeners does not grow from visit to visit', c);
  await s.eval("(() => { const w = BL.ui.workbenchNow().wb; for (const e of Array.from(w.stage.children)) e.remove(); window.PN2 = w.panes([{ id: 'a', title: 'First', el: BL.h('p', { text: 'A' }) }, { id: 'b', title: 'Second', el: BL.h('p', { text: 'B' }) }], { layouts: ['single'], layout: 'single' }); PN2.show(1); return true; })()"); await s.wait(400);
  const p = await J(s, "({ v: document.getElementById('linac-pane-switch').value, on: Array.from(document.querySelectorAll('#linac-pane-switch button')).map(b => b.getAttribute('aria-checked') || b.getAttribute('aria-pressed')), a: document.getElementById('linac-pane-a').hidden, b: document.getElementById('linac-pane-b').hidden })");
  ok(p.v === '1' && p.on.join() === 'false,true' && p.a && !p.b, 'once: panes.show moves the switch with the picture', p);
  ok(await s.eval("BL.ui.workbenchNow().wb.run('Test', () => true) === true"), 'once: wb.run says that the run has started');
});
// ------------------------------------------------------------------ what a phone sheet hides is said
if (want('said')) await at('375x812', 0, async s => {
  await go(s, 'linac');
  await s.eval("(() => { window.HEARD = []; const r = document.getElementById('announcer'); new MutationObserver(() => { const t = r.textContent.trim(); if (t) HEARD.push(t); }).observe(r, { childList: true, characterData: true, subtree: true }); return true; })()");
  for (const [k, open, shut] of [['controls', "document.getElementById('tab-controls').click()", 'BL.ui.controlsSheet.close({ focus: true })'], ['display', 'BL.ui.display.open()', 'BL.ui.display.close()']]) {
    await s.eval(open); await s.wait(700); await s.eval("HEARD.length = 0; BL.ui.workbenchNow().wb.status('The " + k + " sentence')"); await s.wait(500);
    const q = await J(s, "({ sheet: document.documentElement.getAttribute('data-sheet'), txt: document.querySelector('.wb-statusline .txt').getClientRects().length, lim: document.querySelector('.wb-statusline .lim').getClientRects().length, heard: HEARD })");
    ok(q.sheet === k && !q.txt && q.lim && q.heard.filter(t => t === 'The ' + k + ' sentence').length === 1, 'said: under the ' + k + ' sheet the status line keeps the lamp and the limit, and its sentence is said once', q);
    await s.eval(shut); await s.wait(500);
  }
  await s.eval("document.getElementById('tab-controls').click()"); await s.wait(700); await s.eval("HEARD.length = 0; BL.ui.workbenchNow().wb.status('Scan done: maximum at 1.5 cm')"); await s.wait(1300);
  const one = await J(s, 'HEARD'); ok(one.filter(t => /1\.5\s?cm/.test(t)).length === 1, 'said: a sentence with a number and its unit is said once', one); await s.eval('BL.ui.controlsSheet.close({ focus: true })'); await s.wait(500);
  await s.eval("HEARD.length = 0; BL.ui.workbenchNow().wb.status('In sight')"); await s.wait(400); ok(await s.eval("HEARD.indexOf('In sight') < 0 && document.querySelector('.wb-statusline .txt').getClientRects().length > 0"), 'said: with no sheet it is read on the page');
});
// ------------------------------------------------------------------ a value kept over a reload is not the set-up's
if (want('reload')) await at('1440x900', 0, async s => {
  const P = "(() => { const e = document.getElementById('accel-prf'); return { v: e ? +(e.value && e.value.value !== undefined ? e.value.value : e.value) : null, mark: Array.from(document.querySelectorAll('.setup-changed')).some(e => e.getClientRects().length), reset: !!document.querySelector('#accel-setup-reset:not([hidden])') }; })()";
  const again = async () => { await s.eval('BL.store.flush(); setTimeout(() => location.reload(), 20); true'); await s.wait(1500); await s.waitFor("!!(window.BL && BL.ui && BL.ui.workbenchNow && BL.ui.workbenchNow() && document.querySelector('.wb-title'))", 60000); await s.wait(1500); };
  await go(s, 'accel-pulses', 2000); const a = await J(s, P);
  await s.eval("document.getElementById('accel-prf-range').focus()"); for (let i = 0; i < 4; i++) await press(s, 'ArrowRight'); await s.wait(500); const b = await J(s, P);
  ok(a.v === 250 && !a.mark && b.v !== 250 && b.mark && b.reset, 'reload: the trainee changes the PRF: the set-up is changed', [a, b]);
  await again(); const c = await J(s, P); ok(c.v === b.v && c.mark && c.reset, 'reload: the kept PRF is still the trainee\'s change', c);
  await s.eval("document.getElementById('accel-setup-reset').click()"); await s.wait(2200); const d = await J(s, P); ok(d.v === 250 && !d.mark, 'reload: Reset set-up returns to the set-up\'s PRF', d);
  // Reset from the keyboard: the focus comes back to the switcher, and one sentence says it is done
  const EAR = "(() => { window.HEARD = []; new MutationObserver(() => { const t = document.getElementById('announcer').textContent.trim(); if (t) HEARD.push(t); }).observe(document.getElementById('announcer'), { childList: true, characterData: true, subtree: true }); return true; })()", ACT = "(document.activeElement.id || document.activeElement.localName)";
  await s.eval("document.getElementById('accel-prf-range').focus()"); for (let i = 0; i < 4; i++) await press(s, 'ArrowRight'); await s.wait(500); await s.eval(EAR); await s.eval("document.querySelector('.setup-open').click()"); await s.wait(400); await s.eval("document.getElementById('accel-setup-reset').focus()"); await press(s, 'Enter'); await s.wait(2500);
  const k = await J(s, '({ at: ' + ACT + ', sw: BL.ui.workbenchNow().wb.chips.button.id, said: HEARD.filter(t => /Set-up restored/.test(t)).length, heard: HEARD })'), kv = await J(s, P); ok(kv.v === 250 && !kv.mark && k.at === k.sw && k.said === 1, 'reload: Reset set-up by the keyboard leaves the focus on the set-up switcher and says it once', [k, kv]);
  await again(); const e = await J(s, P); ok(e.v === 250 && !e.mark, 'reload: a set-up put back is not changed by a reload', e);
  const M = "Array.from(document.querySelectorAll('.setup-changed')).some(e => e.getClientRects().length)", wrong = [];
  for (const r of ['tank', 'linac', 'tps', 'machines', 'mlc', 'ct', 'geom', 'hpdose']) { const pid = await s.eval('(BL.PRESETS["' + r + '"] || [{}])[0].id || ""'); if (!pid) continue; await go(s, r + '-' + pid, 1800); await again(); if (await s.eval(M)) wrong.push(r + '-' + pid); }
  ok(!wrong.length, 'reload: an untouched set-up is not marked as changed after a reload (8 set-ups)', wrong);
  await s.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false }); await go(s, 'accel-pulses', 2000); await s.eval("document.getElementById('tab-controls').click()"); await s.wait(900);
  await s.eval("document.getElementById('accel-prf-range').focus()"); for (let i = 0; i < 4; i++) await press(s, 'ArrowRight'); await s.wait(500); const has = await s.eval("!!document.getElementById('accel-sheet-reset')?.getClientRects().length"); await s.eval(EAR);
  if (has) { await s.eval("document.getElementById('accel-sheet-reset').focus()"); await press(s, 'Enter'); await s.wait(2500); const z = await J(s, '({ at: ' + ACT + ', open: BL.ui.controlsSheet.isOpen(), said: HEARD.filter(t => /Set-up restored/.test(t)).length, inside: !!document.activeElement.closest(".wb-rail") })'); ok(z.said === 1 && (z.open ? z.inside : !/^h1$/.test(z.at)), 'reload: from the controls sheet the focus stays in the sheet', z); } else note('no Reset in the controls sheet at 375');
});
// ------------------------------------------------------------------ names that point somewhere, one id each, no control in a control
if (want('refs')) await at('1440x900', 0, async s => {
  const Q = `(() => { const miss = []; for (const a of ['aria-controls', 'aria-describedby', 'aria-labelledby', 'aria-activedescendant', 'aria-details']) for (const e of document.querySelectorAll('[' + a + ']')) for (const id of e.getAttribute(a).split(/\\s+/)) if (id && !document.getElementById(id)) miss.push((e.id || e.className) + ' ' + a + ' ' + id);
    const m = {}; for (const e of document.querySelectorAll('[id]')) m[e.id] = (m[e.id] || 0) + 1; const C = 'button, a[href], input, select, textarea, summary, [role=button], [role=menuitem], [role=tab], [role=radio], [role=switch]';
    const nest = Array.from(document.querySelectorAll(C)).filter(e => e.parentElement && e.parentElement.closest(C)).map(e => (e.id || e.className) + ' in ' + (e.parentElement.closest(C).id || e.parentElement.closest(C).className));
    return { miss, dup: Object.keys(m).filter(k => m[k] > 1), nest }; })()`;
  const sound = q => !q.miss.length && !q.dup.length && !q.nest.length;
  for (const id of ['tank', 'linac', 'tps', 'mrphys', 'bench', 'questions', 'ct']) {
    await go(s, id, 2000); const a = await J(s, Q); ok(sound(a), 'refs: ' + id + ', every menu closed: every reference points at an element, one id each, no control in a control', a);
    const ids = await J(s, "Array.from(document.querySelectorAll('.top [aria-haspopup=\"menu\"], #view .wb [aria-haspopup=\"menu\"], #view .wb .setup-open, #view .wb .wb-trace')).filter(e => e.getClientRects().length && e.id && !e.disabled && e.getAttribute('aria-disabled') !== 'true').map(e => e.id)");
    for (const b of ids) {
      await s.eval("document.getElementById('" + b + "').click()"); await s.wait(350); const q = await J(s, Q);
      ok(sound(q), 'refs: ' + id + ', ' + b + ' open: the same', q);
      await press(s, 'Escape'); await s.wait(300);
    }
    if (!ids.length) note(id + ': no menu button'); const z = await J(s, Q); ok(sound(z), 'refs: ' + id + ', closed again (' + ids.length + ' opened): the same', z);
  }
});
// ------------------------------------------------------------------ the controls sheet covers nothing that has the focus; 320 x 256
if (want('cover')) {
  const HID = `(() => { const a = document.activeElement; if (!a || a === document.body) return { id: '', body: true }; const r = a.getBoundingClientRect(); if (!r.width) return { id: a.id, none: true }; let seen = 0;
    for (const [x, y] of [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]]) { const e = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width * x)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height * y))); if (e && (a.contains(e) || e.contains(a) || (e.closest('label') && e.closest('label').contains(a)))) seen++; }
    return { id: a.id || a.className, seen, top: Math.round(r.top), bottom: Math.round(r.bottom) }; })()`;
  await at('375x812', 0, async s => {
    for (const id of ['tank', 'linac']) {
      await go(s, id, 1800); await s.eval("document.getElementById('tab-controls').focus(); document.getElementById('tab-controls').click()"); await s.wait(800); const cov = []; let k = 0; const first = await s.eval('BL.ui.controlsSheet.isOpen()');
      for (; k < 45; k++) { await press(s, 'Tab'); await s.wait(120); const q = await J(s, HID); if (q.body) break; if (!q.seen && !q.none) cov.push(q); }
      ok(first && !cov.length, 'cover: with the controls sheet open on ' + id + ', none of ' + k + ' stops of Tab is covered', cov);
      await s.eval('BL.ui.controlsSheet.close({ focus: true })'); await s.wait(400);
    }
  });
  await at('320x256', 0, async s => {
    await go(s, 'tank', 1800);
    const PIN = `(() => { const out = [], at = () => Array.from(document.querySelectorAll('#view *, #tabbar, .top, .phonebar')).filter(e => { const p = getComputedStyle(e).position; if (p !== 'fixed' && p !== 'sticky') return false; const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 8 && r.bottom > 0 && r.top < innerHeight; }).map(e => [e, e.getBoundingClientRect().top]);
      const box = document.documentElement.getAttribute('data-focus') === 'stage' ? document.querySelector('.wb.lab-focused') : document.scrollingElement; box.scrollTop = 200; const a = at(); box.scrollTop = 420; const b = new Map(at()); for (const [e, t] of a) if (e !== box && b.has(e) && Math.abs(b.get(e) - t) < 1) out.push(e.id || e.className); const max = box.scrollHeight - box.clientHeight; box.scrollTop = 0; return { out, max }; })()`;
    const a = await J(s, PIN); ok(!a.out.length, 'cover: at 320 x 256 nothing stays pinned over the page as it scrolls', a);
    await s.eval("document.getElementById('tank-expand').click()"); await s.wait(700); const b = await J(s, PIN);
    ok(!b.out.length && b.max > 40, 'cover: at 320 x 256 the full window scrolls and pins nothing', b);
  });
}
// ------------------------------------------------------------------ still: reduced motion and Pause motion
if (want('still')) await at('1440x900', 0, async s => {
  const COUNT = "new Promise(r => { let k = 0; const q = window.requestAnimationFrame; window.requestAnimationFrame = f => { k++; return q.call(window, f); }; setTimeout(() => { window.requestAnimationFrame = q; r({ frames: k, anim: document.getAnimations().filter(a => a.playState === 'running').map(a => (a.animationName || a.transitionProperty || '') + ' ' + ((a.effect && a.effect.target && (a.effect.target.id || a.effect.target.className)) || '')).slice(0, 5) }); }, 1200); })";
  const STEP = ["document.getElementById('tank-expand').click()", "document.getElementById('tank-expand').click()", "BL.ui.workbenchNow().wb.busy(true, { label: 'Run' })", "BL.ui.workbenchNow().wb.busy(false, { say: 'Done.' })", "document.querySelector('#view .setup-open').click()", "document.querySelector('#view .setup-open').click()", "(window.M9 = BL.ui.modal({ id: 'k3-m9', title: 'A dialog', body: 'Words' })).open()", 'M9.close()'];
  for (const [name, on, off] of [['reduced motion', "document.documentElement.setAttribute('data-motion', 'reduce')", "document.documentElement.setAttribute('data-motion', 'system')"], ['Pause motion', 'BL.ui.setMotionPaused(true)', 'BL.ui.setMotionPaused(false)']]) {
    await go(s, 'about'); await s.eval(on); await go(s, 'tank', 2500); const a = await J(s, COUNT);
    ok(a.frames <= 3 && !a.anim.length, 'still: with ' + name + ' an open lab asks for no frames and plays nothing', a);
    const moved = [];
    for (const e of STEP) { await s.eval('void (' + e + ')'); await s.wait(30); const q = await J(s, "document.getAnimations().filter(a => a.playState === 'running' && a.effect.getComputedTiming().duration > 20).map(a => (a.animationName || a.transitionProperty) + ' ' + (a.effect.target.id || a.effect.target.className))"); if (q.length) moved.push([e.slice(0, 40), q.slice(0, 3)]); await s.wait(250); }
    ok(!moved.length, 'still: with ' + name + ' no part of the frame moves (full window, run, set-ups, dialog)', moved); await s.eval(off);
  }
});
// ------------------------------------------------------------------ Escape shuts one layer a press and the focus goes back to its opener
if (want('esc')) await at('1440x900', 0, async s => {
  await go(s, 'tank', 2000); const W = "(() => { const c = document.querySelector('#tank-chart').blChart; return { menu: c.M.isOpen(), trace: !!(BL.trace.now() || {}).open, full: document.documentElement.getAttribute('data-focus') === 'stage', at: document.activeElement === c.menuBtn ? 'menu' : document.activeElement.id || document.activeElement.className }; })()";
  await s.eval("document.getElementById('tank-run').click()"); await s.wait(9000);
  await s.eval("document.getElementById('tank-expand').focus(); document.getElementById('tank-expand').click()"); await s.wait(500);
  await s.eval("BL.ui.workbenchNow().wb.trace({ chart: document.querySelector('#tank-chart').blChart }), true"); await s.wait(300);
  const tr = await s.eval("(() => { const b = Array.from(document.querySelectorAll('.wb .wb-trace')).find(e => e.getClientRects().length); if (!b) return ''; b.focus(); b.click(); return b.id || b.className; })()"); await s.wait(500);
  await s.eval("(() => { const b = document.querySelector('#tank-chart').blChart.menuBtn; b.focus(); b.click(); return true; })()"); await s.wait(400);
  const a = await J(s, W); await press(s, 'Escape'); await s.wait(300); const b = await J(s, W); await press(s, 'Escape'); await s.wait(300); const c = await J(s, W); await press(s, 'Escape'); await s.wait(300); const d = await J(s, W);
  ok(a.menu && a.trace && a.full && !b.menu && b.trace && b.full && !c.trace && c.full && !d.full, 'esc: the menu, the trace and the full window shut in that order, one a press', [a, b, c, d]);
  ok(tr && b.at === 'menu' && c.at === tr, 'esc: the menu and the trace give the focus back to what opened them', [b.at, c.at, tr]);
  ok(d.at === tr && await s.eval("document.activeElement.getClientRects().length > 0"), 'esc: the full window leaves it on the tool it stands on, still in view', d.at);
  await s.eval("document.getElementById('tank-expand').focus(); document.getElementById('tank-expand').click()"); await s.wait(400); await press(s, 'Escape'); await s.wait(300); ok((await J(s, W)).at === 'tank-expand', 'esc: opened from its button and left at once, it gives the focus back to the button');
});
// ------------------------------------------------------------------ forced colours: an edge and a focus ring on every control of an open lab
if (want('forced')) await at('1440x900', 0, async s => {
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  for (const id of ['tank', 'linac', 'tps']) {
    await go(s, id, 1800);
    const q = await J(s, `(() => { const edge = [], ring = []; const line = c => [c.borderTopWidth, c.borderBottomWidth, c.borderLeftWidth].some((w, i) => parseFloat(w) >= 1 && [c.borderTopStyle, c.borderBottomStyle, c.borderLeftStyle][i] !== 'none') || (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 1);
      const all = Array.from(document.querySelectorAll('#view .wb button, #view .wb input, #view .wb select, #view .wb summary')).filter(e => e.getClientRects().length && !e.disabled);
      for (const e of all) { const has = [e, e.parentElement, e.closest('.ui-field')].filter(Boolean).some(x => line(getComputedStyle(x)) || line(getComputedStyle(x, '::before')) || line(getComputedStyle(x, '::after'))); if (!has && !e.matches('input[type=range], input[type=checkbox], input[type=radio]') && !getComputedStyle(e).textDecorationLine.includes('underline')) edge.push(e.id || e.className);
        try { e.focus({ focusVisible: true, preventScroll: true }); } catch (x) { continue; } if (document.activeElement !== e) continue; const near = [e, e.parentElement, e.parentElement && e.parentElement.parentElement].filter(Boolean); if (!near.some(x => { const c = getComputedStyle(x); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2; })) ring.push(e.id || e.className); }
      return { n: all.length, edge: edge.slice(0, 12), ring: ring.slice(0, 12) }; })()`);
    ok(q.n > 5 && !q.edge.length, 'forced: on ' + id + ' each of ' + q.n + ' controls has an edge', q.edge); ok(!q.ring.length, 'forced: on ' + id + ' each has a focus ring that is an outline', q.ring);
  }
  const rl = await J(s, "(() => { BL.ui.workbenchNow().wb.busy(true, { label: 'Run' }); const b = document.querySelector('.wb-runline-bar'), c = getComputedStyle(b), v = getComputedStyle(b.closest('.wb')).backgroundColor, d = document.createElement('i'); d.style.cssText = 'forced-color-adjust:none;color:Highlight'; document.body.appendChild(d); const hi = getComputedStyle(d).color; d.remove(); const r = { adj: c.forcedColorAdjust, bg: c.backgroundColor, img: c.backgroundImage, hi, page: v, h: b.getBoundingClientRect().height }; BL.ui.workbenchNow().wb.busy(false); return r; })()");
  ok(rl.adj === 'none' && (rl.bg === rl.hi || rl.img.includes(rl.hi)) && rl.h >= 1, 'forced: the run line keeps a colour that is seen', rl);
});
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
