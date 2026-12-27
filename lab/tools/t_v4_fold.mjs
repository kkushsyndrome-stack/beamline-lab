// The first-view rule of the workbench, for the 31 labs (the 29 sections of kind simulator,
// beams and uncert), in a real browser on the built page (lab/beamline-lab.html):
//   1440 x 900, default sidebar, after the lab's primary action (wb.primary(); at first view where there is none), the page at
//     its top: the toolbar's top, the whole stage and the first row of the read-out strip lie inside the window, and the stage
//     covers at least half of the view below the top bar (stage area >= half of view width x (window height - top bar)).
//   375 x 812, the page scrolled so the toolbar meets the top bar: the toolbar, at least 240 px of the first picture of the stage
//     body and the lead read-out lie inside the window (above the bottom bar).
// Known failures are one file a section, tools/v4_fold_known/<section>.json: { "section", "known": [{ "route", "size", "reason" }] }.
// A failure not listed fails the test; a listed entry that passes fails it too (remove the entry), so the lists only shrink.
//   node tools/t_v4_fold.mjs [--only <regex of sections>] [--setups] [--shard 1/12]
// --setups includes every visible setup. --shard takes every nth route at both sizes, starting at the given 1-based index.
// About 7 minutes for the 31 labs at the two sizes. Expected output: one line a failure, then "ok: all N checks" or "FAILED: k of N checks".
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

export const LABS = ['bench', 'linac', 'machines', 'accel', 'geom', 'chamber', 'detectors', 'particles', 'mrl', 'beams', 'tank', 'dosimetry',
  'mu', 'small', 'kv', 'qa', 'tps', 'mlc', 'motion', 'radbio', 'xray', 'iq', 'ct', 'nm', 'mrphys', 'imaging', 'brachy', 'hpfield', 'hpdose', 'shielding', 'uncert'];
export const SIZES = ['1440x900', '375x812'];
export const FOLD_PARTS = 12;
export function setupRoutes(labs, presets) {
  return labs.flatMap(s => [s, ...(presets[s] || []).filter(p => !p.hidden).map(p => s + '-' + p.id)]);
}
export function foldPart(routes, spec) {
  if (spec === null) return routes;
  const m = /^(\d+)\/(\d+)$/.exec(spec);
  if (!m || +m[1] < 1 || +m[1] > +m[2] || +m[2] > routes.length) throw new Error('Invalid or empty fold shard: ' + spec);
  return routes.filter((_, i) => i % +m[2] === +m[1] - 1);
}
const KNOWN_DIR = join(lab, 'tools', 'v4_fold_known');

