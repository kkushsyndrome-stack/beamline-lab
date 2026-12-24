// Tests for the pathway (role) tailoring: chooser, top-bar chip, navigation, home, modules, tutorials, questions, curriculum map, search.   node tools/t_roles.mjs
import { boot } from './dom.mjs';
let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what); } else console.log('ok    ' + what); };

const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, S = BL.syllabus;
const $ = s => app.$(s), $$ = s => Array.from(app.$$(s));
const ids = sel => $$(sel).map(e => e.id);
const navGroups = () => $$('#nav [data-g]').map(a => a.getAttribute('data-g'));      // the sidebar: one group button per area
const subLinks = () => $$('#nav a[data-s]').map(a => a.getAttribute('data-s'));
const allSecs = BL.sections(null, true).filter(s => BL.views[s.id]);
const allMods = S.visible(true);
const e0 = app.errors.length;
// The DIMP and HP curricula written by others are put aside, so the "being written" states can be tested; they are put back before the end.
const stash = {}; for (const k of Object.keys(BL.CURRICULA)) if (/^(dimp|hp)_/.test(k)) { stash[k] = BL.CURRICULA[k]; delete BL.CURRICULA[k]; }

// ---- no role chosen ----
ok(BL.role() === null, 'no role is chosen at first');
app.visit('home');
ok(!!$('#role-chooser'), 'with no role chosen the home page shows the chooser');
ok(['romp', 'dimp', 'hp'].every(r => !!$('#role-pick-' + r)), 'the chooser offers ROMP, DIMP and Health physics');
ok(!!$('#role-all') && /everything/i.test(app.text('#role-all')), 'the chooser offers "Show me everything"');
ok(/ABR Therapeutic/.test(app.text('#role-pick-romp')) && /ABR Diagnostic/.test(app.text('#role-pick-dimp')) && /IAEA/.test(app.text('#role-pick-hp')) && /Health Physics/.test(app.text('#role-pick-hp')), 'each option names its frameworks');
ok(/changed any time|change it|change your pathway at any time/i.test(app.text('#role-chooser')), 'the chooser says the choice can be changed');
app.click('#home-expand'); const nAllCards = $$('.module').length;
ok(nAllCards === allMods.length, 'with no role every module is listed (' + nAllCards + ')');
ok(navGroups().length === new Set(allSecs.map(s => s.group)).size, 'the navigation shows every group with no role');
ok(!!$('#role-chip') && app.text('#role-chip') === 'All', 'the top bar chip reads "All" with no role');
ok(!!$('#top-progress'), 'the progress chip is still there');
app.visit('role');
ok(!!$('#role-chooser'), '#role opens the chooser');

