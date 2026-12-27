/* Beamline Lab, Learn area: the tutorial list and runner (#tutorials, #tutorial-<id>), the reading library and reading
 * plan (#library, #library-plan-<area>), and the curriculum map (#map, #map-<curriculum>). A step that sends the trainee to a lab
 * is published to that lab's guide strip (BL.ui.guide); see syncGuide.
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
  // id: what changed in the record r, which is read again just before (a tutorial's id, _f, _back, or a list of them). Only that is laid
  // over what another window has saved meanwhile, so two tutorials can be worked through in two windows.
  const save = (r, id) => BL.store.set('tutorials', r, id);
  function rec() {
    let r = BL.store.get('tutorials', null);
    if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
    if (!r._f || typeof r._f !== 'object') r._f = {};
    if (BL.store.get('tutorials', null) !== r) save(r, '_f');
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
      x.where ? h('div', { class: 'tut-where', text: 'Where: ' + x.where }) : null);
  };

  // The look of the three pages. Every size, colour and space is a token; no timing stands here (the step's slide-in is a class,
  // tut-enter-next or tut-enter-prev, whose movement belongs to 94-motion.css).
  BL.addStyle('learn', `
    /* shared: a column with the page's gap, a strip of tiles on paper, a bar of filters, the head of a group that opens */
    .lrn-flow { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
    .lrn-tiles.ui-tiles { display: flex; flex-wrap: wrap; gap: 0; margin: 0; clip-path: none; border: 0; border-radius: var(--r); background: var(--surface); box-shadow: var(--e0); overflow: hidden; }
    .lrn-tiles.ui-tiles[hidden] { display: none; }
    .lrn-tiles > .ui-tile { flex: 1 1 150px; margin: -1px 0 0 -1px; padding: var(--sp-3) var(--sp-4); border: 0; border-top: 1px solid var(--line); border-left: 1px solid var(--line); }
    .lrn-tiles .ui-tile-num { font-size: var(--t-xl); }
    .lrn-paper { background: var(--surface); border-radius: var(--r); box-shadow: var(--e0); min-width: 0; }
    .lrn-filters { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-3); padding: var(--sp-4); }
    .lrn-bar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-3) var(--sp-4); min-width: 0; }
    .lrn-bar > * { min-width: 0; max-width: 100%; }
    .lrn-bar > .ui-field:not(.ui-togglef) { flex: 1 1 170px; }
    .lrn-bar > .lrn-grow { flex: 2 1 260px; }
    .lrn-grow > .field { gap: 6px; } .lrn-grow > .field > label { display: flex; align-items: center; min-height: 22px; margin: 0; font-size: var(--t-m); letter-spacing: .02em; }
    .lrn-checks { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-5); min-width: 0; }
    .lrn-checks > .btn { margin-left: auto; }
    .lrn-find { position: relative; display: block; }
    .lrn-find > .ui-icon { position: absolute; left: var(--sp-3); top: 50%; margin-top: -8px; color: var(--ink-3); pointer-events: none; }
    .lrn-find > .input { padding-left: calc(var(--sp-6) + var(--sp-1)); }
    .lrn-count { margin: 0; max-width: none; font-size: var(--t-s); color: var(--ink-2); }
    .lrn-note { margin: 0; max-width: 72ch; font-size: var(--t-s); color: var(--ink-3); }
    .lrn-line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-1) var(--sp-5); }
    .grp { min-width: 0; }
    .grp-t { margin: 0; font-size: inherit; }
    .grp-h { display: flex; align-items: center; gap: var(--sp-3); width: 100%; min-height: 48px; padding: var(--sp-2) var(--sp-4) var(--sp-2) var(--sp-3); border: 0; border-radius: var(--r); background: none; color: var(--ink); text-align: left; cursor: pointer; font: var(--w-head) var(--t-l)/var(--lh-head) var(--font-b); }
    .grp-h:hover { background: var(--surface-2); }
    .grp-h > .ui-icon { flex: none; color: var(--ink-3); }
    .grp-h[aria-expanded="true"] > .ui-icon { transform: rotate(90deg); }
    .grp-name { min-width: 0; overflow-wrap: anywhere; }
    .grp-n { margin-left: auto; font: var(--w-body) var(--t-s)/var(--lh-head) var(--font-b); color: var(--ink-3); text-align: right; }
    .grp-b { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-3); min-width: 0; }
    .grp-b[hidden] { display: none; }
    .grp-more { align-self: flex-start; }
    .tut-body sub, .tut-body sup, .lib-list sub, .lib-list sup, .map-lo sub, .map-lo sup { font-size: max(var(--t-xs), .8em); line-height: 0; }

    /* the list of tutorials */
    .tut-resume { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); padding: var(--sp-2) var(--sp-2) var(--sp-2) var(--sp-4); }
    .tut-resume > p { flex: 1 1 240px; margin: 0; max-width: none; color: var(--ink-2); }
    .tut-resume b { color: var(--ink); font-weight: var(--w-head); }
    .tut-list { display: flex; flex-direction: column; min-width: 0; }
    .tut-list > .grp { border-top: 1px solid var(--line); }
    .tut-list .grp-b { padding: var(--sp-1) 0 var(--sp-5); }
    .items > [hidden] { display: none; }

    /* a tutorial: the text column, the steps beside it (on the right while there is one side column, on the left at the wide sizes),
       and what to know before the first step. Below 900 px the steps are a row of numbers above the text. */
    #tut-page > .rd-head, #tut-page > .rd-grid { display: grid; grid-template-columns: minmax(0, calc(700px * var(--ts))); justify-content: center; column-gap: var(--sp-6); max-width: none; }
    #tut-page > .rd-head { gap: var(--sp-2) var(--sp-6); margin-bottom: var(--sp-5); }
    #tut-page > .rd-head > * { grid-column: 1; grid-row: auto; min-width: 0; }
    #tut-page > .rd-head > .rd-lead { color: var(--ink-2); }
    #tut-page > .rd-grid { row-gap: var(--sp-4); align-items: start; }
    #tut-page .rd-body { max-width: none; min-width: 0; }
    #tut-page .rd-side { display: block; position: static; padding: 0; border: 0; }
    #tut-page .rd-side[hidden], #tut-page .rd-spine[hidden] { display: none; }
    .tut-needs { font-size: var(--t-s); line-height: var(--lh); color: var(--ink-2); }
    .tut-needs .ui-disc-body { padding: var(--sp-3) var(--sp-4) var(--sp-4); }
    .tut-needs .ui-disc-body p { margin: 0; max-width: 68ch; }
    .tut-spine { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-3); min-width: 0; }
    .tut-progress { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: var(--sp-2) var(--sp-3); font-size: var(--t-s); color: var(--ink-2); }
    .tut-progress .bar { grid-column: 1 / -1; height: 4px; }
    .tut-progress .bar > i { background: var(--path); }
    .tut-progress b { font-weight: var(--w-head); color: var(--ink); }
    .tut-left { font-size: var(--t-xs); color: var(--ink-3); }
    #tut-page .tut-rail { display: flex; flex-wrap: wrap; gap: var(--sp-1); margin: 0; padding: 0; list-style: none; }
    .tut-step-picker { display: none; }
    #view[data-tier="compact"] #tut-page .tut-rail { display: none; }
    #view[data-tier="compact"] .tut-step-picker { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--sp-2); }
    .tut-step-picker select { min-width: 0; width: 100%; text-overflow: ellipsis; }
    .tut-rail li { margin: 0; max-width: none; }
    .tut-rail button { display: grid; place-items: center; min-width: 36px; min-height: 36px; padding: 0; border: 0; border-radius: var(--r-s); background: none; color: var(--ink-2); font: inherit; font-size: var(--t-s); line-height: var(--lh-head); text-align: left; cursor: pointer; }
    .tut-rail button:hover { background: var(--surface-2); color: var(--ink); }
    .tut-rail .n { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--path-rest); font: var(--w-num) var(--t-s)/1 var(--font-m); color: var(--ink-2); }
    .tut-rail .lb { display: none; }
    .tut-rail button.done .n { border-radius: var(--r-s); background: var(--path); box-shadow: none; color: var(--on-accent); }
    .tut-rail button[aria-current="step"] { background: var(--here); color: var(--ink); }
    .tut-rail button[aria-current="step"] .n { box-shadow: inset 0 0 0 2px var(--path); color: var(--ink); }
    #view:is([data-tier="compact"], [data-tier="medium"]) #tut-page[data-at="step"] .rd-lead { display: none; }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page > :is(.rd-head, .rd-grid) { grid-template-columns: minmax(0, calc(700px * var(--ts))) 256px; }
    #view:is([data-tier="wide"], [data-tier="ultra"]) #tut-page > :is(.rd-head, .rd-grid) { grid-template-columns: 256px minmax(0, calc(700px * var(--ts))) 256px; }
    #view[data-tier="expanded"] #tut-page > .rd-grid { grid-template-rows: auto 1fr; }
    #view[data-tier="expanded"] #tut-page .rd-body { grid-column: 1; grid-row: 1 / 3; }
    #view[data-tier="expanded"] #tut-page .rd-spine { grid-column: 2; grid-row: 1; }
    #view[data-tier="expanded"] #tut-page .rd-side { grid-column: 2; grid-row: 2; }
    #view[data-tier="expanded"] #tut-page .rd-spine:not(:has(~ .rd-side:not([hidden]))) { grid-row: 1 / 3; }
    #view:is([data-tier="wide"], [data-tier="ultra"]) #tut-page > .rd-head > * { grid-column: 2; }
    #view:is([data-tier="wide"], [data-tier="ultra"]) #tut-page .rd-spine { grid-column: 1; grid-row: 1; }
    #view:is([data-tier="wide"], [data-tier="ultra"]) #tut-page .rd-body { grid-column: 2; grid-row: 1; }
    #view:is([data-tier="wide"], [data-tier="ultra"]) #tut-page .rd-side { grid-column: 3; grid-row: 1; }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page .rd-spine { position: sticky; top: calc(var(--top-h) + var(--sp-5)); max-height: calc(100dvh - var(--top-h) - var(--sp-6)); overflow: auto; scrollbar-width: thin; }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page .tut-rail { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0; }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page .tut-rail button { display: grid; grid-template-columns: 28px minmax(0, 1fr); place-items: center start; gap: var(--sp-3); width: 100%; min-height: 40px; padding: var(--sp-1) var(--sp-2); border-left: 2px solid var(--line); border-radius: 0 var(--r-s) var(--r-s) 0; }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page .tut-rail button[aria-current="step"] { border-left-color: var(--accent); font-weight: var(--w-head); }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page .tut-rail button:focus-visible { outline-offset: calc(-1 * var(--focus-w)); }
    #view:is([data-tier="expanded"], [data-tier="wide"], [data-tier="ultra"]) #tut-page .tut-rail .lb { display: block; overflow-wrap: anywhere; }

    /* one step */
    .tut-step > .wb-eyebrow { margin: 0 0 var(--sp-2); }
    #tut-page .tut-body h2 { margin: 0 0 var(--sp-3); font-size: var(--t-2xl); line-height: var(--lh-head); scroll-margin-top: calc(var(--top-h) + var(--sp-4)); }
    #tut-page .tut-body h2:focus-visible { outline-offset: 2px; }
    .tut-step .prose, .tut-done .prose { max-width: none; }
    .tut-goto { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); margin-top: var(--sp-4); }
    .tut-goto > p { flex: 1 1 260px; margin: 0; font-size: var(--t-s); line-height: var(--lh); color: var(--ink-3); }
    .tut-ask { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; margin-top: var(--sp-4); padding: var(--sp-4); border-radius: var(--r); background: var(--surface); box-shadow: var(--e0); font-size: var(--t-m); line-height: var(--lh); }
    .tut-ask .q-stem { font-size: var(--t-l); font-weight: var(--w-head); line-height: var(--lh); }
    .tut-ask .q-stem > p { margin: 0; }
    .tut-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); }
    .tut-ask .input-unit { flex: 0 1 220px; } .tut-ask .input.num { max-width: 220px; }
    .tut-ask input[aria-invalid="true"] { border-color: var(--bad); }
    .tut-fb { display: flex; flex-direction: column; gap: var(--sp-3); } .tut-fb:empty, .tut-err-box:empty { display: none; }
    .tut-why { padding-top: var(--sp-3); border-top: 1px solid var(--line); font-size: var(--t-m); }
    .tut-err { margin: 0; color: var(--bad); font-size: var(--t-s); }
    .tut-quiet { margin: 0; font-size: var(--t-s); color: var(--ink-3); }
    .tut-compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-3); }
    .tut-cmp-col, .tut-model { min-width: 0; padding: var(--sp-3); border-radius: var(--r-s); background: var(--surface-2); font-size: var(--t-m); overflow-wrap: anywhere; }
    .tut-cmp-col .legend { margin-bottom: var(--sp-1); }
    .tut-mine { white-space: pre-wrap; margin: 0; }
    @media (max-width: 767px) { .tut-compare { grid-template-columns: minmax(0, 1fr); } }
    .tut-text { width: 100%; min-height: 96px; padding: var(--sp-2) var(--sp-3); border: 1px solid var(--line-ctl); border-radius: var(--r-s); background: var(--surface); color: var(--ink); font: inherit; }
    .tut-nav { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); margin-top: var(--sp-5); padding-top: var(--sp-4); border-top: 1px solid var(--line); }
    .tut-nav .tut-then { flex: 1 1 160px; margin: 0; font-size: var(--t-s); line-height: var(--lh-head); color: var(--ink-3); text-align: right; }
    .tut-nav > .end { margin-left: auto; }
    #view[data-tier="compact"] .tut-nav .tut-then { flex-basis: 100%; order: 3; text-align: left; }
    #view[data-tier="compact"] .tut-nav #tut-next { margin-left: auto; }
    .tut-nav .btn { white-space: normal; }

    /* the last page of a tutorial */
    .tut-done { display: flex; flex-direction: column; gap: var(--sp-5); }
    .tut-done-head { display: flex; align-items: center; gap: var(--sp-4); }
    .tut-done-head h2 { margin: 0; }
    .tut-done-mark { flex: none; display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: var(--good-bg); color: var(--good); }
    .tut-done-stats { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-5); font-size: var(--t-s); color: var(--ink-2); }
    .tut-done-stats b { font: var(--w-num) var(--t-s)/var(--lh-head) var(--font-m); color: var(--ink); }
    .tut-part { display: flex; flex-direction: column; gap: var(--sp-2); min-width: 0; }
    .tut-body .tut-part > h3, .tut-body .ui-panel-title { margin: 0; font-size: var(--t-l); }
    .tut-next { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: var(--sp-3); }
    .tut-next-i { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: var(--sp-1) var(--sp-3); align-items: start; align-content: start; padding: var(--sp-3); border: 0; border-radius: var(--r); background: var(--surface); box-shadow: var(--e0); color: var(--ink); text-align: left; text-decoration: none; font: inherit; font-size: var(--t-m); line-height: var(--lh-head); cursor: pointer; }
    .tut-next-i:hover { background: var(--surface-2); color: var(--ink); }
    .tut-next-i .ic { grid-row: 1 / 3; color: var(--ink-2); }
    .tut-next-i b { font-weight: var(--w-head); } .tut-next-i .small { grid-column: 2; font-size: var(--t-xs); line-height: var(--lh); color: var(--ink-3); }
    .tut-refs { margin: 0; padding-left: var(--sp-5); font-size: var(--t-m); line-height: var(--lh); }
    .tut-refs > li { max-width: none; } .tut-refs > li + li { margin-top: var(--sp-2); }
    .tut-where { font-size: var(--t-s); color: var(--ink-3); }

    /* a page without a guide strip of its own: the step as a line in the page (it stands in the flow and covers nothing) */
    .tut-return { margin-block: var(--sp-3); }
    .tut-return .ms-bar > .end { flex: none; display: flex; align-items: center; margin-left: auto; }
    #view[data-tier="compact"] .tut-return .ms-badge { display: none; }
    #view[data-tier="compact"] .tut-return.ms-dock .ms-bar { row-gap: var(--sp-1); }
    .tut-return .ui-disc { border: 0; border-top: 1px solid var(--line); border-radius: 0; background: none; }
    .ms-step-b .tut-ask, .tut-return .tut-ask { background: var(--surface-2); box-shadow: none; }
    .ms-step-b .tut-ask :is(.tut-cmp-col, .tut-model), .tut-return .tut-ask :is(.tut-cmp-col, .tut-model) { background: var(--surface); }

    /* the library */
    .lib-list { list-style: none; margin: 0; padding: 0; }
    .lib-list > li { margin: 0; max-width: none; }
    .lib-groups > .grp + .grp { border-top: 1px solid var(--line-2); }
    .lib-groups .grp-b { gap: 0; }
    .lib-groups .grp-more { margin: var(--sp-3) var(--sp-4) var(--sp-4); }
    .lib-entry { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--sp-1) var(--sp-4); align-items: baseline; padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); min-width: 0; overflow-wrap: anywhere; }
    .lib-entry > * { grid-column: 1 / -1; min-width: 0; }
    .lib-entry > .lib-cite { grid-column: 1; margin: 0; max-width: 96ch; font-size: var(--t-m); line-height: var(--lh); }
    .lib-entry > .item-state { grid-column: 2; }
    .lib-cite b { font-weight: var(--w-head); }
    .lib-state-no { color: var(--ink-2); }
    .lib-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-4); font-size: var(--t-xs); line-height: var(--lh); color: var(--ink-3); }
    .lib-free { color: var(--good); }
    .lib-cb > summary { display: inline-flex; align-items: center; min-height: 24px; cursor: pointer; font-size: var(--t-xs); color: var(--ink-2); text-decoration: underline; text-underline-offset: var(--sp-0); text-decoration-color: var(--line-ctl); list-style: none; }
    .lib-cb > summary::-webkit-details-marker { display: none; }
    .lib-cb > summary:hover { color: var(--accent); }
    .lib-cited { display: grid; gap: var(--sp-1); margin: var(--sp-1) 0; padding: 0; list-style: none; font-size: var(--t-s); line-height: var(--lh); color: var(--ink-2); }
    .lib-cited > li { margin: 0; max-width: 72ch; }
    .lib-chapters { margin: var(--sp-1) 0 0; padding-left: var(--sp-5); font-size: var(--t-s); line-height: var(--lh); }
    .lib-plan > .lib-entry { grid-template-columns: 3ch minmax(0, 1fr) auto; }
    .lib-plan > .lib-entry > * { grid-column: 2 / -1; } .lib-plan > .lib-entry > .lib-cite { grid-column: 2; } .lib-plan > .lib-entry > .item-state { grid-column: 3; }
    .lib-plan > .lib-entry > .lib-num { grid-column: 1; font: var(--w-num) var(--t-s)/var(--lh) var(--font-m); color: var(--ink-3); }
    .lib-plan > .lib-entry:first-child { border-top: 0; }
    .lib-plan .lib-cited { grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr)); column-gap: var(--sp-5); }
    #lib-plan-bar .ui-field { flex: 0 1 420px; }
    .lib-pad { padding: var(--sp-4); }
    #view[data-tier="compact"] .lib-entry > .lib-cite { grid-column: 1 / -1; }
    #view[data-tier="compact"] .lib-entry > .item-state { grid-column: 1 / -1; justify-self: start; }
    #view[data-tier="compact"] .lib-plan > .lib-entry > .lib-cite { grid-column: 2 / -1; } #view[data-tier="compact"] .lib-plan > .lib-entry > .item-state { grid-column: 2 / -1; }

    /* the curriculum map: one row for each area (its name, a thin neutral bar, the count, the state), which opens to its items.
       The bar is ink on a hairline track: what is missing is the part of the track that shows. */
    .map-h { margin: 0; max-width: none; font-size: var(--t-l); line-height: var(--lh); overflow-wrap: anywhere; }
    .map-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-3) var(--sp-4); padding: var(--sp-3) var(--sp-4); }
    .map-head > h2 { flex: 1 1 200px; align-self: center; margin: 0; font-size: var(--t-l); }
    .map-head > .ui-field, .map-head > .lrn-grow { flex: 0 1 auto; min-width: 0; max-width: 100%; }
    .map-head > .lrn-grow { flex: 0 1 260px; }
    .map-head > .ui-disc { flex: 1 1 100%; } .map-head .lrn-flow > .ui-seg-field { max-width: 100%; }
    .map-sub { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-3); padding: 0 var(--sp-4) var(--sp-3); }
    .map-sub > .lrn-count { flex: 1 1 200px; } .map-head .map-sub { padding: 0; }
    .map-cov { container: mapcov / inline-size; min-width: 0; }
    .map-area { border-top: 1px solid var(--line); min-width: 0; }
    .map-area[hidden], .map-row[hidden] { display: none; }
    #map-uncovered.ui-panel, #map-unmapped.ui-panel { padding: 0 var(--sp-4); border: 0; border-radius: var(--r); background: var(--surface); box-shadow: var(--e0); }
    .map-row { position: relative; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(120px, 1fr) calc(72px * var(--ts)) calc(112px * var(--ts)); align-items: center; gap: var(--sp-1) var(--sp-4); min-height: 56px; padding: var(--sp-2) var(--sp-4); }
    .map-row:not(.is-head):hover { background: var(--surface-2); }
    .map-row.is-head { min-height: 36px; border-top: 1px solid var(--line); background: var(--surface-2); font: var(--w-head) var(--t-xs)/var(--lh-head) var(--font-d); letter-spacing: var(--ls-cap); text-transform: uppercase; color: var(--ink-3); }
    .map-row.is-head > :nth-child(3) { text-align: right; }
    .map-name { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 0 var(--sp-2); min-width: 0; }
    .map-name h3 { margin: 0; font-size: var(--t-m); line-height: var(--lh-head); }
    .map-name button { display: block; box-sizing: border-box; min-height: 24px; padding: 3px 0; margin-block: -1px; border: 0; background: none; color: var(--ink); font: var(--w-head) var(--t-m)/var(--lh-head) var(--font-b); text-align: left; overflow-wrap: anywhere; cursor: pointer; }
    .map-name button::after { content: ""; position: absolute; inset: 0; }
    .map-name button:focus-visible { outline: none; } .map-name button:focus-visible::after { outline: var(--focus-w) solid var(--focus-c); outline-offset: calc(-1 * var(--focus-w)); }
    .map-name > .ui-icon { margin-top: 4px; color: var(--ink-3); }
    .map-area.is-open .map-name > .ui-icon { transform: rotate(90deg); }
    .map-name > p { grid-column: 2; display: flex; flex-wrap: wrap; gap: 0 var(--sp-3); margin: 0; max-width: none; font-size: var(--t-xs); line-height: var(--lh); color: var(--ink-3); }
    .map-name > p .id { font-family: var(--font-m); }
    .map-bar { position: relative; display: block; height: 8px; border-radius: var(--r-xs); background: var(--line); overflow: hidden; }
    .map-bar > i { position: absolute; inset: 0 auto 0 0; background: var(--ink-3); }
    .map-bar > .plan { background: none; border-right: 2px solid var(--ink); }
    .map-val { font: var(--w-num) var(--t-s)/var(--lh-head) var(--font-m); text-align: right; color: var(--ink-2); }
    .map-row > .item-state { white-space: normal; }
    @container mapcov (max-width: 640px) {
      .map-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: var(--sp-2); }
      .map-row.is-head { display: none; }
      .map-name { grid-column: 1; } .map-row > .item-state { grid-column: 2; grid-row: 1; justify-self: end; align-self: start; padding-top: var(--sp-1); }
      .map-bar { grid-column: 1; } .map-val { grid-column: 2; }
    }
    .map-body { padding: 0 var(--sp-4) var(--sp-4); }
    .map-body[hidden] { display: none; }
    .map-body h4 { margin: var(--sp-4) 0 var(--sp-2); font-size: var(--t-m); line-height: var(--lh-head); }
    .map-lo { display: grid; grid-template-columns: 9ch minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--sp-1) var(--sp-4); align-items: start; padding: var(--sp-2) 0; border-top: 1px solid var(--line); font-size: var(--t-m); line-height: var(--lh); }
    .map-lo[hidden], .map-els[hidden], .map-topic[hidden], .map-g[hidden] { display: none; }
    .map-lo > * { min-width: 0; overflow-wrap: anywhere; }
    .map-lo > .id { font: var(--w-num) var(--t-xs)/var(--lh) var(--font-m); padding-top: var(--sp-0); color: var(--ink-3); }
    .map-lo .mods { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-2); }
    .map-ev { font-size: var(--t-xs); color: var(--ink-3); }
    .map-chip { display: inline-flex; align-items: center; min-height: 24px; max-width: 100%; padding: var(--sp-0) var(--sp-2); border-radius: var(--r-s); box-shadow: inset 0 0 0 1px var(--line-2); font-size: var(--t-s); line-height: var(--lh-head); text-decoration: none; color: var(--accent); overflow-wrap: anywhere; }
    a.map-chip:hover { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--line-ctl); }
    .map-chip.plan { color: var(--ink-3); box-shadow: none; border: 1px dashed var(--line-ctl); }
    .map-els { grid-column: 2 / -1; font-size: var(--t-s); color: var(--ink-2); } .map-els ul, .map-ul { margin: 0; padding-left: var(--sp-5); } .map-els li, .map-ul li { max-width: 72ch; }
    .map-ul { font-size: var(--t-s); line-height: var(--lh); overflow-wrap: anywhere; }
    .map-g { padding: var(--sp-3) 0 var(--sp-1); font: var(--w-head) var(--t-xs)/var(--lh-head) var(--font-d); letter-spacing: var(--ls-cap); text-transform: uppercase; color: var(--ink-3); }
    .map-body .btn.small { margin-left: calc(-1 * var(--sp-2)); }
    .map-uses { display: grid; gap: var(--sp-2); font-size: var(--t-s); line-height: var(--lh); } .map-uses p { margin: 0; max-width: 72ch; }
    @container mapcov (max-width: 640px) { .map-lo { grid-template-columns: minmax(0, 1fr); } .map-els { grid-column: 1; } }
    @media (forced-colors: active) {
      .lrn-paper, .lrn-tiles.ui-tiles, .tut-ask, .tut-next-i { outline: 1px solid CanvasText; outline-offset: -1px; }
      .map-bar { outline: 1px solid CanvasText; background: Canvas; } .map-bar > i { forced-color-adjust: none; background: CanvasText; } .map-bar > .plan { background: none; border-right-color: Highlight; }
      .tut-rail button.done .n { forced-color-adjust: none; background: CanvasText; color: Canvas; } .tut-rail .n { outline: 1px solid CanvasText; } .tut-rail button[aria-current="step"] .n { outline-width: 3px; }
    }
    @media print { #tut-page .rd-spine { position: static; max-height: none; } .tut-nav, .tut-goto { display: none; } }
  `);

  // ---------- pieces the three pages share ----------
  const ic = (n, s) => BL.ui.icon(n, { size: s || 16 });
  // a search field with its label above it and a glass in it
  const finder = (label, input, id) => h('div', { class: 'lrn-grow' }, BL.field(label, h('span', { class: 'lrn-find' }, ic('search', 16), input), id));
  // the head of a group that opens: a heading (h2) that is a button, with the count at its end
  function groupHead(o) {
    const b = h('button', { class: 'grp-h', type: 'button', id: o.id, 'aria-expanded': String(!!o.open), 'aria-controls': o.body, on: { click: o.onClick } },
      ic('chevron-right', 16), h('span', { class: 'grp-name', text: o.title }), h('span', { class: 'grp-n', text: o.count }));
    return { button: b, el: h('h2', { class: 'grp-t' }, b) };
  }
  // where the filters stand depends on the width of the page: place(tier) is called now and at each change, until the page is left
  let offTier = null;
  const dropTier = () => { if (offTier) { offTier(); offTier = null; } };
  function onWidth(host, place) {
    dropTier();
    const go = tier => { const a = document.activeElement, keep = a && host.contains(a) ? a : null; place(tier); if (keep && keep.isConnected) keep.focus(); };
    go(BL.ui.tier ? BL.ui.tier() : 'wide');
    if (BL.ui.onTier) offTier = BL.ui.onTier(go);
  }
  // a panel of filters: on a phone the search stays in view and the other filters are one tap away (open while one is in use);
  // from 600 px all of them are in view
  // o.place(tier), if given, moves what stands around the panel at the same moment
  function filterPanel(o) {
    const panel = h('div', { class: 'lrn-paper lrn-filters', id: o.id }), bar = h('div', { class: 'lrn-bar' }, o.find), more = h('div', { class: 'lrn-bar' }), checks = h('div', { class: 'lrn-checks' }, o.checks);
    onWidth(panel, tier => {
      BL.clear(panel); BL.clear(more); panel.appendChild(bar);
      if (tier === 'compact') { more.append(...o.selects); panel.appendChild(BL.ui.disclosure(o.more, h('div', { class: 'lrn-flow' }, more, checks), { id: o.id + '-more', open: !!o.used() })); }
      else { bar.append(...o.selects); panel.appendChild(checks); }
      if (o.place) o.place(tier, panel);
    });
    return panel;
  }
  const say = text => { try { if (BL.ui && BL.ui.announce) BL.ui.announce(text); } catch (e) { /* the page shows it */ } };
  const sayResult = text => { try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(text); } catch (e) { /* the page shows it */ } };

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

  // One question of a step, for the tutorial's own page and for the guide strip of the lab the step sends the trainee to (the two are
  // never on screen together, so the ids are the same on both). Everything it reads and writes is the saved record of the tutorial t.
  // onChange() is called when an answer may have changed what counts.
  function askBlock(t, q, p, i, of, onChange) {
    const key = p + '.' + i, id = p + '-' + i, state = () => tstate(rec(), t.id), put = () => save(rec(), t.id), changed = () => { if (onChange) onChange(); };
    const st0 = state(), e0 = (st0.a[key] = st0.a[key] || {}), num = isNumeric(q), kind = num ? 'Your reading' : 'Think about it';
    const box = h('div', { class: 'tut-ask', id: 'tut-ask-' + id, role: 'group', 'aria-label': kind + (of > 1 ? ', question ' + (i + 1) + ' of ' + of : '') });
    box.appendChild(h('div', { class: 'legend', text: kind }));
    box.appendChild(h('div', { class: 'q-stem', id: 'tut-q-' + id, html: q.q || '' }));
    const feedback = h('div', { class: 'tut-fb', id: 'tut-fb-' + id });
    if (num) {
      const inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'tut-in-' + id, autocomplete: 'off', 'aria-labelledby': 'tut-q-' + id + (q.unit ? ' tut-u-' + id : '') });
      inp.value = e0.v === undefined ? '' : e0.v;
      // a number the program cannot read is told beside the field (aria-invalid, aria-describedby), and once through the status region
      const errId = 'tut-err-' + id, errBox = h('div', { class: 'tut-err-box' });
      const clearErr = () => { BL.clear(errBox); inp.removeAttribute('aria-invalid'); inp.removeAttribute('aria-describedby'); };
      const showErr = text => { BL.clear(errBox); errBox.appendChild(h('p', { class: 'tut-err', id: errId, text: text })); inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', errId); say(text); };
      const showFb = () => {
        BL.clear(feedback);
        const e = state().a[key] || {};
        if (e.ok === true) feedback.appendChild(BL.ui.callout('good', 'You read ' + e.v + (q.unit ? '\u00a0' + q.unit : '') + '.', { title: 'Correct. ' }));
        else if (e.ok === false) {
          feedback.appendChild(BL.ui.callout('warn', 'Check the units and the settings, run the simulation again if it is noisy, and try again.', { title: 'Not within the accepted range. ' }));
          feedback.appendChild(h('div', null, h('button', { class: 'btn small quiet', type: 'button', id: 'tut-reveal-' + id, 'aria-expanded': String(!!e.shown), text: e.shown ? 'Hide the answer' : 'Show the answer', on: { click: () => {
            e.shown = !e.shown; state().a[key] = e; put(); showFb(); const again = BL.$('tut-reveal-' + id); if (again) again.focus(); sayResult(e.shown ? 'The answer is shown' : 'The answer is hidden'); } } })));
          if (e.shown) feedback.appendChild(h('div', { class: 'tut-model' }, h('p', { text: 'Expected: ' + fmt.sig(q.ans, 4) + (q.unit ? '\u00a0' + q.unit : '') + ', accepted within ±\u00a0' + fmt.sig(check(q, q.ans).tol, 3) + (q.unit ? '\u00a0' + q.unit : '') + '.' })));
        }
        if (e.ok !== undefined && q.why) feedback.appendChild(h('div', { class: 'tut-why prose explain', html: q.why }));
      };
      const go = () => {
        const st = state(), e = st.a[key] || e0, res = check(q, inp.value);
        e.v = inp.value; e.n = (e.n || 0) + 1;
        if (res.bad) { e.ok = undefined; e.n -= 1; showErr('Type a number, for example 1.5. A decimal comma is fine.'); }
        else { clearErr(); e.ok = res.ok; markActive('tutorial'); }
        st.a[key] = e; put(); showFb(); changed();
        if (!res.bad) sayResult(res.ok ? 'Correct' : 'Not within the accepted range');
      };
      box.appendChild(h('div', { class: 'tut-row' }, q.unit ? h('div', { class: 'input-unit' }, inp, h('span', { id: 'tut-u-' + id, text: q.unit })) : inp,
        h('button', { class: 'btn', type: 'button', id: 'tut-check-' + id, text: 'Check', on: { click: go } })));
      box.appendChild(errBox);
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      box.appendChild(feedback); showFb();
      return box;
    }
    // the trainee writes, compares with the model answer and marks their own answer; only a mark of covered or partly counts
    const hintId = 'tut-hint-' + id, gateId = 'tut-gate-' + id, mid = 'tut-model-' + id;
    const ta = h('textarea', { class: 'tut-text', id: 'tut-text-' + id, 'aria-labelledby': 'tut-q-' + id, 'aria-describedby': hintId, placeholder: 'Write your answer here.' });
    ta.value = e0.text || '';
    let gate = false;
    ta.addEventListener('input', () => { const st = state(); st.a[key] = Object.assign(st.a[key] || {}, { text: ta.value }); gate = false; put(); showM(); });
    box.appendChild(ta);
    box.appendChild(h('p', { class: 'tut-quiet', id: hintId, text: HINT_WRITTEN }));
    const noteBox = h('div', { id: 'tut-notebox-' + id });
    // what the answer is worth now: the mark, or what to do to have it counted
    const drawNote = () => {
      BL.clear(noteBox);
      const st = state(), e = st.a[key] || {}, mk = typeof e.mk === 'number' ? Math.max(0, Math.min(2, Math.round(e.mk))) : null;
      if (mk !== null) noteBox.appendChild(h('p', { class: 'small', id: 'tut-marked-' + id, text: 'Self-marked as ' + MARK_WORDS[mk] + '. ' + (mk === 0 ? 'It does not count.' : (BL.syllabus && BL.syllabus.seenFirst ? BL.syllabus.seenFirst(e) : e.sf === true) && mk === 2 ? 'Because you looked at the model answer first, it counts as partly.' : mk === 1 ? 'It counts as partly.' : 'It counts as answered.') }));
      else if (!st.done && written(e)) noteBox.appendChild(h('p', { class: 'tut-quiet', id: 'tut-note-' + id, text: 'Compare with the model answer to count this answer.' }));
      else if (!st.done && e.shown) noteBox.appendChild(h('p', { class: 'tut-quiet', id: 'tut-note-' + id, text: 'Mark your answer to count it. The mark is your own and is not checked.' }));
    };
    const showM = focusId => {
      BL.clear(feedback);
      const st = state(), e = st.a[key] || (st.a[key] = {});
      if (!e.shown) {
        const open = how => { e.shown = true; if (how === 'peek' && e.mk === undefined) e.sf = true; gate = false; state().a[key] = e; put(); markActive('tutorial'); showM('tut-compare-' + id); changed(); };
        feedback.appendChild(h('div', { class: 'tut-row' },
          h('button', { class: 'btn', type: 'button', id: mid, text: 'Compare with the model answer', on: { click: () => { if (!written(e)) { gate = true; showM(mid); say(GATE_TEXT); return; } open('compare'); } } }),
          h('button', { class: 'btn small quiet', type: 'button', id: 'tut-peek-' + id, text: 'Show the model answer without answering', on: { click: () => open('peek') } })));
        if (gate) feedback.appendChild(h('p', { class: 'tut-err', id: gateId, text: GATE_TEXT }));
        ta.setAttribute('aria-describedby', gate ? hintId + ' ' + gateId : hintId);
      } else {
        ta.setAttribute('aria-describedby', hintId);
        feedback.appendChild(h('div', { class: 'tut-compare', id: 'tut-compare-' + id, role: 'group', 'aria-label': 'Your answer and the model answer', tabindex: '-1' },
          h('div', { class: 'tut-cmp-col' }, h('div', { class: 'legend', text: 'Your answer' }), String(e.text || '').trim() ? h('p', { class: 'tut-mine', text: e.text }) : h('p', { class: 'tut-quiet', text: 'Nothing written.' })),
          h('div', { class: 'tut-cmp-col tut-model prose' }, h('div', { class: 'legend', text: 'Model answer' }), q.model ? h('div', { html: q.model }) : h('p', { class: 'tut-quiet', text: 'This question has no model answer.' }))));
        if (q.why) feedback.appendChild(h('div', { class: 'tut-why prose explain', html: q.why }));
        feedback.appendChild(BL.ui.seg({ id: 'tut-mark-' + id, label: 'Mark your own answer', items: [['2', 'I covered it'], ['1', 'Partly'], ['0', 'I missed it']], value: typeof e.mk === 'number' ? String(Math.max(0, Math.min(2, Math.round(e.mk)))) : '',
          onChange: v => { const s = state(), x = s.a[key] || (s.a[key] = {}); x.mk = Number(v); x.mt = Date.now(); put(); markActive('tutorial'); drawNote(); changed(); sayResult('Self-marked as ' + MARK_WORDS[x.mk]); } }));
        feedback.appendChild(noteBox);
        feedback.appendChild(h('div', null, h('button', { class: 'btn small quiet', type: 'button', id: mid, text: 'Hide the model answer', on: { click: () => { e.shown = false; state().a[key] = e; put(); showM(mid); changed(); } } })));
      }
      drawNote();
      if (!e.shown) feedback.appendChild(noteBox);
      if (focusId) { const f = BL.$(focusId); if (f && f.focus) f.focus(); }
    };
    box.appendChild(feedback); showM();
    return box;
  }

  // ================= a step that sends the trainee to a lab rides in that lab's guide strip =================
  // The step is saved as tutorials._back = { id, step }, so it is there again after a reload; BL.ui.guide shows it on the workbench of
  // the lab its link names. On a page that has no guide strip yet the same step stands as a line in the page, under the heading.
  const goOf = s => (s && Array.isArray(s.go) && s.go[0] ? s.go : null);
  const plainText = html => (h('div', { html: String(html || '') }).textContent || '').replace(/\s+/g, ' ').trim();
  let riding = '';
  const mine = () => { const g = BL.ui.guide && BL.ui.guide.current(); return g && g.from === 'tutorials' ? g : null; };
  function leaveStep() { const r = rec(); delete r._back; save(r, '_back'); syncGuide(); }
  function syncGuide() {
    if (!BL.ui.guide) return;
    const b = rec()._back, t = b && tutById(b.id), steps = stepsOf(t), k = steps.length ? Math.max(0, Math.min(steps.length - 1, b.step || 0)) : 0, s = steps[k], go = goOf(s), key = go ? t.id + '.' + k : '';
    if (!key) { if (mine()) BL.ui.guide.clear(); riding = ''; returnLine(); return; }
    if (key !== riding || !mine()) {
      riding = key;
      const asks = asksOf(s);
      BL.ui.guide.set({ from: 'tutorials', lab: String(go[0]).split('-')[0], id: t.id, tutorial: t.title, title: s.h || 'Step ' + (k + 1), n: k + 1, of: steps.length, say: plainText(asks.length ? asks[0].q : s.body),
        body: h('div', { class: 'ms-step-b tut-body lrn-flow' }, s.body ? h('div', { class: 'prose', html: s.body }) : null, asks.map((q, i) => askBlock(t, q, k, i, asks.length))),
        action: { label: 'Back to the tutorial', run: () => BL.go('tutorial-' + t.id) }, onLeave: leaveStep });
    }
    returnLine();
  }
  function returnLine() {
    const old = BL.$('tut-return'), G = mine(), v = BL.$('view'), here = document.documentElement.getAttribute('data-route') || '';     // the page that stands now, not the one the address is on its way to
    const want = !!(G && v && here === G.lab && !v.querySelector('.tut-guide'));
    if (old && (!want || old.getAttribute('data-step') !== riding || !v.contains(old))) { if (old.parentNode) old.parentNode.removeChild(old); } else if (old) return;
    if (!want) return;
    const el = h('section', { class: 'tut-return ms-dock guide', id: 'tut-return', 'data-step': riding, 'aria-label': 'Tutorial step' },
      h('div', { class: 'ms-bar' }, h('span', { class: 'ms-ic', 'aria-hidden': 'true' }, ic('book', 18)), h('span', { class: 'chip ms-badge', text: 'Tutorial' }), h('span', { class: 'at', text: 'Step ' + G.n + ' of ' + G.of }),
        h('p', { class: 'say', id: 'tut-return-title', 'data-v4-allow-clip': 'cut to one line; Whole step has it all', title: G.say || null }, h('b', { text: String(G.title).replace(/\.?$/, '.') + ' ' }), G.say),
        h('span', { class: 'end' }, BL.ui.button({ id: 'tut-return-go', label: 'Back to the tutorial', size: 'small', onClick: G.action.run }),
          BL.ui.button({ id: 'tut-return-leave', icon: 'close', kind: 'quiet', size: 'small', class: 'x', ariaLabel: 'Leave the tutorial', onClick: leaveStep }))),
      BL.ui.disclosure('Whole step', G.body, { id: 'tut-return-step' }));
    const h1 = v.querySelector('h1'), head = h1 ? (h1.closest && h1.closest('header')) || (h1.parentNode !== v ? h1 : null) : null;
    if (head && head.parentNode) head.parentNode.insertBefore(el, head.nextSibling); else v.insertBefore(el, v.firstChild);
  }
  // The page change may be animated: the new view is then built a frame or more after the address has changed. So the step is drawn at
  // once (a page built in place) and again on the first frame after the new view is in (BL.navSeq has moved on).
  const syncSafe = () => { try { syncGuide(); } catch (e) { console.error(e); } };
  function later() {
    const seq = BL.navSeq, t0 = performance.now();
    const look = () => { if (BL.navSeq !== seq) syncSafe(); else if (performance.now() - t0 < 700) requestAnimationFrame(look); };
    setTimeout(syncSafe, 0); requestAnimationFrame(look);
  }
  window.addEventListener('hashchange', later);
  later();

  // ================= the list =================
  const started = s => !!s && !s.done && ((s.max || 0) > 0 || Object.keys(s.a || {}).some(k => { const x = s.a[k] || {}; return x.v !== undefined || !!x.text; }));
  // the tutorial under way: the one whose step the trainee took to a lab, else the last one begun and not finished
  function underWay(r) {
    if (r._back && tutById(r._back.id)) return tutById(r._back.id);
    const id = Object.keys(r).filter(k => k.charAt(0) !== '_' && started(r[k]) && tutById(k)).pop();
    return id ? tutById(id) : null;
  }
  // the lab a tutorial works on, for the picture on its card: the section of the first step that opens one
  const labOf = t => { const s = stepsOf(t).find(goOf); return (s && BL.launcher && BL.launcher.sectionOf && BL.launcher.sectionOf(goOf(s)[0])) || null; };
  function tutItem(t, s) {
    const n = stepsOf(t).length, on = started(s);
    return BL.ui.item({ id: 'tut-' + t.id, class: 'tut-item', density: 'card', glyph: labOf(t), level: 3, title: t.title, href: '#tutorial-' + t.id, desc: t.summary || '',
      meta: [LEVELS[t.level] || LEVELS[1], t.minutes ? t.minutes + '\u00a0min' : '', n === 1 ? '1\u00a0step' : n + '\u00a0steps'], progress: on && n ? Math.min(1, (s.max || 0) / n) : null,
      state: s && s.done ? { word: 'Done', icon: 'check', kind: 'done' } : on ? { word: 'Step ' + Math.min(n, (s.step || 0) + 1) + ' of ' + n, icon: 'chevron-right', kind: 'started' } : null });
  }
  BL.views.tutorials = {
    enter(root) {
      const r = rec(), f = r._f, all = (BL.TUTORIALS || []).slice();
      const pg = BL.ui.page({ section: 'tutorials', title: 'Tutorials', purpose: 'Guided practicals: one measurement or calculation on a simulator at a time, step by step. Your progress is saved on this device.' }), body = pg.body;
      root.appendChild(pg.root);
      const byRole = !!BL.role() && !BL.showAll();       // the pathway filters the list unless the trainee asks for every tutorial
      const now = underWay(r);
      if (now) {
        const s = r[now.id] || {}, n = stepsOf(now).length, k = Math.min(n, (r._back && r._back.id === now.id ? r._back.step || 0 : s.step || 0) + 1);
        body.appendChild(h('div', { class: 'lrn-paper tut-resume', id: 'tut-resume' }, h('p', null, 'You stopped at step ' + k + ' of ' + n + ' of ', h('b', { text: now.title }), '.'), h('a', { class: 'btn primary', id: 'tut-resume-go', href: '#tutorial-' + now.id }, 'Carry on', ic('arrow-right', 16))));
      }
      const area = BL.ui.select({ id: 'tut-f-area', label: 'Area', items: [['', 'All areas']].concat((BL.AREAS || []).map(a => [a[0], a[1]])), value: f.area || '' });
      const level = BL.ui.select({ id: 'tut-f-level', label: 'Level', items: [['', 'All levels']].concat([1, 2, 3].map(l => [String(l), LEVELS[l]])), value: f.level || '' });
      const q = h('input', { class: 'input', id: 'tut-search', type: 'search', placeholder: 'Titles and summaries', autocomplete: 'off' });
      q.value = f.q || '';
      const nd = BL.ui.toggle({ id: 'tut-f-notdone', label: 'Not done yet', check: true, value: !!f.notdone });
      const ar = byRole ? BL.ui.toggle({ id: 'tut-f-allroles', label: 'Show tutorials for every pathway', check: true, value: !!f.allroles }) : null;
      const openMap = Object.assign({}, f.open || {});
      let groupKeys = [], openNow = {};
      const expAll = BL.ui.button({ id: 'tut-expand', label: 'Open all groups', size: 'small', kind: 'quiet', onClick: () => { const on = expAll.getAttribute('data-on') !== '1'; for (const k of groupKeys) openMap[k] = on; draw(); } });
      const panel = filterPanel({ id: 'tut-filters', more: 'Area, level and more', find: finder('Search', q, 'tut-search'), selects: [area, level], checks: [nd, ar, expAll], used: () => area.value || level.value || nd.value || (ar && ar.value) });
      const list = h('div', { class: 'tut-list', id: 'tut-list' }), count = h('p', { class: 'lrn-count', id: 'tut-count' });
      const tiles = BL.ui.tiles([], { id: 'tut-tiles' }), strip = BL.ui.missionStrip ? BL.ui.missionStrip('tutorials') : null;
      tiles.classList.add('lrn-tiles');
      body.append(panel, count, list, tiles); if (strip) body.appendChild(strip);
      function persist(want) { const st = rec(); st._f = Object.assign({}, want, { open: openMap }); save(st, '_f'); }
      const expandWord = () => { const on = groupKeys.length > 0 && groupKeys.every(k => openNow[k]), lb = expAll.querySelector('.btn-label'), tx = on ? 'Close all groups' : 'Open all groups'; if (lb) lb.textContent = tx; else expAll.textContent = tx; expAll.setAttribute('data-on', on ? '1' : '0'); };
      function draw() {
        const st = rec(), want = { area: area.value, level: level.value, q: q.value.trim().toLowerCase(), notdone: !!nd.value, allroles: ar ? !!ar.value : false };
        persist(want);
        BL.clear(list);
        const serves = t => !byRole || want.allroles || (BL.syllabus && BL.syllabus.tutorialServes ? BL.syllabus.tutorialServes(t) : BL.serves(t));
        const pool = all.filter(serves), keep = pool.filter(t => (!want.area || t.area === want.area) && (!want.level || String(t.level) === want.level) &&
          (!want.q || (t.title + ' ' + (t.summary || '')).toLowerCase().indexOf(want.q) >= 0) && (!want.notdone || !(st[t.id] && st[t.id].done)));
        const nDone = pool.filter(t => st[t.id] && st[t.id].done).length, nStart = pool.filter(t => started(st[t.id])).length;
        const mins = pool.filter(t => !(st[t.id] && st[t.id].done)).reduce((a, t) => a + (t.minutes || 0), 0);
        BL.clear(tiles); tiles.hidden = !(nDone || nStart);
        [BL.ui.tile({ id: 'tut-t-done', label: 'Completed', value: nDone + ' / ' + pool.length }), BL.ui.tile({ id: 'tut-t-started', label: 'Started', value: String(nStart) }), BL.ui.tile({ id: 'tut-t-mins', label: 'Left to do', value: mins ? Math.round(mins / 6) / 10 : 0, unit: 'hours' })].forEach(x => tiles.appendChild(x));
        count.textContent = keep.length + ' of ' + pool.length + ' tutorials' + (pool.length < all.length ? ' for your pathway (' + (all.length - pool.length) + ' for other pathways hidden)' : '') + (nDone ? '. Completed so far: ' + nDone + '.' : '');
        groupKeys = []; openNow = {};
        expAll.hidden = !keep.length;
        if (!keep.length) { list.appendChild(BL.ui.callout('note', h('p', { text: pool.length ? 'No tutorial matches these filters.' : all.length ? 'No tutorial is written for your pathway yet. Tick the box above to see the tutorials for the other pathways.' : 'No tutorials have been added yet.' }), { id: 'tut-empty' })); return; }
        const order = (BL.AREAS || []).map(a => a[0]), groups = {}, filtering = !!(want.q || want.area || want.level || want.notdone);
        for (const t of keep) (groups[t.area || ''] = groups[t.area || ''] || []).push(t);
        const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
        // cards on arrival: the group of the tutorial under way is open, else the first one
        const first = now && groups[now.area || ''] ? now.area || '' : keys[0], FIRST = filtering ? 12 : 6;
        for (const k of keys) {
          const gk = k || 'other', gid = 'tut-g-' + gk; groupKeys.push(gk);
          const items = groups[k].sort((a, b) => (a.level || 1) - (b.level || 1) || String(a.title).localeCompare(String(b.title)));
          const grid = h('div', { class: 'items cards' }), nd2 = items.filter(t => st[t.id] && st[t.id].done).length;
          const cards = items.map((t, i) => { const c = tutItem(t, st[t.id]); if (i >= FIRST) c.hidden = true; grid.appendChild(c); return c; });
          const isOpen = openMap[gk] !== undefined ? !!openMap[gk] : filtering || k === first; openNow[gk] = isOpen;
          const show = items.length > FIRST ? h('button', { class: 'btn small grp-more', type: 'button', id: 'tut-more-' + gk, text: 'Show ' + (items.length - FIRST) + ' more', on: { click: ev => { for (const c of cards) c.hidden = false; ev.currentTarget.remove(); const a = cards[FIRST].querySelector('a'); if (a) a.focus(); } } }) : null;
          const gb = h('div', { class: 'grp-b', id: gid + '-body', hidden: !isOpen }, grid, show);
          const hd = groupHead({ id: gid, body: gid + '-body', title: areaName(k), open: isOpen, count: items.length + (items.length === 1 ? ' tutorial' : ' tutorials') + (nd2 ? ', ' + nd2 + ' done' : ''),
            onClick: () => { const on = gb.hidden; gb.hidden = !on; hd.button.setAttribute('aria-expanded', String(on)); openMap[gk] = openNow[gk] = on; persist(want); expandWord(); } });
          list.appendChild(h('section', { class: 'grp', 'data-area': k }, hd.el, gb));
        }
        expandWord();
      }
      const filtered = () => { draw(); sayResult(count.textContent); };       // what a search or a filter found is said once
      area.onChange(filtered); level.onChange(filtered); nd.onChange(filtered); if (ar) ar.onChange(filtered);
      q.addEventListener('input', filtered);
      draw();
    },
    leave() { dropTier(); },
  };

  // ================= one tutorial =================
  BL.views.tutorial = {
    enter(root, arg) {
      const t = tutById(arg);
      if (!t) {
        const pg = BL.ui.page({ section: 'tutorials', id: 'tut-none', title: 'Tutorials', purpose: '' }); root.appendChild(pg.root);
        pg.body.appendChild(BL.ui.callout('warn', h('p', null, 'There is no tutorial called ', h('code', { text: arg || '' }), '. ', h('a', { href: '#tutorials', text: 'See the list of tutorials' }), '.')));
        return;
      }
      const steps = stepsOf(t), N = steps.length;
      let r = rec(), st = tstate(r, t.id), pos = Math.max(0, Math.min(N, st.step || 0));
      const back = !!(r._back && r._back.id === t.id);
      if (back) { pos = Math.max(0, Math.min(Math.max(0, N - 1), r._back.step || 0)); delete r._back; }   // the trainee came back from a simulator
      if (!N) pos = 0;
      const put = also => { st.step = pos; st.max = Math.max(st.max || 0, pos); r = rec(); r[t.id] = st; save(r, also ? [t.id, also] : t.id); };
      put(back ? '_back' : ''); syncGuide();

      // the reading frame: the steps in the outline slot (rd.spine), what to know first in the slot beside the text (rd.aside)
      const rd = BL.ui.reading({ id: 'tut-page', eyebrow: 'Tutorial · ' + areaName(t.area) + ' · ' + (LEVELS[t.level] || LEVELS[1]) + (t.minutes ? ' · ' + t.minutes + '\u00a0minutes' : ''), title: t.title, lead: t.summary || '' });
      const host = rd.body, spine = rd.spine, aside = rd.aside;
      host.classList.add('tut-body'); spine.classList.add('tut-spine');
      if (aside.parentNode) aside.parentNode.insertBefore(aside, host);
      root.appendChild(rd.root);
      spine.hidden = !N; spine.setAttribute('aria-label', 'Steps of this tutorial');
      aside.hidden = true;
      if (t.needs && N) aside.appendChild(BL.ui.disclosure('Before you start', h('p', { html: t.needs }), { id: 'tut-needs', class: 'tut-needs', open: ['compact', 'medium'].indexOf(BL.ui.tier ? BL.ui.tier() : '') < 0 }));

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
        rd.root.setAttribute('data-at', pos > 0 ? 'step' : 'start');
        aside.hidden = !(t.needs && N && pos === 0);
        if (N) {
          BL.clear(spine);
          spine.appendChild(progressBlock(onWrap));
          const row = (k, mark, name) => h('li', null, h('button', { type: 'button', id: 'tut-rail-' + k, 'aria-current': (k === 'wrap' ? onWrap : k === pos) ? 'step' : null, on: { click: () => goTo(k === 'wrap' ? N : k) } }, h('span', { class: 'n', 'aria-hidden': 'true' }, mark), h('span', { class: 'lb', text: name })));
          spine.appendChild(h('ol', { class: 'tut-rail', 'aria-label': 'Steps' }, steps.map((s, k) => row(k, String(k + 1), s.h || 'Step ' + (k + 1))), row('wrap', ic('star', 16), 'Take-away and reading')));
          // On phones, names make long tutorials navigable without memorising
          // the step numbers. Browsing the list must not leave the current step.
          const picker = h('select', { class: 'input', id: 'tut-step-choice', 'aria-label': 'Choose a step' },
            steps.map((s, k) => h('option', { value: String(k) })), h('option', { value: String(N) }));
          picker.value = String(pos);
          spine.appendChild(h('div', { class: 'tut-step-picker' }, picker,
            h('button', { type: 'button', class: 'btn', id: 'tut-step-go', 'aria-label': 'Go to selected step', on: { click: () => goTo(+picker.value) } }, 'Go')));
          marks();
        }
        const page = onWrap ? wrapPage() : stepPage();
        if (dir) page.classList.add('tut-enter-' + dir);
        host.appendChild(page);
        if (cheer && onWrap) { cheer = false; const c = BL.$('tut-done-mark') || BL.$('tut-wrapup'); if (c) BL.ui.celebrate(c, 'small'); }
      }
      // another step: the page returns to its top, the focus goes to the step's heading and its place is said once
      function goTo(k) {
        pos = Math.max(0, Math.min(N, k)); draw(); window.scrollTo(0, 0);
        BL.ui.arrive(host.querySelector('h2'), pos >= N ? 'Take-away and reading' : 'Step ' + (pos + 1) + ' of ' + N);
      }
      // the steps done: a filled square with a word for speech; the others a ring
      function marks() {
        steps.forEach((s, k) => { const b = BL.$('tut-rail-' + k); if (b) mark(b, stepDone(t, st, k) && k !== pos, 'Step ' + (k + 1) + ': ' + (s.h || 'step ' + (k + 1)), stepDone(t, st, k)); });
        const w = BL.$('tut-rail-wrap'); if (w) mark(w, !!st.done && pos < N, 'Take-away and reading', !!st.done);
        const picker = BL.$('tut-step-choice');
        if (picker) Array.from(picker.children).forEach((option, k) => {
          const done = k === N ? st.done : stepDone(t, st, k);
          option.textContent = (k === N ? 'Take-away and reading' : (k + 1) + '. ' + (steps[k].h || 'Step ' + (k + 1))) + (done ? ' · Done' : '');
        });
      }
      function mark(b, on, name, done) { b.className = on ? 'done' : ''; b.setAttribute('aria-label', name + (done ? ', done' : '')); }
      // where the trainee is: the steps done, a bar, and the minutes left at the tutorial's own pace
      function progressBlock(onWrap) {
        let nDone = 0; for (let k = 0; k < N; k++) if (stepDone(t, st, k)) nDone++;
        const fin = onWrap && workedThrough(), left = t.minutes && !onWrap ? Math.max(1, Math.round(t.minutes * (N - Math.max(pos, nDone)) / N)) : 0, frac = fin ? 1 : nDone / N;
        const pb = h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Steps done', 'aria-valuemin': '0', 'aria-valuemax': String(N), 'aria-valuenow': String(Math.round(frac * N)) }, h('i')); pb.firstChild.style.width = Math.round(100 * frac) + '%';
        return h('div', { class: 'tut-progress', id: 'tut-progress' }, h('b', { text: fin ? 'Finished' : nDone + ' of ' + N + (N === 1 ? ' step done' : ' steps done') }), h('span', { class: 'tut-left', text: left ? 'about ' + left + '\u00a0min left' : '' }), pb);
      }
      function refresh() { r = rec(); st = tstate(r, t.id); marks(); const pb = BL.$('tut-progress'); if (pb && pb.parentNode) pb.parentNode.replaceChild(progressBlock(pos >= N), pb); }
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

      // the row under a step. Previous stays a Tab stop on the first step (aria-disabled), where it does nothing
      function nav() {
        const last = pos >= N - 1;
        return h('div', { class: 'tut-nav' },
          h('button', { class: 'btn quiet', type: 'button', id: 'tut-prev', 'aria-disabled': pos <= 0 ? 'true' : null, on: { click: () => { if (pos > 0) goTo(pos - 1); } } }, ic('chevron-left', 16), 'Previous'),
          h('p', { class: 'tut-then', text: last ? '' : 'Next: ' + (steps[pos + 1].h || 'step ' + (pos + 2)) }),
          h('button', { class: 'btn primary', type: 'button', id: 'tut-next', on: { click: () => goTo(pos + 1) } }, last ? 'Finish: take-away and reading' : 'Next step', ic('chevron-right', 16)));
      }
      function stepPage() {
        const s = steps[pos] || {}, go = goOf(s), asks = asksOf(s), at = pos;
        return h('section', { class: 'tut-step', id: 'tut-step', 'aria-labelledby': 'tut-step-title' },
          h('p', { class: 'wb-eyebrow', text: 'Step ' + (pos + 1) + ' of ' + N }), h('h2', { id: 'tut-step-title', text: s.h || 'Step ' + (pos + 1) }),
          s.body ? h('div', { class: 'prose', html: s.body }) : null,
          go ? h('div', { class: 'tut-goto' }, h('a', { class: 'btn', id: 'tut-go', href: '#' + go[0],
            on: { click: () => { const rr = rec(); rr._back = { id: t.id, step: at }; tstate(rr, t.id).step = at; save(rr, ['_back', t.id]); BL.store.flush(); syncGuide(); } } }, go[1] || 'Open the simulator', ic('arrow-right', 16)),
            h('p', { id: 'tut-go-note', text: 'This step comes with you: it stays at the top of the simulator. Whole step opens its text' + (asks.length ? ', its question' + (asks.length > 1 ? 's' : '') : '') + ' and the way back.' })) : null,
          asks.map((q, i) => askBlock(t, q, at, i, asks.length, refresh)), nav());
      }

      // what to do next: the nearest tutorial not done, a mission on a simulator this tutorial used, questions on its topic
      function whatNext() {
        const out = [], rr = rec(), serves = x => !BL.syllabus || !BL.syllabus.tutorialServes || BL.showAll() || BL.syllabus.tutorialServes(x);
        const near = x => (x.area === t.area ? 0 : 10) + Math.abs((x.level || 1) - (t.level || 1));
        const nt = (BL.TUTORIALS || []).filter(x => x.id !== t.id && !(rr[x.id] && rr[x.id].done) && serves(x)).sort((a, b) => near(a) - near(b))[0];
        if (nt) out.push({ id: 'tut-next-tutorial', icon: 'book', title: 'Next tutorial: ' + nt.title, sub: (LEVELS[nt.level] || LEVELS[1]) + (nt.minutes ? ' · ' + nt.minutes + '\u00a0min' : ''), href: '#tutorial-' + nt.id });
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
        const nums = []; steps.forEach((s, k) => asksOf(s).forEach((q, i) => { if (isNumeric(q)) nums.push((st.a[k + '.' + i] || {}).ok === true); }));
        // the completion card: what was done, what it teaches (the take-away), what to do next
        const next = N ? whatNext() : [], fin = !!N && workedThrough(), box = h('div', { class: 'lrn-flow' });
        box.appendChild(h('section', { class: 'tut-done', id: 'tut-wrapup', 'aria-labelledby': 'tut-done-title' },
          h('div', { class: 'tut-done-head' }, fin ? h('span', { class: 'tut-done-mark', id: 'tut-done-mark', 'aria-hidden': 'true' }, ic('check', 24)) : null,
            h('div', null, h('p', { class: 'wb-eyebrow', text: fin ? 'Tutorial complete' : N ? 'Take-away (answer the questions of the steps to finish it)' : 'Take-away' }), h('h2', { id: 'tut-done-title', text: N ? 'What you learned' : 'Take-away' }))),
          N ? h('div', { class: 'tut-done-stats' }, h('span', null, h('b', { text: String(N) }), N === 1 ? ' step' : ' steps'),
            nums.length ? h('span', { id: 'tut-score' }, 'Numeric questions answered correctly: ', h('b', { text: nums.filter(Boolean).length + ' of ' + nums.length }), '.') : null,
            t.minutes ? h('span', null, 'About ', h('b', { text: String(t.minutes) }), ' minutes') : null) : null,
          t.wrap ? h('div', { class: 'prose', html: t.wrap }) : h('p', { class: 'prose', text: N ? 'That is the end of the tutorial.' : 'This tutorial has no steps yet.' }),
          next.length ? h('div', { class: 'tut-part' }, h('h3', { text: 'What to do next' }), h('div', { class: 'tut-next', id: 'tut-next-list' }, next.map(x => h(x.href ? 'a' : 'button', { class: 'tut-next-i', id: x.id, href: x.href || null, type: x.href ? null : 'button', on: x.onClick ? { click: x.onClick } : null },
            h('span', { class: 'ic', 'aria-hidden': 'true' }, ic(x.icon, 20)), h('b', { text: x.title }), x.sub ? h('span', { class: 'small', text: x.sub }) : null)))) : null));
        const mods = (t.modules || []).map(id => (BL.MODULES || []).find(m => m.id === id)).filter(Boolean);
        if (mods.length) box.appendChild(BL.ui.panel('Related modules', h('ul', { class: 'tut-refs' }, mods.map(m => h('li', null, h('a', { href: '#module-' + m.id, text: m.title })))), { id: 'tut-related' }));
        if ((t.refs || []).length) box.appendChild(BL.ui.panel('Reading list', h('ul', { class: 'tut-refs' }, t.refs.map(x => refNode(x))), { id: 'tut-reading' }));
        // starting again erases the answers, so it is asked for once more in place
        const again = h('button', { class: 'btn quiet', type: 'button', id: 'tut-restart', text: 'Start again', on: { click: () => { again.hidden = true; sure.hidden = false; BL.$('tut-restart-yes').focus(); } } });
        const sure = h('span', { class: 'tut-row', id: 'tut-restart-ask', role: 'group', 'aria-label': 'Start again', hidden: true },
          h('button', { class: 'btn danger', type: 'button', id: 'tut-restart-yes', text: 'Erase these answers and start again', on: { click: () => { const rr = rec(); delete rr[t.id]; save(rr, t.id); r = rr; st = tstate(rr, t.id); pos = 0; goTo(0); } } }),
          h('button', { class: 'btn quiet', type: 'button', id: 'tut-restart-no', text: 'Keep them', on: { click: () => { sure.hidden = true; again.hidden = false; again.focus(); } } }));
        box.appendChild(h('div', { class: 'tut-nav' }, N ? h('button', { class: 'btn quiet', type: 'button', id: 'tut-prev', on: { click: () => goTo(N - 1) } }, ic('chevron-left', 16), 'Back to the steps') : null, N ? again : null, N ? sure : null, h('a', { class: 'btn primary end', href: '#tutorials', id: 'tut-all', text: 'All tutorials' })));
        return box;
      }
      draw();
    }, leave() { dropTier(); },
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
  // a citation with its title in bold, where the title can be told from the authors (a year in brackets, "et al." or initials stand
  // before it); else the citation as it is written. The words are never changed. "No." does not end a title; and what stands before a
  // title is names only: where it is a sentence of its own, or the title found is "et al." or a name with "(eds)", nothing is set bold.
  const CITE_FORMS = [/^(.*?\((?:[^()]*\d{4}[^()]*)\)\.?\s+)(.+?[.?!])(\s+(?=[A-Z0-9]).*|)$/, /^(.*?\bet al\.\s+)(.+?[.?!])(\s+(?=[A-Z]).*)$/, /^((?:[^\s.,()]+(?: [^\s.,()]+){0,2} (?:[A-Z][\s-]?){1,3}(?:, |\. | \(eds?\)\. ))+)(.+?\.)(\s.*|)$/];
  function citeParts(text) {
    const t = String(text || '');
    for (const re of CITE_FORMS) {
      const m = re.exec(t); if (!m || m[2].length < 6) continue;
      let title = m[2], rest = m[3];
      while (/\bNo\.$/.test(title)) { const x = /^(\s+.+?[.?!])(\s+(?=[A-Z]).*|)$/.exec(rest); if (!x) break; title += x[1]; rest = x[2]; }
      if (/^et al\b|\(eds?\.?\)\.?$/.test(title) || /\.\s+[A-Z][a-z]+ [A-Za-z]?[a-z]{2,}/.test(m[1])) continue;
      return [m[1], title, rest];
    }
    return [t, '', ''];
  }
  const citeNode = text => { const p = citeParts(text); return h('p', { class: 'lib-cite' }, p[0], p[1] ? h('b', { text: p[1] }) : null, p[2]); };
  const kindName = { text: 'Text', protocol: 'Protocol or code of practice', report: 'Report', paper: 'Paper', curriculum: 'Curriculum' };
  // whether the citation has been checked against a catalogue or published record: a word with an icon
  const citeState = e => (e.checked === true ? h('span', { class: 'item-state done' }, ic('check', 16), h('span', { text: 'Citation verified' })) : h('span', { class: 'item-state lib-state-no' }, ic('info', 16), h('span', { text: 'Citation not checked' })));
  const citeMeta = e => h('div', { class: 'lib-meta' }, h('span', { text: kindName[e.kind] || 'Other' }), e.edition ? h('span', { text: e.edition }) : null, e.free ? h('span', { class: 'lib-free', text: 'Free to download from the publisher' }) : null, e.note ? h('span', { text: e.note }) : null);
  const unknownKey = k => h('p', { class: 'lib-cite' }, h('code', { text: k }), ' ', BL.ui.badge('Unknown reference', 'bad'));

  BL.views.library = {
    enter(root, arg) {
      const plan = /^plan(?:-([a-z0-9-]*))?$/.exec(arg || ''), figs = BL.figures && BL.figures.all().length ? BL.figures : null, wall = !!figs && arg === 'figures', nDocs = Object.keys(BL.REFS || {}).length;
      const areaKnown = k => (BL.AREAS || []).some(a => a[0] === k);
      let area = plan && plan[1] && areaKnown(plan[1]) ? plan[1] : (BL.AREAS || [])[0] ? BL.AREAS[0][0] : '';
      let stop = null;
      const show = v => { dropTier(); if (stop) stop(); stop = null; BL.clear(pg.panel); if (v === 'figs') stop = figs.gallery(pg.panel); else if (v === 'plan') readingPlan(pg.panel, area, a => { area = a; }); else registry(pg.panel); };
      const pg = BL.ui.page({ section: 'library', title: 'Library', purpose: 'Books, protocols and reports: every document the lessons and tutorials point to, and which of them point to it.' + (figs ? ' And every figure of the lessons.' : ''),
        tabs: { id: 'lib-tab', label: 'Library views', items: [['all', 'All documents'], ['plan', 'Reading plan']].concat(figs ? [['figs', 'Figures']] : []), value: wall ? 'figs' : plan ? 'plan' : 'all', hash: v => (v === 'plan' ? 'library-plan-' + area : v === 'figs' ? 'library-figures' : 'library'), onChange: show } });
      pg.panel.classList.add('lrn-flow');
      root.appendChild(pg.root);
      show(wall ? 'figs' : plan ? 'plan' : 'all');
      if (arg && !plan && !wall && nDocs) BL.unknownArg('library', arg, 'view');
      else if (plan && plan[1] && plan[1] !== area) BL.unknownArg('library', plan[1], 'area');
    }, leave() { dropTier(); },
  };

  function registry(wrap) {
    const keys = Object.keys(BL.REFS || {}), cited = citedKeys(), cix = citerIndex();
    const nChecked = keys.filter(k => BL.REFS[k].checked === true).length, nCited = keys.filter(k => cited.has(k)).length;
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
    const q = h('input', { class: 'input', id: 'lib-search', type: 'search', placeholder: 'Authors, titles and keys', autocomplete: 'off' });
    const only = BL.ui.toggle({ id: 'lib-f-free', label: 'Free from the publisher', check: true }), unc = BL.ui.toggle({ id: 'lib-f-cited', label: 'Cited in the program', check: true });
    const kindSel = BL.ui.select({ id: 'lib-kind', label: 'Kind', items: [['all', 'All']].concat(KINDS.map(k => [k[0], k[1]])), value: 'all', onChange: () => filtered() });
    const areaSel = BL.ui.select({ id: 'lib-f-area', label: 'Area', items: [['', 'All areas']].concat((BL.AREAS || []).map(a => [a[0], a[1]])), value: '', onChange: () => filtered() });
    const roleSel = BL.ui.select({ id: 'lib-f-role', label: 'Pathway', items: [['', 'All pathways']].concat((BL.ROLES || []).map(r => [r[0], r[2] || r[1]])), value: '', onChange: () => filtered() });
    const tiles = BL.ui.tiles([BL.ui.tile({ id: 'lib-t-docs', label: 'Documents', value: String(keys.length), sub: 'Texts, protocols, reports, papers and curricula' }), BL.ui.tile({ id: 'lib-t-cited', label: 'Cited by lessons', value: String(nCited), sub: keys.length - nCited ? (keys.length - nCited) + ' not cited yet' : '' }),
      BL.ui.tile({ id: 'lib-t-checked', label: 'Citations verified', value: nChecked + ' / ' + keys.length, sub: keys.length - nChecked ? (keys.length - nChecked) + ' not checked yet against a catalogue or published record' : 'All checked against a catalogue or published record', state: keys.length && nChecked === keys.length ? 'good' : '', stateLabel: 'Complete' })], {});
    tiles.classList.add('lrn-tiles');
    const allBtn = BL.ui.button({ id: 'lib-show-all', label: 'Show every document', size: 'small', kind: 'quiet', onClick: () => { showAll = !showAll; draw(); } });
    const allWord = () => { const lb = allBtn.querySelector('.btn-label'), tx = showAll ? 'Back to groups' : 'Show every document'; if (lb) lb.textContent = tx; else allBtn.textContent = tx; };
    const body = h('div', { class: 'lrn-paper lib-groups', id: 'lib-groups' }), extra = h('div'), count = h('p', { class: 'lrn-count', id: 'lib-count' });
    const note = h('p', { class: 'lrn-note', id: 'lib-note', text: 'No links are given: the publisher and title are enough to find a copy. Documents marked free are given away by their publisher.' }), line = h('div', { class: 'lrn-line' }, count);
    // on a phone the search and the documents come first, and the numbers of the library and its note stand after them
    const place = (tier, panel) => { if (tier === 'compact') wrap.append(panel, line, body, extra, tiles, note); else { line.appendChild(note); wrap.append(tiles, panel, line, body, extra); } };
    filterPanel({ id: 'lib-filters', place: place, more: 'Area, pathway, kind and more', find: finder('Search', q, 'lib-search'), selects: [areaSel, roleSel, kindSel], checks: [only, unc, allBtn], used: () => areaSel.value || roleSel.value || kindSel.value !== 'all' || only.value || unc.value });
    const FIRST = 8, STEP = 40, openK = {};
    let showAll = false;
    function draw() {
      BL.clear(body); BL.clear(extra); allWord();
      const w = q.value.trim().toLowerCase(), kind = kindSel.value === 'all' ? '' : kindSel.value, ar = areaSel.value, ro = roleSel.value, filtering = !!(w || kind || ar || ro || only.value || unc.value);
      let n = 0, seen = 0;
      const groups = KINDS.map(k => [k[0], k[1], []]), other = ['other', 'Other', []];
      for (const k of keys) { const e = BL.REFS[k]; const g = groups.find(x => x[0] === e.kind) || other; g[2].push(k); }
      for (const g of groups.concat([other])) {
        if (kind && g[0] !== kind) continue;
        const list = g[2].filter(k => { const e = BL.REFS[k], m = meta[k]; return (!w || (k + ' ' + e.cite).toLowerCase().indexOf(w) >= 0) && (!only.value || e.free) && (!unc.value || cited.has(k)) && (!ar || m.areas.has(ar)) && (!ro || !m.roles.size || m.roles.has(ro)); });
        if (!list.length) continue;
        n += list.length;
        // documents on arrival: the first group is open, with its first eight
        const isOpen = showAll || (openK[g[0]] !== undefined ? openK[g[0]] : filtering || seen === 0); seen++;
        const ul = h('ul', { class: 'lib-list' }), foot = h('div');
        let shown = 0;
        const more = ev => {
          const from = shown, to = Math.min(list.length, shown === 0 ? (showAll ? list.length : FIRST) : (showAll ? list.length : shown + STEP));
          for (; shown < to; shown++) ul.appendChild(h('li', null, entry(list[shown])));
          BL.clear(foot);
          if (shown < list.length) foot.appendChild(h('button', { class: 'btn small grp-more', type: 'button', id: 'lib-more-' + g[0], text: 'Show ' + Math.min(STEP, list.length - shown) + ' more (' + (list.length - shown) + ' left)', on: { click: more } }));
          // the button that was pressed has gone: the focus goes to the first document it brought
          if (ev && from) { const a = BL.$('lib-' + list[from]); if (a) { a.setAttribute('tabindex', '-1'); try { a.focus({ preventScroll: true }); } catch (e2) { /* the documents are there */ } } }
        };
        const gid = 'lib-group-' + g[0], bodyEl = h('div', { class: 'grp-b', id: gid + '-body', hidden: !isOpen }, ul, foot);
        if (isOpen) more();
        const hd = groupHead({ id: gid + '-toggle', body: gid + '-body', title: g[1], open: isOpen, count: list.length + (list.length === 1 ? ' document' : ' documents'),
          onClick: () => { const on = bodyEl.hidden; bodyEl.hidden = !on; hd.button.setAttribute('aria-expanded', String(on)); openK[g[0]] = on; if (on && !shown) more(); } });
        body.appendChild(h('section', { class: 'grp', id: gid }, hd.el, bodyEl));
      }
      count.textContent = n + ' of ' + keys.length + ' documents, grouped by kind';
      if (!n) body.appendChild(h('p', { class: 'lib-pad', id: 'lib-empty', text: 'No document matches these filters.' }));
      // keys the lessons cite that the registry does not know
      const unknown = [...cited].filter(k => !BL.REFS[k]);
      if (unknown.length) extra.appendChild(BL.ui.disclosure('Cited but not in the library (' + unknown.length + ')', [BL.ui.callout('warn', h('p', { class: 'small', text: 'These keys are cited by a module or tutorial but have no entry, so no citation can be shown. They need adding to the reading list.' })),
        h('ul', { class: 'lib-list' }, unknown.map(k => h('li', null, h('div', { class: 'lib-entry', 'data-unknown': k }, unknownKey(k), h('ul', { class: 'lib-cited' }, (cix[k] || []).map(citerLink))))))], { id: 'lib-unknown' }));
    }
    function entry(k) {
      const e = BL.REFS[k], c = cix[k] || [];
      const chapters = Array.isArray(e.chapters) && e.chapters.length ? h('details', { class: 'lib-cb' }, h('summary', { text: 'Chapters' + (e.edition ? ' (' + e.edition + ')' : '') }), h('ol', { class: 'lib-chapters' }, e.chapters.map(x => h('li', { text: x })))) : null;
      return h('div', { class: 'lib-entry', id: 'lib-' + k, 'data-ref': k }, citeNode(e.cite), citeState(e), citeMeta(e), chapters,
        c.length ? h('details', { class: 'lib-cb' }, h('summary', { text: 'Cited by ' + c.length + (c.length === 1 ? ' page' : ' pages') }), h('ul', { class: 'lib-cited' }, c.map(citerLink))) : h('p', { class: 'lrn-note', text: 'Not cited by any module or tutorial yet.' }));
    }
    function filtered() { draw(); sayResult(count.textContent); }
    q.addEventListener('input', filtered); only.onChange(filtered); unc.onChange(filtered);
    draw();
  }

  // the texts and passages the modules of one area cite, in the order of the syllabus
  function planFor(area) {
    const mods = (BL.MODULES || []).filter(m => m.area === area), tuts = (BL.TUTORIALS || []).filter(t => t.area === area), seen = new Map(), items = [];
    for (const m of mods) for (const x of m.refs || []) { const e = seen.get(x[0]) || { key: x[0], where: [] }; e.where.push({ from: 'Module: ' + m.title, link: '#module-' + m.id, where: x[1] || '' }); if (!seen.has(x[0])) { seen.set(x[0], e); items.push(e); } }
    for (const t of tuts) for (const x of t.refs || []) { const e = seen.get(x[0]) || { key: x[0], where: [] }; e.where.push({ from: 'Tutorial: ' + t.title, link: '#tutorial-' + t.id, where: x[1] || '' }); if (!seen.has(x[0])) { seen.set(x[0], e); items.push(e); } }
    return { mods: mods, tuts: tuts, items: items };
  }
  // the reading plan of one area; another area is drawn in place, and the address follows (#library-plan-<area>)
  function readingPlan(wrap, area, onArea) {
    const body = h('div', { class: 'lrn-flow' });
    const sel = BL.ui.select({ id: 'lib-plan-area', label: 'Area of the syllabus', items: (BL.AREAS || []).map(a => [a[0], a[1]]), value: area, onChange: v => { area = v; onArea(v); BL.link('library-plan-' + v); draw(); say(areaName(v) + ': ' + (BL.$('lib-plan-intro') || BL.$('lib-plan-empty') || body).textContent); } });
    wrap.append(h('div', { class: 'lrn-paper lrn-filters', id: 'lib-plan-bar' }, h('div', { class: 'lrn-bar' }, sel)), body);
    function draw() {
      BL.clear(body);
      const p = planFor(area);
      if (!p.items.length) { body.appendChild(BL.ui.callout('note', h('p', { text: 'No module or tutorial in this area cites a document yet.' }), { id: 'lib-plan-empty' })); return; }
      body.appendChild(h('p', { class: 'lrn-count', id: 'lib-plan-intro', text: p.mods.length + ' module' + (p.mods.length === 1 ? '' : 's') + ' and ' + p.tuts.length + ' tutorial' + (p.tuts.length === 1 ? '' : 's') + ' in this area cite ' + p.items.length + ' document' + (p.items.length === 1 ? '' : 's') + ', listed in the order you meet them.' }));
      body.appendChild(h('section', { class: 'lrn-paper', id: 'lib-plan-list', 'aria-label': 'Reading plan' }, h('ol', { class: 'lib-list lib-plan' }, p.items.map((it, i) => {
        const e = BL.REFS[it.key];
        return h('li', { class: 'lib-entry', 'data-ref': it.key }, h('span', { class: 'lib-num', 'aria-hidden': 'true', text: String(i + 1) }), e ? [citeNode(e.cite), citeState(e), citeMeta(e)] : unknownKey(it.key),
          h('ul', { class: 'lib-cited' }, it.where.map(w => h('li', null, h('a', { href: w.link, text: w.from }), ': ' + (w.where || 'no particular place named')))));
      }))));
    }
    draw();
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
      const C = BL.CURRICULA || {}, role = BL.role(), mineOnly = role && !BL.showAll(), keys = curKeys(false);
      const path = keys.indexOf(arg) >= 0 ? arg : keys[0];
      const roleName = role ? ((BL.ROLES || []).find(x => x[0] === role) || [0, role])[1] : '';
      const none = !keys.length || (mineOnly && !keys.some(curWritten));
      const pg = BL.ui.page({ section: 'map', title: 'Curriculum map', purpose: 'What each pathway asks for, and where this program teaches it: ' + (mineOnly ? 'the curricula for ' + roleName + ', ' : '') + 'every item of each framework or syllabus, with the modules that cover it.',
        tabs: path && C[path] ? { id: 'map-tab', label: 'Curricula', items: keys.map(k => [k, curName(k) + (curWritten(k) ? '' : ' (being written)')]), value: path, hash: v => 'map-' + v, onChange: v => { BL.clear(pg.panel); drawMap(pg.panel, v); } } : null });
      root.appendChild(pg.root);
      if (!Object.keys(C).length) { pg.body.appendChild(BL.ui.callout('warn', h('p', { text: 'The curriculum data file is not loaded.' }), { id: 'map-nodata' })); return; }
      if (none) {
        pg.body.insertBefore(BL.ui.callout('note', h('div', { class: 'stack' },
          h('p', { text: 'There is no item-by-item map for your pathway yet, because the dedicated syllabus has not been added. The modules and tools shared with your pathway are already on the Home page, and questions, tutorials and search follow your pathway.' }),
          h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#home', text: 'Open Home' }), BL.ui.button({ id: 'map-show-all', label: 'Show the radiation oncology maps', onClick: () => { BL.setRole(undefined, true); BL.go('map'); } }))), { title: 'The ' + roleName + ' curriculum map is being written', id: 'map-pending' }), pg.body.firstChild);
      }
      if (!path || !C[path]) return;
      pg.panel.classList.add('lrn-flow');
      drawMap(pg.panel, path);
      if (arg && path !== arg) BL.unknownArg('map', arg, 'curriculum');
    }, leave() { dropTier(); },
  };

  // one curriculum: its numbers, then one row for each area that opens to its items, then what no written module covers
  function drawMap(page, path) {
    const P = BL.CURRICULA[path];
    if (!curWritten(path)) { page.appendChild(BL.ui.callout('note', (P.version ? P.version : 'Its items are not in the program yet.'), { title: (P.title || curName(path)) + ' is being written. ', id: 'map-being-written' })); return; }
    const ix = mapIndex(), S = mapStats(path, ix), nPlan = Object.keys(BL.CURRICULA_PLAN || {}).length, nMods = Object.keys(BL.CURRICULA_PLAN || {}).filter(id => (BL.MODULES || []).some(m => m.id === id)).length;
    const short = S.planned > S.covered;       // some items wait for a module that is planned and not written: only then is "planned" a word of this page
    const pc = n => (S.total ? Math.round(100 * n / S.total) : 0), teap = path === 'teap', modName = id => { const m = (BL.MODULES || []).find(x => x.id === id); return m ? m.title : id; };

    page.appendChild(h('h2', { class: 'map-h', id: 'map-title', text: P.title + (P.version ? '. ' + P.version : '') }));
    const tiles = BL.ui.tiles([BL.ui.tile({ id: 'map-t-items', label: 'Items listed', value: String(S.total), sub: 'In ' + P.areas.length + ' areas' }),
      BL.ui.tile({ id: 'map-t-covered', label: 'Covered, written', value: S.covered + ' / ' + S.total, sub: pc(S.covered) + '% of the items', state: S.total && S.covered === S.total ? 'good' : '', stateLabel: 'Complete' }),
      short ? BL.ui.tile({ id: 'map-t-planned', label: 'Covered, planned', value: S.planned + ' / ' + S.total, sub: pc(S.planned) + '% of the items' }) : null,
      teap ? BL.ui.tile({ id: 'map-t-exam', label: 'Written-exam outcomes covered', value: S.examCovered + ' / ' + S.exam }) : null,
      BL.ui.tile({ id: 'map-t-progress', label: 'Your progress through them', value: Math.round(100 * S.progress), unit: '%', sub: 'Of the items covered' })].filter(Boolean), {});
    tiles.classList.add('lrn-tiles');
    page.appendChild(tiles);
    const uses = teap && P.exams ? ['written', 'oral', 'practical', 'outside'].map(k => (P.exams[k] ? h('p', { text: P.exams[k] }) : null)).filter(Boolean) : [];

    // filters: they choose the items; an area with a match opens, one without is out of the list, and clearing them puts the rows back
    const areas = [], rows = [];
    let fState = 'all', fText = '';
    const shown = h('p', { class: 'lrn-count', id: 'map-shown' });
    const applyFilter = () => {
      const on = fState !== 'all' || !!fText; let n = 0;
      for (const r of rows) { const okS = fState === 'all' || r.status === fState || (fState === 'gap' && r.status !== 'covered'); const okT = !fText || r.hay.indexOf(fText) >= 0; r.el.hidden = !(okS && okT); if (!r.el.hidden) n++; }
      for (const g of page.querySelectorAll('.map-topic')) { let sub = null, live = 0, all = 0; for (const x of Array.from(g.children)) { if (x.classList.contains('map-g')) { if (sub) sub.hidden = !live; sub = x; live = 0; } else if (x.classList.contains('map-lo') && !x.hidden) { live++; all++; } } if (sub) sub.hidden = !live; g.hidden = !all; }
      for (const a of areas) { const m = a.rows.filter(x => !x.hidden).length; a.el.hidden = on && !m; if (on) a.set(m > 0, true); else a.set(a.was); }
      list.firstChild.hidden = on && !n;
      shown.textContent = on ? (n ? n + ' of ' + rows.length + ' items shown' : 'No item matches. Choose All items or change the search.') : rows.length + ' items in ' + areas.length + ' areas. Open an area for its items and the modules that teach them.';
    };
    const fseg = BL.ui.seg({ id: 'map-filter', label: 'Show', items: [['all', 'All items'], ['covered', 'Covered'], short ? ['planned', 'Planned only'] : null, ['gap', 'Not covered']].filter(Boolean), value: 'all', onChange: v => { fState = v; applyFilter(); sayResult(shown.textContent); } });
    const fsearch = h('input', { class: 'input', id: 'map-search', type: 'search', placeholder: 'Item text or id', autocomplete: 'off' });
    fsearch.addEventListener('input', () => { fText = fsearch.value.trim().toLowerCase(); applyFilter(); sayResult(shown.textContent); });
    const list = h('div', { class: 'map-cov', id: 'map-areabars', role: 'group', 'aria-label': 'Coverage by area' }, h('div', { class: 'map-row is-head', 'aria-hidden': 'true' }, h('span', { text: 'Area' }), h('span', { text: 'Covered by written modules' }), h('span', { text: 'Items' }), h('span', { text: 'State' })));
    const head = h('div', { class: 'map-head' }), title = h('h2', { id: 'map-coverage-title', text: 'Coverage by area' }), find = finder('Search the items', fsearch, 'map-search');
    const sub = h('div', { class: 'map-sub' }, shown, BL.ui.button({ id: 'map-open-all', label: 'Open all', size: 'small', kind: 'quiet', onClick: () => areas.forEach(b => b.set(true)) }), BL.ui.button({ id: 'map-close-all', label: 'Close all', size: 'small', kind: 'quiet', onClick: () => areas.forEach(b => b.set(false)) }));
    page.appendChild(h('section', { class: 'lrn-paper', id: 'map-coverage', 'aria-labelledby': 'map-coverage-title' },
      head,
      list));
    page.appendChild(h('p', { class: 'lrn-note', id: 'map-wording', text: 'Wording is condensed from the source documents, not quoted: check the originals for the exact text.' }));
    if (P.note) page.appendChild(h('p', { class: 'lrn-note', id: 'map-note', text: P.note }));       // what the list holds and what it leaves out: always in view
    onWidth(head, tier => {
      BL.clear(head); head.appendChild(title);
      if (tier === 'compact') head.appendChild(BL.ui.disclosure('Choose, search or open the items', h('div', { class: 'lrn-flow' }, fseg, find, sub), { id: 'map-filters-more', open: fState !== 'all' || !!fText }));
      else { head.append(fseg, find); head.parentNode.insertBefore(sub, head.nextSibling); }
    });

    for (const a of P.areas) {
      let n = 0, c = 0, pl = 0;
      const aid = String(a.id).replace(/\s+/g, ''), body = h('div', { class: 'map-body', id: 'map-body-' + aid, hidden: true }), mine = [];
      for (const tp of a.topics) {
        const tb = h('div', { class: 'map-topic' }, h('h4', { text: (teap ? tp.id + '  ' : '') + tp.title }), tp.note ? h('p', { class: 'lrn-note', text: tp.note }) : null);
        let g = null;
        for (const l of tp.los) {
          const e = ix.idx[path][l.id], some = e.mods.length || e.planned.length;
          n++; if (e.mods.length) c++; if (some) pl++;
          if (l.g && l.g !== g) { tb.appendChild(h('div', { class: 'map-g', text: l.g })); g = l.g; }
          const mods = h('div', { class: 'mods' }, e.mods.map(mid => h('a', { class: 'map-chip', href: '#module-' + mid, text: modName(mid) })),
            e.planned.filter(mid => e.mods.indexOf(mid) < 0).map(mid => h('span', { class: 'map-chip plan', text: ((BL.CURRICULA_PLAN[mid] || {}).title || mid) + ' (planned, not written yet)' })), some ? null : BL.ui.badge('No module', 'bad'));
          const info = h('div', null, h('span', { text: l.text }), teap ? h('div', { class: 'map-ev' }, 'Assessment evidence: ' + l.ev + (l.exam ? ' · Written exam' : '')) : null);
          const row = h('div', { class: 'map-lo', 'data-lo': l.id }, h('div', { class: 'id', text: l.id }), info, mods);
          rows.push({ el: row, status: e.mods.length ? 'covered' : e.planned.length ? 'planned' : 'none', hay: (l.id + ' ' + l.text).toLowerCase() }); mine.push(row);
          if (l.els && l.els.length) {
            const els = h('div', { class: 'map-els', hidden: true }, l.note ? h('p', { text: l.note }) : null, h('ul', null, l.els.map(x => h('li', { 'data-el': x.id, text: x.text }))));
            const tg = h('button', { class: 'btn quiet small', type: 'button', 'aria-expanded': 'false', text: 'Elements (' + l.els.length + ')', on: { click: () => { els.hidden = !els.hidden; tg.setAttribute('aria-expanded', String(!els.hidden)); } } });
            info.appendChild(h('div', null, tg)); row.appendChild(els);
          }
          tb.appendChild(row);
        }
        body.appendChild(tb);
      }
      const use = teap ? [a.exam ? 'Written exam' : 'Not in the written exams', a.oral ? 'Oral' : '', a.practical ? 'Practical' : ''].filter(Boolean).join(', ') : '';
      const btn = h('button', { type: 'button', id: 'map-area-' + aid, 'aria-expanded': 'false', 'aria-controls': 'map-body-' + aid, text: a.title });
      const bar = h('span', { class: 'map-bar', 'aria-hidden': 'true' }, h('i')); bar.firstChild.style.width = (n ? 100 * c / n : 0).toFixed(1) + '%';
      if (pl > c) { const m = h('i', { class: 'plan' }); m.style.width = (100 * pl / n).toFixed(1) + '%'; bar.appendChild(m); }
      const state = c === n ? h('span', { class: 'item-state done' }, ic('check', 16), h('span', { text: 'Complete' })) : h('span', { class: 'item-state', text: (n - c) + ' missing' });
      const el = h('section', { class: 'map-area', 'data-area': a.id, 'aria-labelledby': 'map-area-' + aid }, h('div', { class: 'map-row' },
        h('div', { class: 'map-name' }, ic('chevron-right', 16), h('h3', null, btn), h('p', null, a.id !== a.title ? h('span', { class: 'id', text: a.id }) : null, use ? h('span', { text: use }) : null, pl > c ? h('span', { text: (pl - c) + ' more in the plan' }) : null)),
        bar, h('span', { class: 'map-val', text: c + ' of ' + n }), state), body);
      const box = { el: el, rows: mine, was: false, set: (on, quiet) => { body.hidden = !on; btn.setAttribute('aria-expanded', String(on)); el.classList.toggle('is-open', on); if (!quiet) box.was = on; } };
      btn.addEventListener('click', () => box.set(body.hidden));
      areas.push(box); list.appendChild(el);
    }
    page.appendChild(h('p', { class: 'lrn-note', id: 'map-count', text: (nMods >= nPlan ? 'Every module planned for these curricula is written.' : nMods + ' of the ' + nPlan + ' planned modules are written so far. A dashed module name is planned but not written yet.') + (short ? ' On a bar, the mark is the share covered once the planned modules exist.' : '') }));
    applyFilter();

    // what is not covered
    const un = S.uncovered;
    page.appendChild(BL.ui.panel('Not covered by any written module yet (' + un.length + ')', un.length ? [h('p', { class: 'lrn-note', text: 'These need a module that names them in its outcome list. Those marked planned have a module named for them in the syllabus plan that is not written yet.' }),
      h('ul', { class: 'map-ul' }, un.map(u => h('li', { 'data-un': u.id }, h('code', { text: u.id }), ' ' + u.text + ' ', u.planned.length ? h('span', { class: 'map-ev', text: 'Planned: ' + u.planned.map(p => (BL.CURRICULA_PLAN[p] || {}).title || p).join(', ') }) : BL.ui.badge('No module planned', 'bad'))))] : h('p', { class: 'small', text: 'Every item is covered by at least one module.' }), { id: 'map-uncovered' }));
    const unm = ix.unmapped.filter(m => !curRoles(path) || !Array.isArray(m.roles) || m.roles.some(r => curRoles(path).indexOf(r) >= 0));   // only modules that serve this curriculum's pathway
    if (!teap && unm.length) page.appendChild(BL.ui.panel('Modules with no ' + P.title.split(' ')[0] + ' codes', [h('p', { class: 'lrn-note', text: 'These modules state where they sit in prose only.' }),
      h('ul', { class: 'map-ul' }, unm.map(m => h('li', null, h('a', { href: '#module-' + m.id, text: m.title }), ': ' + (m.abr || 'no statement'))))], { id: 'map-unmapped' }));
    if (uses.length) page.appendChild(BL.ui.disclosure('How the examinations use the outcomes', h('div', { class: 'map-uses' }, uses), { id: 'map-exams', open: ['compact', 'medium'].indexOf(BL.ui.tier ? BL.ui.tier() : '') < 0 }));
    const bad = Object.keys(ix.unknown);
    if (teap && bad.length) page.appendChild(BL.ui.callout('warn', h('p', { class: 'small', text: 'Modules citing identifiers that are not in the framework data: ' + bad.map(m => m + ' (' + ix.unknown[m].join(', ') + ')').join('; ') + '.' }), { id: 'map-unknown' }));
  }

  // ================= tutorials written for this file =================
  BL.addTutorial({ id: 'attenlead', title: 'Attenuation of gamma rays by lead', area: 'physics', level: 1, minutes: 25,
    summary: 'Measure how much of a narrow gamma beam gets through 1 cm of lead on the bench, turn it into an attenuation coefficient and a half-value layer, and use that to size a shield.',
    modules: ['photons'], needs: 'The exponential law of attenuation, I&nbsp;=&nbsp;I<sub>0</sub>&nbsp;e<sup>−μx</sup>.',
    steps: [
      { h: 'Open the experiment and read the open beam', go: ['bench-atten', 'Open the attenuation bench'],
        body: '<p>The bench holds a thin photon beam, a slab and a small collector far behind it. The collector sees almost only photons that went straight through, which is what <b>narrow-beam</b> geometry means. The source is 0.662 MeV (the line of caesium-137). The slab starts as 1 cm of lead.</p><p>First erase the lead (choose the eraser tool and drag over the slab), press Run and let it reach 300 000 histories. In the Regions panel read the <b>share of beam energy</b> at the collector.</p>',
        ask: { q: 'With no slab, what share of the beam energy reaches the collector?', ans: 99.7, tol: 0.5, unit: '%', why: '<p>Almost all of it. The collector is a little wider than the beam, so the open reading is close to, but not exactly, 100%. What matters is that you use this reading, not 100%, as the reference when you form a ratio: any small loss that is common to both runs then cancels.</p>' } },
      { h: 'Put the lead back and measure the transmitted share',
        body: '<p>Rebuild the slab: the lead tool, from 12 to 13 cm along the beam, across the full height of the beam (the original scene has it). Alternatively reload the experiment from the list to restore it. Run to 300 000 histories again and read the share at the collector.</p><p>The Monte Carlo uncertainty is shown next to the reading: it is a few tenths of a percent of the reading, so your value will differ from mine by about that much.</p>',
        ask: [{ q: 'With the 1 cm lead slab, what share of the beam energy reaches the collector?', ans: 30.6, tol: 1.0, unit: '%', why: '<p>About 31%. Lead is dense (11.35 g/cm³), and 1 cm of it is not quite two half-value layers for this energy. The attenuation coefficient of the table gives 28.4%. The other 2% are photons that scattered <b>coherently</b> in the lead: they keep their energy and turn only a little, and on this bench nearly all of them still reach the collector.</p>' },
          { q: 'Transmission T = (share with the slab) ÷ (share without it). What is T?', ans: 0.307, tol: 0.01, why: '<p>T is dimensionless. Dividing by the open reading removes anything that is the same in both runs.</p>' }] },
      { h: 'The attenuation coefficient and the half-value layer',
        body: '<p>For a narrow beam T = e<sup>−μx</sup>, so μ = −ln(T) ÷ x with x the slab thickness. The half-value layer is the thickness that halves the beam: HVL = ln 2 ÷ μ.</p>',
        ask: [{ q: 'Calculate μ for lead at this energy from your transmission and x = 1 cm.', ans: 1.18, tol: 0.05, unit: 'cm⁻¹', why: '<p>μ = −ln(0.307) ÷ 1 cm ≈ 1.18 cm⁻¹. The simulator\'s own attenuation table gives 1.26 cm⁻¹ at this energy (see the Data page). That value counts every interaction, and 0.08 cm⁻¹ of it is coherent scattering, which this collector does not notice. No real geometry is perfectly narrow-beam; this is why tables give the coefficient with and without coherent scattering.</p>' },
          { q: 'Calculate the half-value layer of lead at this energy.', ans: 0.587, tol: 0.03, unit: 'cm', why: '<p>HVL = 0.693 ÷ 1.18 cm⁻¹ ≈ 0.59 cm. With the 1.26 cm⁻¹ of the table it is 0.55 cm.</p>' }] },
      { h: 'A shield for a thousandth, then a harder beam',
        body: '<p>A shielding question that is solved with the numbers you now have. Use μ = 1.26 cm⁻¹ for lead at 0.662 MeV.</p>',
        ask: [{ q: 'What thickness of lead, in narrow-beam geometry, reduces this beam to 1% (a factor of 100)?', ans: 3.66, tol: 0.15, unit: 'cm', why: '<p>x = ln(100) ÷ μ = 4.605 ÷ 1.26 cm⁻¹ = 3.65 cm, which is 6.6 half-value layers. A real shield must also allow for scatter that the narrow-beam figure leaves out (broad-beam build-up, the next experiment on the bench), so this is a lower bound.</p>' },
          { q: 'Now change the source energy to 1.25 MeV (the mean of the two cobalt-60 lines), keep 1 cm of lead and run again. What share reaches the collector?', ans: 52.3, tol: 1.5, unit: '%', why: '<p>About 52%: the harder beam passes much more easily, so the half-value layer is about 1.07 cm. In lead the photoelectric effect falls off steeply with energy, and at these energies Compton scattering takes over as the main process, which has a much lower coefficient.</p>' },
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
        body: '<p>Reference dosimetry specifies the quality of a photon beam by the ratio of the doses at 20 cm and 10 cm depth. The panel shows the ratio D(20) ÷ D(10). Dosimetry protocols convert that ratio to the index TPR<sub>20,10</sub> with an empirical relation, TPR<sub>20,10</sub> = 1.2661 × (D<sub>20</sub> ÷ D<sub>10</sub>) − 0.0595, which holds for a beam with a flattening filter, a 10 × 10 cm² field and a water surface 100 cm from the source.</p>',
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
        body: '<p>Choose Experiment: <b>Slab cavity</b>, beam <b>Cobalt-60</b>, cavity gas <b>Air</b>, wall <b>None</b>, gap <b>2 mm</b>. A wide photon beam crosses water with a thin air gap. The gap is so thin that the electrons crossing it are those of the water: a Bragg-Gray cavity. Start the run and wait for the panel to show the Spencer-Attix water-to-air stopping-power ratio. The calculation uses the electron fluence sampled during the run.</p>',
        ask: { q: 'What is the Spencer-Attix stopping-power ratio, water to air, shown by the page for cobalt-60?', ans: 1.13, tol: 0.01, why: '<p>About 1.13 for cobalt-60; accepted values in the dosimetry protocols are close to 1.13 as well. The ratio is the mass collision stopping power of water divided by that of air, averaged over the electron spectrum. It is above 1 because water is the denser electron material per unit mass, so more energy is lost per gram in water.</p>' } },
      { h: 'Measure the ratio and compare',
        body: '<p>Continue the experiment to 8 million histories (a couple of minutes, depending on the computer). The page gives the dose to water divided by the dose to the air cavity, with its uncertainty.</p>',
        ask: [{ q: 'What ratio of dose to water to dose to the cavity gas does the run give?', ans: 1.13, tol: 0.05, why: '<p>With enough histories the ratio is the stopping-power ratio, to within the statistical uncertainty of the run. At a million histories the uncertainty is about 3%, which is why this step needs a long run: the cavity is small and few interactions happen in it.</p>' },
          { q: 'Change the cavity gas to water gas (water at the density of air) and run again. What ratio do you expect, to two decimal places, and why?', model: '<p>1.00. The cavity then has the same atomic composition as the wall, differing only in density, which is the Fano condition for the electron fluence. The dose to the gas equals the dose to water, whatever the stopping-power ratio of air and water, so the ratio of the two doses is one. This is the same result as the first step, reached with a photon beam instead of an electron source.</p>' }] },
      { h: 'What a real chamber adds',
        body: '<p>Choose Experiment: <b>Farmer-type chamber</b> and read the explanation on the page. The ratio of dose to water to the chamber reading, divided by the stopping-power ratio, is the overall perturbation. Do not run this one to a long time unless you wish: the cavity is small and nearly empty.</p>',
        ask: { q: 'Name three effects that make a real chamber differ from a perfect Bragg-Gray cavity, and say which one a graphite wall chiefly addresses.', model: '<p>The wall is not water, so the electrons that reach the gas come partly from a different material (the wall perturbation, addressed by choosing a wall that is close to water or air in atomic number, such as graphite). The central electrode is a different material and disturbs the electron fluence. The cavity displaces water, so the fluence at the centre differs from the fluence at the same point in undisturbed water (the displacement or gradient correction). A finite cavity is also not infinitely thin, so the Bragg-Gray condition holds only approximately.</p>' } },
    ],
    wrap: '<p><b>Take away.</b> The Fano test checks that a transport code conserves electron fluence across a boundary, and cavity theory then turns the reading of a gas cavity into dose to water with the stopping-power ratio. For cobalt-60 that ratio is about 1.13 for air.</p><p>What a real measurement adds: a calibrated electrometer and chamber, the corrections for temperature and pressure, polarity and recombination, and the chamber-specific perturbation factors that these cavity calculations give you a feel for. Calibration of an actual beam follows a protocol (see the reference dosimetry tab of the chamber lab).</p>',
    refs: [['attix', 'the chapters on cavity theory'], ['trs398', ''], ['tg51', ''], ['podgorsak', 'Chapter 9']] });

  // ---------- exposed for tests ----------
  BL.learn = { curKeys: curKeys, curRoles: curRoles, parseNum: parseNum, check: check, syncGuide: syncGuide, citeParts: citeParts, citers: citers, citedKeys: citedKeys, planFor: planFor, mapIndex: mapIndex, mapStats: mapStats, stepDone: stepDone };
})();
