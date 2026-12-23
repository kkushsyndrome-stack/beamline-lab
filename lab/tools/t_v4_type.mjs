// Text scale (v4): every HTML text size in lab/src scales with one custom property, --ts (1 by default).
//   1. the type tokens are products of --ts, --ts is 1 at the root, and html[data-text="110" | "125" | "150"] set it
//   2. DESIGN.md's type table gives the same pixel sizes as the tokens
//   3. no literal pixel text size comes back: font-size, the font shorthand and line-height in the style files
//      (src/styles/*.css) and page.html, in CSS strings and
//      in inline styles of src/*.js, src/mods/*.js and src/content/*.js must use a token (var(--t-xs) ...) or
//      calc(Npx * var(--ts)) (or var(--ts, 1), the same with its default written out). A size computed in code
//      ('font-size:' + n + 'px') counts too. Canvas text (ctx.font = ...) is not seen by these patterns and is separate. The few places left alone are in the allow-list below, with exact counts.
//   4. the scanner itself, on labelled synthetic strings (it must flag the forms above and pass the scaled ones)
//   5. the style files (src/styles/*.css, the toast and motion files among them): every line height is a --lh token (or 0, no
//      line box), every text size a type token, calc(Npx * var(--ts)) of 12 px or more, inherit, or the max() of sub and sup
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageSource, styles } from './files.mjs';

const LAB = join(dirname(fileURLToPath(import.meta.url)), '..'), SRC = join(LAB, 'src');
const read = p => readFileSync(join(LAB, p), 'utf8');
let bad = 0, n = 0;
const ok = (name, cond, extra) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : '')); if (!cond) bad++; };

