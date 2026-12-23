// What must still hold when something changes under the trainee, in a real browser:
//   drawing   a drawing (ui.stage.svg) changed while it was hidden shows the new state when it comes back
//   panes     a pane given again in a new list lives on (drawn at its new size, its window still acts), one left out ends; a pane's new
//             name is on the image, its tools and the stage's switch; show(i) moves the switch with the pane; a workbench built again in
//             place with the same panes shows them all
//   image     values written in place show after redraw(), also where the image is averaged; taking the window away takes its read-outs;
//             the colour bar's unit stands inside the pane; drag: false leaves the page's scroll to a finger
//   tools     a row short of room: a tool whose word changes keeps it in sight, or its picture changes with it (and its tooltip);
//             "Words beside icons" gives every word back; a tool that holds the focus is not put away; a read-out folds nothing; a
//             switch turned on in More, the last one there, comes back into the row with the focus
//   topics    a row of topics given again has its arrows again
//   keys      a part hidden under ui.roving passes the Tab stop on; the step of a reading outline and "Predict again" keep the focus; a
//             number box that writes 20,000 reads 30,500
//   reset     Reset set-up puts back a control that the set-up does not name, also when the page came by its plain address, and on a
//             page that opens its set-ups in place
//   messages  a message is said though the page changes at once; the same problem later is said again; one whose action works on the
//             page goes with it; Escape on a slider dismisses a problem; Escape in the Pathway menu closes the menu and no more, and
//             Escape in Display leaves the menu under it; the way out of a message is seen
//   pages     a press on the sidebar while a page fades in is heard, and ends the fade; the picture of the page stays between the bars;
//             under the first tour a page changes at once
//   node tools/t_v4_state.mjs [--page <file or URL>] [--only drawing,panes,...]   (about 2 min; skipped with a note without Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const argv = process.argv.slice(2), arg = k => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : ''; };
const page = arg('--page') || join(lab, 'beamline-lab.html'), only = arg('--only') ? arg('--only').split(',') : null;
const want = b => !only || only.indexOf(b) >= 0;
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so these checks were not run'); process.exit(0); }

const VK = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowRight: 39, ArrowDown: 40 };
async function press(s, k) {
  const vk = VK[k], text = k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined, code = k === ' ' ? 'Space' : k;
  await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}
const J = (s, expr) => s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))').then(t => JSON.parse(t));
const errs = s => s.errors().filter(t => !/favicon\.ico/.test(String(t)));
const go = async (s, r, ms) => { await s.eval('BL.go(' + JSON.stringify(r) + ')'); await s.wait(ms || 1500); };
// a session at a size on a clean store; every page error is a failure of its block
async function at(size, fn) {
  const [w, h] = size.split('x').map(Number), s = await B.launch({ width: w, height: h, dpr: 1 });
  try {
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await s.open(page, 'about');
    await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.store.set('tour', { done: true }); BL.store.set('navAll', true); BL.setRole('romp', true); BL.store.flush(); return true; })()");
    await fn(s, size);
    const e = errs(s); ok(!e.length, size + ': no page error', e.slice(0, 3));
  } catch (e) { ok(false, size + ': the block ran', String(e).slice(0, 300)); } finally { await s.close(); }
}
const CLEAR = "(() => { const b = BL.ui.workbenchNow().wb.stage; for (const c of Array.from(b.children)) c.remove(); return true; })()";
const TOP = "const put = e => { const v = document.getElementById('view'); v.insertBefore(e, v.firstChild); window.scrollTo(0, 0); };";

// ------------------------------------------------------------------ a drawing that was hidden
if (want('drawing')) await at('1440x900', async s => {
  await go(s, 'linac'); await s.eval(CLEAR);
  await s.eval(`(() => { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); v.setAttribute('viewBox', '0 0 400 200'); window.AT = 2; window.BOX = BL.h('div'); BL.ui.workbenchNow().wb.stage.appendChild(BOX);
    window.SV = BL.ui.stage.svg(v, { id: 'st-draw', label: 'Test drawing', describe: () => 'The probe is at ' + AT + ' cm.' }); BOX.appendChild(SV.el); SV.redraw(); return true; })()`);
  await s.wait(400);
  const SAY = "document.getElementById('st-draw-state').textContent";
  const a = await s.eval(SAY); await s.eval("BOX.style.display = 'none'"); await s.wait(250); await s.eval('AT = 7; SV.redraw()'); await s.wait(250); await s.eval("BOX.style.display = ''"); await s.wait(500);
  const b = await s.eval(SAY); ok(a === 'The probe is at 2 cm.' && b === 'The probe is at 7 cm.', 'a drawing changed while it was hidden shows the new state when it comes back', [a, b]);
});

