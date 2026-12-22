// The command palette of version 4 (package b1-palette: src/mods/search.js and src/styles/75-palette.css).
//   node tools/t_v4_palette.mjs [--page <built page>]        (about 40 s; the real-browser part is skipped with a note without Edge or Chrome)
//   1. the stand-in (tools/dom.mjs): the 15 queries of the navigation audit (the first row is the one a trainee means), the six
//      command words (an action first, and Enter runs it), rows that open exactly what they show (a question, the passage of a
//      lesson, a set-up), three rows of one lesson merged into one, the empty box (four starts for a newcomer; Continue, Pinned and
//      Recent after activity), the count said once for each settled query, the scope chips and their first characters, no Alt with
//      a digit, the index not more than 15 % larger than in 3.0.2 (544 KB), and the #search page still opening.
//   2. a real browser (the built page ../beamline-lab.html): the secondary text of the selected row at 4.5:1 or more in dark and
//      light, the focus ring on the box, Escape closing the palette and nothing under it, any route change closing it, Ctrl+K
//      opening it over another dialog, rows of at least 44 px and nothing cut at 375 x 812 and 320 x 640, chips that wrap, and the
//      preview pane (at the medium tier and up, inside the dialog, not in the page below it).
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const argv = process.argv.slice(2), pageArg = argv.indexOf('--page') >= 0 ? argv[argv.indexOf('--page') + 1] : '';
const page = pageArg || join(lab, 'beamline-lab.html');

