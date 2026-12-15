// Folded rails must not hide what a trainee is told to use (calm interface, stage 2).
// Real browser (the installed Chrome or Edge, headless, through its DevTools protocol, Node's own WebSocket: no package).
// For every section that folds its rail, it loads the section, then each set-up (preset), and lists the controls that the set-up or its
// first mission step NAMES and that are not visible: the "Try this" line and the first step of each mission for that set-up are searched
// for the label of every control in the page (a label under five letters is too common to count; the unit in brackets is dropped).
// A control that the set-up changes (against the section opened with no set-up) and that is hidden is listed as a note, not an offender.
//   node tools/calm_fold_check.mjs [section ...]        default: the sections that fold
//   BL_URL=http://127.0.0.1:8791/preview.html           the dev server (a build of `lab`, served as files; default 8791)
//   BL_W=1280 BL_H=800                                  the window (768 px or wider: on a phone the rail is one collapsed bar)
// It also prints, per section, the rail groups of the plain page (open or folded, with the number of controls), so a page's choice of the
// group left open can be read. Exit 1 when there is an offender. With no Chrome or no server it says so and exits 0 (it is not a test
// that can fail for want of a browser).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.env.BL_URL || 'http://127.0.0.1:8791/preview.html';
const W = +(process.env.BL_W || 1280), H = +(process.env.BL_H || 800);
const SECTIONS = process.argv.slice(2).length ? process.argv.slice(2) : ['dosimetry', 'hpdose', 'xray', 'tps', 'hpfield', 'iq', 'shielding', 'machines', 'nm'];
if (W < 768) { console.log('calm_fold_check: skipped (below 768 px the whole rail is one collapsed bar, so there are no folds to see)'); process.exit(0); }
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!exe) { console.log('calm_fold_check: skipped (no Chrome or Edge found)'); process.exit(0); }
try { const r = await fetch(BASE, { signal: AbortSignal.timeout(3000) }); if (!r.ok) throw new Error('HTTP ' + r.status); } catch (e) { console.log('calm_fold_check: skipped (no server at ' + BASE + ': ' + e.message + ')'); process.exit(0); }