// ------------------------------------------------------------------ panes
const MAKE = `(() => { const U = BL.ui, mk = (id, t, f) => { const n = 64, v = new Float32Array(n * n); for (let i = 0; i < v.length; i++) v[i] = f(i % n, Math.floor(i / n)); return U.imagePane({ id, title: t, image: { v, nx: n, dx: 0.5 }, W: 100, L: 50, tools: [U.button({ id: id + '-save', label: 'Save', size: 'small', kind: 'quiet' })] }); };
  window.PA = mk('st-a', 'Axial', i => i); window.PC = mk('st-c', 'Coronal', (i, j) => j); return true; })()`;
const LOOK = id => `(() => { const e = document.getElementById('${id}'), c = e && e.querySelector('canvas.img-px'); if (!c || !c.getClientRects().length) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i];
  const p = e.getBoundingClientRect(), q = c.getBoundingClientRect(); return { sum: t, pane: Math.round(p.width), img: Math.round(q.width), inside: q.right <= p.right + 1 && q.bottom <= p.bottom + 1, name: c.getAttribute('aria-label'), tools: e.querySelector('.wb-pane-tools').getAttribute('aria-label') }; })()`;
const SWITCH = "Array.from(document.querySelectorAll('.wb-pane-switch button')).map(b => [b.textContent, b.getAttribute('aria-checked')])";
if (want('panes')) {
  await at('1440x900', async s => {
    await go(s, 'linac'); await s.eval(CLEAR); await s.eval(MAKE);
    await s.eval('BL.ui.workbenchNow().wb.panes([PA])'); await s.wait(700); const a = await J(s, LOOK('st-a'));
    await s.eval('BL.ui.workbenchNow().wb.panes([PA, PC])'); await s.wait(900); const b = await J(s, LOOK('st-a')), c = await J(s, LOOK('st-c'));
    ok(a && b && c && b.pane < a.pane - 100 && b.inside && c.inside, 'panes: an image given again beside a second one is drawn at its new size', { a, b, c });
    await s.eval('PA.setWindow(20, 10)'); await s.wait(300); const d = await J(s, LOOK('st-a'));
    ok(d && b && d.sum !== b.sum, 'panes: and a new window still changes it', { before: b, after: d });
    await s.eval('BL.ui.workbenchNow().wb.panes([PC])'); await s.wait(500); ok(await s.eval('PA.image.dead === true && PC.image.dead === false'), 'panes: one that is left out of the new list ends, the other lives');
    // the page builds its workbench again in place and gives it the same two images
    await s.eval('BL.ui.workbenchNow().wb.panes(null)'); await s.eval(MAKE); await s.eval('BL.ui.workbenchNow().wb.panes([PA, PC])'); await s.wait(700);
    await s.eval("(() => { const old = BL.ui.workbenchNow().wb.root, W = BL.ui.workbench({ id: 'st-again', section: 'linac', title: 'Again' }); old.replaceWith(W.root); W.panes([PA, PC]); return true; })()"); await s.wait(900);
    const e = await J(s, LOOK('st-a')), f = await J(s, LOOK('st-c')); await s.eval('BL.ui.stageBudget()'); await s.wait(400);
    ok(e && f && (await J(s, LOOK('st-c'))), 'panes: a workbench built again in place with the same two images shows both', { e, f });
  });
  await at('375x812', async s => {
    await go(s, 'linac'); await s.eval(CLEAR); await s.eval(MAKE); await s.eval('window.H = BL.ui.workbenchNow().wb.panes([PA, PC])'); await s.wait(900);
    await s.eval('H.show(1)'); await s.wait(400);
    let w = await J(s, SWITCH), a = await J(s, LOOK('st-a')), c = await J(s, LOOK('st-c'));
    ok(!a && c && w.length === 2 && w[1][1] === 'true' && w[0][1] === 'false', 'a phone: show(1) brings the second pane and moves the switch', { w, a, c });
    await s.eval("document.querySelectorAll('.wb-pane-switch button')[0].click()"); await s.wait(400); a = await J(s, LOOK('st-a'));
    ok(!!a, 'a phone: one press then goes back to the first', await J(s, SWITCH));
    await s.eval("PA.setTitle('Sagittal')"); await s.wait(300); w = await J(s, SWITCH); a = await J(s, LOOK('st-a'));
    ok(a && /^Sagittal/.test(a.name) && a.tools === 'Sagittal tools' && w[0][0] === 'Sagittal' && w[1][0] === 'Coronal', 'a pane\'s new name is on the image, on its tools and on the stage\'s switch', { a, w });
    ok(await s.eval("getComputedStyle(document.getElementById('st-a')).height !== '0px' && document.getElementById('st-a').getBoundingClientRect().height <= innerHeight"), 'a phone: the image pane is no taller than the window');
  });
  // a phone on its side: the page area is of the medium tier, two images stand side by side inside the stage
  await at('844x390', async s => {
    await go(s, 'linac'); await s.eval(CLEAR); await s.eval(MAKE); await s.eval("PA.min = PC.min = 200; BL.ui.workbenchNow().wb.panes([PA, PC])"); await s.wait(900);
    const q = await J(s, "(() => { const b = document.querySelector('.wb-stage-body'), B = b.getBoundingClientRect(); return { tier: document.getElementById('view').getAttribute('data-tier'), body: Math.round(B.height), out: ['st-a', 'st-c'].map(i => document.getElementById(i)).filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().bottom - B.bottom)) }; })()");
    ok(q.out.length > 0 && q.out.every(v => v <= 1), 'a phone on its side: no image pane is taller than the stage', q);
  });
}

