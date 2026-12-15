// Real-browser screenshots and first-view measures for the calm interface (stage 1 and the rollout).
// Uses the installed Chrome (or Edge) in headless mode through its DevTools protocol, with Node's own WebSocket: no package.
// Needs the dev server: py -3 -m http.server 8777 --bind 127.0.0.1 --directory lab   (then `node build.mjs` after changes)
//   node tools/calm_shots.mjs <outdir> [route ...]        default routes: home tank module-photonbeams
// Writes <outdir>/<route>_<width>_<theme>.png for 1280 x 800 and 375 x 812, light and dark, and <outdir>/measures.json.
// BL_SIZES=320x640 (comma-separated WxH list) replaces the sizes: 320 x 640 is the reflow size (WCAG 1.4.10): a line ends with OVERFLOW
// when the page is wider than the window, and BL_AUDIT=1 names what sticks out.
// A fresh browser profile is used each run, so nothing touches anyone's saved progress. The pathway is set to ROMP and
// the tour marked done, as for a trainee who has chosen a pathway.
// Measures, all in the first view (no scrolling), inside <main> only (the sidebar and top bar are left out):
//   boxes   blocks of at least 40 x 24 px with a visible border on three or more sides or a fill unlike their parent's,
//           not form controls; nested = boxes inside another box
//   buttons button, a.btn, [role=button], summary, a.ui-chip, visible and starting above the fold
//   share   the part of the viewport the main task takes (home: Today; tank: the stage; lesson: the text column)
//   picY    where the tank picture (the stage canvas) starts; headH: the page head; docW: the page width (overflow)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const out = resolve(process.argv[2] || 'calm_shots');
const routes = process.argv.slice(3).length ? process.argv.slice(3) : ['home', 'tank', 'module-photonbeams'];
const BASE = process.env.BL_URL || 'http://127.0.0.1:8777/preview.html';
const PORT = 9333 + Math.floor(Math.random() * 400);
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!exe) { console.error('No Chrome or Edge found'); process.exit(1); }
mkdirSync(out, { recursive: true });
const prof = join(tmpdir(), 'bl-calm-' + PORT);
const chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

