// Real-browser checks that the Node stand-in cannot make (calm interface, stage 2).   node tools/calm_probe.mjs <mode> <outdir>
// Same set-up as calm_shots.mjs (the installed Chrome or Edge, headless, a fresh profile, the DevTools protocol over Node's own
// WebSocket; the dev server, BL_URL to name another address; run `node build.mjs` first). Modes:
//   forced    screenshots of home, tank, questions and a lesson at 1280 x 800 with forced-colors: active, then prefers-contrast: more
//   reflow    320 x 640 on every section and a lesson: the page width (WCAG 1.4.10); names what sticks out when it is over 320
//   spacing   the WCAG 1.4.12 text-spacing overrides (line height 1.5, letter spacing .12em, word spacing .16em, paragraphs 2em)
//             on home, a lesson, tank and questions at 1280 and 320: clipped text and overlapping text boxes (a wrapped inline
//             span reports an overlap with its neighbour that is not real: read the numbers)
//   swap      12 page changes with the animated change on (motion not reduced): BL.swapStats, whether the view-transition class
//             is left behind, and three changes in 80 ms
//   palette   Ctrl+K at 1280 and 375 (light), the open palette empty and with a query: screenshots and measures
// Default address: http://127.0.0.1:8777/preview.html (py -3 -m http.server 8777 --bind 127.0.0.1 --directory lab).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const mode = process.argv[2], out = resolve(process.argv[3] || 'probe_out');
const BASE = process.env.BL_URL || 'http://127.0.0.1:8777/preview.html';
const PORT = 9333 + Math.floor(Math.random() * 400);
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
mkdirSync(out, { recursive: true });
const prof = join(tmpdir(), 'bl-probe-' + PORT);
const chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, seq = 0; const pending = new Map();
function send(method, params = {}) { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej, method })); }
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(expr.slice(0, 80) + ': ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); return r.result.value; }
async function size(w, h, mobile) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile }); }
async function media(feats) { await send('Emulation.setEmulatedMedia', { features: feats }); }
async function shot(name) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(out, name + '.png'), Buffer.from(s.data, 'base64')); }
async function go(r, wait = 1600) { await ev(`(async () => { location.hash = '#${r}'; await new Promise(z => setTimeout(z, ${wait})); scrollTo(0, 0); return true; })()`); }
async function fresh(theme) {
  await ev(`(async () => { location.hash = '#about'; await new Promise(z => setTimeout(z, 600)); BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', false); BL.store.set('theme', '${theme}'); return true; })()`);
  await send('Page.navigate', { url: BASE + '?p=' + Date.now() + '#home' }); await sleep(2500);
}
const SPACING = `(() => { const s = document.createElement('style'); s.id = 'wcag-spacing'; s.textContent = '*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important} p{margin-bottom:2em !important}'; document.head.appendChild(s); return true; })()`;
// text that is cut or overlaps: leaf text elements whose box is clipped by overflow, or that stick out of the viewport
const CLIPS = `(() => {
  const W = document.documentElement.clientWidth, res = [];
  const sel = el => { let s = el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''); const c = (el.className && el.className.baseVal === undefined ? String(el.className) : '').trim().split(/\\s+/).filter(Boolean).slice(0, 2).join('.'); if (c) s += '.' + c; return s; };
  const main = document.querySelector('main') || document.body;
  for (const el of main.querySelectorAll('*')) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
    if (/^(SCRIPT|STYLE|CANVAS|SVG|svg|path|OPTION|INPUT|SELECT)$/.test(el.tagName)) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!own) continue;
    const cs = getComputedStyle(el), b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) continue;
    if (el.closest('.sr, [hidden], .ui-sr')) continue;
    const clipX = /(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis';
    const clipY = /(hidden|clip)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2;
    const ell = cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 2;
    // a clipping ancestor with a fixed height
    let anc = null; for (let p = el.parentElement; p && p !== main; p = p.parentElement) { const s = getComputedStyle(p); if (/(hidden|clip)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2 && p.clientHeight > 0) { const r = p.getBoundingClientRect(), e = b; if (e.bottom > r.bottom + 2) { anc = p; break; } } }
    if (clipX || clipY || ell || anc) res.push({ el: sel(el), text: el.textContent.trim().slice(0, 40), why: clipX ? 'clipX' : clipY ? 'clipY' : ell ? 'ellipsis' : 'ancestor ' + sel(anc) });
  }
  return res.slice(0, 40);
})()`;
// overlap: two text leaves whose boxes intersect by more than 3 px both ways (not parent/child)
const OVERLAP = `(() => {
  const main = document.querySelector('main') || document.body, leaves = [];
  const vis = el => { // visible rectangle: the element's box cut by every clipping ancestor; null when empty or inside a closed details / collapsed panel
    let r = el.getBoundingClientRect(), L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (p.localName === 'details' && !p.open && !(el.localName === 'summary' || (el.closest('summary') && el.closest('summary').parentElement === p))) return null;
      const cs = getComputedStyle(p); if (cs.visibility === 'hidden' || cs.contentVisibility === 'hidden') return null;
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const c = p.getBoundingClientRect(); if (cs.overflowX !== 'visible') { L = Math.max(L, c.left); R = Math.min(R, c.right); } if (cs.overflowY !== 'visible') { T = Math.max(T, c.top); B = Math.min(B, c.bottom); } }
    }
    return R - L > 3 && B - T > 3 ? [L, T, R, B] : null;
  };
  for (const el of main.querySelectorAll('*')) { if (!el.offsetParent) continue; if (/^(SCRIPT|STYLE|CANVAS|SVG|svg|path|OPTION)$/.test(el.tagName)) continue; if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) continue; if (el.closest('.sr, [hidden], [inert]')) continue; const v = vis(el); if (v) leaves.push([el, v]); }
  const sel = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const res = [];
  for (let i = 0; i < leaves.length && res.length < 30; i++) for (let j = i + 1; j < leaves.length; j++) {
    const [a, A] = leaves[i], [c, C] = leaves[j];
    if (a.contains(c) || c.contains(a)) continue;
    const ox = Math.min(A[2], C[2]) - Math.max(A[0], C[0]), oy = Math.min(A[3], C[3]) - Math.max(A[1], C[1]);
    if (ox > 4 && oy > 4) { res.push(sel(a) + ' [' + a.textContent.trim().slice(0, 24) + '] ' + A.map(Math.round) + ' x ' + sel(c) + ' [' + c.textContent.trim().slice(0, 24) + '] ' + C.map(Math.round) + ' = ' + Math.round(ox) + 'x' + Math.round(oy)); break; }
  }
  return res;
})()`;

