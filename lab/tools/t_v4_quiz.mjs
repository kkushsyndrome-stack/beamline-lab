// The question runner by keyboard, in a real browser (headless Edge or Chrome through tools/browser.mjs; Node built-ins only).
// Every step is a real key press; nothing is clicked except where the test says so.
//   1. a set of ten: Start gives the h1 "Question 1 of 10" the focus, says it and names the window; the options are one named radio
//      group with one Tab stop; the arrows choose, Enter goes to Check, Check marks in words, says the verdict and puts the focus on
//      Next, which is described by the explanation; Next gives the next h1 the focus; the focus is never on body; ten questions end
//      on the result's h1
//   2. letter and digit keys: only with the focus inside the question, never outside it, and never with single keys turned off
//   3. a worked problem and a written answer: the focus goes on to the self-mark and then to Next
//   4. a timed paper: h1 and focus at every step, blanks asked about once, Leave keeps it with its clock stopped, and so does leaving by
//      any other route; the way back returns to the same question, answers and time
//   5. layout: the column is 720 px and centred at 1920 x 1080; at 375 x 812 the bar takes the place of the bottom bar and an average
//      question fits above it; at 150 % text the page scrolls and the focused row is clear of the bar
//   6. the progress rule tells right, partly right and wrong apart by shape
//   7. no control that has just been pressed is natively disabled, and a locked "Got it" is reached by Tab and says why
//   8. a phone's bar holds the step that is wanted now in worked problems and written answers
//   9. a challenge shows its goals, the picture and "Test the design" in the first view at 1440 x 900 and 375 x 812
//   node tools/t_v4_quiz.mjs [--page <file or URL>]      about 60 s.  Expected last line: "ok: all N checks"
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, findBrowser } from './browser.mjs';

const LAB = join(dirname(fileURLToPath(import.meta.url)), '..');
const pi = process.argv.indexOf('--page'), PAGE = pi > 0 ? (/^https?:/.test(process.argv[pi + 1]) ? process.argv[pi + 1] : resolve(process.argv[pi + 1])) : join(LAB, 'beamline-lab.html');
if (!findBrowser()) { console.log('note: no Edge or Chrome found, so this test is skipped'); process.exit(0); }
let bad = 0, n = 0;
const ok = (cond, name, extra) => { n++; if (!cond) bad++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (!cond && extra !== undefined ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); };
const S = await launch({ width: 1440, height: 900 });
const J = e => S.eval('JSON.stringify(' + e + ')').then(x => (x === undefined ? null : JSON.parse(x)));
const KEYS = { Tab: ['Tab', 9], Enter: ['Enter', 13, '\r'], Space: ['Space', 32, ' '], ArrowDown: ['ArrowDown', 40], ArrowUp: ['ArrowUp', 38], End: ['End', 35], Home: ['Home', 36] };
async function key(k, shift) {
  const K = KEYS[k] || [/\d/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0), k], base = { key: k === 'Space' ? ' ' : k, code: K[0], windowsVirtualKeyCode: K[1], modifiers: shift ? 8 : 0 };
  await S.send('Input.dispatchKeyEvent', Object.assign({ type: K[2] ? 'keyDown' : 'rawKeyDown' }, K[2] ? { text: K[2], unmodifiedText: K[2] } : {}, base));
  await S.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
  await S.wait(40);
}
const at = () => S.eval("(() => { const a = document.activeElement; return !a || a === document.body ? 'body' : a.id || a.tagName; })()");
const HEAR = "(() => { const a = document.getElementById('announcer') || document.querySelector('.announcer'); window.__said = []; (window.__hear = new MutationObserver(ms => { for (const m of ms) for (const x of m.type === 'characterData' ? [m.target] : Array.from(m.addedNodes)) { const t = x.textContent.trim(); if (t) window.__said.push(t); } })).observe(a, { childList: true, characterData: true, subtree: true }); return true; })()";
const said = async re => { try { await S.waitFor('(window.__said || []).some(t => ' + re + '.test(t))', 2500); return true; } catch (e) { return false; } };
const size = (w, h) => S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
async function fresh(route, extra) {
  await S.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', 'dark'); " + (extra || '') + " BL.store.flush(); return true; })()");
  await S.open(PAGE, route); await S.wait(400); await S.eval(HEAR);
}
// press a control as a keyboard user does: the focus put on it, then Enter
const enter = async id => { await S.eval("document.getElementById('" + id + "').focus(); true"); await key('Enter'); await S.wait(60); };
const tabTo = async (id, max) => { for (let i = 0; i < (max || 12); i++) { if (await at() === id) return true; await key('Tab'); } return (await at()) === id; };
const RIGHT = "(() => { const s = document.getElementById('opt-stem').innerHTML, q = BL.quiz.lastItems.find(x => { const d = document.createElement('p'); d.innerHTML = x.q; return d.innerHTML === s; }); return [...document.querySelectorAll('.opt')].findIndex(e => +e.dataset.i === q.a); })()";