// ------------------------------------------------------------------ one image
if (want('image')) await at('1440x900', async s => {
  await go(s, 'about');
  const BOX = (w, h, n, o) => `(() => { ${TOP} const old = document.getElementById('st-host'); if (old) old.remove(); const n = ${n}, v = window.VV = new Float32Array(n * n), b = BL.h('div', { id: 'st-host', style: 'position:relative;width:${w}px;height:${h}px;overflow:hidden' });
    const p = window.P = BL.ui.imagePane(Object.assign({ id: 'st-p', title: 'Slice', image: { v, nx: n, dx: 0.1 }, W: 200, L: 100, valueUnit: 'HU' }, ${JSON.stringify(o || {})})); p.el.style.cssText = 'position:absolute;inset:0;height:100%'; b.appendChild(p.el); put(b); p.redraw(); return true; })()`;
  await s.eval(BOX(330, 300, 384)); await s.wait(300); const a = await J(s, LOOK('st-p'));
  await s.eval('VV.fill(150); P.redraw()'); await s.wait(300); const b = await J(s, LOOK('st-p'));
  ok(a && b && a.img < 384 && b.sum > a.sum + 1000, 'an averaged image: values written in place show after redraw()', { a, b });
  await s.eval('VV.fill(20); P.set({ image: { v: VV, nx: 384, dx: 0.1 } })'); await s.wait(300); const c = await J(s, LOOK('st-p')); ok(c.sum < b.sum, 'an averaged image: and after set({ image }) with the same array', { b, c });
  await s.eval('P.set({ W: null, L: null, min: 0, max: 100 })'); await s.wait(300);
  const q = await J(s, "({ wl: document.getElementById('st-p-wl').textContent, ticks: Array.from(document.querySelectorAll('#st-p .img-over text[data-of=colour]')).map(t => t.textContent) })");
  ok(q.wl === '' && q.ticks.filter(t => /\d/.test(t)).join() === '100,0', 'an image whose window is taken away shows no W and L, and no level on its colour bar', q);
  for (const text of [100, 150]) {
    await s.eval("document.documentElement.setAttribute('data-text', '" + text + "')"); await s.eval(BOX(600, 300, 64, { scaleBar: false })); await s.wait(400);
    const u = await J(s, "(() => { const t = Array.from(document.querySelectorAll('#st-p .img-over text')).find(e => e.textContent === 'HU'), b = document.getElementById('st-p-box').getBoundingClientRect(); return t ? Math.round(b.bottom - t.getBoundingClientRect().bottom) : null; })()");
    ok(u !== null && u >= -1, 'the unit of the colour bar stands inside a wide pane without a scale bar (' + text + ' % text)', u);
  }
  await s.eval("document.documentElement.removeAttribute('data-text')");
  const t = await J(s, "['a', 'b'].map((k, i) => { const host = BL.h('div', { style: 'position:relative;width:200px;height:200px' }); document.getElementById('view').appendChild(host); const S = BL.ui.stage.image(host, { id: 'st-t' + k, label: 'Probe', image: { v: new Float32Array(16), nx: 4 }, onPointer: () => false, drag: i ? false : undefined }); return S.canvas.style.touchAction; })");
  ok(t[0] === 'none' && t[1] === 'pan-y', 'an image that is only read under the pointer (drag: false) leaves the page\'s scroll to a finger', t);
});

