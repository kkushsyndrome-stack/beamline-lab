/* Beamline Lab challenges: the 24 design problems of the original Beamline game, played on the lab bench.
 * Each has a brief, measurable goals, a budget and stars for the cheapest designs that pass.
 * The list is a dashboard of cards; a challenge is a workbench with the bench as its stage, the build tools as its rail,
 * the cost meter and the goals in the panel below. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, G = BL.G, B = BL.B;
  const prog = () => BL.store.get('levels', {});
  const pct = x => (isFinite(x) ? fmt.pct(x) : '–');
  const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);
  const starEl = (n, id) => h('span', { class: 'chl-stars' + (n ? ' got' : ''), id: id || null, role: 'img', 'aria-label': n + ' of 3 stars', text: stars(n) });

  BL.addStyle('chl', '.chl-stars{font-size:var(--t-l);letter-spacing:.12em;color:var(--ink-3);white-space:nowrap}.chl-stars.got{color:var(--warn)}' +
    '.chl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:16px;align-items:start}' +
    '.chl-list{display:flex;flex-direction:column;gap:6px}.chl-card{display:grid;grid-template-columns:auto 1fr auto;gap:2px 12px;align-items:center;padding:9px 12px;min-height:52px;border:1px solid var(--line-2);border-radius:var(--r-s);background:var(--surface);color:var(--ink);text-decoration:none}' +
    '.chl-card:hover{background:var(--surface-2);border-color:var(--accent)}.chl-card .chl-n{font-family:var(--font-m);color:var(--ink-3);font-size:var(--t-s);grid-row:1 / 3}.chl-card .chl-t{font-weight:500}.chl-card .chl-s{grid-column:2;font-size:var(--t-xs);color:var(--ink-3)}.chl-card .chl-stars{grid-column:3;grid-row:1 / 3}' +
    '.chl-card.done{border-left:3px solid var(--good)}' +
    '.chl-goal{display:flex;align-items:flex-start;gap:10px}.chl-goal .chip{flex:none;min-width:70px;justify-content:center}' +
    '.chl-meter{position:relative;height:14px;border-radius:7px;background:var(--well);margin:6px 0 24px}.chl-meter>i{position:absolute;left:0;top:0;bottom:0;border-radius:7px;background:var(--accent)}.chl-meter>i.over{background:var(--bad)}' +
    '.chl-tick{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--ink-2)}.chl-tick span{position:absolute;top:19px;left:50%;transform:translateX(-50%);font-size:var(--t-xs);color:var(--ink-2);white-space:nowrap}');

  BL.views.challenges = {
    enter(root) {
      const U = BL.ui, P = prog();
      let got = 0, passed = 0, three = 0;
      for (const L of G.LEVELS) { const s = P[L.id] || 0; got += s; if (s) passed++; if (s === 3) three++; }
      const wrap = h('div', { class: 'wrap stack pg', id: 'challenges' });
      root.appendChild(wrap);
      wrap.appendChild(h('header', { class: 'wb-head' }, h('div', { class: 'wb-head-main' }, h('div', { class: 'wb-eyebrow', text: 'Assess' }), h('h1', { class: 'wb-title', text: 'Challenges' }),
        h('p', { class: 'wb-purpose', text: 'Twenty-four design problems: build the shield, filter or detector; the cheapest design that passes earns three stars.' }))));
      wrap.appendChild(U.tiles([U.tile({ id: 'chl-tile-stars', label: 'Stars', value: got + ' of ' + 3 * G.LEVELS.length }), U.tile({ id: 'chl-tile-passed', label: 'Challenges passed', value: passed + ' of ' + G.LEVELS.length }), U.tile({ id: 'chl-tile-three', label: 'At three stars', value: String(three) })]));
      const strip = U.missionStrip ? U.missionStrip('challenges') : null; if (strip) wrap.appendChild(strip);
      const grid = h('div', { class: 'chl-grid' });
      G.CHAPTERS.forEach((C, c) => {
        const list = h('div', { class: 'chl-list' });
        let cg = 0, cn = 0;
        G.LEVELS.forEach((L, i) => {
          if (L.ch !== c) return;
          const s = P[L.id] || 0; cg += s; cn++;
          list.appendChild(h('a', { class: 'chl-card' + (s ? ' done' : ''), href: '#challenge-' + L.id, id: 'lvl-' + L.id }, h('span', { class: 'chl-n', text: String(i + 1).padStart(2, '0') }), h('span', { class: 'chl-t', text: L.title }),
            h('span', { class: 'chl-s', text: L.goals.filter(g => !g.info).length + ' goals · budget ' + L.stars[0] }), starEl(s)));
        });
        grid.appendChild(U.panel('Chapter ' + (c + 1) + ': ' + C.title, [h('p', { class: 'small muted', text: C.blurb }), list, h('p', { class: 'small dim', text: cg + ' of ' + 3 * cn + ' stars' })], { id: 'chl-chapter-' + c }));
      });
      wrap.appendChild(grid);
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
      const build = U.group('Build', [], { id: 'chl-g-build' }), costs = U.group('What it costs', [], { id: 'chl-g-cost' });
      wb.rail.appendChild(build); wb.rail.appendChild(costs);
      costs.body.appendChild(h('p', { class: 'small', id: 'chl-costs', text: 'Per cell: ' + L.allowed.map(k => B.MATS[BL.ID[k]].name.toLowerCase() + ' ' + G.COST[k]).join(', ') + (L.magnets ? '; a magnet costs 4 B² per cell' : '') + '.' }));
      bench.mount(wb.stage, { toolbar: wb.toolbar, footHost: wb.stageEl, doneText: () => { const t = verdict; verdict = ''; return t; } });      // a test ends with its verdict, any other run with the plain sentence
      const scene = { id: 'lvl-' + L.id, title: L.title, level: L, grid: [G.NX, G.NY, G.H], fill: L.fill || 'air', edit: L.zones, tools: L.allowed, magnets: L.magnets || null, beams: L.beams, lockSource: true,
        regions: L.regions.map((R, k) => ({ id: k + 1, name: R.label || '' })), source: { q: L.beams[0].q, E: L.beams[0].E || (L.beams[0].lines ? Math.max.apply(null, L.beams[0].lines.map(l => l[0])) : 1), geom: 'parallel', y: L.beams[0].y, width: L.beams[0].width || 0 }, target: L.n, show: { tracks: true, dose: true, live: true, iso: false, lin: false } };
      bench.load(scene);
      bench.tool = { kind: 'mat', key: L.allowed[0] };
      const offBuild = BL.buildPanel(bench, build.body);
      const tCost = U.tile({ id: 'chl-tile-cost', label: 'Cost', unit: 'of ' + L.stars[0] }), tStars = U.tile({ id: 'chl-tile-best', label: 'Best so far' }), tGoals = U.tile({ id: 'chl-tile-goals', label: 'Goals met' });
      for (const t of [tCost, tStars, tGoals]) wb.tiles.appendChild(t);
      const brief = h('div', { class: 'stack', id: 'chl-brief' });
      wb.panels.appendChild(U.panel('Goals, cost and test', [brief], { id: 'chl-panel', span: 'all' }));
      let result = null, fails = 0, ref = null, refJob = null, busy = false, going = false, verdict = '', rounds = 0, pump = 0;      // busy: a test is on; going: its own run is on (before that, its reference)
      const needRef = G.needsReference(L), nGoals = L.goals.filter(g => !g.info).length;
      function cost() { return G.cost(bench.W, bench.edit); }
      function draw() {
        const c = cost(), P = prog(), budget = L.stars[0];
        const state = result ? (result.pass ? (result.stars ? 'good' : 'warn') : 'bad') : '';
        tCost.update({ value: c, sub: c > budget ? 'over budget' : c <= L.stars[2] ? 'three-star cost' : c <= L.stars[1] ? 'two-star cost' : 'one-star cost', state: c > budget ? 'warn' : '', stateLabel: 'Over budget' });
        tStars.update({ value: stars(P[L.id] || 0), sub: (P[L.id] || 0) + ' of 3 stars' });
        const met = result ? result.goals.filter((g, k) => !L.goals[k].info && g.pass).length : 0;
        tGoals.update({ value: result ? met + ' of ' + nGoals : '–', sub: result ? (result.pass ? 'all met' : 'not yet') : 'press Test the design', state: result ? (result.pass ? 'good' : 'bad') : '' });
        BL.clear(brief);
        const list = h('div', { class: 'stack', style: 'gap:8px' });
        L.goals.forEach((g, k) => {
          const r = result && result.goals[k];
          list.appendChild(h('div', { class: 'chl-goal' }, g.info ? U.badge('info', '') : r ? U.badge(pct(r.v), r.pass ? 'good' : 'bad') : U.badge('goal', ''), h('span', { class: g.info ? 'small muted' : '', text: g.text })));
        });
        brief.appendChild(list);
        const stop = Math.max(budget * 1.25, c * 1.05), at = v => Math.min(100, 100 * v / stop) + '%';
        const meter = h('div', { class: 'chl-meter', id: 'chl-meter', role: 'img', 'aria-label': 'Cost ' + c + ' against a budget of ' + budget }), fill = h('i', { class: c > budget ? 'over' : '' }); fill.style.width = at(c); meter.appendChild(fill);
        for (const [v, lab] of [[L.stars[2], '★★★ ' + L.stars[2]], [L.stars[1], '★★ ' + L.stars[1]], [L.stars[0], '★ ' + L.stars[0]]]) { const t = h('div', { class: 'chl-tick' }, h('span', { text: lab })); t.style.left = at(v); meter.appendChild(t); }
        brief.appendChild(h('div', { class: 'stack', style: 'gap:4px' }, h('div', { class: 'row' }, h('span', { class: 'legend grow', text: 'Cost' }), h('span', { class: 'num', id: 'chl-cost', text: c + ' of ' + budget })), meter));
        brief.appendChild(h('div', { class: 'row' }, U.button({ id: 'btn-test', label: busy ? 'Testing…' : 'Test the design', icon: 'play', kind: 'primary', disabled: busy, onClick: test }),
          fails >= 2 ? U.button({ id: 'btn-solution', label: 'Show one design that works', icon: 'eye', onClick: () => { bench.pushUndo(); bench.W.mat.set(bench.baseMat); bench.W.bz.set(bench.baseBz); G.applyDesign(bench.W, L, bench.edit, L.solution); bench.changed = true; result = null; draw(); } }) : null));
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
  BL.addStyle('mh', `
    .syl-area-h.mh-area-h { grid-template-columns: 18px auto minmax(0, 1fr) auto; min-height: 62px; }
    .mh-area-t { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .mh-area-t b { font-family: var(--font-d); font-weight: 600; font-size: var(--t-l); letter-spacing: .01em; line-height: 1.2; }
    .mh-area-t .small { color: var(--ink-3); }
    .mh-area-n { font-size: var(--t-s); color: var(--ink-3); white-space: nowrap; }
    .mh-body { padding: 2px 16px 18px 46px; } .mh-body[hidden] { display: none; }
    @media (max-width: 767.98px) { .syl-area-h.mh-area-h { grid-template-columns: 18px auto minmax(0, 1fr); } .mh-area-n { display: none; } .mh-body { padding: 2px 12px 14px; } }
    .mh-group { scroll-margin-top: calc(var(--top-h, 53px) + 12px); }
    .mh-sec { display: flex; flex-direction: column; gap: 8px; }
    .mh-sec + .mh-sec { margin-top: var(--sp-4); }
    .mh-sec-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
    .mh-sec-h h3 { font-size: var(--t-l); } .mh-sec-h h3 a { display: inline-flex; align-items: center; min-height: 24px; color: var(--ink); text-decoration: none; } .mh-sec-h h3 a:hover { color: var(--accent); text-decoration: underline; }
    .mh-sec .ms-list { padding-top: 0; }
    .mh-sec .ms-card { background: none; border: 0; border-top: 1px solid var(--line); border-radius: 0; box-shadow: none; padding-inline: 0; }
    .mh-suggest { display: flex; flex-direction: column; gap: 6px; padding: var(--sp-4) 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
    .mh-suggest .row { align-items: center; gap: var(--sp-3) var(--sp-5); } .mh-suggest .btn { min-height: 44px; padding-inline: 28px; }
    .mh-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  `);
  BL.views.missions = {
    enter(root, arg) {
      const U = BL.ui, M = BL.missions, wrap = h('div', { class: 'wrap pg', id: 'missions-hub' });
      root.appendChild(wrap);
      const show = arg === 'todo' || arg === 'done' ? arg : 'all';
      const secs = BL.sections(null, true), secOf = id => secs.find(s => s.id === id);
      const shown = id => !!BL.views[id] && (BL.showAll() || BL.sections(null).some(s => s.id === id));
      const all = M ? M.list(null).filter(m => secOf(m.section) && (m.auto || shown(m.section))) : [];
      const sum = M ? M.summary(all) : { total: 0, done: 0, stars: 0, max: 0, three: 0 }, streak = BL.activity ? BL.activity.streak() : { current: 0, today: false };
      wrap.appendChild(BL.pg.head({ eyebrow: 'Assess', title: 'Missions', titleId: 'missions-title', leadId: 'missions-lead',
        lead: 'Short goals on the simulators, five to fifteen minutes each, with up to three stars. Start one and its simulator opens on the right set-up.' }));
      wrap.appendChild(U.tiles([U.tile({ id: 'mh-t-done', label: 'Missions done', value: sum.done + ' / ' + sum.total }), U.tile({ id: 'mh-t-stars', label: 'Stars', value: sum.stars + ' / ' + sum.max }),
        U.tile({ id: 'mh-t-three', label: 'Full marks', value: String(sum.three), sub: 'missions at three stars' }),
        U.tile({ id: 'mh-t-streak', label: 'Streak', value: streak.current, unit: streak.current === 1 ? 'day' : 'days', sub: streak.today ? 'active today' : streak.current ? 'do one thing today to keep it' : 'starts with anything you do today' })], { id: 'mh-tiles' }));
      wrap.lastChild.hidden = !(sum.done || sum.stars);       // the four figures are all zero until the first mission is finished
      const act = M && M.active() ? M.get(M.active()) : null;
      if (act) {
        const st = M.state(act.id), sec = secOf(act.section);
        wrap.appendChild(U.callout(st.result ? 'good' : 'note', h('div', { class: 'row' }, h('span', { class: 'grow' }, (st.result ? 'Finished: ' : 'Under way: ') + act.title + (sec ? ' (' + sec.title + ')' : '') + '. ' + (st.result ? missionLine(st) + (act.steps.length && U.missionStepsTaken ? ' ' + U.missionStepsTaken(act, st) + '.' : '') : act.steps.length ? st.steps.filter(Boolean).length + ' of ' + act.steps.length + ' steps done.' : '')),
          h('a', { class: 'btn small primary', id: 'mh-resume', href: '#' + act.section + (act.preset ? '-' + act.preset : '') }, U.icon('arrow-right', { size: 16 }), st.result ? 'See the result' : 'Resume')), { title: 'Your mission', id: 'mh-active' }));
      } else if (M && BL.syllabus && BL.syllabus.suggestMission) {
        const sug = BL.syllabus.suggestMission(BL.role()), sec = sug ? secOf(sug.section) : null;
        if (sug) wrap.appendChild(h('section', { class: 'mh-suggest', id: 'mh-suggested', 'aria-labelledby': 'mh-suggested-t' }, h('div', { class: 'wb-eyebrow legend', id: 'mh-suggested-t', text: 'A good one to start with' }),
          h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', { text: sug.title }), (sec ? ' (' + sec.title + '). ' : '. ') + (sug.goal || '')),
            U.button({ id: 'mh-suggest', label: 'Start', kind: 'primary', icon: 'play', onClick: () => M.start(sug.id) }))));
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
      // One area is open at first (the one with the mission under way or suggested, else the first with missions to do); the
      // trainee's own opening and closing is kept.
      const hubState = () => { const s = BL.store.get('missionsHub', null); return s && typeof s === 'object' && s.open && typeof s.open === 'object' ? s : { open: {} }; };
      const actG = act ? (secOf(act.section) || {}).group : null;
      const shownGroups = built.filter(b => b.ms.some(want));
      const sugG = !act && M && BL.syllabus && BL.syllabus.suggestMission ? ((secOf((BL.syllabus.suggestMission(BL.role()) || {}).section) || {}).group) : null;
      const first = shownGroups.find(b => actG && b.g[2].indexOf(actG) >= 0) || shownGroups.find(b => sugG && b.g[2].indexOf(sugG) >= 0) || shownGroups.find(b => b.ms.some(m => !M.state(m.id).done)) || shownGroups[0];
      const box = h('div', { class: 'syl-areas mh-groups', id: 'mh-groups' });
      for (const b of shownGroups) {
        const key = b.g[0], saved = hubState().open[key];
        let open = saved === undefined ? b === first : !!saved;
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
        box.appendChild(h('section', { class: 'syl-area mh-group', id: 'mh-sec-' + key, 'data-group': key }, head, body));
      }
      const any = shownGroups.length > 0;
      if (any) wrap.appendChild(box);
      if (!any) wrap.appendChild(U.callout('note', h('p', { id: 'mh-empty', text: show === 'done' ? 'No mission is finished yet. Start one from the list of all missions, or from the mission line on any simulator.' : show === 'todo' ? 'Every mission for your pathway is done. Try for three stars on the ones that have fewer.' : 'No missions are available for your pathway in this build.' })));
      if (BL.views.challenges) wrap.appendChild(h('p', { class: 'small muted' }, 'Want something longer? The design challenges are 24 problems built on the bench, each with a budget and three stars for the cheapest design that works. ', h('a', { href: '#challenges', id: 'mh-challenges', text: 'Open the challenges' })));
    }, leave() {},
  };
  const missionLine = st => (st.result ? (BL.ui && BL.ui.missionResult ? BL.ui.missionResult(st.result) : '') + ', ' + st.result.stars + ' of 3 stars.' : '');
})();