try {
  await size(1440, 900); await S.open(PAGE, 'home');
  // ---------------------------------------------------------------- 1 ten questions
  await fresh('questions');
  ok(await S.eval("document.querySelectorAll('.item a .btn, .item a button, .item button button').length") === 0, 'no control sits inside another in the cards of the hub');
  await enter('go-ten');
  let lost = 0;
  const seen = async () => { const a = await at(); if (a === 'body') lost++; return a; };
  ok(await seen() === 'quiz-count' && await S.eval("document.activeElement.tagName + '|' + document.activeElement.textContent") === 'H1|Question 1 of 10', 'Start: the focus is on the h1, "Question 1 of 10"', await at());
  ok(await said('/^Question 1 of 10/'), '... and it is said', await J('window.__said'));
  ok(/^Quick ten/.test(await S.eval('document.title')), 'the window is named after the set', await S.eval('document.title'));
  const grp = await J("(() => { const g = document.querySelector('.opts'), r = [...g.querySelectorAll('[role=radio]')], l = document.getElementById(g.getAttribute('aria-labelledby') || ''); return { groups: document.querySelectorAll('#view [role=radiogroup]').length, role: g.getAttribute('role'), named: !!l && l.classList.contains('q-stem') && l.textContent.length > 5, n: r.length, stops: r.filter(e => e.tabIndex === 0).length }; })()");
  ok(grp.groups === 1 && grp.role === 'radiogroup' && grp.named && grp.n >= 2 && grp.stops === 1, 'the options are one radio group named by the question, with one Tab stop', grp);
  await key('Tab'); for (let i = 0; i < 4 && !/^opt-/.test(await at()); i++) await key('Tab');
  ok(/^opt-\d$/.test(await seen()), 'Tab reaches the options', await at());
  await key('ArrowDown'); const pick = await at(); await key('Enter');
  ok(/^opt-\d$/.test(pick) && await seen() === 'quiz-check', 'the arrows choose an option and Enter goes to Check', [pick, await at()]);
  ok(await S.eval("document.querySelector('.opt[aria-checked=true] .opt-say').textContent.trim()") === 'Chosen', 'the chosen option says so in words');
  await S.eval('window.__said = []; true'); await key('Enter');
  ok(await seen() === 'quiz-next', 'Check: the focus is on Next', await at());
  const mk = await J("(() => { const say = [...document.querySelectorAll('.opt')].map(e => e.querySelector('.opt-say').textContent.trim()), x = document.getElementById('quiz-next').getAttribute('aria-describedby'), e = x && document.getElementById(x); return { say: say.filter(Boolean), about: e ? e.textContent.trim().length : 0, off: [...document.querySelectorAll('.opt')].every(o => o.getAttribute('aria-disabled') === 'true') }; })()");
  ok(mk.say.some(t => /[Cc]orrect/.test(t)) && mk.say.some(t => /^Your answer/.test(t)) && mk.off, 'each option says in words whether it was chosen and whether it is right', mk);
  ok(mk.about > 20, 'Next is described by the explanation', mk);
  ok(await said('/^(Correct|Not correct. The answer is [A-H])/'), 'the verdict is said', await J('window.__said'));
  let good = true;
  for (let q = 2; q <= 10; q++) {
    await key('Enter'); if (await seen() !== 'quiz-count' || await S.eval("document.getElementById('quiz-count').textContent") !== 'Question ' + q + ' of 10') { good = false; break; }
    if (q === 2) ok(await said('/^Question 2 of 10/'), 'Next: "Question 2 of 10" is said', await J('window.__said'));
    await tabTo('opt-0', 6) || await key('Tab'); await seen(); await key('Space'); await seen(); await key('Enter'); await seen(); await key('Enter'); if (await seen() !== 'quiz-next') { good = false; break; }
  }
  ok(good, 'every Next puts the focus on the next h1, through all ten', await at());
  await key('Enter');
  ok(await seen() === 'quiz-score' && await S.eval("document.activeElement.tagName") === 'H1' && /^\d+ of 10 right/.test(await S.eval("document.getElementById('quiz-score').textContent")), 'the tenth ends on the result, its h1 focused', await at());
  ok(lost === 0, 'the focus was never on body', lost);
  const marks = await J("[...document.querySelectorAll('#quiz-progress-rule i')].map(e => e.dataset.state)");
  ok(marks.length === 10 && marks.every(m => m === 'right' || m === 'wrong'), 'the rule over the result has a mark for each question', marks);
  // the shapes, in one row of three
  const shape = await J("(() => { const h = document.getElementById('quiz-progress-rule'), k = ['right', 'part', 'wrong']; return k.map(s => { const e = document.createElement('i'); e.dataset.state = s; h.appendChild(e); const c = getComputedStyle(e), r = c.backgroundImage === 'none' ? 'full' : (c.backgroundImage.match(/%/g) || []).join('') + c.backgroundImage.replace(/rgba?\\([^)]*\\)|color\\([^)]*\\)/g, 'c'); e.remove(); return r; }); })()");
  ok(new Set(shape).size === 3 && shape[0] === 'full', 'right, partly right and wrong have three different shapes', shape);

  // ---------------------------------------------------------------- 2 letters and digits
  await enter('quiz-again'); await enter('go-ten');
  await S.eval("(document.querySelector('#nav a') || document.querySelector('#top-menu')).focus(); true"); await key('b');
  ok(await S.eval("document.querySelectorAll('.opt[aria-checked=true]').length") === 0, 'a letter pressed outside the question answers nothing');
  await S.eval("if (document.querySelector('dialog[open]')) document.querySelector('dialog[open]').close(); document.getElementById('quiz-count').focus(); true"); await key('b');
  ok(await at() === 'opt-1' && await S.eval("document.getElementById('opt-1').getAttribute('aria-checked')") === 'true', 'inside it, B chooses the second option', await at());
  await key('1'); ok(await at() === 'opt-0', '... and 1 the first', await at());
  await S.eval("BL.ui.keys.single(false); true"); await key('b'); await key('2');
  ok(await S.eval("document.getElementById('opt-1').getAttribute('aria-checked')") !== 'true', 'with single keys off, letters and digits do nothing');
  await S.eval("BL.ui.keys.single(true); true");
  ok(!/document\.addEventListener\('key/.test((await import('node:fs')).readFileSync(join(LAB, 'src', 'quiz.js'), 'utf8')), 'quiz.js keeps no key listener on the document');
  // rapid fire: a letter answers at once; the streak and "Stay" are there
  await enter('quiz-quit'); await enter('go-rapid'); const r = await S.eval(RIGHT); await key('abcdefgh'[r]);
  ok(await at() === 'quiz-next' && await S.eval("!!document.getElementById('quiz-stay') && !!document.getElementById('quiz-streak')"), 'rapid fire: a letter answers at once, with Stay and the streak', await at());
  await enter('quiz-stay'); await S.wait(1900);
  ok(await S.eval("document.getElementById('quiz-count').textContent") === 'Question 1 of 20' && await at() === 'quiz-next', 'Stay keeps the question, with the focus on Next', await at());

  // ---------------------------------------------------------------- 3 worked and written
  await fresh('questions'); await enter('go-wp');
  ok(await at() === 'quiz-count', 'worked problems: the h1 has the focus');
  await enter('wp-all'); ok(await at() === 'wp-how', 'the whole solution: the focus goes on to "How did it go?"', await at());
  await enter('wp-not'); ok(await at() === 'quiz-next', 'the self-mark: the focus goes on to Next', await at());
  const used = "['wp-got', 'wp-part', 'wp-not', 'written-done'].map(i => document.getElementById(i)).filter(Boolean)";
  ok(await S.eval(used + ".length === 3 && " + used + ".every(b => !b.disabled && b.getAttribute('aria-disabled') === 'true')"), 'the three self-marks are used up by aria-disabled, never by the native attribute');
  await key('Enter'); ok(await at() === 'quiz-count' && /^Question 2 of 5/.test(await S.eval("document.getElementById('quiz-count').textContent")), 'Next: the next h1', await at());
  await enter('quiz-quit'); ok(await S.eval("document.activeElement.tagName") === 'H1', 'Leave: the hub’s h1 has the focus', await at());
  await enter('go-written'); ok(await at() === 'quiz-count', 'written answers: the h1 has the focus');
  await enter('written-mark'); ok(await S.eval("document.activeElement.tagName + document.activeElement.textContent") === 'H2Tick each point your answer made', 'the marking points: the focus goes on to their heading', await at());
  await enter('written-done'); ok(await at() === 'quiz-next', 'the mark recorded: the focus goes on to Next', await at());
  ok(await S.eval(used + ".length === 1 && " + used + ".every(b => !b.disabled && b.getAttribute('aria-disabled') === 'true')"), 'so is Record my mark');
  // a locked "Got it": reached by Tab, and pressing it says why it waits
  const lockId = await S.eval("(() => { const q = BL.quiz.search('mSv').concat(BL.quiz.search('Gy'), BL.quiz.search('cm')).find(q => q.kind === 'wp' && Array.isArray(q.num) && q.num.length); return q ? q.id : ''; })()");
  await fresh('questions'); await S.eval("BL.quiz.open('" + lockId + "'); true"); await enter('wp-all'); await tabTo('wp-got', 3); await S.eval('window.__said = []; true');
  const lk = await at(); await key('Enter'); ok(lk === 'wp-got' && await at() === 'wp-got' && await S.eval("document.getElementById('wp-got').getAttribute('aria-disabled')") === 'true' && await said('/^Check your numbers above/'), 'a locked Got it is reached by Tab and says why it waits', [lockId, lk, await J('window.__said')]);

  // ---------------------------------------------------------------- 4 a timed paper
  await fresh('questions'); await S.eval("document.getElementById('quiz-paper-2').open = true; true"); await enter('go-paper-abr1');
  ok(await at() === 'quiz-count' && /^ABR Part 1-style block/.test(await S.eval('document.title')), 'a timed block: the h1 has the focus and the window is named', await at());
  await key('c'); await enter('paper-next'); ok(await at() === 'quiz-count' && await S.eval("document.getElementById('quiz-count').textContent.startsWith('Question 2 of')"), 'Next: the next h1', await at());
  await enter('paper-prev'); ok(await at() === 'quiz-count' && await S.eval("document.getElementById('opt-2').getAttribute('aria-checked')") === 'true', 'Previous: the answer is kept', await at());
  await S.eval('window.__said = []; true'); await enter('paper-hand');
  ok(await at() === 'paper-hand' && await said('/not answered. Press Hand in again/') && /not answered/.test(await S.eval("document.getElementById('paper-note').textContent")), 'handing in with blanks asks once, on the page and aloud', await J('window.__said'));
  const t0 = await S.eval("document.getElementById('paper-clock').textContent");
  await S.eval("BL.go('about'); true"); await S.wait(1600); await S.eval("BL.go('questions'); true"); await S.wait(500);
  ok(await S.eval("!!document.getElementById('go-resume')"), 'leaving by another route keeps the paper and offers the way back');
  await enter('go-resume'); const t1 = await S.eval("document.getElementById('paper-clock').textContent"), sec = t => t.split(':').reduce((a, b) => 60 * a + +b, 0);
  ok(await at() === 'quiz-count' && await S.eval("document.getElementById('opt-2').getAttribute('aria-checked')") === 'true' && sec(t0) - sec(t1) <= 1, 'the way back: same question, same answer, the clock was stopped', [t0, t1]);
  await enter('quiz-quit'); ok(await S.eval("!!document.getElementById('go-resume')"), 'Leave keeps it as well'); await enter('go-resume-drop'); ok(!(await S.eval("!!document.getElementById('go-resume')")), 'Drop it drops it');
  await S.eval("document.getElementById('quiz-paper-1').open = true; true"); await enter('go-paper-acpsem'); await enter('paper-hand');
  ok(await S.eval("document.activeElement.tagName + document.activeElement.textContent") === 'H1Mark your own paper', 'a written paper handed in: the focus is on the marking page’s h1', await at());
  await enter('exam-finish'); ok(await at() === 'exam-score', 'its result: the h1 has the focus', await at());

  // ---------------------------------------------------------------- 5 layout
  await size(1920, 1080); await fresh('questions'); await enter('go-ten');
  const col = await J("(() => { const a = document.getElementById('quiz').getBoundingClientRect(), m = document.getElementById('view').getBoundingClientRect(); return { w: a.width, off: Math.abs((a.left + a.right) / 2 - (m.left + m.right) / 2) }; })()");
  ok(Math.abs(col.w - 720) < 1 && col.off < 9, '1920 x 1080: the column is 720 px wide and centred', col);
  await size(375, 812); await fresh('questions'); await enter('go-ten');
  // an average question: the nearest to the bank's median length among the ten is made the page's own
  const fit = await J("(() => { const len = q => q.q.replace(/<[^>]+>/g, '').length + q.o.join('').replace(/<[^>]+>/g, '').length, all = BL.quiz.lastItems.map(len).sort((a, b) => a - b); const L = BL.quiz.search('dose').filter(q => !q.kind).sort((a, b) => len(a) - len(b)), mid = L[L.length >> 1]; BL.quiz.open(mid.id); const o = [...document.querySelectorAll('.opt')].pop().getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(), s = document.getElementById('opt-stem').getBoundingClientRect(), t = document.getElementById('tabbar'); return { chars: len(mid), stem: s.top, last: o.bottom, bar: b.top, barH: b.height, foot: innerHeight - b.bottom, tab: !!t && getComputedStyle(t).display !== 'none', id: mid.id, rows: [...document.querySelectorAll('.opt')].map(e => e.getBoundingClientRect().height) }; })()");
  ok(!fit.tab && fit.barH >= 56 && Math.abs(fit.foot) < 1, '375 x 812: the bar is at the bottom, in place of the bottom bar', fit);
  ok(fit.stem >= 48 && fit.last <= fit.bar, '375 x 812: the stem and the options of a question of median length fit above the bar', fit);
  ok(fit.rows.every(x => x >= 48), 'every option is at least 48 px high', fit.rows);
  await S.eval("document.documentElement.setAttribute('data-text', '150'); dispatchEvent(new Event('resize')); true"); await S.wait(300);
  const big = await J("(() => { const o = [...document.querySelectorAll('.opt')], out = []; for (const e of o) { e.focus(); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(); out.push(r.bottom <= b.top + 1 && r.top >= 0 && e.scrollHeight <= e.clientHeight + 1); } return { out, wide: document.documentElement.scrollWidth - innerWidth, scrolls: document.documentElement.scrollHeight > innerHeight }; })()");
  ok(big.out.every(Boolean) && big.wide <= 0 && big.scrolls, '150 % text: the rows grow, the page scrolls and no row is under the bar', big);
  await S.eval("document.documentElement.removeAttribute('data-text'); true");
  // the bar of a phone holds what is wanted now
  const bar = "(() => { const v = i => { const e = document.getElementById(i); return !!e && e.getClientRects().length > 0; }, a = document.getElementById('quiz-act'); return { act: v('quiz-act') ? a.textContent.trim() : '', next: v('quiz-next'), twin: ['wp-next', 'written-mark', 'written-done'].some(v) }; })()";
  await fresh('questions'); await enter('go-wp'); const b1 = await J(bar); await enter('quiz-act'); const b2 = await J(bar), a2 = await at(); await enter('wp-all'); const b3 = await J(bar); await enter('quiz-act'); const a3 = await at(), see = await S.eval("(() => { const r = document.getElementById('wp-not').getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(); return r.top > 48 && r.bottom <= b.top; })()"); await enter('wp-part'); const b4 = await J(bar);
  ok(/^Show step 1 of/.test(b1.act) && !b1.next && !b1.twin && (/^Show step 2 of/.test(b2.act) ? a2 === 'quiz-act' : b2.act === 'Mark it') && b3.act === 'Mark it' && a3 === 'wp-how' && see && !b4.act && b4.next && await at() === 'quiz-next', '375 x 812, worked problem: the bar shows a step, then "Mark it" brings the self-mark into view, then Next', [b1, b2, a2, b3, a3, see, b4, await at()]);
  await enter('quiz-quit'); await enter('go-written'); const w1 = await J(bar); await enter('quiz-act'); const w2 = await J(bar); await enter('quiz-act'); const w3 = await J(bar);
  ok(w1.act === 'Show the marking points' && w2.act === 'Record my mark' && !w2.twin && !w3.act && w3.next && await at() === 'quiz-next', '375 x 812, written answer: the bar shows the points, records the mark, then Next', [w1, w2, w3, await at()]);
  // a challenge: what decides it is in the first view
  for (const [w, hh] of [[1440, 900], [375, 812]]) for (const r of ['challenge', 'challenge-' + await S.eval("BL.G.LEVELS.slice().sort((a, b) => b.goals.length - a.goals.length)[0].id")]) {
    await size(w, hh); await S.open(PAGE, r); await S.wait(700);
    const c = await J("(() => { const q = s => document.querySelector(s).getBoundingClientRect(), t = document.getElementById('tabbar'), end = t && t.getClientRects().length ? t.getBoundingClientRect().top : innerHeight, b = q('#btn-test'), g = [...document.querySelectorAll('#chl-ask .chl-goal')].pop().getBoundingClientRect(), p = q('#bench-canvas'); return { end, test: [b.top, b.bottom], goal: g.bottom, pic: [p.top, p.bottom], wide: document.documentElement.scrollWidth - innerWidth }; })()");
    ok(c.test[0] >= 48 && c.test[1] <= c.end && c.goal <= c.end && Math.min(c.pic[1], c.end) - c.pic[0] >= 200 && c.wide <= 0, r + ' at ' + w + ' x ' + hh + ': the goals, Test the design and the picture are in the first view', c);
  }
  await size(375, 812); await fresh('questions'); await enter('go-ten'); await size(320, 640); await S.wait(200); await S.eval("document.querySelector('.opt').focus(); true"); const low = [];
  for (const k of 'dcba') { await key(k); await S.wait(60); low.push(await J("(() => { const e = document.activeElement, r = e.getBoundingClientRect(), b = document.getElementById('quiz-bar').getBoundingClientRect(); return { id: e.id, clear: r.bottom <= b.top + 1 && r.top >= 0 }; })()")); }
  ok(low.every((x, j) => x.id === 'opt-' + (3 - j) && x.clear), '320 x 640: an option chosen by its letter stands clear of the bar', low);
  ok(S.errors().length === 0, 'no console errors', S.errors().slice(0, 3));
} catch (e) { bad++; console.log('FAIL the walk stopped: ' + e.message.slice(0, 400)); }
finally { await S.close(); }
console.log(bad ? 'FAILED ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