// ------------------------------------------------------------------ the real browser first (dom.mjs replaces globals it needs)
let realBrowser = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) realBrowser = b; } catch (e) { /* no browser module */ }
if (!realBrowser || (!pageArg && !existsSync(page))) console.log('note: no Edge or Chrome (or no built page), so the checks in a real browser are skipped');
else {
  const s = await realBrowser.launch({ width: 1440, height: 900, dpr: 1 });
  const press = async (k, mods = 0) => {
    const named = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'] };
    const nm = named[k], vk = nm ? nm[0] : k.toUpperCase().charCodeAt(0), code = nm ? nm[1] : (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase());
    const text = k.length === 1 && !(mods & 2) && !(mods & 1) ? k : undefined;
    await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods, text: text });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods });
    await s.wait(150);
  };
  const size = async (w, h) => { await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await s.wait(250); };
  const lum = c2 => { const m2 = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c2 || ''); if (!m2) return null; const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m2[1]) + 0.7152 * f(+m2[2]) + 0.0722 * f(+m2[3]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return x === null || y === null ? 0 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const NEW = "BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true);";
  try {
    await s.open(page, 'home'); await s.waitFor('!!document.querySelector("#view") && !!window.BL', 20000);
    await s.eval(NEW); await s.eval('location.reload()'); await s.waitFor('!!window.BL && !!BL.ui && !!BL.ui.palette', 20000); await s.wait(500);
    // the box: the focus ring, Escape, a route change
    await s.eval(`document.body.focus(); BL.ui.palette.open('pdd')`); await s.wait(500);
    const fr = JSON.parse(await s.eval(`(() => { const i = document.getElementById('cmdk-input'), w = i.closest('.cmdk-search'), cs = getComputedStyle(w); return JSON.stringify({ focus: document.activeElement === i, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), want: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--focus-w')) || 2, rows: document.querySelectorAll('#cmdk [role=option]').length }); })()`));
    ok(fr.focus && fr.style === 'solid' && fr.width === fr.want && fr.rows > 3, 'the box has the focus and shows the focus ring (an outline round the box, as wide as --focus-w)', JSON.stringify(fr));
    await s.eval(`BL.ui.keys.open && 0; (() => { const b = document.createElement('dialog'); b.id = 'pal-under'; b.innerHTML = '<button id="pal-under-b">x</button>'; document.body.appendChild(b); b.showModal(); })()`);
    await s.eval(`BL.ui.palette.close(); BL.ui.palette.open('tank')`); await s.wait(300);
    await press('Escape'); await s.wait(200);
    const es = JSON.parse(await s.eval(`JSON.stringify({ pal: BL.ui.palette.isOpen(), under: document.getElementById('pal-under').open })`));
    ok(!es.pal && es.under, 'Escape closes the palette and nothing under it (a dialog beneath stays open)', JSON.stringify(es));
    await s.eval(`document.getElementById('pal-under').close(); document.getElementById('pal-under').remove()`);
    // Ctrl+K inside another open dialog (the missions sheet): the palette opens over it. This is the one shortcut registry's job (ui.js,
    // the kit-search entry with inDialog: true; item O). Until that entry is changed (the needs list of this package) the lines are
    // reported as a note, and they are strict from the day the entry carries the flag.
    const kitSearchOpen = /id: 'kit-search'[^\n]*inDialog: true/.test(readFileSync(join(lab, 'src/ui.js'), 'utf8'));
    if (!kitSearchOpen) console.log('note: Ctrl+K over another dialog waits for b1-workbench (ui.js kit-search needs inDialog: true); not checked yet');
    if (kitSearchOpen) {
    await s.eval(`(() => { const b = document.createElement('dialog'); b.id = 'pal-under'; b.innerHTML = '<button id="pal-under-b">x</button>'; document.body.appendChild(b); b.showModal(); document.getElementById('pal-under-b').focus(); })()`);
    await press('k', 2); await s.wait(300);
    const ck = JSON.parse(await s.eval(`JSON.stringify({ pal: BL.ui.palette.isOpen(), inp: document.activeElement && document.activeElement.id })`));
    ok(ck.pal && ck.inp === 'cmdk-input', 'Ctrl+K opens the palette over another open dialog', JSON.stringify(ck));
    await press('k', 2); await s.wait(200);
    const ck2 = JSON.parse(await s.eval(`JSON.stringify({ pal: BL.ui.palette.isOpen(), under: document.getElementById('pal-under').open })`));
    ok(!ck2.pal && ck2.under, 'Ctrl+K again closes the palette and leaves the dialog beneath', JSON.stringify(ck2));
    await s.eval(`document.getElementById('pal-under').close(); document.getElementById('pal-under').remove()`);
    }
    // Tab walks from the box through the five chips, each with a visible ring, and no further than the dialog's own controls
    await s.eval(`BL.ui.palette.open('pdd')`); await s.wait(300);
    const walk = [];
    for (let i = 0; i < 5; i++) { await press('Tab'); walk.push(JSON.parse(await s.eval(`(() => { const a = document.activeElement, cs = getComputedStyle(a); return JSON.stringify({ id: a.id, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, inDlg: !!a.closest('dialog#cmdk') }); })()`))); }
    ok(walk.map(w => w.id).join() === 'cmdk-scope-all,cmdk-scope-actions,cmdk-scope-setups,cmdk-scope-lessons,cmdk-scope-questions' && walk.every(w => w.ring && w.inDlg), 'Tab goes from the box through the five chips, each with a visible focus ring', JSON.stringify(walk));
    await s.eval(`BL.ui.palette.close()`);
    await s.eval(`BL.ui.palette.open('pdd')`); await s.wait(300);
    await s.eval(`location.hash = '#qa'`); await s.wait(500);
    ok(!JSON.parse(await s.eval(`JSON.stringify(BL.ui.palette.isOpen())`)), 'the palette closes on any route change');
    // no Alt with a digit
    await s.eval(`BL.ui.palette.open('')`); await s.wait(200);
    const before = await s.eval(`location.hash`);
    await press('1', 1); await press('2', 1); await s.wait(200);
    ok((await s.eval(`location.hash`)) === before && JSON.parse(await s.eval(`JSON.stringify(BL.ui.palette.isOpen())`)), 'Alt with a digit does nothing in the palette');
    await s.eval(`BL.ui.palette.close()`);
    // contrast of the selected row's secondary text, dark and light
    for (const theme of ['dark', 'light']) {
      await s.setTheme(theme); await s.eval(`BL.ui.palette.open('water tank')`); await s.wait(400);
      const c = JSON.parse(await s.eval(`(() => { const r = document.querySelector('#cmdk [aria-selected="true"]'), bg = getComputedStyle(r).backgroundColor, out = {}; for (const k of ['cmdk-sub', 'cmdk-end', 'cmdk-title']) { const e = r.querySelector('.' + k); out[k] = e ? getComputedStyle(e).color : ''; } out.bg = bg; const row2 = Array.from(document.querySelectorAll('#cmdk [role=option]')).find(x => x.getAttribute('aria-selected') !== 'true'); out.sub2 = row2 ? getComputedStyle(row2.querySelector('.cmdk-sub')).color : ''; out.bg2 = row2 ? getComputedStyle(document.querySelector('#cmdk .cmdk-list')).backgroundColor : ''; out.raised = getComputedStyle(document.querySelector('dialog#cmdk')).backgroundColor; return JSON.stringify(out); })()`));
      const rs = ratio(c['cmdk-sub'], c.bg), re = ratio(c['cmdk-end'], c.bg), rt = ratio(c['cmdk-title'], c.bg), r2 = ratio(c.sub2, c.raised);
      ok(rs >= 4.5 && re >= 4.5 && rt >= 4.5 && r2 >= 4.5, 'the selected row\'s secondary text and the other rows\' are at least 4.5:1 in ' + theme + ' (' + rs.toFixed(2) + ', end ' + re.toFixed(2) + ', title ' + rt.toFixed(2) + ', other rows ' + r2.toFixed(2) + ')', JSON.stringify(c));
      await s.eval(`BL.ui.palette.close()`);
    }
    // the preview pane: from the medium tier, inside the dialog, not in the page below it; absent on a phone
    await s.eval(`BL.ui.palette.open('water tank')`); await s.wait(400);
    const pv = JSON.parse(await s.eval(`(() => { const p = document.getElementById('cmdk-preview'), r = p && p.getBoundingClientRect(); return JSON.stringify({ there: !!p, inDlg: !!(p && p.closest('dialog#cmdk')), inView: !!(p && p.closest('#view')), shown: !!(p && !p.hidden && r.width > 100), text: p ? p.textContent.slice(0, 80) : '' }); })()`));
    ok(pv.there && pv.inDlg && !pv.inView && pv.shown && /Water tank/.test(pv.text), 'the preview pane shows the row in focus, inside the dialog and not in the page below it', JSON.stringify(pv));
    await press('ArrowDown'); await s.wait(200);
    const pv2 = JSON.parse(await s.eval(`JSON.stringify({ t: document.getElementById('cmdk-preview').textContent.slice(0, 60), a: document.querySelector('#cmdk [aria-selected="true"] .cmdk-title').textContent })`));
    ok(pv2.t.indexOf(pv2.a) >= 0, 'the preview follows the active row (its title is the active row\'s title)', JSON.stringify(pv2));
    await s.eval(`BL.ui.palette.close()`);
    // a phone: rows of at least 44 px, nothing cut, chips wrapped inside the dialog, no preview
    for (const [w, h] of [[375, 812], [320, 640]]) {
      await size(w, h);
      for (const q of ['pdd', 'gamma index', '']) {
        await s.eval(`BL.ui.palette.open(${JSON.stringify(q)})`); await s.wait(500);
        const m = JSON.parse(await s.eval(`(() => { const d = document.getElementById('cmdk').getBoundingClientRect(), list = document.getElementById('cmdk-list'), rows = Array.from(list.querySelectorAll('[role=option]')), out = { ph: document.getElementById('cmdk-input').placeholder, rows: rows.length, minH: 999, over: 0, cut: 0, chips: 0, chipOut: 0, pane: !!(document.getElementById('cmdk-preview') && !document.getElementById('cmdk-preview').hidden), docW: document.documentElement.scrollWidth, vw: window.innerWidth, listW: list.scrollWidth - list.clientWidth, dlgIn: d.left >= -0.5 && d.right <= window.innerWidth + 0.5 };
          for (const r of rows) { const b = r.getBoundingClientRect(); out.minH = Math.min(out.minH, b.height); for (const el of r.querySelectorAll('.cmdk-title, .cmdk-sub, .cmdk-snip, .cmdk-end')) if (el.scrollWidth > el.clientWidth + 1) out.cut++; if (b.right > d.right + 0.5 || b.left < d.left - 0.5) out.over++; }
          for (const c of document.querySelectorAll('.cmdk-chip')) { const b = c.getBoundingClientRect(); out.chips++; if (b.right > d.right + 0.5 || b.left < d.left - 0.5 || c.scrollWidth > c.clientWidth + 1) out.chipOut++; }
          return JSON.stringify(out); })()`));
        ok(m.minH >= 44 && m.over === 0 && m.cut === 0 && m.listW <= 1 && m.dlgIn && m.chips === 5 && m.chipOut === 0 && !m.pane && m.ph === 'Search or jump to' && (q === '' || m.rows > 0), 'at ' + w + ' x ' + h + ' ("' + q + '"): the hint is the short one, rows at least 44 px, nothing cut, the chips inside the dialog, no preview pane', JSON.stringify(m));
        await s.eval(`BL.ui.palette.close()`);
      }
    }
    // 400 % zoom (a 320 x 256 window): the whole dialog scrolls, a row reached by the arrows lies wholly inside the dialog, and below the box
    await size(320, 256);
    for (const q of ['pdd', '']) {
      await s.eval(`BL.ui.palette.open(${JSON.stringify(q)})`); await s.wait(500);
      await press('ArrowDown'); await press('ArrowDown'); await s.wait(300);
      const z = JSON.parse(await s.eval(`(() => { const d = document.getElementById('cmdk'), dr = d.getBoundingClientRect(), r = document.querySelector('#cmdk [aria-selected="true"]'), rr = r && r.getBoundingClientRect(), box = document.querySelector('.cmdk-search').getBoundingClientRect(), list = document.getElementById('cmdk-list').getBoundingClientRect(); return JSON.stringify({ rows: document.querySelectorAll('#cmdk [role=option]').length, dlgH: Math.round(dr.height), vh: window.innerHeight, rowIn: !!rr && rr.top >= dr.top - 0.5 && rr.bottom <= dr.bottom + 0.5, rowSeen: !!rr && rr.top >= 0 && rr.bottom <= window.innerHeight + 0.5, rowH: rr ? Math.round(rr.height) : 0, belowBox: !!rr && rr.top >= box.bottom - 0.5, listH: Math.round(list.height), scrolls: d.scrollHeight > d.clientHeight }); })()`));
      ok(z.rows > 2 && z.rowIn && z.rowSeen && z.belowBox && z.rowH >= 44 && z.dlgH <= z.vh, 'at 320 x 256 ("' + q + '"): a row reached by the arrows is whole, inside the dialog and in the window, below the box', JSON.stringify(z));
      await s.eval(`BL.ui.palette.close()`);
    }
    await size(375, 812);
    // forced colours: a matched word has its own ground and ink, and the selected row's second line is HighlightText on Highlight
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await s.wait(300);
    await s.eval(`BL.ui.palette.open('water tank')`); await s.wait(500);
    const fc = JSON.parse(await s.eval(`(() => { const sel = document.querySelector('#cmdk [aria-selected="true"]'), mk = document.querySelector('#cmdk .cmdk-title mark'), cs = e => getComputedStyle(e), sub = sel.querySelector('.cmdk-sub'); return JSON.stringify({ sel: cs(sel).backgroundColor, subc: sub ? cs(sub).color : '', endc: cs(sel.querySelector('.cmdk-open')).color, mark: mk ? [cs(mk).color, cs(mk).backgroundColor] : null }); })()`));
    ok(!!fc.mark && ratio(fc.mark[0], fc.mark[1]) >= 4.5 && ratio(fc.subc, fc.sel) >= 4.5 && ratio(fc.endc, fc.sel) >= 4.5, 'in forced colours a matched word and the selected row\'s second line and Enter hint read at 4.5:1 or more', JSON.stringify(fc));
    await s.eval(`BL.ui.palette.close()`); await s.wait(200);
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'none' }] }); await s.wait(200);
    // 150 % text at 375 wide: still nothing cut
    await size(375, 812); await s.eval(`document.documentElement.setAttribute('data-text', '150')`); await s.wait(250);
    await s.eval(`BL.ui.palette.open('gamma index')`); await s.wait(500);
    const t15 = JSON.parse(await s.eval(`(() => { const d = document.getElementById('cmdk').getBoundingClientRect(), rows = Array.from(document.querySelectorAll('#cmdk [role=option]')); let cut = 0, over = 0; for (const r of rows) { const b = r.getBoundingClientRect(); if (b.right > d.right + 0.5) over++; for (const el of r.querySelectorAll('.cmdk-title, .cmdk-sub, .cmdk-snip, .cmdk-end')) if (el.scrollWidth > el.clientWidth + 1) cut++; } const chipOut = Array.from(document.querySelectorAll('.cmdk-chip')).filter(c => c.getBoundingClientRect().right > d.right + 0.5).length; return JSON.stringify({ ph: document.getElementById('cmdk-input').placeholder, rows: rows.length, cut: cut, over: over, chipOut: chipOut }); })()`));
    ok(t15.ph === 'Search' && t15.rows > 0 && t15.cut === 0 && t15.over === 0 && t15.chipOut === 0, 'at 150 % text and 375 wide nothing is cut', JSON.stringify(t15));
    await s.eval(`BL.ui.palette.close(); document.documentElement.removeAttribute('data-text')`);
    await s.send('Emulation.clearDeviceMetricsOverride'); await s.wait(200);
    // a lesson row opens the lesson at the passage and marks it
    await s.eval(`BL.addModule({ id: 'palmod', area: 'qa', title: 'Palette module', topics: ['palmod'], lesson: [['First part', 'Nothing here about it.'], ['Second part', 'The qzxwv effect appears here once and clearly in the second passage.'], ['Third', 'x']], facts: ['a fact'], refs: [] }); BL.search.rebuild(); BL.ui.palette.open('qzxwv')`); await s.wait(500);
    const lr = JSON.parse(await s.eval(`JSON.stringify(BL.ui.palette.state.shown.filter(r => r.kind === 'Lesson').map(r => [r.route, r.sec, r.title]).slice(0, 3))`));
    ok(lr.length === 1 && lr[0][0] === 'module-palmod' && lr[0][1] === 1, 'a passage row for the added lesson is found in the page', JSON.stringify(lr));
    if (lr.length && lr[0][1] >= 0) {
      const idx = await s.eval(`BL.ui.palette.state.shown.findIndex(r => r.kind === 'Lesson' && r.sec >= 0)`);
      await s.eval(`BL.ui.palette.state.active = ${idx}; document.getElementById('cmdk-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
      await s.waitFor(`!!document.querySelector('.search-hit')`, 6000).catch(() => {}); await s.wait(300);
      const ps = JSON.parse(await s.eval(`(() => { const e = document.querySelector('.search-hit'), r = e && e.getBoundingClientRect(); return JSON.stringify({ there: !!e, id: e && e.id, top: r && Math.round(r.top), inView: !!r && r.top < window.innerHeight && r.bottom > 0, mark: !!(e && e.querySelector('mark')), tag: !!(e && e.querySelector('.search-hit-tag')), hash: location.hash }); })()`));
      ok(ps.there && /^syl-sec-\d+$/.test(ps.id || '') && ps.inView && ps.mark && ps.tag, 'a lesson row opens the lesson scrolled to the passage, which is marked', JSON.stringify(ps));
    }
    // the opened passage in forced colours: the matched words keep a ground and an ink of their own
    if (lr.length && lr[0][1] >= 0) {
      await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await s.wait(300);
      const pm = JSON.parse(await s.eval(`(() => { const m = document.querySelector('.search-hit mark.search-mark'), cs = getComputedStyle; return JSON.stringify(m ? [cs(m).color, cs(m).backgroundColor] : null); })()`));
      ok(!!pm && ratio(pm[0], pm[1]) >= 4.5, 'in forced colours the words marked in the opened passage read at 4.5:1 or more', JSON.stringify(pm));
      await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'none' }] }); await s.wait(200);
    }
    // a short word ("up") is marked as a whole word only: in "build-up" and "builds up", not inside "upstream"
    {
      await s.eval(`BL.addModule({ id: 'palmod2', area: 'qa', title: 'Palette module two', topics: ['palmod2'], lesson: [['Only part', 'The zqvwx build-up region lies upstream of the filter, and the beam builds up there.']], facts: ['a fact'], refs: [] }); BL.search.rebuild(); BL.ui.palette.open('zqvwx')`); await s.wait(500);
      const ix = await s.eval(`BL.ui.palette.state.shown.findIndex(r => r.route === 'module-palmod2')`);
      let ms = [];
      if (ix >= 0) {
        await s.eval(`BL.ui.palette.state.shown[${ix}].words = ['up', 'zqvwx']; BL.ui.palette.state.active = ${ix}; document.getElementById('cmdk-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
        await s.waitFor(`!!document.querySelector('.search-hit')`, 6000).catch(() => {}); await s.wait(300);
        ms = JSON.parse(await s.eval(`JSON.stringify(Array.from(document.querySelectorAll('.search-hit mark.search-mark')).map(m => m.textContent))`));
      }
      ok(ix >= 0 && ms.filter(t => t.toLowerCase() === 'up').length === 2 && ms.indexOf('zqvwx') >= 0 && ms.length === 3, 'a short word is marked in "build-up" and "builds up" but not inside "upstream" (' + ms.join(', ') + ')');
    }
    // a question row opens its own question even where two stems begin alike (the first 60 characters)
    {
      const stemOf = "(id => { const q = BL.BANK.find(x => x && x.id === id); return q ? String(q.q).replace(/<[^>]*>/g, '').replace(/\\s+/g, '') : ''; })";
      const pairs = JSON.parse(await s.eval(`(() => { const by = {}; for (const q of BL.BANK) { if (!q || !q.id) continue; const k = String(q.q).replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, 60); (by[k] = by[k] || []).push(q.id); } return JSON.stringify(Object.values(by).filter(a => a.length > 1)); })()`));
      const bad = [];
      for (const grp of pairs) for (const id of grp) {
        await s.eval(`BL.go(${JSON.stringify('questions-' + id)})`); await s.wait(400);
        const r = JSON.parse(await s.eval(`(() => { const t = (document.getElementById('view') || document.body).textContent.replace(/\\s+/g, ''), stem = ${stemOf}(${JSON.stringify(id)}); return JSON.stringify({ one: /Question1of1/.test(t), has: !!stem && t.indexOf(stem.slice(0, 120)) >= 0 }); })()`));
        if (!r.one || !r.has) bad.push(id);
      }
      ok(pairs.length > 0 && bad.length === 0, 'the ' + pairs.reduce((n, g) => n + g.length, 0) + ' questions whose stems share their first 60 characters each open their own question', bad.join(', '));
    }
    ok(s.errors().length === 0, 'no console errors', JSON.stringify(s.errors().slice(0, 3)));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ the stand-in
const { boot } = await import('./dom.mjs');
const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + e.error.message)); process.exit(1); }
const BL = app.BL, U = BL.ui, doc = app.document, P = U.palette;
const rows = () => Array.from(P.state.list.querySelectorAll('[role="option"]'));
const key = (sel, k, init) => app.fire(sel, 'keydown', Object.assign({ key: k }, init));
const type = async q => { P.open(''); app.input('#cmdk-input', q); return rows(); };
const first = async q => { const r = await type(q); return r.length ? { route: r[0].getAttribute('data-route'), kind: r[0].getAttribute('data-kind'), title: r[0].querySelector('.cmdk-title').textContent, n: r.length } : null; };
BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true);

