// The settling wave before main (package s-kit), in a real browser, one block for each fault the stage team's reviewers found:
//   1. missions in reach: every section with missions offers a way to them at 1440 x 900 and 375 x 812, also the pages that
//      empty their stage toolbar (machines, mrl, shielding) or mount the dock with no toolbar (the mrphys overview); there a
//      press opens the missions sheet (questions, tutorials, uncert and challenges stay as they were in main: listed, not failed);
//      on the mrphys overview the button sits in the page head's eyebrow, not on a row of its own
//   2b. at 375 and 320 px on machines (whose toolbar end group the dock puts back), every tool the arrow keys reach shows at
//      least 90 % beside the sticky end group, and the end group is the kit's own (its width is the row's scroll padding)
//   2. toolbar keys: on linac, beams and geom at 1440 x 900 and 720 px wide, real Tab, Shift+Tab and arrow presses from the
//      bar's stops reach every tool, and a choice group in the bar keeps its own arrows
//   3. Reset set-up: for every set-up the switcher offers on the quick routes and the set-ups the reviewers tried, a dock
//      control is changed by real keys and a choice clicked; then either Reset set-up puts every control back, or that set-up
//      offers neither the changed mark nor Reset (each such set-up is named in a note); at 375 the controls sheet's Reset
//      follows Reset set-up after the sheet repaints (fold and unfold), on machines-room after a view change and on accel
//   3c. the first change: a choice whose page builds the dock again (linac, tank, dosimetry, beams) or a button of the page's own
//      that sets values (mrphys, tps) marks the set-up at once, and after a second press Reset set-up puts every kit control
//      back, at 1440 with the mouse and at 375 where the sheet's Reset is itself the next press; a press that changes nothing
//      never marks; imaging, whose dock holds no control, offers no Reset
//   4. the phone bar's Controls at 375 x 812: on detectors and qa it brings the page's own controls into view with the focus;
//      on imaging (an empty dock, its controls in the analysis) it brings a control of the analysis into view with the focus
//      and no empty sheet opens; on tank it still opens the sheet;
//      Results with the sheet open lands on a heading, never on the analysis box
//   5. listeners: ten simulator visits leave as many bl:guide listeners on the document as one visit does
//   node tools/t_v4_settle.mjs [--page <file or URL>] [--only reach|keys|edge|reset|first|controls|listen]   (about 7 min; reset is 6 of them)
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
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the settling checks were not run'); process.exit(0); }

