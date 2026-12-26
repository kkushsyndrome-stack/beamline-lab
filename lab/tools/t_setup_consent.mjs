// Device retention must never be restored by an earlier setup, even across versions.
// Only synthetic data from the Small Fields example is used here.
import assert from 'node:assert/strict';
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/small.js'], quiet: true });
const B = app.BL, key = 'bl-setup-records';
const visit = (route, bl) => { history.state = { bl }; app.visit(route); app.pump(10); };
const sample = B.small.ownSample('x6');
sample.map = { det: { values: sample.rows.map(x => x[0]) }, field: { values: sample.rows.map(x => x[1]) }, val: { values: sample.rows.map(x => x[2]) } };
B.small.ownIngest(sample, true);
visit('small-own', 101);
assert.equal(B.small.own.keep, true);
const book = JSON.parse(sessionStorage.getItem(key));
const entry = book.find(x => x.k.includes('small|own'));
assert.ok(entry && entry.v.length);
assert.ok(!entry.v.some(pair => pair[0] === 'small-ownkeep-field'));
B.$('small-ownkeep-field').set(false, true);
app.pump(5);
const revoked = () => {
  assert.equal(B.small.own.keep, false);
  assert.equal(B.importer.kept().some(x => x.key === 'small-own'), false);
};
revoked();
// Simulate a record made by a version that included the retention switch.
entry.v.push(['small-ownkeep-field', 'true']);
entry.t = 'old label';
sessionStorage.setItem(key, JSON.stringify(book));
visit('about', 102);
visit('small-own', 103);
revoked();
assert.ok(B.$('small-setup-reset'));
app.click('#small-setup-reset'); app.pump(16);
revoked();
assert.ok(!sessionStorage.getItem(key).includes('small-ownkeep-field'));
assert.ok(!sessionStorage.getItem(key).includes('old label'));
assert.equal(app.errors.length, 0);
console.log('PASS Small Fields retention stays revoked across a fresh visit, legacy record and Reset');
