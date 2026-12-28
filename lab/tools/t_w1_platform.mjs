// The platform (the worker threads are tested in tools/t_w1_worker.mjs).   node tools/t_w1_platform.mjs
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
import vm from 'node:vm';
import { pageSource } from './files.mjs';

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
  // W1R-12: a state saved by a newer program is never written over by this one
  newer({ check, boot, makeEvent }) {
    const text0 = J({ _v: 2, levels: { l1: 1 }, future: { x: [1, 2, 3] } });
    const app = boot({ quiet: true, storage: { [KEY]: text0 } }), BL = app.BL, ls = globalThis.localStorage;
    app.visit('home');
    check('a newer format number is read (loadedFormat 2) and BL.store.ok() is false from the first view', BL.store.loadedFormat === 2 && BL.store.ok() === false, 'format ' + BL.store.loadedFormat + ', ok ' + BL.store.ok());
    BL.store.set('w1', 1); BL.store.set('levels', { l1: 3 }); BL.store.flush();
    BL.store.set('w1', 2); BL.store.flush();
    globalThis.dispatchEvent(makeEvent('pagehide', { bubbles: false }));
    check('after several sets and flushes the stored text is byte for byte what it was', ls.getItem(KEY) === text0, ls.getItem(KEY).slice(0, 80));
    check('this window still works from it in memory', BL.store.get('w1') === 2 && BL.store.get('levels').l1 === 3 && J(BL.store.get('future')) === J({ x: [1, 2, 3] }));
    const box = app.$('#save-warn');
    check('the notice is shown and gives the reason (saved by a newer version; this version will not change it; kept only until the window closes)', !!box && !box.hidden && /not being saved/.test(box.textContent) && /newer version/.test(box.textContent) && /will not change it/.test(box.textContent) && /until this window closes/.test(box.textContent), box ? box.textContent.slice(0, 200) : 'no #save-warn');
    check('there is one notice, and BL.store.ok() stays false after the flushes', app.$$('#save-warn').length === 1 && BL.store.ok() === false);
  },
  // a newer program that saves while this window is open (the other window was upgraded): same rule
  newerrace({ check, boot }) {
    const app2 = boot({ quiet: true }), B2 = app2.BL, ls2 = globalThis.localStorage;
    app2.visit('home'); B2.store.set('mine', 1); B2.store.flush();
    const theirs = J({ _v: 2, mine: 'theirs', other: 1 });
    ls2.setItem(KEY, theirs);
    B2.store.set('mine', 2); B2.store.flush();
    check('a state a newer program saved meanwhile is not overwritten either, and the notice appears', ls2.getItem(KEY) === theirs && B2.store.ok() === false && !!app2.$('#save-warn') && !app2.$('#save-warn').hidden && /newer version/.test(app2.$('#save-warn').textContent));
    // erasing is the trainee's own act and still works
    B2.store.reset();
    check('erasing on purpose still empties it (and saving works again)', ls2.getItem(KEY) === '{}' && B2.store.ok() === true && app2.$('#save-warn').hidden);
  },
  // W1R-01: storage that fails from the start, in the two ways a browser does it, is told on the first view
  blocked({ check, boot, data }) {
    const mode = data.mode, tag = '[' + mode + '] ';
    const app = boot({ quiet: true, storageFails: mode }), BL = app.BL;
    check(tag + 'the program starts although storage cannot be used', app.errors.length === 0, app.errors.map(e => e.file + ': ' + (e.error && e.error.message)).join('; '));
    app.visit('home');
    const box = app.$('#save-warn');
    check(tag + 'after the first view BL.store.ok() is false', BL.store.ok() === false);
    check(tag + 'the notice is on the page, not hidden, role alert, saying nothing is saved', !!box && !box.hidden && box.getAttribute('role') === 'alert' && /not being saved/.test(box.textContent), box ? box.textContent.slice(0, 80) : 'no #save-warn');
    check(tag + 'it sits above the page, in the content column', !!box && box.parentNode === app.$('#shell') && box.nextSibling === app.$('#view'));
    BL.store.set('w1', 5); BL.store.flush(); BL.store.set('w1', 6); BL.store.flush();
    check(tag + 'values set in that window are still returned, and there is still one notice', BL.store.get('w1') === 6 && app.$$('#save-warn').length === 1 && !app.$('#save-warn').hidden && BL.store.ok() === false);
    if (data.step === 'recover') {
      app.unblockStorage();
      BL.store.set('w1', 7); BL.store.flush();
      const ls = globalThis.localStorage;
      check(tag + 'when storage starts to work, a save hides the notice and writes the state', BL.store.ok() === true && app.$('#save-warn').hidden && JSON.parse(ls.getItem(KEY)).w1 === 7, ls.getItem(KEY));
    } else {
      app.click('#save-warn-close');
      BL.store.set('w1', 8); BL.store.flush();
      check(tag + '"Hide this" hides it for the session, and saving still fails', app.$('#save-warn').hidden && BL.store.ok() === false);
    }
  },
  // storage that accepts a save and does not keep it: a missing key must not be taken for an erase
  lossy({ check, boot }) {
    const app = boot({ quiet: true, storageFails: 'lossy' }), BL = app.BL;
    app.visit('home');
    BL.store.set('a', 1); BL.store.flush();
    BL.store.set('b', 2); BL.store.flush();
    const box = app.$('#save-warn');
    check('[lossy] BL.store.ok() is false and the notice is shown', BL.store.ok() === false && !!box && !box.hidden, String(BL.store.ok()));
    check('[lossy] both entries are still held (a is not lost)', BL.store.get('a') === 1 && BL.store.get('b') === 2, 'a ' + BL.store.get('a') + ', b ' + BL.store.get('b'));
  },
  // W1F-01: the notice's remedy ("Save a progress file") must hold this window's work, whatever storage does
  exportfail({ check, boot, data }) {
    const mode = data.mode, tag = '[' + mode + '] ';
    const app = boot({ mods: ['mods/about.js'], quiet: true, storageFails: mode === 'refused' ? undefined : mode }), BL = app.BL;
    let copied = null; Object.defineProperty(globalThis.navigator.clipboard, 'writeText', { value: async t => { copied = t; }, configurable: true });
    app.visit('home');
    if (mode === 'refused') {
      BL.store.set('modules', { oldmod: { opened: true } }); BL.store.flush();
      globalThis.localStorage.setItem = () => { throw new Error('quota'); };
    }
    BL.touchModule('ionchambers', 'opened'); BL.store.flush();       // a lesson record made after the failure
    check(tag + 'the notice is shown', !!app.$('#save-warn') && !app.$('#save-warn').hidden && !!app.$('#save-warn-file'));
    app.click('#save-warn-file');
    check(tag + 'the link opens the progress page', globalThis.location.hash === '#about-progress' && !!app.$('#about-export-copy'), globalThis.location.hash + ' ' + app.text('#about-export').slice(0, 120));
    app.click('#about-export-copy');
    let st = null; try { st = JSON.parse(copied).state; } catch (e) { /* reported below */ }
    check(tag + 'the exported file holds the lesson record made after the failure', !!st && !!st.modules && !!st.modules.ionchambers, st ? J(Object.keys(st.modules || {})) : String(copied).slice(0, 60));
    if (mode === 'refused') check(tag + '...and the one made before it', !!st && !!st.modules.oldmod);
    check(tag + 'the summary on the page is built from this window too', /Experiments opened/.test(app.text('#about-sheet')) && !/could not be read/.test(app.text('#about-sheet')) && !/nothing to export/.test(app.text('#about-export')));
  },
  exportnewer({ check, boot }) {
    const text0 = J({ _v: 2, modules: { m1: { read: true } } });
    const app = boot({ mods: ['mods/about.js'], quiet: true, storage: { [KEY]: text0 } });
    app.visit('about-progress');
    check('[newer] the export box says the progress was saved by a newer version, in one sentence, and offers no file', /newer version/.test(app.text('#about-export')) && !app.$('#about-export-link') && !app.$('#about-export-copy') && (app.text('#about-export').match(/[.!?](\s|$)/g) || []).length === 1, app.text('#about-export').slice(0, 200));
  },
  // W1R-02: an erase in one window is an erase in every window. Window B is the saved-state block of src/core.js run on its own
  // (so it is the program's real code), sharing the storage with the page, which is window A and is driven through its real buttons.
  // data.deliver: after every write A makes to storage, B gets the storage event at once (a browser delivers it a moment later).
  erase({ check, boot, data }) {
    const tag = '[' + data.page + (data.deliver ? ', storage events' : ', no events') + '] ';
    const app = boot({ mods: ['mods/about.js'], quiet: true }), A = app.BL, ls = globalThis.localStorage;
    const core = readFileSync(join(lab, 'src', 'core.js'), 'utf8'), a = core.indexOf('// ---------- saved state'), b = core.indexOf('// ---------- toasts');
    const listeners = {}, ctx = vm.createContext({ window: { addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } }, localStorage: ls, BL: { $: () => null, views: {}, toast() {} }, h: () => ({}), document: { body: null }, setTimeout: () => 0, clearTimeout: () => {} });
    A.store.set('quiz', { seen: { q1: { n: 1, ok: 1, last: 1 } } }); A.store.set('modules', { m1: { read: true } }); A.store.flush();
    vm.runInContext(core.slice(a, b), ctx);                 // window B opens now and reads what A saved
    const B = ctx.BL.store;
    check(tag + 'window B has the trainee’s records, saved in window A', !!B.get('quiz') && !!B.get('modules') && JSON.parse(ls.getItem(KEY)).modules !== undefined);
    // from here every write A makes is followed by B's storage event; note each moment at which storage holds no records and B still does
    const stale = [], writes = [], realSet = ls.setItem, realRemove = ls.removeItem;
    const after = what => { writes.push(what); if (data.deliver) for (const f of listeners.storage || []) f({ key: KEY }); const raw = ls.getItem(KEY), o = raw ? JSON.parse(raw) : {}; if (o.quiz === undefined && o.modules === undefined && (B.get('quiz') !== undefined || B.get('modules') !== undefined)) stale.push(what); };
    ls.setItem = (k, v) => { realSet.call(ls, k, v); after('setItem ' + v.slice(0, 20)); };
    ls.removeItem = k => { realRemove.call(ls, k); after('removeItem'); };
    if (data.page === 'about') { app.visit('about-progress'); app.click('#about-erase'); app.click('#about-erase-confirm'); }
    else { app.visit('data'); app.click('#data-reset'); app.click('#data-reset'); }
    ls.setItem = realSet; ls.removeItem = realRemove;
    const end = ls.getItem(KEY);
    check(tag + 'window A erased: nothing is stored (null or an empty state)', end === null || end === '{}', String(end));
    if (data.deliver) check(tag + 'at no moment of the erase does storage hold no records while window B still holds them', stale.length === 0, 'writes: ' + writes.join(' | ') + (stale.length ? '; B stale after: ' + stale.join(', ') : ''));
    B.set('navOpen', { learn: true }); B.flush();
    const s = JSON.parse(ls.getItem(KEY));
    check(tag + 'window B’s next save writes only what B changed after the erase', s.quiz === undefined && s.modules === undefined && J(s.navOpen) === J({ learn: true }), J(Object.keys(s)));
    check(tag + 'and B no longer holds the erased records', B.get('quiz') === undefined && B.get('modules') === undefined);
  },
  // An import must replace pending edits in another window even if that
  // window tries to save before its storage event is delivered.
  replaceRecord({ check, boot, data }) {
    const tag = data.deliver ? '[import, storage event] ' : '[import, pending flush] ';
    const app = boot({ mods: ['mods/about.js'], quiet: true }), A = app.BL, ls = globalThis.localStorage;
    const core = readFileSync(join(lab, 'src', 'core.js'), 'utf8'), a = core.indexOf('// ---------- saved state'), b = core.indexOf('// ---------- toasts');
    const listeners = {}, ctx = vm.createContext({ window: { addEventListener(t, f) { listeners[t] = f; } },
      localStorage: ls, BL: { $: () => null, views: {}, toast() {} }, h: () => ({}), document: { body: null }, setTimeout: () => 0, clearTimeout() {} });
    A.store.set('levels', { previous: 1 }); A.store.flush();
    vm.runInContext(core.slice(a, b), ctx);
    const B = ctx.BL.store;
    B.set('owndata', { scratch: 'old synthetic data' });
    const before = ls.getItem(KEY), write = ls.setItem, visits = [];
    ls.setItem = (k, v) => {
      visits.push(v);
      if (v.length > 2) throw Error('synthetic quota');
      write.call(ls, k, v);
    };
    const contents = { quiz: { seen: { sample: { ok: 1 } } } };
    check(tag + 'quota refusal leaves the original record intact', !A.about.applyState(contents) && before === ls.getItem(KEY)
      && A.store.get('levels').previous === 1 && visits.length === 1 && visits[0] !== '{}');
    ls.setItem = write;
    for (let step = 1; step <= 2; step++) {
      B.set('owndata', { scratch: 'old synthetic data' });
      check(tag + 'write confirmed ' + step, A.about.applyState(contents));
      if (data.deliver) listeners.storage({ key: KEY, oldValue: before, newValue: ls.getItem(KEY) });
      B.flush();
      const saved = JSON.parse(ls.getItem(KEY));
      check(tag + 'pending edits cannot resurrect replaced records ' + step, !B.get('owndata') && !saved.owndata && !saved.levels && saved.quiz.seen.sample.ok === 1);
      B.set('navOpen', { learn: true }); B.flush();
      check(tag + 'edits made after import are retained ' + step, A.store.snapshot().navOpen.learn && !('_blImport' in B.snapshot()));
    }
  },
  // W1R-02, the stored copy itself is missing (erased by removing the key, or site data cleared): a missing key is an empty state
  missingkey({ check, boot, data }) {
    const tag = '[' + (data.deliver ? 'two storage events' : 'no events') + '] ';
    const app = boot({ quiet: true }), A = app.BL, ls = globalThis.localStorage;
    const core = readFileSync(join(lab, 'src', 'core.js'), 'utf8'), a = core.indexOf('// ---------- saved state'), b = core.indexOf('// ---------- toasts');
    const listeners = {}, ctx = vm.createContext({ window: { addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } }, localStorage: ls, BL: { $: () => null, views: {}, toast() {} }, h: () => ({}), document: { body: null }, setTimeout: () => 0, clearTimeout: () => {} });
    A.store.set('quiz', { seen: { q1: 1 } }); A.store.set('modules', { m1: { read: true } }); A.store.flush();
    vm.runInContext(core.slice(a, b), ctx);
    const B = ctx.BL.store;
    ls.setItem(KEY, '{}'); ls.removeItem(KEY);              // the sequence of the review's probe: another window erased and the key is gone
    if (data.deliver) for (let i = 0; i < 2; i++) for (const f of listeners.storage || []) f({ key: KEY });
    check(tag + 'B reads the missing key as an empty state when the event arrives', !data.deliver || (B.get('quiz') === undefined && B.get('modules') === undefined));
    B.set('navOpen', { learn: true }); B.flush();
    const s = JSON.parse(ls.getItem(KEY));
    check(tag + 'B’s next save writes only what B changed after the erase', s.quiz === undefined && s.modules === undefined && J(s.navOpen) === J({ learn: true }), J(Object.keys(s)));
    ls.removeItem(KEY); B.flush();
    check(tag + 'a flush that finds the key missing, with nothing new to save, writes nothing back and takes the erase', ls.getItem(KEY) === null && B.get('navOpen') === undefined, String(ls.getItem(KEY)));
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
    // the name of a chart's axis
    const ax = (label, unit) => BL.chartTicks.axisText({ label, unit });
    check('an axis is named with its unit, unless the unit stands there as a word of its own', ax('Time after the injection', 'h') === 'Time after the injection (h)' && ax('Distance from the patient', 'm') === 'Distance from the patient (m)'
      && ax('Depth (cm)', 'cm') === 'Depth (cm)' && ax('Depth in cm', 'cm') === 'Depth in cm' && ax('Dose, % of maximum', '%') === 'Dose, % of maximum' && ax('Depth', 'cm') === 'Depth (cm)' && ax('', 'cm') === '(cm)' && ax('Depth', '') === 'Depth');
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
    // the lessons and the visit log: what both windows added is kept, by a save and by the storage event
    BL.store.set('modules', { a: { opened: true, t: 100 } }); BL.store.set('visits', [{ r: 'module-a', t: 100, d: 9000 }]); BL.store.flush();
    BL.store.set('modules', { a: { opened: true, lab: true, tut: { x: true }, t: 300 }, mine: { opened: true, t: 310 } });      // not saved yet when the other window saves
    BL.store.set('visits', [{ r: 'tank', t: 310, d: 0 }, { r: 'module-a', t: 100, d: 12000 }]);
    other(o => { o.modules = { a: { opened: true, read: true, end: true, tut: { y: true }, t: 200 }, theirs: { opened: true, t: 210 } }; o.visits = [{ r: 'ct', t: 320, d: 50 }, { r: 'module-a', t: 100, d: 9000 }]; });
    const joined = o => { const m = o.modules, v = o.visits; return !!(m.a.read && m.a.end && m.a.lab && m.a.tut.x && m.a.tut.y) && m.a.t === 300 && !!m.mine && !!m.theirs && J(v.map(x => [x.r, x.t, x.d])) === J([['ct', 320, 50], ['tank', 310, 0], ['module-a', 100, 12000]]); };
    globalThis.dispatchEvent(makeEvent('storage', { key: KEY, bubbles: false }));
    const got = { modules: BL.store.get('modules'), visits: BL.store.get('visits') };
    check('the storage event joins the lessons and the visits of both windows (every flag, the later time, the longer stay, newest first)', joined(got), J(got));
    BL.store.flush(); s = JSON.parse(ls.getItem(KEY)); check('...and the save keeps them', joined(s), J({ m: s.modules, v: s.visits }));
    other(o => { o.modules.theirs2 = { opened: true, t: 400 }; o.visits.unshift({ r: 'mu', t: 400, d: 0 }); });      // unseen by this window
    BL.store.set('modules', Object.assign({}, BL.store.get('modules'), { mine2: { opened: true, t: 410 } })); BL.store.set('visits', [{ r: 'iq', t: 410, d: 0 }].concat(BL.store.get('visits'))); BL.store.flush();
    s = JSON.parse(ls.getItem(KEY));
    check('a save after an unseen save of the other window keeps the lessons and visits of both', !!s.modules.theirs2 && !!s.modules.mine2 && s.visits.map(v => v.r).join() === 'iq,mu,ct,tank,module-a', J({ m: Object.keys(s.modules), v: s.visits }));
    BL.store.reset();
    check('erasing writes an empty state (no format number on nothing)', ls.getItem(KEY) === '{}');
  },
  // a record that holds one entry a tutorial (or an assignment), saved by the id of what changed: two windows, two tutorials.
  // Window B is the saved-state block of src/core.js run on its own, as in the erase scenario; both save to the same storage.
  entries({ check, boot, makeEvent }) {
    const app = boot({ quiet: true }), A = app.BL.store, ls = globalThis.localStorage, K = 'tutorials', stored = () => JSON.parse(ls.getItem(KEY))[K];
    const core = readFileSync(join(lab, 'src', 'core.js'), 'utf8'), a = core.indexOf('// ---------- saved state'), b = core.indexOf('// ---------- toasts');
    const listeners = {}, ctx = vm.createContext({ window: { addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } }, localStorage: ls, BL: { $: () => null, views: {}, toast() {} }, h: () => ({}), document: { body: null }, setTimeout: () => 0, clearTimeout: () => {} });
    A.set(K, { one: { step: 1 }, two: { step: 0 } }); A.flush();
    vm.runInContext(core.slice(a, b), ctx);
    const B = ctx.BL.store, toA = () => globalThis.dispatchEvent(makeEvent('storage', { key: KEY, bubbles: false })), toB = () => { for (const f of listeners.storage || []) f({ key: KEY }); };
    const put = (S, id, v) => { const n = S.get(K, {}); if (v === undefined) delete n[id]; else n[id] = v; S.set(K, n, id); };
    put(A, 'one', { step: 2 });                                       // typing in window A, not saved yet
    put(B, 'two', { step: 5, done: true }); B.flush(); A.flush();     // window B finishes another tutorial; no event has reached A
    check('a save by id after an unseen save of the other window keeps the other window’s tutorial', J(stored()) === J({ one: { step: 2 }, two: { step: 5, done: true } }), J(stored()));
    toB(); put(A, 'one', { step: 3 }); put(B, 'two', { step: 5, done: true, a: { x: 1 } }); put(B, 'three', { step: 1 }); B.flush(); toA();
    check('...and so does the storage event', J(A.get(K)) === J({ one: { step: 3 }, two: { step: 5, done: true, a: { x: 1 } }, three: { step: 1 } }), J(A.get(K)));
    A.flush(); toB(); check('...in window B too', J(B.get(K)) === J(A.get(K)) && J(stored()) === J(A.get(K)));
    put(A, 'one', undefined); put(B, 'two', { step: 6 }); B.flush(); A.flush(); toB();
    check('an entry taken out here goes from what the other window stored, and only that entry', J(stored()) === J({ two: { step: 6 }, three: { step: 1 } }) && J(B.get(K)) === J(stored()), J(stored()));
    const old = JSON.parse(J(A.get(K))); put(B, 'three', { step: 9 }); B.flush(); toA(); old.two = { step: 7 }; A.set(K, old, 'two'); A.flush(); toB();
    check('a record read before the other window saved gives its named entry only', J(stored()) === J({ two: { step: 7 }, three: { step: 9 } }), J(stored()));
    { const n = A.get(K); n.two = { step: 0 }; n._back = 1; A.set(K, n, ['two', '_back']); put(B, 'three', { step: 10 }); B.flush(); A.flush(); toB(); }
    check('two entries changed at once are named in a list', J(stored()) === J({ two: { step: 0 }, three: { step: 10 }, _back: 1 }), J(stored()));
    A.set(K, { two: { step: 1 } }); put(A, 'two', { step: 2 }); put(B, 'three', { step: 11 }); B.flush(); A.flush();
    check('a call without an id still replaces the whole entry, also when a call with an id follows it', J(stored()) === J({ two: { step: 2 } }), J(stored()));
  },
  // the same on the pages themselves: a tutorial and an assignment stand open here while another window finishes other ones
  pages2({ check, boot, makeEvent }) {
    const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL, ls = globalThis.localStorage, stored = () => JSON.parse(ls.getItem(KEY));
    // told: the storage event has reached this window; else it saves without having seen the other one's work
    const other = (f, told) => { BL.store.flush(); const o = stored(); f(o); ls.setItem(KEY, J(o)); if (told) globalThis.dispatchEvent(makeEvent('storage', { key: KEY, bubbles: false })); };
    const isText = q => !(q.ans !== undefined && q.ans !== null && isFinite(Number(q.ans))), asks = s => (s.ask ? [].concat(s.ask) : []);
    const T = BL.TUTORIALS.filter(t => t.steps.some(s => asks(s).some(isText))), one = T[0], two = T[1], p = one.steps.findIndex(s => asks(s).some(isText)), i = asks(one.steps[p]).findIndex(isText);
    BL.store.set('tutorials', { _f: {}, [one.id]: { step: p, max: p, done: false, a: {} } }); BL.store.flush();
    app.visit('tutorial-' + one.id);
    const ta = app.$('#tut-text-' + p + '-' + i); check('(a written question stands open in this window)', !!ta, one.id);
    other(o => { o.tutorials[two.id] = { step: 3, max: 3, done: true, a: { '0.0': { text: 'worked through in the other window' } } }; o.tutorials._f = { q: 'dose' }; }, false);
    ta.value = 'typed here after the other window saved'; ta.dispatchEvent(makeEvent('input')); BL.store.flush();
    let t = stored().tutorials;
    check('an answer typed here keeps the tutorial another window finished', !!t[two.id] && t[two.id].done === true && t[one.id].a[p + '.' + i].text === ta.value && t._f.q === 'dose', J([t[two.id], t._f, (t[one.id] || {}).a]));
    other(o => { o.tutorials[two.id].step = 5; }, true); app.$('#tut-rail-0').click(); BL.store.flush(); t = stored().tutorials;
    check('...and so does another step of this one', t[two.id].step === 5 && t[one.id].step === 0, J([t[two.id].step, t[one.id].step]));
    const A = BL.ASSIGNMENTS, a = A.find(x => x.steps.some(s => s.k === 'text')), b = A.find(x => x !== a), k = a.steps.findIndex(s => s.k === 'text');
    app.visit('assignment-' + a.id);
    other(o => { o.assign = Object.assign({}, o.assign, { [b.id]: { vals: { 0: '1.5' }, ok: { 0: true }, shown: {}, done: true } }); }, true);
    const tb = app.$('#as-' + a.id + '-' + k); tb.value = 'typed here'; tb.dispatchEvent(makeEvent('change')); BL.store.flush(); let s = stored().assign;
    check('an assignment answered here keeps the one another window finished', !!s[b.id] && s[b.id].done === true && s[a.id].vals[k] === 'typed here', J(s));
    other(o => { o.assign[b.id].vals[1] = '2'; }, false); app.$('#assign-clear').click(); BL.store.flush(); s = stored().assign;
    check('...and Clear my answers clears this one only', s[b.id].vals[1] === '2' && !((s[a.id] || { vals: {} }).vals[k]), J(s));
  },
  // the storage refuses this window's saves; another window erases (or imports): what could not be saved must not bring the old work back
  erasefull({ check, boot, makeEvent }) {
    const app = boot({ quiet: true }), A = app.BL.store, ls = globalThis.localStorage, realSet = ls.setItem;
    const refuse = () => { ls.setItem = () => { throw new Error('The quota has been exceeded.'); }; };
    // the other window writes: by then this window's own saves would work again
    const other = (now, was, then) => { realSet.call(ls, KEY, then || now); ls.setItem = realSet; globalThis.dispatchEvent(makeEvent('storage', { key: KEY, newValue: now, oldValue: was, bubbles: false })); };
    const fill = () => { A.set('modules', { m1: { end: true, t: 1 } }); A.set('visits', [{ r: 'module-m1', t: 1, d: 0 }]); A.flush(); refuse(); A.set('modules', { m1: { end: true, t: 1 }, m2: { end: true, t: 2 } }); A.set('visits', [{ r: 'module-m2', t: 2, d: 0 }].concat(A.get('visits'))); A.flush(); };
    fill(); check('(window A has lessons it could not save)', A.ok() === false && !!A.get('modules').m2);
    other('{}', ls.getItem(KEY)); A.flush();
    check('an erase in the other window takes the lessons that could not be saved too', A.get('modules') === undefined && A.get('visits') === undefined && ls.getItem(KEY) === '{}', ls.getItem(KEY));
    fill(); { const was = ls.getItem(KEY), imp = { modules: { imported: { end: true, t: 5 } }, _v: 1 }; other('{}', was, J(imp)); A.flush(); check('an import in the other window is not joined with them', J(A.get('modules')) === J(imp.modules) && J(JSON.parse(ls.getItem(KEY)).modules) === J(imp.modules), ls.getItem(KEY)); }
    A.reset(); ls.removeItem(KEY); refuse(); A.set('modules', { m3: { end: true, t: 3 } }); A.flush();
    other('{}', null); A.flush();
    check('a new window that closes with nothing to save is no erase: the work here stays and is saved', !!(A.get('modules') || {}).m3 && !!(JSON.parse(ls.getItem(KEY)).modules || {}).m3, ls.getItem(KEY));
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
    check('a set-up has its own window title', doc.title === pre.title + ' · ' + tank.title + ' · Beamline Lab', doc.title);
    app.visit('tank');
    check('a section has its own window title', doc.title === tank.title + ' · Beamline Lab', doc.title);
    const m = BL.MODULES[0]; app.visit('module-' + m.id);
    check('a module has its own window title', doc.title === m.title + ' · Beamline Lab', doc.title);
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
await scenario('unversioned'); await scenario('newer'); await scenario('newerrace'); await scenario('savefail'); await scenario('twowindows'); await scenario('entries'); await scenario('pages2');
console.log('\n--- 2a. storage that fails from the start (W1R-01) ---');
await scenario('lossy');
for (const mode of ['property', 'methods', 'lossy', 'refused']) await scenario('exportfail', { mode });
await scenario('exportnewer');
for (const mode of ['property', 'methods']) for (const step of ['recover', 'hide']) await scenario('blocked', { mode, step });
console.log('\n--- 2b. an erase in one window is an erase in every window (W1R-02) ---');
for (const page of ['about', 'data']) for (const deliver of [true, false]) await scenario('erase', { page, deliver });
for (const deliver of [true, false]) await scenario('missingkey', { deliver });
for (const deliver of [true, false]) await scenario('replaceRecord', { deliver });
await scenario('erasefull');
if (process.argv[2] === 'saving') { console.log(failures ? '\n' + failures + ' FAILED' : '\nall saving checks passed'); process.exit(failures ? 1 : 0); }   // node tools/t_w1_platform.mjs saving: sections 2, 2a and 2b only

console.log('\n--- 3. a file that fails to load; the build (in a temporary folder outside the project) ---');
const tmpRoot = join(tmpdir(), 'bl-w1-platform-' + process.pid);
function tree(name, files) {
  const root = join(tmpRoot, name, 'lab');
  mkdirSync(join(root, 'src', 'mods'), { recursive: true }); mkdirSync(join(root, 'tools'), { recursive: true });
  copyFileSync(join(lab, 'build.mjs'), join(root, 'build.mjs'));
  if (existsSync(join(lab, 'VERSION'))) copyFileSync(join(lab, 'VERSION'), join(root, 'VERSION'));   // the build reads the version from lab/VERSION
  copyFileSync(join(lab, 'tools', 'files.mjs'), join(root, 'tools', 'files.mjs'));
  mkdirSync(join(root, 'vendor', 'studio'), { recursive: true });
  for (const f of ['babylon.min.js', 'babylon.sha256', 'NOTICE.babylon.txt', 'LICENSE.babylon.txt', 'LICENSE.esbuild.txt'])
    copyFileSync(join(lab, 'vendor', 'studio', f), join(root, 'vendor', 'studio', f));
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
  const page = pageSource(), css = (page.split('</style>')[0] || '').replace(/\/\*[\s\S]*?\*\//g, '');
  // the tokens the page ships: dark = the first :root block (the base); light = the base plus the light block by
  // attribute (:root:where([data-theme="light"])); auto = the base plus the light block of the system setting; var() resolved
  const base = {}, lightAttr = {}, lightSys = {};
  const vars = t => { const v = {}; for (const d of t.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) v[d[1]] = d[2].trim().toLowerCase(); return v; };
  { const m = /\n:root \{([^{}]*)\}/.exec('\n' + css); if (m) Object.assign(base, vars(m[1])); }
  { const m = /:root:where\(\[data-theme="light"\]\) \{([^{}]*)\}/.exec(css); if (m) Object.assign(lightAttr, vars(m[1])); }
  { const m = /@media \(prefers-color-scheme: light\) \{\s*:root:where\(:not\(\[data-theme="dark"\]\)\) \{([^{}]*)\}/.exec(css); if (m) Object.assign(lightSys, vars(m[1])); }
  const resolve = t => { const o = {}; const get = (k, d = 0) => { const v = t[k], r = /^var\((--[\w-]+)\)$/.exec(v || ''); return r && d < 8 ? get(r[1], d + 1) : v; }; for (const k of Object.keys(t)) o[k] = get(k); return o; };
  const T = { dark: resolve(base), light: resolve(Object.assign({}, base, lightAttr)), auto: resolve(Object.assign({}, base, lightSys)) };
  check('the token block has a dark base and a light theme by attribute and by the system setting', Object.keys(base).length > 80 && Object.keys(lightAttr).length > 20 && Object.keys(lightSys).length > 20, Object.keys(base).length + ', ' + Object.keys(lightAttr).length + ', ' + Object.keys(lightSys).length + ' tokens');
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
  check('the light tokens by attribute and by the system setting agree', Object.keys(T.light).every(k => T.light[k] === T.auto[k]));
  // DESIGN.md, section 2: every colour it documents is the colour the page ships
  const design = read('DESIGN.md'), wrong = []; let n = 0;
  for (const line of design.split('\n').filter(l => /^\| `--/.test(l))) {
    const cells = line.split('|').slice(1, -1).map(s => s.trim()); if (cells.length < 4) continue;
    const names = [...cells[0].matchAll(/`(--[\w-]+)`/g)].map(m => m[1]), lv = [...cells[2].matchAll(/`(#[0-9a-fA-F]{6})`/g)].map(m => m[1].toLowerCase()), dv = [...cells[3].matchAll(/`(#[0-9a-fA-F]{6})`/g)].map(m => m[1].toLowerCase());
    names.forEach((k, i) => { if (lv[i]) { n++; if (T.light[k] !== lv[i]) wrong.push(k + ' light ' + lv[i] + ' (page ' + T.light[k] + ')'); } if (dv[i]) { n++; if (T.dark[k] !== dv[i]) wrong.push(k + ' dark ' + dv[i] + ' (page ' + T.dark[k] + ')'); } });
  }
  check('DESIGN.md documents the colours the page ships', n >= 24 && wrong.length === 0, n + ' values compared' + (wrong.length ? '; differ: ' + wrong.join(', ') : ''));
  const rule = sel => { const i = css.indexOf('\n' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  const ring = /box-shadow:\s*0 0 0 var\(--focus-off\) var\(--surface\),\s*0 0 0 calc\(var\(--focus-off\) \+ var\(--focus-w\)\) var\(--focus\)/;
  check('the slider focus is a solid ring of --focus, --focus-w wide with a --focus-off gap (' + T.dark['--focus-w'] + ', ' + T.dark['--focus-off'] + ')', ring.test(rule('.ui-range:focus-visible::-webkit-slider-thumb')) && ring.test(rule('.ui-range:focus-visible::-moz-range-thumb')) && /^\d+px$/.test(T.dark['--focus-w'] || '') && /^\d+px$/.test(T.dark['--focus-off'] || ''));
  check('inputs, selects, number boxes, segmented controls and switches use --line-ctl', ['.input, select.input', '.input-unit span', '.ui-numbox', '.seg', '.ui-switch'].every(s => /var\(--line-ctl\)/.test(rule(s))));
  const phone = (css.match(/@media \(max-width: 767\.98px\), \(pointer: coarse\) \{\r?\n([\s\S]*?)\n\}/) || [])[1] || '';
  check('below 768 px and on touch screens: small and icon buttons, label rows 36 px; tick boxes 24 px', /\.btn\.small \{ min-height: 36px; \}/.test(phone) && /\.btn\.small\.icon-only[^{]*\{ width: 36px; \}/.test(phone) && /\.check, \.ui-toggle[^{]*\{ min-height: 36px; \}/.test(phone) && /width: 24px; height: 24px/.test(phone) && /\.wb-more::after/.test(phone) && /\.lab-jump::after/.test(phone));
  // since version 4 the head has no bottom padding at any width, so on a phone it is shorter still than the 8 px of before
  check('the page head is 4 px shorter on a phone (the 262 px chamber head)', /\n\.wb-head \{[^}]*padding: var\(--sp-2\) 0 0;/.test(css) && !/\.wb-head \{[^}]*padding-bottom: (?!0)/.test(css));
  check('calm interface: the primary button is the accent on the stage too (no amber primary), and the page title is 34 px (28 below 640 px; on Home since version 4 a quiet --t-xl label beside the hero that names the next step)', /\.screen \.btn\.primary \{ background: var\(--(screen-)?accent\);/.test(css) && !/\.screen \.btn\.primary \{ background: var\(--(screen-)?lamp\)/.test(css) && /\n\.wb-title \{[^}]*font: var\(--w-head\) var\(--t-3xl\)\//.test(css) && /--t-3xl: calc\(34px \* var\(--ts\)\)/.test(css) && /\n\.home-head h1 \{ font: var\(--w-head\) var\(--t-xl\)\//.test(css) && /@media \(max-width: 640px\) \{\s*\.wb-title, \.rd-title \{ font-size: calc\(28px \* var\(--ts\)\); \}/.test(css));
  check('calm interface: no instrument bar; the idle mission dock is hidden; tiles are one strip and panels have no box', !/\.lab-instrument-bar/.test(css) && /\.ms-dock\[hidden\] \{ display: none; \}/.test(css) && /\.ui-panel \{ border: 0; border-top: 1px solid var\(--line\)/.test(css) && /\.ui-tiles > \.ui-tile \{[^}]*border-left: 1px solid var\(--line\)/.test(css));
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
