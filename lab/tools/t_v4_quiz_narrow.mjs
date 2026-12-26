// Real keyboard coverage of short and long bank questions above the mobile Check bar.
// node tools/t_v4_quiz_narrow.mjs --page <built page>
import { launch, findBrowser } from './browser.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';
const args = process.argv.slice(2), pi = args.indexOf('--page'), page = pi < 0 ? join(lab, 'beamline-lab.html') : args[pi + 1];
if (!findBrowser() || !existsSync(page)) { console.log('note: browser or built page unavailable; checks not run'); process.exit(0); }
let n = 0, bad = 0;
const ok = (c, label, data) => { n++; if (!c) { bad++; console.log('FAIL ' + label + ' ' + JSON.stringify(data)); } };
const s = await launch({ width: 320, height: 640 });
const J = async text => JSON.parse(await s.eval('JSON.stringify(' + text + ')'));
const key = async k => { const code = { ArrowDown: 40, Enter: 13, Tab: 9 }[k]; await s.send('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', text: k === 'Enter' ? '\r' : undefined, key: k, code: k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }); await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }); await s.wait(80); };
try {
  await s.open(page, 'home'); await s.eval("BL.store.set('tourDone', true); BL.store.set('tour', { done: true }); BL.setRole('romp', true); BL.go('questions-ten'); true"); await s.wait(500);
  const ids = await J(`(() => { const length = q => (q.q + q.o.join('')).replace(/<[^>]*>/g, '').length, qs = BL.BANK.filter(q => !q.kind && q.o && q.o.length >= 4).sort((a,b) => length(a) - length(b)); return [qs[0], qs[qs.length - 1]].map(q => ({id:q.id, chars:length(q)})); })()`);
  ok(ids.length === 2 && ids[1].chars > ids[0].chars * 3, 'use the shortest and longest multiple-choice bank items', ids);
  for (const text of [100, 150]) for (const item of ids) {
    await s.eval(`document.documentElement.setAttribute('data-text', '${text}'); BL.quiz.open(${JSON.stringify(item.id)}); true`); await s.wait(400);
    const bounds = await J(`(() => { const a = document.querySelector('.quiz-scroll').getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(), c = document.getElementById('quiz-check').getBoundingClientRect(); return { contentBottom:a.bottom, barTop:b.top, checkBottom:c.bottom, window:innerHeight, wide:document.documentElement.scrollWidth > innerWidth, options:document.querySelectorAll('.opt').length }; })()`);
    ok(bounds.contentBottom <= bounds.barTop && bounds.checkBottom <= bounds.window && !bounds.wide, `${item.id} ${text}%: question content ends above the visible Check button`, bounds);
    await s.eval("document.querySelector('.opt').focus(); true");
    const seen = [];
    for (let i = 0; i < bounds.options; i++) {
      if (i) await key('ArrowDown');
      seen.push(await J(`(() => { const e = document.activeElement, r = e.getBoundingClientRect(), p = e.closest('.quiz-scroll').getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(); return { id:e.id, top:r.top, bottom:r.bottom, viewportTop:Math.max(p.top,document.querySelector('.top').getBoundingClientRect().bottom), viewportBottom:Math.min(p.bottom,b.top), clipped:e.scrollHeight > e.clientHeight + 1 }; })()`));
    }
    ok(seen.length === bounds.options && seen.every(e => e.id.startsWith('opt-') && e.top >= e.viewportTop - 1 && e.bottom <= e.viewportBottom + 1 && !e.clipped), `${item.id} ${text}%: every answer is reachable and fully visible with arrow keys`, seen);
    await key('Tab');
    const flag = await J(`(() => { const e = document.getElementById('quiz-flag'), r = e.closest('label').getBoundingClientRect(), p = e.closest('.quiz-scroll').getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(); return { focused:document.activeElement === e, top:r.top, bottom:r.bottom, viewTop:p.top, viewBottom:Math.min(p.bottom,b.top) }; })()`);
    ok(flag.focused && flag.top >= flag.viewTop - 1 && flag.bottom <= flag.viewBottom + 1, `${item.id} ${text}%: Tab reaches the flag above the action bar`, flag);
    await s.eval("document.querySelector('.opt[aria-checked=true]').focus(); true");
    await key('Enter'); ok(await s.eval("document.activeElement.id === 'quiz-check'"), `${item.id} ${text}%: Enter reaches Check`);
    await key('Enter'); await s.wait(200);
    ok(await s.eval("!document.getElementById('quiz-next').hidden"), `${item.id} ${text}%: Check marks the answer and offers Next`);
  }
  await s.eval("document.documentElement.removeAttribute('data-text'); true");
  await s.send('Emulation.setDeviceMetricsOverride', { width:1440, height:900, deviceScaleFactor:1, mobile:false }); await s.wait(250);
  ok(await s.eval("!document.querySelector('.quiz-scroll') && !document.getElementById('quiz-bar').classList.contains('is-fixed')"), 'desktop resize restores the question to normal document flow');
  ok(!s.errors().length, 'no browser errors', s.errors());
} finally { await s.close(); }
console.log(`${bad ? 'FAILED' : 'ok'}: ${n - bad}/${n} checks`); process.exit(bad ? 1 : 0);