const VK = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35 };
const press = async (s, k, shift) => {
  const vk = VK[k], text = k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined, code = k === ' ' ? 'Space' : k;
  await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: shift ? 8 : 0, text });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: shift ? 8 : 0 });
};
const tap = async (s, sel) => {
  const r = await s.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'nearest' }); const b = e.getBoundingClientRect(); return b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; })()`);
  if (!r) return false;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await s.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  return true;
};
const J = (s, expr) => s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))').then(t => JSON.parse(t));
const start = async (s, route) => {
  await s.open(page, 'about');
  await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.store.set('tour', { done: true }); BL.store.set('navAll', true); BL.setRole('romp', true); BL.store.flush(); return true; })()");
  if (route) { await s.eval('BL.go(' + JSON.stringify(route) + ')'); await s.wait(1500); }
};
const go = async (s, r, ms) => { await s.eval('BL.go(' + JSON.stringify(r) + ')'); await s.wait(ms || 1500); };

// ------------------------------------------------------------------ 1. missions in reach
if (want('reach')) {
  const AS_IN_MAIN = ['questions', 'tutorials', 'uncert', 'challenges'];
  const FIXED = ['machines', 'mrl', 'mrphys', 'shielding'];
  const SEE = `(() => { const vis = e => { if (!e || !e.getClientRects().length) return false; const c = getComputedStyle(e); return c.visibility !== 'hidden' && c.display !== 'none'; };
    const v = document.getElementById('view'), b = Array.from(v.querySelectorAll('button')).filter(x => vis(x) && !x.disabled && (/-missions-(btn|open)$/.test(x.id) || /mission/i.test((x.getAttribute('aria-label') || '') + x.textContent)));
    return b.length ? b[0].id || 'a button' : ''; })()`;
  for (const [w, hh] of [[1440, 900], [375, 812]]) {
    const s = await B.launch({ width: w, height: hh, dpr: 1 });
    try {
      await start(s);
      const secs = await J(s, 'Array.from(new Set(BL.missions.list().map(m => m.section)))');
      const out = [], asMain = [];
      for (const sec of secs) {
        await go(s, sec, 1300);
        let way = await s.eval(SEE); if (!way) { await s.wait(2000); way = await s.eval(SEE); }
        if (AS_IN_MAIN.indexOf(sec) >= 0) { asMain.push(sec + (way ? ' (reached)' : '')); continue; }
        if (!way) out.push(sec);
        if (FIXED.indexOf(sec) >= 0) {
          const id = way ? '#' + way : '';
          const opened = id && await tap(s, id) ? (await s.wait(500), await J(s, `(() => { const d = document.getElementById(${JSON.stringify(sec + '-missions-sheet')}); const r = !!(d && (d.open || d.hasAttribute('open'))); if (r && d.close) d.close(); return r; })()`)) : false;
          ok(opened, sec + ' at ' + w + ' x ' + hh + ': its missions are in reach and a press opens the missions sheet', way || 'no way in sight');
          if (sec === 'mrphys') {
            const at = await J(s, `(() => { const b = document.getElementById('mrphys-missions-btn'), eb = b && b.closest('header .wb-eyebrow'); return { eyebrow: !!eb && b.parentNode === eb && !!b.getClientRects().length, holder: !!document.getElementById('mrphys-missions-lent') }; })()`);
            ok(at.eyebrow && !at.holder, 'mrphys at ' + w + ' x ' + hh + ': with no toolbar, the Missions button sits in the page head\'s eyebrow, not on a row of its own', JSON.stringify(at));
          }
          await press(s, 'Escape'); await s.wait(200);
        }
      }
      ok(secs.length >= 30 && out.length === 0, w + ' x ' + hh + ': every section with missions (' + secs.length + ') shows a way to them', out.join(', '));
      note(w + ' x ' + hh + ': as in main, not checked: ' + asMain.join(', '));
      ok(s.errors().length === 0, 'missions in reach at ' + w + ': no script error', s.errors().slice(0, 3));
    } finally { await s.close(); }
  }
}

// ------------------------------------------------------------------ 2. toolbar keys
if (want('keys')) {
  const NAME = `(e => { const g = e.closest('[role=radiogroup],[role=tablist]'); if (g && g.closest('.wb-toolbar')) return 'GROUP ' + (g.id || g.getAttribute('aria-label')); return e.id || (e.getAttribute('aria-label') || e.textContent || e.localName).trim().slice(0, 26); })`;
  const TOOLS = `Array.from(t.querySelectorAll('button, a[href], select, input, textarea, [tabindex]')).filter(e => e.getClientRects().length && !e.disabled && !e.closest('.ui-menu'))`;
  for (const [w, hh] of [[1440, 900], [720, 900]]) {
    const s = await B.launch({ width: w, height: hh, dpr: 1 });
    try {
      await start(s);
      // (geom's view group swaps the bar's tools: its slice view is walked too, chosen first, since arrows on a group are not tried)
      for (const r of ['linac', 'beams', 'geom', 'geom slice view']) {
        await go(s, r.split(' ')[0], 1500);
        if (/slice/.test(r)) { await tap(s, '#geom-view-slice'); await s.wait(700); }
        const tools = await J(s, `(() => { const n = ${NAME}, t = document.querySelector('.wb-toolbar'); if (!t || !t.getClientRects().length) return null; t.scrollIntoView({ block: 'center' });
          for (const id of ['st-before', 'st-after']) { const o = document.getElementById(id); if (o) o.remove(); const m = document.createElement('button'); m.id = id; m.textContent = 'x'; t.parentNode.insertBefore(m, id === 'st-before' ? t : t.nextSibling); }
          return ${TOOLS}.map(n).filter((x, i, a) => a.indexOf(x) === i); })()`);
        if (!tools) { ok(false, r + ' at ' + w + ': a stage toolbar'); continue; }
        const at = () => s.eval(`(() => { const n = ${NAME}, e = document.activeElement, t = document.querySelector('.wb-toolbar'); return e && t && t.contains(e) ? n(e) : ''; })()`);
        // put the focus back on a tool reached before, as a person who got there would have it (a group by its own stop)
        const put = name => s.eval(`(() => { const n = ${NAME}, t = document.querySelector('.wb-toolbar'); const e = ${TOOLS}.find(e => n(e) === ${JSON.stringify(name)} && (!e.closest('[role=radiogroup],[role=tablist]') || e.tabIndex === 0)); if (e) { e.focus(); return document.activeElement === e; } return false; })()`);
        const seen = new Set(), todo = [], add = x => { if (x && !seen.has(x)) { seen.add(x); todo.push(x); } };
        for (const [id, sh] of [['st-before', false], ['st-after', true]]) { await s.eval(`document.getElementById('${id}').focus()`); await press(s, 'Tab', sh); add(await at()); }
        let guard = 0;
        while (todo.length && guard++ < 40) {
          const x = todo.shift();
          // a group's arrows change its choice (and may change the bar): from a group only Tab and Shift+Tab are tried
          const keys = /^GROUP /.test(x) ? [['Tab', false], ['Tab', true]] : [['Tab', false], ['Tab', true], ['ArrowRight', false], ['ArrowLeft', false], ['Home', false], ['End', false]];
          for (const [k, sh] of keys) { if (!(await put(x))) break; await press(s, k, sh); add(await at()); }
        }
        const missed = tools.filter(t => !seen.has(t));
        ok(missed.length === 0, r + ' at ' + w + ' x ' + hh + ': real keys reach every toolbar tool (' + tools.length + ')', missed.join(', '));
        if (r === 'geom' && w === 1440) ok(seen.size >= 9, 'geom at 1440: all nine tools reached', [...seen].join(', '));
        // a choice group keeps its own arrows: ArrowRight on its stop moves the choice inside the group
        const grp = await J(s, `(() => { const t = document.querySelector('.wb-toolbar'), g = t && Array.from(t.querySelectorAll('[role=radiogroup]')).find(g => g.getClientRects().length && g.querySelectorAll('[role=radio]').length > 1); if (!g) return null; const c = g.querySelector('[aria-checked=true]') || g.querySelector('[role=radio]'); c.focus(); return { id: g.id, was: c.id }; })()`);
        if (grp) {
          await press(s, 'ArrowRight'); await s.wait(250);
          const after = await J(s, `(() => { const g = document.getElementById(${JSON.stringify(grp.id)}), a = document.activeElement; return { inside: !!(g && g.contains(a)), now: a && a.id, checked: g && (g.querySelector('[aria-checked=true]') || {}).id }; })()`);
          ok(after.inside && after.now !== grp.was && after.checked === after.now, r + ' at ' + w + ': the group ' + grp.id + ' keeps its arrow keys (ArrowRight picks the next choice)', JSON.stringify([grp, after]));
          await press(s, 'ArrowLeft'); await s.wait(250);
        }
        await s.eval("['st-before', 'st-after'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); })");
      }
      ok(s.errors().length === 0, 'toolbar keys at ' + w + ': no script error', s.errors().slice(0, 3));
    } finally { await s.close(); }
  }
}

// ------------------------------------------------------------------ 2b. the end group put back keeps the tools in sight
if (want('keys') || want('edge')) {
  for (const [w, hh] of [[375, 812], [320, 640]]) {
    const s = await B.launch({ width: w, height: hh, dpr: 1 });
    try {
      await start(s, 'machines'); await s.wait(1500);
      const first = await J(s, `(() => { const t = document.querySelector('.wb-toolbar'); t.scrollIntoView({ block: 'center' }); const p = t.querySelector('[tabindex="0"]') || t.querySelector('button'); p.focus(); return p.id; })()`);
      const M = `(() => { const a = document.activeElement, t = document.querySelector('.wb-toolbar'); if (!t || !t.contains(a)) return { out: a && (a.id || a.localName) }; const end = t.querySelector(':scope > .wb-toolbar-end'), er = end.getBoundingClientRect(), r = a.getBoundingClientRect(), tr = t.getBoundingClientRect();
        const vis = Math.max(0, Math.min(r.right, end.contains(a) ? tr.right : er.left) - Math.max(r.left, tr.left)); return { id: a.id, pc: Math.round(100 * vis / r.width), endId: end.id, pad: t.style.getPropertyValue('--tb-end-w'), scroll: t.classList.contains('is-scroll') }; })()`;
      const seen = [await J(s, M)];
      for (let i = 0; i < 7; i++) { await press(s, 'ArrowRight'); await s.wait(450); seen.push(await J(s, M)); }
      const under = seen.filter(x => !x.id || x.pc < 90);
      ok(seen.length && under.length === 0, 'machines at ' + w + ': every toolbar tool the arrow keys reach shows at least 90 % beside the end group', JSON.stringify(under.length ? under : first));
      const last = seen[seen.length - 1];
      ok(last.endId === 'machines-toolbar-end' && (!last.scroll || last.pad), 'machines at ' + w + ': the end group is the kit\'s own, its width the row\'s scroll padding', JSON.stringify(last));
      ok(s.errors().length === 0, 'end group at ' + w + ': no script error', s.errors().slice(0, 3));
    } finally { await s.close(); }
  }
}

// ------------------------------------------------------------------ 3. Reset set-up
if (want('reset')) {
  const REVIEWED = ['tank-pdd6', 'ct-thorax', 'ct-pelvis', 'beams', 'beams-x6pdd', 'tps-opposed', 'tps-lung', 'xray', 'xray-tube-80', 'linac', 'linac-x6', 'accel', 'accel-pulses',
    'nm', 'nm-cal-const', 'iq', 'iq-edge', 'dosimetry', 'dosimetry-photon398', 'hpdose', 'hpdose-motc', 'small', 'small-own', 'kv', 'kv-own', 'mlc', 'mlc-leaf', 'mu-databook'];
  const QUICK_VIEWS = { tank: 'tank', 'machines-room': 'machines', tps: 'tps', mrphys: 'mrphys', detectors: 'detectors', uncert: 'uncert', bench: 'bench' };
  const SNAP = `(() => { const w = document.querySelector('.wrap.wb') || document.querySelector('#view'), o = {}; for (const e of w.querySelectorAll('.wb-rail input, .wb-rail select')) if (e.id && e.type !== 'search') o[e.id] = e.type === 'checkbox' ? String(e.checked) : e.value; for (const e of w.querySelectorAll('.wb-rail [role=radio][aria-checked=true]')) o['radio ' + (e.closest('[role=radiogroup]') || {}).id] = e.id; return o; })()`;
  const OPEN = "(() => { document.querySelectorAll('.wb-rail [aria-expanded=false]').forEach(b => { if (!b.getAttribute('aria-haspopup')) b.click(); }); document.querySelectorAll('.wb-rail details').forEach(d => { d.open = true; }); return true; })()";
  const OFFER = `(() => { const o = document.querySelector('.setup-open'); if (!o) return null; const wb = o.closest('.wrap.wb') || document.querySelector('.wrap.wb'); const id = wb ? wb.id : ''; const vis = e => !!e && !e.closest('[hidden]') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const mark = Array.from(o.querySelectorAll('.setup-changed')).some(vis) || /, changed/.test(o.getAttribute('aria-label') || ''); const rs = document.getElementById(id + '-setup-reset'); return { id, mark, reset: !!rs && !rs.hidden, hash: location.hash, chosen: /^Set-up:/.test(o.getAttribute('aria-label') || '') }; })()`;
  const diff = (a, b) => Object.keys(a).filter(k => a[k] !== b[k]).map(k => k + ': ' + a[k] + ' -> ' + b[k]);
  const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
  try {
    await start(s);
    const all = REVIEWED.slice();
    for (const r of Object.keys(QUICK_VIEWS)) {
      await go(s, r, 1500);
      if (!(await s.eval("!!document.querySelector('.setup-open')"))) { note('Reset set-up: ' + r + ' has no set-up switcher'); continue; }
      const ids = await J(s, `(BL.PRESETS[${JSON.stringify(QUICK_VIEWS[r])}] || []).filter(p => !p.hidden).map(p => p.id)`);
      for (const p of ids) { const rt = QUICK_VIEWS[r] + '-' + p; if (all.indexOf(rt) < 0) all.push(rt); }
    }
    const without = [], bare = [];
    let tried = 0, restored = 0;
    for (const r of all) {
      await go(s, 'about', 300); await go(s, r, 1700);
      if (!(await s.eval("!!document.querySelector('.setup-open')"))) { note('Reset set-up: ' + r + ' opens no set-up switcher'); continue; }
      await s.eval(OPEN); await s.wait(250);
      const v0 = await J(s, SNAP);
      const did = await s.eval(`(() => { const w = document.querySelector('.wb-rail'); if (!w) return ''; const vis = e => e.getClientRects().length && !e.disabled; const e = Array.from(w.querySelectorAll('input[type=range]')).find(vis) || Array.from(w.querySelectorAll('select')).find(vis); if (!e) return ''; e.scrollIntoView({ block: 'center' }); e.focus(); return (e.localName === 'select' ? 'select ' : 'slider ') + e.id; })()`);
      if (did) { for (let i = 0; i < 3; i++) await press(s, /^select/.test(did) ? 'ArrowDown' : 'ArrowRight'); await s.wait(600); }
      const rad = await s.eval("(() => { const w = document.querySelector('.wb-rail'); const b = w && Array.from(w.querySelectorAll('[role=radio][aria-checked=false]')).find(e => e.getClientRects().length && !e.disabled); if (!b) return ''; b.setAttribute('data-st', '1'); return b.id || 'radio'; })()");
      if (rad) { await tap(s, '[data-st]'); await s.wait(800); }
      const v1 = await J(s, SNAP), changed = diff(v0, v1);
      if (!changed.length) {
        // a page that takes only the head (its own controls beside it, not in a dock) offers no Reset: the kit cannot set them back
        const off0 = await J(s, OFFER), railIn = await s.eval("(() => { const r = document.querySelector('.wb-rail'); return !!(r && r.isConnected && r.querySelector('input, select, [role=radio]')); })()");
        if (!railIn) ok(!off0.reset && !off0.mark, r + ': its controls are not in a dock, so it offers neither Reset set-up nor the changed mark', JSON.stringify(off0));
        note('Reset set-up: ' + r + ': nothing in a dock to change' + (railIn ? '' : ' (no dock in the page; no Reset offered)'));
        continue;
      }
      tried++;
      const off = await J(s, OFFER);
      if (!off.reset) {
        ok(!off.mark, r + ': no Reset set-up, so no changed mark either', JSON.stringify(off));
        (off.chosen ? without : bare).push(r); continue;
      }
      ok(off.mark, r + ': a changed control shows the changed mark beside Reset set-up', JSON.stringify(off));
      await tap(s, '.setup-open'); await s.wait(300);
      await tap(s, '#' + off.id + '-setup-reset'); await s.wait(1900);
      await s.eval(OPEN); await s.wait(250);
      const v2 = await J(s, SNAP), left = diff(v0, v2), after = await J(s, OFFER);
      if (!left.length) restored++;
      ok(left.length === 0, r + ': Reset set-up puts every control back (changed: ' + changed.join('; ') + ')', left.join('; '));
      ok(after && !after.mark && after.hash === off.hash, r + ': after Reset no changed mark, the same set-up', JSON.stringify(after));
    }
    ok(tried >= 40, 'Reset set-up: at least 40 set-ups changed and judged (' + tried + ' of ' + all.length + ')');
    note('Reset set-up: ' + restored + ' set-ups restored by Reset; offered no Reset after the change: ' + (without.join(', ') || 'none') + '; no set-up chosen (so no Reset, as before): ' + (bare.join(', ') || 'none'));
    ok(s.errors().length === 0, 'Reset set-up: no script error', s.errors().slice(0, 3));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ 3b. the phone sheet's Reset follows Reset set-up
if (want('reset')) {
  const s = await B.launch({ width: 375, height: 812, dpr: 1 });
  const ST = id => `(() => { const a = document.getElementById('${id}-setup-reset'), b = document.getElementById('${id}-sheet-reset'); return { setupReset: !!a && !a.hidden, sheetReset: !!b && !b.hidden && b.getClientRects().length > 0, sheet: BL.ui.controlsSheet.isOpen(), hash: location.hash }; })()`;
  const foldTwice = async id => { for (let i = 0; i < 2; i++) { await s.eval(`(() => { const g = document.getElementById('${id}-sheet-fold'); if (g) g.click(); return !!g; })()`); await s.wait(400); } };
  try {
    await start(s);
    for (const [route, id, pick] of [['accel', 'accel', false], ['machines-room', 'machines', true]]) {
      await go(s, route, 2500);
      await s.eval('window.scrollTo(0, 0)'); await tap(s, '#tab-controls'); await s.wait(700);
      if (pick) {
        await s.eval("(() => { const e = document.querySelector('.wb-rail [role=radiogroup] [role=radio][aria-checked=false]'); if (e) e.setAttribute('data-pk', '1'); return !!e; })()");
        await tap(s, '[data-pk]'); await s.wait(1200);
      }
      const a = await J(s, ST(id));
      await foldTwice(id);
      const b = await J(s, ST(id));
      ok(a.sheet && b.sheet && a.sheetReset === a.setupReset && b.sheetReset === b.setupReset, route + ' at 375: the sheet\'s Reset shows only with Reset set-up, also after the sheet folds and unfolds', JSON.stringify([a, b]));
      if (pick) ok(!b.setupReset && !b.sheetReset, route + ' at 375: after a view change the kit cannot restore, so neither Reset shows', JSON.stringify(b));
      await s.eval('BL.ui.controlsSheet.close({ focus: false })'); await s.wait(300);
    }
    ok(s.errors().length === 0, 'sheet Reset at 375: no script error', s.errors().slice(0, 3));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ 3c. the first change in the dock
if (want('reset') || want('first')) {
  const VALS = `(() => { const o = {}; for (const e of document.querySelectorAll('.wb-rail [id]')) if (typeof e.set === 'function' && Object.getOwnPropertyDescriptor(e, 'value')) { try { o[e.id] = JSON.stringify(e.value); } catch (x) { o[e.id] = String(e.value); } } return o; })()`;
  const SEEN = `(() => { const o = document.querySelector('.setup-open'), wb = o && (o.closest('.wrap.wb') || document.querySelector('.wrap.wb')); if (!wb) return null; const r = document.getElementById(wb.id + '-setup-reset'); return { id: wb.id, mark: /, changed/.test(o.getAttribute('aria-label') || ''), reset: !!r && !r.hidden, hash: location.hash }; })()`;
  const UNFOLD = "(() => { document.querySelectorAll('.wb-rail details').forEach(d => { d.open = true; }); document.querySelectorAll('.wb-rail [aria-expanded=false]').forEach(b => { if (!b.getAttribute('aria-haspopup') && !/toggle|fold/.test(b.id)) b.click(); }); return true; })()";
  const off = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]).map(k => k + ': ' + a[k] + ' -> ' + b[k]);
  const REBUILD = [['linac-x6', '#linac-beam-mv10', '#linac-fff-out'], ['tank-pdd6', '#tank-type-cross', '#tank-mode-step'], ['dosimetry-photon398', '#dos-rad-electron', '#dos-proto-tg51']];
  const WIDE = [['beams-x6pdd', '#beams-m-x6fff'], ['beams-x6pdd', '#beams-m-x10'], ['mrphys-contrast-t1w', '#mrphys-contrast-quick-pdw', '#mrphys-contrast-quick-t2w'], ['tps-lung', '#tps-beam-add']];
  for (const [w, hh] of [[1440, 900], [375, 812]]) {
    const s = await B.launch({ width: w, height: hh, dpr: 1 }), phone = w < 500;
    const ready = async r => { await go(s, 'about', 250); await go(s, r, 1800); if (phone) { await s.eval('window.scrollTo(0, 0)'); await tap(s, '#tab-controls'); await s.wait(700); } await s.eval(UNFOLD); await s.wait(300); };
    try {
      await start(s);
      for (const [r, ...presses] of phone ? REBUILD : REBUILD.concat(WIDE)) {
        await ready(r);
        const v0 = await J(s, VALS);
        for (let i = 0; i < 3; i++) { await tap(s, '.wb-rail-title'); await s.wait(250); }
        const q = await J(s, SEEN);
        ok(q && q.reset && !q.mark, r + ' at ' + w + ': presses that change nothing do not mark the set-up, and Reset set-up is offered', JSON.stringify(q));
        for (const p of presses) {
          ok(await tap(s, p), r + ' at ' + w + ': ' + p + ' is there to press'); await s.wait(700);
          const o = await J(s, SEEN), d = off(v0, await J(s, VALS));
          ok(d.length > 0 && o.mark, r + ' at ' + w + ': ' + p + ' changes the dock and marks the set-up at once', JSON.stringify([o, d.slice(0, 3)]));
        }
        if (phone) await tap(s, '#' + q.id + '-sheet-reset');
        else { await tap(s, '.setup-open'); await s.wait(300); await tap(s, '#' + q.id + '-setup-reset'); }
        await s.wait(2100); await s.eval(UNFOLD); await s.wait(300);
        const left = off(v0, await J(s, VALS)), z = await J(s, SEEN);
        ok(!left.length, r + ' at ' + w + ': Reset set-up after ' + presses.join(' and ') + ' puts every control back', left.slice(0, 5).join('; '));
        ok(z && !z.mark && z.reset && z.hash === q.hash, r + ' at ' + w + ': after Reset the same set-up, not marked, and Reset still offered', JSON.stringify(z));
        await tap(s, '.wb-rail-title'); await s.wait(600);
        const y = await J(s, SEEN); ok(y && !y.mark, r + ' at ' + w + ': and the next press that changes nothing leaves it unmarked', JSON.stringify(y));
      }
      if (!phone) {
        await go(s, 'about', 250); await go(s, 'imaging-kspace', 1800);
        const a = await J(s, SEEN);
        const moved = await s.eval("(() => { const e = Array.from(document.querySelectorAll('#imaging-panels input[type=range]')).find(x => x.getClientRects().length && !x.disabled); if (!e) return ''; e.scrollIntoView({ block: 'center' }); e.focus(); return e.id || 'a slider'; })()");
        for (let i = 0; i < 2; i++) await press(s, 'ArrowRight');
        await s.wait(500);
        const b = await J(s, SEEN);
        ok(!!moved && a && b && !a.reset && !b.reset && !b.mark, 'imaging: its dock holds no control, so it offers no Reset set-up, before and after a change', JSON.stringify([a, b, moved]));
      }
      ok(s.errors().length === 0, 'the first change at ' + w + ': no script error', s.errors().slice(0, 3));
    } finally { await s.close(); }
  }
}

// ------------------------------------------------------------------ 4. the phone bar's Controls
if (want('controls')) {
  const s = await B.launch({ width: 375, height: 812, dpr: 1 });
  try {
    await start(s);
    const KEY = `(() => { const k = document.getElementById('tab-controls'); return k ? { hidden: k.hidden, void: k.hasAttribute('data-void'), seen: getComputedStyle(k).visibility !== 'hidden' && k.getClientRects().length > 0, exp: k.getAttribute('aria-expanded') } : null; })()`;
    const FOCUS = `(() => { const a = document.activeElement, top = document.querySelector('header.top'), bar = document.getElementById('tabbar'), b = a ? a.getBoundingClientRect() : null;
      const tb = top ? top.getBoundingClientRect().bottom : 0, bb = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
      return { id: a && a.id, tag: a && a.localName, role: a && a.getAttribute('role'), control: !!(a && a.matches('select, input, textarea, [role=radio], [role=slider], [role=switch], [role=checkbox], [role=spinbutton]')), inHead: !!(a && a.closest('.wb-head, header, #tabbar')), inView: !!b && b.height > 0 && b.top >= tb - 1 && b.bottom <= bb + 1, sheet: BL.ui.controlsSheet.isOpen() }; })()`;
    for (const r of ['detectors', 'qa']) {
      await go(s, r, 1800);
      const k = await J(s, KEY);
      ok(k && !k.hidden && !k.void && k.seen, r + ' at 375: Controls is offered', JSON.stringify(k));
      await s.eval('window.scrollTo(0, 0)'); await tap(s, '#tab-controls'); await s.wait(500);
      const f = await J(s, FOCUS);
      ok(f.control && !f.inHead && f.inView && !f.sheet, r + ' at 375: Controls brings the page\'s own controls into view with the focus on the first', JSON.stringify(f));
    }
    await go(s, 'imaging', 1800);
    const ki = await J(s, KEY);
    ok(ki && !ki.hidden && !ki.void && ki.seen, 'imaging at 375: its controls are in the analysis, so Controls is offered', JSON.stringify(ki));
    await s.eval('window.scrollTo(0, 0)'); await tap(s, '#tab-controls'); await s.wait(600);
    const fi = await J(s, FOCUS.replace("sheet: BL.ui.controlsSheet.isOpen() }", "sheet: BL.ui.controlsSheet.isOpen(), inPanels: !!(a && a.closest('#imaging-panels')) }"));
    ok(fi.control && fi.inPanels && fi.inView && !fi.sheet, 'imaging at 375: Controls brings a control of the analysis into view with the focus, and no sheet opens', JSON.stringify(fi));
    const opened = await J(s, "(() => { const r = BL.ui.controlsSheet.open(document.getElementById('tab-controls')); const o = BL.ui.controlsSheet.isOpen(); if (o) BL.ui.controlsSheet.close({ focus: false }); return { r, o }; })()");
    ok(!opened.r && !opened.o, 'imaging at 375: the kit never opens an empty controls sheet', JSON.stringify(opened));
    await go(s, 'tank', 1800);
    await s.eval('window.scrollTo(0, 0)'); await tap(s, '#tab-controls'); await s.wait(600);
    const t1 = await J(s, `(() => { const k = document.getElementById('tab-controls'); return { open: BL.ui.controlsSheet.isOpen(), side: BL.ui.controlsSheet.side(), exp: k.getAttribute('aria-expanded'), void: k.hasAttribute('data-void') }; })()`);
    ok(t1.open && t1.side === 'bottom' && t1.exp === 'true' && !t1.void, 'tank at 375: Controls still opens the controls sheet', JSON.stringify(t1));
    await tap(s, '#tab-results'); await s.wait(600);
    const t2 = await J(s, `(() => { const a = document.activeElement; return { id: a && a.id, tag: a && a.localName, heading: !!(a && /^h[1-6]$/.test(a.localName)) }; })()`);
    ok(t2.heading && t2.id !== 'tank-panels', 'tank at 375: Results with the controls sheet open lands on a heading, not on the analysis box', JSON.stringify(t2));
    ok(s.errors().length === 0, 'Controls at 375: no script error', s.errors().slice(0, 3));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ 5. listeners left behind
if (want('listen')) {
  const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
  try {
    // count bl:guide listeners on the document from the first script on
    await s.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const reg = []; window.__guideN = () => reg.length; const a = document.addEventListener, r = document.removeEventListener;
      document.addEventListener = function (t, f, o) { if (t === 'bl:guide' && f && reg.indexOf(f) < 0) reg.push(f); return a.call(this, t, f, o); };
      document.removeEventListener = function (t, f, o) { if (t === 'bl:guide') { const i = reg.indexOf(f); if (i >= 0) reg.splice(i, 1); } return r.call(this, t, f, o); }; })();` });
    await start(s);
    const base = await s.eval('window.__guideN()');
    await go(s, 'tank', 1000); await go(s, 'about', 600);
    const one = await s.eval('window.__guideN()');
    for (const r of ['ct', 'beams', 'small', 'linac', 'tps', 'xray', 'kv', 'mu', 'tank', 'accel']) await go(s, r, 900);
    await go(s, 'about', 600);
    const ten = await s.eval('window.__guideN()');
    ok(ten === one, 'ten simulator visits leave as many bl:guide listeners on the document as one visit (' + base + ' before, ' + one + ' after one, ' + ten + ' after ten)');
    ok(s.errors().length === 0, 'listeners: no script error', s.errors().slice(0, 3));
  } finally { await s.close(); }
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