// ---- choose each role ----
const secOk = r => allSecs.filter(s => BL.serves(s, r));
const expect = {};
for (const r of ['romp', 'dimp', 'hp']) {
  app.visit('role'); app.click('#role-pick-' + r);
  ok(BL.role() === r, r + ': the choice is applied');
  ok(BL.store.get('role') === r, r + ': the choice is kept in BL.store');
  ok(app.text('#role-chip') === (BL.ROLES.find(x => x[0] === r)[2]) && /^Home · /.test(app.document.title) && app.window.location.hash !== '#role', r + ': at once after the choice the chip names the pathway and the title names the page that shows (' + app.document.title + ', ' + app.window.location.hash + ')');
  app.visit('home');
  ok(!$('#role-chooser'), r + ': the chooser is gone once a role is chosen');
  ok(app.text('#role-chip') === (BL.ROLES.find(x => x[0] === r)[2]), r + ': the chip shows the pathway');
  const shown = BL.sections(null).filter(s => BL.views[s.id]);
  ok(shown.every(s => BL.serves(s, r)) && shown.length === secOk(r).length, r + ': navigation sections serve the role (' + shown.length + ' of ' + allSecs.length + ')');
  const groups = new Set(secOk(r).map(s => s.group));
  ok(navGroups().every(g => groups.has(g)) && navGroups().length === groups.size, r + ': navigation groups follow the role (' + navGroups().join(',') + ')');
  const mods = S.visible();
  ok(mods.length > 0 && mods.every(m => BL.serves(m, r)), r + ': the visible modules serve the role (' + mods.length + ' of ' + allMods.length + ')');
  const cards = ids('.module').filter(i => i.indexOf('mod-') === 0);
  ok(cards.length === 0 || new Set(cards).size === cards.length, r + ': module cards are unique');
  app.$$('.syl-area-h').forEach(b => { if (b.getAttribute('aria-expanded') !== 'true') b.click(); });
  expect[r] = { text: app.text('#home-lead'), mods: new Set(mods.map(m => m.id)), areas: ids('.syl-area-h'), welcome: !!$('#home-welcome'), first: app.text('#home-first-hour'), nCards: $$('.module').length };
  ok(expect[r].nCards === mods.length, r + ': home lists exactly the visible modules (' + expect[r].nCards + ')');
  ok(!!$('#home-start') && !!$('#home-first-hour') && !!$('#home-featured') && $$('.syl-feat-i').length >= 1, r + ': the home page has a Start button and featured simulators (' + $$('.syl-feat-i').length + ')');
  ok(/Pathway:/.test(app.text('#home-pathway-line')), r + ': the home page names the pathway');
}
ok(expect.romp.mods.size <= allMods.length && expect.romp.mods.has('linacqa') && expect.romp.mods.has('photons') && expect.romp.mods.has('protectionpractice'), 'ROMP serves its modules and the shared ones (' + expect.romp.mods.size + ' of ' + allMods.length + ')');
ok(expect.dimp.mods.size < allMods.length && expect.hp.mods.size < allMods.length && expect.dimp.mods.size > 8 && expect.hp.mods.size > 8, 'DIMP and HP serve a shared subset');
ok(expect.dimp.text !== expect.hp.text && expect.hp.text !== expect.romp.text && expect.dimp.text !== expect.romp.text, 'the hero sentence differs for each role');
ok(!expect.romp.welcome && expect.dimp.welcome && expect.hp.welcome, 'a welcome note appears for DIMP and HP only');
ok(expect.dimp.areas[0] === 'area-imaging' && expect.hp.areas[0] === 'area-protection', 'areas open in the order of the pathway (imaging first for DIMP, protection first for HP)');
ok(expect.dimp.mods.has('imagingfundamentals') && !expect.dimp.mods.has('linacqa') && !expect.hp.mods.has('imagingfundamentals') && expect.hp.mods.has('protectionpractice') && expect.hp.mods.has('radiationrisk'), 'module roles: imaging fundamentals in DIMP not HP; linac QA in neither; protection practice and radiation risk in HP');
ok(['ctsim', 'mri', 'nucmed', 'imagingfundamentals'].every(id => expect.dimp.mods.has(id)) && ['nucmed', 'linacshielding', 'roomshielding', 'regulation', 'incidents'].every(id => expect.hp.mods.has(id)), 'imaging modules serve DIMP; protection modules serve HP');
app.visit('role'); app.click('#role-pick-dimp'); app.visit('home');
ok(/being written/.test(app.text('#home-welcome')) && /module/.test(app.text('#home-welcome')), 'the DIMP welcome is honest that the syllabus is being written, and names shared modules');
ok($$('#home-welcome a').length >= 3, 'the welcome links to shared modules and tools');

// ---- a module page for another pathway ----
app.visit('module-linacqa');
ok(/Linac QA/.test(app.text('#mod-title')) && !!$('#mod-roles'), 'a module outside the pathway still opens, with a note');
app.visit('module-photons');
ok(/being written/.test(app.text('#mod-roles')), 'a shared module says the dedicated syllabus is being written');

