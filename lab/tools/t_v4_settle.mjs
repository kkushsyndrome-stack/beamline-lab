// What has to hold when a page opens, settles, is changed and is left, in a real browser: one block for each fault that a review found:
//   1. missions in reach: every section with missions offers a way to them at 1440 x 900 and 375 x 812, also the pages that
//      empty their stage toolbar (machines, mrl, shielding) or mount the dock with no toolbar (none today); there a
//      press opens the missions sheet (questions, tutorials, uncert and challenges stay as they were in main: listed, not failed);
//      on the mrphys overview, a workbench, the button sits in the toolbar, not on a row of its own
//   2b. at 375 and 320 px on machines (whose toolbar end group the dock puts back), every tool the arrow keys reach shows at
//      least 90 % beside the sticky end group, and the end group is the kit's own (its width is the row's scroll padding)
//   2. toolbar keys: on linac, beams and geom at 1440 x 900 and 720 px wide, real Tab, Shift+Tab and arrow presses from the
//      bar's stops reach every tool, and a choice group in the bar keeps its own arrows
//   3. Reset set-up: for every set-up the switcher offers on the quick routes and the set-ups that a review tried, a dock
//      control is changed by real keys and a choice clicked; then either Reset set-up puts every control back, or that set-up
//      offers neither the changed mark nor Reset (each such set-up is named in a note). A choice that opens another set-up (the
//      experiments of the detector lab, the page of the MLC lab, the test of the calibrator) is no change of this one: it is passed
//      over, the set-up it opened is not marked, and a set-up with no control of its own is named; no other control may lead to
//      another address. Where the dock has no slider
//      and no list, a number is typed or a box ticked. At 375 the controls sheet's Reset
//      follows Reset set-up after the sheet repaints (fold and unfold), on machines-room after a view change and on accel
//   3c. the first change: a choice whose page builds the dock again (linac, tank, dosimetry, beams) or a button of the page's own
//      that sets values (mrphys, tps) marks the set-up at once, and after a second press Reset set-up puts every kit control
//      back, at 1440 with the mouse and at 375 where the sheet's Reset is itself the next press; a press that changes nothing
//      never marks; a topic of imaging opened by its tab offers Reset as one opened by its address does, and so does shielding,
//      which puts its own controls back.
//      By keys: an arrow on a choice marks at once, and Tab reaches Reset set-up in the open list. An arc the page plays is not
//      marked, during the play or after it, but put back; the mark goes after Back and after a page's own reset button, when no
//      value differs any more, and stays while another view hides a changed control, which is never recorded as the set-up's. A
//      choice in the toolbar and a button in the analysis that change the dock mark the set-up too. In planning, whose dock shows
//      one beam at a time, the mark stays while another beam differs, a look at another beam does not mark, a beam taken away does.
//      In shielding a change in the page's own boxes, in the dock or on a tab, is marked and put back; a guess in a prediction box
//      changes nothing. A tissue taken off a list and put on again is no change, whatever the order; an open help text is none; a
//      beam model that is fitted first is marked when it is there; so is a tick box that an access key presses first, and a number once
//      it is entered, not while it is typed; a number typed back in shielding, an option ticked and unticked
//      in planning and a guess locked in between are none; after a reload and Back, planning shows the plan of the set-up it
//      names and still offers Reset set-up. A number typed in a box that uncertainty made itself is a change like any other.
//      The experiments of the detector lab open in place, one after another: the mark stays with the one that was changed, and the
//      one opened beside it is not marked; a page of the MLC lab chosen in its dock has its Reset and its mark too. On a page made for the test, with one choice in two groups, no group is ever set to nothing
//   3d. the place is kept: where a change by keys makes the page build its dock or itself again (iq, nm, linac, tps, the bench),
//      the focus is on the same control afterwards, and a second key works; pages that change the control where it stands
//      (chamber, brachy, small) are asked the same: each key gives the control a new value and the focus stays. On a page made for the test
//      the focus is not pulled back into a box the trainee has left by a press beside it, nor when another control took it. At 375
//      the open controls sheet goes over to the new dock with the focus, folds as before, and Controls closes it with one press
//   4. the phone bar's Controls at 375 x 812: on detectors, qa, imaging and tank it opens the sheet with the page's own controls in it;
//      Results with the sheet open lands on a heading, never on the analysis box
//   5. listeners: ten simulator visits leave as many bl:guide listeners on the document as one visit does
//   node tools/t_v4_settle.mjs [--page <file or URL>] [--only reach|keys|edge|reset|first|place|controls|listen] [--setups <pattern>]
//      (about 22 min; reset is 16 of them, first is a part of it. --setups: of reset only 3, for the set-ups whose address the pattern fits)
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
const si = argv.indexOf('--setups'), some = si >= 0 && argv[si + 1] ? new RegExp(argv[si + 1]) : null;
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
            const at = await J(s, `(() => { const b = document.getElementById('mrphys-missions-btn'), tb = b && b.closest('#mrphys-lab-toolbar'); return { toolbar: !!tb && !!b.getClientRects().length, holder: !!document.getElementById('mrphys-missions-lent') }; })()`);
            ok(at.toolbar && !at.holder, 'mrphys at ' + w + ' x ' + hh + ': the overview is a workbench, so the Missions button sits in its toolbar, not on a row of its own', JSON.stringify(at));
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
    const without = [], bare = [], empty = [], opens = new Map();
    // The only choices in a dock that may lead to another address. EXPERIMENT: the experiments of the detector lab, each opened as a set-up of its
    // own, which offers Reset. PAGE: which page the MLC lab shows and which test of the calibrator; that page comes with what was changed
    // before it, so it may be without Reset (it is named in the note). opens: the choices met, each with the set-up it was met in
    const EXPERIMENT = /^det-(ion|diode|tl|film|solid|std|cmp)-exp$/, PAGE = /^(mlc-mode|nm-cal-sub)$/;
    let tried = 0, restored = 0;
    for (const r of all.filter(x => !some || some.test(x))) {
      let v0 = null, v1 = null, o0 = null;
      for (let round = 0; round < 4; round++) {
        await go(s, 'about', 300); await go(s, r, 1700); v0 = null;
        if (!(await s.eval("!!document.querySelector('.setup-open')"))) { note('Reset set-up: ' + r + ' opens no set-up switcher'); break; }
        await s.eval(OPEN); await s.wait(250);
        v0 = await J(s, SNAP); o0 = await J(s, OFFER); const here = await s.eval('location.hash'), over = JSON.stringify([...opens.keys()]);
        // a slider or a list that stands at its last value already (a page may keep what was chosen in the round before) goes the other way
        const [kind, id, end] = String(await s.eval(`(() => { const w = document.querySelector('.wb-rail'); if (!w) return ''; const vis = e => e.getClientRects().length && !e.disabled && !e.closest('.ui-predict') && ${over}.indexOf(e.id) < 0;
          for (const [kind, q] of [['slider', 'input[type=range]'], ['select', 'select'], ['number', 'input[inputmode=decimal], input[type=number]'], ['tick', 'input[type=checkbox]']]) { const e = Array.from(w.querySelectorAll(q)).find(vis); if (!e) continue; e.scrollIntoView({ block: 'center' }); e.focus(); if (kind === 'number') e.select();
            const n = kind === 'select' ? Array.from(e.options).filter(x => !x.disabled) : []; return kind + ' ' + e.id + ((kind === 'slider' && +e.value >= +e.max) || (n.length && n[n.length - 1].value === e.value) ? ' end' : ''); } return ''; })()`)).split(' ');
        if (kind === 'number') { const x = parseFloat(v0[id]); await s.send('Input.insertText', { text: String(x ? +(1.1 * x).toPrecision(4) : 1) }); await press(s, 'Tab'); }
        else if (kind === 'tick') await press(s, ' ');
        else if (kind) for (let i = 0; i < 3; i++) await press(s, kind === 'select' ? (end ? 'ArrowUp' : 'ArrowDown') : end ? 'ArrowLeft' : 'ArrowRight');
        if (kind) await s.wait(600);
        let by = id || '';
        if (await s.eval('location.hash') === here) {
          by = await s.eval(`(() => { const w = document.querySelector('.wb-rail'), g = e => (e.closest('[role=radiogroup]') || e).id; const b = w && Array.from(w.querySelectorAll('[role=radio][aria-checked=false]')).find(e => e.getClientRects().length && !e.disabled && ${over}.indexOf(g(e)) < 0); if (!b) return ''; b.setAttribute('data-st', '1'); return g(b) || 'a choice'; })()`);
          if (by) { await tap(s, '[data-st]'); await s.wait(800); }
        }
        v1 = await J(s, SNAP);
        if (await s.eval('location.hash') === here || !o0.chosen) break;      // (a page opened by its plain address has no set-up yet: there a choice may give it one)
        // it opened another set-up: that one has just been opened, so it is not marked; back to this one, for its next control
        const o2 = await J(s, OFFER); opens.set(by, r);
        ok((EXPERIMENT.test(by) ? o2 && o2.chosen && o2.reset : PAGE.test(by) && o2) && !o2.mark, r + ': ' + by + ' leads to another set-up (' + (o2 && o2.hash) + '), as only the choice of an experiment or of a page may, and that one is not marked as changed', JSON.stringify(o2));
        if (o2 && !o2.reset) (o2.chosen ? without : bare).push((o2.hash || '').slice(1) + ' (chosen in ' + r + ')');
        v1 = v0;
      }
      if (!v0) continue;
      const changed = diff(v0, v1);
      if (!changed.length) {
        // a page that takes only the head (its own controls beside it, not in a dock) offers no Reset: the kit cannot set them back
        const off0 = await J(s, OFFER), dock = await J(s, `(() => { const r = document.querySelector('.wb-rail'), all = r && r.isConnected ? Array.from(r.querySelectorAll('input:not([type=search]), select, textarea, [role=radio]')) : []; return { all: all.length, own: all.filter(e => e.getClientRects().length && !e.disabled && !e.closest('.ui-predict') && ${JSON.stringify([...opens.keys()])}.indexOf((e.closest('[role=radiogroup]') || e).id) < 0).map(e => e.id) }; })()`);
        if (!dock.all) ok(!off0.reset && !off0.mark, r + ': its controls are not in a dock, so it offers neither Reset set-up nor the changed mark', JSON.stringify(off0));
        else { ok(!off0.mark && !dock.own.length, r + ': no control in its dock took a change, so there is none, and it is not marked', JSON.stringify([off0, dock.own.slice(0, 5)])); empty.push(r); continue; }
        note('Reset set-up: ' + r + ': nothing in a dock to change (no dock in the page; no Reset offered)');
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
      ok(after && !after.mark && (after.hash === off.hash || after.hash.startsWith(off.hash + '-')), r + ': after Reset no changed mark, the same set-up (the address may name it now)', JSON.stringify(after));
    }
    const lost = bare.filter(x => x.indexOf('-') > 0 && !/ \(chosen in /.test(x));
    ok(!lost.length, 'Reset set-up: a set-up opened by its own address is the one the switcher names', lost.join(', '));
    if (!some) ok(tried >= 70, 'Reset set-up: at least 70 set-ups changed and judged (' + tried + ' of ' + all.length + ')');
    note('Reset set-up: with no control of their own in the dock: ' + (empty.join(', ') || 'none') + '; choices that open another set-up: ' + ([...opens.keys()].join(', ') || 'none'));
    note('Reset set-up: ' + restored + ' set-ups restored by Reset; offered no Reset after the change: ' + (without.join(', ') || 'none') + '; no set-up chosen (so no Reset, as before): ' + (bare.join(', ') || 'none'));
    ok(s.errors().length === 0, 'Reset set-up: no script error', s.errors().slice(0, 3));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ 3b. the phone sheet's Reset follows Reset set-up
if (want('reset') && !some) {
  const s = await B.launch({ width: 375, height: 812, dpr: 1 });
  const ST = id => `(() => { const a = document.getElementById('${id}-setup-reset'), b = document.getElementById('${id}-sheet-reset'); return { setupReset: !!a && !a.hidden, sheetReset: !!b && !b.hidden && b.getClientRects().length > 0, sheet: BL.ui.controlsSheet.isOpen(), hash: location.hash }; })()`;
  const foldTwice = async id => { for (let i = 0; i < 2; i++) { await s.eval(`(() => { const g = document.getElementById('${id}-sheet-fold'); if (g) g.click(); return !!g; })()`); await s.wait(400); } };
  try {
    await start(s);
    for (const [route, id, pick] of [['accel', 'accel', ''], ['machines-room', 'machines', 'view'], ['machines-room', 'machines', 'choice']]) {
      if (pick) await go(s, 'home', 900);
      await go(s, route, 2500);
      await s.eval('window.scrollTo(0, 0)');
      if (pick === 'view') { await tap(s, '#machines-view-gallery'); await s.wait(1200); }
      await tap(s, '#tab-controls'); await s.wait(700);
      if (pick === 'choice') {
        await s.eval("(() => { const e = document.querySelector('.wb-rail [role=radiogroup] [role=radio][aria-checked=false]'); if (e) e.setAttribute('data-pk', '1'); return !!e; })()");
        await tap(s, '[data-pk]'); await s.wait(1200);
      }
      const a = await J(s, ST(id));
      await foldTwice(id);
      const b = await J(s, ST(id));
      ok(a.sheet && b.sheet && a.sheetReset === a.setupReset && b.sheetReset === b.setupReset, route + ' at 375: the sheet\'s Reset shows only with Reset set-up, also after the sheet folds and unfolds', JSON.stringify([a, b]));
      if (pick === 'view') ok(!b.setupReset && !b.sheetReset, route + ' at 375: after a view change the kit cannot restore, so neither Reset shows', JSON.stringify(b));
      if (pick === 'choice') ok(b.setupReset && b.sheetReset, route + ' at 375: after another choice in the dock (the arc direction) the set-up can be put back, so both Resets show', JSON.stringify(b));
      await s.eval('BL.ui.controlsSheet.close({ focus: false })'); await s.wait(300);
    }
    ok(s.errors().length === 0, 'sheet Reset at 375: no script error', s.errors().slice(0, 3));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ 3c. the first change in the dock
if ((want('reset') && !some) || want('first')) {
  // what the dock holds: the value of every kit control by its id, and what stands in every box, list and slider (the geometry viewer
  // keeps the ids off its controls, so there only these tell); not a guess in a prediction box
  const VALS = `(() => { const o = {}; for (const e of document.querySelectorAll('.wb-rail [id]')) if (typeof e.set === 'function' && Object.getOwnPropertyDescriptor(e, 'value')) { try { o[e.id] = JSON.stringify(e.value); } catch (x) { o[e.id] = String(e.value); } }
    for (const e of document.querySelectorAll('.wb-rail input[id], .wb-rail select[id], .wb-rail textarea[id]')) if (!/^(search|file)$/.test(e.type) && !e.closest('.ui-predict')) o['box ' + e.id] = e.type === 'checkbox' || e.type === 'radio' ? String(e.checked) : e.value; return o; })()`;
  const SEEN = `(() => { const o = document.querySelector('.setup-open'), wb = o && (o.closest('.wrap.wb') || document.querySelector('.wrap.wb')); if (!wb) return null; const r = document.getElementById(wb.id + '-setup-reset'); return { id: wb.id, mark: /, changed/.test(o.getAttribute('aria-label') || ''), reset: !!r && !r.hidden, hash: location.hash }; })()`;
  const UNFOLD = "(() => { document.querySelectorAll('.wb-rail details').forEach(d => { d.open = true; }); document.querySelectorAll('.wb-rail [aria-expanded=false]').forEach(b => { if (!b.getAttribute('aria-haspopup') && !/toggle|fold/.test(b.id)) b.click(); }); return true; })()";
  const off = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]).map(k => k + ': ' + a[k] + ' -> ' + b[k]);
  const REBUILD = [['linac-x6', '#linac-beam-mv10', '#linac-fff-out'], ['tank-pdd6', '#tank-type-cross', '#tank-mode-step'], ['dosimetry-photon398', '#dos-rad-electron', '#dos-proto-tg51']];
  // a press is a click, or, with the name of a key behind it, that key on the control (the kind of beam is a list: No flattening filter
  // comes after Photons, and its beams are shown once it is chosen)
  const WIDE = [['beams-x6pdd', '#beams-kind ArrowDown', '#beams-m-x10fff'], ['beams-x6pdd', '#beams-m-x10'], ['mrphys-contrast-t1w', '#mrphys-contrast-quick-pdw', '#mrphys-contrast-quick-t2w'], ['tps-lung', '#tps-beam-add'],
    ['imaging-contrast', '#mr-seq-gre', '#mr-p-flair'], ['imaging-kspace', '#ks-mode-under'], ['imaging-registration', '#reg-noise-006']];
  for (const [w, hh] of [[1440, 900], [375, 812]]) {
    const s = await B.launch({ width: w, height: hh, dpr: 1 }), phone = w < 500;
    const use = async p => { const [sel, key] = p.split(' '); if (!key) return tap(s, sel); const on = await s.eval("(() => { const e = document.querySelector('" + sel + "'); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.focus(); return document.activeElement === e; })()"); if (on) await press(s, key); return on; };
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
          ok(await use(p), r + ' at ' + w + ': ' + p + ' is there to press'); await s.wait(700);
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
        await go(s, 'about', 250); await go(s, 'imaging-contrast', 1800);
        ok(await tap(s, '#imaging-tab-kspace'), 'imaging: the k-space topic is there to press'); await s.wait(700);
        const a = await J(s, SEEN);
        const moved = await s.eval("(() => { const e = Array.from(document.querySelectorAll('#imaging-rail input[type=range]')).find(x => x.getClientRects().length && !x.disabled); if (!e) return ''; e.scrollIntoView({ block: 'center' }); e.focus(); return e.id || 'a slider'; })()");
        const v0 = await J(s, VALS);
        for (let i = 0; i < 2; i++) await press(s, 'ArrowRight');
        await s.wait(500);
        const b = await J(s, SEEN), d = off(v0, await J(s, VALS));
        ok(!!moved && a && b && a.reset && !a.mark && b.reset && b.mark && d.length > 0 && a.hash === '#imaging-kspace', 'imaging: a topic opened by its tab offers Reset set-up, and a change marks it', JSON.stringify([a, b, moved, d.slice(0, 3)]));
        await tap(s, '.setup-open'); await s.wait(300); await tap(s, '#imaging-setup-reset'); await s.wait(2100);
        const left = off(v0, await J(s, VALS)), z = await J(s, SEEN);
        ok(!left.length && z && !z.mark && z.hash === a.hash, 'imaging: Reset set-up puts the controls of that topic back', JSON.stringify([left.slice(0, 5), z]));
      }
      if (!phone) {
        // the experiments of the detector lab are set-ups that open one after another in place: the mark stays with the one that was changed
        await ready('detectors-saturation');
        const a = await J(s, SEEN), v0 = await J(s, VALS), other = async id => { const on = await tap(s, id); await s.wait(900); await s.eval(UNFOLD); await s.wait(200); return on; };
        ok(await use('#det-ion-chamber ArrowDown'), 'detectors-saturation: the list of chambers is there'); await s.wait(700);
        const b = await J(s, SEEN), v1 = await J(s, VALS);
        ok(a && b && !a.mark && b.mark && off(v0, v1).length > 0, 'detectors-saturation: another chamber marks the set-up', JSON.stringify([a, b, off(v0, v1).slice(0, 3)]));
        ok(await other('#det-ion-exp-jaffe'), 'detectors-saturation: the other experiments are there to choose');
        const c = await J(s, SEEN);
        ok(c && c.hash !== a.hash && c.reset && !c.mark, 'detectors: an experiment opened beside a changed one offers Reset set-up and is not marked', JSON.stringify(c));
        await other('#det-ion-exp-sat');
        const e = await J(s, SEEN), back = off(v1, await J(s, VALS));
        ok(e && e.hash === a.hash && e.reset && e.mark && !back.length, 'detectors: back at the changed one, the chamber chosen there and its mark are still there', JSON.stringify([e, back.slice(0, 3)]));
        await tap(s, '.setup-open'); await s.wait(300); await tap(s, '#det-wb-setup-reset'); await s.wait(2100); await s.eval(UNFOLD); await s.wait(300);
        const left = off(v0, await J(s, VALS)), z = await J(s, SEEN);
        ok(!left.length && z && !z.mark && z.hash === a.hash, 'detectors-saturation: Reset set-up then puts the first chamber back, and the mark goes', JSON.stringify([left.slice(0, 3), z]));
        // the MLC lab names a set-up for each page its dock can show: one chosen there with nothing changed has its Reset like one opened by its address
        await ready('mlc-leaf'); const on = await other('#mlc-mode-tongue'), g0 = await J(s, SEEN), w0 = await J(s, VALS), moved = await use('#mlc-endr-range ArrowRight'); await s.wait(700);
        const g1 = await J(s, SEEN), w1 = off(w0, await J(s, VALS)); await tap(s, '.setup-open'); await s.wait(300); await tap(s, '#mlc-setup-reset'); await s.wait(2100); await s.eval(UNFOLD); await s.wait(300);
        const g2 = await J(s, SEEN), w2 = off(w0, await J(s, VALS));
        ok(on && moved && g0 && g0.hash === '#mlc-tongue' && g0.reset && !g0.mark && g1.mark && w1.length > 0 && g2.hash === g0.hash && !g2.mark && !w2.length, 'mlc: a page chosen in the dock offers Reset set-up, a change marks it, and Reset puts it back', JSON.stringify([on, moved, g0, g1, w1.slice(0, 2), g2, w2.slice(0, 2)]));
      }
      if (!phone) {
        const opened = async () => { await tap(s, '.setup-open'); await s.wait(300); };
        // an arrow key on a choice whose page builds the dock again, then Reset set-up by keys alone
        await ready('linac-x6');
        const k0 = await J(s, VALS);
        await s.eval("document.getElementById('linac-beam-mv6').focus()"); await press(s, 'ArrowRight'); await s.wait(700);
        const k1 = await J(s, SEEN), kd = off(k0, await J(s, VALS));
        ok(kd.length > 0 && k1.mark, 'linac-x6: an arrow key on the beam choice marks the set-up at once', JSON.stringify([k1, kd.slice(0, 2)]));
        await s.eval("document.querySelector('.setup-open').focus()"); await press(s, 'Enter'); await s.wait(400); await press(s, 'Tab'); await s.wait(200);
        const kf = await J(s, "({ id: document.activeElement && document.activeElement.id, open: document.querySelector('.setup-open').getAttribute('aria-expanded') })");
        ok(kf.id === 'linac-setup-reset' && kf.open === 'true', 'the open list of set-ups: Tab reaches Reset set-up and the list stays open', JSON.stringify(kf));
        await press(s, 'Enter'); await s.wait(2100); await s.eval(UNFOLD); await s.wait(300);
        const k2 = off(k0, await J(s, VALS)), k3 = await J(s, SEEN);
        ok(!k2.length && !k3.mark, 'linac-x6: Reset set-up by Enter puts every control back', JSON.stringify([k2.slice(0, 3), k3]));
        // an arc the page plays
        await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
        await ready('machines-room');
        const m0 = await J(s, VALS); await tap(s, '.wb-rail-title');
        const held = async sel => {      // a press as long as a hand's
          const r = await J(s, "(() => { const e = document.querySelector(" + JSON.stringify(sel) + "); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()");
          await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none', buttons: 0, clickCount: 0 });
          await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await s.wait(180);
          await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
        };
        const find = re => s.eval("(() => { document.querySelectorAll('[data-pl]').forEach(e => e.removeAttribute('data-pl')); const b = Array.from(document.querySelectorAll('.wb-toolbar button')).find(e => " + re + ".test((e.getAttribute('aria-label') || '') + ' ' + e.textContent) && e.getClientRects().length); if (b) b.setAttribute('data-pl', '1'); return !!b; })()");
        ok(await find('/play/i'), 'machines-room: the arc has its Play button'); await tap(s, '[data-pl]'); await s.wait(1000);
        const p0 = await J(s, VALS); await held('.wb-rail-title'); await s.wait(500);
        const p1 = off(p0, await J(s, VALS)), p2 = await J(s, SEEN);
        ok(p1.length > 0 && !p2.mark, 'machines-room: a press in the dock while the arc plays does not mark the set-up', JSON.stringify([p1.slice(0, 2), p2]));
        const fold = await s.eval("(() => { const b = Array.from(document.querySelectorAll('.wb-rail button[aria-expanded], .wb-rail summary')).find(e => e.getClientRects().length); if (b) b.focus(); return !!b; })()");
        await press(s, 'Enter'); await s.wait(300); await press(s, 'Enter'); await s.wait(400); const p3 = await J(s, SEEN);
        ok(fold && !p3.mark, 'machines-room: a group folded by Enter while the arc plays does not mark it either', JSON.stringify([fold, p3]));
        await find('/pause|stop/i'); await tap(s, '[data-pl]'); await s.wait(600);
        await tap(s, '.wb-rail-title'); await s.wait(500);
        const m1 = off(m0, await J(s, VALS)), m2 = await J(s, SEEN);
        ok(m1.length > 0 && m2.reset && !m2.mark, 'machines-room: the arc has moved a control, and that alone does not mark the set-up', JSON.stringify([m1.slice(0, 2), m2]));
        await opened(); await tap(s, '#' + m2.id + '-setup-reset'); await s.wait(2300); await s.eval(UNFOLD); await s.wait(300);
        const m3 = off(m0, await J(s, VALS)); ok(!m3.length, 'machines-room: Reset set-up puts the played control back', m3.slice(0, 3).join('; '));
        // shielding: no kit control in its dock, but the page puts its own back
        await go(s, 'about', 250); await go(s, 'shielding-maze', 1800);
        const box = "(() => { const e = document.getElementById('shield-m_U'); return e ? e.value : null; })()", b0 = await J(s, box), h0 = await J(s, SEEN);
        await s.eval("(() => { const e = document.getElementById('shield-m_U'); e.scrollIntoView({ block: 'center' }); e.focus(); e.select(); return true; })()");
        await s.send('Input.insertText', { text: '0.5' }); await press(s, 'Tab'); await s.wait(500);
        const b1 = await J(s, box), h1 = await J(s, SEEN); await opened(); await tap(s, '#' + h1.id + '-setup-reset'); await s.wait(2300);
        const b2 = await J(s, box);
        ok(h0.reset && !h0.mark && h1.reset && h1.mark && b1 !== b0 && b2 === b0, 'shielding-maze: a value typed on a tab marks the set-up, and Reset puts it back', JSON.stringify([b0, b1, b2, h1]));
        await go(s, 'about', 250); await go(s, 'shielding-example', 1800); await s.eval(UNFOLD); await s.wait(300);
        const pts = "(() => { const e = document.getElementById('shield-pts'); return e && e.closest('.wb-rail') ? e.value : null; })()", t0 = await J(s, pts);
        await s.eval("(() => { const e = document.getElementById('shield-pts'); e.scrollIntoView({ block: 'center' }); e.focus(); e.select(); return true; })()");
        await s.send('Input.insertText', { text: '60' }); await press(s, 'Tab'); await s.wait(600); const t1 = await J(s, pts), t2 = await J(s, SEEN);
        await opened(); await tap(s, '#' + t2.id + '-setup-reset'); await s.wait(2300); const t3 = await J(s, pts), t4 = await J(s, SEEN);
        ok(t0 && t1 === '60' && t2.mark && t2.reset && t3 === t0 && !t4.mark && t4.reset, 'shielding-example: a box in the dock marks the set-up, and Reset puts it back', JSON.stringify([t0, t1, t2, t3, t4]));
        // a guess is no change of the set-up
        await ready('linac-x6'); const guess = await s.eval("(() => { const e = document.querySelector('#view .ui-predict input'); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.focus(); return true; })()");
        await s.send('Input.insertText', { text: '12' }); await press(s, 'Tab'); await s.wait(500); const u1 = await J(s, SEEN);
        await tap(s, '#linac-beam-mv10'); await s.wait(700); const u2 = await J(s, SEEN);
        ok(guess && u1.reset && !u1.mark && u2.mark && u2.reset, 'linac-x6: a guess in the prediction box does not mark the set-up or take Reset away, a choice after it marks', JSON.stringify([guess, u1, u2]));
        // planning: one beam at a time in the dock
        const beam = async n => { await s.eval("(() => { document.querySelectorAll('[data-bm]').forEach(e => e.removeAttribute('data-bm')); const b = Array.from(document.querySelectorAll('.wb-rail button')).filter(e => e.getClientRects().length && /^(beam )?" + n + "\\b/i.test(e.textContent.trim()) && !/remove/i.test(e.textContent + (e.getAttribute('aria-label') || '')))[0]; if (b) b.setAttribute('data-bm', '1'); return !!b; })()"); const r = await tap(s, '[data-bm]'); await s.wait(700); return r; };
        await ready('tps-opposed'); const q0 = await J(s, VALS); const two = await beam(2), look = await J(s, SEEN);
        ok(two && !look.mark, 'tps-opposed: a look at beam 2 does not mark the set-up', JSON.stringify(look));
        await s.eval("(() => { const r = document.getElementById('tps-b-gantry-range') || document.getElementById('tps-b-gantry'); r.scrollIntoView({ block: 'center' }); r.focus(); return true; })()"); for (let i = 0; i < 3; i++) await press(s, 'ArrowRight'); await s.wait(500);
        const q1 = await J(s, SEEN), one = await beam(1), q2 = off(q0, await J(s, VALS)); await tap(s, '.wb-rail-title'); await s.wait(500); const q3 = await J(s, SEEN);
        ok(two && one && q1.mark && !q2.length && q3.mark, 'tps-opposed: with beam 1 shown again the mark stays, as beam 2 differs', JSON.stringify([two, one, q1, q2, q3]));
        await ready('tps-opposed'); await tap(s, '#tps-beam-rm-1'); await s.wait(700); const rm = await J(s, SEEN);
        await opened(); await tap(s, '#' + rm.id + '-setup-reset'); await s.wait(2100); await s.eval(UNFOLD); await s.wait(300);
        const back2 = await s.eval("document.querySelectorAll('[id^=tps-beam-rm-]').length"), rn = await J(s, SEEN);
        ok(rm.mark && back2 === 2 && !rn.mark, 'tps-opposed: beam 2 taken away marks the set-up, and Reset brings it back', JSON.stringify([rm, back2, rn]));
        {
          // the beam model is fitted after the press: marked when it is there, with no second press
          await ready('tps-lung'); await s.eval("(() => { const e = document.getElementById('tps-b-model'); e.scrollIntoView({ block: 'center' }); e.focus(); return true; })()"); await press(s, 'ArrowDown'); let bm = null;
          for (let i = 0; i < 24; i++) { await s.wait(250); bm = await J(s, SEEN); if (bm.mark) break; }
          ok(bm && bm.mark && bm.reset, 'tps-lung: another beam model marks the set-up when it is fitted, with no second press', JSON.stringify(bm));
          // typed back, ticked back, guessed in between: nothing differs, so the mark goes
          const type = async (id, t) => { await s.eval("(() => { const e = document.getElementById('" + id + "'); e.scrollIntoView({ block: 'center' }); e.focus(); if (e.select) e.select(); return true; })()"); await s.send('Input.insertText', { text: t }); await press(s, 'Tab'); await s.wait(500); return (await J(s, SEEN)).mark; };
          await ready('shielding-example'); const p1 = await type('shield-pts', '60'), p2 = await type('shield-pts', '40'); ok(p1 && !p2, 'shielding-example: a number typed back takes the mark away', JSON.stringify([p1, p2]));
          await ready('tps-opposed'); await tap(s, '#tps-tab-patient'); await s.wait(600); const opt = await s.eval("(document.querySelector('.wb-rail [id^=tps-opt-]') || {}).id || ''"); await tap(s, '#' + opt); await s.wait(600); const h1 = await J(s, SEEN); await tap(s, '#' + opt); await s.wait(600); const h2 = await J(s, SEEN);
          ok(!!opt && h1.mark && !h2.mark, 'tps-opposed: an option of the patient ticked and unticked takes the mark away', JSON.stringify([opt, h1, h2]));
          await ready('linac-x6'); await tap(s, '#linac-beam-mv10'); await s.wait(700); const k1 = await J(s, SEEN), g0 = await s.eval("(() => { const e = document.querySelector('#view .ui-predict input'); return e ? e.id : ''; })()"); await type(g0, '15');
          const lk = await s.eval("(() => { const b = Array.from(document.querySelectorAll('#view .ui-predict button')).find(x => /lock/i.test(x.textContent)); if (b) b.setAttribute('data-lk', '1'); return !!b; })()"); await tap(s, '[data-lk]'); await s.wait(400); await tap(s, '#linac-beam-mv6'); await s.wait(700); const k2 = await J(s, SEEN);
          ok(!!g0 && lk && k1.mark && !k2.mark, 'linac-x6: a guess locked in between does not keep the mark once the energy is back', JSON.stringify([g0, lk, k1, k2]));
          // a tick box pressed by an access key, with no other key or press in the workbench before (as a screen reader does it)
          await go(s, 'about', 250); await go(s, 'tank-pdd6', 1800); await s.eval("(() => { document.getElementById('tank-shift').setAttribute('accesskey', 'j'); document.activeElement && document.activeElement.blur(); return true; })()");
          const sh = () => s.eval("document.getElementById('tank-shift').checked"), a0 = await sh(); const kj = { key: 'j', code: 'KeyJ', windowsVirtualKeyCode: 74, nativeVirtualKeyCode: 74, modifiers: 1, unmodifiedText: 'j' };
          await s.send('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, kj)); await s.send('Input.dispatchKeyEvent', Object.assign({ type: 'char', text: 'j' }, kj)); await s.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, kj)); await s.wait(500);
          const a1 = await sh(), b1 = await J(s, SEEN); await tap(s, '.setup-open'); await s.wait(300); await tap(s, '#' + b1.id + '-setup-reset'); await s.wait(2100); const a2 = await sh(), b2 = await J(s, SEEN);
          ok(a1 !== a0 && b1.mark && a2 === a0 && !b2.mark, 'tank-pdd6: a tick box pressed by an access key as the very first thing marks the set-up, and Reset puts it back', JSON.stringify([a0, a1, a2, b1, b2]));
          // a number half typed is no change yet
          await ready('tank-pdd6'); await s.eval("(() => { const e = document.getElementById('tank-fx'); e.scrollIntoView({ block: 'center' }); e.focus(); e.select(); return true; })()"); const half = [];
          for (const c of '12') { await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key: c, code: 'Digit' + c, text: c, windowsVirtualKeyCode: c.charCodeAt(0) }); half.push((await J(s, SEEN)).mark); await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: c, code: 'Digit' + c, windowsVirtualKeyCode: c.charCodeAt(0) }); await s.wait(120); half.push((await J(s, SEEN)).mark); }
          await press(s, 'Tab'); await s.wait(500); const full = (await J(s, SEEN)).mark; ok(!half.includes(true) && full, 'tank-pdd6: a number marks the set-up when it is entered, not while it is typed', JSON.stringify([half, full]));
          // the controls are back, but the dock reads otherwise: the filter goes with the beam quality and does not come back by itself
          await ready('kv-own'); const kq = await s.eval("(() => { const e = Array.from(document.querySelectorAll('.wb-rail select')).find(x => Array.from(x.options).some(o => /150\\skV/.test(o.text))); return e ? e.id : ''; })()"), step = async up => { await s.eval("(() => { const e = document.getElementById('" + kq + "'); e.scrollIntoView({ block: 'center' }); e.focus(); return true; })()"); await press(s, up ? 'ArrowUp' : 'ArrowDown'); await s.wait(600); };
          const kv0 = await s.eval("document.getElementById('" + kq + "').value"), t0 = await s.eval("document.querySelector('.wb-rail').textContent"); await step(false); const kv1 = await s.eval("document.getElementById('" + kq + "').value"), m1 = (await J(s, SEEN)).mark; await step(true); const kv2 = await s.eval("document.getElementById('" + kq + "').value"), t2 = await s.eval("document.querySelector('.wb-rail').textContent"); let m2 = (await J(s, SEEN)).mark;
          for (let i = 0; i < 8 && m2 !== (t2 !== t0); i++) { await s.wait(250); m2 = (await J(s, SEEN)).mark; }      // (the kit looks at the dock a frame after the key; on a busy machine that frame can be late)
          ok(!!kq && kv1 !== kv0 && kv2 === kv0 && m1 && m2 === (t2 !== t0), 'kv-own: the quality is put back, and the mark goes only if the dock reads as before', JSON.stringify([kq, kv0, kv1, kv2, m1, m2, t2 !== t0]));
          // a calibration that the CT section stores is no change of the plan
          await ready('tps-opposed'); await tap(s, '.wb-rail-title'); await s.wait(200); const had = await s.eval("JSON.stringify(BL.store.get('ctcal', null))"); await s.eval("BL.store.set('ctcal', { points: [[-1000, 0], [0, 1], [1200, 1.6]], kvp: 120, when: '2026-01-01' })"); await tap(s, '.wb-rail-title'); await s.wait(400);
          const c1 = await J(s, SEEN); await s.eval("BL.store.set('ctcal', null)"); ok(!c1.mark && c1.reset, 'tps-opposed: a calibration stored by the CT section does not mark the plan', JSON.stringify([had, c1]));
          // after a reload and Back there is no record of the set-up: planning puts it back by itself, so Reset is offered
          await go(s, 'about', 250); await go(s, 'tps-opposed', 1500); await go(s, 'tps-lung', 1500); await s.eval('BL.store.flush()'); await s.send('Page.reload'); await s.wait(2600);
          const beams = "(() => { document.querySelectorAll('.wb-rail details').forEach(d => { d.open = true; }); return document.querySelectorAll('[id^=tps-beam-rm-]').length; })()", n0 = await s.eval(beams);
          await s.eval('history.back()'); await s.wait(2400); const n1 = await s.eval(beams), r1 = await J(s, SEEN); await tap(s, '#tps-beam-add'); await s.wait(700); const r2 = await J(s, SEEN);
          ok(r1.hash === '#tps-opposed' && r1.reset && !r1.mark && r2.mark && r2.reset, 'tps-opposed after a reload and Back: Reset set-up is offered, and a change is marked', JSON.stringify([r1, r2]));
          ok(n0 === 1 && n1 === 2, 'tps-opposed after a reload and Back: the plan is the opposed pair the page names, not the one of tps-lung that was open last', JSON.stringify([n0, n1]));
          // the same without a reload: a plan of this set-up that was changed comes back with the change, and is marked
          await go(s, 'about', 250); await go(s, 'tps-opposed', 1500); await s.eval(beams); await tap(s, '#tps-beam-add'); await s.wait(700); await go(s, 'about', 600); await s.eval('history.back()'); await s.wait(2000);
          const n2 = await s.eval(beams), r3 = await J(s, SEEN); ok(n2 === 3 && r3.hash === '#tps-opposed' && r3.reset && r3.mark, 'tps-opposed, changed, left and gone back to: the third beam is still there, and the set-up is marked', JSON.stringify([n2, r3]));
          // the boxes a page made itself: a number that was entered marks, typed back it does not
          await ready('uncert-roc'); const c5 = await J(s, SEEN), e1 = await type('un-rc-prev', '12'), e2 = await type('un-rc-prev', '5'); await s.eval("document.getElementById('un-rc-thr').focus()"); await press(s, 'ArrowRight'); await s.wait(400); const e3 = (await J(s, SEEN)).mark;
          ok(c5.reset && !c5.mark && e1 && !e2 && e3, 'uncert-roc: a number entered in a box of the page\'s own marks the set-up, typed back it takes the mark away, and a step of its slider marks', JSON.stringify([c5, e1, e2, e3]));
          // a list of several: the order they were taken in is no change; an open help text is none
          await ready('mrphys-contrast-t1w'); await tap(s, '.wb-rail-title'); await s.wait(200); const tis = await s.eval("(() => { const l = Array.from(document.querySelectorAll('#mrphys-contrast-shown button')).filter(b => b.getAttribute('aria-pressed') === 'true'); return l.length > 1 ? l[0].id : ''; })()");
          await tap(s, '#' + tis); await s.wait(500); const g1 = await J(s, SEEN); await tap(s, '#' + tis); await s.wait(500); const g2 = await J(s, SEEN);
          ok(!!tis && g1.mark && !g2.mark, 'mrphys-contrast: a tissue taken off marks the set-up, put on again it does not', JSON.stringify([tis, g1, g2]));
          await go(s, 'about', 250); await go(s, 'xray-ct-body', 1800); await s.eval("(() => { const e = Array.from(document.querySelectorAll('.wb-rail .ui-help')).find(x => x.getClientRects().length); if (e) e.setAttribute('data-hp', '1'); return !!e; })()"); await tap(s, '[data-hp]'); await s.wait(300); const pop = await s.eval("!!document.querySelector('.wb-rail .ui-pop:not([hidden])')");
          await tap(s, '#xray-ct-kvp-80'); await s.wait(500); const g3 = await J(s, SEEN), kv = await s.eval("(() => { const v = BL.PRESETS.xray.find(p => p.id === 'ct-body'); return !!v; })()"); await tap(s, '#xray-ct-kvp-120'); await s.wait(500); const g4 = await J(s, SEEN);
          ok(pop && kv && g3.mark && !g4.mark, 'xray-ct-body: with a help text open before, another tube potential marks the set-up and the old one takes the mark away', JSON.stringify([pop, g3, g4]));
        }
        // the mark goes when no value differs any more
        await ready('dosimetry-photon398'); const d0 = await J(s, VALS);
        await tap(s, '#dos-rad-electron'); await s.wait(700); const d1 = await J(s, SEEN);
        await tap(s, '#dos-setup-next'); await s.wait(1800); await s.eval('history.back()'); await s.wait(2300); await s.eval(UNFOLD); await s.wait(300);
        const d2 = off(d0, await J(s, VALS)), d3 = await J(s, SEEN);
        await ready('machines-room'); const y0 = await J(s, VALS); await s.eval("(() => { const r = document.getElementById('machines-room-g-range'); r.scrollIntoView({ block: 'center' }); r.focus(); return true; })()");
        await press(s, 'ArrowRight'); await s.wait(400); const y1 = await J(s, SEEN); await press(s, 'ArrowLeft'); await s.wait(400); const y2 = off(y0, await J(s, VALS)), y3 = await J(s, SEEN);
        ok(y1.mark && !y2.length && !y3.mark, 'machines-room: the gantry moved and moved back by keys takes the mark away at once', JSON.stringify([y1, y2, y3]));
        ok(d1.mark && d3.hash === '#dosimetry-photon398' && d3.mark === d2.length > 0, 'dosimetry: after Back the mark stands only while a value differs', JSON.stringify([d1.mark, d2.slice(0, 3), d3]));
        await ready('mrphys-contrast-t1w'); await tap(s, '#mrphys-contrast-quick-pdw'); await s.wait(600); const r1 = await J(s, SEEN);
        await tap(s, '.setup-open'); await s.wait(300); await tap(s, '#mrphys-lab-setup-reset'); await s.wait(1900); const r2 = await J(s, SEEN);
        ok(r1.mark && !r2.mark, 'mrphys-contrast: Reset set-up takes the mark away there too', JSON.stringify([r1, r2]));
        // a choice in the toolbar, and a button in the analysis, that change values in the dock
        await ready('geom-farmer'); await tap(s, '#geom-view-xray'); await s.wait(1800);
        const x0 = await J(s, VALS); await tap(s, '#geom-energy-set-6'); await s.wait(700); const x1 = off(x0, await J(s, VALS)), x2 = await J(s, SEEN);
        ok(x1.length > 0 && x2.mark, 'geom-farmer, X-ray view: an energy chosen in the toolbar marks the set-up at once', JSON.stringify([x1.slice(0, 3), x2]));
        await ready('xray-tube-80'); const c0 = await J(s, VALS);
        const cu = await s.eval("(() => { const b = Array.from(document.querySelectorAll('#view button')).find(e => /^Add 0\\.2 mm copper/.test(e.textContent.trim()) && e.getClientRects().length); if (b) b.setAttribute('data-cu', '1'); return !!b; })()");
        if (cu) await tap(s, '[data-cu]'); await s.wait(600); const c1 = off(c0, await J(s, VALS)), c2 = await J(s, SEEN);
        await opened(); await tap(s, '#' + c2.id + '-setup-reset'); await s.wait(2100); await s.eval(UNFOLD); await s.wait(300); const c3 = off(c0, await J(s, VALS)), c4 = await J(s, SEEN);
        ok(cu && c1.length > 0 && c2.mark && !c3.length && !c4.mark, 'xray-tube-80: a button in the analysis that adds copper marks the set-up at once, and Reset takes it out', JSON.stringify([cu, c1, c2, c3, c4]));
        // two changes, one of them in a control only the X-ray view shows; the other one is undone
        await ready('geom-farmer'); await tap(s, '#geom-view-solid'); await s.wait(900); await tap(s, '.wb-rail-title'); await s.wait(300);      // the page keeps the view of the last visit
        const slide = async (id, k, times) => { await s.eval("(() => { const r = document.getElementById('" + id + "-range'); r.scrollIntoView({ block: 'center' }); r.focus(); return true; })()"); for (let i = 0; i < times; i++) await press(s, k); await s.wait(500); };
        const w1 = await J(s, VALS); await slide('geom-cut-pos', 'ArrowRight', 3); const w2 = await J(s, SEEN);
        await tap(s, '#geom-view-xray'); await s.wait(1800); const w3 = await J(s, VALS); await slide('geom-energy', 'ArrowRight', 3); const w4 = await J(s, VALS);
        await tap(s, '#geom-view-solid'); await s.wait(900); await slide('geom-cut-pos', 'ArrowLeft', 3); await tap(s, '.wb-rail-title'); await s.wait(500); const w5 = await J(s, SEEN), w6 = off(w1, await J(s, VALS));
        await tap(s, '#geom-view-xray'); await s.wait(1800); await opened(); await tap(s, '#geom-setup-reset'); await s.wait(2600); if (!(await s.eval("!!document.getElementById('geom-energy')"))) { await tap(s, '#geom-view-xray'); await s.wait(1800); }
        const w7 = await J(s, VALS);
        const GE = 'box geom-energy'; ok(w2.mark && w3[GE] && w3[GE] !== w4[GE] && !w6.length && w5.mark && w7[GE] === w3[GE], 'geom-farmer: a change only the X-ray view shows keeps the mark, is not taken for the set-up, and Reset there puts it back', JSON.stringify([w2, w3[GE], w4[GE], w6, w5, w7[GE]]));
        // a changed control that another view hides
        await ready('geom-farmer'); await tap(s, '#geom-view-xray'); await s.wait(1800); await tap(s, '.wb-rail-title'); await s.wait(400);
        const g0 = await J(s, VALS);
        await s.eval("(() => { const r = document.getElementById('geom-level-range'); r.scrollIntoView({ block: 'center' }); r.focus(); return true; })()");
        await press(s, 'ArrowRight'); await press(s, 'ArrowRight'); await s.wait(500);
        const g1 = off(g0, await J(s, VALS)), g2 = await J(s, SEEN);
        await tap(s, '#geom-view-solid'); await s.wait(900);
        const g3 = await J(s, VALS), g4 = await J(s, SEEN);
        ok(g1.length > 0 && g2.mark && Object.keys(g3).length < Object.keys(g0).length && g4.mark, 'geom-farmer: the mark stays while another view hides the changed control', JSON.stringify([g1.slice(0, 2), g2, Object.keys(g3).length, Object.keys(g0).length, g4]));
        // one choice in two groups, on a page that keeps the trainee's choice
        await s.eval(`(() => { const got = BL.zzGot = []; let v = 'y', wb = null;
          BL.addPresets('zzfam', [{ id: 'one', title: 'One' }, { id: 'two', title: 'Two' }]); BL.addSection('physics', 'zzfam', 'Two groups', 99);
          BL.views.zzfam = { enter(r, arg) {
            wb = BL.ui.workbench({ id: 'zzfam', eyebrow: 'Test', title: 'Two groups', stageTitle: 'Nothing', purpose: 'A page made for a test.', presets: { view: 'zzfam', current: arg } }); r.appendChild(wb.root);
            const draw = () => { BL.clear(wb.rail); for (const [id, x] of [['a', 'x'], ['b', 'y']]) wb.rail.appendChild(BL.ui.seg({ id: 'zzfam-' + id, label: 'Group ' + id, items: [[x, x.toUpperCase()]], value: v === x ? v : null, onChange: n => { got.push(n); v = n; draw(); } })); };
            draw(); }, leave() { wb = null; } }; return true; })()`);
        await ready('zzfam-one'); await tap(s, '.wb-rail-title'); await s.wait(300);
        const f0 = await J(s, VALS); await tap(s, '#zzfam-a-x'); await s.wait(500);
        const f1 = await J(s, SEEN), f2 = off(f0, await J(s, VALS)); await opened(); await tap(s, '#zzfam-setup-reset'); await s.wait(2100);
        const f3 = off(f0, await J(s, VALS)), f4 = await J(s, 'BL.zzGot');
        ok(f1 && f1.mark && f2.length === 2 && !f3.length && f4.indexOf(null) < 0, 'a choice in two groups: Reset set-up sets the group that has the choice, and never sets a group to nothing', JSON.stringify([f1, f2, f3, f4]));
      }
      ok(s.errors().length === 0, 'the first change at ' + w + ': no script error', s.errors().slice(0, 3));
    } finally { await s.close(); }
  }
}