let ws, seq = 0; const pending = new Map();
function send(method, params = {}) { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej, method })); }
async function evalJs(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(expr.slice(0, 60) + ': ' + JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result.value; }

const MEASURE = `(async () => {
  const W = document.documentElement.clientWidth, H = innerHeight, main = document.querySelector('main') || document.body;
  const vis = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.top < H && b.bottom > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const fill = el => { const c = getComputedStyle(el).backgroundColor; return c && c !== 'transparent' && !/rgba\\(.*,\\s*0\\)$/.test(c) ? c : null; };
  const effBg = el => { for (let p = el; p; p = p.parentElement) { const f = fill(p); if (f) return f; } return 'rgb(255, 255, 255)'; };
  const isBox = el => {
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON|OPTION|SVG|CANVAS|IMG|A|LABEL|SUMMARY|I|B|SPAN|svg|path)$/.test(el.tagName)) return false;
    if (el.closest('button,a,label,.ui-seg,.ui-switch,.ui-slider,.ui-num,.ui-field,svg')) return false;
    const b = el.getBoundingClientRect(); if (b.width < 40 || b.height < 24) return false;
    const s = getComputedStyle(el); let sides = 0;
    for (const k of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(s['border' + k + 'Width']) >= 1 && s['border' + k + 'Style'] !== 'none' && !/rgba\\(.*,\\s*0\\)$/.test(s['border' + k + 'Color'])) sides++;
    if (sides >= 3) return true;
    const f = fill(el); return !!(f && el.parentElement && f !== effBg(el.parentElement));
  };
  const boxes = [...main.querySelectorAll('*')].filter(el => el.offsetParent !== null && vis(el) && isBox(el));
  const nested = boxes.filter(el => boxes.some(o => o !== el && o.contains(el))).length;
  const btns = [...main.querySelectorAll('button, a.btn, [role=button], summary, a.ui-chip')].filter(el => el.offsetParent !== null && vis(el) && el.getBoundingClientRect().top < H);
  const share = sel => { const el = sel && main.querySelector(sel); if (!el || !el.offsetParent) return null; const b = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(b.right, W) - Math.max(b.left, 0)), hh = Math.max(0, Math.min(b.bottom, H) - Math.max(b.top, 0)); return Math.round(100 * w * hh / (W * H)); };
  const route = (document.documentElement.dataset.route || location.hash.slice(1));
  const mainSel = route === 'home' ? '#home-today' : route === 'tank' ? '.wb-stage' : '.ui-read-body, .reading-body, .ui-reading .body, article, .prose';
  const cv = main.querySelector('.wb-stage canvas'); const head = main.querySelector('.wb-head');
  const fonts = new Set([...main.querySelectorAll('*')].filter(el => vis(el) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(el => getComputedStyle(el).fontSize));
  const h1 = main.querySelector('h1');
  return { route, W, H, boxes: boxes.length, nested, buttons: btns.length, share: share(mainSel), mainSel,
    picY: cv ? Math.round(cv.getBoundingClientRect().top + scrollY) : null, picShare: cv ? share('.wb-stage canvas') : null,
    headH: head ? head.offsetHeight : null, h1px: h1 ? parseFloat(getComputedStyle(h1).fontSize) : null, fontSizes: fonts.size,
    docW: document.documentElement.scrollWidth, pageH: document.documentElement.scrollHeight };
})()`;

try {
  let ver; for (let i = 0; i < 50 && !ver; i++) { await sleep(200); try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (e) { } }
  const page = ver.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(p.method + ': ' + d.error.message)) : p.res(d.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  // first load: choose the pathway, skip the tour, then reload
  await send('Page.navigate', { url: BASE + '#home' }); await sleep(2500);
  await evalJs(`(() => { BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', false); return true; })()`);
  const measures = [];
  const sizes = process.env.BL_SIZES ? process.env.BL_SIZES.split(',').map(s => { const [w, h] = s.split('x').map(Number); return { w, h, mobile: w < 768 }; }) : [{ w: 1280, h: 800, mobile: false }, { w: 375, h: 812, mobile: true }];
  for (const sz of sizes) for (const theme of ['light', 'dark']) {
    await send('Emulation.setDeviceMetricsOverride', { width: sz.w, height: sz.h, deviceScaleFactor: 1, mobile: sz.mobile });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    // every pass starts as the same new trainee (opening a lesson counts as activity and would change the home page)
    await evalJs(`(async () => { location.hash = '#about'; await new Promise(z => setTimeout(z, 800)); BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', false); BL.store.set('theme', '${theme}'); return true; })()`);
    await send('Page.navigate', { url: BASE + '?shot=' + Date.now() + '#home' }); await sleep(2500);
    for (const r of routes) {
      await evalJs(`(async () => { location.hash = '#${r}'; await new Promise(z => setTimeout(z, 1800)); scrollTo(0, 0); await new Promise(z => setTimeout(z, 300)); return true; })()`);
      const m = await evalJs(MEASURE); m.theme = theme; m.size = sz.w + 'x' + sz.h; measures.push(m);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const f = join(out, `${r}_${sz.w}_${theme}.png`); writeFileSync(f, Buffer.from(shot.data, 'base64'));
      console.log(`${r.padEnd(20)} ${m.size} ${theme.padEnd(5)} boxes ${m.boxes} (${m.nested}) buttons ${m.buttons} share ${m.share}% picY ${m.picY} head ${m.headH} h1 ${m.h1px} docW ${m.docW}${m.docW > sz.w ? ' OVERFLOW ' + (m.docW - sz.w) : ''}`);
    }
    // BL_AUDIT=1: also run the layout audit (tools/ui_audit.js) on the same routes at this size and theme
    if (process.env.BL_AUDIT) {
      const bad = await evalJs(`(async () => { const s = await fetch('/tools/ui_audit.js').then(r => r.text()); (0, eval)(s); return __auditBad(await __audit(${JSON.stringify(routes)}, 1500)); })()`);
      console.log(`audit ${sz.w}x${sz.h} ${theme}: ${bad && bad.length ? JSON.stringify(bad) : 'clean'}`);
      measures.push({ audit: true, size: sz.w + 'x' + sz.h, theme, bad });
    }
  }
  writeFileSync(join(out, 'measures.json'), JSON.stringify(measures, null, 1));
} finally {
  try { ws && ws.close(); } catch (e) { }
  chrome.kill(); await sleep(800); try { rmSync(prof, { recursive: true, force: true }); } catch (e) { }
}