// ---- tutorials ----
const tutIds = () => ids('.tut-item').filter(i => i.indexOf('tut-') === 0).map(i => i.slice(4));
const serving = r => BL.TUTORIALS.filter(t => S.tutorialServes(t, r)).map(t => t.id);
ok(S.tutorialRoles({ modules: ['ctsim'] }).indexOf('dimp') >= 0 && S.tutorialRoles({ modules: ['linacqa'] }).join() === 'romp' && S.tutorialRoles({ roles: ['hp'], modules: ['linacqa'] }).join() === 'hp', 'a tutorial serves its modules\' roles unless it names its own');
for (const r of ['romp', 'dimp', 'hp']) {
  BL.setRole(r, false); app.visit('tutorials');
  const got = tutIds(), want = serving(r);
  ok(got.length === want.length && want.every(i => got.indexOf(i) >= 0), r + ': the tutorial list shows the tutorials of its modules (' + got.length + ' of ' + BL.TUTORIALS.length + ')');
}
BL.setRole('hp', false); app.visit('tutorials');
ok(tutIds().indexOf('ctnoisedose') < 0 && tutIds().indexOf('shieldprimary') >= 0, 'HP: CT tutorials are hidden, shielding tutorials shown');
app.click('#tut-f-allroles');
ok(tutIds().length === BL.TUTORIALS.length, 'the tutorial list can show every pathway');
app.click('#tut-f-allroles');
BL.setRole('dimp', false); app.visit('tutorials');
ok(tutIds().indexOf('ctnoisedose') >= 0 && tutIds().indexOf('mlcdlgsweep') < 0, 'DIMP: CT tutorials shown, MLC tutorials hidden');

// ---- questions ----
app.visit('questions');
const topicBoxes = () => ids('input').filter(i => i && i.indexOf('topic-') === 0);
const dTopics = topicBoxes();
ok(dTopics.length > 0 && dTopics.indexOf('topic-xbeam') < 0 && dTopics.indexOf('topic-ctsim') >= 0, 'DIMP: the question topics are those of its modules (' + dTopics.length + ')');
ok(!!$('#quiz-allroles'), 'the question menu has a switch for other pathways');
app.click('#quiz-allroles');
ok(topicBoxes().length > dTopics.length && topicBoxes().indexOf('topic-xbeam') >= 0, 'the switch shows every topic (' + topicBoxes().length + ')');
app.click('#quiz-allroles');
BL.setRole('hp', false); app.visit('questions');
const hTopics = topicBoxes();
ok(hTopics.indexOf('topic-protectionpractice') >= 0 && hTopics.indexOf('topic-ctsim') < 0 && hTopics.length < topicBoxes().length + 1, 'HP: protection topics shown, CT hidden (' + hTopics.length + ')');
BL.setRole('romp', false); app.visit('questions');
ok(topicBoxes().indexOf('topic-xbeam') >= 0 && !$('#quiz-allroles') === false, 'ROMP: the radiotherapy topics are shown');

// ---- curriculum map ----
BL.setRole('romp', false); app.visit('map');
ok(!!$('#map-tab-teap') && !!$('#map-tab-abr') && !!$('#map-tab-aapm'), 'ROMP: the map shows TEAP, ABR and AAPM');
ok(BL.CURRICULA.teap.roles.join() === 'romp', 'the existing curricula carry roles: romp');
BL.setRole('dimp', false); app.visit('map');
ok(!$('#map-tab-teap') && !!$('#map-pending'), 'DIMP: no TEAP ROMP map; "being written" shown');
BL.CURRICULA.dimp = { title: 'ACPSEM TEAP DIMP test curriculum', version: 'test', roles: ['dimp'], areas: [{ id: 'D1', title: 'Imaging physics', topics: [{ id: 'D1.1', title: 'Radiography', los: [{ id: 'D1.1.1', text: 'Explain x-ray production.', ev: 'x' }, { id: 'D1.1.2', text: 'Describe image quality.', ev: 'x' }] }] }] };
BL.CURRICULA.hp = { title: 'HP syllabus test', version: 'test', roles: ['hp'], areas: [] };
BL.CURRICULA_PLAN.imagingfundamentals = Object.assign({}, BL.CURRICULA_PLAN.imagingfundamentals, { dimp: ['D1.1.1'] });
app.visit('map');
ok(!$('#map-pending') && !!$('#map-tab-dimp') && !$('#map-tab-teap') && !$('#map-tab-hp'), 'DIMP: a DIMP curriculum added later appears, the others do not');
ok($$('.map-lo').length === 2 && $$('.map-chip').length >= 1, 'the added curriculum is mapped through its plan (' + $$('.map-lo').length + ' items)');
BL.setRole('hp', false); app.visit('map-hp');
ok(!!$('#map-tab-hp') && /being written/.test(app.text('#map-tab-hp')) && !!$('#map-being-written') && !$('#map-tab-dimp'), 'HP: a curriculum with no items yet shows as being written');
BL.setRole(undefined, true); app.visit('map');
ok(!!$('#map-tab-teap') && !!$('#map-tab-dimp') && !!$('#map-tab-hp'), 'show everything: every curriculum is listed');
delete BL.CURRICULA.dimp; delete BL.CURRICULA.hp; delete BL.CURRICULA_PLAN.imagingfundamentals.dimp;