// ------------------------------------------------------------------ 3d. the place is kept when a page builds itself again
if (want('place')) {
  const AT = "(() => { const a = document.activeElement; return a && a !== document.body ? a.id || a.tagName : 'body'; })()";
  {
    const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
    try {
      await start(s);
      // again: the page builds its dock or itself again at this key, which is what is tried there. in place: the control stays where it
      // is and only its value changes, so that much is asked: each key gave it a new value (else a dead key would pass for a kept place)
      const FOCUS = id => "(() => { const e = document.getElementById('" + id + "'); if (!e) return false; for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true; e.focus(); return document.activeElement === e; })()";
      for (const [r, id, key, how] of [['iq-edge', 'iq-mtf-kind-edge', 'ArrowRight', 'again'], ['nm-cal-const', 'nm-cal-sub-const', 'ArrowRight', 'again'], ['linac-x6', 'linac-mode-x', 'ArrowRight', 'again'], ['chamber-fano', 'cav-gap-0_2', 'ArrowRight', 'in place'],
        ['brachy-sources', 'br-nuc-ir192', 'ArrowRight', 'in place'], ['small-own', 'small-mbeam', 'ArrowDown', 'in place'], ['tps-lung', 'tps-b-wedge', 'ArrowDown', 'again'], ['bench-atten', 'src-energy', 'ArrowDown', 'again']]) {
        await go(s, 'about', 250); await go(s, r, 1600); const WAS = "(() => { window.__was = document.activeElement; return window.__was.id; })()", NEW = "!!window.__was && !window.__was.isConnected";
        if (!(await s.eval(FOCUS(id)))) { ok(false, r + ': ' + id + ' takes the focus'); continue; }
        // the value of the control the focus was put on: the entry a list shows, the choice made in a group
        const list = key === 'ArrowDown', GOT = "(() => { const e = document.getElementById('" + id + "'), g = e && e.closest('[role=radiogroup]'); return !e ? '' : g ? (g.querySelector('[aria-checked=true]') || {}).id || '' : e.value; })()";
        const at = [], got = [await s.eval(GOT)]; let built = false;
        for (let i = 0; i < 2; i++) { await s.eval(WAS); await press(s, key); await s.wait(600); built = built || await s.eval(NEW); at.push(await s.eval(AT)); got.push(await s.eval(GOT)); }
        const good = at.every((x, i) => x === (list ? id : got[i + 1])), took = got[0] && got[1] && got[2] && got[1] !== got[0] && got[2] !== got[1];
        ok(good && took && (built || how !== 'again'), r + ': ' + key + ' twice on ' + id + ' gives it a new value each time' + (how === 'again' ? ', the page builds it again' : '') + ' and it keeps the focus', JSON.stringify([built, at, got]));
      }
      // a beam model that is fitted first: planning takes it into the plan when the fit ends, a while after the key. The list stands one
      // above the first model not fitted yet, so that the key chooses that one
      await go(s, 'about', 250); await go(s, 'tps-lung', 1600); const on = await s.eval(FOCUS('tps-b-model'));
      const fit = await s.eval("(() => { const e = document.getElementById('tps-b-model'), o = Array.from(e.options), i = o.findIndex((x, k) => k > 0 && !BL.tpscalc.fitted(x.value)); if (i < 0) return ''; e.value = o[i - 1].value; return o[i].value; })()");
      await press(s, 'ArrowDown'); const m = []; let done = -1;
      for (let i = 0; i < 40 && (done < 0 || i < done + 6); i++) { await s.wait(250); m.push(await s.eval(AT)); if (done < 0 && await s.eval("BL.tps.state().beams[0].beam === '" + fit + "' && BL.tpscalc.fitted('" + fit + "')")) done = i; }
      ok(on && !!fit && done >= 0 && m.every(x => x === 'tps-b-model') && await s.eval("document.getElementById('tps-b-model').value") === fit, 'tps-lung: a beam model that has to be fitted keeps the focus on the list until it is in the plan, and after', JSON.stringify([on, fit, done, m]));
      await s.eval(`(() => { let wb = null, kind = 'a'; window.BL.addPresets('zzplace', [{ id: 'one', title: 'One' }]); BL.addSection('physics', 'zzplace', 'Built again', 99);
        BL.views.zzplace = { enter(r, arg) { const make = () => { BL.clear(r); wb = BL.ui.workbench({ id: 'zzplace', eyebrow: 'Test', title: 'Built again', stageTitle: 'Nothing', purpose: 'A page made for a test.', presets: { view: 'zzplace', current: arg } }); r.appendChild(wb.root);
          const box = document.createElement('input'); box.type = 'text'; box.id = 'zzplace-box'; box.setAttribute('aria-label', 'A box'); box.value = kind; box.addEventListener('change', () => { kind = box.value; make(); });
          const late = document.createElement('button'); late.type = 'button'; late.id = 'zzplace-late'; late.textContent = 'Build later'; late.addEventListener('click', () => setTimeout(make, 700)); wb.rail.appendChild(late);
          const go = document.createElement('button'); go.type = 'button'; go.id = 'zzplace-go'; go.textContent = 'Build, then the other'; go.addEventListener('click', () => { make(); document.getElementById('zzplace-other').focus(); });
          const other = document.createElement('button'); other.type = 'button'; other.id = 'zzplace-other'; other.textContent = 'Other'; for (const e of [box, go, other]) wb.rail.appendChild(e); }; make(); }, leave() { wb = null; } }; return true; })()`);
      await go(s, 'zzplace-one', 1500); await tap(s, '#zzplace-box'); await s.send('Input.insertText', { text: 'b' }); await press(s, 'Enter'); await s.wait(500); const z1 = await s.eval(AT);
      await s.send('Input.insertText', { text: 'c' }); await tap(s, '.wb-rail-title'); await s.wait(500); const z2 = await s.eval(AT), z3 = await s.eval("document.getElementById('zzplace-box').value.length");
      await tap(s, '#zzplace-go'); await s.wait(500); const z4 = await s.eval(AT);
      await tap(s, '#zzplace-late'); await s.wait(1200); const z5 = await s.eval(AT); await tap(s, '#zzplace-late'); await s.wait(150); await tap(s, '.wb-rail-title'); await s.wait(1100); const z6 = await s.eval(AT);
      ok(z5 === 'zzplace-late' && z6 !== 'zzplace-late', 'a page that builds itself again some time after the press: the button has the focus again, but not once the trainee has pressed elsewhere', JSON.stringify([z5, z6]));
      ok(z1 === 'zzplace-box' && z2 !== 'zzplace-box' && z3 >= 2 && z4 === 'zzplace-other', 'a box entered with Enter keeps the focus, one left by a press beside it does not get it back, and a page that sets the focus itself is left alone', JSON.stringify([z1, z2, z3, z4]));
      ok(s.errors().length === 0, 'the place at 1440: no script error', s.errors().slice(0, 3));
    } finally { await s.close(); }
  }
  {
    const s = await B.launch({ width: 375, height: 812, dpr: 1 });
    try {
      await start(s);
      const ST = "(() => { const k = document.getElementById('tab-controls'), r = document.querySelector('.wb-rail'); return { key: k && k.getAttribute('aria-expanded'), sheet: r.classList.contains('is-sheet'), folded: r.classList.contains('is-folded'), mark: document.documentElement.getAttribute('data-sheet'), acts: r.querySelectorAll('.sheet-acts').length, at: " + AT + " }; })()";
      for (const [r, id] of [['iq-edge', 'iq-mtf-kind-slit'], ['nm-cal-const', 'nm-cal-sub-lin']]) {
        await go(s, 'about', 250); await go(s, r, 1600); await tap(s, '#tab-controls'); await s.wait(700); const a0 = await J(s, ST);
        await tap(s, '#' + id); await s.wait(700); const a1 = await J(s, ST); await tap(s, '#tab-controls'); await s.wait(600); const a2 = await J(s, ST); await tap(s, '#tab-controls'); await s.wait(600); const a3 = await J(s, ST);
        ok(a0.sheet && a1.sheet && !a1.folded && a1.key === 'true' && a1.mark === 'controls' && a1.acts === 1 && a1.at === id, r + ' at 375: a choice in the sheet that builds the page again leaves the sheet open, with the focus on the choice', JSON.stringify([a0, a1]));
        ok(!a2.sheet && a2.key === 'false' && a3.sheet && a3.key === 'true', r + ' at 375: then Controls closes the sheet with one press and opens it with the next', JSON.stringify([a2, a3]));
      }
      ok(s.errors().length === 0, 'the place at 375: no script error', s.errors().slice(0, 3));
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
      // both labs keep their controls in the dock since their sweep, so Controls opens the sheet with those controls in it
      const f = await J(s, `(() => { const k = document.getElementById('tab-controls'), c = Array.from(document.querySelectorAll('.wb-rail select, .wb-rail input, .wb-rail textarea, .wb-rail button[aria-pressed], .wb-rail [role=radio]')).filter(e => e.getClientRects().length); return { open: BL.ui.controlsSheet.isOpen(), side: BL.ui.controlsSheet.side(), exp: k.getAttribute('aria-expanded'), controls: c.length, inHead: !!(document.activeElement && document.activeElement.closest('.wb-head, header')) }; })()`);
      ok(f.open && f.side === 'bottom' && f.exp === 'true' && f.controls > 0 && !f.inHead, r + ' at 375: Controls opens the sheet with the page\'s own controls in it', JSON.stringify(f));
      await s.eval('BL.ui.controlsSheet.close({ focus: false })'); await s.wait(300);
    }
    await go(s, 'imaging', 1800);
    const ki = await J(s, KEY);
    ok(ki && !ki.hidden && !ki.void && ki.seen, 'imaging at 375: Controls is offered', JSON.stringify(ki));
    await s.eval('window.scrollTo(0, 0)'); await tap(s, '#tab-controls'); await s.wait(600);
    const fi = await J(s, FOCUS.replace("sheet: BL.ui.controlsSheet.isOpen() }", "sheet: BL.ui.controlsSheet.isOpen(), inDock: !!(a && a.closest('#imaging-rail')), controls: document.querySelectorAll('#imaging-rail input, #imaging-rail select, #imaging-rail [role=radio]').length }"));
    ok(fi.sheet && fi.inDock && fi.controls > 5, 'imaging at 375: Controls opens the sheet with the controls of the topic, the focus inside it', JSON.stringify(fi));
    await s.eval('BL.ui.controlsSheet.close({ focus: false })'); await s.wait(300);
    await go(s, 'home', 1800);
    const opened = await J(s, "(() => { const r = BL.ui.controlsSheet.open(document.getElementById('tab-controls')); const o = BL.ui.controlsSheet.isOpen(); if (o) BL.ui.controlsSheet.close({ focus: false }); return { r, o }; })()");
    ok(!opened.r && !opened.o, 'home at 375 (no controls): the kit never opens an empty controls sheet', JSON.stringify(opened));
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
