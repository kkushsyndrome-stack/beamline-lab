/* Beamline Lab challenges: the 24 design problems of the original Beamline game, played on the lab bench.
 * Each has a brief, measurable goals, a budget and stars for the cheapest designs that pass.
 * The list is one page of item cards by chapter; a challenge is a workbench with the bench as its stage and the build tools as its rail.
 * What decides it, the goals and "Test the design", stands in the head under the title; the cost meter and the result are in the panel. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, G = BL.G, B = BL.B;
  const prog = () => BL.store.get('levels', {});
  const pct = x => (isFinite(x) ? fmt.pct(x) : '–');
  const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);
  // an action beside the title's link: the word it shows, and what it is about for a screen reader
  const act = (label, about, href, icon) => h('a', { class: 'btn small', href: href }, BL.ui.icon(icon, { size: 16 }), h('span', { class: 'btn-label' }, label, h('span', { class: 'sr', text: ': ' + about })));

  // the look of the list, the challenge and the missions page is in styles/50-questions.css
  BL.views.challenges = {
    enter(root) {
      const U = BL.ui, P = prog();
      let got = 0, passed = 0, three = 0;
      for (const L of G.LEVELS) { const s = P[L.id] || 0; got += s; if (s) passed++; if (s === 3) three++; }
      const p = U.page({ id: 'chl-page', section: 'challenges', title: 'Challenges', purpose: 'Twenty-four design problems: build the shield, filter or detector. Every cell of material has a cost; the cheapest design that passes earns three stars.' });
      root.appendChild(p.root);
      // the numbers stand in one strip once there is something to count; before that one quiet line
      if (passed) p.body.appendChild(h('div', { class: 'pp-strip' }, U.tiles([U.tile({ id: 'chl-tile-stars', label: 'Stars', value: got + ' of ' + 3 * G.LEVELS.length }), U.tile({ id: 'chl-tile-passed', label: 'Challenges passed', value: passed + ' of ' + G.LEVELS.length }), U.tile({ id: 'chl-tile-three', label: 'At three stars', value: three + ' of ' + G.LEVELS.length })])));
      else p.body.appendChild(h('p', { class: 'quiz-text', id: 'chl-none', text: 'There are ' + 3 * G.LEVELS.length + ' stars to win, three for each challenge. The ones you win are counted here.' }));
      const strip = U.missionStrip ? U.missionStrip('challenges') : null; if (strip) p.body.appendChild(strip);
      const phone = U.tier && U.tier() === 'compact';      // a phone gets the short rows, so the 24 stay a page and not a scroll
      G.CHAPTERS.forEach((C, c) => {
        const list = h('div', { class: phone ? 'items rows' : 'items cards' });
        let cg = 0, cn = 0;
        G.LEVELS.forEach((L, i) => {
          if (L.ch !== c) return;
          const s = P[L.id] || 0, n = L.goals.filter(g => !g.info).length, href = '#challenge-' + L.id; cg += s; cn++;
          list.appendChild(U.item({ id: 'lvl-' + L.id, density: phone ? 'row' : 'card', class: 'chl-item', glyph: h('span', { class: 'quiz-n', 'aria-hidden': 'true', text: String(i + 1) }), title: L.title, href: href,
            desc: phone ? null : L.brief, meta: [n + (n === 1 ? ' goal' : ' goals'), 'budget ' + fmt.int(L.stars[0]) + ' cost units'], state: { kind: s ? 'done' : null, icon: s ? 'check' : null, word: s && !phone ? 'Passed' : null, node: U.stars(s, { size: 14 }) },
            action: act(!s ? 'Start' : s < 3 ? 'Improve' : 'Open', L.title, href, 'arrow-right') }));
        });
        p.body.appendChild(h('section', { class: 'quiz-part', id: 'chl-chapter-' + c, 'aria-labelledby': 'chl-chapter-' + c + '-h' }, h('div', { class: 'quiz-part-h' }, h('h2', { id: 'chl-chapter-' + c + '-h', text: 'Chapter ' + (c + 1) + ': ' + C.title }), h('span', { class: 'quiz-part-note', text: cg + ' of ' + 3 * cn + ' stars' })), h('p', { class: 'quiz-text', text: C.blurb }), list));
      });
    },
  };

  let cleanup = null;
  BL.views.challenge = {
    enter(root, arg) {
      const U = BL.ui, L = G.LEVELS.find(x => x.id === arg) || G.LEVELS[0], idx = G.LEVELS.indexOf(L), bench = BL.bench;
      const nav = [idx > 0 ? U.button({ id: 'lvl-prev', label: 'Previous', icon: 'chevron-left', kind: 'quiet', size: 'small', onClick: () => BL.go('challenge-' + G.LEVELS[idx - 1].id) }) : null,
        idx < G.LEVELS.length - 1 ? U.button({ id: 'lvl-next', label: 'Next', icon: 'chevron-right', kind: 'quiet', size: 'small', onClick: () => BL.go('challenge-' + G.LEVELS[idx + 1].id) }) : null];
      const wb = U.workbench({ id: 'challenge', eyebrow: 'Challenge ' + (idx + 1) + ' of ' + G.LEVELS.length + ' · ' + G.CHAPTERS[L.ch].title, title: L.title, purpose: L.brief, actions: [h('a', { class: 'btn quiet small', href: '#challenges', id: 'lvl-all' }, 'All challenges')].concat(nav), stageTitle: 'Challenge bench', railTitle: 'Build',
        limits: 'A challenge runs on the same Monte Carlo bench as everything else, so a result can sit a little either side of a goal: a design that is close to a goal is run again with more histories before it is judged. Costs are units of this game, not money.',
        about: [h('p', { text: 'The goals are measured on the bench with the beam fired at your design. Stars go to the cheapest designs that pass: the thresholds are shown on the cost meter. The hint and a working design are there when you have tried it twice.' })] });
      root.appendChild(wb.root);
      if (arg && arg !== L.id && BL.unknownArg) BL.unknownArg('challenges', arg, 'challenge');
      const build = U.group('Build', [], { id: 'chl-g-build' }), costs = U.group('What it costs', [], { id: 'chl-g-cost' });
      wb.rail.appendChild(build); wb.rail.appendChild(costs);
      costs.body.appendChild(h('p', { class: 'small', id: 'chl-costs', text: 'Per cell: ' + L.allowed.map(k => B.MATS[BL.ID[k]].name.toLowerCase() + ' ' + G.COST[k]).join(', ') + (L.magnets ? '; a magnet costs 4 B² per cell' : '') + '.' }));
      bench.mount(wb.stage, { toolbar: wb.toolbar, footHost: wb.stageEl, doneText: () => { const t = verdict; verdict = ''; return t; } });      // a test ends with its verdict, any other run with the plain sentence
      const scene = { id: 'lvl-' + L.id, title: L.title, level: L, grid: [G.NX, G.NY, G.H], fill: L.fill || 'air', edit: L.zones, tools: L.allowed, magnets: L.magnets || null, beams: L.beams, lockSource: true,
        regions: L.regions.map((R, k) => ({ id: k + 1, name: R.label || '' })), source: { q: L.beams[0].q, E: L.beams[0].E || (L.beams[0].lines ? Math.max.apply(null, L.beams[0].lines.map(l => l[0])) : 1), geom: 'parallel', y: L.beams[0].y, width: L.beams[0].width || 0 }, target: L.n, show: { tracks: true, dose: true, live: true, iso: false, lin: false } };
      bench.load(scene);
      bench.tool = { kind: 'mat', key: L.allowed[0] };
      const offBuild = BL.buildPanel(bench, build.body);
      const tCost = U.tile({ id: 'chl-tile-cost', label: 'Cost', unit: 'of ' + fmt.int(L.stars[0]) }), tStars = U.tile({ id: 'chl-tile-best', label: 'Best so far' }), tGoals = U.tile({ id: 'chl-tile-goals', label: 'Goals met' });
      for (const t of [tCost, tStars, tGoals]) wb.tiles.appendChild(t);
      // the goals and the test stand in the head, which the frame measures: the picture gives up that height, so both are in the first view
      const ask = h('div', { class: 'chl-ask', id: 'chl-ask', role: 'group', 'aria-label': 'Goals and test' }), brief = h('div', { class: 'stack', id: 'chl-brief' });
      wb.head.appendChild(ask);
      wb.panels.appendChild(U.panel('Cost and result', [brief], { id: 'chl-panel', span: 'all' }));
      let result = null, fails = 0, ref = null, refJob = null, busy = false, going = false, verdict = '', rounds = 0, pump = 0;      // busy: a test is on; going: its own run is on (before that, its reference)
      const needRef = G.needsReference(L), nGoals = L.goals.filter(g => !g.info).length;
      function cost() { return G.cost(bench.W, bench.edit); }
      // the panel is built again in place: the focus stays on the part that has it (the test button, the hint)
      const draw = () => U.keepFocus(drawAll);
      function drawAll() {
        const c = cost(), P = prog(), budget = L.stars[0];
        const state = result ? (result.pass ? (result.stars ? 'good' : 'warn') : 'bad') : '';
        tCost.update({ value: c, sub: 'cost units, ' + (c > budget ? 'over budget' : c <= L.stars[2] ? 'low enough for three stars' : c <= L.stars[1] ? 'low enough for two stars' : 'low enough for one star'), state: c > budget ? 'warn' : '', stateLabel: 'Over budget' });
        tStars.update({ value: stars(P[L.id] || 0), sub: (P[L.id] || 0) + ' of 3 stars' });
        const met = result ? result.goals.filter((g, k) => !L.goals[k].info && g.pass).length : 0;
        tGoals.update({ value: result ? met + ' of ' + nGoals : '–', sub: result ? (result.pass ? 'all met' : 'not yet') : 'press Test the design', state: result ? (result.pass ? 'good' : 'bad') : '' });
        BL.clear(brief); BL.clear(ask);
        const list = h('div', { class: 'chl-goals', role: 'list', 'aria-label': 'Goals' }), extra = h('div', { class: 'chl-goals', role: 'list', 'aria-label': 'For comparison' });      // extra: readings that are not judged
        L.goals.forEach((g, k) => {
          const r = result && result.goals[k];
          (g.info ? extra : list).appendChild(h('div', { class: 'chl-goal', role: 'listitem' }, g.info ? U.badge('info', '') : r ? U.badge(pct(r.v), r.pass ? 'good' : 'bad') : U.badge('goal', ''), h('span', { class: g.info ? 'small muted' : '', text: g.text })));
        });
        ask.appendChild(list);
        const stop = Math.max(budget * 1.25, c * 1.05), at = v => Math.min(100, 100 * v / stop) + '%';
        const meter = h('div', { class: 'chl-meter', id: 'chl-meter', role: 'img', 'aria-label': 'Cost ' + c + ' against a budget of ' + budget }), fill = h('i', { class: c > budget ? 'over' : '' }); fill.style.width = at(c); meter.appendChild(fill);
        for (const [v, lab] of [[L.stars[2], '★★★ ' + L.stars[2]], [L.stars[1], '★★ ' + L.stars[1]], [L.stars[0], '★ ' + L.stars[0]]]) { const t = h('div', { class: 'chl-tick' }, h('span', { text: lab })); t.style.left = at(v); meter.appendChild(t); }
        brief.appendChild(h('div', { class: 'chl-cost' }, h('div', { class: 'row' }, h('span', { class: 'legend grow', text: 'Cost' }), h('span', { class: 'num', id: 'chl-cost', text: fmt.int(c) + ' of ' + fmt.int(budget) + ' cost units' })), meter));
        if (extra.firstChild) brief.appendChild(extra);
        const tb = U.button({ id: 'btn-test', label: busy ? 'Testing…' : 'Test the design', icon: 'play', kind: 'primary', onClick: test });
        if (busy) tb.setAttribute('aria-disabled', 'true');      // not disabled: the focus stays on it while the test is on, and test() refuses a second one
        ask.appendChild(tb);
        if (fails >= 2) brief.appendChild(h('div', { class: 'row' }, U.button({ id: 'btn-solution', label: 'Show one design that works', icon: 'eye', onClick: () => { bench.pushUndo(); bench.W.mat.set(bench.baseMat); bench.W.bz.set(bench.baseBz); G.applyDesign(bench.W, L, bench.edit, L.solution); bench.changed = true; result = null; draw(); } })));
        if (result) {
          brief.appendChild(U.callout(result.pass && result.stars ? 'good' : 'warn', h('p', null, result.pass ? (result.stars ? h('b', { text: 'Passed, ' + stars(result.stars) + '. ' }) : h('b', { text: 'It works, but it is over budget. ' })) : h('b', { text: 'Not yet. ' }),
            result.pass ? L.learn : 'The goals in red were missed' + (rounds > 1 ? ' (after ' + rounds + ' rounds of the beam, because the first was too close to call).' : '.')), { id: 'chl-result' }));
        }
        if (!result || !result.pass) brief.appendChild(U.disclosure('A hint', h('p', { class: 'small muted', text: L.hint }), { id: 'chl-hint' }));
      }
      function endReference() { clearInterval(pump); if (refJob && BL.sim.cur === refJob) BL.sim.stop(); refJob = null; }
      // The test ends without a verdict and can be started again: it was stopped, or the design changed under it. Said once: by the
      // frame when a run has just finished (framed), else here.
      function callOff(framed) {
        const t = 'Test called off: press Test the design to test again.';
        endReference(); busy = going = false; result = null; verdict = framed ? t : ''; draw();
        if (!framed && BL.ui.announce) BL.ui.announce(t);
      }
      function finish() {
        if (bench.changed || bench.drag) { callOff(true); return; }      // the counts belong to the design the run began with, not to the one on the bench now
        const r = G.evaluate(bench.W, L, ref);
        if (r.close && rounds < 3) { rounds++; bench.run(L.n); return; }
        const c = cost(), st = r.pass ? G.starsFor(L, c) : 0;
        result = { goals: r.goals, pass: r.pass, stars: st };
        if (!r.pass) fails++;
        const P = prog(); if (st > (P[L.id] || 0)) { P[L.id] = st; BL.store.set('levels', P); }
        if (st && BL.missions) { try { BL.missions.complete('challenges-first', { stars: st, note: L.title, value: c, unit: 'cost units' }); } catch (e) { /* missions are optional */ } }
        try { if (BL.activity) BL.activity.mark('challenge'); } catch (e) { /* the streak is a convenience */ }
        busy = going = false; draw();
        const met = r.goals.filter((g, k) => !L.goals[k].info && g.pass).length;
        verdict = r.pass ? (st ? 'Challenge passed with ' + st + (st === 1 ? ' star.' : ' stars.') : 'The design works, but it is over budget.')
          : 'Not passed yet: ' + met + ' of ' + nGoals + (nGoals === 1 ? ' goal' : ' goals') + ' met. Change the set-up and test again.';      // the frame says it
      }
      function test() {
        if (busy) return;
        if (bench.drag) { bench.endDrag(false); bench.kbShape = false; }      // a shape begun and not finished is not part of the design
        busy = true; result = null; verdict = ''; rounds = 1; draw();
        const go = () => { if (bench.drag) { callOff(); return; } bench.stop(); if (bench.changed) bench.worldChanged(); B.resetTallies(bench.W); bench.clearTracks(); going = true; bench.run(L.n); };
        if (needRef && !ref) {
          const W = B.createWorld(G.NX, G.NY, G.H), ed = G.setup(W, L); G.prepare(W, L, ed);
          bench.stop();
          refJob = BL.sim.start({ W: W, beams: L.beams, target: L.n, onDone: () => { clearInterval(pump); refJob = null; ref = { sum: W.sum.slice(), sum2: W.sum2.slice(), cur: W.cur.slice(), nb: W.nb, nPrim: W.nPrim }; go(); } });
          pump = setInterval(() => BL.sim.frame(), 16);
        } else go();
      }
      const offDone = bench.on('done', () => { if (going) finish(); });
      // Stop or an edit during a test, or Run while its reference is worked out, calls the test off. The look comes a microtask
      // later, because Reset counts stops the run and starts it again at once: that test goes on, from its first round.
      const offState = bench.on('state', () => Promise.resolve().then(() => { if (busy && going !== bench.running) callOff(); }));
      const offReset = bench.on('resetCounts', () => { rounds = 1; });
      const offEdit = bench.on('edit', () => { if (!busy) { result = null; draw(); } });
      draw();
      BL.challenge = { test: test, level: L, get result() { return result; }, get busy() { return busy; }, get rounds() { return rounds; } };
      cleanup = () => { endReference(); busy = going = false; offDone(); offState(); offReset(); offEdit(); offBuild(); bench.unmount(); };
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } },
  };

  // ---------------------------------------------------------------- missions: the hub (#missions, #missions-todo, #missions-done)
  // Every mission for the pathway, grouped by area and section, with the stars won; the learning missions first. The missions
  // themselves are registered by the sections (BL.addMission) and by the learning pages; the framework is in core.js and ui.js.
  BL.addSection('assess', 'missions', 'Missions', 15);
  if (BL.addMission) {
    BL.addMission({ id: 'challenges-first', section: 'challenges', title: 'Pass a design challenge', level: 2, auto: true,
      goal: 'Build a design on the challenge bench that meets every goal within its budget.', stars: ['Pass one', 'Pass within the two-star budget', 'Pass within the three-star budget'],
      learn: 'A design that passes cheaply is one where every gram of material does a job: the same thinking as a real shielding or beam-modifier design.' });
    BL.addMission({ id: 'missions-callit', section: 'missions', title: 'Call it: five good predictions', level: 1, auto: true,
      goal: 'Before a run, predict the number a simulator will show. Land five predictions inside the tolerance.', stars: ['Five good calls', 'Ten good calls', 'Twenty good calls'],
      learn: 'Predicting first, then checking, is how physical intuition is built: each miss tells you which effect you underrated.' });
    if (BL.ui && BL.ui.predict && BL.ui.predict.on) BL.ui.predict.on(r => {
      if (!r || !r.ok || !BL.missions) return;
      const g = BL.ui.predict.stats().good;
      BL.missions.progress('missions-callit', Math.min(1, g / 5), Math.min(g, 20) + (g >= 5 ? ' good calls' : ' of 5 good calls'));
      if (g >= 5) BL.missions.complete('missions-callit', { stars: g >= 20 ? 3 : g >= 10 ? 2 : 1, value: g, note: 'Good calls' });
    });
  }
  BL.views.missions = {
    enter(root, arg) {
      const U = BL.ui, M = BL.missions, page = U.page({ id: 'missions-hub', section: 'missions', title: 'Missions', purpose: 'Short goals on the simulators, five to fifteen minutes each, with up to three stars. Start one and its simulator opens on the right set-up.' }), wrap = page.body;
      page.head.querySelector('h1').setAttribute('id', 'missions-title');
      root.appendChild(page.root);
      const show = arg === 'todo' || arg === 'done' ? arg : 'all';
      const secs = BL.sections(null, true), secOf = id => secs.find(s => s.id === id);
      const shown = id => !!BL.views[id] && (BL.showAll() || BL.sections(null).some(s => s.id === id));
      const all = M ? M.list(null).filter(m => secOf(m.section) && (m.auto || shown(m.section))) : [];
      const sum = M ? M.summary(all) : { total: 0, done: 0, stars: 0, max: 0, three: 0 }, streak = BL.activity ? BL.activity.streak() : { current: 0, today: false };
      wrap.appendChild(h('div', { class: 'pp-strip' }, U.tiles([U.tile({ id: 'mh-t-done', label: 'Missions done', value: sum.done + ' of ' + sum.total }), U.tile({ id: 'mh-t-stars', label: 'Stars', value: sum.stars + ' of ' + sum.max }),
        U.tile({ id: 'mh-t-three', label: 'Full marks', value: String(sum.three), sub: 'missions at three stars' }),
        U.tile({ id: 'mh-t-streak', label: 'Streak', value: streak.current, unit: streak.current === 1 ? 'day' : 'days', sub: streak.today ? 'active today' : streak.current ? 'do one thing today to keep it' : 'starts with anything you do today' })], { id: 'mh-tiles' })));
      wrap.lastChild.hidden = !(sum.done || sum.stars);       // the four figures are all zero until the first mission is finished
      const act = M && M.active() ? M.get(M.active()) : null;
      let sugShown = false;       // the suggested mission stands on a card of its own
      if (act) {
        const st = M.state(act.id), sec = secOf(act.section);
        wrap.appendChild(U.callout(st.result ? 'good' : 'note', h('div', { class: 'row' }, h('span', { class: 'grow' }, (st.result ? 'Finished: ' : 'Under way: ') + act.title + (sec ? ' (' + sec.title + ')' : '') + '. ' + (st.result ? missionLine(st) + (act.steps.length && U.missionStepsTaken ? ' ' + U.missionStepsTaken(act, st) + '.' : '') : act.steps.length ? st.steps.filter(Boolean).length + ' of ' + act.steps.length + ' steps done.' : '')),
          h('a', { class: 'btn small primary', id: 'mh-resume', href: '#' + act.section + (act.preset ? '-' + act.preset : '') }, U.icon('arrow-right', { size: 16 }), st.result ? 'See the result' : 'Resume')), { title: 'Your mission', id: 'mh-active' }));
      } else if (M && BL.syllabus && BL.syllabus.suggestMission) {
        const sug = BL.syllabus.suggestMission(BL.role()), sec = sug ? secOf(sug.section) : null;
        sugShown = !!sug;
        if (sug) wrap.appendChild(U.item({ id: 'mh-suggested', density: 'feature', level: 2, glyph: sec ? sec.id : 'flag', title: sug.title, state: { icon: 'star', word: 'A good one to start with' }, desc: sug.goal || null, meta: sec ? [sec.title] : null,
          action: U.button({ id: 'mh-suggest', label: 'Start', kind: 'primary', icon: 'play', onClick: () => M.start(sug.id) }) }));
      }
      // groups: the learning missions, then the simulator areas in the order of the navigation
      const learnG = ['learn', 'assess', 'ref'];
      const groups = [['learning', 'Learning and practice', learnG]].concat((BL.GROUPS || []).filter(g => learnG.indexOf(g[0]) < 0).map(g => [g[0], g[1], [g[0]]]));
      const want = m => { const s = M.state(m.id); return show === 'all' || (show === 'done' ? s.done : !s.done); };
      const built = [];
      for (const g of groups) {
        const ms = all.filter(m => g[2].indexOf((secOf(m.section) || {}).group) >= 0);
        if (!ms.length) continue;
        const gs = M.summary(ms), order = [];
        for (const m of ms) if (order.indexOf(m.section) < 0) order.push(m.section);
        order.sort((a, b) => ((secOf(a) || {}).order || 0) - ((secOf(b) || {}).order || 0) + 1000 * (g[2].indexOf((secOf(a) || {}).group) - g[2].indexOf((secOf(b) || {}).group)));
        built.push({ g: g, ms: ms, sum: gs, order: order });
      }
      const seg = U.seg({ id: 'mh-show', ariaLabel: 'Which missions to show', items: [['all', 'All'], ['todo', 'Still to do'], ['done', 'Done']], value: show, onChange: v => BL.go('missions' + (v === 'all' ? '' : '-' + v)) });
      wrap.appendChild(h('div', { class: 'mh-filter' }, seg, h('span', { class: 'small dim', id: 'mh-count', text: all.filter(want).length + ' of ' + all.length + ' missions' })));
      // the areas: one row each with its ring of stars and counts (the progress by area), opening onto its sections' missions.
      // One area is open at first (the one with the mission under way, else the first with missions to do), but none while the
      // suggested mission stands above, which would show it twice; the trainee's own opening and closing is kept.
      const hubState = () => { const s = BL.store.get('missionsHub', null); return s && typeof s === 'object' && s.open && typeof s.open === 'object' ? s : { open: {} }; };
      const actG = act ? (secOf(act.section) || {}).group : null;
      const shownGroups = built.filter(b => b.ms.some(want));
      const sugG = !act && M && BL.syllabus && BL.syllabus.suggestMission ? ((secOf((BL.syllabus.suggestMission(BL.role()) || {}).section) || {}).group) : null;
      const first = shownGroups.find(b => actG && b.g[2].indexOf(actG) >= 0) || shownGroups.find(b => sugG && b.g[2].indexOf(sugG) >= 0) || shownGroups.find(b => b.ms.some(m => !M.state(m.id).done)) || shownGroups[0];
      const box = h('div', { class: 'syl-areas mh-groups', id: 'mh-groups' });
      for (const b of shownGroups) {
        const key = b.g[0], saved = hubState().open[key];
        let open = saved === undefined ? b === first && (!sugShown || show === 'done') : !!saved;
        const body = h('div', { class: 'mh-body', id: 'mh-g-' + key + '-body', hidden: !open });
        const fill = () => {
          if (body.firstChild) return;
          for (const sid of b.order) {
            const list = b.ms.filter(m => m.section === sid && want(m)); if (!list.length) continue;
            const so = secOf(sid), ss = M.summary(b.ms.filter(m => m.section === sid));
            body.appendChild(h('div', { class: 'mh-sec', 'data-section': sid }, h('div', { class: 'mh-sec-h' }, h('h3', null, h('a', { href: '#' + sid, text: so ? so.title : sid })), h('span', { class: 'small dim', text: ss.done + ' of ' + ss.total + ' done' })),
              h('div', { class: 'ms-list' }, list.map(m => U.missionCard(m, { idPrefix: 'mh' })))));
          }
        };
        const head = h('button', { type: 'button', class: 'syl-area-h mh-area-h', id: 'mh-g-' + key, 'aria-expanded': String(open), 'aria-controls': 'mh-g-' + key + '-body' },
          U.icon('chevron-right', { size: 16, class: 'syl-chev' }), U.ring(b.sum.max ? b.sum.stars / b.sum.max : 0, { size: 40, class: 'is-star', text: b.sum.stars, label: b.sum.stars + ' of ' + b.sum.max + ' stars' }),
          h('span', { class: 'mh-area-t' }, h('b', { text: b.g[1] }), h('span', { class: 'small', text: b.sum.done + ' of ' + b.sum.total + ' done · ' + b.sum.stars + ' of ' + b.sum.max + ' stars' })),
          h('span', { class: 'mh-area-n', text: b.ms.filter(want).length + (b.ms.filter(want).length === 1 ? ' mission' : ' missions') }));
        head.addEventListener('click', () => { open = !open; head.setAttribute('aria-expanded', String(open)); body.hidden = !open; if (open) fill(); const s = hubState(); s.open[key] = open; BL.store.set('missionsHub', s); });
        if (open) fill();
        box.appendChild(h('section', { class: 'syl-area mh-group', id: 'mh-sec-' + key, 'data-group': key }, h('h2', { class: 'mh-area-hh' }, head), body));
      }
      const any = shownGroups.length > 0;
      if (any) wrap.appendChild(box);
      if (!any) wrap.appendChild(U.callout('note', h('p', { id: 'mh-empty', text: show === 'done' ? 'No mission is finished yet. Start one from the list of all missions, or from the mission line on any simulator.' : show === 'todo' ? 'Every mission for your pathway is done. Try for three stars on the ones that have fewer.' : 'No missions are available for your pathway in this build.' })));
      if (BL.views.challenges) wrap.appendChild(h('p', { class: 'quiz-text' }, 'Want something longer? The design challenges are 24 problems built on the bench, each with a budget and three stars for the cheapest design that works. ', h('a', { href: '#challenges', id: 'mh-challenges', text: 'Open the challenges' })));
    }, leave() {},
  };
  const missionLine = st => (st.result ? (BL.ui && BL.ui.missionResult ? BL.ui.missionResult(st.result) : '') + ', ' + st.result.stars + ' of 3 stars.' : '');
})();
