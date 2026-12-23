// The kit's third pass (package b2-kit2), in a real browser, one block for each need of the kit contract:
//   svg      N12  ui.stage.svg: the cap, 240 px at compact, letterboxed, lettering at its size, role, name, Tab stop, one Enter-free path
//   gl       N13  the 3D views measure as ui.stage does: under --stage-h on tps-3d and mrphys-spins, 240 px at compact, the drawing
//                 buffer in the canvas's own ratio, fill: true takes the budget, supported() as before
//   choice   N22  ui.choice: rows of 48 px, aria-checked and "Chosen", arrows, Enter to Check, the marks in words, aria-disabled
//   arrive   N27  ui.arrive says a sentence once; ui.keepFocus finds the same id again in a rebuilt list of three inputs
//   ids      N31  a stepper's <id>-field exists once (hpdose and iq hold no id twice)
//   tick     N32  a tick box: a 20 px box, a row of 24 px or more at 1440, 36 px on a phone; the library's filters
//   chain    N35  ui.chain: open slots hold no value until Check, the body as tall as the chain, no sideways scroll at 320 px and
//                 150 %; a page with no run has four tabs and no Run in the phone bar
//   image    N36  ui.imagePane: a whole-number scale, the bars off the image, the tools on their own row, area averaging below 1x
//   stage         the stage team's faults: the floor of --stage-h at 150 % text, the fold at 1024 x 768 (bench, beams), ui.foldBar, both
//                 messages of a run and a mission heard, the full window's focus
//   trace         the Trace: new data gives new numbers, small values never read as 0, no listener left behind, wb.trace(null)
//   after         the topic row's arrows beside the topics, one pane on a phone as tall as its content, units in a record, wb.changed()
//   reading  N19  ui.reading: spine, progress, meta;   predict N26  the lock waits for a number;   roving N30  one Tab stop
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

// ------------------------------------------------------------------ N12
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
    await go(s, 'linac'); await s.eval(CLEAR); await s.eval(MAKE); await s.wait(400);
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
// ------------------------------------------------------------------ N13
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
// ------------------------------------------------------------------ N22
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
// ------------------------------------------------------------------ N27, N30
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
// ------------------------------------------------------------------ N31
if (want('ids')) await at('1440x900', 0, async s => {
  for (const r of ['hpdose', 'iq', 'iq-ctiq', 'iq-geom']) {
    await go(s, r); const d = await J(s, IDS), st = d.filter(i => /-(field|input|dec|inc|less|more)$/.test(i)); ok(!st.length, r + ': no id twice from a stepper or a number box', st);
    if (d.length) note(r + ': its own page gives ' + d.join(', ') + ' twice (not a stepper: the page\'s to mend)');
    const m = await J(s, "Array.from(document.querySelectorAll('.ui-stepper')).map(e => e.id || '')"); if (r === 'hpdose') note(r + ': ' + m.length + ' stepper(s)');
  }
  const f = await J(s, "(() => { const p = BL.ui.stepper({ id: 'k3-st', label: 'Fractions', value: 5, min: 1, max: 9, onChange() {} }); document.getElementById('view').appendChild(p.el || p); return { f: document.querySelectorAll('#k3-st-field').length, all: document.querySelectorAll('[id^=k3-st]').length }; })()");
  ok(f.f === 1, 'a stepper: its -field id exists once', f);
});
// ------------------------------------------------------------------ N32
if (want('tick')) for (const size of ['1440x900', '375x812']) await at(size, 0, async (s, L) => {
  await go(s, 'library', 2000); const least = size === '375x812' ? 36 : 24;
  const r = await J(s, "Array.from(document.querySelectorAll('#view .ui-toggle.tick')).filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(), i = e.querySelector('input').getBoundingClientRect(), at = document.elementFromPoint(b.right - 3, b.top + b.height / 2); return { id: e.querySelector('input').id, w: b.width, h: b.height, iw: i.width, ih: i.height, hit: innerHeight < b.bottom || e.contains(at) }; })");
  ok(r.length >= 1, L + ' library: its tick boxes are the kit\'s', r);
  ok(r.every(x => x.h >= least && x.w >= least && x.iw === 20 && x.ih === 20 && x.hit), L + ' library: a 20 px box in a row of ' + least + ' px or more, the row its target', r);
});
// ------------------------------------------------------------------ N35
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
// ------------------------------------------------------------------ N36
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
// ------------------------------------------------------------------ the stage team's faults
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
    let k = await J(s, T); ok(!k.tick && k.more && k.sw <= k.cw + 1, 'foldBar: a tick box goes into More whole', k);
    await s.eval("document.getElementById('k3-bar').style.width = '600px'"); await s.wait(500); k = await J(s, T); ok(k.tick && !k.more, 'foldBar: and comes back with room', k);
  });
  // the CT page's row on a phone: its tick box stands in More, as a tick box, and leaves the pressed choice whole
  await at('375x812', 0, async (s, L) => {
    await go(s, 'ct', 2200);
    const R = "(() => { const b = BL.ui.workbenchNow().wb.toolbar, B = b.getBoundingClientRect(), E = b.querySelector('.wb-toolbar-end').getBoundingClientRect().left, r = i => { const e = document.getElementById(i); return e && e.getClientRects().length ? [e.getBoundingClientRect().left - B.left, e.getBoundingClientRect().right - E] : null; }; return { sim: r('ct-src-sim'), own: r('ct-src-own'), tick: r('ct-stepmode') }; })()";
    let q = await J(s, R); ok(q.sim && q.own && q.sim[0] >= 0 && q.sim[1] <= 0 && q.own[1] <= 0 && !q.tick, L + ' ct: Simulated and My phantom stand whole before More; the tick box gave way', q);
    const item = "(() => { document.getElementById('ct-more').click(); const e = document.getElementById('ct-stepmode-folded'); return e ? { role: e.getAttribute('role'), on: e.getAttribute('aria-checked'), text: e.textContent.trim(), h: e.getBoundingClientRect().height } : null; })()";
    const a = await J(s, item); ok(a && a.role === 'menuitemcheckbox' && a.on === 'false' && a.text === 'Step through' && a.h >= 36, L + ' ct: More holds it as a tick box with its words', a);
    const last = await J(s, "(() => { const L = Array.from(document.querySelectorAll('.ui-menu.is-sheet .ui-menu-item')).filter(e => e.getClientRects().length), out = L.filter(e => { const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.bottom - 4); return !t || !e.contains(t); }).map(e => e.textContent); return { n: L.length, out }; })()");
    ok(last.n >= 2 && !last.out.length, L + ' ct: no item of More lies under the bottom bar', last);
    if (a) { await s.eval("document.getElementById('ct-stepmode-folded').click()"); await s.wait(500); ok(await s.eval("document.getElementById('ct-stepmode').checked"), L + ' ct: a press in More ticks it'); const c = await J(s, item); ok(c && c.on === 'true', L + ' ct: and More then says it is on', c); await s.eval("document.getElementById('ct-stepmode-folded').click()"); await s.wait(400); }
    await s.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false }); await s.wait(900);
    q = await J(s, R); ok(q.tick && q.sim[1] <= 0 && q.own[1] <= 0, 'ct widened to 1024 px: the tick box is back in the row', q);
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
// ------------------------------------------------------------------ N19, N26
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
    await go(s, 'linac'); await s.eval(PANES); await s.wait(900);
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
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
