// Checks the question-bank files: node lab/tools/check_bank.mjs [file.json ...]
// With no arguments it checks every .json file in lab/bank. Exits with code 1 if anything is wrong.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bankDir = join(here, '..', 'bank');
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(bankDir).filter(f => f.endsWith('.json')).map(f => join(bankDir, f));

const TOPICS = ['atomic', 'photon', 'charged', 'quantities', 'cavity', 'linac', 'xbeam', 'ebeam', 'refdos', 'proton', 'mrl', 'shield', 'mc',
  'detectors', 'smallfield', 'machines', 'planning', 'algorithms', 'imrt', 'igrt', 'srs', 'special', 'brachy', 'ct', 'mri', 'nucmed', 'kv', 'protection',
  'qa', 'commissioning', 'safety', 'radbio', 'stats', 'informatics', 'professional', 'clinical',
  // one topic per syllabus module (the module id), for modules that have no older topic key
  'reldosimetry', 'smallfields', 'invivo', 'beamshaping', 'othermachines', 'beamdata', 'tpsalgorithms', 'conformalplanning', 'imrtplanning', 'electronplanning',
  'planimaging', 'positioning', 'motion', 'stereotactic', 'specialtechniques', 'brachysources', 'brachysafety', 'brachyplanning', 'ldrbrachy', 'imagingfundamentals',
  'ctsim', 'nucmed', 'kvunits', 'kvdosimetry', 'kvplanning', 'protonsystems', 'regulation', 'protectionpractice', 'roomshielding', 'incidents', 'linacacceptance',
  'linacqa', 'imagingqa', 'tpsqa', 'plancheck', 'qualitymanagement', 'cellradbio', 'fractionation', 'radiationrisk', 'clinicalinduction', 'anatomy', 'statistics', 'ai',
  // health physics modules
  'hpnuclides', 'hpquantities', 'hpextdose', 'hpintdose', 'hpcounting', 'hpdetectors', 'hpsampling', 'hpshieldcalc', 'hpsourcecontrol', 'hpnonionizing',
  'hpwastetrans', 'hpenviron', 'hpexisting', 'hpemergency', 'hpaccidents', 'hpframework', 'hpprogramme', 'hpmedicaluse', 'hpindustrial', 'hpnuclear', 'hpbioeffects', 'hptraining',
  // diagnostic imaging modules
  'xraygen', 'radiography', 'dxdetectors', 'fluoroscopy', 'mammography', 'ctphysics', 'ctdosimetry', 'mrsequences', 'mrsafety', 'usphysics', 'radionuclides',
  'gammaspect', 'petphysics', 'nmquant', 'nmtherapy', 'iqmetrics', 'imageproc', 'imageoptim', 'dosequantities', 'organdose', 'imagingrisk', 'dxshielding',
  'nmprotection', 'staffdose', 'qaxray', 'qamrus', 'qanm', 'qaprogram', 'imagingclinical'];
const BANNED = [/all of the above/i, /none of the above/i, /both a and b/i, /\b(a|b|c|d) and (a|b|c|d)\b only/i, /\$[^$]*\$/, /\\(frac|mu|rho|times|cdot)/];
const TAGS = /<\/?(sub|sup|i|b|br)\s*\/?>/g;
const ids = new Map();
let bad = 0, total = 0, wpTotal = 0, wpNum = 0, wpNone = 0;
// The first number in a string as src/quiz.js leadingNumber reads it (typographic minus, "× 10<sup>n</sup>", thousands commas); null if there is none.
function leadingNumber(str) {
  let s = String(str === undefined || str === null ? '' : str).replace(/^\s*(?:<[^>]+>\s*)*/, '').replace(/[−–]/g, '-').replace(/^[≈~]\s*/, '').replace(/&minus;/g, '-');
  s = s.replace(/\s*[x×*]\s*10\s*<sup>\s*([+-]?\d+)\s*<\/sup>/i, 'e$1').replace(/\s*[x×*]\s*10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?/i, 'e$1');
  const m = /^\s*([+-]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:\s*[eE]\s*([+-]?\d+))?/.exec(s);
  if (!m) return null;
  const v = (m[1] === '-' ? -1 : 1) * parseFloat(m[2].replace(/,/g, '') + 'e' + (m[3] ? parseInt(m[3], 10) : 0));
  return isFinite(v) ? v : null;
}
const counts = {};
const err = (f, id, msg) => { bad++; console.log('  ' + basename(f) + ' ' + (id || '?') + ': ' + msg); };

