// Makes src/mods/a_meta.js: the facts of the 43 sections, their glyphs and the small lit window that shows a glyph on a stage plate.
//   node tools/make_meta.mjs            writes src/mods/a_meta.js (the same bytes every time; LF line ends, no date)
//   node tools/make_meta.mjs --check    writes nothing; exits 1 when the file on disk is not what a fresh run gives
// Inputs, both tracked, never read from briefs/: tools/meta/sections.json (the nine groups and the 43 sections) and
// tools/meta/glyphs.json (the 43 glyphs, drawn in the icon grammar of ui.js: 24 x 24, round caps and joins).
// Takes under a second. Next step: node build.mjs, or node tools/t_v4_meta.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LAB = join(dirname(fileURLToPath(import.meta.url)), '..');
export const INPUTS = ['tools/meta/sections.json', 'tools/meta/glyphs.json'];
export const OUTPUT = 'src/mods/a_meta.js';
const MAX_BLURB = 110, MAX_GROUP_SHORT = 10;

// a file as text with LF line ends, so a checkout with CRLF gives the same bytes and the same hash
const text = p => readFileSync(join(LAB, p), 'utf8').replace(/\r\n?/g, '\n');
const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);

// the rules the data must meet; a break stops the run with every message
export function problems(sj, gj) {
  const bad = [];
  const gids = sj.groups.map(g => g.id), sids = sj.sections.map(s => s.id);
  if (new Set(gids).size !== gids.length) bad.push('a group id is used twice');
  if (gids.length !== 9) bad.push('there are ' + gids.length + ' groups, not 9');
  const shorts = sj.groups.map(g => g.short);
  if (new Set(shorts).size !== shorts.length) bad.push('two groups share a short name');
  for (const g of sj.groups) if (!g.title || !g.short || g.short.length > MAX_GROUP_SHORT) bad.push('group ' + g.id + ': title missing, or short name missing or over ' + MAX_GROUP_SHORT + ' characters');
  if (sj.sections.length !== 43) bad.push('there are ' + sj.sections.length + ' sections, not 43');
  if (new Set(sids).size !== sids.length) bad.push('a section id is used twice');
  for (const s of sj.sections) {
    const at = 'section ' + s.id + ': ';
    if (!gids.includes(s.group)) bad.push(at + 'unknown group ' + s.group);
    for (const k of ['title', 'short', 'kind', 'blurb']) if (typeof s[k] !== 'string' || !s[k]) bad.push(at + k + ' missing');
    if (typeof s.blurb === 'string' && s.blurb.length > MAX_BLURB) bad.push(at + 'blurb is ' + s.blurb.length + ' characters, over ' + MAX_BLURB);
    if (!Array.isArray(s.keywords)) bad.push(at + 'keywords missing');
    if (!Number.isInteger(s.setups) || !Number.isInteger(s.missions) || typeof s.has3d !== 'boolean') bad.push(at + 'setups, missions or has3d missing');
    const g = gj[s.id];
    if (!g || !Array.isArray(g.els) || !g.els.length) bad.push(at + 'no glyph');
    else if (g.els.filter(e => e[1] && e[1].class === 'a').length > 1) bad.push(at + 'more than one accent element');
    else for (const e of g.els) for (const k of Object.keys(e[1])) if (/^(stroke|color|style|opacity|fill-opacity|stroke-opacity)/.test(k) || (k === 'fill' && e[1][k] !== 'currentColor')) bad.push(at + 'a glyph element carries its own ' + k);
  }
  for (const id of Object.keys(gj)) if (!sids.includes(id)) bad.push('glyph ' + id + ' belongs to no section');
  return bad;
}

