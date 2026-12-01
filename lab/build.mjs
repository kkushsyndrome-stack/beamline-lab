// Assembles Beamline Lab into one page. Run: node build.mjs
// beamline-lab.html is the page to publish; preview.html wraps it the way the published page is wrapped.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), src = join(here, 'src');
const read = f => readFileSync(join(src, f), 'utf8');
const safe = (s, name) => { if (/<\/script/i.test(s)) throw new Error(name + ' contains a closing script tag'); return s; };

import { sources } from './tools/files.mjs';
const ORDER = sources();
const parts = [];
for (const f of ORDER) {
  if (!existsSync(join(src, f))) { console.log('  (no ' + f + ' yet)'); continue; }
  try { new Function(read(f)); } catch (e) { console.log('  LEFT OUT ' + f + ': ' + e.message); continue; }
  parts.push('// ---- ' + f + '\n' + safe(read(f), f));
  if (f === 'core.js') {
    // the question bank, as data
    const bankDir = join(here, 'bank');
    let bank = [];
    if (existsSync(bankDir)) for (const b of readdirSync(bankDir).filter(x => x.endsWith('.json')).sort()) bank = bank.concat(JSON.parse(readFileSync(join(bankDir, b), 'utf8')));
    parts.push("window.BL.VERSION = '2.0'; window.BL.BUILD = '" + new Date().toISOString().slice(0, 10) + "';");
    parts.push('// ---- question bank (' + bank.length + ' items)\nwindow.BL.BANK = ' + JSON.stringify(bank).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--') + ';');
  }
}
let page = read('page.html');
const put = (mark, text) => { if (page.indexOf(mark) < 0) throw new Error('missing ' + mark); page = page.split(mark).join(text); };
// the fonts, embedded as data so the page makes no network request (src/fonts: SIL Open Font License 1.1, see README.txt)
const fontDir = join(src, 'fonts');
const fonts = existsSync(join(fontDir, 'fonts.json')) ? JSON.parse(readFileSync(join(fontDir, 'fonts.json'), 'utf8')) : [];
const fontCss = '/* Barlow Semi Condensed: Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow). IBM Plex Sans: Copyright 2019 IBM Corp. IBM Plex Mono: Copyright 2017 IBM Corp. Licensed under the SIL Open Font License, Version 1.1 (http://scripts.sil.org/OFL). */' +
  fonts.map(f => "@font-face{font-family:'" + f.family + "';font-style:" + f.style + ';font-weight:' + f.weight + ';font-display:swap;src:url(data:font/woff2;base64,' +
    readFileSync(join(fontDir, f.file)).toString('base64') + ") format('woff2');unicode-range:" + f.range + '}').join('');
put('<!--__FONTS__-->', fonts.length ? '<style id="bl-fonts">' + fontCss + '</style>' : '');
put('/*__ENGINE__*/', safe(read('engine.js'), 'engine.js'));
put('/*__LEVELS__*/', safe(read('levels.js'), 'levels.js'));
put('/*__SCRIPTS__*/', parts.join('\n'));
// a host adapter kept on this machine only (local/host.html, not part of the source) goes at the top of the page that is
// published to a hosted viewer; the preview and the desktop program do not need it
const hostFile = join(here, 'local', 'host.html');
writeFileSync(join(here, 'beamline-lab.html'), (existsSync(hostFile) ? readFileSync(hostFile, 'utf8') : '') + page);
const wrapped = '<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + page + '</body></html>';
writeFileSync(join(here, 'preview.html'), wrapped);
// the desktop copy: one file that opens from disk in any modern browser, no server and no network needed
writeFileSync(join(here, 'Beamline-Lab-desktop.html'), wrapped.replace('<head>', '<head><title>Beamline Lab</title>'));
console.log('beamline-lab.html', (page.length / 1024).toFixed(1) + ' KB');