// ---- search ----
BL.setRole('dimp', false);
const r1 = BL.search.search('quality', { all: true });
const orderOk = r1.groups.every(g => { let seenOther = false; for (const it of g.items) { if (it.other) seenOther = true; else if (seenOther) return false; } return true; });
ok(r1.total > 0 && orderOk, 'search: items of the chosen pathway come before the others in every group (' + r1.total + ' results)');
const r2 = BL.search.search('linac', { all: true });
const mg = r2.groups.find(g => g.kind === 'lesson');
ok(!mg || mg.items.every((it, i, a) => i === 0 || !(!it.other && a[i - 1].other)), 'search: a module of another pathway never outranks one of the chosen pathway');
BL.setRole('romp', false);
const r3 = BL.search.search('linac', { all: true }), mg3 = r3.groups.find(g => g.kind === 'lesson');
ok(mg3 && mg3.items.length > 0 && !mg3.items[0].other, 'search: for ROMP the first module result serves ROMP');

// ---- the top-bar menu ----
BL.setRole('romp', false); app.visit('home');
ok($('#role-menu').hidden === true, 'the pathway menu starts closed');
app.click('#role-chip');
ok($('#role-menu').hidden === false && $('#role-chip').getAttribute('aria-expanded') === 'true', 'the chip opens the menu');
app.click('#role-opt-hp');
ok(BL.role() === 'hp' && app.text('#role-chip') === 'Health physics', 'the menu switches pathway');
app.click('#role-chip');
ok($('#role-showall').checked === false, 'show every section starts off');
app.click('#role-showall');
ok(BL.store.get('navAll') === true && BL.showAll() && BL.role() === 'hp', 'the toggle shows every section and keeps the pathway');
ok(BL.sections(null).length === BL.sections(null, true).length && navGroups().length === new Set(allSecs.map(s => s.group)).size, 'show everything restores the whole navigation');
ok(S.visible().length === allMods.length, 'show everything restores every module');
app.visit('home');
ok($$('.module').length === allMods.length, 'show everything restores every module on the home page');
app.click('#role-chip'); app.click('#role-showall');
ok(BL.showAll() === false && S.visible().length < allMods.length, 'the toggle turns tailoring back on');

// ---- progress chip follows the visible list ----
BL.setRole('dimp', false);
const pct = () => { const t = app.text('#top-progress'); return /^\s*Start\b/.test(t) ? 0 : parseInt(t, 10); };     // at 0 % the chip reads "Start"
BL.touchModule('imagingfundamentals', 'read');
const before = pct();
ok(before >= 0 && before <= 100, 'the progress chip reads a percentage (' + app.text('#top-progress') + ')');

// ---- "show me everything" on the chooser ----
BL.setRole(null, false); BL.store.set('roleSkip', false);
app.visit('home');
ok(!!$('#role-chooser'), 'clearing the role brings the chooser back');
app.click('#role-all');
ok(BL.role() === null && BL.showAll() === true && !$('#role-chooser'), '"Show me everything" keeps every section and closes the chooser');
ok($$('.module').length === allMods.length, '... and every module is listed');

