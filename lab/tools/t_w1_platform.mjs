// Wave 1, platform items 2 to 4, 6 and 7 (item 1, the worker threads, is tools/t_w1_worker.mjs).   node tools/t_w1_platform.mjs
//   2  saved progress: a format number inside the saved state, an unversioned state kept whole, a visible notice when a
//      save fails (BL.store.ok()), no silent overwrite between two windows
//   3  one file that fails to load does not blank the program: the build isolates each file and records the failure, and
//      exits with code 1 when a file is left out (built in a temporary folder outside the project); a global error net
//   4  accessibility basics: page language, a title per route, a skip link, the page title as h1, the slider focus ring,
//      control edges at 3:1, phone-width targets, the two layout nits, DESIGN.md in step with the shipped colours
//   6  the test runner: a full tier with the three physics suites, strict cross-links by default
//   7  the installer and launcher name both copyright holders as AUTHORS.md does
//   8  a started mission credits nothing until the trainee has acted after the start (src/core.js, BL.missions)
// Every scenario that needs a fresh page runs in its own worker thread (a new global object and storage), not a new process.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url)), lab = join(here, '..');
const KEY = 'beamline-lab-v1';
const J = x => JSON.stringify(x);

// ------------------------------------------------------------------------------------------------- scenarios (worker side)
const SCENARIOS = {
  // a state saved before format numbers existed loads whole, and the next save keeps it and adds the number
  unversioned({ check, boot }) {
    const old = { role: 'romp', levels: { l1: 3, l2: 2 }, quiz: { seen: { 'w1-001': { n: 2, ok: 1, last: 1, t: 1700000000000 } } }, tourDone: true, lab: { tab: 'x' } };
    const app = boot({ quiet: true, storage: { [KEY]: J(old) } }), BL = app.BL, ls = globalThis.localStorage;
    // (the question section fills in empty parts of its own entry when it reads it; the trainee's records are what must survive)
    check('an unversioned saved state loads whole (read as format 0)', BL.store.loadedFormat === 0 && BL.role() === 'romp' && J(BL.store.get('levels')) === J(old.levels) && J(BL.store.get('quiz').seen) === J(old.quiz.seen) && BL.store.get('tourDone') === true && J(BL.store.get('lab')) === J(old.lab),
      'format ' + BL.store.loadedFormat);
    BL.store.set('w1', 1); BL.store.flush();
    const s = JSON.parse(ls.getItem(KEY));
    check('the next save keeps every old entry and adds _v = ' + BL.store.FORMAT, ['role', 'levels', 'tourDone', 'lab'].every(k => J(s[k]) === J(old[k])) && J(s.quiz.seen) === J(old.quiz.seen) && s.w1 === 1 && s._v === 1, '_v ' + s._v);
    check('BL.store.ok() is true after a save that worked', BL.store.ok() === true);
  },
  // a state from a newer program keeps its number
  newer({ check, boot }) {
    const app = boot({ quiet: true, storage: { [KEY]: J({ _v: 7, levels: { l1: 1 } }) } }), BL = app.BL;
    BL.store.set('w1', 1); BL.store.flush();
    const s = JSON.parse(globalThis.localStorage.getItem(KEY));
    check('a newer format number is read and never lowered', BL.store.loadedFormat === 7 && s._v === 7 && s.levels.l1 === 1, 'format ' + BL.store.loadedFormat + ', saved ' + s._v);
  },
  // a save that fails is shown on the page until a save works again
  savefail({ check, boot }) {
    const app = boot({ quiet: true }), BL = app.BL, ls = globalThis.localStorage, realSet = ls.setItem, realGet = ls.getItem;
    app.visit('home');
    check('no notice while saving works', !app.$('#save-warn') || app.$('#save-warn').hidden);
    ls.setItem = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; };
    BL.store.set('w1', 1); BL.store.flush();
    const box = app.$('#save-warn');
    check('a failed save: BL.store.ok() is false', BL.store.ok() === false);
    check('a failed save shows a notice that says so (role alert)', !!box && !box.hidden && /not being saved/.test(box.textContent) && box.getAttribute('role') === 'alert', box ? box.textContent.slice(0, 80) : 'no #save-warn');
    check('the notice sits above the page, in the content column', !!box && box.parentNode === app.$('#shell') && box.nextSibling === app.$('#view'));
    BL.store.set('w1', 2); BL.store.flush();
    check('a second failure does not add a second notice', app.$$('#save-warn').length === 1);
    ls.setItem = realSet; BL.store.flush();
    check('a save that works again clears the notice and keeps the change', BL.store.ok() === true && app.$('#save-warn').hidden && JSON.parse(ls.getItem(KEY)).w1 === 2);
    ls.getItem = () => { throw new Error('blocked by a policy'); };
    BL.store.set('w1', 3); BL.store.flush();
    check('storage that cannot be read at all is shown the same way', BL.store.ok() === false && !app.$('#save-warn').hidden);
    app.click('#save-warn-close');
    BL.store.set('w1', 4); BL.store.flush();
    check('"Hide this" hides it for the rest of the session', app.$('#save-warn').hidden && BL.store.ok() === false);
    ls.getItem = realGet;
  },
  // two windows of the same page share one storage
  twowindows({ check, boot, makeEvent }) {
    const app = boot({ quiet: true }), BL = app.BL, ls = globalThis.localStorage;
    const other = f => { const o = JSON.parse(ls.getItem(KEY)); f(o); ls.setItem(KEY, J(o)); };
    BL.store.set('mine', 1); BL.store.flush();
    other(o => { o.theirs = 2; });                                    // the other window saves, unseen by this one
    BL.store.set('mine', 3); BL.store.flush();
    let s = JSON.parse(ls.getItem(KEY));
    check('a save after another window saved keeps the other window’s entries', s.theirs === 2 && s.mine === 3, J({ mine: s.mine, theirs: s.theirs }));
    other(o => { o.mine = 99; o.theirs = 4; });
    BL.store.set('mine', 5); BL.store.flush(); s = JSON.parse(ls.getItem(KEY));
    check('an entry changed in both windows: this window’s save sets that entry only', s.mine === 5 && s.theirs === 4, J({ mine: s.mine, theirs: s.theirs }));
    other(o => { o.theirs = 6; o.extra = 'x'; });
    globalThis.dispatchEvent(makeEvent('storage', { key: KEY, bubbles: false }));
    check('the browser’s storage event brings the other window’s entries in at once', BL.store.get('theirs') === 6 && BL.store.get('extra') === 'x' && BL.store.get('mine') === 5);
    const told = () => app.$$('#toasts .toast').filter(t => /another window/.test(t.textContent)).length;
    check('the trainee is told that another window is open', told() === 1);
    globalThis.dispatchEvent(makeEvent('storage', { key: KEY, bubbles: false }));
    globalThis.dispatchEvent(makeEvent('storage', { key: 'some-other-key', bubbles: false }));
    check('...once', told() === 1);
    BL.store.set('pending', 7);                                       // not saved yet when the other window saves
    other(o => { o.theirs = 8; });
    globalThis.dispatchEvent(makeEvent('storage', { key: KEY, bubbles: false }));
    BL.store.flush(); s = JSON.parse(ls.getItem(KEY));
    check('a change not yet saved here survives a save in the other window', s.pending === 7 && s.theirs === 8 && BL.store.get('pending') === 7);
    BL.store.reset();
    check('erasing writes an empty state (no format number on nothing)', ls.getItem(KEY) === '{}');
  },
  // the built page in a browser's order: each script runs; an error escaping a script goes to the window's listeners
  page({ check, bootPage, data }) {
    const app = bootPage(readFileSync(data.html, 'utf8'), { quiet: true }), BL = app.BL;
    if (data.expect === 'start') {
      check('the program starts although one file throws while it loads', !!BL && BL.started === true);
      check('the files after the failing one ran', BL && BL.W1A === 'loaded' && BL.W1B === 'started' && BL.W1C === 'loaded', BL ? J([BL.W1A, BL.W1B, BL.W1C]) : 'no BL');
      check('the failure is recorded in BL.loadErrors with its file and message', BL && BL.loadErrors.length === 1 && BL.loadErrors[0].file === 'mods/b_throw.js' && /w1 load test/.test(BL.loadErrors[0].message), BL ? J(BL.loadErrors) : '');
      const warn = app.$('#load-warn');
      check('a notice above the page names the file', !!warn && /mods\/b_throw\.js/.test(warn.textContent) && warn.getAttribute('role') === 'alert', warn ? warn.textContent.slice(0, 120) : 'no #load-warn');
      check('no error escaped a script', app.errors.length === 0, app.errors.map(e => e.error && e.error.message).join('; '));
      app.visit('home');
      check('pages still open', app.document.getElementById('view').childNodes.length > 0);
    } else {
      check('when the program cannot start at all, the page says so and names the part', /Beamline Lab could not start/.test(app.text('#view')) && /app\.js/.test(app.text('#view')), app.text('#view').slice(0, 120));
    }
  },
  // language, window titles, skip link, headings, the error net
  a11y({ check, boot, makeEvent }) {
    const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL, doc = app.document;
    check('the page language is en-AU', doc.documentElement.getAttribute('lang') === 'en-AU');
    const tank = BL.sections(null, true).find(s => s.id === 'tank'), pre = (BL.PRESETS.tank || []).find(p => p.id === 'pdd6');
    app.visit('tank-pdd6');
    check('a set-up has its own window title', doc.title === tank.title + ', ' + pre.title + ' | Beamline Lab', doc.title);
    app.visit('tank');
    check('a section has its own window title', doc.title === tank.title + ' | Beamline Lab', doc.title);
    const m = BL.MODULES[0]; app.visit('module-' + m.id);
    check('a module has its own window title', doc.title === m.title + ' | Beamline Lab', doc.title);
    const seen = new Set(), routes = ['home', 'tank', 'tank-pdd6', 'module-' + m.id, 'questions', 'missions', 'data', 'about', 'beams', 'brachy'].filter(r => BL.views[r.split('-')[0]]);
    for (const r of routes) { app.visit(r); seen.add(doc.title); }
    check('ten routes, ten different titles', seen.size === routes.length, seen.size + ' of ' + routes.length);
    // skip link
    const skip = app.$('#skip-link');
    check('"Skip to main content" is the first element of the page', !!skip && app.$('#app').firstElementChild === skip && /Skip to main content/.test(skip.textContent));
    app.visit('tank-pdd6');
    app.click('#skip-link');
    check('it moves the focus to the page and leaves the route alone', doc.activeElement === app.$('#view') && globalThis.location.hash === '#tank-pdd6' && app.$('#view').getAttribute('tabindex') === '-1', globalThis.location.hash);
    // headings
    const h1 = app.$$('#view h1');
    check('the water tank page has one h1, its title', h1.length === 1 && h1[0].classList.contains('wb-title') && h1[0].textContent === tank.title, h1.length + ' h1');
    // errors outside enter()
    const toasts = () => app.$$('#toasts .toast').filter(t => /Something went wrong/.test(t.textContent)).length;
    globalThis.dispatchEvent(makeEvent('error', { error: new Error('w1 handler test'), message: 'Uncaught Error: w1 handler test', bubbles: false }));
    globalThis.dispatchEvent(makeEvent('unhandledrejection', { reason: new Error('w1 rejection test'), bubbles: false }));
    globalThis.dispatchEvent(makeEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.', bubbles: false }));
    check('errors outside a page are recorded in BL.errors (the layout notice is not)', BL.errors.length === 2 && /w1 handler test/.test(BL.errors[0].message) && /w1 rejection test/.test(BL.errors[1].message), J(BL.errors.map(e => e.message)));
    check('the trainee is told once', toasts() === 1, toasts() + ' toasts');
    check('BL.loadErrors is the page’s record of files that did not load (none here)', Array.isArray(BL.loadErrors) && BL.loadErrors === globalThis.BL_LOAD_ERRORS && BL.loadErrors.length === 0);
  },
  // item 8: a started mission credits nothing until the trainee acts after the start
  missions({ check, boot }) {
    const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js'], quiet: true }), BL = app.BL, M = BL.missions;
    BL.addMission({ id: 'w1-arm', section: 'tank', title: 'Arming test', steps: ['one', 'two'], stars: ['a', 'b', 'c'] });
    BL.addMission({ id: 'w1-auto', section: 'tank', title: 'Automatic test', auto: true });
    app.visit('tank');
    const quiet = () => M.step('w1-arm', 0) === false && M.progress('w1-arm', 0.5, 'half') === false && M.complete('w1-arm', { stars: 3 }) === false;
    const clean = () => { const s = M.state('w1-arm'); return !s.done && !s.result && s.steps.every(x => !x) && s.progress === 0; };
    M.start('w1-arm', { go: false });
    check('after start, step, progress and complete are quiet and change nothing', M.armed() === false && quiet() && clean());
    app.$('#view').dispatchEvent(new globalThis.Event('change'));
    check('an event the page makes itself (isTrusted false) does not arm it', M.armed() === false && quiet() && clean());
    const btn = globalThis.document.createElement('button'); btn.id = 'w1-arm-start'; btn.addEventListener('click', () => M.start('w1-arm', { go: false })); app.$('#view').appendChild(btn);
    app.click('#w1-arm-start');
    check('the click that started the mission does not arm it', M.active() === 'w1-arm' && M.armed() === false && quiet() && clean());
    app.fire('#view', 'keydown', { key: 'a' });
    check('the trainee’s first key after the start arms it, and then it credits', M.armed() === true && M.step('w1-arm', 0) === true && M.progress('w1-arm', 0.5) === true && M.complete('w1-arm', { stars: 2 }) === true && M.state('w1-arm').stars === 2);
    M.start('w1-arm', { go: false });
    check('a replay of a finished mission starts unarmed again', M.armed() === false && M.complete('w1-arm', { stars: 3 }) === false && M.state('w1-arm').stars === 2);
    app.click('#w1-arm-start'); app.click('#view');
    check('a click arms it (app.click)', M.armed() === true && M.complete('w1-arm', { stars: 3 }) === true && M.state('w1-arm').stars === 3);
    M.start('w1-arm', { go: false }); app.input('#view', 'x');
    check('an input arms it (app.input)', M.armed() === true);
    const done = globalThis.document.createElement('button'); done.id = 'w1-arm-done'; done.addEventListener('click', () => M.complete('w1-arm', { stars: 1 })); app.$('#view').appendChild(done);
    M.start('w1-arm', { go: false }); app.click('#w1-arm-done');
    check('a page that meets the goal inside the trainee’s own click is credited at once', M.state('w1-arm').result && M.state('w1-arm').result.stars === 1);
    M.stop();
    check('after stop nothing is armed', M.armed() === false);
    check('automatic missions are exempt (credited without a start)', M.complete('w1-auto') === true && M.state('w1-auto').done);
  },
  // every section, module and tutorial page: how many h1 headings (pages built on the workbench or reading layout must have one)
  headings({ check, boot, report }) {
    const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL;
    const routes = BL.sections(null, true).filter(s => BL.views[s.id]).map(s => s.id).concat((BL.MODULES || []).slice(0, 5).map(m => 'module-' + m.id), (BL.TUTORIALS || []).slice(0, 5).map(t => 'tutorial-' + t.id));
    const two = [], made = [], hand = [], other = [];
    for (const r of routes) {
      app.visit(r); app.pump(2);
      const h1 = app.$$('#view h1'), layout = app.$$('#view .wb-title, #view .rd-title');
      if (h1.length > 1) two.push(r + ' (' + h1.length + ')');
      else if (layout.length && h1.length === 1 && layout[0] === h1[0]) made.push(r);
      else if (layout.length) hand.push(r + ' (' + layout[0].localName + '.' + layout[0].className.split(' ')[0] + ')');
      else if (h1.length !== 1) other.push(r);
    }
    check('no page has two h1 headings', two.length === 0, two.join(', '));
    check('pages built with BL.ui.workbench or BL.ui.reading have their title as the one h1', made.length >= 25, made.length + ' of ' + routes.length + ' pages');
    report('page heads built by hand with a .wb-title that is not an h1 (for their owners): ' + (hand.length ? hand.join(', ') : 'none'));
    report('pages on other layouts with no h1 (for their owners): ' + (other.length ? other.join(', ') : 'none'));
  },
};