// the program text that goes into a_meta.js: the data as JSON, then the functions
const CODE = String.raw`
  const BL = window.BL, NS = 'http://www.w3.org/2000/svg';
  const freeze = o => { for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object') freeze(o[k]); return Object.freeze(o); };
  freeze(GROUPS); freeze(SECTIONS);
  const byId = {}; for (const s of SECTIONS) byId[s.id] = s;
  const byGroup = {}; for (const g of GROUPS) byGroup[g.id] = g;

  // BL.meta(id): the facts of one section, or null. The facts are frozen; the list is in sidebar order (areas, then each area's order).
  BL.meta = function (id) { return Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null; };
  BL.meta.all = function () { return SECTIONS.slice(); };
  BL.meta.group = function (g) { return Object.prototype.hasOwnProperty.call(byGroup, g) ? byGroup[g] : null; };
  BL.meta.groups = function () { return GROUPS.slice(); };

  // ---- glyphs. 24 x 24 box, round caps and joins, drawn in currentColor; at most one element carries the class "a" (the accent).
  // The line is the same width on screen at every size: 1.8 px below 40 px, 2 px from 40, 2.5 px from 96. The stroke attribute is in
  // box units, so it is the screen width times 24 over the size.
  const screenStroke = size => (size >= 96 ? 2.5 : size >= 40 ? 2 : 1.8);
  const NEUTRAL = [['rect', { x: 4.5, y: 4.5, width: 15, height: 15, rx: 3 }], ['circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor', class: 'a' }]];
  const noted = {};
  BL.glyph = function (id, o) {
    o = o || {};
    const size = o.size > 0 ? o.size : 24, g = Object.prototype.hasOwnProperty.call(GLYPHS, id) ? GLYPHS[id] : null;
    if (!g && !noted[id]) { noted[id] = true; try { console.info('Beamline Lab: no glyph for "' + id + '", so the neutral one is drawn.'); } catch (e) { /* no console */ } }
    const svg = document.createElementNS(NS, 'svg'), at = { viewBox: '0 0 24 24', width: size, height: size, class: 'gl', fill: 'none', stroke: 'currentColor',
      'stroke-width': +(screenStroke(size) * 24 / size).toFixed(4), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-glyph': g ? id : 'neutral' };
    for (const k of Object.keys(at)) svg.setAttribute(k, String(at[k]));
    if (o.label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', o.label); } else { svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); }
    for (const e of g || NEUTRAL) { const el = document.createElementNS(NS, e[0]); for (const k of Object.keys(e[1])) el.setAttribute(k, String(e[1][k])); svg.appendChild(el); }
    return svg;
  };

  // ---- the lit window: a stage plate (stage colours in both themes, bezel, faint grid, radius --r) with the glyph in stage ink and
  // its accent element in the stage accent. Sizes of the specification: 36, 40, 56, 148, 168 (the glyph takes about two thirds, a little more on the large plates).
  const INNER = { 36: 22, 40: 24, 56: 36, 148: 104, 168: 118 };
  BL.litWindow = function (id, o) {
    o = o || {};
    const size = o.size > 0 ? o.size : 56, inner = INNER[size] || Math.round(size * 0.66);
    const el = document.createElement('span');
    el.className = 'gl-lit' + (size <= 56 ? ' gl-lit-s' : ' gl-lit-l');
    el.setAttribute('style', '--lw: ' + size + 'px');
    el.setAttribute('data-size', String(size));
    if (o.label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', o.label); } else el.setAttribute('aria-hidden', 'true');
    el.appendChild(BL.glyph(id, { size: inner }));
    return el;
  };
`;

export function generate(over) {
  over = over || {};   // (the test hands in changed input text to prove that a change is seen)
  const sraw = over.sections !== undefined ? over.sections : text(INPUTS[0]), graw = over.glyphs !== undefined ? over.glyphs : text(INPUTS[1]);
  const sj = JSON.parse(sraw), gj = JSON.parse(graw);
  const bad = problems(sj, gj);
  if (bad.length) throw new Error('make_meta: the inputs break the rules:\n  ' + bad.join('\n  '));
  // facts in the order of the sidebar: areas in the order of the groups, then the order of the file (which is each area's order)
  const groups = sj.groups.map(g => ({ id: g.id, title: g.title, short: g.short }));
  const sections = [];
  for (const g of groups) for (const s of sj.sections) if (s.group === g.id) sections.push({ id: s.id, group: s.group, title: s.title, short: s.short, kind: s.kind, blurb: s.blurb, keywords: s.keywords.slice(), setups: s.setups, missions: s.missions, has3d: s.has3d });
  const glyphs = {};
  for (const s of sections) glyphs[s.id] = gj[s.id].els.map(e => [e[0], e[1]]);
  const data = (name, v) => '  const ' + name + ' = ' + JSON.stringify(v) + ';\n';
  return '// Generated by tools/make_meta.mjs from tools/meta/sections.json and tools/meta/glyphs.json. Do not edit this file: change an input and run the tool again.\n'
    + '// inputs sha256 (first 16): sections.json ' + sha(sraw) + ', glyphs.json ' + sha(graw) + '\n'
    + '// BL.meta(id), BL.meta.all(), BL.meta.group(g), BL.meta.groups(), BL.glyph(id, { size, label }), BL.litWindow(id, { size, label }).\n'
    + '(function () {\n  \'use strict\';\n'
    + data('GROUPS', groups) + data('SECTIONS', sections) + data('GLYPHS', glyphs)
    + CODE.replace(/^\n/, '') + '})();\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = generate(), path = join(LAB, OUTPUT);
  let cur = null; try { cur = readFileSync(path, 'utf8').replace(/\r\n?/g, '\n'); } catch (e) { /* not there yet */ }
  if (process.argv.includes('--check')) {
    if (cur === out) { console.log('a_meta.js is current'); process.exit(0); }
    console.log('a_meta.js is not what tools/make_meta.mjs gives from its inputs: run  node tools/make_meta.mjs'); process.exit(1);
  }
  if (cur === out) console.log(OUTPUT + ' unchanged (' + out.length + ' bytes)');
  else { writeFileSync(path, out); console.log('wrote ' + OUTPUT + ' (' + out.length + ' bytes)'); }
}
