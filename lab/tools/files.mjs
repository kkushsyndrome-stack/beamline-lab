// The one list of source files, in load order. build.mjs and tools/dom.mjs both use it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const lab = join(dirname(fileURLToPath(import.meta.url)), '..');
export const src = join(lab, 'src');
export const BASE = ['core.js', 'ui.js', 'gl.js', 'gl_scene.js', 'studio.js', 'import.js', 'spectra.js', 'bench.js', 'panels.js', 'labs.js', 'linac.js', 'chamber.js', 'quiz.js', 'drills.js', 'assign.js', 'syllabus.js', 'data.js', 'challenges.js'];
const dir = d => (existsSync(join(src, d)) ? readdirSync(join(src, d)).filter(f => f.endsWith('.js')).sort().map(f => d + '/' + f) : []);
// the style sheet is kept as files: src/styles/*.css in name order (tokens first; a later file wins at equal specificity).
export function styles() { return existsSync(join(src, 'styles')) ? readdirSync(join(src, 'styles')).filter(f => f.endsWith('.css')).sort().map(f => 'styles/' + f) : []; }
// the style files joined as build.mjs puts them into the page: each under a line that names it, line for line
export function styleSheet() {
  return styles().map(f => {
    const s = readFileSync(join(src, f), 'utf8');
    if (/<\/style/i.test(s)) throw new Error(f + ' contains a closing style tag');
    return '/* ---- ' + f + ' */\n' + s.replace(/\r?\n$/, '');
  }).join('\n');
}
// src/page.html with the style files in place of their mark: the page as the build ships it, before the scripts go in.
// Tests that read the style sheet read this.
export function pageSource() { return readFileSync(join(src, 'page.html'), 'utf8').replace('/*__STYLES__*/', () => styleSheet()); }
// base files, then src/mods/*.js, then src/content/*.js, then app.js (which starts the program)
export function sources() { return BASE.filter(f => existsSync(join(src, f))).concat(dir('mods'), dir('content'), ['app.js']); }
