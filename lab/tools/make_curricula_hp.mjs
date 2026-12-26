// Converts coverage_hp.md into src/content/00_curricula_hp.js:
//   BL.CURRICULA.hp_iaea / hp_abhp / hp_anz   sections A to C: IAEA TCS-18 and TCS-85, the ABHP domains and Part II structure,
//                                             and the ANZ documents, with every item id exactly as the coverage file prints it
//   BL.CURRICULA_PLAN                         section D: for each health physics module, the item ids it is to cover, under the
//                                             keys hp_iaea, hp_abhp, hp_anz (merged into the existing plan, never replacing it)
//   node tools/make_curricula_hp.mjs [path to coverage_hp.md]
// The script stops if a count the file states does not match what it parsed, if an id appears twice, if section D cites an id
// that sections A to C do not define, or if an id from A to C is cited by no module.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv.slice(2).find(x => x !== '--check') || join(here, '..', '..', 'research_notes', 'Radiotherapy physics trainer curricula', 'coverage_hp.md');
const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const fail = msg => { console.log('make_curricula_hp: ' + msg); process.exit(1); };

const sec = {};
{ let cur = null; for (const line of text.split('\n')) { const m = line.match(/^## ([A-F])\. (.*)$/); if (m) { cur = m[1]; sec[cur] = { title: m[2], lines: [] }; } else if (cur) sec[cur].lines.push(line); else (sec.head = sec.head || { lines: [] }).lines.push(line); } }
for (const k of ['A', 'B', 'C', 'D']) if (!sec[k]) fail('section ' + k + ' is missing');

// split on semicolons that are not inside brackets
function splitTop(s) { const out = []; let depth = 0, cur = ''; for (const ch of s) { if (ch === '(') depth++; else if (ch === ')') depth--; if (ch === ';' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; }
const clean = s => s.trim().replace(/\.$/, '').trim();
const bullets = lines => lines.filter(l => /^- /.test(l)).map(l => l.slice(2).trim());

// ---- sources
const srcAll = {};
for (const line of sec.head.lines) { if (!/^- /.test(line)) continue; const parts = line.slice(2).split(/(?=\b(?:IAEA[12]|H[12]|N[1-6]): )/); for (const p of parts) { const m = p.match(/^([A-Z]+\d): (.*)$/s); if (m) srcAll[m[1]] = m[2].trim().replace(/;\s*$/, ''); } }
const src = keys => keys.map(k => { if (!srcAll[k]) fail('source ' + k + ' not found'); return { key: k, text: srcAll[k] }; });

const seen = new Map();   // id -> curriculum key
const item = (cur, id, t, extra) => { if (!t) fail('item ' + id + ' has no text'); if (seen.has(id)) fail('id ' + id + ' appears twice'); seen.set(id, cur); return Object.assign({ id, text: t }, extra || {}); };

// ---- A: IAEA
const iaea = { title: 'IAEA Training Course Series No. 18 (Rev. 1): standard syllabus for the postgraduate course in radiation protection and the safety of radiation sources; Series No. 85 topic list', version: 'TCS-18 Rev. 1, 2019. TCS-85: year not read (NOT VERIFIED)', short: 'IAEA', roles: ['hp'], sources: src(['IAEA1', 'IAEA2']), areas: [] };
{
  const L = sec.A.lines;
  const intro = L.find(l => /^\d+ Parts, /.test(l)); if (!intro) fail('the line that states the Parts and modules was not found in section A');
  const im = intro.match(/^(\d+) Parts, (\d+) suggested hours \(([\d, ]+)\), (\d+) modules/); if (!im) fail('cannot read the IAEA counts line');
  const hours = im[3].split(',').map(Number);
  iaea.note = 'Part and module ids are as printed in TCS-18 (Rev. 1), cited here as IAEA:<module id>. The Learning Objective wording, practical exercises and bibliographies were not itemised, so the items are modules; each Part note gives the Learning Objective id ranges as printed. Text is condensed, not quoted. The TCS-85 items are the twelve topics of the syllabus for radiation protection officers in industrial radiography; topic bodies were not itemised.';
  let part = null, topic = null, nParts = 0;
  for (const line of L) {
    let m;
    if ((m = line.match(/^\*\*Part (XII|[IVX]+) (.*?)\*\* \((\d+) h\)(?:: IAEA:XII \((.*)\))?\.?\s*(.*)$/))) {
      nParts++;
      part = { id: 'Part ' + m[1], title: m[2].trim(), hours: +m[3], exam: false, topics: [] };
      if (m[5]) part.note = m[5].trim();
      topic = { id: 'Part ' + m[1] + ' modules', title: 'Modules', los: [] };
      part.topics.push(topic); iaea.areas.push(part);
      if (m[1] === 'XII') topic.los.push(item('hp_iaea', 'IAEA:XII', 'Work project: ' + clean(m[4]), { }));
    } else if (part && (m = line.match(/^- (IAEA:[IVX]+(?:\.\d+)?)\.?\s+(.*)$/))) topic.los.push(item('hp_iaea', m[1], m[2].trim()));
  }
  if (nParts !== +im[1]) fail('section A states ' + im[1] + ' Parts and the script parsed ' + nParts);
  const mods = iaea.areas.reduce((s, a) => s + a.topics.reduce((x, t) => x + t.los.filter(l => l.id !== 'IAEA:XII').length, 0), 0);
  if (mods !== +im[4]) fail('section A states ' + im[4] + ' modules and the script parsed ' + mods);
  iaea.areas.forEach((a, i) => { if (a.hours !== hours[i]) fail('hours of ' + a.id + ' are ' + a.hours + ' but the list states ' + hours[i]); });
  if (iaea.areas.reduce((s, a) => s + a.hours, 0) !== +im[2]) fail('the hours do not add up to ' + im[2]);
  // A2: TCS-85
  const i0 = L.findIndex(l => /^### A2\./.test(l)); const para = L.slice(i0 + 1).find(l => /^IAEA2:1 /.test(l)); if (!para) fail('the TCS-85 topic line was not found');
  const cut = para.replace(/\.\s+Printed as .*$/, '');
  const los = splitTop(cut).map(s => { const m = s.match(/^(IAEA2:\d+) (.*)$/); if (!m) fail('cannot read TCS-85 topic: ' + s); return item('hp_iaea', m[1], clean(m[2])); });
  iaea.areas.push({ id: 'TCS-85', title: 'IAEA TCS-85: syllabus for the training of radiation protection officers, industrial radiography', exam: false, note: 'Topics are printed as "TOPIC n" in capitals; sub-topics were not itemised.', topics: [{ id: 'TCS-85 topics', title: 'Topics', los }] });
}

// ---- B: ABHP
const abhp = { title: 'American Board of Health Physics: examination domains of practice and Part II structure', version: 'Prospectus October 2025; Examination Prep Guide web page (page date not printed)', short: 'ABHP', roles: ['hp'], sources: src(['H1', 'H2']), areas: [] };
{
  const L = sec.B.lines, intro = L.find(l => /^Two exams/.test(l)); if (!intro) fail('the ABHP introduction was not found');
  abhp.note = 'Domain headings and item ids are as printed in the Examination Prep Guide (Section 4); bullets are condensed. Items are cited as ABHP:<id>. ' + intro.trim();
  let dom = null, topic = null, pctSum = 0;
  for (const line of L) {
    let m;
    if ((m = line.match(/^\*\*Domain (\d) (.*?) \((\d+)%(?: of total)?\)\*\*\s*(?:\((.*)\))?\s*$/))) {
      dom = { id: 'Domain ' + m[1], title: m[2].trim(), pct: +m[3], exam: true, topics: [] }; if (m[4]) dom.note = m[4].trim();
      topic = { id: 'Domain ' + m[1] + ' topics', title: 'Topics', los: [] }; dom.topics.push(topic); abhp.areas.push(dom); pctSum += +m[3];
    } else if (/^\*\*Part II structure/.test(line)) { dom = { id: 'Part II', title: 'Part II structure', exam: true, topics: [] }; abhp.areas.push(dom); topic = null; }
    else if (dom && dom.id !== 'Part II' && (m = line.match(/^- (ABHP:[0-9A-Za-z.]+?) (.*)$/))) topic.los.push(item('hp_abhp', m[1], m[2].trim()));
    else if (dom && dom.id === 'Part II' && /^- /.test(line)) {
      const b = line.slice(2);
      if ((m = b.match(/^(Core section|Specialty section) \((.*?)\): (.*)$/))) {
        const t = { id: m[1], title: m[1], note: m[2], los: [] };
        for (const s of splitTop(m[3].replace(/\.\s*$/, ''))) { const r = s.match(/^(ABHP:P2[CS]\d) (.*)$/); if (!r) fail('cannot read Part II item: ' + s); t.los.push(item('hp_abhp', r[1], r[2].trim())); }
        dom.topics.push(t);
      } else if (/pass mark/.test(b)) dom.note = b.trim();
    }
  }
  if (pctSum !== 100) fail('the ABHP domain percentages add to ' + pctSum);
  if (abhp.areas.length !== 6 || !abhp.areas[5].topics.length) fail('expected five domains and Part II');
  // ABHP:RN sits in Domain 5 and was matched there as a list item; check
  if (!seen.has('ABHP:RN')) fail('ABHP:RN was not found');
}

// ---- C: ANZ
const anz = { title: 'Australia and New Zealand: radiation safety officer and radiation safety advisor documents (ARPANSA RPS C-1, NSW EPA Radiation Guideline 5, Radiological Council of WA, ARPAB accreditation)', version: 'RPS C-1 Rev. 1 (2020); Guideline 5 (February 2022, updated November 2023); WA fact sheet Rev. 2.2 (2019); ARPAB Candidate\'s Kit v9 (2009, superseded by Version 4.2 of June 2025)', short: 'ANZ', roles: ['hp'], sources: src(['N1', 'N2', 'N3', 'N4', 'N5', 'N6']), areas: [], notes: [] };
{
  anz.note = 'Items are cited as the prefix, a colon and the id (RPSC1:2.1, NSW:3.1.5, WA:c, ARPAB:5.8). Prefixes: RPSC1 ARPANSA RPS C-1; RPSF1 the ten principles of RPS F-1 as printed in C-1 Appendix 2; NSW NSW EPA Radiation Guideline 5; WA Radiological Council of WA; ARPAB the accreditation kit of 2009, whose item numbers are used here (the current kit, Version 4.2 of June 2025, does not number its topics); RHSAC and NZ the other documents of section C5. Text is condensed, not quoted. Several documents were only partly read: see the notes.';
  let area = null, para = [];
  const flush = () => { if (area && para.length) { area.note = para.join(' '); para = []; } };
  const newArea = (id, title) => { flush(); area = { id, title, exam: false, topics: [] }; anz.areas.push(area); };
  const addTopic = (id, title, los, note) => { const t = { id, title, los }; if (note) t.note = note; area.topics.push(t); return t; };
  // segment -> item, where the id may be bare after the first segment of a list
  const segs = (str, prefix, cur, bareRe) => splitTop(clean(str)).map(s => { let m = s.match(new RegExp('^' + prefix + '(' + bareRe + ')\\s+(.*)$', 's')); if (!m) m = s.match(new RegExp('^(' + bareRe + ')\\s+(.*)$', 's')); if (!m) fail('cannot read ' + prefix + ' item: ' + s.slice(0, 60)); return [prefix + m[1], m[2].trim()]; });
  for (const line of sec.C.lines) {
    let m;
    if ((m = line.match(/^\*\*C1\. (.*?) \[N2\]\*\*: (.*)$/))) {
      newArea('C1', m[1]); para = [m[2].trim()];
      const qe = m[2].match(/"qualified expert" \((glossary: [^)]*)\)/); if (!qe) fail('qualified expert glossary text not found'); area.qe = qe[1];
    } else if (area && area.id === 'C1' && /^- RPSC1:2\.1/.test(line)) {
      const its = splitTop(line.slice(2).replace(/\.\s*$/, '')).map(s => { const r = s.match(/^(RPSC1:\d\.\d) (.*)$/); if (!r) fail('cannot read C1 principle: ' + s); return item('hp_anz', r[1], r[2]); });
      addTopic('C1 principles', 'Section 2: principles', its);
    } else if (area && area.id === 'C1' && /^- RPSC1:3\.[123] /.test(line)) {
      const parts = splitTop(line.slice(2).replace(/\.\s*$/, '')), los = [];
      for (const s of parts) { const r = s.match(/^(RPSC1:3\.\d) (.*)$/); if (!r) fail('cannot read C1 requirement: ' + s); let t = r[2]; if (/\(RPSC1:QE\)/.test(t)) { t = t.replace('(RPSC1:QE)', '(listed as its own item)'); } los.push(item('hp_anz', r[1], t)); if (r[1] === 'RPSC1:3.1') los.push(item('hp_anz', 'RPSC1:QE', 'Consultation with a qualified expert: ' + area.qe.replace(/^glossary: /, 'the glossary defines a qualified expert by '))); }
      { const ex = area.topics.find(t => t.id === 'C1 requirements'); if (ex) ex.los.push(...los); else addTopic('C1 requirements', 'Section 3: requirements', los); }
    } else if (area && area.id === 'C1' && /^- RPSC1:SA/.test(line)) {
      addTopic('C1 schedules', 'Schedules of dose limits', splitTop(line.slice(2).replace(/\.\s*$/, '')).map(s => { const r = s.match(/^(RPSC1:S[AB]) (.*)$/); if (!r) fail('cannot read C1 schedule: ' + s); return item('hp_anz', r[1], r[2]); }));
    } else if (area && area.id === 'C1' && /^- RPSF1:P1 /.test(line)) {
      const r = line.match(/^- RPSF1:P1 to RPSF1:P10, (.*?) from RPS F-1 as printed in C-1 Appendix 2: (.*?)\. RPS F-1 itself \(2014\) was not opened\.$/); if (!r) fail('cannot read the RPS F-1 principles line');
      addTopic('RPS F-1 principles', 'Ten Principles of Radiation Risk management (RPS F-1, as printed in C-1 Appendix 2)', splitTop(r[2]).map(s => { const p = s.match(/^(P\d+) (.*)$/); if (!p) fail('cannot read principle: ' + s); return item('hp_anz', 'RPSF1:' + p[1], p[2]); }), 'RPS F-1 itself (2014) was not opened.');
    } else if ((m = line.match(/^\*\*C2\. (.*?) \[N1\]\*\* \((.*)\)\s*$/))) { flush(); newArea('C2', m[1]); area.note = m[2].trim(); }
    else if (area && area.id === 'C2' && /^- NSW:2\.1\.1/.test(line)) {
      const parts = splitTop(line.slice(2).replace(/\.\s*$/, '')).map((s, i) => { const r = s.match(/^(?:NSW:)?(2\.1\.\d) (.*)$/); if (!r) fail('cannot read NSW 2.1 item: ' + s); return item('hp_anz', 'NSW:' + r[1], r[2]); });
      addTopic('NSW 2.1', 'Competence of a radiation safety officer', parts);
    } else if (area && area.id === 'C2' && /^- NSW:2\.2 /.test(line)) { const r = line.match(/^- (NSW:2\.2) (.*)$/); addTopic('NSW 2.2', 'Radiation safety committee: membership', [item('hp_anz', r[1], clean(r[2]))]); }
    else if (area && area.id === 'C2' && /^- NSW:3\.1\.1 /.test(line)) {
      const body = line.slice(2).replace(/\s*Each is itemised as .*$/, '');
      const un = body.match(/\(3\.1\.29 is not printed\)\.?\s*$/);
      const parts = splitTop(body.replace(/\s*\(3\.1\.29 is not printed\)\.?\s*$/, '')).map(s => { const r = s.match(/^(?:NSW:)?(3\.1\.\d+) (.*)$/); if (!r) fail('cannot read NSW 3.1 item: ' + s); return item('hp_anz', 'NSW:' + r[1], clean(r[2])); });
      addTopic('NSW 3.1', 'Functions of a radiation safety officer', parts, un ? '3.1.29 is not printed in the guideline.' : null);
    } else if (area && area.id === 'C2' && /^- NSW:3\.2 /.test(line)) { const r = line.match(/^- (NSW:3\.2) (.*)$/); addTopic('NSW 3.2', 'Radiation safety committee: functions', [item('hp_anz', r[1], clean(r[2]))]); }
    else if ((m = line.match(/^\*\*C3\. (.*?) \[N3\]\*\*:(.*?) Regulation 19\(3\) duties:\s*$/))) { newArea('C3', m[1]); area.note = m[2].trim(); }
    else if (area && area.id === 'C3' && /^- WA:a /.test(line)) {
      addTopic('WA duties', 'Duties of a radiation safety officer, regulation 19(3)', splitTop(line.slice(2).replace(/\.\s*$/, '')).map(s => { const r = s.match(/^WA:([a-j]) (.*)$/); if (!r) fail('cannot read WA duty: ' + s); return item('hp_anz', 'WA:' + r[1], r[2]); }));
    } else if ((m = line.match(/^\*\*C4\. (.*?) \[N4\]\*\* \((.*)\)\s*$/))) { newArea('C4', m[1]); area.note = m[2].trim(); }
    else if (area && area.id === 'C4' && /^- ARPAB:3 /.test(line)) {
      addTopic('ARPAB duties', 'Objectives and duties of a Radiation Protection Advisor (2009 kit)', splitTop(line.slice(2).replace(/\.\s*$/, '')).map(s => { const r = s.match(/^(ARPAB:[34]) (.*)$/); if (!r) fail('cannot read ARPAB item: ' + s); return item('hp_anz', r[1], r[2]); }), 'ARPAB:4.1 to 4.17 are listed inside ARPAB:4 and are not separate items.');
    } else if (area && area.id === 'C4' && /^- Theory syllabus: /.test(line)) {
      addTopic('ARPAB theory', 'Theory syllabus', splitTop(line.slice(2).replace(/^Theory syllabus: /, '').replace(/\.\s*$/, '')).map(s => { const r = s.match(/^(?:ARPAB:)?(5\.\d+) (.*)$/); if (!r) fail('cannot read ARPAB theory item: ' + s); return item('hp_anz', 'ARPAB:' + r[1], r[2]); }));
    } else if (area && area.id === 'C4' && /^- ARPAB:6 /.test(line)) {
      addTopic('ARPAB assignment', 'Assignment and practical work', splitTop(line.slice(2).replace(/\.\s*$/, '')).map(s => { const r = s.match(/^(ARPAB:[67]) (.*)$/); if (!r) fail('cannot read ARPAB item: ' + s); return item('hp_anz', r[1], r[2]); }));
    } else if (area && area.id === 'C4' && /^- Exams: /.test(line)) area.exams = line.slice(2).replace(/^Exams: /, '').replace(/\.\s*$/, '');
    else if (/^\*\*C5\./.test(line)) { flush(); newArea('C5', 'Other ANZ documents'); }
    else if (area && area.id === 'C5' && /^- RHSAC:1 /.test(line)) { const r = line.match(/^- (RHSAC:1) \(N5\): (.*)$/); addTopic('RHSAC', 'National workforce competency framework', [item('hp_anz', r[1], r[2].trim())]); }
    else if (area && area.id === 'C5' && /^- NZ:RSO: /.test(line)) { const r = line.match(/^- (NZ:RSO): (.*)$/); addTopic('NZ RSO', 'New Zealand radiation safety officer', [item('hp_anz', r[1], r[2].trim())]); }
    else if (area && area.id === 'C5' && /^- (ARPS|Not read)/.test(line)) anz.notes.push(line.slice(2).trim());
    else if (area && /^\*\*/.test(line)) fail('unrecognised heading in section C: ' + line.slice(0, 60));
  }
  flush();
  for (const a of anz.areas) if (!a.topics.length) fail('ANZ area ' + a.id + ' has no items');
  if (!anz.notes.length) delete anz.notes;
}
const out = { hp_iaea: iaea, hp_abhp: abhp, hp_anz: anz };

// ---- D: the proposed modules
const plan = {}, areasD = new Set(), cited = new Set();
{
  let cur = null, statedD = null;
  for (const line of sec.D.lines) {
    let m;
    if ((m = line.match(/^### ([a-z]+)\s*$/))) { cur = m[1]; areasD.add(cur); }
    else if ((m = line.match(/^`([a-z]+)` \*\*(.+?)\*\*: (.*)$/))) {
      if (!cur) fail('a module came before any area in section D');
      if (plan[m[1]]) fail('module ' + m[1] + ' appears twice in section D');
      let rest = m[3], ex = [];
      const e = rest.match(/\s+EX:(.*)$/); if (e) { rest = rest.slice(0, e.index); ex = splitTop(e[1].replace(/,/g, ';')).map(s => s.trim()); }
      const t = rest.match(/^(.*?)\.\s+((?:A|B|C):\S.*)$/); if (!t) fail('cannot split scope and ids: ' + line.slice(0, 80));
      const p = { area: cur, title: m[2].trim(), roles: ['hp'], scope: t[1].trim(), hp_iaea: [], hp_abhp: [], hp_anz: [] };
      for (const tok of t[2].trim().split(/\s+/)) {
        let r;
        if ((r = tok.match(/^([ABC]):(.*)$/))) { cur2 = r[1]; add(p, r[1], r[2]); }
        else if ((r = tok.match(/^(IAEA2:\d+)$/))) add(p, 'I2', r[1]);
        else fail('cannot read the token ' + tok + ' in module ' + m[1]);
      }
      p.existing = ex; plan[m[1]] = p;
    } else if ((m = line.match(/^(\d+) modules under the (\d+) fixed area keys/))) statedD = [+m[1], +m[2]];
    else if (/^`/.test(line)) fail('cannot read this module line in section D: ' + line.slice(0, 80));
  }
  function add(p, kind, list) {
    for (const c of list.split(',')) {
      if (!c) continue; if (/-/.test(c)) fail('a range (' + c + ') in section D is not handled');
      const id = kind === 'A' ? 'IAEA:' + c : kind === 'B' ? 'ABHP:' + c : c, key = kind === 'A' || kind === 'I2' || /^IAEA2:/.test(id) ? 'hp_iaea' : kind === 'B' ? 'hp_abhp' : 'hp_anz';
      if (!seen.has(id)) fail('section D cites ' + id + ', which sections A to C do not define');
      if (seen.get(id) !== key) fail('section D lists ' + id + ' under the wrong curriculum');
      if (p[key].indexOf(id) < 0) p[key].push(id);
      cited.add(id);
    }
  }
  var cur2;
  if (!statedD) fail('the line that states the number of modules was not found in section D');
  if (statedD[0] !== Object.keys(plan).length || statedD[1] !== areasD.size) fail('section D states ' + statedD.join(' modules, ') + ' areas and the script parsed ' + Object.keys(plan).length + ' and ' + areasD.size);
}
const unplanned = [...seen.keys()].filter(id => !cited.has(id));
if (unplanned.length) fail(unplanned.length + ' ids that no module cites: ' + unplanned.join(' '));
// the declared total, if the coverage file states it
{ const t = (sec.E ? sec.E.lines.join('\n') : '').match(/(\d+) declared item ids/); if (t && +t[1] !== seen.size) fail('the file states ' + t[1] + ' declared ids and the script parsed ' + seen.size); }

// ---- write the file
const J = v => JSON.stringify(v).replace(/<\//g, '<\\/');
const emit = (key, p) => '    ' + key + ': {\n      ' + Object.keys(p).filter(k => k !== 'areas').map(k => J(k) + ': ' + J(p[k])).join(',\n      ') + ',\n      "areas": [\n' +
  p.areas.map(a => '        { ' + Object.keys(a).filter(k => k !== 'topics').map(k => J(k) + ': ' + J(a[k])).join(', ') + ', "topics": [\n' + a.topics.map(t => '          ' + J(t)).join(',\n') + ' ] }').join(',\n') + ' ] }';
const body = '/* Beamline Lab curricula for the health physics and radiation safety pathway: the IAEA TCS-18 standard syllabus (and the\n' +
  '   TCS-85 topic list), the ABHP examination domains, and the Australian and New Zealand radiation safety officer documents,\n' +
  '   with the plan of which module covers what. These are further BL.CURRICULA entries (roles hp); the radiation oncology\n' +
  '   entries in 00_curricula.js are not changed.\n' +
  '   GENERATED by tools/make_curricula_hp.mjs from coverage_hp.md. Do not edit by hand: change the coverage file and run the\n' +
  '   script again. Wording is condensed from the source documents, not quoted. */\n' +
  '(function () {\n  \'use strict\';\n  const BL = window.BL;\n  BL.CURRICULA = BL.CURRICULA || {};\n  Object.assign(BL.CURRICULA, {\n' + Object.keys(out).map(k => emit(k, out[k])).join(',\n') + ' });\n' +
  '  // Section D of the coverage file: for each health physics module, the item ids it is to cover in each curriculum.\n' +
  '  BL.CURRICULA_PLAN = BL.CURRICULA_PLAN || {};\n  const HP_PLAN = {\n' + Object.keys(plan).map(id => '    ' + id + ': ' + J(plan[id])).join(',\n') + ' };\n' +
  '  for (const id of Object.keys(HP_PLAN)) BL.CURRICULA_PLAN[id] = Object.assign(BL.CURRICULA_PLAN[id] || {}, HP_PLAN[id]);\n})();\n';
const dest = join(here, '..', 'src', 'content', '00_curricula_hp.js');
if (process.argv.includes('--check')) {
  if (readFileSync(dest, 'utf8').replace(/\r\n/g, '\n') !== body) fail('regeneration would change the checked-in curriculum');
} else writeFileSync(dest, body);
const count = k => out[k].areas.reduce((s, a) => s + a.topics.reduce((x, t) => x + t.los.length, 0), 0);
console.log((process.argv.includes('--check') ? 'checked ' : 'wrote ') + dest + ' (' + (body.length / 1024).toFixed(1) + ' KB)');
console.log('hp_iaea: ' + count('hp_iaea') + ' items in ' + iaea.areas.length + ' areas. hp_abhp: ' + count('hp_abhp') + ' items in ' + abhp.areas.length + ' areas. hp_anz: ' + count('hp_anz') + ' items in ' + anz.areas.length + ' areas. Total ' + seen.size + ' ids.');
console.log('Plan: ' + Object.keys(plan).length + ' modules in ' + areasD.size + ' areas; every id in A to C is cited by at least one module.');
