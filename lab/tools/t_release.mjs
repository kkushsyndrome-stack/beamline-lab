// Release checks: one version everywhere, the page needs no network, and the release files match their checksums.
//   node tools/t_release.mjs
// 1. lab/VERSION is the one place the version is set. The installer sources, the change log's latest entry and the
//    guides' setup file name must agree with it, and so must the built pages when they exist.
// 2. Offline: no source file and no built page loads anything from the network (no script or style from a URL, no
//    fetch, no XMLHttpRequest, no WebSocket, no sendBeacon, no importScripts).
// 3. If lab/dist/SHA256SUMS exists, every file it lists is present and has that sha256.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { lab, sources } from './files.mjs';

let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
const read = p => readFileSync(join(lab, p), 'utf8');
const repo = join(lab, '..');

// ---- 1. one version
const V = read('VERSION').trim();
check('lab/VERSION holds a version', /^\d+\.\d+(\.\d+)?$/.test(V), V);
const V4 = (V.split('.').concat(['0', '0', '0'])).slice(0, 4).join('.');
check('installer/Common.cs', read('installer/Common.cs').includes('Version = "' + V + '"'));
for (const f of ['installer/Launcher.cs', 'installer/Setup.cs']) check(f + ' assembly versions', (read(f).match(/Assembly(File)?Version\("([^"]+)"\)/g) || []).every(m => m.includes('"' + V4 + '"')) && /AssemblyVersion/.test(read(f)), V4);
check('installer/app.manifest', read('installer/app.manifest').includes('version="' + V4 + '"'));
check('make-installer.ps1 reads lab/VERSION', /Join-Path \$lab 'VERSION'/.test(read('installer/make-installer.ps1')));
check('build.mjs reads lab/VERSION and stamps nothing else', /join\(here, 'VERSION'\)/.test(read('build.mjs')) && !/BL\.VERSION = '\d/.test(read('build.mjs')));
const log = readFileSync(join(repo, 'CHANGELOG.md'), 'utf8'), top = (log.match(/^## (?!Unreleased)(\S+)/m) || [])[1];
check('CHANGELOG.md latest entry is this version', top === V, 'latest ' + top);
for (const f of ['docs/USER_GUIDE.md', 'docs/EDUCATOR_GUIDE.md']) {
  const t = readFileSync(join(repo, f), 'utf8'), names = t.match(/BeamlineLab-Setup-[\d.]+\.exe/g) || [];
  check(f + ' names this version\'s setup', names.every(n => n === 'BeamlineLab-Setup-' + V + '.exe'), names.join(', ') || 'no setup named');
}
for (const p of ['beamline-lab.html', 'preview.html', 'Beamline-Lab-desktop.html']) {
  if (!existsSync(join(lab, p))) { console.log('note ' + p + ' not built; run node build.mjs first to check it'); continue; }
  const m = read(p).match(/BL\.VERSION = '([^']+)'/);
  check(p + ' is stamped with this version', m && m[1] === V, m ? m[1] : 'no stamp');
}

// ---- 2. offline
const NET = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\s*\(|\bnew\s+(XMLHttpRequest|WebSocket|EventSource)\b/;
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const offenders = [];
for (const f of sources().concat(['engine.js', 'levels.js'])) {
  const p = join(lab, 'src', f);
  if (!existsSync(p)) continue;
  if (NET.test(strip(readFileSync(p, 'utf8')))) offenders.push(f);
}
check('no source file calls the network', offenders.length === 0, offenders.join(', '));
const REMOTE = /<script[^>]+src\s*=\s*["']?https?:|<link[^>]+href\s*=\s*["']?https?:[^>]*(stylesheet|preload|modulepreload)|<link[^>]+(stylesheet|preload)[^>]*href\s*=\s*["']?https?:|url\(\s*["']?https?:|@import\s+(url\()?["']?https?:|<img[^>]+src\s*=\s*["']?https?:|<iframe[^>]+src\s*=\s*["']?https?:/i;
for (const p of ['beamline-lab.html', 'Beamline-Lab-desktop.html']) {
  if (!existsSync(join(lab, p))) continue;
  const t = read(p), m = t.match(REMOTE);
  check(p + ' loads nothing from the network', !m, m ? m[0].slice(0, 80) : (t.length / 1e6).toFixed(2) + ' MB, self-contained');
}

// ---- 3. release checksums
const sums = join(lab, 'dist', 'SHA256SUMS');
if (existsSync(sums)) {
  for (const line of readFileSync(sums, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const [hash, name] = line.trim().split(/\s+\*?/);
    const p = join(lab, 'dist', name);
    if (!existsSync(p)) { check('dist/' + name + ' present', false); continue; }
    const got = createHash('sha256').update(readFileSync(p)).digest('hex');
    check('dist/' + name + ' matches SHA256SUMS', got === hash.toLowerCase(), got.slice(0, 16) + '...');
  }
} else console.log('note no lab/dist/SHA256SUMS: release checksums not checked (the release step writes it)');
const stale = existsSync(join(lab, 'dist')) ? readdirSync(join(lab, 'dist')).filter(f => /^BeamlineLab-Setup-.*\.exe$/.test(f) && f !== 'BeamlineLab-Setup-' + V + '.exe') : [];
if (stale.length) console.log('note older setup files in lab/dist (not released with this version): ' + stale.join(', '));

console.log(failures ? failures + ' failed' : 'all release checks passed');
process.exit(failures ? 1 : 0);
