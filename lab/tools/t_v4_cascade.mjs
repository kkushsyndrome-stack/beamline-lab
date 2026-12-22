// The v4 style cascade (SPEC section 2 and the b0-styles brief): one file declares the tokens, one file holds the motion.
//   1. src/styles/00-tokens.css is briefs/v4/tokens_v4.css byte for byte (pinned by its sha256, since briefs/ is not tracked)
//   2. no other style file declares a custom property (a token); the one exception is --focus, which the stage (.screen)
//      and casework over the stage (.casework) point at another token
//   3. no hex colour outside 00-tokens.css except the allow-list below, with exact counts (the list may only shrink)
//   4. no duration literal outside 00-tokens.css (a zero duration, such as the drawer's visibility 0s, is allowed)
//   5. no @keyframes, transition or animation outside 94-motion.css
//   5b. the style that scripts inject (CSS in src/**/*.js and src/page.html; bench.js, labs.js and mods/visual*.js are the stage
//      team's and left out): keyframes and duration literals only where an allow-list with exact counts lets them stand (it may
//      only shrink)
//   6. page.html: the pre-paint script stands before the style sheet and sets data-theme only for Light or Dark; nothing in
//      src mentions data-scheme; the boot frame's area names and title table match the running program; the mount points
//   Every .css file in src/styles is read, whatever its name, so a file added later (31-glyph.css) is checked too.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lab, src, styles } from './files.mjs';

let bad = 0, n = 0;
const ok = (name, cond, extra) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : '')); if (!cond) bad++; };
const read = p => readFileSync(join(lab, p), 'utf8');
const strip = t => t.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));   // comments out, line numbers kept
const lineOf = (t, i) => t.slice(0, i).split('\n').length;

const files = styles(), TOK = 'styles/00-tokens.css', MOTION = 'styles/94-motion.css';
const others = files.filter(f => f !== TOK);
ok('the style files are read from src/styles (' + files.length + ' files, tokens first, motion among them)', files[0] === TOK && files.includes(MOTION) && files.length >= 20, files.join(' '));

// ------------------------------------------------------------------ 1. the token file
// briefs/ is not in the repository, so the test pins the file by its hash (line ends made LF first, since a checkout may
// write CRLF); where the papers are present it also compares the two files byte for byte.
const TOKENS_SHA256 = 'f35523f0ef8b8a6b3ceac2b7e7d07568d93920123bc05dc1cf2aca824e1f2aa8';
{
  const lf = buf => Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  const a = lf(readFileSync(join(src, TOK))), sha = createHash('sha256').update(a).digest('hex');
  const paper = join(lab, 'briefs/v4/tokens_v4.css');
  const b = existsSync(paper) ? lf(readFileSync(paper)) : null;
  ok('00-tokens.css is briefs/v4/tokens_v4.css byte for byte (pinned by sha256' + (b ? ', and compared with the paper' : '; the paper is not here') + ')',
    sha === TOKENS_SHA256 && (!b || Buffer.compare(a, b) === 0), sha.slice(0, 16) + ' ' + a.length + (b ? ' and ' + b.length : '') + ' bytes');
}

