// The kit in a real browser, part two: the controls sheet (its rectangles at 375 x 812 and
// 768 x 1024, its focus, Escape, Taller, --sheet-h, folding, nothing pinned in a short window), the item (three densities, no
// control inside the link), the tables (named, a frozen first column, records at compact), the guide strip (no idle line, 40 px
// and growing at 150 % text), ui.page, ui.guide, one live region, the importer's Use button, the colour map
// choices and the 3D canvas's name, keys and state. Also the repairs: tank's stage pinned above the sheet (tank, tps, mrl), the
// controls sheet after the Display sheet, no Taller on the left sheet, the guide strip keeping its focus and its forward button,
// the strip under the top bar, Whole step in the flow of a short window, records that keep a unit's case, a celebration on a
// better goal, and the 3D state said once and following a preset.
//   node tools/t_v4_kit2.mjs [--page <file or URL>]     (about 90 s; skipped with a note when there is no Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const argv = process.argv.slice(2), pi = argv.indexOf('--page');
const page = pi >= 0 && argv[pi + 1] ? argv[pi + 1] : join(lab, 'beamline-lab.html');
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the kit checks were not run'); process.exit(0); }

const QUICK = ['home', 'tank', 'beams', 'bench', 'chamber', 'linac', 'tps', 'mu', 'small', 'kv', 'qa', 'about'];
const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
const size = async (w, h) => { await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }); await s.wait(150); };
const J = async expr => JSON.parse(await s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))'));
const KEYS = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'], ArrowUp: [38, 'ArrowUp'], ArrowDown: [40, 'ArrowDown'] };
const press = async (k, mods = 0) => {
  const nm = KEYS[k];
  await s.send('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code: nm[1], windowsVirtualKeyCode: nm[0], nativeVirtualKeyCode: nm[0], modifiers: mods, text: k === 'Enter' ? '\r' : undefined });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: nm[1], windowsVirtualKeyCode: nm[0], nativeVirtualKeyCode: nm[0], modifiers: mods });
  await s.wait(120);
};
const fresh = async (route, o = {}) => {
  await s.open(page, 'home');
  await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); " + (o.text ? "BL.store.set('text', '" + o.text + "'); " : '') + "BL.store.flush(); return true; })()");
  await s.open(page, route);
  await s.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0", 15000).catch(() => { });
  await s.wait(o.wait || 700);
};
const R = `const R = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
  const px = v => { const p = document.createElement('div'); p.style.cssText = 'position:absolute;visibility:hidden;height:' + v; document.body.appendChild(p); const x = p.getBoundingClientRect().height; p.remove(); return Math.round(x); };`;
// the live regions in the page: only #announcer and #cmdk-say may be live (a region inside an open dialog is the announcer's)
// (a region a page module made itself, outside the kit's pieces, is its owner's: listed by LIVE_PAGE as a note, not failed here)
const KIT_PIECE = '.ms-dock, .wb-guide, .wb-head, .wb-rail, .wb-toolbar, .wb-statusline, .wb-stage-foot, .ui-predict, .ui-table-wrap, .item, .gl-wrap, #imp-dialog, dialog.ui-modal, .ui-pop, .ui-sheet, #tabbar, header.top, #side, .display, .casework';
const LIVE_ALL = `const sel = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"], output', nm = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className || '').split(' ')[0];
  const all = [...document.querySelectorAll(sel)].filter(e => e.id !== 'announcer' && e.id !== 'cmdk-say' && !(e.hasAttribute('data-announcer') && e.closest('dialog[open], [role="dialog"][aria-modal="true"]')));`;
const LIVE = `(() => { ${LIVE_ALL} return all.filter(e => e.closest('${KIT_PIECE}') || !e.closest('#view')).map(nm); })()`;
const LIVE_PAGE = `(() => { ${LIVE_ALL} return all.filter(e => !(e.closest('${KIT_PIECE}') || !e.closest('#view'))).map(nm); })()`;
const pageNotes = [];

