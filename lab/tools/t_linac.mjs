// The linac walk-through (src/linac.js): every preset opens, the part selector and the stage bar work, modes switch.
import { boot } from './dom.mjs';
const app = boot({ mods: [] });
let bad = 0;
const ok = (name, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : '')); if (!cond) bad++; };
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL;
const errs = () => app.errors.length;
for (const p of ['x6', 'x18', 'fff', 'electron']) { app.visit('linac-' + p); app.pump(3); ok('preset #linac-' + p + ' opens', errs() === 0 && app.text('#linac-info').length > 200); }
ok('four presets are registered', (BL.PRESETS.linac || []).length === 4);
app.visit('linac'); app.pump(2);
ok('mode, energy and filter controls exist', !!app.document.getElementById('linac-mode-x') && !!app.document.getElementById('linac-beam-mv10') && !!app.document.getElementById('linac-fff-out'));
app.click('#linac-beam-mv18'); app.pump(2); ok('energy 18 MV shows in the beam tile', /18 MV/.test(app.text('#linac-t-beam')));
app.click('#linac-fff-out'); app.pump(2); ok('filter out is noted', /out/.test(app.text('#linac-t-beam')));
app.click('#linac-stage-5'); app.pump(1); ok('stage 6 selects the target', /X-ray target/.test(app.text('#linac-part-name')), app.text('#linac-part-name'));
app.input('#linac-part', 'bend'); app.pump(1); ok('the part selector chooses the bending magnet', /Bending magnet/.test(app.text('#linac-part-name')), app.text('#linac-part-name'));
ok('the bending magnet page links to the Treatment machines section', /machines-bending/.test(JSON.stringify(Array.from(app.document.querySelectorAll('a')).map(a => a.getAttribute('href')))));
app.click('#linac-mode-e'); app.pump(2); ok('electron mode shows R90', /R90/.test(app.text('#linac-facts')));
app.click('#linac-mode-x'); app.pump(2);
app.click('#head-field-20'); app.pump(2); ok('field size control rebuilds the bench scene', errs() === 0);
ok('BL.headScene is still available', typeof BL.headScene === 'function' && BL.headScene({ beam: 'mv6', filter: true, field: 10 }).ops.length > 10);
app.visit('home'); ok('leaving raises no error', errs() === 0);
console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
