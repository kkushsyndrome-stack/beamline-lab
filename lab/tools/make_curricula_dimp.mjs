// Converts coverage_dimp.md into src/content/00_curricula_dimp.js:
//   BL.CURRICULA.dimp_teap / dimp_abr / dimp_aapm   sections A to C: the ACPSEM DIMP TEAP, the ABR diagnostic medical physics
//                                                    guides and the AAPM imaging lists, with every id exactly as the file prints it
//   BL.CURRICULA_PLAN                                section D: for each module, the item ids it is to cover, under the keys
//                                                    dimp_teap, dimp_abr, dimp_aapm (merged into the existing plan, never replacing it)
//   node tools/make_curricula_dimp.mjs [path to coverage_dimp.md]
// The script stops if a count the file states does not match what it parsed, if an id appears twice, if section D cites an id
// that sections A to C do not define, or if an id from A to C is cited by no module.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, '..', '..', 'research_notes', 'Radiotherapy physics trainer curricula', 'coverage_dimp.md');
const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const fail = msg => { console.log('make_curricula_dimp: ' + msg); process.exit(1); };
const warn = msg => console.log('warning: ' + msg);

const sec = {};
{ let cur = null; for (const line of text.split('\n')) { const m = line.match(/^## ([A-F])\. (.*)$/); if (m) { cur = m[1]; sec[cur] = { title: m[2], lines: [] }; } else if (cur) sec[cur].lines.push(line); else (sec.head = sec.head || { lines: [] }).lines.push(line); } }
for (const k of ['A', 'B', 'C', 'D']) if (!sec[k]) fail('section ' + k + ' is missing');

// split on semicolons outside round brackets (mode 'r') or outside square brackets (mode 's')
function splitTop(s, mode) {
  const o = mode === 's' ? '[' : '(', c = mode === 's' ? ']' : ')', out = []; let depth = 0, cur = '';
  for (const ch of s) { if (ch === o) depth++; else if (ch === c && depth > 0) depth--; if (ch === ';' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur.trim()); return out;
}
const clean = s => s.trim().replace(/\.$/, '').trim();

// ---- sources
const srcAll = {};
for (const line of sec.head.lines) {
  let m;
  if ((m = line.match(/^- R: (.*?)\. T: (.*)$/))) { srcAll.R = m[1].trim() + '.'; srcAll.T = m[2].trim(); }
  else if ((m = line.match(/^- ([A-Z]\d?): (.*)$/))) srcAll[m[1]] = m[2].trim();
}
const src = keys => keys.map(k => { if (!srcAll[k]) fail('source ' + k + ' not found'); return { key: k, text: srcAll[k] }; });

const seen = new Map();   // id -> curriculum key
const item = (cur, id, t, extra) => { if (!t) fail('item ' + id + ' has no text'); if (seen.has(id)) fail('id ' + id + ' appears twice'); seen.set(id, cur); return Object.assign({ id, text: t }, extra || {}); };

// ---- A: ACPSEM DIMP TEAP
const teap = { title: 'ACPSEM DIMP TEAP curriculum framework (diagnostic imaging medical physics)', version: 'Framework Version 2.0, approved 12 August 2025, effective 26 September 2025; Handbook Version 2.0', short: 'DIMP TEAP', roles: ['dimp'], sources: src(['A1', 'A2']), areas: [] };
{
  const L = sec.A.lines;
  let area = null, topic = null, nEl = 0, stated = null;
  const lines = {};
  for (const line of L) {
    let m;
    if ((m = line.match(/^Structure of the DIMP TEAP \[A1, A2\]: (\d+) Key Areas, (\d+) Topics, (\d+) Learning Outcomes \(LO\), (\d+) Elements/))) stated = m.slice(1).map(Number);
    else if ((m = line.match(/^- (MCQ|Written|Oral|Practical) Examination/))) lines[m[1].toLowerCase()] = line.slice(2).trim();
    else if (/^- Other hurdles:/.test(line)) lines.other = line.slice(2).trim();
    else if (/^- Evidence counts/.test(line)) lines.counts = line.slice(2).trim();
    else if (/^- Practical Activity LOs:/.test(line)) lines.lists = line.slice(2).trim();
    else if ((m = line.match(/^### KA (\d+) - (.*)$/))) { area = { id: 'KA ' + m[1], title: m[2].trim(), exam: false, topics: [] }; teap.areas.push(area); topic = null; }
    else if ((m = line.match(/^\*\*(\d+\.\d+) (.*)\*\*\s*$/))) { if (!area) fail('topic before any Key Area: ' + line); topic = { id: m[1], title: m[2].trim(), los: [] }; area.topics.push(topic); }
    else if ((m = line.match(/^(\d+\.\d+\.\d+)\[([^\]]+)\]\s+(.*)$/))) {
      if (!topic) fail('outcome before any topic: ' + line);
      const r = m[3].match(/^(.*?)\s+E (\d+\.\d+\.\d+): (.*)$/);
      if (!r || r[2] !== m[1]) fail('cannot split outcome and elements: ' + line.slice(0, 80));
      let title = r[1].trim().replace(/\.$/, '').trim(), spec = null;
      const sp = title.match(/^(.*?)\s*\((DR|NM)\)$/); if (sp) { title = sp[1].trim(); spec = sp[2]; }
      // elements are lettered a, b, c ... in order: split where the next letter follows a semicolon (a bracket cut by a shortened element must not hide a split)
      const parts = []; { let rest = r[3], c = 98; for (;;) { const nx = rest.indexOf('; ' + String.fromCharCode(c) + ' '); if (nx < 0) break; parts.push(rest.slice(0, nx).trim()); rest = rest.slice(nx + 2); c++; } parts.push(rest.trim()); }
      const els = parts.map((t, i) => {
        const e = t.match(/^([a-z]) (.*)$/s); if (!e) fail('cannot read element of ' + m[1] + ': ' + t.slice(0, 50));
        if (e[1] !== String.fromCharCode(97 + i)) fail('elements of ' + m[1] + ' are not in letter order at ' + e[1]);
        return { id: 'E ' + m[1] + e[1], text: e[2].trim() };
      });
      nEl += els.length;
      seen.set(m[1], 'dimp_teap'); for (const e of els) { if (seen.has(e.id)) fail('id ' + e.id + ' appears twice'); seen.set(e.id, 'dimp_teap_el'); }
      const lo = { id: m[1], text: title, ev: m[2], exam: false, els };
      if (spec) lo.spec = spec;
      topic.los.push(lo);
    }
  }
  if (!stated) fail('the line that states the counts was not found in section A');
  const allLo = teap.areas.flatMap(a => a.topics.flatMap(t => t.los));
  const got = [teap.areas.length, teap.areas.reduce((s, a) => s + a.topics.length, 0), allLo.length, nEl];
  if (stated.join() !== got.join()) fail('section A counts differ: the file states ' + stated.join(', ') + ' (areas, topics, outcomes, elements) and the script parsed ' + got.join(', '));
  // Stage A MCQ examination: Key Areas 1 to 3 and the non-specialty outcomes of Key Area 7 (A2 p. 33)
  if (!lines.mcq || !/KA 1 to 3/.test(lines.mcq)) fail('the MCQ examination line was not found or has changed');
  for (const a of teap.areas) { for (const t of a.topics) for (const l of t.los) if (['KA 1', 'KA 2', 'KA 3'].indexOf(a.id) >= 0 || (a.id === 'KA 7' && !l.spec)) l.exam = true; a.exam = a.topics.some(t => t.los.some(l => l.exam)); }
  // the evidence counts the file states, checked against the outcome tags
  const cnt = { MCQ: 0, Or: 0, WT: 0, Pr: 0, En: 0, Rt: 0 };
  for (const l of allLo) { const f = new Set(l.ev.replace(/\*/g, '').split('+')); for (const k of Object.keys(cnt)) if (f.has(k)) cnt[k]++; }
  const cm = (lines.counts || '').match(/MCQ (\d+), Oral (\d+), Written Task (\d+), Practical (\d+), Entrustment (\d+), Routine (\d+)/);
  if (cm) { const st = [cnt.MCQ, cnt.Or, cnt.WT, cnt.Pr, cnt.En, cnt.Rt], want = cm.slice(1).map(Number); if (st.join() !== want.join()) warn('evidence tags give MCQ/Or/WT/Pr/En/Rt ' + st.join('/') + ' but the file states ' + want.join('/')); }
  const lm = (lines.lists || '').match(/Practical Activity LOs: (.*?)\. Entrustment LOs: (.*?)\. Oral Assessment LOs: (.*?)\.?$/);
  if (lm) {
    const chk = (name, list, tag) => { const a = new Set(list.split(',').map(s => s.trim())), b = new Set(allLo.filter(l => new Set(l.ev.replace(/\*/g, '').split('+')).has(tag)).map(l => l.id)); const x = [...a].filter(i => !b.has(i)), y = [...b].filter(i => !a.has(i)); if (x.length || y.length) warn(name + ' list and outcome tags differ: listed only ' + x.join(' ') + ' | tagged only ' + y.join(' ')); };
    chk('Practical Activity', lm[1], 'Pr'); chk('Entrustment', lm[2], 'En'); chk('Oral', lm[3], 'Or');
  }
  teap.exams = {
    mcq: lines.mcq.replace(/^MCQ Examination, /, 'MCQ examination, ').replace(/ \[A2[^\]]*\]/, ''),
    written: (lines.written || '').replace(/^Written Examination, /, 'Written examination, '),
    oral: (lines.oral || '').replace(/^Oral Examination, /, 'Oral examination, '),
    practical: (lines.practical || '').replace(/^Practical Examination: /, 'Practical examination: '),
    other: lines.other || '' };
  for (const k of Object.keys(teap.exams)) if (!teap.exams[k]) fail('the ' + k + ' examination line was not found');
  teap.note = 'Key Area and Topic numbers and titles are as printed in the framework; outcome titles are as printed (one is shortened) and the Element wording is condensed, not quoted. An Element id is E, the outcome number and a letter in printed order. Evidence is the assessment form the TEAP Handbook lists for the outcome: MCQ multiple choice, Or oral, Pr practical, WT written task, En entrustment, Rt routine evidence; / does not occur, + means and, * marks a mandatory learning activity. spec is DR (diagnostic radiology only) or NM (nuclear medicine only); other outcomes are for both specialties. exam marks the outcomes covered by the Stage A MCQ examination (Key Areas 1 to 3 and the non-specialty outcomes of Key Area 7); the Stage B written scope is not printed in full (not verified), so the Written chip is not shown for the rest. ' + lines.counts;
}

// ---- B: ABR
const abr = { title: 'ABR initial certification in diagnostic medical physics: Part 1 (shared), Part 2 (DMP) and DMP oral examination content guides', version: 'Part 1 content guide last updated June 29, 2026; Part 2 (DMP) content guide last updated July 2, 2026; DMP oral exam content undated', short: 'ABR DMP', roles: ['dimp'], sources: src(['U1', 'U2', 'U3']), areas: [] };
{
  let area = null;
  const codeRe = /^(G\d+(?:\.\d+)?|C\d|[MQ]\d\.\d)\s+([\s\S]*)$/;
  for (const line of sec.B.lines) {
    let m;
    if (/^Part 1 headings not listed/.test(line)) break;
    if ((m = line.match(/^### (.*)$/))) {
      const t = m[1].replace(/ \[U\d\]$/, '').trim();
      area = { id: /^Part 2/.test(t) ? 'Part 2 DMP' : /^Oral/.test(t) ? 'Oral DMP' : /^Part 1/.test(t) ? 'Part 1' : fail('unknown ABR part ' + t), title: t, exam: true, topics: [] };
      abr.areas.push(area);
    } else if ((m = line.match(/^\*\*(.+?)\*\*: (.*)$/))) {
      if (!area) fail('a heading came before any part: ' + line.slice(0, 60));
      const title = m[1].trim(), body = m[2].trim();
      const num = title.match(/^(\d)\. /);
      const first = body.match(codeRe); if (!first) fail('no item code at the start of: ' + body.slice(0, 60));
      const id = area.id === 'Part 2 DMP' ? 'M' + num[1] : area.id === 'Oral DMP' ? 'Q' + num[1] : null;
      const topic = { id: id || ('Part 1 ' + first[1].replace(/\..*$/, '') + ' heading'), title: title.replace(/^\d\. /, ''), los: [] };
      if (/^(G4|C1)\s/.test(body)) {      // one item that cites a whole heading or a list
        const r = body.match(codeRe), t = r[2].replace(/^whole heading, \d+ bullets: /, 'Whole heading, 15 bullets: ');
        topic.los.push(item('dimp_abr', r[1], clean(t)));
      } else for (const s of body.split(/;\s+(?=(?:G\d+(?:\.\d+)?|C\d|[MQ]\d\.\d)\s)/)) { const r = s.match(codeRe); if (!r) fail('cannot read ABR item: ' + s.slice(0, 60)); topic.los.push(item('dimp_abr', r[1], clean(r[2]))); }
      area.topics.push(topic);
    } else if (area && area.topics.length === 0 && line.trim() && !/^###/.test(line)) area.note = (area.note ? area.note + ' ' : '') + line.trim();
  }
  const head = sec.B.lines.find(l => /^Headings and bullets as printed/.test(l)) || '';
  abr.note = 'Headings and bullets are as printed in the ABR guides, lightly shortened. The codes (M for Part 2 DMP, Q for the oral examination) are this program\'s own labels; G and C codes are the Part 1 labels used in the radiation oncology curricula. The Part 1 guide prints no numbers. Part 1 headings shown here are the ones that matter most for diagnostic imaging; the others are covered by the radiation oncology modules. ' + head.replace(/^Headings and bullets as printed; codes are mine \(M = Part 2 DMP, Q = oral, G and C as in coverage_matrix\.md\)\. /, '');
  const n = abr.areas.reduce((s, a) => s + a.topics.reduce((x, t) => x + t.los.length, 0), 0);
  const ck = sec.E ? (sec.E.lines.join('\n').match(/ABR \(B\): defined (\d+)/) || [])[1] : null;
  if (ck && +ck !== n) fail('the file states ' + ck + ' ABR codes and the script parsed ' + n);
}

// ---- C: AAPM
const aapm = { title: 'AAPM Report No. 365 (graduate programmes, imaging parts) and Task Group No. 249.B (imaging physics residency, section 2)', version: 'Report 365: 2022. TG-249.B: 2025', short: 'AAPM imaging', roles: ['dimp'], sources: src(['R', 'T']), areas: [] };
{
  const codeRe = /^((?:R3|T2)(?:\.\d+)*(?:[a-z]\d?)?)\s+([\s\S]*)$/;
  let area = null;
  const addTopic = (id, title, los, extra) => { const t = Object.assign({ id, title, los }, extra || {}); area.topics.push(t); return t; };
  // a list of "code Name [details]" segments
  function listItems(str, topicId) {
    const los = [];
    for (const s of splitTop(str, 's')) {
      const r = s.match(codeRe); if (!r) fail('cannot read AAPM item: ' + s.slice(0, 60));
      let name = r[2].trim(), det = '';
      const b = name.match(/^([\s\S]*?)\s*\[([\s\S]*)\]\s*$/); if (b) { name = b[1].trim(); det = b[2].trim(); }
      const kids = det ? splitTop(det, 'r').map(x => x.match(/^([RT][\w.]*\d)\s+(.*)$/)) : [];
      if (det && kids.length && kids.every(k => k && k[1].indexOf(r[1]) === 0)) { for (const k of kids) los.push(item('dimp_aapm', k[1], clean(k[2]), { g: name })); continue; }
      los.push(item('dimp_aapm', r[1], clean(det ? name + ' [' + det + ']' : name)));
    }
    return los;
  }
  const L = sec.C.lines;
  const pre = []; for (const line of L) { if (/^###/.test(line)) break; if (line.trim()) pre.push(line.trim()); }
  aapm.note = 'Codes are this program\'s own labels, built from the section numbers of the two documents: R3.1.3a is Report 365 section 3.1.3, first-level bullet a; T2.5.1c is TG-249.B section 2.5.1, sub-heading c. Bracketed text is the second level, shortened; deeper levels (about 450 bullets in Report 365 sections 3.3 and 3.4) are not itemised and are cited with their parent. Report 365 sections 3.1.3, 3.3 and 3.4 and TG-249.B section 2 were read; the rest of both documents was not. Neither document sets an examination. ' + pre.join(' ').replace(/^Codes are mine\.\s*/, '');
  for (const line of L) {
    let m;
    if ((m = line.match(/^### Report 365 section (\S+) (.*)$/))) { area = { id: 'Report 365 ' + m[1], title: 'Report 365 section ' + m[1] + ' ' + m[2].trim(), exam: false, topics: [] }; aapm.areas.push(area); addTopic('R' + m[1], m[2].replace(/ \(.*\)$/, '').trim(), []); }
    else if ((m = line.match(/^### TG-249\.B section 2 (.*)$/))) { area = { id: 'TG-249.B section 2', title: 'TG-249.B section 2 ' + m[1].trim(), exam: false, topics: [] }; aapm.areas.push(area); }
    else if (area && /^R3\./.test(line) && area.id.startsWith('Report')) area.topics[0].los = listItems(line.trim(), area.topics[0].id);
    else if (area && area.id.startsWith('TG') && line.trim()) {
      let rest = line.trim();
      if ((m = rest.match(/^\*\*2\.5\.(\d) (.*?)\*\*: (.*)$/))) { addTopic('T2.5.' + m[1], m[2].trim(), listItems(m[3], 'T2.5.' + m[1])); continue; }
      if ((m = rest.match(/^\*\*2\.5 (.*?)\*\*\. (.*)$/))) { aapm.note += ' TG-249.B 2.5: ' + m[2].trim(); continue; }
      if (/^\*\*2\.[1-4] /.test(rest)) {
        // one line holding sections 2.1 to 2.4, each opening with its bold heading
        const parts = rest.split(/(?=\*\*2\.\d (?!\d))/).filter(Boolean);
        for (const p of parts) {
          const h = p.match(/^\*\*(2\.\d) (.*?)\*\*:?\s*([\s\S]*)$/); if (!h) fail('cannot read TG heading: ' + p.slice(0, 60));
          const body = h[3].trim().replace(/;\s*$/, '');
          const pr = body.match(/^(T2\.\d)\s+\((prose[^)]*)\)$/);
          if (pr) addTopic('T' + h[1], h[2].trim(), [item('dimp_aapm', pr[1], clean(pr[2].replace(/^prose: /, 'Prose only: ').replace(/^prose only$/, 'Prose only, no itemised list')))]);
          else addTopic('T' + h[1], h[2].trim(), splitTop(body, 's').map(s => { const r = s.match(codeRe); if (!r) fail('cannot read TG item: ' + s.slice(0, 60)); return item('dimp_aapm', r[1], clean(r[2])); }));
        }
      }
    }
  }
  for (const a of aapm.areas) { if (!a.topics.length) fail('AAPM ' + a.id + ' has no topics'); for (const t of a.topics) if (!t.los.length) fail('AAPM ' + t.id + ' has no items'); }
}
const out = { dimp_teap: teap, dimp_abr: abr, dimp_aapm: aapm };

// ---- D: the modules
const heads = new Map(); for (const k of Object.keys(out)) for (const a of out[k].areas) for (const t of a.topics) heads.set(t.id, t.los.map(l => l.id));
const plan = {}, reuse = {}, areasD = new Set(), cited = new Set();
{
  const expand = code => { if (seen.has(code)) return [code]; fail('section D cites ' + code + ', which sections A to C do not define'); };
  const list = (s, key) => { const o = []; if (s === 'none') return o; for (const c of s.split(',')) for (const id of expand(c.trim())) { if (seen.get(id) !== key) fail('section D lists ' + id + ' under the wrong curriculum'); if (o.indexOf(id) < 0) o.push(id); cited.add(id); } return o; };
  let cur = null, stated = null;
  for (const line of sec.D.lines) {
    let m;
    if ((m = line.match(/^### ([a-z]+)\s*$/))) { cur = m[1]; areasD.add(cur); }
    else if (/^### /.test(line)) cur = null;
    else if ((m = line.match(/^`([a-z]+)` \*\*(.+?)\*\*: (.*?)\.? LO:(\S+) ABR:(\S+) AAPM:(\S+)\s*$/))) {
      if (!cur) fail('a module came before any area in section D');
      if (plan[m[1]] || reuse[m[1]]) fail('module ' + m[1] + ' appears twice in section D');
      plan[m[1]] = { area: cur, title: m[2].trim(), roles: ['dimp'], scope: m[3].trim(), dimp_teap: list(m[4], 'dimp_teap'), dimp_abr: list(m[5], 'dimp_abr'), dimp_aapm: list(m[6], 'dimp_aapm') };
    } else if ((m = line.match(/^`([a-z]+)` \(existing\): (.*?)\.? LO:(\S+) ABR:(\S+) AAPM:(\S+)\s*$/))) {
      if (plan[m[1]] || reuse[m[1]]) fail('module ' + m[1] + ' appears twice in section D');
      reuse[m[1]] = { dimp_teap: list(m[3], 'dimp_teap'), dimp_abr: list(m[4], 'dimp_abr'), dimp_aapm: list(m[5], 'dimp_aapm') };
    } else if ((m = line.match(/^(\d+) new modules under the (\d+) fixed area keys, plus (\d+) existing/))) stated = m.slice(1).map(Number);
    else if (/^`/.test(line)) fail('cannot read this module line in section D: ' + line.slice(0, 80));
  }
  if (!stated) { const l = sec.D.lines.find(x => /modules under the \d+ fixed area keys/.test(x)) || ''; const m = l.match(/^(\d+) new modules under the (\d+) fixed area keys, plus (\d+) existing/); if (m) stated = m.slice(1).map(Number); }
  if (!stated) fail('the line that states the number of modules was not found in section D');
  if (stated[0] !== Object.keys(plan).length || stated[1] !== areasD.size || stated[2] !== Object.keys(reuse).length) fail('section D states ' + stated.join(', ') + ' (new modules, areas, reused) and the script parsed ' + [Object.keys(plan).length, areasD.size, Object.keys(reuse).length].join(', '));
}
const unplanned = [...seen.keys()].filter(id => seen.get(id) !== 'dimp_teap_el' && !cited.has(id));
if (unplanned.length) fail(unplanned.length + ' ids that no module cites: ' + unplanned.join(' '));

// ---- write the file
const J = v => JSON.stringify(v).replace(/<\//g, '<\\/');
const emit = (key, p) => '    ' + key + ': {\n      ' + Object.keys(p).filter(k => k !== 'areas').map(k => J(k) + ': ' + J(p[k])).join(',\n      ') + ',\n      "areas": [\n' +
  p.areas.map(a => '        { ' + Object.keys(a).filter(k => k !== 'topics').map(k => J(k) + ': ' + J(a[k])).join(', ') + ', "topics": [\n' + a.topics.map(t => '          ' + J(t)).join(',\n') + ' ] }').join(',\n') + ' ] }';
const body = '/* Beamline Lab curricula for the diagnostic imaging medical physics (DIMP) pathway: the ACPSEM DIMP TEAP framework, the ABR\n' +
  '   diagnostic medical physics guides, and the AAPM imaging lists (Report 365, TG-249.B), with the plan of which module covers what.\n' +
  '   These are further BL.CURRICULA entries (roles dimp); the radiation oncology entries in 00_curricula.js are not changed.\n' +
  '   Item ids repeat some ids of the radiation oncology curricula (for example 1.1.1, G1.6); they are kept as printed and are\n' +
  '   always read inside their own curriculum. A module lists items of these curricula in dimp_teapIds, dimp_abrIds, dimp_aapmIds.\n' +
  '   GENERATED by tools/make_curricula_dimp.mjs from coverage_dimp.md. Do not edit by hand: change the coverage file and run the\n' +
  '   script again. Wording is condensed from the source documents, not quoted. */\n' +
  '(function () {\n  \'use strict\';\n  const BL = window.BL;\n  BL.CURRICULA = BL.CURRICULA || {};\n  Object.assign(BL.CURRICULA, {\n' + Object.keys(out).map(k => emit(k, out[k])).join(',\n') + ' });\n' +
  '  // Section D of the coverage file. New modules: a full plan entry. Existing radiation oncology modules reused by this pathway:\n' +
  '  // only the three dimp_ lists are added to their entries.\n' +
  '  BL.CURRICULA_PLAN = BL.CURRICULA_PLAN || {};\n  const DIMP_PLAN = {\n' + Object.keys(plan).map(id => '    ' + id + ': ' + J(plan[id])).join(',\n') + ' };\n' +
  '  const DIMP_REUSED = {\n' + Object.keys(reuse).map(id => '    ' + id + ': ' + J(reuse[id])).join(',\n') + ' };\n' +
  '  for (const id of Object.keys(DIMP_PLAN)) BL.CURRICULA_PLAN[id] = Object.assign(BL.CURRICULA_PLAN[id] || {}, DIMP_PLAN[id]);\n' +
  '  for (const id of Object.keys(DIMP_REUSED)) BL.CURRICULA_PLAN[id] = Object.assign(BL.CURRICULA_PLAN[id] || {}, DIMP_REUSED[id]);\n})();\n';
const dest = join(here, '..', 'src', 'content', '00_curricula_dimp.js');
writeFileSync(dest, body);
const count = k => out[k].areas.reduce((s, a) => s + a.topics.reduce((x, t) => x + t.los.length, 0), 0);
console.log('wrote ' + dest + ' (' + (body.length / 1024).toFixed(1) + ' KB)');
console.log('dimp_teap: ' + count('dimp_teap') + ' outcomes in ' + teap.areas.length + ' Key Areas, ' + teap.areas.reduce((s, a) => s + a.topics.reduce((x, t) => x + t.los.reduce((y, l) => y + l.els.length, 0), 0), 0) + ' Elements. dimp_abr: ' + count('dimp_abr') + ' items. dimp_aapm: ' + count('dimp_aapm') + ' items. Total ' + seen.size + ' ids.');
console.log('Plan: ' + Object.keys(plan).length + ' new modules in ' + areasD.size + ' areas, ' + Object.keys(reuse).length + ' reused; every id in A to C is cited by at least one module.');
