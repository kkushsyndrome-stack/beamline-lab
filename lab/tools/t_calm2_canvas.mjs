// Calm stage 2: every picture has a name (WCAG 1.1.1, non-text content).   node tools/t_calm2_canvas.mjs [--list]
// Opens every route the way t_w1_paint.mjs does (every section, set-up, module, tutorial, assignment and bench experiment) and
// lists each canvas that is not hidden and has no name: a name is role="img" with a non-empty aria-label or aria-labelledby, or,
// for a canvas that cannot be reached by keyboard, a non-empty aria-label. A focusable canvas (tabindex) needs both.
//   1. Every canvas made through BL.ui.stage (class ui-stage-canvas) or BL.Chart (inside .chart) must be named: zero allowed.
//      Both give a canvas a name of their own when the caller gives none ("<page name> picture", "<page name> chart").
//   2. Any other canvas (a raw createElement('canvas') in a page, or a WebGL canvas) is counted. The count may fall; it fails
//      if it grows beyond UNNAMED_ALLOWED. When it falls, lower the number. Offenders are printed by route and file.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boot } from './dom.mjs';

const UNNAMED_ALLOWED = 27;     // raw canvases with no name, over every route, 24 Dec 2026: geom.js 25, qa.js 2 (#qa-wl-canvas); imaging.js 0. Lower it as they are named.

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '..', 'src');
const files = [];
(function walk(d) { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.js$/.test(f.name)) files.push(p); } })(src);
const code = new Map(files.map(f => [f, readFileSync(f, 'utf8')]));
const rel = p => p.slice(src.length - 3).replace(/\\/g, '/');

const listOnly = process.argv.includes('--list');
const app = boot({ mods: 'all', content: 'all', quiet: true, observers: true }), BL = app.BL;
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + (e.error && e.error.message)).join('\n')); process.exit(1); }
const routes = new Set();
for (const s of BL.sections()) if (BL.views[s.id]) routes.add(s.id);
for (const v of Object.keys(BL.PRESETS || {})) for (const p of BL.PRESETS[v]) routes.add(v + '-' + p.id);
for (const m of BL.MODULES || []) routes.add('module-' + m.id);
if (BL.views.tutorial) for (const t of BL.TUTORIALS || []) routes.add('tutorial-' + t.id);
for (const a of BL.ASSIGNMENTS || []) routes.add('assignment-' + a.id);
for (const s of BL.SCENES || []) routes.add('bench-' + s.id);

const named = c => {
  const el = c.el, label = (el.getAttribute('aria-label') || '').trim(), by = (el.getAttribute('aria-labelledby') || '').trim();
  const role = el.getAttribute('role');
  // an image of the kit (ui.stage.image) that takes the pointer or keys is a group too: it must have a label and a description with words in it
  if (role === 'group' && el.classList.contains('img-px')) { const d = el.ownerDocument.getElementById((el.getAttribute('aria-describedby') || '').trim().split(/\s+/)[0]); return !!label && !!d && !!d.textContent.trim(); }
  return (role === 'img' || (role === 'group' && el.classList.contains('ui-stage-canvas'))) && !!(label || by);      // a stage that takes the pointer or keys is a named group, not an image
};
// where a canvas is made: the files that mention its id (digits at the end are made at run time), else the section's own file
function whereFrom(c, route) {
  const id = String(c.id || '').replace(/\d+$/, '');
  const hit = [];
  if (id.length > 3) for (const [f, t] of code) if (t.indexOf(id) >= 0) hit.push(rel(f));
  if (hit.length) return hit.slice(0, 3).join(', ');
  const sec = route.split('-')[0], own = [...code.keys()].find(f => new RegExp('[\\\\/](' + sec + '|' + sec.replace(/[^a-z0-9]/g, '') + ')\\.js$').test(f));
  return own ? rel(own) + ' (by route)' : '(file not found)';
}

// the colour bar beside an image is hidden from a screen reader: the image's own description gives its range
const isBar = c => c.el.classList.contains('img-map') && c.el.getAttribute('aria-hidden') === 'true';

let total = 0, gl = 0, hiddenN = 0, ownNamed = 0, bars = 0;
const bad = [], own = [];
for (const r of routes) {
  try { app.visit(r); app.pump(6); await app.sleep(20); app.pump(4); }
  catch (e) { bad.push({ r, why: 'the page threw: ' + e.message, where: '' }); continue; }
  for (const c of app.canvasReport()) {
    total++;
    if (c.hidden) { hiddenN++; continue; }
    if (isBar(c)) { bars++; continue; }
    const isGl = c.kinds.some(k => /webgl/i.test(k)); if (isGl) gl++;
    const madeByKit = c.el.classList.contains('ui-stage-canvas') || !!c.el.closest('.chart') || !!c.el.closest('.img-host');
    // the colour bar beside a kit image (ui.stage.image) says nothing the image's own words do not: it is hidden from a screen reader, and must be
    if (c.el.classList.contains('img-map') && c.el.getAttribute('aria-hidden') === 'true') { hiddenN++; continue; }
    if (named(c)) { if (madeByKit) ownNamed++; continue; }
    (madeByKit ? bad : own).push({ r, why: (madeByKit ? 'stage or chart canvas' : isGl ? 'WebGL canvas' : 'canvas') + ' ' + (c.id ? '#' + c.id : '(no id)') + (c.el.getAttribute('tabindex') !== null ? ', focusable' : ''), where: whereFrom(c, r) });
  }
}

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
console.log(routes.size + ' routes, ' + total + ' canvases (' + hiddenN + ' inside hidden elements and ' + bars + ' colour bars, left out; ' + gl + ' WebGL).');
check(bad.length === 0, 'every stage and chart canvas has a name (' + bad.length + ' without)');
for (const b of bad) console.log('  #' + b.r + '  ' + b.why + '  ' + b.where);
const by = {}; for (const o of own) { const k = o.where; (by[k] = by[k] || []).push(o); }
check(own.length <= UNNAMED_ALLOWED, own.length + ' other visible canvases have no name (allowed: ' + UNNAMED_ALLOWED + ')');
if (own.length > UNNAMED_ALLOWED || listOnly) for (const k of Object.keys(by).sort()) console.log('  ' + k + ': ' + by[k].map(o => '#' + o.r + ' ' + o.why).slice(0, 6).join('; ') + (by[k].length > 6 ? ' ... ' + by[k].length + ' in all' : ''));
if (own.length < UNNAMED_ALLOWED) console.log('note: fewer than allowed: lower UNNAMED_ALLOWED in this file to ' + own.length);
console.log(fail ? '\n' + fail + ' checks FAILED' : '\nall checks passed');
process.exit(fail ? 1 : 0);
