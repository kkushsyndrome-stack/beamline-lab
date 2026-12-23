// The links between the labs and the lessons, read the other way round. A lesson names the labs it opens (links, scenes) and a
// tutorial's steps name the set-ups they use (steps[].go); this file turns those into "what teaches this lab".
//   BL.related(id) -> { lessons, tutorials, questions, labs }
//     id: a section ('tank'), a set-up ('tank-pdd6') or a lesson ('module-photonbeams').
//     lessons:   [{ id, title, area, route, here }]       here: the lesson links straight to this set-up
//     tutorials: [{ id, title, minutes, route, here }]    here: one of its steps opens this set-up
//     questions: [{ topic, title, n, route }]             the topics of the first lessons with questions in the bank
//     labs:      [{ id, title, route }]                   for a lesson: the labs it opens; for a lab: nothing
//   The nearest come first. An id with nothing related gives four empty lists. The index is built at the first call, not at load,
//   and again only when lessons or tutorials have been added since.
// Every simulator that has something here gets a "Learn" menu in the head slot (wb.learn): its lessons, its tutorials and "Ten
// questions on this". Where there are more than three, a row "All 43 lessons" opens the menu again with all of them. A page with
// nothing related shows no button. Two pages have something related and no button, because they are not built on the workbench and so
// have no slot: mrphys (a hub) and uncert (its own head).
(function () {
  const BL = window.BL, h = BL.h;
  const arr = v => (Array.isArray(v) ? v : []), str = v => (v === undefined || v === null ? '' : String(v));
  const split = r => { const m = /^#?([a-z]+)(?:-([a-z0-9-]+))?$/.exec(str(r)); return m ? { sec: m[1], arg: m[2] || '' } : null; };

  let IDX = null;
  function index() {
    const nm = arr(BL.MODULES).length, nt = arr(BL.TUTORIALS).length;
    if (IDX && IDX.nm === nm && IDX.nt === nt) return IDX;
    IDX = { nm: nm, nt: nt, lessons: new Map(), tuts: new Map(), builds: (IDX ? IDX.builds : 0) + 1 };
    const S = BL.syllabus, at = (map, k) => { let v = map.get(k); if (!v) map.set(k, v = []); return v; };
    // lessons: the visible course (a superseded lesson has its successor in it)
    const all = S && S.visible ? S.visible(true) : arr(BL.MODULES);
    all.forEach((m, order) => {
      const routes = arr(m.links).filter(l => Array.isArray(l) && l[0]).map(l => split(l[0])).concat(arr(m.scenes).map(s => ({ sec: 'bench', arg: str(s) }))).filter(Boolean), by = new Map();
      routes.forEach((r, i) => { let e = by.get(r.sec); if (!e) by.set(r.sec, e = { m: m, order: order, args: new Set(), first: i, n: 0, of: routes.length }); e.n++; if (r.arg) e.args.add(r.arg); });
      by.forEach((e, sec) => at(IDX.lessons, sec).push(e));
    });
    // tutorials: the set-ups their steps open
    arr(BL.TUTORIALS).forEach((t, order) => {
      if (!t || !t.id) return;
      const by = new Map(); let k = 0;
      for (const s of arr(t.steps)) { const r = s && Array.isArray(s.go) ? split(s.go[0]) : null; if (!r) continue; let e = by.get(r.sec); if (!e) by.set(r.sec, e = { t: t, order: order, args: new Set(), n: 0, first: k }); k++; e.n++; if (r.arg) e.args.add(r.arg); }
      by.forEach((e, sec) => { e.of = k; at(IDX.tuts, sec).push(e); });
    });
    return IDX;
  }
  const lessonRow = (m, here) => ({ id: str(m.id), title: str(m.title) || str(m.id), area: BL.syllabus && BL.syllabus.areaName ? BL.syllabus.areaName(m.area || 'other') : '', route: 'module-' + m.id, here: !!here });
  const tutRow = (t, here) => ({ id: str(t.id), title: str(t.title) || str(t.id), minutes: +t.minutes || 0, route: 'tutorial-' + t.id, here: !!here });
  function questionsOf(mods) {
    const out = [], S = BL.syllabus;
    for (const m of mods) for (const t of (S && S.topicsOf ? S.topicsOf(m) : [str(m.id)])) {
      if (!/^[a-z0-9-]+$/.test(t) || out.some(x => x.topic === t)) continue;
      let n = 0; for (const q of arr(BL.BANK)) if (q && q.t === t) n++;
      if (n) { const nm = arr(BL.TOPICS).find(x => x && x[0] === t); out.push({ topic: t, title: nm ? str(nm[1]) : str(m.title) || t, n: n, route: 'questions-' + t }); }
    }
    return out;
  }

  BL.related = function (id) {
    const r = split(id), none = { lessons: [], tutorials: [], questions: [], labs: [] };
    if (!r) return none;
    const S = BL.syllabus;
    if (r.sec === 'module') {
      const m = S && S.visible ? S.visible(true).find(x => str(x.id) === r.arg) || arr(BL.MODULES).find(x => x && str(x.id) === r.arg) : null;
      if (!m) return none;
      const labs = [], seen = new Set();
      for (const l of arr(m.links).filter(Array.isArray).map(l => str(l[0])).concat(arr(m.scenes).map(s => 'bench-' + s))) {
        const q = split(l), M = q && BL.meta ? BL.meta(q.sec) : null; if (!q || !M || seen.has(l) || (S && S.isLab && !S.isLab(q.sec))) continue;
        seen.add(l);
        const list = q.sec === 'bench' ? arr(BL.SCENES) : arr(BL.PRESETS && BL.PRESETS[q.sec]), p = q.arg ? list.find(x => x && x.id === q.arg) : null;
        labs.push({ id: q.sec, title: M.title + (p ? ': ' + str(p.title) : ''), route: l });
      }
      return { lessons: [], tutorials: (S.tutorialsFor ? S.tutorialsFor(m) : []).map(t => tutRow(t, false)), questions: questionsOf([m]), labs: labs };
    }
    const I = index(), tuts = arr(I.tuts.get(r.sec)), les = arr(I.lessons.get(r.sec));
    const uses = e => !!r.arg && e.args.has(r.arg);
    // tutorials: the open set-up first, then those that spend most of their steps in this lab
    const T = tuts.slice().sort((a, b) => (uses(b) ? 1 : 0) - (uses(a) ? 1 : 0) || b.n / b.of - a.n / a.of || a.order - b.order);
    // lessons: a link to the open set-up counts most, then the tutorials it shares with this lab, then how much of the lesson's
    // own practice is here and how early it names the lab; a lesson of the trainee's pathway goes before one of another
    const mine = S && S.visible ? new Set(S.visible().map(m => str(m.id))) : null;
    const score = e => {
      const own = new Set((S && S.tutorialsFor ? S.tutorialsFor(e.m) : []).map(t => str(t.id)));
      let a = 0, b = 0; for (const x of tuts) if (own.has(str(x.t.id))) { if (uses(x)) a++; else b++; }
      return (uses(e) ? 10 : 0) + 3 * Math.min(a, 2) + Math.min(b, 4) + 3 * e.n / e.of + 1 / (1 + e.first) + (mine && !mine.has(str(e.m.id)) ? -20 : 0);
    };
    const L = les.map(e => ({ e: e, s: score(e) })).sort((a, b) => b.s - a.s || a.e.order - b.e.order).map(x => x.e);
    return { lessons: L.map(e => lessonRow(e.m, uses(e))), tutorials: T.map(e => tutRow(e.t, uses(e))), questions: questionsOf(L.slice(0, 3).map(e => e.m)), labs: [] };
  };
  // how often the index has been built (0 until the first call): for the tests
  BL.related.builds = () => (IDX ? IDX.builds : 0);

  // ---------- the Learn menu of a simulator ----------
  const MANY = 3;       // lessons, and as many tutorials: the whole menu is in sight without a scroll
  // all: 'lessons' or 'tutorials' to list every one of them; more(all) opens the menu again with that list
  function items(sec, all, more) {
    const r = BL.route ? BL.route() : null, R = BL.related(sec + (r && r.name === sec && r.arg ? '-' + r.arg : '')), out = [];
    const list = (kind, L, row) => {
      if (all && all !== kind) return;
      (all ? L : L.slice(0, MANY)).forEach((x, i) => out.push(row(x, i)));
      if (!all && L.length > MANY) out.push({ id: sec + '-learn-all-' + kind, label: 'All ' + L.length + ' ' + kind, onSelect: () => more(kind) });
    };
    list('lessons', R.lessons, (l, i) => ({ id: sec + '-learn-l' + i, label: l.title, sub: 'Lesson' + (l.here ? ', links to this set-up' : l.area ? ', ' + l.area : ''), href: '#' + l.route }));
    list('tutorials', R.tutorials, (t, i) => ({ id: sec + '-learn-t' + i, label: t.title, sub: 'Tutorial' + (t.minutes ? ', ' + t.minutes + '\u00a0minutes' : '') + (t.here ? ', uses this set-up' : ''), href: '#' + t.route }));
    if (R.questions.length && !all) { const q = R.questions[0]; out.push({ id: sec + '-learn-q', label: q.n < 10 ? 'Questions on this' : 'Ten questions on this', sub: q.title, href: '#' + q.route }); }
    return out;
  }
  // The head must not grow for this button. When the row would wrap because of it, the button drops its word (the name stays for
  // speech), then the title gives way (it wraps in what is left), then the row drops the lit tile, which only repeats the lab's
  // glyph; then the switcher gives up its word on a phone (its icon and the bar below say it), its icon and some room elsewhere. Where nothing in the row keeps its height,
  // the book stands above the row, at the end of the eyebrow's line, whose right side is free (unless the Missions button is there),
  // where there is room for a finger under the top bar.
  const FITS = ['learn-icon', 'learn-share', 'learn-tight', 'learn-few', 'learn-top'];
  const WAYS = [[], ['learn-share'], ['learn-tight'], ['learn-tight', 'learn-share'], ['learn-few'], ['learn-few', 'learn-share'], ['learn-few', 'learn-tight'], ['learn-few', 'learn-tight', 'learn-share']];
  function fit(row, slot) {
    if (!row.isConnected || !row.offsetHeight) return;
    row.classList.remove(...FITS);
    const name = row.querySelector('.wb-title'), cut = () => !!name && name.scrollWidth > name.clientWidth + 1;
    slot.style.display = 'none'; const without = row.offsetHeight, was = cut(); slot.style.display = '';
    const fits = now => now <= without + 2 && (was || !cut());      // no taller, and the name of the lab still whole
    if (!was && fits(row.offsetHeight)) return;
    const put = set => { row.classList.remove(...FITS); row.classList.add('learn-icon', ...set); };
    const eb = row.previousElementSibling, bar = document.querySelector('.top'), room = row.getBoundingClientRect().top + (window.scrollY || 0) - (bar ? bar.getBoundingClientRect().bottom : 0);
    const free = !!eb && eb.classList.contains('wb-eyebrow') && !eb.classList.contains('has-tool') && room >= slot.offsetHeight;
    let best = null, least = Infinity;
    for (const set of !free ? WAYS : was ? [['learn-top']].concat(WAYS) : WAYS.concat([['learn-top']])) {      // a name that is cut already loses no more of itself
      put(set); const now = row.offsetHeight;
      if (fits(now)) return;
      if (now < least && (was || !cut())) { least = now; best = set; }
    }
    put(best || []);
  }
  function addLearn(wb, sec) {
    if (!wb || !wb.learn || wb.learn.firstChild || !sec) return;
    const R = BL.related(sec); if (!R.lessons.length && !R.tutorials.length) return;
    const btn = h('button', { type: 'button', class: 'btn quiet wb-learn-btn', id: sec + '-learn', 'aria-label': 'Learn about this lab' }, BL.ui.icon('book', { size: 16 }), h('span', { class: 'btn-label', text: 'Learn' }), BL.ui.icon('chevron-down', { size: 14 }));
    wb.learn.appendChild(btn);
    let all = '';                                          // what the next opening lists in full: once, then the short menu again
    const menu = BL.ui.menu(btn, { id: sec + '-learn-menu', label: 'Lessons and tutorials on this lab', title: 'Learn about this lab', items: () => { const k = all; all = ''; return items(sec, k, x => { all = x; menu.open(); }); } });
    const row = wb.learn.parentNode; if (!row) return;
    let frame = 0, was = '';
    const soon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; fit(row, wb.learn); }); };      // before the first paint of the page
    soon();
    // again when the row, the name or the switcher takes another size (a set-up opened, another text size)
    const parts = [row, row.querySelector('.wb-title'), row.querySelector('.ui-chips'), row.querySelector('.wb-head-actions')].filter(Boolean);
    // (each watcher ends with the page; without one the first fit stands)
    const sized = () => { const w = parts.map(x => x.offsetWidth).join(' ') + ' ' + row.offsetHeight; if (w !== was) { was = w; soon(); } };
    for (const x of parts) BL.ui.onSize(x, sized);
    try { if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(soon); } catch (e) { /* the same */ }
  }
  // The slot is filled as the workbench is built, so the head has its final height before its first paint.
  const make = BL.ui && BL.ui.workbench;
  if (make) BL.ui.workbench = function (o) {
    const wb = make.apply(this, arguments);
    // the section: as given, else the page being built (a few labs give their workbench another id)
    try { const a = str(o && (o.section || o.id)), r = BL.route ? BL.route() : null; addLearn(wb, BL.meta && BL.meta(a) ? a : r ? r.name : ''); } catch (e) { console.error(e); }
    return wb;
  };
})();