// ------------------------------------------------------------------ the tools of a row
if (want('tools')) await at('1440x900', async s => {
  await go(s, 'about');
  await s.eval(`(() => { ${TOP} const h = BL.h, U = BL.ui, bar = window.BAR = h('div', { id: 'st-bar', role: 'toolbar', 'aria-label': 'Test tools', style: 'display:flex;gap:4px;width:900px' }); window.T = {};
    for (const [i, t] of [['play', 'Play the turn'], ['step', 'One projection'], ['layers', 'Slice plane'], ['download', 'Save the picture']]) { T[i] = U.button({ id: 'st-' + i, label: t, icon: i, kind: 'quiet', size: 'small', title: i === 'step' ? 'One projection (n)' : undefined }); bar.appendChild(T[i]); }
    window.READING = h('span', { id: 'st-reading', style: 'white-space:nowrap' }); bar.insertBefore(READING, T.layers); put(bar); U.foldBar(bar, { id: 'st-bar' }); return true; })()`);
  const width = async w => { await s.eval("BAR.style.width = '" + w + "px'"); await s.wait(500); };
  const TOOL = "(() => { const o = {}; for (const k in T) { const b = T[k], l = b.querySelector('.btn-label'); o[k] = { shown: b.getClientRects().length > 0, word: !b.classList.contains('is-wordless') && !l.classList.contains('sr') && l.getBoundingClientRect().width > 1, icon: b.querySelector('svg').getAttribute('data-icon'), title: b.getAttribute('title'), text: l.textContent }; } o.focus = document.activeElement && document.activeElement.id; return o; })()";
  await s.wait(400); let q = await J(s, TOOL); ok(q.play.word && q.step.word && q.layers.word && q.download.word, 'a row with room shows every word', q);
  const was = [q.play.title, q.step.title];
  // a read-out that grows: the words stay
  const need = await J(s, "(() => { const k = Array.from(BAR.children).filter(c => c.getClientRects().length), L = k[0].getBoundingClientRect().left; return Math.ceil(T.download.getBoundingClientRect().right - L); })()");
  await width(need + 6); q = await J(s, TOOL); const held = q.play.word && q.download.word;
  await s.eval("READING.textContent = 'x 12.3 cm, y 4.5 cm: 40 HU'"); await s.wait(500); q = await J(s, TOOL);
  ok(held && q.play.word && q.step.word && q.layers.word, 'a read-out that grows in the row takes no word from the tools', q);
  await s.eval("READING.textContent = ''");
  // (the read-out stands before the last two tools, so the first two never go into More: they give up their words)
  await width(130); q = await J(s, TOOL);
  ok(['play', 'step', 'layers', 'download'].every(k => !q[k].shown || !q[k].word) && q.play.title === 'Play the turn' && q.step.title === 'One projection (n)', 'a row short of room: pictures only, each with its word in the tooltip', q);
  await s.eval("T.play.setLabel('Pause', 'pause')"); await s.wait(400); q = await J(s, TOOL);
  ok(q.play.icon === 'pause' && q.play.text === 'Pause' && /^Pause/.test(q.play.title || '') && !/Play/.test(q.play.title || ''), 'a tool whose word went and now changes: its picture and its tooltip change with it', q.play);
  await s.eval("T.play.setLabel('Stop')"); await s.wait(500); q = await J(s, TOOL);
  ok(q.play.word && q.play.text === 'Stop', 'and with no new picture the word itself comes back', q.play);
  await width(900); q = await J(s, TOOL); ok(q.step.word && q.step.title === was[1] && q.play.word && (q.play.title === was[0] || q.play.title === null), 'with room again the words are back and the page\'s own tooltips too', q);
  await width(130); await s.eval("document.documentElement.setAttribute('data-labels', 'on')"); await s.wait(500); q = await J(s, TOOL);
  ok(['play', 'step', 'layers', 'download'].every(k => !q[k].shown || q[k].word), '"Words beside icons": no tool of the row has lost its word', q);
  await s.eval("document.documentElement.removeAttribute('data-labels')"); await width(900);
  // the focus: a tool that has it is not put away, and goes once the focus has left
  await s.eval("T.play.setLabel('Play the turn', 'play'); T.download.focus()"); await width(90); q = await J(s, TOOL);
  ok(q.focus === 'st-download' && q.download.shown, 'a tool that has the focus stays when the row is short of room', q);
  await s.eval("(() => { const h = document.querySelector('#view h1'); h.tabIndex = -1; h.focus(); return true; })()"); await s.wait(500);
  const m = await J(s, "(() => { const e = BAR.querySelector('[aria-haspopup=menu]'); return { more: !!e && e.getClientRects().length > 0, down: T.download.getClientRects().length > 0 }; })()");
  ok(m.more && !m.down, 'and goes into More when the focus has left it', m);
  await s.eval("BAR.querySelector('[aria-haspopup=menu]').focus()"); await width(900);
  const f = await J(s, "({ id: document.activeElement.id, inBar: BAR.contains(document.activeElement), more: !!BAR.querySelector('[aria-haspopup=menu]') })");
  ok(!f.more && f.inBar, 'More had the focus when it was no longer needed: a tool of the row has it now', f);
  // the only tool in More is a switch: turned on there, it comes back into the row and has the focus (not Run)
  await s.eval(`(() => { ${TOP} const h = BL.h, U = BL.ui, bar = window.BAR2 = h('div', { id: 'st-bar2', role: 'toolbar', 'aria-label': 'Second row', style: 'display:flex;gap:4px;width:600px' }); bar.appendChild(U.button({ id: 'st-run', label: 'Run', kind: 'primary', size: 'small' }));
    window.GRID = U.button({ id: 'st-grid', label: 'Show the whole grid', kind: 'quiet', size: 'small', pressed: false, onClick: () => GRID.setPressed(true) }); bar.appendChild(GRID); put(bar); U.foldBar(bar, { id: 'st-bar2' }); return true; })()`); await s.wait(400);
  await s.eval("(() => { const L = BAR2.getBoundingClientRect().left; BAR2.style.width = Math.ceil(GRID.getBoundingClientRect().right - L) - 30 + 'px'; return true; })()"); await s.wait(500);
  const put = await s.eval("GRID.hasAttribute('data-folded') && !!BAR2.querySelector('[aria-haspopup=menu]')"); await s.eval("BAR2.querySelector('[aria-haspopup=menu]').focus()"); await press(s, 'Enter'); await s.wait(300);
  await press(s, 'Enter'); await s.wait(700); const g = await J(s, "({ id: document.activeElement.id, on: GRID.getAttribute('aria-pressed'), more: !!BAR2.querySelector('[aria-haspopup=menu]') })");
  ok(put && g.on === 'true' && !g.more && g.id === 'st-grid', 'a switch turned on in More, the last one there: it is back in the row and has the focus', { put, g });
});