if (!isMainThread) {
  const dom = await import('./dom.mjs');
  const out = [], check = (name, ok, detail) => out.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) }), report = text => out.push({ note: text });
  try { await SCENARIOS[workerData.name]({ check, report, boot: dom.boot, bootPage: dom.bootPage, makeEvent: dom.makeEvent, data: workerData }); }
  catch (e) { out.push({ name: workerData.name + ' ran to the end', ok: false, detail: ((e && e.stack) || String(e)).split('\n').slice(0, 4).join(' | ') }); }
  parentPort.postMessage(out);
  process.exit(0);
}

// ------------------------------------------------------------------------------------------------------- main thread
let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
function scenario(name, data) {
  return new Promise(res => {
    const w = new Worker(new URL(import.meta.url), { workerData: Object.assign({ name }, data || {}) });
    let got = null;
    w.on('message', m => { got = m; });
    w.on('error', e => { got = [{ name: name + ' worker', ok: false, detail: String(e && e.stack || e).split('\n').slice(0, 3).join(' | ') }]; });
    w.on('exit', () => { for (const r of got || [{ name: name + ' returned results', ok: false }]) { if (r.note) console.log('note ' + r.note); else check(r.name, r.ok, r.detail); } res(); });
  });
}
const read = f => readFileSync(join(lab, f), 'utf8');

