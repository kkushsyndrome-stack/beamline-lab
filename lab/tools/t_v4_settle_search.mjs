// Wave S, package s-search: every question the palette lists opens.
//   node tools/t_v4_settle_search.mjs [--page <built page>]      (about 20 s; the real-browser part is skipped with a note without Edge or Chrome)
// The palette lists a question from any topic, and its row goes to #questions-<id>. That route used to press "Try" on a hit of the quiz
// box, and the quiz box searches only the topics ticked (and only those the pathway serves), so for any other topic it found nothing and
// the trainee was left on the trainer's menu. The route now ticks the question's own topic for that one search (nothing is saved), so
// the question that was chosen is the one shown.
//   1. the stand-in (tools/dom.mjs): with ONE topic ticked, five questions from five other topics each open as a one-question session
//      that shows the question's own stem; the same with every topic unticked; with the pathway hiding the question's topic; the ticked
//      topics, the pathway and the saved choices are the same after as before (nothing the trainee set is changed); a question that is
//      in a ticked topic still opens; every question of the bank that the trainer can show opens, whatever is ticked; a question id the
//      bank has not got still opens the menu; and no console error.
//   2. a real browser (the built page): the same from the palette itself (type the stem, choose the row), with one topic ticked, at
//      1440 x 900 and 375 x 812; the opened question is on the page and the palette is closed.
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const argv = process.argv.slice(2), pageArg = argv.indexOf('--page') >= 0 ? argv[argv.indexOf('--page') + 1] : '';
const page = pageArg || join(lab, 'beamline-lab.html');
const shotDir = argv.indexOf('--shots') >= 0 ? argv[argv.indexOf('--shots') + 1] : '';

// the words of a stem as the trainer's own search sees them: tags become spaces, runs of white space become one space
const flat = s => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const squash = s => flat(s).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[^A-Za-z0-9]/g, '');