// ---- the 15 queries of the navigation audit: the first row is the section a trainee means
{
  const want = [['pdd', ['tank']], ['tg-51', ['dosimetry']], ['hvl', ['kv', 'xray']], ['mlc', ['mlc']], ['t1', ['mrphys']], ['shielding', ['shielding']], ['brachy source', ['brachy']],
    ['gamma', ['qa']], ['tmr', ['tank']], ['bragg peak', ['particles']], ['winston lutz', ['qa']], ['half value layer', ['kv', 'xray']], ['inverse square', ['hpfield']], ['isodose', ['tps']], ['quiz', ['questions']]];
  let right = 0; const wrong = [];
  for (const [q, ok1] of want) { const f = await first(q); if (f && ok1.indexOf(f.route) >= 0) right++; else wrong.push(q + ' -> ' + (f ? f.route + ' (' + f.kind + ')' : 'nothing')); }
  ok(right >= 14, 'the 15 queries of the audit: the first row is right for at least 14 (' + right + ' of 15' + (wrong.length ? '; wrong: ' + wrong.join('; ') : '') + ')');
  for (const q of ['half value layer', 'inverse square', 'isodose', 'quiz']) {
    const f = await first(q), want1 = want.find(w => w[0] === q)[1];
    ok(!!f && want1.indexOf(f.route) >= 0, '"' + q + '" lists the section a trainee means first (' + (f ? f.route : 'nothing') + ')');
  }
  P.close();
}
// ---- the six command words
{
  const words = [['theme', null], ['dark mode', null], ['shortcuts', null], ['export', 'about-progress'], ['help', null], ['pathway', 'role']];
  for (const [w, hash] of words) {
    const f = await first(w);
    ok(!!f && f.kind === 'Action', '"' + w + '" returns an action as the first row (' + (f ? f.kind + ': ' + f.title : 'nothing') + ')');
  }
  // Enter runs the action: the route actions go to their page, the theme action sets the theme, the shortcuts action opens the key list
  P.open(''); app.input('#cmdk-input', 'export'); key('#cmdk-input', 'Enter');
  ok(!P.isOpen() && app.window.location.hash === '#about-progress', 'Enter on "export" runs it: the progress-file page opens and the palette closes (' + app.window.location.hash + ')');
  P.open(''); app.input('#cmdk-input', 'pathway'); key('#cmdk-input', 'Enter');
  ok(!P.isOpen() && app.window.location.hash === '#role', 'Enter on "pathway" runs it (' + app.window.location.hash + ')');
  BL.store.set('theme', 'auto'); P.open(''); app.input('#cmdk-input', 'dark mode'); const dk = rows()[0].querySelector('.cmdk-title').textContent; key('#cmdk-input', 'Enter');
  ok(!P.isOpen() && /dark/i.test(dk) && (BL.store.get('theme', 'auto') === 'dark' || doc.documentElement.getAttribute('data-theme') === 'dark'), 'Enter on "dark mode" sets the dark theme (' + dk + '; ' + BL.store.get('theme', 'auto') + ')');
  let keysOpened = 0; const kOpen = U.keys.open; U.keys.open = () => { keysOpened++; };
  P.open(''); app.input('#cmdk-input', 'shortcuts'); key('#cmdk-input', 'Enter'); U.keys.open = kOpen;
  ok(!P.isOpen() && keysOpened === 1, 'Enter on "shortcuts" opens the key list once');
  let toured = 0; const tStart = U.tour && U.tour.start; if (U.tour) U.tour.start = () => { toured++; };
  P.open(''); app.input('#cmdk-input', 'help');
  const helpTitle = rows()[0].querySelector('.cmdk-title').textContent; let helpRan = 0;
  U.keys.open = () => { helpRan++; };
  key('#cmdk-input', 'Enter'); U.keys.open = kOpen; if (U.tour) U.tour.start = tStart;
  ok(!P.isOpen() && (toured + helpRan) === 1, 'Enter on "help" runs the first action once (' + helpTitle + ')');
  // a source and an action registered through the public calls come back as rows
  let ran = 0; const rmA = P.addAction({ id: 'pal-zzz', label: 'Zzzqqq action', words: 'zzzqqq', run: () => { ran++; } }), rmS = P.addSource(() => [{ kind: 'Page', title: 'Zzzqqq page', sub: 'Test', route: 'about' }]);
  const zr = await type('zzzqqq');
  ok(typeof rmA === 'function' && typeof rmS === 'function' && zr.length === 2 && zr[0].getAttribute('data-kind') === 'Action' && zr[1].getAttribute('data-kind') === 'Page', 'addAction and addSource each return remove() and their rows come back (action first)');
  key('#cmdk-input', 'Enter'); ok(ran === 1 && !P.isOpen(), 'an action row runs on Enter');
  rmA(); rmS(); ok((await type('zzzqqq')).length === 0, 'remove() takes the rows away'); P.close();
}
// ---- rows open exactly what they show
{
  // a set-up row opens that set-up
  const r = await type('6 MV depth dose'); const su = r.find(x => x.getAttribute('data-kind') === 'Set-up');
  ok(!!su, 'a set-up row comes back for "6 MV depth dose"');
  const suRoute = su.getAttribute('data-route'); P.state.active = r.indexOf(su); key('#cmdk-input', 'Enter');
  ok(app.window.location.hash === '#' + suRoute && /^[a-z]+-[a-z0-9-]+$/.test(suRoute), 'a set-up row opens that set-up (' + app.window.location.hash + ')');
  // a practice mode by its words: "quick ten" starts the ten
  P.open(''); app.input('#cmdk-input', 'quick ten'); key('#cmdk-input', 'Enter'); await app.sleep(100);
  ok(app.window.location.hash === '#questions-ten' && /Question 1 of 10/.test((app.$('#view') || {}).textContent || ''), 'the quick ten starts from the palette: the first of ten questions is on the page (' + app.window.location.hash + ')');
  // a question row opens that question: the route is the question's own id
  const qq = BL.BANK.find(q => q && q.id && q.kind !== 'sa' && q.kind !== 'wp' && Array.isArray(q.o) && q.q.length > 60 && !/[0-9]{3}/.test(q.q));
  const stem = qq.q.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').split(' ').slice(0, 8).join(' ');
  const qr = await type(stem); const qrow = qr.find(x => x.getAttribute('data-kind') === 'Question' && x.getAttribute('data-route') === 'questions-' + qq.id);
  ok(!!qrow, 'a question row carries the question\'s own route (questions-' + qq.id + ')');
  if (qrow) {
    P.state.active = qr.indexOf(qrow); key('#cmdk-input', 'Enter'); await app.sleep(150);
    const shownQ = (app.$('#view') || {}).textContent || '';
    ok(app.window.location.hash === '#questions-' + qq.id && shownQ.replace(/\s+/g, ' ').indexOf(qq.q.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)) >= 0, 'a question row opens that question: its stem is on the page (' + app.window.location.hash + ')');
  }
}
// ---- the empty box
{
  BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true);
  app.visit('home'); P.open('');
  const r0 = rows();
  ok(r0.length === 4 && /Start here/.test(P.state.list.textContent) && r0.every(x => x.getAttribute('data-route')), 'an empty palette for a newcomer offers four suggested starts (' + r0.map(x => x.getAttribute('data-route')).join(', ') + ')');
  ok(r0.some(x => /^module-/.test(x.getAttribute('data-route'))) && r0.some(x => x.getAttribute('data-route') === 'questions-ten'), 'the starts include a first lesson and the quick ten');
  P.close();
  BL.store.set('visits', [{ r: 'chamber', t: Date.now() - 3 * 3600000, d: 60000 }, { r: 'tank-pdd6', t: Date.now() - 4 * 3600000, d: 60000 }, { r: 'module-photonbeams', t: Date.now() - 5 * 3600000, d: 60000 }]); BL.store.set('pins', ['tank', 'mu']);
  P.open('');
  const heads = Array.from(P.state.list.querySelectorAll('.cmdk-h')).map(x => x.firstChild.textContent), r1 = rows().map(x => x.getAttribute('data-route'));
  ok(heads.join(',').indexOf('Continue') === 0 && heads.indexOf('Pinned') > 0 && heads.indexOf('Recent') > 0, 'after activity the box shows Continue, Pinned and Recent (' + heads.join(', ') + ')');
  ok(r1[0] === BL.resume().r && r1.indexOf('tank') > 0 && r1.indexOf('mu') > 0 && r1.indexOf('module-photonbeams') > 0, 'Continue is BL.resume(), Pinned are BL.pins and Recent are BL.visits (' + r1.join(', ') + ')');
  P.close();
}
// ---- a lesson row opens the lesson at the passage
{
  // a lesson row: the passage is scrolled to and marked; three rows of one lesson are one row
  const word = 'qzxwv';
  BL.addModule({ id: 'palmod', area: 'qa', title: 'Palette module', topics: ['palmod'], lesson: [['First part', 'Nothing here about it.'], ['Second part', 'The ' + word + ' effect appears here once and clearly in the second passage.'], ['Third part', 'And the ' + word + ' effect returns in the third passage with a second ' + word + ' mention.'], ['Fourth', 'Also ' + word + ' here.']], facts: ['a fact'], refs: [] });
  BL.search.rebuild();
  const lr = await type(word), lessons = lr.filter(x => x.getAttribute('data-route') === 'module-palmod');
  ok(lessons.length === 1, 'three passages of one lesson that match are one row (' + lessons.length + ' row for module-palmod)');
  const lrow = lessons[0], st = P.state.shown[lr.indexOf(lrow)];
  ok(!!lrow && st.sec >= 1 && /more match/.test(st.sub) && !!lrow.querySelector('.cmdk-snip mark'), 'the merged row says it has more matches and shows the passage with the word marked (' + (st && st.sub) + ')');
  P.state.active = lr.indexOf(lrow); key('#cmdk-input', 'Enter'); await app.sleep(400);
  const hit = app.$('.search-hit');
  ok(app.window.location.hash === '#module-palmod' && !!hit && hit.id === 'syl-sec-' + st.sec && /Found by your search/.test(hit.textContent) && !BL.search.target, 'a lesson-text row opens the lesson at the passage, which is marked and tagged (' + (hit && hit.id) + '; the words are underlined in the real-browser part)');
}
// ---- the count is said once for each settled query; one live region; the chips and the first characters; no Alt with a digit
{
  const said = []; const was = U.announce; U.announce = t => said.push(t);
  P.open(''); app.input('#cmdk-input', 'gam'); app.input('#cmdk-input', 'gamm'); app.input('#cmdk-input', 'gamma'); await app.sleep(500);
  const say = app.$('#cmdk-say'); const first1 = say.textContent;
  ok(/^\d+ results?$|^\d+ shown of \d+ matches$/.test(first1) && first1 === app.$('.cmdk-count').textContent && said.length === 0, 'three keystrokes, one settled query: the count is said once through #cmdk-say (' + first1 + ')');
  app.input('#cmdk-input', 'water tank'); await app.sleep(500);
  ok(/^\d+ results?$|^\d+ shown of \d+ matches$/.test(say.textContent) && say.textContent === app.$('.cmdk-count').textContent && said.length === 0 && app.$$('#cmdk [role="status"], #cmdk [aria-live]').length === 1, 'the next settled query is counted too, with one live region in the dialog (' + say.textContent + ')');
  U.announce = was;
  const chips = app.$$('.cmdk-chip');
  ok(chips.map(c => c.id).join() === 'cmdk-scope-all,cmdk-scope-actions,cmdk-scope-setups,cmdk-scope-lessons,cmdk-scope-questions' && app.$('#cmdk-scope-all').getAttribute('aria-pressed') === 'true', 'the scope chips #cmdk-scope-<name> are there and All is pressed');
  const kinds = q => { app.input('#cmdk-input', q); return Array.from(new Set(rows().map(x => x.getAttribute('data-kind')))); };
  const ka = kinds('>theme'), kaPressed = app.$('#cmdk-scope-actions').getAttribute('aria-pressed'), ks = kinds('@tank'), kl = kinds('#gamma'), kq = kinds('?gamma');
  ok(ka.length === 1 && ka[0] === 'Action' && kaPressed === 'true', '">" limits the search to actions and presses its chip (' + ka.join(',') + ')');
  ok(ks.length > 0 && ks.every(k => k === 'Section' || k === 'Set-up') && ks.indexOf('Set-up') >= 0, '"@" limits it to sections and set-ups (' + ks.join(',') + ')');
  ok(kl.length > 0 && kl.every(k => k === 'Lesson' || k === 'Tutorial'), '"#" limits it to lessons and tutorials (' + kl.join(',') + ')');
  ok(kq.length === 1 && kq[0] === 'Question', '"?" limits it to questions (' + kq.join(',') + ')');
  app.input('#cmdk-input', 'tank'); app.click('#cmdk-scope-setups');
  ok(app.$('#cmdk-input').value === '@tank' && app.$('#cmdk-scope-setups').getAttribute('aria-pressed') === 'true' && rows().every(x => /Section|Set-up/.test(x.getAttribute('data-kind'))), 'a chip writes its first character in the box');
  app.click('#cmdk-scope-all'); ok(app.$('#cmdk-input').value === 'tank', 'the All chip takes it out again');
  P.close();
  // no Alt with a digit: nothing in the palette's file or the key list binds one
  const srcText = readFileSync(join(lab, 'src/mods/search.js'), 'utf8') + readFileSync(join(lab, 'src/styles/75-palette.css'), 'utf8');
  ok(!/alt\+[0-9]|altKey[^;\n]*[0-9]'/i.test(srcText.replace(/ev\.altKey \|\| ev\.shiftKey/g, '').replace(/!ev\.altKey/g, '')), 'no Alt with a digit is bound by the palette');
  const regKeys = (U.keys.list ? U.keys.list() : []).map(k => String(k.keys || k)).join(' ');
  ok(!/alt\+[0-9]/i.test(regKeys), 'no Alt with a digit is in the key registry');
}
// ---- the group names are heard, each place is listed once, the count says what is shown of how many, the theme in use comes last
{
  BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true);
  app.visit('home');
  BL.store.set('visits', [{ r: 'mu', t: Date.now() - 3600000, d: 60000 }, { r: 'chamber', t: Date.now() - 7200000, d: 60000 }]); BL.store.set('pins', ['mu']);
  P.open('');
  const rt = rows().map(x => x.getAttribute('data-route'));
  ok(rt.length === new Set(rt).size, 'in the empty box each place is listed once, though it is the place to continue, pinned and recent (' + rt.join(', ') + ')');
  ok(/places?$/.test(app.$('.cmdk-count').textContent), 'the empty box counts places, not "recent" (' + app.$('.cmdk-count').textContent + ')');
  P.close();
  P.open(''); app.input('#cmdk-input', 'pdd');
  const heads = Array.from(P.state.list.querySelectorAll('.cmdk-h')), firsts = [];
  for (const hd of heads) { let nx = hd.nextElementSibling; while (nx && nx.getAttribute('role') !== 'option' && !nx.classList.contains('cmdk-h')) nx = nx.nextElementSibling; if (nx && nx.getAttribute('role') === 'option') firsts.push([hd, nx]); }
  ok(heads.length > 1 && firsts.length === heads.length && firsts.every(([hd, o]) => { const id = o.getAttribute('aria-describedby'), el = id && app.document.getElementById(id); return !!el && hd.contains(el) && el.textContent.length > 2 && hd.getAttribute('aria-hidden') !== 'true'; }), 'the first row of each group names its group for a listener (aria-describedby) and the headings are not hidden from speech (' + heads.length + ' groups)');
  const cnt = app.$('.cmdk-count').textContent, nrow = rows().length, sum = heads.reduce((n, hd) => { const m = /(?:(\d+) of )?(\d+)\s*$/.exec(hd.querySelector('.num').textContent); return n + (m ? +m[2] : 0); }, 0);
  ok(sum > nrow ? new RegExp('^' + nrow + ' shown of ' + sum + ' matches$').test(cnt) : cnt === nrow + (nrow === 1 ? ' result' : ' results'), 'the count says how many rows are shown and, where more match, of how many (' + cnt + '; rows ' + nrow + ', group totals ' + sum + ')');
  P.close();
  // the theme in use sorts last among the theme actions and says so
  for (const th of ['dark', 'light', 'auto']) {
    BL.store.set('theme', th); P.open(''); app.input('#cmdk-input', 'theme');
    const ar = rows().filter(x => x.getAttribute('data-kind') === 'Action').slice(0, 3), last = ar[ar.length - 1];
    ok(ar.length === 3 && /In use now/.test(last.textContent) && ar.slice(0, 2).every(x => !/In use now/.test(x.textContent)), 'with the ' + th + ' theme in use, "theme" lists it last and says "In use now" (' + ar.map(x => x.querySelector('.cmdk-title').textContent).join(' | ') + ')');
    P.close();
  }
  BL.store.set('theme', 'auto');
}
// ---- the index, the #search page, ids
{
  const size = BL.search.exportIndex().length;
  ok(size < 544 * 1024 * 1.15, 'the search index is not more than 15 % larger than in 3.0.2 (' + Math.round(size / 1024) + ' KB against 544 KB)');
  app.visit('search-gamma-index');
  ok(!!app.$('#search-results') && !!app.$('#search-g-section') && !P.isOpen(), 'the #search page still opens with its results');
  P.open(''); const ids = Array.from(app.document.querySelectorAll('#cmdk [id]')).map(e => e.id); P.close();
  ok(ids.every(i => !BL.views[i]) && ids.indexOf('cmdk-preview') >= 0, 'no id in the palette equals a route');
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
