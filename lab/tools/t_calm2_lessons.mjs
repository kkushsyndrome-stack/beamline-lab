// Calm interface, stage 2: lesson pages (src/syllabus.js module view).   node tools/t_calm2_lessons.mjs
//  - the splitter shows a paragraph of more than 150 words as shorter ones without changing a word
//  - no rendered lesson paragraph in any module is over about 150 words (the offenders are listed)
//  - the lesson page keeps one meta line, a title, a contents menu and one "Next" block
import { boot } from './dom.mjs';
let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what); } else console.log('ok    ' + what); };

const app = boot({ mods: ['mods/search.js'], content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL;
const strip = h => String(h).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const wc = h => { const t = strip(h); return t ? t.split(' ').length : 0; };
const LIMIT = 150, SLACK = 160;   // a single sentence of 151 to 160 words has no place to cut and is left whole (the lesson text is not rewritten)
const lessonOf = m => (Array.isArray(m.lesson) ? m.lesson : []).map(s => (Array.isArray(s) ? String(s[1] == null ? '' : s[1]) : String(s)));
// the test shim keeps a section's html as text, so paragraphs are read from the html text of each rendered section
const paras = h => (String(h).match(/<p(?:\s[^>]*)?>[\s\S]*?<\/p>/gi) || []).map(x => x.replace(/^<p[^>]*>|<\/p>$/gi, ''));

const mods = BL.syllabus.all().filter(m => !m.supersededBy);
ok(mods.length >= 12, 'modules are loaded (' + mods.length + ')');

// 1. every module page: the words of each section are the same after splitting, and no paragraph is long
const over = [], near = [], changed = [], missing = [];
let nPara = 0, nSplit = 0, crashes = 0;
for (const m of mods) {
  try { app.visit('module-' + m.id); } catch (e) { crashes++; console.log('   threw on ' + m.id + ': ' + e.message); continue; }
  const secs = app.$$('#mod-lesson .syl-sec'), src = lessonOf(m);
  if (secs.length !== src.length) { missing.push(m.id + ' (' + secs.length + ' of ' + src.length + ' sections)'); continue; }
  secs.forEach((sec, i) => {
    const prose = sec.querySelector('.prose'), page = prose ? prose.innerHTML : '';
    if (strip(page) !== strip(src[i])) changed.push(m.id + ' section ' + i);
    paras(page).forEach(p => { nPara++; const n = wc(p); if (n > SLACK) over.push(m.id + ' section ' + i + ' (' + n + ' words)'); else if (n > LIMIT) near.push(m.id + ' section ' + i + ' (' + n + ' words, one sentence)'); });
    nSplit += Math.max(0, paras(page).length - paras(src[i]).length);
  });
}
ok(crashes === 0, 'every module page renders (' + mods.length + ' modules)');
ok(missing.length === 0, 'every lesson section is on its page' + (missing.length ? ': ' + missing.slice(0, 5).join('; ') : ''));
ok(changed.length === 0, 'splitting changes no word in any lesson section' + (changed.length ? ': ' + changed.slice(0, 8).join('; ') : ''));
ok(over.length === 0, 'no rendered lesson paragraph is over about ' + LIMIT + ' words (' + nPara + ' paragraphs checked, ' + nSplit + ' made by splitting; left whole at ' + (LIMIT + 1) + ' to ' + SLACK + ': ' + (near.join('; ') || 'none') + ')' + (over.length ? '; offenders: ' + over.join('; ') : ''));

// 2. the splitter on a made-up section: words unchanged, inline tags kept whole, a short paragraph left alone
const split = BL.syllabus.splitLongHtml;
const sentence = k => 'Sentence number ' + k + ' says that the <b>reading</b> changes with depth in a smooth way, and then it stops.';
const sixteen = Array.from({ length: 16 }, (_, k) => sentence(k + 1)).join(' ');
const longHtml = '<p>' + sixteen + '</p><p>A short one. It stays whole.</p><ul><li>' + sixteen + '</li></ul>';
const out = split(longHtml), ps = paras(out);
ok(ps.length >= 4, 'a 16-sentence paragraph becomes several paragraphs (' + ps.length + ' including the short one)');
ok(ps.every(p => wc(p) <= LIMIT), 'none of them is over ' + LIMIT + ' words (' + ps.map(wc).join(', ') + ')');
ok(strip(out) === strip(longHtml), 'the words are the same, in the same order');
ok(ps.every(p => (p.match(/<b>/g) || []).length === (p.match(/<\/b>/g) || []).length), 'no inline tag is cut in two');
ok(ps[ps.length - 1] === 'A short one. It stays whole.', 'a short paragraph is left alone');
ok(out.slice(out.indexOf('<ul>')) === longHtml.slice(longHtml.indexOf('<ul>')), 'a long list item is not cut');
ok(split('<p class="k">' + sixteen + '</p>').split('<p class="k">').length > 2, 'a paragraph keeps its attributes on every part');
ok(split('') === '' && split('plain text') === 'plain text', 'an empty or plain text lesson passes through');
const noStop = '<p>' + 'word '.repeat(200).trim() + '</p>';
ok(split(noStop) === noStop, 'a paragraph with no sentence end is left whole (no words lost)');

// 3. the shape of the page
app.visit('module-photonbeams');
ok(app.$$('#view h1').length === 1 && !!app.$('#mod-title'), 'one title');
ok(app.$$('#view .wb-eyebrow').length === 1, 'one meta line above the title');
ok(!!app.$('#mod-contents'), 'the contents are one menu button');
ok(!!app.$('#mod-practise') && app.$$('#view .mod-nextblock').length === 1, 'the Practise panels are one "Next" block');
ok(!app.$('#mod-lesson').contains(app.$('#mod-practise')), 'the Next block comes after the lesson text, not inside it');

console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
