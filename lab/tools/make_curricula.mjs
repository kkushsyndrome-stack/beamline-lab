// Converts coverage_matrix.md into src/content/00_curricula.js:
//   BL.CURRICULA       sections A to C: every Key Area, Topic, Learning Outcome and Element of the ACPSEM framework and
//                      the ABR and AAPM topic lists, with every id and code exactly as the matrix prints it
//   BL.CURRICULA_PLAN  section D: for each proposed module id, the outcome ids and the ABR and AAPM codes it is to cover
//   node tools/make_curricula.mjs [path to coverage_matrix.md]
// The script stops if the counts the matrix states do not match what it parsed, if an id appears twice, or if the
// module list cites a code that sections A to C do not define.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, '..', '..', 'research_notes', 'Radiotherapy physics trainer curricula', 'coverage_matrix.md');
const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const fail = msg => { console.log('make_curricula: ' + msg); process.exit(1); };

// ---- split into the lettered sections
const sec = {};
{ let cur = null; for (const line of text.split('\n')) { const m = line.match(/^## ([A-E])\. (.*)$/); if (m) { cur = m[1]; sec[cur] = { title: m[2], lines: [] }; } else if (cur) sec[cur].lines.push(line); else (sec.head = sec.head || { lines: [] }).lines.push(line); } }
for (const k of ['A', 'B', 'C', 'D']) if (!sec[k]) fail('section ' + k + ' is missing');
const sources = {};
for (const line of sec.head.lines) { const m = line.match(/^- ([A-Z]\d?): (.*)$/); if (m) sources[m[1]] = m[2].trim(); }
const src = keys => keys.filter(k => sources[k]).map(k => ({ key: k, text: sources[k] }));
// split on semicolons that are not inside brackets
function splitTop(s) { const out = []; let depth = 0, cur = ''; for (const ch of s) { if (ch === '(') depth++; else if (ch === ')') depth--; if (ch === ';' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; }

// ---- A: ACPSEM ROMP TEAP
const teap = { title: 'ACPSEM ROMP TEAP curriculum framework', version: 'Version 2.0, effective 1 July 2025', sources: src(['A1', 'A2']), areas: [] };
let area = null, topic = null, nEl = 0, examPara = '', stated = null;
for (const line of sec.A.lines) {
  let m;
  if ((m = line.match(/^### KA (\d+) - (.*)$/))) { area = { id: 'KA ' + m[1], title: m[2].trim(), exam: false, oral: false, practical: false, topics: [] }; teap.areas.push(area); topic = null; }
  else if ((m = line.match(/^\*\*(\d+\.\d+) (.*)\*\*\s*$/))) { if (!area) fail('topic before any Key Area: ' + line); topic = { id: m[1], title: m[2].trim(), los: [] }; area.topics.push(topic); }
  else if ((m = line.match(/^(\d+\.\d+\.\d+)\[([^\]]+)\]\s+(.*)$/))) {
    if (!topic) fail('outcome before any topic: ' + line);
    const r = m[3].match(/^(.*?\.)\s+([a-z])(?:-([a-z]))?:\s+(.*)$/);
    if (!r) fail('cannot split outcome and elements: ' + line);
    const n = r[3] ? r[3].charCodeAt(0) - r[2].charCodeAt(0) + 1 : 1;
    if (r[2] !== 'a') fail('the elements of ' + m[1] + ' do not start at a');
    let list = r[4].trim(), note = null;
    const pr = list.match(/^(.*?)\s*\((printed as [^)]*)\)\s*$/);
    if (pr) { list = pr[1]; note = 'The framework letters these Elements differently: ' + pr[2] + '.'; }
    const parts = splitTop(list);
    if (parts.length !== n) fail('outcome ' + m[1] + ' states ' + n + ' elements and lists ' + parts.length);
    nEl += n;
    const lo = { id: m[1], text: r[1].trim(), ev: m[2], exam: false, els: parts.map((t, i) => ({ id: 'E ' + m[1] + String.fromCharCode(97 + i), text: t })) };
    if (note) lo.note = note;
    topic.los.push(lo);
  } else if (/^Written examinations/.test(line)) examPara = line.trim();
  else if ((m = line.match(/^(\d+) Key Areas, (\d+) Topics, (\d+) Learning Outcomes \(LO\), (\d+) Elements/))) stated = m.slice(1).map(Number);
}
const allLo = teap.areas.flatMap(a => a.topics.flatMap(t => t.los));
const got = [teap.areas.length, teap.areas.reduce((s, a) => s + a.topics.length, 0), allLo.length, nEl];
if (!stated) fail('the line that states the counts was not found in section A');
if (stated.join() !== got.join()) fail('section A counts differ: the matrix states ' + stated.join(', ') + ' (areas, topics, outcomes, elements) and the script parsed ' + got.join(', '));
// which outcomes and Key Areas each examination covers
if (!examPara) fail('the paragraph on the examinations was not found');
{
  const ids = allLo.map(l => l.id), sent = examPara.split(/(?<=\.)\s+(?=[A-Z])/);
  const find = re => sent.find(s => re.test(s)) || '';
  const written = find(/^Written examinations/), outsideS = find(/^Outside them/), oral = find(/^Oral Examination/), practical = find(/^Practical Examination/);
  const range = (part, what) => { const r = part.trim().replace(/\.$/, '').split(/\s+to\s+/), a = ids.indexOf(r[0]), b = ids.indexOf(r[r.length - 1]); if (a < 0 || b < a) fail('cannot read "' + part.trim() + '" in ' + what); return [a, b]; };
  for (const m of written.matchAll(/KA (\d+) \(([^)]*)\)/g)) for (const part of m[2].replace(/LO /g, '').split(',')) { const r = range(part, 'the written examination ranges'); for (let i = r[0]; i <= r[1]; i++) allLo[i].exam = true; }
  for (const a of teap.areas) a.exam = a.topics.some(t => t.los.some(l => l.exam));
  if (outsideS) {     // cross-check with the list of what lies outside the written examinations
    const outside = new Set(), kaList = outsideS.match(/KA ([\d, ]+)/), loList = outsideS.match(/LO (.*?)\.?\s*$/);
    if (kaList) for (const k of kaList[1].split(',')) for (const a of teap.areas) if (a.id === 'KA ' + k.trim()) for (const t of a.topics) for (const l of t.los) outside.add(l.id);
    if (loList) for (const part of loList[1].split(',')) { const r = range(part, 'the list outside the written examinations'); for (let i = r[0]; i <= r[1]; i++) outside.add(ids[i]); }
    const mine = allLo.filter(l => !l.exam).map(l => l.id);
    if (mine.length !== outside.size || mine.some(id => !outside.has(id))) fail('the examined and not-examined lists in section A do not complement each other: ' + mine.filter(id => !outside.has(id)).join(' ') + ' | ' + [...outside].filter(id => mine.indexOf(id) < 0).join(' '));
  }
  const kas = s => { const out = new Set(); for (const m of s.matchAll(/KA ([\d, ]+(?:(?:or|and)\s+\d+)*)/g)) for (const n of m[1].match(/\d+/g) || []) out.add('KA ' + n); return out; };
  const inOral = kas(oral), inPrac = kas(practical);
  for (const a of teap.areas) { a.oral = inOral.has(a.id); a.practical = inPrac.has(a.id); }
  const full = s => s.replace(/\bKA (\d+(?:, \d+)+)/g, 'Key Areas $1').replace(/\bKA\b/g, 'Key Area').replace(/\bLO\b/g, 'outcomes').replace(/\s*\[A2:[^\]]*\]/, ' (TEAP Handbook: Stage B, closed book, online, by Key Area)');
  teap.exams = { written: full(written), outside: full(outsideS), oral: full(oral), practical: full(practical) };
}
teap.note = 'Key Area, Topic and Learning Outcome numbers and titles are as printed in the framework. The wording of each outcome and of its Elements is condensed, not quoted. An Element id is E, the outcome number and a letter in printed order. Evidence is the assessment form the TEAP Handbook lists for the outcome: On online, MCQ multiple choice, Or oral, Pr practical, WT written task, En entrustment; / means or, + means and.';

// ---- B and C: lists of coded items under bold headings
function items(str, codeRe, topicId) {
  const hits = [...str.matchAll(codeRe)], los = [];
  if (!hits.length) return [{ id: topicId, text: str.trim().replace(/\.$/, '') }];
  let group = str.slice(0, hits[0].index).trim().replace(/:$/, '').trim();
  hits.forEach((m, i) => {
    let t = str.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : undefined).trim().replace(/;$/, '').trim(), next = null;
    const g = t.match(/^([\s\S]*?)\.\s+([A-Z][A-Za-z ,'-]*):$/);
    if (g) { t = g[1].trim(); next = g[2].trim(); }
    const lo = { id: m[0], text: t.replace(/\.$/, '') };
    if (group && group !== 'Then') lo.g = group.replace(/^Under /, '');
    los.push(lo);
    if (next !== null) group = next;
  });
  return los;
}
function coded(lines, areaOf, topicRe, topicId, codeRe) {
  const areas = [];
  let a = null;
  for (const line of lines) {
    let m;
    if ((m = line.match(/^### (.*)$/))) { a = Object.assign({ title: m[1].trim(), topics: [] }, areaOf(m[1].trim())); areas.push(a); }
    else if ((m = line.match(topicRe))) {
      if (!a) fail('a heading came before any part: ' + line);
      const t = { id: topicId(a, m[1]), title: m[2].trim(), los: [] };
      if (m[3]) t.note = m[3].trim();
      t.los = items(m[4], codeRe, t.id);
      a.topics.push(t);
    } else if (line.trim() && a) a.note = (a.note ? a.note + ' ' : '') + line.trim();
  }
  return areas;
}
const abr = { title: 'ABR initial certification in medical physics: Part 1, Part 2 (therapeutic) and oral examination content guides',
  version: 'Part 1 content guide last updated June 29, 2026; Part 2 (therapeutic) content guide last updated July 2, 2026; oral examination content guide undated', sources: src(['U1', 'U2', 'U3']),
  note: 'Headings are as printed in the ABR guides; bullets are as printed or lightly shortened. The codes (G1.6, P1.1, O2.5) are this program\'s own labels: the Part 1 guide prints no numbers, and the Part 2 and oral guides number only their five headings. A heading shown without item codes is cited whole.',
  areas: coded(sec.B.lines, t => ({ id: /General/.test(t) ? 'G' : /Clinical/.test(t) ? 'C' : /Part 2/.test(t) ? 'P' : /Oral/.test(t) ? 'O' : fail('unknown ABR part ' + t), exam: true }),
    /^\*\*([GCPO]\d+) (.+?)\*\*(?: \(([^)]*)\))?: (.*)$/, (a, code) => code, /\b[GCPO]\d+\.\d+\b/g) };
const aapm = { title: 'AAPM Report No. 365 (graduate programmes) and Task Group No. 249.B (residency programmes)', version: 'Report 365: 2022. TG-249.B: 2025', sources: src(['R', 'T']),
  note: 'Numbered section titles are as printed. Neither report numbers its bullets, so the letters (R3.1.1k, T4.5.4o) are this program\'s own labels. Every first-level bullet of Report 365 sections 3.1 and 3.5 and every sub-heading of TG-249.B section 4.5 is listed, some shortened; the bullets beneath them are condensed to a few keywords in brackets. Neither document sets an examination.',
  areas: coded(sec.C.lines, t => ({ id: /Report 365/.test(t) ? 'R' : /249/.test(t) ? 'T' : fail('unknown AAPM document ' + t), exam: false }),
    /^\*\*(\d+(?:\.\d+)*) (.+?)\*\*(?: \(([^)]*)\))?: (.*)$/, (a, code) => a.id + code, /\b(?:R3\.\d+(?:\.\d+)?[a-z]|T4\.\d+(?:\.\d+)?[a-z]?)\b/g) };

// ---- checks: every id once
const out = { teap: teap, abr: abr, aapm: aapm }, seen = new Map(), heads = new Map();
for (const k of Object.keys(out)) for (const a of out[k].areas) { if (!a.topics.length) fail(k + ' ' + a.id + ' has no topics'); for (const t of a.topics) { if (!t.los.length) fail(k + ' ' + t.id + ' has no items'); heads.set(t.id, t.los.map(l => l.id)); for (const l of t.los) { if (seen.has(l.id)) fail('id ' + l.id + ' appears twice (' + seen.get(l.id).topic + ' and ' + t.id + ')'); seen.set(l.id, { topic: t.id, path: k }); if (!l.text) fail('id ' + l.id + ' has no text'); } } }

// ---- D: the proposed modules and what each is to cover
const plan = {}, planAreas = new Set(), cited = new Set();
{
  const expand = code => {
    if (seen.has(code)) return [code];
    if (heads.has(code)) return heads.get(code);
    const r = code.match(/^(.*?)([a-z]|\d+)-([a-z]|\d+)$/), o = [];
    if (!r) fail('section D cites ' + code + ', which sections A to C do not define');
    if (/[a-z]/.test(r[2])) for (let c = r[2].charCodeAt(0); c <= r[3].charCodeAt(0); c++) o.push(r[1] + String.fromCharCode(c)); else for (let c = +r[2]; c <= +r[3]; c++) o.push(r[1] + c);
    for (const id of o) if (!seen.has(id)) fail('section D cites ' + code + '; ' + id + ' is not defined in sections A to C');
    return o;
  };
  const list = (s, path) => { if (s === 'none') return []; const o = []; for (const c of s.split(',')) for (const id of expand(c.trim())) { if (seen.get(id).path !== path) fail('section D lists ' + id + ' under the wrong pathway'); if (o.indexOf(id) < 0) o.push(id); cited.add(id); } return o; };
  let cur = null, statedD = null;
  for (const line of sec.D.lines) {
    let m;
    if ((m = line.match(/^### ([a-z]+)\s*$/))) { cur = m[1]; planAreas.add(cur); }
    else if ((m = line.match(/^`([a-z]+)` \*\*(.+?)\*\*: (.*?)\.? LO:(\S+) ABR:(\S+) AAPM:(\S+)\s*$/))) {
      if (!cur) fail('a module came before any area in section D');
      if (plan[m[1]]) fail('module ' + m[1] + ' appears twice in section D');
      plan[m[1]] = { area: cur, title: m[2].trim(), scope: m[3].trim(), lo: list(m[4], 'teap'), abr: list(m[5], 'abr'), aapm: list(m[6], 'aapm') };
    } else if ((m = line.match(/^(\d+) modules under the (\d+) fixed area keys/))) statedD = [+m[1], +m[2]];
    else if (/^`/.test(line)) fail('cannot read this module line in section D: ' + line.slice(0, 80));
  }
  if (!statedD) fail('the line that states the number of modules was not found in section D');
  if (statedD[0] !== Object.keys(plan).length || statedD[1] !== planAreas.size) fail('section D states ' + statedD.join(' modules, ') + ' areas and the script parsed ' + Object.keys(plan).length + ' and ' + planAreas.size);
}
const unplanned = [...seen.keys()].filter(id => !cited.has(id));

// ---- write the file
const J = v => JSON.stringify(v).replace(/<\//g, '<\\/');
const emit = (key, p) => '    ' + key + ': {\n      ' + Object.keys(p).filter(k => k !== 'areas').map(k => J(k) + ': ' + J(p[k])).join(',\n      ') + ',\n      "areas": [\n' +
  p.areas.map(a => '        { ' + Object.keys(a).filter(k => k !== 'topics').map(k => J(k) + ': ' + J(a[k])).join(', ') + ', "topics": [\n' + a.topics.map(t => '          ' + J(t)).join(',\n') + ' ] }').join(',\n') + ' ] }';
const body = '/* Beamline Lab curricula: every ACPSEM ROMP TEAP Key Area, Topic, Learning Outcome and Element, the ABR and AAPM\n' +
  '   topic lists, and the matrix\'s plan of which module covers what.\n' +
  '   GENERATED by tools/make_curricula.mjs from coverage_matrix.md. Do not edit by hand: change the matrix and run the\n' +
  '   script again. Outcome wording is condensed from the source documents, not quoted. */\n' +
  '(function () {\n  \'use strict\';\n  const BL = window.BL;\n  BL.CURRICULA = {\n' + ['teap', 'abr', 'aapm'].map(k => emit(k, out[k])).join(',\n') + ' };\n' +
  '  // Section D of the matrix: for each proposed module id, the outcomes and the ABR and AAPM items it is to cover.\n' +
  '  BL.CURRICULA_PLAN = {\n' + Object.keys(plan).map(id => '    ' + id + ': ' + J(plan[id])).join(',\n') + ' };\n})();\n';
const dest = join(here, '..', 'src', 'content', '00_curricula.js');
writeFileSync(dest, body);
const count = k => out[k].areas.reduce((s, a) => s + a.topics.reduce((x, t) => x + t.los.length, 0), 0);
console.log('wrote ' + dest + ' (' + (body.length / 1024).toFixed(1) + ' KB)');
console.log('TEAP: ' + got[0] + ' Key Areas, ' + got[1] + ' Topics, ' + got[2] + ' Learning Outcomes (' + allLo.filter(l => l.exam).length + ' in the written examinations), ' + got[3] + ' Elements. Oral: ' + teap.areas.filter(a => a.oral).map(a => a.id).join(', ') + '. Practical: ' + teap.areas.filter(a => a.practical).map(a => a.id).join(', ') + '.');
console.log('ABR: ' + count('abr') + ' items under ' + abr.areas.reduce((s, a) => s + a.topics.length, 0) + ' headings. AAPM: ' + count('aapm') + ' items under ' + aapm.areas.reduce((s, a) => s + a.topics.length, 0) + ' headings.');
console.log('Plan: ' + Object.keys(plan).length + ' modules in ' + planAreas.size + ' areas; ' + (unplanned.length ? unplanned.length + ' ids that no planned module cites: ' + unplanned.join(' ') : 'every id in A to C is cited by at least one planned module.'));
