// Tests of the UI kit (src/ui.js): node tools/t_ui.mjs
// Values, events, ids, keyboard handling, the stage transform, colour maps, contours and the command palette.
import { boot } from './dom.mjs';
const app = boot({ mods: [], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, U = BL.ui, h = BL.h, doc = app.document;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + info : '')); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg, 'got ' + a + ', want ' + b + ' ± ' + tol);
const host = h('div', { id: 'ui-host' }); doc.body.appendChild(host);
const put = el => { host.appendChild(el); return el; };
const key = (sel, k, extra) => app.fire(sel, 'keydown', Object.assign({ key: k }, extra || {}));

ok(!!U && U.version === 1, 'BL.ui is loaded');
// ---- icons
ok(U.ICONS.length >= 30, 'at least 30 icons (' + U.ICONS.length + ')');
for (const name of ['play', 'pause', 'step', 'reset', 'settings', 'info', 'warning', 'check', 'download', 'copy', 'zoom-in', 'zoom-out', 'fit', 'layers', 'eye', 'ruler', 'crosshair', 'beam', 'chamber', 'chart', 'table', 'book', 'flask', 'target', 'shield', 'atom', 'scan', 'grid', 'lock', 'unlock', 'search', 'chevron-down', 'chevron-up', 'chevron-left', 'chevron-right']) {
  const s = U.icon(name); ok(s.getAttribute('viewBox') === '0 0 24 24' && s.childNodes.length > 0 && s.getAttribute('aria-hidden') === 'true', 'icon ' + name + ' draws');
}
ok(U.icon('info', { label: 'Information' }).getAttribute('role') === 'img', 'an icon with a label is an image with a name');
let threw = false; try { U.icon('nope'); } catch (e) { threw = true; } ok(threw, 'an unknown icon name throws');

