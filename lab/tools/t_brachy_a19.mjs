// A19: CLRP 2008 microSelectron-v2 anisotropy, source orientation, tutorials and the two small UI repairs.
// node tools/t_brachy_a19.mjs [--page path-to-isolated-build]
import fs from 'node:fs';
import { boot } from './dom.mjs';
let n = 0, fails = 0;
function ok(name, pass, data = '') { n++; if (!pass) fails++; console.log(`${pass ? 'ok' : 'FAIL'} ${name}${data ? ': ' + data : ''}`); }
const arg = process.argv.indexOf('--page');
if (arg >= 0) {
  const { launch } = await import('./browser.mjs');
  const browser = await launch({ width: 375, height: 812, port: 9339 });
  try {
    await browser.open(process.argv[arg + 1], 'brachy-tg43');
    await browser.waitFor('window.BL && BL.brachy && document.querySelector("#br-f")');
    ok('real browser labels Ir-192 as CLRP table', await browser.eval('document.querySelector("#br-f").textContent.includes("CLRP 2008 table")'));
    await browser.open(process.argv[arg + 1], 'brachy-safety');
    const invalid = await browser.eval(`(() => {const card=document.querySelector('#br-pred-wall-card'),b=card.querySelector('input'); b.value='abc'; document.querySelector('#br-pred-wall-check').click(); return card.querySelector('.ui-predict').getAttribute('data-state') + '|' + document.querySelector('#br-pred-wall-result').textContent;})()`);
    ok('real browser blocks nonnumeric prediction', invalid === 'open|', invalid);
    ok('real browser has no load or console errors', browser.errors().length === 0, JSON.stringify(browser.errors()));
    for (const choice of [1, 2]) {
      const result = await browser.eval(`(() => {
        const q = s => document.querySelector(s), click = s => q(s).click(), value = id => parseFloat(q('#' + id + '-value').textContent);
        if(q('#br-sf-reset')) click('#br-sf-reset');
        click('#br-sf-0-0'); click('#br-sf-1-0'); click('#br-sf-2-${choice}');
        const gated = !q('#br-sf-3-0') && !!q('#br-sf-recover') && document.activeElement.id === 'br-sf-recover';
        const before = value('br-s-pat'); click('#br-sf-recover');
        const recovered = !!q('#br-sf-3-0') && value('br-s-pat') > before && !!q('#br-sf-recovered');
        const after = value('br-s-pat'); click('#br-sf-3-0');
        return gated && recovered && !!q('#br-sf-end') && value('br-s-pat') === after;
      })()`);
      ok(`real browser unsafe third choice ${choice} requires recovery before survey`, result);
    }
    for (const theme of ['dark', 'light']) {
      await browser.setTheme(theme);
      await browser.eval('document.documentElement.style.setProperty("--ts", "1.5")');
      await browser.eval(`(() => {const again=document.querySelector('#br-pred-wall-again'); if(again)again.click(); document.querySelector('#br-pred-wall-card input').value='30';document.querySelector('#br-pred-wall-check').focus();})()`);
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      ok(`phone ${theme} keyboard prediction works at 150% text`, await browser.eval('document.querySelector("#br-pred-wall").getAttribute("data-state") === "revealed"'));
      ok(`phone ${theme} at 150% text has no page overflow`, await browser.eval('document.documentElement.scrollWidth <= innerWidth + 1'));
    }
  } finally { await browser.close(); }
}
const app = boot({ mods: ['mods/brachy.js', 'mods/brachy_data.js'], content: ['content/t_set7.js'], quiet: true });
const X = app.BL.brachy;
const near = (a, b, tol = 1e-12) => Math.abs(a - b) <= tol;
ok('module loads', app.errors.length === 0, JSON.stringify(app.errors));
// Checked numerical fixture travels with the test; lab/briefs is local-only and absent in clean checkouts.
const reference = JSON.parse(fs.readFileSync(new URL('../validation/brachy_clrp_2008.json', import.meta.url), 'utf8'));
const radii = reference.radius_cm, rows = reference.rows_angle_deg_then_F;
const m = X.model('ir192', { gsrc: 'pub', useF: true });
let worst = 0;
for (const [theta, values] of rows) for (let j = 0; j < radii.length; j++) worst = Math.max(worst, Math.abs(m.F(radii[j], theta) - values[j]));
ok('470 table nodes match the source-derived numerical fixture within 1e-12', rows.length === 47 && worst <= 1e-12, String(worst));
ok('A19 axial reference values', near(m.F(2, 0), .635) && near(m.F(3, 0), .658));
ok('tip and cable remain distinct', near(m.F(2, 180), .592) && m.F(2, 0) !== m.F(2, 180));
ok('bilinear midpoint in both coordinates', near(m.F(2.5, 2.5), (.645 + .669 + .654 + .677) / 4));
ok('reference point unchanged', near(m.rate(1000, 1, 90), 1109, 1e-9));
ok('boundary holding is finite and explicit', near(m.F(.2, 0), .630) && near(m.F(25, 180), .830) && /unvalidated/.test(m.fNote));
ok('invalid coordinates rejected', [m.F(0, 0), m.F(1, -1), m.F(1, 181), m.F(NaN, 90)].every(Number.isNaN));
const d = { x: 0, y: 0, z: 0, ax: 0, ay: 1, az: 0, t: 1 };
const doses = X.superpose(m, [d], 40000, [[0, 2, 0], [0, -2, 0]]);
ok('positive dwell axis maps to tip and reversing it swaps the end doses', near(doses[0] / doses[1], .635 / .592) && near(X.superpose(m, [{ ...d, ay: -1 }], 40000, [[0, 2, 0]])[0], doses[1]));
for (const id of ['co60', 'cs137', 'pd103']) {
  const source = X.model(id, { gsrc: 'pub', useF: true }), generic = X.fModel(id === 'pd103' ? 'seed' : 'hdr');
  ok(`${id} retains its existing illustrative anisotropy`, near(source.F(2, 15), generic(2, 15)));
}
ok('I-125 retains TG-43U1 and symmetry', near(X.model('i125', { gsrc: 'pub', useF: true }).F(2, 20), .727) && near(X.model('i125', { gsrc: 'pub', useF: true }).F(2, 160), .727));
ok('useF false still gives isotropy', X.model('ir192', { gsrc: 'pub', useF: false }).F(2, 0) === 1);
for (const [r, phi] of [[1, .971], [2, .962], [3, .962], [5, .962], [10, .970], [20, .977]]) {
  ok(`angular integral agrees with published phi at ${r} cm within 0.002`, near(m.phiAn(r), phi, .002), m.phiAn(r).toFixed(6));
}
app.visit('brachy-safety'); app.pump(3);
const $ = s => app.$(s), predict = $('#br-pred-wall-card'), box = predict.querySelector('input');
for (const bad of ['', 'abc', 'Infinity', '12oops']) {
  box.value = bad; app.click('#br-pred-wall-check'); app.pump(1);
  ok(`prediction rejects ${JSON.stringify(bad)} before revealing`, predict.querySelector('.ui-predict').getAttribute('data-state') === 'open' && !$('#br-pred-wall-result').textContent);
}
box.value = '30'; app.click('#br-pred-wall-check'); app.pump(1);
ok('finite prediction reveals normally', predict.querySelector('.ui-predict').getAttribute('data-state') === 'revealed' && /30/.test(predict.textContent));
app.click('#br-sf-0-0'); app.click('#br-sf-1-0');
const recovery = $('#br-sf-2-0').textContent;
ok('exercise removes applicator into in-room container before moving patient', /removes the applicator/.test(recovery) && /in the room/.test(recovery) && !/Move the patient/.test(recovery));
app.click('#br-sf-2-0');
ok('exercise surveys before patient evacuation', /Survey the patient and container.*then move the patient out.*repeat survey/.test($('#br-sf-3-0').textContent));
const beforeSurvey = $('#br-s-pat').textContent, staffBefore = $('#br-s-staff').textContent;
app.click('#br-sf-3-0');
ok('final survey adds no unshielded-phase patient or staff dose', $('#br-s-pat').textContent === beforeSurvey && $('#br-s-staff').textContent === staffBefore);
ok('best path accumulates 95 seconds of patient exposure before shielding', /1170.6/.test($('#br-s-pat').textContent) && /0.92/.test($('#br-s-staff').textContent));
// Both unsuccessful recovery choices must establish shielding before a survey can begin.
const reading = id => parseFloat($('#' + id + '-value').textContent);
const patientRate = X.model('ir192', { gsrc: 'pub', useF: false }).rate(40000, 1, 90);
for (const [choice, seconds, distance] of [[1, 900, 1], [2, 30, .2]]) {
  app.click('#br-sf-reset'); app.click('#br-sf-0-0'); app.click('#br-sf-1-0'); app.click('#br-sf-2-' + choice);
  const exposureSeconds = 55 + seconds;
  const staffDose = 10 * 40000 / 3600 / 10000 * (10 / 36 + 45 / 2.25 + seconds / distance ** 2);
  ok(`unsafe third choice ${choice} leaves source unrecovered and blocks survey`, !$('#br-sf-3-0') && !$('#br-sf-end') && !!$('#br-sf-recover') && /source remains in the patient/i.test($('#br-sf-recover').parentNode.textContent));
  ok(`unsafe third choice ${choice} keeps exposure and elapsed time`, Math.abs(reading('br-s-el') - exposureSeconds / 60) <= .051 && Math.abs(reading('br-s-pat') - patientRate * exposureSeconds / 3600) <= .051 && Math.abs(reading('br-s-staff') - staffDose) <= .0051);
  ok(`unsafe third choice ${choice} focuses required recovery without repeating unsafe options`, document.activeElement.id === 'br-sf-recover' && $('#br-sf-2-' + choice).getAttribute('aria-disabled') === 'true');
  if (choice === 2) ok('carry-out branch explicitly stops before removal in this simplified scenario', /stopped before applicator removal/.test($('#br-sf-why2').textContent));
  app.click('#br-sf-recover');
  const recoveredSeconds = exposureSeconds + 40, patient = reading('br-s-pat'), staff = reading('br-s-staff');
  ok(`unsafe third choice ${choice} adds 40 s and both doses for corrective recovery`, Math.abs(reading('br-s-el') - recoveredSeconds / 60) <= .051 && Math.abs(patient - patientRate * recoveredSeconds / 3600) <= .051 && Math.abs(staff - (staffDose + 10 * 40000 / 3600 / 10000 * 40 / .8 ** 2)) <= .0051);
  ok(`unsafe third choice ${choice} enables survey only after confirmed recovery`, !!$('#br-sf-3-0') && !$('#br-sf-recover') && !!$('#br-sf-recovered') && document.activeElement.id === 'br-sf-3-0');
  app.click('#br-sf-2-' + choice);
  ok(`unsafe third choice ${choice} cannot replay the unsafe action`, reading('br-s-pat') === patient && reading('br-s-staff') === staff);
  app.click('#br-sf-3-0');
  ok(`unsafe third choice ${choice} survey adds 120 s with no extra unshielded dose`, !!$('#br-sf-end') && Math.abs(reading('br-s-el') - (recoveredSeconds + 120) / 60) <= .051 && reading('br-s-pat') === patient && reading('br-s-staff') === staff);
}
for (const choice of [1, 2]) {
  app.visit('labs'); app.pump(2);
  const saved = app.BL.store.get('brachy', {});
  saved.sf.log = [0, 0, choice, 0]; delete saved.sf.recovered;
  app.BL.store.set('brachy', saved);
  app.visit('brachy-safety'); app.pump(2);
  ok(`legacy unsafe completion ${choice} returns to required recovery`, !!$('#br-sf-recover') && !$('#br-sf-3-0') && !$('#br-sf-end') && app.BL.store.get('brachy', {}).sf.log.length === 3);
}
app.visit('brachy-own'); app.pump(3);
const importOpen = app.BL.importer.open;
app.BL.importer.open = o => o.onData(X.ownSampleScan());
app.click('#br-own-load'); app.pump(2); app.BL.importer.open = importOpen;
app.input('#br-own-rep', '70.1\n70.2');
app.input('#br-o-T', '22'); app.pump(2);
ok('own-data chamber temperature changes', $('#br-o-T').value === '22');
app.visit('brachy-sources'); app.pump(2);
history.state = { bl: 712 };
app.visit('brachy-own'); app.pump(3);
ok('fresh own-data setup restores chamber temperature with no Changed mark', +$('#br-o-T').value === 20 && !Array.from(app.$$('.setup-changed')).some(e => !e.hidden));
ok('fresh own-data setup keeps imported scan and typed readings', /17 readings/.test($('#br-own-status').textContent) && $('#br-own-rep').value === '70.1\n70.2');
console.log(`${n} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