console.log('--- 2. saved progress ---');
await scenario('unversioned'); await scenario('newer'); await scenario('savefail'); await scenario('twowindows');

console.log('\n--- 3. a file that fails to load; the build (in a temporary folder outside the project) ---');
const tmpRoot = join(tmpdir(), 'bl-w1-platform-' + process.pid);
function tree(name, files) {
  const root = join(tmpRoot, name, 'lab');
  mkdirSync(join(root, 'src', 'mods'), { recursive: true }); mkdirSync(join(root, 'tools'), { recursive: true });
  copyFileSync(join(lab, 'build.mjs'), join(root, 'build.mjs'));
  copyFileSync(join(lab, 'tools', 'files.mjs'), join(root, 'tools', 'files.mjs'));
  for (const f of ['page.html', 'core.js', 'ui.js', 'app.js', 'engine.js', 'levels.js']) copyFileSync(join(lab, 'src', f), join(root, 'src', f));
  for (const f of Object.keys(files)) writeFileSync(join(root, 'src', f), files[f]);
  return root;
}
async function build(root) {
  const logs = [], realLog = console.log, before = process.exitCode;
  console.log = (...a) => logs.push(a.join(' '));
  process.exitCode = 0;
  try { await import(pathToFileURL(join(root, 'build.mjs')).href); } catch (e) { logs.push('THREW ' + e.message); } finally { console.log = realLog; }
  const code = process.exitCode || 0;
  process.exitCode = before;
  return { code, log: logs.join('\n') };
}
const MODS = {
  'mods/a_ok.js': "(function () { 'use strict'; window.BL.W1A = 'loaded'; })();\n",
  'mods/b_throw.js': "(function () { 'use strict'; window.BL.W1B = 'started'; throw new Error('w1 load test'); })();\n",
  'mods/c_after.js': "(function () { 'use strict'; window.BL.W1C = 'loaded'; })();\n",
};
try {
  const good = tree('good', MODS), b1 = await build(good);
  const html = existsSync(join(good, 'beamline-lab.html')) ? readFileSync(join(good, 'beamline-lab.html'), 'utf8') : '';
  check('a build whose files all parse exits with code 0', b1.code === 0, b1.log.split('\n').slice(-2).join(' | '));
  check('each file runs in its own try block that records a failure', ['core.js', 'ui.js', 'mods/a_ok.js', 'mods/b_throw.js', 'mods/c_after.js', 'app.js'].every(f => html.includes('// ---- ' + f + '\ntry {\n')) && /BL_LOAD_ERRORS/.test(html));
  const preview = existsSync(join(good, 'preview.html')) ? readFileSync(join(good, 'preview.html'), 'utf8') : '', desk = existsSync(join(good, 'Beamline-Lab-desktop.html')) ? readFileSync(join(good, 'Beamline-Lab-desktop.html'), 'utf8') : '';
  check('the wrapped pages declare lang="en-AU"', /<html lang="en-AU">/.test(preview) && /<html lang="en-AU">/.test(desk));
  await scenario('page', { html: join(good, 'beamline-lab.html'), expect: 'start' });
  const broken = tree('syntax', Object.assign({ 'mods/d_syntax.js': "(function () { 'use strict'; let x = ; })();\n" }, MODS)), b2 = await build(broken);
  check('a file that does not parse is left out and the build exits with code 1', b2.code === 1 && /LEFT OUT mods\/d_syntax\.js/.test(b2.log) && /BUILD INCOMPLETE/.test(b2.log), 'exit ' + b2.code);
  check('...the pages are still written, for a look', existsSync(join(broken, 'beamline-lab.html')));
  const nostart = tree('nostart', Object.assign({ 'app.js': "throw new Error('w1 start test');\n" }, MODS)), b3 = await build(nostart);
  check('a build whose app.js throws still builds (it parses)', b3.code === 0);
  await scenario('page', { html: join(nostart, 'beamline-lab.html'), expect: 'nostart' });
} finally { rmSync(tmpRoot, { recursive: true, force: true }); }

