// Text scale (v4): every HTML text size in lab/src scales with one custom property, --ts (1 by default).
//   1. the type tokens are products of --ts, --ts is 1 at the root, and html[data-text="110" | "125" | "150"] set it
//   2. DESIGN.md's type table gives the same pixel sizes as the tokens
//   3. no literal pixel text size comes back: font-size, the font shorthand and line-height in the style files
//      (src/styles/*.css) and page.html, in CSS strings and
//      in inline styles of src/*.js, src/mods/*.js and src/content/*.js must use a token (var(--t-xs) ...) or
//      calc(Npx * var(--ts)). A size computed in code ('font-size:' + n + 'px') counts too. Canvas text (ctx.font = ...) is
//      not seen by these patterns and is separate. The few places left alone are in the allow-list below, with exact counts.
//   4. the scanner itself, on labelled synthetic strings (it must flag the forms above and pass the scaled ones)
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
const scaled = v => v.replace(/var\(--t-[a-z0-9]+\s*,[^)]*\)/g, '').replace(/calc\([^()]*var\(--ts\)\)/g, '');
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
    "s.setProperty('font-size', '15px')", '<b style="font-size: 28px">', '.a { font: 12px/1.3 var(--font-b); }'];
  const pass = ['.a { font-size: var(--t-xs); }', '.a { font-size: var(--t-xs, 12px); }', '.a { font-size: calc(12.5px * var(--ts)); }',
    '.a { font: 600 calc(20px * var(--ts))/1 var(--font-b); }', '.a { font-size: max(var(--t-xs), .8em); }', "c.font = '12px ' + fb;",
    '.a { font-size: clamp(calc(40px * var(--ts)), 9vw, calc(72px * var(--ts))); }', '.a { line-height: 1.5; font: inherit; }',
    '@media print { .a { font-size: 10px; } }', '.a { font-size: .92em; }'];
  const f = flag.filter(s => scanText(s).length !== 1), p = pass.filter(s => scanText(s).length !== 0);
  ok('the scanner flags ' + flag.length + ' literal or computed pixel sizes (synthetic strings)', !f.length, f.join(' | '));
  ok('the scanner passes ' + pass.length + ' scaled, relative, canvas and print forms (synthetic strings)', !p.length, p.join(' | '));
}

// ------------------------------------------------------------------ 1. tokens and the data-text rules
const page = pageSource(), css = (page.split('</style>')[0] || '').replace(/\/\*[\s\S]*?\*\//g, '');
const root = (css.match(/:root\s*\{([^{}]*)\}/) || [])[1] || '';
const TOKENS = [['xs', 12], ['s', 13], ['m', 14], ['l', 16], ['xl', 19], ['2xl', 24], ['3xl', 30]];
ok('--ts is declared with the tokens (src/styles/00-tokens.css) and is 1', /(^|[;\s])--ts:\s*1;/.test(root));
const tokBad = TOKENS.filter(([k, px]) => !new RegExp('--t-' + k + ':\\s*calc\\(' + px + 'px \\* var\\(--ts\\)\\);').test(root));
ok('the seven type tokens are calc(Npx * var(--ts)) with 12 13 14 16 19 24 30 px', !tokBad.length, tokBad.map(t => '--t-' + t[0]).join(', '));
for (const [v, s] of [['110', '1.1'], ['125', '1.25'], ['150', '1.5']])
  ok('html[data-text="' + v + '"] sets --ts to ' + s, new RegExp('html\\[data-text="' + v + '"\\]\\s*\\{\\s*--ts:\\s*' + s.replace('.', '\\.') + ';?\\s*\\}').test(css));
const srcFiles = ['src/page.html', ...styles().map(f => 'src/' + f), ...['', 'mods', 'content'].flatMap(d => readdirSync(join(SRC, d)).filter(f => f.endsWith('.js')).sort().map(f => 'src/' + (d ? d + '/' : '') + f))];
const defs = [], tsDefs = [];
for (const f of srcFiles) {
  const t = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of t.matchAll(/--t-(xs|s|m|l|xl|2xl|3xl)\s*:\s*([^;}'"]+)/g)) defs.push(f + ' --t-' + m[1] + ': ' + m[2].trim());
  for (const m of t.matchAll(/--ts\s*:\s*([^;}'"]+)/g)) tsDefs.push(f + ' ' + m[1].trim());
}
ok('no other place redefines a type token', defs.length === 7 && defs.every(d => /calc\(\d+px \* var\(--ts\)\)$/.test(d)), defs.length + ' definitions' + (defs.length !== 7 ? ': ' + defs.join('; ') : ''));
ok('--ts is set only at the root and by the three data-text rules', tsDefs.length === 4, tsDefs.join('; '));
ok('the body text takes its size from a token', /\nbody \{[^}]*font-size: var\(--t-m\)/.test(css));

// ------------------------------------------------------------------ 2. DESIGN.md's type table
{
  const design = read('DESIGN.md'), rows = {};
  for (const m of design.matchAll(/^\| `--t-(xs|s|m|l|xl|2xl|3xl)` \| (\d+) \|/gm)) rows[m[1]] = +m[2];
  const wrong = TOKENS.filter(([k, px]) => rows[k] !== px);
  ok('DESIGN.md gives the same pixel size as the page for each of the seven tokens', !wrong.length, wrong.map(w => '--t-' + w[0] + ' ' + rows[w[0]] + ' (page ' + w[1] + ')').join(', '));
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
  ok('the scaled sizes are in place (calc(Npx * var(--ts)) at least 75 times)', scaledCount >= 75, scaledCount + ' found');
}

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
