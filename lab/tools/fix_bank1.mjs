// Corrections to the question bank from the independent review of q_basic.json and q_special.json.
// node tools/fix_bank1.mjs   (safe to run once; a second run reports the text it no longer finds)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'bank');
const files = ['q_basic.json', 'q_special.json'];
const data = Object.fromEntries(files.map(f => [f, JSON.parse(readFileSync(join(dir, f), 'utf8'))]));
const find = id => { for (const f of files) { const it = data[f].find(x => x.id === id); if (it) return it; } throw new Error('no item ' + id); };
let done = 0, missed = 0;
function get(it, field) { const m = field.match(/^(\w+)\[(\d+)\]$/); return m ? it[m[1]][+m[2]] : it[field]; }
function put(it, field, v) { const m = field.match(/^(\w+)\[(\d+)\]$/); if (m) it[m[1]][+m[2]] = v; else it[field] = v; }
function set(id, field, v) { put(find(id), field, v); done++; }
function sub(id, field, from, to) { const it = find(id), s = get(it, field); if (s.indexOf(from) < 0) { console.log('NOT FOUND in ' + id + '.' + field + ': ' + from); missed++; return; } put(it, field, s.replace(from, to)); done++; }
function add(id, field, text) { const it = find(id), s = get(it, field); if (s.indexOf(text) >= 0) return; put(it, field, s + text); done++; }

// ---- q_special.json
sub('mf-007', 'x', 'The profile there is shifted by an amount of the order of 1 mm at 1.5 T and its penumbrae become asymmetric, one side sharper and the other more spread.', 'The profile in that direction shifts by a few millimetres at 1.5 T, and its two penumbrae become unequal.');
add('mc-013', 'q', ' Assume that the number of independent energy-deposition events in a voxel is proportional to its volume.');
sub('mc-013', 'x', 'Halving the side of a cubic voxel reduces its volume, and so the number of particle tracks depositing energy in it, by a factor of 2³ = 8.', 'Under the stated assumption, halving the side of a cubic voxel reduces the number of energy-deposition events in it by 2³ = 8.');
add('mc-013', 'x', ' The assumption is exact only for voxels larger than the electron ranges; when electrons cross the voxels, the number of crossing tracks scales with the face area and the real factor lies between 4 and 8.');
set('mc-w02', 'points[2]', 'Smaller voxels collect fewer energy-deposition events, so the uncertainty per voxel rises; halving the side of a cubic voxel needs up to about eight times as many histories (between four and eight when electrons cross the voxels)');
sub('mc-w02', 'x', 'halving the side of a cubic voxel needs about eight times the histories for the same uncertainty.', 'halving the side of a cubic voxel needs up to about eight times the histories for the same uncertainty (between four and eight when electrons cross the voxels).');
sub('pr-012', 'x', 'A carbon ion is twelve times heavier than a proton and, for the same range, has a much higher momentum per unit charge, so both multiple scattering and range straggling are smaller: its lateral penumbra and distal fall-off are sharper.', 'A carbon ion is twelve times heavier than a proton. For the same range it has about three times the momentum per unit charge, so its multiple scattering is about three times smaller; and because relative range straggling falls roughly as 1/√(mass), its straggling is about 3.5 times smaller. Its lateral penumbra and distal fall-off are therefore sharper.');
sub('mf-012', 'x', 'In air an electron travels far between collisions, so the magnetic field bends its path appreciably even across a fraction of a millimetre, a small-scale version of the electron return effect. The number of electrons reaching the cavity then depends on where the air lies around the chamber, which changes with each repositioning. Without the field a thin gap has a negligible effect.', 'Without a magnetic field a thin air layer barely perturbs the electron fluence, because electron transport is almost independent of density (the Fano theorem). The field breaks this: in the low-density air electrons follow curved, almost collision-free paths, while in the plastic their tracks are barely changed, so the fluence reaching the cavity depends on where the air lies, which changes with each repositioning.');
sub('mf-012', 'x', 'of the order of a percent or more', 'of about 1% to 2%');
sub('mf-w02', 'points[4]', 'by a percent or more', 'by about 1% to 2%');
sub('mf-w02', 'x', 'by a percent or more', 'by about 1% to 2%');
sub('mc-006', 'x', 'A 2% change is twenty standard deviations, so it is not statistical.', 'The difference of 2% is about fourteen times its standard uncertainty (√2 × 0.1% ≈ 0.14%), so it is not statistical.');
sub('pr-019', 'x', 'It is the cyclotron beam that is effectively continuous and the synchrotron beam that arrives in spills.', 'It is the isochronous cyclotron beam that is effectively continuous (a synchrocyclotron is pulsed), and the synchrotron beam that arrives in spills.');
set('pr-021', 'o[0]', 'The tissue-phantom ratio, TPR<sub>20,10</sub>: the ratio of the doses at depths of 20 cm and 10 cm at a fixed source-to-detector distance');
sub('mf-008', 'x', 'Its sideways excursion is limited to about the helix radius', 'Its sideways excursion is limited to the helix diameter (at most twice the radius of curvature, a few millimetres at 1.5 T)');
set('pr-w02', 'points[4]', 'Scanning usually needs no patient-specific hardware (apertures are optional) and gives a lower neutron dose, but is more sensitive to organ motion through the interplay effect');
sub('pr-w02', 'x', 'Scanning needs no patient-specific hardware', 'Scanning usually needs no patient-specific hardware');
sub('sh-011', 'x', 'The rule is reliable only for modest angles: for large angles of obliquity and large attenuation, photons scattered inside the barrier can emerge by a shorter path, and NCRP 151 advises adding thickness in such cases.', 'The rule is reliable only for modest angles: at large angles of obliquity, photons scattered inside the barrier can emerge by a shorter path, so the slant-path rule overestimates the attenuation and the result should be checked against data for oblique incidence.');
sub('sh-002', 'x', 'The permitted dose beyond the barrier is the design goal P, a different quantity, and beam-on time is used for workload only in older kilovoltage methods (mA min per week).', 'The permitted dose beyond the barrier is the design goal P, a different quantity; beam-on hours are not used as the workload, and for x-ray tubes the workload is a tube current–time product (mA min per week).');