// ---- persistence ----
BL.setRole('dimp', false); BL.store.flush();
const saved = JSON.parse(localStorage.getItem('beamline-lab-v1') || '{}');
ok(saved.role === 'dimp', 'the choice is written to local storage');

// ---- the real DIMP and HP curricula, when they exist ----
Object.assign(BL.CURRICULA, stash);
if (Object.keys(stash).length) {
  BL.setRole('dimp', false); app.visit('map');
  ok(!$('#map-pending') && BL.learn.curKeys(false).every(k => (BL.CURRICULA[k].roles || []).indexOf('dimp') >= 0) && $$('.map-lo').length > 0, 'DIMP: the written DIMP curricula appear in the map (' + BL.learn.curKeys(false).join(',') + ')');
  BL.setRole('hp', false); app.visit('map');
  ok(!$('#map-pending') && BL.learn.curKeys(false).every(k => (BL.CURRICULA[k].roles || []).indexOf('hp') >= 0), 'HP: the written HP curricula appear in the map');
  BL.setRole('romp', false); app.visit('map');
  ok(BL.learn.curKeys(false).join() === 'teap,abr,aapm', 'ROMP: the map still shows only the radiation oncology curricula');
}

// ---- study plan: due-soon panel and badge (only when BL.plan exists) ----
BL.setRole('romp', false); app.visit('home');
ok(!$('#home-due') && !$('#top-due'), 'no study plan: no due panel and no badge');
const iso = n => { const d = new Date(Date.now() + n * 86400000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
BL.plan = { dueSoon: () => [{ title: 'Late one', due: iso(-3), href: '#plan', kind: 'task', done: false }, { title: 'Soon one', due: iso(2), href: '#plan', kind: 'reading', done: false, bySupervisor: true }, { title: 'Finished', due: iso(1), done: true }] };
app.visit('home'); await app.sleep(10);
ok(!!$('#home-due') && /1 overdue/.test(app.text('#home-due-over')) && /1 in the next 7 days/.test(app.text('#home-due-soon')) && !/Finished/.test(app.text('#home-due')), 'the due panel lists overdue and upcoming items, not finished ones');
ok(/warn/.test($('#home-due').className) && !!$('#home-due-plan'), 'overdue items give a warning state and a link to the plan');
ok(!!$('#top-due') && app.text('#top-due') === '2 due', 'the top bar shows a count badge');
delete BL.plan; app.visit('home');
ok(!$('#home-due'), 'without BL.plan nothing is shown');

// ---- a pathway chosen for the first time opens the tour, but only while Home is still open
for (const leave of [true, false]) {
  if (BL.ui.tour.isOpen()) BL.ui.tour.end();
  BL.setRole(null, false); BL.store.set('roleSkip', false); BL.store.set('tourDone', false); app.visit('home'); $('#role-pick-romp').click(); app.pump(2);
  if (leave) app.visit('tank'); await app.sleep(700); app.pump(2);
  if (leave) ok(!BL.ui.tour.isOpen() && BL.route().name === 'tank', 'a lab opened right after choosing a pathway stays open: the tour does not lead back to Home');
  else ok(BL.ui.tour.isOpen(), 'a first choice of a pathway opens the tour when Home stays open');
}
if (BL.ui.tour.isOpen()) BL.ui.tour.end();

// ---- the tour of every pathway ends on a lab whose main button runs something
for (const [role, lab, label] of [['romp', 'tank', 'Run scan'], ['dimp', 'ct-water', 'Scan'], ['hp', 'hpfield-slab', 'Run Monte Carlo'], [null, 'tank', 'Run scan']]) {
  BL.setRole(role, !role); app.visit('home'); BL.ui.tour.start();
  const last = BL.ui.tour.steps().slice(-1)[0], say = x => (typeof x === 'function' ? x() : x), words = say(last.title) + ' ' + say(last.text), short = say(last.short); BL.ui.tour.end();
  ok(last.final && last.go === lab, (role || 'no pathway') + ': the tour ends on ' + lab + ' (' + last.go + ')');
  ok(words.split(/\s+/).length <= 25 && (role !== 'dimp' || (/Press Scan/.test(words) && /water cylinder/.test(words) && /mean CT number/.test(words) && /Press Scan/.test(short))), (role || 'no pathway') + ': its last card, in at most 25 words: ' + words);
  app.visit(last.go);
  if (lab === 'ct-water') await app.until(() => /^\d+ projections/.test(app.text('#ct-status')), 60000);
  const btn = $('#view .wb-toolbar .btn.primary'), state = () => app.text(lab === 'ct-water' ? '#ct-status' : lab === 'tank' ? '#tank-run' : '#hpf-sh-prog'), was = state(), name = btn.textContent.trim();
  btn.click(); app.pump(2); await app.sleep(20); const now = state();
  ok(name === label, (role || 'no pathway') + ': the main button is ' + label + ' (' + name + ')');
  ok(now !== was, (role || 'no pathway') + ': and pressing it starts a run ("' + was.slice(0, 50) + '" to "' + now.slice(0, 50) + '")');
  if (lab === 'ct-water') { const done = await app.until(() => /^\d+ projections/.test(app.text('#ct-status')), 60000), hu = app.text('#ct-tile-mean-value'); ok(done && Math.abs(parseFloat(hu.replace('\u2212', '-'))) < 5, 'dimp: the scan ends with the mean CT number of water near 0 HU (' + hu + ')'); }
}

// ---- Home: a lesson stands once in the trail, under Done when it is read to its end, else under Now
{
  BL.setRole('romp', false); BL.store.set('modules', {}); BL.store.set('visits', []); BL.store.set('lastRun', undefined);
  const stops = () => $$('#home-plan > li').map(li => [li.className, li.querySelector('.home-plan-i').getAttribute('href')]), times = id => $$('#home-today a').filter(a => a.getAttribute('href') === '#module-' + id).length;
  app.visit('home'); const first = stops().find(x => x[0] === 'now')[1].replace('#module-', '');
  app.visit('module-' + first); app.visit('home');
  ok(stops().some(x => x[0] === 'now' && x[1] === '#module-' + first) && times(first) === 1, 'home: a lesson opened and not finished stands only under Now  ' + JSON.stringify(stops()));
  BL.touchModule(first, 'read'); app.visit('home'); const after = stops(), now = after.find(x => x[0] === 'now');
  ok(after.some(x => x[0] === 'done' && x[1] === '#module-' + first) && times(first) === 1 && now && /^#module-/.test(now[1]) && now[1] !== '#module-' + first, 'home: once read it stands only under Done, and Now is the next lesson  ' + JSON.stringify(after));
  const all = {}; for (const m of S.visible()) all[m.id] = { opened: true, read: true, end: true, t: 1000 };
  all[first].t = 2000; BL.store.set('modules', all); app.visit('home');
  ok(times(first) === 1 && !stops().some(x => x[0] !== 'done' && /^#module-/.test(x[1] || '')), 'home: with every lesson read no lesson is offered again  ' + JSON.stringify(stops()));
  BL.store.set('modules', {});
}

// ---- the tutorials' cards
{
  app.visit('tutorials'); const cards = $$('.tut-item');
  const want = t => { const s = (t.steps || []).find(x => x && x.go && x.go[0]); return s ? BL.launcher.sectionOf(s.go[0]) || '' : ''; };
  const wrong = cards.filter(c => { const t = BL.TUTORIALS.find(x => 'tut-' + x.id === c.id), w = t && want(t), g = c.querySelector('[data-glyph]'); return !t || (w && (!g || g.getAttribute('data-glyph') !== w)); });
  ok(cards.length > 2 && wrong.length === 0, 'every tutorial card shows the glyph of the lab its first linked step opens (' + cards.length + ' cards)  ' + wrong.slice(0, 3).map(c => c.id).join());
}

ok(app.errors.length === e0 && app.consoleErrors.length === 0, 'no error was logged' + (app.consoleErrors.length ? ': ' + app.consoleErrors[0].slice(0, 200) : ''));
console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
