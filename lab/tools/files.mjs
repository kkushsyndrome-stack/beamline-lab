// The one list of source files, in load order. build.mjs and tools/dom.mjs both use it.
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const lab = join(dirname(fileURLToPath(import.meta.url)), '..');
export const src = join(lab, 'src');
export const BASE = ['core.js', 'ui.js', 'gl.js', 'gl_scene.js', 'import.js', 'spectra.js', 'bench.js', 'panels.js', 'labs.js', 'linac.js', 'chamber.js', 'quiz.js', 'drills.js', 'assign.js', 'syllabus.js', 'data.js', 'challenges.js'];
const dir = d => (existsSync(join(src, d)) ? readdirSync(join(src, d)).filter(f => f.endsWith('.js')).sort().map(f => d + '/' + f) : []);
// the style sheets kept as their own files: src/styles/*.css in name order. build.mjs puts them at the end of the page's style
// sheet, after everything in src/page.html, so at equal specificity they win over the rules there.
export function styles() { return existsSync(join(src, 'styles')) ? readdirSync(join(src, 'styles')).filter(f => f.endsWith('.css')).sort().map(f => 'styles/' + f) : []; }
// base files, then src/mods/*.js, then src/content/*.js, then app.js (which starts the program)
export function sources() { return BASE.filter(f => existsSync(join(src, f))).concat(dir('mods'), dir('content'), ['app.js']); }