// ------------------------------------------------------------------ the real browser first (dom.mjs replaces globals it needs)
let realBrowser = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) realBrowser = b; } catch (e) { /* no browser module */ }
if (!realBrowser || (!pageArg && !existsSync(page))) console.log('note: no Edge or Chrome (or no built page), so the checks in a real browser are skipped');
else {
  const s = await realBrowser.launch({ width: 1440, height: 900, dpr: 1 });
  const size = async (w, h) => { await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }); await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await s.wait(250); };
  const J = JSON.stringify;
  const SET = "BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true);";
  try {
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await size(w, h);
      await s.open(page, 'home'); await s.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0 && !document.getElementById('boot')", 30000); await s.wait(300);
      await s.eval(SET);
      // one topic ticked: every other topic is off
      const pick = JSON.parse(await s.eval(`(() => { const Q = BL.quiz, ix = Q.index(), topics = Array.from(ix.byTopic.keys()); const keep = topics[0]; BL.store.set('quizOff', topics.filter(t => t !== keep)); const out = [];
        for (const t of topics.slice(1)) { if (out.length >= 5) break; const q = ix.byTopic.get(t).find(x => Q.kindOf(x) === 'mcq' && x.q.replace(/<[^>]*>/g, '').length > 50); if (q) out.push({ id: q.id, t: q.t, stem: q.q.replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' ').trim() }); } return JSON.stringify({ keep: keep, qs: out }); })()`));
      const lost = [];
      for (const x of pick.qs) {
        await s.eval("BL.go('home')"); await s.wait(250);
        await s.eval("BL.ui.palette.open()"); await s.wait(250);
        await s.eval(`(() => { const i = document.querySelector('dialog[open] input'); i.focus(); i.value = ${J(x.stem.slice(0, 90))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await s.wait(600);
        const at = await s.eval(`Array.from(document.querySelectorAll('dialog[open] [role=option]')).findIndex(e => e.getAttribute('data-route') === 'questions-${x.id}')`);
        if (at < 0) { lost.push(x.id + ' not listed'); await s.eval("BL.ui.palette.close()"); continue; }
        await s.eval(`BL.ui.palette.state.active = ${at}; document.getElementById('cmdk-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`); await s.wait(700);
        const r = JSON.parse(await s.eval(`(() => { const t = document.getElementById('view').textContent.replace(/[^A-Za-z0-9]/g, ''); return JSON.stringify({ one: /Question1of1/.test(t), has: t.indexOf(${J(squash(x.stem).slice(0, 40))}) >= 0, pal: !!document.querySelector('dialog[open]'), hash: location.hash }); })()`));
        if (!r.one || !r.has || r.pal) lost.push(x.id + ' (' + x.t + ') ' + J(r));
        if (shotDir && x === pick.qs[0]) await s.screenshot(join(shotDir, 'palette_question_opened_' + w + 'x' + h + '.png'));
      }
      ok(pick.qs.length === 5 && lost.length === 0, 'real browser ' + w + ' x ' + h + ': with one topic (' + pick.keep + ') ticked, five questions chosen in the palette from other topics each open as that question', lost.join(' ; '));
      if (shotDir) {
        await s.eval("BL.go('home')"); await s.wait(250); await s.eval("BL.ui.palette.open()"); await s.wait(250);
        await s.eval(`(() => { const i = document.querySelector('dialog[open] input'); i.focus(); i.value = ${J('? ' + pick.qs[1].stem.slice(0, 60))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await s.wait(700);
        await s.screenshot(join(shotDir, 'palette_question_results_' + w + 'x' + h + '.png'));
        await s.eval("BL.ui.palette.close()");
      }
    }
    ok(s.errors().length === 0, 'real browser: no console errors', J(s.errors().slice(0, 3)));
  } finally { await s.close(); }
}

// ------------------------------------------------------------------ the stand-in
const { boot } = await import('./dom.mjs');
const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + e.error.message)); process.exit(1); }
const BL = app.BL, Q = BL.quiz, doc = app.document;
const ix = Q.index(), topics = Array.from(ix.byTopic.keys());
const fresh = () => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); };
const view = () => (app.$('#view') || {}).textContent || '';
const stemOf = q => squash(q.q);
// what the page shows after the route of a question is followed
const open = async id => { app.visit('questions-' + id); await app.sleep(60); const t = view().replace(/[^A-Za-z0-9]/g, ''); const q = ix.byId.get(id); return { one: /Question1of1/.test(t), has: !!q && t.indexOf(stemOf(q).slice(0, 40)) >= 0, menu: !!app.$('#go-ten'), hash: app.window.location.hash }; };
const saved = () => JSON.stringify(['quizOff', 'quizTopics', 'quizAllRoles', 'role', 'navAll', 'quizOpts'].map(k => BL.store.get(k, null)));
// questions from several topics: the first plain multiple-choice item of a topic, whose stem is long enough to be its own
const mcq = t => ix.byTopic.get(t).find(q => Q.kindOf(q) === 'mcq' && flat(q.q).length > 50);

// ---- one topic ticked: five questions from five other topics
{
  fresh();
  const keep = topics[0], others = topics.slice(1).filter(t => mcq(t)), chosen = [others[0], others[Math.floor(others.length / 4)], others[Math.floor(others.length / 2)], others[Math.floor(others.length * 3 / 4)], others[others.length - 1]];
  BL.store.set('quizOff', topics.filter(t => t !== keep));
  const before = saved(), lost = [];
  for (const t of chosen) { const q = mcq(t), r = await open(q.id); if (!r.one || !r.has || r.menu) lost.push(q.id + ' (' + t + ') ' + JSON.stringify(r)); }
  ok(new Set(chosen).size === 5 && lost.length === 0, 'with only "' + keep + '" ticked, a question from each of five other topics (' + chosen.join(', ') + ') opens as a one-question session on that question', lost.join(' ; '));
  ok(saved() === before, 'the ticked topics and every saved choice are the same after (nothing was saved by the search)');
  // leaving the session returns to the menu with the trainee's own choices
  if (app.$('#quiz-quit')) app.click('#quiz-quit'); await app.sleep(30);
  ok(!!app.$('#go-ten') && !!app.$('#topic-' + keep) && app.$('#topic-' + keep).checked && !app.$('#topic-' + chosen[0]).checked, 'after the question, the menu still has only "' + keep + '" ticked');
}
// ---- every topic unticked
{
  fresh(); BL.store.set('quizOff', topics.slice());
  const lost = [];
  for (const t of [topics[3], topics[20], topics[40]]) { const q = mcq(t); if (!q) continue; const r = await open(q.id); if (!r.one || !r.has) lost.push(q.id + ' ' + JSON.stringify(r)); }
  ok(lost.length === 0, 'with no topic ticked, a listed question still opens', lost.join(' ; '));
}
// ---- a worked problem and a written question open too
{
  fresh(); BL.store.set('quizOff', topics.filter(t => t !== topics[0]));
  const lost = [];
  for (const k of ['wp', 'sa']) { const q = ix[k].find(x => x.t !== topics[0] && flat(x.q).length > 50); if (!q) { lost.push(k + ' none'); continue; } const r = await open(q.id); if (!r.has || r.menu) lost.push(q.id + ' ' + JSON.stringify(r)); }
  ok(lost.length === 0, 'with one topic ticked, a worked problem and a written question from other topics open', lost.join(' ; '));
}
// ---- the pathway hides the question's topic
{
  fresh(); BL.setRole('romp', false);
  const hidden = topics.filter(t => BL.syllabus && BL.syllabus.topicServes && !BL.syllabus.topicServes(t) && mcq(t));
  const before = saved(), lost = [];
  for (const t of hidden.slice(0, 5)) { const q = mcq(t), r = await open(q.id); if (!r.one || !r.has || r.menu) lost.push(q.id + ' (' + t + ') ' + JSON.stringify(r)); }
  ok(hidden.length >= 5 && lost.length === 0, 'a question whose topic the chosen pathway leaves out opens (' + hidden.length + ' such topics; tried ' + Math.min(5, hidden.length) + ')', lost.join(' ; '));
  ok(saved() === before, 'the pathway and the saved choices are the same after');
}
// ---- the old save (quizTopics, no quizOff) is read the same way
{
  fresh(); BL.store.set('quizTopics', [topics[0], topics[1]]);
  const t = topics.find(x => x !== topics[0] && x !== topics[1] && mcq(x)), q = mcq(t), before = saved(), r = await open(q.id);
  ok(r.one && r.has && saved() === before, 'with an older save that lists the ticked topics, a question from an unlisted topic opens and the save is untouched', JSON.stringify(r));
}
// ---- a question in a ticked topic still opens, and so does every other the trainer can show
{
  fresh();
  const q = mcq(topics[0]), r = await open(q.id);
  ok(r.one && r.has, 'a question in a ticked topic opens as before', JSON.stringify(r));
  fresh(); BL.store.set('quizOff', topics.filter(t => t !== topics[0]));
  const lost = []; let tried = 0;
  for (let i = 0; i < ix.all.length; i += 7) { const x = ix.all[i]; tried++; const rr = await open(x.id); if (!rr.has || rr.menu || !/Question1of1/.test(view().replace(/[^A-Za-z0-9]/g, '')) && !rr.one) lost.push(x.id); if (lost.length > 8) break; }
  ok(tried > 250 && lost.length === 0, 'with one topic ticked, every seventh question of the bank (' + tried + ' of ' + ix.all.length + ') opens as itself', lost.join(' '));
}
// ---- an id the bank has not got, and a topic: the older routes keep working
{
  fresh(); BL.store.set('quizOff', topics.filter(t => t !== topics[0]));
  app.visit('questions-zzz-not-a-question'); await app.sleep(40);
  ok(!!app.$('#go-ten') || !!app.$('#quiz-next'), 'an id the bank has not got opens the trainer, not a blank page');
  app.visit('questions-' + topics[5]); await app.sleep(40);
  ok(/Question 1 of /.test(view()), 'a topic route still starts that topic');
  BL.go('questions-ten'); await app.sleep(40);
  ok(/Question 1 of 10|Quick ten/.test(view()) || !!app.$('#quiz-count'), 'a practice mode still starts');
}
ok(app.errors.length === 0, 'no errors while loading', JSON.stringify(app.errors.slice(0, 2).map(e => e.error && e.error.message)));
{
  ok(app.consoleErrors.length === 0, 'no console errors during the checks', JSON.stringify(app.consoleErrors.slice(0, 2)));
}

if (bad) { console.log('FAILED: ' + bad + ' of ' + n + ' checks'); process.exit(1); }
console.log('ok: all ' + n + ' checks');