// ------------------------------------------------------------------ the same topics again
if (want('topics')) await at('375x812', async s => {
  await go(s, 'linac');
  await s.eval("(() => { const U = BL.ui, w = U.workbenchNow().wb; window.TB = U.tabs({ id: 'st-top', label: 'Topics', items: [['a', 'Depth dose'], ['b', 'Range and energy'], ['c', 'Spread-out peak'], ['d', 'Lateral spread'], ['e', 'Biological weight'], ['f', 'Neutrons']], value: 'a', panel: BL.h('div') }); w.topics(TB); return true; })()"); await s.wait(600);
  const N = "Array.from(document.querySelectorAll('.wb-topics .tabs-back, .wb-topics .tabs-more')).filter(e => e.getClientRects().length).length";
  const a = await s.eval(N); await s.eval("(() => { const w = BL.ui.workbenchNow().wb; w.reset(); w.topics(TB); return true; })()"); await s.wait(600); const b = await s.eval(N);
  ok(a === 2 && b === 2, 'topics: the same row given again after wb.reset() has its two arrows', [a, b]);
});

// ------------------------------------------------------------------ the keyboard's place
if (want('keys')) await at('1440x900', async s => {
  await go(s, 'about');
  await s.eval(`(() => { ${TOP} const h = BL.h, box = h('div', { id: 'st-parts' }, [1, 2, 3, 4].map(i => h('div', { id: 'st-part' + i, class: 'part', role: 'button', text: 'Part ' + i }))); put(box); window.RV = BL.ui.roving(box, '.part'); RV.to(2); return true; })()`);
  await s.eval("document.getElementById('st-part3').hidden = true"); await s.wait(200);
  const q = await J(s, "Array.from(document.querySelectorAll('#st-parts .part')).filter(e => !e.hidden && e.tabIndex === 0).map(e => e.id)"); ok(q.length === 1, 'roving: the part with the Tab stop is hidden: another part has it', q);
  await s.eval(`(() => { ${TOP} const it = c => [1, 2, 3].map(i => ({ id: 'st-step' + i, label: 'Step ' + i, current: i === c, onSelect: () => RF.setSpine(it(i)) })); window.RF = BL.ui.reading({ id: 'st-rd', title: 'A lesson', spine: { label: 'Steps', items: it(1) } }); put(RF.root); return true; })()`);
  await s.eval("document.getElementById('st-step2').focus()"); await press(s, 'Enter'); await s.wait(200);
  const r = await J(s, "({ id: document.activeElement.id, cur: Array.from(document.querySelectorAll('#st-rd [aria-current]')).map(e => e.id) })"); ok(r.id === 'st-step2' && r.cur.join() === 'st-step2', 'reading: the outline is written again with a step chosen by key, and the step keeps the focus', r);
  await s.eval(`(() => { ${TOP} window.PR = BL.ui.predict({ id: 'st-pred', prompt: 'How deep?', unit: 'cm' }); put(PR.el); PR.lock(4); PR.reveal(5); return true; })()`); await s.wait(300);
  await s.eval("document.getElementById('st-pred-again').focus()"); await press(s, 'Enter'); await s.wait(200);
  ok(await s.eval("document.activeElement.tagName === 'INPUT' && PR.el.contains(document.activeElement)"), 'a prediction: "Predict again" puts the focus in the box', await s.eval("document.activeElement.tagName + ' ' + document.activeElement.id"));
  await s.eval(`(() => { ${TOP} const f = v => String(v).replace(/(\\d)(?=(\\d{3})+$)/g, '$1,'); window.NB = BL.ui.number({ id: 'st-num', label: 'Photons', min: 0, max: 50000, step: 100, value: 20000, format: f }); put(NB); return true; })()`); await s.wait(200);
  const was = await s.eval("document.getElementById('st-num').value"); await s.eval("(() => { const e = document.getElementById('st-num'); e.focus(); e.select(); return true; })()"); await s.send('Input.insertText', { text: '30,500' }); await press(s, 'Enter'); await s.eval("document.getElementById('st-num').blur()"); await s.wait(200);
  const typed = await s.eval('NB.value'); await s.eval("document.getElementById('st-num').focus()"); await press(s, 'ArrowDown'); await s.wait(100);
  ok(was === '20,000' && typed === 30500 && (await s.eval('NB.value')) === 30400, 'a number box that writes 20,000 reads 30,500 as it stands, and an arrow key steps from it', { was, typed, now: await s.eval('NB.value') });
});

