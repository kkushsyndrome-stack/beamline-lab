// Wave 1, owner G (lessons and questions). node tools/t_w1_content.mjs
// 1 the linac QA and TPS commissioning lessons teach the current AAPM guidelines beside the older reports;
// 2 the MR quality-assurance lesson gives the ACR large-phantom limits by field strength, apart from AAPM Report 100;
// 3 the transport regulations name their edition and the Rev. 2 values that differ;
// 4 the question bank: no process language in explanations, no duplicate stems in the five pairs, one bremsstrahlung
//   constant, the changed numbers re-derived, the ultrasound levels labelled with their guidance and track;
// 5 the lqsurv drill shows an answer a trainee can type and have accepted;  6 the cue report prints and does not fail.
import { boot } from './dom.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
let bad = 0;
const check = (c, msg, extra) => { if (!c) bad++; console.log((c ? 'PASS  ' : 'FAIL  ') + msg + (extra !== undefined ? '   ' + extra : '')); };
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, msg, '[got ' + (+a).toPrecision(5) + ', want ' + (+b).toPrecision(5) + ' +/- ' + tol + ']');

const app = boot({ mods: [], content: ['content/00_refs.js', 'content/c_qa_a.js', 'content/c_qa_b.js', 'content/c_dm_qa1.js', 'content/c_hp_env.js', 'content/c_brachy.js', 'content/t_upg_tps.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => (e.error && e.error.stack) || e.error)); process.exit(1); }
const BL = app.BL;
const mod = id => BL.MODULES.find(m => m.id === id);
const sec = (m, head) => (m.lesson.find(s => s[0] === head) || [null, ''])[1];
const plain = h => String(h).replace(/<[^>]*>/g, ' ').replace(/&minus;/g, '-').replace(/\s+/g, ' ');
const lessonText = m => m.lesson.map(s => s[0] + ' ' + s[1]).join(' ');

// ---------------------------------------------------------------- 1. current guidelines
{
  const L = mod('linacqa'), Q = mod('tpsqa');
  const s8 = sec(L, 'What changed in the current guideline'), s5 = sec(Q, 'What changed in the current guideline');
  check(!!s8 && /MPPG 8\.b/.test(s8) && /Tables 4 /.test(s8) && /5 \(mechanical\)/.test(s8) && /and 8 \(MLC\)/.test(s8), 'linac QA lesson has the section "What changed in the current guideline", citing MPPG 8.b with its tables');
  check(/M5: annual, 2 mm per jaw/.test(plain(s8)) && /M1: daily 2 mm, monthly 1 mm/.test(plain(s8)) && /MLC2: weekly, 0.5 mm/.test(plain(s8)) && /D2: 2% of the device baseline/.test(plain(s8)), 'the 8.b values are in the table: M5 annual 2 mm per jaw, M1 daily 2 mm and monthly 1 mm, MLC2 weekly 0.5 mm, D2 2%');
  check(/MPPG 8\.b of 2023 lists it annually/.test(plain(sec(L, 'Mechanical, safety and MLC tests in practice'))), 'the field-coincidence sentence no longer teaches "monthly" alone: it says what 8.b lists');
  check(/MPPG 8\.b \(2023, Table 4, item D2\)/.test(plain(sec(L, 'Photon and electron dosimetric features and metrics (4.1.5 b)'))), 'the profile-constancy sentence names the 8.b value beside the TG-142 one');
  check(!!s5 && /MPPG 5\.b/.test(s5) && /Table 6/.test(s5) && /Table 7/.test(s5) && /2 mm/.test(s5) && /3% of the maximum field dose/.test(plain(s5)), 'TPS lesson has the section for MPPG 5.b with its Table 6 and 7 values');
  check(/updates MPPG 5\.a/.test(plain(s5)) && /penumbra is now judged at 2 mm distance to agreement, where 5\.a allowed 3 mm/.test(plain(s5)), 'the 5.b section says what changed from 5.a: the penumbra at 2 mm, not 3 mm');
  const r8 = BL.REFS.mppg8b2023, r5 = BL.REFS.mppg5b;
  check(r8 && /doi:10\.1002\/acm2\.14160/.test(r8.cite) && /24\(11\)/.test(r8.cite) && /Krauss/.test(r8.cite), 'MPPG 8.b is registered with a full citation and its DOI');
  check(r5 && /doi:10\.1002\/acm2\.13641/.test(r5.cite) && /23\(9\)/.test(r5.cite) && /Geurts/.test(r5.cite), 'MPPG 5.b is registered with a full citation and its DOI');
  check(L.refs.some(r => r[0] === 'mppg8b2023') && Q.refs.some(r => r[0] === 'mppg5b'), 'both lessons list the new reference');
  check(/5\.b/.test(plain(sec(Q, 'Acceptance, commissioning and ongoing QA'))), 'the TPS lesson no longer presents 5.a as the whole of the current guidance');
  const tut = BL.TUTORIALS.find(t => t.id && /tps/i.test(t.id) && t.refs && t.refs.some(r => r[0] === 'mppg5b'));
  check(!!tut, 'the practical on the TPS comparison cites MPPG 5.b', tut ? tut.id : '');
  check(!!BL.REFS.bevins2020 && /Report 270/.test(BL.REFS.bevins2020.cite) && /mp\.14227/.test(BL.REFS.bevins2020.cite), 'the 2019 display report is cited through its summary paper, with the DOI');
  const d270 = plain(sec(mod('qamrus'), 'Display tests, test patterns and limits'));
  check(/Report 270 \(January 2019\) updates TG18/.test(d270) && /350 \(250 to 450 is acceptable\)/.test(d270) && /at least 1\.0 cd\/m/.test(d270) && /test a modern display against Report 270/.test(d270), 'the display lesson gives the limits of Report 270 (2019) beside the older ones of TG18 and says which to use');
  // no first person and no date of reading in the three lessons that had them (I, my, me, we, our as words; a roman numeral such as Part I is not a pronoun)
  for (const id of ['qamrus', 'tpsqa', 'hpwastetrans']) {
    const t = plain(lessonText(mod(id))), hits = [...t.matchAll(/(?<!(?:Part|Schedule|Category|Type|Group|Class) )\bI\b(?![-)])|\b(?:my|me|we|our)\b/gi)].filter(m => m[0] !== 'i').map(m => t.slice(Math.max(0, m.index - 12), m.index + 14));
    check(hits.length === 0, id + ' lesson has no first-person pronoun', hits.length ? JSON.stringify(hits.slice(0, 5)) : '');
    check(!/\bas read on\b|\bon 7 December 2026\b/.test(t), id + ' lesson: the two rewritten sentences carry no date of reading (the lesson gives other dates, which is fine)');
  }
}

// ---------------------------------------------------------------- 2. ACR criteria in the MR lesson
{
  const M = mod('qamrus');
  const t = plain(sec(M, 'Global tests: SNR, uniformity, ghosting and resolution'));
  check(!/at least 9 for accreditation/.test(t), 'the superseded "at least 9 spokes for accreditation" statement is gone');
  check(/at least 7 \(9 expected\)/.test(t) && /T1 series at least 30, T2 series at least 25/.test(t) && /37 on both series/.test(t), 'low-contrast spokes by field strength: 7, 30 and 25, 37 (ACR large phantom, 2022)');
  check(/85% or more/.test(t) && /80% or more/.test(t) && /0\.030 \(3\.0%\)/.test(t), 'uniformity 85% / 80% and ghosting 3.0% are the ACR column');
  check(/90% or more, volume head coil at 2 T or below/.test(t) && /1% recommended at acceptance/.test(t), 'AAPM Report 100 targets (PIU 90%, ghosting 1%) stay in their own column');
  check(/19 October 2022/.test(t) && /not mixed/.test(t) || /must not be mixed/.test(t), 'the lesson states the two programmes must not be mixed and dates the ACR guidance');
  // worked example: four slices 7 + 8 + 9 + 10 = 34 < 37 at 3 T; the contrast rises from slice 8 to slice 11, so the count may not fall
  {
    // the four slice counts, their sum and the limits are read out of the lesson's own text; the arithmetic and the conclusion are then checked
    const w = t.match(/(\d+) complete spokes in slice 8(?: \([^)]*\))?, (\d+) in slice 9, (\d+) in slice 10 and (\d+) in slice 11(?: \([^)]*\))? scores (\d+), .{0,30}?fails at 3 T \((\d+) needed\)/), t1 = t.match(/T1 series at least (\d+)/);
    check(!!w && !!t1, 'worked spokes example: the lesson states four slice counts, their total and the 3 T and T1 limits', w ? w[0].slice(0, 60) + '...' : 'sentence not found');
    if (w && t1) {
      const parts = w.slice(1, 5).map(Number), sum = +w[5], lim3 = +w[6], lim1 = +t1[1];
      check(parts.every((v, i) => v <= 10 && (!i || v >= parts[i - 1])), 'worked spokes example: no slice has more than ten spokes, and the count does not fall while the contrast rises', parts.join(', '));
      check(parts.reduce((a, b) => a + b, 0) === sum, 'worked spokes example: the stated total is the sum of the four counts', parts.join(' + ') + ' = ' + sum);
      check(sum < lim3 && sum >= lim1, 'worked spokes example: the total fails the 3 T limit and would pass the lower T1 limit, as the lesson says', sum + ' against ' + lim3 + ' (3 T) and ' + lim1 + ' (T1)');
    }
  }
  check(M.refs.some(r => r[0] === 'acr2022') && /19 October 2022/.test(BL.REFS.acr2022.cite), 'the ACR guidance is registered with its date');
}