// ---- q_basic.json
sub('ph-028', 'q', 'compact bone', 'cortical bone');
sub('ph-028', 'x', 'with effective atomic numbers of about 13.8 for bone and 7.4 for soft tissue its contribution per gram is about (13.8/7.4)³ ≈ 6.5 times larger in bone; the tabulated μ<sub>en</sub>/ρ ratio is about 6.', 'with effective atomic numbers of about 13 to 14 for cortical bone and 7.4 for soft tissue its contribution per gram is roughly six times larger in bone; the tabulated μ<sub>en</sub>/ρ ratio of cortical bone (ICRU 44) to muscle is about 6.4.');
sub('ph-019', 'x', '5.00 comes from the mistaken idea that attenuation is linear in thickness.', '5.00 is 10/2, which wrongly assumes that the thickness needed is proportional to the reduction factor.');
set('ph-w01', 'points[6]', 'In water the photoelectric effect dominates below about 30 keV.');
set('ph-w01', 'points[7]', 'In water Compton scattering dominates from about 30 keV to about 25 MeV, and pair production above about 25 MeV.');
sub('cp-011', 'x', 'Because electrons follow tortuous paths, the depth most of them reach is less than this path length: only slightly less in water, but far less in high-Z materials.', 'Because electrons follow tortuous paths, the depth they reach is less than this path length; in water the practical range nevertheless lies close to the CSDA range, but in high-Z materials it is far less.');
set('cp-w02', 'points[3]', 'They differ because multiple scattering makes the depth reached less than the path travelled, and energy-loss straggling spreads the path lengths so that some electrons penetrate beyond R<sub>p</sub> to R<sub>max</sub>; in water R<sub>p</sub> happens to lie close to the CSDA range, whereas in high-Z media it is much smaller.');
sub('cp-w02', 'x', 'In water the differences are small:', 'In water R<sub>p</sub> nevertheless lies close to the CSDA range:');
set('cp-020', 'q', 'The primary scattering foil used to spread a clinical electron beam is a thin sheet of high-Z material such as tantalum or lead. What is the physical reason?');
sub('cp-006', 'x', 'by nearly 1 mm', 'by about 0.8 mm (about 0.5%)');
set('ph-w04', 'points[2]', 'The cross-section has a broad peak (the giant dipole resonance) a few MeV above threshold; even at the peak it adds only about 3% to the attenuation coefficient of tungsten and lead (up to about 6% for carbon and oxygen), and it is usually neglected in attenuation data.');
sub('ph-w04', 'x', 'but even there it adds only a few per cent to the attenuation coefficient, so it is neglected in attenuation data.', 'but even at the peak it adds only about 3% to the attenuation coefficient of tungsten and lead (up to about 6% for carbon and oxygen), so it is usually neglected in attenuation data.');
add('at-006', 'x', ' 699 keV adds the binding energy instead of subtracting it.');
add('cp-016', 'x', ' 5.6% is a power-of-ten slip in the ratio 0.555.');

for (const f of files) writeFileSync(join(dir, f), JSON.stringify(data[f], null, 1) + '\n');
console.log(done + ' edits applied, ' + missed + ' not found');