// ------------------------------------------------------------------ Reset set-up
if (want('reset')) await at('1440x900', async s => {
  const READ = "(() => { for (const d of Array.from(document.querySelectorAll('#view details'))) d.open = true; const i = document.getElementById('xray-tube-sid-range'); return { v: i ? i.value : null, mark: Array.from(document.querySelectorAll('.setup-changed')).some(x => x.getClientRects().length) }; })()";
  await go(s, 'xray-tube-80', 1800); await go(s, 'home', 1200); await go(s, 'xray', 1800);
  const a = await J(s, READ);
  await s.eval("document.getElementById('xray-tube-sid-range').focus()");
  for (let k = 0; k < 6; k++) await press(s, 'ArrowRight'); await s.wait(900);
  const b = await J(s, READ); await s.eval("document.querySelector('[id$=\"-setup-reset\"]').click()"); await s.wait(2200); const c = await J(s, READ);
  ok(a.v !== null && b.v !== a.v && b.mark, 'the X-ray lab by its plain address: moving a control marks the set-up as changed', { a, b });
  ok(c.v === a.v && !c.mark, 'and Reset set-up puts the control back', { a, b, c });
  // a page that opens its set-ups in place, with no page change
  await go(s, 'linac', 1800);
  await s.eval(`(() => { const U = BL.ui, v = document.getElementById('view'); window.APPLIED = []; const apply = id => APPLIED.push(id); BL.clear(v);
    window.WB = U.workbench({ id: 'st-place', section: 'linac', title: 'In place', presets: { view: 'linac', current: 'one', items: [{ id: 'one', title: 'First' }, { id: 'two', title: 'Second' }], onPick: id => WB.setup(id, apply) } });
    WB.rail.appendChild(U.slider({ id: 'st-depth', label: 'Depth', min: 0, max: 30, step: 1, value: 10, unit: 'cm' })); v.appendChild(WB.root); WB.setup('one', apply); return true; })()`); await s.wait(900);
  await s.eval("document.getElementById('st-depth-range').focus()"); for (let k = 0; k < 3; k++) await press(s, 'ArrowRight'); await s.wait(500);
  const HERE = "({ v: document.getElementById('st-depth-range').value, applied: APPLIED.join(), mark: Array.from(document.querySelectorAll('.setup-changed')).some(x => x.getClientRects().length) })";
  const d = await J(s, HERE); await s.eval("document.querySelector('#view [id$=\"-setup-reset\"]').click()"); await s.wait(900); const e = await J(s, HERE);
  ok(d.v === '13' && d.mark && e.v === '10' && e.applied === 'one,one' && !e.mark, 'Reset set-up on a page that opens its set-ups in place: applied again, and the control is back', { d, e });
});