// ---------------------------------------------------------------- 3. transport regulations: edition
{
  const W = mod('hpwastetrans');
  const all = plain(lessonText(W));
  check(/SSR-6 Rev\. 1 \(2018\) Table 2/.test(all), 'the A1/A2 table names its edition (Rev. 1, 2018)');
  check(/SSR-6 Rev\. 2 \(2025\)/.test(all) && /appendix/.test(all), 'the lesson says what Rev. 2 did with the table and checks the paragraphs against it');
  const t = plain(sec(W, 'The transport regulations: A1, A2 and package types'));
  const rev2 = { 'Cs-137': ['0.6 → 0.5'], 'I-125': ['20 → 40', '3 → 4'], 'I-131': ['0.7 → 0.8'], 'Mo-99': ['1 → 4'], 'Lu-177': ['30 → 40', '0.7 → 0.8'], 'Ra-226': ['0.2 → 0.6', '0.003 → 0.002'] };
  let okAll = true; for (const k of Object.keys(rev2)) for (const v of rev2[k]) if (!t.includes(v)) { okAll = false; console.log('   missing ' + k + ' ' + v); }
  check(okAll, 'the Rev. 1 to Rev. 2 changes are listed for six nuclides (as read in the Rev. 2 appendix)');
  check(/Rev\. 1 para\. 508, with the same numbers in para\. 508 of Rev\. 2/.test(all), 'para. 508 is labelled with its edition and the statement that it still holds');
  check(/para\. 524A is deleted in Rev\. 2/.test(all) && /para\. 567 is deleted/.test(all), 'the two paragraphs that changed number are named');
  check(BL.REFS.ssr6r2 && /Rev\. 2/.test(BL.REFS.ssr6r2.cite) && BL.REFS.ssr6 && /Rev\. 1/.test(BL.REFS.ssr6.cite), 'both editions are registered');
  check(/Rev\. 1 of 2018, and Rev\. 2 of 2025/.test(plain(lessonText(mod('brachysafety')))) && /Rev\. 1/.test(BL.REFS.ssr6.cite), 'the brachytherapy lesson names the edition');
  // the same keys as the table: Rev. 2 category rule is Table 8 of both editions
  check(/III-YELLOW/.test(plain(sec(W, 'Categories, the transport index and labels'))), 'the category table is still in the lesson');
}

