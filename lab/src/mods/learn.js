/* Beamline Lab, Learn area: the tutorial list and runner (#tutorials, #tutorial-<id>), the reading library and reading
 * plan (#library, #library-plan-<area>), and the curriculum map (#map, #map-teap, #map-abr, #map-aapm).
 * Data it reads: BL.TUTORIALS, BL.MODULES, BL.REFS, BL.AREAS, BL.CURRICULA and BL.CURRICULA_PLAN (src/content/00_curricula.js).
 * Saved state: BL.store 'tutorials' = { <id>: { step, max, done, a: { 'step.ask': { v, ok, n, shown, text, sf, mk, mt } } }, _back: { id, step }, _f: filters }.
 * Pure helpers for tests are on BL.learn. Three tutorials written for this file sit at the end. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // ---------- small helpers ----------
  const LEVELS = { 1: 'Introductory', 2: 'Intermediate', 3: 'Advanced' };
  const KINDS = [['text', 'Texts'], ['protocol', 'Protocols and codes of practice'], ['report', 'Reports'], ['paper', 'Papers'], ['curriculum', 'Curricula']];
  const areaName = k => { const a = (BL.AREAS || []).find(x => x[0] === k); return a ? a[1] : (k || 'Other'); };
  // A typed number: accepts a decimal comma, the typographic minus, spaces, and a unit after the number ("1,5 cm", "66 %").
  function parseNum(s) {
    if (typeof s === 'number') return s;
    const t = String(s === undefined || s === null ? '' : s).replace(/−/g, '-').replace(/ /g, ' ').trim();
    const m = t.match(/^([-+]?(?:\d+[.,]?\d*|[.,]\d+)(?:[eE][-+]?\d+)?)\s*([^\d\s.,+-].*)?$/);
    return m ? parseFloat(m[1].replace(',', '.')) : NaN;
  }
  // Numeric check of one question: tol is absolute (as in DEV.md); without tol, 2% of the answer.
  function check(ask, raw) {
    const v = parseNum(raw), ans = Number(ask.ans);
    if (!isFinite(v)) return { ok: false, bad: true, value: NaN };
    const tol = isFinite(ask.tol) ? Math.abs(ask.tol) : (ans ? Math.abs(ans) * 0.02 : 0.01);
    return { ok: Math.abs(v - ans) <= tol + 1e-9 * Math.max(1, Math.abs(ans), tol), bad: false, value: v, tol: tol };
  }
  const asksOf = s => (s && s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
  const isNumeric = a => a && a.ans !== undefined && a.ans !== null && isFinite(Number(a.ans));
  const stepsOf = t => (t && Array.isArray(t.steps) ? t.steps : []);
  const save = r => BL.store.set('tutorials', r);
  function rec() {
    let r = BL.store.get('tutorials', null);
    if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
    if (!r._f || typeof r._f !== 'object') r._f = {};
    if (BL.store.get('tutorials', null) !== r) save(r);
    return r;
  }
  const tstate = (r, id) => { const x = r[id] || (r[id] = { step: 0, max: 0, done: false, a: {} }); if (!x.a) x.a = {}; return x; };
  const tutById = id => (BL.TUTORIALS || []).find(t => t.id === id);
  // A question is answered when a number was right, or when the trainee compared a written answer with the model answer and marked it
  // themselves as covered or partly (BL.syllabus.askCredit holds the rule, which the module figure uses too). To open the model answer
  // with "Compare with the model answer" the trainee's own answer must hold at least 12 letters or digits (WRITTEN_MIN), so one
  // character per question does not work a tutorial through; "Show the model answer without answering" opens it too, and a mark
  // given after that counts at most as partly. The mark is the trainee's own and is not checked. Looking at the expected number is
  // not an answer, and a wrong number is not progress. (A tutorial recorded as finished stays finished, with whatever it holds;
  // nothing is taken back: see workedThrough. In an unfinished one an unmarked written answer no longer counts.)
  const WRITTEN_MIN = 12;
  const written = e => (String((e && e.text) || '').match(/[\p{L}\p{N}]/gu) || []).length >= WRITTEN_MIN;
  const credit = (q, e) => (BL.syllabus && BL.syllabus.askCredit ? BL.syllabus.askCredit(q, e) : (isNumeric(q) ? (e && e.ok === true ? 1 : 0) : 0));
  const answered = (q, e) => !!e && credit(q, e) >= 0.5;
  const MARK_WORDS = { 2: 'covered', 1: 'partly', 0: 'missed' };
  const HINT_WRITTEN = 'Write your answer, then compare it with the model answer and mark it yourself; the mark is not checked.';
  const GATE_TEXT = 'Write a few words of your own first (at least 12 letters or digits), then compare. Or show the model answer without answering: a mark then counts at most as partly.';
  // is a step finished: every question of it answered
  function stepDone(t, st, k) {
    const s = stepsOf(t)[k], a = st.a || {};
    return asksOf(s).every((q, i) => answered(q, a[k + '.' + i]));
  }
  const refLine = r => {
    const e = BL.REFS[r[0]];
    return { key: r[0], where: r[1] || '', entry: e || null };
  };
  const refNode = (r, tag) => {
    const x = refLine(r);
    return h(tag || 'li', { 'data-ref': x.key }, x.entry ? [h('span', { text: x.entry.cite }), x.entry.free ? [' ', h('span', { class: 'chip good', text: 'Free from the publisher' })] : null, x.entry.checked !== true ? [' ', h('span', { class: 'chip warn', text: 'Citation not checked' })] : null]
      : [h('span', { class: 'chip bad', text: 'Unknown reference' }), ' ', h('code', { text: x.key })],
      x.where ? h('div', { class: 'small muted', text: 'Where: ' + x.where }) : null);
  };

  BL.addStyle('learn', `
    .tut-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 10px; }
    .tut-grid > [hidden], .lib-list > [hidden] { display: none !important; }
    .tut-card { padding: 12px 14px; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
    .tut-card h3 { font-size: var(--t-m); line-height: 1.3; }
    .tut-card p { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: var(--t-s); }
    .tut-card .foot .chip { white-space: normal; text-align: center; }
    .tut-bar { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: flex-end; padding: 0 0 var(--sp-3); border-bottom: 1px solid var(--line); min-width: 0; }
    .tut-bar > * { min-width: 0; max-width: 100%; }
    .tut-bar .ui-field, .tut-bar .field { min-width: min(100%, 150px); flex: 1 1 150px; max-width: 240px; }
    .tut-bar .ui-segf { flex: 0 1 auto; max-width: 100%; }
    .tut-bar .tut-grow { flex: 2 1 220px; max-width: 380px; }
    .tut-bar .ui-togglef { flex: none; padding-bottom: 4px; }
    .grp { display: flex; flex-direction: column; min-width: 0; border-top: 1px solid var(--line); }
    .grp-h { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 6px 4px; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; border-radius: var(--r-s); }
    .grp-h:hover { background: var(--well); }
    .grp-h .ui-icon { flex: none; transition: transform var(--t-fast) var(--ease); }
    .grp-h[aria-expanded="true"] .ui-icon { transform: rotate(90deg); }
    .grp-t { font-family: var(--font-d); font-weight: 600; font-size: var(--t-l); min-width: 0; overflow-wrap: anywhere; }
    .grp-n { margin-left: auto; font-size: var(--t-s); color: var(--ink-3); text-align: right; }
    .grp-b { display: flex; flex-direction: column; gap: var(--sp-3); padding: 4px 0 var(--sp-4); min-width: 0; }
    .grp-b[hidden] { display: none; }
    .grp-more { align-self: flex-start; }
    .tut-body sub, .tut-body sup, .lib-list sub, .lib-list sup, .map-lo sub, .map-lo sup { font-size: max(var(--t-xs), .8em); line-height: 0; }
    .tut-count { color: var(--ink-3); font-size: var(--t-s); }
    .tut-card .tut-meta { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: var(--t-s); color: var(--ink-3); }
    .tut-rail { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; margin: 0 0 var(--sp-4); list-style: none; }
    .tut-rail button { min-width: 36px; min-height: 36px; border-radius: 18px; border: 1px solid var(--line-2); background: var(--surface); font-family: var(--font-m); cursor: pointer; color: var(--ink); transition: background-color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease); }
    .tut-rail button:hover { border-color: var(--accent); }
    .tut-rail button[aria-current="step"] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
    .tut-rail button.done { border-color: var(--good); background: var(--good-bg); color: var(--good); }
    .tut-rail button.done[aria-current="step"] { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
    .rd-body .tut-step > h3 { margin-top: .2em; }
    .tut-ask { margin-top: var(--sp-5); padding: var(--sp-4) 0 0; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: none; box-shadow: none; display: flex; flex-direction: column; gap: var(--sp-3); font-size: var(--t-m); line-height: 1.5; }
    .tut-ask .q-stem { font-size: var(--t-l); }
    .tut-ask .input-unit { max-width: 240px; }
    .tut-why { border-top: 1px solid var(--line); padding-top: var(--sp-3); font-size: var(--t-m); }
    .tut-err { color: var(--bad); margin: 0; }
    .tut-compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-3); }
    .tut-cmp-col { min-width: 0; background: var(--well); border-radius: var(--r-s); padding: 10px 12px; font-size: var(--t-m); overflow-wrap: anywhere; }
    .tut-cmp-col .legend { margin-bottom: 4px; }
    .tut-mine { white-space: pre-wrap; margin: 0; }
    @media (max-width: 767px) { .tut-compare { grid-template-columns: minmax(0, 1fr); } }
    .tut-ask input[aria-invalid="true"] { border-color: var(--bad); }
    .tut-model { background: var(--well); border-radius: var(--r-s); padding: 10px 12px; font-size: var(--t-m); }
    .tut-text { width: 100%; min-height: 96px; font: inherit; padding: 8px 10px; border: 1px solid var(--line-2); border-radius: var(--r-s); background: var(--surface); color: var(--ink); }
    .tut-nav { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: var(--sp-5); padding-top: var(--sp-4); border-top: 1px solid var(--line); }
    .tut-nav .btn { white-space: normal; height: auto; text-align: center; }
    @media (max-width: 560px) { .tut-nav .btn.primary { flex: 1 1 100%; } .tut-nav #tut-prev { flex: 1 1 auto; } }
    .tut-side { display: flex; flex-direction: column; gap: 10px; }
    .tut-side ol { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 2px; counter-reset: ts; }
    .tut-side li button { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 6px; width: 100%; text-align: left; padding: 5px 6px; border: 0; background: none; border-radius: var(--r-xs); color: var(--ink-2); font: inherit; font-size: var(--t-s); cursor: pointer; }
    .tut-side li button:hover { background: var(--well); color: var(--ink); }
    .tut-side li button[aria-current="step"] { color: var(--ink); font-weight: 600; background: var(--tint); }
    .tut-side li button .n { font-family: var(--font-m); color: var(--ink-3); } .tut-side li button.done .n { color: var(--good); }
    .learn-back { position: fixed; left: 12px; bottom: 12px; z-index: 40; display: flex; align-items: center; gap: 6px; max-width: calc(100vw - 24px); padding: 6px 8px 6px 14px; background: var(--ink); color: var(--bg); border-radius: 22px; box-shadow: var(--e2); }
    .learn-back[hidden] { display: none; }
    .learn-back a { color: var(--bg); font-family: var(--font-d); font-weight: 600; text-decoration: underline; min-height: 32px; display: inline-flex; align-items: center; }
    .learn-back button { border: 0; background: transparent; color: var(--bg); min-width: 32px; min-height: 32px; cursor: pointer; font-size: calc(18px * var(--ts)); line-height: 1; }
    body.learn-bar-on #view { padding-bottom: 72px; }
    .lib-list { list-style: none; padding: 0; margin: 0; }
    .lib-entry { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; border-top: 1px solid var(--line); min-width: 0; overflow-wrap: anywhere; }
    .lib-list > li:first-child > .lib-entry, .lib-list > .lib-entry:first-child { border-top: 0; padding-top: 0; }
    .lib-entry .lib-cite { font-size: var(--t-m); line-height: 1.5; max-width: 90ch; }
    .lib-entry .lib-badges { display: flex; flex-wrap: wrap; gap: 6px; }
    .lib-entry .chip, .lib-entry .lib-badges .chip { white-space: normal; text-align: left; text-transform: none; letter-spacing: .01em; }
    .lib-cb > summary { cursor: pointer; font-size: var(--t-s); color: var(--ink-2); min-height: 28px; display: flex; align-items: center; }
    .lib-cb[open] > summary { color: var(--ink); }
    .lib-cited { list-style: none; padding: 0; margin: 4px 0 0; display: flex; flex-direction: column; gap: 3px; font-size: var(--t-s); } .lib-cited li + li { margin-top: 0; }
    .lib-num { flex: none; }
    .lib-plan-row { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px; align-items: start; }
    .map-area { padding: 0; }
    .map-area > header { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 14px; align-items: center; padding: 12px 16px; cursor: pointer; }
    .map-area > header h3 { font-size: var(--t-l); }
    .map-area > header .map-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: flex-end; }
    .map-area > header .bar { grid-column: 1 / -1; }
    .map-area > .map-body { padding: 0 16px 14px; border-top: 1px solid var(--line); }
    .map-area h4 { margin-top: 12px; font-size: var(--t-m); }
    .map-lo { display: grid; grid-template-columns: 72px minmax(0, 1fr) minmax(0, 0.9fr); gap: 4px 14px; padding: 9px 0; border-top: 1px solid var(--line); align-items: start; font-size: var(--t-m); }
    .map-lo[hidden] { display: none; }
    .map-lo > * { min-width: 0; overflow-wrap: anywhere; }
    .map-lo .id { font-family: var(--font-m); font-size: calc(12.5px * var(--ts)); color: var(--ink-2); word-break: break-all; }
    .map-lo .mods { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-width: 0; }
    .map-lo .chip, .map-area .chip { white-space: normal; text-align: left; }
    .map-body, .map-area, .map-area > header > * { min-width: 0; }
    .map-chip { display: inline-flex; align-items: center; min-height: 24px; max-width: 100%; padding: 2px 9px; border-radius: 12px; border: 1px solid var(--line-2); font-size: calc(12.5px * var(--ts)); line-height: 1.3; text-decoration: none; color: var(--accent); background: var(--surface); white-space: normal; overflow-wrap: anywhere; }
    a.map-chip:hover { border-color: var(--accent); background: var(--tint); }
    .map-chip.plan { color: var(--ink-3); border-style: dashed; }
    .map-els { grid-column: 2 / -1; font-size: calc(13.5px * var(--ts)); color: var(--ink-2); }
    .map-g { grid-column: 1 / -1; font-family: var(--font-d); font-size: var(--t-xs); letter-spacing: .06em; text-transform: uppercase; color: var(--ink-3); padding-top: 8px; }
    @media (max-width: 640px) { .map-lo { grid-template-columns: 64px minmax(0, 1fr); } .map-lo .mods { grid-column: 1 / -1; } .tut-ask .input-unit { max-width: 100%; } .map-area > header { grid-template-columns: minmax(0, 1fr); } .map-area > header .map-chips { justify-content: flex-start; } }
    #map-uncovered .chip, #map-unmapped .chip, .map-exams .chip { white-space: normal; text-align: left; }
    #map-uncovered li, #map-unmapped li { overflow-wrap: anywhere; }
    /* the tutorial runner: progress, a step that slides in from the side it came from, the completion card */
    .tut-progress { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 12px; margin: 0 0 var(--sp-3); font-size: var(--t-s); color: var(--ink-2); }
    .tut-progress .bar { grid-column: 1 / -1; height: 6px; border-radius: 3px; }
    .tut-progress .bar > i { border-radius: 3px; transition: width .35s var(--ease); }
    .tut-progress b { font-family: var(--font-d); font-weight: 600; letter-spacing: .02em; color: var(--ink); }
    .tut-progress .tut-left { font-family: var(--font-m); font-size: calc(12.5px * var(--ts)); color: var(--ink-3); white-space: nowrap; }
    .tut-enter-next { animation: tut-in-next .26s var(--ease) both; } .tut-enter-prev { animation: tut-in-prev .26s var(--ease) both; }
    @keyframes tut-in-next { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: none; } }
    @keyframes tut-in-prev { from { opacity: 0; transform: translateX(-18px); } to { opacity: 1; transform: none; } }
    .tut-done { display: flex; flex-direction: column; gap: var(--sp-4); padding: var(--sp-4) 0 0; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: none; box-shadow: none; }
    .tut-card { padding: 12px 0 !important; }
    #tut-page .rd-grid { grid-template-columns: minmax(0, 72ch); }
    @media (max-width: 560px) { .tut-bar .tut-grow { max-width: none; } }
    .tut-done-head { display: flex; align-items: center; gap: 14px; }
    .tut-done-mark { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; background: var(--good-bg); color: var(--good); }
    .tut-done-head h3 { margin: 0; font-size: calc(22px * var(--ts)); }
    .tut-done-stats { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: var(--t-s); color: var(--ink-2); }
    .tut-done-stats b { font-family: var(--font-m); font-weight: 500; color: var(--ink); }
    .tut-next { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 8px; }
    .tut-next-i { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 2px 10px; align-items: start; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--r-s); background: var(--surface-2); color: var(--ink); text-decoration: none; text-align: left; font: inherit; cursor: pointer; transition: border-color var(--t-fast) var(--ease); }
    .tut-next-i:hover, .tut-next-i:focus-visible { border-color: var(--accent); color: var(--ink); }
    .tut-next-i .ic { grid-row: 1 / 3; display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--r-s); background: var(--tint); color: var(--accent); }
    .tut-next-i b { font-family: var(--font-d); font-size: calc(15px * var(--ts)); letter-spacing: .02em; line-height: 1.25; } .tut-next-i .small { grid-column: 2; color: var(--ink-3); }
  `);

  // ================= the return bar: shown on every page except the tutorial it points to =================
  let bar = null;
  function ensureBar() {
    if (bar || typeof document === 'undefined' || !document.body) return bar;
    bar = h('div', { class: 'learn-back', id: 'learn-back', role: 'region', 'aria-label': 'Return to your tutorial', hidden: true },
      h('a', { id: 'learn-back-go', href: '#tutorials' }),
      h('button', { type: 'button', id: 'learn-back-x', 'aria-label': 'Dismiss', title: 'Dismiss', text: '×', on: { click: () => { const r = rec(); delete r._back; save(r); refreshBar(); } } }));
    document.body.appendChild(bar);
    return bar;
  }
  function refreshBar() {
    const r = rec(), b = r._back, t = b && tutById(b.id), here = (location.hash || '').replace(/^#/, '');
    const show = !!(b && t && here !== 'tutorial-' + b.id);
    const el = ensureBar();
    if (!el) return;
    el.hidden = !show;
    try { document.body.classList.toggle('learn-bar-on', show); } catch (e) { /* not fatal */ }
    if (show) {
      const link = el.firstChild, n = stepsOf(t).length;
      link.setAttribute('href', '#tutorial-' + b.id);
      link.title = t.title;
      link.textContent = 'Back to the tutorial: step ' + (Math.min(b.step, Math.max(0, n - 1)) + 1) + ' of ' + n;
    }
  }
  window.addEventListener('hashchange', () => { try { refreshBar(); } catch (e) { console.error(e); } });
  setTimeout(() => { try { refreshBar(); } catch (e) { /* the page may not be ready */ } }, 0);

  // ================= A. tutorials =================
  BL.addSection('learn', 'tutorials', 'Tutorials', 20);
  BL.alias('tutorial', 'tutorials');
  // missions of the tutorial pages: they count whatever page the trainee is on (auto)
  if (BL.addMission) {
    BL.addMission({ id: 'tutorials-first', section: 'tutorials', title: 'Finish your first tutorial', level: 1, auto: true, goal: 'Work through any guided tutorial to its take-away page.',
      learn: 'A tutorial is a measurement done with a plan: set up, read, check, explain. That habit is what an examiner looks for in a practical.' });
    BL.addMission({ id: 'tutorials-three', section: 'tutorials', title: 'Finish three tutorials', level: 2, auto: true, goal: 'Three guided tutorials, in any areas, each to its take-away page.',
      learn: 'Each simulator trains a different instinct; three practicals in, the same physics starts to show from different sides.' });
    BL.addMission({ id: 'tutorials-clean', section: 'tutorials', title: 'A clean sheet', level: 3, auto: true, goal: 'Finish a tutorial that has at least two numeric questions with every number right.',
      stars: ['Every number right', 'Each within two tries', 'Every one right first time'],
      learn: 'Reading a simulator to its stated tolerance is the same skill as reading an instrument: set up with care, then read once.' });
  }
  const mission = (fn, id, a, b) => { try { if (BL.missions && BL.missions[fn]) BL.missions[fn](id, a, b); } catch (e) { /* missions are optional */ } };
  const markActive = k => { try { if (BL.activity) BL.activity.mark(k); } catch (e) { /* the streak is a convenience */ } };

  const PG = () => BL.pg;
  const ic = (n, s) => BL.ui.icon(n, { size: s || 16 });
  const barOf = f => PG().bar(f);
  const eyebrowOf = (...kids) => h('div', { class: 'wb-eyebrow legend' }, ...kids);

  BL.views.tutorials = {
    enter(root) {
      const r = rec(), f = r._f, wrap = h('div', { class: 'wrap pg' });
      root.appendChild(wrap);
      const all = (BL.TUTORIALS || []).slice();
      wrap.appendChild(PG().head({ eyebrow: 'Tutorials', title: 'Guided practicals', lead: 'One measurement or calculation on a simulator at a time, step by step. Your progress is saved on this device.' }));
      const byRole = !!BL.role() && !BL.showAll();       // the pathway filters the list unless the trainee asks for every tutorial
      const tiles = BL.ui.tiles([], { id: 'tut-tiles', dense: true });
      wrap.appendChild(tiles);
      const strip = BL.ui.missionStrip ? BL.ui.missionStrip('tutorials') : null;
      const area = BL.ui.select({ id: 'tut-f-area', label: 'Area', items: [['', 'All areas']].concat((BL.AREAS || []).map(a => [a[0], a[1]])), value: f.area || '' });
      const level = BL.ui.select({ id: 'tut-f-level', label: 'Level', items: [['', 'All levels']].concat([1, 2, 3].map(l => [String(l), LEVELS[l]])), value: f.level || '' });
      const q = h('input', { class: 'input', id: 'tut-search', type: 'search', placeholder: 'Search titles and summaries', autocomplete: 'off', 'aria-label': 'Search tutorials' });
      q.value = f.q || '';
      const nd = BL.ui.toggle({ id: 'tut-f-notdone', label: 'Not done yet', check: true, value: !!f.notdone });
      const ar = byRole ? BL.ui.toggle({ id: 'tut-f-allroles', label: 'Show tutorials for every pathway', check: true, value: !!f.allroles }) : null;
      const openMap = Object.assign({}, f.open || {});
      const expAll = BL.ui.button({ id: 'tut-expand', label: 'Open all groups', size: 'small', kind: 'quiet', onClick: () => { const on = expAll.getAttribute('data-on') !== '1'; for (const k of groupKeys) openMap[k] = on; draw(); } });
      // search stays in view; the other filters are one click away (open while one is in use)
      const filt = BL.ui.disclosure('Filters', h('div', { class: 'tut-bar' }, area, level, nd, ar), { id: 'tut-filters', open: !!(f.area || f.level || f.notdone || f.allroles) });
      wrap.appendChild(h('div', { class: 'tut-bar' }, h('div', { class: 'tut-grow' }, BL.field('Search', q, 'tut-search')), expAll));
      wrap.appendChild(filt);
      const list = h('div', { class: 'stack', style: 'gap:0' }), count = h('p', { class: 'tut-count', id: 'tut-count', 'aria-live': 'polite' });
      let groupKeys = [];
      wrap.appendChild(count); wrap.appendChild(list); if (strip) wrap.appendChild(strip);
      function persist(want) { const st = rec(); st._f = Object.assign({}, want, { open: openMap }); save(st); }
      function draw() {
        const st = rec(), want = { area: area.value, level: level.value, q: q.value.trim().toLowerCase(), notdone: !!nd.value, allroles: ar ? !!ar.value : false };
        persist(want);
        BL.clear(list);
        const serves = t => !byRole || want.allroles || (BL.syllabus && BL.syllabus.tutorialServes ? BL.syllabus.tutorialServes(t) : BL.serves(t));
        const pool = all.filter(serves), keep = pool.filter(t => (!want.area || t.area === want.area) && (!want.level || String(t.level) === want.level) &&
          (!want.q || (t.title + ' ' + (t.summary || '')).toLowerCase().indexOf(want.q) >= 0) && (!want.notdone || !(st[t.id] && st[t.id].done)));
        const nDone = pool.filter(t => st[t.id] && st[t.id].done).length, nStart = pool.filter(t => st[t.id] && !st[t.id].done && (st[t.id].max || 0) > 0).length;
        const mins = pool.filter(t => !(st[t.id] && st[t.id].done)).reduce((a, t) => a + (t.minutes || 0), 0);
        BL.clear(tiles); tiles.hidden = !(nDone || nStart);
        [BL.ui.tile({ id: 'tut-t-done', label: 'Completed', value: nDone + ' / ' + pool.length }), BL.ui.tile({ id: 'tut-t-started', label: 'Started', value: String(nStart) }), BL.ui.tile({ id: 'tut-t-mins', label: 'Left to do', value: mins ? Math.round(mins / 6) / 10 : 0, unit: 'hours' })].forEach(x => tiles.appendChild(x));
        count.textContent = keep.length + ' of ' + pool.length + ' tutorials' + (pool.length < all.length ? ' for your pathway (' + (all.length - pool.length) + ' for other pathways hidden)' : '');
        groupKeys = [];
        if (!keep.length) { list.appendChild(BL.ui.callout('note', h('p', { text: pool.length ? 'No tutorial matches these filters.' : all.length ? 'No tutorial is written for your pathway yet. Tick the box above to see the tutorials for the other pathways.' : 'No tutorials have been added yet.' }), { id: 'tut-empty' })); return; }
        const order = (BL.AREAS || []).map(a => a[0]), groups = {}, filtering = !!(want.q || want.area || want.level || want.notdone);
        for (const t of keep) (groups[t.area || ''] = groups[t.area || ''] || []).push(t);
        const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
        const FIRST = filtering ? 12 : 6;
        for (const k of keys) {
          groupKeys.push(k || 'other');
          const items = groups[k].sort((a, b) => (a.level || 1) - (b.level || 1) || String(a.title).localeCompare(String(b.title)));
          const grid = h('div', { class: 'tut-grid' });
          let nd2 = 0;
          items.forEach((t, i) => {
            const s = st[t.id] || {}, n = stepsOf(t).length, p = s.done ? 1 : n ? Math.min(1, (s.max || 0) / n) : 0;
            if (s.done) nd2++;
            grid.appendChild(h('a', { class: 'card module tut-card', href: '#tutorial-' + t.id, id: 'tut-' + t.id, hidden: i >= FIRST ? true : null },
              h('span', { class: 'no', text: (LEVELS[t.level] || LEVELS[1]) + ' · ' + (t.minutes ? t.minutes + ' min' : n + ' steps') }), h('h3', { text: t.title }), h('p', { text: t.summary || '' }),
              h('div', { class: 'foot' }, barOf(p), h('span', { class: 'chip' + (s.done ? ' good' : p > 0 ? ' accent' : ''), text: s.done ? 'Done' : p > 0 ? 'Step ' + Math.min(n, (s.step || 0) + 1) + ' of ' + n : n + ' steps' }))));
          });
          const gid = 'tut-g-' + (k || 'other'), isOpen = openMap[k || 'other'] !== undefined ? !!openMap[k || 'other'] : filtering;
          const more = items.length > FIRST ? h('button', { class: 'btn small grp-more', type: 'button', id: 'tut-more-' + (k || 'other'), text: 'Show ' + (items.length - FIRST) + ' more', on: { click: ev => { for (const a of grid.children) a.hidden = false; ev.currentTarget.remove(); } } }) : null;
          const body = h('div', { class: 'grp-b', id: gid + '-body', hidden: !isOpen }, grid, more);
          const hd = h('button', { class: 'grp-h', type: 'button', id: gid, 'aria-expanded': String(isOpen), 'aria-controls': gid + '-body', on: { click: () => { const on = body.hidden; body.hidden = !on; hd.setAttribute('aria-expanded', String(on)); openMap[k || 'other'] = on; persist(want); } } },
            ic('chevron-right', 16), h('span', { class: 'grp-t', text: areaName(k) }), h('span', { class: 'grp-n', text: items.length + (items.length === 1 ? ' tutorial' : ' tutorials') + (nd2 ? ', ' + nd2 + ' done' : '') }));
          list.appendChild(h('section', { class: 'grp', 'data-area': k }, hd, body));
        }
        const allOpen = groupKeys.every(k => { const v = openMap[k]; return v !== undefined ? !!v : filtering; });
        expAll.textContent = allOpen ? 'Close all groups' : 'Open all groups'; expAll.setAttribute('data-on', allOpen ? '1' : '0');
      }
      area.onChange(draw); level.onChange(draw); nd.onChange(draw); if (ar) ar.onChange(draw);
      q.addEventListener('input', draw);
      draw();
    }, leave() {},
  };

  BL.views.tutorial = {
    enter(root, arg) {
      const t = tutById(arg);
      if (!t) {
        const w = h('div', { class: 'wrap stack' }); root.appendChild(w);
        w.appendChild(BL.ui.callout('warn', h('p', null, 'There is no tutorial called ', h('code', { text: arg || '' }), '. ', h('a', { href: '#tutorials', text: 'See the list of tutorials' }), '.')));
        return;
      }
      const steps = stepsOf(t), N = steps.length;
      let r = rec(), st = tstate(r, t.id), pos = Math.max(0, Math.min(N, st.step || 0));
      if (r._back && r._back.id === t.id) { pos = Math.max(0, Math.min(Math.max(0, N - 1), r._back.step || 0)); delete r._back; }   // the trainee came back from a simulator
      if (!N) pos = 0;
      const put = () => { st.step = pos; st.max = Math.max(st.max || 0, pos); save(r); };
      put(); refreshBar();

      // the reading layout: the step in a comfortable column, the list of steps beside it on wide screens
      const rd = BL.ui.reading({ id: 'tut-page', title: t.title, lead: t.summary || '', toc: false });
      const hd = rd.root.querySelector('.rd-head');
      if (hd) hd.insertBefore(eyebrowOf(h('a', { href: '#tutorials', text: 'Tutorials' }), ' · ' + areaName(t.area) + ' · ' + (LEVELS[t.level] || LEVELS[1]) + (t.minutes ? ' · ' + t.minutes + ' minutes' : '')), hd.firstChild);
      root.appendChild(rd.root);
      const host = rd.body, side = rd.side;
      host.classList.add('tut-body');

      // the step pager above the step is the only list of steps (the side list and a third copy in the progress line are gone)
      function drawSide() { side.hidden = true; }

      let lastPos = pos, cheer = false;
      function draw() {
        r = rec(); st = tstate(r, t.id);
        BL.clear(host);
        const onWrap = pos >= N, dir = pos > lastPos ? 'next' : pos < lastPos ? 'prev' : '';
        lastPos = pos;
        // reaching the take-away is not finishing: the tutorial is finished, and its modules credited, only when enough was answered
        if (onWrap && workedThrough()) {
          const first = !st.done; st.done = true;
          for (const mid of t.modules || []) { try { if (BL.touchModule) BL.touchModule(mid, 'tutorial'); } catch (e) { /* not fatal */ } }
          if (first && N) { cheer = true; markActive('tutorial'); }
        }
        put();
        if (onWrap && N && workedThrough()) finishedMissions();
        if (t.needs && pos === 0 && N) host.appendChild(BL.ui.callout('note', h('p', { class: 'small', html: t.needs }), { title: 'Before you start' }));
        if (N) {
          host.appendChild(progressBlock(onWrap));
          const rl = h('ol', { class: 'tut-rail', 'aria-label': 'Steps' });
          steps.forEach((s, k) => rl.appendChild(h('li', null, h('button', { type: 'button', id: 'tut-rail-' + k, class: stepDone(t, st, k) && k !== pos ? 'done' : '', title: s.h || 'Step ' + (k + 1), 'aria-current': k === pos ? 'step' : null, 'aria-label': 'Step ' + (k + 1) + (s.h ? ': ' + s.h : ''), text: String(k + 1), on: { click: () => { pos = k; draw(); } } }))));
          rl.appendChild(h('li', null, h('button', { type: 'button', id: 'tut-rail-wrap', class: onWrap ? '' : (st.done ? 'done' : ''), title: 'Take-away and reading', 'aria-current': onWrap ? 'step' : null, 'aria-label': 'Take-away and reading', text: '★', on: { click: () => { pos = N; draw(); } } })));
          host.appendChild(rl);
        }
        const page = onWrap ? wrapPage() : stepPage();
        if (dir) page.classList.add('tut-enter-' + dir);
        host.appendChild(page);
        drawSide();
        if (cheer && onWrap) { cheer = false; const c = BL.$('tut-wrapup'); if (c) BL.ui.celebrate(c, 'big', { origin: BL.$('tut-done-mark') || c }); }
      }
      // where the trainee is: the steps done, a bar, and the minutes left at the tutorial's own pace
      function progressBlock(onWrap) {
        let nDone = 0; for (let k = 0; k < N; k++) if (stepDone(t, st, k)) nDone++;
        const fin = onWrap && workedThrough(), left = t.minutes && !onWrap ? Math.max(1, Math.round(t.minutes * (N - Math.max(pos, nDone)) / N)) : 0, frac = fin ? 1 : nDone / N;
        const pb = PG().bar(frac); pb.setAttribute('role', 'progressbar'); pb.setAttribute('aria-label', 'Steps done'); pb.setAttribute('aria-valuemin', '0'); pb.setAttribute('aria-valuemax', String(N)); pb.setAttribute('aria-valuenow', String(Math.round(frac * N)));
        return h('div', { class: 'tut-progress', id: 'tut-progress' }, h('span', null, h('b', { text: fin ? 'Finished' : nDone + ' of ' + N + (N === 1 ? ' step done' : ' steps done') })), h('span', { class: 'tut-left', text: left ? 'about ' + left + ' min left' : '' }), pb);
      }
      // worked through: at least half of the tutorial's questions answered (a jump to the take-away, a wrong number or a look at the model answer is not a finish)
      function workedThrough() {
        if (st.done) return true;                                           // finished before: nothing is taken back
        const asks = []; steps.forEach((s, k) => asksOf(s).forEach((q, i) => asks.push(answered(q, (st.a || {})[k + '.' + i]))));
        if (!asks.length) return true;
        return asks.filter(Boolean).length >= Math.ceil(asks.length / 2);
      }
      // the missions a finished tutorial can complete
      function finishedMissions() {
        const rr = rec(), n = Object.keys(rr).filter(k => k.charAt(0) !== '_' && rr[k] && rr[k].done && tutById(k)).length;
        mission('complete', 'tutorials-first', { value: t.title, note: 'Finished' });
        mission('progress', 'tutorials-three', Math.min(1, n / 3), Math.min(n, 3) + ' of 3');
        if (n >= 3) mission('complete', 'tutorials-three', { value: n, note: 'Tutorials finished' });
        const nums = []; steps.forEach((s, k) => asksOf(s).forEach((q, i) => { if (isNumeric(q)) nums.push((st.a || {})[k + '.' + i] || {}); }));
        if (nums.length >= 2 && nums.every(e => e.ok === true)) mission('complete', 'tutorials-clean', { stars: nums.every(e => (e.n || 1) <= 1) ? 3 : nums.every(e => (e.n || 1) <= 2) ? 2 : 1, value: nums.length, unit: 'numbers', note: t.title });
      }

      function nav() {
        const row = h('div', { class: 'tut-nav' });
        row.appendChild(h('button', { class: 'btn', type: 'button', id: 'tut-prev', disabled: pos <= 0, text: '← Previous', on: { click: () => { pos = Math.max(0, pos - 1); draw(); window.scrollTo(0, 0); } } }));
        row.appendChild(h('span', { class: 'grow', style: 'flex:1' }));
        const last = pos >= N - 1;
        row.appendChild(h('button', { class: 'btn primary', type: 'button', id: 'tut-next', text: last ? 'Finish: take-away and reading' : 'Next step', title: last ? null : 'Next: ' + (steps[pos + 1].h || 'step ' + (pos + 2)), on: { click: () => { pos = Math.min(N, pos + 1); draw(); window.scrollTo(0, 0); } } }));
        return row;
      }

      function stepPage() {
        const s = steps[pos] || {}, card = h('section', { class: 'tut-step', id: 'tut-step' });
        card.appendChild(h('div', { class: 'legend', text: 'Step ' + (pos + 1) + ' of ' + N }));
        card.appendChild(h('h3', { text: s.h || 'Step ' + (pos + 1) }));
        if (s.body) card.appendChild(h('div', { class: 'prose', html: s.body }));
        if (s.go && s.go[0]) card.appendChild(h('div', { class: 'row', style: 'margin-top:var(--sp-4)' }, h('a', { class: 'btn', id: 'tut-go', href: '#' + s.go[0],
          on: { click: () => { const rr = rec(); rr._back = { id: t.id, step: pos }; tstate(rr, t.id).step = pos; save(rr); BL.store.flush(); setTimeout(refreshBar, 0); } } }, ic('arrow-right', 16), s.go[1] || 'Open the simulator'),
          h('span', { class: 'small muted', text: 'A bar at the bottom of every page will bring you back to this step.' })));
        asksOf(s).forEach((q, i) => card.appendChild(askBlock(q, pos + '.' + i, pos, i)));
        card.appendChild(nav());
        return card;
      }

      function askBlock(q, key, p, i) {
        const box = h('div', { class: 'tut-ask', id: 'tut-ask-' + p + '-' + i });
        const e0 = (st.a[key] = st.a[key] || {});
        box.appendChild(h('div', { class: 'legend', text: isNumeric(q) ? 'Your reading' : 'Think about it' }));
        box.appendChild(h('div', { class: 'q-stem', html: q.q || '' }));
        const feedback = h('div', { class: 'stack', id: 'tut-fb-' + p + '-' + i, style: 'gap:8px' });
        if (isNumeric(q)) {
          const inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'tut-in-' + p + '-' + i, autocomplete: 'off', 'aria-label': 'Your answer' + (q.unit ? ' in ' + q.unit : '') });
          inp.value = e0.v === undefined ? '' : e0.v;
          // a number the program cannot read is told beside the field (aria-invalid, aria-describedby), and once through the status region
          const errId = 'tut-err-' + p + '-' + i, errBox = h('div', { class: 'tut-err-box' });
          const clearErr = () => { BL.clear(errBox); inp.removeAttribute('aria-invalid'); inp.removeAttribute('aria-describedby'); };
          const showErr = text => {
            BL.clear(errBox); errBox.appendChild(h('p', { class: 'small tut-err', id: errId, text: text }));
            inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', errId);
            try { if (BL.ui && BL.ui.announce) BL.ui.announce(text); } catch (e2) { /* the message is on the page */ }
          };
          const go = () => {
            const e = (rec()[t.id] || st).a[key] || e0, res = check(q, inp.value);
            e.v = inp.value; e.n = (e.n || 0) + 1;
            if (res.bad) { e.ok = undefined; e.n -= 1; showErr('Type a number, for example 1.5. A decimal comma is fine.'); }
            else { clearErr(); e.ok = res.ok; markActive('tutorial'); }
            st.a[key] = e; save(r); showFb(); rail();
            if (!res.bad) { try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(res.ok ? 'Correct' : 'Not within the accepted range'); } catch (e2) { /* the page still shows the result */ } }
          };
          box.appendChild(h('div', { class: 'row', style: 'align-items:center' }, q.unit ? h('div', { class: 'input-unit' }, inp, h('span', { text: q.unit })) : inp,
            h('button', { class: 'btn primary', type: 'button', id: 'tut-check-' + p + '-' + i, text: 'Check', on: { click: go } })));
          box.appendChild(errBox);
          inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
          var showFb = function () {
            BL.clear(feedback);
            const e = st.a[key] || {};
            if (e.ok === true) feedback.appendChild(BL.ui.callout('good', 'You read ' + e.v + (q.unit ? ' ' + q.unit : '') + '.', { title: 'Correct. ' }));
            else if (e.ok === false) {
              feedback.appendChild(BL.ui.callout('warn', 'Check the units and the settings, run the simulation again if it is noisy, and try again.', { title: 'Not within the accepted range. ' }));
              feedback.appendChild(h('div', null, h('button', { class: 'btn small quiet', type: 'button', id: 'tut-reveal-' + p + '-' + i, text: e.shown ? 'Hide the answer' : 'Show the answer', on: { click: () => { e.shown = !e.shown; save(r); showFb(); try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(e.shown ? 'The answer is shown' : 'The answer is hidden'); } catch (e2) { /* the page still shows it */ } } } })));
              if (e.shown) feedback.appendChild(h('div', { class: 'tut-model' }, h('p', { text: 'Expected: ' + fmt.sig(q.ans, 4) + (q.unit ? ' ' + q.unit : '') + ', accepted within ± ' + fmt.sig(check(q, q.ans).tol, 3) + (q.unit ? ' ' + q.unit : '') + '.' })));
            }
            if (e.ok !== undefined && q.why) feedback.appendChild(h('div', { class: 'tut-why prose explain', html: q.why }));
          };
          box.appendChild(feedback); showFb();
        } else {
          // the trainee writes, compares with the model answer and marks their own answer; only a mark of covered or partly counts
          const hintId = 'tut-hint-' + p + '-' + i, gateId = 'tut-gate-' + p + '-' + i;
          const ta = h('textarea', { class: 'tut-text', id: 'tut-text-' + p + '-' + i, 'aria-label': 'Your answer', 'aria-describedby': hintId, placeholder: 'Write your answer here.' });
          ta.value = e0.text || '';
          let gate = false;
          ta.addEventListener('input', () => { st.a[key] = Object.assign(st.a[key] || {}, { text: ta.value }); gate = false; save(r); showM(); });
          box.appendChild(ta);
          box.appendChild(h('p', { class: 'small muted', id: hintId, text: HINT_WRITTEN }));
          const noteBox = h('div', { id: 'tut-notebox-' + p + '-' + i });
          // what the answer is worth now: the mark, or what to do to have it counted
          const drawNote = () => {
            BL.clear(noteBox);
            const e = st.a[key] || {}, mk = typeof e.mk === 'number' ? Math.max(0, Math.min(2, Math.round(e.mk))) : null;
            if (mk !== null) noteBox.appendChild(h('p', { class: 'small', id: 'tut-marked-' + p + '-' + i, text: 'Self-marked as ' + MARK_WORDS[mk] + '. ' + (mk === 0 ? 'It does not count.' : (BL.syllabus && BL.syllabus.seenFirst ? BL.syllabus.seenFirst(e) : e.sf === true) && mk === 2 ? 'Because you looked at the model answer first, it counts as partly.' : mk === 1 ? 'It counts as partly.' : 'It counts as answered.') }));
            else if (!st.done && written(e)) noteBox.appendChild(h('p', { class: 'small muted', id: 'tut-note-' + p + '-' + i, text: 'Compare with the model answer to count this answer.' }));
            else if (!st.done && e.shown) noteBox.appendChild(h('p', { class: 'small muted', id: 'tut-note-' + p + '-' + i, text: 'Mark your answer to count it. The mark is your own and is not checked.' }));
          };
          var showM = function (focusId) {
            BL.clear(feedback);
            const e = st.a[key] || (st.a[key] = {});
            const mid = 'tut-model-' + p + '-' + i;
            if (!e.shown) {
              const open = how => { e.shown = true; if (how === 'peek' && e.mk === undefined) e.sf = true; gate = false; st.a[key] = e; save(r); markActive('tutorial'); showM('tut-compare-' + p + '-' + i); rail(); };
              feedback.appendChild(h('div', { class: 'row', style: 'align-items:center' },
                h('button', { class: 'btn', type: 'button', id: mid, text: 'Compare with the model answer', on: { click: () => {
                  if (!written(e)) { gate = true; showM(); try { if (BL.ui && BL.ui.announce) BL.ui.announce(GATE_TEXT); } catch (e2) { /* the message is on the page */ } return; }
                  open('compare'); } } }),
                h('button', { class: 'btn small quiet', type: 'button', id: 'tut-peek-' + p + '-' + i, text: 'Show the model answer without answering', on: { click: () => open('peek') } })));
              if (gate) feedback.appendChild(h('p', { class: 'small tut-err', id: gateId, text: GATE_TEXT }));
              ta.setAttribute('aria-describedby', gate ? hintId + ' ' + gateId : hintId);
            } else {
              ta.setAttribute('aria-describedby', hintId);
              const cmp = h('div', { class: 'tut-compare', id: 'tut-compare-' + p + '-' + i, role: 'group', 'aria-label': 'Your answer and the model answer', tabindex: '-1' },
                h('div', { class: 'tut-cmp-col' }, h('div', { class: 'legend', text: 'Your answer' }), String(e.text || '').trim() ? h('p', { class: 'tut-mine', text: e.text }) : h('p', { class: 'small muted', text: 'Nothing written.' })),
                h('div', { class: 'tut-cmp-col tut-model prose' }, h('div', { class: 'legend', text: 'Model answer' }), q.model ? h('div', { html: q.model }) : h('p', { class: 'small muted', text: 'This question has no model answer.' })));
              feedback.appendChild(cmp);
              if (q.why) feedback.appendChild(h('div', { class: 'tut-why prose explain', html: q.why }));
              const seg = BL.ui.seg({ id: 'tut-mark-' + p + '-' + i, label: 'Mark your own answer', items: [['2', 'I covered it'], ['1', 'Partly'], ['0', 'I missed it']], value: typeof e.mk === 'number' ? String(Math.max(0, Math.min(2, Math.round(e.mk)))) : '',
                onChange: v => { const x = st.a[key] || (st.a[key] = {}); x.mk = Number(v); x.mt = Date.now(); save(r); markActive('tutorial'); drawNote(); rail();
                  try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults('Self-marked as ' + MARK_WORDS[x.mk]); } catch (e2) { /* the page shows it */ } } });
              feedback.appendChild(seg);
              feedback.appendChild(noteBox);
              feedback.appendChild(h('div', null, h('button', { class: 'btn small quiet', type: 'button', id: mid, text: 'Hide the model answer', on: { click: () => { e.shown = false; st.a[key] = e; save(r); showM(mid); rail(); } } })));
            }
            drawNote();
            if (!e.shown) feedback.appendChild(noteBox);
            if (focusId) { const f = BL.$(focusId); if (f && f.focus) f.focus(); }
          };
          box.appendChild(feedback); showM();
        }
        return box;
      }
      function rail() {
        steps.forEach((s, k) => { const b = BL.$('tut-rail-' + k); if (b) b.className = stepDone(t, st, k) && k !== pos ? 'done' : ''; });
        const pg = BL.$('tut-progress'); if (pg && pg.parentNode) pg.parentNode.replaceChild(progressBlock(pos >= N), pg);
        drawSide();
      }

      // what to do next: the nearest tutorial not done, a mission on a simulator this tutorial used, questions on its topic
      function whatNext() {
        const out = [], rr = rec(), serves = x => !BL.syllabus || !BL.syllabus.tutorialServes || BL.showAll() || BL.syllabus.tutorialServes(x);
        const near = x => (x.area === t.area ? 0 : 10) + Math.abs((x.level || 1) - (t.level || 1));
        const nt = (BL.TUTORIALS || []).filter(x => x.id !== t.id && !(rr[x.id] && rr[x.id].done) && serves(x)).sort((a, b) => near(a) - near(b))[0];
        if (nt) out.push({ id: 'tut-next-tutorial', icon: 'book', title: 'Next tutorial: ' + nt.title, sub: (LEVELS[nt.level] || LEVELS[1]) + (nt.minutes ? ' · ' + nt.minutes + ' min' : ''), href: '#tutorial-' + nt.id });
        if (BL.missions) {
          const secs = []; for (const s of steps) if (s.go && s.go[0]) { const sec = String(s.go[0]).split('-')[0]; if (secs.indexOf(sec) < 0) secs.push(sec); }
          for (const sec of secs) { const m = BL.missions.list(sec).find(x => !x.auto && !BL.missions.state(x.id).done); if (m) { out.push({ id: 'tut-next-mission', icon: 'flag', title: 'Mission: ' + m.title, sub: m.goal || 'A short goal on the simulator you just used', onClick: () => BL.missions.start(m.id) }); break; } }
        }
        const mod = (t.modules || []).map(id => (BL.MODULES || []).find(m => m.id === id)).find(Boolean), topic = mod && Array.isArray(mod.topics) && mod.topics.length ? String(mod.topics[0]) : '';
        out.push(topic && /^[a-z0-9]+$/.test(topic) ? { id: 'tut-next-questions', icon: 'target', title: 'Ten questions on ' + (mod.title || topic), sub: 'Check the ideas while they are fresh', href: '#questions-' + topic }
          : { id: 'tut-next-questions', icon: 'bolt', title: 'Rapid fire: twenty quick questions', sub: 'Check the ideas while they are fresh', href: '#questions-rapid' });
        return out.slice(0, 3);
      }
      function wrapPage() {
        const box = h('div', { class: 'stack', style: 'gap:var(--sp-4)' });
        const nums = []; steps.forEach((s, k) => asksOf(s).forEach((q, i) => { if (isNumeric(q)) nums.push((st.a[k + '.' + i] || {}).ok === true); }));
        // the completion card: what was done, what it teaches (the take-away), what to do next
        const next = N ? whatNext() : [], fin = !!N && workedThrough();
        box.appendChild(h('section', { class: 'tut-done', id: 'tut-wrapup', 'aria-labelledby': 'tut-done-title' },
          h('div', { class: 'tut-done-head' }, fin ? h('span', { class: 'tut-done-mark', id: 'tut-done-mark', 'aria-hidden': 'true' }, ic('check', 26)) : null,
            h('div', null, h('div', { class: 'legend', text: fin ? 'Tutorial complete' : N ? 'Take-away (answer the questions of the steps to finish it)' : 'Take-away' }), h('h3', { id: 'tut-done-title', text: t.title }))),
          N ? h('div', { class: 'tut-done-stats' }, h('span', null, h('b', { text: String(N) }), N === 1 ? ' step' : ' steps'),
            nums.length ? h('span', { id: 'tut-score' }, 'Numeric questions answered correctly: ', h('b', { text: nums.filter(Boolean).length + ' of ' + nums.length }), '.') : null,
            t.minutes ? h('span', null, 'About ', h('b', { text: String(t.minutes) }), ' minutes') : null) : null,
          h('div', { class: 'stack', style: 'gap:6px' }, N ? h('div', { class: 'legend', text: 'What you learned' }) : null, t.wrap ? h('div', { class: 'prose', html: t.wrap }) : h('p', { class: 'prose', text: N ? 'That is the end of the tutorial.' : 'This tutorial has no steps yet.' })),
          next.length ? h('div', { class: 'stack', style: 'gap:8px' }, h('div', { class: 'legend', text: 'What to do next' }), h('div', { class: 'tut-next', id: 'tut-next-list' }, next.map(x => h(x.href ? 'a' : 'button', { class: 'tut-next-i', id: x.id, href: x.href || null, type: x.href ? null : 'button', on: x.onClick ? { click: x.onClick } : null },
            h('span', { class: 'ic', 'aria-hidden': 'true' }, ic(x.icon, 16)), h('b', { text: x.title }), x.sub ? h('span', { class: 'small', text: x.sub }) : null)))) : null));
        const mods = (t.modules || []).map(id => (BL.MODULES || []).find(m => m.id === id)).filter(Boolean);
        if (mods.length) box.appendChild(BL.ui.panel('Related modules', h('ul', { class: 'prose' }, mods.map(m => h('li', null, h('a', { href: '#module-' + m.id, text: m.title })))), { id: 'tut-related' }));
        if ((t.refs || []).length) box.appendChild(BL.ui.panel('Reading list', h('ul', { class: 'prose' }, t.refs.map(x => refNode(x))), { id: 'tut-reading' }));
        box.appendChild(h('div', { class: 'tut-nav' }, N ? h('button', { class: 'btn', type: 'button', id: 'tut-prev', text: '← Back to the steps', on: { click: () => { pos = N - 1; draw(); } } }) : null, h('button', { class: 'btn danger', type: 'button', id: 'tut-restart', text: 'Start again', on: { click: () => { delete r[t.id]; st = tstate(r, t.id); pos = 0; save(r); draw(); } } }), h('span', { style: 'flex:1' }), h('a', { class: 'btn primary', href: '#tutorials', id: 'tut-all', text: 'All tutorials' })));
        return box;
      }
      draw();
    }, leave() {},
  };

  // ================= B. library =================
  BL.addSection('learn', 'library', 'Library', 40);
  // every citation in the program, keyed by document: one pass over the modules, tutorials and assignments
  function citerIndex() {
    const ix = {}, add = (k, c) => { (ix[k] = ix[k] || []).push(c); };
    for (const m of BL.MODULES || []) for (const x of m.refs || []) add(x[0], { type: 'module', id: m.id, title: m.title, where: x[1] || '', area: m.area, roles: m.roles });
    for (const t of BL.TUTORIALS || []) for (const x of t.refs || []) add(x[0], { type: 'tutorial', id: t.id, title: t.title, where: x[1] || '', area: t.area, roles: t.roles || (BL.syllabus && BL.syllabus.tutorialRoles ? BL.syllabus.tutorialRoles(t) : null) });
    for (const a of BL.ASSIGNMENTS || []) for (const x of a.refs || []) if (Array.isArray(x)) add(x[0], { type: 'assignment', id: a.id, title: a.title, where: x[1] || '', area: ((BL.MODULES || []).find(m => m.id === a.module) || {}).area, roles: null });
    return ix;
  }
  function citers(key) { return citerIndex()[key] || []; }
  function citedKeys() {
    const s = new Set();
    for (const m of BL.MODULES || []) for (const x of m.refs || []) s.add(x[0]);
    for (const t of BL.TUTORIALS || []) for (const x of t.refs || []) s.add(x[0]);
    return s;
  }
  const citerLink = c => h('li', null, h('a', { href: '#' + c.type + '-' + c.id, text: (c.type === 'module' ? 'Module: ' : c.type === 'tutorial' ? 'Tutorial: ' : 'Assignment: ') + c.title }), c.where ? ' (' + c.where + ')' : ' (no place named)');

  BL.views.library = {
    enter(root, arg) {
      const wrap = h('div', { class: 'wrap pg' });
      root.appendChild(wrap);
      const plan = /^plan(?:-([a-z0-9-]*))?$/.exec(arg || '');
      wrap.appendChild(PG().head({ eyebrow: 'Library', title: 'Books, protocols and reports', lead: 'Every document the lessons and tutorials point to, and which of them point to it. No links are given: the publisher and title are enough to find a copy. Documents marked free are given away by their publisher.' }));
      const tabs = BL.ui.tabs({ id: 'lib-tab', label: 'Library views', items: [['all', 'All documents'], ['plan', 'Reading plan']], value: plan ? 'plan' : 'all', onChange: v => BL.go(v === 'plan' ? 'library-plan' : 'library') });
      wrap.appendChild(tabs);
      const panel = tabs.panel; panel.classList.add('pg'); wrap.appendChild(panel);
      if (plan) readingPlan(panel, plan[1] || ''); else registry(panel);
    }, leave() {},
  };
  // a document's status badges: free to read, and whether its citation has been checked against a catalogue or published record
  function refBadges(e) {
    return h('div', { class: 'lib-badges' }, e.free ? BL.ui.badge('Free to download from the publisher', 'good') : null,
      e.checked === true ? BL.ui.badge('Citation verified', 'good') : BL.ui.badge('Citation not checked', 'warn'));
  }

  function registry(wrap) {
    const keys = Object.keys(BL.REFS || {}), cited = citedKeys(), cix = citerIndex();
    const nChecked = keys.filter(k => BL.REFS[k].checked === true).length;
    // for each document: the areas and pathways of the modules and tutorials that cite it (a citer without roles serves everyone)
    const meta = {};
    const roleIds = (BL.ROLES || []).map(r => r[0]);
    for (const k of keys) {
      const areas = new Set(), roles = new Set();
      for (const c of cix[k] || []) {
        areas.add(c.area || '');
        const rs = Array.isArray(c.roles) && c.roles.length ? c.roles : roleIds;
        rs.forEach(x => roles.add(x));
      }
      meta[k] = { areas: areas, roles: roles };
    }
    const q = h('input', { class: 'input', id: 'lib-search', type: 'search', placeholder: 'Search authors, titles and keys', autocomplete: 'off', 'aria-label': 'Search the library' });
    const only = BL.ui.toggle({ id: 'lib-f-free', label: 'Free from the publisher', check: true }), unc = BL.ui.toggle({ id: 'lib-f-cited', label: 'Cited in the program', check: true });
    const kindSeg = BL.ui.seg({ id: 'lib-kind', label: 'Kind', items: [['all', 'All']].concat(KINDS.map(k => [k[0], k[1]])), value: 'all', onChange: () => { draw(); } });
    const areaSel = BL.ui.select({ id: 'lib-f-area', label: 'Area', items: [['', 'All areas']].concat((BL.AREAS || []).map(a => [a[0], a[1]])), value: '', onChange: () => draw() });
    const roleSel = BL.ui.select({ id: 'lib-f-role', label: 'Pathway', items: [['', 'All pathways']].concat((BL.ROLES || []).map(r => [r[0], r[2] || r[1]])), value: '', onChange: () => draw() });
    wrap.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'lib-t-docs', label: 'Documents', value: String(keys.length) }), BL.ui.tile({ id: 'lib-t-cited', label: 'Cited by lessons', value: String(keys.filter(k => cited.has(k)).length) }),
      BL.ui.tile({ id: 'lib-t-checked', label: 'Citations verified', value: nChecked + ' / ' + keys.length, state: keys.length && nChecked === keys.length ? 'good' : keys.length ? 'warn' : '' })], { dense: true }));
    wrap.appendChild(h('div', { class: 'tut-bar' }, h('div', { class: 'tut-grow' }, BL.field('Search', q, 'lib-search')), areaSel, roleSel, only, unc));
    wrap.appendChild(h('div', { class: 'tut-bar' }, kindSeg, BL.ui.button({ id: 'lib-show-all', label: 'Show every document', size: 'small', kind: 'quiet', onClick: () => { showAll = true; draw(); } })));
    const body = h('div', { class: 'stack', style: 'gap:0' }), count = h('p', { class: 'tut-count', id: 'lib-count', 'aria-live': 'polite' });
    wrap.appendChild(h('p', { class: 'small muted', id: 'lib-checked', text: nChecked + ' of ' + keys.length + ' citations checked against a catalogue or published record.' }));
    wrap.appendChild(count); wrap.appendChild(body);
    const FIRST = 8, STEP = 40, openK = {};
    let showAll = false;
    function draw() {
      BL.clear(body);
      const w = q.value.trim().toLowerCase(), kind = kindSeg.value === 'all' ? '' : kindSeg.value, ar = areaSel.value, ro = roleSel.value, filtering = !!(w || kind || ar || ro || only.value || unc.value);
      let n = 0;
      const groups = KINDS.map(k => [k[0], k[1], []]), other = ['other', 'Other', []];
      for (const k of keys) { const e = BL.REFS[k]; const g = groups.find(x => x[0] === e.kind) || other; g[2].push(k); }
      for (const g of groups.concat([other])) {
        if (kind && g[0] !== kind) continue;
        const list = g[2].filter(k => { const e = BL.REFS[k], m = meta[k]; return (!w || (k + ' ' + e.cite).toLowerCase().indexOf(w) >= 0) && (!only.value || e.free) && (!unc.value || cited.has(k)) && (!ar || m.areas.has(ar)) && (!ro || !m.roles.size || m.roles.has(ro)); });
        if (!list.length) continue;
        n += list.length;
        const isOpen = showAll || (openK[g[0]] !== undefined ? openK[g[0]] : filtering);
        const ul = h('ul', { class: 'lib-list' }), foot = h('div');
        let shown = 0;
        const more = () => {
          const to = Math.min(list.length, shown === 0 ? (showAll ? list.length : FIRST) : (showAll ? list.length : shown + STEP));
          for (; shown < to; shown++) ul.appendChild(h('li', null, entry(list[shown])));
          BL.clear(foot);
          if (shown < list.length) foot.appendChild(h('button', { class: 'btn small grp-more', type: 'button', id: 'lib-more-' + g[0], text: 'Show ' + Math.min(STEP, list.length - shown) + ' more (' + (list.length - shown) + ' left)', on: { click: more } }));
        };
        const gid = 'lib-group-' + g[0], bodyEl = h('div', { class: 'grp-b', id: gid + '-body', hidden: !isOpen }, ul, foot);
        if (isOpen) more();
        const hd = h('button', { class: 'grp-h', type: 'button', id: gid + '-toggle', 'aria-expanded': String(isOpen), 'aria-controls': gid + '-body', on: { click: () => { const on = bodyEl.hidden; bodyEl.hidden = !on; hd.setAttribute('aria-expanded', String(on)); openK[g[0]] = on; if (on && !shown) more(); } } },
          BL.ui.icon('chevron-right', { size: 16 }), h('span', { class: 'grp-t', text: g[1] }), h('span', { class: 'grp-n', text: list.length + (list.length === 1 ? ' document' : ' documents') }));
        body.appendChild(h('section', { class: 'grp', id: gid }, hd, bodyEl));
      }
      count.textContent = n + ' of ' + keys.length + ' documents' + (showAll ? '' : ', grouped by kind: open a group to read it');
      // keys the lessons cite that the registry does not know
      const unknown = [...cited].filter(k => !BL.REFS[k]);
      if (unknown.length) body.appendChild(h('div', { class: 'grp' }, BL.ui.disclosure('Cited but not in the library (' + unknown.length + ')', [BL.ui.callout('warn', h('p', { class: 'small', text: 'These keys are cited by a module or tutorial but have no entry, so no citation can be shown. They need adding to the reading list.' })),
        h('ul', { class: 'lib-list' }, unknown.map(k => h('li', null, h('div', { class: 'lib-entry', 'data-unknown': k }, h('div', null, h('code', { text: k }), ' ', BL.ui.badge('Unknown reference', 'bad')), h('ul', { class: 'small lib-cited' }, (cix[k] || []).map(citerLink))))))], { id: 'lib-unknown' })));
    }
    function entry(k) {
      const e = BL.REFS[k], c = cix[k] || [];
      const chapters = Array.isArray(e.chapters) && e.chapters.length ? h('details', { class: 'small' }, h('summary', { text: 'Chapters' + (e.edition ? ' (' + e.edition + ')' : '') }), h('ol', { class: 'small', style: 'margin:6px 0 0 18px' }, e.chapters.map(x => h('li', { text: x })))) : null;
      return h('div', { class: 'lib-entry', id: 'lib-' + k, 'data-ref': k },
        h('div', { class: 'lib-cite', text: e.cite }), refBadges(e),
        e.note ? h('div', { class: 'small muted', text: e.note }) : null, chapters,
        c.length ? h('details', { class: 'lib-cb' }, h('summary', { text: 'Cited by ' + c.length + (c.length === 1 ? ' page' : ' pages') }), h('ul', { class: 'lib-cited' }, c.map(citerLink))) : h('div', { class: 'small dim', text: 'Not cited by any module or tutorial yet.' }));
    }
    q.addEventListener('input', draw); only.onChange(draw); unc.onChange(draw);
    draw();
  }

  // the texts and passages the modules of one area cite, in the order of the syllabus
  function planFor(area) {
    const mods = (BL.MODULES || []).filter(m => m.area === area), tuts = (BL.TUTORIALS || []).filter(t => t.area === area), seen = new Map(), items = [];
    for (const m of mods) for (const x of m.refs || []) { const e = seen.get(x[0]) || { key: x[0], where: [] }; e.where.push({ from: 'Module: ' + m.title, link: '#module-' + m.id, where: x[1] || '' }); if (!seen.has(x[0])) { seen.set(x[0], e); items.push(e); } }
    for (const t of tuts) for (const x of t.refs || []) { const e = seen.get(x[0]) || { key: x[0], where: [] }; e.where.push({ from: 'Tutorial: ' + t.title, link: '#tutorial-' + t.id, where: x[1] || '' }); if (!seen.has(x[0])) { seen.set(x[0], e); items.push(e); } }
    return { mods: mods, tuts: tuts, items: items };
  }
  function readingPlan(wrap, area) {
    if (!area) area = (BL.AREAS || [])[0] ? BL.AREAS[0][0] : '';
    const sel = BL.ui.select({ id: 'lib-plan-area', label: 'Area of the syllabus', items: (BL.AREAS || []).map(a => [a[0], a[1]]), value: area });
    sel.onChange(v => BL.go('library-plan-' + v));
    wrap.appendChild(h('div', { class: 'tut-bar' }, sel));
    const p = planFor(area), body = h('div', { class: 'stack' });
    wrap.appendChild(body);
    if (!p.items.length) { body.appendChild(BL.ui.callout('note', h('p', { text: 'No module or tutorial in this area cites a document yet.' }), { id: 'lib-plan-empty' })); return; }
    body.appendChild(h('p', { class: 'muted prose', id: 'lib-plan-intro', text: p.mods.length + ' module' + (p.mods.length === 1 ? '' : 's') + ' and ' + p.tuts.length + ' tutorial' + (p.tuts.length === 1 ? '' : 's') + ' in this area cite ' + p.items.length + ' document' + (p.items.length === 1 ? '' : 's') + ', listed in the order you meet them.' }));
    body.appendChild(BL.ui.panel('Reading plan', h('ol', { class: 'lib-list', style: 'padding:0;margin:0' }, p.items.map((it, i) => {
      const e = BL.REFS[it.key];
      return h('li', { class: 'lib-entry', 'data-ref': it.key },
        h('div', { class: 'lib-plan-row' }, h('span', { class: 'chip accent lib-num', text: String(i + 1) }), h('div', { class: 'stack', style: 'gap:6px' }, e ? h('div', { class: 'lib-cite', text: e.cite }) : h('div', null, BL.ui.badge('Unknown reference', 'bad'), ' ', h('code', { text: it.key })), e ? refBadges(e) : null)),
        h('ul', { class: 'small lib-cited' }, it.where.map(w => h('li', null, h('a', { href: w.link, text: w.from }), ': ' + (w.where || 'no particular place named')))));
    })), { id: 'lib-plan-list' }));
  }

  // ================= C. curriculum map =================
  BL.addSection('learn', 'map', 'Curriculum map', 30);
  const PATHS = [['teap', 'ACPSEM TEAP'], ['abr', 'ABR'], ['aapm', 'AAPM']];
  // The curricula written first are radiation oncology ones. Any other curriculum is BL.CURRICULA.<key> = { title, version, roles: ['dimp'], areas: [...] },
  // with the same structure; its plan entries are BL.CURRICULA_PLAN[<module id>][<key>] = [item ids], and a module may list items in <key>Ids.
  const CUR_ROLES = { teap: ['romp'], abr: ['romp'], aapm: ['romp'] };
  const curRoles = k => { const c = (BL.CURRICULA || {})[k]; return c && Array.isArray(c.roles) ? c.roles : CUR_ROLES[k] || null; };
  const curServes = k => BL.showAll() || BL.serves({ roles: curRoles(k) });
  const curWritten = k => { const c = (BL.CURRICULA || {})[k]; return !!(c && Array.isArray(c.areas) && c.areas.length); };
  const curName = k => { const x = PATHS.find(y => y[0] === k), c = (BL.CURRICULA || {})[k] || {}; return x ? x[1] : c.short || c.tab || c.title || k; };
  const curKeys = every => { const C = BL.CURRICULA || {}, all = Object.keys(C).filter(k => C[k] && typeof C[k] === 'object'), first = PATHS.map(x => x[0]).filter(k => all.indexOf(k) >= 0); return first.concat(all.filter(k => first.indexOf(k) < 0)).filter(k => every || curServes(k)); };
  // For each curriculum: item id -> { mods: [module ids built], planned: [module ids named in the plan] }
  const planCodes = (p, k) => (p ? (k === 'teap' ? p.lo : p[k]) : null) || [];
  function mapIndex() {
    const C = BL.CURRICULA || {}, plan = BL.CURRICULA_PLAN || {}, keys = Object.keys(C).filter(k => C[k] && Array.isArray(C[k].areas)), idx = { teap: {}, abr: {}, aapm: {} }, pathOf = {}, unknown = {};
    for (const k of keys) { idx[k] = idx[k] || {}; for (const a of C[k].areas) for (const tp of a.topics || []) for (const l of tp.los || []) { (pathOf[l.id] = pathOf[l.id] || []).push(k); idx[k][l.id] = { mods: [], planned: [] }; } }
    const add = (k, id, list, m) => { const e = idx[k] && idx[k][id]; if (e && list.indexOf(m) < 0) list.push(m); return !!e; };
    const extra = keys.filter(k => ['teap', 'abr', 'aapm'].indexOf(k) < 0);
    for (const pid of Object.keys(plan)) { const p = plan[pid]; for (const k of keys) for (const id of planCodes(p, k)) add(k, id, idx[k][id] ? idx[k][id].planned : [], pid); }
    const unmapped = [];
    for (const m of BL.MODULES || []) {
      const p = plan[m.id] || {}, lo = Array.isArray(m.lo) && m.lo.length ? m.lo : (p.lo || []), codes = (m.abrIds || []).concat(m.aapmIds || []);
      let hasItems = false;
      for (const k of extra) {
        for (const id of (Array.isArray(m[k + 'Ids']) ? m[k + 'Ids'] : [])) codes.push(id);
        const it = m.items && typeof m.items === 'object' ? (m.items[k] || m.items[k.replace(/^(dimp|hp)_/, '')]) : null;   // items: { teap, abr, aapm } (DIMP) or { iaea, abhp, anz } (HP)
        if (Array.isArray(it)) for (const id of it) add(k, id, idx[k][id] ? idx[k][id].mods : [], m.id);
        if (Array.isArray(it) && it.length) hasItems = true;
      }
      for (const id of lo) { if (!idx.teap || !(id in idx.teap)) (unknown[m.id] = unknown[m.id] || []).push(id); else add('teap', id, idx.teap[id].mods, m.id); }
      for (const k of keys) { if (k === 'teap') continue; for (const id of planCodes(p, k)) add(k, id, idx[k][id] ? idx[k][id].mods : [], m.id); }
      for (const id of codes) { const ks = (pathOf[id] || []).filter(k => k !== 'teap'); if (ks.length) ks.forEach(k => add(k, id, idx[k][id].mods, m.id)); else if (!pathOf[id]) (unknown[m.id] = unknown[m.id] || []).push(id); }
      if (!plan[m.id] && !codes.length && !hasItems) unmapped.push(m);
    }
    return { idx: idx, unknown: unknown, unmapped: unmapped };
  }
    function moduleValue(m) { try { const p = BL.moduleProgress && BL.moduleProgress(m); return p && isFinite(p.value) ? p.value : 0; } catch (e) { return 0; } }
  // numbers for one pathway: items, covered by built modules, covered by the plan, progress
  function mapStats(path, ix) {
    const C = BL.CURRICULA[path], vals = {}, out = { total: 0, covered: 0, planned: 0, exam: 0, examCovered: 0, uncovered: [], progress: 0 };
    let psum = 0;
    for (const a of C.areas) for (const tp of a.topics || []) for (const l of tp.los || []) {
      const e = ix.idx[path][l.id]; out.total++;
      const ex = path === 'teap' && l.exam;
      if (ex) out.exam++;
      if (e.mods.length) { out.covered++; if (ex) out.examCovered++; psum += e.mods.reduce((s, id) => s + (vals[id] === undefined ? (vals[id] = moduleValue((BL.MODULES || []).find(m => m.id === id))) : vals[id]), 0) / e.mods.length; } else out.uncovered.push({ id: l.id, text: l.text, area: a.title, planned: e.planned });
      if (e.mods.length || e.planned.length) out.planned++;
    }
    out.progress = out.covered ? psum / out.covered : 0;
    return out;
  }

  BL.views.map = {
    enter(root, arg) {
      if (BL.syllabus && BL.syllabus.applyRoles) BL.syllabus.applyRoles();
      const wrap = h('div', { class: 'wrap pg' }), C = BL.CURRICULA || {}, role = BL.role(), keys = curKeys(false);
      root.appendChild(wrap);
      const path = keys.indexOf(arg) >= 0 ? arg : keys[0];
      const roleName = role ? ((BL.ROLES || []).find(x => x[0] === role) || [0, role])[1] : '';
      wrap.appendChild(PG().head({ eyebrow: 'Curriculum map', title: 'What each pathway asks for, and where this program teaches it',
        lead: role && !BL.showAll() ? 'The curricula for ' + roleName + ': every item of each framework or syllabus, with the modules that cover it. Wording is condensed from the source documents, not quoted: check the originals for the exact text.' : 'Every Key Area, Topic and Learning Outcome of the ACPSEM TEAP framework, and every heading and item of the ABR and AAPM lists, with the modules that cover it. Wording is condensed from the source documents, not quoted: check the originals for the exact text.' }));
      if (!Object.keys(C).length) { wrap.appendChild(BL.ui.callout('warn', h('p', { text: 'The curriculum data file is not loaded.' }), { id: 'map-nodata' })); return; }
      if (!keys.length || (role && !BL.showAll() && !keys.some(curWritten))) {
        wrap.appendChild(BL.ui.callout('note', h('div', { class: 'stack' },
          h('p', { text: 'There is no item-by-item map for your pathway yet, because the dedicated syllabus has not been added. The modules and tools shared with your pathway are already available from the Syllabus page, and questions, tutorials and search follow your pathway.' }),
          h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#home', text: 'Open the syllabus' }), BL.ui.button({ id: 'map-show-all', label: 'Show the radiation oncology maps', onClick: () => { BL.setRole(undefined, true); BL.go('map'); } }))), { title: 'The ' + roleName + ' curriculum map is being written', id: 'map-pending' }));
        if (!keys.length) return;
      }
      if (!path || !C[path]) return;
      const tabs = BL.ui.tabs({ id: 'map-tab', label: 'Curricula', items: keys.map(k => [k, curName(k) + (curWritten(k) ? '' : ' (being written)')]), value: path, onChange: v => BL.go('map-' + v) });
      wrap.appendChild(tabs);
      const page = tabs.panel; page.classList.add('pg'); wrap.appendChild(page);
      if (!curWritten(path)) { page.appendChild(BL.ui.callout('note', (C[path].version ? C[path].version : 'Its items are not in the program yet.'), { title: (C[path].title || curName(path)) + ' is being written. ', id: 'map-being-written' })); return; }
      const P = C[path], ix = mapIndex(), S = mapStats(path, ix), nPlan = Object.keys(BL.CURRICULA_PLAN || {}).length, nMods = Object.keys(BL.CURRICULA_PLAN || {}).filter(id => (BL.MODULES || []).some(m => m.id === id)).length;
      const pc = n => (S.total ? Math.round(100 * n / S.total) : 0);

      // the headline numbers, then coverage by area
      page.appendChild(h('div', { class: 'pg-sec' }, h('div', { class: 'pg-sec-h' }, h('h2', { text: P.title }), h('span', { class: 'small dim grow', text: P.version || '' })),
        BL.ui.tiles([BL.ui.tile({ id: 'map-t-items', label: 'Items listed', value: String(S.total) }),
          BL.ui.tile({ id: 'map-t-covered', label: 'Covered, written', value: S.covered + ' / ' + S.total, sub: pc(S.covered) + '% of the items', state: S.total && S.covered === S.total ? 'good' : '' }),
          BL.ui.tile({ id: 'map-t-planned', label: 'Covered, planned', value: S.planned + ' / ' + S.total, sub: pc(S.planned) + '% of the items' }),
          BL.ui.tile({ id: 'map-t-progress', label: 'Your progress through them', value: Math.round(100 * S.progress), unit: '%' }),
          path === 'teap' ? BL.ui.tile({ id: 'map-t-exam', label: 'Written-exam outcomes covered', value: S.examCovered + ' / ' + S.exam }) : null].filter(Boolean), { dense: true }),
        h('p', { class: 'small muted', id: 'map-count', text: nMods >= nPlan ? 'All ' + nPlan + ' planned modules are written.' : nMods + ' of the ' + nPlan + ' planned modules are written so far. A dashed module name is planned but not written yet.' })));
      const areaRows = P.areas.map(a => { let n = 0, c = 0, pl = 0; for (const tp of a.topics) for (const l of tp.los) { n++; const e = ix.idx[path][l.id]; if (e.mods.length) c++; if (e.mods.length || e.planned.length) pl++; } return { label: (path === 'teap' ? a.id + ': ' : '') + a.title, value: n ? c / n : 0, mark: n ? pl / n : 0, text: c + ' of ' + n, sub: pl > c ? (pl - c) + ' more in the plan' : '', title: c + ' of ' + n + ' covered by written modules; the tick is the share covered once the planned modules are written' }; });
      page.appendChild(BL.ui.panel('Coverage by area', [PG().bars(areaRows, { id: 'map-areabars', label: 'Coverage by area' }), h('p', { class: 'small dim' }, 'The bar is the share of items covered by modules that are written. The thin mark is the share covered once the planned modules exist.')], { id: 'map-coverage' }));
      if (path === 'teap' && P.exams) page.appendChild(BL.ui.callout('note', h('div', { class: 'stack', style: 'gap:6px' }, ['written', 'oral', 'practical'].map(k => P.exams[k] ? h('p', { class: 'small', text: P.exams[k] }) : null), P.exams.outside ? h('p', { class: 'small', text: P.exams.outside }) : null), { title: 'How the examinations use the outcomes', id: 'map-exams' }));
      if (P.note) page.appendChild(BL.ui.callout('note', h('p', { class: 'small', text: P.note })));

      // filters
      const areaBoxes = [], rows = [];
      let fState = 'all', fText = '';
      const shown = h('span', { class: 'small dim', id: 'map-shown', 'aria-live': 'polite' });
      const applyFilter = () => {
        let n = 0;
        for (const r of rows) { const okS = fState === 'all' || r.status === fState || (fState === 'gap' && r.status !== 'covered'); const okT = !fText || r.hay.indexOf(fText) >= 0; r.el.hidden = !(okS && okT); if (!r.el.hidden) n++; }
        shown.textContent = (fState === 'all' && !fText) ? '' : n + ' of ' + rows.length + ' items shown';
        for (const b of areaBoxes) if (b.sync) b.sync();
      };
      const fseg = BL.ui.seg({ id: 'map-filter', label: 'Show', items: [['all', 'All items'], ['covered', 'Covered'], ['planned', 'Planned only'], ['gap', 'Not covered']], value: 'all', onChange: v => { fState = v; applyFilter(); } });
      const fsearch = h('input', { class: 'input', id: 'map-search', type: 'search', placeholder: 'Search item text or id', autocomplete: 'off', 'aria-label': 'Search the items' });
      fsearch.addEventListener('input', () => { fText = fsearch.value.trim().toLowerCase(); applyFilter(); });
      page.appendChild(h('div', { class: 'tut-bar' }, fseg, h('div', { class: 'tut-grow' }, BL.field('Search', fsearch, 'map-search')),
        h('div', { class: 'row' }, BL.ui.button({ id: 'map-open-all', label: 'Open all', size: 'small', onClick: () => areaBoxes.forEach(b => b.set(true)) }), BL.ui.button({ id: 'map-close-all', label: 'Close all', size: 'small', onClick: () => areaBoxes.forEach(b => b.set(false)) })), shown));

      for (const a of P.areas) {
        let n = 0, c = 0;
        for (const tp of a.topics) for (const l of tp.los) { n++; if (ix.idx[path][l.id].mods.length) c++; }
        const aid = String(a.id).replace(/\s+/g, '');
        const body = h('div', { class: 'stack map-body', style: 'gap:14px', id: 'map-body-' + aid }), first = a === P.areas[0];
        body.hidden = !first;
        const btn = h('button', { class: 'btn quiet small', type: 'button', id: 'map-area-' + aid, 'aria-expanded': String(first), text: first ? 'Close' : 'Open' });
        const set = on => { body.hidden = !on; btn.setAttribute('aria-expanded', String(on)); btn.textContent = on ? 'Close' : 'Open'; };
        btn.addEventListener('click', () => set(body.hidden));
        const box = { set: set };
        areaBoxes.push(box);
        const chips = [];
        if (path === 'teap') { if (a.exam) chips.push(h('span', { class: 'chip accent', text: 'Written exam' })); if (a.oral) chips.push(h('span', { class: 'chip', text: 'Oral' })); if (a.practical) chips.push(h('span', { class: 'chip', text: 'Practical' })); if (!a.exam) chips.push(h('span', { class: 'chip warn', text: 'Not in the written exams' })); }
        const myRows = [];
        for (const tp of a.topics) {
          const tb = h('div', { class: 'stack', style: 'gap:0' }, h('h4', { text: (path === 'teap' ? tp.id + '  ' : '') + tp.title }), tp.note ? h('p', { class: 'small muted', text: tp.note }) : null);
          let g = null;
          for (const l of tp.los) {
            const e = ix.idx[path][l.id];
            if (l.g && l.g !== g) { tb.appendChild(h('div', { class: 'map-g', text: l.g })); g = l.g; }
            const mods = h('div', { class: 'mods' });
            for (const mid of e.mods) { const m = (BL.MODULES || []).find(x => x.id === mid); mods.appendChild(h('a', { class: 'map-chip', href: '#module-' + mid, text: m ? m.title : mid })); }
            for (const mid of e.planned) if (e.mods.indexOf(mid) < 0) mods.appendChild(h('span', { class: 'map-chip plan', title: 'Planned, not written yet', text: ((BL.CURRICULA_PLAN[mid] || {}).title || mid) }));
            if (!e.mods.length && !e.planned.length) mods.appendChild(BL.ui.badge('No module', 'bad'));
            const info = h('div', null, h('span', { text: l.text }), ' ', path === 'teap' ? [h('span', { class: 'chip', title: 'Assessment evidence in the TEAP Handbook', text: l.ev }), l.exam ? [' ', h('span', { class: 'chip accent', text: 'Written' })] : null] : null);
            const row = h('div', { class: 'map-lo', 'data-lo': l.id }, h('div', { class: 'id', text: l.id }), info, mods);
            rows.push({ el: row, status: e.mods.length ? 'covered' : e.planned.length ? 'planned' : 'none', hay: (l.id + ' ' + l.text).toLowerCase() }); myRows.push(row);
            if (l.els && l.els.length) {
              const els = h('div', { class: 'map-els', hidden: true }, l.note ? h('p', { class: 'small', text: l.note }) : null, h('ul', { style: 'margin:0 0 0 18px' }, l.els.map(x => h('li', { 'data-el': x.id, text: x.text }))));
              const tg = h('button', { class: 'btn quiet small', type: 'button', 'aria-expanded': 'false', text: 'Elements (' + l.els.length + ')', on: { click: () => { els.hidden = !els.hidden; tg.setAttribute('aria-expanded', String(!els.hidden)); } } });
              info.appendChild(h('div', null, tg));
              row.appendChild(els);
            }
            tb.appendChild(row);
          }
          body.appendChild(tb);
        }
        const bar = PG().bar(n ? c / n : 0);
        wrap.appendChild(h('div', { class: 'card map-area', 'data-area': a.id },
          h('header', { on: { click: ev => { if (ev.target === btn) return; btn.click(); } } }, h('h3', { text: (path === 'teap' ? a.id + ': ' : '') + a.title }), h('div', { class: 'map-chips' }, chips, BL.ui.badge(c + ' of ' + n + ' covered', c === n ? 'good' : c ? 'accent' : 'bad'), btn), bar), body));
      }
      // what is not covered
      const un = S.uncovered;
      wrap.appendChild(BL.ui.panel('Not covered by any written module yet (' + un.length + ')', un.length ? [h('p', { class: 'small muted', text: 'These need a module that names them in its outcome list. Those marked planned have a module named for them in the syllabus plan that is not written yet.' }),
        h('ul', { class: 'small', style: 'margin:0 0 0 18px' }, un.map(u => h('li', { 'data-un': u.id }, h('code', { text: u.id }), ' ' + u.text + ' ', u.planned.length ? h('span', { class: 'chip', text: 'planned: ' + u.planned.map(p => (BL.CURRICULA_PLAN[p] || {}).title || p).join(', ') }) : BL.ui.badge('No module planned', 'bad'))))] : h('p', { class: 'small', text: 'Every item is covered by at least one module.' }), { id: 'map-uncovered' }));
      const unm = ix.unmapped.filter(m => !curRoles(path) || !Array.isArray(m.roles) || m.roles.some(r => curRoles(path).indexOf(r) >= 0));   // only modules that serve this curriculum's pathway
      if (path !== 'teap' && unm.length) wrap.appendChild(BL.ui.panel('Modules with no ' + P.title.split(' ')[0] + ' codes', [h('p', { class: 'small muted', text: 'These modules state where they sit in prose only.' }),
        h('ul', { class: 'small' }, unm.map(m => h('li', null, h('a', { href: '#module-' + m.id, text: m.title }), ': ' + (m.abr || 'no statement'))))], { id: 'map-unmapped' }));
      const bad = Object.keys(ix.unknown);
      if (path === 'teap' && bad.length) wrap.appendChild(BL.ui.callout('warn', h('p', { class: 'small', text: 'Modules citing identifiers that are not in the framework data: ' + bad.map(m => m + ' (' + ix.unknown[m].join(', ') + ')').join('; ') + '.' }), { id: 'map-unknown' }));
    }, leave() {},
  };

  // ================= tutorials written for this file =================
  BL.addTutorial({ id: 'attenlead', title: 'Attenuation of cobalt gamma rays by lead', area: 'physics', level: 1, minutes: 25,
    summary: 'Measure how much of a narrow gamma beam gets through 1 cm of lead on the bench, turn it into an attenuation coefficient and a half-value layer, and use that to size a shield.',
    modules: ['photons'], needs: 'The exponential law of attenuation, I = I<sub>0</sub> e<sup>−μx</sup>.',
    steps: [
      { h: 'Open the experiment and read the open beam', go: ['bench-atten', 'Open the attenuation bench'],
        body: '<p>The bench holds a thin photon beam, a slab and a small collector far behind it. The collector sees almost only photons that went straight through, which is what <b>narrow-beam</b> geometry means. The source is 0.662 MeV (the line of caesium-137). The slab starts as 1 cm of lead.</p><p>First erase the lead (choose the eraser tool and drag over the slab), press Run and let it reach 300 000 histories. In the Regions panel read the <b>share of beam energy</b> at the collector.</p>',
        ask: { q: 'With no slab, what share of the beam energy reaches the collector?', ans: 99.7, tol: 0.5, unit: '%', why: '<p>Almost all of it. The collector is a little wider than the beam, so the open reading is close to, but not exactly, 100%. What matters is that you use this reading, not 100%, as the reference when you form a ratio: any small loss that is common to both runs then cancels.</p>' } },
      { h: 'Put the lead back and measure the transmitted share',
        body: '<p>Rebuild the slab: the lead tool, from 12 to 13 cm along the beam, across the full height of the beam (the original scene has it). Alternatively reload the experiment from the list to restore it. Run to 300 000 histories again and read the share at the collector.</p><p>The Monte Carlo uncertainty is shown next to the reading: it is a few tenths of a percent of the reading, so your value will differ from mine by about that much.</p>',
        ask: [{ q: 'With the 1 cm lead slab, what share of the beam energy reaches the collector?', ans: 28.6, tol: 1.0, unit: '%', why: '<p>About 29%. Lead is dense (11.35 g/cm³) and 1 cm of it is nearly two half-value layers for this energy.</p>' },
          { q: 'Transmission T = (share with the slab) ÷ (share without it). What is T?', ans: 0.287, tol: 0.01, why: '<p>T is dimensionless. Dividing by the open reading removes anything that is the same in both runs.</p>' }] },
      { h: 'The attenuation coefficient and the half-value layer',
        body: '<p>For a narrow beam T = e<sup>−μx</sup>, so μ = −ln(T) ÷ x with x the slab thickness. The half-value layer is the thickness that halves the beam: HVL = ln 2 ÷ μ.</p>',
        ask: [{ q: 'Calculate μ for lead at this energy from your transmission and x = 1 cm.', ans: 1.25, tol: 0.05, unit: 'cm⁻¹', why: '<p>μ = −ln(0.287) ÷ 1 cm ≈ 1.25 cm⁻¹. The simulator\'s own attenuation table gives 1.26 cm⁻¹ at this energy (see the Data page); a few photons that scatter in the slab and still reach the collector make the measured value a little lower. That small difference is the first hint that no real geometry is perfectly narrow-beam.</p>' },
          { q: 'Calculate the half-value layer of lead at this energy.', ans: 0.555, tol: 0.03, unit: 'cm', why: '<p>HVL = 0.693 ÷ 1.25 cm⁻¹ ≈ 0.55 cm.</p>' }] },
      { h: 'A shield for a thousandth, then a harder beam',
        body: '<p>A shielding question that is solved with the numbers you now have. Use μ = 1.26 cm⁻¹ for lead at 0.662 MeV.</p>',
        ask: [{ q: 'What thickness of lead, in narrow-beam geometry, reduces this beam to 1% (a factor of 100)?', ans: 3.66, tol: 0.15, unit: 'cm', why: '<p>x = ln(100) ÷ μ = 4.605 ÷ 1.26 cm⁻¹ = 3.65 cm, which is 6.6 half-value layers. A real shield must also allow for scatter that the narrow-beam figure leaves out (broad-beam build-up, the next experiment on the bench), so this is a lower bound.</p>' },
          { q: 'Now change the source energy to 1.25 MeV (the mean of the two cobalt-60 lines), keep 1 cm of lead and run again. What share reaches the collector?', ans: 51.8, tol: 1.5, unit: '%', why: '<p>About 52%: the harder beam passes much more easily, so the half-value layer is about 1.06 cm. In lead the photoelectric effect falls off steeply with energy, and at these energies Compton scattering takes over as the main process, which has a much lower coefficient.</p>' },
          { q: 'Why is the half-value layer in lead longer at 1.25 MeV than at 0.662 MeV, and why does the coefficient not simply fall in proportion to the energy?', model: '<p>The coefficient is the sum of photoelectric, Compton and pair-production parts. The photoelectric part, which dominates in a high-Z material at low energy, falls roughly as E<sup>−3</sup> and so drops quickly. The Compton part, per electron, falls only slowly with energy, so it takes over and the total flattens. Pair production only begins above 1.022 MeV and is still small at 1.25 MeV. The coefficient therefore falls by a factor of about two for a doubling of energy here, not by the factor of eight a pure photoelectric law would give.</p>' }] },
    ],
    wrap: '<p><b>Take away.</b> Narrow-beam transmission is the ratio of two readings, and μ and the half-value layer follow from it with one logarithm. You also met the limits of the idea: a measurement always carries a little scatter, and a shield is sized with the broad-beam situation in mind.</p><p>What a real measurement adds: a collimated source and detector, a check of the narrow-beam condition (the reading must not change when the collimators are tightened), and a thickness series rather than one slab, so that the slope of ln(T) against x gives μ with an uncertainty.</p>',
    refs: [['podgorsak', 'Chapter 1'], ['attix', 'the chapters on photon interactions and attenuation coefficients'], ['johns', 'the chapters on the interactions of photons with matter']] });

  BL.addTutorial({ id: 'pddmv6', title: 'The depth-dose curve of a 6 MV photon beam', area: 'beams', level: 1, minutes: 35,
    summary: 'Run a 6 MV beam into water on the bench, read the depth of maximum dose, the dose at 5, 10 and 20 cm and the beam quality index, and test the Mayneord factor against a second source distance.',
    modules: ['photonbeams'], needs: 'Percentage depth dose (PDD) as the dose at depth divided by the dose at the depth of maximum.',
    steps: [
      { h: 'Set up the beam and run it', go: ['bench-pdd', 'Open the depth-dose bench'],
        body: '<p>The bench loads a 6 MV spectrum from a point source 100 cm from the surface of a water phantom. The field is a strip 5 cm wide, which scatters about like an 8.5 × 8.5 cm² field because the bench is a two-dimensional slice. Leave the source settings alone and press Run. The run needs 6 million histories for a smooth curve; that takes a few minutes on a typical computer, and you can read the numbers sooner at 2 million if you accept more scatter.</p><p>The depth-dose chart normalises the maximum to 100%. The depth of maximum is a broad flat peak, so its reading moves by a few millimetres from run to run.</p>',
        ask: { q: 'At what depth, in water, does the dose reach its maximum?', ans: 1.7, tol: 0.5, unit: 'cm', why: '<p>For a 6 MV beam the maximum is at about 1.5 to 1.7 cm in clinical beams, and the simulator gives the same range. The curve is flat there, which is why the reading is uncertain by a few millimetres.</p><p>The build-up comes from secondary electrons set in motion by photons: they carry their energy forward, so the dose rises until the number of electrons stopping equals the number being set in motion.</p>' } },
      { h: 'Read the dose at 10 cm and 20 cm',
        body: '<p>The depth-dose panel gives the dose at set depths as a percentage of the maximum. Take the values at 5 cm, 10 cm and 20 cm, with the run at the full number of histories.</p>',
        ask: [{ q: 'What is the percentage depth dose at 10 cm?', ans: 66.8, tol: 2.0, unit: '%', why: '<p>A typical 6 MV beam for a 10 × 10 cm² field gives about 67% at 10 cm, which is what you should find. The dose at depth falls because of attenuation of the primary beam and the inverse-square fall-off, partly offset by scatter.</p>' },
          { q: 'What is the percentage depth dose at 20 cm?', ans: 38.5, tol: 2.0, unit: '%', why: '<p>Between 10 and 20 cm the dose falls by a factor of about 0.58, which is the combined effect of attenuation and divergence over that 10 cm.</p>' }] },
      { h: 'Beam quality',
        body: '<p>Reference dosimetry specifies the quality of a photon beam by the ratio of the doses at 20 cm and 10 cm depth. The panel shows the ratio D(20) ÷ D(10). Dosimetry protocols convert that ratio to the index TPR<sub>20,10</sub> with an empirical relation, TPR<sub>20,10</sub> = 1.2661 × (D<sub>20</sub> ÷ D<sub>10</sub>) − 0.0595, which holds for a 10 × 10 cm² field and a fixed source-to-chamber distance.</p>',
        ask: [{ q: 'What is the dose ratio D(20) ÷ D(10) from your run?', ans: 0.577, tol: 0.025, why: '<p>A ratio near 0.58 is typical of 6 MV beams. Stiffer (higher energy) beams give a higher ratio because they attenuate less.</p>' },
          { q: 'Calculate TPR<sub>20,10</sub> from your ratio with the relation above.', ans: 0.671, tol: 0.03, why: '<p>1.2661 × 0.577 − 0.0595 = 0.671. A 6 MV beam has TPR<sub>20,10</sub> of about 0.67, and this single number picks the chamber correction factor k<sub>Q</sub> in a protocol. The relation is a fit to measured beams, not a law, which is why it carries a stated field size and distance.</p>' }] },
      { h: 'The Mayneord factor',
        body: '<p>Move the source closer to the phantom: set the source distance (SSD) to 80 cm. The beam is the same, but the percentage depth dose changes because of the inverse-square law. The <b>Mayneord factor</b> predicts the change by correcting for the inverse-square law alone: PDD<sub>2</sub> = PDD<sub>1</sub> × [(f<sub>2</sub> + d<sub>m</sub>) ÷ (f<sub>2</sub> + d)]² ÷ [(f<sub>1</sub> + d<sub>m</sub>) ÷ (f<sub>1</sub> + d)]², where f is the SSD, d the depth and d<sub>m</sub> the depth of maximum dose.</p>',
        ask: [{ q: 'Predict the PDD at 10 cm for SSD 80 cm, starting from 66.8% at SSD 100 cm with d<sub>m</sub> = 1.7 cm.', ans: 64.4, tol: 0.3, unit: '%', why: '<p>The factor is [(81.7 ÷ 90)² ÷ (101.7 ÷ 110)²] = 0.8240 ÷ 0.8548 = 0.964, so 66.8 × 0.964 = 64.4%.</p>' },
          { q: 'Now run the bench at SSD 80 cm and read the dose at 10 cm. What do you get?', ans: 64.5, tol: 2.0, unit: '%', why: '<p>Your reading should agree with the prediction within the statistical scatter. The Mayneord factor ignores how the scatter changes with the source distance, so for large changes of distance it becomes less exact.</p>' }] },
      { h: 'Field size', ask: { q: 'Widen the field (the width setting) and run again. Does the dose at 10 cm rise or fall, and why? Say what happens to the depth of maximum.', model: '<p>The dose at depth rises. A wider field puts more scattered photons into the axis from the volume around it, and the scatter matters more at depth, where the primary beam has been attenuated, than near the surface. The percentage depth dose therefore rises with field size, more so for lower energies. The depth of maximum falls slightly, because more low-energy scatter and more electrons from the collimating system contribute near the surface.</p>' },
        body: '<p>Use a field width of 2 cm and one of 8 cm and compare the readings at 10 cm with the 5 cm field. Keep the number of histories the same.</p>' },
    ],
    wrap: '<p><b>Take away.</b> A 6 MV beam peaks at about 1.5 to 1.7 cm, delivers about two thirds of the maximum dose at 10 cm, and has a TPR<sub>20,10</sub> of about 0.67. The percentage depth dose depends on source distance, through the inverse-square law that the Mayneord factor corrects, and on field size, through scatter.</p><p>What a real measurement adds: a scanning water tank with a small chamber positioned at its effective point of measurement, a correction for the change of stopping-power ratio with depth, and a check of the setup with a level and the light field. A strip field on a two-dimensional bench is only a stand-in for a square field.</p>',
    refs: [['podgorsak', 'Chapter 6'], ['khan', 'the chapters on percentage depth dose and dose calculation'], ['trs398', 'the section on beam quality specification']] });

  BL.addTutorial({ id: 'chamberfano', title: 'Cavity theory: the Fano test and a slab cavity', area: 'dosimetry', level: 2, minutes: 40,
    summary: 'Use the chamber lab to run the Fano test on the transport engine, then measure the ratio of dose to water and dose to air in a thin air cavity in cobalt-60 and compare it with the stopping-power ratio of cavity theory.',
    modules: ['ionchambers'], needs: 'Bragg-Gray cavity theory, and the stopping-power ratio as the quantity that converts dose in a gas to dose in water.',
    steps: [
      { h: 'The Fano test', go: ['chamber', 'Open the chamber lab'],
        body: '<p>On the chamber lab page choose the tab <b>Cavities on the bench</b>, then Experiment: <b>Fano test</b>, electron energy <b>1 MeV</b>, gap <b>2 mm</b>. Electrons are created uniformly in a wall of water around a gap of water at the density of air. Run to 3 million histories (about a minute) and read the dose in the gas divided by the dose in the wall.</p>',
        ask: { q: 'What is the ratio of dose in the gas to dose in the wall?', ans: 1.0, tol: 0.02, why: '<p>The Fano theorem says that when the wall and the gas differ only in density, the electron fluence is the same in both, and so the dose per unit mass is the same: the ratio is exactly 1. A code that cannot reproduce 1 is not transporting electrons correctly across the boundary. This engine passes to about 1 to 2%, and the uncertainty beside the reading (about 0.4% after 3 million histories) tells you how well you have measured it.</p>' } },
      { h: 'A slab cavity of air in water',
        body: '<p>Choose Experiment: <b>Slab cavity</b>, beam <b>Cobalt-60</b>, cavity gas <b>Air</b>, wall <b>None</b>, gap <b>2 mm</b>. A wide photon beam crosses water with a thin air gap. The gap is so thin that the electrons crossing it are those of the water: a Bragg-Gray cavity. First read the prediction of cavity theory from the panel without running anything: the Spencer-Attix water-to-air stopping-power ratio.</p>',
        ask: { q: 'What is the Spencer-Attix stopping-power ratio, water to air, shown by the page for cobalt-60?', ans: 1.13, tol: 0.01, why: '<p>About 1.13 for cobalt-60; accepted values in the dosimetry protocols are close to 1.13 as well. The ratio is the mass collision stopping power of water divided by that of air, averaged over the electron spectrum. It is above 1 because water is the denser electron material per unit mass, so more energy is lost per gram in water.</p>' } },
      { h: 'Measure the ratio and compare',
        body: '<p>Run the experiment to 8 million histories (a couple of minutes, depending on the computer). The page gives the dose to water divided by the dose to the air cavity, with its uncertainty.</p>',
        ask: [{ q: 'What ratio of dose to water to dose to the cavity gas does the run give?', ans: 1.13, tol: 0.05, why: '<p>With enough histories the ratio is the stopping-power ratio, to within the statistical uncertainty of the run. At a million histories the uncertainty is about 3%, which is why this step needs a long run: the cavity is small and few interactions happen in it.</p>' },
          { q: 'Change the cavity gas to water gas (water at the density of air) and run again. What ratio do you expect, to two decimal places, and why?', model: '<p>1.00. The cavity then has the same atomic composition as the wall, differing only in density, which is the Fano condition for the electron fluence. The dose to the gas equals the dose to water, whatever the stopping-power ratio of air and water, so the ratio of the two doses is one. This is the same result as the first step, reached with a photon beam instead of an electron source.</p>' }] },
      { h: 'What a real chamber adds',
        body: '<p>Choose Experiment: <b>Farmer-type chamber</b> and read the explanation on the page. The ratio of dose to water to the chamber reading, divided by the stopping-power ratio, is the overall perturbation. Do not run this one to a long time unless you wish: the cavity is small and nearly empty.</p>',
        ask: { q: 'Name three effects that make a real chamber differ from a perfect Bragg-Gray cavity, and say which one a graphite wall chiefly addresses.', model: '<p>The wall is not water, so the electrons that reach the gas come partly from a different material (the wall perturbation, addressed by choosing a wall that is close to water or air in atomic number, such as graphite). The central electrode is a different material and disturbs the electron fluence. The cavity displaces water, so the fluence at the centre differs from the fluence at the same point in undisturbed water (the displacement or gradient correction). A finite cavity is also not infinitely thin, so the Bragg-Gray condition holds only approximately.</p>' } },
    ],
    wrap: '<p><b>Take away.</b> The Fano test checks that a transport code conserves electron fluence across a boundary, and cavity theory then turns the reading of a gas cavity into dose to water with the stopping-power ratio. For cobalt-60 that ratio is about 1.13 for air.</p><p>What a real measurement adds: a calibrated electrometer and chamber, the corrections for temperature and pressure, polarity and recombination, and the chamber-specific perturbation factors that these cavity calculations give you a feel for. Calibration of an actual beam follows a protocol (see the reference dosimetry tab of the chamber lab).</p>',
    refs: [['attix', 'the chapters on cavity theory'], ['trs398', ''], ['tg51', ''], ['podgorsak', 'Chapter 9']] });

  // ---------- exposed for tests ----------
  BL.learn = { curKeys: curKeys, curRoles: curRoles, parseNum: parseNum, check: check, refreshBar: refreshBar, citers: citers, citedKeys: citedKeys, planFor: planFor, mapIndex: mapIndex, mapStats: mapStats, stepDone: stepDone };
})();