// ------------------------------------------------------------------ messages
if (want('messages')) await at('1440x900', async s => {
  await go(s, 'home');
  await s.eval(`(() => { window.HEARD = []; window.SAID = []; const a = BL.ui.announce; BL.ui.announce = function (t) { SAID.push(String(t)); return a.apply(this, arguments); };
    new MutationObserver(L => { for (const m of L) { const e = m.target.nodeType === 3 ? m.target.parentElement : m.target, r = e && e.closest && e.closest('#announcer, [data-announcer], [aria-live]'), t = r && r.textContent.trim(); if (t) HEARD.push(t); } }).observe(document.body, { childList: true, characterData: true, subtree: true }); return true; })()`);
  await s.eval("BL.toast('Progress imported'); BL.go('linac')"); await s.wait(2600);
  let q = await J(s, 'HEARD'); ok(q.some(t => /Progress imported/.test(t)) && q.some(t => /page loaded/.test(t)), 'a message followed at once by a page change: both are said', q.slice(-6));
  const count = t => s.eval("SAID.filter(x => x === 'Problem. " + t + "').length");
  await s.eval("BL.toast('Could not read that file'); BL.toast('Could not read that file'); BL.toast('Could not read that file')"); await s.wait(300); const n1 = await count('Could not read that file');
  await s.wait(1300); await s.eval("BL.toast('Could not read that file')"); await s.wait(200); const n2 = await count('Could not read that file'), one = await s.eval("document.querySelectorAll('#toasts .toast[data-kind=problem]').length");
  ok(n1 === 1 && n2 === 2 && one === 1, 'the same problem: once for a burst, said again when it comes back later, one toast', { n1, n2, one });
  // Escape on a slider
  await go(s, 'xray', 1800); await s.eval("BL.toast('Could not read that file'); for (const d of Array.from(document.querySelectorAll('#view details'))) d.open = true; document.getElementById('xray-tube-sid-range').focus()"); await s.wait(200);
  const at0 = await s.eval('document.activeElement.id'), there = await s.eval("document.querySelectorAll('#toasts .toast[data-kind=problem]').length"); await press(s, 'Escape'); await s.wait(600);
  ok(at0 === 'xray-tube-sid-range' && there === 1 && (await s.eval("document.querySelectorAll('#toasts .toast[data-kind=problem]').length")) === 0, 'Escape with the focus on a slider dismisses the problem', { at0, there });
  // a message with an action of its page
  await s.eval("BL.toast('Row deleted', { action: { label: 'Undo', onClick: () => {} } }); BL.toast('Plan deleted', { keep: true, action: { label: 'Undo', onClick: () => {} } }); BL.toast('Third thing', { action: { label: 'Undo', onClick: () => {} } })"); await s.wait(200);
  const w = await s.eval('BL.toastQueued()'); await go(s, 'about', 1500);
  const left = await J(s, "Array.from(document.querySelectorAll('#toasts .toast .toast-msg')).map(e => e.textContent)"); ok(w === 1 && left.join() === 'Plan deleted' && (await s.eval('BL.toastQueued()')) === 0, 'a message whose action works on its page goes with the page, one waiting too; keep: true stays', { w, left });
  await s.eval("document.querySelector('#toasts .toast-x').click()"); await s.wait(500);
  // the Pathway menu and a problem: one thing a press
  await s.eval("BL.toast('Could not save the layout'); document.getElementById('role-chip').focus()"); await press(s, 'Enter'); await s.wait(300);
  const open = await s.eval("!document.getElementById('role-menu').hidden"); await press(s, 'Escape'); await s.wait(400);
  q = await J(s, "({ menu: !document.getElementById('role-menu').hidden, problem: document.querySelectorAll('#toasts .toast[data-kind=problem]').length, focus: document.activeElement.id })");
  ok(open && !q.menu && q.problem === 1 && q.focus === 'role-chip', 'Escape in the Pathway menu closes the menu and leaves the problem', { open, q });
  await s.eval("document.getElementById('role-chip').click()"); await s.wait(200); await s.eval("(() => { const h = document.querySelector('#view h1'); h.tabIndex = -1; h.focus(); return true; })()"); await press(s, 'Escape'); await s.wait(300);
  q = await J(s, "({ menu: !document.getElementById('role-menu').hidden, problem: document.querySelectorAll('#toasts .toast[data-kind=problem]').length })"); ok(!q.menu && q.problem === 1, 'also with the focus outside the menu', q);
  await press(s, 'Escape'); await s.wait(600); ok((await s.eval("document.querySelectorAll('#toasts .toast[data-kind=problem]').length")) === 0, 'the next Escape dismisses the problem');
  // Display opened over the Pathway menu: one Escape, one layer
  await s.eval("document.getElementById('role-chip').click(); BL.ui.display(document.getElementById('top-display'))"); await s.wait(500);
  const LAY = "({ display: !document.getElementById('display').hidden && document.getElementById('display').getAttribute('data-state') !== 'exit', menu: !document.getElementById('role-menu').hidden })";
  const l0 = await J(s, LAY); await press(s, 'Escape'); await s.wait(500); const l1 = await J(s, LAY); await press(s, 'Escape'); await s.wait(300); const l2 = await J(s, LAY);
  ok(l0.display && l0.menu && !l1.display && l1.menu && !l2.menu, 'Display over the Pathway menu: the first Escape closes Display, the next the menu', { l0, l1, l2 });
  // two problems on screen, and one with an action that waits: its page is left, so it neither counts nor swallows the new page's own
  const WAITING = "BL.toast('Could not save the plan', { kind: 'problem', action: { label: 'Try again', onClick: () => {} } })";
  await s.eval("BL.toast('Could not read that file'); BL.toast('Could not save the layout'); " + WAITING); const w1 = await s.eval('BL.toastQueued()'); await go(s, 'home', 1500); const w2 = await s.eval('BL.toastQueued()');
  await s.eval(WAITING); const w3 = await s.eval('BL.toastQueued()'); await s.eval("document.querySelector('#toasts .toast-x').click()"); await s.wait(600);
  const w4 = await J(s, "Array.from(document.querySelectorAll('#toasts .toast .toast-msg')).map(e => e.textContent)");
  ok(w1 === 1 && w2 === 0 && w3 === 1 && w4.some(x => /Could not save the plan/.test(x)), 'a problem that waits goes with its page, and the same problem of the next page is shown', { w1, w2, w3, w4 });
  await s.eval("for (const b of Array.from(document.querySelectorAll('#toasts .toast-x'))) b.click()"); await s.wait(600);
  // the way out is seen: slowed down, a toast is half gone in the middle of its exit
  await s.eval("document.documentElement.style.setProperty('--t-exit', '1.2s'); BL.toast('Copied to the clipboard', 200)"); await s.wait(900);
  q = await J(s, "(() => { const t = document.querySelector('#toasts .toast'); return t ? { st: t.getAttribute('data-state'), op: +getComputedStyle(t).opacity, press: getComputedStyle(t).pointerEvents } : null; })()");
  ok(q && q.st === 'exit' && q.op > 0.02 && q.op < 0.98 && q.press === 'none', 'a message fades out over its exit time, and takes no presses meanwhile', q);
  await s.wait(1500); ok((await s.eval("document.querySelectorAll('#toasts .toast').length")) === 0, 'and has gone after it');
  await s.eval("document.documentElement.style.removeProperty('--t-exit')");
});

