/* Beamline Lab, Learn area: the study plan (#plan, #plan-setup, #plan-remind, #plan-supervisor, #plan-month).
 * A trainee picks a pathway, a start date, target dates (examination, oral, review), hours a week and the days they study;
 * the planner orders the pathway's modules, tutorials, assignments, question sets and spaced review, fills the weeks up to each
 * target with a revision and mock-paper buffer before examinations, and shows the result as a timeline and a month view.
 * A supervisor can build a set of items with due dates and export it as a versioned JSON file; trainees import it and it merges
 * into their plan. The plan exports as an iCalendar (.ics) file, so the trainee's own calendar sends the reminders.
 * The program makes no network calls: it cannot send email or text messages itself.
 *
 * Saved state: BL.store 'plan' = { v, pathway, start, targets: [{ id, title, date, kind }], hours, days: [0-6], include: { modules, tutorials,
 *   assignments, questions, review, mock }, items: [item], sets: [{ id, title, note, at, n }], sv: { id, title, note, items }, rem: { mode, time,
 *   alarmTime, alarms, scope }, rev, notify, notified: { date }, removed: [ids of planned items taken out by hand], passed: [targets whose day
 *   has gone by], early: [{ id, text }] and noExam (targets before the start of the last build) }.
 * item = { id, kind: module|tutorial|assignment|questions|review|revision|mock|custom, ref, title, minutes, due: 'YYYY-MM-DD', link, by: plan|me|supervisor,
 *   target, big, done, set, note, before (finished before the plan was built) }. An item of sv has an id for life, so a file saved again finds it.
 * Dates are local calendar dates ('YYYY-MM-DD'); the .ics file uses floating local times, so no time zone is stored anywhere.
 * Pure functions for tests are on BL.plan (generate, build, replan, dueSoon, ics, supervisor export and import, text). */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;

  // ---------- dates (local calendar days, held as 'YYYY-MM-DD'; computed at noon so a daylight-saving change never shifts a day) ----------
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const pad = n => (n < 10 ? '0' : '') + n;
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3], 12); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null; };
  const validDay = s => !!parseDay(s);
  // a date that somebody gives: a year before 2000 is a year half typed ("0002"), not a date here. A saved item keeps whatever date it has.
  const typedDay = s => validDay(s) && String(s) >= '2000';
  const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
  const dowOf = s => parseDay(s).getDay();
  const mondayOf = s => addDays(s, -((dowOf(s) + 6) % 7));
  const nice = s => { const d = parseDay(s); return d ? DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()] : String(s || ''); };
  const niceY = s => { const d = parseDay(s); return d ? nice(s) + ' ' + d.getFullYear() : String(s || ''); };
  const clock = () => (BL.plan && typeof BL.plan.clock === 'function' ? BL.plan.clock() : Date.now());
  const today = () => ymd(new Date(clock()));
  const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const clean = (s, n) => String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 200);
  const arr = x => (Array.isArray(x) ? x : []);
  const slug = s => /^[a-z0-9][a-z0-9-]*$/.test(String(s || '')) && String(s).length <= 60;
  const rid = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
  const hoursText = min => (Math.round(min / 6) / 10) + ' h';
  const S = () => BL.syllabus || {};

  // ---------- saved plan ----------
  const DEF_INC = { modules: true, tutorials: true, assignments: true, questions: true, review: true, mock: true };
  const DEF_REM = { mode: 'allday', time: '19:00', alarmTime: '09:00', alarms: ['day', 'eve'], scope: 'all' };
  function load() {
    let p = BL.store.get('plan', null);
    if (!p || typeof p !== 'object' || Array.isArray(p)) p = {};
    p.v = 1;
    if (!Array.isArray(p.targets)) p.targets = [];
    if (!Array.isArray(p.items)) p.items = [];
    if (!Array.isArray(p.sets)) p.sets = [];
    if (!Array.isArray(p.days) || !p.days.length) p.days = [1, 2, 3, 4, 5];
    if (!(p.hours >= 1)) p.hours = 6;
    p.include = Object.assign({}, DEF_INC, p.include || {});
    p.rem = Object.assign({}, DEF_REM, p.rem || {});
    if (!p.sv || typeof p.sv !== 'object') p.sv = { id: rid(), title: '', note: '', items: [] };
    if (!Array.isArray(p.sv.items)) p.sv.items = [];
    if (!p.sv.id) p.sv.id = rid();
    p.sv.items = p.sv.items.filter(x => x && typeof x === 'object');
    withIds(p.sv.items);
    if (!Array.isArray(p.removed)) p.removed = [];
    if (!Array.isArray(p.passed)) p.passed = [];
    if (!Array.isArray(p.early)) p.early = [];
    if (!(p.rev >= 0)) p.rev = 0;
    if (!p.notified || typeof p.notified !== 'object') p.notified = {};
    return p;
  }
  // Gives every item of a supervisor's set an id. An item without one (a set made before the ids were kept) gets its number in the
  // list, which is the id that the files saved from that set carry.
  function withIds(list) {
    const used = new Set();
    for (const x of list) { if (slug(x.id) && !used.has(x.id)) used.add(x.id); else x.id = ''; }
    list.forEach((x, i) => { if (x.id) return; let n = i + 1; while (used.has('i' + n)) n++; x.id = 'i' + n; used.add(x.id); });
    return list;
  }
  const get = () => load();
  const put = p => { BL.store.set('plan', p); return p; };
  const pathwayOf = p => (BL.ROLES.some(r => r[0] === p.pathway) ? p.pathway : BL.role() || 'romp');
  const pathwayName = r => { const x = BL.ROLES.find(y => y[0] === r); return x ? x[1] : r; };
  const startOf = p => (validDay(p.start) ? p.start : today());

  // ---------- links and what the program already knows is done ----------
  const KINDS = { module: 'Read', tutorial: 'Tutorial', assignment: 'Assignment', questions: 'Questions', review: 'Review', revision: 'Revision', mock: 'Mock paper', custom: 'Own item' };
  const linkFor = (kind, ref) => (kind === 'module' || kind === 'tutorial' || kind === 'assignment' || kind === 'questions') && slug(ref) ? kind + '-' + ref
    : kind === 'review' ? 'questions-due' : kind === 'revision' ? 'questions-dash' : kind === 'mock' ? 'questions' : '';
  const findMod = id => arr(S().all && S().all()).find(m => String(m.id) === String(id)) || null;
  const topicTotal = t => { const c = S().counts ? S().counts(t) : { mc: [], sa: [], wp: [] }; return c.mc.length + c.sa.length + c.wp.length; };
  // Questions count towards a tick when the latest answer to them was right (the syllabus page's "secure"), not when they were merely tried.
  const topicSecure = t => { const q = S().questionStats ? S().questionStats([t]) : null; return q ? q.secure : 0; };
  function autoDone(it) {
    try {
      if (it.kind === 'module') { const m = findMod(it.ref); return !!(m && BL.moduleProgress(m).read); }
      if (it.kind === 'tutorial') return !!(S().tutorialDone && S().tutorialDone(it.ref));
      if (it.kind === 'assignment') { const a = BL.store.get('assign', {}) || {}; return !!(a[it.ref] && a[it.ref].done); }
      if (it.kind === 'questions') { const tot = topicTotal(it.ref); return tot > 0 && topicSecure(it.ref) >= Math.min(10, tot); }
    } catch (e) { /* a missing registry just means "not known to be done" */ }
    return false;
  }
  const isDone = it => !!(it && (it.done || autoDone(it)));
  // Work finished before the plan was built stands in the plan with its tick, but it is not study time of the week it stands in.
  const earlier = it => !!it.before && isDone(it);
  const minutesOf = list => list.reduce((s, x) => s + (earlier(x) ? 0 : x.minutes), 0);
  const earlierText = list => { const n = list.filter(earlier).length; return n ? ', ' + n + ' done before the plan' : ''; };

  // ---------- the planner ----------
  const AREA_FIRST = { dimp: ['imaging', 'physics', 'dosimetry', 'qa', 'radbio', 'protection', 'professional'], hp: ['protection', 'physics', 'radbio', 'dosimetry', 'professional', 'qa', 'imaging'] };
  // The modules of a pathway in teaching order: foundations first (areas in the program's order, a pathway's own areas first), then the curriculum order within an area.
  function modulesFor(role) {
    const list = arr(S().visible && S().visible(true)).filter(m => BL.serves(m, role));
    const keys = arr(BL.AREAS).map(a => a[0]), known = new Set(keys), first = (AREA_FIRST[role] || []).filter(k => known.has(k));
    const out = [];
    for (const k of first.concat(keys.filter(x => first.indexOf(x) < 0), ['other'])) {
      const mods = list.filter(m => (k === 'other' ? !known.has(m.area) : m.area === k));
      if (mods.length) for (const m of S().orderIn(mods, 'teap')) out.push(m);
    }
    return out;
  }
  const words = m => arr(m.lesson).reduce((s, x) => s + String(Array.isArray(x) ? x[1] : x || '').replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length, 0);
  const round5 = x => Math.max(5, Math.round(x / 5) * 5);
  // The items a pathway offers, in the order to study them: for each module, read it, do its tutorials and assignments, then its questions.
  function pool(role, inc) {
    const out = [], usedT = new Set(), usedA = new Set(), usedQ = new Set(), all = arr(S().all && S().all());
    for (const m of modulesFor(role)) {
      const mine = new Set([String(m.id)]);
      for (const o of all) if (o.supersededBy && String(o.supersededBy) === String(m.id)) mine.add(String(o.id));
      if (inc.modules) out.push({ id: 'm-' + m.id, kind: 'module', ref: String(m.id), title: 'Read: ' + m.title, minutes: Math.max(20, round5(words(m) / 60)), mod: String(m.id) });
      if (inc.tutorials) for (const t of arr(S().tutorialsFor && S().tutorialsFor(m))) {
        if (usedT.has(t.id) || !slug(t.id) || (S().tutorialServes && !S().tutorialServes(t, role))) continue;
        usedT.add(t.id); out.push({ id: 't-' + t.id, kind: 'tutorial', ref: String(t.id), title: 'Tutorial: ' + t.title, minutes: Math.max(10, Math.round(+t.minutes || 30)), mod: String(m.id) });
      }
      if (inc.assignments) for (const a of arr(BL.ASSIGNMENTS)) {
        if (usedA.has(a.id) || !slug(a.id) || !(mine.has(String(a.module)) || arr(m.assign).indexOf(a.id) >= 0)) continue;
        usedA.add(a.id); out.push({ id: 'a-' + a.id, kind: 'assignment', ref: String(a.id), title: 'Assignment: ' + a.title, minutes: Math.max(10, parseInt(a.time, 10) || 25), mod: String(m.id) });
      }
      if (inc.questions) {
        const topics = arr(m.topics).length ? arr(m.topics) : [m.id], t = topics.find(x => slug(x) && !usedQ.has(x) && topicTotal(x) >= 1);
        if (t) { usedQ.add(t); out.push({ id: 'q-' + t, kind: 'questions', ref: String(t), title: 'Practise questions: ' + m.title, minutes: round5(Math.min(10, topicTotal(t)) * 2.5), mod: String(m.id) }); }
      }
    }
    return out;
  }
  const normDays = d => { const x = Array.from(new Set(arr(d).map(Number).filter(n => n >= 0 && n <= 6))).sort((a, b) => a - b); return x.length ? x : [1, 2, 3, 4, 5]; };
  const studyDays = (from, to, days) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) if (days.indexOf(dowOf(d)) >= 0) out.push(d); return out; };
  const REVIEW_MIN = 20, HOURS_MAX = 60;
  const OVER = 'Even ' + HOURS_MAX + ' hours a week would not fit everything: include less, or choose a later date.', NO_EXAM = 'The plan has no examination in it.';
  // Targets that do not come after the start: nothing can be planned for them, and the page says so. One whose day went by while the
  // plan ran (passed, set by replan) is no mistake and is left out here.
  const isExam = t => t.kind === 'exam' || t.kind === 'oral', targetKey = t => t.id + ' ' + t.date;
  const earlyTargets = (targets, start, passed) => arr(targets).filter(t => t && validDay(t.date) && t.date <= start && arr(passed).indexOf(targetKey(t)) < 0);
  const named = t => '“' + (clean(t.title, 80) || 'Target') + '” (' + niceY(t.date) + ')';
  const earlyText = (t, start) => named(t) + ' is not after the start date (' + niceY(start) + '), so nothing is planned for it.';

  // generate(cfg, { skipDone, leaveOut, passed }) -> { items, unplaced, load, totalMin, placedMin, suggestHours, notes, early, noExam }
  // Each item gets a due date: the day it is finished. Content stops before each examination's revision buffer; nothing is placed
  // beyond the capacity of hours a week (spaced review takes 20 minutes of every week first), and what does not fit is returned in `unplaced`.
  function generate(cfg, o) {
    o = o || {};
    const role = BL.ROLES.some(r => r[0] === cfg.pathway) ? cfg.pathway : BL.role() || 'romp', inc = Object.assign({}, DEF_INC, cfg.include || {});
    const start = validDay(cfg.start) ? cfg.start : today(), days = normDays(cfg.days);
    const hoursMin = Math.max(30, Math.min(HOURS_MAX, +cfg.hours || 6) * 60), reviewMin = inc.review ? Math.min(REVIEW_MIN, hoursMin / 4) : 0;
    const perDay = (hoursMin - reviewMin) / days.length;
    const targets = arr(cfg.targets).filter(t => t && validDay(t.date) && t.date > start).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const early = earlyTargets(cfg.targets, start, o.passed), noExam = early.some(isExam) && !targets.some(isExam);
    const notes = early.map(t => earlyText(t, start)), load = {}, items = [], leaveOut = new Set(arr(o.leaveOut));
    if (noExam) notes.push(NO_EXAM);
    let queue = pool(role, inc).filter(x => !leaveOut.has(x.id));
    const skipped = o.skipDone ? queue.filter(x => isDone(x)) : [];
    if (o.skipDone) queue = queue.filter(x => !isDone(x));
    const totalMin = queue.reduce((s, x) => s + x.minutes, 0);
    const addLoad = (d, m) => { load[d] = (load[d] || 0) + m; };
    // place queue items one after another into the given days (each day holds perDay minutes); stops at the first item that does not fit
    function fillInto(dayList, q, targetId, by) {
      let i = 0, used = 0;
      while (q.length && i < dayList.length) {
        const it = q[0], left = (dayList.length - i) * perDay - used;
        if (it.minutes > left + 1e-6) break;
        let need = it.minutes, last = dayList[i];
        while (need > 1e-9) {
          const take = Math.min(need, perDay - used);
          if (take > 1e-9) { addLoad(dayList[i], take); need -= take; used += take; last = dayList[i]; }
          if (perDay - used < 1e-6) { i++; used = 0; }
        }
        items.push(Object.assign({}, it, { due: last, by: by || 'plan', target: targetId || '', big: !!it.big }));
        q.shift();
      }
    }
    let segStart = start, lastDate = start;
    if (!targets.length) {
      const horizon = addDays(start, 740), dayList = studyDays(start, horizon, days);
      fillInto(dayList, queue, '', 'plan');
      lastDate = items.length ? items[items.length - 1].due : start;
    }
    targets.forEach((t, k) => {
      const winEnd = addDays(t.date, -1);
      if (winEnd < segStart) { notes.push(named(t) + ' has no free day between it and the target before it, so nothing is planned for it alone.'); return; }
      const winLen = diffDays(segStart, winEnd) + 1, exam = isExam(t);
      const buf = exam ? Math.min(14, Math.floor(winLen / 3)) : 0, bufStart = addDays(t.date, -buf);
      const contentDays = studyDays(segStart, buf ? addDays(bufStart, -1) : winEnd, days), bufDays = buf ? studyDays(bufStart, winEnd, days) : [];
      fillInto(contentDays, queue, t.id, 'plan');
      if (bufDays.length) {
        const nm = t.title || 'the examination', rev = (id, title, min) => ({ id: id + '-' + t.id, kind: 'revision', ref: t.id, title: title, minutes: min });
        const bq = inc.mock
          ? [rev('v1', 'Revise your weakest topics for ' + nm, 90), { id: 'x1-' + t.id, kind: 'mock', ref: t.id, title: 'Mock paper 1 for ' + nm + ': timed, no notes', minutes: 180, big: true },
            rev('v2', 'Go through mock paper 1: mark it and fix the gaps', 90), { id: 'x2-' + t.id, kind: 'mock', ref: t.id, title: 'Mock paper 2 for ' + nm + ': timed, no notes', minutes: 180, big: true },
            rev('v3', 'Final revision: key facts and formulae for ' + nm, 60)]
          : [rev('v1', 'Revise your weakest topics for ' + nm, 90), rev('v2', 'Revise key facts and formulae for ' + nm, 60), rev('v3', 'Revise your weakest topics again for ' + nm, 90)];
        fillInto(bufDays, bq, t.id, 'plan');
        if (bq.length) notes.push('Not all of the revision before ' + nm + ' fits in ' + buf + ' days at ' + cfg.hours + ' hours a week.');
      }
      segStart = addDays(t.date, 1); lastDate = winEnd;
    });
    // spaced review: one item in every week that has a study day, on the last study day of that week
    if (reviewMin) {
      const lastWeek = mondayOf(lastDate);
      for (let w = mondayOf(start); w <= lastWeek; w = addDays(w, 7)) {
        const wk = studyDays(w < start ? start : w, addDays(w, 6) > lastDate ? lastDate : addDays(w, 6), days);
        if (!wk.length) continue;
        const d = wk[wk.length - 1];
        items.push({ id: 'r-' + w, kind: 'review', ref: '', title: 'Review the questions that are due (spaced review)', minutes: reviewMin, due: d, by: 'plan', target: '', big: false });
        addLoad(d, reviewMin);
      }
    }
    for (const it of items) it.link = linkFor(it.kind, it.ref);
    items.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
    const placedContent = items.filter(x => x.kind === 'module' || x.kind === 'tutorial' || x.kind === 'assignment' || x.kind === 'questions').reduce((s, x) => s + x.minutes, 0);
    const unplaced = queue.map(x => ({ id: x.id, title: x.title, minutes: x.minutes }));
    // the hours that would fit everything; more than the page can be set to is no advice, so then it says that hours alone do not help
    const need = unplaced.length && placedContent > 0 ? Math.ceil((+cfg.hours || 6) * totalMin / placedContent * 2) / 2 : 0, suggest = need && need <= HOURS_MAX ? need : null;
    if (unplaced.length) notes.push(unplaced.length + ' item' + (unplaced.length === 1 ? '' : 's') + ' (' + hoursText(unplaced.reduce((s, x) => s + x.minutes, 0)) + ') do not fit before ' + (targets.length ? 'the last target' : 'the horizon') + ' at ' + cfg.hours + ' hours a week.');
    if (need > HOURS_MAX) notes.push(OVER);
    return { items: items, unplaced: unplaced, load: load, totalMin: totalMin, placedMin: placedContent, suggestHours: suggest, notes: notes, lastDate: lastDate, skipped: skipped, early: early.map(t => ({ id: t.id, text: earlyText(t, start) })), noExam: noExam };
  }
  const cfgOf = p => ({ pathway: pathwayOf(p), start: startOf(p), targets: p.targets, hours: p.hours, days: p.days, include: p.include });

  // Build (or rebuild) the plan-owned items from the saved settings. Items the trainee added, and the supervisor's, stay.
  function build(patch) {
    const p = get();
    if (patch) Object.assign(p, patch);
    if (!validDay(p.start)) p.start = today();
    p.pathway = pathwayOf(p);
    // Planned items that are already done (ticked by hand, or finished in the program) stay in the plan, ticked, where they were.
    const keepDone = p.items.filter(x => x.by === 'plan' && isDone(x)), have = new Set(keepDone.map(x => x.id)), from = startOf(p);
    const g = generate(cfgOf(p), { skipDone: true, leaveOut: p.removed, passed: p.passed });
    const late = g.skipped.filter(x => !have.has(x.id)).map(x => Object.assign({}, x, { due: from, by: 'plan', target: '', big: false, before: true, link: linkFor(x.kind, x.ref) }));
    p.items = p.items.filter(x => x.by !== 'plan').concat(keepDone, late, g.items.filter(x => !have.has(x.id)));
    p.unplaced = g.unplaced; p.suggest = g.suggestHours; p.notes = g.notes; p.load = g.load; p.early = g.early; p.noExam = g.noExam; p.built = clock();
    put(p);
    return g;
  }
  // "Re-plan from today": plan items not yet done are laid out again from today; the trainee's own overdue items move to today.
  // The supervisor's dates are the supervisor's: they stay, and show as overdue.
  function replan() {
    const p = get(), t = today(), was = startOf(p), gone = new Set(p.passed);
    for (const x of p.items) if (x.by === 'me' && !isDone(x) && x.due < t) { x.moved = x.moved || x.due; x.due = t; }
    p.start = t;
    p.targets = p.targets.filter(x => validDay(x.date));
    p.passed = p.targets.filter(x => x.date <= t && (x.date > was || gone.has(targetKey(x)))).map(targetKey);
    return build();
  }
  function setDue(id, date) {
    const p = get(), it = p.items.find(x => x.id === id);
    if (!it || !typedDay(date)) return false;
    it.due = date; it.edited = true;
    put(p); return true;
  }
  function addItem(title, due, minutes, big) {
    const p = get(), t = clean(title, 120);
    if (!t || !typedDay(due)) return null;
    const it = { id: 'c-' + rid(), kind: 'custom', ref: '', title: t, minutes: Math.max(5, Math.min(1200, Math.round(+minutes || 60))), due: due, link: '', by: 'me', target: '', big: !!big };
    p.items.push(it); put(p); return it;
  }
  // An item of the planner that is taken out is remembered, so a later build does not bring it back. Revision, mock papers and review
  // are made from the dates, not from the content, and are not remembered.
  function removeItem(id) {
    const p = get(), it = p.items.find(x => x.id === id);
    if (!it) return false;
    p.items = p.items.filter(x => x.id !== id);
    if (it.by === 'plan' && ['module', 'tutorial', 'assignment', 'questions'].indexOf(it.kind) >= 0 && p.removed.indexOf(id) < 0) p.removed.push(id);
    put(p); return true;
  }
  function setDone(id, on) { const p = get(), it = p.items.find(x => x.id === id); if (!it) return false; it.done = !!on; put(p); return true; }

  // Open items due within `days` days of today (overdue ones included), soonest first. The home page can show the count.
  function dueSoon(days, o) {
    const t = o && o.today ? o.today : today(), lim = addDays(t, Math.max(0, Math.floor(days === undefined ? 7 : +days) || 0));
    return get().items.filter(x => validDay(x.due) && x.due <= lim && !isDone(x)).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1))
      .map(x => ({ id: x.id, title: x.title, due: x.due, daysLeft: diffDays(t, x.due), overdue: x.due < t, kind: x.kind, by: x.by, minutes: x.minutes, link: x.link ? '#' + x.link : '' }));
  }

  // ---------- supervisor files ----------
  const SV_KINDS = ['module', 'tutorial', 'assignment', 'questions', 'custom'];
  const FORMAT = 'beamline-lab-plan';
  function svValid(it) {
    if (!it || typeof it !== 'object' || SV_KINDS.indexOf(it.kind) < 0 || !validDay(it.due)) return null;
    const title = clean(it.title, 160), ref = String(it.ref || '');
    if (!title) return null;
    return { kind: it.kind, ref: it.kind === 'custom' || !slug(ref) ? '' : ref, title: title, due: it.due, minutes: Math.max(5, Math.min(1200, Math.round(+it.minutes || 60))), big: !!it.big, note: clean(it.note, 300) };
  }
  // The file a supervisor hands out: a title, a note and items. No names, no trainee data. Re-exporting with the same id updates what trainees
  // already imported, item by item: each item keeps the id it got when it was added, so a tick stays with its item.
  function exportSet(draft) {
    const d = draft || get().sv, items = withIds(arr(d.items).map(x => { const v = svValid(x); return v ? Object.assign({ id: x.id }, v) : null; }).filter(Boolean));
    return { format: FORMAT, version: 1, id: slug(d.id) ? d.id : rid(), title: clean(d.title, 120) || 'Supervisor plan', note: clean(d.note, 1000), created: today(),
      items: items };
  }
  function parseSet(src) {
    let o = src;
    if (typeof src === 'string') { try { o = JSON.parse(src); } catch (e) { return { ok: false, error: 'This is not a plan file: it could not be read as JSON.' }; } }
    if (!o || typeof o !== 'object' || o.format !== FORMAT) return { ok: false, error: 'This is not a Beamline Lab plan file.' };
    if (o.version !== 1) return { ok: false, error: 'This plan file is version ' + clean(o.version, 12) + '; this copy of the program reads version 1.' };
    if (!Array.isArray(o.items) || o.items.length > 300) return { ok: false, error: 'The plan file has no items, or too many.' };
    const items = []; let dropped = 0;
    o.items.forEach((x, i) => { const v = svValid(x); if (!v) { dropped++; return; } v.id = slug(x.id) ? String(x.id) : 'i' + (i + 1); items.push(v); });
    if (!items.length) return { ok: false, error: 'The plan file has no usable items.' };
    return { ok: true, set: { id: slug(o.id) ? o.id : rid(), title: clean(o.title, 120) || 'Supervisor plan', note: clean(o.note, 1000), items: items }, dropped: dropped };
  }
  // Merge a plan file into the plan: items of the same set are replaced (a done tick is kept), everything else stays.
  function importSet(src) {
    const r = parseSet(src);
    if (!r.ok) return r;
    const p = get(), s = r.set, old = new Map(p.items.filter(x => x.set === s.id).map(x => [x.id, x]));
    let added = 0, updated = 0;
    p.items = p.items.filter(x => x.set !== s.id);
    for (const x of s.items) {
      const id = 'sv-' + s.id + '-' + x.id, before = old.get(id);
      let kind = x.kind, ref = x.ref;
      if (kind === 'module' && !findMod(ref)) kind = 'custom';
      else if (kind === 'tutorial' && !arr(BL.TUTORIALS).some(t => t.id === ref)) kind = 'custom';
      else if (kind === 'assignment' && !arr(BL.ASSIGNMENTS).some(a => a.id === ref)) kind = 'custom';
      else if (kind === 'questions' && !(ref && topicTotal(ref))) kind = 'custom';
      if (kind === 'custom') ref = '';
      p.items.push({ id: id, kind: kind, ref: ref, title: x.title, minutes: x.minutes, due: x.due, link: linkFor(kind, ref), by: 'supervisor', set: s.id, target: '', big: x.big, note: x.note, done: before ? !!before.done : false });
      if (before) updated++; else added++;
    }
    const at = p.sets.findIndex(x => x.id === s.id), rec = { id: s.id, title: s.title, note: s.note, at: today(), n: s.items.length };
    if (at >= 0) p.sets[at] = rec; else p.sets.push(rec);
    put(p);
    return { ok: true, added: added, updated: updated, dropped: r.dropped, set: rec };
  }
  function removeSet(id) { const p = get(); p.items = p.items.filter(x => x.set !== id); p.sets = p.sets.filter(x => x.id !== id); put(p); }

  // ---------- iCalendar (RFC 5545) ----------
  // Why floating local times: a study block or a due date means "that day, on my calendar's clock". All-day events use DATE values and
  // timed blocks use DATE-TIME values with no Z and no TZID, so they stay at the same wall-clock time in whatever time zone the calendar is set
  // to, and nothing here depends on the browser's offset. Alarms are relative to the start (TRIGGER durations), so they follow the event.
  // Only DTSTAMP is UTC, as the standard requires.
  const utf8len = ch => { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; };
  function fold(line) {
    const out = []; let cur = '', bytes = 0;
    for (const ch of line) {
      const b = utf8len(ch);
      if (bytes + b > 75) { out.push(cur); cur = ' '; bytes = 1; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  const icsDate = s => s.replace(/-/g, '');
  const icsStamp = ms => { const d = new Date(ms); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'; };
  const icsLocal = (s, min) => icsDate(s) + 'T' + pad(Math.floor(min / 60)) + pad(min % 60) + '00';
  function duration(min) {
    const neg = min < 0, a = Math.abs(Math.round(min)), d = Math.floor(a / 1440), hh = Math.floor((a % 1440) / 60), mm = a % 60;
    return (neg ? '-' : '') + 'P' + (d ? d + 'D' : '') + (hh || mm || !d ? 'T' + (hh ? hh + 'H' : '') + (mm ? mm + 'M' : '') + (!hh && !mm ? '0M' : '') : '');
  }
  const ALARMS = { day: [0, 'Due today'], eve: [-1, 'Due tomorrow'], week: [-7, 'Due in a week'] };
  // ics({ scope: all | supervisor | next4, mode: allday | timed, time, alarmTime, alarms: ['day','eve','week'], includeDone })
  function ics(o) {
    o = o || {};
    const p = get(), rem = Object.assign({}, p.rem, o), t0 = today(), now = o.now || clock();
    const mode = rem.mode === 'timed' ? 'timed' : 'allday', t = hm(rem.time) === null ? 19 * 60 : hm(rem.time), at = hm(rem.alarmTime) === null ? 9 * 60 : hm(rem.alarmTime);
    const alarms = arr(rem.alarms).filter(a => ALARMS[a]), scope = rem.scope === 'supervisor' || rem.scope === 'next4' ? rem.scope : 'all';
    let items = p.items.filter(x => validDay(x.due) && (o.includeDone || !isDone(x)));
    if (scope === 'supervisor') items = items.filter(x => x.by === 'supervisor');
    if (scope === 'next4') items = items.filter(x => x.due >= t0 && x.due <= addDays(t0, 27));
    items.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1));
    const seq = p.rev || 0, lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Beamline Lab//Study plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Beamline Lab study plan'];
    const nextOffset = {};
    const event = (uid, title, desc, day, minutes, big, kind) => {
      lines.push('BEGIN:VEVENT', 'UID:' + uid + '@beamline-lab', 'DTSTAMP:' + icsStamp(now), 'SEQUENCE:' + seq, 'SUMMARY:' + esc(title), 'DESCRIPTION:' + esc(desc), 'CATEGORIES:Beamline Lab', 'TRANSP:TRANSPARENT');
      let base = 0;
      if (mode === 'timed' && kind !== 'target') {
        const off = nextOffset[day] || 0, startMin = Math.min(t + off, 23 * 60 + 55); nextOffset[day] = off + Math.max(15, minutes);
        const endMin = startMin + Math.max(15, minutes), endDay = endMin >= 1440 ? addDays(day, 1) : day;
        lines.push('DTSTART:' + icsLocal(day, startMin), 'DTEND:' + icsLocal(endDay, endMin % 1440)); base = startMin;
      } else lines.push('DTSTART;VALUE=DATE:' + icsDate(day), 'DTEND;VALUE=DATE:' + icsDate(addDays(day, 1)));
      for (const a of alarms) {
        if (a === 'week' && !big) continue;
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(ALARMS[a][1] + ': ' + title), 'TRIGGER;RELATED=START:' + duration(ALARMS[a][0] * 1440 + at - base), 'END:VALARM');
      }
      lines.push('END:VEVENT');
    };
    if (scope !== 'supervisor') for (const g of p.targets) if (validDay(g.date) && (scope === 'all' ? g.date >= t0 : g.date >= t0 && g.date <= addDays(t0, 27)))
      event('target-' + g.id, (g.kind === 'exam' ? 'Examination: ' : g.kind === 'oral' ? 'Oral: ' : g.kind === 'review' ? 'Progress review: ' : 'Target: ') + clean(g.title, 100), 'A target date in your Beamline Lab study plan.', g.date, 60, true, 'target');
    for (const x of items) event('plan-' + x.id, x.title, (KINDS[x.kind] || 'Item') + ', about ' + x.minutes + ' minutes' + (x.by === 'supervisor' ? ', set by your supervisor' : '') + '. Open Beamline Lab' + (x.link ? ' and go to #' + x.link : '') + '.' + (x.note ? ' ' + x.note : ''), x.due, x.minutes, x.big || x.kind === 'mock', x.kind);
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }
  function bumpRev() { const p = get(); p.rev = (p.rev || 0) + 1; put(p); return p.rev; }

  // ---------- the plan as text, for an email to oneself or a supervisor ----------
  function planText(o) {
    o = o || {};
    const p = get(), its = p.items.filter(x => validDay(x.due)).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)), L = [];
    L.push('Study plan, ' + pathwayName(pathwayOf(p)), 'Written ' + niceY(today()) + '. ' + p.hours + ' hours a week.');
    if (p.targets.length) L.push('Targets: ' + p.targets.filter(x => validDay(x.date)).sort((a, b) => (a.date < b.date ? -1 : 1)).map(x => clean(x.title, 80) + ' ' + niceY(x.date)).join('; ') + '.');
    let wk = '';
    for (const x of its) {
      const w = mondayOf(x.due);
      if (w !== wk) { wk = w; const inWk = its.filter(y => mondayOf(y.due) === w); L.push('', 'Week of ' + niceY(w) + ' (' + inWk.length + ' item' + (inWk.length === 1 ? '' : 's') + ', ' + hoursText(minutesOf(inWk)) + earlierText(inWk) + ')'); }
      L.push('  [' + (isDone(x) ? 'x' : ' ') + '] ' + nice(x.due) + '  ' + x.title + ' (' + x.minutes + ' min)' + (x.by === 'supervisor' ? ' [supervisor]' : ''));
    }
    if (!its.length) L.push('', 'No items yet.');
    L.push('', 'Made with Beamline Lab, which stores this plan only in the browser it was made in.');
    return L.join('\n');
  }

  // ---------- browser notifications while the program is open ----------
  let notifyTimer = null;
  function notifyCheck() {
    try {
      const p = get();
      if (!p.notify || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const d = today();
      if (p.notified[d]) return;
      const due = dueSoon(1);
      if (!due.length) return;
      p.notified = {}; p.notified[d] = due.length; put(p);
      new Notification('Beamline Lab: ' + due.length + ' study item' + (due.length === 1 ? '' : 's') + ' due', { body: due.slice(0, 3).map(x => x.title).join('\n') });
    } catch (e) { /* notifications are a convenience */ }
  }
  function notifyStart() { if (!notifyTimer && typeof setInterval === 'function') { notifyTimer = setInterval(notifyCheck, 60000); notifyCheck(); } }
  function notifyStop() { if (notifyTimer) { clearInterval(notifyTimer); notifyTimer = null; } }
  if (typeof setTimeout === 'function') setTimeout(() => { try { if (BL.store.get('plan', null) && BL.store.get('plan', {}).notify) notifyStart(); } catch (e) { /* none */ } }, 3000);

  BL.plan = { clock: () => Date.now(), get: get, generate: generate, build: build, replan: replan, setDue: setDue, addItem: addItem, removeItem: removeItem, setDone: setDone, isDone: isDone,
    dueSoon: dueSoon, ics: ics, fold: fold, esc: esc, exportSet: exportSet, parseSet: parseSet, importSet: importSet, removeSet: removeSet, text: planText, modulesFor: modulesFor,
    notifyCheck: notifyCheck, notifyStart: notifyStart, today: today, addDays: addDays, mondayOf: mondayOf, FORMAT: FORMAT };

  BL.addSection('learn', 'plan', 'Study plan', 15);

  // ================================================================= the page (the reference frame, BL.ui.page)
  // The paper look of the panels (.pp), the strip of read-outs (.pp-strip) and the two columns (.pp-two) are in src/data.js.
  BL.addStyle('plan', `
    .plan-week { min-width: 0; }
    .plan-week + .plan-week { border-top: 1px solid var(--line-2); }
    .plan-week > header { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-3); align-items: baseline; padding: var(--sp-2) var(--sp-4); background: var(--surface-2); }
    .plan-week > header h3 { margin: 0; font-size: var(--t-m); }
    .plan-week.drop { box-shadow: inset 0 0 0 2px var(--accent); }
    .plan-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto auto; gap: var(--sp-1) var(--sp-3); align-items: center; min-width: 0; padding: var(--sp-2) var(--sp-4); border-top: 1px solid var(--line); }
    .plan-row[draggable] { cursor: grab; }
    .plan-row.done .plan-name { text-decoration: line-through; color: var(--ink-3); }
    .plan-due { font-family: var(--font-m); font-size: var(--t-s); font-variant-numeric: tabular-nums; color: var(--ink-2); }
    .plan-row.late .plan-due { color: var(--bad); font-weight: var(--w-head); }
    .plan-tick { inline-size: var(--sp-5); block-size: var(--sp-5); margin: 0; accent-color: var(--accent); }
    .plan-title { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-2); align-items: baseline; min-width: 0; }
    .plan-name { display: inline-block; min-height: var(--sp-5); min-width: 0; overflow-wrap: anywhere; }
    .plan-kind { flex: 1 0 100%; font-size: var(--t-xs); color: var(--ink-3); }
    .plan-title .chip { white-space: normal; }
    .plan-row input.input { width: 11em; }
    .plan-target { padding: var(--sp-2) var(--sp-4); border-top: 1px solid var(--line); background: var(--tint); font-weight: var(--w-head); }
    .plan-month { width: 100%; table-layout: fixed; border-collapse: collapse; }
    .plan-month th { padding: var(--sp-2); font: var(--w-head) var(--t-xs)/var(--lh-head) var(--font-d); letter-spacing: var(--ls-cap); text-transform: uppercase; color: var(--ink-2); text-align: left; border-bottom: 1px solid var(--line); }
    .plan-cell { height: var(--strip-h); padding: var(--sp-1); vertical-align: top; border: 1px solid var(--line); font-size: var(--t-xs); min-width: 0; }
    .plan-month tr > :first-child { border-left: 0; } .plan-month tr > :last-child { border-right: 0; } .plan-month tr:last-child > td { border-bottom: 0; }
    .plan-cell.off { background: var(--surface-2); color: var(--ink-3); }
    .plan-cell.today { box-shadow: inset 0 0 0 2px var(--accent); }
    .plan-cell.drop { background: var(--tint); }
    .plan-cell > b { display: block; padding-inline: var(--sp-1); font-family: var(--font-m); font-weight: var(--w-num); }
    .plan-cell > b .plan-dow { display: none; }
    .plan-cell > a, .plan-chipt { display: block; min-height: var(--sp-5); margin-top: var(--sp-0); padding: var(--sp-1); border-radius: var(--r-xs); background: var(--well); color: var(--ink); line-height: var(--lh-head); overflow-wrap: anywhere; text-decoration: none; }
    .plan-cell > a:hover { background: var(--tint); }
    .plan-cell .plan-sv { border-left: 3px solid var(--accent); }
    .plan-cell .plan-tg { background: var(--tint); font-weight: var(--w-head); }
    .plan-cell .plan-dn { text-decoration: line-through; color: var(--ink-3); }
    .plan-monthbar { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; padding: var(--sp-2) var(--sp-4); border-bottom: 1px solid var(--line); }
    .plan-monthbar h3 { flex: 1; min-width: 0; margin: 0; font-size: var(--t-l); }
    .plan-foot { margin: 0; padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); }
    .plan-form { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: flex-end; }
    .plan-form > * { min-width: 0; max-width: 100%; }
    .plan-form > .grow { flex: 1 1 18em; }
    .plan-form + .plan-form { padding-top: var(--sp-3); border-top: 1px solid var(--line); }
    .plan-list { list-style: none; margin: 0; padding: 0; }
    .plan-list > li { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-2); align-items: baseline; padding-block: var(--sp-2); border-top: 1px solid var(--line); }
    .plan-list > li:first-child { border-top: 0; padding-top: 0; }
    .plan-list > li > a, .plan-list > li > .plan-what { flex: 1 1 14em; min-width: 0; min-height: var(--sp-5); overflow-wrap: anywhere; }
    .plan-empty { padding: var(--sp-4); }
    .plan-more { padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); }
    .plan-howto { min-width: 0; overflow-wrap: anywhere; }
    .plan-howto h3 { margin: 0 0 var(--sp-2); font-size: var(--t-m); }
    .plan-howto ol { margin: 0; padding-left: 1.3em; } .plan-howto li + li { margin-top: var(--sp-2); }
    .plan-howtos { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: var(--sp-5); }
    .plan-file { min-height: var(--hit); max-width: 100%; }
    /* a narrow page: a record for each item; the month becomes a list of the days that hold something */
    @media (max-width: 767.98px) {
      .plan-row { grid-template-columns: auto minmax(0, 1fr) auto; }
      .plan-row > .plan-title, .plan-row > .plan-due { grid-column: 2 / 4; }
      .plan-row > input.input { grid-column: 2; width: min(100%, 11em); }
      .plan-month, .plan-month tbody, .plan-month tr { display: block; }
      .plan-month thead, .plan-month .plan-cell { display: none; }
      .plan-month .plan-cell:is(.has, .today) { display: block; height: auto; border: 0; border-bottom: 1px solid var(--line); padding: var(--sp-2) var(--sp-4); }
      .plan-cell > b .plan-dow { display: inline; }
    }
  `);

  const KIND_ITEMS = { module: () => arr(S().visible && S().visible(true)).map(m => [m.id, m.title]), tutorial: () => arr(BL.TUTORIALS).map(t => [t.id, t.title]),
    assignment: () => arr(BL.ASSIGNMENTS).map(a => [a.id, a.title]), questions: () => arr(S().all && S().all()).filter(m => arr(m.topics).length).map(m => [m.topics[0], m.title]).filter(x => topicTotal(x[0]) > 0) };
  const TABS = [['plan', 'Plan'], ['setup', 'Set up'], ['remind', 'Reminders'], ['supervisor', 'Supervisor']];
  const HONEST = 'This program runs in your browser with no server and makes no network calls, so it cannot send email or text messages itself. Reminders come from your own calendar, using a calendar file (.ics) that you export. ';
  const TICKS = 'The program ticks an item for you only when a lesson has been scrolled to its end, a tutorial worked through, an assignment finished, or ten questions of a topic were right at your latest answer, so opening a page or answering wrongly ticks nothing, and you can tick any other item yourself.';
  // boxes that keep what was typed in them while the page is built again (a tick, a removal, another tab)
  const DRAFTS = ['plan-add-title', 'plan-add-due', 'plan-import-text', 'plan-target-new-title', 'plan-target-new-date', 'plan-sv-text', 'plan-sv-due'];

  BL.views.plan = {
    enter(root, arg) {
      const ui = BL.ui, known = !arg || arg === 'month' || TABS.some(t => t[0] === arg);
      // a day in a sentence of the page: with its year when that is not the present one
      const day = s => (String(s).slice(0, 4) === today().slice(0, 4) ? nice(s) : niceY(s));
      const st = { tab: known && arg && arg !== 'month' ? arg : 'plan', view: arg === 'month' ? 'month' : 'timeline', month: today().slice(0, 7), msg: '', draft: {}, min: 60, svMin: 60 };
      // typing: takes the date still in a date box; waiting: a list that must be built again; pressed: a mouse button or a finger is down
      let alive = true, T = null, typing = null, waiting = false, pressed = false;
      const route = v => (v === 'plan' ? (st.view === 'month' ? 'plan-month' : 'plan') : 'plan-' + v);
      const page = ui.page({ id: 'plan-page', section: 'plan', title: 'Study plan',
        purpose: 'Plan your reading, practicals and questions up to your examination dates, tick items off as you finish them, and send the dates to your calendar so that your phone reminds you.',
        tabs: { id: 'plan-tabs', label: 'Study plan sections', items: TABS, value: st.tab, hash: route, onChange: v => { st.tab = v; render(); } } });
      root.appendChild(page.root);
      const body = h('div', { class: 'pp-flow' });
      page.panel.appendChild(body);
      if (!known) BL.unknownArg('plan', arg, 'part');

      const tile = (id, label, unit) => ui.tile({ id: id, label: label, unit: unit || '' });
      const strip = () => {
        T = { due: tile('plan-tile-due', 'Due in 7 days', 'items'), done: tile('plan-tile-done', 'Items done'), week: tile('plan-tile-week', 'Planned this week', 'h'), next: tile('plan-tile-next', 'Next target', 'days') };
        return h('div', { class: 'pp-strip', id: 'plan-strip' }, ui.tiles([T.due, T.done, T.week, T.next], { id: 'plan-tiles' }));
      };
      const refresh = () => {
        if (!T) return;
        const p = get(), box = BL.$('plan-strip'); if (box) box.hidden = isEmpty(p);      // four zeros say nothing
        const t = today(), wk = mondayOf(t), open = p.items.filter(x => !isDone(x)).length, nd = p.items.length - open, soon = dueSoon(7), over = soon.filter(x => x.overdue).length;
        T.due.update({ value: soon.length, unit: soon.length === 1 ? 'item' : 'items', sub: over ? over + ' overdue' : 'none overdue' });
        T.done.update({ value: p.items.length ? nd + ' of ' + p.items.length : '0', sub: open ? open + ' to do' : p.items.length ? 'nothing left to do' : 'nothing planned yet' });
        const hrs = Math.round(minutesOf(p.items.filter(x => validDay(x.due) && mondayOf(x.due) === wk)) / 6) / 10;
        T.week.update({ value: hrs });
        const nx = p.targets.filter(x => validDay(x.date) && x.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1))[0], dd = nx ? diffDays(t, nx.date) : null;
        T.next.update({ value: nx ? dd : '–', unit: nx ? (dd === 1 ? 'day' : 'days') : '', sub: nx ? clean(nx.title, 40) + ', ' + day(nx.date) : 'none set' });
        for (const [el, zero] of [[T.due, !soon.length], [T.done, !nd], [T.week, !hrs], [T.next, !nx]]) el.classList.toggle('pp-zero', zero);      // a zero is quiet
      };
      const isEmpty = p => !p.items.length && !p.targets.length;
      const panel = (title, kids, o) => ui.panel(title, kids, Object.assign({}, o, { class: 'pp' }));
      // A date box. A browser sends "change" at each typed part that makes a whole date (the 1 of a 15, the year 0002 of 2027), so nothing
      // is taken while the focus is in the box: on(date, now) is called when the box is left, when Enter is pressed, or when the date
      // was set without the focus (now: nobody is on the way to another control). With no on, the button of the form reads the box.
      const dateInput = (id, value, on, label) => {
        const i = h('input', { type: 'date', class: 'input', id: id, 'aria-label': label || 'Date', value: value || '' }); i.value = value || '';
        if (!on) return i;
        let was = i.value;
        const take = how => {
          typing = null; const v = i.value; if (v === was) return;
          if (!typedDay(v)) { i.value = was; if (how !== 'gone') BL.toast('That is not a full date, so the earlier date stays. Write the year with four figures, from 2000 on.'); return; }
          was = v; on(v, how === 'now');
        };
        const inside = () => document.activeElement === i;
        i.addEventListener('input', () => { if (inside()) typing = take; });
        i.addEventListener('change', () => { if (inside()) typing = take; else take('now'); });
        i.addEventListener('blur', () => { if (!inside()) take('left'); });          // still inside: only the window lost the focus
        i.addEventListener('keydown', ev => { if (ev.key === 'Enter') take('now'); });
        return i;
      };
      // The list is built again after a date changed. Not under a mouse press: the button that is being pressed would go before its click.
      const land = id => { const e = document.getElementById(id); if (!e) return; if (!/^(A|BUTTON|INPUT)$/.test(e.tagName)) e.setAttribute('tabindex', '-1'); try { e.focus(); } catch (x) { /* ignore */ } };
      const redraw = () => { const a = document.activeElement, id = a && a !== document.body ? a.id : ''; render(); if (id && !document.getElementById(id)) land('plan-list-title'); };
      const later = () => { if (waiting && alive && !pressed) redraw(); };
      const redrawSoon = () => { waiting = true; if (!pressed) setTimeout(later, 0); };
      const onDown = () => { pressed = true; }, onCancel = () => { pressed = false; }, onUp = () => { pressed = false; if (waiting) setTimeout(later, 0); };
      const PRESS = [['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onCancel], ['dragend', onUp]];
      for (const e of PRESS) document.addEventListener(e[0], e[1], true);
      const field = (label, control, id) => ui.field(label, control, { id: id });
      const textIn = (id, value, on, ph) => { const i = h('input', { type: 'text', class: 'input', id: id, placeholder: ph || '', autocomplete: 'off' }); i.value = value || ''; i.addEventListener('change', () => on(i.value)); return i; };
      const remove = (id, name, go) => { const b = ui.button({ id: id, label: 'Remove', kind: 'quiet', size: 'small', onClick: go }); b.setAttribute('aria-label', 'Remove ' + name); return b; };
      // after a row is removed the focus goes to the same button of the row that follows (or the last one), else to the heading
      const nextOf = (sel, id, home) => { const all = Array.from(body.querySelectorAll(sel)), i = all.findIndex(x => x.id === id), n = all[i + 1] || all[i - 1]; return n ? n.id : home; };

      // ---- one item row (used by the timeline) ----
      function row(x) {
        const done = isDone(x), t = today(), late = !done && x.due < t, auto = autoDone(x) && !x.done;
        const cb = h('input', { type: 'checkbox', class: 'plan-tick', id: 'plan-done-' + x.id, 'aria-label': 'Done: ' + x.title, 'aria-disabled': auto ? 'true' : null, title: auto ? 'Ticked by the program from your progress' : null });
        cb.checked = done;
        if (auto) cb.addEventListener('click', ev => { ev.preventDefault(); BL.toast('Ticked by the program from your progress'); });
        else cb.addEventListener('change', () => { setDone(x.id, cb.checked); render(); });
        const r = h('div', { class: 'plan-row' + (done ? ' done' : '') + (late ? ' late' : ''), id: 'plan-item-' + x.id, draggable: 'true', 'data-id': x.id },
          cb, h('div', { class: 'plan-title' }, x.link ? h('a', { class: 'plan-name', href: '#' + x.link, id: 'plan-link-' + x.id, text: x.title }) : h('span', { class: 'plan-name', text: x.title }),
            x.by === 'supervisor' ? h('span', { class: 'chip accent', text: 'Set by supervisor' }) : null, x.by === 'me' ? h('span', { class: 'chip', text: 'Yours' }) : null, x.big ? h('span', { class: 'chip warn', text: 'Big item' }) : null, done ? h('span', { class: 'chip good', text: auto ? 'Done in the program' : 'Done' }) : null,
            h('span', { class: 'plan-kind', text: KINDS[x.kind] + ', ' + x.minutes + ' min' })),
          h('span', { class: 'plan-due', id: 'plan-when-' + x.id, text: (late ? 'Overdue: ' : '') + day(x.due) }),
          dateInput('plan-due-' + x.id, x.due, (v, now) => { if (setDue(x.id, v)) { if (now) redraw(); else redrawSoon(); } }, 'Due date for ' + x.title),
          remove('plan-remove-' + x.id, x.title, () => { const to = nextOf('.plan-row [id^="plan-remove-"]', 'plan-remove-' + x.id, 'plan-list-title'); removeItem(x.id); render(to); }));
        r.addEventListener('dragstart', ev => { try { ev.dataTransfer.setData('text/plain', x.id); ev.dataTransfer.effectAllowed = 'move'; } catch (e) { /* no drag data */ } });
        return r;
      }
      const dropId = ev => { try { return ev.dataTransfer.getData('text/plain'); } catch (e) { return ''; } };

      // ---- timeline ----
      function timeline(p) {
        const out = h('div', { id: 'plan-timeline' }), its = p.items.filter(x => validDay(x.due)).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1));
        const tg = p.targets.filter(x => validDay(x.date)), weeks = new Set(its.map(x => mondayOf(x.due)).concat(tg.map(x => mondayOf(x.date))));
        const list = Array.from(weeks).sort(), t = today();
        if (!list.length) return h('div', { class: 'plan-empty stack' }, h('p', { class: 'muted', id: 'plan-empty', text: 'Nothing is planned yet. Choose your examination dates and the program lays out the reading, practicals and questions.' }),
          h('div', { class: 'row' }, h('a', { class: 'btn primary', id: 'plan-start-setup', href: '#plan-setup', text: 'Set up my plan' })));
        // a plan of a year is long: the weeks near today show (every week with something overdue, and the four that come next), the rest on request
        const now = mondayOf(t), ahead = list.filter(w => w >= now).slice(0, 4), held = list.filter(w => !ahead.includes(w) && !its.some(x => mondayOf(x.due) === w && w < now && !isDone(x)));
        const shown = st.weeks || !held.length ? list : list.filter(w => !held.includes(w));
        for (const w of shown) {
          const inW = its.filter(x => mondayOf(x.due) === w), min = minutesOf(inW), open = inW.filter(x => !isDone(x)).length;
          const box = h('section', { class: 'plan-week', id: 'plan-week-' + w, 'aria-label': 'Week of ' + day(w) },
            h('header', null, h('h3', { id: 'plan-week-name-' + w, text: 'Week of ' + day(w) }), h('span', { class: 'small muted', text: inW.length + ' item' + (inW.length === 1 ? '' : 's') + ', ' + hoursText(min) + (open ? ', ' + open + ' to do' : '') + earlierText(inW) }), w === mondayOf(t) ? h('span', { class: 'chip accent', text: 'This week' }) : null));
          box.addEventListener('dragover', ev => { ev.preventDefault(); box.classList.add('drop'); });
          box.addEventListener('dragleave', () => box.classList.remove('drop'));
          box.addEventListener('drop', ev => { ev.preventDefault(); box.classList.remove('drop'); const id = dropId(ev), it = p.items.find(x => x.id === id); if (it) { setDue(id, addDays(w, (dowOf(it.due) + 6) % 7)); render(); } });
          const stuff = inW.map(x => ({ d: x.due, el: row(x) })).concat(tg.filter(x => mondayOf(x.date) === w).map(x => ({ d: x.date, el: h('div', { class: 'plan-target', id: 'plan-target-' + x.id, text: day(x.date) + ': ' + clean(x.title, 100) + (x.kind === 'exam' ? ' (examination)' : x.kind === 'oral' ? ' (oral)' : '') }) })));
          stuff.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
          for (const s of stuff) box.appendChild(s.el);
          out.appendChild(box);
        }
        if (held.length) out.appendChild(h('div', { class: 'plan-more' }, ui.button({ id: 'plan-weeks', label: st.weeks ? 'Show only the weeks near today' : 'Show all ' + list.length + ' weeks', kind: 'quiet', onClick: () => {
          st.weeks = !st.weeks; render('plan-week-name-' + (st.weeks ? held.find(w => w > now) || held[0] : shown[0] && list.filter(w => !held.includes(w))[0] || list[0]));
          ui.announce(st.weeks ? 'All ' + list.length + ' weeks are shown' : 'The weeks near today are shown');
        } })));
        return out;
      }

      // ---- month: a table of days (a list of the days that hold something on a narrow page) ----
      function month(p) {
        const [Y, M] = st.month.split('-').map(Number), first = ymd(new Date(Y, M - 1, 1, 12)), t = today(), name = MONTHS[M - 1] + ' ' + Y;
        const to = m => { st.month = m; render(); ui.announce(MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4)); };
        const nav = h('div', { class: 'plan-monthbar' }, h('h3', { id: 'plan-month-name', text: name }),
          ui.button({ id: 'plan-month-prev', icon: 'chevron-left', ariaLabel: 'Previous month', kind: 'quiet', onClick: () => to(ymd(new Date(Y, M - 2, 1, 12)).slice(0, 7)) }),
          ui.button({ id: 'plan-month-next', icon: 'chevron-right', ariaLabel: 'Next month', kind: 'quiet', onClick: () => to(ymd(new Date(Y, M, 1, 12)).slice(0, 7)) }),
          ui.button({ id: 'plan-month-today', label: 'This month', kind: 'quiet', onClick: () => to(today().slice(0, 7)) }));
        const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], tb = h('tbody');
        const grid = h('table', { class: 'plan-month', id: 'plan-month-grid', 'aria-label': 'Calendar for ' + name, 'data-stack': 'no', 'data-frozen': 'no' }, h('thead', null, h('tr', null, DAYS.map(d => h('th', { scope: 'col', text: d })))), tb);
        let d = mondayOf(first), tr = null, held = 0;
        for (let i = 0; i < 42; i++, d = addDays(d, 1)) {
          if (i % 7 === 0) { if (i >= 28 && d.slice(0, 7) !== st.month) break; tr = h('tr'); tb.appendChild(tr); }
          const date = d, its = p.items.filter(x => x.due === date), tgs = p.targets.filter(x => x.date === date), off = date.slice(0, 7) !== st.month, has = !off && (its.length || tgs.length);
          if (has) held++;
          const cell = h('td', { class: 'plan-cell' + (off ? ' off' : '') + (date === t ? ' today' : '') + (has ? ' has' : ''), id: 'plan-day-' + date, 'data-date': date }, h('b', null, h('span', { class: 'plan-dow', text: DAYS[i % 7] + ' ' }), String(parseDay(date).getDate()), date === t ? h('span', { class: 'sr', text: ', today' }) : null));
          for (const g of tgs) cell.appendChild(h('span', { class: 'plan-chipt plan-tg', text: clean(g.title, 40), title: clean(g.title, 100) }));
          its.slice(0, 3).forEach(x => {
            const cls = (isDone(x) ? 'plan-dn ' : '') + (x.by === 'supervisor' ? 'plan-sv' : '');
            cell.appendChild(x.link ? h('a', { href: '#' + x.link, class: cls || null, title: x.title, text: x.title, draggable: 'true', 'data-id': x.id }) : h('span', { class: 'plan-chipt ' + cls, title: x.title, text: x.title, draggable: 'true', 'data-id': x.id }));
          });
          if (its.length > 3) cell.appendChild(h('span', { class: 'plan-chipt', text: '+' + (its.length - 3) + ' more' }));
          cell.addEventListener('dragstart', ev => { const id = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-id'); try { ev.dataTransfer.setData('text/plain', id || ''); } catch (e) { /* none */ } });
          cell.addEventListener('dragover', ev => { ev.preventDefault(); cell.classList.add('drop'); });
          cell.addEventListener('dragleave', () => cell.classList.remove('drop'));
          cell.addEventListener('drop', ev => { ev.preventDefault(); cell.classList.remove('drop'); const id = dropId(ev); if (id && setDue(id, date)) render(); });
          tr.appendChild(cell);
        }
        return h('div', null, nav, grid, held ? null : h('p', { class: 'plan-foot small muted', id: 'plan-month-none', text: 'Nothing is planned in ' + name + '.' }), h('p', { class: 'plan-foot small muted', text: 'Drag an item to another day to change its due date, or edit the date in the timeline.' }));
      }

      // ---- the Plan tab ----
      function tabPlan(p) {
        const soon = dueSoon(7), empty = isEmpty(p), blank = empty && st.view !== 'month', FIRST = 5;
        const soonRow = x => h('li', { id: 'plan-soon-' + x.id },
          x.overdue ? ui.badge('Overdue', 'bad') : ui.badge(x.daysLeft === 0 ? 'Today' : x.daysLeft === 1 ? 'Tomorrow' : 'In ' + x.daysLeft + ' days', x.daysLeft <= 1 ? 'warn' : ''),
          x.link ? h('a', { href: x.link, text: x.title }) : h('span', { class: 'plan-what', text: x.title }), h('span', { class: 'small muted', text: day(x.due) + (x.by === 'supervisor' ? ', set by supervisor' : '') }));
        // the first five; the rest on request, and the focus goes on to the first of them
        const rows = h('ul', { id: 'plan-soon-list', class: 'plan-list' }, (st.soon ? soon : soon.slice(0, FIRST)).map(soonRow));
        const list = !soon.length ? h('p', { class: 'muted', id: 'plan-soon-none', text: 'Nothing is due in the next seven days.' })
          : [rows, soon.length > FIRST && !st.soon ? h('div', { class: 'row' }, ui.button({ id: 'plan-soon-more', label: 'Show all ' + soon.length, kind: 'quiet', size: 'small', icon: 'chevron-down', onClick: (ev, b) => {
            st.soon = true; const more = soon.slice(FIRST).map(soonRow); for (const e of more) rows.appendChild(e);
            b.remove(); const a = more[0].querySelector('a'); if (a) a.focus(); else { more[0].setAttribute('tabindex', '-1'); more[0].focus(); }
          } })) : null];
        const addTitle = textIn('plan-add-title', '', () => {}, 'For example: Commissioning report draft to supervisor'), addDue = dateInput('plan-add-due', addDays(today(), 7), null, 'Due date of your own item');
        const addMin = ui.number({ id: 'plan-add-min', label: 'Time needed', unit: 'min', value: st.min, min: 5, max: 1200, step: 15, decimals: 0, onChange: v => { st.min = v; } });
        const add = panel('Add your own item', h('div', { class: 'plan-form' }, h('div', { class: 'grow' }, field('What', addTitle, 'plan-add-title-field')), field('Due', addDue, 'plan-add-due-field'), addMin,
          ui.button({ id: 'plan-add', label: 'Add to my plan', icon: 'plus', onClick: () => { const it = addItem(addTitle.value, addDue.value, addMin.value); if (!it) { BL.toast('Give the item a name and a due date.'); addTitle.focus(); return; } BL.toast('Added'); st.min = 60; render(null, ['plan-add-title', 'plan-add-due']); } })), { id: 'plan-addbox' });
        const seg = ui.seg({ id: 'plan-view', ariaLabel: 'View', items: [['timeline', 'Week by week'], ['month', 'Month']], value: st.view, onChange: v => { st.view = v; BL.link(route('plan')); render(); } });
        const acts = blank ? null : [seg, ui.button({ id: 'plan-add-go', label: 'Add an item', icon: 'plus', size: 'small', onClick: () => { const b = BL.$('plan-addbox'); if (b) b.scrollIntoView({ behavior: ui.reduced() ? 'auto' : 'smooth', block: 'center' }); addTitle.focus({ preventScroll: true }); } }), ui.button({ id: 'plan-replan', label: 'Re-plan from today', icon: 'reset', size: 'small', onClick: () => { const g = replan(); BL.toast(g.items.length + ' items laid out from today'); render(); } }),
          ui.button({ id: 'plan-copy', label: 'Copy the plan as text', icon: 'copy', size: 'small', onClick: () => BL.copy(planText(), 'Plan copied') })];
        // targets that lay before the start when the plan was built, and are still there
        const early = p.early.filter(x => p.targets.some(g => g.id === x.id));
        const main = panel('Your plan', [early.length ? ui.callout('warn', early.map(x => x.text).join(' ') + (p.noExam ? ' ' + NO_EXAM : '') + ' Check the date under “Set up”, then build the plan again.', { id: 'plan-early', title: 'A target is before the start' }) : null,
          p.unplaced && p.unplaced.length ? ui.callout('warn', h('p', null, p.unplaced.length + ' item' + (p.unplaced.length === 1 ? ' does' : 's do') + ' not fit before your last target at ' + p.hours + ' hours a week. ' + (p.suggest ? 'About ' + p.suggest + ' hours a week would fit them all. ' : arr(p.notes).indexOf(OVER) >= 0 ? OVER + ' ' : ''), 'They are left out, not hidden: change the hours or the dates under “Set up”.'), { id: 'plan-unplaced', title: 'Not everything fits' }) : null,
          st.view === 'month' ? month(p) : timeline(p)], { id: 'plan-list', actions: acts, flush: true });
        // the plan itself comes first, then what is due and the form; an empty plan has nothing due
        const due = panel('Due soon', list, { id: 'plan-soon' }); due.hidden = empty;
        return [strip(), main, h('div', { class: 'pp-two' }, due, add)].concat([panel('From your supervisor', importBox(), { id: 'plan-importbox' }),
          h('div', { class: 'pp-notes' }, ui.callout('note', h('p', null, HONEST, h('a', { href: '#plan-remind', text: 'How to do it' }), '.'), { title: 'How reminders work', id: 'plan-honest' }),
            h('p', { class: 'small muted pp-prose', id: 'plan-tick-rule', text: TICKS }))]);
      }

      // ---- importing a supervisor's file ----
      function importBox() {
        const p = get(), res = h('p', { class: 'small', id: 'plan-import-result', text: st.msg || '', hidden: st.msg ? null : true });
        const done = r => { st.msg = r.ok ? 'Imported “' + r.set.title + '”: ' + r.added + ' new, ' + r.updated + ' updated' + (r.dropped ? ', ' + r.dropped + ' skipped as unreadable' : '') + '.' : r.error; render(null, r.ok ? ['plan-import-text'] : null); ui.announce(st.msg); };
        const file = h('input', { type: 'file', class: 'plan-file', id: 'plan-import-file', accept: '.json,application/json', 'aria-label': 'Choose a plan file from your supervisor' });
        file.addEventListener('change', () => { const f = file.files && file.files[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => done(importSet(String(fr.result || ''))); fr.onerror = () => done({ ok: false, error: 'The file could not be read.' }); fr.readAsText(f); });
        const paste = h('textarea', { class: 'input', id: 'plan-import-text', rows: '3', placeholder: 'Or paste the plan file’s text here', 'aria-label': 'Plan file text' });
        const sets = p.sets.length ? h('ul', { id: 'plan-sets', class: 'plan-list' }, p.sets.map(s => h('li', null, h('span', { class: 'plan-what' }, h('b', { text: s.title }), ' (' + s.n + ' items, imported ' + nice(s.at) + ')', s.note ? h('span', { class: 'small muted', text: ' ' + s.note }) : null),
          ui.button({ id: 'plan-set-remove-' + s.id, label: 'Remove this set', kind: 'quiet', size: 'small', onClick: () => { removeSet(s.id); st.msg = 'Removed “' + s.title + '”.'; render('plan-importbox-title'); ui.announce(st.msg); } })))) : null;
        return h('div', { class: 'stack' }, h('p', { class: 'muted pp-prose', text: 'A supervisor can send you a plan file (.json). It adds their items and due dates to your plan, marked as set by your supervisor. Importing the same file again updates those items without duplicating them. The file contains no personal data, and nothing about you goes back to them.' }),
          h('div', { class: 'plan-form' }, file, h('div', { class: 'grow' }, paste), ui.button({ id: 'plan-import-go', label: 'Import the pasted text', onClick: () => done(importSet(paste.value)) })), res, sets);
      }

      // ---- the Set up tab ----
      function tabSetup(p) {
        const save = patch => { const q = get(); Object.assign(q, patch); put(q); };
        const KIND = [['exam', 'Written examination'], ['oral', 'Oral'], ['review', 'Progress review'], ['other', 'Other']];
        const path = ui.select({ id: 'plan-pathway', label: 'Pathway', items: BL.ROLES.map(r => [r[0], r[1]]), value: pathwayOf(p), onChange: v => { save({ pathway: v }); } });
        const start = dateInput('plan-start', startOf(p), v => { save({ start: v }); tellEarly(true); }, 'Start date');
        const hours = ui.number({ id: 'plan-hours', label: 'Hours a week', value: p.hours, min: 1, max: 60, step: 0.5, unit: 'h', onChange: v => save({ hours: v }) });
        const days = ui.seg({ id: 'plan-days', label: 'Days you study', items: [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']], value: p.days, multi: true, min: 1, onChange: v => save({ days: v.map(Number) }) });
        // targets
        const tbox = h('div', { class: 'stack', id: 'plan-targets' }), ebox = h('div', { id: 'plan-target-early', hidden: true });
        // a target that does not come after the start is named at once, not only when the plan is built
        const tellEarly = say => {
          const q = get(), s = startOf(q), text = earlyTargets(q.targets, s, q.passed).map(t => earlyText(t, s)).join(' ');
          BL.clear(ebox); ebox.hidden = !text;
          if (text) { ebox.appendChild(ui.callout('warn', text + ' Check the date.', { title: 'A target is before the start' })); if (say) ui.announce(text); }
        };
        tellEarly(false);
        for (const g of p.targets) {
          const set = fn => { const q = get(), x = q.targets.find(y => y.id === g.id); if (x) { fn(x); put(q); } };
          tbox.appendChild(h('div', { class: 'plan-form', id: 'plan-target-row-' + g.id },
            h('div', { class: 'grow' }, field('Target', textIn('plan-target-title-' + g.id, g.title, v => set(x => { x.title = clean(v, 100); }), 'Written examination'), 'plan-target-title-' + g.id + '-field')),
            field('Date', dateInput('plan-target-date-' + g.id, g.date, v => { set(x => { x.date = v; }); tellEarly(true); }, 'Target date'), 'plan-target-date-' + g.id + '-field'),
            ui.select({ id: 'plan-target-kind-' + g.id, label: 'Kind', items: KIND, value: g.kind || 'exam', onChange: v => set(x => { x.kind = v; }) }),
            remove('plan-target-remove-' + g.id, clean(g.title, 60) || 'this target', () => { const to = nextOf('[id^="plan-target-remove-"]', 'plan-target-remove-' + g.id, 'plan-p2-title'), q = get(); q.targets = q.targets.filter(y => y.id !== g.id); put(q); render(to); })));
        }
        const nt = textIn('plan-target-new-title', '', () => {}, 'For example: Written examination'), nd = dateInput('plan-target-new-date', '', null, 'New target date');
        const nk = ui.select({ id: 'plan-target-new-kind', label: 'Kind', items: KIND, value: 'exam' });
        tbox.appendChild(h('div', { class: 'plan-form' }, h('div', { class: 'grow' }, field('New target', nt, 'plan-target-new-title-field')), field('Date', nd, 'plan-target-new-date-field'), nk,
          ui.button({ id: 'plan-target-add', label: 'Add target', icon: 'plus', onClick: () => { if (!typedDay(nd.value)) { BL.toast('Choose a date for the target.'); nd.focus(); return; } const q = get(), g = { id: 'g' + rid(), title: clean(nt.value, 100) || 'Target', date: nd.value, kind: nk.value }; q.targets.push(g); put(q); render(null, ['plan-target-new-title', 'plan-target-new-date']); if (g.date <= startOf(q)) ui.announce(earlyText(g, startOf(q))); } })));
        tbox.appendChild(ebox);
        // content
        const inc = p.include, chk = (k, label) => ui.toggle({ id: 'plan-inc-' + k, label: label, value: inc[k], check: true, onChange: v => { const q = get(); q.include[k] = v; put(q); } });
        const nOut = p.removed.length, gone = nOut ? h('div', { class: 'row', id: 'plan-removed' }, h('span', { class: 'small muted', text: nOut + (nOut === 1 ? ' item you removed is' : ' items you removed are') + ' left out.' }),
          ui.button({ id: 'plan-removed-back', label: nOut === 1 ? 'Bring it back' : 'Bring them back', kind: 'quiet', size: 'small', onClick: () => { const q = get(); q.removed = []; put(q); render('plan-p3-title'); BL.toast((nOut === 1 ? 'It is' : 'They are') + ' in the plan again after you build it.'); } })) : null;
        const out = h('div', { class: 'stack', id: 'plan-build-out', hidden: true });
        const go = () => {
          const g = build(), title = g.unplaced.length ? 'Built, with some items left out' : g.notes.length ? 'Plan built, with something to check' : 'Plan built';
          const say = g.items.length + ' items planned, ' + hoursText(g.placedMin) + ' of study content' + (g.notes.length ? '. ' + g.notes.join(' ') : '.') + (g.suggestHours ? ' About ' + g.suggestHours + ' hours a week would fit everything.' : '') + ' Your own items and your supervisor’s were left as they were.';
          BL.clear(out); out.hidden = false;
          out.appendChild(ui.callout(g.unplaced.length || g.notes.length ? 'warn' : 'good', say, { id: 'plan-build-result', title: title }));
          out.appendChild(h('div', { class: 'row' }, h('a', { class: 'btn', id: 'plan-see', href: '#plan', text: 'See my plan' })));
          ui.announce(title + '. ' + say);
        };
        return [panel('Your study time', h('div', { class: 'plan-form' }, path, field('Start date', start, 'plan-start-field'), hours, days), { id: 'plan-p1' }),
          panel('Target dates', h('div', { class: 'stack' }, h('p', { class: 'muted small pp-prose', text: 'Add as many as you have. Content is planned to finish about two weeks before each examination or oral, and the last two weeks are kept for revision and mock papers.' }), tbox), { id: 'plan-p2' }),
          panel('What to include', h('div', { class: 'stack' }, chk('modules', 'Modules to read'), chk('tutorials', 'Tutorials'), chk('assignments', 'Assignments'), chk('questions', 'Question sets'), chk('review', 'Spaced review of questions you got wrong (20 minutes a week)'), chk('mock', 'Mock papers before an examination'), gone), { id: 'plan-p3' }),
          h('div', { class: 'row' }, ui.button({ id: 'plan-build', label: p.built ? 'Rebuild my plan' : 'Build my plan', kind: 'primary', icon: 'check', onClick: go }),
            h('span', { class: 'small muted', text: 'Rebuilding replaces the dates of the items the planner made. Items you ticked, added or were sent stay. Items you removed stay out.' })), out];
      }

      // ---- the Reminders tab ----
      function tabRemind(p) {
        const rem = p.rem, upd = patch => { const q = get(); Object.assign(q.rem, patch); put(q); };
        const timeIn = (id, value, label, on) => { const i = h('input', { type: 'time', class: 'input', id: id, value: value, 'aria-label': label }); i.value = value; i.addEventListener('change', () => { if (hm(i.value) !== null) on(i.value); }); return i; };
        const mode = ui.seg({ id: 'plan-rem-mode', label: 'Calendar entries', items: [['allday', 'All-day items'], ['timed', 'Timed study blocks']], value: rem.mode, onChange: v => { upd({ mode: v }); render(); } });
        const time = timeIn('plan-rem-time', rem.time, 'Start time of study blocks', v => upd({ time: v })), atime = timeIn('plan-rem-alarmtime', rem.alarmTime, 'Reminder time', v => upd({ alarmTime: v }));
        const alarms = ui.seg({ id: 'plan-rem-alarms', label: 'Remind me', items: [['day', 'On the day'], ['eve', 'The day before'], ['week', 'A week before (big items)']], value: rem.alarms, multi: true, min: 0, onChange: v => upd({ alarms: v }) });
        const scope = ui.select({ id: 'plan-rem-scope', label: 'What to put in the file', items: [['all', 'Everything still to do'], ['next4', 'Only the next four weeks'], ['supervisor', 'Only my supervisor’s items']], value: rem.scope, onChange: v => upd({ scope: v }) });
        const dl = () => {
          const rev = bumpRev(), text = ics(), n = (text.match(/BEGIN:VEVENT/g) || []).length;
          if (!n) { BL.toast('There is nothing to export for that choice.'); return; }
          BL.save('beamline-lab-study-plan.ics', text, 'text/calendar').then(ok => { if (ok) BL.toast(n + ' calendar entries saved (version ' + rev + ')'); });
        };
        const how = (id, title, steps) => h('div', { class: 'plan-howto', id: 'plan-howto-' + id }, h('h3', { text: title }), h('ol', null, steps.map(s => h('li', { text: s }))));
        // browser notifications
        const have = typeof Notification !== 'undefined', perm = have ? Notification.permission : 'unsupported', on = p.notify && perm === 'granted';
        const nbox = h('div', { class: 'stack' }, h('p', { class: 'muted pp-prose', text: 'This program can also show a notice on your computer or phone when something is due today or tomorrow, but only while this page is open in the browser. It cannot wake your phone when the page is closed: use the calendar file for that.' }),
          h('p', { class: 'small', id: 'plan-notify-state', text: !have ? 'This browser does not offer notifications.' : on ? 'Notices are on while this page is open.' : perm === 'denied' ? 'Notifications are blocked for this page in your browser settings.' : 'Notices are off.' }),
          h('div', { class: 'row' }, ui.button({ id: 'plan-notify', label: on ? 'Turn notices off' : 'Turn on notices while the page is open', onClick: () => {
            const q = get(), said = () => { render(); const s = document.getElementById('plan-notify-state'); if (s) ui.announce(s.textContent); };
            if (q.notify) { q.notify = false; put(q); notifyStop(); said(); return; }
            if (!have) { BL.toast('This browser does not offer notifications.'); return; }
            const fin = r => { const z = get(); z.notify = r === 'granted'; put(z); if (z.notify) notifyStart(); said(); };
            try { const r = Notification.requestPermission(fin); if (r && r.then) r.then(fin); } catch (e) { BL.toast('Notifications could not be turned on.'); }
          } })));
        return [panel('Make a calendar file', h('div', { class: 'stack' }, h('div', { class: 'plan-form' }, mode, field('Study block starts at', time, 'plan-rem-time-field'), field('Reminder time', atime, 'plan-rem-alarmtime-field'), alarms, scope),
          h('div', { class: 'row' }, ui.button({ id: 'plan-ics', label: 'Save calendar file (.ics)', icon: 'download', kind: 'primary', onClick: dl }),
            ui.button({ id: 'plan-copy2', label: 'Copy the plan as text', icon: 'copy', onClick: () => BL.copy(planText(), 'Plan copied') })),
          h('p', { class: 'small muted pp-prose', text: 'The file is made in this browser and saved only when you press the button. Items you have finished are left out. Save it again after you change the plan: each entry keeps the same identity, so a calendar that recognises it updates the entry instead of adding another. Calendars differ on this, and some add duplicates; if that happens, delete the calendar you imported into and import the new file again. Importing into a calendar of its own (for example one called “Beamline Lab”) makes that easy.' }),
          h('p', { class: 'small muted pp-prose', id: 'plan-tz', text: 'Times: all-day items are dates, and timed blocks have no time zone attached, so a block at 19:00 stays at 19:00 on your calendar’s clock wherever you travel. The reminders are set relative to each entry, so they move with it.' })), { id: 'plan-r1' }),
        panel('Import the file into your calendar', [h('div', { class: 'plan-howtos' },
          how('google', 'Google Calendar (phone and web)', ['On a computer, open calendar.google.com and sign in.', 'Open Settings (the cog), then Import and export, choose the .ics file, pick the calendar to add it to (a new calendar of its own is easiest to remove later) and press Import.', 'The entries then sync to the Google Calendar app on your phone.', 'Google may ignore the reminders inside an imported file and use the calendar’s own default notifications instead. Set them under Settings, “Settings for my calendars”, your calendar, “Event notifications” and “All-day event notifications”. A notification can be set to “Email” as well as “Notification”.']),
          how('apple', 'Apple Calendar (iPhone, iPad, Mac)', ['On the iPhone, open the .ics file from Mail, Messages or Files and tap “Add All”, then choose the calendar. On a Mac, double-click the file and choose the calendar.', 'The reminders in the file are kept, and the device notifies you at those times.', 'If the calendar syncs with iCloud, the entries appear on your other Apple devices too.']),
          how('outlook', 'Outlook', ['Outlook on Windows: File, Open and Export, Import/Export, “Import an iCalendar (.ics) or vCalendar file”. Outlook on the web: Add calendar, “Upload from file”.', 'Outlook keeps the reminders, and the Outlook phone app shows them once the calendar syncs.', 'Menu names differ between versions; if you cannot find the import, search the help for “import an .ics file”.'])),
        ui.callout('note', 'After you import the file, the reminders come from the calendar, not from this program, so they reach your phone even when this page is closed. Once the dates are in a calendar service such as Google or Microsoft, that service holds them under its own terms.', { id: 'plan-rem-note' })], { id: 'plan-howtos' }),
        panel('Notices while the page is open', nbox, { id: 'plan-r2' })];
      }

      // ---- the Supervisor tab ----
      function tabSupervisor(p) {
        const sv = p.sv, upd = patch => { const q = get(); Object.assign(q.sv, patch); put(q); };
        const name = textIn('plan-sv-name', sv.title, v => upd({ title: clean(v, 120) }), 'For example: First-year commissioning tasks'), note = h('textarea', { class: 'input', id: 'plan-sv-note', rows: '3', placeholder: 'A note for your trainees', 'aria-label': 'Note for trainees' }); note.value = sv.note || ''; note.addEventListener('change', () => upd({ note: clean(note.value, 1000) }));
        const kind = ui.select({ id: 'plan-sv-kind', label: 'Item', items: [['module', 'A module to read'], ['tutorial', 'A tutorial'], ['assignment', 'An assignment'], ['questions', 'A question set'], ['custom', 'Free text']], value: st.svKind || 'module', onChange: v => { st.svKind = v; render(); } });
        const k = st.svKind || 'module', opts = k === 'custom' ? [] : KIND_ITEMS[k]();
        const ref = k === 'custom' ? null : ui.select({ id: 'plan-sv-ref', label: 'Which', items: opts.length ? opts : [['', 'None available']], value: opts.length ? opts[0][0] : '' });
        const free = k === 'custom' ? textIn('plan-sv-text', '', () => {}, 'For example: Commissioning report draft to supervisor') : null;
        const due = dateInput('plan-sv-due', addDays(today(), 14), null, 'Due date');
        const min = ui.number({ id: 'plan-sv-min', label: 'Time needed', unit: 'min', value: st.svMin, min: 5, max: 1200, step: 15, decimals: 0, onChange: v => { st.svMin = v; } }), big = ui.toggle({ id: 'plan-sv-big', label: 'Big item (a week’s warning)', value: false, check: true });
        const addBtn = ui.button({ id: 'plan-sv-add', label: 'Add to the set', icon: 'plus', onClick: () => {
          const title = k === 'custom' ? clean(free.value, 160) : (opts.find(o => String(o[0]) === String(ref.value)) || [0, ''])[1];
          const item = svValid({ kind: k, ref: ref ? ref.value : '', title: (k === 'module' ? 'Read: ' : k === 'tutorial' ? 'Tutorial: ' : k === 'assignment' ? 'Assignment: ' : k === 'questions' ? 'Practise questions: ' : '') + title, due: due.value, minutes: min.value, big: big.value });
          if (!item || !typedDay(due.value)) { BL.toast('Choose an item and a due date.'); return; }
          item.id = 'i' + rid();                       // for life: a file saved later finds the same item, whatever was removed before it
          const q = get(); q.sv.items.push(item); put(q); st.svMin = 60; BL.toast('Added'); render(null, ['plan-sv-text']);
        } });
        const items = sv.items.map(svValid).filter(Boolean);
        const lst = items.length ? h('ul', { id: 'plan-sv-list', class: 'plan-list' }, sv.items.map((x, i) => h('li', null, h('span', { class: 'plan-what', text: nice(x.due) + ': ' + x.title + ' (' + x.minutes + ' min)' + (x.big ? ', big item' : '') }),
          remove('plan-sv-del-' + i, x.title, () => { const q = get(); q.sv.items.splice(i, 1); put(q); render(q.sv.items.length ? 'plan-sv-del-' + Math.min(i, q.sv.items.length - 1) : 'plan-s3-title'); })))) : h('p', { class: 'muted', id: 'plan-sv-none', text: 'No items yet.' });
        const out = ui.button({ id: 'plan-sv-export', label: 'Save the plan file (.json)', icon: 'download', kind: items.length ? 'primary' : '', onClick: () => {
          if (!items.length) { BL.toast('Add an item to the set first.'); return; }
          const f = exportSet(); BL.save('beamline-lab-plan-' + f.id + '.json', JSON.stringify(f, null, 2), 'application/json').then(ok => { if (ok) BL.toast('Plan file saved'); });
        } });
        if (!items.length) out.setAttribute('aria-disabled', 'true');
        // a new set takes the place of the present one, so with something in it the button asks first and the focus goes to the safe choice
        const ask = h('div', { id: 'plan-sv-clear-box' }), fresh = () => { upd({ id: rid(), title: '', note: '', items: [] }); render('plan-sv-clear'); };
        const clear = ui.button({ id: 'plan-sv-clear', label: 'Start a new set', kind: 'quiet', onClick: () => {
          const s = get().sv; if (!s.items.length && !s.title && !s.note) { fresh(); return; }
          const no = ui.button({ id: 'plan-sv-clear-no', label: 'Keep this set', kind: 'quiet', onClick: () => { BL.clear(ask); clear.focus(); } });
          BL.clear(ask); ask.appendChild(h('div', { class: 'callout warn stack', id: 'plan-sv-clear-ask' }, h('p', { class: 'small', text: 'Start a new set? The present one is removed from this page. Files you already saved are not changed.' }),
            h('div', { class: 'row' }, ui.button({ id: 'plan-sv-clear-yes', label: 'Yes, start a new set', kind: 'danger', onClick: fresh }), no)));
          no.focus();
        } });
        return [ui.callout('note', 'Supervisors: build a set of items with due dates and save it as a plan file to give to your trainees (by email or a shared folder). They import it on the Plan tab and it joins their own plan, marked as set by you. Do not put names or other personal details in it. Saving this set again, also under another title, updates what trainees already imported. To make a second set, press “Start a new set”.', { id: 'plan-sv-help', title: 'For supervisors' }),
          panel('The set', h('div', { class: 'stack' }, field('Title', name, 'plan-sv-name-field'), field('Note to trainees', note, 'plan-sv-note-field')), { id: 'plan-s1' }),
          panel('Add an item', h('div', { class: 'plan-form' }, kind, ref, free ? h('div', { class: 'grow' }, field('Text', free, 'plan-sv-text-field')) : null, field('Due', due, 'plan-sv-due-field'), min, big, addBtn), { id: 'plan-s2' }),
          panel('Items in the set', h('div', { class: 'stack' }, lst, h('div', { class: 'row' }, out, clear), ask), { id: 'plan-s3' })];
      }

      // render(focusId, done): the tab is built again. What was typed in a box of DRAFTS is kept, except in the boxes named in done;
      // the focus stays on the same control, or goes to focusId (after a removal).
      function render(focusId, done) {
        if (!alive) return;
        waiting = false;
        for (const id of DRAFTS) { const e = document.getElementById(id); if (e) st.draft[id] = e.value; }
        for (const id of done || []) delete st.draft[id];
        ui.keepFocus(() => {
          T = null; BL.clear(body);
          const p = get(), kids = st.tab === 'setup' ? tabSetup(p) : st.tab === 'remind' ? tabRemind(p) : st.tab === 'supervisor' ? tabSupervisor(p) : tabPlan(p);
          for (const k of kids) if (k) body.appendChild(k);
          for (const id of DRAFTS) { const e = st.draft[id] !== undefined && document.getElementById(id); if (e) e.value = st.draft[id]; }
          refresh();
        });
        if (focusId) land(focusId);
      }
      render();
      this._off = () => { if (typing) typing('gone'); alive = false; for (const e of PRESS) document.removeEventListener(e[0], e[1], true); };
    },
    leave() { if (this._off) { this._off(); this._off = null; } },
  };
})();