try {
  let ver; for (let i = 0; i < 50 && !ver; i++) { await sleep(200); try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (e) { } }
  const page = ver.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(p.method + ': ' + d.error.message)) : p.res(d.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: BASE + '#home' }); await sleep(2500);
  await ev(`(() => { BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', false); return true; })()`);
  const sections = await ev(`BL.sections().filter(s => BL.views[s.id]).map(s => s.id)`);
  console.log('sections: ' + sections.length);

  if (mode === 'forced') {
    await size(1280, 800, false);
    for (const [name, feats] of [['forced', [{ name: 'forced-colors', value: 'active' }]], ['contrast', [{ name: 'prefers-contrast', value: 'more' }]]]) {
      await media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }].concat(feats));
      await fresh('light');
      for (const r of ['home', 'tank', 'questions', 'module-photonbeams']) { await go(r); await shot(name + '_' + r); const st = await ev(`matchMedia('(forced-colors: active)').matches + ' ' + matchMedia('(prefers-contrast: more)').matches`); console.log(name + ' ' + r + ' media forced/contrast ' + st); }
    }
  }
  if (mode === 'reflow') {
    await size(320, 640, true); await media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
    await fresh('light');
    const list = sections.concat(['module-photonbeams']);
    let over = 0;
    for (const r of list) {
      await go(r, 1500);
      const w = await ev(`document.documentElement.scrollWidth`);
      const wide = w > 320 ? await ev(`(() => { const out = []; for (const el of document.querySelectorAll('main *')) { const b = el.getBoundingClientRect(); if (b.right > 322 && b.width > 0 && el.offsetParent) { let s = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''); out.push(s + ' right ' + Math.round(b.right)); } } return out.slice(0, 5); })()`) : [];
      if (w > 320) over++;
      console.log(r.padEnd(22) + ' scrollWidth ' + w + (w > 320 ? '  OVER ' + JSON.stringify(wide) : ''));
    }
    console.log('routes ' + list.length + ', wider than 320: ' + over);
  }
  if (mode === 'spacing') {
    for (const [w, h, mob] of [[1280, 800, false], [320, 640, true]]) {
      await size(w, h, mob); await media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
      await fresh('light'); await ev(SPACING);
      for (const r of ['home', 'module-photonbeams', 'tank', 'questions']) {
        await go(r, 1500); await ev(`(() => { if (!document.getElementById('wcag-spacing')) {} return true; })()`);
        const has = await ev(`!!document.getElementById('wcag-spacing')`); if (!has) await ev(SPACING);
        await sleep(300);
        const clips = await ev(CLIPS), ov = await ev(OVERLAP), dw = await ev(`document.documentElement.scrollWidth`);
        console.log(`--- ${r} ${w}x${h} docW ${dw} clipped ${clips.length} overlap ${ov.length}`);
        for (const c of clips.slice(0, 12)) console.log('   clip ' + JSON.stringify(c));
        for (const c of ov.slice(0, 8)) console.log('   overlap ' + c);
        if (r === 'tank' || r === 'home') await shot('spacing_' + r + '_' + w);
      }
    }
  }
  if (mode === 'swap') {
    await size(1280, 800, false); await media([{ name: 'prefers-color-scheme', value: 'light' }]);   // motion NOT reduced: the animated change runs
    await fresh('light');
    const seq = ['tank', 'questions', 'home', 'module-photonbeams', 'data', 'beams', 'ct', 'tank', 'xray', 'home', 'mlc', 'validation'];
    console.log('has startViewTransition: ' + await ev(`typeof document.startViewTransition`) + ', reduced: ' + await ev(`BL.ui.reduced()`));
    for (const r of seq) {
      const t0 = Date.now();
      await ev(`(() => { location.hash = '#${r}'; return true; })()`);
      let ok = false, waited = 0;
      while (waited < 3000) { await sleep(50); waited += 50; const s = await ev(`({ route: document.documentElement.dataset.route, vt: document.documentElement.classList.contains('vt-page'), h1: !!document.querySelector('#view h1'), n: BL.swapStats.count })`); if (s.route === (r.startsWith('module') ? 'module' : r) && !s.vt) { ok = true; break; } }
      const st = await ev(`({ last: Math.round(BL.swapStats.last * 10) / 10, max: Math.round(BL.swapStats.max * 10) / 10, count: BL.swapStats.count, vt: document.documentElement.classList.contains('vt-page'), focus: document.activeElement && document.activeElement.tagName, pe: getComputedStyle(document.documentElement).pointerEvents, vtn: getComputedStyle(document.getElementById('view')).viewTransitionName })`);
      // is the page responsive afterwards: a click on the top bar search button toggles something? use a rAF round trip
      const alive = await ev(`new Promise(r => { const t = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => r(Math.round(performance.now() - t)))); })`);
      console.log(r.padEnd(20) + ' settled ' + ok + ' after ' + (Date.now() - t0) + ' ms; callback ' + st.last + ' ms, max so far ' + st.max + ' ms, count ' + st.count + ', vt-page left ' + st.vt + ', view-transition-name ' + st.vtn + ', two frames ' + alive + ' ms');
    }
    // fast changes: three navigations in a row without waiting (the second and third skip the animation of the first)
    await ev(`(() => { location.hash = '#data'; setTimeout(() => location.hash = '#ct', 40); setTimeout(() => location.hash = '#questions', 80); return true; })()`);
    await sleep(1500);
    console.log('rapid: route ' + await ev(`document.documentElement.dataset.route`) + ', vt-page ' + await ev(`document.documentElement.classList.contains('vt-page')`) + ', h1 ' + await ev(`(document.querySelector('#view h1') || {}).textContent`) + ', count ' + await ev(`BL.swapStats.count`) + ', max ' + await ev(`Math.round(BL.swapStats.max * 10) / 10`));
    await shot('swap_end');
  }
  if (mode === 'palette') {
    for (const [w, h, mob] of [[1280, 800, false], [375, 812, true]]) {
      await size(w, h, mob); await media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
      await fresh('light'); await go('home', 1200);
      await ev(`(() => { document.body.focus(); return true; })()`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', modifiers: 2, windowsVirtualKeyCode: 17 });
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Control', code: 'ControlLeft', modifiers: 0, windowsVirtualKeyCode: 17 });
      await sleep(600);
      console.log(w + ' open via Ctrl+K: ' + await ev(`BL.ui.palette.isOpen()`));
      if (!await ev(`BL.ui.palette.isOpen()`)) await ev(`(BL.ui.palette.open(), true)`);
      await sleep(300); await shot('palette_empty_' + w);
      await send('Input.insertText', { text: 'gamma index' }); await sleep(900); await shot('palette_q_' + w);
      const m = await ev(`(() => { const d = document.querySelector('dialog.cmdk-dialog'), b = d.getBoundingClientRect(), l = document.querySelector('.cmdk-list'), rows = [...document.querySelectorAll('.cmdk-opt')]; return { dlg: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], rows: rows.length, rowH: rows.slice(0, 3).map(r => Math.round(r.getBoundingClientRect().height)), docW: document.documentElement.scrollWidth, foot: document.querySelector('.cmdk-foot').getBoundingClientRect().height, keysShown: getComputedStyle(document.querySelector('.cmdk-keys')).display, active: document.activeElement && document.activeElement.id, selBg: getComputedStyle(document.querySelector('.cmdk-opt[aria-selected=true]')).backgroundColor }; })()`);
      console.log(w + ' ' + JSON.stringify(m));
    }
  }
} finally {
  try { ws && ws.close(); } catch (e) { }
  chrome.kill(); await sleep(800); try { rmSync(prof, { recursive: true, force: true }); } catch (e) { }
}
