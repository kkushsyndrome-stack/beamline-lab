// A real-browser harness for Beamline Lab: drives Edge or Chrome over the DevTools protocol with Node's own built-ins
// (child_process, fetch, WebSocket, zlib). No package, no download. Used for screenshots, pixel checks and frame times of the
// 3D views, which the Node test harness (tools/dom.mjs, no WebGL) cannot do.
//
// Library:   import { launch, findBrowser, VIEWS, openView, decodePng } from './browser.mjs';
//   findBrowser()                 path of Edge or Chrome, or null (tests then skip with a note); env BL_BROWSER overrides
//   launch({ headless = true, port, width = 1280, height = 900, dpr = 1, raf = 'auto', graphics })  -> session
//   graphics: 'software' or 'off' exercises the local page without a hardware GPU. Omit for the browser's normal choice.
//   session.open(fileOrUrl, route)   load a built page (a path or file:/// URL; put query flags such as ?nogl in fileOrUrl,
//                                    the route such as 'machines-room' is the hash); waits for the page to load
//   session.wait(ms)  session.waitFor(expression, timeoutMs = 15000)  session.eval(expression)  (throws the page's exception text)
//   session.errors()                 console errors, uncaught exceptions and error log entries since open, as strings
//   session.screenshot(path, { clip })   PNG at the fixed viewport; returns the PNG bytes
//   session.pixels(pngBufferOrPath)  -> { width, height, data }  (RGBA bytes; decodePng does the work)
//   session.setTheme('dark' | 'light')  presses the lab's theme button until it is set (as a person does), and sets the browser's colour scheme
//   session.waitView(i = 0)          waits for BL.gl.views[i] and two drawn frames
//   session.canvasPixels(i, x, y, w, h)  renders view i and reads w*h RGBA bytes from its canvas in the same task (y from the top)
//   session.frameTimes(i, n = 120)   -> { n, median, p95, mean, min, max, renderer } in ms: turn the camera, renderNow, 1-pixel readPixels
//   session.version                  e.g. 'Edg/159.0.0.0'     session.close()
//   openView(session, file, name, { query, theme })   the exact steps for one of the six 3D views (see VIEWS; `vi` is the view's index in BL.gl.views, 0 when absent)
//
// CLI:  node tools/browser.mjs shot <route|viewname> <out.png> [--page file] [--theme dark|light] [--dpr n] [--query nogl]
//       node tools/browser.mjs frames <route|viewname> [--page file] [--n 120]
//       node tools/browser.mjs probe          opens tools/feature_probe.html and prints its text
//       node tools/browser.mjs errors <route|viewname> [--page file]
//   --page defaults to ../beamline-lab.html. A route is a hash such as machines-room; a view name is one of VIEWS.
//   Timing: the browser starts in about 1 s; loading the 13 MB page about 2 s; a screenshot 1 to 3 s; 120 frames well under 1 s.
//   Expected output: shot prints the path and the number of errors; frames prints one line of numbers; errors prints nothing
//   and exits 0 when the page logged none.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rm, rmSync, readFileSync, writeFileSync, readdirSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- finding the browser
export function findBrowser() {
  const c = [process.env.BL_BROWSER,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'];
  for (const p of c) if (p && existsSync(p)) return p;
  return null;
}
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

// ---------------------------------------------------------------- the six 3D views and the steps that reach them
// route: the hash. steps: JavaScript evaluated in the page after the route has opened. ready: an expression that is true once the
// view is built and has what it draws. These are the steps used for the "before" and every later capture, so they stay together here.
export const VIEWS = {
  'machines-room': { route: 'machines-room', steps: '', ready: 'BL.gl.views.length > 0', view: '#machines-3d' },
  // The tracks are computed on Run (the page does not replay saved ones): the Run button starts a job that runs in slices,
  // and the replay then draws them. ready: the job is done and the replay finished (the nodes are at their full time).
  'particles-tracks': { route: 'particles-tracks', view: '#pt-tr-view', steps: "document.getElementById('pt-tr-run').click()",
    ready: "BL.gl.views.length > 0 && !!document.querySelector('#pt-tr-stage .gl-wrap') && /done|finished|Done/i.test(document.querySelector('#pt-tr-stage')?.parentNode?.parentNode?.textContent || '') || false" },
  // planning: the 3D panel is built on entry; Calculate fills it with the isodose surfaces of the dose
  'tps3d': { route: 'tps-opposed', steps: "document.getElementById('tps-calc').click()", ready: "BL.tps.current() && BL.tps.current().done && BL.gl.views.length > 0", view: '#tps-3d-view' },
  // CT: the scan runs on Scan; the volume view is drawn once the scan has finished (an image and no job)
  'ct3d': { route: 'ct-thorax', steps: "document.getElementById('ct-pane-switch-3').click(); document.getElementById('ct-scan').click()", ready: "BL.ct.state() && !BL.ct.state().job && BL.ct.state().img && BL.gl.views.length > 0", view: '#ct-3d-view' },
  'mrspins': { route: 'mrphys-spins', steps: '', ready: 'BL.gl.views.length > 0', view: '#mrphys-spins-3d' },
  // the CT scanner room is the CT page's second 3D view (BL.gl.views[1], vi: 1), built after the volume; the first scan runs on entry
  // (both are panes of the stage: with two panes side by side the page opens on the image and the sinogram, and "Volume" on the switch shows these two)
  'ctroom': { route: 'ct-thorax', vi: 1, steps: "document.getElementById('ct-pane-switch-3').click()", ready: 'BL.ct.state() && !BL.ct.state().job && BL.ct.state().img && BL.gl.views.length > 1', view: '#ct-room-view' }
};

// ---------------------------------------------------------------- a small PNG decoder (8-bit grey, RGB, RGBA, grey+alpha; not interlaced)
export function decodePng(buf) {
  if (typeof buf === 'string') buf = readFileSync(buf);
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('decodePng: not a PNG file');
  let p = 8, width = 0, height = 0, depth = 0, ctype = 0, interlace = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = d.readUInt32BE(0); height = d.readUInt32BE(4); depth = d[8]; ctype = d[9]; interlace = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8) throw new Error('decodePng: only 8-bit PNG is supported, this one is ' + depth + '-bit');
  if (interlace) throw new Error('decodePng: interlaced PNG is not supported');
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ctype];
  if (!ch) throw new Error('decodePng: colour type ' + ctype + ' (palette) is not supported');
  const raw = inflateSync(Buffer.concat(idat)), stride = width * ch, cur = Buffer.alloc(stride), prev = Buffer.alloc(stride);
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0, b = prev[i], c = i >= ch ? prev[i - ch] : 0; let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      else if (f !== 0) throw new Error('decodePng: bad filter ' + f);
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = 4 * (y * width + x), s = x * ch;
      if (ch === 1 || ch === 2) { out[o] = out[o + 1] = out[o + 2] = cur[s]; out[o + 3] = ch === 2 ? cur[s + 1] : 255; }
      else { out[o] = cur[s]; out[o + 1] = cur[s + 1]; out[o + 2] = cur[s + 2]; out[o + 3] = ch === 4 ? cur[s + 3] : 255; }
    }
    cur.copy(prev);
  }
  return { width, height, data: out };
}

