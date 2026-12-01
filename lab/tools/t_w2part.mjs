// Own data in the proton and ion lab: a measured depth-dose curve set beside the model Bragg peak (BL.particles.ownCurve,
// ownMetrics, compareOwn), the page that shows it, and the answers of the tutorial w2ptown.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/particles.js'], content: 'all' });
let bad = 0;
const ok = (name, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : '')); if (!cond) bad++; };
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, P = BL.particles, errs = () => app.errors.length;
const near = (a, b, t) => Math.abs(a - b) <= t;

// the model read back from itself: a curve sampled from the model with no noise returns the model's own numbers
const mod = P.braggCurve(150, 0), zs = [], ds = [];
for (let z = 0; z <= mod.r80 + 2; z += 0.05) { zs.push(z); ds.push(P.braggAnalytic(z, 150, 0)); }
const self = P.compareOwn(P.ownCurve({ kind: 'table', name: 'model', columns: [{ name: 'depth', unit: 'cm' }, { name: 'dose' }], rows: zs.map((z, i) => [z, ds[i]]) }), 150, 0);
ok('the model sampled on a 0.5 mm grid reads back its own R80 within 0.1 mm', near(self.rangeDiff, 0, 0.1), self.rangeDiff.toFixed(3) + ' mm');
ok('...and its own distal fall-off within 0.15 mm', near(self.rows.find(r => r.key === 'fall').diff, 0, 0.15));
ok('...and the energy that matches its R80 is 150 MeV', near(self.eMatch, 150, 0.1), self.eMatch.toFixed(3));

// the synthetic sample used by the tutorial
const t = P.ownSample(5), c = P.ownCurve(t), a = P.compareOwn(c, 150, 0.3), row = k => a.rows.find(r => r.key === k);
ok('the sample is a table of 180 readings in mm, marked as not a measurement', t.rows.length === 180 && t.fromSample && /not a measurement/.test(t.name));
ok('the sample is reproducible (same seed, same numbers)', JSON.stringify(P.ownSample(5).rows) === JSON.stringify(t.rows) && JSON.stringify(P.ownSample(6).rows) !== JSON.stringify(t.rows));
ok('tutorial: sample R80 is 158.2 mm', near(row('r80').mine, 158.2, 0.3), row('r80').mine.toFixed(3));
ok('tutorial: sample distal fall-off is 2.56 mm', near(row('fall').mine, 2.56, 0.2), row('fall').mine.toFixed(3));
ok('tutorial: range difference at 150 MeV and 0.3% spread is +0.65 mm', near(a.rangeDiff, 0.65, 0.15), a.rangeDiff.toFixed(3));
ok('tutorial: the model R80 equals the sample R80 at 150.36 MeV', near(a.eMatch, 150.36, 0.15), a.eMatch.toFixed(3));
ok('the sample is within the 1 mm teaching tolerance for R80 and R90', Math.abs(row('r80').diff) <= 1 && Math.abs(row('r90').diff) <= 1);
ok('a 3 mm range error is outside it', Math.abs(P.compareOwn(P.ownCurve({ kind: 'table', columns: [{ name: 'depth', unit: 'mm' }, { name: 'dose' }], rows: t.rows.map(r => [r[0] + 3, r[1]]) }), 150, 0.3).rows.find(r => r.key === 'r80').diff) > 1);

// units: mm and cm give the same curve; a column map of the importer is honoured; short or truncated data are refused
const cmTable = { kind: 'table', name: 'x', columns: [{ name: 'depth', unit: 'cm' }, { name: 'dose' }], rows: t.rows.map(r => [r[0] / 10, r[1]]) };
ok('depths in cm and in mm give the same R80', near(P.ownMetrics(P.ownCurve(cmTable)).r80, P.ownMetrics(c).r80, 1e-9));
const mapped = { kind: 'table', name: 'x', columns: [{ name: 'a' }, { name: 'b' }], rows: [], map: { depth: { values: t.rows.map(r => r[0] / 10) }, dose: { values: t.rows.map(r => r[1]) } } };
ok('an importer column map (values already in cm) is used', near(P.ownMetrics(P.ownCurve(mapped)).r80, P.ownMetrics(c).r80, 1e-9));
const shuffled = { kind: 'table', name: 'x', columns: [{ name: 'depth', unit: 'mm' }, { name: 'dose' }], rows: t.rows.slice().reverse().concat([t.rows[10]]) };
ok('unsorted rows and a repeated depth are sorted and averaged', near(P.ownMetrics(P.ownCurve(shuffled)).r80, P.ownMetrics(c).r80, 0.01));
let msg = ''; try { P.ownCurve({ kind: 'table', columns: [{ name: 'd', unit: 'mm' }, { name: 'v' }], rows: [[0, 1], [1, 2], [2, 3]] }); } catch (e) { msg = e.message; }
ok('fewer than eight readings are refused with a message', /eight readings/.test(msg), msg);
msg = ''; try { P.ownCurve({ kind: 'table', columns: [{ name: 'd', unit: 'mm' }, { name: 'v' }], rows: t.rows.filter(r => r[0] < 150) }); } catch (e) { msg = e.message; }
ok('a curve that stops before the distal fall-off is refused', /does not fall to 20%/.test(msg), msg);
const deep = P.compareOwn(P.ownCurve({ kind: 'table', columns: [{ name: 'd', unit: 'mm' }, { name: 'v' }], rows: t.rows.filter(r => r[0] >= 20) }), 150, 0.3);
ok('a curve that starts 2 cm deep gives no entrance dose', !isFinite(deep.rows.find(r => r.key === 'ent').mine));

// the page
app.visit('particles-bragg'); app.pump(3);
ok('the Bragg page has the own-data panel and the load button', !!app.document.getElementById('pt-own-panel') && !!app.document.getElementById('pt-own-open'));
ok('the privacy note is shown on the page', /browser|device|upload/i.test(app.text('#pt-own-panel')));
app.input('#pt-bragg-spread', '0.3'); app.pump(2);
ok('P.addOwn hands a table to the open page', P.addOwn(t) === true);
app.pump(2);
ok('my R80 appears in the table', /158\.2/.test(app.text('#pt-own-m-r80')), app.text('#pt-own-m-r80'));
ok('the range difference tile shows +0.65 mm and the tolerance badge', /\+0\.65/.test(app.text('#pt-own-t-dr')) && /Within|Pass/.test(app.text('#pt-own-t-dr')), app.text('#pt-own-t-dr'));
ok('the clear button is there', !!app.document.getElementById('imp-clear-particles'));
app.click('#imp-clear-particles'); app.pump(2);
ok('clearing removes the curve and returns to the invitation', !!app.document.getElementById('pt-own-open') && errs() === 0);
app.visit('home'); ok('leaving raises no error', errs() === 0);

// the tutorial is registered with its numeric questions
const tut = (BL.TUTORIALS || []).find(x => x.id === 'w2ptown');
ok('tutorial w2ptown is registered with numeric questions and an open question', !!tut && tut.steps.some(s => s.ask && (Array.isArray(s.ask) ? s.ask : [s.ask]).some(q => q.ans !== undefined)) && tut.steps.some(s => s.ask && !Array.isArray(s.ask) && s.ask.model));
ok('its go-link is a particles preset', tut && tut.steps.every(s => !s.go || /^particles-(bragg|range|sobp|robust)$/.test(s.go[0])));
console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