// the known failures: every lab has its file, and an entry names a route of that lab, one of the two sizes and a reason
export function readKnown() {
  const out = new Map(), notes = [];
  for (const s of LABS) {
    const f = join(KNOWN_DIR, s + '.json');
    if (!existsSync(f)) { notes.push('no file ' + s + '.json'); continue; }
    let j; try { j = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { notes.push(s + '.json does not read: ' + e.message); continue; }
    if (j.section !== s || !Array.isArray(j.known)) { notes.push(s + '.json: section or known missing'); continue; }
    for (const k of j.known) {
      if (!k || typeof k.route !== 'string' || SIZES.indexOf(k.size) < 0 || !k.reason || !String(k.reason).trim()) { notes.push(s + '.json: an entry without route, size or reason'); continue; }
      if (k.route !== s && k.route.indexOf(s + '-') !== 0) { notes.push(s + '.json: ' + k.route + ' is not a route of ' + s); continue; }
      out.set(k.route + '@' + k.size, k.reason);
    }
  }
  for (const f of existsSync(KNOWN_DIR) ? readdirSync(KNOWN_DIR) : []) if (/\.json$/.test(f) && LABS.indexOf(f.replace(/\.json$/, '')) < 0) notes.push('a file for no lab: ' + f);
  return { known: out, notes };
}

// in the page: press the primary action and wait until the run has ended and the read-outs have been still for 1.2 s (45 s at most)
const RUN = `(async () => {
  const I = BL.ui.workbenchNow && BL.ui.workbenchNow(); if (!I) return 'no workbench';
  const p = I.primary(); if (!p) return 'no primary';
  p.click();
  const t0 = performance.now(); let last = '', still = performance.now();
  const stateOf = () => { const st = I.wb.stageEl, b = I.primary(); return [st.getAttribute('aria-busy'), b && b.getAttribute('aria-disabled'), b && b.disabled, b && b.textContent, I.wb.tiles.textContent].join('|'); };
  while (performance.now() - t0 < 45000) {
    await new Promise(r => setTimeout(r, 250));
    const s = stateOf(), b = I.primary(), busy = I.wb.stageEl.getAttribute('aria-busy') === 'true' || (b && (b.disabled || b.getAttribute('aria-disabled') === 'true'));
    if (s !== last) { last = s; still = performance.now(); continue; }
    if (!busy && performance.now() - still > 1200) return 'ran';
  }
  return 'timed out';
})()`;
// in the page: the measures of the rule (the page scrolled first as the size asks)
const MEASURE = (phone) => `(async () => {
  const I = BL.ui.workbenchNow && BL.ui.workbenchNow(); if (!I) return JSON.stringify({ none: true });
  const W = I.wb, tb = W.toolbar, st = W.stageEl, cs = getComputedStyle(document.documentElement);
  const topH = parseFloat(cs.getPropertyValue('--top-h')) || 48, tabH = parseFloat(cs.getPropertyValue('--tab-h')) || 0;
  ${phone ? `window.scrollTo(0, 0); await new Promise(r => requestAnimationFrame(r)); { const r0 = (tb.offsetParent ? tb : st).getBoundingClientRect(); window.scrollTo(0, Math.max(0, r0.top - topH)); }` : `window.scrollTo(0, 0);`}
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const vh = innerHeight - tabH, R = e => e.getBoundingClientRect();
  const view = document.getElementById('view'), vw = view ? R(view).width : innerWidth;
  const tbShown = tb.getClientRects().length > 0, tr = tbShown ? R(tb) : R(st), sr = R(st);
  const tiles = Array.from(W.tiles.querySelectorAll('.ui-tile')).filter(t => t.getClientRects().length);
  const firstRowTop = tiles.length ? Math.min(...tiles.map(t => R(t).top)) : null;
  const firstRow = tiles.filter(t => Math.abs(R(t).top - firstRowTop) < 2), rowBottom = firstRow.length ? Math.max(...firstRow.map(t => R(t).bottom)) : null;
  const lead = W.tiles.querySelector('.ui-tile.lead') || tiles[0] || null;
  const pics = Array.from(W.stage.querySelectorAll('canvas, svg:not(.ui-icon)')).filter(e => e.getClientRects().length && R(e).width > 120);
  const pic = pics.sort((a, b) => R(b).width * R(b).height - R(a).width * R(a).height)[0] || null, pr = pic ? R(pic) : null;
  const picSeen = pr ? Math.max(0, Math.min(pr.bottom, vh) - Math.max(pr.top, topH)) : 0;
  return JSON.stringify({ scrollY: Math.round(scrollY), vh: Math.round(vh), topH, tbTop: Math.round(tr.top), tbBottom: Math.round(tr.bottom), stageBottom: Math.round(sr.bottom),
    stageArea: Math.round(sr.width * Math.min(sr.height, vh - topH)), viewArea: Math.round(vw * (innerHeight - topH)), rowBottom: rowBottom === null ? null : Math.round(rowBottom),
    lead: lead ? [Math.round(R(lead).top), Math.round(R(lead).bottom)] : null, picSeen: Math.round(picSeen), picH: pr ? Math.round(pr.height) : 0, tiles: tiles.length });
})()`;

export function judge(m, size) {
  const why = [];
  if (m.none) return ['no workbench on the page'];
  if (size === '1440x900') {
    if (m.tbTop < m.topH - 1) why.push('toolbar top ' + m.tbTop + ' above the top bar');
    if (m.stageBottom > m.vh + 1) why.push('stage ends at ' + m.stageBottom + ', below the window (' + m.vh + ')');
    if (m.rowBottom !== null && m.rowBottom > m.vh + 1) why.push('first strip row ends at ' + m.rowBottom + ', below the window');
    if (m.stageArea < m.viewArea / 2) why.push('stage covers ' + Math.round(100 * m.stageArea / m.viewArea) + ' % of the view, under half');
  } else {
    if (m.tbTop < m.topH - 1 || m.tbBottom > m.vh + 1) why.push('toolbar not in the window (' + m.tbTop + ' to ' + m.tbBottom + ')');
    if (m.picSeen < 240) why.push(m.picH ? 'only ' + m.picSeen + ' px of the picture in view (' + m.picH + ' px high)' : 'no picture in the stage body');
    if (!m.lead) why.push('no read-out'); else if (m.lead[1] > m.vh + 1 || m.lead[0] < m.topH - 1) why.push('the lead read-out is at ' + m.lead[0] + ' to ' + m.lead[1] + ', out of the window (' + m.vh + ')');
  }
  return why;
}

async function main() {
  const args = process.argv.slice(2), only = args.indexOf('--only') >= 0 ? new RegExp(args[args.indexOf('--only') + 1]) : null, setups = args.includes('--setups');
  const shard = args.includes('--shard') ? args[args.indexOf('--shard') + 1] : null;
  let n = 0, bad = 0;
  const ok = (c, msg) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg); } };
  const { known, notes } = readKnown();
  ok(notes.length === 0, 'the known-failure files: one a lab, each entry with a route of its lab, a size and a reason   ' + notes.join(' | '));
  const page = join(lab, 'beamline-lab.html');
  let B = null; try { B = await import('./browser.mjs'); if (!B.findBrowser()) B = null; } catch (e) { B = null; }
  if (!B || !existsSync(page)) { console.log('note: no Edge or Chrome (or no built page): the first-view rule was not measured'); console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks'); return bad ? 1 : 0; }
  const labs = LABS.filter(s => !only || only.test(s)), seen = new Set();
  for (const size of SIZES) {
    const [w, hh] = size.split('x').map(Number);
    const S = await B.launch({ width: w, height: hh, dpr: 1 });
    try {
      let routes = labs.slice();
      if (setups) { await S.open(page, 'home'); await S.wait(1200); routes = setupRoutes(labs, JSON.parse(await S.eval('JSON.stringify(BL.PRESETS || {})'))); }
      routes = foldPart(routes, shard);
      if (!routes.length) throw new Error('No matching first-view routes');
      if (shard) console.log(size + ', shard ' + shard + ': ' + routes.join(' '));
      for (const r of routes) {
        await S.open(page, r); await S.wait(1800);
        const ran = await S.eval(RUN);
        const m = JSON.parse(await S.eval(MEASURE(size !== '1440x900')));
        const why = judge(m, size), key = r + '@' + size; seen.add(key);
        if (known.has(key)) ok(why.length > 0, key + ': listed in ' + r.split('-')[0] + '.json but it passes now; remove the entry');
        else ok(why.length === 0, key + ' (' + ran + '): ' + why.join('; '));
      }
    } finally { await S.close(); }
  }
  if (!only && !setups && !shard) for (const k of known.keys()) ok(seen.has(k) || /-/.test(k.split('@')[0]), 'listed but not measured: ' + k);
  console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
  return bad ? 1 : 0;
}
if (process.argv[1] && /t_v4_fold\.mjs$/.test(process.argv[1])) process.exit(await main());