// ---------------------------------------------------------------- launching and the session
const live = new Map();                                   // every browser this run started: pid -> its profile folder, killed on exit
const ending = new Map();                                 // asked to close, still writing their profile away: child process -> folder
const PREFIX = 'bl-browser-', alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// the profile folders of runs that were killed: the next run takes a few of them away (never one whose run still lives, nor a young one)
let swept = false;
const sweep = () => {
  if (swept) return; swept = true; const t0 = Date.now();
  try {
    for (const f of readdirSync(tmpdir())) {
      const m = /^bl-browser-(\d+)-\w+$/.exec(f); if (!m || Date.now() - t0 > 1500) continue;
      const d = join(tmpdir(), f);
      try { if (alive(+m[1]) || Date.now() - statSync(d).mtimeMs < 600000 || existsSync(join(d, 'lockfile'))) continue; rmSync(d, { recursive: true, force: true }); } catch { /* in use: another time */ }
    }
  } catch { /* no temporary folder to read */ }
};
// beamline-lab.html is a fragment (no doctype, no charset: build.mjs adds them only in preview.html and the desktop copy), so a browser
// reads it as Latin-1 in quirks mode. It is wrapped as build.mjs does, once a run and again only when the file has changed: the page is
// 14 MB, and a copy for every page opened filled the disk and kept the virus scanner busy.
const wraps = new Map(); let wrapDir = '';
const wrapped = f => {
  const st = statSync(f), key = f + '|' + st.size + '|' + st.mtimeMs; if (wraps.has(key)) return wraps.get(key);
  const b = Buffer.alloc(400), h = openSync(f, 'r'); let n = 0; try { n = readSync(h, b, 0, 400, 0); } finally { closeSync(h); }
  let w = f;
  if (!/<!doctype/i.test(b.subarray(0, n).toString('latin1'))) {
    if (!wrapDir || !existsSync(wrapDir)) wrapDir = mkdtempSync(join(tmpdir(), PREFIX + process.pid + '-'));
    w = join(wrapDir, 'wrapped_' + (wraps.size + 1) + '.html');
    writeFileSync(w, '<!doctype html><html lang="en-AU"><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + readFileSync(f, 'utf8') + '</body></html>');
  }
  wraps.set(key, w); return w;
};
// kills the process tree, then any browser process still carrying this run's profile folder (the launcher's pid is not always the
// browser's, so the folder name in the command line is the sure way to find them)
const killTree = (pid, dir) => {
  try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ }
  if (!dir) return;
  const tag = dir.split(/[\\/]/).pop();
  try { spawnSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*" + tag + "*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { stdio: 'ignore' }); } catch { /* gone */ }
};
const remove = (dir, n) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: n, retryDelay: 100 }); } catch { /* still held: the sweep of a later run takes it */ } };
process.on('exit', () => {
  for (const [pid, dir] of live) { killTree(pid, dir); remove(dir, 10); }
  for (const [proc, dir] of ending) { try { proc.kill('SIGKILL'); } catch { /* gone */ } remove(dir, 0); }
  if (wrapDir) remove(wrapDir, 10);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));

