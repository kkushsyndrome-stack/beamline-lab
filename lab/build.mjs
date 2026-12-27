// Assembles Beamline Lab into one page. Run: node build.mjs
// beamline-lab.html is the page to publish; preview.html wraps it the way the published page is wrapped.
// Each source file runs in its own try block, so an error while one file loads is recorded (window.BL_LOAD_ERRORS, read
// by core.js as BL.loadErrors) and the files after it, app.js included, still run. A file that does not parse is left out
// and the build exits with code 1 (the pages are still written, for a look at what is there).
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
const here = dirname(fileURLToPath(import.meta.url)), src = join(here, 'src');
const read = f => readFileSync(join(src, f), 'utf8');
const safe = (s, name) => { if (/<\/script/i.test(s)) throw new Error(name + ' contains a closing script tag'); return s; };
const parses = (code, name) => { try { new vm.Script(code, { filename: name }); return null; } catch (e) { return e; } };
// one file, isolated: an error at load is recorded with the file's name and does not stop the files after it
const isolate = (f, code) => '// ---- ' + f + '\ntry {\n' + code + '\n} catch (e) { (window.BL_LOAD_ERRORS = window.BL_LOAD_ERRORS || []).push({ file: ' + JSON.stringify(f) +
  ', message: String(e && e.message ? e.message : e) }); try { console.error(' + JSON.stringify('Beamline Lab: ' + f + ' did not load') + ', e); } catch (e2) { /* no console */ } }';

import { sources, styleSheet } from './tools/files.mjs';
const ORDER = sources();
// A pinned, self-contained browser bundle. Normal builds need only Node. The page
// leaves it compressed until a Studio view is requested. Keep the digest in code,
// separate from the inert data, so a damaged payload never runs as a script.
const vendor = name => readFileSync(join(here, 'vendor', 'studio', name));
const studio = vendor('babylon.min.js');
const studioHash = createHash('sha256').update(studio).digest('hex');
if (studioHash !== vendor('babylon.sha256').toString().trim()) throw new Error('Studio bundle checksum mismatch. See vendor/studio.');
const compressedStudio = gzipSync(studio, { level: 9 });
// zlib writes the host OS to byte 9. Use the portable value from RFC 1952
// so identical inputs on Windows and Linux produce the same page checksums.
compressedStudio[9] = 255;
const studioLicence = ['NOTICE.babylon.txt', 'LICENSE.babylon.txt', 'LICENSE.esbuild.txt']
  .map(f => safe(vendor(f).toString('utf8'), f)).join('\n\n');