// ------------------------------------------------------------------ 2. tokens are declared in one file
{
  const found = [];
  for (const f of others) {
    const t = strip(read('src/' + f));
    for (const m of t.matchAll(/(^|[{;\s])(--[\w-]+)\s*:/g)) {
      const i = m.index + m[1].length, sel = t.slice(t.lastIndexOf('}', i) + 1, t.lastIndexOf('{', i)).trim();
      const allowed = m[2] === '--focus' && /^\.(screen|casework)$/.test(sel);
      if (!allowed) found.push(f + ':' + lineOf(t, i) + ' ' + m[2] + ' in ' + sel.slice(0, 40));
    }
  }
  ok('no style file but 00-tokens.css declares a token (--focus on .screen and .casework excepted)', !found.length, found.slice(0, 10).join(' | '));
}

// ------------------------------------------------------------------ 3. hex colours
// Allowed today, file by file, with the exact count (the brief leaves these to the stage and kit packages):
// - 25-controls.css #000: the opaque end of the mask gradients that fade a scrolling tab row
// - 35-stage.css: the stage's own button, segmented-control and pressed colours (.screen .btn, .screen .seg)
// - 40-charts.css: the tooltip of a chart drawn on the stage (light box, dark text)
// - 45-home.css: the stroke colours of the three pathway pictures on the home page
// - 60-kit.css: the switch knob (#fff) and the switch track on the stage
// - 82-touch.css: #fff, the page background in the print rule
// A new hex colour anywhere fails; a colour moved to a token must be taken off this list (the list only shrinks).
const HEX_ALLOW = {
  'styles/25-controls.css': { '#000': 8 },
  'styles/35-stage.css': { '#1f2a3b': 1, '#263552': 1, '#2b3a55': 1, '#2e3a50': 2, '#4a6290': 1, '#6f7f9c': 1, '#fff': 2 },
  'styles/40-charts.css': { '#0b1018': 1, '#e8eef7': 1 },
  'styles/45-home.css': { '#97d6c7': 1, '#9fc1ea': 1, '#e4c284': 1 },
  'styles/60-kit.css': { '#33405a': 1, '#fff': 1 },
  'styles/82-touch.css': { '#fff': 1 },
};
{
  const seen = {}, diff = [];
  for (const f of others) {
    const t = strip(read('src/' + f));
    for (const m of t.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) { const k = m[0].toLowerCase(); (seen[f] = seen[f] || {})[k] = (seen[f][k] || 0) + 1; }
  }
  for (const f of new Set([...Object.keys(seen), ...Object.keys(HEX_ALLOW)])) {
    for (const k of new Set([...Object.keys(seen[f] || {}), ...Object.keys(HEX_ALLOW[f] || {})])) {
      const have = (seen[f] || {})[k] || 0, may = (HEX_ALLOW[f] || {})[k] || 0;
      if (have !== may) diff.push(f + ' ' + k + ': ' + have + (may ? ' (list says ' + may + ')' : ' (not on the list)'));
    }
  }
  const total = Object.values(HEX_ALLOW).reduce((s, o) => s + Object.values(o).reduce((a, b) => a + b, 0), 0);
  ok('no hex colour outside 00-tokens.css but the allow-list, which is exact (' + total + ' places in ' + Object.keys(HEX_ALLOW).length + ' files)', !diff.length, diff.slice(0, 10).join(' | '));
}

// ------------------------------------------------------------------ 4 and 5. durations and timed rules
const durLit = t => [...t.matchAll(/(^|[^\w.#-])(\d*\.?\d+)(ms|s)\b/g)].filter(m => +m[2] !== 0);
const timed = t => [...t.matchAll(/@keyframes\b|(?<![\w-])(transition|animation)(-[\w-]+)?\s*:/g)];
{
  const lits = [], rules = [];
  for (const f of others) {
    const t = strip(read('src/' + f));
    for (const m of durLit(t)) lits.push(f + ':' + lineOf(t, m.index) + ' ' + m[2] + m[3]);
    if (f !== MOTION) for (const m of timed(t)) rules.push(f + ':' + lineOf(t, m.index) + ' ' + m[0].replace(/\s*:$/, ''));
  }
  ok('no duration literal outside 00-tokens.css (zero excepted): every duration is a --t-* token', !lits.length, lits.slice(0, 10).join(' | '));
  ok('no @keyframes, transition or animation outside 94-motion.css', !rules.length, rules.slice(0, 10).join(' | '));
  const m = strip(read('src/' + MOTION));
  ok('94-motion.css holds the keyframes and the timed rules (at least 10 keyframes, 50 timed declarations)', (m.match(/@keyframes\b/g) || []).length >= 10 && timed(m).length >= 50, (m.match(/@keyframes\b/g) || []).length + ' keyframes, ' + timed(m).length + ' in all');
  ok('94-motion.css: the reduced-motion rules (system and data-motion="reduce") are there', /@media \(prefers-reduced-motion: reduce\)/.test(m) && /\[data-motion="?reduce"?\]/.test(m));
}
// ------------------------------------------------------------------ 5b. timed style that scripts inject
// Allowed today, file by file, with exact counts (the sections that own these files move them onto the motion tokens):
// - mods/learn.js: the tutorial step bar (width .35s) and the step slide-in (two keyframes, .26s each)
// - quiz.js: the auto-advance bar (a keyframe; 1.6s as the fallback of --qz-auto)
// - gl.js: the fade of the 3D view's hint (opacity .5s)
const JS_TIMED_ALLOW = {
  'mods/learn.js': { keyframes: 2, literals: 3 },
  'quiz.js': { keyframes: 1, literals: 1 },
  'gl.js': { keyframes: 0, literals: 1 },
};
const jsTimed = t => {
  const kf = (t.match(/@keyframes\b/g) || []).length;
  let lit = 0;
  for (const m of t.matchAll(/(?<![\w-])(transition|animation)(-[\w-]+)?\s*:\s*([^;}"'`]*)/g)) lit += durLit(m[3]).length;
  return { keyframes: kf, literals: lit };
};
{
  const STAGE = /^(bench\.js|labs\.js|mods\/visual[^/]*\.js)$/, seen = {}, diff = [];
  const walk = d => { for (const e of readdirSync(join(src, d), { withFileTypes: true })) { const p = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) { if (p !== 'styles') walk(p); } else if ((/\.js$/.test(e.name) && !STAGE.test(p)) || p === 'page.html') {
      const c = jsTimed(readFileSync(join(src, p), 'utf8')); if (c.keyframes || c.literals) seen[p] = c; } } };
  walk('');
  for (const f of new Set([...Object.keys(seen), ...Object.keys(JS_TIMED_ALLOW)])) {
    const have = seen[f] || { keyframes: 0, literals: 0 }, may = JS_TIMED_ALLOW[f] || { keyframes: 0, literals: 0 };
    if (have.keyframes !== may.keyframes || have.literals !== may.literals) diff.push(f + ': ' + have.keyframes + ' keyframes and ' + have.literals + ' duration literals' + (JS_TIMED_ALLOW[f] ? ' (list says ' + may.keyframes + ' and ' + may.literals + ')' : ' (not on the list)'));
  }
  const kf = Object.values(JS_TIMED_ALLOW).reduce((s, o) => s + o.keyframes, 0), li = Object.values(JS_TIMED_ALLOW).reduce((s, o) => s + o.literals, 0);
  ok('style injected by scripts: no keyframes or duration literal but the allow-list, which is exact (' + kf + ' keyframes and ' + li + ' literals in ' + Object.keys(JS_TIMED_ALLOW).length + ' files)', !diff.length, diff.slice(0, 10).join(' | '));
  const syn = [['x.textContent = ".a { transition: opacity .3s }"', 0, 1], ['const css = "@keyframes k { } .b { animation: k 2s }"', 1, 1], ['s = ".a { transition: transform var(--t-mid) var(--ease) }"', 0, 0], ['el.title = "about 30s of beam"', 0, 0]];
  const wrongS = syn.filter(([s, k, l]) => { const c = jsTimed(s); return c.keyframes !== k || c.literals !== l; });
  ok('the script scanner counts keyframes and literals inside transition and animation only (synthetic strings)', !wrongS.length, wrongS.map(x => x[0]).join(' | '));
}
{ // the scanners themselves, on labelled synthetic strings (not program code)
  const flagD = ['.a { transition: opacity .2s; }', '.a { animation-delay: 90ms; }', '.a{transition:color 1s ease}'];
  const passD = ['.a { transition: opacity var(--t-fast); }', '.a { transition: visibility 0s linear var(--t-mid); }', '#s1 { color: #123456 }', '.a { width: 2em; }'];
  const fd = flagD.filter(s => durLit(s).length !== 1), pd = passD.filter(s => durLit(s).length !== 0);
  ok('the duration scanner flags literals and passes tokens, zeros and hex ids (synthetic strings)', !fd.length && !pd.length, fd.concat(pd).join(' | '));
  const flagT = ['@keyframes x { }', '.a { transition: none; }', '.a { animation-name: x; }'], passT = ['.a { --transition: x; }', '::view-transition-group(page) { }'];
  const ft = flagT.filter(s => timed(s).length !== 1), pt = passT.filter(s => timed(s).length !== 0);
  ok('the timed-rule scanner flags keyframes, transition and animation and passes look-alikes (synthetic strings)', !ft.length && !pt.length, ft.concat(pt).join(' | '));
}

// ------------------------------------------------------------------ 6. page.html
const page = read('src/page.html');
{
  const pre = page.indexOf('<script>'), style = page.indexOf('<style>'), title = page.indexOf('<title>');
  const script = pre >= 0 ? page.slice(pre, page.indexOf('</script>', pre)) : '';
  ok('page.html: a pre-paint script stands after the title and before the fonts and the style sheet', title >= 0 && pre > title && pre < style && pre < page.indexOf('<!--__FONTS__-->'));
  const keys = ['text', 'space', 'size', 'contrast', 'motion', 'side', 'labels', 'marks', 'map'];
  ok('the pre-paint script reads beamline-lab-v1 and copies the nine display settings', /localStorage\.getItem\('beamline-lab-v1'\)/.test(script) && keys.every(k => script.includes("'" + k + "'")), keys.filter(k => !script.includes("'" + k + "'")).join(', '));
  ok('the pre-paint script sets data-theme only for a stored light or dark (System leaves it unset)', /s\.theme === 'light' \|\| s\.theme === 'dark'/.test(script) && (script.match(/setAttribute\('data-theme'/g) || []).length === 1);
  ok('the pre-paint script takes only short plain words and cannot throw', /\/\^\[a-z0-9-\]\{1,16\}\$\/i/.test(script) && /try \{[\s\S]*\} catch/.test(script));
}
{
  const hits = [];
  const walk = d => { for (const e of readdirSync(join(src, d), { withFileTypes: true })) { const p = d ? d + '/' + e.name : e.name; if (e.isDirectory()) walk(p); else if (/\.(js|css|html|json|md)$/.test(e.name) && /data-scheme/.test(readFileSync(join(src, p), 'utf8'))) hits.push(p); } };
  walk('');
  ok('nothing in src mentions data-scheme', !hits.length, hits.join(', '));
}
{
  ok('page.html: the mount points aside#display, nav#tabbar (after main) and button#side-toggle (in .side-head), all hidden',
    /<aside class="display" id="display" aria-label="[^"]+" hidden><\/aside>/.test(page) && /<\/main>\s*<nav class="tabbar" id="tabbar" aria-label="[^"]+" hidden><\/nav>/.test(page)
    && /<div class="side-head">[\s\S]*<button type="button" class="top-btn side-toggle" id="side-toggle" aria-label="[^"]+" hidden><\/button>[\s\S]*<\/div>\s*<nav class="side-nav" id="nav"/.test(page));
  const boot = (page.match(/<div class="wrap boot" id="boot"[^>]*>[\s\S]*?<\/div>/) || [''])[0], groups = (page.match(/<ul class="boot-groups"[^>]*>[\s\S]*?<\/ul>/) || [''])[0];
  ok('the boot frame is hidden from speech and holds nothing to focus', /aria-hidden="true"/.test(boot) && /aria-hidden="true"/.test(groups) && !/<(a|button|input|select|textarea)\b|tabindex/.test(boot + groups));
  ok('the boot frame sits inside #nav and #view, which core.js empties before it draws (so it goes with the first view)',
    /<nav class="side-nav" id="nav"[^>]*>\s*<!--[\s\S]*?-->\s*<ul class="boot-groups"/.test(page) && /<main id="view" tabindex="-1">\s*<!--[\s\S]*?-->\s*<div class="wrap boot" id="boot"/.test(page));

  // the table against the running program
  const { boot: bootApp } = await import('./dom.mjs');
  const app = bootApp({ mods: 'all' }), BL = app.BL;
  const G = BL.GROUPS.map(g => g[1]), names = [...groups.matchAll(/<li>([^<]+)<\/li>/g)].map(m => m[1]);
  ok('the boot frame lists the nine area names of BL.GROUPS, in order', names.length === 9 && JSON.stringify(names) === JSON.stringify(G), names.join(', ') + ' / ' + G.join(', '));
  const script = (page.match(/<div class="wrap boot"[\s\S]*?<script>([\s\S]*?)<\/script>/) || [])[1] || '';
  const gArr = eval('(' + (script.match(/var G = (\[[^\]]*\])/) || [])[1] + ')'), tObj = eval('(' + (script.match(/var T = (\{[\s\S]*?\});/) || [])[1] + ')');
  const keys = BL.GROUPS.map(g => g[0]), wrong = [];
  const secs = BL.sections(null, true);
  // the sidebar name is the title in the section facts (BL.meta: home is "Home", bench "Monte Carlo bench"), else the registry's
  const sideName = s => (BL.meta && BL.meta(s.id) && BL.meta(s.id).title) || s.title;
  for (const s of secs) { const t = tObj[s.id]; if (!t) wrong.push(s.id + ' missing'); else if (t[1] !== sideName(s) || keys[t[0]] !== s.group) wrong.push(s.id + ': ' + JSON.stringify(t) + ' vs ' + sideName(s) + ' in ' + s.group); }
  for (const id of Object.keys(tObj)) if (!secs.some(s => s.id === id)) wrong.push(id + ' is not a section');
  ok('the boot title table has every section with its sidebar title and area (' + secs.length + ' sections)', !wrong.length && JSON.stringify(gArr) === JSON.stringify(G), wrong.slice(0, 8).join(' | '));
  if (app.close) app.close();
}

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