const PORT = 9333 + Math.floor(Math.random() * 400);
const prof = join(tmpdir(), 'bl-fold-' + PORT);
const chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, seq = 0; const pending = new Map();
function send(method, params = {}) { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej, method })); }
async function evalJs(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(expr.slice(0, 60) + ': ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || JSON.stringify(r.exceptionDetails)).slice(0, 300)); return r.result.value; }

// all of this runs in the page
const PAGE = `(() => {
  const main = document.querySelector('#view') || document.body;
  const clean = s => String(s || '').toLowerCase().replace(/\\([^)]*\\)/g, ' ').replace(/[\\u2010-\\u2015\\u2212-]/g, '-').replace(/[:*]/g, ' ').replace(/\\s+/g, ' ').trim();
  const shown = el => { if (!el || el.offsetParent === null || el.closest('details:not([open])') || el.closest('[hidden]') || (el.checkVisibility && !el.checkVisibility())) return false;   // a closed details keeps boxes in some browsers, so it is tested by name as well
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth + 1; };
  const nameOf = c => { let n = c.getAttribute('aria-label') || ''; if (!n && c.getAttribute('aria-labelledby')) n = c.getAttribute('aria-labelledby').split(/\\s+/).map(i => { const e = document.getElementById(i); return e ? e.textContent : ''; }).join(' '); if (!n.trim() && c.labels && c.labels[0]) n = c.labels[0].textContent; if (!n && c.tagName === 'BUTTON' && !c.closest('[role=group],[role=radiogroup],[role=tablist]')) n = c.textContent; return clean(n); };
  const ctrls = () => [...main.querySelectorAll('input,select,textarea,button,[role=group],[role=radiogroup],[role=tablist]')].filter(c => !c.closest('.ms-dock,.wb-head,.wb-toolbar,.ui-chips,nav'));
  const stateOf = () => { const o = {}; for (const c of main.querySelectorAll('input[id],select[id],textarea[id],button[id][aria-pressed],button[id][aria-checked],[role=switch][id]')) o[c.id] = c.type === 'checkbox' ? String(c.checked) : c.tagName === 'BUTTON' || c.getAttribute('role') === 'switch' ? (c.getAttribute('aria-pressed') || c.getAttribute('aria-checked')) : c.value; return o; };
  return {
    groups: () => [...main.querySelectorAll('.wb-rail .ui-group')].filter(g => !g.parentNode.closest('.ui-group')).map(g => { const t = g.querySelector('.ui-group-title'); const shut = g.tagName === 'DETAILS' ? !g.open : g.classList.contains('is-closed'); return { t: t ? t.textContent.trim() : '(no title)', open: !shut, folded: g.classList.contains('fold'), n: g.querySelectorAll('input,select,textarea,button').length }; }),
    railH: () => { const r = main.querySelector('.wb-rail'); return r ? Math.round(r.getBoundingClientRect().height) : null; },
    ready: () => !!main.querySelector('.wb-head'),
    state: stateOf,
    tryText: () => [...main.querySelectorAll('[id$="-try"]')].map(e => e.textContent).join(' '),
    missions: (sec, preset) => { try { return BL.missions.list(sec).filter(m => m.preset === preset).map(m => ({ id: m.id, step: (m.steps || [])[0] || '' })); } catch (e) { return []; } },
    named: (text, sec) => {
      const t = ' ' + clean(text) + ' ', out = [];
      for (const c of ctrls()) { const n = nameOf(c); if (n.length >= 5 && t.indexOf(n) >= 0) out.push({ id: c.id || '', name: n, shown: shown(c) }); }
      return out;
    },
    hiddenChanged: (base, now) => Object.keys(now).filter(k => base[k] !== now[k] && base[k] !== undefined && !shown(document.getElementById(k))).map(k => k),
  };
})`;

const offenders = []; const notes = [];
try {
  let ver; for (let i = 0; i < 50 && !ver; i++) { await sleep(200); try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (e) { /* not up yet */ } }
  const page = ver.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(p.method + ': ' + d.error.message)) : p.res(d.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: BASE + '#home' }); await sleep(2500);
  await evalJs(`(() => { BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', false); return true; })()`);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 768 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evalJs(`window.__P = ${PAGE}(); true`);
  const go = async hash => {
    await evalJs(`location.hash = ''; true`); await sleep(150);
    await evalJs(`location.hash = ${JSON.stringify(hash)}; true`);
    for (let i = 0; i < 30; i++) { await sleep(150); if (await evalJs(`window.__P = ${PAGE}(); __P.ready()`)) break; }
    await sleep(500);    // the hint and mission watchers act on the next tick
  };
  for (const sec of SECTIONS) {
    await go(sec);
    const ids = await evalJs(`(BL.PRESETS[${JSON.stringify(sec)}] || []).map(p => p.id)`);
    const groups = await evalJs(`__P.groups()`), railH = await evalJs(`__P.railH()`);
    console.log('\n== ' + sec + '  (' + ids.length + ' set-ups; rail ' + railH + ' px)');
    console.log('   groups: ' + (groups.map(g => (g.open ? '[open] ' : '[fold] ') + g.t + ' (' + g.n + ')').join('; ') || '(none)'));
    const base = await evalJs(`__P.state()`);
    for (const id of ids) {
      await go(sec + '-' + id);
      const text = await evalJs(`__P.tryText()`), ms = await evalJs(`__P.missions(${JSON.stringify(sec)}, ${JSON.stringify(id)})`);
      const src = [['try', text]].concat(ms.map(m => ['mission ' + m.id, m.step]));
      const bad = [];
      for (const [what, tx] of src) { for (const n of await evalJs(`__P.named(${JSON.stringify(tx)})`)) if (!n.shown) bad.push(what + ' names "' + n.name + '" (' + (n.id || 'no id') + ')'); }
      const now = await evalJs(`__P.state()`);
      const hid = await evalJs(`__P.hiddenChanged(${JSON.stringify(base)}, ${JSON.stringify(now)})`);
      if (bad.length) { offenders.push(sec + '-' + id + ': ' + bad.join('; ')); console.log('   OFFENDER ' + id + ': ' + bad.join('; ')); }
      if (hid.length) { notes.push(sec + '-' + id + ': set by the set-up and hidden: ' + hid.join(', ')); console.log('   note ' + id + ': set by the set-up and hidden: ' + hid.join(', ')); }
    }
  }
  // the reveal call and the focus rule work: shut the group around a control, then reveal it
  if (SECTIONS.includes('hpdose')) {
    await go('hpdose-motc'); for (let i = 0; i < 30 && !(await evalJs(`!!document.querySelector('#hpdose-d-row0 input')`)); i++) await sleep(200);
    const r = await evalJs(`(() => { const id = 'hpdose-d-row0', el = document.querySelector('#hpdose-d-row0 input'), vis = () => el.offsetParent !== null && !el.closest('details:not([open])') && !el.closest('[hidden]');
      const shut = () => { const g = el.closest('.ui-group.fold'); if (g.tagName === 'DETAILS') { g.open = false; g.classList.add('is-closed'); } else { const b = g.querySelector('.ui-group-fold'); if (b.getAttribute('aria-expanded') === 'true') b.click(); } };
      shut(); const hidden = !vis(); BL.calmL2.reveal(id); const shown = vis();
      shut(); const hidden2 = !vis(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); const shown2 = vis();
      return { hidden, shown, hidden2, shown2 }; })()`);
    const ok = r.hidden && r.shown && r.hidden2 && r.shown2;
    console.log('\nreveal and focusin on hpdose: ' + (ok ? 'ok' : 'FAILED ' + JSON.stringify(r)));
    if (!ok) offenders.push('reveal self-test ' + JSON.stringify(r));
  }
  console.log('\ncalm_fold_check: ' + SECTIONS.length + ' sections, ' + offenders.length + ' offending set-ups, ' + notes.length + ' notes');
} catch (e) { console.error('calm_fold_check: ' + e.message); offenders.push('error: ' + e.message); }
finally { try { ws && ws.close(); } catch (e) { /* closed */ } chrome.kill(); }
process.exit(offenders.length ? 1 : 0);
