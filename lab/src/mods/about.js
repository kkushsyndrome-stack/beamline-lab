/* Beamline Lab, About and validation: what the program is and is not, the physics checks of the Monte Carlo engine
 * (a report, three checks that run live in the browser, and the validation rows of the beam models), the limits, the
 * sources and licences, notes for instructors, and the progress file (export, import, print, erase).
 *
 * Routes: #about, #about-validation, #about-limits, #about-sources, #about-instructors, #about-progress, #about-access.
 * BL.about exposes the pure parts for tests: checks, runSync, summarise, parseProgress, buildExport, applyState, readAll.
 * Nothing here is sent anywhere: files are made and read inside this page. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const KEY = 'beamline-lab-v1';
  const FORMAT = 1;
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const reg = () => (typeof BL.B === 'object' ? BL.B : window.BeamEngine);

  const PAGES = [['about', 'About'], ['validation', 'Validation report'], ['limits', 'Limits'], ['sources', 'Sources and licences'], ['instructors', 'For instructors'], ['progress', 'Progress file'], ['access', 'Accessibility']];

  // ---------------------------------------------------------------------------------------------------------------
  // The validation report. The table is built, when the page is opened, from the benchmark registry that the build
  // embeds as BL.BENCHMARKS (lab/validation/benchmarks.json). Nothing in it is typed here: each result is the text that
  // tools/bench_record.mjs took from a kept run file, and the Validation centre shows the same records in full.
  // kind: good = agrees, warn = known bias or not settled, bad = fails, accent = reported with no comparison.
  const VERDICT = { pass: ['Agrees', 'good'], bias: ['Known bias', 'warn'], unresolved: ['Unresolved', 'warn'], fail: ['Fails', 'bad'], reported: ['Reported only', 'accent'], pending: ['Needs reference data', 'warn'] };
  const benchmarks = () => (BL.BENCHMARKS && Array.isArray(BL.BENCHMARKS.benchmarks)) ? BL.BENCHMARKS.benchmarks : [];
  const benchRoute = b => 'validation-' + String(b.id).toLowerCase().replace(/[^a-z0-9-]/g, '-');
  // One row per benchmark: [title, reference, result as recorded, verdict word, verdict kind, route]
  function reportRows() {
    return benchmarks().map(b => {
      const r = b.reference || {}, res = b.result || {}, v = VERDICT[b.verdict] || [String(b.verdict || 'Unknown'), ''];
      const ref = [r.kind, r.provenance ? '(' + r.provenance + ')' : ''].filter(Boolean).join(' ');
      const result = res.summary ? res.summary + (res.date ? ' (run of ' + res.date + ')' : '') : 'No run recorded for the current engine.';
      return [b.title, ref || 'none', result, v[0], v[1], benchRoute(b), b.id];
    });
  }

  const METHOD = ['Every row above comes from the same Monte Carlo engine that drives the bench, run on the slice geometry described under Limits. Each result is compared with a published table or measurement, with a quantity that can be worked out exactly (a Fano test must give a ratio of 1; narrow-beam attenuation must follow exp(−μx)), with a second photon calculation of our own (the dose near the skin; it uses the same cross-sections and the same model of the interactions, so it tests the photon transport, not the data), or, where the table says so, only reported. A statistical uncertainty is shown where one was measured. The checks are kept in the program’s source and run in Node. Three regression suites and the comparison of the dose near the skin belong to the full test run, which is to be repeated after each change of the engine; the longer runs (depth doses of the photon, electron and proton beams, and the tenth-value layer of iron) are started by hand. The report is updated from recorded runs only.',
    'The regression suites accept 2% for the electron ranges and the cavity dose ratio, 2.5% on the mean of three seeds for the kerma comparison and, for the Fano tests, 2.5% or three standard errors, whichever is larger. That is looser than a research code (about 0.1%) and tight enough that a mistake in a cross-section or in the step-size control shows. The Fano results at a 2 mm gap fall within 1%, but the verdict stays open, because two errors were found to cancel there; the tests themselves accept more than 1%. The 6 mm gap result is kept in the table on purpose: it shows a bias that a trainee should expect from a condensed-history code in a large cavity.',
    'This is a report from the developers, not a certification. It says the engine reproduces published numbers for the cases listed; it does not say the engine is right for another case. The live panel below lets you repeat three of the checks in your own browser.'];

  // ---------------------------------------------------------------------------------------------------------------
  // Live checks: three short Monte Carlo runs in slices of a few milliseconds, so the page stays responsive.
  // A task has step(ms) (returns true when finished), progress(), result() = { pass, lines: [[label, value]], text }.
  function matId(key) { const B = reg(); return (BL.ID && BL.ID[key] !== undefined) ? BL.ID[key] : B.MATS.find(m => m.key === key).index; }
  function runner(W, beam, N, seed) {
    const B = reg(); let chunk = 400, seeded = false;
    return {
      W: W, N: N, progress() { return Math.min(1, W.nPrim / N); },
      step(ms) {
        if (!seeded) { B.seed(seed); seeded = true; }
        const t0 = performance.now();
        do {
          const t1 = performance.now(), n = Math.min(chunk, N - W.nPrim);
          if (n <= 0) break;
          B.run(W, beam, n);
          const dt = performance.now() - t1;
          chunk = Math.max(20, Math.min(20000, Math.round(chunk * (dt < 1 ? 2 : Math.min(2, Math.max(0.3, (ms * 0.7) / dt))))));
        } while (W.nPrim < N && performance.now() - t0 < ms);
        return W.nPrim >= N;
      },
    };
  }
  const CHECKS = [
    { id: 'atten', title: 'Narrow-beam attenuation, 1.25 MeV photons in water', hist: 60000,
      what: 'Photons that cross 12 cm of water without interacting, against exp(−μx) with μ from the NIST table the engine uses.',
      make(seed) {
        const B = reg(), W = B.createWorld(48, 12, 0.25), N = this.hist, w = B.MATS[matId('water')];
        W.mat.fill(matId('water'));
        const r = runner(W, { q: 0, E: 1.25, x: 0.001, y: 1.5, width: 0 }, N, seed);
        r.result = function () {
          const mu = w.muRho(1.25) * w.rho, x = 12, ex = Math.exp(-mu * x), got = W.pristine / N, err = Math.sqrt(ex * (1 - ex) / N), z = (got - ex) / err;
          return { pass: Math.abs(z) <= 4, lines: [['Measured transmission', fmt.sig(got, 4) + ' ± ' + fmt.sig(err, 2)], ['exp(−μx), μ = ' + fmt.sig(mu, 4) + ' cm⁻¹, x = 12 cm', fmt.sig(ex, 4)], ['Difference', (z >= 0 ? '+' : '−') + fmt.fix(Math.abs(z), 1) + ' standard errors'], ['Histories', fmt.int(N)]], text: 'Pass if within 4 standard errors.', value: got, expected: ex, z: z };
        };
        return r;
      } },
    { id: 'kerma', title: 'Collision kerma against fluence × μen/ρ, 1.25 MeV photons in water', hist: 100000,
      what: 'Collision kerma scored from the interactions, against the photon fluence spectrum times the NIST energy-absorption coefficient, in a 6 cm slab of a wide water phantom.',
      make(seed) {
        const B = reg(), W = B.createWorld(120, 40, 0.25, { kerma: true }), N = this.hist, wm = B.MATS[matId('water')];
        W.mat.fill(matId('water')); W.mirrorY = true;
        for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) { const x = (ix + 0.5) * W.h; if (x >= 10 && x < 16) W.reg[iy * W.nx + ix] = 1; }
        W.fluReg = 1;
        const i0 = B.gi(1.25) | 0, E = Math.sqrt(B.EGRID[i0] * B.EGRID[i0 + 1]);
        const r = runner(W, { q: 0, E: E, x: 0.001, y: 5, width: 10 }, N, seed);
        r.result = function () {
          let K = 0, R = 0;
          for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === 1) { K += W.kerma[i]; R += W.krad[i]; }
          let via = 0;
          for (let i = 0; i < B.NG - 1; i++) { const Em = Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); if (W.fluP[i] > 0 && Em >= 0.01) via += W.fluP[i] * Em * wm.muEn(Math.min(Em, 20)); }
          const ratio = (K - R) / via;
          return { pass: isFinite(ratio) && Math.abs(ratio - 1) < 0.025, lines: [['Kerma from interactions ÷ fluence × μen/ρ', fmt.fix(ratio, 3)], ['Photon energy', fmt.sig(E, 3) + ' MeV (bin centre)'], ['Share of kerma radiated away', fmt.fix(100 * R / K, 2) + '%'], ['Histories', fmt.int(N)]], text: 'Pass if the ratio is within 2.5% of 1.', value: ratio };
        };
        return r;
      } },
    { id: 'r50', title: 'Electron R50 at 10 MeV in water, against EGS4', hist: 32000,
      what: 'The depth where the dose has fallen to half its maximum for a broad 10 MeV electron beam, against 4.138 cm from Rogers and Bielajew (1986), Table III.',
      make(seed) {
        const B = reg(), E = 10, hh = 0.05, nx = Math.round((0.62 * E + 1) / hh), W = B.createWorld(nx, 40, hh), N = this.hist;
        W.mat.fill(matId('water')); W.mirrorY = true;
        const r = runner(W, { q: -1, E: E, x: 1e-6, y: 1, width: 2 }, N, seed);
        r.result = function () {
          const d = new Float64Array(nx);
          for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < nx; ix++) d[ix] += W.edep[iy * nx + ix];
          let max = 0, imax = 0;
          for (let i = 2; i < nx - 2; i++) { const v = (d[i - 2] + d[i - 1] + d[i] + d[i + 1] + d[i + 2]) / 5; if (v > max) { max = v; imax = i; } }
          let r50 = NaN;
          for (let i = imax; i < nx - 1; i++) if (d[i + 1] < 0.5 * max) { r50 = (i + 0.5 + (d[i] - 0.5 * max) / (d[i] - d[i + 1])) * hh; break; }
          const ref = 4.138, dev = r50 / ref - 1;
          return { pass: isFinite(dev) && Math.abs(dev) < 0.02, lines: [['R50 from this run', fmt.fix(r50, 3) + ' cm'], ['EGS4, Rogers and Bielajew (1986)', fmt.fix(ref, 3) + ' cm'], ['Difference', (dev >= 0 ? '+' : '−') + fmt.fix(Math.abs(100 * dev), 1) + '%'], ['Histories', fmt.int(N)]], text: 'Pass if within 2%.', value: r50, expected: ref };
        };
        return r;
      } },
  ];
  // Runs one check to the end without yielding (for tests and scripts).
  function runSync(id, seed) {
    const c = CHECKS.find(x => x.id === id); if (!c) throw new Error('No check called ' + id);
    const t = c.make(seed === undefined ? 1 : seed);
    while (!t.step(1e9)) { /* until finished */ }
    return t.result();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The progress file.
  const hash32 = s => { let a = 2166136261; for (let i = 0; i < s.length; i++) { a ^= s.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; } return ('00000000' + a.toString(16)).slice(-8); };
  // Everything this window holds: the saved state and what was done since, taken from the program's memory (BL.store.snapshot), so a
  // progress file keeps this window's work even when the browser does not store it.
  function readAll() {
    try { return BL.store.snapshot(); } catch (e) { return {}; }
  }
  // Measured data the trainee chose to "keep on this device". It lives in the same saved state as progress, so it is taken out of a
  // progress file unless the trainee ticks the box on the export page: a file handed to an instructor must not carry a
  // department's measurements by accident. Each part: where it sits in the state, what it is, and (optionally) which values count.
  const OWN_PARTS = [
    { key: 'owndata', label: 'files and tables loaded into the simulators and kept on this device' },
    { key: 'beams', sub: 'kept', label: 'measured curves kept on the Beam models page' },
    { key: 'ctcal', when: v => isObj(v) && v.source === 'own phantom', label: 'a CT calibration measured on your own phantom' },
  ];
  // The own-data parts present in a saved state: [{ label, n, chars }], and the state without them (a copy; the original is not changed).
  function ownDataIn(state) {
    const st = isObj(state) ? state : {}, parts = [];
    for (const d of OWN_PARTS) {
      if (!has(st, d.key)) continue;
      const v = d.sub ? (isObj(st[d.key]) ? st[d.key][d.sub] : undefined) : st[d.key];
      if (v === undefined || v === null || (d.when && !d.when(st[d.key])) || (isObj(v) && !Object.keys(v).length) || (Array.isArray(v) && !v.length)) continue;
      parts.push({ key: d.key, sub: d.sub || null, label: d.label, n: isObj(v) || Array.isArray(v) ? Object.keys(v).length : 1, chars: JSON.stringify(v).length });
    }
    return parts;
  }
  function withoutOwnData(state) {
    const st = Object.assign({}, isObj(state) ? state : {});
    for (const d of OWN_PARTS) {
      if (!has(st, d.key)) continue;
      if (d.sub) { if (isObj(st[d.key]) && has(st[d.key], d.sub)) { const c = Object.assign({}, st[d.key]); delete c[d.sub]; st[d.key] = c; } }
      else if (!d.when || d.when(st[d.key])) delete st[d.key];
    }
    return st;
  }
  // The learner name or ID the trainee gave (store key `learner` = { name }, at most 80 characters, nothing else); '' when there is none.
  const NAME_MAX = 80;
  const nameOf = state => (isObj(state) && isObj(state.learner) && typeof state.learner.name === 'string' ? state.learner.name.trim().slice(0, NAME_MAX) : '');
  // opts.ownData: true puts the own-data parts into the file (the trainee ticked the box). The file says so in `ownData`.
  // opts.name: true puts the learner name into the file (the trainee ticked "Put my name in the file"); otherwise the key is left out,
  // as own data is, and a blank name is never written.
  // The navigation's visit log (key `visits`: up to 200 pages, when each was opened and how long it stayed open) is never put into
  // the file: a progress file is handed in, and the log is a browsing record, not progress. A file made before this rule may carry
  // it; such a file is still read and imported as it is.
  // Nor is `lastRun` (the last run of a lab, which the Home page lights): it is a place to come back to, not progress, and it holds the
  // numbers of a run. A file made before this rule may carry it; it is imported as it is, and the Home page lights that run again.
  function buildExport(state, when, opts) {
    const full = state || readAll() || {}, incl = !!(opts && opts.ownData), st = Object.assign({}, incl ? full : withoutOwnData(full));
    delete st.visits; delete st.lastRun;
    if (has(st, 'learner')) { const nm = nameOf(st); if (opts && opts.name === true && nm) st.learner = { name: nm }; else delete st.learner; }
    return { app: 'beamline-lab', format: FORMAT, exported: (when || new Date()).toISOString(), version: BL.VERSION || 'development', build: BL.BUILD || null, ownData: incl && ownDataIn(full).length > 0, check: hash32(JSON.stringify(st)), state: st };
  }
  const OBJ_KEYS = ['quiz', 'assign', 'modules', 'levels', 'learner'];
  // Checks a progress file. Returns { ok: true, env, state } or { ok: false, msg } with a message a trainee can act on.
  function parseProgress(text) {
    const fail = msg => ({ ok: false, msg: msg });
    if (typeof text !== 'string' || !text.trim()) return fail('Nothing to read: the file or the pasted text is empty.');
    if (text.length > 5e6) return fail('The file is larger than 5 MB, which is far more than a progress file holds. It is probably not a Beamline Lab file.');
    let env;
    try { env = JSON.parse(text.replace(/^﻿/, '')); }
    catch (e) { return fail('This is not a readable progress file: it is not valid JSON (' + String(e && e.message ? e.message : e).slice(0, 80) + '). If it was copied from an email or a message, check that the first and last characters were not cut off.'); }
    if (!isObj(env)) return fail('This is valid JSON but not a Beamline Lab progress file: the top level must be an object.');
    if (env.app !== 'beamline-lab') return fail('This file was not made by Beamline Lab: it carries no Beamline Lab marker. Nothing was changed.');
    if (typeof env.format !== 'number' || !isFinite(env.format)) return fail('The file has no format number, so it cannot be read safely. Export a new one from Beamline Lab.');
    if (env.format > FORMAT) return fail('This file was made by a newer version of Beamline Lab (format ' + env.format + '; this one reads format ' + FORMAT + '). Open it in the newer version.');
    if (env.format < 1) return fail('The format number ' + env.format + ' is not one this program knows.');
    if (!isObj(env.state)) return fail('The file has no saved state in it (the “state” part is missing or is not an object).');
    const keys = Object.keys(env.state);
    if (keys.length > 200) return fail('The saved state has ' + keys.length + ' entries, far more than this program makes. The file is probably damaged.');
    for (const k of keys) {
      if (!/^[A-Za-z0-9_-]{1,48}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') return fail('The saved state has an entry with an unusable name (“' + String(k).slice(0, 30) + '”). The file is damaged or was edited by hand.');
    }
    if (typeof env.state._v === 'number' && env.state._v > FORMAT) return fail('The saved state in this file was made by a newer version of Beamline Lab (format ' + env.state._v + '; this one reads format ' + FORMAT + '). Open it in the newer version.');
    for (const k of OBJ_KEYS) if (has(env.state, k) && !isObj(env.state[k])) return fail('The saved “' + k + '” entry is not in the form this program writes. The file is damaged or was edited by hand.');
    if (isObj(env.state.quiz) && has(env.state.quiz, 'seen') && !isObj(env.state.quiz.seen)) return fail('The saved question record is not in the form this program writes. The file is damaged or was edited by hand.');
    if (typeof env.check === 'string' && env.check !== hash32(JSON.stringify(env.state))) return fail('The check value in the file does not match its contents, so it was damaged in transit or edited. Export it again from the original device.');
    return { ok: true, env: env, state: env.state, empty: keys.length === 0 };
  }
  // After an import or an erase the shell is drawn again from the new state: the sidebar (Continue, Pinned, Recent, the
  // pathway) and the top bar's chips. BL.setRole() with no arguments changes nothing and redraws both. The display settings come in
  // with the state too (theme, text size, contrast, motion ...): the page takes them now, not at the next load.
  function shellAgain() {
    try { BL.setRole(); } catch (e) { /* the next page change draws them */ }
    try { if (BL.ui && BL.ui.display && BL.ui.display.refresh) BL.ui.display.refresh(); } catch (e) { /* the next load applies them */ }
  }
  // Replaces everything saved on this device with the given state.
  function applyState(state) {
    // A 3.0.2 file keeps the Motion lab's numbers under 'motion', the key of the Motion setting, with the setting spread as letters
    // among them. mods/motion.js puts such a store right on loading; the same rule is applied here, on a copy, so the page shows
    // the right setting at once and no later choice in the sheet writes over the lab's numbers.
    state = Object.assign({}, state);
    const mo = state.motion;
    if (mo && typeof mo === 'object' && !Array.isArray(mo)) {
      const o = Object.assign({}, mo); let word = '';
      for (let i = 0; typeof o[i] === 'string'; i++) { word += o[i]; delete o[i]; }
      const ml = state.motionLab;
      if (!(ml && typeof ml === 'object' && !Array.isArray(ml))) state.motionLab = o;
      state.motion = word === 'reduce' ? 'reduce' : 'system';
    }
    return BL.store.replace(state);
  }
  // A summary of a saved state: what the trainee has done. Questions are counted by the syllabus's one rule (BL.syllabus.countRecord:
  // attempted is any answer, multiple choice, written or worked; secure is a latest answer that was right), over the whole bank.
  function summarise(state) {
    const s = isObj(state) ? state : {}, quiz = isObj(s.quiz) ? s.quiz : {}, seen = isObj(quiz.seen) ? quiz.seen : {};
    const assign = isObj(s.assign) ? s.assign : {}, mods = isObj(s.modules) ? s.modules : {}, lev = isObj(s.levels) ? s.levels : {};
    const SY = BL.syllabus, bank = Array.isArray(BL.BANK) ? BL.BANK : [];
    const all = SY ? SY.countRecord(quiz, bank) : { total: 0, attempted: 0, secure: 0 };
    // when a pathway is chosen, the figures of the home page (the pathway's questions, BL.syllabus.questionPool) are given beside the whole
    // bank's. The pathway is the one of the state: a file that is looked at may come from a trainee of another pathway.
    const role = BL.ROLES.some(r => r[0] === s.role) && !s.navAll ? s.role : null, path = role && SY && SY.topicServes ? SY.countRecord(quiz, bank.filter(x => !x || SY.topicServes(x.t, role))) : null;
    let attempts = 0, correct = 0;
    for (const q of bank) { if (q.kind && q.kind !== 'mc') continue; const r = seen[q.id]; if (isObj(r) && r.n > 0) { attempts += r.n; correct += r.ok || 0; } }      // multiple choice only: the record keeps tries for those
    const A = Array.isArray(BL.ASSIGNMENTS) ? BL.ASSIGNMENTS : [];
    const aDone = A.filter(a => isObj(assign[a.id]) && assign[a.id].done).length;
    let stars = 0, levels = 0; for (const k of Object.keys(lev)) if (typeof lev[k] === 'number' && lev[k] > 0) { stars += lev[k]; levels++; }
    const ms = isObj(s.missions) && isObj(s.missions.m) ? s.missions.m : {}; let mDone = 0, mStars = 0;
    for (const k of Object.keys(ms)) { const e = ms[k]; if (!isObj(e)) continue; if (e.d) mDone++; if (typeof e.st === 'number' && e.st > 0) mStars += Math.min(3, e.st); }
    const rows = (BL.MODULES || []).map(m => {
      const p = isObj(mods[m.id]) ? mods[m.id] : {};
      const c = SY ? SY.questionStats(SY.topicsOf(m), quiz) : { total: 0, attempted: 0, secure: 0 }, t = c.total, d = c.attempted, sc = c.secure;
      const as = (m.assign || []);
      // `read` means the end of the lesson was reached (the `end` flag); an older record with only `read: true` was written when a lesson was opened, so it counts as opened
      return { id: m.id, title: m.title, area: m.area, read: !!p.end, opened: !!(p.opened || p.read || p.end), lab: !!p.lab, attempted: d, secure: sc, total: t, assigned: as.filter(a => isObj(assign[a]) && assign[a].done).length, nAssign: as.length };
    });
    return { keys: Object.keys(s).filter(k => k !== '_v').length, rows: rows, read: rows.filter(r => r.read).length, lab: rows.filter(r => r.lab).length, nMod: rows.length,
      q: { total: all.total, attempted: all.attempted, secure: all.secure, pathway: path, attempts: attempts, correct: correct, written: isObj(quiz.sa) ? Object.keys(quiz.sa).length : 0, calc: isObj(quiz.calc) ? Object.keys(quiz.calc).length : 0 },
      assignments: { done: aDone, total: A.length }, levels: { count: levels, stars: stars }, missions: { done: mDone, stars: mStars } };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Small view helpers.
  const table = (head, rows, id, o) => {
    o = o || {};
    const txt = c => (c && c.nodeType ? String(c.textContent || '') : String(c === undefined || c === null ? '' : c).replace(/<[^>]*>/g, ''));
    const wide = head.map((t, i) => rows.some(r => txt(r[i]).length > 28));
    return BL.ui.table({ id: id || null, dense: !!o.dense, stack: o.stack, caption: o.caption || null, columns: head.map((t, i) => ({ label: t, html: true, wide: wide[i], num: !!(o.num && o.num.indexOf(i) >= 0), rowHeader: i === 0 && o.rowHeader !== false })), rows: rows.map(r => r.map(c => (c === undefined || c === null ? '' : (c && c.nodeType ? c : String(c))))) });
  };
  const para = (t, cls) => h('p', { class: cls || null, html: t });
  const route = (r, text, cls) => (BL.views && BL.views[String(r).split('-')[0]] ? h('a', { href: '#' + r, class: cls || null, text: text }) : h('span', { text: text }));
  const versionText = () => (BL.VERSION ? 'Version ' + BL.VERSION + (BL.BUILD ? ', built ' + BL.BUILD : '') : 'Development build');
  // a paper panel of the reference pages (.pp, src/data.js); cls: 'prose' sets the text at reading width, 'flush' runs a table to the edges
  const card = (title, kids, id, cls) => { const c = cls || '', flush = /\bflush\b/.test(c); return BL.ui.panel(title, /\bprose\b/.test(c) ? h('div', { class: 'prose stack' }, kids) : kids, { id: id || null, flush: flush, class: ('pp ' + c.replace(/\b(prose|flush)\b/g, '')).trim() }); };
  const strip = tiles => h('div', { class: 'pp-strip' }, BL.ui.tiles(tiles));
  const tile = (id, label, value, o) => BL.ui.tile(Object.assign({ id: id, label: label, value: String(value), class: String(value) === '0' || /^0 \//.test(String(value)) ? 'pp-zero' : null }, o));
  const bullets = (items, o) => h('ul', { class: 'about-list' + (o && o.plain ? ' plain' : ''), id: o && o.id || null }, items);

  const CSS = `
    #about-page [hidden] { display: none !important; }
    #about-page sub, #about-page sup { font-size: max(var(--t-xs), .8em); line-height: 0; }
    #about-page .chip, .about-links a { white-space: normal; }
    #about-page td .chip { white-space: nowrap; }
    #about-access-table tbody th { vertical-align: top; }
    #about-page .panel > .body { overflow-wrap: anywhere; }
    .about-lede { display: flex; flex-direction: column; gap: var(--sp-1); max-width: 72ch; }
    .about-lede h2 { margin: 0; }
    #about-page .about-wide { grid-column: span 2; }
    .about-lede p { margin: 0; color: var(--ink-2); }
    .about-list { margin: 0; padding-left: var(--sp-5); display: flex; flex-direction: column; gap: var(--sp-2); max-width: 72ch; font-size: var(--t-m); line-height: var(--lh); }
    .about-list.plain { list-style: none; padding-left: 0; }
    .about-live-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--sp-2) var(--sp-3); align-items: start; padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
    .about-live-row:first-child { border-top: 0; padding-top: 0; }
    .about-live-row p { max-width: 72ch; }
    .about-live-out { grid-column: 1 / -1; }
    .about-kv { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--sp-1) var(--sp-4); font-size: var(--t-s); max-width: 520px; }
    .about-kv span:nth-child(even) { font-family: var(--font-m); text-align: right; }
    .about-text { width: 100%; font-family: var(--font-m); font-size: var(--t-xs); }
    .about-sheet .about-sign { display: none; }
    .about-stage ul { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-4); list-style: none; padding: 0; margin: var(--sp-1) 0 0; }
    .about-stage li a { display: inline-block; min-height: var(--sp-5); }
    .about-notice { font-size: var(--t-m); line-height: var(--lh-read); max-width: 72ch; }
    .about-links { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
    .about-lim { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: var(--sp-4) var(--sp-6); align-items: start; }
    .about-lim dt { font-weight: var(--w-head); color: var(--ink); }
    .about-lim dd { margin: var(--sp-0) 0 0; max-width: 72ch; line-height: var(--lh-read); color: var(--ink-2); }
    .about-refs { margin: 0; }
    .about-refs h4 { margin: 0; }
    #about-intro h2 { margin: 0; }
    .about-refs > .about-list, #about-licences .about-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: var(--sp-3) var(--sp-6); max-width: none; align-items: start; }
    #about-licences .about-list > li { max-width: 72ch; }
    @media print {
      header.top, #toasts, .about-noprint, .about-tabs, #about-page-head, .about-lede { display: none !important; }
      body, #app, main { background: #fff !important; color: #000 !important; }
      .about-sheet { border: 0 !important; box-shadow: none !important; padding: 0 !important; }
      .about-sheet .about-sign { display: block; margin-top: 10px; }
      .panel { break-inside: avoid; }
      a { color: inherit !important; text-decoration: none !important; }
    }`;

  // ---------------------------------------------------------------------------------------------------------------
  // Pages.
  // The trademark and independence notice for the named machines, from the machine registry (BL.machines.notice).
  function notice() {
    const t = BL.machines && BL.machines.notice ? String(BL.machines.notice) : 'Machine names, where a beam model uses one, are used only to say which published data it is matched to. This program is not affiliated with or endorsed by any manufacturer, and the numbers are not the manufacturers’ data.';
    return BL.ui.panel('Trademarks and independence', h('p', { class: 'about-notice', id: 'about-machines-text', text: t }), { id: 'about-machines', class: 'pp pp-fit', help: 'Next to every machine picker there is one line that links here.' });
  }
  function pageAbout(wrap) {
    const nTut = (BL.TUTORIALS || []).length, nAsg = (BL.ASSIGNMENTS || []).length, nMod = (BL.MODULES || []).length, nQ = (BL.BANK || []).length, nBeam = BL.beams ? BL.beams.list().length : 0;
    // what it is beside what it is not, so the claim and its limits are in the first view and follow each other in one column
    const intro = h('section', { class: 'panel ui-panel pp', id: 'about-intro', 'aria-labelledby': 'about-part-title' }, h('div', { class: 'body stack' }, h('h2', { id: 'about-part-title', text: TITLES.about[1] }), h('div', { class: 'prose' },
      para('Beamline Lab is a teaching simulator for radiation oncology medical physics trainees. It lets a trainee run radiation transport, build a beam, measure it with simulated instruments and work through guided practicals, assignments and examination-style questions, so that the physics behind a number is something they have seen happen. The simulations are real Monte Carlo calculations running in the page, with their statistical uncertainty shown.'),
      para('It is organised around the content of the ACPSEM TEAP framework and the ABR and AAPM pathway documents, listed under Sources. It is meant to sit beside supervised clinical training and the reading a training programme sets, not to replace either.'),
      para('It is written by Marchant Van der Walt and Ariadne Brodmann, and is copyright © 2026 both authors. It is open source and not for profit: the program is licensed under the MIT licence and the teaching content (lessons, tutorials, practicals and questions) under CC BY 4.0.'),
      h('p', null, 'The standard aimed at for access, what has been checked and what has not are on the ', h('a', { href: '#about-access', id: 'about-to-access', text: 'Accessibility' }), ' page.'))));
    const not = BL.ui.callout('warn', bullets([
      h('li', { text: 'It is not a medical device and it is not for clinical use. Do not use any number from it to plan, check, calibrate or deliver a treatment.' }),
      h('li', { text: 'It is not endorsed by, and not affiliated with, ACPSEM, the ABR, the AAPM, the IAEA or any equipment manufacturer. Those names appear only to say which published documents the content follows.' }),
      h('li', { text: 'The examination-style questions are original practice material written for this program. They are not official questions, they are not taken from any examination, and they do not predict what an examiner will ask.' }),
      h('li', { text: 'It is not a substitute for commissioning a real machine, for the measurements a department makes, or for the judgement of a qualified medical physicist.' })]), { title: 'What it is not', id: 'about-not' });
    const build = card('This build', [BL.ui.tiles([BL.ui.tile({ id: 'about-t-build', label: 'Version', value: BL.VERSION ? String(BL.VERSION) : 'Development build' }), BL.ui.tile({ id: 'about-t-built', label: 'Built', value: BL.BUILD ? String(BL.BUILD) : 'not stamped', class: 'about-wide' })], { dense: true, id: 'about-version' }),
      table(['In this build', 'Count'], [['Lessons, all pathways', String(nMod)], ['Guided tutorials', String(nTut)], ['Assignments', String(nAsg)], ['Questions in the bank', fmt.int(nQ)], ['Beam models', String(nBeam)]], 'about-counts', { caption: 'What this build holds' }),
      h('p', { class: 'small dim', text: 'The program counts these when the page opens.' })], 'about-build');
    const next = card('Where to go next', h('div', { class: 'about-links' }, h('a', { class: 'btn primary', href: '#about-validation', text: 'Validation report' }), h('a', { class: 'btn', href: '#about-limits', text: 'Limits' }), h('a', { class: 'btn', href: '#about-instructors', text: 'For instructors' }), h('a', { class: 'btn', href: '#about-progress', text: 'Progress file' })), 'about-next');
    wrap.appendChild(h('div', { class: 'pp-two' }, intro, h('div', { class: 'pp-col' }, not, next)));
    wrap.appendChild(h('div', { class: 'pp-two' }, build, notice()));
  }

  let live = { raf: 0, tasks: null, stop: true };
  function stopLive() { live.stop = true; if (live.raf && window.cancelAnimationFrame) window.cancelAnimationFrame(live.raf); live.raf = 0; }

  function liveCard() {
    const rows = {}, state = { seed: 0 };
    const btn = BL.ui.button({ id: 'about-run', label: 'Run the checks now', kind: 'primary', onClick: () => start() });
    const again = BL.ui.button({ id: 'about-run-again', label: 'Run again with a different seed', onClick: () => start() }); again.hidden = true;
    const list = h('div', { id: 'about-live-list' });
    CHECKS.forEach(c => {
      const chip = h('span', { class: 'chip', id: 'about-live-' + c.id, text: 'Not run' }), out = h('div', { class: 'about-live-out', id: 'about-live-' + c.id + '-out' }), bar = h('div', { class: 'bar', 'aria-hidden': 'true', hidden: true }, h('i'));
      rows[c.id] = { chip: chip, out: out, bar: bar };
      list.appendChild(h('div', { class: 'about-live-row' }, h('div', null, h('b', { text: c.title }), h('p', { class: 'small muted', text: c.what })), chip, h('div', { class: 'about-live-out' }, bar, out)));
    });
    const summary = h('p', { class: 'small', id: 'about-live-summary', text: '' });
    function setChip(id, cls, text) { rows[id].chip.className = 'chip' + (cls ? ' ' + cls : ''); rows[id].chip.textContent = text; }
    function show(id, res) {
      const o = rows[id].out; BL.clear(o);
      o.appendChild(h('div', { class: 'about-kv' }, res.lines.map(l => [h('span', { text: l[0] }), h('span', { text: l[1] })])));
      o.appendChild(h('p', { class: 'small dim', text: res.text }));
      setChip(id, res.pass ? 'good' : 'bad', res.pass ? 'Pass' : 'Fail');
    }
    function start() {
      if (btn.getAttribute('aria-disabled') === 'true') return;            // running: the button keeps its place and the focus
      stopLive(); live.stop = false; state.seed++;
      if (document.activeElement === again) btn.focus();                  // the pressed button is about to go
      btn.setAttribute('aria-disabled', 'true'); again.hidden = true; BL.ui.announce('The checks are running'); summary.textContent = 'Running. The checks run one after another and the page stays usable.';
      for (const c of CHECKS) { setChip(c.id, 'accent', 'Waiting'); BL.clear(rows[c.id].out); rows[c.id].bar.hidden = true; }
      const queue = CHECKS.slice(), results = [];
      let cur = null, curId = null;
      const frame = () => {
        live.raf = 0;
        if (live.stop) return;
        try {
          if (!cur) {
            if (!queue.length) { finish(); return; }
            const c = queue.shift(); curId = c.id; cur = c.make(state.seed * 7919 + 13); setChip(c.id, 'accent', 'Running'); rows[c.id].bar.hidden = false;
          }
          const done = cur.step(12);
          rows[curId].bar.firstChild.style.width = Math.round(100 * cur.progress()) + '%';
          if (done) { const res = cur.result(); results.push(res); show(curId, res); rows[curId].bar.hidden = true; cur = null; }
        } catch (e) { setChip(curId, 'bad', 'Error'); rows[curId].out.textContent = 'This check could not run: ' + (e && e.message ? e.message : e); results.push({ pass: false }); cur = null; }
        live.raf = window.requestAnimationFrame(frame);
      };
      function finish() {
        const n = results.filter(r => r.pass).length;
        summary.textContent = n + ' of ' + CHECKS.length + ' checks passed. Each further run uses a new seed. When you open the page again, the runs repeat from the first seed.';
        btn.removeAttribute('aria-disabled'); again.hidden = false; live.stop = true;
        BL.ui.announce(n + ' of ' + CHECKS.length + ' checks passed');                       // once, when the run is over
      }
      live.raf = window.requestAnimationFrame(frame);
    }
    return card('Run the checks now', [h('p', { class: 'small muted', text: 'Three of the checks above, repeated here in your browser with this program’s own engine. They take a few seconds to about half a minute, depending on the device. The first run after you open the page always uses the same random seed, so it repeats. Each further run uses a new seed and gives slightly different numbers.' }),
      list, h('div', { class: 'row' }, btn, again), summary], 'about-live');
  }

  function beamRowsCard() {
    const box = card('The beam models’ own validation rows', [], 'about-beamrows', 'flush'), models = BL.beams ? BL.beams.list() : [];
    const bx = box.lastChild;
    const body = [];
    let withRows = 0, nInfo = 0, nWithin = 0, nOutside = 0, without = [];
    for (const m of models) {
      const rows = Array.isArray(m.check) ? m.check : [];
      if (!rows.length) { without.push(m.name || m.id); continue; }
      withRows++;
      for (const r of rows) {
        let mod = NaN; try { mod = typeof r.model === 'function' ? +r.model(m) : +r.model; } catch (e) { mod = NaN; }
        const pub = typeof r.published === 'number' ? r.published : parseFloat(r.published), ok = isFinite(pub) && isFinite(mod), rel = ok && pub !== 0 ? 100 * (mod - pub) / Math.abs(pub) : NaN;
        const rf = BL.REFS && r.cite ? BL.REFS[r.cite] : null, u = r.unit && r.unit !== '%' ? ' ' + r.unit : r.unit === '%' ? '%' : '';
        const tol = typeof r.tol === 'number' && isFinite(r.tol) ? r.tol : NaN;
        const status = r.info ? 'Information only: not part of the pass test' : !isFinite(tol) ? 'No tolerance given' : !ok ? 'Not worked out' : Math.abs(mod - pub) <= tol + 1e-9 ? 'Within tolerance' : 'Outside tolerance';
        if (r.info) nInfo++;
        if (status === 'Within tolerance') nWithin++; else if (status === 'Outside tolerance') nOutside++;
        const stateOf = status === 'Within tolerance' ? 'good' : status === 'Outside tolerance' ? 'bad' : r.info ? 'accent' : 'warn';
        body.push([String(m.name || m.id), String(r.what || '') + (r.conditions ? ' (' + r.conditions + ')' : ''), isFinite(pub) ? fmt.sig(pub, 4) + u : String(r.published === undefined ? '–' : r.published), isFinite(mod) ? fmt.sig(mod, 4) + u : '–', isFinite(rel) ? (rel >= 0 ? '+' : '−') + fmt.fix(Math.abs(rel), 1) + '%' : '–', isFinite(tol) ? '± ' + fmt.sig(tol, 3) + u : '–', BL.ui.badge(status, stateOf), rf && rf.cite ? rf.cite : (r.cite ? String(r.cite) : 'No source given') + (r.read === false ? ' (source not read: typical value)' : '')]);
      }
    }
    bx.appendChild(h('p', { class: 'small muted', text: 'For every beam model that carries a list of checks: the published value, what the model gives now, and the source. These rows are read from the beam models when the page opens, so they follow the models as they are updated. The Beam models page shows them model by model.' }));
    if (body.length) bx.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'about-b-rows', label: 'Rows', value: String(body.length) }), BL.ui.tile({ id: 'about-b-ok', label: 'Within tolerance', value: String(nWithin), state: nWithin ? 'good' : '', stateLabel: 'Pass' }),
      BL.ui.tile({ id: 'about-b-bad', label: 'Outside tolerance', value: String(nOutside), state: nOutside ? 'bad' : 'good', stateLabel: nOutside ? 'Fail' : 'None' }), BL.ui.tile({ id: 'about-b-info', label: 'Information only', value: String(nInfo) })], { dense: true }));
    if (body.length) bx.appendChild(table(['Model', 'Quantity', 'Published', 'Model', 'Relative difference', 'Tolerance', 'Status', 'Source'], body, 'about-beamrows-table', { num: [2, 3, 4, 5], caption: 'Validation rows of the beam models' }));
    else bx.appendChild(BL.ui.callout('note', h('p', { class: 'small', text: models.length ? 'No beam model carries validation rows in this build yet. Their curves are smooth, typical-value stand-ins until rows from published data are added.' : 'No beam models are loaded in this build.' }), { id: 'about-beamrows-none' }));
    if (nInfo) bx.appendChild(h('p', { class: 'small dim', id: 'about-beamrows-info', text: nInfo + ' of the ' + body.length + ' rows are marked information only: they are published values from a different machine or of doubtful definition, shown for comparison, and are not part of the pass test. The tolerance is an absolute difference in the unit of the row.' }));
    if (body.length && without.length) bx.appendChild(h('p', { class: 'small dim', text: withRows + ' of ' + models.length + ' models carry rows. Without rows: ' + without.join(', ') + '.' }));
    bx.appendChild(h('p', { class: 'row' }, route('beams', 'Open the Beam models page', 'btn small')));
    return box;
  }

  function pageValidation(wrap) {
    const rows = reportRows(), n = kind => rows.filter(r => r[4] === kind).length;
    const intro = h('p', { class: 'small muted', text: 'Read from the benchmark registry, which records each result from a kept run of the engine. A green verdict means the result agrees with the reference within the tolerance named in the registry; amber is a difference worth knowing about, or a comparison that is not yet settled; blue is a value reported without a published comparison.' });
    const body = !rows.length ? [intro, BL.ui.callout('note', h('p', { class: 'small', id: 'about-report-empty', text: 'The benchmark registry is not part of this build, so there are no recorded results to show here.' }))]
      : [intro, table(['Check', 'Reference', 'Result as recorded', 'Verdict'], rows.map(r => [r[0], r[1], r[2], h('span', null, BL.ui.badge(r[3], r[4]), ' ', h('a', { class: 'small', href: '#' + r[5], 'data-bench': r[6], text: 'Details' }))]), 'about-report', { caption: 'Benchmarks of the Monte Carlo engine' })];
    if (rows.length) wrap.appendChild(strip([BL.ui.tile({ id: 'about-v-rows', label: 'Benchmarks recorded', value: String(rows.length) }), BL.ui.tile({ id: 'about-v-good', label: 'Agree', value: String(n('good')), state: 'good', stateLabel: 'Agrees' }),
          BL.ui.tile({ id: 'about-v-warn', label: 'Bias or not settled', value: String(n('warn')), state: n('warn') ? 'warn' : '', stateLabel: 'Note' }), BL.ui.tile({ id: 'about-v-info', label: 'Reported only', value: String(n('accent')) })]));
    wrap.appendChild(card('Physics checks of the Monte Carlo engine', body, 'about-report-card', rows.length ? 'flush' : ''));
    wrap.appendChild(card('Method', METHOD.map(t => para(t)), 'about-method', 'prose'));
    if (BL.views.validation) wrap.appendChild(BL.ui.callout('info', h('p', { class: 'small' }, 'The Validation centre holds the full benchmark registry: each benchmark’s configuration, seed and histories, the run its result came from, the reference and how it was obtained, and the open discrepancies. ', h('a', { href: '#validation', id: 'about-to-valc', text: 'Open the Validation centre' }))));
    wrap.appendChild(notice());
    wrap.appendChild(liveCard());
    wrap.appendChild(beamRowsCard());
    wrap.appendChild(h('p', { class: 'small dim', text: 'The coefficients and stopping powers the engine uses are on the Data page.' }));
  }

  const LIMITS = [
    ['Two-dimensional slice', 'The engine works on a slice that is uniform into the screen, on a grid of square cells, with three-dimensional directions. Every field is therefore a long strip, which scatters more than a square of the same width. At 10 cm depth a photon strip gives the dose of a square of about 1.7 times its width with cobalt-60 and 6 MV (1.9 to 2 times for a 2 cm strip, 1.4 times for 20 cm), and of 1.4 to 1.6 times at 18 MV. Depth doses, profiles and penumbrae have the right shapes. Output factors, field-size dependence and small or irregular fields do not match a real field of the same size: strips of 1 to 3 cm read up to 15% too high in output. Narrow electron strips reach deeper than a square. Only photon squares of 5 to 26 cm were compared with published data. The numbers are in D-05 in the Validation centre.'],
    ['Photons', 'Compton scattering uses the Klein-Nishina formula for free electrons, pair production is the remainder above threshold, and everything else is treated as photoelectric absorption. Coherent (Rayleigh) scattering is sampled as a change of direction with no energy transfer, using an approximate angular distribution (atomic form factors are not carried), and there is no fluorescence, so kilovoltage results in heavy elements are rough. The iodine-125 and palladium-103 radial dose function tables on the brachytherapy page are the tables computed before 14 December 2026: with the current engine the bare photon lines of iodine-125 read above the TG-43U1 consensus (about 1.15 times at 3 cm and 1.5 times at 10 cm), and the earlier tables read below it (iodine-125 0.962 at 3 cm and 0.737 at 10 cm, palladium-103 0.886 at 3 cm and 0.465 at 10 cm). For iodine-125 the cause is known: electrons that are bound, and the silver X-rays that the seed adds to the lines. With both in, the engine is within 6 % of the consensus from 1.5 to 10 cm. At 10 cm most of what remains comes from the simplified angles of coherent scattering. For palladium-103 the difference remains unresolved (D-19). The earlier point-source study used a spectrum that Seltzer et al. (2003, Table 4f) assumed for five seed designs. The comparison at 10 cm is sensitive to which seed model is used as the reference and how many soft photons escape the capsule. The dose calculator continues to use the TG-43U1 consensus data.'],
    ['Electrons and positrons', 'Transport is condensed-history: collisions above 30 keV are followed one by one, the rest is a continuous loss, and multiple scattering is a Gaussian approximation. It reproduces the electron ranges in the validation report. In a large gas cavity between water walls (6 mm) the gas dose reads about 2% low, because the electron path-length correction treats water and gas steps differently; a fix was tried and set aside because it lengthened electron ranges and weakened scattering in thin foils. Nothing finer than that is claimed. There is no energy-loss straggling below 30 keV and no annihilation in flight.'],
    ['Protons', 'A simple nuclear model (a fixed interaction length per element, one secondary proton followed) and no neutrons: no neutron dose is calculated and the dose from nuclear secondaries is only roughly placed. Stopping power has no shell corrections.'],
    ['Beam models', 'The analytic beam models are generic and matched to published data. They are not any one manufacturer’s machine and not a model of any one department’s beam. Where a model is not yet matched to published data it is a typical-value stand-in, and its page says so.'],
    ['Content', 'Questions and lessons follow the cited documents at the editions named under Sources. Later editions, local protocols and the current examination syllabus may differ, and the examination documents are written at the level of headings. A trainee should check the current documents before relying on any statement here for an examination.'],
    ['Statistics and speed', 'Every Monte Carlo reading carries a statistical uncertainty, or says how many histories it used; a difference smaller than that is no difference. Speed depends on the device, and the live checks use fixed histories, not a fixed time.'],
    ['Clinical use', 'No number here is clinical data. The program has no patient anatomy, no treatment planning commissioning and no uncertainty budget for any treatment.']];
  function pageLimits(wrap) {
    wrap.appendChild(card('What the simulator leaves out', [h('dl', { class: 'about-lim' }, LIMITS.map((r, i) => h('div', { id: 'about-limit-' + i }, h('dt', { text: r[0] }), h('dd', { text: r[1] }))))], 'about-limits-card'));
    wrap.appendChild(BL.ui.callout('warn', h('p', { class: 'small', text: 'The program teaches mechanisms and orders of magnitude. It is not a treatment planning system, and nothing in it is for clinical use.' })));
    wrap.appendChild(notice());
  }

  // The documents behind the syllabus and the physical data sources: the wording is the Data page’s.
  const SOURCES = [['ACPSEM ROMP TEAP Curriculum Framework, version 2.0 (effective 1 July 2025) and Handbook, version 2.0', 'https://www.acpsem.org.au/Our-Professions/Certification-and-Training-Programs/ROMP'],
    ['ABR Initial Certification in Medical Physics, Part 1 Content Guide (updated 29 June 2026)', 'https://www.theabr.org/mp-part-1-exam-content-guide'],
    ['ABR Therapeutic Medical Physics Part 2 Content Guide (2 July 2026) and oral exam content', 'https://www.theabr.org/get-certified/medical-physics/'],
    ['AAPM Report 365, academic program recommendations for graduate degrees in medical physics (2022)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9588271/'],
    ['AAPM TG-249.B, essentials and guidelines for clinical medical physics residency training programs (2025)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12148754/'],
    ['NIST X-ray mass attenuation coefficients', 'https://physics.nist.gov/PhysRefData/XrayMassCoef/tab4.html'],
    ['IAEA, Radiation Oncology Physics: A Handbook for Teachers and Students (Podgorsak, 2005)', 'https://www.iaea.org/publications/7086/radiation-oncology-physics']];
  const VALREFS = ['Rogers D W O, Bielajew A F (1986). Differences in electron depth-dose curves calculated with EGS and ETRAN and improved energy-range relationships. Medical Physics 13, 687-694.',
    'NCRP Report No. 151 (2005). Structural shielding design and evaluation for megavoltage x- and gamma-ray radiotherapy facilities. National Council on Radiation Protection and Measurements.',
    'Spencer L V, Attix F H (1955). A theory of cavity ionization. Radiation Research 3, 239-254.',
    'Fano U (1954). Note on the Bragg-Gray cavity principle for measuring energy dissipation. Radiation Research 1, 237-239.'];
  const KIND = { text: 'Textbooks', protocol: 'Protocols', report: 'Reports', paper: 'Papers', curriculum: 'Curriculum documents' };
  function pageSources(wrap) {
    wrap.appendChild(h('div', { class: 'pp-two' }, card('Documents behind the syllabus and the physical data', [
      bullets(SOURCES.map(s => h('li', null, s[0] + ' ', h('a', { href: s[1], target: '_blank', rel: 'noopener', 'aria-label': 'Open: ' + s[0], text: 'open' }))), { plain: true, id: 'about-sources-list' }),
      h('p', { class: 'small dim', text: 'The examination documents name topics, not detail. The ABR guides and the ACPSEM framework do not name cavity theory, the protocols or Monte Carlo; AAPM Report 365 does. Check the current versions.' })], 'about-sources-card'), card('Papers and reports used in the validation report', [bullets(VALREFS.map(t => h('li', { text: t })), { plain: true }),
      h('p', { class: 'small dim', text: 'Also the NIST and IAEA documents above. Protocol formulae on the Data page were checked against TG-51, its 2014 addendum and TRS-398 (2000 edition); they have not been checked against its 2024 revision.' })], 'about-valrefs')));
    // the reading list, read when the page opens
    const refs = Object.keys(BL.REFS || {}).map(k => BL.REFS[k]).filter(r => r && r.cite), by = {};
    for (const r of refs) (by[r.kind || 'other'] = by[r.kind || 'other'] || []).push(r);
    const kinds = Object.keys(by).sort((a, b) => (Object.keys(KIND).indexOf(a) + 99 * (a in KIND ? 0 : 1)) - (Object.keys(KIND).indexOf(b) + 99 * (b in KIND ? 0 : 1)));
    wrap.appendChild(card('Reading list used by the lessons and tutorials', refs.length ? [h('p', { class: 'small muted', text: refs.length + ' documents are registered in this build. Lessons name the document and, where it is known, the chapter.' })].concat(kinds.map(k => h('div', { class: 'stack about-refs' }, h('h4', { class: 'legend', text: KIND[k] || 'Other' }),
      bullets(by[k].map(r => h('li', null, r.cite, r.free ? [' ', h('span', { class: 'chip good', text: 'Free to read' })] : null)), { plain: true })))) : [h('p', { class: 'small muted', text: 'No reading list is registered in this build.' })], 'about-reflist'));
    wrap.appendChild(card('Data and licences', [
      bullets([
        h('li', { text: 'No hospital, patient or vendor-confidential data is included anywhere in this program. Every number comes from this program’s own engine, from published documents cited here, or from physics that can be worked out and checked.' }),
        h('li', { text: 'No data supplied by a manufacturer is used. The beam models are matched to published papers and reports, and the beam notes say where such a report prints a manufacturer’s value.' }),
        h('li', { text: 'Attenuation and energy-absorption tables are the NIST tables (Hubbell and Seltzer, NIST Standard Reference Database 126); the engine’s copies are checked against the NIST pages by hash. NIST asserts copyright in its Standard Reference Data and reserves the right to charge for it, and permission to redistribute them has not been sought.' }),
        h('li', { text: 'The coherent (Rayleigh) and incoherent cross-sections per element in the engine are the NIST XCOM element tables (physics.nist.gov/cgi-bin/Xcom/xcom3_1), read on 14 December 2026 (the result page printed no version), one value for copper at 12.25 keV, and the tables of tin and beryllium on the kilovoltage page, read on 23 December 2026. The same NIST terms apply, and permission to redistribute them has not been sought.' }),
        h('li', { text: 'The original program code is licensed under the MIT licence and the teaching content under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). The fonts, third-party data and external graphics library have separate terms.' }),
        h('li', {}, 'Studio uses Babylon.js 9.40.0 from the Babylon.js team under the Apache 2.0 licence. The library is included in this page.',
          h('details', { id: 'studio-licence' }, h('summary', { text: 'Graphics library notices and licences' }),
            h('pre', { style: 'white-space:pre-wrap;overflow-wrap:anywhere;font:inherit', text: (document.getElementById('bl-studio-licence') || {}).textContent || 'See the licence files under lab/vendor/studio.' }))),
        h('li', { text: 'Fonts: Barlow Semi Condensed (Copyright 2017 The Barlow Project Authors), IBM Plex Sans (Copyright 2019 IBM Corp.) and IBM Plex Mono (Copyright 2017 IBM Corp.), all licensed under the SIL Open Font License 1.1. They are built into the page, so it looks the same offline and needs no network at all.' }),
        h('li', { text: 'Everything a trainee saves, including answers and progress, stays in the browser on the device. The program has no accounts and sends nothing anywhere.' })])], 'about-licences'));
  }

  // The Accessibility page. Every figure here was measured on 24 December 2026 on the rebuilt pages; nothing is stated that was not
  // measured. When the pages are measured again, AUDIT and ACCESS change together.
  const AUDIT = { date: '24 December 2026' };
  const ACCESS = [
    ['Keyboard: moving through a page', '46 pages at 1440 px wide', 'At each of the 3,049 places where the Tab key stopped, the focus could be seen and nothing lay over it. No part of a page held the focus and would not let it go. The link that skips the menu comes first on 45 of the 46; on the search page the focus starts in the search box. On Uncertainty and statistics the walk was ended after 100 of 147 stops.'],
    ['Keyboard: narrow windows', '46 pages at 375 px wide', 'Of 1,737 stops, 15 could not be seen: eight lay under a message at the foot of the window until it went away, five were column headings of one table that stands as cards there, and two were tools under the end of their toolbar.'],
    ['Keyboard: three walks', 'From Home to a laboratory through the menu at the side, through the search, and through the menu and the sheets of a narrow window', 'Over 125 steps the focus stayed on a part of the page that could be seen.'],
    ['Text contrast', '7,332 pieces of text at 1440 px wide, in the dark and in the light theme, and 5,472 at 375 px wide', 'None was below the limit of 4.5 to 1, or 3 to 1 for large text. 123 could not be read by the check at 1440 px, and 58 at 375 px. Text drawn inside a picture or a chart was not measured.'],
    ['Contrast of hint text', 'The grey text in 12 empty boxes on 10 pages, both themes', 'At least 6.3 to 1 in the dark theme and 5.0 to 1 in the light one.'],
    ['Page structure and names', '46 pages', 'Every page had one main heading and one main region. Every control, picture and chart had a name. No heading level was left out, no control named a part of the page that was not there, and no id was used twice. On four pages two parts of the page had the same name.'],
    ['Single-key shortcuts', 'The keys that act without Ctrl or Alt', 'They can be turned off in Display and access.'],
    ['Page changes', '46 pages', 'On 45, opening a page moved the focus to its heading and gave its name to a screen reader as an announcement. The search page keeps the focus in its box and is not announced.'],
    ['Narrow windows', '46 pages at 320 and at 720 px wide', 'No page was wider than the window, and no toolbar was cut off at its edge.'],
    ['Wider text spacing', '46 pages at 1440 and 375 px wide, then 89 pages in seven sizes and themes', 'With the spacing the standard asks for, the lowest 25 to 85 px of a picture or a chart fell out of its frame on six pages at 1440 px. Over the 89 pages, 24 boxes on 16 pages were cut or overlapped. This falls short of level AA.'],
    ['Size of targets', '46 pages at 1440 px wide', 'Of 3,391 buttons, links and handles, one was smaller than 24 px, with enough space around it.'],
    ['Motion', '46 pages with the reduced motion setting of the system on', 'Nothing moved by itself. Without the setting, four pages moved by themselves (Monte Carlo bench, Linac, Accelerator physics and Small fields); each has a Pause motion button.'],
    ['Forced colours (Windows contrast themes)', 'Four pages, dark and light', 'Text, borders, chosen states, the status lamp, the grip between two halves of a page and the focus stayed visible. The filled circle behind the step numbers on Home did not; the numbers did.']];
  const UNTESTED = ['A screen reader. No page has been listened to with one, and there has been no manual pass with NVDA, JAWS, VoiceOver, Narrator or TalkBack. The checks read what the browser hands to a screen reader, not what it says.',
    'Equations as MathML. Equations are written as text with raised and lowered characters, not as MathML, so how a screen reader speaks them is not known.',
    'Charts as sound. No chart can be played as sound, and none has been tested that way.',
    'Phones, tablets and touch. The narrow layouts were checked in a desktop browser window only.',
    'Browsers other than Microsoft Edge.',
    'The browser’s own zoom at 200% and 400%.',
    'Contrast inside pictures and charts, flashing content, instructions that depend on shape or position alone, and text that appears when a pointer rests on something.',
    'Whole tasks from start to end by keyboard: a quiz, a water tank scan, a 3D room, timed papers, written answers, assignments and tutorials. In release 3.0.2 six such tasks could be finished without a mouse; they were not walked through again.'];
  function pageAccess(wrap) {
    wrap.appendChild(card('The standard aimed at', [
      h('p', { id: 'about-access-aim', text: 'Beamline Lab aims at the Web Content Accessibility Guidelines (WCAG) version 2.2, level AA. It does not claim to meet that standard. The last check found where it falls short: wider text spacing, and in narrow windows some places where the focus cannot be seen. Much has not been tested.' }),
      h('p', { id: 'about-access-asof', text: 'The results on this page were measured on ' + AUDIT.date + ', after the pages had been rebuilt. When pages change, the checks have to be made again.' })], 'about-access-standard', 'prose pp-fit'));
    wrap.appendChild(card('What has been checked', [h('p', { class: 'small muted', text: 'A script opened each page in one browser (Microsoft Edge 159, with no window), measured it, and moved through it with real key presses.' }),
      table(['Check', 'What was looked at', 'What was found'], ACCESS, 'about-access-table', { caption: 'Access checks of ' + AUDIT.date, stack: true })], 'about-access-checked', 'flush'));
    wrap.appendChild(h('div', { class: 'pp-two' },
      card('What has not been tested', bullets(UNTESTED.map(t => h('li', { text: t })), { id: 'about-access-not' }), 'about-access-untested'),
      card('What you can change', [
        h('p', { class: 'pp-prose', text: 'The Display and access settings hold the theme, the size and spacing of text, contrast, motion and the single-key shortcuts. They are kept on this device.' }),
        h('div', { class: 'row' }, typeof BL.ui.display === 'function' ? BL.ui.button({ id: 'about-access-display', label: 'Open display and access', icon: 'display', onClick: (ev, b) => BL.ui.display(b) }) : null),
        h('p', { class: 'pp-prose' }, 'Press ', h('kbd', { text: '?' }), ' on any page for the keys that work there.')], 'about-access-settings')));
  }

  const STAGES = [['Stage 1: foundations', 'Radiation physics, dosimetry and radiation protection come first. They are the language of everything after.', ['physics', 'dosimetry', 'protection']],
    ['Stage 2: machines and beams', 'Treatment machines, photon and electron beams, and quality and safety, with the beam-lab simulators.', ['machines', 'beams', 'qa']],
    ['Stage 3: planning and delivery', 'Dose calculation, planning, delivery techniques and imaging.', ['planning', 'delivery', 'imaging']],
    ['Stage 4: specialities', 'Brachytherapy, kilovoltage, particles and MR-linacs, radiobiology and professional practice.', ['brachy', 'kv', 'particles', 'radbio', 'professional']]];
  function pageInstructors(wrap) {
    const areas = BL.AREAS || [], mods = BL.MODULES || [], name = k => { const a = areas.find(x => x[0] === k); return a ? a[1] : k; };
    wrap.appendChild(card('How to use the program in a training programme', [
      para('Beamline Lab works best as practice between supervised sessions: a trainee reads a module, runs the experiment it points to, answers questions on it, and brings what surprised them to the next supervision. It does not assess competence and it does not replace workplace-based assessment.'),
      para('<b>Suggested sequence.</b> The order below is one reasonable plan, not a requirement of any body. A programme should reorder it to match its rotations. The modules are read from this build.')], 'about-howto', 'prose pp-fit'));
    const placed = new Set();
    STAGES.forEach((s, i) => {
      const list = s[2].filter(k => areas.some(a => a[0] === k));
      list.forEach(k => placed.add(k));
      wrap.appendChild(card(s[0], [h('p', { class: 'small muted', text: s[1] }),
        list.map(k => { const ms = mods.filter(m => m.area === k); return h('div', null, h('div', { class: 'legend', text: name(k) + ' (' + ms.length + (ms.length === 1 ? ' module)' : ' modules)') }), ms.length ? h('ul', { class: 'small' }, ms.map(m => h('li', null, h('a', { href: '#module-' + m.id, text: m.title })))) : h('p', { class: 'small dim', text: 'No modules in this area in this build.' })); })], 'about-stage-' + (i + 1), 'about-stage'));
    });
    const rest = areas.filter(a => !placed.has(a[0]));
    if (rest.length) wrap.appendChild(card('Other areas', rest.map(a => h('div', null, h('div', { class: 'legend', text: a[1] }), h('ul', { class: 'small' }, mods.filter(m => m.area === a[0]).map(m => h('li', null, h('a', { href: '#module-' + m.id, text: m.title })))))), 'about-stage-other', 'about-stage'));
    wrap.appendChild(h('div', { class: 'pp-two' },
      card('Tutorials, assignments and examination practice', [
        bullets([
          h('li', null, h('b', { text: 'Tutorials ' }), 'are guided practicals on one simulator, 15 to 40 minutes each, with a numeric check or a model answer at each step. Use them as the first session on a new simulator. ', route('tutorials', 'Open the tutorials')),
          h('li', null, h('b', { text: 'Assignments ' }), 'send the trainee to a simulator, ask for readings, and end with a short written answer to compare with a model. Set one per module as the practical part of the week. ', route('assignments', 'Open the assignments')),
          h('li', null, h('b', { text: 'Examination practice ' }), 'is the question bank (multiple choice, short written and worked calculations), the drills and the challenges. Use it in the last months, and as spaced revision before. ', route('questions', 'Open the questions')),
          h('li', null, h('b', { text: 'Pathways. ' }), 'Each module page names the ACPSEM learning outcomes it covers and where it sits in the ABR and AAPM lists. The ', route('map', 'Curriculum map'), ' shows them side by side, so a programme can see which outcomes the program supports and which it does not.')])], 'about-map'),
      card('Setting work and collecting evidence', [
        h('ol', { class: 'about-list' },
          h('li', { text: 'Name the work: a module, a tutorial, an assignment or a set of questions, and the date.' }),
          h('li', { text: 'The trainee does it. The program keeps their record in the browser on that device.' }),
          h('li', null, 'On the date they open ', h('a', { href: '#about-progress', text: 'Progress file' }), ' and export the file, or print the summary, and hand it in by whatever route the programme uses.'),
          h('li', { text: 'The instructor opens the same page and uses “Look at a file” to read the summary without changing anything on their own device.' })),
        h('p', { class: 'small dim', text: 'The file is the trainee’s own record. It shows practice, it can be edited by hand, and its check value only catches accidental damage. Measured data that a trainee chose to keep on their device is left out of the file unless they tick the box for it on the export page. Treat it as a record of work done, not as an assessment result.' })], 'about-evidence')));
    wrap.appendChild(card('Overlaying a department’s own measured beam data', [
      para('The Beam models page can draw a department’s own measured curve over any beam model: paste depth doses or profiles as columns, or open a text file, and compare them with the model using the usual measures and a one-dimensional gamma. The data is read by the page itself and stays in the browser; nothing is uploaded. It is forgotten when the page is closed unless the option to keep it on the device is chosen. A department should still follow its own policy on where measured machine data may be shown.'),
      h('div', { class: 'row' }, route('beams', 'Open the Beam models page', 'btn small'))], 'about-overlay', 'prose'));
  }

  // the local calendar date (the trainee's own day, as the activity record keeps it), never the UTC one: a file saved in the evening
  // in Brisbane carries that day's date
  const stamp = d => (BL.activity && BL.activity.day ? BL.activity.day(d.getTime()) : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  const exportedDay = iso => { const t = Date.parse(iso); return isFinite(t) ? stamp(new Date(t)) : String(iso).slice(0, 10); };
  // By learning outcome: one row per outcome of a curriculum (BL.syllabus.byOutcome), on the page and as a CSV.
  const OUTCOME_NOTE = 'A self-kept record of practice on a teaching simulator. The mapping of modules to outcomes is this program’s own, and the record cannot show who did the work.';
  const OUTCOME_HEAD = ['Curriculum', 'Outcome', 'Outcome text', 'Modules that cover it', 'Lessons read to the end (count)', 'Lessons in those modules (count)', 'Questions attempted (count)', 'Questions secure (count)', 'Questions in those modules (count)', 'Practical questions secure (count)', 'Practical questions in those modules (count)', 'Latest activity (date, YYYY-MM-DD)'];
  const CUR_NAMES = { teap: 'ACPSEM TEAP', abr: 'ABR', aapm: 'AAPM' };
  const curLabel = k => { const c = (BL.CURRICULA || {})[k] || {}; return CUR_NAMES[k] || c.short || c.tab || c.title || k; };
  const modTitle = id => { const m = (BL.MODULES || []).find(x => x.id === id); return m && m.title ? String(m.title) : String(id); };
  const csvCell = v => { const t = v === undefined || v === null ? '' : String(v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const half = n => String(Math.round(n * 2) / 2);
  // The CSV text (UTF-8 with a byte order mark so a spreadsheet reads it as UTF-8): the plain first line, one header row, one row per outcome.
  function outcomeCsv(state, key) {
    const rows = BL.syllabus && BL.syllabus.byOutcome ? BL.syllabus.byOutcome(state, key) : [];
    const lines = [csvCell(OUTCOME_NOTE), OUTCOME_HEAD.map(csvCell).join(',')];
    for (const r of rows) lines.push([curLabel(key), r.id, r.text, r.modules.map(modTitle).join('; '), r.read, r.moduleCount, r.attempted, r.secure, r.total, half(r.practicalSecure), r.practicalTotal, r.last].map(csvCell).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
  // The "By learning outcome" section for a saved state: the plain first line, a curriculum chooser (the curricula of the state's pathway,
  // or all nine), the table and "Save as CSV". pre is the id prefix. A closed disclosure, so the page stays short.
  function outcomeBlock(state, pre) {
    const SY = BL.syllabus, keys = SY && SY.outcomeCurricula ? SY.outcomeCurricula(state) : [];
    if (!keys.length) return null;
    let key = keys[0];
    const sel = BL.ui.select({ id: pre + '-cur', label: 'Curriculum', items: keys.map(k => [k, curLabel(k)]), value: key });
    const box = h('div', { id: pre + '-table-box' });
    const draw = () => {
      BL.clear(box);
      const rows = SY.byOutcome(state, key);
      box.appendChild(BL.ui.table({ id: pre + '-table', dense: true, caption: 'Progress by learning outcome, ' + curLabel(key), columns: [{ label: 'Outcome', rowHeader: true }, { label: 'What it asks', wide: true }, { label: 'Modules', wide: true }, { label: 'Lessons read' }, { label: 'Questions attempted' }, { label: 'Secure' }, { label: 'Practical questions secure' }, { label: 'Latest activity' }],
        rows: rows.map(r => [r.id, r.text, r.modules.length ? r.modules.map(modTitle).join(', ') : 'No module yet', r.moduleCount ? r.read + ' / ' + r.moduleCount : '–', r.total ? r.attempted + ' / ' + r.total : '–', r.total ? r.secure + ' / ' + r.total : '–', r.practicalTotal ? half(r.practicalSecure) + ' / ' + r.practicalTotal : '–', r.last || '–']) }));
    };
    sel.onChange(v => { key = v; draw(); });
    const csv = BL.ui.button({ id: pre + '-csv', label: 'Save as CSV', onClick: () => {
      const name = 'beamline-lab-outcomes-' + key + '-' + stamp(new Date()) + '.csv';
      BL.save(name, outcomeCsv(state, key), 'text/csv;charset=utf-8').then(ok => { if (ok) BL.toast('CSV saved'); });
    } });
    draw();
    return BL.ui.disclosure('By learning outcome', h('div', { class: 'stack' }, h('p', { class: 'small', id: pre + '-note', text: OUTCOME_NOTE }),
      h('div', { class: 'row about-noprint' }, sel, csv), box), { id: pre });
  }

  // The progress page.
  function summaryNodes(sum, opts) {
    const o = opts || {}, q = sum.q;
    const pre = (o.id || 'about-sum') + '-t-', w = q.pathway ? ', whole bank' : '', own = ', ' + (o.pathway || 'your pathway');
    const out = [BL.ui.tiles([['read', 'Modules read to the end', sum.read + ' / ' + sum.nMod], ['lab', 'Experiments opened', sum.lab + ' / ' + sum.nMod],
      q.pathway ? ['qpa', 'Questions attempted' + own, q.pathway.attempted + ' / ' + q.pathway.total] : null, q.pathway ? ['qps', 'Questions secure' + own, q.pathway.secure + ' / ' + q.pathway.total] : null,
      ['qa', 'Questions attempted' + w, q.attempted + ' / ' + q.total], ['qs', 'Questions secure' + w, q.secure + ' / ' + q.total], ['as', 'Assignments done', sum.assignments.done + ' / ' + sum.assignments.total], ['wr', 'Written answers', q.written], ['st', 'Challenge stars', sum.levels.stars],
      sum.missions ? ['ms', 'Missions done', sum.missions.done] : null, sum.missions ? ['mt', 'Mission stars', sum.missions.stars] : null].filter(Boolean).map(t => tile(pre + t[0], t[1], t[2])), { dense: true })];
    const rows = sum.rows.filter(r => o.all || r.read || r.opened || r.lab || r.attempted || r.assigned);
    out.push(rows.length ? table(['Module', 'Read to the end', 'Experiment', 'Questions attempted', 'Secure', 'Assignments'], rows.map(r => [r.title, r.read ? 'Yes' : r.opened ? 'Opened' : '–', r.lab ? 'Yes' : '–', r.total ? r.attempted + ' / ' + r.total : '–', r.total ? r.secure + ' / ' + r.total : '–', r.nAssign ? r.assigned + ' / ' + r.nAssign : '–']), o.id || null, { caption: 'Progress by module' }) : h('p', { class: 'small muted', text: 'No module activity is recorded yet.' }));
    return out;
  }

  function pageProgress(wrap) {
    const status = h('div', { class: 'callout', id: 'about-progress-status', role: 'status', hidden: true });
    // land: the button that was pressed is gone with the box it stood in, so the focus goes to this line (it is not a place to Tab to).
    // It takes the focus before its text changes, so the live region says the result once and focusing it does not read it again.
    const say = (text, bad, land) => { status.hidden = false; status.className = 'callout' + (bad ? ' warn' : ''); if (land) { status.setAttribute('tabindex', '-1'); try { status.focus(); } catch (e) { /* the text is still said */ } } status.textContent = text; };
    const sheetBox = h('div'), exportBox = h('div'), previewBox = h('div'), eraseBox = h('div');
    let ownOn = false, nameOn = true;          // the two boxes of the export: own measured data, and the name

    function drawSheet() {
      BL.clear(sheetBox);
      const st = readAll(), sum = summarise(st || {});
      sheetBox.appendChild(card('Progress on this device', [
        h('p', { class: 'small muted', id: 'about-sheet-meta', text: stamp(new Date()) + ' · Beamline Lab progress summary · ' + versionText() }),
        summaryNodes(sum, { id: 'about-sheet-table' }), outcomeBlock(st || {}, 'about-lo'),
        h('div', { class: 'about-sign small' }, h('p', { id: 'about-sign', text: 'Name: ' + (nameOf(st) || '______________________________') + '    Date: ______________' }), h('p', { class: 'dim', text: 'A self-kept record of practice on a teaching simulator, not an assessment result.' })),
        h('div', { class: 'row about-noprint' }, BL.ui.button({ id: 'about-print', label: 'Print this summary', onClick: () => { try { window.print(); } catch (e) { say('Printing is not available here. Use the browser’s print command.', true); } } }))], 'about-sheet', 'about-sheet'));
    }
    function drawExport(includeOwn) {
      BL.clear(exportBox);
      ownOn = !!includeOwn;
      const st = readAll();
      if (BL.store.newer && BL.store.newer()) { exportBox.appendChild(h('div', { class: 'callout warn', id: 'about-export-newer' }, h('p', { class: 'small', text: 'The progress on this device was saved by a newer version of Beamline Lab, so export it from that version.' }))); return; }
      const own = ownDataIn(st), incl = !!includeOwn && own.length > 0;
      const nm = nameOf(st), nameIncl = !!nm && nameOn;
      const env = buildExport(st, null, { ownData: incl, name: nameIncl }), text = JSON.stringify(env, null, 1), n = Object.keys(env.state).filter(k => k !== '_v').length;
      let ownBox = null;
      if (own.length) {
        const cb = h('input', { type: 'checkbox', id: 'about-export-own' }); cb.checked = incl;
        cb.addEventListener('change', () => drawExport(cb.checked));
        ownBox = h('div', { class: 'callout stack', id: 'about-export-own-box' }, h('label', { class: 'check' }, cb, 'Include my own measured data in the file'),
          h('p', { class: 'small', text: 'You chose to keep this on this device: ' + own.map(o => o.label + ' (' + fmt.int(o.chars) + ' characters)').join('; ') + '. It is left out of the file unless you tick this box. Leave it unticked if the file goes to an instructor or anyone else.' }));
      }
      let nameBox = null;
      if (nm) {
        const nb = h('input', { type: 'checkbox', id: 'about-name-in-file' }); nb.checked = nameIncl;
        nb.addEventListener('change', () => { nameOn = nb.checked; drawExport(ownOn); });
        nameBox = h('div', { class: 'callout stack', id: 'about-export-name-box' }, h('label', { class: 'check' }, nb, 'Put my name in the file'),
          h('p', { class: 'small', text: 'The name or ID you typed goes into the file as you typed it, so whoever reads the file can see it. Leave it unticked to hand in a file with no name.' }));
      }
      let url = null, link = null;
      if (!BL.desktop) try { url = URL.createObjectURL(new Blob([text], { type: 'application/json' })); } catch (e) { url = null; }
      const area = h('textarea', { class: 'input about-text', id: 'about-export-text', rows: '6', readonly: true, hidden: true, 'aria-label': 'Progress file text' }); area.value = text;
      const fname = 'beamline-lab-progress-' + stamp(new Date()) + '.json';
      link = h('a', { class: 'btn primary', id: 'about-export-link', href: url || '#', download: fname, on: { click: ev => { ev.preventDefault(); BL.save(fname, text, 'application/json').then(ok => { if (ok) BL.toast('Progress file saved'); }); } } }, BL.ui.icon('download', { size: 16 }), 'Save progress file');
      exportBox.appendChild(h('div', { class: 'stack' }, h('p', { class: 'small muted', text: 'Your progress and settings (' + n + (n === 1 ? ' record' : ' records') + ', ' + fmt.int(text.length) + ' characters) in one JSON file that can be handed in or opened on another computer.' + (own.length && !incl ? ' Measured data you chose to keep on this device is not in it.' : '') + (nm && !nameIncl ? ' Your name is not in it.' : '') }), ownBox, nameBox,
        h('div', { class: 'row' }, link, h('button', { class: 'btn', type: 'button', id: 'about-export-copy', text: 'Copy to clipboard', on: { click: () => { BL.copy(text, 'Progress file copied'); } } }),
          h('button', { class: 'btn quiet', type: 'button', id: 'about-export-show', text: 'Show the text', on: { click: ev => { area.hidden = !area.hidden; ev.currentTarget.textContent = area.hidden ? 'Show the text' : 'Hide the text'; if (!area.hidden) area.select && area.select(); } } })), area,
        BL.desktop ? null : h('p', { class: 'small dim', text: 'If the download is blocked, copy the text, paste it into a text editor and save it with the ending .json.' })));
    }
    // reading a file, for "look at" and for "import"
    function readText(file, done) {
      try { const fr = new FileReader(); fr.onload = () => done(String(fr.result || '')); fr.onerror = () => done(''); fr.readAsText(file); } catch (e) { done(''); }
    }
    function drawImport() {
      BL.clear(previewBox);
      const file = h('input', { type: 'file', accept: '.json,application/json', id: 'about-import-file', class: 'input' });
      const paste = h('textarea', { class: 'input about-text', id: 'about-import-text', rows: '4', spellcheck: 'false', placeholder: 'Or paste the text of a progress file here', 'aria-label': 'Text of a progress file' });
      const out = h('div', { class: 'stack', id: 'about-import-out' });
      function handle(text, mode, from) {
        BL.clear(out);
        const r = parseProgress(text);
        if (!r.ok) { out.appendChild(h('div', { class: 'callout warn', id: 'about-import-error', role: 'alert' }, h('b', { text: 'This file was not accepted. ' }), r.msg, h('p', { class: 'small', text: 'Nothing on this device was changed.' }))); return; }
        const sum = summarise(r.state), env = r.env;
        out.appendChild(h('div', { class: 'stack', id: 'about-import-preview' }, h('h4', { text: mode === 'view' ? 'Contents of the file' : 'File accepted' }),
          h('p', { class: 'small muted', text: 'Exported ' + (typeof env.exported === 'string' ? exportedDay(env.exported) : 'on an unknown date') + ' by version ' + (env.version || 'unknown') + (env.build ? ', build ' + env.build : '') + '. ' + (r.empty ? 'The file holds no saved work.' : Object.keys(r.state).filter(k => k !== '_v').length + ' records.') }),
          h('p', { class: 'small', id: 'about-import-name', text: nameOf(r.state) ? 'Name in the file: ' + nameOf(r.state) : 'The file holds no name.' }),
          summaryNodes(sum, { id: 'about-import-table', pathway: 'pathway of the file' }), outcomeBlock(r.state, 'about-import-lo')));
        const ownIn = ownDataIn(r.state);
        if (ownIn.length) out.appendChild(h('div', { class: 'callout warn', id: 'about-import-own', role: 'note' }, h('p', { class: 'small', text: 'This file also holds measured data its owner chose to keep on their device: ' + ownIn.map(o => o.label).join('; ') + '. Importing it puts that data on this device.' })));
        if (mode === 'import') {
          const go = h('button', { class: 'btn danger', type: 'button', id: 'about-import-confirm', text: 'Replace progress on this device with this file' }), cancel = h('button', { class: 'btn quiet', type: 'button', id: 'about-import-cancel', text: 'Cancel' });
          const ask = h('div', { class: 'callout warn stack', id: 'about-import-ask' }, h('p', { class: 'small', text: 'Importing replaces everything saved on this device with the contents of this file, including any measured data you chose to keep here if the file does not carry it. Export first if you want to keep the present record.' }), h('div', { class: 'row' }, go, cancel));
          go.addEventListener('click', () => {
            if (!applyState(r.state)) {
              say(BL.store.newer() ? 'Open the newer version to import progress. Your existing work is unchanged.'
                : 'The import could not be saved. Keep the file, check available storage and try again. Your current work is still open.', true, true);
              return;
            }
            shellAgain(); nameIn.value = nameOf(readAll()); nameOn = true; BL.clear(out); drawSheet(); drawExport();
            if (BL.desktop) drawImport();
            say('Progress imported: ' + Object.keys(r.state).filter(k => k !== '_v').length + ' records now saved on this device.', false, true);
            if (!BL.desktop) BL.toast('Progress imported');
          });
          cancel.addEventListener('click', () => { BL.clear(out); say('Import cancelled. Nothing was changed.', false); const back = from && BL.$(from); if (back) try { back.focus(); } catch (e) { /* the text is still said */ } });
          out.appendChild(ask);
        }
      }
      const pick = (mode) => () => { const f = file.files && file.files[0]; if (!f) { say('Choose a file first.', true); return; } readText(f, t => handle(t, mode, mode === 'import' ? 'about-import-file-go' : 'about-look-file')); };
      if (BL.desktop) {
        const button = (id, text, click) => h('button', { class: 'btn', type: 'button', id: id, text: text, on: { click: click } });
        previewBox.appendChild(h('div', { class: 'stack' },
          BL.field('Progress file', file, 'about-import-file'),
          h('div', { class: 'row' }, button('about-look-file', 'Preview', pick('view')), button('about-import-file-go', 'Import file…', pick('import'))),
          h('p', { class: 'small dim', text: 'You can review the contents before confirming any changes.' }),
          h('details', { class: 'ds-record-detail', id: 'ds-import-paste' }, h('summary', { text: 'Use pasted text instead' }),
            h('div', { class: 'stack' }, paste, h('div', { class: 'row' },
              button('about-look-text', 'Preview text', () => handle(paste.value, 'view')),
              button('about-import-text-go', 'Import text…', () => handle(paste.value, 'import', 'about-import-text-go'))))), out));
        file.addEventListener('change', () => BL.clear(out));
        paste.addEventListener('input', () => BL.clear(out));
        return;
      }
      previewBox.appendChild(h('div', { class: 'stack' },
        BL.field('Progress file', file, 'about-import-file'), paste,
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', id: 'about-look-file', text: 'Look at a file', on: { click: pick('view') } }), h('button', { class: 'btn', type: 'button', id: 'about-import-file-go', text: 'Import the file…', on: { click: pick('import') } }),
          h('button', { class: 'btn quiet', type: 'button', id: 'about-look-text', text: 'Look at the pasted text', on: { click: () => handle(paste.value, 'view') } }), h('button', { class: 'btn quiet', type: 'button', id: 'about-import-text-go', text: 'Import the pasted text…', on: { click: () => handle(paste.value, 'import', 'about-import-text-go') } })),
        h('p', { class: 'small dim', text: '“Look at” shows what a file holds and changes nothing. “Import” shows the same and then asks you to confirm before it replaces anything.' }), out));
    }
    function drawErase() {
      BL.clear(eraseBox);
      const b = h('button', { class: 'btn danger', type: 'button', id: 'about-erase', text: 'Erase progress on this device' });
      b.addEventListener('click', () => {
        BL.clear(eraseBox);
        const yes = h('button', { class: 'btn danger', type: 'button', id: 'about-erase-confirm', text: 'Yes, erase everything on this device' }), no = h('button', { class: 'btn quiet', type: 'button', id: 'about-erase-cancel', text: 'Keep it' });
        yes.addEventListener('click', () => { BL.store.reset(); /* writes an empty state; the key is not removed, so another open window finds an empty state, not a missing one */ shellAgain(); nameIn.value = ''; nameOn = true; drawSheet(); drawExport(); drawErase(); say('Progress erased from this device.', false, true); BL.toast('Progress erased'); });
        no.addEventListener('click', () => { drawErase(); say('Nothing was erased.', false); const back = BL.$('about-erase'); if (back) try { back.focus(); } catch (e) { /* the text is still said */ } });
        eraseBox.appendChild(h('div', { class: 'callout warn stack', id: 'about-erase-ask' }, h('p', { class: 'small', text: 'This deletes every answer, assignment entry, setting and bit of progress saved in this ' + (BL.desktop ? 'Studio profile.' : 'browser.') + ' It cannot be undone. Export a progress file first if you may want it back.' }), h('div', { class: 'row' }, yes, no)));
        no.focus();   // the pressed button is gone: the focus goes to the safe choice, not to the body and not to the danger button
      });
      eraseBox.appendChild(h('div', { class: 'stack' }, h('p', { class: 'small muted', text: BL.desktop ? 'This removes the answers, assignments and settings in your Studio profile. Export a copy first if you want to keep them.' : 'Answers, assignment entries and settings are kept in this browser only. Erase them, for example, on a shared computer.' }), h('div', { class: 'row' }, b)));
    }
    // the optional name or ID: kept on this device, shown on the printed summary, and in a file only when its box is ticked
    const nameIn = h('input', { class: 'input', id: 'about-name', type: 'text', maxlength: String(NAME_MAX), autocomplete: 'off', spellcheck: 'false' });
    nameIn.value = nameOf(readAll());
    nameIn.addEventListener('input', () => {
      const was = nameOf(readAll()), nm = nameIn.value.trim().slice(0, NAME_MAX);
      BL.store.set('learner', nm ? { name: nm } : undefined);
      if (!was && nm) nameOn = true;                 // a new name starts ticked
      const sign = BL.$('about-sign'); if (sign) sign.textContent = 'Name: ' + (nm || '______________________________') + '    Date: ______________';
      drawExport(ownOn);
    });
    drawSheet(); drawExport(); drawImport(); drawErase();
    if (BL.desktop) {
      const details = (title, body, cls) => h('details', { class: 'ds-record-detail ' + (cls || '') }, h('summary', { text: title }), body);
      wrap.append(status,
        h('div', { class: 'pp-two ds-transfer about-noprint' }, card('Save a copy', [exportBox], 'about-export'), card('Open a file', [previewBox], 'about-import')),
        details('View or print your progress summary', sheetBox),
        details('Name or trainee ID', h('div', { class: 'stack' }, BL.field('Name or trainee ID (optional)', nameIn, 'about-name'),
          h('p', { class: 'small dim', text: 'This appears on printed summaries. You can exclude it when saving a file.' })), 'about-noprint'),
        details('Erase progress on this device', eraseBox, 'about-noprint'));
      return;
    }
    wrap.appendChild(card('Your name', [BL.field('Your name or trainee ID (optional)', nameIn, 'about-name'),
      h('p', { class: 'small dim', text: 'Kept on this device. It shows on the printed summary, and goes into a progress file while the box under Export is ticked; untick it to hand in a file with no name.' })], 'about-progress-name', 'about-noprint'));
    wrap.appendChild(status);
    wrap.appendChild(sheetBox);
    wrap.appendChild(h('div', { class: 'pp-two about-noprint' }, card('Export', [exportBox], 'about-export'), card('Import, or look at a file', [previewBox], 'about-import')));
    wrap.appendChild(card('Erase progress on this device', eraseBox, 'about-erase-card', 'about-noprint'));
  }

  // ---------------------------------------------------------------------------------------------------------------
  const BUILDERS = { about: pageAbout, validation: pageValidation, limits: pageLimits, sources: pageSources, instructors: pageInstructors, progress: pageProgress, access: pageAccess };
  const TITLES = { about: ['About', 'What Beamline Lab is, and what it is not', ''],
    validation: ['Validation', 'Validation report', 'What the Monte Carlo engine has been checked against, with the result and the verdict for each check, and three of the checks you can run here.'],
    limits: ['Limits', 'What the simulator does not do', 'The approximations behind the numbers, so that you know when to trust them and when not to.'],
    sources: ['Sources', 'Sources and licences', 'The documents the syllabus follows, the data the engine uses, and what may and may not be in the program.'],
    instructors: ['For instructors', 'Using Beamline Lab in a training programme', 'A suggested sequence, how the parts map to the pathways, and how to set work and collect evidence.'],
    progress: ['Progress file', 'Your progress file', 'Your progress lives in this browser on this device. A progress file lets you hand it in, keep a copy, or move to another computer. You can also print a summary, or erase it.'],
    access: ['Accessibility', 'Accessibility', 'The standard this program aims at, what has been checked so far, what was found, and what has not been tested.'] };

  BL.views.about = {
    enter(root, arg) {
      BL.addStyle('about', CSS);
      if (BL.desktop && arg === 'progress') {
        const flow = h('div', { class: 'pp-flow' });
        root.appendChild(h('div', { class: 'ds-page ds-progress', id: 'about-page', 'data-page': 'progress' },
          h('header', { class: 'ds-heading about-noprint' }, h('h1', { text: 'Your progress' }), BL.desktop.link('About Beamline Lab','about')),
          h('p', { class: 'ds-intro about-noprint', text: 'Studio keeps your work in your Windows profile. Save a copy to move it to another computer or bring in a file from an earlier edition.' }), flow));
        pageProgress(flow);
        return;
      }
      const key = BUILDERS[arg] ? arg : 'about';
      const page = BL.ui.page({ id: 'about-page', section: 'about', title: 'About and validation', purpose: 'What the program is for, what its numbers have been checked against, where they stop being right, and the file that holds your progress.',
        tabs: { id: 'about-tab', label: 'About and validation', items: PAGES.map(p => [p[0], p[1]]), value: key, hash: v => (v === 'about' ? 'about' : 'about-' + v), onChange: v => { draw(v); BL.ui.announce(TITLES[v][1]); } } });
      page.tabs.classList.add('about-tabs');
      root.appendChild(page.root);
      function draw(k) {
        stopLive();
        page.root.setAttribute('data-page', k);
        BL.clear(page.panel);
        const flow = h('div', { class: 'pp-flow' });
        page.panel.appendChild(flow);
        // each part opens with its own title and one or two sentences, a level below the section's name; the title of the first part heads its first card
        if (TITLES[k][2]) flow.appendChild(h('div', { class: 'about-lede' }, h('h2', { id: 'about-part-title', text: TITLES[k][1] }), h('p', { text: BL.desktop && k === 'progress' ? 'Studio keeps your work in your Windows profile. Save a copy before importing another file.' : TITLES[k][2] })));
        BUILDERS[k](flow);
      }
      draw(key);
      if (arg && !BUILDERS[arg]) BL.unknownArg('about', arg, 'part');
    },
    leave() { stopLive(); },
  };
  BL.addSection('ref', 'about', 'About and validation', 20);
  BL.about = { outcomeCsv: outcomeCsv, nameOf: nameOf, ownDataIn: ownDataIn, withoutOwnData: withoutOwnData, checks: CHECKS, report: reportRows, runSync: runSync, summarise: summarise, parseProgress: parseProgress, buildExport: buildExport, applyState: applyState, shellAgain: shellAgain, readAll: readAll, pages: PAGES.map(p => p[0]), KEY: KEY };
})();
