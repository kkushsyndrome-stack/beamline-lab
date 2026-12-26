// Browser regressions for pane remeasurement, distinct landmarks and prediction announcements.
// node tools/t_v4_access_repairs.mjs --page <built page>
import { launch, findBrowser } from './browser.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';
const args = process.argv.slice(2), pi = args.indexOf('--page'), page = pi >= 0 ? args[pi + 1] : join(lab, 'beamline-lab.html');
if (!findBrowser() || !existsSync(page)) { console.log('note: browser or built page unavailable; checks not run'); process.exit(0); }
let checks = 0, bad = 0;
const ok = (value, label, detail) => { checks++; if (!value) { bad++; console.log('FAIL ' + label + ' ' + JSON.stringify(detail)); } };
const s = await launch({ width: 1440, height: 900 });
const J = async code => JSON.parse(await s.eval('JSON.stringify(' + code + ')'));
try {
  await s.open(page, 'home');
  await s.eval("BL.store.set('tourDone', true); BL.setRole('romp', true); true");
  for (const route of ['detectors', 'xray', 'hpdose', 'validation']) {
    await s.eval(`BL.go('${route}'); true`); await s.wait(300);
    const duplicates = await J(`(() => { const names = new Map(), out = []; for (const e of document.querySelectorAll('#view section[aria-label], #view section[aria-labelledby], #view [role="region"]')) { if (!e.checkVisibility()) continue; const name = e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(/\\s+/).map(id => document.getElementById(id)?.textContent || '').join(' '); if (!name || name === 'Chart data as a table') continue; if (names.has(name)) out.push(name); names.set(name, e); } return out; })()`);
    ok(!duplicates.length, route + ': region names are distinct', duplicates);
  }
  await s.eval(`(() => { window.predictSaid = []; window.realAnnounce = BL.ui.announce; BL.ui.announce = t => predictSaid.push(t); window.pr = BL.ui.predict({ id: 'repair-predict', unit: 'cm', tolerance: 1 }); document.getElementById('view').appendChild(pr.el); document.getElementById('repair-predict-input').value = '10'; pr.reveal(10); pr.reveal(10); return true; })()`);
  let said = await J('predictSaid');
  ok(said.length === 1 && /Well judged You said/.test(said[0]), 'implicit lock and repeated result announce once with a space after the verdict', said);
  await s.eval('pr.reveal(11); true'); said = await J('predictSaid');
  ok(said.length === 2, 'a changed result is announced', said);
  await s.eval('BL.ui.announce = realAnnounce; BL.go("motion"); true'); await s.wait(300);
  const before = await J(`(() => { const b = document.querySelector('.wb-pane-box'); return b ? {box: b.clientHeight, cap: b.closest('.wb-pane').style.getPropertyValue('--stage-h')} : null; })()`);
  await s.eval(`(() => { const st = document.createElement('style'); st.textContent = '.wb-pane-title { min-height: 100px !important; }'; document.head.appendChild(st); return true; })()`); await s.wait(400);
  const after = await J(`(() => { const b = document.querySelector('.wb-pane-box'); return b ? {box: b.clientHeight, cap: parseFloat(b.closest('.wb-pane').style.getPropertyValue('--stage-h')), canvas: b.querySelector('canvas')?.getBoundingClientRect().height || 0} : null; })()`);
  ok(before && after && after.box < before.box && Math.abs(after.cap - after.box) <= 1 && after.canvas <= after.box + 1, 'a taller pane heading updates the picture budget', { before, after });
  await s.open(page, 'mlc');
  await s.eval(`(() => { const st = document.createElement('style'); st.textContent = '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }'; st.id = 'repair-spacing'; document.head.appendChild(st); return true; })()`); await s.wait(500);
  const panes = await J(`([...document.querySelectorAll('.wb-pane:not([hidden]) .wb-pane-box')].map(b => ({ height: b.clientHeight, scroll: b.scrollHeight })))`);
  ok(panes.length >= 2 && panes.every(b => b.scroll <= b.height + 1), 'MLC charts and legends fit their panes at WCAG text spacing', panes);
  await s.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: false });
  await s.eval('BL.go("plan"); true'); await s.wait(400);
  const edges = await J(`(() => { const e = document.getElementById('plan-tabs'); return { overflow: e.scrollWidth > e.clientWidth, more: e.getAttribute('data-more') }; })()`);
  ok(edges.overflow && !!edges.more, 'tabs expose overflow after text growth', edges);
  await s.eval(`document.querySelector('#plan-tabs button').focus(); true`);
  await s.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35, nativeVirtualKeyCode: 35 }); await s.wait(500);
  const tab = await J(`(() => { const e = document.activeElement, b = e.getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { last: e === document.querySelector('#plan-tabs button:last-child'), visible: b.left >= 0 && b.right <= innerWidth && e.contains(at), rect: [b.left,b.right,b.top,b.bottom], cover: at?.outerHTML.slice(0,160), scroll: document.querySelector('#plan-tabs').scrollLeft }; })()`);
  ok(tab.last && tab.visible, 'End brings the last scrolling tab into view with real keys', tab);
  await s.eval(`BL.toast('A transient message with a useful result.', { ms: 10000 }); true`); await s.wait(250);
  await s.eval(`(() => { const b = document.createElement('button'); b.id = 'repair-toast-focus'; b.textContent = 'Continue'; const r = document.getElementById('toasts').getBoundingClientRect(); b.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:120px;height:36px'; document.getElementById('view').appendChild(b); b.focus(); return true; })()`); await s.wait(200);
  const clearToast = await J(`(() => { const e = document.getElementById('repair-toast-focus'), r = e.getBoundingClientRect(), b = document.getElementById('toasts').getBoundingClientRect(); return { clear: !(r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top), focus: document.activeElement.id, r: [r.top, r.bottom], b: [b.top, b.bottom], cls: document.getElementById('toasts').className };  })()`);
  ok(clearToast.clear, 'a transient toast moves clear of the focused control', clearToast);
  ok(!(await s.errors()).length, 'no browser errors', await s.errors());
} finally { await s.close(); }
console.log(`${bad ? 'FAILED' : 'ok'}: ${checks - bad}/${checks} checks`); process.exit(bad ? 1 : 0);