function text(f, it, key, min, max) {
  const s = it[key];
  if (typeof s !== 'string' || !s.trim()) { err(f, it.id, key + ' is missing'); return; }
  if (s.length < min) err(f, it.id, key + ' is too short (' + s.length + ' characters)');
  if (s.length > max) err(f, it.id, key + ' is too long (' + s.length + ' characters)');
  if (/[<>]/.test(s.replace(TAGS, '').replace(/ [<>] /g, ' ').replace(/[<>]=? ?[\d.]/g, ''))) err(f, it.id, key + ' has a tag other than sub, sup, i, b, br, or a stray angle bracket');
  for (const b of BANNED) if (b.test(s)) err(f, it.id, key + ' matches banned pattern ' + b);
}

for (const f of files) {
  let arr;
  try { arr = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { err(f, null, 'not valid JSON: ' + e.message); continue; }
  if (!Array.isArray(arr)) { err(f, null, 'top level is not an array'); continue; }
  const pos = [0, 0, 0, 0];
  for (const it of arr) {
    total++;
    if (!it || typeof it !== 'object') { err(f, null, 'item is not an object'); continue; }
    if (typeof it.id !== 'string' || !/^[a-z]{2,4}-[wp]?\d{2,3}$/.test(it.id)) err(f, it.id, 'id must look like ph-001, ph-w01 (written) or ph-p01 (worked problem)');
    if (ids.has(it.id)) err(f, it.id, 'duplicate id (also in ' + ids.get(it.id) + ')');
    ids.set(it.id, basename(f));
    if (!TOPICS.includes(it.t)) err(f, it.id, 'unknown topic ' + it.t);
    counts[it.t] = counts[it.t] || { mcq: 0, sa: 0, wp: 0 };
    if (it.kind !== 'wp') text(f, it, 'q', 25, 700);
    if (it.kind === 'wp') {
      // a worked problem: a stem, the steps of the solution in order, and the final answer
      counts[it.t].wp++;
      text(f, it, 'q', 40, 1400);
      if (!Array.isArray(it.steps) || it.steps.length < 2 || it.steps.length > 12) err(f, it.id, 'steps must be a list of 2 to 12 solution steps');
      else it.steps.forEach((p, k) => { if (typeof p !== 'string' || p.length < 15) err(f, it.id, 'step ' + (k + 1) + ' is missing or too short'); else if (p.length > 900) err(f, it.id, 'step ' + (k + 1) + ' is too long'); else for (const b of BANNED) if (b.test(p)) err(f, it.id, 'step ' + (k + 1) + ' matches banned pattern ' + b); });
      text(f, it, 'ans', 2, 400);
      if (it.x !== undefined) text(f, it, 'x', 20, 1300);
      if (it.marks !== undefined && (!Number.isInteger(it.marks) || it.marks < 2 || it.marks > 25)) err(f, it.id, 'marks must be an integer from 2 to 25');
      // typed numeric answers (optional for now): one entry per numeric final answer, in the order of ans
      wpTotal++;
      if (it.numNone !== undefined && (typeof it.numNone !== 'string' || !it.numNone.trim())) err(f, it.id, 'numNone must be a non-empty string');
      if (it.num !== undefined) {
        if (!Array.isArray(it.num)) err(f, it.id, 'num must be an array');
        else {
          if (it.num.length) wpNum++;
          it.num.forEach((e, k) => {
            const at = 'num entry ' + (k + 1);
            if (!e || typeof e !== 'object') { err(f, it.id, at + ' is not an object'); return; }
            if (typeof e.v !== 'string' || leadingNumber(e.v) === null) err(f, it.id, at + ': v must be a string that reads as a finite number');
            if (typeof e.label !== 'string') err(f, it.id, at + ': label must be a string');
            if (typeof e.unit !== 'string') err(f, it.id, at + ': unit must be a string');
            if (e.tol !== undefined && !(typeof e.tol === 'number' && e.tol > 0 && isFinite(e.tol))) err(f, it.id, at + ': tol must be a positive number');
            if (e.tol !== undefined && (typeof e.tolWhy !== 'string' || !e.tolWhy.trim())) err(f, it.id, at + ': tol needs a tolWhy');
          });
        }
      }
      if (it.numNone !== undefined) wpNone++;
      continue;
    }
    if (it.kind === 'sa') {
      counts[it.t].sa++;
      if (!Number.isInteger(it.marks) || it.marks < 3 || it.marks > 8) err(f, it.id, 'marks must be an integer from 3 to 8');
      if (!Array.isArray(it.points) || it.points.length !== it.marks) err(f, it.id, 'points must have one entry per mark');
      else it.points.forEach(p => { if (typeof p !== 'string' || p.length < 12) err(f, it.id, 'a marking point is missing or too short'); });
      text(f, it, 'x', 200, 1300);
    } else {
      counts[it.t].mcq++;
      if (![1, 2, 3].includes(it.lv)) err(f, it.id, 'lv must be 1, 2 or 3');
      if (!Array.isArray(it.o) || it.o.length !== 4) { err(f, it.id, 'o must have exactly 4 options'); continue; }
      const seen = new Set();
      it.o.forEach((o, k) => {
        if (typeof o !== 'string' || !o.trim()) err(f, it.id, 'option ' + k + ' is empty');
        else { if (o.length > 220) err(f, it.id, 'option ' + k + ' is too long'); for (const b of BANNED) if (b.test(o)) err(f, it.id, 'option ' + k + ' matches banned pattern ' + b); }
        if (seen.has(String(o).trim().toLowerCase())) err(f, it.id, 'two options are the same');
        seen.add(String(o).trim().toLowerCase());
      });
      if (!Number.isInteger(it.a) || it.a < 0 || it.a > 3) err(f, it.id, 'a must be 0, 1, 2 or 3');
      else pos[it.a]++;
      text(f, it, 'x', 80, 900);
    }
  }
  console.log(basename(f) + ': ' + arr.length + ' items, correct answer positions ' + pos.join('/'));
}
console.log('\nBy topic:');
for (const t of TOPICS) if (counts[t]) console.log('  ' + t.padEnd(14) + counts[t].mcq + ' multiple choice, ' + counts[t].sa + ' written, ' + counts[t].wp + ' worked');
console.log('\nWorked problems with a num list: ' + wpNum + ' of ' + wpTotal + ' (' + wpNone + ' with numNone; one without either is not yet an error)');
console.log('\n' + total + ' items, ' + bad + ' problems');

// ---- Answer cues: printed for each file, and a gate for the whole bank ----
// Two cues let a test-wise reader score without the physics. (1) The key is the one longest option (chance 1 in 4).
// (2) In an item whose four options are the same quantity in the same unit, the key is one of the two middle values
// when they are sorted (chance 2 in 4). A file well above both chance levels rewards picking by shape.
function numericOf(opts) {
  // The four numbers when every option holds exactly one number and the text around it is identical, else null.
  const vals = [];
  let frame = null;
  for (const o of opts) {
    const t = String(o).replace(/<[^>]*>/g, ' ').replace(/[\u2212\u2013]/g, '-').replace(/(\d),(\d{3})\b/g, '$1$2');
    const m = t.match(/-?\d+(?:\.\d+)?/g);
    if (!m || m.length !== 1) return null;
    const fr = t.replace(m[0], '#').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^(about|approximately|roughly|around|nearly)\s+/, '');
    if (frame === null) frame = fr; else if (fr !== frame) return null;
    vals.push(parseFloat(m[0]));
  }
  return new Set(vals).size === 4 ? vals : null;
}
const cue = { files: [], tot: { mcq: 0, longest: 0, uniq: 0, num: 0, mid: 0 } };
for (const f of files) {
  let arr; try { arr = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { continue; }
  const r = { name: basename(f), mcq: 0, longest: 0, uniq: 0, num: 0, mid: 0 };
  const plain = s => String(s).replace(/<[^>]*>/g, '').length;
  for (const it of arr) {
    if (!it || it.kind === 'wp' || it.kind === 'sa' || !Array.isArray(it.o) || it.o.length !== 4 || !Number.isInteger(it.a)) continue;
    r.mcq++;
    // one item: a key much longer or much shorter than each of the others gives itself away
    const vis = it.o.map(plain), rest = vis.filter((l, k) => k !== it.a), key = vis[it.a], hi = Math.max(...rest), lo = Math.min(...rest);
    if ((key > 1.35 * hi && key - hi > 12) || (key < lo / 1.35 && lo - key > 12)) err(f, it.id, 'the right option stands out by its length (' + vis.join(', ') + ' characters)');
    const len = it.o.map(o => String(o).length), mx = Math.max(...len);
    const unique = len.filter(l => l === mx).length === 1;      // items whose longest option is tied cannot count, so they lower the chance level
    if (unique) r.uniq++;
    if (unique && len[it.a] === mx) r.longest++;
    const v = numericOf(it.o);
    if (v) { r.num++; const rank = [...v].sort((x, y) => x - y).indexOf(v[it.a]); if (rank === 1 || rank === 2) r.mid++; }
  }
  cue.files.push(r);
  for (const k of ['mcq', 'longest', 'uniq', 'num', 'mid']) cue.tot[k] += r[k];
}
const pc = (n, d) => (d ? (100 * n / d).toFixed(1) + '%' : '-');
const row = (name, r) => '  ' + name.padEnd(26) + String(r.mcq).padStart(5) + '  ' + (pc(r.longest, r.mcq) + ' (' + r.longest + ')').padEnd(16) + ('chance ' + pc(r.uniq / 4, r.mcq)).padEnd(15) + String(r.num).padStart(8) + '  ' + (r.num ? pc(r.mid, r.num) + ' (' + r.mid + ')' : '-');
console.log('\nAnswer-cue report (chance for the key being the unique longest option is a quarter of the items that have one, worked out per item so that ties count; chance is 50% for a numeric key in a middle slot)');
console.log('  ' + 'file'.padEnd(26) + 'mcq'.padStart(5) + '  ' + 'key is longest'.padEnd(16) + 'by chance'.padEnd(15) + 'numeric'.padStart(8) + '  key in a middle slot');
for (const r of cue.files) console.log(row(r.name, r));
console.log(row('ALL FILES', cue.tot));
// the gate: over the whole bank neither cue may help much more than chance (a single file has too few items to judge)
const long = 100 * cue.tot.longest / cue.tot.mcq, luck = 25 * cue.tot.uniq / cue.tot.mcq, mid = 100 * cue.tot.mid / Math.max(1, cue.tot.num);
if (cue.tot.mcq > 1000) {
  if (long > luck + 5) { bad++; console.log('  the right option is the longest one too often: ' + long.toFixed(1) + '% against ' + luck.toFixed(1) + '% by chance'); }
  if (mid > 57) { bad++; console.log('  the right number stands in the middle too often: ' + mid.toFixed(1) + '% against 50% by chance'); }
}
process.exit(bad ? 1 : 0);