try {
  // ------------------------------------------------------------------ 1. the controls sheet at 375 x 812 (a bottom sheet)
  await size(375, 812); await fresh('tank');
  const c1 = await J(`(async () => { ${R}
    const k = document.getElementById('tab-controls'); k.focus(); k.click(); await new Promise(r => setTimeout(r, 700));
    const rail = document.getElementById('tank-rail'), st = document.getElementById('tank').querySelector('.wb-stage'), top = document.querySelector('header.top'), bar = document.getElementById('tabbar');
    const html = document.documentElement, sh = html.style.getPropertyValue('--sheet-h');
    return { sheet: html.getAttribute('data-sheet'), side: html.getAttribute('data-sheet-side'), sh, shPx: px(sh), tab: px('var(--tab-h)'), rail: R(rail), stage: R(st), top: R(top), bar: R(bar), H: innerHeight,
      modal: rail.getAttribute('aria-modal'), role: rail.getAttribute('role'), inert: !!document.querySelector('#view[inert], main[inert], #view [inert], .top[inert], #tabbar[inert]'), focusIn: rail.contains(document.activeElement), focus: document.activeElement.id,
      exp: k.getAttribute('aria-expanded'), ctrl: k.getAttribute('aria-controls'), pos: getComputedStyle(rail).position }; })()`);
  ok(c1.sheet === 'controls' && c1.side === 'bottom' && c1.pos === 'fixed', '375 x 812: Controls opens the controls as a bottom sheet', JSON.stringify(c1));
  ok(Math.abs(c1.rail.b - c1.bar.t) <= 1 && Math.abs(c1.rail.h - c1.shPx) <= 1 && c1.rail.l === 0 && c1.rail.r === 375, '375 x 812: the sheet sits on the bottom bar, as wide as the window, and its height is --sheet-h', JSON.stringify({ rail: c1.rail, bar: c1.bar, shPx: c1.shPx }));
  ok(c1.sh === 'calc(50dvh - var(--tab-h))' && Math.abs(c1.shPx - (406 - c1.tab)) <= 1, '375 x 812: --sheet-h is calc(50dvh - var(--tab-h)), set inline on html', c1.sh + ' ' + c1.shPx);
  ok(c1.stage.t >= c1.top.b - 1 && c1.stage.t <= c1.top.b + 2, '375 x 812: the stage stands under the top bar, the picture above the sheet', JSON.stringify({ stage: c1.stage, top: c1.top }));
  // the top bar, the pinned stage, the sheet and the bottom bar fill the window with no overlap; a slider and the picture are in view
  const c1p = await J(`(async () => { ${R} window.scrollBy(0, 120); await new Promise(r => setTimeout(r, 300)); const wb = document.getElementById('tank'), st = wb.querySelector('.wb-stage'), rail = document.getElementById('tank-rail');
    const pic = wb.querySelector('.wb-stage-body canvas'), sl = rail.querySelector('input[type="range"]'); return { pin: wb.hasAttribute('data-ctl-pin'), pos: getComputedStyle(st).position, stage: R(st), rail: R(rail), top: R(document.querySelector('header.top')), bar: R(document.getElementById('tabbar')), pic: R(pic), sl: R(sl), H: innerHeight }; })()`);
  ok(c1p.pin && c1p.pos === 'sticky' && Math.abs(c1p.stage.t - c1p.top.b) <= 1 && c1p.stage.b <= c1p.rail.t + 1 && c1p.rail.b <= c1p.bar.t + 1 && c1p.bar.b <= c1p.H, '375 x 812: tank\'s stage is pinned (data-ctl-pin) between the top bar and the sheet, still there after a scroll; nothing overlaps', JSON.stringify(c1p));
  ok(c1p.pic && c1p.pic.t >= c1p.top.b - 1 && c1p.pic.t < c1p.rail.t && c1p.sl && c1p.sl.t >= c1p.rail.t && c1p.sl.b <= c1p.bar.t, '375 x 812: the picture and a slider are both in view', JSON.stringify({ pic: c1p.pic, sl: c1p.sl }));
  await J(`(() => { window.scrollTo(0, 0); return 1; })()`);
  ok(c1.modal === null && c1.role !== 'dialog' && !c1.inert, 'the sheet is not modal (no aria-modal, no dialog role, nothing made inert)', JSON.stringify(c1));
  ok(c1.focusIn && c1.exp === 'true' && c1.ctrl === 'tank-rail-body', 'the focus goes into the sheet; the Controls key says it is expanded and names the rail body', JSON.stringify(c1));
  // Taller by its button, then Shorter
  const c2 = await J(`(async () => { ${R} const b = document.getElementById('tank-sheet-taller'); b.click(); await new Promise(r => setTimeout(r, 300));
    const html = document.documentElement, a = { sh: html.style.getPropertyValue('--sheet-h'), h: R(document.getElementById('tank-rail')).h, want: px('calc(85dvh - var(--tab-h))'), pressed: b.getAttribute('aria-pressed'), word: b.textContent.trim() };
    b.click(); await new Promise(r => setTimeout(r, 300)); a.back = R(document.getElementById('tank-rail')).h; a.backWant = px('calc(50dvh - var(--tab-h))'); return a; })()`);
  ok(c2.sh === 'calc(85dvh - var(--tab-h))' && Math.abs(c2.h - c2.want) <= 1 && c2.pressed === 'true' && /Shorter/.test(c2.word) && Math.abs(c2.back - c2.backWant) <= 1, 'Taller (a button) makes the sheet 85dvh less the bar, says Shorter and is pressed; pressed again it is 50dvh again', JSON.stringify(c2));
  // the focus leaves the sheet, the stage and the bars: the sheet folds to a 44 px handle
  const c3 = await J(`(async () => { ${R} const t = document.getElementById('tank-title') || document.querySelector('#view h1'); t.setAttribute('tabindex', '-1'); t.focus(); await new Promise(r => setTimeout(r, 300));
    return { sh: document.documentElement.style.getPropertyValue('--sheet-h'), h: R(document.getElementById('tank-rail')).h, folded: document.getElementById('tank-rail').classList.contains('is-folded'), open: BL.ui.controlsSheet.isOpen(), pin: document.getElementById('tank').hasAttribute('data-ctl-pin') }; })()`);
  ok(c3.sh === '44px' && Math.abs(c3.h - 44) <= 1 && c3.folded && c3.open && !c3.pin, 'the focus moved outside the sheet, the stage and the bars: the sheet folds to a 44 px handle and nothing is pinned', JSON.stringify(c3));
  const c4 = await J(`(async () => { document.getElementById('tank-sheet-fold').click(); await new Promise(r => setTimeout(r, 300)); return { folded: BL.ui.controlsSheet.isFolded(), focusIn: document.getElementById('tank-rail').contains(document.activeElement) }; })()`);
  ok(!c4.folded && c4.focusIn, 'the handle opens the sheet again, with the focus in it', JSON.stringify(c4));
  // Escape closes it, and the focus returns to the Controls key
  await J(`(() => { const t = document.querySelector('#tank-rail .wb-rail-title'); t.focus(); return 1; })()`);
  await press('Escape'); await s.wait(250);
  const c5 = await J(`(() => ({ sheet: document.documentElement.getAttribute('data-sheet'), open: BL.ui.controlsSheet.isOpen(), focus: document.activeElement.id, sh: document.documentElement.style.getPropertyValue('--sheet-h'), exp: document.getElementById('tab-controls').getAttribute('aria-expanded') }))()`);
  ok(!c5.open && c5.sheet !== 'controls' && c5.focus === 'tab-controls' && c5.sh === '' && c5.exp === 'false', 'Escape closes the sheet and the focus goes back to the Controls key', JSON.stringify(c5));
  // Results folds the sheet
  const c6 = await J(`(async () => { document.getElementById('tab-controls').click(); await new Promise(r => setTimeout(r, 400)); document.getElementById('tab-results').click(); await new Promise(r => setTimeout(r, 500));
    return { open: BL.ui.controlsSheet.isOpen(), folded: BL.ui.controlsSheet.isFolded() }; })()`);
  ok(!c6.open || c6.folded, 'Results folds the sheet (or closes it), so the results show', JSON.stringify(c6));
  // the status line under a phone sheet: the lamp and the limit only (its sentence goes through announce)
  const c7 = await J(`(async () => { if (!BL.ui.controlsSheet.isOpen() || BL.ui.controlsSheet.isFolded()) { if (BL.ui.controlsSheet.isOpen()) BL.ui.controlsSheet.unfold(); else document.getElementById('tab-controls').click(); await new Promise(r => setTimeout(r, 400)); }
    const sl = document.querySelector('#tank .wb-statusline'), txt = sl && sl.querySelector('.txt'); return { has: !!sl, txtShown: !!(txt && txt.getClientRects().length && getComputedStyle(txt).display !== 'none') }; })()`);
  ok(c7.has && !c7.txtShown, 'under a phone sheet the status line hides its sentence (the lamp and the limit stay)', JSON.stringify(c7));
  ok((await J(LIVE)).length === 0, 'tank with the sheet open: no live region but the announcer', JSON.stringify(await J(LIVE)));
  await J(`(() => { BL.ui.controlsSheet.close(); return 1; })()`);
  // Controls, then Display over it, then Display closed, then Controls: the controls sheet opens in view again
  const cd = await J(`(async () => { ${R} const w = ms => new Promise(r => setTimeout(r, ms)); document.getElementById('tab-controls').click(); await w(500);
    const dsp = document.getElementById('top-display'); if (!dsp) return { nodisplay: true }; dsp.click(); await w(600); const mid = { cs: BL.ui.controlsSheet.isOpen(), sheet: document.documentElement.getAttribute('data-sheet') };
    if (BL.ui.display && BL.ui.display.close) BL.ui.display.close(); await w(500); document.getElementById('tab-controls').click(); await w(700);
    const rail = document.getElementById('tank-rail'), a = document.activeElement; return { mid, sheet: document.documentElement.getAttribute('data-sheet'), pos: getComputedStyle(rail).position, rail: R(rail), H: innerHeight, focusIn: rail.contains(a), focusR: R(a), exp: document.getElementById('tab-controls').getAttribute('aria-expanded') }; })()`);
  ok(cd.nodisplay || (cd.sheet === 'controls' && cd.pos === 'fixed' && cd.rail.t < cd.H && cd.rail.b <= cd.H && cd.focusIn && cd.focusR.t >= 0 && cd.focusR.b <= cd.H && cd.exp === 'true'), 'Controls, Display over it, Display closed, Controls again: the controls sheet is open and in view with the focus in it', JSON.stringify(cd));
  await J(`(() => { BL.ui.controlsSheet.close(); return 1; })()`);

  // ------------------------------------------------------------------ 2. focus walks at 375 x 812 with the sheet open: tank, tps, mrl
  for (const route of ['tank', 'tps', 'mrl']) {
    await fresh(route, { wait: 900 });
    const opened = await J(`(async () => { const k = document.getElementById('tab-controls'); if (!k) return false; k.focus(); k.click(); await new Promise(r => setTimeout(r, 600)); return BL.ui.controlsSheet.isOpen(); })()`);
    if (!opened) { ok(true, route + ': no controls sheet here (no rail)'); continue; }
    const pn = await J(`(async () => { ${R} await new Promise(r => setTimeout(r, 400)); const wb = document.querySelector('#view .wb'), st = wb.querySelector('.wb-stage'), rail = wb.querySelector('.wb-rail'); return { pin: wb.hasAttribute('data-ctl-pin'), stage: R(st), rail: R(rail), top: R(document.querySelector('header.top')) }; })()`);
    ok(pn.pin && pn.stage.t >= pn.top.b - 1 && pn.stage.b <= pn.rail.t + 1, route + ' at 375 x 812: the stage is pinned and its bottom is at or above the sheet\'s top', JSON.stringify(pn));
    const hidden = []; let stops = 0;
    for (let i = 0; i < 40; i++) {
      await press('Tab'); stops++;
      const f = await J(`(() => { const a = document.activeElement; if (!a || a === document.body) return null;
        const rail = document.querySelector('.wb-rail.is-sheet'), r = a.getBoundingClientRect(), x = (r.left + r.right) / 2, y = Math.min(innerHeight - 1, Math.max(0, (r.top + r.bottom) / 2));
        const e = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, x)), y), inSheet = !!(rail && rail.contains(a)), folded = BL.ui.controlsSheet.isFolded();
        const vis = r.bottom > 0 && r.top < innerHeight; const hit = !!e && (a === e || a.contains(e) || e.contains(a) || (e.closest('label') && e.closest('label').contains(a)) || (a.labels && [...a.labels].some(l => l.contains(e))));
        return { id: a.id || a.tagName.toLowerCase() + '.' + String(a.className || '').split(' ')[0], inSheet, folded, vis, hit, bar: !!a.closest('#tabbar') }; })()`);
      if (!f) continue;
      if (f.bar) break;
      if (!f.vis || !f.hit) hidden.push(f.id + (f.vis ? '' : ' (off screen)'));
    }
    ok(hidden.length === 0, route + ' at 375 x 812, the sheet open: ' + stops + ' Tab stops, none hidden under the sheet or the bars (the sheet folds when the focus leaves it)', hidden.join(', '));
  }

  // ------------------------------------------------------------------ 3. the left sheet at 768 x 1024
  await size(768, 1024); await fresh('tank');
  const l1 = await J(`(async () => { ${R} const k = document.getElementById('tab-controls'); if (!k) return { nokey: true }; k.click(); await new Promise(r => setTimeout(r, 600));
    const rail = document.getElementById('tank-rail'), top = document.querySelector('header.top'), bar = document.getElementById('tabbar'), html = document.documentElement, wb = document.getElementById('tank');
    return { side: html.getAttribute('data-sheet-side'), tier: document.getElementById('view').getAttribute('data-tier'), rail: R(rail), top: R(top), bar: R(bar), sh: html.style.getPropertyValue('--sheet-h'), pad: parseFloat(getComputedStyle(wb).paddingInlineStart), stage: R(wb.querySelector('.wb-stage')), focusIn: rail.contains(document.activeElement), modal: rail.getAttribute('aria-modal') }; })()`);
  ok(l1.side === 'left' && l1.tier === 'medium' && l1.rail.l === 0 && Math.abs(l1.rail.w - 320) <= 1 && Math.abs(l1.rail.t - l1.top.b) <= 1 && Math.abs(l1.rail.b - l1.bar.t) <= 1, '768 x 1024: a left sheet of 320 px between the top bar and the bottom bar', JSON.stringify(l1));
  const lt = await J(`(() => { const b = document.getElementById('tank-sheet-taller'); return { shown: !!b && b.getClientRects().length > 0 }; })()`);
  ok(!lt.shown, '768 x 1024: the left sheet shows no Taller (it is as tall as the window already)', JSON.stringify(lt));
  ok(l1.sh === '0px' && l1.stage.l >= l1.rail.r && l1.focusIn && l1.modal === null, '768 x 1024: --sheet-h is 0px, the page moves clear of the sheet (the stage starts right of it), the focus is in it, not modal', JSON.stringify(l1));
  await press('Escape'); await s.wait(200);
  ok((await J(`(() => ({ open: BL.ui.controlsSheet.isOpen(), f: document.activeElement.id }))()`)).open === false, '768 x 1024: Escape closes the left sheet');

  // ------------------------------------------------------------------ 4. short windows: nothing pinned, nothing sticky
  for (const [w, h] of [[320, 256], [812, 375]]) {
    await size(w, h); await fresh('tank');
    const sh = await J(`(async () => { const k = document.getElementById('tab-controls'); if (k && k.getClientRects().length) { k.click(); await new Promise(r => setTimeout(r, 500)); }
      // pinned to the window: fixed, or sticky to the top or the bottom (a toolbar's end kept in view sideways inside its own row is not)
      const fixedOrSticky = [...document.querySelectorAll('#view *')].filter(e => { const c = getComputedStyle(e), p = c.position; return (p === 'fixed' || (p === 'sticky' && (c.top !== 'auto' || c.bottom !== 'auto'))) && e.getClientRects().length && !e.closest('[hidden]'); }).map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className || '').split(' ')[0]);
      return { pin: !!document.querySelector('[data-ctl-pin], [data-dsp-pin]'), sheet: document.documentElement.getAttribute('data-sheet'), can: BL.ui.controlsSheet.can(), fixedOrSticky }; })()`);
    ok(!sh.pin && sh.sheet !== 'controls' && !sh.can && sh.fixedOrSticky.length === 0, w + ' x ' + h + ': no sheet that pins, nothing in the page pinned or sticky', JSON.stringify(sh));
  }

  // ------------------------------------------------------------------ 5. tables: a nine-column table at 1280 keeps its first column in view; it stacks at 375
  await size(1280, 800); await fresh('uncert');
  const MAKE = `(() => { const U = BL.ui, cols = [{ key: 'name', label: 'Chamber', rowHeader: true }].concat([1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ key: 'c' + i, label: 'Reading ' + i, unit: 'nC', num: true })));
    const rows = ['A', 'B', 'C', 'D'].map((r, j) => { const o = { key: r, name: 'Chamber ' + r }; for (let i = 1; i <= 8; i++) o['c' + i] = i === 3 && j === 1 ? { value: 12.345, state: 'off' } : +(10 + i * 1.11 + j).toFixed(3); return o; });
    rows.push({ group: 'Spare chambers' }, { key: 'E', name: 'Chamber E', c1: 1, c2: 2, c3: 3, c4: 4, c5: 5, c6: 6, c7: 7, c8: 8 });
    const t = U.table({ id: 'k2-tbl', caption: 'Nine readings', columns: cols, rows: rows }); const host = document.createElement('section'); host.id = 'k2-host'; host.style.maxWidth = '600px'; host.appendChild(t); document.getElementById('view').prepend(host); window.__k2t = t; return 1; })()`;
  await J(MAKE); await s.wait(300);
  const t1 = await J(`(async () => { ${R} const tbl = document.querySelector('#k2-host table'), sx = tbl.closest('.scroll-x') || tbl.parentNode; sx.scrollLeft = 2000; await new Promise(r => setTimeout(r, 200));
    const first = tbl.querySelector('tbody tr th, tbody tr td'), off = tbl.querySelector('td.off, td[data-state="off"]');
    return { frozen: tbl.classList.contains('frozen'), scrolled: sx.scrollLeft, sx: R(sx), first: R(first), cap: (tbl.querySelector('caption') || {}).textContent, scope: [...tbl.querySelectorAll('thead th')].every(th => th.getAttribute('scope') === 'col'), rowScope: tbl.querySelector('tbody th[scope="row"]') ? 1 : 0,
      grp: !!tbl.querySelector('tr.grp th[scope="rowgroup"]'), word: off ? off.textContent : (tbl.textContent.match(/Out of tolerance/) || [''])[0], mono: getComputedStyle(tbl.querySelector('td.num, td.n, td[data-num]') || tbl.querySelector('tbody td:nth-child(3)')).fontFamily, align: getComputedStyle(tbl.querySelector('tbody td:nth-child(3)')).textAlign,
      sticky: getComputedStyle(tbl.querySelector('thead th')).position }; })()`);
  ok(t1.frozen && t1.scrolled > 0 && Math.abs(t1.first.l - t1.sx.l) <= 2, '1280: a nine-column table scrolled sideways keeps its first column in view (frozen)', JSON.stringify(t1));
  ok(t1.cap === 'Nine readings' && t1.scope && t1.rowScope && t1.grp, 'a table has its caption, th scope col, a row header with scope row and a group row', JSON.stringify(t1));
  ok(/Out of tolerance/.test(t1.word) && /mono|Mono|Consolas|monospace|JetBrains|IBM Plex Mono/i.test(t1.mono) && t1.align === 'right', 'numerals are mono and right-aligned; an out-of-tolerance cell carries the word', JSON.stringify(t1));
  // keyed rows: a render keeps the focus and the caret in a cell's input
  const t2 = await J(`(async () => { const mk = v => { const i = document.createElement('input'); i.className = 'input'; i.value = String(v); return i; }, ia = mk('1.234'), ib = mk('2.5');
    const cols = [{ key: 'name', label: 'Chamber', rowHeader: true }, { key: 'v', label: 'Reading' }, { key: 'd', label: 'Dose', num: true }];
    const t2 = BL.ui.table({ id: 'k2-keyed', label: 'Keyed', columns: cols, rows: [{ key: 'a', name: 'Chamber A', v: ia, d: 1 }, { key: 'b', name: 'Chamber B', v: ib, d: 2 }] }); document.getElementById('k2-host').appendChild(t2); await new Promise(r => setTimeout(r, 300));
    const inp = t2.querySelector('tr[data-key="b"] input'); inp.focus(); inp.setSelectionRange(1, 2);
    t2.setRows([{ key: 'a', name: 'Chamber A', v: ia, d: 1.5 }, { key: 'b', name: 'Chamber B', v: ib, d: 2.5 }]); await new Promise(r => setTimeout(r, 50));
    const a = document.activeElement; return { same: a === inp, caret: [a.selectionStart, a.selectionEnd], name: inp.getAttribute('aria-label') }; })()`);
  ok(t2.same && t2.caret[0] === 1 && t2.caret[1] === 2, 'a keyed row patched by render keeps the focus and the caret of the input in it', JSON.stringify(t2));
  ok(t2.name === 'Chamber B, Reading', 'a control in a cell with no name is named "<row header>, <column>"', JSON.stringify(t2));
  const named = await J(`(() => [...document.querySelectorAll('#view table')].filter(t => t.getClientRects().length).map(t => ({ id: t.id || t.className, name: !!((t.querySelector('caption') && t.querySelector('caption').textContent.trim()) || t.getAttribute('aria-label') || (t.getAttribute('aria-labelledby') && document.getElementById(t.getAttribute('aria-labelledby').split(' ')[0]))) })).filter(x => !x.name))()`);
  ok(named.length === 0, 'uncert at 1280: every table in the page is named', JSON.stringify(named));
  const sy = await J(`(() => { const th = [...document.querySelectorAll('table.un-in thead th')].find(x => /ν/.test(x.textContent)); if (!th) return { none: true }; const syms = [...th.querySelectorAll('.sym')]; return { text: th.textContent, syms: syms.map(x => x.textContent + ':' + getComputedStyle(x).textTransform), head: getComputedStyle(th).textTransform }; })()`);
  ok(sy.none || (sy.text === 'n or ν' && sy.syms.join() === 'n:none,ν:none' && sy.head === 'none'), 'uncert at 1280: the column heads are not set in capitals, so the symbols keep their case, the text unchanged', JSON.stringify(sy));
  await size(375, 812); await s.wait(400);
  const t3 = await J(`(async () => { ${R} const tbl = document.querySelector('#k2-host table'); await new Promise(r => setTimeout(r, 200)); const tr = tbl.querySelector('tbody tr:not(.grp)'), td = tr.querySelector('td');
    return { tt: getComputedStyle(td, '::before').textTransform, tier: document.getElementById('view').getAttribute('data-tier'), stack: tbl.classList.contains('stackable'), headHidden: R(tbl.querySelector('thead')).h <= 1, trDisplay: getComputedStyle(tr).display, label: td.getAttribute('data-label'), before: getComputedStyle(td, '::before').content, wide: tbl.scrollWidth <= (tbl.parentNode.clientWidth + 1) }; })()`);
  ok(t3.tier === 'compact' && t3.stack && t3.headHidden && /grid|block|flex/.test(t3.trDisplay) && /Reading/.test(t3.label || '') && /Reading/.test(t3.before) && t3.wide, '375: the nine-column table turns into records (each value under its column name), none wider than the page', JSON.stringify(t3));
  ok(t3.tt === 'none', '375: a record\'s label keeps the column\'s own case (a unit or a symbol is not set in capitals)', t3.tt);
  const un = await J(`(async () => { const t = document.querySelector('table.un-in'); if (!t) return { none: true }; const tr = t.tBodies[0].rows[0], shut = tr.querySelector('th [aria-expanded="false"]'); if (shut) { shut.click(); await new Promise(r => setTimeout(r, 400)); } const c = [...tr.cells].find(x => /ν/.test(x.getAttribute('data-label') || '')), last = tr.cells[tr.cells.length - 1], first = tr.cells[0];
    const b = el => el.getBoundingClientRect(); return { label: c && c.getAttribute('data-label'), tt: c && getComputedStyle(c, '::before').textTransform, lead: shut ? b(last).width > 0 && b(last).top >= b(first).top && b(last).bottom <= b(first).bottom + 2 && [...tr.cells].every(x => x === first || x === last || !b(x).width || b(x).top >= b(first).bottom - 1) : Math.abs(b(last).top - b(first).top) <= 2 && b(last).left > b(first).left, folds: !!shut, over: [...tr.cells].filter(x => x.scrollWidth > x.clientWidth + 1).length, symName: (first.querySelector('input') || {}).getAttribute ? first.querySelector('input').getAttribute('aria-label') : null }; })()`);
  ok(un.none || (un.label === 'n or ν' && un.tt === 'none' && un.lead && un.over === 0), 'uncert at 375: the budget\'s records keep "n or ν" as written, lead with the symbol (and Remove, or the button that opens the record), and no field runs into the next', JSON.stringify(un));
  const named2 = await J(`(() => [...document.querySelectorAll('#view table')].filter(t => !((t.querySelector('caption') && t.querySelector('caption').textContent.trim()) || t.getAttribute('aria-label') || t.getAttribute('aria-labelledby'))).length)()`);
  ok(named2 === 0, 'uncert at 375: every table is still named', named2);

  // ------------------------------------------------------------------ 6. ui.item: three densities, the title is the link, no control inside it
  await size(1440, 900); await fresh('home');
  const it = await J(`(async () => { ${R} const U = BL.ui, host = document.createElement('div'); host.id = 'k2-items'; host.style.maxWidth = '900px'; document.getElementById('view').prepend(host);
    const mk = d => U.item({ id: 'k2-' + d, density: d, title: 'Depth dose in water', href: '#tank', glyph: 'tank', state: 'due', meta: ['Beam lab', '10 min'], desc: 'Scan a 10 x 10 field and read off the depth of the maximum.', progress: 0.4, action: { label: 'Start', onClick: () => {} } });
    const row = mk('row'), card = mk('card'), feat = mk('feature'); host.append(row, card, feat); await new Promise(r => setTimeout(r, 200));
    const each = [row, card, feat].map(el => { const link = el.querySelector('.item-link'), act = el.querySelector('.item-action'), b = el.getBoundingClientRect(), ctr = document.elementFromPoint(b.left + 12, b.top + b.height / 2);
      return { h: Math.round(b.height), link: link && link.tagName, inLink: link ? link.querySelectorAll('a, button, input, select, textarea, [tabindex]').length : -1, actIn: !!(act && link && link.contains(act)), title: el.querySelector('h3 .item-link, h2 .item-link, h4 .item-link') ? 1 : 0,
        lbl: el.getAttribute('aria-labelledby'), stateWord: (el.querySelector('.item-state') || {}).textContent || '', hitLink: !!ctr && (ctr === link || link.contains(ctr) || ctr === el || (ctr.closest('.item') === el && !ctr.closest('.item-action'))), lit: !!el.querySelector('.item-lit, .gl-lit') }; });
    return each; })()`);
  ok(it[0].h >= 48 && it[1].h >= 132 && it[2].h >= 200, 'ui.item densities: row at least 48 px, card at least 132 px, feature at least 200 px', JSON.stringify(it.map(x => x.h)));
  ok(it.every(x => x.link === 'A' && x.inLink === 0 && !x.actIn && x.title && x.lbl), 'ui.item: the title (a heading) holds the link, no control inside the link, the action a sibling, the card named by its title', JSON.stringify(it));
  ok(it.every(x => /due/i.test(x.stateWord)) && it[2].lit, 'ui.item: the state is a word (with its icon); the feature has its lit window', JSON.stringify(it.map(x => [x.stateWord, x.lit])));
  // ui.missionCard keeps its contract on ui.item
  const mc = await J(`(() => { const m = BL.missions.list().find(x => !x.auto && x.steps && x.steps.length) || BL.missions.list()[0]; const c = BL.ui.missionCard(m, { idPrefix: 'k2m' }); document.getElementById('k2-items').appendChild(c);
    return { cls: c.className, id: c.id, want: 'k2m-card-' + m.id, t: !!c.querySelector('.ms-card-t'), dm: c.getAttribute('data-mission') === m.id, item: c.classList.contains('item') }; })()`);
  ok(/ms-card/.test(mc.cls) && mc.item && mc.id === mc.want && mc.t && mc.dm, 'ui.missionCard is built on ui.item and keeps .ms-card, #<pre>-card-<id>, .ms-card-t and data-mission', JSON.stringify(mc));

  // ------------------------------------------------------------------ 7. the guide strip: no idle line; 40 px and more; grows at 150 %
  // (s-kit: these pages empty their stage toolbar or have none, so the dock lends its button: to the toolbar end, made again, or
  // with no toolbar in the page (the mrphys overview) to the page head's eyebrow, else #<section>-missions-lent before the dock;
  // the missions stay in reach)
  for (const route of ['mrl', 'mrphys', 'shielding']) {
    await fresh(route, { wait: 900 });
    const idle = await J(`(() => { const docks = [...document.querySelectorAll('.ms-dock, .wb-guide')].filter(d => d.getClientRects().length && !d.hidden); const end = document.querySelector('[id$="-toolbar-end"]'), btn = document.querySelector('.ms-tool'), tb = document.querySelector('#view .wb-toolbar');
      return { shown: docks.map(d => d.id || d.className), btn: !!btn && !btn.hidden && btn.getClientRects().length ? btn.textContent.trim() : null, direct: !!btn && (tb ? !!end && btn.parentNode === end : (/-missions-lent$/.test(btn.parentNode.id) || !!btn.parentNode.closest('header .wb-eyebrow'))) }; })()`);
    ok(idle.shown.length === 0, route + ': no idle mission bar', JSON.stringify(idle));
    ok(idle.btn && /Missions\s*\d+\/\d+/.test(idle.btn) && idle.direct, route + ': "Missions n/m" is shown, a direct child of the toolbar end (with no toolbar in the page, of the page head\'s eyebrow or the holder before the dock)', JSON.stringify(idle));
  }
  await fresh('tank');
  const g1 = await J(`(async () => { ${R} const m = BL.missions.list().find(x => x.section === 'tank' && !x.auto); BL.missions.start(m.id, { go: false }); await new Promise(r => setTimeout(r, 400));
    const d = document.getElementById('tank-missions'), bar = d && d.querySelector('.ms-bar'); return { shown: !!d && !d.hidden, h: bar ? R(bar).h : 0, state: d && d.getAttribute('data-state'), mid: m.id }; })()`);
  ok(g1.shown && g1.h >= 40 && g1.state === 'active', 'a mission under way: the guide strip shows, at least 40 px tall, data-state active', JSON.stringify(g1));
  const g2 = await J(`(async () => { ${R} document.getElementById('tank-missions-toggle').focus(); document.getElementById('tank-missions-toggle').click(); await new Promise(r => setTimeout(r, 300));
    const toggle = document.getElementById('tank-missions-toggle'), body = document.getElementById('tank-missions-body'), bar = document.querySelector('#tank-missions .ms-bar');
    return { open: !body.hidden, exp: toggle.getAttribute('aria-expanded'), dlg: body.closest('dialog') ? 1 : 0, cw: body.classList.contains('casework'), under: R(body).t >= R(bar).b - 1 }; })()`);
  ok(g2.open && g2.exp === 'true' && !g2.dlg && g2.cw && g2.under, '"Whole step" opens a casework layer under the strip, not a dialog', JSON.stringify(g2));
  await press('Escape'); await s.wait(250);
  const g3 = await J(`(() => ({ hidden: document.getElementById('tank-missions-body').hidden, f: document.activeElement.id }))()`);
  ok(g3.hidden && g3.f === 'tank-missions-toggle', 'Escape closes the layer and the focus returns to its button', JSON.stringify(g3));
  await J(`(() => { BL.missions.step(BL.missions.active(), 0); return 1; })()`); await s.wait(300);
  ok((await J(LIVE)).length === 0, 'a mission step ticked: no live region but the announcer', JSON.stringify(await J(LIVE)));
  // done: the tick and stars; data-state done; a celebration only on a first completed run
  const g4 = await J(`(async () => { const id = BL.missions.active(); BL.missions.complete(id, { stars: 2 }); await new Promise(r => setTimeout(r, 400));
    const d = document.getElementById('tank-missions'); return { state: d.getAttribute('data-state'), tick: !!d.querySelector('.ms-done-tick'), stars: (document.getElementById('tank-missions-stars') || {}).getAttribute ? document.getElementById('tank-missions-stars').getAttribute('aria-label') : null, cel: !!document.querySelector('#tank-missions .ui-cel, #tank-missions-complete.ui-cel') }; })()`);
  ok(g4.state === 'done' && g4.tick && /2 of 3 stars/.test(g4.stars || '') && g4.cel, 'mission done: data-state done, the tick and the stars, celebrated on the first completed run', JSON.stringify(g4));
  // a replay that meets a better goal is celebrated; a replay that meets none is not (a key press arms the mission, as a person does)
  const arm = async () => { await s.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }); await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }); await s.wait(150); };
  const CEL = `!!document.querySelector('#tank-missions .ui-cel, #tank-missions-complete.ui-cel')`;
  const REPLAY = `(async () => { const m = BL.missions.list().find(x => x.section === 'tank' && !x.auto); BL.missions.stop(); await new Promise(r => setTimeout(r, 200)); BL.missions.start(m.id, { go: false }); await new Promise(r => setTimeout(r, 300)); return 1; })()`;
  const DONE3 = `(async () => { const ok = BL.missions.complete(BL.missions.active(), { stars: 3 }); await new Promise(r => setTimeout(r, 200)); return { ok, cel: ${CEL} }; })()`;
  await J(REPLAY); await arm(); const gb1 = await J(DONE3); await s.wait(1200);
  await J(REPLAY); await arm(); const gb2 = await J(DONE3);
  const g4b = { better: gb1.ok && gb1.cel, same: gb2.cel, done: [gb1.ok, gb2.ok] };
  ok(g4b.better && !g4b.same, 'a replay that meets a better goal is celebrated; a replay that meets no new goal is not', JSON.stringify(g4b));
  await J(`(() => { BL.missions.stop(); return 1; })()`);
  // the strip and its layer scroll under the sticky top bar
  const g7 = await J(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), m = BL.missions.list().filter(x => x.section === 'tank' && !x.auto)[1]; BL.missions.start(m.id, { go: false }); await w(400);
    document.getElementById('tank-missions-toggle').click(); await w(300); window.scrollTo(0, 200); await w(300); const top = document.querySelector('header.top').getBoundingClientRect(), hit = [];
    for (const x of [200, 600, 1000, 1300]) { const e = document.elementFromPoint(x, top.bottom - 4); hit.push(!!(e && e.closest('header.top'))); } document.getElementById('tank-missions-toggle').click(); BL.missions.stop(); window.scrollTo(0, 0); await w(200); return hit; })()`);
  ok(g7.every(Boolean), 'the mission strip and its Whole step layer scroll under the top bar, never over it', JSON.stringify(g7));
  // 150 % text: the strip grows (at 375 x 812, where its sentence takes a row of its own)
  const STRIP = `(async () => { ${R} const m = BL.missions.list().find(x => x.section === 'tank' && !x.auto); BL.missions.start(m.id, { go: false }); await new Promise(r => setTimeout(r, 400));
    const bar = document.querySelector('#tank-missions .ms-bar'), say = bar && bar.querySelector('.say'); const out = { h: bar ? R(bar).h : 0, cut: !!say && say.scrollHeight > say.clientHeight + 1 && !say.hasAttribute('data-v4-allow-clip'), text: document.documentElement.getAttribute('data-text') }; BL.missions.stop(); return out; })()`;
  await size(375, 812); await fresh('tank'); const g1s = await J(STRIP);
  await fresh('tank', { text: '150' });
  const g5 = await J(STRIP);
  ok(g1s.h >= 40 && g5.h > g1s.h && g5.text === '150' && !g5.cut, '375 x 812: at 150 % text the strip grows (' + g1s.h + ' px to ' + g5.h + ' px), nothing cut', JSON.stringify([g1s, g5]));
  await size(320, 256); await fresh('tank');
  const g8 = await J(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), m = BL.missions.list().find(x => x.section === 'tank' && !x.auto); BL.missions.start(m.id, { go: false }); await w(400);
    document.getElementById('tank-missions-toggle').click(); await w(300); const b = document.getElementById('tank-missions-body'); const out = { open: !b.hidden, pos: getComputedStyle(b).position }; BL.missions.stop(); return out; })()`);
  ok(g8.open && g8.pos === 'static', '320 x 256: Whole step opens in the page\'s flow (not fixed or pinned)', JSON.stringify(g8));
  await size(1440, 900); await fresh('tank');

  // ------------------------------------------------------------------ 8. ui.page and ui.guide
  const p1 = await J(`(() => { const P = BL.ui.page({ id: 'k2-page', section: 'tank', tabs: { items: [['a', 'One'], ['b', 'Two']], value: 'a' } }); document.getElementById('view').prepend(P.root);
    const hd = P.head; return { keys: Object.keys(P).sort().join(','), head: hd.className, h1: (hd.querySelector('h1') || {}).textContent, eyebrow: (hd.querySelector('.wb-eyebrow') || {}).textContent, glyph: !!hd.querySelector('.wb-glyph'), purpose: !!hd.querySelector('#k2-page-purpose'), tabsLast: hd.lastElementChild === P.tabs || hd.lastElementChild.contains(P.tabs), panel: P.panel.getAttribute('role') }; })()`);
  ok(p1.keys === 'body,head,panel,root,tabs' && /wb-head/.test(p1.head) && /pg-frame/.test(p1.head) && p1.h1 === 'Water tank' && !!p1.eyebrow && p1.glyph && p1.purpose && p1.tabsLast && p1.panel === 'tabpanel', 'ui.page: { root, head, body, tabs, panel }; the head is .wb-head.pg-frame with the eyebrow, h1 from BL.meta, glyph, purpose and the tabs last', JSON.stringify(p1));
  const gd = await J(`(async () => { ${R} let heard = 0; document.addEventListener('bl:guide', () => heard++, { once: true });
    BL.ui.guide.set({ lab: 'tank', title: 'Find the depth of the maximum', body: 'Run a depth scan. Read where the curve peaks.', n: 2, of: 5 }); await new Promise(r => setTimeout(r, 300));
    const g = document.getElementById('tank-guide'), bar = g && g.querySelector('.ms-bar'); const out = { heard, shown: !!g && !g.hidden, h: bar ? R(bar).h : 0, cur: !!BL.ui.guide.current(), at: g ? (g.querySelector('.at') || {}).textContent : '' };
    BL.ui.guide.clear(); await new Promise(r => setTimeout(r, 200)); out.after = g ? g.hidden : null; out.cur2 = BL.ui.guide.current(); return out; })()`);
  const gf = await J(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); window.__k2n = 0; BL.ui.guide.set({ lab: 'tank', title: 'Step', body: 'Text.', n: 1, of: 2, next: { label: 'Next', onClick: () => { window.__k2n++; } } }); await w(300);
    const b = document.getElementById('tank-guide-whole'); b.focus(); return 1; })()`);
  await press('Enter'); await s.wait(300);
  const gf2 = await J(`(async () => { const a = document.activeElement, b = document.getElementById('tank-guide-whole'), fwd = document.getElementById('tank-guide-step-next'); const out = { a: a.id, exp: b.getAttribute('aria-expanded'), fwd: !!fwd };
    if (fwd) { fwd.click(); await new Promise(r => setTimeout(r, 100)); } out.ran = window.__k2n; return out; })()`);
  ok(gf2.a === 'tank-guide-whole' && gf2.exp === 'true', 'the guide strip: Enter on Whole step opens the layer and the focus stays on the button', JSON.stringify(gf2));
  ok(gf2.fwd && gf2.ran === 1, 'the guide step\'s forward button is built from action (next is taken as its other name, onClick as run)', JSON.stringify(gf2));
  await J(`(() => { document.getElementById('tank-guide-whole').focus(); return 1; })()`); await press('Enter'); await s.wait(200);
  ok((await J(`document.activeElement.id`)) === 'tank-guide-whole', 'the guide strip: Enter again closes the layer and the focus stays on the button');
  await J(`(() => { BL.ui.guide.clear(); return 1; })()`); await s.wait(200);
  ok(gd.heard === 1 && gd.shown && gd.h >= 44 && gd.cur && /2 of 5/.test(gd.at) && gd.after === true && !gd.cur2, 'ui.guide.set shows the step in the lab\'s strip (one line, 44 px or more) and fires bl:guide; clear hides it', JSON.stringify(gd));
  ok(true, 'ui.item and ui.table: see sections 5 and 6');

  // ------------------------------------------------------------------ 9. one live region: 12 quick routes, a prediction, help, the importer
  const extra = [];
  for (const route of QUICK) { await fresh(route, { wait: 500 }); const l = await J(LIVE); if (l.length) extra.push(route + ': ' + l.join(' ')); const pl = await J(LIVE_PAGE); if (pl.length) pageNotes.push(route + ': ' + pl.join(' ')); }
  ok(extra.length === 0, 'twelve quick routes: no live region of the kit (or the shell) but #announcer and #cmdk-say', extra.join(' | '));
  if (pageNotes.length) console.log('note: live regions a page module makes itself (its owner\'s): ' + pageNotes.join(' | '));
  await fresh('tank');
  const pr = await J(`(async () => { const P = BL.ui.predict({ id: 'k2-pred', prompt: 'Depth of the maximum?', unit: 'cm', tolerance: 0.3 }); document.getElementById('view').prepend(P.el); P.lock(1.5); P.reveal(1.6); await new Promise(r => setTimeout(r, 200)); return 1; })()`);
  ok(pr === 1 && (await J(LIVE)).length === 0, 'after a prediction: no live region but the announcer', JSON.stringify(await J(LIVE)));
  const hp = await J(`(async () => { const b = document.getElementById('top-help'); if (b) b.click(); await new Promise(r => setTimeout(r, 300)); const it = document.querySelector('#help-menu [role="menuitem"]'); if (it) { it.click(); await new Promise(r => setTimeout(r, 400)); } return !!document.querySelector('dialog[open]'); })()`);
  ok((await J(LIVE)).length === 0, 'help opened' + (hp ? ' (a dialog)' : '') + ': no live region but the announcer', JSON.stringify(await J(LIVE)));
  await press('Escape'); await s.wait(200);
  const im = await J(`(async () => { const d = BL.importer.open({ accept: ['table'], title: 'Test' }); await new Promise(r => setTimeout(r, 200)); const u = document.getElementById('imp-use'); u.focus(); u.click(); await new Promise(r => setTimeout(r, 200));
    const out = { aria: u.getAttribute('aria-disabled'), dis: u.disabled, focus: document.activeElement === u, err: !document.getElementById('imp-error').hidden }; d.close(); return out; })()`);
  ok(im.aria === 'true' && !im.dis && im.focus && im.err, 'the importer: Use is aria-disabled (not disabled), pressing it keeps the focus and says why', JSON.stringify(im));
  ok((await J(LIVE)).length === 0, 'after the importer: no live region but the announcer', JSON.stringify(await J(LIVE)));

  // ------------------------------------------------------------------ 10. colour map choices: the default unchanged, even steps change the colour only
  const cm = await J(`(async () => { const html = document.documentElement, was = html.getAttribute('data-map'), U = BL.ui, lut = () => Array.from(U.colormap('dose').lut);
    html.removeAttribute('data-map'); const a = lut(); html.setAttribute('data-map', 'standard'); const a2 = lut();
    html.setAttribute('data-map', 'even'); const e = lut(), eSet = new Set(); for (let i = 0; i < 256; i++) eSet.add(e.slice(3 * i, 3 * i + 3).join(','));
    html.setAttribute('data-map', 'grey'); const g = lut(); let grey = true; for (let i = 0; i < 256; i++) if (g[3 * i] !== g[3 * i + 1] || g[3 * i] !== g[3 * i + 2]) grey = false;
    const L = []; for (let i = 0; i < 256; i += 32) L.push(U.lightness(g.slice(3 * i, 3 * i + 3)));
    if (was === null) html.removeAttribute('data-map'); else html.setAttribute('data-map', was);
    return { same: a.join() === a2.join(), differ: a.join() !== e.join(), steps: eSet.size, grey, mono: L.every((x, i) => i === 0 || x >= L[i - 1] - 1e-9), choices: U.colormap.choices().map(c => c[1]).join(',') }; })()`);
  ok(cm.same && cm.differ && cm.steps === 10 && cm.grey && cm.mono && cm.choices === 'Standard,Even steps,Grey', 'colour maps: Standard is the map as before, Even steps has ten colours, Grey is neutral and rises in lightness', JSON.stringify(cm));

  // ------------------------------------------------------------------ 11. the 3D canvas: role group, a name with its state, the keys, a state line; arrows still turn 5 degrees
  await fresh('machines-room', { wait: 1500 });
  await s.waitFor('BL.gl && BL.gl.views && BL.gl.views.length > 0', 20000).catch(() => { });
  const g0 = await J(`(async () => { const v = BL.gl.views[0]; if (!v) return { none: true }; const c = v.canvas || v.el.querySelector('canvas'); c.focus(); await new Promise(r => setTimeout(r, 400));
    const ids = (c.getAttribute('aria-describedby') || '').split(' ').filter(Boolean); return { role: c.getAttribute('role'), label: c.getAttribute('aria-label'), rd: c.getAttribute('aria-roledescription'), desc: ids.map(i => (document.getElementById(i) || {}).textContent || '').join(' | '), yaw: v.cam.yaw, live: c.closest('[aria-live]') ? 1 : 0 }; })()`);
  ok(g0.role === 'group' && /Turned -?\d+ degrees, tilted -?\d+ degrees/.test(g0.label || '') && g0.rd === '3D view' && !g0.live, '3D canvas: role group (a 3D view), its name carries the state of the view', JSON.stringify(g0));
  ok(/arrows/.test(g0.desc) && /Shift/.test(g0.desc) && /plus and minus/.test(g0.desc) && /\b0\b/.test(g0.desc) && !/Turned/.test(g0.desc), '3D canvas: described by the keys (arrows, Shift arrows, plus, minus, 0); the state is in its name only, not said twice', g0.desc);
  await press('ArrowLeft'); await s.wait(500);
  const g6 = await J(`(() => { const v = BL.gl.views[0], c = v.canvas || v.el.querySelector('canvas'); return { yaw: v.cam.yaw, label: c.getAttribute('aria-label') }; })()`);
  const dy = Math.abs(((g6.yaw - g0.yaw) % 360 + 540) % 360 - 180);
  ok(Math.abs(dy - 5) < 0.6, 'an arrow key still turns the view by 5 degrees', JSON.stringify({ before: g0.yaw, after: g6.yaw }));
  ok(g6.label !== g0.label, 'the canvas name follows the view after a key', JSON.stringify([g0.label, g6.label]));
  const g9 = await J(`(async () => { const v = BL.gl.views[0], c = v.canvas || v.el.querySelector('canvas'), was = c.getAttribute('aria-label'); v.setCamera({ yaw: v.cam.yaw + 40 }, false); await new Promise(r => setTimeout(r, 500)); return { was, now: c.getAttribute('aria-label') }; })()`);
  ok(g9.now !== g9.was && /Turned/.test(g9.now || ''), 'the canvas name follows a preset view (setCamera) too', JSON.stringify(g9));
  ok(s.errors().length === 0, 'no console error during the kit checks', JSON.stringify(s.errors().slice(0, 3)));
} catch (e) {
  ok(false, 'the kit checks ran to the end', e && e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : String(e));
} finally {
  await s.close();
}
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