// ------------------------------------------------------------------ the scanner
const VAL = String.raw`([^;}'"\x60\n\r]*)`;
const DECL = [
  new RegExp(String.raw`(?<![\w-])font-size\s*:\s*` + VAL, 'g'),
  new RegExp(String.raw`(?<![\w.$-])font\s*:\s*` + VAL, 'g'),
  new RegExp(String.raw`(?<![\w-])line-height\s*:\s*` + VAL, 'g'),
];
const OTHER = [   // forms not used today; caught so that they do not slip in
  /\.style\.(?:fontSize|font|lineHeight)\s*=\s*['"`][^'"`]*\d+px/g,
  /setProperty\(\s*['"](?:font-size|font|line-height)['"]\s*,\s*['"`][^'"`]*\d+px/g,
];
const scaled = v => v.replace(/var\(--t-[a-z0-9]+\s*,[^)]*\)/g, '').replace(/calc\([^()]*var\(--ts(?:\s*,\s*1)?\)\)/g, '');
const hasPx = v => /(^|[^\w.])(\d*\.?\d+)px/.test(scaled(v).replace(/(^|[^\w.])0px/g, ''));
function printRanges(text) {
  const out = [], re = /@media\s+print\s*\{/g; let m;
  while ((m = re.exec(text))) { let i = m.index + m[0].length, d = 1; for (; i < text.length && d > 0; i++) { if (text[i] === '{') d++; else if (text[i] === '}') d--; } out.push([m.index, i]); }
  return out;
}
export function scanText(text) {
  const hits = [], prints = printRanges(text);
  const lineAt = p => text.slice(text.lastIndexOf('\n', p - 1) + 1, (text.indexOf('\n', p) + 1 || text.length + 1) - 1);
  const lineNo = p => text.slice(0, p).split('\n').length;
  const add = (p, what) => { if (!prints.some(([a, b]) => p >= a && p < b)) hits.push({ line: lineNo(p), text: lineAt(p), what }); };
  for (const re of DECL) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(text))) {
      const v = m[1], after = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
      if (hasPx(v)) add(m.index, m[0].trim());
      else if (!v.trim() && /^['"`]\s*\+/.test(after)) add(m.index, m[0].trim() + after.trim() + ' (a size computed in code)');
    }
  }
  for (const re of OTHER) { re.lastIndex = 0; let m; while ((m = re.exec(text))) add(m.index, m[0]); }
  return hits;
}

// ------------------------------------------------------------------ 4. the scanner on labelled synthetic strings (not program code)
{
  const flag = ['.a { font-size: 12px; }', '.a{font:600 13px var(--font-d)}', '.a { font-size: max(12px, .75em); }', "style: 'font-size:12.5px'",
    "style: 'font-size:' + n + 'px'", '.a { line-height: 18px; }', '.a { font-size: clamp(40px, 9vw, 72px); }', "el.style.fontSize = '12px'",
    "s.setProperty('font-size', '15px')", '<b style="font-size: 28px">', '.a { font: 12px/1.3 var(--font-b); }',
    '.a { font-size: calc(13px * var(--ts, 2)); }'];
  const pass = ['.a { font-size: var(--t-xs); }', '.a { font-size: var(--t-xs, 12px); }', '.a { font-size: calc(12.5px * var(--ts)); }',
    '.a { font: 600 calc(20px * var(--ts))/1 var(--font-b); }', '.a { font-size: max(var(--t-xs), .8em); }', "c.font = '12px ' + fb;",
    '.a { font-size: clamp(calc(40px * var(--ts)), 9vw, calc(72px * var(--ts))); }', '.a { line-height: 1.5; font: inherit; }',
    '@media print { .a { font-size: 10px; } }', '.a { font-size: .92em; }', '.a { font-size: calc(13px * var(--ts, 1)); }'];
  const f = flag.filter(s => scanText(s).length !== 1), p = pass.filter(s => scanText(s).length !== 0);
  ok('the scanner flags ' + flag.length + ' literal or computed pixel sizes (synthetic strings)', !f.length, f.join(' | '));
  ok('the scanner passes ' + pass.length + ' scaled, relative, canvas and print forms (synthetic strings)', !p.length, p.join(' | '));
}

// ------------------------------------------------------------------ 1. tokens and the data-text rules
const page = pageSource(), css = (page.split('</style>')[0] || '').replace(/\/\*[\s\S]*?\*\//g, '');
const root = (css.match(/:root\s*\{([^{}]*)\}/) || [])[1] || '';
const TOKENS = [['xs', 12], ['s', 13], ['m', 14], ['l', 16], ['read', 17], ['xl', 20], ['2xl', 26], ['3xl', 34], ['4xl', 44], ['num', 28]];
ok('--ts is declared with the tokens (src/styles/00-tokens.css) and is 1', /(^|[;\s])--ts:\s*1;/.test(root));
const tokBad = TOKENS.filter(([k, px]) => !new RegExp('--t-' + k + ':\\s*calc\\(' + px + 'px \\* var\\(--ts\\)\\);').test(root));
ok('the ten type tokens are calc(Npx * var(--ts)) with ' + TOKENS.map(t => t[1]).join(' ') + ' px (SPEC section 2)', !tokBad.length, tokBad.map(t => '--t-' + t[0]).join(', '));
for (const [v, s] of [['110', '1.1'], ['125', '1.25'], ['150', '1.5']])
  ok('html[data-text="' + v + '"] sets --ts to ' + s, new RegExp('html\\[data-text="' + v + '"\\]\\s*\\{\\s*--ts:\\s*' + s.replace('.', '\\.') + ';?\\s*\\}').test(css));
const srcFiles = ['src/page.html', ...styles().map(f => 'src/' + f), ...['', 'mods', 'content'].flatMap(d => readdirSync(join(SRC, d)).filter(f => f.endsWith('.js')).sort().map(f => 'src/' + (d ? d + '/' : '') + f))];
const defs = [], tsDefs = [];
for (const f of srcFiles) {
  const t = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of t.matchAll(/--t-(xs|s|m|l|read|xl|2xl|3xl|4xl|num)\s*:\s*([^;}'"]+)/g)) defs.push(f + ' --t-' + m[1] + ': ' + m[2].trim());
  for (const m of t.matchAll(/--ts\s*:\s*([^;}'"]+)/g)) tsDefs.push(f + ' ' + m[1].trim());
}
ok('no other place redefines a type token', defs.length === TOKENS.length && defs.every(d => /calc\(\d+px \* var\(--ts\)\)$/.test(d)), defs.length + ' definitions' + (defs.length !== TOKENS.length ? ': ' + defs.join('; ') : ''));
ok('--ts is set only at the root and by the three data-text rules', tsDefs.length === 4, tsDefs.join('; '));
ok('the body text takes its size from a token', /\nbody \{[^}]*font-size: var\(--t-m\)/.test(css));

// ------------------------------------------------------------------ 2. DESIGN.md's type table
{
  const design = read('DESIGN.md'), rows = {};
  for (const m of design.matchAll(/^\| `--t-(xs|s|m|l|read|xl|2xl|3xl|4xl|num)` \| (\d+) \|/gm)) rows[m[1]] = +m[2];
  const wrong = TOKENS.filter(([k, px]) => rows[k] !== px);
  ok('DESIGN.md gives the same pixel size as the page for each of the ten tokens', !wrong.length, wrong.map(w => '--t-' + w[0] + ' ' + rows[w[0]] + ' (page ' + w[1] + ')').join(', '));
  ok('DESIGN.md states the rule for new code (tokens or calc(Npx * var(--ts)))', /calc\(Npx \* var\(--ts\)\)/.test(design) && /data-text/.test(design));
}

// ------------------------------------------------------------------ 3. no literal pixel text size in lab/src
// The allow-list: places that keep a pixel size on purpose. Each entry names one file, the lines it covers and the exact count;
// a new pixel size there, or one of these converted, fails the test so that the list stays exact.
const ALLOW = [
  // SVG pictures drawn in code: their text is in the picture's own units and scales with the viewBox, not with --ts
  { file: 'src/linac.js', re: /S\('text', \{ x: x, y: y, style: 'font-size:' \+ FS \+ 'px'/, n: 1, why: 'linac diagram: SVG label size' },
  { file: 'src/linac.js', re: /S\('text', \{[^}]*'font-size:11px/, n: 1, why: 'linac diagram: the number in an SVG badge' },
  { file: 'src/linac.js', re: /LBL = 'font-size:12\.5px'/, n: 1, why: 'linac diagram: an SVG label style constant' },
  { file: 'src/mods/machines.js', re: /\.mach-svg \.mach-lbl/, n: 3, why: 'machine diagram: style rules for its SVG text' },
  { file: 'src/mods/machines.js', re: /S\('text', \{[^}]*style: 'font-size:' \+ fs\.toFixed\(3\) \+ 'px'/, n: 1, why: 'machine diagram: the 1 cm scale label (SVG)' },
  // the 3D view (gl.js): its HTML labels over the canvas were outside this change (brief, 22 Dec 2026); kept for the text-size sweep
  { file: 'src/gl.js', re: /^\.gl-(label|inset-cap|hint|meter) \{/, n: 4, why: '3D view labels (gl.js)' },
];
{
  const used = ALLOW.map(() => 0), stray = [];
  let total = 0;
  for (const f of srcFiles) {
    for (const h of scanText(read(f))) {
      total++;
      const i = ALLOW.findIndex(a => a.file === f && a.re.test(h.text.trim()));
      if (i >= 0) used[i]++; else stray.push(f + ':' + h.line + '  ' + h.what);
    }
  }
  ok('every literal pixel text size in ' + srcFiles.length + ' source files is scaled (or allow-listed)', !stray.length, stray.length ? stray.length + ' found: ' + stray.slice(0, 12).join(' | ') : total + ' allow-listed');
  const off = ALLOW.map((a, i) => used[i] !== a.n ? a.file + ' ' + a.why + ': ' + used[i] + ' (list says ' + a.n + ')' : null).filter(Boolean);
  ok('the allow-list is exact (' + ALLOW.length + ' entries, ' + ALLOW.reduce((s, a) => s + a.n, 0) + ' places: SVG pictures and gl.js only)', !off.length, off.join(' | '));
  const scaledCount = srcFiles.reduce((s, f) => s + (read(f).match(/calc\(\d*\.?\d+px \* var\(--ts\)\)/g) || []).length, 0);
  // the floor was 75; b1-home (v4) set the home page's two (the 34 px title and the 16.5 px lead) as type tokens, which the
  // rule allows as well (a type token or calc(Npx * var(--ts))), so it is 74 (all the others, none fewer) plus the tokens of 45-home.css, at least 2
  const homeTokens = (read('src/styles/45-home.css').match(/font(?:-size)?:[^;}]*var\(--t-(?:2xs|xs|s|m|l|xl|2xl|3xl)\)/g) || []).length;
  ok('the scaled sizes are in place (calc(Npx * var(--ts)) at least 74 times, and the home page\'s sizes are type tokens)', scaledCount >= 74 && homeTokens >= 2, scaledCount + ' found, ' + homeTokens + ' type tokens on home');
}

// ------------------------------------------------------------------ 5. line heights and text sizes of the style files come from the tokens
{
  const files = styles().filter(f => f !== 'styles/00-tokens.css');
  for (const want of ['styles/33-toast.css', 'styles/94-motion.css']) ok(want + ' is one of the style files the build joins and this test reads', files.includes(want));
  ok('84-instrument.css, 86-calm.css and 88-calm2.css are gone (folded into the component files)', !styles().some(f => /\/(84-instrument|86-calm|88-calm2)\.css$/.test(f)));
  const LH = /^(var\(--lh(-read|-head)?\)|0)$/, lhBad = [], fsBad = [], small = [];
  const fsOk = v => /^var\(--t-(xs|s|m|l|read|xl|2xl|3xl|4xl|num)\)$/.test(v) || /^calc\(\d*\.?\d+px \* var\(--ts\)\)$/.test(v) || v === 'inherit' || /^max\(var\(--t-xs\), \.?\d*\.?\d+em\)$/.test(v);
  for (const f of files) {
    const t = read('src/' + f).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of t.matchAll(/(?<![\w-])line-height\s*:\s*([^;}]+)/g)) if (!LH.test(m[1].trim().replace(/\s*!important$/, ''))) lhBad.push(f + ': line-height: ' + m[1].trim());
    for (const m of t.matchAll(/(?<![\w-])font\s*:\s*([^;}]+)/g)) { const lh = /\)\s*\/\s*([^\s]+)/.exec(m[1]); if (lh && !LH.test(lh[1])) lhBad.push(f + ': font: ' + m[1].trim()); }
    for (const m of t.matchAll(/(?<![\w-])font-size\s*:\s*([^;}]+)/g)) { const v = m[1].trim().replace(/\s*!important$/, ''); if (!fsOk(v)) fsBad.push(f + ': ' + v); }
    for (const m of t.matchAll(/calc\((\d*\.?\d+)px \* var\(--ts\)\)/g)) if (+m[1] < 12) small.push(f + ': ' + m[0]);
  }
  ok('every line height in ' + files.length + ' style files is --lh, --lh-read or --lh-head (or 0: no line box)', !lhBad.length, lhBad.slice(0, 8).join(' | '));
  ok('every text size in the style files is a type token, calc(Npx * var(--ts)), inherit or max(var(--t-xs), Nem)', !fsBad.length, fsBad.slice(0, 8).join(' | '));
  ok('no scaled text size in the style files starts under 12 px', !small.length, small.join(' | '));
  const probe = ['.a { line-height: 1.3; }', '.a { font: 600 var(--t-s)/1.2 var(--font-b); }'].filter(x => { const m = /line-height:\s*([^;}]+)|\)\/([^\s]+)/.exec(x); return LH.test((m[1] || m[2]).trim()); });
  ok('the line-height rule refuses a bare number in both forms (synthetic strings)', !probe.length, probe.join(' | '));
}

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