// ------------------------------------------------------------------ a press during a page's fade
if (want('pages')) await at('1440x900', async s => {
  await go(s, 'home'); await s.eval("document.documentElement.style.setProperty('--t-press', '1s'); document.documentElement.style.setProperty('--t-mid', '6s')");
  await s.eval("BL.go('linac')"); await s.waitFor("BL.route().name === 'linac' && !!document.querySelector('#view .wb')", 15000); await s.wait(300);
  const p = await J(s, "(() => { const r = document.getElementById('nav-home').getBoundingClientRect(); return { on: document.documentElement.classList.contains('vt-page'), x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  for (const type of ['mousePressed', 'mouseReleased']) await s.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await s.wait(900); const q = await J(s, "({ route: BL.route().name })");
  ok(p.on, 'the page change is animated here', p); ok(q.route === 'home', 'a press on the sidebar while the new page fades in is heard', q);
  await s.waitFor("!document.documentElement.classList.contains('vt-page')", 12000);      // a change during a change is not animated
  await s.eval("BL.go('linac')"); await s.waitFor("BL.route().name === 'linac' && !!document.querySelector('#view .wb')", 15000); await s.wait(300);
  const on = await s.eval("document.documentElement.classList.contains('vt-page')"); for (const type of ['mousePressed', 'mouseReleased']) await s.send('Input.dispatchMouseEvent', { type, x: 700, y: 500, button: 'left', clickCount: 1 });
  // (the fade takes 7 s here, so a second and a half is early)
  const t0 = Date.now(), over = await s.waitFor("!document.documentElement.classList.contains('vt-page')", 1500).then(() => true, () => false);
  ok(on && over, 'and a press on the page ends its fade', { on, over, ms: Date.now() - t0, at: await s.eval("(() => { const e = document.elementFromPoint(700, 500); return e ? e.tagName + '#' + e.id : ''; })()") });
  // the browser lays the picture of the page over everything: it is cut to the room under the top bar
  await s.eval("BL.go('home')"); await s.waitFor("BL.route().name === 'home' && !!document.querySelector('#view h1')", 15000); await s.wait(200);
  const cut = await J(s, "({ on: document.documentElement.classList.contains('vt-page'), clip: getComputedStyle(document.documentElement, '::view-transition').clipPath, bar: Math.round(document.querySelector('.top').getBoundingClientRect().bottom) })");
  ok(cut.on && Math.abs((/inset\(([\d.]+)px/.exec(cut.clip) || [])[1] - cut.bar) <= 1, 'the fading page is cut at the top bar', cut);
  await s.eval("document.documentElement.style.removeProperty('--t-press'); document.documentElement.style.removeProperty('--t-mid')"); await s.waitFor("!document.documentElement.classList.contains('vt-page')", 12000);
  await s.eval("document.documentElement.classList.add('tour-on'); BL.go('linac')"); const under = await s.eval("document.documentElement.classList.contains('vt-page')"); await s.wait(1500);
  ok(!under && (await s.eval("BL.route().name === 'linac'")), 'under the first tour a page changes at once', under); await s.eval("document.documentElement.classList.remove('tour-on')");
});
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