export async function launch(o = {}) {
  const exe = findBrowser();
  if (!exe) throw new Error('No Edge or Chrome found (set BL_BROWSER to the browser program).');
  const opt = Object.assign({ headless: true, width: 1280, height: 900, dpr: 1, raf: 'auto' }, o);
  sweep();
  const port = opt.port || await freePort(), dir = mkdtempSync(join(tmpdir(), PREFIX + process.pid + '-'));
  // (no --remote-allow-origins: Node's WebSocket sends no Origin, so the debugging port need not accept other local pages)
  const args = ['--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-breakpad', '--disable-default-apps',
    '--disable-component-extensions-with-background-pages', '--disable-client-side-phishing-detection', '--metrics-recording-only', '--no-service-autorun',
    // no page kept for going back and no spare page: with them one session held nine copies of the page
    '--disable-features=msEdgeSidebarV2,BackForwardCache,SpareRendererForSitePerProcess,OptimizationHints,Translate,MediaRouter',
    '--window-size=' + opt.width + ',' + opt.height, 'about:blank'];
  if (opt.graphics === 'software') args.unshift('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  if (opt.graphics === 'off') args.unshift('--disable-webgl');
  if (opt.headless) args.unshift('--headless=new');
  const proc = spawn(exe, args, { stdio: 'ignore', windowsHide: true });
  live.set(proc.pid, dir);
  let closed = false;
  const cleanup = async () => {
    if (closed) return; closed = true;
    // asked to close, the browser takes its pages with it at once. Writing its profile away can take it ten seconds more on a busy
    // computer: nobody waits for that. Its folder is removed when it has ended, or else by the sweep of a later run
    let asked = false;
    if (ws && ws.readyState === 1) {
      const off = new Promise(r => ws.addEventListener('close', () => r(true), { once: true }));
      try { ws.send(JSON.stringify({ id: 1e9, method: 'Browser.close' })); asked = await Promise.race([off, sleep(4000).then(() => false)]); } catch { /* the socket went first */ }
    }
    if (!asked) { try { ws && ws.close(); } catch { /* closed */ } killTree(proc.pid, dir); await sleep(300); }
    if (asked && proc.exitCode === null && proc.signalCode === null) {
      live.delete(proc.pid); ending.set(proc, dir); proc.unref();
      proc.once('exit', () => { ending.delete(proc); rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }, () => { }); });
      return;
    }
    live.delete(proc.pid);
    for (let i = 0; i < 40; i++) { try { rmSync(dir, { recursive: true, force: true }); break; } catch { await sleep(150); } }
  };
  let ws = null;
  try {
    let page = null;
    for (let i = 0; i < 80 && !page; i++) {
      try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(t => t.type === 'page'); } catch { /* not up yet */ }
      if (!page) await sleep(250);
    }
    if (!page) throw new Error('the browser did not offer a page on port ' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('DevTools websocket refused'))); });
    return await makeSession(ws, opt, cleanup, dir);
  } catch (e) { await cleanup(); throw e; }
}