// the program's version, kept in one place (lab/VERSION); tools/t_release.mjs checks the installer and documents agree
const VERSION = readFileSync(join(here, 'VERSION'), 'utf8').trim();
if (!/^\d+\.\d+(\.\d+)?$/.test(VERSION)) throw new Error('lab/VERSION must hold a version such as 2.1');
// the benchmark registry (lab/validation/benchmarks.json), embedded as data for the Validation centre
const benchFile = join(here, 'validation', 'benchmarks.json');
const BENCH = existsSync(benchFile) ? JSON.parse(readFileSync(benchFile, 'utf8')) : null;
// the search index (src/mods/search.js: a word index over lesson text, tutorials and question stems, plus the sections and set-ups
// with their keywords), made by loading the sources in the stand-in browser of tools/dom.mjs. If that fails the page is still
// built: the program makes the same index when the palette is first opened.
let searchIndex = '';
try {
  const { boot } = await import('./tools/dom.mjs');
  const realErr = console.error;
  const app = boot({ mods: 'all', content: 'all', start: false, quiet: true });
  console.error = realErr;
  if (!globalThis.BL || !globalThis.BL.search || !globalThis.BL.search.exportIndex) throw new Error('the search file did not load');
  searchIndex = globalThis.BL.search.exportIndex();
  JSON.parse(searchIndex);
  console.log('  search index ' + (searchIndex.length / 1024).toFixed(0) + ' KB');
  void app;
} catch (e) { searchIndex = ''; console.log('  (no search index: ' + (e && e.message ? e.message : e) + ')'); }
const parts = [], leftOut = [];
for (const f of ORDER) {
  if (!existsSync(join(src, f))) { console.log('  (no ' + f + ' yet)'); if (f === 'app.js') leftOut.push(f); continue; }
  const source = f === 'studio.js' ? read(f).replace('__STUDIO_SHA256__', studioHash) : read(f);
  const code = safe(source, f), part = isolate(f, code);
  const err = parses(code, f) || parses(part, f);
  if (err) { console.log('  LEFT OUT ' + f + ': ' + err.message); leftOut.push(f); continue; }
  parts.push(part);
  if (f === 'core.js') {
    // the question bank, as data
    const bankDir = join(here, 'bank');
    let bank = [];
    if (existsSync(bankDir)) for (const b of readdirSync(bankDir).filter(x => x.endsWith('.json')).sort()) bank = bank.concat(JSON.parse(readFileSync(join(bankDir, b), 'utf8')));
    parts.push(isolate('(version)', "window.BL.VERSION = '" + VERSION + "'; window.BL.BUILD = '" + new Date().toISOString().slice(0, 10) + "';"));
    if (BENCH) parts.push(isolate('(benchmark registry)', 'window.BL.BENCHMARKS = ' + JSON.stringify(BENCH).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--') + ';'));
    if (searchIndex) parts.push(isolate('(search index)', 'window.BL.SEARCH_INDEX = ' + JSON.stringify(searchIndex).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--') + ';'));
    parts.push(isolate('(question bank, ' + bank.length + ' items)', 'window.BL.BANK = ' + JSON.stringify(bank).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--') + ';'));
  }
}
// if the program did not start at all (core.js or app.js failed), say so on the page instead of leaving it blank
parts.push('// ---- start check\n(function () { if (window.BL && window.BL.started) return; var v = document.getElementById("view"), e = window.BL_LOAD_ERRORS || []; if (!v) return;' +
  ' v.textContent = "Beamline Lab could not start." + (e.length ? " These parts did not load: " + e.map(function (x) { return x.file + " (" + x.message + ")"; }).join("; ") + "." : ""); })();');
const joined = parts.join('\n');
const bad = parses(joined, 'scripts');
if (bad) { console.log('  THE JOINED SCRIPT DOES NOT PARSE: ' + bad.message); leftOut.push('(joined script)'); }
let page = read('page.html');
const put = (mark, text) => { if (page.indexOf(mark) < 0) throw new Error('missing ' + mark); page = page.split(mark).join(text); };
// the fonts, embedded as data so the page makes no network request (src/fonts: SIL Open Font License 1.1, see README.txt)
const fontDir = join(src, 'fonts');
const fonts = existsSync(join(fontDir, 'fonts.json')) ? JSON.parse(readFileSync(join(fontDir, 'fonts.json'), 'utf8')) : [];
const fontCss = '/* Barlow Semi Condensed: Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow). IBM Plex Sans: Copyright 2019 IBM Corp. IBM Plex Mono: Copyright 2017 IBM Corp. Licensed under the SIL Open Font License, Version 1.1 (http://scripts.sil.org/OFL). */' +
  fonts.map(f => "@font-face{font-family:'" + f.family + "';font-style:" + f.style + ';font-weight:' + f.weight + ';font-display:swap;src:url(data:font/woff2;base64,' +
    readFileSync(join(fontDir, f.file)).toString('base64') + ") format('woff2');unicode-range:" + f.range + '}').join('');
put('<!--__FONTS__-->', fonts.length ? '<style id="bl-fonts">' + fontCss + '</style>' : '');
// the style sheet: src/styles/*.css joined in name order (tools/files.mjs)
put('/*__STYLES__*/', styleSheet());
put('<!--__STUDIO__-->', '<script type="application/octet-stream" id="bl-studio-data">' +
  compressedStudio.toString('base64') + '</script>\n<script type="text/plain" id="bl-studio-licence">' +
  studioLicence + '</script>');
put('/*__ENGINE__*/', safe(read('engine.js'), 'engine.js'));
put('/*__LEVELS__*/', safe(read('levels.js'), 'levels.js'));
put('/*__SCRIPTS__*/', joined);
// a host adapter kept on this machine only (local/host.html, not part of the source) goes at the top of the page that is
// published to a hosted viewer; the preview and the desktop program do not need it
const hostFile = join(here, 'local', 'host.html');
// BL_OUT=<folder> writes the three pages into that folder instead of lab/: a check build that leaves the pages in lab/ alone, so
// several people can build from the same sources at once
const out = process.env.BL_OUT ? resolve(process.env.BL_OUT) : here;
if (out !== here) mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'beamline-lab.html'), (existsSync(hostFile) ? readFileSync(hostFile, 'utf8') : '') + page);
const wrapped = '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + page + '</body></html>';
writeFileSync(join(out, 'preview.html'), wrapped);
// the desktop copy: one file that opens from disk in any modern browser, no server and no network needed
writeFileSync(join(out, 'Beamline-Lab-desktop.html'), wrapped.replace('<head>', '<head><title>Beamline Lab</title>'));
console.log('beamline-lab.html', (page.length / 1024).toFixed(1) + ' KB');
if (leftOut.length) {
  console.log('BUILD INCOMPLETE: ' + leftOut.length + ' file(s) left out: ' + leftOut.join(', ') + '. The pages were written but must not be released.');
  process.exitCode = 1;
}