// ---------------------------------------------------------------- 4. the bank
const bank = BL.BANK, byId = id => bank.find(q => q.id === id);
const strip = h => String(h).replace(/<[^>]*>/g, '');
{
  const item = id => { const q = byId(id); if (!q) check(false, id + ' exists'); return q; };
  const text = q => [q.q, ...(q.o || []), q.x, ...(q.steps || []), q.ans].join(' ');
  const bad1 = ['par-025', 'prb-004', 'bem-015', 'mac-030', 'bem-009'];
  const phrases = [/that was read/i, /as reproduced in/i, /misprint/i, /in one place in the literature/i, /Table 8\.2/, /was read/i];
  for (const id of bad1) { const q = item(id); check(q && !phrases.some(p => p.test(text(q))), id + ' no longer describes how it was written'); }
  check(/Roberts et al\. 2021/.test(byId('par-025').x), 'par-025 cites the MR-linac report that can be checked');
  // no explanation in any of the changed items refers to option letters, which are shuffled
  // duplicate pairs: the stems now differ, and a pair is not on the same point
  const pairs = [['bem-009', 'pla-022'], ['dct-002', 'img-021'], ['dna-019', 'img-011'], ['dqb-012', 'hus-002'], ['hfa-009', 'phy-008']];
  for (const [a, b] of pairs) { const A = item(a), B = item(b); check(A && B && strip(A.q).trim().toLowerCase() !== strip(B.q).trim().toLowerCase(), a + ' and ' + b + ' no longer share a stem'); }
  // each converted item keeps its topic and level and the key position is valid
  const keep = { 'pla-022': ['conformalplanning', 1], 'img-021': ['ctsim', 1], 'dna-019': ['gammaspect', 1], 'dqb-012': ['qaprogram', 1], 'phy-008': ['atomic', 3] };
  for (const id of Object.keys(keep)) { const q = item(id); check(q && q.t === keep[id][0] && q.lv === keep[id][1] && q.o.length === 4 && q.a >= 0 && q.a < 4, id + ' keeps its topic and level', q ? q.t + ' level ' + q.lv : ''); }
  // stem overlap of every stem pair across the changed items and their old partners must be below 0.8 (word sets)
  const words = q => new Set(strip(q.q).toLowerCase().match(/[a-z0-9]+/g));
  const jac = (A, B) => { let n = 0; for (const w of A) if (B.has(w)) n++; return n / (A.size + B.size - n); };
  for (const [a, b] of pairs) check(jac(words(byId(a)), words(byId(b))) < 0.6, a + ' / ' + b + ' stem word overlap below 0.6', jac(words(byId(a)), words(byId(b))).toFixed(2));
  // arithmetic of the changed numbers
  near(0.22 + 1.98 * 6 + 0.0025 * 36, 12.19, 0.005, 'bem-015: Ep,0 = 12.19 MeV');
  near(0.22 + 1.09 * 6 + 0.0025 * 36, 6.85, 0.005, 'bem-015: the 1.09 slip gives 6.85, quoted as 6.9 MeV');
  near(0.22 + 1.98 * 3 + 0.0025 * 9, 6.18, 0.005, 'pla-022: the range fit gives 6.2 MeV at Rp = 3.0 cm');
  const pla = byId('pla-022'); check(/About 3 cm/.test(pla.o[pla.a]), 'pla-022: key is 3 cm (6/2)');
  const ph8 = byId('phy-008'); const n = Math.log2(1 / (1 - 0.875)); near(n * 6, 18, 1e-9, 'phy-008: 87.5% needs 3 half-lives = 18 h'); check(/^18 h$/.test(ph8.o[ph8.a]), 'phy-008: key is 18 h');
  near(100 * (1 - 2 ** -4), 93.75, 1e-9, 'phy-008: 24 h (4 half-lives) is 93.75%'); near(100 * (1 - 2 ** -5), 96.9, 0.05, 'phy-008: 30 h is 96.9%'); near(100 * (1 - 2 ** -7), 99.2, 0.05, 'phy-008: 42 h is 99.2%');
  // one bremsstrahlung constant: 1e-9 Z V, and the keyed percentage follows from it
  const eff = (Z, V) => 100 * 1e-9 * Z * V;
  const dxa = byId('dxa-001'), phy24 = byId('phy-024');
  near(eff(74, 80000), 0.592, 0.001, 'dxa-001: 1e-9 x 74 x 80 kV = 0.592%');
  check(/^About 0\.6%$/.test(dxa.o[dxa.a]) && !dxa.o.some(o => /About 1%/.test(o)) && /5\.9 × 10<sup>-3<\/sup>, about 0\.6%/.test(dxa.x), 'dxa-001 keys 0.6% (not 1%) and shows the arithmetic');
  near(eff(74, 1e5), 0.74, 0.0005, 'phy-024: 1e-9 x 74 x 100 kV = 0.74%');
  check(/1 × 10<sup>−9<\/sup> Z V/.test(phy24.q) && phy24.o[phy24.a] === '0.74%' && /7\.4 × 10<sup>−3<\/sup>/.test(phy24.x) && !/9 × 10<sup>−10<\/sup>/.test(text(phy24)), 'phy-024 uses 1e-9 ZV and keys 0.74%');
  for (const q of bank.filter(q => /^(dxa|phy|kv)-/.test(q.id) || /^q_c/.test('q_c'))) { if (/9 × 10(<sup>−10<\/sup>|⁻¹⁰) ?Z ?V/.test(text(q)) && /^(dxa|phy)-/.test(q.id)) check(false, q.id + ' still has the 9e-10 coefficient'); }
  // ultrasound levels: label, track, and the arithmetic of the worked problem
  const us = byId('dmu-p08');
  check(/Track 1 preamendments levels in Table 3 of section 5\.2\.7 of the FDA guidance \(the 21 February 2023 version\)/.test(us.q), 'dmu-p08 names the guidance, its table, section, track and version');
  check(/Track 3/.test(us.x) && /720 mW\/cm<sup>2<\/sup>/.test(us.x) && /50 mW\/cm<sup>2<\/sup>/.test(us.x), 'dmu-p08 mentions the Track 3 limits too');
  const loss = 0.3 * 5 * 4.0, I3 = 85 * 10 ** (-loss / 10), pr3 = 2.6 * 10 ** (-loss / 20), MI = pr3 / Math.sqrt(5), TIS = 60 * 5 / 210;
  near(loss, 6.0, 1e-9, 'dmu-p08: derating loss 6.0 dB'); near(I3, 21.4, 0.05, 'dmu-p08: derated intensity 21.4 mW/cm2'); near(pr3, 1.30, 0.005, 'dmu-p08: derated pressure 1.30 MPa');
  near(MI, 0.58, 0.005, 'dmu-p08: MI 0.58'); near(TIS, 1.43, 0.005, 'dmu-p08: TIS 1.43'); near(100 * I3 / 430, 5, 0.1, 'dmu-p08: 5% of 430'); near(100 * I3 / 94, 23, 0.4, 'dmu-p08: 23% of 94'); near(I3 / 17, 1.26, 0.005, 'dmu-p08: 1.26 times 17');
  near(20 * Math.log10(MI / 0.23), 8.1, 0.05, 'dmu-p08: 8.1 dB to reach MI 0.23 (from the unrounded MI of 0.583)'); near(I3 * 10 ** (-0.81), 3.3, 0.05, 'dmu-p08: intensity falls to 3.3 mW/cm2');
  check(TIS > 1, 'dmu-p08: TIS above 1 fails the Track 3 ophthalmic thermal index, as the explanation says');
}

