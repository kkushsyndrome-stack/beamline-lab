// Corrections to q_dosimetry.json from its independent review. node tools/fix_bank3.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'bank', 'q_dosimetry.json');
const data = JSON.parse(readFileSync(file, 'utf8'));
const find = id => { const it = data.find(x => x.id === id); if (!it) throw new Error('no item ' + id); return it; };
let done = 0, missed = 0;
const get = (it, field) => { const m = field.match(/^(\w+)\[(\d+)\]$/); return m ? it[m[1]][+m[2]] : it[field]; };
const put = (it, field, v) => { const m = field.match(/^(\w+)\[(\d+)\]$/); if (m) it[m[1]][+m[2]] = v; else it[field] = v; };
function sub(id, field, from, to) { const it = find(id), s = get(it, field); if (s.indexOf(from) < 0) { if (s.indexOf(to) < 0) { console.log('NOT FOUND in ' + id + '.' + field + ': ' + from + '\n   field is: ' + s); missed++; } return; } put(it, field, s.replace(from, to)); done++; }
function set(id, field, v) { put(find(id), field, v); done++; }
function add(id, field, text) { const it = find(id), s = get(it, field); if (s.indexOf(text) >= 0) return; put(it, field, s + text); done++; }
// every "TRS-398" in a field that is not already followed by an edition
function edition(id, field) { const it = find(id), s = get(it, field), t = s.replace(/TRS-398(?! \(2000 edition\)|,? 2000| \(2000)/g, 'TRS-398 (2000 edition)'); if (t !== s) { put(it, field, t); done++; } }

set('dq-003', 'o[2]', 'The mean energy lost in electronic collisions by the charged particles, other than secondary electrons, incident on a small mass of material, divided by that mass');
sub('dq-003', 'x', 'are numerically equal only under charged-particle equilibrium', 'are in general equal only under charged-particle equilibrium');
sub('rd-w03', 'points[2]', 'with the window of a plane-parallel chamber or the axis of a cylindrical chamber at d<sub>ref</sub>', 'with the inner face of the entrance window (the front of the air cavity) of a plane-parallel chamber, or the axis of a cylindrical chamber, at d<sub>ref</sub>');
sub('rd-015', 'q', 'falls to about 0.97 for the highest-energy linac photon beams', 'falls to about 0.97 at 18 MV and about 0.96 for the highest-energy linac photon beams');
sub('dq-019', 'x', '(about 1.13)', '(about 1.134)');
sub('rd-020', 'x', 'For higher-energy beams this depth is deeper than the depth of maximum dose, so the result is later converted with the clinical depth-dose curve.', 'The dose measured at d<sub>ref</sub> is then converted to the dose at d<sub>max</sub> with the clinical percentage depth dose at d<sub>ref</sub>; for higher-energy beams d<sub>ref</sub> lies deeper than d<sub>max</sub>.');
sub('rd-w02', 'points[3]', '= 12.545 nC.', '= 12.544 nC (12.545 if the rounded factors are multiplied; accept either).');
add('dq-w02', 'points[1]', '; there must also be no non-uniform electric or magnetic field (credit if given, not required)');
add('dq-w02', 'x', ' A fourth condition is that there is no non-uniform electric or magnetic field, which matters for beams in the field of an MRI scanner.');
sub('rd-013', 'q', 'Using the TRS-398 relation', 'Using the TRS-398 (2000 edition) relation');
sub('rd-012', 'x', 'which TRS-398 allows to be converted', 'which TRS-398 (2000 edition) allows to be converted');
sub('rd-020', 'q', 'common to TG-51 and TRS-398', 'common to TG-51 and the 2000 edition of TRS-398');
sub('rd-w01', 'q', 'TPR<sub>20,10</sub> (TRS-398)', 'TPR<sub>20,10</sub> (TRS-398, 2000 edition)');
edition('rd-005', 'x'); edition('rd-007', 'x');

writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
console.log(done + ' edits applied, ' + missed + ' not found');
