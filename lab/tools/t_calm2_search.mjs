// Calm interface, stage 2: the one search (the Ctrl+K palette over src/mods/search.js and the index that build.mjs embeds).   node tools/t_calm2_search.mjs
// Run `node build.mjs` first: the last part reads the built page.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { boot, bootPage, makeEvent } from './dom.mjs';
let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what); } else console.log('ok    ' + what); };
const KIND_KEYS = ['section', 'setup', 'tutorial', 'lesson', 'text', 'question'];

const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + e.error.message)); process.exit(1); }
const BL = app.BL, S = BL.search, U = BL.ui, doc = app.document;
const key = (sel, k, init) => app.fire(sel, 'keydown', Object.assign({ key: k }, init));
const rows = () => Array.from(U.palette.state.list.querySelectorAll('[role="option"]'));

// ---- the engine
{
  const r = S.search('gamma index', { per: 6 });
  ok(r.groups[0].kind === 'section' && r.groups[0].items[0].route === 'qa', '"gamma index" finds its section first: ' + r.groups[0].items.map(i => i.route).join(', '));
  ok(r.groups.map(g => KIND_KEYS.indexOf(g.kind)).every((x, i, a) => i === 0 || a[i - 1] < x), 'groups come in the order sections, set-ups, tutorials, lessons, lesson text, questions: ' + r.groups.map(g => g.kind).join(', '));
  ok(r.groups.some(g => g.kind === 'text') && r.groups.some(g => g.kind === 'question') && r.groups.some(g => g.kind === 'tutorial'), 'the same words also reach lesson text, question stems and tutorials');
  const r2 = S.search('gamma analysis', { per: 6 });
  ok(r2.groups[0].kind === 'section' && r2.groups[0].items.some(i => i.route === 'mlc') && r2.groups[0].items.some(i => i.route === 'qa'), '"gamma analysis" finds the QA and MLC sections');
  const w = S.search('water tank', { per: 3 });
  ok(w.groups[0].kind === 'section' && w.groups[0].items[0].route === 'tank' && w.groups[1].kind === 'setup', 'sections rank before set-ups, and the section named "Water tank" is first');
  const tt = S.search('water tank', { per: 3 }).groups.filter(g => g.kind === 'tutorial' || g.kind === 'lesson' || g.kind === 'text');
  ok(tt.length >= 2 && tt.every(g => g.items.length <= 3), 'results are capped for each kind');
}
// the micro sign of a keyboard and the Greek letter mu are one letter, typed or searched
{
  const mic = String.fromCharCode(0xb5), mu = String.fromCharCode(0x3bc), sig = q => JSON.stringify(S.search(q, { all: true }).groups.map(g => [g.kind, g.items.map(i => i.route)]));
  for (const u of ['Sv', 'm', 'Gy']) ok(S.search(mic + u).total > 0 && sig(mic + u) === sig(mu + u), 'the two signs find the same for the unit ' + mu + u + ' (' + S.search(mic + u).total + ' and ' + S.search(mu + u).total + ')');
  ok(JSON.parse(S.exportIndex()).w.indexOf(mic) < 0, 'the index that the build stores holds the Greek letter only');
}
// a word that only one lesson section holds, found as lesson text with a snippet that shows it
{
  const seen = new Map(), titles = new Set();
  for (const m of BL.MODULES) { for (const t of String(m.title).toLowerCase().match(/[a-z]+/g) || []) titles.add(t); for (const s of m.lesson || []) { const b = Array.isArray(s) ? s[1] : s; for (const t of String(b).replace(/<[^>]*>/g, ' ').toLowerCase().match(/[a-z]{9,14}/g) || []) { const e = seen.get(t) || new Set(); e.add(m.id); seen.set(t, e); } } }
  const stems = BL.BANK.map(q => String(q.q).toLowerCase()).join(' ');
  let word = '', mod = '';
  for (const [t, ms] of seen) if (ms.size === 1 && !titles.has(t) && stems.indexOf(t) < 0 && !JSON.stringify(BL.TUTORIALS).toLowerCase().includes(t)) { word = t; mod = Array.from(ms)[0]; break; }
  const r = S.search(word, { per: 5 });
  const g = r.groups.find(x => x.kind === 'text');
  ok(!!word && r.groups.length === 1 && !!g && g.items[0].route === 'module-' + mod && !!g.items[0].snippet && g.items[0].snippet[1] === word, 'a word only a lesson holds ("' + word + '") finds that lesson, with the word marked in the snippet');
  const ph = S.search(word + ' zzqqxx');
  ok(ph.total === 0, 'every word must match: an extra unknown word finds nothing');
}
// a question stem
{
  const q = BL.BANK.find(x => /^The gamma index combines which two quantities/.test(x.q)) || BL.BANK[0];
  const words = String(q.q).replace(/<[^>]*>/g, ' ').split(/\s+/).slice(0, 6).join(' ');
  const r = S.search(words, { per: 5 }), g = r.groups.find(x => x.kind === 'question');
  ok(!!g && g.items.some(i => i.title.indexOf(String(q.q).slice(0, 30)) === 0 && /^questions/.test(i.route)), 'a question stem is found by its opening words ("' + words + '")');
}
// one typing error, on words of five letters or more
{
  const r = S.search('scatering');
  ok(r.total > 0 && r.corrected.length === 1 && r.corrected[0][1] === 'scattering', 'one typing error is tolerated: "scatering" finds "scattering"');
  const r2 = S.search('ionisaton chamber');
  ok(r2.total > 0 && r2.groups[0].items[0].route === 'chamber', 'a swapped or missing letter still finds the section: "ionisaton chamber" gives ' + (r2.groups[0] && r2.groups[0].items[0].route));
  const r3 = S.search('tnk'), r3b = S.search('qxzv');
  ok(r3.total === 0 && r3.corrected.length === 0 && r3b.total === 0 && r3b.corrected.length === 0, 'no tolerance for words under four letters, and none for a four-letter word no title or keyword is near: "tnk", "qxzv" find nothing');
  const r4 = S.search('scattering'), r5 = S.search('scatering');
  ok(r4.corrected.length === 0 && r4.total >= 1, 'a correct word is not "corrected"');
  // four letters: one edit, against title and keyword words that start with the same letter
  const g1 = S.search('gama index', { per: 6 });
  ok(g1.corrected.length === 1 && g1.corrected[0][1] === 'gamma' && g1.groups[0].kind === 'section' && g1.groups[0].items[0].route === 'qa', '"gama index" finds the QA section first, allowing "gamma": ' + g1.groups.map(g => g.kind).join(', ') + ' / ' + (g1.groups[0] && g1.groups[0].items.map(i => i.route).join(', ')));
  const g2 = S.search('dose'), g3 = S.search('does');
  ok(g2.corrected.length === 0 && g2.total > 100, '"dose" is not read as "does": no correction, ' + g2.total + ' results');
  ok(S.search('doze').corrected.length === 1 && S.search('doze').corrected[0][1] === 'dose', 'a four-letter typo is corrected against title words ("doze" reaches "dose")');
  ok(S.search('tnak').corrected.length === 1 && S.search('tnak').corrected[0][1] === 'tank' && S.search('tnak').groups[0].items[0].route === 'tank', '"tnak" finds the water tank (a swapped pair in a title word)');
  // letter-digit boundaries: "trs398", "trs-398" and "TRS 398" are one query
  const t1 = S.search('trs398', { all: true }), t2 = S.search('trs-398', { all: true }), t3 = S.search('TRS 398', { all: true }), t4 = S.search('398 trs', { all: true });
  const sig = r => JSON.stringify(r.groups.map(g => g.items.map(i => i.route)));
  ok(t1.total > 40 && t1.total === t2.total && t2.total === t3.total && sig(t1) === sig(t2) && t3.total === t4.total, '"trs398", "trs-398" and "TRS 398" give the same ' + t1.total + ' results (' + t1.total + ', ' + t2.total + ', ' + t3.total + ', ' + t4.total + ')');
  ok(t1.groups.some(g => g.kind === 'setup' && g.items.some(i => i.route === 'kv-trs398')), '"trs398" finds the TRS-398 set-ups');
  // a unit typed without a space ("6mv"), and short names that stay whole ("t1")
  ok(S.search('6mv').total === S.search('6 mv').total && S.search('6mv').total > 50, '"6mv" and "6 MV" are the same query (' + S.search('6mv').total + ')');
  ok(S.search('t1').total > 0, 'a short name with one digit ("t1") is not split');
  // a phrase typed whole outranks its words found apart, in titles, keywords and body text
  const iv = S.search('inverse square', { per: 6 }), flat = iv.groups.reduce((a, g) => a.concat(g.items), []);
  const iT = flat.findIndex(i => i.route === 'module-dxshielding'), iP = flat.findIndex(i => i.route === 'tutorial-mlcinverse');
  ok(iT >= 0 && iT < 3 && iP > iT, '"inverse square" lists the lesson on the inverse square law within the first 3 (at ' + iT + '), above "Inverse planning trade-offs" (at ' + iP + ')');
  const rest = iv.groups.slice(2).map(g => KIND_KEYS.indexOf(g.kind));
  ok(iv.groups[0].kind === 'section' && iv.groups[1].kind === 'lesson' && rest.every((x, i, a) => i === 0 || a[i - 1] < x), 'the section for the phrase leads, then the one kind that holds it whole; the others keep their order: ' + iv.groups.map(g => g.kind + (g.items[0].phrase ? '*' : '')).join(', '));
  ok(iv.groups[0].items[0].phrase === true, 'the first item carries the phrase flag');
  // the bonus for a phrase in a tutorial's steps: the same tutorial scores higher for the phrase typed whole than for the two words typed apart in reverse
  const fw = S.search('inverse square', { all: true }).groups.find(g => g.kind === 'tutorial').items.find(i => i.route === 'tutorial-kvinair');
  const rv = S.search('square inverse', { all: true }).groups.find(g => g.kind === 'tutorial').items.find(i => i.route === 'tutorial-kvinair');
  ok(!!fw && !!rv && fw.score >= rv.score + 25, 'a tutorial whose steps hold the phrase scores higher for it typed whole (' + (fw && Math.round(fw.score)) + ' against ' + (rv && Math.round(rv.score)) + ' reversed)');
  ok(S.search('zzzzqqqq').total === 0 && S.search('').total === 0 && S.search('   ').total === 0 && S.search('%%%').total === 0, 'nonsense and empty queries find nothing and do not throw');
  void r5;
}
// exact words rank above prefixes above substrings, inside one kind
{
  BL.addModule({ id: 'rankaa', area: 'qa', title: 'Zebrafish rank test', topics: ['rankaa'], lesson: [['Zebra', 'x']], facts: [] });
  BL.addModule({ id: 'rankbb', area: 'qa', title: 'Zebras and more', topics: ['rankbb'], lesson: [['y', 'x']], facts: [] });
  BL.addModule({ id: 'rankcc', area: 'qa', title: 'Nonzebra', topics: ['rankcc'], lesson: [['y', 'x']], facts: [] });
  const g = S.search('zebra', { per: 10 }).groups.find(x => x.kind === 'lesson');
  const ix = id => g.items.findIndex(i => i.route === 'module-' + id);
  const titles = g.items.map(i => i.title);
  ok(titles.indexOf('Zebra') < titles.indexOf('Zebras and more') && titles.indexOf('Zebras and more') < titles.indexOf('Nonzebra') && titles.indexOf('Zebrafish rank test') < titles.indexOf('Nonzebra'),
    'the whole word ranks above a word that begins with it, above a match inside a word: ' + titles.join(' | '));
}

