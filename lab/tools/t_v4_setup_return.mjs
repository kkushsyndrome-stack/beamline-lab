// Focused browser regression for setup baselines across visits and default table precision.
// node lab/tools/t_v4_setup_return.mjs [--page <built page>]
import { launch, findBrowser } from './browser.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

const args = process.argv.slice(2), pi = args.indexOf('--page');
const page = pi >= 0 ? args[pi + 1] : join(lab, 'beamline-lab.html');
if (!findBrowser() || !existsSync(page)) { console.log('note: browser or built page unavailable; checks not run'); process.exit(0); }
let checks = 0, bad = 0;
const ok = (value, label, detail) => { checks++; if (!value) { bad++; console.log('FAIL ' + label + ' ' + JSON.stringify(detail)); } };
const s = await launch({ width: 390, height: 760 });
const J = code => s.eval(code);
// Let snapshot/layout frame callbacks finish without a fixed delay.
const settled = () => J('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))');
const go = async (route, selector) => {
  await J(`BL.go(${JSON.stringify(route)}); true`);
  await s.waitFor(`location.hash === ${JSON.stringify('#' + route)} && !!document.querySelector(${JSON.stringify(selector)})`);
  await settled();
};
const click = async selector => {
  await J(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw Error('Missing control: ' + ${JSON.stringify(selector)}); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.click(); return true; })()`);
  await settled();
};
const input = async (selector, value) => {
  await J(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw Error('Missing field: ' + ${JSON.stringify(selector)}); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.value = ${JSON.stringify(String(value))}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await settled();
};
const changed = () => J("!!document.querySelector('.setup-changed:not([hidden])')");
const value = selector => J(`document.querySelector(${JSON.stringify(selector)})?.value`);

try {
  await s.open(page + '?nogl', 'home');
  await J("BL.store.set('tourDone', true); BL.setRole('romp', true); true");

  // A retained topic must remember its original baseline even in a new history entry.
  await go('accel-pulses', '#accel-prf');
  const prf = await value('#accel-prf'), editedPrf = +prf === 275 ? 300 : 275;
  ok(!(await changed()), 'pulse setup starts unchanged');
  await input('#accel-prf', editedPrf);
  ok(await changed(), 'pulse edit is marked');
  await go('about', '#view'); await go('accel-pulses', '#accel-prf');
  ok(+(await value('#accel-prf')) === editedPrf && await changed(), 'fresh named visit retains and marks the pulse edit', await value('#accel-prf'));
  await click('#accel-setup-reset');
  await s.waitFor(`document.getElementById('accel-prf')?.value === ${JSON.stringify(prf)}`);
  ok(!(await changed()), 'fresh-visit Reset restores the opening value and clears Changed');

  await input('#accel-prf', editedPrf);
  // Only bl identifies the entry. Focus and scroll coordinates update as the page is left.
  const entry = await J('history.state.bl');
  await go('about', '#view');
  await J('history.back(); true');
  await s.waitFor("location.hash === '#accel-pulses' && !!document.getElementById('accel-prf')"); await settled();
  const returned = await J('({ bl: history.state.bl, kind: BL.navKind() })');
  ok(Number.isFinite(entry) && returned.bl === entry && returned.kind === 'back', 'browser Back returns to the same history entry', { entry, returned });
  ok(+(await value('#accel-prf')) === editedPrf && await changed(), 'Back retains the edit and Changed status');
  await click('#accel-setup-reset');
  await s.waitFor(`document.getElementById('accel-prf')?.value === ${JSON.stringify(prf)}`);
  ok(!(await changed()), 'Reset after Back uses the original baseline');

  // A dock snapshot on the PDD tab alone cannot restore the isodose settings.
  await go('beams-import', '#beams-tab-iso');
  const beamStart = await J('JSON.parse(JSON.stringify(BL.beamview.state))');
  await click('#beams-tab-iso');
  await input('#beams-iso-fx', +beamStart.iso.fx + 1);
  await click('#beams-tab-pdd');
  await input('#beams-ssd', 110);
  ok(await changed(), 'beam edits across tabs are marked');
  await go('about', '#view'); await go('beams-import', '#beams-ssd');
  ok(await changed() && await J(`BL.beamview.state.iso.fx === ${+beamStart.iso.fx + 1}`), 'fresh beam visit recognises retained settings on an unmounted tab');
  await J('location.reload(); true');
  await s.waitFor("window.BL && document.getElementById('beams-ssd') && BL.beamview.state"); await settled();
  ok(await changed(), 'reload keeps the original beam setup baseline');
  await click('#beams-setup-reset');
  await s.waitFor(`BL.beamview.state.iso.fx === ${beamStart.iso.fx} && !document.querySelector('.setup-changed:not([hidden])')`);
  ok(await J(`BL.beamview.state.ssd === ${JSON.stringify(beamStart.ssd)}`), 'Reset restores beam SSD together with the hidden isodose setting');
  await click('#beams-tab-iso');
  ok(+(await value('#beams-iso-fx')) === beamStart.iso.fx, 'reopened isodose dock displays the restored value');

  // Exercise the shipped default table renderer at compact width. The two rounded
  // values coincide deliberately: sorting must still use their original numbers.
  await go('about', '#view');
  await J(`(() => { window.precisionTable = BL.ui.table({ id: 'setup-return-table', caption: 'Default precision regression', sortable: true, columns: [{ key: 'label', label: 'Sample' }, { key: 'value', label: 'Value', num: true }], rows: [{ label: 'high', value: 1.23456789 }, { label: 'low', value: 1.23456711 }, { label: 'integer', value: 12 }] }); document.getElementById('view').appendChild(precisionTable); return true; })()`);
  const cells = await J("[...document.querySelectorAll('#setup-return-table tbody tr')].map(r => [...r.cells].map(c => c.textContent))");
  ok(cells[0][1] === '1.23457' && cells[1][1] === '1.23457' && cells[2][1] === '12', 'default table rounds displayed decimals to six significant figures', cells);
  await click('#setup-return-table-sort-value');
  let order = await J("[...document.querySelectorAll('#setup-return-table tbody tr')].map(r => r.cells[0].textContent)");
  ok(order.join(',') === 'low,high,integer' && await J("document.querySelector('#setup-return-table th[aria-sort=ascending]')?.textContent === 'Value'"), 'ascending sort uses raw numbers despite identical rounded text', order);
  await click('#setup-return-table-sort-value');
  order = await J("[...document.querySelectorAll('#setup-return-table tbody tr')].map(r => r.cells[0].textContent)");
  ok(order.join(',') === 'integer,high,low', 'descending sort reverses the raw numeric order', order);
  const raw = await J('precisionTable.rows().map(r => r.value)');
  ok(raw[0] === 1.23456789 && raw[1] === 1.23456711 && raw[2] === 12, 'rounding and sorting preserve source values', raw);
  ok(await J('document.documentElement.scrollWidth <= innerWidth + 1'), 'compact table does not overflow the page');
  ok(!s.errors().length, 'no browser errors', s.errors());
} finally { await s.close(); }
console.log(`${bad ? 'FAILED' : 'ok'}: ${checks - bad}/${checks} checks`);
process.exit(bad ? 1 : 0);