// ---------------------------------------------------------------- 5. the lqsurv drill
{
  const d = BL.DRILLS.find(x => x.id === 'lqsurv');
  let worst = 0, n = 0, wrong = 0;
  for (let i = 0; i < 400; i++) {
    const p = d.gen(), m = p.x.match(/<b>([^<]+)<\/b>/); if (!m) { wrong++; continue; }
    const shown = parseFloat(m[1]); n++;
    const rel = Math.abs(shown - p.ans) / p.ans; worst = Math.max(worst, rel);
    if (rel > 0.015) wrong++;   // the drill accepts 1.5% on a typed answer
  }
  check(wrong === 0, 'lqsurv: the answer shown in the working is accepted when typed (400 draws)', 'largest gap ' + (100 * worst).toFixed(2) + '%, ' + n + ' parsed');
  // the case the review found: alpha 0.4, beta 0.05, 8 Gy
  const v = Math.exp(-0.4 * 8 - 0.05 * 64); near(v, 0.00166, 0.000005, 'exp(-6.4) = 0.00166'); check(Math.abs(Number(v.toFixed(4)) - v) / v > 0.015, 'the old four-decimal display (0.0017) would have been outside the 1.5% tolerance');
}

// ---------------------------------------------------------------- 6. the cue report
{
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./check_bank.mjs', import.meta.url))], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const out = r.stdout || '';
  check(r.status === 0, 'check_bank passes', 'exit ' + r.status);
  check(/Answer-cue report/.test(out) && /ALL FILES/.test(out) && /q_mrphys\.json/.test(out), 'the cue report prints per file and in total');
  const tot = out.split('\n').find(l => /ALL FILES/.test(l)) || '';
  const mm = tot.match(/(\d+)\s+(\d+\.\d)% \((\d+)\)\s+(?:chance \d+(?:\.\d+)?%\s+)?(\d+)\s+(\d+\.\d)% \((\d+)\)/);
  check(!!mm && +mm[1] > 1400 && +mm[4] > 300, 'the total line has the counts', tot.trim());
  if (mm) console.log('      totals: ' + mm[1] + ' multiple-choice items; key is the unique longest ' + mm[2] + '% (chance 25%); numeric key in a middle slot ' + mm[5] + '% of ' + mm[4] + ' (chance 50%)');
  const mr = out.split('\n').find(l => /q_mrphys\.json/.test(l) && /%/.test(l)) || '';
  console.log('      MR lab file: ' + mr.trim());
  check(/2033 items, 0 problems/.test(out), 'the bank still has 2033 items and 0 problems');
}

console.log(bad ? '\n' + bad + ' check(s) FAILED' : '\nall checks passed');
process.exit(bad ? 1 : 0);
