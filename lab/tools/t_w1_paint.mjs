// Wave 1, platform item 5: canvases that paint nothing.   node tools/t_w1_paint.mjs [--keys]
// Opens every route (every section, set-up, module, tutorial, assignment and bench experiment, as the smoke test does),
// lets it settle (6 frames, 20 ms, 4 frames) with ResizeObserver and IntersectionObserver reporting once as a browser's do,
// and lists the canvases that made no drawing call (tools/dom.mjs counts fill, stroke, fillRect, strokeRect, fillText,
// strokeText, drawImage and putImageData). WebGL canvases are left out. A canvas inside a hidden element is counted apart:
// it cannot be seen until the trainee opens what holds it. A visible canvas that painted nothing fails the test unless it
// is on the list below of canvases that wait for a button press. --keys prints the name of every blank canvas.
import { boot } from './dom.mjs';

// Visible canvases that are blank until the trainee presses a button (checked by reading each page's code and by pressing
// the button in Node: each paints afterwards). [section, canvas name, why]
const WAITS = [
  ['ct', '#ct-profile-panel "Line profile" canvas', 'the profile chart is filled by Scan (#ct-scan)'],
  ['brachy', '#br-mc-map', 'the Monte Carlo dose map of the shielded applicator is drawn when its run (#br-mc-run) finishes'],
  ['iq', '#iq-roc-stage-body canvas', 'the ROC curve of the reading study appears after the trainee has read the images (#iq-r-start)'],
  ['mlc', '#mlc-body "Trade-off: target coverage against organ 1 dose" canvas', 'filled by the weight sweep (#mlc-trade)'],
  ['mrl', '#mrl-map-0', 'the dose map without the field is drawn from the kernel run (#mrl-ker-run)'],
  ['mrl', '#mrl-map-b', 'the dose map with the field, from the same kernel run (#mrl-ker-run)'],
  ['mrl', '#mrl-panels "Depth dose on the axis" canvas', 'charts of the strip-beam runs (#mrl-prof-run): set in render()'],
  ['mrl', '#mrl-panels "Profile at 10 cm depth" canvas', 'the same'],
  ['mrl', '#mrl-panels "Dose maps and the centre of the dose" canvas', 'the kernel run (#mrl-ker-run)'],
];

const keysOnly = process.argv.includes('--keys');
const app = boot({ mods: 'all', content: 'all', quiet: true, observers: true }), BL = app.BL;
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + (e.error && e.error.message)).join('\n')); process.exit(1); }
const routes = new Set();
for (const s of BL.sections()) if (BL.views[s.id]) routes.add(s.id);
for (const v of Object.keys(BL.PRESETS || {})) for (const p of BL.PRESETS[v]) routes.add(v + '-' + p.id);
for (const m of BL.MODULES || []) routes.add('module-' + m.id);
if (BL.views.tutorial) for (const t of BL.TUTORIALS || []) routes.add('tutorial-' + t.id);
for (const a of BL.ASSIGNMENTS || []) routes.add('assignment-' + a.id);
for (const s of BL.SCENES || []) routes.add('bench-' + s.id);

// a canvas's name: its id; else the nearest ancestor with a fixed id (ids ending in a number are made at run time) and the
// title of the card or panel that holds it
function nameOf(c) {
  if (c.id) return '#' + c.id;
  const box = c.closest('.card, .panel');
  const head = box ? box.querySelector('h2, h3, h4, header, .legend') : null;
  const title = head ? head.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  let p = c.parentNode; while (p && p.nodeType === 1 && (!p.id || /\d$/.test(p.id))) p = p.parentNode;
  return (p && p.id ? '#' + p.id : '') + (title ? ' "' + title + '"' : '') + ' canvas';
}
const waiting = (sec, name) => WAITS.find(w => w[0] === sec && w[1] === name);

let total = 0, gl = 0, painted = 0;
const blank = [], hidden = {}, allowed = {}, used = new Set(), black = {};
for (const r of routes) {
  const sec = r.split('-')[0];
  try { app.visit(r); app.pump(6); await app.sleep(20); app.pump(4); }
  catch (e) { blank.push({ r, name: '(the page threw: ' + e.message + ')' }); continue; }
  for (const c of app.canvasReport()) {
    total++;
    if (c.kinds.some(k => /webgl/i.test(k))) { gl++; continue; }
    if (c.paint > 0) { painted++; if (c.nonBlank === 0) black[sec] = (black[sec] || 0) + 1; continue; }
    const name = nameOf(c.el);
    if (c.hidden) { hidden[sec] = (hidden[sec] || 0) + 1; continue; }
    const w = waiting(sec, name);
    if (w) { allowed[sec] = (allowed[sec] || 0) + 1; used.add(w); continue; }
    blank.push({ r, sec, name });
  }
}
const sum = o => Object.values(o).reduce((a, b) => a + b, 0), list = o => Object.keys(o).sort().map(k => k + ' ' + o[k]).join(', ') || 'none';
console.log(routes.size + ' routes, ' + total + ' canvases (' + gl + ' WebGL, left out); ' + painted + ' painted something.');
console.log('painted nothing: ' + (sum(hidden) + sum(allowed) + blank.length));
console.log('  inside a hidden element (drawn when opened): ' + sum(hidden) + ' (' + list(hidden) + ')');
console.log('  waiting for a button press (the list in this file): ' + sum(allowed) + ' (' + list(allowed) + ')');
console.log('  visible and not on the list: ' + blank.length);
console.log('note: canvases whose only drawing was a putImageData that is entirely black or transparent: ' + sum(black) + ' (' + list(black) + ')');
for (const w of WAITS) if (!used.has(w)) console.log('note: no longer blank (the list entry can go): ' + w[0] + ' ' + w[1]);
if (keysOnly) for (const b of blank) console.log('blank  #' + b.r + '  ' + b.name);
const bySec = {}; for (const b of blank) (bySec[b.sec] = bySec[b.sec] || new Set()).add(b.name + ' (e.g. #' + b.r + ')');
for (const s of Object.keys(bySec).sort()) console.log('FAIL ' + s + ': painted nothing without a button press: ' + [...bySec[s]].slice(0, 6).join('; '));
console.log(blank.length ? '\n' + blank.length + ' canvases FAILED' : '\nall checks passed');
process.exit(blank.length ? 1 : 0);
