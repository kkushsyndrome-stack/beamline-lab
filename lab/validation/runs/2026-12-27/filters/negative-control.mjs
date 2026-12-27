// Verify that the new accuracy guards detect restoration of the original path.
// This mutation exists only in memory; it does not edit production source.
import fs from 'node:fs';
import vm from 'node:vm';
import { boot } from '../../../../tools/dom.mjs';
import { checkXrayFilters } from '../../../../tools/xray_filter_checks.mjs';
const here = new URL('./', import.meta.url), lab = new URL('../../../../', import.meta.url);
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js', 'mods/xray_data.js', 'mods/xray.js'], quiet: true });
const source = fs.readFileSync(new URL('src/mods/xray.js', lab), 'utf8');
if (!source.includes('t = d.comp || d.coh ?')) throw new Error('Expected component-table selection was not found.');
vm.runInThisContext(source.replace('t = d.comp || d.coh ?', 't = d.comp ?'));
const failures = [];
checkXrayFilters(app.BL, (name, pass, info) => { if (!pass) failures.push({ name, info }); });
fs.writeFileSync(new URL('negative-control.json', here), JSON.stringify({ intervention: 'Restore d.comp-only selection in memory, retaining the new data; production source unchanged', failedAssertions: failures.length, failures }, null, 2) + '\n');
console.log(`${failures.length} failed assertions when the component-wise path is bypassed.`);
process.exit(failures.length ? 0 : 1);