// ---- the palette
{
  doc.activeElement && doc.activeElement.blur && doc.activeElement.blur();
  app.visit('tank'); app.visit('qa'); app.visit('mu');
  // Recent counts pages that stayed open at least 5 s: the log says so for the two before this one
  BL.store.set('visits', [{ r: 'mu', t: Date.now(), d: null }, { r: 'qa', t: Date.now() - 2000, d: 60000 }, { r: 'tank', t: Date.now() - 4000, d: 60000 }]);
  const opener = app.$('#top-search'); opener.focus();
  const said = []; U.announce = t => said.push(t);
  app.fire('body', 'keydown', { key: 'k', ctrlKey: true });
  ok(U.palette.isOpen(), 'Ctrl+K opens the palette');
  const dlg = app.$('#cmdk'), inp = app.$('#cmdk-input');
  ok(dlg.getAttribute('role') === 'dialog' && !!dlg.getAttribute('aria-label') && dlg.getAttribute('aria-modal') === 'true', 'the palette is a dialog with a name');
  ok(inp.getAttribute('role') === 'combobox' && inp.getAttribute('aria-controls') === 'cmdk-list' && inp.getAttribute('aria-autocomplete') === 'list' && app.$('#cmdk-list').getAttribute('role') === 'listbox', 'the box is a combobox over a listbox');
  // empty box: Continue (the newest place that is not this page), then Recent (the places before it, latest first)
  const r0 = rows().map(x => x.getAttribute('data-route'));
  ok(r0.indexOf('qa') === 0 && r0.indexOf('tank') === 1 && r0.indexOf('mu') < 0 && /Continue/.test(U.palette.state.list.textContent) && /Recent/.test(U.palette.state.list.textContent), 'an empty box lists Continue and then the places visited, latest first: ' + r0.join(', '));
  ok(inp.getAttribute('aria-activedescendant') === 'cmdk-opt-0', 'the first row is active (aria-activedescendant)');
  // typing
  app.input('#cmdk-input', 'gamma index');
  const rs = rows();
  ok(rs[0].getAttribute('data-route') === 'qa' && rs[0].getAttribute('data-kind') === 'Section' && rs[0].getAttribute('aria-selected') === 'true' && inp.getAttribute('aria-activedescendant') === rs[0].id, 'typing "gamma index": the QA section is first and active');
  const kinds = rs.map(x => x.getAttribute('data-kind')), order = ['Section', 'Set-up', 'Tutorial', 'Lesson', 'Lesson text', 'Question'];
  ok(kinds.every((k, i) => i === 0 || order.indexOf(kinds[i - 1]) <= order.indexOf(k)) && rs.length <= 30 && rs.every(x => x.querySelector('.cmdk-kind').textContent === x.getAttribute('data-kind')), 'every row shows its kind, rows are grouped by kind and capped (' + rs.length + ' rows: ' + Array.from(new Set(kinds)).join(', ') + ')');
  const withSnip = rs.filter(x => x.querySelector('.cmdk-snip'));
  ok(withSnip.length > 0 && withSnip.every(x => ['Lesson', 'Lesson text', 'Tutorial'].indexOf(x.getAttribute('data-kind')) >= 0) && withSnip.some(x => x.querySelector('mark')), 'text hits show a snippet with the match marked');
  ok(/\d+ results?$|\d+ shown of \d+ matches$/.test(app.$('.cmdk-count').textContent), 'the results count is shown (the rows shown, and how many matches there are when each group shows its best): ' + app.$('.cmdk-count').textContent);
  ok(/Ctrl K|⌘ K/.test(app.$('.cmdk-keys').textContent) && /Enter/.test(app.$('.cmdk-keys').textContent) && /Esc/.test(app.$('.cmdk-keys').textContent) && /\//.test(app.$('.cmdk-keys').textContent) && /\?/.test(app.$('.cmdk-keys').textContent) && /↑ ↓/.test(app.$('.cmdk-keys').textContent), 'the foot lists the keyboard shortcuts');
  await app.sleep(450);
  // one speaker: a status region inside the dialog (the page behind a modal dialog is hidden from assistive technology); the visible
  // count is not live and the palette does not also call BL.ui.announce
  const say = app.$('#cmdk-say');
  ok(!!say && say.getAttribute('role') === 'status' && dlg.contains(say) && !app.$('.cmdk-count').getAttribute('role') && !app.$('.cmdk-count').getAttribute('aria-live') && app.$$('#cmdk [role="status"], #cmdk [aria-live]').filter(e => !e.hasAttribute('data-announcer')).length === 1, 'the palette has exactly one live region of its own, inside the dialog (the page announcer may add its own inside an open dialog), and the visible count is not live');
  ok(/^\d+ results?$|^\d+ shown of \d+ matches$/.test(say.textContent) && say.textContent === app.$('.cmdk-count').textContent && said.length === 0, 'the result count is spoken once, by that region, not through BL.ui.announce: "' + say.textContent + '" (' + said.length + ' announce calls)');
  app.input('#cmdk-input', 'gama index'); await app.sleep(450);
  ok(/Showing results for “gamma”/.test(say.textContent) && /you typed “gama”/.test(say.textContent) && /Showing results for/.test(U.palette.state.list.textContent) && said.length === 0, 'the spelling note is spoken with the count: "' + say.textContent + '"');
  app.input('#cmdk-input', 'gamma index'); await app.sleep(450);
  // arrows, Enter, the recent list
  key('#cmdk-input', 'ArrowDown'); ok(app.$('#cmdk-opt-1').getAttribute('aria-selected') === 'true' && inp.getAttribute('aria-activedescendant') === 'cmdk-opt-1', 'ArrowDown moves the active row');
  key('#cmdk-input', 'Tab'); ok(U.palette.isOpen() && app.$$('#cmdk .cmdk-chip').length === 5 && dlg.contains(app.$('#cmdk-scope-all')), 'Tab does not leave the palette: the box is followed by the scope chips, all inside the dialog (the real Tab walk is in tools/t_v4_palette.mjs)');
  app.input('#cmdk-input', 'water tank'); key('#cmdk-input', 'Enter');
  ok(!U.palette.isOpen() && app.window.location.hash === '#tank', 'Enter goes to the chosen result and closes the palette (' + app.window.location.hash + ')');
  app.visit('qa'); opener.focus(); app.fire('body', 'keydown', { key: 'k', ctrlKey: true });
  ok(rows()[0].getAttribute('data-route') === 'tank' && BL.store.get('cmdkRecent', []).length >= 1, 'what was opened from the palette comes first in the recents');
  key('#cmdk-input', 'Escape');
  ok(!U.palette.isOpen() && doc.activeElement === opener, 'Esc closes the palette and the focus returns to what opened it');
  // nothing found
  U.palette.open('zzzzqqqq'); ok(rows().length === 0 && /Nothing matches/.test(U.palette.state.list.textContent) && inp.getAttribute('aria-expanded') === 'false', 'a search with no result says so'); U.palette.close();
  // the "/" key and #search
  app.visit('home'); doc.dispatchEvent(makeEvent('keydown', { key: '/' }));
  ok(U.palette.isOpen() && U.palette.state.input.value === '', 'the / key opens the palette'); U.palette.close();
  app.visit('search-gamma-index');
  ok(!!app.$('#search-results') && !!app.$('#search-g-section') && app.$$('#search-g-section a')[0].getAttribute('href') === '#qa' && !U.palette.isOpen(), 'the #search address still resolves, to a results page from the same engine');
  // the address keeps the point of a number
  { const real = app.window.history.replaceState; let to = '';
    app.window.history.replaceState = (s, t, u) => { to = String(u || ''); };
    app.visit('search'); U.palette.close(); app.input('#search-q', '1.25 MeV'); app.fire('#search-form', 'submit');
    app.window.history.replaceState = real;
    ok(/#search-1u002e25-mev$/.test(to), 'a number keeps its point in the address of a search (' + to + ')'); }
  app.visit('search-1u002e25-mev');
  ok(/1\.25 mev/.test(app.text('#search-page')) && !/1 25/.test(app.text('#search-page')), 'a number in the address comes back with its point');
  // the marks in a lesson are for the words that matter, not for "what is the"
  U.palette.open('what is the inverse square law');
  { const i = rows().findIndex(x => x.getAttribute('data-kind') === 'Lesson'), it = U.palette.state.shown[i];
    ok(!!it && it.words.join() === 'inverse,square,law', 'a lesson is opened with the words that were searched: ' + (it && it.words.join())); }
  U.palette.close();
  delete U.announce;
}
// the program still works with a damaged or missing index, and makes the index itself
{
  BL.SEARCH_INDEX = '{not json'; S.rebuild();
  const r = S.search('gamma index');
  ok(S.info().source === 'runtime' && r.groups[0].items[0].route === 'qa', 'with a damaged index the program makes its own at first use, and the results are the same');
  const raw = S.exportIndex(), o = JSON.parse(raw);
  BL.SEARCH_INDEX = raw; S.rebuild();
  const r2 = S.search('gamma index'), r3 = S.search('scatering');
  ok(S.info().source === 'embedded' && JSON.stringify(r2.groups.map(g => g.items.map(i => i.route))) === JSON.stringify(r.groups.map(g => g.items.map(i => i.route))), 'results from the embedded index equal those from the runtime index');
  ok(r3.corrected.length === 1, 'typing-error tolerance works from the embedded index');
  BL.SEARCH_INDEX = JSON.stringify(Object.assign({}, o, { t: ['nosuchtutorial'].concat(o.t.slice(1)) })); S.rebuild(); S.search('gamma');
  ok(S.info().source === 'runtime', 'an index that does not match the registries is ignored');
  BL.SEARCH_INDEX = raw; S.rebuild();
}

// ---- the built page
const pageFile = fileURLToPath(new URL('../beamline-lab.html', import.meta.url));
if (!existsSync(pageFile)) { ok(false, 'beamline-lab.html is missing: run node build.mjs'); }
else {
  const html = readFileSync(pageFile, 'utf8'), at = html.indexOf('window.BL.SEARCH_INDEX = ');
  ok(at > 0, 'the built page carries the search index');
  const end = html.indexOf('";\n', at), lit = html.slice(at + 'window.BL.SEARCH_INDEX = '.length, end + 1);
  let o = null; try { o = JSON.parse(JSON.parse(lit)); } catch (e) { o = null; }
  ok(!!o && o.v === 1 && typeof o.w === 'string' && o.w.split(' ').length > 5000 && o.x.split(' ').length === o.w.split(' ').length, 'the index in the page is well-formed JSON with a word list and one posting list per word (' + (o ? o.w.split(' ').length + ' words' : 'unreadable') + ')');
  ok(!!o && o.s.some(s => s[0] === 'qa' && /gamma index/.test(s[3])) && o.p.length > 100 && o.m.length > 50 && o.q.length === 2, 'it holds sections with keywords, set-ups, modules, tutorials and questions');
  ok(lit.length < 1.2 * 1024 * 1024, 'it stays modest: ' + (lit.length / 1024).toFixed(0) + ' KB in the page');
  console.log('      index in the page: ' + (lit.length / 1024).toFixed(0) + ' KB; page ' + (html.length / 1048576).toFixed(2) + ' MB');
  const page = bootPage(html, { quiet: true });
  const B = page.BL;
  ok(page.errors.length === 0, 'the built page starts without errors');
  const r = B.search.search('gamma index', { per: 4 });
  ok(B.search.info().source === 'embedded' && r.groups[0].kind === 'section' && r.groups[0].items[0].route === 'qa', 'the built page reads its embedded index (' + B.search.info().source + ') and "gamma index" finds the QA section first');
  const q = B.search.search('scatering'); ok(q.total > 0 && q.corrected.length === 1, 'the built page tolerates one typing error');
}

console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