// ---- slider
{
  const seen = [];
  const s = put(U.slider({ id: 't-fs', label: 'Field size', min: 1, max: 40, step: 0.5, value: 10, unit: 'cm', onChange: v => seen.push(v) }));
  ok(s.id === 't-fs-field' && !!app.$('#t-fs') && !!app.$('#t-fs-range') && !!app.$('#t-fs-label'), 'slider ids: field, number box, range, label');
  ok(s.value === 10 && app.$('#t-fs').value === '10.0' && app.$('#t-fs-range').value === '10', 'slider shows its value', app.$('#t-fs').value);
  ok(app.$('#t-fs-label').getAttribute('for') === 't-fs', 'the label points at the number box');
  app.input('#t-fs', '15'); ok(s.value === 15 && seen.length === 1 && seen[0] === 15, 'typing a value fires onChange once', JSON.stringify(seen));
  app.input('#t-fs', '12,5'); ok(s.value === 12.5, 'a decimal comma is understood');
  app.input('#t-fs', '99'); ok(s.value === 40, 'typed values are clamped to the range');
  app.input('#t-fs', '7.3'); ok(s.value === 7.5, 'typed values snap to the step', s.value);
  app.input('#t-fs', 'abc'); ok(s.value === 7.5 && app.$('#t-fs').value === '7.5', 'nonsense puts back the last value');
  const before = seen.length; app.input('#t-fs', '7.5'); ok(seen.length === before, 'no onChange when the value does not change');
  key('#t-fs', 'ArrowUp'); ok(s.value === 8, 'ArrowUp in the box steps up');
  key('#t-fs', 'ArrowUp', { shiftKey: true }); ok(s.value === 13, 'Shift+ArrowUp steps ten', s.value);
  key('#t-fs', 'PageDown'); ok(s.value === 8, 'PageDown steps down ten');
  app.$('#t-fs').value = '30'; key('#t-fs', 'Escape'); ok(app.$('#t-fs').value === '8.0' && s.value === 8, 'Escape reverts the box');
  key('#t-fs-range', 'ArrowRight'); ok(s.value === 8.5, 'ArrowRight on the range steps');
  key('#t-fs-range', 'End'); ok(s.value === 40, 'End goes to the maximum'); key('#t-fs-range', 'Home'); ok(s.value === 1, 'Home goes to the minimum');
  app.input('#t-fs-range', '20'); ok(s.value === 20, 'dragging the range sets the value');
  ok(app.$('#t-fs-range').getAttribute('aria-valuetext') === '20.0 cm', 'the range tells assistive technology the value and unit');
  const n0 = seen.length; s.value = 5; ok(s.value === 5 && seen.length === n0 && app.$('#t-fs').value === '5.0', 'setting value does not fire');
  s.set(6, true); ok(seen[seen.length - 1] === 6, 'set(v, true) fires');
  const off = s.onChange(() => seen.push('x')); off(); s.set(7, true); ok(seen[seen.length - 1] === 7, 'unsubscribe works');
  // log slider: 1 to 1000, the range runs over positions 0..1000 in the logarithm
  const L = put(U.slider({ id: 't-log', label: 'Activity', min: 1, max: 1000, log: true, value: 10, unit: 'MBq' }));
  ok(app.$('#t-log-range').value === '333' && L.value === 10, 'log slider: 10 sits a third of the way', app.$('#t-log-range').value);
  app.input('#t-log-range', '500'); near(L.value, 31.6, 0.05, 'log slider: the middle is the geometric mean');
  key('#t-log-range', 'ArrowRight'); ok(L.value > 31.6 && L.value < 37, 'log slider: an arrow moves by one per cent of the decades', L.value);
  app.input('#t-log', '200'); ok(L.value === 200, 'log slider: typing works');
  // a share kept as 0 to 1 and shown as 0 to 100: what is typed counts as it is shown; a box that only rounds is left alone
  const P = put(U.slider({ id: 't-pc', label: 'Glandularity', min: 0, max: 1, step: 0.05, value: 0.5, unit: '%', format: v => Math.round(100 * v) + '' }));
  app.input('#t-pc', '45'); ok(P.value === 0.45 && app.$('#t-pc').value === '45', 'percent slider: 45 typed is 45 per cent', P.value);
  key('#t-pc', 'ArrowUp'); ok(P.value === 0.5, 'percent slider: an arrow in the box goes one step', P.value);
  app.input('#t-pc', '140'); ok(P.value === 1 && /0 to 100 %\. Set to 100 %/.test(app.text('#t-pc-msg')), 'percent slider: too large goes to the end and says so in per cent', app.text('#t-pc-msg'));
  const Q = put(U.slider({ id: 't-rd', label: 'Depth', min: 0.4, max: 3.7, step: 0.1, value: 1, format: v => v.toFixed(0) })); app.input('#t-rd', '3'); ok(Q.value === 3, 'a slider that shows whole numbers takes them as they are', Q.value);
  const lv = []; const S2 = put(U.slider({ id: 't-lv', label: 'Slow', min: 0, max: 10, step: 1, value: 2, live: false, onChange: v => lv.push(v) }));
  app.fire('#t-lv-range', 'input'); ok(lv.length === 0, 'live: false does not fire while dragging');
  app.$('#t-lv-range').value = '6'; app.fire('#t-lv-range', 'change'); ok(lv.length === 1 && S2.value === 6, 'live: false fires on release');
}
// ---- number and stepper
{
  const seen = [];
  const N = put(U.number({ id: 't-n', label: 'Bias', value: 300, min: 10, max: 600, step: 10, unit: 'V', onChange: v => seen.push(v) }));
  ok(N.value === 300 && app.$('#t-n').value === '300' && app.text('#t-n-field').indexOf('V') >= 0, 'number shows value and unit');
  app.input('#t-n', '700'); ok(N.value === 600 && seen[0] === 600, 'number clamps');
  key('#t-n', 'ArrowDown'); ok(N.value === 590, 'number: ArrowDown steps');
  const E = put(U.number({ id: 't-ne', label: 'SSD', value: null, empty: true, min: 50, max: 150 }));
  ok(E.value === null && app.$('#t-ne').value === '', 'an empty number is allowed when asked');
  app.input('#t-ne', '90'); ok(E.value === 90, 'and then takes a value'); app.input('#t-ne', ''); ok(E.value === null, 'and can be emptied');
  const St = put(U.stepper({ id: 't-st', label: 'Fractions', value: 5, min: 1, max: 40, step: 1 }));
  app.click('#t-st-inc'); app.click('#t-st-inc'); ok(St.value === 7, 'stepper plus'); app.click('#t-st-dec'); ok(St.value === 6, 'stepper minus');
  St.set(1); app.click('#t-st-dec'); ok(St.value === 1, 'stepper stops at the minimum');
}
// ---- select
{
  const seen = [];
  const S = put(U.select({ id: 't-sel', label: 'Beam', items: [{ group: 'Photons', items: [['x6', '6 MV'], ['x10', '10 MV']] }, { group: 'Electrons', items: [{ value: 'e9', label: '9 MeV' }] }], value: 'x10', onChange: v => seen.push(v) }));
  ok(S.value === 'x10' && app.$$('#t-sel option').length === 3 && app.$$('#t-sel optgroup').length === 2, 'select with groups');
  app.input('#t-sel', 'e9'); ok(S.value === 'e9' && seen[0] === 'e9', 'select fires on change');
  const Nn = put(U.select({ id: 't-seln', items: [[1, 'one'], [2, 'two']], value: 2, numeric: true, ariaLabel: 'Count' }));
  ok(Nn.value === 2 && typeof Nn.value === 'number' && app.$('#t-seln').getAttribute('aria-label') === 'Count', 'numeric select without a visible label has a name');
}
// ---- seg
{
  const seen = [];
  const G = put(U.seg({ id: 't-seg', label: 'Scan', items: [['pdd', 'Depth dose'], ['cross', 'Crossline'], ['inline', 'Inline']], value: 'pdd', onChange: v => seen.push(v) }));
  ok(!!app.$('#t-seg-pdd') && !!app.$('#t-seg-cross') && app.$('#t-seg').getAttribute('role') === 'radiogroup' && app.$('#t-seg').getAttribute('aria-labelledby') === 't-seg-label', 'seg: a labelled radio group with button ids id-value');
  ok(app.$('#t-seg-pdd').getAttribute('aria-checked') === 'true' && app.$('#t-seg-pdd').tabIndex === 0 && app.$('#t-seg-cross').tabIndex === -1, 'seg: roving tab stop on the chosen button');
  app.click('#t-seg-cross'); ok(G.value === 'cross' && seen[0] === 'cross' && app.$('#t-seg-cross').getAttribute('aria-checked') === 'true', 'seg: click chooses');
  app.click('#t-seg-cross'); ok(seen.length === 1, 'seg: clicking the chosen one again does not fire');
  app.$('#t-seg-cross').focus(); key('#t-seg-cross', 'ArrowRight'); ok(G.value === 'inline' && doc.activeElement === app.$('#t-seg-inline'), 'seg: ArrowRight moves focus and chooses');
  key('#t-seg-inline', 'ArrowRight'); ok(G.value === 'pdd', 'seg: arrows wrap round'); key('#t-seg-pdd', 'End'); ok(G.value === 'inline', 'seg: End');
  const M = put(U.seg({ id: 't-multi', items: [[5, '5'], [10, '10'], [2.5, '2.5']], value: [10], multi: true, min: 1, ariaLabel: 'Field sizes' }));
  ok(!!app.$('#t-multi-2_5') && app.$('#t-multi').getAttribute('role') === 'group', 'multi seg: a group, ids made safe');
  app.click('#t-multi-5'); ok(JSON.stringify(M.value) === '[10,5]' && app.$('#t-multi-5').getAttribute('aria-pressed') === 'true', 'multi seg: toggles on');
  app.click('#t-multi-10'); app.click('#t-multi-5'); ok(JSON.stringify(M.value) === '[5]', 'multi seg: keeps at least min', JSON.stringify(M.value));
  const ids = put(U.seg({ id: 't-idof', items: [[2.5, 'a']], value: 2.5, idOf: v => String(v).replace('.', 'p') }));
  ok(!!app.$('#t-idof-2p5'), 'seg: idOf sets the button ids');
}
// ---- toggle
{
  const seen = [];
  const T = put(U.toggle({ id: 't-tg', label: 'Reference detector on', value: true, onChange: v => seen.push(v) }));
  ok(T.value === true && app.$('#t-tg').getAttribute('role') === 'switch' && app.$('#t-tg').checked, 'toggle is a switch, on');
  app.click('#t-tg'); ok(T.value === false && seen[0] === false, 'toggle: click turns it off and fires');
  T.value = true; ok(app.$('#t-tg').checked && seen.length === 1, 'toggle: setting value does not fire');
  ok(!U.toggle({ id: 't-tick', label: 'Show', check: true }).querySelector('[role="switch"]'), 'toggle: check style is a plain tick box');
}
// ---- chips, tiles, table
{
  BL.views.uitest = { enter(root) { root.appendChild(h('div', { class: 'wrap', text: 'test page' })); }, leave() {} };
  BL.addSection('learn', 'uitest', 'UI test page', 99);
  BL.addPresets('uitest', [{ id: 'a', title: 'First set-up' }, { id: 'b', title: 'Second set-up' }]);
  const C = put(U.chips({ view: 'uitest', current: 'b' }));
  ok(!!app.$('#uitest-preset-a') && app.$('#uitest-preset-b').getAttribute('aria-current') === 'true' && app.$('#uitest-preset-a').getAttribute('aria-current') === null, 'chips: ids and the current one');
  app.click('#uitest-preset-a'); ok(app.window.location.hash === '#uitest-a', 'chips: a click goes to the preset', app.window.location.hash);
  C.setCurrent('a'); ok(app.$('#uitest-preset-a').getAttribute('aria-current') === 'true' && app.$('#uitest-preset-b').getAttribute('aria-current') === null, 'chips: setCurrent');
  const host2 = h('div'); doc.body.appendChild(host2); host2.appendChild(C);
  const t = U.tile({ id: 't-tile', label: 'Depth of maximum', unit: 'cm', value: 1.5 }); host2.appendChild(t);
  ok(app.text('#t-tile-value') === '1.5' && t.textContent.indexOf('cm') >= 0 && !t.hasAttribute('data-state'), 'tile shows value and unit');
  t.update({ value: 1.234567, sub: 'true 1.56 cm', state: 'warn' });
  ok(app.text('#t-tile-value') === '1.23' && app.text('#t-tile-sub') === 'true 1.56 cm' && t.getAttribute('data-state') === 'warn' && /Check/.test(app.text('#t-tile-state')), 'tile: update with state shows a word, not colour alone');
  t.value = NaN; ok(app.text('#t-tile-value') === '–', 'tile: no number shows a dash');
  t.set({ value: '12 of 13', state: 'good', stateLabel: 'Agrees' }); ok(/Agrees/.test(app.text('#t-tile-state')), 'tile: custom state word');
  ok(U.tiles([t]).className.indexOf('ui-tiles') >= 0, 'tiles container');
  const T = U.table({ id: 't-tbl', columns: [{ key: 'name', label: 'Detector' }, { key: 'pen', label: 'Penumbra', num: true, format: v => v.toFixed(2), cellId: r => 't-pen-' + r.k }], rows: [{ k: 'a', name: 'Farmer', pen: 0.95 }, { k: 'b', name: 'Diode', pen: 0.31 }, { k: 'c', name: 'Micro', pen: 0.4 }], sortable: true });
  host2.appendChild(T);
  const order = () => app.$$('#t-tbl tbody tr').map(r => r.childNodes[0].textContent).join(',');
  ok(order() === 'Farmer,Diode,Micro' && app.text('#t-pen-a') === '0.95', 'table: rows, format and cell ids');
  app.click('#t-tbl-sort-pen'); ok(order() === 'Diode,Micro,Farmer' && app.$$('#t-tbl th')[1].getAttribute('aria-sort') === 'ascending', 'table: sorts by a number column', order());
  app.click('#t-tbl-sort-pen'); ok(order() === 'Farmer,Micro,Diode' && app.$$('#t-tbl th')[1].getAttribute('aria-sort') === 'descending', 'table: second click reverses');
  app.click('#t-tbl-sort-name'); ok(order() === 'Diode,Farmer,Micro', 'table: sorts text');
  T.setRows([]); ok(app.$$('#t-tbl tbody tr').length === 0, 'table: setRows replaces the rows');
  const T2 = U.table({ id: 't-tbl2', columns: ['A', { label: 'B', num: true }], rows: [[1, NaN]], empty: 'Nothing yet' }); host2.appendChild(T2);
  ok(app.$$('#t-tbl2 td')[1].textContent === '–', 'table: array rows; a non-finite number is a dash');
  T2.setRows([]); ok(app.text('#t-tbl2') .indexOf('Nothing yet') >= 0, 'table: empty message');
}
// ---- help, callout, disclosure
{
  const H = put(U.help('Penumbra is the distance from 80% to 20%.', { id: 't-help', label: 'Penumbra' }));
  ok(app.$('#t-help').getAttribute('aria-label') === 'About Penumbra' && app.$('#t-help-pop').hidden, 'help: a named button, closed');
  app.click('#t-help'); ok(app.$('#t-help').getAttribute('aria-expanded') === 'true' && !app.$('#t-help-pop').hidden && /80% to 20%/.test(app.text('#t-help-pop')), 'help: opens with the text');
  app.fire('body', 'keydown', { key: 'Escape' }); ok(app.$('#t-help-pop').hidden && app.$('#t-help').getAttribute('aria-expanded') === 'false', 'help: Escape closes');
  app.click('#t-help'); app.fire('body', 'pointerdown'); ok(app.$('#t-help-pop').hidden, 'help: a click outside closes');
  for (const k of ['note', 'tip', 'good', 'warn', 'bad']) { const c = U.callout(k, 'Text', { title: 'Title' }); ok(c.className.indexOf('callout') >= 0 && (k === 'note' || c.className.indexOf(k) >= 0) && c.querySelector('svg'), 'callout ' + k); }
  const D = put(U.disclosure('More', h('p', { text: 'Body' }), { id: 't-disc' }));
  ok(D.open === false && D.tagName === 'DETAILS', 'disclosure starts closed'); app.click('#t-disc-summary'); ok(D.open === true, 'disclosure opens on its summary');
  ok(U.disclosure('x', 'y', { open: true }).open === true, 'disclosure can start open');
}
// ---- tabs
{
  const seen = [];
  const T = put(U.tabs({ id: 't-tab', items: [['pdd', 'Depth dose'], ['prof', 'Profiles'], ['iso', 'Isodoses']], value: 'prof', label: 'What to draw', onChange: v => seen.push(v) }));
  put(T.panel); app.pump(2);
  ok(app.$('#t-tab-prof').getAttribute('aria-controls') === 't-tab-panel' && T.panel.getAttribute('role') === 'tabpanel', 'tabs: with its panel in the page, each tab controls it');
  ok(app.$('#t-tab').getAttribute('role') === 'tablist' && app.$('#t-tab-prof').getAttribute('aria-selected') === 'true' && app.$('#t-tab-prof').tabIndex === 0 && app.$('#t-tab-pdd').tabIndex === -1, 'tabs: roles, selection, roving focus');
  app.click('#t-tab-iso'); ok(T.value === 'iso' && seen[0] === 'iso' && T.panel.getAttribute('aria-labelledby') === 't-tab-iso', 'tabs: click selects and labels the panel');
  app.$('#t-tab-iso').focus(); key('#t-tab-iso', 'ArrowRight'); ok(T.value === 'pdd' && doc.activeElement === app.$('#t-tab-pdd'), 'tabs: ArrowRight wraps and moves focus');
  key('#t-tab-pdd', 'End'); ok(T.value === 'iso', 'tabs: End');
  T.value = 'prof'; ok(seen.length === 3 && app.$('#t-tab-prof').getAttribute('aria-selected') === 'true', 'tabs: setting value does not fire');
  // a row whose panel never reaches the page is a row of pressed buttons (tabs need a panel)
  const seen2 = [];
  const B = put(U.tabs({ id: 't-tb', items: [['a', 'A'], ['b', 'B']], value: 'a', label: 'Pages', onChange: v => seen2.push(v) })); app.pump(3);
  ok(B.getAttribute('role') === 'group' && app.$('#t-tb-a').getAttribute('aria-pressed') === 'true' && !app.$('#t-tb-a').hasAttribute('role') && !app.$('#t-tb-a').hasAttribute('aria-selected') && !app.$('#t-tb-a').hasAttribute('aria-controls') && app.$$('[aria-controls="t-tb-panel"]').length === 0, 'tabs: with no panel in the page, a group of pressed buttons that controls nothing');
  app.click('#t-tb-b'); ok(B.value === 'b' && seen2[0] === 'b' && app.$('#t-tb-b').getAttribute('aria-pressed') === 'true' && app.$('#t-tb-a').getAttribute('aria-pressed') === 'false', 'tabs: a pressed button chooses as a tab did');
  ok(app.$('#t-tb-a').tabIndex === 0 && app.$('#t-tb-b').tabIndex === 0 && !B.hasAttribute('data-v4-allow-clip'), 'tabs: each pressed button is a Tab stop (nothing hides them from Tab), and the row is not exempt from the clip check');
  const own = put(h('div', { id: 't-own-panel' }));
  const P = put(U.tabs({ id: 't-tp', items: [['a', 'A'], ['b', 'B']], value: 'a', panel: own })); app.pump(2);
  ok(P.panel === own && own.getAttribute('role') === 'tabpanel' && app.$('#t-tp-a').getAttribute('aria-controls') === 't-own-panel' && P.getAttribute('role') === 'tablist', 'tabs: panel: el takes the caller\'s own panel');
  const N = put(U.tabs({ id: 't-tn', items: [['a', 'A'], ['b', 'B']], value: 'b', panel: false }));
  ok(N.getAttribute('role') === 'group' && app.$('#t-tn-b').getAttribute('aria-pressed') === 'true', 'tabs: panel: false gives pressed buttons from the start');
}
// ---- modal
{
  let closed = null, acted = 0;
  const opener = put(h('button', { id: 't-opener', type: 'button' })); opener.focus();
  const m = U.modal({ id: 't-modal', title: 'Check', body: h('input', { id: 't-modal-in' }), actions: [{ id: 't-modal-ok', label: 'Done', kind: 'primary', onClick: () => { acted++; } }], onClose: why => { closed = why; } });
  m.open();
  ok(m.isOpen && !!app.$('#t-modal') && app.$('#t-modal').open === true && doc.activeElement === app.$('#t-modal-in'), 'modal opens and focuses its first field');
  ok(app.$('#t-modal').getAttribute('aria-labelledby') === 't-modal-title' && app.text('#t-modal-title') === 'Check', 'modal is labelled by its title');
  app.click('#t-modal-ok'); ok(acted === 1 && !m.isOpen && !app.$('#t-modal') && closed === 't-modal-ok' && doc.activeElement === opener, 'modal: an action closes it and focus returns');
  m.open(); app.fire('#t-modal', 'cancel'); ok(!m.isOpen && closed === 'escape', 'modal: Escape (cancel) closes');
  m.open(); app.click('#t-modal-close'); ok(!m.isOpen, 'modal: the close button closes');
}
// ---- groups, panels, workbench
{
  const g = U.group('Beam', [h('span', { text: 'x' })], { id: 't-g' }); ok(g.className.indexOf('ui-group') >= 0 && g.textContent.indexOf('Beam') >= 0, 'group');
  const gc = U.group('More', [h('span', { text: 'y' })], { id: 't-gc', collapsible: true, open: false }); ok(gc.tagName === 'DETAILS' && gc.open === false, 'collapsible group starts as asked');
  const p = U.panel('Analysis', h('p', { text: 'z' }), { id: 't-p', span: 'all' }); ok(p.className.indexOf('span-all') >= 0 && p.getAttribute('aria-labelledby') === 't-p-title', 'panel');
  const wb = U.workbench({ id: 't-wb', eyebrow: 'Beam lab', title: 'Test bench', purpose: 'One sentence.', presets: { view: 'uitest', current: 'a' }, limits: 'Short limits.', about: [h('p', { text: 'More.' })] });
  doc.body.appendChild(wb.root);
  ok(['root', 'rail', 'stage', 'toolbar', 'tiles', 'panels', 'about'].every(k => wb[k] && wb[k].nodeType === 1), 'workbench returns its seven regions');
  ok(!!app.$('#t-wb-rail') && !!app.$('#t-wb-stage') && !!app.$('#t-wb-toolbar') && !!app.$('#t-wb-tiles') && !!app.$('#t-wb-panels') && !!app.$('#t-wb-about') && app.text('#t-wb-limits') === 'Short limits.', 'workbench region ids');
  ok(app.$('#t-wb-title').textContent === 'Test bench' && !!app.$('#uitest-preset-a') && app.$('#t-wb-stage').className.indexOf('screen') >= 0, 'workbench: title, preset chips, dark stage');
  app.click('#t-wb-rail-toggle'); ok(app.$('#t-wb-rail').className.indexOf('is-collapsed') >= 0 && app.$('#t-wb-rail-toggle').getAttribute('aria-expanded') === 'false', 'workbench: the rail collapses');
  app.click('#t-wb-rail-toggle'); ok(app.$('#t-wb-rail').className.indexOf('is-collapsed') < 0, 'and opens again');
  ok(U.workbench({ stage: 'surface' }).stageEl.className.indexOf('surface') >= 0, 'workbench: a light stage when asked');
  const R = U.reading({ id: 't-rd', title: 'Lesson' }); R.body.appendChild(h('h3', { text: 'One' })); R.body.appendChild(h('h3', { text: 'Two' })); R.buildContents(); doc.body.appendChild(R.root);
  ok(R.contents.hidden === false && R.root.querySelector('.rd-head').contains(R.contents) && R.side.querySelectorAll('a').length === 0 && /Contents/.test(R.contents.textContent), 'reading layout: the contents are a menu button on the meta line; the right column is left for asides');
  ok(R.head === R.root.querySelector('.rd-head') && R.aside === R.side && R.spine && R.spine.hidden && R.progress && R.progress.hidden && R.progress.id === 't-rd-readline' && R.head.querySelector('h1').nextElementSibling === R.contents, 'reading layout: returns head, body, spine, aside and progress (side, buildContents and contents stay); Contents comes after the h1');
  app.click(R.contents); ok(app.$$('#t-rd-contents-menu .ui-menu-item').length === 2, 'reading layout: the contents menu lists the headings');
  app.fire(app.$$('#t-rd-contents-menu .ui-menu-item')[0], 'keydown', { key: 'Escape' });
}
// ---- the stage kit
{
  const box = h('div'), cv = h('canvas'); box.appendChild(cv); doc.body.appendChild(box);
  let draws = 0;
  const S = U.stage(cv, { world: { x0: 0, x1: 30, y0: 0, y1: 20 }, pad: 0, aspect: 0.6, pan: true, draw: (c, s) => { draws++; s.text('tiny', 10, 10, { size: 9 }); } });
  ok(S.w === 300 && S.h === 180 && cv.width === 300 && cv.height === 180, 'stage sizes the canvas', S.w + ' x ' + S.h);
  const a = S.toScreen(0, 0), b = S.toScreen(30, 20);
  ok(Math.abs(a[0] - 15) < 1e-9 && Math.abs(a[1]) < 1e-9 && Math.abs(b[0] - 285) < 1e-9 && Math.abs(b[1] - 180) < 1e-9, 'stage: the world is fitted and centred', JSON.stringify([a, b]));
  const w = S.toWorld(100, 50), back = S.toScreen(w[0], w[1]); ok(Math.abs(back[0] - 100) < 1e-9 && Math.abs(back[1] - 50) < 1e-9, 'stage: toWorld inverts toScreen');
  S.zoomAt(2, 100, 50); const w2 = S.toWorld(100, 50); ok(Math.abs(w2[0] - w[0]) < 1e-9 && Math.abs(w2[1] - w[1]) < 1e-9 && Math.abs(S.len(1) - 18) < 1e-9, 'stage: zoom keeps the point under the pointer fixed');
  S.fit(); ok(S.view.k === 1 && !S.zoomed(), 'stage: fit resets the view');
  app.fire(cv, 'wheel', { deltaY: 100, clientX: 150, clientY: 90 }); ok(S.view.k === 1, 'stage: a plain wheel does not zoom (the page scrolls)');
  app.fire(cv, 'wheel', { deltaY: -100, ctrlKey: true, clientX: 150, clientY: 90 }); ok(S.view.k > 1.2, 'stage: Ctrl and the wheel zoom', S.view.k);
  S.fit();
  app.fire(cv, 'pointerdown', { clientX: 10, clientY: 10, pointerId: 1 }); app.fire(cv, 'pointermove', { clientX: 30, clientY: 20, pointerId: 1 }); app.fire(cv, 'pointerup', { clientX: 30, clientY: 20, pointerId: 1 });
  ok(S.view.x === 20 && S.view.y === 10, 'stage: drag pans when pan is on', S.view.x + ', ' + S.view.y);
  S.fit();
  app.fire(cv, 'pointerdown', { clientX: 100, clientY: 100, pointerId: 1 }); app.fire(cv, 'pointerdown', { clientX: 200, clientY: 100, pointerId: 2 });
  app.fire(cv, 'pointermove', { clientX: 250, clientY: 100, pointerId: 2 }); app.fire(cv, 'pointerup', { pointerId: 2 }); app.fire(cv, 'pointerup', { pointerId: 1 });
  near(S.view.k, 1.5, 1e-9, 'stage: a pinch zooms by the ratio of finger distances');
  key(cv, '0'); ok(S.view.k === 1, 'stage: 0 fits'); key(cv, '+'); ok(S.view.k > 1, 'stage: + zooms in');
  S.fit(); app.pump(2); ok(draws >= 1 && Math.min.apply(null, S.fonts) >= 11, 'stage: draws on the next frame; text is never below 11 px', S.fonts.join(','));
  const D = U.stage(h('canvas'), { world: { x0: 0, x1: 10, y0: 0, y1: 10 }, yUp: true, pad: 0, height: 200 });
  const top = D.toScreen(0, 10); ok(Math.abs(top[1] - 0) < 1e-9 && Math.abs(D.toScreen(0, 0)[1] - D.len(10)) < 1e-9, 'stage: yUp puts y1 at the top');
  ok(U.nice(110) === 100 && U.nice(37) === 20 && U.nice(0.7) === 0.5 && U.nice(1) === 1, 'nice lengths for scale bars');
  S.destroy(); let after = draws; S.redraw(); app.pump(2); ok(draws === after, 'stage: destroy stops drawing');
  const tools = S.tools('t-st'); ok(tools.length === 3 && tools[0].id === 't-st-zoom-in' && tools[2].getAttribute('aria-label').indexOf('Fit') === 0, 'stage tools: zoom and fit buttons with names');
}
// ---- colour maps
{
  const Lof = c => U.lightness(c);
  for (const name of ['dose', 'seq', 'gray', 'hot']) {
    const f = U.colormap(name); let mono = true, prev = Lof(f(0));
    const up = name !== 'seq';
    for (let i = 1; i <= 64; i++) { const L = Lof(f(i / 64)); if (up ? L < prev - 1e-6 : L > prev + 1e-6) mono = false; prev = L; }
    ok(mono, name + ': lightness is monotonic over the map');
  }
  const dose = U.colormap('dose');
  near(Lof(dose(0)), 0.30, 0.01, 'dose map starts at lightness 0.30'); near(Lof(dose(1)), 0.97, 0.01, 'dose map ends at lightness 0.97');
  ok(Lof(dose(0)) - Lof([11, 16, 24]) > 0.12, 'dose map: the lowest colour still stands out from the stage background');
  // equal steps: lightness rises evenly (perceptually uniform in L)
  let worst = 0; for (let i = 0; i < 16; i++) worst = Math.max(worst, Math.abs((Lof(dose((i + 1) / 16)) - Lof(dose(i / 16))) - 0.67 / 16));
  ok(worst < 0.006, 'dose map: lightness steps are even', worst.toFixed(4));
  ok(JSON.stringify(U.colormap('gray')(0)) === '[0,0,0]' && JSON.stringify(U.colormap('gray')(1)) === '[255,255,255]', 'gray endpoints');
  ok(JSON.stringify(U.colormap('hot')(0)) === '[0,0,0]' && JSON.stringify(U.colormap('hot')(1)) === '[255,255,255]', 'hot endpoints');
  for (const name of ['diff', 'diff-light']) {
    const f = U.colormap(name), c = f(0.5), Lc = Lof(c), dark = name === 'diff';
    ok(Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) <= 3, name + ': the centre is neutral grey', JSON.stringify(c));
    let sym = 0, mono = true;
    for (let i = 0; i <= 32; i++) { const t = i / 64; sym = Math.max(sym, Math.abs(Lof(f(t)) - Lof(f(1 - t)))); if (i) { const a = Lof(f(0.5 + t)), b2 = Lof(f(0.5 + (i - 1) / 64)); if (dark ? a < b2 - 1e-6 : a > b2 + 1e-6) mono = false; } }
    ok(sym < 0.01 && mono, name + ': lightness is symmetric about the centre and monotonic away from it', 'asymmetry ' + sym.toFixed(4));
    ok(dark ? Lof(f(0)) > Lc + 0.4 : Lof(f(0)) < Lc - 0.4, name + ': the ends differ strongly from the centre');
    ok(f(0)[2] > f(0)[0] && f(1)[0] > f(1)[2], name + ': negative is blue, positive is red');
  }
  ok(U.colormap('dose').lut.length === 768 && /^rgb\(/.test(U.colormap('dose').css(0.5)) && U.colormap('dose').stops(5).length === 5, 'colour map extras: lut, css, stops');
  let t2 = false; try { U.colormap('jet'); } catch (e) { t2 = true; } ok(t2, 'an unknown map name throws');
  ok(U.isoColor(107) === '#ff6b6b' && U.isoColor(50) !== U.isoColor(90) && Lof(U.colormap('dose')(0.32)) > 0.5, 'isodose colours: hot spot red above 100%, lines light enough to read');
  ok(/^rgb\(/.test(U.mat('water')) && /^rgb\(/.test(U.mat('steel')) && U.MATERIALS.indexOf('tungsten') >= 0, 'material colours');
}
// ---- contours
{
  const nx = 101, v = new Float64Array(nx * nx), dx = 0.2;
  for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = 100 - 10 * Math.hypot(-10 + i * dx, -10 + j * dx);
  const segs = U.contour({ nx: nx, ny: nx, x0: -10, y0: -10, dx: dx, dy: dx, v: v }, 50);
  let worst = 0; for (const s of segs) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) worst = Math.max(worst, Math.abs(Math.hypot(x, y) - 5));
  ok(segs.length > 100 && worst < 0.03, 'contour of a cone is a circle of radius 5', 'worst ' + worst.toFixed(4));
  ok(U.contour({ nx: 2, ny: 2, x0: 0, y0: 0, dx: 1, dy: 1, v: [0, 0, 0, 0] }, 50).length === 0, 'no contour in a flat field');
}
// ---- the command palette
{
  ok(!!app.$('#top-search') && !!app.$('#top-theme'), 'the top bar has the search and theme buttons');
  const items = U.paletteItems();
  ok(items.some(x => x.kind === 'Section' && x.route === 'uitest') && items.some(x => x.kind === 'Set-up' && x.route === 'uitest-b'), 'palette lists sections and set-ups', items.length + ' items');
  const fake = [{ kind: 'Module', title: 'Tanks and pumps', sub: 'Dosimetry', route: 'module-tanks' }, { kind: 'Set-up', title: '6 MV depth dose, 10 × 10', sub: 'Water tank', route: 'tank-pdd6' }, { kind: 'Section', title: 'Water tank', sub: 'Beam lab', route: 'tank' }];
  const r = U.paletteFilter(fake, 'water tank'); ok(r[0].route === 'tank' && r.length === 2, 'palette: the section named "Water tank" comes first; every word must match', r.map(x => x.route).join(','));
  ok(U.paletteFilter(fake, 'pdd6')[0].route === 'tank-pdd6', 'palette: the route is searched too');
  ok(U.paletteFilter(fake, 'zzz').length === 0, 'palette: no match, no results');
  app.fire('body', 'keydown', { key: 'k', ctrlKey: true }); ok(U.palette.isOpen() && doc.activeElement === app.$('#cmdk-input'), 'Ctrl+K opens the palette with the search box focused');
  app.input('#cmdk-input', 'second set'); const opts = app.$$('#cmdk-list [role="option"]');
  ok(opts.length >= 1 && opts[0].getAttribute('data-route') === 'uitest-b' && opts[0].getAttribute('aria-selected') === 'true' && app.$('#cmdk-input').getAttribute('aria-activedescendant') === 'cmdk-opt-0', 'palette: typing filters; the first result is active');
  app.input('#cmdk-input', 'set-up'); const nOpt = app.$$('#cmdk-list [role="option"]').length;
  key('#cmdk-input', 'ArrowDown'); ok(app.$('#cmdk-opt-1') && app.$('#cmdk-opt-1').getAttribute('aria-selected') === 'true' && app.$('#cmdk-opt-0').getAttribute('aria-selected') === 'false', 'palette: ArrowDown moves the active result', nOpt + ' results');
  key('#cmdk-input', 'ArrowUp'); key('#cmdk-input', 'ArrowUp'); ok(app.$('#cmdk-opt-' + (nOpt - 1)).getAttribute('aria-selected') === 'true', 'palette: ArrowUp wraps to the end');
  app.input('#cmdk-input', 'second set'); key('#cmdk-input', 'Enter'); ok(!U.palette.isOpen() && app.window.location.hash === '#uitest-b', 'palette: Enter goes there and closes', app.window.location.hash);
  app.click('#top-search'); ok(U.palette.isOpen(), 'the search button opens it'); key('#cmdk-input', 'Escape'); ok(!U.palette.isOpen(), 'Escape closes it');
  app.fire('body', 'keydown', { key: 'K', metaKey: true }); ok(U.palette.isOpen(), 'Cmd+K opens it too'); U.palette.close();
  // theme: auto, light, dark, auto
  const root = doc.documentElement;
  app.click('#top-theme'); ok(root.getAttribute('data-theme') === 'light', 'theme button: light'); app.click('#top-theme'); ok(root.getAttribute('data-theme') === 'dark', 'theme button: dark');
  app.click('#top-theme'); ok(root.getAttribute('data-theme') === null && /system/.test(app.$('#top-theme').getAttribute('aria-label')), 'theme button: back to the system setting');
}
// ---- BL.Chart: ticks, formats, legend toggles, crosshair, bands, markers, difference panel, zoom, export
{
  const K = BL.chartTicks;
  ok(JSON.stringify(K.nice(0, 100, 5)) === '[0,20,40,60,80,100]', 'chart ticks 0 to 100', JSON.stringify(K.nice(0, 100, 5)));
  const t25 = K.nice(0, 10, 4), f25 = K.format(t25); ok(t25.step === 2.5 && f25(2.5) === '2.5' && f25(5) === '5.0', 'ticks of 2.5 carry one decimal', t25.step + ' ' + f25(5));
  const tn = K.nice(-0.3, 0.3, 6), fn = K.format(tn); ok(fn(-0.2) === '−0.20' || fn(-0.2) === '−0.2', 'negative ticks use a real minus sign', fn(-0.2));
  ok(K.format(K.nice(0, 20000, 4))(10000) === '10,000', 'thousands are separated', K.format(K.nice(0, 20000, 4))(10000));
  const lt = K.log(1, 1000); ok(JSON.stringify(Array.from(lt)) === '[1,10,100,1000]' && lt.minor.length === 24, 'log ticks: decades and minor ticks');
  ok(K.format(K.log(1e-3, 10))(1e-3) === '10⁻³', 'log ticks far from 1 are powers of ten', K.format(K.log(1e-3, 10))(1e-3));
  ok(K.axisText({ label: 'Depth', unit: 'cm' }) === 'Depth (cm)' && K.axisText({ label: 'depth, cm', unit: 'cm' }) === 'depth, cm' && K.axisText({ label: '% of maximum', unit: '%' }) === '% of maximum', 'axis labels carry the unit once');
  const pts = [[0, 0], [1, 10], [2, 20]];
  ok(K.valueAt(pts, 1.5) === 15 && K.valueAt(pts, 1.5, 'step') === 10 && isNaN(K.valueAt(pts, 3)), 'value at x: line, step, outside');
  const box = h('div'); doc.body.appendChild(box);
  const ch = new BL.Chart(box, { aspect: 0.5 });
  const spec = { x: { label: 'Depth', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'Dose', unit: '%', min: 0 }, legendAlways: true, label: 'Test chart',
    series: [{ name: 'Model', color: '--s1', pts: [[0, 50], [5, 100], [10, 80]], band: [[0, 48, 52], [5, 98, 102], [10, 78, 82]] }, { name: 'Measured', color: '--s2', dash: [5, 3], markers: 'square', pts: [[0, 51], [5, 99], [10, 81]] }],
    marks: [{ x: 5, label: 'max' }], diff: { label: 'Measured minus model', unit: '%', series: [{ name: 'Difference', color: '--s2', pts: [[0, 1], [5, -1], [10, 1]] }] } };
  ch.set(spec);
  const lb = box.querySelectorAll('.chart-legend button');
  ok(lb.length === 3 && lb.every(b => b.getAttribute('aria-pressed') === 'true'), 'legend: a button for every named series', lb.length);
  { const cv = box.querySelector('canvas'), d = cv.getAttribute('aria-describedby'), sm = d && box.querySelector('#' + d);
    ok(cv.getAttribute('aria-label') === 'Test chart' && !!sm && /series/.test(sm.textContent) && /from/.test(sm.textContent) && cv.getAttribute('tabindex') === '0', 'chart canvas is named (its label), described by a summary of the series and ranges, and focusable'); }
  ok(ch.lastH > ch.mainH && ch.geo.bottom > ch.geo.T + ch.geo.ph, 'the difference panel adds height below the main plot');
  const csv = ch.csv().split('\n'); ok(csv[0] === 'depth (cm),Model (%),Measured (%),Difference (%)' && csv[2] === '5,100,99,-1', 'CSV of the shared x values', csv[0] + ' | ' + csv[2]);
  app.click(lb[1]); ok(ch.hidden.has('Measured') && box.querySelectorAll('.chart-legend button')[1].getAttribute('aria-pressed') === 'false', 'legend: a click hides the series');
  ok(ch.csv().split('\n')[0] === 'depth (cm),Model (%),Difference (%)', 'hidden series leave the CSV');
  app.click(box.querySelectorAll('.chart-legend button')[1]); ok(!ch.hidden.has('Measured'), 'legend: a second click shows it again');
  app.fire(ch.canvas, 'keydown', { key: 'Home' });
  ok(!ch.tip.hidden && ch.tip.childNodes.length === 4 && /Model 50/.test(ch.tip.textContent) && /± 2/.test(ch.tip.textContent), 'crosshair by keyboard: the tooltip lists every series, with the band', ch.tip.textContent);
  ok(/depth/.test(ch.live.textContent), 'the keyboard crosshair is read out in a live region');
  app.fire(ch.canvas, 'keydown', { key: 'Escape' }); ok(ch.tip.hidden, 'Escape hides the crosshair');
  const g = ch.geo; ch.zoomTo(g.L + g.pw * 0.2, g.L + g.pw * 0.6);
  ok(ch.zoomX && Math.abs(ch.zoomX[0] - 2) < 1e-9 && Math.abs(ch.zoomX[1] - 6) < 1e-9 && !ch.resetBtn.hidden, 'drag to zoom sets the x range and shows Reset zoom', JSON.stringify(ch.zoomX));
  app.fire(ch.canvas, 'pointerdown', { clientX: g.L + 10, clientY: g.T + 10, pointerId: 3 }); app.fire(ch.canvas, 'pointermove', { clientX: g.L + 60, clientY: g.T + 10, pointerId: 3 }); app.fire(ch.canvas, 'pointerup', { clientX: g.L + 60, clientY: g.T + 10, pointerId: 3 });
  ok(ch.zoomX[1] - ch.zoomX[0] < 4, 'a mouse drag across the plot zooms further');
  app.fire(ch.canvas, 'dblclick'); ok(ch.zoomX === null && ch.resetBtn.hidden, 'double-click resets the zoom');
  app.click(ch.menuBtn); ok(!ch.menu.hidden && ch.menuBtn.getAttribute('aria-expanded') === 'true', 'the export menu opens');
  let copied = null; const oc = BL.copy; BL.copy = t => { copied = t; }; app.click(ch.menu.querySelectorAll('button')[0]); BL.copy = oc;
  ok(copied && copied.indexOf('depth (cm)') === 0 && ch.menu.hidden, 'Copy data as CSV copies and closes the menu');
  const blob = await ch.downloadPNG(true); ok(blob && typeof blob.size === 'number', 'Download as PNG makes a picture through canvas.toBlob');
  // the old spec format still draws: log axis, bars, steps, no units, an empty chart
  const ch2 = new BL.Chart(put(h('div')), {}); ch2.set({ x: { label: 'energy deposited, MeV', min: 0 }, y: { label: 'counts, log scale', log: true, decades: 3 }, series: [{ name: 'Counts', color: '--s1', type: 'bars', pts: [[0.5, 10], [1.5, 100], [2.5, 0]] }], label: 'Pulse height' });
  ch2.set({ x: { label: 'x' }, y: { label: 'y' }, series: [{ name: 'a', type: 'step', pts: [[0, 1], [1, 2], [2, 1]] }, { name: 'b', fill: true, pts: [[0, 2], [2, 3]] }] });
  ch2.set({ x: { label: 'x' }, y: { label: '' }, series: [], empty: 'Nothing yet' });
  ok(app.consoleErrors.length === 0, 'the older chart specs still draw');
  const ch3 = new BL.Chart(put(h('div')), { screen: true }); ch3.set(spec); ok(ch3.el.className.indexOf('on-screen') >= 0, 'a chart on the stage is marked for stage colours');
  ch.destroy(); ch2.destroy(); ch3.destroy();
}
// ---- the shell: sidebar groups, breadcrumb, drawer
{
  app.visit('chamber');
  const groups = app.$$('#nav [data-g]');
  ok(groups.length >= 3 && groups.every(b => b.tagName === 'BUTTON' && b.getAttribute('aria-controls') === 'nav-list-' + b.getAttribute('data-g')), 'sidebar: one group button per area, controlling its list', groups.length);
  const gPhys = app.$('#nav-g-physics'), lPhys = app.$('#nav-list-physics');
  ok(gPhys.getAttribute('aria-expanded') === 'true' && !lPhys.hidden && /is-current/.test(gPhys.className), 'sidebar: the current group is open and marked');
  ok(app.$('#nav a[data-s="chamber"]').getAttribute('aria-current') === 'page' && app.$$('#nav a[aria-current="page"]').length === 1, 'sidebar: the current section is marked, once');
  ok(app.$('#nav-g-assess').getAttribute('aria-expanded') === 'false' && app.$('#nav-list-assess').hidden, 'sidebar: other groups start closed');
  app.click('#nav-g-assess'); ok(app.$('#nav-g-assess').getAttribute('aria-expanded') === 'true' && !app.$('#nav-list-assess').hidden && BL.store.get('navOpen', {}).assess === true, 'sidebar: a group opens and the choice is kept');
  app.visit('bench'); ok(app.$('#nav-g-assess').getAttribute('aria-expanded') === 'true', 'sidebar: an opened group stays open on another page');
  app.click('#nav-g-assess'); app.visit('chamber'); ok(app.$('#nav-g-assess').getAttribute('aria-expanded') === 'false' && BL.store.get('navOpen', {}).assess === false, 'sidebar: a closed group stays closed');
  app.click('#nav-g-physics'); ok(app.$('#nav-list-physics').hidden, 'sidebar: the current group can be closed');
  app.visit('questions'); app.visit('chamber'); ok(app.$('#nav-g-physics').getAttribute('aria-expanded') === 'true', 'sidebar: coming back to a group opens it again');
  ok(/Physics lab/.test(app.text('#crumbs')) && app.$('#crumbs [aria-current="page"]') && app.text('#crumbs [aria-current="page"]') === BL.sections(null, true).find(s => s.id === 'chamber').title, 'breadcrumb: area and section', app.text('#crumbs'));
  app.visit('uitest-a'); ok(!!app.$('#crumbs a[href="#uitest"]'), 'breadcrumb: on a set-up the section is a link back');
  ok(doc.documentElement.getAttribute('data-route') === 'uitest', 'the route is on the root element (for the shell styles)');
  // the drawer (below 1024 px): matchMedia is made to answer as a phone would
  const mm = app.window.matchMedia; app.window.matchMedia = q => ({ matches: /1023/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  app.visit('chamber');
  app.click('#top-menu');
  ok(U.drawer.isOpen() && /is-open/.test(app.$('#side').className) && app.$('#shell').hasAttribute('inert') && app.$('#top-menu').getAttribute('aria-expanded') === 'true' && !app.$('#side-scrim').hidden, 'drawer: the menu button opens it; the page behind is inert');
  ok(doc.activeElement === app.$('#nav a[data-s="chamber"]'), 'drawer: focus goes to the current section');
  const foc = Array.from(app.$('#side').querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')).filter(e => !e.closest('[hidden]'));
  foc[foc.length - 1].focus(); app.fire('#side', 'keydown', { key: 'Tab' });
  ok(doc.activeElement === foc[0], 'drawer: Tab from the last control goes round to the first');
  foc[0].focus(); app.fire('#side', 'keydown', { key: 'Tab', shiftKey: true });
  ok(doc.activeElement === foc[foc.length - 1], 'drawer: Shift+Tab from the first goes to the last');
  app.fire('#side', 'keydown', { key: 'Escape' });
  ok(!U.drawer.isOpen() && !app.$('#shell').hasAttribute('inert') && app.$('#side').hasAttribute('inert') && doc.activeElement === app.$('#top-menu'), 'drawer: Escape closes it and focus returns to the menu button');
  app.click('#top-menu'); app.click('#nav a[data-s="bench"]');
  ok(!U.drawer.isOpen() && app.window.location.hash === '#bench', 'drawer: following a link closes it');
  app.click('#top-menu'); app.click('#side-close'); ok(!U.drawer.isOpen(), 'drawer: the close button closes it');
  app.window.matchMedia = mm; U.drawer.close();
  ok(!app.$('#side').hasAttribute('inert') && !app.$('#shell').hasAttribute('inert'), 'drawer: on a wide screen the sidebar is never inert');
}
// ---- set-ups: links, the "More set-ups" menu, the phone button; the menu component
{
  app.visit('uitest-b');
  const C = put(U.chips({ view: 'uitest', current: 'b', id: 't-chips' }));
  ok(app.$('#uitest-preset-a').tagName === 'A' && app.$('#uitest-preset-a').getAttribute('href') === '#uitest-a' && app.$('#uitest-preset-a').getAttribute('data-preset') === 'a', 'chips: each set-up is a link with its id, href and preset id');
  ok(app.$('#t-chips-more').hidden === true && /Set-ups \(2\)/.test(app.text('#t-chips-open')) && app.$('#t-chips-open').getAttribute('aria-haspopup') === 'menu', 'chips: "More set-ups" waits for a measurement; the phone button counts the set-ups');
  app.click('#t-chips-open');
  const items = app.$$('#t-chips-sheet .ui-menu-item');
  ok(app.$('#t-chips-open').getAttribute('aria-expanded') === 'true' && app.$('#t-chips-sheet').getAttribute('role') === 'menu' && items.length === 2 && items.every(i => i.getAttribute('role') === 'menuitem'), 'set-ups menu: opens with every set-up as a menu item', items.length);
  ok(items[1].getAttribute('aria-current') === 'true' && doc.activeElement === items[1], 'set-ups menu: the current set-up is marked and takes the focus');
  app.fire(items[1], 'keydown', { key: 'ArrowDown' }); ok(doc.activeElement === items[0], 'set-ups menu: arrow keys move round the items');
  app.fire(items[0], 'keydown', { key: 'Escape' }); ok(!app.$('#t-chips-sheet') && app.$('#t-chips-open').getAttribute('aria-expanded') === 'false' && doc.activeElement === app.$('#t-chips-open'), 'set-ups menu: Escape closes it and returns the focus');
  app.click('#t-chips-open'); app.click(app.$$('#t-chips-sheet .ui-menu-item')[0]);
  ok(app.window.location.hash === '#uitest-a' && !app.$('#t-chips-sheet'), 'set-ups menu: choosing a set-up opens it and closes the menu', app.window.location.hash);
  C.setCurrent('a'); ok(app.$('#uitest-preset-a').getAttribute('aria-current') === 'true' && app.$('#uitest-preset-b').getAttribute('aria-current') === null, 'chips: setCurrent marks the new set-up');
  const W = put(U.chips({ view: 'uitest', wrap: true, id: 't-chips-w' })); ok(/is-wrap/.test(W.className), 'chips: wrap keeps every chip on view');
  const E = put(U.chips({ view: 'nosuchview', id: 't-chips-e' })); ok(E.hidden === true, 'chips: a section with no set-ups shows no set-up bar');
  // the menu on its own
  let picked = 0; const mb = put(h('button', { id: 't-menu-btn', type: 'button', text: 'Actions' }));
  const M = U.menu(mb, { id: 't-menu', label: 'Actions', items: () => [{ label: 'First', onSelect: () => { picked = 1; } }, { label: 'Second', sub: 'with a note', onSelect: () => { picked = 2; } }] });
  ok(!app.$('#t-menu-btn').hasAttribute('aria-controls') && app.$('#t-menu-btn').getAttribute('aria-haspopup') === 'menu', 'menu: a closed menu is not in the page, so its button controls nothing yet');
  app.click('#t-menu-btn'); ok(M.isOpen() && app.$('#t-menu-btn').nextElementSibling === app.$('#t-menu') && app.$('#t-menu-btn').getAttribute('aria-controls') === 't-menu', 'menu: opens right after its button (reading and Tab order), controlled by it');
  app.fire(app.$$('#t-menu .ui-menu-item')[0], 'keydown', { key: 'End' }); ok(doc.activeElement === app.$$('#t-menu .ui-menu-item')[1], 'menu: End goes to the last item');
  app.click(app.$$('#t-menu .ui-menu-item')[1]); ok(picked === 2 && !M.isOpen() && !app.$('#t-menu') && doc.activeElement === app.$('#t-menu-btn') && !app.$('#t-menu-btn').hasAttribute('aria-controls'), 'menu: an item runs its action, closes the menu and gives the focus back to the button');
  app.click('#t-menu-btn'); app.fire('body', 'pointerdown'); ok(!M.isOpen(), 'menu: a click outside closes it');
  app.fire('#t-menu-btn', 'keydown', { key: 'ArrowUp' }); ok(M.isOpen() && doc.activeElement === app.$$('#t-menu .ui-menu-item')[1], 'menu: ArrowUp on the button opens it at the last item'); M.close();
}
// ---- the named-machine notice, tabs, tiles, the page head
{
  const N = put(U.notice({ id: 't-note' }));
  ok(N.tagName !== 'DETAILS' && !N.hidden && /Matched to published data/.test(app.text('#t-note-text')) && /not the manufacturer/.test(app.text('#t-note-text')) && /not affiliated with or endorsed by any manufacturer/.test(app.text('#t-note')), 'notice: one visible line, never folded, that says "not affiliated"');
  ok(app.text('#t-note-text').length < 120 && N.querySelector('a').getAttribute('href') === '#about' && /About these data/.test(app.text('#t-note-link')), 'notice: the line is short and links to the full statement on the About page');
  const N2 = put(U.notice({ id: 't-note2', textId: 't-note2-p', text: 'Own words.' })); ok(app.text('#t-note2-p') === 'Own words.' && !N2.hidden, 'notice: own text, own id');
  const HL = put(U.hint('Press Run.', { id: 't-hint' })); ok(app.text('#t-hint') === 'Press Run.' && HL.set('Again').textContent === 'Again', 'hint: one quiet line, and set() replaces the text');
  const S = put(U.tabs({ id: 't-sub', sub: true, items: [['a', 'A'], ['b', 'B']], value: 'a' })); ok(/\bsub\b/.test(S.className) && S.getAttribute('role') === 'tablist', 'tabs: sub-tabs are a segmented tab list');
  const T = put(U.tile({ id: 't-long', label: 'Interval', value: 1.5 }));
  ok(!/is-long|is-xlong/.test(T.className), 'tile: a short value keeps the full size');
  T.update({ value: '0.146 to 0.262' }); ok(/is-xlong/.test(T.className) && app.text('#t-long-value') === '0.146 to 0.262', 'tile: a long value is set smaller, never cut');
  T.update({ value: '8.09 × 1.62', unit: 'cm' }); ok(/is-long/.test(T.className) && !/is-xlong/.test(T.className), 'tile: a medium value is one step smaller');
  const wb = U.workbench({ id: 't-wb2', title: 'Head', purpose: 'A purpose long enough to need two lines.', presets: { view: 'uitest', current: 'a' } });
  ok(/is-clamped/.test(wb.head.querySelector('.wb-purpose').className) && app.$$('.wb-title-row').length >= 1, 'page head: the purpose is clamped to one line');
  ok(wb.head.querySelector('.wb-title-row').contains(wb.chips) && /is-menu/.test(wb.chips.className) && !!wb.root.querySelector('#uitest-preset-a') && /First set-up/.test(wb.chips.querySelector('.ui-chips-open').textContent), 'page head: the set-ups are one menu button beside the title, named for the current one; the links stay in the page');
  const wbh = U.workbench({ id: 't-wb3', title: 'Hint', stageTitle: 'Picture', presets: { view: 'uitest' } });
  ok(typeof wbh.hint === 'function' && wbh.under.hidden === true, 'workbench: the line under the stage is hidden until it has something');
  const he = wbh.hint('Try this.'); ok(he.id === 't-wb3-hint' && wbh.hint('Try that.') === he && /Try that/.test(he.textContent) && he.parentNode.classList.contains('wb-statusline') && wbh.under.hidden === true, 'workbench: wb.hint puts one line in the empty status line, and calling it again replaces the text');
  wbh.status('Ready.'); ok(he.parentNode.classList.contains('wb-hint-slot') && wbh.under.hidden === false, 'workbench: with the first status the hint goes under the stage'); wbh.status(''); ok(he.parentNode.classList.contains('wb-hint-slot'), 'workbench: and it stays there');
  ok(/Set-ups \(2\)/.test(wbh.chips.querySelector('.ui-chips-open').textContent), 'page head: with no current set-up the button reads "Set-ups (n)"');
  doc.body.appendChild(wb.root);
  const more = app.$('#t-wb2-purpose-more'); more.hidden = false; app.click(more);
  ok(more.getAttribute('aria-expanded') === 'true' && !/is-clamped/.test(app.$('#t-wb2-purpose').className) && /Show less/.test(more.textContent), 'page head: "Show more" opens the whole purpose');
}
ok(app.errors.length === 0 && app.consoleErrors.length === 0, 'no errors collected', JSON.stringify(app.errors.slice(0, 2)) + app.consoleErrors.slice(0, 2).join(' | '));
console.log(bad ? 'FAILED ' + bad + ' of ' + n + ' checks' : 'all ' + n + ' checks passed');
process.exit(bad ? 1 : 0);