console.log('\n--- 4. accessibility basics ---');
await scenario('a11y');
await scenario('headings');
{
  const page = read('src/page.html'), css = (page.split('</style>')[0] || '').replace(/\/\*[\s\S]*?\*\//g, '');
  // the tokens the page ships: light = every :root block in order; dark = light plus the dark blocks (by attribute, and by the system setting)
  const light = {}, dark = {}, auto = {};
  for (const m of css.matchAll(/(:root(?:\[data-theme="?dark"?\]|:not\(\[data-theme="?light"?\]\)|\[data-theme="?light"?\])?)\s*\{([^{}]*)\}/g)) {
    const v = {}; for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) v[d[1]] = d[2].trim().toLowerCase();
    if (m[1] === ':root') Object.assign(light, v); else if (/dark/.test(m[1])) Object.assign(dark, v); else if (/:not/.test(m[1])) Object.assign(auto, v);
  }
  const T = { light, dark: Object.assign({}, light, dark), auto: Object.assign({}, light, auto) };
  const hex = s => { s = String(s).replace('#', ''); return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255); };
  const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = s => { const [r, g, b] = hex(s).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hue = s => { const [r, g, b] = hex(s).map(lin); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q; return (Math.atan2(B, A) * 180 / Math.PI + 360) % 360; };
  const grounds = ['--bg', '--surface', '--surface-2', '--well'];
  for (const th of ['light', 'dark', 'auto']) {
    const t = T[th], worst = tok => Math.min(...grounds.map(g => cr(t[tok], t[g])));
    check(th + ': control edges (--line-ctl) at least 3:1 on every casework background', worst('--line-ctl') >= 3, worst('--line-ctl').toFixed(2) + ':1 (--line-2 was ' + worst('--line-2').toFixed(2) + ':1)');
    check(th + ': the focus ring at least 3:1 on every casework background', worst('--focus') >= 3, worst('--focus').toFixed(2) + ':1');
    const dh = tok => { const d = Math.abs(hue(t[tok]) - hue(t['--accent'])); return Math.min(d, 360 - d); };
    check(th + ': --focus and --accent-2 in the accent’s hue (within 6 degrees)', dh('--focus') <= 6 && dh('--accent-2') <= 6, 'focus ' + dh('--focus').toFixed(1) + ', hover ' + dh('--accent-2').toFixed(1) + ' degrees');
    check(th + ': text on the primary button’s hover at least 4.5:1', cr(t['--on-accent'], t['--accent-2']) >= 4.5, cr(t['--on-accent'], t['--accent-2']).toFixed(2) + ':1');
  }
  check('the dark tokens by attribute and by the system setting agree', Object.keys(T.dark).every(k => T.dark[k] === T.auto[k]));
  // DESIGN.md, section 2: every colour it documents is the colour the page ships
  const design = read('DESIGN.md'), wrong = []; let n = 0;
  for (const line of design.split('\n').filter(l => /^\| `--/.test(l))) {
    const cells = line.split('|').slice(1, -1).map(s => s.trim()); if (cells.length < 4) continue;
    const names = [...cells[0].matchAll(/`(--[\w-]+)`/g)].map(m => m[1]), lv = [...cells[2].matchAll(/`(#[0-9a-fA-F]{6})`/g)].map(m => m[1].toLowerCase()), dv = [...cells[3].matchAll(/`(#[0-9a-fA-F]{6})`/g)].map(m => m[1].toLowerCase());
    names.forEach((k, i) => { if (lv[i]) { n++; if (T.light[k] !== lv[i]) wrong.push(k + ' light ' + lv[i] + ' (page ' + T.light[k] + ')'); } if (dv[i]) { n++; if (T.dark[k] !== dv[i]) wrong.push(k + ' dark ' + dv[i] + ' (page ' + T.dark[k] + ')'); } });
  }
  check('DESIGN.md documents the colours the page ships', n >= 24 && wrong.length === 0, n + ' values compared' + (wrong.length ? '; differ: ' + wrong.join(', ') : ''));
  const rule = sel => { const i = css.indexOf('\n' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  check('the slider focus is a solid 2 px ring of --focus with a 2 px gap', /box-shadow:\s*0 0 0 2px var\(--surface\),\s*0 0 0 4px var\(--focus\)/.test(rule('.ui-range:focus-visible::-webkit-slider-thumb')) && /0 0 0 4px var\(--focus\)/.test(rule('.ui-range:focus-visible::-moz-range-thumb')));
  check('inputs, selects, number boxes, segmented controls and switches use --line-ctl', ['.input, select.input', '.input-unit span', '.ui-numbox', '.seg', '.ui-switch'].every(s => /var\(--line-ctl\)/.test(rule(s))));
  const phone = (css.match(/@media \(max-width: 767\.98px\), \(pointer: coarse\) \{([\s\S]*?)\n\}/) || [])[1] || '';
  check('below 768 px and on touch screens: small and icon buttons, label rows 36 px; tick boxes 24 px', /\.btn\.small \{ min-height: 36px; \}/.test(phone) && /\.btn\.small\.icon-only[^{]*\{ width: 36px; \}/.test(phone) && /\.check, \.ui-toggle[^{]*\{ min-height: 36px; \}/.test(phone) && /width: 24px; height: 24px/.test(phone) && /\.wb-more::after/.test(phone) && /\.lab-jump::after/.test(phone));
  check('the page head is 4 px shorter on a phone (the 262 px chamber head)', /@media \(max-width: 559\.98px\) \{ \.wb-head \{ padding-bottom: 8px; \} \}/.test(css));
  check('resize observers that change what they observe wait for the next frame', /this\.roFrame = requestAnimationFrame/.test(read('src/core.js')) && /fitFrame = requestAnimationFrame/.test(read('src/ui.js')) && /checkFrame = requestAnimationFrame/.test(read('src/ui.js')));
  check('the page markup: a skip link first, #view focusable', /<div id="app" class="app">\s*<a class="skip-link" id="skip-link" href="#view">Skip to main content<\/a>/.test(page) && /<main id="view" tabindex="-1">/.test(page));
}

console.log('\n--- 8. missions credit nothing until the trainee acts ---');
await scenario('missions');

console.log('\n--- 6. the test runner ---');
{
  const { testList, PHYSICS } = await import('./run_tests.mjs');
  const names = a => testList(a).map(t => t[1].join(' '));
  const quick = names([]), full = names(['--full']);
  check('--full adds test_engine, test_lab and test_levels; the quick run does not', PHYSICS.length === 3 && PHYSICS.every(f => full.includes(f) && !quick.includes(f)) && PHYSICS.every(f => existsSync(join(lab, f))), PHYSICS.join(', '));
  check('the runner’s smoke test is strict unless --loose is given', quick.includes('tools/smoke.mjs') && names(['--loose']).includes('tools/smoke.mjs --loose'));
  const r = spawnSync(process.execPath, ['tools/smoke.mjs', 'mods/a_beams.js'], { cwd: lab, encoding: 'utf8', timeout: 300000 });
  check('smoke.mjs checks cross-links strictly by default', /cross-links: strict/.test(r.stdout || ''), (r.stdout || '').split('\n').filter(l => /cross-links|smoke/.test(l)).join(' | '));
}

console.log('\n--- 7. both copyright holders in the installer ---');
{
  const authors = readFileSync(join(lab, '..', 'AUTHORS.md'), 'utf8');
  const names = [...authors.matchAll(/^\|\s*([^|]+?)\s*\|\s*\[@/gm)].map(m => m[1]), joint = names.join(' and ');
  check('AUTHORS.md names two holders', names.length === 2, names.join('; '));
  const common = read('installer/Common.cs'), files = { 'Setup.cs': read('installer/Setup.cs'), 'Launcher.cs': read('installer/Launcher.cs') };
  check('Common.cs: the publisher (Settings > Apps) names both, in order', common.includes('Publisher = "' + joint + '"'), joint);
  for (const f of Object.keys(files)) check(f + ': company and copyright name both, in order', files[f].includes('AssemblyCompany("' + joint + '")') && files[f].includes('AssemblyCopyright("Copyright (c) 2026 ' + joint + '.'));
  check('no installer file names one holder alone', names.every(nm => ![common, ...Object.values(files)].some(t => t.includes('"' + nm + '"') || t.includes('2026 ' + nm + '.'))));
}

console.log(failures ? '\n' + failures + ' FAILED' : '\nall checks passed');
process.exit(failures ? 1 : 0);
