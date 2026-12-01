// Corrections to q_beams.json from its independent review. node tools/fix_bank2.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'bank', process.argv[2] || 'q_beams.json');
const data = JSON.parse(readFileSync(file, 'utf8'));
const find = id => { const it = data.find(x => x.id === id); if (!it) throw new Error('no item ' + id); return it; };
let done = 0, missed = 0;
const get = (it, field) => { const m = field.match(/^(\w+)\[(\d+)\]$/); return m ? it[m[1]][+m[2]] : it[field]; };
const put = (it, field, v) => { const m = field.match(/^(\w+)\[(\d+)\]$/); if (m) it[m[1]][+m[2]] = v; else it[field] = v; };
export function sub(id, field, from, to) { const it = find(id), s = get(it, field); if (s.indexOf(from) < 0) { if (s.indexOf(to) < 0) { console.log('NOT FOUND in ' + id + '.' + field + ': ' + from + '\n   field is: ' + s); missed++; } return; } put(it, field, s.replace(from, to)); done++; }
export function set(id, field, v) { put(find(id), field, v); done++; }

sub('li-031', 'x', 'Its wedge factor depends strongly on field size, because it is set by how far the jaw travels during the exposure.', 'Its wedge factor generally depends on field size, because the monitor units given while the jaw sweeps depend on how far it travels; how strongly it varies differs between designs, so it is measured or modelled for each field size.');
sub('xb-024', 'x', 'The method corrects only for primary attenuation and takes no account of changes in scatter or of electron transport near the lung.', 'The method scales primary and scatter together by the water-equivalent depth, as if the lung were an infinite slab: it ignores the lateral extent of the lung, its position relative to the point, and the loss of electronic equilibrium in and near it.');
sub('eb-w01', 'points[0]', 'at about 2.5 to 3 cm', 'at about 2 to 3 cm');
sub('eb-w01', 'points[1]', 'about E/3.2, roughly 3.8 cm', 'about E/4 to E/3.2, roughly 3 to 3.8 cm');
sub('eb-w01', 'points[2]', 'about 11.5 to 12 MeV', 'about 11 to 12 MeV');
sub('eb-w01', 'x', 'roughly 2.5 to 3 cm deep', 'roughly 2 to 3 cm deep');
sub('eb-w01', 'x', 'about E/3.2 or 3.8 cm', 'about E/4 to E/3.2, or 3 to 3.8 cm');
sub('li-026', 'x', 'The chamber lies above the jaws and so cannot sense the field size', 'The chamber lies above the jaws and is not used to measure the field size (backscatter from the jaws changes its signal only slightly)');
sub('eb-w03', 'x', 'the remaining transmission is bremsstrahlung only', 'what passes the shield is then mainly bremsstrahlung');
sub('eb-002', 'q', 'A target volume extends from the skin to 3 cm depth and is to be covered by the 90% depth dose.', 'The deepest part of a target volume lies at 3 cm depth and must lie within the 90% depth dose.');
sub('xb-014', 'q', 'measured across a photon field', 'measured across a flattened photon field');
sub('eb-005', 'x', 'about 75 to 80% of the maximum', 'about 75 to 85% of the maximum');
sub('eb-012', 'x', 'only about 75 to 80%', 'only about 75 to 85%');
sub('eb-004', 'x', 'The mean energy at depth is needed for choosing stopping-power ratios and for estimating shielding at depth.', 'The mean energy at depth is used to estimate the lead needed for internal shielding and, in older dosimetry protocols, to choose stopping-power ratios.');
sub('xb-018', 'x', 'A wedge always increases the monitor units needed.', 'A physical wedge always increases the monitor units needed.');
sub('li-023', 'x', 'which is why the corners of the largest square field are cut off by the circular limit', 'which is why, on many machines, the corners of the largest square field are cut off by the circular limit');
sub('li-014', 'x', '(for example a 270° magnet or a slalom arrangement)', '(for example a 270° magnet)');
sub('xb-019', 'q', 'with a 10 cm × 10 cm field at the isocentre', 'with an 11 cm × 11 cm field at the isocentre');
sub('xb-019', 'q', 'S<sub>c</sub> = S<sub>p</sub> = 1.000', 'S<sub>c</sub> × S<sub>p</sub> may be taken as 1.000');

writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
console.log(done + ' edits applied, ' + missed + ' not found');