async function makeSession(ws, opt, cleanup, dir) {
  let id = 0, errs = [], waiters = new Map(), loaded = false;
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiters.has(m.id)) { const w = waiters.get(m.id); waiters.delete(m.id); m.error ? w.rej(new Error(m.method + ' ' + m.error.message)) : w.res(m.result); return; }
    const p = m.params || {};
    if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') errs.push('console.error: ' + p.args.map(a => a.value !== undefined ? a.value : a.description || a.type).join(' '));
    else if (m.method === 'Runtime.exceptionThrown') errs.push('exception: ' + (p.exceptionDetails.exception ? p.exceptionDetails.exception.description : p.exceptionDetails.text));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error') errs.push('log: ' + p.entry.text + (p.entry.url ? ' (' + p.entry.url + ')' : ''));
    else if (m.method === 'Page.loadEventFired') loaded = true;
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const my = ++id; waiters.set(my, { res, rej }); ws.send(JSON.stringify({ id: my, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  try { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (e) { /* older browsers: focus events then need a focused window */ }
  const setSize = () => send('Emulation.setDeviceMetricsOverride', { width: opt.width, height: opt.height, deviceScaleFactor: opt.dpr, mobile: false });
  await setSize();
  const S = {};
  S.send = send;
  S.version = ((await send('Browser.getVersion')).product || '') + '';
  S.userAgent = (await send('Browser.getVersion')).userAgent || '';
  S.eval = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page exception: ' + (r.exceptionDetails.exception ? (r.exceptionDetails.exception.description || r.exceptionDetails.exception.value) : r.exceptionDetails.text));
    return r.result.value;
  };
  S.wait = sleep;
  S.waitFor = async (expression, timeoutMs = 15000) => {
    const t0 = Date.now(); let last;
    while (Date.now() - t0 < timeoutMs) { try { last = await S.eval('!!(' + expression + ')'); if (last) return true; } catch (e) { last = e.message; } await sleep(100); }
    throw new Error('waitFor timed out after ' + timeoutMs + ' ms: ' + expression + (typeof last === 'string' ? ' (' + last + ')' : ''));
  };
  S.errors = () => errs.slice();
  S.open = async (fileOrUrl, route) => {
    // a query before the hash stays before it; a route is the hash
    let [base, query = ''] = fileOrUrl.replace(/#.*$/, '').split('?'), url;
    if (/^file:/i.test(base)) base = fileURLToPath(base);
    if (/^(http|https|about):/i.test(base)) url = base;
    else url = pathToFileURL(wrapped(resolve(base))).href;
    if (query) url += '?' + query;
    if (route) url += '#' + route.replace(/^#/, '');
    await send('Page.navigate', { url: 'about:blank' }); await sleep(50);
    errs = []; loaded = false;
    if (opt.raf === true) await send('Page.addScriptToEvaluateOnNewDocument', { source: RAF_SHIM });
    await send('Page.navigate', { url });
    for (let i = 0; i < 300 && !loaded; i++) await sleep(100);
    if (!loaded) throw new Error('the page did not finish loading: ' + url);
    if (!/feature_probe.html/.test(url)) await S.waitFor("window.BL && BL.route", 20000);   // a lab page: wait for its start-up
    S.url = url;
    if (opt.raf === 'auto' && !/feature_probe.html/.test(url) && !(await S.rafWorks())) { await S.eval(RAF_SHIM); S.rafShimmed = true; }
    return url;
  };
  // does requestAnimationFrame fire here? (headless Edge: see rafWorks in the report; the shim is installed only if it does not)
  S.rafWorks = () => S.eval('new Promise(r => { let n = 0; const to = setTimeout(() => r(false), 1500); (function f() { if (++n >= 5) { clearTimeout(to); r(true); } else requestAnimationFrame(f); })(); })');
  S.screenshot = async (path, o = {}) => {
    const p = { format: 'png', captureBeyondViewport: false };
    if (o.clip) p.clip = { x: o.clip.x, y: o.clip.y, width: o.clip.width !== undefined ? o.clip.width : o.clip.w, height: o.clip.height !== undefined ? o.clip.height : o.clip.h, scale: 1 };
    const bytes = Buffer.from((await send('Page.captureScreenshot', p)).data, 'base64');
    if (path) writeFileSync(path, bytes);
    return bytes;
  };
  S.pixels = b => decodePng(b);
  S.setTheme = async theme => {
    if (theme !== 'dark' && theme !== 'light') throw new Error("setTheme: 'dark' or 'light'");
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    // the lab's own switch, as a person uses it: the theme button (#top-theme, src/ui.js themeButton) steps auto, light, dark; each
    // press saves the setting, sets data-theme (BL.onTheme listeners fire on it) and repaints the button's icon and name. Pressed
    // until the saved setting is the one asked for. A page without the button gets the setting and the attribute directly.
    await S.eval("(() => { const t = '" + theme + "', b = document.getElementById('top-theme'), get = () => { try { return BL.store.get('theme', 'auto'); } catch (e) { return null; } };" +
      " if (b) { for (let i = 0; i < 3 && get() !== t; i++) b.click(); if (get() === t) return; }" +
      " try { BL.store.set('theme', t); } catch (e) { } document.documentElement.setAttribute('data-theme', t); })()");
    await sleep(120);
  };
  S.waitView = async (i = 0, timeoutMs = 20000) => {
    await S.waitFor('window.BL && BL.gl && BL.gl.views && BL.gl.views.length > ' + i, timeoutMs);
    await S.eval('new Promise(r => { let n = 0; (function f() { if (++n >= 3) r(); else requestAnimationFrame(f); })(); })');
  };
  // renders view i and reads its default framebuffer in the same task (preserveDrawingBuffer is false); rows are returned from the top
  S.canvasPixels = async (i, x, y, w, h) => {
    const r = await S.eval('(() => { const v = BL.gl.views[' + i + '], c = v.canvas || v.el.querySelector("canvas"), gl = c.getContext("webgl2");' +
      'v.renderNow(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); const W = ' + w + ', H = ' + h + ', buf = new Uint8Array(W * H * 4);' +
      'gl.readPixels(' + x + ', c.height - ' + y + ' - H, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);' +
      'const out = new Uint8Array(W * H * 4); for (let j = 0; j < H; j++) out.set(buf.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4);' +
      'let s = ""; for (let k = 0; k < out.length; k += 8192) s += String.fromCharCode.apply(null, out.subarray(k, k + 8192)); return { w: c.width, h: c.height, b64: btoa(s) }; })()');
    return { width: r.w, height: r.h, data: new Uint8Array(Buffer.from(r.b64, 'base64')) };
  };
  S.frameTimes = async (i, n = 120) => S.eval('(() => { const v = BL.gl.views[' + i + '], c = v.canvas || v.el.querySelector("canvas"), gl = c.getContext("webgl2"), px = new Uint8Array(4), N = ' + n + ';' +
    'const yaw0 = v.cam ? v.cam.yaw : 0, t = [];' +
    'v.renderNow(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);' +                  // one warm-up draw: shaders, buffers
    'for (let k = 0; k < N; k++) { v.setCamera({ yaw: yaw0 + 0.7 * (k + 1) }, false); const a = performance.now(); v.renderNow(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); }' +
    'v.setCamera({ yaw: yaw0 }, false); const s = t.slice().sort((a, b) => a - b), q = f => s[Math.min(N - 1, Math.floor(f * N))], d = gl.getExtension("WEBGL_debug_renderer_info");' +
    'return { n: N, median: (s[(N - 1) >> 1] + s[N >> 1]) / 2, p95: q(0.95), mean: t.reduce((a, b) => a + b, 0) / N, min: s[0], max: s[N - 1], renderer: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), canvas: c.width + "x" + c.height }; })()');
  S.close = cleanup;
  return S;
}

const RAF_SHIM = 'window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16); window.cancelAnimationFrame = id => clearTimeout(id);';

// opens one of the VIEWS: route, the steps, then waits until it is ready and drawn
export async function openView(S, file, name, o = {}) {
  const V = VIEWS[name]; if (!V) throw new Error('unknown view ' + name + ' (one of ' + Object.keys(VIEWS).join(', ') + ')');
  await S.open(file + (o.query ? '?' + o.query : ''), V.route);
  await S.waitView(0);
  if (o.theme) await S.setTheme(o.theme);
  if (V.steps) await S.eval(V.steps);
  // CT reconstructs the volume while drawing the scanner on the software renderer.
  await S.waitFor(V.ready, V.route === 'ct-thorax' ? 180000 : 60000);
  await S.eval('new Promise(r => setTimeout(r, ' + (V.settle || 800) + '))');
  if (V.view) await S.eval("document.querySelector('" + V.view + "').scrollIntoView({ block: 'center' })"), await S.wait(300);
  await S.eval('BL.gl.views.forEach(v => v.renderNow())');
  return V;
}

// ---------------------------------------------------------------- the command line
async function cli(argv) {
  const [cmd, ...rest] = argv, flags = {}, pos = [];
  for (let i = 0; i < rest.length; i++) { if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[++i]; else pos.push(rest[i]); }
  const page = resolve(flags.page || join(HERE, '..', 'beamline-lab.html'));
  if (!findBrowser()) { console.log('No Edge or Chrome found; set BL_BROWSER.'); return 2; }
  const S = await launch({ dpr: flags.dpr ? +flags.dpr : 1 });
  try {
    const open = async r => {
      if (VIEWS[r]) return openView(S, page, r, { query: flags.query, theme: flags.theme });
      await S.open(page + (flags.query ? '?' + flags.query : ''), r); if (flags.theme) await S.setTheme(flags.theme); await S.wait(1500);
    };
    if (cmd === 'shot') { await open(pos[0]); await S.screenshot(resolve(pos[1])); console.log(pos[1] + '  errors: ' + S.errors().length); return S.errors().length ? 1 : 0; }
    if (cmd === 'frames') {
      await open(pos[0]); const vi = (VIEWS[pos[0]] && VIEWS[pos[0]].vi) || 0; await S.waitView(vi); const r = await S.frameTimes(vi, flags.n ? +flags.n : 120);
      console.log(JSON.stringify(r)); return 0;
    }
    if (cmd === 'errors') { await open(pos[0]); const e = S.errors(); for (const x of e) console.log(x); return e.length ? 1 : 0; }
    if (cmd === 'probe') {
      await S.open(join(HERE, 'feature_probe.html')); await S.waitFor("document.title === 'done'", 20000);
      console.log(await S.eval("document.getElementById('out').textContent")); return 0;
    }
    console.log('usage: node tools/browser.mjs shot|frames|errors <route|view> ... | probe'); return 2;
  } finally { await S.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) cli(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.message); process.exit(1); });
